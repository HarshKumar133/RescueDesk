import { database, migrate } from '../cloud/database.js'
const pool = database(process.env.DATABASE_URL || process.env.POSTGRES_URL)
try {
  await migrate(pool)
  console.log('RescueDesk PostgreSQL schema is ready.')
} catch (err) {
  console.error('Migration failed. Check connection settings and schema permissions.', err.code || '')
  process.exitCode = 1
} finally {
  await pool.end()
}
