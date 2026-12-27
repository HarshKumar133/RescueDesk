import { database, migrate } from '../cloud/database.js'
import { merchant, maintenance, limit } from '../cloud/merchant.js'
import { assessment, scheduled } from '../cloud/assessment.js'
import { Problem, requireThat } from '../merchant/ledger.js'
import { Failure } from '../src/tms.js'

async function payload(req, path) {
  const max = ['/api/import', '/api/preview'].includes(path)
    ? 6000000
    : path.startsWith('/api/eval/')
      ? 12000
      : 8192
  requireThat(req.headers['content-type']?.split(';')[0] === 'application/json', 'JSON required.', 415)
  requireThat(!(Number(req.headers['content-length']) > max), 'Upload is too large.', 413)
  try {
    let value = req.body
    if (value === undefined) {
      let parts = [],
        total = 0
      for await (const part of req) {
        total += part.length
        requireThat(total <= max, 'Upload is too large.', 413)
        parts.push(part)
      }
      value = Buffer.concat(parts)
    }
    if (typeof value === 'string' || Buffer.isBuffer(value)) value = JSON.parse(value.toString())
    requireThat(value && typeof value === 'object' && !Array.isArray(value), 'Invalid request.', 400)
    requireThat(Buffer.byteLength(JSON.stringify(value)) <= max, 'Upload is too large.', 413)
    return value
  } catch (error) {
    if (error instanceof Problem) throw error
    throw new Problem('Invalid request body.')
  }
}

export function handler(env = process.env, injectedPool, fetcher = fetch) {
  let pool = injectedPool,
    ready
  return async function route(req, res) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const { headers } = req
    try {
      const { pathname, searchParams: query } = new URL(req.url, 'http://localhost')
      const path = pathname === '/api/router' ? '/api/' + (query.get('__route') || '') : pathname
      const post = req.method === 'POST'
      const local = env.LOCAL_PREVIEW === '1' && !env.VERCEL
      requireThat(post || req.method === 'GET', 'Method unavailable.', 405)
      if (headers.origin)
        requireThat(
          headers.origin === (local ? 'http://' : 'https://') + headers.host,
          'Incorrect origin.',
          403,
        )
      const jobs = path === '/api/jobs'
      const evaluation = path.startsWith('/api/eval/')
      if (jobs)
        requireThat(
          !post && env.CRON_SECRET && headers.authorization === 'Bearer ' + env.CRON_SECRET,
          'Unauthorized.',
          401,
        )
      if (evaluation) requireThat(post && env.ENABLE_EVAL === 'true', 'Unavailable.', 404)
      if (!post && ['/api/example', '/api/walkthrough'].includes(path)) {
        res.statusCode = 307
        res.setHeader('Location', path === '/api/example' ? '/tour.json' : '/worked-shift.json')
        return res.end()
      }
      const b = post ? await payload(req, path) : {}
      pool ??= database(env.DATABASE_URL || env.POSTGRES_URL)
      ready ??= migrate(pool).catch((err) => {
        ready = undefined
        throw err
      })
      await ready
      const ip = String(
        headers['x-vercel-forwarded-for'] ||
          headers['x-forwarded-for'] ||
          req.socket?.remoteAddress ||
          'local',
      ).split(',')[0]
      const request = { path, post, b, headers, ip, query }
      if (!post && path === '/api/health') {
        await pool.query('SELECT 1 FROM rescuedesk.release_1')
        return res.end(JSON.stringify({ ok: true, storage: 'postgresql', mode: 'merchant' }))
      }
      if (jobs) {
        const workspaces = await maintenance(pool)
        const cases = await scheduled(pool, env, fetcher)
        return res.end(JSON.stringify({ ok: true, workspaces, cases }))
      }
      const legacy = path.startsWith('/api/assessment/')
      if (legacy && post) await limit(pool, 'assessment/' + ip, 120)
      const result =
        legacy || evaluation
          ? await assessment(pool, request, env, fetcher)
          : await merchant(pool, request)
      if (result.cookie !== undefined || result.desk) {
        const name = result.desk ? 'desk' : 'pilot',
          value = result.desk || result.cookie
        res.setHeader(
          'Set-Cookie',
          name +
            '=' +
            value +
            '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' +
            (value ? 28800 : 0) +
            (local ? '' : '; Secure'),
        )
      }
      if (result.csv) {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8')
        res.setHeader('Content-Disposition', 'attachment; filename="' + result.csv + '.csv"')
        return res.end(result.data)
      }
      res.end(JSON.stringify(result.data))
    } catch (error) {
      const status = error instanceof Problem || error instanceof Failure ? error.status : 503
      res.statusCode = status
      const msg =
        error instanceof Problem
          ? error.message
          : status === 404
            ? 'Not found.'
            : status === 409
              ? 'Conversation changed. Refresh and retry.'
              : status === 422
                ? 'Commercial promises are blocked.'
                : status >= 500
                  ? 'Service unavailable. Check database and runtime settings.'
                  : 'Check request and permissions.'
      if (status >= 500)
        console.warn(
          'RescueDesk service unavailable',
          status,
          /^[A-Z0-9_]{2,24}$/.test(error.code) ? error.code : '',
        )
      res.end(JSON.stringify({ error: msg }))
    }
  }
}
export default handler()
