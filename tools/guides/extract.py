"""가이드·지침 원본(PDF·HWP·HWPX) → 쪽별 줄 목록. 쓰는 법은 README의 「자료 검색(노동부 매뉴얼 등)」을 보세요.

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
import zipfile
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
                        1 if 'Bold' in s['font'] or s['flags'] & 16 else 0, t.rstrip(), 1 if t[-1].isspace() else 0])   # 끝의 1: 줄 끝에 빈칸이 있음(낱말이 거기서 끝남)
    return out


def page_rules(p):
    """표의 줄. → (세로줄 [x, y0, y1], 가로줄 [y, x0, x1]), 쪽 크기에 대한 비율"""
    W, H, v, h = p.rect.width, p.rect.height, [], []

    def add(x0, y0, x1, y1):
        x0, x1, y0, y1 = min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1)
        if x1 - x0 < 2.5 and y1 - y0 > 6:
            v.append([round((x0 + x1) / 2 / W, 4), round(y0 / H, 4), round(y1 / H, 4)])
        elif y1 - y0 < 2.5 and x1 - x0 > 8:
            h.append([round((y0 + y1) / 2 / H, 4), round(x0 / W, 4), round(x1 / W, 4)])

    n = 0
    for d in p.get_cdrawings():
        for i in d['items']:
            n += 1
            if n > 6000:                                                  # 그림
                return [], []
            if i[0] == 'l':
                add(*i[1], *i[2])
            elif i[0] == 're':
                x0, y0, x1, y1 = i[1][:4]
                if x1 - x0 < 2.5 or y1 - y0 < 2.5:
                    add(x0, y0, x1, y1)
                elif d.get('width') is not None and d['type'] in ('s', 'fs') or d.get('fill') and tuple(d['fill']) != (1, 1, 1) and x1 - x0 < W * .9:
                    for a in ((x0, y0, x1, y0), (x0, y1, x1, y1), (x0, y0, x0, y1), (x1, y0, x1, y1)):
                        add(*a)
    return v, h


def page_chars(p):
    """괄호·숫자를 따로 모아 그린 PDF(meta byChar). 줄 단위로는 순서가 어긋나서, 글자마다 자리를 보고 줄을 다시 짭니다."""
    W, H, cs = p.rect.width, p.rect.height, []
    for b in p.get_text('rawdict', flags=FLAGS)['blocks']:
        for l in b.get('lines', []):
            if abs(l['dir'][0]) < .9:
                continue
            for s in l['spans']:
                bold = 1 if 'Bold' in s['font'] or s['flags'] & 16 else 0
                cs += [(*c['bbox'], round(s['size'], 1), bold, c['c']) for c in s['chars'] if not c['c'].isspace()]
    return chars_lines(cs, W, H)


def chars_lines(cs, W, H):
    """글자 자리 [x0, y0, x1, y1, 크기, 굵기, 글자] → 줄"""
    cs.sort(key=lambda c: ((c[1] + c[3]) / 2, c[0]))
    rows = []
    for c in cs:
        m = (c[1] + c[3]) / 2
        if rows and abs(m - rows[-1][0]) < c[4] * .35:
            rows[-1][1].append(c)
        else:
            rows.append((m, [c]))
    out = []
    for _, r in rows:
        r.sort(key=lambda c: c[0])
        seg = [r[0]]
        segs = [seg]
        for a, b in zip(r, r[1:]):
            if b[0] - a[2] > max(a[4], b[4]) * 1.1:                       # 표의 칸
                seg = []
                segs.append(seg)
            seg.append(b)
        for g in segs:
            t = g[0][6]
            for a, b in zip(g, g[1:]):
                t += (' ' if b[0] - a[2] > max(a[4], b[4]) * .17 else '') + b[6]
            out.append([round(g[0][0] / W, 3), round(min(c[1] for c in g) / H, 3), round(g[-1][2] / W, 3), round(max(c[3] for c in g) / H, 3),
                        max(c[4] for c in g), 1 if sum(c[5] for c in g) * 2 > len(g) else 0, t, -1])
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
            p.get_pixmap(matrix=pymupdf.Matrix(300 / 72, 300 / 72).prerotate(90 if p.number + 1 in meta.get('rot', ()) else 0), clip=c, colorspace=pymupdf.csGRAY).save(img + '.png')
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
        read = hwpx if zipfile.is_zipfile(path) else hwp                    # 확장자가 hwpx 여도 속은 hwp 인 파일이 있음
        return meta['id'], 0, {'t': [x for x in read.paragraphs(path) if x.strip()]}
    with pymupdf.open(path) as d:
        p = d[i]
        lines = page_chars(p) if meta.get('byChar') else page_lines(p)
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
