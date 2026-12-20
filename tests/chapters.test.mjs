import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { handle, repository } from '../server/chapters.js'
test('Publish, validate, read history and reject stale edits', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const run = repository(
    async (parts, ...values) =>
      (
        await db.query(
          parts.reduce((q, p, i) => q + '$' + i + p),
          values,
        )
      ).rows,
  )
  const env = { SYNC_SECRET: 'x'.repeat(64), CONTENT_SECRET: 'y'.repeat(64) }
  async function request(method, query = {}, body, key = env.CONTENT_SECRET) {
    const res = {
      setHeader(k, v) {
        this[k] = v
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
    await handle(
      {
        method,
        query,
        headers: {
          ...(key ? { authorization: 'Bearer ' + key } : {}),
          'content-type': 'application/json',
        },
        body,
      },
      res,
      env,
      run,
    )
    return res
  }
  const chapter = {
    id: 'demo',
    book: 'test',
    series: 'Test',
    num: 1,
    title: 'Titel',
    genre: 'A2',
    sentences: [{ de: 'Ein Stern.', en: 'A star.' }],
  }
  const put = (revision, c = chapter, key) => request('PUT', {}, { revision, chapter: c }, key)
  assert.equal((await put(0, chapter, '')).code, 401)
  assert.equal((await put(0, chapter, env.SYNC_SECRET)).code, 403)
  assert.equal((await put(0, { ...chapter, sentences: [{ de: 'Hallo' }] })).code, 422)
  assert.equal((await put(0)).code, 201)
  assert.equal((await request('GET', {}, null, '')).value[0].id, 'demo')
  assert.deepEqual((await request('GET', { id: 'demo' }, null, '')).value.chapter, chapter)
  const plain = await request('GET', { id: 'demo', format: 'text' }, null, '')
  assert.match(plain.value, /Ein Stern\.\nA star\./)
  assert.equal((await request('GET', { id: 'demo', revision: '1' }, null, '')).code, 401)
  assert.equal((await put(0)).code, 409)
  assert.equal((await put(1, { ...chapter, title: 'Revision' })).code, 200)
  assert.equal((await put(1)).code, 409)
  assert.equal((await request('GET')).value[0].revision, 2)
  assert.equal(
    (await request('GET', { id: 'demo' }, null, env.SYNC_SECRET)).value.chapter.title,
    'Revision',
  )
  const remove = (revision, key) => request('DELETE', { id: 'demo', revision }, null, key)
  assert.equal((await remove('2', '')).code, 401)
  assert.equal((await remove('2', env.SYNC_SECRET)).code, 403)
  assert.equal((await remove('0')).code, 400)
  assert.equal((await remove('1')).code, 409)
  assert.equal((await remove('2')).value.revision, 3)
  assert.equal((await remove('3')).code, 409)
  assert.deepEqual((await request('GET')).value, [])
  assert.equal((await request('GET', { id: 'demo' })).code, 404)
  assert.deepEqual((await request('GET', { id: 'demo', revision: '1' })).value.chapter, chapter)
  assert.equal((await put(0)).code, 409)
  assert.equal((await put(3)).value.revision, 4)
})

test('OpenAPI is public and documents only the content API', async () => {
  const { default: openapi } = await import('../api/openapi.js')
  const res = {
    setHeader(k, v) {
      this[k] = v
    },
    status(code) {
      this.code = code
      return this
    },
    json(doc) {
      this.doc = doc
    },
  }
  openapi({}, res)
  assert.deepEqual(res.doc.paths['/api/chapters'].get.security, [])
  assert.equal(res.code, 200)
  assert.equal(res['Access-Control-Allow-Origin'], '*')
  assert.deepEqual(Object.keys(res.doc.paths), ['/api/chapters', '/api/covers', '/api/choices'])
  assert.deepEqual(res.doc.paths['/api/covers'].get.security, [])
  assert.deepEqual(res.doc.security, [{ bearer: [] }])
  assert.doesNotMatch(JSON.stringify(res.doc), /SECRET|DATABASE_URL|[a-f0-9]{64}/i)
})
