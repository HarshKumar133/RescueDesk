# Walkthrough notes

## Three lines for the submission form

RescueDesk helps customers fix failed deliveries in English, Hinglish, Hindi and Tamil, with a web chat and live ops takeover.
Node.js, SQLite and a local intent classifier drive confirmed TMS updates, serviceability checks and safe retries after lost responses.
Next I’d pilot one brand with a holdout group and use final delivery scans to measure incremental rescues and cost.

## Live demonstration

1. Show an unreachable case, change the slot before confirming and inspect the activity timeline. In the private sandbox, compare the AWB against `GET /v1/shipments/{awb}`.
2. Try an address with a five-digit PIN. Correct only the PIN. Explain why syntax and serviceability are separate.
3. Open the customer link, take over and reply from ops. Confirm the customer sees the message. Send STOP from the customer tab and verify the desk can no longer send.
4. Show the lost-response regression in `test/agent.test.js` and the stored job in `src/agent.js`. Explain that retrying a booking under a new key can penalise a courier.
5. Show analytics. Explain why a prepaid link and a scheduled attempt still need a delivered scan before finance can claim savings.

## If the ops head reports a wrong reschedule

“I’m sorry we put the wrong slot on the run. I’ll have dispatch hold that AWB and check whether the courier already has it. I’ll compare the customer’s last confirmed time with the IST date, booking key and TMS history. I won’t create another booking while the first one is uncertain. If we see the same issue on other orders, I’ll pause that flow and route those cases to the desk. I’ll give you an update in 30 minutes with the affected count, courier impact and correction plan.”

Use an authorized dispatch correction path. The sandbox has no documented cancellation of an existing slot. Keep the original evidence, involve the customer only if contact is allowed and add a regression case before resuming automation.

## Week one

Start with one brand and an ops-reviewed shift. Compare assisted and manual cohorts by city, language and reason. Track time from failed scan to contact, replies, opt-outs, rejected PINs, human intervention, duplicate bookings, median and p90 resolution, and backlog age. Reconcile route scans daily. With mature cohorts, measure actual return rate and next-run delivery success. Use incremental deliveries against the holdout for the ₹10 cost target. See [discovery](discovery.md) for denominators and four-week targets.

## Publishing checklist

- Create the public repository after unlock and push this project's main branch. Preserve the actual commit dates. Record new work on the remaining days as it happens.
- Check the tracked tree and history for secrets, especially `.env`, `data/` and `.private/`. Use an always-on host and persistent storage.
- Set `ENABLE_EVAL=true`, verify the private desk and run the hosted smoke test with a disposable key. Verify the demo in incognito.
- Keep the service running through 31 January. Confirm the final URLs before submitting because links lock.
