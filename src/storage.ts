import { ref } from 'vue'
export const durable = ref(true)
const prefix = 'lz.arven.'
let db: IDBDatabase | undefined
function local(key: string) {
  try {
    return localStorage.getItem(prefix + key)
  } catch {
    return null
  }
}
function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('lernzimmer-arven', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('progress')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Database blocked'))
  })
}
// Keep the previous format readable and journal changes synchronously before pagehide.
export function persist(key: string, value: unknown) {
  const json = JSON.stringify(value)
  let mirrored = false
  try {
    localStorage.setItem(prefix + key, json)
    mirrored = true
    localStorage.setItem(prefix + 'pending.' + key, '1')
  } catch {}
  if (!db) {
    if (!mirrored) durable.value = false
    return
  }
  try {
    const tx = db.transaction('progress', 'readwrite')
    tx.objectStore('progress').put(json, key)
    tx.oncomplete = () => {
      if (local(key) === json) localStorage.removeItem(prefix + 'pending.' + key)
    }
    tx.onabort = () => {
      if (!mirrored) durable.value = false
    }
  } catch {
    if (!mirrored) durable.value = false
  }
}
export async function load<T extends object>(defaults: T) {
  try {
    db = await connect()
  } catch {
    db = undefined
  }
  const result = { ...defaults }
  await Promise.all(
    Object.keys(defaults).map(async (key) => {
      let stored: string | undefined
      if (db)
        stored = await new Promise<string | undefined>((resolve) => {
          const req = db!.transaction('progress').objectStore('progress').get(key)
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => resolve(undefined)
        }).catch(() => undefined)
      const json = (local('pending.' + key) ? local(key) : null) ?? stored ?? local(key)
      if (json == null) return
      try {
        const value = JSON.parse(json)
        result[key as keyof T] = value
        if (json !== stored) persist(key, value)
      } catch {
        durable.value = false
      }
    }),
  )
  return result
}
