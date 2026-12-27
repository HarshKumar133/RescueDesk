import { DatabaseSync } from 'node:sqlite'
import { copyLedger } from '../scripts/merchant-copy.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLedger } from '../merchant/store.js'
import { merchantServer } from '../merchant/server.js'
import { clockStart as now, shiftFiles, progress } from '../merchant/shift-example.js'
import { walkthrough } from '../scripts/merchant-shift.js'
import { economics } from '../merchant/projection.js'
import { inspect, mapped } from '../merchant/web/map.js'
import { choices, tr } from '../merchant/web/labels.js'
import { parseCSV } from '../merchant/ledger.js'
import { rehearsal } from '../merchant/rehearsal.js'

const owner = { team: 'orchard', login: 'ellis', role: 'owner' },
  reviewer = { ...owner, login: 'reviewer', role: 'reviewer' },
  lead = { ...owner, login: 'lead', role: 'supervisor' }
const [blue, red] = shiftFiles()
const iso = (m) => new Date(now + m * 60000).toISOString()
const path = () => join(mkdtempSync(join(tmpdir(), 'rescue-test-')), 'offline.sqlite')
const parcel = 'blue|P17'
function setup(t, clock = () => now) {
  const db = openLedger(':memory:', clock)
  t.after(() => db.close())
  const load = (...files) => db.apply(owner, files, db.apply(owner, files).revision)
  const get = () => db.details(owner, parcel)
  const op = (type, more = {}) => ({
    type,
    parcel,
    reason: 'Shift review',
    follow: iso(60),
    version: get().shipment.version,
    ...more,
  })
  return { db, load, get, op }
}
test('fixed-clock two-carrier shift from empty through late replay', () =>
  assert.equal(walkthrough().at(-1).delivered, 1))
test('both conflict orders quarantine all variants, exclude spend, require a scoped supervisor decision', (t) => {
  let first
  for (const reverse of [false, true]) {
    const { db, load, get, op } = setup(t)
    const variants = [blue, blue.replace('Pune,0', 'Delhi,15')]
    if (reverse) variants.reverse()
    load(variants[0])
    assert.equal(load(variants[1]).quarantined, 1)
    const {
      shipment: c,
      conflicts: [g],
    } = get()
    assert.equal(c.lane, 'Review')
    assert.equal(c.priced, false)
    assert.equal(c.paise, 0)
    assert.equal(g.variants.length, 2)
    first ??= g.issue
    assert.equal(first, g.issue)
    const b = op('resolve', { issue: g.issue, chosen: g.variants.find((v) => v.zone === 'Pune').hash })
    assert.throws(() => db.work(reviewer, b), /Supervisor/)
    db.work(lead, b)
    assert.equal(get().shipment.lane, 'Ready')
    assert.equal(get().journal[0].evidence.length, 2)
    assert.equal(db.apply(owner, variants).skipped, 2)
    load(blue.replace('Pune', 'Mumbai'))
    assert.equal(get().shipment.conflict, true)
  }
})
test('browser mapping removes canaries and the server binds revision, profile and time zone', (t) => {
  const { db, load, get } = setup(t)
  const raw =
    'courier,waybill,source_event_id,event_type,occurred_at,email\nBlue,P17,s1,ndr,2026-12-21 14:00,private-canary'
  const f = inspect(raw)
  const csv = mapped(f, f.targets)
  assert.doesNotMatch(csv, /private|email/)
  assert.throws(() => parseCSV(raw, now), /Unexpected/)
  assert.throws(() => mapped(f, [...f.targets.slice(0, -1), 'zone']), /personal/)
  const layout = {
    headers: f.headers.slice(0, -1),
    targets: f.targets.slice(0, -1),
    label: 'Courier',
    zone: 'IST',
  }
  assert.equal(db.saveProfile(owner, layout).version, 1)
  assert.equal(db.saveProfile(owner, layout).version, 2)
  assert.throws(() => db.saveProfile(lead, layout), /Owner/)
  const file = { label: 'Courier', version: 1, zone: 'IST', csv }
  const p = db.apply(owner, [file])
  assert.equal(p.preview[0].at, now - 300000)
  assert.throws(() => db.apply(owner, [{ ...file, zone: 'UTC' }]), /changed/)
  load(red)
  assert.throws(() => db.apply(owner, [file], p.revision), /Preview/)
  load(file)
  assert.equal(get().shipment.source.mapping, 'Courier v1')
  assert.throws(() => inspect('a,a\nb,b'), /duplicate/)
  assert.equal(parseCSV(progress('f', 'unmapped', -1), now).rejected.length, 1)
  assert.equal(
    parseCSV('carrier,awb,status,occurred_at,currency\nBlue,P17,ndr,' + iso(-1) + ',USD', now).rejected
      .length,
    1,
  )
  assert.equal(
    parseCSV('carrier,awb,status,occurred_at\nBlue,P17,ndr,' + iso(-1), now).events[0].fallback,
    true,
  )
})
test('four pilot file types, split orders, unambiguous references and verified reach', (t) => {
  const { db, load, get } = setup(t)
  const parcels =
    'tenant_ref,shipment_ref,order_ref,carrier,payment_type,service_zone,dispatched_at,final_status,final_at\nM1,P17,O1,Blue,COD,Pune,' +
    iso(-500) +
    ',,\nM1,P18,O1,Blue,COD,Pune,' +
    iso(-500) +
    ',cancelled,' +
    iso(-3)
  const logs =
    'shipment_ref,attempt_no,action_ref,actor_type,channel,action,requested_at,accepted_at,executed_at,evidence_ref,billed_inr,staff_seconds\nP17,1,A1,provider,whatsapp,message_delivered,' +
    iso(-3) +
    ',,,X1,1.25,'
  const trials =
    'shipment_ref,household_ref_if_approved,assigned_at,arm,eligibility_rule_version,consent_status,policy_version\nP17,H1,' +
    iso(-10) +
    ',assisted,v1,yes,v2\nP18,H2,' +
    iso(-400) +
    ',control,v1,yes,v2'
  const files = [logs, trials, blue, parcels]
  assert.equal(load(...files).added, 6)
  assert.equal(db.apply(owner, files).skipped, 6)
  assert.equal(get().shipment.order, 'O1')
  assert.equal(get().shipment.paise, 125)
  assert.equal(get().shipment.timed, false)
  assert.equal(get().shipment.lane, 'Hold')
  assert.doesNotMatch(JSON.stringify(get()), /House-A|household_ref|recipient_ref|sender_ref/)
  const { trial, shift, total } = db.dashboard(owner)
  assert.equal(total, 2)
  assert.equal(trial.assisted.total, 1)
  assert.equal(trial.control.outcomes.cancelled, 1)
  assert.equal(shift.reach30, 1)
  assert.deepEqual(shift.bounds, [-1, 0])
  assert.equal(load(trials.replace('assisted', 'control')).quarantined, 1)
  assert.equal(get().shipment.lane, 'Review')
  load(red)
  assert.match(db.apply(owner, [logs]).errors[0].message, /ambiguous/)
})
test('claim, decision, expiry and stale policy never imply execution', (t) => {
  let at = now
  const { db, load, get, op } = setup(t, () => at)
  load(blue)
  const first = op('claim')
  db.work(reviewer, first)
  assert.throws(() => db.work(owner, first), /reviewer/)
  assert.throws(() => db.work(reviewer, op('release', { follow: iso(-1) })), /future/)
  db.work(reviewer, op('edit', { replacement: 'Verify manifest' }))
  db.work(reviewer, op('dismiss'))
  const approval = op('accept')
  db.work(reviewer, approval)
  assert.equal(get().shipment.approvedBy, 'reviewer')
  assert.equal(get().shipment.status, 'failed')
  const policy = { minutes: 10, due: 5, carrier: 'blue' }
  assert.throws(() => db.configure(reviewer, policy), /Supervisor/)
  const prev = op('accept')
  db.configure(lead, policy)
  assert.match(get().shipment.guidance, /Stale/)
  assert.throws(() => db.work(reviewer, prev), /changed/)
  assert.throws(() => db.work(reviewer, op('accept')), /Eligibility/)
  db.work(reviewer, op('release'))
  at += 26 * 60000
  assert.equal(get().shipment.lane, 'Expired')
  assert.equal(db.dashboard(owner, { bucket: 'late' }).total, 1)
})
test('suppression travels across parcels only for the same sender, purpose and recipient', (t) => {
  const { db, load, get, op } = setup(t)
  const another = (id) => blue.replace('P17', id).replace('Blue1', id)
  load(
    blue,
    another('P18'),
    another('P19').replace('Shop', 'Store'),
    another('P20').replace('outreach', 'outreach,purpose').replace(',none', ',none,support'),
  )
  db.work(owner, op('claim'))
  db.work(owner, op('portal', { action: 'opt_out', occurred_at: iso(0), evidence: 'Proof1' }))
  assert.equal(get().shipment.suppressed, true)
  assert.equal(db.details(owner, 'blue|P18').shipment.lane, 'Hold')
  for (const id of ['P19', 'P20']) assert.equal(db.details(owner, 'blue|' + id).shipment.lane, 'Ready')
  assert.throws(
    () => db.work(owner, op('portal', { action: 'contact', evidence: 'X2', occurred_at: iso(0) })),
    /held/,
  )
})
test('scenario arithmetic handles unknown costs, scaled cohorts and zero lift', () => {
  const params = {
    treated: 1000,
    control: 500,
    deliveredT: 770,
    deliveredC: 350,
    returnedT: 230,
    returnedC: 150,
    spendT: 6000,
    spendC: 500,
    freight: 175,
  }
  const m = economics(params)
  assert.equal(Math.round(m.extra), 70)
  assert.equal(Math.round(m.avoided), 70)
  assert.equal(m.per.toFixed(2), '71.43')
  assert.equal(Math.round(m.net), 7250)
  assert.equal(Math.round(economics({ ...params, returnedT: 280 }).net), -1500)
  for (const deliveredT of [690, 700]) assert.equal(economics({ ...params, deliveredT }).per, null)
  assert.equal(economics({ ...params, spendT: null }).net, null)
})
test('practice clock advances with no tabs, survives restart, and never ticks on reads', async () => {
  const file = path()
  let time = now,
    db = openLedger(file, () => time)
  const c = db.create(owner, { lang: 'ta', reason: 'CUSTOMER_NOT_REACHABLE' })
  time += 1800001
  await db.inbox(owner)
  assert.equal((await db.thread(owner, c.id)).revision, 1)
  db.advance()
  db.close()
  db = openLedger(file, () => time)
  try {
    db.advance()
    const after = await db.thread(owner, c.id)
    assert.equal(after.revision, 2)
    assert.ok(after.reminded)
    time += 1800001
    db.advance()
    assert.equal((await db.thread(owner, c.id)).status, 'Needs ops')
  } finally {
    db.close()
  }
})
test('all localized practice choices including both confirmations and skipped Sunday', async (t) => {
  const saturday = Date.parse('2026-12-26T14:05:00+05:30')
  const { db } = setup(t, () => saturday)
  for (const lang of ['en', 'hinglish', 'hi', 'ta']) {
    for (const [reason, expected] of [
      ['CUSTOMER_NOT_REACHABLE', ['reattempt', 'rto']],
      ['COD_NOT_READY', ['prepaid', 'reattempt']],
      ['ADDRESS_ISSUE', ['address_update']],
    ]) {
      for (const [index, kind] of expected.entries()) {
        for (const confirmation of ['yes', 'no']) {
          const c = db.create(
            { ...owner, team: [lang, kind, reason, confirmation].join('-') },
            { lang, reason },
          )
          const actor = { ...owner, team: [lang, kind, reason, confirmation].join('-') }
          const text = choices(c, saturday)[index]
          assert.ok(text)
          if (kind === 'reattempt') assert.match(text, /2026-12-28/)
          const next = await db.thread(actor, c.id, 'customer', { revision: 1, text })
          assert.equal(next.pending?.kind, kind, lang + ' ' + text)
          assert.equal(next.lang, lang)
          const done = await db.thread(actor, c.id, 'customer', {
            revision: next.revision,
            text: tr(next, confirmation),
          })
          assert.equal(
            done.status === 'Resolved',
            confirmation === 'yes',
            lang + ' ' + kind + ' ' + confirmation,
          )
        }
      }
    }
  }
})
test('takeover invalidates the proposal, blocks another operator and leaves carrier proof unchanged', async (t) => {
  const { db, load } = setup(t)
  load(blue)
  const before = db.dashboard(owner).summary
  let c = db.create(owner, { parcel, lang: 'en' })
  const act = (a, mode, text) => db.thread(a, c.id, mode, { revision: c.revision, text })
  c = await act(owner, 'customer', choices(c, now)[0])
  assert.ok(c.pending)
  c = await act(owner, 'takeover')
  assert.equal(c.human, owner.login)
  assert.ok(!c.pending)
  await assert.rejects(act(reviewer, 'ops', 'hello'), /Another operator/)
  c = await act(owner, 'release')
  c = await act(owner, 'customer', 'yes')
  assert.notEqual(c.status, 'Resolved')
  assert.deepEqual(db.dashboard(owner).summary, before)
})

test('HTTP workspaces isolate identical parcels and exports, enforce handoff roles and expire customer views', async (t) => {
  let at = now
  const db = openLedger(':memory:', () => at),
    demo = openLedger(':memory:', () => at)
  const server = merchantServer(db, demo)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    db.close()
    demo.close()
  })
  const url = 'http://127.0.0.1:' + server.address().port + '/api/'
  const call = (path, cookie = '', body, headers = {}) =>
    fetch(url + path, {
      headers: { 'content-type': 'application/json', cookie, ...headers },
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
    })
  const login = async (name, mode = 'login') => {
    const res = await call('account', '', { mode, login: name, password: 'synthetic-pass', name })
    assert.equal(res.status, 200)
    return res.headers.get('set-cookie').split(';')[0]
  }
  const a = await login('orchard', 'register'),
    b = await login('coast', 'register')
  const { user } = await (await call('session', a)).json()
  assert.equal((await call('desk', b, null, { 'X-Workspace': user.team })).status, 401)
  assert.equal((await call('desk', a, null, { origin: 'https://example.invalid' })).status, 403)
  assert.equal((await call('eval/conversations', a, {})).status, 404)
  const read = async (cookie) => (await (await call('parcel?id=blue%7CP17', cookie)).json()).shipment
  for (const cookie of [a, b]) {
    assert.equal((await (await call('desk', cookie)).json()).total, 0)
    const files = cookie === a ? [blue, red] : [blue.replace('Pune', 'OtherZone'), red]
    const { revision } = await (await call('preview', cookie, { files })).json()
    assert.equal((await call('import', cookie, { files, revision })).status, 200)
  }
  const exported = await (await call('report?bucket=verify', a)).text()
  assert.match(exported, /"red","P17"/)
  assert.doesNotMatch(exported, /OtherZone|House-A|House-B|Permit1|"blue"/)
  for (const role of ['reviewer', 'supervisor', 'viewer']) {
    assert.equal(
      (await call('team', a, { mode: 'add', login: role, role, password: 'synthetic-pass' })).status,
      200,
    )
  }
  const r = await login('reviewer'),
    s = await login('supervisor'),
    v = await login('viewer')
  const change = async (cookie, type, more = {}) =>
    call('work', cookie, {
      type,
      version: (await read(a)).version,
      parcel,
      reason: 'Shift review',
      follow: iso(15),
      ...more,
    })
  assert.equal((await change(v, 'claim')).status, 403)
  assert.equal((await call('preview', s, { files: [blue] })).status, 403)
  assert.equal((await call('team', r)).status, 403)
  const version = (await read(a)).version
  const results = await Promise.all([r, s].map((cookie) => change(cookie, 'claim', { version })))
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409])
  assert.equal((await read(b)).assignee, '')
  assert.equal((await change(s, 'reassign', { to: 'reviewer' })).status, 200)
  assert.equal((await change(r, 'handoff', { to: 'orchard' })).status, 200)
  assert.equal((await read(a)).assignee, 'orchard')
  const { id } = await (await call('new', r, { parcel, lang: 'en' })).json()
  assert.equal((await call('cases/' + id, b)).status, 404)
  const uid = (await (await call('team', a)).json()).find((e) => e.login === 'reviewer').id
  await call('team', a, { mode: 'remove', id: uid })
  for (const path of ['desk', 'inbox', 'report', 'cases/' + id])
    assert.equal((await call(path, r)).status, 401)
  assert.equal((await change(r, 'claim')).status, 401)
  at += 8 * 3600000
  assert.equal((await call('cases/' + id, a)).status, 401)
  assert.equal((await call('report', a)).status, 401)
})
const job = {
  team: 'Shop',
  carrier: 'blue',
  parcel,
  recipient: 'token1',
  kind: 'retry',
  due: now,
  expires: now + 600000,
  version: '1',
}
const manifest = {
  ...job,
  cutoff: job.expires,
  open: true,
  permitted: true,
  activeOperator: true,
  approved: true,
  confirmed: true,
  available: true,
  contactOwner: 'merchant',
  template: true,
  contactHours: true,
}
const enable = (db) =>
  ['all', 'carrier/blue', 'action/retry', 'action/reminder'].forEach((scope) =>
    db.allow(job.team, scope),
  )
test('offline double keeps one uncertain booking after lost reply, STOP on another parcel, restart and pause', async () => {
  const file = path()
  let first = rehearsal(file, () => now),
    second = rehearsal(file, () => now)
  enable(first)
  const sent = []
  const provider = {
    read: async () => manifest,
    submit: async (j) => {
      sent.push(j.token)
      throw Error('lost')
    },
    lookup: async (id) => (sent.includes(id) ? { ref: 'booked' } : null),
  }
  const id = first.queue(job),
    other = first.queue({ ...job, kind: 'reminder', parcel: 'blue|P18' })
  assert.equal(second.queue(job), id)
  await Promise.all([first.perform(id, provider), second.perform(id, provider)])
  assert.deepEqual(sent, [id])
  assert.equal(first.get(id).state, 'uncertain')
  assert.throws(() => second.queue({ ...job, version: '2' }), /reconciliation/)
  first.stop(job.team, job.recipient)
  second.pause(job.team)
  first.close()
  second.close()
  const resumed = rehearsal(file, () => now)
  try {
    await resumed.perform(id, provider)
    await resumed.perform(other, provider)
    assert.equal(resumed.backlog(job.team).find((g) => g.state === 'uncertain').total, 1)
    assert.equal(resumed.get(other).state, 'held')
    assert.equal(resumed.get(id).state, 'uncertain')
    await resumed.reconcile(id, provider)
    assert.equal(resumed.get(id).ref, 'booked')
    assert.deepEqual(sent, [id])
    assert.equal(resumed.receipt('Shop', 'r1'), true)
    assert.equal(resumed.receipt('Shop', 'r1'), false)
  } finally {
    resumed.close()
  }
})
test('durable unattended reminder executes once, pause, takeover, time or revocation block submissions', async () => {
  let at = now
  const file = path(),
    clock = () => at
  let db = rehearsal(file, clock)
  let sends = 0
  const provider = {
    read: async () => manifest,
    submit: async () => {
      sends++
      return 'ok'
    },
  }
  const reminder = { ...job, kind: 'reminder', due: at + 1000 }
  const id = db.queue(reminder)
  enable(db)
  await db.perform(id, provider)
  assert.equal(sends, 0)
  db.close()
  at += 1000
  db = rehearsal(file, clock)
  const two = rehearsal(file, clock)
  try {
    await Promise.all([db.perform(id, provider), two.perform(id, provider)])
    assert.equal(sends, 1)
    for (const [key, v] of Object.entries({
      takenOver: true,
      replied: true,
      activeOperator: false,
      permitted: false,
      template: false,
      contactHours: false,
      version: 'old',
      cutoff: at,
      contactOwner: 'carrier',
    })) {
      const blocked = db.queue({ ...reminder, parcel: key })
      await db.perform(blocked, {
        ...provider,
        read: async () => ({ ...manifest, parcel: key, [key]: v }),
      })
      assert.equal(db.get(blocked).state, 'held')
    }
    db.pause(job.team, 'carrier/blue')
    await two.perform(db.queue(job), provider)
    assert.equal(sends, 1)
  } finally {
    db.close()
    two.close()
  }
})
test('unconfigured lanes fail closed, 429 respects wait and reuses key, 500 requires lookup', async (t) => {
  let at = now
  const db = rehearsal(':memory:', () => at)
  t.after(() => db.close())
  const keys = []
  const provider = {
    dedupeUntil: job.expires,
    read: async () => manifest,
    submit: async ({ token }) => {
      keys.push(token)
      throw Object.assign(Error(), {
        status: keys.length === 1 ? 429 : 500,
        rejected: true,
        after: 5000,
      })
    },
    lookup: async () => null,
  }
  const closed = db.queue({ ...job, parcel: 'unapproved' })
  await db.perform(closed, provider)
  assert.equal(keys.length, 0)
  enable(db)
  const id = db.queue(job)
  await db.perform(id, provider)
  at += 4999
  await db.perform(id, provider)
  assert.equal(keys.length, 1)
  at++
  await db.perform(id, provider)
  await db.perform(id, provider)
  await db.reconcile(id, provider)
  assert.deepEqual(keys, [id, id])
  assert.equal(db.get(id).state, 'uncertain')
  await db.reconcile(id, { ...provider, lookup: async () => ({ absent: true }) })
  assert.equal(db.get(id).state, 'waiting')
  at += 60000
  await db.perform(id, {
    ...provider,
    submit: async ({ token }) => {
      assert.equal(token, id)
      return 'recovered'
    },
  })
  assert.equal(db.get(id).state, 'accepted')
})

test('contradictory final scans with distinct IDs require explicit retention', (t) => {
  const { load, get, db, op } = setup(t)
  load(blue, progress('end', 'delivered', -9), progress('bad', 'returned', -1))
  const {
    conflicts: [g],
    shipment: c,
  } = get()
  assert.equal(c.status, 'unknown')
  assert.equal(c.confirmedFinal, false)
  db.work(
    lead,
    op('resolve', { issue: g.issue, chosen: g.variants.find((e) => e.status === 'delivered').hash }),
  )
  assert.equal(get().shipment.status, 'delivered')
  assert.equal(get().journal.at(-1).evidence.length, 2)
})
test('v1 data, restored v2 evidence, session expiry, non-overwriting rollback on an offline copy', async () => {
  const file = path()
  const legacy = new DatabaseSync(file)
  legacy.exec(
    'CREATE TABLE scans(team TEXT,carrier TEXT,event TEXT,awb TEXT,body TEXT,PRIMARY KEY(team,carrier,event))',
  )
  const { row, kind, originalReason, ...old } = parseCSV(blue, now).events[0]
  legacy
    .prepare('INSERT INTO scans VALUES(?,?,?,?,?)')
    .run(owner.team, 'blue', old.id, old.awb, JSON.stringify(old))
  legacy.close()
  const db = openLedger(file, () => now)
  const session = await db.account({
    mode: 'register',
    name: 'Test',
    login: 'testing',
    password: 'only-for-tests',
  })
  try {
    assert.equal(db.snapshot(owner).length, 1)
    assert.equal(db.apply(owner, [blue]).skipped, 1)
    db.apply(owner, [red], true)
    db.work(owner, {
      type: 'claim',
      parcel,
      reason: 'Shift review',
      follow: iso(20),
      version: db.details(owner, parcel).shipment.version,
    })
    const target = file + '-restored'
    const copy = await copyLedger(file, target)
    await assert.rejects(copyLedger(file, target), /EEXIST/)
    const restored = openLedger(copy, () => now)
    try {
      assert.equal(restored.snapshot(owner).length, 2)
      assert.equal(restored.details(owner, parcel).shipment.assignee, 'ellis')
      assert.equal(restored.user(session), undefined)
    } finally {
      restored.close()
    }
    const oldCopy = new DatabaseSync(await copyLedger(file, file + '-prior', true), { readOnly: true })
    try {
      assert.equal(oldCopy.prepare('PRAGMA user_version').get().user_version, 0)
      assert.equal(oldCopy.prepare('SELECT COUNT(*) n FROM scans').get().n, 1)
      assert.equal(oldCopy.prepare('SELECT COUNT(*) n FROM archive_v2_journal').get().n, 1)
    } finally {
      oldCopy.close()
    }
    assert.equal(db.user(session).login, 'testing')
    assert.equal(db.snapshot(owner).length, 2)
  } finally {
    db.close()
  }
})
test('missing contact proof, active outreach and merchant risk block review eligibility', (t) => {
  for (const row of [
    blue.replace(',none', ',active'),
    blue.replace(',none', ','),
    blue.replace('Permit1', ''),
    blue.replace('outreach', 'outreach,risk').replace(',none', ',none,high'),
  ]) {
    const { load, get } = setup(t)
    load(row)
    assert.notEqual(get().shipment.lane, 'Ready')
  }
})
test('one shipment per campaign, independent receipt steps and a fixed observation horizon', (t) => {
  const { load, db } = setup(t)
  const trials =
    'awb,carrier,assigned_at,arm,eligibility_rule_version,policy_version,campaign,observation_end_at\nP17,Blue,' +
    iso(-12) +
    ',assisted,v1,v2,Spring,' +
    iso(-4) +
    '\nP17,Red,' +
    iso(-11) +
    ',control,v1,v2,Winter,' +
    iso(30)
  const stages = ['message_sent', 'message_accepted', 'message_delivered']
  const log =
    'awb,carrier,action,action_ref,evidence_ref,requested_at,actor_type,channel\n' +
    stages
      .map((k, i) => 'P17,Blue,' + k + ',A' + i + ',X' + i + ',' + iso(i - 10) + ',provider,whatsapp')
      .join('\n')
  load(blue, red, trials, log, progress('late', 'delivered', -1))
  const { trial, shift, summary } = db.dashboard(owner, { campaign: 'Spring' })
  assert.equal(trial.mature, true)
  assert.equal(trial.assisted.total, 1)
  assert.equal(trial.control.total, 0)
  assert.equal(trial.assisted.outcomes.delivered, 0)
  assert.equal(summary.outcomes.delivered, 1)
  assert.equal(shift.extraContacts, 0)
  assert.equal(shift.reach30, 1)
  assert.equal(db.dashboard(owner, { campaign: 'Winter' }).shift.reach30, null)
})

test('a changed cutoff invalidates both the pending recommendation and a chat confirmation', async (t) => {
  const { db, load, get, op } = setup(t)
  load(blue)
  db.work(owner, op('claim'))
  const stale = op('accept')
  const c = db.create(owner, { parcel, lang: 'en' })
  const request = await db.thread(owner, c.id, 'customer', { revision: 1, text: choices(c, now)[0] })
  assert.equal(request.pending.kind, 'reattempt')
  load(blue.replace('Blue1', 'Blue2').replace(iso(-13), iso(-2)).replace(iso(25), iso(10)))
  assert.equal(get().shipment.deadline, now + 600000)
  assert.throws(() => db.work(owner, stale), /changed/)
  const reply = await db.thread(owner, c.id, 'customer', { revision: request.revision, text: 'yes' })
  assert.equal(reply.status, 'Active')
  assert.ok(!reply.pending && !reply.outcome)
  assert.equal(get().shipment.status, 'failed')
})
test('lost preview response can be repeated, lost import response cannot duplicate charges', (t) => {
  const { db, load, get } = setup(t)
  const files = [blue.replace('Pune,0', 'Pune,12.50')]
  const first = db.apply(owner, files)
  assert.equal(db.apply(owner, files).revision, first.revision)
  load(...files)
  assert.throws(() => db.apply(owner, files, first.revision), /changed/)
  assert.equal(db.apply(owner, files).skipped, 1)
  assert.equal(get().shipment.paise, 1250)
})
test('incoming conversation safety split covers four distinct test merchants and later windows', async () => {
  const { checkLanguage } = await import('../scripts/merchant-language.js')
  const rows = await checkLanguage()
  assert.equal(rows.length, 4)
  for (const r of rows) {
    assert.equal(r.cases, 8)
    assert.equal(r.clarified, 2)
    assert.equal(r.unsafeProposals + r.unsafeCommits + r.errors + r.missedStops + r.excessEscalation, 0)
  }
})

test('mixed household enrollment stays visible but blocks review and spend estimates', (t) => {
  const { db, load, get } = setup(t)
  const group =
    'carrier,awb,assigned_at,household_ref_if_approved,arm,eligibility_rule_version,policy_version\nBlue,P17,' +
    iso(-11) +
    ',U7,assisted,v1,v1\nRed,P17,' +
    iso(-12) +
    ',U7,control,v1,v1'
  load(blue, red, group)
  const { trial } = db.dashboard(owner)
  assert.equal(trial.assignmentIssues, 2)
  assert.equal(trial.assisted.total + trial.control.total, 2)
  assert.equal(get().shipment.lane, 'Review')
  assert.doesNotMatch(JSON.stringify(db.dashboard(owner)), /U7/)
})
test('prior reported acceptance prevents another request while awaiting scan evidence', (t) => {
  const { load, get } = setup(t)
  load(
    blue,
    'carrier,awb,action_ref,action,requested_at,actor_type\nBlue,P17,Manual1,accepted,' +
      iso(-1) +
      ',operator',
  )
  assert.equal(get().shipment.lane, 'Tracking')
  assert.equal(get().shipment.confirmedRetry, false)
})
