// 왼쪽 탭 「질문/답변」. level.js 뒤, laws.js 보다 먼저 불러야 합니다. 질문과 댓글은 회원 저장소(tools/member/Qna.gs)에만 있고 이 저장소에는 아무것도 남기지 않습니다.
// 누가 비공개 댓글을 볼 수 있는지와 실적 인정은 모두 구글 쪽에서 정합니다. 이 파일은 받은 것을 보여 주기만 합니다.
(function () {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var M = function () { return window.NLRC_MEMBER; }, LV = window.NLRC_LEVEL, w = null, L = null, CUR = null, ASK = false, EDIT = '', REPLY = '', F = 'all', Q = '', busy = false, SEEN = {};
  var $ = function (s) { return w.querySelector(s); };
  var at = function (s) { return s ? +s.slice(0, 4) + '. ' + +s.slice(5, 7) + '. ' + +s.slice(8, 10) + '. ' + s.slice(11, 16) : ''; };
  var who = function (x) { return '<span class="qn-who">' + (x.who ? LV.mark(x.lv) + '<b>' + esc(x.who) + '</b>' : '탈퇴한 회원') + '</span>'; };
  var txt = function (s) { return esc(s).replace(/https?:\/\/[^\s<>"'()]+[^\s<>"'().,;:!?]/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>'; }); };
  function call(o) { return M().qna(o); }
  function why(e) { return /알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 쓸 수 있습니다.' : e.message; }
  function can(k) { return window.NLRC_PERM.ok(k); }

  /* ---------- 새 댓글 표시(내가 질문했거나 댓글을 쓴 질문). 본 때는 이 브라우저에만 적습니다 ---------- */
  function key() { return 'nlrcQna:' + M().me().id; }
  function fresh(x) { return (x.mine || x.my) && x.last && x.last > (SEEN[x.id] || ''); }
  function saw(id, last) { if (!last || last <= (SEEN[id] || '')) return; SEEN[id] = last; try { localStorage.setItem(key(), JSON.stringify(SEEN)); } catch (e) { } }
  function dot() {
    var b = document.querySelector('#sideNav [data-mode=qna]'); if (!b) return; var n = L ? L.items.filter(fresh).length : 0;
    b.querySelectorAll('.qn-dot').forEach(function (e) { e.remove(); });
    if (n) { b.querySelector('.ic').insertAdjacentHTML('beforeend', '<span class="qn-dot" aria-hidden="true"></span>'); b.querySelector('.lb').insertAdjacentHTML('beforeend', ' <span class="qn-dot t" title="내가 쓴 질문이나 댓글에 새 댓글이 있습니다">새 댓글 ' + n + '</span>'); }
  }

  /* ---------- 화면 ---------- */
  function build() {
    w = document.createElement('div'); w.className = 'wrap'; w.id = 'qnaWrap'; w.setAttribute('data-private', '');
    w.innerHTML = '<div class="panel"><div class="lw-top"><input type="search" id="qnQ" placeholder="질문 찾기" aria-label="질문 찾기"><div class="lw-seg" role="group" aria-label="질문 고르기">' + [['all', '전체'], ['open', '답변 기다리는 질문'], ['mine', '내 질문'], ['my', '내가 답한 질문']].map(function (x) { return '<button type="button" data-f="' + x[0] + '"' + (x[0] === 'all' ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div><button type="button" class="primary" id="qnAsk">질문하기</button></div>' +
      '<div class="lw-hint qn-hint"><span id="qnRule"></span><span id="qnDay"></span></div></div><div id="qnBody"><div class="lw-card lw-empty">질문을 불러오는 중입니다.</div></div>';
    var b = document.querySelector('body > .wrap'); b.parentNode.insertBefore(w, b.nextSibling);
    w.addEventListener('click', click); w.addEventListener('submit', send);
    w.addEventListener('change', function (e) { if (e.target.name === 'priv') note(); });
    $('#qnQ').addEventListener('input', function () { Q = this.value; if (CUR) back(); else draw(); });
  }
  function say(t, ok) { var m = w.querySelector('.qn-say') || w.querySelector('.sh-msg'); if (m) { m.textContent = t; m.className = m.className.replace(/ ok/g, '') + (ok ? ' ok' : ''); } }
  // 그 댓글이나 질문에 주는 것. 시스템 관리자가 정한 값이고, 레벨이 없는 회원에게는 경험치를 적지 않습니다
  var OLD = { '답변': 1, '조언': 0.5 };                            // 구글 코드가 옛 버전이면
  function gives(d, k, f) { var v = M().me().lv, n = (d.give || OLD)[k], x = v && (d.per || v.per || {})[k]; f = f === undefined ? 1 : f; return [n ? '실적 ' + n * f + '건' : '', x ? '경험치 ' + Math.round(x * f) : ''].filter(Boolean).join(', '); }
  function day(d) {
    var a = [['답변', '공개 댓글'], ['조언', '비공개 댓글'], ['질문', '질문']].filter(function (x) { return gives(d, x[0]); }).map(function (x) { return x[1] + ' ' + gives(d, x[0]); }), com = gives(d, '답변') || gives(d, '조언');
    $('#qnRule').innerHTML = a.length ? '<b>' + a.join(' / ') + '</b>. 하루 최대 ' + d.max + '건까지 인정됩니다.' : '다른 회원의 질문에 아는 내용을 답해 주세요.'; $('#qnDay').textContent = com ? '오늘 댓글로 인정된 양 ' + d.today + '/' + d.max + '건' : '';
  }
  var PRIVACY = '회사명, 이름, 주민등록번호처럼 회사나 사람을 알아볼 수 있는 내용은 적지 마세요.';
  function draw() {
    if (CUR) return view(); var k = Q.replace(/\s/g, '').toLowerCase();
    var R = L.items.filter(function (x) { return (F === 'all' || (F === 'open' ? !x.done : x[F])) && (!k || (x.title + x.text + x.who).replace(/\s/g, '').toLowerCase().indexOf(k) >= 0); });
    day(L); $('#qnAsk').hidden = !can('qna.ask') || ASK; w.querySelectorAll('[data-f]').forEach(function (b) { b.classList.toggle('on', b.dataset.f === F); b.setAttribute('aria-pressed', b.dataset.f === F); });
    var f = $('#qnNew'), h = '<div class="sh-meta sh-count">' + (R.length ? '질문 ' + R.length + '건' : '') + '</div>' + (R.map(function (x) {
      return '<button type="button" class="lw-card qn-it" data-q="' + esc(x.id) + '"><span class="l"><strong>' + esc(x.title) + (fresh(x) ? ' <em class="qn-t n">새 댓글</em>' : '') + '</strong><span class="s">' + esc(x.text) + '</span><span class="sh-meta">' + who(x) + ' ' + at(x.at) + '</span></span><span class="c' + (x.done ? '' : ' w') + '">' + (x.done || x.pub ? '<b>' + (x.pub + x.priv) + '</b>댓글' + (x.priv ? '<small>비공개 ' + x.priv + '</small>' : '') : '답변<br>대기') + '</span></button>';
    }).join('') || '<div class="lw-card lw-empty">' + (L.items.length ? '맞는 질문이 없습니다.' : '아직 질문이 없습니다. 첫 질문을 올려 보세요.') + '</div>');
    if (ASK && f) { $('#qnList').innerHTML = h; return; }
    $('#qnBody').innerHTML = (ASK ? '<form class="lw-card sh-form" id="qnNew" autocomplete="off"><h2>질문하기</h2><p>' + PRIVACY + ' 질문은 이 탭을 쓰는 모든 회원에게 보입니다.</p>' + fields('', '') + '<div class="sh-acts"><button type="submit" class="primary">올리기</button><button type="button" data-a="noask">닫기</button><span class="sh-msg" role="status"></span></div></form>' : '') + '<div id="qnList">' + h + '</div>';
    if (ASK) $('#qnNew [name=title]').focus();
  }
  function fields(t, s) { return '<label>제목<input name="title" maxlength="100" required value="' + esc(t) + '"></label><label>내용<textarea name="text" rows="6" maxlength="4000" required>' + esc(s) + '</textarea></label>'; }
  function acts(x, kind) { return (x.mine ? '<button type="button" data-a="edit" data-id="' + esc(x.id) + '">고치기</button>' : '') + (x.del ? '<button type="button" data-a="del" data-k="' + kind + '" data-id="' + esc(x.id) + '">지우기</button>' : ''); }
  function editor(x) { return '<form class="sh-form qn-ed" data-id="' + esc(x.id) + '" data-k="com"><label>댓글 고치기<textarea name="text" rows="4" maxlength="4000" required>' + esc(x.text) + '</textarea></label><div class="sh-acts"><button type="submit" class="primary">저장</button><button type="button" data-a="no">취소</button><span class="sh-msg" role="status"></span></div></form>'; }
  function com(x) {
    return '<div class="qn-c' + (x.priv ? ' p' : '') + (x.to ? ' r' : '') + '"><div class="h">' + who(x) + (x.asker ? '<em class="qn-t">질문한 사람</em>' : '') + (x.priv ? '<em class="qn-t k">비공개</em>' : '') + '<span class="sh-meta">' + at(x.at) + (x.ed ? ' (고침)' : '') + '</span><span class="a">' + (can('qna.com') ? '<button type="button" data-a="reply" data-id="' + esc(x.to || x.id) + '">답글</button>' : '') + acts(x, 'com') + '</span></div>' + (EDIT === x.id ? editor(x) : '<div class="t">' + txt(x.text) + '</div>') + '</div>';
  }
  function view() {
    var q = CUR.q, C = CUR.items, top = C.filter(function (x) { return !x.to; }); day(CUR); $('#qnAsk').hidden = true;
    var reply = function (p) { return '<form class="sh-form qn-re" data-to="' + esc(p.id) + '"><label>' + (p.priv ? '비공개 답글' : '답글') + '<textarea name="text" rows="3" maxlength="4000" required></textarea></label>' + (p.priv ? '<p>이 대화에 있는 두 사람과 시스템 관리자만 볼 수 있습니다.</p>' : '') + '<div class="sh-acts"><button type="submit" class="primary">답글 달기</button><button type="button" data-a="no">취소</button><span class="sh-msg" role="status"></span></div></form>'; };
    $('#qnBody').innerHTML = '<div class="qn-nav"><button type="button" data-a="back">← 질문 목록</button><span class="qn-say" role="status"></span></div><article class="lw-card qn-q">' +
      (EDIT === q.id ? '<form class="sh-form qn-ed" data-id="' + esc(q.id) + '" data-k="q">' + fields(q.title, q.text) + '<div class="sh-acts"><button type="submit" class="primary">저장</button><button type="button" data-a="no">취소</button><span class="sh-msg" role="status"></span></div></form>' :
        '<h2>' + esc(q.title) + '</h2><div class="h">' + who(q) + '<span class="sh-meta">' + at(q.at) + (q.ed ? ' (고침)' : '') + '</span><span class="a">' + acts(q, 'q') + '</span></div><div class="t">' + txt(q.text) + '</div>') + '</article>' +
      '<h3 class="qn-h">댓글 ' + C.length + (CUR.hid ? ' <small>나에게 보이지 않는 비공개 댓글 ' + CUR.hid + '</small>' : '') + '</h3>' + (top.map(function (x) {
        return '<div class="lw-card qn-g">' + com(x) + C.filter(function (y) { return y.to === x.id; }).map(com).join('') + (REPLY === x.id ? reply(x) : '') + '</div>';
      }).join('') || '<div class="lw-card lw-empty">아직 댓글이 없습니다.' + (q.mine ? '' : ' 아는 내용이 있으면 답해 주세요.') + '</div>') +
      (can('qna.com') ? '<form class="lw-card sh-form" id="qnCom" autocomplete="off"><h2>' + (q.mine ? '댓글 달기' : '답변하기') + '</h2><p>' + PRIVACY + ' 근거가 되는 법령·판례·행정해석의 링크를 함께 적으면 확인하기 쉽습니다.</p>' + (q.mine ? '' : '<div class="qn-pv"><label><input type="radio" name="priv" value="" checked><span><b>공개 댓글</b> ' + gives(CUR, '답변') + '<small>이 탭을 쓰는 모든 회원이 봅니다.</small></span></label><label><input type="radio" name="priv" value="1"><span><b>비공개 댓글</b> ' + gives(CUR, '조언') + '<small>질문한 사람과 나, 시스템 관리자만 봅니다.</small></span></label></div>') +
        '<label>내용<textarea name="text" rows="5" maxlength="4000" required></textarea></label><div class="sh-acts"><button type="submit" class="primary">댓글 달기</button><span class="sh-meta" id="qnNote"></span><span class="sh-msg" role="status"></span></div></form>' : '');
    note(); saw(q.id, C.filter(function (x) { return !x.mine; }).map(function (x) { return x.at; }).sort().pop()); dot();
    var t = w.querySelector('.qn-ed textarea,.qn-re textarea'); if (t) t.focus();
  }
  function note() {
    var n = $('#qnNote'); if (!n || !CUR) return; if (CUR.q.mine) { n.textContent = '내 질문에 쓴 댓글은 실적에 들어가지 않습니다.'; return; }
    var k = $('#qnCom [name=priv]:checked').value ? '조언' : '답변', w = (CUR.give || OLD)[k] || (k === '조언' ? .5 : 1), g = Math.min(w, CUR.max - CUR.today); n.textContent = !gives(CUR, k) ? '' : g > 0 ? '바로 인정됩니다: ' + gives(CUR, k, g / w) : '오늘 인정되는 ' + CUR.max + '건을 모두 채웠습니다. 댓글은 계속 달 수 있습니다.';
  }
  function url(id) { if (/^#qna/.test(location.hash)) history.replaceState(null, '', '#qna' + (id ? '=' + id : '')); }
  function open(id) {
    busy = true; return call({ act: 'get', id: id }).then(function (d) { busy = false; CUR = d; ASK = false; EDIT = REPLY = ''; url(id); view(); window.scrollTo(0, 0); }, function (e) { busy = false; if (e.code === 'gone') { url(''); return load().then(function () { toast(e.message); }); } toast(why(e)); });
  }
  function back() { CUR = null; EDIT = REPLY = ''; url(''); if (L) draw(); load(); }
  function toast(t) { if (window.NLRC_POINT) window.NLRC_POINT.toast(t); }
  function load() { return call({ act: 'list' }).then(function (d) { L = d; dot(); if (w && !CUR) draw(); }, function (e) { if (w && !L) $('#qnBody').innerHTML = '<div class="lw-card lw-empty">' + esc(why(e)) + '</div>'; }); }
  function took(d, at) { M().grow(d, at); if (window.NLRC_POINT && window.NLRC_POINT.on()) window.NLRC_POINT.me().catch(function () { }); }

  function click(e) {
    var b = e.target.closest('button'); if (!b || busy) return; var a = b.dataset.a, id = b.dataset.id;
    if (b.id === 'qnAsk') { CUR = null; ASK = true; return draw(); }
    if (b.dataset.f) { F = b.dataset.f; if (CUR) return back(); return L && draw(); }
    if (b.dataset.q) return open(b.dataset.q);
    if (a === 'noask') { ASK = false; return draw(); }
    if (a === 'back') return back();
    if (a === 'no') { EDIT = REPLY = ''; return view(); }
    if (a === 'edit') { EDIT = id; REPLY = ''; return view(); }
    if (a === 'reply') { REPLY = id; EDIT = ''; return view(); }
    if (a === 'del') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = b.dataset.k === 'q' ? '댓글까지 모두 지우기' : '정말 지우기'; return; }
      busy = b.disabled = true; call({ act: 'del', kind: b.dataset.k, id: id }).then(function (d) {
        busy = false; if (b.dataset.k === 'q') { L = d; CUR = null; url(''); draw(); dot(); took(d); return toast('질문을 지웠습니다.'); }
        CUR = d; view(); took(d); toast('댓글을 지웠습니다.');
      }, function (x) { busy = b.disabled = false; say(why(x)); });
    }
  }
  function send(e) {
    e.preventDefault(); var f = e.target, m = f.querySelector('.sh-msg'), b = f.querySelector('[type=submit]'), o; if (busy) return;
    var s = function (t, ok) { m.textContent = t; m.className = 'sh-msg' + (ok ? ' ok' : ''); };
    if (f.id === 'qnNew') o = { act: 'add', title: f.title.value, text: f.text.value };
    else if (f.dataset.k) o = { act: 'edit', kind: f.dataset.k, id: f.dataset.id, title: f.title && f.title.value, text: f.text.value };
    else o = { act: 'com', q: CUR.q.id, text: f.text.value, to: f.dataset.to || '', priv: !!(f.priv && f.priv.value) };
    busy = b.disabled = true; s('올리는 중입니다.', true); var spot = b.getBoundingClientRect();      // 화면을 다시 그리면 단추가 사라지므로 자리를 적어 둡니다
    call(o).then(function (d) {
      busy = false; ASK = false; EDIT = REPLY = ''; CUR = d; url(d.q.id); view(); if (o.act === 'add') { window.scrollTo(0, 0); took(d, spot); }
      if (o.act === 'com') { took(d, spot); toast(d.got ? '댓글을 달았습니다. 업로드 실적 ' + d.got + '건이 인정되었습니다.' : d.q.mine || d.today < d.max || !gives(d, o.priv ? '조언' : '답변') ? '댓글을 달았습니다.' : '댓글을 달았습니다. 오늘 인정되는 한도를 채웠습니다.'); }
      else toast(o.act === 'add' ? '질문을 올렸습니다.' : '고쳤습니다.');
    }, function (x) { busy = b.disabled = false; s(why(x)); });
  }

  var shown = false;
  function enter() { var id = (/^#qna=([0-9a-f]{16})$/.exec(location.hash) || [])[1]; if (id && (!CUR || CUR.q.id !== id)) { open(id); return load(); } load(); }
  function show(y) { if (y && !w) build(); if (!w) return; w.style.display = y ? 'block' : 'none'; if (y && !shown && M() && M().me()) enter(); shown = y; }
  document.addEventListener('nlrc-login', function () { if (!M().me().qna || !can('qna')) return; try { SEEN = JSON.parse(localStorage.getItem(key())) || {}; } catch (e) { SEEN = {}; } if (shown) enter(); else setTimeout(load, 2500); });
  window.NLRC_QNA = { show: show };
})();
