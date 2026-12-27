// Offline fault-injection contract. No HTTP client or provider credential path.
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { requireThat } from './ledger.js'

export const capabilities = Object.freeze({
  events: 'fixture',
  manifest: 'fixture',
  slots: 'fixture',
  cutoff: 'fixture',
  retry: 'simulated',
  lookup: 'simulated',
  live: false,
})
export function rehearsal(file, clock = Date.now) {
  const db = new DatabaseSync(file)
  db.exec(`CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,team TEXT,carrier TEXT,parcel TEXT,recipient TEXT,kind TEXT,due INTEGER,expires INTEGER,version TEXT,state TEXT,tries INTEGER,ref TEXT,UNIQUE(team,carrier,parcel,kind,version));
 CREATE TABLE IF NOT EXISTS holds(team TEXT,scope TEXT,PRIMARY KEY(team,scope));
 CREATE TABLE IF NOT EXISTS grants(team TEXT,scope TEXT,PRIMARY KEY(team,scope));
 CREATE TABLE IF NOT EXISTS receipts(team TEXT,source TEXT,PRIMARY KEY(team,source));`)
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const backlog = (team) =>
    db
      .prepare('SELECT state,count(*) AS total,min(due) AS oldest FROM jobs WHERE team=? GROUP BY state')
      .all(team)
  const get = (id) => one('SELECT * FROM jobs WHERE id=?', id)
  const pause = (team, scope = 'all') => run('INSERT OR IGNORE INTO holds VALUES(?,?)', team, scope)
  const allow = (team, scope) => run('INSERT OR IGNORE INTO grants VALUES(?,?)', team, scope)
  const receipt = (team, id) => run('INSERT OR IGNORE INTO receipts VALUES(?,?)', team, id).changes === 1
  function queue({ team, carrier, parcel, recipient, kind, due, expires, version }) {
    requireThat(
      [team, carrier, parcel, recipient, version].every((v) => typeof v === 'string' && v.length > 0) &&
        Number.isSafeInteger(due) &&
        Number.isSafeInteger(expires) &&
        due < expires,
      'Incomplete job identity or timing.',
    )
    requireThat(['reminder', 'retry'].includes(kind), 'Unsupported action.')
    const prior = one(
      "SELECT * FROM jobs WHERE team=? AND carrier=? AND parcel=? AND kind=? AND (version=? OR state IN ('uncertain','accepted') OR kind='reminder')",
      team,
      carrier,
      parcel,
      kind,
      version,
    )
    if (prior) {
      requireThat(
        prior.recipient === recipient && prior.version === version && prior.expires === expires,
        'Existing action requires reconciliation.',
      )
      return prior.id
    }
    run(
      "INSERT OR IGNORE INTO jobs VALUES(?,?,?,?,?,?,?,?,?,'waiting',0,NULL)",
      randomUUID(),
      team,
      carrier,
      parcel,
      recipient,
      kind,
      due,
      expires,
      version,
    )
    return one(
      'SELECT id FROM jobs WHERE team=? AND carrier=? AND parcel=? AND kind=? AND version=?',
      team,
      carrier,
      parcel,
      kind,
      version,
    ).id
  }
  function stop(team, recipient) {
    pause(team, 'recipient/' + recipient)
    run("UPDATE jobs SET state='held' WHERE team=? AND recipient=? AND state='waiting'", team, recipient)
  }
  function eligible(job, s) {
    const scopes = ['all', 'carrier/' + job.carrier, 'action/' + job.kind]
    const enabled = scopes.every((k) =>
      one('SELECT 1 FROM grants WHERE team=? AND scope=?', job.team, k),
    )
    const held = [...scopes, 'recipient/' + job.recipient].some((k) =>
      one('SELECT 1 FROM holds WHERE team=? AND scope=?', job.team, k),
    )
    return (
      enabled &&
      !held &&
      s?.team === job.team &&
      s.carrier === job.carrier &&
      s.parcel === job.parcel &&
      s.recipient === job.recipient &&
      s.permitted &&
      s.activeOperator &&
      s.open &&
      s.version === job.version &&
      clock() < Math.min(job.expires, s.cutoff) &&
      (job.kind === 'retry'
        ? s.approved && s.confirmed && s.available
        : !s.takenOver && !s.replied && s.contactOwner === 'merchant' && s.template && s.contactHours)
    )
  }
  // No lease-based resubmission after a crash. Reconcile dispatched jobs by key.
  async function perform(id, provider) {
    const job = get(id)
    if (!job || job.due > clock() || job.state !== 'waiting') return
    const manifest = await provider.read(job)
    const decision =
      eligible(job, manifest) && (!job.tries || provider.dedupeUntil > clock()) ? 'uncertain' : 'held'
    const won = run(
      "UPDATE jobs SET state=?,tries=tries+1 WHERE id=? AND state='waiting' AND tries=? AND due<=?",
      decision,
      id,
      job.tries,
      clock(),
    ).changes
    if (!won || decision === 'held') return
    try {
      const ref = await provider.submit({ ...job, token: id })
      if (ref) run("UPDATE jobs SET state='accepted',ref=? WHERE id=?", ref, id)
    } catch (err) {
      // Only definitively rejected, deduplicated submissions can be retried.
      if (err?.status === 429 && err.rejected && provider.dedupeUntil > clock() && job.tries < 3) {
        const due =
          clock() + Math.max(err.after || 0, 1000 * 2 ** job.tries + Math.floor(Math.random() * 250))
        if (due < Math.min(provider.dedupeUntil, job.expires) && eligible(job, manifest))
          run("UPDATE jobs SET state='waiting',due=? WHERE id=?", due, id)
      }
    }
  }
  async function reconcile(id, provider) {
    const job = get(id)
    if (job?.state !== 'uncertain') return
    if (!provider.lookup) return
    const result = await provider.lookup(id)
    if (result?.ref) run("UPDATE jobs SET state='accepted',ref=? WHERE id=?", result.ref, id)
    else if (
      result?.absent &&
      job.tries < 4 &&
      job.kind === 'retry' &&
      provider.dedupeUntil > clock() + 60000 &&
      eligible(job, await provider.read(job))
    )
      run("UPDATE jobs SET state='waiting',due=? WHERE id=? AND state='uncertain'", clock() + 60000, id)
  }
  return {
    backlog,
    stop,
    allow,
    pause,
    queue,
    get,
    perform,
    reconcile,
    receipt,
    close: () => db.close(),
  }
}
