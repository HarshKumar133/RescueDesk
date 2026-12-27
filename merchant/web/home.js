const $ = (id) => document.getElementById(id)
function group(node, change) {
  const buttons = [...node.querySelectorAll('button')]
  buttons.forEach(
    (b, i) =>
      (b.onclick = () => {
        buttons.forEach((item) => item.setAttribute('aria-pressed', item === b))
        change(i, b)
      }),
  )
  buttons[0].click()
}
$('menu').onclick = () => $('menu').setAttribute('aria-expanded', $('links').classList.toggle('show'))
$('links').onclick = () => {
  $('menu').setAttribute('aria-expanded', 'false')
  $('links').classList.remove('show')
}
function chart(events) {
  const count = (key) => events.filter((e) => e.status === key).length
  const total = count('failed')
  $('total').textContent = total
  $('values').innerHTML =
    `<div>Delivered <b>${count('delivered')}</b></div><div>Returned <b>${count('returned')}</b></div>`
  $('stages').innerHTML = ['requested', 'accepted', 'attempted', 'delivered']
    .map(
      (key) =>
        `<div><span>${key[0].toUpperCase() + key.slice(1)}</span><i><em style="width:${(100 * count(key)) / total}%"></em></i><b>${count(key)}</b></div>`,
    )
    .join('')
  const limit = Math.ceil(total / 10) * 10
  const pts = Array.from({ length: 13 }, (_, i) => {
    const t = -300 + 25 * i
    const value = events.filter((e) => e.status === 'failed' && e.minute <= t).length
    return [30 + i * 27, 92 - (value * 80) / limit, value]
  })
  const path = pts
    .map(([x, y], i) => (i ? `C ${x - 14} ${pts[i - 1][1]} ${x - 13} ${y} ${x} ${y}` : `M ${x} ${y}`))
    .join(' ')
  $('plot').innerHTML =
    `<svg viewBox="0 0 370 116" role="img" aria-label="Cumulative failed deliveries in five sample hours, ending at ${total}"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#509a98" stop-opacity=".28"/><stop offset="1" stop-color="#509a98" stop-opacity=".02"/></linearGradient></defs>
 ${[0, 1, 2].map((i) => `<text x="3" y="${i * 40 + 15}">${(limit * (2 - i)) / 2}</text><path d="M30 ${12 + i * 40}h324" stroke="#edf1f1"/>`).join('')}
 <path d="${path}V92H30Z" fill="url(#fade)"/><path d="${path}" fill="none" stroke="#438480" stroke-width="1.8"/>
 ${pts.map(([x, y, v], i) => `<circle cx="${x}" cy="${y}" r="4" fill="#357975" opacity="${i === 12 ? 1 : 0}"><title>${v} failed deliveries</title></circle>`).join('')}
 ${Array.from({ length: 6 }, (_, i) => `<text x="${30 + 64.8 * i}" y="111" text-anchor="middle">${i === 5 ? 'Now' : '−' + (5 - i) + 'h'}</text>`).join('')}</svg>`
}
fetch('/api/example')
  .then((r) => r.json())
  .then((events) =>
    group(document.querySelector('.filters'), (_, b) =>
      chart(events.filter((e) => !b.dataset.carrier || e.carrier === b.dataset.carrier)),
    ),
  )
  .catch(() => {
    $('plot').textContent = 'Sample scans unavailable. Reload to try again.'
  })
const tour = [
  [
    'Courier reports',
    '160 scans',
    '48 shipments across three couriers. Preview duplicates and rejected rows before saving.',
    'View templates',
    'imports',
  ],
  [
    'SP483216 · Swift Parcel',
    '12 min left',
    'This sample has contact permission and a reattempt available. Review it before the cutoff.',
    'Review shipments',
    'queue',
  ],
  [
    'Final scans',
    '25 of 48',
    '18 deliveries and 7 returns confirmed. The remaining shipments stay open.',
    'Check outcomes',
    'outcomes',
  ],
]
group($('steps'), (i) => {
  const [label, metric, desc, link, route] = tour[i]
  $('stage').innerHTML =
    `<small>${label}</small><strong>${metric}</strong><p>${desc}</p><a href="/desk#${route}">${link} ↗</a>`
})
group($('lang'), (i) => {
  const sample = [
    [
      'We missed you today. When can we try again?',
      'Tomorrow afternoon, please.',
      'Shall I request tomorrow afternoon?',
    ],
    ['आज डिलीवरी नहीं हो पाई। दोबारा कब आएँ?', 'कल दोपहर को।', 'कल दोपहर के लिए अनुरोध भेजें?'],
    [
      'Aaj delivery nahi ho paayi. Dobara kab aayein?',
      'Kal dopahar ko.',
      'Kal dopahar ke liye request bhejein?',
    ],
    [
      'இன்று டெலிவரி செய்ய முடியவில்லை. மீண்டும் எப்போது வரலாம்?',
      'நாளை மதியம்.',
      'நாளை மதியம் வரக் கோரிக்கை அனுப்பலாமா?',
    ],
  ]
  $('messages').innerHTML = sample[i]
    .map(
      (v, n) =>
        `<p lang="${['en', 'hi', 'hi-Latn', 'ta'][i]}"><b>${n === 1 ? 'Buyer' : 'Rescue AI'}</b>${v}</p>`,
    )
    .join('')
})
