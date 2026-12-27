# Field guide for a read-only reconciliation pilot

**Next decision** · The merchant operations lead should compare five recent exceptions in the existing carrier workflow and RescueDesk. Ask whether the additional checks catch an actionable miss or prevent duplicate work before the true cutoff. This decides whether to offer a paid audit, simplify the desk or stop. No field interviews, permissions, purchases or partner tests have been conducted.

Use the [pilot kit](pilot-kit.md) and [blank decision log](decision-log.csv). Give each entry an evidence type, such as observed task, brief claim, unverified assumption, source document or measured result. Record only opaque references. Never enter buyer details in the log.

## Partner session

1. Recruit three brand operators and three small traders, including someone satisfied with the current courier tool. Ask each to reconstruct five misses, from first notice to final scan. Capture export arrival time, actual dispatch lock, last contact owner, allowed actions, staff effort, fees and outcome. Ask a supervisor to walk through a wrong booking and its correction.
2. Give the participant only two redacted sample files. Time the first useful queue, closest deadline, held explanation, ownership, manual decision and retrieval of proof. Supply the matching later scans when they reach reconciliation. Count help requests and hesitations. Repeat five cases on a phone and in the native workflow. Target ten minutes to a useful queue and no developer help. Treat both as hypotheses. If the portal wins on time and accuracy, remove steps or offer a lighter audit.
3. Ask courier operations to verify event definitions, available actions, retry limits, effective times, changed deadlines, contact ownership, duplicate protection, lookup and a staffed escalation route. Ask finance to identify invoice lines that actually disappear, residual delivery costs and support effort. Ask the buyer of the service what budget, evidence and renewal threshold they would accept.
4. Obtain a handling and deletion agreement before requesting four to eight weeks of approved pseudonymous shipments, events, actions and mature outcomes. The merchant retains the lookup. Ask separately for the dispatched population. Missing final outcomes limit the work to a process audit. A failure-only feed cannot establish the fleet failure rate.

## Week one and measurement plan

Record setup effort, time per case, queue age, import lag, missing cutoffs, ownership conflicts, missed deadlines, corrections, unanswered cases, duplicate contact, complaints, opt-outs, unauthorized actions and next-day use. Compare to the identical tasks in usual care. Enter an owner, threshold, next check and decision for every issue.

Predeclare the primary outcome as final return receipts per eligible assigned shipment by the agreed horizon. Track initiated returns, cancellation, loss and missing proof separately. Choose assignment at the approved buyer unit before intervention, keep repeat buyers together and retain silence, opt-outs and unresolved shipments. Agree the minimum commercially worthwhile effect, maturity date and sample size with the analyst using actual baseline rates. Cohort labels alone do not establish random assignment. The local report gives descriptive rates, approximate independent-shipment 95% return-difference intervals and extreme bounds on missing finals. Repeated households require a separate clustered analysis.

Measure verified first outbound delivery within 30 minutes of failure over assigned shipments. Separate submitted, accepted, delivered, failed and replied messages. No receipts means unknown reach. Track median and p90 failure-to-carrier-acceptance time, oldest open case, requests never attempted and next-run deliveries per completed next attempt. Record setup, messaging, provider, compute, staff, trips and support once. Keep contribution margin separate from avoided freight.

**Scenario only** · For 1,000 assisted shipments, an independently established seven-point delivery gain gives 70 additional deliveries. A seven-point return decline avoids 70 returns. At ₹175 avoidable freight and ₹5,000 incremental spend, net freight savings are ₹7,250 and cost per additional delivery is ₹71.43, above the brief’s ₹10 target. A two-point return decline would produce −₹1,500. Scale usual-care spend to assisted volume before comparing. With incomplete costs or no positive delivery lift, quote no cost per rescue. The brief’s 18% first-failure rate, 31% RTO rate and ₹150–200 exposure remain unverified here.

## Decisions that need outside evidence

| Decision owner | Unanswered question | Blocked until answered |
|---|---|---|
| Operations lead | Where does existing tooling lose time, duplicate outreach or miss an eligible case? | Paid audit scope and first merchant |
| Dispatch lead | Which clocks, attempts, contact authority, actions and cutoffs are authoritative? | Verified eligibility and any retry |
| Merchant data owner and counsel | Who handles the identity lookup, permission, withdrawal, storage and deletion? | Real extracts, sender and retention |
| Carrier integration owner | Is there an authenticated feed, status and slot lookup, quota, idempotency guarantee and reconciliation endpoint? | External reads or writes |
| Messaging owner | Are sender rights, templates, consent, receipts, signed webhooks, quiet hours, pricing and suppression proven? | Any outbound activity |
| Two independent bilingual reviewers | How often are negation, shared phones, corrections and opt-outs misunderstood on unseen later merchant data? | Customer-facing language approval |
| Finance and analyst | Which costs disappear, what is the agreed denominator and effect, and how much follow-up and power are needed? | Savings, pricing and expansion |
| Sponsor and on-call supervisor | Who owns pauses, manual fallback and restart, and will the merchant renew? | Live pilot and rollout |

## Proposed gates

- Reconcile 100 supervised cases with zero incorrect joins. Demonstrate pause, uncertain-action lookup after restore, staffed escalation and manual fallback. Obtain separate merchant, carrier and privacy approvals before live activity.
- Restrict any future first live action to a staffed, buyer-confirmed, supervisor-approved retry at the original destination. A new attempt, assignment, cutoff, permission or proposal invalidates the prior decision. Keep rerouting, returns, prepaid changes, voice and unattended writes disabled.
- Immediately pause an affected workflow on disclosure to the wrong person, unauthorized action, incorrect or duplicate booking or a post-opt-out message. Preserve evidence, verify with dispatch, brief the incident owner, add a regression test and record a named restart decision.
- Target at least 98% mature final coverage per arm. Extend observation if missing proof could reverse the decision. Require defensible economics, acceptable uncertainty, safe operation and willingness to renew. If a native solution already meets the need at lower cost, record the decision to stop.
- Keep the local rider exercise separate. Require a safely parked rider, authenticated buyer, dispatch control, original entrance choices, assignment version and partner-defined expiry. Reassignment or closure invalidates directions. Measure completion on the same trip, p90 wait, support, spoilage, cancellation and complaints. There is no enterprise partnership, live rider feed or verified 90-second rule.
