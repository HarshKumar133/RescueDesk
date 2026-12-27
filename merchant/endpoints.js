import { Problem, requireThat, labels } from './ledger.js'
import { shiftFiles } from './shift-example.js'
import { sample } from './samples.js'
const quote = (v) =>
  '"' +
  String(v ?? '')
    .replace(/^[=+@-]/, (m) => "'" + m)
    .replaceAll('"', '""') +
  '"'
function report(db, actor, query) {
  const header = [
    'carrier',
    'shipment_ref',
    'status',
    'latest_scan',
    'attempt',
    'reason',
    'cutoff',
    'zone',
    'lane',
    'guidance',
    'decision',
    'reviewer',
    'known_cost_inr',
    'cost_complete',
    'known_staff_seconds',
    'time_complete',
    'trial_arm',
    'scope',
    'assignee',
    'contact_owner',
    'follow_up',
    'source',
    'source_event',
    'batch',
    'layout',
    'received_at',
    'lag_minutes',
    'rule_version',
    'original_reason',
    'portal_evidence',
    'decision_by',
    'status_proof',
    'activity',
    'order_ref',
    'filter',
    'buyer_preference_ref',
    'cohort',
    'observation_end',
    'carrier_accepted',
    'attempted',
    'completed_next_attempt',
    'requested',
    'conflict',
    'other_contact',
    'suppressed',
    'time_overdue',
  ]
  return (
    [
      header,
      ...db
        .exportRows(actor, query)
        .map((c) => [
          c.carrier,
          c.awb,
          labels[c.status],
          new Date(c.at).toISOString(),
          c.attempt,
          c.reason,
          c.deadline ? new Date(c.deadline).toISOString() : '',
          c.zone,
          c.lane,
          c.guidance,
          c.decision,
          c.operator,
          c.paise / 100,
          c.priced,
          c.seconds,
          c.timed,
          c.arm,
          actor.demo ? 'Simulation' : db.hosted ? 'Hosted records' : 'Local records',
          c.assignee,
          c.contact_owner,
          c.reviewAt ? new Date(c.reviewAt).toISOString() : '',
          c.source.source,
          c.sourceId,
          c.source.batch,
          c.source.mapping,
          c.received ? new Date(c.received).toISOString() : '',
          c.lag,
          c.policy.version,
          c.originalReason,
          c.request,
          c.approvedBy,
          c.conflict ? 'Disputed' : c.confirmedFinal ? 'Final scan' : 'Pending',
          c.latestDecision,
          c.order,
          query.bucket || 'all',
          c.buyerRequest,
          c.trial?.campaign,
          c.trial?.end ? new Date(c.trial.end).toISOString() : '',
          c.confirmedRetry,
          !!c.attemptedAt,
          c.completedRetry,
          c.requested,
          c.conflict,
          c.other,
          c.suppressed,
          c.overdue,
        ]),
    ]
      .map((row) => row.map(quote).join(','))
      .join('\r\n') + '\r\n'
  )
}

export async function dispatch(db, who, path, searchParams, post, b, json, csv) {
  if (!post && path === '/api/inbox') return json(await db.inbox(who))
  if (post && path === '/api/new') return json(db.create(who, b))
  const chat = path.match(
    /^\/api\/cases\/([a-f0-9-]{36})(?:\/(takeover|release|customer|ops|language))?$/,
  )
  if (chat && post === !!chat[2]) return json(await db.thread(who, chat[1], chat[2], b))
  if (!post && path === '/api/desk') return json(db.dashboard(who, Object.fromEntries(searchParams)))
  if (searchParams.has('workspace'))
    requireThat(searchParams.get('workspace') === who.team, 'Workspace changed. Reload this tab.', 401)
  if (!post && path === '/api/report')
    return csv('shipment-audit', report(db, who, Object.fromEntries(searchParams)))
  if (who.demo && !post && path === '/api/shift-files') return json(shiftFiles(Date.now()))
  if (!post && path === '/api/template')
    return csv('courier-template', sample()[searchParams.get('type') === '2' ? 1 : 0])
  if (path === '/api/profiles') {
    requireThat(who.role === 'owner', 'Owner access required.', 403)
    return json(post ? db.saveProfile(who, b) : db.profiles(who))
  }
  if (post && path === '/api/work') return json(db.work(who, b))
  if (post && path === '/api/policy') return json(db.configure(who, b))
  if (!post && path === '/api/parcel') return json(db.details(who, searchParams.get('id')))
  if (post && path === '/api/review') return json(db.details(who, b.parcel, b))
  if (post && path === '/api/preview') return json(db.apply(who, b.files))
  if (post && path === '/api/import') {
    requireThat(typeof b.revision === 'string' && b.revision.length === 64, 'Preview these files first.')
    return json(db.apply(who, b.files, b.revision))
  }
  if (path === '/api/team') {
    if (post && b.mode === 'add') await db.account(b, who)
    return json(await db.members(who, post && b.mode === 'remove' ? b.id : null))
  }
  throw new Problem('Unavailable.', 404)
}
