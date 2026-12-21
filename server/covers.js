import { z } from 'zod'
import { createHash, timingSafeEqual } from 'node:crypto'
import { chapter } from './chapters.js'

// A book has one cover, by its stable ID. A chapter may override it with its own.
export const image = z
  .string()
  .max(400000)
  .regex(/^data:image\/(?:svg\+xml|png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
  .describe('Base64 image data URL: svg+xml, png, jpeg or webp, at most about 290 KB.')
const target = z.union([
  z.strictObject({ book: chapter.shape.book }),
  z.strictObject({ chapter: chapter.shape.id }),
])
export const upload = z.union([
  z.strictObject({ book: chapter.shape.book, image }),
  z.strictObject({ chapter: chapter.shape.id, image }),
])
// For MCP: clients need an object schema, so one of book or chapter is checked by refine.
const either = (t) => (t.book === undefined) !== (t.chapter === undefined)
const targetFields = {
  book: chapter.shape.book
    .optional()
    .describe('Stable book ID: the cover of every chapter of the book.'),
  chapter: chapter.shape.id.optional().describe('Chapter ID: a cover for this chapter only.'),
}
export const coverTarget = z.strictObject(targetFields).refine(either, 'Give either book or chapter')
export const coverUpload = z
  .strictObject({ ...targetFields, image })
  .refine(either, 'Give either book or chapter')
export const coverKey = (t) => (t.book !== undefined ? 'book:' + t.book : 'chapter:' + t.chapter)
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)

export function coverRepository(sql) {
  let ready
  return async function run(action, params = {}) {
    ready ??= sql`CREATE TABLE IF NOT EXISTS lernzimmer_covers (
     key text NOT NULL, revision integer NOT NULL, image text, hash text,
     created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(key,revision)
   )`
      .then(() => true)
      .catch((e) => {
        ready = undefined
        throw e
      })
    await ready
    if (action === 'list')
      return sql`SELECT key, hash, length(image) AS size FROM (SELECT DISTINCT ON (key) key,hash,image
       FROM lernzimmer_covers ORDER BY key,revision DESC) latest WHERE image IS NOT NULL ORDER BY key`
    if (action === 'read') {
      const [row] = await sql`SELECT image, hash FROM lernzimmer_covers WHERE key=${params.key}
       ORDER BY revision DESC LIMIT 1`
      return row?.image ? row : undefined
    }
    // write: a new revision; null image removes the cover. History is kept.
    const value = params.image ?? null
    const [row] = await sql`INSERT INTO lernzimmer_covers(key,revision,image,hash)
     SELECT ${params.key}, COALESCE(MAX(revision),0)+1, ${value}::text, ${value && hash(value)}::text
     FROM lernzimmer_covers WHERE key=${params.key}
     RETURNING key, revision, hash`
    return row
  }
}

// Which cover each chapter shows: its own, its book's, or none.
export async function coverage(run, chapters) {
  const rows = await run('list')
  const covers = new Map(rows.map((r) => [r.key, r]))
  const stored = (prefix, name) =>
    rows
      .filter((r) => r.key.startsWith(prefix))
      .map((r) => ({ [name]: r.key.slice(prefix.length), hash: r.hash, size: Number(r.size) }))
  return {
    books: stored('book:', 'book'),
    own: stored('chapter:', 'chapter'),
    chapters: chapters.map((c) => {
      const own = covers.get('chapter:' + c.id),
        book = covers.get('book:' + c.book)
      return {
        id: c.id,
        book: c.book,
        series: c.series,
        num: c.num,
        cover: own ? 'chapter' : book ? 'book' : null,
        hash: (own ?? book)?.hash ?? null,
      }
    }),
  }
}

const digest = (s) => createHash('sha256').update(s).digest()
export async function handleCovers(req, res, env, run, chapters) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method === 'OPTIONS') return res.status(204).end()
  const fail = (status, error) => res.status(status).json({ error })
  try {
    if (req.method === 'GET') {
      res.setHeader('Access-Control-Allow-Origin', '*')
      const query = z
        .strictObject({
          book: z.string().optional(),
          chapter: z.string().optional(),
          format: z.enum(['json', 'image']).optional(),
        })
        .safeParse(req.query)
      if (!query.success) return fail(400, 'Invalid cover query')
      const { format, ...rest } = query.data
      if (!Object.keys(rest).length) {
        if (format) return fail(400, 'Invalid cover query')
        return res.status(200).json(await coverage(run, await chapters()))
      }
      const t = target.safeParse(rest)
      if (!t.success) return fail(400, 'Give either book or chapter')
      const row = await run('read', { key: coverKey(t.data) })
      if (!row) return fail(404, 'No cover')
      if (format === 'image') {
        const [, type, data] = row.image.match(/^data:([^;]+);base64,(.*)$/)
        res.setHeader('Content-Type', type)
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
        return res.status(200).end(Buffer.from(data, 'base64'))
      }
      return res.status(200).json({ ...t.data, hash: row.hash, image: row.image })
    }
    if (req.method !== 'PUT' && req.method !== 'DELETE') return fail(405, 'Method not allowed')
    const matches = (k) =>
      k?.length >= 32 && timingSafeEqual(digest(req.headers.authorization || ''), digest('Bearer ' + k))
    if (!(env.CONTENT_SECRET !== env.SYNC_SECRET && matches(env.CONTENT_SECRET)))
      return fail(matches(env.SYNC_SECRET) ? 403 : 401, 'Content key required')
    if (req.method === 'DELETE') {
      const t = target.safeParse(req.query)
      if (!t.success) return fail(400, 'Give either book or chapter')
      if (!(await run('read', { key: coverKey(t.data) }))) return fail(404, 'No cover')
      const row = await run('write', { key: coverKey(t.data), image: null })
      return res.status(200).json({ ...t.data, revision: row.revision })
    }
    if (req.headers['content-type']?.split(';')[0] !== 'application/json')
      return fail(415, 'Expected JSON')
    const parsed = upload.safeParse(req.body)
    if (!parsed.success)
      return fail(
        422,
        parsed.error.issues.slice(0, 8).map((i) => ({ path: i.path, message: i.message })),
      )
    const { image: value, ...t } = parsed.data
    const row = await run('write', { key: coverKey(t), image: value })
    return res.status(200).json({ ...t, revision: row.revision, hash: row.hash })
  } catch {
    return fail(503, 'Covers unavailable')
  }
}
