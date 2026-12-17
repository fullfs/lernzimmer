"""Собирает сайт в корне форка без коммита и публикации."""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile

import build


def main():
    build.main()
    src = Path(build.ROOT)
    repo = src.parent
    pwa = src / 'build' / 'pwa'
    files = {'index.html': src / 'dist' / 'Deutsch.html'}
    for name in ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']:
        files[name] = pwa / name
    worker = (pwa / 'sw.js').read_text(encoding='utf-8')
    digest = sha256(worker.encode())
    for name, path in files.items():
        digest.update(path.read_bytes())
        copyfile(path, repo / name)
    version = digest.hexdigest()[:16]
    (repo / 'sw.js').write_text(worker.replace('__BUILD__', version), encoding='utf-8')


if __name__ == '__main__':
    main()
