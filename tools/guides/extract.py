"""가이드·지침 원본(PDF·HWP·HWPX) → 쪽별 줄 목록. 쓰는 법은 README의 「자료 검색(노동부 매뉴얼 등)」을 보세요.

python3 extract.py <원본 폴더> [<원본 폴더2> …] --out <작업 폴더>
  - docs.json 에 적힌 md5와 맞는 파일만 처리합니다(이름이 달라도 됩니다).
  - 글자 정보가 없거나(스캔본) 글자가 깨진 쪽은 ocr.py 로 읽습니다(KOREAN_REC 에 한국어 인식 모델). 읽은 쪽은 <작업 폴더>/ocr 에 남아 끊기면 이어서 합니다.
  - tesseract(kor)가 깔려 있으면 스캔본을 한 번 더 읽어 띄어쓰기를 견줍니다. TESSDATA_BEST 에 tessdata_best 폴더를 주면 그것을 씁니다.
  - 한글 파일은 PDF로 옮긴 <작업 폴더>/pdf/<id>.pdf 가 있으면 문단 자리(lines/<id>.pos.json)도 적습니다.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import zipfile
from collections import Counter
from multiprocessing import Pool

import pymupdf

import hwp
import hwpx
import ocr as O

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


def second(p, meta, base):
    """띄어쓰기를 견줄 두 번째 문자인식(tesseract)의 줄들. 없으면 None"""
    if not shutil.which('tesseract'):
        return None
    text = []
    for k in range(2):
        img = f'{base}-{k}'
        if not os.path.exists(img + '.png'):
            break
        if not os.path.exists(img + '.txt'):
            cmd = ['tesseract', img + '.png', img, '-l', 'kor', '--psm', '4']
            if os.environ.get('TESSDATA_BEST'):
                cmd += ['--tessdata-dir', os.environ['TESSDATA_BEST']]
            subprocess.run(cmd, check=True, stderr=subprocess.DEVNULL, env={**os.environ, 'OMP_THREAD_LIMIT': '1'})
        text += open(img + '.txt', encoding='utf8').read().split('\n')
    return [(t, re.sub(r'\s', '', t)) for t in text if t.strip()]


def base(work, meta, i):
    return os.path.join(work, 'ocr', f"{meta['md5'][:8]}-{i + 1:03d}")


def job(a):
    """쪽 하나. 문자인식이 필요하면 그림만 읽어 두고 need 로 표시합니다."""
    path, meta, work, i = a
    if not path.lower().endswith('.pdf'):
        read = hwpx if zipfile.is_zipfile(path) else hwp                    # 확장자가 hwpx 여도 속은 hwp 인 파일이 있음
        return meta['id'], 0, {'t': [x for x in read.paragraphs(path) if x.strip()]}
    with pymupdf.open(path) as d:
        p = d[i]
        lines = page_chars(p) if meta.get('byChar') else page_lines(p)
        if i + 1 not in meta.get('skip', ()) and needs_ocr(p, lines, meta):      # 싣지 않을 쪽은 읽지 않습니다
            O.read(p, meta, base(work, meta, i))
            return meta['id'], i, {'need': O.layer(p)}
        v, h = page_rules(p)
        return meta['id'], i, {'l': lines, 'v': v, 'h': h}


def scan(a):
    path, meta, work, i, words = a
    b = base(work, meta, i)
    J = json.load(open(b + '.json', encoding='utf8'))
    with pymupdf.open(path) as d:
        other = second(d[i], meta, b)
    l, v, h = O.scan_lines(J, [O.cv2.imread(f'{b}-{k}.png', 0) for k in range(len(J))], len(J) == 2, other, words)
    return i, {'ocr': 1, 'l': l, 'v': v, 'h': h}


def broken(path, meta, work, pages):
    """부호가 깨진 글꼴의 쪽을 풉니다(ocr.py). 덜 풀린 쪽은 need 로 남겨 그림으로 읽습니다."""
    todo = [i for i, p in pages.items() if p.get('need', 0) >= 60]
    if not todo:
        return
    with pymupdf.open(path) as d:
        V, bad = O.votes(d, todo, lambda i: base(work, meta, i))
        for i in todo:
            left = Counter()
            cs = O.decode(d[i], V, bad, left)
            seen = sum(len(l[1].replace(' ', '')) for q in json.load(open(base(work, meta, i) + '.json', encoding='utf8')) for l in q['l'])
            if len(cs) >= .85 * seen and sum(left.values()) <= .05 * (len(cs) + 1):
                v, h = page_rules(d[i])
                pages[i] = {'l': chars_lines(cs, d[i].rect.width, d[i].rect.height), 'v': v, 'h': h}


def common(res):
    """자료에서 두 번 넘게 쓰인 세 글자, 네 글자 토막. 문자인식이 엇갈릴 때 씁니다."""
    c = Counter()
    for pages in res:
        for p in pages:
            for t in [l[6] for l in p['l']] if 'l' in p else p.get('t', ()):
                for s in re.findall('[가-힣]{3,}', re.sub(r'\s', '', t)):
                    c.update(s[i:i + n] for n in (3, 4) for i in range(len(s) - n + 1))
    return {k: v for k, v in c.items() if v > 1}


def positions(pdf):
    """[[쪽, 위, 아래, 왼쪽, 오른쪽, 글(빈칸 없음)], …]"""
    with pymupdf.open(pdf) as d:
        return [[i, l[1], l[3], l[0], l[2], re.sub(r'\s', '', l[6])] for i, p in enumerate(d, 1) for l in page_chars(p)]


def upright(path, meta, work):
    """옆으로 누워 있는 쪽(docs.json 의 turn: [첫 쪽, 끝 쪽])을 오른쪽으로 돌려 바로 세운 PDF. 화면의 원본 보기도 이 파일을 씁니다."""
    pdf, (a, z) = os.path.join(work, 'pdf', meta['id'] + '.pdf'), meta['turn']
    if not os.path.exists(pdf):
        os.makedirs(os.path.dirname(pdf), exist_ok=True)
        with pymupdf.open(path) as d, pymupdf.open() as o:
            o.insert_pdf(d, to_page=a - 2)
            for i in range(a - 1, z):
                r = d[i].rect
                o.new_page(width=r.height, height=r.width).show_pdf_page(pymupdf.Rect(0, 0, r.height, r.width), d, i, rotate=-90)
            o.insert_pdf(d, from_page=z)
            o.save(pdf, garbage=3, deflate=True)
    return pdf


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src', nargs='+')
    ap.add_argument('--out', required=True)
    o = ap.parse_args()
    for f in ('ocr', 'lines'):
        os.makedirs(os.path.join(o.out, f), exist_ok=True)
    docs = {d['md5']: d for d in json.load(open(os.path.join(HERE, 'docs.json'), encoding='utf8'))['docs']}
    target = lambda id_: os.path.join(o.out, 'lines', id_ + '.json')
    jobs, found = [], {}
    for folder in o.src:
        for f in sorted(os.listdir(folder)):
            path = os.path.join(folder, f)
            if not re.search(r'\.(pdf|hwpx?)$', f, re.I) or not os.path.isfile(path):
                continue
            m = hashlib.md5(open(path, 'rb').read()).hexdigest()
            if m not in docs or m in found:
                continue
            found[m] = path = upright(path, docs[m], o.out) if docs[m].get('turn') else path
            if os.path.exists(target(docs[m]['id'])):
                continue
            n = len(pymupdf.open(path)) if path.lower().endswith('.pdf') else 1
            jobs += [(path, docs[m], o.out, i) for i in range(n)]
    res, src = {}, {docs[m]['id']: (p, docs[m]) for m, p in found.items()}
    with Pool() as pool:
        for id_, i, page in pool.imap_unordered(job, jobs, chunksize=4):
            res.setdefault(id_, {})[i] = page
        done = [json.load(open(target(i), encoding='utf8')) for i in src if os.path.exists(target(i))]
        words = common(done + [p.values() for p in res.values()]) if any('need' in q for p in res.values() for q in p.values()) else {}
        for id_, pages in res.items():
            path, meta = src[id_]
            broken(path, meta, o.out, pages)
            for i, page in pool.imap_unordered(scan, [(path, meta, o.out, i, words) for i, p in pages.items() if 'need' in p]):
                pages[i] = page
            pdf = os.path.join(o.out, 'pdf', id_ + '.pdf')
            if not path.lower().endswith('.pdf') and os.path.exists(pdf):
                json.dump(positions(pdf), open(os.path.join(o.out, 'lines', id_ + '.pos.json'), 'w', encoding='utf8'), ensure_ascii=False)
            json.dump([pages[i] for i in sorted(pages)], open(target(id_), 'w', encoding='utf8'), ensure_ascii=False)
            print(id_, len(pages), '쪽, 문자인식', sum(1 for p in pages.values() if p.get('ocr')), '쪽')
    for m, d in docs.items():
        if m not in found:
            print('원본 없음:', d['id'], d['title'])


if __name__ == '__main__':
    main()
