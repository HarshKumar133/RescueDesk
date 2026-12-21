import http from 'node:http'
import { readFileSync } from 'node:fs'
import { store } from './src/store.js'
import { start, receive, stamp, tick, finished, flush } from './src/agent.js'
import { seed, rowFor, reasons } from './src/demo.js'
import { languages } from './src/copy.js'
import { forbidden } from './src/nlu.js'
import { Failure } from './src/tms.js'

process.umask(0o077)
const env = process.env
const db = store(env.DATA_DIR || 'data')
const delay = Number(env.REMINDER_MINUTES || 30) * 60000
const sandbox = env.TMS_API_KEY && env.OPS_TOKEN ? db.tenant(env.TMS_API_KEY) : null
const locks = new Map()
async function serial(id, fn) {
  const task = (locks.get(id) || Promise.resolve()).catch(() => {}).then(fn)
  locks.set(id, task)
  try {
    return await task
  } finally {
    if (locks.get(id) === task) locks.delete(id)
  }
}
const ensure = (ok, status = 400) => {
  if (!ok) throw new Failure(status)
}
const save = (scope) => (c) => db.save(scope, c, delay)
const messages = (c, index = 0) =>
  c.events
    .slice(index)
    .filter((e) => e.role === 'agent')
    .map(({ text }) => ({ text }))
const publicCase = ({ job, contact, ...c }) => ({ ...c, blocked: !!job })
function ingest(scope, row) {
  const existing = db.find(scope, row.awb)
  if (existing && (existing.ndr === row.ndr_id || existing.status === 'Opted out')) return existing
  const contact = db.contact(scope, row.customer.phone)
  if (contact && db.suppressed(contact)) return null
  const c = start(row)
  c.contact = contact
  save(scope)(c)
  return c
}
let polling = false,
  sync = 'Starting'
async function poll() {
  if (!sandbox || polling) return
  polling = true
  try {
    for await (const rows of db.client(sandbox).pages()) {
      for (const row of rows) ingest(sandbox, row)
    }
    sync = 'Synced'
  } catch {
    sync = 'Retry pending'
  } finally {
    polling = false
  }
}
if (sandbox) {
  poll()
  setInterval(poll, Math.max(120, +env.POLL_SECONDS || 300) * 1000)
}
const working = new Set()
setInterval(() => {
  for (const { id } of db.due(Date.now())) {
    if (working.has(id)) continue
    working.add(id)
    serial(id, async () => {
      const { scope, c } = db.get(id)
      const now = Date.now()
      if (c.job?.retryAt && c.job.retryAt <= now) await flush(c, db.client(scope), save(scope), now)
      else if (tick(c, now, delay)) save(scope)(c)
    })
      .catch(() => console.warn('Background job failed'))
      .finally(() => working.delete(id))
  }
}, 5000)
async function body(req) {
  ensure(req.headers['content-type']?.startsWith('application/json'), 415)
  let size = 0,
    parts = []
  for await (const part of req) {
    size += part.length
    ensure(size < 12000, 413)
    parts.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString()) || {}
  } catch {
    throw new Failure(400)
  }
}
const textOf = (b) => {
  ensure(typeof b.text === 'string' && b.text.trim() && b.text.length <= 1200)
  return b.text.trim()
}
async function turn(id, b, mode, scope) {
  return serial(id, async () => {
    const entry = db.get(id)
    ensure(entry && (!scope || scope === entry.scope), 404)
    const { c } = entry
    if (c.contact && db.suppressed(c.contact) && c.status !== 'Opted out') {
      if (mode === 'eval') return { messages: [] }
      throw new Failure(409)
    }
    if (mode === 'eval') ensure(!entry.scope.startsWith('demo-'), 404)
    const before = c.events.length
    if (mode === 'takeover' || mode === 'release') {
      ensure(!finished(c) && !c.job, 409)
      ensure(mode === 'takeover' || c.status === 'Human', 409)
      // Never re-use a proposal after a human may have changed the details.
      delete c.pending
      delete c.slot
      delete c.addr
      c.status = mode === 'takeover' ? 'Human' : 'Active'
      stamp(c, mode === 'takeover' ? 'Ops took over' : 'AI resumed')
    } else if (mode === 'ops') {
      ensure(c.status === 'Human' && !c.job, 409)
      const text = textOf(b)
      ensure(
        !forbidden(text) &&
          !/(?:reimburs|rebate|waiv|money back|promo|coupon|no charge|zero cost|मुफ्त|விலை குறை)/i.test(
            text,
          ),
        422,
      )
      stamp(c, text, Date.now(), 'ops')
    } else {
      await receive(c, textOf(b), db.client(entry.scope), save(entry.scope))
    }
    save(entry.scope)(c)
    return mode === 'eval' ? { messages: messages(c, before) } : publicCase(c)
  })
}
function workspace(req, res) {
  const auth = req.headers.authorization
  if (auth) {
    ensure(sandbox && auth === 'Bearer ' + env.OPS_TOKEN, 401)
    return sandbox
  }
  const cookie = req.headers.cookie?.match(/(?:^|;\s*)desk=([a-f0-9-]{36})(?:;|$)/)?.[1]
  const id = cookie || crypto.randomUUID()
  if (!cookie)
    res.setHeader(
      'Set-Cookie',
      'desk=' +
        id +
        '; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800' +
        (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''),
    )
  return 'demo-' + id
}
async function api(req, res, path) {
  const post = req.method === 'POST'
  ensure(post || req.method === 'GET', 405)
  const b = post ? await body(req) : {}
  if (path === '/api/health') return { ok: true }
  if (path.startsWith('/api/eval/')) {
    ensure(env.ENABLE_EVAL === 'true' && post, 404)
    if (path === '/api/eval/conversations') {
      ensure(typeof b.tms_api_key === 'string' && /^[\x21-\x7e]{4,512}$/.test(b.tms_api_key))
      ensure(typeof b.awb === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(b.awb))
      const scope = db.tenant(b.tms_api_key)
      return serial(scope + b.awb, async () => {
        let c = db.find(scope, b.awb)
        if (!c) {
          const client = db.client(scope)
          const event = await client.event(b.awb)
          const shipment = await client.shipment(b.awb)
          ensure(!shipment.opted_out, 409)
          c = ingest(scope, event)
          ensure(c, 409)
        }
        return { conversation_id: c.id, messages: finished(c) ? [] : messages(c).slice(0, 1) }
      })
    }
    const match = path.match(/^\/api\/eval\/conversations\/([\da-f-]{36})\/messages$/)
    ensure(match, 404)
    return turn(match[1], b, 'eval')
  }
  const chat = path.match(/^\/api\/chat\/([\da-f-]{36})$/)
  if (chat) {
    const id = chat[1]
    const c = post ? await turn(id, b, 'customer') : db.get(id)?.c
    ensure(c, 404)
    return {
      brand: c.brand,
      awb: c.awb,
      status: c.status,
      events: c.events.filter((e) => e.role !== 'system'),
    }
  }
  const scope = workspace(req, res)
  if (path === '/api/inbox' && !post) {
    if (scope !== sandbox)
      await serial(scope, async () => {
        if (!db.list(scope).length) for (const c of await seed()) save(scope)(c)
      })
    const list = db
      .list(scope)
      .map(
        ({ id, awb, name, brand, reason, status, lang, created, events, outcome, closed, replied }) => ({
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
        }),
      )
      .sort((a, b) => b.updated - a.updated)
    return {
      list,
      live: scope === sandbox,
      sync: polling ? 'Syncing' : sync,
      configured: !!sandbox,
      price: Number(env.MESSAGE_COST_INR || 0.35),
    }
  }
  if (post && path === '/api/new') {
    ensure(scope !== sandbox, 403)
    ensure(reasons.includes(b.reason) && languages.includes(b.lang))
    const n = db.list(scope).length
    ensure(n < 500, 429)
    return publicCase(ingest(scope, rowFor(n, b.reason, b.lang, Date.now())))
  }
  const match = path.match(/^\/api\/cases\/([\da-f-]{36})(?:\/(takeover|release|ops|customer))?$/)
  ensure(match, 404)
  if (post && match[2]) return turn(match[1], b, match[2], scope)
  const entry = db.get(match[1])
  ensure(entry?.scope === scope, 404)
  return publicCase(entry.c)
}
const assets = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/pattern.svg': ['pattern.svg', 'image/svg+xml'],
}
http
  .createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      if (path.startsWith('/api/')) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        const result = await api(req, res, path)
        return res.end(JSON.stringify(result))
      }
      const asset = assets[/^\/chat\/[a-f0-9-]{36}$/.test(path) ? '/' : path]
      ensure(Array.isArray(asset), 404)
      res.setHeader('Content-Type', asset[1] + '; charset=utf-8')
      res.end(readFileSync('public/' + asset[0]))
    } catch (e) {
      const status = e instanceof Failure ? e.status : 500
      res.statusCode = status
      if (status >= 500) console.warn('Request failed', status, e.name)
      res.end(
        JSON.stringify({
          error:
            {
              400: 'Check your input.',
              401: 'Check your access token.',
              404: 'Not found.',
              409: 'This conversation has changed.',
              422: 'Commercial promises are blocked. Please rephrase.',
              429: 'Rate limit reached.',
            }[status] || 'Service temporarily unavailable.',
        }),
      )
    }
  })
  .listen(Number(env.PORT || 3000), env.HOST || '127.0.0.1', () =>
    console.log('Rescue desk listening on port ' + (env.PORT || 3000)),
  )
