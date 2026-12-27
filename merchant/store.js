import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { intake, lead, migrate, nameOf, reconcile, tables } from './intake.js'
import { project, selected, measure, cohort } from './projection.js'
import { metrics, requireThat, timestamp, cleanRef } from './ledger.js'
import { trainingInbox } from './inbox.js'
import { sample } from './samples.js'

const derive = promisify(scrypt)
const digest = (x) => createHash('sha256').update(x).digest('hex')
const identity = /^[a-zA-Z][a-zA-Z0-9_.-]{2,39}$/
export const decisions = ['Preventable', 'Unavoidable', 'Unknown', 'Escalated', 'Unreviewed']
export function openLedger(filename, clock = Date.now) {
  const db = new DatabaseSync(filename)
  if (db.prepare('PRAGMA user_version').get().user_version > 2) {
    db.close()
    throw Error('A newer release is required to read this ledger.')
  }
  db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS teams(id TEXT PRIMARY KEY, name TEXT, demo INTEGER);
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, team TEXT, login TEXT UNIQUE, role TEXT, salt TEXT, hash BLOB, active INTEGER);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT, expires INTEGER);
 CREATE TABLE IF NOT EXISTS scans(team TEXT, carrier TEXT, event TEXT, awb TEXT, body TEXT, PRIMARY KEY(team,carrier,event));
 CREATE INDEX IF NOT EXISTS scan_cases ON scans(team,carrier,awb);
 CREATE TABLE IF NOT EXISTS reviews(team TEXT, parcel TEXT, operator TEXT, choice TEXT, stamp INTEGER, version TEXT);
 CREATE INDEX IF NOT EXISTS review_cases ON reviews(team,parcel);
 CREATE TABLE IF NOT EXISTS imports(team TEXT, at INTEGER, operator TEXT, added INTEGER, skipped INTEGER, rejected INTEGER);`)
  migrate(db)
  const run = (q, ...args) => db.prepare(q).run(...args)
  const one = (q, ...args) => db.prepare(q).get(...args)
  const all = (q, ...args) => db.prepare(q).all(...args)
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const out = fn()
      db.exec('COMMIT')
      return out
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  function session(id) {
    const token = randomBytes(32).toString('hex')
    run('DELETE FROM sessions WHERE expires<=?', clock())
    run('INSERT INTO sessions VALUES(?,?,?)', digest(token), id, clock() + 8 * 3600000)
    return token
  }
  function user(token) {
    return one(
      `SELECT u.id,u.login,u.role,u.team,t.name,t.demo FROM sessions s JOIN users u ON s.user=u.id JOIN teams t ON t.id=u.team
     WHERE s.token=? AND s.expires>? AND u.active=1`,
      digest(token || ''),
      clock(),
    )
  }
  function logout(token) {
    run('DELETE FROM sessions WHERE token=?', digest(token || ''))
  }
  async function account(b, actor) {
    const login = typeof b.login === 'string' ? b.login.toLowerCase().trim() : ''
    requireThat(identity.test(login), 'Use a 3–40 character username beginning with a letter.')
    requireThat(
      typeof b.password === 'string' && b.password.length >= 12 && b.password.length <= 128,
      'Use a password of 12–128 characters.',
    )
    const salt = randomBytes(16).toString('hex')
    if (b.mode === 'login') {
      const u = one('SELECT * FROM users WHERE login=? AND active=1', login)
      const check = await derive(b.password, u?.salt || salt, 64)
      requireThat(
        u?.hash && timingSafeEqual(check, u.hash),
        'Sign-in failed. Check your credentials.',
        401,
      )
      return session(u.id)
    }
    const id = randomUUID(),
      team = actor?.team || randomUUID()
    if (actor)
      requireThat(
        !actor.demo && actor.role === 'owner' && ['supervisor', 'reviewer', 'viewer'].includes(b.role),
        'Owner access required.',
        403,
      )
    else
      requireThat(
        b.mode === 'register' &&
          typeof b.name === 'string' &&
          /^[\p{L}\d][\p{L}\d .&_-]{1,47}$/u.test(b.name),
        'Enter a workspace name of 2–48 characters.',
      )
    const hash = await derive(b.password, salt, 64)
    return transaction(() => {
      requireThat(!one('SELECT 1 FROM users WHERE login=?', login), 'Choose a different username.', 409)
      if (!actor) run('INSERT INTO teams VALUES(?,?,0)', team, b.name)
      run(
        'INSERT INTO users VALUES(?,?,?,?,?,?,1)',
        id,
        team,
        login,
        actor ? b.role : 'owner',
        salt,
        hash,
      )
      if (actor)
        run('INSERT INTO audit VALUES(?,?,?,?,?)', team, clock(), nameOf(actor), 'add ' + b.role, id)
      return actor ? null : session(id)
    })
  }
  function pruneDemos() {
    transaction(() => {
      run('DELETE FROM sessions WHERE expires<=?', clock())
      const orphans = all(
        'SELECT id FROM teams WHERE demo=1 AND NOT EXISTS (SELECT 1 FROM sessions s JOIN users u ON u.id=s.user WHERE u.team=teams.id)',
      )
      for (const row of orphans) {
        for (const table of ['reviews', 'scans', 'imports', 'users', 'threads', ...tables])
          run('DELETE FROM ' + table + ' WHERE team=?', row.id)
        run('DELETE FROM teams WHERE id=?', row.id)
      }
    })
  }
  const training = trainingInbox(db, details, clock)
  pruneDemos()
  function demo() {
    pruneDemos()
    const team = randomUUID(),
      id = randomUUID()
    const token = transaction(() => {
      run('INSERT INTO teams VALUES(?,?,1)', team, 'Demo workspace')
      run('INSERT INTO users VALUES(?,?,?,?,NULL,NULL,1)', id, team, 'demo-' + team, 'owner')
      return session(id)
    })
    apply(user(token), sample(clock()), true)
    return token
  }
  function members(actor, remove) {
    requireThat(actor.role === 'owner' && !actor.demo, 'Owner access required.', 403)
    if (remove) {
      requireThat(remove !== actor.id, 'You cannot remove yourself.')
      transaction(() => {
        requireThat(
          typeof remove === 'string' &&
            run(
              'UPDATE users SET active=0 WHERE team=? AND id=? AND role!=? AND active=1',
              actor.team,
              remove,
              'owner',
            ).changes === 1,
          'Member not found.',
          404,
        )
        run('DELETE FROM sessions WHERE user=?', remove)
        run('INSERT INTO audit VALUES(?,?,?,?,?)', actor.team, clock(), nameOf(actor), 'revoke', remove)
      })
    }
    return all('SELECT id,login,role FROM users WHERE team=? AND active=1', actor.team)
  }
  const { history, apply, profiles, saveProfile } = intake({ all, one, run, transaction, clock })
  function entries(a, now = clock()) {
    const records = history(a.team)
    const answers = all('SELECT * FROM decisions_v2 WHERE team=?', a.team)
    const { valid, issues } = reconcile(records, new Map(answers.map((d) => [d.issue, d])))
    const work = all('SELECT body FROM journal WHERE team=? ORDER BY rowid', a.team).map((r) =>
      JSON.parse(r.body),
    )
    const reviews = all(
      'SELECT parcel,operator,choice,stamp FROM reviews WHERE team=? ORDER BY rowid',
      a.team,
    )
    const policies = new Map(
      all('SELECT carrier,body FROM policies WHERE team=? ORDER BY version', a.team).map((r) => [
        r.carrier,
        JSON.parse(r.body),
      ]),
    )
    return project({ records, valid, issues, work, reviews, policies, now })
  }
  const lanes = ['Ready', 'Review', 'Hold', 'Tracking', 'Expired', 'Closed']
  function snapshot(a, now = clock()) {
    return entries(a, now)
      .map((e) => e.case)
      .sort(
        (a, b) =>
          lanes.indexOf(a.lane) - lanes.indexOf(b.lane) ||
          (a.lane === 'Ready' ? a.deadline - b.deadline : b.at - a.at) ||
          a.parcel.localeCompare(b.parcel),
      )
  }
  const assignable = (a) =>
    a.demo
      ? ['Demo']
      : all(
          "SELECT login FROM users WHERE team=? AND active=1 AND role!='viewer' ORDER BY login",
          a.team,
        ).map((r) => r.login)
  function configure(a, b) {
    requireThat(lead(a), 'Supervisor access required.', 403)
    const minutes = Number(b.minutes),
      due = Number(b.due)
    requireThat(
      Number.isInteger(minutes) &&
        minutes >= 5 &&
        minutes <= 1440 &&
        Number.isInteger(due) &&
        due >= 1 &&
        due <= 180,
      'Use 5–1,440 minutes for freshness and 1–180 for review.',
    )
    requireThat(
      typeof b.carrier === 'string' && snapshot(a).some((c) => c.carrier === b.carrier),
      'Unknown courier.',
    )
    const version =
      2 + one('SELECT count(*) n FROM policies WHERE team=? AND carrier=?', a.team, b.carrier).n
    const rule = { version, minutes, due, source: nameOf(a), at: clock() }
    run('INSERT INTO policies VALUES(?,?,?,?)', a.team, b.carrier, version, JSON.stringify(rule))
    return rule
  }
  function dashboard(a, q = {}) {
    const now = clock(),
      cases = snapshot(a, now),
      rows = selected(cases, a, q, now)
    const trial = cohort(cases, now, q.campaign)
    const pages = Math.max(1, Math.ceil(rows.length / 25))
    const page = Math.min(pages, Math.max(1, parseInt(q.page) || 1))
    const groups = (keys, field) =>
      Object.fromEntries(keys.map((k) => [k, metrics(cases.filter((c) => c[field] === k))]))
    return {
      cases: rows.slice(25 * (page - 1), 25 * page),
      now,
      total: rows.length,
      page,
      pages,
      summary: metrics(cases),
      carriers: groups([...new Set(cases.map((c) => c.carrier))], 'carrier'),
      trial,
      shift: measure(cases, a, now, trial),
      rules: Object.fromEntries(cases.map((c) => [c.carrier, c.policy])),
      imports: all(
        'SELECT at,operator,added,skipped,rejected FROM imports WHERE team=? ORDER BY rowid DESC LIMIT 20',
        a.team,
      ),
    }
  }
  function details(a, parcel, review) {
    requireThat(typeof parcel === 'string', 'Missing shipment reference.')
    const row = entries(a).find((r) => r.case.parcel === parcel)
    requireThat(row, 'Shipment not found.', 404)
    const { case: s, ...data } = row
    if (review) {
      requireThat(a.role !== 'viewer', 'Reviewer access required.', 403)
      requireThat(decisions.includes(review.choice), 'Select a review label.')
      requireThat(
        s.version === review.version,
        'The case changed. Reopen the shipment before reviewing.',
        409,
      )
      requireThat(
        lead(a) || !s.assignee || s.assignee === nameOf(a),
        'Only the assignee or supervisor can label this case.',
        403,
      )
      run(
        'INSERT INTO reviews VALUES(?,?,?,?,?,?)',
        a.team,
        parcel,
        nameOf(a),
        review.choice,
        clock(),
        s.version,
      )
      return details(a, parcel)
    }
    return { shipment: s, ...data, staff: a.role === 'viewer' ? [] : assignable(a), operator: nameOf(a) }
  }
  function work(a, b) {
    requireThat(a.role !== 'viewer', 'Reviewer access required.', 403)
    return transaction(() => {
      const { shipment: c, staff, conflicts } = details(a, b.parcel)
      const now = clock(),
        operator = nameOf(a),
        type = b.type
      requireThat(
        b.version === c.version,
        'Case changed. Current assignee is ' +
          (c.assignee || 'unassigned') +
          '. Reopen for fresh evidence.',
        409,
      )
      requireThat(
        [
          'claim',
          'release',
          'handoff',
          'reassign',
          'portal',
          'accept',
          'edit',
          'dismiss',
          'resolve',
        ].includes(type),
        'Choose a supported action.',
      )
      requireThat(
        [
          'Shift review',
          'Dispatch verified',
          'Carrier contacted',
          'Buyer preference',
          'Duplicate',
          'Incorrect match',
          'Pending evidence',
          'Escalation',
          'End of shift',
          'Safety hold',
          'Shift coverage',
        ].includes(b.reason),
        'Select a reason.',
      )
      const entry = {
        id: randomUUID(),
        type,
        operator,
        at: now,
        logged: now,
        from: c.assignee,
        assignee: c.assignee,
        parcel: c.parcel,
        reason: b.reason,
        version: c.version,
        policy: c.policy.version,
        attempt: c.attempt,
        cutoff: c.deadline,
        consent: c.consent,
        lane: c.lane,
        source: c.sourceId,
      }
      if (type === 'resolve') {
        requireThat(lead(a), 'Supervisor access required.', 403)
        const conflict = conflicts.find((g) => g.issue === b.issue)
        requireThat(
          conflict?.variants.some((e) => e.hash === b.chosen),
          'Select evidence to retain.',
        )
        run(
          'INSERT INTO decisions_v2 VALUES(?,?,?,?,?,?)',
          a.team,
          b.issue,
          b.chosen,
          now,
          operator,
          b.reason,
        )
        entry.issue = b.issue
        entry.chosen = b.chosen
        entry.evidence = conflict.variants.map((e) => ({
          key: e.hash,
          awb: e.awb,
          id: e.id,
          zone: e.zone,
          status: e.status,
          at: e.at,
          batch: e.meta.batch,
        }))
      } else {
        requireThat(c.lane !== 'Closed', 'This parcel has a final scan.', 409)
        if (type === 'claim') {
          requireThat(!c.assignee, 'Already claimed by ' + c.assignee, 409)
          entry.assignee = operator
        } else if (type === 'reassign') {
          requireThat(lead(a), 'Supervisor access required.', 403)
          requireThat(staff.includes(b.to), 'Choose an active team member.')
          entry.assignee = b.to
        } else {
          requireThat(c.assignee === operator, 'Claim this case first.', 403)
          if (type === 'release') entry.assignee = ''
          if (type === 'handoff') {
            requireThat(staff.includes(b.to) && b.to !== operator, 'Choose another active operator.')
            entry.assignee = b.to
          }
        }
        if (['accept', 'edit', 'dismiss'].includes(type)) {
          requireThat(
            type !== 'accept' || c.lane === 'Ready',
            'Eligibility changed. Verify the shipment again.',
            409,
          )
          entry.recommendation = c.proposal
          if (type === 'edit') {
            requireThat(
              [
                'Verify manifest',
                'Check buyer preference',
                'Escalate to supervisor',
                'Hold outreach',
              ].includes(b.replacement),
              'Select a revised recommendation.',
            )
            entry.replacement = b.replacement
          }
        }
        if (type === 'portal') {
          requireThat(
            [
              'requested',
              'buyer_request',
              'verify',
              'contact',
              'dispute',
              'opt_out',
              'complaint',
            ].includes(b.action),
            'Select a portal activity.',
          )
          requireThat(
            typeof b.evidence === 'string' && cleanRef.test(b.evidence) && !/^\d{10}$/.test(b.evidence),
            'Enter an opaque evidence reference.',
          )
          requireThat(
            !one(
              "SELECT 1 FROM journal WHERE team=? AND parcel=? AND json_extract(body,'$.evidence_ref')=?",
              a.team,
              b.parcel,
              b.evidence,
            ),
            'This evidence has already been recorded.',
            409,
          )
          if (['contact', 'requested'].includes(b.action))
            requireThat(
              c.lane === 'Ready' && !c.suppressed,
              'This case is held. Check the latest carrier evidence.',
              409,
            )
          entry.at = timestamp(b.occurred_at)
          requireThat(
            entry.at >= c.firstFailure && entry.at <= now,
            'Use an activity time between the failed scan and now.',
          )
          entry.action = b.action
          entry.evidence_ref = b.evidence
          if (b.cost != null && b.cost !== '') {
            requireThat(/^\d{1,6}(\.\d{1,2})?$/.test(b.cost), 'Use a nonnegative amount in rupees.')
            entry.paise = Math.round(Number(b.cost) * 100)
          }
          if (b.seconds != null && b.seconds !== '') {
            requireThat(/^\d{1,6}$/.test(b.seconds), 'Use whole staff seconds.')
            entry.seconds = Number(b.seconds)
          }
        }
      }
      entry.follow = timestamp(b.follow)
      requireThat(entry.follow > now, 'Set a future follow-up time.')
      run('INSERT INTO journal VALUES(?,?,?,?)', a.team, c.parcel, entry.id, JSON.stringify(entry))
      return { ok: true }
    })
  }
  return {
    ...training,
    user,
    logout,
    account,
    demo,
    members,
    apply,
    dashboard,
    details,
    snapshot,
    profiles,
    saveProfile,
    configure,
    work,
    exportRows: (a, q) => selected(snapshot(a), a, q, clock()),
    close: () => db.close(),
  }
}
