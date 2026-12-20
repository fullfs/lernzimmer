// Redraws the PNG icons from book.svg with Playwright's Chrome: run with Node when book.svg changes.
// The book sits in a white circle on a blue tile; the maskable icon fills the square and keeps
// the circle inside the safe zone.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const dir = (p) => fileURLToPath(new URL(p, import.meta.url))
const book = readFileSync(dir('book.svg'), 'utf8')
const icon = (maskable) => {
  const r = maskable ? 330 : 400
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
    <defs><linearGradient id="tile" x2="0" y2="1"><stop stop-color="#2f86e6"/><stop offset="1" stop-color="#0451a8"/></linearGradient></defs>
    <rect width="1000" height="1000" rx="${maskable ? 0 : 210}" fill="url(#tile)"/>
    <circle cx="500" cy="500" r="${r}" fill="#fff"/>
    <g transform="translate(500 500) scale(${(r / 400) * 0.64}) translate(-500 -470)">${book}</g>
  </svg>`
}
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
for (const [size, maskable] of [[192, false], [512, false], [512, true]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<body style="margin:0">${icon(maskable).replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`)
  await page.screenshot({
    path: dir(`../src/public/icon-${maskable ? 'maskable-' : ''}${size}.png`),
    omitBackground: !maskable,
  })
  await page.close()
}
await browser.close()
