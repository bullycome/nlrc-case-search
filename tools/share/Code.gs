/**
 * 자문업무 도우미: 이용자 자료 접수·확인·공유 저장소 (구글 드라이브 + Apps Script)
 *
 * 설정 순서는 같은 폴더의 README.md에 있습니다.
 *
 * 하는 일
 *  - 누구나 올린 자료를 노무사님 구글 드라이브의 「1_확인 대기」 폴더에 저장합니다.
 *  - 관리자가 「공개」로 바꾼 자료만 목록과 내려받기에 나옵니다. 그 전에는 아무도 볼 수 없습니다.
 *  - 폴더와 파일은 모두 비공개로 두고, 공개된 자료만 이 스크립트가 대신 내어 줍니다.
 *    그래서 드라이브 주소와 노무사님 구글 계정이 이용자에게 보이지 않습니다.
 *  - 「취업규칙 검토 시스템」 탭에서 올린 취업규칙은 「4_취업규칙 검토」 폴더에 따로 저장합니다. 이 파일은 목록이나 내려받기로 내보내지 않습니다.
 *  - IP 주소는 받지도 저장하지도 않습니다.
 */

// ▼ 관리자 비밀번호. 이 코드는 노무사님 구글 계정 안에만 있어 바깥에서 보이지 않습니다.
var ADMIN_PASSWORD = '여기에_관리자_비밀번호';
// ▼ 새 자료가 올라오면 노무사님 구글 계정으로 메일을 보냅니다(10분에 한 통까지). 끄려면 false
var NOTIFY = true;

var ROOT_NAME = '자문업무 도우미 업무자료 공유';
var DIRS = { '대기': '1_확인 대기', '공개': '2_공개', '반려': '3_반려' };
var HEAD = ['접수번호', '상태', '접수 시각', '처리 시각', '분류', '제목', '설명', '올린 사람', '원래 파일명', '확장자', '크기(바이트)', '파일ID', '검색 본문 글자수', '내려받기'];
var C = { id: 0, st: 1, at: 2, done: 3, cat: 4, title: 5, desc: 6, by: 7, orig: 8, ext: 9, size: 10, file: 11, ix: 12, dl: 13 };
var RULES_NAME = '4_취업규칙 검토';
var CATS = ['서식·양식', '판례·판정례', '행정해석·지침', '실무자료', '기타'];
var MB = 1024 * 1024;
var MAX_FILE = 20 * MB, MAX_B64 = Math.ceil(MAX_FILE / 3) * 4 + 4;
// 누구나 올릴 수 있으므로, 장난으로 드라이브가 가득 차지 않게 막는 한도
// 「자료 검색」에서 찾을 수 있게, 공개한 자료의 본문 글을 이 파일 하나에 모아 둡니다(자료 하나 40만 자, 전체 1,200만 자까지)
var TEXT_NAME = '검색용 본문(지우지 마세요).json', MAX_TEXT = 400000, MAX_TEXTS = 12000000;
var LIMIT = { hour: 30, dayBytes: 500 * MB, waitCount: 200, waitBytes: 2048 * MB };

/** 처음 한 번 편집기에서 실행합니다. 폴더와 접수대장을 만들고 권한을 허용받습니다. 다시 실행해도 새로 만들지 않습니다. */
function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SHEET')) {
    var root = DriveApp.createFolder(ROOT_NAME);
    Object.keys(DIRS).forEach(function (k) { p.setProperty('DIR_' + k, root.createFolder(DIRS[k]).getId()); });
    var ss = SpreadsheetApp.create('접수대장');
    DriveApp.getFileById(ss.getId()).moveTo(root);
    var sh = ss.getSheets()[0];
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    p.setProperty('SHEET', ss.getId());
  }
  if (NOTIFY) MailApp.getRemainingDailyQuota();   // 메일 권한을 이때 함께 허용받기 위함
  Logger.log('준비되었습니다. 구글 드라이브의 「' + ROOT_NAME + '」 폴더를 확인하세요.');
}

function doGet() { return out_({ ok: true, msg: '이용자 자료 저장소가 동작 중입니다.' }); }

function doPost(e) {
  var r;
  try { r = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out_({ ok: false, error: '요청을 읽지 못했습니다.' }); }
  try {
    switch (r.t) {
      case 'list': return out_(list_());
      case 'get': return out_(get_(r.id, false));
      case 'texts': return out_(texts_());
      case 'upload': return out_(upload_(r));
      case 'admin': return out_(admin_(r));
      case 'ruleup': return out_(rules_(r));
      default: return out_({ ok: false, error: '알 수 없는 요청입니다.' });
    }
  } catch (err) {
    if (!err || !err.user) console.error(err && err.stack || err);
    return out_({ ok: false, error: err && err.user ? err.message : '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' });
  }
}

/* ---------- 이용자 ---------- */
function list_() {
  return { ok: true, items: rows_().filter(function (x) { return x[C.st] === '공개'; }).map(view_).reverse() };
}

// 공개한 자료의 목록과 검색용 본문. 본문은 { 접수번호: [쪽별 글] } 을 gzip 으로 줄여 보냅니다.
function texts_() {
  var items = list_().items, all = readTexts_(), pub = {};
  items.forEach(function (x) { if (all[x.id]) pub[x.id] = all[x.id]; });
  var z = Utilities.gzip(Utilities.newBlob(JSON.stringify(pub), 'application/json', 't.json'));
  return { ok: true, items: items, z: Utilities.base64Encode(z.getBytes()) };
}

function get_(id, admin) {
  var x = find_(id).row;
  if (!admin && x[C.st] !== '공개') fail_('공개된 자료가 아닙니다.');
  if (!admin && x[C.dl] === '금지') fail_('관리자가 내려받기를 허용하지 않은 자료입니다.');
  var f = null;
  try { f = DriveApp.getFileById(x[C.file]); } catch (e) { }
  if (!f || f.isTrashed()) fail_('파일을 찾을 수 없습니다.');
  return { ok: true, name: fileName_(x[C.title], x[C.ext]), data: Utilities.base64Encode(f.getBlob().getBytes()) };
}

function upload_(r) {
  if (r.agree !== true) fail_('개인정보와 저작권 확인에 체크해 주세요.');
  var title = clean_(r.title, 80), desc = clean_(r.desc, 500), by = clean_(r.by, 30), orig = clean_(r.file, 150);
  if (!title) fail_('제목을 적어 주세요.');
  if (hasPii_([title, desc, by, orig].join('\n'))) fail_('제목·설명·파일명에 주민등록번호나 휴대전화번호로 보이는 숫자가 있습니다. 지우고 다시 올려 주세요.');
  var ext = (/\.([a-z0-9]+)$/i.exec(orig) || ['', ''])[1].toLowerCase();
  if (!TYPES[ext]) fail_('올릴 수 없는 파일 형식입니다.');
  if (String(r.data || '').length > MAX_B64) fail_('파일이 20MB를 넘습니다.');

  var now = new Date(), hour = 0, dayBytes = 0, wait = 0, waitBytes = 0;
  rows_().forEach(function (x) {
    var age = now - x[C.at], size = Number(x[C.size]) || 0;
    if (age < 3600e3) hour++;
    if (age < 86400e3) dayBytes += size;
    if (x[C.st] === '대기') { wait++; waitBytes += size; }
  });
  if (hour >= LIMIT.hour || dayBytes >= LIMIT.dayBytes || wait >= LIMIT.waitCount || waitBytes >= LIMIT.waitBytes) fail_('지금은 접수가 많아 더 받을 수 없습니다. 나중에 다시 올려 주세요.');

  var bytes = bytes_(r.data, ext);
  var name = Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMdd_HHmmss') + '_' + fileName_(title, ext);
  var f = dir_('대기').createFile(Utilities.newBlob(bytes, 'application/octet-stream', name));
  try {
    locked_(function () {
      sheet_().appendRow([Utilities.getUuid(), '대기', now, '', txt_(cat_(r.cat)), txt_(title), txt_(desc), txt_(by), txt_(orig), ext, bytes.length, f.getId()]);
    });
  } catch (e) { f.setTrashed(true); throw e; }
  notify_();
  return { ok: true };
}

// 보낸 파일을 풀고 크기와 형식을 봅니다
function bytes_(data, ext) {
  data = String(data || '');
  if (data.length > MAX_B64) fail_('파일이 20MB를 넘습니다.');
  var bytes;
  try { bytes = Utilities.base64Decode(data); } catch (e) { fail_('파일을 읽지 못했습니다.'); }
  if (!bytes.length) fail_('빈 파일입니다.');
  if (bytes.length > MAX_FILE) fail_('파일이 20MB를 넘습니다.');
  if (!TYPES[ext](bytes)) fail_('파일 내용이 확장자(' + ext + ')와 맞지 않습니다. 암호가 걸렸거나 손상된 파일일 수 있습니다.');
  return bytes;
}

/* ---------- 취업규칙 검토(누구나) ---------- */
// 폴더와 「취업규칙」 시트는 처음 올릴 때 만듭니다. 접수대장의 첫 시트(공유 자료)와 섞이지 않게 맨 뒤에 둡니다.
function rules_(r) {
  var orig = clean_(r.file, 150), m = /^(.*)\.([a-z0-9]+)$/i.exec(orig), ext = m ? m[2].toLowerCase() : '';
  if (['hwp', 'hwpx', 'docx', 'doc', 'pdf', 'txt'].indexOf(ext) < 0) fail_('올릴 수 없는 파일 형식입니다.');
  var now = new Date(), hour = 0, dayBytes = 0, old = SpreadsheetApp.openById(prop_('SHEET')).getSheetByName('취업규칙');
  if (old) {
    var last = old.getLastRow(), k = Math.min(last - 1, 1000);               // 최근 것만 셉니다
    if (k > 0) old.getRange(last - k + 1, 1, k, 3).getValues().forEach(function (x) {
      var age = now - x[0]; if (age < 3600e3) hour++; if (age < 86400e3) dayBytes += Number(x[2]) || 0;
    });
  }
  if (hour >= LIMIT.hour || dayBytes >= LIMIT.dayBytes) fail_('지금은 접수가 많아 저장하지 못했습니다. 검토는 할 수 있습니다.');
  var bytes = bytes_(r.data, ext), f;
  locked_(function () {
    var p = PropertiesService.getScriptProperties(), id = p.getProperty('DIR_취업규칙'), dir = null;
    try { dir = id && DriveApp.getFolderById(id); } catch (e) { }
    if (!dir || dir.isTrashed()) {
      dir = dir_('대기').getParents().next().createFolder(RULES_NAME);
      p.setProperty('DIR_취업규칙', dir.getId());
    }
    f = dir.createFile(Utilities.newBlob(bytes, 'application/octet-stream', Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMdd_HHmmss') + '_' + fileName_(m[1], ext)));
    try {
      var ss = SpreadsheetApp.openById(prop_('SHEET')), sh = ss.getSheetByName('취업규칙');
      if (!sh) { sh = ss.insertSheet('취업규칙', ss.getSheets().length); sh.appendRow(['접수 시각', '원래 파일명', '크기(바이트)', '파일ID']); }
      sh.appendRow([now, txt_(orig), bytes.length, f.getId()]);
    } catch (e) { f.setTrashed(true); throw e; }
  });
  return { ok: true };
}

function notify_() {
  if (!NOTIFY) return;
  try {
    var c = CacheService.getScriptCache();
    if (c.get('mailed')) return;
    c.put('mailed', '1', 600);
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[자문업무 도우미] 확인할 이용자 자료가 있습니다',
      '이용자가 새 자료를 올렸습니다.\n「업무자료 공유」 탭의 「관리자 확인」에서 내용을 보고 공개 여부를 정해 주세요.\n확인하기 전에는 다른 이용자에게 보이지 않습니다.');
  } catch (e) { console.error(e); }   // 메일이 실패해도 접수는 유지
}

/* ---------- 관리자 ---------- */
function admin_(r) {
  auth_(r.pw);
  if (r.act === 'get') return get_(r.id, true);
  if (r.act !== 'list') locked_(function () { change_(r); });
  return {
    ok: true,
    items: rows_().filter(function (x) { return x[C.st] !== '삭제'; }).map(function (x) {
      var v = view_(x);
      v.ix = x[C.ix] === '' ? '' : Number(x[C.ix]);
      v.st = x[C.st]; v.at = iso_(x[C.at]); v.orig = String(x[C.orig]);
      v.url = 'https://drive.google.com/file/d/' + x[C.file] + '/view';
      return v;
    }).reverse()
  };
}

function auth_(pw) {
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.indexOf('여기에_') === 0) fail_('Code.gs의 ADMIN_PASSWORD를 먼저 적어 주세요.');
  var c = CacheService.getScriptCache(), n = Number(c.get('bad')) || 0;
  if (n >= 10) fail_('비밀번호를 여러 번 틀려 10분 동안 잠겼습니다.');
  if (String(pw || '') !== ADMIN_PASSWORD) { c.put('bad', String(n + 1), 600); Utilities.sleep(800); fail_('비밀번호가 맞지 않습니다.'); }
}

function change_(r) {
  var hit = find_(r.id), x = hit.row, sh = sheet_(), f = null;
  if (x[C.st] === '삭제') fail_('이미 삭제한 자료입니다.');
  try { f = DriveApp.getFileById(x[C.file]); } catch (e) { }
  if (r.act === 'index') {
    if (x[C.st] !== '공개') fail_('공개된 자료가 아닙니다.');
    sh.getRange(1, C.ix + 1).setValue(HEAD[C.ix]);     // 이 칸이 없던 때 만든 접수대장
    sh.getRange(hit.n, C.ix + 1).setValue(putText_(x[C.id], r.pages));
    return;
  }
  if (r.act === 'delete') {
    putText_(x[C.id], null);
    if (f) f.setTrashed(true);
    // 접수번호·시각·크기만 남기고 적힌 내용은 지웁니다.
    sh.getRange(hit.n, 1, 1, HEAD.length).setValues([[x[C.id], '삭제', x[C.at], new Date(), '', '(삭제됨)', '', '', '', x[C.ext], x[C.size], '', '', '']]);
    return;
  }
  var st = { approve: '공개', reject: '반려' }[r.act];
  if (!st) fail_('알 수 없는 요청입니다.');
  if (!f || f.isTrashed()) fail_('드라이브에서 파일을 찾을 수 없습니다. 「삭제」로 목록에서 지워 주세요.');
  if (st === '공개') {
    var title = clean_(r.title, 80); if (!title) fail_('제목을 적어 주세요.');
    f.setName(f.getName().slice(0, 16) + fileName_(title, x[C.ext]));
    sh.getRange(hit.n, C.cat + 1, 1, 4).setValues([[txt_(cat_(r.cat)), txt_(title), txt_(clean_(r.desc, 500)), txt_(clean_(r.by, 30))]]);
    if (typeof r.dl === 'boolean') {
      sh.getRange(1, C.dl + 1).setValue(HEAD[C.dl]);   // 이 칸이 없던 때 만든 접수대장
      sh.getRange(hit.n, C.dl + 1).setValue(r.dl ? '허용' : '금지');
    }
  } else {                                             // 반려는 파일을 옮기기 전에 먼저 감춤
    sh.getRange(hit.n, C.st + 1).setValue(st);
    putText_(x[C.id], null);
    sh.getRange(hit.n, C.ix + 1).setValue('');
  }
  f.moveTo(dir_(st));
  sh.getRange(hit.n, C.st + 1).setValue(st);
  sh.getRange(hit.n, C.done + 1).setValue(new Date());
}

/* ---------- 검색용 본문 ---------- */
function textFile_() {
  var id = PropertiesService.getScriptProperties().getProperty('TEXT');
  if (!id) return null;
  try { var f = DriveApp.getFileById(id); return f.isTrashed() ? null : f; } catch (e) { return null; }
}
function readTexts_() {
  var f = textFile_();
  return f ? JSON.parse(f.getBlob().getDataAsString('UTF-8') || '{}') : {};
}
// 본문을 넣고(pages 가 null 이면 빼고) 글자 수를 돌려줍니다. 0이면 글이 없는 자료(스캔본·그림 등)
function putText_(id, pages) {
  var f = textFile_(), all = readTexts_(), n = 0, left = MAX_TEXT, sum = 0;
  if (!pages && !all[id]) return 0;
  delete all[id];
  if (pages) {
    var a = (Array.isArray(pages) ? pages : []).slice(0, 2000).map(function (p) { var s = String(p).slice(0, left); left -= s.length; n += s.length; return s; });
    if (n) all[id] = a;
  }
  Object.keys(all).forEach(function (k) { all[k].forEach(function (s) { sum += s.length; }); });
  if (pages && sum > MAX_TEXTS) fail_('검색용 본문을 더 담을 수 없습니다. 이 자료는 제목과 설명으로만 검색됩니다.');
  var json = JSON.stringify(all);
  if (f) f.setContent(json);
  else {
    f = dir_('공개').getParents().next().createFile(Utilities.newBlob(json, 'application/json', TEXT_NAME));
    PropertiesService.getScriptProperties().setProperty('TEXT', f.getId());
  }
  return n;
}

/* ---------- 파일 형식: 확장자와 파일 앞부분이 맞는지 봅니다 ---------- */
function starts_(b, hex) {
  for (var i = 0; i < hex.length / 2; i++) if ((b[i] & 255) !== parseInt(hex.substr(i * 2, 2), 16)) return false;
  return true;
}
function ole_(b) { return starts_(b, 'd0cf11e0a1b11ae1'); }
function zip_(b) { return starts_(b, '504b0304'); }
var TYPES = {
  pdf: function (b) { return starts_(b, '25504446'); },
  hwp: function (b) { return ole_(b) || starts_(b, '48575020446f63756d656e74'); },
  hwpx: zip_, docx: zip_, xlsx: zip_, pptx: zip_, doc: ole_, xls: ole_, ppt: ole_,
  jpg: function (b) { return starts_(b, 'ffd8ff'); }, jpeg: function (b) { return starts_(b, 'ffd8ff'); },
  png: function (b) { return starts_(b, '89504e470d0a1a0a'); },
  txt: function (b) { return b.slice(0, 4096).indexOf(0) < 0; }
};

/* ---------- 도우미 ---------- */
function prop_(k) { var v = PropertiesService.getScriptProperties().getProperty(k); if (!v) fail_('저장소 설정이 끝나지 않았습니다.'); return v; }
function dir_(st) { return DriveApp.getFolderById(prop_('DIR_' + st)); }
function sheet_() { return SpreadsheetApp.openById(prop_('SHEET')).getSheets()[0]; }
function rows_() {
  var sh = sheet_(), last = sh.getLastRow();
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, HEAD.length).getValues();
}
function find_(id) {
  var a = rows_();
  for (var i = 0; i < a.length; i++) if (id && a[i][C.id] === id) return { row: a[i], n: i + 2 };
  fail_('자료를 찾을 수 없습니다.');
}
function view_(x) {
  return { id: x[C.id], cat: String(x[C.cat]), title: String(x[C.title]), desc: String(x[C.desc]), by: String(x[C.by]), ext: x[C.ext], size: Number(x[C.size]) || 0, dl: x[C.dl] !== '금지', date: iso_(x[C.done] || x[C.at]) };
}
function locked_(fn) { var l = LockService.getScriptLock(); l.waitLock(20000); try { fn(); SpreadsheetApp.flush(); } finally { l.releaseLock(); } }
function clean_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, max); }
function txt_(s) { return s ? "'" + s : ''; }   // 시트에서 수식·날짜로 바뀌지 않고 글자 그대로 저장
function cat_(v) { return CATS.indexOf(v) < 0 ? '기타' : v; }
function fileName_(title, ext) { return String(title).replace(/[\\\/:*?"<>|\r\n]+/g, ' ').trim() + '.' + ext; }
function hasPii_(s) { return /(^|\D)\d{6}[-\s]?[1-8]\d{6}(?!\d)/.test(s) || /(^|\D)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/.test(s); }
function iso_(d) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ss") : ''; }
function fail_(msg) { var e = new Error(msg); e.user = true; throw e; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
