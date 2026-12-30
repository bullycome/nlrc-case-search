/**
 * 자문업무 도우미: 관리자 전용 자료 저장소 (구글 드라이브 + Apps Script)
 *
 * 설정 순서는 같은 폴더의 README.md에 있습니다.
 *
 * 하는 일
 *  - 「회원사 각종 서식 및 규정」 탭의 서류와 「직장내 괴롭힘 판례 조사」 탭의 자료를 노무사님 구글 드라이브의 비공개 폴더에 저장합니다.
 *  - 모든 요청에 비밀번호가 있어야 합니다. 비밀번호가 맞지 않으면 회사명, 건수, 파일 어느 것도 내보내지 않습니다.
 *  - 누구나 자료를 올리는 「업무자료 공유」 저장소(tools/share)와 프로젝트, 폴더, 비밀번호가 모두 다릅니다.
 *  - 자료를 다른 서비스나 AI로 보내지 않습니다.
 */

// ▼ 비밀번호(12자 이상). 이 코드는 노무사님 구글 계정 안에만 있어 바깥에서 보이지 않습니다. 저장소에는 적지 않습니다.
var ADMIN_PASSWORD = '여기에_비밀번호';
// ▼ 비밀번호가 여러 번 틀리면 노무사님 구글 계정으로 메일을 보냅니다. 끄려면 false
var NOTIFY = true;

var ROOT_NAME = '자문업무 도우미 관리자 전용(공유 금지)';
var HEAD = ['등록번호', '상태', '등록 시각', '고친 시각', '회사', '종류', '제목', '기준일', '메모', '원래 파일명', '확장자', '크기(바이트)', '파일ID', '본문 글자수'];
var C = { id: 0, st: 1, at: 2, mod: 3, co: 4, kind: 5, title: 6, day: 7, memo: 8, orig: 9, ext: 10, size: 11, file: 12, len: 13 };
var KINDS = ['취업규칙', '근로계약서', '보안서약서', '개인정보 수집·이용 동의서', '각종 동의서', '기타 서류'];
var DATA = ['bully'];                                          // data 요청으로 넣고 꺼낼 수 있는 자료 이름
var MB = 1024 * 1024;
var MAX_FILE = 20 * MB, MAX_B64 = Math.ceil(MAX_FILE / 3) * 4 + 4;
var TEXT_NAME = '검색용 본문(지우지 마세요).json', MAX_TEXT = 400000, MAX_TEXTS = 12000000, MAX_DATA = 20000000;
var BAD_MAX = 10, BAD_SEC = 1800;                              // 10번 틀리면 30분 잠금

/** 처음 한 번 편집기에서 실행합니다. 폴더와 대장을 만들고 권한을 허용받습니다. 다시 실행해도 새로 만들지 않습니다. */
function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SHEET')) {
    var root = DriveApp.createFolder(ROOT_NAME);
    p.setProperty('ROOT', root.getId());
    p.setProperty('DIR', root.createFolder('회원사 서류').getId());
    var ss = SpreadsheetApp.create('회원사 서류 대장');
    DriveApp.getFileById(ss.getId()).moveTo(root);
    var sh = ss.getSheets()[0];
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    p.setProperty('SHEET', ss.getId());
  }
  if (NOTIFY) MailApp.getRemainingDailyQuota();                // 메일 권한을 이때 함께 허용받기 위함
  Logger.log(weak_() || '준비되었습니다. 구글 드라이브의 「' + ROOT_NAME + '」 폴더를 확인하세요. 이 폴더의 공유 설정은 바꾸지 마세요.');
}

function doGet() { return out_({ ok: true, msg: '관리자 전용 저장소가 동작 중입니다.' }); }

function doPost(e) {
  var r;
  try { r = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out_({ ok: false, error: '요청을 읽지 못했습니다.' }); }
  try {
    auth_(r.pw);                                               // 이 줄보다 앞에서는 아무 자료도 읽지 않습니다
    switch (r.t) {
      case 'login': return out_({ ok: true });
      case 'list': return out_(list_());
      case 'add': return out_(add_(r));
      case 'edit': return out_(edit_(r));
      case 'text': return out_(text_(r));
      case 'del': return out_(del_(r));
      case 'get': return out_(get_(r.id));
      case 'data': return out_(data_(r));
      default: return out_({ ok: false, error: '알 수 없는 요청입니다.' });
    }
  } catch (err) {
    if (!err || !err.user) console.error(err && err.stack || err);
    return out_({ ok: false, error: err && err.user ? err.message : '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', auth: !!(err && err.auth) });
  }
}

/* ---------- 비밀번호 ---------- */
function weak_() {
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.indexOf('여기에_') === 0) return 'Code.gs의 ADMIN_PASSWORD를 먼저 적어 주세요.';
  return ADMIN_PASSWORD.length < 12 ? 'Code.gs의 ADMIN_PASSWORD를 12자 이상으로 적어 주세요.' : '';
}
function auth_(pw) {
  if (weak_()) deny_(weak_());
  var bad = false, n = 0;
  // 한꺼번에 여러 요청을 보내 횟수를 피하지 못하도록 한 번에 하나씩 셉니다
  locked_(function () {
    var c = CacheService.getScriptCache();
    n = Number(c.get('bad')) || 0;
    if (n >= BAD_MAX) return;
    bad = !same_(String(pw || ''), ADMIN_PASSWORD);
    if (bad) c.put('bad', String(++n), BAD_SEC);
  });
  if (bad) {
    if (n === BAD_MAX) warn_();
    deny_('비밀번호가 맞지 않습니다.');
  }
  if (n >= BAD_MAX) deny_('비밀번호를 여러 번 틀려 30분 동안 잠겼습니다.');
}
function same_(a, b) {
  var h = function (s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8); }, x = h(a), y = h(b), d = 0;
  for (var i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
function deny_(msg) { var e = new Error(msg); e.user = true; e.auth = true; throw e; }
function warn_() {
  if (!NOTIFY) return;
  try {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[자문업무 도우미] 관리자 전용 저장소가 잠겼습니다',
      '비밀번호가 ' + BAD_MAX + '번 틀려 30분 동안 잠갔습니다.\n직접 입력하신 것이 아니면 Code.gs의 비밀번호를 바꾸고 새 버전으로 배포해 주세요.');
  } catch (e) { console.error(e); }
}

/* ---------- 회원사 서류 ---------- */
// 목록과 본문을 함께 보냅니다. 본문은 { 등록번호: [쪽별 글] } 을 gzip 으로 줄인 것
function list_() {
  var z = Utilities.gzip(Utilities.newBlob(JSON.stringify(readTexts_()), 'application/json', 't.json'));
  return { ok: true, items: rows_().filter(function (x) { return x[C.st] === '보관'; }).map(view_).reverse(), z: Utilities.base64Encode(z.getBytes()) };
}
function add_(r) {
  var f = fields_(r), orig = clean_(r.file, 150), ext = (/\.([a-z0-9]+)$/i.exec(orig) || ['', ''])[1].toLowerCase();
  if (!TYPES[ext]) fail_('올릴 수 없는 파일 형식입니다.');
  var bytes = bytes_(r.data, ext), now = new Date(), id = Utilities.getUuid(), item;
  locked_(function () {
    var file = DriveApp.getFolderById(prop_('DIR')).createFile(Utilities.newBlob(bytes, 'application/octet-stream', name_(f, ext)));
    try {
      var row = [id, '보관', now, '', txt_(f.co), txt_(f.kind), txt_(f.title), txt_(f.day), txt_(f.memo), txt_(orig), ext, bytes.length, file.getId(), putText_(id, r.pages)];
      sheet_().appendRow(row);
      item = view_(find_(id).row);
    } catch (e) { file.setTrashed(true); putText_(id, null); throw e; }
  });
  return { ok: true, item: item };
}
function edit_(r) {
  var f = fields_(r), item;
  locked_(function () {
    var hit = find_(r.id);
    sheet_().getRange(hit.n, C.mod + 1, 1, 6).setValues([[new Date(), txt_(f.co), txt_(f.kind), txt_(f.title), txt_(f.day), txt_(f.memo)]]);
    try { DriveApp.getFileById(hit.row[C.file]).setName(name_(f, hit.row[C.ext])); } catch (e) { console.error(e); }
    item = view_(find_(r.id).row);
  });
  return { ok: true, item: item };
}
// 스캔본처럼 글을 뽑지 못한 서류의 본문을 직접 적어 넣거나 고칩니다. 원본 파일은 바뀌지 않습니다
function text_(r) {
  var item;
  locked_(function () {
    var hit = find_(r.id), n = putText_(r.id, r.pages);
    sheet_().getRange(hit.n, C.len + 1).setValue(n);
    item = view_(find_(r.id).row);
  });
  return { ok: true, item: item };
}
function del_(r) {
  locked_(function () {
    var hit = find_(r.id), x = hit.row;
    putText_(r.id, null);
    try { DriveApp.getFileById(x[C.file]).setTrashed(true); } catch (e) { }
    // 등록번호와 시각만 남기고 적힌 내용은 지웁니다
    sheet_().getRange(hit.n, 1, 1, HEAD.length).setValues([[x[C.id], '삭제', x[C.at], new Date(), '', '', '(삭제됨)', '', '', '', '', '', '', '']]);
  });
  return { ok: true };
}
function get_(id) {
  var x = find_(id).row, f = null;
  try { f = DriveApp.getFileById(x[C.file]); } catch (e) { }
  if (!f || f.isTrashed()) fail_('드라이브에서 파일을 찾을 수 없습니다.');
  return { ok: true, name: String(x[C.orig]), data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
function fields_(r) {
  var f = { co: clean_(r.co, 60), kind: KINDS.indexOf(r.kind) < 0 ? '기타 서류' : r.kind, title: clean_(r.title, 100), day: /^\d{4}-\d{2}-\d{2}$/.test(r.day || '') ? r.day : '', memo: clean_(r.memo, 500) };
  if (!f.co) fail_('회사명을 적어 주세요.');
  if (!f.title) fail_('제목을 적어 주세요.');
  return f;
}
function name_(f, ext) { return [f.co, f.kind, f.title].join('_').replace(/[\\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 180) + '.' + ext; }

/* ---------- 이름 붙인 자료(data) ---------- */
// act 'get' → { ok, json } (아직 없으면 json 은 null), act 'put' → 드라이브 파일로 저장하고 바로 앞 내용을 「(이전)」 파일로 한 벌 남깁니다
function data_(r) {
  if (DATA.indexOf(r.name) < 0) fail_('알 수 없는 자료입니다.');
  var p = PropertiesService.getScriptProperties(), key = 'DATA_' + r.name, f = file_(p.getProperty(key));
  if (r.act === 'get') return { ok: true, json: f ? f.getBlob().getDataAsString('UTF-8') : null, at: f ? iso_(f.getLastUpdated()) : '' };
  if (r.act !== 'put') fail_('알 수 없는 요청입니다.');
  if (typeof r.json !== 'string' || !r.json) fail_('저장할 내용이 없습니다.');
  if (r.json.length > MAX_DATA) fail_('자료가 너무 큽니다.');
  try { JSON.parse(r.json); } catch (e) { fail_('자료 형식이 맞지 않습니다.'); }
  locked_(function () {
    f = file_(p.getProperty(key));
    var root = DriveApp.getFolderById(prop_('ROOT'));
    if (!f) { p.setProperty(key, root.createFile(Utilities.newBlob(r.json, 'application/json', r.name + '.json')).getId()); return; }
    var old = f.getBlob().getDataAsString('UTF-8'), b = file_(p.getProperty(key + '_OLD'));
    if (b) b.setContent(old);
    else p.setProperty(key + '_OLD', root.createFile(Utilities.newBlob(old, 'application/json', r.name + '(이전).json')).getId());
    f.setContent(r.json);
  });
  return { ok: true };
}

/* ---------- 검색용 본문 ---------- */
function readTexts_() {
  var f = file_(PropertiesService.getScriptProperties().getProperty('TEXT'));
  return f ? JSON.parse(f.getBlob().getDataAsString('UTF-8') || '{}') : {};
}
// 본문을 넣고(pages 가 null 이면 빼고) 글자 수를 돌려줍니다. 0이면 글을 뽑지 못한 서류
function putText_(id, pages) {
  var p = PropertiesService.getScriptProperties(), f = file_(p.getProperty('TEXT')), all = readTexts_(), n = 0, left = MAX_TEXT, sum = 0;
  if (!pages && !all[id]) return 0;
  delete all[id];
  if (pages) {
    var a = (Array.isArray(pages) ? pages : []).slice(0, 2000).map(function (s) { s = String(s).slice(0, left); left -= s.length; n += s.length; return s; });
    if (n) all[id] = a;
  }
  Object.keys(all).forEach(function (k) { all[k].forEach(function (s) { sum += s.length; }); });
  if (pages && sum > MAX_TEXTS) fail_('검색용 본문을 더 담을 수 없습니다.');
  var json = JSON.stringify(all);
  if (f) f.setContent(json);
  else p.setProperty('TEXT', DriveApp.getFolderById(prop_('ROOT')).createFile(Utilities.newBlob(json, 'application/json', TEXT_NAME)).getId());
  return n;
}

/* ---------- 파일 형식: 확장자와 파일 앞부분이 맞는지 봅니다 ---------- */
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
function starts_(b, hex) {
  for (var i = 0; i < hex.length / 2; i++) if ((b[i] & 255) !== parseInt(hex.substr(i * 2, 2), 16)) return false;
  return true;
}
function ole_(b) { return starts_(b, 'd0cf11e0a1b11ae1'); }
function zip_(b) { return starts_(b, '504b0304'); }
function jpg_(b) { return starts_(b, 'ffd8ff'); }
var TYPES = {
  pdf: function (b) { return starts_(b, '25504446'); },
  hwp: function (b) { return ole_(b) || starts_(b, '48575020446f63756d656e74'); },
  hwpx: zip_, docx: zip_, xlsx: zip_, pptx: zip_, doc: ole_, xls: ole_, ppt: ole_, jpg: jpg_, jpeg: jpg_,
  png: function (b) { return starts_(b, '89504e470d0a1a0a'); },
  txt: function (b) { return b.slice(0, 4096).indexOf(0) < 0; }
};

/* ---------- 도우미 ---------- */
function prop_(k) { var v = PropertiesService.getScriptProperties().getProperty(k); if (!v) fail_('저장소 설정이 끝나지 않았습니다. setup을 먼저 실행해 주세요.'); return v; }
function file_(id) { if (!id) return null; try { var f = DriveApp.getFileById(id); return f.isTrashed() ? null : f; } catch (e) { return null; } }
function sheet_() { return SpreadsheetApp.openById(prop_('SHEET')).getSheets()[0]; }
function rows_() { var sh = sheet_(), last = sh.getLastRow(); return last < 2 ? [] : sh.getRange(2, 1, last - 1, HEAD.length).getValues(); }
function find_(id) {
  var a = rows_();
  for (var i = 0; i < a.length; i++) if (id && a[i][C.id] === id && a[i][C.st] === '보관') return { row: a[i], n: i + 2 };
  fail_('서류를 찾을 수 없습니다.');
}
function view_(x) {
  return { id: x[C.id], co: String(x[C.co]), kind: String(x[C.kind]), title: String(x[C.title]), day: String(x[C.day]), memo: String(x[C.memo]), orig: String(x[C.orig]), ext: String(x[C.ext]), size: Number(x[C.size]) || 0, len: Number(x[C.len]) || 0, at: iso_(x[C.at]) };
}
function locked_(fn) { var l = LockService.getScriptLock(); l.waitLock(20000); try { fn(); SpreadsheetApp.flush(); } finally { l.releaseLock(); } }
function clean_(v, max) { return String(v == null ? '' : v).normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, max); }
function txt_(s) { return s ? "'" + s : ''; }                  // 시트에서 수식·날짜로 바뀌지 않고 글자 그대로 저장
function iso_(d) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ss") : ''; }
function fail_(msg) { var e = new Error(msg); e.user = true; throw e; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
