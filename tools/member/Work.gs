/**
 * 자문업무 도우미: 내부관리의 업무현황(업무내역과 진척도)
 *
 * 회원 저장소(Code.gs)와 같은 Apps Script 프로젝트에서 돕니다. 이 파일에는 적을 비밀번호가 없습니다. 요청은 Office.gs 의 office_ 를 거쳐 옵니다.
 *
 *  - 일반: 본인이 올린 업무만 보고 고칩니다.
 *  - 팀장: 본인 업무와, 같은 팀 「일반」 회원의 업무를 보고 고칩니다.
 *  - 파트너보, 준파트너, 파트너: 모두의 업무를 봅니다. 고치는 것은 본인 업무만 됩니다.
 *  - 지우기는 누구나 본인이 올린 것만 됩니다.
 *  - 세부과제: 업무를 볼 수 있으면 봅니다. 등록하고 체크하는 것은 그 업무를 고칠 수 있는 사람과, 수행자에 이름이 있는 사람만 됩니다.
 *  - 권한과 팀은 관리자가 정한 「업무현황 권한」 시트만 봅니다. 회원이 「내 정보」에서 적는 직책·소속팀으로는 권한이 바뀌지 않습니다. 정하지 않은 회원은 「일반」입니다.
 *  - 회원사 관리(자문): 로그인한 회원이면 누구나 회원사, 담당자, 계약기간, 비고를 보고 고칩니다. 칸마다 마지막에 저장한 내용이 남습니다.
 */
var WK_GRADES = ['일반', '팀장', '파트너보', '준파트너', '파트너'];
var WK_PERM = { book: 'work', name: '업무현황 권한', head: ['회원번호', '아이디', '이름', '권한', '팀', '바꾼 시각'] };
var WK_DOC = { book: 'work', name: '업무현황', head: ['등록번호', '등록 시각', '고친 시각', '고친 사람', '회원번호', '성명', '진행상황', '착수일자', '완료일자', '업무분류1', '업무분류2', '세부 업무 내용', '회사명', '관련기관',
  '착수금', '완료금', '총금액', '계약자1', '계약자2', '계약자3', '계약자4', '수행자1', '수행자2', '수행자3', '수행자4', '수행인원', '비고', '유형', '세분류'] };
// 진척도의 「현재 업무량」을 나누는 유형(노무사님이 정함). docs/work.js 의 TYPES 와 같아야 합니다
var WK_TYPES = ['노동위원회 사건', '노동부 사건', '컨설팅', '규정 검토', '조사', '강의', '팀업무', '기타'];
// 이름을 바꾸기 전에 저장한 유형. 시트는 그대로 두고 읽을 때 새 이름으로 보냅니다
var WK_WAS = { '컨설팅(인사제도)': '컨설팅', '괴롭힘/성희롱/징계조사': '조사' };
// 회원사 관리(자문). 지운 회원사도 줄은 남기고 「지운 시각」만 적습니다
var WK_CO = { book: 'work', name: '회원사 관리', head: ['등록번호', '등록 시각', '고친 시각', '고친 사람', '회원사', '담당자1', '담당자2', '담당자3', '담당자4', '담당자5', '계약기간', '비고', '지운 시각'] };
// 업무마다 딸린 세부과제. 마친 시각이 있으면 마친 것입니다
var WK_TASK = { book: 'work', name: '세부과제', head: ['과제번호', '등록 시각', '업무번호', '등록한 사람', '세부과제', '기한', '마친 시각', '마친 사람'] };
var WK_TASKS = 50;                                             // 업무 하나에 넣는 세부과제 수
// 처음 한 번 넣는 회원사 명단. 회사 이름이 있으므로 이 저장소에는 적지 않습니다. 비공개 파일에서 채워 붙여 넣습니다(한 줄에 회원사|담당자,담당자|계약기간|비고)
var WK_CO_SEED = '';
// 담당자로 고를 수 있는 사람. 처음 한 번 아래 이름을 시트에 넣고, 그 뒤에는 시트에서 이름을 더하거나 지우면 화면에 바로 나옵니다. 이름은 비공개 파일에서 채웁니다
var WK_WHO = { book: 'work', name: '담당 노무사', head: ['이름'] };
var WK_WHO_SEED = '';
var WK_MANY = 1000;                                            // 엑셀로 한 번에 올리는 줄 수

function work_(m, r) {
  switch (r.act) {
    case 'worklist': return wkList_(m);
    case 'workadd': return wkAdd_(m, r);
    case 'workedit': return wkEdit_(m, r);
    case 'workdel': return wkDel_(m, r);
    case 'worktask': return wkTask_(m, r);
    case 'workco': return wkCo_(m);
    case 'workcoadd': return wkCoAdd_(m, r);
    case 'workcoset': return wkCoSet_(m, r);
    case 'workcodel': return wkCoDel_(m, r);
    default: fail_('알 수 없는 요청입니다.');
  }
}

/* ---------- 권한 ---------- */
function wkPerms_() { var o = {}; ofRows_(WK_PERM).forEach(function (x, i) { o[String(x[0])] = { n: i + 2, grade: WK_GRADES.indexOf(String(x[3])) >= 0 ? String(x[3]) : '일반', team: String(x[4]) }; }); return o; }
// 개인별로 정하지 않았으면 직급·직책별 기본값(Perm.gs)을 씁니다. 그때의 팀은 회원 정보에 적힌 팀입니다(def)
function wkOf_(P, no) {
  if (P[no]) return P[no];
  var W = P[''] || (P[''] = { who: pmWho_(), g: pmGroups_() }), w = W.who[no], g = (w && w.g && W.g[w.g].grade) || '';
  return g && g !== '일반' ? { grade: g, team: w.team, def: true } : { grade: '일반', team: '', own: w ? w.team : '' };
}
function wkTeam_(s) { return String(s || '').replace(/\s/g, ''); }
// 회원 m 이 회원번호 no 의 업무에 할 수 있는 일
function wkCan_(P, m, no) {
  if (no === m.no) return { see: true, edit: true };
  var a = wkOf_(P, m.no), b = wkOf_(P, no);
  if (WK_GRADES.indexOf(a.grade) >= 2) return { see: true, edit: false };
  var mate = a.grade === '팀장' && b.grade === '일반' && !!wkTeam_(a.team) && wkTeam_(a.team) === wkTeam_(b.team || (a.def ? b.own : ''));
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
  else if (c < h.length) sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');   // 나중에 늘린 칸의 머리글
  return sh;
}
function wkList_(m) {
  var P = wkPerms_(), me = wkOf_(P, m.no), who = {}, items = [], K = wkTasks_();
  var add = function (no, name, gone) {
    if (who[no]) return who[no].can;
    var c = wkCan_(P, m, no), g = wkOf_(P, no);
    who[no] = { can: c, v: { k: wkKey_(no), name: name, team: g.team, mine: no === m.no, gone: gone } }; return c;
  };
  add(m.no, m.name, false);
  rows_().map(view_).filter(usable_).forEach(function (x) { add(x.no, x.name, false); });
  wkRows_().forEach(function (x) {
    var no = String(x[4]), c = add(no, String(x[5]), true);
    if (c.see) items.push({ id: String(x[0]), k: wkKey_(no), edit: c.edit, own: no === m.no, todo: c.edit || wkPer_(x, m), t: K[String(x[0])] || [], up: iso_(x[2]), by: String(x[3]), v: wkShow_(x) });
  });
  var people = Object.keys(who).filter(function (no) { return who[no].can.see; }).map(function (no) { return who[no].v; });
  var used = {}; items.forEach(function (x) { used[x.k] = 1; });
  return { ok: true, grade: rankOf_(m.name).labels[me.grade] || me.grade, team: me.team, v: 4, people: people.filter(function (p) { return !p.gone || used[p.k]; }), items: items };
}
// 세분류 칸이 없는 옛 시트도 읽습니다(있는 칸까지만 읽음)
function wkRows_() {
  var sh = ofBook_(WK_DOC).getSheetByName(WK_DOC.name), last = sh ? sh.getLastRow() : 0, n = WK_DOC.head.length;
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, Math.min(n, sh.getMaxColumns())).getValues().map(function (x) { while (x.length < n) x.push(''); return x; });
}
function wkShow_(x) {
  var s = x.slice(6).map(function (y) { return y instanceof Date ? iso_(y).slice(0, 10) : y === '' || y == null ? '' : typeof y === 'number' ? y : String(y); }), nm = function (a) { return a.filter(String); };
  return { st: s[0], from: s[1], to: s[2], c1: s[3], c2: s[4], title: s[5], co: s[6], org: s[7], fee1: s[8], fee2: s[9], sum: s[10], con: nm(s.slice(11, 15)), per: nm(s.slice(15, 19)), memo: s[20], type: WK_WAS[s[21]] || s[21], sub: s[22] };
}
// 화면이 보낸 값을 시트의 「진행상황」부터 「비고」까지로 바꿉니다
function wkVals_(v) {
  v = v || {};
  var st = String(v.st || ''), title = clean_(v.title, 200), d = function (s, t) { if (!s) return ''; var y = ofDay_(s); if (!y) fail_(t + '를 확인해 주세요.'); return y; };
  if (['진행중', '완료', '중단'].indexOf(st) < 0) fail_('진행상황을 선택해 주세요.');
  if (!title) fail_('세부 업무 내용을 적어 주세요.');
  var type = String(v.type || ''); type = WK_WAS[type] || type; if (type && WK_TYPES.indexOf(type) < 0) fail_('유형을 선택해 주세요.');
  var from = d(v.from, '착수일자'), to = d(v.to, '완료일자'), f1 = wkFee_(v.fee1), f2 = wkFee_(v.fee2);
  var four = function (a) { a = (Array.isArray(a) ? a : []).map(function (s) { return clean_(s, 40); }).filter(String).slice(0, 4); while (a.length < 4) a.push(''); return a; }, per = four(v.per);
  // 1보다 작은 금액은 성공보수 비율(0.1 = 10%)이라 총금액에 더하지 않습니다
  var sum = f1 === '' && f2 === '' ? '' : [f1, f2].reduce(function (s, x) { return s + (x >= 1 ? x : 0); }, 0), t = function (s) { return s === '' ? '' : txt_(s); };
  return [st, t(from), t(to), t(clean_(v.c1, 40)), t(clean_(v.c2, 40)), txt_(title), t(clean_(v.co, 100)), t(clean_(v.org, 100)), f1, f2, sum].concat(four(v.con).map(t), per.map(t), [per.filter(String).length, t(clean_(v.memo, 500)), type, t(clean_(v.sub, 40))]);
}
function wkFee_(x) { if (x === '' || x == null) return ''; var n = Number(x); if (!isFinite(n) || n < 0 || n > 1e12) fail_('금액을 확인해 주세요.'); return n; }
function wkAdd_(m, r) {
  var a = Array.isArray(r.items) ? r.items : []; if (!a.length) fail_('올릴 업무가 없습니다.');
  if (a.length > WK_MANY) fail_('한 번에 ' + WK_MANY + '건까지 올릴 수 있습니다.');
  var now = new Date(), V = a.map(function (v, i) { try { return wkVals_(v); } catch (e) { if (e.user && a.length > 1) fail_((i + 1) + '번째 업무: ' + e.message); throw e; } });
  return locked_(function () {
    // 엑셀을 두 번 올려도 겹치지 않게, 본인이 이미 올린 것과 착수일자·세부 내용·회사명·분류가 같으면 건너뜁니다
    var key = function (x) { return [x.from, x.c1, x.c2, x.title, x.co, x.org].join('|'); }, seen = {}, skip = 0, add = [];
    if (r.skip === true) wkRows_().forEach(function (x) { if (String(x[4]) === m.no) seen[key(wkShow_(x))] = 1; });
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
    // 화면에서 없앤 업무분류1, 2는 전에 적힌 값을 그대로 둡니다
    if (!('c1' in r.v)) { v[3] = txt_(String(x.row[9])); v[4] = txt_(String(x.row[10])); }
    var sh = wkSheet_(0); sh.getRange(x.n, 3, 1, 2).setValues([[new Date(), txt_(m.name)]]); sh.getRange(x.n, 7, 1, v.length).setValues([v]);
    return { ok: true };
  });
}
function wkDel_(m, r) {
  return locked_(function () {
    var x = wkFind_(r.id); if (!x || x.no !== m.no) fail_('본인이 올린 업무만 지울 수 있습니다.');
    ofSheet_(WK_DOC).deleteRow(x.n);
    for (var a = ofRows_(WK_TASK), i = a.length - 1; i >= 0; i--) if (String(a[i][2]) === String(r.id)) ofSheet_(WK_TASK).deleteRow(i + 2);   // 딸린 세부과제도 지웁니다
    return { ok: true };
  });
}
function wkFind_(id) { var a = wkRows_(); for (var i = 0; i < a.length; i++) if (id && String(a[i][0]) === String(id)) return { n: i + 2, no: String(a[i][4]), row: a[i] }; return null; }

/* ---------- 세부과제 ---------- */
function wkPer_(x, m) { return x.slice(21, 25).some(function (n) { return wkTeam_(n) === wkTeam_(m.name); }); }   // 수행자 1~4
function wkTaskShow_(x) { var d = x[5] instanceof Date ? iso_(x[5]).slice(0, 10) : String(x[5] || ''); return { id: String(x[0]), t: String(x[4]), d: d, done: x[6] ? iso_(x[6]) : '', by: String(x[7] || ''), who: String(x[3]) }; }
function wkTasks_() { var o = {}; ofRows_(WK_TASK).forEach(function (x) { var k = String(x[2]); (o[k] = o[k] || []).push(wkTaskShow_(x)); }); return o; }
// 오늘 브리핑에 넣을 것: 본인이 올렸거나 수행자에 이름이 있는 진행중 업무의, 남은 세부과제와 오늘 마친 세부과제
function wkBrief_(m, day) {
  var P = wkPerms_(), K = wkTasks_(), L = [];
  wkRows_().forEach(function (x) {
    var no = String(x[4]), c = wkCan_(P, m, no), per = wkPer_(x, m), t = (K[String(x[0])] || []).filter(function (y) { return !y.done || y.done.slice(0, 10) === day; });
    if (t.length && String(x[6]) === '진행중' && (no === m.no || c.see && per)) { var v = wkShow_(x); L.push({ id: String(x[0]), title: v.title, co: v.co, todo: c.edit || per, t: t }); }
  });
  return L;
}
// 등록(add), 고치기(edit), 체크와 되돌리기(check), 지우기(del). 체크는 누를 때의 상태가 아니라 바꿀 상태(on)를 받아, 두 번 보내도 뒤집히지 않습니다
function wkTask_(m, r) {
  var put = r.do === 'add' || r.do === 'edit', t = put ? clean_(r.text, 200) : '', d = put && r.due ? ofDay_(r.due) : '';
  if (['add', 'edit', 'check', 'del'].indexOf(r.do) < 0) fail_('알 수 없는 요청입니다.');
  if (put && !t) fail_('세부과제를 적어 주세요.');
  if (put && r.due && !d) fail_('기한을 확인해 주세요.');
  return locked_(function () {
    var a = ofRows_(WK_TASK), n = -1, now = new Date();
    if (r.do !== 'add') { a.forEach(function (x, i) { if (r.task && String(x[0]) === String(r.task)) n = i; }); if (n < 0) fail_('세부과제를 찾을 수 없습니다. 새로 고쳐 확인해 주세요.'); }
    var id = String(r.do === 'add' ? r.id : a[n][2]), w = wkFind_(id);
    if (!w || !(wkCan_(wkPerms_(), m, w.no).edit || wkCan_(wkPerms_(), m, w.no).see && wkPer_(w.row, m))) fail_('세부과제를 바꿀 수 있는 업무가 아닙니다. 새로 고쳐 확인해 주세요.');
    var sh = ofSheet_(WK_TASK), x;
    if (r.do === 'add') {
      if (a.filter(function (y) { return String(y[2]) === id; }).length >= WK_TASKS) fail_('세부과제는 업무마다 ' + WK_TASKS + '개까지 등록할 수 있습니다.');
      x = [txt_(rand_().slice(0, 16)), now, txt_(id), txt_(m.name), txt_(t), d ? txt_(d) : '', '', '']; sh.appendRow(x); x = x.map(function (s) { return typeof s === 'string' ? s.replace(/^'/, '') : s; });
      return { ok: true, task: wkTaskShow_(x) };
    }
    if (r.do === 'del') { sh.deleteRow(n + 2); return { ok: true }; }
    x = a[n];
    if (r.do === 'edit') { sh.getRange(n + 2, 5, 1, 2).setValues([[txt_(t), d ? txt_(d) : '']]); x[4] = t; x[5] = d; }
    else if (!!x[6] !== (r.on === true)) { x[6] = r.on === true ? now : ''; x[7] = r.on === true ? m.name : ''; sh.getRange(n + 2, 7, 1, 2).setValues([[x[6], x[7] ? txt_(x[7]) : '']]); }
    return { ok: true, task: wkTaskShow_(x) };
  });
}

/* ---------- 회원사 관리(자문) ---------- */
function wkCo_(m) {
  wkCoSeed_();
  var used = {}, items = [];
  ofRows_(WK_CO).forEach(function (x) {
    if (x[12]) return;
    var t = function (y) { return y instanceof Date ? iso_(y).slice(0, 10) : String(y); }, w = x.slice(5, 10).map(t);
    w.forEach(function (n) { if (n) used[n] = 1; }); items.push({ id: String(x[0]), co: t(x[4]), who: w, term: t(x[10]), memo: t(x[11]) });
  });
  var names = wkWho_();
  if (!names.length) { rows_().map(view_).filter(usable_).forEach(function (x) { used[x.name] = 1; }); names = Object.keys(used).sort(); }   // 명단이 없으면 회원 이름에서 고릅니다
  return { ok: true, items: items, names: names };
}
function wkWho_() {
  var p = props_(), get = function () { return ofRows_(WK_WHO).map(function (x) { return clean_(x[0], 40); }).filter(function (n, i, a) { return n && a.indexOf(n) === i; }); };
  if (WK_WHO_SEED && !p.getProperty('WK_WHO_SEED')) locked_(function () {
    if (p.getProperty('WK_WHO_SEED')) return;
    if (!get().length) { var V = WK_WHO_SEED.split(',').map(function (n) { return [txt_(n)]; }); ofSheet_(WK_WHO).getRange(2, 1, V.length, 1).setValues(V); }
    SpreadsheetApp.flush(); p.setProperty('WK_WHO_SEED', '1');
  });
  return get();
}
// 명단을 처음 한 번만 넣습니다. 한 번 넣은 뒤에는 코드를 다시 붙여 넣어도 회원들이 고친 내용을 건드리지 않습니다
function wkCoSeed_() {
  var p = props_(); if (!WK_CO_SEED || p.getProperty('WK_CO_SEED')) return;
  locked_(function () {
    if (p.getProperty('WK_CO_SEED')) return;
    var sh = ofSheet_(WK_CO), now = new Date();
    if (sh.getLastRow() < 2) {
      var V = WK_CO_SEED.split('\n').filter(String).map(function (l) {
        var a = l.split('|'), w = a[1] ? a[1].split(',') : []; while (w.length < 5) w.push('');
        return [txt_(rand_().slice(0, 16)), now, '', ''].concat([a[0]].concat(w, [a[2], a[3]]).map(function (s) { return s ? txt_(s) : ''; }), ['']);
      });
      if (sh.getMaxRows() < V.length + 1) sh.insertRowsAfter(sh.getMaxRows(), V.length + 1 - sh.getMaxRows());
      sh.getRange(2, 1, V.length, V[0].length).setValues(V);
    }
    SpreadsheetApp.flush(); p.setProperty('WK_CO_SEED', '1');
  });
}
function wkCoName_(s, a, id) {
  var n = clean_(s, 100), k = n.replace(/\s/g, ''); if (!n) fail_('회원사 이름을 적어 주세요.');
  if (a.some(function (x) { return !x[12] && String(x[0]) !== id && String(x[4]).replace(/\s/g, '') === k; })) fail_('이미 있는 회원사입니다.');
  return n;
}
function wkCoAdd_(m, r) {
  return locked_(function () {
    var n = wkCoName_(r.co, ofRows_(WK_CO), ''), id = rand_().slice(0, 16), now = new Date();
    ofSheet_(WK_CO).appendRow([txt_(id), now, now, txt_(m.name), txt_(n), '', '', '', '', '', '', '', '']); return { ok: true, id: id, co: n };
  });
}
function wkCoAt_(a, id) { for (var i = 0; i < a.length; i++) if (id && String(a[i][0]) === String(id) && !a[i][12]) return i + 2; fail_('회원사를 찾을 수 없습니다. 새로 고쳐 확인해 주세요.'); }
// 한 칸만 바꿉니다. 그래서 여러 명이 같은 회원사의 다른 칸을 고쳐도 서로 지우지 않고, 같은 칸이면 마지막 것이 남습니다
function wkCoSet_(m, r) {
  var c = { co: 5, who0: 6, who1: 7, who2: 8, who3: 9, who4: 10, term: 11, memo: 12 }, f = String(r.f); if (!Object.prototype.hasOwnProperty.call(c, f)) fail_('알 수 없는 칸입니다.');
  return locked_(function () {
    var a = ofRows_(WK_CO), n = wkCoAt_(a, r.id), v = f === 'co' ? wkCoName_(r.v, a, String(r.id)) : clean_(r.v, f === 'memo' ? 500 : f === 'term' ? 60 : 40), sh = ofSheet_(WK_CO);
    sh.getRange(n, c[f]).setValue(v ? txt_(v) : ''); sh.getRange(n, 3, 1, 2).setValues([[new Date(), txt_(m.name)]]); return { ok: true, v: v };
  });
}
function wkCoDel_(m, r) {
  return locked_(function () {
    var n = wkCoAt_(ofRows_(WK_CO), r.id), sh = ofSheet_(WK_CO), now = new Date();
    sh.getRange(n, 3, 1, 2).setValues([[now, txt_(m.name)]]); sh.getRange(n, 13).setValue(now); return { ok: true };
  });
}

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
