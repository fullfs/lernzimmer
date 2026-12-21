import { createHash, timingSafeEqual } from 'node:crypto'

export function postgres(sql) {
  let ready
  async function init() {
    ready ??= sql`CREATE TABLE IF NOT EXISTS lernzimmer_progress (
      id integer PRIMARY KEY CHECK (id = 1),
      revision integer NOT NULL,
      data jsonb NOT NULL
    )`
      .then(() => true)
      .catch((error) => {
        ready = undefined
        throw error
      })
    await ready
  }
  return {
    async read() {
      await init()
      const [row] = await sql`SELECT revision, data FROM lernzimmer_progress WHERE id = 1`
      return row ?? { revision: 0, data: null }
    },
    async write(revision, data) {
      await init()
      const json = JSON.stringify(data)
      const [row] =
        revision === 0
          ? await sql`INSERT INTO lernzimmer_progress (id, revision, data)
            VALUES (1, 1, ${json}::jsonb) ON CONFLICT DO NOTHING RETURNING revision`
          : await sql`UPDATE lernzimmer_progress SET revision = revision + 1, data = ${json}::jsonb
            WHERE id = 1 AND revision = ${revision} RETURNING revision`
      return row
    },
  }
}

const digest = (value) => createHash('sha256').update(value).digest()
const record = (value) => !!value && typeof value === 'object' && !Array.isArray(value)
const fields = ['read', 'words', 'vprog', 'drills']
function valid(data) {
  return (
    record(data) &&
    Object.keys(data).length === fields.length &&
    fields.every((key) => record(data[key])) &&
    ['pos', 'seen', 'done'].every((key) => record(data.read[key])) &&
    Object.values(data.words).every((w) => typeof w?.de === 'string' && typeof w.ru === 'string') &&
    Object.values(data.vprog).every(Array.isArray) &&
    Object.values(data.drills).every(
      (group) => record(group) && Object.values(group).every(Array.isArray),
    )
  )
}

// Chapters read to the end in this write but not before. A first write or a large
// jump (a restored backup) announces nothing.
function newlyFinished(before, data) {
  const was = before?.data?.read?.seen
  if (!was) return []
  const ids = Object.keys(data.read.seen).filter((id) => data.read.seen[id] === 2 && was[id] !== 2)
  return ids.length <= 3 ? ids : []
}

export async function handleSync(req, res, secret, connect, finished) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method === 'OPTIONS') return res.status(204).end()
  const fail = (status, error) => res.status(status).json({ error })
  if (!secret || secret.length < 32) return fail(503, 'Sync not configured')
  if (!timingSafeEqual(digest(req.headers.authorization || ''), digest('Bearer ' + secret)))
    return fail(401, 'Unauthorized')
  try {
    if (req.method === 'GET') return res.status(200).json(await connect().read())
    if (req.method !== 'PUT') return fail(405, 'Method not allowed')
    if (req.headers['content-type']?.split(';')[0] !== 'application/json')
      return fail(415, 'Expected JSON')
    if (Number(req.headers['content-length']) > 1048576) return fail(413, 'Progress too large')
    let body
    try {
      body = req.body
    } catch {
      return fail(400, 'Invalid JSON')
    }
    const { revision, data } = body ?? {}
    if (!Number.isInteger(revision) || revision < 0 || revision >= 2147483647 || !valid(data))
      return fail(400, 'Invalid progress')
    if (Buffer.byteLength(JSON.stringify(data)) > 1048576) return fail(413, 'Progress too large')
    const before = finished ? await connect().read() : null
    const result = await connect().write(revision, data)
    if (!result) return fail(409, 'Revision conflict')
    // The write matched this revision, so `before` is exactly what it replaced.
    const ids = before?.revision === revision ? newlyFinished(before, data) : []
    if (ids.length) await finished(ids).catch(() => {})
    return res.status(200).json(result)
  } catch {
    return fail(503, 'Sync unavailable')
  }
}
