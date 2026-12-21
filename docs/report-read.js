// 「괴롭힘 조사보고서 작성」: 업로드한 파일에서 글자를 뽑습니다(브라우저 안에서만 처리, 서버로 보내지 않음).
// 지원: .hwp(한글 5.x), .hwpx, .docx, .txt/.md/.csv. PDF와 그림은 글자를 뽑지 않고 Claude에게 원본 그대로 보냅니다.
// Node 에서도 쓸 수 있도록 module.exports 로도 내보냅니다(시험용).
(function (root) {
  'use strict';

  // ---------- 압축 풀기 ----------
  // 압축(deflate) 풀기. 한글 파일 본문은 압축 끝 뒤에 남는 바이트가 있어 브라우저 내장 기능(DecompressionStream)이
  // 오류를 내므로 직접 풉니다(RFC 1951). 압축 끝을 만나면 뒤 바이트는 무시합니다.
  var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var CLORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  function huff(lens, n) {
    var count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n);
    for (var i = 0; i < n; i++) count[lens[i]]++;
    count[0] = 0;
    for (var j = 1; j < 16; j++) offs[j] = offs[j - 1] + count[j - 1];
    for (var k = 0; k < n; k++) if (lens[k]) sym[offs[lens[k]]++] = k;
    return { count: count, sym: sym };
  }
  function inflateSync(src) {
    var out = new Uint8Array(Math.max(1024, src.length * 4)), op = 0, ip = 0, bitbuf = 0, bitcnt = 0;
    function need(n) { while (op + n > out.length) { var o = new Uint8Array(out.length * 2); o.set(out.subarray(0, op)); out = o; } }
    function bits(n) {
      while (bitcnt < n) { if (ip >= src.length) throw new Error('압축 자료가 잘렸습니다'); bitbuf |= src[ip++] << bitcnt; bitcnt += 8; }
      var v = bitbuf & ((1 << n) - 1); bitbuf >>>= n; bitcnt -= n; return v;
    }
    function decode(h) {
      var code = 0, first = 0, index = 0;
      for (var len = 1; len < 16; len++) {
        code |= bits(1); var c = h.count[len];
        if (code - c < first) return h.sym[index + (code - first)];
        index += c; first += c; first <<= 1; code <<= 1;
      }
      throw new Error('압축 자료 오류');
    }
    var fixedL = null, fixedD = null, last = 0;
    while (!last) {
      last = bits(1); var type = bits(2), lh, dh;
      if (type === 0) {
        bitbuf = 0; bitcnt = 0;
        var len = src[ip] | (src[ip + 1] << 8); ip += 4;
        need(len); out.set(src.subarray(ip, ip + len), op); op += len; ip += len; continue;
      }
      if (type === 1) {
        if (!fixedL) {
          var l = new Uint8Array(288), q;
          for (q = 0; q < 144; q++) l[q] = 8; for (; q < 256; q++) l[q] = 9; for (; q < 280; q++) l[q] = 7; for (; q < 288; q++) l[q] = 8;
          fixedL = huff(l, 288); var d = new Uint8Array(30); d.fill(5); fixedD = huff(d, 30);
        }
        lh = fixedL; dh = fixedD;
      } else if (type === 2) {
        var hl = bits(5) + 257, hd = bits(5) + 1, hc = bits(4) + 4, cl = new Uint8Array(19);
        for (var a = 0; a < hc; a++) cl[CLORD[a]] = bits(3);
        var ch = huff(cl, 19), lens = new Uint8Array(hl + hd), n = 0;
        while (n < hl + hd) {
          var s2 = decode(ch);
          if (s2 < 16) lens[n++] = s2;
          else { var rep = 0, val = 0; if (s2 === 16) { val = lens[n - 1]; rep = 3 + bits(2); } else if (s2 === 17) rep = 3 + bits(3); else rep = 11 + bits(7); while (rep--) lens[n++] = val; }
        }
        lh = huff(lens.subarray(0, hl), hl); dh = huff(lens.subarray(hl), hd);
      } else throw new Error('압축 자료 오류');
      for (;;) {
        var sym = decode(lh);
        if (sym < 256) { need(1); out[op++] = sym; continue; }
        if (sym === 256) break;
        sym -= 257; var ln = LBASE[sym] + bits(LEXT[sym]);
        var ds = decode(dh), dist = DBASE[ds] + bits(DEXT[ds]);
        need(ln); for (var t = 0; t < ln; t++) { out[op] = out[op - dist]; op++; }
      }
    }
    return out.subarray(0, op);
  }
  function inflateRaw(u8) { try { return Promise.resolve(inflateSync(u8)); } catch (e) { return Promise.reject(e); } }

  // ---------- ZIP(.docx/.hwpx) ----------
  function unzip(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    var eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('ZIP 형식이 아닙니다');
    var n = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), files = {};
    var td = new TextDecoder('utf-8');
    for (var k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var off = dv.getUint32(p + 42, true);
      var name = td.decode(u8.subarray(p + 46, p + 46 + nlen));
      files[name] = { method: method, csize: csize, off: off };
      p += 46 + nlen + xlen + clen;
    }
    return {
      names: Object.keys(files),
      read: function (name) {
        var f = files[name]; if (!f) return Promise.resolve(null);
        var lh = f.off, start = lh + 30 + dv.getUint16(lh + 26, true) + dv.getUint16(lh + 28, true);
        var data = u8.subarray(start, start + f.csize);
        if (f.method === 0) return Promise.resolve(data);
        if (f.method === 8) return inflateRaw(data);
        return Promise.reject(new Error('지원하지 않는 압축 방식'));
      }
    };
  }

  // XML 글자 뽑기: 문단(p) 끝마다 줄바꿈, 탭·줄바꿈 요소 반영. 표 칸 안의 문단도 차례대로 나옵니다.
  function xmlText(xml, tags) {
    var out = [], buf = '';
    var re = /<(\/?)([A-Za-z0-9]+:)?([A-Za-z]+)\b[^>]*?(\/?)>|([^<]+)/g, m, inT = false;
    while ((m = re.exec(xml))) {
      if (m[5] != null) { if (inT) buf += m[5]; continue; }
      var close = m[1] === '/', self = m[4] === '/', tag = m[3];
      if (tag === tags.t) { inT = !close && !self; continue; }
      if (!close && (tag === 'tab')) buf += '\t';
      if (!close && (tag === 'br' || tag === 'lineBreak')) buf += '\n';
      if (tag === tags.p && (close || self)) { out.push(buf); buf = ''; }
    }
    if (buf) out.push(buf);
    return decodeEnt(out.join('\n'));
  }
  function decodeEnt(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, function (_, e) {
      if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1));
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
    });
  }

  function docxText(u8) {
    var z = unzip(u8);
    return z.read('word/document.xml').then(function (b) {
      if (!b) throw new Error('word/document.xml 이 없습니다');
      return xmlText(new TextDecoder().decode(b), { p: 'p', t: 't' });
    });
  }
  function hwpxText(u8) {
    var z = unzip(u8);
    var secs = z.names.filter(function (n) { return /^Contents\/section\d+\.xml$/i.test(n); })
      .sort(function (a, b) { return +a.match(/(\d+)\.xml/i)[1] - +b.match(/(\d+)\.xml/i)[1]; });
    if (!secs.length) throw new Error('HWPX 본문(section)이 없습니다');
    return Promise.all(secs.map(function (n) { return z.read(n); })).then(function (bs) {
      return bs.map(function (b) { return xmlText(new TextDecoder().decode(b), { p: 'p', t: 't' }); }).join('\n');
    });
  }

  // ---------- HWP 5.x (OLE 복합 파일) ----------
  function cfb(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0xE011CFD0 || dv.getUint32(4, true) !== 0xE11AB1A1) throw new Error('한글(HWP 5.x) 파일이 아닙니다');
    var ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true);
    var nFat = dv.getUint32(44, true), dir0 = dv.getUint32(48, true), cutoff = dv.getUint32(56, true);
    var mfat0 = dv.getUint32(60, true), nDifat = dv.getUint32(72, true), difat0 = dv.getUint32(68, true);
    var secOff = function (s) { return (s + 1) * ss; };
    var difat = [];
    for (var i = 0; i < 109; i++) difat.push(dv.getUint32(76 + i * 4, true));
    var d = difat0;
    for (var j = 0; j < nDifat && d < 0xFFFFFFFA; j++) {
      for (var k = 0; k < ss / 4 - 1; k++) difat.push(dv.getUint32(secOff(d) + k * 4, true));
      d = dv.getUint32(secOff(d) + ss - 4, true);
    }
    var fat = [];
    for (var f = 0; f < nFat; f++) { var o = secOff(difat[f]); for (var q = 0; q < ss / 4; q++) fat.push(dv.getUint32(o + q * 4, true)); }
    function chain(start, tab) { var r = [], s = start, guard = 0; while (s < 0xFFFFFFFA && guard++ < 1e7) { r.push(s); s = tab[s]; } return r; }
    function readBig(start, size) {
      var out = new Uint8Array(size), pos = 0;
      chain(start, fat).forEach(function (s) { if (pos >= size) return; var n = Math.min(ss, size - pos); out.set(u8.subarray(secOff(s), secOff(s) + n), pos); pos += n; });
      return out;
    }
    var dirBytes = (function () { var c = chain(dir0, fat), b = new Uint8Array(c.length * ss); c.forEach(function (s, x) { b.set(u8.subarray(secOff(s), secOff(s) + ss), x * ss); }); return b; })();
    var ddv = new DataView(dirBytes.buffer), ents = [];
    for (var e = 0; e < dirBytes.length / 128; e++) {
      var b0 = e * 128, nl = ddv.getUint16(b0 + 64, true);
      var name = ''; for (var c2 = 0; c2 < Math.max(0, nl / 2 - 1); c2++) name += String.fromCharCode(ddv.getUint16(b0 + c2 * 2, true));
      ents.push({ name: name, type: dirBytes[b0 + 66], left: ddv.getUint32(b0 + 68, true), right: ddv.getUint32(b0 + 72, true), child: ddv.getUint32(b0 + 76, true), start: ddv.getUint32(b0 + 116, true), size: ddv.getUint32(b0 + 120, true) });
    }
    var rootE = ents[0], ministream = rootE.size ? readBig(rootE.start, rootE.size) : new Uint8Array(0);
    var mfat = [];
    chain(mfat0, fat).forEach(function (s) { var o = secOff(s); for (var q = 0; q < ss / 4; q++) mfat.push(dv.getUint32(o + q * 4, true)); });
    function readEnt(en) {
      if (en.size < cutoff) {
        var out = new Uint8Array(en.size), pos = 0;
        chain(en.start, mfat).forEach(function (s) { if (pos >= en.size) return; var n = Math.min(mss, en.size - pos); out.set(ministream.subarray(s * mss, s * mss + n), pos); pos += n; });
        return out;
      }
      return readBig(en.start, en.size);
    }
    function children(idx) {
      var r = [], stack = [idx];
      while (stack.length) { var x = stack.pop(); if (x === 0xFFFFFFFF || x >= ents.length) continue; r.push(ents[x]); stack.push(ents[x].left, ents[x].right); }
      return r;
    }
    function find(list, name) { return list.filter(function (x) { return x.name === name; })[0]; }
    var top = children(rootE.child);
    return {
      top: top,
      get: function (path) {
        var parts = path.split('/'), list = top, en = null;
        for (var p = 0; p < parts.length; p++) { en = find(list, parts[p]); if (!en) return null; if (p < parts.length - 1) list = children(en.child); }
        return readEnt(en);
      },
      list: function (storage) { var st = find(top, storage); return st ? children(st.child).map(function (x) { return x.name; }) : []; }
    };
  }

  function hwpRecordsText(data) {
    var dv = new DataView(data.buffer, data.byteOffset, data.byteLength), i = 0, out = [];
    while (i + 4 <= data.length) {
      var h = dv.getUint32(i, true); i += 4;
      var tag = h & 0x3ff, size = (h >>> 20) & 0xfff;
      if (size === 0xfff) { size = dv.getUint32(i, true); i += 4; }
      if (tag === 67) { // HWPTAG_PARA_TEXT
        var s = '', j = i, end = i + size;
        while (j + 2 <= end) {
          var c = dv.getUint16(j, true);
          if (c < 32) {
            if (c === 9) { s += '\t'; j += 16; continue; }
            if ([4, 5, 6, 7, 8, 19, 20].indexOf(c) >= 0) { j += 16; continue; }
            if ([1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23].indexOf(c) >= 0) { j += 16; continue; }
            if (c === 10) s += '\n';
            else if (c === 24) s += '-';
            else if (c === 30 || c === 31) s += ' ';
            j += 2; continue;
          }
          s += String.fromCharCode(c); j += 2;
        }
        out.push(s);
      }
      i += size;
    }
    return out.join('\n');
  }

  function hwpText(u8) {
    var c = cfb(u8);
    var fh = c.get('FileHeader'); if (!fh) throw new Error('한글 파일 머리 정보가 없습니다');
    var flags = new DataView(fh.buffer, fh.byteOffset).getUint32(36, true);
    if (flags & 2) throw new Error('암호가 걸린 한글 파일입니다. 암호를 풀고 다시 저장해 주세요');
    if (flags & 4) throw new Error('배포용 한글 파일은 읽을 수 없습니다. 일반 문서로 저장해 주세요');
    var compressed = !!(flags & 1);
    var secs = c.list('BodyText').filter(function (n) { return /^Section\d+$/.test(n); }).sort(function (a, b) { return +a.slice(7) - +b.slice(7); });
    if (!secs.length) throw new Error('한글 본문이 없습니다');
    return secs.reduce(function (p, n) {
      return p.then(function (acc) {
        var raw = c.get('BodyText/' + n);
        return (compressed ? inflateRaw(raw) : Promise.resolve(raw)).then(function (d) { acc.push(hwpRecordsText(d)); return acc; });
      });
    }, Promise.resolve([])).then(function (a) { return a.join('\n'); });
  }

  // ---------- 일반 글자 파일 ----------
  function plainText(u8) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^\uFEFF/, ''); }
    catch (e) { return new TextDecoder('euc-kr').decode(u8); }
  }

  function tidy(s) { return s.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); }

  // 파일 하나 → { kind: 'text'|'pdf'|'image', text?, media?, base64? }
  function kindOf(name) {
    var ext = (name.split('.').pop() || '').toLowerCase();
    if (ext === 'hwp') return 'hwp';
    if (ext === 'hwpx') return 'hwpx';
    if (ext === 'docx') return 'docx';
    if (ext === 'pdf') return 'pdf';
    if (/^(png|jpe?g|gif|webp)$/.test(ext)) return 'image';
    if (/^(txt|md|csv|tsv|json|log|text)$/.test(ext)) return 'plain';
    return '';
  }
  var MEDIA = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
  function b64(u8) { var s = '', CH = 0x8000; for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }

  function extract(name, u8) {
    var k = kindOf(name);
    if (k === 'hwp') return hwpText(u8).then(function (t) { return { kind: 'text', text: tidy(t) }; });
    if (k === 'hwpx') return hwpxText(u8).then(function (t) { return { kind: 'text', text: tidy(t) }; });
    if (k === 'docx') return docxText(u8).then(function (t) { return { kind: 'text', text: tidy(t) }; });
    if (k === 'plain') return Promise.resolve({ kind: 'text', text: tidy(plainText(u8)) });
    if (k === 'pdf') return Promise.resolve({ kind: 'pdf', media: 'application/pdf', base64: b64(u8) });
    if (k === 'image') return Promise.resolve({ kind: 'image', media: MEDIA[name.split('.').pop().toLowerCase()], base64: b64(u8) });
    return Promise.reject(new Error('지원하지 않는 파일 형식입니다(.hwp .hwpx .docx .pdf .txt 그림 파일 가능)'));
  }

  var api = { extract: extract, kindOf: kindOf, unzip: unzip, hwpText: hwpText, docxText: docxText, hwpxText: hwpxText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NLRC_READ = api;
})(typeof window !== 'undefined' ? window : globalThis);
