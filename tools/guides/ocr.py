"""스캔본·글꼴 부호가 깨진 쪽을 읽습니다. (PP-OCRv5 한국어 인식 모델, rapidocr + onnxruntime)

1) 쪽 그림을 문자인식해 줄마다 자리와 글자를 얻고, 글머리표와 동그라미 숫자는 모양으로 되살립니다(marks.py).
2) 글자는 있는데 부호가 깨진 PDF(근로자참여법 질의회시집 등)는, 같은 글꼴의 같은 부호가 문자인식에서 무슨 글자로 읽혔는지 자료 전체에서 세어
   가장 많이 나온 글자로 풉니다. 한 글자가 여러 번 확인되므로 한 번 읽는 문자인식보다 정확하고 띄어쓰기도 원본 그대로입니다.
3) 스캔본은 다른 문자인식(tesseract)의 글이 있으면 띄어쓰기를 견주고, 두 글이 다른 글자는 자료 전체에서 실제로 쓰인 낱말 쪽을 고릅니다. 숫자는 고치지 않습니다.
"""
import json
import os
import re
from collections import Counter, defaultdict
from difflib import SequenceMatcher

import cv2
import numpy as np
import pymupdf

import marks

MODEL = os.environ.get('KOREAN_REC', '')                                  # korean_PP-OCRv5_rec_mobile.onnx (npm @deepailab/ocr-recognizer-ko)
ENGINE = None


def engine():
    global ENGINE
    if not ENGINE:
        from rapidocr import RapidOCR
        cv2.setNumThreads(1)
        ENGINE = RapidOCR(params={'Rec.model_path': MODEL, 'Global.use_cls': False, 'Global.max_side_len': 2600, 'Global.log_level': 'error',
                                  'Det.limit_side_len': 1280, 'Det.limit_type': 'max', 'EngineConfig.onnxruntime.intra_op_num_threads': 1})
    return ENGINE


def layer(p):
    return len(''.join(p.get_text().split()))


def read(p, meta, base):
    """쪽을 읽어 base.json 과 base-k.png 로 둡니다."""
    if os.path.exists(base + '.json'):
        return
    r, clips = p.rect, [p.rect]
    if meta.get('twoUp') and r.width > r.height:                          # 두 쪽을 한 장에 모은 스캔본
        m = r.x0 + r.width / 2
        clips = [pymupdf.Rect(r.x0, r.y0, m, r.y1), pymupdf.Rect(m, r.y0, r.x1, r.y1)]
    out = []
    for k, c in enumerate(clips):
        z = (1500 if layer(p) >= 60 else 2340) / max(c.width, c.height)
        m = pymupdf.Matrix(z, z)
        if p.number + 1 in meta.get('rot', ()):
            m = m.prerotate(90)
        x = p.get_pixmap(matrix=m, clip=c)
        a = np.frombuffer(x.samples, np.uint8).reshape(x.h, x.w, x.n)
        im = cv2.cvtColor(a[:, :, :3], cv2.COLOR_RGB2BGR) if x.n >= 3 else cv2.cvtColor(a[:, :, 0], cv2.COLOR_GRAY2BGR)
        cv2.imwrite(f'{base}-{k}.png', cv2.cvtColor(im, cv2.COLOR_BGR2GRAY))
        R, L = engine()(im, return_word_box=True, return_single_char_box=True), []
        for j, (b, t, s) in enumerate(zip(R.boxes, R.txts, R.scores) if R.boxes is not None else ()):
            w = R.word_results[j] if R.word_results else ()
            L.append([[int(b[:, 0].min()), int(b[:, 1].min()), int(b[:, 0].max()), int(b[:, 1].max())], t, round(float(s), 3),
                      [[q[0], round(float(q[1]), 2), int(min(v[0] for v in q[2])), int(max(v[0] for v in q[2]))] for q in w]])
        out.append({'w': im.shape[1], 'h': im.shape[0], 'l': L})
    json.dump(out, open(base + '.json', 'w', encoding='utf8'), ensure_ascii=False)


# ---------- 부호가 깨진 글꼴 ----------
def glyphs(p):
    """[왼쪽, 위, 오른쪽, 아래, 크기, 글꼴, 글자 번호, 글자]"""
    out, last = [], {}
    for s in p.get_texttrace():
        if abs(s['dir'][0]) < .9 or s.get('type') == 3:
            continue
        for u, g, _, b in s['chars']:
            c = chr(u) if u > 0 else ''
            if any(abs(o[0] - b[0]) < .3 * s['size'] and abs(o[1] - b[1]) < .2 * s['size'] for o in last.get((s['font'], g), ())):
                continue                                                  # 굵게 보이려고 조금 비켜 두 번 찍은 글자
            last.setdefault((s['font'], g), []).append(b)
            out.append((b[0], b[1], b[2], b[3], s['size'], s['font'], g, c))
    return out


OK = re.compile(r'[가-힣\x21-\x7e·ㆍ․‧･※□■○●◦∙•▪‘’“”「」『』｢｣【】〈〉《》①-⑳㉮-㉻Ⅰ-Ⅻ→⇒☞△▲▶►▷◆◇★☆–—―…×÷±℃㎡㎥％〜～∼′″°ㄱ-ㅎ一-龥ʻʼ｜❍❏❶-❿➊-➓⑴-⒇]')


def spaces(doc, pages, base):
    """그림에 아무것도 찍히지 않는 부호 = 빈칸. 세지 않고 두면 옆 글자로 풀립니다."""
    ink = defaultdict(Counter)
    for i in pages:
        im = cv2.imread(base(i) + '-0.png', 0)
        if im is None or os.path.exists(base(i) + '-1.png'):
            continue
        p = doc[i]
        sx, sy = im.shape[1] / p.rect.width, im.shape[0] / p.rect.height
        for x0, y0, x1, y1, _, f, g, _ in glyphs(p):
            w, h = x1 - x0, y1 - y0
            a = im[max(0, int((y0 + .1 * h) * sy)):int((y1 - .1 * h) * sy), max(0, int((x0 + .2 * w) * sx)):int((x1 - .2 * w) * sx) + 1]
            if a.size:
                ink[f, g][int(a.max()) - int(a.min()) > 60] += 1
    return {k for k, c in ink.items() if c[False] >= 3 and c[False] > .8 * sum(c.values())}


def votes(doc, pages, base):
    V, health, rest = defaultdict(Counter), defaultdict(Counter), []
    blank = spaces(doc, pages, base)
    for i in pages:
        J = json.load(open(base(i) + '.json', encoding='utf8'))
        if len(J) != 1:
            continue
        p, J = doc[i], J[0]
        sx, sy = J['w'] / p.rect.width, J['h'] / p.rect.height
        G = [((g[0] + g[2]) / 2 * sx, (g[1] + g[3]) / 2 * sy, g) for g in glyphs(p) if g[6] > 0 and not g[7].isspace() and (g[5], g[6]) not in blank]
        for bx, t, sc, _ in J['l']:
            T = [c for c in re.sub(r'^\s*([QA])\s*[I|l]\s*(?=[문답]\s*$)', r'\1', t) if not c.isspace()]   # 「Q|문」 표시의 금
            row = sorted((x, g) for x, y, g in G if bx[0] - 4 <= x <= bx[2] + 4 and bx[1] <= y <= bx[3])
            row = [g for g in (r[1] for r in row)]
            if sc > .85 and len(row) == len(T):
                for g, c in zip(row, T):
                    V[g[5], g[6]][c] += 1
                    health[g[5]][g[7] == c] += 1
            elif sc > .85 and T:
                rest.append((row, T))
    bad = {f for f, c in health.items() if c[True] < .6 * sum(c.values())}
    # 글자 수가 맞지 않은 줄: 이미 풀린 글자로 줄을 맞춘 뒤, 앞뒤가 맞는 자리의 못 푼 글자만 셉니다
    top = {k: v.most_common(1)[0][0] for k, v in V.items() if sum(v.values()) >= 2}
    for row, T in rest:
        s = [top.get((g[5], g[6])) or (g[7] if g[7] and OK.match(g[7]) and g[5] not in bad else '\ue000') for g in row]
        for tag, a0, a1, b0, b1 in SequenceMatcher(None, s, T, autojunk=False).get_opcodes():
            if tag == 'replace' and a1 - a0 == b1 - b0:
                for g, x, c in zip(row[a0:a1], s[a0:a1], T[b0:b1]):
                    if x == '\ue000':
                        V[g[5], g[6]][c] += 1
    V.update((k, Counter({' ': 1})) for k in blank)
    for f, g in [k for k, v in V.items() if k[1] > 300 and v.most_common(1)[0][0] == '[']:   # 「 다음 번호는 」(쉼표로 자주 읽힘)
        if V.get((f, g + 1), {}).get(']'):
            V[f, g + 1] = Counter({']': 1})
    return V, bad


def decode(p, V, bad, left):
    """→ page_chars 가 쓰는 글자 목록 (x0, y0, x1, y1, 크기, 굵기, 글자). 풀지 못한 글자는 left 에 셉니다."""
    out = []
    for x0, y0, x1, y1, size, font, g, c in glyphs(p):
        if c.isspace():
            continue
        v = V.get((font, g))
        good = c and OK.match(c) and font not in bad
        if not good:
            top = v.most_common(1)[0] if v else None
            if top and top[1] >= .5 * sum(v.values()):
                if top[0] == ' ':
                    continue
                c = {'[': '「', ']': '」'}.get(top[0], top[0]) if g > 300 else top[0]   # 대괄호는 영문 자리(앞 번호)에 있음. 뒤 번호는 낫표를 잘못 읽은 것
            else:
                if g > 3:
                    left[font, g] += 1
                continue
        out.append((x0, y0, x1, y1, round(size, 1), 1 if 'Bold' in font else 0, c))
    return out


# ---------- 스캔본 ----------
def rules(gray):
    """그림에서 표의 줄을 찾습니다. extract.page_rules 와 같은 꼴"""
    h, w = gray.shape
    bw = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, 12)
    out = []
    for hor in (False, True):
        k = np.ones((1, w // 14), np.uint8) if hor else np.ones((h // 42, 1), np.uint8)
        n, _, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(cv2.morphologyEx(bw, cv2.MORPH_OPEN, k), np.ones((3, 1) if hor else (1, 3), np.uint8)))
        o = []
        for x, y, a, b, _ in st[1:]:
            if hor and b < 14:
                o.append([round((y + b / 2) / h, 4), round(x / w, 4), round((x + a) / w, 4)])
            elif not hor and a < 14:
                o.append([round((x + a / 2) / w, 4), round(y / h, 4), round((y + b) / h, 4)])
        out.append(o)
    return out[0], out[1]


SPACE = [(re.compile(a), b) for a, b in [
    (r'(?<=[가-힣)」』”’\]%]),(?=[가-힣「『“‘(①-⑳])', ', '), (r'(?<=[가-힣)」』”’\]])\.(?=[가-힣「『“])', '. '), (r'(?<=[가-힣]):(?=[가-힣\d])', ': '),
    (r'(?<=\d),(?=[가-힣「])', ', '), (r'(?<=\d\.)(?=[가-힣])(?!(?:부|까|자|이|은|는|에|의|을|를|로|과|와|경|\s))', ' '), (r'^([-–—※*•·▪○□■☞ㅇ①-⑳])(?=[^\s\d*])', r'\1 '), (r'(?<=\d)(?=선고|판결|[가-힣]{2}판결)', ' '), (r'(?<=[가-힣\d)])(?=[①-⑳])', ' ')]]


def polish(t, words):
    """띄어쓰기만 바로잡습니다."""
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'^[—–](?=\s?[가-힣(「])', '-', t)
    t = re.sub(r'^[Oo0〇○ㅇ](?=\s?[가-힣(「\'‘“][^가-힣]?[가-힣])(?!\s?[가-힣]{0,2}\d)', 'ㅇ ', t)
    t = re.sub(r'\[([가-힣][가-힣ㆍ·\s]{1,45}(?:법|법률|령|규칙|규정|지침))\s?[\],]\s?(?=에|의|제|상|및|이|을|은|시행|\(|$)', r'「\1」', t)      # 낫표(「」)가 없는 모델이라 대괄호로 읽힌 법령 이름
    t = re.sub(r'^((?:[□ㅇ○▪·*※-]\s?)?)([가-힣][가-힣ㆍ·\s]{1,45}(?:법|법률))\](?=\s?(?:에|의|제|상|시행))', r'\1「\2」', t)
    t = re.sub(r'^([○ㅇ]) O(?=\d)', r'\1 ', t)
    for a, b in SPACE:
        t = a.sub(b, t)
    return re.sub(r' {2,}', ' ', t)


def blend(t, other, words):
    """t 의 띄어쓰기를 다른 문자인식 글(other: 그 쪽의 줄들)과 맞추고, 한글이 다른 자리는 실제로 쓰이는 낱말 쪽으로."""
    sq = re.sub(r'\s', '', t)
    if len(sq) < 6 or not other:
        return t
    best, br = None, .72
    for o in other:
        if not .6 < len(o[1]) / len(sq) < 1.7:
            continue
        m = SequenceMatcher(None, sq, o[1], autojunk=False)
        if m.real_quick_ratio() > br and m.quick_ratio() > br and m.ratio() > br:
            best, br = (o, m), m.ratio()
    if not best:
        return t
    (raw, osq), m = best
    # 띄어쓰기 자리(빈칸 뺀 글자 번호 앞)
    gaps = lambda s: {len(re.sub(r'\s', '', s[:i])) for i, c in enumerate(s) if c == ' '}
    mine, theirs, move = gaps(t), gaps(raw), {}
    chars = list(sq)
    for tag, a0, a1, b0, b1 in m.get_opcodes():
        if tag == 'equal':
            for k in range(a1 - a0):
                move[b0 + k] = a0 + k
        elif tag == 'replace' and a1 - a0 == b1 - b0 <= 2 and re.fullmatch('[가-힣]+', sq[a0:a1]) and re.fullmatch('[가-힣]+', osq[b0:b1]):
            for k in range(a1 - a0):
                move[b0 + k] = a0 + k
            w = lambda s, i, j: re.search(r'[가-힣]*$', s[:i]).group(0)[-6:] + s[i:j] + re.match(r'[가-힣]*', s[j:]).group(0)[:4]
            # 앞뒤 두 글자까지 이은 조각이 자료에 얼마나 나오는지
            ctx = lambda s: sum(words.get(x, 0) for x in {(sq[max(0, a0 - n):a0] + s + sq[a1:a1 + k]) for n in range(4) for k in range(4) if 3 <= n + k + a1 - a0 <= 4})
            p, q = ctx(sq[a0:a1]), ctx(osq[b0:b1])
            if q > 8 * (p + 1):
                chars[a0:a1] = osq[b0:b1]
    add = {move[g] for g in theirs if g in move and g - 1 in move and move[g - 1] == move[g] - 1}
    out = ''
    for i, c in enumerate(chars):
        if i and (i in add or i in mine):
            out += ' '
        out += c
    return out


def lone(L):
    """글머리표만 따로 읽힌 조각을 오른쪽 줄에 붙입니다."""
    out = [l for l in L if not re.fullmatch(r'[Ooㅇ○0□·•]', l[1].strip())]
    for b, t, *_ in (l for l in L if re.fullmatch(r'[OoㅇO○□·•]', l[1].strip())):
        c = [l for l in out if l[0][0] >= b[2] - 8 and l[0][0] - b[2] < 2.5 * (b[3] - b[1]) + 40 and l[0][1] < (b[1] + b[3]) / 2 < l[0][3]]
        if c:
            l = min(c, key=lambda l: l[0][0])
            i = out.index(l)
            m = t.strip()
            if not re.match(r'[□○ㅇ·•\-①-⑳]', l[1]):
                out[i] = [[b[0], l[0][1], l[0][2], l[0][3]], ('ㅇ' if m in 'Oo○ㅇ0' else m) + ' ' + l[1], l[2], [[m, 1, b[0], b[2]]] + l[3]]
    return out


def scan_lines(J, grays, two, other, words):
    """→ (줄 목록, 세로줄, 가로줄). 줄은 extract.page_lines 와 같은 꼴"""
    out, V, H, n = [], [], [], len(J)
    J = [dict(P, l=lone(P['l'])) for P in J]
    fx = (lambda x, k: (x + k) / 2) if n == 2 else (lambda x, k: x)
    for k, (P, g) in enumerate(zip(J, grays)):
        for box, t, sc in marks.fix_page(g, P['l']):
            if sc < .5 or not t.strip():
                continue
            t = polish(blend(t, other, words), words)
            h = box[3] - box[1]
            out.append([round(fx(box[0] / P['w'], k), 3), round((box[1] + h * .1) / P['h'], 3), round(fx(box[2] / P['w'], k), 3), round((box[3] - h * .1) / P['h'], 3), round(h * .72 * 842 / P['h'], 1), 0, t, -1])
        v, h = rules(g)
        V += [[fx(x, k), a, b] for x, a, b in v]
        H += [[y, fx(a, k), fx(b, k)] for y, a, b in h]
    return out, V, H
