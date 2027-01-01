// 「회원사 각종 서식 및 규정」 탭 안의 「공공기관 자료」. forms.js 보다 먼저 불러야 합니다.
// 알리오(공공기관 경영정보 공개시스템)에 공개된 규정과 단체협약이라 기관명을 그대로 씁니다. 본문은 docs/pubrules 에 있고(tools/pubrules/build.js 로 만듦), 원본 파일은 알리오로 연결합니다.
// 회원사 서류와는 자료도 화면도 섞이지 않습니다. 찾기와 비교는 브라우저 안에서 합니다.
(function () {
  'use strict';
  var NAMES = { 고용형태별: '고용형태별(기간제·공무직 등)', 복무근로시간: '복무·근로시간', 보수급여: '보수·급여', 징계상벌: '징계·상벌' };
  var IX = null, Z = {}, H = null, el = null, dlg = null, RUN = 0, HITS = [], SHOWN = 0, CMP = null, COLS = [], CS = 0, timer = 0, KEY = '';
  var NOMIN = '확인하지 못함';
  var PAGE = 40, WIDE = 20;
  var $ = function (id) { return document.getElementById(id); };
  function gname(i) { return NAMES[IX.groups[i]] || IX.groups[i]; }
  function gun(buf) { return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json(); }
  function get(n) { return fetch('pubrules/' + n + '.gz?v=' + (IX ? IX.at + IX.pactAt : Date.now())).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).catch(function () { throw new Error('공공기관 자료를 불러오지 못했습니다.'); }); }
  // 압축된 채로만 기억하고 쓸 때마다 풉니다(본문을 모두 풀어 두면 수백 MB가 됩니다)
  function shard(n) { Z[n] = Z[n] || get(n).catch(function (e) { delete Z[n]; throw e; }); return Z[n].then(gun); }

  function mount(box, dialog, helpers) {
    el = box; dlg = dialog; H = helpers;
    if (IX && el.innerHTML) return;
    el.innerHTML = '<div class="lw-card lw-empty">공공기관 자료를 불러오는 중입니다.</div>';
    (IX ? Promise.resolve() : get('index').then(gun).then(function (d) {
      IX = d; d.docs = d.docs.map(function (x, i) { return { i: i, o: x[0], org: d.orgs[x[0]][0], type: d.orgs[x[0]][1], min: d.orgs[x[0]][2] || NOMIN, g: x[1], title: x[2], day: x[3], seq: x[4], s: x[5], note: d.notes[x[6]], ocr: x[7], ck: H.flat(d.orgs[x[0]][0]) }; });
    })).then(function () { if (el && el.isConnected) draw(); }).catch(function (e) { if (el) el.innerHTML = '<div class="lw-card lw-empty">' + H.esc(e.message) + ' <button type="button" data-pa="again">다시 불러오기</button></div>'; });
  }
  function wipe() { RUN++; CS++; clearTimeout(timer); HITS = []; COLS = []; CMP = null; el = null; }
  function pact(x) { return IX.groups[x.g] === '단체협약'; }      // 임금협약·보충협약도 이 분류에 있습니다
  function day(x) { var d = x.day.split('-'); return d.length === 3 ? H.ymd(x.day) : d[0] + '년' + (d[1] ? ' ' + +d[1] + '월' : ''); }      // 파일명에 연도나 월까지만 적힌 협약이 있습니다
  function groups(sel, all) { return (all ? '<option value="">모든 분류</option>' : '') + IX.groups.map(function (g, i) { return '<option value="' + i + '"' + (String(i) === String(sel) ? ' selected' : '') + '>' + H.esc(gname(i)) + '</option>'; }).join(''); }
  // 주무부처마다 기관이 몇 곳인지. 이름은 재정경제부의 공공기관 지정현황에 적힌 그대로입니다
  function mins() {
    var M = {}; IX.orgs.forEach(function (o) { var m = o[2] || NOMIN; M[m] = (M[m] || 0) + 1; });
    return Object.keys(M).sort(function (a, b) { return a === NOMIN ? 1 : b === NOMIN ? -1 : H.ko(a, b); }).map(function (m) { return [m, M[m]]; });
  }
  function types() { return H.uniq(IX.orgs.map(function (o) { return o[1]; })).sort(H.ko); }

  // ---------- 목록과 찾기 ----------
  function draw() {
    el.innerHTML = '<div class="panel"><div class="lw-top"><input type="search" id="pbQ" placeholder="조항 찾기: 예) 경조휴가, 임금피크제, 직위해제" aria-label="조항 찾기">' +
      '<input type="search" id="pbOrg" class="pb-org" list="pbOrgs" placeholder="기관명" aria-label="기관명"><datalist id="pbOrgs">' + IX.orgs.map(function (o) { return '<option value="' + H.esc(o[0]) + '">'; }).join('') + '</datalist>' +
      '<select id="pbType" aria-label="기관유형"><option value="">모든 기관유형</option>' + types().map(function (t) { return '<option>' + H.esc(t) + '</option>'; }).join('') + '</select>' +
      '<select id="pbMin" aria-label="주무부처"><option value="">모든 주무부처</option>' + mins().map(function (m) { return '<option value="' + H.esc(m[0]) + '">' + H.esc(m[0]) + ' (' + m[1] + '곳)</option>'; }).join('') + '</select>' +
      '<select id="pbG" aria-label="분류">' + groups('', true) + '</select><select id="pbYear" aria-label="연도">' + H.years(IX.docs, '') + '</select><button type="button" class="primary" data-pa="cmp">각사별 비교</button></div>' +
      '<div class="lw-hint" id="pbHint" role="status"></div></div><div id="pbList"></div>' +
      '<div class="fm-none">출처: <a href="https://www.alio.go.kr" target="_blank" rel="noopener">알리오(공공기관 경영정보 공개시스템)</a>에 공개된 내부규정(' + H.ymd(IX.at) + ' 수집)과 단체협약·임금협약·보충협약(' + H.ymd(IX.pactAt) + ' 수집). 그 뒤에 바뀐 내용은 들어 있지 않으니 「알리오 원문」에서 확인해 주세요. 단체협약은 알리오 첫 화면으로 연결되니 기관명으로 찾아 주세요. 협약의 기준일은 파일명에 적힌 날짜입니다. 주무부처는 <a href="https://www.data.go.kr/data/15088742/fileData.do" target="_blank" rel="noopener">재정경제부 공공기관 지정현황(2026. 6. 17.)</a>에 적힌 이름입니다. 거기에 없는 기관은 예전 지정 자료나 그 기관의 규정에서 확인했고, 부처 이름이 바뀐 곳은 지금 이름으로 적었습니다.</div>';
    $('pbQ').addEventListener('input', later); $('pbOrg').addEventListener('input', later);
    $('pbType').addEventListener('change', find); $('pbG').addEventListener('change', find); $('pbMin').addEventListener('change', find); $('pbYear').addEventListener('change', find);
    find();
  }
  function later() { clearTimeout(timer); timer = setTimeout(find, 400); }
  function some(o, t, g, m, y) {
    o = H.flat(o || '');
    var own = o && IX.docs.some(function (x) { return x.ck === o; });      // 이름이 꼭 맞는 기관이 있으면 그 기관만
    return IX.docs.filter(function (x) { return (!o || (own ? x.ck === o : x.ck.indexOf(o) >= 0)) && (!t || x.type === t) && (g === '' || x.g === +g) && (!m || x.min === m) && (!y || H.yearOf(x) === y); });
  }
  async function scan(D, on, live, each) {                    // 본문이 든 묶음을 차례로 풀어 each(서류, 조항들)
    var S = {}, ks; D.forEach(function (x) { if (x.s >= 0) (S[x.s] = S[x.s] || []).push(x); });
    ks = Object.keys(S); ks.slice(0, 4).forEach(function (k) { shard0(k); });
    for (var i = 0; i < ks.length; i++) {
      if (ks[i + 4]) shard0(ks[i + 4]);
      var T = await shard(ks[i]); if (!live()) return false;
      S[ks[i]].forEach(function (x) { each(x, T[x.i].map(function (a, k) { return { no: a[0], title: a[1], text: a[2], extra: a[3], key: a[4], k: k }; })); });
      on(i + 1, ks.length);
    }
    return true;
  }
  function shard0(k) { if (!Z[k]) { Z[k] = get(k); Z[k].catch(function () { delete Z[k]; }); } }      // 미리 받기만
  function find() {
    clearTimeout(timer);
    if (!el || !$('pbQ')) return;
    var run = ++RUN, q = H.terms($('pbQ').value), D = some($('pbOrg').value, $('pbType').value, $('pbG').value, $('pbMin').value, $('pbYear').value), hint = $('pbHint');
    HITS = []; SHOWN = 0; $('pbList').innerHTML = '';
    if (!q.length) {
      HITS = D.map(function (x) { return { x: x }; });
      hint.textContent = '기관 ' + orgs(D).toLocaleString('ko-KR') + '곳, 자료 ' + D.length.toLocaleString('ko-KR') + '건';
      return more();
    }
    var fq = q.map(H.flat), n = 0, re = H.reOf(q), have = 0;
    hint.textContent = '찾는 중입니다.';
    scan(D, function (i, all) { if (i < all) hint.textContent = '찾는 중입니다(' + Math.round(i / all * 100) + '%). 지금까지 조항 ' + n.toLocaleString('ko-KR') + '개'; if (SHOWN < PAGE && HITS.length > SHOWN) more(PAGE - SHOWN); }, function () { return run === RUN && !!el; }, function (x, A) {
      var pre = H.flat(x.org + x.title);
      var hit = A.filter(function (a) { var t = H.flat(a.title + a.text), own = false; return fq.every(function (k) { var i = t.indexOf(k) >= 0; own = own || i; return i || pre.indexOf(k) >= 0; }) && own; });
      if (!hit.length && !fq.every(function (k) { return pre.indexOf(k) >= 0; })) return;
      n += hit.length; have++;
      HITS.push({ x: x, more: Math.max(0, hit.length - 5), re: re, hit: hit.slice(0, 5).map(function (a) { a.text = H.cut(a.text, re); return a; }) });      // 한 규정에서 다섯 조까지
    }).then(function (ok) {
      if (!ok) return;
      D.forEach(function (x) { if (x.s < 0 && fq.every(function (k) { return H.flat(x.org + x.title).indexOf(k) >= 0; })) { HITS.push({ x: x }); have++; } });
      hint.textContent = '자료 ' + have.toLocaleString('ko-KR') + '건에서 조항 ' + n.toLocaleString('ko-KR') + '개를 찾았습니다.';
      if (!HITS.length) $('pbList').innerHTML = '<div class="lw-card lw-empty">찾는 말이 모두 들어 있는 조항이 없습니다. 낱말을 줄여 보세요.</div>'; else more(Math.max(0, PAGE - SHOWN));
    }).catch(function (e) { if (run === RUN && el) hint.textContent = e.message + ' 다시 찾아 주세요.'; });
  }
  function orgs(D) { return H.uniq(D.map(function (x) { return x.o; })).length; }
  function more(n) {
    if (n === undefined) n = PAGE;
    var box = $('pbList'), b = box.querySelector('.pb-more'); if (b) b.remove();
    box.insertAdjacentHTML('beforeend', HITS.slice(SHOWN, SHOWN + n).map(card).join(''));
    SHOWN = Math.min(HITS.length, SHOWN + n);
    if (SHOWN < HITS.length) box.insertAdjacentHTML('beforeend', '<div class="pb-more"><button type="button" data-pa="more">' + PAGE + '건 더 보기(' + (HITS.length - SHOWN).toLocaleString('ko-KR') + '건 남음)</button></div>');
    if (!HITS.length && !$('pbQ').value.trim()) box.innerHTML = '<div class="lw-card lw-empty">조건에 맞는 자료가 없습니다.</div>';
  }
  function meta(x) { return [gname(x.g), x.min === NOMIN ? '' : x.min, x.type, x.day ? (pact(x) ? '기준일 ' : '재·개정 ') + day(x) : '', x.ocr ? '스캔본 인식(원문 확인)' : ''].filter(Boolean).map(H.esc).join(' · '); }
  function url(x) { return 'https://www.alio.go.kr' + (x.seq ? '/occasional/ruleDtl.do?seq=' + x.seq : ''); }
  function link(x) { return '<a class="pb-src" href="' + url(x) + '" target="_blank" rel="noopener">알리오' + (x.seq ? ' 원문' : '') + '</a>'; }
  function card(h) {
    var x = h.x, re = h.re;
    return '<div class="lw-card fm-doc" data-pi="' + x.i + '"><div class="fm-h"><h3>' + H.hl(x.org, re) + ' <small>' + H.hl(x.title, re) + '</small></h3><button type="button" data-pa="view"' + (x.s < 0 ? ' disabled' : '') + '>전체 보기</button>' + link(x) + '</div><div class="sh-meta">' + meta(x) + '</div>' +
      (x.note ? '<div class="fm-warn">' + H.esc(x.note) + '</div>' : '') + (x.s < 0 ? '<div class="fm-warn">글자를 읽을 수 없는 파일이라 검색과 비교에 나오지 않습니다. 알리오에서 확인해 주세요.</div>' : '') +
      (h.hit || []).map(function (a) { return art(a, re); }).join('') + (h.more ? '<div class="sh-meta">이 자료에 찾는 말이 든 조항이 ' + h.more + '개 더 있습니다. 「전체 보기」에서 확인해 주세요.</div>' : '') + '</div>';
  }
  function art(a, re, whole) {
    return '<div class="fm-art"><div class="fm-h"><b>' + H.hl(H.headOf(a), re) + '</b>' + (a.extra ? '<span class="sh-meta">' + H.esc(a.extra) + '</span>' : '') + (a.key ? '<button type="button" class="fm-sm" data-pa="cmp" data-key="' + H.esc(a.key) + '">각사별 비교</button>' : '') + '</div><div class="fm-tx">' + H.hl(a.text, re) + '</div></div>';
  }
  function view(x) {
    var c = ++CS, re = $('pbQ') ? H.reOf(H.terms($('pbQ').value)) : null; CMP = null;
    dlg.className = ''; dlg.innerHTML = H.top(H.esc(x.org) + ' ' + H.esc(x.title), meta(x)) + '<div class="fm-bd" data-pi="' + x.i + '"><p>' + link(x) + '</p>' + (x.note ? '<div class="fm-warn">' + H.esc(x.note) + '</div>' : '') + '<div id="pbView" class="lw-empty">본문을 불러오는 중입니다.</div></div>';
    if (!dlg.open) dlg.showModal();
    scan([x], function () { }, function () { return c === CS && dlg.open; }, function (x, A) { var v = $('pbView'); v.className = ''; v.innerHTML = A.map(function (a) { return art(a, re); }).join(''); })
      .catch(function (e) { if (c === CS && $('pbView')) $('pbView').textContent = e.message; });
  }

  // ---------- 각사별 비교 ----------
  function compare(key, g) {
    CMP = { key: key || '', g: g === undefined || g === '' ? 0 : +g, types: [], mins: [], year: '', word: '', orgs: [] };
    var t = $('pbOrg') && $('pbOrg').value.trim(), ty = $('pbType') && $('pbType').value; if (ty) CMP.types = [ty];
    var mi = $('pbMin') && $('pbMin').value; if (mi) CMP.mins = [mi]; CMP.year = $('pbYear') ? $('pbYear').value : '';
    if (t && !key) { var o = named(t); if (o >= 0) CMP.orgs = [o]; }
    dlg.className = 'wide';
    dlg.innerHTML = H.top('각사별 비교', '공공기관 규정과 단체협약의 같은 조항을 기관별로 나란히 봅니다') + '<div class="fm-ctl"><label>분류<select id="pcG"><option value="' + IX.groups.length + '"' + (CMP.g === IX.groups.length ? ' selected' : '') + '>전체 규정·단체협약</option>' + groups(CMP.g) + '</select></label><label>조항<select id="pcKey"></select></label><label>연도<select id="pcYear"></select></label><label>직접 찾기<input type="search" id="pcWord" placeholder="예) 경조금"></label><label>기관 선택<input type="search" id="pcOrg" list="pbOrgs2" placeholder="기관명을 넣으면 그 기관만 비교"></label><datalist id="pbOrgs2">' + IX.orgs.map(function (o) { return '<option value="' + H.esc(o[0]) + '">'; }).join('') + '</datalist></div>' +
      '<fieldset class="fm-biz" id="pcType"><legend>기관유형 <small>선택하지 않으면 모든 유형</small></legend>' + types().map(function (t) { return '<label><input type="checkbox" value="' + H.esc(t) + '"' + (CMP.types.indexOf(t) >= 0 ? ' checked' : '') + '>' + H.esc(t) + '</label>'; }).join('') + '</fieldset>' +
      '<fieldset class="fm-biz" id="pcMin"><legend>주무부처 <small>선택하지 않으면 모든 부처</small></legend>' + mins().map(function (m) { return '<label><input type="checkbox" value="' + H.esc(m[0]) + '"' + (CMP.mins.indexOf(m[0]) >= 0 ? ' checked' : '') + '>' + H.esc(m[0]) + ' (' + m[1] + '곳)</label>'; }).join('') + '</fieldset><div class="fm-chips" id="pcOrgs"></div><div class="fm-bd" id="pcBody"></div>';
    $('pcG').addEventListener('change', function () { CMP.g = +this.value; yrs(); keys(); show(); });
    $('pcYear').addEventListener('change', function () { CMP.year = this.value; show(); });
    $('pcMin').addEventListener('change', function () { CMP.mins = [].map.call(this.querySelectorAll('input:checked'), function (c) { return c.value; }); show(); });
    $('pcKey').addEventListener('change', function () { CMP.key = this.value; CMP.word = $('pcWord').value = ''; show(); });
    $('pcWord').addEventListener('input', function () { CMP.word = this.value.trim(); clearTimeout(timer); timer = setTimeout(show, 400); });
    $('pcType').addEventListener('change', function () { CMP.types = [].map.call(this.querySelectorAll('input:checked'), function (c) { return c.value; }); show(); });
    $('pcOrg').addEventListener('input', function () { var o = named(this.value); if (o < 0) return; if (CMP.orgs.indexOf(o) < 0) CMP.orgs.push(o); this.value = ''; show(); });
    $('pcOrg').addEventListener('keydown', function (e) {      // 이름 일부만 넣고 엔터를 치면 맞는 기관이 하나일 때 넣습니다
      if (e.key !== 'Enter') return; var k = H.flat(this.value), m = k ? IX.orgs.map(function (o, i) { return i; }).filter(function (i) { return H.flat(IX.orgs[i][0]).indexOf(k) >= 0; }) : [];
      if (m.length === 1) { if (CMP.orgs.indexOf(m[0]) < 0) CMP.orgs.push(m[0]); this.value = ''; show(); }
    });
    yrs(); keys(); show();
    if (!dlg.open) dlg.showModal();
  }
  function whole() { return CMP.g === IX.groups.length; }      // 「전체 규정·단체협약」을 골랐는지
  function yrs() {
    var D = IX.docs.filter(function (x) { return whole() || x.g === CMP.g; });
    if (CMP.year && !D.some(function (x) { return H.yearOf(x) === CMP.year; })) CMP.year = '';
    $('pcYear').innerHTML = H.years(D, CMP.year);
  }
  function named(v) { v = H.flat(v); return v ? IX.orgs.findIndex(function (o) { return H.flat(o[0]) === v; }) : -1; }
  function keys() {
    var K = IX.keys[CMP.g].slice();
    if (!CMP.key || !K.some(function (k) { return k[0] === CMP.key; })) { if (KEY === CMP.key && CMP.key) K.push([CMP.key, 0]); else CMP.key = K.length ? K[0][0] : ''; }
    $('pcKey').innerHTML = K.map(function (k) { return '<option value="' + H.esc(k[0]) + '"' + (k[0] === CMP.key ? ' selected' : '') + '>' + H.esc(k[0]) + (k[1] ? ' (' + k[1] + '곳)' : '') + '</option>'; }).join('');
  }
  function show() {
    clearTimeout(timer); if (!CMP || !$('pcBody')) return;
    var c = ++CS, M = CMP, re = M.word ? H.reOf([M.word]) : null, k = H.flat(M.word), rx = H.RE[M.key], loose = [], none = 0;
    var D = IX.docs.filter(function (x) { return x.s >= 0 && (whole() || x.g === M.g) && (!M.types.length || M.types.indexOf(x.type) >= 0) && (!M.mins.length || M.mins.indexOf(x.min) >= 0) && (!M.year || H.yearOf(x) === M.year) && (!M.orgs.length || M.orgs.indexOf(x.o) >= 0); });
    $('pcOrgs').innerHTML = M.orgs.map(function (o) { return '<button type="button" class="tab sm on" data-pa="org" data-o="' + o + '" title="비교에서 빼기">' + H.esc(IX.orgs[o][0]) + ' ×</button>'; }).join('');
    COLS = []; $('pcBody').innerHTML = '<div class="lw-empty" role="status">조항을 찾는 중입니다.</div>';
    scan(D, function (i, all) { if (i < all) $('pcBody').firstChild.textContent = '조항을 찾는 중입니다(' + Math.round(i / all * 100) + '%).'; }, function () { return c === CS && dlg.open && !!$('pcBody'); }, function (x, A) {
      A = A.filter(function (a) { return !a.extra; });
      var hit = A.filter(function (a) { return M.word ? H.flat(a.title).indexOf(k) >= 0 : a.key === M.key; });
      if (hit.length) return COLS.push({ x: x, hit: hit });
      hit = A.filter(function (a) { return M.word ? H.flat(a.text).indexOf(k) >= 0 : rx && rx.test(a.text); }).slice(0, 3);
      if (hit.length) loose.push({ x: x, hit: hit, loose: true }); else none++;
    }).then(function (ok) {
      if (!ok) return;
      if (whole()) [COLS, loose].forEach(function (a) { a.sort(function (p, q) { return p.x.o - q.x.o || p.x.i - q.x.i; }); });      // 분류가 섞이므로 기관끼리 모읍니다
      COLS = COLS.concat(loose); M.shown = 0;                 // 제목이 같은 조항을 앞에, 본문에만 나오는 조항을 뒤에
      var a = COLS.length - loose.length;
      $('pcBody').innerHTML = COLS.length ? '<div class="lw-hint pb-sum">제목이 같은 조항이 있는 자료 ' + a.toLocaleString('ko-KR') + '건' + (loose.length ? ', 본문에 관련 문구가 있는 자료 ' + loose.length.toLocaleString('ko-KR') + '건' : '') + (none ? ', 찾지 못한 자료 ' + none.toLocaleString('ko-KR') + '건' : '') + '. 제목이나 표현이 다르면 찾지 못할 수 있으니 원문을 확인해 주세요.</div><div class="fm-send"><button type="button" data-send="pub">공유</button></div><div class="fm-cols" id="pcCols"></div>' :
        '<div class="lw-empty">' + (D.length ? '비교할 조항이 없습니다. 조항이나 기관을 바꿔 보세요.' : '선택한 조건에 맞는 규정이 없습니다.') + '</div>';
      if (COLS.length) cols(re);
    }).catch(function (e) { if (c === CS && $('pcBody')) $('pcBody').innerHTML = '<div class="lw-empty">' + H.esc(e.message) + '</div>'; });
  }
  // 「공유」(send.js)로 보낼 내용: 지금 화면에 펼쳐 놓은 규정만
  (window.NLRC_SHARES = window.NLRC_SHARES || {}).pub = function () {
    var k = CMP.word || CMP.key, t = '공공기관 자료 비교: ' + k, a = COLS.slice(0, CMP.shown);
    var s = a.map(function (r) { var x = r.x; return '■ ' + x.org + ' ' + x.title + (x.day ? ' (' + day(x) + ')' : '') + (x.ocr ? ' (스캔본에서 읽은 글)' : '') + (x.seq ? '\n원문: ' : '\n출처: 알리오 ') + url(x) + (r.loose ? '\n(제목이 같은 조항은 없고, 본문에 관련 문구가 있는 조항입니다.)' : '') + '\n' + r.hit.map(function (y) { return H.headOf(y) + '\n' + y.text; }).join('\n'); }).join('\n\n');
    return { title: t, cite: '알리오 공개 자료 ' + a.length + '건' + (COLS.length > a.length ? '(찾은 ' + COLS.length + '건 중 화면에 편 것)' : ''), text: s, lock: true, name: ('공공기관 자료 비교_' + k).replace(/[\\/:*?"<>|]/g, ' ') + '.docx', file: function () { return window.NLRC_SEND.doc(t, s); } };
  };
  function cols(re) {
    var box = $('pcCols'), b = box.querySelector('.pb-more'), n = CMP.shown; if (b) b.remove();
    box.insertAdjacentHTML('beforeend', COLS.slice(n, n + WIDE).map(function (r) {
      var x = r.x;
      return '<section class="fm-col" data-pi="' + x.i + '"><h4>' + H.esc(x.org) + '<small>' + H.esc(x.title) + (x.day ? ' · ' + day(x) : '') + '<br>' + H.esc((whole() ? gname(x.g) + ' · ' : '') + (x.min === NOMIN ? '' : x.min + ' · ') + x.type) + (x.ocr ? ' · 스캔본에서 읽은 글(원문 확인)' : '') + ' · ' + link(x) + '</small></h4>' + (x.note ? '<div class="fm-warn">' + H.esc(x.note) + '</div>' : '') + (r.loose ? '<div class="fm-warn">제목이 같은 조항은 없고, 본문에 관련 문구가 있는 조항입니다.</div>' : '') +
        r.hit.map(function (a) { return '<div class="fm-art"><b>' + H.hl(H.headOf(a), re) + '</b><div class="fm-tx">' + H.hl(a.text, re) + '</div></div>'; }).join('') + '</section>';
    }).join(''));
    CMP.shown = Math.min(COLS.length, n + WIDE);
    if (CMP.shown < COLS.length) box.insertAdjacentHTML('beforeend', '<div class="pb-more"><button type="button" data-pa="cols">' + WIDE + '건 더 보기<br>(' + (COLS.length - CMP.shown).toLocaleString('ko-KR') + '건 남음)</button></div>');
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pa]'); if (!b || !el || !(el.contains(b) || dlg.contains(b))) return;
    var act = b.dataset.pa, c = b.closest('[data-pi]'), x = c && IX.docs[+c.dataset.pi];
    if (act === 'again') { el.innerHTML = ''; return mount(el, dlg, H); }
    if (act === 'more') return more();
    if (act === 'cols') return cols(CMP.word ? H.reOf([CMP.word]) : null);
    if (act === 'org') { CMP.orgs.splice(CMP.orgs.indexOf(+b.dataset.o), 1); return show(); }
    if (act === 'view') return view(x);
    if (act === 'cmp') { KEY = b.dataset.key || ''; compare(KEY, x ? x.g : $('pbG').value); }
  });
  window.NLRC_PUB = { mount: mount, wipe: wipe };
})();
