/**
 * 자문업무 도우미: 의견서 찾기(올리기, 검색, 다운로드, 회원별 권한)
 *
 * 회원 저장소(Code.gs)와 같은 Apps Script 프로젝트에서 돕니다. 이 파일에는 적을 비밀번호가 없습니다.
 *
 *  - 올리기: 로그인한 회원이면 누구나 할 수 있습니다.
 *  - 검색(보기)과 다운로드: 처음에는 모두 막혀 있고, 관리자가 아이디별로 허용한 회원만 됩니다. 허용되지 않은 회원에게는 제목, 회사명, 건수도 보내지 않습니다.
 *    다만 시스템 관리자가 다운로드 범위를 「모든 회원」으로 정하면 회사명을 가린 제목, 목차, 날짜를 보냅니다(Point.gs 의 ptShop_).
 *  - 누구인지는 로그인 표(member_), 관리자인지는 회원 관리 비밀번호(admin_)로 확인합니다. 화면에서 보낸 이름이나 권한은 믿지 않습니다.
 *  - 원본과 검색용 본문은 드라이브의 비공개 폴더, 목록과 권한은 회원 시트와 같은 비공개 구글 시트에 둡니다. 다른 서비스나 AI로 보내지 않습니다.
 */
var OP_DIR = '자문업무 도우미 의견서(공유 금지)', OP_TEXT = '검색용 본문(지우지 마세요).json';
var OP_DOC = { name: '의견서', head: ['등록번호', '등록 시각', '고친 시각', '올린 회원번호', '올린 사람', '회사명', '회사 성격', '제목', '작성자', '의견서 날짜', '목차', '원래 파일명', '확장자', '크기(바이트)', '파일ID', '본문 글자수', '서식 PDF ID'] };
var OP_PERM = { name: '의견서 권한', head: ['회원번호', '아이디', '이름', '검색', '다운로드', '바꾼 시각'] };
var OP_MAX = 20 * 1024 * 1024, OP_ONE = 400000, OP_ALL = 12000000, OP_TOPS = 3;        // 파일 하나의 크기, 의견서 하나와 전체의 글자 수, 목차 수

function opinion_(r) {
  // 이 부분보다 앞에서는 아무 자료도 읽지 않습니다
  var c = { admin: false, see: false, dl: false, m: null };
  if (r.pw) { admin_({ pw: r.pw, token: r.token }); c.admin = c.see = c.dl = true; if (r.act === 'add') c.m = member_(r.token); }
  else { c.m = member_(r.token); pmNeed_(c.m, 'opinion', r); var p = opPermOf_(c.m.no); c.see = p.see; c.dl = p.see && p.dl; }
  switch (r.act) {
    case 'list': return opList_(c);
    case 'add': return opAdd_(c, r);
    case 'edit': return opEdit_(c, r);
    case 'del': return opDel_(c, r);
    case 'get': return opGet_(c, r);
    case 'copy': return opCopy_(c, r);                        // 서식 PDF 넣기·지우기, 보기
    case 'copyget': return { ok: true, data: Utilities.base64Encode(opFile_({ file: opUp_(c, r.id).copy }).getBlob().getBytes()) };
    case 'page': return opPage_(c, r);                        // 화면에서 원본 모양으로 보기
    case 'retext': return opRetext_(c, r);
    case 'state': if (!c.m) fail_('회원으로 로그인해 주세요.'); return { ok: true, pt: ptInfo_(c.m, c.see, opDocs_()) };
    case 'use': return ptUse_(c, r);                          // 포인트로 다운로드, 다운로드 요청(Point.gs)
    case 'read': return ptRead_(c, r);
    case 'ask': return ptAsk_(c, r);
    case 'members': return opMembers_(c);
    case 'perm': return opSetPerm_(c, r);
    default: fail_('알 수 없는 요청입니다.');
  }
}

/* ---------- 권한 ---------- */
// 개인별로 정한 것: true 허용(O), false 막음(X), null 은 직급·직책별 기본값을 따름. 전에 적은 줄은 검색만 O 이고 다운로드가 빈칸이면 다운로드를 막은 것입니다(따르는 것은 - 로 적음)
function opPerms_() { var f = function (v) { return v === 'O' ? true : v === 'X' ? false : null; }; return ofRows_(OP_PERM).map(function (x, i) { return { n: i + 2, no: String(x[0]), see: f(x[3]), dl: x[3] === 'O' && x[4] === '' ? false : f(x[4]) }; }); }
// 지금 쓰이는 값(직급·직책별 기본값은 Perm.gs)
function opPermOf_(no) { var p = opPerms_().filter(function (x) { return x.no === no; })[0] || { see: null, dl: null }, g = pmDef_(no), see = p.see === null ? g.see : p.see; return { see: see, dl: see && (p.dl === null ? g.dl : p.dl) }; }
function opAdminOnly_(c) { if (!c.admin) fail_('관리자만 할 수 있습니다.', 'auth'); }
function opMembers_(c) {
  opAdminOnly_(c);
  return { ok: true, members: rows_().map(view_).map(function (x) {
    var p = opPermOf_(x.no);
    return { no: x.no, id: x.id, name: x.name, team: x.team, role: title_(x), st: x.st, see: !!p.see, dl: !!(p.see && p.dl) };
  }).sort(function (a, b) { return a.id < b.id ? -1 : 1; }) };
}
// 다운로드를 허용하면 검색도 허용합니다(찾지 못하면 받을 수 없으므로). 검색을 끄면 다운로드도 꺼집니다
function opSetPerm_(c, r) {
  opAdminOnly_(c);
  var m = byNo_(String(r.no || '')); if (!m) fail_('회원을 찾을 수 없습니다. 새로 고쳐 확인해 주세요.');
  var see = r.see === true, dl = see && r.dl === true; opPermPut_(m, see, dl); return { ok: true, no: m.no, see: see, dl: dl };
}
function opPermPut_(m, see, dl) {
  var t = function (v, none) { return v === null ? none : v ? 'O' : 'X'; };
  locked_(function () {
    var old = opPerms_().filter(function (x) { return x.no === m.no; })[0], sh = ofSheet_(OP_PERM);
    if (see === null && dl === null) { if (old) sh.deleteRow(old.n); return; }
    var v = [txt_(m.no), txt_(m.id), txt_(m.name), t(see, '-'), t(dl, '-'), new Date()];
    if (old) sh.getRange(old.n, 1, 1, v.length).setValues([v]); else sh.appendRow(v);
  });
}
// 탈퇴하거나 삭제된 회원의 권한과 「올린 사람」 이름을 지웁니다. 의견서는 남습니다(Code.gs 가 부름)
function opOut_(m) {
  locked_(function () {
    opPerms_().filter(function (x) { return x.no === m.no; }).reverse().forEach(function (x) { ofSheet_(OP_PERM).deleteRow(x.n); });
    opDocs_().forEach(function (x) { if (x.by === m.no) ofSheet_(OP_DOC).getRange(x.n, 4, 1, 2).setValues([['', '']]); });
  });
}

/* ---------- 의견서 ---------- */
function opDocs_() {
  return ofRows_(OP_DOC).map(function (x, i) {
    return { n: i + 2, id: String(x[0]), at: x[1], by: String(x[3]), who: String(x[4]), co: String(x[5]), type: String(x[6]), title: String(x[7]), author: String(x[8]), day: String(x[9]), top: String(x[10]).split(' | ').filter(String), orig: String(x[11]), ext: String(x[12]), size: Number(x[13]) || 0, file: String(x[14]), len: Number(x[15]) || 0, copy: String(x[16] || '') };
  });
}
function opShow_(x, c) { return { id: x.id, at: iso_(x.at), who: x.who, co: x.co, type: x.type, title: x.title, by: x.author, day: x.day, top: x.top, orig: x.orig, ext: x.ext, size: x.size, len: x.len, own: opOwn_(x, c), copy: !!x.copy }; }
function opOwn_(x, c) { return c.admin || !!(c.see && c.m && x.by === c.m.no); }
function opFind_(id) { var x = opDocs_().filter(function (y) { return id && y.id === id; })[0]; if (!x) fail_('의견서를 찾을 수 없습니다.'); return x; }
// 원본 파일을 받는 사람은 시스템 관리자뿐입니다(노무사님 결정, 2027. 1. 1.)
function opRaw_(c) { return c.admin || !!c.m && typeof nwOwn_ === 'function' && nwOwn_(c.m); }
function opList_(c) {
  var o = { ok: true, see: c.see, dl: c.dl, admin: c.admin, copy: true, page: true, raw: opRaw_(c) }, D = opDocs_();
  if (c.m && !c.dl) o.pt = ptInfo_(c.m, c.see, D);
  if (!c.see) { o.items = ptShop_(D, c.m); return o; }        // 목차별로 어떤 의견서가 있는지는 로그인한 회원 누구나 봅니다(노무사님 결정, 2027. 1. 2.). 회사명은 가리고, 본문은 ptRead_ 에서 차감한 뒤에만 보냅니다
  o.items = D.reverse().map(function (x) { return opShow_(x, c); });
  o.z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(opTexts_()), 'application/json', 't.json')).getBytes());
  return o;
}
function opVals_(r) {
  var f = { co: clean_(r.co, 60), type: clean_(r.type, 30), title: clean_(r.title, 100), author: clean_(r.by, 120), day: ofDay_(r.day),
    top: (Array.isArray(r.top) ? r.top : []).map(function (t) { return clean_(t, 40).replace(/\|/g, ''); }).filter(function (t, i, a) { return t && a.indexOf(t) === i; }).slice(0, OP_TOPS) };
  if (!f.co) fail_('회사명을 적어 주세요.');
  if (!f.title) fail_('제목을 적어 주세요.');
  if (!f.top.length) fail_('목차를 선택해 주세요.');
  return f;
}
function opAdd_(c, r) {
  var f = opVals_(r), orig = clean_(r.file, 150), ext = (/\.([a-z0-9]+)$/i.exec(orig) || ['', ''])[1].toLowerCase(), b = opBytes_(r.data, ext), id = rand_().slice(0, 16), odd = opRaw_(c) ? '' : opOdd_(r.pages);
  if (odd) fail_('의견서로 보이지 않아 올리지 않았습니다(' + odd + '). 의견서가 맞으면 관리자에게 알려 주세요.', 'odd');
  return locked_(function () {
    if (opDocs_().some(function (x) { return x.orig === orig && x.size === b.length && x.co === f.co; })) fail_('같은 회사에 이름과 크기가 같은 파일이 이미 있어 올리지 않았습니다.');
    var file = opDir_().createFile(Utilities.newBlob(b, 'application/octet-stream', opName_(f, ext)));
    try {
      var n = opPut_(id, r.pages);
      ofSheet_(OP_DOC).appendRow([txt_(id), new Date(), '', txt_(c.m.no), txt_(c.m.name), txt_(f.co), txt_(f.type), txt_(f.title), txt_(f.author), txt_(f.day), txt_(f.top.join(' | ')), txt_(orig), ext, b.length, file.getId(), n]);
      var pt = ptOpinion_(c.m, id, f, b, ext, n);
    } catch (e) { file.setTrashed(true); opPut_(id, null); throw e; }
    return c.see ? { ok: true, pt: pt, id: id, item: opShow_(opFind_(id), c) } : { ok: true, pt: pt, id: id };
  });
}
// 고치기와 삭제: 관리자, 또는 검색이 허용된 회원 가운데 올린 본인
function opMine_(c, id) { if (!c.see) fail_('의견서 검색 권한이 없습니다.', 'perm'); var x = opFind_(id); if (!opOwn_(x, c)) fail_('올린 사람과 관리자만 할 수 있습니다.', 'perm'); return x; }
function opEdit_(c, r) {
  var f = opVals_(r);
  return locked_(function () {
    var x = opMine_(c, r.id), sh = ofSheet_(OP_DOC);
    sh.getRange(x.n, 3).setValue(new Date());
    if (f.co !== x.co) opDrop_(x);                              // 서식 PDF는 전 회사명을 기준으로 가렸으므로 다시 만들어야 합니다
    sh.getRange(x.n, 6, 1, 6).setValues([[f.co, f.type, f.title, f.author, f.day, f.top.join(' | ')].map(txt_)]);
    try { DriveApp.getFileById(x.file).setName(opName_(f, x.ext)); } catch (e) { console.error(e); }
    return { ok: true, item: opShow_(opFind_(r.id), c) };
  });
}
function opDel_(c, r) {
  return locked_(function () { opRemove_(opMine_(c, r.id)); return { ok: true }; });
}
// 잠근 뒤에 부릅니다. 파일은 드라이브 휴지통으로 갑니다
function opRemove_(x) {
  opPut_(x.id, null);
  try { DriveApp.getFileById(x.file).setTrashed(true); } catch (e) { } opDrop_(x);
  ofSheet_(OP_DOC).deleteRow(x.n); ptGone_(x.id);
}
// 의견서가 아닌 것이 분명한 글이면 이유를 돌려줍니다. 글자를 읽지 못한 파일은 판단할 수 없어 통과시키고 실적은 확인 대기로 둡니다(ptOpinion_)
var OP_WORDS = /의견|검토|질의|자문|회신|답변|근로|노동|노무|임금|수당|상여|인센티브|해고|징계|휴가|휴직|휴일|휴게|퇴직|정년|채용|파견|도급|산업재해|산재|안전|괴롭힘|성희롱|취업규칙|단체협약|노사|조합|사용자|판례|대법원|판결|법률|시행령|제\s*\d+\s*조/g;
function opOdd_(pages) {
  var t = (Array.isArray(pages) ? pages : []).join('').normalize('NFC').replace(/\s/g, ''), W = {}; if (!t) return '';
  if (t.length < 100) return '글이 ' + t.length + '자뿐입니다';
  (t.match(OP_WORDS) || []).forEach(function (w) { W[/^제/.test(w) ? '조' : w] = 1; });
  return Object.keys(W).length < 3 ? '노동관계 검토 내용을 찾지 못했습니다' : '';
}
// 서식 PDF: 원본 모양에서 회사명을 가린 쪽 그림 PDF. 올린 본인과 관리자의 화면(docs/opinion-copy.js)이 만들어 보냅니다. data 가 없으면 지웁니다
function opUp_(c, id) { var x = opFind_(id); if (!c.admin && !(c.m && x.by === c.m.no)) fail_('올린 사람과 관리자만 할 수 있습니다.', 'perm'); return x; }
function opDrop_(x) { if (!x.copy) return; try { DriveApp.getFileById(x.copy).setTrashed(true); } catch (e) { } ofSheet_(OP_DOC).getRange(x.n, 17).setValue(''); }
function opCopy_(c, r) {
  opUp_(c, r.id); var b = r.data ? opBytes_(r.data, 'pdf') : null;
  return locked_(function () {
    var x = opUp_(c, r.id), sh = ofSheet_(OP_DOC), f = b && opDir_().createFile(Utilities.newBlob(b, 'application/pdf', '서식PDF_' + x.id + '.pdf'));
    opDrop_(x); if (f) { sh.getRange(1, 17).setValue(OP_DOC.head[16]); sh.getRange(x.n, 17).setValue(txt_(f.getId())); }
    return { ok: true, copy: !!f };
  });
}
// 화면에 원본 모양으로 보여 줄 서식 PDF. 검색이 허용된 회원, 또는 이 의견서를 읽거나 받은 회원에게만 보냅니다. 이름 무늬는 화면(docs/opinions.js)이 쪽마다 찍습니다
function opPage_(c, r) {
  var x = c.see ? opFind_(r.id) : ptFind_(c, r.id), s = c.see ? 'own' : ptStates_(c.m, [x])[x.id];
  // 읽기가 0건이면 읽어도 기록이 남지 않으므로 기록이 없어도 보냅니다
  if (s !== 'own' && s !== 'paid' && !ptReads_(c.m)[x.id] && ptCost_(ptSet_(), x.id, c.m)[0] !== 0) fail_('먼저 「읽기」를 눌러 주세요.', 'perm'); if (!x.copy) fail_('서식 PDF가 없는 의견서입니다.');
  var o = { ok: true, data: Utilities.base64Encode(opFile_({ file: x.copy }).getBlob().getBytes()) };
  if (!opRaw_(c)) o.stamp = opWho_(c.m); return o;
}
function opWho_(m) { return { who: m.name + (m.team ? '(' + m.team + ')' : ''), at: iso_(new Date()) }; }
// 표와 각주를 읽기 전에 올린 의견서: 시스템 관리자가 열 때 화면이 원본에서 다시 읽은 글로 바꿉니다
function opRetext_(c, r) {
  if (!opRaw_(c)) fail_('시스템 관리자만 할 수 있습니다.', 'perm'); if (!Array.isArray(r.pages) || !r.pages.join('').trim()) fail_('글이 없습니다.');
  return locked_(function () { var x = opFind_(r.id), n = opPut_(x.id, r.pages); ofSheet_(OP_DOC).getRange(x.n, 16).setValue(n); return { ok: true }; });
}
function opGet_(c, r) {
  var no = '의견서 다운로드 권한이 없습니다. 업로드 실적이 있거나 관리자가 승인해야 받을 수 있습니다.', x = opDocs_().filter(function (y) { return r.id && y.id === r.id; })[0], how = c.dl ? 'dl' : x && ptMay_(c.m, x);
  if (!how) fail_(no, 'perm'); if (!x) fail_('의견서를 찾을 수 없습니다.');
  // 시스템 관리자가 아니면 다운로드 권한이 있는 회원과 올린 본인도 받은 사람과 시각을 찍은 PDF 로 받습니다
  if (!opRaw_(c)) { var o = opStamp_(c, x); o.once = how === 'ok'; if (o.once) ptSpend_(c.m, x); return o; }
  var data = Utilities.base64Encode(opFile_(x).getBlob().getBytes());
  return { ok: true, name: x.orig, data: data };
}
// 이름 찍은 PDF 의 재료. PDF 는 화면(docs/opinion-pdf.js)이 만듭니다. 검색이 허용되지 않은 회원에게는 회사명을 가립니다
// 글자를 읽지 못한 스캔본과 사진은 본문이 없어 그림을 보내고 그 위에 찍습니다. 글자도 그림도 못 쓰는 형식은 줄 수 없습니다
function opStampOk_(x) { return !!x.copy || !!x.len || /^(pdf|jpe?g|png)$/.test(x.ext); }
function opStamp_(c, x) {
  if (!opStampOk_(x)) fail_('글자를 읽지 못한 파일이라 이름을 찍은 PDF로 만들 수 없습니다. 관리자에게 문의해 주세요.', 'perm');
  var t = opTexts_()[x.id], o = { ok: true, title: c.see ? x.title : ptMask_(x.title, x.co), day: x.day, stamp: opWho_(c.m) };
  if (x.copy) try { o.data = Utilities.base64Encode(opFile_({ file: x.copy }).getBlob().getBytes()); o.ext = 'pdf'; return o; } catch (e) { console.error(e); }      // 서식 PDF가 있으면 모양 그대로. 회사명은 만들 때 가렸습니다
  if (t) o.pages = c.see ? t : t.map(function (y) { return ptMask_(y, x.co, true); });
  else { o.ext = x.ext; o.data = Utilities.base64Encode(opFile_(x).getBlob().getBytes()); }
  return o;
}
function opFile_(x) {
  var f = null; try { f = DriveApp.getFileById(x.file); } catch (e) { }
  if (!f || f.isTrashed()) fail_('드라이브에서 파일을 찾을 수 없습니다.');
  return f;
}
function opName_(f, ext) { return [f.co, f.title, f.day].filter(String).join('_').replace(/[\\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 180) + '.' + ext; }

/* ---------- 드라이브 폴더와 검색용 본문 ---------- */
function opDir_() {
  var p = props_(), id = p.getProperty('OP_DIR');
  if (id) try { var o = DriveApp.getFolderById(id); if (!o.isTrashed()) return o; } catch (e) { }
  var d = DriveApp.createFolder(OP_DIR); p.setProperty('OP_DIR', d.getId()); return d;
}
function opTextFile_() { var id = props_().getProperty('OP_TEXT'); return id ? DriveApp.getFileById(id) : null; }
function opTexts_() { var f = opTextFile_(); return f ? JSON.parse(f.getBlob().getDataAsString('UTF-8') || '{}') : {}; }
// 쪽별 글을 넣고(pages 가 null 이면 빼고) 글자 수를 돌려줍니다
function opPut_(id, pages) {
  var f = opTextFile_(), all = opTexts_(), n = 0, sum = 0;
  if (!pages && !all[id]) return 0;
  delete all[id];
  if (pages) {
    var a = (Array.isArray(pages) ? pages : []).slice(0, 2000).map(function (s) { s = String(s).slice(0, OP_ONE - n); n += s.length; return s; });
    if (n) all[id] = a; else if (!f) return 0;
  }
  Object.keys(all).forEach(function (k) { all[k].forEach(function (s) { sum += s.length; }); });
  if (pages && sum > OP_ALL) fail_('검색용 본문을 더 담을 수 없습니다. 관리자에게 알려 주세요.');
  if (f) f.setContent(JSON.stringify(all));
  else props_().setProperty('OP_TEXT', opDir_().createFile(Utilities.newBlob(JSON.stringify(all), 'application/json', OP_TEXT)).getId());
  return n;
}
// 확장자와 파일 앞부분이 맞는지 봅니다
function opBytes_(data, ext) {
  var KIND = { pdf: ['25504446'], hwp: ['d0cf11e0', '48575020'], hwpx: ['504b0304'], docx: ['504b0304'], doc: ['d0cf11e0'], jpg: ['ffd8ff'], jpeg: ['ffd8ff'], png: ['89504e47'], txt: [''] }, b;
  if (!KIND.hasOwnProperty(ext)) fail_('올릴 수 없는 파일 형식입니다.');
  data = String(data || ''); if (data.length > Math.ceil(OP_MAX / 3) * 4 + 4) fail_('파일이 20MB를 넘습니다.');
  try { b = Utilities.base64Decode(data); } catch (e) { fail_('파일을 읽지 못했습니다.'); }
  if (!b.length) fail_('빈 파일입니다.');
  var h = hex_(b.slice(0, 8)); if (!KIND[ext].some(function (k) { return h.indexOf(k) === 0; })) fail_('파일 내용이 확장자(' + ext + ')와 맞지 않습니다. 암호가 걸렸거나 손상된 파일일 수 있습니다.');
  return b;
}
