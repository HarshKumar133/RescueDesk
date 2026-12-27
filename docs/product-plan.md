# RescueDesk after the assessment

**Product decision · 21 December 2026 · Assessment revision `5d31988`**

**Implementation update** — This document describes the baseline at the revision above. The [merchant pilot](merchant.md) now includes a local review queue, training Inbox, scan outcomes and a trip simulator. The updated agent passes all 14 diagnostic probes. The [product build prompt](product-build-prompt.md) covers the remaining gaps and the evidence needed for a live decision.

Start with one Indian D2C merchant that uses two couriers and still reconciles failed deliveries by hand. Sell a small paid pilot to the logistics lead. First show which failed shipments can still be acted on before dispatch, who contacted the buyer, what the courier accepted and whether the parcel arrived. **Keep customer sends and carrier changes disabled in the first trial.**

This review draws on the supplied pilot, code, targeted local tests and public provider documentation. We have no merchant interviews, quotes, signed integration access, customer consent records or observed delivery lift. Every volume, price and timeline below is a hypothesis unless attributed.

[Fieldwork and launch checklist](pilot-kit.md) · [Offline economics calculator](pilot-calculator.html) · [Run the diagnostic](../scripts/readiness.js)

## 1. What the original research missed

| Original assumption | Evidence | Product decision |
|---|---|---|
| A multilingual bot is enough to attract merchants | [Delhivery SmartNDR](https://help.delhivery.com/docs/smartndr) advertises WhatsApp, AI calling and scoring at ₹5 per processed NDR attempt. [Shiprocket](https://support.shiprocket.in/support/solutions/articles/152000000948-how-can-i-reduce-my-rto-shipments-what-are-the-tools-offered-by-shiprocket-) also offers outreach. [ClickPost](https://docs.clickpost.ai/reference/non-delivery-report-ndr) integrates carrier exception workflows. | Compare against the merchant's existing tools. Test whether a deadline queue, evidence of missed actions and independently reconciled savings justify a switch or add-on. Multi-carrier support alone is a weak pitch. |
| 300/300 proves readiness | Only 130 distinct ordered customer-turn sequences. All 209 multi-turn examples end in one of four phrases. The replay uses Monday, simulated PINs and successful writes. | Build a blind evaluation with real, permissioned, redacted cases split by merchant and time. Measure wrong actions separately from clarification and abstention. |
| The pack estimates recoverable demand | 2,000 COD events, 2,000 distinct shipment IDs, 985 first attempts, 1,015 second attempts. Only 506 are first-attempt unreachable or future-delivery cases. 613 lack language preference. | Count 506 as an upper bound for this proposed narrow cohort within the pack, before consent, deadlines or carrier restrictions. No repeated shipment histories, successful-order denominator or final scans exist here. The brief's 18% failure and 31% return figures need independent validation. |
| A successful API response saves a parcel | `flush` closes the case on TMS acceptance. The dashboard includes address updates and pending prepaid switches in rescues. The default cost is ₹0.35 per outbound chat entry. | Separate requested, accepted, attempted, delivered, returned and unresolved. Include staff time, channel invoices, repeat freight and refunds in the economic review. |
| The sandbox models real dispatch | [Delhivery's developer FAQ](https://one.delhivery.com/developer-portal/document/b2c/detail/faq) restricts re-attempts by shipment state and reason code. The assessment uses a different mock service called Dellivery. | Obtain a real carrier contract for allowable actions, deadlines, write semantics and status reads. A preference is a request until a carrier confirms it. |
| A quick-commerce company can use the same conversation | [Blinkit's FAQ](https://blinkit.com/faq) disallows changing the delivery address after ordering. Its [customer support](https://blinkit.com/contact) directs users to the app. [Zepto's terms, sections 7.3–7.4](https://staticweb.zepto.com/terms-of-service/) center delivery on the original address and recipient availability. | Test a separate in-app handoff for the current trip. Public terms establish constraints only. Internal APIs, wait budgets and buying interest are unknown. |

Vendor descriptions show feature overlap. They do not establish achieved recovery rates. The cited ₹5 is per processed attempt, which differs from cost per incremental delivery. Recheck the commercial offer when obtaining a quote.

### Operational limits visible in the current code

- **Contact evidence.** In `src/agent.js`, sending adds an event to the browser chat. The contacted count in `public/app.js` counts cases. Neither proves a WhatsApp message arrived. The displayed median starts at conversation creation and currently records the triggering turn’s timestamp for an accepted write. Measure from carrier scan through actual remote acceptance, including waiting and retries.
- **Freshness.** The sandbox allows 30 requests per minute. Reading 2,000 open cases at 50 per page takes 40 calls. A five-minute polling cycle consumes eight requests per minute on average, before retries and writes. Front-loaded reads can exhaust the first window and delay urgent actions. Reserve write capacity, prioritize deadlines and reconcile webhook gaps. Real quotas must be negotiated.
- **Suppression and recovery.** In `src/store.js`, suppressing a second open case can delete its pending job. A transport write may already have succeeded. Preserve an independent reconciliation record for every uncertain write even when all communication stops. Test this across two orders on the same contact and during credential rotation.
- **Blind spots.** Nothing in the pack estimates trader onboarding cost, native tool adoption, delivery lift, rapid-delivery incident frequency or willingness to pay. Obtain those observations before committing to a product tier.

## 2. Choose the buyer and the workflow

| Customer | Proposed first experience | Buyer and proof of value | Reason to stop |
|---|---|---|---|
| Multi-carrier D2C brand **first** | Import two courier exports. Deduplicate, rank by verified cutoff and expose stale or conflicting updates. One desk owner reviews a proposed action, then checks the next scan. | Logistics or CX head. Prove fewer avoidable returns or enough saved staff time to cover the bill. Compare against native carrier automation. | Existing software already handles these cases, the merchant cannot share final scans or no operator owns decisions. |
| Small trader using a courier | Mobile daily list from a courier CSV. Each row gives the next action, cutoff and link to the existing booking screen. Start with manual outreach through the merchant's approved channel. | Owner. Measure minutes per day, repeat use and willingness to pay per active case. Test a pooled service through a courier reseller if volumes are tiny. | Data entry takes longer than checking the courier app, or savings cannot cover support and onboarding. Recommend the native tool. |
| Local store with its own riders | Let the owner enter an order reference and rider issue. Ask the buyer to clarify building access or pickup availability. Rider confirms handoff in a simple mobile view. | Owner or dispatch manager. Compare completion on the same trip, waiting minutes and repeat travel cost. | No reliable trip completion signal or staff cannot use the workflow safely while parked. |
| Zepto/Blinkit-style enterprise | Embed an exception API inside the partner's authenticated order and rider apps. Limit choices to the original destination and approved handoff methods. | Last-mile product lead and city operations. Measure successful same-trip handoffs, rider wait p90, support contacts, spoilage and complaints. | No sponsor, approved integration, trip event feed or reliable expiry. Never run an unofficial support channel. |

**A concrete first screen.** A merchant sees “8 cases before 4 pm, 3 already contacted by the courier, 2 awaiting dispatch confirmation.” These are illustrative counts. Each row needs the last scan, why the action is available, time remaining, current owner and a link to evidence. Suppress duplicate outreach, flag gaps and allow an operator to dismiss a bad recommendation with a reason.

**Quick-commerce example.** A parked rider marks “gate unclear”. The partner app asks the signed-in buyer to choose the existing entrance or meet at the gate. Send the choice to the currently assigned rider only. Expire it on reassignment, cancellation, delivery or the partner's configured wait limit. With no reply, return control to dispatch. No next-day slot, independent refund, new address, extra rider wait or off-platform payment. Validate this first with historical trips and a rider supervisor. Never infer a production time limit from a marketing delivery promise.

## 3. What failed in new tests

Run `node scripts/readiness.js` at the project root. Use `--strict` for a nonzero exit while gaps remain. All writes are simulated. The pilot pack is optional. The probes encode proposed production rules and deliberately select difficult examples. **Nine open checks out of 14** describe this revision only. They are not a field error rate.

| Observed in the local agent | Consequence | Required behavior before live use |
|---|---|---|
| “Can you stop contacting me?” redirected to delivery choices | Contact preference missed | Suppress immediately across the authorized sender's channels. Pause ambiguous requests for review. Recheck queued sends. |
| “Do not come tomorrow morning” and “कल सुबह मत आना” produced morning proposals. “நாளை மாலை வர வேண்டாம்” produced a return proposal. | Declining a time can turn into a mistaken shipment decision | Clarify the desired time in the same language. Never infer refusal of goods from rejection of a slot. |
| “Wrong number, never ordered” proposed a return | A stranger could affect a genuine order | Stop disclosing details. Block edits and route to merchant verification. |
| “I have paid by UPI already” proposed prepaid | Risk of requesting payment twice | Freeze collection and reconcile against the payment provider and courier ledger. |
| At 19:30 IST a confirmed “today morning” produced a simulated write | A courier can get an impossible booking | Use current carrier slots and cutoffs. Recheck availability at approval, execution and recovery. |
| A Mumbai case accepted a PIN from outside that city in a coverage-only simulation | A reachable PIN alone says nothing about rerouting this package | Require merchant authorization, city/route checks and carrier confirmation. Keep address edits manual initially. |
| A correction after a confirmed booking was ignored | An outdated booking may stay on the manifest | Open a linked change request and alert dispatch. Preserve the existing write identity and evidence. |

The passing checks covered literal STOP, an ambiguous Hinglish correction, Sunday, an uncovered PIN and a correction before confirmation. The refusal and payment failures above were proposals. The elapsed-slot and city tests continued through confirmation to simulated writes. No real shipments were touched.

## 4. Commercial test

Use the [local scenario calculator](pilot-calculator.html) with the merchant's figures. It works offline. Read the ₹150–200 freight range as an assessment assumption. Ask finance which portion is actually avoidable after the first attempt.

Assume 1,000 eligible shipments a month, a seven percentage point reduction in returns, ₹175 avoidable freight and ₹5 **total incremental variable spend** per eligible shipment. With no fixed fee, 70 avoided returns imply ₹12,250 gross savings and ₹7,250 after spend. The same assumptions at a two-point improvement lose ₹1,500. A 40-case trader at seven points has only ₹290 left for fixed fees before breaking even. These scenarios exclude margin upside and assume no displacement into lost or unresolved shipments. They are not forecasts or vendor quotes.

**Resolve the ₹10 ambiguity with finance.** If 70 incremental deliveries result from ₹5,000 additional spend, each costs ₹71.43. At seven points of delivery lift, the brief's under-₹10 target would require less than ₹0.70 incremental spend per eligible case, including allocated fixed costs. A profitable service can still miss that target. Agree whether finance means incremental deliveries or gross successful retries. Track both.

**Pricing experiment.** Offer a bounded paid audit first, then compare a monthly minimum with per-unique-eligible-shipment pricing. Do not bill repeated events, chat turns or unverified “rescues”. Quote only after estimating onboarding hours, recurring support, provider costs and the merchant's savings ceiling. Ask for a signed pilot with an owner, dates and renewal criteria. If the ceiling is below cost to serve, narrow the workflow, distribute through a partner or decline the account.

## 5. Proposed 90-day sequence

| Time | Accountable owner | Deliverable and decision |
|---|---|---|
| Days 1–10 | Founder and merchant ops | Observe the current desk, compare native tools, obtain approved anonymous exports. Proceed if two merchants can show repeated misses and one will sponsor a pilot with final scans. |
| Days 11–25 | Data and integration engineer | Import two carrier formats read-only. Reconstruct deadlines, duplicate contacts and final outcomes. Reconcile a 100-case sample with staff. Investigate every incorrect match. |
| Days 26–40 | Product engineer, CX and privacy lead | Run suggestions beside normal operations without contacting customers. Close all nine gaps, review a fresh multilingual set, test suppression and dispatch failure drills. Require signed approval for a single eligible lane. |
| Days 41–65 | Merchant supervisor and carrier contact | Release a small staffed, consented, human-approved re-attempt trial on one carrier. Freeze returns, payments, rerouting and unattended writes. Audit every change and compare to the existing queue. |
| Days 66–90 or later | Analyst and finance owner | Wait for final scans. Report treatment effect, uncertainty, operating cost and service impact. Expand only after safety, evidence and economics gates in the [pilot kit](pilot-kit.md) pass. |

If the buyer will only share reports, sell a reconciliation audit and stop there. If quick-commerce becomes the first serious sponsor, run the trip-level study separately and discard the parcel economics for that decision.
