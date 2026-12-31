// 공유 자료에서 검색용 본문을 뽑습니다. 관리자가 자료를 공개할 때 관리자 브라우저 안에서만 돌고, 파일을 다른 곳으로 보내지 않습니다.
// window.NLRC_TEXT.extract(Uint8Array, 확장자) → 쪽(슬라이드·시트)별 글 배열. 글이 없으면(스캔본·그림·옛 doc/xls/ppt·암호 문서) 빈 배열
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
  function order(a) { return a.sort(function (x, y) { return +/(\d+)\.xml$/.exec(x)[1] - +/(\d+)\.xml$/.exec(y)[1]; }); }
  async function office(u, ext) {
    var z = unzip(u), out = [], i, pick = function (re) { return order(z.names.filter(function (n) { return re.test(n); })); };
    if (ext === 'docx') return [flow(await z.text('word/document.xml'))];
    if (ext === 'hwpx') { var s = pick(/^Contents\/section\d+\.xml$/), t = ''; for (i = 0; i < s.length; i++) t += flow(await z.text(s[i])) + '\n'; return [t]; }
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
  async function hwp(u) {
    var c = cfb(u), h = c.read('FileHeader'), out = '';
    if (!h || h[36] & 6) return [];                 // 암호 문서, 배포용 문서는 본문이 잠겨 있음
    for (var k = 0; ; k++) {
      var b = c.read('BodyText/Section' + k); if (!b) break;
      if (h[36] & 1) b = await inflate(b);
      var v = new DataView(b.buffer, b.byteOffset, b.length), p = 0;
      while (p + 4 <= b.length) {
        var x = v.getUint32(p, true), n = x >>> 20; p += 4;
        if (n === 0xfff && p + 4 <= b.length) { n = v.getUint32(p, true); p += 4; }
        if ((x & 0x3ff) === 67) {
          for (var i = p, e = Math.min(p + n, b.length) - 1, w = []; i < e;) {
            var q = v.getUint16(i, true);
            if (q >= 32) { w.push(q); i += 2; }
            else if (q === 0 || q === 10 || q === 13 || q >= 24) { if (q === 10) w.push(10); else if (q >= 30) w.push(32); else if (q === 24) w.push(45); i += 2; }
            else { if (q === 9) w.push(32); i += 16; }    // 표·그림 같은 개체 자리는 여덟 글자를 차지함
          }
          for (i = 0; i < w.length; i += 8192) out += String.fromCharCode.apply(null, w.slice(i, i + 8192));
          out += '\n';
        }
        p += n;
      }
    }
    return [out];
  }

  // ---------- PDF ----------
  async function pdf(u, first) {                    // first(글 조각들, 쪽 크기)를 주면 1쪽만 읽습니다
    var base = new URL('vendor/pdfjs/', document.baseURI).href, L, out = [];
    try { L = await import(base + 'pdf.min.mjs'); } catch (e) { e = new Error('PDF 읽기 도구를 불러오지 못했습니다.'); e.retry = true; throw e; }
    L.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    var task = L.getDocument({ data: u.slice(), cMapUrl: base + 'cmaps/', cMapPacked: true, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
    task.onPassword = function () { task.destroy(); };
    try {
      var d = await task.promise;
      for (var i = 1; i <= Math.min(d.numPages, 2000); i++) {
        var g = await d.getPage(i), c = await g.getTextContent();
        if (typeof first === 'function') { first(c.items, g.view); break; }
        out.push(c.items.map(function (x) { return x.str + (x.hasEOL ? '\n' : ''); }).join(''));
        g.cleanup();
      }
    } finally { task.destroy(); }
    return out;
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
    extract: async function (u, ext) {
      var f = { pdf: pdf, hwp: hwp, txt: txt }[ext] || (/^(hwpx|docx|xlsx|pptx)$/.test(ext) ? office : null);
      if (!f) return [];
      var a = (await f(u, ext)).map(clean);
      return (a.join('').match(/[가-힣A-Za-z]/g) || []).length < 20 ? [] : a;   // 글이 거의 없으면 스캔본으로 봄
    }
  };
})();
