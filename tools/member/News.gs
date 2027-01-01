/**
 * 자문업무 도우미: 아래쪽 뉴스 바와 관리자 창(공지사항, 직책 지정)
 *
 * Code.gs, Office.gs 와 같은 Apps Script 프로젝트에 넣습니다. 시트는 처음 쓸 때 저절로 생깁니다.
 *
 *  - 공지사항 등록은 비공개 표(RANK_TABLE)에 badge 를 적은 관리자와 시스템 관리자(owner)가, 직책 지정은 시스템 관리자만 합니다. 누구인지는 로그인 표로 확인합니다.
 *  - 시스템 관리자가 정한 직책은 「직책 지정(시스템 관리)」 시트에 두고 언제나 먼저 씁니다. 관리자가 전에 정한 직책(「직책 지정」 시트)은 그대로 쓰이지만 관리자는 이제 직책을 바꾸지 못합니다.
 *    관리자가 할 수 있는 일은 공지사항, 열람 승인(Point.gs), 결재권자 설정(Office.gs) 셋입니다(Perm.gs 의 PM_MGR). 시스템 관리자가 「개인별 권한」에서 사람마다 막거나 다른 회원에게 열 수 있습니다. 회원 관리, 기능 권한, 의견서 관리, 업무현황의 조회 범위는 시스템 관리에서만 바꿉니다.
 *  - 이용 순위는 동의한 회원만 셉니다. 동의하지 않은 회원의 이용량은 화면도 보내지 않고 여기에도 적지 않습니다.
 *  - 다음 주 생일도 이 동의를 한 회원만 나옵니다. 오늘 생일은 생일을 적을 때 받은 동의에 들어 있습니다.
 */
var NW_NOTE = { name: '공지사항', head: ['번호', '내용', '등록한 회원번호', '등록한 사람', '등록 시각', '마지막 날', '보이는 곳'] };     // 보이는 곳: 빈칸이면 아래쪽 바, 「팝업」이면 로그인할 때 창
var NW_TITLE = { name: '직책 지정', head: ['회원번호', '아이디', '이름', '직책', '지정한 사람', '지정 시각'] };
var NW_TOP = { name: '직책 지정(시스템 관리)', head: ['회원번호', '아이디', '이름', '직책', '지정한 사람', '지정 시각'] };   // 시스템 관리자가 정한 것
var NW_AGREE = { name: '뉴스 바 동의', head: ['회원번호', '동의', '정한 시각'] };
var NW_USE = { name: '이용 순위', head: ['날짜', '회원번호', '초', '기능 횟수'] };
var NW_TITLES = ['담당노무사', '팀장', '선임팀장'], NW_MGR = '관리자';
var NW_KEEP = 40, NW_MAX = 20;                                   // 이용량 보관 일수, 한꺼번에 올릴 수 있는 공지 수

function news_(r) {
  var m = member_(r.token);
  switch (r.act) {
    case 'get': break;
    case 'use': nwUse_(m, r); break;
    case 'agree': nwAgree_(m, r.on === true); break;
    case 'noteadd': nwMgr_(m, 'mgr.note'); nwNoteAdd_(m, r); break;
    case 'notedel': nwMgr_(m, 'mgr.note'); nwNoteDel_(m, r); break;
    case 'titles': nwMgr_(m, 'mgr.title'); return nwTitles_(m);
    case 'titleset': nwMgr_(m, 'mgr.title'); nwTitleSet_(m, r); return nwTitles_(m);
    default: fail_('알 수 없는 요청입니다.');
  }
  return nwShow_(m);
}
function nwToday_() { return iso_(new Date()).slice(0, 10); }
function nwAdd_(day, n) { return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
function nwMonday_(day) { return nwAdd_(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7)); }
// 시트가 날짜로 바꿔 둔 칸도 글자로 읽습니다
function nwDay_(v) { return v instanceof Date ? iso_(v).slice(0, 10) : String(v || ''); }

/* ---------- 관리자 ---------- */
function nwOwn_(m) { return m.st === '정상' && ownerSet_() && sys_(m); }                       // 시스템 관리자
// key: 관리자가 하는 일(Perm.gs 의 PM_MGR). 적지 않으면 그 가운데 하나라도 할 수 있는지 봅니다
function nwCan_(m, key) {
  if (m.st !== '정상') return false; if (nwOwn_(m)) return true;
  var b = !!nwBadge_(m.no, m.name); return (key ? [key] : PM_MGR).some(function (k) { return pmMgr_(m, b, k); });
}
function nwMgr_(m, key) { if (!nwCan_(m, key)) fail_('관리자만 할 수 있습니다.', 'perm'); }

/* ---------- 뉴스 바 ---------- */
function nwShow_(m) {
  var day = nwToday_(), A = nwAgreed_(), all = rows_().map(view_).filter(usable_), mon = nwAdd_(nwMonday_(day), 7), next = [];
  for (var i = 0; i < 7; i++) { var d = nwAdd_(mon, i); all.forEach(function (x) { if (x.bd && A[x.no] === 'Y' && isBday_(x.bd, x.bk, d)) next.push({ day: d, name: x.name }); }); }
  return { ok: true, day: day, own: nwOwn_(m), way: true, mgr: nwCan_(m), pow: PM_MGR.filter(function (k) { return nwCan_(m, k); }), agree: A[m.no] || '', notes: nwNotes_(day).map(function (x) { if (x.top && !nwOwn_(m)) { x.lock = true; x.by = ''; } delete x.top; return x; }), best: nwBest_(day, all, A),
    bday: all.filter(function (x) { return x.bd && isBday_(x.bd, x.bk, day); }).map(function (x) { return x.name; }), next: next };
}

/* ---------- 공지사항 ---------- */
function nwNotes_(day) {
  return ofRows_(NW_NOTE).map(function (x) { return { id: String(x[0]), text: String(x[1]), by: String(x[3]), at: iso_(x[4]), until: nwDay_(x[5]), pop: String(x[6]) === '팝업', top: nwTopNo_(String(x[2]), x[3]) }; })
    .filter(function (x) { return x.id && (!x.until || x.until >= day); }).reverse();
}
function nwNoteAdd_(m, r) {
  var pop = r.pop === true, t = pop ? String(r.text == null ? '' : r.text).split(/\r?\n/).map(function (l) { return clean_(l, 1000); }).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1000) : clean_(r.text, 200), u = String(r.until || ''), day = nwToday_();
  if (!t) fail_('공지할 내용을 적어 주세요.');
  if (u && (!/^\d{4}-\d\d-\d\d$/.test(u) || isNaN(Date.parse(u)))) fail_('마지막 날을 확인해 주세요.');
  if (u && u < day) fail_('마지막 날이 이미 지났습니다.');
  locked_(function () {
    if (nwNotes_(day).length >= NW_MAX) fail_('공지는 ' + NW_MAX + '개까지 올릴 수 있습니다. 지난 공지를 지워 주세요.');
    var sh = ofSheet_(NW_NOTE); sh.getRange(1, 7).setValue(NW_NOTE.head[6]);                     // 전에 만든 시트에는 이 칸의 제목이 없습니다
    sh.appendRow([txt_(Utilities.getUuid()), txt_(t), txt_(m.no), txt_(m.name), new Date(), txt_(u), txt_(pop ? '팝업' : '')]);
  });
}
function nwNoteDel_(m, r) {
  locked_(function () {
    var R = ofRows_(NW_NOTE), i = R.map(function (x) { return String(x[0]); }).indexOf(String(r.id || '-'));
    if (i < 0) fail_('이미 지운 공지입니다.');
    if (nwTopNo_(String(R[i][2]), R[i][3]) && !nwOwn_(m)) fail_('이 공지는 지울 수 없습니다.');      // 시스템 관리자의 공지는 본인만 지웁니다
    ofSheet_(NW_NOTE).deleteRow(i + 2);
  });
}

/* ---------- 직책 지정 ---------- */
// 이름 옆의 직급·직책과 메달에만 쓰입니다. 업무현황의 조회 범위 같은 권한은 바뀌지 않습니다
var NW_MAP = null, NW_TOPS = null;
// 시스템 관리자의 계정인지
function nwTopNo_(no, name) { return (!!no && ownerNo_() === no) || rankOf_(name).owner; }
function nwTops_() { if (!NW_TOPS) { NW_TOPS = {}; ofRows_(NW_TOP).forEach(function (x) { NW_TOPS[String(x[0])] = String(x[3]); }); } return NW_TOPS; }
// 이름 앞의 왕관. 시스템 관리자가 정한 것이 있으면 표보다 먼저 씁니다
function nwBadge_(no, name) { var v = nwTops_()[no]; return v === NW_MGR ? NW_MGR : v ? '' : rankOf_(name).badge; }
function nwTitleMap_() { if (!NW_MAP) { NW_MAP = {}; ofRows_(NW_TITLE).forEach(function (x) { NW_MAP[String(x[0])] = String(x[3]); }); } return NW_MAP; }
// 준파트너부터와 관리자, 시스템 관리자의 직책은 비공개 표로만 정합니다
function nwFixed_(name) { var t = rankOf_(name); return TEAMLESS.indexOf(t.rank) >= 0 || !!t.badge || t.owner; }
// view_ 가 회원마다 부릅니다. 지정한 직책이 있으면 표보다 먼저 씁니다
function nwRank_(no, name) {
  var t = rankOf_(name), v = nwTops_()[no], top = NW_TITLES.indexOf(v) >= 0;                     // 시스템 관리자의 지정이 먼저, 없으면 관리자의 지정, 그것도 없으면 표
  if (!top) { v = nwTitleMap_()[no]; if (!v || NW_TITLES.indexOf(v) < 0 || nwFixed_(name)) return t; }
  if (TEAMLESS.indexOf(t.rank) >= 0) return { rank: t.rank, role: v === NW_TITLES[0] ? '' : v };   // 준파트너부터는 직급을 그대로 두고 직책만 붙이거나 뗍니다
  if (v === NW_TITLES[0]) return { rank: v, role: '' };
  if (t.role === v) return t;
  var T = table_(), k = Object.keys(T).filter(function (n) { return T[n].role === v; })[0];      // 직급은 표에서 같은 직책인 사람의 것을 따릅니다
  return { rank: k ? T[k].rank || '' : t.rank, role: v };
}
function nwTitles_(m) { var own = nwOwn_(m); return { ok: true, own: own, titles: own ? NW_TITLES.concat(NW_MGR) : NW_TITLES, members: nwMembers_(own) }; }
function nwMembers_(own) {
  var T = nwTops_(), L = nwTitleMap_();
  return rows_().map(view_).filter(function (x) { return x.st === '정상'; }).map(function (x) {
    var b = nwBadge_(x.no, x.name), o = { no: x.no, id: x.id, name: x.name, team: x.team, now: title_(x) + (b ? ' (' + b + ')' : ''), title: NW_TITLES.indexOf(x.role) >= 0 ? x.role : NW_TITLES[0], fixed: nwFixed_(x.name) || !!b || !!T[x.no] };
    if (own) { o.title = T[x.no] || ''; o.fixed = nwTopNo_(x.no, x.name); o.by = T[x.no] ? 'top' : L[x.no] && !nwFixed_(x.name) ? 'mgr' : ''; }
    return o;
  }).sort(function (a, b) { return a.fixed - b.fixed || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
}
function nwTitleSet_(m, r) {
  var x = byNo_(String(r.no || '')), v = String(r.title || ''), own = nwOwn_(m);
  if (!x || x.st !== '정상') fail_('회원을 찾을 수 없습니다.');
  if (NW_TITLES.indexOf(v) < 0 && !(own && (!v || v === NW_MGR))) fail_('직책을 선택해 주세요.');
  if (own ? nwTopNo_(x.no, x.name) : nwFixed_(x.name) || nwBadge_(x.no, x.name)) fail_('이 회원의 직책은 여기서 바꿀 수 없습니다.');
  locked_(function () {
    if (!own && ofRows_(NW_TOP).some(function (y) { return String(y[0]) === x.no; })) fail_('이 회원의 직책은 여기서 바꿀 수 없습니다.');   // 시스템 관리자가 정한 회원. 잠근 뒤에 다시 읽어 확인합니다
    if (own && !v) return nwWipe_(NW_TOP, 0, x.no);                // 지정을 거두면 관리자의 지정이나 표로 돌아갑니다
    var t = own ? NW_TOP : NW_TITLE, i = ofRows_(t).map(function (y) { return String(y[0]); }).indexOf(x.no), sh = ofSheet_(t), o = [txt_(x.no), txt_(x.id), txt_(x.name), txt_(v), txt_(m.name), new Date()];
    if (i < 0) sh.appendRow(o); else sh.getRange(i + 2, 1, 1, o.length).setValues([o]);
  });
  NW_MAP = NW_TOPS = null;
}

/* ---------- 이용 순위 ---------- */
function nwAgreed_() { var A = {}; ofRows_(NW_AGREE).forEach(function (x) { A[String(x[0])] = String(x[1]); }); return A; }
function nwAgree_(m, on) {
  locked_(function () {
    var i = ofRows_(NW_AGREE).map(function (y) { return String(y[0]); }).indexOf(m.no), sh = ofSheet_(NW_AGREE), o = [txt_(m.no), on ? 'Y' : 'N', new Date()];
    if (i < 0) sh.appendRow(o); else sh.getRange(i + 2, 1, 1, o.length).setValues([o]);
    if (!on) nwWipe_(NW_USE, 1, m.no);                           // 동의를 거두면 쌓인 이용량도 지웁니다
  });
}
function nwWipe_(t, col, v) { var R = ofRows_(t), sh = R.length ? ofSheet_(t) : null; for (var i = R.length - 1; i >= 0; i--) if (String(R[i][col]) === v) sh.deleteRow(i + 2); }
// 화면이 몇 분마다 보내는 이용 시간과 기능 횟수를 그날 줄에 더합니다. 앞서 보낸 뒤로 흐른 시간보다 많이는 더하지 않습니다(탭을 여러 개 열어도 한 번만)
function nwUse_(m, r) {
  if (nwAgreed_()[m.no] !== 'Y') return;
  var c = CacheService.getScriptCache(), k = 'NW_' + m.no, now = Date.now(), last = Number(c.get(k)) || now - 600000;
  var s = Math.floor(Math.max(0, Math.min(Number(r.sec) || 0, (now - last) / 1000, 600))), n = Math.floor(Math.max(0, Math.min(Number(r.n) || 0, 200))), day = nwToday_();
  if (!s && !n) return;
  c.put(k, String(now), 21600);
  locked_(function () {
    var R = ofRows_(NW_USE), sh = ofSheet_(NW_USE), i = R.map(function (x) { return nwDay_(x[0]) + '|' + x[1]; }).indexOf(day + '|' + m.no);
    if (i >= 0) return sh.getRange(i + 2, 3, 1, 2).setValues([[(Number(R[i][2]) || 0) + s, (Number(R[i][3]) || 0) + n]]);
    sh.appendRow([txt_(day), txt_(m.no), s, n]);
    for (var j = R.length - 1, old = nwAdd_(day, -NW_KEEP); j >= 0; j--) if (nwDay_(R[j][0]) < old) sh.deleteRow(j + 2);
  });
}
// 오늘, 이번 주(월요일부터), 이번 달에 이용 시간이 가장 긴 사람. 같으면 기능 횟수가 많은 사람. 1분이 안 되면 내지 않습니다
function nwBest_(day, all, A) {
  var N = {}; all.forEach(function (x) { if (A[x.no] === 'Y') N[x.no] = x.name; });
  var R = ofRows_(NW_USE).map(function (x) { return { d: nwDay_(x[0]), no: String(x[1]), s: Number(x[2]) || 0, n: Number(x[3]) || 0 }; }), top = function (from) {
    var S = {}; R.forEach(function (x) { if (!N[x.no] || x.d < from || x.d > day) return; var o = S[x.no] = S[x.no] || { name: N[x.no], s: 0, n: 0 }; o.s += x.s; o.n += x.n; });
    var L = Object.keys(S).map(function (k) { return S[k]; }).filter(function (x) { return x.s >= 60; }).sort(function (a, b) { return b.s - a.s || b.n - a.n; });
    return L[0] ? { name: L[0].name } : null;
  };
  return { day: top(day), week: top(nwMonday_(day)), month: top(day.slice(0, 8) + '01') };
}

// 탈퇴하거나 삭제된 회원의 기록을 지웁니다(Code.gs 가 부름). 올린 공지는 남고 등록한 사람 이름만 지웁니다
function nwOut_(m) {
  locked_(function () {
    nwWipe_(NW_TITLE, 0, m.no); nwWipe_(NW_TOP, 0, m.no); nwWipe_(NW_AGREE, 0, m.no); nwWipe_(NW_USE, 1, m.no);
    ofRows_(NW_NOTE).forEach(function (x, i) { if (String(x[2]) === m.no) ofSheet_(NW_NOTE).getRange(i + 2, 3, 1, 2).setValues([['', '']]); });
  });
}
