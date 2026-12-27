import { economics } from '../ledger.js'
const names = {
  mine: 'Mine',
  unassigned: 'Unassigned',
  due: 'Due soon',
  waiting: 'Waiting on carrier',
  verify: 'Needs verification',
  late: 'Missed cutoff',
  other: 'Courier contact',
  pending: 'Accepted, no attempt',
  conflict: 'Conflicting records',
  cost: 'Missing cost or time',
  overdue: 'Overdue follow-up',
  stale: 'Stale update',
  open: 'Open cases',
  delivered: 'Delivered',
  returned: 'Returned',
}
const priority = ['mine', 'unassigned', 'due', 'waiting', 'verify', 'overdue']
const labeled = (s) => s.replaceAll('_', ' ').replace(/^\w/, (v) => v.toUpperCase())
const number = (n) => (n == null ? 'Unknown' : n.toLocaleString('en-IN', { maximumFractionDigits: 2 }))
const age = (t) =>
  t == null
    ? 'Unknown'
    : t < 60
      ? number(Math.max(0, Math.floor(t))) + ' min'
      : t < 1440
        ? Math.floor(t / 60) + 'h ' + Math.floor(t % 60) + 'm'
        : Math.floor(t / 1440) + 'd'
const local = (t) => new Date(t + 19800000).toISOString().slice(0, 16)
export function shiftUI({ esc, kv, date, opt, button, states }) {
  const priorityBar = (desk, q) => {
    const buckets = desk.shift.buckets
    const items = ['', ...priority]
    if (q.bucket && !items.includes(q.bucket)) items.push(q.bucket)
    return `<div class="priority" aria-label="Shift filters">${items.map((k) => `<button data-bucket="${k}" aria-pressed="${(q.bucket || '') === k}">${names[k] || 'All work'} <b>${k ? buckets[k] : desk.summary.total}</b></button>`).join('')}</div>`
  }
  const below = (c, now) =>
    `<small class="nextLine">${esc(c.assignee || 'Unassigned')} · ${c.overdue ? '<em>Review overdue</em>' : c.reviewAt ? 'Review ' + date(c.reviewAt, false) : 'Complete'}</small><small>${esc(c.source.source || 'Unverified')} · ${age((now - c.at) / 60000)} ago${c.stale && !c.confirmedFinal ? ' · Stale' : ''} · ${c.contact_owner === 'carrier' ? 'Courier owns contact' : c.contact_owner === 'merchant' ? 'Merchant contact' : 'Check contact'}</small>`
  function report(d, user) {
    const m = d.shift,
      b = m.buckets
    const ratio = (n, total) => (total ? number((n * 100) / total) + '%' : '—')
    const rows = ['overdue', 'unassigned', 'late', 'other', 'pending', 'conflict', 'cost', 'stale']
    const c = d.trial.control,
      a = d.trial.assisted
    return `<section class="panel brief"><div class="row"><div><h2>Shift report</h2><p>${esc(user.name)} · ${user.demo ? 'Simulation · ' : ''}All imported shipments · Updated ${date(d.now)} IST</p></div><button data-action="print">Print report</button></div>
   <div class="reportGrid">${rows.map((k) => `<button data-jump="${k}"><span>${names[k]}</span><strong>${b[k]}</strong><span aria-hidden="true">↗</span></button>`).join('')}</div>
   <div class="row totals">${['open', 'delivered', 'returned'].map((k) => `<button data-jump="${k}">${names[k]} · ${b[k]} ↗</button>`).join('')}<small>Oldest open case · ${age(m.oldest / 60000)}</small></div>
   <div class="reportPair"><div><h3>Retry evidence</h3>${kv({ 'Requested, no attempt': m.unattempted, 'Completed next attempts': m.retries, 'Delivered on next attempt': m.success + ' · ' + ratio(m.success, m.retries), 'Failure to acceptance · median / p90': m.median == null ? 'Unknown' : age(m.median) + ' / ' + age(m.p90), 'Final return receipts': d.summary.outcomes.returned + ' / ' + d.summary.total, 'Staff time recorded': age(d.summary.seconds / 60) })}</div>
   <div><h3>Contact evidence</h3>${kv({ 'Sent / accepted / delivered': [m.signals.message_sent, m.signals.message_accepted, m.signals.message_delivered].join(' / '), 'Failed / replied': m.signals.message_failed + ' / ' + m.signals.replied, 'Verified delivery within 30 min': m.reach30 == null ? 'No receipts' : m.reach30 + ' / ' + m.assigned + ' assigned', 'Complaints / opt-outs': m.signals.complaint + ' / ' + m.signals.opt_out, 'Repeated outbound contacts': m.extraContacts })}</div></div>
   <p>Counts use distinct parcels. Contact stages come from the action history. Reach uses the selected group of assigned shipments. Practice chats never count. Only a provider delivery receipt with an evidence reference proves reach.</p></section>
   <section class="panel details impact"><h2>Cost and coverage</h2>
   ${d.trial.campaigns.length ? `<label>Comparison cohort<select data-filter="campaign">${opt(Object.fromEntries(d.trial.campaigns.map((k) => [k, k])), d.trial.campaign)}</select></label><p>${d.trial.mature ? 'Recorded observation windows have ended.' : 'Interim view. Observation windows are missing or still open.'} Within 30 minutes of failure, provider receipts confirm reach for ${c.reach == null ? 'an unknown share' : c.reach + ' of ' + c.total} in usual care and ${a.reach == null ? 'an unknown share' : a.reach + ' of ' + a.total} with assistance.</p>` : ''}
   ${d.trial.interval ? `<p>Estimated 95% interval for the difference in recorded return rates · ${d.trial.interval.map((x) => number(100 * x)).join(' to ')} percentage points. Assumes independent shipments. Repeated buyers and incomplete outcomes limit interpretation.</p>` : ''}
   ${d.trial.assignmentIssues ? `<div class="note">${d.trial.assignmentIssues} assignments need review. Check repeat buyers and enrollment times before estimating impact.</div>` : ''}
   <p>Observed groups · ${m.unassignedArm} outside the comparison. Final scans cover ${ratio(c.lanes.Closed, c.total)} of current and ${ratio(a.lanes.Closed, a.total)} of assisted cases. ${m.bounds ? 'Depending on missing scans, the return difference ranges from ' + number(m.bounds[0] * 100) + ' to ' + number(m.bounds[1] * 100) + ' percentage points.' : ''}</p>
   <form id="scenario"><label>Freight avoided per return · ₹<input name="freight" type="number" min="0" step=".01" required></label><label>Hourly staff cost · ₹<input name="wage" type="number" min="0" step=".01" required></label>
   <label>Other current spend · ₹<input name="base" type="number" min="0" step=".01" required></label><label>Other assisted spend · ₹<input name="extra" type="number" min="0" step=".01" required></label><button>Calculate scenario</button></form>
   <p>Use only additional costs missing from scan and action charges. Include allocated setup, provider and support costs once. Enter zero only if known. Results are illustrative.</p>
   <div id="math" role="status"></div></section>`
  }
  function scenario(d, b) {
    if (d.trial.assignmentIssues) return 'Verify the flagged assignments before comparing spend.'
    const a = d.trial.assisted,
      c = d.trial.control
    if (
      [a, c].some(
        (m) => !m.total || m.lanes.Closed !== m.total || m.priced !== m.total || m.timed !== m.total,
      )
    )
      return 'Complete both cohorts, final scans, staff time and billed costs before estimating savings.'
    if (
      !['freight', 'wage', 'base', 'extra'].every(
        (k) => String(b[k] ?? '').trim() && Number.isFinite(+b[k]) && +b[k] >= 0,
      )
    )
      return 'Enter all four amounts, including any known zeroes.'
    const { extra, avoided, spend, net, per } = economics({
      treated: a.total,
      control: c.total,
      deliveredT: a.outcomes.delivered,
      deliveredC: c.outcomes.delivered,
      returnedT: a.outcomes.returned,
      returnedC: c.outcomes.returned,
      spendT: a.cost + Number(b.extra) + (a.seconds * b.wage) / 3600,
      spendC: c.cost + Number(b.base) + (c.seconds * b.wage) / 3600,
      freight: Number(b.freight),
    })
    return kv({
      'Additional deliveries': number(extra),
      'Avoided returns': number(avoided),
      'Incremental spend': '₹' + number(spend),
      'Net freight savings': '₹' + number(net),
      'Cost per additional delivery':
        extra > 0 ? '₹' + number(per) : 'No additional deliveries demonstrated.',
    })
  }
  function controls(d, user) {
    const c = d.shipment
    const admin = ['owner', 'supervisor'].includes(user.role)
    const others = d.staff.filter((n) => n !== d.operator)
    const mine = c.assignee === d.operator
    const editable = user.role !== 'viewer'
    const options = {}
    if (!c.confirmedFinal && editable) {
      if (!c.assignee) options.claim = 'Claim case'
      if (mine) {
        options.portal = 'Log portal activity'
        if (c.lane === 'Ready') options.accept = 'Accept recommendation'
        options.edit = 'Edit recommendation'
        options.dismiss = 'Dismiss recommendation'
        if (others.length) options.handoff = 'Hand off'
        options.release = 'Release case'
      }
      if (admin && d.staff.length && ((c.assignee && !mine) || others.length))
        options.reassign = 'Reassign case'
    }
    const select = (key, label, choices) =>
      `<label>${label}<select name="${key}">${opt(choices)}</select></label>`
    const reason = select(
      'reason',
      'Reason',
      Object.fromEntries(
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
        ].map((x) => [x, x]),
      ),
    )
    const now = Date.now()
    const follow = `<label>Next review · IST<input type="datetime-local" required name="follow" value="${local(Math.max(now + 120000, Math.min(now + 30 * 60000, c.deadline > now ? c.deadline : Infinity)))}"></label>`
    const conflicts = d.conflicts
      .map(
        (
          g,
        ) => `<section class="verify"><h3>Conflicting evidence</h3><p>Both versions are on hold. Verify against the courier before selecting a record.</p><form class="work"><input type="hidden" name="type" value="resolve"><input type="hidden" name="issue" value="${g.issue}">
   ${g.variants
     .map(
       (e) =>
         `<label class="variant">${admin ? `<input required type="radio" name="chosen" value="${e.hash}">` : ''}<span>${esc(e.awb)} · ${esc(e.id)} · ${date(e.at)}<small>${esc(
           Object.entries(e)
             .filter(([k]) => !['meta', 'hash', 'awb', 'id', 'at'].includes(k))
             .map(([k, v]) => k + ' ' + v)
             .join(' · '),
         )}</small><small>${esc(e.meta.batch.slice(0, 8))} · Row ${e.meta.row || '—'}</small></span></label>`,
     )
     .join('')}
   ${admin ? reason + follow + '<button class="primary">Retain selected evidence</button>' : 'Supervisor verification required'}</form></section>`,
      )
      .join('')
    return `<div class="owners">${kv({ 'Case assignee': c.assignee || 'Unassigned', 'Next review': c.reviewAt ? date(c.reviewAt) + (c.overdue ? ' · Overdue' : '') : 'Closed', 'Contact owner': c.contact_owner, 'Contact permission': c.consent, 'Latest source': (c.source.source || 'Unverified') + ' · ' + age((now - c.at) / 60000) + ' ago', 'Ingestion delay': age(c.lag) })}</div>${conflicts}
   ${
     Object.keys(options).length
       ? `<form class="work"><h3>Case activity</h3><p>Local decision log only. No message or carrier request is sent.</p>
   ${select('type', 'Activity', options)}
   <fieldset data-for="handoff reassign">${select('to', 'Assign to', Object.fromEntries([...others, ...(!mine ? [d.operator] : [])].map((n) => [n, n])))}</fieldset>
   <fieldset data-for="edit">${select('replacement', 'Revised recommendation', Object.fromEntries(['Verify manifest', 'Check buyer preference', 'Escalate to supervisor', 'Hold outreach'].map((v) => [v, v])))}</fieldset>
   <fieldset data-for="portal">${select('action', 'What happened', { verify: 'Manifest checked', buyer_request: 'Buyer preference recorded', requested: 'Retry requested in portal', contact: 'Contact reported', dispute: 'Payment or order disputed', opt_out: 'Opt-out received', complaint: 'Complaint logged' })}
   <label>Opaque evidence reference<input name="evidence" required maxlength="64" placeholder="Portal reference only"></label>
   <label>Activity time · IST<input name="occurred_at" type="datetime-local" step="1" required value="${new Date(now + 19800000).toISOString().slice(0, 19)}"></label>
   <div class="two"><label>Incremental cost · ₹<input name="cost" type="number" min="0" step=".01"></label><label>Staff seconds<input name="seconds" type="number" min="0"></label></div></fieldset>
   ${reason}${follow}<button class="primary">Record activity</button></form>`
       : ''
   }
   <h3>Carrier evidence</h3><small>Rule v${c.policy.version} · ${c.policy.minutes} min freshness · ${esc(c.policy.source)} · ${esc(c.source.mapping || 'Legacy')}</small>
   ${kv({ Order: c.order, 'Reason code': c.originalReason, 'Latest event': c.sourceId, 'Draft recommendation': c.proposal, 'Buyer preference reference': c.buyerRequest, 'Portal request': c.request, Decision: c.latestDecision, 'Approved by': c.approvedBy })}`
  }
  const fields = (form) =>
    form.querySelectorAll('[data-for]').forEach((el) => {
      el.disabled = el.hidden = !el.dataset.for.split(' ').includes(form.elements.type.value)
    })
  function events(d) {
    return [
      ...d.scans.map((e) => ({
        at: e.at,
        title:
          e.kind === 'action'
            ? 'Reported · ' + labeled(e.action)
            : e.kind === 'trial'
              ? 'Trial · ' + e.arm
              : states[e.status],
        detail: [
          e.id,
          e.evidence_ref,
          e.meta.source,
          e.meta.batch?.slice(0, 8),
          e.meta.mapping,
          e.meta.operator,
          e.paise != null ? '₹' + number(e.paise / 100) : '',
          e.meta.at ? 'Imported ' + date(e.meta.at) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      })),
      ...d.journal.map((j) => ({
        at: j.logged,
        title: j.type === 'portal' ? 'Operator reported · ' + labeled(j.action) : labeled(j.type),
        detail: [
          j.operator,
          j.reason,
          j.from !== j.assignee ? (j.from || 'Unassigned') + ' → ' + (j.assignee || 'Unassigned') : '',
          j.evidence_ref,
          j.replacement,
          j.recommendation,
          j.type === 'portal' ? date(j.at) : '',
          j.chosen?.slice(0, 10),
          'Next ' + date(j.follow),
        ]
          .filter(Boolean)
          .join(' · '),
      })),
    ]
  }
  return { priorityBar, below, report, scenario, controls, fields, events }
}
