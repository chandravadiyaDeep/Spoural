"""Spoural match-feed worker.

This worker is intentionally conservative: it fetches and validates the source feed,
normalizes records, and can sync to Supabase after a schema-compatible source mapping
has been verified. It never writes secrets to logs or the repository.
"""
import json
import logging
import os
import signal
import time
from datetime import datetime, timezone
from typing import Any

import requests
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(message)s",
)
LOGGER = logging.getLogger("spoural.scraper")

SOURCE_API_URL = os.getenv("SOURCE_API_URL", "https://spoural.in/api/home")
POLL_SECONDS = max(30, int(os.getenv("SOURCE_POLL_SECONDS", "30")))
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
RUNNING = True


def stop_worker(_signum: int, _frame: Any) -> None:
    """Stop the worker cleanly on a termination signal."""
    global RUNNING
    RUNNING = False


def fetch_payload(session: requests.Session) -> dict[str, Any]:
    """Fetch the upstream JSON and validate its top-level shape."""
    response = session.get(SOURCE_API_URL, timeout=(5, 15))
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict):
        raise ValueError("Source response must be a JSON object")
    if not isinstance(payload.get("matches"), list):
        raise ValueError("Source response does not contain a matches list")
    return payload


def normalize_match(raw: dict[str, Any]) -> dict[str, Any] | None:
    """Map known source fields to the local match schema.

    The source output provided so far did not show a stable match ID or scheduled
    timestamp. Until those fields are inspected in raw JSON, source_key is a
    composite fallback and should be validated against rescheduled/remapped matches.
    """
    required = ("competition", "teamA", "teamB")
    if not all(raw.get(key) for key in required):
        LOGGER.warning("Skipping a match with missing team/competition fields")
        return None

    sport = str(raw.get("sport") or raw.get("competition") or "Other").strip()
    competition = str(raw.get("competition") or "").strip()
    category = str(raw.get("category") or raw.get("gender") or "").strip()
    team_a = str(raw["teamA"]).strip()
    team_b = str(raw["teamB"]).strip()
    status = str(raw.get("status") or "upcoming").lower().strip()
    if status not in {"upcoming", "live", "finished", "postponed", "cancelled"}:
        status = "upcoming"

    source_id_value = raw.get("id") or raw.get("matchId") or raw.get("_id")
    source_id = str(source_id_value) if source_id_value is not None else None
    # Composite fallback: stable enough for initial testing, but not a perfect
    # identity if the provider reuses team names or changes competition labels.
    source_key = source_id or "|".join(
        part.casefold() for part in (competition, sport, category, team_a, team_b)
    )

    def optional_int(value: Any) -> int | None:
        if value is None or value == "":
            return None
        try:
            return int(value)
        except (TypeError, ValueError):
            return None

    now = datetime.now(timezone.utc).isoformat()
    return {
        "source_id": source_id,
        "source_key": source_key,
        "sport": sport,
        "competition": competition or None,
        "category": category or None,
        "team_a": team_a,
        "team_b": team_b,
        "score_a": optional_int(raw.get("scoreA")),
        "score_b": optional_int(raw.get("scoreB")),
        "status": status,
        "phase": raw.get("phase"),
        "headline": raw.get("headline"),
        "result_text": raw.get("resultText"),
        "source_updated_at": now,
        "last_synced_at": now,
        "is_stale": False,
    }


def sync_matches(records: list[dict[str, Any]]) -> None:
    """Idempotently upsert normalized records to Supabase."""
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        LOGGER.info("Supabase credentials are not configured; fetched-only mode.")
        return

    client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    if records:
        # Upsert on the stable source_key so repeated polls update the same row.
        client.table("matches").upsert(records, on_conflict="source_key").execute()


def run_once(session: requests.Session) -> int:
    payload = fetch_payload(session)
    records = [
        record
        for raw in payload["matches"]
        if isinstance(raw, dict)
        for record in [normalize_match(raw)]
        if record is not None
    ]
    LOGGER.info("Fetched %d source matches; normalized %d", len(payload["matches"]), len(records))
    sync_matches(records)
    return len(records)


def main() -> None:
    signal.signal(signal.SIGINT, stop_worker)
    signal.signal(signal.SIGTERM, stop_worker)
    session = requests.Session()
    session.headers.update({"User-Agent": "SpouralCampusSports/0.1"})
    delay = POLL_SECONDS

    while RUNNING:
        started = time.monotonic()
        try:
            run_once(session)
            delay = POLL_SECONDS
        except (requests.RequestException, ValueError, json.JSONDecodeError) as exc:
            LOGGER.warning("Source fetch/validation failed: %s", exc)
            delay = min(max(delay * 2, POLL_SECONDS), 600)
        except Exception:
            LOGGER.exception("Unexpected scraper worker failure")
            delay = min(max(delay * 2, POLL_SECONDS), 600)

        elapsed = time.monotonic() - started
        sleep_for = max(1, delay - elapsed)
        LOGGER.info("Next source poll in %.0f seconds", sleep_for)
        end = time.monotonic() + sleep_for
        while RUNNING and time.monotonic() < end:
            time.sleep(min(1, end - time.monotonic()))

    session.close()
    LOGGER.info("Scraper worker stopped.")


if __name__ == "__main__":
    main()
