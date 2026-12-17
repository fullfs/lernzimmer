import { ref, watch } from 'vue'
import { books, type Chapter, type Pair } from './content'
import { updateTranslations, type useApp } from './store'

type Translation = { de: string; en: string }
type Published = {
  revision: number
  chapter: Pick<Chapter, 'id' | 'title' | 'num' | 'genre' | 'series' | 'ex'> & {
    sentences: (Translation & {
      paragraph?: boolean
      scene?: string
      panel?: string
      phrases?: Translation[]
    })[]
    words?: { t: string; items: Translation[] }[]
    cover?: string
    glossary?: (Translation & { forms?: string[] })[]
  }
}
const pair = ({ de, en }: Translation): Pair => [de, en]
function convert({ chapter: c }: Published): Chapter {
  const { sentences, words, glossary, ...meta } = c
  const scenes: Chapter['scenes'] = []
  const sents = sentences.map((s, i) => {
    if (!i || s.scene) scenes.push({ h: s.scene ?? '', paras: [] })
    const paras = scenes.at(-1)!.paras
    if (!paras.length || s.paragraph || !!s.panel !== !!sentences[i - 1]?.panel) paras.push([])
    paras.at(-1)!.push(i)
    return { de: s.de, ru: s.en, ph: (s.phrases ?? []).map(pair), panel: s.panel }
  })
  const forms = new Map<string, Pair>()
  for (const entry of glossary ?? []) {
    const value = pair(entry)
    for (const word of [entry.de, ...(entry.forms ?? [])]) {
      forms.set(word, value)
      if (!forms.has(word.toLowerCase())) forms.set(word.toLowerCase(), value)
    }
  }
  return {
    ...meta,
    forms,
    scenes,
    sents,
    words: words?.map((w) => ({ t: w.t, items: w.items.map(pair) })),
    glossary: new Map(glossary?.map(pair)),
  }
}
const prefix = 'lz.chapter.'
const revisions = new Map<string, number>()
const pending = new Map<string, Chapter>()
function install(item: Published, active: string | null) {
  const chapter = convert(item)
  revisions.set(chapter.id, item.revision)
  if (active === chapter.id) pending.set(active, chapter)
  else replace(chapter)
}
function replace(chapter: Chapter) {
  const i = books.findIndex((c) => c.id === chapter.id)
  if (i < 0) books.push(chapter)
  else books[i] = chapter
}
export function loadLibrary() {
  try {
    for (const name of Object.keys(localStorage)) {
      if (!name.startsWith(prefix)) continue
      try {
        install(JSON.parse(localStorage.getItem(name)!), null)
      } catch {}
    }
  } catch {}
}
export const fetching = ref(false)
export const libraryError = ref(false)
export function trackChapter(app: ReturnType<typeof useApp>) {
  const refresh = () => {
    if (!document.hidden) void refreshLibrary(app)
  }
  window.addEventListener('online', refresh)
  document.addEventListener('visibilitychange', refresh)
  window.setInterval(refresh, 60000)
  refresh()
  watch(
    () => app.chapter,
    (_, previous) => {
      if (previous && pending.has(previous)) {
        replace(pending.get(previous)!)
        pending.delete(previous)
      }
    },
  )
}
export async function refreshLibrary(app: ReturnType<typeof useApp>) {
  if (fetching.value) return
  fetching.value = true
  libraryError.value = false
  const get = async (query = '') => {
    const res = await fetch('https://lernzimmer-xi.vercel.app/api/chapters' + query, {
      credentials: 'omit',
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) throw Error()
    return res.json()
  }
  try {
    for (const { id, revision } of await get()) {
      if (revision <= (revisions.get(id) ?? 0)) continue
      const item: Published = await get('?id=' + encodeURIComponent(id))
      if (item.chapter.id !== id) throw Error()
      install(item, app.chapter)
      updateTranslations(app.data.words)
      try {
        localStorage.setItem(prefix + id, JSON.stringify(item))
      } catch {
        app.notify('Chapter available online only')
      }
    }
  } catch {
    libraryError.value = true
  } finally {
    fetching.value = false
  }
}
