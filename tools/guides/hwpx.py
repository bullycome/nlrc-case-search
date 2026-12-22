"""한글(HWPX) 파일에서 본문 문단을 순서대로 꺼냅니다. 표 안의 글도 칸 순서대로 나옵니다."""
import re
import zipfile
from xml.etree import ElementTree

NAME = lambda e: e.tag.rsplit('}', 1)[-1]


def _own(p):
    """이 문단에 바로 딸린 글. 표·글상자 안의 문단은 따로 나오므로 뺍니다."""
    out = []

    def walk(e):
        for c in e:
            n = NAME(c)
            if n == 'p':
                continue
            if n == 't':
                out.append(c.text or '')
                for x in c:
                    out.append({'lineBreak': '\n', 'tab': '\t', 'nbSpace': ' ', 'fwSpace': ' ', 'hyphen': '-'}.get(NAME(x), ''.join(x.itertext())))
                    out.append(x.tail or '')
            else:
                walk(c)
    walk(p)
    return ''.join(out)


def paragraphs(path):
    res = []
    with zipfile.ZipFile(path) as z:
        parts = sorted((n for n in z.namelist() if re.fullmatch(r'Contents/section\d+\.xml', n)), key=lambda n: int(re.search(r'\d+', n).group()))
        for n in parts:
            for p in ElementTree.fromstring(z.read(n)).iter():
                if NAME(p) == 'p':
                    res += [t.rstrip() for t in _own(p).split('\n')]
    return res
