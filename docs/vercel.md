# Run RescueDesk on Vercel with PostgreSQL

The merchant desk uses redacted reports and practice chats. It sends no WhatsApp messages and changes no carrier orders. Only the separately configured assessment integration can write to the Dellivery sandbox. Use synthetic data until the [field checks](field-validation.md) are complete.

## 1. Connect a database before publishing

1. In the existing Vercel project, connect a dedicated PostgreSQL database through Storage or the Marketplace, or use a hosted PostgreSQL provider. A pooled connection close to the function region is preferable. Give Preview and Production separate databases and secrets.
2. In Settings → Environment Variables, supply the values below for the intended environment. Use the full provider URL with host, database, username and URL-encoded password. The driver verifies TLS for remote hosts and reads connection details from the URL authority and path. Use a host that works without special query parameters.
3. The first database request creates the `rescuedesk` schema under a transaction lock. It needs permission to create a schema. Alternatively, use a migration role with `npm run db:migrate` before deploying, then grant the runtime role schema usage, table read/write and sequence usage. The migration records `rescuedesk.release_1`. No local ledger is uploaded automatically.

| Variable | When to set it |
|---|---|
| `DATABASE_URL` | Required for the API. `POSTGRES_URL` is the fallback when the first is empty. |
| `CRON_SECRET` | Required for scheduled jobs. Use a private random value. |
| `ENABLE_EVAL` | Set to `true` for the judging deployment. Omit or set to `false` to disable both evaluation hooks. |
| `RESCUEDESK_VAULT_KEY` | Required for judging or private sandbox sync. Use 64 random hex characters. Keep the same value across redeployments for this database. |
| `TMS_API_KEY` and `OPS_TOKEN` | Optional pair for the private assessment console and scheduled sandbox sync. Leave both empty for the public demo and evaluator-supplied tenants. |
| `REMINDER_MINUTES` | Assessment delay, default 30. Actual processing depends on job frequency. |

Generate each secret independently with `openssl rand -hex 32`. Keep the vault key backed up securely with access restricted separately from database backups. Losing it prevents recovery of stored sandbox credentials. Never commit populated env files or put secrets in browser code, screenshots or deployment logs.

## 2. Publish the updated revision

Use the directory containing `vercel.json` and `package.json` as the project root. Select **Other** and Node **24.x**. Clear overrides that select `server.js`, `npm start` or a different output directory. The repository selects `npm run build:vercel`, `dist` and the single Node function `api/router.js`. Use the npm lockfile for installation.

Push the updated source to the connected branch when ready. Confirm the deployment includes `api/`, `cloud/`, `vercel.json`, the new merchant modules and `package-lock.json`. Redeploy after environment changes. Rebuilding the old commit will still use the old entrypoint. Keep the production domain accessible in an incognito window for judging.

## 3. Check the running deployment

- Open [health](https://rescuedesk-omega.vercel.app/api/health). Expect HTTP 200 and `{"ok":true,"storage":"postgresql","mode":"merchant"}`. A static homepage alone cannot verify the database.
- In a fresh browser open [the landing page](https://rescuedesk-omega.vercel.app/) → **Open workspace**. Verify 48 sample shipments and 20 practice chats. Open Outcomes, Import and [the trip simulator](https://rescuedesk-omega.vercel.app/trips). Check a synthetic business workspace after signing out and back in.
- Open [the original console](https://rescuedesk-omega.vercel.app/assessment). It uses `/api/assessment/*` and customer links under `/chat/:id`. Treat each chat link as private.
- Judging uses `POST /api/eval/conversations` and `POST /api/eval/conversations/{id}/messages`. See [request bodies](../README.md#evaluation-hooks). Disabled hooks return 404. For a non-writing flag check, POST an empty JSON object to the first endpoint. Enabled hooks reject the missing inputs with 400. This does not validate the vault key or the sandbox.
- A full `npm run smoke` **changes five sandbox shipments**. Run it only with an approved disposable tenant using `APP_URL` and `TEST_TMS_API_KEY`. Keep that tenant separate from sync.

If the landing page fails with `FUNCTION_INVOCATION_FAILED`, verify the deployed revision and build configuration. A working landing page and a 503 from health point to database configuration, connectivity or schema permissions. A 503 only when starting a valid evaluation may indicate missing vault configuration or a sandbox failure.

## Scheduled work and limits

`GET /api/jobs` requires `Authorization: Bearer <CRON_SECRET>`. It processes due work and cleanup. When private sync is configured it also imports one page of up to 50 open NDRs per run. Each pass retries at most one queued assessment write. Monitor pending work and reconcile uncertain carrier actions before any manual retry.

The checked-in schedule is daily at 00:00 UTC for [Hobby compatibility](https://vercel.com/docs/cron-jobs/usage-and-pricing). **Daily runs can delay reminders and retries by a day or more.** For a pilot, change the schedule to `*/5 * * * *` on a plan supporting that frequency, or replace the daily job with a trusted scheduler calling the protected endpoint every five minutes. Monitor invocation failures, backlog and quota. A scheduled run may still finish late.

[Vercel Functions](https://vercel.com/docs/functions/limitations) limit request and response payloads to 4.5 MB. Keep JSON including its envelope below this limit, split large imports and filter large exports. Hosted state belongs in PostgreSQL. The function does not rely on a writable application directory or a persistent process.

## Local verification and optional migration

Use Node 24. Export the connection URL in the shell running these commands. The hosted scripts do not load `.env` automatically. Use a disposable loopback PostgreSQL instance for tests.

```sh
npm ci
npm run build:vercel
npm test
RESCUEDESK_TEST_DATABASE_URL="$DATABASE_URL" npm run test:postgres
npm run preview:hosted
```

Open [the local hosted preview](http://localhost:3212/). It uses loopback HTTP cookies. The deployed function requires HTTPS. The original SQLite apps still run with `npm run merchant` and `npm start`.

**Optional data transfer** — After approval, pause local edits and make a consistent SQLite backup. Review all business workspaces in that copy, back up the target database and confirm the target URL. Run `npm run db:import-local -- path/to/reviewed-copy.sqlite` once. This reads a v2 merchant ledger and imports business members with password hashes, history, claims and practice chats in one transaction. Duplicate identifiers or logins abort the transfer. Demo workspaces, active sessions and the separate assessment store are excluded. Verify counts and sign in again. Keep the source unchanged for comparison.

**Rollback** — Pause jobs and writes, preserve a database snapshot, and restore a known compatible application revision. If data must be restored, use the matching provider snapshot and vault key. Verify health and reconcile sandbox actions against shipment history before restarting jobs. Reverting the application alone cannot undo an external action.
