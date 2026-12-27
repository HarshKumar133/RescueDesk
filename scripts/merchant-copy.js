// Produce a new offline SQLite database. Never overwrite the source or an existing file.
import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tables } from '../merchant/intake.js'
export async function copyLedger(source, destination, legacy = false) {
  const db = new DatabaseSync(source, { readOnly: true })
  const target = join(destination, 'ledger.sqlite')
  try {
    if (!db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name='teams'").get())
      throw Error('Choose a merchant ledger.')
    const version = db.prepare('PRAGMA user_version').get().user_version
    if (version > 2 || (legacy && version !== 2)) throw Error('Unsupported source version.')
    mkdirSync(destination, { mode: 0o700 })
    await backup(db, target)
  } finally {
    db.close()
  }
  const result = new DatabaseSync(target)
  try {
    result.exec('BEGIN IMMEDIATE; DELETE FROM sessions;')
    if (legacy) {
      // Preserve v2 evidence on the clone while isolating it from the old application.
      for (const name of tables) result.exec('ALTER TABLE ' + name + ' RENAME TO archive_v2_' + name)
      result.exec("UPDATE users SET active=0 WHERE role='supervisor'; PRAGMA user_version=0;")
    }
    result.exec('COMMIT')
    if (result.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw Error('Failed integrity check. Do not use this copy.')
    return target
  } finally {
    result.close()
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077)
  const [, , source, folder, flag] = process.argv
  if (!source || !folder || (flag && flag !== '--legacy'))
    throw Error('Supply source SQLite path, a new destination directory and optional --legacy.')
  await copyLedger(resolve(source), resolve(folder), flag === '--legacy')
  console.log('Offline copy verified. All copied sessions have expired.')
}
