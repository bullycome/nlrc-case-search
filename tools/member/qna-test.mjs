// 질문 탭과 레벨 계급장 점검. 구글 기능을 흉내 낸 환경에서 지어낸 회원과 글로 서버와 화면을 확인합니다.
// 사용법: node tools/member/qna-test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto'; import zlib from 'node:zlib';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(here, '../../docs'), shots = process.argv[2], APP = 'app-test', ADM = 'adm-test', TOP = 'top-test';

/* 구글 Apps Script 흉내 */
const books = {}, props = { OF_BOOK_leave: 'S', OF_BOOK_plan: 'S', OF_BOOK_work: 'S' }, cache = {}, files = {}, sg = b => [...b].map(x => x > 127 ? x - 256 : x), strip = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v; let lock = false;
const mk = grid => ({ getLastRow: () => grid.length, appendRow: v => { grid.push([...v].map(strip)); }, deleteRow: n => { grid.splice(n - 1, 1); }, setFrozenRows() { }, getMaxColumns: () => 40, getMaxRows: () => 1000,
  getRange: (r, c, nr = 1, nc = 1) => { const o = { getValues: () => grid.slice(r - 1, r - 1 + nr).map(x => Array.from({ length: nc }, (_, i) => x[c - 1 + i] ?? '')), setValue: v => { grid[r - 1][c - 1] = strip(v); return o; }, setValues: v => { v.forEach((x, i) => { grid[r - 1 + i] ||= []; x.forEach((y, j) => { grid[r - 1 + i][c - 1 + j] = strip(y); }); }); return o; }, setFontWeight: () => o }; return o; } });
const ss = { getId: () => 'S', getUrl: () => 'S', getSheetByName: n => books[n] ? mk(books[n]) : null, insertSheet: n => { books[n] = []; return mk(books[n]); } };
const blob = (d, name) => ({ name, buf: Buffer.isBuffer(d) ? d : typeof d === 'string' ? Buffer.from(d) : Buffer.from(d.map(x => x & 255)), getBytes() { return sg(this.buf); }, getDataAsString() { return this.buf.toString('utf8'); } });
const file = b => { const id = 'F' + (Object.keys(files).length + 1), f = files[id] = { name: b.name, b, bin: false, getId: () => id, getName: () => f.name, getBlob: () => f.b, setContent: s => { f.b = blob(s); }, setTrashed: v => { f.bin = v; }, isTrashed: () => f.bin, setName: n => { f.name = n; } }; return f; };
const dir = { getId: () => 'D', isTrashed: () => false, createFile: file }, pub = []; let sent = 0, down = false;      // pub: 업무자료 공유 저장소에서 공개된 자료
const g = { console, Date, Logger: { log() { } }, MailApp: { getRemainingDailyQuota: () => 100, sendEmail() { } }, SpreadsheetApp: { create: () => ss, openById: () => ss, flush() { } }, DriveApp: { createFolder: () => dir, getFolderById: () => dir, getFileById: i => { if (!files[i]) throw new Error('none'); return files[i]; } },
  UrlFetchApp: { fetch: (u, o) => { const r = JSON.parse(o.payload); if (down) throw new Error('down'); if (r.t === 'upload') sent++; return { getContentText: () => JSON.stringify(r.t === 'list' ? { ok: true, items: pub } : r.title === '거절' ? { ok: false, error: '올릴 수 없는 자료' } : { ok: true }) }; } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { if (lock) throw new Error('nested lock'); lock = true; }, releaseLock() { lock = false; } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19), newBlob: (d, t, n) => blob(d, n), gzip: b => blob(zlib.gzipSync(b.buf)), base64Encode: b => Buffer.from(b.map(x => x & 255)).toString('base64'), base64Decode: s => sg(Buffer.from(s, 'base64')),
    computeHmacSha256Signature: (v, k) => sg(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => sg(crypto.createHash('sha256').update(typeof v === 'string' ? v : Buffer.from(v.map(x => x & 255))).digest()) } };
vm.createContext(g); const src = f => fs.readFileSync(path.join(here, f + '.gs'), 'utf8');
vm.runInContext(src('Code').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM) + ['Office', 'Chat', 'Opinion', 'Work', 'Perm', 'News', 'Point', 'Qna'].map(src).join('\n'), g); g.setup(); g.APPROVE = false; g.chUnset_ = () => true; g.chatOut_ = () => { };
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), T = {}, b64 = s => Buffer.from(s).toString('base64');
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const dv = id => crypto.pbkdf2Sync('p', 'nlrc-member-v1:' + id, 250000, 32, 'sha256').toString('hex'), join = (id, name, team) => { post({ t: 'join', id, name, p: dv(id), app: APP, agree: true, mail: id + '@example.com', team }); T[id] = post({ t: 'login', id, p: dv(id) }).token; };
g.RANK_TABLE = { '박관리': { rank: '파트너', badge: '관리자' }, '정관리': { rank: '파트너', badge: '관리자' }, '최대표': { rank: '파트너', owner: true }, '*': { rank: '담당노무사' } }; g.TABLE_ = null;
for (const [id, name, team] of [['kim', '김가상', '자문 1팀'], ['lee', '이가상', '자문 1팀'], ['han', '한가상', '자문 2팀'], ['mgr1', '박관리', '경영지원'], ['mgr2', '정관리', '경영지원'], ['top', '최대표', '경영지원']]) join(id, name, team);
const no = id => String(books['회원'].find(r => r[1] === id)[0]), pt = (k, act, o = {}) => post({ t: 'point', token: T[k], act, ...o }), op = (k, act, o = {}) => post({ t: 'opinion', token: T[k], act, ...o }), ad = (act, o = {}) => pt('top', act, { pw: ADM, ...o });
const add = (k, title, by, co, text) => op(k, 'add', { title, by, co, type: '', day: '2026-05-01', top: ['제60조'], file: title + '.txt', data: b64(text), pages: [text] }), bal = k => pt(k, 'me').bal;
const qn = (k, act, o = {}) => post({ t: 'qna', token: T[k], act, ...o }), lvl = k => post({ t: 'me', token: T[k] }).lv, LOG = () => books['포인트 기록'] || [[]];
const title = (k, t) => post({ t: 'news', token: T.top, act: 'titleset', no: no(k), title: t });

/* 서버: 질문과 댓글, 실적 */
ok(!post({ t: 'qna', act: 'list' }).ok && qn('kim', 'list').items.length === 0 && !qn('kim', 'add', { title: '', text: 'x' }).ok && !qn('kim', 'add', { title: 'x', text: ' ' }).ok && !qn('kim', 'add', { title: 'x', text: '가'.repeat(4001) }).ok, '로그인한 회원만, 빈 글과 너무 긴 글은 받지 않음');
const q1 = qn('kim', 'add', { title: '연차휴가 사용촉진의 서면 통보 방법', text: '전자우편으로 보내도 되는지요?\n둘째 줄' }).q.id; ok(qn('lee', 'get', { id: q1 }).q.text.includes('\n') && !qn('kim', 'add', { title: '연차휴가 사용촉진의 서면 통보 방법', text: '전자우편으로 보내도 되는지요?\n둘째 줄' }).ok, '질문은 모두에게 줄바꿈 그대로 보이고 같은 질문은 한 번만');
let r = qn('lee', 'com', { q: q1, text: '공개 답변 하나' }); ok(r.got === 1 && r.today === 1 && bal('lee') === 1, '공개 댓글은 1건이 바로 인정됨');
r = qn('lee', 'com', { q: q1, text: '비공개 조언 비밀', priv: true }); const pv = r.items.find(x => x.priv).id; ok(r.got === 0.5 && bal('lee') === 1.5, '비공개 댓글은 0.5건');
ok(!/비공개 조언 비밀/.test(JSON.stringify([qn('han', 'get', { id: q1 }), qn('han', 'list'), qn('mgr1', 'get', { id: q1 })])) && qn('han', 'get', { id: q1 }).hid === 1 && [['kim'], ['lee'], ['top']].every(([k]) => /비공개 조언 비밀/.test(JSON.stringify(qn(k, 'get', { id: q1 })))), '비공개 댓글은 질문한 사람, 쓴 사람, 시스템 관리자에게만');
ok(!qn('han', 'com', { q: q1, text: '끼어들기', to: pv }).ok && !qn('mgr1', 'com', { q: q1, text: '끼어들기', to: pv }).ok, '비공개 대화에는 다른 회원이 답글을 달 수 없음');
r = qn('kim', 'com', { q: q1, text: '고맙습니다 비밀답글', to: pv, priv: false }); ok(r.got === 0 && bal('kim') === 0 && r.items.at(-1).priv && /비밀답글/.test(JSON.stringify(qn('lee', 'get', { id: q1 }))) && !/비밀답글/.test(JSON.stringify(qn('han', 'get', { id: q1 }))), '비공개 댓글의 답글은 늘 비공개이고 그 두 사람에게 보임. 자기 질문의 댓글은 인정하지 않음');
ok(!qn('kim', 'com', { q: q1, text: '혼자 보는 댓글', priv: true }).items.at(-1).priv, '질문한 사람의 새 댓글은 공개');
ok(!qn('lee', 'com', { q: q1, text: '공개 답변 하나' }).ok && bal('lee') === 1.5, '같은 내용의 댓글은 다시 받지 않음');
r = [qn('lee', 'com', { q: q1, text: '둘' }).got, qn('lee', 'com', { q: q1, text: '셋' }).got, qn('lee', 'com', { q: q1, text: '넷' }).got, qn('lee', 'com', { q: q1, text: '다섯', priv: true }).got]; ok(r.join() === '1,0.5,0,0' && bal('lee') === 3, '하루 3건까지만 인정하고 댓글은 계속 달림');
LOG().forEach((x, i) => { if (i) x[1] = new Date(+x[1] - 86400000); }); ok(qn('lee', 'list').today === 0 && qn('lee', 'com', { q: q1, text: '다음 날' }).got === 1 && bal('lee') === 4, '날이 바뀌면 다시 인정');
const c4 = qn('lee', 'get', { id: q1 }).items.at(-1).id; ok(!qn('han', 'del', { kind: 'com', id: c4 }).ok && !qn('mgr1', 'del', { kind: 'com', id: c4 }).ok && !qn('han', 'edit', { kind: 'com', id: c4, text: 'x' }).ok && !qn('top', 'edit', { kind: 'com', id: c4, text: 'x' }).ok && qn('lee', 'edit', { kind: 'com', id: c4, text: '고친 댓글' }).items.at(-1).ed, '고치기는 쓴 사람만, 지우기는 쓴 사람과 시스템 관리자만');
ok(qn('top', 'del', { kind: 'com', id: c4 }).ok && bal('lee') === 3 && qn('lee', 'list').today === 0, '댓글을 지우면 그 실적도 취소');
{ const x = ad('adm').log.find(y => y.kind === '조언' && y.st === '완료'); ad('admno', { ids: [x.id] }); ok(bal('lee') === 3 - x.pt, '시스템 관리자가 댓글의 인정을 취소할 수 있음'); }

/* 서버: 레벨 */
{ const was = lvl('lee'), b = bal('lee'); ok(was.n === 1 && was.exp === b * 10 && was.next === 30, '경험치는 인정된 실적 1건에 10'); ad('admadj', { no: no('lee'), n: -2 }); ad('admadj', { no: no('han'), n: 50 }); ok(lvl('lee').exp === was.exp && bal('lee') === b - 2 && lvl('han').exp === 0 && lvl('han').n === 1, '실적이 줄어도 경험치는 그대로, 부여한 실적은 경험치에 넣지 않음'); }
g.ptPut_({ no: no('lee'), name: '이가상' }, '의견서', 90, '완료', '시험'); ok(lvl('lee').n === 10 && qn('kim', 'get', { id: q1 }).items.find(x => x.who === '이가상').lv === 10, '경험치가 쌓이면 레벨이 오르고 댓글의 이름 앞에도 나옴');
title('lee', '팀장'); const a = [lvl('lee'), qn('kim', 'get', { id: q1 }).items.find(x => x.who === '이가상').lv]; title('lee', '선임팀장'); a.push(lvl('lee')); title('lee', '관리자'); a.push(lvl('lee')); title('lee', ''); ok(a.join() === ',0,,' && lvl('lee').n === 10 && lvl('mgr1') === null && lvl('top') === null, '관리자, 시스템 관리자, 팀장, 선임팀장에게는 계급장이 없고, 해지하면 그동안의 레벨이 나옴');
ok(vm.runInContext('PT_STEP.length', g) === 18 && /\[1, 2, 3, 4\]/.test(fs.readFileSync(path.join(docs, 'level.js'), 'utf8')), '레벨은 18개');
/* 서버: 권한과 탈퇴 */
const perm = (k, off) => post({ t: 'office', token: T.top, pw: ADM, act: 'adminPermSave', no: no(k), off, on: [], see: false, dl: false });
perm('han', ['qna.com']); ok(qn('han', 'list').ok && qn('han', 'com', { q: q1, text: 'x' }).code === 'perm', '댓글만 막기'); perm('han', ['qna']); ok(qn('han', 'list').code === 'perm' && qn('han', 'get', { id: q1 }).code === 'perm', '탭을 막으면 구글 쪽에서도 막힘'); perm('han', []);
join('bye', '윤탈퇴', '자문 2팀'); qn('bye', 'com', { q: q1, text: '탈퇴자의 답변' }); const qb = qn('bye', 'add', { title: '탈퇴자 질문', text: '내용' }).q.id; qn('kim', 'com', { q: qb, text: '비공개로', priv: true }); post({ t: 'leave', token: T.bye, p: dv('bye') });
ok(!/윤탈퇴/.test(JSON.stringify([books['질문'], books['질문 댓글'], LOG()])) && qn('han', 'get', { id: qb }).hid === 1 && !qn('han', 'get', { id: qb }).items.length && qn('kim', 'get', { id: q1 }).items.some(x => x.text === '탈퇴자의 답변' && x.who === '' && x.lv === 0), '탈퇴하면 글은 남고 이름이 지워지며, 비공개 댓글은 계속 비공개');
{ const was = bal('kim'); ok(!qn('kim', 'del', { kind: 'q', id: qb }).ok && qn('top', 'del', { kind: 'q', id: qb }).ok && !qn('kim', 'get', { id: qb }).ok && !books['질문 댓글'].some(x => x[1] === qb) && bal('kim') === was && was === 0.5, '질문을 지우면 댓글도 지워지고 답한 사람의 실적은 그대로'); }

/* 화면 */
for (const k of ['kim', 'lee', 'han', 'mgr1', 'mgr2', 'top']) post({ t: 'news', token: T[k], act: 'agree', on: false });
LOG().forEach((x, i) => { if (i) x[1] = new Date(+x[1] - 86400000); }); books['질문'].splice(1); books['질문 댓글'].splice(1);
g.ptPut_({ no: no('kim'), name: '김가상' }, '의견서', 15, '완료', '시험'); g.ptPut_({ no: no('han'), name: '한가상' }, '의견서', 200, '완료', '시험');
const s1 = qn('kim', 'add', { title: '연차휴가 사용촉진 통보를 사내 메신저로 해도 되는지', text: '근로자별로 남은 연차 일수를 알리는 1차 촉진을 종이 대신 사내 메신저로 보내려고 합니다.\n서면으로 볼 수 있는지 의견 부탁드립니다.' }).q.id;
qn('han', 'add', { title: '단시간근로자의 연차휴가를 시간 단위로 계산하는 방법', text: '주 20시간 근무자의 연차휴가를 몇 시간으로 계산하는지 확인하고 싶습니다.' });
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), key = crypto.pbkdf2Sync(APP, Buffer.from(html.match(/EMBED_SALT="([^"]+)"/)[1], 'base64'), 250000, 32, 'sha256'), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([iv, ci.update(zlib.gzipSync(JSON.stringify({ fetchedAt: '2099-01-01', yoji: [], main: [], overrides: {}, cfg: {} }))), ci.final(), ci.getAuthTag()]).toString('base64');
const type = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json' }, tsalt = Buffer.from('nlrc-top').toString('base64');
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/api') { let b = ''; q.on('data', d => b += d).on('end', () => s.end(g.doPost({ postData: { contents: b } }))); return; } if (u === '/s/data.txt') return s.end(data);
  const f = path.join(docs, u.replace(/^\/s\//, '') || 'index.html'); if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream');
  if (/\/member\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace(/var API = '[^']*'/, "var API = '/api'")); if (/\/point\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace('POLL = 30000, FAST = 10000', 'POLL = 700, FAST = 500')); if (/\/stats\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace(/var HASH = '\w+'/, `var HASH = '${crypto.pbkdf2Sync(TOP, 'nlrc-admin-v1', 150000, 32, 'sha256').toString('hex')}'`)); if (/\/opinions\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace('}, 20000);', '}, 600);'));
  fs.createReadStream(f).pipe(s);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const br = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }), errs = [];
const open = async (user, hash, o) => {
  const c = await br.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true, ...o }); c.setDefaultTimeout(8000); await c.addInitScript(() => localStorage.setItem('nlrc-updates-hide-until', '9999999999999')); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errs.push(user + ': ' + e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/s/#${hash}`); await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForSelector('#mbMe', { timeout: 20000 }); await p.waitForTimeout(400); return p;
};
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, n + '.png') }); } };try {
  const k = await open('lee', 'qna'); await k.waitForSelector('.qn-it'); ok(await k.locator('#mbLv .lv-m').getAttribute('aria-label') === '레벨 10' && await k.locator('.qn-it').count() === 2 && await k.locator('.qn-it .lv-m').count() === 2, '이름 앞과 질문 목록에 계급장'); await shot(k, '1_질문_목록');
  await k.click(`.qn-it[data-q="${s1}"]`); await k.waitForSelector('#qnCom'); await k.fill('#qnCom textarea', '근로기준법 제61조는 「서면으로 촉구」하도록 정하고 있습니다.\nhttps://www.law.go.kr/법령/근로기준법/제61조 <b>확인</b>'); await k.click('#qnCom [type=submit]'); await k.waitForSelector('.qn-c');
  ok(/1건이 인정/.test(await k.textContent('#ptSay')) && /1\/3건/.test(await k.textContent('#qnDay')) && await k.locator('.qn-c .t a').getAttribute('href') === 'https://www.law.go.kr/법령/근로기준법/제61조' && !await k.locator('.qn-c .t b').count(), '공개 댓글을 달면 인정된 실적이 나오고 링크가 살아 있음');
  await k.check('#qnCom [name=priv][value="1"]'); ok(/0\.5건/.test(await k.textContent('#qnNote')), '비공개를 고르면 0.5건으로 안내'); await k.fill('#qnCom textarea', '이 건은 회신 기록이 남는지 먼저 확인해 보시면 좋겠습니다.'); await shot(k, '2_비공개_댓글_쓰기'); await k.click('#qnCom [type=submit]'); await k.waitForSelector('.qn-c.p');
  const h = await open('kim', 'case'); await h.waitForSelector('#sideNav [data-mode=qna] .qn-dot', { state: 'attached' }); ok(await h.locator('#mbLv .lv-m').getAttribute('aria-label') === '레벨 4', '내 질문에 새 댓글이 오면 메뉴에 표시'); await h.click('#sideNav [data-mode=qna]'); await h.click('.qn-it:has(.qn-t.n)'); await h.waitForSelector('.qn-c.p'); await h.click('.qn-c.p [data-a=reply]'); await h.fill('.qn-re textarea', '확인해 보겠습니다. 감사합니다.'); await h.click('.qn-re [type=submit]'); await h.waitForSelector('.qn-c.r'); await shot(h, '3_질문한_사람이_보는_화면'); ok(!await h.locator('#sideNav .qn-dot').count(), '읽으면 새 댓글 표시가 사라짐');
  await h.click('#mbMe [data-a=info]'); await h.waitForSelector('.lv-box'); ok(/레벨 4/.test(await h.textContent('.lv-top')) && await h.locator('.lv-all>span').count() === 18, '내 정보에 레벨과 경험치'); await h.click('.lv-box summary'); await shot(h, '4_내_정보의_레벨');
  const n = await open('han', 'qna=' + s1, { viewport: { width: 390, height: 844 } }); await n.waitForSelector('.qn-c'); ok(await n.locator('.qn-c').count() === 1 && /비공개 댓글 2/.test(await n.textContent('.qn-h')) && await n.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '다른 회원에게는 비공개 댓글이 안 보임, 휴대폰 너비에 맞음'); await shot(n, '5_휴대폰');
  await n.click('[data-a=back]'); await n.click('#qnAsk'); await n.fill('#qnNew [name=title]', '새 질문'); await n.fill('#qnNew textarea', '내용'); await n.click('#qnNew [type=submit]'); await n.waitForSelector('.qn-q [data-a=del]'); await n.click('.qn-q [data-a=edit]'); await n.fill('.qn-ed [name=title]', '고친 질문'); await n.click('.qn-ed [type=submit]'); await n.waitForFunction(() => document.querySelector('.qn-q h2')?.textContent === '고친 질문'); await n.click('.qn-q [data-a=del]'); await n.click('.qn-q [data-a=del]'); await n.waitForSelector('#qnList'); ok(!/고친 질문/.test(await n.textContent('#qnBody')), '질문하기, 고치기, 지우기');
  const m = await open('mgr1', 'qna'); await m.waitForSelector('.qn-it'); ok(!await m.locator('#mbMe .lv-m').count() && await m.locator('#mbMe .mb-ad').count() === 1, '관리자에게는 계급장이 없음'); title('han', '팀장'); const c = await open('han', 'qna'); await c.waitForSelector('.qn-it'); ok(!await c.locator('#mbMe .lv-m').count() && await c.locator('#mbMe .mb-md').count() === 1 && await c.locator('.qn-it .lv-m').count() === 1, '팀장에게는 메달만'); await shot(c, '6_팀장');
  await c.click('#mbMe [data-a=info]'); await c.waitForSelector('.mb-dlg[open]'); ok(!await c.locator('.lv-box').count(), '팀장의 내 정보에는 레벨 칸이 없음');
} catch (e) { console.log('FAIL 도중에 멈춤: ' + e.message); bad++; }
ok(!errs.length, '화면 오류 없음 ' + errs.join(' / ')); await br.close(); srv.close(); console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
