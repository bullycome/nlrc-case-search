// 왼쪽 탭 「판례, 해석」. laws.js 보다 먼저, guides-search.js 뒤에 불러야 합니다.
// 자료(interp/data.gz)는 공개된 정부 유권해석 원문입니다. 탭을 처음 열 때 한 번만 받습니다. 만들기는 tools/interp (README 참고)
// 검색 엔진과 개념 사전은 「자료 검색」 탭의 것(guides-search.js, guides/intent.json)을 같이 씁니다.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return Number(n).toLocaleString('ko-KR'); };
  function ymd(s) { var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '.' + (m[3] ? ' ' + +m[3] + '.' : '') : ''; }
  var D = null, I = null, E = null, ALL = [], LIST = [], RE = null, BASE = [], HOW = 'date', lastQ = '', ON = false, BUSY = false, onChecked = null, CHECKED = '';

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
      // 오른쪽 위 「New +건수」: 24시간 안에 올라온 건수(status.json 의 recent)
      var fresh = function (o) { var n = 0; Object.keys(o.recent || {}).forEach(function (t) { if (window.NLRC_NEW.is(t)) n += o.recent[t]; }); return n ? '<span class="nw" title="24시간 안에 올라온 자료">New +' + num(n) + '</span>' : ''; };
      $('ipSeg').innerHTML = [['i', '행정해석', R[1]]].concat(K.map(function (k) { return [k, S[k].title, S[k]]; })).map(function (a) { return '<button type="button" role="tab" data-k="' + a[0] + '" aria-selected="' + (a[0] === NOW) + '">' + esc(a[1]) + ' (' + num(a[2].count) + ')' + fresh(a[2]) + '</button>'; }).join('');
      $('ipSeg').addEventListener('click', function (e) { var b = e.target.closest('[data-k]'); if (b) pane(b.dataset.k); });
    }).catch(function () { });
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
  function start() { if (!v.parentNode) frame(); open(); }
  function open() {
    if (D || BUSY) return;
    BUSY = true; say('유권해석을 불러오는 중입니다.');
    Promise.all([
      get('interp/data.gz').then(function (r) { return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); }),
      get('guides/intent.json').then(function (r) { return r.json(); }),
      get('interp/status.json').then(function (r) { return r.json(); }).catch(function () { return {}; })
    ]).then(function (x) {
      I = x[1]; prepare(x[0]); D = x[0]; CHECKED = x[2].checkedAt || ''; BUSY = false;
      drawMain(); if (onChecked) onChecked();
    }).catch(function (e) { BUSY = false; say('유권해석을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. (' + e.message + ')', true); });
  }
  // 검색 엔진은 「자료 → 단위」 꼴을 받으므로 출처·분야·질의회시집마다 한 묶음으로 만듭니다.
  // 여러 질의회시집에 실린 같은 회시(번호·날짜가 같음)는 엔진이 가장 최근 책의 것 하나로 모읍니다. 번호가 없는 것은 모으지 않도록 id 를 씁니다.
  function bookYear(t) { var y = String(t || '').match(/(?:19|20)\d\d/g); return y ? y.sort().pop() : ''; }
  function prepare(d) {
    var by = {}, docs = [];
    d.items.forEach(function (x) {
      var s = d.sources[x.s], k = x.s + '|' + x.cat + '|' + x.src;
      if (!by[k]) docs.push(by[k] = { id: k, title: x.src || s.title, by: s.by, kind: s.title, cat: x.cat, date: bookYear(x.src), units: [] });
      var u = { title: x.title, t: x.text, path: x.cat, c: x.date ? [[x.no || x.id, x.date]] : [], w: x.w, a: x.a, v: x.v, x: x };
      by[k].units.push(u);
      ALL.push({ x: { u: u, d: by[k] }, miss: [] });
    });
    ALL.sort(function (a, b) { return (b.x.u.x.date || '').localeCompare(a.x.u.x.date || ''); });
    E = window.NLRC_GUIDE_SEARCH.create({ docs: docs }, I);
  }

  // ---------- 화면 ----------
  function drawMain() {
    var opt = function (v, t) { return '<option value="' + esc(v) + '">' + esc(t) + '</option>'; };
    var cats = {}; D.items.forEach(function (x) { cats[x.cat] = (cats[x.cat] || 0) + 1; });
    v.innerHTML = '<div class="panel"><div class="lw-top"><input type="search" id="ipQ" placeholder="찾는 내용이나 회시번호를 적어 보세요. 예: 1년 계약직 연차, 근로기준정책과-1234" aria-label="유권해석 검색"><button type="button" class="primary" id="ipGo">검색</button></div>' +
      '<div class="gd-filters"><select id="ipSrc" aria-label="출처">' + opt('', '모든 출처') + Object.keys(D.sources).map(function (k) { return opt(D.sources[k].title, D.sources[k].title); }).join('') + '</select>' +
      '<select id="ipCat" aria-label="분야">' + opt('', '모든 분야') + Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; }).map(function (c) { return opt(c, c + ' (' + num(cats[c]) + ')'); }).join('') + '</select>' +
      '<select id="ipFrom" aria-label="회시일">' + opt('', '모든 날짜') + ['2024', '2020', '2015', '2010'].map(function (y) { return opt(y, y + '년부터'); }).join('') + '</select>' +
      '<span class="new-line" id="ipNew">' + NLRC_NEW.count([['판례·해석', D.items.filter(function (x) { return NLRC_NEW.is(x.at); }).length, '건']]) + '</span></div>' +
      '<div class="gd-get" id="ipGet" style="display:none"></div>' +
      '<div class="lw-hint">회시 당시 법령을 기준으로 한 해석이며, 폐지되거나 변경된 해석도 들어 있습니다. 인용하기 전에 현행 조문과 이후 판례·해석 변경을 확인하세요. 처음 화면에는 고용노동부 질의회시가 먼저 나오고, 법제처 해석은 「모든 출처」에서 골라 볼 수 있습니다. 원문: 법제처 국가법령정보센터 공개 자료</div>' +
      '</div><div id="ipOut"></div>';
    $('ipGo').addEventListener('click', run);
    $('ipQ').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
    ['ipSrc', 'ipCat', 'ipFrom'].forEach(function (id) { $(id).addEventListener('change', run); });
    $('ipOut').addEventListener('click', onCard);
    $('ipOut').addEventListener('change', function (e) { if (e.target.name !== 'ipSort') return; HOW = e.target.value; show(); $('ipOut').querySelector('input[name=ipSort]:checked').focus(); });
    run();
    if (ON) $('ipQ').focus();
  }
  var flat = function (s) { return String(s || '').toLowerCase().replace(/[\s\-‐‑–—_.,()]/g, ''); };
  function run() {
    var q = $('ipQ').value.trim(), f = { kind: $('ipSrc').value, cat: $('ipCat').value, from: $('ipFrom').value }, g = $('ipGet'), slots = [];
    var pass = function (r) { var x = r.x; return !(f.kind && x.d.kind !== f.kind || f.cat && x.d.cat !== f.cat || f.from && (x.u.x.date || '') < f.from); };
    if (q !== lastQ) HOW = q ? 'hit' : 'date'; lastQ = q;
    RE = null; g.style.display = 'none';
    if (!q) BASE = ALL.filter(pass);
    else {
      // 회시번호처럼 숫자가 든 말이 번호와 맞으면 그것부터 보여 줍니다
      var k = flat(q), no = /\d{2,}/.test(k) ? ALL.filter(function (r) { return pass(r) && r.x.u.x.no && flat(r.x.u.x.no).indexOf(k) >= 0; }) : [];
      if (no.length) BASE = no;
      else {
        var R = E.search(q, f); BASE = R.list.filter(pass); slots = R.slots || [];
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
    var first = !lastQ && HOW === 'date' && !$('ipSrc').value, moel = function (r) { return 'mbgu'.indexOf(r.x.u.x.s) >= 0; };
    if (first) LIST = LIST.filter(moel).concat(LIST.filter(function (r) { return !moel(r); }));
    if (!LIST.length) { $('ipOut').innerHTML = '<div class="lw-card lw-empty">맞는 유권해석이 없습니다. 말을 줄이거나 출처·분야·날짜 조건을 풀어 보세요.</div>'; return; }
    $('ipOut').innerHTML = P.sorter('ipSort', '회시일', HOW, !!lastQ, (lastQ ? '검색 결과 ' : '전체 ') + num(LIST.length) + '건' + (first ? ' · 고용노동부 질의회시부터' : '')) + '<div id="ipCards"></div>';
    P.split($('ipCards'), { list: function () { return LIST; }, row: row, pane: card });
  }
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
  function cite(x) { return [x.no, x.date && ymd(x.date)].filter(Boolean).join(', '); }
  function row(r) { var x = r.x.u.x; return '<span class="t">' + mk(x.title) + '</span><span class="c">' + (esc(cite(x)) || '회시번호·날짜 표시 없음') + (HOW === 'reg' ? window.NLRC_PREC.regDay(regAt(x)) : '') + NLRC_NEW.badge(x.at) + (x.w ? ' <i>주의</i>' : '') + '</span>'; }
  // 오른쪽에 먼저 보여 줄 대목(원문 그대로): 질의 앞부분과, 회시에서 찾은 말이 모인 곳. 찾은 말이 없으면 회시의 맺음 부분입니다.
  function brief(u, r) {
    var P = u.t.split(/\n(?=【)/), cut = function (t, n) { return t.length > n ? t.slice(0, n) + ' …' : t; };
    var q = P.filter(function (t) { return /^【질의/.test(t); })[0] || '', a = P.filter(function (t) { return /^【(회시|회답)/.test(t); })[0] || '';
    if (!a) q = '';
    var L = (a || u.t).split('\n').filter(function (t) { return t.trim(); }), head = /^【[^】]*】\s*$/.test(L[0]) ? L.shift() + '\n' : '', from = 0, body = L.join('\n');
    if (body.length > 700) {
      if (r.slots && r.slots.length) { var b = E.passage({ title: u.title, t: L.join('\n') }, r.slots); from = b.a; L = L.slice(b.a, b.z); }
      else {
        for (var i = L.length - 1; i > 0; i--) if (/^[^가-힣]*(따라서|그러므로|그렇다면|귀 질의|귀하의 질의|귀 문의)/.test(L[i])) { from = i; break; }
        if (!from) from = Math.max(0, L.length - 2);
        L = L.slice(from);
      }
      body = (from ? '… ' : '') + cut(L.join('\n'), 900);
    }
    return mk((q ? cut(q.trim(), 700) + '\n\n' : '') + head + body);
  }
  function card(r, n) {
    var u = r.x.u, x = u.x, s = D.sources[x.s];
    var h = '<div class="gd-card" data-n="' + n + '"><h3>' + mk(x.title) + '</h3><div class="gd-src"><b>' + (esc(cite(x)) || '회시번호·날짜 표시 없음') + '</b>' + NLRC_NEW.badge(x.at) + '</div><div class="gd-acts"><button type="button" data-act="open">전체 보기</button><button type="button" data-act="src" aria-expanded="false">원문출처</button><button type="button" data-act="copy">원문·출처 복사</button></div>' +
      window.NLRC_PREC.source([['출처', s.title], ['분야', x.cat], ['실린 자료', x.src]]);
    (x.w || []).forEach(function (i) {
      var k = I.cautions[i], a = [];
      if (k.url) a.push('<a href="' + esc(encodeURI(k.url)) + '" target="_blank" rel="noopener">판례 보기</a>');
      if (k.url2) a.push('<a href="' + esc(k.url2[1]) + '" target="_blank" rel="noopener">' + esc(k.url2[0]) + '</a>');
      if (k.law) a.push('<a href="#law=' + esc(k.law[0]) + '&amp;a=' + esc(k.law[1]) + '">현행 조문</a>');
      h += '<div class="gd-warn"><b>주의: ' + esc(k.id) + '</b><br>' + esc(k.note) + (a.length ? ' ' + a.join(' · ') : '') + '</div>';
    });
    h += '<div class="gd-tx cut">' + brief(u, r) + '</div>';
    var nt = [], am = (x.a || []).filter(function (a) { return a[2]; });
    if (x.v) nt.push('<span class="am">「' + x.v.map(function (id) { return esc((D.laws[id] || {}).name || id); }).join('」, 「') + '」 전부개정 전 해석</span>입니다. 조문 번호가 지금과 다를 수 있습니다.');
    if (am.length) nt.push('<span class="am">회시 뒤에 개정된 조문</span> ' + am.map(function (a) { return lawLink(a) + ' ' + ymd(a[2]); }).join(', '));
    if (r.also) nt.push('같은 회시 수록: ' + r.also.map(function (a) { return esc(a.d.title); }).join(', '));
    if (nt.length) h += '<div class="gd-note">' + nt.join('<br>') + '</div>';
    return h + '</div>';
  }
  function onCard(e) {
    if (e.target.closest('a')) return;
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act;
    if (act === 'src') return window.NLRC_PREC.toggleSource(b);
    var c = b.closest('.gd-card'), u = LIST[+c.dataset.n].x.u, x = u.x;
    if (act === 'copy') {
      navigator.clipboard.writeText(x.title + '\n\n' + u.t + '\n\n[출처] ' + D.sources[x.s].by + (cite(x) ? ', ' + cite(x) : '') + ' (' + D.sources[x.s].title + ')').then(function () { b.textContent = '복사했습니다'; }, function () { b.textContent = '복사하지 못했습니다'; });
      setTimeout(function () { b.textContent = '원문·출처 복사'; }, 1600);
      return;
    }
    var tx = c.querySelector('.gd-tx'), on = tx.classList.contains('cut');
    c.querySelector('[data-act=open]').textContent = on ? '접기' : '전체 보기';
    if (on) {
      c._cut = tx.innerHTML;
      var refs = (x.a || []).map(lawLink).filter(Boolean).join(', ');
      tx.innerHTML = mk(u.t) + (refs ? '\n\n<span class="gd-note">인용 조문(현행) ' + refs + '</span>' : '');
    } else tx.innerHTML = c._cut;
    tx.classList.toggle('cut', !on);
  }

  window.NLRC_INTERP = {
    show: function (on) { ON = on; w.style.display = on ? 'block' : 'none'; if (on) start(); },
    checkedAt: function () { return NOW === 'i' ? CHECKED : PANES[NOW].checked; },
    onCheckedAt: function (f) { onChecked = f; }
  };
})();
