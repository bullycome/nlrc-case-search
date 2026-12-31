"""쪽별 줄 목록(extract.py 결과) → 검색 단위.

python3 units.py <작업 폴더> [--add <앞 units.json>]   →  <작업 폴더>/units.json
  - --add: 작업 폴더에 줄 목록이 있는 자료만 새로 나누고 나머지는 앞 결과를 그대로 씁니다(자료 한두 종을 더할 때).
  - 질의회시집: 회시 끝의 문서번호 표기 「(부서-번호, 날짜)」를 경계로 질의·회시 한 건을 한 단위로 둡니다.
  - 매뉴얼·지침·설명자료: 소제목(글자 크기·번호 꼴)을 경계로 나누고, 길면 문단 끝에서 자릅니다.
  - 분류표: 분류 번호마다 나눕니다.
  - 판례집: 번호 붙은 소제목과 판결 표시(【대법원 … 판결】, ☞)를 경계로 나누고, 상위 소제목은 경로로, 판결은 법원·선고일·사건번호로 적어 둡니다.
  - 본문은 고치지 않습니다. 쪽번호·머리말·옆 색인·차례만 뺍니다.
"""
import itertools
import json
import os
import re
import sys
from collections import Counter
from statistics import median

import flow as F

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = sys.argv[1]
MAXLEN, MINLEN = 1900, 160

Q = "['’‘ʼ`´\"]"
CITE = re.compile(r"[(（<\[{]?\s*(?:행정해석\s*)?([가-힣A-Za-z][^()（）<>\[\]]{1,28}?\s?\d*\s?[-‒–—~]\s?\d{1,5}(?:호)?)\s*[,.:;]?\s*" + Q +
                  r"{0,2}\s?(\d{2,4})\s?[.\-/년]\s?(\d{1,2})\s?[.\-/월]\s?(\d{1,2})\s?[.일]?\s?[)）>\]}]?\s*[.,]?\s*(?:참[조고])?[)）]?$")
MARK_Q = re.compile(r'^(?:Q\s?문$|[\W\dQA]*\s*(질\s?의|질의\s?내용|질의\s?요지)\s*\]?(?:$|\s{1,}))')
MARK_A = re.compile(r'^[^가-힣(「｢]{0,6}(회\s?시|회\s?신|답\s?변|답)\s*(내용)?\s*\]?(?:$|\s{1,})')
LEADER = re.compile(r'(?:[·․.‥…⋅∙‧]\s?){5,}|(?:[시이지의]{12,})')
CHAP = re.compile(r'^(?:제\s?\d+\s?[장편부절]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+[.\s]|[IVX]+\.|PART|Part)\s*\S')
HEAD = re.compile(r'^(?:Q\s?\d*[.\s]|Q\s?\d+$|[가-하]\.\s|제\d+조(?:의\d+)?\s?[(（]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+[.\s]|□|■|【|<\s?(?:사례|참고)|\(\d+[-‐]\d+\)|\d+[-‐]\d+[-‐]\d+$|\d\s-\s\d+$)')
NUM = re.compile(r'^(?:\d{1,2}(?:[-‐]\d{1,2}){0,2}[.)]?\s+\S|\d{1,2}\.\s?\S)')   # 번호로 시작하는 줄. 법조문의 호와 헷갈려 조건을 더 봅니다.
ENDS = re.compile(r'(?:다|음|함|임|됨|요|까|\?|지|것|란)[.?)\s]*$')
BUL = str.maketrans({'\uf09f': '•', '\uf0a7': '▪', '\uf06f': '□', '\uf0b7': '•', '\u200b': '', '\xa0': ' ', '\xad': '', '\ufffd': '', '･': '·', '\ufeff': ''})


def clean(t):
    t = t.translate(BUL).replace('－', '-')
    t = re.sub(r'^(?:\d{1,3}\s+)?근로기준법 질의회시집(?:\s+|$)', '', t)                  # 제목 줄에 붙은 머리말
    t = re.sub(r'[\uE000-\uF8FF\U000F0000-\U0010FFFF\x00-\x08\x0b-\x1f]', '', t)
    return re.sub(r"^[Oo] (?=[가-힣(「‘'“\d])", 'ㅇ ', re.sub(r'[ \t\u3000]{2,}', '  ', t).strip())


SPACER, FLAGS = None, False
QNO = re.compile(r'^Q\s?-\s?\d{1,3}$')                                     # 질문 번호만 있는 줄(byQ 자료)


def load(doc):
    """→ [{p:쪽, t:글, s:글자 크기 비율(1=본문), b:굵게, h:장 제목, o:문자인식}]"""
    pages = json.load(open(os.path.join(WORK, 'lines', doc['id'] + '.json'), encoding='utf8'))
    sizes = [l[4] for p in pages for l in p.get('l', []) if not p.get('ocr') or all(q.get('ocr') or not q.get('l') for q in pages) for _ in range(len(l[6]) // 10 + 1)]
    body = median(sizes) if sizes else 1
    key = lambda t: re.sub(r'[\d\s\W]', '', t)
    edge = Counter(k for p in pages for k in {key(l[6]) for l in p.get('l', []) if l[1] < .14 or l[3] > .9} if k)
    ocr_edge = Counter(k for p in pages if 't' in p and len(pages) > 1 for k in {key(t) for t in p['t'][:2] + p['t'][-2:]} if k)
    out, chap, chap_at, part = [], '', 0, 0
    for n, p in enumerate(pages, 1):
        if n in doc.get('skip', ()):
            continue
        rows = []
        if 'l' in p:
            ls = []
            for l in p['l']:
                t = clean(l[6])
                if not t:
                    continue
                if doc.get('byQ'):
                    if QNO.match(t):
                        ls.append([l[1], l[0], l[2], t, l[4] / body, l[5], l[3], l[4], l[7], 0])
                        continue
                elif (l[0] > .895 or l[2] < .1) and len(t) <= 14:          # 옆 색인
                    continue
                if not cite_of(t) and ((l[1] < .1 or l[3] > .9) and edge[key(l[6])] >= 3 or l[1] < .14 and edge[key(l[6])] >= 8):   # 머리말·꼬리말
                    m = re.sub(r'\s*\d+$', '', t)
                    if CHAP.match(m) or re.match(r'^\d+\.\s', m):
                        chap, chap_at = m, n
                    continue
                if (l[1] < .08 or l[3] > .9) and re.fullmatch(r'[-–—\s|｜]*\d{1,4}[-–—\s|｜]*', t):
                    continue
                ls.append([l[1], l[0], l[2], t, l[4] / body, l[5], l[3], l[4], l[7], 0])
            if not doc.get('byChar') and n not in range(*doc.get('cols', (0, 0))):
                ls = F.tables(ls, p.get('v', []), p.get('h', []), SPACER, FLAGS, lambda t: cite_of(t) or MARK_Q.match(t) or MARK_A.match(t) and len(t) < 12)
            for l in ls:                                                  # 두 줄 제목 옆 가운데에 놓인 번호는 첫 줄 앞으로
                if l[5] and re.fullmatch(r'\d{1,3}', l[3]):
                    side = sorted(r[0] for r in ls if l[2] <= r[1] < l[2] + .12 and r[6] > l[0] and r[0] < l[6])
                    if len(side) == 2 and side[0] < l[0] < side[1]:
                        l[0] = side[0]
            ls.sort(key=lambda l: (l[0], l[1]))
            if n in range(*doc.get('cols', (0, 0))):                      # 법·시행령 2단 대조표: 왼쪽 단을 다 읽고 오른쪽 단으로
                ls.sort(key=lambda l: l[1] > .503)
            for l in ls:                                                  # 같은 높이의 조각(표의 칸 등)을 한 줄로
                r = rows[-1] if rows else None
                if r and (r[9] == 1 or l[9] == 1):
                    rows.append(l)
                elif r and abs(l[0] - r[0]) < .007 and l[1] >= r[2] - .02:
                    r[3] += ('  ' if l[1] - r[2] > .03 else ' ') + l[3]
                    r[9] = 2 if l[1] - r[2] > .03 else r[9]                # 떨어진 조각을 한 줄로 모음(줄 없는 표 등)
                    r[2], r[8], r[6] = l[2], l[8], max(r[6], l[6])
                    r[4] = max(r[4], l[4]) if len(r[3]) < 60 else r[4]
                    r[7] = max(r[7], l[7])
                elif r and abs(l[0] - r[0]) < .012 and re.fullmatch(r'[\d\-.ⅠⅡⅢⅣⅤQA]{1,6}', r[3]) and l[1] >= r[2] - .02:
                    r[3] += ' ' + l[3]
                    r[2], r[8] = l[2], l[8]
                    r[4] = max(r[4], l[4])
                else:
                    rows.append(l)
            big = median([r[4] for r in rows]) if len(rows) > 12 else 1    # 쪽마다 본문 크기가 다른 자료가 있어 그 쪽의 본문에 맞춥니다
            rows = [dict(p=n, t=r[3], s=1 if r[9] == 1 else r[4] / max(1, big), b=r[5], z=r[7], x=r[2], x0=r[1], x1=r[2], y0=r[0], y1=r[6], sp=r[8], **({'tb': 1} if r[9] == 1 else {'mc': 1} if r[9] == 2 else {})) for r in rows]
            if p.get('ocr'):                                              # 그림에서 읽은 글자 크기는 들쭉날쭉해 제목을 가리는 데 쓰지 않습니다
                rows = [dict(r, s=1 if r.get('tb') else 0, b=0, o=1) for r in rows if re.search(r'[가-힣A-Za-z\d]', r['t'])]
        else:
            for i, t in enumerate(p['t']):
                t = clean(t)
                if not t or not re.search(r'[가-힣A-Za-z\d]', t) and not (doc.get('joinHead') and LONE.match(t)):
                    continue
                if len(pages) > 1 and not cite_of(t) and (i < 2 or i >= len(p['t']) - 2):
                    if ocr_edge[key(t)] >= 4 or re.fullmatch(r'[\W\d_ㅣ]*\d{1,4}[\W_ㅣ]*', t):
                        continue
                    if re.search(r'(?:질의회시집|제.?장\s?총\s?칙|제\s?\d+\s?장).{0,14}[|ㅣ｜]|[|ㅣ｜]\s?\d{1,3}\s?[|ㅣ｜]|\d*.{0,3}>>>|<<|^(?:부 록|붙임자료) <', t):
                        continue
                rows.append(dict(p=n, t=t, s=0, b=0, o=1 if p.get('ocr') else 0))
        if n - chap_at > 2:                                               # 머리말에 장 제목이 없는 쪽이 이어지면 지웁니다
            chap = ''
        if doc.get('joinHead'):
            rows = join_heads(rows)
        if doc.get('chapAt'):                                             # 쪽이 없는 한글 파일: 이 꼴의 줄이 나오면 장이 바뀐 것으로 봅니다(그 앞은 표지·차례)
            kept = []
            for r in rows:
                if re.match(doc['chapAt'], r['t']):
                    chap, chap_at, part = r['t'], n, part + 1
                if chap:
                    kept.append(dict(r, h=chap, k=part))
            out += kept
            continue
        text = [r['t'] for r in rows]
        numbered = sum(1 for t in text if re.search(r'\D\s\d{1,3}$', t) and not re.search(r'분의\s\d+$', t))
        lead = sum(1 for t in text if LEADER.search(t) or re.search(r'\S\s*(?:…+|\t)\s*\d{1,3}$', t) or re.search(r'[….]{2,}\s?\d{1,3}$', t))
        if ('l' in p or p.get('ocr')) and not doc.get('chap'):            # chap 을 적은 자료는 차례 쪽을 skip 에 적어 둡니다
            if lead >= 3 and lead / max(1, len(text)) > .2 or n < len(pages) * .1 and len(text) > 5 and numbered / len(text) > .3 or re.match(r'^(차\s*례|목\s*차|Contents|CONTENTS)', text[0] if text else ''):
                continue                                                  # 차례 쪽
        for at, name in doc.get('chap', ()):                              # 차례를 보고 적어 둔 장·절 이름
            if n >= at:
                chap, chap_at, part = name, n, at
        for r in rows:
            if LEADER.search(r['t']) or '\t' in r['t'] and re.search(r'\t\s*\d{1,3}$', r['t']):
                continue
            r['h'], r['k'] = chap, part
            out.append(r)
    return out


LONE = re.compile(r'^(?:([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ])|[\[【](?:별표|별지|붙임)\s?\d+(?:-\d+)?[\]】](?:\s*<신설>)?|(?:참고|붙임)\s?\d|<(?:부록|참고자료)>)$')


def join_heads(rows):
    """한글 파일에서 「Ⅰ」「[별표1]」과 제목이 다른 칸(줄)에 있는 것을 한 줄로 잇습니다. 제목이 앞 칸에 있으면 앞 줄과 잇습니다."""
    out, i = [], 0
    while i < len(rows):
        m, nxt = LONE.match(rows[i]['t']), rows[i + 1]['t'] if i + 1 < len(rows) else ''
        if not m:
            out.append(rows[i])
        elif re.match(r'[가-힣A-Za-z「]', nxt):
            out.append(dict(rows[i], t=(m.group(1) + '. ' if m.group(1) else rows[i]['t'] + ' ') + nxt))
            i += 1
        elif m.group(1) and out and len(out[-1]['t']) < 45:
            out[-1] = dict(out[-1], t=m.group(1) + '. ' + out[-1]['t'])
        else:
            out.append(rows[i])
        i += 1
    return out


FORM = re.compile(r'시트$|양식$|서식|질의문답서$|조회서$|회신서$|신청서$|계약서$|체크리스트$|심각도 파악$|통지문$')


def form_title(u):
    """조사 서식에서는 칸 속의 말(「해당없음」 등)이 제목으로 잡히므로 장 이름을 제목으로 씁니다."""
    t = u['title']
    if u['path'] and (FORM.search(u['path']) or re.search(r'[□☐○◯]|\(\s*\)|^(?:해당\s?없음|있음|없음|text)|^[^가-힣]*$', t) or len(re.findall('[가-힣]', t)) < 3):
        u['title'], u['path'] = u['path'], ''


def cite_of(t):
    m = CITE.search(t)
    if not m or len(m.group(1)) > 32:
        return None
    y, mo, d = int(m.group(2)), int(m.group(3)), int(m.group(4))
    if y < 100:
        y += 1900 if y > 60 else 2000
    if not (1960 < y < 2027 and 0 < mo < 13 and 0 < d < 32):
        return None
    no = re.sub(r'(?<=[가-힣])[가마막]?[&ㅅ]*(?=\s?[-‒–—~])', lambda x: '과' if re.search(r'정책|복지|법제|개선|기준|평등', m.group(1)) and x.group(0) else x.group(0), m.group(1))
    no = re.sub(r'\s?[-‒–—~]\s?', '-', re.sub(r'\s+', ' ', no)).strip()
    if re.search(r'법률|제\d+조|대법|판결|고시|시행|기간|개정', no):
        return None
    return {'no': no, 'd': f'{y}-{mo:02d}-{d:02d}', 'at': m.start()}


def is_title(r):
    t = r['t']
    return len(t) < 110 and (r['s'] >= 1.1 or r['b'] and not ENDS.search(t)) and re.search(r'[가-힣]{2}', t)


def respace(title, text):
    """여러 줄에 걸친 제목은 줄이 바뀐 자리의 띄어쓰기를 이어 놓은 본문에 맞춥니다."""
    k = re.sub(r'\s', '', title)
    if len(k) < 25:
        return title
    m = re.search(r'\s*'.join(map(re.escape, k)), text[:3000])
    return re.sub(r'\s+', ' ', m.group(0)) if m else title


def unit(rows, title='', cites=None, path=''):
    ps = F.flow(rows, SPACER, FLAGS)
    u = {'p': rows[0]['p'], 't': '\n'.join(x[0] for x in ps), 'title': respace(re.sub(r'\s+', ' ', title).strip(), '\n'.join(x[0] for x in ps))[:160], 'path': path or rows[0]['h']}
    if rows[-1]['p'] != u['p']:
        u['pe'] = rows[-1]['p']
    if all(x[1] for x in ps):                                             # 줄(문단)마다 원본의 자리: 「원본 자료 보기」가 찾은 대목으로 옮겨 갈 때 씁니다
        u['b'] = [[x[1][0] - u['p'], *(round(v * 1000) for v in x[1][1:])] for x in ps]
    if cites:
        u['c'] = [[c['no'], c['d']] for c in cites]
    if any(r.get('o') for r in rows):
        u['o'] = 1
    return u


def first_line(rows):
    """제목이 없을 때 보일 첫머리."""
    t = ''
    for r in rows[:6]:
        if len(re.findall('[가-힣]', r['t'])) >= 4 and not re.search(r'[ㄱ-ㅎㅏ-ㅣ]', r['t'].replace('ㅇ', '')) and not re.match(r'^\|.*\|$', r['t']):
            t += ' ' + r['t']
            if len(t) > 40 or ENDS.search(r['t']):
                break
    return re.sub(r'^[\s□■○ㅇ•▪∘∙*\-–‑|]+', '', t)[:90] or rows[0]['t'][:60]


def qa_title(rows):
    """질의 표시 앞에 놓인 제목. 없으면 질의 첫 문장."""
    head = []
    for i, r in enumerate(rows[:9]):
        t = r['t']
        m = MARK_Q.match(t) or MARK_A.match(t)
        if m:
            rest = t[m.end():].strip()
            if head:
                break
            if rest and len(rest) > 5:
                head = [rest]
                nx = rows[i + 1] if i + 1 < len(rows) else None
                if nx and abs(nx['s'] - r['s']) < .02 and r['s'] >= 1.03 and not ENDS.search(rest):
                    head.append(nx['t'])
            else:
                for x in rows[i + 1:i + 4]:
                    head.append(x['t'])
                    if ENDS.search(x['t']):
                        break
            break
        if CHAP.match(t) and len(t) < 40:
            continue
        if i < 2 and (re.fullmatch(r'[가-힣 ,·]{2,20} \d{1,2}', t) or re.fullmatch(r'[\d\s\-‐.]{1,8}', t) or re.fullmatch(r'(?:2022 )?[가-힣｢｣「」\s]+질의회시집', t)):
            continue                                                      # 장 표지·번호만 있는 줄
        if head and (r['s'] < rows[0]['s'] - .02 or len(head[-1]) > 12 and re.search(r'(?:여부|관련|\?|범위|기준|방법)\)?$', head[-1])):
            break
        head.append(t)
    else:
        head = head[:2]
    t = ' '.join(head[:4]) or first_line(rows)
    t = re.sub(r'^(?:2022 )?[가-힣｢｣「」]+(?:법)? 질의회시집\s+', '', t)
    if rows[0].get('o'):                                                  # 문자인식 자료: 제목 끝과 앞머리의 잡티를 자릅니다
        m = re.search(r'^.{12,}?(?:여부|는지|은지|인지|한지|\?)(?=[\s.?)]|$)', t)
        t = re.sub(r'^(?:[^가-힣\s]{1,3}\s|[가-힣]{1,2}[.]?\s(?=노사|근로|협의|회사|정기|사업))+', '', m.group(0) if m else t)
    t = re.sub(r'^[\W_]*(?:\d{1,3}(?:[-‐]\d{1,3})*[.)]?\s+|\d{1,3}(?:[-‐]\d{1,3})+[.)]?\s*|\d{1,3}\.\s*)', '', t)
    return re.sub(r'^[\W_]+(?=[가-힣A-Za-z])', '', t) if not re.match(r'^[(「｢\[<“‘\'"]', t) else t


def split_long(rows, limit):
    """긴 단위를 문단 끝에서 나눕니다."""
    out, cur, n = [], [], 0
    for r in rows:
        if n > limit * .6 and (is_head(r) or r['s'] >= 1.1) or n > limit and ENDS.search(cur[-1]['t']) or n > limit * 1.4:
            out.append(cur)
            cur, n = [], 0
        cur.append(r)
        n += len(r['t'])
    if cur:
        if out and n < MINLEN:
            out[-1] += cur
        else:
            out.append(cur)
    return out


def qa_units(rows):
    out, cur, cites, last_no = [], [], [], 0

    def flush():
        nonlocal cur, cites
        body = [r for r in cur if not (CHAP.match(r['t']) and len(r['t']) < 40 and r is cur[0])] or cur
        if body and sum(len(r['t']) for r in body) > 25:
            title = qa_title(body)
            if cites or sum(len(r['t']) for r in body) < 5000:
                out.append(unit(body, title, cites))
            else:
                parts = split_long(body, MAXLEN)
                out.extend(unit(x, title if i == 0 else sec_title(x) or title, None) for i, x in enumerate(parts))
        cur, cites = [], []

    answered = closed = False
    for r in rows:
        t = r['t']
        c = cite_of(t)
        num = re.match(r'^(\d{1,3})\s?\.\s?\S', t)
        starts = bool(is_title(r) and r['s'] >= 1.1) or bool(r['s'] == 0 and num and int(num.group(1)) in range(last_no + 1, last_no + 5)) \
            or bool(r['s'] == 0 and re.match(r'^\s?\d{1,2}-\d{1,2}\.', t))
        if closed and not (c and c['at'] < 3) and not re.search(r'폐기|변경됨|※', t[:60]):
            flush()
            answered = closed = False
        elif starts and answered and not closed:
            flush()
            answered = False
        if r['s'] == 0 and num and int(num.group(1)) in range(last_no + 1, last_no + 5) and (answered or len(cur) < 3):
            last_no = int(num.group(1))
        cur.append(r)
        if MARK_A.match(t) or re.match(r'^☞', t):
            answered = True
        if c:
            own = c['at'] < 3 or len(t) - c['at'] > len(t) * .85
            if own or t.endswith((')', '>', '.')) and answered and c['at'] > 0 and re.search(r'(?:다|음|함|임|됨|요)\.?\s*[(<]?$', t[:c['at'] + 1]):
                cites.append(c)
                closed = own
    flush()
    return out


def is_head(r):
    t = r['t']
    if r['s'] == 0 and 12 < len(t) < 70 and t.endswith(('나요?', '까요?', '니까?')):
        return True
    if is_title(r) and r['s'] >= 1.1 or HEAD.match(t) and len(t) < 90:
        return True
    if not NUM.match(t) or len(t) > 80 or re.search(r'(?:경우|사람|자|사항|기간|사업|업무|것|금액)\W{0,3}$', t):
        return False
    return t.rstrip().endswith('?') or (r['b'] or r['s'] >= 1.04) and not re.search(r'다\.$', t) or r['s'] == 0 and len(t) < 40


def is_question(r):
    return bool(re.match(r'^(?:Q\s?\d*[.\s-]|Q\s?\d+$|\(\d+-\d+\)|질문|\d+[-‐]\d+[-‐]\d+$)', r['t']) or r['s'] == 0 and 12 < len(r['t']) < 70 and r['t'].endswith(('나요?', '까요?', '니까?')) or is_head(r) and r['t'].rstrip().endswith('?'))


def sec_title(rows):
    """소제목. 두세 줄로 나뉜 제목은 이어 붙입니다."""
    for i, r in enumerate(rows[:3]):
        if not is_head(r) or re.match(r'^\|.*\|$', r['t']):
            continue
        t = r['t']
        if re.fullmatch(r'\d+(?:\s?[-‐]\s?\d+){1,2}|Q\s?\d+', t):
            return first_line(rows[i + 1:i + 5])
        for x in rows[i + 1:i + 3]:
            if len(t) > 5 and (ENDS.search(t) and len(t) > 12 or not (is_question(r) or len(t) < 6) and not (r['s'] >= 1.1 and abs(x['s'] - r['s']) < .02)):
                break
            if CHAP.match(x['t']) or re.match(r'^[-○ㅇ•▪*※□☞]', x['t']):
                break
            t += ' ' + x['t']
        return re.sub(r'^(?:\d+[-‐]\d+[-‐]\d+ )?[□■○•▪\s]+', '', t)
    return ''


def manual_units(rows):
    secs, cur = [], []
    for r in rows:
        size = sum(len(x['t']) for x in cur)
        if cur and r['k'] != cur[0]['k'] or cur and not all(is_head(x) for x in cur) and is_head(r) and (size >= 420 or size >= 60 and is_question(r) or size >= 200 and r['s'] >= 1.25):
            secs.append(cur)
            cur = []
        cur.append(r)
    if cur:
        secs.append(cur)
    out, big = [], ''
    for s in secs:
        t, was = sec_title(s), big
        for i, r in enumerate(s):
            if (i < 3 and r['s'] >= 1.3 or CHAP.match(r['t'])) and 4 < len(r['t']) < 45 and not re.search(r'[?.다]$|\d$', r['t']):
                big = re.sub(r'^[□■○•▪\s]+', '', r['t'])
                was = big if i < 3 else was
        for i, x in enumerate(split_long(s, MAXLEN)):
            tt = sec_title(x) or (t if i == 0 else '') or first_line(x)
            if x[0].get('o'):                                             # 문자인식 자료는 원문자(①)와 Q 표시가 잡티로 읽힙니다
                tt = re.sub(r'^[^가-힣A-Za-z「『]+', '', tt) or tt
            out.append(unit(x, tt, [c for c in map(lambda r: cite_of(r['t']), x) if c and c['at'] < 3], s[0]['h'] or (was if was not in tt else '')))
    return out


COURT = re.compile(r"((?:대법원|헌법재판소|헌재|[가-힣]{2,4}(?:고등|지방|행정)법원|[가-힣]{2,4}(?:고법|지법|행법))(?:\s?[가-힣]{2,4}(?:지원|재판부))?(?:\s?\([가-힣]{2,4}\))?)\s*(\d{4})\s?\.\s*(\d{1,2})\s?\.\s*(\d{1,2})\s?\.?\s*(?:자\s*)?(?:선고\s*)?(\d{2,4}\s?[가-힣]{1,3}\s?\d+)")
LEVEL = [re.compile(r'^\d{1,2}\.\s*(?=[^\d\s])'), re.compile(r'^(?:\d{1,2}\.\d{1,2}\.?|[가-하]\.)\s*(?=[^\d\s])'), re.compile(r'^\d{1,2}\)\s*(?=\S)'), re.compile(r'^[가-하]\)\s*(?=\S)')]


def court_of(t):
    m = COURT.search(t)
    if not m or not (0 < int(m.group(3)) < 13 and 0 < int(m.group(4)) < 32):
        return None
    return [re.sub(r'\s+', '', m.group(1)), f'{m.group(2)}-{int(m.group(3)):02d}-{int(m.group(4)):02d}', re.sub(r'\s+', '', m.group(5))]


def case_units(rows, size):
    """판례집. size 이상인 글자로 쓴 번호 줄만 소제목으로 봅니다(판결문 안의 「1.」「가.」는 글자가 작습니다)."""
    def level(r):
        if r['z'] < size or len(r['t']) > 90 or re.search(r'선고\s?\d|판결\d*\)', r['t']):
            return None
        for k, x in enumerate(LEVEL):
            if x.match(r['t']) and not re.search(r'(?:다|함|음|임|됨)\.?$', r['t']):
                return k
        return None

    marks = [bool(re.match(r'^\s*(?:【|☞)', r['t']) and court_of(r['t'] + (rows[i + 1]['t'] if i + 1 < len(rows) else ''))) or bool(len(r['t']) < 45 and re.search(r'사건\s?(?:\([가-힣]{2,6}\))?$', r['t']) and r['z'] >= size and r['z'] < size + 1.5)
             for i, r in enumerate(rows)]
    secs, stack, i = [], [], 0
    cur = {'path': [], 'title': '', 'rows': [], 'case': 0}
    while i < len(rows):
        r = rows[i]
        if cur['rows'] and r['k'] != cur['rows'][0]['k']:
            secs.append(cur)
            stack = []
            cur = {'path': [], 'title': '', 'rows': [], 'case': 0}
        k = level(r)
        if k is not None:
            t, n = LEVEL[k].sub('', r['t']), 1
            while i + n < len(rows) and n < 4 and abs(rows[i + n]['z'] - r['z']) < .15 and rows[i + n - 1]['x'] > .82 and level(rows[i + n]) is None and not marks[i + n]:   # 줄 끝까지 찬 소제목은 다음 줄로 이어집니다
                t += ' ' + rows[i + n]['t']
                n += 1
            stack = [x for x in stack if x[0] < k] + [(k, re.sub(r'(?<=[^\d\s])\d{1,4}\)?$', '', t).strip())]
            if any(not x.get('hd') for x in cur['rows']):
                secs.append(cur)
                cur = {'path': [], 'title': '', 'rows': [], 'case': 0}
            cur.update(path=[x[1] for x in stack[:-1]], title=stack[-1][1])
            cur['rows'] += [dict(x, hd=1) for x in rows[i:i + n]]
            i += n
            continue
        if marks[i]:
            if cur['case'] and sum(len(x['t']) for x in cur['rows']) > 500 or sum(len(x['t']) for x in cur['rows']) > 1500:
                secs.append(cur)
                cur = {'path': [x[1] for x in stack[:-1]], 'title': stack[-1][1] if stack else '', 'rows': [], 'case': 0}
            cur['case'] += 1
        cur['rows'].append(r)
        i += 1
    secs.append(cur)
    out = []
    for g, s in enumerate(secs, 1):
        if not s['rows']:
            continue
        j, name = None, ''
        for i, r in enumerate(s['rows']):
            if re.match(r'^\s*(?:【|☞)', r['t']):
                j = court_of(r['t'] + ' ' + (s['rows'][i + 1]['t'] if i + 1 < len(s['rows']) else ''))
                if j:
                    break
            elif not name and re.search(r'^.{4,40}사건\s?(?:\([가-힣]{2,6}\))?$', r['t']) and r['z'] >= size and s['case']:
                name = r['t']
        parts = split_long(s['rows'], MAXLEN)
        for k, x in enumerate(parts):
            up = re.sub(r'^제\s?\d+[장절]\s*', '', (s['path'] or [x[0]['h'].split(' > ')[-1]])[-1])
            title = ' - '.join(t for t in (up if len(s['title']) < 9 and up != s['title'] else '', s['title'], name) if t) or first_line(x)   # 「개념」「의의」만으로는 무엇인지 알 수 없어 상위 소제목을 붙입니다
            u = unit(x, title, None, ' > '.join(t for t in [x[0]['h'], *s['path']] if t))
            if j:
                u['j'] = j
            if len(parts) > 1:
                u['g'], u['k'] = g, k + 1
            out.append(u)
    return out


def code_units(rows):
    """분류표(한국표준직업분류): 분류 번호를 제목으로, 세분류(4자리)마다 한 단위. 앞의 총설은 매뉴얼처럼, 영문 병기 목록은 길이로만 나눕니다."""
    at = [i for i, r in enumerate(rows) if re.match(r'^[ⅡⅢ]\. 분류항목', r['t'])]
    table, body = at[-2], at[-1]
    out = manual_units(rows[:table])
    for x in split_long(rows[table:body], MAXLEN):
        first = next((r['t'] for r in x if re.match(r'^\d+\s', r['t'])), '')
        out.append(unit(x, '분류항목표(영문 병기): ' + re.sub(r'\s+', ' ', first) + ' 부터', None, '한국표준직업분류 분류항목표'))
    secs, major = [], ''
    for r in rows[body + 1:]:
        m = re.match(r'^(\d{1,4})\s{2,}([가-힣].*)$', r['t'])               # 하위 목록은 빈칸이 하나라서 걸리지 않습니다
        if m or not secs:
            code = m.group(1) if m else ''
            if len(code) <= 2 and m:
                major = r['t']
            secs.append((re.sub(r'\s+', ' ', r['t']), re.sub(r'\s+', ' ', major), []))
        secs[-1][2].append(r)
    for title, path, x in secs:
        for k, part in enumerate(split_long(x, MAXLEN)):
            out.append(unit(part, title + (' (이어서)' if k else ''), None, '한국표준직업분류 ' + (path if path != title else '')))
    return out


def locate(us, f):
    """한글 파일 자료: PDF로 옮긴 원본(<id>.pos.json, 줄마다 [쪽, 위, 아래, 왼쪽, 오른쪽, 빈칸 뺀 글])에서 문단이 시작하는 자리를 찾습니다. 차례대로 찾고, 못 찾은 문단은 비워 둡니다."""
    if not os.path.exists(f):
        return
    L = json.load(open(f, encoding='utf8'))
    text, start = '', []
    for l in L:
        start.append(len(text))
        text += l[5]
    from bisect import bisect_right
    at = 0
    for u in us:
        box = []
        for t in u['t'].split('\n'):
            k = re.sub(r'[\s|]', '', t)
            i = -1
            if len(k) >= 5:
                i = text.find(k[:22], max(0, at - 1500), at + 5000)
                if i < 0:
                    i = text.find(k[:9], at, at + 2500)
                if i < 0 and len(k) >= 16 and text.count(k[:24]) == 1:     # 멀리 떨어졌으면 자료에 한 번만 나오는 글일 때만
                    i = text.find(k[:24])
            if i < 0:
                box.append(None)
                continue
            a, z = bisect_right(start, i) - 1, bisect_right(start, i + len(k) - 1) - 1
            same = [l for l in L[a:z + 1] if l[0] == L[a][0]]
            box.append([L[a][0] - u['p'], *(round(v * 1000) for v in (min(l[1] for l in same), max(l[2] for l in same), min(l[3] for l in same), max(l[4] for l in same)))])
            at = i + 1
        if any(box):
            u['b'] = box


def same_title(us):
    """길어서 나뉜 같은 제목의 이어진 항목을 판결처럼 같은 g 로 묶습니다. 화면은 목록에 한 번만 보이고 쪽을 합쳐 적습니다."""
    key = lambda u: (u['title'], u['path'], u.get('j'), u.get('c'))
    i = n = 0
    while i < len(us):
        z = i + 1
        while z < len(us) and not us[i].get('g') and not us[z].get('g') and key(us[z]) == key(us[i]):
            z += 1
        if z - i > 1:
            n += 1
            for k in range(i, z):
                us[k]['g'], us[k]['k'] = f's{n}', k - i + 1
        i = z


def q_units(rows):
    """질문마다 「Q-1」이 따로 적힌 문답집(byQ). 질문 하나를 한 단위로 둡니다. 번호 앞의 굵은 줄은 장 제목입니다."""
    secs = [[]]
    for r in rows:
        if QNO.match(r['t']):
            secs.append([])
        secs[-1].append(r)
    out, chap = [], ''
    for i, s in enumerate(secs):
        tail = s.pop()['t'] if i + 1 < len(secs) and len(s) > 1 and s[-1]['s'] >= 1.1 and len(s[-1]['t']) < 30 else ''
        if i:
            q = []
            for r in s[1:]:
                if re.match(r'^[○ㅇ◦□\-*※]', r['t']):
                    break
                q.append(r)
            out += [unit(x, re.sub(r'\s', '', s[0]['t']) + ' ' + ' '.join(t[0] for t in F.flow(q, SPACER, FLAGS)), None, chap) for x in split_long(s, MAXLEN)]
        elif s:
            out.append(unit(s, first_line(s)))
        chap = tail or chap
    return out


def ask_units(rows, ask):
    """질문 줄의 꼴(ask)을 적어 둔 문답 자료. 질문마다 한 단위이고 답의 첫 줄(○) 앞까지가 제목입니다."""
    starts = [i for i, r in enumerate(rows) if re.match(ask, r['t'])]
    out = [unit(rows[:starts[0]], first_line(rows[:starts[0]]))] if starts[0] else []
    for a, z in zip(starts, starts[1:] + [len(rows)]):
        body = rows[a:z]
        while len(body) > 1 and CHAP.match(body[-1]['t']) and len(body[-1]['t']) < 40:            # 다음 장의 이름은 앞 질문의 답이 아닙니다
            body.pop()
        head = list(itertools.takewhile(lambda r: not re.match(r'^[○ㅇ]', r['t']), body))
        out.append(unit(body, ' '.join(t[0] for t in F.flow(head, SPACER, FLAGS)), None))
    return out


def book_qa(rows):
    """편람 속 질의회시: 「번호와 제목 / Q 질의 / A 회시 / (문서번호, 날짜)」가 한 건입니다. 두 줄짜리 제목은 번호가 줄 사이에 놓입니다."""
    starts, titles = [], []
    for i, r in enumerate(rows):
        if not re.match(r'^Q\s*질의$', r['t']):
            continue
        no = next((k for k in range(i - 1, max(-1, i - 4), -1) if rows[k]['p'] == r['p'] and rows[k]['s'] > 1.2 and re.match(r'^\d{1,3}(?:\s|$)', rows[k]['t'])), None)
        near = [k for k in range(max(0, i - 4), i) if no is not None and rows[k]['p'] == r['p'] and abs(rows[k]['y0'] - rows[no]['y0']) < .03]
        starts.append(near[0] if near else i)
        titles.append(' '.join(x for x in (re.sub(r'^\d{1,3}(?:\s+|$)', '', rows[k]['t']) if k == no else rows[k]['t'] for k in near) if x))
    out = []
    for a, z, t in zip(starts, starts[1:] + [len(rows)], titles):
        body = [r for r in rows[a:z] if not re.fullmatch(r'\d{1,3}', r['t']) or r['s'] < 1.2]      # 제목 사이의 번호
        while len(body) > 1 and re.search(r'질의회시$', body[-1]['t']) and body[-1]['s'] > 1.1:          # 다음 갈래의 이름
            body.pop()
        cites = [c for c in (cite_of(r['t']) for r in body[-6:]) if c and c['at'] < 3]
        out.append(unit(body, t or qa_title(body), cites))
    return out


LAWBOX = re.compile(r'^【([^】]+)】$')
BOX = re.compile(r'^(?:주의|참고|예시|TIP|자료|(Q&A))\s{2,}(?=\S)')                    # 안내서의 상자 제목


def book_units(rows, size, head='$^', least=700):
    """편람 본문: size 이상인 글자로 쓴 줄과 head 꼴인 줄만 소제목으로 봅니다. least 자가 넘는 소제목은 작은 제목이나 법령 칸이 시작하는 자리에서 나눕니다."""
    big = lambda r: r['s'] >= size or bool(re.match(head, r['t']))
    sub = lambda r: 1.12 <= r['s'] and not big(r) and not re.match(r'^[-※(]', r['t']) and len(r['t']) < 60
    secs, cur = [], []
    for i, r in enumerate(rows):
        n = sum(len(x['t']) for x in cur if not big(x))
        done = i and (ENDS.search(rows[i - 1]['t']) or rows[i - 1]['s'] < sub(r) or rows[i - 1]['t'].endswith('|'))
        if cur and (r['k'] != cur[0]['k'] or n and big(r) or n > least and done and (sub(r) or LAWBOX.match(r['t']) or BOX.match(r['t']) or r['t'] == '관계법령') or n > 1500 and done and HEAD.match(r['t']) or n > 2200 and done):
            secs.append(cur)
            cur = []
        cur.append(r)
    secs.append(cur)
    out, top, k = [], '', None
    name = lambda t: re.sub(r'\s+', ' ', re.sub(r'^(?:\(\d+\)|\d+\.|[ⅠⅡⅢⅣⅤⅥ]+\.?(?=\s)|\d{1,2}(?=\s+[가-힣]))\s*', '', re.sub(r'개\s요', '개요', t))).strip()
    for s in secs:
        heads = [r for r in itertools.takewhile(big, s) if re.search(r'[가-힣]\s?[가-힣]', r['t'])]
        if s[0]['k'] != k:
            k, top = s[0]['k'], name(s[0]['h'].split(' > ')[-1])
        if heads:
            top = name(heads[-1]['t'])
            if re.match(r'(?:개요|총\s?괄|추진배경|검토 배경|행정사항|제도의|관계 법령|소득보장|지급요건|지급금액|지원 신청|중복|수급권)', top):   # 이것만으로는 무엇인지 알 수 없어 장 이름을 앞에 둡니다
                top = name(s[0]['h'].split(' > ')[-1]) + ' ' + top
            title = top
        else:
            law = next((LAWBOX.match(r['t']).group(1) for r in s[:2] if LAWBOX.match(r['t'])), '')
            art = next((m.group(0) for m in (re.match(r'^제\d+조(?:의\d+)?\s?\([^)]*\)', r['t']) for r in s[:4]) if m), '')
            box = BOX.match(s[0]['t'])
            small = next((r['t'] for r in s[:2] if sub(r) and re.match(r'[가-힣①-⑳❶-❿]', r['t']) and re.match(r'^[^:]{2,26}(?::|$)|.{2,50}\?$', r['t']) and not re.search(r'(?:[은는을를에의한할된]|통상)$', r['t'].split(':')[0]) and not re.search(r'(?:다|음|함|임|됨|것|등|경우)[.,)]*$|,$', r['t'].split(':')[0])), '').split(':')[0]
            small = BOX.sub('', s[0]['t']) if box else re.sub(r'^[①-⑳❶-❿]\s*|[\sㅣ]+$', '', small)
            title = ' · '.join(x for x in (top, f'{law} {art}'.strip() or small) if x) or first_line(s)
        out.append(unit(s, title))                                        # 본문에 인용된 회시번호는 이 항목의 문서번호가 아니므로 적지 않습니다
    return out


def issue_units(rows):
    """판단·회시 사례(issues): 기관마다 「불인정 의제 / 인정 의제」 표가 있고 의제(①②…)마다 판단이 이어집니다. 의제 하나를 한 단위로 두고, 제목에 표의 구분과 기관을 함께 적습니다."""
    CASE, ITEM, YES = re.compile(r'^[0ㅇ]{2,}\S*\s*\('), re.compile(r'^(?:[①-⑳]|\[(?!\s?(?:불|인)))'), re.compile(r'^\[\s?인\s?정\s?의\s?제\s?\]')
    LABEL, line = re.compile(r'^\[\s?(?:불\s?)?인\s?정\s?의\s?제\s?\]\s*'), lambda t: re.sub(r'\s+', ' ', t).strip()
    out, chap, case, box, cur, title = [], '', None, [], [], ''

    def flush():
        if cur:
            out.extend(unit(x, title or line(cur[0]['t']), None, chap) for x in split_long(cur, MAXLEN))
        cur.clear()

    def table():                                                          # 표: 칸 이름을 칸의 첫 줄 위로 올립니다(원본은 칸 가운데에 놓여 줄 사이에 낍니다)
        at = next(i for i, r in enumerate(box) if YES.match(r['t']))
        got, new = [], [case]
        for name, part in (('[불인정 의제]', box[:at]), ('[인정 의제]', box[at:])):
            part = [dict(r, t=LABEL.sub('', r['t'])) for r in part]
            got.append(set(re.findall('[①-⑳]', ' '.join(r['t'] for r in part if ITEM.match(r['t'])))))
            new += [dict(part[0], t=name)] + [r for r in part if r['t']]
        out.append(unit(new, '판단 결과 · ' + line(case['t']), None, chap))
        return got

    got = [set(), set()]
    for i, r in enumerate(rows):
        if r['z'] > 15.5 and r['z'] < 17:                                 # 「Ⅰ」「중앙정부」
            flush()
            chap, case = r['t'] if not re.fullmatch('[Ⅰ-Ⅹ]', r['t']) else chap, None
        elif CASE.match(r['t']) and r['x0'] < .11:
            flush()
            case, box, title = r, [], ''
        elif case and r['b'] and r['x0'] < .115 and ITEM.match(r['t']):
            flush()
            if box:
                got, box = table(), []
            no = r['t'][0]
            tag = '일부 인정·일부 불인정' if no in got[0] and no in got[1] else '인정 의제' if no in got[1] else '불인정 의제' if no in got[0] or not got[1] else ''
            more = ' ' + rows[i + 1]['t'] if r['t'].endswith(',') and rows[i + 1]['b'] else ''
            title = (f'[{tag}] ' if tag else '') + line(re.sub(r'[①-⑳]\s*', '', r['t'] + more).strip('[]')) + ' · ' + line(case['t'])
            cur.append(r)
        elif case and not title:
            box.append(r)
        else:
            cur.append(r)
    flush()
    return out


def main():
    meta = json.load(open(os.path.join(HERE, 'docs.json'), encoding='utf8'))
    res = []
    global SPACER, FLAGS
    was = {d['id']: d for d in json.load(open(sys.argv[3], encoding='utf8'))['docs']} if sys.argv[2:3] == ['--add'] else {}
    line = lambda d: os.path.join(WORK, 'lines', d['id'] + '.json')
    raw = {d['id']: json.load(open(line(d), encoding='utf8')) for d in meta['docs'] if d['id'] not in was or os.path.exists(line(d))}
    SPACER = F.Spacer([*(clean(t) for ps in raw.values() for p in ps for t in ([l[6] for l in p['l']] if 'l' in p and not p.get('ocr') else p.get('t', ()) if not p.get('ocr') else ())),
                       *(t for d in was.values() for u in d['units'] if not u.get('o') for t in u['t'].split('\n'))])
    for d in meta['docs']:
        if d['id'] not in raw:                                           # --add: 이번에 읽지 않은 자료는 앞의 결과를 그대로 둡니다(조문 연결은 pack.mjs 가 다시 붙임)
            res.append({**was[d['id']], 'units': [{k: v for k, v in u.items() if k not in ('a', 'v', 'w')} for u in was[d['id']]['units']]})
            continue
        ends = [l[7] for p in raw[d['id']] if not p.get('ocr') for l in p.get('l', ()) if len(l[6]) > 25]
        FLAGS = len(ends) > 20 and sum(1 for x in ends if x == 1) > .25 * len(ends)      # 줄 끝 빈칸이 남아 있는 자료
        rows = load(d)
        us = case_units(rows, d['headSize']) if d.get('headSize') else q_units(rows) if d.get('byQ') else {'질의회시집': qa_units, '분류표': code_units}.get(d['kind'], manual_units)(rows)
        if d.get('heads'):                                                # 편람: 질의회시만 모은 쪽은 한 건씩, 나머지는 소제목마다
            inside = lambda r: any(a <= r['p'] <= z for a, z in d.get('qa', ()))
            us = [u for q, g in itertools.groupby(rows, inside) for u in (book_qa(list(g)) if q else book_units(list(g), d['heads'], d.get('head', '$^'), d.get('least', 700)))]
        if d.get('issues'):
            us = issue_units(rows)
        if d.get('ask'):
            us = ask_units(rows, d['ask'])
        if d.get('noPath'):
            for u in us:
                u['path'] = ''
        if d.get('joinHead'):
            for u in us:
                form_title(u)
        us = [u for u in us if len(re.findall('[가-힣]', u['t'])) >= 25]            # 숫자뿐인 표 조각은 뺍니다
        locate(us, os.path.join(WORK, 'lines', d['id'] + '.pos.json'))
        same_title(us)
        for i, u in enumerate(us):
            u['id'] = f"{d['id']}:{i + 1}"
        res.append({**{k: d[k] for k in ('id', 'title', 'date', 'cat', 'kind', 'by')}, **({'note': d['note']} if d.get('note') else {}), 'units': us})
        n = [len(u['t']) for u in us]
        print(f"{d['id']:20} 단위 {len(us):5} 글자 {sum(n):7} 중앙값 {int(median(n)) if n else 0:5} 최대 {max(n or [0]):6} 문서번호 {sum(1 for u in us if u.get('c')):5}")
    json.dump({'cats': meta['cats'], 'docs': res}, open(os.path.join(WORK, 'units.json'), 'w', encoding='utf8'), ensure_ascii=False)


if __name__ == '__main__':
    main()
