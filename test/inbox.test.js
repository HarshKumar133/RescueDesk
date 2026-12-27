import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { openLedger } from '../merchant/store.js'
import { merchantServer } from '../merchant/server.js'
import { sample } from '../merchant/samples.js'

const owner = { team: 'first', login: 'A', role: 'owner' }
const viewer = { ...owner, role: 'viewer' }
function ledger(t) {
  const db = openLedger(':memory:')
  t.after(() => db.close())
  return db
}

test('public tour uses fictional activity only and the merchant inbox requires a session', async (t) => {
  const db = ledger(t)
  const server = merchantServer(db)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const get = (path) => fetch(url + path)
  assert.match(await (await get('/')).text(), /Give every delivery/)
  assert.match(await (await get('/desk')).text(), /desk.js/)
  assert.equal((await get('/api/inbox')).status, 401)
  const before = await (await get('/api/example')).json()
  assert.equal(before.length, 160)
  assert.deepEqual(Object.keys(before[0]).sort(), ['carrier', 'minute', 'status'])
  const auth = await fetch(url + '/api/demo', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
  const headers = {
    cookie: auth.headers.get('set-cookie').split(';')[0],
    'content-type': 'application/json',
  }
  const list = await (await fetch(url + '/api/inbox', { headers })).json()
  assert.equal(list.length, 20)
  const created = await (
    await fetch(url + '/api/new', {
      method: 'POST',
      headers,
      body: JSON.stringify({ lang: 'ta', reason: 'CUSTOMER_NOT_REACHABLE' }),
    })
  ).json()
  assert.match(created.events.at(-1).text, /வணக்கம்/)
  const urlCase = url + '/api/cases/' + created.id
  const response = await fetch(urlCase + '/customer', {
    method: 'POST',
    headers,
    body: JSON.stringify({ revision: created.revision, text: 'STOP' }),
  })
  assert.equal((await response.json()).status, 'Opted out')
  assert.equal((await get('/api/cases/' + created.id)).status, 401)
  assert.deepEqual(await (await get('/api/example')).json(), before)
})
test('one rehearsal per eligible shipment with no effect on scans, billing or delivery counts', async (t) => {
  const db = ledger(t)
  db.apply(owner, sample(), true)
  const before = db.dashboard(owner, {}).summary
  const ready = db.snapshot(owner).find((c) => c.lane === 'Ready')
  const held = db.snapshot(owner).find((c) => c.lane === 'Hold')
  assert.throws(() => db.create(owner, { parcel: held.parcel, lang: 'en' }), /review/)
  const open = () => db.create(owner, { parcel: ready.parcel, lang: 'en' })
  const c = open()
  assert.equal(open().id, c.id)
  assert.equal(c.awb, ready.awb)
  const proposal = await db.thread(owner, c.id, 'customer', { revision: c.revision, text: 'Return it' })
  const confirmed = await db.thread(owner, c.id, 'customer', {
    revision: proposal.revision,
    text: 'Yes',
  })
  assert.equal(confirmed.outcome, 'rto')
  assert.deepEqual(db.dashboard(owner, {}).summary, before)
  assert.deepEqual(await db.inbox({ ...owner, team: 'second' }), [])
  await assert.rejects(db.thread({ ...owner, team: 'second' }, c.id), /not found/)
})
test('inbox protects handoff, rejects stale actions and blocks post-STOP human replies', async (t) => {
  const db = ledger(t)
  const spec = { lang: 'en', reason: 'CUSTOMER_NOT_REACHABLE' }
  assert.throws(() => db.create(viewer, spec), /Reviewer/)
  const c = db.create(owner, spec)
  const act = (mode, revision, text) => db.thread(owner, c.id, mode, { revision, text })
  await assert.rejects(db.thread(viewer, c.id, 'takeover', { revision: 1 }), /Reviewer/)
  const human = await act('takeover', 1)
  assert.equal(human.status, 'Human')
  await assert.rejects(act('customer', 1, 'yes'), /changed/)
  await assert.rejects(act('ops', 2, 'We will refund you'), /cannot be promised/)
  const reply = await act('ops', 2, 'Please confirm the delivery day.')
  assert.equal(reply.events.at(-1).role, 'ops')
  const stopped = await act('customer', 3, 'STOP')
  assert.equal(stopped.status, 'Opted out')
  await assert.rejects(act('ops', 4, 'Hello'), /no longer available/)
})
