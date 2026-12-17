#!/usr/bin/env python3
"""Распаковка готового Deutsch.html обратно в исходники (data/*, build/template.html).
Использование: python3 unpack.py Deutsch.html <папка_проекта>
После этого: добавить новый текст в data/ и data/texts.json, затем python3 build/build.py."""
import json, re, sys, os
src, root = sys.argv[1], sys.argv[2]
html = open(src, encoding='utf-8').read()
os.makedirs(os.path.join(root, 'data'), exist_ok=True); os.makedirs(os.path.join(root, 'build'), exist_ok=True)
m = re.search(r'const DATA = (\{.*?\});\n', html, re.S)
data = json.loads(m.group(1).replace('<\\/', '</'))
tpl = html[:m.start(1)] + '/*__DATA__*/null' + html[m.end(1):]
tpl = re.sub(r'(@font-face\{[^\n]*\}\n)+', '/*__FONTS__*/', tpl, count=1)
tpl = re.sub(r'const APP_VERSION = "[^"]*";', 'const APP_VERSION = "__VERSION__";', tpl)
open(os.path.join(root, 'build', 'template.html'), 'w', encoding='utf-8').write(tpl)
D = lambda f: os.path.join(root, 'data', f)
manifest = []
for t in data['texts']:
    lines = [f"@ {t['series']} | {t['title']}"]
    for sc in t['scenes']:
        lines += ['', f"# {sc['h']}"]
        first = True
        for para in sc['paras']:
            if not first: lines.append('')
            first = False
            for i in para:
                s = t['sents'][i]
                prefix = ''
                if 'panel' in s:
                    prefix = '[system] ' if s['panel'] == 'message' else f"[system {s['panel']}] "
                lines += [prefix + s['de'], '= ' + s['ru']] + [f'+ {a} = {b}' for a, b in s.get('ph', [])]
    open(D(t['id'] + '.txt'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    ex = []
    for e in t.get('ex', []):
        ex.append('## ' + e['t'])
        if e.get('note'): ex.append('? ' + e['note'])
        for tp in e.get('topics', []): ex.append('! ' + tp)
        if e.get('box'): ex.append('[Kasten] ' + e['box'])
        for it in e['items']:
            q = (it['n'] + ' ' if it['n'] else '') + it['q']
            ex.append(q + ' || ' + it['a'] + (' @@ ' + it['f'] if it.get('f') else ''))
        ex.append('')
    for w in t.get('words', []):
        ex.append('## W. ' + w['t']); ex += ['- ' + a + ' — ' + b for a, b in w['items']]; ex.append('')
    exf = 'ex_' + t['id'] + '.txt'
    open(D(exf), 'w', encoding='utf-8').write('\n'.join(ex))
    manifest.append(dict(id=t['id'], file=t['id'] + '.txt', ex=exf, num=t['num'], genre=t.get('genre', '')))
json.dump(manifest, open(D('texts.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
forms = {}
for f, i in data['gloss']['f'].items(): forms.setdefault(i, []).append(f)
gl = ['# Общий глоссарий: ЛЕММА: формы = перевод']
for i, (head, ru) in enumerate(data['gloss']['e']):
    gl.append(f"{head}: {', '.join(forms.get(i, []))} = {ru}")
open(D('gloss01.txt'), 'w', encoding='utf-8').write('\n'.join(gl) + '\n')
json.dump(data['vocab'], open(D('vocab.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('unpacked', len(data['texts']), 'texts; gloss', len(data['gloss']['e']))
