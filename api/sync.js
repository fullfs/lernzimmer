import { neon } from '@neondatabase/serverless'
import { handleSync, postgres } from '../server/sync.js'

let store
export default async function sync(req, res) {
  await handleSync(req, res, process.env.SYNC_SECRET, () => {
    const url = process.env.DATABASE_URL || process.env.STORAGE_DATABASE_URL
    if (!url) throw Error('Missing database')
    return (store ??= postgres(neon(url)))
  })
}
