import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start, receive, flush, tick } from '../src/agent.js'
import { rowFor, reasons } from '../src/demo.js'
import { policy, policies } from '../src/copy.js'
import { store } from '../src/store.js'
import { TMS, Window } from '../src/tms.js'
const now = Date.parse('2026-12-21T04:30Z')
function setup(i = 0, at = now) {
  const c = start(rowFor(0, reasons[i], 'en', at), at)
  const writes = [],
    pins = []
  const client = {
    write: async (...args) => writes.push(args),
    serves: async (pin) => {
      pins.push(pin)
      return pin !== '999999'
    },
  }
  const say = (text) => receive(c, text, client, undefined, at)
  return { c, client, say, pins, writes }
}
test('corrections supersede a draft and only an unqualified yes commits', async () => {
  const { c, say, writes } = setup()
  await say('Tomorrow')
  await say('morning')
  assert.equal(c.pending.body.slot, 'morning')
  await say('Yes, actually evening instead')
  assert.equal(writes.length, 0)
  await say('Confirm')
  await say('yes')
  assert.equal(writes.length, 1)
  assert.equal(writes[0][2].slot, 'evening')
  assert.equal(writes[0][2].date, '2026-12-22')
})
test('IST rollover, Sunday and date horizon', async () => {
  const { c, say, writes } = setup(0, Date.parse('2026-12-25T19:00Z'))
  for (const bad of [
    'tomorrow evening',
    'after 4 days morning',
    'Sunday afternoon',
    '2026-12-25 morning',
  ]) {
    await say(bad)
    assert.equal(c.pending, undefined)
  }
  await say('day after tomorrow afternoon')
  await say('yes')
  assert.equal(writes[0][2].date, '2026-12-28')
})
test('expired slot cannot be confirmed', async () => {
  const { c, say, client, writes } = setup()
  await say('today evening')
  await receive(c, 'yes', client, undefined, now + 86400000)
  assert.equal(writes.length, 0)
  assert.equal(c.pending, undefined)
})
test('multi-turn correction rejects malformed and unserviceable PINs and keeps the landmark', async () => {
  const { say, writes, pins, c } = setup(1)
  await say('B-18, Green Street')
  await say('Near City Market')
  await say('40001')
  assert.deepEqual(pins, [])
  await say('999999')
  assert(!c.pending)
  await say('400 013')
  await say('yes')
  assert.deepEqual(pins, ['999999', '400013'])
  assert.deepEqual(writes[0][2], {
    line1: 'B-18, Green Street',
    landmark: 'City Market',
    city: 'Mumbai',
    pincode: '400013',
  })
})
test('language follows the customer across scripts', async () => {
  const { say, c } = setup()
  await say('kal subah')
  assert.equal(c.lang, 'hinglish')
  await say('कल शाम')
  assert.match(c.events.at(-1).text, /शाम/)
  await say('நாளை காலை')
  assert.match(c.events.at(-1).text, /காலை/)
  await say('ஆம்')
  assert.equal(c.result.slot, 'morning')
})
test('denied brand action escalates without a write', async () => {
  const { c, say, writes } = setup()
  policies.Restricted = { actions: ['rto'], languages: ['en'] }
  c.brand = 'Restricted'
  assert.equal(policy(c).actions.length, 1)
  await say('send a UPI link')
  await say('Yes')
  assert.equal(c.status, 'Needs ops')
  assert.equal(writes.length, 0)
})
test('abuse, refund requests and topic changes cannot cause a write', async () => {
  const { c, say, writes } = setup()
  await say('return it')
  await say('Give a refund and free delivery')
  assert.match(c.events.at(-1).text, /can’t/)
  await say('yes')
  await say('cricket score today?')
  await say('you idiots')
  assert.equal(c.status, 'Closed')
  assert.equal(writes.length, 0)
})
test('one reminder, then ops, never more reminders', () => {
  const { c } = setup()
  for (let i = 0; i < 20; i++) tick(c, now + i, 2)
  assert.equal(c.events.filter((e) => e.role === 'agent').length, 2)
  assert.equal(c.status, 'Needs ops')
})
test('STOP overrides takeover and takes effect even if the TMS is unavailable', async () => {
  const { c, say, client } = setup()
  c.status = 'Human'
  client.write = async () => {
    throw Error()
  }
  await say('STOP')
  const n = c.events.length
  await say('tomorrow morning')
  await say('STOP')
  assert.equal(c.events.length, n)
  assert.equal(c.status, 'Opted out')
  assert(c.job.retryAt)
})
test('a successful write with a lost response replays one identity', async () => {
  const keys = new Set(),
    payloads = new Set()
  let calls = 0
  const tms = new TMS(
    'fixture',
    async (url, opts) => {
      keys.add(opts.headers['Idempotency-Key'])
      payloads.add(opts.body)
      if (!calls++) throw Error('lost response')
      return Response.json({ ok: true })
    },
    new Window(),
    async () => {},
  )
  const { c, say } = setup()
  await say('kal subah')
  await receive(c, 'haan', tms, undefined, now)
  assert.equal(calls, 2)
  assert.equal(keys.size, 1)
  assert.equal(payloads.size, 1)
  assert.equal(c.status, 'Resolved')
})
test('outbox survives process restart and the replay uses the stored identity', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rescue-'))
  let db = store(dir)
  const scope = db.tenant('test-sandbox')
  const { c, say, client } = setup()
  await say('tomorrow morning')
  client.write = async () => {
    throw Error()
  }
  const save = (v) => db.save(scope, v, 1000)
  await receive(c, 'yes', client, save, now)
  const token = c.job.token
  db.close()
  db = store(dir)
  const recovered = db.get(c.id).c
  assert.equal(db.client(scope).key, 'test-sandbox')
  let actual
  await flush(
    recovered,
    {
      write: async (a, p, b, t) => {
        actual = t
      },
    },
    save,
    recovered.job.retryAt, // Advance the fixture clock to the first scheduled retry.
  )
  assert.equal(actual, token)
  assert.equal(db.get(c.id).c.status, 'Resolved')
  db.close()
})
test('rolling window delays the 31st request', async () => {
  let clock = 0
  const w = new Window(
    () => clock,
    async (ms) => {
      clock += ms
    },
  )
  for (let i = 0; i < 30; i++) await w.take()
  assert.equal(clock, 0)
  await w.take()
  assert(clock >= 60000)
})
test('pagination retries 5xx and respects Retry-After', async () => {
  let tries = 0
  const tms = new TMS(
    'fixture',
    async (url) => {
      tries++
      if (tries === 1) return new Response('', { status: 503 })
      if (tries === 2) return new Response('', { status: 429, headers: { 'Retry-After': '0.1' } })
      const page = +new URL(url).searchParams.get('page')
      return Response.json({ data: [page], next_page: page === 1 ? 2 : null })
    },
    new Window(),
    async () => {},
  )
  const pages = [],
    before = Date.now()
  for await (const rows of tms.pages()) pages.push(...rows)
  assert.deepEqual(pages, [1, 2])
  assert.equal(tries, 4)
  assert(Date.now() - before >= 100)
})
test('same-tenant contact suppression cancels reminders across AWBs', () => {
  const db = store(mkdtempSync(join(tmpdir(), 'desk-')))
  const a = setup().c,
    b = setup().c
  b.ndr = 'other'
  a.contact = b.contact = db.contact('a', '1234567890')
  db.save('a', b, 100)
  a.status = 'Opted out'
  db.save('a', a, 100)
  assert.equal(db.get(b.id).c.status, 'Opted out')
  assert(!db.suppressed(db.contact('b', '1234567890')))
  assert.deepEqual(db.due(now + 1000), [])
  db.close()
})
