// 의견서 찾기 점검. Code.gs, Office.gs, Opinion.gs, Work.gs 를 구글 기능을 흉내 낸 환경에서 돌리고, 지어낸 회원과 의견서로 화면을 조작합니다.
// 사용법: node tools/member/opinion-test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto'; import zlib from 'node:zlib';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(here, '../../docs'), shots = process.argv[2], APP = 'app-test', ADM = 'adm-test';

/* 구글 Apps Script 흉내 */
const books = {}, props = {}, cache = {}, files = {}, sg = b => [...b].map(x => x > 127 ? x - 256 : x), strip = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
const mk = grid => ({ getLastRow: () => grid.length, appendRow: v => { grid.push([...v].map(strip)); }, deleteRow: n => { grid.splice(n - 1, 1); }, setFrozenRows() { },
  getRange: (r, c, nr = 1, nc = 1) => { const o = { getValues: () => grid.slice(r - 1, r - 1 + nr).map(x => Array.from({ length: nc }, (_, i) => x[c - 1 + i] ?? '')), setValue: v => { grid[r - 1][c - 1] = strip(v); return o; }, setValues: v => { v.forEach((x, i) => { grid[r - 1 + i] ||= []; x.forEach((y, j) => { grid[r - 1 + i][c - 1 + j] = strip(y); }); }); return o; }, setFontWeight: () => o }; return o; } });
const ss = { getId: () => 'S', getUrl: () => 'S', getSheetByName: n => books[n] ? mk(books[n]) : null, insertSheet: n => { books[n] = []; return mk(books[n]); } };
const blob = (d, name) => ({ name, buf: Buffer.isBuffer(d) ? d : typeof d === 'string' ? Buffer.from(d) : Buffer.from(d.map(x => x & 255)), getBytes() { return sg(this.buf); }, getDataAsString() { return this.buf.toString('utf8'); } });
const file = b => { const id = 'F' + (Object.keys(files).length + 1), f = files[id] = { name: b.name, b, bin: false, getId: () => id, getBlob: () => f.b, setContent: s => { f.b = blob(s); }, setTrashed: v => { f.bin = v; }, isTrashed: () => f.bin, setName: n => { f.name = n; } }; return f; };
const dir = { getId: () => 'D', isTrashed: () => false, createFile: file };
const g = { console, Date, Logger: { log() { } }, MailApp: { getRemainingDailyQuota: () => 100 }, SpreadsheetApp: { create: () => ss, openById: () => ss, flush() { } }, DriveApp: { createFolder: () => dir, getFolderById: () => dir, getFileById: i => { if (!files[i]) throw new Error('none'); return files[i]; } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19), newBlob: (d, t, n) => blob(d, n), gzip: b => blob(zlib.gzipSync(b.buf)), base64Encode: b => Buffer.from(b.map(x => x & 255)).toString('base64'), base64Decode: s => sg(Buffer.from(s, 'base64')),
    computeHmacSha256Signature: (v, k) => sg(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => sg(crypto.createHash('sha256').update(v).digest()) } };
vm.createContext(g); const src = f => fs.readFileSync(path.join(here, f), 'utf8');
vm.runInContext(src('Code.gs').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM) + '\n' + src('Office.gs') + '\n' + src('Opinion.gs') + '\n' + src('Work.gs'), g); g.setup();
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), op = (token, act, o = {}) => post({ t: 'opinion', token, act, ...o }), adm = (act, o = {}) => post({ t: 'opinion', pw: ADM, act, ...o });
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };

/* 지어낸 의견서(docx) */
function zip(name, text) {
  const n = Buffer.from(name), d = Buffer.from(text), c = zlib.deflateRawSync(d), h = Buffer.alloc(30), e = Buffer.alloc(46), z = Buffer.alloc(22), crc = zlib.crc32 ? zlib.crc32(d) : 0;
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(c.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
  e.writeUInt32LE(0x02014b50, 0); e.writeUInt16LE(20, 4); e.writeUInt16LE(20, 6); e.writeUInt16LE(8, 10); e.writeUInt32LE(crc, 16); e.writeUInt32LE(c.length, 20); e.writeUInt32LE(d.length, 24); e.writeUInt16LE(n.length, 28);
  z.writeUInt32LE(0x06054b50, 0); z.writeUInt16LE(1, 8); z.writeUInt16LE(1, 10); z.writeUInt32LE(46 + n.length, 12); z.writeUInt32LE(30 + n.length + c.length, 16);
  return Buffer.concat([h, n, c, e, n, z]);
}
const docx = ls => zip('word/document.xml', '<w:document><w:body>' + ls.map(l => `<w:p><w:r><w:t>${l}</w:t></w:r></w:p>`).join('') + '</w:body></w:document>');
const body = (k, c) => ['Ⅰ. 질의 요지', `귀사는 ${k}에 관하여 질의하셨습니다. 해당 직원은 2023. 1. 5. 입사하였습니다.`, `1. ${k} 절차에 관한 취업규칙의 규정을 지키지 않고 징계위원회를 열어 의결한 경우에도 그 처분이 유효하다고 볼 수 있는지`, `2. 취업규칙에 재심 절차가 있음에도 재심을 거치지 않은 경우,`, `이는 ${c} 위반에 해당하는지`, 'Ⅱ. 검토 의견', ...[1, 2, 3, 4, 5, 6].flatMap(i => [`${i}. 쟁점 ${i}`, `${k} 여부는 ${c}에 따라 판단하여야 합니다. ${k}에 관한 사실관계와 자료를 차례로 살펴보면 다음과 같습니다.`])];
const F = (name, ls) => ({ name, mimeType: 'application/octet-stream', buffer: docx(ls) });
const A = F('징계_가.docx', ['영업팀장 징계해고의 정당성에 관한', '의 견 서', '2025. 3. 12.', '주식회사 가나다전자 귀중', '노무법인 예시', '공인노무사 홍 길 동', '공인노무사 김영희', ...body('징계해고', '근로기준법 제23조')]);
const B = F('징계_나.docx', ['수신: 가상물류 주식회사 대표이사', '제목: 비위행위자 징계해고 양정 검토', ...body('징계해고', '근로기준법 제23조 제1항'), '-끝-', '2026년 2월 3일', '노무법인 예시', '공인노무사 이철수', '공인노무사 박민수']);
const C = F('징계_다.docx', ['징계해고 절차와 징계사유 검토의견서', '작성일: 2024-07-01', '작성자: 최지우 공인노무사', '의료법인 가상재단 귀중', ...body('징계해고', '취업규칙')]);
// 머리글에 날짜가 있는 워드: 압축하지 않은 두 파일짜리 zip
const HEADDOC = (() => { const fs_ = [['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>연차휴가 사용촉진 검토의견서</w:t></w:r></w:p><w:p><w:r><w:t>연차휴가 사용촉진은 서면으로 하여야 합니다. 다음과 같이 검토하였습니다. 회사는 휴가 사용 시기를 지정하도록 촉구하여야 합니다.</w:t></w:r></w:p></w:body></w:document>'], ['word/header1.xml', '<w:hdr><w:p><w:r><w:t>2025. 6. 17.</w:t></w:r></w:p></w:hdr>']]; let at = 0; const L = [], C = []; for (const [n, t] of fs_) { const N = Buffer.from(n), d = Buffer.from(t), h = Buffer.alloc(30), e = Buffer.alloc(46); h.writeUInt32LE(0x04034b50, 0); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(N.length, 26); e.writeUInt32LE(0x02014b50, 0); e.writeUInt32LE(d.length, 20); e.writeUInt32LE(d.length, 24); e.writeUInt16LE(N.length, 28); e.writeUInt32LE(at, 42); L.push(h, N, d); C.push(e, N); at += 30 + N.length + d.length; } const c = Buffer.concat(C), z = Buffer.alloc(22); z.writeUInt32LE(0x06054b50, 0); z.writeUInt16LE(2, 8); z.writeUInt16LE(2, 10); z.writeUInt32LE(c.length, 12); z.writeUInt32LE(at, 16); return Buffer.concat([...L, c, z]); })();
const N = F('메모.docx', ['회의 메모', '사무실 이전 일정과 비품 구입을 정리하였다. 담당 부서에서 확인하기로 하였다.']);

/* 화면 */
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), key = crypto.pbkdf2Sync(APP, Buffer.from(html.match(/EMBED_SALT="([^"]+)"/)[1], 'base64'), 250000, 32, 'sha256'), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([iv, ci.update(zlib.gzipSync(JSON.stringify({ fetchedAt: '2099-01-01', yoji: [], main: [], overrides: {}, cfg: {} }))), ci.final(), ci.getAuthTag()]).toString('base64');
const type = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json' }; let old = false; const seen = [];
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/api') { let b = ''; q.on('data', d => b += d).on('end', () => { const r = old && /"t":"opinion"/.test(b) ? '{"ok":false,"error":"알 수 없는 요청입니다."}' : g.doPost({ postData: { contents: b } }); if (/"t":"opinion"/.test(b)) seen.push(r); s.end(r); }); return; }
  if (u === '/s/data.txt') return s.end(data);
  const f = path.join(docs, u.replace(/^\/s\//, '') || 'index.html'); if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream');
  if (/\/member\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace(/var API = '[^']*'/, "var API = '/api'"));
  fs.createReadStream(f).pipe(s);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/s/#opinion`, br = await chromium.launch(), errs = [];
const open = async (user, name, o) => {
  const c = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: shots ? 2 : 1, ...o }); c.setDefaultTimeout(6000); await c.addInitScript(() => localStorage.setItem('nlrc-updates-hide-until', '9999999999999')); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base);
  if (name) { await p.click('[data-mb=join]'); await p.fill('#mbApp', APP); await p.fill('#mbName', name); await p.fill('#mbMail', user + '@example.com'); await p.fill('#mbRole', '노무사'); await p.fill('#mbTeam', '자문 1팀'); await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.fill('#mbPw2', 'p'); await p.check('#mbT'); await p.check('#mbP'); await p.click('#mbForm [type=submit]'); await p.waitForFunction(() => /가입했습니다/.test(document.querySelector('.mb-msg')?.textContent)); }
  await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForSelector('#opMap .op-page', { timeout: 20000 }); await p.waitForTimeout(300); return p;
};
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(450); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
const big = (p, i, n) => p.locator('.op-up').nth(i).locator(`[data-act=big][data-n="${n}"]`).click();
const upload = async (p, f, law = 0) => { await p.click('#opUp'); await p.setInputFiles('#opFile', f); await p.waitForFunction(n => { const a = [...document.querySelectorAll('.op-up')]; return a.length === n && a.every(x => !/읽고 추천합니다/.test(x.textContent)); }, f.length); await p.waitForTimeout(400); if (law >= 0) for (let i = 0; i < f.length; i++) await big(p, i, law); };
const send = async p => { await p.click('#opForm [type=submit]'); await p.waitForFunction(() => /건을 올렸습니다/.test(document.querySelector('#opMsg').textContent)); return p.textContent('#opMsg'); };
// 사이트의 「관리자」 창 자리에 회원 관리를 띄웁니다
const mbox = async p => { await p.evaluate(() => { document.getElementById('tst')?.remove(); document.body.insertAdjacentHTML('beforeend', '<div id="tst" class="st-box wide" style="position:fixed;inset:20px;z-index:999;max-height:none;overflow:auto;background:#fff"></div>'); NLRC_MEMBER.mount(document.getElementById('tst')); }); }, unbox = p => p.evaluate(() => document.getElementById('tst').remove());
const login = async (p, pw) => { await mbox(p); await p.fill('#tst input[type=password]', pw); await p.click('#tst [type=submit]'); };
const tok = p => p.evaluate(() => localStorage.getItem('nlrcMember')), vals = (p, i) => p.locator('.op-up').nth(i).evaluate(u => [...u.querySelectorAll('[data-f]')].map(x => x.value).join('|')), row = (p, id) => p.locator(`#opMap .op-slot .op-row[data-id="${id}"]`), S = '제23조 제1항 해설 2';
try {
  const [a, b] = await Promise.all([open('u1', '김올림'), open('u2', '박조회')]), ta = await tok(a), tb = await tok(b);
  await shot(a, '1_목차_책');
  /* 권한 없는 회원: 올리기만 */
  ok(!await a.locator('#opType').isVisible() && /관리자가 허용한 회원만/.test(await a.textContent('#opHint')), '처음에는 검색 권한이 없음');
  await upload(a, [A, B, C, N]); await a.setViewportSize({ width: 1440, height: 1500 }); await shot(a, '2_올리기'); await a.setViewportSize({ width: 1440, height: 900 });
  ok(await vals(a, 0) === '영업팀장 징계해고의 정당성에 관한 의견서|주식회사 가나다전자||홍길동, 김영희|2025-03-12' && await vals(a, 1) === '비위행위자 징계해고 양정 검토|가상물류 주식회사||이철수, 박민수|2026-02-03' && await vals(a, 2) === '징계해고 절차와 징계사유 검토의견서|의료법인 가상재단|병원·의료기관|최지우|2024-07-01', '제목, 회사명, 작성자(여러 명), 날짜가 저절로 채워짐');
  ok(await a.locator('.op-up').nth(1).locator('[data-act=sug][aria-pressed=true]').textContent() === '✓ ' + S + ' 징계해고' && /추천할 목차를 찾지 못했습니다/.test(await a.locator('.op-up').nth(3).textContent()), '목차 추천, 근거가 없으면 추천하지 않음');
  await a.click('#opForm [type=submit]'); ok(/1건에 빈칸/.test(await a.textContent('#opMsg')), '빈칸이 있으면 올리지 않음');
  const n = a.locator('.op-up').nth(3); await n.locator('[data-f=co]').fill('다라상사'); await n.locator('[data-act=choose]').click(); await a.fill('#opPQ', '사용 촉진'); await a.click('#opPF button >> nth=0'); await a.waitForTimeout(400); await a.locator('#opPMap .op-row[data-id="제60조"]').click(); await shot(a, '3_목차_고르기');
  ok(await a.textContent('#opPS') === '고른 목차: 제61조 연차 유급휴가의 사용 촉진, 제60조 연차 유급휴가', '목차 창에서 직접 고름'); await a.click('[data-act=pdone]');
  ok(/^4건을 올렸습니다/.test(await send(a)) && books['의견서'].length === 5 && books['의견서'][1][4] === '김올림', '권한 없는 회원도 올릴 수 있음'); await a.click('#opForm [data-act=up]');
  await a.click('[data-nav="2"]'); await a.waitForTimeout(400); await row(a, S).click(); ok(/검색 권한이 없습니다/.test(await a.textContent('#opDlg')), '권한 없는 회원은 볼 수 없음'); await a.click('#opDlg [data-act=close]');
  ok(!seen.join().includes('가나다전자') && !seen.join().includes('영업팀장'), '권한 없는 회원에게 회사명·제목을 보내지 않음');
  const id = String(books['의견서'][1][0]);
  ok(op(ta, 'list').items === undefined && !op(ta, 'get', { id }).ok && !op(ta, 'del', { id }).ok && !op(ta, 'edit', { id, co: 'x', title: 'x', top: ['제1조'] }).ok && !op(ta, 'members').ok && !op(ta, 'perm', { no: '1', see: true }).ok && op('', 'list').code === 'login' && op('', 'add', {}).code === 'login', '저장소가 권한 없는 요청과 로그인하지 않은 요청을 거절');
  ok(post({ t: 'opinion', pw: 'no', act: 'members' }).code === 'auth' && !op(ta, 'add', { co: 'x', title: 'x', top: ['제1조'], file: 'a.pdf', data: Buffer.from('MZ....').toString('base64') }).ok && !op(ta, 'add', { co: 'x', title: 'x', top: ['제1조'], file: 'a.constructor', data: 'QUFB' }).ok, '틀린 관리자 비밀번호, 확장자와 다른 파일은 거절');
  /* 첫 장 오른쪽 위의 날짜: PDF(글 순서가 뒤에 있음)와 워드 머리글 */
  const pp = await br.newPage(); await pp.setContent(`<body style="font:16px sans-serif"><h1 style="margin-top:80px">연차휴가 사용촉진 절차 검토의견서</h1><p>주식회사 가나다전자 귀중</p><p>질의하신 내용을 다음과 같이 검토하였습니다. ${'연차휴가 사용촉진은 서면으로 하여야 합니다. '.repeat(12)}</p><p>2025. 5. 2. 공인노무사 홍길동</p><div style="position:absolute;right:20px;top:10px">2025. 4. 28.</div></body>`); const pdf = await pp.pdf({ format: 'A4' }); await pp.close();
  await upload(a, [{ name: '위쪽날짜.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: '머리글날짜.docx', mimeType: 'application/octet-stream', buffer: HEADDOC }], -1);
  ok(!await a.locator('.op-place [data-act=sug]').count() && /대분류를 고르면/.test(await a.locator('.op-place').first().textContent()) && !/스캔본/.test(await a.locator('.op-up').nth(0).locator('.fm-hint').textContent()), '대분류를 고르기 전에는 추천하지 않음');
  const dv = [await vals(a, 0), await vals(a, 1)].map(v => v.split('|').pop()); ok(dv.join() === '2025-04-28,2025-06-17' && /첫 장 위쪽의/.test(await a.locator('.op-up').nth(0).textContent()), '첫 장 오른쪽 위 날짜를 PDF와 워드 머리글에서 읽음 ' + dv); await shot(a, '15_위쪽_날짜'); await a.click('#opForm [data-act=up]');
  /* 대분류를 고르면 그 법령에서 추천 */
  await upload(a, [F('교섭.docx', ['교섭창구 단일화와 불법파견 검토의견서', '수신: 가상물류 주식회사', '노동조합법 제29조의2에 따른 교섭창구 단일화 절차를 본다. 교섭대표노동조합 교섭요구', '파견법 제6조의2에 따른 직접고용 의무를 본다. 불법파견 불법파견'])], -1);
  const pick = () => a.locator('.op-up [data-act=sug][aria-pressed=true]').allTextContents().then(x => x.join()); await big(a, 0, 1); const p1 = await pick(); await shot(a, '20_대분류_추천'); await big(a, 0, 2); const p2 = await pick(); await big(a, 0, 3); const p3 = await pick(), none3 = await a.locator('.op-place').textContent(); ok(/노동조합법 제29조의2 /.test(p1) && /^✓ 파견법 제/.test(p2) && p3 === '' && /추천할 목차를 찾지 못했습니다/.test(none3), '대분류마다 그 법령의 목차를 추천 ' + [p1, p2, p3]);
  await big(a, 0, 1); await a.click('.op-up [data-act=choose]'); ok(await a.locator('#opPick .op-laws [aria-pressed=true]').textContent() === '노동조합법', '목차 창이 고른 대분류에서 열림'); await a.click('#opPick [data-act=plaw][data-n="2"]'); await a.waitForTimeout(300); await a.locator('#opPMap .op-row[data-id="기간제법 제4조"]').click(); await shot(a, '21_목차_고르기_법령탭'); await a.click('[data-act=pdone]'); const p4 = await pick(); await send(a); const last = books['의견서'].pop(); ok(last[10] === '노동조합법 제29조의2 | 기간제법 제4조', '두 법령의 목차를 함께 저장 ' + p4); await a.click('#opForm [data-act=up]');
  /* 관리자: 아이디별 권한 */
  const c = await open('boss', '최관리'); ok(!await c.locator('#opWrap [data-act=adm], #opWrap .op-key').count(), '탭 안에 관리자 단추와 아래 안내 문구가 없음'); await login(c, 'no'); await c.waitForFunction(() => /맞지 않습니다/.test(document.querySelector('#tst').textContent)); ok(!await c.locator('.op-pt').count(), '회원 관리 비밀번호가 틀리면 안 열림');
  await login(c, ADM); await c.waitForSelector('.op-pt tbody input'); ok(await c.locator('.op-pt input:checked').count() === 0, '모든 회원의 권한이 처음에는 꺼져 있음');
  const tick = async (u, k) => { await c.click(`[aria-label="${u} ${k}"]`); await c.waitForFunction(u => new RegExp('^' + u + '.*저장했습니다').test([...document.querySelectorAll('#tst .op-perr')].pop().textContent) && ![...document.querySelectorAll('.op-pt input')].some(i => i.disabled), u); };
  await tick('u2', '검색'); ok(op(tb, 'list').see === true && op(tb, 'list').dl === false && op(tb, 'list').items.length === 4 && !op(tb, 'get', { id }).ok && !op(ta, 'list').see, '검색만 허용하면 그 회원만 보고, 다운로드는 안 됨'); await shot(c, '4_권한_관리');
  await unbox(c); ok(/의견서 4건/.test(await c.textContent('#opHint')) && await c.isVisible('#opWrap [data-act=admoff]'), '「관리자」 창에서 비밀번호를 넣으면 이 탭에서도 모두 봄');
  /* 검색 허용 회원 */
  await b.click('#sideNav [data-mode=law]'); await b.click('#sideNav [data-mode=opinion]'); await b.waitForFunction(() => /의견서 4건/.test(document.querySelector('#opHint')?.textContent)); await b.mouse.move(700, 40); await b.waitForTimeout(300); await shot(b, '5_건수가_보이는_책');
  const tab = n => b.click(`#opWrap .op-laws button >> nth=${n}`), fits = () => b.evaluate(() => [...document.querySelectorAll('#opMap .op-slot .op-page')].every(p => { const f = p.querySelector('.op-folio').getBoundingClientRect().top; return [...p.querySelectorAll('.op-row,h3')].every(r => r.getBoundingClientRect().bottom <= f + 1 && r.scrollWidth <= r.clientWidth + 1); }));
  await tab(1); await b.waitForTimeout(300); ok(/노동조합 및 노동관계조정법/.test(await b.textContent('#opMap .op-run')) && await row(b, '노동조합법 제2조').locator('.n').textContent() === '제2조 정의' && await fits(), '노동조합법 탭은 조문 목차 책'); await shot(b, '16_노동조합법'); await b.click('#opMap [data-nav="6"]'); await b.waitForTimeout(1150); ok(await fits(), '노동조합법 가운데 쪽도 넘치지 않음'); await shot(b, '17_노동조합법_쟁의');
  await tab(2); await b.waitForTimeout(300); ok((await b.locator('#opMap .op-nav div').allTextContents()).join() === '파트1 기간제법,파트2 파견법' && await fits(), '기간제/파견법 탭은 두 파트'); await shot(b, '18_기간제_파견법'); await b.click('#opMap [data-nav="8"]'); await b.waitForTimeout(1150); ok(/파견근로자 보호/.test(await b.locator('#opMap .op-slot.r .op-run, #opMap .op-slot.l .op-run').last().textContent()) && await fits(), '파트2로 넘어감'); await shot(b, '19_파견법');
  await tab(3); await b.waitForTimeout(300); const rl = await b.locator('#opMap .op-row .n b').allTextContents(); ok(rl.length === 17 && rl[0] === '남녀고용평등법' && rl[15] === '근로복지기본법' && rl[16] === '목차에 없는 주제' && await fits() && !await b.locator('.op-laws small').count(), '기타 법령은 16개 법률이 나란히 ' + rl.length); await b.mouse.move(700, 40); await shot(b, '14_기타_법령'); await tab(0); await b.waitForTimeout(300);
  const vis = () => b.evaluate(() => [...document.querySelectorAll('#opMap .op-slot .op-page')].map(p => p.querySelector('.op-folio').textContent).join('-')), t0 = await vis();
  await b.click('.op-turn.next'); await b.waitForTimeout(330); const mid = await b.locator('.op-leaf').count(); await shot(b, '13_넘기는_중'); await b.waitForTimeout(950); const t1 = await vis(); await b.focus('#opMap'); await b.keyboard.press('ArrowLeft'); await b.waitForTimeout(1150); const t2 = await vis();
  ok(t0 === '1-2' && mid === 1 && t1 === '3-4' && t2 === '1-2' && !await b.locator('.op-leaf').count(), '책장을 넘기고 화살표 키로 돌아옴 ' + [t0, t1, t2]);
  const box = await b.locator('.op-slot.r').boundingBox(); await b.mouse.move(box.x + 200, box.y + 200); await b.mouse.down(); await b.mouse.move(box.x + 60, box.y + 260, { steps: 4 }); const mv = await b.evaluate(() => getComputedStyle(document.querySelector('.op-book')).transform); await b.mouse.up(); await b.waitForTimeout(1150); ok(mv === 'none' && await vis() === '1-2', '끌어도 움직이지 않음');
  ok(await b.evaluate(() => { const o = [...document.querySelectorAll('#opMap .op-page')]; return o.every(p => { const r = p.querySelectorAll('.op-row'), f = p.querySelector('.op-folio'); return r[r.length - 1].getBoundingClientRect().bottom <= f.getBoundingClientRect().top + 1; }); }), '조문이 쪽 밖으로 넘치지 않음');
  await b.click('[data-nav="2"]'); await b.waitForTimeout(1150); await b.mouse.move(700, 40); await shot(b, '6_제2장'); await row(b, S).locator('.c').click();
  ok(await b.locator('.op-tab').count() === 3 && await b.locator('.op-pane').count() === 1, '목차 오른쪽 단추로 의견서 팝업, 의견서마다 탭'); await b.click('[data-act=cols][data-n="2"]'); ok(await b.locator('.op-front:not([open])').count() === 2 && /질의 요지/.test(await b.locator('.op-doc > p').first().textContent()), '표지는 접고 본문부터 보임'); const qw = await b.locator('.op-pane').first().locator('.op-doc p.q').evaluateAll(a => a.map(x => getComputedStyle(x).fontWeight).join()); ok(qw === '800,800,800', '질문은 이어지는 줄까지 같은 굵기 ' + qw); await shot(b, '7_나란히_비교'); const al = await b.locator('.op-pane').first().locator('.op-doc').evaluate(d => { d.scrollTop = 1e6; return [...d.children].slice(-5).map(x => getComputedStyle(x).textAlign).join(); }); ok(al === 'right,center,center,center,center', '「-끝-」은 오른쪽, 날짜·법인명·공인노무사는 가운데 ' + al); await shot(b, '12_끝부분_정렬');
  await b.locator('.op-tab').nth(2).click(); ok((await b.locator('.op-pane h3').allTextContents()).join() === '징계해고 절차와 징계사유 검토의견서,영업팀장 징계해고의 정당성에 관한 의견서', '탭을 누르면 고른 칸이 바뀜');
  ok(!await b.locator('[data-act=down]').count() && !await b.locator('.op-pane [data-act=edit]').count(), '다운로드와 관리 단추가 없음');
  await b.selectOption('#opType2', '병원·의료기관'); ok(await b.locator('.op-tab').count() === 1, '회사 성격으로 거름'); await b.selectOption('#opType2', ''); await b.click('#opDlg [data-act=close]');
  await b.fill('#opQ', '가나다전자'); ok(await b.locator('.op-hit').count() === 1, '의견서 찾기'); await b.fill('#opQ', '징계해고'); await shot(b, '8_찾기'); await b.click('.op-hit >> nth=0'); ok(await b.evaluate(() => document.querySelector('#opDlg').open), '찾은 의견서를 엶'); await b.click('#opDlg [data-act=close]');
  /* 각주: 새로 올린 파일과, 각주 표시를 넣기 전에 올린 파일 */
  const fx = e => ({ name: '각주.' + e, mimeType: 'application/octet-stream', buffer: fs.readFileSync(path.join(here, '../opinions/fixtures/note.' + e)) }), kinds = ['hwp', 'hwpx', 'docx', 'pdf'];
  await upload(b, kinds.map(fx)); for (let i = 0; i < 4; i++) { const u = b.locator('.op-up').nth(i); await u.locator('[data-f=title]').fill('각주 ' + kinds[i]); await u.locator('[data-f=co]').fill('각주상사' + i); } await send(b); await b.click('#opForm [data-act=up]'); const D4 = op(tb, 'list').items.filter(x => /^각주 /.test(x.title)), got = [];
  for (const k of kinds) { await b.fill('#opQ', '각주 ' + k); await b.locator('.op-hit', { hasText: '각주 ' + k }).filter({ has: b.locator('b', { hasText: new RegExp('^각주 ' + k + '$') }) }).click(); got.push(await b.locator('.op-pane .op-fn').evaluateAll(a => a.map(x => x.dataset.n + x.dataset.t.slice(0, 2)).join())); if (k !== 'pdf') await b.click('#opDlg [data-act=close]'); }
  ok(got.join('|') === '1첫째,2둘째,3셋째|1첫째,2둘째,3셋째|1첫째,2둘째,3셋째,4넷째|1근로,2대법,3셋째', '네 형식의 각주를 달린 자리에 표시 ' + got.join('|'));
  const fn = b.locator('.op-pane .op-fn'), tipIn = () => b.evaluate(() => { const r = document.querySelector('.op-tip')?.getBoundingClientRect(); return !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }); await fn.nth(1).scrollIntoViewIfNeeded(); await b.waitForTimeout(100); await fn.nth(1).click(); const t1n = await b.textContent('.op-tip'); ok(/^각주 2대법원 판결의 취지/.test(t1n) && await tipIn(), '번호를 누르면 말풍선'); await shot(b, '22_각주_말풍선');
  await b.keyboard.press('Escape'); const e1 = await b.locator('.op-tip').count(), o1 = await b.evaluate(() => document.querySelector('#opDlg').open); await fn.nth(1).click(); await fn.nth(1).click(); const e2 = await b.locator('.op-tip').count(); await fn.nth(1).click(); await b.click('.op-pane h3'); ok(!e1 && o1 && !e2 && !await b.locator('.op-tip').count(), 'Esc, 다시 누르기, 다른 곳 누르기로 말풍선만 닫힘'); await b.click('#opDlg [data-act=close]'); await b.fill('#opQ', '사용촉진은 서면으로 하여야'); ok(await b.locator('.op-hit').count() >= 3, '각주가 낱말을 끊지 않고 검색됨'); await b.fill('#opQ', '');
  /* 목차에서 없앤 보칙·벌칙에 넣었던 의견서도 남음 */
  books['의견서'].find(r => r[7] === '각주 hwpx')[10] = '노동조합법 제94조';
  const old1 = D4.find(x => x.title === '각주 hwp'); g.opPut_(old1.id, ['연차휴가 사용촉진 검토의견서\n연차휴가 사용촉진은 서면으로 하여야 합니다.\n첫째 각주 근로기준법 제61조']); books['의견서'].find(r => r[0] === old1.id)[1] = new Date('2026-12-30T00:00:00Z');
  await b.click('#sideNav [data-mode=law]'); await b.click('#sideNav [data-mode=opinion]'); await b.waitForFunction(() => /의견서 8건/.test(document.querySelector('#opHint')?.textContent)); await b.fill('#opQ', '각주상사1'); ok(/목차에 없는 주제/.test(await b.textContent('.op-hit >> nth=0')), '없앤 벌칙 조문에 넣은 의견서는 「목차에 없는 주제」에 남음'); await b.fill('#opQ', '각주상사0'); await b.click('.op-hit >> nth=0'); await b.waitForTimeout(500); const n0 = await b.locator('.op-fn').count(); await b.click('#opDlg [data-act=close]'); adm('perm', { no: books['회원'].find(r => r[1] === 'u2')[0], see: true, dl: true });
  await b.click('#sideNav [data-mode=law]'); await b.click('#sideNav [data-mode=opinion]'); await b.waitForFunction(() => /의견서 8건/.test(document.querySelector('#opHint')?.textContent)); await b.fill('#opQ', '각주상사0'); await b.click('.op-hit >> nth=0'); await b.waitForSelector('.op-fn'); ok(n0 === 0 && await b.locator('.op-fn').count() === 3, '전에 올린 의견서는 다운로드가 허용된 회원이 열면 원본에서 각주를 읽음'); await b.click('#opDlg [data-act=close]'); adm('perm', { no: books['회원'].find(r => r[1] === 'u2')[0], see: true, dl: false }); for (const x of D4) adm('del', { id: x.id });
  /* 다운로드 허용, 관리자의 고치기·삭제 */
  await mbox(c); await c.waitForSelector('.op-pt tbody input'); await tick('u1', '다운로드'); ok(await c.locator('[aria-label="u1 검색"]').isChecked(), '다운로드를 켜면 검색도 켜짐'); await unbox(c);
  await a.click('#sideNav [data-mode=law]'); await a.click('#sideNav [data-mode=opinion]'); await a.waitForFunction(() => /의견서 4건/.test(document.querySelector('#opHint')?.textContent)); await a.mouse.move(700, 40); await a.waitForTimeout(300); await a.click('[data-nav="2"]'); await a.waitForTimeout(400); await row(a, S).click();
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('[data-act=down]')]); ok(fs.readFileSync(await dl.path()).equals(B.buffer) , '허용된 회원은 원본을 받음 ' + dl.suggestedFilename());
  await a.locator('.op-pane select').selectOption('중견기업'); await a.waitForFunction(() => /저장했습니다/.test(document.querySelector('.op-acts .sh-msg').textContent)); ok(books['의견서'].some(r => r[6] === '중견기업'), '올린 본인이 회사 성격을 고름');
  await a.click('.op-pane [data-act=edit]'); await a.fill('[data-f=by]', '이철수'); await a.click('[data-act=retop]'); await a.fill('#opPQ', '제27조'); await a.click('#opPF button >> nth=0'); await a.click('[data-act=pdone]'); await shot(a, '9_관리'); await a.click('.op-edit [data-act=save]'); await a.waitForSelector('.op-edit', { state: 'detached' }); ok(books['의견서'].some(r => r[8] === '이철수' && r[10] === S + ' | 제27조'), '작성자와 목차 고치기'); await a.click('#opDlg [data-act=close]');
  await c.click('[data-act=admoff]'); await c.waitForFunction(() => /관리자가 허용한/.test(document.querySelector('#opHint')?.textContent)); ok(true, '관리자를 끄면 다시 안 보임');
  await login(c, ADM); await c.waitForSelector('.op-pt tbody input'); await tick('u2', '검색'); await unbox(c); await c.waitForSelector('#opWrap [data-act=admoff]'); ok(!op(tb, 'list').see, '권한을 끄면 바로 막힘');
  await c.click('[data-nav="2"]'); await c.waitForTimeout(400); await row(c, S).click(); await c.click('.op-pane [data-act=edit]'); await c.click('.op-edit [data-act=del]'); await c.click('.op-edit [data-act=del]'); await c.waitForFunction(() => document.querySelectorAll('.op-tab').length === 2); ok(books['의견서'].length === 4 && Object.values(files).filter(f => f.bin).length === 5, '관리자가 삭제'); await c.click('#opDlg [data-act=close]');
  /* 관리자 창의 회원 관리에도 같은 표, 회원 삭제 */
  await mbox(c); await c.waitForSelector('#tst .op-pt tbody tr'); await shot(c, '10_관리자_창');
  const no = books['회원'].find(r => r[1] === 'u1')[0]; post({ t: 'admin', pw: ADM, act: 'del', no }); ok(!books['의견서 권한'].some(r => r[1] === 'u1') && books['의견서'].slice(1).every(r => !r[4]) && op(ta, 'list').code === 'login', '회원을 지우면 권한과 올린 사람 이름도 지워짐');
  old = true; await b.click('#sideNav [data-mode=law]'); await b.click('#sideNav [data-mode=opinion]'); await b.waitForFunction(() => /의견서 코드가 아직 없습니다/.test(document.querySelector('#opWrap').textContent)); ok(true, '구글 코드를 넣기 전에는 안내'); old = false;
  await unbox(c); await c.setViewportSize({ width: 390, height: 780 }); ok(await c.evaluate(() => document.documentElement.scrollWidth <= 390), '휴대폰 폭에서 옆으로 넘치지 않음'); await c.locator('#opMap').scrollIntoViewIfNeeded(); await c.evaluate(() => document.querySelector('#opMap').scrollIntoView()); await shot(c, '11_휴대폰');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
} catch (e) { bad++; console.log('FAIL', e.message.split('\n').slice(0, 8).join('\n'), errs); }
await br.close(); srv.close(); console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
