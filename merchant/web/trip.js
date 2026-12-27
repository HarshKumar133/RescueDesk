// One trip, one current rider, one expiring request. All values are synthetic.
export const options = { main: 'Main gate', side: 'Side entrance', meet: 'Meet at the gate' }
export const active = (s) => s.status === 'waiting' || s.status === 'answered'
function record(s, at, message, changes) {
  return { ...s, ...changes, history: [{ at, message }, ...s.history] }
}
export function trip(now) {
  return {
    rider: 1,
    version: 1,
    status: 'parked',
    history: [{ at: now, message: 'Rider 1 parked at the original destination' }],
  }
}
export function transition(s, action, now, version = s.version) {
  if (active(s) && now >= s.expires)
    return record(s, s.expires, 'Wait limit reached. Dispatch takes over.', {
      status: 'expired',
      answer: null,
    })
  if (s.version !== version || ['expired', 'cancelled', 'delivered'].includes(s.status)) return s
  if (action === 'cancel')
    return record(s, now, 'Order cancelled. Request invalidated.', { status: 'cancelled', answer: null })
  if (action === 'reassign') {
    const rider = s.rider + 1
    return record(s, now, 'Reassigned to rider ' + rider + '. All previous requests are void.', {
      rider,
      version: s.version + 1,
      status: 'assigned',
      answer: null,
      expires: null,
    })
  }
  if (action === 'park' && s.status === 'assigned')
    return record(s, now, 'Rider ' + s.rider + ' parked safely', { status: 'parked' })
  if (action === 'ask' && s.status === 'parked')
    return record(s, now, 'Rider ' + s.rider + ' asked for gate directions', {
      status: 'waiting',
      expires: now + 90000,
      started: now,
    })
  if (Object.hasOwn(options, action) && s.status === 'waiting')
    return record(s, now, 'Buyer replied to rider ' + s.rider + ' · ' + options[action], {
      status: 'answered',
      answer: action,
      answeredAt: now,
    })
  if (action === 'delivered' && ['answered', 'parked', 'waiting'].includes(s.status))
    return record(s, now, 'Rider ' + s.rider + ' confirmed delivery', {
      status: 'delivered',
      answer: null,
      completedAt: now,
    })
  return s
}
