import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { chapter, repository } from '../server/chapters.js'
import { choiceRepository, handleChoices } from '../server/choices.js'

const choice = {
  id: 'door',
  de: 'Was macht Lena?',
  en: 'What does Lena do?',
  options: [
    { id: 'open', de: 'Sie öffnet die Tür.', en: 'She opens the door.' },
    { id: 'wait', de: 'Sie wartet.', en: 'She waits.' },
  ],
}
const story = {
  id: 'one',
  book: 'bk',
  series: 'Book',
  num: 1,
  title: 'T',
  genre: 'A2',
  sentences: [
    { de: 'Lena steht vor der Tür.', en: 'Lena stands at the door.', choice },
    { de: 'Es ist kalt.', en: 'It is cold.' },
  ],
}

test('Chapters validate choices', () => {
  assert.ok(chapter.safeParse(story).success)
  const twice = { ...story, sentences: story.sentences.map((s) => ({ ...s, choice })) }
  assert.equal(chapter.safeParse(twice).success, false)
  const same = { ...choice, options: [choice.options[0], choice.options[0]] }
  assert.equal(
    chapter.safeParse({ ...story, sentences: [{ ...story.sentences[0], choice: same }] }).success,
    false,
  )
  const one = { ...choice, options: [choice.options[0]] }
  assert.equal(
    chapter.safeParse({ ...story, sentences: [{ ...story.sentences[0], choice: one }] }).success,
    false,
  )
})

test('A reader chooses once; only the content key resets the choice', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const sql = async (parts, ...values) =>
    (
      await db.query(
        parts.reduce((q, p, i) => q + '$' + i + p),
        values,
      )
    ).rows
  const chapters = repository(sql),
    run = choiceRepository(sql)
  const env = { SYNC_SECRET: 'x'.repeat(64), CONTENT_SECRET: 'y'.repeat(64) }
  async function request(method, { query = {}, body, key = env.SYNC_SECRET } = {}) {
    const res = {
      setHeader() {},
      end() {},
      status(code) {
        this.code = code
        return this
      },
      json(value) {
        this.value = value
      },
    }
    const req = {
      method,
      query,
      body,
      headers: {
        ...(key ? { authorization: 'Bearer ' + key } : {}),
        'content-type': 'application/json',
      },
    }
    await handleChoices(req, res, env, run, chapters)
    return res
  }
  await chapters('write', { id: 'one', revision: 0, chapter: story })
  const pick = (option, key) =>
    request('POST', { body: { chapter: 'one', choice: 'door', option }, key })

  assert.equal((await request('GET', { key: null })).code, 401)
  assert.deepEqual((await request('GET')).value, [])
  assert.equal((await pick('jump')).code, 422)
  assert.equal(
    (await request('POST', { body: { chapter: 'one', choice: 'nope', option: 'open' } })).code,
    422,
  )
  assert.equal((await pick('open', env.CONTENT_SECRET)).code, 403)

  const first = await pick('open')
  assert.equal(first.code, 201)
  assert.equal(first.value.option, 'open')
  const again = await pick('wait')
  assert.equal(again.code, 409)
  assert.equal(again.value.option, 'open')

  const [row] = (await request('GET', { key: env.CONTENT_SECRET })).value
  assert.equal(row.book, 'bk')
  assert.equal(row.chapter, 'one')
  assert.equal(row.choice, 'door')
  assert.equal(row.option, 'open')
  assert.deepEqual(row.question, { de: choice.de, en: choice.en })
  assert.deepEqual(row.answer, { de: 'Sie öffnet die Tür.', en: 'She opens the door.' })
  assert.ok(row.chosen_at)
  assert.equal((await request('GET', { query: { book: 'other' } })).value.length, 0)
  assert.equal((await request('GET', { query: { book: 'bk' } })).value.length, 1)

  const target = { chapter: 'one', choice: 'door' }
  assert.equal((await request('DELETE', { query: target })).code, 403)
  assert.equal((await request('DELETE', { query: target, key: env.CONTENT_SECRET })).code, 200)
  assert.equal((await request('DELETE', { query: target, key: env.CONTENT_SECRET })).code, 404)
  assert.deepEqual((await request('GET')).value, [])

  assert.equal((await pick('wait')).code, 201)
  assert.equal((await request('GET')).value[0].option, 'wait')
  const history = await sql`SELECT revision, option FROM lernzimmer_choices ORDER BY revision`
  assert.deepEqual(
    history.map((r) => r.option),
    ['open', null, 'wait'],
  )

  // The writer's messages under the answer: progress, then a final one.
  const status = (body, key) => request('PATCH', { body: { ...target, ...body }, key })
  assert.equal((await status({ de: 'Lädt…', en: 'Loading…' })).code, 403)
  const working = await status({ de: 'Lädt…', en: 'Loading…' }, env.CONTENT_SECRET)
  assert.equal(working.code, 200)
  assert.equal(working.value.state, 'working')
  assert.deepEqual((await request('GET')).value[0].status, {
    de: 'Lädt…',
    en: 'Loading…',
    state: 'working',
    glossary: [],
  })
  // A message brings translations for its words.
  const words = [{ de: 'fertig', en: 'done, ready' }]
  await status({ de: 'Fast fertig…', en: 'Almost done…', glossary: words }, env.CONTENT_SECRET)
  const latest = (await request('GET')).value[0].status
  assert.equal(latest.de, 'Fast fertig…')
  assert.deepEqual(latest.glossary, words)
  assert.equal(
    (await status({ de: 'x', en: 'x', glossary: [{ de: 'x' }] }, env.CONTENT_SECRET)).code,
    400,
  )
  // The final message belongs to the chapter revision, not to this call.
  assert.equal((await status({ de: 'x', en: 'x', state: 'success' }, env.CONTENT_SECRET)).code, 400)
  assert.equal(
    (
      await request('PATCH', {
        body: { chapter: 'one', choice: 'nope', de: 'x', en: 'x' },
        key: env.CONTENT_SECRET,
      })
    ).code,
    404,
  )
  await request('DELETE', { query: target, key: env.CONTENT_SECRET })
  assert.equal((await status({ de: 'x', en: 'x' }, env.CONTENT_SECRET)).code, 404)
  assert.equal((await pick('open')).code, 201)
  assert.equal((await request('GET')).value[0].status, null)
})

test('A blocking choice and an unfinished chapter are part of the chapter format', () => {
  const draft = {
    id: 'w1',
    book: 'wald',
    series: 'Wald',
    num: 1,
    title: 'Weg',
    genre: 'A2',
    unfinished: true,
    sentences: [
      {
        de: 'Der Weg teilt sich.',
        en: 'The path splits.',
        choice: {
          id: 'weg',
          de: 'Wohin?',
          en: 'Where?',
          blocks: true,
          waiting: { de: 'Lädt…', en: 'Loading…' },
          result: { de: 'Bereit.', en: 'Ready.', state: 'success' },
          options: [
            { id: 'l', de: 'Links.', en: 'Left.' },
            { id: 'r', de: 'Rechts.', en: 'Right.' },
          ],
        },
      },
    ],
  }
  assert.ok(chapter.safeParse(draft).success)
  assert.equal(chapter.safeParse({ ...draft, unfinished: 'yes' }).success, false)
  const bad = structuredClone(draft)
  bad.sentences[0].choice.result.state = 'working'
  assert.equal(chapter.safeParse(bad).success, false)
})
