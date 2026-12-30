# Spoural V1 Product Plan

## Product
A minimal, mobile-first campus sports companion for inter-college competitions. It is not a sports news portal.

## Scope: exactly two primary views
1. Arena (home): live matches first, upcoming matches, recent results, and sport filters.
2. Match center: score/status, predictions, reactions, and comments for one match.

No player photos, user photos, video streaming, payments, complex profiles, or public admin dashboard in V1.

## Core experiences
### Live scores
- Ingest the upstream match feed through a separate Python worker.
- Persist normalized matches in Supabase.
- Show score, status, competition, sport, teams, last source update, and stale-data warning.
- Never claim a match is live when source data is stale.
- De-duplicate using a stable upstream ID. If unavailable, use a reviewed composite key and preserve mapping.

### Predictions
- One prediction per anonymous/authenticated user per match.
- Allow edits until the source-confirmed start/kickoff.
- Lock at match start; do not infer kickoff from the first observed score.
- Display aggregates only after minimum participation threshold to reduce low-sample misrepresentation.
- Resolve predictions from the final source result; handle draws, penalties, and sport-specific rules explicitly.

### Reactions
- Quick emoji reactions on match center.
- Aggregate counts; prevent unlimited repeat increments (one active reaction per user/emoji/match or another documented policy).
- Use realtime updates with sensible client throttling.

### Comments
- Stable anonymous identity via Supabase Auth; nickname is display-only.
- Length limits, rate limits, report/hide moderation, basic abuse filtering.
- Users may edit/delete only their own comments subject to policy.
- Never expose private auth identifiers publicly.

## Architecture
- Frontend: React + Vite + Tailwind CSS.
- Database/auth/realtime: Supabase PostgreSQL, Auth, Realtime.
- Ingestion: Python worker using requests/httpx, validation and normalization.
- Static frontend hosting: GitHub Pages (repository currently configured for this project); worker must run separately on a host that supports scheduled/continuous execution.
- Frontend uses only the Supabase anon/publishable key. Service-role key stays in worker secrets.

## Data flow
Upstream API -> Python fetcher -> schema validation -> normalization -> stable match identity -> idempotent upsert into matches -> Supabase Realtime -> clients.

Only write changed fields. Record last_successful_fetch and source_updated_at. On fetch failure, retain last known score but mark data stale after a configurable threshold. Use backoff; respect provider permission, rate limits, and attribution requirements.

## Data model (initial)
- matches: id, source_id, source_key, sport, competition, gender/category, team_a, team_b, score_a, score_b, status, phase/headline, result_text, scheduled_at, source_updated_at, last_synced_at, raw_payload (restricted/debug only).
- predictions: id, match_id, user_id, predicted_outcome, created_at, updated_at; unique(match_id,user_id).
- reactions: id, match_id, user_id, emoji, created_at; unique(match_id,user_id,emoji) if using one active reaction per emoji.
- comments: id, match_id, user_id, nickname, message, created_at, updated_at, is_hidden, report_count.
- comment_reports: id, comment_id, reporter_id, reason, created_at; unique(comment_id,reporter_id).
- scraper_state: source name, last_attempt_at, last_success_at, last_error, last_match_count.

Use UUID primary keys and foreign keys. Define indexes for match status/scheduled time, match_id plus creation time for comments, and match_id for predictions/reactions.

## Security / correctness
- Enable RLS on every user-facing table.
- Public read access only to safe match fields and approved comments/aggregates.
- Clients cannot insert/update/delete source match records.
- Users can mutate only rows tied to auth.uid().
- Prediction lock and integrity checks must be enforced server-side (e.g. database function/trigger), not just in React.
- Rate-limit comment and reaction writes. Do not rely on hidden UI controls as security.
- Scraper uses a dedicated secret credential; never expose service-role key to browser.
- Avoid putting raw source payloads or private user identifiers in public realtime channels.

## UX rules
- Mobile-first, fast, accessible, typography and icons only; no real photos or stock images.
- Live matches sorted first; upcoming sorted by scheduled_at; finished sorted newest-first.
- Every score displays last update / freshness state.
- Sport filters derived from available source data.
- Empty, loading, error, and stale states are explicit.

## Acceptance criteria
1. Import all source matches without duplicates across repeated runs.
2. Score changes update the same match record.
3. Fetch failures do not erase prior scores and surface staleness.
4. Two browsers see match changes, reactions and comments in realtime.
5. Users cannot alter another user's prediction, reaction, or comment.
6. Predictions cannot be changed after lock; outcomes resolve correctly for draws/penalties.
7. No privileged credentials are bundled in the frontend.
8. GitHub Pages deployment works with correct Vite base path and SPA route fallback/hash routing.
