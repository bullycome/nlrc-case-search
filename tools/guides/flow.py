"""PDF에서 줄마다 끊긴 글을 문단으로 잇고, 줄이 그어진 표를 칸대로 읽습니다. 글자는 바꾸지 않습니다.

줄바꿈 자리에서 낱말이 이어지는지(「프로그/램」) 끝나는지(「기간의/정함」)는
  1) 자료 전체에서 붙여 쓴 꼴과 띄어 쓴 꼴 가운데 한쪽이 뚜렷이 많이 쓰였으면 그것으로,
  2) 아니면 원본 줄 끝에 빈칸 글자가 남아 있는지로 정합니다.
"""
import re
from collections import Counter

MARK = re.compile(r'^(?:[□■○◎●◇◆▷▶►▸ㅇ◦•∙▪▫◾❍❏❶-❿➊-➓✓✔☑☞☛※►★☆→⇒➡➔➜*＊·ㆍ†‣⦁]|[-‒–—−](?=\s*[^\s\d])|[①-⑳㉮-㉻㉠-㉭](?!\s*[ㆍ,~])|\d{1,2}(?:[-.]\d{1,2}){0,2}[.)]\s*(?=[^\s\d.,)])|\d{1,2}\.\d{1,2}\s+(?=[가-힣])|\(\d{1,2}\)\s*\S|[가나다라마바사아자차카타파하][.)]\s|'
                  r'[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\s*[.\s]|제\s?\d+\s?[장절편관](?:\s|$)|제\d+조(?:의\d+)?\s?[(（]|부\s*칙|[QA]\s?\d*\s?[.:)]?\s|[QA]\d*$|[【\[〈<《](?=[^】\]〉>》]{1,40}[】\]〉>》])|\|)')
ENDS = re.compile(r'(?:[.?!:;。]|[다음함임됨])[)\]」”"’\'】]*$')
STOP = re.compile(r'[.?!。][)\]」”"’\']*$')
HEADS = re.compile(r'^\s*(?:[QA]\s+)?(?:질\s*의|회\s*[시신답]|답\s*변|요\s*지|주\s*문|이\s*유|판결\s?요지|참조\s?조문|사건\s?개요|해\s*설|의\s*의|쟁\s*점)\s*\d*\s*$')
JOSA = re.compile(r'^(?:은|는|이|가|을|를|의|에|에서|에게|로|으로|과|와|도|만|라|라고|란|이란|인|이나|나|부터|까지|에는|에도|에만|로서|으로서|로써|이며|이고|이라|이라고|임|등)(?![가-힣])')
WORD = re.compile(r'[가-힣A-Za-z0-9]+')


class Spacer:
    def __init__(self, texts):
        self.w, self.b, self.p = Counter(), Counter(), Counter()
        for t in texts:
            ws = t.split()[:-1] if len(t.split()) > 2 else t.split()       # 줄 끝 낱말은 끊긴 것일 수 있어 세지 않습니다
            ws = [self.core(x) for x in ws[1:]]
            for x in ws:
                self.w[x] += 1
                for i in range(1, len(x)):
                    self.p[x[:i]] += 1
            for a, b in zip(ws, ws[1:]):
                if a and b:
                    self.b[a, b] += 1

    @staticmethod
    def core(x):
        m = re.findall(r'[가-힣A-Za-z0-9]+', x)
        return m[-1] if m else ''

    def joined(self, prev, nxt, hint=None):
        """줄 끝 prev 와 다음 줄 nxt 를 붙여 쓰면 True. hint: 원본 줄 끝에 빈칸이 있으면 False, 없으면 True, 모르면 None"""
        a, b = prev.split()[-1], nxt.split()[0]
        if re.search(r'[,.:;?!·ㆍ･․∙]$', a):
            return bool(re.search(r'[·ㆍ]$', a)) or bool(re.search(r'\d\.$', a) and re.match(r'\d', b) and False)
        if re.match(r'[,.)\]」』”’%·ㆍ:;]', b):
            return True
        if re.search(r'[(\[「『“‘]$', a):
            return True
        if re.search(r'[)\]」』”’\'"]$', a):
            return bool(JOSA.match(b))
        if re.match(r'[(]', b):
            return bool(re.search(r'[가-힣]$', a)) and self.glue_paren
        if not re.match(r'[가-힣A-Za-z0-9]', b):
            return False
        if re.search(r'제$', a) and re.match(r'\d', b) or re.search(r'제\d+$', a) and re.match(r'(?:조|항|호|장|절)', b) or re.search(r'\d$', a) and re.match(r'(?:조|항|호|년|월|일|시간|개월|명|인|원|만|천|억|점|회|주|차|세|호봉|퍼센트|%|\d)', b):
            return True
        x, y = re.findall(r'[가-힣A-Za-z0-9]+$', a), re.match(r'[가-힣A-Za-z0-9]+', b).group(0)
        if not x:
            return False
        x = x[-1]
        g, s = self.w[x + y], self.b[x, y]
        if g + s >= 3 and max(g, s) > 3 * min(g, s) or hint is None and g + s:
            return g > s
        if hint is not None:
            return hint
        # 붙인 꼴도 띄운 꼴도 처음 봄: 앞뒤 조각이 저마다 낱말로 쓰이는지
        best = max((i for i in range(len(y), 0, -1) if self.w[x + y[:i]] + self.p[x + y[:i]] > 0), default=0)
        wx, wy = self.w[x], self.w[y] + self.p[y] * .3
        if len(y) > 1 and best >= 1 and self.w[x + y[:best]] * 2 + self.p[x + y[:best]] > wx * 1.0:
            return True
        if wx == 0:
            return True if wy < 3 or len(x) == 1 else self.p[x] > 0
        if wy == 0 and len(y) <= 3:
            return self.p[x] > wx
        return False

    glue_paren = True


def heavy(r):
    return r['s'] >= 1.1


def same_para(a, b, right, flags):
    """b 줄이 a 줄에서 이어지는 줄인지. flags: 줄 끝 빈칸을 믿을 수 있는 자료"""
    t, n = a['t'], b['t']
    if a.get('tb') or b.get('tb') or a.get('mc') or b.get('mc') or not t or not n:
        return False
    if MARK.match(n) or HEADS.match(t) or HEADS.match(n) or 'z' not in a or 'z' not in b:
        return False
    if abs(a['z'] - b['z']) > .13 * max(a['z'], b['z']) and not (a.get('o') and abs(a['z'] - b['z']) < .4 * max(a['z'], b['z'])):
        return False
    if a['p'] == b['p']:
        gap, h = b['y0'] - a['y1'], max(a['y1'] - a['y0'], .008)
        if gap > 1.35 * h or gap < -1.2 * h:
            return False
    elif b['p'] - a['p'] > 1 or STOP.search(t):
        return False
    if re.match(r'^[(（](?:[가-힣]{2,12}[- ]?\d|행정해석|대법|근로|노사|노조)', n) and re.search(r'\d{4}?\.?\s?\d{1,2}\.\s?\d{1,2}\.?\s?[)）]$', n):
        return False                                                      # 회시 끝의 문서번호 줄
    ch = (a['x1'] - a['x0']) / max(6, len(t))
    full = a['x1'] >= right - max(1.7 * ch, .012)
    if heavy(a) != heavy(b):
        return False
    if full:
        return not (STOP.search(t) and b['x0'] > a['x0'] + .008) and not (STOP.search(t) and flags and a.get('sp') == 0 and False)
    first = len(n.split()[0]) * ch
    if a['x1'] + first > right - .004 and not STOP.search(t):              # 다음 낱말이 들어갈 자리가 없어 넘긴 줄
        return True
    return len(t) > 14 and not ENDS.search(t) and abs(a['x0'] - b['x0']) < .09 and a['x1'] > a['x0'] + (right - a['x0']) * .72


def right_edges(rows):
    """줄마다 둘레 본문의 오른쪽 끝."""
    out = []
    for i, r in enumerate(rows):
        if 'x0' not in r:
            out.append(1)
            continue
        v = [x['x1'] for x in rows[max(0, i - 6):i + 7] if 'x0' in x and x['p'] == r['p'] and not x.get('tb') and not x.get('mc') and abs(x['z'] - r['z']) < .25 * r['z'] and x['x0'] < r['x1']]
        out.append(max(v or [r['x1']]))
    return out


def flow(rows, spacer, flags):
    """→ [(글, 자리)] 자리 = [쪽, 위, 아래, 왼쪽, 오른쪽] (천분율). 문단이 쪽을 넘으면 첫 쪽의 자리"""
    out, R = [], right_edges(rows)
    prev = None
    for r, right in zip(rows, R):
        box = [r['p'], r['y0'], r['y1'], r['x0'], r['x1']] if 'x0' in r else None
        if prev and same_para(prev, r, prevR, flags):
            t = out[-1][0]
            glue = spacer.joined(t, r['t'], prev['sp'] == 0 if flags and prev.get('sp') in (0, 1) else None)
            out[-1][0] = t + ('' if glue else ' ') + r['t']
            b = out[-1][1]
            if b and box and b[0] == box[0]:
                b[2], b[3], b[4] = max(b[2], box[2]), min(b[3], box[3]), max(b[4], box[4])
        else:
            out.append([r['t'], box])
        prev, prevR = r, right
    return out


# ---------- 줄이 그어진 표 ----------
def tables(pieces, V, H, spacer, flags, avoid):
    """줄 조각 [y0, x0, x1, 글, 크기비, 굵기, y1, 크기, 빈칸] 가운데 표에 든 것을 「| 칸 | 칸 |」 줄로 바꿉니다.
    → 바뀐 조각 목록. 바꾼 줄은 10번째 값이 1"""
    if len(V) < 2 or len(H) < 3:
        return pieces
    e = .006

    def cell(l):
        cx, cy = (l[1] + l[2]) / 2, (l[0] + l[6]) / 2
        vs = sorted({v[0] for v in V if v[1] - e <= cy <= v[2] + e})
        hs = sorted({h[0] for h in H if h[1] - e <= cx <= h[2] + e})
        lf, rt = max([x for x in vs if x < cx], default=None), min([x for x in vs if x > cx], default=None)
        tp, bt = max([y for y in hs if y < cy], default=None), min([y for y in hs if y > cy], default=None)
        if tp is None or bt is None or lf is None and rt is None:
            return None
        if lf is not None and l[1] < lf - .02 or rt is not None and l[2] > rt + .02:
            return None                                                   # 칸을 넘는 글은 표가 아님
        q = lambda v, d: d if v is None else round(v, 2)
        return q(tp, 0), q(lf, 0), q(bt, 1), q(rt, 1)

    cells, order = {}, {}
    for i, l in enumerate(pieces):
        c = cell(l)
        if c:
            cells.setdefault(c, []).append(l)
    # 위아래·옆으로 붙은 칸끼리 한 표
    keys, seen, groups = list(cells), set(), []
    for k in keys:
        if k in seen:
            continue
        g, st = [], [k]
        seen.add(k)
        while st:
            a = st.pop()
            g.append(a)
            for b in keys:
                if b not in seen and (min(a[2], b[2]) - max(a[0], b[0]) > .004 and (abs(a[3] - b[1]) < .02 or abs(b[3] - a[1]) < .02) or min(a[3], b[3]) - max(a[1], b[1]) > .01 and (abs(a[2] - b[0]) < .012 or abs(b[2] - a[0]) < .012)):
                    seen.add(b)
                    st.append(b)
        groups.append(g)
    drop, add = set(), []
    for g in groups:
        tops, lefts = sorted({c[0] for c in g}), {c[1] for c in g}
        beside = sum(1 for a in g if any(b[1] > a[1] and abs(a[0] - b[0]) < .006 for b in g))
        n = sum(len(l[3]) for c in g for l in cells[c])
        if len(g) < 4 or len(tops) < 2 or len(lefts) < 2 or beside < 2 or n / len(g) > 170 or max(sum(len(l[3]) for l in cells[c]) for c in g) > 900:
            continue
        if any(avoid(l[3]) for c in g for l in cells[c]):
            continue
        rows = []
        for t in tops:
            if rows and t - rows[-1][0] < .006:
                rows[-1][1].extend(c for c in g if c[0] == t)
            else:
                rows.append((t, [c for c in g if c[0] == t]))
        for t, cs in rows:
            if len(cs) == 1:                                              # 한 칸으로 합친 줄은 보통 글로 둡니다
                continue
            txt = []
            for c in sorted(cs, key=lambda c: c[1]):
                ls = sorted(cells[c], key=lambda l: (round(l[0], 2), l[1]))
                line = []
                for l in ls:                                              # 같은 높이의 조각은 한 줄로
                    if line and abs(l[0] - line[-1]['y0']) < .007:
                        line[-1]['t'] += ' ' + l[3]
                        line[-1]['x1'], line[-1]['sp'] = l[2], l[8]
                    else:
                        line.append(dict(p=1, t=l[3], s=1, z=l[7], x0=l[1], x1=l[2], y0=l[0], y1=l[6], sp=l[8]))
                txt.append('  '.join(x[0] for x in flow(line, spacer, False)).replace('|', '｜'))
                drop.update(id(l) for l in ls)
            ls = [l for c in cs for l in cells[c]]
            add.append([min(l[0] for l in ls), min(l[1] for l in ls), max(l[2] for l in ls), '| ' + ' | '.join(txt) + ' |', 1, 0, max(l[6] for l in ls), ls[0][7], -1, 1])
    return [l for l in pieces if id(l) not in drop] + add
