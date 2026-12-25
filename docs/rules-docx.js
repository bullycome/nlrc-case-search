// 취업규칙 검토결과를 고칠 수 있는 가로 A4 워드(docx) 파일로 만듭니다(rules.js 가 내려받을 때만 부름). 모양은 rules-pdf.js 와 맞춥니다.
// 외부 도구 없이 docx(압축하지 않은 zip 안의 XML)를 직접 적습니다. 한글에서도 열립니다.
(function () {
  'use strict';
  var BLUE = '1450C8', GRAY = '5B665B', GREEN = '1F6B3A', RED = 'C62828', AMBER = '8A5A00', LINE = '9AA39A';
  var COL = [5170, 5780, 4750], ALL = 15700, FONT = '맑은 고딕';              // 너비 단위는 1/20 포인트
  var NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  function x(t) { return String(t).normalize('NFC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  // ---------- 글 ----------
  var links;                                                                  // 문서에 넣은 주소(근거 법령)
  function run(t, s) {
    return '<w:r><w:rPr>' + (s.b ? '<w:b/>' : '') + (s.color ? '<w:color w:val="' + s.color + '"/>' : '') + (s.size ? '<w:sz w:val="' + s.size * 2 + '"/><w:szCs w:val="' + s.size * 2 + '"/>' : '') + (s.u ? '<w:u w:val="single" w:color="' + (s.color || 'auto') + '"/>' : '') + '</w:rPr><w:t xml:space="preserve">' + x(t) + '</w:t></w:r>';
  }
  function set(s, o) { return Object.assign({}, s, o); }
  function inline(n, s) {
    if (n.nodeType === 3) return n.nodeValue ? run(n.nodeValue, s) : '';
    if (n.nodeType !== 1) return '';
    if (n.tagName === 'BR') return '<w:r><w:br/></w:r>';
    var c = n.classList, a = n.tagName === 'A' && /^https:\/\//.test(n.getAttribute('href') || '');
    if (n.tagName === 'U') s = set(s, { color: BLUE, u: true });
    if (n.tagName === 'B') s = set(s, { b: true });
    if (a) s = set(s, { u: true });
    if (c.contains('ru-b')) s = set(s, { b: true, size: 8, color: c.contains('x') ? RED : c.contains('q') ? AMBER : c.contains('u') ? BLUE : GRAY });
    var h = [].map.call(n.childNodes, function (k) { return inline(k, s); }).join('');
    if (!a) return h;
    var u = n.getAttribute('href'), i = links.indexOf(u); if (i < 0) i = links.push(u) - 1;
    return '<w:hyperlink r:id="rIdL' + i + '">' + h + '</w:hyperlink>';
  }
  function para(h, p) {
    return '<w:p><w:pPr>' + (p.keep ? '<w:keepNext/>' : '') + '<w:spacing w:before="' + (p.before || 0) + '" w:after="' + (p.after === undefined ? 20 : p.after) + '" w:line="' + (p.line || 264) + '" w:lineRule="auto"/>' + (p.ind ? '<w:ind w:left="' + p.ind + '"/>' : '') + (p.center ? '<w:jc w:val="center"/>' : '') + '</w:pPr>' + h + '</w:p>';
  }
  function isBlock(n) { return n.nodeType === 1 && (/^(DIV|P)$/.test(n.tagName) || n.matches('.ru-jo,.ru-v>b,.ru-todo>b')); }
  // 칸 안의 글을 문단으로. p: 칸 전체에 줄 문단 모양
  function blocks(el, s, p) {
    var out = [], h = '', top = p.before || 0;
    function flush() { if (h) { out.push(para(h, set(p, { before: top }))); top = 0; } h = ''; }
    [].forEach.call(el.childNodes, function (n) {
      if (!isBlock(n)) { h += inline(n, s); return; }
      flush();
      var t = s, c = n.classList;
      if (n.tagName === 'B') t = set(t, { b: true });
      if (c.contains('ru-dim')) t = set(t, { color: GRAY, size: 8 });
      if (c.contains('ru-bs')) t = set(t, { color: GREEN, size: 8 });
      if (n.matches('.ru-todo>b')) t = set(t, { color: AMBER });
      var L = blocks(n, t, set(p, { ind: (p.ind || 0) + (c.contains('ho') ? 180 : 0), center: c.contains('ru-none1'), before: top + (n.previousElementSibling && (c.contains('ru-v') || c.contains('ru-todo')) ? 110 : c.contains('ru-bs') && !n.closest('.ru-box') ? 70 : 0) }));
      if (L.length) { out = out.concat(L); top = 0; }
    });
    flush();
    return out;
  }

  // ---------- 표 ----------
  function edge(k, c, z) { return '<w:' + k + ' w:val="single" w:sz="' + z + '" w:space="0" w:color="' + c + '"/>'; }
  function cell(w, h, o) {
    o = o || {};
    return '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (o.span ? '<w:gridSpan w:val="' + o.span + '"/>' : '') + (o.edge || '') + (o.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>' : '') + (o.mar || '') + '</w:tcPr>' + (h || para('', {})) + '</w:tc>';
  }
  function row(h, head) { return '<w:tr><w:trPr><w:cantSplit/>' + (head ? '<w:tblHeader/>' : '') + '</w:trPr>' + h + '</w:tr>'; }
  // 묶음(신설·개정·해당 시)마다 표 하나. 쪽이 넘어가면 칸 제목과 묶음 제목이 다시 나옵니다
  function table(t) {
    var head = row([].map.call(t.tHead.rows[0].cells, function (c, i) { return cell(COL[i], para(run(c.textContent, { b: true, color: 'FFFFFF' }), { center: true, keep: true }), { fill: '2F6B43' }); }).join(''), true);
    return [].map.call(t.tBodies, function (b) {
      var g = b.rows[0].cells[0], R = [].slice.call(b.rows, 1);
      var title = run(g.firstChild.nodeValue, { b: true, size: 10 }) + run(g.querySelector('b').textContent + '   ', { b: true, size: 10, color: GREEN }) + run(g.querySelector('span').textContent, { size: 8, color: GRAY });
      return '<w:tbl><w:tblPr><w:tblW w:w="' + ALL + '" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (k) { return edge(k, LINE, 4); }).join('') + '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + COL.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' +
        head + row(cell(ALL, para(title, { keep: R.length > 0 }), { span: 3, fill: 'EAF3EA' }), R.length > 0) + R.map(function (r) {
          // 상세 칸은 바로 위 조문과 같은 쪽에 놓이도록 위 줄에 '다음 문단과 함께'를 줍니다
          if (r.className === 'ru-box') return row(cell(ALL, blocks(r.cells[0], { size: 8.5 }, { ind: 60 }).join(''), { span: 3, fill: 'F6F8F4', edge: '<w:tcBorders>' + edge('left', GREEN, 24) + '</w:tcBorders>' }));
          return row([].map.call(r.cells, function (c, i) { return cell(COL[i], blocks(c, {}, { keep: true }).join('')); }).join(''));
        }).join('') + '</w:tbl>' + para('', { line: 160, after: 0 });
    }).join('');
  }

  // ---------- 파일 ----------
  var CRC = null;
  function crc(u) {
    var c, n, k; if (!CRC) { CRC = []; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    for (c = 0xffffffff, n = 0; n < u.length; n++) c = CRC[(c ^ u[n]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zip(files) {
    var enc = new TextEncoder(), parts = [], dir = [], at = 0, size = 0;
    function nums(L) { var a = []; L.forEach(function (p) { for (var i = 0; i < p[1]; i++) a.push((p[0] / Math.pow(256, i)) & 255); }); return new Uint8Array(a); }
    Object.keys(files).forEach(function (k) {
      var n = enc.encode(k), d = enc.encode(files[k]), meta = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [crc(d), 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
      var h = nums([[0x04034b50, 4]].concat(meta)), e = nums([[0x02014b50, 4], [20, 2]].concat(meta, [[0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]));
      parts.push(h, n, d); dir.push(e, n); at += h.length + n.length + d.length; size += e.length + n.length;
    });
    var c = Object.keys(files).length;
    return new Blob(parts.concat(dir, [nums([[0x06054b50, 4], [0, 2], [0, 2], [c, 2], [c, 2], [size, 4], [at, 4], [0, 2]])]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }
  function field(k) { return '<w:fldSimple w:instr=" ' + k + ' "><w:r><w:rPr><w:color w:val="' + GRAY + '"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>'; }
  function make(html, title) {
    return new Promise(function (ok) {
      links = [];
      var d = new DOMParser().parseFromString(html, 'text/html').body, body = [].map.call(d.children, function (n) {
        return n.tagName === 'TABLE' ? table(n) : para(inline(n, n.tagName === 'H1' ? { b: true, size: 16 } : { size: 8.5 }), { after: 80 });
      }).join('');
      var T = 'http://schemas.openxmlformats.org/', REL = T + 'officeDocument/2006/relationships/', W = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
      ok(zip({
        '[Content_Types].xml': HEAD + '<Types xmlns="' + T + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="' + W + 'document.main+xml"/><Override PartName="/word/styles.xml" ContentType="' + W + 'styles+xml"/><Override PartName="/word/footer1.xml" ContentType="' + W + 'footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
        '_rels/.rels': HEAD + '<Relationships xmlns="' + T + 'package/2006/relationships"><Relationship Id="rId1" Type="' + REL + 'officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="' + T + 'package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
        'docProps/core.xml': HEAD + '<cp:coreProperties xmlns:cp="' + T + 'package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + x(title) + '</dc:title></cp:coreProperties>',
        'word/document.xml': HEAD + '<w:document ' + NS + '><w:body>' + body + '<w:sectPr><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="560" w:right="560" w:bottom="680" w:left="560" w:header="300" w:footer="300" w:gutter="0"/></w:sectPr></w:body></w:document>',
        'word/_rels/document.xml.rels': HEAD + '<Relationships xmlns="' + T + 'package/2006/relationships"><Relationship Id="rId1" Type="' + REL + 'styles" Target="styles.xml"/><Relationship Id="rId2" Type="' + REL + 'footer" Target="footer1.xml"/>' + links.map(function (u, i) { return '<Relationship Id="rIdL' + i + '" Type="' + REL + 'hyperlink" Target="' + x(encodeURI(decodeURI(u))) + '" TargetMode="External"/>'; }).join('') + '</Relationships>',
        'word/styles.xml': HEAD + '<w:styles ' + NS + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + FONT + '" w:hAnsi="' + FONT + '" w:eastAsia="' + FONT + '" w:cs="' + FONT + '"/><w:sz w:val="18"/><w:szCs w:val="18"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:wordWrap w:val="1"/><w:autoSpaceDE w:val="0"/><w:autoSpaceDN w:val="0"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>',
        'word/footer1.xml': HEAD + '<w:ftr ' + NS + '>' + para(field('PAGE') + run(' / ', { color: GRAY, size: 8 }) + field('NUMPAGES'), { center: true }) + '</w:ftr>'
      }));
    });
  }
  window.NLRC_RULES_DOCX = { make: make };
})();
