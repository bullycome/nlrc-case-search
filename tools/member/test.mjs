// 회원가입·로그인 점검. Code.gs 를 구글 기능을 흉내 낸 환경에서 그대로 돌리고, 지어낸 회원으로 화면을 조작합니다.
// 사용법: node tools/member/test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto'; import zlib from 'node:zlib'; import os from 'node:os';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), docs = path.join(root, 'docs'), shots = process.argv[2];
const APP = 'app-test', ADM = 'adm-test';

/* 구글 Apps Script 흉내 */
const grid = [], props = {}, cache = {}, bytes = b => [...b].map(x => x > 127 ? x - 256 : x);
const strip = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
const sh = { getLastRow: () => grid.length, appendRow: v => { grid.push([...v].map(strip)); }, deleteRow: n => { grid.splice(n - 1, 1); }, setFrozenRows() { },
  getRange: (r, c, nr = 1, nc = 1) => { const o = { getValues: () => grid.slice(r - 1, r - 1 + nr).map(x => x.slice(c - 1, c - 1 + nc)), setValue: v => { grid[r - 1][c - 1] = strip(v); return o; }, setValues: v => { v.forEach((x, i) => { grid[r - 1 + i] ||= []; x.forEach((y, j) => { grid[r - 1 + i][c - 1 + j] = strip(y); }); }); return o; }, setFontWeight: () => o }; return o; } };
let made = false; const ss = { getId: () => 'S', getUrl: () => 'S', getSheetByName: () => made ? sh : null, insertSheet: () => { made = true; return sh; } };
const g = { console, Date, Logger: { log() { } }, MailApp: { getRemainingDailyQuota: () => 100 }, SpreadsheetApp: { create: () => ss, openById: () => ss, flush() { } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) },
  ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19),
    computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => bytes(crypto.createHash('sha256').update(v).digest()) } };
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(root, 'tools/member/Code.gs'), 'utf8').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM), g); g.setup(); g.APPROVE = false;   // 승인제는 뒤에서 따로 점검

/* 지어낸 사건 한 건을 시험용 비밀번호로 암호화 */
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), salt = Buffer.from(html.match(/EMBED_SALT="([^"]+)"/)[1], 'base64');
const key = crypto.pbkdf2Sync(APP, salt, 250000, 32, 'sha256'), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', key, iv);
const plain = zlib.gzipSync(JSON.stringify({ fetchedAt: '2099-01-01', yoji: [{ g: '1', comm: '시험위원회', caseNo: '2099부해1', caseNm: '부당해고 구제신청', date: '2099-01-01', result: '기각', k: { k1: 'A', k2: '1' }, sahang: '시험용 징계', yoji: '시험용 문장이다.' }], main: [], overrides: {}, cfg: {} }));
const data = Buffer.concat([iv, ci.update(plain), ci.final(), ci.getAuthTag()]).toString('base64');

const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' };
let down = false;
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/api') { let b = ''; q.on('data', d => b += d).on('end', () => { if (down) { s.writeHead(500); return s.end(); } sent.push(b); s.end(g.doPost({ postData: { contents: b } })); }); return; }
  if (u === '/s/data.txt') return s.end(data);
  const f = path.join(docs, u.replace(/^\/s\//, '') || 'index.html');
  if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream');
  if (u === '/s/member.js') { return s.end(fs.readFileSync(f, 'utf8').replace(/var API = '[^']*'/, "var API = '/api'").replace(/var OPEN = \w+/, 'var OPEN = ' + !process.env.OFF)); }
  if (u === '/s/bully.js') return s.end(fs.readFileSync(f, 'utf8').replace(/var WHO = '\w+'/, "var WHO = '" + crypto.pbkdf2Sync('hong2', 'nlrc-bully-tab-v1', 250000, 32, 'sha256').toString('hex') + "'"));   // 시험에서는 hong2 가 정해 둔 회원
  fs.createReadStream(f).pipe(s);
}); const sent = [];
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/s/`;

let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const br = await chromium.launch();
const ctx0 = async o => { const c = await br.newContext({ viewport: { width: 1280, height: 860 }, ...o }); c.setDefaultTimeout(8000); await c.addInitScript(() => localStorage.setItem('nlrc-updates-hide-until', '9999999999999')); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort()); return c; };
const locked = p => p.locator('#lock').isVisible(), opened = p => p.waitForFunction(() => document.getElementById('lock').style.display === 'none', null, { timeout: 20000 });
const said = (p, t) => p.waitForFunction(t => [...document.querySelectorAll('.mb-msg,.mb-wait')].some(e => e.textContent.includes(t)), t, { timeout: 15000 }).then(() => true, () => false);
const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
const join = async (p, id, name, app, pw = 'pw1') => { await p.click('[data-mb=join]'); await p.fill('#mbApp', app); await p.fill('#mbName', name); await p.fill('#mbMail', 'a@example.com'); await p.fill('#mbRole', '노무사'); await p.fill('#mbTeam', '자문1팀'); await p.fill('#mbId', id); await p.fill('#mbPw', pw); await p.fill('#mbPw2', pw); await p.check('#mbT'); await p.check('#mbP'); await p.click('#mbForm [type=submit]'); };
const login = async (p, id, pw) => { if (!await p.locator('[data-mb=login][aria-selected=true]').count()) await p.click('[data-mb=login]'); await p.fill('#mbId', id); await p.fill('#mbPw', pw); await p.click('#mbForm [type=submit]'); };

try {
  const c = await ctx0({ deviceScaleFactor: 2 }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base); await p.waitForSelector('#mbForm'); ok(!await p.locator('#lockForm').isVisible(), '공용 비밀번호 칸이 로그인 칸으로 바뀜'); await shot(p, '1_로그인');
  await p.click('[data-mb=join]'); await shot(p, '2_회원가입');
  await join(p, 'hong', '홍길동', 'wrong'); ok(await said(p, '구성원 확인용'), '첫 화면 비밀번호를 모르면 가입 안 됨');
  await join(p, 'Hong ', '홍길동', APP); ok(await said(p, '가입했습니다'), '가입');
  ok(!sent.some(b => b.includes('"pw1"')) && !JSON.stringify(grid).includes('pw1'), '비밀번호 원문은 보내지도 저장하지도 않음');
  await join(p, 'HONG', '김가상', APP); ok(await said(p, '이미 쓰고'), '같은 아이디는 가입 안 됨');
  await login(p, 'hong', 'no'); ok(await said(p, '맞지 않습니다') && await locked(p), '틀린 비밀번호는 막힘');
  await login(p, 'hong', 'pw1'); await opened(p); ok(await p.locator('#mbMe').innerText().then(t => t.includes('홍길동')), '로그인하면 자료가 열림'); await p.waitForTimeout(500);
  await shot(p, '3_로그인한_화면');
  await p.reload(); await opened(p); ok(true, '새로 고쳐도 로그인 유지');
  await p.close(); const p2 = await c.newPage(); await p2.goto(base); await opened(p2); ok(true, '탭을 닫고 새 탭을 열어도 로그인 유지');
  const st = await c.storageState(), ses = st.cookies.find(x => x.name === 'nlrcLogin'); ok(ses && ses.expires === -1 && ses.value === '1', '쿠키는 브라우저를 닫으면 사라지는 종류이고 로그인 표가 들어 있지 않음');
  const c2 = await ctx0({ storageState: { cookies: [], origins: st.origins } }), q = await c2.newPage(); await q.goto(base); await q.waitForSelector('#mbForm'); ok(await locked(q) && !await q.evaluate(() => localStorage.getItem('nlrcMember')), '브라우저를 닫았다 열면(쿠키가 사라지면) 다시 로그인');
  ok(grid[1][10] === 'a@example.com' && grid[1][12] === '자문1팀', '가입할 때 이메일·직책·소속팀 저장');
  await p2.click('#mbMe [data-a=info]'); await shot(p2, '9_내정보'); await p2.fill('#mbMail', 'b@example.com,c@example.com'); await p2.evaluate(() => { document.getElementById('mbMail').type = 'text'; }); await p2.click('[data-f=profile] [type=submit]'); ok(await said(p2, '이메일 주소를 확인'), '주소가 여럿이거나 틀리면 거절');
  await p2.fill('#mbMail', 'b@example.com'); await p2.fill('#mbTeam', '자문2팀'); await p2.click('[data-f=profile] [type=submit]'); ok(await said(p2, '저장했습니다') && grid[1][10] === 'b@example.com' && grid[1][12] === '자문2팀', '내 정보에서 변경'); await p2.click('.mb-x');
  grid[1].length = 10; await p2.reload(); await opened(p2); ok(/입력 필요/.test(await p2.locator('#mbMe').innerText()), '전에 가입한 회원에게는 입력 안내');
  // 비밀번호 바꾸기: 다른 브라우저의 로그인은 풀림
  await login(q, 'hong', 'pw1'); await opened(q);
  await p2.click('#mbMe [data-a=info]'); await p2.fill('#mbO', 'pw1'); await p2.fill('#mbN', 'pw2'); await p2.fill('#mbN2', 'pw2'); await p2.click('[data-f=pw] [type=submit]'); ok(await said(p2, '바꿨습니다'), '비밀번호 바꾸기');
  await p2.reload(); await opened(p2); await q.reload(); ok(await said(q, '다시 로그인'), '비밀번호를 바꾸면 다른 브라우저는 다시 로그인');
  down = true; await p2.reload(); ok(await said(p2, '연결하지 못했습니다'), '서버가 답하지 않으면 다시 시도 안내'); down = false; await p2.click('[data-mb=again]'); await opened(p2);
  const p3 = await c.newPage(); await p3.goto(base); await opened(p3); await p3.click('#mbMe [data-a=out]'); await p3.waitForSelector('#mbForm'); await p2.waitForSelector('#mbForm'); ok(await locked(p2) && await locked(p3), '로그아웃하면 다른 탭도 잠김');
  // 괴롭힘 판례 탭: 정해 둔 회원에게만
  const bl = q => q.locator('#sideNav [data-mode=bully]').count();
  { const q = await (await ctx0()).newPage(); await q.goto(base + '#bully'); await q.waitForSelector('#mbForm'); ok(!await bl(q) && !await q.locator('#bullyWrap').isVisible(), '로그인 전에는 괴롭힘 판례 탭이 없음');
    await login(q, 'hong', 'pw2'); await opened(q); await q.waitForFunction(() => !location.hash); await q.evaluate(() => { location.hash = '#bully'; }); await q.waitForTimeout(400);
    ok(!await bl(q) && !await q.locator('#bullyWrap').isVisible() && !(await q.locator('body').innerText()).includes('괴롭힘 판례'), '다른 회원에게는 탭도, #bully 주소도, 이름도 안 나옴'); }
  // 관리
  await join(p3, 'hong2', '홍길동', APP); await said(p3, '가입했습니다');
  { const q = await (await ctx0()).newPage(); await q.goto(base + '#bully'); await login(q, 'HONG2', 'pw1'); await opened(q); await q.waitForSelector('#sideNav [data-mode=bully].on');
    ok(await q.locator('#bullyWrap input[type=password]').isVisible(), '정해 둔 회원은 탭이 보이고 관리자 비밀번호를 물음'); await q.click('#sideNav [data-mode=case]'); await q.click('#sideNav [data-mode=bully]'); ok(await q.locator('#bullyWrap').isVisible(), '탭을 눌러 엶');
    await q.click('#mbMe [data-a=out]'); await q.waitForSelector('#mbForm'); ok(!await bl(q), '로그아웃하면 탭이 사라짐'); }
  await p3.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="tst" class="st-box wide" style="position:fixed;inset:40px;z-index:999"></div>'); NLRC_MEMBER.mount(document.getElementById('tst')); });
  await p3.fill('#tst input', 'x'); await p3.click('#tst [type=submit]'); await p3.waitForFunction(() => /맞지 않/.test(document.querySelector('#tst .st-err').textContent)); ok(true, '회원 관리 비밀번호가 틀리면 막힘');
  await p3.fill('#tst input', ADM); await p3.click('#tst [type=submit]'); await p3.waitForSelector('#tst tbody tr'); ok(await p3.locator('.mb-dup').count() === 2, '이름이 같은 가입을 표시'); await p3.locator('#tst').screenshot(shots ? { path: path.join(shots, '4_회원관리.png') } : {});
  await p3.locator('#tst tr', { hasText: 'hong2' }).locator('[data-a=stop]').click(); await p3.waitForSelector('#tst .st-no');
  await login(p2, 'hong2', 'pw1'); ok(await said(p2, '정지'), '정지한 회원은 로그인 안 됨');
  const row = p3.locator('#tst tr', { hasText: '정상' }); await row.locator('[data-a=reset]').click(); await row.locator('[data-a=reset]').click();
  const tmp = await p3.waitForFunction(() => (document.querySelector('#tst .st-err').textContent.match(/임시 비밀번호: (\S+)/) || [])[1]).then(h => h.jsonValue());
  await login(p2, 'hong', tmp); await opened(p2); ok(true, '임시 비밀번호로 로그인');
  await p2.click('#mbMe [data-a=info]'); await p2.fill('#mbL', tmp); await p2.click('[data-f=leave] [type=submit]'); await p2.waitForSelector('#mbForm'); ok(grid.length === 2, '탈퇴하면 시트에서 지워짐');
  for (let i = 0; i < 10; i++) g.doPost({ postData: { contents: JSON.stringify({ t: 'login', id: 'hong2', p: '0'.repeat(64) }) } });
  ok(/여러 번 틀려/.test(g.doPost({ postData: { contents: JSON.stringify({ t: 'login', id: 'hong2', p: '0'.repeat(64) }) } })), '10번 틀리면 잠시 막힘');
  ok(!/app-test/.test(g.doPost({ postData: { contents: JSON.stringify({ t: 'me', token: 'a.1.9999999999999.b' }) } })), '꾸며 낸 로그인 표로는 자료 비밀번호를 받지 못함');
  g.APPROVE = true; await join(p3.context() && q, 'kim', '김가상', APP); ok(await said(q, '승인 전에도'), '승인제: 가입하면 쓸 수 있는 기한을 안내'); await login(q, 'kim', 'pw1'); await opened(q); ok(/승인 전, .*까지/.test(await q.locator('#mbMe').innerText()), '승인제: 7일 안에는 승인 없이 사용'); await shot(q, '8_승인전_화면');
  const kim = grid.at(-1); kim[4] = new Date(Date.now() - 7 * 86400000 + 60000); await q.reload(); await opened(q); kim[4] = new Date(Date.now() - 7 * 86400000 - 1000); await q.reload(); ok(await said(q, '7일이 지났습니다') && await locked(q), '승인제: 7일이 지나면 쓰던 사람도 막힘');
  await login(q, 'kim', 'pw1'); ok(await said(q, '7일이 지났습니다') && await locked(q), '승인제: 7일이 지나면 로그인 안 됨'); await p3.evaluate(() => { document.getElementById('tst').innerHTML = ''; document.getElementById('tst').style.bottom = 'auto'; NLRC_MEMBER.mount(document.getElementById('tst')); }); await p3.waitForSelector('#tst .st-wait'); if (shots) await p3.locator('#tst').screenshot({ path: path.join(shots, '4_회원관리.png') }); g.doPost({ postData: { contents: JSON.stringify({ t: "admin", pw: ADM, act: "ok", no: grid.at(-1)[0] }) } }); await login(q, "kim", "pw1"); await opened(q); ok(!/승인 전/.test(await q.locator('#mbMe').innerText()), '승인제: 기한이 지났어도 승인하면 다시 사용'); g.APPROVE = false;
  // 휴대폰 폭
  const m = await (await ctx0({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 })).newPage(); await m.goto(base); await m.waitForSelector('#mbForm'); await m.click('[data-mb=join]'); ok(await m.evaluate(() => document.documentElement.scrollWidth <= 375), '휴대폰 폭에서 옆으로 넘치지 않음'); await shot(m, '5_휴대폰_회원가입');
  await m.click('[data-mbpriv]'); await shot(m, '6_처리방침');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
  // API 를 비워 두면 지금 화면 그대로
  process.env.OFF = '1'; const o = await (await ctx0()).newPage(); await o.goto(base); await o.fill('#pw', 'zz'); await o.click('#pwBtn'); await o.waitForFunction(() => /맞지 않/.test(document.getElementById('pwErr').textContent)); await o.fill('#pw', APP); await o.click('#pwBtn'); await opened(o); ok(!await o.locator('#mbMe,#mbBox').count(), 'OPEN 이 false 면 공용 비밀번호 화면'); await o.goto(base + '?member=test'); await o.waitForSelector('#mbForm'); ok(true, 'OPEN 이 false 여도 시험 주소에서는 로그인 화면이 나옴');
} catch (e) { bad++; console.log('FAIL', e.message.split('\n').slice(0, 6).join('\n')); }
await br.close(); srv.close(); console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
