import { ref, watch } from 'vue'
import { useApp } from './store'

type App = ReturnType<typeof useApp>
type Progress = Pick<App['data'], 'read' | 'words' | 'vprog' | 'drills'>
const endpoint = 'https://lernzimmer-xi.vercel.app/api/sync'
const keyName = 'lz.sync.key'
const baseName = 'lz.sync.base'
export const connected = ref(false)
export const status = ref('')
export const resumeRevision = ref(0)
export const busy = ref(false)
let key = ''
export const syncKey = () => key
let timer = 0
let baseline: Progress | undefined
let app: App

function snapshot(): Progress {
  const { read, words, vprog, drills } = app.data
  return JSON.parse(JSON.stringify({ read, words, vprog, drills }))
}
// PostgreSQL jsonb can reorder keys. Compare values, not insertion order.
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.entries(a).every(([k, v]) => Object.hasOwn(b, k) && same(v, Reflect.get(b, k)))
  )
}
// Each card, word, position and exercise is independent. Concurrent edits
// to the same entry favor the server. Missing entries also represent deletions.
function merge(base: unknown, local: unknown, remote: unknown, path = ''): unknown {
  if (same(base, local) || same(local, remote)) return remote
  if (same(base, remote)) return local
  if (
    !['', '/read', '/read/pos', '/read/seen', '/read/done', '/words', '/vprog', '/drills'].includes(
      path,
    ) &&
    !/^\/(drills|read\/done)\/[^/]+$/.test(path)
  )
    return remote
  const entries = (obj: unknown) => new Map(Object.entries(obj ?? {}))
  const b = entries(base),
    l = entries(local),
    r = entries(remote)
  const result = new Map()
  for (const k of new Set([...l.keys(), ...r.keys()])) {
    const value = merge(b.get(k), l.get(k), r.get(k), path + '/' + k)
    if (value !== undefined) result.set(k, value)
  }
  return Object.fromEntries(result)
}
function schedule() {
  // Continuous scrolling must not postpone uploading indefinitely.
  if (!key || timer) return
  timer = window.setTimeout(() => {
    timer = 0
    void sync()
  }, 1500)
}
export async function sync(secret = key) {
  if (busy.value || !secret) return
  clearTimeout(timer)
  timer = 0
  // npm run dev: any key "connects", nothing leaves the device.
  if (import.meta.env.DEV) {
    localStorage.setItem(keyName, secret)
    key = secret
    connected.value = true
    status.value = 'Synced (dev mode: nothing was sent)'
    return true
  }
  busy.value = true
  status.value = 'Syncing…'
  const headers = { Authorization: 'Bearer ' + secret }
  try {
    for (let i = 0; i < 3; i++) {
      const res = await fetch(endpoint, { headers, signal: AbortSignal.timeout(15000) })
      if (res.status === 401) {
        status.value = 'Invalid sync key'
        return
      }
      if (!res.ok) throw Error()
      const { revision, data } = await res.json()
      const local = snapshot()
      const next: Progress = data
        ? (merge(baseline ?? { read: { last: null } }, local, data) as Progress)
        : local
      if (!same(next, data)) {
        const write = await fetch(endpoint, {
          method: 'PUT',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ revision, data: next }),
          signal: AbortSignal.timeout(15000),
        })
        if (write.status === 409) continue
        if (!write.ok) throw Error()
      }
      localStorage.setItem(keyName, secret)
      key = secret
      connected.value = true
      localStorage.setItem(baseName, JSON.stringify(next))
      baseline = structuredClone(next)
      const current = snapshot()
      // Preserve changes made while the upload was in flight.
      const applied = merge(local, next, current) as Progress
      if (!same(current, applied)) {
        Object.assign(app.data, applied)
      }
      if (!same(applied, next)) schedule()
      status.value = 'Synced'
      return true
    }
    throw Error()
  } catch {
    status.value = 'Sync failed. Your local progress is still available.'
  } finally {
    busy.value = false
  }
}
// A link that connects another device: scanned with its camera or the app's scanner.
// The key is in the fragment, which browsers never send to a server.
export const syncLink = () => 'https://lernzimmer-xi.vercel.app/#sync=' + encodeURIComponent(key)
export function keyFromLink(text: string) {
  const match = /#sync=([^&\s]+)/.exec(text.trim())
  try {
    return match ? decodeURIComponent(match[1]) : ''
  } catch {
    return ''
  }
}
// A key opened from a link waits until sync starts; the address keeps no trace of it.
let linked = ''
export function takeSyncLink() {
  linked = keyFromLink(location.hash)
  if (linked) history.replaceState(history.state, '', location.pathname + location.search)
}
export function disconnect() {
  clearTimeout(timer)
  timer = 0
  localStorage.removeItem(keyName)
  localStorage.removeItem(baseName)
  key = ''
  baseline = undefined
  connected.value = false
  status.value = ''
}
export function startSync(a: App) {
  app = a
  try {
    key = localStorage.getItem(keyName) ?? ''
    baseline = JSON.parse(localStorage.getItem(baseName) ?? 'null') ?? undefined
  } catch {
    return
  }
  connected.value = !!key
  if (linked && linked !== key && confirm('Connect this device to sync with the scanned code?'))
    void sync(linked)
  linked = ''
  watch(
    () => [app.data.read, app.data.words, app.data.vprog, app.data.drills],
    () => {
      if (key && !same(snapshot(), baseline)) schedule()
    },
    { deep: true },
  )
  const refresh = () => {
    if (!document.hidden) void sync()
  }
  const resume = async () => {
    if (!document.hidden && (await sync())) resumeRevision.value++
  }
  window.addEventListener('online', refresh)
  document.addEventListener('visibilitychange', resume)
  window.setInterval(refresh, 60000)
  void resume()
}
