import { readFileSync as read, writeFileSync as write, copyFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const asset = (file) => read('dist/' + file, 'utf8')
const script = asset('app.js').replace(/<\/script/gi, '<\\/script')
const html = asset('index.html')
  .replace(/<link [^>]*href="\.\/[^"]+\.css"[^>]*>/g, () => '<style>' + asset('index.css') + '</style>')
  .replace(/<script [^>]*src="\.\/app.js"><\/script>/, '')
  .replace('</body>', () => '<script type="module">' + script + '</script></body>')
  .replace(/^[ \t]+$/gm, '')
if (!html.includes('<style>') || !html.includes(script) || html.includes('src="./app.js"'))
  throw Error('Unexpected Vite output')
const hash = createHash('sha256').update(html).update(asset('sw.js'))
for (const file of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) {
  hash.update(read('dist/' + file))
  copyFileSync('dist/' + file, file)
}
mkdirSync('src/dist', { recursive: true })
for (const path of ['index.html', 'src/dist/Deutsch.html', 'dist/index.html']) write(path, html)
const worker = asset('sw.js').replace('__BUILD__', hash.digest('hex').slice(0, 16))
write('sw.js', worker)
write('dist/sw.js', worker)
