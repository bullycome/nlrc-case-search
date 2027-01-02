// 왼쪽 메뉴 「내부관리」: 휴가 등 신청, 업무 일정(외근 등록), 업무현황, 결재/승인, 메신저(chat.js). vault.js, chat.js, work.js(업무현황) 뒤에, laws.js 보다 먼저 불러야 합니다.
// 저장소는 회원 저장소와 같은 구글 프로젝트입니다(tools/member/Office.gs). 누구인지는 회원 로그인으로 확인하고, 결재 차례와 조회 기간도 구글 쪽에서 가립니다.
// 신청·외근 내용은 이 저장소와 브라우저 저장소에 남기지 않습니다. 화면에 data-private 을 달아 이용 기록에도 넣지 않습니다.
(function () {
  'use strict';
  // ▼ true 로 바꾸면 이름 뒤 (준비중)과 관리자 비밀번호가 없어지고 회원 모두가 씁니다
  var READY = false;
  // ▼ 먼저 모두에게 연 탭. 메신저는 노무사님 결정(2027. 1. 1.)
  var OPEN = { chat: true };
  function ready(m) { return READY || !!OPEN[m]; }
  // 휴가 종류는 노무사님이 정한 일곱 가지입니다(2027. 1. 1.). 전에 다른 종류로 올린 문서는 적힌 이름 그대로 보입니다
  var KINDS = ['연차휴가', '반차(오전)', '반차(오후)', '출산전후휴가', '배우자출산휴가', '경조휴가', '여름휴가'];
  var NAME = { leave: '휴가 등 신청', outing: '업무 일정', work: '업무 현황', approve: '결재/승인', chat: '메신저' }, TABS = {};
  Object.keys(NAME).forEach(function (k) { TABS[k] = NAME[k] + (ready(k) ? '' : ' (준비중)'); });
  var V = window.NLRC_VAULT, CH = window.NLRC_CHAT;
  if (!CH) { delete NAME.chat; delete TABS.chat; }
  if (!V && !READY) Object.keys(NAME).forEach(function (k) { if (!ready(k)) { delete NAME[k]; delete TABS[k]; } });
  var mode = '', gen = 0, ym = '', box = 'mine', team = '';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var two = function (n) { return ('0' + n).slice(-2); }, M = function () { return window.NLRC_MEMBER; };
  function today() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }                   // 한국 날짜
  function day(s) { return s ? +s.slice(0, 4) + '. ' + +s.slice(5, 7) + '. ' + +s.slice(8, 10) + '.' : ''; }
  function time(s) { return s ? day(s) + ' ' + s.slice(11, 16) : ''; }
  function why(e) { return /알 수 없는 요청/.test(e.message) ? '구글 저장소에 내부관리 코드가 아직 없습니다. 코드를 넣으면 쓸 수 있습니다.' : e.message; }
  function call(o) { return M() && M().me() ? M().office(o) : Promise.reject(new Error('회원으로 로그인해야 쓸 수 있습니다.')); }

  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'officeWrap'; w.style.display = 'none'; w.setAttribute('data-private', '');
  var foot = document.getElementById('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);
  var $ = function (s) { return w.querySelector(s); };
  function say(sel, t, ok) { var m = $(sel); if (m) { m.textContent = t; m.className = 'sh-msg' + (ok ? ' ok' : ''); } }
  // 답을 기다리는 사이 다른 탭으로 가거나 잠겼으면 그리지 않습니다
  function load(o, draw) {
    var g = ++gen;
    return call(o).then(function (d) { if (g === gen) draw(d); }, function (e) { if (g === gen) w.innerHTML = '<div class="lw-card lw-empty">' + esc(why(e)) + ' <button type="button" data-of="again">다시 불러오기</button></div>'; });
  }
  function wait() { w.innerHTML = '<div class="lw-card lw-empty">불러오는 중입니다.</div>'; }

  function told(d) { return d.mailed ? '(이메일로 알림)' : '(이메일 알림은 보내지 못했습니다)'; }

  /* ---------- 휴가 등 신청 ---------- */
  var TEAMS = [];
  function leave() {
    wait();
    load({ act: 'teams' }, function (d) {
      TEAMS = d.teams;
      // 회원 정보의 소속팀이 등록된 팀이면 미리 골라 둡니다(띄어쓰기 차이는 무시)
      var nz = function (s) { return String(s || '').replace(/\s/g, ''); }, mineT = TEAMS.filter(function (t) { return nz(t.team) === nz(d.team); })[0];
      if (!team && mineT) team = mineT.team;
      w.innerHTML = '<form class="lw-card sh-form of-form" id="ofLeave"><h2>휴가 등 신청</h2>' +
        (TEAMS.length ? '' : '<div class="sh-guide">아직 등록된 팀이 없습니다. 오른쪽 아래 「시스템 코딩」의 「결재라인」에서 팀과 결재권자를 먼저 등록해야 신청할 수 있습니다.</div>') +
        '<div class="sh-row of-row"><label>성명<input name="name" value="' + esc(d.name) + '" readonly><small>로그인한 회원의 이름입니다.</small></label>' +
        '<label>소속팀<select name="team" required><option value="">선택</option>' + TEAMS.map(function (t) { return '<option' + (t.team === team ? ' selected' : '') + '>' + esc(t.team) + '</option>'; }).join('') + '</select></label>' +
        '<label>휴가 종류<select name="kind" required><option value="">선택</option>' + KINDS.map(function (k) { return '<option>' + k + '</option>'; }).join('') + '</select></label>' +
        '</div>' +
        '<div class="sh-row of-row"><label>휴가 시작일<input type="date" name="from" required></label><label>휴가 종료일<input type="date" name="to" required></label></div>' +
        '<label>기타(사유 등)<textarea name="memo" rows="2" maxlength="500" placeholder="필요시 기재"></textarea></label>' +
        '<div class="of-line" id="ofLine"></div><div class="sh-acts of-right"><span class="sh-msg" id="ofMsg" role="status"></span><button type="submit" class="primary">신청하기</button></div></form>';
      line();
    });
  }
  function line() {
    var s = $('#ofLeave [name=team]'), t = TEAMS.filter(function (x) { return x.team === s.value; })[0];
    $('#ofLine').innerHTML = t ? '결재라인: ' + t.steps.map(function (n, i) { return '<b>' + (i + 1) + '차</b> ' + esc(n); }).join(' → ') : '';
  }
  function submit(f) {
    var v = function (n) { return f.elements[n].value; }, b = f.querySelector('[type=submit]'), g = gen, kind = v('kind');
    if (v('to') < v('from')) return say('#ofMsg', '휴가 종료일이 시작일보다 빠릅니다.');
    b.disabled = true; team = v('team'); say('#ofMsg', '신청하는 중입니다.', true);
    call({ act: 'submit', team: team, kind: kind, from: v('from'), to: v('to'), memo: v('memo') }).then(function (d) {
      if (g !== gen) return;
      ['kind', 'from', 'to', 'memo'].forEach(function (n) { f.elements[n].value = ''; }); b.disabled = false;
      say('#ofMsg', '신청했습니다. 1차 결재권자 ' + d.first + ' 님에게 올라갔습니다' + told(d) + '. 결과는 「결재/승인」에서 볼 수 있습니다.', true);
    }, function (e) { if (g === gen) { b.disabled = false; say('#ofMsg', why(e)); } });
  }

  /* ---------- 업무 일정: 외근과 회의실 예약 ---------- */
  var OUTS = [], OFFS = [], EDIT = false, editing = '', ROOMS = [], BOOK = null, calv = 'mine', wk = '', WD = '일월화수목금토';
  var hm = function (n) { return two(Math.floor(n / 60)) + ':' + two(n % 60); };
  function add(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  // 「14:00~16:00」을 분으로. 시각을 고르지 않던 때 적은 「2시간」 같은 글은 null
  function span(t) { var m = /^\D*(\d{1,2}):(\d{2})\s*[~\-–]\s*(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return null; var s = +m[1] * 60 + +m[2], e = +m[3] * 60 + +m[4]; return e > s && e <= 1440 ? [s, e] : null; }
  function outing() {
    ym = ym || today().slice(0, 7); wk = wk || today(); editing = ''; BOOK = null;
    var me = M() && M().me(), times = function (a, b) { var h = '<option value="">선택</option>'; for (var i = a; i <= b; i += 30) h += '<option>' + hm(i) + '</option>'; return h; };
    w.innerHTML = '<form class="lw-card sh-form of-form" id="ofOut"><h2 id="ofOutH">일정 등록</h2><div class="sh-row of-row"><label id="ofCat" hidden>구분<select name="cat"><option value="">외근</option><option value="room">회의실 예약</option></select></label>' +
      '<label>날짜<input type="date" name="day" value="' + today() + '" required></label><label>이름<input name="name" maxlength="40" value="' + esc(me ? me.name : '') + '" required></label>' +
      '<label id="ofPlace">외근지<input name="place" maxlength="100" required></label><label id="ofRoomL" hidden>회의실<select name="room"></select></label></div>' +
      '<div class="sh-row of-row"><label>시작 시각<select name="ts" required>' + times(360, 1410) + '</select></label><label>종료 시각<select name="te" required>' + times(390, 1440) + '</select></label><label class="of-wide"><span id="ofMemoL">비고(선택)</span><input name="memo" maxlength="200"></label></div>' +
      '<div class="of-room" id="ofRoom" role="status" hidden></div>' +
      '<div class="of-mate" id="ofMate" hidden><label><input type="checkbox" name="withck"> <span id="ofMateL">동행자 있음</span></label><input name="mates" maxlength="200" aria-label="함께하는 사람 이름" placeholder="이름 (여러 명이면 쉼표로 구분)" disabled></div>' +
      '<div class="sh-acts of-right"><span class="sh-msg" id="ofMsg" role="status"></span><button type="button" class="of-del" data-of="outdel" id="ofDel" hidden>지우기</button><button type="button" data-of="outcancel" hidden>취소</button><button type="submit" class="primary">등록</button></div></form><div class="lw-card of-cal" id="ofCal"></div>';
    month();
  }
  // 구분, 날짜, 시각이 바뀔 때마다 회의실이 비었는지 보여 줍니다. 마지막 확인은 저장할 때 구글 쪽에서 합니다
  function slot() {
    var f = $('#ofOut'), E = f.elements, room = E.cat.value === 'room', el = $('#ofRoom'), d = E.day.value;
    $('#ofPlace').hidden = E.place.disabled = room; $('#ofRoomL').hidden = el.hidden = !room; $('#ofMateL').textContent = room ? '참석자 있음' : '동행자 있음'; $('#ofMemoL').textContent = room ? '회의 내용(선택)' : '비고(선택)';
    if (!room || !d) { el.hidden = true; return; }
    if (!BOOK || BOOK.day !== d) {
      BOOK = { day: d, items: null }; var B = BOOK; el.className = 'of-room'; el.textContent = '예약 현황을 불러오는 중입니다.';
      call({ act: 'rooms', day: d }).then(function (r) { if (B === BOOK && f.isConnected) { B.items = r.items; slot(); } }, function (e) { if (B === BOOK && f.isConnected) { BOOK = null; el.textContent = why(e); } }); return;
    }
    if (!BOOK.items) return;
    var hit = clash(E.room.value), other = ROOMS.filter(function (r) { return r !== E.room.value && !clash(r); });
    el.className = 'of-room' + (hit ? ' clash' : '');
    el.innerHTML = (hit ? '<b>' + esc(E.room.value) + '은 ' + esc(hit.time) + '에 이미 예약되어 있습니다(' + esc(hit.name) + '). 다른 시간대를 선택해 주세요.</b><div>09:00~18:00 중 비어 있는 시간: ' + (free(E.room.value).join(', ') || '없음') + (other.length ? '<br>선택하신 시간에 ' + esc(other.join(', ')) + '은 비어 있습니다.' : '') + '</div>' : '') +
      '<div class="of-book">' + day(d) + ' 예약 현황 ' + ROOMS.map(function (r) { var a = booked(r); return '<span><b>' + esc(r) + '</b> ' + (a.length ? a.map(function (x) { return esc(x.time + ' ' + x.name); }).join(', ') : '예약 없음') + '</span>'; }).join('') + '</div>';
  }
  function booked(room) { return (BOOK && BOOK.items || []).filter(function (x) { return x.room === room && x.id !== editing; }).sort(function (a, b) { return a.time < b.time ? -1 : 1; }); }
  function clash(room) { var E = $('#ofOut').elements, s = E.ts.value, e = E.te.value; return s && e ? booked(room).filter(function (x) { var t = x.time.split('~'); return s < t[1] && t[0] < e; })[0] : null; }
  // 내가 적힌 예약과 겹치면 막지 않고 구글 쪽에 보내, 동일한 미팅인지 먼저 묻게 합니다
  function knows(room) { var x = clash(room), me = nz(M().me().name); return !!x && OUTS.some(function (y) { return y.id === x.id && !y.mine && [y.name].concat(y.mates.split(',')).some(function (n) { return nz(n) === me; }); }); }
  function free(room) { var at = 540, out = []; booked(room).forEach(function (x) { var t = span(x.time); if (t[0] - at >= 30) out.push(hm(at) + '~' + hm(Math.min(t[0], 1080))); at = Math.max(at, t[1]); if (t[0] >= 1080) at = 1080; }); if (1080 - at >= 30) out.push(hm(at) + '~18:00'); return out; }

  /* 달력: 내 일정(위 주간, 아래 월간)과 전체 일정(달) */
  function weekOf(d) { return add(d, -new Date(d + 'T00:00:00Z').getUTCDay()); }
  function navi(u, title, sub) { var n = u === 'week' ? '주' : '달'; return (sub ? '<h3>' + sub + '</h3>' : '') + '<button type="button" data-of="prev" data-u="' + u + '" aria-label="이전 ' + n + '">‹</button><h2>' + title + '</h2><button type="button" data-of="next" data-u="' + u + '" aria-label="다음 ' + n + '">›</button><button type="button" data-of="now" data-u="' + u + '">이번 ' + n + '</button>'; }
  function month() {
    var g = ++gen, c = $('#ofCal'), mine = calv === 'mine', s0 = weekOf(wk), e0 = add(s0, 6), m = +ym.slice(0, 4) + '년 ' + +ym.slice(5) + '월', none = '<div class="lw-empty">불러오는 중입니다.</div>';
    var tabs = '<div class="of-v" role="group" aria-label="일정 보기">' + [['mine', '내 일정'], ['all', '전체 일정']].map(function (v) { return '<button type="button" data-of="calv" data-v="' + v[0] + '" aria-pressed="' + (calv === v[0]) + '">' + v[1] + '</button>'; }).join('') + '</div>', msg = '<span class="sh-msg" id="ofCalMsg" role="status"></span>';
    var show = function (a, b) {
      c.innerHTML = mine ? '<div class="of-calh">' + tabs + '<span class="of-keys"><span class="of-key">외근</span><span class="of-key room">회의실</span><span class="of-key off">휴가</span></span>' + msg + '</div><div class="of-calh">' + navi('week', day(s0) + ' ~ ' + (s0.slice(0, 4) === e0.slice(0, 4) ? +e0.slice(5, 7) + '. ' + +e0.slice(8) + '.' : day(e0)), '주간') + '</div>' + a + '<div class="of-calh of-2nd">' + navi('mon', m, '월간') + '</div>' + b
        : '<div class="of-calh">' + tabs + navi('mon', m) + msg + '</div>' + a;
    };
    // 이미 그린 달력이 있으면 새 자료가 올 때까지 그대로 둡니다(깜빡임 방지)
    if (c.dataset.v !== calv) { c.dataset.v = calv; show(none, none); } else say('#ofCalMsg', '불러오는 중입니다.', true);
    var yms = (mine ? [s0.slice(0, 7), e0.slice(0, 7), ym] : [ym]).filter(function (x, i, a) { return a.indexOf(x) === i; });
    return Promise.all(yms.map(function (y) { return call({ act: 'outs', ym: y }); })).then(function (R) {
      if (g !== gen) return;
      var d = R[0], f = $('#ofOut'), me = nz(d.name); OUTS = [].concat.apply([], R.map(function (r) { return r.items; })); var had = {}; OFFS = [].concat.apply([], R.map(function (r) { return r.offs || []; })).filter(function (x) { var k = [x.name, x.from, x.to, x.half, x.mine].join('|'); return had[k] ? false : had[k] = true; }); EDIT = !!d.edit && window.NLRC_PERM.ok('outing.add'); $('#ofMate').hidden = !EDIT;     // 구글 코드가 옛 버전이면 동행자 칸, 회의실, 수정은 나오지 않습니다
      same(d.same); if (d.rooms && !ROOMS.length) ROOMS = d.rooms; $('#ofCat').hidden = !ROOMS.length;
      if (!f.elements.room.options.length) f.elements.room.innerHTML = ROOMS.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('');
      OUTS.forEach(function (x) { x.t = span(x.time); }); OUTS.sort(function (a, b) { return (a.t ? a.t[0] : -1) - (b.t ? b.t[0] : -1); });
      // 내 일정: 이름이나 동행자(참석자)에 내가 있는 것
      var L = OUTS.filter(function (x) { return nz(x.name) === me || x.mates.split(',').some(function (s) { return nz(s) === me; }); });
      if (mine) show(personal(L.filter(function (x) { return x.day >= s0 && x.day <= e0; }), s0, me), personal(L.filter(function (x) { return x.day.slice(0, 7) === ym; }), '', me)); else show(everyone());
    }, function (e) { if (g === gen) { delete c.dataset.v; var t = '<div class="lw-empty">' + esc(why(e)) + '</div>'; show(t, ''); } });
  }
  // 결재가 끝난 휴가. 구글 쪽이 결재 문서에서 바로 읽어 보냅니다. 주말은 건너뜁니다
  function away(k, me) { var d = new Date(k + 'T00:00:00Z').getUTCDay(); return d === 0 || d === 6 ? [] : OFFS.filter(function (x) { return x.from <= k && x.to >= k && (!me || x.mine); }); }
  function offs(k, me) { return away(k, me).map(function (x) { var t = me ? x.kind : '휴가' + (x.half ? '(' + x.half + ')' : ''); return '<div class="of-off" title="' + esc((me ? '' : x.name + ' ') + t + ', ' + day(x.from) + (x.to === x.from ? '' : ' ~ ' + day(x.to))) + '">' + (me ? '' : '<b>' + esc(x.name) + '</b> ') + esc(t) + '</div>'; }).join(''); }
  function nz(s) { return String(s || '').replace(/\s/g, ''); }
  function tip(x) { return [x.name, x.mates && (x.room ? '참석 ' : '동행 ') + x.mates, x.place, x.time, x.memo].filter(Boolean).join(' / ') + (EDIT && x.mine ? ' (눌러서 수정)' : ''); }
  function can(x) { return EDIT && x.mine ? ' can" role="button" tabindex="0" data-of="outedit" data-id="' + esc(x.id) : ''; }
  function days() { return '<div class="of-g of-w">' + WD.split('').map(function (x) { return '<div>' + x + '</div>'; }).join('') + '</div>'; }
  // 그 달의 칸을 차례로 만듭니다. draw(날짜, 일, 요일)은 칸 안의 내용
  function cells(L, draw, me) {
    var y = +ym.slice(0, 4), m = +ym.slice(5), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), last = new Date(Date.UTC(y, m, 0)).getUTCDate(), h = '', t = today();
    for (var i = 0; i < Math.ceil((first + last) / 7) * 7; i++) {
      var n = i - first + 1, k = ym + '-' + two(n), wd = i % 7, a = L.filter(function (x) { return x.day === k; });
      h += n < 1 || n > last ? '<div class="of-d no"></div>' : '<div class="of-d' + (a.length || away(k, me).length ? '' : ' empty') + (k === t ? ' today' : '') + (wd === 0 ? ' sun' : wd === 6 ? ' sat' : '') + '"><span class="n">' + n + '<i> (' + WD[wd] + ')</i></span>' + offs(k, me) + draw(a) + '</div>';
    }
    return h;
  }
  function everyone() {
    var c = cells(OUTS, function (a) { return a.map(function (x) {
      return '<div class="of-ev' + (x.room ? ' room' : '') + can(x) + '" title="' + esc(tip(x)) + '"><b>' + esc([x.name, x.mates].filter(Boolean).join(', ')) + '</b> ' + esc(x.place) + '<small>' + esc(x.time) + (x.memo ? ', ' + esc(x.memo) : '') + '</small>' + (x.mine ? '<button type="button" data-of="outdel" data-id="' + esc(x.id) + '" aria-label="' + esc(x.name + ' ' + x.place) + ' 일정 지우기">×</button>' : '') + '</div>';
    }).join(''); });
    return days() + '<div class="of-g">' + c + '</div>' + (OUTS.length || /of-off/.test(c) ? '' : '<p class="sh-meta of-none">이 달에 등록된 일정이 없습니다.</p>');
  }
  // 내 일정의 주간(s0 은 그 주의 일요일)과 월간(s0 없음). 칸의 위가 이른 시각, 아래가 늦은 시각이라 자리만 봐도 오전·오후를 압니다
  function personal(L, s0, me) {
    var week = !!s0;
    var from = 480, to = 1140; L.forEach(function (x) { if (x.t) { from = Math.min(from, Math.floor(x.t[0] / 60) * 60); to = Math.max(to, Math.ceil(x.t[1] / 60) * 60); } });
    // 주간은 한 시간이 19px(노무사님 선택, 2027. 1. 1.). 낮은 칸에는 시각과 장소 한 줄만 적고 비고는 마우스를 올리면 나옵니다
    var H = week ? (to - from) * 19 / 60 : 76, k = H / (to - from), min = week ? 18 : 19, low = function (o) { return week && o.h < 34; };
    // 월간은 하루 2~3건에 맞춰 낮게 둡니다. 하루에 5건이 넘는 날이 있으면 그 달의 칸을 모두 같은 만큼 높입니다
    if (!week) { var cnt = {}; L.forEach(function (x) { cnt[x.day] = (cnt[x.day] || 0) + 1; H = Math.max(H, cnt[x.day] * min); }); }
    // 월간은 칸이 낮아 나란히 놓으면 읽기 어려우므로, 시각 순서대로 위아래로 쌓습니다
    var stack = function (a) {
      var T = a.map(function (x) { var t = x.t || [from, from]; return { x: x, top: Math.min((t[0] - from) * k, H - min), h: Math.max((t[1] - t[0]) * k, min), lane: 0, n: 1 }; }), i;
      for (i = 1; i < T.length; i++) T[i].top = Math.max(T[i].top, T[i - 1].top + min);
      for (i = T.length - 1; i >= 0; i--) T[i].top = Math.min(T[i].top, (i < T.length - 1 ? T[i + 1].top : H) - min);
      T.forEach(function (o, j) { o.h = Math.min(o.h, (j < T.length - 1 ? T[j + 1].top : H) - o.top); }); return T;
    };
    var line = function (a) {
      var T = [], end = 0, C = [], put = function () { var n = Math.max.apply(0, [0].concat(C.map(function (c) { return c.lane; }))) + 1; C.forEach(function (c) { c.n = n; }); C = []; };
      if (!week) T = stack(a); else a.forEach(function (x) {
        var t = x.t || [from, from], h = Math.max((t[1] - t[0]) * k, min), top = Math.min((t[0] - from) * k, H - h), used = [];
        if (C.length && top >= end - 0.5) { put(); end = 0; }
        C.forEach(function (c) { if (c.top + c.h > top + 0.5) used.push(c.lane); }); for (var l = 0; used.indexOf(l) >= 0; l++); var o = { x: x, top: top, h: h, lane: l }; C.push(o); T.push(o); end = Math.max(end, top + h);
      }); put();
      return '<div class="of-tl" style="height:' + H + 'px">' + T.map(function (o) { var x = o.x; return '<div class="of-bk' + (x.room ? ' room' : '') + (low(o) ? ' low' : '') + can(x) + '" title="' + esc(tip(x)) + '" style="top:' + o.top.toFixed(1) + 'px;height:' + (o.h - 1).toFixed(1) + 'px;left:' + (100 * o.lane / o.n).toFixed(2) + '%;width:' + (100 / o.n).toFixed(2) + '%"><div style="max-height:' + Math.max(1, Math.floor((o.h - 2) / 16.2)) * 16.2 + 'px"><b>' + esc(!x.t ? x.time + ' (시각 없음)' : week ? x.time : x.time.slice(0, 5)) + '</b> ' + esc(x.place) + (week && !low(o) && (x.memo || x.mates) ? '<small>' + esc([x.memo, nz(x.name) === me ? x.mates : [x.name].concat(x.mates.split(/, */).filter(function (s) { return nz(s) !== me; })).join(', ')].filter(Boolean).join(' / ')) + '</small>' : '') + '</div></div>'; }).join('') + '</div>';
    };
    var note = L.length ? '' : '<p class="sh-meta">이 ' + (week ? '주' : '달') + '에 내 일정이 없습니다.</p>';
    if (!week) return note + '<div class="of-px"><div class="of-pm">' + days() + '<div class="of-g">' + cells(L, line, true) + '</div></div></div>';
    var h = '', ax = ''; for (var i = from; i <= to; i += 120) ax += '<span' + (i === to ? ' class="end"' : '') + ' style="top:' + (i - from) * k + 'px">' + hm(i) + '</span>';
    for (i = 0; i < 7; i++) { var dd = add(s0, i); h += '<div class="of-wd' + (dd === today() ? ' today' : '') + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '"><div class="h">' + +dd.slice(8) + '일 (' + WD[i] + ')</div>' + offs(dd, true) + line(L.filter(function (x) { return x.day === dd; })) + '</div>'; }
    return note + '<div class="of-px"><div class="of-pw" style="--hour:' + 60 * k + 'px"><div class="of-ax"><div style="height:' + H + 'px">' + ax + '</div></div>' + h + '</div></div>';
  }
  function shift(u, n) { if (u === 'week') wk = add(wk, 7 * n); else ym = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)).toISOString().slice(0, 7); month(); }
  // 달력의 일정을 누르면 위 칸에 불러와 고칩니다. 본인이 등록한 것만 됩니다
  function outform(x) {
    var f = $('#ofOut'), E = f.elements, del = $('#ofDel'), t = x && span(x.time); editing = x ? x.id : '';
    $('#ofOutH').textContent = x ? '일정 수정' : '일정 등록'; f.querySelector('[type=submit]').textContent = x ? '수정 저장' : '등록'; f.querySelector('[data-of=outcancel]').hidden = del.hidden = !x;
    del.disabled = false; delete del.dataset.sure; del.textContent = '지우기'; del.dataset.id = editing;
    if (x) { E.day.value = x.day; E.name.value = x.name; }
    E.cat.value = x && x.room ? 'room' : ''; if (x && x.room) E.room.value = x.room; E.place.value = x && !x.room ? x.place : ''; E.memo.value = x ? x.memo : '';
    [['ts', t && hm(t[0])], ['te', t && hm(t[1])]].forEach(function (p) { if (p[1] && !Array.prototype.some.call(E[p[0]].options, function (o) { return o.value === p[1]; })) E[p[0]].add(new Option(p[1])); E[p[0]].value = p[1] || ''; });
    E.withck.checked = !!(x && x.mates); E.mates.disabled = !E.withck.checked; E.mates.value = x ? x.mates : ''; slot();
    if (x) { say('#ofMsg', t ? '' : '전에 「' + x.time + '」으로 적은 일정입니다. 시작 시각과 종료 시각을 선택해 주세요.'); f.scrollIntoView({ block: 'center' }); (x.room ? E.memo : E.place).focus({ preventScroll: true }); }
  }
  /* 같은 시간에 겹치는 일정: 다른 회원이 나를 적어 등록한 것이면 동일한 미팅인지 묻습니다 */
  // mine 내 일정, y 다른 회원이 올린 일정, kept 이미 저장된 내 일정인지. 답은 same, diff, 빈칸(닫음)
  function twin(mine, y, kept) {
    return new Promise(function (done) {
      var d = document.createElement('dialog'), who = function (x) { return [x.name].concat(String(x.mates || '').split(',')).map(function (s) { return s.trim(); }).filter(Boolean); }, by = y.by || y.name, ans = '';
      var lack = who(mine).filter(function (n) { return !who(y).some(function (k) { return nz(k) === nz(n); }); }), row = function (t, a, b) { return '<tr' + (nz(a) === nz(b) ? '' : ' class="d"') + '><th scope="row">' + t + '</th><td>' + esc(a || '-') + '</td><td>' + esc(b || '-') + '</td></tr>'; };
      d.className = 'of-same'; d.setAttribute('data-private', ''); d.setAttribute('aria-labelledby', 'ofSameT');
      d.innerHTML = '<h3 id="ofSameT">' + (kept ? '내 일정과 겹치는 일정이 올라왔습니다' : '같은 시간에 이미 등록된 일정이 있습니다') + '</h3><p><b>' + esc(by) + '</b> 님이 회원님을 포함해 등록한 일정과 시간이 겹칩니다. 동일한 미팅인가요?</p>' +
        '<table><thead><tr><td></td><th>' + (kept ? '내가 등록한 일정' : '내가 올리려는 일정') + '</th><th>' + esc(by) + ' 님이 등록한 일정</th></tr></thead><tbody>' + row('일시', day(mine.day) + ' ' + mine.time, day(y.day) + ' ' + y.time) + row('장소', mine.place, y.place) + row('참석자', who(mine).join(', '), who(y).join(', ')) + row('비고', mine.memo, y.memo) + '</tbody></table>' +
        (lack.length ? '<p class="w">내 일정에 적은 ' + esc(lack.join(', ')) + ' 님은 ' + esc(by) + ' 님의 일정에 없습니다. 동일한 미팅이면 ' + esc(by) + ' 님에게 추가해 달라고 알려 주세요.</p>' : '') +
        '<div class="b"><button type="button" class="primary" data-y="same">동일한 미팅입니다<small>' + (kept ? '내 일정을 지우고 ' : '내 일정은 올리지 않고 ') + esc(by) + ' 님의 일정으로 대체</small></button><button type="button" data-y="diff">다른 일정입니다<small>' + (kept ? '두 일정을 모두 그대로 두기' : '내 일정을 따로 등록') + '</small></button><button type="button" data-y="">' + (kept ? '나중에' : '취소') + '</button></div>';
      d.addEventListener('click', function (e) { var b = e.target.closest('[data-y]'); if (b) { ans = b.dataset.y; d.close(); } }); d.addEventListener('close', function () { d.remove(); done(ans); });
      document.body.appendChild(d); d.showModal();
    });
  }
  function toast(t) { if (window.NLRC_POINT) window.NLRC_POINT.toast(t); }
  function moved() { document.dispatchEvent(new CustomEvent('nlrc-outs')); }      // 메인화면과 오늘 브리핑이 일정을 새로 읽게 합니다
  // 내가 먼저 등록한 뒤에 겹치는 일정이 올라온 경우. 메인화면(로그인)이나 업무 일정을 열 때 하나씩 묻습니다. 「나중에」는 이 화면을 새로 열 때까지 다시 묻지 않습니다
  var ASKED = {}, LINE = [], asking = false;
  function same(L) {
    (L || []).forEach(function (p) { var k = [p.mine.id, p.mine.day, p.mine.time, p.other.id, p.other.day, p.other.time].join('|'); if (!ASKED[k]) { ASKED[k] = 1; LINE.push(p); } }); step();
  }
  function step() {
    if (asking || !LINE.length) return; if (!M().me()) { LINE = []; return; } if (document.hidden || document.querySelector('dialog[open],.st-modal.on')) return void setTimeout(step, 1000);      // 공지나 다른 창을 닫은 뒤에 묻습니다
    asking = true; var p = LINE.shift();
    twin(p.mine, p.other, true).then(function (a) {
      if (!a) return; if (a === 'same') LINE = LINE.filter(function (x) { return x.mine.id !== p.mine.id; });
      return call({ act: 'outsame', id: p.mine.id, other: p.other.id, same: a === 'same' }).then(function () { toast(a === 'same' ? '내 일정을 지우고 ' + (p.other.by || p.other.name) + ' 님의 일정으로 대체했습니다.' : '두 일정을 모두 그대로 두었습니다.'); }, function (e) { toast(why(e)); })
        .then(function () { if (a === 'same') { if (editing === p.mine.id && $('#ofOut')) { outform(null); $('#ofOut').elements.name.value = M().me().name; } if (mode === 'outing' && $('#ofCal')) { BOOK = null; month(); } moved(); } });
    }).then(function () { asking = false; step(); });
  }
  function outadd(f, diff) {
    var id = editing, E = f.elements, room = E.cat.value === 'room' ? E.room.value : '', b = f.querySelector('[type=submit]'), o = { act: id ? 'outedit' : 'outadd', id: id, day: E.day.value, name: E.name.value, place: room || E.place.value, room: room, time: E.ts.value + '~' + E.te.value, memo: E.memo.value, mates: E.withck.checked ? E.mates.value : '', ask: true, diff: diff || [] };
    if (E.te.value <= E.ts.value) { say('#ofMsg', '종료 시각은 시작 시각보다 늦어야 합니다.'); return E.te.focus(); }
    if (E.withck.checked && !o.mates.trim()) { say('#ofMsg', (room ? '참석자' : '동행자') + ' 이름을 적어 주세요.'); return E.mates.focus(); }
    if (room && clash(room) && !knows(room)) { slot(); return say('#ofMsg', '이미 예약된 시간입니다. 다른 시간대를 선택해 주세요.'); }
    b.disabled = true; say('#ofMsg', id ? '고치는 중입니다.' : '등록하는 중입니다.', true);
    call(o).then(function (r) {
      if (!f.isConnected) return;
      if (r.same && r.same.length) return ask(r.same[0]); over();
    }, fail);
    // 구글 쪽이 겹치는 일정을 돌려주면 아직 저장하지 않은 것입니다
    function ask(y) {
      say('#ofMsg', '');
      twin(o, y, false).then(function (a) {
        if (!f.isConnected) return; if (!a) { b.disabled = false; return say('#ofMsg', id ? '고치지 않았습니다.' : '등록하지 않았습니다.'); }
        if (a === 'diff') return outadd(f, o.diff.concat(y.id));
        (id ? call({ act: 'outsame', id: id, other: y.id, same: true }) : Promise.resolve()).then(function () { if (f.isConnected) { over(); say('#ofMsg', (y.by || y.name) + ' 님이 등록한 일정으로 대체했습니다.', true); } }, fail);
      });
    }
    function over() {
      b.disabled = false; BOOK = null; if (editing === id) { outform(null); if (id) E.name.value = M().me().name; }
      ym = o.day.slice(0, 7); wk = o.day; say('#ofMsg', day(o.day) + ' ' + (room ? room + ' 예약을 ' : '외근을 ') + (id ? '고쳤습니다.' : '등록했습니다.'), true); month(); moved();
    }
    function fail(e) { if (f.isConnected) { b.disabled = false; if (room) { BOOK = null; slot(); } say('#ofMsg', why(e)); } }
  }

  /* ---------- 결재/승인 ---------- */
  var DOCS = null, BOX = [['mine', '내가 올린 문서'], ['wait', '결재 대기'], ['done', '내가 결재한 문서']];
  function approve() { wait(); load({ act: 'docs' }, function (d) { DOCS = d; docs(); }); }
  function docs(note) {
    w.innerHTML = '<div class="lw-card"><div class="tabs">' + BOX.map(function (b) { return '<button type="button" class="tab' + (box === b[0] ? ' on' : '') + '" data-box="' + b[0] + '">' + b[1] + (DOCS[b[0]] ? '<span class="n">' + DOCS[b[0]].length + '</span>' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="sh-meta">' + (box === 'all' ? '기간 제한 없이 모든 문서를 봅니다.' : '신청한 날부터 1년 안의 문서를 봅니다.') + '</div><span class="sh-msg ok" id="ofMsg" role="status">' + esc(note || '') + '</span><div id="ofList"></div><button type="button" class="of-all" data-box="all">전체 문서</button></div>';
    if (box === 'all' && !DOCS.all) return all();
    var a = DOCS[box], none = { mine: '올린 문서가 없습니다.', wait: '결재할 문서가 없습니다.', done: '결재한 문서가 없습니다.', all: '문서가 없습니다.' }[box];
    $('#ofList').innerHTML = a.length ? '<div class="of-scroll"><table class="of-t"><thead><tr><th>신청일</th><th>성명</th><th>소속팀</th><th>휴가 종류</th><th>휴가기간</th><th>기타(사유 등)</th><th>결재 현황</th><th>상태</th>' + (box === 'wait' ? '<th>결재</th>' : box === 'all' ? '<th></th>' : '') + '</tr></thead><tbody>' + a.map(function (d) {
      return '<tr data-id="' + esc(d.id) + '"><td>' + time(d.at) + '</td><td>' + esc(d.name) + '</td><td>' + esc(d.team) + '</td><td>' + esc(d.kind) + '</td><td>' + day(d.from) + (d.to !== d.from ? ' ~ ' + day(d.to) : '') + '</td><td class="of-memo">' + esc(d.memo) + '</td><td>' + d.steps.map(function (s, i) {
        return '<div class="of-s"><b>' + (i + 1) + '차</b> ' + esc(s.name) + ' <span class="' + (s.res === '승인' ? 'y' : s.res ? 'x' : '') + '">' + (s.res || (d.cur === i ? '결재 대기' : '-')) + '</span>' + (s.at ? ' <small>' + time(s.at) + '</small>' : '') + (s.note ? '<div class="of-note">' + (s.res === '반려' ? '반려 사유: ' : '의견: ') + esc(s.note) + '</div>' : '') + '</div>';
      }).join('') + '</td><td><b class="of-st ' + (d.st === '승인' ? 'y' : d.st === '반려' ? 'x' : '') + '">' + (d.st === '진행' ? '결재 중' : esc(d.st)) + '</b>' + '</td>' +
        (box === 'wait' ? '<td class="of-act"><button type="button" class="primary" data-of="yes">승인</button> <button type="button" data-of="no">반려</button></td>' : box === 'all' ? '<td class="of-act"><button type="button" class="of-del" data-of="docdel">삭제</button></td>' : '') + '</tr>';
    }).join('') + '</tbody></table></div>' : '<div class="lw-empty">' + none + '</div>';
  }
  function all(pw) {
    var g = ++gen; say('#ofMsg', '불러오는 중입니다.', true);
    M().officeAdmin({ act: 'adminDocs' }, pw).then(function (d) { if (g === gen) { DOCS.all = d.docs; docs(); } }, function (e) {
      if (g !== gen) return;
      say('#ofMsg', e.code === 'auth' ? e.message : why(e));
      if (e.code === 'auth') { $('#ofList').innerHTML = '<form class="sh-login" id="ofAdm"><input type="password" autocomplete="off" aria-label="회원 관리 비밀번호" placeholder="회원 관리 비밀번호"><button type="submit" class="primary">열기</button></form>'; $('#ofAdm input').focus(); }
    });
  }
  // 관리자 삭제. 시트에서 그 줄이 없어지고 되돌릴 수 없습니다
  function erase(b) {
    var g = ++gen, id = b.closest('tr').dataset.id; b.disabled = true; say('#ofMsg', '지우는 중입니다.', true);
    M().officeAdmin({ act: 'adminDocDel', id: id }).then(function () { return call({ act: 'docs' }); }).then(function (d) { if (g === gen) { DOCS = d; docs('지웠습니다.'); } },
      function (e) { if (g !== gen) return; if (e.code === 'auth') { DOCS.all = null; return docs(); } b.disabled = false; say('#ofMsg', /알 수 없는 요청/.test(e.message) ? '구글 저장소의 코드를 새 것으로 바꾼 뒤에 지울 수 있습니다.' : e.message); });
  }
  function decide(tr, ok, note) {
    var g = ++gen, id = tr.dataset.id; tr.querySelectorAll('button,textarea').forEach(function (b) { b.disabled = true; }); say('#ofMsg', '처리하는 중입니다.', true);
    call({ act: 'decide', id: id, ok: ok, note: note || '' }).then(function (r) {
      return call({ act: 'docs' }).then(function (d) { if (g === gen) { DOCS = d; docs(ok ? '승인했습니다.' + (r.next ? ' 다음 결재권자 ' + r.next + ' 님에게 올라갔습니다' + told(r) + '.' : ' 결재가 모두 끝났습니다.') : '반려했습니다.'); } });
    }).catch(function (e) { if (g === gen) { say('#ofMsg', why(e)); tr.querySelectorAll('button,textarea').forEach(function (b) { b.disabled = false; }); } });
  }

  /* ---------- 누름과 입력 ---------- */
  // 되돌릴 수 없는 일은 한 번 더 누르게 합니다
  function sure(b, t) { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = t; return false; }
  w.addEventListener('click', function (e) {
    e.stopPropagation();                                       // index.html 의 표·탭 처리가 이 화면의 누름을 자기 것으로 받지 않게
    var b = e.target.closest('[data-of],[data-box]'); if (!b) return;
    if (b.dataset.box) { gen++; box = b.dataset.box; return docs(); }
    var a = b.dataset.of, tr = b.closest('tr');
    if (a === 'again') view();
    else if (a === 'prev') shift(b.dataset.u, -1); else if (a === 'next') shift(b.dataset.u, 1); else if (a === 'now') { if (b.dataset.u === 'week') wk = today(); else ym = today().slice(0, 7); month(); }
    else if (a === 'calv') { if (calv !== b.dataset.v) { calv = b.dataset.v; month(); } }
    else if (a === 'outedit') { var ev = OUTS.filter(function (x) { return x.id === b.dataset.id; })[0]; if (ev) outform(ev); }
    else if (a === 'outcancel') { outform(null); $('#ofOut').elements.name.value = M().me().name; say('#ofMsg', ''); }
    else if (a === 'outdel') { if (sure(b, '지우기')) { b.disabled = true; call({ act: 'outdel', id: b.dataset.id }).then(function () { if (!w.contains(b)) return; BOOK = null; if (editing === b.dataset.id) { outform(null); $('#ofOut').elements.name.value = M().me().name; } else slot(); say('#ofMsg', '지웠습니다.', true); month(); moved(); }, function (x) { b.disabled = false; say('#ofCalMsg', why(x)); }); } }
    else if (a === 'docdel') { if (sure(b, '정말 삭제')) erase(b); }
    else if (a === 'yes' || a === 'no') { var y = a === 'yes', ph = y ? '의견(선택)' : '반려 사유(필수)'; b.closest('td').innerHTML = '<textarea rows="2" maxlength="300" aria-label="' + ph + '" placeholder="' + ph + '"></textarea><button type="button" class="primary" data-of="' + (y ? 'accept">승인' : 'reject">반려') + ' 확정</button> <button type="button" data-of="back">취소</button>'; tr.querySelector('textarea').focus(); }
    else if (a === 'back') docs();
    else if (a === 'accept' || a === 'reject') {
      var note = tr.querySelector('textarea').value.trim();
      if (a === 'reject' && !note) { say('#ofMsg', '반려 사유를 적어 주세요.'); tr.querySelector('textarea').focus(); } else decide(tr, a === 'accept', note);
    }
  });
  w.addEventListener('submit', function (e) {
    var f = e.target; if (f.id === 'ofLeave') submit(f); else if (f.id === 'ofOut') outadd(f); else if (f.id === 'ofAdm') { if (f.querySelector('input').value) all(f.querySelector('input').value); } else return;
    e.preventDefault();
  });
  w.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.of-ev.can,.of-bk.can')) { e.preventDefault(); e.target.click(); } });
  w.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'team') line();
    if (t.name === 'withck') { var ma = $('#ofOut [name=mates]'); ma.disabled = !t.checked; if (t.checked) ma.focus(); }
    if (t.name === 'ts') { var te = $('#ofOut [name=te]'); if (t.value && te.value <= t.value) { var p = span(t.value + '~24:00'); te.value = hm(Math.min(p[0] + 60, 1440)); } }
    if (/^(cat|day|room|ts|te)$/.test(t.name) && t.form && t.form.id === 'ofOut') { say('#ofMsg', ''); slot(); }
    if (t.name === 'from') { var to = $('#ofLeave [name=to]'); to.min = t.value; if (!to.value || to.value < t.value) to.value = t.value; }
  });

  /* ---------- 결재라인(시스템 관리 창의 「결재라인」, member.js 가 부름) ---------- */
  // ask 를 주면 관리자 창(관리자가 자기 로그인으로 설정), 없으면 시스템 코딩 창
  function lines(el, ask) {
    var D = null, T = ask ? '결재권자 설정' : '결재라인', A = ask ? { list: 'lines', save: 'lineset', del: 'linedel' } : { list: 'adminLines', save: 'adminSave', del: 'adminDel' };
    el.setAttribute('data-private', '');
    function go(o) { var m = el.querySelector('.st-err'); if (m) m.textContent = '처리하는 중입니다.'; return (ask || M().officeAdmin)(o).then(function (d) { D = d; draw(); }, function (e) { if (D) el.querySelector('.st-err').textContent = why(e); else el.innerHTML = '<h4>' + T + '</h4><div class="st-err">' + esc(/알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 쓸 수 있습니다.' : e.message) + '</div>'; }); }
    function row(x) {
      var no = ask && x.fix, dis = no ? ' disabled' : '';
      return '<tr data-old="' + esc(x.team) + '"><td><input' + dis + ' class="st-nm" maxlength="40" aria-label="팀 이름" placeholder="' + (x.team ? '' : '새 팀 이름') + '" value="' + esc(x.team) + '"></td>' + [0, 1, 2].map(function (i) {
        var s = x.steps[i], gone = s && !D.members.some(function (m) { return m.no === s.no; });
        return '<td><select' + dis + ' aria-label="' + (i + 1) + '차 결재권자"><option value="">' + (i ? '없음' : '선택') + '</option>' + (gone ? '<option value="' + esc(s.no) + '" selected>' + esc(s.name) + ' (회원 아님)</option>' : '') + D.members.map(function (m) { return '<option value="' + esc(m.no) + '"' + (s && s.no === m.no ? ' selected' : '') + '>' + esc(m.name) + ' (' + esc(m.id) + (m.mail ? '' : ', 이메일 없음') + ')</option>'; }).join('') + '</select></td>';
      }).join('') + (D.own === undefined ? '' : ask ? '' : '<td><label class="of-fix"><input type="checkbox"' + (x.fix ? ' checked' : '') + '>고정</label></td>') + (D.own === undefined ? '' : '<td class="of-by">' + (x.by ? esc(x.by) + '<small>' + esc(time(x.at)) + '</small>' : '-') + '</td>') + (no ? '<td><small>바꿀 수 없음</small></td></tr>' : '<td class="st-act"><button type="button" data-l="save">' + (x.team ? '저장' : '추가') + '</button>' + (x.team ? '<button type="button" data-l="del">삭제</button>' : '') + '</td></tr>');
    }
    function draw() {
      el.innerHTML = '<h4>' + T + '</h4><div class="st-sum">팀마다 1차부터 3차까지 결재권자를 정합니다. 바꾼 라인은 그 뒤에 올린 문서부터 적용됩니다. 차례가 된 결재권자에게 이메일로 알리며, 이메일이 없는 회원은 본인이 「내 정보」에서 적어야 합니다.' + (ask || D.own === undefined ? '' : ' 관리자도 관리자 창에서 바꿀 수 있습니다. 「고정」을 체크하고 저장한 팀은 관리자가 바꾸거나 지우지 못합니다.') + '</div><div class="st-pane"><table class="st-days st-wide of-lines"><thead><tr><th>팀</th><th>1차</th><th>2차</th><th>3차</th>' + (D.own === undefined ? '' : (ask ? '' : '<th>고정</th>') + '<th>바꾼 사람</th>') + '<th></th></tr></thead><tbody>' + D.lines.concat([{ team: '', steps: [] }]).map(row).join('') + '</tbody></table></div><div class="st-err" role="status"></div>';
    }
    el.onclick = function (e) {
      var b = e.target.closest('[data-l]'); if (!b) return;
      var tr = b.closest('tr'), old = tr.dataset.old, s = Array.prototype.map.call(tr.querySelectorAll('select'), function (x) { return x.value; }), err = el.querySelector('.st-err');
      if (b.dataset.l === 'del') { if (sure(b, '정말 삭제')) go({ act: A.del, old: old }); return; }
      if (!tr.querySelector('input').value.trim()) { err.textContent = '팀 이름을 적어 주세요.'; return; }
      if (!s[0] || (s[2] && !s[1])) { err.textContent = '결재권자는 1차부터 차례로 선택해 주세요.'; return; }
      var fx = tr.querySelector('.of-fix input'), o = { act: A.save, old: old, team: tr.querySelector('input').value, nos: s.filter(Boolean) }; if (fx) o.fix = fx.checked; go(o);
    };
    el.innerHTML = '<h4>' + T + '</h4><div class="st-err">불러오는 중입니다.</div>'; go({ act: A.list });
  }

  /* ---------- 열기와 잠그기 ---------- */
  function view() {
    if (mode === 'leave') leave(); else if (mode === 'outing') outing(); else if (mode === 'approve') approve(); else if (mode === 'chat') CH.open(w);
    else if (mode === 'work' && window.NLRC_WORK) window.NLRC_WORK.open(w, { load: load, call: call, why: why, sure: sure });
  }
  function open() { gen++; DOCS = null; if (CH) CH.hide(); w.innerHTML = ''; if (!mode) return; if (ready(mode) || V.on()) view(); else V.gate(w, NAME[mode], function () { if (mode) view(); }); }
  if (!READY && V) V.onLock(function () { if (M()) M().forget(); if (CH && !ready('chat')) CH.stop(); if (!ready(mode)) open(); });
  if (CH) CH.bind(w);
  // 모두에게 열면, 로그인하자마자 연결해 접속 표시와 「새 글」 표시가 나오게 합니다
  if (CH && ready('chat')) { var t = setInterval(function () { if (M() && M().me()) { clearInterval(t); if (window.NLRC_PERM.ok('chat')) CH.start().catch(function () { }); } }, 1000); }
  window.NLRC_OFFICE = { tabs: TABS, ready: ready, show: function (m) { if (m === mode) return; mode = m; w.style.display = m ? 'block' : 'none'; open(); }, lines: lines, same: same };
})();
