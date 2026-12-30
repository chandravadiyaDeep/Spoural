# Spoural V1 Implementation Status

## Implemented on develop
- React/Vite campus sports interface with responsive match list and match centre.
- Frontend reads the `matches` table from Supabase.
- Frontend subscribes to Supabase Realtime changes for matches.
- Anonymous Supabase Auth is used for predictions, reactions and comments; no sign-up form is needed.
- Match predictions are written per anonymous user; the database trigger closes predictions when a match is no longer upcoming.
- Reactions and visible comments are loaded from Supabase and update through Realtime.
- Python scraper fetches `https://spoural.in/api/home`, normalizes common field variants and upserts records using the unique `source_key`.
- Scraper supports `--once` for scheduled GitHub Actions execution and continuous mode for a worker host.
- Public-read grants for visible comments and reactions are in `supabase/migrations/20261230_public_social_reads.sql`.
- GitHub Actions workflow runs the scraper every five minutes after it reaches the default branch.
- GitHub Pages build workflow deploys frontend from `main`.

## Owner setup still required
1. Apply `supabase/migrations/20261230_public_social_reads.sql` in Supabase SQL Editor.
2. Enable Anonymous sign-ins in Supabase Authentication settings.
3. Add a GitHub Actions repository secret named `SUPABASE_SERVICE_ROLE_KEY`. Use a Supabase server-side secret/service-role key. Never put it in frontend environment files or commit it.
4. Mark PR #1 ready for review and merge it into `main`. Scheduled GitHub workflows only run from the default branch.
5. In GitHub Actions, manually run **Sync Spoural match scores** once and inspect the logs.
6. Confirm the imported match count and sample records in Supabase Table Editor.
7. Confirm GitHub Pages is configured to use GitHub Actions and check the Pages deployment run.

## Important validation notes
- The original raw JSON file from the user's Windows machine has not been uploaded into this conversation. The worker therefore supports the field names visible in the supplied scraper code and common variants, but the complete source payload still needs validation against the actual feed.
- The worker refuses to upsert an empty normalized feed, preventing accidental empty syncs.
- If the provider's source match ID is missing, a deterministic composite key is used. This must be reviewed if the same teams can meet more than once in the same sport/category.
- The source polling cadence is set to five minutes in GitHub Actions. Scheduled starts may be delayed by GitHub.
- The frontend uses the public Supabase publishable key only. The scraper's privileged key is a GitHub Actions secret.
- Confirm that source access and republication remain within the source operator's permission and rate-limit terms.
