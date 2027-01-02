/**
 * 자문업무 도우미: 회원가입·로그인 저장소 (구글 시트 + Apps Script)
 *
 * 설정 순서는 같은 폴더의 README.md에 있습니다.
 *
 * 하는 일
 *  - 회원의 아이디, 이름, 비밀번호 확인값을 노무사님 구글 계정의 비공개 시트 「자문업무 도우미 회원」에 저장합니다.
 *  - 로그인이 맞으면 사이트가 자료를 여는 데 쓰는 비밀번호(APP_PASSWORD)를 그 브라우저에 내줍니다.
 *  - 비밀번호 원문은 받지 않습니다. 브라우저가 PBKDF2로 바꾼 값을 받아, 회원마다 다른 솔트로 한 번 더 바꿔 저장합니다.
 */

// ▼ 지금 첫 화면에 넣는 비밀번호(자료를 여는 비밀번호). 가입할 때 구성원인지 확인하는 데도 씁니다.
var APP_PASSWORD = '여기에_첫_화면_비밀번호';
// ▼ 회원 관리 비밀번호. 이 코드는 노무사님 구글 계정 안에만 있어 바깥에서 보이지 않습니다.
var ADMIN_PASSWORD = '여기에_회원_관리_비밀번호';
// ▼ true 면 관리자 승인이 필요합니다. false 로 바꾸면 승인 없이 계속 쓸 수 있습니다.
var APPROVE = true;
// ▼ 승인 전에도 쓸 수 있는 날수(가입한 때부터). 이 기간 안에 승인하지 않으면 막힙니다. 0 이면 승인해야만 쓸 수 있습니다.
var TRIAL_DAYS = 7;

var SHEET = '회원';
var HEAD = ['회원번호', '아이디', '이름', '상태', '가입 시각', '마지막 로그인', '동의 시각', '솔트', '비밀번호 확인값', '로그인 세대', '이메일', '직책', '소속팀', '생일', '생일 구분', '직급'];
var C = { no: 0, id: 1, name: 2, st: 3, at: 4, last: 5, agree: 6, salt: 7, hash: 8, gen: 9, mail: 10, role: 11, team: 12, bd: 13, bk: 14, rank: 15 };
// 직급과 직책은 본인이 고르지 않고 법인이 정한 표로 정합니다(노무사님 결정, 2027. 1. 1.). 표는 공개하지 않으므로 이 저장소에는 비워 두고, 구글에 붙여 넣는 코드에만 적습니다.
// badge 를 적은 사람은 승인된 뒤 이름 앞에 왕관과 그 글자가 나옵니다. 이 사람은 공지사항 등록(News.gs), 의견서 읽기·다운로드 요청의 승인(Point.gs), 결재권자 설정(Office.gs)만 할 수 있습니다. 그 밖의 권한은 이 값으로 정하지 않습니다
// 한 번 적어 붙이면 구글 프로젝트의 스크립트 속성에도 남아, 나중에 표가 빈 코드를 붙여도 그대로 쓰입니다
var RANK_TABLE = null;
var TEAMLESS = ['준파트너', '파트너보', '파트너'];              // 소속팀을 비워도 되는 직급
var FAIL_MAX = 10, FAIL_SEC = 600;                             // 10번 틀리면 10분 동안 로그인을 받지 않음
var TOKEN_DAYS = 30;                                           // 브라우저를 계속 열어 두어도 이 날수가 지나면 다시 로그인

/** 처음 한 번 편집기에서 실행합니다. 시트를 만들고 권한을 허용받습니다. 다시 실행해도 회원은 그대로 있습니다. */
function setup() {
  var p = props_();
  if (!p.getProperty('SHEET_ID')) p.setProperty('SHEET_ID', SpreadsheetApp.create('자문업무 도우미 회원').getId());
  if (!p.getProperty('SECRET')) p.setProperty('SECRET', rand_() + rand_());
  sheet_();
  MailApp.getRemainingDailyQuota();                            // 결재 알림 메일(Office.gs)의 권한을 이때 함께 허용받기 위함
  Logger.log(unset_() || '준비되었습니다. 회원 시트: ' + book_(p.getProperty('SHEET_ID')).getUrl());
}

function doGet() { return out_({ ok: true, msg: '회원 저장소가 동작 중입니다.' }); }

function doPost(e) {
  var r; MEMO_ = {};
  try { r = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out_({ ok: false, error: '요청을 읽지 못했습니다.' }); }
  try {
    var bad = unset_(); if (bad) fail_(bad);
    if (r.t !== 'info') ownerBack_();                          // 시스템 관리자 계정이 시트에서 지워졌거나 막혔으면 되살립니다
    switch (r.t) {
      case 'info': return out_({ ok: true, profile: true, birth: true, rank: 'auto' });   // 화면이 이메일·소속팀·생일 칸을 보일지 정하는 데 씁니다
      case 'join': return out_(join_(r));
      case 'login': return out_(login_(r));
      case 'me': return out_(start_(member_(r.token), r));
      case 'profile': return out_(profile_(r));
      case 'birth': return out_(birth_(r));
      case 'pw': return out_(password_(r));
      case 'leave': return out_(leave_(r));
      case 'admin': return out_(admin_(r));
      case 'office': return out_(office_(r));                  // 내부관리(Office.gs)
      case 'chat': return out_(chat_(r));                      // 채팅(Chat.gs)
      case 'opinion': return out_(opinion_(r));                // 의견서 찾기(Opinion.gs)
      case 'news': return out_(news_(r));                      // 뉴스 바와 관리자 창(News.gs)
      case 'point': return out_(point_(r));                    // 포인트와 다운로드 승인(Point.gs)
      case 'qna': return out_(qna_(r));                        // 질문 탭(Qna.gs)
      case 'form': return out_(form_(r));                      // 회원사 규정 및 서식(Form.gs)
      default: return out_({ ok: false, error: '알 수 없는 요청입니다.' });
    }
  } catch (err) {
    if (!err.user) console.error(err && err.stack || err);
    return out_({ ok: false, error: err.user ? err.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.', code: err.code || '' });
  }
}

/* ---------- 가입·로그인 ---------- */
function join_(r) {
  var id = id_(r.id), name = clean_(r.name, 40), p = derived_(r.p);
  if (!id || !name) fail_('아이디와 이름을 적어 주세요.');
  if (r.agree !== true) fail_('이용약관과 개인정보 수집·이용에 동의해 주세요.');
  if (String(r.app || '') !== APP_PASSWORD) fail_('구성원 확인용 비밀번호가 맞지 않습니다.');
  var f = r.mail === undefined ? null : profileOf_(r, name);          // 칸이 없던 옛 화면에서 가입하면 비워 둡니다
  var b = birthOf_(r);
  return locked_(function () {
    var a = rows_();
    if (a.some(function (x) { return String(x[C.id]) === id; })) fail_('이미 쓰고 있는 아이디입니다.');
    var now = new Date(), salt = rand_(), v = [];
    v[C.no] = rand_().slice(0, 16); v[C.id] = txt_(id); v[C.name] = txt_(name); v[C.st] = APPROVE ? '대기' : '정상';
    v[C.at] = now; v[C.last] = ''; v[C.agree] = now; v[C.salt] = txt_(salt); v[C.hash] = txt_(hash_(salt, p)); v[C.gen] = 1; v[C.mail] = f ? txt_(f.mail) : ''; v[C.role] = txt_(rankOf_(name).role); v[C.team] = f ? txt_(f.team) : ''; v[C.bd] = b ? txt_(b.d) : ''; v[C.bk] = b ? txt_(b.k) : ''; v[C.rank] = txt_(rankOf_(name).rank);
    var no = v[C.no]; v[C.no] = txt_(no);
    head_(); sheet_().appendRow(v);
    return APPROVE ? { ok: true, wait: true, until: TRIAL_DAYS > 0 ? iso_(until_({ at: now })) : '' } : { ok: true };
  });
}

function login_(r) {
  var id = id_(r.id), m = check_(id, derived_(r.p));
  if (m.st === '대기' && !usable_(m)) fail_(WAIT, 'wait');
  if (!usable_(m)) fail_('이용이 정지된 아이디입니다. 관리자에게 문의해 주세요.', 'stop');
  if (m.cells === m.rank + '|' + m.role) last_(m);
  else locked_(function () {
    var x = byNo_(m.no); if (!x) return;
    cell_(x, C.last, new Date()); head_(); cell_(x, C.role, txt_(x.role)); cell_(x, C.rank, txt_(x.rank));   // 시트에 적힌 직급·직책도 표에 맞춥니다
  });
  var o = start_(m, r); o.token = token_(m); return o;
}
// 마지막 로그인 시각만 적습니다. locked_ 를 쓰면 읽어 둔 표를 버리고 모두 다시 읽느라 로그인이 느려지므로, 줄이 그대로인지만 보고 한 칸을 적습니다. 적지 못해도 로그인은 됩니다
function last_(m) {
  var l = LockService.getScriptLock(); try { l.waitLock(3000); } catch (e) { return; }
  try { if (String(sheet_().getRange(m.n, C.no + 1, 1, 1).getValues()[0][0]) === m.no) { cell_(m, C.last, new Date()); SpreadsheetApp.flush(); } } catch (e) { console.error(e); } finally { l.releaseLock(); }
}
// 로그인 답에 메인화면의 내용(Office.gs 의 ofStart_)을 함께 보냅니다. 화면이 따로 두 번 더 묻고 기다리지 않게 합니다
function start_(m, r) { var o = enter_(m); if (r.start && typeof ofStart_ === 'function') o.start = ofStart_(m, r.start); return o; }

// 아이디와 비밀번호를 맞춰 봅니다. 아이디가 없는 경우와 비밀번호가 틀린 경우를 같은 말로 답합니다.
function check_(id, p) {
  var c = CacheService.getScriptCache(), k = 'f:' + sha_(id), n = Number(c.get(k)) || 0;
  if (n >= FAIL_MAX) fail_('비밀번호를 여러 번 틀려 잠시 로그인을 받지 않습니다. 10분 뒤 다시 해 주세요.', 'many');
  var m = rows_().map(view_).filter(function (x) { return x.id === id; })[0];
  if (!m || hash_(m.salt, p) !== m.hash) { c.put(k, String(n + 1), FAIL_SEC); fail_('아이디나 비밀번호가 맞지 않습니다.', 'bad'); }
  c.remove(k);
  return m;
}

var WAIT = TRIAL_DAYS > 0 ? '승인 없이 쓸 수 있는 ' + TRIAL_DAYS + '일이 지났습니다. 관리자가 승인하면 다시 쓸 수 있습니다.' : '관리자 승인을 기다리고 있습니다.';
function until_(m) { return new Date(m.at.getTime() + TRIAL_DAYS * 86400000); }
// 승인된 회원이거나, 승인을 기다리는 회원이면 가입한 때부터 TRIAL_DAYS 가 지나지 않은 경우
function usable_(m) { return m.st === '정상' || (m.st === '대기' && m.at instanceof Date && Date.now() < until_(m).getTime()); }

function enter_(m) { ownerKeep_(m.no); return { ok: true, id: m.id, name: m.name, key: APP_PASSWORD, until: m.st === '대기' ? iso_(until_(m)) : '', sys: sys_(m), badge: m.st === '정상' ? (typeof nwBadge_ === 'function' ? nwBadge_(m.no, m.name) : rankOf_(m.name).badge) : '', news: typeof news_ === 'function', point: typeof point_ === 'function', qna: typeof qna_ === 'function', lv: typeof ptLv_ === 'function' ? ptLv_(m) : undefined, earn: typeof ptEarn_ === 'function' ? ptEarn_(m.no) : undefined, give: typeof ptGives_ === 'function' ? ptGives_() : undefined, profile: { mail: m.mail, rank: m.rank, role: m.role, team: m.team, tlock: teamLock_(m), free: free_(m.name), birth: m.bd ? { d: m.bd, k: m.bk } : null }, bday: bday_(m), perm: typeof pmOf_ === 'function' ? pmOf_(m.no) : undefined }; }   // perm: 관리자가 정한 기능 권한(Perm.gs)

// 이메일·소속팀. 가입할 때 적고 「내 정보」에서 바꿉니다. 직급과 직책은 화면이 보내도 쓰지 않습니다
function profileOf_(r, name) {
  var f = { mail: clean_(r.mail, 100), team: clean_(r.team, 40) };
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(f.mail)) fail_('이메일 주소를 확인해 주세요.');
  if (!f.team && !free_(name)) fail_('소속팀을 적어 주세요.');
  return f;
}
// 팀장과 선임팀장의 팀은 의견서 열람 승인과 구성원 휴가 현황의 범위가 되므로 본인이 바꾸지 못하고 시스템 관리자가 회원 관리에서 바꿉니다. 비어 있으면 한 번은 적을 수 있습니다
function teamLock_(m) { return !!m.team && typeof PM_LEAD !== 'undefined' && PM_LEAD.indexOf(m.role) >= 0 && !sys_(m); }
function profile_(r) {
  var m = member_(r.token), f = profileOf_(r, m.name);
  if (r.agree !== true) fail_('이메일과 소속팀의 수집·이용에 동의해 주세요.');
  return locked_(function () {
    var y = byNo_(m.no), n = y.n; if (teamLock_(y)) f.team = y.team; head_(); cell_({ n: n }, C.mail, txt_(f.mail)); cell_({ n: n }, C.team, txt_(f.team));
    ownerKeep_(m.no); return { ok: true, profile: f };
  });
}
// 이름에 맞는 직급(rank)과 직책(role). 표에 없는 이름은 '*' 줄을 따릅니다. labels 는 권한 이름을 화면에 적는 말
var TABLE_ = null;
function table_() {
  if (TABLE_) return TABLE_;
  var p = props_(), old = p.getProperty('RANK_TABLE');
  if (!RANK_TABLE) return TABLE_ = old ? JSON.parse(old) : {};
  var s = JSON.stringify(RANK_TABLE); if (s !== old) p.setProperty('RANK_TABLE', s);
  return TABLE_ = RANK_TABLE;
}
function rankOf_(name) { var t = table_(), k = String(name || '').replace(/\s/g, ''), x = (k !== '*' && Object.prototype.hasOwnProperty.call(t, k) ? t[k] : t['*']) || {}; return { rank: x.rank || '', role: x.role || '', labels: x.labels || {}, badge: x.badge || '', owner: x.owner === true }; }
function free_(name) { return TEAMLESS.indexOf(rankOf_(name).rank) >= 0; }

/* ---------- 생일(선택 항목) ---------- */
// 월·일과 양력·음력·음력 윤달만 받습니다. 태어난 해는 받지 않습니다. 비워 두면 null
var BKIND = ['양력', '음력', '음력 윤달'];
function birthOf_(r) {
  var b = r.birth; if (!b) return null;
  var d = String(b.d || ''), k = String(b.k || ''), p = d.split('-'), mo = Number(p[0]), da = Number(p[1]);
  if (!/^\d\d-\d\d$/.test(d) || BKIND.indexOf(k) < 0 || mo < 1 || mo > 12 || da < 1 || da > (k === '양력' ? [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1] : 30)) fail_('생일의 월과 일을 확인해 주세요.');
  if (r.birthAgree !== true) fail_('생일을 적으려면 생일의 수집·이용에 동의해 주세요.');
  return { d: d, k: k };
}
function birth_(r) {
  var m = member_(r.token), b = birthOf_(r);
  return locked_(function () { head_(); sheet_().getRange(byNo_(m.no).n, C.bd + 1, 1, 2).setValues([[b ? txt_(b.d) : '', b ? txt_(b.k) : '']]); ownerKeep_(m.no); return { ok: true, birth: b }; });
}
// 오늘(한국시간) 생일인 회원의 이름. 여기서 잘못되어도 로그인은 됩니다
function bday_(m) {
  try {
    var day = iso_(new Date()).slice(0, 10), hit = rows_().map(view_).filter(function (x) { return x.bd && usable_(x) && isBday_(x.bd, x.bk, day); });
    return { day: day, me: hit.some(function (x) { return x.no === m.no; }), names: hit.filter(function (x) { return x.no !== m.no; }).map(function (x) { return x.name; }) };
  } catch (e) { console.error(e); return null; }
}
// 양력 2월 29일은 윤년이 아니면 2월 28일에, 음력 30일은 그달이 29일까지면 29일에, 윤달은 그해에 그 윤달이 없으면 평달에 알립니다
function isBday_(d, k, day) {
  if (k === '양력') { var y = Number(day.slice(0, 4)); return d === day.slice(5) || (d === '02-29' && day.slice(5) === '02-28' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))); }
  var l = lunar_(day), p = d.split('-').map(Number); if (!l) return false;
  return l.m === p[0] && l.leap === (k === '음력 윤달' && l.yleap === p[0]) && (l.d === p[1] || (p[1] === 30 && l.len === 29 && l.d === 29));
}
// 음력 표: 해마다 「정월 초하루의 양력 월일, 윤달(0 은 없음), 달마다 큰달 1·작은달 0(윤달 포함 차례대로)」. 2050년 음력 섣달까지 있습니다
var LUNAR = { 2026: '0217 0 101001010111', 2027: '0207 0 010100100111', 2028: '0127 5 0110100100110', 2029: '0213 0 110110010011', 2030: '0203 0 010110101010', 2031: '0123 3 1010101101010', 2032: '0211 0 100101101101', 2033: '0131 11 0100101011101', 2034: '0219 0 010010101110', 2035: '0208 0 101001001101', 2036: '0128 6 1101001001101', 2037: '0215 0 110100100101', 2038: '0204 0 110101010010', 2039: '0124 5 1101101010100', 2040: '0212 0 101101101010', 2041: '0201 0 100101101101', 2042: '0122 2 0100101011011', 2043: '0210 0 010010011011', 2044: '0130 7 1010010010111', 2045: '0217 0 101001001011', 2046: '0206 0 101100100101', 2047: '0126 5 1011010100101', 2048: '0214 0 011011010100', 2049: '0202 0 101011011010', 2050: '0123 3 1001010110110' };
function lunar_(day) {
  var t = Date.parse(day + 'T00:00:00Z'), y = Number(day.slice(0, 4)), at = function (k) { return Date.parse(k + '-' + LUNAR[k].slice(0, 2) + '-' + LUNAR[k].slice(2, 4) + 'T00:00:00Z'); };
  if (!LUNAR[y] || t < at(y)) y--;
  if (!LUNAR[y] || t < at(y)) return null;
  var a = LUNAR[y].split(' '), lp = Number(a[1]), n = Math.round((t - at(y)) / 86400000);
  for (var i = 0; i < a[2].length; i++) {
    var len = a[2][i] === '1' ? 30 : 29;
    if (n < len) return { m: lp && i >= lp ? i : i + 1, leap: lp > 0 && i === lp, d: n + 1, len: len, yleap: lp };
    n -= len;
  }
  return null;
}

// 이메일·직급·직책·소속팀이 없던 때 만든 시트의 머리글을 채웁니다
function head_() { sheet_().getRange(1, 1, 1, HEAD.length).setValues([HEAD]); }

function password_(r) {
  var m = member_(r.token); check_(m.id, derived_(r.p));
  var o = locked_(function () {
    var x = byNo_(m.no); setPw_(x, derived_(r.np));
    m.gen = x.gen + 1; ownerKeep_(m.no); return { ok: true, token: token_(m) };  // 다른 기기의 로그인은 풀리고 이 브라우저만 이어집니다
  });
  chatEnd_(m, false); return o;
}

function leave_(r) {
  var m = member_(r.token); check_(m.id, derived_(r.p));
  if (ownerSet_() && sys_(m)) fail_('이 계정은 탈퇴할 수 없습니다.');      // 시스템 관리자 본인에게만 나오는 말입니다
  var o = locked_(function () { sheet_().deleteRow(byNo_(m.no).n); return { ok: true }; });
  chatEnd_(m, true); return o;
}
// 채팅 코드(Chat.gs)가 있으면 그 회원의 열려 있는 채팅을 끊습니다. 탈퇴·삭제면 의견서 권한과 올린 사람 이름(Opinion.gs), 업무현황 권한(Work.gs), 기능 권한(Perm.gs), 직책 지정과 이용 순위(News.gs)도 지우고, 포인트 기록(Point.gs)에서는 이름을 지웁니다
function chatEnd_(m, gone) { if (gone && typeof qnOut_ === 'function') qnOut_(m); if (gone && typeof ptOut_ === 'function') ptOut_(m); if (gone && typeof nwOut_ === 'function') nwOut_(m); if (gone && typeof pmOut_ === 'function') pmOut_(m); if (gone && typeof wkOut_ === 'function') wkOut_(m); if (gone && typeof opOut_ === 'function') opOut_(m); if (typeof chatOut_ === 'function') chatOut_(m, gone); }

/* ---------- 시스템 관리자 계정 ---------- */
// 시스템 관리는 한 사람의 계정에서만 열립니다(노무사님 결정, 2027. 1. 1.). 비공개 표(RANK_TABLE)에서 owner 로 적은 사람이 비밀번호를 맞게 넣고 처음 열 때
// 그 계정의 회원번호가 스크립트 속성 SYS_OWNER 에 적히고, 그 뒤로는 이름이 같아도 다른 계정은 열 수 없습니다. 표에 owner 가 없으면 비밀번호만 확인합니다
function ownerNo_() { return props_().getProperty('SYS_OWNER') || ''; }
function ownerSet_() { var t = table_(); return !!ownerNo_() || Object.keys(t).some(function (k) { return t[k].owner === true; }); }
function sys_(m) {
  if (!ownerSet_()) return true;
  var no = ownerNo_(); if (no === m.no) return true;
  if (no) return false;                                             // 한 번 정해지면 그 계정이 없어져도 같은 이름이 이어받지 못합니다(노무사님 요청, 2027. 1. 2.)
  if (!rankOf_(m.name).owner) return false;
  var k = function (s) { return String(s).replace(/\s/g, ''); };
  return m.st === '정상' || rows_().map(view_).filter(function (x) { return k(x.name) === k(m.name); }).length === 1;
}
// 시스템 관리자의 줄을 스크립트 속성 SYS_COPY 에 적어 두었다가, 시트에서 지워지거나 정상이 아니게 되면 그대로 되살립니다(노무사님 요청, 2027. 1. 2.)
// 비밀번호는 시트와 같이 암호화된 값뿐입니다. 여기서 잘못되어도 다른 회원의 이용은 막지 않습니다
function ownerKeep_(no) {
  try {
    if (!no || no !== ownerNo_()) return;
    var v = rows_().filter(function (x) { return String(x[C.no]) === no; })[0]; if (!v || String(v[C.st]).trim() !== '정상') return;
    var s = JSON.stringify(v.map(function (x) { return x instanceof Date ? { d: x.getTime() } : x; })); if (props_().getProperty('SYS_COPY') !== s) props_().setProperty('SYS_COPY', s);
  } catch (e) { console.error(e); }
}
function ownerBack_() {
  try {
    var no = ownerNo_(), s = no && props_().getProperty('SYS_COPY'); if (!s) return;
    var fine = function () { var x = byNo_(no); return !!x && x.st === '정상'; }; if (fine()) return;
    var v = JSON.parse(s).map(function (x) { return x && x.d ? new Date(x.d) : typeof x === 'string' && x ? txt_(x) : x; }); if (String(v[C.no]) !== txt_(no)) return;
    locked_(function () { if (fine()) return; var x = byNo_(no); if (x) cell_(x, C.st, '정상'); else { head_(); sheet_().appendRow(v); } });
  } catch (e) { console.error(e); }
}
// 비밀번호를 잊었을 때 Apps Script 편집기에서 직접 실행합니다. 실행 기록에 임시 비밀번호가 나오고, 전의 로그인은 모두 풀립니다. 사이트에서는 부를 수 없습니다
function ownerRescue() {
  var no = ownerNo_(); if (!no) { Logger.log('아직 고정된 시스템 관리자 계정이 없습니다.'); return; }
  ownerBack_(); var m = byNo_(no); if (!m) { Logger.log('되살릴 사본이 없습니다. resetOwner 를 실행한 뒤 새 계정으로 다시 여세요.'); return; }
  var pw = rand_().slice(0, 12); locked_(function () { setPw_(byNo_(no), pwKey_(m.id, pw)); ownerKeep_(no); });
  CacheService.getScriptCache().remove('f:' + sha_(m.id)); Logger.log('아이디: ' + m.id + ' / 임시 비밀번호: ' + pw + ' (로그인한 뒤 「내 정보」에서 바로 바꾸세요)');
}
// 화면(member.js)이 비밀번호를 바꾸는 계산과 같은 PBKDF2(SHA-256, 250,000번)입니다. Utilities 를 25만 번 부르면 너무 느려 직접 셉니다
function pwKey_(id, pw) {
  var K = [], P = []; for (var n = 2; K.length < 64; n++) { for (var q = 2, ok = true; q * q <= n; q++) if (n % q === 0) { ok = false; break; } if (ok) { if (P.length < 8) P.push((Math.sqrt(n) % 1) * 4294967296 | 0); K.push((Math.cbrt(n) % 1) * 4294967296 | 0); } }
  var w = new Int32Array(64), mix = function (h, b) {
    for (var i = 0; i < 64; i++) {
      if (i < 16) w[i] = b[i]; else { var x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + w[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0; }
    }
    var a = h[0], c = h[1], d = h[2], e = h[3], f = h[4], g = h[5], j = h[6], k = h[7];
    for (i = 0; i < 64; i++) {
      var t = k + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + (f & g ^ ~f & j) + K[i] + w[i] | 0, u = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & c ^ a & d ^ c & d) | 0;
      k = j; j = g; g = f; f = e + t | 0; e = d; d = c; c = a; a = t + u | 0;
    }
    return [h[0] + a | 0, h[1] + c | 0, h[2] + d | 0, h[3] + e | 0, h[4] + f | 0, h[5] + g | 0, h[6] + j | 0, h[7] + k | 0];
  };
  var utf = function (s) { return unescape(encodeURIComponent(s)).split('').map(function (x) { return x.charCodeAt(0); }); };
  var words = function (b) { var o = []; for (var i = 0; i < 16; i++) o.push((b[i * 4] || 0) << 24 | (b[i * 4 + 1] || 0) << 16 | (b[i * 4 + 2] || 0) << 8 | (b[i * 4 + 3] || 0)); return o; };
  var end = function (b, len) { b.push(128); while (b.length % 64 !== 56) b.push(0); var z = len * 8; return b.concat(0, 0, 0, 0, z >>> 24 & 255, z >>> 16 & 255, z >>> 8 & 255, z & 255); };
  var key = utf(pw), pad = function (v) { var b = []; for (var i = 0; i < 64; i++) b.push((key[i] || 0) ^ v); return mix(P, words(b)); }, A = pad(0x36), B = pad(0x5c);      // 임시 비밀번호는 64바이트보다 짧습니다
  var tail = [-2147483648, 0, 0, 0, 0, 0, 0, 768], msg = utf('nlrc-member-v1:' + id).concat(0, 0, 0, 1), m = end(msg, 64 + msg.length), h = A;
  for (var i = 0; i < m.length; i += 64) h = mix(h, words(m.slice(i, i + 64)));
  var u = mix(B, h.concat(tail)), r = u.slice(); for (i = 1; i < 250000; i++) { u = mix(B, mix(A, u.concat(tail)).concat(tail)); for (var s = 0; s < 8; s++) r[s] ^= u[s]; }
  return r.map(function (x) { return ('0000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
}
// 시스템 관리자를 다른 계정으로 바꿀 때 Apps Script 편집기에서 직접 실행합니다. 고정된 계정이 풀리고, 표에 owner 로 적은 이름의 계정으로 다시 열면 그 계정으로 고정됩니다
function resetOwner() { props_().deleteProperty('SYS_OWNER'); props_().deleteProperty('SYS_COPY'); Logger.log('시스템 관리자 계정 고정을 풀었습니다. 새 계정으로 로그인해 「시스템 관리」를 여세요.'); }

/* ---------- 회원 관리 ---------- */
function admin_(r) {
  var own = ownerSet_(), m = own ? member_(r.token) : null;          // 비밀번호를 보기 전에 계정부터 확인합니다
  if (own && !sys_(m)) fail_('시스템 관리는 정해진 시스템 관리자 계정으로 로그인해야 열 수 있습니다.', 'auth');
  var c = CacheService.getScriptCache(), n = Number(c.get('admin')) || 0;
  if (n >= FAIL_MAX) fail_('비밀번호를 여러 번 틀려 잠겼습니다. 10분 뒤 다시 해 주세요.', 'auth');
  if (String(r.pw || '') !== ADMIN_PASSWORD) { c.put('admin', String(n + 1), FAIL_SEC); fail_('회원 관리 비밀번호가 맞지 않습니다.', 'auth'); }
  c.remove('admin');
  if (own && ownerNo_() !== m.no) { props_().setProperty('SYS_OWNER', m.no); }   // 처음 연 계정으로 고정
  if (own) ownerKeep_(m.no);
  var hit = null;
  if (r.act && r.act !== 'list') locked_(function () {
    var x = hit = byNo_(String(r.no || '')); if (!x) fail_('회원을 찾을 수 없습니다.');
    if (own && x.no === m.no && (r.act === 'stop' || r.act === 'del')) fail_('시스템 관리자 본인의 계정은 정지하거나 삭제할 수 없습니다.');
    if (r.act === 'ok') cell_(x, C.st, '정상');
    else if (r.act === 'stop') cell_(x, C.st, '정지');
    else if (r.act === 'team') { var tm = clean_(r.team, 40); if (!tm && !free_(x.name)) fail_('소속팀을 적어 주세요.'); head_(); cell_(x, C.team, txt_(tm)); }   // 팀장·선임팀장의 승인 범위도 이 팀을 따릅니다
    else if (r.act === 'del') sheet_().deleteRow(x.n);
    else if (r.act === 'reset') setPw_(x, derived_(r.np));
    else fail_('알 수 없는 요청입니다.');
  });
  if (hit && r.act !== 'ok' && r.act !== 'team') chatEnd_(hit, r.act === 'del');
  return { ok: true, approve: APPROVE, teams: true, items: rows_().map(view_).map(function (x) { return { no: x.no, id: x.id, name: x.name, mail: x.mail, role: title_(x), team: x.team, st: x.st, at: iso_(x.at), last: iso_(x.last), until: x.st === '대기' && x.at instanceof Date ? iso_(until_(x)) : '', over: x.st === '대기' && !usable_(x) }; }).reverse() };
}

/* ---------- 로그인 표 ---------- */
// 표에는 회원번호·세대·만든 시각과 서명만 들어 있습니다. 비밀번호를 바꾸면 세대가 올라가 앞의 표는 쓸 수 없습니다.
function token_(m) { var b = m.no + '.' + m.gen + '.' + Date.now(); return b + '.' + sign_(b); }
function member_(t) {
  var p = String(t || '').split('.'), out = function () { fail_('다시 로그인해 주세요.', 'login'); };
  if (p.length !== 4 || sign_(p.slice(0, 3).join('.')) !== p[3]) out();
  if (Date.now() - Number(p[2]) > TOKEN_DAYS * 86400000) out();
  var m = byNo_(p[0]);
  if (!m || String(m.gen) !== p[1]) out();
  if (m.st === '대기' && !usable_(m)) fail_(WAIT, 'login');
  if (!usable_(m)) out();
  return m;
}
function sign_(s) { return hex_(Utilities.computeHmacSha256Signature(s, prop_('SECRET'))); }

/* ---------- 도우미 ---------- */
function unset_() {
  if (APP_PASSWORD.indexOf('여기에_') === 0 || ADMIN_PASSWORD.indexOf('여기에_') === 0) return 'Code.gs의 APP_PASSWORD와 ADMIN_PASSWORD를 먼저 적어 주세요.';
  return '';
}
// 시트 파일 열기, 표 읽기, 스크립트 속성 읽기가 요청마다 가장 오래 걸립니다. 한 번 읽은 것은 그 요청이 끝날 때까지 다시 씁니다.
// 잠근 동안(locked_)에는 다른 사람이 방금 적은 것을 보아야 하므로 표를 늘 새로 읽고, 잠글 때와 풀 때 읽어 둔 것을 모두 버립니다. 그래서 시트에 적는 일은 꼭 locked_ 안에서 합니다
var MEMO_ = {}, HELD_ = false;
function memo_(k, fn) { return Object.prototype.hasOwnProperty.call(MEMO_, k) ? MEMO_[k] : (MEMO_[k] = fn()); }
function read_(k, fn) { return HELD_ ? fn() : memo_('표 ' + k, fn); }
function book_(id) { return memo_('파일 ' + id, function () { return SpreadsheetApp.openById(id); }); }
function props_() {
  var s = PropertiesService.getScriptProperties(), all = memo_('속성', function () { return s.getProperties(); });
  return { getProperty: function (k) { return Object.prototype.hasOwnProperty.call(all, k) ? all[k] : null; }, setProperty: function (k, v) { s.setProperty(k, v); all[k] = String(v); }, deleteProperty: function (k) { s.deleteProperty(k); delete all[k]; } };
}
function prop_(k) { var v = props_().getProperty(k); if (!v) fail_('저장소 설정이 끝나지 않았습니다. setup을 먼저 실행해 주세요.'); return v; }
function sheet_() {
  var ss = book_(prop_('SHEET_ID')), sh = ss.getSheetByName(SHEET);
  if (!sh) { sh = ss.insertSheet(SHEET); sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function rows_() { return read_(SHEET, function () { var sh = sheet_(), last = sh.getLastRow(); return last < 2 ? [] : sh.getRange(2, 1, last - 1, HEAD.length).getValues(); }); }
function view_(x, i) { var t = typeof nwRank_ === 'function' ? nwRank_(String(x[C.no]), x[C.name]) : rankOf_(x[C.name]); return { n: i + 2, no: String(x[C.no]), id: String(x[C.id]), name: String(x[C.name]), st: String(x[C.st]).trim(), at: x[C.at], last: x[C.last], salt: String(x[C.salt]), hash: String(x[C.hash]), gen: Number(x[C.gen]) || 0, mail: String(x[C.mail] || ''), role: t.role, team: String(x[C.team] || ''), bd: String(x[C.bd] || ''), bk: String(x[C.bk] || ''), rank: t.rank, cells: x[C.rank] + '|' + x[C.role] }; }
function title_(x) { return [x.rank, x.role].filter(function (s, i, a) { return s && a.indexOf(s) === i; }).join('/'); }  // 직급/직책
function byNo_(no) { return rows_().map(view_).filter(function (x) { return no && x.no === no; })[0] || null; }
function cell_(x, col, v) { sheet_().getRange(x.n, col + 1).setValue(v); }
function setPw_(x, p) { var s = rand_(); sheet_().getRange(x.n, C.salt + 1, 1, 3).setValues([[txt_(s), txt_(hash_(s, p)), x.gen + 1]]); }
function hash_(salt, p) { return hex_(Utilities.computeHmacSha256Signature(p, salt)); }
function sha_(s) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
function hex_(b) { return b.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join(''); }
function rand_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }
function derived_(p) { p = String(p || ''); if (!/^[0-9a-f]{64}$/.test(p)) fail_('비밀번호를 적어 주세요.'); return p; }
function id_(v) { return clean_(v, 40).toLowerCase(); }
function clean_(v, max) { return String(v == null ? '' : v).normalize('NFC').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
function txt_(s) { return "'" + s; }                           // 시트에서 수식·숫자로 바뀌지 않고 글자 그대로 저장
function iso_(d) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ss") : ''; }
function locked_(fn) { var l = LockService.getScriptLock(); l.waitLock(20000); MEMO_ = {}; HELD_ = true; try { var v = fn(); SpreadsheetApp.flush(); return v; } finally { HELD_ = false; MEMO_ = {}; l.releaseLock(); } }
function fail_(msg, code) { var e = new Error(msg); e.user = true; e.code = code; throw e; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
