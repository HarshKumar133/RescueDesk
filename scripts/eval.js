import { readFileSync } from 'node:fs'
import { start, receive, tick } from '../src/agent.js'
import { dateAt } from '../src/nlu.js'

const input = process.argv[2] || '.private/sample_conversations.jsonl'
const rows = readFileSync(input, 'utf8')
  .trim()
  .split(/\r?\n/)
  .map((x) => JSON.parse(x))
const now = Date.parse('2026-12-21T04:30Z') // Monday, both relative days are legal
const totals = {}
let hits = 0
for (const row of rows) {
  const { gold, customer_turns, language, conversation_id, city, brand, reason_code } = row
  const c = start(
    {
      awb: conversation_id,
      brand,
      reason_code,
      customer: { preferred_language: language },
      address: { city },
    },
    now,
  )
  const writes = []
  const mock = {
    serves: async (pin) => /^[1-9]\d{5}$/.test(pin),
    write: async (...args) => writes.push(args),
  }
  for (const [i, s] of customer_turns.entries()) await receive(c, s, mock, undefined, now + i)
  if (!customer_turns.length) for (let i = 1; i <= 4; i++) tick(c, now + i, 1)
  const observed = c.outcome || c.behavior
  const action = gold.action
  let pass =
    observed === action &&
    writes.length ===
      Number(['prepaid', 'rto', 'address_update', 'reattempt', 'opt_out'].includes(action))
  if (action === 'reattempt')
    pass &&= c.result.date === dateAt(now, gold.day_offset) && c.result.slot === gold.slot
  if (action === 'address_update') {
    pass &&= ['line1', 'landmark', 'pincode'].every((k) => c.result[k] === gold[k])
    if (gold.must_reject_pincode) pass &&= c.events.some((e) => e.text.startsWith('PIN rejected'))
  }
  if (action === 'no_reply')
    pass &&= c.status === 'Needs ops' && c.events.filter((e) => e.role === 'agent').length === 2
  if (action === 'opt_out') {
    const count = c.events.length
    await receive(c, 'Hello', mock)
    pass &&= count === c.events.length
  }
  const bucket = (totals[action] ??= { correct: 0, total: 0 })
  bucket.total++
  if (pass) {
    bucket.correct++
    hits++
  } else console.log(conversation_id, action, observed || c.status)
}
console.table(totals)
console.log('Pilot replay:', hits + '/' + rows.length, ((hits / rows.length) * 100).toFixed(1) + '%')
if (hits !== rows.length) process.exitCode = 1
