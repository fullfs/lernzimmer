import { z } from 'zod'
import { createHash, timingSafeEqual } from 'node:crypto'
import { chapter } from './chapters.js'

// Reader choices: one answer per choice for the sync profile. A reset
// (content key only) appends an empty revision, so history is kept.
const id = chapter.shape.id
const target = z.strictObject({ chapter: id, choice: id })
export const answer = target.extend({ option: id })
const line = z.string().trim().min(1).max(200)
export const statusUpdate = target
  .extend({
    de: line.describe(
      'In German, such as "Die Monster werden erschaffen…" or "Der Kerker konnte nicht geladen werden."',
    ),
    en: line,
    glossary: z
      .array(
        z.strictObject({
          de: z.string().trim().min(1).max(120),
          en: z.string().trim().min(1).max(200),
          forms: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
        }),
      )
      .max(30)
      .optional()
      .describe(
        'Translations of the words in de, as in the chapter glossary (forms for inflected words), so the reader can tap each word.',
      ),
  })
  .describe(
    "A progress message under the reader's answered blocking choice while the continuation is written. It replaces the previous one and gives way to the continuation and the choice's result.",
  )

export function choiceRepository(sql) {
  let ready
  return async function run(action, params = {}) {
    ready ??= sql`CREATE TABLE IF NOT EXISTS lernzimmer_choices (
     chapter text NOT NULL, choice text NOT NULL, revision integer NOT NULL, option text,
     created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(chapter,choice,revision)
   )`
      .then(
        () => sql`CREATE TABLE IF NOT EXISTS lernzimmer_choice_status (
     chapter text NOT NULL, choice text NOT NULL, de text NOT NULL, en text NOT NULL,
     state text NOT NULL DEFAULT 'working', updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(chapter,choice)
   )`,
      )
      .then(() => sql`ALTER TABLE lernzimmer_choice_status ADD COLUMN IF NOT EXISTS glossary text`)
      .then(() => true)
      .catch((e) => {
        ready = undefined
        throw e
      })
    await ready
    if (action === 'list')
      return sql`SELECT latest.chapter, latest.choice, option, created_at AS chosen_at,
       CASE WHEN s.de IS NULL THEN NULL ELSE json_build_object('de', s.de, 'en', s.en, 'state', s.state, 'glossary', COALESCE(s.glossary, '[]')::json) END AS status FROM (
       SELECT DISTINCT ON (chapter,choice) chapter,choice,option,created_at FROM lernzimmer_choices
       ORDER BY chapter,choice,revision DESC) latest
       LEFT JOIN lernzimmer_choice_status s ON s.chapter=latest.chapter AND s.choice=latest.choice
       WHERE option IS NOT NULL ORDER BY chosen_at`
    const { chapter, choice } = params
    if (action === 'read') {
      const [row] = await sql`SELECT option, created_at AS chosen_at FROM lernzimmer_choices
       WHERE chapter=${chapter} AND choice=${choice} ORDER BY revision DESC LIMIT 1`
      return row?.option ? { chapter, choice, ...row } : undefined
    }
    if (action === 'status') {
      if (!(await run('read', { chapter, choice }))) return undefined
      const glossary = JSON.stringify(params.glossary ?? [])
      const [row] = await sql`INSERT INTO lernzimmer_choice_status(chapter,choice,de,en,state,glossary)
       VALUES (${chapter},${choice},${params.de},${params.en},'working',${glossary})
       ON CONFLICT (chapter,choice) DO UPDATE SET de=excluded.de, en=excluded.en,
        state=excluded.state, glossary=excluded.glossary, updated_at=now()
       RETURNING chapter, choice, de, en, state`
      return row
    }
    // choose writes only when nothing is chosen; reset only when something is.
    // Concurrent writers compete for the same primary key.
    const [row] =
      action === 'choose'
        ? await sql`INSERT INTO lernzimmer_choices(chapter,choice,revision,option)
         SELECT ${chapter}, ${choice}, COALESCE(MAX(revision),0)+1, ${params.option}::text
         FROM lernzimmer_choices WHERE chapter=${chapter} AND choice=${choice}
         HAVING (SELECT option FROM lernzimmer_choices WHERE chapter=${chapter} AND choice=${choice}
          ORDER BY revision DESC LIMIT 1) IS NULL
         ON CONFLICT DO NOTHING RETURNING chapter, choice, option, created_at AS chosen_at`
        : await sql`INSERT INTO lernzimmer_choices(chapter,choice,revision,option)
         SELECT ${chapter}, ${choice}, MAX(revision)+1, NULL
         FROM lernzimmer_choices WHERE chapter=${chapter} AND choice=${choice}
         HAVING (SELECT option FROM lernzimmer_choices WHERE chapter=${chapter} AND choice=${choice}
          ORDER BY revision DESC LIMIT 1) IS NOT NULL
         ON CONFLICT DO NOTHING RETURNING chapter, choice`
    if (row && action === 'reset')
      await sql`DELETE FROM lernzimmer_choice_status WHERE chapter=${chapter} AND choice=${choice}`
    return row
  }
}

// The question and the chosen answer, from the chapter's current revision.
export async function describe(rows, chapters) {
  const cache = new Map()
  return Promise.all(
    rows.map(async (r) => {
      if (!cache.has(r.chapter))
        cache.set(r.chapter, chapters('read', { id: r.chapter, revision: null }))
      const c = (await cache.get(r.chapter))?.chapter
      const q = c?.sentences.find((s) => s.choice?.id === r.choice)?.choice
      const o = q?.options.find((o) => o.id === r.option)
      return {
        book: c?.book ?? null,
        ...r,
        question: q ? { de: q.de, en: q.en } : null,
        answer: o ? { de: o.de, en: o.en } : null,
      }
    }),
  )
}

const digest = (s) => createHash('sha256').update(s).digest()
export async function handleChoices(req, res, env, run, chapters, emit) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method === 'OPTIONS') return res.status(204).end()
  const fail = (status, error, extra) => res.status(status).json({ error, ...extra })
  const matches = (k) =>
    k?.length >= 32 && timingSafeEqual(digest(req.headers.authorization || ''), digest('Bearer ' + k))
  const editor = env.CONTENT_SECRET !== env.SYNC_SECRET && matches(env.CONTENT_SECRET)
  const reader = matches(env.SYNC_SECRET)
  if (!editor && !reader) return fail(401, 'Unauthorized')
  try {
    if (req.method === 'GET') {
      const query = z.strictObject({ book: id.optional() }).safeParse(req.query)
      if (!query.success) return fail(400, 'Invalid choices query')
      const rows = await describe(await run('list'), chapters)
      return res
        .status(200)
        .json(query.data.book ? rows.filter((r) => r.book === query.data.book) : rows)
    }
    if (req.method === 'DELETE') {
      if (!editor) return fail(403, 'Content key required')
      const t = target.safeParse(req.query)
      if (!t.success) return fail(400, 'Give chapter and choice')
      const row = await run('reset', t.data)
      return row ? res.status(200).json(t.data) : fail(404, 'Nothing chosen')
    }
    if (req.method === 'PATCH') {
      if (!editor) return fail(403, 'Content key required')
      const s = statusUpdate.safeParse(req.body)
      if (!s.success) return fail(400, 'Give chapter, choice, de and en')
      const row = await run('status', s.data)
      return row ? res.status(200).json(row) : fail(404, 'Nothing chosen')
    }
    if (req.method !== 'POST') return fail(405, 'Method not allowed')
    if (!reader) return fail(403, 'Sync key required')
    if (req.headers['content-type']?.split(';')[0] !== 'application/json')
      return fail(415, 'Expected JSON')
    const parsed = answer.safeParse(req.body)
    if (!parsed.success) return fail(400, 'Give chapter, choice and option')
    const a = parsed.data
    const c = (await chapters('read', { id: a.chapter, revision: null }))?.chapter
    const q = c?.sentences.find((s) => s.choice?.id === a.choice)?.choice
    if (!q?.options.some((o) => o.id === a.option)) return fail(422, 'Unknown choice or option')
    const row = await run('choose', a)
    if (row) {
      // Subscribers (MCP Events) learn about the answer; delivery never blocks the reader's result.
      if (emit)
        await describe([row], chapters)
          .then(([d]) => emit({ ...d, chosen_at: new Date(d.chosen_at).toISOString() }))
          .catch(() => {})
      return res.status(201).json(row)
    }
    const current = await run('read', a)
    return fail(409, 'Already chosen', { option: current?.option ?? null })
  } catch {
    return fail(503, 'Choices unavailable')
  }
}
