// 왼쪽 메뉴 「내부관리 > 메신저」: 1:1 대화, 단체 채팅방(초대), 파일과 자료 공유. office.js 보다 먼저 불러야 합니다(office.js 가 탭을 열고 닫음).
// 저장소는 노무사님 Firebase(메시지)와 비공개 드라이브(파일)입니다. 누가 어느 방을 읽을 수 있는지는 tools/member/Chat.gs 의 규칙이 가립니다.
// 대화 내용은 이 저장소와 브라우저 저장소에 남기지 않습니다. 1개월이 지난 대화는 화면에 나오지 않고, 저장소에서도 날마다 지웁니다.
(function () {
  'use strict';
  var LIB = ['app', 'auth', 'database'].map(function (x) { return 'vendor/firebase/firebase-' + x + '-compat.js?v=13.5.1'; });
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var two = function (n) { return ('0' + n).slice(-2); }, M = function () { return window.NLRC_MEMBER; };
  var el = null, run = 0, fb = null, S = null, busy = null, share = null, want = '', form = '';      // form: '' | 'new' | 'invite'
  // S: 연결한 뒤의 상태 { db, me, people, on, rooms:{id:{info,last,seen}}, cur, msgs, off:[] }

  // Firebase 로그인 오류를 고칠 곳으로 바꿔 말합니다. 모르는 오류는 구글이 준 이름을 그대로 붙입니다
  function authWhy(c) {
    return /operation-not-allowed|admin-restricted-operation/.test(c) ? 'Firebase의 「익명」 로그인이 꺼져 있습니다. Authentication의 로그인 방법에서 「익명」을 켜고 저장해 주세요.' :
      /configuration-not-found/.test(c) ? 'Firebase의 Authentication이 아직 시작되지 않았습니다. Authentication에서 「시작하기」를 누르고 「익명」을 켜 주세요.' :
      /api-key/.test(c) ? 'Firebase의 apiKey가 맞지 않습니다. 구글 코드 맨 위의 FIREBASE_KEY를 확인하고 새 버전으로 다시 배포해 주세요.' :
      /network-request-failed/.test(c) ? '메신저 서버에 닿지 못했습니다. 인터넷 연결이나 회사 방화벽을 확인해 주세요.' :
      /too-many-requests/.test(c) ? '짧은 시간에 너무 많이 연결했습니다. 잠시 뒤 다시 해 주세요.' : '메신저 서버에 연결하지 못했습니다. (' + c + ')';
  }
  function why(e) { return /알 수 없는 요청/.test(e.message) ? '구글 저장소에 메신저 코드(Chat.gs)가 아직 없습니다. 코드를 넣으면 쓸 수 있습니다.' : e.code === 'PERMISSION_DENIED' || /permission_denied/i.test(e.message) ? '메신저 연결이 끝났습니다. 「다시 연결」을 눌러 주세요.' : /^(auth|database)\//.test(e.code || '') ? authWhy(e.code) : /FIREBASE|databaseURL|database URL/i.test(e.message) ? 'Firebase의 databaseURL이 맞지 않습니다. 구글 코드 맨 위의 FIREBASE_DB를 확인하고 새 버전으로 다시 배포해 주세요.' : e.message; }
  function call(act, o) { o = o || {}; o.act = act; return M() && M().me() ? M().chat(o) : Promise.reject(new Error('회원으로 로그인해야 쓸 수 있습니다.')); }
  function script(u) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = u; s.onload = res; s.onerror = function () { s.remove(); rej(new Error('메신저에 필요한 파일을 받지 못했습니다. 새로 고쳐 주세요.')); }; document.head.appendChild(s); }); }
  function lib() { return LIB.reduce(function (p, u, i) { return p.then(function () { return window.firebase && (i === 0 || firebase[['', 'auth', 'database'][i]]) ? null : script(u); }); }, Promise.resolve()); }
  function day(ms) { var d = new Date(ms + 9 * 3600e3); return d.getUTCFullYear() + '. ' + (d.getUTCMonth() + 1) + '. ' + d.getUTCDate() + '.'; }          // 한국 날짜
  function clock(ms) { var d = new Date(ms + 9 * 3600e3); return two(d.getUTCHours()) + ':' + two(d.getUTCMinutes()); }
  function now() { return Date.now() + (S ? S.skew : 0); }
  function cut() { var d = new Date(now()), n = d.getDate(); d.setMonth(d.getMonth() - S.months); if (d.getDate() !== n) d.setDate(0); return d.getTime(); }
  function size(n) { return n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + 'KB' : (n / 1048576).toFixed(1) + 'MB'; }

  /* ---------- 연결 ---------- */
  function start() {
    if (S || busy) return busy || Promise.resolve();
    var g = ++run, stale = function () { if (g !== run) throw new Error('닫힘'); }, cfg;
    busy = call('cfg').then(function (d) { cfg = d; stale(); return lib(); }).then(function () {
      stale();
      if (!fb) { fb = firebase.initializeApp({ apiKey: cfg.key, databaseURL: cfg.db }); }
      return fb.auth().setPersistence('session');                // 탭을 닫으면 이 브라우저의 메신저 연결도 끝납니다
    }).then(function () { return enter(); }).then(function (d) {
      stale();
      var s = S = { db: fb.database(), me: d.me, months: d.months, max: d.max, until: d.until, people: {}, on: {}, rooms: {}, cur: '', msgs: {}, off: [], skew: 0 };
      s.db.goOnline();
      watch(s, s.db.ref('.info/serverTimeOffset'), function (v) { s.skew = v.val() || 0; });
      watch(s, s.db.ref('people'), function (v) { s.people = v.val() || {}; side(); head(); });
      watch(s, s.db.ref('on'), function (v) { s.on = v.val() || {}; side(); });
      watch(s, s.db.ref('.info/connected'), function (v) {
        if (!v.val()) return;
        var c = s.db.ref('on/' + s.me).push(); c.onDisconnect().remove(); c.set(firebase.database.ServerValue.TIMESTAMP).catch(function () { }); s.here = c;
      });
      watch(s, s.db.ref('mine/' + s.me), function (v) { mine(s, v.val() || {}); });
      s.timer = setInterval(function () { if (Date.now() > s.until - 30 * 60000) enter().then(function (x) { s.until = x.until; }).catch(function () { }); }, 5 * 60000);
      document.body.classList.add('chat-on');
    }).then(function () { busy = null; }, function (e) { busy = null; if (g === run) { stop(); throw e; } });
    return busy;
  }
  // Firebase 에 이름 없이 들어간 뒤, 회원 저장소가 그 번호에 로그인한 회원을 이어 줍니다
  function enter() {
    var a = fb.auth();
    return (a.currentUser ? Promise.resolve() : a.signInAnonymously()).then(function () { return a.currentUser.getIdToken(); }).then(function (t) { return call('open', { idt: t }); });
  }
  function watch(s, ref, f) {
    var g = function (v) { if (S === s) f(v); }, off = function () { ref.off('value', g); };
    ref.on('value', g, function (e) { if (S === s) lost(e); }); s.off.push(off); return off;
  }
  function lost(e) { stop(); if (el) fail(e); }
  function stop() {
    run++; busy = null; var s = S; S = null; form = ''; share = null; want = ''; var w = document.getElementById('chPops'); if (w) w.remove();
    if (s) { clearInterval(s.timer); s.off.forEach(function (f) { f(); }); Object.keys(s.rooms).forEach(function (r) { s.rooms[r].off.forEach(function (f) { f(); }); }); if (s.here) s.here.remove().catch(function () { }); s.db.goOffline(); }
    document.body.classList.remove('chat-on'); dot();
  }
  function mine(s, ids) {
    Object.keys(s.rooms).forEach(function (r) { if (!ids[r]) { s.rooms[r].off.forEach(function (f) { f(); }); delete s.rooms[r]; if (s.cur === r) { s.cur = ''; s.msgs = {}; talk(); } } });
    var first = !s.met; s.met = true;                          // 연결할 때 이미 있던 방은 그 뒤에 온 것만, 나중에 생긴 방은 첫 메시지부터 알립니다
    Object.keys(ids).forEach(function (r) {
      if (s.rooms[r]) return;
      var o = s.rooms[r] = { info: null, last: 0, seen: 0, told: first ? null : 0, off: [] }, w = function (p, f) { var ref = s.db.ref(p), g = function (v) { if (S === s && s.rooms[r] === o) { f(v.val()); side(); dot(); } }; ref.on('value', g, function () { }); o.off.push(function () { ref.off('value', g); }); };
      w('rooms/' + r, function (v) { if (!v) return; var t = o.info && o.info.m[s.me]; o.info = v; if (t && t !== v.m[s.me]) out(r); count(r); if (s.cur === r) { head(); if (!o.on) listen(r); } });
      w('last/' + r, function (v) { o.last = v || 0; if (o.told === null) o.told = o.last; count(r); if (s.cur === r) seen(); });
      w('seen/' + r, function (v) { o.seen = v && v[s.me] || 0; o.all = v || {}; count(r); if (s.cur === r) list(true); });
    });
    side();
  }
  function listen(r) {
    var s = S, o = s.rooms[r]; o.on = true;
    // 규칙이 방에 들어온 시각부터만 읽게 합니다. 보관 기간이 지난 것은 list() 에서 거릅니다
    var q = s.db.ref('msgs/' + r).orderByChild('at').startAt(o.info.m[s.me]);
    var g = function (v) { if (S === s && s.cur === r) { s.msgs = v.val() || {}; list(); seen(); } };
    q.on('value', g, function (e) { if (S !== s || s.rooms[r] !== o) return; if (o.info.t === 'g') return lost(e); o.on = false; out(r); });      // 1:1 은 다른 기기에서 나가면 읽기가 끊깁니다
    o.quiet = function () { q.off('value', g); o.on = false; }; o.off.push(function () { if (o.on) o.quiet(); });
  }

  /* ---------- 상태 ---------- */
  // 1:1 대화에서 나가면 저장소가 들어온 시각을 새로 적어, 어느 기기에서든 그 뒤의 대화만 보입니다(tools/member/Chat.gs 의 chQuit_). 새 메시지가 오기 전까지 목록에서 뺍니다
  // 저장소 코드가 옛 버전이면 나가기를 거절하므로, 그때는 나간 시각을 이 브라우저에 적어 화면에서만 감춥니다
  var LEFT = 'nlrc-chat-left:';
  function lefts() { try { return JSON.parse(localStorage.getItem(LEFT + S.me)) || {}; } catch (e) { return {}; } }
  function from(r) { return Math.max(cut(), lefts()[r] || 0); }
  function gone(r) { var i = info(r), t = i.t === 'g' ? 0 : Math.max(lefts()[r] || 0, i.m[S.me] !== i.at ? i.m[S.me] : 0); return !!t && S.cur !== r && S.rooms[r].last <= t; }
  function out(r) { if (S.cur === r) { close(); form = ''; talk(); } side(); dot(); }
  function leave(r) {
    var L = lefts(), c = cut(); Object.keys(L).forEach(function (k) { if (L[k] < c) delete L[k]; });
    L[r] = Math.max(now(), S.rooms[r].last);
    try { localStorage.setItem(LEFT + S.me, JSON.stringify(L)); } catch (e) { return say('이 브라우저에 저장할 수 없어 나가지 못했습니다.'); }
    out(r);
  }
  function info(r) { return S && S.rooms[r] && S.rooms[r].info; }
  function title(r) {
    var i = info(r); if (!i) return '';
    if (i.t === 'g') return i.n;
    var k = Object.keys(i.m).filter(function (x) { return x !== S.me; })[0]; return k ? nm(k) : '(상대 없음)';
  }
  function lv(k) { var p = S.people[k]; return p && p.v && window.NLRC_LEVEL ? window.NLRC_LEVEL.mark(p.v) : ''; }      // 이름 앞의 레벨 계급장
  function nm(k) { return S.people[k] ? S.people[k].n : '(탈퇴 또는 정지된 회원)'; }
  function fresh(r) { var o = S.rooms[r]; return o.info && o.last > o.seen && o.last >= o.info.m[S.me] && o.last > from(r); }
  function seen() { var r = S && S.cur; if (r && shown() && fresh(r)) S.db.ref('seen/' + r + '/' + S.me).set(firebase.database.ServerValue.TIMESTAMP).catch(function () { }); }
  function shown() { return !!el && el.isConnected && el.offsetParent !== null && !document.hidden; }
  // 메뉴에 읽지 않은 메시지 수를 붙이고 깜빡입니다. 그 대화를 열어 보면 꺼집니다
  function many(n) { return n > 99 ? '99+' : String(n); }
  function unread() { var L = S ? Object.keys(S.rooms).filter(function (r) { return fresh(r) && S.rooms[r].n; }).sort(function (x, y) { return S.rooms[y].last - S.rooms[x].last; }) : []; return { n: L.reduce(function (t, r) { return t + S.rooms[r].n; }, 0), rooms: L.map(function (r) { return { r: r, t: title(r), g: info(r).t === 'g' }; }) }; }
  function dot() {
    document.dispatchEvent(new CustomEvent('nlrc-unread'));         // 메인화면의 편지봉투(main.js)
    var b = document.querySelector('#sideNav [data-mode=chat]'); if (!b) return;
    var n = S ? Object.keys(S.rooms).reduce(function (t, r) { return t + (fresh(r) ? S.rooms[r].n || 0 : 0); }, 0) : 0, t = n ? many(n) : '', old = b.querySelector('.ch-nb'); if (t === (old ? old.textContent : '')) return;
    b.classList.toggle('ch-new', !!n); b.querySelectorAll('.ch-nb').forEach(function (x) { x.remove(); });
    if (n) ['.ic', '.lb'].forEach(function (q) { b.querySelector(q).insertAdjacentHTML('beforeend', '<span class="ch-nb"' + (q === '.ic' ? ' aria-hidden="true"' : ' title="읽지 않은 메시지 ' + t + '개"') + '>' + t + '</span>'); });
  }
  // 그 방의 읽지 않은 메시지를 셉니다(마지막 100개까지, 본인이 보낸 것과 초대·나가기 안내는 빼고). 새로 온 것이면 팝업도 띄웁니다
  function count(r) {
    var s = S, o = s.rooms[r], no = o.seq = (o.seq || 0) + 1; if (!o.info || o.told === null) return;
    if (!fresh(r)) { o.n = 0; o.told = Math.max(o.told, o.last); return; }
    s.db.ref('msgs/' + r).orderByChild('at').startAt(o.info.m[s.me]).limitToLast(100).once('value').then(function (v) {
      if (S !== s || s.rooms[r] !== o || o.seq !== no) return;
      var a = v.val() || {}, since = Math.max(o.seen, from(r)), ks = Object.keys(a).filter(function (k) { return a[k].at > since && a[k].m !== s.me && a[k].m !== '-'; }).sort(function (x, y) { return a[x].at - a[y].at; }), k = ks[ks.length - 1];
      o.n = fresh(r) ? ks.length : 0; side(); dot();
      if (k && a[k].at > o.told && !(r === s.cur && shown())) popup(r, a[k], o.n);
      o.told = Math.max(o.told, o.last);
    }).catch(function () { });
  }
  // 새 메시지 팝업(오른쪽 위, 5초). 보고 있는 대화에는 뜨지 않습니다
  var ICON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 4C6.9 4 3 7.1 3 11c0 2.4 1.5 4.5 3.9 5.8L6 20.5l4.2-2.7c.6.1 1.2.1 1.8.1 5.1 0 9-3.1 9-7S17.1 4 12 4z" fill="currentColor"/></svg>';
  function goRoom(r) { if (!S || !info(r)) return; if ($('.ch')) return room(r); want = r; location.hash = '#chat'; }
  function popup(r, x, n) {
    var w = document.getElementById('chPops'); if (!w) { w = document.createElement('div'); w.id = 'chPops'; w.setAttribute('role', 'status'); document.body.appendChild(w); }
    var t = ((x.l ? '자료: ' + x.l.t + ' ' : '') + (x.x || '') || (x.f ? '파일: ' + x.f.n : '')).replace(/\s+/g, ' '), old = w.querySelector('[data-pop="' + r + '"]'), d = document.createElement('div'), left = 5000, at = 0, timer = 0;
    if (old) old.remove(); while (w.children.length > 2) w.firstChild.remove();                          // 같은 방은 마지막 것만, 모두 세 개까지
    d.className = 'ch-pop'; d.dataset.pop = r;
    d.innerHTML = '<div class="ch-pt"><span>' + ICON + '</span><b>메신저</b>새 메시지' + (n > 1 ? ' ' + many(n) + '개' : '') + '</div><button type="button" class="ch-pg"><i aria-hidden="true">' + esc(Array.from(x.n)[0] || '') + '</i><span><b>' + esc(x.n) + (info(r).t === 'g' ? ' <small>' + esc(title(r)) + '</small>' : '') + '</b><span class="ch-px1">' + esc(t.length > 60 ? t.slice(0, 60) + '…' : t) + '</span></span><time>' + clock(x.at) + '</time></button><button type="button" class="ch-px" aria-label="닫기">×</button>';
    // 다른 창을 보고 있거나 팝업에 마우스를 올린 동안은 시간을 세지 않습니다
    var go = function () { if (!timer && !document.hidden) { at = Date.now(); timer = setTimeout(off, left); } }, wait = function () { if (timer) { clearTimeout(timer); timer = 0; left = Math.max(1500, left - (Date.now() - at)); } };
    var vis = function () { if (document.hidden) wait(); else go(); }, off = function () { clearTimeout(timer); document.removeEventListener('visibilitychange', vis); d.remove(); };
    d.addEventListener('mouseenter', wait); d.addEventListener('mouseleave', go); document.addEventListener('visibilitychange', vis);
    d.querySelector('.ch-px').addEventListener('click', off);
    d.querySelector('.ch-pg').addEventListener('click', function () { off(); goRoom(r); });
    w.appendChild(d); go();
  }
  document.addEventListener('visibilitychange', seen);

  /* ---------- 화면 ---------- */
  var $ = function (q) { return el && el.querySelector(q); };
  function say(t, ok) { var m = $('#chMsg'); if (m) { m.textContent = t || ''; m.className = 'sh-msg' + (ok ? ' ok' : ''); } }
  function fail(e) { el.innerHTML = '<div class="lw-card lw-empty">' + esc(why(e)) + ' <button type="button" data-ch="again">다시 연결</button></div>'; }
  function open(box) {
    el = box;
    if (S) return draw();
    el.innerHTML = '<div class="lw-card lw-empty">메신저에 연결하는 중입니다.</div>';
    start().then(function () { if (el === box && S) draw(); }, function (e) { if (el === box) fail(e); });
  }
  function hide() { if (S && S.cur) close(); el = null; }
  function close() { var o = S.rooms[S.cur]; if (o && o.on) o.quiet(); S.cur = ''; S.msgs = {}; }
  function draw() {
    el.innerHTML = '<div class="ch"><div class="lw-card ch-side"><button type="button" class="primary" data-ch="new">단체 채팅방 만들기</button><div id="chSide"></div></div><div class="lw-card ch-main" id="chMain"></div></div>';
    side(); if (want && info(want)) room(want); else talk(); want = '';
  }
  function side() {
    var b = $('#chSide'); if (!b || !S) return;
    var rs = Object.keys(S.rooms).filter(function (r) { return info(r) && !gone(r); }).sort(function (x, y) { return (S.rooms[y].last || S.rooms[y].info.at) - (S.rooms[x].last || S.rooms[x].info.at); });
    var ps = Object.keys(S.people).filter(function (k) { return k !== S.me; }).sort(function (x, y) { return !!S.on[y] - !!S.on[x] || (S.people[x].n < S.people[y].n ? -1 : 1); });
    b.innerHTML = '<h3>대화방</h3>' + (rs.map(function (r) {
      var o = S.rooms[r], i = o.info;
      return '<button type="button" class="ch-r' + (S.cur === r ? ' on' : '') + '" data-room="' + r + '"><b>' + esc(title(r)) + '</b>' + (i.t === 'g' ? '<small>' + Object.keys(i.m).length + '명</small>' : '') + (fresh(r) && o.n ? '<i title="읽지 않은 메시지">' + many(o.n) + '</i>' : '') + (o.last > from(r) ? '<time>' + (day(o.last) === day(now()) ? clock(o.last) : day(o.last).slice(6)) + '</time>' : '') + '</button>';
    }).join('') || '<p class="sh-meta">아직 대화방이 없습니다. 아래에서 이름을 누르면 1:1 대화가 열립니다.</p>') +
      '<h3>회원 <small>접속 중 ' + ps.filter(function (k) { return S.on[k]; }).length + '명</small></h3>' + (ps.map(function (k) {
        return '<button type="button" class="ch-p" data-one="' + k + '"><span class="ch-on' + (S.on[k] ? ' y' : '') + '"></span><b>' + lv(k) + esc(S.people[k].n) + '</b><small>' + esc([S.people[k].t, S.people[k].r].filter(Boolean).join(' ')) + (S.on[k] ? ' · 접속 중' : '') + '</small></button>';
      }).join('') || '<p class="sh-meta">다른 회원이 없습니다.</p>');
  }
  function pick(ks) { return '<div class="ch-pick">' + (ks.map(function (k) { return '<label><input type="checkbox" value="' + k + '"> ' + lv(k) + esc(S.people[k].n) + ' <small>' + esc([S.people[k].t, S.people[k].r].filter(Boolean).join(' ')) + '</small></label>'; }).join('') || '<p class="sh-meta">초대할 수 있는 회원이 없습니다.</p>') + '</div>'; }
  function talk() {
    var m = $('#chMain'); if (!m || !S) return;
    if (form === 'new') {
      m.innerHTML = '<form id="chNew" class="sh-form"><h2>단체 채팅방 만들기</h2><label>채팅방 이름<input name="name" maxlength="40" required></label><b class="ch-l">초대할 회원</b>' + pick(Object.keys(S.people).filter(function (k) { return k !== S.me; })) + '<div class="sh-acts"><button type="submit" class="primary">만들기</button><button type="button" data-ch="cancel">취소</button><span class="sh-msg" id="chMsg" role="status"></span></div></form>';
      return m.querySelector('input').focus();
    }
    if (!S.cur) { m.innerHTML = (share ? banner() : '') + '<div class="lw-empty">' + (share ? '보낼 대화방이나 회원을 선택해 주세요.' : '대화방이나 회원을 선택해 주세요.') + '<br><small>대화와 파일은 ' + S.months + '개월 동안 보관한 뒤 지웁니다.</small></div>'; return; }
    m.innerHTML = '<div class="ch-h" id="chHead"></div><div id="chForm"></div><div class="ch-list" id="chList" tabindex="0" aria-label="대화 내용" aria-live="polite"></div>' +
      '<form id="chSend" class="ch-send-f"><div id="chShare">' + banner() + '</div><textarea rows="2" maxlength="2000" aria-label="메시지" placeholder="메시지 (Enter로 보내기, Shift+Enter로 줄 바꾸기)"></textarea><div class="sh-acts"><button type="submit" class="primary">보내기</button><button type="button" data-ch="file">파일</button><button type="button" data-ch="link">링크</button><input type="file" id="chFile" multiple hidden><span class="sh-msg" id="chMsg" role="status"></span></div></form>';
    head(); list(); m.querySelector('textarea').focus();
  }
  function banner() { return share ? '<div class="ch-b"><span>보낼 자료: <b>' + esc(share.t) + '</b></span><button type="button" data-ch="unshare">빼기</button></div>' : ''; }
  function head() {
    var h = $('#chHead'), i = S && info(S.cur); if (!h || !i) return;
    h.innerHTML = '<h2>' + esc(title(S.cur)) + '</h2><span class="sh-meta">' + (i.t === 'g' ? esc(Object.keys(i.m).map(nm).join(', ')) : '1:1 대화') + '</span>' + (i.t === 'g' ? '<button type="button" data-ch="invite">초대</button>' : '') + '<button type="button" data-ch="quit">나가기</button>';
  }
  function invite() {
    var f = $('#chForm'), i = info(S.cur); if (!f) return;
    f.innerHTML = form !== 'invite' ? '' : '<form id="chInv" class="ch-inv"><b class="ch-l">초대할 회원</b>' + pick(Object.keys(S.people).filter(function (k) { return !i.m[k]; })) + '<div class="sh-acts"><button type="submit" class="primary">초대하기</button><button type="button" data-ch="cancel">취소</button><span class="sh-meta">초대받은 사람에게는 들어온 뒤의 대화만 보입니다.</span></div></form>';
  }
  function text(s) { return esc(s).replace(/https?:\/\/[^\s<]+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>'; }); }
  function list(keep) {
    var b = $('#chList'); if (!b || !S || !S.cur) return;
    var low = b.scrollHeight - b.scrollTop - b.clientHeight < 60, pos = b.scrollTop, d0 = '', c = from(S.cur), o = S.rooms[S.cur], others = Object.keys(o.info ? o.info.m : {}).filter(function (k) { return k !== S.me; });
    var ks = Object.keys(S.msgs).filter(function (k) { return S.msgs[k].at > c; }).sort(function (x, y) { return S.msgs[x].at - S.msgs[y].at || (x < y ? -1 : 1); });
    b.innerHTML = ks.map(function (k) {
      var x = S.msgs[k], d = day(x.at), h = d !== d0 ? '<div class="ch-day">' + d + '</div>' : ''; d0 = d;
      if (x.m === '-') return h + '<div class="ch-n">' + esc(x.x) + '</div>';
      var mineM = x.m === S.me, un = mineM ? others.filter(function (p) { return !(o.all && o.all[p] >= x.at) && o.info.m[p] <= x.at; }).length : 0;
      return h + '<div class="ch-m' + (mineM ? ' me' : '') + '">' + (mineM ? '' : '<b>' + esc(x.n) + '</b>') + '<div class="ch-t">' + (x.l ? '<div class="ch-k"><b>' + esc(x.l.t) + '</b>' + (x.l.s ? '<small>' + esc(x.l.s) + '</small>' : '') + '<button type="button" data-go="' + esc(x.l.u) + '">자료 보기</button></div>' : '') + (x.x ? '<div' + (x.x.length > 600 ? ' class="ch-long" tabindex="0"' : '') + '>' + text(x.x) + '</div>' : '') +
        (x.f ? '<div class="ch-k"><b>' + esc(x.f.n) + '</b><small>' + size(x.f.s) + '</small><button type="button" data-get="' + k + '">내려받기</button></div>' : '') + '</div><small class="ch-at">' + clock(x.at) + (un ? ' · 안 읽음 ' + un : '') + '</small></div>';
    }).join('') || '<div class="lw-empty">아직 대화가 없습니다.</div>';
    b.scrollTop = low || !keep ? b.scrollHeight : pos;
  }

  /* ---------- 하는 일 ---------- */
  function room(r) { if (S.cur && S.cur !== r) close(); form = ''; S.cur = r; S.msgs = {}; talk(); side(); var p = document.querySelector('[data-pop="' + r + '"]'); if (p) p.remove(); if (info(r) && !S.rooms[r].on) listen(r); }
  function make(o, b) {
    var s = S; if (b) b.disabled = true; say('여는 중입니다.', true);
    return call('room', o).then(function (d) { if (S !== s) return; form = ''; var n = 0; (function f() { if (S !== s) return; if (info(d.id)) return room(d.id); if (n++ < 100) setTimeout(f, 100); })(); }, function (e) { if (b) b.disabled = false; if (S === s) { if ($('#chMsg')) say(why(e)); else { var m = $('#chMain'); if (m) m.insertAdjacentHTML('afterbegin', '<div class="sh-msg">' + esc(why(e)) + '</div>'); } } });
  }
  function send(v) {
    var s = S, r = s.cur, T = firebase.database.ServerValue.TIMESTAMP, x = { m: s.me, n: M().me().name, at: T }, up = {}, t = share;
    if (v) x.x = v; if (t) x.l = t; if (!v && !t) return Promise.resolve();
    up['msgs/' + r + '/' + s.db.ref('msgs').push().key] = x; up['last/' + r] = T; up['seen/' + r + '/' + s.me] = T;
    share = null; if ($('#chShare')) $('#chShare').innerHTML = ''; say('');
    return s.db.ref().update(up).catch(function (e) { if (S === s && s.cur === r) { if (t) { share = t; if ($('#chShare')) $('#chShare').innerHTML = banner(); } var a = $('#chSend textarea'); if (a && !a.value) a.value = v; say('보내지 못했습니다. ' + why(e)); } });
  }
  function files(fs) {
    var s = S, r = s.cur, a = Array.prototype.slice.call(fs), big = a.filter(function (f) { return f.size > s.max; });
    if (big.length) return say(big[0].name + ': 파일은 ' + size(s.max).replace('.0', '') + '까지 올릴 수 있습니다.');
    a.reduce(function (p, f, i) {
      return p.then(function () {
        if (S === s && s.cur === r) say(f.name + ' 올리는 중입니다' + (a.length > 1 ? ' (' + (i + 1) + '/' + a.length + ')' : '') + '.', true);
        return new Promise(function (res, rej) { var d = new FileReader(); d.onload = function () { res(String(d.result).split(',')[1] || ''); }; d.onerror = function () { rej(new Error('파일을 읽지 못했습니다.')); }; d.readAsDataURL(f); });
      }).then(function (z) { return call('put', { id: r, name: f.name, data: z }); });
    }, Promise.resolve()).then(function () { if (S === s && s.cur === r) say(''); }, function (e) { if (S === s && s.cur === r) say(why(e)); });
  }
  function get(b) {
    var t = b.textContent; b.disabled = true; b.textContent = '받는 중';
    call('get', { id: S.cur, mid: b.dataset.get }).then(function (d) {
      var s = atob(d.data), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u], { type: 'application/octet-stream' })); a.download = d.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
    }).catch(function (e) { say(why(e)); }).then(function () { b.disabled = false; b.textContent = t; });
  }
  // 자료 주소: 'interp|묶음|번호', 'guide|자료|쪽|제목', 'share|자료', 'case|사건', '#law=...', '#issue=...', 'https://...' 만 엽니다
  function go(u) {
    var p = u.split('|');
    if (p[0] === 'interp' && window.NLRC_INTERP) { location.hash = '#interp'; NLRC_INTERP.go(p[1], p.slice(2).join('|')); }
    else if (p[0] === 'guide' && window.NLRC_GUIDES) NLRC_GUIDES.at(p[1], +p[2], p.slice(3).join('|')).catch(function (e) { say(e.message); });
    else if (p[0] === 'share' && window.NLRC_SHARE) { location.hash = '#share'; NLRC_SHARE.find(p[1]); }
    else if (p[0] === 'case' && window.openOriginal) window.openOriginal(p.slice(1).join('|'));
    else if (/^#(law|issue)=[\w&=:.-]+$/.test(u)) location.hash = u;
    else if (/^https?:\/\//.test(u)) window.open(u, '_blank', 'noopener');
  }
  function link() {
    var f = $('#chForm'); form = 'link';
    f.innerHTML = '<form id="chLink" class="ch-inv"><div class="sh-row"><label>제목<input name="t" maxlength="200" required></label><label>주소<input name="u" type="url" maxlength="500" pattern="https?://.+" placeholder="https://" required></label></div><div class="sh-acts"><button type="submit" class="primary">넣기</button><button type="button" data-ch="cancel">취소</button><span class="sh-meta">사이트의 자료는 그 화면의 「공유」로 내용과 함께 보낼 수 있습니다.</span></div></form>';
    f.querySelector('input').focus();
  }
  // 「공유」 창(send.js)이 씁니다. 받을 수 있는 회원과 들어 있는 단체 채팅방
  function targets() {
    var s = S, by = function (a, b) { return !!b.on - !!a.on || (a.n < b.n ? -1 : 1); };
    // 막 연결했으면 명단이 올 때까지 잠깐 기다립니다
    return new Promise(function (res, rej) { var n = 0; (function f() { if (!s || S !== s) return rej(new Error('메신저 연결이 끊겼습니다. 다시 눌러 주세요.')); if (Object.keys(s.people).length && (s.met || n > 20)) return res(); if (n++ > 100) return rej(new Error('회원 명단을 받지 못했습니다. 잠시 뒤 다시 눌러 주세요.')); setTimeout(f, 100); })(); }).then(function () {
      return { people: Object.keys(s.people).filter(function (k) { return k !== s.me; }).map(function (k) { var p = s.people[k]; return { k: k, n: p.n, s: [p.t, p.r].filter(Boolean).join(' '), on: !!s.on[k] }; }).sort(by),
        rooms: Object.keys(s.rooms).filter(function (r) { return info(r) && info(r).t === 'g'; }).map(function (r) { return { id: r, n: info(r).n, c: Object.keys(info(r).m).length }; }).sort(by) };
    });
  }
  function pack(blob) {
    if (S && blob.size > S.max) return Promise.reject(new Error('파일이 ' + size(S.max).replace('.0', '') + '를 넘어 보낼 수 없습니다.'));
    return new Promise(function (res, rej) { var d = new FileReader(); d.onload = function () { res(String(d.result).split(',')[1] || ''); }; d.onerror = function () { rej(new Error('파일을 읽지 못했습니다.')); }; d.readAsDataURL(blob); });
  }
  // to { one: 회원 } 또는 { room: 방 }. at 에 어디까지 갔는지 적어, 다시 보낼 때 이미 간 것은 보내지 않습니다. 같은 메시지 번호를 쓰므로 답이 늦어 다시 눌러도 두 번 가지 않습니다
  function deliver(to, m, file, at) {
    var s = S, gone = function () { if (!s || S !== s) throw new Error('메신저 연결이 끊겼습니다. 창을 닫고 다시 눌러 주세요.'); };
    return Promise.resolve().then(function () { gone(); return at.room || to.room || call('room', { to: [to.one] }).then(function (d) { return d.id; }); }).then(function (r) {
      gone(); at.room = r; if (at.sent) return;
      var T = firebase.database.ServerValue.TIMESTAMP, x = { m: s.me, n: M().me().name, at: T }, up = {}, ref = s.db.ref('msgs/' + r), again = !!at.key;
      if (m.x) x.x = m.x; if (m.l) x.l = m.l; at.key = at.key || ref.push().key;
      up['msgs/' + r + '/' + at.key] = x; up['last/' + r] = T; up['seen/' + r + '/' + s.me] = T;
      var late = new Promise(function (res, rej) { setTimeout(function () { rej(new Error('답이 늦어 갔는지 확인하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.')); }, 20000); });
      // 이미 들어간 번호에는 규칙이 다시 쓰지 못하게 합니다. 앞서 늦게라도 들어갔으면 보낸 것으로 봅니다
      return Promise.race([s.db.ref().update(up).catch(function (e) { if (again && s.rooms[r] && /denied/i.test(e.code + e.message)) return; throw e; }), late]).then(function () { at.sent = true; });
    }).then(function () { gone(); return file ? call('put', { id: at.room, name: file.name, data: file.data }) : null; });
  }

  // office.js 의 화면(#officeWrap) 안에서만 받습니다
  function onClick(e) {
    if (!el) return;
    var b = e.target.closest('[data-ch],[data-room],[data-one],[data-get],[data-go]'); if (!b) return;
    var a = b.dataset.ch;
    if (a === 'again') return open(el);
    if (!S) return;
    if (b.dataset.room) return room(b.dataset.room);
    if (b.dataset.one) return make({ to: [b.dataset.one] }, b).then(function () { b.disabled = false; });
    if (b.dataset.get) return get(b);
    if (b.dataset.go) return go(b.dataset.go);
    if (a === 'new') { if (S.cur) close(); form = 'new'; talk(); side(); }
    else if (a === 'cancel') { var was = form; form = ''; if (was === 'new') talk(); else $('#chForm').innerHTML = ''; }
    else if (a === 'invite') { form = form === 'invite' ? '' : 'invite'; invite(); }
    else if (a === 'link') link();
    else if (a === 'file') $('#chFile').click();
    else if (a === 'unshare') { share = null; if ($('#chShare')) $('#chShare').innerHTML = ''; else talk(); }
    else if (a === 'quit') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '정말 나가기'; if (info(S.cur).t !== 'g') say('나가면 지금까지의 대화가 내 화면에서 사라집니다. 상대에게는 그대로 있고, 새 메시지가 오면 다시 나타납니다.', true); return; }
      var q = S.cur; b.disabled = true;
      call('quit', { id: q }).then(function () { if (info(q) && info(q).t !== 'g') out(q); }, function (x) { if (info(q) && /1:1 대화는 나갈 수/.test(x.message)) return leave(q); b.disabled = false; say(why(x)); });
    }
  }
  function onSubmit(e) {
    var f = e.target; if (!/^ch(New|Send|Inv|Link)$/.test(f.id) || !S) return;
    e.preventDefault();
    var ks = Array.prototype.map.call(f.querySelectorAll('.ch-pick input:checked'), function (x) { return x.value; }), b = f.querySelector('[type=submit]');
    if (f.id === 'chSend') { var t = f.querySelector('textarea'), v = t.value.trim(); t.value = ''; send(v); }
    else if (f.id === 'chLink') { share = { t: f.elements.t.value.trim(), s: '', u: f.elements.u.value.trim() }; form = ''; $('#chForm').innerHTML = ''; $('#chShare').innerHTML = banner(); $('#chSend textarea').focus(); }
    else if (!ks.length) say('초대할 회원을 선택해 주세요.');
    else if (f.id === 'chNew') make({ group: true, name: f.elements.name.value, to: ks }, b);
    else { var s = S; b.disabled = true; call('invite', { id: S.cur, to: ks }).then(function () { if (S === s) { form = ''; if ($('#chForm')) $('#chForm').innerHTML = ''; say('초대했습니다.', true); } }, function (x) { b.disabled = false; say(why(x)); }); }
  }
  function onKey(e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && e.target.closest('#chSend') && e.target.tagName === 'TEXTAREA') { e.preventDefault(); e.target.form.requestSubmit(); } }   // 한글을 조합하는 중의 Enter 는 보내지 않음
  function onChange(e) { if (e.target.id === 'chFile' && e.target.files.length) { files(e.target.files); e.target.value = ''; } }
  window.NLRC_CHAT = { unread: unread, go: goRoom, targets: targets, pack: pack, deliver: deliver, why: why, open: open, hide: hide, stop: stop, start: start, bind: function (w) { w.addEventListener('click', onClick); w.addEventListener('submit', onSubmit); w.addEventListener('keydown', onKey); w.addEventListener('change', onChange); } };
})();
