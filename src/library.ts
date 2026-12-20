import { ref, watch } from 'vue'
import { books, type Chapter, type Gloss, type Pair } from './content'
import { updateTranslations, type useApp } from './store'

type Translation = { de: string; en: string }
type Published = {
  revision: number
  chapter: Pick<Chapter, 'id' | 'title' | 'num' | 'genre' | 'series' | 'ex' | 'drills'> & {
    sentences: (Translation & {
      paragraph?: boolean
      scene?: string
      panel?: string
      phrases?: Translation[]
    })[]
    words?: { t: string; items: Translation[] }[]
    cover?: string
    glossary?: (Translation & { forms?: string[]; usage?: string })[]
  }
}
const pair = ({ de, en }: Translation): Pair => [de, en]
const gloss = ({ de, en, usage }: Translation & { usage?: string }): Gloss =>
  usage ? [de, en, usage] : [de, en]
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
  const forms = new Map<string, Gloss>()
  for (const entry of glossary ?? []) {
    const value = gloss(entry)
    // A noun is found without its article too: "der Stern" by "Stern".
    for (const word of [entry.de, entry.de.replace(/^(der|die|das) /, ''), ...(entry.forms ?? [])]) {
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
    glossary: [...new Map(glossary?.map((g) => [g.de, gloss(g)])).values()],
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
    const catalog = await get()
    if (
      !Array.isArray(catalog) ||
      !catalog.every((c) => typeof c?.id === 'string' && Number.isInteger(c.revision) && c.revision > 0)
    )
      throw Error()
    const live = new Set(catalog.map((c) => c.id))
    for (const id of revisions.keys()) {
      if (live.has(id)) continue
      if (app.chapter === id) {
        app.open(null)
        app.notify('This chapter is no longer available.')
      }
      pending.delete(id)
      revisions.delete(id)
      const index = books.findIndex((c) => c.id === id)
      if (index >= 0) books.splice(index, 1)
      try {
        localStorage.removeItem(prefix + id)
      } catch {}
    }
    for (const { id, revision } of catalog) {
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
