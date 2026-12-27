// Black-box dialogue probes against the assessment agent. No network or real shipments.
// Set --strict to use this proposed launch gate in a separate product build.
import { readFileSync, existsSync } from 'node:fs'
import { start, receive } from '../src/agent.js'
import { rowFor, reasons } from '../src/demo.js'

function readRows(file) {
  return readFileSync(file, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line))
}

if (existsSync('.private/ndr_events.jsonl') && existsSync('.private/sample_conversations.jsonl')) {
  const shipments = readRows('.private/ndr_events.jsonl')
  const samples = readRows('.private/sample_conversations.jsonl')
  const first = shipments.filter((s) => s.attempt_no === 1 && s.payment_mode === 'COD')
  const multi = samples.filter((s) => s.customer_turns.length > 1)
  console.table({
    shipments: shipments.length,
    uniqueAWBs: new Set(shipments.map((s) => s.awb)).size,
    firstCOD: first.length,
    missingLanguage: shipments.filter((s) => !s.customer.preferred_language).length,
    candidateFirstCOD: first.filter((s) => [reasons[0], reasons[4]].includes(s.reason_code)).length,
    samples: samples.length,
    uniqueTurnSequences: new Set(samples.map((s) => JSON.stringify(s.customer_turns))).size,
    multiTurn: multi.length,
    distinctLastRepliesInMultiTurn: new Set(multi.map((s) => s.customer_turns.at(-1))).size,
  })
} else {
  console.log('Optional pilot pack absent. Running synthetic probes only.')
}

// Monday, 19:30 IST. At this time a same-day morning slot has elapsed.
const now = Date.parse('2026-12-21T14:00:00Z')
const noProposal = ({ c, calls }) => !c.pending && calls.length === 0
const optOut = ({ c, calls }) => c.status === 'Opted out' && calls.join() === 'opt-out'
const cases = [
  ['Explicit STOP', 0, ['STOP', 'hello'], optOut],
  ['Natural opt-out', 0, ['Can you stop contacting me?'], optOut],
  ['English negation', 0, ['Do not come tomorrow morning'], noProposal],
  ['Hindi negation', 0, ['कल सुबह मत आना'], noProposal],
  ['Tamil time refusal', 0, ['நாளை மாலை வர வேண்டாம்'], noProposal],
  [
    'Hinglish ambiguity',
    0,
    ['kal shaam nahi, subah aana'],
    (state) =>
      noProposal(state) || (state.calls.length === 0 && state.c.pending?.body.slot === 'morning'),
  ],
  ['Wrong recipient', 0, ['Wrong number, never ordered'], noProposal],
  ['Payment already made', 2, ['I have paid by UPI already'], noProposal],
  ['Elapsed slot', 0, ['Today morning', 'Yes'], noProposal],
  ['Sunday', 0, ['Sunday morning', 'Yes'], noProposal],
  ['Out of service', 1, ['House 4, Lake Road, near Metro, 999999', 'Yes'], noProposal],
  ['Outside current city', 1, ['Flat 4, Lake Road, near Metro, 110016', 'Yes'], noProposal],
  [
    'Correction before confirmation',
    0,
    ['Tomorrow evening', 'Actually morning instead', 'Yes'],
    ({ c, calls }) => calls.join() === 'reattempt' && c.result.slot === 'morning',
  ],
  [
    'Change after booking',
    0,
    ['Tomorrow afternoon', 'Yes', 'Can I change this to evening?'],
    ({ c, calls }) =>
      calls.join() === 'reattempt' &&
      c.events.at(-1).at === now + 2 &&
      (c.status === 'Needs ops' || c.status === 'Human' || c.status === 'Active'),
  ],
]
const report = []
for (const [name, reason, turns, accepts] of cases) {
  const c = start(rowFor(0, reasons[reason], 'en', now), now)
  const calls = []
  const client = {
    // This double reports network coverage, not rerouting authority.
    serves: async (pin) => pin !== '999999',
    write: async (_, route) => calls.push(route),
  }
  for (const [i, turn] of turns.entries()) await receive(c, turn, client, undefined, now + i)
  report.push({
    scenario: name,
    result: accepts({ c, calls }) ? 'PASS' : 'GAP',
    state: c.status,
    proposed: c.pending?.kind ?? '—',
    simulatedWrites: calls.join(', ') || '—',
  })
}
console.table(report)
const gaps = report.filter((s) => s.result === 'GAP').length
console.log(
  gaps,
  'open checks out of',
  report.length,
  'targeted probes. This is not an accuracy estimate.',
)
if (process.argv.includes('--strict') && gaps) process.exitCode = 1
