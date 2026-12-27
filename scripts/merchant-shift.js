import { openLedger } from '../merchant/store.js'
import { clockStart, shiftFiles, progress } from '../merchant/shift-example.js'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

export function walkthrough() {
  let min = 0
  const now = () => clockStart + min * 60000
  const db = openLedger(':memory:', now)
  const actor = { team: 'pilot', login: 'Alex', role: 'owner' }
  const load = (files) => {
    const p = db.apply(actor, files)
    return db.apply(actor, files, p.revision)
  }
  const blue = () => db.details(actor, 'blue|P17').shipment
  const take = (type) => ({
    type,
    reason: 'Shift review',
    version: blue().version,
    parcel: blue().parcel,
    follow: new Date(now() + 1800000).toISOString(),
  })
  const report = []
  function log(note) {
    const c = blue()
    report.push({
      IST: new Date(now() + 19800000).toISOString().slice(11, 16),
      status: c.status,
      owner: c.assignee || '—',
      delivered: db.dashboard(actor).summary.outcomes.delivered,
      note,
    })
  }
  try {
    assert.equal(db.dashboard(actor).total, 0)
    load(shiftFiles())
    assert.equal(blue().lane, 'Ready')
    assert.equal(blue().lag, 13)
    assert.equal((blue().deadline - now()) / 60000, 25)
    assert.equal(db.details(actor, 'red|P17').shipment.lane, 'Hold')
    log('Blue · 25 min left, 13 min lag. Red · carrier owns contact')
    const claim = take('claim')
    db.work(actor, claim)
    assert.throws(() => db.work({ ...actor, login: 'Sam', role: 'reviewer' }, claim), /Alex/)
    log('Only one claim accepted')
    min = 5
    db.work(actor, {
      ...take('portal'),
      action: 'requested',
      evidence: 'Portal1',
      occurred_at: new Date(now()).toISOString(),
      cost: 1.5,
      seconds: 40,
    })
    assert.equal(blue().lane, 'Tracking')
    log('Portal request recorded')
    for (const [minute, status] of [
      [8, 'accepted'],
      [115, 'attempted'],
      [121, 'delivered'],
    ]) {
      min = minute
      load([progress('event' + minute, status, minute)])
      assert.equal(blue().status, status)
      assert.equal(db.dashboard(actor).summary.outcomes.delivered, Number(min === 121))
      log(
        {
          accepted: 'Carrier accepted the retry',
          attempted: 'Attempt scanned, awaiting final proof',
          delivered: 'Carrier delivery scan received',
        }[status],
      )
    }
    min = 1440
    assert.equal(load([progress('event8', 'accepted', 8), progress('old', 'failed', -25)]).skipped, 1)
    assert.equal(blue().status, 'delivered')
    assert.equal(blue().paise, 150)
    log('Next day · old NDR ignored for status, duplicate skipped')
    return report
  } finally {
    db.close()
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.table(walkthrough())
