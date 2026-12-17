import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { handleSync, postgres } from '../server/sync.js'

test('Sync requires a key and rejects stale writes from a second device', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const store = postgres(
    async (parts, ...values) =>
      (
        await db.query(
          parts.reduce((sql, part, index) => sql + '$' + index + part),
          values,
        )
      ).rows,
  )
  const secret = 'a'.repeat(64)
  async function send(method, body, key = secret) {
    const headers = {
      origin: 'https://fullfs.github.io',
      authorization: 'Bearer ' + key,
      'content-type': 'application/json',
    }
    const res = {
      setHeader(k, v) {
        this[k] = v
      },
      status(code) {
        this.code = code
        return this
      },
      json(value) {
        this.value = value
      },
      end() {},
    }
    await handleSync({ method, headers, body }, res, secret, () => store)
    assert.equal(res['Access-Control-Allow-Origin'], headers.origin)
    assert.match(res['Cache-Control'], /no-store/)
    return res
  }
  assert.equal((await send('OPTIONS', null, '')).code, 204)
  assert.equal((await send('GET', null, 'wrong')).code, 401)
  assert.deepEqual((await send('GET')).value, { revision: 0, data: null })
  const data = { read: { pos: {}, seen: {}, done: {} }, words: {}, vprog: {}, drills: {} }
  assert.equal((await send('PUT', { revision: 0, data: {} })).code, 400)
  assert.equal((await send('PUT', { revision: 0, data })).value.revision, 1)
  assert.equal((await send('PUT', { revision: 0, data })).code, 409)
  const next = { ...data, words: { id: { de: 'die Brücke', ru: 'bridge' } } }
  assert.equal((await send('PUT', { revision: 1, data: next })).value.revision, 2)
  assert.equal((await send('PUT', { revision: 1, data })).code, 409)
  assert.deepEqual((await send('GET')).value, { revision: 2, data: next })
})
