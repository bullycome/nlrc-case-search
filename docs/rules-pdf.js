// 취업규칙 검토결과를 글자를 긁을 수 있는 가로 A4 PDF로 만듭니다(rules.js 가 내려받을 때만 부름).
// 브라우저 안에서만 만들고 내용을 밖으로 보내지 않습니다. vendor/pdfmake: pdfmake 0.3.16(MIT), Noto Sans KR(SIL OFL 1.1, 쓰는 글자만 추림)
(function () {
  'use strict';
  var BASE = 'vendor/pdfmake/', FONT = { normal: 'NotoSansKR-Regular.ttf', bold: 'NotoSansKR-Bold.ttf' };
  var BLUE = '#1450c8', GRAY = '#5b665b', GREEN = '#1f6b3a', RED = '#c62828', AMBER = '#8a5a00', LINE = '#9aa39a';
  var ready = null;
  function script(u) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function font(n) {
    return fetch(BASE + n + '.gz').then(function (r) { if (!r.ok) throw new Error('font'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).blob(); }).then(function (b) {
      return new Promise(function (ok, no) { var f = new FileReader(); f.onload = function () { ok(f.result.slice(f.result.indexOf(',') + 1)); }; f.onerror = no; f.readAsDataURL(b); });
    });
  }
  function load() {
    return ready || (ready = Promise.all([script(BASE + 'pdfmake.min.js'), font(FONT.normal), font(FONT.bold)]).then(function (a) {
      var v = {}; v[FONT.normal] = a[1]; v[FONT.bold] = a[2];
      window.pdfMake.addVirtualFileSystem(v);
      window.pdfMake.addFonts({ Noto: { normal: FONT.normal, bold: FONT.bold, italics: FONT.normal, bolditalics: FONT.bold } });
      return window.pdfMake;
    }).catch(function (e) { ready = null; throw e; }));
  }

  // 글꼴에 없는 글자는 모양이 같은 글자로
  function glyph(t) { return t.normalize('NFC').replace(/[․⋅]/g, '·').replace(/∼/g, '~'); }
  // 낱말 가운데서 줄이 바뀌지 않게 낱말마다 나눕니다. 사이의 빈 조각이 줄을 바꿀 수 있는 자리입니다
  function words(t, st, out) {
    (glyph(t).match(/\S+\s*|\s+/g) || []).forEach(function (x) {
      var o = Object.assign({ text: x }, st); if (x.length <= 24) o.noWrap = true;
      out.push(o); if (/\s$/.test(x)) out.push({ text: '' });
    });
  }
  function inline(n, st, out) {
    if (n.nodeType === 3) return words(n.nodeValue, st, out);
    if (n.nodeType !== 1) return;
    if (n.tagName === 'BR') return void out.push({ text: '\n' });
    var s = Object.assign({}, st), c = n.classList;
    if (n.tagName === 'U') { s.color = BLUE; s.decoration = 'underline'; s.decorationColor = BLUE; }
    if (n.tagName === 'B') s.bold = true;
    if (n.tagName === 'A' && /^https:\/\//.test(n.getAttribute('href') || '')) { s.link = n.getAttribute('href'); s.decoration = 'underline'; }
    if (c.contains('ru-b')) { s.bold = true; s.fontSize = 8; s.color = c.contains('x') ? RED : c.contains('q') ? AMBER : c.contains('u') ? BLUE : GRAY; }
    [].forEach.call(n.childNodes, function (k) { inline(k, s, out); });
  }
  function isBlock(n) { return n.nodeType === 1 && (/^(DIV|P)$/.test(n.tagName) || n.matches('.ru-jo,.ru-v>b,.ru-todo>b')); }
  // 칸 안의 글을 문단으로
  function blocks(el, st) {
    var out = [], run = [];
    function flush() { if (run.length) out.push({ text: run }); run = []; }
    [].forEach.call(el.childNodes, function (n) {
      if (!isBlock(n)) return inline(n, st, run);
      flush();
      var s = Object.assign({}, st), c = n.classList, L, o;
      if (n.tagName === 'B') s.bold = true;
      if (c.contains('ru-dim')) { s.color = GRAY; s.fontSize = 8; }
      if (c.contains('ru-bs')) { s.color = GREEN; s.fontSize = 8; }
      if (n.matches('.ru-todo>b')) s.color = AMBER;
      L = blocks(n, s); if (!L.length) return;
      o = L.length === 1 ? L[0] : { stack: L };
      o.margin = [c.contains('ho') ? 9 : 0, n.previousElementSibling && c.contains('ru-v') ? (n.closest('.ru-box') ? 4 : 7) : n.closest('.ru-box') ? 0 : c.contains('ru-todo') || c.contains('ru-bs') ? 4 : 0, 0, 1];
      if (c.contains('ru-none1')) o.alignment = 'center';
      out.push(o);
    });
    flush();
    return out;
  }
  var LAY = {
    hLineWidth: function () { return 0.5; }, vLineWidth: function () { return 0.5; }, hLineColor: function () { return LINE; }, vLineColor: function () { return LINE; },
    paddingLeft: function () { return 6; }, paddingRight: function () { return 6; }, paddingTop: function () { return 4; }, paddingBottom: function () { return 4; }
  };
  // 줄 아래 상세 칸의 테두리
  var BOX = Object.assign({}, LAY, { hLineColor: function () { return GREEN; }, vLineColor: function () { return GREEN; }, hLineWidth: function () { return 0.7; }, vLineWidth: function (i) { return i ? 0.7 : 2.5; }, paddingLeft: function () { return 9; } });
  // 묶음(신설·개정·해당 시)마다 표 하나. 쪽이 넘어가면 칸 제목과 묶음 제목이 다시 나옵니다
  function table(t) {
    var head = [].map.call(t.tHead.rows[0].cells, function (c) { return { text: c.textContent, bold: true, color: '#fff', fillColor: '#2f6b43', alignment: 'center' }; });
    return [].map.call(t.tBodies, function (b) {
      var g = b.rows[0].cells[0], title = []; inline(g.firstChild, { bold: true, fontSize: 10 }, title); inline(g.querySelector('b'), { fontSize: 10, color: GREEN }, title); title.push({ text: '   ' }); inline(g.querySelector('span'), { fontSize: 8, color: GRAY }, title);
      var body = [head.map(function (h) { return Object.assign({}, h); }), [{ text: title, colSpan: 3, fillColor: '#eaf3ea' }, {}, {}]];
      [].slice.call(b.rows, 1).forEach(function (r) {
        if (r.className === 'ru-box') return body.push([{ colSpan: 3, margin: [6, 0, 6, 1], table: { widths: ['*'], body: [[{ stack: blocks(r.cells[0], { fontSize: 8.5 }), fillColor: '#f6f8f4' }]] }, layout: BOX }, {}, {}]);
        body.push([].map.call(r.cells, function (c) { return { stack: blocks(c, {}) }; }));
      });
      return { table: { headerRows: body.length > 2 ? 2 : 0, keepWithHeaderRows: 1, dontBreakRows: true, widths: [246, 275, 226], body: body }, layout: LAY, margin: [0, 6, 0, 4] };
    });
  }
  function make(html, title) {
    return load().then(function (pm) {
      var d = new DOMParser().parseFromString(html, 'text/html').body, content = [];
      [].forEach.call(d.children, function (n) {
        if (n.tagName === 'TABLE') { content = content.concat(table(n)); return; }
        var L = []; inline(n, n.tagName === 'H1' ? { bold: true, fontSize: 16 } : { fontSize: 8.5 }, L); content.push({ text: L, margin: [0, 0, 0, 4] });
      });
      return pm.createPdf({
        pageSize: 'A4', pageOrientation: 'landscape', pageMargins: [28, 28, 28, 34], info: { title: title }, language: 'ko-KR', content: content,
        defaultStyle: { font: 'Noto', fontSize: 9, lineHeight: 1.12 },
        footer: function (p, n) { return { text: p + ' / ' + n, alignment: 'center', fontSize: 8, color: GRAY, margin: [0, 8, 0, 0] }; }
      }).getBlob();
    });
  }
  window.NLRC_RULES_PDF = { make: make };
})();
