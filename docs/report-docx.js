// 「괴롭힘 조사보고서 작성」: 보고서 자료(JSON)를 워드 파일(.docx)로 만듭니다. 외부 라이브러리 없이 브라우저에서 동작합니다.
// 형식은 report/guide.md 의 「6. 서식」과 목차 구성을 따릅니다. 판단·판례·결론 부분은 제목만 두고 비워 둡니다.
// Node 에서도 쓸 수 있도록 module.exports 로도 내보냅니다(시험용).
(function (root) {
  'use strict';
  // '으로/로' 고르기: 받침이 없거나 ㄹ 받침이면 '로'
  function ro(w) { w = String(w || ''); var c = w.charCodeAt(w.length - 1) - 0xAC00; if (c < 0 || c >= 11172) return w + '(으)로'; var j = c % 28; return w + (j === 0 || j === 8 ? '로' : '으로'); }

  var BODY_FONT = '휴먼명조', TABLE_FONT = '맑은 고딕';
  var CIRCLED = (function () {
    var a = [];
    for (var i = 0x2460; i <= 0x2473; i++) a.push(String.fromCharCode(i)); // ①~⑳
    for (var j = 0x3251; j <= 0x325F; j++) a.push(String.fromCharCode(j)); // ㉑~㉟
    for (var k = 0x32B1; k <= 0x32BF; k++) a.push(String.fromCharCode(k)); // ㊱~㊿
    return a;
  })();
  function circ(n) { return CIRCLED[n - 1] || '(' + n + ')'; }
  var ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'];

  function x(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---------- 글자·문단·표 ----------
  function rPr(o) {
    o = o || {};
    var f = o.font || (o.table ? TABLE_FONT : null);
    return '<w:rPr>' + (f ? '<w:rFonts w:ascii="' + f + '" w:hAnsi="' + f + '" w:eastAsia="' + f + '" w:cs="' + f + '"/>' : '') +
      (o.b ? '<w:b/><w:bCs/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') +
      (o.sz ? '<w:sz w:val="' + o.sz + '"/><w:szCs w:val="' + o.sz + '"/>' : (o.table ? '<w:sz w:val="20"/><w:szCs w:val="20"/>' : '')) + '</w:rPr>';
  }
  function run(text, o) {
    var parts = String(text == null ? '' : text).split('\n');
    return parts.map(function (t, i) {
      return '<w:r>' + rPr(o) + (i ? '<w:br/>' : '') + (t.split('\t').map(function (u, k) { return (k ? '<w:tab/>' : '') + (u ? '<w:t xml:space="preserve">' + x(u) + '</w:t>' : ''); }).join('')) + '</w:r>';
    }).join('');
  }
  function pPr(o) {
    o = o || {};
    var s = '';
    if (o.style) s += '<w:pStyle w:val="' + o.style + '"/>';
    if (o.keepNext) s += '<w:keepNext/>';
    if (o.pageBreakBefore) s += '<w:pageBreakBefore/>';
    if (o.tabs) s += '<w:tabs>' + o.tabs + '</w:tabs>';
    var sp = o.spacing || (o.table ? { before: 20, after: 20, line: 276 } : null);
    if (sp) s += '<w:spacing w:before="' + (sp.before || 0) + '" w:after="' + (sp.after || 0) + '"' + (sp.line ? ' w:line="' + sp.line + '" w:lineRule="auto"' : '') + '/>';
    if (o.ind) s += '<w:ind w:left="' + (o.ind.left || 0) + '"' + (o.ind.hanging ? ' w:hanging="' + o.ind.hanging + '"' : '') + (o.ind.firstLine ? ' w:firstLine="' + o.ind.firstLine + '"' : '') + '/>';
    if (o.align) s += '<w:jc w:val="' + o.align + '"/>';
    return s ? '<w:pPr>' + s + '</w:pPr>' : '';
  }
  function para(content, o) {
    o = o || {};
    var inner = typeof content === 'string' ? run(content, o) : (content || []).join('');
    return '<w:p>' + pPr(o) + (o.bm ? '<w:bookmarkStart w:id="' + o.bm.id + '" w:name="' + o.bm.name + '"/>' : '') + inner + (o.bm ? '<w:bookmarkEnd w:id="' + o.bm.id + '"/>' : '') + '</w:p>';
  }
  function empty(n) { var s = ''; for (var i = 0; i < (n || 1); i++) s += '<w:p/>'; return s; }

  var BORDER = '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:left w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/><w:right w:val="single" w:sz="4" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:color="000000"/></w:tblBorders>';
  var FULL = 8504; // A4 - 좌우 30mm 여백(twip)
  // rows: [{cells:[{w, html | paras, shade, align}], header}]
  function table(rows, o) {
    o = o || {};
    var widths = rows[0].cells.map(function (c) { return c.w || Math.floor(FULL / rows[0].cells.length); });
    return '<w:tbl><w:tblPr><w:tblW w:w="' + FULL + '" w:type="dxa"/>' + (o.center ? '<w:jc w:val="center"/>' : '') + BORDER +
      '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
      '<w:tblGrid>' + widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' +
      rows.map(function (r) {
        return '<w:tr>' + (r.header ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '') + r.cells.map(function (c, i) {
          var body = c.html || para(c.text || '', { table: true, align: c.align, b: c.b });
          return '<w:tc><w:tcPr><w:tcW w:w="' + (c.w || widths[i]) + '" w:type="dxa"/>' + (c.span ? '<w:gridSpan w:val="' + c.span + '"/>' : '') +
            (c.shade ? '<w:shd w:val="clear" w:color="auto" w:fill="' + c.shade + '"/>' : '') + '<w:vAlign w:val="' + (c.valign || 'top') + '"/></w:tcPr>' + body + '</w:tc>';
        }).join('') + '</w:tr>';
      }).join('') + '</w:tbl>' + para('', { spacing: { before: 0, after: 0, line: 200 } });
  }
  function tp(text, o) { o = o || {}; o.table = true; return para(text, o); }
  // 제목 줄 + 내용 한 칸 표(진술 요약, 사실관계 조사 의견 등)
  function boxTable(title, html) {
    return table([
      { header: true, cells: [{ shade: 'D9E2F3', html: tp(title, { b: true, align: 'center' }) }] },
      { cells: [{ html: html || tp('') }] }
    ]);
  }

  // ---------- 제목(목차 연결용 책갈피 포함) ----------
  function Heads() { this.list = []; this.n = 0; }
  Heads.prototype.add = function (level, text, o) {
    this.n++;
    var bm = { id: this.n, name: '_Toc' + String(100000 + this.n) };
    this.list.push({ level: level, text: text, bm: bm.name });
    o = o || {};
    return para(text, { style: 'Heading' + level, bm: bm, pageBreakBefore: o.pageBreakBefore });
  };

  function fld(instr, cached, o) {
    return '<w:r>' + rPr(o) + '<w:fldChar w:fldCharType="begin"/></w:r><w:r>' + rPr(o) + '<w:instrText xml:space="preserve"> ' + x(instr) + ' </w:instrText></w:r>' +
      '<w:r>' + rPr(o) + '<w:fldChar w:fldCharType="separate"/></w:r>' + run(cached || '', o) + '<w:r>' + rPr(o) + '<w:fldChar w:fldCharType="end"/></w:r>';
  }
  function tocBlock(heads) {
    var out = '<w:p><w:pPr><w:pStyle w:val="TOC1"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="' + FULL + '"/></w:tabs></w:pPr>' +
      '<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r></w:p>';
    heads.list.forEach(function (h) {
      out += '<w:p><w:pPr><w:pStyle w:val="TOC' + h.level + '"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="' + FULL + '"/></w:tabs></w:pPr>' +
        '<w:hyperlink w:anchor="' + h.bm + '" w:history="1">' + run(h.text) + '<w:r><w:tab/></w:r>' + fld('PAGEREF ' + h.bm + ' \\h', '') + '</w:hyperlink></w:p>';
    });
    out += '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
    return out;
  }

  // ---------- 본문 조립 ----------
  function nz(s, ph) { s = (s == null ? '' : String(s)).trim(); return s || ph || '[확인 필요]'; }
  function paras(list, o) {
    list = (list || []).filter(function (s) { return String(s || '').trim(); });
    if (!list.length) return tp(o && o.none || '');
    return list.map(function (s) { return tp(s, { spacing: { before: 20, after: 60, line: 276 } }); }).join('');
  }

  function build(R, FIX) {
    R = R || {}; FIX = FIX || {};
    var M = R.meta || {}, C = R.complainant || {}, P = R.respondent || {}, I = R.investigation || {};
    var items = R.items || [], evid = R.evidence || [];
    var evMap = {}; evid.forEach(function (e) { evMap[e.no] = e.title; });
    var H = new Heads();
    var body = '';
    var bodyP = function (t, o) { o = o || {}; return para(t, { spacing: { before: 60, after: 120, line: 384 }, ind: o.ind || { left: 0, firstLine: 0 }, align: o.align || 'both', b: o.b, sz: o.sz }); };
    var h3 = function (t) { return para(t, { style: 'Heading3', keepNext: true }); };

    // 머리말
    body += para('조사 보고서', { align: 'center', b: true, sz: 36, spacing: { before: 0, after: 360 } });
    body += bodyP('사건명 : ' + nz(M.caseName));
    body += bodyP('(신고인 : ' + nz(C.name) + ' / 피신고인 : ' + nz(P.name) + ')');
    body += bodyP('조사자 : ' + nz(M.investigators));
    body += bodyP('표제의 사건에 대하여 ' + nz(M.org) + '은 다음과 같이 조사보고서를 제출합니다.');
    body += para('- 다  음 -', { align: 'center', spacing: { before: 240, after: 240 } });

    // Ⅰ
    body += H.add(1, 'Ⅰ. 본 사안의 개요');
    body += H.add(2, '1. 신고인, 피신고인의 인적사항 및 당사자 관계');
    body += h3('(1) 신고인 (' + nz(C.name) + ')');
    body += bodyP(nz(C.profile));
    body += h3('(2) 피신고인 (' + nz(P.name) + ')');
    body += bodyP(nz(P.profile));
    body += H.add(2, '2. 사건의 경위');
    body += h3('(1) 사건의 접수 경위');
    body += bodyP(nz(R.intake));
    body += h3('(2) 사실관계 조사 경위');
    body += bodyP('- 조사 대상 : 신고인이 주장하는 하기 행위');
    body += table([{ cells: [{ html: items.length ? items.map(function (it) { return tp(circ(it.no) + ' ' + it.title, { ind: { left: 300, hanging: 300 } }); }).join('') : tp('[확인 필요: 신고 행위]') }] }]);
    body += bodyP('- 조사 기간 : ' + nz(I.period));
    body += bodyP('- 조사자 : ' + nz(I.investigator));
    body += bodyP('- 조사대상자 : ' + nz(I.subjects));
    body += bodyP('※ 조사 경과 정리', { b: true });
    var W4 = [1900, 2500, 2052, 2052];
    body += table([{ header: true, cells: ['일시', '조사대상자', '방식', '비고'].map(function (t, i) { return { w: W4[i], shade: 'D9E2F3', html: tp(t, { b: true, align: 'center' }) }; }) }]
      .concat((I.log && I.log.length ? I.log : [{}]).map(function (r) {
        return { cells: [r.date, r.person, r.method, r.note].map(function (t, i) { return { w: W4[i], html: tp(t || '', { align: 'center' }) }; }) };
      })));

    // Ⅱ
    body += H.add(1, 'Ⅱ. 주요 신고 내용 및 법률적 판단 기준', { pageBreakBefore: true });
    body += H.add(2, '1. 직장 내 괴롭힘 관련 법률 및 판단기준');
    body += bodyP('신고인이 문제로 제기한 각 항목 중 근로기준법상 직장 내 괴롭힘으로 검토 요청한 사항들이 존재하는 바, 본 보고서에서는 아래 근로기준법 조항의 내용과 취지, 고용노동부의 매뉴얼 등의 내용을 토대로 ' + (M.channel ? ro(M.channel) + ' ' : '') + '제기된 내용이 근로기준법상 직장 내 괴롭힘에 해당하는지 여부에 대하여 판단하였음');
    body += h3('(1) 근로기준법');
    var lawHtml = (FIX.law || []).map(function (a) {
      return a.lines.map(function (l, i) { return tp(l, { b: i === 0 && a.boldFirst, spacing: { before: 20, after: 40, line: 276 } }); }).join('');
    }).join('') || tp('[근로기준법 조문을 불러오지 못했습니다]');
    if (FIX.lawSource) lawHtml += tp(FIX.lawSource, { color: '666666', sz: 16, spacing: { before: 80, after: 0 } });
    body += table([{ cells: [{ html: lawHtml }] }]);
    body += h3('(2) 고용노동부 직장 내 괴롭힘 판단 및 예방‧대응 매뉴얼');
    body += table([{ cells: [{ html: (FIX.manual || []).map(function (l, i) {
      var t = l.trim(), ind = /^□/.test(t) ? 0 : /^ㅇ/.test(t) ? 200 : /^[-*]/.test(t) ? 400 : 0;
      return tp(t, { b: i === 0 || /^□/.test(t), ind: ind ? { left: ind } : null, spacing: { before: 20, after: 40, line: 276 } });
    }).join('') || tp('') }] }]);
    body += H.add(2, '2. 본 사안 관련 사례');
    body += empty(4);
    body += H.add(2, '3. 세부 내용(조사 대상)');
    body += bodyP('신고인이 ' + (M.channel ? ro(M.channel) + ' ' : '') + '제출한 신고서의 내용 및 문답, 관련 제출 자료 등을 통해 확인된 내용을 살펴보면, 본 사안에서 조사 대상이 되는 행위는 하기와 같이 정리할 수 있음');
    var cats = (R.categories || []).filter(function (c) { return c.items && c.items.length; });
    if (!cats.length) cats = [{ name: '', items: items.map(function (it) { return it.no; }) }];
    var byNo = {}; items.forEach(function (it) { byNo[it.no] = it; });
    body += table([{ cells: [{ html: cats.map(function (c) {
      return (c.name ? tp('[' + c.name + ']', { b: true, spacing: { before: 80, after: 40 } }) : '') +
        c.items.filter(function (n) { return byNo[n]; }).map(function (n) { return tp(circ(n) + ' ' + byNo[n].title, { ind: { left: 300, hanging: 300 } }); }).join('');
    }).join('') }] }]);
    body += bodyP('아래에서는 신고인이 주장한 각 항목별로 신고인과 피신고인들의 주장 요지, 참고인의 진술 내용, 제출된 자료 등을 종합하여 직장 내 괴롭힘 여부를 검토하도록 함');
    evid.forEach(function (e) { body += para('[입증자료 ' + e.no + ' ' + e.title + ']', { spacing: { before: 0, after: 20, line: 276 }, sz: 20 }); });

    // Ⅲ
    body += H.add(1, 'Ⅲ. 신고내용에 대한 조사 결과 및 검토 의견', { pageBreakBefore: true });
    items.forEach(function (it, idx) {
      body += H.add(2, it.no + '. ' + it.title, { pageBreakBefore: idx > 0 });
      body += h3('(1) 사실관계 조사내용 및 의견');
      var wit = (it.witnesses || []).filter(function (w) { return w && (w.paras || []).some(function (s) { return String(s).trim(); }); });
      body += table([
        { cells: [{ shade: 'D9E2F3', html: tp('신고인 진술 요약', { b: true, align: 'center' }) }] },
        { cells: [{ html: paras(it.complainant, { none: '해당 행위에 관한 신고인 진술 없음' }) }] },
        { cells: [{ shade: 'D9E2F3', html: tp('피신고인 진술 요약', { b: true, align: 'center' }) }] },
        { cells: [{ html: paras(it.respondent, { none: '해당 행위에 관한 피신고인 진술 없음' }) }] },
        { cells: [{ shade: 'D9E2F3', html: tp('참고인 진술 요약', { b: true, align: 'center' }) }] },
        { cells: [{ html: wit.length ? wit.map(function (w) { return tp('[' + w.label + ']', { b: true, spacing: { before: 60, after: 20 } }) + paras(w.paras); }).join('') : tp('해당 행위에 관한 참고인 진술 없음') }] }
      ]);
      body += boxTable('사실관계 조사 의견', paras(it.factOpinion));
      body += boxTable('입증 자료', (it.evidence || []).length ? it.evidence.map(function (n) { return tp('<입증자료 ' + n + ' : ' + (evMap[n] || '[확인 필요]') + '>'); }).join('') : tp(''));
      body += h3('(2) 직장 내 괴롭힘 여부에 대한 판단');
      body += empty(4);
    });
    if (!items.length) body += bodyP('[확인 필요: 신고 행위]');

    // Ⅳ
    body += H.add(1, 'Ⅳ. 종합 의견 및 후속조치(안)', { pageBreakBefore: true });
    body += H.add(2, '1. 종합의견');
    body += empty(4);
    body += H.add(2, '2. 후속조치(안)');
    body += empty(4);
    body += para('-끝-', { align: 'right', spacing: { before: 240, after: 0 } });

    // 별첨
    body += H.add(1, '[별첨] 증거 목록', { pageBreakBefore: true });
    evid.forEach(function (e) { body += para('[입증자료 ' + e.no + ' : ' + e.title + ']', { spacing: { before: 0, after: 40, line: 300 } }); });
    body += H.add(1, '[별첨] 신고 행위별 조사대상자 주요 진술 내용', { pageBreakBefore: true });
    items.forEach(function (it) {
      var q = it.qa || {};
      body += para(it.no + '. ' + it.title, { style: 'Heading3', keepNext: true });
      var rows = [];
      var qaHtml = function (list) {
        return (list || []).map(function (p) {
          return tp('문 : ' + (p.q || ''), { b: true, spacing: { before: 60, after: 20, line: 276 } }) + tp('답 : ' + (p.a || ''), { spacing: { before: 0, after: 60, line: 276 } });
        }).join('') || tp('해당 문답 없음');
      };
      rows.push({ cells: [{ shade: 'D9E2F3', html: tp('신고인 주요 진술', { b: true, align: 'center' }) }] }, { cells: [{ html: qaHtml(q.complainant) }] });
      rows.push({ cells: [{ shade: 'D9E2F3', html: tp('피신고인 주요 진술', { b: true, align: 'center' }) }] }, { cells: [{ html: qaHtml(q.respondent) }] });
      var qw = (q.witnesses || []).filter(function (w) { return w && w.qa && w.qa.length; });
      rows.push({ cells: [{ shade: 'D9E2F3', html: tp('참고인 주요 진술', { b: true, align: 'center' }) }] },
        { cells: [{ html: qw.length ? qw.map(function (w) { return tp('[' + w.label + ']', { b: true, spacing: { before: 60, after: 20 } }) + qaHtml(w.qa); }).join('') : tp('해당 문답 없음') }] });
      body += table(rows);
    });

    // 표지 + 목차 + 본문
    var cover = empty(9) +
      table([{ cells: [{ html: para((M.caseName ? M.caseName + '에 대한' : '[사건명]에 대한'), { align: 'center', b: true, sz: 40, font: BODY_FONT, spacing: { before: 120, after: 60 } }) +
        para('조사 보고서', { align: 'center', b: true, sz: 40, font: BODY_FONT, spacing: { before: 60, after: 120 } }) }] }], { center: true }) +
      empty(16) + para(nz(M.reportDate), { align: 'center', b: true, sz: 28 });
    var toc = para('목  차', { align: 'center', b: true, sz: 36, pageBreakBefore: true, spacing: { before: 0, after: 360 } }) + tocBlock(H) +
      para('', { pageBreakBefore: true, spacing: { before: 0, after: 0 } });

    var sect = '<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter1"/><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1984" w:right="1701" w:bottom="1701" w:left="1701" w:header="850" w:footer="850" w:gutter="0"/></w:sectPr>';
    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' +
      cover + toc + body + sect + '</w:body></w:document>';
    return { documentXml: doc, heads: H.list };
  }

  // ---------- 고정 부속 파일 ----------
  function stylesXml() {
    var hd = function (id, name, lvl, sz, before, after) {
      return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
        '<w:pPr><w:keepNext/><w:spacing w:before="' + before + '" w:after="' + after + '" w:line="312" w:lineRule="auto"/>' + (lvl != null ? '<w:outlineLvl w:val="' + lvl + '"/>' : '') + '</w:pPr>' +
        '<w:rPr><w:b/><w:bCs/><w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr></w:style>';
    };
    var toc = function (n, ind) {
      return '<w:style w:type="paragraph" w:styleId="TOC' + n + '"><w:name w:val="toc ' + n + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
        '<w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="' + FULL + '"/></w:tabs><w:spacing w:before="' + (n === 1 ? 120 : 20) + '" w:after="20" w:line="300" w:lineRule="auto"/><w:ind w:left="' + ind + '"/></w:pPr>' +
        (n === 1 ? '<w:rPr><w:b/><w:bCs/></w:rPr>' : '<w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>') + '</w:style>';
    };
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + BODY_FONT + '" w:hAnsi="' + BODY_FONT + '" w:eastAsia="' + BODY_FONT + '" w:cs="' + BODY_FONT + '"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="312" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      hd('Heading1', 'heading 1', 0, 30, 240, 200) + hd('Heading2', 'heading 2', 1, 26, 240, 120) + hd('Heading3', 'heading 3', null, 24, 160, 80) +
      toc(1, 0) + toc(2, 300) +
      '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
      '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/></w:style>' +
      '</w:styles>';
  }
  var FOOTER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">- </w:t></w:r>' +
    '<w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>' +
    '<w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve"> -</w:t></w:r></w:p></w:ftr>';
  var SETTINGS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/><w:defaultTabStop w:val="800"/><w:characterSpacingControl w:val="compressPunctuation"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';
  var CT = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
    '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
  var RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
  var DOCRELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
    '<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>';
  function core(title) {
    var now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + x(title) + '</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created></cp:coreProperties>';
  }

  // ---------- ZIP 쓰기(무압축) ----------
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    });
    var csize = central.reduce(function (s, a) { return s + a.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    var all = parts.concat(central, [new Uint8Array(e.buffer)]);
    var out = new Uint8Array(all.reduce(function (s, a) { return s + a.length; }, 0)), p = 0;
    all.forEach(function (a) { out.set(a, p); p += a.length; });
    return out;
  }

  function makeDocx(R, FIX) {
    var b = build(R, FIX);
    return zip([
      { name: '[Content_Types].xml', data: CT },
      { name: '_rels/.rels', data: RELS },
      { name: 'word/document.xml', data: b.documentXml },
      { name: 'word/_rels/document.xml.rels', data: DOCRELS },
      { name: 'word/styles.xml', data: stylesXml() },
      { name: 'word/settings.xml', data: SETTINGS },
      { name: 'word/footer1.xml', data: FOOTER },
      { name: 'docProps/core.xml', data: core(((R && R.meta && R.meta.caseName) || '직장 내 괴롭힘') + ' 조사 보고서') }
    ]);
  }

  // 근로기준법 현행 조문(laws/001872L.json)에서 보고서에 싣는 부분만 골라 냅니다.
  // 제76조의2·제76조의3 전부, 제109조제1항, 제116조제1항(제1호)·제2항(제2호). 개정 이력 표시(<개정 …>, [본조신설 …])는 뺍니다.
  function lawFromJson(d) {
    var by = {}; (d.articles || []).forEach(function (a) { by[a.no] = a; });
    var clean = function (s) { return s.replace(/\s*<(개정|신설|전문개정)[^>]*>/g, '').replace(/^\[(본조신설|전문개정|시행일)[^\]]*\].*$/gm, '').replace(/\n{2,}/g, '\n').trim(); };
    var lines = function (a) { return clean(a.text).split('\n').filter(Boolean); };
    var head = function (a) { return a.no + '(' + a.title + ')'; };
    var out = [];
    ['제76조의2', '제76조의3'].forEach(function (no) {
      var a = by[no]; if (!a) return;
      var L = lines(a);
      if (L.length && !/^[①-⑳]/.test(L[0])) out.push({ lines: [head(a) + ' ' + L[0]].concat(L.slice(1)) });
      else out.push({ lines: [head(a)].concat(L) });
    });
    var a109 = by['제109조'];
    if (a109) { var p1 = lines(a109).filter(function (l) { return /^①/.test(l); })[0]; if (p1) out.push({ lines: [head(a109) + ' ' + p1] }); }
    var a116 = by['제116조'];
    if (a116) {
      var L = lines(a116), keep = [], para = '';
      L.forEach(function (l) {
        var m = /^([①-⑳])/.exec(l); if (m) { para = m[1]; if (para === '①' || para === '②') keep.push(l); return; }
        if (para === '①' && /^1\./.test(l)) keep.push(l);
        if (para === '②' && /^2\./.test(l)) keep.push(l);
      });
      if (keep.length) out.push({ lines: [head(a116) + ' ' + keep[0]].concat(keep.slice(1)) });
    }
    return out;
  }

  // 같은 내용을 붙여 넣기용 글(한글·워드에 붙여 넣기). 판단·판례·결론 부분은 제목만 둡니다.
  function plainText(R, FIX) {
    R = R || {}; FIX = FIX || {};
    var M = R.meta || {}, C = R.complainant || {}, P = R.respondent || {}, I = R.investigation || {}, items = R.items || [], ev = R.evidence || [];
    var evMap = {}; ev.forEach(function (e) { evMap[e.no] = e.title; });
    var o = [], add = function (s) { o.push(s == null ? '' : s); }, blank = function () { o.push(''); };
    add((M.caseName || '[사건명]') + '에 대한'); add('조사 보고서'); blank(); add(M.reportDate || ''); blank();
    add('조사 보고서'); add('사건명 : ' + (M.caseName || '')); add('(신고인 : ' + (C.name || '') + ' / 피신고인 : ' + (P.name || '') + ')');
    add('조사자 : ' + (M.investigators || '')); add('표제의 사건에 대하여 ' + (M.org || '[조사기관]') + '은 다음과 같이 조사보고서를 제출합니다.'); add('- 다  음 -'); blank();
    add('Ⅰ. 본 사안의 개요'); add('1. 신고인, 피신고인의 인적사항 및 당사자 관계');
    add('(1) 신고인 (' + (C.name || '') + ')'); add(C.profile); add('(2) 피신고인 (' + (P.name || '') + ')'); add(P.profile);
    add('2. 사건의 경위'); add('(1) 사건의 접수 경위'); add(R.intake); add('(2) 사실관계 조사 경위'); add('- 조사 대상 : 신고인이 주장하는 하기 행위');
    items.forEach(function (it) { add(circ(it.no) + ' ' + it.title); });
    add('- 조사 기간 : ' + (I.period || '')); add('- 조사자 : ' + (I.investigator || '')); add('- 조사대상자 : ' + (I.subjects || ''));
    add('※ 조사 경과 정리'); add('일시\t조사대상자\t방식\t비고'); (I.log || []).forEach(function (r) { add([r.date, r.person, r.method, r.note].join('\t')); }); blank();
    add('Ⅱ. 주요 신고 내용 및 법률적 판단 기준'); add('1. 직장 내 괴롭힘 관련 법률 및 판단기준');
    add('신고인이 문제로 제기한 각 항목 중 근로기준법상 직장 내 괴롭힘으로 검토 요청한 사항들이 존재하는 바, 본 보고서에서는 아래 근로기준법 조항의 내용과 취지, 고용노동부의 매뉴얼 등의 내용을 토대로 ' + (M.channel ? ro(M.channel) + ' ' : '') + '제기된 내용이 근로기준법상 직장 내 괴롭힘에 해당하는지 여부에 대하여 판단하였음');
    add('(1) 근로기준법'); (FIX.law || []).forEach(function (a) { a.lines.forEach(add); }); if (FIX.lawSource) add(FIX.lawSource);
    add('(2) 고용노동부 직장 내 괴롭힘 판단 및 예방‧대응 매뉴얼'); (FIX.manual || []).forEach(add);
    add('2. 본 사안 관련 사례'); blank(); blank();
    add('3. 세부 내용(조사 대상)');
    add('신고인이 ' + (M.channel ? ro(M.channel) + ' ' : '') + '제출한 신고서의 내용 및 문답, 관련 제출 자료 등을 통해 확인된 내용을 살펴보면, 본 사안에서 조사 대상이 되는 행위는 하기와 같이 정리할 수 있음');
    var cats = (R.categories || []).filter(function (c) { return c.items && c.items.length; }), byNo = {};
    items.forEach(function (it) { byNo[it.no] = it; });
    if (cats.length) cats.forEach(function (c) { add('[' + c.name + ']'); c.items.forEach(function (n) { if (byNo[n]) add(circ(n) + ' ' + byNo[n].title); }); });
    else items.forEach(function (it) { add(circ(it.no) + ' ' + it.title); });
    add('아래에서는 신고인이 주장한 각 항목별로 신고인과 피신고인들의 주장 요지, 참고인의 진술 내용, 제출된 자료 등을 종합하여 직장 내 괴롭힘 여부를 검토하도록 함');
    ev.forEach(function (e) { add('[입증자료 ' + e.no + ' ' + e.title + ']'); }); blank();
    add('Ⅲ. 신고내용에 대한 조사 결과 및 검토 의견');
    items.forEach(function (it) {
      add(it.no + '. ' + it.title); add('(1) 사실관계 조사내용 및 의견');
      add('[신고인 진술 요약]'); (it.complainant || []).forEach(add);
      add('[피신고인 진술 요약]'); (it.respondent || []).forEach(add);
      add('[참고인 진술 요약]'); (it.witnesses || []).forEach(function (w) { add('[' + w.label + ']'); (w.paras || []).forEach(add); });
      add('[사실관계 조사 의견]'); (it.factOpinion || []).forEach(add);
      add('[입증 자료]'); (it.evidence || []).forEach(function (n) { add('<입증자료 ' + n + ' : ' + (evMap[n] || '') + '>'); });
      add('(2) 직장 내 괴롭힘 여부에 대한 판단'); blank(); blank();
    });
    add('Ⅳ. 종합 의견 및 후속조치(안)'); add('1. 종합의견'); blank(); blank(); add('2. 후속조치(안)'); blank(); blank(); add('-끝-'); blank();
    add('[별첨] 증거 목록'); ev.forEach(function (e) { add('[입증자료 ' + e.no + ' : ' + e.title + ']'); }); blank();
    add('[별첨] 신고 행위별 조사대상자 주요 진술 내용');
    var qa = function (list) { (list || []).forEach(function (p) { add('문 : ' + p.q); add('답 : ' + p.a); }); };
    items.forEach(function (it) {
      var q = it.qa || {};
      add(it.no + '. ' + it.title); add('[신고인 주요 진술]'); qa(q.complainant); add('[피신고인 주요 진술]'); qa(q.respondent);
      add('[참고인 주요 진술]'); (q.witnesses || []).forEach(function (w) { add('[' + w.label + ']'); qa(w.qa); });
    });
    return o.join('\n');
  }

  var api = { makeDocx: makeDocx, build: build, circ: circ, lawFromJson: lawFromJson, plainText: plainText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NLRC_DOCX = api;
})(typeof window !== 'undefined' ? window : globalThis);
