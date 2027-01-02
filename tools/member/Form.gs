/**
 * 자문업무 도우미: 회원사 규정 및 서식(회원이 읽고 비교하는 회원사 자료)
 *
 * Code.gs, Perm.gs 와 같은 Apps Script 프로젝트에 넣습니다. 적을 비밀번호가 없습니다.
 *
 *  - 회원사 서류는 관리자 전용 저장소(tools/vault)가 만든 비공개 폴더에 있습니다. 같은 구글 계정이라 그 폴더를 직접 읽기만 합니다. 이 파일에는 고치거나 지우는 기능이 없습니다.
 *  - 로그인한 회원 가운데 「회원사 규정 및 서식」을 막지 않은 사람에게만 보냅니다(Perm.gs).
 *  - 원본 파일, 원래 파일명, 회사명, 비고는 보내지 않습니다. 제목과 본문의 회사명은 여기서 영어 이니셜로 바꾼 뒤에 보냅니다(노무사님 결정, 2027. 1. 2.).
 *  - 회사명을 바꾸는 규칙은 docs/forms.js 의 nick, masker 와 같아야 합니다.
 */
var FM_ROOT = '자문업무 도우미 관리자 전용(공유 금지)', FM_BOOK = '회원사 서류 대장', FM_TEXT = '검색용 본문(지우지 마세요).json', FM_ADDED = ['단체협약', '유연근무제 합의서'];

function form_(r) {
  var m = member_(r.token); pmNeed_(m, 'form', r);
  if (r.act !== 'list') fail_('알 수 없는 요청입니다.');
  return fmList_();
}
function fmList_() {
  var R = fmFiles_(), sh = SpreadsheetApp.openById(R.book).getSheets()[0], last = sh.getLastRow(), T = R.text ? JSON.parse(R.text.getBlob().getDataAsString('UTF-8') || '{}') : {}, K = {}, n = 0, out = {};
  var items = (last < 2 ? [] : sh.getRange(2, 1, last - 1, 14).getValues()).filter(function (x) { return x[1] === '보관'; }).map(function (x) {
    var co = String(x[4]), same = fmCore_(co).replace(/\s+/g, '').toLowerCase(), id = String(x[0]), kind = String(x[5]), memo = String(x[8]), a = /^종류: (.+)(?:\n|$)/.exec(memo);
    if (!Object.prototype.hasOwnProperty.call(K, same)) K[same] = 'c' + (++n);
    if (a && FM_ADDED.indexOf(a[1]) >= 0) { kind = a[1]; memo = memo.slice(a[0].length); }
    var u = /^업종: ?(.*)\n상시근로자수: ?(.*)\n비고: ?/.exec(memo) || ['', '', ''], hide = fmMask_(co, false), tidy = fmMask_(co, true);
    if (Object.prototype.hasOwnProperty.call(T, id)) out[id] = T[id].map(function (s) { return fmPriv_(hide(s)); });
    return { id: id, ck: K[same], nm: fmNick_(co), kind: kind, tt: fmPriv_(tidy(String(x[6]))), day: String(x[7]), biz: tidy(u[1]), num: tidy(u[2]), ext: String(x[10]), size: Number(x[11]) || 0, len: Number(x[13]) || 0, at: iso_(x[2]) };
  }).reverse();
  return { ok: true, items: items, z: Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(out), 'application/json', 't.json')).getBytes()) };
}
// 관리자 전용 저장소의 대장과 본문 파일. 이름이 같은 남의 폴더를 집지 않도록 내 것만 찾고, 찾은 번호는 적어 두고 다시 씁니다
function fmFiles_() {
  var p = props_(), dir = null, id = p.getProperty('FM_DIR');
  if (id) try { dir = DriveApp.getFolderById(id); if (dir.isTrashed()) dir = null; } catch (e) { dir = null; }
  if (!dir) {
    var it = DriveApp.searchFolders('title = "' + FM_ROOT + '" and "me" in owners and trashed = false');
    if (!it.hasNext()) fail_('회원사 자료가 있는 폴더를 찾지 못했습니다. 관리자에게 알려 주세요.');
    dir = it.next(); p.setProperty('FM_DIR', dir.getId());
  }
  var one = function (name) { var a = dir.getFilesByName(name); while (a.hasNext()) { var f = a.next(); if (!f.isTrashed()) return f; } return null; }, book = one(FM_BOOK);
  if (!book) fail_('회원사 서류 대장을 찾지 못했습니다. 관리자에게 알려 주세요.');
  return { book: book.getId(), text: one(FM_TEXT) };
}

/* ---------- 회사명 이니셜(docs/forms.js 와 같은 규칙) ---------- */
var FM_CORP = '(?:주식\\s*회사|유한\\s*(?:책임\\s*)?회사|합자\\s*회사|합명\\s*회사|재단\\s*법인|사단\\s*법인|[(（]\\s*(?:주|유|합|재|사)\\s*[)）]|㈜)';
var FM_ABC = [['에이치', 'H'], ['더블유', 'W'], ['에이', 'A'], ['에프', 'F'], ['제이', 'J'], ['케이', 'K'], ['아이', 'I'], ['에스', 'S'], ['엑스', 'X'], ['와이', 'Y'], ['비', 'B'], ['씨', 'C'], ['시', 'C'], ['디', 'D'], ['이', 'E'], ['지', 'G'], ['엘', 'L'], ['엠', 'M'], ['엔', 'N'], ['오', 'O'], ['피', 'P'], ['큐', 'Q'], ['알', 'R'], ['티', 'T'], ['유', 'U'], ['브이', 'V']];
function fmCore_(co) { return String(co).normalize('NFC').replace(new RegExp(FM_CORP, 'g'), ' ').replace(/\s+/g, ' ').trim() || String(co).trim(); }
function fmNick_(co) {
  var let_ = function (t) { return FM_ABC.filter(function (a) { return t.indexOf(a[0]) === 0; })[0]; };
  var n = fmCore_(co).replace(/^[^0-9A-Za-z가-힣]+/, ''), c = n.charCodeAt(0) - 0xac00, a = let_(n), b = a && let_(n.slice(a[0].length));
  if (b && (a[0].length > 1 || b[0].length > 1 || /^[엘씨]/.test(n) || n.length === 2)) return a[1] + '사';
  if (!(c >= 0 && c < 11172)) return (n.charAt(0).toUpperCase() || '○') + '사';
  var k = 'GKNDTRMBPSS?JJCKTPH'.charAt(Math.floor(c / 588));
  return (k === '?' ? 'AAYYEEYYOWWOYUWWWYEUI'.charAt(Math.floor(c % 588 / 28)) : k) + '사';
}
function fmMask_(co, loose) {
  var n = fmCore_(co), name = n.replace(/\s+/g, '').split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s*'), to = fmNick_(co);
  if (!name) return String;
  var short = !loose && n.replace(/\s+/g, '').length < 3, tail = { '은': '는', '이': '가', '을': '를', '과': '와' };
  var re = new RegExp((short ? '(?:' + FM_CORP + '\\s*' + name + '|' + name + '\\s*' + FM_CORP + ')' : '(?:' + FM_CORP + '[ \\t]*)?' + name + '(?:[ \\t]*' + FM_CORP + ')?') + '(?:(은|이|을|과)(?=[\\s,]))?', 'gi');
  return function (t) { return String(t).normalize('NFC').replace(re, function (m, j) { return to + (j ? tail[j] : ''); }); };
}
// 본문에 남은 주민등록번호, 전화번호, 이메일, 사업자등록번호 꼴과 날인 앞 대표자 이름을 가립니다
function fmPriv_(s) {
  return s.replace(/\d{6}\s*[-–]\s*[1-8]\d{6}/g, '******-*******').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '(이메일 가림)').replace(/(^|[^\d-])\d{3}-\d{2}-\d{5}(?![\d-])/g, '$1***-**-*****')
    .replace(/(^|[^\d-])0\d{1,2}\s*[-.)]\s*\d{3,4}\s*[-.]\s*\d{4}(?!\d)/g, '$1(전화번호 가림)').replace(/(대표(?:이사|자)?\s*[:：]?\s*)[가-힣](?:\s*[가-힣]){1,3}(?=\s*[(（]\s*(?:인|서명|직인|날인))/g, '$1○○○');
}
