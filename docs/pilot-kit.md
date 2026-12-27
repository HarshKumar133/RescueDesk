# Pilot kit for one design partner

Use this with [the product decision](product-plan.md). These are proposed gates to agree with the merchant, not findings from a live rollout.

Use the [merchant guide](merchant.md) for the existing local prototype and the [build prompt](product-build-prompt.md) for the next release. The four data extracts below describe the requested partner dataset. The current importer accepts the two redacted scan layouts in the guide.

## The first sales conversation

> Could you show us the last five parcels you tried to save after a failed delivery? We will reconstruct the deadlines, actions and final scans from anonymous exports. You get a list of missed opportunities and an estimate using your actual courier and staffing costs. The first review sends no messages and makes no changes to orders.

Recruit three D2C operators with two carriers, three small merchants, one courier or aggregator operations lead and a quick-commerce dispatch supervisor if available. Include a merchant satisfied with their current software. Ask for permission before observing workflows. Use fictitious or redacted examples until data handling is agreed.

| Ask | Evidence to capture |
|---|---|
| Walk through a recent failure from scan to final outcome. Where did the team lose time? | Timestamps, screenshots with identifiers removed, decision owner, exact cutoff source. |
| Who else messages this buyer? Show the last time two systems disagreed. | Carrier workflow, automation settings, duplicate contacts, suppression owner. |
| Which changes can your desk really make after dispatch? | Available API or panel actions, fees, courier rules, identity checks, approval chain. |
| How many failures did your staff work yesterday? Which were finally delivered? | Counts by reason, attempt and carrier, staff minutes, last scan, missing outcomes. |
| Show the last freight invoice and existing software bill. What amount would disappear if this parcel arrived? | Incremental freight, residual fees, labour, fraud costs, current baseline spend. |
| Would you give us two exports and assign a supervisor for a paid, read-only trial? What would make you renew? | Named sponsor, budget owner, integration access, dated decision and measurable threshold. |

For a local trader, time five cases on a phone. For a rider team, map the last safe point to intervene, how reassignments arrive, who can close an order and when a buyer reply becomes too late. No messaging while riding. A complimentary conversation or a verbal expression of interest alone does not validate demand.

**Interview record** — segment, date, role, observed workflow, frequency, evidence, estimated cost, existing alternative, objection, requested proof, responsible buyer, next dated commitment. Avoid names and contact details in the research repository.

## Read-only data request

Ask for four to eight weeks of **matured** shipments plus sufficient later scan history to observe returns. Include all eligible first failures, even those nobody contacted. Request a separate successfully dispatched denominator if measuring the original first-failure rate. Have the merchant generate stable opaque keys and keep the lookup table. No names, raw phone numbers, full addresses, payment credentials or free-text conversations in the first extract.

| File | Minimum fields | Validation |
|---|---|---|
| `shipments.csv` | tenant_ref, shipment_ref, order_ref, carrier, payment_type, service_zone, dispatched_at, final_status, final_at | Distinguish split parcels and repeat scans. Allow unknown outcomes. |
| `events.csv` | shipment_ref, source_event_id, attempt_no, event_type, reason_code, occurred_at, received_at, deadline_at, available_actions | Preserve the original reason. Record unknown deadlines and eligibility. |
| `actions.csv` | shipment_ref, attempt_no, action_ref, actor_type, channel, action, requested_at, accepted_at, executed_at, evidence_ref, billed_inr, staff_seconds | Include failed and duplicate actions and existing carrier outreach. Keep unknown cost distinct from zero. |
| `trial.csv` | shipment_ref, household_ref_if_approved, assigned_at, arm, eligibility_rule_version, consent_status, policy_version | Assign before action. Keep this file immutable after enrollment. |

Use ISO 8601 timestamps with an offset. Require tenant-scoped joins for every file and carrier-scoped event identities. Separate dispatched, NDR, request, accepted, attempted, delivered, RTO initiated, RTO received, cancelled, lost, and unknown. Do not treat a missing case from an open feed as delivered. Check counts and financial totals against the original reports. Quarantine unmatched records. Agree retention and deletion evidence before transfer. Keep exports out of Git and the assessment database.

**First deliverable** — for each failure, show minutes from scan to desk, time left at first action, other systems already in contact, response, execution evidence, final status and billed cost. Ask the supervisor to label missed opportunities as preventable, unavoidable or unknown. An opportunity count alone is not proof of savings.

## Engineering work in dependency order

| Priority | Build in a separate product environment | Acceptance check |
|---|---|---|
| P0 · Separate identities | Replace shared ops token and long-lived chat URLs in `server.js` with named users, tenant roles and expiring order-bound sessions. Disable evaluation hooks and synthetic data in the product. Keep the assessment deployment separate. | Two merchants with identical shipment references see only their own cases. Revoked operators and expired links cannot act. |
| P0 · Read-only event history | Normalize two CSVs first. Then use an authorized carrier feed, deduplicate source events, reconcile against later scans and store an immutable action log. Key merchants independently of API credentials in `src/store.js`. | Replaying an export, rotating credentials or receiving a delayed failure after delivery creates no second case or new outreach. |
| P0 · Eligibility and deadlines | Add a carrier capability table and last-known shipment version. Show source and expiry of the cutoff. Pause when state, consent or ownership is unknown. | A second attempt, missing cutoff, carrier-owned conversation or closed shipment cannot enter the automatic lane. A closed dispatch window invalidates pending choices. |
| P0 · Conversation safeguards | Fix `src/nlu.js` and `src/agent.js` against the [14 probes](../scripts/readiness.js). Add a protected change-request path after booking. Route payment disputes and wrong recipients to verification. | Pass `node scripts/readiness.js --strict` and review unseen language, negation, code-switching, rural addresses and voice-note fallback with native speakers. One unsafe committed action blocks launch. |
| P0 · Channel and consent | Register a merchant-controlled sender, approve localized templates and add signed webhook ingestion, delivery receipts, duplicate-event handling, central opt-outs and staffed escalation. Send through one owner per case. | An opt-out on another channel cancels scheduled outreach. A late delivery receipt cannot reopen a closed case. Failed sends never count as contact. |
| P0 · Controlled writes | First support one carrier's re-attempt request. Re-read shipment state at confirmation. Store approval, action version, original payload, key, response and reconciliation result. Keep contact suppression separate from shipment reconciliation. | If the booking commits but the response is lost, replay only under documented carrier dedupe guarantees. Otherwise read the manifest or escalate. A simultaneous STOP blocks further messages without losing evidence of the uncertain booking. |
| P1 · Staffed operations | Add operator claim and release, escalation deadline, per-merchant pause switch, queue-age alerts, manual reconciliation and role-audited decisions. | Simulate a wrong slot, delayed webhook and carrier outage. The supervisor can halt writes and take the queue back without losing approvals. |
| P1 · Scale after proof | Introduce shared transactional storage, durable jobs, a per-carrier quota, centralized secret management and tested backups before multiple workers. Paginate `/api/inbox` and filter on the server. | Two workers racing on one approved action produce one booking. Restore from backup and reconcile uncertain writes before resuming. Measure peak scan-to-queue delay on a realistic burst. |

Keep current pilot checks in place. `npm test` and `npm run eval` demonstrate regression behavior. New diagnostics report production gaps separately. Do not fix the score by adding isolated phrases from the new probes. Require a held-out set by merchant and time with at least two reviewers for high-risk disagreements.

## Provider and privacy review

- **Messaging owner.** The [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/) requires permission for outreach, approved templates to start conversations and for messages outside the 24-hour customer-service window, respect for opt-outs and clear escalation for automation. A silent recipient has not opened the reply window. Validate reminder templates, permitted purpose, language, contact hours, opt-in evidence and opt-out handling before enabling sends. Keep order updates separate from marketing.
- **Finance.** Reconcile delivered messages by category, applicable market rates, free windows, provider fees and tax with actual invoices. [WhatsApp platform pricing](https://whatsappbusiness.com/products/platform-pricing/) provides the pricing basis. Never use one synthetic flat rate as a live quote.
- **Merchant and counsel.** Document who determines processing purposes, who handles data, customer notice, authority for processing, opt-out scope, complaints, access and deletion requests, vendor terms and incident response. Confirm applicability on the actual launch date against [MeitY's commencement timeline](https://www.meity.gov.in/documents/act-and-policies/enforcement-timeline-for-the-dpdp-act-2025-gDOxUjMtQWa) and [DPDP Rules](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025). This checklist is not legal clearance.
- **Engineering.** Verify webhook authenticity and deduplicate before acting. If using Shopify, follow its [webhooks guide](https://shopify.dev/docs/apps/build/webhooks). Use the store feed for order state and courier scans for delivery evidence. Keep keys outside the data volume and sensitive content out of analytics, application and proxy logs. Test deletion and restored backups.
- **Fraud and dispatch.** Obtain partner-controlled authentication for high-impact changes. Never request OTPs, PINs, card data or payments in free text. A “yes” from the wrong recipient cannot authorize a return. Keep automated RTO, new destinations and money movement off until separately approved.

## Trial design and release decision

**Population.** Start with first-attempt COD failures due to an unreachable buyer or requested future delivery. Require documented contact permission, an eligible carrier action, an unexpired cutoff and one assigned sender. Exclude disputed, regulated, high-risk or already terminal shipments before randomization. Record excluded counts and reasons.

**Comparison.** Validate first in shadow mode, then run a small staffed safety trial. For the effectiveness trial, randomly assign eligible customers to current practice or assisted handling within merchant, carrier and reason where volume allows. Keep repeat customers in the same arm. Keep existing services comparable, with one orchestrated sender. Record deviations. Include silent and opted-out participants in their assigned arm without further outreach. Freeze the outcome window based on historical time to final scans.

**Planning volume.** For independent shipments, a two-sided 5% test with 80% power for 31% versus 24% return incidence needs approximately **638 per arm** by the normal approximation, before clustering, missing outcomes or multiple comparisons. The [two-proportion method](https://www.statsmodels.org/stable/generated/statsmodels.stats.proportion.samplesize_proportions_2indep_onetail.html) is a planning aid. Recompute with the merchant's actual baseline and customer clustering. The 506 candidate pack events are insufficient even before exclusions. For low-volume shops, report operating time and feasibility and pool only genuinely comparable cohorts.

| Question | Measure and owner |
|---|---|
| Did more shipments arrive? | Analyst compares delivered / all randomized shipments in each arm at maturity. Report percentage-point lift, 95% interval and unknown outcomes separately. |
| Did returns fall? | Predeclare final RTO received / all randomized shipments as primary for the parcel study. Report control minus treatment, confidence interval, missing-status bounds, losses and cancellations. |
| Did retries work? | Dispatch reports next-run deliveries / completed next attempts, plus accepted requests never attempted. Validate the brief's >70% against that denominator. |
| Did we reach buyers in time? | CX reports confirmed delivered contact within 30 minutes of failed scan, replies, median and p90 delay, queue age, opt-outs, complaints and staff seconds per assigned shipment. |
| Did the merchant benefit? | Finance compares incremental spend per additional delivered parcel and net savings against the status quo. If delivery lift is zero or negative, show no positive lift. Track outbound, staff, compute, fixed fees, second trips and displaced baseline spending without double counting. |

**Proposed gates.** Before human-approved live writes, reconcile 100 reviewed rows with no incorrect shipment joins, demonstrate the stop switch, resolve all safety probes, and secure carrier, privacy and staffing approval. During trial, pause immediately for any wrong-recipient disclosure, unauthorized change, duplicate booking or post-opt-out outreach. Track unresolved incidents to closure. Aim for at least 98% mature final-status coverage per arm. If missing data can reverse the decision, extend observation. Scale only if the prespecified primary effect survives uncertainty, incremental net value is positive, safety gates hold and the merchant agrees to renew. Review the ₹10 target separately with finance.

**Incident card.** Halt the affected merchant/action. Preserve the latest authorized request, timestamps and carrier references. Check the manifest with dispatch before any retry. Suppress duplicate contact. Notify the responsible supervisor and follow the agreed privacy escalation plan. Resume after reconciliation, a regression test and named approval.

**Separate rapid-delivery study.** Randomize by store shift or another partner-approved unit where rider workload could spill over. Compare eligible current trips with a verified handoff before closure. Track p90 waiting, cancellations, spoilage, complaints and safety reports. A same-trip gain that requires unsafe rider behavior fails the trial.
