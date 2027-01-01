// 업로드 포인트, 의견서 구매, 다운로드 요청과 승인 점검. 구글 기능을 흉내 낸 환경에서 지어낸 회원과 의견서로 서버와 화면을 확인합니다.
// 사용법: node tools/member/point-test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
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
vm.runInContext(src('Code').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM) + ['Office', 'Chat', 'Opinion', 'Work', 'Perm', 'News', 'Point'].map(src).join('\n'), g); g.setup(); g.APPROVE = false; g.chUnset_ = () => true; g.chatOut_ = () => { };
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), T = {}, b64 = s => Buffer.from(s).toString('base64');
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const dv = id => crypto.pbkdf2Sync('p', 'nlrc-member-v1:' + id, 250000, 32, 'sha256').toString('hex'), join = (id, name, team) => { post({ t: 'join', id, name, p: dv(id), app: APP, agree: true, mail: id + '@example.com', team }); T[id] = post({ t: 'login', id, p: dv(id) }).token; };
g.RANK_TABLE = { '박관리': { rank: '파트너', badge: '관리자' }, '정관리': { rank: '파트너', badge: '관리자' }, '최대표': { rank: '파트너', owner: true }, '*': { rank: '담당노무사' } }; g.TABLE_ = null;
for (const [id, name, team] of [['kim', '김가상', '자문 1팀'], ['lee', '이가상', '자문 1팀'], ['mgr1', '박관리', '경영지원'], ['mgr2', '정관리', '경영지원'], ['top', '최대표', '경영지원']]) join(id, name, team);
const no = id => String(books['회원'].find(r => r[1] === id)[0]), pt = (k, act, o = {}) => post({ t: 'point', token: T[k], act, ...o }), op = (k, act, o = {}) => post({ t: 'opinion', token: T[k], act, ...o }), ad = (act, o = {}) => pt('top', act, { pw: ADM, ...o });
const add = (k, title, by, co, text) => op(k, 'add', { title, by, co, type: '', day: '2026-05-01', top: ['제60조'], file: title + '.txt', data: b64(text), pages: [text] }), bal = k => pt(k, 'me').bal;

/* 서버: 적립 */
const a1 = add('kim', '주식회사 가나다전자 연차휴가 사용촉진 검토', '김가상', '주식회사 가나다전자', '가나다전자 연차휴가 본문 비밀문장');
ok(a1.pt === 'wait' && bal('kim') === 0, '본인 의견서를 올리면 확인 대기(아직 0포인트)');
ok(add('kim', '다른 제목', '김가상', '다른회사', '가나다전자 연차휴가 본문 비밀문장').pt === 'dup' && add('kim', '남이 쓴 의견서', '홍길동', '라마바상사', '남이 쓴 본문').pt === 'other' && add('kim', '비슷한 이름', '김가상수', '라마바상사', '이름이 비슷').pt === 'other', '같은 파일과 본인이 작성하지 않은 의견서는 적립하지 않음');
ok(!pt('kim', 'adm', { pw: ADM }).ok && !pt('mgr1', 'adm', { pw: ADM }).ok && !pt('top', 'adm', { pw: 'x' }).ok && !post({ t: 'point', act: 'me' }).ok, '적립 확인은 시스템 관리자 계정과 비밀번호로만');
let d = ad('adm'); ok(d.sell === 'all' && d.price === 3 && d.log.filter(x => x.st === '대기').length === 1, '처음 범위는 모든 회원, 확인 대기 1건'); ad('admset', { price: 3, sell: 'see' });
ad('admok', { ids: [d.log[0].id] }); ad('admok', { ids: [d.log[0].id] }); ok(bal('kim') === 3, '확인하면 3포인트, 두 번 눌러도 한 번만');
ok(pt('lee', 'rule', { co: '라마바상사', title: '취업규칙', file: 'a.txt', data: b64('규칙') }).pt === 'wait' && !pt('kim', 'rule', { co: '라마바상사', title: '취업규칙', file: 'b.txt', data: b64('규칙') }).ok && !pt('lee', 'rule', { co: '', title: 'x', file: 'a.txt', data: b64('x') }).ok && !pt('lee', 'rule', { co: 'x', title: 'x', file: 'a.exe', data: b64('x') }).ok, '회원사 규정 접수, 같은 파일과 빈칸과 다른 형식은 거절');
d = ad('adm'); const r0 = d.log.find(x => x.kind === '규정'); ok(Buffer.from(ad('admfile', { id: r0.id }).data, 'base64').toString() === '규칙' && !pt('lee', 'admfile', { id: r0.id, pw: ADM }).ok, '규정 파일은 시스템 관리자만 받음'); ad('admok', { ids: [r0.id] });
ok(pt('lee', 'share', { title: '체크리스트', file: '가.pdf', data: b64('자료'), agree: true, cat: '기타' }).pt === 'wait' && sent === 1 && !pt('lee', 'share', { title: '거절', file: '나.pdf', data: b64('자료2'), agree: true }).ok && bal('lee') === 1, '업무자료는 공개되기 전까지 대기, 거절된 자료는 적지 않음');
pub.push({ id: 'old', size: 6, ext: 'pdf', date: '2020-01-01T00:00:00' }); delete cache.PT_SETTLE; const b1 = bal('lee'); pub.push({ id: 's1', size: 6, ext: 'pdf', date: '2099-01-01T00:00:00' }); delete cache.PT_SETTLE; const b2 = bal('lee'); delete cache.PT_SETTLE; ok(b1 === 1 && b2 === 2 && bal('lee') === 2, '공개되면 저절로 1포인트, 전부터 있던 자료와는 섞이지 않음');
down = true; delete cache.PT_SETTLE; ok(!pt('lee', 'share', { title: 'x', file: 'x.pdf', data: b64('자료3'), agree: true }).ok && bal('lee') === 2, '자료 저장소에 연결하지 못하면 알리고 적립하지 않음'); down = false;

/* 서버: 구매 */
const id = String(books['의견서'][1][0]), id2 = String(books['의견서'][3][0]);
ok(op('lee', 'list').items === undefined && !op('lee', 'buy', { id, price: 3 }).ok && !op('lee', 'ask', { id }).ok && !op('lee', 'get', { id }).ok, '범위가 「검색 허용 회원」이면 다른 회원은 목록도 구매도 요청도 안 됨');
ad('admset', { price: 3, sell: 'all' }); let L = op('lee', 'list'); ok(L.items.length === 4 && !/가나다전자|라마바상사|비밀문장|김가상|홍길동/.test(JSON.stringify(L)) && L.items.some(x => x.title === '○○ 연차휴가 사용촉진 검토') && !L.z, '모든 회원으로 넓혀도 회사명, 작성자, 본문은 보내지 않음');
ok(op('lee', 'buy', { id, price: 3 }).code === 'short' && !op('lee', 'get', { id }).ok && bal('lee') === 2, '포인트가 모자라면 구매 안 됨');
ad('admadj', { no: no('lee'), n: 2, memo: '시험' }); ok(op('lee', 'buy', { id, price: 2 }).code === 'price' && op('lee', 'buy', { id, price: 3 }).pt.bal === 1 && op('lee', 'buy', { id, price: 3 }).pt.bal === 1, '4포인트에서 3포인트 차감, 다시 눌러도 더 빠지지 않음');
ok(Buffer.from(op('lee', 'get', { id }).data, 'base64').toString().includes('비밀문장') && op('lee', 'get', { id }).ok && bal('lee') === 1 && !op('lee', 'get', { id: id2 }).ok, '산 의견서만, 몇 번이든 받음'); ok(op('kim', 'get', { id }).ok, '본인이 올린 의견서는 그냥 받음');

/* 서버: 요청과 승인 */
ok(op('lee', 'ask', { id: id2, why: '유사 사건 검토' }).pt.st[id2] === 'wait' && !op('lee', 'ask', { id: id2 }).ok && !op('lee', 'get', { id: id2 }).ok, '요청은 한 번, 승인 전에는 받을 수 없음');
const q = pt('mgr1', 'asks').asks[0]; ok(q.who === '이가상' && !pt('lee', 'asks').ok && !pt('lee', 'decide', { id: q.id, to: '승인' }).ok && !pt('kim', 'decide', { id: q.id, to: '승인' }).ok, '승인은 관리자만, 본인 요청을 스스로 승인하지 못함');
ok(pt('mgr2', 'decide', { id: q.id, to: '승인', from: '대기' }).ok && pt('mgr1', 'decide', { id: q.id, to: '거부', from: '대기' }).error === '이미 정관리 님이 승인한 요청입니다.' && pt('top', 'asks').asks[0].by === '정관리', '먼저 처리한 결정만 남음');
ok(op('lee', 'get', { id: id2 }).once === true && !op('lee', 'get', { id: id2 }).ok && books['의견서 다운로드 요청'][1][7] === '사용' && bal('lee') === 1, '승인하면 한 번만 받고 포인트는 그대로');
op('lee', 'ask', { id: id2 }); const q2 = pt('top', 'asks').asks[0]; pt('top', 'decide', { id: q2.id, to: '거부', from: '대기' }); ok(!op('lee', 'get', { id: id2 }).ok && !op('lee', 'ask', { id: id2 }).ok && op('lee', 'state').pt.st[id2] === 'no', '거부하면 받을 수도 다시 요청할 수도 없음');
ok(/시스템 관리자가/.test(pt('mgr1', 'decide', { id: q2.id, to: '승인', from: '거부' }).error) && pt('top', 'decide', { id: q2.id, to: '승인', from: '거부' }).ok && pt('top', 'decide', { id: q2.id, to: '거부', from: '승인' }).ok && !op('lee', 'get', { id: id2 }).ok && !pt('top', 'decide', { id: q.id, to: '거부', from: '사용' }).ok, '시스템 관리자의 결정은 본인만 바꿈, 받은 뒤에는 바꾸지 못함');
{ op('mgr2', 'ask', { id: id2 }); const z = pt('top', 'asks').asks[0].id; ok(pt('mgr1', 'decide', { id: z, to: '승인', from: '대기' }).ok && pt('top', 'decide', { id: z, to: '거부', from: '대기' }).ok && !op('mgr2', 'get', { id: id2 }).ok && !pt('mgr1', 'decide', { id: z, to: '승인', from: '거부' }).ok, '다른 관리자가 먼저 처리해도 시스템 관리자의 결정이 우선'); books['의견서 다운로드 요청'].pop(); }
{ const n = no('mgr2'); ad('admadj', { no: n, n: 5, memo: '지급 시험' }); ok(bal('mgr2') === 5 && !ad('admadj', { no: n, n: -6 }).ok && ad('admadj', { no: n, n: -5 }).ok && bal('mgr2') === 0 && pt('mgr2', 'me').log.map(x => x.kind).join() === '회수,지급' && !pt('mgr1', 'admadj', { no: n, n: 5, pw: ADM }).ok, '지급과 회수는 시스템 관리자만, 남은 포인트까지만 회수'); }
join('fake', '박관리', '자문 2팀'); ok(!pt('fake', 'asks').ok && !pt('mgr1', 'asks').ok && pt('mgr2', 'asks').ok && pt('top', 'asks').ok, '관리자와 같은 이름으로 가입하면 가려질 때까지 그 이름은 승인 못 함'); books['회원'].splice(books['회원'].findIndex(r => r[1] === 'fake'), 1); ok(pt('mgr1', 'asks').ok, '정리하면 다시 됨');
post({ t: 'office', token: T.top, pw: ADM, act: 'adminPermSave', no: no('kim'), off: ['opinion.buy', 'forms.up', 'share.up'], on: [], see: false, dl: false }); ok(op('kim', 'ask', { id: id2 }).code !== undefined && !op('kim', 'list').items && !pt('kim', 'rule', { co: 'x', title: 'x', file: 'x.txt', data: b64('z') }).ok && !pt('kim', 'share', { title: 'x', file: 'x.txt', data: b64('z') }).ok, '개인별 권한에서 막으면 구매, 요청, 올리기가 안 됨'); post({ t: 'office', token: T.top, pw: ADM, act: 'adminPermSave', no: no('kim'), off: [], on: [], see: false, dl: false });
/* 서버: 지우기, 탈퇴, 전에 올린 의견서 */
{ const x = add('kim', '지울 의견서', '김가상', '사아자', '지울 본문'); const i = ad('adm').log.find(y => y.what === '지울 의견서'); ad('admok', { ids: [i.id] }); const was = bal('kim'), did = String(books['의견서'].at(-1)[0]); op('lee', 'ask', { id: did }); ok(x.ok && was === 6 && op('top', 'del', { id: did, pw: ADM }).ok && bal('kim') === 3 && books['의견서 다운로드 요청'].at(-1)[7] === '닫힘', '의견서를 지우면 그 포인트를 거두고 기다리던 요청을 닫음'); ok(add('kim', '지울 의견서', '김가상', '사아자', '지울 본문').pt === 'wait', '지운 파일은 다시 올리면 다시 확인 대기'); }
delete props.PT_OLD; books['포인트 기록'].splice(1, 1); d = ad('adm'); ok(d.log.filter(x => x.st === '대기' && /연차휴가/.test(x.what)).length === 1 && ad('adm').log.length === d.log.length, '전에 올린 본인 의견서는 한 번만 확인 대기에 올림');
join('bye', '윤탈퇴', '자문 2팀'); op('bye', 'ask', { id: id2, why: '사유' }); add('bye', '탈퇴자 의견서', '윤탈퇴', '회사', '탈퇴 본문'); post({ t: 'leave', token: T.bye, p: dv('bye') }); ok(!/윤탈퇴/.test(JSON.stringify([books['포인트 기록'], books['의견서 다운로드 요청']])) && books['의견서 다운로드 요청'].at(-1)[6] === '' && add('kim', '주운 파일', '김가상', '회사2', '탈퇴 본문').pt === 'dup', '탈퇴하면 이름과 사유를 지우고, 같은 파일은 다시 적립되지 않음');

/* 화면 */
ad('admok', { ids: ad('adm').log.filter(x => x.st === '대기').map(x => x.id) }); for (const k of ['kim', 'lee', 'mgr1', 'mgr2', 'top']) post({ t: 'news', token: T[k], act: 'agree', on: false });
for (const [t, day] of [['통상임금 산입범위 변경에 따른 연차수당 재산정 의견서', '2026-09-14'], ['단시간근로자의 연차휴가 산정 방식 검토', '2026-03-02']]) op('mgr1', 'add', { title: '가상물류 ' + t, by: '박관리', co: '가상물류 주식회사', day, top: ['제60조'], file: t + '.txt', data: b64(t), pages: [t + ' '.repeat(3) + '본문'.repeat(1400)] });
{ const N = ['연차휴가 사용촉진 검토', '퇴직 시 미사용 연차수당 지급 의견서', '병가의 연차휴가 대체 가능 여부 검토', '회계연도 기준 연차휴가 부여 방법 검토', '육아휴직자의 연차휴가 산정 의견서', '연차휴가 시기변경권 행사 요건 검토', '출근율 산정과 소정근로일 검토', '교대제 근로자의 연차휴가 사용 의견서']; books['의견서'].slice(1, -2).forEach((r, i) => { r[7] = r[5] + ' ' + N[i % N.length]; }); for (const a of books['의견서 다운로드 요청'].slice(1)) { const r = books['의견서'].find(x => x[0] === a[4]); if (r) a[5] = g.ptMask_(r[7], r[5]); } }
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), key = crypto.pbkdf2Sync(APP, Buffer.from(html.match(/EMBED_SALT="([^"]+)"/)[1], 'base64'), 250000, 32, 'sha256'), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([iv, ci.update(zlib.gzipSync(JSON.stringify({ fetchedAt: '2099-01-01', yoji: [], main: [], overrides: {}, cfg: {} }))), ci.final(), ci.getAuthTag()]).toString('base64');
const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' }, tsalt = Buffer.from('nlrc-top').toString('base64');
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/api') { let b = ''; q.on('data', d => b += d).on('end', () => s.end(g.doPost({ postData: { contents: b } }))); return; } if (u === '/s/data.txt') return s.end(data);
  const f = path.join(docs, u.replace(/^\/s\//, '') || 'index.html'); if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream');
  if (/\/member\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace(/var API = '[^']*'/, "var API = '/api'")); if (/\/point\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace('POLL = 30000, FAST = 10000', 'POLL = 700, FAST = 500')); if (/\/opinions\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace('}, 20000);', '}, 600);'));
  fs.createReadStream(f).pipe(s);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const br = await chromium.launch(), errs = [];
const open = async (user, hash, o) => {
  const c = await br.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true, ...o }); c.setDefaultTimeout(8000); await c.addInitScript(() => localStorage.setItem('nlrc-updates-hide-until', '9999999999999')); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errs.push(user + ': ' + e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/s/#${hash}`); await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForSelector('#mbMe', { timeout: 20000 }); await p.waitForTimeout(400); return p;
};
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
try {
  const [k, m1, m2] = await Promise.all([open('lee', 'opinion'), open('mgr1', 'law'), open('mgr2', 'law')]);
  ad('admadj', { no: no('lee'), n: 4, memo: '시험' });
  await k.click('#sideNav [data-mode=law]'); await k.click('#sideNav [data-mode=opinion]'); await k.waitForFunction(() => /^의견서 \d+건\. 회사명/.test(document.querySelector('#opHint')?.textContent)); ok(await k.textContent('#opWrap [data-ptbal]') === '5', '잔액이 보임');
  await k.fill('#opQ', '통상임금'); await k.click('.op-hit >> nth=0'); ok(!/가상물류|박관리/.test(await k.textContent('#opDlg')) && await k.isEnabled('[data-act=buy]'), '회사명과 작성자 없이 구매와 요청 단추가 보임'); await shot(k, '1_구매와_요청');
  await k.click('.op-pane [data-act=ask]'); await k.fill('.op-why input', '유사한 통상임금 자문 건 참고'); await shot(k, '2_요청_사유'); await k.click('.op-why [type=submit]');
  await Promise.all([m1, m2].map(p => p.waitForSelector('.pt-ask[open]'))); ok(/이가상/.test(await m1.textContent('.pt-ask')) && !/가상물류/.test(await m1.textContent('.pt-ask')), '두 관리자에게 승인 창이 뜸'); await shot(m1, '3_관리자_승인창');
  await m1.click('.pt-ask [data-y=승인]'); await m2.waitForFunction(() => !document.querySelector('.pt-ask')); ok(/박관리 님이 먼저 승인했습니다/.test(await m2.textContent('#ptSay')), '다른 관리자의 창은 닫히고 처리한 사람이 나옴'); await shot(m2, '4_다른_관리자_창이_닫힘');
  await k.waitForFunction(() => /다운로드\(1회\)/.test(document.querySelector('.op-gate')?.textContent)); await shot(k, '5_승인됨_1회'); let [dl] = await Promise.all([k.waitForEvent('download'), k.click('.op-pane [data-act=down]')]); await k.waitForFunction(() => !/1회/.test(document.querySelector('.op-gate').textContent)); ok(!!dl, '승인받은 뒤 한 번 받고 단추가 사라짐');
  await k.click('.op-pane [data-act=buy]'); ok(/한 번 더 누르면 3포인트/.test(await k.textContent('.op-pane [data-act=buy]')), '구매는 한 번 더 확인'); [dl] = await Promise.all([k.waitForEvent('download'), k.click('.op-pane [data-act=buy]')]); await k.waitForFunction(() => /구매한 의견서/.test(document.querySelector('.op-gate').textContent)); ok(bal('lee') === 2, '구매하면 바로 받고 2포인트 남음'); await k.click('#opDlg [data-act=close]');
  await k.click('#opWrap [data-pt=me]'); await k.waitForSelector('.pt-log'); await shot(k, '6_내_포인트'); ok(await k.textContent('.pt-bal b') === '2', '내 포인트 창'); await k.keyboard.press('Escape');
  await k.click('#sideNav [data-mode=forms]'); await k.mouse.move(900, 700); await k.waitForTimeout(500); await k.click('#ruleWrap button >> nth=0'); await k.setInputFiles('#ruleWrap [type=file]', { name: '급여규정.txt', mimeType: 'text/plain', buffer: Buffer.from('급여') }); await k.fill('#ruleWrap [name=co]', '가상상사'); await shot(k, '7_회원사_규정_올리기'); await k.click('#ruleWrap [type=submit]'); await k.waitForFunction(() => /올렸습니다/.test(document.querySelector('#ruleWrap .sh-msg').textContent)); ok(true, '회원사 규정 올리기'); await k.click('#sideNav [data-mode=law]'); ok(!await k.isVisible('#ruleWrap'), '다른 탭에서는 보이지 않음');
  /* 관리자 창 */
  op('kim', 'ask', { id: String(books['의견서'].at(-1)[0]), why: '단시간근로자 자문' }); await m2.waitForSelector('.pt-ask[open]'); await m2.click('.pt-ask [data-y=""]'); await m2.waitForTimeout(900); ok(!await m2.locator('.pt-ask').count(), '「나중에」를 누르면 다시 뜨지 않음');
  await m2.click('#mbMe [data-a=info]'); await m2.click('.ad-n [data-s=asks]'); await m2.waitForSelector('.pt-his table'); ok(await m2.locator('.pt-wait .pt-card').count() === 1, '관리자 창에 승인 관리와 내역'); await shot(m2, '8_관리자_창_승인과_내역');
  await m2.click('.pt-wait [data-to=거부]'); await m2.waitForFunction(() => /거부했습니다/.test(document.querySelector('.ad-p .st-err').textContent)); ok(true, '창에서 거부');
  /* 시스템 관리 */
  const t = await open('top', 'law'); await t.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div class="st-modal on" id="tst"><div class="st-box wide ad"><div><nav class="ad-n"><b>시스템 관리</b><button>다운로드 승인</button><button aria-current="page">업로드 포인트</button></nav><div class="ad-p"></div></div></div></div>'); NLRC_POINT.admin(document.querySelector('#tst .ad-p')); });
  await t.fill('#tst input[type=password]', ADM); await t.click('#tst [type=submit]'); await t.waitForSelector('.pt-set'); ok(await t.locator('.pt-card').count() >= 2, '시스템 관리의 적립 확인'); await shot(t, '9_시스템관리_포인트'); await t.click('#tst [data-a=all]'); await t.waitForFunction(() => /모두 확인했습니다/.test(document.querySelector('#tst .st-err').textContent)); ok(bal('lee') === 3, '모두 확인하면 적립');
  await t.fill('.pt-set [name=price]', '5'); await t.click('.pt-set [type=submit]'); await t.waitForFunction(() => /저장했습니다/.test(document.querySelector('#tst .st-err').textContent)); ok(op('lee', 'state').pt.price === 5, '가격 바꾸기');
  { const was = bal('lee'), say = re => t.waitForFunction(r => new RegExp(r).test(document.querySelector('#tst .st-err').textContent), re), pick = async (n, k) => { await t.selectOption('.pt-adj [name=no]', no('lee')); await t.fill('.pt-adj [name=n]', n); await t.fill('.pt-adj [name=memo]', '우수 자료 공유'); if (k < 0) await shot(t, '11_포인트_지급_회수'); await t.click(`.pt-adj [value="${k}"]`); }; await pick('5', 1); await say('이가상 님에게 5포인트를 지급'); const up = bal('lee'); await pick('2', -1); await say('이가상 님에게서 2포인트를 회수'); ok(up === was + 5 && bal('lee') === was + 3, '화면에서 지급과 회수'); }
  const h = await open('lee', 'opinion', { viewport: { width: 390, height: 800 } }); await h.waitForSelector('#opQ'); await h.fill('#opQ', '단시간'); await h.click('.op-hit >> nth=0'); await shot(h, '10_휴대폰'); ok(await h.evaluate(() => document.querySelector('.op-gate').getBoundingClientRect().right <= innerWidth), '휴대폰에서 넘치지 않음');
} catch (e) { console.log('FAIL 도중에 멈춤: ' + e.message); bad++; }
ok(!errs.length, '화면 오류 없음 ' + errs.join(' / ')); await br.close(); srv.close(); console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
