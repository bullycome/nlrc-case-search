"""한글(HWP 5) 파일에서 본문 문단을 순서대로 꺼냅니다. 표 안의 글도 칸 순서대로 나옵니다."""
import struct
import zlib

import olefile

PARA_TEXT = 67
CHAR_CTRL = {0, 10, 13, *range(24, 32)}  # 한 글자짜리 제어문자. 나머지 32 미만은 8글자를 차지합니다.


def _text(buf):
    out, i = [], 0
    codes = struct.unpack('<%dH' % (len(buf) // 2), buf[:len(buf) // 2 * 2])
    raw = []
    while i < len(codes):
        c = codes[i]
        if c >= 32:
            raw.append(c)
            i += 1
        elif c in CHAR_CTRL:
            if raw:
                out.append(struct.pack('<%dH' % len(raw), *raw).decode('utf-16le', 'ignore'))
                raw = []
            out.append('\n' if c == 10 else ' ' if c in (30, 31) else '-' if c == 24 else '')
            i += 1
        else:
            if c == 9:
                raw.append(9)
            i += 8
    if raw:
        out.append(struct.pack('<%dH' % len(raw), *raw).decode('utf-16le', 'ignore'))
    return ''.join(out)


def paragraphs(path):
    ole = olefile.OleFileIO(path)
    packed = ole.openstream('FileHeader').read()[36] & 1
    n = sum(1 for e in ole.listdir() if e[0] == 'BodyText')
    res = []
    for k in range(n):
        data = ole.openstream(f'BodyText/Section{k}').read()
        if packed:
            data = zlib.decompress(data, -15)
        p = 0
        while p + 4 <= len(data):
            h = struct.unpack_from('<I', data, p)[0]
            p += 4
            tag, size = h & 0x3FF, h >> 20
            if size == 0xFFF:
                size = struct.unpack_from('<I', data, p)[0]
                p += 4
            if tag == PARA_TEXT:
                res += [t.rstrip() for t in _text(data[p:p + size]).split('\n')]
            p += size
    return res
