// 내부관리의 「업무현황」: 업무 등록·고치기, 사람별 진척도. office.js 보다 먼저 불러야 합니다.
// 누가 무엇을 보고 고치는지는 구글 쪽(tools/member/Work.gs)이 가립니다. 여기서는 받은 것만 그립니다.
// 업무 내용은 이 저장소와 브라우저 저장소에 남기지 않습니다.
(function () {
  'use strict';
  // 유형과 그 유형에서 고르는 세분류(노무사님이 정함, 2027. 1. 1.). 유형은 tools/member/Work.gs 의 WK_TYPES 와 같아야 합니다
  var SUBS = { '노동위원회 사건': ['해고', '징계', '차별', '부당노동행위', '교섭창구단일화'], '노동부 사건': ['진정', '고소'], '컨설팅': ['일터혁신', '인사제도(임금,직급,승진)', '도급진단', '근로감독 대응', '기타'], '규정 검토': ['취업규칙 검토', '제규정 검토'], '조사': ['성희롱', '괴롭힘', '징계'], '강의': ['집단', '개별', '성희롱/괴롭힘', '기타'], '팀업무': ['공통업무', '개별분장'], '기타': [] };
  var TYPES = Object.keys(SUBS), NONE = '유형 없음';
  // 전에 엑셀로 올린 업무에는 유형 칸이 없어, 업무분류1과 2로 분명한 것만 미리 고릅니다. 나머지는 사람이 고릅니다
  var AUTO = { '사건/노동위': '노동위원회 사건', '사건/노동청': '노동부 사건', '컨설팅': '컨설팅', '조사': '조사', '강의': '강의' };
  var AUTO2 = { '조사/성희롱': '성희롱', '조사/괴롭힘': '괴롭힘', '강의/개별법': '개별', '강의/집단법': '집단', '강의/성희롱 등': '성희롱/괴롭힘', '강의/기타': '기타', '컨설팅/기타': '기타' };
  var SEES = { '팀장': '본인 업무와 소속팀원의 업무를 보고 고칠 수 있습니다.' };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var flat = function (s) { return String(s == null ? '' : s).replace(/\s/g, '').toLowerCase(); };
  var A, w, D, F, EDIT, MAX, OPEN, tline = Promise.resolve(), busy, TAB = 'my', VIEW = 'my', STEP = 100;

  function day(s) { return s ? +s.slice(0, 4) + '. ' + +s.slice(5, 7) + '. ' + +s.slice(8, 10) + '.' : ''; }
  function fee(x) { return x === '' || x == null ? '' : x > 0 && x < 1 ? Math.round(x * 10000) / 100 + '%' : Number(x).toLocaleString('ko-KR') + '원'; }
  function $(s) { return w.querySelector(s); }
  function say(t, ok, sel) { var m = $(sel || '#wkMsg'); if (m) { m.textContent = t; m.className = 'sh-msg' + (ok ? ' ok' : ''); } }
  function opts(a, v, first) { if (v && a.indexOf(v) < 0) a = a.concat(v); return (first == null ? '' : '<option value="">' + first + '</option>') + a.map(function (x) { return '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join(''); }
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }).sort(); }

  /* ---------- 화면 ---------- */
  function head(k) { return '<div class="lw-seg wk-tab" role="group" aria-label="업무 현황 나누기">' + [['my', '개별 업무'], ['co', '회원사 관리(자문)']].map(function (t) { return '<button type="button" data-wk="tab" data-k="' + t[0] + '" class="' + (t[0] === k ? 'on' : '') + '" aria-pressed="' + (t[0] === k) + '">' + t[1] + '</button>'; }).join('') + '</div>'; }
  function open(el, api) {
    w = el; A = api; D = null; F = { y: '', c: '', k: '', st: '', t: '', s: '', q: '' }; EDIT = null; OPEN = ''; MAX = STEP; busy = false;
    w.innerHTML = '<div class="lw-card lw-empty">불러오는 중입니다.</div>'; if (TAB === 'co') co(); else get();
  }
  // 세분류. 세분류 칸이 생기기 전에 올린 업무는 업무분류로 분명한 것만 보입니다
  function sub(v) { return v.sub || (AUTO[v.c1] === v.type && AUTO2[v.c1 + '/' + v.c2]) || ''; }
  function get(msg) {
    return A.load({ act: 'worklist' }, function (d) {
      D = d; D.items.forEach(function (x) { x.v.sub = sub(x.v); }); EDIT = null; busy = false;
      if (F.k && !D.people.some(function (p) { return p.k === F.k; })) F.k = '';
      D.items.sort(function (a, b) { return a.v.from < b.v.from ? 1 : a.v.from > b.v.from ? -1 : 0; });
      w.innerHTML = '<div id="wkRoot">' + head('my') + '<div class="lw-card wk-h"><h2>개별 업무</h2>' + (split() ? '<div class="of-v" role="group" aria-label="업무 보기">' + [['my', '내 업무'], ['all', '전체 업무']].map(function (v) { return '<button type="button" data-wk="view" data-k="' + v[0] + '" aria-pressed="' + (VIEW === v[0]) + '">' + v[1] + '</button>'; }).join('') + '</div>' : '') + '<span class="sp"></span><button type="button" class="primary" data-wk="new">업무 등록</button>' +
        // 권한 안내는 팀장과 파트너보 이상에게만 보입니다(노무사님 요청)
        (D.grade === '일반' ? '' : '<p>내 권한은 「' + esc(D.grade) + '」' + (D.team ? '(' + esc(D.team) + ')' : '') + '입니다. ' + (SEES[D.grade] || '모두의 업무를 볼 수 있고, 고치는 것은 본인이 올린 업무만 됩니다.') + '</p>') + (D.v ? '' : '<p class="wk-old">구글 코드를 새 버전으로 배포해야 바뀐 유형과 세분류로 등록할 수 있습니다.</p>') + '<span class="sh-msg" id="wkMsg" role="status"></span></div>' +
        '<div id="wkBox"></div><div class="lw-card wk-sec"><div id="wkBars"></div><div id="wkLoad"></div></div><div class="lw-card wk-sec" id="wkList"></div></div>';
      var r = $('#wkRoot'); r.addEventListener('click', click); r.addEventListener('change', change); r.addEventListener('submit', submit);
      r.addEventListener('input', function (e) { if (e.target.dataset.f === 'q') { F.q = e.target.value; MAX = STEP; rows(); } else if (/^fee/.test(e.target.name)) total(); else if (e.target.name === 'con') same(); });
      paint(); if (msg) say(msg, true);
    });
  }
  // 「내 업무」: 내가 올린 업무와, 수행자에 내 이름이 있는 업무. 「전체 업무」: 권한에 따라 받은 업무 모두. 남의 업무를 볼 권한이 없으면 나누지 않습니다
  function me() { return D.people.filter(function (p) { return p.mine; })[0] || {}; }
  function split() { return D.people.length > 1; }
  function mine(x) { var n = flat(me().name); return x.own || !!n && x.v.per.some(function (p) { return flat(p) === n; }); }
  // 「중단」은 구글 코드가 새 버전(v 3)일 때만 고를 수 있습니다
  function states() { return D.v >= 3 ? ['진행중', '완료', '중단'] : ['진행중', '완료']; }
  function today() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  function own() { return !split() || VIEW === 'my'; }
  function pool() { return own() ? D.items.filter(mine) : D.items; }
  function inYear(x) { return (!F.y || x.v.from.slice(0, 4) === F.y) && (!F.c || (x.v.type || NONE) === F.c); }
  function paint() { bars(); list(); }
  function bars() {
    var A0 = pool().filter(inYear), my = own(), top = function (p) { return p.mine ? 0 : 1; };
    var P = D.people.filter(function (p) { return !my || p.mine; }).sort(function (a, b) { return top(a) - top(b) || String(a.team).localeCompare(b.team, 'ko') || a.name.localeCompare(b.name, 'ko'); }), many = P.length > 1;
    var years = uniq(pool().map(function (x) { return x.v.from.slice(0, 4); })).reverse();
    var line = function (label, sub, a, k) {
      var n = a.length, f = a.filter(function (x) { return x.v.st === '완료'; }).length, z = a.filter(function (x) { return x.v.st === '중단'; }).length, pc = n > z ? Math.round(f / (n - z) * 100) : 0, sum = '완료 ' + f + '건, 진행중 ' + (n - f - z) + '건' + (z ? ', 중단 ' + z + '건' : '');
      var t = n ? '<b>' + pc + '%</b> 전체 ' + n + '건 중 ' + sum : '<small>등록한 업무 없음</small>', tag = many ? 'button' : 'div';
      return '<' + tag + ' class="wk-b' + (many && F.k === k ? ' on' : '') + '"' + (many ? ' type="button" data-wk="who" data-k="' + esc(k) + '" aria-pressed="' + (F.k === k) + '"' : '') + ' title="' + esc(label) + (n ? ': ' + sum : '') + '"><span>' + esc(label) + (sub ? ' <small>' + esc(sub) + '</small>' : '') + '</span><span class="wk-bar" aria-hidden="true"><i style="width:' + pc + '%"></i></span><span class="wk-n">' + t + '</span></' + tag + '>';
    };
    $('#wkBars').innerHTML = '<div class="wk-f"><h2>업무 진척도</h2><select data-f="y" aria-label="착수 연도">' + '<option value="">전체 연도</option>' + years.map(function (y) { return '<option value="' + y + '"' + (y === F.y ? ' selected' : '') + '>' + y + '년 착수</option>'; }).join('') + '</select>' +
      '<select data-f="c" aria-label="진척도 유형">' + opts(TYPES.concat(NONE), F.c, '전체 유형') + '</select><small>' + (many ? '이름을 누르면 아래 목록에 그 사람의 업무만 나옵니다.' : '') + '</small></div>' +
      (many ? line('전체', '', A0, '') : '') + P.map(function (p) { return line(p.name + (p.mine ? ' (나)' : ''), p.gone ? '현재 회원 아님' : p.team, A0.filter(function (x) { return my || x.k === p.k; }), p.k); }).join('');
    loads(A0.filter(function (x) { return x.v.st === '진행중'; }), P, many);
  }
  // 현재 업무량: 진행중인 업무를 사람과 유형으로 나눈 건수. 많을수록 칸이 진해집니다
  function loads(L, P, many) {
    var T = TYPES.concat(L.some(function (x) { return !x.v.type; }) ? NONE : []), max = 1, n = function (k, t) { return L.filter(function (x) { return (!k || own() || x.k === k) && (t == null || (x.v.type || NONE) === t); }).length; };
    P.forEach(function (p) { T.forEach(function (t) { max = Math.max(max, n(p.k, t)); }); });
    var row = function (label, k, all) {
      return '<tr' + (all ? ' class="all"' : '') + '><th scope="row">' + esc(label) + '</th>' + T.map(function (t) {
        var c = n(k, t), on = F.st === '진행중' && F.k === k && F.t === t; if (!c) return '<td class="z">0</td>';
        return '<td' + (all ? '' : ' style="background:rgba(36,160,66,' + (0.1 + 0.4 * c / max).toFixed(2) + ')"') + '><button type="button" data-wk="cell" data-k="' + esc(k) + '" data-t="' + esc(t) + '" aria-pressed="' + on + '" aria-label="' + esc(label + ', ' + t + ' ' + c) + '건">' + c + '</button></td>';
      }).join('') + '<td class="sum">' + n(k) + '</td></tr>';
    };
    $('#wkLoad').innerHTML = '<h3>현재 업무량</h3><p>진행중인 업무의 유형별 건수입니다. 숫자를 누르면 아래 목록에 그 업무만 나옵니다.</p><div class="of-scroll"><table class="of-t wk-l"><thead><tr><th>이름</th>' + T.map(function (t) { return '<th>' + esc(t).replace(/\//g, '/<wbr>').replace('(', '<wbr>(') + '</th>'; }).join('') + '<th>합계</th></tr></thead><tbody>' +
      P.map(function (p) { return row(p.name + (p.mine ? ' (나)' : ''), p.k); }).join('') + (many ? row('전체', '', true) : '') + '</tbody></table></div>';
  }
  function list() {
    $('#wkList').innerHTML = '<div class="wk-f"><h2>업무내역</h2><select data-f="st" aria-label="진행상황">' + opts(states(), F.st, '전체 진행상황') + '</select><select data-f="t" aria-label="유형">' + opts(TYPES.concat(NONE), F.t, '전체 유형') + '</select><select data-f="s" aria-label="세분류">' + subs() + '</select><input type="search" data-f="q" value="' + esc(F.q) + '" placeholder="세부 내용, 회사명, 기관, 이름 찾기" aria-label="업무 찾기"></div><span class="sh-msg" id="wkLm" role="status"></span><div id="wkRows"></div>'; rows();
  }
  function subs() { return opts(F.t ? SUBS[F.t] || [] : uniq(TYPES.reduce(function (a, t) { return a.concat(SUBS[t]); }, [])), F.s, '전체 세분류'); }
  var ST = { '진행중': 'ing', '완료': 'done', '중단': 'stop' };
  // 목록에서 진행상황만 바로 바꿉니다. 완료로 바꾸면 비어 있는 완료일자에 오늘을 넣고, 완료에서 다른 것으로 바꾸면 완료일자를 비웁니다
  function item(id) { return D.items.filter(function (i) { return i.id === id; })[0]; }
  function turn(t, x, st) {
    var root = $('#wkRoot'), id = x.id, v = {}, d = today(), f = EDIT === x && $('#wkForm');
    Object.keys(x.v).forEach(function (k) { if (k !== 'c1' && k !== 'c2' && k !== 'sum') v[k] = x.v[k]; }); v.st = st;
    if (v.st === '완료' && !v.to) v.to = v.from > d ? v.from : d; else if (v.st === '진행중' || x.v.st === '완료' && v.st === '중단') v.to = '';
    t.disabled = true; say('저장하는 중입니다.', true, '#wkLm');
    A.call({ act: 'workedit', id: id, v: v }).then(function () {
      x.v.st = v.st; x.v.to = v.to; if (D.v >= 4) tkTell(); if (root !== $('#wkRoot')) return; if (f && f.isConnected) { f.elements.st.value = v.st; f.elements.to.value = v.to; }
      bars(); rows(); say('「' + x.v.title + '」을(를) ' + v.st + '(으)로 바꿨습니다.' + (v.st === '완료' ? ' 완료일자는 ' + day(v.to) + '입니다.' : ''), true, '#wkLm');
    }, function (e) { if (root !== $('#wkRoot')) return; t.disabled = false; if (t.tagName === 'SELECT') t.value = x.v.st; say(A.why(e), false, '#wkLm'); });
  }
  function rows() {
    var q = flat(F.q), many = split(), all = pool(), name = {}; D.people.forEach(function (p) { name[p.k] = p.name; });
    var L = all.filter(function (x) { return inYear(x) && (!F.k || own() || x.k === F.k) && (!F.st || x.v.st === F.st) && (!F.t || (x.v.type || NONE) === F.t) && (!F.s || x.v.sub === F.s) && (!q || flat([x.v.title, x.v.co, x.v.org, x.v.con.join(' '), x.v.per.join(' '), x.v.memo, x.v.type, x.v.sub, name[x.k]].join(' ')).indexOf(q) >= 0); });
    $('#wkRows').innerHTML = !L.length ? '<div class="lw-empty">' + (all.length ? '조건에 맞는 업무가 없습니다.' : '아직 등록한 업무가 없습니다.') + '</div>' :
      '<small>' + L.length + '건</small><div class="of-scroll"><table class="of-t wk-t"><thead><tr><th>진행상황</th><th>착수, 완료</th><th>유형, 세분류</th><th>세부 업무 내용</th><th>세부과제</th><th>착수금</th><th>완료금</th><th>총금액</th><th>계약자</th><th>수행자</th><th>비고</th>' + (many ? '<th>올린 사람</th>' : '') + '<th>관리</th></tr></thead><tbody>' + L.slice(0, MAX).map(function (x) {
        var v = x.v;
        return '<tr data-id="' + esc(x.id) + '"><td class="d">' + (x.edit && window.NLRC_PERM.ok('work.add') ? '<select data-st class="wk-st ' + ST[v.st] + '" aria-label="' + esc(v.title) + ' 진행상황">' + opts(states(), v.st) + '</select>' : '<b class="' + ST[v.st] + '">' + esc(v.st) + '</b>') + '</td><td class="d">' + pair(day(v.from) || '-', day(v.to)) + '</td><td class="ty">' + pair(v.type || NONE, v.sub) + '</td><td class="w">' + pair(v.title, [v.co, v.org].filter(Boolean).join(', '), true) + '</td><td class="tk">' + tkCell(x) + '</td>' +
          '<td class="m">' + fee(v.fee1) + '</td><td class="m">' + fee(v.fee2) + '</td><td class="m">' + fee(v.sum) + '</td><td class="pp">' + clip(v.con.join(', ')) + '</td><td class="pp">' + clip(v.per.join(', ')) + '</td><td class="mm">' + clip(v.memo) + '</td>' +
          (many ? '<td class="d">' + pair(name[x.k], x.by && x.by !== name[x.k] ? x.by + ' 고침' : '') + '</td>' : '') +
          '<td class="of-act">' + (x.edit ? '<button type="button" data-wk="edit">고치기</button>' : '') + (x.own ? ' <button type="button" class="of-del" data-wk="del">지우기</button>' : '') + '</td></tr>' + (OPEN === x.id ? '<tr class="wk-tk" data-tk="' + esc(x.id) + '"><td colspan="' + (many ? 13 : 12) + '">' + tkBox(x) + '</td></tr>' : '');
      }).join('') + '</tbody></table></div>' + (L.length > MAX ? '<button type="button" class="wk-more" data-wk="more">' + Math.min(STEP, L.length - MAX) + '건 더 보기</button>' : '');
  }

  // 줄 높이가 들쭉날쭉하지 않게 칸마다 두 줄까지만 보이고, 잘린 글은 마우스를 올리면 모두 나옵니다
  function pair(a, b, bold) { return '<div class="c2" title="' + esc([a, b].filter(Boolean).join(' / ')) + '"><span>' + (bold ? '<b>' + esc(a) + '</b>' : esc(a)) + '</span>' + (b ? '<small>' + esc(b) + '</small>' : '') + '</div>'; }
  function clip(t) { return '<div class="c1" title="' + esc(t) + '">' + esc(t) + '</div>'; }

  /* ---------- 세부과제 ---------- */
  // 업무 줄에서 「세부과제」를 누르면 그 아래에 체크리스트가 펼쳐집니다. 체크하면 먼저 화면에 줄을 긋고, 저장하지 못하면 되돌립니다
  function tks(x) { return x.t || []; }
  function canT(x) { return !!x.todo && window.NLRC_PERM.ok('work.add'); }
  function left(x) { return tks(x).filter(function (t) { return !t.done; }); }
  function tkCell(x) {
    var n = tks(x).length, f = n - left(x).length, late = x.v.st === '진행중' && left(x).some(function (t) { return t.d && t.d < today(); }); if (!n && !canT(x) && D.v >= 4) return '<small>없음</small>';
    return '<button type="button" data-wk="tk" aria-expanded="' + (OPEN === x.id) + '" aria-label="' + esc(x.v.title) + ' 세부과제' + (n ? ' ' + n + '개 중 ' + f + '개 마침' : '') + '">' + (n ? '<b' + (late ? ' class="late" title="기한이 지난 세부과제가 있습니다"' : '') + '>' + f + ' / ' + n + '</b><span class="wk-bar" aria-hidden="true"><i style="width:' + Math.round(f / n * 100) + '%"></i></span>' : '<span>등록</span>') + '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 7l5 5 5-5"/></svg></button>';
  }
  function due(t) {
    if (t.done) return ['ok', +t.done.slice(5, 7) + '. ' + +t.done.slice(8, 10) + '. ' + t.done.slice(11, 16) + ' 완료'];
    if (!t.d) return ['', '기한 없음']; var s = (t.d.slice(0, 4) === today().slice(0, 4) ? '' : t.d.slice(0, 4) + '. ') + +t.d.slice(5, 7) + '. ' + +t.d.slice(8, 10) + '.';
    return t.d < today() ? ['late', s + ' 지남'] : t.d === today() ? ['now', '오늘까지'] : ['', s + '까지'];
  }
  // 체크하는 줄 하나. 로그인 브리핑(brief.js)도 같이 씁니다
  function tkLine(t, can) {
    var d = due(t), me0 = flat(D && me().name), by = t.done ? t.by : t.who;
    return '<label class="tk-c' + (t.done ? ' on' : '') + '"><input type="checkbox" data-tc="' + esc(t.id) + '"' + (t.done ? ' checked' : '') + (can && t.id ? '' : ' disabled') + '><span>' + esc(t.t) + '</span>' + (by && me0 && flat(by) !== me0 ? '<small>' + esc(by) + (t.done ? ' 완료' : ' 등록') + '</small>' : '') + '<em class="' + d[0] + '">' + d[1] + '</em></label>';
  }
  function tkList(x) {
    var c = canT(x), L = tks(x).slice().sort(function (a, b) { return !a.done === !b.done ? (a.d || '9') < (b.d || '9') ? -1 : (a.d || '9') > (b.d || '9') ? 1 : 0 : a.done ? 1 : -1; });
    return (L.length ? '<ul>' + L.map(function (t) { return '<li>' + tkLine(t, c) + (c ? '<button type="button" data-wk="tke" data-id="' + esc(t.id) + '">고치기</button><button type="button" class="of-del" data-wk="tkd" data-id="' + esc(t.id) + '">지우기</button>' : '') + '</li>'; }).join('') + '</ul>' : '<p>아직 등록한 세부과제가 없습니다.</p>') +
      (L.length && !left(x).length && x.v.st === '진행중' && x.edit && c ? '<div class="tk-end"><span>세부과제를 모두 마쳤습니다. 업무도 완료로 바꿀까요?</span><button type="button" class="primary" data-wk="tkfin">완료로 바꾸기</button></div>' : '');
  }
  function tkBox(x) {
    if (!(D.v >= 4)) return '<div class="tk-b"><p>구글 코드를 새 버전으로 배포하면 세부과제를 등록할 수 있습니다.</p></div>';
    return '<div class="tk-b"><div class="tk-l">' + tkList(x) + '</div>' + (canT(x) ? '<form class="tk-f" data-tf><input name="t" maxlength="200" placeholder="새 세부과제" aria-label="새 세부과제" autocomplete="off" required><label>기한 <input name="d" type="date"></label><button type="submit" class="primary">추가</button><button type="button" data-wk="tkx" hidden>그만두기</button></form>' : '') + '<span class="sh-msg" id="tkMsg" role="status"></span></div>';
  }
  // 적던 새 과제가 지워지지 않게 목록과 진척도 칸만 다시 그립니다
  function tkDraw(x) {
    var tr = w.querySelector('.wk-t tr[data-id="' + x.id + '"]'), b = w.querySelector('.wk-t tr[data-tk="' + x.id + '"] .tk-l'); if (!tr) return;
    var f = document.activeElement, k = f && b && b.contains(f) && f.dataset.tc; tr.querySelector('.tk').innerHTML = tkCell(x);
    if (b) { b.innerHTML = tkList(x); if (k) { f = b.querySelector('[data-tc="' + k + '"]'); if (f) f.focus(); } }
  }
  function tkSend(o) { var p = tline.then(function () { return A.call(o); }); tline = p.catch(function () { }); return p; }   // 누른 차례대로 하나씩 보냅니다
  function tkFail(x, root) { return function (e) { if (root !== $('#wkRoot')) return; tkDraw(x); say(A.why(e), false, '#tkMsg'); }; }
  function tkCheck(c) {
    var x = item(c.closest('[data-tk]').dataset.tk), t = tks(x).filter(function (y) { return y.id === c.dataset.tc; })[0], on = c.checked, was = t.done, by = t.by, root = $('#wkRoot');
    t.done = on ? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) : ''; t.by = on ? me().name : ''; say('', true, '#tkMsg'); tkDraw(x);
    tkSend({ act: 'worktask', do: 'check', task: t.id, on: on }).then(function (d) { if (!!t.done === on) { t.done = d.task.done; t.by = d.task.by; } tkTell(); }, function (e) { if (!!t.done === on) { t.done = was; t.by = by; } tkFail(x, root)(e); });
  }
  function tkPut(f) {
    var x = item(f.closest('[data-tk]').dataset.tk), root = $('#wkRoot'), b = f.querySelector('[type=submit]'), id = f.dataset.id || '', o = { act: 'worktask', do: id ? 'edit' : 'add', text: f.elements.t.value.trim(), due: f.elements.d.value }; if (!o.text || b.disabled) return;
    if (id) o.task = id; else o.id = x.id; b.disabled = true; say('저장하는 중입니다.', true, '#tkMsg');
    tkSend(o).then(function (d) {
      if (id) tks(x).forEach(function (t) { if (t.id === id) { t.t = d.task.t; t.d = d.task.d; } }); else x.t = tks(x).concat(d.task);
      tkTell();
      if (root !== $('#wkRoot')) return; b.disabled = false; if (f.isConnected) { tkForm(f); f.elements.t.focus(); } tkDraw(x); say('', true, '#tkMsg');
    }, function (e) { b.disabled = false; tkFail(x, root)(e); });
  }
  // 업무 현황에서 바꾼 것은 브리핑에, 브리핑에서 바꾼 것은 업무 현황에 알립니다
  function tkTell() { document.dispatchEvent(new CustomEvent('nlrc-todo', { detail: { from: 'work' } })); }
  document.addEventListener('nlrc-todo', function (e) {
    var d = e.detail || {}, x = d.from === 'brief' && D && D.items && w && $('#wkRoot') && item(d.work); if (!x) return;
    tks(x).forEach(function (t) { if (t.id === d.task.id) { t.done = d.task.done; t.by = d.task.by; } }); tkDraw(x);
  });
  function tkForm(f, t) { f.reset(); f.dataset.id = t ? t.id : ''; if (t) { f.elements.t.value = t.t; f.elements.d.value = t.d; f.elements.t.focus(); } f.querySelector('[type=submit]').textContent = t ? '저장' : '추가'; f.querySelector('[data-wk=tkx]').hidden = !t; }
  function tkClick(a, b) {
    var x = item(b.closest('[data-tk]').dataset.tk), f = b.closest('.tk-b').querySelector('.tk-f'), id = b.dataset.id, root = $('#wkRoot');
    if (a === 'tkfin') return turn(b, x, '완료'); if (a === 'tkx') return tkForm(f);
    if (a === 'tke') return tkForm(f, tks(x).filter(function (t) { return t.id === id; })[0]);
    if (!A.sure(b, '정말 지우기')) return; b.disabled = true;
    tkSend({ act: 'worktask', do: 'del', task: id }).then(function () { x.t = tks(x).filter(function (t) { return t.id !== id; }); tkTell(); if (root !== $('#wkRoot')) return; if (f.dataset.id === id) tkForm(f); tkDraw(x); }, tkFail(x, root));
  }

  /* ---------- 등록·고치기 ---------- */
  function form(x) {
    EDIT = x;
    var v = x ? x.v : { st: '진행중', from: today(), to: '', sub: '', title: '', co: '', org: '', fee1: '', fee2: '', type: '', con: [], per: [me().name], memo: '' };
    var inp = function (t, n, val, more) { return '<label>' + t + '<input name="' + n + '" value="' + esc(val) + '"' + (more || '') + '></label>'; };
    var four = function (t, n, a) { return '<div class="sh-row of-row">' + [0, 1, 2, 3].map(function (i) { return inp(t + (i + 1), n, a[i] || '', ' maxlength="40"'); }).join('') + '</div>'; };
    $('#wkBox').innerHTML = '<form class="lw-card sh-form of-form wk-form" id="wkForm"><h2>' + (x ? '업무 고치기' : '업무 등록') + '</h2>' +
      '<div class="sh-row of-row"><label>진행상황<select name="st" required>' + opts(states(), v.st) + '</select></label>' + inp('착수일자', 'from', v.from, ' type="date"') + inp('완료일자', 'to', v.to, ' type="date"') +
      '<label>유형<select name="type" required>' + opts(TYPES, v.type, '선택') + '</select></label><label>세분류' + subSel(v.type, v.sub) + '</label></div>' +
      inp('세부 업무 내용', 'title', v.title, ' required maxlength="200"') + '<div class="sh-row of-row">' + inp('회사명', 'co', v.co, ' maxlength="100"') + inp('관련기관', 'org', v.org, ' maxlength="100"') + '</div>' +
      '<div class="sh-row of-row">' + inp('착수금(원)', 'fee1', v.fee1, ' type="number" min="0" step="any"') + inp('완료금(원)', 'fee2', v.fee2, ' type="number" min="0" step="any"') + '<label>총금액<input id="wkSum" readonly></label></div>' +
      four('계약자', 'con', v.con) + '<label class="wk-same"><input type="checkbox" id="wkSame">수행자를 계약자와 같게 채우기</label>' + four('수행자', 'per', v.per) + '<label>비고<textarea name="memo" rows="2" maxlength="500">' + esc(v.memo) + '</textarea></label>' +
      '<div class="sh-acts"><button type="submit" class="primary">' + (x ? '저장' : '등록') + '</button><button type="button" data-wk="close">닫기</button><span class="sh-msg" id="wkFm" role="status"></span></div></form>';
    total(); $('#wkBox').scrollIntoView({ block: 'nearest' }); $('#wkForm [name=title]').focus();
  }
  function subSel(t, v) { var a = SUBS[t] || []; return '<select name="sub"' + (a.length || v ? '' : ' disabled') + '>' + opts(a, v, t === '기타' ? '없음' : '선택') + '</select>'; }
  // 「수행자를 계약자와 같게 채우기」: 선택하면 네 칸을 채우고, 계약자를 고치면 따라 바뀝니다. 수행자를 직접 고친 칸은 건드리지 않고, 선택을 풀면 고치지 않은 칸만 원래대로 돌립니다
  function same(t) {
    var b = $('#wkSame'), get = function (n) { return Array.prototype.slice.call($('#wkForm').querySelectorAll('[name=' + n + ']')); }, con = get('con'), per = get('per'); if (!b || !t && !b.checked) return;
    if (t && b.checked) { b.was = per.map(function (i) { return i.value; }); b.put = b.was.slice(); }
    per.forEach(function (i, k) { if (i.value === b.put[k]) i.value = b.put[k] = b.checked ? con[k].value : b.was[k]; });
  }
  function total() { var f = $('#wkForm'); if (!f) return; var a = [f.elements.fee1.value, f.elements.fee2.value]; $('#wkSum').value = a[0] === '' && a[1] === '' ? '' : fee(a.reduce(function (s, x) { return s + (+x >= 1 ? +x : 0); }, 0)); }
  function submit(e) {
    e.preventDefault(); if (e.target.hasAttribute('data-tf')) return tkPut(e.target); if (busy) return;
    var f = e.target, v = {}, b = f.querySelector('[type=submit]'); ['st', 'from', 'to', 'sub', 'title', 'co', 'org', 'fee1', 'fee2', 'memo', 'type'].forEach(function (n) { v[n] = f.elements[n].value; });
    ['con', 'per'].forEach(function (n) { v[n] = Array.prototype.map.call(f.querySelectorAll('[name=' + n + ']'), function (i) { return i.value.trim(); }).filter(Boolean); });
    if (v.from && v.to && v.to < v.from) return say('완료일자가 착수일자보다 빠릅니다.', false, '#wkFm');
    send(EDIT ? { act: 'workedit', id: EDIT.id, v: v } : { act: 'workadd', items: [v] }, b, '#wkFm', function () { return EDIT ? '고쳤습니다.' : '등록했습니다.'; });
  }
  function send(o, b, sel, done) {
    var root = $('#wkRoot'); busy = true; b.disabled = true; say('저장하는 중입니다.', true, sel);
    return A.call(o).then(function (d) { if (root === $('#wkRoot')) get(done(d)); }, function (e) { if (root !== $('#wkRoot')) return; busy = false; b.disabled = false; say(A.why(e), false, sel); });
  }

  /* ---------- 누르기 ---------- */
  function click(e) {
    var b = e.target.closest('[data-wk]'); if (!b || busy) return;
    var a = b.dataset.wk, tr = b.closest('tr[data-id]'), x = tr && D.items.filter(function (i) { return i.id === tr.dataset.id; })[0];
    if (a === 'tab') { if (b.dataset.k !== TAB) { if (b.dataset.k !== 'again') TAB = b.dataset.k; open(w, A); } return; }
    if (a === 'view') { VIEW = b.dataset.k; F.k = ''; MAX = STEP; w.querySelectorAll('[data-wk=view]').forEach(function (i) { i.setAttribute('aria-pressed', i === b); }); return paint(); }
    if (a === 'tk') { OPEN = OPEN === x.id ? '' : x.id; rows(); var tb = w.querySelector('tr[data-id="' + x.id + '"] [data-wk=tk]'); if (tb) tb.focus(); return; }
    if (/^tk/.test(a)) return tkClick(a, b);
    if (a === 'new') return form(null); if (a === 'edit') return form(x);
    if (a === 'close') { EDIT = null; $('#wkBox').innerHTML = ''; return; }
    if (a === 'who') { F.k = b.dataset.k; MAX = STEP; bars(); return rows(); }
    if (a === 'cell') { var off = b.getAttribute('aria-pressed') === 'true'; F.k = off ? '' : b.dataset.k; F.t = off ? '' : b.dataset.t; F.s = ''; F.st = off ? '' : '진행중'; MAX = STEP; return paint(); }
    if (a === 'more') { MAX += STEP; return rows(); }
    if (a === 'del') { if (A.sure(b, '정말 지우기')) send({ act: 'workdel', id: x.id }, b, '#wkMsg', function () { return '지웠습니다.'; }); return; }
  }
  function change(e) {
    var t = e.target;
    if (t.dataset.f && t.dataset.f !== 'q') { F[t.dataset.f] = t.value; MAX = STEP; if (t.dataset.f === 't') { F.s = ''; $('[data-f=s]').innerHTML = subs(); } bars(); return rows(); }
    if (t.dataset.tc) return tkCheck(t);
    if (t.hasAttribute('data-st')) return turn(t, item(t.closest('tr').dataset.id), t.value);
    if (t.id === 'wkSame') return same(t);
    if (t.name === 'type') { $('#wkForm [name=sub]').outerHTML = subSel(t.value, ''); return; }
  }

  /* ---------- 회원사 관리(자문) ---------- */
  // 칸 하나를 바꾸면 그 칸만 바로 저장합니다. 여러 명이 같은 칸을 고치면 마지막에 저장한 내용이 남습니다
  var CO, line, LATIN = /^[a-z0-9]/i;
  function order(a, b) { return LATIN.test(a.co) - LATIN.test(b.co) || a.co.localeCompare(b.co, 'ko'); }
  function co() {
    w.innerHTML = '<div id="wkRoot">' + head('co') + '<div class="lw-card lw-empty">불러오는 중입니다.</div></div>'; var R = $('#wkRoot'); R.addEventListener('click', function (e) { if (e.target.closest('[data-wk=tab]')) click(e); });
    return A.call({ act: 'workco' }).then(function (d) {
      if (R !== $('#wkRoot')) return;
      CO = d; CO.q = ''; line = Promise.resolve(); CO.items.sort(order);
      w.innerHTML = '<div id="wkRoot">' + head('co') + '<div class="lw-card wk-sec"><div class="wk-f"><h2>회원사 관리(자문)</h2><small id="coN"></small><span class="sp"></span><input type="search" id="coQ" placeholder="회원사, 담당자 찾기" aria-label="회원사 찾기"><button type="button" class="primary" data-co="new">회원사 추가</button></div>' +
        '<p class="co-g">칸을 바꾸면 바로 저장됩니다. 로그인한 회원은 누구나 고칠 수 있고, 같은 칸을 여러 명이 고치면 마지막 내용이 남습니다. 계약기간이 <span class="co-k">연한 빨강</span>이면 2개월 안에 만료되거나 이미 만료된 곳입니다.</p><form id="coNew" class="wk-f" hidden><input name="co" maxlength="100" placeholder="회원사 이름" aria-label="새 회원사 이름" required><button type="submit" class="primary">추가</button><button type="button" data-co="close">닫기</button></form><span class="sh-msg" id="coMsg" role="status"></span>' +
        '<div class="of-scroll"><table class="of-t co-t"><thead><tr><th>회원사</th><th colspan="5">담당자(최대 5명)</th><th>계약기간</th><th>비고</th><th></th></tr></thead><tbody></tbody></table></div><div class="lw-empty" id="coNo" hidden>조건에 맞는 회원사가 없습니다.</div></div></div>';
      var r = $('#wkRoot'); coRows();
      r.addEventListener('input', function (e) { if (e.target.id === 'coQ') { CO.q = e.target.value; coHide(); } });
      r.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input[data-cf]')) e.target.blur(); });
      r.addEventListener('change', function (e) { if (e.target.dataset.cf) keep(e.target); });
      r.addEventListener('submit', function (e) {
        e.preventDefault(); var f = e.target, b = f.querySelector('[type=submit]'); if (b.disabled) return; b.disabled = true; say('추가하는 중입니다.', true, '#coMsg');
        A.call({ act: 'workcoadd', co: f.elements.co.value }).then(function (d) { if (r !== $('#wkRoot')) return; b.disabled = false; f.reset(); f.hidden = true; CO.items.push({ id: d.id, co: d.co, who: ['', '', '', '', ''], term: '', memo: '' }); CO.items.sort(order); CO.q = $('#coQ').value = ''; coRows(); say('「' + d.co + '」을(를) 추가했습니다.', true, '#coMsg'); r.querySelector('tr[data-id="' + d.id + '"]').scrollIntoView({ block: 'center' }); },
          function (x) { if (r !== $('#wkRoot')) return; b.disabled = false; say(A.why(x), false, '#coMsg'); });
      });
      r.addEventListener('click', function (e) {
        var t = e.target.closest('[data-wk=tab]'), b = e.target.closest('[data-co]'), f = $('#coNew'); if (t) return click(e); if (!b) return;
        if (b.dataset.co === 'new') { f.hidden = false; f.elements.co.focus(); } else if (b.dataset.co === 'close') f.hidden = true;
        else if (A.sure(b, '정말 지우기')) { var tr = b.closest('tr'), x = at(tr.dataset.id); b.disabled = true; A.call({ act: 'workcodel', id: x.id }).then(function () { if (r !== $('#wkRoot')) return; CO.items.splice(CO.items.indexOf(x), 1); tr.remove(); coHide(); say('「' + x.co + '」을(를) 지웠습니다.', true, '#coMsg'); }, function (y) { if (r !== $('#wkRoot')) return; b.disabled = false; say(A.why(y), false, '#coMsg'); }); }
      });
    }).catch(function (e) { if (R === $('#wkRoot')) R.lastChild.innerHTML = /알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 회원사 명단이 나옵니다.' : esc(A.why(e)) + ' <button type="button" data-wk="tab" data-k="again">다시 불러오기</button>'; });
  }
  // 계약이 2개월 안에 끝나거나 이미 끝났으면 계약기간 칸을 연한 빨강으로 칠합니다. 기간이 둘이면(/ 로 나눔) 하나라도 그러면 칠합니다
  function soon(s) {
    var n = new Date(Date.now() + 9 * 3600e3), e = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 3, 0)), two = function (x) { return ('0' + x).slice(-2); }; if (n.getUTCDate() < e.getUTCDate()) e.setUTCDate(n.getUTCDate());
    return String(s || '').split('/').some(function (p) {
      var m = /(\d{4}|\d{2})\s*[.-]\s*(\d{1,2})\s*[.-]\s*(\d{1,2})\D*$/.exec(p.split(/~|\s-(?:\s|$)|-(?=\s*\d{2,4}\s*\.\s*\d+\s*\.\s*\d)/).pop());
      return !!m && (m[1].length === 2 ? '20' : '') + m[1] + '-' + two(m[2]) + '-' + two(m[3]) <= e.toISOString().slice(0, 10);
    });
  }
  function at(id) { return CO.items.filter(function (x) { return x.id === id; })[0]; }
  function coRows() {
    var names = CO.names;                                     // 정해 둔 차례대로 나옵니다
    $('.co-t tbody').innerHTML = CO.items.map(function (x) {
      var inp = function (f, v, t, n) { return '<td class="co-' + f + '"><input data-cf="' + f + '"' + (f === 'term' && soon(v) ? ' class="soon"' : '') + ' value="' + esc(v) + '" title="' + esc(v) + '" maxlength="' + n + '" aria-label="' + esc(x.co) + ' ' + t + '"></td>'; };
      return '<tr data-id="' + esc(x.id) + '">' + inp('co', x.co, '회원사 이름', 100) + x.who.map(function (n, i) { return '<td class="co-w"><select data-cf="who' + i + '" class="' + (n ? '' : 'no') + '" aria-label="' + esc(x.co) + ' 담당자 ' + (i + 1) + '">' + opts(names, n, '-') + '</select></td>'; }).join('') + inp('term', x.term, '계약기간', 60) + inp('memo', x.memo, '비고', 500) + '<td class="of-act"><button type="button" class="of-del" data-co="del">지우기</button></td></tr>';
    }).join(''); coHide();
    if (!window.NLRC_PERM.ok('work.coedit')) w.querySelectorAll('.co-t [data-cf]').forEach(function (i) { i.disabled = true; });   // 보기만 허용된 회원
  }
  function coHide() {
    var q = flat(CO.q), n = 0; w.querySelectorAll('.co-t tbody tr').forEach(function (tr) { var x = at(tr.dataset.id), on = !q || flat([x.co].concat(x.who).join(' ')).indexOf(q) >= 0; tr.hidden = !on; if (on) n++; });
    $('#coN').textContent = (q ? CO.items.length + '곳 중 ' : '') + n + '곳'; $('#coNo').hidden = n > 0;
  }
  // 고친 차례대로 하나씩 보냅니다. 저장하지 못한 칸은 적은 내용을 남기고 빨갛게 표시합니다
  function keep(t) {
    var r = $('#wkRoot'), x = at(t.closest('tr').dataset.id), f = t.dataset.cf, v = t.value.trim(), no = t.no = (t.no || 0) + 1;
    if (f === 'co' && !v) { t.value = x.co; return say('회원사 이름은 비울 수 없습니다.', false, '#coMsg'); }
    if (t.tagName === 'SELECT') t.classList.toggle('no', !v); else t.title = v; if (f === 'term') t.classList.toggle('soon', soon(v));
    say('저장하는 중입니다.', true, '#coMsg');
    line = line.then(function () { return A.call({ act: 'workcoset', id: x.id, f: f, v: v }); }).then(function (d) {
      if (/^who/.test(f)) x.who[+f.slice(3)] = d.v; else x[f] = d.v; if (r !== $('#wkRoot') || no !== t.no) return; t.classList.remove('bad'); say('「' + x.co + '」을(를) 저장했습니다.', true, '#coMsg');
    }, function (e) { if (r !== $('#wkRoot') || no !== t.no) return; t.classList.add('bad'); say('「' + x.co + '」을(를) 저장하지 못했습니다. ' + A.why(e), false, '#coMsg'); });
  }
  window.NLRC_WORK = { open: open, due: due };
})();
