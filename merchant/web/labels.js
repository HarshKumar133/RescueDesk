const translations = {
  morning: ['morning', 'subah', 'सुबह', 'காலை'],
  return: ['Return it', 'Wapas bhej do', 'वापस भेजें', 'திருப்பி அனுப்பவும்'],
  prepaid: ['Pay online', 'Online pay karna hai', 'ऑनलाइन भुगतान', 'ஆன்லைனில் செலுத்த'],
  yes: ['Yes', 'Haan', 'हाँ', 'ஆம்'],
  no: ['No', 'Nahi', 'नहीं', 'இல்லை'],
  address: [
    'Flat 8, Hill Road, near SBI ATM',
    'Flat 8, Hill Road, SBI ATM ke paas',
    'फ्लैट 8, हिल रोड, बैंक के पास',
    'வீடு 8, மலை சாலை, வங்கி அருகில்',
  ],
  compose: ['Type a message…', 'Message likhein…', 'संदेश लिखें…', 'செய்தியை எழுதவும்…'],
  change: [
    'Request a change or send STOP…',
    'Badlav maangein ya STOP likhein…',
    'बदलाव बताएँ या STOP लिखें…',
    'மாற்றம் கோரவும் அல்லது STOP அனுப்பவும்…',
  ],
  stopped: ['Customer opted out', 'Sampark band hai', 'संपर्क बंद है', 'தொடர்பு நிறுத்தப்பட்டது'],
  closed: ['Conversation closed', 'Chat band hai', 'बातचीत बंद है', 'உரையாடல் முடிந்தது'],
  buyer: ['Reply as customer', 'Grahak ki tarah jawab dein', 'ग्राहक का जवाब', 'வாடிக்கையாளர் பதில்'],
  you: ['You', 'Aap', 'आप', 'நீங்கள்'],
  send: ['Send message', 'Bhejein', 'भेजें', 'அனுப்பு'],
  error: [
    'Check your message and try again.',
    'Message check karke phir bhejein.',
    'संदेश जाँचकर दोबारा भेजें।',
    'செய்தியைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
  ],
  stale: [
    'Chat changed. Check the latest reply.',
    'Chat badli hai. Aakhri jawab dekhein.',
    'बातचीत बदली है। नया जवाब देखें।',
    'உரையாடல் மாறியது. புதிய பதிலைப் பார்க்கவும்.',
  ],
  held: [
    'Contact paused for review.',
    'Sampark abhi roka gaya hai.',
    'संपर्क अभी रोका गया है।',
    'தொடர்பு தற்காலிகமாக நிறுத்தப்பட்டுள்ளது.',
  ],
  lang: ['Language', 'Bhasha', 'भाषा', 'மொழி'],
}
export const tr = (c, key) =>
  translations[key][['en', 'hinglish', 'hi', 'ta'].indexOf(c.lang)] || translations[key][0]
export function choices(c, now = Date.now()) {
  if (['Closed', 'Opted out', 'Resolved', 'Human', 'Needs ops'].includes(c.status) || c.contactHeld)
    return []
  if (c.pending) return ['yes', 'no'].map((k) => tr(c, k))
  if (c.reason === 'ADDRESS_ISSUE') {
    const pin = {
      Mumbai: '400013',
      'New Delhi': '110016',
      Chennai: '600020',
      Bengaluru: '560038',
      Pune: '411021',
      Lucknow: '226010',
    }[c.city]
    return pin ? [tr(c, 'address') + ', ' + pin] : []
  }
  const day = new Date(now + 19800000 + 86400000)
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1)
  const slot = day.toISOString().slice(0, 10) + ' · ' + tr(c, 'morning')
  return c.reason === 'COD_NOT_READY' ? [tr(c, 'prepaid'), slot] : [slot, tr(c, 'return')]
}
