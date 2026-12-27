import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { preview } from '../scripts/preview-hosted.js'
import { database, migrate, first } from '../cloud/database.js'
import { shiftFiles } from '../merchant/shift-example.js'
import { rowFor } from '../src/demo.js'
import { choices } from '../merchant/web/labels.js'
import { handler } from '../api/router.js'
import { createServer } from 'node:http'

const url = process.env.RESCUEDESK_TEST_DATABASE_URL
if (!url || !['localhost', '127.0.0.1'].includes(new URL(url).hostname))
  throw Error('Set RESCUEDESK_TEST_DATABASE_URL to a disposable loopback PostgreSQL database.')
const suffix = randomBytes(5).toString('hex')
const env = {
  ENABLE_EVAL: 'true',
  RESCUEDESK_VAULT_KEY: randomBytes(32).toString('hex'),
  CRON_SECRET: randomUUID(),
}
const writes = []
const fake = async (url, options) => {
  const path = new URL(url)
  if (path.pathname.endsWith('/ndr'))
    return Response.json({
      data: [
        { ...rowFor(0, 'CUSTOMER_NOT_REACHABLE', 'en', Date.now()), awb: path.searchParams.get('awb') },
      ],
    })
  if (options.method === 'POST') {
    writes.push(options.headers['Idempotency-Key'])
    if (writes.length === 1) throw Error('lost reply after commit')
  }
  return Response.json({})
}
async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  return (path, cookie = '', body, extra = {}) =>
    fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie,
        'content-type': 'application/json',
        'x-vercel-forwarded-for': suffix,
        ...extra,
      },
      body: body && JSON.stringify(body),
    })
}
const cookie = (res) => res.headers.get('set-cookie')?.split(';')[0]
async function result(response) {
  const res = await response,
    data = await res.json()
  assert.equal(res.status, 200, data.error)
  return data
}
async function instance(t) {
  const pool = database(url)
  t.after(() => pool.end())
  return { pool, request: await listen(t, preview(env, pool, fake)) }
}
test('independent Vercel instances use one durable workspace, isolate roles and serialize claims', async (t) => {
  const [{ pool, request: a }, { request: b }] = await Promise.all([instance(t), instance(t)])
  await Promise.all([migrate(pool), migrate(pool)])
  for (const path of [
    '/',
    '/desk',
    '/trips',
    '/assessment',
    '/chat/' + randomUUID(),
    '/crossing.png',
    '/tour.json',
    '/ledger.js',
  ])
    assert.equal((await a(path)).status, 200, path)
  assert.equal((await result(a('/api/router?__route=health'))).storage, 'postgresql')
  assert.equal((await a('/api/demo', '', {}, { origin: 'https://wrong.example' })).status, 403)
  const creds = { login: 'owner' + suffix, password: randomUUID(), name: 'Test Shop' }
  const owner = cookie(await a('/api/account', '', { ...creds, mode: 'register' }))
  const who = (await result(b('/api/session', owner))).user
  assert.equal(who.role, 'owner')
  assert.equal((await result(a('/api/desk', owner))).total, 0)
  const demo = cookie(await b('/api/demo', '', {}))
  assert.equal((await result(a('/api/desk', demo))).total, 48)
  assert.equal((await result(a('/api/inbox', demo))).length, 20)
  assert.equal((await a('/api/report?workspace=' + who.team, demo)).status, 401)
  const reviewer = { login: 'rev' + suffix, password: randomUUID(), role: 'reviewer' }
  const list = await result(b('/api/team', owner, { ...reviewer, mode: 'add' }))
  const r = cookie(await b('/api/account', '', { ...reviewer, mode: 'login' }))
  const files = shiftFiles(Date.now())
  assert.equal((await a('/api/preview', r, { files })).status, 403)
  const { revision } = await result(a('/api/preview', owner, { files }))
  await result(b('/api/import', owner, { files, revision }))
  assert.equal((await a('/api/import', owner, { files, revision })).status, 409)
  const desk = await result(a('/api/desk', r))
  assert.equal(desk.total, 2)
  const c = desk.cases.find((e) => e.lane === 'Ready')
  const claim = {
    parcel: c.parcel,
    version: c.version,
    type: 'claim',
    follow: new Date(Date.now() + 300000).toISOString(),
    reason: 'Shift review',
  }
  const race = await Promise.all([a('/api/work', owner, claim), b('/api/work', r, claim)])
  assert.deepEqual(race.map((x) => x.status).sort(), [200, 409])
  const report = await (await b('/api/report?bucket=verify', owner)).text()
  assert.match(report, /"red","P17"/)
  assert.doesNotMatch(report, /House-A|"blue","P17"/)
  const chat = await result(a('/api/new', owner, { lang: 'ta', parcel: c.parcel }))
  const proposal = await result(
    b('/api/cases/' + chat.id + '/customer', r, { revision: 1, text: choices(chat)[0] }),
  )
  assert.ok(proposal.pending)
  const human = await result(a('/api/cases/' + chat.id + '/takeover', owner, { revision: 2 }))
  assert.equal(human.status, 'Human')
  assert.equal((await a('/api/cases/' + chat.id, demo)).status, 404)
  await result(a('/api/team', owner, { mode: 'remove', id: list.find((x) => x.role === 'reviewer').id }))
  assert.equal((await b('/api/desk', r)).status, 401)
  const other = await instance(t)
  assert.equal((await result(other.request('/api/cases/' + chat.id, owner))).revision, 3)
  const after = await result(other.request('/api/desk', owner))
  assert.equal(after.total, 2)
  const next = cookie(await a('/api/account', '', { ...creds, mode: 'login' }))
  assert.equal((await result(b('/api/desk', next))).total, 2)
  await result(b('/api/logout', next, {}))
  assert.equal((await a('/api/report', next)).status, 401)
})
test('durable reminder worker needs authentication and does not duplicate jobs', async (t) => {
  const { pool, request: a } = await instance(t)
  const token = cookie(await a('/api/demo', '', {}))
  const c = await result(a('/api/new', token, { lang: 'en', reason: 'CUSTOMER_NOT_REACHABLE' }))
  await pool.query(
    `UPDATE rescuedesk.threads SET body=jsonb_set(body,'{created}',to_jsonb($1::bigint)),due=0 WHERE id=$2`,
    [Date.now() - 1810000, c.id],
  )
  assert.equal((await a('/api/jobs')).status, 401)
  const run = () => result(a('/api/jobs', '', null, { authorization: 'Bearer ' + env.CRON_SECRET }))
  await Promise.all([run(), run()])
  const stored = await result(a('/api/cases/' + c.id, token))
  assert.ok(stored.reminded)
  assert.equal(stored.revision, 2)
})
test('assessment demo, encrypted eval credentials, durable replay token and isolated public hooks', async (t) => {
  const { pool, request: a } = await instance(t)
  const { request: b } = await instance(t)
  const demo = await a('/api/assessment/inbox')
  const list = (await result(demo)).list
  assert.equal(list.length, 20)
  const id = list[0].id
  assert.equal((await b('/api/assessment/cases/' + id)).status, 404)
  assert.equal((await b('/api/assessment/cases/' + id, cookie(demo))).status, 200)
  const root = '/api/eval/conversations'
  const key = randomUUID(),
    input = { awb: 'SHIP' + suffix, tms_api_key: key }
  const c = await result(a(root, '', input))
  assert.equal(c.messages.length, 1)
  assert.equal((await result(b(root, '', input))).conversation_id, c.conversation_id)
  const row = await first(
    pool,
    'SELECT sealed,body FROM rescuedesk.eval_cases JOIN rescuedesk.eval_keys USING(scope) WHERE id=$1',
    [c.conversation_id],
  )
  assert.ok(!row.sealed.includes(Buffer.from(key)))
  const path = root + '/' + c.conversation_id + '/messages'
  assert.ok((await result(b(path, '', { text: choices(row.body)[0] }))).messages.length)
  const yes = await result(a(path, '', { text: 'Yes' }))
  assert.ok(yes.messages.length)
  assert.equal(writes.length, 2)
  assert.ok(writes[0])
  assert.equal(writes[1], writes[0])
  await result(b(path, '', { text: 'Yes' }))
  assert.equal(writes.length, 2)
  assert.equal((await a('/api/cases/' + c.conversation_id)).status, 401)
  const disabled = await listen(t, createServer(handler({}, pool, fake)))
  assert.equal((await disabled(root, '', input)).status, 404)
  const prod = await listen(t, createServer(handler(env, pool, fake)))
  assert.match((await prod('/api/demo', '', {})).headers.get('set-cookie'), /Secure/)
})
test('missing hosted configuration has a controlled response', async (t) => {
  const a = await listen(t, createServer(handler({})))
  assert.equal((await a('/api/health')).status, 503)
  assert.equal((await a('/api/eval/conversations', '', {})).status, 404)
})

test('opt-in SQLite import preserves non-demo history and credentials, excludes old sessions, rejects a second import', async (t) => {
  const { openLedger } = await import('../merchant/store.js')
  const { importBusiness } = await import('../scripts/import-local.js')
  const { mkdtempSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const file = join(mkdtempSync(join(tmpdir(), 'desk-import-')), 'ledger.sqlite')
  const old = openLedger(file)
  const login = 'from' + suffix,
    password = randomUUID()
  const session = await old.account({ mode: 'register', name: 'Migration', login, password })
  const who = old.user(session)
  const demo = old.user(old.demo())
  old.apply(who, shiftFiles(Date.now()), true)
  const c = old.details(who, 'blue|P17').shipment
  old.work(who, {
    parcel: c.parcel,
    version: c.version,
    type: 'claim',
    reason: 'Shift review',
    follow: new Date(Date.now() + 300000).toISOString(),
  })
  const chat = old.create(who, { lang: 'hi', parcel: c.parcel })
  old.close()
  const { pool, request: a } = await instance(t)
  const counts = await importBusiness(file, pool)
  assert.equal(counts.workspaces, 1)
  assert.equal(counts.members, 1)
  assert.equal(counts.threads, 1)
  assert.equal(await first(pool, 'SELECT id FROM rescuedesk.teams WHERE id=$1', [demo.team]), undefined)
  assert.equal((await a('/api/desk', 'pilot=' + session)).status, 401)
  const active = cookie(await a('/api/account', '', { mode: 'login', login, password }))
  const cases = await result(a('/api/desk', active))
  assert.equal(cases.total, 2)
  assert.equal(cases.cases.find((p) => p.parcel === c.parcel).assignee, login)
  assert.equal((await result(a('/api/cases/' + chat.id, active))).lang, 'hi')
  await assert.rejects(importBusiness(file, pool), (err) => err.code === '23505')
  assert.equal((await result(a('/api/desk', active))).total, 2)
})
