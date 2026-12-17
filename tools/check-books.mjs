import { build } from 'vite'
import assert from 'node:assert/strict'
const result = await build({
  logLevel: 'error',
  build: { ssr: 'content.ts', write: false, copyPublicDir: false },
})
const code = result.output.find((chunk) => chunk.isEntry).code
const { books, G, glossIdx, token } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
)
assert.equal(new Set(books.map((b) => b.id)).size, books.length, 'Duplicate chapter ids')
for (const b of books) {
  assert(b.sents.length > 0, b.id)
  const missing = new Set()
  for (const s of b.sents) {
    const words = s.de.match(token) || []
    for (const w of words) if (!G.e[glossIdx(w)]?.[1]) missing.add(w)
    for (const [phrase, translation] of s.ph) {
      assert(translation && phrase, s.de)
      for (const w of phrase.match(token) || [])
        assert(
          words.some((t) => t.toLowerCase() === w.toLowerCase()),
          phrase,
        )
    }
  }
  assert(!missing.size, b.id + ' — missing glossary entries: ' + [...missing].join(', '))
  for (const ex of b.ex || [])
    for (const { f } of ex.items)
      if (f)
        assert(
          b.sents.some((s) => s.de.toLowerCase().includes(f.toLowerCase())),
          f,
        )
  console.log(b.id, b.sents.length, 'sentences')
}
if (process.argv[2]) {
  const { readFileSync } = await import('node:fs')
  const old = JSON.parse(readFileSync(process.argv[2], 'utf8').match(/const DATA = (.*);/)[1])
  for (const b of books) {
    const prev = old.texts.find((t) => t.id === b.id)
    assert.deepEqual(b.scenes, prev.scenes)
    assert.deepEqual(
      b.sents.map((s) => ({ ...s })),
      prev.sents.map((s) => ({ panel: undefined, ph: [], ...s })),
    )
    assert.deepEqual(b.words, prev.words)
    assert.deepEqual(b.ex, prev.ex)
  }
  assert.deepEqual({ e: G.e, f: { ...G.f } }, old.gloss)
  console.log('Content matches previous build')
}
