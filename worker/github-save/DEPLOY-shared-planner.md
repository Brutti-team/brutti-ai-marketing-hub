# Deploy: shared Calendar Planner (Worker brutti-github-save)

Do not deploy until Michelle approves. Deploy the Worker first, then merge the app PR.
The app works with either order: with the old Worker it gets 404 from /v1/data/planner and
keeps the old per-device reminder snapshot, then retries every 30 minutes.

## What changes on the Worker
- New: `GET /v1/data/planner` (read) and `PUT /v1/data/planner` (merge changes item by item).
  Stored in the existing KV `REMINDERS_KV` under `planner:shared`. No new KV, database or secret.
- New: `POST /v1/push/mute` (per-device reminders on/off, keeps the subscription).
- Cron reads `planner:shared` once it has any task; until then it still uses `planner:snapshot`.
- Push subscription cap 10 → 30. Existing subscriptions are kept as they are.
- `/v1/planner/sync` (old app copies) still accepted; it can no longer wipe reminders once the
  shared planner exists.

## Steps (Cloudflare API, the same way the live version was uploaded)
1. Bundle: `npx esbuild worker/github-save/src/index.js --bundle --format=esm --platform=neutral --outfile=worker.js`
   (the live Worker is byte-identical to this bundle of main @ 359d855, checked 4 Dec 2026).
2. Upload with `PUT /accounts/{account}/workers/scripts/brutti-github-save` (multipart), metadata:
   `{ "main_module": "worker.js", "compatibility_date": "2026-11-30", "bindings": [],
      "keep_bindings": ["plain_text", "secret_text", "kv_namespace"] }`
   `keep_bindings` keeps every existing variable, secret and the KV binding unchanged:
   GITHUB_TOKEN (plain text today), GITHUB_OWNER/REPO/BRANCH, PRODUCTS_PATH, TOOLS_PATH,
   VAPID_SUBJECT, WORKSPACE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, REMINDERS_KV.
   Do NOT use `wrangler deploy` with this wrangler.toml as-is: it lists only some vars and
   would replace GITHUB_TOKEN's plain-text binding.
3. Check right after: `GET .../scripts/brutti-github-save/settings` lists the same 11 bindings
   (names and types), `GET .../schedules` still shows `*/5 * * * *`.
4. Smoke: `GET /v1/data/planner` with the workspace key → `{ ok: true, exists: false }` before
   the first device syncs. Old routes (`/v1/product`, `/v1/push/config`) still answer.

## Rollback
Re-deploy the previous version from the Worker's Deployments page (version
95884b8e-cad7-4427-91fc-8822dae9893b), or upload the saved copy of the live bundle with the
same `keep_bindings` metadata. The KV data stays; the old Worker ignores `planner:shared`.
