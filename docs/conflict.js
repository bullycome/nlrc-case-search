// 「주의: 충돌되는 내용」 상자. 어느 자료의 어떤 대목이 무엇으로 바뀌었는지 양쪽 원문을 나란히 보여 줍니다. prec.js, interp.js, guides.js 보다 먼저 불러야 합니다.
// 자료 conflict.gz(만들기 tools/interp/conflict.mjs)와 규칙 guides/intent.json 의 cautions 를 씁니다.
// 원문에 변경·폐기·파기가 적혀 있거나 인용한 번호가 그런 판결·해석인 것만 표시합니다. 두 글을 견주어 「충돌한다」고 새로 판단하지 않습니다.
(function (W) {
  'use strict';
  var D = null, C = [], P = null;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ymd = function (s) { var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '.' + (m[3] ? ' ' + +m[3] + '.' : '') : ''; };
  var KEEP = /[0-9a-z가-힣]/, CASE = /(?<!\d)(?:19|20|42)?\d{2}[가-힣]{1,3}\d+/g;
  // 법원 판결에도 맞는 규칙(판례 변경). 나머지 규칙은 행정해석·매뉴얼용
  var COURT = ['통상임금 고정성', '연장근로 한도 계산', '1년 근로 후 연차', '취업규칙 불이익 변경과 사회통념상 합리성', '해고를 다투는 중 정년·계약만료'], CT = [];      // 규칙의 순서가 바뀌어도 되도록 이름으로 적고, 번호(CT)는 use 에서 찾습니다

  function load() {
    P = P || Promise.all([
      fetch('conflict.gz', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); }),
      fetch('guides/intent.json', { cache: 'no-cache' }).then(function (r) { return r.json(); })
    ]).then(function (x) { use(x[0], x[1].cautions); }).catch(function () { P = null; });      // 받지 못해도 화면은 그대로 열립니다
    return P;
  }
  function use(d, cautions) {
    D = d; C = cautions.map(function (c) { return { c: c, re: new RegExp(c.re, 'g'), need: c.need && new RegExp(c.need) }; });
    var at = function (id) { return cautions.findIndex(function (c) { return c.id === id; }); };
    CT = COURT.map(at).filter(function (k) { return k >= 0; });
    // conflict.gz 를 만든 뒤에 규칙이 더해지거나 빠졌으면 번호를 지금 순서로 고칩니다
    if (d.cau) { Object.keys(d.w).forEach(function (i) { d.w[i] = d.w[i].map(function (k) { return at(d.cau[k]); }).filter(function (k) { return k >= 0; }); }); d.cau = null; }
    D.over = {}; D.cases.forEach(function (c, i) { c.o.forEach(function (n) { (D.over[n] = D.over[n] || []).push(i); }); });
    D.old = []; D.admin.forEach(function (a, i) { a.o.forEach(function (o) { D.old.push({ i: i, no: flat(o[0]), dates: o[1], ids: a.ids }); }); });
    D.nlrcBy = {}; D.nlrc.forEach(function (n) { n.k.forEach(function (k) { (D.nlrcBy[k] = D.nlrcBy[k] || []).push(n); }); });
  }

  // ---------- 원문에서 해당 문장 찾기 ----------
  function flat(s) { return String(s || '').replace(/[‐-—−]/g, '-').replace(/[\s,.]/g, ''); }
  // 글자·숫자만 남긴 글과, 그 글자가 원문 어디였는지
  var LAST = {};
  function squeeze(t) { if (LAST.t === t) return LAST.v; var s = '', at = []; for (var i = 0; i < t.length; i++) { var c = t[i].toLowerCase(); if (KEEP.test(c)) { s += c; at.push(i); } } LAST = { t: t, v: { s: s, at: at } }; return LAST.v; }
  function plain(s) { return String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); }
  // a~z 자리를 품은 문장. 길면 그 둘레만 자르고 … 를 붙입니다
  function around(t, a, z) {
    var END = /(?:[다음함임됨요까오것][.?](?:\s|$)|\n\s*(?=[□■○ㅇ❏◆▣\-‒–*※【\[(<〈]|\d+[.)]\s|[가-하]\.\s)|\n\n)/g, s = 0, e = t.length, m;
    END.lastIndex = 0;
    while ((m = END.exec(t))) { var p = m.index + m[0].length; if (p <= a) s = p; else if (m.index + 1 >= z) { e = m[0][0] === '\n' ? m.index : m.index + 2; break; } if (!m[0]) END.lastIndex++; }
    var cutA = a - s > 130, cutZ = e - z > 150;
    if (cutA) { s = a - 110; while (s < a && !/\s/.test(t[s])) s++; }
    if (cutZ) { e = z + 130; while (e > z && !/\s/.test(t[e])) e--; }
    return (cutA ? '… ' : '') + t.slice(s, e).replace(/\s+/g, ' ').trim() + (cutZ ? ' …' : '');
  }
  // 규칙 하나가 글에 맞는지. para 면 같은 문단 안에 need 말이 있어야 합니다(긴 판결문)
  function ruleHit(k, sq, title, para, t) {
    var r = C[k], first = null; if (r.c.re === '.') return { any: 1 };
    if (r.need && !r.need.test(sq.s + title)) return null;
    r.re.lastIndex = 0;
    for (var m; (m = r.re.exec(sq.s));) {
      if (!m[0]) { r.re.lastIndex++; continue; }
      var a = sq.at[m.index], z = sq.at[m.index + m[0].length - 1] + 1;
      if (!r.need) return [a, z];
      first = first || [a, z];
      var p = t.lastIndexOf('\n', a) + 1, q = t.indexOf('\n', z); if (q < 0) q = t.length;
      if (r.need.test(plain(t.slice(p, q)))) return [a, z];
    }
    if (para || r.c.near) return null;
    r.re.lastIndex = 0;
    return first || (r.re.test(title) ? { any: 1 } : null);
  }

  // ---------- 찾기 ----------
  // x: { set: p·s·h·i·g·n, doc 자료 번호(자료 검색), id, court, no, date, title, text, w:[규칙 번호], unknown: 날짜를 모름 }
  // → [{ t 제목, me 이 자료의 대목, meSay 대목 대신 쓸 말, by 다른 자료, q [인용], is 쟁점, x 덧붙임, a [링크] }]
  function find(x) {
    if (!D) return [];
    var L = [], t = x.text || '', date = x.date || '', said = {}, own = {};
    (String(x.no || '').match(CASE) || []).forEach(function (n) { own[n] = 1; });
    var before = function (d) { return date ? date < d : !!x.unknown; };
    // 1. 이 판결이 상급심에서 파기·취소되었거나, 이 재심판정이 법원에서 취소됨
    ((x.id && D.rev[x.id]) || []).forEach(function (r) { L.push(up(r)); });
    if (x.set === 'n' && /중앙/.test(x.court || '')) { var k = nlrcKey(x.no); ((k && D.nlrcBy[k]) || []).forEach(function (n) { L.push(up(n, '이 재심판정이 법원에서 취소됨')); }); }
    // 2. 이 판결이 전원합의체 판결로 변경됨 / 변경된 판결을 인용함
    var isOver = /^대법원/.test(x.court || ''), cited = {};
    if (isOver) Object.keys(own).forEach(function (n) { (D.over[n] || []).forEach(function (i) { if (before(D.cases[i].d) && !said[i] && !Object.keys(said).some(function (j) { return D.cases[j].d === D.cases[i].d; })) { said[i] = 1; L.push(changed(D.cases[i], '이 판결이 전원합의체 판결로 변경됨', '', '이 판결 자체가 변경 대상으로 적혀 있습니다.', n)); } }); });
    // 「참조판례」 목록보다 본문에서 인용한 대목을 먼저 보여 줍니다
    var ra = t.indexOf('【참조판례】'), rz = ra < 0 ? -1 : t.indexOf('【', ra + 1), body = {}; if (ra < 0) ra = Infinity; if (rz < 0) rz = ra === Infinity ? -1 : t.length;
    CASE.lastIndex = 0;
    for (var m; (m = CASE.exec(t));) if (!own[m[0]] && D.over[m[0]] && !(m[0] in body) && !/[가-힣\d]/.test(t[m.index + m[0].length] || '')) { if (!(m[0] in cited)) cited[m[0]] = m.index; if (m.index < ra || m.index > rz) { cited[m[0]] = m.index; body[m[0]] = 1; } }
    var by = {};
    Object.keys(cited).forEach(function (n) { D.over[n].forEach(function (i) { var c = D.cases[i]; if (own[c.n] || said[i] || !before(c.d) || t.indexOf(c.n) >= 0) return; (by[i] = by[i] || []).push(n); }); });
    // 같은 날 같은 취지로 바꾼 판결이 둘이면 하나만
    var seen = {}; Object.keys(by).forEach(function (i) { var d = D.cases[i].d; if (seen[d] || Object.keys(said).some(function (j) { return D.cases[j].d === d; })) delete by[i]; seen[d] = 1; });
    Object.keys(by).forEach(function (i) { said[i] = 1; var n = by[i][0]; L.push(changed(D.cases[i], '변경된 판례를 인용함: ' + by[i].join(', '), around(t, cited[n], cited[n] + n.length), '', n)); });
    // 3. 변경·폐기된 행정해석이거나 그것을 인용함
    var admin = {};
    if (x.set === 'i' || x.set === 'g' || x.set === 'n') {
      var s0 = t.replace(/\s/g, ' ').replace(/[‐-—−]/g, '-');
      D.old.forEach(function (o) {
        var a = D.admin[o.i]; if (admin[o.i]) return;
        var mine = String(x.no || '').split(/,\s*/).some(function (n) { return flat(n) === o.no; }) && o.dates.indexOf(date) >= 0 && (!o.ids || o.ids.indexOf(x.id) >= 0);
        if (mine) { admin[o.i] = 1; L.push(replaced(a, '이 회시가 뒤에 변경·폐기됨', '')); return; }
        if (a.own) return;      // 여러 쟁점 가운데 하나만 바뀐 회시: 그 회시를 다른 쟁점으로 인용한 자료에는 달지 않습니다
        if (!before(a.n[1]) || t.indexOf(a.n[0]) >= 0) return;
        var re = new RegExp(o.no.split('').map(function (c) { return c.replace(/[-]/, '\\-'); }).join('\\s*') + '(?!\\d)', 'g'), h;
        while ((h = re.exec(s0))) {
          var near = flat(s0.slice(h.index - 24 < 0 ? 0 : h.index - 24, h.index + h[0].length + 24).replace(/\.\s*/g, '-').replace(/[’‘'ʼ]/g, ''));
          if (o.dates.some(function (d) { var p = d.split('-'); return new RegExp('(?:' + p[0] + '|(?:^|\\D)' + p[0].slice(2) + ')-0?' + +p[1] + '-0?' + +p[2] + '(?!\\d)').test(near); })) { admin[o.i] = 1; L.push(replaced(a, '변경·폐기된 행정해석을 인용함', around(t, h.index, h.index + h[0].length))); break; }
        }
      });
    }
    // 4. 규칙(intent.json): 판례 변경, 행정해석 변경, 법 개정, 자료의 시점
    var court = x.set === 'p' || x.set === 's' || x.set === 'n', w = x.w || [], sq = null, ti;
    if (x.set === 'n') w = CT.filter(function (k) { return date && date < C[k].c.before; });
    if (x.set === 'i' || x.set === 'g') w = C.map(function (r, k) { return k; }).filter(function (k) { var c = C[k].c; return !x.unknown && (date || c.only) && date < c.before && c.doc !== (x.doc || '') && (!c.only || [].concat(c.only).indexOf(x.doc) >= 0); });
    w.forEach(function (k) {
      if (!C[k] || C[k].c.id === '폐기된 회시' && Object.keys(admin).length) return;
      var c = C[k].c, u = (c.url || '') + (c.url2 ? c.url2[1] : '') + c.note, dup = Object.keys(said).some(function (i) { return u.indexOf(D.cases[i].n) >= 0; });
      if (dup) return;
      ti = ti == null ? plain(x.title) : ti; sq = sq || squeeze(t);
      var h = t && ruleHit(k, sq, ti, court, t);
      if (!h && (t || !court)) return;
      var a = [];
      if (c.url) a.push([c.url, '판례 보기']); if (c.url2) a.push([c.url2[1], c.url2[0]]); if (c.law) a.push(['#law=' + c.law[0] + '&a=' + c.law[1], '현행 조문']);
      L.push({ t: c.id, me: h && h.length ? around(t, h[0], h[1]) : '', by: '', say: c.note, a: a, soft: c.re !== '.' && !c.only });
    });
    // 5. 중앙노동위원회 재심에서 취소된 초심
    (x.over || []).forEach(function (o) { L.push(o); });
    return L;
  }
  function nlrcKey(no) { var m = /(\d{4})\s*(부해|부노|차별|공정|교섭|단위|단협|손해)\s*(\d+)/.exec(String(no || '')); return m ? m[1] + m[2] + +m[3] : ''; }
  function link(r) { return r.i && r.i[0] === 'l' ? [['https://www.law.go.kr/LSW/precInfoP.do?precSeq=' + r.i.slice(1), '판결문 보기']] : []; }
  function name(r) { return r.c + ' ' + (r.d ? ymd(r.d) + ' 선고 ' : '') + r.f + (r.kd || r.k ? ' ' + (r.kd || r.k) : ' 판결'); }
  function up(r, t) { return { t: t || '이 판결이 상급심에서 파기·취소·변경됨', meSay: '', by: name(r), q: [r.q], qn: '주문', is: r.s, x: (/(?:판결|판정|결정)\s*중|부분/.test(r.q) ? '주문에 일부만 적혀 있으면 나머지 부분은 유지된 것입니다. ' : '') + (r.up ? '이 판결도 그 뒤 ' + r.up + '에서 다시 파기·취소·변경되었습니다.' : ''), a: link(r), go: r.i ? [r.g, r.n] : null }; }
  function changed(c, t, me, say, n) { var b = (c.by || []).filter(function (p) { return p[0].indexOf(n) >= 0; })[0]; return { t: t, me: me, meSay: say, by: name(c), q: b ? [c.q, b[1]] : [c.q], is: c.s, x: '변경은 새 판결과 어긋나는 범위에만 미칩니다.' + (me ? ' 다른 쟁점으로 인용한 것이면 영향이 없을 수 있습니다.' : '') + (c.x ? ' ' + c.x : '') + (c.up ? ' 이 판결도 그 뒤 ' + c.up + '로 변경되었습니다.' : ''), a: link(c), go: [c.g, c.n] }; }
  function replaced(a, t, me) { return { t: t, me: me, meSay: me ? '' : a.x ? '' : '이 회시가 변경·폐기 대상으로 적혀 있습니다.', by: a.n[0] + ', ' + ymd(a.n[1]), q: [a.q, a.q2].filter(Boolean), is: a.is, x: (a.x || '') + (a.s ? (a.x ? ' ' : '') + '근거: ' + a.s : ''), a: [], go: a.go ? ['i', a.go] : null }; }

  // ---------- 상자 ----------
  function item(o) {
    var row = function (k, v) { return v ? '<div class="cf-r"><span>' + k + '</span><div>' + v + '</div></div>' : ''; };
    var links = (o.a || []).map(function (a) { return a[0][0] === '#' ? '<a href="' + esc(a[0]) + '">' + esc(a[1]) + '</a>' : '<a href="' + esc(encodeURI(decodeURI(a[0]))) + '" target="_blank" rel="noopener">' + esc(a[1]) + '</a>'; });
    if (o.go) links.push('<button type="button" data-cf-go="' + esc(o.go.join('|')) + '">앱에서 보기</button>');
    return '<div class="cf-i"><b class="cf-t">' + esc(o.t) + '</b>' + row('쟁점', esc(o.is)) + row('이 자료', o.me ? '“' + esc(o.me) + '”' : esc(o.meSay)) +
      row(o.by ? '바뀐 근거' : '바뀐 내용', o.by ? '<b>' + esc(o.by) + '</b>' + o.q.map(function (q) { return '<br>' + (o.qn ? esc(o.qn) + ': ' : '') + '“' + esc(q) + '”'; }).join('') : esc(o.say)) +
      (o.x || o.soft ? '<div class="cf-x">' + esc(o.x || '낱말로 찾은 것이라 이 자료의 결론에 영향이 없을 수도 있습니다.') + '</div>' : '') + (links.length ? '<div class="cf-a">' + links.join('') + '</div>' : '') + '</div>';
  }
  function box(x) {
    var L = find(x); if (!L.length) return '';
    return '<div class="cf" role="note"><div class="cf-h">주의: 충돌되거나 바뀐 내용 ' + L.length + '건</div>' + L.slice(0, 2).map(item).join('') + (L.length > 2 ? '<details><summary>나머지 ' + (L.length - 2) + '건 보기</summary>' + L.slice(2).map(item).join('') + '</details>' : '') + '</div>';
  }

  if (W.document) W.document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cf-go]'); if (!b) return;
    var g = b.dataset.cfGo.split('|');
    if (W.NLRC_INTERP) { if (!/^#interp/.test(location.hash)) location.hash = '#interp'; W.NLRC_INTERP.go(g[0], g[1]); }
  });
  W.NLRC_CONFLICT = { load: load, use: use, find: find, box: box, item: item, ruleHit: function (k, t, title) { return ruleHit(k, squeeze(t), plain(title), true, t); }, court: function () { return CT; }, ready: function () { return !!D; }, has: function (x) { return find(x).length > 0; }, marked: function (id) { return !!(D && D.mark[id]); }, wOf: function (id) { return (D && D.w[id]) || []; } };
})(typeof window === 'undefined' ? globalThis : window);
