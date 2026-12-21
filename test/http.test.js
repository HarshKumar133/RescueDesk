import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('HTTP isolation, flag, takeover and racing confirmations', { timeout: 10000 }, async (t) => {
  const port = 34000 + Math.floor(Math.random() * 10000)
  const child = spawn(process.execPath, ['server.js'], {
    env: { PORT: port, DATA_DIR: mkdtempSync(join(tmpdir(), 'rescue-http-')) },
  })
  t.after(() => child.kill())
  await once(child.stdout, 'data')
  const call = (path, body, cookie = '') =>
    fetch('http://127.0.0.1:' + port + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', cookie },
      body: body && JSON.stringify(body),
    })
  assert.equal((await call('eval/conversations', {})).status, 404)
  const inbox = await call('inbox')
  const cookie = inbox.headers.get('set-cookie').split(';')[0]
  const { list } = await inbox.json()
  const id = list.find((x) => x.status === 'Confirming' && x.reason === 'CUSTOMER_NOT_REACHABLE').id
  const path = 'cases/' + id
  const chat = 'chat/' + id
  assert.equal((await call(path)).status, 404)
  const take = await (await call(path + '/takeover', {}, cookie)).json()
  assert(!take.pending)
  assert.equal((await call(path + '/ops', { text: 'I promise a discount' }, cookie)).status, 422)
  await call(chat, { text: 'Yes' })
  assert.equal((await (await call(chat)).json()).status, 'Human')
  await call(path + '/ops', { text: 'I will check.' }, cookie)
  assert.equal((await (await call(chat)).json()).events.at(-1).role, 'ops')
  await call(path + '/release', {}, cookie)
  await call(chat, { text: 'yes' })
  assert.equal((await (await call(chat)).json()).status, 'Active')
  await call(chat, { text: 'UPI link please' })
  await Promise.all(Array.from({ length: 4 }, () => call(chat, { text: 'yes' })))
  const c = await (await call(path, undefined, cookie)).json()
  assert.equal(c.status, 'Resolved')
  assert.equal(c.events.filter((e) => e.text.startsWith('TMS accepted')).length, 1)
  assert.equal((await call(path + '/takeover', {}, cookie)).status, 409)
})
