import { shiftUI } from './shift.js'
import { mapper } from './map.js'
import { mountInbox, clearDrafts } from './inbox.js'
let stopInbox
function leaveInbox() {
  stopInbox?.()
  stopInbox = null
  document.body.classList.remove('is-inbox')
}
const $ = (id) => document.getElementById(id)
const esc = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const paths = {
  inbox: 'M21 11a9 9 0 0 1-13 8l-5 2 1.4-5A9 9 0 1 1 21 11ZM8 10h8m-8 4h5',
  send: 'm3 3 19 9-19 9 3-9zM6 12h15',
  external: 'M14 4h6v6m0-6-10 10M10 5H4v15h15v-6',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
  star: 'M11 3q0 8 8 8-8 0-8 9 0-9-8-9 8 0 8-8ZM19 2v5m-2.5-2.5h5',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10v.5',
  queue: 'M4 5h16v15H4zM4 14h5l1 2h4l1-2h5M8 9h8',
  outcomes: 'M4 4v16h16M9 15v-5m5 5V4m5 11v-7',
  imports: 'M3 8l4-5h5l2 3h7v14H3zM8 13h8m-4-4v8',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4',
  arrow: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  back: 'm15 6-6 6 6 6',
  plus: 'M12 4v16M4 12h16',
  close: 'M5 5l14 14M19 5 5 19',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  truck:
    'M3 6h12v11H8m-4 0H2v-5m13-3h4l3 4v4h-2m-3 0h-2M1 9h8M8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0m13 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  check: 'M21 12a9 9 0 1 1-6-8.5M8 11l4 4 9-10',
  flag: 'M5 21V4c5-5 9 4 15 0v10c-6 4-10-5-15 0',
  box: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M8 4l9 5',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  refresh: 'M20 11a8 8 0 1 0-2 7M20 4v7h-7',
}
const icon = (name, size = 17) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
const brand = `<a class="brand" href="/"><svg viewBox="0 0 36 36" width="35" height="35"><rect width="36" height="36" rx="10" fill="#3657de"/><path fill="#fff" d="m6 12 12-6 12 6-12 6zm1 3 10 5v10L7 25z"/><path fill="#a9c6ff" d="m19 20 10-5v10l-10 5z"/><path stroke="#3657de" stroke-width="2" d="m12 9 12 6v5"/></svg><span>Rescue<em>Desk</em></span></a>`
const states = {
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
const decisions = ['Unreviewed', 'Preventable', 'Unavoidable', 'Unknown', 'Escalated']
const lanes = {
  Ready: 'Ready for review',
  Review: 'Check details',
  Hold: 'On hold',
  Tracking: 'Tracking',
  Expired: 'Past cutoff',
  Closed: 'Closed',
}
const date = (ts, full = true) =>
  ts
    ? new Date(ts).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: full ? 'numeric' : undefined,
        month: full ? 'short' : undefined,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
    : '—'
const num = (v) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const pct = (n, total) => (total ? ((n / total) * 100).toFixed(1) + '%' : '—')
const opt = (values, selected) =>
  Object.entries(values)
    .map(([k, v]) => `<option value="${esc(k)}" ${k === selected ? 'selected' : ''}>${esc(v)}</option>`)
    .join('')
const pairs = (items) => Object.fromEntries(items.map((x) => [x, x]))
const kv = (items) =>
  Object.entries(items)
    .map(([k, v]) => `<div class="key"><small>${esc(k)}</small><b>${esc(v ?? '—')}</b></div>`)
    .join('')
const button = (key, label, style = '', symbol = '') =>
  `<button type="button" data-action="${key}" class="${style}" aria-label="${esc(label)}">${symbol ? icon(symbol) : ''}${style.includes('icon') ? '' : esc(label)}</button>`
const title = (s) => s.replace(/\b\w/g, (a) => a.toUpperCase())
const carrier = (s) =>
  `<span class="carrier"><i class="${['blue', 'amber', 'green', 'violet'][[...s].reduce((n, c) => n + c.charCodeAt(0), 0) % 4]}">${esc(
    s
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
  )}</i>${esc(s)}</span>`
const tag = (c) =>
  `<span class="status ${c.lane}">${c.lane === 'Closed' ? states[c.status] : lanes[c.lane]}</span>`
const empty = (msg) => `<div class="empty"><h2>${esc(msg)}</h2></div>`
let user,
  desk,
  view = 'queue',
  query = {},
  timer,
  serial = 0,
  pendingFiles,
  revision,
  current,
  submission = false
const shift = shiftUI({ esc, kv, date, opt, button, states })
const mapping = mapper({ modal, api, opt, esc, preview })
const admin = () => ['owner', 'supervisor'].includes(user.role)
const dialog = $('dialog')
function toast(s) {
  $('toast').textContent = s
  clearTimeout(timer)
  timer = setTimeout(() => ($('toast').textContent = ''), 4000)
}
async function api(path, body) {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(user && !['account', 'demo', 'session', 'logout'].includes(path)
        ? { 'X-Workspace': user.team }
        : {}),
    },
    body: body && JSON.stringify(body),
  }).catch(() => {
    throw Error(
      'Cannot reach RescueDesk. Keep this tab open and check the latest activity before retrying.',
    )
  })
  if(response.status===413)throw Error('Upload too large for this server. Split your files and preview again.')
  const data = await response.json().catch(()=>{throw Error('Server unavailable. Keep this tab open and retry.')})
  if (!response.ok) {
    if (response.status === 401 && user && path !== 'account') {
      dialog.close()
      user = null
      welcome()
    }
    throw Object.assign(Error(data.error), { status: response.status })
  }
  return data
}
function problem(err) {
  if (dialog.open && $('error')) {
    $('error').textContent = err.message
    $('error').scrollIntoView({ block: 'nearest' })
  } else toast(err.message)
}
function modal(title, body, sheet = false) {
  dialog.className = sheet ? 'sheet' : ''
  dialog.innerHTML = `<div class="topline"><h2 id="dialogTitle">${esc(title)}</h2>${button('close', 'Close', 'icon ghost', 'close')}</div><div class="body"><div id="error" role="alert" class="error"></div>${body}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
dialog.addEventListener('close', () => {
  mapping.clear()
  pendingFiles = null
  revision = null
  current = null
  dialog.innerHTML = ''
})
function welcome() {
  leaveInbox()
  clearDrafts()
  serial++
  $('bar').innerHTML = brand
  $('main').innerHTML =
    `<div class="panel hero"><h1>Merchant desk</h1><p>Review delivery exceptions, reconcile courier scans and measure final outcomes in a private workspace.</p>${button('login', 'Sign in', 'primary')}${button('register', 'Create a workspace')}${button('demo', 'Explore synthetic data', 'ghost')}</div>`
}
async function boot(demo = false) {
  leaveInbox()
  clearDrafts()
  if (demo) await api('demo', {})
  user = (await api('session')).user
  if (!user) return welcome()
  query = {}
  await route()
}
function go(hash) {
  if (location.hash === '#' + hash) return route()
  location.hash = hash
}
async function route() {
  if (!user) return
  clearTimeout(searchTimer)
  if (dialog.open) dialog.close()
  leaveInbox()
  serial++
  const [part, id] = location.hash.slice(1).split('/')
  view = part === 'customer' ? 'inbox' : ['inbox', 'imports', 'outcomes'].includes(part) ? part : 'queue'
  document.title =
    { queue: 'Shipments', imports: 'Import', inbox: 'Inbox', outcomes: 'Outcomes' }[view] +
    ' · RescueDesk'
  query = view === 'queue' && id && /^[a-z]+$/.test(id) ? { bucket: id } : {}
  if (view === 'inbox') {
    header()
    document.body.classList.add('is-inbox')
    stopInbox = mountInbox({
      api,
      user,
      icon,
      esc,
      date,
      modal,
      button,
      opt,
      kv,
      go,
      problem,
      detail,
      id,
      customer: part === 'customer',
    })
  } else await load()
  window.scrollTo(0, 0)
}
window.addEventListener('hashchange', () => route().catch(problem))
function header() {
  $('bar').innerHTML =
    brand +
    `<nav>${['queue', 'inbox', 'outcomes', 'imports'].map((t) => button(t, t === 'queue' ? 'Shipments' : t === 'imports' ? 'Import' : title(t), view === t ? 'sel' : '', t)).join('')}</nav>
 <a class="btn tripLink" href="/trips">Trip simulator</a>
 <button class="user" data-action="workspace" title="Workspace and access"><div class="avatar">${esc(user.name.slice(0, 2).toUpperCase())}</div><span>${esc(user.name)}</span>${icon('down', 15)}</button>`
}
function deadline(c) {
  if (!c.deadline || c.status !== 'failed') return '—'
  const n = Math.ceil((c.deadline - desk.now) / 60000)
  const duration = (m) =>
    m < 60
      ? m + ' min'
      : m < 1440
        ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm'
        : Math.floor(m / 1440) + 'd'
  return `<strong class="${n <= 30 ? 'urgent' : ''}">${n > 0 ? duration(n) + ' left' : 'Passed'}</strong><small>${date(c.deadline)} IST</small>`
}
function cards() {
  const { total, lanes: l, outcomes: o } = desk.summary
  return `<div class="cards">${(view === 'queue'
    ? [
        ['Ready for review', l.Ready, 'Future cutoff on file', 'clock', 'first'],
        ['Needs checking', l.Review, 'Eligibility or data issue', 'flag', 'amber'],
        ['Tracking retries', l.Tracking, 'Awaiting final scans', 'truck', 'blue'],
        ['Delivered', o.delivered, 'Confirmed by carrier scan', 'check', 'green'],
      ]
    : [
        [
          'Final scan coverage',
          pct(l.Closed, total),
          l.Closed + ' of ' + total + ' shipments',
          'box',
          'first',
        ],
        ['Delivered', o.delivered, pct(o.delivered, total) + ' of shipments', 'check', 'green'],
        ['Returned', o.returned, pct(o.returned, total) + ' of shipments', 'truck', 'amber'],
        ['Open outcomes', total - l.Closed, 'No clear final state', 'clock', 'violet'],
      ]
  )
    .map(
      ([k, n, d, i, col]) =>
        `<div class="card ${col === 'first' ? 'first' : ''}"><div class="cardTop">${k}<span class="symbol ${col}">${icon(i, 19)}</span></div><strong>${numOrLabel(n)}</strong><small>${d}</small></div>`,
    )
    .join('')}</div>`
}
const numOrLabel = (n) => (typeof n === 'number' ? num(n) : n)
function table(head, rows, cls = '') {
  return `<div class="wraptable"><table class="${cls}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`
}
function queue() {
  const rows = desk.cases
    .map(
      (c) =>
        `<tr tabindex="0" data-parcel="${esc(c.parcel)}"><td><strong>${esc(c.awb)}</strong><small>${esc(c.zone || 'No zone')} · Attempt ${c.attempt || '—'}</small></td><td>${carrier(c.carrier)}</td><td data-hint="${esc(c.guidance)}">${esc(c.reason || states[c.status])}${shift.below(c, desk.now)}</td><td>${tag(c)}<small class="guide">${esc(c.guidance)}</small></td><td>${deadline(c)}</td><td class="maybe">${esc(c.decision)}<small>${esc(c.operator)}</small></td><td>${icon('arrow', 16)}</td></tr>`,
    )
    .join('')
  const filters = `<div class="filters"><label class="search">${icon('search')}<input type="search" aria-label="Search shipments" id="search" placeholder="Search shipment, zone or reason" value="${esc(query.q)}"></label>
 <select aria-label="Courier" data-filter="carrier">${opt({ '': 'All couriers', ...Object.fromEntries(Object.keys(desk.carriers).map((c) => [c, title(c)])) }, query.carrier)}</select>
 <select aria-label="Review label" data-filter="decision">${opt({ '': 'All reviews', ...pairs(decisions) }, query.decision)}</select></div>`
  return `<section class="panel"><div class="panelhead"><h2>Shipment queue <span class="count">${desk.total}</span></h2><a class="btn" href="/api/report?${esc(new URLSearchParams({ ...query, workspace: user.team }))}" download>${icon('download', 15)} ${Object.entries(query).some(([k, v]) => k !== 'page' && v) ? 'Export filtered' : 'Export all'}</a></div>${filters}${shift.priorityBar(desk, query)}
 <div class="tabs">${Object.entries({ '': 'All', ...lanes })
   .map(
     ([code, label]) =>
       `<button data-lane="${code}" class="${(query.lane || '') === code ? 'sel' : ''}">${label}<span>${code ? desk.summary.lanes[code] : desk.summary.total}</span></button>`,
   )
   .join('')}</div>
 ${
   rows
     ? table(
         ['Shipment', 'Courier', 'Exception', 'Status', 'Dispatch cutoff', 'Review', ''],
         rows,
         'shipments',
       )
     : desk.summary.total
       ? `<div class="empty">No matching shipments. ${button('reset', 'Clear filters', 'link')}</div>`
       : `<div class="empty"><h2>Start with a courier report</h2><p>Use an anonymized CSV or add a failed delivery by hand. RescueDesk never contacts customers from this workspace.</p>${user.role === 'owner' ? button('import', 'Import CSV', 'primary', 'upload') : ''}</div>`
 }
 <div class="row pagination"><small>${desk.total ? (desk.page - 1) * 25 + 1 + '–' + Math.min(desk.page * 25, desk.total) + ' of ' + desk.total : '0 shipments'}</small><div class="flex"><button data-action="prev" aria-label="Previous page" class="icon" ${desk.page <= 1 ? 'disabled' : ''}>${icon('back')}</button><small>${desk.page} / ${desk.pages}</small><button data-action="next" aria-label="Next page" class="icon" ${desk.page === desk.pages ? 'disabled' : ''}>${icon('arrow')}</button></div></div></section>`
}
function outcomes() {
  const { trial, summary: s } = desk
  const row = (name, m) =>
    `<tr><td>${name}</td><td>${m.total}</td><td>${m.outcomes.delivered} · ${pct(m.outcomes.delivered, m.total)}</td><td>${m.outcomes.returned} · ${pct(m.outcomes.returned, m.total)}</td><td>${m.total - m.lanes.Closed}</td><td>₹${num(m.cost)}${m.priced < m.total ? '*' : ''}</td></tr>`
  const head = ['Group', 'Total', 'Delivered', 'Returned', 'Open', 'Recorded spend']
  const { control: a, assisted: b } = trial
  const complete =
    !trial.assignmentIssues &&
    a.total &&
    b.total &&
    a.lanes.Closed === a.total &&
    b.lanes.Closed === b.total
  const lift = complete ? b.outcomes.delivered / b.total - a.outcomes.delivered / a.total : 0
  return `${shift.report(desk, user)}<section class="panel"><div class="details"><h2>Courier outcomes</h2><p>Each carrier and shipment reference counts once. Requested and accepted retries remain open until a final scan.</p></div>
 ${table(
   head,
   Object.entries(desk.carriers)
     .map(([k, m]) => row(carrier(k), m))
     .join(''),
 )}</section>
 <div class="detailgrid"><section class="panel details"><h2>Latest shipment state</h2>
 ${Object.entries(s.outcomes)
   .filter(([, n]) => n)
   .map(
     ([k, n]) =>
       `<div class="meter">${states[k]} <span><i style="width:${(n * 100) / s.total}%"></i></span><strong>${n}</strong></div>`,
   )
   .join('')}</section>
 <section class="panel details"><h2>Evidence and costs</h2>${kv({ 'Recorded cost': '₹' + num(s.cost), 'Complete cost records': s.priced + ' / ' + s.total, 'Recorded staff time': num(s.seconds / 60) + ' min', 'Complete staff time': s.timed + ' / ' + s.total, 'Cancelled or lost': s.outcomes.lost + s.outcomes.cancelled })}
 <p>* Missing costs are excluded from the sum. Complete records require a value on every scan, including explicit zeroes. Staff time is separate.</p></section></div>
 <section class="panel" style="margin-top:18px"><div class="details"><h2>Pilot comparison</h2><p>Only shipments assigned to a group in the input are included. Check the assignment process and sample size before drawing conclusions.</p></div>
 ${table(head, row('Current process', a) + row('Assisted', b))}
 <div class="details"><div class="note">${
   complete
     ? `Delivery difference <b>${num(lift * 100)} percentage points</b> · Return reduction <b>${num((a.outcomes.returned / a.total - b.outcomes.returned / b.total) * 100)} points</b>. ${lift <= 0 ? 'No additional deliveries demonstrated.' : a.priced === a.total && b.priced === b.total && a.timed === a.total && b.timed === b.total ? 'Use the scenario above to include staff and overhead.' : 'Complete billed costs and staff time to compare spend.'} This observational comparison cannot establish causality.`
     : 'Verify both groups and reconcile all final scans before comparing delivery lift.'
 }</div></div></section>`
}
const downloads =
  '<div class="links"><a href="/api/template?type=1" download>↓ Event CSV</a><a href="/api/template?type=2" download>↓ Tracking CSV</a></div>'
function imports() {
  return `<div class="detailgrid"><section class="panel details"><h2>Courier templates</h2><p>Download synthetic rows in either supported layout. Replace the examples with redacted records and keep the headers. Use a stable event ID and a timestamp with an offset.</p><br>${downloads}</section>
 <section class="panel details"><h2>What gets imported</h2><p>Map shipments, scans, actions and trial assignments. Discard names, phone numbers and addresses before preview. Conflicting evidence goes to a supervisor.</p>${user.demo ? `<br>${button('walkthrough', 'View a worked shift', '', 'clock')}` : ''}</section></div>
 <section class="panel" style="margin-top:18px"><div class="details"><h2>Recent imports</h2><p>The latest 20 saved batches in this workspace.</p></div>
 ${desk.imports.length ? table(['Imported · IST', 'Operator', 'Added scans', 'Duplicates', 'Rejected'], desk.imports.map((r) => `<tr><td>${date(r.at)}</td><td>${esc(r.operator)}</td><td>${r.added}</td><td>${r.skipped}</td><td>${r.rejected}</td></tr>`).join('')) : empty('No imports yet')}</section>`
}
async function load() {
  if (view === 'inbox') return
  const id = ++serial
  const result = await api('desk?' + new URLSearchParams(query))
  if (id !== serial) return
  const previous = $('scenario')?.hasAttribute('data-edited')
    ? Object.fromEntries(new FormData($('scenario')))
    : null
  const keepScenario = previous && desk?.trial?.campaign === result.trial.campaign
  desk = result
  const caret = document.activeElement === $('search') ? $('search')?.selectionStart : null
  const scroll = document.querySelector('.tabs')?.scrollLeft || 0
  header()
  const title = {
    queue: 'Delivery exceptions',
    outcomes: 'Delivery outcomes',
    imports: 'Import history',
  }[view]
  $('main').innerHTML =
    `<div class="lead"><div><div class="flex"><h1>${title}</h1>${user.demo ? '<span class="tag demo">Sample data</span>' : ''}</div><p>${view === 'queue' ? 'Prioritized by dispatch cutoff · All times in IST' : view === 'outcomes' ? 'Final carrier scans and costs across all imports' : 'Review incoming files and download sample layouts'}</p></div>
 <div class="actions">${user.role === 'owner' ? (view === 'outcomes' ? button('refresh', 'Refresh', '', 'refresh') : '') + button('manual', 'Add scan', '', 'plus') + button('import', 'Import CSV', 'primary', 'upload') : button('refresh', 'Refresh', '', 'refresh')}</div></div>
 ${view === 'queue' && admin() && desk.summary.total ? `<div class="row refreshRow"><small>Updated ${date(desk.now, false)} IST · ${desk.shift.buckets.overdue} overdue follow-ups</small>${button('rules', 'Review rules', 'link', 'clock')}</div>` : ''}${view === 'imports' ? imports() : cards() + (view === 'queue' ? queue() : outcomes())}
 <div class="flex bottom">${icon('lock', 14)} Read-only pilot · No messages or courier changes</div>`
  if (keepScenario && $('scenario')) {
    for (const [name, value] of Object.entries(previous)) $('scenario').elements[name].value = value
    $('scenario').dataset.edited = 'true'
    $('math').textContent = 'Records refreshed. Calculate again with the current figures.'
  }
  if ($('search') && caret != null) {
    $('search').focus()
    $('search').setSelectionRange(caret, caret)
  }
  if (document.querySelector('.tabs')) document.querySelector('.tabs').scrollLeft = scroll
}
async function detail(id) {
  const d = await api('parcel?id=' + encodeURIComponent(id))
  const c = d.shipment
  current = c
  const timeline = [
    ...shift.events(d),
    ...d.reviews.map((r) => ({ at: r.stamp, title: 'Review · ' + r.choice, detail: r.operator })),
  ].sort((a, b) => b.at - a.at)
  modal(
    c.awb,
    `<div class="row">${carrier(c.carrier)}${tag(c)}</div><div class="note">${esc(c.guidance)}</div>
 ${shift.controls(d, user)}<div>${kv({ Zone: c.zone, Reason: c.reason, 'Last scan': states[c.status], 'Cutoff · IST': date(c.deadline), Attempt: c.attempt, Payment: c.payment_type?.toUpperCase(), 'Carrier action': c.available_actions || 'Unknown', 'Recorded spend': '₹' + num(c.paise / 100) + (c.priced ? '' : ' · partial') })}</div>
 ${user.role === 'viewer' ? kv({ Review: c.decision }) : `<form id="review"><label>Operator review<select name="choice">${opt(pairs(decisions), c.decision)}</select></label><button class="primary">Save review</button></form>`}
 ${user.role !== 'viewer' && c.lane === 'Ready' ? button('practice', 'Rehearse in Inbox', 'primary', 'inbox') : ''}
 <h3>Shipment history · IST</h3><ul class="timeline">${timeline.map((r) => `<li><div>${esc(r.title)}<small>${date(r.at)} · ${esc(r.detail)}</small></div></li>`).join('')}</ul>`,
    true,
  )
  dialog.querySelectorAll('.work').forEach(shift.fields)
}
function upload() {
  modal(
    'Import courier scans',
    `<p>Upload up to five anonymized CSVs. Keep each below 2 MB and 5,000 rows. Use only opaque shipment IDs. Do not include names, addresses, phone numbers or notes.</p>${downloads}
 ${user.demo ? button('exampleFiles', 'Try two sample files', 'ghost', 'box') : ''}
 <form id="upload"><label class="file">${icon('upload', 24)}Choose courier reports<input type="file" accept=".csv,text/csv" multiple id="files"></label>
 <label>Or paste a redacted CSV<textarea id="pasted" rows="4" placeholder="carrier,awb,status,occurred_at"></textarea></label>
 <p>Check the mapping and discard unused fields locally before preview.</p>
 ${user.demo ? '<div class="note">This session contains sample data. Create a workspace to start with an empty ledger.</div>' : ''}
 <button class="primary">Review mapping</button></form>`,
  )
}
const ist = (ts) => new Date(ts + 19800000).toISOString().slice(0, 16)
function manual() {
  const input = (key, name, value = '', type = 'text', rules = '') =>
    `<label>${name}<input name="${key}" type="${type}" value="${value}" ${rules}></label>`
  const choice = (key, name, values) =>
    `<label>${name}<select name="${key}">${opt(values)}</select></label>`
  modal(
    'Add a carrier scan',
    `<p>Record an observed scan against an anonymous reference. Use the same courier and reference for each update.</p>
 <form id="manual"><div class="two">${input('carrier', 'Courier', '', 'text', 'required maxlength="35"') + input('awb', 'Shipment reference', '', 'text', 'required maxlength="64"')}</div>
 <div class="two">${choice('status', 'Scan', states) + input('occurred_at', 'Scan time · IST', ist(Date.now()), 'datetime-local', 'required')}</div>
 <div id="failedFields" class="two">${
   input('attempt_no', 'Attempt number', '', 'number', 'min="1" max="99"') +
   input('deadline_at', 'Cutoff · IST', '', 'datetime-local') +
   choice('reason', 'Reason', {
     '': 'Unknown',
     unreachable: 'Unreachable',
     reschedule: 'Later delivery',
     address_issue: 'Address issue',
     cod_not_ready: 'Cash unavailable',
     refused: 'Refused',
     other: 'Other',
   }) +
   choice('payment_type', 'Payment', { unknown: 'Unknown', cod: 'COD', prepaid: 'Prepaid' }) +
   choice('consent', 'Contact permission', { unknown: 'Unknown', yes: 'Granted', no: 'Declined' }) +
   choice('contact_owner', 'Contact owner', {
     unknown: 'Unknown',
     carrier: 'Courier',
     merchant: 'Merchant',
   }) +
   choice('allowed_action', 'Carrier action', {
     unknown: 'Unknown',
     none: 'None',
     reattempt: 'Re-attempt',
   }) +
   choice('outreach', 'Active courier outreach', {
     unknown: 'Unknown',
     active: 'In progress',
     none: 'None verified',
   }) +
   input('zone', 'Zone code') +
   input('sender_ref', 'Sender reference') +
   input('consent_ref', 'Permission reference') +
   input('recipient_ref', 'Anonymous buyer reference')
 }</div>
 <div class="two">${input('cost_inr', 'Scan cost · ₹', '', 'number', 'min="0" step="0.01"') + input('staff_seconds', 'Staff seconds', '', 'number', 'min="0"')}</div>
 <button class="primary">Preview scan</button></form>`,
  )
}
async function preview(files) {
  pendingFiles = files
  const r = await api('preview', { files })
  revision = r.revision
  modal(
    'Review import',
    `<p>${r.parcels} shipment${r.parcels === 1 ? '' : 's'} across ${r.carriers.length} courier${r.carriers.length === 1 ? '' : 's'}. Existing records are preserved. Check normalized records below. Conflicting versions are held for review.</p>
 ${table(['File', 'New', 'Duplicate', 'Rejected'], r.groups.map((g) => `<tr><td>${g.file}</td><td>${g.added}</td><td>${g.skipped}</td><td>${g.rejected}</td></tr>`).join(''))}
 ${r.preview.length ? table(['File / row', 'Shipment', 'Record', 'Time · IST'], r.preview.map((p) => `<tr><td>${p.file} / ${p.row}</td><td>${esc(p.carrier)} · ${esc(p.awb)}</td><td>${esc(p.record)} ${esc(p.reason)}</td><td>${date(p.at)}</td></tr>`).join('')) : ''}
 ${r.quarantined ? `<p>${r.quarantined} competing versions will go to supervisor review. All affected shipments will be held.</p>` : ''}
 ${r.rejected ? `<h3>${r.rejected} rows flagged</h3><div class="issues">${r.errors.map((e) => `<div>File ${e.file}, row ${e.row} · ${esc(e.message)}</div>`).join('')}</div>` : ''}
 ${r.added || r.quarantined ? `<form id="confirm"><button class="primary">${r.quarantined ? 'Save import and hold conflicts' : 'Import ' + r.added + ' valid scan' + (r.added === 1 ? '' : 's')}</button></form>` : '<p>No new scans to save.</p>'}
 ${button('close', 'Cancel')}`,
  )
}
function workspace() {
  modal(
    'Workspace',
    `<div>${kv({ Workspace: user.name, Username: user.login, Access: user.role })}</div>
 ${
   user.demo
     ? `<p>Sample data is private to this browser session. Switching workspaces leaves the demo behind.</p>${button('register', 'Create a workspace', 'primary')}${button('login', 'Sign in')}`
     : `<p>Private workspace. Sign in again after eight hours.</p>${user.role === 'owner' ? button('team', 'Manage team', 'primary') : ''}`
 }
 <a class="btn" href="/trips">Try the same-trip simulator</a>
 ${button('logout', 'Sign out')}`,
  )
}
const credentials = (login) =>
  `<label>Username<input name="login" autocomplete="username" required minlength="3" maxlength="40"></label><label>Password<input type="password" name="password" required autocomplete="${login ? 'current-password' : 'new-password'}" minlength="12" maxlength="128" placeholder="At least 12 characters"></label>`
function auth(mode) {
  const login = mode === 'login'
  modal(
    login ? 'Sign in' : 'Create a workspace',
    `<form id="account"><input type="hidden" name="mode" value="${mode}">${login ? '' : '<label>Business name<input name="name" required minlength="2" maxlength="48"></label>'}
 ${credentials(login)}<p>Your workspace is stored on this server. Use only redacted data. Use a unique password and save it securely. There is no email recovery.</p><button class="primary">${login ? 'Sign in' : 'Create empty workspace'}</button></form>`,
  )
}
async function team() {
  const users = await api('team')
  modal(
    'Manage team',
    `<div>${users.map((u) => `<div class="key"><b>${esc(u.login)}</b>${esc(u.role)} ${u.role !== 'owner' ? `<button data-remove="${u.id}">Revoke</button>` : ''}</div>`).join('')}</div>
 <p>Reviewers can claim, transfer and review shipments. Supervisors can reassign work, set freshness rules and resolve conflicts. Viewers can read and export. Only the owner can import or manage access.</p>
 <form id="member">${credentials(false)}<label>Role<select name="role"><option value="viewer">Viewer</option><option value="reviewer">Reviewer</option><option value="supervisor">Supervisor</option></select></label><button class="primary">Add team member</button></form>`,
  )
}
document.addEventListener('submit', async (e) => {
  if (e.target.hasAttribute('data-inbox-form')) return
  e.preventDefault()
  if (submission) return
  submission = true
  const f = e.target,
    b = Object.fromEntries(new FormData(f)),
    submit = f.querySelector('button[type="submit"],button.primary')
  if (submit) submit.disabled = true
  try {
    if (f.id === 'account') {
      await api('account', b)
      dialog.close()
      await boot()
    }
    if (f.id === 'member') {
      await api('team', { mode: 'add', ...b })
      await team()
    }
    if (f.id === 'review') {
      const parcel = current.parcel
      await api('review', { ...b, parcel, version: current.version })
      dialog.close()
      await load()
      toast('Review saved')
    }
    if (f.id === 'scenario') $('math').innerHTML = shift.scenario(desk, b)
    if (f.id === 'mapFiles') await mapping.submit(f)
    if (f.id === 'policy') {
      await api('policy', b)
      dialog.close()
      await load()
      toast('Review rule updated')
    }
    if (f.classList.contains('work')) {
      for (const k of ['follow', 'occurred_at']) if (b[k]) b[k] += '+05:30'
      const id = current.parcel
      await api('work', { ...b, parcel: id, version: current.version })
      dialog.close()
      await load()
      toast('Activity saved · No external change')
    }
    if (f.id === 'upload') {
      const files = [...$('files').files]
      if (files.length > 5 || files.some((file) => file.size > 2000000))
        throw Error('Use up to five files of 2 MB each.')
      const raw = await Promise.all(
        files.map(async (f) => {
          try {
            return new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer())
          } catch {
            throw Error('Use UTF-8 encoded CSVs.')
          }
        }),
      )
      if ($('pasted').value.trim()) raw.push($('pasted').value.trim())
      if (!raw.length || raw.length > 5) throw Error('Select or paste 1–5 CSVs.')
      await mapping.start(raw)
    }
    if (f.id === 'manual') {
      for (const name of ['occurred_at', 'deadline_at']) if (b[name]) b[name] += ':00+05:30'
      const csv =
        Object.keys(b).join(',') +
        '\n' +
        Object.values(b)
          .map((v) => '"' + v.replaceAll('"', '""') + '"')
          .join(',')
      await preview([{ csv, manual: true }])
    }
    if (f.id === 'confirm') {
      const r = await api('import', { files: pendingFiles, revision })
      dialog.close()
      await go('queue')
      toast(
        r.added + (r.added === 1 ? ' scan' : ' scans') + ' saved · ' + r.skipped + ' duplicates skipped',
      )
    }
  } catch (err) {
    problem(err)
  } finally {
    submission = false
    if (submit) submit.disabled = false
  }
})
let searchTimer
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') {
    query.q = e.target.value
    query.page = 1
    serial++
    clearTimeout(searchTimer)
    searchTimer = setTimeout(() => load().catch(problem), 200)
  }
})
document.addEventListener('change', (e) => {
  if (e.target.hasAttribute('data-layout')) mapping.choose(e.target)
  if (e.target.name === 'type' && e.target.form?.classList.contains('work')) shift.fields(e.target.form)
  if (e.target.form?.id === 'policy' && e.target.name === 'carrier') {
    const rule = desk.rules[e.target.value]
    for (const k of ['minutes', 'due']) e.target.form.elements[k].value = rule[k]
  }
  const k = e.target.dataset.filter
  if (k) {
    query[k] = e.target.value
    query.page = 1
    load().catch(problem)
  }
  if (e.target.name === 'status') {
    const show = e.target.value === 'failed'
    $('failedFields').style.display = show ? 'grid' : 'none'
    $('failedFields')
      .querySelectorAll('input,select')
      .forEach((i) => (i.disabled = !show))
  }
})
document.addEventListener('keydown', (e) => {
  if (['Enter', ' '].includes(e.key) && e.target.dataset.parcel) {
    e.preventDefault()
    detail(e.target.dataset.parcel).catch(problem)
  }
})
document.addEventListener('click', async (e) => {
  const el = e.target.closest('button,tr[data-parcel]')
  if (!el || submission) return
  const { action: a, lane, parcel, remove } = el.dataset
  try {
    if (el.dataset.jump) return go('queue/' + el.dataset.jump)
    if (a === 'print') return window.print()
    if (el.hasAttribute('data-bucket')) {
      query.bucket = el.dataset.bucket
      query.page = 1
      query.lane = ''
      history.replaceState(null, '', '#queue' + (query.bucket ? '/' + query.bucket : ''))
      await load()
    }
    if (a === 'rules') {
      const rule = Object.values(desk.rules)[0]
      modal(
        'Review rules',
        `<p>Local prioritization only. These limits cannot change carrier cutoffs or authorize contact.</p>
      <form id="policy"><label>Courier<select name="carrier">${opt(pairs(Object.keys(desk.rules)))}</select></label>
      <label>Scan freshness · minutes<input name="minutes" required type="number" min="5" max="1440" value="${rule.minutes}"></label>
      <label>Due soon and first review · minutes<input name="due" required type="number" min="1" max="180" value="${rule.due}"></label><button class="primary">Save rule version</button></form>`,
      )
    }
    if (lane !== undefined) {
      query.lane = lane
      query.page = 1
      await load()
    }
    if (parcel) await detail(parcel)
    if (remove && confirm('Revoke this member’s access immediately?')) {
      await api('team', { mode: 'remove', id: remove })
      await team()
    }
    if (['queue', 'inbox', 'imports', 'outcomes'].includes(a)) await go(a)
    if (a === 'practice' && current) {
      el.disabled = true
      try {
        const c = await api('new', { parcel: current.parcel, lang: 'en' })
        dialog.close()
        await go('inbox/' + c.id)
      } finally {
        el.disabled = false
      }
    }
    if (a === 'close') dialog.close()
    if (a === 'refresh') await load()
    if (a === 'exampleFiles' && user.demo) await mapping.start(await api('shift-files'))
    if (a === 'walkthrough' && user.demo) {
      const rows = await api('walkthrough')
      modal(
        'A shift with two couriers',
        `<p>Simulation · Starts with an empty ledger at 14:05 IST. Follow Blue and Red as they use the same reference, P17. The steps run separately from your workspace.</p>
      <ul class="timeline">${rows.map((r) => `<li><div><strong>${r.IST} · ${esc(states[r.status])}</strong><small>${esc(r.note)} · Owner ${esc(r.owner)} · Delivered ${r.delivered}</small></div></li>`).join('')}</ul>
      ${button('exampleFiles', 'Try two sample files', 'primary', 'box')}`,
      )
    }
    if (a === 'import') upload()
    if (a === 'manual') manual()
    if (a === 'reset') {
      history.replaceState(null, '', '#queue')
      query = {}
      await load()
    }
    if (a === 'prev' || a === 'next') {
      query.page = desk.page + (a === 'prev' ? -1 : 1)
      await load()
    }
    if (a === 'workspace') workspace()
    if (a === 'team') await team()
    if (a === 'register' || a === 'login') auth(a)
    if (a === 'logout') {
      await api('logout', {})
      dialog.close()
      user = null
      welcome()
    }
    if (a === 'demo') await boot(true)
  } catch (err) {
    problem(err)
  }
})
document.addEventListener('input', (e) => {
  if (e.target.form?.id === 'scenario') e.target.form.dataset.edited = 'true'
})
setInterval(() => {
  if (
    user &&
    !dialog.open &&
    !document.hidden &&
    !$('scenario')?.matches('[data-edited]') &&
    !document.activeElement?.matches('tr[data-parcel],button:focus-visible') &&
    document.activeElement?.tagName !== 'INPUT' &&
    document.activeElement?.tagName !== 'SELECT'
  )
    load().catch(problem)
}, 30000)
async function start() {
  const mode = new URLSearchParams(location.search).get('account')
  if (mode === 'login' || mode === 'register') {
    history.replaceState(null, '', '/desk' + location.hash)
    await boot()
    if (!user || user.demo) auth(mode)
    else workspace()
    return
  }
  await boot(!(await api('session')).user)
}
start().catch((err) => {
  welcome()
  problem(err)
})
