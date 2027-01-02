// 회원별 기능 권한 점검. 구글 기능을 흉내 낸 환경에서 지어낸 회원으로 서버의 차단과 관리자 창, 회원 화면을 확인합니다.
// 사용법: node tools/member/perm-test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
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
vm.runInContext(src('Code').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM) + ['Office', 'Chat', 'Opinion', 'Work', 'Perm', 'Point', 'Qna'].map(src).join('\n') + '\nfunction nwCan_() { return false; }', g); g.setup(); g.APPROVE = false;
const unset = g.chUnset_; g.chUnset_ = () => false; g.chatOut_ = (m, gone) => { kicked.push(m.id + (gone ? '-' : '')); };
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), T = {}, as = (k, t, act, o = {}) => post({ t, token: T[k], act, ...o }), adm = (act, o = {}) => post({ t: 'office', pw: ADM, act, ...o });
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const dv = id => crypto.pbkdf2Sync('p', 'nlrc-member-v1:' + id, 250000, 32, 'sha256').toString('hex');
for (const [id, name, team] of [['kim', '김가상', '자문 1팀'], ['lee', '이가상', '자문 1팀'], ['park', '박가상', '자문 2팀'], ['choi', '최가상', '자문 2팀']]) { post({ t: 'join', id, name, p: dv(id), app: APP, agree: true, mail: id + '@example.com', team }); T[id] = post({ t: 'login', id, p: dv(id) }).token; }
const list = () => adm('adminPerm').members, num = Object.fromEntries(list().map(x => [x.id, x.no])), one = id => list().find(x => x.id === id);
const save = (id, o) => { const x = one(id); return adm('adminPermSave', { no: x.no, off: x.off, on: x.on, see: x.see, dl: x.dl, grade: x.grade, wteam: x.wteam, ...o }); }, perm = r => r.code === 'perm';

/* 서버 */
ok(!post({ t: 'office', act: 'adminPerm' }).ok && !as('kim', 'office', 'adminPermSave', { no: num.kim, off: [], on: [] }).ok, '회원 관리 비밀번호가 없으면 권한을 보지도 바꾸지도 못함');
adm('adminWorkSave', { items: [{ no: num.lee, grade: '팀장', team: '자문 1팀' }] }); post({ t: 'opinion', pw: ADM, act: 'perm', no: num.lee, see: true, dl: true });
ok(one('lee').grade === '팀장' && one('lee').see && one('lee').dl && one('kim').grade === '' && !one('kim').see && !one('kim').off.length, '전에 정한 의견서 권한과 업무 현황 권한을 그대로 읽음');
ok(as('kim', 'office', 'worklist').ok && as('kim', 'office', 'workco').ok && as('kim', 'office', 'outs', { ym: '2027-01' }).ok && as('kim', 'office', 'docs').ok && as('kim', 'opinion', 'list').see === false && JSON.stringify(post({ t: 'me', token: T.kim }).perm) === '{"off":[],"on":[]}' && !books['기능 권한'], '정하지 않은 회원은 지금까지와 같음');
const before = JSON.stringify([books['업무현황 권한'], books['의견서 권한']]);
ok(save('lee', { off: ['work.coedit'] }).ok && JSON.stringify([books['업무현황 권한'], books['의견서 권한']]) === before, '다른 기능만 바꾸면 의견서 권한과 업무 현황 권한은 건드리지 않음');
ok(as('lee', 'office', 'workco').ok && perm(as('lee', 'office', 'workcoadd', { co: '가가상' })) && as('kim', 'office', 'workcoadd', { co: '나가상' }).ok, '회원사는 보기만 되고 수정은 거절, 다른 회원은 그대로');
save('kim', { off: ['work.co', 'work.add', 'outing.add', 'chat.file', 'chat.room', 'opinion.add'] });
const W = { st: '진행중', title: '가상 업무' }, OUT = { day: '2027-01-04', name: '김가상', place: '가상', time: '10:00~11:00' };
ok([as('kim', 'office', 'workco'), as('kim', 'office', 'workcoset', { id: 'x', f: 'memo', v: '' }), as('kim', 'office', 'workadd', { items: [W] }), as('kim', 'office', 'outadd', OUT), as('kim', 'chat', 'put'), as('kim', 'chat', 'invite'), as('kim', 'opinion', 'add')].every(perm) && as('kim', 'office', 'worklist').ok && as('kim', 'office', 'outs', { ym: '2027-01' }).ok && as('kim', 'opinion', 'list').ok && !perm(as('kim', 'chat', 'cfg')), '막은 기능만 거절하고 탭은 그대로');
ok(perm(as('kim', 'chat', 'room', { group: true })) && !perm(as('kim', 'chat', 'room', { to: [] })), '단체방 만들기만 막고 1:1 은 그대로');
kicked.length = 0; save('kim', { off: ['leave', 'outing', 'work', 'approve', 'chat', 'opinion'] });
ok([['submit'], ['outs', { ym: '2027-01' }], ['outdel'], ['worklist'], ['workadd'], ['workcodel'], ['docs'], ['decide']].every(([a, o]) => perm(as('kim', 'office', a, o))) && ['list', 'add', 'get'].every(a => perm(as('kim', 'opinion', a))) && ['cfg', 'open', 'get'].every(a => perm(as('kim', 'chat', a))) && as('kim', 'office', 'teams').ok && as('lee', 'office', 'worklist').ok, '탭을 막으면 그 안의 기능도 모두 거절, 「내 정보」의 팀 목록은 그대로');
ok(kicked.join() === 'kim' && !g.rows_().map(g.view_).filter(g.pmChat_()).some(x => x.id === 'kim'), '메신저를 막으면 열린 채팅을 끊고 상대 명단에서도 빠짐'); save('kim', { off: ['chat'] }); ok(kicked.join() === 'kim', '이미 막혀 있으면 다시 끊지 않음');
{ const snap = JSON.stringify(books); ok(!save('kim', { off: ['없는기능'] }).ok && !save('kim', { grade: '사장', off: [] }).ok && !adm('adminPermSave', { no: 'x', off: [], on: [] }).ok && JSON.stringify(books) === snap, '잘못된 값은 거절하고 아무것도 바꾸지 않음'); }
save('kim', { off: [], see: true, dl: true, grade: '파트너', wteam: '' }); ok(as('kim', 'opinion', 'list').dl && as('kim', 'office', 'worklist').grade === '파트너' && books['기능 권한'].length === 3, '의견서와 업무 조회 범위도 한 번에 저장');
save('kim', { off: [], see: false, dl: true }); ok(!as('kim', 'opinion', 'list').see && !one('kim').dl, '검색을 끄면 다운로드도 꺼짐');
post({ t: 'admin', pw: ADM, act: 'del', no: num.lee }); ok(!books['기능 권한'].some(r => r[1] === 'lee') && books['기능 권한'].length === 2, '회원을 삭제하면 권한 줄도 지워짐');
adm('adminSave', { team: '자문 2팀', nos: [num.park] }); ok(one('park').line && !one('kim').line, '결재라인에 있는 회원 표시');
{ const w = { document: { addEventListener() { } } }; w.window = w; vm.createContext(w); vm.runInContext(fs.readFileSync(path.join(docs, 'perm.js'), 'utf8'), w); ok(w.NLRC_PERM.keys().filter(k => !/^opinion\.(see|dl)$/.test(k)).sort().join() === [...g.PM_KEYS].sort().join(), '화면과 서버의 기능 이름이 같음'); }
save('kim', { off: [], see: false, grade: '일반', wteam: '' });

g.chUnset_ = unset;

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
  if (u === '/s/usage.js') return s.end(t().replace(/var LOG_URL = '[^']*'/, "var LOG_URL = '/log'"));
  if (u === '/s/stats.js') return s.end(t().replace(/var HASH = '\w+'/, `var HASH = '${crypto.pbkdf2Sync(TOP, 'nlrc-admin-v1', 150000, 32, 'sha256').toString('hex')}'`));
  if (u === '/s/bully.js') return s.end(t().replace(/var WHO = '\w+'/, `var WHO = '${crypto.pbkdf2Sync('choi', 'nlrc-bully-tab-v1', 250000, 32, 'sha256').toString('hex')}'`));
  fs.createReadStream(f).pipe(s);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/s/`, br = await chromium.launch(), errs = [];
const open = async (user, hash = '', o) => {
  const c = await br.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, ...o }); c.setDefaultTimeout(8000); await c.addInitScript(() => localStorage.setItem('nlrc-updates-hide-until', '9999999999999')); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + hash); await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForFunction(() => document.getElementById('lock').style.display === 'none', null, { timeout: 20000 }); await p.waitForTimeout(700); return p;
};
const tabs = p => p.evaluate(() => [...document.querySelectorAll('#sideNav .sn-item')].filter(b => b.style.display !== 'none').map(b => b.dataset.mode).join()), vis = (p, q) => p.locator(q).first().isVisible();
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
try {
  const a = await open('park'); await a.click('#stAdminBtn'); await a.fill('.st-box input', TOP); await a.click('.st-box [type=submit]'); await a.waitForSelector('.ad-n');
  ok((await a.locator('.ad-n button').allTextContents()).join() === '회원 관리,개인별 권한,결재라인,열람 승인,의견서 열람 기준,업로드 실적,접속자 통계,이용 기록,접속 차단·허용' && await a.locator('.ad-p input[type=password]').count() === 1, '관리자 창이 메뉴로 나뉨');
  await a.fill('.ad-p input', ADM); await a.click('.ad-p [type=submit]'); await a.waitForSelector('.ad-p [data-a=stop]'); ok(!await a.locator('.pm,.of-lines').count(), '회원 관리에는 회원 목록만'); await shot(a, '1_회원_관리');
  await a.click('[data-s=perm]'); await a.waitForSelector('.pm-t'); await a.locator('.pm-l button', { hasText: '박가상' }).click(); ok(await vis(a, '.pm-n'), '결재권자의 결재 탭에 안내'); const box = k => a.locator(`.pm-m [data-k="${k}"]`);
  await a.locator('.pm-l button', { hasText: '최가상' }).click(); ok(await box('bully').isChecked() && !await box('opinion.see').isChecked() && await box('case').isChecked(), '처음 상태: 정해 둔 회원만 괴롭힘 판례가 켜져 있음');
  await a.locator('.pm-l button', { hasText: '김가상' }).click(); ok(!await box('bully').isChecked() && await a.isDisabled('[data-p=save]'), '다른 회원은 꺼져 있고, 바꾸기 전에는 저장할 수 없음');
  await box('opinion.dl').check(); ok(await box('opinion.see').isChecked(), '다운로드를 켜면 검색도 켜짐'); await box('opinion.see').uncheck(); ok(!await box('opinion.dl').isChecked(), '검색을 끄면 다운로드도 꺼짐');
  for (const k of ['case', 'share.dl', 'guide.send', 'work.coedit', 'outing.add', 'chat.room', 'leave']) await box(k).uncheck(); await box('opinion.see').check();
  ok(await box('case.gen').isDisabled() && await a.locator('.pm-l button', { hasText: '김가상' }).locator('i').innerText() === '저장 전' && books['기능 권한'].find(r => r[1] === 'kim')[3] === '', '저장하기 전에는 아무것도 바뀌지 않음');
  await a.locator('.pm-l button', { hasText: '박가상' }).click(); await a.locator('.pm-l button', { hasText: '김가상' }).click(); ok(!await box('case').isChecked(), '다른 회원을 보고 와도 바꾸던 것이 남음'); await shot(a, '2_개인별_권한');
  await a.click('[data-p=save]'); await a.locator('.pm-e', { hasText: '저장했습니다' }).waitFor(); const R = books['기능 권한'].find(r => r[1] === 'kim'); ok(R[3] === 'leave outing.add work.coedit chat.room case guide.send share.dl' && one('kim').see && await a.locator('.pm-l button', { hasText: '김가상' }).locator('i').innerText() === '제한 7', '저장 ' + R[3]);
  await a.locator('.pm-l button', { hasText: '박가상' }).click(); await a.selectOption('.pm-cp', { label: '김가상 (kim)' }); ok(!await box('case').isChecked() && !await box('bully').isChecked() && !one('park').off.length, '다른 회원의 설정을 불러와도 저장 전에는 적용되지 않음'); await a.click('[data-p=undo]'); ok(await box('case').isChecked(), '되돌리기');
  await box('bully').check(); await a.click('[data-p=save]'); await a.locator('.pm-e', { hasText: '저장했습니다' }).waitFor(); await a.locator('.pm-l button', { hasText: '최가상' }).click(); await box('bully').uncheck(); await a.click('[data-p=save]'); await a.locator('.pm-e', { hasText: '최가상 님의 권한을 저장했습니다' }).waitFor(); ok(books['기능 권한'].find(r => r[1] === 'park')[4] === 'bully' && books['기능 권한'].find(r => r[1] === 'choi')[3] === 'bully', '괴롭힘 판례 탭을 켜고 끔');
  for (const [s, q] of [['lines', '.of-lines'], ['stats', '#stDays'], ['use', '#stTabs'], ['acl', '.st-acl'], ['members', '[data-a=stop]']]) { await a.click(`[data-s=${s}]`); await a.waitForSelector('.ad-p ' + q, { state: 'attached' }); await shot(a, '3_' + s); } ok(true, '나머지 메뉴도 열림');
  { await a.setViewportSize({ width: 390, height: 780 }); await a.click('[data-s=perm]'); await a.waitForSelector('.pm-t'); ok(await a.evaluate(() => { const e = document.querySelector('.ad-p'); return e.scrollWidth <= e.clientWidth && document.documentElement.scrollWidth <= 390; }), '휴대폰 폭에서 옆으로 넘치지 않음'); await shot(a, '4_휴대폰'); await a.setViewportSize({ width: 1360, height: 860 }); }
  old = true; await a.click('[data-s=perm]'); await a.locator('.ad-p', { hasText: '구글 코드를 새 버전으로 배포하면' }).waitFor(); old = false; ok(true, '구글 코드가 옛 버전이면 안내');

  const k = await open('kim'); ok(await tabs(k) === 'outing,work,approve,chat,interp,guide,law,share,forms,opinion,qna,rules,issue' && await k.locator('#sideNav .on').getAttribute('data-mode') === 'interp' && !await k.locator('#pmSay.on').count(), '막은 탭이 빠지고 쓸 수 있는 첫 탭이 열림'); await shot(k, '5_회원_화면');
  await k.evaluate(() => { location.hash = '#leave'; }); await k.waitForSelector('#pmSay.on'); ok(!await vis(k, '#officeWrap') && await k.evaluate(() => location.hash) === '#interp', '주소로 들어가도 열리지 않고 안내');
  const go = async (p, m) => { await p.click(`#sideNav [data-mode=${m}]`); await p.mouse.move(700, 5); await p.waitForTimeout(200); if (await p.locator('#officeWrap .sh-login input').count()) { await p.fill('#officeWrap .sh-login input', VPW); await p.click('#officeWrap .sh-login button'); } };
  await go(k, 'outing'); await k.waitForSelector('#ofCal h2'); ok(!await vis(k, '#ofOut'), '일정은 보이고 등록 칸은 숨김'); await go(k, 'work'); await k.waitForSelector('#wkRoot .wk-h'); ok(await vis(k, '[data-wk=new]'), '업무 등록은 그대로'); await k.click('.wk-tab [data-k=co]'); await k.waitForSelector('.co-t tbody tr'); ok(!await vis(k, '[data-co=new]') && await k.locator('.co-t [data-cf]:not(:disabled)').count() === 0 && await k.locator('.co-t [data-cf]').count() > 0, '회원사는 보기만');
  await go(k, 'opinion'); await k.waitForSelector('#opUp'); ok(await vis(k, '#opUp'), '의견서 올리기는 그대로');
  const s2 = await k.evaluate(() => { document.body.classList.add('send-on'); document.body.insertAdjacentHTML('beforeend', '<button data-send="guide" id="x1">공유</button><button data-send="law" id="x2">공유</button>'); return ['x1', 'x2'].map(i => getComputedStyle(document.getElementById(i)).display).join(); }); ok(s2 === 'none,inline-block', '막은 탭의 공유 단추만 숨김 ' + s2);
  const c = await open('choi', '#bully'), p2 = await open('park'); await p2.waitForSelector('#sideNav [data-mode=bully]'); ok(!/bully/.test(await tabs(c)) && /bully/.test(await tabs(p2)), '괴롭힘 판례 탭은 켠 회원에게만'); ok(/^leave,outing,work,approve,chat,interp,case,guide,law,share,forms,opinion,qna,bully,rules,issue$/.test(await tabs(p2)), '제한이 없는 회원은 모두 보임');
  const rowOf = id => books['회원'].find(r => r[1] === id), enter = id => post({ t: 'me', token: T[id] });
  const gold = async x => { g.RANK_TABLE = { '김가상': { rank: '파트너', role: '가상직책 / 가상직책둘', badge: '관리자' } }; g.TABLE_ = null; await x.reload(); await x.waitForSelector('#mbMe'); await x.waitForTimeout(500); };
  await gold(k); ok(/관리자김가상 님/.test(await k.textContent('#mbMe .mb-gold')) && !await p2.locator('.mb-gold').count(), '표에 적은 회원만 왕관 표시'); await shot(k, '6_왕관');
  const ph = await open('kim', '#interp', { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }); ok(await vis(ph, '#mbMe [data-a=out]') && await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '휴대폰에서도 넘치지 않음'); await shot(ph, '6_왕관_휴대폰');
  ok(as('kim', 'office', 'adminPerm').code === 'auth' || !as('kim', 'office', 'adminPerm').ok, '왕관이 있어도 비밀번호 없이는 시스템 관리 요청을 거절');
  /* 시스템 관리자 계정: 박가상을 주인으로 정함 */
  post({ t: 'join', id: 'fake', name: '박가상', p: dv('fake'), app: APP, agree: true, mail: 'f@example.com', team: '자문 2팀' }); T.fake = post({ t: 'login', id: 'fake', p: dv('fake') }).token; rowOf('fake')[3] = '대기';
  const table = t => { g.RANK_TABLE = t; g.TABLE_ = null; }, sys = (k, o = {}) => post({ t: 'admin', token: T[k], pw: ADM, ...o }); table({ '김가상': { rank: '파트너', badge: '관리자' }, '박가상': { rank: '파트너', owner: true } });
  ok(!enter('kim').sys && !enter('fake').sys && enter('park').sys, '정해진 사람에게만 단추, 승인 전 같은 이름 계정은 아님');
  ok(!sys('kim').ok && !sys('fake').ok && !post({ t: 'admin', pw: ADM }).ok && !as('kim', 'office', 'adminPerm', { pw: ADM }).ok && !as('kim', 'office', 'adminDocs', { pw: ADM }).ok && !as('kim', 'opinion', 'list', { pw: ADM }).ok && !props.SYS_OWNER, '비밀번호를 알아도 다른 계정은 거절(왕관 계정 포함)');
  for (let i = 0; i < 12; i++) sys('kim', { pw: 'x' }); ok(!sys('park', { pw: 'x' }).ok && !props.SYS_OWNER && sys('park').ok && props.SYS_OWNER === num.park, '시스템 관리자도 비밀번호가 맞아야 하고, 다른 계정이 여러 번 틀려도 잠기지 않음');
  rowOf('fake')[3] = '정상'; ok(!enter('fake').sys && !sys('fake').ok && as('park', 'office', 'adminPerm', { pw: ADM }).ok && as('park', 'opinion', 'list', { pw: ADM }).admin, '고정된 뒤에는 승인된 같은 이름 계정도 거절');
  ok(!sys('park', { act: 'stop', no: num.park }).ok && !sys('park', { act: 'del', no: num.park }).ok && rowOf('park')[3] === '정상', '본인 계정은 정지·삭제하지 못함');
  g.resetOwner(); ok(enter('fake').sys && sys('fake').ok && !sys('park').ok, '고정을 풀면 다시 정함'); g.resetOwner(); sys('park');
  const again = async x => { await x.reload(); await x.waitForSelector('#mbMe'); await x.waitForTimeout(500); };
  await again(k); await again(p2); ok(!await vis(k, '#stAdminBtn') && await vis(p2, '#stAdminBtn'), '단추는 시스템 관리자 화면에만'); await shot(p2, '7_시스템_관리');
  await p2.click('#stAdminBtn'); await p2.fill('.st-box input', TOP); await p2.click('.st-box [type=submit]'); await p2.waitForSelector('.ad-n'); await p2.fill('.ad-p input', ADM); await p2.click('.ad-p [type=submit]'); await p2.waitForSelector('.ad-p [data-a=stop]'); await p2.click('[data-s=lines]'); await p2.waitForSelector('.of-lines'); await p2.click('[data-s=perm]'); await p2.waitForSelector('.pm-t'); ok(true, '시스템 관리자는 세 화면을 모두 엶');
  const out = await br.newPage(); await out.goto(base); await out.waitForSelector('#mbForm'); ok(!await vis(out, '#stAdminBtn'), '로그인 전에는 단추가 없음');
  table({ '김가상': { rank: '책임노무사', role: '팀장' }, '박가상': { rank: '책임노무사', role: '선임팀장', owner: true } }); await again(k); await again(p2); ok(/^팀장김가상 님 책임노무사 \/ 자문 1팀$/.test((await k.textContent('#mbMe [data-a=info]')).trim()) && await p2.locator('.mb-md.two').count() === 1, '팀장과 선임팀장 메달 구분'); await shot(k, '8_팀장'); await shot(p2, '8_선임팀장');
  table({ '김가상': { rank: '파트너', badge: '관리자' }, '박가상': { owner: true } }); rowOf('kim')[3] = '대기'; ok(!enter('kim').badge, '승인 전에는 왕관이 없음'); rowOf('kim')[3] = '정상'; ok(enter('kim').badge === '관리자', '승인되면 왕관');
  { const save = (id, o) => { const q = a => as('park', 'office', a, { pw: ADM }), x = q('adminPerm').members.find(y => y.id === id); return as('park', 'office', 'adminPermSave', { pw: ADM, no: x.no, off: x.off, on: x.on, see: x.see, dl: x.dl, grade: x.grade, wteam: x.wteam, ...o }); };
    vm.runInContext(src('News'), g); for (const i of ['kim', 'park']) as(i, 'news', 'agree', { on: false });
    const my = k => as(k, 'office', 'myperm'), guide = async (p) => { if (!await p.locator('[data-myperm]').count()) { await p.click('#mbMe [data-a=info]'); if (await p.locator('#nwAdm').count()) await p.click('#nwAdm [data-s=me]'); } await p.click('[data-myperm]'); await p.waitForSelector('.pg h4'); return p.locator('.pg-d').last(); }, chip = (d, t) => d.locator('.pg-c li', { hasText: t }).first(), shut = async d => d.locator('.mb-x').click();
    save('kim', { off: [], on: [], see: false }); await again(k); let d = await guide(k); ok(my('kim').pow.join() === 'mgr.note,mgr.ask,mgr.line' && !my('kim').own && my('park').own && /관리자/.test(await d.locator('.pg-me b').first().textContent()) && await d.locator('.pg-r article').count() === 3 && await d.locator('.pg-r .on').textContent().then(t => /^관리자 내 직책/.test(t)) && await chip(d, '결재권자 설정').getAttribute('class') === 'y' && !await d.locator('.pg-c i').count() && !/괴롭힘|시스템 관리자/.test(await d.textContent()), '권한 안내: 본인 권한과 직책별 설명. 숨긴 탭은 나오지 않음'); await shot(k, '12_권한_안내'); await d.locator('.pg-r').scrollIntoViewIfNeeded(); await shot(k, '13_직책별_권한'); await shut(d);
    save('kim', { off: ['mgr.line', 'outing.add'], on: [], see: true, dl: false, grade: '팀장', wteam: '자문 1팀' }); d = await guide(k); ok(/안 됨개별 조정/.test(await chip(d, '결재권자 설정').textContent()) && /안 됨개별 조정/.test(await chip(d, '일정 등록').textContent()) && /가능개별 조정/.test(await chip(d, '실적 없이 검색').textContent()) && /조회 범위: 팀장\(자문 1팀\)/.test(await d.textContent()) && await d.locator('.pg-w').count() === 1, '시스템 관리자가 개별로 조정하면 다음에 열 때 바로 나옴'); await shot(k, '14_권한_안내_개별_조정'); await shut(d);
    g.ptRateSet_(g.byNo_(num.park), { id: '*', v: ['', 1, 3, 0.5, 1.5] }); table({ '김가상': { rank: '책임노무사', role: '팀장' }, '박가상': { owner: true } }); save('kim', { off: [], on: [], see: false, dl: false, grade: '일반', wteam: '' }); await again(k); d = await guide(k); ok(/팀장 내 직책/.test(await d.locator('.pg-r .on').textContent()) && /읽기 업로드 실적 0\.5건, 다운로드 업로드 실적 1\.5건일반 회원은 읽기 1건, 다운로드 3건/.test(await d.locator('.pg-r .on').textContent()) && !await chip(d, '공지사항 등록').count(), '열람 기준을 바꾸면 직책별 설명에도 나옴'); await shut(d);
    save('kim', { off: [], on: ['mgr', 'mgr.ask'] }); ok(my('kim').pow.join() === 'mgr.ask', '따로 열어 준 관리자 기능'); save('kim', { off: [], on: [] }); ok(!post({ t: 'office', act: 'myperm' }).ok, '로그인해야 봄'); }
  table(null); delete props.RANK_TABLE; g.resetOwner();
  save('choi', { off: [...g.PM_KEYS] }); await c.reload(); await c.waitForSelector('#pmNone'); ok(await tabs(c) === '' && await c.locator('body > .wrap:visible').count() === 0, '모두 막으면 안내만 나옴');
  save('kim', { off: [] }); ok(as('kim', 'office', 'workadd', { items: [W] }).ok, '다시 켜면 업무 등록'); await k.reload(); await k.waitForSelector('#sideNav [data-mode=work]'); await go(k, 'work'); await k.waitForSelector('.wk-t [data-st]');
  save('kim', { off: ['work.add'] }); await k.reload(); await k.waitForSelector('#sideNav [data-mode=work]'); await go(k, 'work'); await k.waitForSelector('.wk-t td b'); ok(!await k.locator('.wk-t [data-st]').count() && !await vis(k, '.wk-t [data-wk=edit]'), '업무 수정을 끄면 진행상황도 못 바꿈');
} catch (e) { ok(false, '도중에 멈춤: ' + (e.stack || e)); }
ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
await br.close(); srv.close(); console.log(bad ? bad + '개 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
