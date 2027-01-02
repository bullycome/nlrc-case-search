/**
 * 자문업무 도우미: 회원별 기능 권한(탭과 탭 안의 기능)
 *
 * 회원 저장소(Code.gs)와 같은 Apps Script 프로젝트에서 돕니다. 이 파일에는 적을 비밀번호가 없습니다.
 *
 *  - 정하지 않은 회원은 지금까지와 똑같이 씁니다. 「기능 권한」 시트에는 개인별로 기본값과 다르게 정한 것만, 「직급·직책별 권한」 시트에는 기본값을 적습니다.
 *  - 아래 PM_ACT 에 있는 요청은 여기서 막습니다. 나머지 탭(공개 저장소에 자료가 있는 탭, 비밀번호가 따로 있는 탭)은 이 서버를 거치지 않으므로 화면에서만 숨깁니다(docs/perm.js).
 *  - 의견서 검색·다운로드는 「의견서 권한」, 업무 현황의 조회 범위와 팀은 「업무현황 권한」 시트를 그대로 씁니다. 시스템 관리 창에서 한 화면으로 모아 정할 뿐입니다.
 */
var PM_SHEET = { name: '기능 권한', head: ['회원번호', '아이디', '이름', '막은 기능', '따로 연 기능', '바꾼 시각', '읽기 실적', '다운로드 실적'] };
// 기능 이름. docs/perm.js 의 목록과 같아야 합니다(opinion.see, opinion.dl 은 의견서 권한 시트에 있어 여기에 없음). 점 앞이 탭입니다
var PM_KEYS = ['leave', 'outing', 'outing.add', 'work', 'work.add', 'work.co', 'work.coedit', 'approve', 'chat', 'chat.room', 'chat.file',
  'interp', 'interp.send', 'case', 'case.gen', 'case.send', 'guide', 'guide.dl', 'guide.send', 'law', 'law.send', 'share', 'share.up', 'share.dl', 'share.send', 'forms', 'forms.up', 'forms.send', 'opinion', 'opinion.add', 'opinion.point', 'qna', 'qna.ask', 'qna.com', 'bully',
  'rules', 'rules.dl', 'rules.send', 'issue', 'issue.send', 'mgr', 'mgr.note', 'mgr.read', 'mgr.down', 'mgr.line'];
// 관리자가 하는 일은 공지 등록, 의견서 열람 승인(mgr.read), 의견서 다운로드 승인(mgr.down), 결재라인뿐입니다(노무사님 결정, 2027. 1. 1., 승인은 2027. 1. 2.에 둘로 나눔). 
// 직책 지정과 의견서 열람 기준은 시스템 관리자만 합니다. 전에 저장한 줄에 남은 그 이름(mgr.title, mgr.rate)은 읽을 때 버립니다
// 나누기 전에 저장한 mgr.ask 는 둘 다 정한 것으로 읽습니다(pmList_)
var PM_MGR = ['mgr.note', 'mgr.read', 'mgr.down', 'mgr.line'];
// 처음 상태(노무사님 요청, 2027. 1. 2.): 열람 승인은 팀장·선임팀장(자기 팀의 요청, Point.gs 의 ptSeen_), 나머지는 관리자. 그 밖의 회원과 일은 시스템 관리자가 따로 열어야 됩니다
function pmFirst_(g, key) { return key === 'mgr' ? g === '관리자' || PM_LEAD.indexOf(g) >= 0 : key === 'mgr.read' ? PM_LEAD.indexOf(g) >= 0 : g === '관리자'; }
function pmMgr_(m, badge, key) {
  if (PM_MGR.indexOf(key) < 0) return false;
  var p = pmOf_(m.no), g = badge ? '관리자' : (pmWho_()[m.no] || {}).g;
  return ['mgr', key].every(function (k) { return pmFirst_(g, k) ? p.off.indexOf(k) < 0 : p.on.indexOf(k) >= 0; });
}
var PM_ACT = {
  office: { submit: 'leave', outs: 'outing', rooms: 'outing', outadd: 'outing.add', outedit: 'outing.add', outdel: 'outing.add', outsame: 'outing.add', docs: 'approve', decide: 'approve',
    worklist: 'work', workadd: 'work.add', workedit: 'work.add', workdel: 'work.add', worktask: 'work.add', workco: 'work.co', workcoadd: 'work.coedit', workcoset: 'work.coedit', workcodel: 'work.coedit' },
  chat: { put: 'chat.file', invite: 'chat.room' },
  opinion: { add: 'opinion.add', use: 'opinion.point', read: 'opinion.point', ask: 'opinion.point' },
  point: { share: 'share.up', rule: 'forms.up' },
  qna: { add: 'qna.ask', com: 'qna.com' },
  form: { list: 'forms' }
};

/* ---------- 직급·직책별 기본값(노무사님 요청, 2027. 1. 2.) ---------- */
// 회원 한 사람은 아래 다섯 가운데 하나에만 들어갑니다: 관리자, 선임팀장, 팀장, 준파트너 이상, 담당노무사 순서로 먼저 맞는 것. 시스템 관리자에게는 기본값을 쓰지 않습니다
// 승인 전이거나 정지된 회원은 이름만 같을 수 있으므로 직책과 관계없이 담당노무사로 봅니다
// 쓰이는 값은 개인별로 정한 것, 직급·직책별로 정한 것, 처음 값 순서입니다. 의견서 소비 실적은 개인별, 그 의견서에 정한 값, 직급·직책별, 전에 정한 기준, 처음 값 순서입니다
var PM_GROUPS = ['관리자', '준파트너 이상', '선임팀장', '팀장', '담당노무사'], PM_LEAD = ['팀장', '선임팀장'];
var PM_GRP = { name: '직급·직책별 권한', head: ['직급·직책', '막은 기능', '따로 연 기능', '검색', '다운로드', '업무 조회 범위', '읽기 실적', '다운로드 실적', '바꾼 시각'] };
function pmList_(s) { return String(s || '').split(' ').reduce(function (a, k) { return a.concat(k === 'mgr.ask' ? ['mgr.read', 'mgr.down'] : k); }, []).filter(function (k, i, a) { return PM_KEYS.indexOf(k) >= 0 && a.indexOf(k) === i; }); }
function pmNum_(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? '' : Number(v); }
function pmGroups_() {
  return read_('직급·직책별 값', function () {
    var o = {}; PM_GROUPS.forEach(function (g) { o[g] = { n: 0, off: [], on: [], see: false, dl: false, grade: '', cost: ['', ''] }; });
    ofRows_(PM_GRP).forEach(function (x, i) { if (o[x[0]]) o[x[0]] = { n: i + 2, off: pmList_(x[1]), on: pmList_(x[2]), see: x[3] === 'O', dl: x[3] === 'O' && x[4] === 'O', grade: WK_GRADES.indexOf(String(x[5])) >= 0 ? String(x[5]) : '', cost: [pmNum_(x[6]), pmNum_(x[7])] }; });
    return o;
  });
}
function pmGroup_(x) {
  if (x.st !== '정상') return '담당노무사';
  if (ownerNo_() ? ownerNo_() === x.no : rankOf_(x.name).owner) return '';
  if (typeof nwBadge_ === 'function' ? nwBadge_(x.no, x.name) : rankOf_(x.name).badge) return '관리자';
  return PM_LEAD.indexOf(x.role) >= 0 ? x.role : TEAMLESS.indexOf(x.rank) >= 0 ? '준파트너 이상' : '담당노무사';
}
// 회원번호마다 들어가는 곳(g)과 회원 정보의 팀(team)
function pmWho_() { return read_('직급·직책 구분', function () { var o = {}; rows_().map(view_).forEach(function (x) { o[x.no] = { g: pmGroup_(x), team: x.team }; }); return o; }); }
function pmDef_(no) { var w = pmWho_()[no]; return (w && w.g && pmGroups_()[w.g]) || { off: [], on: [], see: false, dl: false, grade: '', cost: ['', ''] }; }
function pmMix_(p, g) {
  var mix = function (a, b, no) { return a.concat(b.filter(function (k) { return a.indexOf(k) < 0 && no.indexOf(k) < 0; })); };
  return { off: mix(p.off, g.off, p.on), on: mix(p.on, g.on, p.off) };
}

function pmRows_() {
  return read_('기능 권한 값', function () { return ofRows_(PM_SHEET).map(function (x, i) { return { n: i + 2, no: String(x[0]), off: pmList_(x[3]), on: pmList_(x[4]), cost: [pmNum_(x[6]), pmNum_(x[7])] }; }); });
}
// 개인별로 정한 것만
function pmRaw_(no) { return pmRows_().filter(function (y) { return y.no === no; })[0] || { n: 0, off: [], on: [], cost: ['', ''] }; }
// 지금 쓰이는 값. 직급·직책별 기본값에 개인별로 정한 것을 얹습니다
function pmOf_(no) { return pmMix_(pmRaw_(no), pmDef_(no)); }
// 탭을 막으면 그 안의 기능도 모두 막힙니다. 회원사 명단을 못 보면 고치지도 못합니다
function pmOk_(off, key) { return [key, key.split('.')[0]].concat(key === 'work.coedit' ? 'work.co' : []).every(function (k) { return off.indexOf(k) < 0; }); }
// 회원의 요청을 받기 전에 부릅니다(office_, chat_, opinion_). 막은 기능이면 여기서 멈춥니다
function pmNeed_(m, part, r) {
  var act = String(r.act || ''), t = PM_ACT[part], key = Object.prototype.hasOwnProperty.call(t, act) ? t[act] : part === 'office' ? '' : part === 'form' ? 'forms' : part;
  if (part === 'chat' && act === 'room' && r.group === true) key = 'chat.room';
  if (key && !pmOk_(pmOf_(m.no).off, key)) fail_('관리자가 허용하지 않은 기능입니다. 필요하면 관리자에게 요청해 주세요.', 'perm');
}
// 메신저를 막은 회원은 대화 상대 명단에서도 빠집니다
function pmChat_() { return function (x) { return pmOk_(pmOf_(x.no).off, 'chat'); }; }

/* ---------- 내 권한 ---------- */
// 「내 정보」의 권한 안내. 볼 때마다 지금 값을 읽으므로 시스템 관리자가 권한이나 소비 실적을 바꾸면 그대로 나옵니다. 다른 회원의 개인별 값은 보내지 않습니다
// groups: 직급·직책별 기본값. 숨긴 탭(괴롭힘 판례)이 있다는 것은 알리지 않습니다
function pmMine_(m) {
  var p = pmOf_(m.no), o = opPermOf_(m.no), w = wkOf_(wkPerms_(), m.no), S = typeof ptSet_ === 'function' ? ptSet_() : null, hide = function (a) { return a.filter(function (k) { return k !== 'bully'; }); };
  return { ok: true, lead: true, off: p.off, on: p.on, see: o.see, dl: !!(o.see && o.dl), own: nwOwn_(m), badge: nwBadge_(m.no, m.name), role: m.role, rank: m.rank, grade: w.grade, wteam: w.team, grp: (pmWho_()[m.no] || {}).g || '',
    pow: PM_MGR.filter(function (k) { return nwCan_(m, k); }), lines: ofLines_().filter(function (x) { return x.steps.some(function (s) { return s.no === m.no; }); }).map(function (x) { return x.team; }),
    cost: S && ptCost_(S, '*', m), groups: pmShow_(S).map(function (g) { g.off = hide(g.off); g.on = hide(g.on); delete g.set; return g; }) };
}
// 직급·직책별 값. cost 는 지금 쓰이는 소비 실적, set 은 이 화면에서 정한 것인지(아니면 전에 정한 기준이나 처음 값)
function pmShow_(S) {
  var G = pmGroups_();
  return PM_GROUPS.map(function (n) { var g = G[n]; return { name: n, off: g.off, on: g.on, see: g.see, dl: g.dl, grade: g.grade, set: g.cost.map(function (v) { return v !== ''; }), cost: S ? g.cost.map(function (v, i) { return v !== '' ? v : ptRate_(S, '*', (PM_LEAD.indexOf(n) >= 0 ? 3 : 1) + i); }) : null }; });
}

/* ---------- 시스템 관리자 ---------- */
// Office.gs 의 ofAdmin_ 이 회원 관리 비밀번호를 확인한 뒤에 부릅니다
// 회원마다 off, on, see, dl, grade, cost 는 개인별로 정한 것만 보냅니다(see, dl 의 null 과 빈칸은 기본값을 따름)
function pmAdmin_(r) {
  if (r.act === 'adminPermSave') pmSave_(r); else if (r.act === 'adminPermGroup') pmGroupSave_(r); else if (r.act !== 'adminPerm') fail_('알 수 없는 요청입니다.');
  var P = {}, O = {}, W = wkPerms_(), line = {}, who = pmWho_();
  pmRows_().forEach(function (x) { P[x.no] = x; }); opPerms_().forEach(function (x) { O[x.no] = x; });
  ofLines_().forEach(function (x) { x.steps.forEach(function (s) { line[s.no] = 1; }); });
  return { ok: true, split: true, lead: true, grades: WK_GRADES, groups: pmShow_(typeof ptSet_ === 'function' ? ptSet_() : null), members: rows_().map(view_).map(function (x) {
    var p = P[x.no] || {}, o = O[x.no] || { see: null, dl: null }, w = W[x.no];
    return { no: x.no, id: x.id, name: x.name, team: x.team, role: title_(x), st: x.st, grp: who[x.no].g, off: p.off || [], on: p.on || [], see: o.see, dl: o.dl, cost: p.cost || ['', ''], grade: w ? w.grade : '', wteam: w ? w.team : '', badge: x.st === '정상' && !!(typeof nwBadge_ === 'function' ? nwBadge_(x.no, x.name) : rankOf_(x.name).badge), line: !!line[x.no] };
  }) };
}
function pmPick_(r) {
  var pick = function (a) { return PM_KEYS.filter(function (k) { return Array.isArray(a) && a.indexOf(k) >= 0; }); }, off = pick(r.off), on = pick(r.on), grade = String(r.grade || '');
  if (!Array.isArray(r.off) || !Array.isArray(r.on) || off.length !== r.off.length || on.length !== r.on.length) fail_('알 수 없는 기능이 있습니다. 화면을 새로 고친 뒤 다시 해 주세요.');
  if (grade && WK_GRADES.indexOf(grade) < 0) fail_('업무 조회 범위를 선택해 주세요.');
  var cost = [0, 1].map(function (i) { var v = Array.isArray(r.cost) ? r.cost[i] : ''; if (v === '' || v === null || v === undefined) return ''; var n = Number(v); if (!(n >= 0 && n <= 1000 && n * 2 === Math.floor(n * 2))) fail_('실적은 0건부터 1000건까지 0.5건 단위로 적어 주세요.'); return n; });
  return { off: off, on: on, grade: grade, cost: cost };
}
function pmChatOn_() { var f = pmChat_(); return rows_().map(view_).filter(f); }
function pmGroupSave_(r) {
  var g = String(r.g || ''), v = pmPick_(r), first = function (k) { return k === 'bully' ? false : k.split('.')[0] === 'mgr' ? pmFirst_(g, k) : true; };
  if (PM_GROUPS.indexOf(g) < 0) fail_('직급·직책을 선택해 주세요.');
  var off = v.off.filter(first), on = v.on.filter(function (k) { return !first(k); }), see = r.see === true, was = pmChatOn_();      // 처음 상태와 다른 것만 적습니다
  locked_(function () {
    var n = pmGroups_()[g].n, sh = ofSheet_(PM_GRP), row = [txt_(g), txt_(off.join(' ')), txt_(on.join(' ')), see ? 'O' : '', see && r.dl === true ? 'O' : '', v.grade, v.cost[0], v.cost[1], new Date()];
    if (n) sh.getRange(n, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
  });
  var now = pmChat_(); was.forEach(function (x) { if (!now(x)) chatOut_(x, false); });          // 메신저가 막힌 회원은 열려 있는 메신저도 바로 끊습니다
}
function pmSave_(r) {
  var m = byNo_(String(r.no || '')); if (!m) fail_('회원을 찾을 수 없습니다. 새로 고쳐 확인해 주세요.');
  var v = pmPick_(r), was = pmOf_(m.no).off, team = clean_(r.wteam, 40), o = opPerms_().filter(function (x) { return x.no === m.no; })[0] || { see: null, dl: null }, w = wkPerms_()[m.no];      // 하나라도 잘못되었으면 아무것도 바꾸지 않게, 적기 전에 모두 확인합니다
  locked_(function () {
    var old = pmRows_().filter(function (x) { return x.no === m.no; })[0], sh = ofSheet_(PM_SHEET), c = Array.isArray(r.cost) ? v.cost : old ? old.cost : ['', ''], row = [txt_(m.no), txt_(m.id), txt_(m.name), txt_(v.off.join(' ')), txt_(v.on.join(' ')), new Date(), c[0], c[1]];
    if (c.join('')) sh.getRange(1, 1, 1, PM_SHEET.head.length).setValues([PM_SHEET.head]);         // 소비 실적 칸이 없던 옛 시트의 머리글
    if (old) sh.getRange(old.n, 1, 1, row.length).setValues([row]); else if (v.off.length || v.on.length || c.join('')) sh.appendRow(row);
  });
  // see, dl: true 허용, false 막음, null 기본값을 따름
  if (r.see !== undefined) { var see = typeof r.see === 'boolean' ? r.see : null, dl = see === false ? false : typeof r.dl === 'boolean' ? r.dl : null; if (see !== o.see || dl !== o.dl) opPermPut_(m, see, dl); }
  if (v.grade ? !w || w.grade !== v.grade || w.team !== team : r.follow === true && w) { if (v.grade) wkAdmin_({ act: 'adminWorkSave', items: [{ no: m.no, grade: v.grade, team: team }] }); else wkOut_(m); }
  if (pmOk_(was, 'chat') && !pmOk_(pmOf_(m.no).off, 'chat')) chatOut_(m, false);          // 열려 있는 메신저도 바로 끊습니다
}
// 탈퇴하거나 삭제된 회원의 줄을 지웁니다(Code.gs 가 부름)
function pmOut_(m) { locked_(function () { pmRows_().filter(function (x) { return x.no === m.no; }).reverse().forEach(function (x) { ofSheet_(PM_SHEET).deleteRow(x.n); }); }); }
