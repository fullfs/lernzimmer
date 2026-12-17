#!/usr/bin/env python3
"""Сборка офлайн-приложения Deutsch.html из файлов в app/data.

Тексты:      data/<id>.txt  (формат: '@ Серия | Название', '# Сцена', строка DE, '= RU', '+ фраза = перевод')
Глоссарий:   data/gloss*.txt (ЛЕММА[: формы] = перевод), общий для всех текстов
Упражнения:  data/ex<NN>.txt ('## Заголовок', 'вопрос || ответ [@@ поиск в тексте]', '? инструкция', '! тема', '[Kasten] …', '- слово — перевод')
Словарь:     data/vocab.json
"""
import json, re, base64, sys, os, datetime
sys.path.insert(0, os.path.dirname(__file__))
from gloss import parse_gloss

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = lambda *p: os.path.join(ROOT, 'data', *p)
B = lambda *p: os.path.join(ROOT, 'build', *p)

# Список текстов приложения — data/texts.json: [{"id","file","ex","num"}], порядок = порядок в приложении
TEXTS = json.load(open(D('texts.json'), encoding='utf-8'))


def parse_text(path):
    t = dict(title='', series='', scenes=[], sents=[])
    scene = None; para = None
    for raw in open(path, encoding='utf-8'):
        line = raw.rstrip('\n')
        if line.startswith('@ '):
            ser, title = [x.strip() for x in line[2:].split('|', 1)]
            t['series'], t['title'] = ser, title
        elif line == '#' or line.startswith('# '):
            scene = dict(h=line[2:].strip(), paras=[]); t['scenes'].append(scene); para = None
        elif not line.strip():
            para = None
        elif line.startswith('= '):
            t['sents'][-1]['ru'] = line[2:].strip()
        elif line.startswith('+ '):
            body = line[2:]
            de, ru = body.split(' = ', 1)
            t['sents'][-1].setdefault('ph', []).append([de.strip(), ru.strip()])
        else:
            tag = re.match(r'^\[system(?: (title|success|warning|headline|emphasis|choice|caution|progress|stat|low|footer|detail|alert))?\] (.+)$', line)
            if para and bool(tag) != ('panel' in t['sents'][para[0]]):
                para = None
            if para is None:
                para = []; scene['paras'].append(para)
            para.append(len(t['sents']))
            sent = dict(de=line.strip())
            if tag:
                sent.update(panel=tag[1] or 'message', de=tag[2].strip())
            t['sents'].append(sent)
    for s in t['sents']:
        assert 'ru' in s, s
    return t


def parse_ex(path):
    exs = []; words = []; cur = None
    for raw in open(path, encoding='utf-8'):
        line = raw.rstrip('\n')
        if not line.strip():
            continue
        if line.startswith('## W. '):
            cur = dict(t=line[6:].strip(), items=[]); words.append(cur); continue
        if line.startswith('## '):
            cur = dict(t=line[3:].strip(), items=[]); exs.append(cur); continue
        if line.startswith('? '):
            cur['note'] = line[2:].strip(); continue
        if line.startswith('! '):
            cur.setdefault('topics', []).append(line[2:].strip()); continue
        if line.startswith('[Kasten] '):
            cur['box'] = line[9:].strip(); continue
        if line.startswith('- '):
            de, ru = line[2:].split(' — ', 1)
            cur['items'].append([de.strip(), ru.strip()]); continue
        q, a = line.split(' || ', 1)
        find = None
        if ' @@ ' in a:
            a, find = a.split(' @@ ', 1)
        m = re.match(r'^(\d+\.|[a-z]\))\s*(.*)$', q)
        n, q = (m.group(1), m.group(2)) if m else ('', q)
        it = dict(n=n, q=q.strip(), a=a.strip())
        if find: it['f'] = find.strip()
        cur['items'].append(it)
    return exs, words


def main():
    texts = []
    for spec in TEXTS:
        t = parse_text(D(spec['file']))
        t['id'] = spec['id']; t['num'] = spec['num']
        if spec.get('genre'): t['genre'] = spec['genre']
        if spec.get('ex'):
            t['ex'], t['words'] = parse_ex(D(spec['ex']))
        texts.append(t)

    # общий глоссарий
    gpath = D('_gloss_all.txt')
    with open(gpath, 'w', encoding='utf-8') as out:
        for fn in sorted(os.listdir(D())):
            if re.match(r'^gloss\d+\.txt$', fn):
                out.write(open(D(fn), encoding='utf-8').read() + '\n')
    entries, fmap = parse_gloss(gpath)
    os.remove(gpath)
    gloss = dict(e=[e[:2] for e in entries], f=fmap)

    vocab = json.load(open(D('vocab.json'), encoding='utf-8'))
    seed = dict(prog={}, drills={}, set={})

    version = datetime.date.today().isoformat()
    data = dict(version=version, texts=texts, gloss=gloss, vocab=vocab, seed=seed)
    js = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    js = js.replace('</', '<\\/')

    fonts = ''
    for fn, rng in [('nunito-latin-wght-normal.woff2', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'),
                    ('nunito-cyrillic-wght-normal.woff2', 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116')]:
        b64 = base64.b64encode(open(B('fonts', fn), 'rb').read()).decode()
        fonts += "@font-face{font-family:'Nunito';font-style:normal;font-display:swap;font-weight:200 1000;src:url(data:font/woff2;base64,%s) format('woff2');unicode-range:%s}\n" % (b64, rng)

    tpl = open(B('template.html'), encoding='utf-8').read()
    html = tpl.replace('/*__FONTS__*/', fonts).replace('/*__DATA__*/null', js).replace('__VERSION__', version)
    os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
    out = os.path.join(ROOT, 'dist', 'Deutsch.html')
    open(out, 'w', encoding='utf-8').write(html)
    print('OK', out, len(html) // 1024, 'KB;', 'texts', len(texts), 'sents', sum(len(t['sents']) for t in texts),
          'gloss', len(entries), 'cards', len(vocab['cards']), 'verbs', len(vocab['verbs']), 'kas', len(vocab['kas']))


if __name__ == '__main__':
    main()
