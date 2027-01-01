// 네 번째 왼쪽 탭 「자료 검색(노동부 매뉴얼 등)」. prec.js 뒤에, laws.js 보다 먼저 불러야 합니다.
// 자료(guides/data.bin)는 사건 데이터(data.txt)와 같은 열쇠로 암호화되어 있어, 앱 첫 화면에서 비밀번호를 넣으면 따로 묻지 않고 풀립니다.
// 탭을 처음 열 때 한 번만 받습니다. 검색은 guides-search.js, 규칙은 guides/intent.json, 자료 만들기는 tools/guides (README 참고)
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return Number(n).toLocaleString('ko-KR'); };
  var ADDED = {};                        // 자료 id → [올라온 시각, 원본 md5] (guides/added.json)
  var CF = window.NLRC_CONFLICT;
  var I = null, D = null, BASE = null, E = null, R = null, OFF = {}, VIEW = null, lastQ = '', SORT = '';        // SORT: '' 정확도순, 'new' 최신순

  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'guideWrap';
  var foot = $('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);

  // ---------- 자료 열기 ----------
  var ON = false, BUSY = false, wait = null;
  function say(t, retry) {
    w.innerHTML = '<div class="lw-card gd-load" role="status">' + esc(t) + (retry ? '<br><button type="button" class="primary" id="gdRetry">다시 불러오기</button>' : '') + '</div>';
    if (retry) $('gdRetry').addEventListener('click', open);
  }
  function get(u, kind) {
    return fetch(u, { cache: 'no-cache' }).catch(function () { throw new Error('자료를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); }).then(function (r) { if (!r.ok) throw new Error('자료를 불러오지 못했습니다(' + r.status + ').'); return r[kind](); });
  }
  // 자료를 받아 풉니다. 이 탭을 열 때와 「행정해석, 판례 검색」 본문의 관련 자료(related)가 같이 쓰며 한 번만 받습니다
  var DATA = null;
  function data() {
    return DATA = DATA || Promise.all([get('guides/data.bin', 'arrayBuffer'), get('guides/intent.json', 'json'), get('guides/added.json', 'json').catch(function () { return {}; }), CF && CF.load()]).then(function (x) {
      var buf = new Uint8Array(x[0]); I = x[1]; ADDED = x[2];
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, window.KEY, buf.slice(12)).catch(function () { throw new Error('자료를 풀지 못했습니다. 새로고침(F5) 후 다시 열어 주세요.'); });
    }).then(function (p) {
      return new Response(new Blob([p]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    }).then(function (d) { BASE = d.docs; return d; }, function (e) { DATA = null; throw e; });
  }
  function open() {
    if (D || BUSY) return;
    clearTimeout(wait);
    if (!window.KEY) { wait = setTimeout(function () { if (ON) open(); }, 300); return; }     // 앱이 아직 잠겨 있으면 풀릴 때까지 기다립니다
    BUSY = true;
    say('자료를 여는 중입니다. 몇 초 걸릴 수 있습니다.');
    data().then(function (d) {
      D = d; BUSY = false;
      E = window.NLRC_GUIDE_SEARCH.create(D, I);
      drawMain();
      addShared();
    }).catch(function (e) { BUSY = false; say(e.message || '열지 못했습니다.', true); });
  }

  // ---------- 「업무자료 공유」에서 관리자가 공개한 자료(share.js) ----------
  // 매뉴얼을 먼저 열어 두고 뒤이어 붙입니다. 받지 못해도 매뉴얼 검색은 그대로 됩니다.
  var SREV = -1, SBUSY = false, SMSG = '';
  function addShared() {
    var S = window.NLRC_SHARE;
    if (!S || !D || SBUSY || SREV === S.rev()) return;
    var rev = S.rev();
    SBUSY = true; shareMsg('공유 자료를 불러오는 중입니다.');
    S.docs().then(function (a) {
      SREV = rev;
      if (a.length || D.docs.length !== BASE.length) {
        D.docs = BASE.concat(a);
        E = window.NLRC_GUIDE_SEARCH.create(D, I);
        fillCats(); fillKinds(); fillDocs(); drawNew();
        if (lastQ) run(false, true); else home();
        if (INFO === 'list') { INFO = ''; info('list'); }                    // 펼쳐 둔 「수록 자료」에도 바로 넣습니다
      }
      shareMsg('');
    }).catch(function () { shareMsg('「업무자료 공유」의 자료를 불러오지 못해 검색에서 빠져 있습니다.', true); }).then(function () { SBUSY = false; });
  }
  function shareMsg(t, retry) {
    SMSG = t; var m = $('gdShare'); if (!m) return;
    m.innerHTML = t ? '<div class="lw-hint">' + esc(t) + (retry ? ' <button type="button" class="gd-chip plain" id="gdShareRetry">다시 불러오기</button>' : '') + '</div>' : '';
    if (retry) $('gdShareRetry').addEventListener('click', addShared);
  }
  function options(id, list) {
    var s = $(id), v = s.value;
    s.innerHTML = list.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
    s.value = v; if (s.selectedIndex < 0) s.value = '';
  }
  function fillCats() { options('gdCat', [['', '모든 분야']].concat(byCat().map(function (g) { return [g[0], g[0]]; }))); }
  function fillKinds() { var k = {}; D.docs.forEach(function (d) { k[d.kind] = 1; }); options('gdKind', [['', '모든 종류']].concat(Object.keys(k).map(function (c) { return [c, c]; }))); }
  // 자료를 분야별로 묶고 그 안에서는 가나다순으로 놓습니다. 제목 앞의 「(개정)」 같은 괄호와 기호는 순서를 정할 때 뺍니다.
  function byCat() {
    var key = function (d) { return d.title.replace(/^(?:\([^)]*\)|[^0-9A-Za-z가-힣])+/, ''); }, cats = D.cats.slice(), g = {};
    D.docs.forEach(function (d) {
      var c = d.cat || '그 밖의 자료';
      if (cats.indexOf(c) < 0) cats.push(c);
      (g[c] = g[c] || []).push(d);
    });
    return cats.filter(function (c) { return g[c]; }).map(function (c) {
      return [c, g[c].sort(function (a, b) { return key(a).localeCompare(key(b), 'ko', { numeric: true }); })];
    });
  }
  function fillDocs() {
    var s = $('gdDoc'), v = s.value;
    s.innerHTML = '<option value="">모든 자료 ' + D.docs.length + '종</option>' + byCat().map(function (g) {
      return '<optgroup label="' + esc(g[0]) + '">' + g[1].map(function (d) { return '<option value="' + esc(d.id) + '">' + esc(d.title) + '</option>'; }).join('') + '</optgroup>';
    }).join('');
    s.value = v; if (s.selectedIndex < 0) s.value = '';
  }

  // ---------- 화면 뼈대 ----------
  var EX = ['1년 계약직이 퇴사하면 연차는 며칠인가요', '권고사직 시 고용보험 상실 코드', '하청 근로자가 사망하면 원청 대표가 처벌받나요', '육아휴직 중 퇴직연금 부담금은 어떻게 계산하나요', '안전관리자가 다른 업무를 겸직해도 되나요', '취업규칙을 불리하게 바꿀 때 동의 방법', '원청이 하청 노동조합과 교섭해야 하나요', '식대도 최저임금에 포함되나요'];
  function drawMain() {
    var opt = function (v, t) { return '<option value="' + esc(v) + '">' + esc(t) + '</option>'; };
    w.innerHTML = '<div class="panel"><div class="lw-top"><input type="search" id="gdQ" placeholder="찾는 내용을 말하듯이 적어 보세요. 예: 1년 계약직이 퇴사하면 연차는 며칠인가요" aria-label="지침/매뉴얼 검색"><button type="button" class="primary" id="gdGo">검색</button></div>' +
      '<div class="gd-filters"><select id="gdCat" aria-label="분야">' + opt('', '모든 분야') + D.cats.map(function (c) { return opt(c, c); }).join('') + '</select>' +
      '<select id="gdKind" aria-label="종류"></select>' +
      '<select id="gdFrom" aria-label="날짜">' + opt('', '모든 날짜') + opt('2024', '2024년부터') + opt('2020', '2020년부터') + opt('2015', '2015년부터') + '</select>' +
      '<select id="gdDoc" aria-label="자료"></select>' +
      '<span class="sp"><span class="new-line" id="gdNew"></span><button type="button" id="gdList">수록 자료</button><button type="button" id="gdRule">검색 지침</button></span></div>' +
      '<div class="gd-get" id="gdGet" style="display:none"></div><div id="gdShare" role="status"></div></div>' +
      '<div id="gdInfo"></div><div id="gdOut"></div>';
    fillKinds(); fillDocs(); drawNew(); shareMsg(SMSG);
    $('gdGo').addEventListener('click', function () { run(true); });
    $('gdQ').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(true); } });
    ['gdCat', 'gdKind', 'gdFrom', 'gdDoc'].forEach(function (id) { $(id).addEventListener('change', function () { if (lastQ) run(false); }); });
    $('gdList').addEventListener('click', function () { info('list'); });
    $('gdRule').addEventListener('click', function () { info('rule'); });
    $('gdGet').addEventListener('click', function (e) {
      var b = e.target.closest('[data-key]'); if (!b) return;
      if (OFF[b.dataset.key]) delete OFF[b.dataset.key]; else OFF[b.dataset.key] = 1;
      run(false);
    });
    $('gdOut').addEventListener('click', onCard);
    $('gdOut').addEventListener('change', function (e) {
      if (e.target.name !== 'gdSort') return;
      SORT = e.target.value; order(); cards();
    });
    $('gdInfo').addEventListener('click', function (e) {
      var b = e.target.closest('[data-doc]'); if (!b) return;
      $('gdDoc').value = b.dataset.doc; $('gdInfo').innerHTML = ''; INFO = '';
      if (lastQ) run(false); else { $('gdQ').focus(); }
    });
    home();
    if (ON) $('gdQ').focus();
  }
  function home() {
    var n = 0, s = D.docs.length - BASE.length; BASE.forEach(function (d) { n += d.units.length; });
    $('gdOut').innerHTML = '<div class="lw-card"><b>자료 ' + BASE.length + '종, ' + num(n) + '개 항목</b>' + (s ? '과 <b>「업무자료 공유」에 공개된 자료 ' + num(s) + '건</b>' : '') + '을 한 번에 찾습니다. 질문의 취지에 맞는 말을 함께 찾아 원문을 보여 줄 뿐, 답을 새로 쓰지 않습니다.' +
      '<div class="gd-ex">이렇게 물어보세요<br>' + EX.map(function (x) { return '<button type="button" class="gd-chip plain" data-ex="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div></div>';
  }

  // ---------- 검색 ----------
  function run(fresh, keep) {
    var q = $('gdQ').value.trim();
    if (!q) { lastQ = ''; $('gdGet').style.display = 'none'; home(); return; }
    if (fresh || q !== lastQ) OFF = {};
    lastQ = q; var old = keep && VIEW ? { n: $('gdCards').querySelectorAll('.ip-item').length, u: picked() } : null; $('gdInfo').innerHTML = ''; INFO = '';
    R = E.search(q, { off: OFF, cat: $('gdCat').value, kind: $('gdKind').value, from: $('gdFrom').value, doc: $('gdDoc').value });
    R.words = E.terms(R.slots);
    R.re = markRe(R.words);
    drawGet();
    VIEW = null;
    if (!R.list.length) {
      $('gdOut').innerHTML = '<div class="lw-card lw-empty">' + (R.parsed.slots.length ? '이 조건에 맞는 자료가 없습니다. 요소를 하나 빼거나 분야·날짜 조건을 풀어 보세요.' : '질문에서 찾을 말을 고르지 못했습니다. 제도 이름이나 상황을 조금 더 적어 주세요.') + '</div>';
      return;
    }
    R.exact = R.list; order();
    var rd = function (v, t) { return '<label><input type="radio" name="gdSort" value="' + v + '"' + (SORT === v ? ' checked' : '') + '>' + t + '</label>'; };
    $('gdOut').innerHTML = '<div class="gd-sort" role="radiogroup" aria-label="정렬"><span>검색 결과 ' + num(R.total) + '건</span>' + rd('', '정확도순') + rd('new', '최신순') + '</div><div id="gdCards"></div>';
    cards(old);
  }
  // 왼쪽 목차, 오른쪽 내용. 틀은 「행정해석, 판례 검색」 탭(prec.js)과 같이 씁니다. old: 공유 자료가 뒤늦게 붙어 다시 찾을 때 보던 자리
  function cards(old) {
    VIEW = window.NLRC_PREC.split($('gdCards'), { list: function () { return R.list; }, row: row, pane: card });
    if (!old) return;
    for (var n = 0; n < old.n; n += 15) VIEW.fill(old.n);
    if (!old.u) return;
    var i = R.list.findIndex(function (r) { return r.x.u === old.u; }), b = $('gdCards').querySelector('.ip-item[data-i="' + i + '"]');
    if (b && !b.hasAttribute('aria-current')) b.click();
  }
  function picked() { var b = $('gdCards') && $('gdCards').querySelector('.ip-item[aria-current]'); return b ? PICK : null; }
  // 최신순은 회시일(없으면 자료 발행일, 공유 자료는 올린 날)이 늦은 것부터. 날짜가 없으면 맨 뒤, 같은 날짜끼리는 정확도순
  function dateOf(r) { return r.x.date || (r.x.d.shared ? r.x.d.at : r.x.d.date) || ''; }
  function order() { R.list = SORT ? R.exact.slice().sort(function (a, b) { return dateOf(b).slice(0, 10).localeCompare(dateOf(a).slice(0, 10)); }) : R.exact; }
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
    }).join('') + (P.asks.length ? '<span class="ask">묻는 것: ' + P.asks.map(function (a) { return esc(a.label); }).join(', ') + '</span>' : '') + (P.slots.length > 1 ? ' <span class="gd-tip">잘못 이해한 요소는 눌러서 빼세요.</span>' : '') + '</div>';
    if (P.none.length) h += '<div class="gd-miss">자료에 나오지 않는 말: ' + P.none.map(esc).join(', ') + '</div>';
    P.slots.forEach(function (s) {
      if (OFF[s.key]) return;
      s.law.forEach(function (l) {
        var m = /^(.+) (\d+)(?:의(\d+))?$/.exec(l), id = I.lawAlias[m[1]], k = m[2] + '-' + (m[3] || 0);
        if (!seen[id + k]) { seen[id + k] = 1; var a = lawLink(id, k, true); if (a) laws.push('<span class="law">' + a + '</span>'); }
      });
    });
    if (laws.length) h += '<div><b>현행 조문</b>' + laws.slice(0, 6).join('') + '</div>';
    g.innerHTML = h;
  }

  // 띄어쓰기·가운뎃점이 달라도 표시
  function markRe(words) {
    if (!words.length) return null;
    return new RegExp(words.map(function (t) { return t.split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('[\\s·ㆍ․･\\-]*'); }).join('|'), 'gi');
  }
  function mk(t) {
    if (!R || !R.re) return esc(t);
    var o = '', p = 0; R.re.lastIndex = 0;
    for (var m; (m = R.re.exec(t));) { if (!m[0]) { R.re.lastIndex++; continue; } o += esc(t.slice(p, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; p = m.index + m[0].length; }
    return o + esc(t.slice(p));
  }
  function ymd(s) { if (/^\d{4}$/.test(s || '')) return s + '년'; var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '.' + (m[3] ? ' ' + +m[3] + '.' : '') : ''; }
  function paged(d) { return d.units.some(function (u) { return u.p > 1; }); }          // 한글 파일은 쪽을 알 수 없음
  function cite(u) {
    if (u.r) return u.r[1] ? [u.r[0] + ' 답변, ' + ymd(u.r[1])] : [];
    if (u.j) return [u.j[0] + ' ' + ymd(u.j[1]) + ' 선고 ' + u.j[2]];
    return u.c && u.c.length ? u.c.map(function (c) { return c[0] + ', ' + ymd(c[1]); }) : [];
  }
  // 인터넷 질의회신은 인사말과 질의 요지를 건너뛴 답변 내용부터 보여 줍니다. 찾은 말이 그보다 뒤에 있으면 그 대목을 이어서 보여 줍니다
  var AN = '<div class="dc-h a"><b>답변내용</b></div>';
  // 본문 모양은 「행정해석, 판례 검색」 탭(prec.js 의 doc)과 같습니다. 글은 바꾸지 않습니다
  function doc(t) { return window.NLRC_PREC.doc(t, mk, 'wrap'); }
  // 위에 제목으로 이미 보인 첫 줄(들)은 본문에서 되풀이하지 않습니다
  function untitled(u, t) {
    var f = function (s) { return s.replace(/\s/g, ''); }, L = t.split('\n'), h = f(u.title), a = '';
    for (var i = 0; i < Math.min(4, L.length - 1); i++) { a += f(L[i]); if (a === h) return L.slice(i + 1).join('\n'); if (h.indexOf(a) !== 0) break; }
    return t;
  }
  function answer(u, b) {
    var L = u.t.split('\n').slice(0, u.q), a = 0, n = 0, z;
    while (a < L.length - 1 && /^(?:\d+\s*\.\s*)?(?:안녕|귀하(?:께서|의\s*민원|가\s))/.test(L[a])) a++;
    for (z = a; z < L.length && (z === a || n + L[z].length <= 700); z++) n += L[z].length;
    var t = L.slice(a, z).join('\n');
    if (b.a >= z) t += '\n…\n' + L.slice(b.a, b.z).join('\n') + (b.z < L.length ? '\n…' : '');
    else if (z < L.length) t += '\n…';
    return AN + doc(t);
  }
  function span(d, u) { return paged(d) ? '파일 ' + u.p + (u.pe ? '~' + u.pe : '') + '쪽' : ''; }
  // 나눈 항목(같은 g)은 합친 쪽으로 적습니다
  function where(d, u) { return paged(d) ? '파일 ' + ranges(whole(d, u)).map(pages).join(', ') + '쪽' : ''; }
  function pages(r) { return r.a + (r.z > r.a ? '~' + r.z : ''); }
  // 항목들의 쪽을 겹치거나 이어지는 것끼리 묶습니다 → [{ a, z, u: 첫 항목 }, …]. 떨어진 쪽은 잇지 않습니다
  function ranges(us) {
    return us.slice().sort(function (x, y) { return x.p - y.p; }).reduce(function (o, u) {
      var l = o[o.length - 1], z = u.pe || u.p;
      if (l && u.p <= l.z + 1) l.z = Math.max(l.z, z); else o.push({ a: u.p, z: z, u: u });
      return o;
    }, []);
  }
  function source(d, u) { if (d.shared) return '이용자 공유 자료, 「' + d.title + '」' + (d.by ? ', 올린 사람 ' + d.by : '') + ', ' + ymd(d.at) + ' 공유' + (where(d, u) ? ', ' + where(d, u) : ''); return d.by + ', 「' + d.title + '」' + (d.date ? ', ' + ymd(d.date) : '') + (where(d, u) ? ', ' + where(d, u) : '') + (cite(u).length ? ' (' + cite(u).slice(-1)[0] + ')' : ''); }

  // 길어서 나눈 한 판결·항목(같은 g)의 글 전체
  function whole(d, u) { return u.g ? d.units.filter(function (x) { return x.g === u.g; }) : [u]; }
  function addedAt(d) { return d.shared ? d.at : (ADDED[d.id] || [])[0]; }
  function isNew(d) { return NLRC_NEW.badge(addedAt(d)); }
  function drawNew() {
    var n = D.docs.filter(function (d) { return NLRC_NEW.is(addedAt(d)); }), s = n.filter(function (d) { return d.shared; }).length;
    $('gdNew').innerHTML = NLRC_NEW.count([['자료', n.length - s, '종'], ['공유 자료', s, '건']]);
  }
  function named(d, u) {
    var c = cite(u), t = d.shared ? ymd(d.at) + ' 공유' : d.date ? ymd(d.date) : '';
    return { cite: c.length ? c.slice(-1)[0] : '', doc: (d.shared && d.title === u.title ? '이용자 공유 자료' : d.title) + (t ? ', ' + t : '') };
  }
  // 충돌 표시(conflict.js)에 넘길 것. 공유 자료는 쓴 날짜를 알 수 없어, 인용한 판례·해석이 바뀐 것만 봅니다
  function what(x) { var u = x.u, d = x.d, c = u.c && u.c.length ? u.c[u.c.length - 1] : null; return { set: 'g', doc: d.id, id: '', court: u.j ? u.j[0] : '', no: u.j ? u.j[2] : c ? c[0] : '', date: u.j ? u.j[1] : c ? c[1] : d.shared || !d.date ? '' : d.date.length < 7 ? d.date.slice(0, 4) + '-12-31' : d.date.length < 10 ? d.date + '-28' : d.date, unknown: d.shared, title: u.title, text: u.t }; }
  // 결과의 제목(guides-search.js 의 heading). 본문에서 옮긴 문장은 따옴표로 묶고, 원래 소제목은 출처 옆에 적습니다. 옮길 문장이 없으면 회시번호를 씁니다
  function head(r) {
    var u = r.x.u, h = r.h || (r.h = E.heading(u, R.slots, r.best)), c = cite(u);
    return h.cut ? '“' + mk(h.t) + '”' : h.weak && c.length ? esc(c.slice(-1)[0]) + (h.t.length > 1 ? ' ' + mk(h.t) : '') : mk(h.t);
  }
  function row(r) {
    var u = r.x.u, d = r.x.d, m = named(d, u), t = head(r), s = r.h.cut && r.h.sec.length < 40 && r.h.sec !== m.doc ? r.h.sec : '';
    return '<span class="t">' + t + '</span><span class="c">' + esc((m.cite || m.doc) + (s ? ' · ' + s : '')) + isNew(d) + (CF && CF.has(what(r.x)) ? ' <i>주의</i>' : '') + '</span>';
  }
  // 오른쪽에 먼저 보여 줄 대목(원문 그대로): 찾은 말이 모인 곳에서 시작해 900자쯤까지. 짧은 글은 다 보여 줍니다
  function brief(u, r) {
    var L = u.t.split('\n'), b = r.best || E.passage(u, R.slots), a = b.a, z = b.z, n = L.slice(a, z).join('\n').length;
    if (u.q) return { h: answer(u, b) };
    if (u.t.length <= 1100) return { h: doc(untitled(u, u.t)), all: true };
    while (z < L.length && n + L[z].length <= 900) n += L[z++].length + 1;
    while (z === L.length && a > 0 && n + L[a - 1].length <= 900) n += L[--a].length + 1;
    var t = L.slice(a, z).join('\n');
    return { h: doc((a > 0 ? '…\n' + t : untitled(u, t)) + (z < L.length ? '\n…' : '')) };
  }
  var PICK = null;                       // 오른쪽에 열려 있는 항목
  function card(r, n) {
    var u = r.x.u, d = r.x.d, m = named(d, u), t = brief(u, r);
    PICK = u;
    var pt = whole(d, u).length;
    var same = t.all && pt === 1 && !u.o && !(u.a || []).length;          // 이미 전문이 다 보이면 「전체 보기」를 두지 않습니다
    var h = '<div class="gd-card" data-n="' + n + '"><h3>' + head(r) + '</h3><div class="gd-src">' + (d.shared ? '<span class="gd-sh">이용자 공유</span> ' : '') + '<b>' + esc(m.cite || m.doc) + '</b>' + isNew(d) +
      (u.path && !d.shared && u.title.indexOf(u.path) < 0 ? '<br>' + esc(u.path) + (r.h.t !== u.title ? ' > ' + esc(u.title) : '') : r.h.t !== u.title ? '<br>' + esc(u.title) : '') + '</div>' +
      '<div class="gd-acts">' + (same ? '' : '<button type="button" data-act="open">전체 보기</button>') + '<button type="button" data-act="src">원본 자료 보기</button><button type="button" data-act="from" aria-expanded="false">원문출처</button><button type="button" data-act="copy">원문·출처 복사</button><button type="button" data-send="guide">공유</button>' + (d.shared && d.dl ? '<button type="button" data-act="file">원본 내려받기</button>' : '') + '</div>' +
      window.NLRC_PREC.source([['자료', d.title], [d.shared ? '올린 사람' : '낸 곳', d.by], ['분야', d.cat], ['종류', d.kind + (d.sort ? ' · ' + d.sort : '')], [d.shared ? '공유일' : '발행', d.shared ? ymd(d.at) : ymd(d.date) || '표시 없음'], ['위치', where(d, u)]]);
    if (CF) h += CF.box(what(r.x));
    h += '<div class="gd-tx cut">' + t.h + '</div>';
    var am = (u.a || []).filter(function (x) { return x[2]; }), nt = [];
    if (u.v) nt.push('<span class="am">「' + u.v.map(function (id) { return esc((D.laws[id] || {}).name || id); }).join('」, 「') + '」 전부개정 전 자료</span>입니다. 조문 번호가 지금과 다를 수 있습니다.');
    if (am.length) nt.push('<span class="am">자료 날짜 뒤에 개정된 조문</span> ' + am.map(function (x) { return lawLink(x[0], x[1], true) + ' ' + ymd(x[2]); }).join(', '));
    if (r.miss.length && r.miss.length < R.slots.length) nt.push('<span class="gd-miss">이 자료에 없는 요소: ' + r.miss.map(function (k) { return esc(R.slots[k].label); }).join(', ') + '</span>');
    if (d.shared) nt.push('이용자가 올리고 관리자가 공개를 확인한 자료입니다. 출처와 현행 여부는 원문으로 확인하세요.' + (d.dl ? '' : ' 관리자가 원본 내려받기를 제한한 자료입니다.') + (d.body ? '' : ' 본문은 검색되지 않아 제목과 설명만 보여 줍니다.'));
    if (u.j && u.j[0] === '대법원') nt.push('<a href="https://www.law.go.kr/' + encodeURIComponent('판례') + '/(' + encodeURIComponent(u.j[2]) + ')" target="_blank" rel="noopener">국가법령정보센터에서 판결문 보기</a> (공개되지 않은 판결은 나오지 않습니다)');
    if (pt > 1) nt.push((u.j ? '긴 판결을 ' : '긴 내용을 ') + pt + '부분으로 나눈 것 중 ' + u.k + '번째입니다. 「전체 보기」를 누르면 이어서 보입니다.');
    if (r.also) nt.push('같은 회시 수록: ' + r.also.map(function (a) { return esc(a.d.title) + (where(a.d, a.u) ? ' ' + where(a.d, a.u) : ''); }).join(', '));
    if (nt.length) h += '<div class="gd-note">' + nt.join('<br>') + '</div>';
    return h + '</div>';
  }
  function onCard(e) {
    var x = e.target.closest('[data-ex]');
    if (x) { $('gdQ').value = x.dataset.ex; run(true); return; }
    if (e.target.closest('a')) return;
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act;
    if (act === 'from') return window.NLRC_PREC.toggleSource(b);
    var c = b.closest('.gd-card'), r = R.list[+c.dataset.n], u = r.x.u, d = r.x.d;
    if (act === 'file') return window.NLRC_SHARE.download(b, d.shared);
    if (act === 'src') return original(r);
    if (act === 'copy') {
      var t = (u.q ? '답변내용\n' : '') + whole(d, u).map(function (x) { return x.t; }).join('\n') + '\n\n[출처] ' + source(d, u);
      navigator.clipboard.writeText(t).then(function () { b.textContent = '복사했습니다'; }, function () { b.textContent = '복사하지 못했습니다'; });
      setTimeout(function () { b.textContent = '원문·출처 복사'; }, 1600);
      return;
    }
    var tx = c.querySelector('.gd-tx'), on = tx.classList.contains('cut'), bt = c.querySelector('[data-act=open]');
    bt.textContent = on ? '접기' : '전체 보기';
    if (on) {
      if (!c._cut) c._cut = tx.innerHTML;
      var refs = (u.a || []).map(function (a) { return lawLink(a[0], a[1], true); }).join(', ');
      tx.innerHTML = (u.q ? AN : '') + doc(untitled(u, whole(d, u).map(function (x) { return x.t; }).join('\n'))) + (u.o ? '<div class="gd-note">스캔본을 문자인식한 글이라 오탈자가 있을 수 있습니다. 인용할 때는 원본 ' + esc(where(d, u)) + '을 확인하세요.</div>' : '') + (refs ? '<div class="gd-note">인용 조문(현행) ' + refs + '</div>' : '');
    } else tx.innerHTML = c._cut;
    tx.classList.toggle('cut', !on);
  }

  // ---------- 원본 자료 보기: 팝업에서 원본 PDF(guides-pdf.js)를 찾은 대목부터 펼칩니다. 원본 PDF가 없는 자료와 「글자로 보기」는 자료의 글을 처음부터 끝까지 이어 읽게 합니다 ----------
  var V = null, STEP = 6, PDF = window.NLRC_PDF;
  function viewer() {
    var m = $('gdView'); if (m) return m;
    m = document.createElement('div'); m.id = 'gdView'; m.className = 'gd-view';
    m.innerHTML = '<div class="bx" role="dialog" aria-modal="true" aria-labelledby="gdvT"><div class="hd"><div class="tt"><b id="gdvT"></b><div id="gdvS"></div></div><button type="button" class="x" data-v="close" aria-label="닫기">×</button></div>' +
      '<div class="tl"><button type="button" data-v="hit">찾은 대목으로</button><form id="gdvF"><label>파일 <input id="gdvP" type="number" min="1" inputmode="numeric" aria-label="이동할 쪽"> / <span id="gdvN"></span>쪽</label> <button type="submit">이동</button></form>' +
      '<span class="zm" id="gdvZ"><button type="button" data-v="less" aria-label="작게">−</button><button type="button" data-v="fit">너비 맞춤</button><button type="button" data-v="more" aria-label="크게">+</button></span><button type="button" data-v="mode" id="gdvK"></button><span id="gdvM" role="status"></span></div><div class="bd" id="gdvB" tabindex="0"></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (e) {
      if (e.target === m) return shut();
      var b = e.target.closest('[data-v]'); if (!b) return;
      var k = b.dataset.v;
      if (k === 'close') return shut();
      if (k === 'mode') return V.pdf ? text() : paper();
      if (k === 'less' || k === 'more' || k === 'fit') return V.pdf && V.pdf.zoom(k === 'fit' ? 0 : k === 'more' ? 1.25 : .8);
      if (k === 'hit') return V.pdf ? hitPage() : at(V.hit);
      var B = $('gdvB'), h = B.scrollHeight, up = k === 'up';
      if (up) V.a = Math.max(0, V.a - STEP); else V.z = Math.min(V.d.units.length, V.z + STEP);
      var y = B.scrollTop; paint(); B.scrollTop = up ? y + B.scrollHeight - h : y;      // 읽던 자리를 지킵니다
    });
    $('gdvF').addEventListener('submit', function (e) {
      e.preventDefault();
      var p = Math.max(1, Math.min(V.last, +$('gdvP').value || 1)), U = V.d.units, i = 0;
      $('gdvM').textContent = '';
      if (V.pdf) return V.pdf.go(p, 0);
      while (i < U.length - 1 && (U[i].pe || U[i].p) < p) i++;
      at(i); $('gdvM').textContent = U[i].p > p ? p + '쪽에는 담긴 글이 없어 다음 내용을 보여 줍니다.' : '';
    });
    m.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); return shut(); }
      if (e.key !== 'Tab') return;
      var f = [].filter.call(m.querySelectorAll('button,input,a,[tabindex]'), function (x) { return x.offsetParent; }), a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    });
    return m;
  }
  function shut() { if (V.pdf) V.pdf.close(); V.shut = true; $('gdView').style.display = 'none'; document.body.style.overflow = ''; if (V.from) V.from.focus(); }
  // 찾은 대목이 원본의 어디에 있는지 [[쪽, 위, 아래, 왼쪽, 오른쪽], …]. 자리를 모르는 글이면 그 항목이 시작하는 쪽
  function spots(d, u, best, word) {
    var L = u.t.split('\n'), a = 0, z = L.length;
    if (word) { a = L.findIndex(function (l) { return flat(l).indexOf(flat(word)) >= 0; }); if (a < 0) a = 0; else z = a + 1; }
    else if (best) { a = best.a; z = best.z; while (z - a > 1 && mk(L[a]).indexOf('<mark') < 0) a++; while (z - a > 1 && mk(L[z - 1]).indexOf('<mark') < 0) z--; }
    var B = (u.b || []).slice(a, z).filter(Boolean).map(function (b) { return [u.p + b[0], b[1], b[2], b[3], b[4]]; });
    if (B.length) return B;
    for (var i = d.units.indexOf(u); u.p === 1 && i >= 0; i--) { var o = (d.units[i].b || []).filter(Boolean).pop(); if (o) return [[d.units[i].p + o[0], o[1], 0, 0, 0]]; }      // 쪽이 없는 한글 파일: 바로 앞 항목이 끝난 자리
    return [[u.p, 0, 0, 0, 0]];
  }
  function original(r) {
    var d = r.x.d, m = viewer(), U = d.units;
    var v = V = { d: d, hit: U.indexOf(r.x.u), from: document.activeElement, spots: spots(d, r.x.u, r.best, r.word) };
    $('gdvT').textContent = d.title;
    $('gdvS').textContent = [d.shared ? '이용자 공유 자료' : d.by, d.date ? ymd(d.date) + ' 발행' : '', d.shared || paged(d) ? '' : '한글 파일을 옮긴 화면이라 원본과 모양이 조금 다를 수 있습니다'].filter(Boolean).join(' · ');
    $('gdvB').innerHTML = '<div class="end">원본을 여는 중입니다.</div>'; $('gdvM').textContent = '';
    m.style.display = 'flex'; document.body.style.overflow = 'hidden'; $('gdvB').focus({ preventScroll: true });
    (d.shared || !PDF ? Promise.resolve({}) : PDF.index()).then(function (X) { if (V !== v || v.shut) return; v.x = X[d.id]; if (v.x) paper(); else text(); });
  }
  function tools() {
    var on = !!V.pdf, n = on ? V.pdf.pages : Math.max.apply(null, V.d.units.map(function (u) { return u.pe || u.p || 1; }));
    V.last = n; $('gdvF').style.display = on || paged(V.d) ? '' : 'none'; $('gdvN').textContent = num(n); $('gdvP').max = n;
    $('gdvZ').style.display = on ? '' : 'none'; $('gdvK').style.display = V.x ? '' : 'none'; $('gdvK').textContent = on ? '글자로 보기' : '원본으로 보기';
    $('gdvB').classList.toggle('pdf', on); $('gdvM').textContent = '';
  }
  function hitPage() { V.pdf.go(V.spots[0][0], V.spots[0][1]); }
  function paper() {
    var v = V; $('gdvB').classList.add('pdf');
    v.pdf = PDF.open($('gdvB'), v.d.id, v.x, v.spots.filter(function (s) { return s[2]; }), {
      page: function (n) { if (document.activeElement !== $('gdvP')) $('gdvP').value = n; },
      error: function (t) { if (V === v && v.pdf) { text(); $('gdvM').textContent = t + ' 대신 글자로 보여 줍니다.'; } }
    });
    tools(); $('gdvP').value = v.spots[0][0]; hitPage();
  }
  function text() { if (V.pdf) V.pdf.close(); V.pdf = null; tools(); at(V.hit); }
  function at(i) {
    V.a = Math.max(0, i - 1); V.z = Math.min(V.d.units.length, i + STEP); $('gdvM').textContent = '';
    paint();
    var B = $('gdvB'), s = B.querySelector('[data-i="' + i + '"]'), k = i === V.hit && s.querySelector('mark'), top = B.getBoundingClientRect().top;
    B.scrollTop += s.getBoundingClientRect().top - top - 8;
    if (k && k.getBoundingClientRect().top - top > B.clientHeight * 0.8) B.scrollTop += k.getBoundingClientRect().top - top - 90;      // 찾은 말이 아래쪽에 있으면 그 줄까지
    $('gdvP').value = V.d.units[i].p || 1;
  }
  function paint() {
    var d = V.d, U = d.units, h = '', plain = function (s) { return esc(s); };
    if (V.a > 0) h += '<button type="button" class="mo" data-v="up">앞 내용 더 보기</button>';
    for (var i = V.a; i < V.z; i++) {
      var u = U[i], hit = i === V.hit;
      h += '<section data-i="' + i + '"' + (hit ? ' class="hit"' : '') + '><div class="pg">' + (hit ? '<b>찾은 대목</b> ' : '') + esc(span(d, u)) + '</div>' + (u.k > 1 ? '' : '<h4>' + esc(u.title) + '</h4>') + '<div class="tx">' + (u.q ? AN : '') + window.NLRC_PREC.doc(untitled(u, u.t), hit ? mk : plain, 'wrap') + '</div>' + (u.o ? '<div class="gd-note">스캔본을 문자인식한 글이라 오탈자가 있을 수 있습니다.</div>' : '') + '</section>';
    }
    if (V.z < U.length) h += '<button type="button" class="mo" data-v="down">뒤 내용 더 보기</button>';
    else h += '<div class="end">자료의 끝입니다.' + (d.shared ? (U[0].q ? ' 담당자 이름·연락처와 민원번호는 뺐습니다.' : '') : ' 표지·차례·간지는 뺐고, 그림은 나오지 않습니다.') + '</div>';
    $('gdvB').innerHTML = h;
  }

  // ---------- 수록 자료 · 검색 지침 ----------
  var INFO = '';
  function info(k) {
    if (INFO === k) { INFO = ''; $('gdInfo').innerHTML = ''; return; }
    INFO = k;
    var h = '';
    if (k === 'list') {
      h = '<h3>수록 자료 ' + D.docs.length + '종 <small>분야별 가나다순</small></h3><div class="gd-tbl gd-docs"><table><thead><tr><th>자료(누르면 그 자료에서만 찾기)</th><th>종류</th><th>발행</th><th>낸 곳</th><th>항목</th></tr></thead>' +
        byCat().map(function (g) {
          return '<tbody><tr class="cat"><th colspan="5" scope="rowgroup">' + esc(g[0]) + ' <span>' + g[1].length + '종</span></th></tr>' + g[1].map(function (d) {
            return '<tr><td><button type="button" data-doc="' + esc(d.id) + '">' + esc(d.title) + '</button>' + isNew(d) + '</td><td>' + esc(d.kind) + (d.sort ? ' · ' + esc(d.sort) : '') + '</td><td>' + (d.shared ? ymd(d.at) + ' 공유' : ymd(d.date) || '표시 없음') + '</td><td>' + esc(d.by) + '</td><td>' + num(d.units.length) + '</td></tr>';
          }).join('') + '</tbody>';
        }).join('') + '</table></div>';
    } else {
      h = '<h3>검색 지침</h3><ol>' + I.rules.map(function (r) { return '<li><b>' + esc(r[0]) + '.</b> ' + esc(r[1]) + '</li>'; }).join('') + '</ol>' +
        '<h3>개념 사전 ' + I.concepts.length + '개</h3><div class="gd-tbl"><table><thead><tr><th>개념</th><th>질문에 이런 말이 있으면</th><th>자료에서 함께 찾는 말</th></tr></thead><tbody>' +
        I.concepts.map(function (c) { return '<tr><td>' + esc(c.id) + '</td><td>' + esc(c.say.join(', ')) + '</td><td>' + esc(Object.keys(c.find).join(', ')) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<h3>유효성 주의 표시</h3><ul>' + I.cautions.map(function (c) { return '<li><b>' + esc(c.id) + '</b> ' + esc(c.note) + '</li>'; }).join('') + '</ul>';
    }
    $('gdInfo').innerHTML = '<div class="lw-card gd-guide">' + h + '</div>';
  }

  // ---------- 「행정해석, 판례 검색」 본문의 관련 자료 ----------
  // 사건번호나 회시번호(날짜까지)가 자료에 적혀 있는 것만 잇습니다. 주제가 비슷해 보인다는 추정은 하지 않습니다.
  var IX = null, CASENO = /(?<!\d)(?:19|20|42)?\d{2}(?:구합|구단|가합|가단|가소|카합|고단|고합|고정|재누|재나|재다|헌[가나다라마바사]|[가-힣])\d{1,7}(?!\d)/g;
  var flat = function (s) { return String(s || '').replace(/[^0-9a-zA-Z가-힣]/g, ''); };
  var caseKey = function (s) { return s.replace(/^19(?=\d\d[가-힣])/, ''); };
  // 글에 적힌 회시번호들 [번호, 날짜]. 부서 번호는 해마다 다시 시작하므로 날짜가 바로 뒤에 적힌 것만
  function replies(t) {
    var o = [], m; t = t.replace(/[‐-―−‒]/g, '-'); var re = /([가-힣]{2,14}(?:\([가-힣]{1,8}\))?)\s*-?\s*((?:\d{5}\s*-\s*)?\d{1,5})\s*[,(]?\s*[’‘'ʼ]?((?:19|20)?\d{2})\s*[.\-년]\s*(\d{1,2})\s*[.\-월]\s*(\d{1,2})(?!\d)/g;
    while ((m = re.exec(t))) o.push([flat(m[1] + m[2]), (m[3].length === 2 ? (+m[3] > 50 ? '19' : '20') + m[3] : m[3]) + '-' + ('0' + m[4]).slice(-2) + '-' + ('0' + m[5]).slice(-2), m[1] + ('-' + m[2]).replace(/^-(\d{5})\s*-/, ' $1-')]);
    return o;
  }
  function near(a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) <= 31 * 864e5; }
  function index(d) {
    if (IX) return IX;
    IX = { c: new Map(), r: new Map() };
    var put = function (m, k, v) { var l = m.get(k); if (!l) m.set(k, [v]); else if (l[l.length - 1].u !== v.u) l.push(v); };
    d.docs.forEach(function (doc) {
      doc.units.forEach(function (u) {
        if (u.j) put(IX.c, caseKey(u.j[2].split(/[,\s]/)[0]), { d: doc, u: u, own: 1 });
        (u.c || []).forEach(function (c) { c[0].split(/,\s*/).forEach(function (n) { put(IX.r, flat(n), { d: doc, u: u, at: c[1], own: 1 }); }); });
        (u.t.match(CASENO) || []).forEach(function (n) { put(IX.c, caseKey(n), { d: doc, u: u }); });
        replies(u.t).forEach(function (r) { put(IX.r, r[0], { d: doc, u: u, at: r[1] }); });
      });
    });
    return IX;
  }
  // x { set, no, date, text } → { own: 이 판결·회시를 실은 자료, cited: 본문에 인용된 판결·회시를 실은 자료 } 의 [[자료, 항목, 번호], …]
  function find(d, x) {
    var X = index(d), seen = new Set(), own = [], cited = [], mine = {};
    var add = function (to, l, n, at) { (l || []).slice().sort(function (a, b) { return (b.own || 0) - (a.own || 0) || (b.d.date || '').localeCompare(a.d.date || ''); }).forEach(function (v) { if (seen.has(v.u) || at && !(v.at && near(v.at, at))) return; seen.add(v.u); to.push([v.d, v.u, n]); }); };
    if (x.set === 'i') { String(x.no || '').split(/,\s*/).forEach(function (n) { mine[flat(n)] = 1; if (n && x.date) add(own, X.r.get(flat(n)), n, x.date); }); }
    else (String(x.no || '').match(CASENO) || []).forEach(function (n) { mine[caseKey(n)] = 1; add(own, X.c.get(caseKey(n)), n); });
    var once = {};
    (String(x.text || '').match(CASENO) || []).forEach(function (n) { var k = caseKey(n); if (mine[k] || once[k]) return; once[k] = 1; add(cited, (X.c.get(k) || []).filter(function (v) { return v.own; }), n); });
    if (x.set === 'i') replies(String(x.text || '')).forEach(function (r) { if (mine[r[0]] || once[r[0]]) return; once[r[0]] = 1; add(cited, (X.r.get(r[0]) || []).filter(function (v) { return v.own; }), r[2], r[1]); });
    return { own: join(own), cited: join(cited) };
  }
  // 같은 자료, 같은 제목, 같은 판결의 조각은 한 줄로 → [자료, [쪽 묶음, …], [번호, …]]
  function join(l) {
    var by = {}, o = [];
    l.forEach(function (v) {
      var k = v[0].id + '\n' + v[1].title + '\n' + (v[1].j ? v[1].j[2] : ''), g = by[k];
      if (!g) o.push(g = by[k] = [v[0], [], []]);
      g[1].push(v[1]); if (g[2].indexOf(v[2]) < 0) g[2].push(v[2]);
    });
    return o.map(function (g) { return [g[0], paged(g[0]) ? ranges(g[1]) : [{ u: g[1][0] }], g[2]]; });
  }
  // 상자 자리를 먼저 두고, 자료를 받아 찾으면 채웁니다. 없으면 자리도 지웁니다
  var SLOT = 0, LINK = {};
  function related(x) {
    if (!window.KEY) return '';
    var id = 'gdRel' + ++SLOT;
    data().then(function (d) {
      var r = find(d, x), el = $(id); if (!el) return;
      if (!r.own.length && !r.cited.length) return el.remove();
      var n = 0;
      var open = function (v, r, t) { var k = id + '-' + n++; LINK[k] = [v[0], r.u, v[2][0]]; return '<button type="button" data-gd-open="' + k + '"' + (t.length > 60 ? ' title="' + esc(t) + '">' + esc(t.slice(0, 58).trim()) + '…' : '>' + esc(t)) + '</button>'; };
      // 떨어진 쪽이 있으면 쪽마다 눌러 그 자리를 엽니다
      var li = function (v, tell) {
        var R = v[1], at = !R[0].a ? '' : ', 파일 ' + (R.length > 1 ? R.map(function (r) { return open(v, r, pages(r)); }).join(', ') : pages(R[0])) + '쪽';
        return '<li>' + open(v, R[0], R[0].u.title) + '<span>' + esc('「' + v[0].title + '」' + (v[0].date ? ', ' + ymd(v[0].date) : '')) + at + (tell ? ' · ' + esc(v[2].join(', ')) : '') + '</span></li>';
      };
      var list = function (l, max, tell, more) { return '<ul>' + l.slice(0, max).map(function (v) { return li(v, tell); }).join('') + '</ul>' + (l.length > max ? '<details><summary>' + more + ' ' + num(l.length - max) + '건 더 보기</summary><ul>' + l.slice(max, 60).map(function (v) { return li(v, tell); }).join('') + '</ul></details>' : ''); };
      el.innerHTML = '<div class="gr-h">관련 자료 <span>「지침/매뉴얼」의 매뉴얼·지침·질의회시집</span></div>' +
        (r.own.length ? '<div class="gr-t">' + (x.set === 'i' ? '이 회시가' : '이 사건이') + ' 실리거나 인용된 자료 ' + num(r.own.length) + '건</div>' + list(r.own, 4, false, '자료') : '') +
        (r.cited.length ? '<details class="gr-c"' + (r.own.length ? '' : ' open') + '><summary>본문에 인용된 판례·해석을 실은 자료 ' + num(r.cited.length) + '건</summary>' + list(r.cited, 5, true, '자료') + '</details>' : '');
      el.hidden = false;
    }).catch(function () { var el = $(id); if (el) el.remove(); });
    return '<div class="gr" id="' + id + '" hidden></div>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-gd-open]'), v = b && LINK[b.dataset.gdOpen]; if (!v) return;
    original({ x: { d: v[0], u: v[1] }, word: v[2] });
  });
  // 「자료 검색」 탭으로 옮겨 같은 말로 찾습니다
  function search(q) {
    location.hash = '#guide'; var n = 0;
    (function f() { var b = ON && $('gdQ'); if (!b) { if (n++ < 200) setTimeout(f, 150); return; } b.value = q; run(true); })();
  }

  // 「공유」(send.js)로 보낼 내용과, 받은 사람이 그 자리를 여는 길(chat.js 의 go)
  (window.NLRC_SHARES = window.NLRC_SHARES || {}).guide = function (b) {
    var r = R.list[+b.closest('.gd-card').dataset.n], u = r.x.u, d = r.x.d;
    return { title: u.title || d.title, cite: source(d, u), text: (u.q ? '답변내용\n' : '') + whole(d, u).map(function (x) { return x.t; }).join('\n') + (u.o ? '\n\n(스캔본을 문자인식한 글이라 오탈자가 있을 수 있습니다. 인용할 때는 원본을 확인하세요.)' : ''), app: d.shared ? 'share|' + d.shared : 'guide|' + d.id + '|' + (u.p || 0) + '|' + u.title.slice(0, 150) };
  };
  function openAt(id, p, title) {
    return data().then(function () {
      var d = BASE.filter(function (x) { return x.id === id; })[0]; if (!d) throw new Error('자료를 찾지 못했습니다. 새로고침(F5) 후 다시 열어 주세요.');
      var U = d.units.filter(function (x) { return (x.p || 0) === p; }), u = U.filter(function (x) { return x.title.slice(0, 150) === title; })[0] || d.units.filter(function (x) { return x.title.slice(0, 150) === title; })[0] || U[0] || d.units[0];
      original({ x: { d: d, u: u } });
    });
  }
  window.NLRC_GUIDES = {
    related: related, search: search, at: openAt,
    show: function (on) { ON = on; w.style.display = on ? 'block' : 'none'; if (on) { open(); addShared(); } }
  };
})();
