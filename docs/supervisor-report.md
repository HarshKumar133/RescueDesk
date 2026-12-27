# Shift handoff · 21 December 2026 · 16:06 IST

**Fictional worked example** · Two first-attempt COD exceptions, one per courier. No live actions. The counts below cover only the two P17 records from `npm run merchant:shift`.

| Parcel | Who owns it | What happened | What the next shift should do |
|---|---|---|---|
| Blue / P17 | Alex · merchant contact | Carrier confirmed delivery at 16:06. | Retain carrier scan `event121`. No further retry. |
| Red / P17 | Unassigned · courier contact | The courier controls contact. The 14:30 cutoff passed without retry evidence. | Assign an operator to request status from dispatch. Avoid duplicate buyer contact. The 14:30 review is overdue. |

**Evidence** · At 14:05, Blue’s 13:52 failure was 13 minutes old with 25 minutes to act. Alex claimed the case. The competing claim failed. Alex reported an existing portal request at 14:10 under `Portal1`. Carrier evidence showed acceptance at 14:13, an attempt at 16:00 and delivery at 16:06. The first two scans did not count as delivery. Replaying the acceptance and an older failure the next day left the final count unchanged.

**What can be measured** · One completed next attempt and one delivery on that attempt. One of two parcels has a final scan. No return receipts, unresolved conflicts or accepted requests missing an attempt. One overdue, unassigned, courier-owned parcel. A courier contact owner alone does not prove contact. There are no verified message receipts. The recorded portal activity adds 40 staff seconds and ₹1.50. The example supplies neither a buyer preference nor a separate approval record. Do not infer either from the portal reference.

**Commercial interpretation** · No assigned comparison group, verified counterfactual or complete return follow-up. No incremental delivery, freight saving or cost per rescue can be claimed.

## If dispatch reports a wrong reschedule

“I’ll pause further requests for this lane and ask dispatch what is actually booked. We’ll check the original reference, courier, attempt, buyer’s last confirmed choice, cutoff and operator history. If the response was lost, we’ll look up the existing request before doing anything else. We’ll tell the buyer only what dispatch can verify, through the authorized channel. I’ll give you the affected cases, the correction owner and the next update time. Before restarting, we’ll reproduce the failure in a test and get a named supervisor’s decision.”
