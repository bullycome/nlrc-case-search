/**
 * 자문업무 도우미: 내부관리의 업무현황(업무내역과 진척도)
 *
 * 회원 저장소(Code.gs)와 같은 Apps Script 프로젝트에서 돕니다. 이 파일에는 적을 비밀번호가 없습니다. 요청은 Office.gs 의 office_ 를 거쳐 옵니다.
 *
 *  - 일반: 본인이 올린 업무만 보고 고칩니다.
 *  - 팀장: 본인 업무와, 같은 팀 「일반」 회원의 업무를 보고 고칩니다.
 *  - 파트너보, 준파트너, 파트너: 모두의 업무를 봅니다. 고치는 것은 본인 업무만 됩니다.
 *  - 지우기는 누구나 본인이 올린 것만 됩니다.
 *  - 권한과 팀은 관리자가 정한 「업무현황 권한」 시트만 봅니다. 회원이 「내 정보」에서 적는 직책·소속팀으로는 권한이 바뀌지 않습니다. 정하지 않은 회원은 「일반」입니다.
 */
var WK_GRADES = ['일반', '팀장', '파트너보', '준파트너', '파트너'];
var WK_PERM = { book: 'work', name: '업무현황 권한', head: ['회원번호', '아이디', '이름', '권한', '팀', '바꾼 시각'] };
var WK_DOC = { book: 'work', name: '업무현황', head: ['등록번호', '등록 시각', '고친 시각', '고친 사람', '회원번호', '성명', '진행상황', '착수일자', '완료일자', '업무분류1', '업무분류2', '세부 업무 내용', '회사명', '관련기관',
  '착수금', '완료금', '총금액', '계약자1', '계약자2', '계약자3', '계약자4', '수행자1', '수행자2', '수행자3', '수행자4', '수행인원', '비고', '유형'] };
// 진척도의 「현재 업무량」을 나누는 유형(노무사님이 정함). docs/work.js 의 TYPES 와 같아야 합니다
var WK_TYPES = ['노동위원회 사건', '노동부 사건', '컨설팅(인사제도)', '규정 검토', '괴롭힘/성희롱/징계조사', '강의', '팀업무', '기타'];
var WK_MANY = 1000;                                            // 엑셀로 한 번에 올리는 줄 수

function work_(m, r) {
  switch (r.act) {
    case 'worklist': return wkList_(m);
    case 'workadd': return wkAdd_(m, r);
    case 'workedit': return wkEdit_(m, r);
    case 'workdel': return wkDel_(m, r);
    default: fail_('알 수 없는 요청입니다.');
  }
}

/* ---------- 권한 ---------- */
function wkPerms_() { var o = {}; ofRows_(WK_PERM).forEach(function (x, i) { o[String(x[0])] = { n: i + 2, grade: WK_GRADES.indexOf(String(x[3])) >= 0 ? String(x[3]) : '일반', team: String(x[4]) }; }); return o; }
function wkOf_(P, no) { return P[no] || { grade: '일반', team: '' }; }
function wkTeam_(s) { return String(s || '').replace(/\s/g, ''); }
// 회원 m 이 회원번호 no 의 업무에 할 수 있는 일
function wkCan_(P, m, no) {
  if (no === m.no) return { see: true, edit: true };
  var a = wkOf_(P, m.no), b = wkOf_(P, no);
  if (WK_GRADES.indexOf(a.grade) >= 2) return { see: true, edit: false };
  var mate = a.grade === '팀장' && b.grade === '일반' && !!wkTeam_(a.team) && wkTeam_(a.team) === wkTeam_(b.team);
  return { see: mate, edit: mate };
}
function wkKey_(no) { return sign_('work:' + no).slice(0, 16); }  // 회원번호 대신 화면에 보내는 번호

/* ---------- 업무 ---------- */
// 구글의 새 시트는 26칸, 1000줄입니다. 업무현황은 그보다 넓고, 엑셀을 올리면 길어질 수 있어 모자라는 칸과 줄을 먼저 늘립니다
function wkSheet_(more) {
  var ss = ofBook_(WK_DOC), h = WK_DOC.head, sh = ss.getSheetByName(WK_DOC.name) || ss.insertSheet(WK_DOC.name), c = sh.getMaxColumns(), r = sh.getMaxRows(), last = Math.max(sh.getLastRow(), 1);
  if (c < h.length) sh.insertColumnsAfter(c, h.length - c);
  if (r < last + more) sh.insertRowsAfter(r, last + more - r);
  if (sh.getLastRow() < 1) { sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function wkList_(m) {
  var P = wkPerms_(), me = wkOf_(P, m.no), who = {}, items = [];
  var add = function (no, name, gone) {
    if (who[no]) return who[no].can;
    var c = wkCan_(P, m, no), g = wkOf_(P, no);
    who[no] = { can: c, v: { k: wkKey_(no), name: name, team: g.team, mine: no === m.no, gone: gone } }; return c;
  };
  add(m.no, m.name, false);
  rows_().map(view_).filter(usable_).forEach(function (x) { add(x.no, x.name, false); });
  ofRows_(WK_DOC).forEach(function (x) {
    var no = String(x[4]), c = add(no, String(x[5]), true);
    if (c.see) items.push({ id: String(x[0]), k: wkKey_(no), edit: c.edit, own: no === m.no, up: iso_(x[2]), by: String(x[3]), v: wkShow_(x) });
  });
  var people = Object.keys(who).filter(function (no) { return who[no].can.see; }).map(function (no) { return who[no].v; });
  var used = {}; items.forEach(function (x) { used[x.k] = 1; });
  return { ok: true, grade: rankOf_(m.name).labels[me.grade] || me.grade, team: me.team, people: people.filter(function (p) { return !p.gone || used[p.k]; }), items: items };
}
function wkShow_(x) {
  var s = x.slice(6).map(function (y) { return y instanceof Date ? iso_(y).slice(0, 10) : y === '' || y == null ? '' : typeof y === 'number' ? y : String(y); }), nm = function (a) { return a.filter(String); };
  return { st: s[0], from: s[1], to: s[2], c1: s[3], c2: s[4], title: s[5], co: s[6], org: s[7], fee1: s[8], fee2: s[9], sum: s[10], con: nm(s.slice(11, 15)), per: nm(s.slice(15, 19)), memo: s[20], type: s[21] };
}
// 화면이 보낸 값을 시트의 「진행상황」부터 「비고」까지로 바꿉니다
function wkVals_(v) {
  v = v || {};
  var st = String(v.st || ''), title = clean_(v.title, 200), d = function (s, t) { if (!s) return ''; var y = ofDay_(s); if (!y) fail_(t + '를 확인해 주세요.'); return y; };
  if (st !== '진행중' && st !== '완료') fail_('진행상황을 선택해 주세요.');
  if (!title) fail_('세부 업무 내용을 적어 주세요.');
  var type = String(v.type || ''); if (type && WK_TYPES.indexOf(type) < 0) fail_('유형을 선택해 주세요.');
  var from = d(v.from, '착수일자'), to = d(v.to, '완료일자'), f1 = wkFee_(v.fee1), f2 = wkFee_(v.fee2);
  var four = function (a) { a = (Array.isArray(a) ? a : []).map(function (s) { return clean_(s, 40); }).filter(String).slice(0, 4); while (a.length < 4) a.push(''); return a; }, per = four(v.per);
  // 1보다 작은 금액은 성공보수 비율(0.1 = 10%)이라 총금액에 더하지 않습니다
  var sum = f1 === '' && f2 === '' ? '' : [f1, f2].reduce(function (s, x) { return s + (x >= 1 ? x : 0); }, 0), t = function (s) { return s === '' ? '' : txt_(s); };
  return [st, t(from), t(to), t(clean_(v.c1, 40)), t(clean_(v.c2, 40)), txt_(title), t(clean_(v.co, 100)), t(clean_(v.org, 100)), f1, f2, sum].concat(four(v.con).map(t), per.map(t), [per.filter(String).length, t(clean_(v.memo, 500)), type]);
}
function wkFee_(x) { if (x === '' || x == null) return ''; var n = Number(x); if (!isFinite(n) || n < 0 || n > 1e12) fail_('금액을 확인해 주세요.'); return n; }
function wkAdd_(m, r) {
  var a = Array.isArray(r.items) ? r.items : []; if (!a.length) fail_('올릴 업무가 없습니다.');
  if (a.length > WK_MANY) fail_('한 번에 ' + WK_MANY + '건까지 올릴 수 있습니다.');
  var now = new Date(), V = a.map(function (v, i) { try { return wkVals_(v); } catch (e) { if (e.user && a.length > 1) fail_((i + 1) + '번째 업무: ' + e.message); throw e; } });
  return locked_(function () {
    // 엑셀을 두 번 올려도 겹치지 않게, 본인이 이미 올린 것과 착수일자·세부 내용·회사명·분류가 같으면 건너뜁니다
    var key = function (x) { return [x.from, x.c1, x.c2, x.title, x.co, x.org].join('|'); }, seen = {}, skip = 0, add = [];
    if (r.skip === true) ofRows_(WK_DOC).forEach(function (x) { if (String(x[4]) === m.no) seen[key(wkShow_(x))] = 1; });
    V.forEach(function (v) {
      var plain = v.map(function (s) { return typeof s === 'string' && s.charAt(0) === "'" ? s.slice(1) : s; }), k = key(wkShow_(['', '', '', '', '', ''].concat(plain)));
      if (r.skip === true && seen[k]) { skip++; return; }
      add.push([txt_(rand_().slice(0, 16)), now, '', '', txt_(m.no), txt_(m.name)].concat(v));
    });
    if (add.length) { var sh = wkSheet_(add.length); sh.getRange(sh.getLastRow() + 1, 1, add.length, add[0].length).setValues(add); }
    return { ok: true, added: add.length, skipped: skip };
  });
}
function wkEdit_(m, r) {
  var v = wkVals_(r.v);
  return locked_(function () {
    var x = wkFind_(r.id);
    if (!x || !wkCan_(wkPerms_(), m, x.no).edit) fail_('고칠 수 있는 업무가 아닙니다. 새로 고쳐 확인해 주세요.');
    var sh = ofSheet_(WK_DOC); sh.getRange(x.n, 3, 1, 2).setValues([[new Date(), txt_(m.name)]]); sh.getRange(x.n, 7, 1, v.length).setValues([v]);
    return { ok: true };
  });
}
function wkDel_(m, r) {
  return locked_(function () {
    var x = wkFind_(r.id); if (!x || x.no !== m.no) fail_('본인이 올린 업무만 지울 수 있습니다.');
    ofSheet_(WK_DOC).deleteRow(x.n); return { ok: true };
  });
}
function wkFind_(id) { var a = ofRows_(WK_DOC); for (var i = 0; i < a.length; i++) if (id && String(a[i][0]) === String(id)) return { n: i + 2, no: String(a[i][4]) }; return null; }

/* ---------- 관리자: 권한과 팀 ---------- */
// Office.gs 의 ofAdmin_ 이 회원 관리 비밀번호를 확인한 뒤에 부릅니다
function wkAdmin_(r) {
  var all = rows_().map(view_);
  if (r.act === 'adminWorkSave') locked_(function () {
    var P = wkPerms_(), sh = ofSheet_(WK_PERM);
    (Array.isArray(r.items) ? r.items : []).forEach(function (i) {
      var x = all.filter(function (y) { return y.no === i.no; })[0]; if (!x) fail_('회원을 찾을 수 없습니다. 새로 고쳐 확인해 주세요.');
      if (WK_GRADES.indexOf(i.grade) < 0) fail_('권한을 선택해 주세요.');
      var v = [txt_(x.no), txt_(x.id), txt_(x.name), i.grade, txt_(clean_(i.team, 40)), new Date()];
      if (P[x.no]) sh.getRange(P[x.no].n, 1, 1, v.length).setValues([v]); else sh.appendRow(v);
    });
  });
  else if (r.act !== 'adminWork') fail_('알 수 없는 요청입니다.');
  var Q = wkPerms_();
  return { ok: true, grades: WK_GRADES, members: all.map(function (x) { var p = Q[x.no]; return { no: x.no, id: x.id, name: x.name, st: x.st, role: title_(x), own: x.team, set: !!p, grade: p ? p.grade : '', team: p ? p.team : '' }; }) };
}
// 탈퇴하거나 삭제된 회원의 권한을 지웁니다. 올린 업무는 남습니다(Code.gs 가 부름)
function wkOut_(m) { locked_(function () { var p = wkPerms_()[m.no]; if (p) ofSheet_(WK_PERM).deleteRow(p.n); }); }
