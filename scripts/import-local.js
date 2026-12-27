import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { database, transaction, migrate, dueAt } from '../cloud/database.js'

export async function importBusiness(file, pool) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    db.exec('BEGIN')
    if (db.prepare('PRAGMA user_version').get().user_version !== 2)
      throw Error('Expected a v2 merchant ledger.')
    const businesses = db.prepare('SELECT id,name FROM teams WHERE demo=0').all()
    if (!businesses.length) return { workspaces: 0, members: 0, events: 0, threads: 0 }
    await migrate(pool)
    return await transaction(pool, async (client) => {
      const stats = { workspaces: 0, members: 0, events: 0, threads: 0 }
      for (const { id, name } of businesses) {
        const rows = (table) =>
          db.prepare('SELECT * FROM ' + table + ' WHERE team=? ORDER BY rowid').all(id)
        // Never merge or replace a workspace on conflict.
        await client.query('INSERT INTO rescuedesk.teams(id,name) VALUES ($1,$2)', [id, name])
        stats.workspaces++
        for (const member of rows('users')) {
          await client.query(
            `INSERT INTO rescuedesk.members(id,team,login,role,salt,password_hash,revoked_at)
     VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $7::boolean THEN NULL ELSE now() END)`,
            [
              member.id,
              id,
              member.login,
              member.role,
              member.salt,
              Buffer.from(member.hash),
              !!member.active,
            ],
          )
          stats.members++
        }
        for (const kind of [
          'scans',
          'records',
          'decisions_v2',
          'reviews',
          'journal',
          'policies',
          'profiles',
          'imports',
          'audit',
        ]) {
          const items = rows(kind).map(({ team, ...payload }) => payload)
          for (let n = 0; n < items.length; n += 500) {
            await client.query(
              `INSERT INTO rescuedesk.events(team,kind,payload)
        SELECT $1,$2,entry FROM jsonb_array_elements($3::jsonb) entry`,
              [id, kind, JSON.stringify(items.slice(n, n + 500))],
            )
          }
          stats.events += items.length
        }
        for (const thread of rows('threads')) {
          await client.query(
            'INSERT INTO rescuedesk.threads(team,id,parcel,revision,body,due) VALUES ($1,$2,$3,$4,$5,$6)',
            [id, thread.id, thread.parcel, thread.revision, thread.body, dueAt(JSON.parse(thread.body))],
          )
          stats.threads++
        }
      }
      return stats
    })
  } finally {
    db.close()
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Supply the path to a reviewed copy of a v2 ledger.')
  const pool = database(process.env.DATABASE_URL || process.env.POSTGRES_URL)
  try {
    console.log(await importBusiness(process.argv[2], pool))
  } catch (e) {
    console.error(
      'No workspaces imported. Verify the source, destination and unique logins.',
      e.code || '',
    )
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}
