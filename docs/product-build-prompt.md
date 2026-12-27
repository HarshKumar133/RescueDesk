# RescueDesk | Build a delivery recovery product merchants can use

## Assignment

Act as the product engineer and field partner for RescueDesk. Work in the existing **Accio Job Round 2** repository. Turn the current merchant pilot into a tool a logistics supervisor can run at the beginning and end of a shift. Ship working software, migrations, tests, sample data and a short operating guide. Start with the smallest complete workflow below. Keep a record of assumptions and mark anything requiring partner evidence as unverified.

**The first customer** is an Indian direct-to-consumer brand shipping cash-on-delivery orders with two couriers. Its operators work from spreadsheets, messaging tools and carrier portals. The logistics head pays, the operator works the queue, the buyer makes a delivery choice and the dispatch team controls whether it can be fulfilled. Treat this customer profile as a hypothesis to validate.

**The promise to test** is that a merchant can identify a preventable miss before the dispatch cutoff, avoid contacting the buyer twice and verify the final result across carriers. At the end of the shift the supervisor should be able to answer five questions.

1. Which parcels still have time for a retry, and how do we know?
2. Who owns each case, and has the courier or anyone else already contacted the buyer?
3. What did the buyer request, who approved it and did dispatch accept it?
4. Which accepted requests were actually attempted, delivered or returned?
5. How many staff minutes and rupees did this cost compared with the merchant’s existing process?

**Default scope for this run** is the read-only merchant release in sections 1–5, including an offline rehearsal of the failure cases in section 8. Keep external messaging and carrier changes disabled. Sections 6–7 specify gated follow-up work. Implement their test doubles and contracts where useful for the first release. Do not deploy, publish, create vendor accounts, spend money, contact anyone or touch live orders. If provider access is missing, finish all independently testable work and state the precise evidence needed to proceed.

## 1. Inspect the project and establish the baseline

Read `README.md`, `ARCHITECTURE.md`, `docs/discovery.md`, `docs/product-plan.md`, `docs/pilot-kit.md` and `docs/merchant.md`. Check the actual code and tests before relying on older findings. Run `npm test` and `npm run readiness`. When the ignored pilot files exist, run `npm run eval` and `npm run merchant:replay`. Report skipped checks accurately. Never print raw pilot rows, secrets or customer identifiers.

| Existing surface | Keep working | Gap to close |
|---|---|---|
| `npm run merchant`, `merchant/server.js`, `merchant/store.js` and `merchant/ledger.js` | Local Node and SQLite, named workspaces, owner/reviewer/viewer roles, two generic CSV layouts, manual scans, review labels and reports | Real field mappings, source evidence, fresh eligibility, ownership, conflict resolution, later scans and a daily operator routine |
| `merchant/web/` and `merchant/inbox.js` | Landing page, Shipments, Inbox, Outcomes, Import, mobile layout, fictional customer view and operator takeover | Reliable handoff, case-level action history, explicit waiting states and a clean separation between training and observed activity |
| `server.js`, `src/`, `public/` | Preserve the original assessment and both `POST /api/eval/conversations` and `POST /api/eval/conversations/{id}/messages` contracts behind their existing flag | This sandbox uses a different identity and data store. Never expose the hooks in the merchant service or forward a merchant credential to them. |
| `merchant/web/trip.js` and `/trips` | Isolated same-trip simulator | No authenticated partner feed or evidence for the example 90-second limit |

Use the following local findings to design tests. Recompute them if the input changes.

- The supplied 2,000 events have 2,000 distinct shipment references. Of 985 first attempts, 506 are COD cases marked unreachable or requesting a later delivery. Language is missing on 613 events. The redacted import lacks verified cutoffs and contact permission. All 2,000 should need review. Do not fabricate missing evidence to improve the dashboard.
- The 300 dialogue samples contain only 130 distinct ordered buyer-turn sequences. The existing replay and 14 targeted probes pass locally. They exercise fixtures, a controlled clock and simulated actions. Keep a separate unseen evaluation.
- The brief’s 18% first failure rate, 31% RTO baseline, ₹150–200 freight exposure and ₹10 per rescue are hypotheses for a new merchant. The pack lacks the dispatched population, final scans and counterfactual required to validate them.
- Existing carrier products such as [Delhivery SmartNDR](https://help.delhivery.com/docs/smartndr) already offer outreach. Establish where work still falls between systems and whether a separate product earns its cost.

Reproduce four concrete gaps before changing behavior. Trace each one to a test, then verify the fix.

| Current behavior to inspect | Proof required in the next release |
|---|---|
| A Tamil greeting in the merchant Inbox can still display “Tomorrow morning” and “Return it” in English. | Localize all visible buyer choices and error messages. Test each button through the agent in all four languages, including a date when tomorrow is unavailable. A translated label must retain its intended action. |
| The importer reports a repeated ID with changed content, yet the earlier row may still qualify for review. | Import both permutations. The same parcel is blocked in each until a reviewer resolves the conflict. |
| Training reminders advance when the list is read. | Keep practice offline. In a separate fake-provider test, advance a durable reminder job with all tabs closed, then restart the worker. Only one eligible reminder can be submitted. |
| A training chat can say “Resolved” while its parcel remains open. | Label this as a conversation result and link to the independent carrier evidence. A replayed message or practice outcome cannot affect delivered counts, billing or trial results. |

Return a short baseline table with evidence, gap, proposed test and affected files. Then proceed with implementation in the same run. Preserve existing user changes and keep the local demo runnable without external API keys.

## 2. Validate the commercial problem in parallel

Prepare a short field guide and blank decision log. Use the existing pilot kit. Separate observations, statements from the brief and engineering assumptions. Never invent interviews, signed permissions, carrier capabilities, quotes or pilot results.

- Ask three brand operators and three small traders to walk through their last five misses. Include someone satisfied with the current carrier tool. Record who noticed each failure, when the queue arrived, time spent, the real dispatch deadline, last contact, allowed actions and eventual scan. Have a supervisor explain one incorrect reschedule.
- Ask a courier operations lead for authoritative status definitions, eligibility rules, retry limits, source timestamps, cutoff changes, idempotency guarantees, lookup options and escalation contacts. Ask finance which costs actually disappear after a successful retry. Ask the buyer what they would have to see to pay for and renew a pilot.
- Request four to eight weeks of approved, pseudonymous shipments, events, actions and final outcomes with sufficient follow-up for returns. Ask separately for the full dispatched denominator. The merchant retains the identity lookup. Obtain the handling and deletion agreement before accepting any real extract.
- Test a paid reconciliation audit first. Measure setup effort, daily staff time, repeated use, cases missed by existing tools, actual invoice savings and willingness to renew. If no partner can supply final outcomes, report a process audit only. If a native tool already solves the problem at lower total cost, document that conclusion.

Until fieldwork is authorized, use synthetic reports covering the same cases. Keep a list of unanswered questions with a decision owner and the feature each question blocks.

## 3. Build the first usable shift

Deliver this experience through the existing four sections. A new merchant must be able to finish it without a developer, an integration key or a terminal.

### Import

1. Keep demo and business data visually and physically separate. A new business starts empty. Offer two sample downloads and a mobile **Add scan** path. Never seed sample shipments in a real workspace.
2. Preview two differently formatted courier exports. Let an owner map supported operational columns, confirm the time zone, save a versioned mapping and preview normalized values. Keep the original reason code alongside the normalized one. Strip personal columns locally before transmission or reject the file with clear correction instructions. Reject unexpected fields server-side. Do not save raw reports or echo bad cells to logs.
3. Support the separate shipment, event, action and trial records described in `docs/pilot-kit.md`. Maintain the current redacted scan format for backwards compatibility. Validate references, amounts, timestamps, currencies, duplicate headers, encoding, limits and safe spreadsheet export. Show row numbers, reasons and totals. Require confirmation of a specific preview revision before committing.
4. Deduplicate by workspace, carrier and source event ID. Scope a parcel by workspace, carrier and shipment reference. Preserve split parcels under one order. Handle missing event IDs using a documented fallback and flag ambiguous matches. If two rows reuse an ID with different contents, quarantine the conflict, block eligibility and retain both pieces of evidence for an authorized reviewer. Never let import order decide the winner.
5. Record both occurrence and receipt times, source batch, mapping version and operator. Replaying a file, retrying a failed upload or receiving a late event must converge on the same shipment state. Corrections append evidence with a reason. A missing row in a later export proves nothing about delivery.

### Shipments

- Show time left in IST, source and age of the last carrier update, current attempt, reason, contact owner, case assignee, next action and what blocks it. Keep the case assignee distinct from the organization allowed to contact the buyer. Sort actionable cases by cutoff. Provide **Mine**, **Unassigned**, **Due soon**, **Waiting on carrier** and **Needs verification** filters. Include keyboard access, mobile cards and helpful empty and stale-data states.
- Implement claim, release, handoff and supervisor reassignment with an optimistic version check. If two agents claim the same case, one wins and the other sees who owns it. Record actor, time, previous state and reason. Require a next review time for unresolved cases and surface overdue items to the supervisor.
- Show **Ready for review** only for a current first-attempt COD failure, unreachable or later-delivery reason, valid future cutoff, permitted retry, verified merchant contact ownership and permission, no existing retry, no suppression, no conflicting scans and no active carrier outreach. Exclude trial controls, disputed, high-risk and expired cases. A CSV permission flag alone never enables a live send.
- Explain why a case is held and how to resolve it, such as “Cutoff missing. Ask dispatch for the manifest deadline.” Derive freshness thresholds from a versioned carrier policy. Unknown evidence stays visible for review. Check again when the case is opened and before every approval or attempted action.
- Let staff record what they did in their existing authorized portal using a constrained action type, timestamp, reference and follow-up deadline. Distinguish **operator reported** from **carrier verified**. A user marking a task complete must never create a delivered scan.

### Inbox

- Preserve chat search, language and reason filters, list, thread, details, timeline, linked shipment, customer preview and human takeover. Add clear assignee, elapsed time, escalation deadline, consent state and carrier status. Keep simulation permanently labeled even on narrow screens and in exported records. Do not blend practice messages, approvals or simulated transport responses into operational metrics.
- Keep drafts isolated by workspace, conversation and sender role. Preserve focus, selection, filters and scroll position across refresh. During takeover, pause automated replies and reminders, invalidate old proposals and show the assigned human. On handback require a fresh choice. The next operator should see what the buyer requested and what remains unverified.
- In read-only mode, generate draft recommendations only. The operator can accept, edit or dismiss a recommendation with a reason. Approval records a decision for review. It cannot trigger external activity. Allow activity to be recorded from an existing channel with an opaque evidence reference.

### Outcomes

- Provide a shift report with unassigned cases, missed cutoffs, other-party outreach, accepted requests missing attempts, conflicting scans, missing costs and overdue follow-ups. Each total opens the matching filtered rows. A supervisor can export those rows with source evidence and scope. Exclude raw chat text and direct identifiers.
- Separate request, carrier acceptance, completed next attempt, delivery, return initiated, return received, cancellation, loss and unknown. Track message receipts separately from parcel scans. Make incomplete cost or final-status coverage visible. Expose import lag and the last refresh time.
- Keep the existing landing page and product tour. Its examples must always use fictional data. Do not advertise unsupported integrations, customer logos, pricing, real-time delivery guarantees or unmeasured savings.

### First-shift usability check

Give a first-time operator only the two redacted sample files. Ask them to identify the next expiring parcel, explain a held case, record a manual decision and locate the eventual delivery proof. Time the exercise, count help requests and record where they hesitate. As an initial design target, aim for a useful queue within ten minutes and completion without the engineer. Confirm that target with the merchant. Repeat the five-case task on a phone. If the existing portal is faster with the same accuracy, document the additional steps and simplify before adding automation.

### Worked test case

Use a fixed test clock in Asia/Kolkata and fictional references. At 14:05 import a first failed attempt for `Blue / P17` that occurred at 13:52. Its cutoff is 14:30. It has documented merchant contact permission, no prior retry and an available reattempt. Show **25 minutes left** and **13 minutes ingestion delay**. A second courier also uses `P17` and owns its own contact. Keep that case on hold. If two operators claim Blue’s case simultaneously, exactly one succeeds. At 14:10 record a portal request. At 14:13 import its acceptance. At 16:00 import an attempted scan. The delivery total remains zero until the 16:06 delivered scan arrives. A duplicate acceptance and an older failure arriving tomorrow must not reopen it. The audit must explain every transition.

## 4. Make the evidence trustworthy

Use a stable merchant ID independent of credentials. Extend existing modules and supply reversible migrations. Maintain an append-only business event history and rebuildable current state. Keep sensitive data separately deletable. Prefer the existing single-process stack for the local release. Justify new infrastructure with an observed constraint.

Store and validate the following minimum relationships.

| Record | Essential evidence |
|---|---|
| Workspace, membership, carrier account | Stable IDs, role, active state, credential reference, revocation time and permitted scope |
| Shipment, attempt, scan, import | Carrier and opaque references, source ID, reason, occurrence and receipt times, provenance, version, conflicts |
| Policy and eligibility snapshot | Rule version, attempt, contact authority, expiry, allowed action, last verified state, decision and reason codes |
| Claim, conversation and operator decision | Shipment and attempt, assigned operator, mode, language, revision, proposal version, evidence, follow-up and SLA |
| Consent and suppression | Scoped recipient token, authorized sender, purpose, channel, evidence source, time and revocation. Keep the lookup outside analytics. |
| Action and reconciliation | Immutable action ID, approval, protected payload reference, provider key, request and acknowledgment times, uncertain state, provider reference and final evidence |
| Outcome, cost and trial | Final scan, source, cost in paise, staff seconds, missing-value flags, assignment unit, eligibility version, arm and observation window |

Enforce tenant and role checks on every read, write, search, export and background task. Use the authenticated session for workspace identity. A viewer cannot mutate cases. A reviewer cannot import or manage membership. Introduce supervisor permissions explicitly and test them. Recheck access on long-lived sessions and queued work. Scope contact suppression to the approved sender and purpose across its orders, including human sends, without exposing another merchant’s records.

Before any hosted trial, add managed authentication and recovery, secure session handling, request-origin checks, rate controls, audit of privileged access, protected secrets, encrypted storage and backups, retention and deletion jobs, restore tests and an incident owner. Remove demo entry points from real-data environments. Use a documented migration and rollback plan. Exclude phone numbers, addresses, tokens, free text and customer links from model inputs, proxy logs, traces, error reports, analytics and fixtures. Test with synthetic canaries. Ask the merchant and counsel to verify India-specific duties against the [commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) and [DPDP Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) as of the intended launch. Do not claim regulatory clearance.

## 5. Measure business value

Use one eligible shipment once per predefined cohort, retaining silent, opted-out and unresolved cases in the assigned arm. Distinguish an observational comparison from a controlled experiment. A label imported from CSV is insufficient proof of randomization.

- **Week one** — observe time to first useful queue, minutes per case, claim conflicts, missed cutoffs, data freshness, corrected recommendations, unanswered cases, complaints, opt-outs, duplicate contacts, unauthorized actions and next-day use. Compare the same tasks against the existing workflow. Keep a daily issue log.
- **Reach** — count verified first outbound delivery within 30 minutes of the failed scan over all eligible assigned shipments. Show attempted, provider-accepted, delivered, failed and replied separately. No receipts means unknown reach. Show median and p90 scan-to-acceptance delay including retries, plus the age of cases still open.
- **RTO** — final return receipts divided by all eligible assigned shipments at the agreed maturity date. Report initiated returns separately. **Next-attempt success** is deliveries on the next run divided by completed next attempts. Show requests never attempted. Do not derive a fleet-wide failure rate from failure-only data.
- **Impact** — predeclare the primary measure, maturity horizon and minimum commercially useful effect. Assign eligible buyers consistently before intervention and keep repeat buyers in one group where permitted. Compare against usual care. Report arm sizes, exclusion counts, absolute differences, uncertainty, final-status coverage, and bounds if missing outcomes favored either group. Recalculate sample size using merchant data. Avoid causal claims for a small feasibility run.
- **Economics** — additional deliveries equal assisted volume times the difference in delivery rates. Incremental spend equals assisted spend less control spend scaled to assisted volume. Include messaging, provider, compute, staff, repeat trips, setup and support costs exactly once. Divide spend by additional deliveries only when lift is positive and costs are complete. For zero or negative lift show “No additional deliveries demonstrated.” Report avoided freight separately from margin. Keep unknown costs distinct from explicit zeroes.

Use this arithmetic test. At 1,000 eligible shipments, a seven-point fall in final returns and an independently measured seven-point increase in deliveries, ₹175 avoidable freight and ₹5,000 incremental spend imply 70 avoided returns, 70 additional deliveries, ₹7,250 net freight savings and ₹71.43 per additional delivery. The project can save money while missing the brief’s ₹10 target. At two points of return reduction, net freight savings fall to −₹1,500. Label these examples as scenarios. Confirm the merchant’s definition of cost per rescue before quoting a fee.

## 6. Specify the gated live workflow

Build behind separate per-merchant, per-carrier and per-action switches. Default every external effect to off. Allow a supervisor to pause outbound activity immediately while status reads and reconciliation continue. No button, replay, scheduled task or retry may bypass the switches.

**Carrier adapter.** Define capabilities for reading events, fetching current state, available slots and deadlines, submitting a retry and looking up a request. Document which are confirmed, unsupported or unknown. Use signed webhooks where supported, durable deduplication, cursor-based polling with overlap and periodic reconciliation. Respect documented limits, reserve quota for urgent actions, honor retry delays and apply bounded backoff with jitter. The assessment’s 30 requests per minute, 50 rows per page, Sunday exclusion and slot windows apply only to its mock service. A PIN check cannot authorize rerouting.

**Buyer channel.** Recheck the [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/) and [platform pricing](https://whatsappbusiness.com/products/platform-pricing/) for the chosen sender. Require evidenced permission and approved localized templates for initiation and outside the 24-hour buyer-message window. Silence never opens that window. Verify provider signatures and replay protection before processing events. Record delivery and failure receipts. Recheck suppression, contact owner, quiet hours and cutoff before every send. Allow at most one permitted reminder, then hand off to a staffed queue. Stop after opt-out, takeover, closure, reassignment of contact or expiry. Do not store real customer data in the training inbox.

**Conversation policy.** Support English, Hindi, Hinglish and Tamil with explicit language switching. Use local parsing or minimized, redacted inputs. Treat model output as a suggestion. Validate with deterministic rules, authoritative slot availability and role checks. Repeat the exact date, slot, time zone and masked reference before confirmation. Bind confirmation to that shipment, attempt and proposal version. An ambiguous “yes” across two orders must trigger clarification. Recognize negation, corrections, shared phones, wrong recipients, payment disputes, abuse and off-topic replies. Route unsupported media or uncertain intent to a human. Test naturally phrased opt-outs in each language. Never collect payment secrets or promise a refund, discount, free delivery or an unconfirmed slot.

**First live action.** With separate written approval, allow one staffed carrier lane for a buyer-confirmed, human-approved retry to the original destination. Keep returns, address edits, prepaid conversion, outbound voice and unattended writes disabled. Before execution, re-read the latest manifest state, consent, active owner, policy, proposal, approval and cutoff. Ask for a fresh decision if facts changed. Persist one logical action and durable job atomically before dispatch. A lost response leaves the action uncertain. Query the provider first. Retry identical content under the original key only within its documented deduplication guarantee. Otherwise require manual reconciliation. Preserve uncertain action evidence through STOP, process restarts, credential rotation and backup restoration. Never issue a replacement booking because a response timed out.

## 7. Offer distinct paths for smaller and faster businesses

**Small trader.** Keep a phone-first daily queue with one manual entry, an optional saved courier mapping, a clear next step and a one-tap return to an approved existing portal. Time five cases against the native workflow. Track onboarding cost, repeat use and support burden. If the operator spends longer or cannot cover the cost, test a light audit or reseller route before building a subscription.

**Local retailer with riders.** Rehearse “gate unclear” with the rider safely parked, an authenticated buyer and a dispatcher. Permit only approved entrance or meeting choices at the original destination. Require verified handoff, elapsed wait and a safe fallback.

**Zepto or Blinkit-style enterprise.** Keep this as a separate partner study. Require an authorized sponsor, authenticated order and rider surfaces, assignment version, trip status feed and partner-defined expiry. Invalidate all directions immediately on rider reassignment, timeout, cancellation or delivery. Disallow location changes, off-platform payment and automatic extension of rider wait. Track same-trip completion, p90 waiting time, support contacts, spoilage, cancellations and safety complaints. Never claim a partnership or infer access to internal APIs from a public site. Do not use parcel RTO savings to price this workflow.

## 8. Prove the result and specify when to stop

Automate the following with synthetic fixtures and deterministic clocks. Exercise both the API and the user-facing flow. Retain regression coverage and show failures honestly.

| Scenario | Required outcome |
|---|---|
| Same AWB across two tenants and two carriers, revoked reviewer, expired customer view | No cross-scope visibility, export or action |
| Replayed CSV, different payload under an existing ID, outdated preview, unknown status, late scan | No duplicate cost or case, conflict quarantined, stale commit blocked, explicit review path |
| Two agents claim one shipment, takeover during confirmation, changed cutoff before approval | Exactly one owner, invalid proposal cannot execute, updated reason visible |
| “कल सुबह मत आना”, “kal shaam nahi, subah aana”, “நாளை மாலை வர வேண்டாம்” | No rejected slot or accidental return. Clarify any ambiguity in the buyer’s language. |
| “Wrong number”, “I already paid”, “I never ordered”, ambiguous “yes”, address outside route | Stop disclosure or payment requests as appropriate, preserve evidence, route for verification, no automatic changes |
| STOP on a second order while a reminder is queued and a booking response is lost | Zero further outreach for that sender and recipient, one uncertain action retained, no second booking |
| Duplicate receipts, timeout after commit, late delivery, 429, 500, restart and two workers | At most one confirmed retry, no invented success, observable backlog, bounded retries and safe recovery |
| Missing final scans, cancelled parcel, unknown staff cost, no positive lift | Denominators intact, missingness exposed, no invented ROI or cost per rescue |
| Dispatch reassigns a parked rider before the buyer responds | Old reply ignored, dispatch controls the next step |
| 360 px phone, tablet, desktop, keyboard-only navigation, network interruption | Complete import, queue review, thread, handoff and report with no lost edits or inaccessible controls |

Create a separate held-out language test split by merchant and time. Use two reviewers for high-impact disagreements. Report unsafe proposals, unsafe committed actions, correct clarifications, missed opt-outs, unnecessary escalations and performance by language. Existing gold samples are regression checks.

**Proposed launch gates** must be agreed with the design partner. Reconcile a supervised sample of 100 cases with zero wrong shipment joins. Demonstrate the pause switch, manual fallback, recovery drill and a staffed escalation path. Require merchant, carrier and privacy approval before any live activity. Pause the affected workflow immediately on a wrong-recipient disclosure, unauthorized action, incorrect booking, duplicate booking or post-opt-out message. Verify the manifest with dispatch, preserve evidence, brief the owner, add a regression test and require a named restart decision. Target at least 98% final-status coverage in each mature arm. Extend observation if missing outcomes can reverse the conclusion. Expand only with defensible positive economics, acceptable uncertainty, safe operations and a merchant willing to renew.

## Handoff

Finish with a runnable local walkthrough from an empty workspace through the worked test case. Provide a file-by-file change summary, verified commands, schema and rollback notes, fixture import instructions, and a short shift checklist. Include a one-page supervisor report and a plain-language explanation of a wrong reschedule. Separate **working locally**, **simulated**, **blocked on evidence** and **approved for live use**. Leave the final category empty without verified approvals. Identify the next highest-value field test, the person responsible and the decision it will change.
