import { ref } from 'vue'
import { books, covers, type Chapter, type Choice, type Gloss, type Pair } from './content'
import { updateTranslations, type useApp } from './store'

type Translation = { de: string; en: string }
type Published = {
  revision: number
  chapter: Pick<
    Chapter,
    'id' | 'book' | 'title' | 'num' | 'genre' | 'series' | 'ex' | 'drills' | 'unfinished'
  > & {
    sentences: (Translation & {
      paragraph?: boolean
      scene?: string
      panel?: string
      phrases?: Translation[]
      choice?: Choice
    })[]
    words?: { t: string; items: Translation[] }[]
    glossary?: (Translation & { forms?: string[]; usage?: string })[]
  }
}
const pair = ({ de, en }: Translation): Pair => [de, en]
const gloss = ({ de, en, usage }: Translation & { usage?: string }): Gloss =>
  usage ? [de, en, usage] : [de, en]
function convert({ chapter: c }: Published): Chapter {
  // Older revisions carried their cover inline; covers now come from /api/covers.
  const { sentences, words, glossary, cover: _, ...meta } = c as typeof c & { cover?: string }
  const scenes: Chapter['scenes'] = []
  const sents = sentences.map((s, i) => {
    if (!i || s.scene) scenes.push({ h: s.scene ?? '', paras: [] })
    const paras = scenes.at(-1)!.paras
    const prev = sentences[i - 1]
    // A choice closes its paragraph: the reader shows it right after.
    if (!paras.length || s.paragraph || !!s.panel !== !!prev?.panel || prev?.choice) paras.push([])
    paras.at(-1)!.push(i)
    return { de: s.de, ru: s.en, ph: (s.phrases ?? []).map(pair), panel: s.panel, choice: s.choice }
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
// A new revision replaces the chapter at once, the open one too: the reader keeps
// its place by the sentence at the top of the screen.
function install(item: Published) {
  const chapter = convert(item)
  revisions.set(chapter.id, item.revision)
  replace(chapter)
  return chapter
}
function replace(chapter: Chapter) {
  const i = books.findIndex((c) => c.id === chapter.id)
  if (i < 0) books.push(chapter)
  else books[i] = chapter
}
type Stored = Record<string, { hash: string; image: string }>
const coverKey = 'lz.covers'
let stored: Stored = {}
function showCovers() {
  covers.clear()
  for (const [key, { image }] of Object.entries(stored)) covers.set(key, image)
}
export function loadLibrary() {
  try {
    stored = JSON.parse(localStorage.getItem(coverKey) ?? '{}') ?? {}
    showCovers()
  } catch {}
  try {
    for (const name of Object.keys(localStorage)) {
      if (!name.startsWith(prefix)) continue
      try {
        install(JSON.parse(localStorage.getItem(name)!))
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
}
export async function refreshLibrary(app: ReturnType<typeof useApp>) {
  if (fetching.value) return
  fetching.value = true
  libraryError.value = false
  const get = async (query: string) => {
    const res = await fetch('https://lernzimmer-xi.vercel.app/api/' + query, {
      credentials: 'omit',
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) throw Error()
    return res.json()
  }
  try {
    const catalog = await get('chapters')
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
      revisions.delete(id)
      const index = books.findIndex((c) => c.id === id)
      if (index >= 0) books.splice(index, 1)
      try {
        localStorage.removeItem(prefix + id)
      } catch {}
    }
    for (const { id, revision } of catalog) {
      if (revision <= (revisions.get(id) ?? 0)) continue
      const item: Published = await get('chapters?id=' + encodeURIComponent(id))
      if (item.chapter.id !== id) throw Error()
      const before = app.chapter === id ? books.find((c) => c.id === id) : undefined
      const after = install(item)
      if (before)
        app.notify(
          after.sents.length > before.sents.length &&
            before.sents.every((s, i) => after.sents[i]?.de === s.de)
            ? 'The story continues'
            : 'Chapter updated',
        )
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
    // Covers are optional: without them the library still works, with the cached ones.
    await refreshCovers(get).catch(() => {})
    fetching.value = false
  }
}

async function refreshCovers(get: (query: string) => Promise<any>) {
  const list: { books: { book: string; hash: string }[]; own: { chapter: string; hash: string }[] } =
    await get('covers')
  const wanted = new Map<string, [string, string]>()
  for (const b of list.books)
    wanted.set('book:' + b.book, [b.hash, 'book=' + encodeURIComponent(b.book)])
  for (const c of list.own)
    wanted.set('chapter:' + c.chapter, [c.hash, 'chapter=' + encodeURIComponent(c.chapter)])
  const next: Stored = {}
  for (const [key, [hash, query]] of wanted) {
    const old = stored[key]
    next[key] = old?.hash === hash ? old : { hash, image: (await get('covers?' + query)).image }
    if (!/^data:image\//.test(next[key].image)) throw Error()
  }
  stored = next
  showCovers()
  try {
    localStorage.setItem(coverKey, JSON.stringify(stored))
  } catch {}
}
