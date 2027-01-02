/* 아래쪽 뉴스 바(공지, 노동 기사 제목, 이용 베스트, 생일)와 팝업 공지, 관리자 창(공지사항, 열람 승인, 결재권자 설정. 시스템 관리자는 직책 지정과 의견서 열람 기준도)
 * 저장과 권한 확인은 tools/member/News.gs 가 합니다. 기사 제목은 최근 노동이슈의 issues/daily/<날짜>.json 에서 가져옵니다.
 * 이용 시간과 기능 횟수는 동의한 회원만 세어 보냅니다. 업무관리 탭(WORK)을 보며 조작한 시간만 셉니다. */
(function () {
  'use strict';
  var WORK = ['interp', 'case', 'guide', 'law', 'share', 'forms', 'opinion', 'qna', 'bully'], TICK = 15, IDLE = 5 * 60e3, SEND = 5 * 60e3, PX = 70;   // PX: 1초에 흐르는 거리
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var M = function () { return window.NLRC_MEMBER; }, D = null, ART = [], bar = null, sec = 0, n = 0, act = Date.now(), last = '', timers = false;
  var md = function (s) { return +s.slice(5, 7) + '월 ' + +s.slice(8, 10) + '일(' + '일월화수목금토'[new Date(s + 'T00:00:00Z').getUTCDay()] + ')'; };
  var names = function (a) { return a.map(function (x) { return x + ' 님'; }).join(', '); };
  function call(o) { return M().news(o); }
  function take(d) { D = d; draw(); return d; }

  /* ---------- 뉴스 바 ---------- */
  function items() {
    var L = [], add = function (k, t, h) { L.push('<span class="nw-i"><b class="' + k + '">' + { no: '공지', is: '노동이슈', be: '이용 베스트', bd: '생일' }[k] + '</b>' + (h ? '<a href="' + esc(h) + '" target="_blank" rel="noopener">' + esc(t) + '</a>' : esc(t)) + '</span>'); };
    D.notes.forEach(function (x) { if (!x.pop) add('no', x.text); });
    if (D.bday.length) add('bd', '오늘은 ' + names(D.bday) + '의 생일입니다. 축하합니다!');
    if (D.next.length) { var G = {}; D.next.forEach(function (x) { (G[x.day] = G[x.day] || []).push(x.name); }); add('bd', '다음 주 생일: ' + Object.keys(G).sort().map(function (d) { return md(d) + ' ' + names(G[d]); }).join(', ') + '. 미리 축하합니다!'); }
    [['day', '오늘'], ['week', '이번 주'], ['month', '이번 달']].forEach(function (p) { var b = D.best[p[0]]; if (b) add('be', p[1] + ' 1위 ' + b.name + ' 님'); });
    if (window.NLRC_PERM.ok('issue')) ART.forEach(function (x) { add('is', x.title + (x.press ? ' (' + x.press + ')' : ''), /^https:\/\//.test(x.url) ? x.url : ''); });
    return L.join('');
  }
  function draw() {
    if (!D) return; var h = items();
    if (!bar) {
      bar = document.createElement('section'); bar.id = 'nwBar'; bar.setAttribute('aria-label', '법인 소식');
      bar.innerHTML = '<strong>법인 소식</strong><div class="nw-v"><div class="nw-t"></div></div><button type="button" aria-pressed="false" aria-label="멈추기" title="멈추기">❚❚</button>';
      bar.querySelector('button').addEventListener('click', function () { var s = bar.classList.toggle('stop'); this.setAttribute('aria-pressed', s); this.title = s ? '다시 흐르기' : '멈추기'; this.setAttribute('aria-label', this.title); this.textContent = s ? '▶' : '❚❚'; });
      document.body.appendChild(bar); var rt = null; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { last = ''; draw(); }, 300); });
    }
    bar.hidden = !h; document.body.classList.toggle('has-news', !!h); if (!h || h === last) return; last = h;
    // 한 벌이 화면보다 짧으면 이어 붙여 채우고, 똑같은 것을 하나 더 두어 끊기지 않고 되풀이합니다
    var t = bar.querySelector('.nw-t'); t.innerHTML = '<div class="nw-c">' + h + '</div>'; var c = t.firstChild, w = c.offsetWidth, v = t.parentNode.offsetWidth, k = Math.max(1, Math.ceil(v / Math.max(w, 1)));
    for (var i = 1; i < k; i++) { var s = document.createElement('div'); s.className = 'nw-r'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = h; c.appendChild(s); }
    var e = c.cloneNode(true); e.setAttribute('aria-hidden', 'true'); t.appendChild(e); t.querySelectorAll('[aria-hidden] a').forEach(function (a) { a.tabIndex = -1; });
    t.style.animationDuration = Math.round(c.offsetWidth / PX) + 's';
  }
  function articles() {
    var get = function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }); };
    return get('issues/index.json').then(function (x) { return get('issues/daily/' + x.daily[0] + '.json'); }).then(function (d) {
      ART = d.news.topics.map(function (t) { return t.articles[0]; }).filter(Boolean).slice(0, 10); draw();
    }).catch(function () { });
  }

  /* ---------- 팝업 공지와 오늘 브리핑 ---------- */
  // 전체공지는 오늘 브리핑(brief.js) 맨 위에 나옵니다
  // 로그인하면 한 번 띄웁니다. 새로 고칠 때는 아직 못 본 것만 띄우고(member.js 의 out 이 로그아웃할 때 비움), 「오늘 하루 보지 않기」는 이 브라우저에 회원별로 적습니다
  var SEEN = 'nlrcPop';
  function popup() {
    if (!window.NLRC_BRIEF) return plain();
    var key = SEEN + ':' + M().me().id, S = box(sessionStorage, SEEN), T = box(localStorage, key), L = D.notes.filter(function (x) { return x.pop && !S[x.id] && T[x.id] !== D.day; });
    window.NLRC_BRIEF.login(L, S.brief !== D.day && T.brief !== D.day, function (on) {
      S.brief = D.day; L.forEach(function (x) { S[x.id] = 1; }); keep(sessionStorage, SEEN, S); if (!on) return;
      var t = { brief: D.day }; D.notes.forEach(function (x) { if (x.pop && S[x.id]) t[x.id] = D.day; }); keep(localStorage, key, t);
    }).then(function (ok) { if (!ok) plain(); });
  }
  function box(s, k) { try { return JSON.parse(s.getItem(k)) || {}; } catch (e) { return {}; } }
  function keep(s, k, v) { try { s.setItem(k, JSON.stringify(v)); } catch (e) { } }
  // 브리핑을 불러오지 못했을 때(구글 코드가 옛 버전일 때 포함)는 공지만 띄웁니다
  function plain() {
    var me = M().me(), key = SEEN + ':' + me.id, get = box, put = keep;
    var S = get(sessionStorage, SEEN), T = get(localStorage, key), L = D.notes.filter(function (x) { return x.pop && !S[x.id] && T[x.id] !== D.day; }); if (!L.length) return;
    var d = M().dialog('공지사항', '<div class="nw-ps">' + L.map(function (x) { return '<article><p>' + esc(x.text) + '</p><small>' + esc(x.at.slice(0, 10)) + '</small></article>'; }).join('') + '</div><div class="nw-pf"><label><input type="checkbox"> 오늘 하루 보지 않기</label><button type="button" class="primary">확인</button></div>');
    d.classList.add('nw-pop'); d.querySelector('.nw-pf button').addEventListener('click', function () { d.close(); }); d.querySelector('.nw-pf button').focus();
    d.addEventListener('close', function () { var on = d.querySelector('input').checked, t = {}; L.forEach(function (x) { S[x.id] = 1; }); put(sessionStorage, SEEN, S); if (!on) return; Object.keys(T).forEach(function (i) { if (T[i] === D.day) t[i] = D.day; }); L.forEach(function (x) { t[x.id] = D.day; }); put(localStorage, key, t); });
  }

  /* ---------- 이용 시간과 기능 횟수(동의한 회원만) ---------- */
  function mode() { var e = document.querySelector('#sideNav .sn-item.on'); return e ? e.dataset.mode : ''; }
  function counting() { return !!D && D.agree === 'Y' && WORK.indexOf(mode()) >= 0; }
  ['pointerdown', 'keydown', 'wheel', 'scroll'].forEach(function (k) { document.addEventListener(k, function () { act = Date.now(); }, { capture: true, passive: true }); });
  document.addEventListener('click', function (e) { if (counting() && e.target.closest && e.target.closest('button,a[href],summary') && !e.target.closest('#sideNav,#nwBar,#mbMe,.st-modal,dialog.mb-dlg')) n++; }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && counting() && e.target.matches && e.target.matches('input[type=search],#q,#lwQ,#gdQ,#ipQ,#shQ')) n++; }, true);
  function flush() { var o = { act: counting() || sec || n ? 'use' : 'get', sec: sec, n: n }; sec = n = 0; call(o).then(take, function () { }); }
  function start() {
    if (timers) return; timers = true;
    setInterval(function () { if (counting() && !document.hidden && Date.now() - act < IDLE) sec += TICK; }, TICK * 1000);
    setInterval(function () { if (!document.hidden || sec) flush(); }, SEND); setInterval(articles, 60 * 60e3);
    window.addEventListener('pagehide', function () { if (sec >= TICK) { M().beacon({ act: 'use', sec: sec, n: n }); sec = n = 0; } });
  }

  /* ---------- 선택 동의 ---------- */
  var ASK = '<p>아래쪽 「법인 소식」에 <b>이용 베스트</b>(오늘, 이번 주, 이번 달)와 <b>다음 주 생일</b>을 보여 줍니다. 동의한 분만 집계하고 이름을 보여 줍니다.</p><ul><li>목적: 이용 베스트와 다음 주 생일을 다른 회원에게 알림</li><li>항목: 이름, 업무관리 탭의 날짜별 이용 시간과 기능 이용 횟수, 생일(적은 경우)</li><li>보유 기간: 이용량은 40일. 동의를 거두거나 탈퇴하면 바로 지움</li><li>동의하지 않아도 이용에 불이익이 없습니다. 나중에 「내 정보」에서 바꿀 수 있습니다.</li></ul>';
  function ask() {
    var d = M().dialog('법인 소식 표시 동의(선택)', ASK + '<div class="nw-yn"><button type="button" data-y="">동의하지 않음</button><button type="button" data-y="1" class="primary">동의</button></div><div class="mb-msg" role="status"></div>'); d.classList.add('nw-ask');
    d.addEventListener('click', function (e) { var b = e.target.closest('[data-y]'); if (!b) return; call({ act: 'agree', on: !!b.dataset.y }).then(function (r) { take(r); d.close(); }, function (x) { d.querySelector('.mb-msg').textContent = x.message; }); });
    return d;
  }
  // 「내 정보」 안의 동의 칸(member.js 가 부름)
  function pref(el) {
    if (!D) return; el.innerHTML = '<h4>법인 소식</h4><div class="mb-ck"><input type="checkbox" id="nwOn"' + (D.agree === 'Y' ? ' checked' : '') + '><label for="nwOn">이용 베스트와 다음 주 생일에 내 이름을 보이는 데 동의합니다(선택).</label></div><p class="mb-note">동의한 동안에만 업무관리 탭의 이용 시간과 기능 횟수를 셉니다. 끄면 쌓인 기록을 지웁니다.</p><div class="mb-msg" role="status"></div>';
    el.querySelector('input').addEventListener('change', function () { var t = this, m = el.querySelector('.mb-msg'); t.disabled = true; sec = n = 0; call({ act: 'agree', on: t.checked }).then(function (r) { take(r); t.disabled = false; m.className = 'mb-msg ok'; m.textContent = '저장했습니다.'; }, function (e) { t.disabled = false; t.checked = !t.checked; m.className = 'mb-msg'; m.textContent = e.message; }); });
  }

  /* ---------- 공지사항, 직책 지정(관리자 창과 시스템 관리 창에서 함께 씀) ---------- */
  function notes(el) {
    el.innerHTML = '<h4>공지사항</h4><div class="st-sum">올린 공지는 모든 회원에게 보입니다. 보이는 곳을 공지마다 고를 수 있습니다.</div><form class="nw-f"><fieldset class="nw-w" hidden><legend>보이는 곳</legend><label><input type="radio" name="w" value="" checked> 하단에 흐르는 공지</label><label><input type="radio" name="w" value="1"> 로그인하면 팝업</label></fieldset><textarea name="t" maxlength="200" rows="2" required aria-label="공지 내용" placeholder="공지할 내용(200자까지)"></textarea><div><label>마지막 날 <input type="date" name="u"></label><small>비워 두면 지울 때까지 나옵니다.</small><button type="submit" class="primary">등록</button></div></form><div class="st-err" role="status"></div><ul class="nw-l"></ul>';
    var say = function (t, ok) { var m = el.querySelector('.st-err'); m.textContent = t; m.classList.toggle('ok', !!ok); }, f = el.querySelector('form'), ul = el.querySelector('ul');
    var way = function () { var p = f.w.value === '1'; f.t.maxLength = p ? 1000 : 200; f.t.rows = p ? 5 : 2; f.t.placeholder = p ? '공지할 내용(1,000자까지, 줄을 바꿀 수 있습니다)' : '공지할 내용(200자까지)'; };
    f.addEventListener('change', function (e) { if (e.target.name === 'w') way(); });
    var list = function () { ul.innerHTML = D.notes.map(function (x) { return '<li data-id="' + esc(x.id) + '"><div><p>' + esc(x.text) + '</p><small>' + esc([D.way ? x.pop ? '로그인 팝업' : '하단 공지' : '', x.by, x.at.slice(0, 16).replace('T', ' '), x.until ? x.until + '까지' : ''].filter(Boolean).join(', ')) + '</small></div>' + (x.lock ? '' : '<button type="button">지우기</button>') + '</li>'; }).join('') || '<li class="no">등록한 공지가 없습니다.</li>'; };
    f.addEventListener('submit', function (e) { e.preventDefault(); var b = f.querySelector('button'), p = f.w.value === '1'; if (!p && f.t.value.trim().length > 200) return say('하단에 흐르는 공지는 200자까지입니다.'); b.disabled = true; say('등록하는 중입니다.', true); call({ act: 'noteadd', text: f.t.value, until: f.u.value, pop: p }).then(function (d) { take(d); f.reset(); way(); list(); say('등록했습니다.', true); b.disabled = false; }, function (x) { say(x.message); b.disabled = false; }); });
    ul.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '정말 지우기'; return; } b.disabled = true; call({ act: 'notedel', id: b.closest('li').dataset.id }).then(function (d) { take(d); list(); say('지웠습니다.', true); }, function (x) { say(x.message); b.disabled = false; }); });
    say('불러오는 중입니다.', true); call({ act: 'get' }).then(function (d) { take(d); f.querySelector('.nw-w').hidden = !d.way; list(); say(''); }, function (x) { say(why(x)); });
  }
  function titles(el) {
    el.innerHTML = '<h4>직책 지정</h4><div class="st-sum">이름 옆의 직급·직책과 메달이 바뀝니다. 팀장과 선임팀장은 의견서 열람 기준이 따로 적용됩니다. 업무현황의 조회 범위는 바뀌지 않습니다.</div><div class="st-sum nw-own" hidden>여기서 정한 직책이 언제나 우선합니다. 직책은 시스템 관리자만 정합니다. 관리자, 팀장, 선임팀장을 해지하려면 「담당노무사(해지)」를 고릅니다. 준파트너부터는 해지해도 직급이 그대로입니다. 「정하지 않음」을 고르면 관리자가 전에 정한 직책이나 기본 직책을 따릅니다. 「관리자」로 정하면 왕관이 붙고 공지사항, 의견서 읽기·다운로드 요청 승인, 결재권자 설정을 할 수 있습니다. 사람마다 할 수 있는 일을 막거나 열려면 「권한 조정」을 누르세요.</div><div class="st-err" role="status">불러오는 중입니다.</div><div class="st-pane"></div>';
    var say = function (t, ok) { var m = el.querySelector('.st-err'); m.textContent = t; m.classList.toggle('ok', !!ok); }, p = el.querySelector('.st-pane'), L = [], adj = !el.closest('#nwAdm');      // 권한 조정은 시스템 관리자 창에서만
    p.addEventListener('click', function (e) { var b = e.target.closest('[data-adj]'); if (b) document.dispatchEvent(new CustomEvent('nlrc-perm-go', { detail: b.dataset.adj })); });
    var list = function (d) {
      L = d.members; el.querySelector('.nw-own').hidden = !d.own; p.innerHTML = '<table class="st-days st-wide"><thead><tr><th>이름</th><th>소속팀</th><th>지금 직급/직책</th><th>직책</th>' + (d.own ? '<th>정한 사람</th>' + (adj ? '<th></th>' : '') : '') + '</tr></thead><tbody>' + L.map(function (x) { return '<tr data-no="' + esc(x.no) + '"><td>' + esc(x.name) + ' <small>' + esc(x.id) + '</small></td><td>' + esc(x.team || '-') + '</td><td>' + esc(x.now || '-') + '</td><td>' + (x.fixed ? '<small>바꿀 수 없음</small>' : '<select aria-label="' + esc(x.name) + ' 직책">' + (d.own ? '<option value="">정하지 않음</option>' : '') + d.titles.map(function (t, i) { return '<option value="' + t + '"' + (t === x.title ? ' selected' : '') + '>' + t + (d.own && !i ? '(해지)' : '') + '</option>'; }).join('') + '</select>') + '</td>' + (d.own ? '<td>' + (x.fixed ? '-' : { top: '<b>시스템 관리자</b>', mgr: '관리자' }[x.by] || '기본') + '</td>' + (adj ? '<td><button type="button" data-adj="' + esc(x.no) + '">권한 조정</button></td>' : '') : '') + '</tr>'; }).join('') + '</tbody></table>'; };
    p.addEventListener('change', function (e) { var s = e.target, no = s.closest('tr').dataset.no, x = L.filter(function (i) { return i.no === no; })[0]; s.disabled = true; say('저장하는 중입니다.', true); call({ act: 'titleset', no: no, title: s.value }).then(function (d) { list(d); say(!s.value ? x.name + ' 님의 지정을 거두었습니다.' : x.name + ' 님을 ' + s.value + (/장$/.test(s.value) ? '으로' : '로') + ' 지정했습니다.', true); }, function (r) { s.disabled = false; s.value = x.title; say(r.message); }); });
    call({ act: 'titles' }).then(function (d) { list(d); say(''); }, function (x) { say(why(x)); });
  }
  function why(e) { return /알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 쓸 수 있습니다.' : e.message; }

  /* ---------- 관리자 창(오른쪽 위 이름을 누르면 열림) ---------- */
  function soon(t) { return function (el) { el.innerHTML = '<h4>' + t + '</h4><p class="nw-soon">개발 중입니다.</p>'; }; }
  function open(at) {
    var m = document.createElement('div'); m.className = 'st-modal on'; m.id = 'nwAdm'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', '관리자');
    var own = !!D && D.own, S = [['', '관리'], ['notes', '공지사항', notes], own ? ['titles', '직책 지정', titles] : null, ['asks', '열람 승인', window.NLRC_POINT && M().me().point ? window.NLRC_POINT.asks : soon('열람 승인')], window.NLRC_OFFICE ? ['lines', '결재권자 설정', function (el) { window.NLRC_OFFICE.lines(el, function (o) { return M().office(o); }); }] : null, own && window.NLRC_POINT && M().me().point ? ['rates', '의견서 열람 기준', window.NLRC_POINT.rates] : null, own ? ['stat', '회원 현황', soon('회원 현황')] : null, own ? ['work', '업무 통계', soon('업무 통계')] : null, own ? ['plan', '일정 관리', soon('일정 관리')] : null, ['', '내 계정'], ['me', '내 정보']].filter(function (s) { if (!s) return false; var k = { notes: 'mgr.note', asks: 'mgr.ask', lines: 'mgr.line' }[s[0]]; return !k || !D || (D.pow ? D.pow.indexOf(k) >= 0 : k !== 'mgr.line'); });      // 직책 지정부터 일정 관리까지는 시스템 관리자에게만, 나머지는 시스템 관리자가 막지 않은 것만
    m.innerHTML = '<div class="st-box wide ad"><button type="button" class="st-x" aria-label="닫기">×</button><div><nav class="ad-n" aria-label="관리자 메뉴"><b>관리자</b>' + S.map(function (s) { return s[0] ? '<button type="button" data-s="' + s[0] + '">' + s[1] + '</button>' : '<span>' + s[1] + '</span>'; }).join('') + '</nav><div class="ad-p"></div></div></div>';
    var shut = function () { m.remove(); document.removeEventListener('keydown', key); }, key = function (e) { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) shut(); };
    var go = function (k) { if (k === 'me') { shut(); return M().info(); } m.querySelectorAll('.ad-n button').forEach(function (b) { if (b.dataset.s === k) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); var p = m.querySelector('.ad-p'), q = p.cloneNode(false); p.replaceWith(q); S.filter(function (s) { return s[0] === k; })[0][2](q); };
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.st-x')) return shut(); var b = e.target.closest('.ad-n button'); if (b) go(b.dataset.s); });
    document.addEventListener('keydown', key); document.body.appendChild(m); go(S.some(function (s) { return s[0] && s[0] === at; }) ? at : S[1][0]); m.querySelector('.ad-n button[aria-current]').focus();
  }

  document.addEventListener('nlrc-login', function () {
    var me = M().me(); if (!me || !me.news) return;              // 구글 코드가 옛 버전이면 아무것도 하지 않습니다
    call({ act: 'get' }).then(function (d) { take(d); start(); articles(); if (!d.agree) ask().addEventListener('close', popup); else popup(); }, function () { });
  });
  window.NLRC_NEWS = { pops: function () { return D ? D.notes.filter(function (x) { return x.pop; }) : []; }, again: function () { return call({ act: 'get' }).then(take); }, open: open, pref: pref, notes: notes, titles: titles, mgr: function () { return !!D && D.mgr; } };
})();
