// 회원가입·로그인. 첫 화면(#lock)의 비밀번호 칸 대신 로그인·회원가입 칸을 보여 줍니다. 저장소는 tools/member/Code.gs.
// OPEN 이 false 이면 아무것도 바꾸지 않고, 첫 화면은 지금처럼 공용 비밀번호로 열립니다.
//
// 로그인 유지: 로그인 표는 localStorage 에 두되, 브라우저를 닫으면 사라지는 쿠키(세션 쿠키)가 함께 있을 때만 씁니다.
//   그래서 새로 고치거나 탭을 새로 열어도 이어지고, 브라우저를 닫으면 다시 로그인해야 합니다. 쿠키에는 표시만 넣고 로그인 표는 넣지 않습니다.
// 비밀번호 원문은 이 브라우저 밖으로 보내지 않습니다(PBKDF2 로 바꾼 값만 보냄).
(function () {
  'use strict';
  // ▼ Apps Script 웹 앱 주소(https://script.google.com/macros/s/.../exec)
  var API = 'https://script.google.com/macros/s/AKfycbwG5UIA2crp5FmqOo7eae5kaamdn1IcetYA9kevyDSB1Shh0v6X0LxatwhsxDyrsCLulw/exec';
  // ▼ true 로 바꾸면 모두에게 적용됩니다. false 인 동안은 주소 끝에 ?member=test 를 붙인 경우에만 보입니다(시험용)
  var OPEN = true;
  // ▼ 개인정보 처리방침에 적을 문의처(부서나 이름, 전화번호 등). 적용할 때 함께 적습니다.
  var CONTACT = '편민수(010-9544-5447)';

  if (!API || !(OPEN || /[?&]member=test\b/.test(location.search))) return;
  var TOKEN = 'nlrcMember', TAB = 'nlrcTab', MARK = 'nlrcLogin', PATH = location.pathname.replace(/[^/]*$/, '');
  var lb = document.querySelector('#lock .lb'), old = document.getElementById('lockForm');
  if (!lb || !old) return;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var me = null;
  function when(s) { return +s.slice(5, 7) + '. ' + +s.slice(8, 10) + '. ' + s.slice(11, 16); }          // 2027-01-07T16:20:00 → 1. 7. 16:20

  /* ---------- 로그인 유지 ---------- */
  function mark(on) { document.cookie = MARK + '=' + (on ? '1' : '; max-age=0') + '; path=' + PATH + '; samesite=strict' + (location.protocol === 'https:' ? '; secure' : ''); }
  function marked() { return new RegExp('(?:^|; )' + MARK + '=1').test(document.cookie); }
  function token() {
    try {
      var t = localStorage.getItem(TOKEN);
      if (t && !marked()) { localStorage.removeItem(TOKEN); t = null; }       // 브라우저를 닫았다가 다시 연 경우
      return t || '';
    } catch (e) { return ''; }
  }
  function away() { try { sessionStorage.removeItem('nlrcCame'); } catch (e) { } }      // 다시 로그인하면 메인화면부터 열리게 합니다(laws.js)
  function keep(t) { if (!t) { hold(null); away(); } try { mark(!!t); if (t) localStorage.setItem(TOKEN, t); else localStorage.removeItem(TOKEN); } catch (e) { } }
  // 한 탭에서 로그아웃하면 다른 탭도 잠급니다
  window.addEventListener('storage', function (e) { if (me && e.key === TOKEN && !e.newValue) location.reload(); });

  /* ---------- 저장소 ---------- */
  function send(o) {
    var b = JSON.stringify(o), p = fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: b })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .catch(function () { throw new Error('로그인 서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.'); })
      .then(function (d) { if (!d.ok) { var e = new Error(d.error || '처리하지 못했습니다.'); e.code = d.code; throw e; } return d; });
    return window.NLRC_BAR ? window.NLRC_BAR.watch(o, b.length, p) : p;      // 진행바(progress.js)
  }
  // 로그인을 확인하는 답에 메인화면의 내용도 함께 받습니다(Office.gs 의 ofStart_). 이 내용은 브라우저에 저장하지 않고, brief.js 가 한 번만 가져다 씁니다. 구글 코드가 옛 버전이면 null 이라 전처럼 따로 묻습니다
  var START = null;
  function begin(o, main) {
    var d = new Date(Date.now() + 9 * 3600e3), mon = d - (d.getUTCDay() + 6) % 7 * 864e5, ym = function (t) { return new Date(t).toISOString().slice(0, 7); };
    if (main) o.start = [ym(mon), ym(mon + 6 * 864e5)].filter(function (m, i, a) { return a.indexOf(m) === i; });
    var p = send(o), s = START = main ? p.then(function (d) { var x = d.start; delete d.start; s.at = Date.now(); return x && x.brief ? x : null; }, function () { return null; }) : null;
    return s ? s.then(function () { return p; }) : p;
  }
  function start() { var s = START; START = null; return s && !(Date.now() - s.at > 60e3) ? s : null; }
  // 구글 코드는 한동안 쓰지 않으면 첫 요청이 1초쯤 더 걸립니다. 아이디를 적기 시작하면 빈 요청을 보내 미리 깨워 둡니다
  var woke = 0; function wake() { if (Date.now() - woke < 240e3) return; woke = Date.now(); fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: '{"t":"info"}' }).catch(function () { }); }
  function normId(v) { return String(v).normalize('NFC').trim().slice(0, 40).toLowerCase(); }
  function derive(id, pw) {
    if (!window.crypto || !crypto.subtle) return Promise.reject(new Error('이 브라우저에서는 로그인할 수 없습니다. 크롬, 엣지, 사파리 최신 버전에서 열어 주세요.'));
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(String(pw).normalize('NFC')), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('nlrc-member-v1:' + normId(id)), iterations: 250000 }, k, 256);
    }).then(function (b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
  }

  /* ---------- 첫 화면 ---------- */
  document.body.classList.add('sys-off');                                 // 「시스템 코딩」 단추는 시스템 관리자 계정으로 로그인한 뒤에만 나옵니다
  lb.querySelector('p').hidden = true; old.hidden = true;
  var agree = lb.querySelector('.tm-agree'), err0 = document.getElementById('pwErr'); if (agree) agree.hidden = true; if (err0) err0.hidden = true;
  var box = document.createElement('div'); box.id = 'mbBox'; lb.appendChild(box);
  var TERMS = '<button type="button" class="tm-link" data-terms>이용약관</button>', PRIV = '<button type="button" class="tm-link" data-mbpriv>';

  function tabs(on) {
    return '<div class="mb-tabs" role="tablist"><button type="button" role="tab" data-mb="login" aria-selected="' + (on === 'login') + '">로그인</button><button type="button" role="tab" data-mb="join" aria-selected="' + (on === 'join') + '">회원가입</button></div>';
  }
  var RQ = '<i class="mb-rq" title="필수" aria-hidden="true">*</i>';                                     // 필수 칸 표시
  function field(id, label, type, ac, hint, rq) {
    return '<label for="' + id + '">' + label + (rq ? RQ : '') + '</label><input id="' + id + '" type="' + type + '" autocomplete="' + ac + '" required' + (type === 'text' ? ' maxlength="40"' : '') + '>' + (hint ? '<small>' + hint + '</small>' : '');
  }
  // 이메일·직급·직책·소속팀(결재 알림과 결재라인에 씀). 구글 쪽 코드가 이 칸을 받을 수 있을 때만 보입니다
  var infoP = null; function canInfo() { return infoP || (infoP = send({ t: 'info' }).then(function (d) { return d; }, function () { infoP = null; return {}; })); }       // 회원가입 칸을 열 때만 묻습니다
  var PROFWHY = '결재 문서 알림과 결재라인 확인';
  // 직급과 직책은 구글 쪽에서 정합니다(info 의 rank 가 'auto'). 아래 직급 칸은 구글 코드를 바꾸기 전까지만 쓰입니다.
  // 직급은 필수, 직책은 선택, 소속팀은 준파트너부터 선택(노무사님 결정, 2027. 1. 1.). Code.gs 의 RANKS, TEAMLESS 와 같아야 합니다
  var RANKS = ['담당노무사', '책임노무사', '수석노무사', '준파트너', '파트너보', '파트너'], TEAMLESS = ['준파트너', '파트너보', '파트너'];
  function items(rank) { return rank === 'auto' ? '이메일, 소속팀' : rank ? '이메일, 직급, 직책(선택), 소속팀' : '이메일, 직책, 소속팀'; }
  // rank 는 구글 쪽 코드가 직급을 받을 수 있는지. 못 받으면 전처럼 직책과 소속팀을 모두 적습니다
  function profile(p, rank) {
    if (rank === 'auto') return '<label for="mbMail">이메일' + RQ + '</label><input id="mbMail" type="email" autocomplete="email" maxlength="100" required value="' + esc(p.mail) + '"><label for="mbTeam">소속팀' + (p.free ? ' <span>(선택)</span>' : RQ) + '</label><input id="mbTeam" type="text" autocomplete="off" maxlength="40"' + (p.free === false ? ' required' : '') + (p.tlock ? ' readonly' : '') + ' list="mbTeams" value="' + esc(p.team) + '"><datalist id="mbTeams"></datalist>' + (p.tlock ? '<small>팀장과 선임팀장의 소속팀은 직접 바꿀 수 없습니다. 바뀌었으면 관리자에게 알려 주세요.</small>' : '') + (p.free === undefined ? '<small>준파트너 이상은 비워도 됩니다.</small>' : '');
    var r = p.rank || '', role = p.role || ''; if (rank && !r && RANKS.indexOf(role) >= 0) { r = role; role = ''; }   // 전에 직책 칸에 적은 직급은 직급 칸으로 옮겨 보여 줍니다
    return '<label for="mbMail">이메일' + RQ + '</label><input id="mbMail" type="email" autocomplete="email" maxlength="100" required value="' + esc(p.mail) + '">' + (rank ? '<label for="mbRank">직급' + RQ + '</label><select id="mbRank" required><option value="">선택</option>' + RANKS.map(function (x) { return '<option' + (x === r ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' : '') +
      '<label for="mbRole">직책' + (rank ? ' <span>(선택)</span>' : RQ) + '</label><input id="mbRole" type="text" autocomplete="organization-title" maxlength="40"' + (rank ? '' : ' required') + ' value="' + esc(role) + '">' +
      '<label for="mbTeam">소속팀' + (TEAMLESS.indexOf(r) < 0 ? RQ : ' <span>(선택)</span>') + '</label><input id="mbTeam" type="text" autocomplete="off" maxlength="40"' + (TEAMLESS.indexOf(r) < 0 ? ' required' : '') + ' list="mbTeams" value="' + esc(p.team) + '"><datalist id="mbTeams"></datalist>';
  }
  document.addEventListener('change', function (e) {
    if (e.target.id !== 'mbRank') return;
    var f = e.target.form, need = TEAMLESS.indexOf(e.target.value) < 0; f.querySelector('#mbTeam').required = need; f.querySelector('label[for=mbTeam]').innerHTML = '소속팀' + (need ? RQ : ' <span>(선택)</span>');
  });
  function profIn(v, root) { var o = { mail: v('mbMail'), team: v('mbTeam') }; if (root.querySelector('#mbRole')) o.role = v('mbRole'); if (root.querySelector('#mbRank')) o.rank = v('mbRank'); return o; }
  // 생일(선택 항목. 개인정보 보호법 제16조제2항·제3항, 제22조제5항: 적지 않아도 가입되고, 동의를 따로 받습니다). 월·일만 받고 태어난 해는 받지 않습니다
  function birth(b) {
    var p = b ? b.d.split('-') : ['', ''], opt = function (n, v, u) { var h = '<option value="">' + u + '</option>'; for (var i = 1; i <= n; i++) { var s = ('0' + i).slice(-2); h += '<option value="' + s + '"' + (s === v ? ' selected' : '') + '>' + i + u + '</option>'; } return h; };
    return '<fieldset class="mb-bd"><legend>생일 <span>(선택)</span></legend><div><select id="mbBK" aria-label="양력·음력 구분">' + ['양력', '음력', '음력 윤달'].map(function (k) { return '<option' + (b && b.k === k ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select><select id="mbBM" aria-label="생일의 월">' + opt(12, p[0], '월') + '</select><select id="mbBD" aria-label="생일의 일">' + opt(31, p[1], '일') + '</select></div>' +
      '<div class="mb-ck"><input type="checkbox" id="mbBA"' + (b ? ' checked' : '') + '><label for="mbBA">생일 수집·이용에 동의합니다(선택).</label></div><p class="mb-note">목적: 생일에 로그인한 구성원에게 이름을 알림 / 보유 기간: 지우거나 탈퇴할 때까지. 적지 않거나 동의하지 않아도 가입과 이용에 불이익이 없습니다.</p></fieldset>';
  }
  // 적은 생일을 { birth, birthAgree } 로. 비워 두면 빈 값, 덜 적었으면 오류
  function birthIn(root) {
    var v = function (i) { return root.querySelector('#' + i).value; }, m = v('mbBM'), d = v('mbBD'), ag = root.querySelector('#mbBA').checked;
    if (!m && !d) return { birth: null };
    if (!m || !d) throw new Error('생일의 월과 일을 모두 선택해 주세요.');
    if (!ag) throw new Error('생일을 적으려면 생일 수집·이용에 동의해 주세요. 원하지 않으면 생일을 비워 두세요.');
    return { birth: { d: m + '-' + d, k: v('mbBK') }, birthAgree: true };
  }
  function show(what, note) {
    if (what === 'wait') { box.innerHTML = '<p class="mb-wait" role="status">' + esc(note) + '</p>'; return; }
    if (what === 'retry') {
      box.innerHTML = '<p class="mb-wait" role="alert">' + esc(note) + '</p><button type="button" class="primary" data-mb="again">다시 시도</button>'; return;
    }
    box.innerHTML = tabs(what) + '<form id="mbForm">' + (what === 'login' ?
      field('mbId', '아이디', 'text', 'username') + field('mbPw', '비밀번호', 'password', 'current-password') + '<button type="submit" class="primary">로그인</button>' :
      '<p class="mb-star">' + RQ + ' 표시는 필수 항목입니다.</p>' + field('mbApp', '구성원 확인', 'password', 'off', '지금까지 첫 화면에 넣던 비밀번호입니다. 가입할 때 한 번만 넣습니다.', 1) +
      field('mbName', '이름', 'text', 'name', '', 1) + '<div id="mbProf"></div>' + field('mbId', '아이디', 'text', 'username', '', 1) +
      field('mbPw', '비밀번호', 'password', 'new-password', '', 1) + field('mbPw2', '비밀번호 확인', 'password', 'new-password', '', 1) + '<div id="mbBirth"></div>' +
      '<div class="mb-ck"><input type="checkbox" id="mbT" required><label for="mbT">' + '이용약관에 동의합니다.' + RQ + '</label>' + TERMS.replace('이용약관<', '보기<') + '</div>' +
      '<div class="mb-ck"><input type="checkbox" id="mbP" required><label for="mbP">개인정보 수집·이용에 동의합니다.' + RQ + '</label>' + PRIV + '보기</button></div>' +
      '<div class="mb-info">수집 항목: 이름, <span id="mbItems"></span>아이디, 비밀번호(암호화) / 목적: 회원 확인과 로그인<span id="mbWhy"></span> / 보유 기간: 탈퇴할 때까지. 동의하지 않을 수 있으며, 그 경우 회원가입이 되지 않습니다.</div>' +
      '<button type="submit" class="primary">가입하기</button>') +
      '</form><div class="mb-msg' + (note ? ' ok' : '') + '" role="status">' + esc(note) + '</div>' +
      (what === 'login' ? '<div class="tm-agree">비밀번호를 잊었으면 관리자에게 알려 주세요.<br>허락 없는 자동 수집과 AI를 통한 수집·반출·이용은 금지됩니다. ' + TERMS + ' · ' + PRIV + '개인정보 처리방침</button></div>' : '');
    var i = box.querySelector('input'); if (i) i.focus();
    if (what === 'join') canInfo().then(function (d) { var e = box.querySelector('#mbBirth'); if (d.birth && e && !e.innerHTML) e.innerHTML = birth(null); });
    if (what === 'join') canInfo().then(function (d) { var y = d.profile, e = box.querySelector('#mbProf'); if (y && e && !e.innerHTML) { e.innerHTML = profile({}, d.rank); box.querySelector('#mbItems').textContent = items(d.rank) + ', '; box.querySelector('#mbWhy').textContent = ', ' + PROFWHY; } });
  }
  function msg(t, ok) { var m = box.querySelector('.mb-msg'); if (m) { m.textContent = t; m.classList.toggle('ok', !!ok); } }

  // 접속 차단·허용(usage.js)에서 막힌 브라우저면 풀릴 때까지 자료를 열지 않습니다
  function gateOk() { var g = null; try { g = localStorage.getItem('nlrcGate'); } catch (e) { } return !g || g === 'ok'; }
  function whenGate() { return new Promise(function (res) { (function f() { if (gateOk()) res(); else setTimeout(f, 1000); })(); }); }

  // 구글이 알려 준 회원 정보를 화면에 반영합니다
  function take(d) {
    me = { id: d.id, name: d.name, until: d.until, profile: d.profile, badge: d.badge, sys: d.sys !== false, news: !!d.news, point: !!d.point, qna: !!d.qna, lv: d.lv, give: d.give }; document.body.classList.toggle('sys-off', !me.sys);
    window.NLRC_PERM.set(d.qna ? d.perm : { off: ((d.perm || {}).off || []).concat('qna'), on: (d.perm || {}).on }); var p = document.getElementById('mbMe'); if (p) p.remove(); pill();
  }
  // 로그인 답은 이 탭에만(sessionStorage) 두었다가, 새로 고칠 때 구글의 답을 기다리지 않고 화면부터 여는 데 씁니다. 탭을 닫거나 로그아웃하면 없어집니다
  function hold(d) { try { if (d) sessionStorage.setItem(TAB, JSON.stringify({ t: token(), d: d })); else sessionStorage.removeItem(TAB); } catch (e) { } }
  function held() { try { var x = JSON.parse(sessionStorage.getItem(TAB)); return x && x.t === token() && x.d && x.d.key ? x.d : null; } catch (e) { return null; } }
  function enter(d, old) {                                                 // old: 앞서 받은 답으로 여는 것이면 생일과 경험치는 새 답이 온 뒤에 알립니다
    show('wait', d.name + ' 님, 자료를 여는 중입니다.');
    return whenGate().then(function () { return window.NLRC_OPEN(d.key); }).then(function () { take(d); if (!old) { hold(d); grow(d); bday(d.bday); } document.dispatchEvent(new CustomEvent('nlrc-login', { detail: { id: me.id } })); }, function (e) {
      hold(null);
      show('retry', e && e.code === 'data' ? '사건 데이터를 받지 못했습니다.' : '자료를 열지 못했습니다. 계속되면 관리자에게 알려 주세요.');
    });
  }
  function resume() {
    var t = token(), say = ''; try { say = sessionStorage.getItem(TAB + 'Say') || ''; sessionStorage.removeItem(TAB + 'Say'); } catch (e) { }
    if (!t) { away(); show('login'); if (say) msg(say); return; }
    show('wait', '로그인 상태를 확인하는 중입니다.');
    var h = held(), ask = begin({ t: 'me', token: t }, !h || /^(#main)?$/.test(location.hash)); if (!h) return ask.then(enter, lost);
    // 로그인이 풀렸거나 이용이 정지되었으면 바로 잠그고, 확인하지 못하면 두 번 더 묻고 잠급니다
    enter(h, true).then(function () {
      if (!me) return ask.then(enter, lost); var n = 0;
      var can = function (x) { return JSON.stringify([x.perm, x.sys, x.badge, x.news, x.point, x.qna, x.key]); };
      ask.then(ok, no); function ok(d) { hold(d); if (can(d) !== can(h)) return location.reload(); take(d); grow(d); bday(d.bday); }       // 그사이 권한이 바뀌었으면 바뀐 권한으로 다시 엽니다
      function no(e) { if (e.code === 'login') { keep(''); try { sessionStorage.setItem(TAB + 'Say', e.message); } catch (x) { } } else if (n++ < 2) return setTimeout(function () { send({ t: 'me', token: t }).then(ok, no); }, 5000); hold(null); location.reload(); }
    });
    function lost(e) { if (e.code === 'login') { keep(''); show('login', e.message); } else show('retry', e.message); }
  }

  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-mb]'); if (!b) return;
    if (b.dataset.mb === 'again') location.reload(); else show(b.dataset.mb);
  });
  box.addEventListener('input', wake);
  box.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = function (id) { return box.querySelector('#' + id).value; }, b = box.querySelector('#mbForm [type=submit]'), join = !!box.querySelector('#mbName');
    var id = v('mbId'), pw = v('mbPw');
    if (!id.trim()) return msg('아이디를 적어 주세요.');
    if (join && !v('mbName').trim()) return msg('이름을 적어 주세요.');
    if (join && pw !== v('mbPw2')) return msg('비밀번호와 비밀번호 확인이 다릅니다.');
    var bd = {}; if (join && box.querySelector('#mbBM')) try { bd = birthIn(box); } catch (x) { return msg(x.message); }
    b.disabled = true; msg('확인하는 중입니다.', true);
    derive(id, pw).then(function (p) {
      if (!join) return begin({ t: 'login', id: id, p: p }, true).then(function (d) { keep(d.token); return enter(d); });
      var o = { t: 'join', id: id, name: v('mbName'), p: p, app: v('mbApp'), agree: true };
      if (box.querySelector('#mbMail')) Object.assign(o, profIn(v, box));
      if (bd.birth) { o.birth = bd.birth; o.birthAgree = true; }
      return send(o).then(function (d) {
        show('login', d.until ? '가입했습니다. 관리자 승인 전에도 ' + when(d.until) + '까지 쓸 수 있습니다. 로그인해 주세요.' : d.wait ? '가입 신청을 마쳤습니다. 관리자가 승인하면 로그인할 수 있습니다.' : '가입했습니다. 로그인해 주세요.');
        box.querySelector('#mbId').value = id; box.querySelector('#mbPw').focus();
      });
    }).catch(function (x) { b.disabled = false; msg(x.message); });
  });

  /* ---------- 창(내 정보, 개인정보 처리방침) ---------- */
  function dialog(title, html) {
    var d = document.createElement('dialog'); d.className = 'mb-dlg'; d.setAttribute('aria-label', title);
    d.innerHTML = '<div class="mb-h"><b>' + title + '</b><button type="button" class="mb-x" aria-label="닫기">×</button></div><div class="mb-c">' + html + '</div>';
    d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('.mb-x')) d.close(); });
    d.addEventListener('close', function () { d.remove(); });
    document.body.appendChild(d); d.showModal(); return d;
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-mbpriv]')) dialog('개인정보 처리방침', policy()); });

  // 이름 옆의 「직급 / 직책 / 팀」. 꼭 적어야 할 것이 비어 있으면 안내
  function pos() {
    var p = me.profile; if (!p) return '';
    var t = [p.rank, medal() ? '' : p.role, p.team].filter(function (s, i, a) { return s && a.indexOf(s) === i; }).join(' / '), need = p.free !== undefined ? [!p.mail && '이메일', !p.team && !p.free && '소속팀'].filter(Boolean).join('·') : !p.mail ? (p.rank === undefined ? '이메일·직책·소속팀' : '이메일·직급·소속팀') : p.rank === '' ? '직급' : '';
    return (t ? ' <em>' + esc(t) + '</em>' : '') + (need ? ' <small id="mbNeed">' + need + ' 입력 필요</small>' : '');
  }
  // 왕관 표시(구글 코드의 비공개 표에서 정함). 보이기만 하고 권한과는 관계가 없습니다
  var CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M2.6 7.6l4.9 4.1L12 4.2l4.5 7.5 4.9-4.1-1.9 10.2h-15zM4.5 19.2h15v2h-15z"/><circle cx="2.6" cy="6.6" r="1.5"/><circle cx="12" cy="3.2" r="1.6"/><circle cx="21.4" cy="6.6" r="1.5"/></svg>';
  // 팀장·선임팀장은 메달. 직책은 법인이 정한 표에서 오고, 승인 전에는 붙이지 않습니다
  function medal() { var r = (me.profile || {}).role; return !me.badge && !me.until && (r === '팀장' || r === '선임팀장') ? r : ''; }
  // 직책의 그림만(권한 안내에서 씀)
  function sign(t) { return t === '관리자' ? '<i class="mb-sg ad">' + CROWN + '</i>' : t === '선임팀장' || t === '팀장' ? '<i class="mb-sg md' + (t === '팀장' ? '' : ' two') + '">' + MEDAL(t !== '팀장') + '</i>' : t === '준파트너 이상' ? '<i class="mb-sg pt"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.5l9 3.2v6.6c0 5.4-3.7 9.4-9 11.2-5.3-1.8-9-5.8-9-11.2V4.7z"/><path fill="#fff" d="M12 6.2l1.7 3.6 3.9.5-2.9 2.7.8 3.9-3.5-1.9-3.5 1.9.8-3.9-2.9-2.7 3.9-.5z"/></svg></i>' : ''; }
  var MEDAL = function (two) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="r" d="M5.5 2h4.6l3 7H8.6zM18.5 2h-4.6l-3 7h4.5z"/><circle cx="12" cy="15" r="7" fill="currentColor"/>' + (two ? '<circle cx="12" cy="15" r="5.2" fill="none" stroke="#fff" stroke-width="1.1"/>' : '') + '<path fill="#fff" d="M12 11.2l1.2 2.5 2.7.3-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.3z"/></svg>'; };
  // 이름 앞의 레벨 계급장(level.js). 레벨은 구글이 알려 준 값입니다
  function lvMark() { return me.lv && window.NLRC_LEVEL ? window.NLRC_LEVEL.mark(me.lv.n) : ''; }
  // 구글이 알려 준 레벨(d.lv)과 인정된 실적의 합(d.earn)을 표시합니다. 이 브라우저에서 마지막으로 본 것보다 늘었으면 활동한 자리(at), 없으면 이름 앞에서 「+EXP」와 「+실적」이 이어서 떠오릅니다
  function grow(d, at) {
    if (d.lv === undefined || !me) return; if (d.give) me.give = d.give; var v = me.lv = d.lv, e = document.getElementById('mbLv'), L = []; if (e) e.innerHTML = lvMark(); if (!window.NLRC_LEVEL) return;
    var k = 'nlrcExp:' + me.id, was = null, per = v ? JSON.stringify(v.per) : '', steps = v ? JSON.stringify(v.steps) : '', all = v ? v.got === undefined ? v.exp : v.got : 0, rise = false; try { was = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ e: all, n: v ? v.n : 0, p: per, q: steps, s: d.earn })); } catch (x) { } if (!was) return;
    // 매월 줄어든 것과 섞이지 않게 줄이기 전의 합(got)으로 견줍니다. 활동별 경험치나 계급별 기준이 바뀌어 달라진 것은 띄우지 않습니다
    if (v && was.p === per && all > was.e) { rise = was.q === steps && was.n > 0 && v.n > was.n; L.push(['+EXP ' + (all - was.e), rise ? window.NLRC_LEVEL.name(v.n) + ' 승급!' : '']); }
    if (d.earn > was.s) L.push(['+실적 ' + (d.earn - was.s) + '건', '', 1]);
    if (L.length) window.NLRC_LEVEL.pop(at || document.getElementById('mbMe'), L);
    if (rise) setTimeout(function () { window.NLRC_LEVEL.up(document.getElementById('mbMe'), was.n, v); }, 900);
  }
  // 확인을 기다리는 활동(업무자료, 규정, 의견서). 인정된 뒤에 오를 경험치와 실적을 흐리게 띄웁니다
  function gain(kind, at) { var x = me && me.lv && me.lv.per && me.lv.per[kind], n = me && me.give && me.give[kind], t = '확인되면 인정됩니다'; if (window.NLRC_LEVEL) window.NLRC_LEVEL.pop(at, (x ? [['+EXP ' + x, t]] : []).concat(n ? [['+실적 ' + n + '건', t, 1]] : []), true); }
  // 오늘 브리핑의 인사말. 이름 앞의 그림은 관리자 왕관, 팀장·선임팀장 메달, 그 밖에는 업로드 실적 계급이고, 시스템 관리자는 없습니다
  function hello(name) {
    var p = me.profile || {}, t = [p.rank, p.role].filter(function (s, i, a) { return s && a.indexOf(s) === i; }).join('/');
    return (me.badge ? sign(me.badge) : medal() ? sign(medal()) : lvMark()) + '<b><span class="hn">' + esc(name) + '</span> ' + esc(t) + '님!' + '</b>';
  }
  function pill() {
    var h = document.querySelector('header'); if (!h || document.getElementById('mbMe')) return;
    var s = document.createElement('div'); s.id = 'mbMe';
    s.innerHTML = '<button type="button" data-a="info"' + (me.badge ? ' class="mb-gold"' : medal() ? ' class="mb-has"' : '') + '>' + (me.badge ? '<i class="mb-ad">' + CROWN + esc(me.badge) + '</i>' : '') + (medal() ? '<i class="mb-md' + (medal() === '팀장' ? '' : ' two') + '">' + MEDAL(medal() !== '팀장') + medal() + '</i>' : '') + '<span class="mb-nm"><span id="mbLv">' + lvMark() + '</span>' + esc(me.name) + ' 님' + (me.until ? ' <small>승인 전, ' + when(me.until) + '까지</small>' : '') + '<span id="mbPos">' + pos() + '</span></span></button><button type="button" data-a="out">로그아웃</button>';
    s.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'out') out(); else if (window.NLRC_NEWS && window.NLRC_NEWS.mgr()) window.NLRC_NEWS.open(); else info(); });   // 관리자와 시스템 관리자는 관리자 창(news.js)
    h.appendChild(s);
  }
  // 오늘 생일인 구성원 알림. 이 브라우저에서 하루에 한 번만 띄웁니다
  function bday(b) {
    if (!b || !(b.me || b.names.length)) return;
    var k = b.day + '|' + me.id + '|' + b.me + '|' + b.names.join(','); try { if (localStorage.getItem('nlrcBday') === k) return; localStorage.setItem('nlrcBday', k); } catch (e) { }
    var who = b.names.map(function (n) { return '<b>' + esc(n) + '</b> 님'; }).join(', ');
    var d = dialog('생일 알림', '<svg viewBox="0 0 120 104" aria-hidden="true"><path d="M60 8c5 7 8 10 8 15a8 8 0 0 1-16 0c0-5 3-8 8-15z" fill="#f5a623"/><path d="M60 17c2 3 4 5 4 8a4 4 0 0 1-8 0c0-3 2-5 4-8z" fill="#fff1c2"/><rect x="56" y="32" width="8" height="20" rx="2" fill="#24a042"/><path d="M24 58a8 8 0 0 1 8-8h56a8 8 0 0 1 8 8v12H24z" fill="#fff" stroke="#dfe7dc"/><path d="M24 58v8c4 6 10 6 14 0 4 6 11 6 15 0 4 6 11 6 15 0 4 6 10 6 14 0 4 6 10 6 14 0v-8a8 8 0 0 0-8-8H32a8 8 0 0 0-8 8z" fill="#f08fa6"/><path d="M16 80a8 8 0 0 1 8-8h72a8 8 0 0 1 8 8v16H16z" fill="#0b6a2d"/><circle cx="32" cy="84" r="3" fill="#fff"/><circle cx="46" cy="84" r="3" fill="#fff"/><circle cx="60" cy="84" r="3" fill="#fff"/><circle cx="74" cy="84" r="3" fill="#fff"/><circle cx="88" cy="84" r="3" fill="#fff"/><rect x="8" y="96" width="104" height="4" rx="2" fill="#c9d3c5"/></svg>' +
      '<p class="mb-day">' + +b.day.slice(5, 7) + '월 ' + +b.day.slice(8, 10) + '일</p>' + (b.me ? '<p class="mb-who"><b>' + esc(me.name) + '</b> 님, 생일을 축하합니다!</p>' : '') + (who ? '<p class="mb-who">' + (b.me ? '' : '오늘은 ') + who + (b.me ? '도 오늘 생일입니다.' : '의 생일입니다.') + '</p>' : '') + (who && !b.me ? '<p>따뜻한 축하 인사를 전해 주세요.</p>' : '') + '<button type="button" class="primary mb-x2">닫기</button>');
    d.classList.add('mb-bday'); d.querySelector('.mb-x2').addEventListener('click', function () { d.close(); }); d.querySelector('.mb-x2').focus();
  }
  function out() { keep(''); try { sessionStorage.removeItem('nlrcPop'); } catch (e) { } location.reload(); }
  function info() {
    var rk = !!me.profile && (me.profile.free !== undefined ? 'auto' : me.profile.rank !== undefined);
    var d = dialog('내 정보', '<p>' + esc(me.name) + ' (' + esc(me.id) + ')' + (rk === 'auto' && (me.profile.rank || me.profile.role) ? '<br>' + esc([me.profile.rank && '직급: ' + me.profile.rank, me.profile.role && '직책: ' + me.profile.role].filter(Boolean).join(', ')) : '') + '</p>' + (me.profile && !me.until ? '<p><button type="button" data-myperm>권한 안내</button></p>' : '') + (me.lv && window.NLRC_LEVEL ? window.NLRC_LEVEL.box(me.lv) : '') + (me.point ? '<div id="ptMine"></div>' : '') + (me.profile ? '<form data-f="profile"><h4>' + (rk === 'auto' ? '이메일·소속팀' : rk ? '이메일·직급·직책·소속팀' : '이메일·직책·소속팀') + '</h4><p class="mb-star">' + RQ + ' 표시는 필수 항목입니다.</p>' + profile(me.profile, rk) +
      '<div class="mb-ck"><input type="checkbox" id="mbPA" required' + (me.profile.mail && (rk === 'auto' || me.profile.rank !== '') ? ' checked' : '') + '><label for="mbPA">위 항목의 수집·이용에 동의합니다.' + RQ + '</label></div><p class="mb-note">목적: ' + PROFWHY + ' / 보유 기간: 탈퇴할 때까지. 동의하지 않을 수 있으며, 그 경우 결재 알림을 받지 못합니다.</p>' +
      '<button type="submit" class="primary">저장</button><div class="mb-msg" role="status"></div></form>' : '') +
      (me.profile && me.profile.birth !== undefined ? '<form data-f="birth"><h4>생일</h4>' + birth(me.profile.birth) + '<button type="submit" class="primary">저장</button><p class="mb-note">지우려면 월과 일을 비우고 저장하세요.</p><div class="mb-msg" role="status"></div></form>' : '') + (me.news ? '<div id="nwPref"></div>' : '') + '<form data-f="pw"><h4>비밀번호 바꾸기</h4>' +
      '<input type="text" autocomplete="username" value="' + esc(me.id) + '" hidden>' +
      field('mbO', '지금 비밀번호', 'password', 'current-password') + field('mbN', '새 비밀번호', 'password', 'new-password') + field('mbN2', '새 비밀번호 확인', 'password', 'new-password') +
      '<button type="submit" class="primary">바꾸기</button><div class="mb-msg" role="status"></div></form>' +
      '<form data-f="leave"><h4>회원 탈퇴</h4><p>탈퇴하면 회원 정보가 바로 지워지고 로그아웃됩니다.</p>' + field('mbL', '비밀번호', 'password', 'current-password') +
      '<button type="submit">탈퇴하기</button><div class="mb-msg" role="status"></div></form>' +
      '<p>' + PRIV + '개인정보 처리방침</button></p>');
    if (me.point && window.NLRC_POINT) window.NLRC_POINT.mine(d.querySelector('#ptMine'));
    if (me.news && window.NLRC_NEWS) window.NLRC_NEWS.pref(d.querySelector('#nwPref'));
    if (me.profile) office({ act: 'teams' }).then(function (r) { d.querySelector('#mbTeams').innerHTML = r.teams.map(function (t) { return '<option value="' + esc(t.team) + '">'; }).join(''); }, function () { });   // 등록된 팀 이름을 골라 적을 수 있게
    d.addEventListener('click', function (e) { if (e.target.closest('[data-myperm]')) window.NLRC_PERM.mine(); });
    d.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, m = f.querySelector('.mb-msg'), b = f.querySelector('[type=submit]'), v = function (i) { return d.querySelector('#' + i).value; }, say = function (t, ok) { m.textContent = t; m.classList.toggle('ok', !!ok); };
      if (f.dataset.f === 'profile') {
        b.disabled = true; say('저장하는 중입니다.', true);
        return send(Object.assign({ t: 'profile', token: token(), agree: d.querySelector('#mbPA').checked }, profIn(v, d))).then(function (r) {
          me.profile = Object.assign({}, me.profile, r.profile); document.getElementById('mbPos').innerHTML = pos(); b.disabled = false; say('저장했습니다.', true);
        }, function (x) { b.disabled = false; say(x.message); });
      }
      if (f.dataset.f === 'birth') {
        var o; try { o = birthIn(d); } catch (x) { return say(x.message); }
        o.t = 'birth'; o.token = token(); b.disabled = true; say('저장하는 중입니다.', true);
        return send(o).then(function (r) { me.profile.birth = r.birth; if (!r.birth) d.querySelector('#mbBA').checked = false; b.disabled = false; say(r.birth ? '저장했습니다.' : '생일을 지웠습니다.', true); }, function (x) { b.disabled = false; say(x.message); });
      }
      var pw = f.dataset.f === 'pw'; if (pw && v('mbN') !== v('mbN2')) return say('새 비밀번호와 확인이 다릅니다.');
      b.disabled = true; say('처리하는 중입니다.', true);
      Promise.all([derive(me.id, v(pw ? 'mbO' : 'mbL')), pw ? derive(me.id, v('mbN')) : '']).then(function (p) {
        return send(pw ? { t: 'pw', token: token(), p: p[0], np: p[1] } : { t: 'leave', token: token(), p: p[0] });
      }).then(function (r) { if (!pw) return out(); keep(r.token); f.reset(); b.disabled = false; say('비밀번호를 바꿨습니다.', true); })
        .catch(function (x) { b.disabled = false; say(x.message); });
    });
  }

  // 개인정보 보호법 제30조제1항, 같은 법 시행령 제31조제1항의 항목 순서
  function policy() {
    var law = function (n, t) { return '<a href="https://www.law.go.kr/법령/개인정보보호법/' + n + '" target="_blank" rel="noopener">' + t + '</a>'; };
    return '<ol><li><b>처리 목적</b>: 회원가입, 로그인, 구성원 확인, 회원 관리, 접속 중인 회원 확인, 결재 문서 알림과 결재라인 확인, 의견서 등록과 열람 권한 관리, 탭과 기능별 이용 권한 관리, 구성원 생일 알림, 공지사항 등록, 업로드 실적의 인정과 사용, 의견서 읽기·다운로드 요청의 승인, 질문과 답변, 활동에 따른 레벨 표시, 동의한 회원의 이용 베스트와 다음 주 생일 표시, 회원끼리의 대화와 자료 전달(메신저)</li>' +
      '<li><b>처리 항목</b>: 이름, 이메일, 소속팀(준파트너부터는 선택), 직급과 직책(본인이 적지 않고 법인이 정함), 아이디, 비밀번호(되돌릴 수 없게 암호화한 값), 가입·동의·마지막 로그인 시각. 선택 항목으로 생일(월·일과 양력·음력 구분, 태어난 해 제외)을 받으며, 생일을 적은 경우 생일에 로그인한 다른 회원에게 이름을 알립니다. 회원 정보와 연결하지 않고 접속 시각, 기기 종류, 이용한 탭, 검색어를 브라우저별 번호로 기록합니다. 로그인해 있는 동안에는 이름, 기기 종류, 접속 시각, 보고 있는 탭이 관리자의 「지금 접속 중」 목록에 보이며, 이 목록은 길어도 6시간 안에 지워집니다. 「법인 소식」 표시에 동의한 회원은 업무관리 탭의 날짜별 이용 시간과 기능 이용 횟수를 회원번호로 기록하고, 이용 베스트와 다음 주 생일에 이름이 다른 회원에게 보입니다(선택). 공지사항을 올리면 올린 사람의 이름과 시각을, 관리자가 직책을 지정하면 지정한 사람과 시각을 기록합니다. 질문이나 댓글을 쓰면 내용, 쓴 사람의 이름과 시각, 인정된 업로드 실적을 기록하며, 공개한 글과 이름, 활동에 따른 레벨이 다른 회원에게 보입니다. 비공개 댓글은 질문한 사람과 쓴 사람, 시스템 관리자만 볼 수 있습니다. 의견서를 올리면 올린 사람의 이름과 시각을, 관리자가 의견서 검색·다운로드를 허용하거나 회원별로 쓸 수 있는 탭과 기능을 정하면 그 권한을 기록합니다. 자료·회원사 규정·의견서를 올리거나 의견서를 읽거나 내려받으면 이름, 시각, 파일 이름이나 제목, 업로드 실적을, 의견서 읽기나 다운로드를 요청하면 요청한 사람의 이름과 사유, 처리한 관리자의 이름과 시각, 내려받은 시각을 기록합니다. 메신저를 쓰면 대화 내용, 주고받은 자료와 파일, 보낸 사람의 이름과 시각, 읽은 시각, 접속 여부를 처리하며, 회원끼리 이름, 직책, 소속팀, 접속 여부가 보입니다.</li>' +
      '<li><b>보유 기간</b>: 회원 정보는 탈퇴하거나 관리자가 삭제할 때까지. 생일은 본인이 지울 때까지(늦어도 탈퇴할 때까지). 의견서를 올린 사람의 이름은 탈퇴하거나 그 의견서를 삭제할 때까지. 업로드 실적 기록과 읽기·다운로드 요청에 적힌 이름과 사유는 탈퇴할 때까지. 질문과 댓글은 지울 때까지(이름은 늦어도 탈퇴할 때까지). 법인 소식의 이용 시간과 기능 횟수는 40일(동의를 거두거나 탈퇴하면 바로 지움). 메신저의 대화와 파일은 1개월</li>' +
      '<li><b>파기</b>: 탈퇴하면 회원 시트에서 해당 줄을 바로 지우고, 의견서 목록과 공지사항, 질문과 댓글에서는 올린 사람의 이름을, 업로드 실적 기록과 읽기·다운로드 요청에서는 이름과 사유를, 권한과 직책 지정, 이용 시간 기록은 그 줄을 지웁니다. 올린 의견서는 남습니다. 메신저의 대화와 파일은 보관 기간이 지나면 날마다 지우며, 탈퇴 전에 보낸 것도 그때까지 상대방에게 보입니다. 구글 시트의 버전 기록에는 한동안 남을 수 있습니다.</li>' +
      '<li><b>제3자 제공</b>: 하지 않습니다.</li>' +
      '<li><b>처리위탁과 국외 이전</b>: 회원 정보를 구글(Google LLC)의 구글 시트와 Apps Script에, 메신저의 대화는 Firebase에, 메신저의 파일은 구글 드라이브에 보관합니다(' + law('제28조의8', '개인정보 보호법 제28조의8') + ' 제1항제3호가목). 이전 항목은 위 처리 항목과 같고, 가입·로그인하거나 회원 정보를 바꾸거나 메신저를 쓸 때 암호화된 통신으로 미국 등 <a href="https://www.google.com/about/datacenters/locations/" target="_blank" rel="noopener">구글 데이터센터가 있는 국가</a>로 옮겨지며, 보유 기간은 위와 같습니다. 구글의 연락처는 <a href="https://policies.google.com/privacy/additional?gl=kr" target="_blank" rel="noopener">구글의 한국 거주자 추가 정보</a>에 있습니다. 이전을 원하지 않으면 가입하지 않거나 탈퇴하면 되고, 그 경우 사이트를 이용할 수 없습니다.</li>' +
      '<li><b>이용자의 권리</b>: 언제든지 열람, 정정, 삭제, 처리정지를 요구할 수 있습니다. 이메일·소속팀·생일·비밀번호 변경과 탈퇴는 「내 정보」에서 직접 할 수 있고, 나머지는 아래 문의처로 요청하면 됩니다.</li>' +
      '<li><b>쿠키</b>: 브라우저를 닫을 때까지 로그인 상태를 이어 가는 표시로만 씁니다. 브라우저 설정에서 막을 수 있으며, 막으면 새로 고칠 때마다 다시 로그인해야 합니다. 새로 고칠 때 화면을 빨리 열기 위해 로그인 때 받은 본인의 회원 정보를 그 탭에만 두며, 탭을 닫거나 로그아웃하면 지워집니다.</li>' +
      '<li><b>안전성 확보 조치</b>: 비밀번호 일방향 암호화, 전송 구간 암호화, 회원 시트 비공개, 로그인 실패 횟수 제한</li>' +
      '<li><b>개인정보 보호 문의처</b>: ' + esc(CONTACT) + '</li></ol><p>시행일: 2027. 1. 1.</p>';
  }

  /* ---------- 회원 관리(관리자 팝업, stats.js 가 부름) ---------- */
  var apw = '';
  // 내부관리(office.js)가 씁니다. 로그인 표와 회원 관리 비밀번호는 이 파일 밖으로 내주지 않습니다
  function news(o) { o.t = 'news'; o.token = token(); return send(o); }                                  // 뉴스 바와 관리자 창(news.js)
  // 업로드 실적과 열람 승인(point.js). adm 이면 회원 관리 비밀번호를 함께 보냅니다
  function point(o, adm, pw) {
    o.t = 'point'; o.token = token(); if (!adm) return send(o);
    var p = pw || apw; if (!p) return Promise.reject(Object.assign(new Error(''), { code: 'auth' }));
    o.pw = p; return send(o).then(function (d) { apw = p; return d; }, function (e) { if (e.code === 'auth') apw = ''; throw e; });
  }
  function form(o) { o.t = 'form'; o.token = token(); return send(o); }                                    // 회원사 규정 및 서식(forms.js)
  function qna(o) { o.t = 'qna'; o.token = token(); return send(o); }                                     // 질문 탭(qna.js)
  function beacon(o) { o.t = 'news'; o.token = token(); if (navigator.sendBeacon) navigator.sendBeacon(API, new Blob([JSON.stringify(o)], { type: 'text/plain;charset=utf-8' })); }
  function office(o) { o.t = 'office'; o.token = token(); return send(o); }
  function chat(o) { o.t = 'chat'; o.token = token(); return send(o); }                                  // 채팅(chat.js)
  // 의견서 찾기(opinions.js). adm 이면 회원 관리 비밀번호를 함께 보내고, 맞으면 이 창을 닫을 때까지 기억합니다
  function opinion(o, adm, pw) {
    o.t = 'opinion'; o.token = token(); if (!adm) return send(o);
    var p = pw || apw; if (!p) return Promise.reject(Object.assign(new Error('회원 관리 비밀번호를 넣어 주세요.'), { code: 'auth' }));
    o.pw = p; return send(o).then(function (d) { apw = p; return d; }, function (e) { if (e.code === 'auth') apw = ''; throw e; });
  }
  function officeAdmin(o, pw) {
    var p = pw || apw; if (!p) return Promise.reject(Object.assign(new Error(''), { code: 'auth' }));
    o.t = 'office'; o.token = token(); o.pw = p;
    return send(o).then(function (d) { apw = p; return d; }, function (e) { if (e.code === 'auth') apw = ''; throw e; });
  }
  // part: 시스템 관리 창의 메뉴(members 회원 관리, perm 권한 조정, lines 결재라인). 적지 않으면 셋을 이어서 보여 줍니다
  function mount(parent, part) {
    var w = document.createElement('div'); w.className = 'st-detail'; parent.appendChild(w);
    var lines = document.createElement('div'); lines.className = 'st-detail'; lines.hidden = true;   // 결재라인(office.js)
    var perms = document.createElement('div'); perms.className = 'st-detail'; perms.hidden = true; parent.appendChild(perms); parent.appendChild(lines);   // 권한 조정(perm.js)
    var want = function (k) { return !part || part === k; };
    function login(t) {
      lines.hidden = perms.hidden = true; lines.innerHTML = perms.innerHTML = '';
      w.hidden = false; w.innerHTML = '<h4>' + ({ perm: '권한 조정', lines: '결재라인' }[part] || '회원 관리') + '</h4><form class="mb-al"><input type="password" autocomplete="off" aria-label="회원 관리 비밀번호" placeholder="회원 관리 비밀번호"><button type="submit">열기</button></form><div class="st-err" role="status">' + esc(t) + '</div>';
      w.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); apw = w.querySelector('input').value; act({}); });
    }
    function act(o) {
      if (!apw) return login('비밀번호를 다시 넣어 주세요.');
      o.t = 'admin'; o.token = token(); o.pw = apw; var m = w.querySelector('.st-err'); if (m) m.textContent = '불러오는 중입니다.';
      return send(o).then(draw, function (e) { if (e.code === 'auth') { apw = ''; login(e.message); } else if (m) m.textContent = e.message; });
    }
    function draw(d) {
      if (window.NLRC_OPINIONS) window.NLRC_OPINIONS.admin();
      if (want('perm') && perms.hidden) { perms.hidden = false; window.NLRC_PERM.mount(perms, officeAdmin); }
      if (want('lines') && lines.hidden && window.NLRC_OFFICE) { lines.hidden = false; window.NLRC_OFFICE.lines(lines); }
      if (!want('members')) { w.hidden = true; return; }
      var n = {}; d.items.forEach(function (x) { n[x.name] = (n[x.name] || 0) + 1; });
      var t = function (s) { return s ? s.slice(0, 16).replace('T', ' ') : ''; };
      w.innerHTML = '<h4>회원 관리</h4><div class="st-sum">회원 ' + d.items.length + '명' + (d.approve ? ', 승인 대기 ' + d.items.filter(function (x) { return x.st === '대기'; }).length + '명' : '') + '</div><div class="st-pane"><table class="st-days st-wide"><thead><tr><th>이름</th><th>아이디</th><th>소속팀, 직급/직책, 이메일</th><th>상태</th><th>가입</th><th>마지막 로그인</th><th></th></tr></thead><tbody>' +
        d.items.map(function (x) {
          return '<tr data-no="' + esc(x.no) + '"><td>' + esc(x.name) + (n[x.name] > 1 ? ' <b class="mb-dup">같은 이름 ' + n[x.name] + '명</b>' : '') + '</td><td>' + esc(x.id) + '</td><td class="mb-tm">' + ([x.team, x.role].filter(Boolean).map(esc).join(', ') + (x.mail ? '<br><small>' + esc(x.mail) + '</small>' : '') || '-') + '</td><td class="' + (x.st === '정상' ? '' : x.st === '대기' ? 'st-wait' : 'st-no') + '">' + esc(x.st) + (x.over ? '<br><small>기한 지나 막힘</small>' : x.until ? '<br><small>' + when(x.until) + '까지 사용</small>' : '') + '</td><td>' + t(x.at) + '</td><td>' + t(x.last) + '</td><td class="st-act">' +
            (x.st === '정상' ? '<button type="button" data-a="stop">정지</button>' : '<button type="button" data-a="ok">' + (x.st === '대기' ? '승인' : '정지 해제') + '</button>') + (d.teams ? '<button type="button" data-a="team">팀 조정</button>' : '') + '<button type="button" data-a="reset">임시 비밀번호</button><button type="button" data-a="del">삭제</button></td></tr>';
        }).join('') + (d.items.length ? '' : '<tr><td colspan="7">아직 회원이 없습니다.</td></tr>') + '</tbody></table></div><div class="st-err" role="status"></div>';
      w.querySelector('tbody').addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b || !b.dataset.a) return;      // 팀을 적는 칸의 저장 단추는 아래 submit 에서
        var no = b.closest('tr').dataset.no, x = d.items.filter(function (i) { return i.no === no; })[0], a = b.dataset.a;
        if (a === 'team') {
          var c = b.closest('tr').querySelector('.mb-tm'), T = d.items.map(function (i) { return i.team; }).filter(function (v, i, L) { return v && L.indexOf(v) === i; }).sort();
          b.disabled = true; c.innerHTML = '<form class="mb-tf"><input list="mbTL" maxlength="40" aria-label="' + esc(x.name) + ' 님의 소속팀" value="' + esc(x.team) + '"><datalist id="mbTL">' + T.map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist><button type="submit" class="primary">저장</button><button type="button" data-a="tx">취소</button></form>';
          var f = c.firstChild, q = f.querySelector('input'); q.focus(); q.select();
          f.addEventListener('submit', function (v) { v.preventDefault(); var t = q.value.trim(); act({ act: 'team', no: no, team: t }).then(function () { var m = w.querySelector('.st-err'); if (apw && m && !m.textContent) { m.textContent = x.name + ' 님의 소속팀을 ' + (t ? '「' + t + '」(으)로 바꾸었습니다.' : '비웠습니다.'); m.classList.add('ok'); } }); });
          return;
        }
        if (a === 'tx') return draw(d);
        // 되돌릴 수 없는 일은 단추를 한 번 더 누르게 합니다
        if ((a === 'del' || a === 'reset') && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = a === 'del' ? '정말 삭제' : '새로 발급'; return; }
        w.querySelectorAll('button').forEach(function (i) { i.disabled = true; });
        if (a !== 'reset') return act({ act: a, no: no });
        var r = crypto.getRandomValues(new Uint8Array(10)), tmp = Array.prototype.map.call(r, function (c) { return 'abcdefghjkmnpqrstuvwxyz23456789'[c % 31]; }).join('');
        derive(x.id, tmp).then(function (p) { return act({ act: 'reset', no: no, np: p }); }).then(function () { var m = w.querySelector('.st-err'); if (apw && m && !m.textContent) m.textContent = x.name + ' 님의 임시 비밀번호: ' + tmp + ' (본인에게만 알려 주세요. 이 창을 닫으면 다시 볼 수 없습니다.)'; });
      });
    }
    if (apw) { w.innerHTML = '<div class="st-err">불러오는 중입니다.</div>'; act({}); } else login('');
  }
  window.NLRC_MEMBER = { start: start, sign: sign, hello: hello, mount: mount, news: news, point: point, qna: qna, form: form, grow: grow, gain: gain, beacon: beacon, dialog: dialog, info: info, me: function () { return me; }, office: office, chat: chat, opinion: opinion, officeAdmin: officeAdmin, forget: function () { apw = ''; } };
  resume();
})();
