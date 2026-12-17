import { books } from './bundled-books.mjs'
import { publication } from '../server/chapters.js'
const pair = ([de, en]) => ({ de, en })
for (const { scenes, sents, words, ...meta } of books) {
  const sentences = sents.map(({ de, ru, ph, panel }) => ({ de, en: ru, panel, phrases: ph.map(pair) }))
  for (const { h, paras } of scenes) {
    for (const [index] of paras) sentences[index].paragraph = true
    if (h) sentences[paras[0][0]].scene = h
  }
  const body = publication.parse({
    revision: 0,
    chapter: { ...meta, sentences, words: words.map(({ t, items }) => ({ t, items: items.map(pair) })) },
  })
  console.log(meta.id, sentences.length)
  if (process.argv.includes('--publish')) {
    const secret = process.env.CONTENT_SECRET
    if (!secret || secret.length < 32) throw Error('Missing CONTENT_SECRET')
    const res = await fetch('https://lernzimmer-xi.vercel.app/api/chapters', {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (res.status === 409) console.log('Already exists, skipped')
    else if (res.status !== 201) throw Error('Import failed: ' + res.status)
  }
}
