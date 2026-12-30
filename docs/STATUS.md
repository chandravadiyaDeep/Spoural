# Implementation Status

## Completed in repository
- Bootstrapped empty repository with README.
- Created `develop` branch; `main` remains the bootstrap branch.
- Added product plan, setup instructions and gitignore.
- Added React/Vite frontend shell with responsive Arena and Match Center.
- Added illustrative demo data and browser-local demo prediction/reaction/comment interactions.
- Added GitHub Pages Actions workflow and Vite project-site base path.
- Added Supabase browser client placeholder and environment example.
- Added initial Supabase SQL schema with RLS policies.
- Added Python worker foundation with feed validation, normalization, upsert and backoff.

## Not yet production-ready
- Demo frontend is not yet connected to Supabase.
- The API payload's complete raw match schema has not yet been inspected, so source sport/category/date/phase and match identity mappings need verification.
- Stable source match ID and scheduled start-time availability need verification.
- Prediction lock logic and aggregate privacy need server-side database functions/policies before enabling real predictions.
- Comment/reaction abuse rate limits and moderation controls need implementation and testing.
- Scraper worker requires an external worker host and encrypted server-side Supabase service key.
- GitHub Pages settings and first deployed build must be confirmed from repository owner settings.
- Scraping/republication permission and allowed polling rate must be verified with the source owner.

## Next steps
1. Owner creates Supabase project and shares only project URL + publishable/anon key for frontend setup.
2. Apply/review `supabase/schema.sql` in Supabase SQL Editor.
3. Inspect a complete sample payload and improve scraper normalization/stable identity.
4. Connect React views to Supabase and test Realtime.
5. Add robust RPC/trigger logic for prediction lock and reaction throttling.
6. Deploy frontend from `main` using GitHub Actions after review/merge.
7. Deploy worker separately with secret environment variables and source permission confirmed.
