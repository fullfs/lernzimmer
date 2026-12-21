import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { handleMcp } from '../server/mcp.js'
import { repository } from '../server/chapters.js'
import { choiceRepository, handleChoices } from '../server/choices.js'
import { eventRepository, emitChoice, emitFinished, handleEvents } from '../server/events.js'
import { handleSync, postgres } from '../server/sync.js'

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

test('MCP Events: subscribe with a verified webhook and receive signed reader choices', async (t) => {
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
    choices = choiceRepository(sql),
    events = eventRepository(sql)
  const secret = 'whsec_' + randomBytes(32).toString('base64')
  const received = []
  let echo = true
  // A fake ChatGPT receiver that checks Standard Webhooks signatures.
  const send = async (url, init) => {
    const key = Buffer.from(secret.slice(6), 'base64')
    const h = init.headers
    const expected =
      'v1,' +
      createHmac('sha256', key)
        .update(`${h['webhook-id']}.${h['webhook-timestamp']}.${init.body}`)
        .digest('base64')
    assert.equal(h['webhook-signature'], expected)
    assert.ok(h['x-mcp-subscription-id'].startsWith('sub_'))
    const body = JSON.parse(init.body)
    received.push({ url, body, id: h['webhook-id'] })
    const reply = body.type === 'verification' ? { challenge: echo ? body.challenge : 'nope' } : {}
    return new Response(JSON.stringify(reply), { status: 200 })
  }
  const resolve = async (host) => [
    { address: host.startsWith('internal') ? '10.0.0.1' : '93.184.216.34' },
  ]
  let signedIn = false
  async function rpc(method, params) {
    const res = response()
    await handleMcp(
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: { jsonrpc: '2.0', id: 1, method, params },
      },
      res,
      chapters,
      async () => signedIn,
      async () => null,
      choices,
      events,
      { send, resolve },
    )
    assert.equal(res.code, 200)
    return JSON.parse(res.body)
  }

  const init = await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
  })
  assert.deepEqual(init.result.capabilities.events, {})
  const { events: catalog } = (await rpc('events/list', {})).result
  assert.deepEqual(
    catalog.map((e) => e.name),
    ['choice.made', 'chapter.finished'],
  )
  assert.deepEqual(catalog[0].delivery, ['webhook'])
  assert.equal(catalog[0].inputSchema.type, 'object')

  const url = 'https://receiver.example.com/hook'
  const subscribe = (args = {}, u = url, extra = {}) =>
    rpc('events/subscribe', {
      name: 'choice.made',
      arguments: args,
      delivery: { mode: 'webhook', url: u, secret },
      ...extra,
    })
  assert.equal((await subscribe()).error.code, -32024)
  signedIn = true
  assert.equal((await subscribe({}, 'http://receiver.example.com/hook')).error.code, -32602)
  assert.equal((await subscribe({}, 'https://internal.example.com/hook')).error.code, -32602)
  assert.equal((await subscribe({}, 'https://127.0.0.1/hook')).error.code, -32602)
  assert.equal((await subscribe({ chapter: 'x' })).error.code, -32602)
  echo = false
  const failed = await subscribe()
  assert.equal(failed.error.code, -32015)
  assert.equal(failed.error.data.reason, 'challenge_failed')
  echo = true

  const sub = (await subscribe()).result
  assert.match(sub.id, /^sub_/)
  assert.equal(sub.cursor, null)
  assert.equal(sub.truncated, false)
  assert.ok(Date.parse(sub.refreshBefore) > Date.now())
  assert.equal((await subscribe()).result.id, sub.id, 'subscribe is idempotent')
  const other = (await subscribe({ book: 'other' })).result
  assert.notEqual(other.id, sub.id)
  assert.equal(received.at(-1).body.type, 'verification')

  const story = {
    id: 'one',
    book: 'bk',
    series: 'S',
    num: 1,
    title: 'T',
    genre: 'A2',
    sentences: [
      {
        de: 'Sie steht vor der Tür.',
        en: 'She stands at the door.',
        choice: {
          id: 'door',
          de: 'Was macht sie?',
          en: 'What does she do?',
          options: [
            { id: 'open', de: 'Sie öffnet.', en: 'She opens.' },
            { id: 'wait', de: 'Sie wartet.', en: 'She waits.' },
          ],
        },
      },
    ],
  }
  await chapters('write', { id: 'one', revision: 0, chapter: story })
  received.length = 0
  const env = { CONTENT_SECRET: 'c'.repeat(40), SYNC_SECRET: 's'.repeat(40) }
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
  await handleChoices(
    {
      method: 'POST',
      query: {},
      body: { chapter: 'one', choice: 'door', option: 'open' },
      headers: { authorization: 'Bearer ' + env.SYNC_SECRET, 'content-type': 'application/json' },
    },
    res,
    env,
    choices,
    chapters,
    (data) => emitChoice(data, events, send),
  )
  assert.equal(res.code, 201)
  assert.equal(received.length, 1, 'the other-book subscription is filtered out')
  const event = received[0].body
  assert.equal(event.name, 'choice.made')
  assert.equal(received[0].id, event.eventId)
  assert.equal(event.cursor, null)
  assert.deepEqual(
    { ...event.data, chosen_at: undefined },
    {
      book: 'bk',
      chapter: 'one',
      choice: 'door',
      option: 'open',
      chosen_at: undefined,
      question: { de: 'Was macht sie?', en: 'What does she do?' },
      answer: { de: 'Sie öffnet.', en: 'She opens.' },
    },
  )
  assert.ok(Date.parse(event.data.chosen_at))

  const stop = await rpc('events/unsubscribe', {
    name: 'choice.made',
    arguments: {},
    delivery: { mode: 'webhook', url },
  })
  assert.deepEqual(stop.result, {})
  received.length = 0
  await emitChoice({ ...event.data }, events, send)
  assert.equal(received.length, 0)
})

test('MCP Events: chapter.finished when sync records a chapter read to its end', async (t) => {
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
    events = eventRepository(sql),
    store = postgres(sql)
  const secret = 'whsec_' + randomBytes(32).toString('base64')
  const received = []
  const send = async (url, init) => {
    const body = JSON.parse(init.body)
    received.push(body)
    return new Response(JSON.stringify(body.type ? { challenge: body.challenge } : {}))
  }
  const resolve = async () => [{ address: '93.184.216.34' }]
  const sub = await handleEvents(
    'events/subscribe',
    {
      name: 'chapter.finished',
      arguments: { book: 'bk' },
      delivery: { mode: 'webhook', url: 'https://receiver.example.com/hook', secret },
    },
    { events, authorized: async () => true, send, resolve },
  )
  assert.match(sub.id, /^sub_/)
  const base = { book: 'bk', series: 'S', genre: 'A2', sentences: [{ de: 'Ja.', en: 'Yes.' }] }
  for (const [id, num, title] of [
    ['one', 1, 'Eins'],
    ['two', 2, 'Zwei'],
  ])
    await chapters('write', { id, revision: 0, chapter: { ...base, id, num, title } })

  const key = 's'.repeat(40)
  let revision = 0
  async function put(seen) {
    const res = response()
    const data = { read: { pos: {}, seen, done: {} }, words: {}, vprog: {}, drills: {} }
    await handleSync(
      {
        method: 'PUT',
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: { revision, data },
      },
      res,
      key,
      () => store,
      (ids) => emitFinished(ids, chapters, events, send),
    )
    assert.equal(res.code, 200)
    revision = res.body.revision
  }
  received.length = 0
  await put({ one: 2 })
  assert.equal(received.length, 0, 'the first write announces nothing')
  await put({ one: 2, two: 1 })
  assert.equal(received.length, 0)
  await put({ one: 2, two: 2 })
  assert.equal(received.length, 1)
  assert.equal(received[0].name, 'chapter.finished')
  assert.equal(received[0].data.chapter, 'two')
  assert.equal(received[0].data.next, null)
  await put({ one: 1, two: 2 })
  await put({ one: 2, two: 2 })
  assert.equal(received.length, 2)
  assert.deepEqual(received[1].data.next, { chapter: 'two', num: 2, title: 'Zwei' })
  assert.equal(received[1].data.title, 'Eins')
})
