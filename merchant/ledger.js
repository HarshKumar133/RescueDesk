// Only allow operational metadata. Reject unknown columns rather than storing raw exports.
export class Problem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export function requireThat(value, message, status) {
  if (!value) throw new Problem(message, status)
}
export const aliases = {
  shipment_ref: 'awb',
  waybill: 'awb',
  tracking_number: 'awb',
  courier: 'carrier',
  shipment_status: 'status',
  event_type: 'status',
  updated_at: 'occurred_at',
  scan_time: 'occurred_at',
  attempt: 'attempt_no',
  source_event_id: 'event_id',
  ndr_reason: 'reason_code',
  reason: 'reason_code',
  action_by: 'deadline_at',
  cutoff: 'deadline_at',
  service_zone: 'zone',
  payment_mode: 'payment_type',
  consent_status: 'consent',
  owner: 'contact_owner',
  allowed_action: 'available_actions',
  cost_inr: 'billed_inr',
}
export const fields =
  'carrier awb event_id occurred_at status reason_code attempt_no deadline_at payment_type consent contact_owner available_actions zone billed_inr staff_seconds arm received_at order_ref tenant_ref dispatched_at final_status final_at action_ref actor_type channel action requested_at accepted_at executed_at evidence_ref assigned_at household_ref_if_approved eligibility_rule_version policy_version currency risk outreach recipient_ref sender_ref purpose consent_ref campaign follow_up_at observation_end_at'.split(
    ' ',
  )
export const word = (s) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
const statuses = {
  ndr: 'failed',
  failed: 'failed',
  undelivered: 'failed',
  delivery_failed: 'failed',
  unsuccessful: 'failed',
  reattempt_requested: 'requested',
  requested: 'requested',
  accepted: 'accepted',
  reattempt_scheduled: 'accepted',
  attempted: 'attempted',
  out_for_delivery: 'attempted',
  delivered: 'delivered',
  rto_initiated: 'returning',
  returning: 'returning',
  rto_received: 'returned',
  returned: 'returned',
  rto_delivered: 'returned',
  cancelled: 'cancelled',
  lost: 'lost',
  unknown: 'unknown',
}
const reasons = {
  unreachable: 'Unreachable',
  customer_not_reachable: 'Unreachable',
  unavailable: 'Unreachable',
  future_delivery_requested: 'Later delivery',
  reschedule: 'Later delivery',
  later_delivery: 'Later delivery',
  address_issue: 'Address issue',
  incorrect_address: 'Address issue',
  cod_not_ready: 'Cash unavailable',
  customer_refused: 'Refused',
  refused: 'Refused',
  other: 'Other',
}
export const labels = {
  failed: 'Delivery failed',
  requested: 'Retry requested',
  accepted: 'Retry accepted',
  attempted: 'On route',
  delivered: 'Delivered',
  returning: 'Return started',
  returned: 'Returned',
  cancelled: 'Cancelled',
  lost: 'Lost',
  unknown: 'Unknown',
}
const final = new Set(['delivered', 'returned', 'lost', 'cancelled'])
export function table(input) {
  requireThat(typeof input === 'string' && input.length <= 2_000_000, 'Use a UTF-8 CSV up to 2 MB.')
  const text = input.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n') + '\n'
  const rows = []
  let row = [],
    cell = '',
    quoted = false,
    closed = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i + 1] === '"') {
        cell += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (ch === ',' || ch === '\n') {
      row.push(cell.trim())
      cell = ''
      closed = false
      requireThat(row.length <= fields.length, 'Too many columns. Use the redacted export templates.')
      if (ch === '\n') {
        if (row.some(Boolean)) rows.push(row)
        row = []
      }
    } else if (ch === '"' && !cell && !closed) quoted = true
    else {
      requireThat(!closed && ch !== '"', 'Check quotes in row ' + (rows.length + 1))
      cell += ch
    }
    requireThat(cell.length <= 128, 'Fields must be at most 128 characters.')
  }
  requireThat(
    !quoted && rows.length >= 2 && rows.length <= 5001,
    'Check CSV quotes and include 1–5,000 data rows.',
  )
  return rows
}
export const cleanRef = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
export function timestamp(value) {
  requireThat(typeof value === 'string', 'A valid date and time are required.')
  const match = value.match(
    /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/,
  )
  requireThat(
    match &&
      Number.isFinite(Date.parse(value)) &&
      new Date(match[1]).toISOString().slice(0, 10) === match[1],
    'Use an ISO date with time and offset, such as 2026-12-21T10:30:00+05:30.',
  )
  return Date.parse(value)
}
function parseRow(r, now, zone) {
  const base = r.assigned_at ? 'trial' : r.action_ref ? 'action' : r.dispatched_at ? 'shipment' : 'scan'
  for (const [key, value] of Object.entries(r)) {
    if (!value) continue
    if (key.endsWith('_at')) {
      if (zone !== 'offset' && !/(Z|[+-]\d\d:\d\d)$/.test(value))
        r[key] = value.replace(' ', 'T') + (zone === 'IST' ? '+05:30' : 'Z')
      const time = timestamp(r[key])
      if (!['deadline_at', 'follow_up_at', 'observation_end_at'].includes(key))
        requireThat(time <= now + 60000, 'A record time cannot be in the future.')
    } else if (
      key.endsWith('_ref') ||
      ['household_ref_if_approved', 'eligibility_rule_version', 'policy_version', 'campaign'].includes(
        key,
      )
    )
      requireThat(cleanRef.test(value) && !/^\d{10}$/.test(value), 'Use opaque references only.')
  }
  requireThat(!r.currency || r.currency === 'INR', 'Currency must be INR.')
  if (base === 'shipment') {
    requireThat(r.order_ref, 'Supply the opaque order reference.')
    r.status = r.final_status || 'unknown'
    if (word(r.status) !== 'unknown')
      requireThat(
        final.has(statuses[word(r.status)]) && r.final_at,
        'Supply final status and time together.',
      )
    if (r.final_at)
      requireThat(
        final.has(statuses[word(r.status)]) && timestamp(r.final_at) >= timestamp(r.dispatched_at),
        'Final scan precedes dispatch.',
      )
    r.occurred_at = r.final_at || r.dispatched_at
    r.event_id = 'shipment_' + r.awb.toUpperCase() + (r.final_at ? '_final' : '')
  }
  if (base === 'action') {
    requireThat(r.requested_at && r.action, 'Missing action or request time.')
    r.occurred_at = r.requested_at
    r.event_id = 'action_' + r.action_ref
    r.status = 'unknown'
    const times = [r.requested_at, r.accepted_at, r.executed_at].filter(Boolean).map(timestamp)
    requireThat(
      times.every((n, i) => !i || n >= times[i - 1]),
      'Action times must follow request order.',
    )
  }
  if (base === 'trial') {
    requireThat(
      r.arm && r.eligibility_rule_version && r.policy_version,
      'Supply arm and both rule versions.',
    )
    if (r.observation_end_at)
      requireThat(
        timestamp(r.observation_end_at) > timestamp(r.assigned_at),
        'Observation must end after assignment.',
      )
    r.occurred_at = r.assigned_at
    r.event_id = 'trial_' + r.awb.toUpperCase()
    r.status = 'unknown'
  }
  const carrier = r.carrier?.toLowerCase(),
    awb = r.awb?.toUpperCase()
  requireThat(
    /^[a-z0-9][a-z0-9 ._-]{0,34}$/.test(carrier || '') &&
      cleanRef.test(awb || '') &&
      !/^\d{10}$/.test(awb),
    'Invalid carrier or shipment reference.',
  )
  const status = Object.hasOwn(statuses, word(r.status)) ? statuses[word(r.status)] : null
  requireThat(status, 'Unknown status. Check the template values.')
  const at = timestamp(r.occurred_at)
  requireThat(at <= now + 60000, 'A scan cannot be in the future.')
  const id = r.event_id || awb + '_' + at + '_' + status
  requireThat(
    base !== 'scan' || !r.event_id || (cleanRef.test(r.event_id) && !/^\d{10}$/.test(r.event_id)),
    'Invalid event reference.',
  )
  const event = { carrier, awb, id, status, at }
  event.kind = base
  if (!r.event_id) event.fallback = true
  for (const k of [
    'observation_end_at',
    'received_at',
    'dispatched_at',
    'accepted_at',
    'executed_at',
    'follow_up_at',
  ])
    if (r[k]) event[k] = timestamp(r[k])
  if (event.received_at) requireThat(event.received_at >= at, 'Receipt precedes occurrence.')
  for (const k of [
    'order_ref',
    'tenant_ref',
    'evidence_ref',
    'action_ref',
    'recipient_ref',
    'sender_ref',
    'consent_ref',
    'household_ref_if_approved',
    'eligibility_rule_version',
    'policy_version',
    'campaign',
  ])
    if (r[k]) event[k] = r[k]
  if (r.reason_code) {
    requireThat(/^[A-Za-z][A-Za-z0-9_ -]{0,39}$/.test(r.reason_code), 'Use an operational reason code.')
    event.originalReason = r.reason_code
  }
  function select(key, values) {
    if (!r[key]) return
    const v = word(r[key])
    requireThat(values.includes(v), 'Invalid ' + key + '. Choose ' + values.join(', ') + '.')
    event[key] = v
  }
  select('action', [
    'reattempt',
    'requested',
    'contact',
    'message_sent',
    'message_accepted',
    'message_delivered',
    'message_failed',
    'replied',
    'opt_out',
    'complaint',
    'verify',
    'dispute',
    'buyer_request',
    'accepted',
    'attempted',
  ])
  select('actor_type', [
    'courier',
    'carrier',
    'operator',
    'merchant',
    'provider',
    'customer',
    'system',
    'agent',
  ])
  select('channel', ['portal', 'whatsapp', 'phone', 'sms', 'chat', 'app', 'email', 'tms', 'manual'])
  select('risk', ['high', 'disputed', 'normal', 'unknown'])
  select('purpose', ['delivery', 'support'])
  select('outreach', ['active', 'none', 'unknown'])
  select('payment_type', ['cod', 'prepaid', 'unknown'])
  select('consent', ['yes', 'no', 'unknown', 'withdrawn'])
  select('contact_owner', ['merchant', 'carrier', 'unknown'])
  select('available_actions', ['reattempt', 'none', 'unknown'])
  select('arm', ['control', 'assisted'])
  if (r.reason_code)
    event.reason = Object.hasOwn(reasons, word(r.reason_code)) ? reasons[word(r.reason_code)] : 'Other'
  if (r.zone) {
    requireThat(/^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,25}$/.test(r.zone), 'Use a short zone code.')
    event.zone = r.zone
  }
  if (r.deadline_at) event.deadline = timestamp(r.deadline_at)
  if (r.attempt_no) {
    requireThat(/^[1-9]\d?$/.test(r.attempt_no), 'Attempt must be between 1 and 99.')
    event.attempt = +r.attempt_no
  }
  if (r.billed_inr) {
    requireThat(/^\d{1,6}(\.\d{1,2})?$/.test(r.billed_inr), 'Use a nonnegative amount in rupees.')
    event.paise = Math.round(+r.billed_inr * 100)
  }
  if (r.staff_seconds) {
    requireThat(/^\d{1,6}$/.test(r.staff_seconds), 'Use whole staff seconds.')
    event.seconds = +r.staff_seconds
  }
  return event
}
export function parseCSV(input, now = Date.now(), zone = 'offset') {
  requireThat(['offset', 'IST', 'UTC'].includes(zone), 'Confirm the source time zone.')
  requireThat(
    typeof input === 'string' &&
      !/[\u0000\ufffd]/.test(input) &&
      new TextEncoder().encode(input).length <= 2000000,
    'Use a valid UTF-8 file of 2 MB or less.',
  )
  const [head, ...rows] = table(input)
  const keys = head.map((k) => (Object.hasOwn(aliases, word(k)) ? aliases[word(k)] : word(k)))
  requireThat(
    keys.every((k) => fields.includes(k)) && new Set(keys).size === keys.length,
    'Unexpected or duplicate headers. Only use template columns. Remove names, phone numbers, addresses and free text.',
  )
  const required = keys.includes('assigned_at')
    ? ['awb', 'assigned_at', 'arm']
    : keys.includes('action_ref')
      ? ['awb', 'action_ref', 'requested_at']
      : keys.includes('dispatched_at')
        ? ['awb', 'carrier', 'order_ref', 'dispatched_at']
        : ['awb', 'status', 'occurred_at']
  for (const k of required) requireThat(keys.includes(k), 'Missing column for ' + k + '.')
  const events = [],
    rejected = []
  for (const [i, row] of rows.entries()) {
    try {
      requireThat(row.length === keys.length, 'Column count differs from header.')
      const r = Object.fromEntries(keys.map((k, j) => [k, row[j]]))
      requireThat(
        required.every((key) => r[key]),
        'A required field is empty.',
      )
      if (!r.carrier) r.carrier = 'UNMAPPED'
      events.push({ ...parseRow(r, now, zone), row: i + 2 })
    } catch (e) {
      if (!(e instanceof Problem)) throw e
      rejected.push({ row: i + 2, message: e.message })
    }
  }
  return { events, rejected }
}
function lane(s, now) {
  if (s.conflict) return ['Review', 'Conflicting scans. Verify with the carrier.']
  if (final.has(s.status)) return ['Closed', labels[s.status] + ' confirmed by final scan.']
  if (s.status === 'unknown') return ['Review', 'Confirm the current shipment state.']
  if (s.status === 'returning')
    return ['Tracking', 'Return started. Check the receipt scan before counting a return.']
  if (s.status !== 'failed')
    return ['Tracking', 'Wait for the next carrier scan. Do not request another retry.']
  if (s.consent === 'no' || s.consent === 'withdrawn')
    return ['Hold', 'Contact declined. Suppress outreach.']
  if (s.contact_owner === 'carrier')
    return ['Hold', 'Courier owns contact. Check their response before intervening.']
  if (!s.deadline) return ['Review', 'Ask dispatch for a verified cutoff.']
  if (s.deadline <= s.at) return ['Review', 'Cutoff predates the failure. Verify the source timestamps.']
  if (s.deadline <= now) return ['Expired', 'Cutoff passed. Confirm the manifest with dispatch.']
  if (s.arm === 'control') return ['Hold', 'Control group. Keep existing handling unchanged.']
  if (
    s.attempt !== 1 ||
    s.previousRetry ||
    s.payment_type !== 'cod' ||
    !['Unreachable', 'Later delivery'].includes(s.reason)
  )
    return ['Review', 'Outside the first-attempt COD scheduling pilot. Refer to a supervisor.']
  if (s.available_actions !== 'reattempt' || s.consent !== 'yes' || s.contact_owner !== 'merchant')
    return ['Review', 'Verify merchant contact ownership, permission and carrier action.']
  return ['Ready', 'Check availability with dispatch before requesting a retry in the carrier portal.']
}
export function summarize(history, now = Date.now()) {
  const events = [...history].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  const last = events.at(-1)
  const s = {
    awb: last.awb,
    carrier: last.carrier,
    status: last.status,
    at: last.at,
    scans: events.length,
    paise: 0,
    seconds: 0,
    priced: true,
    timed: true,
  }
  const finals = events.filter((e) => final.has(e.status))
  if (finals.length) s.status = finals.at(-1).status
  const failures = events.filter((e) => e.status === 'failed')
  s.firstFailure = failures[0]?.at
  s.previousRetry = events.some((e) => ['accepted', 'attempted', 'requested'].includes(e.status))
  s.arm = events.find((e) => e.arm)?.arm
  for (const e of events) {
    if (e.status === 'failed') {
      // A new failed attempt needs fresh eligibility evidence.
      for (const k of ['deadline', 'attempt', 'reason', 'consent', 'contact_owner', 'available_actions'])
        delete s[k]
    }
    for (const key of [
      'deadline',
      'attempt',
      'reason',
      'consent',
      'contact_owner',
      'available_actions',
      'zone',
      'payment_type',
    ]) {
      if (e[key] !== undefined) s[key] = e[key]
    }
    if (e.paise === undefined) s.priced = false
    else s.paise += e.paise
    if (e.seconds === undefined) s.timed = false
    else s.seconds += e.seconds
  }
  if (events.some((e) => ['withdrawn', 'no'].includes(e.consent))) s.consent = 'withdrawn'
  s.conflict =
    new Set(finals.map((e) => e.status)).size > 1 ||
    (finals.length > 0 && !final.has(last.status)) ||
    events.some((e) => e.at === last.at && e.status !== last.status) ||
    new Set(events.map((e) => e.arm).filter(Boolean)).size > 1
  if (s.conflict) s.status = 'unknown'
  ;[s.lane, s.guidance] = lane(s, now)
  return s
}
export function metrics(cases) {
  const count = (field, value) => cases.filter((c) => c[field] === value).length
  const outcomes = Object.fromEntries(Object.keys(labels).map((k) => [k, count('status', k)]))
  const lanes = Object.fromEntries(
    ['Ready', 'Review', 'Hold', 'Tracking', 'Expired', 'Closed'].map((k) => [k, count('lane', k)]),
  )
  const priced = cases.filter((c) => c.priced),
    timed = cases.filter((c) => c.timed)
  return {
    total: cases.length,
    lanes,
    outcomes,
    cost: cases.reduce((a, c) => a + c.paise, 0) / 100,
    seconds: cases.reduce((a, c) => a + c.seconds, 0),
    priced: priced.length,
    timed: timed.length,
  }
}

export function economics({
  treated,
  control,
  deliveredT,
  deliveredC,
  returnedT,
  returnedC,
  spendT,
  spendC,
  freight,
}) {
  if (!(control && treated)) return null
  const lift = deliveredT / treated - deliveredC / control
  const fall = returnedC / control - returnedT / treated
  const extra = treated * lift
  const avoided = treated * fall
  const spend = spendT == null || spendC == null ? null : spendT - (spendC * treated) / control
  return {
    lift,
    fall,
    extra,
    avoided,
    spend,
    per: extra > 0 && spend !== null ? spend / extra : null,
    net: spend != null && freight != null ? avoided * freight - spend : null,
  }
}
