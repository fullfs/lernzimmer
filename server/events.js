import { z } from 'zod'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { chapter } from './chapters.js'

// MCP Events (webhook delivery): https://developers.openai.com/plugins/build/mcp-events
// Subscriptions live in Postgres, so a stateless function can deliver them.
const id = chapter.shape.id
const text = z.object({ de: z.string(), en: z.string() })
const filter = z.strictObject({
  book: id.optional().describe('Only events in chapters of this book'),
})
const choicePayload = z.object({
  book: z.string().nullable(),
  chapter: z.string(),
  choice: z.string(),
  option: z.string(),
  chosen_at: z.string(),
  question: text.nullable(),
  answer: text.nullable(),
})
const ref = z.object({ chapter: z.string(), num: z.number().int(), title: z.string() })
const finishedPayload = z.object({
  book: z.string().nullable(),
  series: z.string(),
  chapter: z.string(),
  num: z.number().int(),
  title: z.string(),
  finished_at: z.string(),
  next: ref.nullable().describe('The next published chapter of the book, or null if none yet'),
})
export const catalog = [
  {
    name: 'choice.made',
    description:
      "The reader answered a choice in a chapter. Each choice is answered once. The next chapter of the book should follow the answer; publish only on the user's instructions.",
    delivery: ['webhook'],
    inputSchema: z.toJSONSchema(filter),
    payloadSchema: z.toJSONSchema(choicePayload),
  },
  {
    name: 'chapter.finished',
    description:
      "The reader read a chapter to its end. next tells whether the following chapter is already published; if not, the user may want a draft of it. Publish only on the user's instructions.",
    delivery: ['webhook'],
    inputSchema: z.toJSONSchema(filter),
    payloadSchema: z.toJSONSchema(finishedPayload),
  },
]
const names = catalog.map((e) => e.name)
const subscription = z.strictObject({
  name: z.enum(names),
  arguments: filter.default({}),
  delivery: z.strictObject({
    mode: z.literal('webhook'),
    url: z.string().max(2048),
    secret: z.string().regex(/^whsec_[A-Za-z0-9+/]+={0,2}$/),
  }),
  cursor: z.string().nullable().optional(),
  ttlMs: z.number().int().positive().nullable().optional(),
  maxAgeMs: z.number().int().positive().nullable().optional(),
})
const removal = z.object({
  name: z.string(),
  arguments: filter.default({}),
  delivery: z.object({ mode: z.literal('webhook'), url: z.string() }),
})

const DAY = 86400000
const canonical = (v) =>
  Array.isArray(v)
    ? `[${v.map(canonical).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .filter((k) => v[k] !== undefined)
          .map((k) => JSON.stringify(k) + ':' + canonical(v[k]))
          .join(',')}}`
      : JSON.stringify(v)
const subscriptionId = (name, args, url) =>
  'sub_' +
  createHash('sha256')
    .update(`${name}\n${canonical(args)}\n${url}`)
    .digest('base64url')
    .slice(0, 32)

export function eventRepository(sql) {
  let ready
  return async function run(action, p = {}) {
    ready ??= sql`CREATE TABLE IF NOT EXISTS lernzimmer_event_subscriptions (
     id text PRIMARY KEY, name text NOT NULL, arguments text NOT NULL, url text NOT NULL,
     secret text NOT NULL, expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
   )`
      .then(() => true)
      .catch((e) => {
        ready = undefined
        throw e
      })
    await ready
    if (action === 'save')
      return sql`INSERT INTO lernzimmer_event_subscriptions(id,name,arguments,url,secret,expires_at)
       VALUES (${p.id},${p.name},${p.arguments},${p.url},${p.secret},${p.expires_at})
       ON CONFLICT (id) DO UPDATE SET secret=excluded.secret, expires_at=excluded.expires_at`
    if (action === 'remove')
      return sql`DELETE FROM lernzimmer_event_subscriptions WHERE id=${p.id} RETURNING id`
    if (action === 'active') {
      await sql`DELETE FROM lernzimmer_event_subscriptions WHERE expires_at <= now()`
      return sql`SELECT id, arguments, url, secret FROM lernzimmer_event_subscriptions
       WHERE name=${p.name} ORDER BY created_at`
    }
  }
}

// Standard Webhooks: HMAC-SHA256 over "id.timestamp.body", keyed by the decoded secret.
export function sign(secret, msgId, timestamp, body) {
  const key = Buffer.from(secret.slice(6), 'base64')
  return 'v1,' + createHmac('sha256', key).update(`${msgId}.${timestamp}.${body}`).digest('base64')
}
function post(send, sub, msgId, body) {
  const timestamp = Math.floor(Date.now() / 1000)
  return send(sub.url, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(3000),
    headers: {
      'content-type': 'application/json',
      'webhook-id': msgId,
      'webhook-timestamp': String(timestamp),
      'webhook-signature': sign(sub.secret, msgId, timestamp, body),
      'x-mcp-subscription-id': sub.id,
    },
    body,
  })
}

const privateV4 = (a) => {
  const [x, y] = a.split('.').map(Number)
  return (
    x === 0 ||
    x === 10 ||
    x === 127 ||
    x >= 224 ||
    (x === 100 && y >= 64 && y < 128) ||
    (x === 169 && y === 254) ||
    (x === 172 && y >= 16 && y < 32) ||
    (x === 192 && y === 168) ||
    (x === 198 && (y === 18 || y === 19))
  )
}
const privateAddress = (a) => {
  if (isIP(a) === 4) return privateV4(a)
  const v = a.toLowerCase()
  if (v.startsWith('::ffff:')) return privateAddress(v.slice(7))
  return v === '::' || v === '::1' || /^f[cd]|^fe[89ab]|^ff/.test(v)
}
async function publicUrl(raw, resolve) {
  let u
  try {
    u = new URL(raw)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.hash) return false
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host)) return !privateAddress(host)
  if (host === 'localhost' || host.endsWith('.localhost') || !host.includes('.')) return false
  try {
    const addresses = await resolve(host)
    return addresses.length > 0 && !addresses.some((a) => privateAddress(a.address))
  } catch {
    return false
  }
}

class RpcError extends Error {
  constructor(code, message, data) {
    super(message)
    Object.assign(this, { code, data })
  }
}
const callbackError = (reason) => new RpcError(-32015, 'Callback endpoint error', { reason })

async function verify(sub, send) {
  const challenge = randomBytes(24).toString('base64url')
  let response
  try {
    response = await post(
      send,
      sub,
      'msg_verify_' + randomBytes(12).toString('base64url'),
      JSON.stringify({ type: 'verification', challenge }),
    )
  } catch (e) {
    throw callbackError(e?.name === 'TimeoutError' ? 'timeout' : 'connection_refused')
  }
  if (response.status >= 500) throw callbackError('http_5xx')
  if (response.status < 200 || response.status >= 300) throw callbackError('http_4xx')
  const echoed = String((await response.json().catch(() => null))?.challenge ?? '')
  const a = Buffer.from(echoed),
    b = Buffer.from(challenge)
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw callbackError('challenge_failed')
}

// JSON-RPC methods events/list, events/subscribe and events/unsubscribe.
export async function handleEvents(
  method,
  params,
  { events, authorized, send = fetch, resolve = lookup },
) {
  if (method === 'events/list') return { events: catalog }
  if (!(await authorized())) throw new RpcError(-32024, 'Connect Lernzimmer to subscribe to events.')
  if (method === 'events/subscribe') {
    const parsed = subscription.safeParse(params ?? {})
    if (!parsed.success)
      throw new RpcError(-32602, 'Invalid params', { issues: parsed.error.issues.slice(0, 5) })
    const s = parsed.data
    const key = Buffer.from(s.delivery.secret.slice(6), 'base64')
    if (key.length < 24 || key.length > 64) throw new RpcError(-32602, 'Invalid secret')
    if (!(await publicUrl(s.delivery.url, (h) => resolve(h, { all: true }))))
      throw new RpcError(-32602, 'Callback URL must be public https')
    const sub = {
      id: subscriptionId(s.name, s.arguments, s.delivery.url),
      url: s.delivery.url,
      secret: s.delivery.secret,
    }
    await verify(sub, send)
    // Without an explicit ttl a subscription lasts a day; at most a week.
    const ttl = Math.min(s.ttlMs ?? DAY, 7 * DAY)
    const refreshBefore = new Date(Date.now() + ttl).toISOString()
    await events('save', {
      ...sub,
      name: s.name,
      arguments: canonical(s.arguments),
      expires_at: refreshBefore,
    })
    return { id: sub.id, refreshBefore, cursor: null, truncated: false }
  }
  if (method === 'events/unsubscribe') {
    const parsed = removal.safeParse(params ?? {})
    if (!parsed.success) throw new RpcError(-32602, 'Invalid params')
    const { name, arguments: args, delivery } = parsed.data
    await events('remove', { id: subscriptionId(name, args, delivery.url) })
    return {}
  }
  throw new RpcError(-32601, 'Method not found')
}

export async function rpcEvents(body, context) {
  try {
    return { jsonrpc: '2.0', id: body.id, result: await handleEvents(body.method, body.params, context) }
  } catch (e) {
    const error =
      e instanceof RpcError
        ? { code: e.code, message: e.message, ...(e.data ? { data: e.data } : {}) }
        : { code: -32603, message: 'Events unavailable' }
    return { jsonrpc: '2.0', id: body.id, error }
  }
}

// Deliver one event to every matching subscription; failures never reach the reader.
export async function emit(name, data, key, events, send = fetch) {
  const subs = await events('active', { name })
  const eventId = 'evt_' + createHash('sha256').update(`${name}/${key}`).digest('base64url').slice(0, 32)
  const body = JSON.stringify({ eventId, name, timestamp: new Date().toISOString(), data, cursor: null })
  await Promise.all(
    subs
      .filter((s) => {
        const { book } = JSON.parse(s.arguments)
        return !book || book === data.book
      })
      .map(async (s) => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const r = await post(send, s, eventId, body)
            if (r.status === 410) return events('remove', { id: s.id })
            if (r.ok || (![408, 425, 429].includes(r.status) && r.status < 500)) return
          } catch {}
          await new Promise((ok) => setTimeout(ok, 300 * 2 ** attempt))
        }
      }),
  )
}
export const emitChoice = (data, events, send) =>
  emit('choice.made', data, `${data.chapter}/${data.choice}/${data.chosen_at}`, events, send)

// Chapters newly read to the end, with the next published chapter of their book.
export async function emitFinished(ids, chapters, events, send) {
  const list = await chapters('list')
  const finished_at = new Date().toISOString()
  for (const id of ids) {
    const c = list.find((c) => c.id === id)
    if (!c) continue
    const n = list.filter((o) => o.series === c.series && o.num > c.num).sort((a, b) => a.num - b.num)[0]
    const data = {
      book: c.book ?? null,
      series: c.series,
      chapter: c.id,
      num: c.num,
      title: c.title,
      finished_at,
      next: n ? { chapter: n.id, num: n.num, title: n.title } : null,
    }
    await emit('chapter.finished', data, `${id}/${finished_at}`, events, send)
  }
}
