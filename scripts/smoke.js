// Use a disposable sandbox tenant. This test updates its shipments.
import { TMS } from '../src/tms.js'
import { dateAt, options } from '../src/nlu.js'
import assert from 'node:assert/strict'
const key = process.env.TEST_TMS_API_KEY
assert(key, 'Provide a disposable TEST_TMS_API_KEY')
const url = (process.env.APP_URL || 'http://127.0.0.1:3000') + '/api/eval/conversations'
const client = new TMS(key)
async function post(path, body) {
  const res = await fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.equal(res.status, 200, 'Eval endpoint returned ' + res.status)
  return res.json()
}
const date = options(Date.now()).find((d) => d > dateAt(Date.now()))
const tests = [
  [
    'CUSTOMER_NOT_REACHABLE',
    date + ' evening',
    'Yes',
    (s) => s.next_attempt?.date === date && s.next_attempt.slot === 'evening',
  ],
  [
    'ADDRESS_ISSUE',
    'Flat 8, Hill Street, near Museum, 110016',
    'Yes',
    (s) => s.address?.landmark === 'Museum',
  ],
  ['COD_NOT_READY', 'UPI link bhej do', 'Haan', (s) => s.payment_mode === 'PREPAID_PENDING'],
  ['CUSTOMER_REFUSED', 'रद्द कीजिए', 'हाँ', (s) => /rto|return/i.test(s.status)],
  ['FUTURE_DELIVERY_REQUESTED', 'STOP', null, (s) => s.opted_out],
]
const { data } = await client.request('/ndr?status=open&per_page=50&page=1')
for (const [reason, first, second, check] of tests) {
  const { awb, address } = data.filter((r) => r.reason_code === reason)[
    Number(process.env.SAMPLE_INDEX || 0)
  ]
  const { conversation_id: id, messages } = await post('', { awb, tms_api_key: key })
  assert(messages.length)
  const turn = (text) => post('/' + id + '/messages', { text })
  assert((await turn(first.replace('110016', address.pincode))).messages.length)
  if (second) assert((await turn(second)).messages.length)
  assert.equal((await turn(second || 'hello')).messages.length, 0)
  const actual = await client.shipment(awb)
  if (reason === 'ADDRESS_ISSUE') assert.equal(actual.address.pincode, address.pincode)
  console.log(reason, actual.status, check(actual) ? 'verified' : 'check failed')
  assert(check(actual))
}
