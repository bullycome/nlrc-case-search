// 오늘 브리핑: 화면 오른쪽 가장자리의 「오늘 브리핑」에 마우스를 올리거나 누르면 전체공지(있으면)와 본인의 오늘 일정, 휴가, 최근 1주일 결재, 세부과제가 나옵니다.
// 로그인하면 뜨던 창은 없애고 메인화면(main.js)이 같은 내용을 더 자세히 보여 줍니다(노무사님 요청, 2027. 1. 2.). 내용은 구글 쪽(Office.gs 의 ofBrief_)이 본인 것만 골라 보냅니다.
(function () {
  'use strict';
  var M = function () { return window.NLRC_MEMBER; }, B = null, DOCS = null, OUTS = null, NOTES = [], got = 0, bad = '', side = null, tab = null, job = null, line = Promise.resolve(), timer = 0, pin = false, KEEP = 60e3, WATCH = [];
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var flat = function (s) { return String(s || '').replace(/\s/g, ''); };
  function today() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  function md(s) { return +s.slice(5, 7) + '월 ' + +s.slice(8, 10) + '일 ' + '일월화수목금토'[new Date(s + 'T00:00:00Z').getUTCDay()] + '요일'; }
  function notes() { NOTES = window.NLRC_NEWS ? window.NLRC_NEWS.pops() : []; }

  /* ---------- 불러오기 ---------- */
  function load() {
    if (job) return job;
    // 결재 내역은 결재/승인 탭과 같은 요청으로 받습니다. 막힌 회원이거나 받지 못하면 그 칸만 나오지 않습니다
    var ask = function () { var docs = window.NLRC_PERM.ok('approve') ? M().office({ act: 'docs' }).catch(function () { return null; }) : Promise.resolve(null); return line.then(function () { return Promise.all([M().office({ act: 'brief' }), docs]); }); };
    var s = M().start && M().start();                          // 로그인 답에 함께 온 것이 있으면 그것을 씁니다
    job = (s ? s.then(function (x) { if (!x) return ask(); OUTS = x.outs; return [x.brief, x.docs]; }) : ask()).then(function (a) { B = a[0]; DOCS = a[1]; got = Date.now(); bad = ''; if (B.same && window.NLRC_OFFICE && window.NLRC_OFFICE.same) window.NLRC_OFFICE.same(B.same); }, function (e) { bad = /알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 볼 수 있습니다.' : e.message; throw e; });
    var end = function () { job = null; notes(); draw(); }; job.then(end, end); return job;
  }
  function again() { if (window.NLRC_NEWS) window.NLRC_NEWS.again().catch(function () { }); var p = load(); draw(); p.catch(function () { }); }

  /* ---------- 내용 ---------- */
  function outs() {
    if (!B.outs) return '';
    return '<h4>일정</h4>' + (B.outs.length ? '<ol class="br-o">' + B.outs.map(function (x) {
      var t = x.time.split('~'), mate = [x.name].concat(x.mates.split(',')).map(function (s) { return s.trim(); }).filter(function (s) { return s && flat(s) !== flat(B.name); });
      return '<li><b>' + esc(t[0]) + '</b><div' + (x.room ? ' class="room"' : '') + '><strong>' + esc(x.room ? x.room + ' 예약' : x.place + ' 외근') + '</strong><span>' + esc([t[1] ? t[1] + '까지' : '', mate.length ? mate.map(function (s) { return s + ' 님'; }).join(', ') + ' 함께' : '', x.memo].filter(Boolean).join(', ')) + '</span></div></li>';
    }).join('') + '</ol>' : '<p class="br-no">오늘은 등록된 외근이나 회의실 예약이 없습니다.</p>');
  }
  function leave() {
    if (!B.mine) return '';
    var span = function (d) { return md(d.from) + (d.to !== d.from ? '부터 ' + md(d.to) + '까지' : ''); };
    return '<h4>휴가</h4>' + (B.mine.length ? '<ul class="br-v">' + B.mine.map(function (d) { return '<li>' + (d.from <= B.day ? '<b>오늘 휴가입니다.</b> ' : '') + esc(span(d)) + ' ' + esc(d.kind) + ' <em class="' + (d.st === '승인' ? 'ok' : '') + '">' + (d.st === '승인' ? '승인' : '결재 중') + '</em></li>'; }).join('') + '</ul>' : '<p class="br-no">예정된 본인 휴가가 없습니다.</p>') +
      (B.off.length ? '<p class="br-off">오늘 휴가: ' + B.off.map(function (x) { return esc(x.name) + ' 님' + (x.half ? '(' + x.half + ')' : ''); }).join(', ') + '</p>' : '');
  }
  // 최근 1주일 안에 올렸거나 결재된 본인 문서, 본인이 결재한 문서. 본인 차례인 문서는 오래된 것도 모두 셉니다
  function docs() {
    if (!DOCS || !B) return null;
    var cut = new Date(Date.parse(B.day) - 7 * 864e5).toISOString().slice(0, 10), late = function (t) { return !!t && t.slice(0, 10) >= cut; }, me = function (d) { return d.steps.filter(function (s) { return s.res && flat(s.name) === flat(B.name); }).pop(); };
    return { all: DOCS.mine, wait: DOCS.wait, me: me, mine: DOCS.mine.filter(function (d) { return late(d.at) || d.steps.some(function (s) { return s.res && late(s.at); }); }), done: DOCS.done.filter(function (d) { var s = me(d); return !!s && late(s.at); }) };
  }
  function appr() {
    var X = docs(); if (!X) return ''; var mine = X.mine, done = X.done, me = X.me, sd = function (s) { return +s.slice(5, 7) + '.\u00a0' + +s.slice(8, 10) + '.'; };
    var what = function (d) { return esc(d.kind) + ' ' + sd(d.from) + (d.to !== d.from ? '~' + sd(d.to) : ''); }, tag = function (t, c) { return '<em class="' + c + '">' + esc(t) + '</em>'; }, cls = { '승인': 'ok', '반려': 'no' };
    var rows = function (t, L, f) { return L.length ? '<h5>' + t + ' ' + L.length + '건</h5><ul class="br-v br-a">' + L.slice(0, 5).map(function (d) { return '<li>' + f(d) + '</li>'; }).join('') + (L.length > 5 ? '<li class="more">외 ' + (L.length - 5) + '건</li>' : '') + '</ul>' : ''; };
    var list = (X.wait.length ? rows('결재를 기다리는 문서', X.wait, function (d) { return esc(d.name) + ' 님 ' + what(d); }) : '') +
      rows('올린 결재', mine, function (d) { var s = d.steps[d.cur]; return what(d) + ' ' + (d.st === '진행' ? tag('결재 중' + (s ? '(' + s.name + ' 님 차례)' : ''), '') : tag(d.st, cls[d.st] || '')); }) +
      rows('결재한 문서', done, function (d) { var s = me(d); return esc(d.name) + ' 님 ' + what(d) + ' ' + tag(sd(s.at) + ' ' + s.res, cls[s.res] || ''); });
    // 처음에는 건수만 보이고 「자세히」를 눌러야 문서가 나옵니다(노무사님 요청, 2027. 1. 2.)
    var sum = [X.wait.length ? '<b>기다리는 문서 ' + X.wait.length + '건</b>' : '', mine.length ? '올린 결재 ' + mine.length + '건' : '', done.length ? '결재한 문서 ' + done.length + '건' : ''].filter(Boolean).join(', ');
    return '<h4>결재 <small>최근 1주일</small></h4>' + (list ? '<p class="br-sm">' + sum + '</p><details data-op="docs"' + (OPEN.docs ? ' open' : '') + '><summary data-br="sdocs">자세히</summary>' + list + '<button type="button" data-br="docs">결재/승인 열기</button></details>' : '<p class="br-no">올리거나 결재한 문서가 없습니다.</p>');
  }
  function first(t) { return !!t.done || !!t.d && t.d <= B.day; }
  function group(pick) {
    return B.works.map(function (w) {
      var can = w.todo && window.NLRC_PERM.ok('work.add'), L = w.t.filter(pick).sort(function (a, b) { return !a.done === !b.done ? (a.d || '9') < (b.d || '9') ? -1 : (a.d || '9') > (b.d || '9') ? 1 : 0 : a.done ? 1 : -1; });
      return !L.length ? '' : '<div class="br-w"><b>' + esc(w.title) + '</b>' + (w.co ? '<small>' + esc(w.co) + '</small>' : '') + L.map(function (t) { var d = window.NLRC_WORK.due(t); return '<label class="tk-c' + (t.done ? ' on' : '') + '"><input type="checkbox" data-bt="' + esc(t.id) + '" data-w="' + esc(w.id) + '"' + (t.done ? ' checked' : '') + (can ? '' : ' disabled') + '><span>' + esc(t.t) + '</span><em class="' + d[0] + '">' + d[1] + '</em></label>'; }).join('') + '</div>';
    }).join('');
  }
  function todo() {
    if (!B.works) return ''; var all = [].concat.apply([], B.works.map(function (w) { return w.t; })), n = all.filter(function (t) { return !t.done && first(t); }).length, rest = all.filter(function (t) { return !first(t); }).length;
    return '<h4>세부과제 <small>' + (n ? '오늘까지 마칠 것 ' + n + '개' : all.some(first) ? '오늘 것을 모두 마쳤습니다' : '') + '</small></h4>' + (group(first) || '<p class="br-no">' + (rest ? '오늘까지 마칠 세부과제가 없습니다.' : '남은 세부과제가 없습니다. 업무 현황에서 업무마다 등록할 수 있습니다.') + '</p>') +
      (rest ? '<details data-op="todo"' + (OPEN.todo ? ' open' : '') + '><summary data-br="stodo">그 밖의 세부과제 ' + rest + '개</summary>' + group(function (t) { return !first(t); }) + '</details>' : '');
  }
  var OPEN = {};                                               // 펼쳐 둔 곳
  function html() {
    var n = NOTES.length ? '<div class="br-n">' + NOTES.map(function (x) { return '<div><b>전체공지</b><p>' + esc(x.text) + '</p></div>'; }).join('') + '</div>' : '';
    var top = '<div class="br-t"><span>' + (B && M().me() ? M().hello(B.name) + '<i>' + esc(md(B.day)) + '</i>' : '') + '</span><small role="status">' + (job ? '불러오는 중입니다.' : bad ? esc(bad) : B ? B.at.slice(11, 16) + ' 기준' : '') + '</small><button type="button" data-br="again"' + (job ? ' disabled' : '') + '>새로고침</button></div>';
    if (!B) return top + n;
    var l = outs() + leave(), r = todo() + appr();
    return top + n + '<div class="br-g' + (l && r ? '' : ' one') + '">' + (l ? '<section>' + l + '</section>' : '') + (r ? '<section>' + r + '</section>' : '') + '</div>';
  }
  function draw() {
    WATCH.forEach(function (f) { f(); });
    [side && side.querySelector('.br')].forEach(function (el) {
      if (!el) return; var f = document.activeElement, k = f && el.contains(f) ? f.dataset.bt ? '[data-bt="' + f.dataset.bt + '"]' : f.dataset.br ? '[data-br="' + f.dataset.br + '"]' : '' : '', y = el.scrollTop;
      el.innerHTML = html(); el.scrollTop = y; if (k && (f = el.querySelector(k))) f.focus({ preventScroll: true });
    });
  }

  /* ---------- 체크 ---------- */
  function check(c) {
    var w = B.works.filter(function (x) { return x.id === c.dataset.w; })[0], t = w.t.filter(function (x) { return x.id === c.dataset.bt; })[0], on = c.checked, was = t.done;
    t.done = on ? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) : ''; bad = ''; draw();
    var p = line.then(function () { return M().office({ act: 'worktask', do: 'check', task: t.id, on: on }); }); line = p.catch(function () { });
    p.then(function (d) { document.dispatchEvent(new CustomEvent('nlrc-todo', { detail: { from: 'brief', work: w.id, task: d.task } })); }, function (e) { if (!!t.done === on) t.done = was; bad = '저장하지 못했습니다. ' + e.message; draw(); });
  }
  function wire(el) {
    el.addEventListener('change', function (e) { if (e.target.dataset.bt) check(e.target); });
    el.addEventListener('click', function (e) { if (e.target.closest('[data-br=again]')) again();
      if (e.target.closest('[data-br=docs]')) { hide(); var b = document.querySelector('#sideNav [data-mode=approve]'); if (b) b.click(); } });
    el.addEventListener('toggle', function (e) { if (e.target.tagName === 'DETAILS') OPEN[e.target.dataset.op] = e.target.open; }, true);
  }

  /* ---------- 오른쪽 가장자리 ---------- */
  function edge() {
    if (tab) return;
    tab = document.createElement('button'); tab.type = 'button'; tab.id = 'brTab'; tab.textContent = '오늘 브리핑'; tab.setAttribute('aria-expanded', 'false'); tab.setAttribute('aria-controls', 'brSide');
    side = document.createElement('aside'); side.id = 'brSide'; side.hidden = true; side.setAttribute('aria-label', '오늘 브리핑'); side.innerHTML = '<div class="br-h"><b>오늘 브리핑</b><button type="button" aria-label="닫기">×</button></div><div class="br" data-private></div>';
    document.body.appendChild(tab); document.body.appendChild(side); wire(side);
    var wait = function (fn, ms) { clearTimeout(timer); timer = setTimeout(fn, ms); }, mouse = function (fn) { return function (e) { if (e.pointerType === 'mouse') fn(); }; };
    var away = mouse(function () { wait(function () { if (!pin) hide(); }, 450); });
    tab.addEventListener('pointerenter', mouse(function () { wait(reveal, 180); })); tab.addEventListener('pointerleave', away);
    side.addEventListener('pointerenter', function () { clearTimeout(timer); }); side.addEventListener('pointerleave', away);
    // 누르면 마우스가 벗어나도 닫히지 않습니다
    tab.addEventListener('click', function () { clearTimeout(timer); if (!side.hidden && pin) return hide(); pin = true; reveal(); }); side.addEventListener('click', function (e) { if (e.target.closest('.br-h button')) hide(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !side.hidden && !document.querySelector('dialog[open]')) hide(); });
    document.addEventListener('pointerdown', function (e) { if (!side.hidden && !side.contains(e.target) && e.target !== tab) hide(); });
  }
  function reveal() { if (!M().me()) return; side.hidden = false; tab.setAttribute('aria-expanded', 'true'); notes(); if (Date.now() - got > KEEP || B && B.day !== today()) load().catch(function () { }); draw(); }
  function hide() { clearTimeout(timer); pin = false; if (side.contains(document.activeElement)) tab.focus(); side.hidden = true; tab.setAttribute('aria-expanded', 'false'); }

  // 업무 현황에서 세부과제를 바꾸면 다음에 열 때 새로 읽고, 열려 있으면 바로 새로 읽습니다
  document.addEventListener('nlrc-todo', function (e) { if (e.detail && e.detail.from === 'brief') return; got = 0; if (side && !side.hidden || window.NLRC_MAIN && window.NLRC_MAIN.shown()) load().catch(function () { }); });
  document.addEventListener('nlrc-outs', function () { got = 0; if (side && !side.hidden) load().catch(function () { }); });
  document.addEventListener('nlrc-news', function () { notes(); draw(); }); document.addEventListener('nlrc-login', edge);
  // 메인화면(main.js)이 같은 내용을 씁니다. load 는 1분 안에 받은 것이 있으면 다시 받지 않습니다
  window.NLRC_BRIEF = { get: function () { return B; }, outs: function () { var o = OUTS; OUTS = null; return o; }, state: function () { return { job: !!job, bad: bad }; }, docs: docs, group: group, wire: wire, on: function (f) { WATCH.push(f); },
    load: function (force) { return !job && !force && B && B.day === today() && Date.now() - got < KEEP ? Promise.resolve() : load(); } };
})();
