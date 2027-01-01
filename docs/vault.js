// 관리자 전용 탭(회원사 서류, 괴롭힘 판례)이 함께 쓰는 비밀번호 확인과 저장소 연결. forms.js, bully.js 보다 먼저 불러야 합니다.
// 비밀번호는 구글 쪽(tools/vault/Code.gs)에서만 맞춰 봅니다. 이 파일에는 비밀번호도, 비밀번호를 맞춰 볼 수 있는 값도 두지 않습니다.
// 받은 자료와 비밀번호는 이 화면의 메모리에만 두고 브라우저 저장소에 남기지 않습니다. 30분 동안 조작이 없거나 새로 고치면 다시 잠깁니다.
(function () {
  'use strict';
  // ▼ Apps Script 웹 앱 주소(https://script.google.com/macros/s/.../exec). 비어 있으면 탭은 보이지만 열리지 않습니다.
  var API = 'https://script.google.com/macros/s/AKfycbzeMWYlfyCEinvHvIAzAWfCx8ZeiQHZbyWFjxTUmv25tS6QwaaYOAYqH6SppzqB_t5yyg/exec';
  var IDLE = 30 * 60 * 1000;
  var pw = '', last = 0, locks = [];
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function send(o) {
    // text/plain 으로 보내야 브라우저가 사전 확인 요청(OPTIONS)을 보내지 않습니다. Apps Script 는 그 요청에 답하지 못합니다.
    var b = JSON.stringify(o), p = fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: b })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .catch(function () { throw new Error('저장소에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); })
      .then(function (d) { if (!d.ok) { var e = new Error(d.error || '처리하지 못했습니다.'); e.auth = d.auth; throw e; } return d; });
    return window.NLRC_BAR ? window.NLRC_BAR.watch(o, b.length, p) : p;      // 진행바(progress.js)
  }
  // 비밀번호를 붙여 보냅니다. 도중에 비밀번호가 바뀌었거나 잠겼으면 화면도 잠급니다
  function call(o) {
    if (!pw) return Promise.reject(new Error('잠겨 있습니다. 비밀번호를 다시 넣어 주세요.'));
    var q = {}, used = pw; Object.keys(o).forEach(function (k) { q[k] = o[k]; }); q.pw = pw;
    return send(q).then(function (d) {
      if (pw !== used) throw new Error('잠겨 있습니다. 비밀번호를 다시 넣어 주세요.');      // 답을 기다리는 사이 잠겼으면 자료를 넘기지 않음
      return d;
    }, function (e) { if (e.auth && pw === used) lock(); throw e; });
  }
  function lock() { if (!pw) return; pw = ''; locks.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
  function touch() { last = Date.now(); }
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (t) { document.addEventListener(t, function () { if (pw && Date.now() - last > IDLE) lock(); else touch(); }, { capture: true, passive: true }); });
  setInterval(function () { if (pw && Date.now() - last > IDLE) lock(); }, 30000);

  // el 안에 비밀번호 칸을 그리고, 맞으면 done() 을 부릅니다
  function gate(el, title, done) {
    if (pw) return done();
    el.innerHTML = '<form class="lw-card sh-login" autocomplete="off"><b>' + esc(title) + '</b>' + (API ?
      '<input type="password" placeholder="관리자 비밀번호" autocomplete="off" aria-label="관리자 비밀번호"><button type="submit" class="primary">열기</button><span class="sh-msg" role="status"></span>' :
      '<span class="sh-meta">준비 중인 탭입니다. 관리자가 저장소를 연결하면 비밀번호로 열 수 있습니다.</span>') + '</form>';
    if (!API) return;
    var f = el.querySelector('form'), i = f.querySelector('input'), b = f.querySelector('button'), m = f.querySelector('.sh-msg');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = i.value; if (!v) return;
      b.disabled = true; m.className = 'sh-msg ok'; m.textContent = '확인 중입니다.';
      send({ t: 'login', pw: v }).then(function () { pw = v; i.value = ''; touch(); done(); })
        .catch(function (e) { b.disabled = false; m.className = 'sh-msg'; m.textContent = e.message; i.select(); });
    });
    var lk = document.getElementById('lock'); if (!lk || getComputedStyle(lk).display === 'none') i.focus();   // 첫 화면 비밀번호 칸의 입력을 빼앗지 않게
  }
  window.NLRC_VAULT = { ready: function () { return !!API; }, on: function () { return !!pw; }, gate: gate, call: call, lock: lock, onLock: function (f) { locks.push(f); } };
})();
