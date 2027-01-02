/* 업로드 실적, 읽기·다운로드 요청의 승인 창과 내역, 회원사 규정 올리기.
 * 실적의 인정과 사용, 승인, 1회 내려받기는 모두 구글 쪽(tools/member/Point.gs, Opinion.gs)에서 확인합니다. 이 파일은 보여 주기만 합니다.
 * opinions.js, share.js, forms.js, news.js, stats.js 가 window.NLRC_POINT 를 씁니다. 구글 코드가 옛 버전이면(me().point 가 없으면) 아무것도 나오지 않습니다. */
(function () {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var M = function () { return window.NLRC_MEMBER; }, POLL = 30000, FAST = 10000, D = null;      // D: 내 업로드 실적(구글이 알려 준 값)
  var on = function () { var m = M() && M().me(); return !!(m && m.point); }, at = function (s) { return s ? +s.slice(5, 7) + '. ' + +s.slice(8, 10) + '. ' + s.slice(11, 16) : ''; };
  function call(o, adm) { return M().point(o, adm); }
  function why(e) { return /알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 쓸 수 있습니다.' : e.message; }
  var SAID = { dup: '전에 올린 파일과 같아 업로드 실적에는 들어가지 않습니다.' };

  // 그 활동에 주는 것. 시스템 관리자가 정한 값이고, 끈 것은 빠집니다
  function gives(k) { var m = M().me(), n = m && m.give && m.give[k], x = m && m.lv && m.lv.per && m.lv.per[k]; return [n ? '업로드 실적 ' + n + '건' : '', x ? '경험치 ' + x : ''].filter(Boolean).join(', '); }
  function said(t, k) { return t === 'done' ? gives(k) ? '바로 인정되었습니다(' + gives(k) + ').' : '' : t !== 'wait' ? SAID[t] || '' : gives(k) ? '관리자가 확인하면 인정됩니다(' + gives(k) + ').' : ''; }

  /* ---------- 내 업로드 실적 ---------- */
  function me() { return call({ act: 'me' }).then(function (d) { D = d; M().grow(d); document.querySelectorAll('[data-ptbal]').forEach(function (b) { b.textContent = d.bal + '건'; }); return d; }); }
  function chip(bal) { return on() ? '<button type="button" class="pt-chip" data-pt="me" title="내역 보기"><i aria-hidden="true">↑</i>내 업로드 실적 <b data-ptbal>' + (bal === undefined ? D ? D.bal + '건' : '…' : bal + '건') + '</b></button>' : ''; }
  function kn(k) { return esc({ '자료': '업무자료 올림', '규정': '회원사 규정 올림', '의견서': '의견서 올림', '답변': '공개 댓글', '조언': '비공개 댓글', '질문': '질문', '읽기': '의견서 읽음', '다운로드': '의견서 받음', '지급': '부여' }[k] || k); }      // 시트에 적힌 구분을 화면의 말로
  function st(x) { return '<em class="pt-st ' + ({ '대기': 'w', '완료': 'g', '승인': 'g', '사용': 'g' }[x] || 'r') + '">' + ({ '대기': '확인 대기' }[x] || x) + '</em>'; }
  function info() {
    var d = M().dialog('내 업로드 실적', '<div class="pt-me">불러오는 중입니다.</div>'); d.classList.add('pt-dlg');
    me().then(function (r) {
      d.querySelector('.pt-me').innerHTML = '<div class="pt-bal">남은 실적 <b>' + r.bal + '건</b></div><table class="pt-rule"><tbody><tr><th>인정 기준</th><td>' + (Object.keys(r.give).filter(function (k) { return r.give[k]; }).map(function (k) { return (window.NLRC_LEVEL.names[k] || k) + ' ' + r.give[k] + '건'; }).join(', ') || '지금은 인정하는 활동이 없습니다.') + (r.day && (r.give['답변'] || r.give['조언'] || r.give['질문']) ? ' <small>(질문과 댓글은 각각 하루 최대 ' + r.day + '건까지)</small>' : '') + '</td></tr><tr><th>의견서 열람 기준</th><td>읽기 ' + (r.cost[0] ? r.cost[0] + '건' : '제한 없음') + ', 다운로드 ' + (r.cost[1] ? r.cost[1] + '건' : '제한 없음') + ' <small>(의견서마다 다를 수 있음)</small></td></tr></tbody></table><p class="mb-note">의견서와 댓글은 올리면 바로, 업무자료는 공개되면, 회원사 규정은 관리자가 확인하면 인정됩니다. 의견서는 작성자와 상관없이 올린 사람의 실적이 되고, 같은 파일은 한 번만 인정됩니다. 올린 의견서나 댓글을 지우면 그 실적도 빠집니다. 한 번 읽거나 받은 의견서는 다시 열어도 실적이 줄지 않습니다. 실적이 모자라면 읽기나 다운로드를 요청할 수 있습니다. 읽기 요청은 소속팀의 팀장·선임팀장에게, 다운로드 요청은 관리자에게 갑니다.</p>' +
        '<h4>내역</h4>' + (r.log.length ? '<ul class="pt-log">' + r.log.map(function (x) { return '<li><span><b>' + kn(x.kind) + '</b> ' + esc(x.what) + '<small>' + at(x.at) + '</small></span>' + (x.st === '완료' ? '' : st(x.st)) + '<strong class="' + (x.st === '완료' ? x.pt < 0 ? 'm' : 'p' : 'z') + '">' + (x.pt > 0 ? '+' : '') + x.pt + '건</strong></li>'; }).join('') + '</ul>' : '<p class="mb-note">아직 내역이 없습니다.</p>') +
        (r.asks.length ? '<h4>읽기·다운로드 요청</h4><ul class="pt-log">' + r.asks.map(function (x) { return '<li><span><b>' + kindOf(x) + '</b> ' + esc(x.what) + '<small>' + at(x.at) + (x.by ? ', ' + esc(x.by) + ' 님 처리' : '') + '</small></span>' + st(x.st === '사용' ? '받음' : x.st).replace('확인 대기', '승인 대기').replace('pt-st r">받음', 'pt-st g">받음') + '</li>'; }).join('') + '</ul>' : '');
    }, function (e) { d.querySelector('.pt-me').textContent = why(e); });
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-pt=me]')) info(); });
  // 「내 정보」 안의 실적 집계와 최근 1달 취득내역(member.js 가 부름)
  function mine(el) {
    if (!on()) return; el.innerHTML = '<section class="lv-box pt-mine"><p class="mb-note">실적을 불러오는 중입니다.</p></section>';
    call({ act: 'mine' }).then(function (r) {
      var K = {}, sum = { n: 0, pt: 0, exp: 0 }, X = r.exp !== null, dot = function (n) { return Math.round(n * 10) / 10; }, sg = function (n) { return (n > 0 ? '+' : '') + n; };
      r.got.forEach(function (x) { if (x.st !== '완료') return; var k = K[x.kind] = K[x.kind] || { n: 0, pt: 0, exp: 0 }; [k, sum].forEach(function (o) { o.n++; o.pt += x.pt; o.exp += x.exp; }); });
      var tr = function (t, o) { return '<tr><th scope="row">' + t + '</th><td>' + o.n + '회</td><td>' + o.pt + '건</td>' + (X ? '<td>' + dot(o.exp) + '</td>' : '') + '</tr>'; }, day = function (s) { return +s.slice(0, 4) + '. ' + +s.slice(5, 7) + '. ' + +s.slice(8, 10) + '.'; };
      el.innerHTML = '<section class="lv-box pt-mine"><div class="pt-now"><span>현재 업로드 실적</span><b>' + r.bal + '건</b></div><dl><div><dt>활동으로 인정</dt><dd>' + r.earn + '건</dd></div><div><dt>읽기·다운로드에 사용</dt><dd>' + r.used + '건</dd></div>' + (r.adj ? '<div><dt>관리자 부여·회수</dt><dd>' + sg(r.adj) + '건</dd></div>' : '') + (r.wait ? '<div><dt>확인 대기</dt><dd>' + r.wait + '건</dd></div>' : '') + '</dl>' +
        '<details><summary>최근 1달 취득내역 보기(실적 ' + sum.pt + '건' + (X ? ', 경험치 ' + dot(sum.exp) : '') + ')</summary><p class="mb-note">' + day(r.from) + '부터 오늘까지입니다.' + (X ? ' 경험치는 지금 기준으로 계산합니다.' : '') + '</p>' + ((r.cuts || []).length ? '<p class="lv-cut">' + r.cuts.map(function (c) { return +c.at.slice(5, 7) + '월 1일에 매월 감소로 경험치 ' + c.exp; }).join('<br>') + '</p>' : '') + (r.got.length ?
          (sum.n ? '<table class="pt-sum"><thead><tr><th>활동</th><th>횟수</th><th>실적</th>' + (X ? '<th>경험치</th>' : '') + '</tr></thead><tbody>' + Object.keys(K).map(function (k) { return tr(kn(k), K[k]); }).join('') + tr('합계', sum) + '</tbody></table>' : '') +
          '<ul class="pt-log">' + r.got.map(function (x) { var w = x.st !== '완료'; return '<li><span><b>' + kn(x.kind) + '</b> ' + esc(x.what) + '<small>' + at(x.at) + '</small></span>' + (w ? st(x.st) : '') + '<strong class="' + (w ? 'z' : 'p') + '">' + sg(x.pt) + '건' + (x.exp ? '<small>경험치 ' + sg(x.exp) + '</small>' : '') + '</strong></li>'; }).join('') + '</ul>' : '<p class="mb-note">최근 1달 동안 취득한 내역이 없습니다.</p>') + '</details></section>';
    }, function (e) { el.innerHTML = '<section class="lv-box pt-mine"><p class="mb-note">' + esc(/알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 실적 집계와 취득내역이 나옵니다.' : e.message) + '</p></section>'; });
  }

  /* ---------- 승인 창(관리자와 시스템 관리자) ---------- */
  var MGR = false, pop = null, LATER = {}, timer = null, busy = false, seen = null;
  function toast(t) { var e = document.getElementById('ptSay'); if (!e) { e = document.createElement('div'); e.id = 'ptSay'; e.setAttribute('role', 'status'); document.body.appendChild(e); } e.textContent = t; e.className = 'on'; if (e.showPopover) { e.popover = 'manual'; try { e.hidePopover(); } catch (x) { } e.showPopover(); } clearTimeout(e.t); e.t = setTimeout(function () { e.className = ''; if (e.hidePopover) try { e.hidePopover(); } catch (x) { } }, 5000); }
  function next() { clearTimeout(timer); timer = setTimeout(check, pop ? FAST : POLL); }
  function check() {
    if (!MGR) return; if (document.hidden || busy) return next();
    call({ act: 'asks' }).then(take, function (e) { if (e.code === 'perm' || e.code === 'login') { MGR = false; shut(); } }).then(next);
  }
  function take(d) {
    if (busy) return;
    var A = d.asks, W = A.filter(function (x) { return x.st === '대기'; }).reverse();
    if (seen && !W.some(function (x) { return x.id === seen; })) { var x = A.filter(function (y) { return y.id === seen; })[0]; shut(); toast(x && x.by ? x.by + ' 님이 먼저 ' + (x.st === '거부' ? '거부' : '승인') + '했습니다.' : '처리가 끝난 요청입니다.'); }
    W = W.filter(function (x) { return !LATER[x.id]; }); if (W.length) show(W[0], W.length); else shut();
    document.dispatchEvent(new CustomEvent('nlrc-asks', { detail: d }));
  }
  function shut() { seen = null; if (pop) { pop.close(); pop.remove(); pop = null; } }
  function show(x, n) {
    if (seen === x.id) { pop.querySelector('.n').textContent = n > 1 ? '외 ' + (n - 1) + '건' : ''; return; } shut(); seen = x.id;
    pop = document.createElement('dialog'); pop.className = 'pt-ask'; pop.setAttribute('data-private', ''); pop.setAttribute('aria-labelledby', 'ptAT');
    pop.innerHTML = '<h3 id="ptAT">의견서 ' + kindOf(x) + ' 요청 <small class="n">' + (n > 1 ? '외 ' + (n - 1) + '건' : '') + '</small></h3><dl><div><dt>요청한 사람</dt><dd><b>' + esc(x.who) + '</b>' + (x.team ? ' <small>' + esc(x.team) + '</small>' : '') + '</dd></div><div><dt>의견서</dt><dd>' + esc(x.what) + '</dd></div><div><dt>사유</dt><dd>' + esc(x.why || '적지 않음') + '</dd></div><div><dt>요청 시각</dt><dd>' + at(x.at) + '</dd></div></dl><p>' + (x.kind === '읽기' ? '승인하면 이 의견서의 본문을 화면에서 읽을 수 있습니다. 원본은 내려받을 수 없습니다.' : '승인하면 받은 사람과 시각이 찍힌 PDF로 한 번 내려받을 수 있습니다.') + '</p><div class="sh-msg" role="status"></div><div class="b"><button type="button" data-y="">나중에</button><button type="button" data-y="거부" class="no">거부</button><button type="button" data-y="승인" class="primary">승인</button></div>';
    pop.addEventListener('cancel', function () { LATER[x.id] = 1; seen = null; });
    pop.addEventListener('click', function (e) {
      var b = e.target.closest('[data-y]'); if (!b || busy) return; if (!b.dataset.y) { LATER[x.id] = 1; shut(); return next(); }
      busy = true; pop.querySelectorAll('button').forEach(function (i) { i.disabled = true; });
      call({ act: 'decide', id: x.id, to: b.dataset.y, from: '대기' }).then(function (d) { busy = false; shut(); toast(x.who + ' 님의 요청을 ' + b.dataset.y + '했습니다.'); take(d); next(); }, function (r) {
        busy = false; if (r.code === 'done') { shut(); toast(r.message); return check(); }
        pop.querySelector('.sh-msg').textContent = r.message; pop.querySelectorAll('button').forEach(function (i) { i.disabled = false; });
      });
    });
    document.body.appendChild(pop); pop.showModal(); next();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && MGR) check(); });

  /* ---------- 승인 관리와 내역(관리자 창과 시스템 관리 창에서 함께 씀) ---------- */
  function kindOf(x) { return x.kind === '읽기' ? '열람' : '다운로드'; }
  function asks(el) {
    el.setAttribute('data-private', ''); el.innerHTML = '<h4>의견서 승인</h4><div class="st-sum"><span class="pt-kd">열람을 승인하면 그 회원이 본문을 화면에서 읽을 수 있고, 다운로드를 승인하면 받은 사람과 시각이 찍힌 PDF로 한 번 내려받을 수 있습니다.</span> 관리자 가운데 먼저 처리한 사람의 결정이 적용됩니다.<span class="pt-top" hidden> 시스템 관리자의 결정이 가장 우선하고, 시스템 관리자가 처리한 요청은 다른 관리자의 창에 나오지 않습니다.</span></div><div class="st-err" role="status">불러오는 중입니다.</div><div class="pt-wait"></div><h4>처리 내역</h4><div class="st-pane pt-his"></div>';
    var say = function (t, ok) { var m = el.querySelector('.st-err'); m.textContent = t; m.classList.toggle('ok', !!ok); }, L = [];
    var btn = function (x, to, t, c) { return '<button type="button" data-id="' + esc(x.id) + '" data-to="' + to + '" class="' + (c || '') + '">' + t + '</button>'; };
    function draw(d) {
      var can = function (x) { return d.top || !x.top; }; L = d.asks; el.querySelector('.pt-top').hidden = !d.top; var K = d.kinds || []; if (K.length === 1) el.querySelector('.pt-kd').textContent = K[0] === '읽기' ? (d.team ? '「' + d.team + '」 회원의 ' : '') + '열람 승인을 맡고 있습니다. 승인하면 그 회원이 본문을 화면에서 읽을 수 있습니다. 다운로드 요청은 나오지 않습니다.' : '다운로드 승인을 맡고 있습니다. 승인하면 받은 사람과 시각이 찍힌 PDF로 한 번 내려받을 수 있습니다. 열람 요청은 그 회원 팀의 팀장·선임팀장에게 가고, 승인할 팀장·선임팀장이 없을 때만 여기에 나옵니다.'; else if (d.team) el.querySelector('.pt-kd').textContent = '「' + d.team + '」 회원의 열람 승인과 모든 회원의 다운로드 승인을 맡고 있습니다.'; var W = L.filter(function (x) { return x.st === '대기'; }).reverse(), H = L.filter(function (x) { return x.st !== '대기'; });
      el.querySelector('.pt-wait').innerHTML = W.length ? W.map(function (x) { return '<div class="pt-card"><div><b>' + esc(x.who) + '</b> <small>' + esc([x.team, at(x.at)].filter(Boolean).join(', ')) + '</small><p><em class="pt-k">' + kindOf(x) + '</em> ' + esc(x.what) + '</p><small>사유: ' + esc(x.why || '적지 않음') + '</small></div>' + btn(x, '거부', '거부') + btn(x, '승인', '승인', 'primary') + '</div>'; }).join('') : '<p class="st-note">승인을 기다리는 요청이 없습니다.</p>';
      el.querySelector('.pt-his').innerHTML = H.length ? '<table class="st-days st-wide"><thead><tr><th>요청</th><th>회원</th><th>종류</th><th>의견서와 사유</th><th>결과</th><th>처리</th><th>내려받은 때</th><th></th></tr></thead><tbody>' + H.map(function (x) {
        return '<tr><td>' + at(x.at) + '</td><td>' + esc(x.who || '탈퇴한 회원') + '</td><td>' + kindOf(x) + '</td><td class="t">' + esc(x.what) + (x.why ? '<br><small>' + esc(x.why) + '</small>' : '') + '</td><td>' + st(x.st === '사용' ? '승인' : x.st) + '</td><td>' + (x.by ? esc(x.by) + (x.top ? ' <small>(시스템 관리자)</small>' : '') + '<br><small>' + at(x.done) + '</small>' : '-') + '</td><td>' + (x.used ? at(x.used) : x.st === '승인' && x.kind !== '읽기' ? '아직 받지 않음' : '-') + '</td><td>' + (!can(x) ? '' : x.st === '승인' ? btn(x, '거부', '승인 취소') : x.st === '거부' ? btn(x, '승인', '승인으로 변경') : '') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="st-note">아직 처리한 요청이 없습니다.</p>';
    }
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-to]'); if (!b) return; var x = L.filter(function (y) { return y.id === b.dataset.id; })[0]; el.querySelectorAll('button').forEach(function (i) { i.disabled = true; }); say('처리하는 중입니다.', true);
      call({ act: 'decide', id: x.id, to: b.dataset.to, from: x.st }).then(function (d) { draw(d); say(x.who + ' 님의 요청을 ' + b.dataset.to + '했습니다.', true); }, function (r) { say(why(r)); call({ act: 'asks' }).then(draw, function () { el.querySelectorAll('button').forEach(function (i) { i.disabled = false; }); }); });
    });
    var live = function (e) { if (!el.isConnected) return document.removeEventListener('nlrc-asks', live); if (!el.querySelector('button:disabled')) draw(e.detail); }; document.addEventListener('nlrc-asks', live);
    call({ act: 'asks' }).then(function (d) { draw(d); say(''); }, function (e) { say(why(e)); });
  }

  /* ---------- 열람 기준과 의견서별 공개(관리자 창과 시스템 관리자 창에서 함께 씀) ---------- */
  var COLS = ['공개 여부', '읽기', '다운로드', '읽기', '다운로드'];
  function rates(el) {
    el.setAttribute('data-private', ''); el.innerHTML = '<h4>의견서 열람 기준</h4><div class="st-sum pt-say"></div><div class="st-err" role="status">불러오는 중입니다.</div><div class="pt-rt"></div>';
    var say = function (t, ok) { var m = el.querySelector('.st-err'); m.textContent = t; m.classList.toggle('ok', !!ok); }, D = null, q = '', box = el.querySelector('.pt-rt');
    var cell = function (x, i) {
      var v = x.own[i], lk = x.lock[i], b = x.base[i], lab = (i > 2 ? '팀장·선임팀장 ' : i ? '일반 회원 ' : '') + COLS[i];
      if (!i) return '<select data-i="0" aria-label="' + lab + '"' + (lk ? ' disabled title="바꿀 수 없습니다"' : '') + '>' + [['', '따로 정하지 않음(' + (b === 'N' ? '비공개' : '공개') + ')'], ['Y', '공개'], ['N', '비공개']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === (lk ? '' : v) ? ' selected' : '') + '>' + (lk && !o[0] ? (b === 'N' ? '비공개' : '공개') + '(고정)' : o[1]) + '</option>'; }).join('') + '</select>';
      return '<input type="number" min="0" max="1000" step="0.5" data-i="' + i + '" aria-label="' + lab + '" placeholder="' + b + '" value="' + (lk ? '' : v) + '"' + (lk ? ' disabled title="바꿀 수 없습니다"' : '') + '>';
    };
    var H = '<tr><th rowspan="2">의견서</th><th rowspan="2">공개 여부</th><th colspan="2">일반 회원</th><th colspan="2">팀장·선임팀장</th></tr><tr><th>읽기</th><th>다운로드</th><th>읽기</th><th>다운로드</th></tr>';
    function rows() {
      var k = q.replace(/\s/g, ''), L = D.docs.filter(function (x) { return (x.title + x.top.join('')).replace(/\s/g, '').indexOf(k) >= 0; });
      box.querySelector('tbody.l').innerHTML = L.slice(0, 200).map(function (x) { return '<tr data-id="' + esc(x.id) + '"' + (x.own.some(function (v) { return v !== ''; }) || x.lock.some(Boolean) ? ' class="on"' : '') + '><td class="t">' + esc(x.title) + '<small>' + esc(x.day || '') + '</small></td>' + COLS.map(function (c, i) { return '<td>' + cell(x, i) + '</td>'; }).join('') + '</tr>'; }).join('') || '<tr><td colspan="6">' + (D.docs.length ? '맞는 의견서가 없습니다.' : '올린 의견서가 없습니다.') + '</td></tr>';
    }
    function draw(d) {
      D = d; el.querySelector('.pt-say').textContent = d.grp ? '의견서마다 공개 여부와 소비 실적을 따로 정합니다. 개인별로 정한 소비 실적이 있는 회원에게는 그 값이 먼저 쓰입니다.' : d.top ? '여기서 정한 값이 언제나 우선합니다. 비워 두면 관리자가 전에 정한 값이나 기준을 따릅니다.' : '비워 두면 기준을 따릅니다. 잠긴 칸은 바꿀 수 없습니다.';
      box.innerHTML = d.grp ? '<div class="pt-base"><b>기본 소비 실적(건)</b>' + d.grp.map(function (g) { return '<span>' + esc(g.name) + ' <small>읽기 ' + g.cost[0] + ', 다운로드 ' + g.cost[1] + '</small></span>'; }).join('') + '<small>기본값은 「시스템 코딩」의 「권한 조정」에서 직급·직책별, 개인별로 정합니다. 아래에서는 의견서마다 다르게 할 것만 적습니다. 비워 두면 기본값(흐린 숫자)입니다.</small></div>' : '<div class="pt-base" data-id="*"><b>필요한 실적(건)</b>' + [['일반 회원', 1], ['팀장·선임팀장', 3]].map(function (g) { return '<fieldset><legend>' + g[0] + '</legend><label>읽기 ' + cell(d.all, g[1]) + '</label><label>다운로드 ' + cell(d.all, g[1] + 1) + '</label></fieldset>'; }).join('') + '<small>0건이면 실적 없이 볼 수 있습니다. 흐린 숫자가 지금 쓰이는 값입니다. 칸을 바꾸면 바로 저장됩니다.</small></div>'; box.innerHTML +=
        '<input type="search" class="pt-q" placeholder="의견서 제목이나 목차 찾기" aria-label="의견서 찾기" value="' + esc(q) + '"><div class="st-pane"><table class="st-days st-wide"><thead>' + H + '</thead><tbody class="l"></tbody></table></div><p class="st-note">비공개로 정하면 업로드 실적이나 승인으로 보는 회원의 목록에서 사라지고, 이미 읽거나 받은 회원도 볼 수 없습니다. 올린 본인과 검색이 허용된 회원에게는 그대로 보입니다.</p>';
      rows();
    }
    box.addEventListener('input', function (e) { if (e.target.matches('.pt-q')) { q = e.target.value; rows(); } });
    box.addEventListener('change', function (e) {
      var t = e.target, w = t.closest('[data-id]'); if (!w || !t.dataset.i) return; if (t.validity && !t.validity.valid) return say('실적은 0건부터 1000건까지 0.5건 단위로 적어 주세요.');
      var id = w.dataset.id, x = id === '*' ? D.all : D.docs.filter(function (y) { return y.id === id; })[0], v = x.own.slice(); v[+t.dataset.i] = t.value;
      var top = el.querySelector('.st-pane').scrollTop, i = t.dataset.i; box.querySelectorAll('input,select').forEach(function (b) { b.disabled = true; }); say('저장하는 중입니다.', true);
      call({ act: 'rateset', id: id, v: v }).then(function (d) { draw(d); say('저장했습니다.', true); }, function (r) { draw(D); say(why(r)); }).then(function () { el.querySelector('.st-pane').scrollTop = top; var f = [].filter.call(box.querySelectorAll('[data-id]'), function (y) { return y.dataset.id === id; })[0]; f = f && f.querySelector('[data-i="' + i + '"]'); if (f) f.focus({ preventScroll: true }); });
    });
    call({ act: 'rates' }).then(function (d) { draw(d); say(''); }, function (e) { say(why(e)); });
  }

  /* ---------- 시스템 관리자: 업로드 실적 ---------- */
  var SELL = { all: '모든 회원', see: '의견서 검색이 허용된 회원만', off: '받지 않음' };
  function admin(el) {
    el.setAttribute('data-private', ''); var L = null;
    var say = function (t, ok) { var m = el.querySelector('.st-err'); if (m) { m.textContent = t; m.classList.toggle('ok', !!ok); } };
    function login(t) {
      el.innerHTML = '<h4>업로드 실적</h4><form class="mb-al"><input type="password" autocomplete="off" aria-label="회원 관리 비밀번호" placeholder="회원 관리 비밀번호"><button type="submit">열기</button></form><div class="st-err" role="status">' + esc(t || '') + '</div>';
      el.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); say('불러오는 중입니다.', true); M().point({ act: 'adm' }, true, el.querySelector('input').value).then(draw, function (x) { say(why(x)); }); });
    }
    function act(o, done) { el.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); say('처리하는 중입니다.', true); return call(o, true).then(function (d) { draw(d); say(done, true); }, function (e) { if (e.code === 'auth') return login(e.message); el.querySelectorAll('button').forEach(function (b) { b.disabled = false; }); say(why(e)); }); }
    // 활동마다 실적과 경험치를 켜고 끄고 수치를 정하는 표
    function table(A, day) {
      var one = function (k, f, on, max, step, unit) { var t = window.NLRC_LEVEL.names[k] + ' ' + (f === 'p' ? '실적' : '경험치'), v = A[k]; return '<td><span class="pt-v"><label><input type="checkbox" data-k="' + k + '" data-f="' + on + '"' + (v[on] ? ' checked' : '') + ' aria-label="' + t + ' 인정"> 인정</label><input type="number" data-k="' + k + '" data-f="' + f + '" min="' + step + '" max="' + max + '" step="' + step + '" required value="' + v[f] + '"' + (v[on] ? '' : ' disabled') + ' aria-label="' + t + '">' + unit + '</span></td>'; };
      return '<table class="st-days st-wide"><thead><tr><th>활동</th><th>업로드 실적</th><th>경험치</th></tr></thead><tbody>' + Object.keys(A).map(function (k) { return '<tr><th scope="row">' + esc(window.NLRC_LEVEL.names[k] || k) + '<small>' + (/^(의견서|답변|조언|질문)$/.test(k) ? '바로 인정' : '확인한 뒤 인정') + '</small></th>' + one(k, 'p', 'po', 1000, .5, '건') + one(k, 'x', 'xo', 1000, 1, '') + '</tr>'; }).join('') + '</tbody></table><div class="pt-v"><label>질문과 댓글에 하루에 인정하는 한도(각각) <input type="number" name="day" min="0.5" max="1000" step="0.5" required value="' + day + '">건</label></div>';
    }
    // 계급마다 필요한 경험치와 매월 1일에 줄이는 기준
    function steps(S) {
      var i = 0; return '<table class="st-days st-wide"><thead><tr><th>계급</th><th>IV</th><th>III</th><th>II</th><th>I</th></tr></thead><tbody>' + window.NLRC_LEVEL.tiers.map(function (t) {
        var h = ''; for (var k = 0; k < t[1]; k++, i++) h += '<td' + (t[1] === 1 ? ' colspan="4" class="one"' : '') + '><input type="number" min="' + (i ? 1 : 0) + '" max="9999999" step="1" required value="' + S[i] + '"' + (i ? '' : ' readonly') + ' aria-label="' + window.NLRC_LEVEL.name(i + 1) + ' 필요 경험치"></td>'; return '<tr><th scope="row">' + t[0] + '</th>' + h + '</tr>';
      }).join('') + '</tbody></table>';
    }
    function lvForm(d) {
      var c = d.cut, by = function (x) { return x.n ? x.n + (x.how === 'fix' ? '씩' : '%씩') + ' 줄임' : '줄이지 않음'; }, day = +d.cutDay.slice(5, 7) + '월 1일';
      return '<h4>계급별 필요 경험치와 매월 감소</h4><div class="st-sum">처음부터 모은 경험치가 적은 수에 이르면 그 계급이 됩니다. 저장하면 모든 회원의 계급이 새 기준으로 바로 다시 정해집니다.</div><form class="pt-step"><div class="pt-mul">지금 적힌 값을 <button type="button" data-mul="2">2배로</button><button type="button" data-mul="3">3배로</button><button type="button" data-mul="5">5배로</button><button type="button" data-mul="0">처음 값으로</button></div><div class="t">' + steps(d.step) + '</div>' +
        '<fieldset><legend>매월 경험치 감소</legend><label><input type="checkbox" name="on"' + (c.n ? ' checked' : '') + '> 매월 1일에 경험치를 줄임</label><span class="pt-v"><select name="how" aria-label="줄이는 방식"><option value="rate"' + (c.how !== 'fix' ? ' selected' : '') + '>그때 경험치의 비율(%)</option><option value="fix"' + (c.how === 'fix' ? ' selected' : '') + '>정한 수만큼</option></select><input type="number" name="n" min="1" max="10000" step="1" value="' + (c.n || 10) + '" aria-label="줄이는 수치"></span><small>바꾼 기준은 다음 달 1일(' + day + ')부터 적용되고, 지난 달에 이미 줄어든 경험치는 그대로 둡니다. 이번 달 기준: ' + by(d.cutNow) + ', ' + day + '부터: ' + by(c) + '.</small></fieldset><div class="b"><button type="submit" class="primary">저장</button></div></form>';
    }
    function gone(x) { return x.doc ? '<button type="button" class="no" data-a="admdel" data-id="' + esc(x.id) + '">의견서 삭제</button>' : ''; }
    function draw(d) {
      L = d; var W = d.log.filter(function (x) { return x.st === '대기'; }), H = d.log.filter(function (x) { return x.st !== '대기'; });
      el.innerHTML = '<h4>업로드 실적</h4><form class="pt-set"><label>업로드 실적이나 요청으로 읽고 받을 수 있는 회원 <select name="sell">' + Object.keys(SELL).map(function (k) { return '<option value="' + k + '"' + (k === d.sell ? ' selected' : '') + '>' + SELL[k] + '</option>'; }).join('') + '</select></label><button type="submit">저장</button></form><div class="st-err" role="status"></div>' +
        (d.acts ? '<h4>활동별 실적과 경험치</h4><div class="st-sum">실적은 저장한 뒤의 활동부터 바뀐 값으로 인정됩니다. 경험치는 지난 활동에도 바로 적용되어 회원의 레벨이 달라질 수 있습니다. 질문과 댓글은 실적과 경험치를 모두 꺼 둔 동안 쓴 것은 나중에 켜도 인정되지 않습니다.</div><form class="pt-exp"><div class="t">' + table(d.acts, d.day) + '</div><div class="b"><button type="submit" class="primary">저장</button><button type="button" data-a="base">처음 값으로</button></div></form>' : '') + (d.step ? lvForm(d) : '') +
        '<h4>실적 확인 ' + W.length + '건' + (W.length > 1 ? ' <button type="button" data-a="all">모두 확인</button>' : '') + '</h4><div class="st-sum">확인하면 업로드 실적으로 인정됩니다. 의견서는 올리는 즉시 인정되고 글자를 읽지 못한 파일만 여기에 나옵니다. 업무자료는 공개하면 저절로 인정됩니다.</div>' + (W.length ? W.slice(0, 200).map(function (x) { return '<div class="pt-card"><div><b>' + esc(x.who) + '</b> <small>' + esc(x.kind) + ', ' + at(x.at) + '</small><p>' + esc(x.what) + '</p></div><strong class="p">+' + x.pt + '건</strong>' + (x.file ? '<button type="button" data-a="file" data-id="' + esc(x.id) + '">파일 받기</button>' : '') + gone(x) + '<button type="button" data-a="admno" data-id="' + esc(x.id) + '">반려</button><button type="button" data-a="admok" data-id="' + esc(x.id) + '" class="primary">확인</button></div>'; }).join('') : '<p class="st-note">확인할 것이 없습니다.</p>') +
        '<h4>회원별 실적</h4><div class="pt-mem">' + d.members.filter(function (x) { return x.bal; }).sort(function (a, b) { return b.bal - a.bal; }).map(function (x) { return '<span>' + esc(x.name) + ' <b>' + x.bal + '건</b></span>'; }).join('') + '</div><h4>실적 부여·회수</h4><div class="st-sum">부여하거나 회수한 내역과 이유는 그 회원의 「내 업로드 실적」에도 보입니다.</div><form class="pt-adj"><select name="no" required aria-label="회원"><option value="">회원 선택</option>' + d.members.map(function (x) { return '<option value="' + esc(x.no) + '">' + esc(x.name + ' (' + x.id + ') 실적 ' + x.bal + '건') + '</option>'; }).join('') + '</select><input name="n" type="number" min="0.5" max="1000" step="0.5" required placeholder="실적(건)" aria-label="실적(건)"><input name="memo" maxlength="100" placeholder="이유" aria-label="이유"><button type="submit" value="1">부여</button><button type="submit" value="-1">회수</button></form>' +
        '<h4>전체 내역</h4><div class="st-pane"><table class="st-days st-wide"><thead><tr><th>시각</th><th>회원</th><th>구분</th><th>내용</th><th>실적</th><th>상태</th><th></th></tr></thead><tbody>' + (H.map(function (x) { return '<tr><td>' + at(x.at) + '</td><td>' + esc(x.who || '탈퇴한 회원') + '</td><td>' + kn(x.kind) + '</td><td class="t">' + esc(x.what) + '</td><td>' + (x.pt > 0 ? '+' : '') + x.pt + '건</td><td>' + st(x.st) + '</td><td>' + (x.st === '완료' && x.pt >= 0 && x.kind !== '지급' ? '<button type="button" data-a="admno" data-id="' + esc(x.id) + '">인정 취소</button>' : '') + gone(x) + '</td></tr>'; }).join('') || '<tr><td colspan="7">아직 내역이 없습니다.</td></tr>') + '</tbody></table></div>';
      el.querySelector('.pt-set').addEventListener('submit', function (e) { e.preventDefault(); act({ act: 'admset', sell: this.sell.value }, '저장했습니다.'); });
      if (d.acts) {
        var F = el.querySelector('.pt-exp');
        F.addEventListener('change', function (e) { var c = e.target; if (c.type === 'checkbox') F.querySelector('[type=number][data-k="' + c.dataset.k + '"][data-f="' + c.dataset.f.charAt(0) + '"]').disabled = !c.checked; });
        F.addEventListener('submit', function (e) { e.preventDefault(); var v = {}; F.querySelectorAll('[data-k]').forEach(function (i) { (v[i.dataset.k] = v[i.dataset.k] || {})[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; }); act({ act: 'admact', acts: v, day: F.day.value }, '활동별 실적과 경험치를 저장했습니다.'); });
      }
      if (d.step) {
        var G = el.querySelector('.pt-step'), off = function () { G.n.disabled = G.how.disabled = !G.on.checked; G.n.max = G.how.value === 'rate' ? 100 : 10000; }; off(); G.addEventListener('change', off);
        G.addEventListener('submit', function (e) { e.preventDefault(); act({ act: 'admstep', step: [].map.call(G.querySelectorAll('.t input'), function (i) { return i.value; }), cut: { on: G.on.checked, how: G.how.value, n: G.n.value } }, '계급별 필요 경험치와 매월 감소 기준을 저장했습니다.'); });
        G.addEventListener('click', function (e) { var b = e.target.closest('[data-mul]'); if (!b) return; var k = +b.dataset.mul; G.querySelectorAll('.t input').forEach(function (i, j) { i.value = k ? Math.min(9999999, i.value * k) : d.step0[j]; }); say((k ? '모든 값을 ' + k + '배로 바꿨습니다.' : '처음 값을 채웠습니다.') + ' 저장을 눌러야 적용됩니다.', true); });
      }
      el.querySelector('.pt-adj').addEventListener('submit', function (e) { e.preventDefault(); var k = e.submitter && e.submitter.value === '-1' ? -1 : 1, s = this.no.selectedOptions[0].text.replace(/ \(.*/, ''); act({ act: 'admadj', no: this.no.value, n: k * this.n.value, memo: this.memo.value }, s + ' 님에게' + (k < 0 ? '서 ' : ' ') + '업로드 실적 ' + this.n.value + '건 ' + (k < 0 ? '회수' : '부여') + '를 마쳤습니다.'); });
    }
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a, id = b.dataset.id;
      if (a === 'base') { el.querySelector('.pt-exp .t').innerHTML = table(L.base, L.cap); return say('처음 값을 채웠습니다. 저장을 눌러야 적용됩니다.', true); }
      if (a === 'all') return act({ act: 'admok', ids: L.log.filter(function (x) { return x.st === '대기'; }).slice(0, 200).map(function (x) { return x.id; }) }, '모두 확인했습니다.');
      if (a === 'file') { b.disabled = true; return call({ act: 'admfile', id: id }, true).then(function (d) { save(d); b.disabled = false; }, function (x) { b.disabled = false; say(why(x)); }); }
      if (a === 'admdel') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 삭제'; return say('의견서가 목록에서 사라지고 그 실적도 회수됩니다. 파일은 구글 드라이브 휴지통에 30일 동안 남습니다.'); } return act({ act: a, id: id }, '의견서를 삭제하고 실적을 회수했습니다.'); }
      act({ act: a, ids: [id] }, a === 'admok' ? '실적으로 인정했습니다.' : '인정하지 않는 것으로 처리했습니다.');
    });
    el.innerHTML = '<h4>업로드 실적</h4><div class="st-err" role="status">불러오는 중입니다.</div>'; call({ act: 'adm' }, true).then(draw, function (e) { if (e.code === 'auth') login(e.message); else say(why(e)); });
  }
  function save(d) {
    var s = atob(d.data), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    var a = document.createElement('a'), url = URL.createObjectURL(new Blob([u], { type: 'application/octet-stream' })); a.href = url; a.download = d.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  /* ---------- 회원사 규정 올리기(「회원사 규정 및 서식」 탭 위쪽) ---------- */
  var box = null, EXT = ['hwp', 'hwpx', 'docx', 'doc', 'pdf', 'txt', 'jpg', 'jpeg', 'png'];
  function rule(show, w) {
    if (!box && show && on()) {
      var give = (M().me().give || {})['규정'];                   // 시스템 코딩에서 정한 건수
      box = document.createElement('div'); box.className = 'wrap'; box.id = 'ruleWrap'; box.setAttribute('data-private', '');
      box.innerHTML = '<div class="panel pt-rulebar"><button type="button" class="primary" aria-expanded="false">회원사 규정 올리기</button><span class="sh-meta">규정을 올리면 회사명은 익명처리 됩니다.' + (give ? ' 업로드시 <b class="pt-one">실적 ' + esc(give) + '건</b> 인정됩니다.' : '') + '</span>' + chip() + '</div>' +
        '<form class="lw-card sh-form" autocomplete="off" hidden><h2>회원사 규정 올리기</h2><div class="sh-row"><label>회사명<input name="co" maxlength="60" required></label><label>규정 이름<input name="title" maxlength="100" required placeholder="예) 취업규칙, 급여규정"></label></div><label>파일<input type="file" name="f" required accept="' + EXT.map(function (e) { return '.' + e; }).join(',') + '"><small>한글, 워드, PDF, 텍스트, 사진. 한 번에 한 개, 20MB까지</small></label><div class="sh-acts"><button type="submit" class="primary">올리기</button><button type="button" data-x>닫기</button><span class="sh-msg" role="status"></span></div></form>';
      w.parentNode.insertBefore(box, w); var f = box.querySelector('form'), b0 = box.querySelector('button'), m = f.querySelector('.sh-msg'), go = false;
      var say = function (t, ok) { m.textContent = t; m.className = 'sh-msg' + (ok ? ' ok' : ''); };
      var tog = function () { f.hidden = !f.hidden; b0.setAttribute('aria-expanded', !f.hidden); }; b0.addEventListener('click', tog); f.querySelector('[data-x]').addEventListener('click', tog);
      f.f.addEventListener('change', function () { var x = this.files[0]; if (x && !f.title.value) f.title.value = x.name.normalize('NFC').replace(/\.[^.]+$/, '').slice(0, 100); });
      f.addEventListener('submit', function (e) {
        e.preventDefault(); if (go) return; var x = f.f.files[0]; if (!x) return; if (x.size > 20 * 1048576) return say('파일이 20MB를 넘습니다.');
        go = true; say('올리는 중입니다. 창을 닫지 마세요.', true);
        new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = function () { no(new Error('파일을 읽지 못했습니다.')); }; r.readAsDataURL(x); })
          .then(function (s) { return call({ act: 'rule', co: f.co.value, title: f.title.value, file: x.name.normalize('NFC'), data: s }); })
          .then(function (d) { f.reset(); say('올렸습니다. ' + said(d.pt, '규정'), true); if (d.pt === 'wait') M().gain('규정', f.querySelector('[type=submit]')); }, function (r) { say(why(r)); }).then(function () { go = false; });
      });
      me().catch(function () { });
    }
    if (box) box.style.display = show ? 'block' : 'none';
  }

  document.addEventListener('nlrc-login', function () { if (on()) me().then(function (d) { MGR = d.mgr; if (MGR) check(); }, function () { }); });
  document.addEventListener('nlrc-pow', function (e) { var y = e.detail.some(function (k) { return k === 'mgr.read' || k === 'mgr.down'; }); if (y === !!MGR || !on()) return; MGR = y; if (y) check(); else shut(); });
  window.NLRC_POINT = { mine: mine, on: on, chip: chip, me: me, call: call, said: said, asks: asks, rates: rates, admin: admin, rule: rule, toast: toast };
})();
