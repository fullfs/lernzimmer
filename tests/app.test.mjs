import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
let server, browser, url
const types = {
  html: 'text/html',
  webmanifest: 'application/manifest+json',
  png: 'image/png',
  js: 'text/javascript',
}
before(async () => {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true })
  server = createServer(async (req, res) => {
    const file = req.url.split('?')[0].replace(/^\/lernzimmer\//, '') || 'index.html'
    if (!/^[a-z0-9.-]+$/.test(file) || !types[file.split('.').pop()]) {
      res.writeHead(404).end()
      return
    }
    try {
      res.setHeader('content-type', types[file.split('.').pop()])
      res.end(await readFile(file))
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = 'http://127.0.0.1:' + server.address().port + '/lernzimmer/'
})
after(async () => {
  server?.close()
  await browser?.close()
})
async function fresh(t, width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, acceptDownloads: true })
  const page = await context.newPage()
  const errors = []
  page.setDefaultTimeout(4000)
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err.message)
  })
  t.after(async () => {
    await context.close()
    assert.deepEqual(errors, [])
  })
  return page
}
for (const width of [390, 1466])
  test('Reader, migration and offline ' + width, async (t) => {
    const p = await fresh(t, width)
    await p.addInitScript(() => {
      if (sessionStorage.seeded) return
      sessionStorage.seeded = 'yes'
      const data = {
        read: {
          seen: { regeln01: 1 },
          done: { arven01: { 0: true } },
          last: { id: 'regeln01' },
          pos: { regeln01: 90 },
        },
        words: { abc: { de: 'der Apfel', ru: 'яблоко' } },
        vprog: { abc: [4, 0, 1, 1, 1] },
        drills: { g: { abc: [3, 0, 1] } },
        set: { fs: 20 },
        vset: { off: [], perDay: 10, len: 10, typing: true, mix: 'ord' },
      }
      for (const [k, v] of Object.entries(data)) localStorage.setItem('lz.arven.' + k, JSON.stringify(v))
    })
    await p.goto(url)
    await p.click('[data-id=regeln01]')
    await p.waitForSelector('#reader')
    assert.equal(await p.locator('#reader .s').count(), 313)
    assert.equal(await p.locator('.system-panel').count(), 6)
    assert.ok(Math.abs((await p.locator('.s[data-i="90"]').boundingBox()).y - 120) < 20)
    await p.evaluate(() => scrollTo(0, 5832))
    await p.reload()
    await p.waitForSelector('#reader')
    assert.ok(Math.abs((await p.evaluate(() => scrollY)) - 5832) < 2)
    await p.click('#setBtn')
    await p.click('[data-act=closeSet]')
    assert.ok(Math.abs((await p.evaluate(() => scrollY)) - 5832) < 2)
    const word = p
      .locator('.w')
      .filter({ hasText: /^zwischen$/ })
      .first()
    await word.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await word.click()
    await p.waitForSelector('#sheet.on')
    assert.equal(await p.locator('#sheet .ru').innerText(), 'между')
    const rect = await word.locator('xpath=ancestor::p').boundingBox()
    await p.mouse.click(rect.x + rect.width - 3, rect.y + rect.height + 3)
    await p.waitForSelector('#sheet.on', { state: 'detached' })
    await word.dblclick()
    await p.waitForSelector('#sheet .de')
    await p.click('#sheet .x')
    await p.click('[data-act=closeText]')
    await p.click('[data-id=arven01]')
    assert.equal(await p.locator('#reader .s').count(), 301)
    await p.click('[data-v=ex]')
    assert.equal(await p.locator('.heart.on').count(), 1)
    await p.click('.heart')
    await p.click('.it >> nth=0')
    await p.click('.find >> nth=0')
    await p.waitForSelector('.flash')
    await p.click('[data-tab=words]')
    assert.equal(await p.locator('.counts b').last().textContent(), '1')
    await p.click('[data-det=mine] summary')
    await p.waitForSelector('text=яблоко')
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready
      await new Promise((r) => setTimeout(r, 300))
      localStorage.clear()
    })
    await p.context().setOffline(true)
    await p.reload()
    await p.click('[data-tab=words]')
    await p.click('[data-det=mine] summary')
    await p.waitForSelector('text=яблоко')
    await p.click('#setBtn')
    await p.click('details summary')
    await p.click('[data-act=copyCode]')
    const backup = JSON.parse(Buffer.from(await p.inputValue('#bk'), 'base64').toString('utf8'))
    assert.equal(backup.set.fs, 20)
    assert.equal(backup.drills.g.abc[0], 3)
    assert.equal(backup.read.done.arven01[0], false)
    assert.equal(backup.vset.perDay, 10)
  })
test('Standalone dictionary, lesson and drills', async (t) => {
  const p = await fresh(t)
  await p.goto(pathToFileURL('src/dist/Deutsch.html').href)
  await p.click('[data-tab=dict]')
  await p.fill('#dq', 'булочка')
  await p.click('.res >> nth=0')
  await p.click('[data-act=addDict]')
  await p.click('#sheet .x')
  await p.click('[data-tab=words]')
  await p.click('[data-act=startS]')
  await p.click('[data-act=show]')
  await p.click('[data-r=mid]')
  await p.click('[data-tab=drills]')
  assert.equal(await p.locator('.tile').count(), 4)
  for (const id of ['v', 'vr', 'p', 'g']) {
    await p.click('[data-t=' + id + ']')
    if (id === 'g' || id === 'vr') await p.locator('.choices button').first().click()
    else await p.click('[data-act=dunno]')
    await p.click('[data-act=drillsHome]')
  }
  await p.click('[data-tab=texts]')
  await p.click('[data-id=regeln01]')
  await p.click('[data-v=voc]')
  await p.locator('.star').first().click()
  await p.waitForSelector('.star.on')
})
test('Backup, restore and sentence anchor after chapter switch', async (t) => {
  const p = await fresh(t)
  await p.goto(url)
  await p.click('[data-id=regeln01]')
  await p.evaluate(() => scrollTo(0, 4567))
  await p.locator('[data-act=closeText]').evaluate((el) => el.click())
  await p.click('[data-id=arven01]')
  await p.evaluate(() => scrollTo(0, 1777))
  await p.locator('[data-act=closeText]').evaluate((el) => el.click())
  await p.click('[data-id=regeln01]')
  assert.ok(Math.abs((await p.evaluate(() => scrollY)) - 4567) < 2)
  await p.click('#setBtn')
  await p.click('[data-v="22"]')
  const downloading = p.waitForEvent('download')
  await p.click('[data-act=exportFile]')
  const path = await (await downloading).path()
  await p.click('[data-v="16"]')
  p.once('dialog', (d) => d.accept())
  await p.setInputFiles('#impFile', path)
  await p.waitForSelector('[data-v="22"].on')
  await p.click('[data-act=closeSet]')
  assert.ok((await p.evaluate(() => scrollY)) > 4000)
})
test('Reader survives missing IndexedDB and a quick reload', async (t) => {
  const p = await fresh(t)
  await p.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }))
  await p.goto(url)
  await p.click('[data-id=regeln01]')
  await p.evaluate(() => scrollTo(0, 3025))
  await p.reload()
  await p.waitForSelector('#reader')
  assert.ok(Math.abs((await p.evaluate(() => scrollY)) - 3025) < 2)
  await p.click('[data-tab=texts]')
  await p.reload()
  await p.waitForSelector('[data-id=regeln01]')
  assert.equal(await p.locator('#reader').count(), 0)
})
