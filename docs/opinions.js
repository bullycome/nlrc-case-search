// 왼쪽 탭 「법인 의견서」. 법령별 목차 책에서 조문을 누르면 그 자리에 넣은 의견서를 팝업에서 탭으로 비교합니다.
// share.js, forms.js, opinions-toc.js, opinions-laws.js, opinions-read.js, opinions-map.js 뒤, laws.js 보다 먼저 불러야 합니다.
// 저장소는 회원 저장소와 같은 구글 프로젝트입니다(tools/member/Opinion.gs). 올리기는 로그인한 회원 누구나, 검색과 다운로드는 관리자가 아이디별로 허용한 회원만 됩니다.
// 권한은 구글 쪽에서 확인합니다. 권한이 없으면 회사명을 가린 제목과 목차만 오므로, 이 파일을 고쳐도 본문은 볼 수 없습니다(노무사님 결정, 2027. 1. 2.).
// 다운로드 권한이 없는 회원은 업로드 실적으로 읽거나 받고, 관리자에게 읽기나 1회 다운로드를 요청합니다(Point.gs). 검색 권한이 없는 회원에게는 회사명을 가린 제목이 옵니다(CAN.shop).
// 회사명과 의견서 내용은 저장소, 브라우저 저장소, 이용 기록에 남기지 않고 다른 서비스나 AI로 보내지 않습니다. 읽기와 추천도 브라우저 안에서 합니다.
(function () {
  'use strict';
  var F = window.NLRC_FORMS && window.NLRC_FORMS.tools, R = window.NLRC_OPREAD, M = window.NLRC_OPMAP;
  if (!F || !R || !M) return;
  var TYPES = ['대기업', '중견기업', '중소기업', '외국계 기업', '공공기관', '지방공기업·출자출연기관', '국가·지방자치단체', '학교·교육기관', '병원·의료기관', '비영리법인·단체', '기타'], NOTYPE = '성격을 선택하지 않음';
  var EXTS = ['hwp', 'hwpx', 'docx', 'pdf', 'txt', 'doc', 'jpg', 'jpeg', 'png'], MAX = 20 * 1024 * 1024, ETC = R.ETC, TOPS = 3, LAWS = ['근로기준법', '노동조합법', '기간제/파견법', '기타 법령'], LAW = 0;      // LAWS 의 번호는 opinions-map.js 의 책 번호와 같습니다.
  var MB = function () { return window.NLRC_MEMBER; }, CAN = {}, ADM = false, gen = 0;      // CAN: { see, dl, admin, raw } 구글 쪽이 알려 준 권한. raw 는 원본을 받는 시스템 관리자
  var ITEMS = null, TEXT = {}, UP = [], busy = false, TYPE = '', map = null, pmap = null, VIEW = null, PICK = null;
  var PT = function () { return window.NLRC_POINT; };             // point.js 는 이 파일보다 뒤에 불러옵니다
  var $ = function (id) { return document.getElementById(id); }, esc = F.esc, ymd = F.ymd, size = F.size;
  function say(el, t, ok) { if (el) { el.textContent = t; el.className = 'sh-msg' + (ok ? ' ok' : ''); } }
  function one(s) { return String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim(); }

  // 날짜 없이 저장된 의견서는 저장된 글에서 날짜를 다시 읽어 보여 줍니다(올릴 때와 같은 규칙). 시트에는 「관리」에서 저장하거나 회사 성격을 바꿀 때 함께 적힙니다
  function dated(x) { if (!x.day && TEXT[x.id]) { var d = R.dayOf(TEXT[x.id]); if (d.day) { x.day = d.day; x.dsrc = d.src; } } return x; }
  function dress(x) { x.top = (x.top || []).filter(function (t) { return M.info[t]; }); if (!x.top.length) x.top = [ETC]; return x; }
  function call(o) { return MB() && MB().me() ? MB().opinion(o, ADM) : Promise.reject(new Error('회원으로 로그인해야 쓸 수 있습니다.')); }
  function why(e) { return /알 수 없는 요청/.test(e.message) ? '구글 저장소에 의견서 코드가 아직 없습니다. 관리자가 코드를 넣으면 쓸 수 있습니다.' : e.message; }

  /* ---------- 화면 ---------- */
  var w = document.createElement('div'); w.className = 'wrap'; w.id = 'opWrap'; w.setAttribute('data-private', '');
  var foot = $('foot'); if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);
  function dialog(id, t) { var d = document.createElement('dialog'); d.id = id; d.setAttribute('data-private', ''); d.setAttribute('aria-labelledby', t); document.body.appendChild(d); return d; }
  var dlg = dialog('opDlg', 'opT'), pdl = dialog('opPick', 'opPT'), wdl = dialog('opWarn', 'opWT'); wdl.className = 'op-warn';
  function opts(a, sel, first) { return (first === undefined ? '' : '<option value="">' + first + '</option>') + a.map(function (c) { return '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join(''); }
  function head(id, t, sub) { return '<div class="fm-top"><b id="' + id + '">' + t + '</b><span class="sh-meta">' + (sub || '') + '</span><button type="button" class="fm-x" data-act="close" aria-label="닫기">×</button></div>'; }

  function clear() {                                           // 화면과 메모리의 내용을 지웁니다
    gen++; wipe(); ITEMS = null; TEXT = {}; UP = []; busy = false; TYPE = ''; VIEW = PICK = null; CAN = {};
    [map, pmap].forEach(function (m) { if (m) m.off(); }); map = pmap = null;
    [wdl, pdl, dlg, cdl].forEach(function (d) { if (!d) return; if (d.open) d.close(); d.innerHTML = ''; }); w.innerHTML = '';
  }
  function load() {
    clear(); var g = gen;
    w.innerHTML = '<div class="lw-card lw-empty">의견서 목록을 불러오는 중입니다.</div>';
    return call({ act: 'list' }).then(function (d) {
      return (d.z ? new Response(new Blob([F.bytes(d.z)]).stream().pipeThrough(new DecompressionStream('gzip'))).json() : Promise.resolve({})).then(function (T) {
        if (g !== gen) return; CAN = { page: d.page, see: d.see, dl: d.dl, admin: d.admin, copy: d.copy, raw: d.raw, pt: d.pt, shop: !d.see && !!d.items }; TEXT = T; ITEMS = (d.items || []).map(dress).map(dated); frame(); wait(); if (CAN.raw) setTimeout(function () { if (g === gen) ITEMS.forEach(reread); }, 3000);
      });
    }).catch(function (e) { if (g !== gen) return; if (e.code === 'auth') ADM = false; w.innerHTML = '<div class="lw-card lw-empty">' + esc(why(e)) + ' <button type="button" data-act="reload">다시 불러오기</button></div>'; });
  }
  function frame() {
    w.innerHTML = '<div class="panel"><div class="lw-top"><button type="button" class="primary" data-act="up" id="opUp" aria-expanded="false">의견서 올리기</button>' +
      '<input type="search" id="opQ" placeholder="' + (CAN.shop ? '목차나 의견서 제목 찾기: 예) 통상임금, 제60조' : CAN.see ? '목차나 의견서 찾기: 예) 통상임금, 제60조, 회사명, 작성자' : '목차 찾기: 예) 통상임금, 제60조') + '" aria-label="찾기"><select id="opType" aria-label="회사 성격"' + (CAN.see ? '' : ' hidden') + '></select></div><div class="lw-hint"><span id="opHint"></span>' + (CAN.pt && PT() ? PT().chip(CAN.pt.bal) : '') + (CAN.admin ? ' · 관리자로 보는 중 ' + (CAN.copy ? '<button type="button" class="fm-sm" data-act="bulk" id="opBulk"></button> ' : '') + '<button type="button" class="fm-sm" data-act="admoff">관리자 끄기</button>' : '') + '</div></div>' +
      '<div id="opForm"></div><div id="opFind"></div><div class="op-laws" role="group" aria-label="법령">' + LAWS.map(function (t, i) { return '<button type="button" data-act="law" data-n="' + i + '" aria-pressed="' + !i + '">' + t + '</button>'; }).join('') + '</div><div id="opMap"></div>';
    law(LAW);
    $('opQ').addEventListener('input', find); $('opType').addEventListener('change', function () { TYPE = this.value; tell(); });
    tell();
  }
  // 법령 탭. 탭마다 목차 책이 따로 있습니다
  function law(n) {
    w.querySelectorAll('.op-laws button').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.n === n); });
    LAW = n; if (map && map.book === n) return;
    if (map) map.off(); map = book($('opMap'), n, { mute: !CAN.see && !CAN.shop, on: function (id) { open(id); } });
  }
  function book(el, n, o) {                                    // 목차 책을 새로 폅니다. 앞서 편 책의 누르기 동작이 남지 않게 자리를 새로 만듭니다
    var e = el.cloneNode(false); el.replaceWith(e); o.book = n; o.count = function (id) { return at([id]).length; }; o.areaCount = function (a) { return at(a).length; };
    var m = M.mount(e, o); m.book = n; return m;
  }
  function fits(x) { return !TYPE || (TYPE === NOTYPE ? !x.type : x.type === TYPE); }
  function at(ids) { return ITEMS.filter(function (x) { return fits(x) && x.top.some(function (t) { return ids.indexOf(t) >= 0; }); }).sort(function (a, b) { return a.day === b.day ? (a.at < b.at ? 1 : -1) : a.day < b.day ? 1 : -1; }); }
  function typeOpts() {
    var n = {}; ITEMS.forEach(function (x) { var t = x.type || NOTYPE; n[t] = (n[t] || 0) + 1; });
    if (TYPE && !n[TYPE]) TYPE = '';
    return '<option value="">회사 성격: 모두</option>' + TYPES.concat(NOTYPE).filter(function (t) { return n[t]; }).map(function (t) { return '<option value="' + esc(t) + '"' + (t === TYPE ? ' selected' : '') + '>' + esc(t) + ' (' + n[t] + '건)</option>'; }).join('');
  }
  function tell() {                                            // 건수가 바뀌면 목차 책, 고르기 칸, 찾은 결과를 함께 고칩니다
    if (!ITEMS || !map) return;
    $('opType').innerHTML = typeOpts(); map.refresh(); if ($('opBulk') && !BULK) { var nb = lacks().length; $('opBulk').hidden = !nb; $('opBulk').textContent = '서식 PDF 한 번에 만들기(' + nb + '건)'; }
    $('opHint').textContent = CAN.shop ? '의견서 ' + ITEMS.length + '건. 회사명은 가려져 있습니다. 목차별 제목은 누구나 볼 수 있고, ' + (can() ? '본문을 읽거나 내려받을 때 업로드 실적이 차감됩니다.' : '본문 읽기와 다운로드는 관리자가 허용한 회원만 됩니다.') : !CAN.see ? (window.NLRC_PERM.ok('opinion.add') ? '의견서는 누구나 올릴 수 있습니다. ' : '') + '지금은 관리자가 허용한 회원만 볼 수 있습니다.' : ITEMS.length ? '의견서 ' + ITEMS.filter(fits).length + '건' + (TYPE ? '(회사 성격: ' + TYPE + ')' : '') : '아직 올린 의견서가 없습니다. 「의견서 올리기」로 등록하면 목차에 표시됩니다.';
    find();
  }

  /* ---------- 찾기 ---------- */
  function flat(s) { return String(s).normalize('NFC').toLowerCase().replace(/[\s·ㆍ]+/g, ''); }
  function tocHits(q) { var k = q.split(/\s+/).map(flat).filter(Boolean); return M.ids.filter(function (id) { var t = flat(M.label(id) + M.info[id].ch + (M.info[id].law ? M.info[id].law.name + (M.info[id].book === 1 ? '노조법' : '') : '근로기준법')); return !/^삭제/.test(M.info[id].title) && k.every(function (x) { return t.indexOf(x) >= 0; }); }).sort(function (a, b) { return (flat(M.label(b)).indexOf(k[0]) >= 0) - (flat(M.label(a)).indexOf(k[0]) >= 0); }); }
  function find() {
    var q = one($('opQ').value), box = $('opFind'); if (!q) { box.innerHTML = ''; return; }
    var T = tocHits(q), k = q.split(/\s+/).map(flat).filter(Boolean), re = F.reOf(q.split(/\s+/));
    var D = ITEMS.filter(fits).map(function (x) { var h = flat([x.title, x.co, x.by, x.type, x.top.map(M.label).join(' ')].join(' ')), b = flat(plain(x.id)); return { x: x, n: k.filter(function (t) { return h.indexOf(t) >= 0; }).length, ok: k.every(function (t) { return h.indexOf(t) >= 0 || b.indexOf(t) >= 0; }) }; }).filter(function (r) { return r.ok; }).sort(function (a, b) { return b.n - a.n; });
    box.innerHTML = '<div class="lw-card op-find"><h4>목차 ' + T.length + '곳</h4>' + (T.length ? '<div class="op-toc">' + T.slice(0, 24).map(function (id) { var n = at([id]).length; return '<button type="button" data-act="go" data-id="' + esc(id) + '">' + F.hl(M.label(id), re) + (n ? ' · 의견서 ' + n : '') + '</button>'; }).join('') + '</div>' : '<div class="sh-meta">맞는 목차가 없습니다.</div>') +
      (!CAN.see && !CAN.shop ? '' : '<h4>의견서 ' + D.length + '건</h4>' + D.slice(0, 50).map(function (r) {
        var x = r.x, t = plain(x.id).replace(/\s+/g, ' '), i = t.search(re);
        return '<button type="button" class="op-hit" data-act="hit" data-id="' + esc(x.id) + '"><b>' + F.hl(x.title, re) + '</b><small>' + F.hl(brief(x), re) + ' · ' + F.hl(x.top.map(M.label).join(', '), re) + '</small>' + (i >= 0 ? '<span>' + (i > 60 ? '… ' : '') + F.hl(t.slice(Math.max(0, i - 60), i + 160), re) + ' …</span>' : '') + '</button>';
      }).join('') + (D.length > 50 ? '<div class="sh-meta">앞의 50건만 보입니다. 낱말을 더해 보세요.</div>' : '')) + '</div>';
  }
  function plain(id) { var t = (TEXT[id] || []).join('\n'), N = []; return R.bare(t.replace(R.NOTE, function (m, k, n, s) { N.push(s); return m; })) + (N.length ? '\n' + N.join('\n') : ''); }      // 찾기용: 각주 때문에 낱말이 끊기지 않게 각주를 맨 뒤로
  function brief(x) { if (CAN.shop) return x.day ? ymd(x.day) : '날짜 없음'; return [x.co, x.by, x.day ? ymd(x.day) : '날짜 없음'].filter(Boolean).join(' · '); }

  /* ---------- 팝업: 의견서 비교 ---------- */
  // 탭은 왼쪽부터 최근 의견서 순. 나란히 볼 때 탭을 누르면 고른 칸(초록 줄)의 의견서가 바뀝니다
  function open(id, first) {
    var D = at([id]);
    VIEW = { top: id, pane: 0, show: D.length ? [first || D[0].id] : [], edit: '' };
    if (!dlg.open) dlg.showModal(); paint();
  }
  function get(id) { return ITEMS.filter(function (x) { return x.id === id; })[0]; }
  function paint() {
    var D = at([VIEW.top]), i = M.info[VIEW.top], many;
    VIEW.show = VIEW.show.filter(function (s) { return D.some(function (x) { return x.id === s; }); }); if (!VIEW.show.length && D.length) VIEW.show = [D[0].id];
    VIEW.pane = Math.min(VIEW.pane, Math.max(0, VIEW.show.length - 1)); many = VIEW.show.length > 1;
    dlg.innerHTML = head('opT', esc(M.label(VIEW.top)), i.law ? esc(i.ch + ' · ' + i.law.name + ' ' + i.law.head) : i.vol ? esc(i.ch) + ' · 근로기준법 주해 제' + i.vol + '권 ' + i.page + '쪽' : '') + (!CAN.see && !CAN.shop ? '<div class="fm-bd"><div class="lw-empty">의견서 검색 권한이 없습니다. 관리자에게 아이디를 알려 주고 권한을 요청해 주세요.</div></div>' :
      '<div class="op-ctl"><select id="opType2" aria-label="회사 성격"' + (CAN.shop ? ' hidden' : '') + '>' + typeOpts() + '</select><span class="sh-meta">의견서 ' + D.length + '건' + (many ? '. 탭을 누르면 초록 줄이 있는 칸이 바뀝니다' : '') + '</span>' +
      (D.length > 1 ? '<div class="lw-seg" role="group" aria-label="나란히 보기">' + [1, 2, 3].filter(function (n) { return n <= D.length; }).map(function (n) { return '<button type="button" data-act="cols" data-n="' + n + '" class="' + (VIEW.show.length === n ? 'on' : '') + '" aria-pressed="' + (VIEW.show.length === n) + '">' + (n === 1 ? '한 건씩' : n + '건 나란히') + '</button>'; }).join('') + '</div>' : '') + '</div>' +
      (D.length ? '<div class="op-tabs" role="group" aria-label="의견서">' + D.map(function (x) { var p = VIEW.show.indexOf(x.id); return '<button type="button" class="op-tab' + (p >= 0 ? ' open' : '') + (p === VIEW.pane ? ' on' : '') + '" data-act="tab" data-id="' + esc(x.id) + '" aria-pressed="' + (p >= 0) + '" title="' + esc(x.title + '\n' + brief(x)) + '"><span>' + esc(x.title) + '</span><small>' + esc([x.co, x.day ? ymd(x.day) : ''].filter(Boolean).join(' · ')) + '</small></button>'; }).join('') + '</div>' +
        '<div class="op-panes' + (many ? ' many' : '') + '">' + VIEW.show.map(pane).join('') + '</div>' : '<div class="fm-bd"><div class="lw-empty">' + (TYPE ? '선택한 회사 성격의 의견서가 없습니다.' : '이 목차에 넣은 의견서가 아직 없습니다. 첫 화면의 「의견서 올리기」로 등록할 수 있습니다.') + '</div></div>'));
    if (!CAN.see && !CAN.shop) return;
    $('opType2').addEventListener('change', function () { TYPE = this.value; tell(); paint(); });
    VIEW.show.forEach(function (s) { var x = get(s); reread(x); look(x); if (free(x)) read(x); });
    var on = dlg.querySelector('.op-tab.on'), bar = dlg.querySelector('.op-tabs'); if (on) bar.scrollLeft = on.offsetLeft - 60;
    dlg.querySelectorAll('[data-type]').forEach(function (s) { s.addEventListener('change', function () { retype(get(s.dataset.type), s); }); });
  }
  // 본문 끝의 서명 줄(법인명, 공인노무사 이름)은 위에 작성자가 적혀 있으므로 보이지 않게 합니다. 작성자에 없는 이름이나 날짜가 함께 있는 줄은 남깁니다
  function signed(l, by) {
    var t = l.replace(/\s/g, ''); by.split(/[,\s]+/).filter(Boolean).forEach(function (b) { t = t.split(b).join(''); });
    return !/[가-힣A-Za-z0-9]/.test(t.replace(/^[^\d]*노무법인[가-힣A-Za-z()]{0,12}?(?=$|(?:대표|담당)?(?:공인)?노무사)/, '').replace(/공인노무사|노무사|대표|담당|책임|수석|선임|파트너|[(（]?(?:인|印|서명)[)）]/g, ''));
  }
  function doc(x) {
    var g = TEXT[x.id]; if (!g) return '<div class="lw-empty">글자를 읽지 못한 파일입니다. 다운로드해 확인해 주세요.</div>';
    var W = g.join('\n').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).reduce(function (a, l) { if (a.length && !R.bare(l).trim()) a[a.length - 1] += l; else a.push(l); return a; }, []), L = W.map(function (l) { return R.bare(l).trim(); }), n = R.start(L), E = R.ending(L), Q = R.questions(L);
    if (x.by) L.forEach(function (l, i) { if (i >= n && E[i] && E[i].charAt(0) === 'c' && W[i].search(R.NOTE) < 0 && signed(l, x.by)) L[i] = ''; });
    // 표지·수신·목차는 접어 두고 본문부터 보여 줍니다. 본문이 시작하는 곳을 못 찾으면 처음부터 보여 줍니다
    return (n ? '<details class="op-front"><summary>표지 등 앞부분 ' + n + '줄 보기</summary>' + lines(L.slice(0, n), W, E, Q, 0) + '</details>' : '') + lines(L.slice(n), W, E, Q, n);
  }
  function noted(s) {                                          // 각주 번호를 단추로 바꿉니다
    var o = '', at = 0; s.replace(R.NOTE, function (m, k, n, t, i) { o += esc(s.slice(at, i)) + '<button type="button" class="op-fn" data-act="fn" data-k="' + k + '" data-n="' + n + '" data-t="' + esc(t) + '" aria-label="' + k + ' ' + n + ' 보기" aria-expanded="false">' + (k === '미주' ? '미주 ' : '') + n + ')</button>'; at = i + m.length; return m; });
    return o + esc(s.slice(at));
  }
  var HEAD = /^(?:[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]|제\s*\d+\s*장|\d{1,2}\s*\.\s*[가-힣]|[가-하]\s*\.\s|\[.+\]$|[<【].+[>】]$)/, tip = null;
  function untip() { if (tip) { tip.b.setAttribute('aria-expanded', 'false'); tip.el.remove(); tip = null; } }
  function note(b) {                                           // 각주 말풍선. 번호를 다시 누르거나 다른 곳을 누르거나 본문을 굴리면 닫힙니다
    var same = tip && tip.b === b; untip(); if (same) return;
    var e = document.createElement('div'); e.className = 'op-tip'; e.setAttribute('role', 'note'); e.tabIndex = -1; e.innerHTML = '<b>' + b.dataset.k + ' ' + b.dataset.n + '</b><div>' + esc(b.dataset.t) + '</div><i></i>'; dlg.appendChild(e); b.setAttribute('aria-expanded', 'true');
    var r = b.getBoundingClientRect(), W = innerWidth, h = e.offsetHeight, wd = e.offsetWidth, x = Math.max(10, Math.min(W - wd - 10, r.left + r.width / 2 - wd / 2)), up = r.top - h - 12 > 10;
    e.classList.toggle('below', !up); e.style.left = x + 'px'; e.style.top = (up ? r.top - h - 10 : r.bottom + 10) + 'px'; e.lastChild.style.left = Math.max(12, Math.min(wd - 24, r.left + r.width / 2 - x - 6)) + 'px';
    tip = { b: b, el: e };
  }
  var TAB = /[│┃]/;
  // 글자 순서가 섞이거나 표와 상자, 각주가 풀려 저장된 의견서(2027. 1. 1. 까지 올린 것)는 시스템 관리자가 탭을 열면 원본을 하나씩 다시 읽어 바꿉니다. 한 번 본 것은 이 브라우저에 적어 두고 다시 읽지 않습니다
  var PDFS = '2027-01-02T00:00:00', line = Promise.resolve();
  function reread(x) {
    var key = 'nlrcOpRe2:' + x.id, now = gen; if (!CAN.raw || !TEXT[x.id] || x.re || x.at > PDFS || !/^(hwpx?|docx|pdf)$/.test(x.ext) || F.byOcr(TEXT[x.id])) return line; try { if (localStorage.getItem(key)) return line; } catch (e) { } x.re = 1;
    return line = line.then(function () {
      if (now !== gen) return; return call({ act: 'get', id: x.id }).then(function (d) { return F.extract(new Blob([F.bytes(d.data)]), x.ext, true); }).then(function (p) {
        if (now !== gen) return; var g = TEXT[x.id], n = function (a) { return a.join('').replace(/[\s│┃⏎]/g, '').length; }, done = function () { try { localStorage.setItem(key, '1'); } catch (e) { } };
        if (p.join('\f') === g.join('\f') || n(p) < n(g) * .8) return done(); TEXT[x.id] = p;                      // 글이 눈에 띄게 줄었으면 바꾸지 않습니다
        panes(x, function (s) { var o = s.querySelector('.op-doc'), y = o && o.scrollTop; if (o) { o.innerHTML = body(x); o.scrollTop = y; } }); return call({ act: 'retext', id: x.id, pages: p }).then(done);
      });
    }).catch(function () { });
  }
  // 「칸 │ 칸」으로 이어진 줄들은 표로, 「┃ 글」은 상자로 그립니다
  function table(A) {
    var box = A[0].charAt(0) === '┃', R = A.map(function (l) { return (box ? [l.slice(1)] : l.split('│')).map(function (c) { return c.trim(); }); }), n = Math.max.apply(null, R.map(function (r) { return r.length; }));
    return '<div class="op-tb' + (box ? ' box' : R.length > 1 ? ' hd' : '') + '" tabindex="0" role="group" aria-label="' + (box ? '상자' : '표') + '"><table><tbody>' + R.map(function (r) { var o = ''; for (var i = 0; i < n; i++) o += '<td>' + noted(r[i] || '').replace(/ ?⏎ ?/g, '<br>') + '</td>'; return '<tr>' + o + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function lines(L, W, E, Q, from) {
    return L.map(function (l, i) {
      if (TAB.test(l)) { var kind = function (k) { var m = L[k] && TAB.test(L[k]); return m ? L[k].charAt(0) === '┃' ? 2 : 1 : 0; }; if (i && kind(i - 1) === kind(i)) return ''; var n = i; while (kind(n) === kind(i)) n++; return table(W.slice(from + i, from + n)); }
      var e = E[from + i]; return l ? '<p' + (e ? ' class="' + e + (E[from + i - 1] === e ? '' : ' first') + '"' : Q[from + i] ? ' class="' + Q[from + i] + '"' : l.length < 70 && HEAD.test(l) && !/[다요]\.$/.test(l) ? ' class="h"' : '') + '>' + noted(W[from + i]) + '</p>' : ''; }).join('');
  }
  // 다운로드 권한이 없는 회원이 읽고 받는 길. 상태는 구글 쪽이 알려 준 값입니다(own 본인이 올림, paid 실적으로 받음, ok 승인됨, wait 승인 대기, no 거부). 읽기 요청의 상태는 rs
  // 검색이 허용된 회원은 본문이 이미 와 있어 읽기 단추가 없습니다
  function can() { return !!CAN.pt && CAN.pt.open && window.NLRC_PERM.ok('opinion.point'); }
  function cost(x) { return CAN.pt && CAN.pt.cost && CAN.pt.cost[x.id]; }
  function pts(t, n) { return t + (n ? ' <small>실적 ' + n + '건</small>' : ''); }
  function free(x) { var c = cost(x); return CAN.shop && x.len && !TEXT[x.id] && CAN.pt.cost && can() && (CAN.pt.rd[x.id] || (c && !c[0])); }      // 실적을 더 쓰지 않아도 되면 열 때 바로 본문을 가져옵니다
  function gate(x) {
    var p = CAN.pt, s = p && p.st[x.id], c = cost(x), b = function (a, t, k, d) { return '<button type="button" data-act="' + a + '"' + (k ? ' class="' + k + '"' : '') + (d ? ' disabled' : '') + '>' + t + '</button>'; }, note = function (t) { return '<span class="sh-meta">' + t + '</span>'; };
    if (CAN.dl) return b('down', '다운로드') + (CAN.raw === false ? note('이름이 찍힌 PDF로 받습니다') : ''); if (!p) return note('다운로드는 관리자가 허용한 회원만 됩니다');
    if (!p.cost) return note('구글 코드를 새 버전으로 배포하면 쓸 수 있습니다');
    var go = can() && c, rd = CAN.shop && x.len && !TEXT[x.id] && go ? b('read', pts('읽기', c[0]), p.bal >= c[0] ? 'primary' : '', p.bal < c[0]) : '';
    var rs = rd && p.rs ? p.rs[x.id] : '', tag = rs === 'wait' ? '<span class="pt-st w">읽기 승인 대기 중</span>' : rs === 'no' ? '<span class="pt-st r">읽기 요청 거부됨</span>' : '', rq = function () { return kinds(x).length ? b('ask', '요청하기') : ''; };
    if (s === 'own' || s === 'paid') return rd + b('down', '다운로드') + note((s === 'own' ? '본인이 올린 의견서' : '이미 받은 의견서') + ', 이름이 찍힌 PDF로 받습니다');
    if (s === 'ok') return rd + b('down', '다운로드(1회)', 'primary') + rq() + tag + note('관리자가 승인했습니다. 이름이 찍힌 PDF로 한 번만 받을 수 있습니다');
    if (!go) return note(s === 'wait' ? '승인을 기다리는 중입니다' : !c ? '관리자가 공개하지 않은 의견서입니다' : (CAN.shop ? '본문 읽기와 ' : '') + '다운로드는 관리자가 허용한 회원만 됩니다');
    return rd + b('use', pts('다운로드', c[1]), p.bal >= c[1] ? 'primary' : '', p.bal < c[1]) + rq() + tag + (s === 'wait' ? '<span class="pt-st w">다운로드 승인 대기 중</span>' : s === 'no' ? '<span class="pt-st r">다운로드 요청 거부됨</span>' : '') + note('내 업로드 실적 ' + p.bal + '건' + (p.bal < (rd ? Math.min(c[0], c[1]) : c[1]) ? ', 모자라면 관리자에게 요청해 주세요' : ''));
  }
  function shop(x) { return '<div class="op-shop"><p>' + (free(x) ? '본문을 불러오는 중입니다.' : !can() ? '목차와 제목만 볼 수 있습니다.' : x.len ? '위의 「읽기」를 누르거나 읽기 요청이 승인되면 여기에 본문이 나옵니다.' : '글자를 읽지 못한 파일이라 내려받아 확인해야 합니다.') + '<br>' + esc(x.ext.toUpperCase() + ' ' + size(x.size)) + (x.len ? ', 본문 ' + x.len.toLocaleString('ko-KR') + '자' : '') + '</p><div class="sh-meta">목차: ' + esc(x.top.map(M.label).join(', ')) + '</div></div>'; }
  /* ---------- 원본 모양으로 보기 ---------- */
  // 서식 PDF를 받아 쪽마다 그림으로 보여 줍니다. 시스템 관리자가 아니면 보는 사람의 이름과 시각을 찍습니다. 창을 닫으면 그림을 지웁니다
  var LOOK = 'page', PICS = {}; try { if (localStorage.getItem('nlrcOpinionLook') === 'text') LOOK = 'text'; } catch (e) { }
  function hasPage(x) { return !!(CAN.page && x.copy && (CAN.see || TEXT[x.id])); }
  function looks(x) { return !hasPage(x) || !TEXT[x.id] ? '' : '<div class="lw-seg" role="group" aria-label="보는 방법">' + [['page', '원본 모양'], ['text', '글자만']].map(function (o) { return '<button type="button" data-act="look" data-v="' + o[0] + '" class="' + (LOOK === o[0] ? 'on' : '') + '" aria-pressed="' + (LOOK === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  function paged(x) { return hasPage(x) && (LOOK === 'page' || !TEXT[x.id]); }
  function img(u, i) { return '<img src="' + u + '" alt="' + (i + 1) + '쪽" draggable="false">'; }
  function pages(x) { var p = PICS[x.id]; return '<div class="op-pgs">' + (p ? p.u.map(img).join('') : '') + '</div>' + (p && p.done ? '' : '<div class="lw-empty op-ld" role="status">' + esc(p && p.bad || '원본 모양을 불러오는 중입니다.') + '</div>'); }
  function wipe() { Object.keys(PICS).forEach(function (k) { PICS[k].u.forEach(function (u) { URL.revokeObjectURL(u); }); }); PICS = {}; }
  async function look(x) {
    if (!paged(x) || PICS[x.id]) return; var p = PICS[x.id] = { u: [], done: false }, s = null, live = function () { return PICS[x.id] === p; };
    try {
      var d = await call({ act: 'page', id: x.id }), w = d.stamp && { who: d.stamp.who, when: ymd(d.stamp.at.slice(0, 10)) + ' ' + d.stamp.at.slice(11, 16) }; if (!live()) return;
      s = await (await F.pictures())(F.bytes(d.data), 'pdf');
      for (var i = 0; i < s.n && live(); i++) {
        var c = await s.get(i), cx = c.getContext('2d'); cx.setTransform(1, 0, 0, 1, 0, 0); if (w) window.NLRC_OPPDF.mark(cx, c.width, c.height, w);
        var b = await new Promise(function (r) { c.toBlob(r, 'image/jpeg', .85); }); c.width = c.height = 0; if (!live()) return; var u = URL.createObjectURL(b); p.u.push(u);
        panes(x, function (q) { var g = q.querySelector('.op-pgs'); if (g) g.insertAdjacentHTML('beforeend', img(u, i)); });
      }
      p.done = true; panes(x, function (q) { var l = q.querySelector('.op-ld'); if (l) l.remove(); });
    } catch (e) { p.bad = '원본 모양을 불러오지 못했습니다. ' + e.message + (TEXT[x.id] ? ' 「글자만」으로 볼 수 있습니다.' : ''); panes(x, function (q) { var l = q.querySelector('.op-ld'); if (l) l.textContent = p.bad; }); }
    finally { if (s) s.end(); }
  }
  dlg.addEventListener('close', wipe); dlg.addEventListener('contextmenu', function (e) { if (e.target.closest('.op-pgs')) e.preventDefault(); });
  function panes(x, f) { dlg.querySelectorAll('.op-pane').forEach(function (s) { if (s.dataset.id === x.id) f(s); }); }
  // 실적이 차감되는 보기와 다운로드는 먼저 알리고, 확인을 눌러야 진행합니다(노무사님 요청, 2027. 1. 2.). 차감이 없으면 묻지 않습니다. i: 0 읽기, 1 다운로드
  function warn(x, i, go) {
    var c = cost(x), n = c[i], have = CAN.pt.bal, g = gen, w = i ? '다운로드' : '보기'; if (!n) return go(n);
    wdl.innerHTML = '<h3 id="opWT">업로드 실적이 차감됩니다</h3><p class="op-wt">' + esc(x.title) + '</p><dl><div><dt>' + w + ' 차감</dt><dd class="m">' + n + '건</dd></div><div><dt>지금 내 실적</dt><dd>' + have + '건</dd></div><div><dt>남는 실적</dt><dd>' + (have - n) + '건</dd></div></dl>' +
      '<p class="sh-meta">' + (i ? '이름이 찍힌 PDF로 받습니다. 한 번 받은 의견서는 다시 보거나 받을 때 차감되지 않습니다.' : '한 번 본 의견서는 다시 볼 때 차감되지 않습니다.' + (c[1] && !CAN.pt.st[x.id] ? ' 다운로드는 ' + c[1] + '건이 따로 차감됩니다.' : '')) + '</p><div class="b"><button type="button" data-w="1" class="primary">확인하고 ' + w + '</button><button type="button" data-w="">취소</button></div>';
    wdl.onclick = function (e) { var b = e.target.closest('[data-w]'); if (!b) return; wdl.close(); if (b.dataset.w && g === gen && dlg.open) go(n); }; wdl.showModal();
  }
  function read(x, price) {                                           // 구글 쪽이 실적에서 빼고 본문을 보냅니다. 이미 읽거나 받았거나 승인받은 의견서는 빼지 않습니다
    var g = gen, bad = function (t) { panes(x, function (s) { lockBtns(s.querySelector('.op-gate'), false); var e = s.querySelector('.op-gate'); e.innerHTML = gate(x); say(s.querySelector('.op-acts > .sh-msg'), t); var p = s.querySelector('.op-shop p'); if (p) p.textContent = t; }); };
    if (x.ing) return; x.ing = 1; panes(x, function (s) { lockBtns(s.querySelector('.op-gate'), true); say(s.querySelector('.op-acts > .sh-msg'), '본문을 불러오는 중입니다.', true); });
    call({ act: 'read', id: x.id, price: price || (cost(x) || [0])[0] }).then(function (d) {
      x.ing = 0; if (g !== gen) return; TEXT[x.id] = d.pages; fresh(d.pt); panes(x, function (s) { say(s.querySelector('.op-acts > .sh-msg'), ''); s.querySelector('.op-doc').innerHTML = body(x); s.querySelector('.op-look').innerHTML = looks(x); }); look(x);
    }).catch(function (e) { x.ing = 0; if (g !== gen) return; if (e.code === 'price' || e.code === 'short') stale(e); else bad(e.message); });
  }
  function stale(e) { dlg.close(); load(); PT().toast(e.message); }
  function use(x, price) {                                     // 확인을 누르면 구글 쪽이 실적에서 빼고, 이어서 내려받습니다
    var b = dlg.querySelector('.op-pane[data-id="' + x.id + '"] [data-act=use]'); if (!b) return;      // 안내를 보는 사이에 승인 상태가 바뀌면 단추가 없습니다
    var m = b.closest('.op-acts').querySelector('.op-acts > .sh-msg'); lockBtns(b.parentNode, true); say(m, '내려받는 중입니다.', true);
    call({ act: 'use', id: x.id, price: price }).then(function (d) { if (!ITEMS) return; fresh(d.pt); var n = dlg.querySelector('.op-pane[data-id="' + x.id + '"] [data-act=down]'); if (n) down(n, x); }).catch(function (e) { if (e.code === 'price' || e.code === 'short') stale(e); else { lockBtns(b.parentNode, false); say(m, e.message); } });
  }
  function kinds(x) {                                          // 지금 요청할 수 있는 것
    var p = CAN.pt, a = []; if (!can() || !cost(x)) return a;
    if (p.rs && CAN.shop && x.len && !TEXT[x.id] && !p.rd[x.id] && !p.rs[x.id]) a.push(['read', '읽기']); if (!p.st[x.id]) a.push(['down', '다운로드(1회)']); return a;
  }
  function ask(b, x) {
    var h = b.closest('.op-hd'), o = h.querySelector('.op-why'); if (o) return o.remove();
    o = document.createElement('form'); o.className = 'op-why'; o.innerHTML = '<span class="op-kind" role="radiogroup" aria-label="요청할 것">' + kinds(x).map(function (k, i) { return '<label><input type="radio" name="k" value="' + k[0] + '"' + (i ? '' : ' checked') + '> ' + k[1] + '</label>'; }).join('') + '</span><input type="text" maxlength="200" placeholder="사유(선택): 어떤 업무에 쓰는지" aria-label="사유"><button type="submit" class="primary">요청 보내기</button><span class="sh-msg" role="status"></span>'; h.appendChild(o); o.querySelector('[type=text]').focus();
    o.addEventListener('submit', function (e) { e.preventDefault(); var m = o.querySelector('.sh-msg'); lockBtns(o, true); say(m, '보내는 중입니다.', true); var kd = o.querySelector('[name=k]:checked').value; call({ act: 'ask', id: x.id, kind: kd, why: o.querySelector('[type=text]').value }).then(function (d) { if (!ITEMS) return; fresh(d.pt); PT().toast('요청했습니다. 관리자가 승인하면 ' + (kd === 'read' ? '본문을 읽을' : '한 번 내려받을') + ' 수 있습니다.'); wait(); }).catch(function (e) { lockBtns(o, false); say(m, e.message); }); });
  }
  function fresh(p) { if (!p) return; CAN.pt = p; document.querySelectorAll('[data-ptbal]').forEach(function (b) { b.textContent = p.bal + '건'; }); dlg.querySelectorAll('.op-pane').forEach(function (s) { var g = s.querySelector('.op-gate'); if (g) g.innerHTML = gate(get(s.dataset.id)); var q = s.querySelector('.op-why'); if (q) q.remove(); }); }
  // 승인을 기다리는 동안만 결과를 확인합니다
  var wt = null;
  function wait() {
    clearTimeout(wt); if (!CAN.pt || w.style.display !== 'block' || ![CAN.pt.st, CAN.pt.rs || {}].some(function (o) { return Object.keys(o).some(function (k) { return o[k] === 'wait'; }); })) return;
    wt = setTimeout(function () {
      var g = gen; if (document.hidden) return wait();
      call({ act: 'state' }).then(function (d) { if (g !== gen || !ITEMS) return; var o = CAN.pt.st, q = CAN.pt.rs || {}; if (JSON.stringify(d.pt) !== JSON.stringify(CAN.pt)) { fresh(d.pt); Object.keys(o).forEach(function (k) { var x = get(k), s = d.pt.st[k]; if (o[k] === 'wait' && x && (s === 'ok' || s === 'no')) PT().toast('「' + x.title + '」 다운로드 요청이 ' + (s === 'ok' ? '승인되었습니다.' : '거부되었습니다.')); }); Object.keys(q).forEach(function (k) { var x = get(k), s = (d.pt.rs || {})[k]; if (q[k] !== 'wait' || !x || (s !== 'ok' && s !== 'no')) return; PT().toast('「' + x.title + '」 읽기 요청이 ' + (s === 'ok' ? '승인되었습니다.' : '거부되었습니다.')); if (VIEW && dlg.open && VIEW.show.indexOf(k) >= 0 && free(x)) read(x); }); } }).catch(function () { }).then(wait);
    }, 20000);
  }
  function pane(id, i) {
    var x = get(id), f = function (k, v, s) { return '<div' + (s ? ' title="' + esc('의견서의 「' + s + '」에서 읽은 날짜') + '"' : '') + '><dt>' + k + '</dt><dd>' + esc(v || '적지 않음') + '</dd></div>'; };
    return '<section class="op-pane' + (i === VIEW.pane ? ' on' : '') + '" data-pane="' + i + '" data-id="' + esc(id) + '"><div class="op-hd"><h3>' + esc(x.title) + '</h3><dl class="op-facts">' + (CAN.shop ? f('날짜', ymd(x.day)) : f('작성자', x.by) + f('날짜', ymd(x.day), x.dsrc) + f('회사', x.co) + f('올린 사람', x.who)) + '</dl>' +
      '<div class="op-acts">' + (CAN.shop ? '' : '<label>회사 성격 ' + (x.own ? '<select data-type="' + esc(id) + '">' + opts(TYPES, x.type, '선택하지 않음') + '</select>' : '<b>' + esc(x.type || '선택하지 않음') + '</b>') + '</label>') + '<span class="op-look">' + looks(x) + '</span><span class="op-gate">' + gate(x) + '</span>' + (x.own ? '<button type="button" data-act="edit" aria-expanded="' + (VIEW.edit === id) + '">관리</button>' : '') + '<span class="sh-msg" role="status"></span></div>' + (VIEW.edit === id ? editor(x) : '') + '</div>' +
      '<div class="op-doc" tabindex="0" aria-label="' + esc(x.title) + ' 본문">' + body(x) + '</div></section>';
  }
  function body(x) { if (paged(x)) return pages(x); return (F.byOcr(TEXT[x.id]) ? '<div class="fm-warn">스캔본에서 읽은 글입니다. 인용할 때는 원본을 확인해 주세요.</div>' : '') + (CAN.shop && !TEXT[x.id] ? shop(x) : doc(x)); }
  function editor(x) {
    return '<div class="op-edit sh-form"><label>제목<input data-f="title" maxlength="100" value="' + esc(x.title) + '"></label><div class="sh-row"><label>회사명<input data-f="co" maxlength="60" value="' + esc(x.co) + '"></label><label>작성자<input data-f="by" maxlength="120" value="' + esc(x.by) + '"></label><label>날짜<input type="date" data-f="day" value="' + esc(x.day) + '"></label></div>' +
      '<div class="op-place"><b>목차</b> <span class="op-now">' + esc((VIEW.tops || x.top).map(M.label).join(', ')) + '</span> <button type="button" data-act="retop">목차 바꾸기</button></div>' + copyRow(x) +
      '<div class="sh-acts" style="margin-top:12px"><button type="button" class="primary" data-act="save">저장</button><button type="button" data-act="edit">닫기</button><span class="sp"></span><button type="button" class="sh-del" data-act="del">삭제</button><span class="sh-msg" role="status"></span></div></div>';
  }
  var BAR = window.NLRC_BAR || { each: function () { }, over: function () { }, step: function () { } };      // 진행바(progress.js)
  /* ---------- 서식 PDF(opinion-copy.js) ---------- */
  var BULK = false, cdl = null, LACK = '워드는 저절로 바뀌지 않습니다. 표나 그림이 있으면 워드에서 PDF로 저장해 첨부해 주세요. 원본 모양 그대로 보입니다.';
  function lacks() { return ITEMS.filter(function (x) { return !x.copy && window.NLRC_OPCOPY.auto(x.ext) && !x.nocopy && !(x.ext === 'pdf' && (!TEXT[x.id] || F.byOcr(TEXT[x.id]))); }); }
  async function mkCopy(u, e, co, o) { o = o || {}; var st = o.step; o.step = function (i, n) { BAR.step(i, n, '서식 PDF ' + n + '쪽 가운데 ' + i + '쪽'); if (st) st(i, n); }; try { if (e === 'pdf') o.pictures = await F.pictures(); return await window.NLRC_OPCOPY.make(u, e, co, o); } finally { BAR.step(); } }
  function bytesOf(f) { return f.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  // 미리 보기. ok 가 있으면 저장 단추를 둡니다
  function preview(t, r, ok) {
    if (!cdl) { cdl = dialog('opCopy', 'opCT'); cdl.addEventListener('click', function (e) { if (e.target === cdl || e.target.closest('[data-act=close]')) cdl.close(); }); cdl.addEventListener('close', function () { cdl.querySelectorAll('img').forEach(function (i) { URL.revokeObjectURL(i.src); }); cdl.innerHTML = ''; }); }
    cdl.innerHTML = head('opCT', '서식 PDF 미리 보기', esc(t) + ' · ' + r.n + '쪽') + '<div class="op-cn' + (r.blank || r.hits === 0 ? ' w' : '') + '">' + (r.hits === undefined ? '' : r.hits ? '회사명 ' + r.hits + '곳을 가렸습니다. ' : '가린 회사명이 없습니다. ') + (r.blank ? '글자가 없는 쪽이 ' + r.blank + '쪽 있어 그 쪽의 회사명은 찾지 못했습니다. ' : '') + '로고나 도장처럼 그림에 든 이름은 가려지지 않으니 확인해 주세요.</div><div class="op-cp">' + r.shots.map(function (s, i) { return '<img src="' + s + '" alt="' + (i + 1) + '쪽">'; }).join('') + '</div>' +
      '<div class="op-pf"><span class="t sh-msg" role="status"></span><button type="button" data-act="close">닫기</button>' + (ok ? '<button type="button" class="primary" data-ok>이 모양으로 저장</button>' : '') + '</div>';
    if (ok) cdl.querySelector('[data-ok]').addEventListener('click', function () { var b = this, m = cdl.querySelector('.op-pf .sh-msg'); b.disabled = true; say(m, '저장하는 중입니다.', true); ok().then(function () { cdl.close(); }, function (e) { b.disabled = false; say(m, e.message); }); });
    cdl.showModal();
  }
  function keep(id, r) { return F.b64(r.blob).then(function (s) { return call({ act: 'copy', id: id, data: s }); }); }
  function copyRow(x) {                                        // 관리 칸
    if (!CAN.copy || /^(jpe?g|png)$/.test(x.ext)) return ''; var b = function (k, t) { return '<button type="button" data-act="cp" data-k="' + k + '">' + t + '</button>'; };
    return '<div class="op-lay"><b>서식 PDF</b> <span>' + (x.copy ? '있음. 회원은 이 모양의 PDF로 받습니다.' : '없음. 회원은 글만 옮긴 PDF로 받습니다.' + (/^docx?$/.test(x.ext) ? ' ' + LACK : '')) + '</span><div>' + (x.copy ? b('see', '미리 보기') : '') + (CAN.raw && window.NLRC_OPCOPY.auto(x.ext) ? b('auto', x.copy ? '다시 만들기' : '원본으로 만들기') : '') + '<label class="op-pick">PDF 첨부<input type="file" accept=".pdf" data-cpf></label>' + (x.copy ? b('off', '지우기') : '') + '<span class="sh-msg" role="status"></span></div></div>';
  }
  async function copyAct(k, x, p, file) {
    var m = p.querySelector('.op-lay .sh-msg'), g = gen, step = function (i, n) { say(m, n + '쪽 가운데 ' + i + '쪽을 만드는 중입니다.', true); }, done = function (v) { if (g !== gen) return; x.copy = v; if (PICS[x.id]) { PICS[x.id].u.forEach(function (u) { URL.revokeObjectURL(u); }); delete PICS[x.id]; } tell(); if (dlg.open) paint(); };
    lockBtns(p, true); say(m, '준비하는 중입니다.', true);
    try {
      if (k === 'off') { await call({ act: 'copy', id: x.id }); x.nocopy = 1; return done(false); }
      if (k === 'see') { var s = await (await F.pictures())(F.bytes((await call({ act: 'copyget', id: x.id })).data), 'pdf'), o = { n: s.n, shots: [] }; for (var i = 0; i < s.n; i++) { var c = await s.get(i); o.shots.push(URL.createObjectURL(await new Promise(function (r) { c.toBlob(r, 'image/jpeg', .8); }))); } s.end(); if (g === gen) preview(x.title, o); }
      else { var u = file ? await bytesOf(file) : F.bytes((await call({ act: 'get', id: x.id })).data), r = await mkCopy(u, file ? 'pdf' : x.ext, x.co, { shots: true, step: step }); if (g === gen) preview(x.title, r, function () { return keep(x.id, r).then(function () { done(true); }); }); }
      say(m, '');
    } catch (e) { say(m, e.message); }
    lockBtns(p, false);
  }
  async function bulk(b) {                                     // 관리자: 서식 PDF가 없는 한글과 PDF 의견서를 차례로 만듭니다
    if (BULK) { BULK = false; return; } BULK = true; var L = lacks(), g = gen, n = 0, no = [];
    for (var i = 0; i < L.length && BULK && g === gen; i++) {
      b.textContent = L.length + '건 가운데 ' + (i + 1) + '번째 만드는 중(누르면 멈춤)'; BAR.each(i, L.length, '서식 PDF 만드는 중');
      try { var d = await call({ act: 'get', id: L[i].id }); await keep(L[i].id, await mkCopy(F.bytes(d.data), L[i].ext, L[i].co)); L[i].copy = true; n++; } catch (e) { L[i].nocopy = 1; no.push(L[i].title); }
    }
    BAR.over(no.length && !n); BULK = false; if (g !== gen) return; tell(); PT().toast('서식 PDF를 ' + n + '건 만들었습니다.' + (no.length ? ' 만들지 못한 ' + no.length + '건은 의견서의 「관리」에서 PDF를 첨부해 주세요: ' + no.slice(0, 3).join(', ') + (no.length > 3 ? ' 등' : '') : ''));
  }
  // 올리기 칸. p.lay: 첨부한 PDF, p.nolay: 쓰지 않음
  function layable(p) { return p.lay || !p.nolay && window.NLRC_OPCOPY.auto(ext(p.name)) && !p.scan; }
  function layRow(p) {
    var x = ext(p.name); if (!CAN.copy || p.reading || /^(jpe?g|png)$/.test(x)) return ''; var on = layable(p), b = function (a, t) { return '<button type="button" data-act="' + a + '">' + t + '</button>'; };
    return '<div class="op-lay"><b>서식 PDF</b> <span class="sh-meta">' + (p.lay ? '첨부한 「' + esc(p.lay.name.normalize('NFC')) + '」로 만듭니다.' : p.nolay ? '만들지 않습니다.' : on ? '올릴 때 원본 모양 그대로 회사명만 가려 만듭니다. 시스템 관리자가 아닌 회원에게는 원본 대신 이 PDF를 보냅니다.' : p.scan ? '스캔본은 회사명을 가릴 수 없어 만들지 않습니다.' : /^docx?$/.test(x) ? LACK : 'PDF를 첨부하면 모양 그대로 보냅니다.') + '</span><div>' + (on ? b('laysee', '미리 보기') : '') + '<label class="op-pick">' + (p.lay ? '다른 PDF 첨부' : 'PDF 첨부') + '<input type="file" accept=".pdf" data-layf></label>' + (on ? b('layoff', p.lay ? '첨부 빼기' : '만들지 않기') : p.nolay ? b('layon', '다시 만들기') : '') + '</div></div>';
  }
  async function layMake(p, o) { return mkCopy(await bytesOf(p.lay || p.f), p.lay ? 'pdf' : ext(p.name), one(p.co), o); }
  function laySee(p, b) {
    var t = function (s, bad) { p.bad = !!bad; p.st = s; stat(p); }; if (!one(p.co)) return t('회사명을 먼저 적어 주세요. 그 이름을 가립니다.', true); b.disabled = true; t('서식 PDF를 만드는 중입니다.');
    layMake(p, { shots: true, step: function (i, n) { t('서식 PDF ' + n + '쪽 가운데 ' + i + '쪽을 만드는 중입니다.'); } }).then(function (r) { t(''); preview(one(p.title), r); }, function (e) { t(e.message, true); }).then(function () { b.disabled = false; });
  }

  function put(x, v) {                                         // v: 바꿀 값. 나머지는 그대로 둡니다
    var n = { title: x.title, co: x.co, day: x.day, by: x.by, type: x.type, top: x.top }; Object.keys(v).forEach(function (k) { n[k] = v[k]; });
    return call({ act: 'edit', id: x.id, co: one(n.co), title: one(n.title), by: one(n.by), day: n.day, type: n.type, top: n.top }).then(function (d) { if (ITEMS) ITEMS[ITEMS.indexOf(x)] = dated(dress(d.item)); });
  }
  function retype(x, s) {
    var m = s.closest('.op-acts').querySelector('.sh-msg'); s.disabled = true; say(m, '저장하는 중입니다.', true);
    put(x, { type: s.value }).then(function () { if (!ITEMS) return; s.disabled = false; say(m, '저장했습니다.', true); tell(); $('opType2').innerHTML = typeOpts(); }).catch(function (e) { s.value = x.type; s.disabled = false; say(m, e.message); });
  }
  function save(x, p) {
    var v = {}, m = p.querySelector('.op-edit .sh-msg'); p.querySelectorAll('[data-f]').forEach(function (i) { v[i.dataset.f] = i.value; });
    if (!one(v.title) || !one(v.co)) return say(m, '제목과 회사명을 적어 주세요.');
    if (VIEW.tops) v.top = VIEW.tops;
    lockBtns(p, true); say(m, '저장하는 중입니다.', true);
    put(x, v).then(function () { if (!ITEMS) return; VIEW.edit = ''; VIEW.tops = null; tell(); paint(); }).catch(function (e) { lockBtns(p, false); say(m, e.message); });
  }
  function lockBtns(c, on) { c.querySelectorAll('button').forEach(function (b) { b.disabled = on; }); }
  function del(b, x, p) {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 삭제'; return; }
    lockBtns(p, true);
    call({ act: 'del', id: x.id }).then(function () { if (!ITEMS) return; ITEMS.splice(ITEMS.indexOf(x), 1); delete TEXT[x.id]; VIEW.edit = ''; tell(); paint(); }).catch(function (e) { lockBtns(p, false); say(p.querySelector('.op-edit .sh-msg'), e.message); });
  }

  /* ---------- 팝업: 목차 고르기 ---------- */
  function choose(sel, done, first) {
    PICK = { sel: sel.slice(), done: done };
    pdl.innerHTML = head('opPT', '목차 선택', '의견서를 넣을 자리를 누르세요. ' + TOPS + '곳까지 선택할 수 있습니다') + '<div class="op-ctl"><input type="search" id="opPQ" placeholder="목차 찾기: 예) 징계, 제60조" aria-label="목차 찾기"></div><div class="op-sel" id="opPF" hidden></div><div class="op-laws" role="group" aria-label="법령">' + LAWS.map(function (t, i) { return '<button type="button" data-act="plaw" data-n="' + i + '">' + t + '</button>'; }).join('') + '</div><div id="opPMap"></div><div class="op-pf"><span class="t" id="opPS" role="status"></span><button type="button" data-act="pclose">취소</button><button type="button" class="primary" data-act="pdone">이 목차에 넣기</button></div>';
    pdl.showModal();
    shelf(sel.length ? M.info[sel[0]].book : first);
    $('opPQ').addEventListener('input', function () { var q = one(this.value), T = q ? tocHits(q) : [], f = $('opPF'); f.hidden = !q; f.innerHTML = T.length ? '<div class="op-toc">' + T.slice(0, 14).map(function (id) { return '<button type="button" data-act="pgo" data-id="' + esc(id) + '">' + esc(M.label(id)) + '</button>'; }).join('') + '</div>' : '맞는 목차가 없습니다.'; });
    picked();
  }
  function shelf(n) {
    if (pmap) pmap.off(); pmap = book($('opPMap'), n, { pick: true, picked: function (id) { return PICK.sel.indexOf(id) >= 0; }, on: toggle });
    pdl.querySelectorAll('.op-laws button').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.n === n); });
  }
  function toggle(id) {
    var i = PICK.sel.indexOf(id), full = i < 0 && PICK.sel.length >= TOPS;
    if (i >= 0) PICK.sel.splice(i, 1); else if (!full) PICK.sel.push(id);
    picked(full ? TOPS + '곳까지만 선택할 수 있습니다. 선택한 목차를 한 번 더 누르면 빠집니다. ' : '');
  }
  function picked(note) { $('opPS').textContent = (note || '') + (PICK.sel.length ? '선택한 목차: ' + PICK.sel.map(M.label).join(', ') : '아직 선택한 목차가 없습니다.'); pdl.querySelector('[data-act=pdone]').disabled = !PICK.sel.length; pmap.refresh(); }

  /* ---------- 올리기 ---------- */
  function ext(n) { return (/\.([a-z0-9]+)$/i.exec(n) || ['', ''])[1].toLowerCase(); }
  function form() {
    var f = $('opForm'), on = !f.innerHTML; if (!on && busy) return; $('opUp').setAttribute('aria-expanded', on);
    if (!on) { f.innerHTML = ''; UP = []; return; }
    f.innerHTML = '<form class="lw-card sh-form" autocomplete="off"><h2>의견서 올리기</h2><p>제목, 회사명, 작성자, 날짜를 의견서에서 읽어 채우고 대분류를 선택하면 들어갈 목차를 추천합니다. 올리기 전에 확인해 주세요. 올리면 바로 올린 사람의 업로드 실적으로 인정되고, 의견서로 보이지 않는 파일은 올라가지 않습니다. 회사명을 가린 제목과 목차는 모든 회원에게 보이고, 본문은 관리자가 허용하거나 업로드 실적을 쓴 회원에게만 보입니다.</p>' +
      '<label class="op-drop" id="opDrop"><input type="file" id="opFile" multiple accept="' + EXTS.map(function (e) { return '.' + e; }).join(',') + '"><b>파일을 여기에 놓거나 눌러서 선택하세요</b><small>한글(hwp·hwpx), 워드(docx), PDF, 텍스트, 사진(jpg·png). 여러 개를 함께 선택할 수 있고 파일마다 20MB까지입니다. 스캔본은 이 컴퓨터 안에서 글자를 읽습니다. 옛 워드(doc)는 글자를 읽지 못해 직접 적어야 합니다. 본문의 표와 판례 상자는 칸 그대로 옮깁니다(사진으로 붙인 표는 제외).</small></label>' +
      '<div id="opList"></div><div class="sh-acts" style="margin-top:12px"><button type="submit" class="primary">올리기</button><button type="button" data-act="up">닫기</button><span class="sh-msg" id="opMsg" role="status"></span></div></form>';
    var d = $('opDrop'); $('opFile').addEventListener('change', function () { add(this.files); this.value = ''; });
    ['dragenter', 'dragover'].forEach(function (t) { d.addEventListener(t, function (e) { e.preventDefault(); d.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (t) { d.addEventListener(t, function (e) { e.preventDefault(); d.classList.remove('over'); }); });
    d.addEventListener('drop', function (e) { add(e.dataTransfer.files); });
    $('opList').addEventListener('input', edited); $('opList').addEventListener('change', function (e) { if (!e.target.matches('[data-layf]')) return; var p = UP[+e.target.closest('[data-u]').dataset.u], f = e.target.files[0]; if (!f || busy) return; if (!/\.pdf$/i.test(f.name) || f.size > MAX) { p.bad = true; p.st = 'PDF 파일만, 20MB까지 첨부할 수 있습니다.'; } else { p.lay = f; p.bad = false; p.st = ''; } card(p); }); $('opList').addEventListener('change', edited);
    f.querySelector('form').addEventListener('submit', send);
  }
  function edited(e) { var c = e.target.closest('[data-u]'), p = c && UP[+c.dataset.u], k = e.target.dataset.f; if (p && k) { p[k] = e.target.value; p.hand[k] = 1; } }
  function add(files) {
    if (busy) return say($('opMsg'), '올리는 중입니다. 끝난 뒤에 더해 주세요.');
    [].forEach.call(files, function (f) {
      var n = f.name.normalize('NFC'), p = { f: f, name: n, title: n.replace(/\.[^.]+$/, '').slice(0, 100), co: '', by: '', day: '', type: '', law: -1, auto: '', top: [], hand: {}, sug: [], notes: [], st: '', reading: true };
      UP.push(p); p.wait = fillIn(p);
    });
    cards();
  }
  async function pagesOf(p) {
    var x = ext(p.name); if (EXTS.indexOf(x) < 0) throw new Error('올릴 수 없는 파일 형식입니다.'); if (!p.f.size) throw new Error('빈 파일입니다.'); if (p.f.size > MAX) throw new Error('파일이 20MB를 넘습니다.');
    var g = await F.extract(p.f, x, true); if (!F.scanned(g, x)) return g;
    p.scan = true;
    try { return await F.ocr(new Uint8Array(await p.f.arrayBuffer()), x, g, function (t) { p.st = t; stat(p); }, function () { return UP.indexOf(p) >= 0; }); } catch (e) { return []; }
  }
  async function fillIn(p) {
    p.st = '의견서를 읽는 중입니다.';
    try { p.pages = await pagesOf(p); } catch (e) { p.no = true; p.pages = []; p.st = e.message; p.bad = true; p.reading = false; return card(p); }
    if (UP.indexOf(p) < 0) return;
    var top = p.scan || !p.pages.length ? [] : await F.firstTop(p.f, ext(p.name)); if (UP.indexOf(p) < 0) return;
    p.st = ''; p.reading = false;
    var set = function (k, v) { if (v && !p.hand[k]) p[k] = v; }, N = p.notes;
    if (!p.pages.length) { N.push('글자를 읽지 못하는 파일입니다. 빈칸과 목차를 직접 채워 주세요.'); p.asked = true; advise(p); return card(p); }
    var r = R.read(p.pages, p.name, top), miss = [];
    set('title', r.title.title);
    if (r.company.co) { set('co', r.company.co); N.push('회사명은 ' + (r.company.src === '파일 이름' ? '파일 이름' : '「' + r.company.src + '」') + '에서'); } else miss.push('회사명');
    if (r.authors.list.length) { set('by', r.authors.list.join(', ')); N.push('작성자는 「' + r.authors.src[0] + '」' + (r.authors.src.length > 1 ? ' 등' : '') + '에서'); } else miss.push('작성자');
    if (r.day.day) { set('day', r.day.day); N.push('날짜는 ' + (r.day.at === '첫 장 위쪽' ? '첫 장 위쪽의 ' : '') + '「' + r.day.src + '」에서'); } else miss.push(r.day.month ? '날짜(「' + r.day.month + '」까지만 적혀 있음)' : '날짜');
    p.notes = [(N.length ? N.join(', ') + ' 읽었습니다.' : ''), miss.length ? '찾지 못한 값: ' + miss.join(', ') + '. 직접 적어 주세요.' : ''].filter(Boolean);
    if (p.scan) p.notes.unshift('스캔본에서 글자를 읽어 잘못 읽은 글자가 있을 수 있습니다.');
    p.asked = true; advise(p);
    if (p.co && !p.hand.type) { var t = await typeOf(p.co); if (t && !p.type && !p.hand.type) { p.type = t[0]; p.notes.push('회사 성격은 ' + t[1] + ' 「' + t[0] + '」으로 선택했습니다.'); } }
    card(p);
  }
  // 대분류를 고르면 그 법령의 목차에서 추천합니다. 저절로 넣었던 추천은 바꾸고, 직접 고른 목차는 그대로 둡니다
  function advise(p) {
    if (p.law < 0 || p.reading) return;
    p.top = p.top.filter(function (t) { return t !== p.auto; }); p.auto = '';
    p.sug = p.pages.length ? R.suggest(p.title, p.pages, p.name, p.law) : [];
    if (!p.top.length && p.sug.length) p.top = [p.auto = p.sug[0].id];
  }
  // 공공기관은 알리오에서 받은 기관 목록(pubrules)에 이름이 있을 때만, 학교·병원은 이름에 적혀 있을 때만 골라 둡니다. 나머지는 비워 둡니다
  var ORGS = null;
  function typeOf(co) {
    var k = function (s) { return s.replace(/[(（][^)）]*[)）]|주식\s*회사|재단\s*법인|사단\s*법인|㈜|\s/g, ''); };
    ORGS = ORGS || fetch('pubrules/index.gz').then(function (r) { if (!r.ok) throw 0; return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); }).then(function (d) { var o = {}; d.orgs.forEach(function (x) { o[k(x[0])] = 1; }); return o; }).catch(function () { ORGS = null; return {}; });
    return ORGS.then(function (o) { return o[k(co)] ? ['공공기관', '알리오 기관 목록에 이름이 있어'] : /학교\s*법인|대학교|고등학교|중학교|초등학교/.test(co) ? ['학교·교육기관', '회사명을 보고'] : /의료\s*법인|병원|의료원/.test(co) ? ['병원·의료기관', '회사명을 보고'] : /(?:특별시|광역시|특별자치[시도]|[가-힣]+[도시군구]청)$/.test(co) ? ['국가·지방자치단체', '회사명을 보고'] : null; });
  }
  function elOf(p) { return $('opList') && $('opList').querySelector('[data-u="' + UP.indexOf(p) + '"]'); }
  function stat(p) { var c = elOf(p), e = c && c.querySelector('.op-st'); if (e) { say(e, p.st, !p.bad); e.classList.add('op-st'); } }
  function cards() { $('opList').innerHTML = UP.map(cardHtml).join(''); }
  function card(p) {                                           // 적고 있던 칸의 커서를 지킵니다
    var c = elOf(p); if (!c) return; var a = document.activeElement, k = c.contains(a) && a.dataset.f, s = k && a.type !== 'date' && a.selectionStart;
    c.outerHTML = cardHtml(p, UP.indexOf(p)); if (k) { var n = elOf(p).querySelector('[data-f="' + k + '"]'); if (n) { n.focus(); if (typeof s === 'number') try { n.setSelectionRange(s, s); } catch (e) { } } }
  }
  function cardHtml(p, i) {
    var o = p.no || p.done;
    return '<div class="op-up' + (p.done ? ' done' : '') + '" data-u="' + i + '"><div class="sh-meta">' + esc(p.name) + ' · ' + size(p.f.size) + ' <span class="op-st sh-msg' + (p.bad ? '' : ' ok') + '" role="status">' + esc(p.st) + '</span>' + (p.done || busy ? '' : ' <button type="button" class="fm-sm" data-act="drop">빼기</button>') + '</div>' + (o ? '' :
      '<div class="fm-hint">' + esc(p.notes.join(' ')) + '</div><label>제목<input data-f="title" maxlength="100" value="' + esc(p.title) + '"></label>' +
      '<div class="sh-row"><label>회사명<input data-f="co" maxlength="60" value="' + esc(p.co) + '"></label><label>회사 성격(선택)<select data-f="type">' + opts(TYPES, p.type, '선택하지 않음') + '</select></label><label>작성자(여러 명은 쉼표로)<input data-f="by" maxlength="120" value="' + esc(p.by) + '"></label><label>날짜<input type="date" data-f="day" value="' + esc(p.day) + '"></label></div>' +
      '<div class="op-place"><div class="op-big"><b>대분류</b><div class="lw-seg" role="group" aria-label="대분류">' + LAWS.map(function (t, n) { return '<button type="button" data-act="big" data-n="' + n + '" class="' + (p.law === n ? 'on' : '') + '" aria-pressed="' + (p.law === n) + '">' + t + '</button>'; }).join('') + '</div></div><b>들어갈 목차</b>' + (p.reading ? ' <span class="sh-meta">의견서를 읽고 추천합니다.</span>' : p.law < 0 ? ' <span class="sh-meta">대분류를 선택하면 그 법령의 목차에서 추천합니다.</span>' : p.sug.length ? ' <span class="sh-meta">추천 순서입니다. 눌러서 넣거나 뺄 수 있습니다.</span>' : p.asked ? ' <span class="sh-meta">추천할 목차를 찾지 못했습니다. 직접 선택해 주세요.</span>' : '') +
      '<ul>' + p.sug.map(function (s) { return li(p, s.id, s.why); }).join('') + p.top.filter(function (t) { return !p.sug.some(function (s) { return s.id === t; }); }).map(function (t) { return li(p, t, '직접 고름'); }).join('') + '</ul><button type="button" data-act="choose">목차에서 직접 선택</button></div>' + layRow(p)) + '</div>';
  }
  function li(p, id, why) { return '<li><button type="button" data-act="sug" data-id="' + esc(id) + '" aria-pressed="' + (p.top.indexOf(id) >= 0) + '">' + (p.top.indexOf(id) >= 0 ? '✓ ' : '') + esc(M.label(id)) + '</button><small>' + esc(why) + '</small></li>'; }
  function b64(file) { return F.b64(file); }
  function lift(el) { MB().point({ act: 'me' }).then(function (d) { MB().grow(d, el && el.isConnected ? el : null); document.querySelectorAll('[data-ptbal]').forEach(function (b) { b.textContent = d.bal + '건'; }); if (CAN.pt) CAN.pt.bal = d.bal; }, function () { }); }      // 바로 인정된 실적과 경험치를 띄웁니다
  async function send(e) {
    e.preventDefault(); if (busy) return;
    var todo = UP.filter(function (p) { return !p.done && !p.no; }), up = null, n = 0, bad = 0, m = $('opMsg');
    if (!todo.length) return say(m, '올릴 파일을 선택해 주세요.');
    if (todo.some(function (p) { return p.reading; })) { say(m, '의견서를 읽는 중입니다. 다 읽은 뒤 채워진 값을 확인하고 올려 주세요.'); return; }
    var lack = todo.filter(function (p) { var a = []; if (!one(p.title)) a.push('제목'); if (!one(p.co)) a.push('회사명'); if (!p.top.length) a.push(p.law < 0 ? '대분류' : '목차'); p.bad = a.length > 0; p.st = a.length ? a.join(', ') + ' 칸을 채워 주세요.' : ''; stat(p); return a.length; });
    if (lack.length) { say(m, lack.length + '건에 빈칸이 있습니다. 파일별 안내를 확인해 주세요.'); var c = elOf(lack[0]); if (c) c.scrollIntoView({ block: 'center' }); return; }
    busy = true; w.querySelector('#opForm [type=submit]').disabled = true; cards();
    for (var k = 0; k < todo.length; k++) {
      var p = todo[k], v = { title: one(p.title), co: one(p.co), by: one(p.by), day: p.day, type: p.type, top: p.top.slice() };
      p.bad = false; p.st = '올리는 중입니다'; stat(p); say(m, todo.length + '건 가운데 ' + (k + 1) + '번째를 올리는 중입니다. 창을 닫지 마세요.', true); BAR.each(k, todo.length, '의견서 올리는 중');
      try {
        var g = gen, d = await call({ act: 'add', co: v.co, title: v.title, by: v.by, day: v.day, type: v.type, top: v.top, file: p.name, data: await b64(p.f), pages: p.pages });
        if (g !== gen) return BAR.over(true);                                 // 올리는 사이 관리자를 켜고 껐거나 다시 불러옴
        if (d.item) ITEMS.unshift(dress(d.item)); if (d.item && p.pages.length) TEXT[d.item.id] = p.pages;
        var lay = '';
        if (d.id && CAN.copy && layable(p)) try { p.st = '올렸습니다. 서식 PDF를 만드는 중입니다'; stat(p); await keep(d.id, await layMake(p)); if (d.item) d.item.copy = true; lay = ' 서식 PDF도 만들었습니다.'; } catch (err) { lay = ' 서식 PDF는 만들지 못했습니다. ' + err.message + (CAN.see ? ' 의견서의 「관리」에서 다시 할 수 있습니다.' : ''); } if (g !== gen) return BAR.over(true);
        p.done = true; n++; p.st = '「' + v.top.map(M.label).join(', ') + '」에 넣었습니다.' + (d.pt && PT() ? ' ' + PT().said(d.pt, '의견서') : '') + lay; if (d.pt === 'wait' || d.pt === 'done') up = d.pt;
      } catch (err) { if (g !== gen) return BAR.over(true); p.bad = true; bad++; p.st = why(err); }
      cards(); if (up) { if (up === 'done') lift(elOf(p)); else MB().gain('의견서', elOf(p)); up = null; }
    }
    BAR.over(bad && !n); busy = false; w.querySelector('#opForm [type=submit]').disabled = false; cards();
    if (n && CAN.shop) await call({ act: 'list' }).then(function (d) { if (g !== gen || !d.items) return; ITEMS = d.items.map(dress); fresh(d.pt); }).catch(function () { });      // 방금 올린 것도 목록에 나오게
    say(m, n + '건을 올렸습니다.' + (bad ? ' ' + bad + '건은 올리지 못했습니다. 파일별 안내를 확인해 주세요.' : ''), !bad); tell();
  }

  // 사이트의 「시스템 관리」 창에서 회원 관리 비밀번호가 맞으면(member.js) 이 탭에서도 관리자로 모든 의견서를 보고 고칠 수 있고, 새로고침하거나 「관리자 끄기」를 누르면 끝납니다
  function admin() { if (ADM) return; ADM = true; if (w.style.display === 'block') enter(); }

  /* ---------- 누르기 ---------- */
  w.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
    if (a === 'reload') return load(); if (!ITEMS) return;
    if (a === 'admoff') { ADM = false; MB().forget(); return load(); } if (a === 'up') return form();
    if (a === 'bulk') return bulk(b); if (a === 'law') return law(+b.dataset.n);
    if (a === 'go') { law(M.info[b.dataset.id].book); map.go(b.dataset.id); $('opMap').scrollIntoView({ block: 'nearest' }); return; }
    if (a === 'hit') return open(get(b.dataset.id).top[0], b.dataset.id);
    var c = b.closest('[data-u]'), p = c && UP[+c.dataset.u]; if (!p || busy) return;
    if (a === 'drop') { UP.splice(UP.indexOf(p), 1); return cards(); }
    if (a === 'laysee') return laySee(p, b); if (a === 'layoff') { if (p.lay) p.lay = null; else p.nolay = 1; return card(p); } if (a === 'layon') { p.nolay = 0; return card(p); }
    if (a === 'big') { p.law = +b.dataset.n; p.bad = false; p.st = ''; advise(p); return card(p); }
    if (a === 'sug') { p.auto = ''; var i = p.top.indexOf(b.dataset.id); if (i >= 0) p.top.splice(i, 1); else if (p.top.length < TOPS) p.top.push(b.dataset.id); else { p.bad = true; p.st = '목차는 ' + TOPS + '곳까지 넣을 수 있습니다.'; } return card(p); }
    if (a === 'choose') choose(p.top, function (s) { p.top = s; p.auto = ''; if (p.law < 0) { p.law = R.bookOf(s[0]); advise(p); } p.bad = false; p.st = ''; card(p); }, p.law < 0 ? 0 : p.law);
  });
  // 본문 복사: 화면의 너비와 여백이 따라가면 한글에서 줄이 좁게 끊기므로, 문단과 표만 남겨 클립보드에 넣습니다
  dlg.addEventListener('copy', function (e) {
    var S = getSelection(); if (!S.rangeCount || S.isCollapsed || !e.clipboardData) return; var r = S.getRangeAt(0), n = r.commonAncestorContainer, H = [], T = [], h = '', t = '', rows = null;
    if (n.nodeType === 3) n = n.parentNode; if (!n.closest('.op-doc') || n.closest('.op-pgs')) return;
    var one = function (x) { x.querySelectorAll('br').forEach(function (b) { b.replaceWith('⏎'); }); return x.textContent.replace(/\s+/g, ' ').trim(); }, end = function () { if (t.trim()) { H.push('<p style="margin:0">' + h.trim() + '</p>'); T.push(t.trim()); } h = t = ''; }, shut = function () { if (rows) { H.push('<table border="1" cellspacing="0" style="border-collapse:collapse">' + rows.map(function (c) { return '<tr>' + c.map(function (x) { return '<td>' + esc(x).replace(/⏎/g, '<br>') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'); T.push(rows.map(function (c) { return c.join('\t').replace(/⏎/g, c.length > 1 ? ' ' : '\n'); }).join('\n')); rows = null; } };
    (function walk(p) {
      [].forEach.call(p.childNodes, function (c) {
        if (c.nodeType === 3) { var v = c.nodeValue.replace(/\s+/g, ' '); if (v.trim()) shut(); t += v; h += esc(v); return; } if (c.nodeType !== 1 && c.nodeType !== 11) return;
        if (c.tagName === 'SUMMARY' || (c.tagName === 'DETAILS' && !c.open)) return;
        if (c.tagName === 'TR' || c.tagName === 'TD') { end(); var L = c.tagName === 'TR' ? [].map.call(c.children, one) : [one(c)]; if (c.tagName === 'TD' && rows) rows[rows.length - 1] = rows[rows.length - 1].concat(L); else (rows = rows || []).push(L); return; }
        if (c.tagName === 'P') { shut(); end(); walk(c); if (c.classList.contains('h') || c.classList.contains('q')) h = '<b>' + h.trim() + '</b>'; if (t.trim()) { H.push('<p style="margin:0' + (c.classList.contains('r') ? ';text-align:right' : c.classList.contains('c') ? ';text-align:center' : '') + '">' + h.trim() + '</p>'); T.push(t.trim()); } h = t = ''; return; }
        walk(c); if (c.tagName === 'TABLE') shut();
      });
    })(r.cloneContents());
    shut(); var solo = !H.length; if (solo) { H = [h]; T = [t]; } else end(); if (!T.join('').trim()) return;
    e.preventDefault(); e.clipboardData.setData('text/plain', T.join('\n')); e.clipboardData.setData('text/html', H.join(''));
  });
  dlg.addEventListener('scroll', untip, true); dlg.addEventListener('close', untip); window.addEventListener('resize', untip);
  dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape' && tip) { e.preventDefault(); var b = tip.b; untip(); b.focus(); } });
  dlg.addEventListener('click', function (e) {
    if (e.target.closest('.op-tip')) return; var fn = e.target.closest('[data-act=fn]'); if (!fn) untip();
    if (e.target === dlg) return dlg.close();
    var b = e.target.closest('[data-act]'), p = e.target.closest('.op-pane'), a = b && b.dataset.act; if (!ITEMS || !VIEW) return;
    if (p && +p.dataset.pane !== VIEW.pane) { VIEW.pane = +p.dataset.pane; dlg.querySelectorAll('.op-pane').forEach(function (s, i) { s.classList.toggle('on', i === VIEW.pane); }); dlg.querySelectorAll('.op-tab').forEach(function (t) { t.classList.toggle('on', t.dataset.id === VIEW.show[VIEW.pane]); }); }
    if (!b) return; if (a === 'fn') return note(b);
    if (a === 'close') return dlg.close();
    if (a === 'tab') { var at0 = VIEW.show.indexOf(b.dataset.id); if (at0 >= 0) VIEW.pane = at0; else VIEW.show[VIEW.pane] = b.dataset.id; VIEW.edit = ''; VIEW.tops = null; return paint(); }
    if (a === 'cols') {
      var n = +b.dataset.n, D = at([VIEW.top]); if (n < VIEW.show.length) VIEW.show = n === 1 ? [VIEW.show[VIEW.pane]] : VIEW.show.slice(0, n);
      D.forEach(function (x) { if (VIEW.show.length < n && VIEW.show.indexOf(x.id) < 0) VIEW.show.push(x.id); }); if (n === 1) VIEW.pane = 0; return paint();
    }
    var x = p && get(p.dataset.id); if (!x) return;
    if (a === 'look') { LOOK = b.dataset.v; try { localStorage.setItem('nlrcOpinionLook', LOOK); } catch (err) { } return paint(); }
    if (a === 'down') return down(b, x); if (a === 'use') return warn(x, 1, function (n) { use(x, n); }); if (a === 'read') return warn(x, 0, function (n) { read(x, n); }); if (a === 'ask') return ask(b, x);
    if (a === 'edit') { VIEW.edit = VIEW.edit === x.id ? '' : x.id; VIEW.tops = null; return paint(); }
    if (a === 'retop') return choose(VIEW.tops || x.top, function (s) { VIEW.tops = s; p.querySelector('.op-now').textContent = s.map(M.label).join(', '); });
    if (a === 'cp') return copyAct(b.dataset.k, x, p);
    if (a === 'save') save(x, p); else if (a === 'del') del(b, x, p);
  });
  dlg.addEventListener('change', function (e) { if (!e.target.matches('[data-cpf]')) return; var p = e.target.closest('.op-pane'), f = e.target.files[0]; if (!f) return; if (!/\.pdf$/i.test(f.name) || f.size > MAX) return say(p.querySelector('.op-lay .sh-msg'), 'PDF 파일만, 20MB까지 첨부할 수 있습니다.'); copyAct('file', get(p.dataset.id), p, f); });
  pdl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'), a = b && b.dataset.act; if (!b || !PICK) return;
    if (a === 'plaw') return shelf(+b.dataset.n);
    if (a === 'pgo') { var n = M.info[b.dataset.id].book; if (n !== pmap.book) shelf(n); pmap.go(b.dataset.id); if (PICK.sel.indexOf(b.dataset.id) < 0) toggle(b.dataset.id); return; }
    if (a === 'pdone') { var f = PICK.done, s = PICK.sel; pdl.close(); return f(s); }
    if (a === 'close' || a === 'pclose') pdl.close();
  });
  // 받은 사람과 시각을 찍은 PDF(opinion-pdf.js). 각주는 번호만 남기고 내용은 끝에 모읍니다
  async function stamped(d) {
    var P = window.NLRC_OPPDF, N = [], o = { title: d.title, day: d.day ? ymd(d.day) : '', stamp: { who: d.stamp.who, when: ymd(d.stamp.at.slice(0, 10)) + ' ' + d.stamp.at.slice(11, 16) } };
    if (!d.pages) return P.photo(o, await (await F.pictures())(F.bytes(d.data), d.ext));
    o.lines = d.pages.join('\n').split('\n').map(function (l) {
      l = R.bare(l.replace(R.NOTE, function (m, k, n, t) { k = (k === '미주' ? '미주 ' : '') + n + ')'; N.push([k + ' ' + t, 'n']); return k; })).trim(); return [l, TAB.test(l) ? 'r' : HEAD.test(l) && l.length < 70 && !/[다요]\.$/.test(l) ? 'h' : 'p'];
    }).filter(function (l) { return l[0]; }).concat(N.length ? [['각주', 'h']] : [], N);
    return P.text(o);
  }
  function down(b, x) {
    var t = b.textContent, m = b.parentNode.querySelector('.sh-msg'); b.disabled = true; b.textContent = '받는 중';
    call({ act: 'get', id: x.id }).then(async function (d) {
      if (d.stamp) b.textContent = 'PDF 만드는 중';
      var f = d.stamp ? await stamped(d) : new Blob([F.bytes(d.data)], { type: 'application/octet-stream' }), a = document.createElement('a'), url = URL.createObjectURL(f); a.href = url; a.download = d.stamp ? d.title.replace(/[\\\/:*?"<>|]+/g, ' ').trim() + '.pdf' : d.name; dlg.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      if (d.once && CAN.pt) { delete CAN.pt.st[x.id]; fresh(CAN.pt); PT().toast('승인받은 1회를 사용했습니다.'); }
    }).catch(function (e) { say(m, e.message); }).then(function () { b.disabled = false; b.textContent = t; });
  }
  // 권한이 바뀌었을 수 있어 탭을 열 때마다 다시 받습니다. 올리던 것이 있으면 그대로 둡니다
  function enter() { if (MB() && MB().me()) { if (!ITEMS || !UP.length && !busy) load(); } else w.innerHTML = '<div class="lw-card lw-empty">회원으로 로그인하면 쓸 수 있습니다.</div>'; }
  document.addEventListener('nlrc-login', function () { if (w.style.display === 'block') enter(); });
  window.NLRC_OPINIONS = { admin: admin, show: function (on) {
    var was = w.style.display === 'block'; w.style.display = on ? 'block' : 'none';
    if (!on) { [wdl, pdl, dlg].forEach(function (d) { if (d.open) d.close(); }); return; } if (!was) enter();
  } };
})();
