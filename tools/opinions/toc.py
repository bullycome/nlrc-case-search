#!/usr/bin/env python3
"""「근로기준법 주해 목차」 워드 파일에서 docs/opinions-toc.js 를 만듭니다.
사용법: python3 -I tools/opinions/toc.py <근로기준법 주해 목차.docx>
항목 이름(id)은 올린 의견서의 「목차」 값으로 구글 시트에 남으므로, 목차를 다시 만들 때 이미 있는 이름을 바꾸면 안 됩니다."""
import json, os, re, sys
import docx

d = docx.Document(sys.argv[1])
out, vol, seen = [], 0, set()
for t in d.tables:
    vol += 1
    ch = None
    for r in t.rows[1:]:
        c = [re.sub(r'\s+', ' ', x.text).strip() for x in r.cells]
        if len(set(c)) == 1 and c[0]:                       # 장 제목 줄(칸을 합침)
            ch = {'vol': vol, 'name': c[0], 'items': []}
            out.append(ch)
            continue
        no, title, _, page = c
        if no == '사항색인' or not no:
            continue
        if ch is None or no == '서론':
            ch = {'vol': vol, 'name': no, 'items': []}
            out.append(ch)
        i = ch['name'].split(' ')[0] + ' ' + no if no in ('전론', '후론') else no
        assert i not in seen, i
        seen.add(i)
        ch['items'].append([i, '' if title == no or title.startswith('(별도') else title, int(page)])
out = [c for c in out if c['items']]
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../docs/opinions-toc.js')
with open(dst, 'w', encoding='utf-8') as f:
    f.write('// 「의견서 찾기」 탭의 목차. tools/opinions/toc.py 가 만들었습니다(직접 고치지 않음). [이름, 제목, 시작 쪽]\n')
    f.write('// 기준: 근로기준법 주해 제2판 수정증보판(전 3권), 노동법실무연구회, 박영사, 2025. 4. 30. 노무사님이 주신 목차 파일을 옮긴 것입니다.\n')
    f.write('window.NLRC_OPTOC = [\n' + ',\n'.join(json.dumps(c, ensure_ascii=False, separators=(',', ':')) for c in out) + '\n];\n')
for c in out:
    print(c['vol'], c['name'], len(c['items']))
print(sum(len(c['items']) for c in out))
