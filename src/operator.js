import { forbidden } from './nlu.js'
import { finished, stamp } from './agent.js'

// Both desks enforce the same restrictions, even for hand-written replies.
export function operatorTurn(c, mode, text, check) {
  if (mode === 'ops') {
    check(c.status === 'Human' && !c.job && !c.wrongRecipient, 409)
    check(
      !forbidden(text) &&
        !/(?:reimburs|rebate|waiv|money back|promo|coupon|no charge|zero cost|मुफ्त|விலை குறை)/i.test(
          text,
        ),
      422,
    )
    stamp(c, text, Date.now(), 'ops')
    return
  }
  check(!finished(c) && !c.job && !c.wrongRecipient, 409)
  check(mode === 'takeover' || (mode === 'release' && c.status === 'Human' && !c.changeRequest), 409)
  // A proposal from before handoff cannot be confirmed after resuming.
  delete c.pending
  delete c.slot
  delete c.addr
  c.status = mode === 'takeover' ? 'Human' : 'Active'
  stamp(c, mode === 'takeover' ? 'Ops took over' : 'AI resumed')
}
