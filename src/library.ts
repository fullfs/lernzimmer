import { watch } from 'vue'
import { books, type Chapter, type Pair } from './content'
import type { useApp } from './store'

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
    glossary?: Translation[]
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
  return {
    ...meta,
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
let fetching = false
export function trackChapter(app: ReturnType<typeof useApp>) {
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
export async function refreshLibrary(app: ReturnType<typeof useApp>, secret: string) {
  if (fetching) return
  fetching = true
  const get = async (query = '') => {
    const res = await fetch('https://lernzimmer-xi.vercel.app/api/chapters' + query, {
      headers: { Authorization: 'Bearer ' + secret },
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
      try {
        localStorage.setItem(prefix + id, JSON.stringify(item))
      } catch {
        app.notify('Chapter available online only')
      }
    }
  } catch {
    /* Keep the last downloaded library offline. */
  } finally {
    fetching = false
  }
}
