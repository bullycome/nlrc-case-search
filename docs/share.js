// 다섯 번째 왼쪽 탭 「업무자료 공유」. laws.js 보다 먼저 불러야 합니다.
// 올린 자료는 노무사님 구글 드라이브(비공개 폴더)에 쌓이고, 관리자가 공개로 바꾼 것만 목록에 나옵니다.
// 저장소 코드와 설정 방법: tools/share/ (Code.gs, README.md)
(function () {
  'use strict';
  // ▼ Apps Script 웹 앱 주소(https://script.google.com/macros/s/.../exec). 비어 있으면 탭이 나오지 않습니다.
  var API = 'https://script.google.com/macros/s/AKfycbzBEX9GjIu9s0wn9kIXLsOX1gTnEParGMvRrL0Z48OkESYR-cUJJ2-uQw-vgy-hxCvp/exec';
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
    var b = JSON.stringify(o), p = fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: b })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .catch(function () { throw new Error('자료 저장소에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); })
      .then(function (d) { if (!d.ok) throw new Error(d.error || '처리하지 못했습니다.'); return d; });
    return window.NLRC_BAR ? window.NLRC_BAR.watch(o, b.length, p) : p;      // 진행바(progress.js)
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
    '<div class="sh-guide">관리자가 허용한 자료만 내려받을 수 있습니다. <a href="#guide">「지침/매뉴얼」 탭</a>에서 내용으로 검색해 내려받을 수도 있습니다. 매뉴얼·지침·안내서 등은 그 탭의 「수록 자료」에 분야별 가나다순으로 들어가고, 분류가 「행정해석·지침」인 질의회신은 <a href="#interp">「행정해석, 판례 검색」 탭</a>의 행정해석에 나옵니다.</div></div>' +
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
    return call({ t: 'list' }).then(function (d) { ITEMS = d.items; draw(); }).catch(function (e) {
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
      return '<div class="lw-card sh-item"><div><h3>' + esc(x.title) + NLRC_NEW.badge(x.date) + '</h3><div class="sh-meta">' + meta(x) + '</div>' + (x.desc ? '<p>' + esc(x.desc) + '</p>' : '') + '</div>' +
        (x.dl === false ? '<span class="sh-meta">내려받기 제한</span>' + sendBtn(x) : '<button type="button" data-act="get" data-id="' + esc(x.id) + '" aria-label="' + esc(x.title) + ' 내려받기">내려받기</button>' + sendBtn(x)) + '</div>';
    }).join('') : '<div class="lw-card lw-empty">' + (ITEMS.length ? '조건에 맞는 자료가 없습니다.' : '아직 공유된 자료가 없습니다. 「자료 올리기」로 첫 자료를 올려 주세요.') + '</div>';
  }
  // 「공유」(send.js)로 보낼 내용과, 받은 사람이 그 자료를 찾는 길(chat.js 의 go)
  function sendBtn(x) { return ' <button type="button" data-send="share" data-id="' + esc(x.id) + '">공유</button>'; }
  (window.NLRC_SHARES = window.NLRC_SHARES || {}).share = function (b) {
    var x = ITEMS.filter(function (y) { return y.id === b.dataset.id; })[0];
    return x && { title: x.title, cite: ['업무자료 공유', x.cat, x.by, ymd(x.date)].filter(Boolean).join(', '), text: (x.desc ? x.desc + '\n\n' : '') + (x.dl === false ? '내려받기가 제한된 자료입니다.' : '「자료 보기」를 누르면 파일(' + x.ext.toUpperCase() + ' ' + size(x.size) + ')을 내려받는 화면이 열립니다.'), app: 'share|' + x.id };
  };
  function find(id) {
    (ITEMS ? Promise.resolve() : load()).then(function () {
      var x = (ITEMS || []).filter(function (y) { return y.id === id; })[0]; if (!ITEMS) return;
      $('shCat').value = ''; $('shQ').value = x ? x.title : ''; draw();
      if (!x) $('shList').insertAdjacentHTML('afterbegin', '<div class="lw-card lw-empty">공유받은 자료를 찾지 못했습니다. 공개가 중지되었거나 삭제된 자료입니다.</div>');
    });
  }
  function save(b, req) {
    var t = b.textContent; b.disabled = true; b.textContent = '받는 중';
    call(req).then(function (d) {
      var u = bytes(d.data), a = document.createElement('a'), url = URL.createObjectURL(new Blob([u], { type: 'application/octet-stream' }));
      a.href = url; a.download = d.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      b.textContent = t;
    }).catch(function (e) { b.textContent = '다시 받기'; b.title = e.message; note(b, e.message); }).then(function () { b.disabled = false; });
  }
  function note(b, t) {
    var c = b.closest('.lw-card,.gd-card'), n = c.querySelector('.sh-err');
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
    if (!f) return msg('shMsg', '파일을 선택해 주세요.');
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
      var P = window.NLRC_POINT, by = P && P.on();               // 회원이면 회원 저장소를 거쳐 올려, 누가 올렸는지 구글 쪽에서 확인하고 업로드 실적을 적습니다
      return (by ? function (o) { o.act = 'share'; return P.call(o); } : call)({ t: 'upload', title: $('shTitle').value, desc: $('shDesc').value, by: $('shBy').value, cat: $('shNewCat').value, agree: $('shAgree').checked, file: f.name, data: data });
    }).then(function (d) {
      $('shForm').reset();
      msg('shMsg', '접수했습니다. 관리자가 확인한 뒤 공개됩니다.' + (d.pt ? ' ' + window.NLRC_POINT.said(d.pt, '자료').replace('관리자가 확인하면', '공개되면') : ''), true); if (d.pt === 'wait') window.NLRC_MEMBER.gain('자료', $('shSend'));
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
      call({ t: 'admin', pw: pw, act: 'list' }).then(function (d) { PW = pw; ADMIN = d.items; tried = {}; FILTER = '대기'; drawAdmin(); })
        .catch(function (e) { b.disabled = false; msg('shPwMsg', e.message); });
    });
  });
  // 공개한 자료의 본문을 이 브라우저에서 뽑아 저장소에 넣습니다. 「자료 검색」 탭이 그 본문을 찾습니다.
  // 도중에 창을 닫으면 다음에 관리자 확인을 열 때 이어서 합니다.
  var indexing = false, tried = {}, REV = 0;
  function ixText(x) {
    if (x.st !== '공개' || x.ix === undefined) return '';
    var to = isRuling(x) ? '행정해석' : '지침/매뉴얼';
    return x.ix === '' ? (tried[x.id] || to + ' 연결 중입니다') : x.ix ? to + '에서 본문까지 검색됨' : '본문 글을 읽을 수 없는 파일이라 제목·설명만 검색됨';
  }
  function showIx(x) { w.querySelectorAll('[data-ix="' + x.id + '"]').forEach(function (e) { e.textContent = ixText(x); }); }
  var lib = null;
  function textLib() {
    return lib || (lib = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'share-text.js?v=20270103o';
      s.onload = function () { ok(window.NLRC_TEXT); };
      s.onerror = function () { lib = null; s.remove(); no(new Error('본문 추출 도구를 불러오지 못했습니다.')); };
      document.head.appendChild(s);
    }));
  }
  function bytes(b64) { var s = atob(b64), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function indexNext() {
    if (indexing || !PW || !ADMIN) return;
    var x = ADMIN.filter(function (x) { return x.st === '공개' && x.ix === '' && !tried[x.id]; })[0], pw = PW;
    if (!x) return;
    indexing = true;
    Promise.all([textLib(), call({ t: 'admin', pw: pw, act: 'get', id: x.id })]).then(function (r) {
      return r[0].extract(bytes(r[1].data), x.ext).catch(function (e) { if (e.retry) throw e; return []; });   // 암호가 걸렸거나 깨진 파일
    }).then(function (pages) {
      return call({ t: 'admin', pw: pw, act: 'index', id: x.id, pages: pages });
    }).then(function (d) {
      var n = d.items.filter(function (y) { return y.id === x.id; })[0];
      if (n) x.ix = n.ix;
      REV++;
    }).catch(function (e) { tried[x.id] = '지침/매뉴얼 연결 실패(' + e.message + ') 관리자 확인을 다시 열면 재시도합니다'; }).then(function () {
      indexing = false; showIx(x); indexNext();
    });
  }

  function drawAdmin() {
    var n = { '대기': 0, '공개': 0, '반려': 0 };
    ADMIN.forEach(function (x) { n[x.st]++; });
    var a = ADMIN.filter(function (x) { return x.st === FILTER; });
    $('shAdmin').innerHTML = '<div class="lw-card sh-admin"><div class="sh-ah"><b>관리자 확인</b>' + Object.keys(n).map(function (k) {
      return '<button type="button" class="tab sm' + (k === FILTER ? ' on' : '') + '" data-st="' + k + '" aria-pressed="' + (k === FILTER) + '">' + (k === '대기' ? '확인 대기' : k) + '<span class="n">' + n[k] + '</span></button>';
    }).join('') + '</div><div class="lw-hint">모르는 사람이 올린 파일입니다. PC에서 바로 열지 말고 「드라이브에서 보기」로 먼저 확인하세요. 개인정보와 저작권을 확인한 뒤 공개해 주세요. 공개하면 본문도 「지침/매뉴얼」 탭에서 검색됩니다. 분류를 「행정해석·지침」으로 두면 「행정해석」 탭에 나옵니다.' +
      (ADMIN.some(function (x) { return x.dl === undefined; }) ? '<br><b>본문 검색과 자료별 내려받기 설정은 구글의 Code.gs를 새 버전으로 바꾼 뒤부터 됩니다.</b>' : '') + '</div></div>' +
      (a.length ? a.map(function (x) {
        return '<div class="lw-card sh-adm" data-id="' + esc(x.id) + '"><div class="sh-row"><label>제목<input data-f="title" maxlength="80" value="' + esc(x.title) + '"></label><label>분류<select data-f="cat">' + opts(x.cat) + '</select></label><label>올린 사람<input data-f="by" maxlength="30" value="' + esc(x.by) + '"></label></div>' +
          '<label>설명<textarea data-f="desc" maxlength="500" rows="2">' + esc(x.desc) + '</textarea></label>' +
          (x.dl === undefined ? '' : '<label class="sh-dl"><input type="checkbox" data-f="dl"' + (x.dl ? ' checked' : '') + '> 이용자 내려받기 허용</label>') +
          '<div class="sh-meta">' + esc(x.orig) + ' · ' + size(x.size) + ' · ' + ymd(x.at) + ' ' + esc(x.at.slice(11, 16)) + ' 접수<span class="sh-ix" data-ix="' + esc(x.id) + '">' + esc(ixText(x)) + '</span></div>' +
          '<div class="sh-acts"><a href="' + esc(x.url) + '" target="_blank" rel="noopener">드라이브에서 보기</a><button type="button" data-act="aget">내려받기</button><span class="sp"></span>' +
          '<button type="button" class="primary" data-act="approve">' + (x.st === '공개' ? '수정 저장' : '확인하고 공개') + '</button>' +
          (x.st === '반려' ? '' : '<button type="button" data-act="reject">' + (x.st === '공개' ? '공개 중지' : '반려') + '</button>') +
          '<button type="button" class="sh-del" data-act="delete">삭제</button></div></div>';
      }).join('') : '<div class="lw-card lw-empty">' + (FILTER === '대기' ? '확인할 자료가 없습니다.' : '자료가 없습니다.') + '</div>');
    indexNext();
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
    c.querySelectorAll('[data-f]').forEach(function (i) { req[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; });
    c.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
    call(req).then(function (d) { REV++; load(); if (!PW) return; ADMIN = d.items; delete tried[req.id]; drawAdmin(); }).catch(function (e) {
      c.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); note(b, e.message);
    });
  });
  $('shQ').addEventListener('input', draw);
  $('shCat').addEventListener('change', draw);

  // ---------- 「자료 검색」 탭에 넘길 자료(guides-search.js 의 자료 꼴) ----------
  // 분류가 「행정해석·지침」인 자료는 「자료 검색」이 아니라 「행정해석, 판례 검색」의 행정해석에 회시 꼴로 나옵니다(rulings)
  var RULING = '행정해석·지침';
  // 다만 그 분류로 올렸어도 제목이 매뉴얼·지침·안내서 같은 책자면 「자료 검색」의 「수록 자료」에 넣습니다
  var BOOK = /매뉴얼|편람|안내서|가이드|지침|길라잡이|사례집|회시집|해설|설명자료|핸드북|업무처리\s*요령/;
  function isRuling(x) { var t = x.title.normalize('NFC'); return x.cat === RULING && (!BOOK.test(t) || /질의\s*회[신시](?!\s*집)/.test(t)); }
  var MAXLEN = 1900;
  // 전화번호·민원번호와 접수 정보에 적힌 이름은 검색 결과에 옮기지 않습니다(원본 파일에는 그대로 있음)
  function mask(s, names) {
    s = s.replace(/[12][AB]A-\d{4}-\d{5,8}/g, '생략').replace(/☎|☏/g, '').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '이메일 생략').replace(/0\d{1,2}[-.)\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g, '연락처 생략');
    (names || []).forEach(function (n) { s = s.split(n).join('○○○'); });
    return s;
  }
  // 국민신문고 인터넷 질의회신: 「답변내용」 아래를 앞에 두고 질의를 뒤에 붙입니다. 신청번호·담당자 같은 접수 정보는 뺍니다.
  // → { ans: [줄], ask: [줄], head: 민원 제목, org: 처리기관의 낱말들, day: 답변일 }. 꼴이 다르면 null
  function parse(pages) {
    var L = (pages || []).join('\n').split('\n').map(function (l) { return l.trim(); }), at = -1;
    var find = function (re, from) { for (var i = from || 0; i < L.length; i++) if (re.test(L[i])) return i; return -1; };
    L.forEach(function (l, i) { if (/^(?:처리\s*결과\s*)?[(（]?\s*답변\s*내용\s*[)）]?$|^처리\s*결과\s*안내$/.test(l)) at = i; });
    if (at < 0 || !L.slice(at + 1).join('')) return null;
    var names = [];
    L.forEach(function (l, i) { var m = /^(?:담당자|피민원인명|신청인\s*성명)/.test(l) && /^([가-힣]{2,4})(?=\s*(?:[(（]|$))/.exec(L[i + 1] || ''); if (m) names.push(m[1]); });
    var cut = function (a, re) { var z = find(re, a); return L.slice(a, z < 0 ? L.length : z).join('  ').split(/\s{2,}/).map(function (l) { return mask(l.trim(), names); }).filter(Boolean); };
    var ans = cut(at + 1, /^(?:만족도|첨부\s*파일|답변일시?$|목록$)/);
    if (!ans.length) return null;
    var d = find(/^답변일시?$/), org = find(/^처리기관$/), t = find(/^(?:민원)?제목$/), c = find(/^(?:민원)?내용$/);
    var day = d >= 0 && (/^\d{4}-\d{2}-\d{2}/.exec(L[d + 1]) || [''])[0], w = org >= 0 ? L[org + 1].replace(/[()（）]/g, ' ').trim().split(/\s+/) : [];
    var ask = c >= 0 && c < at ? cut(c + 1, /^(?:첨부\s*파일|피민원인명|처리\s*기관|처리\s*결과)/) : [];
    return { ans: ans, ask: ask, head: t >= 0 ? mask(L[t + 1], names) : '', org: w, day: day || '' };
  }
  // q 는 질의가 시작하는 줄(그 앞이 답변), r 은 [답변 기관, 답변일]
  function reply(x, pages) {
    var p = parse(pages); if (!p) return null;
    var out = p.ans.concat('[질의내용]' + (p.head ? ' ' + p.head : ''), p.ask, x.desc ? '[올린 사람의 설명] ' + x.desc : [], '분류: ' + x.cat), w = p.org;
    return [{ p: 1, title: x.title, path: '', t: out.join('\n'), q: p.ans.length, r: [w.length > 1 ? w[0] + ' ' + w[w.length - 1] : w[0] || '', p.day] }];
  }
  function units(x, pages) {
    var R = reply(x, pages); if (R) return R;
    var head = { p: 1, title: x.title, path: '', t: [x.title, x.desc, '분류: ' + x.cat].filter(Boolean).join('\n') }, out = [head], cur = null;
    (pages || []).forEach(function (pg, i) {
      mask(pg).split('\n').forEach(function (l) {
        for (; l; l = l.slice(MAXLEN)) {                // 줄바꿈 없이 아주 긴 문단
          var s = l.slice(0, MAXLEN);
          if (!cur || cur.t.length + s.length > MAXLEN) { cur = { p: i + 1, title: '', path: x.title, t: '' }; out.push(cur); }
          cur.t += (cur.t ? '\n' : '') + s;
          if (i + 1 > cur.p) cur.pe = i + 1;
        }
      });
    });
    out.forEach(function (u) { if (!u.title) u.title = (u.t.split('\n').filter(function (l) { return /[가-힣]{4}/.test(l); })[0] || x.title).trim().slice(0, 90); });
    return out;
  }
  // 공개 자료의 목록과 본문. 두 검색 탭이 같이 쓰며, 관리자가 고치기 전까지 한 번만 받습니다 → { items, T: {자료 id: [쪽별 글]} }
  var TEXTS = null, TREV = -1;
  function texts() {
    if (TEXTS && TREV === REV) return TEXTS;
    TREV = REV;
    var p = TEXTS = call({ t: 'texts' }).catch(function (e) {
      if (/알 수 없는 요청/.test(e.message)) return call({ t: 'list' });       // 본문 검색을 넣기 전의 Code.gs
      throw e;
    }).then(function (d) {
      return (d.z ? new Response(new Blob([bytes(d.z)]).stream().pipeThrough(new DecompressionStream('gzip'))).json() : Promise.resolve({})).then(function (T) {
        d.items.forEach(function (x) { x.title = x.title.normalize('NFC'); x.desc = (x.desc || '').normalize('NFC'); });      // 맥에서 올린 파일은 이름의 자음·모음이 나뉘어 있어 찾기가 안 됩니다
        return { items: d.items, T: T };
      });
    });
    p.catch(function () { if (TEXTS === p) TEXTS = null; });
    return p;
  }
  // 「자료 검색」의 분야. 올릴 때 고른 분류(서식·양식 등)는 분야가 아니므로 제목, 없으면 설명에 있는 말로 정합니다. 이름은 tools/guides/docs.json 의 cats 와 같아야 하고, 앞에 적은 것이 먼저입니다.
  var TOPIC = [['4대보험', /4대\s*보험|고용[\s·ㆍ,]*산재|고용보험|실업급여|구직급여|건강보험|국민연금|피보험|보험료|이직확인/], ['산업안전·중대재해', /산업안전|안전보건|안전관리|보건관리|위험성\s*평가|중대\s*재해|산업재해조사표|작업중지|안전점검/], ['산재보상', /산재|산업재해|업무상\s*(?:재해|질병|사고)|요양급여|휴업급여|장해급여|유족급여/],
    ['모성보호·고용평등', /육아|출산|임신|모성|배우자|성희롱|가족\s*돌봄|난임|고용평등|일[\s·ㆍ,]*가정/], ['괴롭힘·취업규칙', /괴롭힘|취업규칙/], ['채용절차', /채용/], ['최저임금', /최저임금/], ['퇴직급여', /퇴직금|퇴직연금|퇴직급여|퇴직공제|중간정산/], ['근로복지·우리사주', /복지기금|우리사주|근로복지/], ['기간제·파견', /기간제|파견|단시간|비정규|차별시정|사내\s*하도급/],
    ['노사협의회', /노사협의회|근로자\s*참여|고충처리/], ['노동조합·교섭', /노동조합|노조|단체교섭|단체협약|쟁의|파업|근로시간\s*면제|부당노동행위/], ['해고·징계·인사', /해고|징계|권고사직|구조조정|고용조정|전보|전직|배치전환|대기발령|복직|수습|인사\s*(?:관리|규정|발령|평가|위원)/], ['휴가·휴일', /연차|휴가|휴일|휴무|휴직/],
    ['근로기준·근로시간', /근로기준|근로시간|근로계약|근로감독|임금|수당|휴게|유연근무|탄력적|선택적|포괄/]], ETC = '그 밖의 자료';
  function topic(x) {
    var hit = function (t) { return (TOPIC.filter(function (r) { return r[1].test(t || ''); })[0] || [])[0]; };
    return hit(x.title) || hit(x.desc) || ETC;
  }
  function docs() {
    return texts().then(function (d) {
      return d.items.filter(function (x) { return !isRuling(x); }).map(function (x) {
        // date 는 자료를 만든 날이라 비워 둡니다. 공유한 날(at)과 다르기 때문입니다.
        return { id: 'share:' + x.id, shared: x.id, title: x.title, date: '', at: x.date, cat: topic(x), sort: x.cat, kind: '이용자 공유 자료', by: x.by, ext: x.ext, dl: x.dl !== false, body: !!d.T[x.id], units: units(x, d.T[x.id]) };
      });
    });
  }

  // ---------- 「행정해석, 판례 검색」의 행정해석에 넘길 자료(interp/data.gz 의 항목 꼴) ----------
  // 제목에 붙은 「고용노동부_질의회신_」, 「[인터넷 질의회신]」, 「_202509」 같은 말은 뺍니다
  var LEAD = /^\s*(?:[\[(【][^\])】]*(?:질의|회신|회시)[^\])】]*[\])】]|(?:고용)?노동부|인터넷|질의\s*회[신시](?:\s*내용)?|행정해석|유권해석)[\s_\-:]*/, TAIL = /(?:[\s_\-]*(?:[(\[]?(?:19|20)\d{2}(?:[.\-]?\d{1,2}){0,2}\.?[)\]]?|_\d{6})|_[^_]*질의\s*회[신시][^_]*|\s*(?:관련\s*)?질의\s*회[신시])\s*$/;
  function clean(t) { for (var a = t, b; (b = a.replace(LEAD, '').replace(TAIL, '').trim()) !== a && b.length > 3;) a = b; return a; }
  // 분야는 제목으로 고르고, 제목에 없으면 근로기준으로 둡니다
  var FIELD = [['산업안전보건', /산업안전|안전보건|안전관리|보건관리|위험성평가|중대재해/], ['산재보험', /산재|산업재해|요양|휴업급여|장해급여/], ['고용보험·고용서비스', /고용보험|실업급여|구직급여|직업소개|직업안정|피보험/], ['모성보호·고용평등', /육아|출산|임신|모성|배우자|성희롱|가족돌봄/], ['퇴직급여', /퇴직금|퇴직연금|퇴직급여|중간정산/], ['기간제·파견·차별', /기간제|파견|단시간근로자|차별/], ['근로복지·우리사주', /복지기금|우리사주/], ['공무원·교원 노사관계', /공무원노조|교원노조/], ['노동조합·교섭', /노동조합|노조|단체교섭|단체협약|쟁의|파업|근로시간\s*면제|부당노동행위/]];
  function field(t) { for (var i = 0; i < FIELD.length; i++) if (FIELD[i][1].test(t)) return FIELD[i][0]; return '근로기준·임금·근로시간'; }
  // 회시번호와 날짜: 공문의 「시행 근로기준정책과-1234 (2024. 11. 20.)」. 본문에 인용된 다른 회시의 번호와 섞이지 않게 「시행」 뒤나 제목에 적힌 것만 봅니다
  function numbered(title, body) {
    var m = /시행\s*([가-힣]{2,15}-\d{1,6})\s*[(,]?\s*(\d{4})[.\-]\s*(\d{1,2})[.\-]\s*(\d{1,2})/.exec(body) || /([가-힣]{2,15}(?:과|팀|부|실)-\d{1,6})(?:\D{0,4}(\d{4})[.\-]\s*(\d{1,2})[.\-]\s*(\d{1,2}))?/.exec(title);
    var two = function (n) { return ('0' + n).slice(-2); };
    return m ? { no: m[1], date: m[2] ? m[2] + '-' + two(m[3]) + '-' + two(m[4]) : '' } : null;
  }
  // fix: 스캔본처럼 본문을 뽑지 못하는 파일을 원본을 보고 옮긴 글(interp/shared.json, 자료 id → { no, date, who, text })
  function rulings(fix) {
    return texts().then(function (d) {
      return d.items.filter(isRuling).map(function (x) {
        var pages = d.T[x.id], f = fix && fix[x.id], p = f ? null : parse(pages), body = f || p ? '' : mask((pages || []).join('\n')).trim(), n = f || numbered(x.title, body) || {}, org = p ? p.org : [], title = clean(x.title);
        // 고객상담센터의 답변인지 본부 부서의 답변인지 드러나게 적습니다
        var who = f ? f.who || '' : org.length ? (org.some(function (o) { return /고객상담센터/.test(o); }) && !/고객상담센터/.test(org[org.length - 1]) ? '고객상담센터 ' : '') + org[org.length - 1] + ' 답변' : '';
        var moel = /노동부/.test(org[0] || '') || !!f;
        return {
          id: 'share:' + x.id, s: moel && !n.no ? 'q' : /근로복지공단/.test(org[0] || '') ? 'k' : moel ? 'm' : 'share', title: title, no: n.no || '', who: who, date: n.date || (p ? p.day : ''), cat: field(title), src: '', at: x.date,
          text: f ? f.text : p ? '【질의】\n' + (p.head ? p.head + '\n' : '') + (p.ask.join('\n') || '(파일에 질의 내용이 없습니다)') + '\n\n【회시】\n' + p.ans.join('\n') : body,
          share: { id: x.id, by: x.by, desc: x.desc, ext: x.ext, dl: x.dl !== false, body: !!(f || p || body), typed: !!f }
        };
      });
    });
  }

  window.NLRC_SHARE = { call: call, find: find, isRuling: isRuling, textLib: textLib, docs: docs, rulings: rulings, rev: function () { return REV; }, download: function (b, id) { save(b, { t: 'get', id: id }); }, show: function (on) { w.style.display = on ? 'block' : 'none'; if (on && !ITEMS) load(); } };
})();
