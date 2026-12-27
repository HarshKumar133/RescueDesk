import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLedger } from '../merchant/store.js'
import { merchantServer } from '../merchant/server.js'
import { parseCSV, summarize } from '../merchant/ledger.js'
import { sample } from '../merchant/samples.js'
const now = Date.now()
const when = (n) => new Date(now + n * 60000).toISOString()
const header = 'carrier,awb,event_id,status,occurred_at,billed_inr'
const rows = (...lines) => [header, ...lines].join('\n')
const scan = (id, status, n, carrier = 'local', awb = 'A1') =>
  [carrier, awb, id, status, when(n), '1.25'].join(',')
const actor = { team: 'test', role: 'owner', login: 'Operator' }
function ledger(t) {
  const db = openLedger(':memory:')
  t.after(() => db.close())
  return db
}
test('preview is read-only, two layouts merge and repeated exports are idempotent', (t) => {
  const db = ledger(t),
    files = sample(now)
  const p = db.apply(actor, files)
  assert.equal(p.added, 160)
  assert.equal(db.snapshot(actor).length, 0)
  db.apply(actor, files, p.revision)
  const { summary } = db.dashboard(actor, {})
  assert.equal(summary.total, 48)
  assert.equal(summary.outcomes.delivered, 18)
  assert.equal(summary.outcomes.returned, 7)
  assert.equal(summary.lanes.Ready, 7)
  assert.equal(summary.lanes.Tracking, 6)
  assert.equal(summary.cost, 52.35)
  assert.equal(db.apply(actor, files).skipped, 160)
  assert.throws(() => db.apply(actor, files, p.revision), /Preview/)
})
test('strict redacted headers, quotes, offsets and validation errors', () => {
  assert.throws(() => parseCSV(header + ',phone\n' + scan('X', 'ndr', -5) + ',ignored'), /Unexpected/)
  assert.throws(
    () => parseCSV('carrier,courier,awb,status,occurred_at\na,a,Q1,ndr,2025-12-20'),
    /duplicate/,
  )
  const csv =
    '\ufeff' +
    rows(
      scan('id', 'NDR', -4, '"Blue Line"'),
      scan('id2', 'ndr', 20),
      scan('id3', 'invalid', -20),
      scan('id4', 'ndr', -12, 'local', '=SUM(A1)'),
      'cargo,T1,id5,failed,2025-02-30T06:00:00Z,1',
      'c,B1,t2,ndr,2025-08-01T00:00,1',
    ).replaceAll('\n', '\r\n')
  const result = parseCSV(csv, now)
  assert.equal(result.events[0].carrier, 'blue line')
  assert.equal(result.rejected.length, 5)
  assert.equal(result.rejected[0].row, 3)
})
test('same courier event conflicts stay excluded, separate couriers can reuse a waybill', (t) => {
  const db = ledger(t)
  const csv = rows(
    scan('A', 'ndr', -50),
    scan('A', 'ndr', -50),
    scan('A', 'delivered', -10),
    scan('A', 'ndr', -50, 'other'),
  )
  const r = db.apply(actor, [csv], true)
  assert.deepEqual([r.added, r.skipped, r.rejected], [2, 1, 1])
  assert.equal(db.snapshot(actor).length, 2)
  assert.equal(db.snapshot({ ...actor, team: 'another' }).length, 0)
})
test('late reports never reopen completed parcels and contradictory outcomes are flagged', (t) => {
  const db = ledger(t)
  db.apply(actor, [rows(scan('2', 'Delivered', -10))], true)
  db.apply(actor, [rows(scan('1', 'NDR', -30))], true)
  let c = db.snapshot(actor)[0]
  assert.equal(c.status, 'delivered')
  assert.equal(c.scans, 2)
  db.apply(actor, [rows(scan('3', 'returned', -2))], true)
  c = db.snapshot(actor)[0]
  assert.equal(c.lane, 'Review')
  assert.equal(c.status, 'unknown')
})
test('no eligibility without consent, ownership, attempt, cutoff and action evidence', () => {
  const first = parseCSV(sample(now)[0], now).events[0]
  assert.equal(summarize([first], now).lane, 'Ready')
  for (const attrs of [
    { payment_type: 'prepaid' },
    { consent: 'unknown' },
    { contact_owner: 'unknown' },
    { attempt: 2 },
    { deadline: undefined },
    { available_actions: 'none' },
    { reason: 'Address issue' },
  ]) {
    assert.equal(summarize([{ ...first, ...attrs }], now).lane, 'Review')
  }
  for (const attrs of [{ contact_owner: 'carrier' }, { arm: 'control' }, { consent: 'no' }]) {
    assert.equal(summarize([{ ...first, ...attrs }], now).lane, 'Hold')
  }
  assert.equal(summarize([first], first.deadline).lane, 'Expired')
  assert.equal(
    summarize(
      [
        { ...first, consent: 'withdrawn' },
        { ...first, at: first.at + 1 },
      ],
      now,
    ).lane,
    'Hold',
  )
})
test('concurrent reviews, stale preview and role limits', (t) => {
  const db = ledger(t)
  db.apply(actor, sample(now), true)
  const c = db.snapshot(actor)[0]
  const choice = { choice: 'Preventable', version: c.version }
  assert.throws(() => db.details({ ...actor, role: 'viewer' }, c.parcel, choice), /Reviewer/)
  assert.throws(() => db.apply({ ...actor, role: 'reviewer' }, sample(now)), /owners/)
  assert.throws(() => db.details({ ...actor, team: 'other' }, c.parcel), /not found/)
  db.details({ ...actor, role: 'reviewer' }, c.parcel, choice)
  assert.throws(() => db.details(actor, c.parcel, choice), /changed/)
  const files = [rows(scan('q', 'failed', -5))]
  const preview = db.apply(actor, files)
  assert.throws(() => db.apply(actor, [rows(scan('q', 'delivered', -2))], preview.revision), /changed/)
  assert.equal(db.snapshot(actor).length, 48)
})
test('ledger survives restart and missing fees never masquerade as complete', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'merchant-')), 'pilot.sqlite')
  let db = openLedger(file)
  db.apply(actor, [rows(scan('a', 'accepted', -20).replace('1.25', ''))], true)
  db.close()
  db = openLedger(file)
  const { summary } = db.dashboard(actor, {})
  assert.equal(summary.priced, 0)
  assert.equal(summary.lanes.Closed, 0)
  assert.equal(summary.total, 1)
  db.close()
})
test('private local HTTP pilot isolates workspaces and revokes viewer sessions', async (t) => {
  const db = ledger(t)
  const server = merchantServer(db)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/'
  const call = async (path, cookie = '', b) =>
    fetch(url + path, {
      method: b ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: b && JSON.stringify(b),
    })
  const creds = { mode: 'register', name: 'Store A', login: 'shopA', password: 'Test password only' }
  const signin = async (b) => {
    const res = await call('account', '', b)
    assert.equal(res.status, 200)
    return res.headers.get('set-cookie').split(';')[0]
  }
  assert.equal((await call('desk')).status, 401)
  assert.equal((await call('eval/conversations', '', {})).status, 404)
  const owner = await signin(creds),
    other = await signin({ ...creds, login: 'shopB', name: 'Store B' })
  const files = sample(now)
  const { revision } = await (await call('preview', owner, { files })).json()
  assert.equal((await call('import', owner, { files, revision })).status, 200)
  assert.equal((await (await call('desk', other)).json()).total, 0)
  assert.equal((await (await call('desk?lane=Ready', owner)).json()).total, 7)
  const csv = await (await call('report', owner)).text()
  assert.equal(csv.trim().split('\n').length, 49)
  assert(!csv.includes(creds.password))
  const guest = { ...creds, mode: 'add', login: 'otherUser', role: 'viewer' }
  const members = await (await call('team', owner, guest)).json()
  const viewer = await signin({ ...guest, mode: 'login' })
  assert.equal((await call('desk', viewer)).status, 200)
  assert.equal((await call('preview', viewer, { files })).status, 403)
  await call('team', owner, { mode: 'remove', id: members.find((m) => m.role === 'viewer').id })
  assert.equal((await call('desk', viewer)).status, 401)
  await call('logout', owner, {})
  assert.equal((await call('desk', owner)).status, 401)
})
