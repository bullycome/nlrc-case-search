"""고용노동부 질의회시집(PDF) → 회시 한 건씩. build.mjs 가 읽는 <작업 폴더>/g.json 을 만듭니다.

python3 tools/interp/books.py <줄 목록 폴더> <작업 폴더> [docs/interp/data.gz]
  - 줄 목록은 tools/guides/extract.py 가 만드는 <작업 폴더>/lines 와 같은 꼴입니다([x0, y0, x1, y1, 글자 크기, 굵게, 글]).
  - 회시 끝에 오른쪽으로 붙은 「(부서-번호, 날짜)」 줄까지를 한 건으로 봅니다. 그 줄이 없거나 문자인식이 필요한 쪽은 넣지 않습니다.
  - 글은 고치지 않습니다. 머리말·쪽번호를 빼고, 줄 끝에서 끊긴 문장을 잇고, 책에 그려진 질의·회시 표지를 【질의】【회시】로 적습니다.
"""
import gzip
import json
import os
import re
import sys
from collections import Counter

BOOKS = {                                                                 # head: 이보다 위는 머리말, foot: 이보다 아래는 꼬리말
    'fixed-qa-2024': dict(size=(11.9,), src='기간제법 질의회시집(2024. 12.)', cat='기간제·파견·차별', head=.11, foot=.925),
    'equal-qa-2018': dict(size=(13.6, 17.9), src='고용평등 및 일·가정 양립 지원 질의회시집(2018. 6.)', cat='모성보호·고용평등', head=.12, foot=.825),
    'sapa-qa-2026': dict(law=1, size=(12.5,), src='중대재해처벌법 중대산업재해 질의회시집(2026. 6.)', cat='산업안전보건', head=.1, foot=.925),
    'sapa-qa-2023': dict(law=1, size=(12.0,), src='중대재해처벌법 중대산업재해 질의회시집(2023. 5.)', cat='산업안전보건', head=.1, foot=.925),
    'heat-qa-2026': dict(size=(13.4, 14.6), src='폭염 관련 산업안전보건규칙 질의회시집(2026. 5.)', cat='산업안전보건', head=.1, foot=.91),
    'const-cost-2025': dict(src='건설업 산업안전보건관리비 해설 및 질의회시집(2025. 6.)', cat='산업안전보건', head=.08, foot=.9, first=86, inner=1),
    'ret-qa-2022': dict(size=(11.4,), src='근로자퇴직급여 보장법 질의회시집(2022. 1.)', cat='퇴직급여', head=.115, foot=.92, side=.9, sizes=(11.4, 10.7)),
    'welfare-qa-2022': dict(size=(12.0,), src='근로복지기본법 질의회시집(2022. 2.)', cat='근로복지·우리사주', head=.1, foot=.905),
    'welfare-qa-2019': dict(size=(12.0,), src='근로복지기본법 질의회시집(2019. 8.)', cat='근로복지·우리사주', head=.125, foot=.905),
    # gap: 질의·회시 표지가 그림이고 글자 크기도 같은 책. 제목 다음의 넓은 빈자리(표지 자리)로 회시의 시작을 찾습니다.
    'fund-qa-2025': dict(src='사내 및 공동근로복지기금 질의회시집(2025. 10.)', cat='근로복지·우리사주', head=.09, foot=.925, side=.9, size=(13.7, 14), gap=.062, top=.105),
    'wage-qa-2019': dict(src='임금채권보장법 질의회시집(2019. 1.)', cat='근로기준·임금·근로시간', head=.12, foot=.905, size=(11.4,), gap=.062, top=.147),
    'ret-qa-2019': dict(src='근로자퇴직급여 보장법 질의회시집(2019. 1.)', cat='퇴직급여', head=.12, foot=.905, size=(11.4,), gap=.062, top=.147),
}
# 한글(HWP) 책: 문단 목록 {"t": [...]}. after: 표 안에 짜여 있어 질의·회시 표지가 그 칸의 첫 문단 뒤에 나오는 책
HWP = {
    '1294706234567_1': dict(src='기간제법 및 파견법 질의회시집(2010)', cat='기간제·파견·차별'),
    '1274680139126_1': dict(src='직업능력개발사업 질의회시집(2009. 12.)', cat='고용보험·고용서비스'),
    '1238633240738_1': dict(src='노동조합 및 노동관계조정법 질의회시 모음집(2009)', cat='노동조합·교섭'),
    '1205730510962_1': dict(src='직업능력개발사업 질의회시 모음집(2008)', cat='고용보험·고용서비스'),
    '1187059787477_1': dict(src='노동조합 및 노동관계조정법 질의회시집(2007)', cat='노동조합·교섭'),
    '1175667638622_1': dict(src='근로자퇴직급여 보장법 행정해석모음집(2007. 3.)', cat='퇴직급여'),
    '1174373898454_1': dict(src='고용평등 및 모성보호 질의회시집(2007)', cat='모성보호·고용평등', after=1),
    '1173141048169_1': dict(src='근로기준법 질의회시집(2007)', cat='근로기준·임금·근로시간'),
    '1176275548267_1': dict(src='임금채권보장법 행정해석모음집(2007)', cat='근로기준·임금·근로시간'),
    '1170228951581_1': dict(src='퇴직연금 질의회시집(2006. 8.~11.)', cat='퇴직급여'),
    '8008_1': dict(src='퇴직연금 질의회시집(2006. 7.)', cat='퇴직급여'),
    '8007_1': dict(src='퇴직금 질의회시집(2006. 7.)', cat='퇴직급여'),
    '7957_1': dict(src='퇴직연금 질의회시집(2006. 6.)', cat='퇴직급여'),
    '7538_1': dict(src='근로자퇴직급여 보장법 질의회시집(2006. 3.)', cat='퇴직급여'),
    '7538_2': dict(src='근로자퇴직급여 보장법 질의회시집(2006. 3.)', cat='퇴직급여'),
    '7538_3': dict(src='근로자퇴직급여 보장법 질의회시집(2006. 3.)', cat='퇴직급여'),
    '7118_1': dict(src='근로기준법 질의회시집(2005)', cat='근로기준·임금·근로시간'),
    '7146_2': dict(src='고용보험법 질의회시집(1995-2005)', cat='고용보험·고용서비스'),
    '6087_1': dict(src='고용평등 및 모성보호 질의회시집(2003. 12.)', cat='모성보호·고용평등', after=1),
    '5969_1': dict(src='근로기준법 질의회시집(2003)', cat='근로기준·임금·근로시간'),
    '5692_1': dict(src='임금채권보장법 질의회시집(2002)', cat='근로기준·임금·근로시간'),
    '5767_1': dict(src='남녀고용평등법 질의회시집(2000. 12.)', cat='모성보호·고용평등', after=1),
    '5707_1': dict(src='근로기준법 질의회시집(2000)', cat='근로기준·임금·근로시간'),
    '5705_1': dict(src='근로기준법 질의회시집(2000)', cat='근로기준·임금·근로시간'),
    '5704_1': dict(src='근로기준법 질의회시집(1999)', cat='근로기준·임금·근로시간'),
}
ONE = r"([가-힣][가-힣A-Za-z\s]*[-‒–—－]?\s*[\d\-‒–—]*\d)\s*[,.]\s*[‘’'`´ʼʻ]?(\d{2,4})\s*[.\-]\s*(\d{1,2})\s*[.\-]\s*(\d{1,2})\s*\.?"
SIGN = re.compile(r'^[(（]\s*' + ONE + r'\s*[)）]\s*[.,]?$')
LABEL = re.compile(r'^(?:[QA]\s*)?(질\s?의|회\s?시|회\s?신)$')
BUL = str.maketrans({'\uf09f': '•', '\uf0a7': '▪', '\uf06f': '□', '\uf0b7': '•', '\u200b': '', '\xa0': ' ', '\xad': '', '\ufffd': ' ', '･': '·', '\ufeff': ''})
START = re.compile(r'^(?:[-–‒‑‣▸▪•∙∘○◦ㅇ□■※*☞→◇◆▶➔⇒·]|[①-⑳㉠-㉯]|[(（〔\[<【]|\d{1,2}[.)]\s|[가-하][.)]\s|[‘’\'"“]?[\'‘ʼ]?\d{2}\.\s?\d{1,2}[.월])')


def clean(t):
    t = re.sub(r'[\uE000-\uF8FF\U000F0000-\U0010FFFF\x00-\x1f]', '', t.translate(BUL))
    return re.sub(r'[ \t\u3000]{2,}', ' ', t)


def rows_of(pages, b):
    """→ [쪽, y0, x0, x1, 크기, 굵게, 글]. 같은 높이의 조각은 한 줄로 잇고, 질의·회시 표지는 따로 둡니다."""
    out, cut = [], Counter()
    for n, p in enumerate(pages, 1):
        if n < b.get('first', 1):
            continue
        rows, labels = [], []
        for x0, y0, x1, y1, s, bold, t in sorted(p['l'], key=lambda l: (l[1], l[0])):
            t = clean(t)
            if not t.strip():
                continue
            if y0 < b['head'] or y0 > b['foot'] or x0 > b.get('side', 2):
                cut[t.strip()] += 1
                continue
            m = LABEL.match(t.strip())
            if m and x0 < .3:
                labels.append([n, y0, x0, x1, s, bold, '질의' if m.group(1)[0] == '질' else '회시', 1])
                continue
            r = rows[-1] if rows else None
            if r and abs(y0 - r[1]) < .0075 and x0 >= r[3] - .02:
                r[6] = r[6].rstrip() + ('  ' if x0 - r[3] > .03 else ' ') + t
                r[3], r[4], r[8] = x1, s if len(t) > r[8] else r[4], max(len(t), r[8])
            else:
                rows.append([n, y0, x0, x1, s, bold, t, 0, len(t)])
        for l in labels:                                                  # 표지는 그 높이에서 시작하는 줄 앞에. 여러 줄 가운데에 그려진 표지는 그 덩어리의 첫 줄 앞에 둡니다
            at = next((i for i, r in enumerate(rows) if not r[7] and r[1] >= l[1] - .014), len(rows))
            while at and at < len(rows) and not rows[at - 1][7] and rows[at][1] - rows[at - 1][1] < .029 and rows[at - 1][1] > l[1] - .06 and rows[at - 1][2] > l[3] and abs(rows[at - 1][4] - rows[at][4]) < .3:
                at -= 1
            rows.insert(at, l)
        if p.get('scan') or p.get('ocr'):
            rows.append([n, 1, 0, 0, 0, 0, '', 2])
        out += rows
    return out, cut


def cites(t):
    m = SIGN.match(t.strip())
    if not m:
        return None
    y, mo, d = int(m[2]), int(m[3]), int(m[4])
    y += 0 if y > 99 else 1900 if y > 60 else 2000
    if not (1980 < y < 2027 and 0 < mo < 13 and 0 < d < 32):
        return None
    return re.sub(r'\s*[-‒–—－]\s*', '-', re.sub(r'\s+', ' ', re.sub(r'^(?:관련\s*)?행정해석\s*', '', m[1]))).strip(), f'{y}-{mo:02d}-{d:02d}'


ANSWER = {'퇴직급여보장팀-814': '｢임금채권보장법｣ 제7조제2항제1호(구법', '근로복지과-511': '회시1)'}
PLAIN = {'근로복지과-4327', '퇴직연금복지과-2164', '근로복지과-3075', '근로복지과-3949'}      # 질의·회시로 나뉘지 않은 행정해석 시달
TAILS = set('으로 에서 하여 하고 하는 되는 한다 된다 이라 이며 이고 까지 부터 에게 에는 하지 하면 이나 라고 라는 으로서 으로써 입니다 습니다 합니다 됩니다 하였 있는'.split()) - {'있는'}


class Joiner:
    """줄 끝에서 끊긴 문장 잇기. 줄 끝에 빈칸이 남아 있으면 띄어 쓰고, 없으면 낱말이 쓰인 횟수를 견줍니다."""
    def __init__(self, texts):
        self.word = Counter(w for t in texts for w in re.findall(r'[가-힣A-Za-z\d]+', t))

        self.pair = None

    def learn(self, docs):
        T = [re.findall(r'[가-힣]+|[^가-힣\s]', l) and [re.findall(r'[가-힣]+', w) for w in l.split()] for x in docs for l in x.split('\n')]
        self.tok = Counter(g for l in T for w in l for g in w)
        self.pair_ = Counter((p[-1], q[0]) for l in T for p, q in zip(l, l[1:]) if p and q)

    def glue(self, a, b):
        if a.endswith(' '):
            return a.rstrip() + ' ' + b
        x, y = re.search(r'[가-힣]+$', a), re.match(r'[가-힣]+', b)
        if not x or not y:
            return a + ('' if re.search(r'[(「｢“‘\[·\-~]$', a) or re.match(r'[)」｣”’\],.·~]', b) or re.search(r'\d$', a) and re.match(r'[\d가-힣]', b) else '' if re.match(r'[가-힣]', b) and re.search(r'[」｣)\]”’A-Za-z]$', a) and re.match(r'(?:은|는|이|가|을|를|의|에|으로|로|와|과|상|및(?!\s)|도|만|에서|라|한다|함|인|호|항|조)', b) else ' ') + b
        if self.pair is not None:                                         # 줄 끝 빈칸이 없는 자료: 이미 실린 해석에서 붙여 쓴 횟수와 띄어 쓴 횟수를 견줍니다
            j, d = self.tok[x[0] + y[0]], self.pair[(x[0], y[0])]
            sp = d > j if j or d else self.tok[y[0]] > 3 and (self.tok[x[0]] > 3 or len(x[0]) > 3) and len(y[0]) > 1 and y[0] not in TAILS
            return a + (' ' if sp else '') + b
        w = self.word
        return a + ('' if w[x[0] + y[0]] >= min(w[x[0]], w[y[0]]) * .02 and w[x[0] + y[0]] > 0 or not w[x[0]] or not w[y[0]] else ' ') + b

    def text(self, rows):
        right = {}
        for r in rows:
            right[r[0]] = max(right.get(r[0], 0), r[3])
        out, prev = [], None
        for r in rows:
            t = r[6].strip() if not r[6].endswith(' ') else r[6].strip() + ' '
            wide = prev and prev[3] > min(right[prev[0]], .95) - (.05 if len(rows) > 6 else .03)
            if prev and wide and not START.match(t) and not re.search(r'(?:다|요|음|함|됨|임)\.\s*$', prev[6]) and abs(prev[4] - r[4]) < 1.6:
                out[-1] = self.glue(out[-1], t)
            else:
                out.append(t)
            prev = r
        return '\n'.join(re.sub(r'\s+$', '', x) for x in out)


def items(id_, b, pages, J):
    rows, cut = rows_of(pages, b)
    chunks, cur = [], []
    for r in rows:
        c = cites(r[6]) if not r[7] and r[2] > .3 else None
        cur.append(r)
        if c:
            chunks.append([cur, [c]])
            cur = []
    out, bad, drop = [], [], []
    for ch, cs in chunks:
        body = ch[:-1]
        if 'sizes' in b:
            T, Q = b['sizes']
            k = next((i for i in range(len(body) - 1, -1, -1) if abs(body[i][4] - T) < .06 and body[i][6].strip()[:1] != '※'), None)            # 번호 없이 끝난 앞 회시가 붙어 있으면 마지막 제목부터
            while k and abs(body[k - 1][4] - T) < .06:
                k -= 1
            if k and any(r[6].strip() for r in body[:k]):
                bad.append(('번호 없는 회시', cs, body[0][6]))
            q = k is not None and next((i for i in range(k, len(body)) if abs(body[i][4] - T) >= .06), None)
            if q:
                body = body[k:]
                q -= k
                a = next((i for i in range(q, len(body)) if body[i][4] >= 11 and body[i][2] < .222), None)
                if a is not None and a > q:
                    P = body[q][0]
                    body = body[:q] + [[P, 0, 0, 0, 0, 0, '질의', 1]] + body[q:a] + [[P, 0, 0, 0, 0, 0, '회시', 1]] + body[a:]
                else:
                    bad.append(('질의·회시 경계 없음', cs, body[0][6])); continue
            else:
                body = [r for r in body if r[1]]
        if 'gap' in b:
            ti = lambda r: b['size'][0] - .06 < r[4] < b['size'][-1] + .06 and r[6].strip()[:1] != '※'
            k = max((i for i, r in enumerate(body) if ti(r)), default=None)
            if k is not None and k + 1 < len(body):
                f = k
                while f and ti(body[f - 1]) and body[f - 1][0] == body[f][0]:
                    f -= 1
                if f and any(len(r[6].strip()) > 12 for r in body[:f]) and out:
                    bad.append(('제목 앞의 글', cs, ' '.join(r[6].strip() for r in body[:f])[:120]))
                cand = []
                for i in range(k + 2, len(body)):
                    x, y = body[i - 1], body[i]
                    d = y[1] - x[1] if x[0] == y[0] else y[1] - b['top'] if y[1] - b['top'] > .05 else 0
                    if d > (b['gap'] if x[0] == y[0] else 0):
                        cand.append((d, i))
                P, Q, A = body[k + 1][0], [0, 0, 0, 0, 0, '질의', 1, 0], [0, 0, 0, 0, 0, '회시', 1, 0]
                at = ANSWER.get(cs[-1][0])                                # 눈으로 보고 적어 둔 회시의 첫머리
                cand = [(1, i) for i in range(k + 1, len(body)) if body[i][6].strip().startswith(at)][:1] if at else cand
                num = [i for i in range(k + 1, len(body)) if re.fullmatch(r'\s*\d(?:\s*,\s*\d)*\s*', body[i][6])]
                if num and num[0] == k + 1 and len(num) > 1:              # 번호가 붙은 질의와 회시가 짝을 이루는 것: 같은 번호가 처음이면 질의, 다시 나오면 회시
                    seen = set()
                    for i in num:
                        g = re.findall(r'\d', body[i][6])
                        name = '회시' if set(g) <= seen else '질의'
                        seen |= set(g)
                        body[i] = [body[i][0], 0, 0, 0, 0, 0, f"{name} {','.join(g)}", 1, 0]
                    body = body[f:]
                elif cs[-1][0] in PLAIN:
                    body = body[f:k + 1] + [[P, 0, 0, 0, 0, 0, '내용', 1, 0]] + body[k + 1:]
                elif len(cand) == 1:
                    a = cand[0][1]
                    body = body[f:k + 1] + [[P] + Q] + body[k + 1:a] + [[body[a][0]] + A] + body[a:]
                else:
                    bad.append(('회시 시작을 찾지 못함(%d곳)' % len(cand), cs, body[f][6])); continue
        lab = [i for i, r in enumerate(body) if r[7] == 1]
        if 'size' in b and 'sizes' not in b and 'gap' not in b and lab:                      # 번호 없이 끝난 앞 회시가 붙어 있으면 마지막 제목부터 봅니다
            ti = lambda r: not r[7] and b['size'][0] - .16 < r[4] < b['size'][-1] + .16
            last = max((i for i in lab if body[i][6] == '질의' and any(ti(r) for r in body[max(0, i - 25):i])), key=lambda i: max(j for j in range(i) if ti(body[j])), default=None)
            if last is not None:
                j = max(j for j in range(last) if ti(body[j]))
                before = [i for i in lab if i < j]
                if before:
                    while j and (ti(body[j - 1]) or not body[j - 1][7] and re.fullmatch(r'[\d\s\-]{1,6}', body[j - 1][6])):
                        j -= 1
                    bad.append(('번호 없는 회시', cs, ' '.join(r[6] for r in body[:before[0]] if ti(r))[:200]))
                    body = body[j:]
                    lab = [i for i, r in enumerate(body) if r[7] == 1]
        if not lab or body[lab[0]][6][:2] not in ('질의', '내용'):
            if out and body and not lab and out[-1]['rows'][-1][0] >= body[0][0] - 1 and len(body) > 1 or out and not body:
                out[-1]['rows'] += out[-1]['end'] + body                  # 한 제목에 회시가 둘 이상인 것
                out[-1]['end'], out[-1]['c'] = [ch[-1]], out[-1]['c'] + cs
            else:
                bad.append(('질의 표지 없음', cs, ' '.join(r[6] for r in body[:3])[:80]))
            continue
        q = lab[0]
        if b.get('inner'):                                                # 제목이 질의 표지 아래 굵은 글자로 있는 책
            e = q + 1
            while e < len(body) and body[e][5] and not body[e][7]:
                e += 1
            title, rest = body[q + 1:e], [body[q]] + body[e:]
        else:
            title, rest = body[:q], body[q:]
            num = [r for r in title if re.fullmatch(r'\s*(?:\d{1,3}|\d{1,2}-\d{1,3}|\d{1,2}-|\d)\s*', r[6])]
            title = [r for r in title if r not in num and not r[7]]
            z = [i for i, r in enumerate(title) if b['size'][0] - .16 < r[4] < b['size'][-1] + .16]
            if not title and out and out[-1]['last'] >= body[0][0] - 1 and b.get('law') is None:      # 한 제목 아래 이어지는 다른 회시: 앞 제목을 그대로 씁니다
                out.append(dict(title=out[-1]['title'], rows=rest, end=[ch[-1]], c=list(cs), p=body[q][0], last=ch[-1][0])); continue
            if not z:
                bad.append(('제목 없음', cs, [(r[4], r[6]) for r in title[:4]])); continue
            e = z[-1]
            k = e
            while k and k - 1 in z and title[k][1] - title[k - 1][1] < .04 and title[k][0] == title[k - 1][0] and not re.match(r'\s*\d{1,3}(?:-\(?\d+\)?){0,2}(?:-\d+)?\.\s*\S', title[k][6]):
                k -= 1
            pre, title, rest = title[:k], title[k:e + 1], title[e + 1:] + rest     # 제목과 질의 표지 사이의 글(사실관계 등)은 본문 앞에 둡니다
            if out and not b.get('law'):                                  # 회시번호 뒤에 붙은 참고·변경 안내는 앞 회시의 끝에 둡니다
                note = [r for r in pre if not r[7] and r[4] < b['size'][0] - .1 and not re.search(r'·{4}|…{2}|^\s*제\s?\d+\s?장|질의회시집|^\s*\d\d?-?\d?\.\s*제\d+조|^\s*제\d+조제|^[\d\s-]*$', r[6])]
                out[-1]['end'] += note
                pre = [r for r in pre if r not in note]
            drop.extend(r[6] for r in pre if not r[7])
        rest = [r for r in rest if r[7] or r[6].strip()]
        if any(r[7] == 2 for r in rest):
            bad.append(('문자인식 쪽', cs, ' '.join(r[6] for r in title)[:80])); continue
        out.append(dict(title=title, rows=rest, end=[ch[-1]], c=list(cs), p=body[q][0], last=ch[-1][0]))
    res = []
    for o in out:
        t = J.text([[r[0], r[1], r[2], 1, r[4], r[5], r[6], 0] for r in o['title']]).replace('\n', ' ')
        t = re.sub(r'^\s*(?:제\s?\d장\s[^\d]{2,30}(?=\d+\.))?(?:\d{1,2}-(?:\(\d+\)-?)?\s?\d{1,3}\.?|\d{1,3}\s?[.)]|\d{1,3}(?=\s))\s*', '', re.sub(r'\s+', ' ', t)).strip()
        txt, seg, name = [], [], ''
        def put():
            if seg:
                txt.append((f'【{name}】\n' if name else '') + J.text(seg))
        for r in o['rows']:
            if r[7] == 1:
                put(); name, seg = r[6], []
            elif not r[7]:
                seg.append(r)
        put()
        if len(o['end']) > 1:
            txt.append(J.text(o['end'][1:]))
        mid = [r[6] for i, r in enumerate(o['rows']) if i and not r[7] and 'size' in b and b['size'][0] - .1 < r[4] < b['size'][-1] + .1 and o['title'] and abs(r[4] - o['title'][0][4]) < .1]
        if mid:
            bad.append(('본문 안에 제목 크기의 줄', o['c'], mid[:3]))
        res.append(dict(id=f"{id_}:{o['p']}:{o['c'][0][0].split('-')[-1]}", title=t, no=', '.join(dict.fromkeys(c[0] for c in o['c'])), date=o['c'][-1][1], src=b['src'], cat=b['cat'], text='\n\n'.join(txt), p=o['p'], labels=[r[6] for r in o['rows'] if r[7] == 1]))
    return res, bad, cut + Counter('*' + t.strip() for t in drop)


HLABEL = re.compile(r'^\W*(?:[QA]\s*)?(질\s*의|회\s*시|회\s*신|답\s*변)(?:\s*(?:내\s*용|요\s*지))?\W*$')


def hwp_items(id_, b, paras):
    T, out, bad, cur = [clean(t).strip() for t in paras], [], [], []
    for t in [t for t in T if t]:
        c = cites(t if t[0] in '(（' else f'({t})') if len(t) < 70 else None
        if not c or re.match(r'다|제\s?\d|법률|대통령령|개정|국행심', c[0]):
            cur.append(t)
            continue
        ch, cur = cur, []
        lab = [(i, HLABEL.match(x).group(1)[0]) for i, x in enumerate(ch) if HLABEL.match(x)]
        if b.get('after'):                                                # 표지를 그 칸의 첫 문단 앞으로
            for i, k in lab:
                if i and not HLABEL.match(ch[i - 1]):
                    ch[i - 1], ch[i] = ch[i], ch[i - 1]
            lab = [(i, HLABEL.match(x).group(1)[0]) for i, x in enumerate(ch) if HLABEL.match(x)]
        if out and lab:                                                   # 회시번호 뒤의 해설은 앞 회시에
            n = 0
            while n < lab[0][0] and re.match(r'※', ch[n]):
                out[-1]['text'] += ('\n\n' if not n else '\n') + ch[n]
                n += 1
        qs = [j for j, (i, k) in enumerate(lab) if k == '질']
        if not qs or not any(k != '질' for _, k in lab):
            bad.append(('질의·회시 표지 없음', [c], ' '.join(ch[:2])[:80])); continue
        j = next((j for j in reversed(qs) if not j or lab[j - 1][1] != '질'), qs[0])
        if j:
            bad.append(('번호 없는 회시', [c], ch[lab[0][0] - 1][:80] if lab[0][0] else ''))
        q = lab[j][0]
        head = [x for x in ch[:q] if not re.fullmatch(r'[\W\d]*', x)]
        title = re.sub(r'^\W*\d{1,3}(?:-\d{1,3})?\s*\.\s*|^[◈□■○▣]\s*', '', head[-1]) if head else ''
        if not title or len(title) > 130 or re.search(r'(?:다|음|함|임|됨)\.$', title) or CLOSE.search(title):
            bad.append(('제목 확인 필요', [c], title[:90])); continue
        text = ''
        for x in ch[q:]:
            m = HLABEL.match(x)
            text += (('\n\n' if text else '') + ('【질의】' if m.group(1)[0] == '질' else '【회시】')) if m else '\n' + x
        out.append(dict(id=f"{id_}:{len(out) + 1}:{c[0].split('-')[-1]}", title=re.sub(r'\s+', ' ', title), no=c[0], date=c[1], src=b['src'], cat=b['cat'], text=text, p=0, labels=[]))
    return out, bad


CLOSE = re.compile(r'^제\s?\d+\s?[장절조]|^[①-⑳]|^【')


def main():
    lines, work, data = (sys.argv + [''])[1:4]
    P = {k: json.load(open(os.path.join(lines, k + '.json'), encoding='utf8')) for k in BOOKS if os.path.exists(os.path.join(lines, k + '.json'))}
    J = Joiner([l[6] for p in P.values() for x in p for l in x['l']])
    if data:
        J.learn([x['title'] + '\n' + x['text'] for x in json.loads(gzip.open(data).read())['items'] if x['s'] != 'g'])
    every, report = [], {}
    for k, pages in P.items():
        J.pair = J.pair_ if data and 'gap' in BOOKS[k] else None
        r, bad, cut = items(k, BOOKS[k], pages, J)
        every += r
        report[k] = dict(bad=bad, cut=cut.most_common())
        print(k, '회시', len(r), '제외', len(bad), Counter(x[0] for x in bad))
    for k, b in HWP.items():
        f = os.path.join(lines, k + '.json')
        if os.path.exists(f):
            r, bad = hwp_items(k, b, json.load(open(f, encoding='utf8'))[0]['t'])
            every += r
            report[k] = dict(bad=bad, cut=[])
            print(k, b['src'], '회시', len(r), '제외', len(bad), Counter(x[0] for x in bad))
    json.dump(every, open(os.path.join(work, 'g.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=0)
    json.dump(report, open(os.path.join(work, 'g_report.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)


main()
