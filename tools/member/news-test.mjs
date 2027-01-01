// 뉴스 바와 관리자 창(공지사항, 직책 지정) 점검. 구글 기능을 흉내 낸 환경에서 지어낸 회원으로 서버와 화면을 확인합니다.
// 사용법: node tools/member/news-test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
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
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { if (lock) throw new Error('nested lock'); lock = true; }, releaseLock() { lock = false; } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, base64Encode: b => Buffer.from(b).toString('base64'), gzip: b => ({ getBytes: () => zlib.gzipSync(Buffer.from(b.d)) }), newBlob: d => ({ d }), formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19),
    computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => bytes(crypto.createHash('sha256').update(v).digest()) } };
vm.createContext(g); const src = f => fs.readFileSync(path.join(here, f + '.gs'), 'utf8');
vm.runInContext(src('Code').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM) + ['Office', 'Chat', 'Opinion', 'Work', 'Perm', 'News', 'Point', 'Qna'].map(src).join('\n'), g); g.setup(); g.APPROVE = false;
const unset = g.chUnset_; g.chUnset_ = () => false; g.chatOut_ = (m, gone) => { kicked.push(m.id + (gone ? '-' : '')); };
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), T = {}, as = (k, t, act, o = {}) => post({ t, token: T[k], act, ...o }), adm = (act, o = {}) => post({ t: 'office', pw: ADM, act, ...o });
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const dv = id => crypto.pbkdf2Sync('p', 'nlrc-member-v1:' + id, 250000, 32, 'sha256').toString('hex');
for (const [id, name, team] of [['kim', '김가상', '자문 1팀'], ['lee', '이가상', '자문 1팀'], ['park', '박가상', '자문 2팀'], ['choi', '최가상', '자문 2팀']]) { post({ t: 'join', id, name, p: dv(id), app: APP, agree: true, mail: id + '@example.com', team }); T[id] = post({ t: 'login', id, p: dv(id) }).token; }
const list = () => adm('adminPerm').members, num = Object.fromEntries(list().map(x => [x.id, x.no])), one = id => list().find(x => x.id === id);
const save = (id, o) => { const x = one(id); return adm('adminPermSave', { no: x.no, off: x.off, on: x.on, see: x.see, dl: x.dl, grade: x.grade, wteam: x.wteam, ...o }); }, perm = r => r.code === 'perm';

const rowOf = id => books['회원'].find(r => r[1] === id), news = (k, act, o = {}) => post({ t: 'news', token: T[k], act, ...o }), skip = s => { const k = 'NW_' + num[s]; if (cache[k]) cache[k] = String(Number(cache[k]) - 600e3); };
const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), mon = plus(day, 7 - (new Date(day).getUTCDay() + 6) % 7);
g.RANK_TABLE = { '박가상': { rank: '파트너', badge: '관리자' }, '최가상': { rank: '파트너', owner: true }, '표팀장': { rank: '책임가상', role: '팀장' }, '*': { rank: '담당노무사' } }; g.TABLE_ = null;
const grade = () => JSON.stringify([books['업무현황 권한'], books['의견서 권한'], books['기능 권한'], books['결재라인']]);

/* 서버 */
ok(!post({ t: 'news', act: 'get' }).ok && !news('kim', 'noteadd', { text: '안 됨' }).ok && !news('kim', 'titles').ok && !news('kim', 'titleset', { no: num.lee, title: '팀장' }).ok && !news('kim', 'get').mgr, '로그인하지 않으면 못 보고, 일반 회원은 공지와 직책을 못 다룸');
ok(news('park', 'get').mgr && news('choi', 'get').mgr && news('park', 'noteadd', { text: '1월 15일(금) 17시 전체 회의가 있습니다.', until: plus(day, 3) }).ok && news('choi', 'noteadd', { text: '=1+1' }).notes.length === 2, '관리자와 시스템 관리자가 공지 등록'); { const n = news('kim', 'get').notes; ok(n[0].text === '=1+1' && n[1].by === '박가상', '모든 회원에게 공지가 보임'); ok(!news('kim', 'notedel', { id: n[0].id }).ok && news('choi', 'notedel', { id: n[0].id }).notes.length === 1, '지우기도 관리자만'); }
books['공지사항'][1][5] = plus(day, -1); ok(!news('kim', 'get').notes.length, '마지막 날이 지나면 나오지 않음'); books['공지사항'][1][5] = plus(day, 3); ok(!news('park', 'noteadd', { text: 'x', until: plus(day, -1) }).ok && !news('park', 'noteadd', { text: ' ' }).ok, '빈 공지와 지난 날짜는 거절');
rowOf('park')[3] = '대기'; ok(!news('park', 'get').mgr && !news('park', 'noteadd', { text: 'x' }).ok, '승인 전에는 관리자가 아님'); rowOf('park')[3] = '정상';
ok(!post({ t: 'admin', token: T.park, pw: ADM }).ok && !as('park', 'office', 'adminPerm', { pw: ADM }).ok && !as('park', 'office', 'adminSave', { pw: ADM }).ok, '관리자 표시가 있어도 시스템 관리는 거절');
{ const was = grade(), me = () => post({ t: 'me', token: T.kim }).profile; ok(me().rank === '담당노무사' && news('park', 'titleset', { no: num.kim, title: '선임팀장' }).ok && me().role === '선임팀장' && grade() === was && news('park', 'titleset', { no: num.kim, title: '팀장' }).ok && me().role === '팀장' && me().rank === '책임가상', '직책을 지정하면 표의 같은 직책과 직급이 같아지고, 다른 권한은 그대로');
  ok(news('park', 'titleset', { no: num.kim, title: '담당노무사' }).ok && me().rank === '담당노무사' && me().role === '', '담당노무사로 되돌림'); ok(!news('park', 'titleset', { no: num.choi, title: '팀장' }).ok && !news('park', 'titleset', { no: num.park, title: '팀장' }).ok && !news('park', 'titleset', { no: num.kim, title: '파트너' }).ok, '파트너와 관리자의 직책, 목록에 없는 직책은 거절'); }
{ const me = id => post({ t: 'me', token: T[id] }), set = (k, id, title) => news(k, 'titleset', { no: num[id], title }), sys = () => news('choi', 'titles'), of = id => sys().members.find(x => x.no === num[id]);
  ok(!news('park', 'titles').own && !news('park', 'titles').titles.includes('관리자') && !set('park', 'kim', '관리자').ok && !set('park', 'kim', '').ok, '관리자는 다른 관리자를 정하지 못함');
  set('park', 'kim', '팀장'); ok(of('kim').by === 'mgr' && set('choi', 'kim', '선임팀장').ok && me('kim').profile.role === '선임팀장' && of('kim').by === 'top', '시스템 관리자의 지정이 관리자의 지정보다 우선');
  ok(!set('park', 'kim', '담당노무사').ok && me('kim').profile.role === '선임팀장' && news('park', 'titles').members.find(x => x.no === num.kim).fixed, '시스템 관리자가 정한 회원은 관리자가 못 바꿈');
  ok(set('choi', 'kim', '').ok && me('kim').profile.role === '팀장', '지정을 거두면 관리자의 지정으로 돌아감');
  ok(set('choi', 'kim', '관리자').ok && me('kim').badge === '관리자' && news('kim', 'get').mgr && !post({ t: 'admin', token: T.kim, pw: ADM }).ok && !set('park', 'kim', '담당노무사').ok && !set('kim', 'choi', '팀장').ok, '시스템 관리자가 관리자를 정함. 시스템 관리는 열리지 않음');
  ok(set('choi', 'park', '담당노무사').ok && !me('park').badge && me('park').profile.rank === '파트너' && !news('park', 'get').mgr && !news('park', 'noteadd', { text: 'x' }).ok, '표의 관리자도 시스템 관리자가 풀 수 있음'); set('choi', 'park', '팀장'); ok(me('park').profile.rank === '파트너' && me('park').profile.role === '팀장', '파트너에게 팀장을 정하면 직급은 그대로');
  ok(set('choi', 'park', '').ok && me('park').badge === '관리자' && !set('choi', 'choi', '팀장').ok, '거두면 표대로. 시스템 관리자 자신은 바꾸지 않음'); set('choi', 'kim', ''); set('park', 'kim', '담당노무사');
  news('choi', 'noteadd', { text: '시스템 관리자 공지' }); const n = news('park', 'get').notes; ok( n.find(x => x.by === '최가상').lock && !n.find(x => x.by === '박가상').lock && !news('park', 'notedel', { id: n.find(x => x.by === '최가상').id }).ok && !news('choi', 'get').notes.some(x => x.lock), '시스템 관리자의 공지는 관리자가 못 지움'); news('choi', 'notedel', { id: n.find(x => x.by === '최가상').id }); }
news('kim', 'use', { sec: 300, n: 9 }); ok(!books['이용 순위'], '동의하지 않은 회원의 이용량은 적지 않음');
for (const k of ['kim', 'lee', 'park']) news(k, 'agree', { on: true }); news('kim', 'use', { sec: 540, n: 12 }); ok(news('kim', 'use', { sec: 540, n: 3 }).best.day.min === 9, '앞서 보낸 뒤로 흐른 시간보다 많이 더하지 않음'); news('lee', 'use', { sec: 99999, n: 5 }); { const b = news('choi', 'get').best; ok(b.day.name === '이가상' && b.day.min === 10 && b.week.name === '이가상' && b.month, '오늘 이용 시간이 가장 긴 사람'); }
books['이용 순위'].push([plus(day, -50), num.kim, 9e5, 1]); skip('park'); news('park', 'use', { sec: 120, n: 1 }); ok(!books['이용 순위'].some(r => r[0] === plus(day, -50)), '40일이 지난 기록은 지움'); ok(news('choi', 'get').best.month.name === '이가상', '지난 기록은 순위에 들지 않음');
rowOf('kim')[13] = day.slice(5); rowOf('kim')[14] = '양력'; rowOf('lee')[13] = plus(mon, 2).slice(5); rowOf('lee')[14] = '양력'; rowOf('choi')[13] = plus(mon, 3).slice(5); rowOf('choi')[14] = '양력'; { const x = news('park', 'get'); ok(x.bday.join() === '김가상' && JSON.stringify(x.next) === JSON.stringify([{ day: plus(mon, 2), name: '이가상' }]), '오늘 생일과 동의한 회원의 다음 주 생일'); }
news('lee', 'agree', { on: false }); { const x = news('park', 'get'); ok(!x.next.length && x.best.day.name === '김가상' && !books['이용 순위'].some(r => r[1] === num.lee), '동의를 거두면 이름과 기록이 사라짐'); } news('lee', 'agree', { on: true });
delete books['뉴스 바 동의'].find(r => r[0] === num.kim)[1];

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
  const c = await br.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, ...o }); c.setDefaultTimeout(8000); await c.addInitScript(() => localStorage.setItem('nlrc-updates-hide-until', '9999999999999')); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + hash); await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForFunction(() => document.getElementById('lock').style.display === 'none', null, { timeout: 20000 }); await p.waitForTimeout(700); return p;
};
const tabs = p => p.evaluate(() => [...document.querySelectorAll('#sideNav .sn-item')].filter(b => b.style.display !== 'none').map(b => b.dataset.mode).join()), vis = (p, q) => p.locator(q).first().isVisible();
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
try {
  const k = await open('kim'); await k.waitForSelector('.nw-ask'); await shot(k, '1_동의창'); await k.click('.nw-ask [data-y="1"]'); await k.waitForSelector('.nw-ask', { state: 'detached' }); for (const b of await k.locator('dialog[open] .mb-x').all()) await b.click(); await k.waitForFunction(() => /노동이슈/.test(document.querySelector('#nwBar')?.textContent)); const t = await k.locator('.nw-c').first().textContent();
  ok(/^공지1월 15일/.test(t) && /오늘은 김가상 님의 생일입니다/.test(t) && /다음 주 생일: .*이가상 님/.test(t) && /오늘 1위 김가상 님 \(9분, 기능 \d+회\)/.test(t) && /이번 달 1위/.test(t) && !/undefined|null/.test(t), '뉴스 바: 공지, 생일, 이용 베스트, 기사 제목'); await shot(k, '2_뉴스_바');
  const x = () => k.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.nw-t')).transform).m41), x1 = await x(); await k.waitForTimeout(500); const x2 = await x(); ok(x2 < x1 - 15 && await k.evaluate(() => { const [a, b] = document.querySelectorAll('.nw-t>*'); return a.offsetWidth === b.offsetWidth && a.offsetWidth >= document.querySelector('.nw-v').offsetWidth; }), '오른쪽에서 왼쪽으로 끊기지 않고 되풀이');
  await k.click('#nwBar>button'); await k.waitForTimeout(100); const x3 = await x(); await k.waitForTimeout(300); ok(await x() === x3, '멈추기'); await k.click('#mbMe [data-a=info]'); await k.waitForSelector('#nwOn'); ok(!await k.locator('#nwAdm').count() && await k.isChecked('#nwOn'), '일반 회원은 내 정보가 열리고 동의를 바꿀 수 있음'); await k.click('dialog[open] .mb-x');
  { const row = () => books['이용 순위'].find(r => r[1] === num.kim), s0 = [...row()]; skip('kim'); await k.click('#sideNav [data-mode=interp]'); await k.mouse.move(700, 300); await k.click('#ipQ'); await k.keyboard.type('연차'); await k.keyboard.press('Enter'); await k.waitForTimeout(4500); ok(row()[2] > s0[2] && row()[3] > s0[3], '업무관리 탭의 이용 시간과 기능 횟수가 쌓임 ' + s0.slice(2) + ' → ' + row().slice(2));
    const s1 = row()[2]; await k.click('#sideNav [data-mode=issue]'); await k.waitForTimeout(3500); const s2 = row()[2]; await k.waitForTimeout(3500); ok(row()[2] === s2 && s1, '다른 묶음의 탭은 세지 않음'); }
  const a = await open('park'); await a.waitForSelector('#nwBar'); for (const b of await a.locator('dialog[open] .mb-x').all()) await b.click(); ok(!await vis(a, '#stAdminBtn'), '관리자에게 시스템 관리 단추는 없음'); await a.click('#mbMe [data-a=info]'); await a.waitForSelector('#nwAdm .nw-l li[data-id]'); await a.fill('.nw-f textarea', '설 연휴 전 마감 업무는 <2월 3일>까지 등록해 주세요.'); await a.click('.nw-f [type=submit]'); await a.waitForFunction(() => document.querySelectorAll('.nw-l li[data-id]').length === 2); ok(/<2월 3일>까지 등록해 주세요/.test(await a.locator('.nw-c').first().textContent()), '관리자 창에서 공지를 등록하면 바로 흐름'); await shot(a, '3_관리자_공지사항');
  await a.click('[data-s=titles]'); await a.waitForSelector('#nwAdm td select'); ok(await a.locator('#nwAdm td select').count() === 2, '파트너부터는 고를 수 없음'); await a.locator('#nwAdm tr', { hasText: '김가상' }).locator('select').selectOption('선임팀장'); await a.locator('#nwAdm .st-err', { hasText: '지정했습니다' }).waitFor(); ok(/책임가상|선임팀장/.test(await a.locator('#nwAdm tr', { hasText: '김가상' }).textContent()), '직책 지정'); await shot(a, '4_관리자_직책_지정');
  await a.click('[data-s=stat]'); ok(/개발 중/.test(await a.textContent('#nwAdm .ad-p')), '빈 메뉴는 개발 중'); await shot(a, '5_관리자_개발_중'); await a.click('#nwAdm [data-s=me]'); await a.waitForSelector('dialog.mb-dlg #nwOn'); ok(!await a.locator('#nwAdm').count(), '관리자 창에서 내 정보'); await a.click('dialog[open] .mb-x');
  await k.reload(); await k.waitForSelector('.mb-md.two'); ok(true, '지정한 직책의 메달이 본인 화면에 나옴');
  const c = await open('choi'); await c.waitForSelector('.nw-ask'); await c.click('.nw-ask [data-y=""]'); await c.waitForSelector('.nw-ask', { state: 'detached' }); for (const b of await c.locator('dialog[open] .mb-x').all()) await b.click(); await c.click('#stAdminBtn'); await c.fill('.st-box input', TOP); await c.click('.st-box [type=submit]'); await c.click('.ad-n [data-s=notes]'); await c.waitForSelector('.nw-l li[data-id]'); await c.click('.ad-n [data-s=titles]'); await c.waitForSelector('.ad-p td select'); ok(news('choi', 'get').agree === 'N', '시스템 관리자도 공지와 직책을 다룸'); await shot(c, '6_시스템_관리_메뉴');
  await c.reload(); await c.waitForSelector('#nwBar'); await c.click('#mbMe [data-a=info]'); await c.click('#nwAdm [data-s=titles]'); await c.waitForSelector('#nwAdm td select'); await c.locator('#nwAdm tr', { hasText: '이가상' }).locator('select').selectOption('관리자'); await c.locator('#nwAdm .st-err', { hasText: '관리자로 지정했습니다' }).waitFor(); ok(await c.locator('#nwAdm td select').count() === 3 && await vis(c, '.nw-own'), '시스템 관리자도 이름을 눌러 관리자 창을 열고 관리자까지 지정'); await shot(c, '8_시스템_관리자_직책_지정');
  await a.reload(); await a.waitForSelector('#nwBar'); await a.click('#mbMe [data-a=info]'); await a.click('#nwAdm [data-s=titles]'); await a.waitForSelector('#nwAdm td select'); ok(!await a.locator('#nwAdm tr', { hasText: '이가상' }).locator('select').count(), '관리자 화면에서는 바꿀 수 없음'); news('choi', 'titleset', { no: num.lee, title: '' });
  const ph = await open('lee', '#interp', { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }); await ph.waitForSelector('#nwBar'); for (const b of await ph.locator('dialog[open] .mb-x').all()) await b.click(); await ph.waitForTimeout(600); ok(await ph.evaluate(() => { const r = document.querySelector('#nwBar').getBoundingClientRect(), s = document.querySelector('#sideNav').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && r.bottom <= s.top + 1; }), '휴대폰에서 아래 메뉴와 겹치지 않음'); await shot(ph, '7_휴대폰');
  g.news_ = undefined; const o = await open('lee'); ok(!await o.locator('#nwBar').count(), '구글 코드가 옛 버전이면 뉴스 바가 없음');
} catch (e) { ok(false, '도중에 멈춤: ' + (e.stack || e)); }
ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
await br.close(); srv.close(); console.log(bad ? bad + '개 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
