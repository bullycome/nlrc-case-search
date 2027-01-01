// 「공유」 단추: 보고 있는 자료의 내용과 원문 링크를 고른 회원이나 단체 채팅방에 메신저(chat.js)로 보냅니다. chat.js 뒤에 불러야 합니다.
// 단추는 <button data-send="이름">, 보낼 내용은 각 화면이 window.NLRC_SHARES[이름] = function (단추) { return 자료 또는 Promise } 로 알려 줍니다.
//   자료 { title 제목, cite 사건번호 등, text 내용, url 원문 주소(https), app 앱 안의 주소(chat.js 의 go), name 파일 이름과 file() → Promise<Blob>, always 내용이 짧아도 파일을 붙임, warn 보내기 전 확인할 말, lock 관리자 전용 탭의 자료 }
// 권한이 사람마다 다른 화면(법인 의견서, 내부관리, 직장내 괴롭힘 판례)에는 달지 않습니다(노무사님 결정, 2027. 1. 1.).
(function () {
  'use strict';
  var MAX = 2000, NOTE = 300;                                  // 메시지 하나의 글자 수(tools/member/Chat.gs 의 규칙)
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var CH = window.NLRC_CHAT, X = null, busy = false, done = {}, gen = 0;
  window.NLRC_SHARES = window.NLRC_SHARES || {};
  if (!CH) return;
  var d = document.createElement('dialog');
  d.id = 'snDlg'; d.setAttribute('data-private', ''); d.setAttribute('aria-labelledby', 'snT'); document.body.appendChild(d);
  var $ = function (q) { return d.querySelector(q); };
  function say(t, ok) { var m = $('#snMsg'); if (m) { m.textContent = t || ''; m.className = 'sh-msg' + (ok ? ' ok' : ''); } }

  // 링크 카드의 주소. 앱 안의 화면이 먼저이고, 없으면 원문입니다(규칙이 받는 길이까지만)
  function addr(x) { var u = x.app || x.url || ''; return u.length <= 500 ? u : ''; }
  // 메시지 글: 덧붙인 말, 제목(링크 카드가 없을 때), 원문 주소, 내용. 길면 내용의 앞부분만 넣고 그 사실을 적습니다
  function compose(x, note) {
    var head = (note ? note + '\n\n' : '') + (addr(x) ? '' : x.title + (x.cite ? '\n' + x.cite : '') + '\n\n'), from = x.url ? '원문: ' + x.url + '\n\n' : '', t = String(x.text || '').trim(), cut = false;
    head += from;
    if (head.length + t.length > MAX) {
      cut = true;
      var more = '\n…\n(' + (x.file ? '앞부분입니다. 전체 내용은 함께 보낸 파일에 있습니다.' : '앞부분입니다. 전체 내용은 ' + (addr(x) ? '「자료 보기」' + (x.url && x.app ? '나 원문 링크' : '') : '원문 링크') + '에서 볼 수 있습니다.') + ')';
      var n = Math.max(0, MAX - head.length - more.length), s = t.slice(0, n), br = s.lastIndexOf('\n'); if (br > n * 0.8) s = s.slice(0, br);
      t = s.replace(/[\ud800-\udbff]$/, '').trim() + more;
    }
    return { x: (head + t).trim(), cut: cut };
  }
  function card(x) { var u = addr(x); return u ? { t: (x.title || '자료').slice(0, 200), s: (x.cite || '').slice(0, 200), u: u } : null; }

  function open(b) {
    var f = window.NLRC_SHARES[b.dataset.send], g = ++gen; if (!f || busy) return;
    X = null; done = {};
    d.innerHTML = top() + '<div class="sn-bd"><p class="sh-meta" role="status">자료와 회원 명단을 불러오는 중입니다.</p></div>';
    if (!d.open) d.showModal();
    Promise.resolve().then(function () { return f(b); }).then(function (x) {
      if (!x) throw new Error('보낼 자료를 찾지 못했습니다. 화면을 새로 고친 뒤 다시 눌러 주세요.');
      return CH.start().then(function () { return CH.targets(); }, function (e) { throw new Error(CH.why(e)); }).then(function (t) { if (g === gen && d.open) { X = x; draw(t); } });
    }).catch(function (e) { if (g === gen && d.open) $('.sn-bd').innerHTML = '<div class="sh-msg" role="alert">' + esc(e.message || '자료를 불러오지 못했습니다.') + '</div>'; });
  }
  function top() { return '<div class="sn-top"><b id="snT">메신저로 공유</b><button type="button" class="sn-x" data-sn="close" aria-label="닫기">×</button></div>'; }
  function who(v, name, sub, on) { return '<label data-k="' + esc(v) + '" data-f="' + esc((name + sub).replace(/\s+/g, '').toLowerCase()) + '"><input type="checkbox" value="' + esc(v) + '"><span class="sn-on' + (on ? ' y' : '') + '"></span><b>' + esc(name) + '</b><small>' + esc(sub) + (on ? (sub ? ' · ' : '') + '접속 중' : '') + '</small><i></i></label>'; }
  function draw(t) {
    d.innerHTML = top() + '<form class="sn-bd"><div class="sn-it"><b>' + esc(X.title) + '</b>' + (X.cite ? '<small>' + esc(X.cite) + '</small>' : '') + '</div>' + (X.warn ? '<div class="sn-warn">' + esc(X.warn) + '</div>' : '') +
      '<div class="sn-h"><b>받을 사람</b><input type="search" id="snQ" placeholder="이름, 팀 찾기" aria-label="받을 사람 찾기"></div>' +
      '<div class="sn-list" id="snList">' + (t.people.length ? t.people.map(function (p) { return who('p:' + p.k, p.n, p.s, p.on); }).join('') : '<p class="sh-meta">다른 회원이 없습니다.</p>') +
      (t.rooms.length ? '<h4>단체 채팅방</h4>' + t.rooms.map(function (r) { return who('r:' + r.id, r.n, r.c + '명', false); }).join('') : '') + '</div>' +
      '<label class="sn-nt">덧붙일 말 <small>(선택)</small><textarea id="snNote" rows="2" maxlength="' + NOTE + '"></textarea></label>' +
      '<details class="sn-pv"' + (X.warn ? ' open' : '') + '><summary>보낼 내용 미리보기</summary><div id="snPv"></div></details>' +
      '<div class="sn-acts"><button type="submit" class="primary" id="snGo" disabled>보내기</button><button type="button" data-sn="close">닫기</button><span class="sh-msg" id="snMsg" role="status"></span></div></form>';
    preview(); if (window.innerWidth > 640) $('#snQ').focus();
  }
  function preview() {
    var c = compose(X, $('#snNote').value.trim()), k = card(X);
    $('#snPv').innerHTML = (k ? '<div class="sn-cd"><b>' + esc(k.t) + '</b>' + (k.s ? '<small>' + esc(k.s) + '</small>' : '') + '<span>자료 보기</span></div>' : '') + '<div class="sn-tx">' + esc(c.x) + '</div>' + (X.file && (c.cut || X.always) ? '<div class="sn-cd"><b>첨부 파일</b><small>' + esc(X.name || '') + '</small></div>' : '');
  }
  function picked() { return Array.prototype.filter.call(d.querySelectorAll('.sn-list input'), function (i) { return i.checked && !i.disabled; }); }
  function count() { var n = picked().length, b = $('#snGo'); b.disabled = busy || !n; b.textContent = n ? n + '곳에 보내기' : '보내기'; }

  // 한 곳씩 차례로 보냅니다. 이미 간 곳은 다시 보내지 않고, 안 된 곳만 체크를 남겨 다시 보낼 수 있게 합니다
  function send() {
    var L = picked(), x = X, c = compose(x, $('#snNote').value.trim()), ok = 0, bad = [], file = null; if (!L.length || busy) return;
    busy = true; d.querySelectorAll('input,textarea,button').forEach(function (e) { e.disabled = true; });
    say('보내는 중입니다.', true);
    Promise.resolve(x.file && (c.cut || x.always) ? x.file() : null).then(function (f) {
      file = f; if (f) return CH.pack(f).then(function (z) { file = { name: x.name, data: z }; });
    }).then(function () {
      return L.reduce(function (p, i, n) {
        return p.then(function () {
          var k = i.value, l = i.closest('label'), s = done[k] = done[k] || {}; say('보내는 중입니다(' + (n + 1) + '/' + L.length + ').', true);
          return CH.deliver(k.slice(0, 2) === 'p:' ? { one: k.slice(2) } : { room: k.slice(2) }, { x: c.x, l: card(x) }, file, s).then(function () { ok++; s.ok = true; l.className = 'ok'; l.querySelector('i').textContent = '보냄'; i.checked = false; }, function (e) { bad.push(e); l.className = 'no'; l.querySelector('i').textContent = s.sent ? '파일을 못 보냄' : '못 보냄'; });
        });
      }, Promise.resolve());
    }).catch(function (e) { bad.push(e); }).then(function () {
      busy = false; if (!d.open || !$('#snGo')) return;
      d.querySelectorAll('input,textarea,button').forEach(function (e) { e.disabled = false; });
      Object.keys(done).forEach(function (k) { if (done[k].ok) { var i = d.querySelector('.sn-list [data-k="' + k + '"] input'); if (i) i.disabled = true; } });
      count(); say((ok ? ok + '곳에 보냈습니다.' : '') + (bad.length ? (ok ? ' ' : '') + '보내지 못한 곳이 있습니다. ' + CH.why(bad[0]) : ''), !bad.length);
    });
  }

  d.addEventListener('submit', function (e) { e.preventDefault(); send(); });
  d.addEventListener('change', function (e) { if (e.target.closest('.sn-list')) count(); });
  d.addEventListener('input', function (e) {
    if (e.target.id === 'snNote') preview();
    else if (e.target.id === 'snQ') { var q = e.target.value.replace(/\s+/g, '').toLowerCase(); d.querySelectorAll('.sn-list label').forEach(function (l) { l.hidden = !!q && l.dataset.f.indexOf(q) < 0 && !l.querySelector('input').checked; }); }
  });
  d.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'snQ') e.preventDefault(); });
  d.addEventListener('cancel', function (e) { if (busy) e.preventDefault(); });
  d.addEventListener('close', function () { gen++; X = null; d.innerHTML = ''; });
  d.addEventListener('click', function (e) { if (!busy && (e.target === d || e.target.closest('[data-sn=close]'))) d.close(); });
  // 표나 카드가 스스로 받는 누르기보다 먼저 받습니다
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-send]'); if (!b) return; e.preventDefault(); e.stopPropagation(); open(b); }, true);
  // 관리자 전용 탭이 잠기면 그 탭에서 연 공유 창도 닫습니다
  if (window.NLRC_VAULT) window.NLRC_VAULT.onLock(function () { if (d.open && (!X || X.lock)) d.close(); });
  // 메신저가 모두에게 열려 있으면 로그인하자마자, 아니면 메신저에 연결된 동안(body.chat-on)에만 단추가 보입니다
  document.addEventListener('nlrc-login', function () { var o = window.NLRC_OFFICE; if (o && o.ready('chat')) document.body.classList.add('send-on'); });
  // 긴 글을 워드 파일로 만듭니다(각사별 비교). '■' 로 시작하는 줄은 굵게
  window.NLRC_SEND = { doc: function (title, text) {
    return window.NLRC_RULES.docx().then(function (P) { return P.make('<h1>' + esc(title) + '</h1>' + text.split(/\n{2,}/).map(function (p) { return '<p>' + p.split('\n').map(function (l) { return l.charAt(0) === '■' ? '<b>' + esc(l) + '</b>' : esc(l); }).join('<br>') + '</p>'; }).join(''), title); });
  } };
})();
