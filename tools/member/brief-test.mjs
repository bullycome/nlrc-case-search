// 오늘 브리핑 점검. 구글 기능을 흉내 낸 환경에서 지어낸 회원으로 서버가 보내는 것과 화면을 확인합니다.
// 사용법: node tools/member/brief-test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto'; import zlib from 'node:zlib';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(here, '../../docs'), shots = process.argv[2], APP = 'app-test', ADM = 'adm-test', VPW = 'vault-test', TOP = 'top-test';

/* 구글 Apps Script 흉내 */
const books = {}, props = { OF_BOOK_leave: 'S', OF_BOOK_plan: 'S', OF_BOOK_work: 'S' }, cache = {}, kicked = [], bytes = b => [...b].map(x => x > 127 ? x - 256 : x), strip = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v; let lock = false;
const mk = grid => ({ getLastRow: () => grid.length, appendRow: v => { grid.push([...v].map(strip)); }, deleteRow: n => { grid.splice(n - 1, 1); }, setFrozenRows() { }, getMaxColumns: () => 40, getMaxRows: () => 1000,
  getRange: (r, c, nr = 1, nc = 1) => { const o = { getValues: () => grid.slice(r - 1, r - 1 + nr).map(x => Array.from({ length: nc }, (_, i) => x[c - 1 + i] ?? '')), setValue: v => { grid[r - 1][c - 1] = strip(v); return o; }, setValues: v => { v.forEach((x, i) => { grid[r - 1 + i] ||= []; x.forEach((y, j) => { grid[r - 1 + i][c - 1 + j] = strip(y); }); }); return o; }, setFontWeight: () => o }; return o; } });
const ss = { getId: () => 'S', getUrl: () => 'S', getSheetByName: n => books[n] ? mk(books[n]) : null, insertSheet: n => { books[n] = []; return mk(books[n]); } };
const g = { console, MailApp: { getRemainingDailyQuota: () => 100, sendEmail() { } }, Date, Logger: { log() { } }, SpreadsheetApp: { create: () => ss, openById: () => ss, flush() { } },
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }), getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { if (lock) throw new Error('nested lock'); lock = true; }, releaseLock() { lock = false; } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, base64Encode: b => Buffer.from(b).toString('base64'), gzip: b => ({ getBytes: () => zlib.gzipSync(Buffer.from(b.d)) }), newBlob: d => ({ d }), formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19),
    computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => bytes(crypto.createHash('sha256').update(v).digest()) } };
vm.createContext(g); const src = f => fs.readFileSync(path.join(here, f + '.gs'), 'utf8');
vm.runInContext(src('Code').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM) + ['Office', 'Chat', 'Opinion', 'Work', 'Perm', 'News', 'Point', 'Qna', 'Form'].map(src).join('\n'), g); g.setup(); g.APPROVE = false;
const unset = g.chUnset_; g.chUnset_ = () => false; g.chatOut_ = (m, gone) => { kicked.push(m.id + (gone ? '-' : '')); };
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), T = {}, as = (k, t, act, o = {}) => post({ t, token: T[k], act, ...o }), top = (act, o = {}) => as('choi', 'office', act, { pw: ADM, ...o }), adm = (act, o = {}) => post({ t: 'office', pw: ADM, act, ...o });
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const dv = id => crypto.pbkdf2Sync('p', 'nlrc-member-v1:' + id, 250000, 32, 'sha256').toString('hex');
for (const [id, name, team] of [['kim', '김가상', '자문 1팀'], ['lee', '이가상', '자문 1팀'], ['park', '박가상', '자문 2팀'], ['choi', '최가상', '자문 2팀']]) { post({ t: 'join', id, name, p: dv(id), app: APP, agree: true, mail: id + '@example.com', team }); T[id] = post({ t: 'login', id, p: dv(id) }).token; }
const list = () => adm('adminPerm').members, num = Object.fromEntries(list().map(x => [x.id, x.no])), one = id => list().find(x => x.id === id);
const save = (id, o) => top('adminPermSave', { no: num[id], on: [], grade: '', wteam: '', ...o }), perm = r => r.code === 'perm';

const rowOf = id => books['회원'].find(r => r[1] === id), news = (k, act, o = {}) => post({ t: 'news', token: T[k], act, ...o }), skip = s => { const k = 'NW_' + num[s]; if (cache[k]) cache[k] = String(Number(cache[k]) - 600e3); };
const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), mon = plus(day, 7 - (new Date(day).getUTCDay() + 6) % 7);
g.RANK_TABLE = { '박가상': { rank: '파트너', badge: '관리자' }, '최가상': { rank: '파트너', owner: true }, '표팀장': { rank: '책임가상', role: '팀장' }, '*': { rank: '담당노무사' } }; g.TABLE_ = null;
const grade = () => JSON.stringify([books['업무현황 권한'], books['의견서 권한'], books['기능 권한'], books['결재라인']]);

/* 서버 */
const of = (k, act, o = {}) => as(k, 'office', act, o), W = (title, o) => ({ st: '진행중', from: day, title, co: '가상전자', con: [], per: [], ...o });
of('kim', 'outadd', { day, name: '김가상', place: '가상전자', time: '14:00~16:00', memo: '면담', mates: '이가상' }); of('kim', 'outadd', { day, name: '김가상', room: g.OF_ROOMS[0], time: '10:00~11:00' }); of('park', 'outadd', { day, name: '박가상', place: '나가상', time: '09:00~10:00' }); of('kim', 'outadd', { day: plus(day, 1), name: '김가상', place: '내일가상', time: '09:00~10:00' });
const doc = (k, name, kind, from, to, st) => g.ofSheet_(g.OF_DOC).appendRow(["'" + k + from, new Date(), "'" + num[k], "'" + name, '', kind, "'" + from, "'" + to, st, '숨길 사유']);
doc('kim', '김가상', '연차휴가', plus(day, 3), plus(day, 4), '승인'); doc('kim', '김가상', '연차휴가', plus(day, -3), plus(day, -3), '승인'); doc('kim', '김가상', '경조휴가', plus(day, 9), plus(day, 9), '반려'); doc('park', '박가상', '반차(오전)', day, day, '승인'); doc('choi', '최가상', '경조휴가', plus(day, -1), plus(day, 1), '승인'); doc('lee', '이가상', '연차휴가', day, day, '진행');
of('kim', 'workadd', { items: [W('구제신청'), W('끝난 업무', { st: '완료', to: day }), W('과제 없는 업무')] }); of('park', 'workadd', { items: [W('남의 업무', { per: ['김가상'] })] });
const item = (k, t) => of(k, 'worklist').items.find(x => x.v.title === t).id, tk = (k, t, text, due) => of(k, 'worktask', { do: 'add', id: item(k, t), text, due }).task;
const late = tk('kim', '구제신청', '비교표', plus(day, -1)); tk('kim', '구제신청', '초안', day); tk('kim', '구제신청', '나중 <b>일</b>', plus(day, 5)); tk('kim', '끝난 업무', '안 나옴', day); tk('park', '남의 업무', '못 보는 과제', day);
{ const b = of('kim', 'brief'); ok(b.ok && b.outs.map(x => x.time).join() === '10:00~11:00,14:00~16:00' && of('lee', 'brief').outs.map(x => x.place).join() === '가상전자' && post({ t: 'office', act: 'brief' }).code === 'login', '오늘의 본인 일정만 시간 순서로, 동행자로 적힌 것도 나옴');
  ok(b.mine.length === 1 && b.mine[0].st === '승인' && JSON.stringify(b.off) === '[{"name":"박가상","half":"오전"},{"name":"최가상","half":""}]' && !/경조|숨길/.test(JSON.stringify(b)) && of('lee', 'brief').mine[0].st === '진행', '앞으로의 본인 휴가와 오늘 휴가인 사람. 다른 회원의 휴가 종류와 사유는 보내지 않음');
  ok(b.works.length === 1 && b.works[0].title === '구제신청' && b.works[0].t.length === 3, '진행중인 본인 업무의 세부과제만'); save('park', { off: ['work', 'leave', 'outing'] }); const p = of('park', 'brief'); ok(p.ok && p.works === null && p.mine === null && p.outs === null && !p.off.length, '막힌 탭의 내용은 보내지 않음'); save('park', { off: [] }); }

/* 결재: 1주일 안에 올린 것, 오래전에 올려 이번 주에 반려된 것, 오래된 것, 김가상이 결재한 것과 결재할 것 */
{ const ago = n => new Date(Date.now() - n * 864e5), put = (who, name, kind, at, st, steps) => g.ofSheet_(g.OF_DOC).appendRow(["'d" + books['휴가 등 신청'].length, at, "'" + num[who], "'" + name, '', kind, "'" + plus(day, 20), "'" + plus(day, 21), st, '사유', ...steps.flatMap(([w, n, r, t]) => ["'" + num[w], "'" + n, r || '', t || '', ''])]);
  put('kim', '김가상', '공가', ago(2), '진행', [['lee', '이가상', '승인', ago(1)], ['park', '박가상']]); put('kim', '김가상', '보건휴가', ago(20), '반려', [['lee', '이가상', '반려', ago(3)]]); put('kim', '김가상', '오래된휴가', ago(30), '승인', [['lee', '이가상', '승인', ago(29)]]);
  put('lee', '이가상', '포상휴가', ago(4), '승인', [['kim', '김가상', '승인', ago(2)]]); put('lee', '이가상', '예전휴가', ago(40), '승인', [['kim', '김가상', '승인', ago(39)]]); put('park', '박가상', '대기휴가', ago(9), '진행', [['kim', '김가상']]); }

/* 화면 */
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), key = crypto.pbkdf2Sync(APP, Buffer.from(html.match(/EMBED_SALT="([^"]+)"/)[1], 'base64'), 250000, 32, 'sha256'), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([iv, ci.update(zlib.gzipSync(JSON.stringify({ fetchedAt: '2099-01-01', yoji: [], main: [], overrides: {}, cfg: {} }))), ci.final(), ci.getAuthTag()]).toString('base64');
const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' }; let old = false;
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]), body = f => { let b = ''; q.on('data', d => b += d).on('end', () => s.end(f(b))); };
  if (u === '/api') return body(b => old && /adminPerm/.test(b) ? '{"ok":false,"error":"알 수 없는 요청입니다."}' : g.doPost({ postData: { contents: b } }));
  if (u === '/vault') return body(b => JSON.stringify(JSON.parse(b).pw === VPW ? { ok: true } : { ok: false, auth: true, error: '비밀번호가 맞지 않습니다.' }));
  if (u === '/log') return body(b => JSON.stringify(/"t":"admin"/.test(b) ? { ok: true, live: [], sessions: [], people: [], terms: [], recent: [] } : /"t":"acl"/.test(b) ? { ok: true, mode: 'open', items: [] } : { ok: true }));
  if (u === '/s/data.txt') return s.end(data);
  const f = path.join(docs, u.replace(/^\/s\//, '') || 'index.html'); if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream'); const t = () => fs.readFileSync(f, 'utf8');
  if (/\/(member|vault)\.js$/.test(u)) return s.end(t().replace(/var API = '[^']*'/, `var API = '${u.includes('vault') ? '/vault' : '/api'}'`));
  if (u === '/s/news.js') return s.end(t().replace('TICK = 15', 'TICK = 1').replace('SEND = 5 * 60e3', 'SEND = 3000'));
  if (u === '/s/usage.js') return s.end(t().replace(/var LOG_URL = '[^']*'/, "var LOG_URL = '/log'"));
  if (u === '/s/stats.js') return s.end(t().replace(/var HASH = '\w+'/, `var HASH = '${crypto.pbkdf2Sync(TOP, 'nlrc-admin-v1', 150000, 32, 'sha256').toString('hex')}'`));
  if (u === '/s/bully.js') return s.end(t().replace(/var WHO = '\w+'/, `var WHO = '${crypto.pbkdf2Sync('choi', 'nlrc-bully-tab-v1', 250000, 32, 'sha256').toString('hex')}'`));
  fs.createReadStream(f).pipe(s);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/s/`, br = await chromium.launch(), errs = [];
const open = async (user, hash = '', o) => {
  const c = await br.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, ...o }); c.setDefaultTimeout(8000); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base); await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForFunction(() => document.getElementById('lock').style.display === 'none', null, { timeout: 20000 }); if (hash) await p.evaluate(h => { location.hash = h; }, hash); await p.waitForTimeout(700); return p;
};
const tabs = p => p.evaluate(() => [...document.querySelectorAll('#sideNav .sn-item')].filter(b => b.style.display !== 'none').map(b => b.dataset.mode).join()), vis = (p, q) => p.locator(q).first().isVisible();
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
try {
  const note = text => news('choi', 'noteadd', { text, pop: true }); note('전체 회의\n\n오후 4시'); news('kim', 'agree', { on: true });
  const k = await open('kim'), D = k.locator('#mainWrap'), done = () => books['세부과제'].filter(x => x[6] && x[0] !== '과제번호').length, until = async f => { for (let i = 0; i < 60 && !f(); i++) await k.waitForTimeout(50); return f(); }, hid = () => k.locator('#brSide').isHidden(), on = () => k.evaluate(() => document.querySelector('#sideNav .on').dataset.mode);
  await D.locator('.ev').first().waitFor(); await k.waitForTimeout(300); const t = await D.innerText(), sec = n => D.locator('section', { has: k.locator('h3', { hasText: n }) }).innerText();
  ok(await on() === 'main' && await k.evaluate(() => document.querySelector('#sideNav .sn-item').dataset.mode + location.hash) === 'main#main' && !await k.locator('dialog[open]').count(), '로그인하면 메인화면이 열리고 창은 뜨지 않음');
  ok(await D.locator('.mn-n p').first().innerText() === '전체 회의\n\n오후 4시' && !/약관|undefined|null|NaN/.test(t), '전체공지'); ok(await D.locator('.mn-i h2 b').last().innerText() === '김가상 담당노무사님!' && await D.locator('.mn-i .lv-m svg').count() === 1 && /일정이 2건 있고, 오늘까지 마칠 세부과제가 2개 남았습니다/.test(t) && /기다리는 문서가 1건/.test(t), '인사말과 요약');
  { const now = await D.locator('.day.now').innerText(); ok(/10:00~11:00\s+\S.* 예약/.test(now) && /14:00~16:00\s+가상전자 외근\s+이가상 님 함께, 면담/.test(now) && !/나가상/.test(t), '이번 주 일정은 본인 것만'); const wd = new Date(plus(day, 1)).getUTCDay(); if (wd === 1) { await D.locator('[data-mn=w1]').click(); await D.locator('.ev', { hasText: '내일가상' }).waitFor(); await D.locator('[data-mn=w-1]').click(); } else await D.locator('.ev', { hasText: '내일가상' }).waitFor(); ok(true, '내일 일정도 보이고 다음 주로 넘길 수 있음'); }
  ok(/박가상 님\(오전\), 최가상 님/.test(await sec('휴가')) && /승인/.test(await sec('휴가')), '본인 휴가와 오늘 휴가인 사람'); { const u = await sec('결재'); ok(/박가상 님 대기휴가[^]*결재하기/.test(u) && /내 공가[^]*박가상 님 차례[^]*결재 중/.test(u) && /내 보건휴가[^]*반려/.test(u) && !/오래된휴가|예전휴가/.test(u), '최근 1주일 결재'); }
  ok(await D.locator('.tk-c span', { hasText: '나중 <b>일</b>' }).isVisible() && !await D.locator('.tk-c b').count(), '남은 세부과제 모두'); await D.locator('.tk-c', { hasText: '비교표' }).click(); ok(await D.locator('.tk-c.on span').innerText() === '비교표' && await until(() => done() === 1) && /세부과제가 1개/.test(await D.innerText()), '메인화면에서 체크하면 저장됨'); await shot(k, '1_메인화면'); await k.evaluate(() => scrollTo(0, 9999)); await shot(k, '1_메인화면_아래');
  // 상단 문구, 영상, 집 모양 버튼
  await k.evaluate(() => scrollTo(0, 0)); if (shots) for (const x of [1360, 1060]) { await k.setViewportSize({ width: x, height: 860 }); await k.waitForFunction(() => /^국내 최고/.test(document.getElementById('mnLine').textContent) && document.querySelector('#mnLine span:not(.x) i:last-child'), null, { timeout: 25000 }); await k.waitForTimeout(2900); await shot(k, '0_상단_' + x); await k.waitForFunction(() => /^인간/.test(document.getElementById('mnLine').textContent), null, { timeout: 25000 }); } await k.setViewportSize({ width: 1360, height: 860 });
  await k.waitForFunction(() => document.getElementById('mnLine').textContent === '인간존중의 노사관계를 추구하는 홍익노무법인', null, { timeout: 25000 }); ok(await k.locator('#homeBtn').isHidden() && await k.locator('#modeName').isHidden(), '상단 문구. 메인화면에는 집 모양 버튼이 없음'); const same = () => k.evaluate(() => Math.abs(document.querySelector('.sn-home').offsetHeight - document.querySelector('header').offsetHeight) < 1); ok(await same(), '「메인」 버튼과 상단 바의 높이가 같음');
  await D.locator('.mn-c [data-i="1"]').click(); await k.waitForFunction(() => document.querySelectorAll('.mn-s')[1].classList.contains('on')); ok(await D.locator('.mn-v').count() === 1, '배경 사진 바꾸기'); { const at = []; for (const i of [0, 1, 2]) { await D.locator(`.mn-c [data-i="${i}"]`).click(); await k.waitForFunction(i => document.querySelectorAll('.mn-s')[i].classList.contains('on'), i); await k.waitForTimeout(1500); const x = () => k.evaluate(() => [new DOMMatrix(getComputedStyle(document.querySelector('.mn-s.on img')).transform).m41, performance.now()]), a = await x(); if (shots) await shot(k, '0_사진_' + i); else await k.waitForTimeout(700); const b = await x(); at.push((b[0] - a[0]) / (b[1] - a[1]) * 1000); } ok(at.every(v => v < -2 && v > -8 && Math.abs(v - at[0]) < 1) && !await D.locator('video').count(), '사진 세 장이 같은 방향으로 천천히 움직임 ' + at.map(v => v.toFixed(1)).join()); }
  await k.click('#sideNav [data-mode=interp]'); ok(await D.isHidden() && await k.locator('#homeBtn').isVisible() && await k.locator('#mnLine').isHidden() , '다른 탭에서는 집 모양 버튼이 보임'); ok(await same(), '다른 탭에서도 높이가 같음'); await k.mouse.move(700, 500); await shot(k, '1_다른_탭'); await k.click('#homeBtn'); ok(await on() === 'main' && await D.isVisible(), '집 모양 버튼으로 돌아감');
  // 편지봉투
  ok(await D.locator('.mn-m').isHidden(), '읽지 않은 메시지가 없으면 봉투가 없음'); await k.evaluate(() => { NLRC_CHAT.unread = () => ({ n: 4, rooms: [{ r: 'a', t: '이가상' }, { r: 'b', t: '자문 1팀', g: true }] }); document.dispatchEvent(new CustomEvent('nlrc-unread')); }); ok(/새 메시지 4개\s+이가상 님 등 2곳/.test(await D.locator('.mn-m').innerText()), '봉투에 개수와 보낸 곳'); await shot(k, '1_봉투'); await D.locator('.mn-m').dispatchEvent('click'); ok(await on() === 'chat', '봉투를 누르면 메신저');
  await k.reload(); await k.waitForSelector('#brTab'); await k.waitForTimeout(400); ok(await on() === 'chat' && !await k.locator('dialog[open]').count() && await hid(), '새로 고치면 보던 탭 그대로, 본 공지는 다시 뜨지 않음'); await k.click('#homeBtn');
  await k.hover('#brTab'); await k.waitForSelector('#brSide:not([hidden])'); await k.locator('#brSide .tk-c', { hasText: '비교표' }).waitFor(); await shot(k, '2_오른쪽'); await k.mouse.move(500, 500); await k.waitForTimeout(700); ok(await hid(), '오른쪽에 마우스를 올리면 나오고 벗어나면 들어감');
  await k.click('#brTab'); await k.mouse.move(500, 300); await k.waitForTimeout(700); ok(!await hid(), '누르면 마우스가 벗어나도 그대로'); of('kim', 'outadd', { day, name: '김가상', place: '다가상', time: '17:00~18:00' }); tk('kim', '구제신청', '새 과제', day); note('새 공지'); await k.click('#brSide [data-br=again]'); ok(await k.locator('#brSide', { hasText: '다가상' }).locator('.br-n', { hasText: '새 공지' }).waitFor().then(() => true) && await k.locator('#brSide .tk-c', { hasText: '새 과제' }).count() === 1, '새로고침하면 일정, 과제, 공지가 새로 나옴');
  await k.keyboard.press('Escape'); ok(await hid(), 'Esc로 닫기');
  await k.click('#brTab'); if (!await k.locator('#brSide [data-br=docs]').isVisible()) await k.click('#brSide [data-br=sdocs]'); await k.click('#brSide [data-br=docs]'); ok(await hid() && await k.locator('#sideNav [data-mode=approve]').getAttribute('class').then(c => /on|cur|act/.test(c)), '결재/승인으로 이동');
  // 업무 현황과 서로 따라감
  await k.click('#sideNav [data-mode=work]'); await k.fill('#officeWrap .sh-login input', VPW); await k.click('#officeWrap .sh-login button'); const r = k.locator('.wk-t tr[data-id]', { hasText: '구제신청' }); await r.locator('[data-wk=tk]').click(); await k.click('#brTab'); await k.locator('#brSide .tk-c', { hasText: '초안' }).click(); await k.locator('.tk-l .tk-c.on', { hasText: '초안' }).waitFor(); ok(await r.locator('.tk b').innerText() === '2 / 4', '브리핑에서 체크하면 열려 있는 업무 현황도 바뀜');
  await k.keyboard.press('Escape'); await k.locator('.tk-l .tk-c', { hasText: '새 과제' }).click(); await until(() => done() === 3); await k.click('#brTab'); await k.locator('#brSide .tk-c.on', { hasText: '새 과제' }).waitFor(); ok(true, '업무 현황에서 체크하면 브리핑도 바뀜'); await k.keyboard.press('Escape');
  // 로그아웃했다가 다시 로그인하면 메인화면부터. 다른 탭 주소로 들어오면 그 탭이 열리고, 못 본 공지는 창으로 뜹니다
  await k.click('#mbMe [data-a=out]'); await k.waitForSelector('#mbId'); await k.fill('#mbId', 'kim'); await k.fill('#mbPw', 'p'); await k.click('#mbForm [type=submit]'); await k.waitForSelector('#mainWrap .ev'); ok(await on() === 'main' && !await k.locator('dialog[open]').count(), '다시 로그인하면 메인화면부터');
  { const z = await k.context().newPage(), at = () => z.evaluate(() => document.querySelector('#sideNav .on').dataset.mode + location.hash); await z.goto(base + '#law=000130'); await z.waitForSelector('#mainWrap .ev'); await z.waitForTimeout(500); ok(await at() === 'main#main', '다른 탭 주소로 처음 들어와도 메인화면부터');
    await z.evaluate(() => { location.hash = '#interp'; }); await z.reload(); await z.waitForSelector('#brTab'); await z.waitForTimeout(500); ok(await at() === 'interp#interp', '새로 고칠 때는 보던 탭 그대로');
    await z.evaluate(() => localStorage.clear()); await z.reload(); await z.waitForSelector('#mbId'); await z.fill('#mbId', 'kim'); await z.fill('#mbPw', 'p'); await z.click('#mbForm [type=submit]'); await z.waitForSelector('#mainWrap .ev'); ok(await at() === 'main#main', '로그인이 풀렸다가 다시 로그인해도 메인화면부터'); await z.close(); }
  // 저장 실패
  await k.click('#brTab'); await k.locator('#brSide .tk-c.on', { hasText: '초안' }).waitFor(); const was = g.wkTask_; g.wkTask_ = () => g.fail_('지어낸 오류'); await k.locator('#brSide .tk-c', { hasText: '초안' }).click(); await k.locator('#brSide .br-t', { hasText: '저장하지 못했습니다' }).waitFor(); ok(await k.locator('#brSide .tk-c', { hasText: '초안' }).locator('input').isChecked(), '저장하지 못하면 원래대로'); g.wkTask_ = was;
  // 처음 로그인(동의 창이 먼저), 아무것도 없는 날, 휴대폰
  const ph = await open('choi', '', { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }); await ph.click('.nw-ask [data-y=""]'); const m = ph.locator('#mainWrap'); await m.locator('.day').first().waitFor(); await ph.waitForTimeout(400); ok(/오늘은 등록된 일정이 없고, 오늘까지 마칠 세부과제는 없습니다/.test(await m.innerText()) && /남은 세부과제가 없습니다/.test(await m.innerText()) && await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '휴대폰, 아무것도 없는 날'); ok(/최가상 파트너님!/.test(await m.locator('.mn-i').innerText()) && !await m.locator('.mn-i svg').count(), '시스템 관리자는 그림이 없음');
  { const pic = o => ph.evaluate(o => { const m = NLRC_MEMBER.me(), w = { badge: m.badge, profile: m.profile }; Object.assign(m, o); const h = NLRC_MEMBER.hello('가상'); Object.assign(m, w); return h; }, o); ok(/mb-sg ad/.test(await pic({ badge: '관리자' })) && /mb-sg md two.*파트너\/선임팀장님!/.test(await pic({ profile: { rank: '파트너', role: '선임팀장' } })) && /가상<\/span> 팀장님!/.test(await pic({ profile: { rank: '팀장', role: '팀장' } })), '관리자 왕관, 팀장·선임팀장 메달, 직급/직책'); } await shot(ph, '3_휴대폰'); await ph.tap('#brTab'); ok(await ph.locator('#brSide').isVisible(), '휴대폰에서 오른쪽 열기'); await shot(ph, '4_휴대폰_오른쪽');
  // 막힌 탭은 칸이 없고, 구글 코드가 옛 버전이면 까닭이 나옴
  save('park', { off: ['work', 'leave', 'outing', 'approve', 'chat'] }); const o = await open('park'); await o.click('.nw-ask [data-y=""]'); await o.waitForTimeout(500); ok(!await o.locator('#mainWrap h3').count() && await o.evaluate(() => document.querySelector('#sideNav .on').dataset.mode) === 'main', '막힌 탭의 칸은 나오지 않음'); save('park', { off: [] });
  g.ofBrief_ = () => g.fail_('알 수 없는 요청입니다.'); const o2 = await open('park'); await o2.waitForTimeout(500); ok(/구글 코드를 새 버전으로 배포하면/.test(await o2.locator('.mn-r').innerText()), '구글 코드가 옛 버전이면 까닭이 나옴');
} catch (e) { ok(false, '도중에 멈춤: ' + (e.stack || e)); }
ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
await br.close(); srv.close(); console.log(bad ? bad + '개 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
