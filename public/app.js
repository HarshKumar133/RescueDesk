const paths = {
  inbox: 'M3 4h18v16H3z M3 13h5l2 3h4l2-3h5',
  chart: 'M4 4v16h17 M9 15V9m5 6V4m5 11v-4',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  down: 'm6 9 6 6 6-6',
  back: 'm15 5-7 7 7 7',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  chat: 'M21 11.5a9 9 0 0 1-13 8L3 21l1.4-5a9 9 0 1 1 16.6-4.5M8 10h8M8 14h5',
  check: 'M21 12a9 9 0 1 1-6-8.5M8 11l4 4 9-10',
  rescue: 'M12 3 4 6v6q0 6 8 10 8-4 8-10V6zM8.5 12l2.5 2.5 5-5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  filter:
    'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  takeover: 'M3 15v-3a9 9 0 0 1 18 0v6q0 3-4 3h-4M3 12h4v6H5q-2 0-2-2ZM21 12h-4v6h4',
  external: 'M13 4h7v7m0-7-10 10M10 5H4v15h15v-6',
  send: 'M3 3l18 9-18 9 2-9-2-9zm2 9h16',
  box: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M8 4l9 5',
  copy: 'M8 8h12v13H8zM16 5V3H4v13h1',
  timeline: 'M3 12a9 9 0 1 0 2-6l-2 3m0-6v6h6m3-2v5l4 2',
  ai: 'M10 3q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9zM19 2v6m-3-3h6',
  tick: 'm2 13 4 4L16 7m-6 8 2 2L22 7',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v6m0-10v.5',
}
const icon = (name, size = 17) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
const logo =
  '<svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#3657de"/><path fill="#fff" d="m6 12 12-6 12 6-12 6zm1 3 10 5v10L7 25z"/><path fill="#a9c6ff" d="m19 20 10-5v10l-10 5z"/><path stroke="#3657de" stroke-width="2" d="m12 9 12 6v5"/></svg>'
const reasons = {
  CUSTOMER_NOT_REACHABLE: 'Unreachable',
  ADDRESS_ISSUE: 'Address issue',
  COD_NOT_READY: 'COD not ready',
  CUSTOMER_REFUSED: 'Refused',
  FUTURE_DELIVERY_REQUESTED: 'Future delivery',
}
const langs = { en: 'English', hi: 'हिन्दी', hinglish: 'Hinglish', ta: 'தமிழ்' }
const $ = (id) => document.getElementById(id)
const esc = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const time = (at) =>
  new Date(at).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
    hour12: true,
  })
const day = (at) =>
  new Date(at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric' })
const ago = (at) => {
  const m = Math.floor((Date.now() - at) / 60000)
  return m < 1 ? 'Now' : m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : day(at)
}
const done = (c) => ['Closed', 'Resolved', 'Opted out'].includes(c.status)
const chip = (c) => `<span class="pill ${esc(c.status)}">${esc(c.status)}</span>`
const avatar = (name) => {
  const colors = [
    ['#e3ebff', '#355bc5'],
    ['#fde4e9', '#b24466'],
    ['#e1f3ee', '#197559'],
    ['#f0e3ff', '#8045be'],
    ['#ffe9d9', '#ac5926'],
  ]
  const [bg, fg] = colors[[...name].reduce((s, k) => s + k.charCodeAt(0), 0) % 5]
  return `<span class="avatar" style="--tint:${bg};--ink:${fg}">${esc(
    name
      .split(' ')
      .map((s) => s[0])
      .slice(0, 2)
      .join(''),
  )}</span>`
}
let queueLimit = 60,
  queueSnapshot = ''
let toastTimer,
  desk,
  selected,
  detail,
  tab = 'All',
  query = '',
  filters = {},
  analytics = false,
  busy = false,
  last = '',
  loading = false
const token = () => sessionStorage.getItem('ops')
const chat = location.pathname.startsWith('/chat/') ? location.pathname.split('/')[2] : null
function toast(msg) {
  $('toast').textContent = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').textContent = ''), 3500)
}
async function api(path, body) {
  const res = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(!chat && token() ? { Authorization: 'Bearer ' + token() } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    if (res.status === 401) sessionStorage.removeItem('ops')
    throw Error((await res.json()).error)
  }
  return res.json()
}
function shell() {
  $('app').innerHTML = `<header><div class="brand">${logo}<span>Rescue<b>Desk</b></span></div>
 <nav><button aria-label="Inbox" data-do="inbox" class="${analytics ? '' : 'current'}">${icon('inbox', 18)}<span>Inbox</span></button><button aria-label="Analytics" data-do="analytics" class="${analytics ? 'current' : ''}">${icon('chart', 18)}<span>Analytics</span></button></nav>
 <div class="flex"><button class="workspace" data-do="workspace" title="Workspace">${icon('layers')}<span>${desk.live ? 'TMS sandbox' : 'Demo workspace'}</span>${icon('down', 14)}</button><div class="profile"><span class="avatar">OP</span></div></div></header>
 <main><div class="between title"><div class="flex"><h1>${analytics ? 'Analytics' : 'Rescue inbox'}</h1><span id="live" class="pill green"><i class="dot"></i>Live</span></div>
 ${desk.live ? '<small id="sync"></small>' : `<button class="btn primary" data-do="new">${icon('plus', 18)} New conversation</button>`}</div>
 <div class="metrics" id="metrics"></div>
 ${
   analytics
     ? '<div id="analytics" class="analytics"></div>'
     : `<div class="desk"><aside class="queue"><div class="qhead"><div class="between"><div class="flex"><h2>Conversations</h2><span id="count" class="count"></span></div><button data-do="filter" id="filter" class="icon" title="Filter conversations">${icon('filter')}</button></div>
 <label class="search">${icon('search', 16)}<input id="search" type="search" aria-label="Search conversations" placeholder="Search name, AWB or brand" value="${esc(query)}"></label><div class="tabs" id="tabs"></div></div><div id="list"></div></aside>
 <section id="conversation" class="conversation"></section><aside id="details" class="details"></aside></div>`
 }</main>`
  if ($('search'))
    $('search').oninput = (e) => {
      query = e.target.value
      queue()
    }
  last = ''
  queueSnapshot = ''
}
function trend(rows, color, id) {
  // Cumulative case counts across the actual time range, in twelve buckets.
  const from = Math.min(...desk.list.map((c) => c.created)),
    to = Date.now()
  const data = Array.from({ length: 13 }, (_, i) => {
    const t = from + ((to - from) * i) / 12
    const reached = rows.filter((c) => (c.closed || c.created) <= t)
    if (id === 'rescue')
      return reached.length / Math.max(1, desk.list.filter((c) => c.created <= t).length)
    if (id === 'clock') {
      const values = reached.map((c) => c.closed - c.created).sort((a, b) => a - b)
      const mid = Math.floor(values.length / 2)
      return values.length ? (values[mid] + values[Math.floor((values.length - 1) / 2)]) / 2 : 0
    }
    return reached.length
  })
  const points = data.map((n, i) => i * 8 + ',' + (36 - (30 * n) / Math.max(1, ...data))).join(' ')
  return `<svg class="chart" viewBox="0 0 96 42" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".19"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><polygon points="0,42 ${points} 96,42" fill="url(#${id})"/><polyline points="${points}" stroke="${color}" fill="none" stroke-linejoin="round" stroke-width="2"/></svg>`
}
function metrics() {
  const all = desk.list,
    resolved = all.filter((c) => c.status === 'Resolved'),
    rescued = resolved.filter((c) => c.outcome !== 'rto')
  const duration = resolved.map((c) => (c.closed - c.created) / 60000).sort((a, b) => a - b)
  const med = duration.length
    ? Math.round(
        (duration[Math.floor(duration.length / 2)] + duration[Math.floor((duration.length - 1) / 2)]) /
          2,
      )
    : null
  const cards = [
    ['Chats opened', all.length, 'chat', 'blue', '#5578f1', all.map((c) => ({ ...c, closed: null }))],
    ['Resolved', resolved.length, 'check', 'green', '#21b787', resolved],
    [
      'Recovery actions',
      all.length ? ((100 * rescued.length) / all.length).toFixed(1).replace('.0', '') + '%' : '—',
      'rescue',
      'violet',
      '#9962df',
      rescued,
    ],
    [
      'Median resolution',
      med === null ? '—' : med < 1 ? '<1 min' : med + ' min',
      'clock',
      'amber',
      '#e69a32',
      resolved,
    ],
  ]
  $('metrics').innerHTML = cards
    .map(
      ([name, n, i, color, hex, rows]) =>
        `<div class="metric"><div class="badge ${color}">${icon(i, 23)}</div><div><span class="muted">${name}</span><strong>${n}</strong></div>${trend(rows, hex, i)}</div>`,
    )
    .join('')
  if ($('sync')) $('sync').textContent = desk.sync
  if (!analytics) return
  const bars = (name, labels, field) =>
    `<section class="panel"><h2>${name}</h2>${Object.entries(labels)
      .map(([value, label]) => {
        const n = all.filter((c) => c[field] === value).length
        return `<div class="between"><span>${label}</span><b>${n}</b></div><div class="track"><div style="width:${(100 * n) / (all.length || 1)}%"></div></div>`
      })
      .join('')}</section>`
  const cost = all.reduce((s, c) => s + c.sent, 0) * desk.price
  $('analytics').innerHTML =
    bars('Failures by reason', reasons, 'reason') +
    bars(
      'Confirmed outcomes',
      {
        reattempt: 'Re-attempt scheduled',
        address_update: 'Address updated',
        prepaid: 'Prepaid pending',
        rto: 'Return confirmed',
        opt_out: 'Opted out',
      },
      'outcome',
    ) +
    `<section class="panel"><h2>Estimated messaging cost</h2><h1>${rescued.length ? '₹' + (cost / rescued.length).toFixed(2) : '—'} per recovery action</h1><p>₹${cost.toFixed(2)} total at ₹${desk.price} per outbound message. Includes reminders and ops replies. Excludes staffing and hosting.</p></section>
 <section class="panel"><h2>How to read these numbers</h2><p>${all.filter((c) => c.replied).length} customers replied. ${rescued.length} of ${all.length} chats have a confirmed recovery action. A recovery action is a scheduled delivery, updated address or prepaid switch. Final delivery is still unverified. Resolved also includes confirmed returns. Median time runs from first contact to acceptance.</p></section>`
}
function queue() {
  const signature = JSON.stringify([
    query,
    tab,
    filters,
    selected,
    queueLimit,
    Math.floor(Date.now() / 60000),
    desk.list.map((c) => [c.id, c.updated, c.status]),
  ])
  if (signature === queueSnapshot) return
  queueSnapshot = signature
  const rows = desk.list.filter(
    (c) =>
      (tab === 'All' || (tab === 'Open' ? !done(c) : c.status === tab)) &&
      Object.entries(filters).every(([k, v]) => !v || c[k] === v) &&
      [c.name, c.brand, c.awb].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  $('count').textContent = rows.length
  $('filter').classList.toggle('blue', Object.values(filters).some(Boolean))
  $('tabs').innerHTML = ['All', 'Open', 'Needs ops', 'Resolved']
    .map((t) => `<button data-tab="${t}" class="${tab === t ? 'selected' : ''}">${t}</button>`)
    .join('')
  $('list').innerHTML =
    rows
      .slice(0, queueLimit)
      .map(
        (c) =>
          `<button data-id="${c.id}" class="row ${selected === c.id ? 'active' : ''}">${avatar(c.name)}<span class="rbody"><span class="between"><strong>${esc(c.name)}</strong><small>${ago(c.updated)}</small></span><span class="between"><span class="reason clip">${reasons[c.reason]}</span>${chip(c)}</span></span></button>`,
      )
      .join('') || '<div class="empty">No conversations match.</div>'
  if (rows.length > queueLimit)
    $('list').insertAdjacentHTML(
      'beforeend',
      '<button class="row" data-do="more">Show more conversations</button>',
    )
}
function details(c) {
  const fields = {
    AWB: `<span class="flex">${esc(c.awb)}<button class="copy" title="Copy AWB" data-do="copy">${icon('copy', 14)}</button></span>`,
    Brand: esc(c.brand),
    City: esc(c.city),
    Payment:
      c.outcome === 'prepaid'
        ? 'Prepaid pending'
        : esc(c.payment) +
          (c.payment === 'COD' ? ' · ₹' + Number(c.amount).toLocaleString('en-IN') : ''),
    Attempt: '#' + esc(c.attempt),
    'NDR reason': reasons[c.reason],
  }
  const events = c.events
    .map((e) => ({
      ...e,
      text:
        e.role === 'system'
          ? e.text
          : { customer: 'Customer replied', ops: 'Ops replied', agent: 'AI message sent' }[e.role],
    }))
    .reverse()
  return `<section class="block"><h2>${icon('box', 19)}Shipment details</h2>${Object.entries(fields)
    .map(([k, v]) => `<div class="ticket"><span class="muted">${k}</span><b>${v}</b></div>`)
    .join('')}</section>
 <section class="block"><h2>${icon('timeline', 19)}Activity timeline</h2><div class="timeline">${events.map((e) => `<div class="event"><i></i><div>${esc(e.text)}<small>${day(e.at)} · ${time(e.at)}</small></div></div>`).join('')}</div></section>`
}
function thread(c) {
  const human = !chat && c.status === 'Human'
  const events = c.events.filter((e) => e.role !== 'system')
  const top = chat
    ? `<div class="person"><div class="flex">${logo}<div><h2>Dellivery</h2><small>${esc(c.brand)} · ${esc(c.awb)}</small></div></div>${icon('chat', 23)}</div>`
    : `<div class="person"><div class="flex"><button data-do="back" class="mobile" title="Back">${icon('back')}</button>${avatar(c.name)}<div><h2 class="clip">${esc(c.name)}</h2><small>${langs[c.lang]} · ${human ? 'Ops active' : done(c) ? c.status : c.status === 'Needs ops' ? 'Needs ops' : 'AI active'}</small></div></div>
 <div class="tools">${done(c) ? chip(c) : `<button class="btn" title="${human ? 'Resume AI' : 'Take over'}" data-do="${human ? 'release' : 'takeover'}" ${c.blocked || c.wrongRecipient || (human && c.changeRequest) ? 'disabled' : ''}>${icon(human ? 'ai' : 'takeover')}<span>${human ? 'Resume AI' : 'Take over'}</span></button>`}
 <button class="icon info" title="Shipment details" data-do="info">${icon('info')}</button>
 <a class="btn icon" title="Open customer chat" aria-label="Open customer chat" target="_blank" rel="noopener" href="/chat/${c.id}">${icon('external')}</a></div></div>`
  let current = ''
  const history = events
    .map((e) => {
      const out = chat ? e.role === 'customer' : e.role !== 'customer'
      const d = day(e.at)
      const stamp =
        d !== current ? `<span class="date">${d === day(Date.now()) ? 'Today' : d}</span>` : ''
      current = d
      return (
        stamp +
        `<div class="bubble ${out ? 'out' : ''}">${!chat && out ? `<b>${icon(e.role === 'ops' ? 'user' : 'ai', 14)} ${e.role === 'ops' ? 'Ops team' : 'Rescue AI'}</b>` : ''}${esc(e.text)}<time>${time(e.at)} ${out ? icon('tick', 15) : ''}</time></div>`
      )
    })
    .join('')
  const localized = {
    hi: ['हाँ', 'नहीं'],
    ta: ['ஆம்', 'இல்லை'],
    hinglish: ['Haan', 'Nahi'],
    en: ['Yes', 'No'],
  }
  const choices =
    c.status === 'Resolved' || c.status === 'Needs ops'
      ? []
      : c.pending
        ? localized[c.lang]
        : c.reason === 'ADDRESS_ISSUE'
          ? desk?.live ||
            !['Mumbai', 'New Delhi', 'Chennai', 'Bengaluru', 'Pune', 'Lucknow'].includes(c.city)
            ? []
            : [
                'Flat 8, Hill Road, near SBI ATM, ' +
                  {
                    Mumbai: '400013',
                    'New Delhi': '110016',
                    Chennai: '600020',
                    Bengaluru: '560038',
                    Pune: '411021',
                    Lucknow: '226010',
                  }[c.city],
              ]
          : c.reason === 'COD_NOT_READY'
            ? ['Pay online', 'Reschedule']
            : ['Tomorrow morning', 'Return it']
  const form =
    (done(c) && c.status !== 'Resolved') || c.wrongRecipient
      ? `<div class="composer"><div class="flex muted">${icon('check')} ${c.status === 'Opted out' ? 'Opted out' : c.status === 'Closed' || c.wrongRecipient ? 'Chat closed' : 'Conversation resolved'}</div></div>`
      : `<form id="send" class="composer">${chat ? '' : `<div class="foot"><span class="flex">${icon(human ? 'takeover' : 'user', 15)} ${human ? 'Reply as ops' : 'Reply as customer'}</span>${human ? 'AI paused' : `<div class="chips">${choices.map((x) => `<button type="button" data-reply="${x}">${x}</button>`).join('')}</div>`}</div>`}
 <div class="entry"><input id="reply" maxlength="1200" required autocomplete="off" placeholder="${c.status === 'Resolved' ? 'Request a change or send STOP…' : 'Type a message…'}" aria-label="Message"><button class="icon primary" title="Send message">${icon('send', 18)}</button></div></form>`
  const keep = detail?.id === c.id && detail?.status === c.status
  const draft = keep ? $('reply')?.value : ''
  const focus = document.activeElement === $('reply')
  $('conversation').innerHTML = top + '<div class="messages" id="messages">' + history + '</div>' + form
  $('messages').scrollTop = $('messages').scrollHeight
  if (draft && $('reply')) $('reply').value = draft
  if (focus) $('reply')?.focus()
  if ($('send'))
    $('send').onsubmit = (e) => {
      e.preventDefault()
      send($('reply').value)
    }
  if (!chat) $('details').innerHTML = details(c)
  detail = c
  last = JSON.stringify(c)
}
async function refresh() {
  if (loading || busy) return
  loading = true
  try {
    if (!chat) {
      const data = await api('inbox')
      if (busy) return
      const reset = !desk || desk.live !== data.live
      desk = data
      if (reset) {
        selected = null
        shell()
      }
      $('live').innerHTML = '<i class="dot"></i>Live'
      $('live').className = 'pill green'
      metrics()
      if (analytics) return
      selected ??= desk.list[0]?.id
      queue()
      if (!selected) {
        $('conversation').innerHTML = '<div class="empty">Waiting for shipments…</div>'
        return
      }
    }
    if (chat && !$('conversation'))
      $('app').innerHTML =
        '<div class="standalone"><section class="conversation" id="conversation"></section></div>'
    const id = selected
    const c = await api(chat ? 'chat/' + chat : 'cases/' + id)
    if (id === selected && !busy && !analytics && JSON.stringify(c) !== last) thread(c)
  } catch (e) {
    if ($('live')) {
      $('live').textContent = 'Offline'
      $('live').className = 'pill red'
    }
    if (!$('conversation') || (chat && !detail))
      $('app').innerHTML = '<div class="empty">Unable to load this conversation. Retrying…</div>'
    toast(e.message)
  } finally {
    loading = false
  }
}
async function send(text, mode) {
  if (busy || (!mode && !text.trim())) return
  busy = true
  const id = selected
  const input = $('reply')
  if (input) input.disabled = true
  try {
    const c = await api(
      chat
        ? 'chat/' + chat
        : 'cases/' + id + '/' + (mode || (detail.status === 'Human' ? 'ops' : 'customer')),
      { text },
    )
    if (id === selected && !analytics) {
      if (input) input.value = ''
      thread(c)
      $('reply')?.focus()
    }
  } catch (e) {
    toast(e.message)
    if (input) input.disabled = false
  } finally {
    busy = false
    refresh()
  }
}
const opts = (items, chosen) =>
  Object.entries(items)
    .map(
      ([k, label]) =>
        `<option value="${esc(k)}" ${chosen === k ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('')
function dialog(action) {
  const modal = $('modal')
  const select = (k, label, items) =>
    `<label>${label}<select name="${k}">${opts(action === 'filter' ? { '': 'All', ...items } : items, filters[k])}</select></label>`
  const fields = select('reason', 'Failure reason', reasons) + select('lang', 'Language', langs)
  const dict = {
    new: [
      'New conversation',
      '<p>Start a simulated delivery with a fictional customer.</p>' + fields,
      'Start conversation',
    ],
    filter: [
      'Filter conversations',
      fields +
        select('brand', 'Brand', Object.fromEntries(desk.list.map((c) => [c.brand, c.brand]))) +
        select(
          'status',
          'Status',
          Object.fromEntries([...new Set(desk.list.map((c) => c.status))].map((s) => [s, s])),
        ),
      'Apply filters',
    ],
    workspace: desk.live
      ? [
          'TMS sandbox',
          '<p>This desk reads the configured sandbox. Confirmations update those shipments.</p>',
          'Switch to demo',
        ]
      : [
          'Demo workspace',
          '<p>These simulated shipments are private to this browser. Try a customer reply, open the customer chat or take over as an operator.</p>' +
            (desk.configured
              ? '<label>Ops access token<input name="token" type="password" required></label>'
              : '<p>To connect the TMS desk, configure the sandbox key and ops token on the server.</p>'),
          desk.configured ? 'Open TMS desk' : 'Done',
        ],
    info: ['Shipment', detail ? details(detail) : '', 'Done'],
  }
  const [title, body, button] = dict[action]
  modal.innerHTML = `<form><div class="between"><h2>${title}</h2><button class="icon" type="button" data-do="close" title="Close">${icon('close')}</button></div>${body}<button class="btn primary">${button}</button>${action === 'filter' ? '<button type="button" data-do="clear">Clear filters</button>' : ''}</form>`
  modal.querySelector('form').onsubmit = async (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    modal.close()
    try {
      if (action === 'new') {
        const c = await api('new', data)
        selected = c.id
        query = ''
        filters = {}
        tab = 'All'
        analytics = false
        shell()
        thread(c)
        document.body.classList.add('viewing')
      }
      if (action === 'filter') {
        filters = data
        tab = 'All'
        queue()
      }
      if (action === 'workspace') {
        if (desk.live) sessionStorage.removeItem('ops')
        else if (data.token) sessionStorage.setItem('ops', data.token)
        filters = {}
        query = ''
        tab = 'All'
      }
      refresh()
    } catch (err) {
      toast(err.message)
    }
  }
  modal.showModal()
}
document.addEventListener('click', async (e) => {
  const button = e.target.closest('button')
  if (!button || busy) return
  const { do: action, id, tab: t, reply } = button.dataset
  if (t) {
    tab = t
    queue()
  }
  if (id) {
    selected = id
    queue()
    document.body.classList.add('viewing')
    if (detail?.id !== id) {
      $('conversation').innerHTML = '<div class="empty">Loading…</div>'
      last = ''
      try {
        const c = await api('cases/' + id)
        if (selected === id && !analytics) thread(c)
      } catch (e) {
        toast(e.message)
      }
    }
  }
  if (reply) send(reply)
  if (['new', 'filter', 'workspace', 'info'].includes(action)) dialog(action)
  if (action === 'more') {
    queueLimit += 60
    queue()
  }
  if (action === 'close') $('modal').close()
  if (action === 'clear') {
    filters = {}
    tab = 'All'
    queue()
    $('modal').close()
  }
  if (action === 'back') document.body.classList.remove('viewing')
  if (action === 'copy') {
    try {
      await navigator.clipboard.writeText(detail.awb)
      toast('AWB copied')
    } catch {
      toast(detail.awb)
    }
  }
  if (action === 'takeover' || action === 'release') send('', action)
  if (action === 'inbox' || action === 'analytics') {
    analytics = action === 'analytics'
    document.body.classList.remove('viewing')
    shell()
    metrics()
    if (!analytics) {
      queue()
      if (detail) thread(detail)
    }
  }
})
if (chat)
  $('app').innerHTML =
    '<div class="standalone"><section class="conversation" id="conversation"></section></div>'
refresh()
setInterval(() => {
  if (!document.hidden) refresh()
}, 3500)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh()
})
