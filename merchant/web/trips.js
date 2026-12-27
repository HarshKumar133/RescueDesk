import { trip, transition, active, options } from './trip.js'
const $ = (id) => document.getElementById(id)
let state = trip(Date.now())
function render() {
  const s = state
  const button = (action, label, primary = false) =>
    `<button data-action="${action}" data-version="${s.version}" class="${primary ? 'primary' : ''}">${label}</button>`
  const terminal = ['cancelled', 'delivered', 'expired'].includes(s.status)
  const title = {
    parked: 'At destination',
    assigned: 'In transit',
    waiting: 'Awaiting buyer',
    answered: 'Directions received',
    delivered: 'Delivered',
    expired: 'With dispatch',
    cancelled: 'Cancelled',
  }[s.status]
  const controls =
    s.status === 'assigned'
      ? button('park', 'Confirm safely parked', true)
      : s.status === 'parked'
        ? button('ask', 'Ask which entrance', true)
        : ''
  $('trip').innerHTML =
    `<section class="panel details"><h2>Rider ${s.rider}</h2><strong>${title}</strong><p>${s.answer ? 'Buyer selected ' + options[s.answer] + '.' : terminal ? 'The request is closed.' : 'Use only while safely parked.'}</p>${controls}${terminal || s.status === 'assigned' ? '' : button('delivered', 'Confirm handoff', s.status === 'answered')}</section>
 <section class="panel details"><h2>Buyer app</h2><strong>${s.status === 'waiting' ? 'Which entrance?' : s.answer ? options[s.answer] : 'No open request'}</strong><p>${s.answer ? 'Shared with rider ' + s.rider + ' for this trip only.' : 'Choices are limited to the existing destination.'}</p>${
   s.status === 'waiting'
     ? Object.entries(options)
         .map(([k, v]) => button(k, v))
         .join('')
     : ''
 }</section>
 <section class="panel details"><h2>Dispatch</h2><strong>${terminal ? 'Trip closed' : 'Rider ' + s.rider + ' assigned'}</strong><p>${s.status === 'expired' ? 'Review manually. No extra wait was requested.' : terminal ? 'Reset to try another scenario.' : 'Reassigning or cancelling invalidates the buyer request immediately.'}</p>${terminal ? '' : button('reassign', 'Reassign rider') + button('cancel', 'Cancel simulated order')}</section>`
  $('log').innerHTML = s.history
    .map(
      (e) =>
        `<li><div>${e.message}<small>${new Date(e.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</small></div></li>`,
    )
    .join('')
  clock()
}
function clock() {
  $('clock').textContent = active(state)
    ? Math.max(0, Math.ceil((state.expires - Date.now()) / 1000)) + ' seconds left'
    : 'No active timer'
}
$('trip').addEventListener('click', (e) => {
  if (!e.target.dataset.action) return
  state = transition(state, e.target.dataset.action, Date.now(), Number(e.target.dataset.version))
  render()
})
$('reset').onclick = () => {
  state = trip(Date.now())
  render()
}
setInterval(() => {
  const next = transition(state, 'tick', Date.now())
  if (state === next) clock()
  else {
    state = next
    render()
  }
}, 500)
render()
