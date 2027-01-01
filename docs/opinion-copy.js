// 의견서의 「서식 PDF」: 원본 모양 그대로 회사명만 가려 쪽 그림으로 만든 PDF. 실적이나 승인으로 받는 회원에게 원본 대신 보내고, 받을 때 opinion-pdf.js 가 이름을 찍습니다.
// 모두 이 브라우저 안에서 만듭니다. 한글(hwp·hwpx)은 vendor/rhwp(@rhwp/core 0.9.3, MIT, 쓸 때만 약 11MB 내려받음), PDF 는 pdfjs 로 그립니다. 워드는 바꾸지 않습니다(PDF 로 저장해 올림).
// 그림 속에 든 회사명(로고, 도장, 스캔한 쪽)은 찾지 못하므로 미리 보기로 확인하게 합니다.
(function () {
  'use strict';
  var BASE = new URL('.', document.currentScript.src).href, HW = null, MAXP = 200;
  // 회사명의 여러 모양. 구글 쪽 ptMask_ 의 본문 규칙과 같습니다(회사명 전체, 법인 형태를 뺀 이름, 붙여 쓴 이름)
  function names(co) {
    var k = String(co).replace(/\(주\)|㈜|\(유\)|\(사\)|\(재\)|주식\s*회사|유한\s*회사|(?:재단|사단|의료|학교|사회복지)\s*법인/g, ' ').trim(), o = {};
    return [String(co).trim(), k, k.replace(/\s+/g, '')].filter(function (s) { return s.length > 1 && !o[s] && (o[s] = 1); }).sort(function (a, b) { return b.length - a.length; });
  }
  // 네 글자부터는 「가나다 전자」처럼 띄어 쓴 것도 찾습니다. 짧은 이름은 다른 낱말과 겹치기 쉬워 그대로 적힌 것만 찾습니다
  function find(co) { var a = names(co).map(function (s) { var c = s.replace(/\s+/g, '').split('').map(function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }); return c.length < 4 ? s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : c.join('\\s*'); }); return a.length ? new RegExp(a.join('|'), 'g') : null; }
  function bad(t) { var e = new Error(t); e.copy = true; return e; }

  function engine() {
    return HW = HW || (async function () {
      var c = null, last = ''; globalThis.measureTextWidth = function (f, t) { c = c || document.createElement('canvas').getContext('2d'); if (f !== last) { c.font = f; last = f; } return c.measureText(t).width; };
      var m = await import(BASE + 'vendor/rhwp/rhwp.js'), r = await fetch(BASE + 'vendor/rhwp/rhwp_bg.wasm.gz'); if (!r.ok) throw bad('한글 변환 도구를 불러오지 못했습니다. 잠시 뒤 다시 해 주세요.');
      await m.default({ module_or_path: await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() }); return m;
    })().catch(function (e) { HW = null; throw e.copy ? e : bad('한글 변환 도구를 불러오지 못했습니다. 잠시 뒤 다시 해 주세요.'); });
  }
  async function hangul(u, co) {
    var m = await engine(), d, hits = 0, re = find(co);
    try { d = new m.HwpDocument(u); } catch (e) { throw bad('이 한글 파일은 모양 그대로 바꾸지 못했습니다. 한글에서 PDF로 저장해 첨부해 주세요.'); }
    try {
      var n = d.pageCount(), all = function () { var t = []; for (var i = 0; i < n; i++) t.push(d.getPageText(i)); return t.join('\n'); };
      if (n > MAXP) throw bad(MAXP + '쪽이 넘는 문서는 바꿀 수 없습니다.');
      if (re) {
        var L = {}; names(co).concat(all().match(re) || []).forEach(function (s) { if (s.indexOf('\n') < 0) L[s] = 1; });
        Object.keys(L).sort(function (a, b) { return b.length - a.length; }).forEach(function (s) { [d.replaceAll(s, '○○', true), d.replaceAllInNotesHeaders(s, '○○', true)].forEach(function (r) { hits += +(JSON.parse(r).count || 0); }); });
        n = d.pageCount(); if (re.test(all())) throw bad('회사명을 모두 가리지 못했습니다. 회사명을 지우고 PDF로 저장해 첨부해 주세요.');
      }
    } catch (e) { d.free(); throw e.copy ? e : bad('이 한글 파일은 모양 그대로 바꾸지 못했습니다. 한글에서 PDF로 저장해 첨부해 주세요.'); }
    return { n: n, hits: function () { return hits; }, blank: function () { return 0; }, get: async function (i) { var c = document.createElement('canvas'); d.renderPageToCanvas(i, c, 2); c.getContext('2d').setTransform(1, 0, 0, 1, 0, 0); return c; }, end: function () { d.free(); } };
  }
  async function pdf(u, co, pictures) {
    var re = find(co), hits = 0, blank = 0, s; try { s = await pictures(u, 'pdf'); } catch (e) { throw bad('PDF를 열지 못했습니다. 암호가 걸렸거나 손상된 파일일 수 있습니다.'); }
    if (s.n > MAXP) { s.end(); throw bad(MAXP + '쪽이 넘는 문서는 바꿀 수 없습니다.'); }
    return { n: s.n, hits: function () { return hits; }, blank: function () { return blank; }, end: s.end, get: function (i) {
      return s.get(i, async function (page, v, c) {
        var T = (await page.getTextContent({ disableNormalization: true })).items.filter(function (x) { return x.str !== undefined; }), all = '', at = [], g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0);
        T.forEach(function (x, k) { for (var j = 0; j < x.str.length; j++) { all += x.str[j]; at.push([k, j]); } if (x.hasEOL) { all += '\n'; at.push(null); } });
        if (all.replace(/\s/g, '').length < 20) blank++; if (!re) return;
        all.replace(re, function (m) {
          var p = arguments[arguments.length - 2], B = {}; hits++; for (var q = p; q < p + m.length; q++) if (at[q]) { var b = B[at[q][0]] = B[at[q][0]] || [at[q][1], 0]; b[1] = at[q][1] + 1; }
          Object.keys(B).forEach(function (k) {                 // 글자 상자에서 회사명이 차지하는 부분만 덮습니다
            var x = T[k], tr = x.transform, L = Math.hypot(tr[0], tr[1]) || 1, ux = tr[0] / L, uy = tr[1] / L, h = Math.hypot(tr[2], tr[3]) || x.height; g.font = '100px sans-serif';
            var w = function (s) { return g.measureText(s).width; }, W = w(x.str) || 1, a = w(x.str.slice(0, B[k][0])) / W * x.width - h * .12, z = w(x.str.slice(0, B[k][1])) / W * x.width + h * .12;
            var P = [[a, -.28], [z, -.28], [z, .95], [a, .95]].map(function (o) { return v.convertToViewportPoint(tr[4] + ux * o[0] - uy * h * o[1], tr[5] + uy * o[0] + ux * h * o[1]); });
            g.fillStyle = '#fff'; g.beginPath(); P.forEach(function (o, n) { g[n ? 'lineTo' : 'moveTo'](o[0], o[1]); }); g.closePath(); g.fill(); g.strokeStyle = '#999'; g.lineWidth = 1; g.stroke();
          }); return m;
        });
      });
    } };
  }
  // 돌려주는 값: { blob, n 쪽수, hits 가린 곳, blank 글자가 없어 회사명을 찾지 못한 쪽수, shots 미리 보기 그림 }
  async function make(u, ext, co, o) {
    o = o || {}; var s = await (ext === 'pdf' ? pdf(u, co, o.pictures) : hangul(u, co)), shots = [];
    var b = await window.NLRC_OPPDF.copy({ n: s.n, end: s.end, get: async function (i) { if (o.step) o.step(i + 1, s.n); var c = await s.get(i); if (o.shots) shots.push(URL.createObjectURL(await new Promise(function (r) { c.toBlob(r, 'image/jpeg', .8); }))); return c; } });
    if (b.size > 15 * 1048576) { shots.forEach(URL.revokeObjectURL); throw bad('만든 PDF가 15MB를 넘어 저장할 수 없습니다.'); }
    return { blob: b, n: s.n, hits: s.hits(), blank: s.blank(), shots: shots };
  }
  window.NLRC_OPCOPY = { auto: function (ext) { return ext === 'hwp' || ext === 'hwpx' || ext === 'pdf'; }, make: make };
})();
