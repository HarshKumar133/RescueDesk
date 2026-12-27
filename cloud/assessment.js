// The original assessment operates in its own tables. Its credentials never enter a merchant workspace.
import {
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from 'node:crypto'
import { start, receive, flush, tick, finished, preserveUncertain } from '../src/agent.js'
import { languages } from '../src/copy.js'
import { operatorTurn } from '../src/operator.js'
import { rowFor, reasons, seed, simulated } from '../src/demo.js'
import { TMS, Failure } from '../src/tms.js'
import { first, transaction, dueAt } from './database.js'
import { requireThat } from '../merchant/ledger.js'

const ensure = (ok, status = 400) => {
  if (!ok) throw new Failure(status)
}
const hash = (s) => createHash('sha256').update(s).digest('hex')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const messages = (c, from = 0) =>
  c.events
    .slice(from)
    .filter((e) => e.role === 'agent')
    .map(({ text }) => ({ text }))
const clean = ({ job, reconciliation, contact, ...c }) => ({
  ...c,
  blocked: !!job,
  requiresReconciliation: !!reconciliation,
})
const delay = (env) => Math.max(1, Number(env.REMINDER_MINUTES) || 30) * 60000
const sandbox = (env) => (env.TMS_API_KEY && env.OPS_TOKEN ? hash(env.TMS_API_KEY) : null)
function secret(env) {
  requireThat(
    /^[a-f0-9]{64}$/i.test(env.RESCUEDESK_VAULT_KEY || ''),
    'Configure the assessment vault key.',
    503,
  )
  return Buffer.from(env.RESCUEDESK_VAULT_KEY, 'hex')
}
async function remember(pool, key, env) {
  const scope = hash(key),
    iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', secret(env), iv)
  cipher.setAAD(Buffer.from(scope))
  const data = Buffer.concat([iv, cipher.update(key), cipher.final(), cipher.getAuthTag()])
  await pool.query('INSERT INTO rescuedesk.eval_keys VALUES($1,$2) ON CONFLICT DO NOTHING', [
    scope,
    data,
  ])
  return scope
}
// Coordinate the rolling quota across serverless workers, including read and write retries.
function quota(pool, scope) {
  return {
    async take() {
      while (true) {
        const pause = await transaction(pool, async (client) => {
          await client.query('INSERT INTO rescuedesk.quota(scope) VALUES($1) ON CONFLICT DO NOTHING', [
            scope,
          ])
          const row = await first(client, 'SELECT * FROM rescuedesk.quota WHERE scope=$1 FOR UPDATE', [
            scope,
          ])
          const now = Date.now(),
            slots = row.slots.map(Number).filter((n) => n > now - 60500)
          const ms = Math.max(Number(row.blocked_until), slots.length >= 30 ? slots[0] + 60500 : 0) - now
          if (ms > 0) return ms
          await client.query('UPDATE rescuedesk.quota SET slots=$2 WHERE scope=$1', [
            scope,
            [...slots, now],
          ])
          return 0
        })
        if (!pause) return
        await wait(pause)
      }
    },
    defer: (until) =>
      pool.query('UPDATE rescuedesk.quota SET blocked_until=greatest(blocked_until,$2) WHERE scope=$1', [
        scope,
        until,
      ]),
  }
}
async function transport(pool, scope, env, fetcher) {
  if (scope.startsWith('demo-')) return simulated
  const { sealed } = await first(pool, 'SELECT sealed FROM rescuedesk.eval_keys WHERE scope=$1', [scope])
  const decipher = createDecipheriv('aes-256-gcm', secret(env), sealed.subarray(0, 12))
  decipher.setAAD(Buffer.from(scope))
  decipher.setAuthTag(sealed.subarray(-16))
  const key = Buffer.concat([decipher.update(sealed.subarray(12, -16)), decipher.final()]).toString()
  return new TMS(key, fetcher, quota(pool, scope))
}
const suppressed = async (pool, c) =>
  !!c.contact && !!(await first(pool, 'SELECT 1 FROM rescuedesk.optouts WHERE contact=$1', [c.contact]))
async function insert(client, scope, c, env) {
  await client.query(
    `INSERT INTO rescuedesk.eval_cases(id,scope,awb,body,due,contact)
 VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(scope,awb) DO NOTHING`,
    [c.id, scope, c.awb, c, dueAt(c, delay(env)), c.contact || null],
  )
}
async function ingest(pool, scope, event, env) {
  const c = start(event)
  if (event.customer.phone)
    c.contact = createHmac('sha256', secret(env))
      .update(scope + ':' + String(event.customer.phone).replace(/\D/g, '').slice(-10))
      .digest('hex')
  if (await suppressed(pool, c)) return null
  await insert(pool, scope, c, env)
  return (
    await first(pool, 'SELECT body FROM rescuedesk.eval_cases WHERE scope=$1 AND awb=$2', [scope, c.awb])
  ).body
}
function writer(pool, row, env) {
  const save = async (c) => {
    const next = await transaction(pool, async (db) => {
      if (c.contact && c.status === 'Opted out') {
        await db.query('INSERT INTO rescuedesk.optouts VALUES($1) ON CONFLICT DO NOTHING', [c.contact])
        const others = await db.query(
          'SELECT id,body FROM rescuedesk.eval_cases WHERE contact=$1 AND id<>$2 FOR UPDATE',
          [c.contact, c.id],
        )
        for (const { id, body } of others.rows) {
          if (body.closed || body.status === 'Opted out') continue
          body.status = 'Opted out'
          delete body.pending
          preserveUncertain(body, Date.now())
          body.events.push({ at: Date.now(), role: 'system', text: 'Contact opted out' })
          await db.query(
            'UPDATE rescuedesk.eval_cases SET body=$2,due=null,revision=revision+1 WHERE id=$1',
            [id, body],
          )
        }
      } else ensure(!(await suppressed(db, c)), 409)
      // Save the original job identity before doing any network I/O. Lease it long enough
      // that ordinary cron ticks cannot race an in-flight submission.
      const due =
        c.job?.retryAt && c.status === 'Writing'
          ? Math.max(Date.now() + 240000, c.job.retryAt)
          : dueAt(c, delay(env))
      const updated = await first(
        db,
        `UPDATE rescuedesk.eval_cases SET body=$2,due=$3,revision=revision+1
    WHERE id=$1 AND revision=$4 RETURNING revision`,
        [c.id, c, due, row.revision],
      )
      ensure(updated, 409)
      return updated.revision
    })
    row.revision = next
  }
  save.suppressed = (c) => suppressed(pool, c)
  return save
}
async function turn(pool, row, mode, text, env, fetcher) {
  const c = row.body
  if (await suppressed(pool, c)) {
    if (mode === 'eval') return { messages: [] }
    ensure(false, 409)
  }
  const before = c.events.length,
    save = writer(pool, row, env)
  if (['ops', 'customer', 'eval'].includes(mode))
    ensure(typeof text === 'string' && text.trim() && text.length <= 1200)
  if (['takeover', 'release', 'ops'].includes(mode))
    operatorTurn(c, mode, mode === 'ops' ? text.trim() : '', ensure)
  else await receive(c, text.trim(), await transport(pool, row.scope, env, fetcher), save)
  await save(c)
  return mode === 'eval' ? { messages: messages(c, before) } : clean(c)
}
export async function assessment(pool, { path, b, post, headers }, env, fetcher) {
  if (path.startsWith('/api/eval/')) {
    ensure(env.ENABLE_EVAL === 'true' && post, 404)
    if (path === '/api/eval/conversations') {
      ensure(typeof b.tms_api_key === 'string' && /^[\x21-\x7e]{4,512}$/.test(b.tms_api_key))
      ensure(typeof b.awb === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(b.awb))
      const scope = await remember(pool, b.tms_api_key, env)
      let c = (
        await first(pool, 'SELECT body FROM rescuedesk.eval_cases WHERE scope=$1 AND awb=$2', [
          scope,
          b.awb,
        ])
      )?.body
      if (!c) {
        const client = await transport(pool, scope, env, fetcher)
        const event = await client.event(b.awb)
        ensure(!(await client.shipment(b.awb)).opted_out, 409)
        c = await ingest(pool, scope, event, env)
        ensure(c, 409)
      }
      return { data: { conversation_id: c.id, messages: finished(c) ? [] : messages(c).slice(0, 1) } }
    }
    const match = path.match(/^\/api\/eval\/conversations\/([a-f0-9-]{36})\/messages$/)
    ensure(match, 404)
    const row = await first(
      pool,
      "SELECT * FROM rescuedesk.eval_cases WHERE id=$1 AND scope NOT LIKE 'demo-%'",
      [match[1]],
    )
    ensure(row, 404)
    return { data: await turn(pool, row, 'eval', b.text, env, fetcher) }
  }
  const route = path.slice('/api/assessment/'.length)
  const chat = route.match(/^chat\/([a-f0-9-]{36})$/)
  if (chat) {
    const row = await first(pool, 'SELECT * FROM rescuedesk.eval_cases WHERE id=$1', [chat[1]])
    ensure(row, 404)
    const c = post ? await turn(pool, row, 'customer', b.text, env, fetcher) : row.body
    return {
      data: {
        brand: c.brand,
        awb: c.awb,
        status: c.status,
        wrongRecipient: !!c.wrongRecipient,
        events: c.events.filter((e) => e.role !== 'system'),
      },
    }
  }
  const auth = headers.authorization,
    configured = sandbox(env)
  if (auth) ensure(configured && auth === 'Bearer ' + env.OPS_TOKEN, 401)
  const cookie = headers.cookie?.match(/(?:^|;\s*)desk=([a-f0-9-]{36})(?:;|$)/)?.[1]
  const session = cookie || randomUUID()
  const scope = auth ? configured : 'demo-' + session
  const result = (data) => ({ data, desk: !auth && !cookie ? session : undefined })
  if (!post && route === 'inbox') {
    if (
      !auth &&
      !(await first(pool, 'SELECT 1 FROM rescuedesk.eval_cases WHERE scope=$1 LIMIT 1', [scope]))
    ) {
      const examples = await seed()
      await transaction(pool, async (db) => {
        for (const c of examples) await insert(db, scope, c, env)
      })
    }
    const rows = await pool.query('SELECT body FROM rescuedesk.eval_cases WHERE scope=$1', [scope])
    const list = rows.rows
      .map(({ body: c }) => {
        const { id, awb, name, brand, reason, status, lang, created, outcome, closed, replied, events } =
          c
        return {
          id,
          awb,
          name,
          brand,
          reason,
          status,
          lang,
          created,
          outcome,
          closed,
          replied,
          updated: events.at(-1).at,
          sent: events.filter((e) => ['agent', 'ops'].includes(e.role)).length,
        }
      })
      .sort((a, b) => b.updated - a.updated)
    return result({
      list,
      live: !!auth,
      configured: !!configured,
      sync: 'Scheduled sync',
      price: Number(env.MESSAGE_COST_INR || 0.35),
    })
  }
  if (post && route === 'new') {
    ensure(!auth, 403)
    ensure(reasons.includes(b.reason) && languages.includes(b.lang))
    const { n } = await first(pool, 'SELECT count(*)::int n FROM rescuedesk.eval_cases WHERE scope=$1', [
      scope,
    ])
    ensure(n < 500, 429)
    return result(clean(await ingest(pool, scope, rowFor(n, b.reason, b.lang, Date.now()), env)))
  }
  const match = route.match(/^cases\/([a-f0-9-]{36})(?:\/(takeover|release|ops|customer))?$/)
  ensure(match && post === !!match[2], 404)
  const row = await first(pool, 'SELECT * FROM rescuedesk.eval_cases WHERE id=$1 AND scope=$2', [
    match[1],
    scope,
  ])
  ensure(row, 404)
  return result(post ? await turn(pool, row, match[2], b.text, env, fetcher) : clean(row.body))
}
export async function scheduled(pool, env, fetcher) {
  await pool.query(
    "DELETE FROM rescuedesk.eval_cases WHERE scope LIKE 'demo-%' AND (body->>'created')::bigint<$1",
    [Date.now() - 86400000],
  )
  const settings = sandbox(env)
  const tasks = await pool.query(
    'SELECT * FROM rescuedesk.eval_cases WHERE due<=$1 ORDER BY due LIMIT 50',
    [Date.now()],
  )
  for (const row of tasks.rows) {
    const c = row.body,
      save = writer(pool, row, env)
    try {
      if (c.job) {
        if (row.scope !== settings && env.ENABLE_EVAL !== 'true') continue
        const lease = await first(
          pool,
          'UPDATE rescuedesk.eval_cases SET due=$2,revision=revision+1 WHERE id=$1 AND revision=$3 AND due<=$4 RETURNING revision',
          [row.id, Date.now() + 240000, row.revision, Date.now()],
        )
        if (!lease) continue
        row.revision = lease.revision
        await flush(c, await transport(pool, row.scope, env, fetcher), save)
        break
      }
      if (tick(c, Date.now(), delay(env))) await save(c)
    } catch (e) {
      if (e.status !== 409) throw e
    }
  }
  if (settings) {
    const scope = await remember(pool, env.TMS_API_KEY, env)
    const client = await transport(pool, scope, env, fetcher)
    const cursor = await first(pool, 'SELECT page FROM rescuedesk.sync WHERE scope=$1', [scope])
    const page = cursor?.page || 1
    const batch = await client.request('/ndr?status=open&per_page=50&page=' + page)
    for (const event of batch.data) await ingest(pool, scope, event, env)
    await pool.query(
      'INSERT INTO rescuedesk.sync VALUES($1,$2,now()) ON CONFLICT(scope) DO UPDATE SET page=excluded.page,checked_at=now()',
      [scope, batch.next_page || 1],
    )
  }
  return tasks.rowCount
}
