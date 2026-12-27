import { choices, tr } from './labels.js'
const languages = { en: 'English', hi: 'हिन्दी', hinglish: 'Hinglish', ta: 'தமிழ்' }
const reasons = {
  CUSTOMER_NOT_REACHABLE: 'Unreachable',
  ADDRESS_ISSUE: 'Address issue',
  COD_NOT_READY: 'Cash unavailable',
  CUSTOMER_REFUSED: 'Refused',
  FUTURE_DELIVERY_REQUESTED: 'Later delivery',
}
const drafts = new Map()
export const clearDrafts = () => drafts.clear()
const status = (c) => (c.status === 'Resolved' ? 'Chat resolved' : c.status)
const closed = (c) => ['Closed', 'Resolved', 'Opted out'].includes(c.status)
const time = (ts) =>
  new Date(ts).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  })
const initials = (name) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
export function mountInbox({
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
  customer,
}) {
  const $ = (id) => document.getElementById(id)
  const key = (c) =>
    [user.team, user.id, c.id, !customer && c.status === 'Human' ? 'human' : 'buyer'].join('|')
  function saveDraft() {
    if (conversation && $('draft')) {
      const field = $('draft')
      if (field.value)
        drafts.set(key(conversation), {
          text: field.value,
          start: field.selectionStart,
          end: field.selectionEnd,
        })
      else drafts.delete(key(conversation))
    }
  }
  const viewer = user.role === 'viewer'
  let active = true,
    busy = false,
    selected = id,
    conversation,
    rows = [],
    category = '',
    serial = 0
  const avatar = (c) => `<span class="face f${c.name.charCodeAt(0) % 5}">${esc(initials(c.name))}</span>`
  const pill = (c) =>
    `<span class="chat-status ${closed(c) ? 'settled' : c.status === 'Needs ops' ? 'attention' : c.status === 'Human' ? 'human' : ''}">${esc(status(c))}</span>`
  const root = $('main')
  root.innerHTML = `<div class="lead chat-lead"><div class="flex"><h1>${customer ? 'Customer view' : 'Inbox'}</h1><span class="tag demo">Simulation</span></div>
  <div class="flex">${customer ? `<a class="btn" href="#inbox/${esc(id)}">Back to Inbox</a>` : `<span id="summary"></span>${viewer ? '' : button('newChat', 'New conversation', 'primary', 'plus')}`}</div></div>
  <section id="mail" class="panel mailbox ${customer ? 'as-buyer' : ''} ${id ? 'reading' : ''}">
  <aside class="threads">
    <div class="mailfilters"><label>${icon('search')}<input type="search" id="findChat" aria-label="Search conversations" placeholder="Search name, AWB or brand"></label>
    <div><select id="chatLang" aria-label="Filter by language">${opt({ '': 'All languages', ...languages })}</select>
    <select id="chatReason" aria-label="Filter by reason">${opt({ '': 'All reasons', ...reasons })}</select></div></div>
    <div class="chattabs" id="chattabs"></div>
    <div id="contactList">Loading…</div></aside>
  <div id="thread" class="thread"></div><aside id="context" class="context"></aside></section>
  <div class="flex bottom">${icon('lock', 14)} Practice only · Use fictional details. No customer or courier receives messages.</div>`
  function filter() {
    const q = $('findChat').value.trim().toLowerCase()
    const rowsHere = rows.filter(
      (c) =>
        (!q || [c.awb, c.name, c.brand].join(' ').toLowerCase().includes(q)) &&
        (!$('chatLang').value || c.lang === $('chatLang').value) &&
        (!$('chatReason').value || c.reason === $('chatReason').value),
    )
    const groups = {
      All: rowsHere,
      Open: rowsHere.filter((c) => !closed(c)),
      Ops: rowsHere.filter((c) => ['Needs ops', 'Human'].includes(c.status)),
      Done: rowsHere.filter(closed),
    }
    $('chattabs').innerHTML = Object.entries(groups)
      .map(
        ([key, list]) =>
          `<button data-group="${key}" aria-pressed="${(category || 'All') === key}">${key} <span>${list.length}</span></button>`,
      )
      .join('')
    $('contactList').innerHTML =
      groups[category || 'All']
        .map(
          (
            c,
          ) => `<button class="contact ${selected === c.id ? 'chosen' : ''}" data-chat="${c.id}">${avatar(c)}<span class="contactText"><span class="row"><b>${esc(c.name)}</b><time>${time(c.updated)}</time></span>
    <span class="snippet">${esc(c.preview)}</span><span class="row">${pill(c)}<small>${reasons[c.reason]}</small></span></span></button>`,
        )
        .join('') ||
      `<p class="noChat">${rows.length ? 'No conversations match your filters.' : 'Start a conversation or choose a ready shipment.'}</p>`
  }
  function stats() {
    if (customer) return
    const resolved = rows.filter((c) => c.status === 'Resolved')
    const actions = resolved.filter((c) =>
      ['address_update', 'reattempt', 'prepaid'].includes(c.outcome),
    ).length
    const mins = resolved.map((c) => (c.closed - c.created) / 60000).sort((a, b) => a - b)
    const n = mins.length
    const median = n
      ? Math.round((mins[Math.floor(n / 2)] + mins[Math.floor((n - 1) / 2)]) / 2) + 'm'
      : '—'
    $('summary').innerHTML =
      `<span><b>${rows.length}</b> opened</span><span><b>${n}</b> chats resolved</span><span title="Accepted retry, address or prepaid requests per opened chat"><b>${rows.length ? Math.round((actions / rows.length) * 100) + '%' : '—'}</b> recovery actions</span><span><b>${median}</b> median resolution</span>`
  }
  function draw(c) {
    const human = c.status === 'Human' && !customer
    const pending = c.changeRequest || c.wrongRecipient
    const disabled =
      viewer ||
      c.contactHeld ||
      (human && c.otherHuman) ||
      c.wrongRecipient ||
      c.status === 'Opted out' ||
      c.status === 'Closed'
    const prev = conversation
    const keep = prev?.id === c.id && prev?.status === c.status
    saveDraft()
    const draft = drafts.get(key(c))
    const previous = $('history')
    const top =
      prev?.id === c.id &&
      previous &&
      previous.scrollHeight - previous.clientHeight - previous.scrollTop > 25
        ? previous.scrollTop
        : null
    const side = keep ? $('context').scrollTop : 0
    const focused = keep && document.activeElement === $('draft')
    conversation = c
    const history = c.events
      .filter((e) => e.role !== 'system')
      .map((e) => {
        const out = customer ? e.role === 'customer' : e.role !== 'customer'
        return `<div class="msg ${out ? 'mine' : ''}"><strong>${customer ? (out ? tr(c, 'you') : esc(c.brand)) : e.role === 'ops' ? 'Ops team' : e.role === 'agent' ? 'Rescue AI' : esc(c.name.split(' ')[0])}</strong>${esc(e.text)}<time>${time(e.at)}</time></div>`
      })
      .join('')
    const timeline = c.events
      .slice()
      .reverse()
      .map(
        (e) =>
          `<li><div>${esc(e.role === 'system' ? e.text : { agent: 'AI message sent', ops: 'Ops replied', customer: 'Customer replied' }[e.role])}<small>${date(e.at)} IST</small></div></li>`,
      )
      .join('')
    const evidence = `<div class="evidence"><b>Practice · ${esc(status(c))}</b>${c.parcel ? 'Carrier scan · ' + esc(c.carrierStatus) + ' · ' + esc(c.permission) + ' permission' : 'No linked carrier scan'}<small>${Math.max(0, Math.floor((Date.now() - c.created) / 60000))} min elapsed · ${closed(c) ? 'Conversation ended' : 'Review by ' + date(c.escalateAt) + ' IST'}</small><small>Case · ${esc(c.assignee || 'Unassigned')} ${c.human ? ' · Chat operator ' + esc(c.human) : ''}</small>${c.pending ? 'Awaiting confirmation · ' + esc(c.pending.kind) : c.changeRequest ? 'Check booking with dispatch' : ''}</div>`
    const info = `${evidence}<h3>${icon('box')} Shipment details</h3><div>${kv({ AWB: c.awb, [c.parcel ? 'Courier' : 'Brand']: c.brand, 'City / zone': c.city, Payment: c.outcome === 'prepaid' ? 'Prepaid pending' : c.payment + (c.amount ? ' · ₹' + c.amount.toLocaleString('en-IN') : ''), Attempt: '#' + c.attempt, Reason: reasons[c.reason] })}</div>${c.parcel ? button('parcelInfo', 'View shipment', 'link') : ''}<h3>${icon('clock')} Activity timeline</h3><ul class="timeline">${timeline}</ul>`
    $('context').innerHTML = customer ? '' : info
    const header = `<div class="threadTop"><div class="flex">${customer ? '' : button('contacts', 'Back to conversations', 'icon ghost mobile-back', 'back')}${customer ? icon('truck', 22) : avatar(c)}<div><h2>${esc(customer ? c.brand : c.name)}</h2><small>${languages[c.lang]} · ${esc(customer ? c.awb : status(c))}</small></div></div>
    ${customer ? '' : `<div class="flex">${closed(c) || viewer || pending || (human && !c.canRelease) || (c.contactHeld && !human) ? '' : button(human ? 'release' : 'takeover', human ? 'Resume AI' : 'Take over', 'take', human ? 'star' : 'user')}${button('info', 'Shipment details', 'icon ghost show-info', 'info')}<a class="btn icon ghost" target="_blank" rel="noopener" aria-label="Open customer chat" title="Open customer chat" href="#customer/${c.id}">${icon('external')}</a></div>`}</div>`
    const chips = choices(c)
      .map((t) => `<button type="button" data-quick="${esc(t)}">${esc(t)}</button>`)
      .join('')
    $('thread').innerHTML =
      header +
      `<div class="chat-log" id="history" role="log"><span class="stamp">${date(c.created)} IST</span>${history}${pending && !customer ? '<div class="stamp">Verify with dispatch before taking further action</div>' : ''}</div>` +
      (disabled
        ? `<div class="composer">${viewer ? 'Read-only access' : c.contactHeld ? tr(c, 'held') : human && c.otherHuman ? 'Assigned to ' + esc(c.human) : tr(c, c.status === 'Opted out' ? 'stopped' : 'closed')}</div>`
        : `<form class="composer" id="compose" data-inbox-form><div><small>${human ? 'Reply as ops · AI paused' : tr(c, 'buyer')}</small>${human ? '' : `<select aria-label="${tr(c, 'lang')}" id="switchLang">${opt(languages, c.lang)}</select>`}${chips}</div>
    <label><input type="text" id="draft" autocomplete="off" maxlength="1200" required aria-label="Message" placeholder="${tr(c, c.status === 'Resolved' ? 'change' : 'compose')}"><button class="primary icon" aria-label="${tr(c, 'send')}">${icon('send', 18)}</button></label></form>`)
    $('history').scrollTop = top ?? $('history').scrollHeight
    $('context').scrollTop = side
    if (draft && $('draft')) {
      $('draft').value = draft.text
      $('draft').setSelectionRange(draft.start, draft.end)
    }
    if (focused) $('draft')?.focus()
  }
  async function refresh() {
    const request = ++serial
    const next = customer ? [] : await api('inbox')
    if (!active || request !== serial) return
    if (!customer) {
      rows = next
      if (!rows.some((c) => c.id === selected)) selected = rows[0]?.id
      const focused = document.activeElement?.dataset
      const restore = focused?.chat
        ? '[data-chat="' + focused.chat + '"]'
        : focused?.group
          ? '[data-group="' + focused.group + '"]'
          : null
      const scroll = $('contactList').scrollTop
      stats()
      filter()
      if (restore) root.querySelector(restore)?.focus({ preventScroll: true })
      $('contactList').scrollTop = scroll
    }
    if (!selected) {
      $('thread').innerHTML =
        '<div class="noChat"><h2>Your inbox is ready</h2><p>Practice a delivery conversation with a sample buyer.</p></div>'
      return
    }
    const c = await api('cases/' + selected)
    if (!active || request !== serial) return
    if (
      c.id !== conversation?.id ||
      c.revision !== conversation?.revision ||
      c.parcelVersion !== conversation?.parcelVersion ||
      Math.floor(Date.now() / 60000) !== conversation?.shownAt
    ) {
      c.shownAt = Math.floor(Date.now() / 60000)
      draw(c)
    }
  }
  async function action(mode, text) {
    if (!conversation || busy || viewer || conversation.id !== selected) return
    busy = true
    serial++
    const c = conversation
    saveDraft()
    if ($('draft')) $('draft').readOnly = true
    try {
      const next = await api('cases/' + c.id + '/' + mode, {
        text,
        lang: mode === 'language' ? text : undefined,
        revision: c.revision,
      })
      if (!active) return
      if (['customer', 'ops'].includes(mode) && $('draft')) {
        $('draft').value = ''
        drafts.delete(key(c))
      }
      draw(next)
      await refresh()
    } catch (err) {
      if (active) {
        problem(
          (mode === 'customer' || mode === 'language') && c.lang !== 'en'
            ? Error(tr(c, err.status === 409 ? 'stale' : 'error'))
            : err,
        )
        await refresh()
      }
    } finally {
      busy = false
      if (active && $('draft')) $('draft').readOnly = false
    }
  }
  const controller = new AbortController()
  const listen = (el, event, fn) => el.addEventListener(event, fn, { signal: controller.signal })
  listen(root, 'change', (e) => {
    if (e.target.id === 'switchLang') action('language', e.target.value).catch(problem)
  })
  listen($('findChat'), 'input', filter)
  for (const name of ['chatLang', 'chatReason']) listen($(name), 'change', filter)
  listen(root, 'click', (e) => {
    const b = e.target.closest('button')
    if (!b || busy) return
    const { action: a, chat, group, quick } = b.dataset
    if (chat) {
      selected = chat
      history.replaceState(null, '', '#inbox/' + chat)
      $('mail').classList.add('reading')
      refresh().catch(problem)
    }
    if (group) {
      category = group
      filter()
    }
    if (quick) action('customer', quick).catch(problem)
    if (a === 'contacts') {
      $('mail').classList.remove('reading')
      history.replaceState(null, '', '#inbox')
    }
    if (a === 'takeover' || a === 'release') action(a).catch(problem)
    if (a === 'info')
      modal('Conversation details', `<div class="infoCopy">${$('context').innerHTML}</div>`, true)
    if (a === 'newChat')
      modal(
        'New conversation',
        `<p>Practice with a fictional buyer. The carrier response is simulated.</p><form id="newThread" data-inbox-form><label>Failure reason<select name="reason">${opt(reasons)}</select></label><label>Language<select name="lang" aria-label="Language">${opt(languages)}</select></label><button class="primary">Start conversation</button></form>`,
      )
  })
  listen(document, 'click', (e) => {
    if (e.target.closest('[data-action="parcelInfo"]') && conversation?.parcel)
      detail(conversation.parcel).catch(problem)
  })
  listen(document, 'submit', async (e) => {
    if (!e.target.hasAttribute('data-inbox-form')) return
    e.preventDefault()
    if (busy) return
    if (e.target.id === 'compose')
      return action(
        conversation.status === 'Human' && !customer ? 'ops' : 'customer',
        $('draft').value,
      ).catch(problem)
    busy = true
    try {
      const c = await api('new', Object.fromEntries(new FormData(e.target)))
      if (!active) return
      $('dialog').close()
      await go('inbox/' + c.id)
    } catch (err) {
      problem(err)
    } finally {
      busy = false
    }
  })
  const update = () =>
    refresh().catch((err) => {
      if (active) problem(err)
    })
  update()
  const timer = setInterval(() => {
    if (!document.hidden && !busy && !$('dialog').open) update()
  }, 3500)
  return () => {
    saveDraft()
    active = false
    clearInterval(timer)
    controller.abort()
  }
}
