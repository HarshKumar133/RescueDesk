# RescueDesk · First local merchant release

This release helps a two-courier operations team decide what to check, record its own work and reconcile the result. The business hypothesis is that working before the dispatch cutoff prevents enough avoidable returns to pay for the additional effort. No partner results or operating permissions have been obtained.

| Status | Scope |
|---|---|
| Working locally | Named workspaces, mapped and manual intake, protected reviews, ownership, portal activity log, conflict decisions, scan reconciliation, shift report, filtered CSV and scenario calculation |
| Simulated | Demo, Inbox, customer view, four languages, human takeover, reminders, parcel and parked-rider exercises, provider outage and recovery tests |
| Blocked on evidence | Authorized extracts, live courier policy, buyer consent and identification, carrier and channel contracts, hosted security review, staffing, native-language review and measured commercial value |
| Approved for live use | |

## Run a shift

Use Node 24 and `npm run merchant` from this directory. The application listens on [127.0.0.1:3211](http://127.0.0.1:3211). It reads no sandbox keys. Settings and data live on this computer. Use synthetic records only during this evaluation.

1. Open [Import](http://127.0.0.1:3211/desk#imports) as a demo visitor. **View a worked shift** runs the P17 exercise on a fresh, empty, in-memory ledger. It leaves the demo queue intact. **Try two sample files** opens separate Blue and Red layouts with fresh timestamps for hands-on practice. Use it once per new demo. Repeatedly generating different timestamps for the same source IDs intentionally triggers conflict review.
2. Expand the column mapping, inspect discarded fields and confirm the time zone per file. The templates use explicit offsets. A supplied offset wins over the IST or UTC setting for unzoned dates. Give a layout a name to save an owner-only version. Preview the normalized rows, errors and counts. Confirm the displayed revision. A stale import needs a new preview. If interrupted, keep the tab open and check history before retrying.
3. Open **Shipments** and search for `P17`. Check both courier names. Read the earliest cutoff, source age and permission. Red owns its contact. Leave it on hold. Open Blue with Enter, Space or a tap. Choose **Claim case**, set a review time before cutoff and record it. Find it again under **Mine**. A stale claim reports the current owner.
4. Reopen Blue. Accept, revise or dismiss the proposed review step with a reason. Log an existing portal request using **Log portal activity → Retry requested in portal**, an opaque reference, occurrence time and follow-up. Use explicit zero only for known zero cost or time. The result moves to **Waiting on carrier**. No portal action is sent. A reported buyer preference and a portal request have separate evidence references.
5. In the demo, use **Add scan** with the same reference and courier to rehearse acceptance, the next attempt and delivery in that order, using distinct actual observation times. The form uses minute precision. Use the worked shift for a repeatable exercise without waiting. A portal report, claim or chat cannot supply delivery proof.
6. In **Outcomes**, open each exception count, inspect the filtered cases and export the scoped rows. **Print report** uses a compact shift layout. The [example handoff](supervisor-report.md) explains the result. Use **Refresh** to recheck data during a cost scenario. Unsaved scenario values stay in the current page for that cohort.
7. For a separate empty business ledger use [Create a workspace](http://127.0.0.1:3211/desk?account=register). Use **Manage team** to add a second named operator. Try a handoff, supervisor reassignment and revocation in two browser profiles. Each browser profile shares one session across tabs. An eight-hour session is required for the practice customer view too. Store no real buyer information there.

**Start of shift** · Get independent status and cutoff reports. Resolve rejected rows, stale scans and contradictory evidence first. Check same-order splits, contact ownership, controls and prior outreach. Claim the closest eligible deadline. Escalate if the manifest is missing.

**During the shift** · Record the source and next review for every open decision. Use the carrier's own authorized process outside this desk. If the evidence changes, reopen the case. A supervisor can retain one disputed version after checking the original source. A new variant reopens the question. If none is trustworthy, leave it blocked.

**Handover** · Check overdue and unassigned cases, missed cutoffs, retry acceptances without later attempts, other-party outreach, incomplete costs and final scans. Hand off with a deadline. Compare the printout and exported rows with dispatch. Keep the report inside the approved workspace.

## Local verification and fixtures

| Command | Observed locally |
|---|---|
| `npm test` | 54 passing tests, including the existing assessment and trip tests, 23 additional shift tests, no skips |
| `npm run readiness` | All 14 targeted probes pass. The pack contains 985 first-attempt COD events, 506 with candidate reasons, 613 missing language values and 130 distinct ordered dialogue sequences. |
| `npm run eval` | 300/300 known samples under a controlled clock and mock transport |
| `npm run merchant:replay` | 2,000 distinct shipments imported, 2,000 repeats skipped, all 2,000 require review |
| `npm run merchant:language` | Eight synthetic checks each in English, Hindi, Hinglish and Tamil, with separate fictional merchants and later dates. Two correct clarifications per language. Zero unsafe proposals, simulated unsafe commits, missed stops or unnecessary escalations in this set. |
| `npm run merchant:shift` | Starts empty. Both P17 cases, claim collision, portal activity, acceptance, attempt, delivery and next-day replay confirmed. |
| `node --check` and `git diff --check` | JavaScript syntax across both applications, scripts and tests, plus tracked whitespace |
| Browser checks | 360, 820 and 1280 CSS pixels. Demo mapping, discarded personal column, keyboard import and shipment review, claim and portal log, Tamil replies, handoff draft separation, report drilldown, interrupted preview and retry after local restart. |

The private files are needed only for the two pack replays and pack statistics. The [fixed fixture directory](../merchant/samples/shift/) contains `blue.csv` and `red.csv` followed by `accepted.csv`, `attempted.csv` and `delivered.csv`. These are historical fixtures for 21 December 2026. Import the pair together, then each update separately in a disposable workspace. The real clock can make historical cutoffs expire. The worked shift and CLI inject the intended clock. The other two sample downloads are regenerated with fresh dates. Reuse the same saved bytes to exercise deduplication.

Synthetic checks cannot establish how accurately the system handles unseen customers. The two independent language reviewers and real merchant/time split are pending. No hosted smoke test, live send, carrier change, deployment, vendor account, real customer test or physical device study was performed for this release.

## What changed from the baseline

The previous suite had 31 tests. The 14 probes and 300 supplied conversations already passed. Four observed gaps determined the initial tests.

| Evidence and gap | Proof in this release | Files |
|---|---|---|
| Tamil greeting followed by English choices | Both responses to every localized choice, including a Saturday with Sunday unavailable | `merchant/web/labels.js`, `merchant/web/inbox.js`, `test/shift.test.js` |
| Changed source event could leave the prior value actionable | Import in either order. Hold both, exclude spend, require an owner or supervisor and reopen on new evidence. | `merchant/intake.js`, `merchant/projection.js`, `merchant/store.js` |
| Viewing the Inbox advanced time | Advance with no browser, reopen the database, race two fake workers, observe one eligible reminder. | `merchant/inbox.js`, `merchant/server.js`, `merchant/rehearsal.js` |
| A resolved practice chat looked like parcel recovery | Show chat status beside carrier proof. Assert unchanged shipment counts and costs after simulated confirmation. | `merchant/web/inbox.js`, `test/inbox.test.js`, `test/shift.test.js` |

| File | Responsibility |
|---|---|
| `merchant/ledger.js` | Shared strict CSV parser, supported aliases and fields, time and money validation, baseline lanes and scenario arithmetic |
| `merchant/intake.js` | Additive migration, mapping profiles, evidence identity, preview revision, collision grouping and append-only imports |
| `merchant/projection.js` | Rebuildable shipment state, consent holds, freshness, filters, trial and reach calculations |
| `merchant/store.js` | Authentication, team permissions, policy versions, claim transaction, assignment and decision journal |
| `merchant/server.js` | Separate demo and business SQLite connections, authenticated API, allowlisted assets, scoped CSV and timer |
| `merchant/inbox.js` | Linked evidence, takeover, practice safeguards, persisted reminder state and proposal invalidation |
| `merchant/rehearsal.js` | Offline action contract, pause scopes, durable jobs, receipt replay, uncertainty and reconciliation with injected fake transport |
| `merchant/samples.js`, `merchant/shift-example.js`, `merchant/samples/shift/*.csv` | Synthetic eligibility evidence, two courier layouts, clock and later scan fixtures |
| `merchant/web/index.html`, `merchant/web/desk.js` | Existing four-section shell, import and review UI, roles, keyboard access and worked example |
| `merchant/web/map.js` | Browser-only column removal, saved mappings and normalized preview request |
| `merchant/web/shift.js`, `merchant/web/shift.css` | Queue filters, evidence forms, conflict selection, responsive report, print and calculator |
| `merchant/web/labels.js`, `merchant/web/inbox.js` | Language choices, simulation status, operator controls and separate in-memory drafts |
| `scripts/merchant-shift.js`, `scripts/merchant-language.js`, `scripts/merchant-copy.js` | Reproducible shift, separate synthetic language evaluation, SQLite backup and rollback copy |
| `test/shift.test.js`, `package.json`, `.github/workflows/check.yml` | Added regression coverage, commands and local-only checks in the workflow definition |
| `README.md`, `ARCHITECTURE.md`, `docs/merchant.md`, `docs/merchant-release.md`, `docs/supervisor-report.md`, `docs/field-validation.md`, `docs/decision-log.csv` | Entry points, storage, operation, handoff and field decisions |

## Storage, backup and rollback

The runtime uses `data/merchant/ledger.sqlite` and `data/merchant/demo.sqlite`. The demo is disposable. The version 2 migration reads legacy `scans` in place. It creates `records`, `journal`, `profiles`, `policies`, `decisions_v2` and `audit` in a transaction. Opening the ledger again is safe. A newer schema is refused. Legacy records missing current permission evidence require review. Keep the ledger private. The files are unencrypted.

Before moving an existing installation, stop the old process and save a pre-upgrade snapshot. Use a new destination name for every copy. The following commands illustrate backup and a separate restore drill.

```sh
npm run merchant:copy -- data/merchant/ledger.sqlite data/before-upgrade
npm run merchant:copy -- data/before-upgrade/ledger.sqlite data/restored
PILOT_DATA_DIR=data/restored PILOT_PORT=3212 npm run merchant
```

The copy command uses SQLite online backup, clears sessions on the copy, checks integrity and refuses existing destinations. Compare case counts, a disputed case, staff access, source batches and a recent decision before accepting a restored copy. Keep the original untouched. The automated restore test uses temporary synthetic databases. No backup of a user's business data was created as part of testing.

To roll back, stop the new app, preserve the current ledger and point the prior application at a fresh copy of the pre-upgrade snapshot. If a compatible snapshot is unavailable, `npm run merchant:copy -- data/merchant/ledger.sqlite data/legacy-copy --legacy` archives the six new tables on the copy, resets the schema marker, expires sessions and disables supervisor logins there. The older application sees legacy scans only. A legacy copy cannot operate the v2 queue. Reconcile later work against the preserved v2 original before switching versions. Never overwrite a database or retry an uncertain action after a restore.

## Deployment boundary

The local service uses a single Node process and reconstructs summaries from SQLite on demand. The 50,000-record cap is a guard, not a measured capacity. Before hosting, benchmark the expected peak, add managed sign-in, recovery, encrypted storage, tested key rotation, encrypted backups, retention and deletion, access monitoring, rate controls and a named incident owner. Verify privacy obligations and data handling with the merchant and counsel for the proposed launch date. Remove demo entry points from any real-data installation.

No live connector is registered. Event reads, manifest state, slots, cutoff, submission and lookup are fixture-only or simulated. No production signature verification, provider quotas, template approval or deduplication window is assumed. The rehearsal worker requires explicit merchant, courier and action grants. It checks the latest manifest, active operator, version, permission and expiry. Pause and STOP can stop further work while lookup continues. After a missing response, retain one uncertain action and use the same key for lookup. Only definitive rejection or documented absence within a deduplication window can permit a bounded retry. Without proof, reconcile manually. This worker has no HTTP endpoint.

See the [field guide](field-validation.md) for who can change these decisions.
