# Architecture

## Vercel deployment

`vercel.json` selects the Other preset, `dist` as the static root and `api/router.js` as the serverless function. `scripts/build-vercel.js` generates a public allowlist. The original Node servers stay outside the function dependency graph. The landing tour uses fictional data generated at build time.

```mermaid
flowchart LR
  Browser --> Pages[Static merchant and assessment pages]
  Browser --> API[Node 24 function]
  API --> Desk[Merchant sessions and operations]
  Desk --> Ledger[(PostgreSQL teams, events, threads)]
  API --> Assessment[Assessment API and flagged evaluation hooks]
  Assessment --> Cases[(PostgreSQL cases, outbox, encrypted keys, quotas)]
  Assessment --> Mock[Assessment TMS sandbox]
  Clock[Authenticated scheduler] --> API
```

The two sets of tables share a PostgreSQL schema. Merchant sessions use a hashed opaque cookie, fresh membership checks and workspace-scoped queries. Merchant writes lock their team row, recheck membership, run the same `operations.js` and `inbox.js` policies as SQLite, append new events and update changed threads in one transaction. Reads use a consistent snapshot. A function can reconstruct a case without instance-local state. This trades repeated per-workspace reads for simpler reconciliation. Large imports, frequent Inbox polling and 50,000-record workspaces still need load testing. Demo and business teams are logically isolated on PostgreSQL. Keep real buyer data out of this pilot.

Assessment state is independent of merchant sessions. A revision check commits a pending action before the sandbox call. Concurrent proposals cannot both acquire that revision. The same idempotency token survives a timeout or worker replacement. Shared quota rows coordinate concurrent TMS requests. The scheduled endpoint claims retries and advances offline reminders. Timing depends on the configured schedule. See [deployment and rollback](docs/vercel.md).

## Local merchant pilot boundary

`npm run merchant` starts a separate loopback service. The landing page serves the same fictional courier aggregate to every visitor. The four-section desk is session scoped. The assessment service below remains the only entry point to the TMS sandbox and evaluation hooks.

```mermaid
flowchart LR
  I[Anonymized CSV or manual scan] --> C[Local mapping and column removal]
  C --> V[Validate and preview]
  D[Isolated demo session] --> T[(Demo SQLite)]
  V -->|Confirm revision| S[(Merchant SQLite)]
  S --> E[Reconcile conflicts and apply fresh rules]
  E --> Q[Cutoff queue and final outcomes]
  Q -->|Review decision| S
  Q -->|Optional practice| B[Training inbox]
  B <--> A[Shared dialogue and operator policy]
  A --> M[Simulated writes only]
  B -->|Versioned training thread| S
```

`merchant/store.js` tracks teams, named users, expiring sessions, imports, scans and reviews. Scans are identified by team, carrier and source event. Shipment summaries group by team, carrier and shipment reference. A fresh preview is required if the ledger changes before import. Missing cost and missing time are independent. The role checks run in the service. A browser-only trip simulator has no connection to the database.

`merchant/inbox.js` stores optional shipment links and revisioned practice threads per team. `src/operator.js` shares takeover, release and commercial-message checks with the assessment. The merchant channel uses a simulated client, checks persisted practice timers every 15 seconds independently of browser reads and never writes training events to the scan ledger. Its customer view needs the workspace session. The [merchant guide](docs/merchant.md) describes local limits. The [product build prompt](docs/product-build-prompt.md) specifies the separate requirements for field operations.

### Local merchant evidence

The process opens `ledger.sqlite` for businesses and `demo.sqlite` for demo sessions. The session determines membership for every API request. Named owners manage accounts and imports. Supervisors set freshness rules, settle conflicting evidence and reassign work. Reviewers manage their cases, and viewers have read and export access. The server never mounts the evaluation hooks on this port.

`merchant/intake.js` appends normalized source evidence with a batch ID, mapping revision, operator and receipt time. Source identity is scoped to workspace and carrier. A missing ID uses the parcel, occurrence time and normalized status. Disputed evidence remains available to a supervisor. Decisions bind to the exact competing hashes. New variants reopen review. `merchant/projection.js` reads the legacy and current records together, separates operator reports from carrier scans and rebuilds current results. A transaction verifies the fresh version, assignee and policy when appending to the case journal. Training messages stay out of these calculations.

A single local writer and rebuild-on-read simplify inspection and rollback. The trade-off is repeated work as history grows. Load-test before hosting. `merchant/rehearsal.js` is an independent SQLite test double with no production routes. See the [release notes](docs/merchant-release.md) for migration, rollback and safety boundaries.

## Assessment flow

```mermaid
flowchart LR
  T[Dellivery sandbox] -->|Open NDR pages| P[Poller]
  E[Evaluation client] -->|AWB and tenant key| H[HTTP hooks]
  H -->|Point lookup| T
  H --> A[Conversation state machine]
  P --> A
  C[Customer web chat] <--> A
  O[Ops inbox and takeover] <--> A
  A --> L[Local intent model and policy]
  L --> A
  A <-->|Timeline, draft, outbox| D[(SQLite WAL)]
  W[Reminder and retry worker] <--> D
  W --> A
  A -->|Check PIN or submit confirmed action| R[Keyed rate limiter and retry]
  R --> T
```

**Process boundary.** One Node process serves browser assets, the API, polling and a five-second due-work loop. The browser refreshes every 3.5 seconds when visible. A standalone chat URL is a capability for one conversation. Demo access uses a random HttpOnly cookie. A separate bearer token authorizes the configured ops desk. Evaluation starts are scoped to the supplied TMS tenant key.

**Ingestion.** Poll immediately and every five minutes, following `next_page` in batches of 50. The kickoff describes dropped webhook events, so the feed is the source of truth. Deduplication uses the tenant and NDR ID. A known opt-out suppresses future openings. If a write is uncertain, suppression preserves the original job for reconciliation and stops its automatic rebooking. The evaluation path can fetch a single AWB and verify its shipment opt-out independently of the poller.

## Data model

| Record | Stored fields and invariants |
|---|---|
| `tenants` | Key fingerprint, IV, ciphertext, authentication tag. One client and rolling rate budget per fingerprint. AES-256-GCM uses a local key with owner-only file permissions. |
| `cases` | Random conversation ID, workspace scope, NDR ID, AWB, next due time and JSON record. Unique on scope and NDR. Indexed by scope and AWB, and by due time. |
| Conversation record | Display name, language, city, brand, payment, amount, reason, status, timestamps, draft fields, pending action, final outcome and ordered events. Each event has time, role and text. Customer phone is excluded. |
| Embedded write job | Action, validated payload, random idempotency key, attempts and next retry. Stored atomically with the confirmation and event history before dispatch. |
| `suppressed` | Tenant-specific keyed digest of normalized phone digits. Suppresses additional local conversations for the same contact when a phone is available. |

## Decision policy

`src/nlu.js` extracts dates in IST, slots, PIN, address and landmark. Script and vocabulary cues select response language. For ambiguous intents, a local nearest-neighbour model compares character-trigram vectors with curated examples using cosine similarity. Below the threshold the agent redirects and eventually hands off. Neither the classifier nor a customer-provided instruction can issue a transport request directly. `src/copy.js` contains reviewed-path templates and configurable language, tone and action lists. `src/agent.js` owns the transition rules.

1. Open with the NDR reason. If silent, send one reminder and wait another interval before assigning ops. While human-controlled, record new messages without agent replies. Taking over clears outstanding proposals.
2. STOP has priority, including during takeover. Acknowledge it once, suppress locally and submit opt-out. End abusive chats politely. Commercial requests receive a fixed refusal. The ops composer blocks common promise terms, which is a basic guard against accidental offers.
3. For an address, require a house number, landmark and six-digit PIN. Ask the TMS before proposing the address. Preserve the shipment city. For a slot, permit today through day three in IST, excluding Sundays. Revalidate the date on confirmation. Return requests, including “never ordered”, require confirmation.
4. Read back the proposal. Only a positive confirmation can enqueue a normal write. Corrections replace the proposal. Confirm success after TMS acceptance. Prepaid remains pending until the customer pays.

## Delivery guarantees and failure paths

- Serialize turns and background jobs per conversation in memory. A concurrent second confirmation sees a terminal state. Store one write token before first dispatch. Persisted jobs resume after restart.
- Send the identical `Idempotency-Key` and body after timeouts, dropped responses, 408, 429 and 5xx. Limit calls to 30 per rolling 60.5 seconds per key, respect `Retry-After` and apply exponential backoff with jitter. A restart resets the local window, so the remote 429 remains authoritative.
- After five failed attempts, put transient jobs on a delayed retry schedule and show ops the uncertainty. Permanent client errors require manual reconciliation with TMS. Never rebook an uncertain shipment under a new identity. Deduplication assumes TMS honors the header for the recovery period.
- The audit timeline records the failed scan, ingestion, messages, reminders, takeover, validation, proposals, confirmation, requested write and final or queued disposition. Internal HTTP retries belong to the same logical write. It does not import unrelated courier history.

## Trade-offs and operating limits

SQLite and process-local locks keep a single pilot instance simple. For multiple replicas, move the outbox to transactional shared storage with row leases, partition workers by tenant and coordinate quotas externally. At 2,000 events the full poll needs 40 requests before retries. A larger rollout should ingest webhooks immediately and reconcile misses via a cursor. Paginated open lists can move between reads.

There are no LLM prompts or request-body logs. Error logs contain only generic labels and status. Raw addresses supplied in chat are necessary to confirm and write the correction, and remain in the local case history. TMS credentials are encrypted at rest but the local vault key shares the volume. Restrict and encrypt the volume, move the key to managed secrets, rotate access and enforce deletion windows before handling real data. Replace shared ops tokens and persistent chat links with agent SSO, role checks and expiring customer links. Rate-limit public ingress and redact capability URLs at the proxy. Production opt-out needs an authoritative cross-system consent feed.

The public demo deliberately uses synthetic fixtures. Both the demo and sandbox use the same state machine and UI. The sandbox is the only source for authoritative serviceability and shipment state. The cost and rescue metrics are operational proxies until final scans and a control cohort are available.
