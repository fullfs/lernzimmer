import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { repository } from '../server/chapters.js'
import { coverRepository, handleCovers } from '../server/covers.js'

test('Book covers, chapter overrides, coverage check, image download and removal', async (t) => {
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
    run = coverRepository(sql)
  const env = { SYNC_SECRET: 'x'.repeat(64), CONTENT_SECRET: 'y'.repeat(64) }
  async function request(method, query = {}, body, key = env.CONTENT_SECRET) {
    const res = {
      headers: {},
      setHeader(k, v) {
        this.headers[k] = v
      },
      end(value) {
        this.value = value
      },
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
    await handleCovers(req, res, env, run, () => chapters('list'))
    return res
  }
  for (const [id, num] of [
    ['one', 1],
    ['two', 2],
  ])
    await chapters('write', {
      id,
      revision: 0,
      chapter: { id, book: 'bk', series: 'Book', num, title: 'T', genre: 'A2', sentences: [] },
    })
  const png = 'data:image/png;base64,iVBORw0KGgo='
  const svg = 'data:image/svg+xml;base64,PHN2Zy8+'
  const shown = async () =>
    (await request('GET', {}, null, '')).value.chapters.map((c) => [c.id, c.cover])

  assert.deepEqual(await shown(), [
    ['one', null],
    ['two', null],
  ])
  assert.equal((await request('PUT', {}, { book: 'bk', image: png }, '')).code, 401)
  assert.equal((await request('PUT', {}, { book: 'bk', image: png }, env.SYNC_SECRET)).code, 403)
  assert.equal((await request('PUT', {}, { book: 'bk', image: 'data:text/html;base64,AA==' })).code, 422)
  assert.equal((await request('PUT', {}, { book: 'bk', chapter: 'one', image: png })).code, 422)
  const put = await request('PUT', {}, { book: 'bk', image: png })
  assert.equal(put.code, 200)
  assert.equal(put.value.revision, 1)
  assert.deepEqual(await shown(), [
    ['one', 'book'],
    ['two', 'book'],
  ])
  assert.equal((await request('PUT', {}, { chapter: 'two', image: svg })).code, 200)
  const list = (await request('GET', {}, null, '')).value
  assert.deepEqual(
    list.chapters.map((c) => [c.id, c.cover]),
    [
      ['one', 'book'],
      ['two', 'chapter'],
    ],
  )
  assert.deepEqual(list.books, [{ book: 'bk', hash: put.value.hash, size: png.length }])
  assert.equal(list.own[0].chapter, 'two')

  const one = await request('GET', { book: 'bk' }, null, '')
  assert.deepEqual(one.value, { book: 'bk', hash: put.value.hash, image: png })
  const raw = await request('GET', { chapter: 'two', format: 'image' }, null, '')
  assert.equal(raw.headers['Content-Type'], 'image/svg+xml')
  assert.equal(raw.value.toString(), '<svg/>')
  assert.equal((await request('GET', { chapter: 'one' }, null, '')).code, 404)
  assert.equal((await request('GET', { book: 'bk', chapter: 'one' }, null, '')).code, 400)

  assert.equal((await request('DELETE', { chapter: 'two' }, null, env.SYNC_SECRET)).code, 403)
  assert.equal((await request('DELETE', { chapter: 'two' })).code, 200)
  assert.equal((await request('DELETE', { chapter: 'two' })).code, 404)
  assert.deepEqual(await shown(), [
    ['one', 'book'],
    ['two', 'book'],
  ])
  // Renaming the book keeps its cover: it belongs to the book ID.
  await chapters('write', {
    id: 'one',
    revision: 1,
    chapter: {
      id: 'one',
      book: 'bk',
      series: 'Renamed',
      num: 1,
      title: 'T',
      genre: 'A2',
      sentences: [],
    },
  })
  assert.deepEqual((await shown())[0], ['one', 'book'])
  // Replacing keeps history: the old image stays in an earlier revision.
  assert.equal((await request('PUT', {}, { book: 'bk', image: svg })).value.revision, 2)
  assert.equal((await request('GET', { book: 'bk' }, null, '')).value.image, svg)
})
