"""가이드·지침 원본(PDF·HWP·HWPX) → 쪽별 줄 목록. 쓰는 법은 README의 「노동부 가이드, 지침 등 자료 검색」을 보세요.

python3 extract.py <원본 폴더> [<원본 폴더2> …] --out <작업 폴더>
  - docs.json 에 적힌 md5와 맞는 파일만 처리합니다(이름이 달라도 됩니다).
  - 글자 정보가 없거나(스캔본) 글자가 깨진 쪽은 tesseract(kor)로 읽습니다. TESSDATA_BEST 에 tessdata_best 폴더를 주면 그것을 씁니다.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
from multiprocessing import Pool

import pymupdf

import hwp
import hwpx

HERE = os.path.dirname(os.path.abspath(__file__))
FLAGS = pymupdf.TEXT_PRESERVE_WHITESPACE | pymupdf.TEXT_MEDIABOX_CLIP


def line_text(line):
    """한글 문서에서 만든 PDF는 띄어쓰기가 글자 간격으로만 남아 있어, 간격이 넓으면 빈칸을 넣습니다."""
    out, prev = '', None
    for s in line['spans']:
        for c in s['chars']:
            if prev and out and not out[-1].isspace() and not c['c'].isspace():
                if (c['bbox'][0] - prev['bbox'][2]) / max(s['size'], 1) > .28:
                    out += ' '
            out += c['c']
            prev = c
    return out


def page_lines(p):
    W, H, out = p.rect.width, p.rect.height, []
    for b in p.get_text('rawdict', flags=FLAGS)['blocks']:
        for l in b.get('lines', []):
            if abs(l['dir'][0]) < .9:
                continue
            t = line_text(l)
            if not t.strip():
                continue
            s = max(l['spans'], key=lambda s: len(s['chars']))
            x0, y0, x1, y1 = l['bbox']
            out.append([round(x0 / W, 3), round(y0 / H, 3), round(x1 / W, 3), round(y1 / H, 3), round(s['size'], 1),
                        1 if 'Bold' in s['font'] or s['flags'] & 16 else 0, t])
    return out


def needs_ocr(p, lines, meta):
    if meta.get('ocr') == 'all':
        return True
    t = ''.join(l[6] for l in lines)
    n = len(re.sub(r'\s', '', t))
    if n < 25:
        return bool(p.get_images() or len(p.get_drawings()) > 30)
    broken = t.count('\ufffd') / n
    private = sum(1 for c in t if 0xE000 <= ord(c) <= 0xF8FF) / n
    return broken > .012 or private > .3


def ocr(p, meta, key, work):
    r = p.rect
    clips = [r]
    if meta.get('twoUp') and r.width > r.height:  # 두 쪽을 한 장에 모은 스캔본
        m = r.x0 + r.width / 2
        clips = [pymupdf.Rect(r.x0, r.y0, m, r.y1), pymupdf.Rect(m, r.y0, r.x1, r.y1)]
    text = []
    for k, c in enumerate(clips):
        img = os.path.join(work, 'ocr', f'{key}-{k}')
        if not os.path.exists(img + '.txt'):
            p.get_pixmap(dpi=300, clip=c, colorspace=pymupdf.csGRAY).save(img + '.png')
            cmd = ['tesseract', img + '.png', img, '-l', 'kor', '--psm', '4']
            if os.environ.get('TESSDATA_BEST'):
                cmd += ['--tessdata-dir', os.environ['TESSDATA_BEST']]
            subprocess.run(cmd, check=True, stderr=subprocess.DEVNULL, env={**os.environ, 'OMP_THREAD_LIMIT': '1'})
            os.remove(img + '.png')
        text += open(img + '.txt', encoding='utf8').read().split('\n')
    return [t for t in text if t.strip()]


def job(a):
    path, meta, work, i = a
    if not path.lower().endswith('.pdf'):
        read = hwpx if path.lower().endswith('.hwpx') else hwp
        return meta['id'], 0, {'t': [x for x in read.paragraphs(path) if x.strip()]}
    with pymupdf.open(path) as d:
        p = d[i]
        lines = page_lines(p)
        if needs_ocr(p, lines, meta):
            return meta['id'], i, {'ocr': 1, 't': ocr(p, meta, f"{meta['md5'][:8]}-{i + 1:03d}", work)}
        return meta['id'], i, {'l': lines}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src', nargs='+')
    ap.add_argument('--out', required=True)
    o = ap.parse_args()
    os.makedirs(os.path.join(o.out, 'ocr'), exist_ok=True)
    os.makedirs(os.path.join(o.out, 'lines'), exist_ok=True)
    docs = {d['md5']: d for d in json.load(open(os.path.join(HERE, 'docs.json'), encoding='utf8'))['docs']}
    jobs, found = [], set()
    for folder in o.src:
        for f in sorted(os.listdir(folder)):
            path = os.path.join(folder, f)
            if not re.search(r'\.(pdf|hwpx?)$', f, re.I) or not os.path.isfile(path):
                continue
            m = hashlib.md5(open(path, 'rb').read()).hexdigest()
            if m not in docs or m in found:
                continue
            found.add(m)
            if os.path.exists(os.path.join(o.out, 'lines', docs[m]['id'] + '.json')):
                continue
            n = len(pymupdf.open(path)) if path.lower().endswith('.pdf') else 1
            jobs += [(path, docs[m], o.out, i) for i in range(n)]
    res = {}
    with Pool() as pool:
        for id_, i, page in pool.imap_unordered(job, jobs, chunksize=4):
            res.setdefault(id_, {})[i] = page
    for id_, pages in res.items():
        json.dump([pages[i] for i in sorted(pages)], open(os.path.join(o.out, 'lines', id_ + '.json'), 'w', encoding='utf8'), ensure_ascii=False)
        print(id_, len(pages), '쪽, 문자인식', sum(1 for p in pages.values() if p.get('ocr')), '쪽')
    for m, d in docs.items():
        if m not in found:
            print('원본 없음:', d['id'], d['title'])


if __name__ == '__main__':
    main()
