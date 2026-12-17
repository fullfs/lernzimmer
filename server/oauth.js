import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
export const issuer = 'https://lernzimmer-xi.vercel.app'
export const resource = issuer + '/api/mcp'
export const scope = 'chapters.write'
export const metadata = issuer + '/.well-known/oauth-protected-resource/api/mcp'
export const challenge = `Bearer resource_metadata="${metadata}", scope="${scope}"`
const random = () => randomBytes(32).toString('base64url')
const hash = (value) => createHash('sha256').update(value).digest('base64url')
const equal = (a, b) => timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)))
const callbacks = [
  'https://chatgpt.com/connector_platform_oauth_redirect',
  'https://claude.ai/api/mcp/auth_callback',
]
function allowed(uri) {
  return (
    typeof uri === 'string' &&
    (callbacks.includes(uri) ||
      /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,160}$/.test(uri))
  )
}
export function grants(sql) {
  let ready
  async function init() {
    ready ??= sql`CREATE TABLE IF NOT EXISTS lernzimmer_oauth (
    digest text PRIMARY KEY, kind text NOT NULL, client text NOT NULL,
    redirect_uri text, challenge text, expires timestamptz NOT NULL
  )`
      .then(() => true)
      .catch((e) => {
        ready = undefined
        throw e
      })
    await ready
  }
  return {
    async code(p) {
      await init()
      const code = random()
      await sql`DELETE FROM lernzimmer_oauth WHERE expires <= now()`
      await sql`INSERT INTO lernzimmer_oauth VALUES (${hash(code)},'code',${p.client_id},${p.redirect_uri},${p.code_challenge},now()+interval '3 minutes')`
      return code
    },
    async exchange(p) {
      await init()
      const refresh = p.grant_type === 'refresh_token'
      const digest = hash(refresh ? p.refresh_token : p.code)
      const access = random(),
        renew = random()
      const [ok] = await sql`WITH consumed AS (
     DELETE FROM lernzimmer_oauth WHERE digest=${digest} AND expires>now() AND client=${p.client_id}
     AND kind=${refresh ? 'refresh' : 'code'} AND (kind='refresh' OR
     (redirect_uri=${p.redirect_uri ?? null} AND challenge=${hash(p.code_verifier ?? '')}))
     RETURNING client
   )
   INSERT INTO lernzimmer_oauth(digest,kind,client,expires)
   SELECT ${hash(access)},'access',client,now()+interval '1 hour' FROM consumed
   UNION ALL SELECT ${hash(renew)},'refresh',client,now()+interval '30 days' FROM consumed RETURNING kind`
      if (ok)
        return {
          token_type: 'Bearer',
          scope,
          access_token: access,
          expires_in: 3600,
          refresh_token: renew,
        }
    },
    async valid(token) {
      if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) return false
      await init()
      return (
        (
          await sql`SELECT 1 FROM lernzimmer_oauth WHERE digest=${hash(token)} AND kind='access' AND expires>now()`
        ).length === 1
      )
    },
  }
}
let db
export function tokens() {
  return (db ??= grants(neon(process.env.DATABASE_URL)))
}
const clientId = (uri) => 'lz_' + hash(uri)
function validClient(p) {
  return (
    allowed(p.redirect_uri) &&
    (p.client_id === clientId(p.redirect_uri) ||
      (p.client_id === 'https://chatgpt.com/oauth/client.json' && p.redirect_uri === callbacks[0]))
  )
}
const escape = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
function form(p, nonce) {
  const client = new URL(p.redirect_uri).hostname
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Lernzimmer</title>
 <style>body{color-scheme:light dark;font:17px/1.5 system-ui;background:#16181d;color:#d1d4d8;max-width:26rem;margin:10vh auto;padding:1.4rem}form{background:#22252b;border:1px solid #353a43;border-radius:12px;padding:1.4rem}input,button{box-sizing:border-box;width:100%;padding:12px;border:1px solid #596272;border-radius:8px;margin:6px 0;font:inherit}button{background:#80baff;color:#101c2c;font-weight:600}button:last-child{background:transparent;color:inherit}</style>
 <form method="post" action="/api/oauth?op=authorize"><strong>Lernzimmer</strong><h2>Connect ${client}?</h2>
 <p>This client will be able to publish and edit all chapters. Your reading progress stays private.</p>
 <p>Only approve if you started this connection. Use your publishing key, not your sync key.</p>
 <input type="hidden" name="request" value="${escape(JSON.stringify(p))}"><input type="hidden" name="nonce" value="${nonce}">
 <label>Content key<input type="password" name="key" autocomplete="off" required></label>
 <button name="choice" value="allow">Allow publishing</button><button name="choice" value="deny" formnovalidate>Cancel</button></form></html>`
}
export async function oauth(req, res, secret, store) {
  const { op, ...query } = req.query
  const fail = (error = 'invalid_request', status = 400) => res.status(status).json({ error })
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'same-origin')
  if (op === 'resource' || op === 'issuer') {
    res.setHeader('Access-Control-Allow-Origin', '*')
    return res.status(200).json(
      op === 'resource'
        ? {
            resource,
            authorization_servers: [issuer],
            scopes_supported: [scope],
            bearer_methods_supported: ['header'],
          }
        : {
            issuer,
            authorization_endpoint: issuer + '/api/oauth?op=authorize',
            registration_endpoint: issuer + '/api/oauth?op=register',
            token_endpoint: issuer + '/api/oauth?op=token',
            response_types_supported: ['code'],
            grant_types_supported: ['authorization_code', 'refresh_token'],
            token_endpoint_auth_methods_supported: ['none'],
            code_challenge_methods_supported: ['S256'],
            scopes_supported: [scope],
            authorization_response_iss_parameter_supported: true,
          },
    )
  }
  try {
    const post = req.method === 'POST'
    const body = post ? req.body : null
    const data = typeof body === 'string' ? Object.fromEntries(new URLSearchParams(body)) : body
    if (op === 'register' && post) {
      const uri = data?.redirect_uris?.[0]
      if (!Array.isArray(data?.redirect_uris) || data.redirect_uris.length !== 1 || !allowed(uri))
        return fail('invalid_redirect_uri')
      return res
        .status(201)
        .json({
          client_id: clientId(uri),
          redirect_uris: [uri],
          token_endpoint_auth_method: 'none',
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          scope,
        })
    }
    if (op === 'authorize' && (post || req.method === 'GET')) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      )
      let p = query
      if (post) {
        const cookie = req.headers.cookie
          ?.split(/;\s*/)
          .find((x) => x.startsWith('__Host-lz-auth='))
          ?.split('=')[1]
        if (
          req.headers.origin !== issuer ||
          !cookie ||
          typeof data?.nonce !== 'string' ||
          typeof data.request !== 'string' ||
          !equal(cookie, hash(data.nonce + data.request))
        )
          return fail()
        p = JSON.parse(data.request)
      }
      if (
        !Object.values(p).every((v) => typeof v === 'string') ||
        !validClient(p) ||
        p.response_type !== 'code' ||
        p.code_challenge_method !== 'S256' ||
        !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge ?? '') ||
        p.resource !== resource ||
        !p.state ||
        p.state.length > 2048
      )
        return fail()
      if (p.scope && p.scope.split(' ').some((s) => ![scope, 'offline_access'].includes(s)))
        return fail('invalid_scope')
      if (!post) {
        const nonce = random()
        res.setHeader(
          'Set-Cookie',
          '__Host-lz-auth=' +
            hash(nonce + JSON.stringify(p)) +
            '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600',
        )
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        return res.status(200).end(form(p, nonce))
      }
      const redirect = new URL(p.redirect_uri)
      redirect.searchParams.set('iss', issuer)
      redirect.searchParams.set('state', p.state)
      if (data.choice === 'deny') redirect.searchParams.set('error', 'access_denied')
      else {
        if (
          data.choice !== 'allow' ||
          !secret ||
          secret.length < 32 ||
          typeof data.key !== 'string' ||
          !equal(data.key.trim(), secret)
        )
          return fail('access_denied', 403)
        redirect.searchParams.set('code', await store().code(p))
      }
      res.setHeader('Set-Cookie', '__Host-lz-auth=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0')
      res.setHeader('Location', redirect.href)
      return res.status(303).end()
    }
    if (op === 'token' && post) {
      if (
        !data ||
        !Object.values(data).every((v) => typeof v === 'string') ||
        !data.client_id ||
        (data.resource && data.resource !== resource)
      )
        return fail()
      if (data.grant_type === 'authorization_code') {
        if (
          !validClient(data) ||
          !data.code ||
          !/^[A-Za-z0-9._~-]{43,128}$/.test(data.code_verifier ?? '')
        )
          return fail('invalid_grant')
      } else if (data.grant_type !== 'refresh_token' || !data.refresh_token)
        return fail('unsupported_grant_type')
      const result = await store().exchange(data)
      return result ? res.status(200).json(result) : fail('invalid_grant')
    }
    return fail()
  } catch (e) {
    return e instanceof SyntaxError ? fail() : fail('server_error', 503)
  }
}
