// 다섯 번째 왼쪽 탭 「업무자료 공유」. laws.js 보다 먼저 불러야 합니다.
// 올린 자료는 노무사님 구글 드라이브(비공개 폴더)에 쌓이고, 관리자가 공개로 바꾼 것만 목록에 나옵니다.
// 저장소 코드와 설정 방법: tools/share/ (Code.gs, README.md)
(function () {
  'use strict';
  // ▼ Apps Script 웹 앱 주소(https://script.google.com/macros/s/.../exec). 비어 있으면 탭이 나오지 않습니다.
  var API = 'https://script.google.com/macros/s/AKfycbwbEg1TJWODDAsRLJOm5dVAqHuaMd2TBpS9pJwSkQ6lraW72-ZUt5AUt5oLtKVrGw/exec';
  if (!API) return;

  var CATS = ['서식·양식', '판례·판정례', '행정해석·지침', '실무자료', '기타'];
  var EXTS = ['pdf', 'hwp', 'hwpx', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'jpg', 'jpeg', 'png'];
  var MAX = 20 * 1024 * 1024;
  var ITEMS = null, ADMIN = null, PW = '', FILTER = '대기', busy = false;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }
  function ymd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '. ' + +m[3] + '.' : ''; }

  // text/plain 으로 보내야 브라우저가 사전 확인 요청(OPTIONS)을 보내지 않습니다. Apps Script 는 그 요청에 답하지 못합니다.
  function call(o) {
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(o) })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .catch(function () { throw new Error('자료 저장소에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); })
      .then(function (d) { if (!d.ok) throw new Error(d.error || '처리하지 못했습니다.'); return d; });
  }

  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'shareWrap';
  var foot = $('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);
  var opts = function (sel) { return CATS.map(function (c) { return '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join(''); };

  w.innerHTML =
    '<div class="panel"><div class="lw-top"><input type="search" id="shQ" placeholder="공유 자료 찾기: 제목, 설명, 올린 사람" aria-label="공유 자료 찾기">' +
    '<select id="shCat" aria-label="분류"><option value="">모든 분류</option>' + opts() + '</select>' +
    '<button type="button" class="primary" id="shUp" aria-expanded="false">자료 올리기</button><button type="button" id="shAdm">관리자 확인</button></div>' +
    '<div class="lw-hint">이용자가 올린 자료 중 관리자가 확인한 것만 나옵니다. 내용의 정확성과 최신 여부는 이용하기 전에 원문으로 확인해 주세요.</div></div>' +
    '<form class="lw-card sh-form" id="shForm" hidden><h2>자료 올리기</h2>' +
    '<p>누구나 올릴 수 있습니다. 올린 자료는 관리자가 확인한 뒤에만 다른 이용자에게 보입니다.</p>' +
    '<label>파일<input type="file" id="shFile" required accept="' + EXTS.map(function (e) { return '.' + e; }).join(',') + '"><small>PDF, 한글, 워드, 엑셀, 파워포인트, 텍스트, 그림 파일. 한 번에 한 개, 20MB까지</small></label>' +
    '<div class="sh-row"><label>제목<input id="shTitle" maxlength="80" required></label><label>분류<select id="shNewCat">' + opts('실무자료') + '</select></label></div>' +
    '<label>설명(선택)<textarea id="shDesc" maxlength="500" rows="3" placeholder="어떤 자료인지, 출처와 작성 시점"></textarea></label>' +
    '<label>올린 사람(선택)<input id="shBy" maxlength="30" placeholder="적으면 자료와 함께 공개됩니다"></label>' +
    '<label class="sh-agree"><input type="checkbox" id="shAgree" required><span>이름, 주민등록번호, 연락처, 주소, 사업장명 등 개인정보와 사건 당사자를 알아볼 수 있는 내용을 지웠고, 이 자료를 공유할 권한이 있습니다.</span></label>' +
    '<div class="sh-acts"><button type="submit" class="primary" id="shSend">올리기</button><button type="button" id="shCancel">닫기</button><span class="sh-msg" id="shMsg" role="status"></span></div></form>' +
    '<div id="shAdmin"></div><div id="shList"></div>';

  function msg(id, t, ok) { var m = $(id); if (m) { m.textContent = t; m.className = 'sh-msg' + (ok ? ' ok' : ''); } }

  // ---------- 공유 목록 ----------
  function load() {
    $('shList').innerHTML = '<div class="lw-card lw-empty">공유 자료를 불러오는 중입니다.</div>';
    call({ t: 'list' }).then(function (d) { ITEMS = d.items; draw(); }).catch(function (e) {
      $('shList').innerHTML = '<div class="lw-card lw-empty">' + esc(e.message) + ' <button type="button" data-act="reload">다시 불러오기</button></div>';
    });
  }
  function meta(x) { return [x.cat, x.ext.toUpperCase() + ' ' + size(x.size), x.by, ymd(x.date)].filter(Boolean).map(esc).join(' · '); }
  function draw() {
    if (!ITEMS) return;
    var q = $('shQ').value.trim().toLowerCase().split(/\s+/).filter(Boolean), c = $('shCat').value;
    var a = ITEMS.filter(function (x) {
      var t = (x.title + ' ' + x.desc + ' ' + x.by).toLowerCase();
      return (!c || x.cat === c) && q.every(function (k) { return t.indexOf(k) >= 0; });
    });
    $('shList').innerHTML = a.length ? '<div class="lw-hint sh-count">공유 자료 ' + a.length + '건</div>' + a.map(function (x) {
      return '<div class="lw-card sh-item"><div><h3>' + esc(x.title) + NLRC_NEW.badge(x.date) + '</h3><div class="sh-meta">' + meta(x) + '</div>' + (x.desc ? '<p>' + esc(x.desc) + '</p>' : '') +
        '</div><button type="button" data-act="get" data-id="' + esc(x.id) + '" aria-label="' + esc(x.title) + ' 내려받기">내려받기</button></div>';
    }).join('') : '<div class="lw-card lw-empty">' + (ITEMS.length ? '조건에 맞는 자료가 없습니다.' : '아직 공유된 자료가 없습니다. 「자료 올리기」로 첫 자료를 올려 주세요.') + '</div>';
  }
  function save(b, req) {
    var t = b.textContent; b.disabled = true; b.textContent = '받는 중';
    call(req).then(function (d) {
      var s = atob(d.data), u = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      var a = document.createElement('a'), url = URL.createObjectURL(new Blob([u], { type: 'application/octet-stream' }));
      a.href = url; a.download = d.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      b.textContent = t;
    }).catch(function (e) { b.textContent = '다시 받기'; b.title = e.message; note(b, e.message); }).then(function () { b.disabled = false; });
  }
  function note(b, t) {
    var c = b.closest('.lw-card'), n = c.querySelector('.sh-err');
    if (!n) { n = document.createElement('div'); n.className = 'sh-err'; n.setAttribute('role', 'alert'); c.appendChild(n); }
    n.textContent = t;
  }

  // ---------- 올리기 ----------
  function form(on) { $('shForm').hidden = !on; $('shUp').setAttribute('aria-expanded', on); if (on) $('shFile').focus(); }
  $('shUp').addEventListener('click', function () { form($('shForm').hidden); });
  $('shCancel').addEventListener('click', function () { form(false); $('shUp').focus(); });
  $('shFile').addEventListener('change', function () {
    var f = this.files[0]; msg('shMsg', '');
    if (f && !$('shTitle').value) $('shTitle').value = f.name.replace(/\.[^.]+$/, '').slice(0, 80);
  });
  $('shForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    var f = $('shFile').files[0], ext = f ? (/\.([a-z0-9]+)$/i.exec(f.name) || ['', ''])[1].toLowerCase() : '';
    if (!f) return msg('shMsg', '파일을 골라 주세요.');
    if (EXTS.indexOf(ext) < 0) return msg('shMsg', '올릴 수 없는 파일 형식입니다.');
    if (f.size > MAX) return msg('shMsg', '파일이 20MB를 넘습니다.');
    if (!f.size) return msg('shMsg', '빈 파일입니다.');
    busy = true; $('shSend').disabled = true;
    msg('shMsg', '올리는 중입니다. 큰 파일은 1분 넘게 걸릴 수 있으니 창을 닫지 마세요.', true);
    new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { no(new Error('파일을 읽지 못했습니다.')); };
      r.readAsDataURL(f);
    }).then(function (data) {
      return call({ t: 'upload', title: $('shTitle').value, desc: $('shDesc').value, by: $('shBy').value, cat: $('shNewCat').value, agree: $('shAgree').checked, file: f.name, data: data });
    }).then(function () {
      $('shForm').reset();
      msg('shMsg', '접수했습니다. 관리자가 확인한 뒤 공개됩니다.', true);
    }).catch(function (e) { msg('shMsg', e.message); }).then(function () { busy = false; $('shSend').disabled = false; });
  });

  // ---------- 관리자 확인 ----------
  $('shAdm').addEventListener('click', function () {
    if ($('shAdmin').innerHTML) { $('shAdmin').innerHTML = ''; ADMIN = null; PW = ''; return; }
    $('shAdmin').innerHTML = '<form class="lw-card sh-login" id="shLogin"><b>관리자 확인</b><input type="password" id="shPw" placeholder="관리자 비밀번호" autocomplete="off" aria-label="관리자 비밀번호"><button type="submit" class="primary">열기</button><span class="sh-msg" id="shPwMsg" role="status"></span></form>';
    $('shPw').focus();
    $('shLogin').addEventListener('submit', function (e) {
      e.preventDefault();
      var pw = $('shPw').value, b = this.querySelector('button'); if (!pw) return;
      b.disabled = true; msg('shPwMsg', '확인 중입니다.', true);
      call({ t: 'admin', pw: pw, act: 'list' }).then(function (d) { PW = pw; ADMIN = d.items; FILTER = '대기'; drawAdmin(); })
        .catch(function (e) { b.disabled = false; msg('shPwMsg', e.message); });
    });
  });
  function drawAdmin() {
    var n = { '대기': 0, '공개': 0, '반려': 0 };
    ADMIN.forEach(function (x) { n[x.st]++; });
    var a = ADMIN.filter(function (x) { return x.st === FILTER; });
    $('shAdmin').innerHTML = '<div class="lw-card sh-admin"><div class="sh-ah"><b>관리자 확인</b>' + Object.keys(n).map(function (k) {
      return '<button type="button" class="tab sm' + (k === FILTER ? ' on' : '') + '" data-st="' + k + '" aria-pressed="' + (k === FILTER) + '">' + (k === '대기' ? '확인 대기' : k) + '<span class="n">' + n[k] + '</span></button>';
    }).join('') + '</div><div class="lw-hint">모르는 사람이 올린 파일입니다. PC에서 바로 열지 말고 「드라이브에서 보기」로 먼저 확인하세요. 개인정보와 저작권을 확인한 뒤 공개해 주세요.</div></div>' +
      (a.length ? a.map(function (x) {
        return '<div class="lw-card sh-adm" data-id="' + esc(x.id) + '"><div class="sh-row"><label>제목<input data-f="title" maxlength="80" value="' + esc(x.title) + '"></label><label>분류<select data-f="cat">' + opts(x.cat) + '</select></label><label>올린 사람<input data-f="by" maxlength="30" value="' + esc(x.by) + '"></label></div>' +
          '<label>설명<textarea data-f="desc" maxlength="500" rows="2">' + esc(x.desc) + '</textarea></label>' +
          '<div class="sh-meta">' + esc(x.orig) + ' · ' + size(x.size) + ' · ' + ymd(x.at) + ' ' + esc(x.at.slice(11, 16)) + ' 접수</div>' +
          '<div class="sh-acts"><a href="' + esc(x.url) + '" target="_blank" rel="noopener">드라이브에서 보기</a><button type="button" data-act="aget">내려받기</button><span class="sp"></span>' +
          '<button type="button" class="primary" data-act="approve">' + (x.st === '공개' ? '수정 저장' : '확인하고 공개') + '</button>' +
          (x.st === '반려' ? '' : '<button type="button" data-act="reject">' + (x.st === '공개' ? '공개 중지' : '반려') + '</button>') +
          '<button type="button" class="sh-del" data-act="delete">삭제</button></div></div>';
      }).join('') : '<div class="lw-card lw-empty">' + (FILTER === '대기' ? '확인할 자료가 없습니다.' : '자료가 없습니다.') + '</div>');
  }

  w.addEventListener('click', function (e) {
    var s = e.target.closest('[data-st]');
    if (s) { FILTER = s.dataset.st; return drawAdmin(); }
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act, c = b.closest('.sh-adm');
    if (act === 'reload') return load();
    if (act === 'get') return save(b, { t: 'get', id: b.dataset.id });
    if (act === 'aget') return save(b, { t: 'admin', pw: PW, act: 'get', id: c.dataset.id });
    if (act === 'delete' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 삭제'; return; }
    var req = { t: 'admin', pw: PW, act: act, id: c.dataset.id };
    c.querySelectorAll('[data-f]').forEach(function (i) { req[i.dataset.f] = i.value; });
    c.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
    call(req).then(function (d) { if (!PW) return; ADMIN = d.items; drawAdmin(); load(); }).catch(function (e) {
      c.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); note(b, e.message);
    });
  });
  $('shQ').addEventListener('input', draw);
  $('shCat').addEventListener('change', draw);

  window.NLRC_SHARE = { show: function (on) { w.style.display = on ? 'block' : 'none'; if (on && !ITEMS) load(); } };
})();
