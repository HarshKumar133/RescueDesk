import { operations } from '../merchant/operations.js'
import { conversations } from '../merchant/inbox.js'
import { requireThat } from '../merchant/ledger.js'
import { dueAt } from './database.js'

// Load one workspace after locking the team in PostgreSQL. Only changed threads and
// appended events are persisted. Never reuse this view between requests.
export async function workspace(
  client,
  actor,
  clock = Date.now,
  { threads = true, ledger = true } = {},
) {
  const team = actor.team
  const rowsByKind = new Map(),
    added = [],
    chats = new Map(),
    changed = new Set()
  const check = (id) => requireThat(id === team, 'Workspace mismatch.', 403)
  function rows(kind, id) {
    check(id)
    if (!rowsByKind.has(kind)) rowsByKind.set(kind, [])
    return rowsByKind.get(kind)
  }
  function append(kind, id, payload) {
    rows(kind, id).push(payload)
    added.push({ kind, payload })
  }
  if (ledger) {
    const data = await client.query(
      "SELECT kind,payload FROM rescuedesk.events WHERE team=$1 AND kind<>'audit' ORDER BY seq",
      [team],
    )
    for (const { kind, payload } of data.rows) rows(kind, team).push(payload)
  }
  const staff = actor.demo
    ? ['Demo']
    : !ledger
      ? []
      : (
          await client.query(
            "SELECT login FROM rescuedesk.members WHERE team=$1 AND revoked_at IS NULL AND role<>'viewer' ORDER BY login",
            [team],
          )
        ).rows.map((r) => r.login)
  const ops = operations({ rows, append, clock, assignable: () => staff, transaction: (fn) => fn() })
  if (threads) {
    for (const row of (
      await client.query(
        'SELECT team,id,parcel,revision,body::text AS body,due FROM rescuedesk.threads WHERE team=$1 ORDER BY seq',
        [team],
      )
    ).rows)
      chats.set(row.id, row)
  }
  const list = (id) => {
    check(id)
    return [...chats.values()]
  }
  const inbox = conversations(
    {
      list,
      find: (id, key) => {
        check(id)
        return chats.get(key)
      },
      linked: (id, parcel) => list(id).find((c) => c.parcel === parcel),
      insert: (id, key, parcel, body) => {
        check(id)
        chats.set(key, { team, id: key, parcel, revision: 1, body })
        changed.add(key)
      },
      update: (body, id, key, revision) => {
        check(id)
        const current = chats.get(key)
        if (current?.revision !== revision) return 0
        chats.set(key, { ...current, body, revision: revision + 1 })
        changed.add(key)
        return 1
      },
      pending: (now) => list(team).filter((t) => t.due != null && Number(t.due) <= now),
    },
    ops.details,
    clock,
  )
  async function persist() {
    for (let i = 0; i < added.length; i += 500) {
      await client.query(
        `INSERT INTO rescuedesk.events(team,kind,payload)
       SELECT $1,x->>'kind',x->'payload' FROM jsonb_array_elements($2::jsonb) AS x`,
        [team, JSON.stringify(added.slice(i, i + 500))],
      )
    }
    if (changed.size) {
      const items = [...changed].map((key) => {
        const { id, parcel, revision, body } = chats.get(key)
        const record = JSON.parse(body)
        return { id, parcel, revision, body: record, due: dueAt(record) }
      })
      await client.query(
        `INSERT INTO rescuedesk.threads(team,id,parcel,revision,body,due)
       SELECT $1,id,parcel,revision,body,due FROM jsonb_to_recordset($2::jsonb) AS x(id uuid,parcel text,revision int,body jsonb,due bigint)
       ON CONFLICT(team,id) DO UPDATE SET revision=EXCLUDED.revision,body=EXCLUDED.body,due=EXCLUDED.due`,
        [team, JSON.stringify(items)],
      )
    }
  }
  return { ...ops, ...inbox, persist, append, hosted: true }
}
