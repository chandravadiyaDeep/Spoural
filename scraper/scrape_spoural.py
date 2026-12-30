"""Spoural source-feed scraper and Supabase sync worker.

Run once:
    python scraper/scrape_spoural.py --once

Run continuously:
    python scraper/scrape_spoural.py

Secrets are read only from environment variables. Never commit the service-role key.
"""
import argparse
import json
import logging
import os
import re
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
LOG = logging.getLogger("spoural.scraper")

SOURCE_API_URL = os.getenv("SOURCE_API_URL", "https://spoural.in/api/home")
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
POLL_SECONDS = max(60, int(os.getenv("SOURCE_POLL_SECONDS", "60")))
REQUEST_TIMEOUT = int(os.getenv("REQUEST_TIMEOUT", "20"))
RUNNING = True

SPORT_NAMES = (
    "Football", "Kabaddi", "Volleyball", "Basketball", "Badminton",
    "Table Tennis", "Pickleball", "Chess", "Handball", "Kho-Kho",
    "Tug of War", "Frisbee", "Cricket", "Box Cricket", "Valorant", "BGMI",
)


def stop_worker(_signum: int, _frame: Any) -> None:
    """Stop the worker cleanly."""
    global RUNNING
    RUNNING = False


def first_value(raw: dict[str, Any], *names: str) -> Any:
    """Return the first non-empty value from possible source field names."""
    for name in names:
        value = raw.get(name)
        if value is not None and value != "":
            return value
    return None


def parse_int(value: Any) -> int | None:
    """Convert score values safely."""
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        match = re.search(r"-?\d+", str(value))
        return int(match.group()) if match else None


def parse_datetime(value: Any) -> str | None:
    """Normalize common source timestamps to ISO-8601."""
    if not value:
        return None
    if isinstance(value, (int, float)):
        # Handle Unix seconds and milliseconds.
        stamp = value / 1000 if value > 10_000_000_000 else value
        try:
            return datetime.fromtimestamp(stamp, tz=timezone.utc).isoformat()
        except (OverflowError, OSError, ValueError):
            return None
    text = str(value).strip()
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat()
    except ValueError:
        return None


def split_competition(raw: dict[str, Any]) -> tuple[str, str | None, str | None]:
    """Extract sport and gender/category from the competition label."""
    label = str(first_value(raw, "competition", "event", "sportName") or "").strip()
    explicit_sport = first_value(raw, "sport", "sportName", "game")
    explicit_category = first_value(raw, "category", "gender", "division", "teamType")

    sport = str(explicit_sport).strip() if explicit_sport else ""
    if not sport:
        for known in sorted(SPORT_NAMES, key=len, reverse=True):
            if label.casefold().startswith(known.casefold()):
                sport = known
                break
    if not sport:
        sport = label.split(" (")[0].strip() if label else "Other"

    category = str(explicit_category).strip() if explicit_category else None
    if not category:
        found = re.search(r"\(([^)]+)\)", label)
        category = found.group(1).strip() if found else None

    return sport, category, label or None


def normalize_match(raw: dict[str, Any]) -> dict[str, Any] | None:
    """Map source JSON fields to the Supabase matches table."""
    team_a = first_value(raw, "teamA", "team_a", "homeTeam", "team1", "home")
    team_b = first_value(raw, "teamB", "team_b", "awayTeam", "team2", "away")
    if not team_a or not team_b:
        return None

    sport, category, competition = split_competition(raw)
    status = str(first_value(raw, "status", "matchStatus") or "upcoming").lower().strip()
    status_aliases = {
        "completed": "finished", "complete": "finished", "result": "finished",
        "ended": "finished", "scheduled": "upcoming", "not started": "upcoming",
        "in progress": "live", "ongoing": "live", "postponed": "postponed",
        "cancelled": "cancelled", "canceled": "cancelled",
    }
    status = status_aliases.get(status, status)
    if status not in {"upcoming", "live", "finished", "postponed", "cancelled"}:
        status = "upcoming"

    source_id_value = first_value(raw, "id", "matchId", "match_id", "_id", "fixtureId")
    source_id = str(source_id_value) if source_id_value is not None else None
    team_a = str(team_a).strip()
    team_b = str(team_b).strip()
    # Prefer the source match ID. Composite fallback is deterministic but must
    # be reviewed if the source can schedule the same teams more than once.
    source_key = source_id or "|".join(
        str(part or "").casefold().strip()
        for part in (sport, category, competition, team_a, team_b)
    )

    headline = first_value(raw, "headline", "summary", "scoreText")
    phase = first_value(raw, "phase", "period", "round", "matchPhase", "stage")
    if not phase and headline:
        phase_match = re.search(r"\(([^()]*(?:H1|H2|half|quarter|innings|set)[^()]*)\)", str(headline), re.I)
        phase = phase_match.group(1).strip() if phase_match else None

    now = datetime.now(timezone.utc).isoformat()
    return {
        "source_id": source_id,
        "source_key": source_key,
        "sport": sport,
        "competition": competition,
        "category": category,
        "team_a": team_a,
        "team_b": team_b,
        "score_a": parse_int(first_value(raw, "scoreA", "score_a", "homeScore", "score1")),
        "score_b": parse_int(first_value(raw, "scoreB", "score_b", "awayScore", "score2")),
        "status": status,
        "phase": str(phase) if phase is not None else None,
        "headline": str(headline) if headline is not None else None,
        "result_text": first_value(raw, "resultText", "result", "winnerText"),
        "scheduled_at": parse_datetime(first_value(raw, "scheduledAt", "scheduled_at", "startTime", "dateTime", "kickoff")),
        "source_updated_at": now,
        "last_synced_at": now,
        "is_stale": False,
    }


def fetch_payload(session: requests.Session) -> dict[str, Any]:
    """Fetch and validate the source API response."""
    response = session.get(SOURCE_API_URL, timeout=(5, REQUEST_TIMEOUT))
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict) or not isinstance(payload.get("matches"), list):
        raise ValueError("Source response must contain a top-level matches array")
    return payload


def build_client():
    """Create the privileged server-side Supabase client."""
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise RuntimeError(
            "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. "
            "Set them in the worker host environment; never put them in frontend code."
        )
    return create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)


def run_once(session: requests.Session, client=None) -> tuple[int, int]:
    """Fetch and upsert the feed; returns (source count, normalized count)."""
    payload = fetch_payload(session)
    records = [
        normalized
        for item in payload["matches"]
        if isinstance(item, dict)
        for normalized in [normalize_match(item)]
        if normalized is not None
    ]
    if not records:
        LOG.warning("No usable match records were found; refusing an empty sync.")
        return len(payload["matches"]), 0

    client = client or build_client()
    # Supabase upsert uses the UNIQUE source_key constraint, so repeated polls
    # update existing match rows instead of creating duplicates.
    batch_size = 100
    for start in range(0, len(records), batch_size):
        batch = records[start:start + batch_size]
        client.table("matches").upsert(
            batch,
            on_conflict="source_key",
            default_to_null=False,
        ).execute()

    LOG.info(
        "Sync complete: %d source matches, %d normalized/upserted.",
        len(payload["matches"]), len(records)
    )
    return len(payload["matches"]), len(records)


def main() -> None:
    parser = argparse.ArgumentParser(description="Spoural match scraper and Supabase sync worker")
    parser.add_argument("--once", action="store_true", help="Fetch and sync once, then exit")
    args = parser.parse_args()

    session = requests.Session()
    session.headers.update({
        "User-Agent": "SpouralCampusSports/1.0 (score synchronization)",
        "Accept": "application/json",
    })

    if args.once:
        source_count, synced_count = run_once(session)
        LOG.info("One-shot run finished. Source=%d, synced=%d", source_count, synced_count)
        return

    signal.signal(signal.SIGINT, stop_worker)
    signal.signal(signal.SIGTERM, stop_worker)
    delay = POLL_SECONDS
    client = build_client()

    while RUNNING:
        started = time.monotonic()
        try:
            run_once(session, client)
            delay = POLL_SECONDS
        except (requests.RequestException, ValueError, json.JSONDecodeError) as exc:
            LOG.warning("Source fetch/validation failed: %s", exc)
            delay = min(max(delay * 2, POLL_SECONDS), 900)
        except Exception:
            LOG.exception("Scraper sync failed")
            delay = min(max(delay * 2, POLL_SECONDS), 900)

        sleep_for = max(1, delay - (time.monotonic() - started))
        LOG.info("Next source poll in %.0f seconds", sleep_for)
        end = time.monotonic() + sleep_for
        while RUNNING and time.monotonic() < end:
            time.sleep(min(1, end - time.monotonic()))

    session.close()
    LOG.info("Scraper worker stopped.")


if __name__ == "__main__":
    main()
