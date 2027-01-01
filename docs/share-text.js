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
  // extract(…, true) 로 부르면 표의 한 줄을 「칸 │ 칸 │ 칸」 한 줄로 씁니다. rows: 줄마다 [{ c: 몇째 칸, t: 글 }]. 한 줄이나 한 칸짜리 표와 본문을 담은 틀(긴 칸)은 표로 보지 않고 null
  function grid(rows) {
    var use = {}, big = false, one = function (t) { return t.replace(/[\s│]+/g, ' ').trim(); };
    rows = rows.map(function (r) { var o = {}; r.forEach(function (x) { var t = one(x.t); if (!t) return; o[x.c] = o[x.c] ? o[x.c] + ' ' + t : t; use[x.c] = 1; if (t.length > 500) big = true; }); return o; }).filter(function (o) { return Object.keys(o).length; });
    var C = Object.keys(use).map(Number).sort(function (a, b) { return a - b; }); if (big || rows.length < 2 || C.length < 2) return null;
    return rows.map(function (o) { return C.map(function (c) { return o[c] || ''; }).join(' │ '); });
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
  function docxTables(x) {
    return tables(x, 'w:tbl', function (b) { return bits(b, 'w:tr').map(function (r) { var c = 0; return bits(r, 'w:tc').map(function (d) { var at = c; c += +(/<w:gridSpan\s[^>]*w:val="(\d+)"/.exec(d) || [0, 1])[1]; return { c: at, t: flow('<' + d) }; }); }); });
  }
  function hwpxTables(x) {
    var tag = (/<((?:\w+:)?)tbl[\s>]/.exec(x) || [])[1]; if (tag === undefined) return x;
    return tables(x, tag + 'tbl', function (b) { var R = {}; bits(b, tag + 'tc').forEach(function (d, i) { var A = /<(?:\w+:)?cellAddr\s[^>]*>/.exec(d) || [''], n = function (k) { return +(new RegExp(k + '="(\\d+)"').exec(A[0]) || [0, i])[1]; }; (R[n('rowAddr')] = R[n('rowAddr')] || []).push({ c: n('colAddr'), t: flow('<' + d) }); }); return Object.keys(R).map(function (k) { return R[k]; }); });
  }
  async function docxNotes(z, x) {
    var P = pad(), D = {};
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
    if (ext === 'hwpx') { var s = pick(/^Contents\/section\d+\.xml$/), t = '', P = pad(); for (i = 0; i < s.length; i++) t += (notes ? hwpxNotes(await z.text(s[i]), P) : flow(await z.text(s[i]))) + '\n'; return [t]; }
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
    var c = cfb(u), h = c.read('FileHeader'), out = '', P = notes ? pad() : null;
    if (!h || h[36] & 6) return [];                 // 암호 문서, 배포용 문서는 본문이 잠겨 있음
    for (var k = 0; ; k++) {
      var b = c.read('BodyText/Section' + k); if (!b) break;
      if (h[36] & 1) b = await inflate(b);
      out += records(b, P);
    }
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
          var t = T[T.length - 1]; if (tag === 71 && n >= 4 && v.getUint32(p, true) === 0x74626c20) T.push({ lv: lv, pre: '', a: [], cur: null, on: false });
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
    pages.forEach(function (I) { I.forEach(function (x) { x.h = Math.round(Math.hypot(x.transform[2], x.transform[3]) * 10) / 10; x.y = x.transform[5]; x.x = x.transform[4]; if (x.str.trim()) H[x.h] = (H[x.h] || 0) + x.str.length; if (x.hasEOL && /\s$/.test(x.str)) spaced = true; }); });
    Object.keys(H).forEach(function (h) { if (!body || H[h] > H[body]) body = h; }); body = +body;
    var NUM = /^\s*[(（]?(\d{1,3})\s*[)）]?\s*$/;
    pages.forEach(function (I) {
      var L = [], cut = -1, k;
      I.forEach(function (x) { if (!x.str.trim()) return; var l = L.filter(function (l) { return Math.abs(l.y - x.y) < body * .55; })[0]; if (!l) L.push(l = { y: x.y, a: [], h: 0, h1: 0 }); l.a.push(x); if (x.str.trim().length > l.h1) { l.h1 = x.str.trim().length; l.h = x.h; l.y = x.y; } });      // 줄의 글씨 크기는 가장 긴 조각의 크기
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
    return pages.map(function (I) { return P.fill(I.filter(function (x) { return !x.gone; }).map(function (x) { return x.str + (x.hasEOL ? '\n' : ''); }).join('')); });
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
        if (typeof first === 'function') { first(c.items, g.view); break; }
        if (notes) keep.push(c.items); else out.push(c.items.map(function (x) { return x.str + (x.hasEOL ? '\n' : ''); }).join(''));
        g.cleanup();
      }
    } finally { task.destroy(); }
    return notes ? pdfNotes(keep) : out;
  }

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
