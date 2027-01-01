// 채팅 점검. Chat.gs 를 구글 기능을 흉내 낸 환경에서, 규칙과 메시지는 Firebase 에뮬레이터에서 돌리고, 지어낸 회원으로 화면을 조작합니다.
// 사용법: node tools/member/chat-test.mjs <firebase-database-emulator.jar> [화면을 저장할 폴더]   (java, playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto'; import zlib from 'node:zlib'; import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(here, '../../docs'), [jar, shots] = process.argv.slice(2), APP = 'app-test', ADM = 'adm-test', VPW = 'vault-test', PORT = 9321, DB = `http://127.0.0.1:${PORT}?ns=chat-test`;
if (!jar) { console.log('에뮬레이터 jar 경로를 적어 주세요.'); process.exit(1); }
const emu = spawn('java', ['-jar', jar, '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' }); process.on('exit', () => emu.kill());
for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${PORT}/.json?ns=chat-test`); break; } catch { await new Promise(r => setTimeout(r, 200)); } }

/* 구글 Apps Script 흉내 */
const books = {}, props = {}, cache = {}, drive = {}, trig = [], bytes = b => [...b].map(x => x > 127 ? x - 256 : x), strip = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
const mk = grid => ({ getLastRow: () => grid.length, appendRow: v => { grid.push([...v].map(strip)); }, deleteRow: n => { grid.splice(n - 1, 1); }, setFrozenRows() { },
  getRange: (r, c, nr = 1, nc = 1) => { const o = { getValues: () => grid.slice(r - 1, r - 1 + nr).map(x => Array.from({ length: nc }, (_, i) => x[c - 1 + i] ?? '')), setValue: v => { grid[r - 1][c - 1] = strip(v); return o; }, setValues: v => { v.forEach((x, i) => { grid[r - 1 + i] = grid[r - 1 + i] || []; x.forEach((y, j) => { grid[r - 1 + i][c - 1 + j] = strip(y); }); }); return o; }, setFontWeight: () => o }; return o; } });
const ss = { getId: () => 'S', getUrl: () => 'S', getSheetByName: n => books[n] ? mk(books[n]) : null, insertSheet: n => { books[n] = []; return mk(books[n]); } };
const file = id => ({ getId: () => id, getBlob: () => ({ getBytes: () => drive[id].data }) }), dir = { getId: () => 'D', createFile: b => { const id = 'F' + crypto.randomUUID(); drive[id] = b; return file(id); } };
const jwt = o => ['{"alg":"none","typ":"JWT"}', JSON.stringify(o)].map(x => Buffer.from(x).toString('base64url')).join('.') + '.', token = uid => { const t = Math.floor(Date.now() / 1000); return jwt({ iss: 'https://securetoken.google.com/chat-test', aud: 'chat-test', auth_time: t, user_id: uid, sub: uid, iat: t, exp: t + 3600, firebase: { identities: {}, sign_in_provider: 'anonymous' }, provider_id: 'anonymous' }); };
const g = { console, MailApp: { getRemainingDailyQuota: () => 100, sendEmail() { } }, Date, Logger: { log() { } }, SpreadsheetApp: { create: () => ss, openById: () => ss, flush() { } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  DriveApp: { createFolder: () => dir, getFolderById: () => dir, getFileById: id => { if (!drive[id]) throw new Error('not found'); return file(id); } }, Drive: { Files: { remove: id => { if (!drive[id]) throw new Error('File not found'); delete drive[id]; } } },
  ScriptApp: { getOAuthToken: () => 'owner', getProjectTriggers: () => trig, deleteTrigger() { }, newTrigger: f => { const o = { getHandlerFunction: () => f }; for (const k of ['timeBased', 'everyDays', 'atHour', 'inTimezone']) o[k] = () => o; o.create = () => trig.push(o); return o; } },
  UrlFetchApp: { fetch: (u, o) => {
    if (u.startsWith('https://identitytoolkit')) { let id = ''; try { id = JSON.parse(Buffer.from(JSON.parse(o.payload).idToken.split('.')[1], 'base64url')).user_id; } catch { } return { getResponseCode: () => id ? 200 : 400, getContentText: () => JSON.stringify(id ? { users: [{ localId: id }] } : { error: {} }) }; }
    const r = execFileSync('curl', ['-s', '--noproxy', '127.0.0.1', '-g', '-X', o.method.toUpperCase(), '-H', 'Authorization: ' + o.headers.Authorization, '-w', '\n%{http_code}', ...(o.payload ? ['--data-binary', '@-'] : []), u], { input: o.payload || '' }).toString(), i = r.lastIndexOf('\n');
    return { getResponseCode: () => +r.slice(i + 1), getContentText: () => r.slice(0, i) };
  } },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19), base64Decode: s => bytes(Buffer.from(s, 'base64')), base64Encode: b => Buffer.from(b).toString('base64'), newBlob: (data, t, name) => ({ data, name }),
    computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => bytes(crypto.createHash('sha256').update(v).digest()) } };
vm.createContext(g);
const src = f => fs.readFileSync(path.join(here, f), 'utf8');
vm.runInContext(src('Code.gs').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM), g); vm.runInContext(src('Office.gs'), g); vm.runInContext(src('Chat.gs').replace('여기에_apiKey', 'k').replace('여기에_databaseURL', DB), g); g.setup(); g.setupChat();
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), ch = (t, act, o = {}) => post({ t: 'chat', token: t, act, ...o });

let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const derive = (id, pw) => crypto.pbkdf2Sync(pw, 'x' + id, 1, 32, 'sha256').toString('hex'), T = {}, K = {};
for (const [id, name] of [['ga', '가회원'], ['na', '나회원'], ['da', '다회원']]) { post({ t: 'join', id, name, p: derive(id, 'p'), app: APP, agree: true, mail: id + '@example.com', role: '노무사', team: '자문1팀' }); T[id] = post({ t: 'login', id, p: derive(id, 'p') }).token; }

/* 저장소와 규칙: 브라우저가 하는 것처럼 로그인 표를 붙여 데이터베이스에 바로 묻습니다 */
const db = async (uid, how, p, body, q = '') => { const r = await fetch(`http://127.0.0.1:${PORT}/${p}.json?ns=chat-test${uid ? '&auth=' + token(uid) : ''}${q}`, { method: how, body: body === undefined ? undefined : JSON.stringify(body) }); return { s: r.status, v: await r.json() }; };
const TS = { '.sv': 'timestamp' }, all = '&orderBy="at"&startAt=', root = () => g.chCall_('get', '/');
ok(trig.length === 1, '날마다 지우는 예약 1개');
ok(['cfg', 'open', 'room', 'invite', 'quit', 'put', 'get'].every(a => post({ t: 'chat', act: a }).code === 'login'), '로그인하지 않으면 아무것도 안 됨');
for (const id of ['ga', 'na', 'da']) K[id] = ch(T[id], 'open', { idt: token('u-' + id) }).me;
ok(K.ga && !ch(T.ga, 'open', { idt: 'x' }).ok && !JSON.stringify(root()).includes(books['회원'][1][0]), '들어오기. 회원번호는 데이터베이스에 두지 않음');
ok((await db('', 'GET', 'people')).s === 401 && (await db('u-x', 'GET', 'people')).s === 401 && (await db('u-ga', 'GET', 'people')).v[K.na].n === '나회원', '회원 목록은 확인된 브라우저만 읽음');
const one = ch(T.ga, 'room', { to: [K.na] }).id; ok(one && ch(T.na, 'room', { to: [K.ga] }).id === one, '1:1 대화방은 두 사람에 하나');
const msg = (k, n, o) => ({ m: K[k], n, at: TS, x: '안녕하세요', ...o }), put = (u, r, id, m) => db(u, 'PUT', `msgs/${r}/${id}`, m);
ok((await put('u-ga', one, 'a1', msg('ga', '가회원'))).s === 200, '메시지 보내기');
ok((await Promise.all([put('u-da', one, 'a2', msg('da', '다회원')), put('u-ga', one, 'a3', msg('na', '나회원')), put('u-ga', one, 'a4', msg('ga', '딴이름')), put('u-ga', one, 'a5', msg('ga', '가회원', { at: 1 })), put('u-ga', one, 'a1', msg('ga', '가회원', { x: '바꿈' })), put('u-ga', one, 'a6', msg('ga', '가회원', { f: { n: 'x', s: 1 } })), put('u-ga', one, 'a7', msg('ga', '가회원', { x: 'ㄱ'.repeat(2001) }))])).every(r => r.s === 401), '방 밖 사람, 남의 이름, 지난 시각, 고쳐 쓰기, 지어낸 파일, 너무 긴 글은 거절');
ok((await db('u-na', 'GET', 'msgs/' + one, undefined, all + '0')).s === 401 && (await db('u-na', 'GET', 'msgs/' + one, undefined, all + root().rooms[one].m[K.na])).v.a1.x === '안녕하세요' && (await db('u-da', 'GET', 'msgs/' + one, undefined, all + Date.now())).s === 401 && (await db('u-da', 'GET', 'rooms/' + one)).s === 401 && (await db('u-ga', 'GET', 'msgs')).s === 401, '그 방 사람만 읽음');
ok((await db('u-ga', 'PUT', `rooms/${one}/m/${K.da}`, 1)).s === 401 && (await db('u-da', 'PUT', 'sess/u-da', { m: K.ga, n: '가회원', x: 9e15 })).s === 401 && (await db('u-ga', 'GET', 'files')).s === 401, '방 사람과 회원 연결은 브라우저가 못 바꿈');
const grp = ch(T.ga, 'room', { group: true, name: '가상 자문팀', to: [K.na] }).id; await put('u-ga', grp, 'b1', msg('ga', '가회원', { x: '초대 전 대화' })); await new Promise(r => setTimeout(r, 5));
ok(!ch(T.da, 'invite', { id: grp, to: [K.da] }).ok && !ch(T.ga, 'invite', { id: one, to: [K.da] }).ok && ch(T.na, 'invite', { id: grp, to: [K.da] }).ok, '초대는 방에 있는 사람만, 단체방에만');
const dj = root().rooms[grp].m[K.da]; const seen = await db('u-da', 'GET', 'msgs/' + grp, undefined, all + dj); ok((await db('u-da', 'GET', 'msgs/' + grp, undefined, all + (dj - 1))).s === 401 && (await db('u-da', 'GET', 'msgs/' + grp)).s === 401 && seen.s === 200 && /다회원 님을 초대/.test(JSON.stringify(seen.v)) && !JSON.stringify(seen.v).includes('초대 전'), '초대받은 사람은 들어온 뒤의 대화만 읽음');
const data = Buffer.from('가상의 파일').toString('base64'); ok(ch(T.ga, 'put', { id: grp, name: '가상.txt', data }).ok && !ch(T.da, 'put', { id: one, name: 'x', data }).ok, '파일은 방 사람만 올림');
const fm = Object.entries(root().msgs[grp]).find(x => x[1].f)[0]; ok(ch(T.da, 'get', { id: grp, mid: fm }).data === data && !ch(T.da, 'get', { id: one, mid: fm }).ok && !ch(T.da, 'get', { id: grp, mid: '../x' }).ok, '파일은 방 사람만 받음');
const old = Date.now() - 32 * 86400000; g.chCall_('patch', '/', { [`msgs/${grp}/sold`]: { m: K.ga, n: '가회원', at: old, f: { n: '옛날', s: 1 } }, [`files/${grp}/sold`]: { id: 'Fold', at: old }, 'sess/u-old': { m: 'z', n: 'z', x: 1 } }); drive.Fold = { data: [1] };
g.chatDaily(); { const r = root(); ok(!r.msgs[grp].sold && !r.files[grp].sold && !drive.Fold && !r.sess['u-old'] && r.msgs[grp].b1 && r.files[grp][fm], '1개월이 지난 메시지와 파일만 지움'); }
ok(ch(T.da, 'quit', { id: grp }).ok && !ch(T.da, 'quit', { id: one }).ok && (await db('u-da', 'GET', 'msgs/' + grp, undefined, all + dj)).s === 401, '나가면 더 읽지 못함');
const nos = Object.fromEntries(post({ t: 'admin', pw: ADM }).items.map(x => [x.id, x.no])); post({ t: 'admin', pw: ADM, act: 'stop', no: nos.na }); ok((await db('u-na', 'GET', 'people')).s === 401 && !root().people[K.na], '정지하면 열려 있던 채팅도 바로 끊김'); post({ t: 'admin', pw: ADM, act: 'ok', no: nos.na });
post({ t: 'leave', token: T.na, p: derive('na', 'p') }); ok(!root().rooms[grp].m[K.na] && !(root().mine || {})[K.na], '탈퇴하면 단체방과 대화방 목록에서 빠짐');
ch(T.ga, 'quit', { id: grp }); ok(!(root().rooms || {})[grp] && !(root().msgs || {})[grp] && !Object.keys(drive).length, '모두 나간 방은 대화와 파일까지 지움');
g.chCall_('delete', '/'); Object.keys(books).forEach(k => delete books[k]);

/* 화면 */
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), key = crypto.pbkdf2Sync(APP, Buffer.from(html.match(/EMBED_SALT="([^"]+)"/)[1], 'base64'), 250000, 32, 'sha256'), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', key, iv);
const enc = Buffer.concat([iv, ci.update(zlib.gzipSync(JSON.stringify({ fetchedAt: '2099-01-01', yoji: [{ g: 'JS', comm: '가상지방노동위원회', caseNo: '가상2099부해1', caseNm: '가상 부당해고 구제신청', date: '2099-01-01', result: '기각', k: { k1: '01', k2: '2099001', k3: 'JS', k4: '1', k5: '', k6: 'N', k7: 'N' }, sahang: '가상의 판정사항', yoji: '가상의 판정요지입니다. '.repeat(150) }], main: [], overrides: {}, cfg: {} }))), ci.final(), ci.getAuthTag()]).toString('base64');
const seal = o => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, c.update(zlib.gzipSync(JSON.stringify(o))), c.final(), c.getAuthTag()]); };
const guide = seal({ laws: {}, cats: ['근로기준'], docs: [{ id: 'g1', title: '가상 지침', by: '고용노동부', date: '2026-01-02', cat: '근로기준', kind: '지침', units: [{ title: '가상 수당 산정', path: '', p: 1, t: '첫 쪽의 글' }, { title: '가상 휴일 대체', path: '', p: 2, t: '휴일 대체의 가상 기준입니다.' }] }] });
const firm = { ok: true, items: [['v1', '가상전자 주식회사'], ['v2', '(주)나라가상']].map(([id, co]) => ({ id, co, kind: '취업규칙', title: co + ' 취업규칙', day: '2026-01-02', at: '2026-01-02T00:00:00', memo: '비고란의 말', ext: 'hwp', size: 1000, len: 9 })), z: zlib.gzipSync(JSON.stringify({ v1: ['제1조(목적) 가상전자 주식회사의 근로조건을 정한다.\n제2조(경조휴가) 본인 결혼은 5일로 한다.'], v2: ['제1조(목적) 이 규칙의 목적\n제2조(경조휴가) 본인 결혼은 7일로 한다.'] })).toString('base64') };
const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' };
const srv = http.createServer((q, s) => {
  const u = q.url.split('?')[0], body = f => { let b = ''; q.on('data', d => b += d); q.on('end', () => { s.setHeader('content-type', 'application/json'); s.end(f(b)); }); };
  if (u === '/api') return body(b => g.doPost({ postData: { contents: b } }));
  if (u === '/vault') return body(b => JSON.stringify(JSON.parse(b).pw === VPW ? (JSON.parse(b).t === 'list' ? firm : { ok: true }) : { ok: false, auth: true, error: '비밀번호가 맞지 않습니다.' }));
  if (u === '/s/data.txt') return s.end(enc); if (u === '/s/guides/data.bin') return s.end(guide);
  const f = path.join(docs, u.replace(/^\/s\//, '') || 'index.html'); if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream');
  if (/\/(member|vault)\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace(/var API = '[^']*'/, `var API = '${u.includes('vault') ? '/vault' : '/api'}'`));
  fs.createReadStream(f).pipe(s);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/s/`, br = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }), errs = [];
let uid = 0, deny = '';
const open = async (user, name, o) => {
  const c = await br.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, ...o }), mine = 'w' + ++uid; c.setDefaultTimeout(8000);
  await c.addInitScript(() => localStorage.setItem('nlrc-updates-hide-until', '9999999999999'));
  await c.route(u => u.hostname !== '127.0.0.1', r => { const u = r.request().url(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (/script\.google/.test(u) && /"t":"list"/.test(r.request().postData())) return r.fulfill({ headers: h, json: { ok: true, items: [{ id: 'sh1', title: '가상 공유자료', desc: '가상의 설명', by: '', cat: '실무자료', ext: 'pdf', size: 1000, date: '2026-01-02T00:00:00', dl: true }, { id: 'sh2', title: '다른 자료', desc: '', by: '', cat: '실무자료', ext: 'pdf', size: 1000, date: '2026-01-02T00:00:00', dl: true }] } });
    if (!/identitytoolkit/.test(u)) return r.abort();
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
    if (deny) return r.fulfill({ status: 400, headers: h, json: { error: { code: 400, message: deny } } });
    return r.fulfill({ headers: h, json: /signUp/.test(u) ? { idToken: token(mine), refreshToken: 'r', expiresIn: '3600', localId: mine } : { users: [{ localId: mine, lastLoginAt: '1', createdAt: '1' }] } }); });
  if (name) post({ t: 'join', id: user, name, p: crypto.pbkdf2Sync('p', 'nlrc-member-v1:' + user, 250000, 32, 'sha256').toString('hex'), app: APP, agree: true, mail: user + '@example.com', role: '노무사', team: '자문1팀' });
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { errs.push('dialog'); d.dismiss(); }); await p.goto(base);
  await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForFunction(() => document.getElementById('lock').style.display === 'none', null, { timeout: 20000 }); return p;
};
const go = async p => { await p.click('#sideNav [data-mode=chat]'); await p.mouse.move(700, 5); await p.waitForSelector('.ch'); };
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, n + '.png') }); } }, text = (p, t, sel = '#officeWrap') => p.locator(sel, { hasText: t }).first().waitFor().then(() => true, () => false);
const type_ = async (p, t) => { await p.fill('#chSend textarea', t); await p.press('#chSend textarea', 'Enter'); };
try {
  deny = 'ADMIN_ONLY_OPERATION'; const a = await open('u1', '김가상');
  ok(!/준비중/.test(await a.locator('#sideNav [data-mode=chat]').textContent()) && /준비중/.test(await a.locator('#sideNav [data-mode=leave]').textContent()), '메신저만 모두에게 열리고 나머지 내부관리는 (준비중)');
  await a.click('#sideNav [data-mode=chat]'); await a.waitForSelector('[data-ch=again]'); const say = [];
  for (const [m, t] of [['ADMIN_ONLY_OPERATION', '「익명」 로그인이 꺼져'], ['OPERATION_NOT_ALLOWED', '「익명」 로그인이 꺼져'], ['CONFIGURATION_NOT_FOUND', '아직 시작되지 않았습니다'], ['API key not valid. Please pass a valid API key.', 'apiKey가 맞지 않습니다'], ['SOMETHING_NEW', '연결하지 못했습니다. (auth/']]) { deny = m; await a.locator('#officeWrap button').first().click(); const y = await text(a, t); if (!y) console.log(m, await a.locator('#officeWrap').innerText()); say.push(y); }
  deny = ''; ok(say.every(Boolean), 'Firebase 설정이 빠지면 고칠 곳을 알려 줌'); await a.click('[data-ch=again]'); await a.waitForSelector('.ch');
  const b = await open('u2', '박가상'), c = await open('u3', '최가상'); ok(await text(a, '접속 중 2명', '#chSide'), '로그인만 해도 메신저에 연결됨'); await go(b); await go(c);
  ok(await text(a, '접속 중 2명', '#chSide'), '접속 중인 회원이 이름으로 보임');
  await a.locator('.ch-p', { hasText: '박가상' }).click(); await a.waitForSelector('#chSend'); await type_(a, '안녕하세요 <img src=x onerror=alert(1)> https://www.law.go.kr/ 참고'); ok(await text(a, '안녕하세요 <img', '.ch-m.me'), '1:1 대화 보내기, 태그는 글자로');
  ok(await b.waitForFunction(() => document.querySelector('.ch-r i')?.textContent === '1').then(() => true, () => false) && await b.locator('#sideNav .ch-new').count() === 1 && await c.locator('.ch-r').count() === 0, '상대에게 바로 새 글 표시, 다른 회원에게는 안 보임');
  ok(await text(a, '안 읽음 1', '.ch-m.me'), '읽기 전에는 안 읽음 1'); await b.locator('.ch-r', { hasText: '김가상' }).click(); ok(await text(b, '안녕하세요', '.ch-m') && await a.waitForFunction(() => !document.querySelector('.ch-at').textContent.includes('안 읽음')).then(() => true, () => false) && !await b.locator('.ch-r i').count(), '상대가 읽으면 표시가 없어짐');
  await type_(b, '네, 확인했습니다.'); ok(await text(a, '확인했습니다', '.ch-m:not(.me)'), '답장이 바로 보임');
  await a.click('[data-ch=new]'); await a.fill('#chNew [name=name]', '가상전자 자문'); await a.locator('.ch-pick label', { hasText: '박가상' }).click(); await shot(a, '1_단체방_만들기'); await a.click('#chNew [type=submit]'); await a.waitForSelector('#chSend'); ok(await text(b, '가상전자 자문', '.ch-r'), '단체방 만들기, 초대받은 사람에게 바로 나옴');
  await type_(a, '취업규칙 개정 건으로 방을 만들었습니다.'); await a.click('[data-ch=invite]'); await a.locator('.ch-pick label', { hasText: '최가상' }).click(); await a.click('#chInv [type=submit]'); await c.locator('.ch-r', { hasText: '가상전자' }).click(); ok(await text(c, '최가상 님을 초대했습니다', '.ch-n') && !await text2(c, '방을 만들었습니다'), '나중에 초대, 초대 전 대화는 안 보임');
  await b.locator('.ch-r', { hasText: '가상전자' }).click(); await a.setInputFiles('#chFile', { name: '가상_검토의견.txt', mimeType: 'text/plain', buffer: Buffer.from('가상의 내용') }); await b.waitForSelector('[data-get]'); const [dl] = await Promise.all([b.waitForEvent('download'), b.click('[data-get]')]); ok(dl.suggestedFilename() === '가상_검토의견.txt' && fs.readFileSync(await dl.path(), 'utf8') === '가상의 내용', '파일 올리고 내려받기');
  /* 공유: 화면마다 단추를 눌러 받는 쪽에 내용과 링크가 오는지 봅니다 */
  const tab = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); }, pv = () => a.evaluate(() => ({ t: document.querySelector('.sn-it').innerText, p: document.getElementById('snPv').textContent }));
  const openSend = async sel => { await a.locator(sel).first().click(); await a.waitForSelector('#snGo', { timeout: 15000 }); return pv(); }, close = () => a.click('#snDlg .sn-x');
  await a.click('#sideNav [data-mode=case]'); await a.mouse.move(700, 5); let q = await openSend('[data-send=case]'); ok(/가상의 판정사항/.test(q.t) && /nlrc\.go\.kr\/nlrc\/mainCase/.test(q.p) && /앞부분입니다/.test(q.p), '판정례: 내용, 원문 링크, 잘린 표시');
  ok(await a.locator('.sn-list label').count() === 3 && !await a.locator('.sn-list label', { hasText: '김가상' }).count() && await a.isDisabled('#snGo'), '받을 회원과 단체방 목록, 본인은 없음'); await a.fill('#snQ', '박가'); ok(await a.locator('.sn-list label:visible').count() === 1, '회원 찾기'); await a.fill('#snQ', '');
  await a.locator('.sn-list label', { hasText: '박가상' }).click(); await a.locator('.sn-list label', { hasText: '최가상' }).click(); await a.fill('#snNote', '이 자료를 봐 주세요.'); await shot(a, '5_공유_창'); await a.click('#snGo'); ok(await text(a, '2곳에 보냈습니다', '#snMsg') && await a.isDisabled('#snGo'), '두 사람에게 보냄'); await close();
  await c.locator('.ch-r', { hasText: '김가상' }).click(); ok(await text(c, '가상의 판정사항', '.ch-k') && await text(c, '이 자료를 봐 주세요', '.ch-m') && await c.locator('.ch-m a[href^="https://nlrc.go.kr"]').count() === 1, '받은 쪽에 제목, 덧붙인 말, 원문 링크'); await shot(c, '6_받은_화면');
  const sent = async (sel, room) => { const x = await openSend(sel); await a.locator('.sn-list label', { hasText: room }).click(); await a.click('#snGo'); ok(await text(a, '1곳에 보냈습니다', '#snMsg'), '보냄: ' + x.t.replace(/\n/g, ' ').slice(0, 60)); await close(); return x; };
  await tab(a, '#law'); await a.locator('.lw-side [data-law], #lwSide [data-law], #lwSide button, #lwSide a').first().waitFor(); const law = await a.evaluate(() => fetch('laws/index.json').then(r => r.json()).then(x => JSON.stringify(x).match(/"id":"([^"]+)"[^{}]*"name":"근로기준법"|"name":"근로기준법"[^{}]*"id":"([^"]+)"/)).then(m => m && (m[1] || m[2])).catch(() => ''));
  await tab(a, '#law=' + law); await a.waitForSelector('.lw-art [data-send=law]', { timeout: 15000 }); q = await sent('.lw-art [data-send=law]', '최가상'); ok(/제1조/.test(q.t) && /원문: https:\/\/www\.law\.go\.kr/.test(q.p), '법령 조문');
  await c.locator('.ch-k', { hasText: '제1조' }).locator('[data-go]').click(); ok(await c.waitForSelector('.lw-art.hit', { timeout: 15000 }).then(() => true, () => false), '받은 사람이 「자료 보기」로 그 조문을 엶');
  await tab(a, '#issue'); await a.waitForSelector('.is-topic [data-send]', { timeout: 15000 }); q = await openSend('.is-topic [data-send]'); ok(/관련 기사/.test(q.p), '노동이슈 뉴스'); await close(); q = await openSend('.is-it [data-send]'); ok(/원문: https:\/\/www\.moel\.go\.kr/.test(q.p), '고용노동부 자료'); await close();
  await tab(a, '#issue=policy'); await a.waitForSelector('.pl-card [data-send]'); q = await openSend('.pl-card [data-send]'); ok(/현재 단계|국회 법안/.test(q.p), '정책 동향'); await close(); await tab(a, '#issue=week'); await a.waitForSelector('.is-wk [data-send]'); q = await openSend('.is-wk .is-wb>.t [data-send]'); ok(/선정 근거/.test(q.p), '금주 이슈'); await close();
  await tab(a, '#interp'); await a.waitForSelector('#interpWrap [data-send=interp], [data-send=interp]', { timeout: 30000 }); for (const [no, re] of [['근로기준정책과-2211', /cgmExpcInfoP\.do\?cgmExpcDatSeq=16556&/], ['퇴직연금복지과-2808', /moel\.go\.kr\S+qnr_uid=2022080300000001/], ['법제처 26-0633', /expcInfoP\.do\?expcSeq=344585/]]) { await a.evaluate(n => NLRC_INTERP.go('i', n), no); await a.locator('.gd-card', { hasText: no }).first().waitFor(); q = await openSend('.gd-card:has-text("' + no + '") [data-send=interp]'); ok(re.test(q.p) && q.t.includes(no), '행정해석 원문 주소 ' + no); await close(); }
  for (const k of ['p', 's', 'h']) { await a.click(`#ipSeg [data-k=${k}]`); await a.waitForSelector(`[data-send=prec-${k}]`, { timeout: 30000 }); q = await openSend(`[data-send=prec-${k}]`); ok(q.p.length > 200 && (k === 'h' || /precSeq=\d+|근로복지공단/.test(q.p + q.t)), '판례 묶음 ' + k + ' ' + (q.p.match(/원문: \S+/) || [''])[0]); await close(); }
  await tab(a, '#guide'); await a.waitForSelector('#gdQ'); await a.fill('#gdQ', '가상 휴일 대체'); await a.press('#gdQ', 'Enter'); await a.waitForSelector('[data-send=guide]', { timeout: 20000 }); q = await sent('[data-send=guide]', '최가상'); ok(/가상 지침/.test(q.t) && /휴일 대체의 가상 기준/.test(q.p), '지침·매뉴얼');
  await c.click('#sideNav [data-mode=chat]'); await c.locator('.ch-r', { hasText: '김가상' }).click(); await c.locator('.ch-k', { hasText: '가상 휴일 대체' }).locator('[data-go]').click(); ok(await text(c, '가상 지침', '#gdvT') && await text(c, '휴일 대체의 가상 기준', '#gdView'), '받은 사람이 지침 원본 창을 엶'); await c.click('#gdView [data-v=close]');
  await tab(a, '#share'); q = await sent('#shList [data-send=share][data-id=sh1]', '최가상'); ok(/가상의 설명/.test(q.p), '업무자료 공유'); await c.locator('.ch-k', { hasText: '가상 공유자료' }).locator('[data-go]').click(); ok(await c.waitForFunction(() => document.querySelectorAll('#shList .sh-item').length === 1 && /가상 공유자료/.test(document.getElementById('shList').innerText)).then(() => true, () => false), '받은 사람이 그 공유 자료를 찾음');
  await tab(a, '#rules'); await a.setInputFiles('#rulesWrap input[type=file]', { name: '가상 취업규칙.txt', mimeType: 'text/plain', buffer: Buffer.from('취업규칙\n제1조(목적) 이 규칙은 근로조건을 정한다.\n제2조(근로시간) 1일 8시간, 1주 40시간으로 한다.\n제3조(퇴직) 사원은 30일 전에 사직서를 낸다.\n') });
  await a.locator('#rulesWrap [data-act=check]').first().click(); await a.waitForSelector('[data-send=rules]', { timeout: 20000 });
  q = await sent('[data-send=rules]', '최가상'); ok(/신설 필요/.test(q.p) && /첨부 파일/.test(q.p), '취업규칙 검토결과'); { await c.click('#sideNav [data-mode=chat]'); await c.locator('.ch-r', { hasText: '김가상' }).click(); const [f] = await Promise.all([c.waitForEvent('download'), c.locator('.ch-k', { hasText: '취업규칙 검토결과_' }).locator('[data-get]').click()]); ok(/\.docx$/.test(f.suggestedFilename()) && fs.readFileSync(await f.path()).subarray(0, 2).toString() === 'PK', '받은 사람이 워드 파일을 받음'); } await a.keyboard.press('Escape');
  await tab(a, '#forms'); await a.fill('#formsWrap input[type=password]', VPW); await a.press('#formsWrap input[type=password]', 'Enter'); await a.click('#formsWrap [data-act=cmp]'); await a.waitForSelector('#cmKey'); await a.fill('#cmWord', '경조휴가'); q = await openSend('[data-send=forms]');
  ok(/G사/.test(q.p) && /N사/.test(q.p) && /5일/.test(q.p) && /7일/.test(q.p) && !/가상전자|나라가상|비고란/.test(q.p + q.t), '각사별 비교: 회사명은 이니셜만, 비고 없음'); await shot(a, '7_각사별_비교'); await close(); await a.keyboard.press('Escape'); await a.click('#formsWrap [data-act=seg][data-v=pub]'); await a.locator('#fmPub [data-pa=cmp]').first().click(); q = await openSend('[data-send=pub]'); ok(/alio\.go\.kr/.test(q.p) && /첨부 파일/.test(q.p), '공공기관 규정 비교'); await a.evaluate(() => NLRC_VAULT.lock()); ok(!await a.evaluate(() => document.getElementById('snDlg').open), '관리자 전용 탭이 잠기면 공유 창도 닫힘'); await a.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  ok(['opinions.js', 'office.js', 'work.js', 'bully.js'].every(f => !/data-send/.test(fs.readFileSync(path.join(docs, f), 'utf8'))), '의견서, 내부관리, 직장내 괴롭힘 판례에는 공유 단추가 없음');
  await go(a); await a.locator('.ch-r', { hasText: '가상전자' }).click(); await c.click('#sideNav [data-mode=chat]'); await c.locator('.ch-r', { hasText: '가상전자' }).click(); await b.locator('.ch-r', { hasText: '김가상' }).click(); await text(b, '가상의 판정사항', '.ch-k'); await b.locator('.ch-r', { hasText: '가상전자' }).click(); await type_(a, '이 자료를 봐 주세요.');
  await type_(b, '제94조 절차도 함께 보겠습니다.'); await type_(c, '저도 확인하겠습니다.'); await text(a, '저도 확인', '.ch-m'); await shot(a, '2_단체_채팅');
  await a.click('[data-ch=link]'); await a.fill('#chLink [name=t]', '가상 링크'); await a.fill('#chLink [name=u]', 'https://www.moel.go.kr/'); await a.click('#chLink [type=submit]'); await a.click('#chSend [type=submit]'); ok(await text(c, '가상 링크', '.ch-k'), '링크 보내기');
  { const has = p => p.waitForFunction(() => [...document.querySelectorAll('.ch-r')].some(x => /김가상/.test(x.textContent))).then(() => true, () => false);
    await c.locator('.ch-r', { hasText: '김가상' }).click(); await c.click('[data-ch=quit]'); ok(await text(c, '새 메시지가 오면 다시', '#chMsg') && await c.locator('.ch-m').count() > 0, '1:1 나가기는 한 번 더 확인'); await shot(c, '8_나가기'); await c.click('[data-ch=quit]');
    ok(await c.waitForFunction(() => ![...document.querySelectorAll('.ch-r')].some(x => /김가상/.test(x.textContent))).then(() => true, () => false) && await c.locator('#chSend').count() === 0, '1:1 대화방 나가기'); await c.locator('.ch-p', { hasText: '김가상' }).click(); ok(await text(c, '아직 대화가 없습니다', '#chList'), '다시 열어도 지난 대화는 안 보임');
    await c.locator('.ch-r', { hasText: '가상전자' }).click(); await a.locator('.ch-r', { hasText: '최가상' }).click(); ok(await text(a, '취업규칙 검토결과', '.ch-m'), '상대 화면의 대화는 그대로'); await type_(a, '나간 뒤 새 메시지'); ok(await has(c), '새 메시지가 오면 다시 나타남'); await c.locator('.ch-r', { hasText: '김가상' }).click(); ok(await text(c, '나간 뒤 새 메시지', '.ch-m') && await c.locator('.ch-m').count() === 1, '새 메시지부터 보임');
    await c.locator('.ch-r', { hasText: '가상전자' }).click(); await a.locator('.ch-r', { hasText: '가상전자' }).click(); }
  await c.click('[data-ch=quit]'); await c.click('[data-ch=quit]'); ok(await text(a, '최가상 님이 나갔습니다', '.ch-n') && await c.waitForFunction(() => ![...document.querySelectorAll('.ch-r')].some(x => /가상전자/.test(x.textContent))).then(() => true, () => false), '나가기');
  await b.click('#sideNav [data-mode=case]'); await type_(a, '다른 탭에 있을 때'); ok(await b.waitForSelector('#sideNav .ch-new').then(() => true, () => false), '다른 탭에 있어도 메뉴에 새 글 표시');
  { const pop = b.locator('.ch-pop'); ok(await text(b, '다른 탭에 있을 때', '.ch-pop') && /김가상/.test(await pop.innerText()) && /가상전자 자문/.test(await pop.innerText()), '팝업에 보낸 사람, 방 이름, 내용'); ok(/^메신저\s*새 메시지/.test(await pop.innerText()), '메신저에서 온 것임을 표시'); const t0 = Date.now(), bx = await pop.boundingBox(); ok(bx.y < 60 && bx.x + bx.width > 1320, '오른쪽 위');
    await b.hover('#sideNav'); ok(await b.evaluate(() => { const e = document.querySelector('#sideNav [data-mode=chat]'), n = e.querySelector('.lb .ch-nb'); return n.textContent === '1' && getComputedStyle(n).backgroundColor === 'rgb(198, 40, 40)' && getComputedStyle(e).animationName === 'ch-blink'; }), '메뉴에 안 읽은 수와 깜빡임'); await shot(b, '4_알림'); await b.mouse.move(700, 400);
    await pop.waitFor({ state: 'detached' }); const sec = (Date.now() - t0) / 1000; ok(sec > 3.5 && sec < 6.5, '5초쯤 뒤 사라짐 ' + sec.toFixed(1)); ok(await b.locator('#sideNav .ch-new').count() === 1, '팝업이 사라져도 New 는 남음');
    ok(!await a.locator('.ch-pop').count(), '보낸 사람에게는 안 뜸');
    await type_(a, '<b>긴</b> ' + '가'.repeat(90)); await pop.waitFor(); ok((await pop.locator('.ch-px1').textContent()).length === 61 && !await pop.locator('.ch-px1 b').count(), '내용은 일부만, 태그는 글자로'); ok(/새 메시지 2개/.test(await pop.innerText()) && await b.locator('#sideNav .lb .ch-nb').textContent() === '2', '두 번째가 오면 2'); await shot(b, '4b_알림_2개');
    await pop.locator('.ch-pg').click(); await b.waitForSelector('.ch-m'); ok(await b.locator('.ch-h h2').innerText() === '가상전자 자문' && await b.waitForFunction(() => !document.querySelector('#sideNav .ch-new,#sideNav .ch-nb')).then(() => true, () => false), '팝업을 누르면 그 대화가 열리고 New 가 꺼짐');
    await type_(a, '보고 있는 대화'); await text(b, '보고 있는 대화', '.ch-m'); await b.waitForTimeout(400); ok(!await pop.count(), '보고 있는 대화에는 안 뜸');
    await a.locator('.ch-p', { hasText: '박가상' }).click(); await a.waitForSelector('#chSend'); await a.click('[data-ch=link]'); await a.fill('#chLink [name=t]', '가상 자료 제목'); await a.fill('#chLink [name=u]', 'https://www.moel.go.kr/'); await a.click('#chLink [type=submit]'); await a.click('#chSend [type=submit]'); ok(await text(b, '자료: 가상 자료 제목', '.ch-pop'), '자료만 보내면 제목이 나옴. 다른 대화를 보고 있어도 뜸'); await b.click('.ch-px'); ok(!await pop.count(), '닫기');
    await b.locator('.ch-r', { hasText: '김가상' }).click(); await text(b, '가상 자료 제목', '.ch-k'); await b.click('#sideNav [data-mode=case]'); await b.click('#sideNav [data-mode=chat]'); await b.waitForSelector('.ch'); await a.locator('.ch-r', { hasText: '가상전자' }).click(); }
  await c.context().close(); ok(await text(a, '접속 중 1명', '#chSide'), '창을 닫으면 접속 표시가 꺼짐');
  await b.evaluate(() => NLRC_VAULT.lock()); ok(await b.locator('.ch').count() === 1 && !await b.locator('#officeWrap .sh-login').count(), '관리자 전용 탭이 잠겨도 메신저는 그대로'); await b.click('#sideNav [data-mode=leave]'); ok(await b.locator('#officeWrap .sh-login').count() === 1, '휴가 등 신청은 비밀번호를 물음'); await b.context().close(); ok(await text(a, '접속 중 0명', '#chSide'), '모두 나가면 접속 중 0명');
  const m = await open('u2', '', { viewport: { width: 390, height: 780 } }); await go(m); await m.locator('.ch-r', { hasText: '가상전자' }).click(); await text(m, '봐 주세요'); ok(await m.evaluate(() => document.documentElement.scrollWidth <= 390), '휴대폰 폭에서 옆으로 넘치지 않음'); await shot(m, '3_휴대폰'); ok(!await m.locator('.ch-pop').count(), '들어오기 전의 메시지로는 팝업이 안 뜸');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
} catch (e) { bad++; console.log('FAIL', e.message.split('\n').slice(0, 8).join('\n'), errs.join(' / ')); }
function text2(p, t) { return p.locator('#chList', { hasText: t }).count(); }
await br.close(); srv.close(); console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
