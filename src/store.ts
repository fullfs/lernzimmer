import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { book, books, lookup, type Sentence } from './content'
import { load, persist } from './storage'
import vocab from './data/vocab.json'
export type Theme = 'system' | 'light' | 'dark'
export type Tab = 'texts' | 'words' | 'drills' | 'dict'
export type WordsView = 'lessons' | 'practised' | 'mine'
export type WordsFilter = 'all' | 'learned' | 'progress' | 'hard'
export type Position =
  | number
  | {
      index: number
      anchor?: string
      word?: number
      wordOffset?: number
      offset: number
      start: boolean
    }
export interface Word {
  de: string
  ru: string
  ex?: string
  // A German phrase that shows the word in use, kept apart from the translation.
  u?: string
  f?: string
  src?: string
  pl?: string
  p?: string
  l?: number
}
export interface Card extends Word {
  id: string
  // Group a card can be left out of lessons by: a chapter id or 'mine'.
  g: string
  l: number
  p: string
  ps: number
  pl: string
}
export interface Translation extends Word {
  sentence?: Sentence
  word?: string
  whole?: boolean
  target?: HTMLElement
}
const defaults = {
  set: { fs: 19, theme: 'system' as Theme },
  read: {
    last: null as { id: string } | null,
    pos: {} as Record<string, Position>,
    seen: {} as Record<string, number>,
    done: {} as Record<string, Record<number, boolean>>,
  },
  activeReader: null as string | null,
  words: {} as Record<string, Word>,
  vprog: {} as Record<string, number[]>,
  drills: {} as Record<string, Record<string, number[]>>,
  // Groups left out of lessons and drills: chapter ids, 'mine' and 'hard'.
  // later: new words put off with Replace, shown after the other new words.
  vset: {
    off: [] as string[],
    perLesson: 10,
    typing: true,
    mix: 'rand',
    len: 20,
    later: [] as string[],
  },
}
// The built-in lessons were written for these chapters.
const lessonChapter: Record<number, string> = { 1: 'arven01' }
const groupOf = (l: number) => (l === 60 ? 'mine' : (lessonChapter[l] ?? 'L' + l))
// Older versions and backups store lesson numbers in the off list.
export const groupKeys = (off: unknown[]) =>
  off.map((x) => (typeof x === 'number' ? groupOf(x) : String(x)))
export const base: Card[] = vocab.cards.map((c) => ({
  id: String(c[0]),
  g: groupOf(+c[1]),
  l: +c[1],
  p: String(c[2]),
  de: String(c[3]),
  f: String(c[4]),
  ru: String(c[5]),
  ex: String(c[6]),
  pl: String(c[7]),
  ps: +c[8],
}))
export const lessons: Record<number, string> = { ...vocab.lessons, 60: 'My words' }
export const guessPos = (de: string) =>
  /^(der|die|das) /.test(de)
    ? 'n'
    : /\s/.test(de) && !/^sich \S+$/.test(de)
      ? 'p'
      : /^[a-zäöü].*(en|ern|eln)$/.test(de)
        ? 'v'
        : 'x'
// Keep the legacy ru field so existing progress and backups remain compatible.
export function updateTranslations(words: Record<string, Word>) {
  for (const word of Object.values(words)) {
    if (!/\p{Script=Cyrillic}/u.test(word.ru) || !word.src) continue
    const chapter = books.find((t) => t.series + ' ' + t.num === word.src)
    const pairs = chapter
      ? chapter.words?.flatMap((group) => group.items)
      : word.src === 'Irregular verbs' || word.src === 'неправильные глаголы'
        ? vocab.verbs.map((v) => [v[0], v[4]])
        : []
    const translation =
      pairs?.find(([de]) => de === word.de)?.[1] ??
      (chapter || word.src === 'From texts' || word.src === 'из текстов'
        ? lookup(word.de, chapter)?.[1]
        : base.find((c) => lessons[c.l] === word.src && c.de === word.de)?.ru)
    if (translation) word.ru = translation
  }
  toDictionaryForms(words)
}
// Words saved from a chapter used to keep the form from the text, such as "holt". Once the
// chapter's glossary knows the dictionary form, the word becomes "holen" with its translation.
function toDictionaryForms(words: Record<string, Word>) {
  const saved = new Set(Object.values(words).map((w) => w.de))
  for (const word of Object.values(words)) {
    const chapter = books.find((t) => t.series + ' ' + t.num === word.src)
    const entry = chapter && lookup(word.de, chapter)
    if (!entry || entry[0] === word.de || saved.has(entry[0])) continue
    saved.add(entry[0])
    word.de = entry[0]
    word.ru = entry[1]
    if (entry[2]) word.u = entry[2]
    word.p = guessPos(entry[0])
  }
}
export const useApp = defineStore('app', () => {
  const data = ref(structuredClone(defaults))
  const tab = ref<Tab>('texts'),
    settings = ref(false),
    chapter = ref<string | null>(null),
    // The book page shown under Texts when no chapter is open.
    series = ref<string | null>(null),
    sub = ref<'read' | 'ex' | 'voc'>('read')
  // Words tab list, Practised filter and dictionary search. They are part of the URL.
  const wordsView = ref<WordsView>('lessons'),
    wordsFilter = ref<WordsFilter>('all'),
    query = ref('')
  const inLesson = ref(false),
    inDrill = ref(false)
  const current = computed(() => book(chapter.value))
  const reading = computed(
    () =>
      (!settings.value && tab.value === 'texts' && sub.value === 'read' && current.value?.id) || null,
  )
  const sheet = ref<Translation | null>(null),
    toast = ref('')
  let timeout = 0
  function notify(message: string) {
    toast.value = message
    clearTimeout(timeout)
    timeout = window.setTimeout(() => (toast.value = ''), 2000)
  }
  async function init() {
    data.value = await load(structuredClone(defaults))
    chapter.value = book(data.value.activeReader)?.id ?? null
    for (const key of Object.keys(defaults) as (keyof typeof defaults)[]) {
      watch(
        () => data.value[key],
        (value) => persist(key, value),
        { deep: true, flush: 'sync' },
      )
    }
    updateTranslations(data.value.words)
    data.value.vset.off = groupKeys(data.value.vset.off)
    // Older versions had a daily limit of new words instead.
    data.value.vset.perLesson ??= defaults.vset.perLesson
    watch(
      reading,
      (id) => {
        data.value.activeReader = id
      },
      { immediate: true, flush: 'sync' },
    )
    watch(
      () => data.value.set.fs,
      (n) => document.documentElement.style.setProperty('--fs', n + 'px'),
      { immediate: true },
    )
  }
  function open(id: string | null, part: 'read' | 'ex' | 'voc' = 'read') {
    sheet.value = null
    chapter.value = id
    sub.value = part
    if (id) {
      data.value.read.last = { id }
      // 1 = opened, 2 = scrolled to the end at least once.
      data.value.read.seen[id] ||= 1
    }
  }
  const cards = computed<Card[]>(() => {
    const own: Card[] = Object.entries(data.value.words).map(([id, w]) => ({
      ...w,
      id,
      g: 'mine',
      l: w.l || 60,
      p: w.p || guessPos(w.de),
      ps: 0,
      pl: w.pl || '',
    }))
    // Every chapter's word lists join the lessons; a word already known from elsewhere keeps that card.
    const seen = new Set([...base, ...own].map((c) => c.de))
    const series = [...new Set(books.map((b) => b.series))]
    const chapters = [...books].sort(
      (x, y) => series.indexOf(x.series) - series.indexOf(y.series) || x.num - y.num,
    )
    const fromChapters: Card[] = chapters.flatMap((b) =>
      (b.words ?? []).flatMap((list) =>
        list.items
          .filter(([de]) => !seen.has(de) && !!seen.add(de))
          .map(([de, ru]) => ({
            id: 'ch.' + b.id + '.' + de,
            g: b.id,
            l: 0,
            de,
            ru,
            src: b.series + ' ' + b.num,
            p: guessPos(de),
            ps: 0,
            pl: '',
          })),
      ),
    )
    return [...base, ...fromChapters, ...own]
  })
  function add(w: Word) {
    const de = w.de.trim(),
      ru = w.ru.trim()
    if (!de || !ru) {
      notify('Enter a word and its translation')
      return false
    }
    if (Object.values(data.value.words).some((x) => x.de === de)) return false
    data.value.words['u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)] = {
      de,
      ru,
      ex: w.ex || '',
      ...(w.u ? { u: w.u } : {}),
      f: w.f || '',
      src: w.src || '',
      l: 60,
      p: guessPos(de),
    }
    return true
  }
  function remove(id: string) {
    delete data.value.words[id]
    delete data.value.vprog[id]
  }
  return {
    data,
    tab,
    settings,
    chapter,
    series,
    sub,
    wordsView,
    wordsFilter,
    query,
    current,
    inLesson,
    inDrill,
    reading,
    sheet,
    toast,
    notify,
    init,
    open,
    cards,
    add,
    remove,
  }
})
