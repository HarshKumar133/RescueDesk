import { DatabaseSync } from 'node:sqlite'
import { createHmac, createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { preserveUncertain } from './agent.js'
import { TMS } from './tms.js'
import { simulated } from './demo.js'

export function store(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const path = dir + '/vault.key'
  if (!existsSync(path)) writeFileSync(path, randomBytes(32), { mode: 0o600, flag: 'wx' })
  const secret = readFileSync(path)
  const db = new DatabaseSync(dir + '/rescue.sqlite')
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS suppressed(contact TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS tenants(id TEXT PRIMARY KEY, iv BLOB, encrypted BLOB, tag BLOB);
    CREATE TABLE IF NOT EXISTS cases(id TEXT PRIMARY KEY, scope TEXT, ndr TEXT, awb TEXT, record TEXT, due INTEGER, UNIQUE(scope,ndr));
    CREATE INDEX IF NOT EXISTS pending ON cases(due);
    CREATE INDEX IF NOT EXISTS lookup ON cases(scope,awb);`)
  const sql = (q) => db.prepare(q)
  const clients = new Map()
  function tenant(key) {
    const id = createHash('sha256').update(key).digest('hex')
    if (!clients.has(id)) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', secret, iv)
      const encrypted = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()])
      sql('INSERT OR IGNORE INTO tenants VALUES(?,?,?,?)').run(id, iv, encrypted, cipher.getAuthTag())
      clients.set(id, new TMS(key))
    }
    return id
  }
  function client(scope) {
    if (scope.startsWith('demo-')) return simulated
    if (!clients.has(scope)) {
      const row = sql('SELECT * FROM tenants WHERE id=?').get(scope)
      const cipher = createDecipheriv('aes-256-gcm', secret, row.iv)
      cipher.setAuthTag(row.tag)
      const key = Buffer.concat([cipher.update(row.encrypted), cipher.final()]).toString()
      clients.set(scope, new TMS(key))
    }
    return clients.get(scope)
  }
  const contact = (scope, phone) =>
    phone
      ? createHmac('sha256', secret)
          .update(scope + ':' + String(phone).replace(/\D/g, '').slice(-10))
          .digest('hex')
      : null
  const suppressed = (id) => !!sql('SELECT 1 FROM suppressed WHERE contact=?').get(id)
  function save(scope, c, delay) {
    if (c.contact && suppressed(c.contact) && c.status !== 'Opted out') {
      c.status = 'Opted out'
      delete c.pending
      preserveUncertain(c, Date.now())
      const stored = get(c.id)?.c
      if (stored) c.events = stored.events
    }
    if (c.contact && c.status === 'Opted out' && !suppressed(c.contact)) {
      sql('INSERT OR IGNORE INTO suppressed VALUES(?)').run(c.contact)
      for (const other of list(scope)) {
        if (other.contact !== c.contact || other.id === c.id || other.closed) continue
        other.status = 'Opted out'
        other.events.push({ role: 'system', text: 'Contact opted out', at: Date.now() })
        delete other.pending
        preserveUncertain(other, Date.now())
        save(scope, other, delay)
      }
    }
    const due =
      c.job?.retryAt ?? (c.status === 'Waiting' && !c.replied ? (c.reminded || c.created) + delay : null)
    sql(`INSERT INTO cases VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      record=excluded.record,due=excluded.due`).run(c.id, scope, c.ndr, c.awb, JSON.stringify(c), due)
  }
  function get(id) {
    const row = sql('SELECT scope,record FROM cases WHERE id=?').get(id)
    if (row) return { scope: row.scope, c: JSON.parse(row.record) }
  }
  function find(scope, awb) {
    const row = sql('SELECT record FROM cases WHERE scope=? AND awb=? ORDER BY rowid DESC LIMIT 1').get(
      scope,
      awb,
    )
    return row && JSON.parse(row.record)
  }
  const list = (scope) =>
    sql('SELECT record FROM cases WHERE scope=? ORDER BY rowid')
      .all(scope)
      .map((r) => JSON.parse(r.record))
  const due = (now) => sql('SELECT id FROM cases WHERE due<=? ORDER BY due LIMIT 100').all(now)
  return { contact, suppressed, tenant, client, get, save, list, find, due, close: () => db.close() }
}
