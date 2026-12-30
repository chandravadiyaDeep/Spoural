# Spoural

Campus sports live experience for university competitions.

## V1 scope

- Live match scores and match status synchronized from the authorized Spoural data source.
- Match winner predictions.
- Live emoji reactions.
- Match comments and discussion.

## Architecture

- Frontend: React + Vite + Tailwind CSS
- Database and realtime: Supabase
- Data ingestion: Python scraper/worker
- Hosting: GitHub Pages initially (static frontend); scraper worker hosted separately.

## Repository layout

- `frontend/`: browser application
- `scraper/`: Python ingestion service
- `supabase/`: database schema, RLS policies and setup guide
- `.github/workflows/`: GitHub Pages deployment

## Security

Never put Supabase service-role credentials or source API secrets in frontend code. Keep ingestion credentials in the worker's environment. Apply Supabase Row Level Security to all user-generated content.

## Development

See `docs/SETUP.md` for the manual account setup required before production deployment.
