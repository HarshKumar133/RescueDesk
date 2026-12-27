import { randomUUID } from 'node:crypto'
import { intake, lead, nameOf, reconcile } from './intake.js'
import { project, selected, measure, cohort } from './projection.js'
import { metrics, requireThat, timestamp, cleanRef } from './ledger.js'
export const decisions = ['Preventable', 'Unavoidable', 'Unknown', 'Escalated', 'Unreviewed']
// Operations run against a consistent workspace. The database adapter owns the commit.
export function operations({ rows, append, transaction, assignable, clock }) {
  const { history, apply, profiles, saveProfile } = intake({ rows, append, transaction, clock })
  function entries(a, now = clock()) {
    const records = history(a.team)
    const answers = rows('decisions_v2', a.team)
    const { valid, issues } = reconcile(records, new Map(answers.map((d) => [d.issue, d])))
    const work = rows('journal', a.team).map((r) => JSON.parse(r.body))
    const reviews = rows('reviews', a.team).map(({ parcel, operator, choice, stamp }) => ({
      parcel,
      operator,
      choice,
      stamp,
    }))
    const policies = new Map(
      rows('policies', a.team)
        .sort((x, y) => x.version - y.version)
        .map((r) => [r.carrier, JSON.parse(r.body)]),
    )
    return project({ records, valid, issues, work, reviews, policies, now })
  }
  const lanes = ['Ready', 'Review', 'Hold', 'Tracking', 'Expired', 'Closed']
  function snapshot(a, now = clock()) {
    return entries(a, now)
      .map((e) => e.case)
      .sort(
        (a, b) =>
          lanes.indexOf(a.lane) - lanes.indexOf(b.lane) ||
          (a.lane === 'Ready' ? a.deadline - b.deadline : b.at - a.at) ||
          a.parcel.localeCompare(b.parcel),
      )
  }
  function configure(a, b) {
    requireThat(lead(a), 'Supervisor access required.', 403)
    const minutes = Number(b.minutes),
      due = Number(b.due)
    requireThat(
      Number.isInteger(minutes) &&
        minutes >= 5 &&
        minutes <= 1440 &&
        Number.isInteger(due) &&
        due >= 1 &&
        due <= 180,
      'Use 5–1,440 minutes for freshness and 1–180 for review.',
    )
    requireThat(
      typeof b.carrier === 'string' && snapshot(a).some((c) => c.carrier === b.carrier),
      'Unknown courier.',
    )
    const version = 2 + rows('policies', a.team).filter((p) => p.carrier === b.carrier).length
    const rule = { version, minutes, due, source: nameOf(a), at: clock() }
    append('policies', a.team, { carrier: b.carrier, version, body: JSON.stringify(rule) })
    return rule
  }
  function dashboard(a, q = {}) {
    const now = clock(),
      cases = snapshot(a, now),
      matches = selected(cases, a, q, now)
    const trial = cohort(cases, now, q.campaign)
    const pages = Math.max(1, Math.ceil(matches.length / 25))
    const page = Math.min(pages, Math.max(1, parseInt(q.page) || 1))
    const groups = new Map()
    for (const c of cases) {
      if (!groups.has(c.carrier)) groups.set(c.carrier, [])
      groups.get(c.carrier).push(c)
    }
    return {
      cases: matches.slice(25 * (page - 1), 25 * page),
      now,
      total: matches.length,
      page,
      pages,
      summary: metrics(cases),
      carriers: Object.fromEntries([...groups].map(([name, group]) => [name, metrics(group)])),
      trial,
      shift: measure(cases, a, now, trial),
      rules: Object.fromEntries(cases.map((c) => [c.carrier, c.policy])),
      imports: rows('imports', a.team)
        .slice(-20)
        .reverse()
        .map(({ at, operator, added, skipped, rejected }) => ({
          at,
          operator,
          added,
          skipped,
          rejected,
        })),
    }
  }
  function details(a, parcel, review) {
    requireThat(typeof parcel === 'string', 'Missing shipment reference.')
    const row = entries(a).find((r) => r.case.parcel === parcel)
    requireThat(row, 'Shipment not found.', 404)
    const { case: s, ...data } = row
    if (review) {
      requireThat(a.role !== 'viewer', 'Reviewer access required.', 403)
      requireThat(decisions.includes(review.choice), 'Select a review label.')
      requireThat(
        s.version === review.version,
        'The case changed. Reopen the shipment before reviewing.',
        409,
      )
      requireThat(
        lead(a) || !s.assignee || s.assignee === nameOf(a),
        'Only the assignee or supervisor can label this case.',
        403,
      )
      append('reviews', a.team, {
        parcel,
        operator: nameOf(a),
        choice: review.choice,
        stamp: clock(),
        version: s.version,
      })
      return details(a, parcel)
    }
    return { shipment: s, ...data, staff: a.role === 'viewer' ? [] : assignable(a), operator: nameOf(a) }
  }
  function work(a, b) {
    requireThat(a.role !== 'viewer', 'Reviewer access required.', 403)
    return transaction(() => {
      const { shipment: c, staff, conflicts } = details(a, b.parcel)
      const now = clock(),
        operator = nameOf(a),
        type = b.type
      requireThat(
        b.version === c.version,
        'Case changed. Current assignee is ' +
          (c.assignee || 'unassigned') +
          '. Reopen for fresh evidence.',
        409,
      )
      requireThat(
        [
          'claim',
          'release',
          'handoff',
          'reassign',
          'portal',
          'accept',
          'edit',
          'dismiss',
          'resolve',
        ].includes(type),
        'Choose a supported action.',
      )
      requireThat(
        [
          'Shift review',
          'Dispatch verified',
          'Carrier contacted',
          'Buyer preference',
          'Duplicate',
          'Incorrect match',
          'Pending evidence',
          'Escalation',
          'End of shift',
          'Safety hold',
          'Shift coverage',
        ].includes(b.reason),
        'Select a reason.',
      )
      const entry = {
        id: randomUUID(),
        type,
        operator,
        at: now,
        logged: now,
        from: c.assignee,
        assignee: c.assignee,
        parcel: c.parcel,
        reason: b.reason,
        version: c.version,
        policy: c.policy.version,
        attempt: c.attempt,
        cutoff: c.deadline,
        consent: c.consent,
        lane: c.lane,
        source: c.sourceId,
      }
      if (type === 'resolve') {
        requireThat(lead(a), 'Supervisor access required.', 403)
        const conflict = conflicts.find((g) => g.issue === b.issue)
        requireThat(
          conflict?.variants.some((e) => e.hash === b.chosen),
          'Select evidence to retain.',
        )
        append('decisions_v2', a.team, {
          issue: b.issue,
          chosen: b.chosen,
          stamp: now,
          operator,
          reason: b.reason,
        })
        entry.issue = b.issue
        entry.chosen = b.chosen
        entry.evidence = conflict.variants.map((e) => ({
          key: e.hash,
          awb: e.awb,
          id: e.id,
          zone: e.zone,
          status: e.status,
          at: e.at,
          batch: e.meta.batch,
        }))
      } else {
        requireThat(c.lane !== 'Closed', 'This parcel has a final scan.', 409)
        if (type === 'claim') {
          requireThat(!c.assignee, 'Already claimed by ' + c.assignee, 409)
          entry.assignee = operator
        } else if (type === 'reassign') {
          requireThat(lead(a), 'Supervisor access required.', 403)
          requireThat(staff.includes(b.to), 'Choose an active team member.')
          entry.assignee = b.to
        } else {
          requireThat(c.assignee === operator, 'Claim this case first.', 403)
          if (type === 'release') entry.assignee = ''
          if (type === 'handoff') {
            requireThat(staff.includes(b.to) && b.to !== operator, 'Choose another active operator.')
            entry.assignee = b.to
          }
        }
        if (['accept', 'edit', 'dismiss'].includes(type)) {
          requireThat(
            type !== 'accept' || c.lane === 'Ready',
            'Eligibility changed. Verify the shipment again.',
            409,
          )
          entry.recommendation = c.proposal
          if (type === 'edit') {
            requireThat(
              [
                'Verify manifest',
                'Check buyer preference',
                'Escalate to supervisor',
                'Hold outreach',
              ].includes(b.replacement),
              'Select a revised recommendation.',
            )
            entry.replacement = b.replacement
          }
        }
        if (type === 'portal') {
          requireThat(
            [
              'requested',
              'buyer_request',
              'verify',
              'contact',
              'dispute',
              'opt_out',
              'complaint',
            ].includes(b.action),
            'Select a portal activity.',
          )
          requireThat(
            typeof b.evidence === 'string' && cleanRef.test(b.evidence) && !/^\d{10}$/.test(b.evidence),
            'Enter an opaque evidence reference.',
          )
          requireThat(
            !rows('journal', a.team).some(
              (r) => r.parcel === b.parcel && JSON.parse(r.body).evidence_ref === b.evidence,
            ),
            'This evidence has already been recorded.',
            409,
          )
          if (['contact', 'requested'].includes(b.action))
            requireThat(
              c.lane === 'Ready' && !c.suppressed,
              'This case is held. Check the latest carrier evidence.',
              409,
            )
          entry.at = timestamp(b.occurred_at)
          requireThat(
            entry.at >= c.firstFailure && entry.at <= now,
            'Use an activity time between the failed scan and now.',
          )
          entry.action = b.action
          entry.evidence_ref = b.evidence
          if (b.cost != null && b.cost !== '') {
            requireThat(/^\d{1,6}(\.\d{1,2})?$/.test(b.cost), 'Use a nonnegative amount in rupees.')
            entry.paise = Math.round(Number(b.cost) * 100)
          }
          if (b.seconds != null && b.seconds !== '') {
            requireThat(/^\d{1,6}$/.test(b.seconds), 'Use whole staff seconds.')
            entry.seconds = Number(b.seconds)
          }
        }
      }
      entry.follow = timestamp(b.follow)
      requireThat(entry.follow > now, 'Set a future follow-up time.')
      append('journal', a.team, { parcel: c.parcel, id: entry.id, body: JSON.stringify(entry) })
      return { ok: true }
    })
  }
  return {
    apply,
    dashboard,
    details,
    snapshot,
    profiles,
    saveProfile,
    configure,
    work,
    exportRows: (a, q) => selected(snapshot(a), a, q, clock()),
  }
}
