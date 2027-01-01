/**
 * 자문업무 도우미: 채팅(1:1 대화, 단체 채팅방과 초대, 파일)
 *
 * 회원 저장소(Code.gs)와 같은 Apps Script 프로젝트에서 돕니다. 권한 목록은 appsscript.json 에 있어야 합니다(README.md).
 *
 *  - 메시지는 노무사님 Firebase 프로젝트의 실시간 데이터베이스에, 파일은 노무사님 드라이브의 비공개 폴더에 둡니다.
 *  - 누구인지는 로그인 표(member_)로 확인한 뒤, 그 브라우저의 Firebase 번호에 회원을 이어 줍니다(sess). 화면에서 보낸 이름은 믿지 않습니다.
 *  - 방 만들기, 초대, 나가기, 파일은 이 코드만 할 수 있습니다. 글 쓰기와 읽기는 브라우저가 바로 하고, 아래 규칙(chRules_)이 그 방에 있는 사람인지 가립니다.
 *  - 1개월이 지난 메시지와 파일은 chatDaily 가 날마다 지웁니다.
 */
// ▼ Firebase 콘솔의 「프로젝트 설정 > 내 앱」에 나오는 apiKey 와 databaseURL
var FIREBASE_KEY = '여기에_apiKey';
var FIREBASE_DB = '여기에_databaseURL';

var CH_MONTHS = 1;                                             // 대화 보관 기간(개월)
var CH_HOURS = 12;                                             // 로그인을 한 번 확인하면 이 시간 동안 채팅을 씁니다. 화면이 끝나기 전에 다시 확인받습니다
var CH_FILE = 20 * 1024 * 1024, CH_PEOPLE = 50;                // 파일 하나의 크기, 한 방의 사람 수

/** 처음 한 번 편집기에서 실행합니다. 규칙을 넣고, 파일 폴더와 날마다 지우는 예약을 만듭니다. 다시 실행해도 대화는 그대로 있습니다. */
function setupChat() {
  if (chUnset_()) throw new Error('FIREBASE_KEY와 FIREBASE_DB를 먼저 적어 주세요.');
  chCall_('put', '/.settings/rules', chRules_());
  chDir_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'chatDaily') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('chatDaily').timeBased().everyDays(1).atHour(4).inTimezone('Asia/Seoul').create();
  chatDaily();
  Logger.log('채팅이 준비되었습니다. 「배포 > 배포 관리 > 연필 > 새 버전」으로 다시 배포해 주세요.');
}

function chat_(r) {
  var m = member_(r.token);                                    // 이 줄보다 앞에서는 아무 자료도 읽지 않습니다
  if (chUnset_()) fail_('채팅 저장소 설정이 아직 끝나지 않았습니다.', 'unset');
  pmNeed_(m, 'chat', r);                                       // 관리자가 막은 기능(Perm.gs)
  switch (r.act) {
    case 'cfg': return { ok: true, key: FIREBASE_KEY, db: FIREBASE_DB };
    case 'open': return chOpen_(m, r);
    case 'room': return chRoom_(m, r);
    case 'invite': return chInvite_(m, r);
    case 'quit': return chQuit_(m, r);
    case 'put': return chPut_(m, r);
    case 'get': return chGet_(m, r);
    default: fail_('알 수 없는 요청입니다.');
  }
}

/* ---------- 들어오기 ---------- */
function chOpen_(m, r) {
  var u = chUid_(r.idt), me = chKey_(m.no), until = Date.now() + CH_HOURS * 3600000, up = {}, p = {}, lv = typeof ptLvs_ === 'function' ? ptLvs_() : function () { return 1; };
  // 채팅할 수 있는 회원의 이름, 직책, 소속팀, 레벨. 회원 시트가 기준이라 들어올 때마다 통째로 다시 적습니다
  rows_().map(view_).filter(usable_).filter(pmChat_()).forEach(function (x) { p[chKey_(x.no)] = { n: x.name, r: title_(x), t: x.team, v: lv(x.no) }; });
  up['sess/' + u] = { m: me, n: m.name, x: until }; up.people = p;
  chCall_('patch', '/', up);
  return { ok: true, me: me, until: until, months: CH_MONTHS, max: CH_FILE };
}
// 브라우저가 받은 Firebase 로그인 표를 구글에 물어 확인합니다
function chUid_(idt) {
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(FIREBASE_KEY), { method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: String(idt || '') }), muteHttpExceptions: true });
  var o = {}; try { o = JSON.parse(res.getContentText()); } catch (e) { }
  var u = res.getResponseCode() === 200 && o.users && o.users[0] && o.users[0].localId;
  if (!u || !/^[\w-]+$/.test(u)) fail_('채팅에 연결하지 못했습니다. 새로 고친 뒤 다시 해 주세요.');
  return u;
}

/* ---------- 방 ---------- */
function chRoom_(m, r) {
  var me = chKey_(m.no), to = chPeople_(r.to, me), now = Date.now(), up = {}, id, name = clean_(r.name, 40);
  if (!to.length) fail_('대화할 사람을 선택해 주세요.');
  return locked_(function () {
    if (r.group !== true) {
      if (to.length !== 1) fail_('1:1 대화는 한 사람만 선택할 수 있습니다.');
      id = 'd' + sign_('chat-room:' + [me, to[0].k].sort().join()).slice(0, 24);      // 두 사람의 방은 늘 하나
      if (chCall_('get', '/rooms/' + id)) return { ok: true, id: id };
      up['rooms/' + id] = { t: 'd', by: me, at: now, m: chIn_([me, to[0].k], now) };
    } else {
      if (!name) fail_('채팅방 이름을 적어 주세요.');
      if (to.length + 1 > CH_PEOPLE) fail_('한 방에는 ' + CH_PEOPLE + '명까지 들어갈 수 있습니다.');
      id = 'g' + rand_().slice(0, 24);
      up['rooms/' + id] = { t: 'g', n: name, by: me, at: now, m: chIn_([me].concat(to.map(function (x) { return x.k; })), now) };
      chNote_(up, id, now, m.name + ' 님이 ' + to.map(function (x) { return x.n; }).join(', ') + ' 님을 초대했습니다.');
    }
    [me].concat(to.map(function (x) { return x.k; })).forEach(function (k) { up['mine/' + k + '/' + id] = now; });
    chCall_('patch', '/', up);
    return { ok: true, id: id };
  });
}
function chInvite_(m, r) {
  var me = chKey_(m.no);
  return locked_(function () {
    var room = chMine_(r.id, me), now = Date.now(), up = {};
    if (room.t !== 'g') fail_('1:1 대화에는 초대할 수 없습니다. 단체 채팅방을 만들어 주세요.');
    var to = chPeople_(r.to, me).filter(function (x) { return !room.m[x.k]; });
    if (!to.length) fail_('초대할 사람을 선택해 주세요.');
    if (Object.keys(room.m).length + to.length > CH_PEOPLE) fail_('한 방에는 ' + CH_PEOPLE + '명까지 들어갈 수 있습니다.');
    to.forEach(function (x) { up['rooms/' + r.id + '/m/' + x.k] = now; up['mine/' + x.k + '/' + r.id] = now; });   // 들어온 때부터의 대화만 보입니다
    chNote_(up, r.id, now, m.name + ' 님이 ' + to.map(function (x) { return x.n; }).join(', ') + ' 님을 초대했습니다.');
    chCall_('patch', '/', up);
    return { ok: true };
  });
}
function chQuit_(m, r) {
  var me = chKey_(m.no);
  return locked_(function () {
    var room = chMine_(r.id, me);
    if (room.t !== 'g') { chCall_('patch', '/rooms/' + r.id + '/m', JSON.parse('{"' + me + '": {".sv": "timestamp"}}')); return { ok: true }; }   // 1:1 은 들어온 시각만 새로 적어 그 전의 대화를 못 보게 함
    chLeave_(r.id, room, me, m.name);
    return { ok: true };
  });
}
function chLeave_(id, room, k, name) {
  var up = {}, left = Object.keys(room.m).filter(function (x) { return x !== k; });
  up['mine/' + k + '/' + id] = null;
  if (!left.length) { chWipe_(id, null); ['rooms', 'last', 'seen', 'msgs', 'files'].forEach(function (x) { up[x + '/' + id] = null; }); }
  else { up['rooms/' + id + '/m/' + k] = null; up['seen/' + id + '/' + k] = null; chNote_(up, id, Date.now(), name + ' 님이 나갔습니다.'); }
  chCall_('patch', '/', up);
}
function chMine_(id, me) {
  id = String(id || '');
  var room = /^[dg][0-9a-f]{24}$/.test(id) ? chCall_('get', '/rooms/' + id) : null;
  if (!room || !room.m || !room.m[me]) fail_('이 대화방에 들어 있지 않습니다.');
  return room;
}
function chPeople_(a, me) {
  var want = (Array.isArray(a) ? a : []).map(String);
  return rows_().map(view_).filter(usable_).filter(pmChat_()).map(function (x) { return { k: chKey_(x.no), n: x.name }; }).filter(function (x) { return x.k !== me && want.indexOf(x.k) >= 0; });
}
function chIn_(ks, now) { var o = {}; ks.forEach(function (k) { o[k] = now; }); return o; }
function chNote_(up, id, now, text) { up['msgs/' + id + '/' + chMid_(now)] = { m: '-', n: '', at: now, x: text.slice(0, 2000) }; up['last/' + id] = now; }
function chMid_(now) { return 's' + now.toString(36) + rand_().slice(0, 10); }

/* ---------- 파일 ---------- */
function chPut_(m, r) {
  var me = chKey_(m.no), name = clean_(r.name, 200).replace(/[\\\/:*?"<>|]/g, '_'), bytes;
  chMine_(r.id, me);
  if (!name) fail_('파일 이름을 알 수 없습니다.');
  try { bytes = Utilities.base64Decode(String(r.data || '')); } catch (e) { fail_('파일을 읽지 못했습니다.'); }
  if (!bytes.length) fail_('빈 파일은 올릴 수 없습니다.');
  if (bytes.length > CH_FILE) fail_('파일은 20MB까지 올릴 수 있습니다.');
  var f = chDir_().createFile(Utilities.newBlob(bytes, 'application/octet-stream', name));
  try {
    return locked_(function () {
      chMine_(r.id, me);                                       // 올리는 사이 방에서 나갔으면 넣지 않습니다
      var now = Date.now(), id = chMid_(now), up = {};
      up['files/' + r.id + '/' + id] = { id: f.getId(), at: now };
      up['msgs/' + r.id + '/' + id] = { m: me, n: m.name, at: now, f: { n: name, s: bytes.length } };
      up['last/' + r.id] = now; up['seen/' + r.id + '/' + me] = now;
      chCall_('patch', '/', up);
      return { ok: true };
    });
  } catch (e) { chDrop_(f.getId()); throw e; }
}
function chGet_(m, r) {
  var me = chKey_(m.no), room = chMine_(r.id, me), mid = String(r.mid || '');
  if (!/^s[0-9a-z]+$/.test(mid)) fail_('파일을 찾을 수 없습니다.');
  var g = chCall_('get', '/files/' + r.id + '/' + mid), x = g && g.at >= room.m[me] && g.at > chCut_() ? chCall_('get', '/msgs/' + r.id + '/' + mid) : null, f = null;
  if (x) try { f = DriveApp.getFileById(g.id); } catch (e) { }
  if (!f) fail_('파일을 찾을 수 없습니다. 보관 기간이 지났을 수 있습니다.');
  return { ok: true, name: x.f.n, data: Utilities.base64Encode(f.getBlob().getBytes()) };
}

/* ---------- 지우기 ---------- */
function chCut_() { var d = new Date(); var day = d.getDate(); d.setMonth(d.getMonth() - CH_MONTHS); if (d.getDate() !== day) d.setDate(0); return d.getTime(); }
/** 날마다 새벽에 저절로 돕니다. 보관 기간이 지난 메시지와 파일, 끝난 접속을 지웁니다. */
function chatDaily() {
  if (chUnset_()) return;
  var cut = chCut_(), up = {}, now = Date.now();
  Object.keys(Object.assign({}, chCall_('get', '/msgs', null, 'shallow=true'), chCall_('get', '/files', null, 'shallow=true'))).forEach(function (id) { chWipe_(id, cut); });
  var s = chCall_('get', '/sess') || {}; Object.keys(s).forEach(function (u) { if (!(s[u].x > now)) up['sess/' + u] = null; });
  if (Object.keys(up).length) chCall_('patch', '/', up);
}
// 방 하나에서 cut 까지의 메시지와 파일을 지웁니다. cut 이 없으면 모두 지웁니다
function chWipe_(id, cut) {
  var q = cut == null ? '' : 'orderBy=%22at%22&endAt=' + cut, files = chCall_('get', '/files/' + id, null, q) || {}, up = {};
  Object.keys(files).forEach(function (k) { if (chDrop_(files[k].id)) up['files/' + id + '/' + k] = null; });         // 드라이브에서 지우지 못한 파일은 다음 날 다시 지웁니다
  Object.keys(chCall_('get', '/msgs/' + id, null, q) || {}).forEach(function (k) { up['msgs/' + id + '/' + k] = null; });
  if (Object.keys(up).length) chCall_('patch', '/', up);
}
// 휴지통을 거치지 않고 바로 지웁니다
function chDrop_(fid) {
  try { Drive.Files.remove(fid); return true; } catch (e) {
    if (/not found/i.test(String(e && e.message))) return true;
    console.error(e && e.stack || e); return false;
  }
}
// 탈퇴·삭제(gone)·정지·비밀번호 변경 때 Code.gs 가 부릅니다. 열려 있는 채팅을 바로 끊습니다
function chatOut_(m, gone) {
  if (chUnset_()) return;
  try {
    var k = chKey_(m.no), up = {}, s = chCall_('get', '/sess', null, 'orderBy=%22m%22&equalTo=%22' + k + '%22') || {};
    Object.keys(s).forEach(function (u) { up['sess/' + u] = null; });
    up['on/' + k] = null; up['people/' + k] = null;
    chCall_('patch', '/', up);
    if (gone) Object.keys(chCall_('get', '/mine/' + k) || {}).forEach(function (id) { var room = chCall_('get', '/rooms/' + id); if (room && room.m && room.m[k]) chLeave_(id, room, k, m.name); });
  } catch (e) { console.error(e && e.stack || e); }
}

/* ---------- 도우미 ---------- */
function chUnset_() { return FIREBASE_KEY.indexOf('여기에_') === 0 || FIREBASE_DB.indexOf('여기에_') === 0; }
function chKey_(no) { return sign_('chat:' + no).slice(0, 20); }  // 회원번호 대신 쓰는 채팅용 번호
function chDir_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('CHAT_DIR');
  if (id) try { return DriveApp.getFolderById(id); } catch (e) { }
  var d = DriveApp.createFolder('자문업무 도우미 채팅 파일'); p.setProperty('CHAT_DIR', d.getId()); return d;
}
// 노무사님 구글 계정(이 스크립트의 주인)으로 데이터베이스에 묻습니다. 이 요청에는 아래 규칙이 걸리지 않습니다
function chCall_(how, path, body, q) {
  var o = { method: how, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  if (body != null) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  var b = FIREBASE_DB.replace(/\/+$/, '').split('?'), res = UrlFetchApp.fetch(b[0] + (path === '/' ? '/' : path) + '.json' + (q || b[1] ? '?' + [b[1], q].filter(Boolean).join('&') : ''), o);
  if (res.getResponseCode() !== 200) throw new Error('Firebase ' + res.getResponseCode() + ' ' + path + ' ' + res.getContentText().slice(0, 200));
  return JSON.parse(res.getContentText());
}
function chRules_() {
  var on = "root.child('sess').child(auth.uid).child('x').val() > now", me = "root.child('sess').child(auth.uid).child('m').val()",
    ok = 'auth != null && ' + on, member = ok + " && root.child('rooms').child($r).child('m').child(" + me + ').exists()';
  return { rules: { '.read': false, '.write': false,
    sess: { '.indexOn': 'm' },
    people: { '.read': ok },
    on: { '.read': ok, $m: { $c: { '.write': 'auth != null && $m === ' + me + ' && (!newData.exists() || ' + on + ')', '.validate': 'newData.val() === now' } } },
    mine: { $m: { '.read': ok + ' && $m === ' + me } },
    rooms: { $r: { '.read': member } },
    last: { $r: { '.read': member, '.write': member + ' && newData.exists()', '.validate': 'newData.val() === now' } },
    seen: { $r: { '.read': member, $m: { '.write': member + ' && $m === ' + me + ' && newData.exists()', '.validate': 'newData.val() === now' } } },
    files: { $r: { '.indexOn': 'at' } },
    msgs: { $r: { '.indexOn': 'at',
      // 들어온 시각을 시작점으로 물을 때만 읽힙니다. 그래서 초대받기 전의 대화는 볼 수 없습니다(크기 비교 >= 는 에뮬레이터에서 늘 거절되어 === 로 씀)
      '.read': member + " && query.orderByChild === 'at' && query.startAt === root.child('rooms').child($r).child('m').child(" + me + ').val()',
      $k: { '.write': member + ' && !data.exists() && newData.exists()',
        '.validate': "newData.hasChildren(['m', 'n', 'at']) && (newData.hasChild('x') || newData.hasChild('l'))",
        m: { '.validate': 'newData.val() === ' + me },
        n: { '.validate': "newData.val() === root.child('sess').child(auth.uid).child('n').val()" },
        at: { '.validate': 'newData.val() === now' },
        x: { '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 2000' },
        l: { '.validate': "newData.hasChildren(['t', 'u'])",
          t: { '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 200' },
          s: { '.validate': 'newData.isString() && newData.val().length <= 200' },
          u: { '.validate': 'newData.isString() && newData.val().length <= 500' }, $o: { '.validate': false } },
        $o: { '.validate': false } } } } } };
}
