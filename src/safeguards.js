import { dateAt, options, schedule } from './nlu.js'

// Fallback for the sandbox, which exposes dates but no live slot inventory.
export function slotOpen({ date, slot }, now) {
  const end = { morning: 12, afternoon: 17, evening: 21 }[slot]
  const hour = new Date(now + 19800000).getUTCHours()
  return Boolean(end && options(now).includes(date) && (date !== dateAt(now) || hour < end))
}

// Never authorize a change of route from a positive PIN coverage response alone.
const areas = {
  mumbai: '400',
  delhi: '110',
  'new delhi': '110',
  bengaluru: '560',
  bangalore: '560',
  hyderabad: '500',
  chennai: '600',
  pune: '411',
  jaipur: '302',
  patna: '800',
  coimbatore: '641',
  lucknow: '226',
}
export function sameRoute(c, pin) {
  const area = areas[c.city?.trim().toLowerCase()] || c.postalArea
  return Boolean(area && pin.startsWith(area))
}

export function verificationReason(t) {
  if (
    /\b(wrong (number|person|recipient|contact)|not (the )?(recipient|right number)|someone else.s (phone|number))\b|galat (number|no\b)|गलत (नंबर|व्यक्ति)|தவறான எண்|என் எண் இல்லை/.test(
      t,
    )
  )
    return 'Wrong recipient'
  if (
    /\b(already (?:have )?(?:paid|transferred|sent (?:the )?money)|paid (?:by|via|using|already|earlier|for|through)|i(?:'ve| have)? paid|payment (?:done|debited|deducted|completed)|charged twice|amount (?:deducted|debited)|paise kat|payment kar di)\b|भुगतान कर (दिया|चुका)|पैसे कट|செலுத்திவிட்ட|பணம் கட்டி/.test(
      t,
    )
  )
    return 'Payment disputed · verify ledger'
  if (
    /\b(already (delivered|received|got it)|received (?:it |this )?already|mil gaya)\b|मिल गया|கிடைத்துவிட்ட/.test(
      t,
    )
  )
    return 'Reported delivered · verify final scan'
}
export const changeRequest = (t) =>
  /\b(change|cancel|correction|instead|reschedule|different|wrong|move|badal\w*|shift|edit|update|modify|mistake|actually|rebook)\b|बदल|गलत|ரத்து|மாற்ற/.test(
    t,
  )
export function decliningTime(t, now) {
  const { date, slot } = schedule(t, now)
  if (!date && !slot) return false
  return (
    /\b(do not|don't|dont|not|can't|cannot|won't|except|avoid|mat|nahi|nhi)\b|मत |नहीं|வேண்டாம்|வராதீ|முடியாது/.test(
      t,
    ) && !/\b(was not|wasn't|could not|couldn't|nahi tha|nhi tha)\b|नहीं था|नहीं थी/.test(t)
  )
}
