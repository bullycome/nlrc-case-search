// 왼쪽 메뉴 「내부관리」: 휴가 등 신청, 업무 일정(외근 등록), 업무현황, 결재/승인, 메신저(chat.js). vault.js, chat.js, work.js(업무현황) 뒤에, laws.js 보다 먼저 불러야 합니다.
// 저장소는 회원 저장소와 같은 구글 프로젝트입니다(tools/member/Office.gs). 누구인지는 회원 로그인으로 확인하고, 결재 차례와 조회 기간도 구글 쪽에서 가립니다.
// 신청·외근 내용은 이 저장소와 브라우저 저장소에 남기지 않습니다. 화면에 data-private 을 달아 이용 기록에도 넣지 않습니다.
(function () {
  'use strict';
  // ▼ true 로 바꾸면 이름 뒤 (준비중)과 관리자 비밀번호가 없어지고 회원 모두가 씁니다
  var READY = false;
  // 법정 휴가 이름은 근로기준법 제60조·제73조·제74조, 남녀고용평등법 제18조의2부터 제18조의4까지, 제22조의2를 따릅니다(2026. 12. 31. 시행 중인 법)
  var KINDS = ['연차휴가', '반차(오전)', '반차(오후)', '경조휴가', '병가', '공가', '생리휴가', '출산전후휴가', '유산·사산휴가', '배우자 출산전후휴가', '배우자 유산·사산휴가', '난임치료휴가', '가족돌봄휴가'];
  var NAME = { leave: '휴가 등 신청', outing: '업무 일정', work: '업무현황', approve: '결재/승인', chat: '메신저' }, TABS = {};
  Object.keys(NAME).forEach(function (k) { TABS[k] = NAME[k] + (READY ? '' : ' (준비중)'); });
  var V = window.NLRC_VAULT, CH = window.NLRC_CHAT;
  if (!CH) { delete NAME.chat; delete TABS.chat; }
  if (!V && !READY) return;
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
        (TEAMS.length ? '' : '<div class="sh-guide">아직 등록된 팀이 없습니다. 오른쪽 아래 「관리자」의 「결재라인」에서 팀과 결재권자를 먼저 등록해야 상신할 수 있습니다.</div>') +
        '<div class="sh-row of-row"><label>성명<input name="name" value="' + esc(d.name) + '" readonly><small>로그인한 회원의 이름입니다.</small></label>' +
        '<label>소속팀<select name="team" required><option value="">고르기</option>' + TEAMS.map(function (t) { return '<option' + (t.team === team ? ' selected' : '') + '>' + esc(t.team) + '</option>'; }).join('') + '</select></label>' +
        '<label>휴가 종류<select name="kind" required><option value="">고르기</option>' + KINDS.map(function (k) { return '<option>' + k + '</option>'; }).join('') + '<option value="*">기타(직접 적기)</option></select></label>' +
        '<label id="ofEtc" hidden>종류 적기<input name="etc" maxlength="40"></label></div>' +
        '<div class="sh-row of-row"><label>휴가 시작일<input type="date" name="from" required></label><label>휴가 종료일<input type="date" name="to" required></label></div>' +
        '<label>기타(사유 등)<textarea name="memo" rows="2" maxlength="500" placeholder="필요한 경우에만 적습니다."></textarea></label>' +
        '<div class="of-line" id="ofLine"></div><div class="sh-acts"><button type="submit" class="primary">상신</button><span class="sh-msg" id="ofMsg" role="status"></span></div></form>';
      line();
    });
  }
  function line() {
    var s = $('#ofLeave [name=team]'), t = TEAMS.filter(function (x) { return x.team === s.value; })[0];
    $('#ofLine').innerHTML = t ? '결재라인: ' + t.steps.map(function (n, i) { return '<b>' + (i + 1) + '차</b> ' + esc(n); }).join(' → ') : '';
  }
  function submit(f) {
    var v = function (n) { return f.elements[n].value; }, b = f.querySelector('[type=submit]'), g = gen, kind = v('kind') === '*' ? v('etc').trim() : v('kind');
    if (!kind) return say('#ofMsg', '휴가 종류를 적어 주세요.');
    if (v('to') < v('from')) return say('#ofMsg', '휴가 종료일이 시작일보다 빠릅니다.');
    b.disabled = true; team = v('team'); say('#ofMsg', '상신하는 중입니다.', true);
    call({ act: 'submit', team: team, kind: kind, from: v('from'), to: v('to'), memo: v('memo') }).then(function (d) {
      if (g !== gen) return;
      ['kind', 'etc', 'from', 'to', 'memo'].forEach(function (n) { f.elements[n].value = ''; }); $('#ofEtc').hidden = true; b.disabled = false;
      say('#ofMsg', '상신했습니다. 1차 결재권자 ' + d.first + ' 님에게 올라갔습니다' + told(d) + '. 결과는 「결재/승인」에서 볼 수 있습니다.', true);
    }, function (e) { if (g === gen) { b.disabled = false; say('#ofMsg', why(e)); } });
  }

  /* ---------- 외근 등록 ---------- */
  function outing() {
    ym = ym || today().slice(0, 7); editing = '';
    var me = M() && M().me();
    w.innerHTML = '<form class="lw-card sh-form of-form" id="ofOut"><h2 id="ofOutH">외근 등록</h2><div class="sh-row of-row"><label>날짜<input type="date" name="day" value="' + today() + '" required></label>' +
      '<label>이름<input name="name" maxlength="40" value="' + esc(me ? me.name : '') + '" required></label><label>외근지<input name="place" maxlength="100" required></label>' +
      '<label>소요시간<input name="time" maxlength="40" placeholder="예: 2시간, 14:00~16:00" required></label><label>비고(선택)<input name="memo" maxlength="200"></label></div>' +
      '<div class="of-mate" id="ofMate" hidden><label><input type="checkbox" name="withck"> 동행자 있음</label><input name="mates" maxlength="200" aria-label="동행자 이름" placeholder="동행자 이름 (여러 명이면 쉼표로 구분)" disabled></div>' +
      '<div class="sh-acts"><button type="submit" class="primary">등록</button><button type="button" data-of="outcancel" hidden>취소</button><span class="sh-msg" id="ofMsg" role="status"></span></div></form><div class="lw-card of-cal" id="ofCal"></div>';
    month();
  }
  function month(then) {
    var g = ++gen, c = $('#ofCal'), y = +ym.slice(0, 4), m = +ym.slice(5);
    var head = '<div class="of-calh"><button type="button" data-of="prev" aria-label="이전 달">‹</button><h2>' + y + '년 ' + m + '월</h2><button type="button" data-of="next" aria-label="다음 달">›</button><button type="button" data-of="now">이번 달</button><span class="sh-msg" id="ofCalMsg" role="status"></span></div>';
    c.innerHTML = head + '<div class="lw-empty">불러오는 중입니다.</div>';
    return call({ act: 'outs', ym: ym }).then(function (d) {
      if (g !== gen) return;
      OUTS = d.items; EDIT = !!d.edit; $('#ofMate').hidden = !EDIT;                       // 구글 코드가 옛 버전이면 동행자 칸과 수정은 나오지 않습니다
      var first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), last = new Date(Date.UTC(y, m, 0)).getUTCDate(), W = '일월화수목금토', by = {}, h = '', t = today();
      d.items.forEach(function (x) { (by[x.day] = by[x.day] || []).push(x); });
      for (var i = 0; i < Math.ceil((first + last) / 7) * 7; i++) {
        var n = i - first + 1, k = ym + '-' + two(n), a = n > 0 && n <= last ? by[k] || [] : null, wd = i % 7;
        h += !a ? '<div class="of-d no"></div>' : '<div class="of-d' + (a.length ? '' : ' empty') + (k === t ? ' today' : '') + (wd === 0 ? ' sun' : wd === 6 ? ' sat' : '') + '"><span class="n">' + n + '<i> (' + W[wd] + ')</i></span>' + a.map(function (x) {
          var can = EDIT && x.mine;
          return '<div class="of-ev' + (can ? ' can" role="button" tabindex="0" data-of="outedit" data-id="' + esc(x.id) : '') + '" title="' + esc([x.name, x.mates && '동행 ' + x.mates, x.place, x.time, x.memo].filter(Boolean).join(' / ') + (can ? ' (눌러서 수정)' : '')) + '"><b>' + esc([x.name, x.mates].filter(Boolean).join(', ')) + '</b> ' + esc(x.place) + '<small>' + esc(x.time) + (x.memo ? ', ' + esc(x.memo) : '') + '</small>' + (x.mine ? '<button type="button" data-of="outdel" data-id="' + esc(x.id) + '" aria-label="' + esc(x.name + ' ' + x.place) + ' 외근 지우기">×</button>' : '') + '</div>';
        }).join('') + '</div>';
      }
      c.innerHTML = head + '<div class="of-g of-w">' + W.split('').map(function (x) { return '<div>' + x + '</div>'; }).join('') + '</div><div class="of-g">' + h + '</div>' + (d.items.length ? '' : '<p class="sh-meta of-none">이 달에 등록된 외근이 없습니다.</p>');
      if (then) then();
    }, function (e) { if (g === gen) c.innerHTML = head + '<div class="lw-empty">' + esc(why(e)) + '</div>'; });
  }
  function shift(n) { var d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)); ym = d.toISOString().slice(0, 7); month(); }
  // 달력의 외근을 누르면 위 칸에 불러와 고칩니다. 본인이 등록한 것만 됩니다
  var OUTS = [], EDIT = false, editing = '';
  function outform(x) {
    var f = $('#ofOut'), E = f.elements; editing = x ? x.id : '';
    $('#ofOutH').textContent = x ? '외근 수정' : '외근 등록'; f.querySelector('[type=submit]').textContent = x ? '수정 저장' : '등록'; f.querySelector('[data-of=outcancel]').hidden = !x;
    if (x) { E.day.value = x.day; E.name.value = x.name; }
    ['place', 'time', 'memo'].forEach(function (n) { E[n].value = x ? x[n] : ''; });
    E.withck.checked = !!(x && x.mates); E.mates.disabled = !E.withck.checked; E.mates.value = x ? x.mates : '';
    if (x) { say('#ofMsg', ''); f.scrollIntoView({ block: 'center' }); E.place.focus({ preventScroll: true }); }
  }
  function outadd(f) {
    var id = editing, o = { act: id ? 'outedit' : 'outadd', id: id, mates: f.elements.withck.checked ? f.elements.mates.value : '' }, b = f.querySelector('[type=submit]'); ['day', 'name', 'place', 'time', 'memo'].forEach(function (n) { o[n] = f.elements[n].value; });
    if (f.elements.withck.checked && !o.mates.trim()) { say('#ofMsg', '동행자 이름을 적어 주세요.'); return f.elements.mates.focus(); }
    b.disabled = true; say('#ofMsg', id ? '고치는 중입니다.' : '등록하는 중입니다.', true);
    call(o).then(function () {
      if (!f.isConnected) return;
      b.disabled = false; if (editing === id) { outform(null); if (id) f.elements.name.value = M().me().name; }
      ym = o.day.slice(0, 7); say('#ofMsg', day(o.day) + ' 외근을 ' + (id ? '고쳤습니다.' : '등록했습니다.'), true); month();
    }, function (e) { if (f.isConnected) { b.disabled = false; say('#ofMsg', why(e)); } });
  }

  /* ---------- 결재/승인 ---------- */
  var DOCS = null, BOX = [['mine', '내가 올린 문서'], ['wait', '결재 대기'], ['done', '내가 결재한 문서']];
  function approve() { wait(); load({ act: 'docs' }, function (d) { DOCS = d; docs(); }); }
  function docs(note) {
    w.innerHTML = '<div class="lw-card"><div class="tabs">' + BOX.map(function (b) { return '<button type="button" class="tab' + (box === b[0] ? ' on' : '') + '" data-box="' + b[0] + '">' + b[1] + (DOCS[b[0]] ? '<span class="n">' + DOCS[b[0]].length + '</span>' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="sh-meta">' + (box === 'all' ? '기간 제한 없이 모든 문서를 봅니다.' : '상신한 날부터 1년 안의 문서를 봅니다.') + '</div><span class="sh-msg ok" id="ofMsg" role="status">' + esc(note || '') + '</span><div id="ofList"></div><button type="button" class="of-all" data-box="all">전체 문서</button></div>';
    if (box === 'all' && !DOCS.all) return all();
    var a = DOCS[box], none = { mine: '올린 문서가 없습니다.', wait: '결재할 문서가 없습니다.', done: '결재한 문서가 없습니다.', all: '문서가 없습니다.' }[box];
    $('#ofList').innerHTML = a.length ? '<div class="of-scroll"><table class="of-t"><thead><tr><th>상신</th><th>성명</th><th>소속팀</th><th>휴가 종류</th><th>휴가기간</th><th>기타(사유 등)</th><th>결재 현황</th><th>상태</th>' + (box === 'wait' ? '<th>결재</th>' : box === 'all' ? '<th></th>' : '') + '</tr></thead><tbody>' + a.map(function (d) {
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
    else if (a === 'prev') shift(-1); else if (a === 'next') shift(1); else if (a === 'now') { ym = today().slice(0, 7); month(); }
    else if (a === 'outedit') { var ev = OUTS.filter(function (x) { return x.id === b.dataset.id; })[0]; if (ev) outform(ev); }
    else if (a === 'outcancel') { outform(null); $('#ofOut').elements.name.value = M().me().name; say('#ofMsg', ''); }
    else if (a === 'outdel') { if (sure(b, '지우기')) { b.disabled = true; call({ act: 'outdel', id: b.dataset.id }).then(function () { if (!w.contains(b)) return; if (editing === b.dataset.id) outform(null); month(); }, function (x) { b.disabled = false; say('#ofCalMsg', why(x)); }); } }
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
  w.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.of-ev.can')) { e.preventDefault(); e.target.click(); } });
  w.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'team') line();
    if (t.name === 'withck') { var ma = $('#ofOut [name=mates]'); ma.disabled = !t.checked; if (t.checked) ma.focus(); }
    if (t.name === 'kind') { $('#ofEtc').hidden = t.value !== '*'; if (t.value === '*') $('#ofEtc input').focus(); }
    if (t.name === 'from') { var to = $('#ofLeave [name=to]'); to.min = t.value; if (!to.value || to.value < t.value) to.value = t.value; }
  });

  /* ---------- 결재라인(관리자 팝업, member.js 가 회원 관리 아래에 부름) ---------- */
  function lines(el) {
    var D = null;
    el.setAttribute('data-private', '');
    function go(o) { var m = el.querySelector('.st-err'); if (m) m.textContent = '처리하는 중입니다.'; return M().officeAdmin(o).then(function (d) { D = d; draw(); }, function (e) { if (D) el.querySelector('.st-err').textContent = why(e); else el.innerHTML = '<h4>결재라인</h4><div class="st-err">' + esc(why(e)) + '</div>'; }); }
    function row(x) {
      return '<tr data-old="' + esc(x.team) + '"><td><input class="st-nm" maxlength="40" aria-label="팀 이름" placeholder="' + (x.team ? '' : '새 팀 이름') + '" value="' + esc(x.team) + '"></td>' + [0, 1, 2].map(function (i) {
        var s = x.steps[i], gone = s && !D.members.some(function (m) { return m.no === s.no; });
        return '<td><select aria-label="' + (i + 1) + '차 결재권자"><option value="">' + (i ? '없음' : '고르기') + '</option>' + (gone ? '<option value="' + esc(s.no) + '" selected>' + esc(s.name) + ' (회원 아님)</option>' : '') + D.members.map(function (m) { return '<option value="' + esc(m.no) + '"' + (s && s.no === m.no ? ' selected' : '') + '>' + esc(m.name) + ' (' + esc(m.id) + (m.mail ? '' : ', 이메일 없음') + ')</option>'; }).join('') + '</select></td>';
      }).join('') + '<td class="st-act"><button type="button" data-l="save">' + (x.team ? '저장' : '추가') + '</button>' + (x.team ? '<button type="button" data-l="del">삭제</button>' : '') + '</td></tr>';
    }
    function draw() {
      el.innerHTML = '<h4>결재라인</h4><div class="st-sum">팀마다 1차부터 3차까지 결재권자를 정합니다. 바꾼 라인은 그 뒤에 올린 문서부터 적용됩니다. 차례가 된 결재권자에게 이메일로 알리며, 이메일이 없는 회원은 본인이 「내 정보」에서 적어야 합니다.</div><div class="st-pane"><table class="st-days st-wide of-lines"><thead><tr><th>팀</th><th>1차</th><th>2차</th><th>3차</th><th></th></tr></thead><tbody>' + D.lines.concat([{ team: '', steps: [] }]).map(row).join('') + '</tbody></table></div><div class="st-err" role="status"></div>';
    }
    el.onclick = function (e) {
      var b = e.target.closest('[data-l]'); if (!b) return;
      var tr = b.closest('tr'), old = tr.dataset.old, s = Array.prototype.map.call(tr.querySelectorAll('select'), function (x) { return x.value; }), err = el.querySelector('.st-err');
      if (b.dataset.l === 'del') { if (sure(b, '정말 삭제')) go({ act: 'adminDel', old: old }); return; }
      if (!tr.querySelector('input').value.trim()) { err.textContent = '팀 이름을 적어 주세요.'; return; }
      if (!s[0] || (s[2] && !s[1])) { err.textContent = '결재권자는 1차부터 차례로 골라 주세요.'; return; }
      go({ act: 'adminSave', old: old, team: tr.querySelector('input').value, nos: s.filter(Boolean) });
    };
    el.innerHTML = '<h4>결재라인</h4><div class="st-err">불러오는 중입니다.</div>'; go({ act: 'adminLines' });
  }

  /* ---------- 열기와 잠그기 ---------- */
  function view() {
    if (mode === 'leave') leave(); else if (mode === 'outing') outing(); else if (mode === 'approve') approve(); else if (mode === 'chat') CH.open(w);
    else if (mode === 'work' && window.NLRC_WORK) window.NLRC_WORK.open(w, { load: load, call: call, why: why, sure: sure });
  }
  function open() { gen++; DOCS = null; if (CH) CH.hide(); w.innerHTML = ''; if (!mode) return; if (READY || V.on()) view(); else V.gate(w, NAME[mode], function () { if (mode) view(); }); }
  if (!READY) V.onLock(function () { if (M()) M().forget(); if (CH) CH.stop(); open(); });
  if (CH) CH.bind(w);
  // 모두에게 열면, 로그인하자마자 연결해 접속 표시와 「새 글」 표시가 나오게 합니다
  if (CH && READY) { var t = setInterval(function () { if (M() && M().me()) { clearInterval(t); CH.start().catch(function () { }); } }, 1000); }
  window.NLRC_OFFICE = { tabs: TABS, show: function (m) { if (m === mode) return; mode = m; w.style.display = m ? 'block' : 'none'; open(); }, lines: function (el) { var a = document.createElement('div'), b = document.createElement('div'); el.innerHTML = ''; el.append(a, b); lines(a); if (window.NLRC_WORK) window.NLRC_WORK.perms(b, why); } };
})();
