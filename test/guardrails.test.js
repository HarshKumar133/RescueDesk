import test from 'node:test'
import assert from 'node:assert/strict'
import { start, receive, flush } from '../src/agent.js'
import { rowFor, reasons } from '../src/demo.js'
import { store } from '../src/store.js'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const now = Date.parse('2026-12-21T04:00Z')
function fixture(i = 0) {
  const c = start(rowFor(i, reasons[0], 'en', now), now)
  const writes = []
  const client = { write: async (_, route) => writes.push(route) }
  const send = (s, n = 0) => receive(c, s, client, undefined, now + n)
  return { c, send, client, writes }
}
test('unavailable same-day slots are checked again at confirmation and on recovery', async () => {
  const { c, client, writes, send } = fixture()
  await send('today morning')
  assert.equal(c.status, 'Confirming')
  await send('Yes', 3 * 3600_000)
  assert(!c.pending)
  c.job = { kind: 'reattempt', token: 'original', body: { date: '2026-12-21', slot: 'morning' } }
  await flush(c, client, () => {}, now + 3 * 3600_000)
  assert.equal(c.job.token, 'original')
  assert.equal(c.job.retryAt, null)
  assert.equal(c.status, 'Needs ops')
  assert.equal(writes.length, 0)
})
test('STOP preserves evidence of an earlier uncertain booking for both orders', async () => {
  const db = store(mkdtempSync(join(tmpdir(), 'suppression-')))
  const a = fixture(1).c,
    b = fixture(2).c
  const save = (c) => db.save('tenant', c, 1000)
  for (const c of [a, b]) {
    c.contact = db.contact('tenant', '9000000001')
    c.job = { kind: 'reattempt', token: c.id, retryAt: now }
    save(c)
  }
  await receive(a, 'Please do not send me any more messages', { write: async () => {} }, save, now)
  for (const c of [a, b]) {
    const persisted = db.get(c.id).c
    assert.equal(persisted.status, 'Opted out')
    assert.equal(persisted.reconciliation.token, c.id)
    assert.equal(persisted.reconciliation.retryAt, null)
  }
  assert.deepEqual(db.due(now + 1000000), [])
  db.close()
})
test('a post-confirmation change retains the earlier booking, never books twice', async () => {
  const { c, writes, send } = fixture()
  for (const s of ['Tomorrow afternoon', 'Yes', 'Actually evening instead', 'Yes']) await send(s)
  assert.equal(c.status, 'Needs ops')
  assert.equal(c.result.slot, 'afternoon')
  assert.equal(c.changeRequest.priorOutcome, 'reattempt')
  assert.deepEqual(writes, ['reattempt'])
})
