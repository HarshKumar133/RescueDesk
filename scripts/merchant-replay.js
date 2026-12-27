import { readFileSync } from 'node:fs'
import { openLedger } from '../merchant/store.js'
import assert from 'node:assert/strict'
const test = openLedger(':memory:')
const actor = { role: 'owner', team: 'offline', login: 'TEST' }
const events = readFileSync('.private/ndr_events.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const ids = new Map()
const csv = [
  'carrier,shipment_ref,source_event_id,event_type,occurred_at,attempt_no,reason_code,payment_type,zone',
  ...events.map((s, i) => {
    if (!ids.has(s.awb)) ids.set(s.awb, 'REF' + i)
    return [
      'pilot',
      ids.get(s.awb),
      'SCAN' + i,
      'ndr',
      s.attempted_at,
      s.attempt_no,
      s.reason_code,
      s.payment_mode,
      s.address.city,
    ].join(',')
  }),
].join('\n')
const p = test.apply(actor, [csv])
test.apply(actor, [csv], p.revision)
const { summary } = test.dashboard(actor, {})
const duplicates = test.apply(actor, [csv]).skipped
console.log({ accepted: p.added, duplicates, shipments: summary.total, lanes: summary.lanes })
assert.deepEqual(
  [p.added, duplicates, summary.total, summary.lanes.Ready, summary.lanes.Review],
  [2000, 2000, 2000, 0, 2000],
)
test.close()
