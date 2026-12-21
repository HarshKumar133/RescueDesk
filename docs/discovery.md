# Dellivery NDR pilot • decision note

**Owner** Ritu Malhotra, Last-Mile Operations · **Desk** Fatima and 40 agents in Gurugram · **Integration** Karan, TMS

## What happens today

Around 18 in 100 COD deliveries fail on the first attempt. A spreadsheet reaches the desk, agents call, and only about 35% of customers answer. By then the courier may already be returning the parcel. A return costs the brand ₹150–200. A duplicate booking puts a courier at risk of a penalty. The customer wants a short conversation in a familiar language, a clear choice and a way to end contact.

In the 2,000-event pack, unreachable customers (757) and future delivery requests (270) together make up 51.4%. Address issues account for 462, refusals for 266 and cash problems for 245. Language is absent for 613. Start with scheduling, check addresses before dispatch, and treat missing language as a reason to make switching easy.

## Five-day boundary

Poll the open feed, deduplicate each NDR, open a web chat, propose one action and read back the exact details. Obtain explicit confirmation before changing a route, returning goods or switching payment. For “never ordered”, ask once before returning. A prepaid switch leaves payment collection to TMS. An unsupported request goes to the desk. Respect STOP immediately. Send one reminder after 30 minutes of silence and assign to the desk after another 30 minutes. Those intervals are pilot assumptions to validate with Fatima.

The pilot covers English, Hinglish, Hindi and Tamil. No voice, live WhatsApp provider, refunds, discounts, free shipping, payment capture or courier rerouting outside TMS. Before real traffic, verify consent and quiet hours, define the dispatch cutoff with Karan, confirm contact-level opt-out across brands with Legal, and agree on retention and agent access.

## Measurement contract

Randomise eligible COD failures within brand, reason and city to the desk or assisted flow. Keep unreachable, opt-out and unresolved cases in the assigned cohort. Freeze weekly cohorts and reconcile final scans after the return window. Separate first attempts from repeat NDRs.

| Four-week goal | Definition and guardrail |
| --- | --- |
| RTO below 24% from 31% | Unique pilot failed shipments finally returned / all eligible failed shipments. Confirm baseline denominator with Ritu. |
| Re-attempt success above 70% | Delivered on next run / shipments with a completed re-attempt. Report scheduled but unattempted separately. |
| Median resolution under 2 h | Failed scan to confirmed TMS outcome. Also report p90 and open backlog by age. |
| Reach within 30 min | Share with first outbound chat within 30 min of the scan. Track replies separately against the 35% phone benchmark. |
| Below ₹10 per rescue | Messaging, compute and desk time / incremental deliveries vs holdout. Console reports an estimated messaging-only cost per accepted recovery action until delivery scans arrive. |

**Week one** Start on one brand with desk review. Reconcile every booking against the confirmation, IST date, courier manifest and write key. Review language corrections and unserviceable pins daily. Compare backlog, opt-outs, contact latency, failed writes and delivery scans by cohort. Pause affected automation on a duplicate, wrong slot or post-STOP contact. Preserve the timeline, call dispatch to prevent the wrong run, brief the desk, and resume after replaying the incident as a regression test.
