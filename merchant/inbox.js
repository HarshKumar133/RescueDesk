import { nameOf, lead } from './intake.js'
import { affirmative, stopped } from '../src/nlu.js'
import { verificationReason } from '../src/safeguards.js'
import { say } from '../src/copy.js'
import { start, receive, tick, stamp } from '../src/agent.js'
import { operatorTurn } from '../src/operator.js'
import { languages } from '../src/copy.js'
import { seed, simulated, reasons, rowFor } from '../src/demo.js'
import { requireThat } from './ledger.js'

// No TMS client, tokens, phone numbers or real customer channel in the pilot.
// Versioned updates protect a human handoff from stale tabs and duplicate clicks.
export function trainingInbox(db, details, clock) {
  db.exec(`CREATE TABLE IF NOT EXISTS threads (
    team TEXT, id TEXT, parcel TEXT, revision INTEGER, body TEXT,
    PRIMARY KEY(team,id), UNIQUE(team,parcel)
  )`)
  const list = db.prepare('SELECT * FROM threads WHERE team=? ORDER BY rowid')
  const find = db.prepare('SELECT * FROM threads WHERE team=? AND id=?')
  const linked = db.prepare('SELECT * FROM threads WHERE team=? AND parcel=?')
  const insert = db.prepare('INSERT INTO threads VALUES(?,?,?,1,?)')
  const update = db.prepare(
    'UPDATE threads SET revision=revision+1,body=? WHERE team=? AND id=? AND revision=?',
  )
  return conversations(
    {
      list: (team) => list.all(team),
      find: (team, id) => find.get(team, id),
      linked: (team, parcel) => linked.get(team, parcel),
      insert: (...args) => insert.run(...args),
      update: (...args) => update.run(...args).changes,
      pending: (now) =>
        db
          .prepare(
            "SELECT * FROM threads WHERE json_extract(body,'$.status')='Waiting' AND coalesce(json_extract(body,'$.reminded'),json_extract(body,'$.created'))<=?",
          )
          .all(now - 1800000),
    },
    details,
    clock,
  )
}
export function conversations(repo, details, clock) {
  const unpack = (r) => ({ ...JSON.parse(r.body), revision: r.revision, parcel: r.parcel })
  const add = (a, c, parcel = null) => {
    repo.insert(a.team, c.id, parcel, JSON.stringify(c))
    return unpack(repo.find(a.team, c.id))
  }
  const write = (row, c) => {
    requireThat(
      repo.update(JSON.stringify(c), row.team, row.id, row.revision) === 1,
      'Conversation changed. Review the latest messages.',
      409,
    )
    return unpack(repo.find(row.team, row.id))
  }
  function enrich(a, row) {
    const c = unpack(row)
    const s = c.parcel ? details(a, c.parcel).shipment : null
    c.practice = true
    c.contactHeld = !!s && (s.lane !== 'Ready' || s.suppressed)
    c.carrierStatus = s?.status
    c.parcelVersion = s?.version
    c.assignee = s?.assignee
    c.permission = s?.consent
    c.escalateAt = s?.reviewAt || c.created + 3600000
    c.otherHuman = c.status === 'Human' && !!c.human && c.human !== nameOf(a)
    c.canRelease = !c.otherHuman || lead(a)
    return c
  }
  // Use persisted waiting/reminded states as a local, compare-and-swap timer.
  // This worker writes simulated events only. It never calls a provider.
  function advance() {
    const now = clock()
    const pending = repo.pending(now)
    for (const row of pending) {
      const c = JSON.parse(row.body)
      if (c.replied) continue
      if (
        row.parcel &&
        details({ team: row.team, role: 'viewer' }, row.parcel).shipment.lane !== 'Ready'
      ) {
        c.status = 'Needs ops'
        stamp(c, 'Reminder blocked by shipment state', now)
        write(row, c)
      } else if (tick(c, now, 1800000)) write(row, c)
    }
  }
  async function inbox(a) {
    if (a.demo && !repo.list(a.team).length) {
      const examples = await seed(clock())
      if (!repo.list(a.team).length) for (const c of examples) add(a, c)
    }
    return repo
      .list(a.team)
      .map((row) => {
        const c = JSON.parse(row.body)
        const { id, awb, name, brand, reason, status, lang, created, closed, outcome } = c
        return {
          id,
          awb,
          name,
          brand,
          reason,
          status,
          lang,
          created,
          closed,
          outcome,
          updated: c.events.at(-1).at,
          preview: c.events.findLast((e) => e.role !== 'system')?.text,
        }
      })
      .sort((a, b) => b.updated - a.updated)
  }
  function create(a, b) {
    requireThat(a.role !== 'viewer', 'Reviewer access required.', 403)
    requireThat(languages.includes(b.lang), 'Choose a language.')
    const count = repo.list(a.team).length
    let source
    if (b.parcel != null) {
      const parcel = details(a, b.parcel).shipment
      const existing = repo.linked(a.team, b.parcel)
      if (existing) return enrich(a, existing)
      requireThat(parcel.lane === 'Ready', 'This shipment needs review before rehearsal.', 409)
      source = rowFor(
        count,
        parcel.reason === 'Later delivery' ? 'FUTURE_DELIVERY_REQUESTED' : 'CUSTOMER_NOT_REACHABLE',
        b.lang,
        clock(),
      )
      source.awb = parcel.awb
      source.brand = parcel.carrier
      source.address = { city: parcel.zone || '—' }
      source.cod_amount = null
      source.attempted_at = new Date(parcel.at).toISOString()
      source.customer.name = 'Sample buyer ' + (count + 1)
    } else {
      requireThat(reasons.includes(b.reason), 'Choose a failure reason.')
      source = rowFor(count, b.reason, b.lang, clock())
    }
    requireThat(count < 500, 'Conversation limit reached.', 429)
    return add(a, start(source, clock()), b.parcel)
  }
  async function thread(a, id, mode, b) {
    const row = repo.find(a.team, id)
    requireThat(row, 'Conversation not found.', 404)
    if (!mode) return enrich(a, row)
    requireThat(a.role !== 'viewer', 'Reviewer access required.', 403)
    const optOut =
      mode === 'customer' && typeof b.text === 'string' && stopped(b.text.toLowerCase().trim())
    const context = enrich(a, row)
    requireThat(optOut || !context.contactHeld || mode === 'release', 'Contact paused for review.', 409)
    requireThat(
      optOut || row.revision === b.revision,
      'The thread changed. Check the latest reply.',
      409,
    )
    const c = JSON.parse(row.body)
    requireThat(!c.wrongRecipient || optOut, 'Verify the recipient before further contact.', 409)
    requireThat(c.events.length < 500 || optOut, 'Conversation limit reached.', 429)
    if (mode === 'customer' || mode === 'ops')
      requireThat(
        typeof b.text === 'string' && b.text.trim() && b.text.length <= 1200,
        'Enter a message of up to 1,200 characters.',
      )
    if (mode === 'language') {
      requireThat(
        languages.includes(b.lang) && !['Closed', 'Opted out'].includes(c.status),
        'Choose a language.',
      )
      c.lang = b.lang
      delete c.pending
      delete c.slot
      delete c.addr
      if (c.status === 'Confirming') c.status = 'Active'
      stamp(c, 'Language changed · ' + c.lang, clock())
      if (['Waiting', 'Active'].includes(c.status)) stamp(c, say(c, c.reason), clock(), 'agent')
    } else if (mode === 'customer') {
      const text = b.text.trim()
      if (
        !optOut &&
        c.pending &&
        row.parcel &&
        c.proposalRevision !== context.parcelVersion &&
        affirmative(text.toLowerCase())
      ) {
        delete c.pending
        delete c.slot
        delete c.addr
        c.status = 'Active'
        stamp(c, 'Shipment changed. Prior choice expired.', clock())
        stamp(c, say(c, 'redirect'), clock(), 'agent')
      } else if (
        !optOut &&
        !['Closed', 'Opted out'].includes(c.status) &&
        (verificationReason(text.toLowerCase()) === 'Wrong recipient' ||
          /never ordered|did not order|order nahi kiya|ऑर्डर नहीं किया|ஆர்டர் செய்யவில்லை/i.test(text))
      ) {
        c.status = 'Needs ops'
        c.wrongRecipient = true
        c.replied = true
        delete c.pending
        stamp(c, text, clock(), 'customer')
        stamp(c, 'Verify recipient and order before further contact', clock())
      } else await receive(c, text, simulated, undefined, clock())
    } else {
      requireThat(
        !context.otherHuman || (mode === 'release' && lead(a)),
        'Another operator owns this chat.',
        409,
      )
      requireThat(mode !== 'takeover' || c.status !== 'Human', 'Already assigned.', 409)

      operatorTurn(c, mode, mode === 'ops' ? b.text.trim() : '', (ok, status) =>
        requireThat(
          ok,
          status === 422
            ? 'Refunds and discounts cannot be promised.'
            : 'This action is no longer available.',
          status,
        ),
      )
      if (mode === 'takeover') c.human = nameOf(a)
      if (mode === 'release') delete c.human
    }
    if (c.pending && row.parcel) c.proposalRevision = context.parcelVersion
    else delete c.proposalRevision
    write(row, c)
    return enrich(a, repo.find(a.team, id))
  }
  return { inbox, create, thread, advance }
}
