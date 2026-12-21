import { shallowReactive } from 'vue'
export type Pair = [string, string]
// German, English and an optional German phrase that shows the word in use.
export type Gloss = [string, string, string?]
export interface Sentence {
  de: string
  ru: string
  ph: Pair[]
  panel?: string
  // A reader choice shown after this sentence.
  choice?: Choice
}
export interface Choice {
  id: string
  de: string
  en: string
  options: { id: string; de: string; en: string }[]
  // The rest of the chapter stays hidden until the reader answers.
  blocks?: boolean
  // Shown under a blocking choice right after the answer.
  waiting?: { de: string; en: string }
  // The final message, published together with the continuation.
  result?: { de: string; en: string; state: 'success' | 'failure' }
}
interface Scene {
  h: string
  paras: number[][]
}
interface ChapterMeta {
  id: string
  // Stable book ID; the book's cover belongs to it. Older cached chapters lack it.
  book?: string
  num: number
  series: string
  title: string
  genre: string
  // Not complete yet: ends with "Fortsetzung folgt…" and never counts as read.
  unfinished?: boolean
  words?: { t: string; items: string[][] }[]
  ex?: { t: string; note?: string; items: { q: string; a: string; n: string; f?: string }[] }[]
  drills?: {
    nouns?: { de: string; pl?: string; en: string }[]
    verbs?: { de: string; pres: string; prat: string; perf: string; en: string }[]
  }
}
export interface Chapter extends ChapterMeta {
  glossary: Gloss[]
  forms: Map<string, Gloss>
  scenes: Scene[]
  sents: Sentence[]
}

// Chapter exercises are hidden for now; their data and progress are kept.
export const showExercises = false

export const books = shallowReactive<Chapter[]>([])
export const book = (id: string | null) => books.find((b) => b.id === id)
// Covers by "book:<book ID>" and "chapter:<id>", as image data URLs.
export const covers = shallowReactive(new Map<string, string>())
// A book shows its own cover, else the cover of its earliest chapter that has one.
export function seriesCover(series: string) {
  const chapters = books.filter((b) => b.series === series).sort((a, b) => a.num - b.num)
  const keys = [...chapters.map((c) => 'book:' + c.book), ...chapters.map((c) => 'chapter:' + c.id)]
  return keys.map((k) => covers.get(k)).find(Boolean)
}
// A chapter needs no cover of its own: it inherits its book's.
export const chapterCover = (c: Chapter) =>
  covers.get('chapter:' + c.id) ?? covers.get('book:' + c.book) ?? seriesCover(c.series)
export function lookup(word: string, chapter?: Chapter) {
  for (const t of chapter ? [chapter] : books) {
    const pair = t.forms.get(word) ?? t.forms.get(word.toLowerCase())
    if (pair) return pair
  }
}
export const token = /[A-Za-zÄÖÜäöüßéèàçıİ]+(?:-[A-Za-zÄÖÜäöüßéèàçıİ]+)*/g
