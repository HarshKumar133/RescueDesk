import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trip, transition } from '../merchant/web/trip.js'
test('only parked riders can ask and late buyer replies cannot be reassigned', () => {
  let s = transition(trip(0), 'ask', 1)
  s = transition(s, 'main', 2)
  assert.equal(s.answer, 'main')
  s = transition(s, 'reassign', 3)
  assert.equal(s.answer, null)
  assert.equal(transition(s, 'ask', 4).status, 'assigned')
  s = transition(transition(s, 'park', 5), 'ask', 6)
  assert.equal(transition(s, 'side', 7, 1).status, 'waiting')
  const done = transition(transition(s, 'meet', 8), 'delivered', 9)
  assert.equal(done.status, 'delivered')
  assert.equal(transition(done, 'side', 10).answer, null)
})
test('request timeout and cancellation invalidate pending choices', () => {
  const s = transition(trip(0), 'ask', 10)
  assert.equal(transition(s, 'side', 90010).status, 'expired')
  assert.equal(transition(transition(s, 'cancel', 15), 'side', 16).status, 'cancelled')
  assert.equal(transition(transition(s, 'meet', 50), 'delivered', 91000).status, 'expired')
})
