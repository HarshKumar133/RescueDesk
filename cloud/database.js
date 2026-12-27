import pg from 'pg'
import { Problem } from '../merchant/ledger.js'
import { schema } from './schema.js'

export function database(url) {
  if (!url) throw new Problem('PostgreSQL is not configured. Connect a database and redeploy.', 503)
  const target = new URL(url)
  if (!['postgres:', 'postgresql:'].includes(target.protocol)) throw Error('Expected PostgreSQL')
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
  // pg connection-string options can replace the TLS configuration. Use explicit fields only.
  const pool = new pg.Pool({
    host: target.hostname.replace(/^\[|\]$/g, ''),
    port: Number(target.port || 5432),
    user: decodeURIComponent(target.username),
    password: decodeURIComponent(target.password),
    database: decodeURIComponent(target.pathname.slice(1)),
    ssl: local ? false : { rejectUnauthorized: true },
    max: 3,
    connectionTimeoutMillis: 8000,
    idleTimeoutMillis: 5000,
    allowExitOnIdle: true,
  })
  pool.on('error', () => console.warn('PostgreSQL connection closed'))
  return pool
}
export async function transaction(pool, run) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const value = await run(client)
    await client.query('COMMIT')
    return value
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
export async function migrate(pool) {
  // A concurrent cold start can cache a missing schema before waiting for the lock.
  // Read the committed catalog rows directly on each side of the lock.
  const installed = async (db) => {
    const { rows } = await db.query(`SELECT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='rescuedesk' AND c.relname='release_1' AND c.relkind='r'
    ) AS ready`)
    return rows[0].ready
  }
  if (await installed(pool)) return
  await transaction(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(72818951)')
    if (!(await installed(c))) await c.query(schema)
  })
}
export const dueAt = (c, delay = 1800000) =>
  c.job?.retryAt ?? (c.status === 'Waiting' && !c.replied ? (c.reminded || c.created) + delay : null)
export const first = async (db, sql, args) => (await db.query(sql, args)).rows[0]
