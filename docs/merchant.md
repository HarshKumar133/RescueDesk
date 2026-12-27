# RescueDesk merchant pilot

Use Node 24. Run `npm run merchant` from the repository root and open the [landing page](http://127.0.0.1:3211/). Select **Open workspace** to enter the [desk](http://127.0.0.1:3211/desk). A first visit without a session creates an isolated demo. The public chart uses only bundled synthetic scans, including when you have a business workspace.

This is a local tool for redacted operational data and fictional chat. It writes to local SQLite. It has no live WhatsApp sender, carrier connector, payment processing or customer authentication. Keep the separate assessment server for the sandbox and evaluation endpoints. Its cases and credentials never migrate into this desk.

See the [first release and rollback guide](merchant-release.md) for a worked shift, an [example report](supervisor-report.md) and [field validation](field-validation.md).

## Five-minute tour

1. **Shipments** opens on 48 fictional parcels and 160 scans across three sample couriers. Pick a row marked **Ready for review**, check the cutoff and inspect the history. A saved review records your label and the operator. It leaves the carrier state unchanged. Cutoffs age naturally.
2. **Inbox** has 20 independent starter conversations in a new demo. Use **New conversation** to select the reason and language or **Rehearse in Inbox** from an eligible parcel for a linked practice thread. Try “Tomorrow evening” on a weekday and confirm a valid proposal. If tomorrow is Sunday, choose a supported day. Check the timeline for a simulated acceptance. A practice conversation cannot change Outcomes.
3. Use the arrow beside **Take over** to open the customer view in the same signed-in browser. Take over, send a fictional operator reply and try **Resume AI**. Send STOP from the customer view. The practice conversation closes. On mobile use the back arrow for the list and the information button for details. A local timer checks for a single practice reminder after 30 minutes and escalates after another 30 minutes of silence. The process must be running. Opening the list never fires a reminder.
4. **Outcomes** starts with 18 delivered, 7 returned and 23 without final scans. Add a delivered scan from **Shipments** for an open reference using the same courier. Preview and import the update. Check the new delivered total. **Export all** downloads a workspace report. Missing amounts and staff times have separate completeness flags. Trial groups come from input labels and show descriptive differences only.
5. **Import** provides two synthetic CSV layouts and recent batches. Create an empty workspace with **Get started** on the homepage or the workspace menu. Download both fresh templates, import both together and re-import those exact files to see duplicate detection. The files in `merchant/samples/` are older examples with fixed dates. Each new download regenerates sample timestamps, so use the saved pair for a replay.
6. Try the [same-trip simulator](http://127.0.0.1:3211/trips). Ask for entrance directions, reply as the buyer and reassign the rider. The previous directions expire. This is an independent, browser-only example with a 90-second illustrative limit.

## Import rules

These are generic layouts. Prepare a redacted copy using the downloaded headers. Supply an opaque, stable shipment reference and a stable event reference. Names, addresses, phone numbers, notes and payment information must stay out of the file. The importer rejects unexpected columns but cannot identify every secret entered in a permitted field.

| Field | How to supply it |
|---|---|
| `carrier`, `awb`, `status`, `occurred_at` | Required, with aliases in [ledger.js](../merchant/ledger.js). Use an ISO timestamp with an offset such as `2026-12-21T10:30:00+05:30`. |
| `event_id` | Unique per workspace and carrier. Missing values fall back to normalized shipment, timestamp and status. Conflicting repeats are flagged in preview. Saving a disputed batch preserves both versions and blocks the case until an owner or supervisor selects the verified evidence. |
| `status` | `ndr`, `requested`, `accepted`, `attempted`, `delivered`, `returning`, `returned`, `cancelled`, `lost` or `unknown`. |
| Eligibility | Use `attempt_no`, `reason_code`, `deadline_at`, `payment_type`, `consent`, `contact_owner` and `available_actions` on each failure. To qualify for review, include `sender_ref`, `recipient_ref`, `consent_ref` and `outreach=none`. Use opaque tokens. Explicit risks and active courier contact block eligibility. `zone` is optional. |
| Evidence | `billed_inr` and `staff_seconds` apply to the individual event. Supply an explicit zero for known zero values. `arm` is optional and accepts `control` or `assisted`. |

Limit each import to five files, 2 MB and 5,000 data rows per file, with a 6 MB combined JSON request limit. The local pilot holds up to 50,000 scans per workspace. **Ready** covers first-attempt COD cases with unreachable or later-delivery reasons, a future cutoff, merchant ownership, consent and an available retry. Repeat actions, control cases, suppression, missing data and conflicting states prevent eligibility. **Ready** enables review and practice only.

## Separate files and decisions

The [pilot layouts](pilot-kit.md) for shipments, events, actions and trial assignments can be loaded together. Include `carrier` whenever possible. A missing carrier requires exactly one unambiguous match for the reference. Keep split parcels on different shipment references under the same `order_ref`. Unrecognized statuses need correction. The server rejects unexpected columns and only accepts INR. The owner may save a named mapping and select a time zone for unzoned values. Unmapped fields stay in the browser. The parser cannot detect every identifier inside an operational value.

Use one stable `action_ref` per action. Receipt stages can be supplied as separate events with distinct evidence references. Supported contact stages include `message_sent`, `message_accepted`, `message_delivered`, `message_failed` and `replied`. Only `actor_type=provider` with a delivery evidence reference counts as verified message delivery in the report. Record `purpose` as `delivery` or `support`. A recorded opt-out holds matching recipient tokens under the same workspace, sender and purpose. Keep the identity lookup elsewhere.

Use optional `campaign` and `observation_end_at` on assignment records to compare groups separately at a specified horizon. Use `household_ref_if_approved` only with authority to link repeat buyers. A cross-arm household or an intervention before assignment is flagged. Imported labels support descriptive comparison only. A trial label never proves randomization. Re-import final carrier evidence even for silent buyers.

The local default marks a scan stale after 240 minutes and prompts review within 30 minutes, capped at an earlier cutoff. Supervisors can change these assumptions under **Review rules**. Contact authority remains separate from the named assignee. Record an opaque portal reference and use **Waiting on carrier** to reconcile acceptance, attempt and final proof later.

## Access and verification

- The owner imports, reviews and manages access. Supervisors can also set review rules, reassign cases and settle disputes. Reviewers can claim, transfer, label, log activity and practice conversations. Viewers can read and export. Use a unique username and a password of at least 12 characters. Sessions last eight hours. There is no password recovery. Signing out of the demo abandons its data. Orphan demo cleanup runs on startup or creation of a later demo.
- The process binds to `127.0.0.1`. Set `PILOT_PORT` or `PILOT_DATA_DIR` in the shell to override `3211` or `data/merchant`. The merchant command does not load the sandbox `.env`. The current Dockerfile packages the assessment service only.
- Run `npm test` and `npm run readiness`. With the supplied pack in `.private/`, use `npm run eval` and `npm run merchant:replay`. The latter replaces shipment references in memory and imports 2,000 failures. Replaying the same data skips 2,000 duplicates. All 2,000 need review because required evidence is absent.
- See the [product build prompt](product-build-prompt.md), [research findings](product-plan.md) and [partner checklist](pilot-kit.md) for field validation and live rollout criteria.

## Landing page artwork

The [Salis reference](https://oil-ui-gallery.vercel.app/works/salis/live/index.html) informed the landscape composition, serif headline and interactive data panel. The [original background](../merchant/web/crossing.png) was created with the built-in image generation tool. The final prompt was

> Create a single wide cinematic 16:9 photoreal landscape photograph for the full-bleed background of a premium Indian parcel logistics website. No typography or UI whatsoever. A high oblique aerial camera looks across a calm turquoise reservoir toward distant layers of softly receding blue-green Western Ghats hills, exposed beige rock and a forested peninsula, at dawn. A slim elegant concrete highway bridge curves gracefully from the far left edge inward across the blue-green lake toward the distant right, with a clearly visible small white parcel delivery box truck on the leftmost stretch of the road (at x=10% y=68%), and a couple of even smaller distant vehicles. Precise composition: the entire upper 52 percent of the picture is completely open, luminous warm ivory misty sky, just a faint pearl gradient. No sun, no clouds, no objects up there. Horizon just below center. Very atmospheric pale distant mountains, muted peach sandbars, lower 36% of frame beautifully detailed rich teal water with gentle ripples. Natural daylight, serene minimalist editorial travel photography, tactile analog grain, sophisticated restrained color grading, real infrastructure, believable scale. No text, no logos, no illustrations, no graphic overlays, no borders.
