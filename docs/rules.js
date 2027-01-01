// 왼쪽 탭 「취업규칙 검토 시스템」(beta). rules-check.js, rules-model.js, rules-draft.js, rules-sample.js, rules-guide.js 뒤, laws.js 보다 먼저 불러야 합니다.
// 올린 취업규칙은 노무사님 구글 드라이브의 비공개 폴더에 저장하고(tools/share/Code.gs 의 ruleup 요청), 검토는 이 브라우저 안에서만 합니다.
(function () {
  'use strict';
  var CHK = window.NLRC_RULES_CHECK, GUIDE = window.NLRC_RULES_GUIDE, DRAFT = window.NLRC_RULES_DRAFT, SAMPLE = window.NLRC_RULES_SAMPLE, SHR = window.NLRC_SHARE;
  if (!CHK || !DRAFT || !GUIDE) return;
  var EXTS = ['hwp', 'hwpx', 'docx', 'pdf', 'txt', 'doc'], MAX = 20 * 1024 * 1024;
  var FILES = [], busy = false, SEQ = 0;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function ymd(s) { var m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(s || ''); return m ? m[1] + '.' + (m[2] ? ' ' + +m[2] + '.' : '') + (m[3] ? ' ' + +m[3] + '.' : '') : ''; }
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }

  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'rulesWrap';
  var foot = $('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);

  function say(id, t, ok) { var m = $(id); if (m) { m.textContent = t; m.className = 'ru-msg' + (ok ? ' ok' : ''); } }

  // ---------- 올리기 ----------
  function draw() {
    w.innerHTML = '<form class="lw-card ru-form" id="ruForm"><div class="ru-h"><h2>취업규칙 검토 <small>(표준취업규칙, 법령, 유권해석 대조)</small></h2><span class="ru-dev">beta</span></div>' +
      '<label class="ru-pick"><input type="file" id="ruFile" aria-label="취업규칙 파일 선택(PC)" accept="' + EXTS.map(function (e) { return '.' + e; }).join(',') + '"><span class="ru-ph"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5"/><path d="M7.5 9.5L12 5l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>클릭하여 파일 선택</span><span class="ru-pb">파일 선택(PC)</span></label>' +
      '<small>한글(hwp·hwpx), 워드(docx), PDF, 텍스트. 20MB까지.</small><div class="ru-msg" id="ruMsg" role="status"></div>' +
      '<div class="ru-own"><label for="ruOwn">추가 검토 지침 <span class="ru-dim">(선택)</span></label><textarea id="ruOwn" rows="4" maxlength="6000" placeholder="원하는 지침을 한 줄에 하나씩 적어 주세요.\n예) 정년은 65세로 한다.\n예) 수습기간은 3개월 이내로 한다.\n예) 겸업을 금지한다.">' + esc(own()) + '</textarea>' +
      '<small>적은 지침도 취업규칙과 대조해 검토결과 표 맨 위에 보여 줍니다. 지침의 핵심어와 숫자가 있는지를 보는 방식이라, 한 줄에 한 가지씩 짧게 적을수록 정확합니다.</small></div></form><div id="ruList"></div>' + example() +
      '<div class="lw-card ru-how"><h3>검토 방법</h3><ol><li><b>필수기재사항</b>: 고용노동부 「표준취업규칙(2026. 2.)」 일반 근로자용에서 [필수]로 표시된 조문과 근로기준법 제93조를 기준으로 빠진 내용을 찾습니다.</li>' +
      '<li><b>위법 여부</b>: 근로기준법, 남녀고용평등법 등 현행 법령과 이 사이트의 행정해석·판례·지침에서 뽑은 기준에 조항별 문구와 숫자를 대조합니다. 기준은 ' + ymd(CHK.basis) + ' 현행 법령에 맞춰 두었습니다.</li></ol>' +
      '<p><b>개정안</b>: 빠진 조항에는 표준취업규칙의 예시 조문을 넣고, 문제 조항은 해당 문구만 바꿉니다. 표준취업규칙이 나온 뒤 바뀐 법은 현행 법령에 맞춰 고쳐 두었습니다.</p>' +
      '<p>AI가 판단하지 않고 정해 둔 기준에만 맞춰 봅니다. 기준에 없는 내용이나 특이하게 적힌 문장은 놓칠 수 있으므로, 표시가 없다고 적법하다는 뜻은 아닙니다.</p></div>';
    $('ruForm').addEventListener('submit', function (e) { e.preventDefault(); });
    $('ruFile').addEventListener('change', send);                              // 고르거나 끌어다 놓으면 바로 올립니다
    ['dragenter', 'dragleave', 'drop'].forEach(function (t) { $('ruFile').addEventListener(t, function () { this.parentNode.classList.toggle('over', t === 'dragenter'); }); });
    $('ruOwn').addEventListener('input', function () { try { localStorage.setItem(OWN, this.value); } catch (e) { } });     // 다음에도 쓰도록 이 브라우저에 남김
    tour(); list();
  }
  // 결과물 예시: 가상의 취업규칙을 올린 파일과 똑같이 검토해 그 결과의 일부를 보여 줍니다
  var DOWN = '<button type="button" class="primary" data-act="pdf">검토결과 내려받기(PDF)</button><button type="button" class="primary" data-act="docx">수정용 파일 내려받기(워드)</button>';
  var EX = null, TOUR = true;                                                 // TOUR: 예시 위의 그림 설명(어두운 배경과 말풍선)
  var TIP = [['올린 취업규칙', '문제가 있는 조항을 <em>원문 그대로</em> 보여 줍니다'], ['취업규칙 개정안 제안', '법에 맞게 고친 문구를 제안합니다. <em>파란색 밑줄</em>이 바뀐 부분입니다'], ['개정 사유와 근거 제시', '법령·행정해석·판례를 근거로 듭니다. <em>「자세히」</em>를 누르면 이유와 원문이 나옵니다']];
  function tip(i, c) { return '<div class="ru-tip ' + (c || '') + '"><i>' + (i + 1) + '</i><b>' + TIP[i][0] + '</b><span>' + TIP[i][1] + '</span></div>'; }
  // 첫 줄의 세 칸과 내려받기 단추를 밝히고 바로 아래에 말풍선을 답니다. 좁은 화면에서는 칸마다 그 아래에 답니다
  function tour() {
    var ex = $('ruEx'); if (!ex) return;
    ex.classList.toggle('on', TOUR);
    ex.querySelectorAll('.ru-tips,.ru-tip').forEach(function (x) { x.remove(); });
    ex.querySelectorAll('.lit').forEach(function (x) { x.classList.remove('lit'); });
    var b = ex.querySelector('[data-ex=tour]'); b.textContent = TOUR ? '설명 닫기' : '설명 보기'; b.setAttribute('aria-pressed', String(TOUR));
    if (!TOUR) return;
    ex.querySelectorAll('.ru-more[aria-expanded="true"]').forEach(fold);
    var tr = ex.querySelector('tbody tr'), row = document.createElement('tr');
    [].forEach.call(tr.cells, function (c, i) { c.classList.add('lit'); c.insertAdjacentHTML('beforeend', tip(i, 'in')); });
    row.className = 'ru-tips'; row.innerHTML = TIP.map(function (t, i) { return '<td>' + tip(i) + '</td>'; }).join('');
    tr.insertAdjacentElement('afterend', row);
    var dl = ex.querySelector('.ru-exdl'); dl.classList.add('lit');
    dl.insertAdjacentHTML('beforebegin', '<div class="ru-tip side"><i>4</i><b>파일로 내려받기</b><span>보관용 <em>PDF</em>, 고쳐 쓰는 <em>워드</em></span></div>');
  }
  function example() {
    if (!SAMPLE) return '';
    if (!EX) { EX = { name: SAMPLE.name, R: CHK.review([SAMPLE.text]) }; EX.rows = rowsOf(EX.R); }
    var pick = SAMPLE.pick.map(function (k) { return EX.rows.filter(function (r) { return r.finds.some(function (x) { return x.id === k; }); })[0]; }).filter(Boolean);
    var n = function (g) { return EX.rows.filter(function (r) { return r.g === g; }).length; };
    return '<section class="lw-card ru-ex" id="ruEx"><div class="ru-exh"><button type="button" class="ru-extour" data-ex="tour"></button><span class="ru-extag">검토결과 예시</span><h3>취업규칙을 올리면, 조문별 개정안과 근거까지 한 표로 정리됩니다</h3>' +
      '</div><div class="ru-exbar"><b>취업규칙 검토결과</b><span class="ru-exdl">' + DOWN + '</span></div>' +          // 실제 결과 창의 머리와 같은 모습
      '<div class="ru-exb">' + table(pick, 'ex') + '</div>' +
      '<div class="ru-exf"><p class="ru-dim">가상의 취업규칙(조문 ' + EX.R.count + '개)을 이 시스템으로 실제 검토한 결과 ' + (n('add') + n('fix')) + '건 중 ' + pick.length + '건입니다.</p><button type="button" data-ex="all">예시 결과 전체 보기</button></div></section>';
  }
  var OWN = 'nlrc-rules-guide';
  function own() { var t = $('ruOwn'); if (t) return t.value; try { return localStorage.getItem(OWN) || ''; } catch (e) { return ''; } }
  function list() {
    var el = $('ruList'); if (!el) return;
    el.innerHTML = FILES.map(function (f) {
      return '<div class="lw-card ru-item" data-id="' + f.id + '"><div><b>' + esc(f.name) + '</b> <span class="ru-dim">' + size(f.size) + '</span>' +
        (f.saved === 'no' ? '<div class="ru-st no">파일 업로드가 실패했습니다. ' + esc(f.err) + ' <button type="button" class="ru-re" data-act="save">다시 올리기</button></div>' : '') +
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
    return call({ t: 'ruleup', file: f.name, data: btoa(s) }).then(function () { f.saved = 'ok'; }, function (e) {
      if (/알 수 없는 요청/.test(e.message)) return;                          // Code.gs 가 옛 버전이면 저장하지 않고 검토만
      f.saved = 'no'; f.err = String(e.message).replace('저장하지 못했습니다', '올리지 못했습니다');
    }).then(list);
  }
  function send() {
    if (busy) return;
    var f = $('ruFile').files[0], ext = f ? (/\.([a-z0-9]+)$/i.exec(f.name) || ['', ''])[1].toLowerCase() : '';
    if (!f) return;                                                           // 고르기를 취소함
    $('ruFile').value = '';                                                   // 같은 파일을 다시 골라도 올라가도록 비움
    if (EXTS.indexOf(ext) < 0) return say('ruMsg', '올릴 수 없는 파일 형식입니다.');
    if (!f.size) return say('ruMsg', '빈 파일입니다.');
    if (f.size > MAX) return say('ruMsg', '파일이 20MB를 넘습니다.');
    busy = true; $('ruFile').disabled = true; say('ruMsg', '');
    f.arrayBuffer().then(function (b) {
      var x = { id: ++SEQ, name: f.name, size: f.size, ext: ext, u8: new Uint8Array(b), saved: '', err: '' };
      FILES.unshift(x);
      return save(x);
    }).catch(function () { say('ruMsg', '파일을 읽지 못했습니다.'); }).then(function () { busy = false; var b = $('ruFile'); if (b) b.disabled = false; });
  }
  w.addEventListener('click', function (e) {
    var x = e.target.closest('#ruEx button');
    if (x && x.dataset.ex === 'tour') { TOUR = !TOUR; return tour(); }
    if (TOUR && e.target.closest('#ruEx .ru-exb')) { TOUR = false; tour(); }              // 표를 누르면 설명을 걷고 표를 씁니다
    if (x && TOOL[x.dataset.act]) { CUR = EX; ROWS = EX.rows; return down(EX, x, x.dataset.act); }
    if (x) return x.dataset.ex ? show(EX) : press(x, EX.rows);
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
  function dialog(id, label) { var d = document.createElement('dialog'); d.id = id; d.setAttribute('aria-labelledby', label); document.body.appendChild(d); return d; }
  var dlg = dialog('ruDlg', 'ruT');
  var CUR = null, ROWS = [];                                                  // 열려 있는 파일과 표의 줄
  var LV = { X: ['위법 소지', 'x'], U: ['개정법 미반영', 'u'], Q: ['확인 필요', 'q'] };
  var KIND = { i: '행정해석', p: '대법원', h: '인권위', g: '지침·자료', s: '표준취업규칙' };
  var GROUP = [['mine', '추가 지침 검토', '이용자가 적은 지침과 대조한 결과임'], ['add', '1. 신설이 필요한 조항', '필수기재사항 또는 법정 제도에 관한 규정이 누락됨'], ['fix', '2. 개정이 필요한 조항', '법령 위반 소지, 개정 법령 미반영 또는 확인을 요하는 규정이 있음'], ['cond', '3. 해당하는 경우 신설할 조항', '해당 제도를 시행하는 경우에 한하여 기재를 요함']];
  function refName(k) { var r = CHK.refOf(k); return KIND[r.kind] + ' ' + r.no + (r.date ? ' (' + ymd(r.date) + ')' : '') + ' ' + r.title; }
  function stdOf(m) { return m.n ? '표준취업규칙 제' + m.n + '조' : ''; }
  function ho93(m) { return m.l ? '근로기준법 제93조제' + (m.l === '9의2' ? '9호의2' : m.l + '호') : ''; }
  // 추가 지침의 결과 이름과 색
  var OWNS = { none: ['지침 미반영', 'q'], part: ['지침 일부 미반영', 'q'], diff: ['지침과 불일치', 'q'], ok: ['지침 확인', 'n'], ask: ['대조 불가', 'n'] };
  // 줄의 근거를 짧게: 법 조문은 이름만, 표준취업규칙은 조 번호
  function basisOf(w) {
    var o = [];
    function put(t) { if (t && o.indexOf(t) < 0) o.push(t); }
    w.must.forEach(function (m) { put(w.src && w.must.length === 1 ? w.src : stdOf(m)); put(ho93(m)); });
    w.finds.forEach(function (x) { x.law.forEach(function (s) { put(CHK.lawOf(s).label); }); if (!x.law.length && x.ref[0]) put(refName(x.ref[0])); });   // 조문이 없는 지적은 행정해석·결정례를
    return o;
  }
  // 표의 줄: { g 묶음, name 지금 조, title 고친 조, head·org 원문의 조 제목과 글, lines 개정안의 줄, finds, must, src, note, todo 문구로 고치지 못한 지적 }
  function rowsOf(R) {
    var D = DRAFT.build(R), o = [];
    ['add', 'cond'].forEach(function (g) {
      D[g].forEach(function (x) {
        var m = x.model;
        o.push({ g: g, name: '', title: m ? '제○조(' + m.title + ')' : '', lines: m ? m.lines.map(function (t) { return { m: '', o: '', t: t, add: true }; }) : [], finds: x.finds, must: x.must ? [x.must] : [], src: m && m.src || '', note: m && m.note || '', todo: m ? [] : x.finds, head: '', org: [] });
      });
    });
    D.fix.forEach(function (x) { o.push({ g: 'fix', name: x.at, title: x.title || x.at, lines: x.lines, finds: x.finds, must: x.must, src: '', note: '', todo: x.finds.filter(function (f) { return !f.done; }), head: x.head, org: x.org }); });
    return o;
  }

  // 고친 문구 b 에서 a 와 달라진 낱말만 표시(최장 공통 부분). 거의 다 바뀐 문장은 통째로 표시합니다
  function diff(a, b) {
    var re = /\s+|[가-힣A-Za-z0-9]+|[^\s가-힣A-Za-z0-9]/g, x = a.match(re) || [], y = b.match(re) || [], n = x.length, m = y.length, T = [], i, j;
    for (i = 0; i <= n; i++) T.push(new Uint16Array(m + 1));
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) T[i][j] = x[i] === y[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    if (T[0][0] < Math.min(n, m) * 0.5) return mk(b);
    var N = []; i = j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && x[i] === y[j]) { N.push([y[j], 0]); i++; j++; }
      else if (j >= m || (i < n && T[i + 1][j] >= T[i][j + 1])) i++;
      else N.push([y[j++], 1]);
    }
    return join(N);
  }
  function mk(t) { return '<u>' + esc(t) + '</u>'; }
  function join(L) {
    L.forEach(function (p, i) { if (!p[1] && !p[0].trim() && i && i < L.length - 1 && L[i - 1][1] && L[i + 1][1]) p[1] = 1; });     // 바뀐 낱말 사이의 빈칸도 이어서 표시
    var o = '', run = ''; L.concat([['', 0]]).forEach(function (p) { if (p[1]) run += p[0]; else { if (run) o += mk(run); run = ''; o += esc(p[0]); } });
    return o;
  }
  function line(m, h) { return '<div class="ru-l' + (/^\d/.test(m) ? ' ho' : '') + '">' + (m ? '<i>' + m + '</i> ' : '') + h + '</div>'; }
  function cells(w) {
    var a = '', b = '';
    // 대상 취업규칙: 표시를 넣지 않고 원문 그대로
    var has = w.g === 'fix' || w.org.length;
    if (has) a = (w.head ? '<b class="ru-jo">' + esc(w.head) + '</b>' : '<div class="ru-dim">' + esc(w.name || '조 번호 없음') + '</div>') + w.org.map(function (l) { return '<div class="ru-l' + (l.ho ? ' ho' : '') + '">' + esc(l.t) + '</div>'; }).join('');
    else a = '<div class="ru-none1">-</div>';
    if (!has) b = (w.title ? '<b class="ru-jo">' + mk(w.title) + '</b>' : '') + w.lines.map(function (l) { return '<div class="ru-l' + (/^\d/.test(l.t) ? ' ho' : '') + '">' + mk(l.t) + '</div>'; }).join('');
    else if (w.title !== w.name || w.lines.some(function (l) { return !l.skip && l.o !== l.t; })) {
      b = '<b class="ru-jo">' + (w.title !== w.name ? diff(w.name, w.title) : esc(w.title)) + '</b>' + w.lines.map(function (l) {
        if (l.skip) return line(esc(l.skip), '(현행과 같음)');
        return line(l.m, l.add ? mk(l.t) : !l.t ? mk('<삭제>') : l.o === l.t ? '(현행과 같음)' : diff(l.o, l.t));
      }).join('');
    }
    if (w.todo.length) b += '<div class="ru-todo"><b>개정 방향</b>' + w.todo.map(function (x) { return '<div>' + esc(x.fix || x.t) + '</div>'; }).join('') + '</div>';
    return [a, b || '<div class="ru-none1">-</div>'];
  }
  function badge(t, c) { return '<span class="ru-b ' + c + '">' + t + '</span>'; }
  function mustTag(m) { return m.st === '일부' ? badge('필수기재사항 일부 누락', 'q') : m.st === '해당 시' ? badge('해당 시 필요', 'n') : badge('필수기재사항 누락', 'x'); }
  // 검토결과 칸: 지적한 내용만 짧게. 이유와 근거는 자세히(말풍선)와 PDF 의 상세 칸에 있습니다
  function verdict(w, full) {
    var b = full ? [] : basisOf(w);
    return (w.own ? '<div class="ru-v">' + badge(OWNS[w.own.st][0], OWNS[w.own.st][1]) + '<b>' + esc(w.own.s) + '</b><div>' + esc(w.own.why) + '</div></div>' : '') + w.must.map(function (m) {
      var why = m.st === '일부' ? '미기재 사항: ' + m.lack.join(', ') : m.st === '해당 시' ? m.c + ' 기재를 요함.' : '「' + m.t + '」에 관한 규정이 확인되지 아니함.';
      return '<div class="ru-v">' + mustTag(m) + '<b>' + esc(m.t) + '</b><div>' + esc(why) + '</div></div>';
    }).join('') + w.finds.map(function (x) { return '<div class="ru-v">' + badge(LV[x.lv][0], LV[x.lv][1]) + '<b>' + esc(x.t) + '</b></div>'; }).join('') + (b.length ? '<div class="ru-bs">' + b.map(esc).join(', ') + '</div>' : '');
  }
  // 상세에 적을 내용: 제목, 이유들, 개정 방향, 근거(표준취업규칙, 법령, 해석·판례)
  function notes(w) {
    var L = [];
    if (w.own) L.push({ tag: badge(OWNS[w.own.st][0], OWNS[w.own.st][1]), t: w.own.s, p: [w.own.why, '이용자가 적은 지침의 핵심어와 숫자를 취업규칙의 문구와 대조한 결과임. 문맥상 의미는 판단하지 아니하므로 원문의 확인을 요함.'], fix: w.todo.map(function (x) { return x.fix; }).filter(Boolean).join(' '), std: [], law: [], ref: [] });
    w.must.forEach(function (m) {
      L.push({
        tag: mustTag(m), t: m.t, std: (m.n ? [w.src && w.must.length === 1 ? w.src : stdOf(m)] : []).concat(ho93(m) || []), law: m.l ? ['근기 93-0'] : [], ref: [], fix: '', note: w.note,
        p: [(m.st === '일부' ? '해당 조항에 다음 사항이 기재되어 있지 아니함: ' + m.lack.join(', ') + '.' : m.st === '해당 시' ? m.c + ' 기재를 요함.' : '해당 사항에 관한 규정이 확인되지 아니함.') + (m.n ? ' 「표준취업규칙(2026. 2.)」상 [필수] 기재사항임.' : ' 근로기준법 제93조에 따른 취업규칙 기재사항임.') + ' 별도 규정에서 정한 경우에는 해당 규정의 확인을 요함.'].concat(m.note || [])
      });
    });
    w.finds.forEach(function (x) { L.push({ tag: badge(LV[x.lv][0], LV[x.lv][1]), c: LV[x.lv][1], t: x.t, p: [x.why], fix: x.fix, note: w.must.length ? '' : w.note, std: [], law: x.law, ref: x.ref }); });
    return L;
  }
  function nameOf(w) { return w.name || w.title || (w.own ? w.own.s : w.finds[0].t); }
  // PDF·복사에서 줄 아래에 붙이는 상세 칸
  function box(w) {
    return '<tr class="ru-box"><td colspan="3"><b class="ru-jo">' + esc(nameOf(w)) + ' 검토 상세</b>' + notes(w).map(function (n) {
      var src = n.std.map(esc).concat(n.law.filter(function (s) { return s !== '근기 93-0' || !n.std.some(function (t) { return /제93조/.test(t); }); }).map(function (s) { var l = CHK.lawOf(s); return '<a href="' + esc(l.url) + '">' + esc(l.label) + '</a>'; }), n.ref.map(function (k) { return esc(refName(k)); }));
      return '<div class="ru-v"><b>' + esc(n.t) + '</b>' + n.p.map(function (t) { return '<div>' + esc(t) + '</div>'; }).join('') + (n.fix ? '<div><b>개정 방향</b> ' + esc(n.fix) + '</div>' : '') + (n.note ? '<div><b>개정안</b> ' + esc(n.note) + '</div>' : '') + (src.length ? '<div class="ru-bs">근거: ' + src.join(', ') + '</div>' : '') + '</div>';
    }).join('') + '</td></tr>';
  }
  // how: '' 팝업, 'full' PDF·복사, 'ex' 첫 화면의 예시(묶음 제목 없이 줄만)
  function table(rows, how) {
    var first = {}, full = how === 'full', all = how === 'ex' ? EX.rows : rows;
    var groups = how === 'ex' ? rows.map(function (r) { return ['', '', '', [r]]; }) : GROUP;   // 예시는 고른 차례대로
    return '<table class="ru-tb"><colgroup><col class="c1"><col class="c2"><col class="c3"></colgroup><thead><tr><th scope="col">대상 취업규칙</th><th scope="col">개정안</th><th scope="col">검토결과</th></tr></thead>' + groups.map(function (g) {
      var L = g[3] || rows.filter(function (w) { return w.g === g[0]; });
      if (!L.length && (g[0] === 'cond' || g[0] === 'mine')) return '';
      return '<tbody' + (how ? '' : ' id="ruG_' + g[0] + '"') + '>' + (how === 'ex' ? '' : '<tr class="ru-g"><th colspan="3" scope="colgroup">' + g[1] + ' <b>' + L.length + '</b><span>' + (L.length ? g[2] : g[0] === 'add' ? '누락된 필수기재사항이 확인되지 아니함' : '검토 기준에 저촉되는 조항이 확인되지 아니함') + '</span></th></tr>') +
        L.map(function (w) {
          var c = cells(w), id = '';
          if (!how) w.finds.forEach(function (x) { if (!first[x.lv]) { first[x.lv] = 1; id += '<a id="ruL_' + x.lv + '"></a>'; } });
          return '<tr><td data-h="대상 취업규칙">' + id + c[0] + '</td><td data-h="개정안">' + c[1] + '</td><td data-h="검토결과">' + verdict(w, full) + (full ? '' : '<button type="button" class="ru-more" data-row="' + all.indexOf(w) + '" aria-expanded="false">자세히</button>') + '</td></tr>' + (full ? box(w) : '');
        }).join('') + '</tbody>';
    }).join('') + '</table>';
  }
  function modeNote(R) { return R.mode === 'title' ? '파일에 조 번호가 문자로 포함되어 있지 않아(자동 번호) 조 제목으로 표시함. 원본에서 조 제목으로 확인을 요함.' : R.mode === 'para' ? '조문 구분이 확인되지 아니하여 문단 순서로 표시함. 취업규칙 해당 여부와 본문 추출 상태의 확인을 요하며, 결과가 부정확할 수 있음.' : ''; }
  var USE = '대상 취업규칙은 원문이며, 개정안은 예시임. 조·항 번호, 인용 조문 번호 및 공란(○○, 00)은 해당 취업규칙에 맞게 수정을 요함. 파란색 밑줄은 신설 또는 변경된 부분임.';
  function limit(R) { return '본 검토결과는 정해진 기준과 취업규칙의 문구를 대조한 것으로, 지적사항이 없다는 것이 적법함을 의미하지 아니함. 상시 근로자 수(5명·10명·30명), 단체협약 및 별도 규정(급여규정, 안전보건관리규정 등)에 따라 결론이 달라질 수 있음. 필수기재사항은 「표준취업규칙(2026. 2., 고용노동부)」 일반 근로자용의 [필수] 항목과 근로기준법 제93조를, 법령 기준은 ' + ymd(R.basis) + ' 현행 법령을 적용함.'; }
  function show(f) {
    var R = f.R, n = { X: 0, U: 0, Q: 0 }, ok = R.must.filter(function (m) { return m.st === '있음'; }), warn = modeNote(R);
    CUR = f; ROWS = (f === EX ? [] : GUIDE.build(own(), R)).concat(rowsOf(R));
    R.find.forEach(function (x) { n[x.lv]++; });
    var cnt = function (g) { return ROWS.filter(function (w) { return w.g === g; }).length; };
    var sum = function (to, k, t, c) { return k ? '<a href="#' + to + '" data-go="' + to + '" class="' + (c || '') + '"><b>' + k + '</b>' + t + '</a>' : '<span><b>0</b>' + t + '</span>'; };
    dlg.innerHTML = '<div class="ru-top"><div><h2 id="ruT">취업규칙 검토결과</h2><div class="ru-dim">' + esc(f.name) + ', ' + (R.mode === 'para' ? '조문 구분 없음' : '조문 ' + R.count + '개') + '</div></div>' + DOWN + '<button type="button" data-send="rules">공유</button><button type="button" data-act="copy">표 복사</button><button type="button" data-act="close">닫기</button></div>' +
      '<div class="ru-body" tabindex="0"><div class="ru-pad">' + (warn ? '<div class="ru-warn">' + esc(warn) + '</div>' : '') + '<div class="ru-warn" id="ruStale" hidden></div>' +
      '<div class="ru-sum' + (cnt('mine') ? ' six' : '') + '">' + (cnt('mine') ? sum('ruG_mine', cnt('mine'), '추가 지침') : '') + sum('ruG_add', cnt('add'), '신설이 필요한 조항') + sum('ruG_fix', cnt('fix'), '개정이 필요한 조항') + sum('ruL_X', n.X, '위법 소지', 'x') + sum('ruL_U', n.U, '개정법 미반영') + sum('ruL_Q', n.Q, '확인 필요') + '</div><p class="ru-dim">' + USE + '</p></div>' +
      table(ROWS, '') +
      '<div class="ru-pad"><details><summary>기재된 필수기재사항 ' + ok.length + '개 보기</summary><ul class="ru-must">' + ok.map(function (m) { return '<li><b>' + esc(m.t) + '</b> <span class="ru-dim">' + esc([stdOf(m), ho93(m)].filter(Boolean).join(', ')) + '</span><div>' + esc(m.at) + '</div></li>'; }).join('') + '</ul></details><p class="ru-dim">' + esc(limit(R)) + '</p></div></div>';
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.ru-body').scrollTop = 0; dlg.querySelector('.ru-body').focus();
    stale(R);
  }
  // 자세히: 누른 줄 바로 아래에 말풍선(이유, 개정 방향, 근거 원문)을 폅니다
  function refs(law, ref) {
    return law.map(function (s) { return '<button type="button" data-law="' + esc(s) + '" aria-expanded="false">' + esc(CHK.lawOf(s).label) + '</button>'; }).join('') +
      ref.map(function (k) { var r = CHK.refOf(k); return r.kind === 's' ? '<span class="ru-ref">' + esc(refName(k)) + '</span>' : '<button type="button" data-ref="' + esc(k) + '"' + (r.kind === 'g' ? '' : ' aria-expanded="false"') + '>' + esc(refName(k)) + '</button>'; }).join('');
  }
  function fold(b) { var r = b.closest('tr').nextElementSibling; if (r && r.className === 'ru-talk') r.remove(); b.setAttribute('aria-expanded', 'false'); b.textContent = '자세히'; }
  function talk(b, w) {
    var was = b.getAttribute('aria-expanded') === 'true', tr = b.closest('tr'), row = document.createElement('tr');
    b.closest('table').querySelectorAll('.ru-more[aria-expanded="true"]').forEach(fold);
    if (was) return;
    row.className = 'ru-talk';
    row.innerHTML = '<td colspan="3"><div class="ru-bub" role="group" tabindex="-1" aria-label="' + esc(nameOf(w)) + ' 검토결과 상세"><button type="button" class="ru-x" data-act="fold" aria-label="상세 닫기">✕</button>' + notes(w).map(function (n) {
      return '<article>' + n.tag + '<h3>' + esc(n.t) + '</h3>' + n.p.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') + (n.fix ? '<p><b>개정 방향</b>' + esc(n.fix) + '</p>' : '') + (n.note ? '<p><b>개정안</b>' + esc(n.note) + '</p>' : '') +
        (n.std.length + n.law.length + n.ref.length ? '<div class="ru-refs"><b>근거</b>' + n.std.map(function (t) { return '<span class="ru-ref">' + esc(t) + '</span>'; }).join('') + refs(n.law, n.ref) + '</div>' : '') + '</article>';
    }).join('') + '</div></td>';
    tr.insertAdjacentElement('afterend', row); b.setAttribute('aria-expanded', 'true'); b.textContent = '접기';
    var bub = row.querySelector('.ru-bub'), x = b.getBoundingClientRect(), y = bub.getBoundingClientRect();
    bub.style.setProperty('--tail', Math.max(18, x.left + x.width / 2 - y.left - 11) + 'px');           // 꼬리가 누른 단추를 가리키도록
    bub.focus({ preventScroll: true }); row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  // 표 안의 단추: 자세히, 말풍선 닫기, 근거 원문
  function press(b, rows) {
    if (b.dataset.row) return talk(b, rows[+b.dataset.row]);
    if (b.dataset.act === 'fold') { b = b.closest('tr').previousElementSibling.querySelector('.ru-more'); fold(b); return b.focus(); }
    if (b.dataset.ref && CHK.refOf(b.dataset.ref).kind === 'g') { closeAll(); return window.NLRC_GUIDES && window.NLRC_GUIDES.search(CHK.refOf(b.dataset.ref).title); }
    if (b.dataset.law || b.dataset.ref) open(b);
  }
  // 기준을 맞춘 날 뒤에 새로 시행된 법령이 있으면 알립니다(법령은 매일 자동으로 갱신됨)
  function stale(R) {
    fetch('laws/index.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
      var ids = Object.keys(CHK.LAW).map(function (k) { return CHK.LAW[k]; }), day = R.basis.replace(/-/g, '');
      var a = d.laws.filter(function (l) { return ids.indexOf(l.id) >= 0 && l.efYd > day; }), el = $('ruStale');
      if (a.length && el) { el.hidden = false; el.textContent = '검토 기준일(' + ymd(R.basis) + ') 이후 시행된 법령이 있음: ' + a.map(function (l) { return l.name; }).join(', ') + '. 해당 법령과 관련된 검토결과는 현행 조문의 확인을 요함.'; }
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
  // ---------- PDF·워드 내려받기와 복사 ----------
  function sheet(f) {
    var R = f.R, w = modeNote(R), st = $('ruStale'), d = new Date(), day = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    return '<h1>취업규칙 검토결과</h1><p>대상: ' + esc(f.name) + '<br>검토일: ' + ymd(day) + ', 법 기준일: ' + ymd(R.basis) + '</p>' + (w ? '<p>' + esc(w) + '</p>' : '') + (st && !st.hidden ? '<p>' + esc(st.textContent) + '</p>' : '') + '<p>' + USE + '</p>' + table(ROWS, 'full') + '<p>' + esc(limit(R)) + '</p>';
  }
  // 파일을 만드는 도구는 처음 내려받을 때만 부릅니다(PDF 는 글꼴까지 약 4MB)
  var TOOL = { pdf: ['rules-pdf.js?v=20261225b', 'NLRC_RULES_PDF', 'PDF'], docx: ['rules-docx.js?v=20261225a', 'NLRC_RULES_DOCX', '워드 파일'] };
  function tool(k) {
    return once(k, function () {
      return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = TOOL[k][0]; s.onload = function () { ok(window[TOOL[k][1]]); }; s.onerror = no; document.head.appendChild(s); });
    });
  }
  // 「공유」(send.js)로 보낼 내용: 요약과 워드 파일
  (window.NLRC_SHARES = window.NLRC_SHARES || {}).rules = function () {
    var f = CUR, h = sheet(f), G = { mine: '추가 지침', add: '신설 필요', fix: '개정 필요' };
    return { title: '취업규칙 검토결과', cite: f.name, always: true, name: ('취업규칙 검토결과_' + f.name.replace(/\.[^.]+$/, '')).normalize('NFC').slice(0, 100) + '.docx',
      text: Object.keys(G).map(function (g) { var a = ROWS.filter(function (w) { return w.g === g; }); return a.length ? '[' + G[g] + ' ' + a.length + '건]\n' + a.map(function (w) { return '- ' + nameOf(w); }).join('\n') : ''; }).filter(Boolean).join('\n\n') + '\n\n이유, 개정안, 근거는 함께 보낸 워드 파일에 있습니다.',
      warn: '검토한 취업규칙의 파일 이름과 조문이 그대로 전달됩니다. 회사 이름 등 알리면 안 되는 내용이 있는지 확인해 주세요.',
      file: function () { return tool('docx').then(function (P) { return P.make(h, '취업규칙 검토결과'); }, function () { throw new Error('워드 파일을 만들지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); }); } };
  };
  function down(f, b, k) {
    var t = b.textContent; b.disabled = true; b.textContent = TOOL[k][2] + ' 만드는 중';
    function end(m, ms) { b.textContent = m; setTimeout(function () { b.disabled = false; b.textContent = t; }, ms); }
    return tool(k).then(function (P) { return P.make(sheet(f), '취업규칙 검토결과'); }).then(function (blob) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = ('취업규칙 검토결과_' + f.name.replace(/\.[^.]+$/, '')).normalize('NFC') + '.' + k;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
      end('내려받았습니다', 2000);
    }, function () { end('만들지 못했습니다', 3000); });
  }
  // 한글·워드에 붙이면 표로 들어가도록 테두리를 글자 모양에 직접 적습니다
  function copy(f) {
    var box = document.createElement('div'); box.innerHTML = sheet(f);
    var text = ['취업규칙 검토결과: ' + f.name, ''];
    var tx = function (e) { return [].map.call(e.querySelectorAll('.ru-jo,.ru-l,.ru-v>*,.ru-bs,.ru-todo>*,.ru-none1,:scope>.ru-dim'), function (x) { return x.textContent; }).join('\n'); };
    box.querySelectorAll('tbody tr').forEach(function (r) {
      if (r.className === 'ru-box') return text.push('■ 검토 상세', [].map.call(r.querySelectorAll('.ru-v>*'), function (x) { return x.textContent; }).join('\n'), '');
      if (r.className) return text.push('[' + r.textContent + ']', '');
      ['대상 취업규칙', '개정안', '검토결과'].forEach(function (h, i) { text.push('■ ' + h, tx(r.cells[i])); });
    });
    text.push(limit(f.R));
    box.querySelectorAll('table').forEach(function (t) { t.setAttribute('border', '1'); t.style.cssText = 'border-collapse:collapse;width:100%'; });
    box.querySelectorAll('td,th').forEach(function (c) { c.style.cssText = 'border:1px solid #999;padding:5px;vertical-align:top;font-size:10pt'; });
    box.querySelectorAll('u').forEach(function (u) { u.style.color = '#1450c8'; });
    var t = text.join('\n'), h = box.innerHTML;
    if (window.ClipboardItem && navigator.clipboard.write) return navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([h], { type: 'text/html' }), 'text/plain': new Blob([t], { type: 'text/plain' }) })]);
    return navigator.clipboard.writeText(t);
  }
  function closeAll() { if (dlg.open) dlg.close(); }
  dlg.addEventListener('click', function (e) {
    if (e.target === dlg) return dlg.close();                 // 바깥을 누르면 닫힘
    var g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); return $(g.dataset.go).scrollIntoView({ block: 'start' }); }
    var b = e.target.closest('button'); if (!b) return;
    if (b.closest('.ru-tb')) return press(b, ROWS);
    if (b.dataset.act === 'close') return dlg.close();
    if (TOOL[b.dataset.act]) return down(CUR, b, b.dataset.act);
    if (b.dataset.act === 'copy') {
      copy(CUR).then(function () { b.textContent = '복사했습니다'; }, function () { b.textContent = '복사하지 못했습니다'; });
      setTimeout(function () { b.textContent = '표 복사'; }, 2000);
    }
  });
  window.NLRC_RULES = { docx: function () { return tool('docx'); }, show: function (on) { w.style.display = on ? 'block' : 'none'; if (!on) { closeAll(); return; } if (!$('ruForm')) draw(); } };
})();
