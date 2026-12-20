import { shallowReactive } from 'vue'
export type Pair = [string, string]
// German, English and an optional German phrase that shows the word in use.
export type Gloss = [string, string, string?]
export interface Sentence {
  de: string
  ru: string
  ph: Pair[]
  panel?: string
}
interface Scene {
  h: string
  paras: number[][]
}
interface ChapterMeta {
  id: string
  num: number
  series: string
  title: string
  genre: string
  words?: { t: string; items: string[][] }[]
  ex?: { t: string; note?: string; items: { q: string; a: string; n: string; f?: string }[] }[]
  drills?: {
    nouns?: { de: string; pl?: string; en: string }[]
    verbs?: { de: string; pres: string; prat: string; perf: string; en: string }[]
  }
}
export interface Chapter extends ChapterMeta {
  cover?: string
  glossary: Gloss[]
  forms: Map<string, Gloss>
  scenes: Scene[]
  sents: Sentence[]
}

// Chapter exercises are hidden for now; their data and progress are kept.
export const showExercises = false

export const books = shallowReactive<Chapter[]>([])
export const book = (id: string | null) => books.find((b) => b.id === id)
// A story has one cover: the cover of its earliest chapter that has one.
export const seriesCover = (series: string) =>
  books.filter((b) => b.series === series && b.cover).sort((a, b) => a.num - b.num)[0]?.cover
export function lookup(word: string, chapter?: Chapter) {
  for (const t of chapter ? [chapter] : books) {
    const pair = t.forms.get(word) ?? t.forms.get(word.toLowerCase())
    if (pair) return pair
  }
}
export const token = /[A-Za-zÄÖÜäöüßéèàçıİ]+(?:-[A-Za-zÄÖÜäöüßéèàçıİ]+)*/g
