import { start, receive, stamp, tick } from './agent.js'
import { options, dateAt } from './nlu.js'
export const reasons = [
  'CUSTOMER_NOT_REACHABLE',
  'ADDRESS_ISSUE',
  'COD_NOT_READY',
  'CUSTOMER_REFUSED',
  'FUTURE_DELIVERY_REQUESTED',
]
const names = [
  'Aarav Mehta',
  'Priya Sharma',
  'Karthik Raj',
  'Ananya Rao',
  'Rohan Kapoor',
  'Neha Singh',
  'Vikram Patel',
  'Sneha Iyer',
  'Kabir Das',
  'Divya Nair',
  'Arjun Verma',
  'Isha Shah',
  'Aditya Jain',
  'Meera Joshi',
  'Rahul Kumar',
  'Riya Kapoor',
  'Suraj Gupta',
  'Simran Kaur',
  'Varun Bose',
  'Anjali Sen',
]
const cities = ['Mumbai', 'New Delhi', 'Chennai', 'Bengaluru', 'Pune', 'Lucknow']
const brands = ['boAt', 'Wakefit', 'Mamaearth', 'Plum', 'Snitch', 'Bewakoof']
export const simulated = {
  serves: async (pin) => /^[1-8]\d{5}$/.test(pin),
  write: async () => ({}),
}
export const rowFor = (i, reason, lang, now) => ({
  awb: 'DLV' + (7842391056 + i * 371),
  ndr_id: 'DEMO-' + i,
  brand: brands[i % 6],
  address: { city: cities[i % 6] },
  customer: { name: names[i % names.length], preferred_language: lang },
  payment_mode: 'COD',
  cod_amount: [1299, 849, 599, 1450, 999, 799][i % 6],
  attempt_no: 1,
  attempted_at: new Date(now - 360000).toISOString(),
  reason_code: reason,
})

export async function seed(now = Date.now()) {
  const rows = []
  const date = options(now).find((d) => d > dateAt(now))
  const day = date === dateAt(now, 1) ? 'tomorrow' : 'day after tomorrow'
  for (let i = 0; i < names.length; i++) {
    const at =
      now - (i === 0 ? 3 : i === 1 ? 8 : i === 2 ? 68 : i === 3 ? 16 : i === 4 ? 24 : 30 + i * 4) * 60000
    const spec = [
      [0, 'en', ['Sorry, I was at work. Can you deliver ' + day + ' evening?']],
      [1, 'hi', []],
      [2, 'ta', []],
      [4, 'en', ['Can I speak to an agent?']],
      [3, 'hinglish', ['Maine order nahi kiya']],
      [0, 'en', ['I need to change the time.']],
      [2, 'en', ['Please send me a UPI link', 'Yes']],
      [1, 'en', ['House 23, Lake Road, near Market, 600020', 'Yes']],
      [3, 'en', ['Please return this', 'Yes']],
      [4, 'en', [day + ' morning', 'Yes']],
    ][i < 10 ? i : 6 + (i % 4)]
    const c = start(rowFor(i, reasons[spec[0]], spec[1], at), at)
    for (const [n, msg] of spec[2].entries())
      await receive(c, msg, simulated, undefined, at + (n + 1) * (i ? 180000 + i * 12000 : 90000))
    if (i === 2) {
      tick(c, at + 1800000, 1800000)
      tick(c, at + 3600000, 1800000)
    }
    if (i === 5) {
      c.status = 'Human'
      stamp(c, 'Ops took over', at + 420000)
    }
    rows.push(c)
  }
  return rows
}
