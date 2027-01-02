// 메인화면: 로그인하면 처음 열리는 탭입니다. 위쪽은 사무실 영상과 인사말, 아래쪽은 본인의 이번 주 일정, 세부과제, 결재, 휴가입니다.
// 내용은 brief.js 가 받아 온 것(오른쪽 「오늘 브리핑」과 같은 것)과 업무 일정의 달별 목록(office 의 outs)으로 만듭니다. 탭을 바꾸는 일은 laws.js 가 합니다.
(function () {
  'use strict';
  var B = window.NLRC_BRIEF, M = function () { return window.NLRC_MEMBER; }, P = window.NLRC_PERM; if (!B) return;
  // ▼ 상단 문구(번갈아 나옵니다)와 초록색으로 쓸 낱말, 배경 사진(main-bg/출처.md)
  // 문구에 새 글자를 넣으면 글꼴 파일(vendor/eastsea, 쓰는 글자만 담음)에도 그 글자를 넣어야 합니다. brief-test.mjs 가 확인합니다
  var WORDS = ['인간존중의 노사문화를 추구하는 홍익노무법인', '국내 최고, 메이저 노동법률 전문가집단 홍익노무법인'], GREEN = /^홍익노무법인/, GAP = 65, REST = 3600;
  var SCENE = [['hall', '넓은 사무실'], ['room', '창가 회의실'], ['office', '업무 공간']], STAY = 11000;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var flat = function (s) { return String(s || '').replace(/\s/g, ''); }, DAY = 864e5, plus = function (d, n) { return new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10); };
  var dow = function (d) { return (new Date(d).getUTCDay() + 6) % 7; }, sd = function (d) { return +d.slice(5, 7) + '월 ' + +d.slice(8, 10) + '일'; }, yo = function (d) { return '월화수목금토일'[dow(d)] + '요일'; };
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var shown = false, w = null, line = null, MON = {}, week = 0, wbad = '';
  var HOUSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.6V20h13V9.6"/><path d="M10 20v-5.5h4V20"/></svg>';

  /* ---------- 상단 문구: 왼쪽부터 글자가 차례로 나타납니다. 글자마다 움직이면 화면이 느려지므로, 흰 막 하나가 왼쪽에서 오른쪽으로 걷힙니다 ---------- */
  var say = (function () {
    var t = 0;
    return function (k, out) {
      clearTimeout(t); if (!shown) { line.textContent = ''; return; } var n = 0;
      n = WORDS[k].length; line.innerHTML = '<span aria-hidden="true" class="ln' + (out ? ' x' : '') + '" style="--t:' + (out ? n * GAP * .6 : n * GAP) + 'ms">' + WORDS[k].split(' ').map(function (x) { return '<span class="wd' + (GREEN.test(x) ? ' g' : '') + '">' + esc(x) + '</span>'; }).join(' ') + '</span>';
      var next = (k + 1) % WORDS.length; t = setTimeout(function () { if (out || still) say(next); else say(k, true); }, out ? n * GAP + 800 : n * GAP + 900 + REST);
    };
  })();

  /* ---------- 상단 사진: 하얗게 밝아졌다가 다음 장면이 나옵니다 ---------- */
  var S = [], cur = 0, t1 = 0, t2 = 0, stop = still;
  function hero() {
    var h = w.querySelector('.mn-h'), c = w.querySelector('.mn-c');
    h.insertAdjacentHTML('afterbegin', SCENE.map(function (s, i) { return '<div class="mn-s" aria-hidden="true"></div>'; }).join('') + '<div class="mn-v"></div>'); S = [].slice.call(h.querySelectorAll('.mn-s'));
    c.innerHTML = SCENE.map(function (s, i) { return '<button type="button" data-i="' + i + '" title="' + s[1] + '" aria-label="배경 사진: ' + s[1] + '"><i></i></button>'; }).join('') + '<button type="button" data-i="p"></button>';
    c.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (b.dataset.i === 'p') { stop = !stop; run(); } else go(+b.dataset.i); });
    document.addEventListener('visibilitychange', run);
    // 화면에서 벗어나거나 다른 창을 쓰는 동안에는 움직임을 멈춥니다
    if (window.IntersectionObserver) new IntersectionObserver(function (e) { h.classList.toggle('far', !e[e.length - 1].isIntersecting); }).observe(h);
  }
  // 사진은 다 받고 풀린 뒤에만 화면에 붙입니다. 받지 못한 사진은 물음표로 보이지 않게 아예 붙이지 않고 건너뜁니다. 파일 이름을 바꿔도 옛 화면이 찾는 옛 파일은 지우지 않습니다
  function pic(i) {
    var s = S[i]; if (s.job) return s.job;
    return s.job = new Promise(function (ok) {
      var m = new Image(); m.alt = ''; m.decoding = 'async';
      m.onload = function () { var put = function () { if (!s.firstChild) s.appendChild(m); ok(true); }; if (m.decode) m.decode().then(put, put); else put(); };
      m.onerror = function () { s.job = null; ok(false); }; m.src = 'main-bg/' + SCENE[i][0] + '.jpg';
    });
  }
  // 세 사진이 모두 같은 방향, 같은 속도로 아주 천천히 흐릅니다(main.css 의 mn-p). 하얗게 덮인 동안에만 다음 사진으로 바꿉니다
  function run() {
    var on = shown && !document.hidden && me(); clearTimeout(t1); if (!S.length) return; w.querySelector('.mn-h').classList.toggle('hold', stop);
    w.querySelectorAll('.mn-c button').forEach(function (b) { if (b.dataset.i !== 'p') return b.setAttribute('aria-pressed', +b.dataset.i === cur); b.title = stop ? '배경 사진 움직이기' : '배경 사진 멈춤'; b.setAttribute('aria-label', b.title); b.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="' + (stop ? 'M4 2l10 6-10 6z' : 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z') + '"/></svg>'; });
    if (on && !S[cur].classList.contains('on')) pic(cur).then(function (y) { if (y) S[cur].classList.add('on'); });
    if (on && !stop) t1 = setTimeout(function () { pic((cur + 1) % S.length).then(function (y) { if (y) go((cur + 1) % S.length); else { var n = (cur + 2) % S.length; pic(n).then(function (z) { if (z && n !== cur) go(n); else run(); }); } }); }, STAY);
  }
  function go(i) {
    clearTimeout(t1); clearTimeout(t2); var veil = w.querySelector('.mn-v');
    pic(i).then(function (y) {
      if (!y) return run(); veil.classList.add('on'); clearTimeout(t2);
      t2 = setTimeout(function () { S.forEach(function (s, j) { s.classList.toggle('on', j === i); }); cur = i; veil.classList.remove('on'); run(); }, still ? 0 : 1050);
    });
  }

  /* ---------- 이번 주 일정 ---------- */
  function days() { var d = plus(B.get().day, week * 7 - dow(B.get().day)); return [0, 1, 2, 3, 4, 5, 6].map(function (n) { return plus(d, n); }); }
  // 한 주가 두 달에 걸치면 두 달을 받습니다. 구글 쪽은 그 달의 모든 일정을 보내므로(업무 일정 탭과 같음) 본인 것만 고릅니다
  function months(force) {
    var b = B.get(); if (!b || !b.outs) return; var D = days();
    [D[0], D[6]].map(function (d) { return d.slice(0, 7); }).filter(function (m, i, a) { return a.indexOf(m) === i; }).forEach(function (m) {
      if (MON[m] && (MON[m].job || !force)) return; var o = MON[m] = { items: (MON[m] || {}).items, job: true };
      M().office({ act: 'outs', ym: m }).then(function (r) { o.items = r.items; wbad = ''; }, function (e) { wbad = e.message; }).then(function () { o.job = false; if (!o.items) delete MON[m]; draw(); });
    });
  }
  function mine(x) { return [x.name].concat(String(x.mates || '').split(',')).some(function (n) { return flat(n) === flat(B.get().name); }); }
  function cal() {
    var b = B.get(), d = B.docs(); if (!b.outs && !b.mine) return '';
    var D = days(), L = (d ? d.all : b.mine || []).filter(function (x) { return x.st === '승인' || x.st === '진행'; }), wait = b.outs && D.some(function (x) { var m = MON[x.slice(0, 7)]; return !m || !m.items; });
    var col = D.map(function (day) {
      var o = b.outs && MON[day.slice(0, 7)] && MON[day.slice(0, 7)].items || [], work = dow(day) < 5;
      var ev = (b.mine && work ? L.filter(function (x) { return x.from <= day && x.to >= day; }).map(function (x) { return '<div class="ev v"><strong>' + esc(x.kind) + '</strong><small>' + (x.st === '승인' ? '승인' : '결재 중') + '</small></div>'; }) : []).concat(
        o.filter(function (x) { return x.day === day && mine(x); }).sort(function (a, c) { return a.time < c.time ? -1 : 1; }).map(function (x) {
          var mate = [x.name].concat(String(x.mates || '').split(',')).map(function (s) { return s.trim(); }).filter(function (s) { return s && flat(s) !== flat(b.name); });
          return '<div class="ev' + (x.room ? ' r' : '') + '"><time>' + esc(x.time) + '</time><strong>' + esc(x.room ? x.room + ' 예약' : x.place + ' 외근') + '</strong>' + (mate.length || x.memo ? '<small>' + esc([mate.length ? mate.map(function (s) { return s + ' 님'; }).join(', ') + ' 함께' : '', x.memo].filter(Boolean).join(', ')) + '</small>' : '') + '</div>';
        }));
      return !work && !ev.length && day !== b.day ? '' : '<div class="day' + (day === b.day ? ' now' : day < b.day ? ' old' : '') + '"><b>' + +day.slice(8, 10) + '일 ' + yo(day) + (day === b.day ? '(오늘)' : '') + '</b>' + (ev.join('') || '<span>' + (wait ? '불러오는 중입니다.' : '일정이 없습니다.') + '</span>') + '</div>';
    }).filter(Boolean);
    var T = week === 0 ? '이번 주 일정' : week === 1 ? '다음 주 일정' : week === -1 ? '지난주 일정' : sd(D[0]) + ' 주 일정';
    return head(T, wbad ? esc('일정을 불러오지 못했습니다. ' + wbad) : sd(D[0]) + '부터 ' + sd(D[6]) + '까지', P.ok('outing') ? ['outing', '업무 일정 열기'] : null, '<span class="mv"><button type="button" data-mn="w-1" aria-label="앞 주">‹</button><button type="button" data-mn="w1" aria-label="다음 주">›</button></span>') + '<div class="mn-w" style="--n:' + col.length + '">' + col.join('') + '</div>';
  }

  /* ---------- 나머지 ---------- */
  function head(t, s, go, more) { return '<div class="hd"><h3>' + t + '</h3>' + (more || '') + '<small>' + s + '</small>' + (go ? '<button type="button" data-go="' + go[0] + '">' + go[1] + '</button>' : '') + '</div>'; }
  function first() { var n = 0; (B.get().works || []).forEach(function (x) { n += x.t.filter(function (t) { return !t.done && t.d && t.d <= B.get().day; }).length; }); return n; }
  function todo() {
    if (!B.get().works) return ''; var n = first(), h = B.group(function () { return true; });
    return '<section>' + head('세부과제', n ? '오늘까지 마칠 것 ' + n + '개' : h ? '오늘까지 마칠 것이 없습니다.' : '', P.ok('work') ? ['work', '업무 현황 열기'] : null) + '<div class="ls">' + (h || '<p class="no">남은 세부과제가 없습니다. 업무 현황에서 업무마다 등록할 수 있습니다.</p>') + '</div></section>';
  }
  function appr() {
    var d = B.docs(); if (!d) return ''; var cls = { '승인': 'ok', '반려': 'no' }, span = function (x) { return sd(x.from) + (x.to !== x.from ? '부터 ' + sd(x.to) + '까지' : ''); }, MAX = 6;
    var li = function (t, s, r) { return '<li><div><strong>' + esc(t) + '</strong><small>' + esc(s) + '</small></div>' + r + '</li>'; }, em = function (t, c) { return '<em class="' + (c || '') + '">' + esc(t) + '</em>'; };
    var L = d.wait.map(function (x) { return li(x.name + ' 님 ' + x.kind, span(x) + (x.at ? ', ' + sd(x.at) + '에 올림' : ''), '<button type="button" class="primary" data-go="approve">결재하기</button>'); }).concat(
      d.mine.map(function (x) { var s = x.steps[x.cur]; return li('내 ' + x.kind, span(x) + (x.st === '진행' && s ? ', ' + s.name + ' 님 차례' : ''), x.st === '진행' ? em('결재 중', 'now') : em(x.st, cls[x.st])); }),
      d.done.map(function (x) { var s = d.me(x); return li(x.name + ' 님 ' + x.kind, sd(s.at) + '에 본인이 결재', em(s.res, cls[s.res])); }));
    return '<section>' + head('결재', '최근 1주일', P.ok('approve') ? ['approve', '결재/승인 열기'] : null) + '<ul class="ls ap">' + (L.slice(0, MAX).join('') + (L.length > MAX ? '<li class="no">외 ' + (L.length - MAX) + '건은 결재/승인에서 볼 수 있습니다.</li>' : '') || '<li class="no">올리거나 결재한 문서가 없습니다.</li>') + '</ul></section>';
  }
  function leave() {
    var b = B.get(); if (!b.mine) return ''; var span = function (d) { return sd(d.from) + (d.to !== d.from ? '부터 ' + sd(d.to) + '까지' : ' ' + yo(d.from)); };
    return '<section>' + head(b.crew ? '내 휴가' : '휴가', '', P.ok('leave') ? ['leave', '휴가 등 신청'] : null) + '<ul class="ls lv">' + (b.mine.map(function (d) { return '<li><span>' + (d.from <= b.day ? '<b>오늘 휴가입니다.</b> ' : '') + esc(span(d) + ' ' + d.kind) + '</span><em class="' + (d.st === '승인' ? 'ok' : 'now') + '">' + (d.st === '승인' ? '승인' : '결재 중') + '</em></li>'; }).join('') || '<li class="no">예정된 본인 휴가가 없습니다.</li>') + '</ul>' +
      (b.off.length && !(b.crew && b.crew.all) ? '<p class="off"><b>오늘 휴가</b>' + b.off.map(function (x) { return esc(x.name) + ' 님' + (x.half ? '(' + x.half + ')' : ''); }).join(', ') + '</p>' : '') + '</section>';
  }
  // 구성원 휴가 현황: 팀장·선임팀장은 자기 팀, 관리자는 모두. 이번 주부터 2주를 평일만 그리고, 그 뒤 4주는 글로 적습니다
  function crew() {
    var b = B.get(), c = b.crew; if (!c) return ''; var D = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].map(function (n) { return plus(c.from, n); }), end = plus(c.from, 13), on = function (x, d) { return x.from <= d && x.to >= d; }, half = function (x) { return x.half ? '(' + x.half + ')' : ''; };
    var near = c.items.filter(function (x) { return D.some(function (d) { return on(x, d); }); }), later = c.items.filter(function (x) { return x.from > end; }).sort(function (a, e) { return a.from < e.from ? -1 : 1; }), who = {};
    near.forEach(function (x) { var k = x.team + '|' + x.name; (who[k] = who[k] || { name: x.name, team: x.team, L: [] }).L.push(x); });
    var P1 = Object.keys(who).sort(function (a, e) { return a.localeCompare(e, 'ko'); }).map(function (k) { return who[k]; }), cnt = function (f) { var o = {}; c.items.filter(f).forEach(function (x) { o[x.team + '|' + x.name] = 1; }); return Object.keys(o).length; };
    var now = cnt(function (x) { return x.st === '승인' && on(x, b.day); }), wk = cnt(function (x) { return x.st === '승인' && D.slice(0, 5).some(function (d) { return on(x, d); }); }), job = c.items.filter(function (x) { return x.st === '진행'; }).length;
    var span = function (x) { return sd(x.from) + (x.to !== x.from ? '부터 ' + sd(x.to) + '까지' : ''); };
    var cell = function (p, d, i) { var L = p.L.filter(function (x) { return on(x, d); }), x = L.filter(function (y) { return y.st === '승인'; })[0] || L[0]; return '<td class="' + (d === b.day ? 'now' : '') + (i === 5 ? ' nx' : '') + '">' + (x ? '<span class="' + (x.st === '승인' ? 'ok' : 'wait') + '" title="' + esc(p.name + ' 님 ' + span(x) + half(x) + (x.st === '승인' ? '' : ', 결재 중')) + '">' + (x.half || (x.st === '승인' ? '휴가' : '결재 중')) + '</span>' : '') + '</td>'; };
    return '<section class="cw">' + head('구성원 휴가 현황', esc(c.all ? '전체 ' + c.n + '명' : c.team + ' ' + c.n + '명')) + '<div class="cw-n"><span>오늘 휴가 <b>' + now + '명</b></span><span>이번 주 휴가 <b>' + wk + '명</b></span><span>결재 중 <b>' + job + '건</b></span></div>' +
      (P1.length ? '<div class="cw-s" tabindex="0" role="group" aria-label="구성원 휴가 표"><table><thead><tr><th rowspan="2">이름</th><th colspan="5">이번 주</th><th colspan="5" class="nx">다음 주</th></tr><tr>' + D.map(function (d, i) { return '<th class="' + (d === b.day ? 'now' : '') + (i === 5 ? ' nx' : '') + '">' + +d.slice(5, 7) + '. ' + +d.slice(8, 10) + '. ' + '월화수목금토일'[dow(d)] + '</th>'; }).join('') + '</tr></thead><tbody>' +
        P1.map(function (p) { return '<tr><th scope="row">' + esc(p.name) + (c.all && p.team ? ' <small>' + esc(p.team) + '</small>' : '') + '</th>' + D.map(function (d, i) { return cell(p, d, i); }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '<p class="no">이번 주와 다음 주에 휴가인 구성원이 없습니다.</p>') +
      (later.length ? '<p class="cw-l"><b>그 뒤 4주</b>' + later.slice(0, 12).map(function (x) { return '<span>' + esc(x.name) + ' 님 ' + span(x) + half(x) + (x.st === '승인' ? '' : ' <em class="now">결재 중</em>') + '</span>'; }).join('') + (later.length > 12 ? '<span>외 ' + (later.length - 12) + '건</span>' : '') + '</p>' : '') + '</section>';
  }
  function hi() {
    var b = B.get(), me = M().me(), L = [], n; if (!me) return ''; var d = B.docs(), day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    if (b) {
      var a = []; if (b.outs) a.push(b.outs.length ? '일정이 <b>' + b.outs.length + '건</b> 있고' : '등록된 일정이 없고'); if (b.works) a.push((n = first()) ? '오늘까지 마칠 세부과제가 <b>' + n + '개</b> 남았습니다.' : '오늘까지 마칠 세부과제는 없습니다.'); else if (a.length) a[0] = a[0].replace(/ 있고$/, ' 있습니다.').replace(/없고$/, '없습니다.');
      if (a.length) L.push((b.outs ? '오늘은 ' : '') + a.join(', ')); if (d && d.wait.length) L.push('결재를 기다리는 문서가 <b>' + d.wait.length + '건</b> 있습니다.');
    }
    return '<div class="d">' + sd(day) + ' ' + yo(day) + '</div><h2>' + M().hello(me.name) + '</h2><p>' + L.join('<br>') + '</p>';
  }
  // 읽지 않은 메시지가 있을 때만 깜빡이는 편지봉투. 한 방에서만 왔으면 누를 때 그 방이 바로 열립니다
  function mail() {
    var c = window.NLRC_CHAT, n = c && c.unread && P.ok('chat') ? c.unread() : { n: 0 }, e = w && w.querySelector('.mn-m'); if (!e) return; if (e.hidden = !n.n) return;
    e.dataset.room = n.rooms.length === 1 ? n.rooms[0].r : ''; e.querySelector('b').textContent = '새 메시지 ' + n.n + '개'; e.querySelector('small').textContent = n.rooms[0].t + (n.rooms[0].g ? '' : ' 님') + (n.rooms.length > 1 ? ' 등 ' + n.rooms.length + '곳' : '');
  }
  function draw() {
    if (!w || !shown || !me()) return; var b = B.get(), s = B.state(), f = document.activeElement, box = w.querySelector('.mn-b'), q = f && w.contains(f) ? f.dataset.bt ? '[data-bt="' + f.dataset.bt + '"]' : f.dataset.mn ? '[data-mn="' + f.dataset.mn + '"]' : '' : '';
    w.querySelector('.mn-i').innerHTML = hi(); w.querySelector('.mn-r span').textContent = s.job ? '불러오는 중입니다.' : s.bad || (b ? b.at.slice(11, 16) + ' 기준' : ''); w.querySelector('.mn-r button').disabled = s.job;
    var n = window.NLRC_NEWS ? window.NLRC_NEWS.pops() : []; w.querySelector('.mn-n').innerHTML = n.map(function (x) { return '<div><b>전체공지</b><p>' + esc(x.text) + '</p></div>'; }).join('');
    if (b) { var r = [todo(), appr(), leave()].filter(Boolean); box.innerHTML = cal() + crew() + '<div class="mn-g" data-n="' + r.length + '">' + r.join('') + '</div>'; } mail(); if (q && (f = w.querySelector(q))) f.focus({ preventScroll: true });
  }
  function me() { return M() && M().me(); }
  function fresh(force) { if (!me()) return; if (force) { MON = {}; months(); } B.load(force).then(function () { var o = B.outs(); Object.keys(o || {}).forEach(function (k) { MON[k] = { items: o[k], job: false }; }); months(); draw(); }, draw); draw(); }

  /* ---------- 탭 ---------- */
  function tab(m) { var b = document.querySelector('#sideNav [data-mode=' + m + ']'); if (b) b.click(); }
  function build() {
    var h = document.querySelector('header'), logo = h.querySelector('.logo'), b = document.createElement('button');
    b.type = 'button'; b.id = 'homeBtn'; b.title = '메인화면으로'; b.setAttribute('aria-label', b.title); b.innerHTML = HOUSE; logo.insertAdjacentElement('afterend', b); var home = function () { tab('main'); }; b.addEventListener('click', home); logo.addEventListener('click', home); logo.title = b.title;
    line = document.createElement('div'); line.id = 'mnLine'; line.setAttribute('role', 'img'); line.setAttribute('aria-label', WORDS.join('. ')); h.querySelector('.ttl').insertAdjacentElement('afterend', line);
    w = document.createElement('div'); w.className = 'wrap'; w.id = 'mainWrap'; w.dataset.private = ''; w.style.display = 'none';
    w.innerHTML = '<section class="mn-h" aria-label="인사말"><div class="mn-i"></div><div class="mn-c" role="group" aria-label="배경 영상"></div></section><div class="mn-t"><button type="button" class="mn-m" hidden><svg viewBox="0 0 46 38" aria-hidden="true"><rect x="2" y="4" width="42" height="30" rx="4" fill="#d32f2f"/><path d="M4 8l19 15L42 8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><span><b></b> <small></small></span></button><div class="mn-r"><span role="status"></span><button type="button">새로고침</button></div></div><div class="mn-n"></div><div class="mn-b br"></div>';
    document.querySelector('body > .wrap').insertAdjacentElement('beforebegin', w); B.wire(w);
    w.addEventListener('click', function (e) {
      var x = e.target.closest('button'); if (!x) return; if (x.dataset.go) tab(x.dataset.go); else if (x.dataset.mn) { week += +x.dataset.mn.slice(1); wbad = ''; months(); draw(); }
      else if (x.classList.contains('mn-m')) { if (x.dataset.room) window.NLRC_CHAT.go(x.dataset.room); else tab('chat'); } else if (x.closest('.mn-r')) { if (window.NLRC_NEWS) window.NLRC_NEWS.again().catch(function () { }); fresh(true); }
    });
    // 왼쪽 「메인」 버튼의 높이를 상단 바와 똑같이 맞춥니다
    var fit = function () { document.documentElement.style.setProperty('--hd', h.getBoundingClientRect().height + 'px'); }; fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(h, { box: 'border-box' });
    B.on(draw); document.addEventListener('nlrc-outs', function () { MON = {}; if (shown) fresh(true); }); document.addEventListener('nlrc-news', draw); document.addEventListener('nlrc-unread', function () { if (shown) mail(); });
  }
  function show(on) {
    if (!w) build(); if (on === shown) return; shown = on; w.style.display = on ? '' : 'none'; document.body.classList.toggle('main-on', on);
    if (on && !S.length) hero(); say(0); run(); if (on) { week = 0; fresh(); months(true); }
  }
  // 로그인 화면이 다 뜨고 나면 첫 사진과 상단 글꼴을 미리 받아 두어, 로그인하자마자 보이게 합니다
  window.addEventListener('load', function () { setTimeout(function () { new Image().src = 'main-bg/' + SCENE[0][0] + '.jpg'; if (document.fonts) document.fonts.load("32px 'East Sea Dokdo'", '홍익').catch(function () { }); }, 1200); });
  // 주소가 #main 이면 로그인하기 전에 이미 열려 있으므로 로그인한 뒤에 채웁니다
  document.addEventListener('nlrc-login', function () { if (shown) { run(); fresh(); } });
  // 다른 창에서 일하다 돌아오면 새로 읽습니다(1분이 지났을 때만)
  document.addEventListener('visibilitychange', function () { if (shown && !document.hidden) fresh(); });
  window.NLRC_MAIN = { label: '메인화면', show: show, shown: function () { return shown; }, button: '<button type="button" class="sn-item sn-home" data-mode="main" title="메인화면"><span class="ic">' + HOUSE + '</span><span class="sn-s" aria-hidden="true">메인</span><span class="lb">메인화면<small>오늘 일정과 할 일</small></span></button>' };
})();
