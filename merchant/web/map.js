import { table, fields, word, aliases } from '../ledger.js'

const unsafe =
  /phone|mobile|address|email|(^|_)name($|_)|notes?|password|contact_number|free_text|customer(?!_ref)|(^|_)pin(code)?$|(^|_)tel($|_)|token|card_number/
const encode = (cells) => cells.map((v) => '"' + v.replaceAll('"', '""') + '"').join(',')
export function inspect(input) {
  if (input.includes('\ufffd') || input.includes('\0')) throw Error('Use UTF-8 CSV files.')
  const [head, ...rows] = table(input)
  const headers = head.map(word)
  if (new Set(headers).size !== head.length || headers.some((k) => !k))
    throw Error('Remove empty and duplicate headings before trying again.')
  const targets = headers.map((k) =>
    unsafe.test(k) ? '' : Object.hasOwn(aliases, k) ? aliases[k] : fields.includes(k) ? k : '',
  )
  return { head, headers, targets, rows }
}
export function mapped(file, targets) {
  const chosen = targets.filter(Boolean)
  if (!chosen.length || new Set(chosen).size !== chosen.length)
    throw Error('Choose each target field only once.')
  if (file.rows.some((r) => r.length !== targets.length))
    throw Error('Column counts differ. Check your file before mapping.')
  const positions = targets.map((k, i) => (k ? i : -1)).filter((n) => n >= 0)
  if (positions.some((i) => unsafe.test(file.headers[i]) || !fields.includes(targets[i])))
    throw Error('Remove personal columns before mapping.')
  return [chosen.join(','), ...file.rows.map((row) => encode(positions.map((i) => row[i])))].join('\n')
}
export function mapper({ modal, api, opt, esc, preview }) {
  let files = [],
    layouts = []
  const zoneOptions = { offset: 'Explicit offset in file', IST: 'IST · Asia/Kolkata', UTC: 'UTC' }
  const render = () =>
    modal(
      'Map courier fields',
      `<p>Only mapped columns leave the browser. Check that values are anonymous. Unrecognized and personal columns start excluded. Confirm how to interpret timestamps without an offset.</p>
 <form id="mapFiles">${files
   .map(
     (
       f,
       i,
     ) => `<section class="mapFile"><h3>File ${i + 1} · ${f.rows.length} row${f.rows.length === 1 ? '' : 's'}</h3>
 <label>Saved mapping<select data-layout="${i}"><option value="">Match automatically</option>${layouts.map((l, n) => (l.headers.every((h) => f.headers.includes(h)) ? `<option value="${n}">${esc(l.label)} · v${l.version}</option>` : '')).join('')}</select></label>
 <label>Time zone<select name="zone${i}">${opt(zoneOptions)}</select></label>
 <details ${f.targets.some((t) => !t) ? 'open' : ''}><summary>Map ${f.headers.length} columns</summary>
 ${f.headers.map((k, n) => `<label class="mapRow"><span>${esc(f.head[n])}</span><select data-target ${unsafe.test(k) ? 'disabled' : ''}>${opt({ '': 'Discard locally', ...Object.fromEntries(fields.map((x) => [x, x])) }, f.targets[n])}</select></label>`).join('')}</details>
 <label>Save as a new version (optional)<input maxlength="32" name="label${i}" placeholder="e.g. Blue courier"></label></section>`,
   )
   .join('')}
 <button class="primary">Preview mapped records</button></form>`,
    )
  async function start(raw) {
    files = raw.map(inspect)
    layouts = await api('profiles')
    render()
  }
  function choose(el) {
    const f = files[Number(el.dataset.layout)],
      section = el.closest('section')
    const profile = el.value === '' ? null : layouts[Number(el.value)]
    section.querySelector('[name^=zone]').value = profile?.zone || 'offset'
    section
      .querySelectorAll('[data-target]')
      .forEach(
        (s, n) =>
          (s.value = profile
            ? profile.targets[profile.headers.indexOf(f.headers[n])] || ''
            : f.targets[n]),
      )
  }
  async function submit(form) {
    const payload = []
    for (const [i, section] of [...form.querySelectorAll('.mapFile')].entries()) {
      const f = files[i],
        targets = [...section.querySelectorAll('[data-target]')].map((s) => s.value)
      const csv = mapped(f, targets)
      const label = form.elements['label' + i].value.trim(),
        zone = form.elements['zone' + i].value
      const headers = f.headers.filter((_, n) => targets[n])
      const version = section.querySelector('[data-layout]').value
      let profile = version === '' ? null : layouts[Number(version)]
      if (label) {
        profile = await api('profiles', { headers, targets: targets.filter(Boolean), label, zone })
        layouts.push(profile)
        form.elements['label' + i].value = ''
        const chooser = section.querySelector('[data-layout]')
        chooser.add(new Option(label + ' v' + profile.version, String(layouts.length - 1)))
        chooser.value = String(layouts.length - 1)
      }
      if (
        profile &&
        (profile.zone !== zone ||
          profile.targets.join(',') !== targets.filter(Boolean).join(',') ||
          profile.headers.join(',') !== headers.join(','))
      )
        throw Error('Your mapping differs. Save a new version or use automatic matching.')
      payload.push({ csv, zone, label: profile?.label, version: profile?.version })
    }
    await preview(payload)
  }
  return {
    start,
    choose,
    submit,
    clear: () => {
      files = []
      layouts = []
    },
  }
}
