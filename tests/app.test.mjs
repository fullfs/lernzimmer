import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
      res.end(await readFile('dist/' + file))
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
// In a chapter on a narrow screen, settings and Text/Words sit behind the header menu.
async function settings(p) {
  if (await p.isVisible('#menuBtn')) {
    await p.click('#menuBtn')
    await p.click('[data-menu=settings]')
  } else await p.click('#setBtn')
}
async function part(p, v) {
  if (await p.isVisible('#menuBtn')) {
    await p.click('#menuBtn')
    await p.click(`[data-menu=${v}]`)
  } else await p.click(`[data-v=${v}]`)
}
async function fresh(t, width = 390, cached = true) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, acceptDownloads: true })
  const page = await context.newPage()
  if (cached)
    await page.addInitScript(() => {
      if (sessionStorage.seedLibrary) return
      sessionStorage.seedLibrary = '1'
      for (const id of ['regeln01', 'arven01']) {
        const chapter = {
          id,
          book: id === 'regeln01' ? 'regeln' : 'example',
          series: id === 'regeln01' ? 'Jenseits der Regeln' : 'Example',
          title: 'Test',
          num: 1,
          genre: 'A2',
          sentences: Array.from({ length: 220 }, (_, i) => ({
            de:
              i === 85
                ? 'Eine lange Zeile mit vielen verschiedenen Wörtern '.repeat(15) + 'Ende.'
                : 'Test zwischen den Zeilen ' + i + '.',
            en: 'Test between the lines.',
            paragraph: true,
            ...(i % 30 === 1 && i < 180 ? { panel: 'title' } : {}),
          })),
          glossary: [
            { de: 'der', en: 'the (definite article), who, which' },
            { de: 'zwischen', en: 'between', usage: 'zwischen den Zeilen' },
            { de: 'Zimtschnecken-Gebäck', en: 'cinnamon roll' },
            { de: 'holen', en: 'to get, fetch', forms: ['holt'] },
          ],
          words: [{ t: 'Test', items: [{ de: 'Zeilen', en: 'lines' }] }],
          ex: [{ t: 'Test', items: [{ n: '1', q: 'Test?', a: 'Test', f: 'zwischen' }] }],
          drills: {
            nouns: [{ de: 'die Zeile', pl: 'Zeilen', en: 'line' }],
            verbs: [{ de: 'laufen', pres: 'läuft', prat: 'lief', perf: 'ist gelaufen', en: 'to run' }],
          },
        }
        localStorage.setItem('lz.chapter.' + id, JSON.stringify({ revision: 1, chapter }))
      }
    })
  await page.route('https://lernzimmer-xi.vercel.app/api/chapters*', (route) => route.abort())
  await page.route('https://lernzimmer-xi.vercel.app/api/covers*', (route) => route.abort())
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
        words: {
          saved: { de: 'der', ru: 'артикль, который', src: 'Jenseits der Regeln 1' },
          form: { de: 'holt', ru: 'gets', src: 'Jenseits der Regeln 1' },
          abc: { de: 'der Apfel', ru: 'яблоко' },
        },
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
    assert.equal(await p.locator('#reader .s').count(), 220)
    assert.equal(await p.locator('.system-panel').count(), 6)
    const edge = (await p.locator('.top').boundingBox()).height + 8
    assert.ok(Math.abs((await p.locator('.s[data-i="90"]').boundingBox()).y - edge) < 20)
    await p.evaluate(() => scrollTo(0, 5832))
    await p.reload()
    await p.waitForSelector('#reader')
    assert.ok(Math.abs((await p.evaluate(() => scrollY)) - 5832) < 2)
    await settings(p)
    await p.click('[data-act=closeSet]')
    assert.ok(Math.abs((await p.evaluate(() => scrollY)) - 5832) < 2)
    const word = p
      .locator('.w')
      .filter({ hasText: /^zwischen$/ })
      .first()
    await word.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await word.click()
    await p.waitForSelector('#sheet.on')
    assert.equal(await p.locator('#sheet .ru').innerText(), 'between')
    assert.equal(await p.locator('#sheet .usage').innerText(), 'zwischen den Zeilen')
    const rect = await word.locator('xpath=ancestor::p').boundingBox()
    await p.mouse.click(rect.x + rect.width - 3, rect.y + rect.height + 3)
    await p.waitForSelector('#sheet.on', { state: 'detached' })
    await word.dblclick()
    await p.waitForSelector('#sheet .de')
    await p.click('#sheet .x')
    await p.click('[data-act=closeText]')
    await p.click('[data-id=arven01]')
    assert.equal(await p.locator('#reader .s').count(), 220)
    assert.equal(await p.locator('[data-v=ex]').count(), 0)
    await p.click('[data-tab=words]')
    // Old progress has no answer streak yet, so its word is practised but still in progress.
    await p.click('[data-wt=practised]')
    assert.deepEqual(await p.locator('.practised .chip').allInnerTexts(), ['In progress'])
    await p.click('[data-wt=mine]')
    await p.waitForSelector('text=яблоко')
    await p.waitForSelector('text=the (definite article), who, which')
    // A word saved in its form from the text becomes the glossary's dictionary form.
    await p.waitForSelector('text=to get, fetch')
    assert.equal(await p.locator('text=gets').count(), 0)
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready
      await new Promise((r) => setTimeout(r, 300))
      localStorage.clear()
    })
    await p.context().setOffline(true)
    await p.reload()
    await p.click('[data-tab=words]')
    await p.click('[data-wt=mine]')
    await p.waitForSelector('text=яблоко')
    await p.waitForSelector('text=the (definite article), who, which')
    await settings(p)
    await p.click('details summary')
    await p.click('[data-act=copyCode]')
    const backup = JSON.parse(Buffer.from(await p.inputValue('#bk'), 'base64').toString('utf8'))
    assert.equal(backup.set.fs, 20)
    assert.equal(backup.drills.g.abc[0], 3)
    assert.equal(backup.read.done.arven01[0], true)
    assert.equal(backup.vset.perDay, 10)
  })
test('Standalone dictionary, lesson and drills', async (t) => {
  const p = await fresh(t)
  await p.goto(pathToFileURL('src/dist/Deutsch.html').href)
  await p.click('[data-tab=dict]')
  await p.fill('#dq', 'cinnamon roll')
  assert.equal(await p.locator('.res .de').first().innerText(), 'Zimtschnecken-Gebäck')
  await p.click('.res >> nth=0')
  await p.click('[data-act=addDict]')
  await p.click('#sheet .x')
  await p.click('[data-tab=words]')
  await p.click('[data-act=startS]')
  // My words come first among new words.
  assert.equal(await p.locator('.tcard .prompt').innerText(), 'Zimtschnecken-Gebäck')
  // New words are only met: nothing is counted until they are typed at the end.
  await p.click('[data-act=met]')
  await p.click('[data-act=met]')
  assert.match(await p.locator('.prog span').innerText(), /^0\//)
  await p.click('[data-tab=drills]')
  assert.equal(await p.locator('.tile').count(), 4)
  // Only verbs published with chapters, here a single one.
  assert.match(await p.locator('.tile').first().innerText(), /of 1\b/)
  for (const id of ['v', 'vr', 'p', 'g']) {
    await p.click('[data-t=' + id + ']')
    if (id === 'g' || id === 'vr') await p.locator('.choices button').first().click()
    else await p.click('[data-act=dunno]')
    await p.click('[data-act=drillsHome]')
  }
  await p.click('[data-tab=texts]')
  await p.click('[data-id=regeln01]')
  await part(p, 'voc')
  // Chapter words are in lessons, but the star is only on for words in My words.
  assert.equal(await p.locator('.star.on').count(), 0)
  await p.locator('.star').first().click()
  await p.waitForSelector('.star.on')
  assert.equal(await p.locator('.star.on').count(), 1)
  await p.locator('.star').first().click()
  await p.waitForFunction(() => !document.querySelector('.star.on'))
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
  await settings(p)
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

test('Back and forward through translation, settings, tabs and chapter', async (t) => {
  const p = await fresh(t)
  await p.goto(url)
  await p.click('[data-id=regeln01]')
  await p.evaluate(() => scrollTo(0, 3500))
  const visible = p.locator('#reader .w')
  await visible.evaluateAll((words) => {
    const els = words.filter((el) => el.getBoundingClientRect().top > 180)
    els[0].click()
    els[1].click()
  })
  await p.waitForSelector('#sheet.on')
  await p.goBack()
  await p.waitForSelector('#sheet.on', { state: 'detached' })
  assert.ok(await p.isVisible('#reader'))
  await part(p, 'voc')
  await settings(p)
  await p.goBack()
  await p.waitForSelector('[data-v=voc].on', { state: 'attached' })
  await p.goBack()
  await p.waitForSelector('#reader')
  assert.ok(Math.abs((await p.evaluate(() => scrollY)) - 3500) < 2)
  await p.click('[data-tab=dict]')
  await p.fill('#dq', 'яблоко')
  await p.goBack()
  await p.waitForSelector('#reader')
  await p.goForward()
  await p.waitForSelector('#dq')
  assert.equal(await p.inputValue('#dq'), 'яблоко')
  await p.goBack()
  await p.waitForSelector('#reader')
  await p.reload()
  await p.waitForSelector('#reader')
  await p.goBack()
  await p.waitForSelector('[data-id=regeln01]')
  assert.equal(await p.locator('#reader').count(), 0)
})
test('Practised words are learned after three right answers and difficult after three wrong', async (t) => {
  const p = await fresh(t)
  await p.addInitScript(() => {
    if (localStorage.getItem('lz.arven.vprog')) return
    const day = Math.floor(Date.now() / 864e5)
    localStorage.setItem(
      'lz.arven.vprog',
      JSON.stringify({
        'arven-wecker': [4, day + 9, 0, day, 3, 3],
        'arven-lieferung': [1, day + 1, 3, day, 2, -3],
        'arven-wagen': [3, day + 9, 0, day, 1, 2],
      }),
    )
  })
  await p.goto(url)
  await p.click('[data-tab=words]')
  assert.equal(await p.locator('[data-count=learned] b').innerText(), '1')
  // Only My words and Difficult words are listed until a chapter is left out.
  assert.deepEqual(await p.locator('[data-g]').evaluateAll((els) => els.map((e) => e.dataset.g)), [
    'mine',
    'hard',
  ])
  await p.click('[data-g=hard] .tog')
  await p.selectOption('[data-act=leaveOut]', 'regeln01')
  const off = async () => JSON.parse(await p.evaluate(() => localStorage['lz.arven.vset'])).off
  assert.deepEqual(await off(), ['hard', 'regeln01'])
  await p.click('[data-g=regeln01] .tog')
  assert.equal(await p.locator('[data-g=regeln01]').count(), 0)
  assert.deepEqual(await off(), ['hard'])
  await p.click('[data-wt=practised]')
  const chips = () => p.locator('.practised .chip').allInnerTexts()
  assert.deepEqual(await chips(), ['Learned', 'Difficult', 'In progress'])
  await p.click('[data-f=hard]')
  assert.deepEqual(await p.locator('.practised .de').allInnerTexts(), ['die Lieferung\ndelivery'])
})
test('A lesson ends after its length in answers and sums them up', async (t) => {
  const p = await fresh(t)
  await p.goto(url)
  await p.click('[data-tab=words]')
  await p.click('.opt:has-text("Cards per lesson") button:text-is("10")')
  await p.click('.opt:has-text("Type the German word") .tog')
  await p.click('[data-act=startS]')
  let i = 0
  while (!(await p.isVisible('.end'))) {
    if (await p.isVisible('[data-act=met]')) await p.click('[data-act=met]')
    else {
      // Without typing the German word is picked from five.
      assert.equal(await p.locator('[data-act=pick]').count(), 5)
      // A tap only chooses an option; Check answers with it.
      assert.ok(await p.locator('[data-act=confirm]').isDisabled())
      await p.locator('[data-act=pick]').first().click()
      assert.equal(await p.locator('[data-act=pick].sel').count(), 1)
      assert.ok(await p.isHidden('[data-act=cont]'))
      await p.click('[data-act=confirm]')
      await p.click('[data-act=cont]')
      i++
    }
  }
  // Ten new words are met, then ten answers end the lesson.
  assert.equal(i, 10)
  const tiles = await p.locator('.summary .c b').allInnerTexts()
  assert.equal(+tiles[0] + +tiles[1], 10)
})
test('Back exits one practice session rather than each question', async (t) => {
  const p = await fresh(t)
  await p.goto(url)
  await p.click('[data-tab=words]')
  await p.click('[data-act=startS]')
  await p.click('[data-act=met]')
  await p.goBack()
  await p.waitForSelector('[data-act=startS]')
  await p.click('[data-tab=drills]')
  await p.click('[data-t=v]')
  await p.click('[data-act=dunno]')
  await p.click('[data-act=dnext]')
  await p.goBack()
  await p.waitForSelector('.tile')
  await p.goBack()
  await p.waitForSelector('[data-act=startS]')
  await p.goBack()
  await p.waitForSelector('[data-id=arven01]')
})
test('Restored reader has a library parent in standalone mode', async (t) => {
  const p = await fresh(t)
  await p.addInitScript(() => localStorage.setItem('lz.arven.activeReader', JSON.stringify('arven01')))
  await p.goto(pathToFileURL('src/dist/Deutsch.html').href)
  await p.waitForSelector('#reader')
  await p.goBack()
  await p.waitForSelector('[data-id=arven01]')
})

test('Closing overlays explicitly leaves no extra Back step', async (t) => {
  const p = await fresh(t)
  await p.goto(url)
  await p.click('[data-id=regeln01]')
  await p.locator('#reader .w').first().click()
  await p.click('#sheet .x')
  await settings(p)
  await p.click('[data-act=closeSet]')
  await p.waitForFunction(
    () =>
      history.state?.lernzimmer?.screen.chapter === 'regeln01' &&
      !history.state.lernzimmer.screen.settings &&
      !history.state.lernzimmer.screen.sheet,
  )
  await p.goBack()
  await p.waitForSelector('[data-id=regeln01]')
  await p.click('[data-tab=dict]')
  await p.fill('#dq', 'cinnamon roll')
  await p.locator('.res').first().click()
  await p.goBack()
  await p.waitForSelector('#sheet.on', { state: 'detached' })
  assert.equal(await p.inputValue('#dq'), 'cinnamon roll')
  await p.goBack()
  await p.waitForSelector('[data-id=regeln01]')
})

test('Theme follows OS, persists manual overrides and updates browser chrome', async (t) => {
  const p = await fresh(t)
  await p.emulateMedia({ colorScheme: 'dark' })
  await p.goto(url)
  await p.waitForSelector('[data-act=open]')
  const color = () => p.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor)
  const dark = 'rgb(22, 24, 29)',
    light = 'rgb(244, 245, 247)'
  assert.equal(await color(), dark)
  assert.equal(await p.locator('#metaTheme').getAttribute('content'), '#16181d')
  await settings(p)
  await p.click('[data-mode=light]')
  assert.equal(await color(), light)
  await p.reload()
  await p.waitForSelector('[data-mode=light].on')
  assert.equal(await color(), light)
  await p.click('[data-mode=dark]')
  await p.emulateMedia({ colorScheme: 'light' })
  await p.reload()
  await p.waitForSelector('[data-mode=dark].on')
  assert.equal(await color(), dark)
  await p.click('[data-mode=system]')
  assert.equal(await color(), light)
  await p.emulateMedia({ colorScheme: 'dark' })
  await p.waitForSelector('html[data-theme=dark]')
  await p.goBack()
  await p.waitForSelector('[data-act=open]')
  assert.equal(await color(), dark)
})

test('Header returns to the library from settings and the reader', async (t) => {
  const p = await fresh(t)
  await p.goto(url)
  await p.click('[data-id=regeln01]')
  await settings(p)
  await p.click('.home svg')
  await p.waitForSelector('[data-id=arven01]')
  await p.click('[data-id=regeln01]')
  await p.waitForSelector('#reader')
  await p.evaluate(() => window.scrollTo(0, 1500))
  // On a phone the logo gives way to the book's name, which opens the book page.
  await p.click('.book')
  await p.waitForSelector('.intro h2:text-is("Jenseits der Regeln")')
  assert.equal(await p.locator('[data-id=arven01]').count(), 0)
  await p.goBack()
  await p.waitForSelector('#reader')
  await p.click('.book')
  await p.click('[data-act=closeBook]')
  await p.waitForSelector('[data-id=arven01]')
  await p.click('[data-act=book][data-series="Jenseits der Regeln"]')
  await p.click('[data-id=regeln01]')
  await p.waitForFunction(() => window.scrollY > 1000, null, { timeout: 3000 })
})

test('Reading progress follows scrolling and restores with the chapter', async (t) => {
  const p = await fresh(t)
  await p.goto(url)
  const open = '[data-id=regeln01]'
  const progress = p.getByRole('progressbar', { name: 'Reading progress' })
  await p.click(open)
  assert.equal(await progress.innerText(), '0%')
  await p.evaluate(() =>
    window.scrollTo(0, Math.ceil((document.documentElement.scrollHeight - innerHeight) / 2)),
  )
  await p.getByText('50%').waitFor({ timeout: 3000 })
  await p.click('.book')
  assert.equal(await progress.count(), 0)
  await p.click(open)
  await p.getByText('50%').waitFor({ timeout: 3000 })
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await p.getByText('100%').waitFor({ timeout: 3000 })
  // Reaching the end marks the chapter as read even after scrolling back.
  await p.evaluate(() => window.scrollTo(0, 0))
  await p.getByText('0%').waitFor({ timeout: 3000 })
  await p.click('.book')
  await p.locator(open + ' .state', { hasText: '100%' }).waitFor({ timeout: 3000 })
})

test('Sync merges offline words and transfers reading position between devices', async (t) => {
  const mobile = await fresh(t),
    desktop = await fresh(t, 1280)
  let revision = 0,
    data = null,
    offline = false,
    conflict = false
  const secret = 'x'.repeat(64)
  for (const p of [mobile, desktop]) {
    await p.route('https://lernzimmer-xi.vercel.app/api/chapters', (route) => route.abort())
    await p.route('https://lernzimmer-xi.vercel.app/api/sync', async (route) => {
      const req = route.request()
      if (offline && p === mobile) return route.abort()
      if (req.headers().authorization !== 'Bearer ' + secret) return route.fulfill({ status: 401 })
      if (req.method() === 'PUT') {
        const body = req.postDataJSON()
        if (conflict) {
          conflict = false
          revision++
          data.words.third = { de: 'Wald', ru: 'forest' }
        }
        if (body.revision !== revision) return route.fulfill({ status: 409 })
        data = body.data
        revision++
      }
      return route.fulfill({ json: { revision, data } })
    })
    await p.goto(url)
  }
  async function connect(p) {
    await settings(p)
    await p.click('[data-act=enterKey]')
    await p.fill('[aria-label="Sync key"]', secret)
    await p.getByText('Connect', { exact: true }).click()
    await p.getByText('Synced', { exact: true }).waitFor()
    await p.click('[data-act=closeSet]')
  }
  async function add(p, de, ru) {
    await p.click('[data-tab=words]')
    await p.click('[data-wt=mine]')
    await p.fill('#nwDe', de)
    await p.fill('#nwRu', ru)
    await p.click('[data-act=addMine]')
  }
  await mobile.click('[data-id=regeln01]')
  await mobile.waitForSelector('#reader')
  await mobile.evaluate(() => window.scrollTo(0, 3200))
  assert.equal(await mobile.locator('#syncIcon.on').count(), 0)
  await connect(mobile)
  await mobile.waitForSelector('#syncIcon.on')
  assert.ok(data.read.pos.regeln01.index > 0)
  assert.equal(data.set, undefined)
  await connect(desktop)
  await desktop.click('[data-id=regeln01]')
  await desktop.waitForFunction(() => scrollY > 500)
  offline = true
  await add(mobile, 'Hund', 'dog')
  await settings(mobile)
  await mobile.getByText('Sync now').click()
  await mobile.getByText(/Sync failed/).waitFor()
  assert.equal(await mobile.locator('#syncIcon.on').count(), 0)
  await add(desktop, 'Katze', 'cat')
  await settings(desktop)
  await desktop.getByText('Sync now').click()
  await desktop.getByText('Synced', { exact: true }).waitFor()
  offline = false
  conflict = true
  await mobile.evaluate(() => window.dispatchEvent(new Event('online')))
  await mobile.getByText('Synced', { exact: true }).waitFor()
  assert.deepEqual(
    Object.values(data.words)
      .map((w) => w.de)
      .sort(),
    ['Hund', 'Katze', 'Wald'],
  )
  await mobile.click('[data-act=closeSet]')
  await mobile.getByText('forest', { exact: true }).waitFor()
})

test('Downloaded chapter renders its translations, updates live and survives offline reload', async (t) => {
  const p = await fresh(t, 390, false)
  let revision = 1
  const chapter = {
    id: 'stern',
    series: 'Nacht',
    num: 1,
    title: 'Sterne',
    genre: 'A2',
    sentences: [{ de: 'Ein Stern.', en: 'A star.' }],
    glossary: [{ de: 'Stern', en: 'star' }],
  }
  await p.route('https://lernzimmer-xi.vercel.app/api/sync', (route) =>
    route.fulfill({ json: { revision: 1, data: null } }),
  )
  await p.route('https://lernzimmer-xi.vercel.app/api/chapters*', (route) =>
    route.fulfill({
      json: route.request().url().includes('?') ? { chapter, revision } : [{ id: chapter.id, revision }],
    }),
  )
  const publicRequest = p.waitForRequest('https://lernzimmer-xi.vercel.app/api/chapters')
  await p.goto(url)
  assert.equal((await publicRequest).headers().authorization, undefined)
  await p.click('[data-id=stern]')
  await p.locator('#reader .w').last().click()
  await p.waitForSelector('#sheet.on')
  assert.equal(await p.locator('#sheet .ru').innerText(), 'star')
  await p.click('[data-act=sent]')
  assert.equal(await p.locator('#sheet .ru').innerText(), 'A star.')
  assert.deepEqual(await p.locator('#sheet .links a').allInnerTexts(), ['Google'])
  revision++
  chapter.title = 'Der Stern'
  chapter.sentences = [{ de: 'Ein heller Stern.', en: 'A bright star.' }]
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await p.waitForFunction(() => JSON.parse(localStorage['lz.chapter.stern']).revision === 2)
  // The open chapter shows the edit at once.
  await p.locator('#reader .s:has-text("heller")').waitFor()
  await p.getByText('Chapter updated').waitFor()
  assert.match(await p.locator('.book small').innerText(), /Der Stern$/)
  await p.click('.book')
  await p.waitForSelector('[data-id=stern] .t:text-is("Der Stern")')
  await p.route('https://lernzimmer-xi.vercel.app/**', (route) => route.abort())
  await p.reload()
  await p.waitForSelector('[data-id=stern] .t:text-is("Der Stern")')
})

test('Chapters show their book cover unless they have their own, and keep it offline', async (t) => {
  const p = await fresh(t)
  const book = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg"/>')
  const own = 'data:image/png;base64,iVBORw0KGgo='
  let list = { books: [{ book: 'regeln', hash: 'b1' }], own: [], chapters: [] }
  await p.route('https://lernzimmer-xi.vercel.app/api/covers*', (route) => {
    const q = new URL(route.request().url()).searchParams
    route.fulfill({ json: q.has('book') ? { image: book } : q.has('chapter') ? { image: own } : list })
  })
  await p.goto(url)
  await p.waitForFunction(() => JSON.parse(localStorage['lz.covers'] ?? '{}')['book:regeln'])
  await p.click('[data-id=regeln01]')
  await p.waitForSelector('#reader')
  assert.equal(await p.locator('.cbar .book img').first().getAttribute('src'), book)
  list = { ...list, own: [{ chapter: 'regeln01', hash: 'c1' }] }
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await p.waitForFunction(
    (own) => document.querySelector('.cbar .book img')?.getAttribute('src') === own,
    own,
  )
  list = { ...list, own: [] }
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await p.waitForFunction(
    (book) => document.querySelector('.cbar .book img')?.getAttribute('src') === book,
    book,
  )
  await p.route('https://lernzimmer-xi.vercel.app/**', (route) => route.abort())
  await p.reload()
  await p.waitForSelector('#reader')
  assert.equal(await p.locator('.cbar .book img').first().getAttribute('src'), book)
})

test('Unpublishing clears the open chapter and cache without removing other books', async (t) => {
  const p = await fresh(t)
  await p.goto(url)
  await p.click('[data-id=regeln01]')
  await p.waitForSelector('#reader')
  await p.route('https://lernzimmer-xi.vercel.app/api/chapters', (route) =>
    route.fulfill({ json: [{ id: 'arven01', revision: 1 }] }),
  )
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await p.waitForSelector('[data-id=arven01]')
  assert.equal(await p.locator('[data-id=regeln01]').count(), 0)
  assert.equal(await p.evaluate(() => localStorage.getItem('lz.chapter.regeln01')), null)
})

// A camera picture of the QR code as a Y4M video for Chrome's fake camera.
async function cameraFile(d, size) {
  const w = 640,
    h = 480,
    px = 10,
    left = (w - size * px) / 2,
    top = (h - size * px) / 2
  const y = Buffer.alloc(w * h, 255)
  for (const [, mx, my] of d.matchAll(/M(\d+) (\d+)/g))
    for (let r = 0; r < px; r++)
      y.fill(
        0,
        (top + my * px + r) * w + left + mx * px,
        (top + my * px + r) * w + left + (+mx + 1) * px,
      )
  const uv = Buffer.alloc((w * h) / 2, 128)
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, uv])
  const file = join(await mkdtemp(join(tmpdir(), 'lz-')), 'qr.y4m')
  await writeFile(
    file,
    Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]),
  )
  return file
}

test('A sync QR code connects another device by scanning it in the app or opening its link', async (t) => {
  const secret = 'q'.repeat(64)
  const serve = (p) =>
    p.route('https://lernzimmer-xi.vercel.app/api/sync', (route) =>
      route.request().headers().authorization === 'Bearer ' + secret
        ? route.fulfill({ json: { revision: 1, data: null } })
        : route.fulfill({ status: 401 }),
    )
  const phone = await fresh(t)
  await phone.addInitScript((k) => localStorage.setItem('lz.sync.key', k), secret)
  await serve(phone)
  await phone.goto(url)
  await settings(phone)
  await phone.click('[data-act=qr]')
  const path = phone.locator('.qr path')
  const d = await path.getAttribute('d')
  const size = Number((await phone.locator('.qr svg').getAttribute('viewBox')).split(' ')[2])

  const camera = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    headless: true,
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--use-file-for-fake-video-capture=' + (await cameraFile(d, size)),
    ],
  })
  t.after(() => camera.close())
  const context = await camera.newContext({ viewport: { width: 390, height: 844 } })
  await context.grantPermissions(['camera'])
  const laptop = await context.newPage()
  // Scan as iOS does, without BarcodeDetector.
  await laptop.addInitScript(() => delete window.BarcodeDetector)
  await laptop.route('https://lernzimmer-xi.vercel.app/api/c*', (route) => route.abort())
  await serve(laptop)
  await laptop.goto(url)
  await settings(laptop)
  await laptop.click('[data-act=scan]')
  await laptop.waitForSelector('[data-act=qr]', { timeout: 10000 })
  assert.equal(await laptop.evaluate(() => localStorage.getItem('lz.sync.key')), secret)

  const tablet = await fresh(t)
  await serve(tablet)
  let asked = ''
  tablet.on('dialog', (dialog) => {
    asked = dialog.message()
    void dialog.accept()
  })
  await tablet.goto(url + '#sync=' + secret)
  await tablet.waitForFunction((k) => localStorage.getItem('lz.sync.key') === k, secret)
  assert.match(asked, /Connect this device/)
  assert.ok(!(await tablet.evaluate(() => location.href)).includes(secret))
})

test('Locking an idle phone cannot move the desktop reader', async (t) => {
  const desktop = await fresh(t, 1280),
    phone = await fresh(t)
  let data = null,
    revision = 0
  for (const p of [desktop, phone]) {
    await p.addInitScript(() => localStorage.setItem('lz.sync.key', 'x'.repeat(64)))
    await p.route('https://lernzimmer-xi.vercel.app/api/sync', async (route) => {
      if (route.request().method() === 'PUT') {
        data = route.request().postDataJSON().data
        revision++
      }
      await route.fulfill({ json: { revision, data } })
    })
    await p.goto(url)
    await p.waitForFunction(() => localStorage.getItem('lz.sync.base'))
    await p.click('[data-id=regeln01]')
    await p.waitForSelector('#reader')
    if (p === desktop) {
      await p.evaluate(() =>
        scrollTo(0, Math.ceil(0.07 * (document.documentElement.scrollHeight - innerHeight))),
      )
      await p.waitForFunction(() => JSON.parse(localStorage['lz.sync.base']).read.pos.regeln01)
    }
  }
  const bookmark = data.read.pos.regeln01
  const y = await desktop.evaluate(() => scrollY)
  assert.ok(await phone.evaluate(() => scrollY > 0))
  await phone.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    scrollTo(0, 0.43 * (document.documentElement.scrollHeight - innerHeight))
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pagehide'))
  })
  await phone.waitForTimeout(350)
  assert.deepEqual(
    await phone.evaluate(() => JSON.parse(localStorage['lz.arven.read']).pos.regeln01),
    bookmark,
  )
  // A different device subsequently saves a genuine new position.
  data.read.pos.regeln01 = { index: 100, offset: 0, start: false }
  revision++
  await desktop.evaluate(() => window.dispatchEvent(new Event('online')))
  await desktop.waitForFunction(
    () => JSON.parse(localStorage['lz.sync.base']).read.pos.regeln01.index === 100,
  )
  assert.equal(await desktop.evaluate(() => scrollY), y)
  await phone.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await phone.waitForFunction(
    () => JSON.parse(localStorage['lz.sync.base']).read.pos.regeln01.index === 100,
  )
  await phone.waitForFunction(
    () => Math.abs(document.querySelector('.s[data-i="100"]').getBoundingClientRect().top) < 150,
  )
  // The desktop stops midway through a long sentence while the phone sleeps.
  await phone.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const marker = await desktop.evaluate(() => {
    const words = [...document.querySelectorAll('.s[data-i="85"] .w')]
    const top = document.querySelector('.top').getBoundingClientRect().bottom + 8
    scrollBy(0, words[52].getBoundingClientRect().top - top)
    return words.findIndex((w) => w.getBoundingClientRect().top >= top - 1)
  })
  assert.ok(marker > 0)
  await desktop.waitForFunction(
    () => JSON.parse(localStorage['lz.sync.base']).read.pos.regeln01.index === 85,
  )
  await phone.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await phone.waitForFunction(
    () => JSON.parse(localStorage['lz.sync.base']).read.pos.regeln01.index === 85,
  )
  const distance = await phone.evaluate((i) => {
    const word = document.querySelectorAll('.s[data-i="85"] .w')[i]
    return (
      word.getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().bottom
    )
  }, marker)
  assert.ok(Math.abs(distance - 8) < 2, 'Word offset below tabs: ' + distance)
})
test('The address shows the screen and a reload keeps it', async (t) => {
  const p = await fresh(t, 1466)
  await p.addInitScript(() => {
    const chapter = {
      id: 'regeln02',
      series: 'Jenseits der Regeln',
      title: 'Zwei',
      num: 2,
      genre: 'A2',
      sentences: [{ de: 'Zwei Sätze.', en: 'Two sentences.' }],
      words: [{ t: 'Zwei', items: [{ de: 'zwei', en: 'two' }] }],
    }
    localStorage.setItem('lz.chapter.regeln02', JSON.stringify({ revision: 1, chapter }))
  })
  const hash = () => p.evaluate(() => location.hash)
  await p.goto(url)
  await p.click('[data-id=regeln01]')
  assert.equal(await hash(), '#/read/regeln01')
  await part(p, 'voc')
  assert.equal(await hash(), '#/read/regeln01?view=words')
  // The next chapter opens on the same part.
  await p.click('.chnav button:has-text("Chapter 2")')
  await p.waitForFunction(() => location.hash === '#/read/regeln02?view=words')
  await p.reload()
  await p.waitForSelector('.wl')
  assert.equal(await hash(), '#/read/regeln02?view=words')
  await p.goBack()
  await p.waitForFunction(() => location.hash === '#/read/regeln01?view=words')
  await p.click('[data-act=book]')
  assert.equal(await hash(), '#/book/Jenseits%20der%20Regeln')

  await p.click('[data-tab=words]')
  assert.equal(await hash(), '#/words')
  await p.click('[data-wt=practised]')
  await p.click('[data-f=hard]')
  assert.equal(await hash(), '#/words?view=practised&filter=hard')
  await p.reload()
  await p.waitForSelector('[data-f=hard].on')
  // A reload adds no history steps.
  await p.goBack()
  await p.waitForFunction(() => location.hash === '#/words')
  await p.goForward()
  await p.waitForSelector('[data-f=hard].on')

  await p.click('[data-tab=dict]')
  await p.fill('#dq', 'Zeile')
  await p.waitForFunction(() => location.hash === '#/dictionary?q=Zeile')
  await settings(p)
  assert.equal(await hash(), '#/dictionary?q=Zeile&settings')
  await p.reload()
  assert.equal(await hash(), '#/dictionary?q=Zeile&settings')
  await p.waitForSelector('[data-act=closeSet]')
  await p.goBack()
  await p.waitForSelector('#dq')
  assert.equal(await p.locator('#dq').inputValue(), 'Zeile')
})
test('A link opens its screen with the library behind it', async (t) => {
  const p = await fresh(t)
  await p.goto(url + '#/words?view=mine')
  await p.waitForSelector('#nwDe')
  await p.goBack()
  await p.waitForSelector('[data-id=regeln01]')
  assert.equal(await p.evaluate(() => location.hash), '#/')
  // Editing the address moves there too.
  await p.evaluate(() => (location.hash = '#/read/regeln01'))
  await p.waitForSelector('#reader')
})
test('New words are met first and typed later; Replace counts no answer', async (t) => {
  const p = await fresh(t)
  await p.addInitScript(() => {
    if (localStorage.getItem('lz.arven.vprog')) return
    const day = Math.floor(Date.now() / 864e5)
    localStorage.setItem(
      'lz.arven.vprog',
      JSON.stringify({ 'arven-wecker': [3, day, 0, day - 5, 3, 1] }),
    )
    localStorage.setItem(
      'lz.arven.vset',
      JSON.stringify({ off: [], perDay: 15, typing: true, mix: 'order', len: 3 }),
    )
  })
  await p.goto(url + '#/words')
  await p.click('[data-act=startS]')
  const prompt = () => p.locator('.tcard .prompt').innerText()
  const done = () => p.locator('.prog span').innerText()
  const prog = async () => JSON.parse(await p.evaluate(() => localStorage['lz.arven.vprog']))
  // A review asks for the German word: a wrong one is just Continue, and counts as wrong.
  assert.equal(await prompt(), 'alarm clock')
  await p.fill('#ans', 'xyz')
  await p.click('[data-act=check]')
  assert.equal(await p.locator('[data-r]').count(), 0)
  await p.click('[data-act=cont]')
  assert.equal(await done(), '1/3')
  assert.equal((await prog())['arven-wecker'][5], -1)
  // A new word shows its translation at once; Continue counts nothing.
  const first = await p.locator('.ruback').innerText()
  await p.click('[data-act=met]')
  assert.equal(await done(), '1/3')
  // Replace puts a new word after the other new words.
  await p.click('[data-act=replace]')
  assert.equal(JSON.parse(await p.evaluate(() => localStorage['lz.arven.vset'])).later.length, 1)
  await p.click('[data-act=met]')
  // Then the met words are typed in German.
  assert.equal(await prompt(), first)
  assert.equal(await p.locator('[data-act=met]').count(), 0)
})
test('Replace on a word to answer counts as a wrong answer', async (t) => {
  const p = await fresh(t)
  await p.addInitScript(() => {
    if (localStorage.getItem('lz.arven.vprog')) return
    const day = Math.floor(Date.now() / 864e5)
    localStorage.setItem(
      'lz.arven.vprog',
      JSON.stringify({ 'arven-wecker': [3, day, 0, day - 5, 3, 2] }),
    )
    localStorage.setItem(
      'lz.arven.vset',
      JSON.stringify({ off: [], perDay: 15, typing: true, mix: 'order', len: 3 }),
    )
  })
  await p.goto(url + '#/words')
  await p.click('[data-act=startS]')
  assert.equal(await p.locator('.tcard .prompt').innerText(), 'alarm clock')
  await p.click('[data-act=replace]')
  assert.equal(await p.locator('.prog span').innerText(), '1/3')
  const prog = JSON.parse(await p.evaluate(() => localStorage['lz.arven.vprog']))
  assert.equal(prog['arven-wecker'][5], -1)
  // Another word takes its place.
  await p.waitForSelector('[data-act=met]')
})
test("I don't know first puts a word four cards on, then counts; a wrong answer takes it out", async (t) => {
  const p = await fresh(t)
  await p.addInitScript(() => {
    if (localStorage.getItem('lz.arven.vprog')) return
    const day = Math.floor(Date.now() / 864e5)
    localStorage.setItem(
      'lz.arven.vprog',
      JSON.stringify({
        'arven-wecker': [3, day, 0, day - 5, 3, 2],
        'arven-kiste': [3, day, 0, day - 5, 3, 2],
      }),
    )
    localStorage.setItem(
      'lz.arven.vset',
      JSON.stringify({ off: [], perLesson: 3, typing: true, mix: 'order', len: 8 }),
    )
  })
  await p.goto(url + '#/words')
  await p.click('[data-act=startS]')
  const asked = []
  while (!(await p.isVisible('.end'))) {
    if (await p.isVisible('[data-act=met]')) {
      await p.click('[data-act=met]')
      continue
    }
    const q = await p.locator('.tcard .prompt').innerText()
    asked.push(q)
    if (q === 'alarm clock') {
      await p.click('[data-act=dunno]')
      await p.click('[data-act=cont]')
      // The first I don't know counts nothing; the word just comes back four cards later.
      const s = JSON.parse(await p.evaluate(() => localStorage['lz.arven.vprog']))['arven-wecker']
      if (asked.filter((x) => x === q).length === 1) assert.equal(s[5], 2)
      continue
    } else {
      await p.fill('.entry input', 'falsch')
      await p.click('[data-act=check]')
    }
    await p.click('[data-act=cont]')
  }
  // I don't know twice: back once only. A wrong answer: never back.
  assert.equal(asked.filter((q) => q === 'alarm clock').length, 2)
  assert.equal(asked.filter((q) => q === 'crate').length, 1)
  const prog = JSON.parse(await p.evaluate(() => localStorage['lz.arven.vprog']))
  // I don't know counts only the second time: one mistake each.
  assert.equal(prog['arven-wecker'][5], -1)
  assert.equal(prog['arven-kiste'][5], -1)
  assert.ok(prog['arven-wecker'][5] < 0 && prog['arven-kiste'][5] < 0)
})
test('Meeting and answering alternate, and a met word is asked four cards later', async (t) => {
  const p = await fresh(t)
  await p.goto(url + '#/words')
  await p.click('[data-act=startS]')
  const kinds = []
  for (let i = 0; i < 7; i++) {
    if (await p.isVisible('[data-act=met]')) {
      kinds.push('m')
      await p.click('[data-act=met]')
    } else {
      kinds.push('a')
      await p.click('[data-act=dunno]')
      await p.click('[data-act=cont]')
    }
  }
  // Nothing to review yet: four words are met before the first one is asked, then they alternate.
  assert.equal(kinds.join(''), 'mmmmama')
})
test('Words answered wrong last time are met again', async (t) => {
  const p = await fresh(t)
  await p.addInitScript(() => {
    if (localStorage.getItem('lz.arven.vprog')) return
    const day = Math.floor(Date.now() / 864e5)
    localStorage.setItem(
      'lz.arven.vprog',
      JSON.stringify({ 'arven-wecker': [1, day, 1, day - 5, 3, -1] }),
    )
    localStorage.setItem(
      'lz.arven.vset',
      JSON.stringify({ off: [], perLesson: 3, typing: true, mix: 'order', len: 3 }),
    )
  })
  await p.goto(url + '#/words')
  await p.click('[data-act=startS]')
  await p.waitForSelector('[data-act=met]')
  assert.match(await p.locator('.tcard .prompt').innerText(), /Wecker/)
  assert.equal(await p.locator('.chip.missed').innerText(), 'missed last time')
  assert.match(await p.locator('.prog span').innerText(), /^0\//)
})
test('A lesson has at most its number of new words', async (t) => {
  const p = await fresh(t)
  await p.goto(url + '#/words')
  await p.click('.opt:has-text("New words per lesson") button:text-is("3")')
  await p.click('[data-act=startS]')
  let met = 0
  while (!(await p.isVisible('.end'))) {
    if (await p.isVisible('[data-act=met]')) {
      await p.click('[data-act=met]')
      met++
    } else {
      await p.fill('#ans', 'x')
      await p.click('[data-act=check]')
      await p.click('[data-act=cont]')
    }
  }
  assert.equal(met, 3)
})

test('A reader choice takes two steps, is saved once with sync and shows the answer', async (t) => {
  const p = await fresh(t, 390, false)
  const chapter = {
    id: 'tuer',
    book: 'nacht',
    series: 'Nacht',
    num: 1,
    title: 'Die Tür',
    genre: 'A2',
    sentences: [
      {
        de: 'Lena steht vor der Tür.',
        en: 'Lena stands at the door.',
        choice: {
          id: 'door',
          de: 'Was macht Lena?',
          en: 'What does Lena do?',
          options: [
            { id: 'open', de: 'Sie öffnet die Tür.', en: 'She opens the door.' },
            { id: 'wait', de: 'Sie wartet.', en: 'She waits.' },
          ],
        },
      },
      { de: 'Es ist kalt.', en: 'It is cold.' },
    ],
  }
  let answers = []
  const posted = []
  await p.route('https://lernzimmer-xi.vercel.app/api/sync', (route) =>
    route.fulfill({ json: { revision: 1, data: null } }),
  )
  await p.route('https://lernzimmer-xi.vercel.app/api/chapters*', (route) =>
    route.fulfill({
      json: route.request().url().includes('?')
        ? { chapter, revision: 1 }
        : [{ id: chapter.id, revision: 1 }],
    }),
  )
  await p.route('https://lernzimmer-xi.vercel.app/api/choices', async (route) => {
    const req = route.request()
    if (req.method() === 'GET') return route.fulfill({ json: answers })
    const body = req.postDataJSON()
    posted.push({ ...body, auth: req.headers().authorization })
    answers = [body]
    return route.fulfill({ status: 201, json: body })
  })
  await p.goto(url)
  await p.click('[data-id=tuer]')
  const card = p.locator('.choice-card')
  await card.waitFor()
  // The choice follows its sentence, before the next one.
  assert.equal(
    await p.evaluate(
      () =>
        document.querySelector('.choice-card').previousElementSibling.textContent.trim() ===
        'Lena steht vor der Tür.',
    ),
    true,
  )
  // Without sync the options show and translate, but cannot be picked.
  assert.equal(await card.locator('.option').count(), 2)
  await card.locator('[data-option=open]').click()
  assert.equal(await card.locator('.option.picked').count(), 0)
  await card.locator('[data-act=choiceSettings]').click()
  await p.waitForSelector('.key, [data-act=enterKey]')
  await p.click('[data-act=enterKey]')
  await p.fill('.key', 'k'.repeat(40))
  await p.click('.keyrow button:text-is("Connect")')
  await p.waitForFunction(() => localStorage['lz.sync.key'])
  await p.goBack()
  await p.waitForSelector('#reader')

  // The options stand in the chapter. The first tap picks one, without a translation.
  assert.equal(await card.locator('.option').count(), 2)
  assert.equal(await card.locator('.option .muted').count(), 0)
  await card.locator('[data-option=open] .cs').click()
  await card.locator('.option.picked[data-option=open]').waitFor()
  assert.equal(await p.locator('#sheet.on').count(), 0)
  assert.equal(posted.length, 0)
  // On the picked option a tap on a word translates it.
  await card.locator('[data-option=open] .w').last().click()
  await p.waitForSelector('#sheet.on')
  await p.click('[data-act=sent]')
  assert.equal(await p.locator('#sheet .ru').innerText(), 'She opens the door.')
  // The whole option is highlighted like a story sentence.
  await p.waitForFunction(() => {
    const el = document.querySelector('[data-option=open] .cs')
    return el.classList.contains('son') && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'
  })
  // Another option is picked by its first tap; the sheet closes.
  await card.locator('[data-option=wait]').click()
  await card.locator('.option.picked[data-option=wait]').waitFor()
  await p.locator('#sheet.on').waitFor({ state: 'hidden' })
  await card.locator('[data-act=confirmChoice]').click()
  assert.deepEqual(posted, [
    { chapter: 'tuer', choice: 'door', option: 'wait', auth: 'Bearer ' + 'k'.repeat(40) },
  ])
  await card.locator('.choice-a .cs[data-de="Sie wartet."]').waitFor()
  assert.equal(await card.locator('.option').count(), 0)

  // Kept offline; a reset on the server offers the choice again.
  await p.route('https://lernzimmer-xi.vercel.app/**', (route) => route.abort())
  await p.reload()
  await card.locator('.choice-a .cs[data-de="Sie wartet."]').waitFor()
  await p.unrouteAll()
  await p.route('https://lernzimmer-xi.vercel.app/api/sync', (route) =>
    route.fulfill({ json: { revision: 1, data: null } }),
  )
  await p.route('https://lernzimmer-xi.vercel.app/api/chapters*', (route) => route.abort())
  await p.route('https://lernzimmer-xi.vercel.app/api/covers*', (route) => route.abort())
  await p.route('https://lernzimmer-xi.vercel.app/api/choices', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] })
    posted.push(route.request().postDataJSON())
    route.fulfill({ status: 409, json: { error: 'Already chosen', option: 'wait' } })
  })
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await card.locator('[data-option=open]').waitFor()

  // Another device answered first: its answer is shown.
  await card.locator('[data-option=open]').click()
  await card.locator('[data-act=confirmChoice]').click()
  await card.locator('.choice-a .cs[data-de="Sie wartet."]').waitFor()
})

test('A blocking choice hides the rest until answered and the continuation arrives live', async (t) => {
  const p = await fresh(t, 390, false)
  let revision = 1
  const chapter = {
    id: 'wald',
    book: 'wald',
    series: 'Wald',
    num: 1,
    title: 'Der Weg',
    genre: 'A2',
    unfinished: true,
    sentences: [
      {
        de: 'Der Weg teilt sich.',
        en: 'The path splits.',
        choice: {
          id: 'weg',
          de: 'Wohin geht Mia?',
          en: 'Where does Mia go?',
          blocks: true,
          waiting: { de: 'Der Wald wird geladen…', en: 'Loading the forest…' },
          options: [
            { id: 'links', de: 'Nach links.', en: 'To the left.' },
            { id: 'rechts', de: 'Nach rechts.', en: 'To the right.' },
          ],
        },
      },
      { de: 'Geheimer Satz.', en: 'Secret sentence.' },
    ],
  }
  let answers = [],
    gets = 0
  await p.clock.install()
  await p.addInitScript(() => localStorage.setItem('lz.sync.key', 'k'.repeat(40)))
  await p.route('https://lernzimmer-xi.vercel.app/api/sync', (route) =>
    route.fulfill({ json: { revision: 1, data: null } }),
  )
  await p.route('https://lernzimmer-xi.vercel.app/api/chapters*', (route) =>
    route.fulfill({
      json: route.request().url().includes('?') ? { chapter, revision } : [{ id: chapter.id, revision }],
    }),
  )
  await p.route('https://lernzimmer-xi.vercel.app/api/choices', async (route) => {
    const req = route.request()
    if (req.method() === 'GET') {
      gets++
      return route.fulfill({ json: answers })
    }
    answers = [req.postDataJSON()]
    return route.fulfill({ status: 201, json: answers[0] })
  })
  await p.goto(url)
  await p.locator('[data-id=wald] [data-hint=unfinished]').waitFor()
  await p.click('[data-id=wald]')
  const card = p.locator('.choice-card')
  await card.locator('.choice-head .cs[data-de="Wohin geht Mia?"]').waitFor()
  assert.equal(await p.locator('#reader .s:has-text("Geheimer")').count(), 0)
  await p.locator('#reader .hint:text-is("The story continues after your choice.")').waitFor()
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await p.waitForTimeout(400)
  assert.notEqual(
    await p.evaluate(() => JSON.parse(localStorage['lz.arven.read'] ?? '{}').seen?.wald),
    2,
  )

  // The writer trims the chapter to end at the choice; the open reader follows.
  revision++
  chapter.sentences = chapter.sentences.slice(0, 1)
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await p.getByText('Chapter updated').waitFor()

  await card.locator('[data-option=links]').click()
  await card.locator('[data-act=confirmChoice]').waitFor()
  assert.equal(await card.locator('.choice-confirm p').count(), 0)
  await card.locator('[data-act=confirmChoice]').click()
  await card.locator('.choice-a').waitFor()
  await p.locator('#reader [data-hint=unfinished]:text-is("Fortsetzung folgt…")').waitFor()
  const status = card.locator('.choice-status')
  await status.locator('.cs[data-de="Der Wald wird geladen…"]').waitFor()
  assert.match(await status.getAttribute('class'), /working/)
  // No English line: the translation opens on tap, as in the story.
  assert.equal(await status.locator('.muted').count(), 0)
  await status.locator('.w').first().click()
  await p.waitForSelector('#sheet.on')
  await p.click('[data-act=sent]')
  assert.equal(await p.locator('#sheet .ru').innerText(), 'Loading the forest…')

  // The writer reports progress for this answer.
  answers = [
    {
      ...answers[0],
      status: {
        de: 'Die Bäume wachsen…',
        en: 'Growing trees…',
        state: 'working',
        glossary: [{ de: 'wachsen', en: 'to grow', forms: ['wächst'] }],
      },
    },
  ]
  await p.clock.runFor(11000)
  await status.locator('.cs[data-de="Die Bäume wachsen…"]').waitFor()
  // Its words translate from the glossary that came with it.
  await status.locator('.w:text-is("wachsen")').click()
  await p.waitForSelector('#sheet.on')
  assert.equal(await p.locator('#sheet .ru').innerText(), 'to grow')

  // A hidden page sends nothing; coming back checks at once.
  await p.evaluate(() => Object.defineProperty(document, 'hidden', { value: true, configurable: true }))
  gets = 0
  await p.clock.runFor(35000)
  assert.equal(gets, 0)
  await p.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await p.waitForFunction(() => true)
  await new Promise((r) => setTimeout(r, 300))
  assert.ok(gets >= 1)

  // The writer continues the chapter after the answer, with the final message in the
  // same revision: both appear at once and the progress message is gone.
  revision++
  delete chapter.unfinished
  chapter.sentences[0].choice.result = {
    de: 'Der Wald ist verflucht.',
    en: 'The forest is cursed.',
    state: 'failure',
  }
  chapter.sentences = [...chapter.sentences, { de: 'Mia geht nach links.', en: 'Mia goes left.' }]
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await p.locator('#reader .s:has-text("nach links")').waitFor()
  assert.equal(
    await card.locator('.choice-status.failure:has-text("Der Wald ist verflucht.")').count(),
    1,
  )
  assert.equal(await card.locator('.choice-status.working').count(), 0)
  await p.getByText('The story continues', { exact: true }).waitFor()
  await p.locator('#reader .hint:text-is("Ende von Chapter 1")').waitFor()
})
