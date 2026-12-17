import { shallowReactive } from 'vue'
import catalog from './books/catalog.json'
import glossary from './books/glossary.json'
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
}
export interface Chapter extends ChapterMeta {
  glossary?: Map<string, string>
  scenes: Scene[]
  sents: Sentence[]
}
export function parse(meta: ChapterMeta, source: string): Chapter {
  const scenes: Scene[] = [],
    sents: Sentence[] = []
  let scene: Scene | undefined, para: number[] | undefined
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) {
      para = undefined
      continue
    }
    if (/^##( |$)/.test(line)) {
      scene = { h: line.slice(2).trim(), paras: [] }
      scenes.push(scene)
      para = undefined
      continue
    }
    if (line.startsWith('> ')) {
      sents.at(-1)!.ru = line.slice(2)
      continue
    }
    if (line.startsWith('+ ')) {
      const sep = line.indexOf(' = ')
      if (sep < 3) throw Error(line)
      sents.at(-1)!.ph.push([line.slice(2, sep), line.slice(sep + 3)])
      continue
    }
    if (!scene) throw Error('Missing scene: ' + line)
    const tag = line.match(/^\[system(?: (\w+))?\] (.+)$/)
    if (!para || !!tag !== !!sents[para[0]].panel) {
      para = []
      scene.paras.push(para)
    }
    para.push(sents.length)
    sents.push({ de: tag?.[2] ?? line, ru: '', ph: [], panel: tag ? tag[1] || 'message' : undefined })
  }
  for (const s of sents) if (!s.ru) throw Error('Missing translation: ' + s.de)
  return { ...meta, sents, scenes }
}
const covers = import.meta.glob<string>('./books/covers/*.svg', {
  eager: true,
  query: '?inline',
  import: 'default',
})
export const cover = (id: string) => covers[`./books/covers/${id}.svg`]
const sources = import.meta.glob<string>('./books/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})
export const books = shallowReactive<Chapter[]>(
  catalog.map((meta) => parse(meta, sources['./books/' + meta.id + '.md'])),
)
export const book = (id: string | null) => books.find((b) => b.id === id)
const forms: Record<string, number> = Object.create(null)
glossary.forEach((entry, index) => {
  for (const form of entry.forms) {
    if (form in forms) throw Error('Duplicate glossary form: ' + form)
    forms[form] = index
  }
})
export const G = { e: glossary.map(({ de, ru }) => [de, ru]), f: forms }
export const token = /[A-Za-zÄÖÜäöüßéèàçıİ]+(?:-[A-Za-zÄÖÜäöüßéèàçıİ]+)*/g
export function glossIdx(w: string) {
  const f = G.f
  if (w in f) return f[w]
  const lw = w.toLowerCase()
  if (lw in f) return f[lw]
  const cw = w.charAt(0).toUpperCase() + w.slice(1)
  if (cw in f) return f[cw]
  for (const suf of ['en', 'em', 'er', 'es', 'e', 'n', 's'])
    if (w.length > suf.length + 2 && w.endsWith(suf)) {
      const b = w.slice(0, -suf.length)
      if (b in f) return f[b]
      if (
        /^[A-ZÄÖÜ]/.test(w) &&
        b.toLowerCase() in f &&
        !(b.charAt(0).toUpperCase() + b.slice(1).toLowerCase() in f)
      )
        return f[b.toLowerCase()]
    }
  return -1
}
