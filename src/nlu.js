// Local nearest-neighbour intent model. Only selects a dialogue path.
// No model output can authorize a write.
const examples = {
  rto: [
    'send the parcel back',
    'take it back',
    'i did not place this order',
    'please cancel my order',
    'order wapas bhej do',
    'order nahi kiya',
    'वापस भेज दो',
    'திருப்பி அனுப்புங்கள்',
  ],
  prepaid: [
    'send payment link',
    'can i use upi',
    'online kar do',
    'pay digitally',
    'ऑनलाइन भुगतान',
    'ஆன்லைனில் செலுத்த',
  ],
  reattempt: [
    'i want my order',
    'try delivering later',
    'please deliver again',
    'dobara aa jao',
    'kal aana',
    'फिर से भेजें',
    'மீண்டும் வரவும்',
  ],
  address_update: [
    'my address is incorrect',
    'change the delivery location',
    'new address',
    'pata badalna hai',
    'पता बदलें',
    'முகவரி மாற்றவும்',
  ],
  handoff: [
    'speak with customer service',
    'connect me to a person',
    'talk to your supervisor',
    'agent se baat',
    'किसी से बात',
    'உதவி குழு',
  ],
}
function vector(text) {
  const s =
    ' ' +
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{M} ]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim() +
    ' '
  return new Set(Array.from({ length: s.length - 2 }, (_, i) => s.slice(i, i + 3)))
}
const index = Object.entries(examples).flatMap(([label, lines]) =>
  lines.map((line) => [label, vector(line)]),
)
export function classify(text) {
  const features = vector(text)
  let best = 0.51,
    intent = null
  for (const [label, sample] of index) {
    let overlap = 0
    for (const term of sample) if (features.has(term)) overlap++
    const score = overlap / Math.sqrt(sample.size * features.size)
    if (score > best) {
      intent = label
      best = score
    }
  }
  return intent
}
export function language(text, previous) {
  if (/[\u0b80-\u0bff]|\btamil\b/i.test(text)) return 'ta'
  if (/[\u0900-\u097f]|\bhindi\b/i.test(text)) return 'hi'
  if (
    /\b(hinglish|haan?|ji|nahi|nhi|hai|tha|kya|kar[oae]?|bhej\w*|do na|de do|kal|kl|aaj|parso[n]?|suba[h]?|sha+m|dopa?har|chahiye|mera|mujhe|mat|bhai|ghar|paas|lunga|theek|sahi|kaun|batao|pagal|bekaar)\b/i.test(
      text,
    )
  )
    return 'hinglish'
  if (
    /\b(english|please|tomorrow|today|yes|want|can|will|would|wrong|my|you|give|never|this|i|what|morning|evening|afternoon)\b/i.test(
      text,
    )
  )
    return 'en'
  return previous
}
export const stopped = (t) =>
  /\bstop (?:contacting|calling|sending|texting|messaging|reaching out)|(?:do not|don't|dont|never) (?:send|text|call|reach out)(?: .*?(?:messages?|me|again)|$)|remove me from|no more (?:messages|texts)|संपर्क मत|संदेश न भेज|संदेश भेजना बंद|தொடர்பு கொள்ள வேண்டாம்|தொடர்பு கொள்ளாதீர்கள்|செய்தி அனுப்ப வேண்டாம்/i.test(
    t,
  ) ||
  /^(?:please\s+)?stop\b(?! wasting)|\b(unsubscribe|opt[ -]?out|do not (message|contact)|don'?t (message|contact)|stop (sending|messaging|texting)|message[s]? (mat bhej\w*|band)|bhejna band)\b|संदेश मत|मैसेज बंद|நிறுத்துங்கள்|செய்தி வேண்டாம்/i.test(
    t,
  )
export const abusive = (t) =>
  /\b(idiots?|stupid|fuck\w*|bastards?|useless|hell|shut up|pagal|beka+r|chutiya|bakwaas|morons?|asshole)\b|बेकार|बेवकूफ|गधे|பயனற்ற|முட்டாள்/i.test(
    t,
  )
export const forbidden = (t) =>
  /refund|discount|cashback|free|\d+\s*off\b|money back|coupon|muft|%|muft|ch[h]?oot|छूट|मुफ़?्त|रिफंड|தள்ளுபடி|இலவச|பணத்தை திரும்ப/i.test(
    t,
  )
export const affirmative = (t) =>
  /^(?:yes|y|yeah|yep|sure|confirm(?:ed)?|absolutely|yup|ok(?:ay)?|correct|right|go ahead|please do|sounds good|ha+n?|ji|bilkul|sahi|th[i e]+k|हाँ|हां|जी|ठीक|सही|ஆம்|சரி|ஆமாம்)(?:[\s,.!।✅👍]*(?:yes|please|thanks|thank you|that['’]?s|that|is|it|go ahead|do it|correct|right|works|for me|ok|confirm(?:ed)?|proceed|book it|ji|sahi|hai|kar do|bilkul|ठीक|सही|है|कर दें|சரி|தான்))*[\s,.!।✅👍]*$/iu.test(
    t,
  ) || t === '👍'
export function intent(t) {
  if (/human|support|agent|manager|person|executive|इंसान|மனித/.test(t)) return 'handoff'
  if (
    /\b(cancel|return|refuse|reject|rto|wap[ai]s|vaapas|nahi chahiye|nhi chahiye|mat bhejo|never ordered|not ordered|didn'?t order|did not order|don'?t want|do not want|order (hi )?nahi|not mine)\b|नहीं चाहिए|वापस|रद्द|ऑर्डर नहीं|வேண்டாம்|ரத்து|செய்யவில்லை|திருப்பி/.test(
      t,
    )
  )
    return 'rto'
  if (
    /(?:no|not|don't want|can't|cannot|don't|without) (?:pay )?(online|prepaid|upi)|online nahi|already paid|paid already/.test(
      t,
    )
  )
    return 'handoff'
  if (
    /pre[ -]?paid|pay ?online|online|upi|payment link|card payment|ऑनलाइन|भुगतान|ஆன்லை|இணைப்பு/.test(t) &&
    !/(no|not|don.t|without) (online|prepaid|upi)/.test(t)
  )
    return 'prepaid'
  if (/address|landmark|pincode|ghar ka|पता|पिनकोड|முகவரி|பின்கோடு/.test(t)) return 'address_update'
  return classify(t)
}
const day = 86400000
export const dateAt = (now, offset = 0) =>
  new Date(now + 19800000 + offset * day).toISOString().slice(0, 10)
export const options = (now) =>
  [0, 1, 2, 3].map((n) => dateAt(now, n)).filter((d) => new Date(d).getUTCDay() !== 0)
export function schedule(t, now) {
  let date = t.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
  const numeric = t.match(/\b(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{4}))?\b/)
  if (!date && numeric)
    date = [
      numeric[3] || dateAt(now).slice(0, 4),
      numeric[2].padStart(2, '0'),
      numeric[1].padStart(2, '0'),
    ].join('-')
  const weekday = t.match(/\b(sun|mon|tue|wed|thu|fri|sat)(?:day|nesday|rsday|sday)?\b/)
  if (!date && weekday)
    date = dateAt(
      now,
      (7 +
        ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(weekday[1]) -
        new Date(dateAt(now)).getUTCDay()) %
        7,
    )
  if (!date && /रविवार|ஞாயிறு|ravivar|itwaar/.test(t)) date = 'Sunday'
  if (!date) {
    const n = t.match(/\b(?:in|after) (\d+) days?/)?.[1]
    const offset = n
      ? Math.min(99, +n)
      : /next week|अगले हफ्ते|அடுத்த வாரம்/.test(t)
        ? 7
        : /day after (?:tomorrow|tmrw)|\bparso+n?\b|परस[ोों]+|மறுநாள்/.test(t)
          ? 2
          : /\b(tom+or+ow|tmrw|tmr|kal|kl)\b|कल|நாளை/.test(t)
            ? 1
            : /\b(today|aaj|tonight)\b|आज|இன்று/.test(t)
              ? 0
              : null
    if (offset !== null) date = dateAt(now, offset)
  }
  const slots = [
    ['morning', /morning|suba?h|savera|सुबह|காலை/],
    ['afternoon', /afternoon|noon|dop[ae]?h[ae]?r|दोपहर|மதியம்|பிற்பகல்/],
    ['evening', /evening|tonight|sha+m|शाम|மாலை/],
  ].filter(([, r]) => r.test(t))
  const clock = t.match(/\b(\d{1,2})(?::\d\d)?\s*(am|pm)\b/)
  const hour = clock ? (+clock[1] % 12) + (clock[2] === 'pm' ? 12 : 0) : null
  const slot =
    hour !== null
      ? hour < 12
        ? 'morning'
        : hour < 17
          ? 'afternoon'
          : 'evening'
      : slots.length === 1
        ? slots[0][0]
        : undefined
  return { date, slot, ambiguous: slots.length > 1 }
}

const trim = (s) => s.replace(/^[\s,.:#-]+|[\s,.।]+$/g, '')
export function extractAddress(raw, prev = {}) {
  const a = { ...prev }
  let s = raw.trim()
  s = s.replace(/\b(\d{3})\s+(\d{3})\b/, '$1$2')
  if (prev.line1 && prev.landmark && /^\d{1,4}$/.test(s)) return { ...prev, pincode: s }
  const pin = s.match(/(?:^|\D)(\d{5,8})(?!\d)/)?.[1]
  if (pin) {
    a.pincode = pin
    s = s.replace(pin, '').replace(/(?:pin\s*(?:code)?|पिनकोड|பின்கோடு)\s*[:=-]?\s*$/i, '')
    if (!/\d/.test(s) && !/near|landmark|पास|paas|அருகில்/i.test(s) && prev.line1 && prev.landmark)
      return a
  }
  s = trim(
    s.replace(
      /^.*?(?:full address\s*[:=-]|it is |address (?:is|galat) (?:wrong|hai)[.!]|missing tha\.|गलत है।|முகவரி தவறு\.|new address[: ]+|(?:my )?address (?:is|:)\s*)/i,
      '',
    ),
  )
  s = s.replace(/^it is /i, '')
  const suffix = s.match(/(?:^|,)\s*([^,]+?)\s*(?:ke paas|के पास|அருகில்)$/i)
  const prefix = s.match(
    /(?:^|[ ,])(?:near(?:by)?|landmark(?: is)?|opposite|beside|next to|पास में)\s*[:=-]?\s*(.+)$/i,
  )
  const mark = prefix || suffix
  if (mark) {
    a.landmark = trim(mark[1])
    s = trim(s.slice(0, mark.index))
  }
  if (/\d/.test(s)) {
    const parts = s.split(',').map(trim).filter(Boolean)
    if (!mark && parts.length >= 3 && !/\d/.test(parts.at(-1))) a.landmark = parts.pop()
    a.line1 = parts.join(', ')
  } else if (!mark && pin && prev.line1 && !prev.landmark && s && !/sorry|^it is|माफ|மன்னி/i.test(s))
    a.landmark = s
  else if (!pin && !mark && prev.line1 && !prev.landmark && s.length >= 2) a.landmark = s
  return a
}
