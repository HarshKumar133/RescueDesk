import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { sample } from '../merchant/samples.js'
import { parseCSV } from '../merchant/ledger.js'
import { walkthrough } from './merchant-shift.js'

// Only these public assets can reach dist. Never copy a repository or data directory.
mkdirSync('dist', { recursive: true })
for (const name of [
  'home.css',
  'crossing.png',
  'desk.css',
  'desk.js',
  'inbox.css',
  'inbox.js',
  'labels.js',
  'map.js',
  'shift.css',
  'shift.js',
  'trips.html',
  'trips.js',
  'trip.js',
]) {
  copyFileSync('merchant/web/' + name, 'dist/' + name)
}
copyFileSync('merchant/web/home.html', 'dist/index.html')
copyFileSync('merchant/web/index.html', 'dist/desk.html')
copyFileSync('merchant/ledger.js', 'dist/ledger.js')
copyFileSync('public/index.html', 'dist/assessment.html')
for (const name of ['pattern.svg', 'style.css']) copyFileSync('public/' + name, 'dist/' + name)
const replace = (src, dst, before, after) => {
  const file = readFileSync(src, 'utf8')
  if (!file.includes(before)) throw Error('Missing route in ' + src)
  writeFileSync('dist/' + dst, file.replace(before, after))
}
replace('public/app.js', 'app.js', "fetch('/api/' + path", "fetch('/api/assessment/' + path")
replace('merchant/web/home.js', 'home.js', "fetch('/api/example')", "fetch('/tour.json')")
const points = sample().flatMap((csv) => parseCSV(csv).events)
const end = Math.max(...points.map((e) => e.at))
writeFileSync(
  'dist/tour.json',
  JSON.stringify(
    points.map(({ at, status, carrier }) => ({
      minute: Math.round((at - end) / 60000),
      status,
      carrier,
    })),
  ),
)
writeFileSync('dist/worked-shift.json', JSON.stringify(walkthrough()))
console.log('Built static merchant pages, demo evidence, and the assessment console.')
