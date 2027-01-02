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
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }), getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) },
  ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19),
    computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => bytes(crypto.createHash('sha256').update(v).digest()) } };
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(root, 'tools/member/Code.gs'), 'utf8').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM), g); g.RANK_TABLE = { '홍길동': { rank: '책임노무사', role: '팀장' }, '박파트': { rank: '파트너', role: '' }, '*': { rank: '담당노무사' } }; g.setup(); g.APPROVE = false;   // 승인제는 뒤에서 따로 점검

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
const ctx0 = async o => { const c = await br.newContext({ viewport: { width: 1280, height: 860 }, ...o }); c.setDefaultTimeout(8000); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort()); return c; };
const locked = p => p.locator('#lock').isVisible(), opened = p => p.waitForFunction(() => document.getElementById('lock').style.display === 'none', null, { timeout: 20000 });
const said = (p, t) => p.waitForFunction(t => [...document.querySelectorAll('.mb-msg,.mb-wait')].some(e => e.textContent.includes(t)), t, { timeout: 15000 }).then(() => true, () => false);
const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
const join = async (p, id, name, app, pw = 'pw1', more) => { await p.click('[data-mb=join]'); await p.fill('#mbApp', app); await p.fill('#mbName', name); await p.fill('#mbMail', 'a@example.com'); await p.fill('#mbTeam', '자문1팀'); await p.fill('#mbId', id); await p.fill('#mbPw', pw); await p.fill('#mbPw2', pw); await p.check('#mbT'); await p.check('#mbP'); if (more) await more(); await p.click('#mbForm [type=submit]'); };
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
  ok(grid[1][15] === '책임노무사' && /팀장\s*홍길동 님 책임노무사 \/ 자문1팀/.test(await p2.locator('#mbMe').innerText()), '이름 앞에 직책 메달, 옆에 직급/팀');
  await p2.click('#mbMe [data-a=info]'); await shot(p2, '9_내정보'); ok(await p2.evaluate(() => document.activeElement.matches('dialog.mb-dlg') && getComputedStyle(document.activeElement).outlineStyle === 'none'), '창을 열어도 닫기 단추에 테두리가 없음'); await p2.keyboard.press('Tab'); ok(await p2.evaluate(() => document.activeElement.matches('.mb-x') && getComputedStyle(document.activeElement).outlineWidth === '2px'), '키보드로 가면 닫기 단추에 얇은 초록 테두리'); await shot(p2, '9c_키보드'); await p2.fill('#mbMail', 'b@example.com,c@example.com'); await p2.evaluate(() => { document.getElementById('mbMail').type = 'text'; }); await p2.click('[data-f=profile] [type=submit]'); ok(await said(p2, '이메일 주소를 확인'), '주소가 여럿이거나 틀리면 거절');
  await p2.fill('#mbMail', 'b@example.com'); await p2.fill('#mbTeam', '자문2팀'); await p2.click('[data-f=profile] [type=submit]'); ok(await said(p2, '저장했습니다') && grid[1][10] === 'b@example.com' && grid[1][12] === '자문2팀', '내 정보에서 변경');
  { ok(!await p2.locator('#mbRank,#mbRole').count() && /직급: 책임노무사, 직책: 팀장/.test(await p2.locator('.mb-dlg').innerText()) && await p2.locator('label[for=mbTeam] .mb-rq').count() === 1 && await p2.locator('.mb-rq').first().evaluate(e => getComputedStyle(e).color) === 'rgb(198, 40, 40)', '직급과 직책은 보이기만 하고 고를 수 없음. 필수 칸에 빨간 *');
    await p2.fill('#mbTeam', ''); await p2.click('[data-f=profile] [type=submit]'); ok(await p2.locator('#mbTeam:invalid').count() === 1 && grid[1][12] === '자문2팀', '준파트너 미만은 팀이 비면 저장 안 됨');
    const call = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), tk = await p2.evaluate(() => localStorage.getItem('nlrcMember'));
    ok(!call({ t: 'profile', token: tk, agree: true, mail: 'b@example.com', team: '' }).ok && call({ t: 'profile', token: tk, agree: true, mail: 'b@example.com', rank: '파트너', role: '대표', team: '자문2팀' }).ok && call({ t: 'me', token: tk }).profile.rank === '책임노무사' && grid[1][11] === '팀장' && grid[1][15] === '책임노무사', '화면이 직급·직책을 보내도 쓰지 않음');
    const dv = id => crypto.pbkdf2Sync('p', id, 1, 32, 'sha256').toString('hex'), jn = (id, name, team) => call({ t: 'join', id, name, p: dv(id), app: APP, agree: true, mail: 'c@example.com', team }).ok, me = id => call({ t: 'login', id, p: dv(id) }).profile;
    ok(!jn('na', '나머지', '') && jn('na', '나머지', '자문1팀') && jn('pa', '박 파트', '') && me('na').rank === '담당노무사' && me('na').role === '' && me('pa').rank === '파트너' && me('pa').free === true, '이름에 맞는 직급, 나머지는 기본 직급. 팀은 준파트너부터 선택');
    grid[3][15] = '파트너보'; grid[3][11] = '전에 적은 직책'; me('pa'); ok(grid[3][15] === '파트너' && grid[3][11] === '', '로그인하면 시트의 옛 값도 맞춤');
    ok(!Object.keys(call({ t: 'info' })).includes('table') && !JSON.stringify([call({ t: 'info' }), call({ t: 'me', token: tk }), me('na')]).includes('박파트') && JSON.parse(props.RANK_TABLE)['홍길동'], '표는 응답에 나오지 않고 스크립트 속성에 남음');
    g.RANK_TABLE = null; vm.runInContext('TABLE_ = null', g); ok(me('na').rank === '담당노무사', '표가 빈 코드를 붙여도 그대로'); grid.length = 2; }
  await p2.click('.mb-x');
  // 비밀번호 바꾸기: 다른 브라우저의 로그인은 풀림
  await login(q, 'hong', 'pw1'); await opened(q);
  await p2.click('#mbMe [data-a=info]'); await p2.fill('#mbO', 'pw1'); await p2.fill('#mbN', 'pw2'); await p2.fill('#mbN2', 'pw2'); await p2.click('[data-f=pw] [type=submit]'); ok(await said(p2, '바꿨습니다'), '비밀번호 바꾸기');
  await p2.reload(); await opened(p2); await q.reload(); ok(await said(q, '다시 로그인'), '비밀번호를 바꾸면 다른 브라우저는 다시 로그인');
  down = true; await p2.reload(); ok(await said(p2, '연결하지 못했습니다'), '서버가 답하지 않으면 다시 시도 안내'); down = false; await p2.click('[data-mb=again]'); await opened(p2);
  const p3 = await c.newPage(); await p3.goto(base); await opened(p3); await p3.click('#mbMe [data-a=out]'); await p3.waitForSelector('#mbForm'); await p2.waitForSelector('#mbForm'); ok(await locked(p2) && await locked(p3), '로그아웃하면 다른 탭도 잠김');
  // 괴롭힘 판례 탭: 정해 둔 회원에게만
  const bl = q => q.locator('#sideNav [data-mode=bully]').count();
  { const q = await (await ctx0()).newPage(); await q.goto(base + '#bully'); await q.waitForSelector('#mbForm'); ok(!await bl(q) && !await q.locator('#bullyWrap').isVisible(), '로그인 전에는 괴롭힘 판례 탭이 없음');
    await login(q, 'hong', 'pw2'); await opened(q); await q.waitForFunction(() => location.hash === '#main'); await q.evaluate(() => { location.hash = '#bully'; }); await q.waitForTimeout(400);
    ok(!await bl(q) && !await q.locator('#bullyWrap').isVisible() && !(await q.locator('body').innerText()).includes('괴롭힘 판례'), '다른 회원에게는 탭도, #bully 주소도, 이름도 안 나옴'); }
  // 관리
  await join(p3, 'hong2', '홍길동', APP); await said(p3, '가입했습니다');
  { const q = await (await ctx0()).newPage(); await q.goto(base + '#bully'); await login(q, 'HONG2', 'pw1'); await opened(q); await q.waitForSelector('#sideNav [data-mode=bully]'); await q.evaluate(() => { location.hash = '#bully'; }); await q.waitForSelector('#sideNav [data-mode=bully].on');
    ok(await q.locator('#bullyWrap input[type=password]').isVisible(), '정해 둔 회원은 탭이 보이고 관리자 비밀번호를 물음'); await q.click('#sideNav [data-mode=case]'); await q.click('#sideNav [data-mode=bully]'); ok(await q.locator('#bullyWrap').isVisible(), '탭을 눌러 엶');
    await q.click('#mbMe [data-a=out]'); await q.waitForSelector('#mbForm'); ok(!await bl(q), '로그아웃하면 탭이 사라짐'); }
  await p3.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="tst" class="st-box wide" style="position:fixed;inset:40px;z-index:999"></div>'); NLRC_MEMBER.mount(document.getElementById('tst')); });
  await p3.fill('#tst input', 'x'); await p3.click('#tst [type=submit]'); await p3.waitForFunction(() => /맞지 않/.test(document.querySelector('#tst .st-err').textContent)); ok(true, '회원 관리 비밀번호가 틀리면 막힘');
  await p3.fill('#tst input', ADM); await p3.click('#tst [type=submit]'); await p3.waitForSelector('#tst tbody tr'); ok(await p3.locator('.mb-dup').count() === 2, '이름이 같은 가입을 표시'); await p3.locator('#tst').screenshot(shots ? { path: path.join(shots, '4_회원관리.png') } : {});
  { const r = p3.locator('#tst tr', { hasText: 'hong2' }); await r.locator('[data-a=team]').click(); await r.locator('.mb-tf input').fill('자문 3팀'); await shot(p3, '회원관리_팀_조정'); await r.locator('.mb-tf [type=submit]').click(); await p3.waitForFunction(() => /소속팀을 「자문 3팀」/.test(document.querySelector('#tst .st-err').textContent)); ok(/자문 3팀/.test(await r.textContent()), '회원 관리에서 소속팀 조정'); await r.locator('[data-a=team]').click(); await r.locator('[data-a=tx]').click(); ok(await p3.locator('.mb-tf').count() === 0, '취소하면 그대로'); }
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
  // 생일(선택 항목)과 알림창. 서버의 오늘은 시험에서 정합니다
  { const day = d => { g.Date = class extends Date { constructor(...a) { a.length ? super(...a) : super(d + 'T03:00:00Z'); } }; }, call = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } }));
    const is = (d, k, t) => g.isBday_(d, k, t);
    ok(is('02-29', '양력', '2027-02-28') && !is('02-29', '양력', '2028-02-28') && is('02-29', '양력', '2028-02-29'), '양력 2월 29일은 평년에 2월 28일');
    ok(is('01-01', '음력', '2027-02-07') && is('05-01', '음력', '2028-05-24') && !is('05-01', '음력', '2028-06-23') && is('05-01', '음력 윤달', '2028-06-23') && !is('05-01', '음력 윤달', '2028-05-24'), '음력과 윤달을 양력 날짜로 바꿈');
    { const f = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric', timeZone: 'UTC' }); let no = 0; for (let t = Date.UTC(2026, 1, 17); t < Date.UTC(2051, 0, 1); t += 864e5) { const x = Object.fromEntries(f.formatToParts(t).map(v => [v.type, v.value])), l = g.lunar_(new Date(t).toISOString().slice(0, 10)); if (`${l.m}${l.leap ? 'bis' : ''}/${l.d}` !== `${x.month}/${x.day}`) no++; } ok(!no, '음력 표가 2050년까지 날마다 ICU 달력과 같음'); }
    const b = await (await ctx0({ deviceScaleFactor: 2 })).newPage(); b.on('pageerror', e => errs.push(e.message)); await b.goto(base); await b.click('[data-mb=join]'); await b.waitForSelector('#mbBM');
    await join(b, 'lee', '이가상', APP, 'pw1', async () => { await b.selectOption('#mbBK', '음력'); await b.selectOption('#mbBM', '01'); }); ok(await said(b, '월과 일을 모두'), '생일을 덜 적으면 안내'); await b.selectOption('#mbBD', '01'); await b.click('#mbForm [type=submit]'); ok(await said(b, '비워 두세요'), '동의 없이 생일을 적으면 안내');
    await b.check('#mbBA'); await shot(b, '10_가입_생일칸'); await b.click('#mbForm [type=submit]'); ok(await said(b, '가입했습니다') && grid.at(-1)[13] === '01-01' && grid.at(-1)[14] === '음력', '생일과 음력 표시를 저장');
    await join(b, 'park', '박가상', APP); ok(await said(b, '가입했습니다') && grid.at(-1)[13] === '', '생일을 비워도 가입됨');
    ok(!call({ t: 'join', id: 'x1', name: '가상', p: '0'.repeat(64), app: APP, agree: true, birth: { d: '02-30', k: '양력' }, birthAgree: true }).ok && !call({ t: 'join', id: 'x1', name: '가상', p: '0'.repeat(64), app: APP, agree: true, birth: { d: '02-03', k: '양력' } }).ok, '없는 날짜와 동의 없는 생일은 서버에서도 거절');
    const pop = b.locator('.mb-bday'); day('2027-02-06'); await login(b, 'park', 'pw1'); await opened(b); await b.waitForTimeout(400); ok(!await pop.count(), '생일이 아닌 날에는 알림창이 없음');
    day('2027-02-07'); await b.reload(); await opened(b); await pop.waitFor(); ok(/2월 7일/.test(await pop.innerText()) && /오늘은 이가상 님의 생일입니다/.test(await pop.innerText()), '음력 생일 당일 로그인하면 알림창'); await shot(b, '11_생일_알림창'); await pop.locator('.mb-x2').click(); await b.reload(); await opened(b); await b.waitForTimeout(400); ok(!await pop.count(), '같은 날 다시 열면 또 뜨지 않음');
    await b.click('#mbMe [data-a=info]'); ok(!await b.locator('#mbBA').isChecked(), '전에 가입한 회원도 내 정보에 생일 칸'); await b.selectOption('#mbBM', '02'); await b.selectOption('#mbBD', '07'); await b.check('#mbBA'); await b.click('[data-f=birth] [type=submit]'); ok(await said(b, '저장했습니다') && grid.at(-1)[13] === '02-07', '내 정보에서 생일 저장'); await b.locator('[data-f=birth]').scrollIntoViewIfNeeded(); await shot(b, '12_내정보_생일'); await b.click('.mb-x');
    await b.reload(); await opened(b); await pop.waitFor(); ok(/박가상 님, 생일을 축하합니다/.test(await pop.innerText()) && /이가상 님도 오늘 생일/.test(await pop.innerText()), '본인 생일이면 축하 문구'); await pop.locator('.mb-x2').click();
    grid.find(r => r[1] === 'lee')[3] = '정지'; await b.evaluate(() => localStorage.removeItem('nlrcBday')); await b.reload(); await opened(b); await pop.waitFor(); ok(!/이가상/.test(await pop.innerText()), '정지한 회원의 생일은 알리지 않음'); await pop.locator('.mb-x2').click();
    await b.click('#mbMe [data-a=info]'); await b.selectOption('#mbBM', ''); await b.selectOption('#mbBD', ''); await b.click('[data-f=birth] [type=submit]'); ok(await said(b, '생일을 지웠습니다') && grid.at(-1)[13] === '' && grid.at(-1)[14] === '', '내 정보에서 생일 지우기');
    g.Date = Date; const w = g.lunar_; g.lunar_ = () => { throw 1; }; grid.at(-1)[13] = '01-01'; grid.at(-1)[14] = '음력'; await b.reload(); await opened(b); ok(true, '생일 계산이 잘못되어도 로그인은 됨'); g.lunar_ = w; }
  // 휴대폰 폭
  const m = await (await ctx0({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 })).newPage(); await m.goto(base); await m.waitForSelector('#mbForm'); await m.click('[data-mb=join]'); ok(await m.evaluate(() => document.documentElement.scrollWidth <= 375), '휴대폰 폭에서 옆으로 넘치지 않음'); await shot(m, '5_휴대폰_회원가입');
  await m.click('[data-mbpriv]'); await shot(m, '6_처리방침');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
  // API 를 비워 두면 지금 화면 그대로
  process.env.OFF = '1'; const o = await (await ctx0()).newPage(); await o.goto(base); await o.fill('#pw', 'zz'); await o.click('#pwBtn'); await o.waitForFunction(() => /맞지 않/.test(document.getElementById('pwErr').textContent)); await o.fill('#pw', APP); await o.click('#pwBtn'); await opened(o); ok(!await o.locator('#mbMe,#mbBox').count(), 'OPEN 이 false 면 공용 비밀번호 화면'); await o.goto(base + '?member=test'); await o.waitForSelector('#mbForm'); ok(true, 'OPEN 이 false 여도 시험 주소에서는 로그인 화면이 나옴');
} catch (e) { bad++; console.log('FAIL', e.message.split('\n').slice(0, 6).join('\n')); }
await br.close(); srv.close(); console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
