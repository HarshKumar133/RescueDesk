import { randomUUID, randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { credentials } from '../merchant/credentials.js'
import { sample } from '../merchant/samples.js'
import { dispatch } from '../merchant/endpoints.js'
import { requireThat } from '../merchant/ledger.js'
import { workspace } from './workspace.js'
import { first, transaction } from './database.js'

const derive = promisify(scrypt)
const digest = (s) => createHash('sha256').update(s).digest('hex')
const json = (data) => ({ data })
export async function limit(pool, subject, allowed) {
  const row = await first(
    pool,
    `INSERT INTO rescuedesk.limits AS l VALUES($1,1,now()+interval '60 seconds')
 ON CONFLICT (bucket) DO UPDATE SET hits=CASE WHEN l.expires_at<=now() THEN 1 ELSE l.hits+1 END,
 expires_at=CASE WHEN l.expires_at<=now() THEN excluded.expires_at ELSE l.expires_at END RETURNING hits`,
    [digest(subject)],
  )
  requireThat(row.hits <= allowed, 'Too many attempts. Wait a minute.', 429)
}
async function issue(client, id, previous) {
  const token = randomBytes(32).toString('hex')
  await client.query('DELETE FROM rescuedesk.sessions WHERE token_hash=$1', [previous])
  await client.query('INSERT INTO rescuedesk.sessions(token_hash,member) VALUES ($1,$2)', [
    digest(token),
    id,
  ])
  return { data: { ok: true }, cookie: token }
}
async function getActor(client, hash, lock) {
  const sql = `SELECT m.id,m.team,m.login,m.role,t.name,t.demo
 FROM rescuedesk.sessions s JOIN rescuedesk.members m ON m.id=s.member JOIN rescuedesk.teams t ON t.id=m.team
 WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND m.revoked_at IS NULL`
  if (lock) {
    const actor = await first(client, sql, [hash])
    if (!actor) return
    await client.query('SELECT id FROM rescuedesk.teams WHERE id=$1 FOR UPDATE', [actor.team])
  }
  return first(client, sql, [hash])
}
async function createMember(client, body, actor) {
  const { login, salt } = credentials(body, actor)
  const team = actor?.team || randomUUID()
  const id = randomUUID()
  const hash = await derive(body.password, salt, 64)
  if (!actor)
    await client.query('INSERT INTO rescuedesk.teams(id,name) VALUES ($1,$2)', [team, body.name])
  const added = await first(
    client,
    `INSERT INTO rescuedesk.members(id,team,login,role,salt,password_hash)
 VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(login) DO NOTHING RETURNING id`,
    [id, team, login, actor ? body.role : 'owner', salt, hash],
  )
  requireThat(added, 'Choose a different username.', 409)
  return id
}
async function authenticate(client, b, hash, demo) {
  if (demo) {
    const team = randomUUID(),
      id = randomUUID()
    await client.query("INSERT INTO rescuedesk.teams(id,name,demo) VALUES ($1,'Demo workspace',true)", [
      team,
    ])
    await client.query("INSERT INTO rescuedesk.members(id,team,login,role) VALUES ($1,$2,$3,'owner')", [
      id,
      team,
      'demo-' + team,
    ])
    const actor = { team, id, role: 'owner', demo: true }
    const db = await workspace(client, actor, Date.now, { threads: false, ledger: false })
    db.apply(actor, sample(), true)
    await db.inbox(actor)
    await db.persist()
    return issue(client, id, hash)
  }
  if (b.mode === 'login') {
    const { login, salt } = credentials(b)
    const u = await first(
      client,
      'SELECT * FROM rescuedesk.members WHERE login=$1 AND revoked_at IS NULL',
      [login],
    )
    const check = await derive(b.password, u?.salt || salt, 64)
    requireThat(
      u?.password_hash && timingSafeEqual(check, u.password_hash),
      'Sign-in failed. Check your credentials.',
      401,
    )
    return issue(client, u.id, hash)
  }
  return issue(client, await createMember(client, b), hash)
}
async function team(client, a, post, b) {
  requireThat(!a.demo && a.role === 'owner', 'Owner access required.', 403)
  if (post) {
    let id
    if (b.mode === 'add') id = await createMember(client, b, a)
    else {
      requireThat(
        b.mode === 'remove' && typeof b.id === 'string' && b.id !== a.id,
        'Select a team member.',
      )
      const row = await first(
        client,
        "UPDATE rescuedesk.members SET revoked_at=now() WHERE team=$1 AND id::text=$2 AND role<>'owner' AND revoked_at IS NULL RETURNING id",
        [a.team, b.id],
      )
      requireThat(row, 'Member not found.', 404)
      id = row.id
      await client.query('DELETE FROM rescuedesk.sessions WHERE member=$1', [id])
    }
    await client.query("INSERT INTO rescuedesk.events(team,kind,payload) VALUES($1,'audit',$2)", [
      a.team,
      { stamp: Date.now(), actor: a.login, action: b.mode, ref: id },
    ])
  }
  return json(
    (
      await client.query(
        'SELECT id,login,role FROM rescuedesk.members WHERE team=$1 AND revoked_at IS NULL ORDER BY login',
        [a.team],
      )
    ).rows,
  )
}
export async function merchant(pool, { path, post, headers, query, b, ip }) {
  const token = headers.cookie?.match(/(?:^|;\s*)pilot=([a-f0-9]{64})(?:;|$)/)?.[1]
  const hash = digest(token || '')
  if (post && ['/api/account', '/api/demo'].includes(path)) {
    await limit(pool, 'accounts/' + ip, 15)
    return transaction(pool, (c) => authenticate(c, b, hash, path === '/api/demo'))
  }
  if (post && path === '/api/logout') {
    await pool.query('DELETE FROM rescuedesk.sessions WHERE token_hash=$1', [hash])
    return { data: { ok: true }, cookie: '' }
  }
  if (!post && path === '/api/session') {
    const a = await getActor(pool, hash, false)
    return json({ user: a ? { ...a, login: a.demo ? 'Demo' : a.login } : null })
  }
  return transaction(pool, async (client) => {
    if (!post) await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
    const actor = await getActor(client, hash, post)
    requireThat(actor, 'Please sign in again.', 401)
    requireThat(
      !headers['x-workspace'] || headers['x-workspace'] === actor.team,
      'Workspace changed. Reload this tab.',
      401,
    )
    if (path === '/api/team') return team(client, actor, post, b)
    const chat = path.startsWith('/api/cases/')
    const db = await workspace(client, actor, Date.now, {
      threads: chat || path === '/api/inbox' || path === '/api/new',
      ledger: path !== '/api/inbox',
    })
    const result = await dispatch(db, actor, path, query, post, b, json, (name, data) => ({
      csv: name,
      data,
    }))
    if (post) await db.persist()
    return result
  })
}
export async function maintenance(pool) {
  await pool.query('DELETE FROM rescuedesk.limits WHERE expires_at<now()')
  await pool.query('DELETE FROM rescuedesk.sessions WHERE expires_at<now()')
  await pool.query(`DELETE FROM rescuedesk.teams t WHERE demo AND created_at<now()-interval '8 hours'
 AND NOT EXISTS (SELECT 1 FROM rescuedesk.members m JOIN rescuedesk.sessions s ON s.member=m.id WHERE m.team=t.id)`)
  const teams = (
    await pool.query(
      'SELECT team FROM rescuedesk.threads WHERE due<=$1 GROUP BY team ORDER BY min(due) LIMIT 20',
      [Date.now()],
    )
  ).rows
  for (const { team } of teams)
    await transaction(pool, async (client) => {
      const locked = await first(
        client,
        'SELECT id FROM rescuedesk.teams WHERE id=$1 FOR UPDATE SKIP LOCKED',
        [team],
      )
      if (!locked) return
      const db = await workspace(client, { team, role: 'viewer' })
      db.advance()
      await db.persist()
    })
  return teams.length
}
