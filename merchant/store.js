import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { migrate, nameOf, tables } from './intake.js'
import { operations } from './operations.js'
export { decisions } from './operations.js'
import { requireThat } from './ledger.js'
import { trainingInbox } from './inbox.js'
import { credentials } from './credentials.js'
import { sample } from './samples.js'

const derive = promisify(scrypt)
const digest = (x) => createHash('sha256').update(x).digest('hex')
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
    const { login, salt } = credentials(b, actor)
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
  function demo() {
    pruneDemos()
    const team = randomUUID(),
      id = randomUUID()
    const token = transaction(() => {
      run('INSERT INTO teams VALUES(?,?,1)', team, 'Demo workspace')
      run('INSERT INTO users VALUES(?,?,?,?,NULL,NULL,1)', id, team, 'demo-' + team, 'owner')
      return session(id)
    })
    ops.apply(user(token), sample(clock()), true)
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
  const ops = operations({
    rows: (table, team) => all('SELECT * FROM ' + table + ' WHERE team=? ORDER BY rowid', team),
    append: (table, team, data) => {
      const fields = Object.keys(data)
      run(
        'INSERT INTO ' +
          table +
          '(team,' +
          fields.join(',') +
          ') VALUES(?' +
          ',?'.repeat(fields.length) +
          ')',
        team,
        ...Object.values(data),
      )
    },
    transaction,
    clock,
    assignable: (a) =>
      a.demo
        ? ['Demo']
        : all(
            "SELECT login FROM users WHERE team=? AND active=1 AND role!='viewer' ORDER BY login",
            a.team,
          ).map((r) => r.login),
  })
  const training = trainingInbox(db, ops.details, clock)
  pruneDemos()
  return { ...ops, ...training, user, logout, account, demo, members, close: () => db.close() }
}
