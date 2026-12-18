import { shallowReactive } from 'vue'
export type Pair = [string, string]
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
  glossary: Map<string, string>
  forms: Map<string, Pair>
  scenes: Scene[]
  sents: Sentence[]
}

export const books = shallowReactive<Chapter[]>([])
export const book = (id: string | null) => books.find((b) => b.id === id)
export const cover = (id: string) => book(id)?.cover
export function lookup(word: string, chapter?: Chapter) {
  for (const t of chapter ? [chapter] : books) {
    const pair = t.forms.get(word) ?? t.forms.get(word.toLowerCase())
    if (pair) return pair
  }
}
export const token = /[A-Za-zÄÖÜäöüßéèàçıİ]+(?:-[A-Za-zÄÖÜäöüßéèàçıİ]+)*/g
