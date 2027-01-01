/**
 * 노동위원회 사례 검색기: 이용 기록 저장소 (구글 시트 + Apps Script)
 *
 * 이 코드는 구글 시트의 「확장 프로그램 > Apps Script」에 붙여 넣고 웹 앱으로 배포합니다.
 * 설정 순서는 같은 폴더의 README.md에 있습니다.
 *
 * 저장하는 것
 *  - 「접속기록」 시트: 접속(페이지를 연 탭) 한 건마다 한 줄. 방문자 번호, 이름(입력한 경우), 시작·마지막 확인 시각, 체류 시간, 기기, 이용한 탭
 *  - 「이용기록」 시트: 검색어, 탭 이동, 법령 열람, 필터 선택 같은 행동 한 건마다 한 줄
 *  - 「접속관리」 시트: 관리자가 차단·허용한 방문자 번호와 이름, 승인 요청
 *  - 현재 접속자는 시트가 아니라 Apps Script 캐시에 잠시(최대 6시간) 둡니다.
 * IP 주소는 받지도 저장하지도 않습니다.
 */

// ▼ 관리자 비밀번호. 사이트 오른쪽 아래 「시스템 관리」에 넣는 비밀번호와 같게 적어 주세요.
//   이 코드는 노무사님 구글 계정 안에만 있어 바깥에서 보이지 않습니다.
var ADMIN_PASSWORD = '여기에_관리자_비밀번호';

var SESS = '접속기록', EVT = '이용기록';
var SESS_HEAD = ['세션ID', '방문자번호', '이름', '접속 시작', '마지막 확인', '체류(분)', '기기', '잠금 해제', '이용한 탭', '탭별 이용 시간(분)'];
var EVT_HEAD = ['시각', '세션ID', '방문자번호', '이름', '종류', '내용', '탭'];
var ACL = '접속관리', ACL_HEAD = ['방문자번호', '상태', '이름', '바뀐 시각'];   // 상태: 차단, 허용, 대기, 빈칸(기본)
var ACL_KEY = 'acl', MODE_KEY = 'ACCESS_MODE';   // 접속 방식: open(차단한 사람만 막음), approve(허용한 사람만 들어옴)
var MAX_WAIT = 200;                               // 처리하지 않은 승인 요청을 쌓아 둘 최대 건수
var LIVE_KEY = 'live', LIVE_MS = 3 * 60 * 1000;   // 3분 안에 신호가 온 탭을 「접속 중」으로 봄
var TZ = 'Asia/Seoul';

function doPost(e) {
  var req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out({ ok: false, error: 'bad json' }); }
  try {
    switch (req.t) {
      case 'start': return out(start_(req));
      case 'ping': return out(ping_(req, false));
      case 'end': return out(ping_(req, true));
      case 'gate': return out({ ok: true, g: gate_(req.vid) });
      case 'request': return out(request_(req));
      case 'admin': return out(admin_(req));
      case 'acl': return out(aclAdmin_(req));
      default: return out({ ok: false, error: 'unknown' });
    }
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return out({ ok: true, msg: '이용 기록 저장소가 동작 중입니다.' });
}

/* ---------- 기록 ---------- */
function start_(r) {
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var sh = sheet_(SESS, SESS_HEAD), now = new Date();
    sh.appendRow([s_(r.sid, 40), txt_(r.vid), s_(r.name, 40), now, now, 0, s_(r.dev, 80), r.unlocked ? 'Y' : '', s_(r.tab, 20), tt_(r.tt)]);
    var row = sh.getLastRow();
    addEvents_(r, now);
    setLive_(r, now, false);
    return { ok: true, row: row, g: gate_(r.vid) };
  } finally { lock.releaseLock(); }
}

function ping_(r, ended) {
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var sh = sheet_(SESS, SESS_HEAD), now = new Date(), row = Number(r.row) || 0;
    if (row >= 2 && row <= sh.getLastRow() && sh.getRange(row, 1).getValue() === r.sid) {
      var startAt = sh.getRange(row, 4).getValue();
      var mins = startAt instanceof Date ? Math.round((now - startAt) / 6000) / 10 : '';
      var tabs = String(sh.getRange(row, 9).getValue() || '');
      if (r.tab && tabs.split(', ').indexOf(String(r.tab)) < 0) tabs = tabs ? tabs + ', ' + s_(r.tab, 20) : s_(r.tab, 20);
      sh.getRange(row, 3).setValue(s_(r.name, 40) || sh.getRange(row, 3).getValue());
      sh.getRange(row, 5, 1, 6).setValues([[now, mins, s_(r.dev, 80), r.unlocked ? 'Y' : sh.getRange(row, 8).getValue(), tabs, tt_(r.tt) || sh.getRange(row, 10).getValue()]]);
    }
    addEvents_(r, now);
    setLive_(r, now, ended);
    return { ok: true, g: gate_(r.vid) };
  } finally { lock.releaseLock(); }
}

function addEvents_(r, now) {
  var ev = Array.isArray(r.ev) ? r.ev.slice(0, 50) : [];
  if (!ev.length) return;
  var rows = ev.map(function (x) {
    var at = x && x.at ? new Date(x.at) : now;
    if (isNaN(at) || Math.abs(at - now) > 24 * 3600 * 1000) at = now;
    return [at, s_(r.sid, 40), txt_(r.vid), s_(r.name, 40), s_(x.k, 20), s_(x.v, 200), s_(x.tab, 20)];
  });
  var sh = sheet_(EVT, EVT_HEAD);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function setLive_(r, now, ended) {
  var c = CacheService.getScriptCache();
  var m = {}; try { m = JSON.parse(c.get(LIVE_KEY) || '{}'); } catch (e) {}
  var t = now.getTime();
  Object.keys(m).forEach(function (k) { if (t - m[k].last > LIVE_MS) delete m[k]; });
  var sid = s_(r.sid, 40);
  if (ended) delete m[sid];
  else if (sid) {
    var p = m[sid] || { start: t };
    p.last = t; p.vid = s_(r.vid, 20); p.name = s_(r.name, 40); p.dev = s_(r.dev, 80);
    p.tab = s_(r.tab, 20); p.unlocked = !!r.unlocked;
    m[sid] = p;
  }
  c.put(LIVE_KEY, JSON.stringify(m), 21600);
}

/* ---------- 접속 차단·허용 ---------- */
// ok: 들어올 수 있음, blocked: 차단됨, need: 승인 요청이 필요함, wait: 승인을 기다리는 중
function gate_(vid) {
  var a = acl_(), st = a.m[vid_(vid)];
  if (st === '차단') return 'blocked';
  if (a.mode !== 'approve' || st === '허용') return 'ok';
  return st === '대기' ? 'wait' : 'need';
}

// 접속할 때마다 시트를 읽지 않도록 5분 동안 캐시에 둡니다(관리자 화면에서 바꾸면 바로 새로 읽음).
function acl_() {
  var c = CacheService.getScriptCache();
  try { var v = JSON.parse(c.get(ACL_KEY)); if (v && v.m) return v; } catch (e) {}
  var a = { mode: mode_(), m: {} };
  aclRows_().forEach(function (x) { if (x.vid && x.st) a.m[x.vid] = x.st; });
  try { c.put(ACL_KEY, JSON.stringify(a), 300); } catch (e) {}
  return a;
}
function mode_() { return PropertiesService.getScriptProperties().getProperty(MODE_KEY) === 'approve' ? 'approve' : 'open'; }

function aclRows_() {
  var sh = sheet_(ACL, ACL_HEAD), last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, ACL_HEAD.length).getValues().map(function (x, i) {
    return { n: i + 2, vid: vid_(x[0]), st: String(x[1] || '').trim(), name: String(x[2] || ''), at: x[3] instanceof Date ? iso_(x[3].getTime()) : '' };
  });
}

// 있으면 고치고 없으면 새 줄로 적습니다. name을 주지 않으면 적혀 있던 이름을 둡니다.
function aclSet_(rows, vid, st, name) {
  var sh = sheet_(ACL, ACL_HEAD), hit = rows.filter(function (x) { return x.vid === vid; })[0];
  var nm = name == null ? (hit ? s_(hit.name, 40) : '') : s_(name, 40);
  var v = [txt_(vid), st, nm, new Date()];
  if (hit) sh.getRange(hit.n, 1, 1, v.length).setValues([v]); else sh.appendRow(v);
}

function aclLocked_(fn) {
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try { var v = fn(); SpreadsheetApp.flush(); CacheService.getScriptCache().remove(ACL_KEY); return v; } finally { lock.releaseLock(); }
}

// 이용자가 보내는 승인 요청. 승인제일 때만 받고, 이미 차단·허용된 번호는 바꾸지 않습니다.
function request_(r) {
  var vid = vid_(r.vid), name = s_(r.name, 30);
  if (!vid || !name) return { ok: false, error: '이름을 적어 주세요.' };
  return aclLocked_(function () {
    var rows = aclRows_(), hit = rows.filter(function (x) { return x.vid === vid; })[0];
    if (mode_() === 'approve' && !(hit && (hit.st === '차단' || hit.st === '허용'))) {
      if (!hit && rows.filter(function (x) { return x.st === '대기'; }).length >= MAX_WAIT) return { ok: false, error: '지금은 요청이 많아 더 받을 수 없습니다.' };
      aclSet_(rows, vid, '대기', name);
    }
    CacheService.getScriptCache().remove(ACL_KEY);
    return { ok: true, g: gate_(vid) };
  });
}

function aclAdmin_(r) {
  var bad = auth_(r); if (bad) return bad;
  if (r.act === 'set') {
    var vid = vid_(r.vid), st = String(r.st || '');
    if (!vid) return { ok: false, error: '방문자 번호는 숫자와 A~F로 된 6자리입니다.' };
    if (['차단', '허용', '대기', ''].indexOf(st) < 0) return { ok: false, error: '알 수 없는 상태입니다.' };
    aclLocked_(function () { aclSet_(aclRows_(), vid, st, r.name); });
  } else if (r.act === 'mode') {
    var to = r.mode === 'approve' ? 'approve' : 'open';
    aclLocked_(function () {
      if (to === 'approve') {
        // 켜는 순간 관리자와 (고른 경우) 지금까지 비밀번호로 들어온 브라우저가 막히지 않게 먼저 허용합니다.
        var add = {}, rows = aclRows_(), known = {};
        rows.forEach(function (x) { known[x.vid] = x.st; });
        if (vid_(r.self)) add[vid_(r.self)] = 1;
        if (r.keep) tail_(SESS, SESS_HEAD, 20000).forEach(function (x) { var v = vid_(x[1]); if (v && x[7] === 'Y') add[v] = 1; });
        Object.keys(add).forEach(function (v) { if (known[v] !== '차단' && known[v] !== '허용') aclSet_(rows, v, '허용'); });
      }
      PropertiesService.getScriptProperties().setProperty(MODE_KEY, to);
    });
  } else if (r.act !== 'list') return { ok: false, error: '알 수 없는 요청입니다.' };
  return { ok: true, mode: mode_(), items: aclRows_().filter(function (x) { return x.vid; }).map(function (x) { return { vid: x.vid, st: x.st, name: x.name, at: x.at }; }) };
}

/* ---------- 관리자 조회 ---------- */
function auth_(r) {
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.indexOf('여기에_') === 0) return { ok: false, error: 'Code.gs의 ADMIN_PASSWORD를 먼저 적어 주세요.' };
  if (String(r.pw || '') !== ADMIN_PASSWORD) { Utilities.sleep(800); return { ok: false, error: 'auth' }; }
  return null;
}

function admin_(r) {
  var bad = auth_(r); if (bad) return bad;
  var now = Date.now(), days = Math.min(Math.max(Number(r.days) || 30, 1), 365);
  var since = now - days * 86400000;

  // 현재 접속자
  var m = {}; try { m = JSON.parse(CacheService.getScriptCache().get(LIVE_KEY) || '{}'); } catch (e) {}
  var live = Object.keys(m).map(function (k) { var p = m[k]; p.sid = k; return p; })
    .filter(function (p) { return now - p.last <= LIVE_MS; })
    .sort(function (a, b) { return a.start - b.start; })
    .map(function (p) { return { vid: p.vid, name: p.name, dev: p.dev, tab: p.tab, unlocked: p.unlocked, start: iso_(p.start), last: iso_(p.last), mins: Math.round((p.last - p.start) / 6000) / 10 }; });

  // 최근 접속 기록 (마지막 3,000줄에서)
  var ss = tail_(SESS, SESS_HEAD, 3000);
  var sessions = [], people = {}, tabMins = {};
  ss.forEach(function (x) {
    var st = x[3] instanceof Date ? x[3].getTime() : 0;
    if (st < since) return;
    var vid = vid_(x[1]) || String(x[1]), who = x[2] || ('방문자 ' + vid);
    var pp = people[who] || (people[who] = { who: who, vid: vid, unlocked: false, visits: 0, mins: 0, last: 0, dev: x[6], tabMins: {} });
    if (x[7] === 'Y') pp.unlocked = true;
    pp.visits++; pp.mins += Number(x[5]) || 0; if (st > pp.last) { pp.last = st; pp.dev = x[6]; }
    var tm = parseTt_(x[9]);
    Object.keys(tm).forEach(function (k) { pp.tabMins[k] = (pp.tabMins[k] || 0) + tm[k]; tabMins[k] = (tabMins[k] || 0) + tm[k]; });
    sessions.push({ vid: x[1], name: x[2], start: iso_(st), last: x[4] instanceof Date ? iso_(x[4].getTime()) : '', mins: Number(x[5]) || 0, dev: x[6], unlocked: x[7] === 'Y', tabs: x[8], tabTime: x[9] || '' });
  });
  sessions.reverse();
  var peopleArr = Object.keys(people).map(function (k) {
      var p = people[k]; p.mins = Math.round(p.mins * 10) / 10; p.last = iso_(p.last);
      p.topTabs = Object.keys(p.tabMins).sort(function (a, b) { return p.tabMins[b] - p.tabMins[a]; }).slice(0, 3).map(function (t) { return t + ' ' + p.tabMins[t] + '분'; }).join(', ');
      delete p.tabMins; return p;
    })
    .sort(function (a, b) { return b.visits - a.visits; });

  // 검색어·이용 내역 (마지막 10,000줄에서)
  var es = tail_(EVT, EVT_HEAD, 10000);
  var terms = {}, kinds = {}, recent = [];
  es.forEach(function (x) {
    var at = x[0] instanceof Date ? x[0].getTime() : 0;
    if (at < since) return;
    var k = String(x[4] || ''), v = String(x[5] || '');
    kinds[k] = (kinds[k] || 0) + 1;
    if (/^검색/.test(k) && v) {
      var key = k + '\u0001' + v.toLowerCase();
      var t = terms[key] || (terms[key] = { kind: k, term: v, n: 0, who: {} });
      t.n++; t.who[x[3] || ('방문자 ' + x[2])] = 1;
    }
    recent.push({ at: iso_(at), vid: x[2], name: x[3], k: k, v: v, tab: x[6] });
  });
  var termArr = Object.keys(terms).map(function (k) { var t = terms[k]; return { kind: t.kind, term: t.term, n: t.n, people: Object.keys(t.who).length }; })
    .sort(function (a, b) { return b.n - a.n || b.people - a.people; }).slice(0, 100);

  return { ok: true, days: days, live: live, sessions: sessions.slice(0, 200), people: peopleArr.slice(0, 100), terms: termArr, kinds: kinds, tabMins: tabMins, recent: recent.reverse().slice(0, 300) };
}

/* ---------- 도우미 ---------- */
// 방문자 번호(16진수 6자리)가 026615처럼 숫자로만 되면 시트가 숫자로 바꿔 앞의 0을 지우므로 글자로 저장
// 시트가 숫자로 바꾼 번호는 앞의 0을 되살리고, 방문자 번호 모양이 아니면 빈 값
function vid_(v) { var t = typeof v === 'number' ? ('00000' + v).slice(-6) : String(v == null ? '' : v).trim().toUpperCase(); return /^[0-9A-F]{6}$/.test(t) ? t : ''; }
function txt_(v) { var t = s_(v, 20); return t && t[0] !== "'" ? "'" + t : t; }
// 탭별 이용 시간(초) {탭 이름: 초} → "노동관계법령 12, 노동위원회 사례검색기 3" (분)
function tt_(o) {
  if (!o || typeof o !== 'object') return '';
  return Object.keys(o).slice(0, 10).map(function (k) { return [s_(k, 20), Math.round((Number(o[k]) || 0) / 60)]; })
    .filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; })
    .map(function (x) { return x[0] + ' ' + x[1]; }).join(', ');
}
function parseTt_(v) {
  var m = {}; String(v || '').split(', ').forEach(function (p) { var i = p.lastIndexOf(' '); if (i > 0) m[p.slice(0, i)] = Number(p.slice(i + 1)) || 0; });
  return m;
}

// 처음 한 번 실행: 기록용 시트를 만들고 권한을 허용합니다(시트에 붙인 스크립트가 아니어도 됩니다).
function setup() {
  sheet_(SESS, SESS_HEAD); sheet_(EVT, EVT_HEAD); sheet_(ACL, ACL_HEAD);
  Logger.log('기록 시트: ' + book_().getUrl());
}

function book_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  ss = SpreadsheetApp.create('자문업무 도우미 이용 기록');
  props.setProperty('SHEET_ID', ss.getId());
  return ss;
}
function sheet_(name, head) {
  var ss = book_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function tail_(name, head, n) {
  var sh = sheet_(name, head), last = sh.getLastRow();
  if (last < 2) return [];
  var from = Math.max(2, last - n + 1);
  return sh.getRange(from, 1, last - from + 1, head.length).getValues();
}

function s_(v, max) {
  if (v == null) return '';
  var s = String(v).replace(/[\u0000-\u001f]/g, ' ').trim();
  if (/^[=+\-@]/.test(s)) s = "'" + s;   // 시트에서 수식으로 실행되지 않도록
  return s.slice(0, max || 100);
}

function iso_(ms) { return ms ? Utilities.formatDate(new Date(ms), TZ, "yyyy-MM-dd'T'HH:mm:ss") : ''; }

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
