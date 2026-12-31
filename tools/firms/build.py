#!/usr/bin/env python3
"""공공데이터포털에서 받은 두 자료(CSV)를 회사명으로 찾는 조각 파일로 바꿉니다.

    python3 tools/firms/build.py docs/firms <근로복지공단 파일> <기준일 YYYY-MM-DD> <국민연금공단 파일> <기준 달 YYYY-MM>

- 파일은 CSV 또는 CSV 를 묶은 zip 입니다. docs/firms/a 는 근로복지공단, b 는 국민연금공단 자료입니다.

- 국민연금공단 자료에서는 근로복지공단 자료에 이름이 없는 회사만 옮깁니다. 탈퇴한 사업장은 뺍니다.
- 화면(docs/firms.js)이 회사명을 바꾼 숫자로 조각 하나만 받아 그 안에서 찾습니다. 회사명은 밖으로 보내지 않습니다.
- 사업자등록번호, 관리번호, 자세한 주소는 옮기지 않습니다(시·군·구까지만).
- 이름을 다듬는 key() 는 firms.js 의 key() 와 같아야 합니다.
"""
import csv, gzip, io, json, os, re, shutil, sys, unicodedata, zipfile

N = 4096
CORP = re.compile(r'주식\s*회사|유한\s*(?:책임\s*)?회사|합자\s*회사|합명\s*회사|재단\s*법인|사단\s*법인|[(（]\s*(?:주|유|합|재|사)\s*[)）]|㈜')

def key(s):
    s = unicodedata.normalize('NFC', s)
    return re.sub(r'[^0-9a-z가-힣]', '', (CORP.sub('', s)).lower())

def shard(k):
    h = 2166136261
    for b in k.encode('utf-8'):
        h = ((h ^ b) * 16777619) & 0xffffffff
    return h % N

def pick(head, *pats):
    for p in pats:
        for i, h in enumerate(head):
            if re.search(p, h.replace(' ', '')):
                return i
    sys.exit('열을 찾지 못했습니다: %s / 머리글: %s' % (pats, head))

SRC = [
    {'dir': 'a', 'name': '근로복지공단 고용 산재보험 가입 현황', 'url': 'https://www.data.go.kr/data/15002150/fileData.do',
     'tag': ['근로복지공단 고용보험', '근로복지공단 산재보험'], 'what': ['고용보험 가입 자료의 상시근로자수라서', '산재보험 가입 자료의 상시근로자수라서']},
    {'dir': 'b', 'name': '국민연금공단 국민연금 가입 사업장 내역', 'url': 'https://www.data.go.kr/data/15083277/fileData.do',
     'tag': ['국민연금공단'], 'what': ['국민연금 가입자 수라서']},
]

def num(s):
    s = s.replace(',', '').split('.')[0].strip()
    return int(s) if s.isdigit() else 0

def one(s): return ' '.join(s.split())

def parts(src):
    # 자료가 zip 이면 안의 CSV 를 차례로 엽니다
    if not zipfile.is_zipfile(src): return [open(src, 'rb')]
    z = zipfile.ZipFile(src)
    return [io.BufferedReader(z.open(n)) for n in sorted(z.namelist()) if n.lower().endswith('.csv')]

def rows(src):
    for f in parts(src):
        line = f.readline(); f.seek(0)
        try: line.decode('utf-8-sig'); enc = 'utf-8-sig'
        except UnicodeDecodeError: enc = 'cp949'
        rd = csv.reader(io.TextIOWrapper(f, encoding=enc, errors='replace', newline=''))
        head = next(rd)
        for r in rd: yield head, r

def comwel(src):
    """사업자등록번호가 같은 행을 하나로 모읍니다. 고용보험 인원을 먼저 쓰고, 없으면 산재보험 인원을 씁니다.
    공사 단위로 잡힌 행(유기)은 회사 단위 행이 없을 때만 씁니다."""
    best, bz, head, n, skip = {}, {}, None, 0, 0
    for h, r in rows(src):
        if h is not head:
            head = h
            nm, ad, no = pick(h, '^사업장명'), pick(h, '^사업장주소'), pick(h, '^사업자등록번호')
            ei, wi = pick(h, '^고용보험상시근로자수'), pick(h, '^산재보험상시근로자수')
            eg, wg = pick(h, '^고용보험사업구분'), pick(h, '^산재보험사업구분')
            b0, b1 = pick(h, r'업종명\(제11차'), pick(h, '^고용보험업종명$')
        n += 1
        if len(r) <= max(b0, no, eg) or not key(r[nm]): skip += 1; continue
        e, w = num(r[ei]), num(r[wi])
        if not e and not w: skip += 1; continue
        k = (key(r[nm]), r[no])
        rank = ('유기' not in r[eg if e else wg], bool(e), e or w)
        b = one(r[b0]) or one(r[b1])
        if b and (k not in bz or rank > bz[k][0]): bz[k] = (rank, b)
        if k not in best or rank > best[k][0]: best[k] = (rank, one(r[nm]), ' '.join(r[ad].split()[:2]), e or w, 0 if e else 1)
    print('근로복지공단: 읽은 행 %d, 뺀 행 %d(이름이나 인원이 없음), 회사 %d' % (n, skip, len(best)))
    for k, x in best.items(): yield k[0], [x[1], x[2], str(x[3]), bz.get(k, ('', ''))[1], str(x[4])]

def nps(src):
    head, n, skip = None, 0, 0
    for h, r in rows(src):
        if h is not head:
            head = h
            nm, ad, st, ct, up = pick(h, '^사업장명'), pick(h, '도로명'), pick(h, '가입상태'), pick(h, '^가입자수'), pick(h, '업종코드명'); a2 = pick(h, '지번')
        n += 1
        if len(r) <= ct or r[st].strip() != '1' or not key(r[nm]) or not num(r[ct]) or '건설일용' in r[nm]: skip += 1; continue
        b = one(r[up]); b = '' if b == '해당없음' else b
        yield key(r[nm]), [one(r[nm]), ' '.join((r[ad] or r[a2]).split()[:2]), str(num(r[ct])), b, '0']
    print('국민연금공단: 읽은 행 %d, 뺀 행 %d(탈퇴, 가입자 없음, 건설일용)' % (n, skip))

def write(d, it):
    S = [set() for _ in range(N)]; ks = set()
    for k, c in it: S[shard(k)].add('\t'.join([k] + [x.replace('\t', ' ') for x in c])); ks.add(k)
    if os.path.isdir(d): shutil.rmtree(d)
    os.makedirs(d); size = 0
    for i, s in enumerate(S):
        b = gzip.compress('\n'.join(sorted(s)).encode(), 9, mtime=0); size += len(b)
        open('%s/%03x.gz' % (d, i), 'wb').write(b)
    print('%s: 회사 이름 %d개, %d행, %.1fMB' % (d, len(ks), sum(map(len, S)), size / 1e6))
    return ks

def main(out, a, aday, b, bday):
    os.makedirs(out, exist_ok=True)
    seen = write(out + '/a', comwel(a))
    write(out + '/b', (x for x in nps(b) if x[0] not in seen))
    json.dump({'src': [dict(SRC[0], day=aday), dict(SRC[1], day=bday)]}, open(out + '/index.json', 'w'), ensure_ascii=False)

if __name__ == '__main__':
    main(*sys.argv[1:])
