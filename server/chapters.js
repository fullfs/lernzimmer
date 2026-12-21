import { z } from 'zod'
import { createHash, timingSafeEqual } from 'node:crypto'

const text = z.string().trim().min(1).max(4000)
const id = z
  .string()
  .regex(/^[a-z][a-z0-9_-]{0,63}$/)
  .refine((s) => !Object.hasOwn(Object.prototype, s))
const pair = z.strictObject({ de: text, en: text })
const unique = (ids) => new Set(ids).size === ids.length
export const choice = z
  .strictObject({
    id: id.describe('Unique in the chapter. The recorded answer refers to it, so keep it on edits.'),
    de: text.max(400).describe('The question in German.'),
    en: text.max(400),
    options: z
      .array(z.strictObject({ id, de: text.max(400), en: text.max(400) }))
      .min(2)
      .max(6)
      .refine((o) => unique(o.map((x) => x.id)), 'Option IDs must be unique'),
    waiting: z
      .strictObject({ de: text.max(200), en: text.max(200) })
      .optional()
      .describe(
        'For a blocking choice: shown right after the answer, such as "Der Kerker wird geladen…". Progress messages for the chosen option come from set_choice_status.',
      ),
    result: z
      .strictObject({
        de: text.max(200),
        en: text.max(200),
        state: z.enum(['success', 'failure']),
      })
      .optional()
      .describe(
        'For a blocking choice: the final message under the answer, written for the chosen option, such as "Der Kerker ist bereit." (success) or an in-story "Der Kerker konnte nicht geladen werden." (failure). Add it in the same revision as the continuation, so both reach the reader together. It stays.',
      ),
    blocks: z
      .boolean()
      .optional()
      .describe(
        'Hide the rest of the chapter until the reader answers. To let the story wait for the answer, publish up to this sentence with unfinished: true; after the answer, add the continuation after it in a new revision, keeping the earlier sentences unchanged.',
      ),
  })
  .describe(
    'A choice the reader makes after this sentence. It is recorded once per sync profile. Without blocks it does not change this chapter, and later chapters can follow it. Put the words of the question, options, waiting and result in the chapter glossary, so the reader can tap them.',
  )
const sentence = pair.extend({
  paragraph: z.boolean().optional().describe('Start a new paragraph before this sentence.'),
  scene: text.optional(),
  phrases: z.array(pair).max(40).optional(),
  panel: z
    .enum(
      'message alert caution choice detail emphasis footer headline low progress stat success title warning'.split(
        ' ',
      ),
    )
    .optional(),
  choice: choice.optional(),
})
export const chapter = z.strictObject({
  id,
  book: id.describe(
    'Stable ID of the book, such as "regeln". Every chapter of a book has the same one. The cover belongs to it, so renaming series keeps the cover.',
  ),
  series: text.max(160).describe('The book title as readers see it. It may change.'),
  num: z.number().int().min(1).max(10000),
  title: text.max(240),
  genre: text.max(160),
  unfinished: z
    .boolean()
    .optional()
    .describe(
      'The chapter is not complete yet: the reader sees "Fortsetzung folgt…" at its end and it does not count as read. Omit it once the chapter is complete.',
    ),
  sentences: z
    .array(sentence)
    .min(1)
    .max(3000)
    .refine(
      (ss) => unique(ss.flatMap((s) => (s.choice ? [s.choice.id] : []))),
      'Choice IDs must be unique in the chapter',
    ),
  glossary: z
    .array(
      pair.extend({
        forms: z.array(text).max(100).optional(),
        usage: text
          .max(240)
          .optional()
          .describe(
            'A short German phrase showing the word in use, such as "dafür sorgen". Keep it out of en.',
          ),
      }),
    )
    .max(4000)
    .optional()
    .describe(
      'de is the dictionary form: the infinitive for verbs, the noun with its article, the base form otherwise. en translates that form. forms lists every form of it as it appears in the chapter.',
    ),
  words: z.array(z.strictObject({ t: text, items: z.array(pair) })).optional(),
  ex: z
    .array(
      z.strictObject({
        t: text,
        note: text.optional(),
        items: z.array(z.strictObject({ n: text, q: text, a: text, f: text.optional() })).min(1),
      }),
    )
    .optional(),
  drills: z
    .strictObject({
      nouns: z
        .array(
          z.strictObject({
            de: text.max(200).regex(/^(der|die|das) \S/),
            pl: text.max(200).optional(),
            en: text,
          }),
        )
        .max(2000)
        .optional(),
      verbs: z
        .array(
          z.strictObject({
            de: text.max(200),
            pres: text.max(200),
            prat: text.max(200),
            perf: text.max(200),
            en: text,
          }),
        )
        .max(1000)
        .optional(),
    })
    .optional()
    .describe(
      'Practice data for the Drills tab. nouns: base form with der/die/das, pl is the plural without article (alternatives separated by " / "), omit pl for nouns without a plural. verbs: irregular and mixed verbs only, as infinitive, er-form Präsens, er-form Präteritum and Perfekt with hat/ist (e.g. fahren, fährt, fuhr, ist gefahren).',
    ),
})
export const publication = z.strictObject({ revision: z.number().int().min(0).max(2147483646), chapter })
export const deletion = z.strictObject({ id, revision: z.number().int().min(1).max(2147483646) })
export function repository(sql) {
  let ready
  return async function run(action, params) {
    ready ??= sql`CREATE TABLE IF NOT EXISTS lernzimmer_chapters (
     id text NOT NULL, revision integer NOT NULL, payload jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(id,revision)
   )`
      .then(() => true)
      .catch((e) => {
        ready = undefined
        throw e
      })
    await ready
    if (action === 'list')
      return sql`SELECT id, revision, payload->>'book' as book, payload->>'series' as series,
     (payload->>'num')::int as num, payload->>'title' as title FROM (SELECT DISTINCT ON (id) id,revision,payload FROM lernzimmer_chapters ORDER BY id,revision DESC) latest WHERE payload <> 'null'::jsonb ORDER BY id`
    const { id, revision } = params
    if (action === 'read') {
      const [row] = await sql`SELECT revision,payload AS chapter FROM lernzimmer_chapters
       WHERE id=${id} AND (${revision}::int IS NULL OR revision=${revision}) ORDER BY revision DESC LIMIT 1`
      return row?.chapter ? row : undefined
    }
    if (action === 'delete') {
      // The next revision is a tombstone. A concurrent edit competes for the same primary key.
      const [removed] = await sql`INSERT INTO lernzimmer_chapters(id,revision,payload)
        SELECT id, revision+1, 'null'::jsonb FROM lernzimmer_chapters
        WHERE id=${id} AND revision=${revision} AND payload <> 'null'::jsonb
        ON CONFLICT DO NOTHING RETURNING id,revision`
      return removed
    }
    const [row] = await sql`INSERT INTO lernzimmer_chapters(id,revision,payload)
     SELECT ${id},${revision + 1},${JSON.stringify(params.chapter)}::jsonb
     WHERE (SELECT COALESCE(MAX(revision),0) FROM lernzimmer_chapters WHERE id=${id})=${revision}
     ON CONFLICT DO NOTHING RETURNING id,revision`
    return row
  }
}
const digest = (s) => createHash('sha256').update(s).digest()
export async function handle(req, res, env, run) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method === 'OPTIONS') return res.status(204).end()
  const fail = (status, error) => res.status(status).json({ error })
  const matches = (key) =>
    key?.length >= 32 &&
    timingSafeEqual(digest(req.headers.authorization || ''), digest('Bearer ' + key))
  const editor = env.CONTENT_SECRET !== env.SYNC_SECRET && matches(env.CONTENT_SECRET)
  const authenticated = editor || matches(env.SYNC_SECRET)
  try {
    if (req.method === 'GET') {
      res.setHeader('Access-Control-Allow-Origin', '*')
      const query = z
        .strictObject({
          id: id.optional(),
          format: z.enum(['json', 'text']).optional(),
          revision: z.coerce.number().int().positive().max(2147483647).optional(),
        })
        .safeParse(req.query)
      if (!query.success || (!query.data.id && (query.data.revision || query.data.format === 'text')))
        return fail(400, 'Invalid chapter query')
      if (!query.data.id) return res.status(200).json(await run('list'))
      if (query.data.revision && !authenticated)
        return fail(401, 'Authentication required for revision history')
      const row = await run('read', { id: query.data.id, revision: query.data.revision ?? null })
      if (!row) return fail(404, 'Chapter not found')
      if (query.data.format === 'text') {
        const { series, num, title, sentences } = row.chapter
        const lines = [series, 'Kapitel ' + num + ' · ' + title, '']
        for (const s of sentences) {
          if (s.scene) lines.push('', s.scene)
          if (s.paragraph) lines.push('')
          lines.push(s.de, s.en)
          if (s.choice) {
            const tag = s.choice.blocks ? ', blocks the rest' : ''
            lines.push('', '[Choice ' + s.choice.id + tag + '] ' + s.choice.de, s.choice.en)
            for (const o of s.choice.options) lines.push('- ' + o.id + ': ' + o.de + ' / ' + o.en)
            lines.push('')
          }
        }
        if (row.chapter.unfinished) lines.push('', '[Unfinished: Fortsetzung folgt]')
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        return res.status(200).end(lines.join('\n'))
      }
      return res.status(200).json(row)
    }
    if (req.method !== 'PUT' && req.method !== 'DELETE') return fail(405, 'Method not allowed')
    if (!authenticated) return fail(401, 'Unauthorized')
    if (!editor) return fail(403, 'Content key required')
    if (req.method === 'DELETE') {
      const parsed = deletion.safeParse({ ...req.query, revision: Number(req.query.revision) })
      if (!parsed.success || !/^[1-9]\d*$/.test(req.query.revision))
        return fail(400, 'Expected chapter id and positive revision')
      const row = await run('delete', parsed.data)
      return row ? res.status(200).json(row) : fail(409, 'Chapter missing or revision conflict')
    }
    if (req.headers['content-type']?.split(';')[0] !== 'application/json')
      return fail(415, 'Expected JSON')
    let body
    try {
      body = req.body
    } catch {
      return fail(400, 'Invalid JSON')
    }
    if (Buffer.byteLength(JSON.stringify(body ?? null)) > 524288)
      return fail(413, 'Maximum chapter size is 512 KiB')
    const parsed = publication.safeParse(body)
    if (!parsed.success)
      return fail(
        422,
        parsed.error.issues.slice(0, 8).map((i) => ({ path: i.path, message: i.message })),
      )
    const { revision, chapter } = parsed.data
    const row = await run('write', { id: chapter.id, revision, chapter })
    return row
      ? res.status(revision ? 200 : 201).json(row)
      : fail(409, 'Fetch the latest chapter and reconcile edits')
  } catch {
    return fail(503, 'Content unavailable')
  }
}
