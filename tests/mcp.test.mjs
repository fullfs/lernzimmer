import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { oauth, grants, issuer, resource } from '../server/oauth.js'
import { handleMcp } from '../server/mcp.js'
import { repository } from '../server/chapters.js'
import { coverRepository } from '../server/covers.js'
import { choiceRepository } from '../server/choices.js'
function response() {
  return {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v
    },
    status(n) {
      this.code = n
      return this
    },
    end(v) {
      this.body = v
    },
    json(v) {
      this.body = v
    },
  }
}
test('MCP discovery, anonymous reading, PKCE consent, publication and token rotation', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const sql = async (parts, ...values) =>
    (
      await db.query(
        parts.reduce((q, p, i) => q + '$' + i + p),
        values,
      )
    ).rows
  const run = repository(sql),
    covers = coverRepository(sql),
    choices = choiceRepository(sql),
    store = grants(sql)
  const key = 'x'.repeat(64)
  const auth = async (op, query = {}, body, cookie) => {
    const res = response()
    await oauth(
      {
        method: body ? 'POST' : 'GET',
        headers: { origin: issuer, cookie },
        query: { op, ...query },
        body,
      },
      res,
      key,
      () => store,
    )
    return res
  }
  async function rpc(method, params, token = '') {
    const res = response()
    await handleMcp(
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: { jsonrpc: '2.0', id: 1, method, params },
      },
      res,
      run,
      () => store.valid(token),
      covers,
      choices,
    )
    assert.equal(res.code, 200)
    const data = JSON.parse(res.body)
    assert.ok(data.result, JSON.stringify(data.error))
    return data.result
  }
  const list = await rpc('tools/list', {})
  assert.equal(list.tools.length, 9)
  for (const name of ['set_cover', 'remove_cover', 'set_choice_status']) {
    const t = list.tools.find((t) => t.name === name)
    assert.equal(t.securitySchemes[0].type, 'oauth2')
    assert.equal(t.inputSchema.type, 'object')
  }
  assert.equal(list.tools.find((t) => t.name === 'list_choices').securitySchemes[0].type, 'oauth2')
  assert.deepEqual(list.tools.find((t) => t.name === 'set_choice_status').inputSchema.required, [
    'chapter',
    'choice',
    'de',
    'en',
  ])
  assert.equal(list.tools.find((t) => t.name === 'publish_chapter').securitySchemes[0].type, 'oauth2')
  const chapter = {
    id: 'demo',
    book: 'test',
    series: 'Test',
    num: 1,
    title: 'Titel',
    genre: 'A2',
    sentences: [{ de: 'Ein Stern.', en: 'A star.' }],
    glossary: [{ de: 'Stern', en: 'star' }],
  }
  const write = { name: 'publish_chapter', arguments: { revision: 0, chapter } }
  const denied = await rpc('tools/call', write)
  assert.ok(denied.isError && denied._meta['mcp/www_authenticate'])
  assert.deepEqual(JSON.parse((await rpc('tools/call', { name: 'list_chapters' })).content[0].text), [])
  const redirect_uri = 'https://chatgpt.com/connector_platform_oauth_redirect'
  assert.equal((await auth('register', {}, { redirect_uris: ['https://example.org'] })).code, 400)
  const { client_id } = (await auth('register', {}, { redirect_uris: [redirect_uri] })).body
  const code_verifier = 'a'.repeat(64)
  const code_challenge = createHash('sha256').update(code_verifier).digest('base64url')
  const params = {
    client_id,
    redirect_uri,
    resource,
    code_challenge,
    code_challenge_method: 'S256',
    response_type: 'code',
    state: 'test',
    scope: 'chapters.write',
  }
  assert.equal((await auth('authorize', { ...params, resource: 'https://example.org' })).code, 400)
  const page = await auth('authorize', params)
  const cookie = page.headers['Set-Cookie'].split(';')[0]
  const form = {
    request: JSON.stringify(params),
    nonce: page.body.match(/name="nonce" value="([^"]+)"/)[1],
    key,
    choice: 'allow',
  }
  assert.equal((await auth('authorize', {}, form)).code, 400)
  assert.equal((await auth('authorize', {}, { ...form, key: 'invalid' }, cookie)).code, 403)
  const location = new URL((await auth('authorize', {}, form, cookie)).headers.Location)
  assert.equal(location.searchParams.get('iss'), issuer)
  const exchange = {
    grant_type: 'authorization_code',
    code: location.searchParams.get('code'),
    client_id,
    redirect_uri,
    resource,
    code_verifier,
  }
  assert.equal((await auth('token', {}, { ...exchange, code_verifier: 'b'.repeat(64) })).code, 400)
  const token = (await auth('token', {}, exchange)).body
  assert.ok(token.access_token)
  assert.equal((await auth('token', {}, exchange)).code, 400)
  assert.equal((await rpc('tools/call', write, token.access_token)).isError, false)
  assert.ok((await rpc('tools/call', write, token.access_token)).isError)
  const read = JSON.parse(
    (await rpc('tools/call', { name: 'get_chapter', arguments: { id: 'demo' } })).content[0].text,
  )
  assert.equal(read.chapter.sentences[0].en, 'A star.')
  await covers('write', { key: 'book:test', image: 'data:image/png;base64,AAAA' })
  const shown = JSON.parse((await rpc('tools/call', { name: 'list_covers' })).content[0].text)
  assert.deepEqual(
    shown.chapters.map((c) => [c.id, c.cover]),
    [['demo', 'book']],
  )
  await choices('choose', { chapter: 'demo', choice: 'way', option: 'left' })
  assert.ok((await rpc('tools/call', { name: 'list_choices' })).isError)
  const made = JSON.parse(
    (await rpc('tools/call', { name: 'list_choices' }, token.access_token)).content[0].text,
  )
  assert.deepEqual(
    made.map((c) => [c.book, c.chapter, c.choice, c.option]),
    [['test', 'demo', 'way', 'left']],
  )
  const cover = {
    name: 'set_cover',
    arguments: { chapter: 'demo', image: 'data:image/png;base64,BBBB' },
  }
  assert.ok((await rpc('tools/call', cover)).isError)
  assert.equal((await rpc('tools/call', cover, token.access_token)).isError, false)
  const both = { name: 'set_cover', arguments: { ...cover.arguments, book: 'test' } }
  assert.ok((await rpc('tools/call', both, token.access_token)).isError)
  const own = JSON.parse((await rpc('tools/call', { name: 'list_covers' })).content[0].text)
  assert.equal(own.chapters[0].cover, 'chapter')
  const uncover = { name: 'remove_cover', arguments: { chapter: 'demo' } }
  assert.equal((await rpc('tools/call', uncover, token.access_token)).isError, false)
  assert.ok((await rpc('tools/call', uncover, token.access_token)).isError)
  const back = JSON.parse((await rpc('tools/call', { name: 'list_covers' })).content[0].text)
  assert.equal(back.chapters[0].cover, 'book')
  const refresh = {
    grant_type: 'refresh_token',
    client_id,
    refresh_token: token.refresh_token,
    resource,
  }
  const renewed = (await auth('token', {}, refresh)).body
  assert.ok(renewed.access_token)
  assert.equal((await auth('token', {}, refresh)).code, 400)
  const update = {
    name: 'publish_chapter',
    arguments: { revision: 1, chapter: { ...read.chapter, title: 'Updated' } },
  }
  assert.equal((await rpc('tools/call', update, renewed.access_token)).isError, false)
  assert.deepEqual(
    (await run('read', { id: 'demo', revision: null })).chapter.glossary,
    chapter.glossary,
  )

  const remove = { name: 'delete_chapter', arguments: { id: 'demo', revision: 2 } }
  assert.ok((await rpc('tools/call', remove)).isError)
  assert.equal((await rpc('tools/call', remove, renewed.access_token)).isError, false)
  assert.deepEqual(await run('list'), [])
  assert.ok((await rpc('tools/call', remove, renewed.access_token)).isError)
})
