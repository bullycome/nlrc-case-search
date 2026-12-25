// 왼쪽 탭 「취업규칙 검토 시스템」(개발 중, 관리자만). rules-check.js 뒤, laws.js 보다 먼저 불러야 합니다.
// 올린 취업규칙은 노무사님 구글 드라이브의 비공개 폴더에 저장하고(tools/share/Code.gs 의 rules 요청), 검토는 이 브라우저 안에서만 합니다.
(function () {
  'use strict';
  var CHK = window.NLRC_RULES_CHECK, SHR = window.NLRC_SHARE;
  if (!CHK) return;
  var EXTS = ['hwp', 'hwpx', 'docx', 'pdf', 'txt', 'doc'], MAX = 20 * 1024 * 1024;
  var PW = '', FILES = [], busy = false, SEQ = 0;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function ymd(s) { var m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(s || ''); return m ? m[1] + '.' + (m[2] ? ' ' + +m[2] + '.' : '') + (m[3] ? ' ' + +m[3] + '.' : '') : ''; }
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }

  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'rulesWrap';
  var foot = $('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);

  // ---------- 관리자 비밀번호 ----------
  function gate() {
    w.innerHTML = '<form class="lw-card ru-gate" id="ruGate"><span class="ru-dev">개발 중</span><h2>취업규칙 검토 시스템</h2><p>개발 중인 기능이라 관리자만 들어갈 수 있습니다.</p>' +
      '<div class="ru-row"><input type="password" id="ruPw" placeholder="관리자 비밀번호" autocomplete="off" aria-label="관리자 비밀번호"><button type="submit" class="primary">들어가기</button></div><div class="ru-msg" id="ruPwMsg" role="status"></div></form>';
    $('ruGate').addEventListener('submit', function (e) {
      e.preventDefault();
      var pw = $('ruPw').value, b = this.querySelector('button'); if (!pw) return;
      if (!window.NLRC_ADMIN) return say('ruPwMsg', '화면을 다 불러오지 못했습니다. 새로 고친 뒤 다시 시도해 주세요.');
      b.disabled = true; say('ruPwMsg', '확인 중입니다.', true);
      window.NLRC_ADMIN.check(pw).then(function (ok) {
        b.disabled = false;
        if (!ok) { say('ruPwMsg', '비밀번호가 맞지 않습니다.'); return $('ruPw').select(); }
        PW = pw; draw();
      }, function () { b.disabled = false; say('ruPwMsg', '이 브라우저에서는 확인할 수 없습니다(https 주소에서 열어 주세요).'); });
    });
    $('ruPw').focus();
  }
  function say(id, t, ok) { var m = $(id); if (m) { m.textContent = t; m.className = 'ru-msg' + (ok ? ' ok' : ''); } }

  // ---------- 올리기 ----------
  function draw() {
    w.innerHTML = '<form class="lw-card ru-form" id="ruForm"><div class="ru-h"><h2>취업규칙 올리기</h2><span class="ru-dev">개발 중</span></div>' +
      '<p>올린 파일은 노무사님 구글 드라이브의 비공개 폴더 「4_취업규칙 검토」에 저장됩니다. 검토는 이 브라우저 안에서만 하고, 내용을 다른 곳으로 보내지 않습니다.</p>' +
      '<div class="ru-row"><input type="file" id="ruFile" required aria-label="취업규칙 파일" accept="' + EXTS.map(function (e) { return '.' + e; }).join(',') + '"><button type="submit" class="primary" id="ruSend">올리기</button></div>' +
      '<small>한글(hwp·hwpx), 워드(docx), PDF, 텍스트. 20MB까지. 글자가 없는 스캔본, 암호가 걸린 파일, 옛 워드(doc)는 저장만 되고 검토는 할 수 없습니다.</small><div class="ru-msg" id="ruMsg" role="status"></div></form><div id="ruList"></div>' +
      '<div class="lw-card ru-how"><h3>검토 방법</h3><ol><li><b>필수기재사항</b>: 고용노동부 「표준취업규칙(2026. 2.)」 일반 근로자용에서 [필수]로 표시된 조문과 근로기준법 제93조를 기준으로 빠진 내용을 찾습니다.</li>' +
      '<li><b>위법 여부</b>: 근로기준법, 남녀고용평등법 등 현행 법령과 이 사이트의 행정해석·판례·지침에서 뽑은 기준에 조항별 문구와 숫자를 대조합니다. 기준은 ' + ymd(CHK.basis) + ' 현행 법령에 맞춰 두었습니다.</li></ol>' +
      '<p>AI가 판단하지 않고 정해 둔 기준에만 맞춰 봅니다. 기준에 없는 내용이나 특이하게 적힌 문장은 놓칠 수 있으므로, 표시가 없다고 적법하다는 뜻은 아닙니다.</p></div>';
    $('ruForm').addEventListener('submit', send);
    list();
  }
  function list() {
    var el = $('ruList'); if (!el) return;
    el.innerHTML = FILES.map(function (f) {
      return '<div class="lw-card ru-item" data-id="' + f.id + '"><div><b>' + esc(f.name) + '</b> <span class="ru-dim">' + size(f.size) + '</span><div class="ru-st ' + (f.saved === 'ok' ? 'ok' : f.saved === 'no' ? 'no' : '') + '">' +
        (f.saved === 'ok' ? '구글 드라이브에 저장했습니다.' + (f.url ? ' <a href="' + esc(f.url) + '" target="_blank" rel="noopener">드라이브에서 보기</a>' : '') : f.saved === 'no' ? '구글 드라이브에 저장하지 못했습니다. ' + esc(f.err) + ' <button type="button" class="ru-re" data-act="save">다시 저장</button>' : '구글 드라이브에 저장하는 중입니다. 창을 닫지 마세요.') + '</div>' +
        (f.msg ? '<div class="ru-msg" role="alert">' + esc(f.msg) + '</div>' : '') + '</div><button type="button" class="primary" data-act="check"' + (f.run ? ' disabled' : '') + '>' + (f.run ? '검토하는 중' : f.R ? '검토결과 다시 보기' : '검토') + '</button></div>';
    }).join('');
  }
  function call(o) {
    if (!SHR || !SHR.call) return Promise.reject(new Error('자료 저장소가 연결되어 있지 않습니다.'));
    return SHR.call(o);
  }
  function save(f) {
    f.saved = ''; f.err = ''; list();
    var s = ''; for (var i = 0; i < f.u8.length; i += 32768) s += String.fromCharCode.apply(null, f.u8.subarray(i, i + 32768));
    return call({ t: 'rules', pw: PW, file: f.name, data: btoa(s) }).then(function (d) { f.saved = 'ok'; f.url = /^https:\/\/drive\.google\.com\//.test(d.url || '') ? d.url : ''; }, function (e) {
      f.saved = 'no';
      f.err = /알 수 없는 요청/.test(e.message) ? '구글의 Code.gs를 새 버전으로 바꾼 뒤부터 저장됩니다. 검토는 지금도 할 수 있습니다.' : e.message;
    }).then(list);
  }
  function send(e) {
    e.preventDefault();
    if (busy) return;
    var f = $('ruFile').files[0], ext = f ? (/\.([a-z0-9]+)$/i.exec(f.name) || ['', ''])[1].toLowerCase() : '';
    if (!f) return say('ruMsg', '파일을 골라 주세요.');
    if (EXTS.indexOf(ext) < 0) return say('ruMsg', '올릴 수 없는 파일 형식입니다.');
    if (!f.size) return say('ruMsg', '빈 파일입니다.');
    if (f.size > MAX) return say('ruMsg', '파일이 20MB를 넘습니다.');
    busy = true; $('ruSend').disabled = true; say('ruMsg', '');
    f.arrayBuffer().then(function (b) {
      var x = { id: ++SEQ, name: f.name, size: f.size, ext: ext, u8: new Uint8Array(b), saved: '', err: '' };
      FILES.unshift(x); $('ruForm').reset();
      return save(x);
    }).catch(function () { say('ruMsg', '파일을 읽지 못했습니다.'); }).then(function () { busy = false; var b = $('ruSend'); if (b) b.disabled = false; });
  }
  w.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'), c = b && b.closest('[data-id]'); if (!c) return;
    var f = FILES.filter(function (x) { return x.id === +c.dataset.id; })[0]; if (!f) return;
    if (b.dataset.act === 'save') return void save(f);
    if (f.R) return show(f);
    f.run = true; f.msg = ''; list();
    // 뽑는 도구가 받은 배열을 넘겨 가질 수 있어 복사본을 줍니다
    (SHR && SHR.textLib ? SHR.textLib() : Promise.reject(new Error('본문 추출 도구를 불러오지 못했습니다.'))).then(function (T) { return T.extract(f.u8.slice(), f.ext); }).then(function (pages) {
      if (!pages.length) throw new Error(f.ext === 'doc' ? '옛 워드(doc) 파일은 글을 읽을 수 없습니다. 워드에서 docx로 저장해 다시 올려 주세요.' : '파일에서 글을 읽지 못했습니다. 스캔본이거나 암호가 걸린 파일일 수 있습니다.');
      f.R = CHK.review(pages); f.run = false; list(); show(f);
    }).catch(function (e) { f.run = false; f.msg = e && e.message || '검토하지 못했습니다.'; list(); });
  });

  // ---------- 검토결과 팝업 ----------
  var dlg = document.createElement('dialog');
  dlg.id = 'ruDlg'; dlg.setAttribute('aria-labelledby', 'ruT'); document.body.appendChild(dlg);
  var LV = { X: ['위법 소지', 'x', '법령 기준에 못 미치거나 어긋나는 문구입니다.'], U: ['개정법 미반영', 'u', '법이 바뀌었는데 옛 기준이 남아 있거나 새 제도가 빠져 있습니다.'], Q: ['확인 필요', 'q', '문구만으로 단정할 수 없어 사실관계나 운영 방식을 확인해야 합니다.'] };
  var KIND = { i: '행정해석', p: '대법원', h: '인권위', g: '지침·자료', s: '표준취업규칙' };
  function refs(x, n) {
    return x.law.map(function (s) { var l = CHK.lawOf(s); return '<button type="button" data-law="' + esc(s) + '" aria-expanded="false">' + esc(l.label) + '</button>'; }).join('') +
      x.ref.map(function (k) {
        var r = CHK.refOf(k), t = KIND[r.kind] + ' ' + r.no + (r.date ? ' (' + ymd(r.date) + ')' : '') + ' ' + r.title;
        return r.kind === 's' ? '<span class="ru-ref">' + esc(t) + '</span>' : '<button type="button" data-ref="' + esc(k) + '"' + (r.kind === 'g' ? '' : ' aria-expanded="false"') + '>' + esc(t) + '</button>';
      }).join('');
  }
  function mustRow(m) {
    var c = { '없음': 'x', '일부': 'q', '해당 시': 'n', '있음': 'ok' }[m.st];
    return '<li><span class="ru-b ' + c + '">' + (m.st === '해당 시' ? '해당하면 필요' : m.st) + '</span><div><b>' + esc(m.t) + '</b> <span class="ru-dim">' + (m.n ? '표준취업규칙 제' + m.n + '조' : '') + (m.l ? (m.n ? ', ' : '') + '근로기준법 제93조제' + (m.l === '9의2' ? '9호의2' : m.l + '호') : '') + '</span>' +
      (m.at ? '<div>' + (m.st === '일부' ? '적힌 곳: ' : '') + esc(m.at) + '</div>' : '') + (m.lack.length ? '<div class="ru-lack">보이지 않는 내용: ' + esc(m.lack.join(', ')) + '</div>' : '') +
      (m.st === '해당 시' ? '<div>' + esc(m.c) + ' 적어야 합니다.</div>' : '') + (m.note && m.st !== '있음' ? '<div class="ru-dim">' + esc(m.note) + '</div>' : '') + '</div></li>';
  }
  function show(f) {
    var R = f.R, M = { '없음': [], '일부': [], '해당 시': [], '있음': [] }, F = { X: [], U: [], Q: [] };
    R.must.forEach(function (m) { M[m.st].push(m); }); R.find.forEach(function (x) { F[x.lv].push(x); });
    var warn = R.mode === 'title' ? '파일에 「제○조」 번호가 글자로 들어 있지 않아(자동 번호) 조 제목으로 표시했습니다. 원본에서 제목으로 찾아 주세요.' : R.mode === 'para' ? '조문 구분을 찾지 못해 문단 순서로 표시했습니다. 취업규칙이 맞는지, 글이 제대로 읽혔는지 확인해 주세요. 결과가 부정확할 수 있습니다.' : '';
    var ul = function (a) { return '<ul class="ru-must">' + a.map(mustRow).join('') + '</ul>'; };
    dlg.innerHTML = '<div class="ru-top"><div><h2 id="ruT">취업규칙 검토결과</h2><div class="ru-dim">' + esc(f.name) + ', ' + (R.mode === 'para' ? '조문 구분 없음' : '조문 ' + R.count + '개') + '</div></div><button type="button" data-act="copy">결과 복사</button><button type="button" data-act="close" aria-label="닫기">닫기</button></div>' +
      '<div class="ru-body" tabindex="0">' + (warn ? '<div class="ru-warn">' + esc(warn) + '</div>' : '') + '<div class="ru-warn" id="ruStale" hidden></div>' +
      '<div class="ru-sum"><a href="#ruS1" data-go="ruS1"><b>' + M['없음'].length + '</b>빠진 필수기재사항</a><a href="#ruS1" data-go="ruS1"><b>' + M['일부'].length + '</b>일부만 적힌 항목</a><a href="#ruS2" data-go="ruS2" class="x"><b>' + F.X.length + '</b>위법 소지</a><a href="#ruS2" data-go="ruS2"><b>' + F.U.length + '</b>개정법 미반영</a><a href="#ruS2" data-go="ruS2"><b>' + F.Q.length + '</b>확인 필요</a></div>' +
      '<section id="ruS1"><h3>1. 필수기재사항 대조</h3><p class="ru-dim">「표준취업규칙(2026. 2., 고용노동부)」 일반 근로자용의 [필수] 항목과 <button type="button" class="ru-lk" data-law="근기 93-0" aria-expanded="false">근로기준법 제93조</button>를 기준으로 했습니다. 다른 규정(급여규정, 안전보건관리규정 등)에 따로 정해 두었다면 그 규정에서 확인하세요.</p>' +
      (M['없음'].length || M['일부'].length ? ul(M['없음'].concat(M['일부'])) : '<p class="ru-none">빠진 필수기재사항을 찾지 못했습니다.</p>') +
      (M['해당 시'].length ? '<h4>해당하는 경우에만 적으면 되는 항목</h4>' + ul(M['해당 시']) : '') +
      '<details><summary>적혀 있는 항목 ' + M['있음'].length + '개 보기</summary>' + ul(M['있음']) + '</details></section>' +
      '<section id="ruS2"><h3>2. 위법하거나 확인이 필요한 조항</h3>' + (R.find.length ? '' : '<p class="ru-none">정해 둔 기준에 걸리는 조항을 찾지 못했습니다.</p>') +
      ['X', 'U', 'Q'].map(function (k) {
        return F[k].length ? '<h4>' + LV[k][0] + ' ' + F[k].length + '건 <span class="ru-dim">' + LV[k][2] + '</span></h4>' + F[k].map(function (x) {
          return '<article class="ru-f ' + LV[k][1] + '"><div class="ru-at">' + esc(x.at || '규정 없음') + '</div><h5>' + esc(x.t) + '</h5>' + (x.q ? '<blockquote>' + esc(x.q) + '</blockquote>' : '') +
            '<p>' + esc(x.why) + '</p>' + (x.fix ? '<p class="ru-fix"><b>고칠 방향</b> ' + esc(x.fix) + '</p>' : '') + '<div class="ru-refs"><b>근거</b>' + refs(x) + '</div></article>';
        }).join('') : '';
      }).join('') +
      '<p class="ru-dim">정해 둔 기준과 문구를 대조한 결과입니다. 표시가 없다고 적법하다는 뜻은 아니며, 상시 근로자 수(5명·10명·30명)와 단체협약, 다른 규정에 따라 결론이 달라질 수 있습니다. 법 기준은 ' + ymd(R.basis) + ' 현행 법령에 맞춰 두었습니다.</p></section></div>';
    dlg.dataset.id = f.id;
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.ru-body').scrollTop = 0; dlg.querySelector('.ru-body').focus();
    stale(R);
  }
  // 기준을 맞춘 날 뒤에 새로 시행된 법령이 있으면 알립니다(법령은 매일 자동으로 갱신됨)
  function stale(R) {
    fetch('laws/index.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
      var ids = Object.keys(CHK.LAW).map(function (k) { return CHK.LAW[k]; }), day = R.basis.replace(/-/g, '');
      var a = d.laws.filter(function (l) { return ids.indexOf(l.id) >= 0 && l.efYd > day; }), el = $('ruStale');
      if (a.length && el) { el.hidden = false; el.textContent = '검토 기준을 맞춘 날(' + ymd(R.basis) + ') 뒤에 새로 시행된 법령이 있습니다: ' + a.map(function (l) { return l.name; }).join(', ') + '. 이 법령과 관련된 결과는 아래 조문 원문으로 다시 확인해 주세요.'; }
    }).catch(function () { });
  }

  // ---------- 근거 원문 ----------
  var CACHE = {};
  function once(k, f) { return CACHE[k] || (CACHE[k] = f().catch(function (e) { delete CACHE[k]; throw e; })); }
  function gz(u) { return once(u, function () { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); }); }); }
  function lawText(s) {
    var l = CHK.lawOf(s);
    return once('laws/' + l.id, function () { return fetch('laws/' + l.id + '.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }).then(function (d) {
      var a = d.articles.filter(function (x) { return x.k === l.k; })[0]; if (!a) throw 0;
      return { h: d.name + ' ' + d.head, t: (a.title ? '(' + a.title + ') ' : '') + a.text, url: l.url };
    });
  }
  function refText(k) {
    var r = CHK.refOf(k);
    if (r.kind === 'i') return gz('interp/data.gz').then(function (d) { var x = d.items.filter(function (y) { return y.id === r.id; })[0]; if (!x) throw 0; return { h: (x.no || r.no) + ' (' + ymd(x.date) + ') ' + x.title, t: x.text }; });
    var dir = 'prec/' + r.kind + '/';
    return gz(dir + 'index.gz').then(function (d) {
      var i = -1; d.items.forEach(function (x, n) { if (x && i < 0 && String(x[2]).split(/[,\s]/)[0] === r.no) i = n; });
      if (i < 0) throw 0;
      return gz(dir + 't/' + Math.floor(i / d.per) + '.gz').then(function (a) { return { h: d.items[i][1] + ' ' + d.items[i][2] + ' (' + ymd(d.items[i][3]) + ')', t: a[i % d.per], url: r.kind === 'p' ? 'https://www.law.go.kr/판례/(' + encodeURIComponent(r.no) + ')' : '' }; });
    });
  }
  function open(b) {
    var k = b.dataset.law ? 'law:' + b.dataset.law : 'ref:' + b.dataset.ref, host = b.closest('.ru-refs') || b.closest('p'), old = host.nextElementSibling;
    var was = old && old.classList.contains('ru-src') && old.dataset.k === k;
    if (old && old.classList.contains('ru-src')) old.remove();
    host.querySelectorAll('[aria-expanded]').forEach(function (x) { x.setAttribute('aria-expanded', 'false'); });
    if (was) return;
    var box = document.createElement('div'); box.className = 'ru-src'; box.dataset.k = k; box.setAttribute('role', 'status'); box.textContent = '원문을 불러오는 중입니다.';
    host.insertAdjacentElement('afterend', box); b.setAttribute('aria-expanded', 'true');
    (b.dataset.law ? lawText(b.dataset.law) : refText(b.dataset.ref)).then(function (d) {
      var t = typeof d.t === 'string' ? d.t : JSON.stringify(d.t);
      box.innerHTML = '<b>' + esc(d.h) + '</b>' + (d.url ? ' <a href="' + esc(d.url) + '" target="_blank" rel="noopener">국가법령정보센터에서 보기</a>' : '') + '<div class="ru-tx" tabindex="0">' + esc(t) + '</div>';
    }).catch(function () { box.textContent = '원문을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'; });
  }
  function plain(f) {
    var R = f.R, o = ['취업규칙 검토결과: ' + f.name, '', '1. 필수기재사항 대조(표준취업규칙 2026. 2., 근로기준법 제93조 기준)'];
    ['없음', '일부', '해당 시'].forEach(function (st) { R.must.filter(function (m) { return m.st === st; }).forEach(function (m) { o.push('- [' + (st === '해당 시' ? '해당하면 필요' : st) + '] ' + m.t + (m.n ? ' (표준취업규칙 제' + m.n + '조)' : ' (근로기준법 제93조)') + (m.lack.length ? ': 보이지 않는 내용 ' + m.lack.join(', ') : '') + (m.st === '해당 시' ? ': ' + m.c : '')); }); });
    o.push('', '2. 위법하거나 확인이 필요한 조항');
    R.find.forEach(function (x, i) {
      o.push('', (i + 1) + ') [' + LV[x.lv][0] + '] ' + (x.at || '규정 없음') + ' ' + x.t); if (x.q) o.push('문구: ' + x.q); o.push('이유: ' + x.why); if (x.fix) o.push('고칠 방향: ' + x.fix);
      o.push('근거: ' + x.law.map(function (s) { var l = CHK.lawOf(s); return l.label + ' ' + l.url; }).concat(x.ref.map(function (k) { var r = CHK.refOf(k); return KIND[r.kind] + ' ' + r.no + ' (' + ymd(r.date) + ') ' + r.title; })).join('; '));
    });
    o.push('', '정해 둔 기준과 문구를 대조한 결과이며, 표시가 없다고 적법하다는 뜻은 아닙니다. 법 기준일 ' + ymd(R.basis));
    return o.join('\n');
  }
  dlg.addEventListener('click', function (e) {
    if (e.target === dlg) return dlg.close();                 // 바깥을 누르면 닫힘
    var g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); return $(g.dataset.go).scrollIntoView({ block: 'start' }); }
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'close') return dlg.close();
    if (b.dataset.act === 'copy') {
      var f = FILES.filter(function (x) { return x.id === +dlg.dataset.id; })[0];
      navigator.clipboard.writeText(plain(f)).then(function () { b.textContent = '복사했습니다'; }, function () { b.textContent = '복사하지 못했습니다'; });
      return void setTimeout(function () { b.textContent = '결과 복사'; }, 2000);
    }
    if (b.dataset.ref && CHK.refOf(b.dataset.ref).kind === 'g') { dlg.close(); return window.NLRC_GUIDES && window.NLRC_GUIDES.search(CHK.refOf(b.dataset.ref).title); }
    if (b.dataset.law || b.dataset.ref) open(b);
  });

  window.NLRC_RULES = { show: function (on) { w.style.display = on ? 'block' : 'none'; if (!on) { if (dlg.open) dlg.close(); return; } if (!PW) gate(); else if (!$('ruForm')) draw(); } };
})();
