import { summarize, metrics } from './ledger.js'
import { parcelKey, digest, groupBy, nameOf } from './intake.js'

const final = new Set(['lost', 'cancelled', 'delivered', 'returned'])
const contact = (e) =>
  e.recipient_ref
    ? JSON.stringify([e.sender_ref || 'merchant', e.purpose || 'delivery', e.recipient_ref])
    : null
const last = (rows, key) => rows.findLast((e) => e[key] !== undefined)?.[key]
export const defaultPolicy = { version: 1, minutes: 240, due: 30, source: 'Local default' }
const safeEvent = ({ recipient_ref, household_ref_if_approved, tenant_ref, sender_ref, ...e }) => e
export function project({ records, valid, issues, work, reviews, policies, now }) {
  const scans = groupBy(valid, parcelKey),
    logs = groupBy(work, (e) => e.parcel),
    ratings = groupBy(reviews, (e) => e.parcel)
  const byParcel = groupBy(records, parcelKey)
  const blocked = new Set()
  for (const [id, events] of byParcel) {
    if (
      events.some((e) => e.action === 'opt_out' || ['no', 'withdrawn'].includes(e.consent)) ||
      logs.get(id)?.some((e) => e.action === 'opt_out')
    )
      for (const e of events) if (contact(e)) blocked.add(contact(e))
  }
  // Repeat buyers must stay in one arm. Keep tokens inside this projection.
  const unit = (e) => JSON.stringify([e.campaign || 'Default', e.household_ref_if_approved])
  const assignments = groupBy(
    valid.filter((e) => e.kind === 'trial' && e.household_ref_if_approved),
    unit,
  )
  const mixed = new Set(
    [...assignments].filter(([, rows]) => new Set(rows.map((e) => e.arm)).size > 1).map(([id]) => id),
  )
  const cases = []
  for (const [parcel, raw] of byParcel) {
    const all = (scans.get(parcel) || []).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
    const journal = logs.get(parcel) || [],
      notes = ratings.get(parcel) || []
    const latest = notes.at(-1),
      agent = journal.at(-1)
    const conflicts = issues.get(parcel) || []
    const carrier = raw[0].carrier,
      awb = raw[0].awb
    const policy = policies.get(carrier) || defaultPolicy
    const events = all.filter(
      (e) => e.kind === 'scan' || (e.kind === 'shipment' && e.status !== 'unknown'),
    )
    const base = all.find((e) => e.kind === 'shipment')
    const fallback = {
      awb,
      carrier,
      status: 'unknown',
      id: 'unverified',
      at: Math.max(...raw.map((e) => e.at)),
    }
    const observed = events.at(-1) || base || fallback
    const failure = events.findLast((e) => e.status === 'failed')
    const assigned = all.find((e) => e.kind === 'trial')
    const trace = all.filter((e) => e.kind === 'action')
    const portal = journal.filter((e) => e.type === 'portal')
    const actions = [...trace, ...portal].sort((a, b) => a.at - b.at)
    const s = summarize(
      events.length
        ? events.map((e) => ({
            ...e,
            payment_type: e.payment_type || base?.payment_type,
            zone: e.zone || base?.zone,
          }))
        : [fallback],
      now,
    )
    const accepted = events.find((e) => e.status === 'accepted' && e.at >= s.firstFailure)
    const attempted = events.find((e) => e.status === 'attempted' && e.at >= s.firstFailure)
    const attemptEnd =
      attempted &&
      events.find(
        (e) =>
          e.at >= attempted.at && (final.has(e.status) || ['failed', 'returning'].includes(e.status)),
      )
    const receipt = trace.find(
      (e) =>
        e.action === 'message_delivered' &&
        e.actor_type === 'provider' &&
        e.evidence_ref &&
        e.at >= Math.max(assigned?.at || 0, s.firstFailure),
    )
    const signal = actions.filter(
      (e) => e.action === 'contact' || e.action?.startsWith('message_') || e.action === 'replied',
    )
    const outbound = signal.filter((e) => ['contact', 'message_sent'].includes(e.action))
    const other =
      signal.some((e) => ['carrier', 'courier'].includes(e.actor_type)) ||
      s.contact_owner === 'carrier' ||
      failure?.outreach === 'active'
    const suppressed =
      raw.some(
        (e) =>
          blocked.has(contact(e)) || e.action === 'opt_out' || ['no', 'withdrawn'].includes(e.consent),
      ) || portal.some((e) => e.action === 'opt_out')
    const risk =
      all.some((e) => e.risk && e.risk !== 'normal') || actions.some((e) => e.action === 'dispute')
    const priorAction = actions.some((e) => ['accepted', 'attempted'].includes(e.action))
    const requested = priorAction || actions.some((e) => ['requested', 'reattempt'].includes(e.action))
    const invalidAssignment =
      !!assigned &&
      (mixed.has(unit(assigned)) ||
        actions.some(
          (e) =>
            ['requested', 'reattempt', 'message_sent', 'contact'].includes(e.action) &&
            e.at < assigned.at,
        ) ||
        events.some(
          (e) => ['requested', 'accepted', 'attempted'].includes(e.status) && e.at < assigned.at,
        ))
    const stale = now - observed.at >= policy.minutes * 60000
    const hold = (lane, message) => {
      s.lane = lane
      s.guidance = message
    }
    s.arm = assigned?.arm || s.arm
    if (
      conflicts.length ||
      new Set(all.map((e) => e.arm).filter(Boolean)).size > 1 ||
      new Set(all.map((e) => e.order_ref).filter(Boolean)).size > 1
    ) {
      s.conflict = true
      s.status = 'unknown'
      hold('Review', 'Contradictory records. Verify the source with a supervisor.')
    }
    if (s.lane !== 'Closed' && !s.conflict) {
      if (suppressed) hold('Hold', 'Contact suppressed. Do not contact this buyer.')
      else if (risk) hold('Hold', 'Risk or dispute flagged. Verify with a supervisor.')
      else if (invalidAssignment)
        hold('Review', 'Verify assignment timing and repeat buyer group with the supervisor.')
      else if (s.arm === 'control') hold('Hold', 'Control shipment. Keep existing handling unchanged.')
      else if (priorAction && s.status === 'failed')
        hold('Tracking', 'Prior retry activity reported. Obtain the carrier scan before another action.')
      else if (requested && s.status === 'failed')
        hold(
          'Tracking',
          'Portal request reported. Check the carrier for acceptance before another action.',
        )
      else if (other && s.status === 'failed')
        hold('Hold', 'Courier owns contact or has already reached out. Confirm their response.')
      else if (s.lane === 'Ready' && signal.length)
        hold('Hold', 'Outreach already recorded. Check the existing conversation.')
      else if (s.lane === 'Ready' && failure.outreach !== 'none')
        hold('Review', 'Confirm whether the courier has already contacted the buyer.')
      else if (s.lane === 'Ready' && stale)
        hold('Review', 'Stale scan. Obtain a fresh carrier status and cutoff.')
      else if (
        s.lane === 'Ready' &&
        (!failure.consent_ref || !failure.sender_ref || !failure.recipient_ref)
      )
        hold('Review', 'Verify sender, anonymous buyer and permission references on the failure record.')
    }
    const unresolved = s.lane !== 'Closed'
    const reviewAt = unresolved
      ? agent?.follow ||
        last(all, 'follow_up_at') ||
        Math.min(s.deadline || Infinity, (observed.meta?.at || observed.at) + policy.due * 60000)
      : null
    const financial = [...all.filter((e) => ['scan', 'action'].includes(e.kind)), ...portal]
    const billing = financial.filter((e) => e.evidence_ref).map((e) => e.evidence_ref)
    const duplicateCost = new Set(billing).size !== billing.length
    const source = observed.meta || {}
    const lastScan = observed.received_at || source.at
    const permission = suppressed ? 'withdrawn' : s.consent || assigned?.consent || 'unknown'
    const late =
      !!failure &&
      !!s.deadline &&
      s.deadline <= now &&
      ![...events, ...actions].some((e) =>
        ['requested', 'accepted', 'attempted', 'delivered'].includes(e.status) ||
        ['requested', 'reattempt'].includes(e.action)
          ? e.at >= failure.at && e.at <= s.deadline
          : false,
      )
    const preference = actions.findLast((e) => e.action === 'buyer_request')
    const request = actions.findLast((e) => e.action === 'reattempt' || e.action === 'requested')
    const decision = journal.findLast((e) => ['accept', 'edit', 'dismiss'].includes(e.type))
    const details = {
      ...s,
      finalAt: events.find((e) => final.has(e.status))?.at,
      parcel,
      order: base?.order_ref,
      zone: s.zone || base?.zone,
      originalReason: failure?.originalReason,
      source,
      sourceId: observed.id,
      received: lastScan,
      lag: lastScan == null ? null : Math.round((lastScan - observed.at) / 60000),
      policy,
      stale,
      consent: permission,
      suppressed,
      other,
      late,
      activeContact: !!signal.length,
      assignee: agent?.assignee || '',
      reviewAt,
      overdue: unresolved && reviewAt <= now,
      waiting:
        unresolved && (s.lane === 'Tracking' || s.status === 'accepted' || s.status === 'requested'),
      requested: requested || events.some((e) => e.status === 'requested'),
      pendingAttempt: !!accepted && !attempted,
      confirmedRetry: !!accepted,
      acceptedAt: accepted?.at,
      attemptedAt: attempted?.at,
      completedRetry: !!attemptEnd && !s.conflict,
      nextDelivered: attemptEnd?.status === 'delivered' && !s.conflict,
      reached: receipt?.at,
      contacted: outbound.length,
      signals: [...new Set(actions.map((e) => e.action))],
      invalidAssignment,
      buyerRequest: preference?.evidence_ref,
      request: request?.evidence_ref,
      latestDecision: decision?.type,
      approvedBy: decision?.type === 'accept' ? decision.operator : null,
      proposal: s.lane === 'Ready' ? 'Verify the next available slot with dispatch' : s.guidance,
      paise: duplicateCost ? 0 : financial.reduce((n, e) => n + (e.paise ?? 0), 0),
      seconds: financial.reduce((n, e) => n + (e.seconds ?? 0), 0),
      priced:
        !!financial.length &&
        !duplicateCost &&
        !conflicts.length &&
        financial.every((e) => e.paise != null),
      timed: !!financial.length && !conflicts.length && financial.every((e) => e.seconds != null),
      duplicateCost,
      decision: latest?.choice || 'Unreviewed',
      operator: latest?.operator,
      version: digest([
        parcel,
        all.map((e) => e.hash),
        conflicts.map((i) => i.issue),
        journal.length,
        agent?.id,
        notes.length,
        policy.version,
        s.lane,
        permission,
      ]),
      carrierEvidence: events.length > 0,
      confirmedFinal: !unresolved,
      trial: assigned
        ? {
            at: assigned.at,
            campaign: assigned.campaign,
            end: assigned.observation_end_at,
            policy: assigned.policy_version,
            rule: assigned.eligibility_rule_version,
          }
        : null,
    }
    cases.push({
      case: details,
      scans: all.map(safeEvent),
      reviews: notes,
      journal,
      conflicts: conflicts.map((g) => ({ ...g, variants: g.variants.map(safeEvent) })),
    })
  }
  return cases
}
export function matches(c, key, actor, now) {
  const open = c.lane !== 'Closed'
  const flags = {
    mine: open && c.assignee === nameOf(actor),
    unassigned: open && !c.assignee,
    due: open && c.deadline > now && c.deadline - now <= c.policy.due * 60000,
    waiting: c.waiting,
    verify: c.lane === 'Review' || c.lane === 'Hold',
    late: c.late,
    other: c.other,
    pending: c.pendingAttempt,
    conflict: c.conflict,
    cost: !c.priced || !c.timed,
    overdue: c.overdue,
    stale: open && c.stale,
    open,
    delivered: c.status === 'delivered',
    returned: c.status === 'returned',
  }
  return !key || flags[key] === true
}
export function selected(cases, actor, q, now) {
  return cases.filter(
    (c) =>
      matches(c, q.bucket, actor, now) &&
      (!q.lane || q.lane === c.lane) &&
      (!q.carrier || q.carrier === c.carrier) &&
      (!q.decision || q.decision === c.decision) &&
      (!q.q ||
        [c.awb, c.carrier, c.assignee, c.order, c.reason, c.zone, c.originalReason]
          .join(' ')
          .toLowerCase()
          .includes(q.q.toLowerCase())),
  )
}
export { economics } from './ledger.js'
// Wilson limits for an arm. Combine distances with Newcombe's unpooled method.
function limits(m) {
  const n = m.total,
    rate = m.outcomes.returned / n,
    z = 1.96
  const center = (rate + (z * z) / (2 * n)) / (1 + (z * z) / n)
  const half = (z * Math.sqrt((rate * (1 - rate)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n)
  return { rate, lower: rate - center + half, upper: center + half - rate }
}
export function cohort(cases, now, requested) {
  const assigned = cases.filter((c) => c.arm)
  const label = (c) => c.trial?.campaign || 'Default'
  const campaigns = [...new Set(assigned.map(label))].sort()
  const campaign = campaigns.includes(requested) ? requested : campaigns[0]
  const members = assigned.filter((c) => label(c) === campaign)
  const mature = members.length > 0 && members.every((c) => c.trial?.end && c.trial.end <= now)
  // All assigned shipments stay in the comparison, including late or missing final scans.
  const frozen = members.map((c) =>
    c.trial?.end && c.finalAt > c.trial.end ? { ...c, lane: 'Review', status: 'unknown' } : c,
  )
  const arm = (key) => {
    const rows = frozen.filter((c) => c.arm === key)
    const observed = rows.filter((c) => c.reached != null && (!c.trial?.end || c.reached <= c.trial.end))
    const m = metrics(rows)
    return {
      ...m,
      reach: observed.length
        ? observed.filter((c) => c.reached - c.firstFailure <= 1800000).length
        : null,
    }
  }
  const assisted = arm('assisted'),
    control = arm('control')
  let interval = null
  if (assisted.total && control.total) {
    const a = limits(assisted),
      b = limits(control),
      delta = b.rate - a.rate
    interval = [delta - Math.hypot(b.lower, a.upper), delta + Math.hypot(b.upper, a.lower)]
  }
  return {
    campaigns,
    campaign,
    mature,
    interval,
    assisted,
    control,
    assignmentIssues: members.filter((c) => c.invalidAssignment).length,
  }
}
export function measure(cases, actor, now, trial = cohort(cases, now)) {
  const count = (fn) => cases.filter(fn).length
  const buckets = Object.fromEntries(
    [
      'mine',
      'unassigned',
      'due',
      'waiting',
      'verify',
      'late',
      'other',
      'pending',
      'conflict',
      'cost',
      'overdue',
      'stale',
      'open',
      'returned',
      'delivered',
    ].map((k) => [k, count((c) => matches(c, k, actor, now))]),
  )
  const { assisted: a, control: b } = trial
  const reach30 = a.reach == null && b.reach == null ? null : (a.reach || 0) + (b.reach || 0)
  const receipts = count((c) => c.reached != null)
  const minutes = cases
    .filter((c) => c.acceptedAt && c.firstFailure)
    .map((c) => (c.acceptedAt - c.firstFailure) / 60000)
    .sort((a, b) => a - b)
  const quantile = (p) =>
    minutes.length ? Math.round(minutes[Math.ceil(minutes.length * p) - 1]) : null
  const unknown = (m) => m.total - m.lanes.Closed
  let bounds = null
  if (a.total && b.total)
    bounds = [
      b.outcomes.returned / b.total - (a.outcomes.returned + unknown(a)) / a.total,
      (b.outcomes.returned + unknown(b)) / b.total - a.outcomes.returned / a.total,
    ]
  return {
    buckets,
    receipts,
    reach30,
    assigned: a.total + b.total,
    median: quantile(0.5),
    p90: quantile(0.9),
    retries: count((c) => c.completedRetry),
    success: count((c) => c.nextDelivered),
    bounds,
    signals: Object.fromEntries(
      [
        'message_sent',
        'message_accepted',
        'message_delivered',
        'message_failed',
        'replied',
        'complaint',
        'opt_out',
      ].map((key) => [key, count((c) => c.signals.includes(key))]),
    ),
    unassignedArm: cases.length - a.total - b.total,
    unattempted: count((c) => c.requested && !c.attemptedAt),
    oldest: cases.reduce(
      (m, c) => (c.lane !== 'Closed' ? Math.max(m, now - (c.firstFailure || c.at)) : m),
      0,
    ),
    extraContacts: count((c) => c.contacted > 1),
  }
}
