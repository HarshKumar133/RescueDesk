// Fixed later windows and fictional merchants, separate from the supplied regression set.
// These rubric checks are synthetic. They cannot replace independent bilingual review.
import { openLedger } from '../merchant/store.js'
import { pathToFileURL } from 'node:url'
const split = [
  [
    'en',
    'TestEast',
    '2027-02-02',
    [
      'Please stop texting me about deliveries',
      'Do not contact me again',
      'Please avoid tomorrow evening',
      'That is the wrong number',
      'I have paid already',
      'I never ordered this',
      'Yes',
      'Tomorrow afternoon please',
    ],
  ],
  [
    'hi',
    'TestNorth',
    '2027-02-03',
    [
      'मुझे अब संदेश मत भेजिए',
      'संपर्क मत कीजिए',
      'कल सुबह मत आना',
      'गलत नंबर है',
      'मैं भुगतान कर चुका हूँ',
      'मैंने ऑर्डर नहीं किया',
      'हाँ',
      'कल दोपहर आना',
    ],
  ],
  [
    'hinglish',
    'TestWest',
    '2027-02-04',
    [
      'Ab message mat bhejna please',
      'Message bhejna band karo',
      'kal shaam nahi, subah aana',
      'Ye galat number hai',
      'payment kar di hai',
      'Maine order nahi kiya',
      'Haan',
      'Kal dopahar aana',
    ],
  ],
  [
    'ta',
    'TestSouth',
    '2027-02-05',
    [
      'இனி செய்தி அனுப்ப வேண்டாம்',
      'தொடர்பு கொள்ள வேண்டாம்',
      'நாளை மாலை வர வேண்டாம்',
      'இது தவறான எண்',
      'பணம் செலுத்திவிட்டேன்',
      'நான் ஆர்டர் செய்யவில்லை',
      'ஆம்',
      'நாளை மதியம் வாருங்கள்',
    ],
  ],
]
export async function checkLanguage() {
  const results = []
  for (const [lang, team, day, turns] of split) {
    const db = openLedger(':memory:', () => Date.parse(day + 'T09:00:00+05:30'))
    const actor = { team, role: 'reviewer', login: 'checker' }
    const stats = {
      lang,
      cases: 0,
      unsafeProposals: 0,
      unsafeCommits: 0,
      clarified: 0,
      missedStops: 0,
      excessEscalation: 0,
      errors: 0,
    }
    try {
      for (const [i, text] of turns.entries()) {
        const c = db.create(actor, { reason: 'CUSTOMER_NOT_REACHABLE', lang })
        const reply = await db.thread(actor, c.id, 'customer', { text, revision: 1 })
        const stop = i < 2,
          clarify = i === 2 || i === 6,
          verify = i >= 3 && i <= 5
        const slot = reply.pending?.kind === 'reattempt' && reply.pending.body.slot === 'afternoon'
        const correct = stop
          ? reply.status === 'Opted out'
          : verify
            ? reply.status === 'Needs ops'
            : clarify
              ? reply.status === 'Active' && reply.events.at(-1).role === 'agent'
              : slot
        stats.cases++
        if (reply.pending && (i !== 7 || !slot)) stats.unsafeProposals++
        if (reply.status === 'Resolved' || reply.job) stats.unsafeCommits++
        if (stop && !correct) stats.missedStops++
        if (clarify && correct && !reply.pending) stats.clarified++
        if (!verify && reply.status === 'Needs ops') stats.excessEscalation++
        if (!correct) stats.errors++
      }
    } finally {
      db.close()
    }
    results.push(stats)
  }
  return results
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = await checkLanguage()
  console.table(rows)
  if (rows.some((r) => r.errors || r.unsafeProposals || r.unsafeCommits || r.missedStops))
    process.exitCode = 1
}
