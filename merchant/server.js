import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openLedger } from './store.js'
import { requireThat, Problem, labels, parseCSV } from './ledger.js'
import { walkthrough } from '../scripts/merchant-shift.js'
import { shiftFiles } from './shift-example.js'
import { sample } from './samples.js'

const web = fileURLToPath(new URL('./web/', import.meta.url))
const assets = {
  '/trips': ['trips.html', 'text/html'],
  '/trips.js': ['trips.js', 'text/javascript'],
  '/trip.js': ['trip.js', 'text/javascript'],
  '/': ['home.html', 'text/html'],
  '/crossing.png': ['crossing.png', 'image/png'],
  '/home.css': ['home.css', 'text/css'],
  '/home.js': ['home.js', 'text/javascript'],
  '/desk': ['index.html', 'text/html'],
  '/inbox.js': ['inbox.js', 'text/javascript'],
  '/inbox.css': ['inbox.css', 'text/css'],
  '/desk.js': ['desk.js', 'text/javascript'],
  '/shift.css': ['shift.css', 'text/css'],
  '/shift.js': ['shift.js', 'text/javascript'],
  '/map.js': ['map.js', 'text/javascript'],
  '/labels.js': ['labels.js', 'text/javascript'],
  '/ledger.js': ['../ledger.js', 'text/javascript'],
  '/desk.css': ['desk.css', 'text/css'],
}
// Public landing data is derived only from bundled fictional records.
const example = sample().flatMap((csv) => parseCSV(csv, Date.now()).events)
const end = Math.max(...example.map((e) => e.at))
const tour = example.map(({ at, status, carrier }) => ({
  minute: Math.round((at - end) / 60000),
  status,
  carrier,
}))
const quote = (v) =>
  '"' +
  String(v ?? '')
    .replace(/^[=+@-]/, (m) => "'" + m)
    .replaceAll('"', '""') +
  '"'
function report(db, actor, query) {
  const header = [
    'carrier',
    'shipment_ref',
    'status',
    'latest_scan',
    'attempt',
    'reason',
    'cutoff',
    'zone',
    'lane',
    'guidance',
    'decision',
    'reviewer',
    'known_cost_inr',
    'cost_complete',
    'known_staff_seconds',
    'time_complete',
    'trial_arm',
    'scope',
    'assignee',
    'contact_owner',
    'follow_up',
    'source',
    'source_event',
    'batch',
    'layout',
    'received_at',
    'lag_minutes',
    'rule_version',
    'original_reason',
    'portal_evidence',
    'decision_by',
    'status_proof',
    'activity',
    'order_ref',
    'filter',
    'buyer_preference_ref',
    'cohort',
    'observation_end',
    'carrier_accepted',
    'attempted',
    'completed_next_attempt',
    'requested',
    'conflict',
    'other_contact',
    'suppressed',
    'time_overdue',
  ]
  return (
    [
      header,
      ...db
        .exportRows(actor, query)
        .map((c) => [
          c.carrier,
          c.awb,
          labels[c.status],
          new Date(c.at).toISOString(),
          c.attempt,
          c.reason,
          c.deadline ? new Date(c.deadline).toISOString() : '',
          c.zone,
          c.lane,
          c.guidance,
          c.decision,
          c.operator,
          c.paise / 100,
          c.priced,
          c.seconds,
          c.timed,
          c.arm,
          actor.demo ? 'Simulation' : 'Local records',
          c.assignee,
          c.contact_owner,
          c.reviewAt ? new Date(c.reviewAt).toISOString() : '',
          c.source.source,
          c.sourceId,
          c.source.batch,
          c.source.mapping,
          c.received ? new Date(c.received).toISOString() : '',
          c.lag,
          c.policy.version,
          c.originalReason,
          c.request,
          c.approvedBy,
          c.conflict ? 'Disputed' : c.confirmedFinal ? 'Final scan' : 'Pending',
          c.latestDecision,
          c.order,
          query.bucket || 'all',
          c.buyerRequest,
          c.trial?.campaign,
          c.trial?.end ? new Date(c.trial.end).toISOString() : '',
          c.confirmedRetry,
          !!c.attemptedAt,
          c.completedRetry,
          c.requested,
          c.conflict,
          c.other,
          c.suppressed,
          c.overdue,
        ]),
    ]
      .map((row) => row.map(quote).join(','))
      .join('\r\n') + '\r\n'
  )
}
async function input(req, limit) {
  requireThat(req.headers['content-type']?.split(';')[0] === 'application/json', 'JSON required.', 415)
  const chunks = []
  let size = 0
  for await (const part of req) {
    size += part.length
    requireThat(size <= limit, 'Upload is too large.', 413)
    chunks.push(part)
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {}
  throw new Problem('Invalid request body.')
}
export function merchantServer(primary, training = primary) {
  const stores = [...new Set([primary, training])]
  const attempts = new Map()
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
    )
    const json = (value) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(value))
    }
    const csv = (name, value) => {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="' + name + '.csv"')
      res.end(value)
    }
    try {
      const { pathname: path, searchParams } = new URL(req.url, 'http://localhost')
      const post = req.method === 'POST'
      requireThat(post || req.method === 'GET', 'Method unavailable.', 405)
      requireThat(
        /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(req.headers.host || ''),
        'Use the local address.',
        403,
      )
      if (req.headers.origin)
        requireThat(req.headers.origin === 'http://' + req.headers.host, 'Incorrect origin.', 403)
      if (!post && Object.hasOwn(assets, path)) {
        const [name, type] = assets[path]
        res.setHeader('Content-Type', type.startsWith('image/') ? type : type + '; charset=utf-8')
        return res.end(readFileSync(join(web, name)))
      }
      if (!post && path === '/api/example') return json(tour)
      if (req.method === 'GET' && path === '/api/health') return json({ ok: true, mode: 'read-only' })
      requireThat(!path.startsWith('/api/eval/') && path.startsWith('/api/'), 'Unavailable.', 404)
      const token = req.headers.cookie?.match(/(?:^|;\s*)pilot=([a-f0-9]{64})(?:;|$)/)?.[1]
      const b = post
        ? await input(req, ['/api/preview', '/api/import'].includes(path) ? 6000000 : 8192)
        : {}
      const db = training !== primary && training.user(token) ? training : primary
      let who = db.user(token)
      if (training !== primary && db === primary && who?.demo) {
        db.logout(token)
        who = null
      }
      if (who && req.headers['x-workspace'])
        requireThat(req.headers['x-workspace'] === who.team, 'Workspace changed. Reload this tab.', 401)
      const setCookie = (value) =>
        res.setHeader(
          'Set-Cookie',
          'pilot=' +
            value +
            '; Path=/api; SameSite=Strict; HttpOnly; Max-Age=' +
            (value ? 28800 : 0) +
            (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''),
        )
      if (post && ['/api/account', '/api/demo', '/api/logout'].includes(path)) {
        if (path === '/api/logout') {
          db.logout(token)
          setCookie('')
          return json({ ok: true })
        }
        const ip = req.socket.remoteAddress
        const recent = (attempts.get(ip) || []).filter((t) => t > Date.now() - 60000)
        requireThat(recent.length < 15, 'Too many attempts. Wait a minute.', 429)
        attempts.set(ip, [...recent, Date.now()])
        const next = path === '/api/demo' ? training.demo() : await primary.account(b)
        if (token) db.logout(token)
        setCookie(next)
        return json({ ok: true })
      }
      if (!post && path === '/api/session')
        return json({ user: who ? { ...who, login: who.demo ? 'Demo' : who.login } : null })
      requireThat(who, 'Please sign in again.', 401)
      if (!post && path === '/api/inbox') return json(await db.inbox(who))
      if (post && path === '/api/new') return json(db.create(who, b))
      const chat = path.match(
        /^\/api\/cases\/([a-f0-9-]{36})(?:\/(takeover|release|customer|ops|language))?$/,
      )
      if (chat && post === !!chat[2]) return json(await db.thread(who, chat[1], chat[2], b))
      if (!post && path === '/api/desk') return json(db.dashboard(who, Object.fromEntries(searchParams)))
      if (searchParams.has('workspace'))
        requireThat(
          searchParams.get('workspace') === who.team,
          'Workspace changed. Reload this tab.',
          401,
        )
      if (!post && path === '/api/report')
        return csv('shipment-audit', report(db, who, Object.fromEntries(searchParams)))
      if (who.demo && !post && path === '/api/walkthrough') return json(walkthrough())
      if (who.demo && !post && path === '/api/shift-files') return json(shiftFiles(Date.now()))
      if (!post && path === '/api/template')
        return csv('courier-template', sample()[searchParams.get('type') === '2' ? 1 : 0])
      if (path === '/api/profiles') {
        requireThat(who.role === 'owner', 'Owner access required.', 403)
        return json(post ? db.saveProfile(who, b) : db.profiles(who))
      }
      if (post && path === '/api/work') return json(db.work(who, b))
      if (post && path === '/api/policy') return json(db.configure(who, b))
      if (!post && path === '/api/parcel') return json(db.details(who, searchParams.get('id')))
      if (post && path === '/api/review') return json(db.details(who, b.parcel, b))
      if (post && path === '/api/preview') return json(db.apply(who, b.files))
      if (post && path === '/api/import') {
        requireThat(
          typeof b.revision === 'string' && b.revision.length === 64,
          'Preview these files first.',
        )
        return json(db.apply(who, b.files, b.revision))
      }
      if (path === '/api/team') {
        if (post && b.mode === 'add') await db.account(b, who)
        return json(db.members(who, post && b.mode === 'remove' ? b.id : null))
      }
      throw new Problem('Unavailable.', 404)
    } catch (error) {
      res.statusCode = error instanceof Problem ? error.status : 500
      return json({
        error: error instanceof Problem ? error.message : 'Could not complete this action.',
      })
    }
  })
  server.on('listening', () => {
    const timer = setInterval(() => {
      for (const db of stores)
        try {
          db.advance()
        } catch {
          console.warn('Practice timer paused until next check')
        }
    }, 15000)
    timer.unref()
    server.once('close', () => clearInterval(timer))
  })
  return server
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.umask(0o077)
  const directory = process.env.PILOT_DATA_DIR || 'data/merchant'
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const port = Number(process.env.PILOT_PORT || 3211)
  const db = openLedger(join(directory, 'ledger.sqlite'))
  const training = openLedger(join(directory, 'demo.sqlite'))
  merchantServer(db, training).listen(port, '127.0.0.1', () =>
    console.log('Merchant pilot at http://127.0.0.1:' + port),
  )
}
