// 오른쪽 위 「최종 업데이트」와 누르면 열리는 「업데이트 내역」. new.js, share.js 뒤에, laws.js 보다 먼저 불러야 합니다.
// 노무사님(관리자)이 직접 올린 것과 자동 업데이트를 함께, 올라온 날짜별로 보여 줍니다. 내역은 따로 적지 않고 갱신 도구가 남긴 기록에서 만듭니다.
//   행정해석: interp/status.json 의 log / 판례: prec/status.json 의 added / 자료 검색: guides/added.json / 사례: updates.json 의 「노동위원회 사례 N건 추가」
//   법령: laws/index.json·admrul.json 의 updatedAt / 노동이슈: issues/index.json 의 counts / 업무자료 공유: 공개한 시각
(function () {
  'use strict';
  var NAME = { interp: '행정해석, 판례 검색', 'case': '노동위원회 판정례', guide: '자료 검색', issue: '최근 노동이슈', law: '노동관계법령', share: '업무자료 공유' };
  var ROWS = [], EL = null, MODE = '', CHECK = '', ALL = false, OPEN = false, P = null;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var num = function (n) { return Number(n).toLocaleString('ko-KR'); };
  function get(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  // 한국시간 [날짜, 시각]. 날짜만 있는 기록은 시각이 빈칸입니다. 시간대가 없는 시각은 한국시간으로 봅니다
  function kst(v) {
    var m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(v || ''); if (!m) return ['', ''];
    if (!m[2] || !/(Z|[+-]\d{2}:\d{2})$/.test(v)) return [m[1], m[2] || ''];
    var k = new Date(Date.parse(v) + 9 * 3600e3).toISOString(); return [k.slice(0, 10), k.slice(11, 16)];
  }
  function day(d) { var p = d.split('-'); return p[0] + '. ' + +p[1] + '. ' + +p[2] + '.'; }
  function add(mode, at, mine, text) { var k = kst(at); if (k[0]) ROWS.push({ mode: mode, d: k[0], t: k[1], mine: mine, text: text }); }
  function tally(list, key) { var o = {}; (list || []).forEach(function (x) { var t = key(x); if (t) o[t] = (o[t] || 0) + 1; }); return o; }
  function each(o, f) { Object.keys(o || {}).forEach(function (k) { if (o[k]) f(k, o[k]); }); }

  function load() {
    return P = P || Promise.all(['interp/status.json', 'prec/status.json', 'guides/added.json', 'updates.json', 'laws/index.json', 'laws/admrul.json', 'issues/index.json'].map(get)).then(function (r) {
      ((r[0] || {}).log || []).forEach(function (x) { add('interp', x[0], x[1] === '직접', '행정해석 ' + num(x[2]) + '건'); });
      each(r[1], function (k, s) { each(s.added, function (d, n) { add('interp', d, false, s.title + ' ' + num(n) + '건'); }); });
      each(tally(Object.keys(r[2] || {}), function (k) { return r[2][k][0]; }), function (t, n) { add('guide', t, true, '매뉴얼·지침·질의회시집 등 자료 ' + num(n) + '종'); });
      ((r[3] || {}).items || []).forEach(function (x) { if (/^노동위원회 사례 [\d,]+건/.test(x.text)) add('case', x.date, false, x.text.replace(/ 추가$/, '')); });
      each(tally((r[4] || {}).laws, function (x) { return x.updatedAt; }), function (t, n) { add('law', t, false, '법령 ' + num(n) + '건 추가·개정 반영'); });
      each(tally((r[5] || {}).laws, function (x) { return x.updatedAt; }), function (t, n) { add('law', t, false, '훈령·예규·고시 ' + num(n) + '건 추가·개정 반영'); });
      var I = r[6] || {};
      each(I.counts, function (d, c) {
        var a = [c.topics && '뉴스 주제 ' + num(c.topics) + '건', c.moel && '고용노동부 보도자료 등 ' + num(c.moel) + '건'].filter(Boolean);
        if (a.length) add('issue', kst(I.dailyCheckedAt)[0] === d ? I.dailyCheckedAt : d, false, a.join(', '));
      });
      draw();
      var S = window.NLRC_SHARE; if (!S) return;
      return S.call({ t: 'list' }).then(function (d) {
        d.items.forEach(function (x) {
          var t = '공유 자료 「' + String(x.title).normalize('NFC') + '」';
          add('share', x.date, true, t);
          if (x.cat === S.ruling) { add('interp', x.date, true, '행정해석: ' + t); ROWS[ROWS.length - 1].twin = true; }   // 「전체」에서는 한 번만
        });
        draw();
      });
    }).catch(function () { });
  }
  var key = function (x) { return x.d + (x.t || '00:00'); };
  function mine(list) { return list.filter(function (x) { return x.mode === MODE; }); }
  function draw() {
    if (!EL) return;
    var L = mine(ROWS), c = kst(CHECK), top = L.reduce(function (a, x) { return !a || key(x) > key(a) ? x : a; }, null);
    if (c[0] && (!top || key({ d: c[0], t: c[1] }) > key(top))) top = { d: c[0], t: c[1] };
    if (!top || !NAME[MODE]) { EL.innerHTML = ''; OPEN = false; return; }
    EL.innerHTML = '<button type="button" id="hsBtn" aria-expanded="' + OPEN + '" aria-controls="hsBox" title="업데이트 내역 보기"><span class="k">최종 업데이트</span> <b>' + day(top.d) + (top.t ? ' ' + top.t : '') + '</b><i aria-hidden="true"></i></button>' + (OPEN ? box(c) : '');
  }
  function box(c) {
    var L = (ALL ? ROWS.filter(function (x) { return !x.twin; }) : mine(ROWS)).slice().sort(function (a, b) { return key(b).localeCompare(key(a)); }), h = '', d = '';
    L.forEach(function (x) {
      if (x.d !== d) { h += (d ? '</ul>' : '') + '<div class="d">' + day(d = x.d) + '</div><ul>'; }
      h += '<li><span class="g' + (x.mine ? ' m' : '') + '">' + (x.mine ? '직접 등록' : '자동') + '</span><span>' + (ALL ? '<em>' + esc(NAME[x.mode]) + '</em> ' : '') + esc(x.text) + (x.t ? ' <small>' + x.t + '</small>' : '') + '</span></li>';
    });
    var tab = function (all, t) { return '<button type="button" data-hs="' + (all ? 'all' : 'one') + '" aria-pressed="' + (ALL === all) + '">' + t + '</button>'; };
    return '<div id="hsBox" role="dialog" aria-label="업데이트 내역"><div class="h"><b>업데이트 내역</b>' + tab(false, '이 화면') + tab(true, '전체') + '<button type="button" class="x" data-hs="shut" aria-label="닫기">×</button></div>' +
      (c[0] && !ALL ? '<div class="c">자동 업데이트가 마지막으로 확인한 시각: ' + day(c[0]) + (c[1] ? ' ' + c[1] : '') + '</div>' : '') +
      '<div class="l">' + (h ? h + '</ul>' : '<div class="c">아직 기록이 없습니다.</div>') + '</div></div>';
  }
  function shut(focus) { if (!OPEN) return; OPEN = false; draw(); if (focus && document.getElementById('hsBtn')) document.getElementById('hsBtn').focus(); }
  document.addEventListener('click', function (e) {
    if (!EL) return;
    var b = e.target.closest('#hsBtn'), k = e.target.closest('[data-hs]');
    if (b) { OPEN = !OPEN; ALL = false; draw(); document.getElementById('hsBtn').focus(); }
    else if (k && k.dataset.hs === 'shut') shut(true);
    else if (k) { ALL = k.dataset.hs === 'all'; draw(); EL.querySelector('[data-hs=' + k.dataset.hs + ']').focus(); }
    else if (!e.target.closest('#hsBox')) shut();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(true); });

  // laws.js 가 화면을 바꿀 때마다 부릅니다. check: 자동 업데이트가 마지막으로 확인한 시각
  window.NLRC_HISTORY = { show: function (el, mode, check) { if (mode !== MODE) OPEN = false; EL = el; MODE = mode; CHECK = check; draw(); load(); } };
})();
