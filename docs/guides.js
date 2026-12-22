// 네 번째 왼쪽 탭 「노동부 가이드, 지침 등 자료 검색」(테스트). laws.js 보다 먼저 불러야 합니다.
// 자료(guides/data.bin)는 관리자 비밀번호로 암호화되어 있어, 비밀번호가 맞아야 이 브라우저 안에서만 풀립니다.
// 비밀번호와 푼 자료는 저장하지 않으므로 새로 고치면 다시 물어봅니다.
// 검색은 guides-search.js, 규칙은 guides/intent.json, 자료 만들기는 tools/guides (README 참고)
(function () {
  'use strict';
  var ITER = 300000, PAGE = 15;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return Number(n).toLocaleString('ko-KR'); };
  var I = null, D = null, E = null, R = null, OFF = {}, SHOWN = 0, lastQ = '';

  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'guideWrap';
  var foot = $('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);

  // ---------- 잠금 ----------
  function drawLock() {
    w.innerHTML = '<div class="lw-card gd-lock"><h2>노동부 가이드, 지침 등 자료 검색 <span class="gd-test">테스트</span></h2>' +
      '<p>관리자 비밀번호를 넣으면 열립니다.<br>고용노동부 지침·매뉴얼·질의회시집을 한 번에 찾습니다.</p>' +
      '<form id="gdForm"><input type="password" id="gdPw" placeholder="관리자 비밀번호" autocomplete="off" aria-label="관리자 비밀번호"><button type="submit" class="primary">열기</button></form>' +
      '<div class="gd-msg" id="gdMsg" role="status"></div></div>';
    $('gdForm').addEventListener('submit', function (e) { e.preventDefault(); open($('gdPw').value); });
  }
  function say(t, ok) { var m = $('gdMsg'); if (m) { m.textContent = t; m.className = 'gd-msg' + (ok ? ' ok' : ''); } }
  function get(u, kind) {
    return fetch(u, { cache: 'no-cache' }).catch(function () { throw new Error('자료를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); }).then(function (r) { if (!r.ok) throw new Error('자료를 불러오지 못했습니다(' + r.status + ').'); return r[kind](); });
  }
  function open(pw) {
    if (!pw) return say('비밀번호를 넣어 주세요.');
    var b = w.querySelector('button'); b.disabled = true;
    say('여는 중입니다. 몇 초 걸릴 수 있습니다.', true);
    Promise.all([get('guides/data.bin', 'arrayBuffer'), get('guides/intent.json', 'json')]).then(function (x) {
      var buf = new Uint8Array(x[0]); I = x[1];
      return crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']).then(function (k) {
        return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: buf.slice(0, 16), iterations: ITER }, k, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      }).then(function (k) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(16, 28) }, k, buf.slice(28)).catch(function () { throw new Error('비밀번호가 맞지 않습니다.'); });
      });
    }).then(function (p) {
      return new Response(new Blob([p]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    }).then(function (d) {
      D = d; E = window.NLRC_GUIDE_SEARCH.create(D, I);
      drawMain();
    }).catch(function (e) { b.disabled = false; say(e.message || '열지 못했습니다.'); });
  }

  // ---------- 화면 뼈대 ----------
  var EX = ['1년 계약직이 퇴사하면 연차는 며칠인가요', '하청 근로자가 사망하면 원청 대표가 처벌받나요', '육아휴직 중 퇴직연금 부담금은 어떻게 계산하나요', '안전관리자가 다른 업무를 겸직해도 되나요', '취업규칙을 불리하게 바꿀 때 동의 방법', '원청이 하청 노동조합과 교섭해야 하나요', '식대도 최저임금에 포함되나요'];
  function drawMain() {
    var opt = function (v, t) { return '<option value="' + esc(v) + '">' + esc(t) + '</option>'; };
    var kinds = {}; D.docs.forEach(function (d) { kinds[d.kind] = 1; });
    w.innerHTML = '<div class="panel"><div class="lw-top"><input type="search" id="gdQ" placeholder="찾는 내용을 말하듯이 적어 보세요. 예: 1년 계약직이 퇴사하면 연차는 며칠인가요" aria-label="자료 검색"><button type="button" class="primary" id="gdGo">검색</button></div>' +
      '<div class="gd-filters"><select id="gdCat" aria-label="분야">' + opt('', '모든 분야') + D.cats.map(function (c) { return opt(c, c); }).join('') + '</select>' +
      '<select id="gdKind" aria-label="종류">' + opt('', '모든 종류') + Object.keys(kinds).map(function (c) { return opt(c, c); }).join('') + '</select>' +
      '<select id="gdFrom" aria-label="날짜">' + opt('', '모든 날짜') + opt('2024', '2024년부터') + opt('2020', '2020년부터') + opt('2015', '2015년부터') + '</select>' +
      '<select id="gdDoc" aria-label="자료">' + opt('', '모든 자료 ' + D.docs.length + '종') + D.docs.map(function (d) { return opt(d.id, d.title); }).join('') + '</select>' +
      '<span class="sp"><button type="button" id="gdList">수록 자료</button><button type="button" id="gdRule">검색 지침</button><button type="button" id="gdLock">잠그기</button></span></div>' +
      '<div class="gd-get" id="gdGet" style="display:none"></div></div>' +
      '<div id="gdInfo"></div><div id="gdOut"></div>';
    $('gdGo').addEventListener('click', function () { run(true); });
    $('gdQ').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(true); } });
    ['gdCat', 'gdKind', 'gdFrom', 'gdDoc'].forEach(function (id) { $(id).addEventListener('change', function () { if (lastQ) run(false); }); });
    $('gdLock').addEventListener('click', function () { D = E = R = null; lastQ = ''; OFF = {}; drawLock(); });
    $('gdList').addEventListener('click', function () { info('list'); });
    $('gdRule').addEventListener('click', function () { info('rule'); });
    $('gdGet').addEventListener('click', function (e) {
      var b = e.target.closest('[data-key]'); if (!b) return;
      if (OFF[b.dataset.key]) delete OFF[b.dataset.key]; else OFF[b.dataset.key] = 1;
      run(false);
    });
    $('gdOut').addEventListener('click', onCard);
    $('gdInfo').addEventListener('click', function (e) {
      var b = e.target.closest('[data-doc]'); if (!b) return;
      $('gdDoc').value = b.dataset.doc; $('gdInfo').innerHTML = ''; INFO = '';
      if (lastQ) run(false); else { $('gdQ').focus(); }
    });
    home();
    $('gdQ').focus();
  }
  function home() {
    var n = 0; D.docs.forEach(function (d) { n += d.units.length; });
    $('gdOut').innerHTML = '<div class="lw-card"><b>자료 ' + D.docs.length + '종, ' + num(n) + '개 항목</b>을 한 번에 찾습니다. 질문의 취지에 맞는 말을 함께 찾아 원문을 보여 줄 뿐, 답을 새로 쓰지 않습니다.' +
      '<div class="gd-ex">이렇게 물어보세요<br>' + EX.map(function (x) { return '<button type="button" class="gd-chip plain" data-ex="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div></div>';
  }

  // ---------- 검색 ----------
  function run(fresh) {
    var q = $('gdQ').value.trim();
    if (!q) { lastQ = ''; $('gdGet').style.display = 'none'; home(); return; }
    if (fresh || q !== lastQ) OFF = {};
    lastQ = q; $('gdInfo').innerHTML = ''; INFO = '';
    R = E.search(q, { off: OFF, cat: $('gdCat').value, kind: $('gdKind').value, from: $('gdFrom').value, doc: $('gdDoc').value });
    R.words = E.terms(R.slots);
    R.re = markRe(R.words);
    drawGet();
    SHOWN = 0;
    if (!R.list.length) {
      $('gdOut').innerHTML = '<div class="lw-card lw-empty">' + (R.parsed.slots.length ? '이 조건에 맞는 자료가 없습니다. 요소를 하나 빼거나 분야·날짜 조건을 풀어 보세요.' : '질문에서 찾을 말을 고르지 못했습니다. 제도 이름이나 상황을 조금 더 적어 주세요.') + '</div>';
      return;
    }
    $('gdOut').innerHTML = '<div class="lw-hint" style="margin:0 2px 8px">취지가 가까운 순서로 ' + num(R.total) + '건</div><div id="gdCards"></div><div class="gd-more" id="gdMore"></div>';
    more();
  }
  function lawLink(id, k, withName) {
    var L = D.laws[id], a = L && L.a[k]; if (!a) return '';
    return '<a href="#law=' + esc(id) + '&amp;a=' + esc(k) + '" title="' + esc(a[1]) + '">' + (withName ? '「' + esc(L.name) + '」 ' : '') + esc(a[0]) + (a[1] ? '(' + esc(a[1]) + ')' : '') + '</a>';
  }
  function drawGet() {
    var P = R.parsed, g = $('gdGet'), h = '', laws = [], seen = {};
    g.style.display = P.slots.length || P.none.length ? '' : 'none';
    h += '<div><b>이렇게 이해했습니다</b>' + P.slots.map(function (s) {
      var f = Object.keys(s.find).slice(0, 8).join(', ');
      return '<button type="button" class="gd-chip' + (OFF[s.key] ? ' off' : '') + '" data-key="' + esc(s.key) + '" title="함께 찾는 말: ' + esc(f) + '" aria-pressed="' + !OFF[s.key] + '">' + esc(s.label) + '</button>';
    }).join('') + (P.asks.length ? '<span class="ask">묻는 것: ' + P.asks.map(function (a) { return esc(a.label); }).join(', ') + '</span>' : '') + '</div>';
    if (P.none.length) h += '<div class="gd-miss">자료에 나오지 않는 말: ' + P.none.map(esc).join(', ') + '</div>';
    P.slots.forEach(function (s) {
      if (OFF[s.key]) return;
      s.law.forEach(function (l) {
        var m = /^(.+) (\d+)(?:의(\d+))?$/.exec(l), id = I.lawAlias[m[1]], k = m[2] + '-' + (m[3] || 0);
        if (!seen[id + k]) { seen[id + k] = 1; var a = lawLink(id, k, true); if (a) laws.push('<span class="law">' + a + '</span>'); }
      });
    });
    if (laws.length) h += '<div><b>현행 조문</b>' + laws.slice(0, 6).join('') + '</div>';
    if (P.slots.length > 1) h += '<div class="lw-hint" style="margin-top:0">잘못 이해한 요소는 눌러서 빼세요.</div>';
    g.innerHTML = h;
  }

  // 띄어쓰기·가운뎃점이 달라도 표시
  function markRe(words) {
    if (!words.length) return null;
    return new RegExp(words.map(function (t) { return t.split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('[\\s·ㆍ․･\\-]*'); }).join('|'), 'gi');
  }
  function mk(t) {
    if (!R.re) return esc(t);
    var o = '', p = 0; R.re.lastIndex = 0;
    for (var m; (m = R.re.exec(t));) { if (!m[0]) { R.re.lastIndex++; continue; } o += esc(t.slice(p, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; p = m.index + m[0].length; }
    return o + esc(t.slice(p));
  }
  function ymd(s) { var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '.' + (m[3] ? ' ' + +m[3] + '.' : '') : ''; }
  function paged(d) { return d.units.some(function (u) { return u.p > 1; }); }          // 한글 파일은 쪽을 알 수 없음
  function cite(u) { return u.c && u.c.length ? u.c.map(function (c) { return c[0] + ', ' + ymd(c[1]); }) : []; }
  function where(d, u) { return paged(d) ? '파일 ' + u.p + (u.pe ? '~' + u.pe : '') + '쪽' : ''; }
  function source(d, u) { return d.by + ', 「' + d.title + '」' + (d.date ? ', ' + ymd(d.date) : '') + (where(d, u) ? ', ' + where(d, u) : '') + (cite(u).length ? ' (' + cite(u).slice(-1)[0] + ')' : ''); }

  function card(r, n) {
    var u = r.x.u, d = r.x.d, L = u.t.split('\n'), b = r.best || E.passage(u, R.slots), c = cite(u);
    var cut = L.slice(b.a, b.z).join('\n');
    var h = '<div class="gd-card" data-n="' + n + '"><h3 tabindex="0" role="button" aria-expanded="false">' + mk(u.title) + '</h3><div class="gd-src">' +
      (c.length ? '<b>' + esc(c.slice(-1)[0]) + '</b> · ' : '') + esc(d.title) + (d.by !== '고용노동부' ? ' · ' + esc(d.by) : '') + (d.date ? ' · ' + ymd(d.date) + ' 발행' : '') + (where(d, u) ? ' · ' + where(d, u) : '') +
      (u.path && u.title.indexOf(u.path) < 0 ? '<br>' + esc(u.path) : '') + '</div>';
    (u.w || []).forEach(function (i) {
      var k = I.cautions[i], a = [];
      if (k.url) a.push('<a href="' + esc(encodeURI(k.url)) + '" target="_blank" rel="noopener">판례 보기</a>');
      if (k.url2) a.push('<a href="' + esc(k.url2[1]) + '" target="_blank" rel="noopener">' + esc(k.url2[0]) + '</a>');
      if (k.law) a.push(lawLink(k.law[0], k.law[1], false) || '<a href="#law=' + esc(k.law[0]) + '&amp;a=' + esc(k.law[1]) + '">현행 조문</a>');
      h += '<div class="gd-warn"><b>주의: ' + esc(k.id) + '</b><br>' + esc(k.note) + (a.length ? ' ' + a.join(' · ') : '') + '</div>';
    });
    h += '<div class="gd-tx cut">' + (b.a > 0 ? '… ' : '') + mk(cut) + (b.z < L.length ? ' …' : '') + '</div>';
    var am = (u.a || []).filter(function (x) { return x[2]; }), nt = [];
    if (u.v) nt.push('<span class="am">「' + u.v.map(function (id) { return esc((D.laws[id] || {}).name || id); }).join('」, 「') + '」 전부개정 전 자료</span>입니다. 조문 번호가 지금과 다를 수 있습니다.');
    if (am.length) nt.push('<span class="am">자료 날짜 뒤에 개정된 조문</span> ' + am.map(function (x) { return lawLink(x[0], x[1], true) + ' ' + ymd(x[2]); }).join(', '));
    if (r.miss.length && r.miss.length < R.slots.length) nt.push('<span class="gd-miss">이 자료에 없는 요소: ' + r.miss.map(function (k) { return esc(R.slots[k].label); }).join(', ') + '</span>');
    if (r.also) nt.push('같은 회시 수록: ' + r.also.map(function (a) { return esc(a.d.title) + (where(a.d, a.u) ? ' ' + where(a.d, a.u) : ''); }).join(', '));
    if (nt.length) h += '<div class="gd-note">' + nt.join('<br>') + '</div>';
    return h + '<div class="gd-acts"><button type="button" data-act="open">전체 보기</button><button type="button" data-act="copy">원문·출처 복사</button></div></div>';
  }
  function more() {
    var a = R.list.slice(SHOWN, SHOWN + PAGE), h = a.map(function (r, i) { return card(r, SHOWN + i); }).join('');
    $('gdCards').insertAdjacentHTML('beforeend', h);
    SHOWN += a.length;
    $('gdMore').innerHTML = SHOWN < R.list.length ? '<button type="button" data-act="more">더 보기(' + num(R.list.length - SHOWN) + '건 남음)</button>' : '';
  }
  function onCard(e) {
    var x = e.target.closest('[data-ex]');
    if (x) { $('gdQ').value = x.dataset.ex; run(true); return; }
    if (e.target.closest('a')) return;
    var b = e.target.closest('[data-act],.gd-card h3'); if (!b) return;
    var act = b.dataset.act || 'open';
    if (act === 'more') return more();
    var c = b.closest('.gd-card'), r = R.list[+c.dataset.n], u = r.x.u, d = r.x.d;
    if (act === 'copy') {
      var t = u.t + '\n\n[출처] ' + source(d, u);
      navigator.clipboard.writeText(t).then(function () { b.textContent = '복사했습니다'; }, function () { b.textContent = '복사하지 못했습니다'; });
      setTimeout(function () { b.textContent = '원문·출처 복사'; }, 1600);
      return;
    }
    var tx = c.querySelector('.gd-tx'), on = tx.classList.contains('cut'), bt = c.querySelector('[data-act=open]');
    c.querySelector('h3').setAttribute('aria-expanded', on);
    bt.textContent = on ? '접기' : '전체 보기';
    if (on) {
      if (!c._cut) c._cut = tx.innerHTML;
      var refs = (u.a || []).map(function (a) { return lawLink(a[0], a[1], true); }).join(', ');
      tx.innerHTML = mk(u.t) + (u.o ? '\n\n<span class="gd-note">스캔본을 문자인식한 글이라 오탈자가 있을 수 있습니다. 인용할 때는 원본 ' + esc(where(d, u)) + '을 확인하세요.</span>' : '') + (refs ? '\n\n<span class="gd-note">인용 조문(현행) ' + refs + '</span>' : '');
    } else tx.innerHTML = c._cut;
    tx.classList.toggle('cut', !on);
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches && e.target.matches('.gd-card h3')) e.target.click(); });

  // ---------- 수록 자료 · 검색 지침 ----------
  var INFO = '';
  function info(k) {
    if (INFO === k) { INFO = ''; $('gdInfo').innerHTML = ''; return; }
    INFO = k;
    var h = '';
    if (k === 'list') {
      h = '<h3>수록 자료 ' + D.docs.length + '종</h3><div class="gd-tbl"><table><thead><tr><th>분야</th><th>자료(누르면 그 자료에서만 찾기)</th><th>종류</th><th>발행</th><th>낸 곳</th><th>항목</th></tr></thead><tbody>' +
        D.docs.map(function (d) { return '<tr><td>' + esc(d.cat) + '</td><td><button type="button" data-doc="' + esc(d.id) + '">' + esc(d.title) + '</button></td><td>' + esc(d.kind) + '</td><td>' + (ymd(d.date) || '표시 없음') + '</td><td>' + esc(d.by) + '</td><td>' + num(d.units.length) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    } else {
      h = '<h3>검색 지침</h3><ol>' + I.rules.map(function (r) { return '<li><b>' + esc(r[0]) + '.</b> ' + esc(r[1]) + '</li>'; }).join('') + '</ol>' +
        '<h3>개념 사전 ' + I.concepts.length + '개</h3><div class="gd-tbl"><table><thead><tr><th>개념</th><th>질문에 이런 말이 있으면</th><th>자료에서 함께 찾는 말</th></tr></thead><tbody>' +
        I.concepts.map(function (c) { return '<tr><td>' + esc(c.id) + '</td><td>' + esc(c.say.join(', ')) + '</td><td>' + esc(Object.keys(c.find).join(', ')) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<h3>유효성 주의 표시</h3><ul>' + I.cautions.map(function (c) { return '<li><b>' + esc(c.id) + '</b> ' + esc(c.note) + '</li>'; }).join('') + '</ul>';
    }
    $('gdInfo').innerHTML = '<div class="lw-card gd-guide">' + h + '</div>';
  }

  drawLock();
  window.NLRC_GUIDES = {
    show: function (on) { w.style.display = on ? 'block' : 'none'; if (on && !D && $('gdPw')) setTimeout(function () { $('gdPw').focus(); }, 0); }
  };
})();
