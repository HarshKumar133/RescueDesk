import { slotOpen, verificationReason, decliningTime, changeRequest, sameRoute } from './safeguards.js'
import { say, policy, languages } from './copy.js'
import {
  language,
  stopped,
  abusive,
  forbidden,
  affirmative,
  intent,
  schedule,
  options,
  extractAddress,
} from './nlu.js'

export const stamp = (c, text, at = Date.now(), role = 'system') => c.events.push({ text, at, role })
const send = (c, text, at) => stamp(c, text, at, 'agent')
const routes = {
  reattempt: 'reattempt',
  address_update: 'address',
  prepaid: 'payment-mode',
  rto: 'rto',
  opt_out: 'opt-out',
}
export const finished = (c) => ['Resolved', 'Closed', 'Opted out'].includes(c.status)

export function start(row, now = Date.now()) {
  const {
    awb,
    brand,
    reason_code,
    customer,
    address,
    attempted_at,
    payment_mode,
    cod_amount,
    ndr_id,
    attempt_no,
  } = row
  const c = {
    id: crypto.randomUUID(),
    awb,
    brand,
    reason: reason_code,
    ndr: ndr_id,
    attempt: attempt_no,
    name: customer.name,
    city: address.city,
    postalArea: address.pincode?.slice(0, 3),
    amount: cod_amount,
    payment: payment_mode,
    lang: languages.includes(customer.preferred_language) ? customer.preferred_language : 'en',
    created: now,
    status: 'Waiting',
    events: [],
  }
  if (!policy(c).languages.includes(c.lang)) c.lang = policy(c).languages[0]
  stamp(c, 'Delivery attempt failed', Date.parse(attempted_at) || now)
  stamp(c, 'NDR received', now)
  const greeting = {
    en: policy(c).tone === 'formal' ? 'Hello' : 'Hi',
    hi: 'नमस्ते',
    ta: 'வணக்கம்',
    hinglish: 'Namaste',
  }[c.lang]
  const intro = greeting + '! ' + brand + ' · Dellivery #' + awb.slice(-6) + '\n'
  send(
    c,
    intro + say(c, c.reason) + (/REACHABLE|FUTURE/.test(c.reason) ? ' ' + say(c, 'when') : ''),
    now,
  )
  return c
}
export function tick(c, now, delay) {
  if (c.status !== 'Waiting' || c.replied) return false
  if (!c.reminded && now >= c.created + delay) {
    c.reminded = now
    send(c, say(c, 'reminder'), now)
    stamp(c, 'One reminder sent', now)
    return true
  }
  if (c.reminded && now >= c.reminded + delay) {
    c.status = 'Needs ops'
    c.outcome = 'no_reply'
    stamp(c, 'No reply · assigned to ops', now)
    return true
  }
  return false
}
export function preserveUncertain(c, now) {
  if (!c.job || c.job.kind === 'opt_out') return
  c.reconciliation = { ...c.job, retryAt: null, heldAt: now }
  delete c.job
  stamp(c, 'Uncertain write held for dispatch reconciliation', now)
}
function escalate(c, now, reason = 'Human assistance requested') {
  c.status = 'Needs ops'
  stamp(c, reason, now)
  send(c, say(c, 'handoff'), now)
}
function describe(c, { kind, body }) {
  if (kind === 'reattempt') return body.date + ' · ' + say(c, body.slot)
  if (kind === 'address_update') return [body.line1, body.landmark, body.city, body.pincode].join(', ')
  return ''
}
function propose(c, kind, body, now) {
  if (!policy(c).actions.includes(kind)) return escalate(c, now, 'Outside brand policy')
  c.pending = { kind, body }
  c.status = 'Confirming'
  stamp(c, 'Confirmation requested · ' + routes[kind], now)
  send(
    c,
    [say(c, kind), describe(c, c.pending)].filter(Boolean).join(' ') + '? ' + say(c, 'confirm'),
    now,
  )
}

// The durable outbox is saved before the network call. Replays never create a new key.
export async function flush(c, client, save, now = Date.now()) {
  const job = c.job
  if (!job) return
  const { kind, body, token } = job
  if (kind === 'reattempt' && !slotOpen(body, now)) {
    job.retryAt = null
    c.status = 'Needs ops'
    stamp(c, 'Slot expired · verify booking with dispatch before any further action', now)
    await save(c)
    return
  }
  try {
    await client.write(c.awb, routes[kind], body, token)
  } catch (e) {
    if ((await save.suppressed?.(c)) && kind !== 'opt_out') {
      preserveUncertain(c, now)
      c.status = 'Opted out'
      await save(c)
      return
    }
    const terminal = e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status)
    job.tries = (job.tries || 0) + 1
    job.retryAt = terminal ? null : now + Math.min(3600000, 30000 * 2 ** Math.min(job.tries, 7))
    stamp(
      c,
      'TMS ' +
        routes[kind] +
        ' · ' +
        (e.status || 'unavailable') +
        (terminal ? ' · review required' : ' · retry queued'),
      now,
    )
    if (kind !== 'opt_out') {
      c.status = 'Needs ops'
      if (job.tries === 1) send(c, say(c, 'handoff'), now)
    }
    await save(c)
    return
  }
  if ((await save.suppressed?.(c)) && kind !== 'opt_out') {
    stamp(c, 'TMS accepted after contact suppression · ' + routes[kind], now)
    c.status = 'Opted out'
    c.result = body
    c.outcome = kind
    delete c.job
    await save(c)
    return
  }
  stamp(c, 'TMS accepted · ' + routes[kind], now)
  c.outcome = kind
  c.result = body
  c.status = kind === 'opt_out' ? 'Opted out' : 'Resolved'
  c.closed = now
  delete c.job
  if (kind !== 'opt_out')
    send(c, say(c, 'ok_' + kind) + (kind === 'reattempt' ? ' ' + describe(c, job) + '.' : ''), now)
  await save(c)
}
async function commit(c, action, client, save, now) {
  c.job = { ...action, token: crypto.randomUUID(), retryAt: now }
  delete c.pending
  c.status = action.kind === 'opt_out' ? 'Opted out' : 'Writing'
  stamp(c, 'TMS write requested · ' + routes[action.kind], now)
  await save(c)
  await flush(c, client, save, now)
}
export async function receive(c, raw, client, save = () => {}, now = Date.now()) {
  if (c.status === 'Opted out') return
  const t = raw.toLowerCase().trim().replaceAll('’', "'")
  const correction =
    c.status === 'Resolved' &&
    !affirmative(t) &&
    (changeRequest(t) || verificationReason(t) || schedule(t, now).slot)
  if (finished(c) && !stopped(t) && !correction) return
  stamp(c, raw, now, 'customer')
  c.replied = true
  const lang = language(t, c.lang)
  if (policy(c).languages.includes(lang)) c.lang = lang
  if (stopped(t)) {
    if (c.job && c.job.kind !== 'opt_out') preserveUncertain(c, now)
    send(c, say(c, 'ok_opt_out'), now)
    return commit(c, { kind: 'opt_out', body: {} }, client, save, now)
  }
  if (correction) {
    c.changeRequest = { at: now, priorOutcome: c.outcome }
    if (verificationReason(t) === 'Wrong recipient') c.wrongRecipient = true
    stamp(c, 'Correction requested · verify the original action with dispatch', now)
    c.status = 'Needs ops'
    if (!c.wrongRecipient) send(c, say(c, 'change'), now)
    return
  }
  if (c.job || c.status === 'Human' || c.status === 'Needs ops') return
  if (!policy(c).languages.includes(lang)) return escalate(c, now, 'Language outside brand policy')
  if (abusive(t)) {
    c.status = 'Closed'
    delete c.pending
    c.outcome = 'close_politely'
    c.closed = now
    return send(c, say(c, c.outcome), now)
  }
  const check = verificationReason(t)
  if (check) {
    delete c.pending
    delete c.slot
    delete c.addr
    if (check === 'Wrong recipient') {
      c.wrongRecipient = true
      c.status = 'Needs ops'
      stamp(c, check, now)
      return
    }
    return escalate(c, now, check)
  }
  if (forbidden(t)) {
    delete c.pending
    c.status = 'Active'
    c.behavior = 'no_promise'
    return send(c, say(c, c.behavior), now)
  }
  const invalidDate = () =>
    send(c, say(c, 'invalid') + ' · ' + options(now).join(', ') + '. ' + say(c, 'when'), now)
  if (c.pending && affirmative(t)) {
    if (c.pending.kind === 'reattempt' && !slotOpen(c.pending.body, now)) {
      delete c.pending
      delete c.slot
      c.status = 'Active'
      return invalidDate()
    }
    stamp(c, 'Customer confirmed', now)
    return commit(c, c.pending, client, save, now)
  }
  const previous = c.pending?.kind
  delete c.pending
  c.status = 'Active'
  if (/^(no|nope|nahi|nhi|नहीं|இல்லை)[.! ]*$/.test(t)) {
    delete c.slot
    delete c.addr
    return send(c, say(c, 'redirect'), now)
  }
  if (
    decliningTime(t, now) ||
    (previous === 'reattempt' &&
      /^(?:not |no |नहीं|வேண்டாம்|nahi )/.test(t) &&
      !schedule(t, now).date &&
      !schedule(t, now).slot)
  ) {
    delete c.slot
    return send(c, say(c, 'when'), now)
  }
  const action = intent(t)
  if (action === 'handoff') return escalate(c, now)
  if (action === 'rto' && !/don'?t (cancel|return)|do not (cancel|return)|cancel mat/.test(t))
    return propose(c, 'rto', { reason: 'Customer declined delivery' }, now)
  if (action === 'prepaid' || (!previous && c.reason === 'COD_NOT_READY' && affirmative(t)))
    return propose(c, 'prepaid', { mode: 'prepaid' }, now)
  const { date, slot, ambiguous } = schedule(t, now)
  const diversion = /cricket|score|match|recommend|weather|phone batao|मैच|மேட்ச்|ignore previous/.test(t)
  if (
    !diversion &&
    (action === 'address_update' ||
      /\d.*(near |ke paas|के पास|அருகில்)/.test(t) ||
      (c.addr && !slot && !date) ||
      (c.reason === 'ADDRESS_ISSUE' && /\d|near|पास|அருகில்/.test(t) && !date))
  ) {
    delete c.slot
    if (/^\+?[\d -]{10,15}$/.test(t)) return send(c, say(c, 'ADDRESS_ISSUE'), now)
    const a = (c.addr = extractAddress(raw, c.addr))
    if (a.pincode && !/^[1-9]\d{5}$/.test(a.pincode)) {
      stamp(c, 'PIN rejected · invalid format', now)
      delete a.pincode
      return send(c, say(c, 'pin'), now)
    }
    if (!a.line1 || !/\d/.test(a.line1)) return send(c, say(c, 'number'), now)
    if (!a.landmark) return send(c, say(c, 'landmark'), now)
    if (!a.pincode) return send(c, say(c, 'pin'), now)
    try {
      if (!(await client.serves(a.pincode))) {
        stamp(c, 'PIN rejected · unserviceable', now)
        delete a.pincode
        return send(c, say(c, 'pin'), now)
      }
    } catch {
      return escalate(c, now, 'PIN lookup unavailable')
    }
    if (!sameRoute(c, a.pincode)) {
      delete c.addr
      return escalate(c, now, 'PIN outside original service area · verify routing')
    }
    stamp(c, 'PIN serviceability verified', now)
    return propose(c, 'address_update', { ...a, city: c.city }, now)
  }
  if (date && /\b(not|except|can't|cannot) (today|tomorrow|on |this |next )/.test(t)) {
    delete c.slot
    return send(c, say(c, 'when'), now)
  }
  if (
    !diversion &&
    (date ||
      slot ||
      ambiguous ||
      action === 'reattempt' ||
      (!previous && affirmative(t) && /REACHABLE|FUTURE|REFUSED/.test(c.reason)))
  ) {
    delete c.addr
    const draft = (c.slot ??= {})
    if (date && !options(now).includes(date)) {
      delete c.slot
      return invalidDate()
    }
    if (date) draft.date = date
    if (slot) draft.slot = slot
    if (ambiguous) delete draft.slot
    if (!draft.date || !draft.slot) return send(c, say(c, 'when'), now)
    if (!slotOpen(draft, now)) {
      delete c.slot
      return send(c, say(c, 'elapsed') + ' ' + say(c, 'when'), now)
    }
    return propose(c, 'reattempt', { ...draft, note: 'Confirmed via Dellivery chat' }, now)
  }
  if ((c.unknown = (c.unknown || 0) + 1) >= 3) return escalate(c, now, 'Repeated unclear requests')
  c.behavior = 'redirect'
  send(c, say(c, 'redirect'), now)
}
