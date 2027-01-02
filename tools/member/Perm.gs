/**
 * 자문업무 도우미: 회원별 기능 권한(탭과 탭 안의 기능)
 *
 * 회원 저장소(Code.gs)와 같은 Apps Script 프로젝트에서 돕니다. 이 파일에는 적을 비밀번호가 없습니다.
 *
 *  - 정하지 않은 회원은 지금까지와 똑같이 씁니다. 「기능 권한」 시트에는 관리자가 막은 것(과 따로 연 것)만 적습니다.
 *  - 아래 PM_ACT 에 있는 요청은 여기서 막습니다. 나머지 탭(공개 저장소에 자료가 있는 탭, 비밀번호가 따로 있는 탭)은 이 서버를 거치지 않으므로 화면에서만 숨깁니다(docs/perm.js).
 *  - 의견서 검색·다운로드는 「의견서 권한」, 업무 현황의 조회 범위와 팀은 「업무현황 권한」 시트를 그대로 씁니다. 시스템 관리 창에서 한 화면으로 모아 정할 뿐입니다.
 */
var PM_SHEET = { name: '기능 권한', head: ['회원번호', '아이디', '이름', '막은 기능', '따로 연 기능', '바꾼 시각'] };
// 기능 이름. docs/perm.js 의 목록과 같아야 합니다(opinion.see, opinion.dl 은 의견서 권한 시트에 있어 여기에 없음). 점 앞이 탭입니다
var PM_KEYS = ['leave', 'outing', 'outing.add', 'work', 'work.add', 'work.co', 'work.coedit', 'approve', 'chat', 'chat.room', 'chat.file',
  'interp', 'interp.send', 'case', 'case.gen', 'case.send', 'guide', 'guide.dl', 'guide.send', 'law', 'law.send', 'share', 'share.up', 'share.dl', 'share.send', 'forms', 'forms.up', 'forms.send', 'opinion', 'opinion.add', 'opinion.point', 'qna', 'qna.ask', 'qna.com', 'bully',
  'rules', 'rules.dl', 'rules.send', 'issue', 'issue.send', 'mgr', 'mgr.note', 'mgr.ask', 'mgr.line'];
// 관리자가 하는 일은 공지 등록, 열람 승인, 결재라인 셋뿐입니다(노무사님 결정, 2027. 1. 1.). 관리자는 막지 않으면 되고, 그 밖의 회원은 시스템 관리자가 따로 열어야 됩니다
// 직책 지정과 의견서 열람 기준은 시스템 관리자만 합니다. 전에 저장한 줄에 남은 그 이름(mgr.title, mgr.rate)은 읽을 때 버립니다
var PM_MGR = ['mgr.note', 'mgr.ask', 'mgr.line'];
function pmMgr_(m, badge, key) { if (PM_MGR.indexOf(key) < 0) return false; var p = pmOf_(m.no); return badge ? pmOk_(p.off, key) : p.on.indexOf('mgr') >= 0 && p.on.indexOf(key) >= 0; }
var PM_ACT = {
  office: { submit: 'leave', outs: 'outing', rooms: 'outing', outadd: 'outing.add', outedit: 'outing.add', outdel: 'outing.add', docs: 'approve', decide: 'approve',
    worklist: 'work', workadd: 'work.add', workedit: 'work.add', workdel: 'work.add', workco: 'work.co', workcoadd: 'work.coedit', workcoset: 'work.coedit', workcodel: 'work.coedit' },
  chat: { put: 'chat.file', invite: 'chat.room' },
  opinion: { add: 'opinion.add', use: 'opinion.point', read: 'opinion.point', ask: 'opinion.point' },
  point: { share: 'share.up', rule: 'forms.up' },
  qna: { add: 'qna.ask', com: 'qna.com' }
};

function pmRows_() {
  var list = function (s) { return String(s || '').split(' ').filter(function (k) { return PM_KEYS.indexOf(k) >= 0; }); };
  return ofRows_(PM_SHEET).map(function (x, i) { return { n: i + 2, no: String(x[0]), off: list(x[3]), on: list(x[4]) }; });
}
function pmOf_(no) { var x = pmRows_().filter(function (y) { return y.no === no; })[0]; return { off: x ? x.off : [], on: x ? x.on : [] }; }
// 탭을 막으면 그 안의 기능도 모두 막힙니다. 회원사 명단을 못 보면 고치지도 못합니다
function pmOk_(off, key) { return [key, key.split('.')[0]].concat(key === 'work.coedit' ? 'work.co' : []).every(function (k) { return off.indexOf(k) < 0; }); }
// 회원의 요청을 받기 전에 부릅니다(office_, chat_, opinion_). 막은 기능이면 여기서 멈춥니다
function pmNeed_(m, part, r) {
  var act = String(r.act || ''), t = PM_ACT[part], key = Object.prototype.hasOwnProperty.call(t, act) ? t[act] : part === 'office' ? '' : part;
  if (part === 'chat' && act === 'room' && r.group === true) key = 'chat.room';
  if (key && !pmOk_(pmOf_(m.no).off, key)) fail_('관리자가 허용하지 않은 기능입니다. 필요하면 관리자에게 요청해 주세요.', 'perm');
}
// 메신저를 막은 회원은 대화 상대 명단에서도 빠집니다
function pmChat_() { var P = {}; pmRows_().forEach(function (x) { P[x.no] = x.off; }); return function (x) { return pmOk_(P[x.no] || [], 'chat'); }; }

/* ---------- 내 권한 ---------- */
// 「내 정보」의 권한 안내. 본인 것만 보냅니다. 볼 때마다 지금 값을 읽으므로 시스템 관리자가 개인별 권한이나 열람 기준을 바꾸면 그대로 나옵니다
function pmMine_(m) {
  var p = pmOf_(m.no), o = opPermOf_(m.no), w = wkPerms_()[m.no], own = nwOwn_(m), S = typeof ptSet_ === 'function' ? ptSet_() : null;
  return { ok: true, off: p.off, on: p.on, see: o.see, dl: !!(o.see && o.dl), own: own, badge: nwBadge_(m.no, m.name), role: m.role, rank: m.rank, grade: w ? w.grade : '', wteam: w ? w.team : '',
    pow: PM_MGR.filter(function (k) { return nwCan_(m, k); }), lines: ofLines_().filter(function (x) { return x.steps.some(function (s) { return s.no === m.no; }); }).map(function (x) { return x.team; }),
    cost: S && ptCost_(S, '*', m), rate: S && { base: [ptRate_(S, '*', 1), ptRate_(S, '*', 2)], lead: [ptRate_(S, '*', 3), ptRate_(S, '*', 4)] } };
}

/* ---------- 관리자 ---------- */
// Office.gs 의 ofAdmin_ 이 회원 관리 비밀번호를 확인한 뒤에 부릅니다
function pmAdmin_(r) {
  if (r.act === 'adminPermSave') pmSave_(r); else if (r.act !== 'adminPerm') fail_('알 수 없는 요청입니다.');
  var P = {}, O = {}, W = wkPerms_(), line = {};
  pmRows_().forEach(function (x) { P[x.no] = x; }); opPerms_().forEach(function (x) { O[x.no] = x; });
  ofLines_().forEach(function (x) { x.steps.forEach(function (s) { line[s.no] = 1; }); });
  return { ok: true, grades: WK_GRADES, members: rows_().map(view_).map(function (x) {
    var p = P[x.no] || {}, o = O[x.no] || {}, w = W[x.no];
    return { no: x.no, id: x.id, name: x.name, team: x.team, role: title_(x), st: x.st, off: p.off || [], on: p.on || [], see: !!o.see, dl: !!(o.see && o.dl), grade: w ? w.grade : '', wteam: w ? w.team : '', badge: x.st === '정상' && !!(typeof nwBadge_ === 'function' ? nwBadge_(x.no, x.name) : rankOf_(x.name).badge), line: !!line[x.no] };
  }) };
}
function pmSave_(r) {
  var m = byNo_(String(r.no || '')); if (!m) fail_('회원을 찾을 수 없습니다. 새로 고쳐 확인해 주세요.');
  var pick = function (a) { return PM_KEYS.filter(function (k) { return Array.isArray(a) && a.indexOf(k) >= 0; }); }, off = pick(r.off), on = pick(r.on), was = pmOf_(m.no).off;
  var grade = String(r.grade || ''), team = clean_(r.wteam, 40), o = opPermOf_(m.no), w = wkPerms_()[m.no];
  // 하나라도 잘못되었으면 아무것도 바꾸지 않게, 적기 전에 모두 확인합니다
  if (!Array.isArray(r.off) || !Array.isArray(r.on) || pick(r.off).length !== r.off.length || pick(r.on).length !== r.on.length) fail_('알 수 없는 기능이 있습니다. 화면을 새로 고친 뒤 다시 해 주세요.');
  if (grade && WK_GRADES.indexOf(grade) < 0) fail_('업무 조회 범위를 선택해 주세요.');
  locked_(function () {
    var old = pmRows_().filter(function (x) { return x.no === m.no; })[0], sh = ofSheet_(PM_SHEET), v = [txt_(m.no), txt_(m.id), txt_(m.name), txt_(off.join(' ')), txt_(on.join(' ')), new Date()];
    if (old) sh.getRange(old.n, 1, 1, v.length).setValues([v]); else if (off.length || on.length) sh.appendRow(v);
  });
  if (typeof r.see === 'boolean' && (r.see !== !!o.see || (r.see && r.dl === true) !== !!(o.see && o.dl))) opSetPerm_({ admin: true }, { no: m.no, see: r.see, dl: r.dl === true });
  if (grade && (!w || w.grade !== grade || w.team !== team)) wkAdmin_({ act: 'adminWorkSave', items: [{ no: m.no, grade: grade, team: team }] });
  if (pmOk_(was, 'chat') && !pmOk_(off, 'chat')) chatOut_(m, false);          // 열려 있는 메신저도 바로 끊습니다
}
// 탈퇴하거나 삭제된 회원의 줄을 지웁니다(Code.gs 가 부름)
function pmOut_(m) { locked_(function () { pmRows_().filter(function (x) { return x.no === m.no; }).reverse().forEach(function (x) { ofSheet_(PM_SHEET).deleteRow(x.n); }); }); }
