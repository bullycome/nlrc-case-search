// 왼쪽 탭 「행정해석, 판례 검색」. laws.js 보다 먼저, guides-search.js 뒤에 불러야 합니다.
// 자료(interp/data.gz)는 공개된 정부 유권해석 원문입니다. 탭을 처음 열 때 한 번만 받습니다. 만들기는 tools/interp (README 참고)
// 검색 엔진과 개념 사전은 「자료 검색」 탭의 것(guides-search.js, guides/intent.json)을 같이 씁니다.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return Number(n).toLocaleString('ko-KR'); };
  function ymd(s) { var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '.' + (m[3] ? ' ' + +m[3] + '.' : '') : ''; }
  var D = null, I = null, E = null, VIEW = null, ALL = [], LIST = [], RE = null, BASE = [], HOW = 'date', lastQ = '', ON = false, BUSY = false, CF = window.NLRC_CONFLICT, onChecked = null, CHECKED = '';
  var BY = {}, SHR = [], SREV = -1, SBUSY = false, ST = null, FROM = '업무자료 공유에 올라온 해석';      // SHR: 「업무자료 공유」의 행정해석(share.js 의 rulings)

  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'interpWrap';
  var foot = $('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);

  // 위쪽 단추로 「행정해석」과 판례·결정례(prec.js)를 오갑니다. 판례 묶음은 prec/status.json 에 있는 것만 나옵니다.
  var v = document.createElement('div'), PANES = { i: { el: v } }, NOW = 'i';
  function frame() {
    w.innerHTML = '<div class="ip-seg" id="ipSeg" role="tablist"></div>'; w.appendChild(v);
    var js = function (u) { return get(u).then(function (r) { return r.json(); }); };
    Promise.all([js('prec/status.json'), js('interp/status.json')]).then(function (R) {
      var S = R[0], K = ['p', 's', 'h'].filter(function (k) { return S[k]; }); if (!K.length) return;
      K.forEach(function (k) { PANES[k] = { checked: S[k].checkedAt }; });
      ST = [['i', '행정해석', R[1]]].concat(K.map(function (k) { return [k, S[k].title, S[k]]; })); seg();
      $('ipSeg').addEventListener('click', function (e) { var b = e.target.closest('[data-k]'); if (b) pane(b.dataset.k); });
    }).catch(function () { });
  }
  // 오른쪽 위 「New +건수」: 24시간 안에 올라온 건수(status.json 의 recent)와 새로 공유된 행정해석
  function seg() {
    if (!ST || !$('ipSeg')) return;
    var fresh = function (o, m) { var n = m; Object.keys(o.recent || {}).forEach(function (t) { if (window.NLRC_NEW.is(t)) n += o.recent[t]; }); return n ? '<span class="nw" title="24시간 안에 올라온 자료">New +' + num(n) + '</span>' : ''; };
    $('ipSeg').innerHTML = ST.map(function (a) { var s = a[0] === 'i' ? SHR : []; return '<button type="button" role="tab" data-k="' + a[0] + '" aria-selected="' + (a[0] === NOW) + '">' + esc(a[1]) + ' (' + num(a[2].count + s.length) + ')' + fresh(a[2], s.filter(function (x) { return window.NLRC_NEW.is(x.at); }).length) + '</button>'; }).join('');
  }
  function pane(k) {
    NOW = k;
    if (!PANES[k].el) { PANES[k].el = document.createElement('div'); w.appendChild(PANES[k].el); I ? go() : get('guides/intent.json').then(function (r) { return r.json(); }).then(function (x) { I = x; go(); }); }
    function go() { PANES[k].on = window.NLRC_PREC.mount(PANES[k].el, k, I); }
    Object.keys(PANES).forEach(function (j) { if (PANES[j].el) PANES[j].el.style.display = j === k ? '' : 'none'; });
    $('ipSeg').querySelectorAll('[data-k]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.k === k); });
    if (onChecked) onChecked();
  }

  // ---------- 자료 열기 ----------
  function say(t, retry) {
    v.innerHTML = '<div class="lw-card gd-load" role="status">' + esc(t) + (retry ? '<br><button type="button" class="primary" id="ipRetry">다시 불러오기</button>' : '') + '</div>';
    if (retry) $('ipRetry').addEventListener('click', open);
  }
  function get(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r; }); }
  function start() { if (!v.parentNode) frame(); open(); addShared(); }
  function open() {
    if (D || BUSY) return;
    BUSY = true; say('유권해석을 불러오는 중입니다.');
    Promise.all([
      get('interp/data.gz').then(function (r) { return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); }),
      get('guides/intent.json').then(function (r) { return r.json(); }),
      get('interp/status.json').then(function (r) { return r.json(); }).catch(function () { return {}; }),
      CF && CF.load()
    ]).then(function (x) {
      I = x[1]; prepare(x[0]); D = x[0]; CHECKED = x[2].checkedAt || ''; BUSY = false;
      drawMain(); addShared(); if (onChecked) onChecked();
    }).catch(function (e) { BUSY = false; say('유권해석을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. (' + e.message + ')', true); });
  }
  // 검색 엔진은 「자료 → 단위」 꼴을 받으므로 출처·분야·질의회시집마다 한 묶음으로 만듭니다.
  // 여러 질의회시집에 실린 같은 회시(번호·날짜가 같음)는 엔진이 가장 최근 책의 것 하나로 모읍니다. 번호가 없는 것은 모으지 않도록 id 를 씁니다.
  function bookYear(t) { var y = String(t || '').match(/(?:19|20)\d\d/g); return y ? y.sort().pop() : ''; }
  function prepare(d) { d.sources.share = { title: '업무자료 공유', by: '이용자 공유 자료' }; BY = {}; ALL = []; add(d, d.items); }
  function add(d, items) {
    items.forEach(function (x) {
      var s = d.sources[x.s], k = x.s + '|' + x.cat + '|' + x.src;
      if (!BY[k]) BY[k] = { id: k, title: x.src || s.title, by: s.by, kind: s.title, cat: x.cat, date: bookYear(x.src), units: [] };
      var u = { title: x.title, t: x.text, path: x.cat, c: x.date ? [[x.no || x.id, x.date]] : [], w: x.w, a: x.a, v: x.v, x: x };
      BY[k].units.push(u);
      ALL.push({ x: { u: u, d: BY[k] }, miss: [] });
    });
    ALL.sort(function (a, b) { return (b.x.u.x.date || '').localeCompare(a.x.u.x.date || ''); });
    E = null;
  }
  function engine() { return E = E || window.NLRC_GUIDE_SEARCH.create({ docs: Object.keys(BY).map(function (k) { return BY[k]; }) }, I); }

  // ---------- 「업무자료 공유」에서 분류가 「행정해석·지침」인 자료(share.js) ----------
  // 받는 데 몇 초 걸려 화면을 먼저 열고 뒤이어 붙입니다. 받지 못해도 나머지 검색은 그대로 됩니다
  function addShared() {
    var S = window.NLRC_SHARE;
    if (!S || !D || SBUSY || SREV === S.rev()) return;
    var rev = S.rev(); SBUSY = true; tell('');
    get('interp/shared.json').then(function (r) { return r.json(); }).catch(function () { return {}; }).then(S.rulings).then(function (a) {
      SREV = rev;
      if (!a.length && !SHR.length) return;
      ALL = ALL.filter(function (r) { return !r.x.u.x.share; });
      Object.keys(BY).forEach(function (k) { BY[k].units = BY[k].units.filter(function (u) { return !u.x.share; }); if (!BY[k].units.length) delete BY[k]; });
      a.forEach(function (x) { var r = refs(x.title + '\n' + x.text); if (r.length) x.a = r; });
      SHR = a; add(D, a); seg(); fillFilters(); redraw();
    }).catch(function () { tell('「업무자료 공유」에 올라온 행정해석을 불러오지 못해 검색에서 빠져 있습니다.'); }).then(function () { SBUSY = false; setTimeout(engine, 500); });      // 첫 검색이 늦지 않게 색인을 미리 만듭니다
  }
  function tell(t) {
    var m = $('ipShare'); if (!m) return;
    m.innerHTML = t ? '<div class="lw-hint">' + esc(t) + ' <button type="button" class="gd-chip plain">다시 불러오기</button></div>' : '';
    if (t) m.querySelector('button').addEventListener('click', addShared);
  }
  // 뒤늦게 붙었을 때: 보던 해석과 펼친 목록 길이를 지킵니다
  function redraw() {
    var c = $('ipCards'), b = c && c.querySelector('.ip-item[aria-current]'), n = c ? c.querySelectorAll('.ip-item').length : 0, was = b && LIST[+b.dataset.i], top = b && +b.dataset.i === 0;
    run();
    if (!was || top) return;
    var i = LIST.findIndex(function (r) { return r.x.u === was.x.u; });
    for (var k = 0; k < n; k += 15) VIEW.fill(n);
    var t = $('ipCards').querySelector('.ip-item[data-i="' + i + '"]'); if (t && !t.hasAttribute('aria-current')) t.click();
  }
  // 본문에 「○○법 제95조」로 적힌 조문(현행 법령에 있는 것만)
  var LAWS = null;
  function refs(t) {
    if (!LAWS) { LAWS = {}; Object.keys(D.laws).forEach(function (id) { LAWS[D.laws[id].name.replace(/\s/g, '')] = id; }); }
    var o = [], seen = {}, re = /([가-힣ㆍ·]+(?: [가-힣ㆍ·]+){0,8}?법(?:\s?시행(?:령|규칙))?)[」｣』]?\s*제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?!\s*[(（]\s*현행)/g;      // 「제45조(현행 제55조)」의 옛 번호는 뺌
    for (var m; (m = re.exec(t));) {
      for (var w = m[1].split(' '); w.length; w.shift()) {
        var id = LAWS[w.join('')], k = m[2] + '-' + (m[3] || 0);
        if (id) { if (D.laws[id].a[k] && !seen[id + k]) { seen[id + k] = 1; o.push([id, k]); } break; }
      }
    }
    return o;
  }

  // ---------- 화면 ----------
  function drawMain() {
    var opt = function (v, t) { return '<option value="' + esc(v) + '">' + esc(t) + '</option>'; };
    v.innerHTML = '<div class="panel"><div class="lw-top"><input type="search" id="ipQ" placeholder="찾는 내용이나 회시번호를 적어 보세요. 예: 1년 계약직 연차, 근로기준정책과-1234" aria-label="유권해석 검색"><button type="button" class="primary" id="ipGo">검색</button></div>' +
      '<div class="gd-filters"><select id="ipSrc" aria-label="출처"></select><select id="ipCat" aria-label="분야"></select>' +
      '<select id="ipFrom" aria-label="회시일">' + opt('', '모든 날짜') + ['2024', '2020', '2015', '2010'].map(function (y) { return opt(y, y + '년부터'); }).join('') + '</select>' +
      '<span class="new-line" id="ipNew"></span></div>' +
      '<div class="gd-get" id="ipGet" style="display:none"></div><div id="ipShare" role="status"></div>' +
      '</div><div id="ipOut"></div>';
    fillFilters();
    $('ipGo').addEventListener('click', run);
    $('ipQ').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
    ['ipSrc', 'ipCat', 'ipFrom'].forEach(function (id) { $(id).addEventListener('change', run); });
    $('ipOut').addEventListener('click', onCard);
    $('ipOut').addEventListener('change', function (e) { if (e.target.name !== 'ipSort') return; HOW = e.target.value; show(); $('ipOut').querySelector('input[name=ipSort]:checked').focus(); });
    run();
    if (ON) $('ipQ').focus();
  }
  // 출처·분야 고르기와 새로 올라온 건수. 공유된 해석이 붙으면 다시 채웁니다
  function fillFilters() {
    var cats = {}, L = D.items.concat(SHR); L.forEach(function (x) { cats[x.cat] = (cats[x.cat] || 0) + 1; });
    var fill = function (id, a) { var s = $(id), was = s.value; s.innerHTML = a.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join(''); s.value = was; if (s.selectedIndex < 0) s.value = ''; };
    fill('ipSrc', [['', '모든 출처']].concat(Object.keys(D.sources).filter(function (k) { return k !== 'share'; }).map(function (k) { return D.sources[k].title; }).filter(function (t, i, a) { return a.indexOf(t) === i; }).map(function (t) { return [t, t]; }), SHR.length ? [[FROM, FROM + ' (' + num(SHR.length) + ')']] : []));
    fill('ipCat', [['', '모든 분야']].concat(Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; }).map(function (c) { return [c, c + ' (' + num(cats[c]) + ')']; })));
    $('ipNew').innerHTML = NLRC_NEW.count([['판례·해석', L.filter(function (x) { return NLRC_NEW.is(x.at); }).length, '건']]);
  }
  var flat = function (s) { return String(s || '').toLowerCase().replace(/[\s\-‐‑–—_.,()]/g, ''); };
  function all(x) { return [x.no].concat(x.n || []).filter(Boolean).join(', '); }      // 같은 내용이라 합친 해석의 번호까지
  function run() {
    var q = $('ipQ').value.trim(), sh = $('ipSrc').value === FROM, f = { kind: sh ? '' : $('ipSrc').value, cat: $('ipCat').value, from: $('ipFrom').value }, g = $('ipGet'), slots = [];
    var pass = function (r) { var x = r.x; return !(sh && !x.u.x.share || f.kind && x.d.kind !== f.kind || f.cat && x.d.cat !== f.cat || f.from && (x.u.x.date || '') < f.from); };
    if (q !== lastQ) HOW = q ? 'hit' : 'date'; lastQ = q;
    RE = null; g.style.display = 'none';
    if (!q) BASE = ALL.filter(pass);
    else {
      // 회시번호처럼 숫자가 든 말이 번호와 맞으면 그것부터 보여 줍니다
      var k = flat(q), no = /\d{2,}/.test(k) ? ALL.filter(function (r) { var n = all(r.x.u.x); return pass(r) && n && flat(n).indexOf(k) >= 0; }) : [];
      // 번호가 똑같은 것을 앞에
      if (no.length) { var same = function (r) { return all(r.x.u.x).split(/,\s*/).some(function (n) { return flat(n) === k; }); }; BASE = no.filter(same).concat(no.filter(function (r) { return !same(r); })); }
      else {
        var R = engine().search(q, f); BASE = R.list.filter(pass); slots = R.slots || [];
        BASE.forEach(function (r) { r.slots = slots; });
        RE = markRe(E.terms(slots));
        var P = R.parsed;
        if (P.slots.length || P.none.length) {
          g.style.display = '';
          g.innerHTML = '<b>함께 찾은 말</b>' + P.slots.map(function (s) { return '<span class="ip-term" title="' + esc(Object.keys(s.find).join(', ')) + '">' + esc(s.label) + '</span>'; }).join('') + (P.none.length ? '<span class="gd-miss">유권해석에 나오지 않는 말: ' + P.none.map(esc).join(', ') + '</span>' : '');
        }
      }
    }
    show();
  }
  // 처음 만들 때(2026-12-22) 넣은 해석에는 등록 시각이 따로 적혀 있지 않습니다
  function regAt(x) { return x.at || '2026-12-22'; }
  function show() {
    var P = window.NLRC_PREC;
    LIST = P.order(BASE, HOW, function (r) { var x = r.x.u.x; return { date: x.date, at: regAt(x) }; });
    // 처음 화면은 고용노동부 질의회시부터 최신순으로, 그다음에 법제처 해석례와 국민신문고 답변
    var first = !lastQ && HOW === 'date' && !$('ipSrc').value, moel = function (r) { return 'mgu'.indexOf(r.x.u.x.s) >= 0; };
    if (first) LIST = LIST.filter(moel).concat(LIST.filter(function (r) { return !moel(r); }));
    if (!LIST.length) { $('ipOut').innerHTML = '<div class="lw-card lw-empty">맞는 유권해석이 없습니다. 말을 줄이거나 출처·분야·날짜 조건을 풀어 보세요.' + toGuide() + '</div>'; return; }
    $('ipOut').innerHTML = P.sorter('ipSort', '회시일', HOW, !!lastQ, (lastQ ? '검색 결과 ' : '전체 ') + num(LIST.length) + '건' + (first ? ' · 고용노동부 질의회시부터' : '')) + (lastQ ? '<div class="ip-also">' + toGuide().replace('<br>', '') + '</div>' : '') + '<div id="ipCards"></div>';
    VIEW = P.split($('ipCards'), { list: function () { return LIST; }, row: row, pane: card });
  }
  // 책자에 실린 회시·지침은 「자료 검색」에만 있습니다
  function toGuide() { return lastQ && window.NLRC_GUIDES ? '<br><button type="button" class="gd-chip plain" data-to-guide>「지침/매뉴얼」에서 「' + esc(lastQ) + '」 찾기</button>' : ''; }
  function markRe(words) {
    if (!words.length) return null;
    return new RegExp(words.map(function (t) { return t.split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('[\\s·ㆍ․･\\-]*'); }).join('|'), 'gi');
  }
  function mk(t) {
    if (!RE) return esc(t);
    var o = '', p = 0; RE.lastIndex = 0;
    for (var m; (m = RE.exec(t));) { if (!m[0]) { RE.lastIndex++; continue; } o += esc(t.slice(p, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; p = m.index + m[0].length; }
    return o + esc(t.slice(p));
  }
  function lawLink(a) { var L = D.laws[a[0]], t = L && L.a[a[1]]; return t ? '<a href="#law=' + esc(a[0]) + '&amp;a=' + esc(a[1]) + '">「' + esc(L.name) + '」 ' + esc(t[0]) + (t[1] ? '(' + esc(t[1]) + ')' : '') + '</a>' : ''; }
  function cite(x) { return [x.no || x.who, x.date && ymd(x.date)].filter(Boolean).join(', '); }
  function row(r) { var x = r.x.u.x; return '<span class="t">' + mk(x.title) + '</span><span class="c">' + (esc(cite(x)) || '회시번호·날짜 표시 없음') + (HOW === 'reg' ? window.NLRC_PREC.regDay(regAt(x)) : '') + NLRC_NEW.badge(x.at) + (CF && CF.has(what(x)) ? ' <i>주의</i>' : '') + '</span>'; }
  function what(x) { return { set: 'i', id: x.id, no: x.no, date: x.date, title: x.title, text: x.text }; }
  function card(r, n) {
    var u = r.x.u, x = u.x, s = D.sources[x.s];
    var h = '<div class="gd-card" data-n="' + n + '"><h3>' + mk(x.title) + '</h3><div class="gd-src"><b>' + (esc(cite(x)) || '회시번호·날짜 표시 없음') + '</b>' + NLRC_NEW.badge(x.at) + '</div><div class="gd-acts"><button type="button" data-act="src" aria-expanded="false">원문출처</button><button type="button" data-act="copy">원문·출처 복사</button>' + (x.share && x.share.dl ? '<button type="button" data-act="file">원본 내려받기</button>' : '') + '<button type="button" data-send="interp">공유</button></div>' +
      window.NLRC_PREC.source([['출처', s.title], ['분야', x.cat], ['실린 자료', x.src], ['공유', x.share && [x.share.by && '올린 사람 ' + x.share.by, ymd(x.at) + ' 「업무자료 공유」'].filter(Boolean).join(', ')], ['같은 회시', (x.d || []).map(function (a) { return a[0] + (a[1] ? ' (회시일 ' + ymd(a[1]) + '로 표기)' : ''); }).join(', ')], ['같은 내용의 다른 번호', (x.n || []).join(', ')]]);
    if (CF) h += CF.box(what(x));
    h += (window.NLRC_GUIDES ? window.NLRC_GUIDES.related(what(x)) : '');
    var refs = (x.a || []).map(lawLink).filter(Boolean).join(', ');
    h += '<div class="gd-tx">' + window.NLRC_PREC.doc(u.t, mk) + '</div>' + (refs ? '<div class="gd-note">인용 조문(현행) ' + refs + '</div>' : '');
    var nt = [], h2 = x.share, am = (x.a || []).filter(function (a) { return a[2]; });
    if (x.v) nt.push('<span class="am">「' + x.v.map(function (id) { return esc((D.laws[id] || {}).name || id); }).join('」, 「') + '」 전부개정 전 해석</span>입니다. 조문 번호가 지금과 다를 수 있습니다.');
    if (am.length) nt.push('<span class="am">회시 뒤에 개정된 조문</span> ' + am.map(function (a) { return lawLink(a) + ' ' + ymd(a[2]); }).join(', '));
    if (r.also) nt.push('같은 회시 수록: ' + r.also.map(function (a) { return esc(a.d.title); }).join(', '));
    if (h2) {
      if (h2.desc) nt.push('<b>올린 사람의 설명</b> ' + mk(h2.desc));
      nt.push('이용자가 올리고 관리자가 공개를 확인한 자료입니다. 담당자 이름·연락처와 민원번호는 뺐습니다. 출처와 현행 여부는 원문으로 확인하세요.' + (h2.typed ? ' 본문은 원본 파일을 보고 옮긴 글입니다.' : '') + (h2.body ? '' : ' 본문을 읽을 수 없는 파일이라 제목과 설명만 검색됩니다.'));
    }
    if (nt.length) h += '<div class="gd-note">' + nt.join('<br>') + '</div>';
    return h + '</div>';
  }
  function onCard(e) {
    if (e.target.closest('a')) return;
    if (e.target.closest('[data-to-guide]')) return window.NLRC_GUIDES.search(lastQ);
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act;
    if (act === 'src') return window.NLRC_PREC.toggleSource(b);
    var c = b.closest('.gd-card'), u = LIST[+c.dataset.n].x.u, x = u.x;
    if (act === 'file') return window.NLRC_SHARE.download(b, x.share.id);
    if (act === 'copy') {
      navigator.clipboard.writeText(x.title + '\n\n' + u.t + '\n\n[출처] ' + D.sources[x.s].by + (cite(x) ? ', ' + cite(x) : '') + ' (' + D.sources[x.s].title + (x.share ? ', 업무자료 공유' : '') + ')').then(function () { b.textContent = '복사했습니다'; }, function () { b.textContent = '복사하지 못했습니다'; });
      setTimeout(function () { b.textContent = '원문·출처 복사'; }, 1600);
      return;
    }
  }

  // 다른 자료의 「앱에서 보기」: 묶음 k(i 행정해석, p·s·h 판례)를 열고 번호 no 로 찾습니다
  function goTo(k, no) {
    var n = 0, box = function () { return k === 'i' ? $('ipQ') : PANES[k] && PANES[k].el && PANES[k].el.querySelector('[data-r=q]'); };
    (function f() {
      if (NOW !== k && PANES[k]) pane(k);
      var q = NOW === k && box(); if (!q) { if (n++ < 200) setTimeout(f, 100); return; }
      (k === 'i' ? v : PANES[k].el).querySelectorAll('.gd-filters select').forEach(function (s) { s.value = ''; });
      q.value = no; (k === 'i' ? $('ipGo') : PANES[k].el.querySelector('[data-r=go]')).click(); w.scrollIntoView({ block: 'start' });
    })();
  }

  // 원문 주소. 국가법령정보센터와 고용노동부 누리집에서 받은 것만 있습니다(tools/interp/fetch.mjs 가 받는 주소)
  function origin(x) {
    if (x.share || !/^\d+$/.test(x.id)) return '';
    if (x.s === 'e') return 'https://www.law.go.kr/LSW/expcInfoP.do?expcSeq=' + x.id;
    if (x.s !== 'm') return '';
    return x.src === '고용노동부 홈페이지 행정해석' ? 'https://www.moel.go.kr/info/publicdata/qnrinfo/qnrInfoView.do?qnr_uid=' + x.id : 'https://www.law.go.kr/LSW/cgmExpcInfoP.do?cgmExpcDatSeq=' + x.id + '&ofiClsCd=350101';
  }
  // 「공유」(send.js)로 보낼 내용
  (window.NLRC_SHARES = window.NLRC_SHARES || {}).interp = function (b) {
    var r = LIST[+b.closest('.gd-card').dataset.n], u = r.x.u, x = u.x;
    return { title: x.title, cite: [cite(x), D.sources[x.s].by].filter(Boolean).join(', '), text: u.t, url: origin(x), app: x.share ? 'share|' + x.share.id : 'interp|i|' + (x.no || x.title) };
  };
  window.NLRC_INTERP = {
    go: goTo,
    show: function (on) { ON = on; w.style.display = on ? 'block' : 'none'; if (on) start(); },
    checkedAt: function () { return NOW === 'i' ? CHECKED : PANES[NOW].checked; },
    onCheckedAt: function (f) { onChecked = f; }
  };
})();
