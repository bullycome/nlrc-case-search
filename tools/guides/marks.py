"""문자인식이 놓치거나 숫자·영문자로 잘못 읽는 글머리표(□ ○ ■ ▪)와 동그라미 숫자(①)를 쪽 그림의 모양으로 가립니다."""
import re

import cv2
import numpy as np

CIRCLED = '①②③④⑤⑥⑦⑧⑨'


def ink(gray):
    """글자를 1, 바탕을 0으로. 색 바탕 위의 글자도 잡히도록 둘레 밝기와 견줍니다."""
    return cv2.adaptiveThreshold(gray, 1, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 51, 18)


def parts(bw, x0, y0, x1, y1):
    x0, y0 = max(0, x0), max(0, y0)
    a = bw[y0:y1, x0:x1]
    if a.size == 0:
        return []
    n, _, st, _ = cv2.connectedComponentsWithStats(a, connectivity=8)
    return [(int(s[0]) + x0, int(s[1]) + y0, int(s[2]), int(s[3]), int(s[4])) for s in st[1:] if s[4] >= 6]


def ring(bw, c, h):
    """속이 빈 동그라미·네모인지: 'o', 'q' 또는 None. 안에 다른 조각(숫자)이 있어도 됩니다."""
    x, y, w, t, n = c
    if not (.28 * h < w < 1.15 * h and .8 < w / t < 1.25):
        return None
    a = bw[y:y + t, x:x + w]
    k = max(2, round(w * .16))
    side = [a[:k].any(0).mean(), a[-k:].any(0).mean(), a[:, :k].any(1).mean(), a[:, -k:].any(1).mean()]
    m = a[round(t * .3):round(t * .7), round(w * .3):round(w * .7)]
    corner = [a[:k, :k].any(), a[:k, -k:].any(), a[-k:, :k].any(), a[-k:, -k:].any()]
    if all(corner) and min(side) > .9:
        return 'q'
    if not any(corner) and min(side) > .3 and n < w * t * .68 and a[round(t * .42):round(t * .58), round(w * .42):round(w * .58)].mean() < (.6 if n > w * t * .3 else 1):
        # 둘레를 따라 한 바퀴 이어져 있는지
        cy, cx, r = (t - 1) / 2, (w - 1) / 2, min(w, t) / 2
        hit = 0
        for q in np.linspace(0, 2 * np.pi, 36, endpoint=False):
            hit += any(a[int(round(cy + (t / 2 - d) * np.sin(q))) % t, int(round(cx + (w / 2 - d) * np.cos(q))) % w] for d in range(1, max(3, int(r * .35))))
        return 'o' if hit >= 34 else None
    return None


def fix_line(bw, box, text, chars):
    """줄 글 → 글머리표를 되살린 글. chars 는 [글자, 점수, 왼쪽 x, 오른쪽 x] (빈칸 제외)."""
    x0, y0, x1, y1 = box
    h = y1 - y0
    pc = sorted(parts(bw, x0 - int(h * 1.6), y0 - 2, x1 + 4, y1 + 2))
    if not pc:
        return text
    rings = [(c, ring(bw, c, h)) for c in pc]
    # 1) 동그라미 숫자
    for c, k in rings:                                                    # 너비가 높이와 같은 둥근 조각이 숫자로 읽혔으면 동그라미 숫자(보통 숫자는 홀쭉합니다)
        x, y, w, t, _ = c
        q = max(1, round(w * .1))
        a = bw[y:y + t, x:x + w]
        near4 = [a[:q, :q].any(), a[:q, -q:].any(), a[-q:, :q].any(), a[-q:, -q:].any()]
        if not (.42 * h < w < 1.15 * h and .84 < w / t < 1.2) or any(near4) and not (all(near4) and k == 'q'):
            continue
        cx = c[0] + c[2] / 2
        near = [(abs((q[2] + q[3]) / 2 - cx), i) for i, q in enumerate(chars)]
        if near and min(near)[0] < h * .7:
            i = min(near)[1]
            if re.fullmatch('[1-9]', chars[i][0]):
                pos = [j for j, ch in enumerate(text) if not ch.isspace()]
                if i < len(pos) and text[pos[i]] == chars[i][0]:
                    text = text[:pos[i]] + (CIRCLED[int(chars[i][0]) - 1] if not any(near4) else '[' + chars[i][0] + '] ') + text[pos[i] + 1:]
    # 2) 줄 맨 앞 글머리표
    first, k = rings[0]
    if k == 'o' and re.match(r'[①-⑳]', text):
        return text
    gap = min([p[0] for p in pc[1:] if p[0] > first[0] + first[2] - 2] or [0]) - first[0] - first[2]
    if gap < h * .2:
        return text
    solid = first[4] / max(1, first[2] * first[3])
    sq = .8 < first[2] / first[3] < 1.25
    mk = {'q': '□', 'o': '○'}.get(k)
    if mk and [p for p in pc if p is not first and p[0] > first[0] and p[0] + p[2] < first[0] + first[2]]:
        return text                                                       # 네모·동그라미 안에 글자가 있는 번호
    if not mk and sq and solid > .72:
        mk = '■' if first[2] > h * .42 else '▪' if .1 * h < first[2] < h * .32 and abs(first[1] + first[3] / 2 - (y0 + y1) / 2) < h * .2 else None
    if not mk:
        return text
    rest = re.sub(r'^(?:[0OoQDㅇ○〇ㅁ□■◆●•·∙▪.oＯΩ]\s*(?=[^\d\s.,)]))', '', text)
    if mk in '□○' and rest and rest[0] in '□○■':
        rest = rest[1:]
    return mk + ' ' + rest.lstrip()


def fix_page(gray, lines):
    bw = ink(gray)
    out = []
    for box, text, score, chars in lines:
        t = fix_line(bw, box, text, [c for c in chars if not c[0].isspace()])
        out.append([box, t, score])
    return out
