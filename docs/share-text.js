// 공유 자료에서 검색용 본문을 뽑습니다. 관리자가 자료를 공개할 때 관리자 브라우저 안에서만 돌고, 파일을 다른 곳으로 보내지 않습니다.
// window.NLRC_TEXT.extract(Uint8Array, 확장자, 각주와 표를 자리에 표시할지) → 쪽(슬라이드·시트)별 글 배열. 글이 없으면(스캔본·그림·옛 doc/xls/ppt·암호 문서) 빈 배열
// PDF 는 vendor/pdfjs(pdfjs-dist 6.5.438, Apache-2.0)로 읽습니다.
(function () {
  'use strict';
  var MAXRAW = 80 * 1048576;                       // 압축을 푼 크기 한도. 작은 파일이 거대하게 풀리는 것을 막습니다

  // 한글 파일은 압축이 끝난 뒤에 몇 바이트(검사값)가 더 붙어 있어 브라우저가 오류를 냅니다.
  // 끝부분을 따로 넣어, 그 오류가 나도 앞에서 푼 내용은 모두 받게 합니다.
  async function inflate(u) {
    var d = new DecompressionStream('deflate-raw'), w = d.writable.getWriter(), r = d.readable.getReader(), out = [], n = 0, big = false;
    var cut = Math.max(0, u.length - 16);
    var reading = (async function () {
      for (var x; !(x = await r.read()).done;) {
        n += x.value.length; if (n > MAXRAW) { big = true; r.cancel().catch(function () { }); return; }
        out.push(x.value);
      }
    })().catch(function () { });
    try {
      await w.write(u.slice(0, cut));
      await new Promise(function (k) { setTimeout(k, 0); });
      await w.write(u.slice(cut)); await w.close();
    } catch (e) { }
    await reading;
    if (big) throw new Error('파일이 너무 큽니다.');
    if (!n && u.length > 16) throw new Error('압축을 풀지 못했습니다.');
    return new Uint8Array(await new Blob(out).arrayBuffer());
  }

  // ---------- hwpx, docx, xlsx, pptx (압축된 XML) ----------
  function unzip(u) {
    var v = new DataView(u.buffer, u.byteOffset, u.length), e = u.length - 22, files = {};
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('압축 형식이 아닙니다.');
    var n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true);
    for (var i = 0; i < n && v.getUint32(p, true) === 0x02014b50; i++) {
      var nl = v.getUint16(p + 28, true);
      files[new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl))] = { m: v.getUint16(p + 10, true), s: v.getUint32(p + 20, true), o: v.getUint32(p + 42, true) };
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return {
      names: Object.keys(files),
      text: async function (name) {
        var f = files[name]; if (!f) return '';
        var a = f.o + 30 + v.getUint16(f.o + 26, true) + v.getUint16(f.o + 28, true), b = u.subarray(a, a + f.s);
        return new TextDecoder().decode(f.m === 8 ? await inflate(b) : b);
      }
    };
  }
  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function dec(s) { return s.replace(/<[^>]*>/g, ' ').replace(/&(#x?[0-9a-f]+|\w+);/gi, function (m, k) { if (k[0] !== '#') return ENT[k] || m; var c = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; }); }
  function flow(xml) {                              // 글 조각(t)을 잇고 문단(p) 끝에서 줄을 바꿉니다
    var o = '', re = /<(?:\w+:)?t(?:\s(?:[^>]*[^\/>])?)?>([\s\S]*?)<\/(?:\w+:)?t>|(<\/(?:\w+:)?p>)|<(?:\w+:)?(?:tab|br|lineBreak)(?:\s[^>]*)?\/>/g;
    for (var m; (m = re.exec(xml));) o += m[1] != null ? dec(m[1]) : m[2] ? '\n' : ' ';
    return o;
  }
  // ---------- 각주·미주 ----------
  // extract(…, true) 로 부르면 각주가 달린 자리에 「⟦각주 1: 내용⟧」을 넣습니다(의견서 찾기만 씁니다). 읽는 동안은 자리표만 두고 끝에서 내용으로 바꿉니다
  function pad() {
    var N = [], cnt = {};
    return {
      add: function (kind, no, text) { cnt[kind] = no || (cnt[kind] || 0) + 1; N.push({ k: kind, no: cnt[kind], t: text || '' }); return N[N.length - 1]; },
      mark: function (n) { return '\u0001' + N.indexOf(n) + '\u0002'; },
      fill: function (s) { return s.replace(/\u0001(\d+)\u0002/g, function (m, i) { var n = N[i], t = n.t.replace(/[\u0000-\u0002⟦⟧]/g, '').replace(/\s+/g, ' ').trim().replace(new RegExp('^\\(?' + n.no + '(?:\\s*[)）]|\\.(?=\\s))\\s*'), ''); return t ? '⟦' + n.k + ' ' + n.no + ': ' + t + '⟧' : ''; }); }
    };
  }
  function xml(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  // ---------- 표 ----------
  // extract(…, true) 로 부르면 표의 한 줄을 「칸 │ 칸 │ 칸」 한 줄로, 판례나 조문을 담은 한 칸짜리 상자는 「┃ 글」 한 줄로 씁니다. 칸 안에서 바뀐 문단은 「⏎」로 적습니다
  // rows: 줄마다 [{ c: 몇째 칸, t: 글 }]. 길이 때문에 표를 풀지 않습니다. 풀어 쓰는 것은 제목만 든 짧은 상자(40자 미만)와, 문서 글의 80% 넘게 들고 「질의 요지」 같은 의견서 제목까지 든 칸이 있는 틀(본문 전체를 감싼 것)뿐이고 이때 null 을 돌려줍니다
  // 상자 안에 다른 표가 있으면 글은 상자로, 안쪽 표는 표로 차례대로 씁니다
  var BODY = /질\s*의\s*(?:의\s*)?(?:요지|내용|사항|배경)|사실\s*관계|검토\s*(?:의\s*)?(?:의견|배경|내용|결과)|수\s*신\s*[:：]/;
  var TOTAL = Infinity;                             // 지금 읽는 문서의 글자 수. PDF 는 쪽 테두리를 따로 가리므로(pdf) 쓰지 않습니다
  function grid(rows) {
    var use = {}, max = 0, frame = false, all = 0, inner = false, line = function (l) { return l.replace(/[\s│┃⏎]+/g, ' ').trim(); }, one = function (t) { return t.split('\n').map(line).filter(Boolean).join(' ⏎ '); };
    rows = rows.map(function (r) { var o = {}; r.forEach(function (x) { if (/[│┃]/.test(x.t)) inner = true; var t = one(x.t); if (!t) return; o[x.c] = o[x.c] ? o[x.c] + ' ⏎ ' + t : t; (o.raw = o.raw || []).push(x.t); use[x.c] = 1; all += t.length; max = Math.max(max, t.length); if (t.length > TOTAL * .8 && BODY.test(t)) frame = true; }); return o; }).filter(function (o) { return o.raw; });
    var C = Object.keys(use).map(Number).sort(function (a, b) { return a - b; }); if (!rows.length || frame && (max > 3000 || inner) || (rows.length < 2 || C.length < 2) && all < 40) return null;
    if (C.length > 1) return rows.map(function (o) { return C.map(function (c) { return o[c] || ''; }).join(' │ '); });
    var out = []; rows.forEach(function (o) { var run = [], end = function () { if (run.length) out.push('┃ ' + run.join(' ⏎ ')); run = []; }; o.raw.join('\n').split('\n').forEach(function (l) { if (/[│┃]/.test(l)) { end(); out.push(l.trim()); } else if (line(l)) run.push(line(l)); }); end(); }); return out;
  }
  function tables(x, tag, cells) {                  // 안쪽 표부터 바꿉니다. cells(줄의 XML) → [{ c, t }]
    var end = '</' + tag + '>', from = 0;
    for (var e; (e = x.indexOf(end, from)) >= 0;) {
      var a = x.lastIndexOf('<' + tag, e), h = a; while (h >= 0 && !/[\s>]/.test(x.charAt(h + tag.length + 1))) h = x.lastIndexOf('<' + tag, h - 1); if (h < 0) { from = e + end.length; continue; }
      var b = x.slice(h, e), g = grid(cells(b)), t = g ? '</p>' + g.map(function (l) { return '<t>' + xml(l) + '</t></p>'; }).join('') : '</p>' + b.slice(b.indexOf('>') + 1) + '</p>'; x = x.slice(0, h) + t + x.slice(e + end.length); from = h + t.length;
    }
    return x;
  }
  function bits(s, tag) { return s.split(new RegExp('<' + tag + '(?=[\\s>])')).slice(1); }
  // 글상자도 한 칸짜리 상자로 봅니다
  function boxes(x, tag) { return tables(x, tag, function (b) { return [[{ c: 0, t: flow(b) }]]; }); }
  function docxTables(x) {
    return boxes(tables(x, 'w:tbl', function (b) { return bits(b, 'w:tr').map(function (r) { var c = 0; return bits(r, 'w:tc').map(function (d) { var at = c; c += +(/<w:gridSpan\s[^>]*w:val="(\d+)"/.exec(d) || [0, 1])[1]; return { c: at, t: flow('<' + d) }; }); }); }), 'w:txbxContent');
  }
  function hwpxTables(x) {
    var tag = (/<((?:\w+:)?)p[\s>]/.exec(x) || [])[1]; if (tag === undefined) return x;
    return boxes(tables(x, tag + 'tbl', function (b) { var R = {}; bits(b, tag + 'tc').forEach(function (d, i) { var A = /<(?:\w+:)?cellAddr\s[^>]*>/.exec(d) || [''], n = function (k) { return +(new RegExp(k + '="(\\d+)"').exec(A[0]) || [0, i])[1]; }; (R[n('rowAddr')] = R[n('rowAddr')] || []).push({ c: n('colAddr'), t: flow('<' + d) }); }); return Object.keys(R).map(function (k) { return R[k]; }); }), tag + 'drawText');
  }
  async function docxNotes(z, x) {
    var P = pad(), D = {}; x = x.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, ''); TOTAL = flow(x).length;      // Fallback: 옛 워드용으로 글상자를 한 번 더 적어 둔 것
    for (var k = 0; k < 2; k++) (await z.text('word/' + ['footnotes', 'endnotes'][k] + '.xml')).replace(/<w:(?:foot|end)note\s([^>]*)>([\s\S]*?)<\/w:(?:foot|end)note>/g, function (m, a, t) { if (!/w:type="(?:separator|continuation)/.test(a)) D[k + (/w:id="(-?\d+)"/.exec(a) || [])[1]] = flow(t); });
    return P.fill(flow(docxTables(x.replace(/<w:(foot|end)noteReference\s[^>]*?w:id="(-?\d+)"[^>]*?\/>/g, function (m, k, id) { var t = D[(k === 'foot' ? 0 : 1) + id]; return t == null ? '' : '<w:t>' + P.mark(P.add(k === 'foot' ? '각주' : '미주', 0, t)) + '</w:t>'; }))));
  }
  function hwpxNotes(x, P) {
    return P.fill(flow(hwpxTables(x.replace(/<((?:\w+:)?(foot|end)Note)\b([^>]*)>([\s\S]*?)<\/\1>/g, function (m, tag, k, a, t) { return '<t>' + P.mark(P.add(k === 'foot' ? '각주' : '미주', +(/\bnumber="(\d+)"/.exec(a) || [])[1] || 0, flow(t))) + '</t>'; }))));
  }
  function order(a) { return a.sort(function (x, y) { return +/(\d+)\.xml$/.exec(x)[1] - +/(\d+)\.xml$/.exec(y)[1]; }); }
  async function office(u, ext, notes) {
    var z = unzip(u), out = [], i, pick = function (re) { return order(z.names.filter(function (n) { return re.test(n); })); };
    if (ext === 'docx') { var dx = await z.text('word/document.xml'); return [notes ? await docxNotes(z, dx) : flow(dx)]; }
    if (ext === 'hwpx') { var s = pick(/^Contents\/section\d+\.xml$/), t = '', P = pad(); for (i = 0; i < s.length; i++) s[i] = await z.text(s[i]); TOTAL = s.reduce(function (n, x) { return n + flow(x).length; }, 0); for (i = 0; i < s.length; i++) t += (notes ? hwpxNotes(s[i], P) : flow(s[i])) + '\n'; return [t]; }
    if (ext === 'pptx') { var l = pick(/^ppt\/slides\/slide\d+\.xml$/); for (i = 0; i < l.length; i++) out.push(flow(await z.text(l[i]))); return out; }
    var ss = ((await z.text('xl/sharedStrings.xml')).match(/<si>[\s\S]*?<\/si>/g) || []).map(function (x) { return flow(x.replace(/<rPh[\s\S]*?<\/rPh>/g, '')); });
    var h = pick(/^xl\/worksheets\/sheet\d+\.xml$/);
    for (i = 0; i < h.length; i++) {
      out.push(((await z.text(h[i])).match(/<row[\s>][\s\S]*?<\/row>/g) || []).map(function (r) {
        return (r.match(/<c[\s>](?:[^>]*[^\/>])?>[\s\S]*?<\/c>/g) || []).map(function (c) {
          var v = /<v>([\s\S]*?)<\/v>/.exec(c);
          return /^<c[^>]*\st="s"/.test(c) ? ss[v && +v[1]] || '' : /t="inlineStr"/.test(c) ? flow(c) : v ? dec(v[1]) : '';
        }).filter(Boolean).join('  ');
      }).join('\n'));
    }
    return out;
  }

  // ---------- hwp 5 (복합 문서) ----------
  function cfb(u) {
    var v = new DataView(u.buffer, u.byteOffset, u.length), S = 1 << v.getUint16(30, true), END = 0xfffffffa, fat = [], i;
    var at = function (s) { return (s + 1) * S; };
    function sect(s) { for (var k = 0; k < S && at(s) + k + 4 <= u.length; k += 4) fat.push(v.getUint32(at(s) + k, true)); }
    for (i = 0; i < 109; i++) { var s = v.getUint32(76 + i * 4, true); if (s < END) sect(s); }
    for (var d = v.getUint32(68, true), g = 0; d < END && g++ < 9999; d = v.getUint32(at(d) + S - 4, true)) for (i = 0; i < S / 4 - 1; i++) { s = v.getUint32(at(d) + i * 4, true); if (s < END) sect(s); }
    function chain(s, table, size, base) {
      var a = [], n = 0;
      while (s < END && n++ <= table.length) { a.push(base(s, size)); s = table[s]; }
      var o = new Uint8Array(a.reduce(function (x, y) { return x + y.length; }, 0)), p = 0;
      a.forEach(function (x) { o.set(x, p); p += x.length; });
      return o;
    }
    var big = function (s) { return u.subarray(at(s), at(s) + S); };
    var dir = chain(v.getUint32(48, true), fat, S, big), dv = new DataView(dir.buffer), ent = [];
    var mf = chain(v.getUint32(60, true), fat, S, big), mv = new DataView(mf.buffer), mini = [];
    for (i = 0; i + 4 <= mf.length; i += 4) mini.push(mv.getUint32(i, true));
    for (i = 0; i + 128 <= dir.length; i += 128) {
      var nl = dv.getUint16(i + 64, true);
      ent.push({ name: new TextDecoder('utf-16le').decode(dir.subarray(i, i + Math.max(0, nl - 2))), l: dv.getUint32(i + 68, true), r: dv.getUint32(i + 72, true), c: dv.getUint32(i + 76, true), s: dv.getUint32(i + 116, true), n: dv.getUint32(i + 120, true) });
    }
    var root = chain(ent[0].s, fat, S, big), files = {}, seen = {};
    (function walk(k, pre) {
      if (k >= ent.length || seen[k]) return; seen[k] = 1;
      var e = ent[k]; walk(e.l, pre); walk(e.r, pre); files[pre + e.name] = e; walk(e.c, pre + e.name + '/');
    })(ent[0].c, '');
    return {
      names: Object.keys(files),
      read: function (n) {
        var e = files[n]; if (!e) return null;
        return (e.n < 4096 ? chain(e.s, mini, 64, function (s) { return root.subarray(s * 64, s * 64 + 64); }) : chain(e.s, fat, S, big)).subarray(0, e.n);
      }
    };
  }
  async function hwp(u, ext, notes) {
    var c = cfb(u), h = c.read('FileHeader'), out = '', P = notes ? pad() : null, B = [];
    if (!h || h[36] & 6) return [];                 // 암호 문서, 배포용 문서는 본문이 잠겨 있음
    for (var k = 0; ; k++) {
      var b = c.read('BodyText/Section' + k); if (!b) break;
      if (h[36] & 1) b = await inflate(b);
      B.push(b);
    }
    if (P) TOTAL = B.reduce(function (n, b) { return n + records(b, null).length; }, 0); B.forEach(function (b) { out += records(b, P); });
    return [P ? P.fill(out) : out];
  }
  // 본문 구역의 기록을 차례로 읽습니다. P(각주 모음)를 주면 각주 글을 본문에서 떼어 각주가 달린 자리로 보냅니다
  function records(b, P) {
      var v = new DataView(b.buffer, b.byteOffset, b.length), p = 0, out = '', wait = {}, note = null, M = {}, T = [];      // T: 열려 있는 표. M: 각주 자리표 → 각주
      function put(s) { var t = T[T.length - 1]; if (note) note.n.t += s; else if (!t) out += s; else if (t.cur) t.cur.t += s; else t.pre += s; }
      function shut(lv) { while (T.length && lv <= T[T.length - 1].lv) { var t = T.pop(), R = {}; t.a.forEach(function (x) { (R[x.r] = R[x.r] || []).push(x); }); var g = grid(Object.keys(R).map(function (k) { return R[k]; })); put(t.pre + (g ? g.join('\n') + '\n' : t.a.map(function (x) { return x.t; }).join(''))); } }
      while (p + 4 <= b.length) {
        var x = v.getUint32(p, true), n = x >>> 20; p += 4;
        if (n === 0xfff && p + 4 <= b.length) { n = v.getUint32(p, true); p += 4; }
        var tag = x & 0x3ff, lv = x >>> 10 & 0x3ff;
        if (note && lv <= note.lv) note = null; shut(lv);
        if (P && !note) {                                        // 표: 개체 머리 「tbl 」, 표 정보(77) 뒤의 글 상자 머리(72)마다 칸 하나
          var t = T[T.length - 1]; if (tag === 71 && n >= 4 && v.getUint32(p, true) === 0x74626c20) T.push({ lv: lv, pre: '', a: [], cur: null, on: false }); else if (tag === 71 && n >= 4 && v.getUint32(p, true) === 0x67736f20) T.push({ lv: lv, pre: '', a: [], cur: null, box: true });      // 「gso 」: 그리기 개체. 그 안의 글상자(72)를 상자로 봅니다
          else if (t && t.box && tag === 72 && lv > t.lv) t.a.push(t.cur = { c: 0, r: t.a.length, t: '' });
          else if (t && lv === t.lv + 1) { if (tag === 77) t.on = true; else if (tag === 72 && t.on && n >= 12) t.a.push(t.cur = { c: v.getUint16(p + 8, true), r: v.getUint16(p + 10, true), t: '' }); }
        }
        if (P && !note && tag === 71 && n >= 4) {               // 개체 머리: 「fn  」은 각주, 「en  」은 미주. 본문 글자 속의 자리(17번 문자)와 나온 순서로 짝을 맞춥니다
          var id = v.getUint32(p, true); if (id === 0x666e2020 || id === 0x656e2020) { var no = n >= 8 ? v.getUint32(p + 4, true) : 0, q0 = (wait[lv] || []).shift(), nt = P.add(id === 0x666e2020 ? '각주' : '미주', no > 0 && no < 2000 ? no : 0); if (q0) M[q0] = P.mark(nt); note = { n: nt, lv: lv }; }
        }
        if (tag === 67) {
          for (var i = p, e = Math.min(p + n, b.length) - 1, w = [], W = []; i < e;) {
            var q = v.getUint16(i, true);
            if (q >= 32) { w.push(q); i += 2; }
            else if (q === 0 || q === 10 || q === 13 || q >= 24) { if (q === 10) w.push(10); else if (q >= 30) w.push(32); else if (q === 24) w.push(45); i += 2; }
            else { if (q === 9) w.push(32); else if (q === 17 && P && !note) { SEQ++; W.push('\u0003' + SEQ + '\u0004'); w.push(3); (SEQ + '').split('').forEach(function (c) { w.push(c.charCodeAt(0)); }); w.push(4); } i += 16; }    // 표·그림 같은 개체 자리는 여덟 글자를 차지함
          }
          if (!note) wait[lv] = W;
          for (i = 0; i < w.length; i += 8192) put(String.fromCharCode.apply(null, w.slice(i, i + 8192)));
          put('\n');
        }
        p += n;
      }
      shut(-1); return out.replace(/\u0003\d+\u0004/g, function (q) { return M[q] || ''; });
  }
  var SEQ = 0;

  // ---------- PDF ----------
  // PDF 에는 각주 정보가 없어 글자 크기와 자리로 찾습니다. 쪽 맨 아래의 작은 글씨 가운데 번호로 시작하는 줄이 각주이고, 같은 쪽 본문에 같은 번호가 작은 글씨로 있을 때만 떼어 냅니다. 짝이 없으면 본문 그대로 둡니다
  function pdfNotes(pages) {
    var P = pad(), H = {}, body = 0, last = null, spaced = false;
    pages.forEach(function (I) { I.forEach(function (x) { if (x.tb) return; x.h = Math.round(Math.hypot(x.transform[2], x.transform[3]) * 10) / 10; x.y = x.transform[5]; x.x = x.transform[4]; if (x.str.trim()) H[x.h] = (H[x.h] || 0) + x.str.length; if (x.hasEOL && /\s$/.test(x.str)) spaced = true; }); });
    Object.keys(H).forEach(function (h) { if (!body || H[h] > H[body]) body = h; }); body = +body;
    var NUM = /^\s*[(（]?(\d{1,3})\s*[)）]?\s*$/;
    pages.forEach(function (I) {
      var L = [], cut = -1, k;
      I.forEach(function (x) { if (x.tb) { x.y = x.transform[5]; x.x = x.transform[4]; x.h = body; } if (!x.str.trim()) return; var l = L.filter(function (l) { return Math.abs(l.y - x.y) < body * .55; })[0]; if (!l) L.push(l = { y: x.y, a: [], h: 0, h1: 0 }); l.a.push(x); if (x.str.trim().length > l.h1) { l.h1 = x.str.trim().length; l.h = x.h; l.y = x.y; } });      // 줄의 글씨 크기는 가장 긴 조각의 크기
      L.sort(function (a, b) { return a.y - b.y; });                                               // 아래 줄부터
      L.forEach(function (l) { l.a.sort(function (a, b) { return a.x - b.x; }); l.t = l.a.map(function (x) { return x.str; }).join(''); l.no = /^[\s\-–—|]*\d{1,4}(?:\s*\/\s*\d+)?[\s\-–—|]*$/.test(l.t); });
      for (k = 0; k < L.length; k++) { if (L[k].no && cut < 0) continue; if (L[k].h > body * .96) break; cut = k; }
      if (cut < 0) for (k = 0; k < L.length - 1; k++) {                                              // 각주 글씨가 본문만큼 크면, 줄 맨 앞의 작은 번호와 위쪽 본문의 작은 번호가 같은 곳을 찾습니다
        var f = L[k].a[0], fm = NUM.exec(f.str); if (!fm || f.h > body * .85 || L[k].a.length < 2) continue;
        if (L.slice(k + 1).some(function (l) { return l.a.some(function (x, i) { var m = i && x.h <= body * .85 && NUM.exec(x.str); return m && m[1] === fm[1]; }); })) cut = k;
      }
      if (cut < 0) { last = null; return; }
      var B = [], R = {}, open = null, hit = [];
      for (k = cut; k >= 0; k--) if (!(L[k].no && k === 0)) B.push(L[k]);
      for (k = L.length - 1; k > cut; k--) L[k].a.forEach(function (x, i, a) { var m = NUM.exec(x.str); if (m && x.h <= body * .85 && L[k].h > x.h * 1.1 && !(i && /[a-z]\s*$/i.test(a[i - 1].str))) (R[+m[1]] = R[+m[1]] || []).push(x); });      // 10m² 같은 위첨자는 뺍니다
      var lead = [];
      B.forEach(function (l) {
        var m = /^\s*[(（]?(\d{1,3})(?:\s*[)）.]|\s+|(?=[^\d.,\s]))/.exec(l.t), no = m && +m[1];
        if (no && R[no]) { open = { no: no, ref: R[no].filter(function (x) { return x.str.trim() === m[0].trim(); })[0] || R[no][0], l: [l], t: l.t.slice(m[0].length) }; hit.push(open); }
        else if (open) { open.l.push(l); open.t += (spaced ? '' : ' ') + l.t; }
        else lead.push(l);
      });
      if (!hit.length && !(last && lead.length)) { last = null; return; }
      function right(l) { var x = l.a[l.a.length - 1]; return x.x + (x.width || 0); }
      var wide = Math.max.apply(null, L.map(right));
      function drop(l) { l.a.forEach(function (x) { x.gone = true; }); }
      if (lead.length && last && last.full && !/^\s*[※*★☞]/.test(lead[0].t) && !/[.。)）\]」』]\s*$/.test(last.t)) { lead.forEach(function (l) { last.t += (spaced ? '' : ' ') + l.t; drop(l); }); }        // 앞 쪽에서 이어진 각주
      hit.forEach(function (o) { last = P.add('각주', o.no, o.t); last.full = right(o.l[o.l.length - 1]) > wide * .8;      /* 줄 끝까지 차 있을 때만 다음 쪽으로 이어진 것으로 봅니다 */ o.l.forEach(drop); o.ref.str = P.mark(last); });
      if (!hit.length) last = null;
    });
    return pdfFlow(pages.map(function (I) { return I.filter(function (x) { return !x.gone; }); }), spaced).map(P.fill);
  }

  // 한컴에서 만든 PDF 처럼 한글과 숫자·부호를 글꼴마다 따로 그리면, 그린 차례로는 「제 항3」처럼 뒤섞입니다.
  // 같은 줄에서 뒤의 조각이 앞의 조각 위로 되돌아가는 쪽이면 그리기 명령에서 글자 하나하나의 자리를 읽어 왼쪽부터 다시 늘어놓습니다
  function mixed(I) {
    var n = 0, p = null; I.forEach(function (x) { if (!x.str.trim()) return; var t = x.transform, h = Math.hypot(t[2], t[3]) || 1; if (p && Math.abs(p.y - t[5]) < h * .3 && t[4] < p.r - h * .5) n++; p = { y: t[5], r: t[4] + (x.width || 0) }; }); return n > 0;
  }
  async function pdfGlyphs(g, O) {
    var ops = await g.getOperatorList({ annotationMode: 0 }), G = [], st = [], ctm = [1, 0, 0, 1, 0, 0], T = { f: 0, k: .001, c: 0, w: 0, z: 1, l: 0, u: 0 }, tm = ctm, x = 0, y = 0, lx = 0, ly = 0;
    var mul = function (a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; };
    var next = function (a, b) { x = lx += a; y = ly += b; }, save = function () { st.push([ctm, Object.assign({}, T)]); }, back = function () { var s = st.pop(); if (s) { ctm = s[0]; T = s[1]; } };
    G.rules = [];
    ops.fnArray.forEach(function (op, i) {
      var a = ops.argsArray[i] || [], m;
      if (op === O.constructPath) return rules(G.rules, a[0], a[1] && a[1][0], ctm, O);
      if (op === O.save) save(); else if (op === O.restore || op === O.paintFormXObjectEnd) back();
      else if (op === O.transform) ctm = mul(ctm, a); else if (op === O.paintFormXObjectBegin) { save(); if (a[0]) ctm = mul(ctm, a[0]); }
      else if (op === O.beginText) { tm = [1, 0, 0, 1, 0, 0]; x = y = lx = ly = 0; }
      else if (op === O.setTextMatrix) { tm = Array.from(a.length === 1 ? a[0] : a); x = y = lx = ly = 0; }
      else if (op === O.moveText) next(a[0], a[1]); else if (op === O.setLeadingMoveText) { T.l = -a[1]; next(a[0], a[1]); } else if (op === O.nextLine) next(0, -Math.abs(T.l));
      else if (op === O.setLeading) T.l = -a[0]; else if (op === O.setCharSpacing) T.c = a[0]; else if (op === O.setWordSpacing) T.w = a[0]; else if (op === O.setHScale) T.z = a[0] > 5 ? a[0] / 100 : a[0]; else if (op === O.setTextRise) T.u = a[0];
      else if (op === O.setFont) { T.f = Math.abs(a[1]); T.k = .001; try { T.k = (g.commonObjs.get(a[0]).fontMatrix || [.001])[0]; } catch (e) { } if (a[1] < 0) T.f = a[1]; }
      else if (op === O.showText) { m = mul(ctm, tm); (a[0] || []).forEach(function (c) {
        if (typeof c === 'number') { x -= c * T.f * T.k * T.z; return; } if (!c) return; var w = (c.width || 0) * T.f * T.k * T.z, p = mul(m, [1, 0, 0, 1, x, y + T.u]);
        G.push({ s: String(c.unicode || ''), x: p[4], y: p[5], w: w * Math.hypot(m[0], m[1]), h: Math.abs(T.f) * Math.hypot(m[2], m[3]), t: Math.abs(m[1]) > Math.abs(m[0]) * .2 }); x += w + (T.c + (c.isSpace ? T.w : 0)) * T.z; }); }
    });
    return G;
  }
  // 그린 선과 가는 네모를 가로줄 { v: 0, p: y, a, b } 과 세로줄 { v: 1, p: x, a, b } 로 모읍니다. 색칠만 한 넓은 네모와 오려 내는 틀은 뺍니다
  function rules(R, how, d, m, O) {
    if (!d || !d.length || how === O.endPath) return; var line = how === O.stroke || how === O.closeStroke || how === O.fillStroke || how === O.eoFillStroke || how === O.closeFillStroke || how === O.closeEOFillStroke, P = [], s = null;
    var at = function (i) { return [m[0] * d[i] + m[2] * d[i + 1] + m[4], m[1] * d[i] + m[3] * d[i + 1] + m[5]]; };
    for (var i = 0; i < d.length;) { var k = d[i++]; if (k === 0) { P.push(s = [at(i)]); i += 2; } else if (k === 1) { if (s) s.push(at(i)); i += 2; } else if (k === 2) { if (s) s.push(at(i + 4)); i += 6; } else if (k === 3) { if (s) s.push(at(i + 2)); i += 4; } else if (k === 4) { if (s) s.push(s[0]); } else return; }
    var add = function (p, q) { var w = Math.abs(p[0] - q[0]), h = Math.abs(p[1] - q[1]); if (h < 1.5 && w > 3) R.push({ v: 0, p: (p[1] + q[1]) / 2, a: Math.min(p[0], q[0]), b: Math.max(p[0], q[0]) }); else if (w < 1.5 && h > 3) R.push({ v: 1, p: (p[0] + q[0]) / 2, a: Math.min(p[1], q[1]), b: Math.max(p[1], q[1]) }); };
    P.forEach(function (s) {
      var X = s.map(function (p) { return p[0]; }), Y = s.map(function (p) { return p[1]; }), a = Math.min.apply(null, X), b = Math.max.apply(null, X), c = Math.min.apply(null, Y), e = Math.max.apply(null, Y);
      if (!line && b - a < 4 && e - c > 4) add([(a + b) / 2, c], [(a + b) / 2, e]); else if (!line && e - c < 4 && b - a > 4) add([a, (c + e) / 2], [b, (c + e) / 2]); else if (line) for (var k = 1; k < s.length; k++) add(s[k - 1], s[k]);
    });
  }
  // 이어진 선들로 둘러싸인 표와 상자를 찾아 칸마다 글을 모읍니다 → [{ rows: 표의 줄, in: 그 안의 글자인지, top, x, r }]. 왼쪽·오른쪽 테두리가 없는 표도 가로줄 끝을 테두리로 봅니다
  function pdfTables(G) {
    var R = (G.rules || []).slice(0, 6000), E = 3, own = [], sets = {};
    R.forEach(function (r, i) { own[i] = i; }); var root = function (i) { while (own[i] !== i) i = own[i] = own[own[i]]; return i; };
    var meet = function (r, s) { return r.v === s.v ? Math.abs(r.p - s.p) < E && r.a < s.b + E && s.a < r.b + E : r.p > s.a - E && r.p < s.b + E && s.p > r.a - E && s.p < r.b + E; };
    for (var i = 0; i < R.length; i++) for (var j = 0; j < i; j++) if (root(i) !== root(j) && meet(R[i], R[j])) own[root(i)] = root(j);
    R.forEach(function (r, i) { var k = root(i); (sets[k] = sets[k] || []).push(r); });
    // 쪽이 바뀌며 위아래 선 없이 잘린 상자: 가로줄이 없는 세로줄끼리 길이와 높이가 같으면 한 상자의 양쪽 테두리로 봅니다
    var lone = Object.keys(sets).filter(function (k) { return sets[k].every(function (r) { return r.v; }); }), ext = function (k) { return [Math.min.apply(null, sets[k].map(function (r) { return r.a; })), Math.max.apply(null, sets[k].map(function (r) { return r.b; }))]; };
    lone.forEach(function (k, i) { if (!sets[k]) return; var e = ext(k); if (e[1] - e[0] < 20) return; lone.slice(i + 1).forEach(function (q) { if (!sets[q]) return; var f = ext(q); if (Math.abs(e[0] - f[0]) < E && Math.abs(e[1] - f[1]) < E) { sets[k] = sets[k].concat(sets[q]); delete sets[q]; } }); });
    return Object.keys(sets).map(function (k) {
      var S = sets[k], X = [], Y = [], put = function (A, v) { if (!A.some(function (x) { return Math.abs(x - v) < E * 1.5; })) A.push(v); };
      S.forEach(function (r) { if (r.v) put(X, r.p); else put(Y, r.p); }); S.forEach(function (r) { if (r.v) return; [r.a, r.b].forEach(function (v) { if (!X.length || v < Math.min.apply(null, X) - 12 || v > Math.max.apply(null, X) + 12) put(X, v); }); });
      S.forEach(function (r) { if (r.v) [r.a, r.b].forEach(function (v) { if (!Y.length || v < Math.min.apply(null, Y) - 12 || v > Math.max.apply(null, Y) + 12) put(Y, v); }); });      // 위나 아래 선이 없으면 세로줄 끝이 테두리
      if (X.length < 2 || Y.length < 2) return null; X.sort(function (a, b) { return a - b; }); Y.sort(function (a, b) { return b - a; }); var nx = X.length - 1, ny = Y.length - 1; if (nx > 40 || ny > 200 || X[nx] - X[0] < 50 || Y[0] - Y[ny] < 10) return null;
      var wall = function (v, p, m) { return S.some(function (r) { return r.v === v && Math.abs(r.p - p) < E * 1.5 && r.a < m && r.b > m; }); }, id = [], find = function (i) { while (id[i] !== i) i = id[i]; return i; }, r, c; for (i = 0; i < nx * ny; i++) id[i] = i;
      for (r = 0; r < ny; r++) for (c = 0; c < nx; c++) { var my = (Y[r] + Y[r + 1]) / 2, mx = (X[c] + X[c + 1]) / 2, q = r * nx + c; if (c + 1 < nx && !wall(1, X[c + 1], my)) id[find(q + 1)] = find(q); if (r + 1 < ny && !wall(0, Y[r + 1], mx)) { var u = find(q), w = find(q + nx); if (u !== w) id[Math.max(u, w)] = Math.min(u, w); } }
      var cells = {}, inside = function (g) { return g.x + g.w / 2 > X[0] && g.x + g.w / 2 < X[nx] && g.y + g.h * .3 < Y[0] && g.y + g.h * .3 > Y[ny]; }, n = 0;
      G.forEach(function (g) { if (!inside(g)) return; var c = 0, r = 0; while (c < nx - 1 && g.x + g.w / 2 > X[c + 1]) c++; while (r < ny - 1 && g.y + g.h * .3 < Y[r + 1]) r++; var k = find(r * nx + c); (cells[k] = cells[k] || []).push(g); n++; });
      if (!n) return null; var K = Object.keys(cells), rows = {};
      K.forEach(function (k) { var r = Math.floor(k / nx); (rows[r] = rows[r] || []).push({ c: k % nx, t: pdfFlow([pdfLines(cells[k])], false, true)[0] }); });
      var g = grid(Object.keys(rows).map(Number).sort(function (a, b) { return a - b; }).map(function (r) { return rows[r]; }));
      return g && { rows: g, top: Y[0], x: X[0], r: X[nx], area: (X[nx] - X[0]) * (Y[0] - Y[ny]), has: inside, full: nx * ny === 1 && n > G.length * .8 && Y[0] - Y[ny] > 400 };
    }).filter(Boolean).sort(function (a, b) { return b.area - a.area; });
  }
  // 표 안의 표는 바깥 표의 칸으로 읽습니다. frame: 쪽 테두리는 빼고
  function outer(T, frame) {
    var E = 3; return T.filter(function (t) { return !(frame && t.full); }).filter(function (t, i, A) { return !A.slice(0, i).some(function (o) { return t.top <= o.top + E && t.x >= o.x - E && t.r <= o.r + E && o.has({ x: (t.x + t.r) / 2, y: t.top - 4, w: 0, h: 0 }); }); });
  }
  // 한 쪽의 글자를 표와 나머지로 나누어 위에서부터 늘어놓습니다
  function pdfPage(G, T) {
    var I = pdfLines(G.filter(function (g) { return !T.some(function (t) { return t.has(g); }); })); T.sort(function (a, b) { return b.top - a.top; }).forEach(function (t) {
      var k = 0; while (k < I.length && !(I[k].transform[5] < t.top && (!k || I[k - 1].hasEOL))) k++; var h = 10;
      I.splice.apply(I, [k, 0].concat(t.rows.map(function (s, i) { return { str: s, tb: true, h: h, transform: [h, 0, 0, h, t.x, t.top - 1 - i * .01], width: t.r - t.x, hasEOL: true }; })));
    }); return I;
  }
  // 글자들을 줄로 묶어 pdf.js 의 글 조각과 같은 모양으로 돌려줍니다. 글씨 크기가 바뀌면(작은 각주 번호) 조각을 나눕니다
  function pdfLines(G) {
    var L = [], out = []; G = G.filter(function (c) { return c.s && !c.t && c.h > 0; });
    G.forEach(function (c) { var l = null; for (var k = L.length - 1; k >= 0 && !l; k--) if (Math.abs(L[k].y - c.y) < Math.max(L[k].h, c.h) * .45) l = L[k]; if (!l) L.push(l = { y: c.y, h: c.h, a: [] }); if (c.h > l.h) { l.h = c.h; l.y = c.y; } l.a.push(c); });
    L.sort(function (a, b) { return b.y - a.y; }).forEach(function (l) {
      var A = l.a.sort(function (a, b) { return a.x - b.x; }).filter(function (c, i, a) { for (var k = i - 1; k >= 0 && k > i - 4; k--) if (a[k].s === c.s && Math.abs(a[k].x - c.x) < c.h * .12 && c.s.trim()) return false; return true; });      // 굵게 보이려고 겹쳐 그린 글자는 하나만
      var gap = A.slice(1).map(function (c, i) { return (c.x - A[i].x - A[i].w) / c.h; }).sort(function (a, b) { return a - b; }), mid = Math.max(0, gap.length > 5 ? gap[gap.length >> 1] : 0), now = null, p = null;
      if (!A.some(function (c) { return c.s.trim(); })) return;
      A.forEach(function (c) {
        var s = c.s.replace(/[\ufb00-\ufb06]/g, function (q) { return q.normalize('NFKC'); }), d = p ? c.x - p.x - p.w : 0, sp = p && p.s.trim() && s.trim() && d > c.h * (Math.min(mid, .3) + .17) ? d > c.h * 2.5 ? '  ' : ' ' : '';
        if (now && Math.abs(now.h - c.h) > now.h * .12 && s.trim()) { now.str += sp; now = null; } else if (now) now.str += sp;
        if (!now) out.push(now = { str: '', h: c.h, transform: [c.h, 0, 0, c.h, c.x, c.y], width: 0, hasEOL: false });
        now.str += s; now.width = Math.max(now.width, c.x + c.w - now.transform[4]); p = c;
      });
      out[out.length - 1].hasEOL = true;
    });
    return out;
  }
  // 화면 너비에 맞춰 바뀐 줄을 문단으로 잇고 쪽 번호 줄을 뺍니다. 오른쪽 끝까지 찬 줄만 다음 줄과 잇고, 번호나 기호로 시작하는 줄과 칸이 벌어진 줄(표)은 그대로 둡니다
  var ITEM = /^\s*(?:\d{1,2}[.)](?!\s*\d)\s*\S|[(（]\d{1,2}[)）]|[가나다라마바사아자차카타파하][.)]|[(（][가-하][)）]|[①-⑳㉠-㉻]|[-–•·∙○●◯□■▶▷◆◇※*ㅇ☞【<]\s*\S|제\s*\d+\s*(?:조(?:의\s*\d+)?\s*[(（]|[장절관편]\s))/;
  function pdfFlow(pages, spaced, cell) {                  // cell: 표의 한 칸. 너비가 좁고 쪽 번호가 없습니다
    var D = pages.map(function (I) {
      var L = [], l = null, R = 0; I.forEach(function (x) {
        if (!l) L.push(l = { t: '', x: Infinity, r: 0, y: 0, h: 0, n: 0, gap: !!x.tb, tb: x.tb }); var t = x.transform, h = Math.hypot(t[2], t[3]), n = x.str.trim().length; l.t += x.str;
        if (n) { if (l.r && t[4] - l.r > h * 2.5 || /\S {2,}\S/.test(x.str)) l.gap = true; l.x = Math.min(l.x, t[4]); l.r = Math.max(l.r, t[4] + (x.width || 0)); if (n > l.n) { l.n = n; l.h = h; l.y = t[5]; } } if (x.hasEOL) l = null;
      });
      L = L.filter(function (l) { return l.t.trim(); }); var no = /^\s*[-–—|]*\s*\d{1,4}(?:\s*\/\s*\d+)?\s*[-–—|]*\s*$/;
      if (cell) { } else if (L.length > 1 && no.test(L[L.length - 1].t)) L.pop(); else if (L.length > 1 && no.test(L[0].t)) L.shift();
      L.forEach(function (l) { R = Math.max(R, l.r); }); var dy = L.slice(1).map(function (l, i) { return L[i].y - l.y; }).filter(function (d) { return d > 0; }).sort(function (a, b) { return a - b; });
      L.forEach(function (l, i) { l.full = l.r > R - l.h * 1.6 && l.r - l.x > l.h * (cell ? 3 : 12); l.far = i && dy.length > 3 && L[i - 1].y - l.y > dy[dy.length >> 1] * 1.4; }); return L;
    });
    var W = {}; D.forEach(function (L) { L.forEach(function (l) { l.t.trim().split(/\s+/).slice(1, -1).forEach(function (w) { W[w] = 1; }); }); }); var all = Object.keys(W).join(' ');
    // 줄 끝에서 낱말이 잘렸는지는 PDF 에 적혀 있지 않습니다. 이어 붙인 말이 다른 곳에 나오거나, 앞말이 조사나 어미로 끝나지 않으면 붙입니다
    function glue(a, b) {
      if (/\s$/.test(a) || /^\s/.test(b)) return ''; if (spaced) return ''; var p = /\S+$/.exec(a)[0], q = /^\S+/.exec(b)[0];
      if (/^[.,)”’」』\]:;]/.test(q) || /[(“‘「『\[]$/.test(p)) return ''; if (/[.,:;)”’」』\]]$/.test(p)) return ' '; if (W[p + q] || p.length > 1 && all.indexOf(p + q.charAt(0)) >= 0) return '';
      if (/^(?:은|는|이|가|을|를|의|에|에서|에게|로|으로|와|과|도|만|부터|까지|한다|하여|된다|되는|하는|있는|습니다|합니다|니다|자|조|항|호|년|월|일)[.,)”]*$/.test(q) && !W[q]) return ''; if (W[p] && W[q]) return ' ';
      if (/^(?:이|그|저|본|각|및|등|또|또는|위|수|할|한|된|될)$/.test(p) || /^(?:이하|이상|미만|초과|이내|또는|및|대한|대하여|따른|따라|위한|있|없|되[는어면었]|않)/.test(q)) return ' ';
      return /(?:[은는을를의에로와과도며고및한된할될인서면]|..[이가]|하여|위해|따라|대해|대한)$/.test(p) ? ' ' : W[q] ? ' ' : '';
    }
    function joins(a, b, over) {
      if (!a.full || a.gap || b.gap || Math.abs(a.h - b.h) > a.h * .12 || ITEM.test(b.t) && !/[,(（및또는의]\s*$/.test(a.t) && !(/^\s*[가-하]\./.test(b.t) && !/[.。:：)）\]」』”’]\s*$/.test(a.t))) return false;      // 「판단하여야 한」 다음 줄의 「다.」는 번호가 아니라 문장의 끝입니다
      var end = /[.。][)”’」』\]]*\s*$/.test(a.t);
      return over ? !end : !(b.far || end && b.x > a.x + a.h * .8);
    }
    var out = [], last = null; D.forEach(function (L, n) {
      var P = []; L.forEach(function (l, i) {
        // 쪽이 바뀌며 나뉜 상자는 하나로 잇습니다. 앞 쪽의 마지막과 이 쪽의 처음이 상자이고 양쪽 테두리의 자리가 같을 때
        if (!i && n && last && last.tb && l.tb && last.t.charAt(0) === '┃' && l.t.charAt(0) === '┃' && Math.abs(last.x - l.x) < 4 && Math.abs(last.r - l.r) < 4) { var v = out[last.pg], u = l.t.slice(2); v[v.length - 1] += /[.。][)”’」』\]]*\s*$/.test(last.t) ? ' ⏎ ' + u : glue(last.t, u) + u; l.pg = last.pg; last = l; return; }
        if (last && joins(last, l, !i && n)) { var w = i ? P : out[last.pg]; if (w.length) { var k = w.length - 1; w[k] += glue(w[k], l.t) + l.t; l.pg = i ? n : last.pg; if (!i) l.only = true; last = l; return; } } if (last && last.only && i === 1 && joins(last, l)) { w = out[last.pg]; w[w.length - 1] += glue(w[w.length - 1], l.t) + l.t; l.pg = last.pg; last = l; return; } P.push(l.t); l.pg = n; last = l; });
      out.push(P);
    });
    return out.map(function (P) { return P.join('\n'); });
  }
  async function pdf(u, first, notes) {                    // first(글 조각들, 쪽 크기)를 주면 1쪽만 읽습니다
    var base = new URL('vendor/pdfjs/', document.baseURI).href, L, out = [], keep = [];
    try { L = await import(base + 'pdf.min.mjs'); } catch (e) { e = new Error('PDF 읽기 도구를 불러오지 못했습니다.'); e.retry = true; throw e; }
    L.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    var task = L.getDocument({ data: u.slice(), cMapUrl: base + 'cmaps/', cMapPacked: true, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
    task.onPassword = function () { task.destroy(); };
    try {
      var d = await task.promise;
      for (var i = 1; i <= Math.min(d.numPages, 2000); i++) {
        var g = await d.getPage(i), c = await g.getTextContent();
        var I = c.items, G = mixed(I) || notes ? await pdfGlyphs(g, L.OPS) : null, T = notes && G ? pdfTables(G) : []; if (!notes && G) I = redo(I, G, []);
        if (typeof first === 'function') { first(I, g.view); break; }
        if (notes) keep.push({ I: I, G: G, T: T }); else out.push(I.map(function (x) { return x.str + (x.hasEOL ? '\n' : ''); }).join(''));
        g.cleanup();
      }
    } finally { task.destroy(); }
    if (!notes) return out; var full = function (p) { return p.T.some(function (t) { return t.full; }); }, frame = keep.length > 0 && full(keep[0]) && keep.filter(full).length > keep.length * .7;      // 첫 쪽부터 거의 모든 쪽에 있으면 쪽 테두리, 아니면 한 쪽을 다 채운 상자
    return pdfNotes(keep.map(function (p) { var T = outer(p.T, frame); return T.length || mixed(p.I) ? redo(p.I, p.G, T) : p.I; }));
  }
  function redo(I, G, T) { var J = pdfPage(G, T), size = function (a) { return a.map(function (x) { return x.str; }).join('').replace(/[\s│┃⏎]/g, '').length; }; return size(J) > size(I) * .9 ? J : I; }      // 글자가 빠졌으면 전처럼 둡니다

  // 첫 장 위쪽의 글(의견서 날짜를 찾는 데 씁니다). 본문 글에는 없거나 순서가 뒤섞이는 곳을 따로 읽습니다.
  // 워드는 머리글, PDF 는 1쪽 위 3분의 1에서 오른쪽 글을 먼저, 이어서 줄 전체를 돌려줍니다. 나머지 형식은 본문 첫 줄들로 충분해 빈 배열입니다
  async function top(u, ext) {
    var out = [];
    if (ext === 'docx') {
      var z = unzip(u), h = z.names.filter(function (n) { return /^word\/header\d*\.xml$/.test(n); }).sort();
      for (var i = 0; i < h.length; i++) out.push(flow(await z.text(h[i])));
    } else if (ext === 'pdf') await pdf(u, function (items, box) {
      var L = [], W = box[2] - box[0], H = box[3] - box[1];
      items.forEach(function (x) { var X = x.transform[4] - box[0], Y = x.transform[5] - box[1]; if (!x.str.trim() || Y < H * .66) return; var l = L.filter(function (l) { return Math.abs(l.y - Y) < 4; })[0]; if (!l) L.push(l = { y: Y, a: [] }); l.a.push({ x: X, w: x.width || 0, s: x.str }); });
      L.sort(function (a, b) { return b.y - a.y; });
      function join(a) { return a.sort(function (p, q) { return p.x - q.x; }).map(function (p, k) { return (k && p.x - a[k - 1].x - a[k - 1].w > 1.5 ? ' ' : '') + p.s; }).join(''); }
      out = L.map(function (l) { return join(l.a.filter(function (p) { return p.x > W * .45; })); }).concat(L.map(function (l) { return join(l.a); }));
    });
    return clean(out.join('\n')).split('\n').filter(Boolean);
  }

  function txt(u) { try { return [new TextDecoder('utf-8', { fatal: true }).decode(u)]; } catch (e) { return [new TextDecoder('euc-kr').decode(u)]; } }
  function clean(t) { return t.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u200b\ufeff\ufffd\ue000-\uf8ff]/g, ' ').replace(/[ \u00a0\u3000]{2,}/g, '  ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim(); }

  window.NLRC_TEXT = {
    unzip: unzip,                                  // 업무현황의 엑셀 올리기(work.js)가 씁니다
    top: top,
    extract: async function (u, ext, notes) {
      var f = { pdf: pdf, hwp: hwp, txt: txt }[ext] || (/^(hwpx|docx|xlsx|pptx)$/.test(ext) ? office : null);
      if (!f) return [];
      var a = (await f(u, ext, notes)).map(clean);
      return (a.join('').match(/[가-힣A-Za-z]/g) || []).length < 20 ? [] : a;   // 글이 거의 없으면 스캔본으로 봄
    }
  };
})();
