# RescueDesk · Dellivery NDR Rescue

A multilingual web chat for recovering failed deliveries. The desk can inspect what was proposed, take over a conversation and see what Dellivery accepted. Built with Node 24 and browser JavaScript. The local apps use SQLite. The Vercel build uses PostgreSQL and one Node function. Neither requires an external model key.

[Discovery](docs/discovery.md) · [Architecture](ARCHITECTURE.md) · [Walkthrough and submission text](docs/walkthrough.md)

## Vercel and PostgreSQL

Follow [the Vercel setup guide](docs/vercel.md). Run `npm ci` and `npm run build:vercel`. The merchant landing page is at `/`, the workspace at `/desk` and the original assessment console at `/assessment`. The serverless API requires a dedicated PostgreSQL connection. The judging hooks retain their original URLs and require an explicit flag and vault key.

## RescueDesk merchant release

Run `npm run merchant` with Node 24. Open the [landing page](http://127.0.0.1:3211/) or go directly to [Shipments](http://127.0.0.1:3211/desk), [Inbox](http://127.0.0.1:3211/desk#inbox), [Outcomes](http://127.0.0.1:3211/desk#outcomes) or [Import](http://127.0.0.1:3211/desk#imports). The merchant desk uses its own database, redacted courier reports and simulated conversations. It makes no external changes. The original assessment still runs separately using `npm start`.

Start with the [local shift walkthrough and release notes](docs/merchant-release.md), [operator guide](docs/merchant.md) and [supervisor example](docs/supervisor-report.md). In the demo, open **Import → View a worked shift** or run `npm run merchant:shift`. Use `npm run merchant:language` for the separate synthetic language checks. The [field guide](docs/field-validation.md) lists the partner decisions still open under the [build brief](docs/product-build-prompt.md). Live messaging and carrier updates are disabled in this application.

## Beyond the assessment

Read the [product gap analysis](docs/product-plan.md) and [pilot field guide](docs/pilot-kit.md). Open [the pilot calculator](docs/pilot-calculator.html) locally in a browser to test assumptions about merchant savings. It has no external dependencies.

Run `node scripts/readiness.js` for offline edge cases with simulated writes. Add `--strict` to stop a proposed product release when any probe fails. Nine of fourteen probes failed at assessment revision `5d31988`. The updated local agent passes all fourteen. Run `npm run readiness` for the strict suite. These are separate from the supplied regression set. Keep the current application on synthetic or sandbox data.

## Run locally

Use Node 24. From a fresh checkout, run

```sh
cp -n .env.example .env
npm start
```

Open [the default inbox](http://127.0.0.1:3000). If you change `PORT`, use that port. An existing local configuration takes precedence over the example. The experimental SQLite warning on early Node 24 is expected.

**Test access** — No login for the demo. Each browser gets 20 synthetic cases. In the first conversation, send “Actually, afternoon instead”, then “Yes”. Check the updated timeline and analytics. Try **New conversation** to change language and failure reason. The arrow beside **Take over** opens the private customer view in a second tab. During takeover, replies from the desk are human messages. Resume AI and ask the customer to restate their choice. STOP overrides both modes.

**Connected desk** — Create a disposable tenant at the [sandbox](https://d2fx6o52qv8n2b.cloudfront.net/) using `POST /v1/sandbox/tenants` with JSON `{"name":"RescueDesk pilot"}`. Keep its returned `api_key` private. Set `TMS_API_KEY` and a separate long random `OPS_TOKEN` in `.env`, restart and select **Demo workspace**. Enter the ops token, never the tenant key. The token stays in session storage for that tab. Polling immediately opens chats for open NDRs. The 2,000-event first sync spans at least two rate windows. Live desk replies and confirmations affect that tenant. External evaluation tenants have separate inboxes and are never listed in the public demo.

| Variable | Default | Purpose |
|---|---|---|
| HOST / PORT | 127.0.0.1 / 3000 | Bind address and HTTP port |
| DATA_DIR | data | SQLite database and local key, persist together |
| ENABLE_EVAL | false | Set to `true` on the assessment deployment |
| REMINDER_MINUTES | 30 | Delay before reminder and again before handoff |
| POLL_SECONDS | 300 | Open feed refresh, minimum 120 s |
| MESSAGE_COST_INR | 0.35 | Illustrative outbound price, replace with contracted tariff |
| TMS_API_KEY / OPS_TOKEN | empty | Both required for private polling and ops access |

## Evaluation hooks

Send JSON with `Content-Type: application/json`. The server uses the supplied key with the fixed Dellivery sandbox origin. With the flag off both routes return 404.

```http
POST /api/eval/conversations
{"awb":"<shipment AWB>","tms_api_key":"<disposable tenant key>"}

{"conversation_id":"<id>","messages":[{"text":"..."}]}

POST /api/eval/conversations/{id}/messages
{"text":"kal shaam"}

{"messages":[{"text":"..."}]}
```

Send the confirmation as another turn. The response awaits the TMS action and bounded retries. A lost response uses the same idempotency key. Uncertain writes stay queued for recovery without announcing success. STOP receives a single acknowledgement. Later turns return an empty messages array.

## Verify

```sh
npm test
mkdir -p .private
curl -fSL https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797841775583-dellivery_pack_v1.1.zip -o .private/pilot.zip
unzip -n .private/pilot.zip -d .private
npm run eval
```

The replay reads `.private/sample_conversations.jsonl` or a path supplied after `npm run eval --`. It fixes the clock to a Monday, simulates serviceability for well-formed PINs and checks outcome, structured fields, rejected PINs, write counts, reminder count and silence after STOP. The 300 examples were visible during development. This is a regression score on known patterns. It cannot estimate accuracy on unseen conversations or pilot RTO uplift.

For a hosted integration check, enable evaluation, set `APP_URL` to the running app origin and supply `TEST_TMS_API_KEY` through the environment. Run `npm run smoke` on a **fresh, disposable tenant**. This changes five shipments, including one return and one opt-out. Use a separate tenant from polling. The script checks each final shipment, including `PREPAID_PENDING`. Use HTTPS outside localhost.

### Local verification

| Check | Observed |
|---|---|
| PostgreSQL checks | Five integration tests against PostgreSQL 17 with simulated TMS, including instance replacement and SQLite import |
| Automated tests | 54 passed, including lost response, restart, concurrent confirmations, opt-out, isolated workspaces and Inbox takeover |
| Pilot replay | 300/300, including 97 schedules, 55 addresses and 21 silent conversations |
| Merchant replay | 2,000 events imported, 2,000 duplicates skipped, no case ready without eligibility evidence |
| Shift walkthrough | Two couriers share a reference. Only one operator claims Blue. Delivery counts only after final proof. |
| Synthetic language checks | 32 later scripted cases across four languages, separate from the gold replay |
| Hosted sandbox (original assessment, prior run) | Five action types verified by shipment read-back, 2,000 events synced on a separate desk |
| Container (prior assessment run) | Image built and started locally, HTTP inbox returned 20 demo cases |
| Browser | Desktop and narrow inbox, human takeover, operator reply in separate customer chat |

## Alternative single-server deployment for the original assessment

Run one always-on instance with a writable persistent volume. Set the secrets in the host's environment and bind `HOST=0.0.0.0`. The included Dockerfile uses port 3000 unless overridden, a non-root user and `/data`. With Docker running, a local container check is

```sh
docker build -t rescue-desk .
docker run --rm -p 127.0.0.1:8080:3000 -v rescue-data:/data -e ENABLE_EVAL=true rescue-desk
```

For the assessment, set both private desk variables, `ENABLE_EVAL=true` and a persistent `DATA_DIR`. Use TLS, disable request body and sensitive path logging, and keep the instance running through 31 January. Check `GET /api/health`, open the public root in incognito and rerun smoke against the deployed URL. A sleeping or ephemeral function host will lose timers or state. Build from the committed files. Never upload the entire local directory.

## Feature status and limits

- Implemented the discovery note, polling, confirmation and write-back flows, per-shipment history, human handoff, search and filters, analytics, STOP, commercial guardrails and eval hooks.
- Language switching includes native Hindi and Tamil. The agent uses local intent classification and guarded templates. Novel phrasing can need human review. Edit brand rules in `src/copy.js`. Brand settings are examples pending approval.
- The hosted client checks `/v1/pincodes/{pincode}`. The public demo simulates delivery and serviceability locally and rejects PINs beginning with 9. It sends no real messages. No outbound voice, real WhatsApp, payment processing or final-delivery feed.
- The chat recovery-action rate uses accepted corrective actions divided by opened cases. The merchant Outcomes page uses carrier scans. Returns count toward resolution only. Estimated cost excludes staffing and infrastructure. A payment switch does not establish payment.
- Pilot storage holds chat text locally. Use only simulated customer data. Real deployment requires identity, retention, monitoring and consent controls described in [Architecture](ARCHITECTURE.md).

## AI usage log

Codex added the Vercel routing and build, PostgreSQL adapter, transactional migration, scheduled task endpoint and local integration tests. The hosted build was tested locally with synthetic data. Publishing and configuring the production account remain owner actions.

Codex implemented the [local release](docs/merchant-release.md), including schema changes, shift controls, mapping, economics, recovery drills and tests. It ran local synthetic checks and browser walkthroughs. No partner interviews or real integration checks were made for this release.

Codex also helped implement the separate local merchant desk, conversation rehearsal, CSV reconciliation and trip simulator, inspect the design reference, run offline tests and prepare the [product build prompt](docs/product-build-prompt.md). The [merchant guide](docs/merchant.md) records the generated image and its prompt.

OpenAI Codex was used on 21 December 2026 to inspect the supplied brief, transcript and sample schemas, implement the integration, local classifier, UI, tests and documentation, and run regression and browser checks. The first replay exposed an English address prefix bug. Sandbox checks exposed the pending payment state. Both checks were corrected and rerun. No hosted generative model runs in the application. No prompts, customer numbers or addresses are sent to an AI service at runtime.
