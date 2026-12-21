import { neon } from '@neondatabase/serverless'
import { handleSync, postgres } from '../server/sync.js'
import { repository } from '../server/chapters.js'
import { eventRepository, emitFinished } from '../server/events.js'

let sql, store, chapters, events
const db = () => {
  const url = process.env.DATABASE_URL || process.env.STORAGE_DATABASE_URL
  if (!url) throw Error('Missing database')
  return (sql ??= neon(url))
}
export default async function sync(req, res) {
  await handleSync(
    req,
    res,
    process.env.SYNC_SECRET,
    () => (store ??= postgres(db())),
    (ids) => emitFinished(ids, (chapters ??= repository(db())), (events ??= eventRepository(db()))),
  )
}
