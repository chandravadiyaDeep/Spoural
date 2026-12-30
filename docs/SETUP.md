# Manual Setup Checklist

The repository can be prepared in code, but the account-owned Supabase project and hosting secrets must be created/entered by the owner.

## 1. Supabase
1. Open https://supabase.com/dashboard and create a new project named `spoural`.
2. Choose a strong database password and save it in a password manager.
3. Choose a region near the primary users (likely India).
4. Wait for project provisioning to finish.
5. In Project Settings -> API (or API Keys), copy the Project URL and publishable/anon key.
6. Do not copy the service-role/secret key into frontend settings or commit it to GitHub.
7. Keep the project URL and publishable key ready for frontend configuration.

Do not create database tables manually yet; apply the versioned SQL migration in `supabase/` after it is added and reviewed.

## 2. GitHub Pages
1. Open repository Settings -> Pages.
2. Select GitHub Actions as the build and deployment source once the workflow is added.
3. Do not select a branch root deployment; the app build needs a workflow.
4. After the workflow is added, check Actions for a green deployment.
5. The initial project URL will be https://chandravadiyadeep.github.io/Spoural/ (GitHub Pages account naming is case-sensitive as provided by GitHub).

## 3. Scraper worker hosting
GitHub Pages cannot run Python continuously; it only serves static frontend assets. The scraper must run on a separate worker/cron host.
1. Do not deploy the worker until upstream API reuse permission and permitted polling frequency are confirmed.
2. Add the Supabase URL and service-role/secret key only as encrypted worker environment variables.
3. Never commit .env files, credentials, or raw user data.
4. Begin with a conservative polling interval and backoff; increase only if permitted and operationally justified.

## 4. What to send back
Once the Supabase project is created, send:
- Supabase Project URL
- Supabase publishable/anon key

These are intended for browser configuration, but still should be shared carefully. Never send the database password or service-role key in chat.

## 5. Before production
Confirm the source API owner permits automated retrieval and republication of match data, whether attribution is required, and any rate limits. The fact an endpoint is publicly reachable does not itself establish permission.
