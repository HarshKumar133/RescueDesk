import { createHash, randomUUID } from 'node:crypto'
import { requireThat, parseCSV, Problem, fields } from './ledger.js'
export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const parcelKey = (e) => e.carrier + '|' + e.awb
export const nameOf = (a) => (a.demo ? 'Demo' : a.login)
export const lead = (a) => ['owner', 'supervisor'].includes(a.role)
export const groupBy = (items, key) => {
  const groups = new Map()
  for (const e of items) {
    const k = key(e)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(e)
  }
  return groups
}
export const tables = ['records', 'journal', 'profiles', 'policies', 'decisions_v2', 'audit']
export function migrate(db) {
  requireThat(
    db.prepare('PRAGMA user_version').get().user_version <= 2,
    'Unsupported schema. Use the matching release.',
  )
  db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS records(team TEXT, hash TEXT, body TEXT, meta TEXT,PRIMARY KEY(team,hash));
 CREATE TABLE IF NOT EXISTS journal(team TEXT,parcel TEXT,id TEXT PRIMARY KEY,body TEXT);
 CREATE INDEX IF NOT EXISTS worklog ON journal(team,parcel);
 CREATE TABLE IF NOT EXISTS decisions_v2(team TEXT,issue TEXT,chosen TEXT,stamp INTEGER,operator TEXT,reason TEXT,PRIMARY KEY(team,issue));
 CREATE TABLE IF NOT EXISTS profiles(team TEXT,label TEXT,version INTEGER,body TEXT,PRIMARY KEY(team,label,version));
 CREATE TABLE IF NOT EXISTS policies(team TEXT,carrier TEXT,version INTEGER,body TEXT,PRIMARY KEY(team,carrier,version));
 CREATE TABLE IF NOT EXISTS audit(team TEXT,stamp INTEGER,actor TEXT,action TEXT,ref TEXT);
 PRAGMA user_version=2;
 COMMIT;`)
}
const keys = (e) => [
  e.carrier + '|id|' + e.id,
  ...(e.kind === 'scan' ? [parcelKey(e) + '|scan|' + e.at + '|' + e.status] : []),
]
function wrap(event, meta) {
  const value = { ...event, kind: event.kind || 'scan' }
  return { ...value, hash: digest(value), meta }
}
const compare = (e) => {
  const { meta, hash, id, originalReason, fallback, ...body } = e
  return digest(
    Object.keys(body)
      .sort()
      .map((k) => [k, body[k]]),
  )
}
// Union all collisions, including a conflicting ID that connects two parcels.
// A decision covers exactly this set of variants. New evidence reopens review.
export function reconcile(records, decisions) {
  const roots = new Map(),
    parents = new Map()
  function root(key) {
    let id = key
    while (parents.has(id)) id = parents.get(id)
    if (id !== key) parents.set(key, id)
    return id
  }
  for (const e of records) {
    for (const k of keys(e)) {
      if (roots.has(k)) {
        const a = root(e.hash),
          b = root(roots.get(k))
        if (a !== b) parents.set(a, b)
      } else roots.set(k, e.hash)
    }
  }
  const issues = new Map()
  // The first pass settles source identity. A second pass handles contradictory state
  // transitions from separate carrier events without losing their original evidence.
  function settle(group) {
    if (group.length === 1) return group[0]
    const variants = group.sort((a, b) => a.hash.localeCompare(b.hash))
    const issue = digest(variants.map((v) => v.hash))
    const decision = decisions.get(issue)
    if (decision) return variants.find((e) => e.hash === decision.chosen)
    for (const parcel of new Set(variants.map(parcelKey))) {
      if (!issues.has(parcel)) issues.set(parcel, [])
      issues.get(parcel).push({ issue, variants })
    }
  }
  const source = [...groupBy(records, (e) => root(e.hash)).values()].map(settle).filter(Boolean)
  const valid = []
  const terminal = (e) => ['delivered', 'returned', 'lost', 'cancelled'].includes(e.status)
  for (const set of groupBy(source, parcelKey).values()) {
    const isScan = (e) => e.kind === 'scan' || (e.kind === 'shipment' && e.status !== 'unknown')
    const ordered = set.filter(isScan).sort((a, b) => a.at - b.at || a.hash.localeCompare(b.hash))
    valid.push(...set.filter((e) => !isScan(e)))
    const current = []
    for (const moment of groupBy(ordered, (e) => e.at).values()) {
      if (new Set(moment.map((e) => e.status)).size > 1) {
        const choice = settle(moment)
        if (choice) current.push(choice)
      } else current.push(...moment)
    }
    const end = current.findIndex(terminal)
    if (end < 0 || current.slice(end).every((e) => e.status === current[end].status))
      valid.push(...current)
    else {
      valid.push(...current.slice(0, end))
      const choice = settle(current.slice(end))
      if (choice) valid.push(choice)
    }
  }
  return { valid, issues }
}
export function intake({ run, one, all, transaction, clock }) {
  const history = (team) => [
    ...all('SELECT body FROM scans WHERE team=? ORDER BY rowid', team).map((r) =>
      wrap(JSON.parse(r.body), { batch: 'legacy', source: 'Prior import' }),
    ),
    ...all('SELECT body,meta FROM records WHERE team=? ORDER BY rowid', team).map((r) =>
      wrap(JSON.parse(r.body), JSON.parse(r.meta)),
    ),
  ]
  function profiles(a) {
    return all('SELECT * FROM profiles WHERE team=? ORDER BY version', a.team).map(
      ({ label, version, body }) => ({ label, version, ...JSON.parse(body) }),
    )
  }
  function saveProfile(a, b) {
    requireThat(a.role === 'owner', 'Owner access required.', 403)
    const { label, zone, headers, targets } = b
    requireThat(
      typeof label === 'string' &&
        /^[a-z0-9][a-z0-9 _.-]{1,31}$/i.test(label) &&
        ['IST', 'UTC', 'offset'].includes(zone),
      'Choose a layout name and time zone.',
    )
    requireThat(
      Array.isArray(headers) &&
        Array.isArray(targets) &&
        headers.length === targets.length &&
        headers.length > 0 &&
        headers.length <= fields.length &&
        new Set(headers).size === headers.length &&
        new Set(targets).size === targets.length,
      'Duplicate mapping or invalid columns.',
    )
    requireThat(
      headers.every(
        (k) =>
          typeof k === 'string' &&
          /^[a-z][a-z0-9_]{0,60}$/i.test(k) &&
          !/(phone|mobile|address|email|customer_name|notes|password)/i.test(k),
      ) && targets.every((k) => fields.includes(k)),
      'Only operational column names are allowed.',
    )
    const version =
      1 + one('SELECT count(*) AS n FROM profiles WHERE team=? AND label=?', a.team, label).n
    run(
      'INSERT INTO profiles VALUES(?,?,?,?)',
      a.team,
      label,
      version,
      JSON.stringify({ zone, headers, targets, operator: nameOf(a), at: clock() }),
    )
    return { label, version, zone, headers, targets }
  }
  function apply(a, files, commit = false) {
    requireThat(a.role === 'owner', 'Only owners can import.', 403)
    requireThat(Array.isArray(files) && files.length && files.length <= 5, 'Choose 1–5 CSV files.')
    const now = clock(),
      accepted = [],
      quarantine = [],
      errors = [],
      groups = [],
      input = []
    const existing = history(a.team),
      known = new Set(existing.map((e) => e.hash))
    const carriers = new Map(),
      index = new Map()
    function recordCarrier(e) {
      if (e.carrier === 'unmapped') return
      if (!carriers.has(e.awb)) carriers.set(e.awb, new Set())
      carriers.get(e.awb).add(e.carrier)
    }
    function remember(e) {
      for (const k of keys(e)) {
        if (!index.has(k)) index.set(k, [])
        index.get(k).push(e)
      }
    }
    for (const e of existing) {
      recordCarrier(e)
      remember(e)
    }
    const profilesHere = profiles(a)
    const filesMeta = []
    for (const [i, raw] of files.entries()) {
      const {
        csv,
        zone = 'offset',
        label,
        version,
        manual,
      } = typeof raw === 'string' ? { csv: raw } : raw || {}
      const mapping = label && profilesHere.find((p) => p.label === label && p.version === version)
      if (label)
        requireThat(
          mapping &&
            mapping.zone === zone &&
            typeof csv === 'string' &&
            csv.split(/\r?\n/, 1)[0] === mapping.targets.join(','),
          'Mapping changed. Check the saved layout.',
        )
      const meta = {
        source: manual === true ? 'Manual' : 'CSV',
        mapping: label ? label + ' v' + version : 'Standard v1',
        zone,
        file: i + 1,
      }
      filesMeta.push(meta)
      let rows
      requireThat(
        typeof raw === 'string' ||
          (raw &&
            typeof raw === 'object' &&
            Object.keys(raw).every((k) => ['csv', 'label', 'version', 'manual', 'zone'].includes(k))),
        'Unexpected file metadata.',
      )
      try {
        rows = parseCSV(csv, now, zone)
      } catch (err) {
        if (err instanceof Problem) throw new Problem('File ' + (i + 1) + ' · ' + err.message)
        throw err
      }
      const g = { file: i + 1, added: 0, skipped: 0, rejected: rows.rejected.length, quarantined: 0 }
      groups.push(g)
      errors.push(...rows.rejected.map((r) => ({ ...r, file: i + 1 })))
      for (const { row, ...e } of rows.events) {
        recordCarrier(e)
        input.push({ e, meta: { ...meta, row }, g })
      }
    }
    const tenants = new Set(existing.map((e) => e.tenant_ref).filter(Boolean))
    for (const { e } of input) if (e.tenant_ref) tenants.add(e.tenant_ref)
    requireThat(tenants.size <= 1, 'Mixed merchant references. Use a separate workspace.')
    for (const { e, meta, g } of input) {
      const reject = (message) => {
        g.rejected++
        errors.push({ file: g.file, row: meta.row, message })
      }
      if (e.carrier === 'unmapped') {
        const options = carriers.get(e.awb)
        if (options?.size !== 1) {
          reject('Missing or ambiguous courier. Add the carrier column.')
          continue
        }
        e.carrier = [...options][0]
      }
      const event = wrap(e, meta)
      const prior = keys(event).flatMap((k) => index.get(k) || [])
      if (
        known.has(event.hash) ||
        prior.some(
          (p) =>
            compare(p) === compare(event) &&
            (!p.originalReason || p.originalReason === event.originalReason) &&
            ((!p.fallback && !event.fallback) || p.id === event.id),
        )
      ) {
        g.skipped++
        continue
      }
      known.add(event.hash)
      remember(event)
      if (prior.length) {
        reject('Conflicting evidence. Both versions will be held for supervisor review.')
        g.quarantined++
        quarantine.push(event)
      } else {
        accepted.push(event)
        g.added++
      }
    }
    const combined = [...accepted, ...quarantine]
    requireThat(
      existing.length + combined.length <= 50000,
      'This pilot supports 50,000 records per workspace.',
    )
    const revision = digest([
      a.team,
      existing.length,
      filesMeta,
      files,
      combined.map((e) => e.hash),
      errors,
    ])
    const skipped = groups.reduce((n, g) => n + g.skipped, 0)
    if (commit) {
      requireThat(commit === true || commit === revision, 'Import changed. Preview it again.', 409)
      requireThat(combined.length, 'No new valid records to import.')
      transaction(() => {
        const batch = randomUUID()
        for (const { meta, hash, ...body } of combined)
          run(
            'INSERT INTO records VALUES(?,?,?,?)',
            a.team,
            hash,
            JSON.stringify(body),
            JSON.stringify({ ...meta, batch, at: now, operator: nameOf(a) }),
          )
        run(
          'INSERT INTO imports VALUES(?,?,?,?,?,?)',
          a.team,
          now,
          nameOf(a),
          accepted.length,
          skipped,
          errors.length,
        )
        run('INSERT INTO audit VALUES(?,?,?,?,?)', a.team, now, nameOf(a), 'import', batch)
      })
    }
    const preview = combined
      .slice(0, 8)
      .map((e) => ({
        awb: e.awb,
        carrier: e.carrier,
        at: e.at,
        record: e.action || (e.arm && e.kind === 'trial' && e.arm) || e.status,
        reason: e.reason,
        row: e.meta.row,
        file: e.meta.file,
      }))
    return {
      revision,
      added: accepted.length,
      skipped,
      rejected: errors.length,
      quarantined: quarantine.length,
      errors,
      groups,
      preview,
      carriers: [...new Set(combined.map((e) => e.carrier))],
      parcels: new Set(combined.map(parcelKey)).size,
    }
  }
  return { history, profiles, saveProfile, apply }
}
