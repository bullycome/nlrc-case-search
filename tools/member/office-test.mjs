// 내부관리(휴가 등 신청, 외근 등록, 결재/승인) 점검. Code.gs 와 Office.gs 를 구글 기능을 흉내 낸 환경에서 돌리고, 지어낸 회원으로 화면을 조작합니다.
// 사용법: node tools/member/office-test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto'; import zlib from 'node:zlib';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(here, '../../docs'), shots = process.argv[2], APP = 'app-test', ADM = 'adm-test', VPW = 'vault-test';

/* 구글 Apps Script 흉내(시트 여러 개) */
const books = {}, props = {}, cache = {}, bytes = b => [...b].map(x => x > 127 ? x - 256 : x), strip = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
const mk = grid => ({ getLastRow: () => grid.length, appendRow: v => { grid.push([...v].map(strip)); }, deleteRow: n => { grid.splice(n - 1, 1); }, setFrozenRows() { },
  getRange: (r, c, nr = 1, nc = 1) => { const o = { getValues: () => grid.slice(r - 1, r - 1 + nr).map(x => Array.from({ length: nc }, (_, i) => x[c - 1 + i] ?? '')), setValue: v => { grid[r - 1][c - 1] = strip(v); return o; }, setValues: v => { v.forEach((x, i) => { grid[r - 1 + i] ||= []; x.forEach((y, j) => { grid[r - 1 + i][c - 1 + j] = strip(y); }); }); return o; }, setFontWeight: () => o }; return o; } });
const ss = { getId: () => 'S', getUrl: () => 'S', getSheetByName: n => books[n] ? mk(books[n]) : null, insertSheet: n => { books[n] = []; return mk(books[n]); } };
const g = { console, MailApp: { getRemainingDailyQuota: () => 100, sendEmail: o => { if (mailDown) throw new Error('quota'); mails.push(o); } }, Date, Logger: { log() { } }, SpreadsheetApp: { create: () => ss, openById: () => ss, flush() { } },
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }), getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19),
    computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => bytes(crypto.createHash('sha256').update(v).digest()) } };
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(here, 'Code.gs'), 'utf8').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM), g); vm.runInContext(fs.readFileSync(path.join(here, 'Office.gs'), 'utf8'), g); vm.runInContext(fs.readFileSync(path.join(here, 'Work.gs'), 'utf8'), g); for (const f of ['Opinion.gs', 'Perm.gs']) vm.runInContext(fs.readFileSync(path.join(here, f), 'utf8'), g); g.setup(); g.APPROVE = false;
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), of = (token, act, o = {}) => post({ t: 'office', token, act, ...o }), adm = (act, o = {}) => post({ t: 'office', pw: ADM, act, ...o });

let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const derive = (id, pw) => crypto.pbkdf2Sync(pw, 'x' + id, 1, 32, 'sha256').toString('hex'), T = {};
for (const [id, name] of [['shin', '신청인'], ['il', '일차장'], ['i', '이차장'], ['sam', '삼차장']]) { post({ t: 'join', id, name, p: derive(id, 'p'), app: APP, agree: true, ...(id === 'sam' ? {} : { mail: id + '@example.com', role: '노무사', team: '자문 1팀' }) }); T[id] = post({ t: 'login', id, p: derive(id, 'p') }).token; }
const no = Object.fromEntries(adm('adminLines').members.map(m => [m.id, m.no]));

const mails = []; let mailDown = false;
/* 저장소 */
ok(!post({ t: 'office', act: 'adminDocs', pw: 'x' }).ok && !post({ t: 'office', act: 'adminSave', pw: '', team: '가', nos: [no.il] }).ok, '회원 관리 비밀번호가 없으면 관리자 기능 안 됨');
ok(['teams', 'submit', 'docs', 'decide', 'outs', 'outadd', 'outdel'].every(a => post({ t: 'office', act: a, ym: '2027-01' }).code === 'login'), '로그인하지 않으면 아무것도 안 됨');
ok(adm('adminSave', { team: '자문1팀', nos: [no.il, no.i, no.sam] }).lines.length === 1 && !adm('adminSave', { team: '자문1팀', nos: [no.il] }).ok, '결재라인 등록, 같은 팀 이름은 거절');
adm('adminSave', { team: '자문2팀', nos: [no.i] });
const D = { team: '자문1팀', kind: '연차휴가', from: '2027-01-04', to: '2027-01-05' };
ok(!of(T.shin, 'submit', { ...D, to: '2027-01-03' }).ok && !of(T.shin, 'submit', { ...D, team: '없는팀' }).ok && !of(T.shin, 'submit', { ...D, from: '2027-02-30', to: '2027-03-02' }).ok, '거꾸로 된 기간, 없는 팀, 없는 날짜는 거절');
ok(of(T.shin, 'submit', { ...D, name: '다른사람' }).first === '일차장' && books['휴가 등 신청'][1][3] === '신청인', '성명은 로그인한 회원 이름으로 저장');
ok(mails.length === 1 && mails[0].to === 'il@example.com' && !/연차/.test(JSON.stringify(mails[0])), '상신하면 1차에게만 메일, 휴가 종류는 적지 않음');
const seen = () => ['il', 'i', 'sam'].map(k => of(T[k], 'docs').wait.length).join(), id = of(T.shin, 'docs').mine[0].id;
ok(seen() === '1,0,0', '1차가 결재하기 전에는 1차에게만 보임');
ok(!of(T.i, 'decide', { id, ok: true }).ok && !of(T.shin, 'decide', { id, ok: true }).ok, '차례가 아닌 사람과 신청인은 결재 안 됨');
of(T.il, 'decide', { id, ok: true, note: '인수인계 확인' }); ok(seen() === '0,1,0' && !of(T.il, 'decide', { id, ok: false }).ok, '1차 승인 뒤 2차에게만 보이고, 한 번 한 결재는 못 바꿈');
adm('adminSave', { old: '자문1팀', team: '자문1팀', nos: [no.il] });
ok(mails.length === 2 && mails[1].to === 'i@example.com', '1차가 승인하면 2차에게 메일');
ok(of(T.i, 'decide', { id, ok: true }).mailed === false && mails.length === 2, '이메일이 없는 결재권자는 메일 없이 진행'); ok(seen() === '0,0,1' && of(T.shin, 'docs').mine[0].st === '진행', '라인을 바꿔도 이미 올린 문서는 3차까지 감');
of(T.sam, 'decide', { id, ok: true }); ok(of(T.shin, 'docs').mine[0].st === '승인' && of(T.il, 'docs').done.length === 1, '3차까지 승인하면 완료, 1차는 결재한 문서로 확인');
adm('adminSave', { old: '자문1팀', team: '자문1팀', nos: [no.il, no.i, no.sam] });
mailDown = true; ok(of(T.shin, 'submit', D).ok, '메일을 못 보내도 상신은 됨'); mailDown = false; const id2 = of(T.shin, 'docs').mine[0].id; ok(!of(T.il, 'decide', { id: id2, ok: false, note: ' ' }).ok && of(T.il, 'docs').wait.length === 1, '사유 없이는 반려 안 됨'); of(T.il, 'decide', { id: id2, ok: false, note: '=1+1' });
ok(seen() === '0,0,0' && of(T.shin, 'docs').mine[0].st === '반려' && of(T.shin, 'docs').mine[0].steps[0].note === '=1+1' && of(T.sam, 'docs').done[0].steps[0].note === '인수인계 확인', '반려하면 멈추고 신청인이 사유를 봄');
books['휴가 등 신청'][1][1] = new Date(Date.now() - 367 * 86400000);
ok(of(T.shin, 'docs').mine.length === 1 && of(T.il, 'docs').done.length === 1 && adm('adminDocs').docs.length === 2, '1년이 지나면 본인과 결재권자에게는 안 보이고 관리자에게는 보임');
{ const n = adm('adminDocs').docs, x = n[0].id; ok(!of(T.il, 'adminDocDel', { id: x }).ok && !post({ t: 'office', pw: 'x', act: 'adminDocDel', id: x }).ok && adm('adminDocs').docs.length === n.length && !adm('adminDocDel', { id: '' }).ok, '문서 지우기는 회원 관리 비밀번호가 있어야 함'); adm('adminDocDel', { id: x }); ok(adm('adminDocs').docs.every(d => d.id !== x) && adm('adminDocs').docs.length === n.length - 1 && !adm('adminDocDel', { id: x }).ok, '고른 문서 하나만 지워짐'); }
of(T.shin, 'outadd', { day: '2027-01-05', name: '신청인', place: '가상 노동청', time: '14:00~16:00' }); const oid = of(T.il, 'outs', { ym: '2027-01' }).items[0];
ok(oid && !oid.mine && !of(T.il, 'outdel', { id: oid.id }).ok && !of(T.il, 'outs', { ym: '2027-02' }).items.length, '외근은 회원 모두가 달별로 보고, 지우기는 등록한 사람만');
ok(of(T.shin, 'outedit', { id: oid.id, day: '2027-01-06', name: '신청인', place: '가상 노동청', time: '14:00~17:00', mates: '일차장, 이차장,일차장 , 신청인' }).ok && !of(T.il, 'outedit', { id: oid.id, day: '2027-01-06', name: 'x', place: 'x', time: 'x' }).ok && !of(T.shin, 'outedit', { id: oid.id, day: '2027-01-06', name: '', place: 'x', time: 'x' }).ok, '외근 고치기는 등록한 사람만');
{ const e = of(T.il, 'outs', { ym: '2027-01' }).items; ok(e.length === 1 && e[0].id === oid.id && e[0].day === '2027-01-06' && e[0].time === '14:00~17:00' && e[0].mates === '일차장, 이차장' && books['외근 등록'][0][8] === '동행자', '고친 내용과 동행자 저장, 겹친 이름은 하나로'); }
{ const O = (k, time, o = {}) => of(T[k], 'outadd', { day: '2027-03-02', name: k, place: '가상', time, ...o }), RM = { room: '2층 회의실', place: '' };
  ok(['2시간', '', '14:00', '16:00~14:00', '14:00~14:00', '25:00~26:00'].every(t => !O('shin', t).ok) && O('shin', '22:30~24:00').ok, '시각은 고른 것만 받음, 거꾸로 된 시각은 거절');
  ok(O('shin', '14:00~16:00', RM).ok && of(T.il, 'outs', { ym: '2027-03' }).items.some(x => x.room === '2층 회의실' && x.place === '2층 회의실') && !O('il', '10:00~11:00', { room: '3층 회의실' }).ok, '회의실 예약, 없는 회의실은 거절');
  const b = ['13:00~14:30', '15:00~17:00', '14:30~15:00', '13:00~17:00', '14:00~16:00'].map(t => O('il', t, RM)); ok(b.every(x => !x.ok && x.code === 'busy' && /14:00~16:00에 이미 예약/.test(x.error)), '조금이라도 겹치면 거절하고 예약된 시간을 알림');
  ok(O('il', '16:00~17:00', RM).ok && O('il', '13:00~14:00', RM).ok && O('il', '14:00~16:00', { room: '4층 회의실' }).ok && O('il', '14:00~16:00', { ...RM, day: '2027-03-03' }).ok && O('il', '14:00~16:00').ok, '맞닿은 시간, 다른 회의실, 다른 날, 외근은 됨');
  const L = of(T.shin, 'outs', { ym: '2027-03' }).items, me = L.find(x => x.mine && x.room), E = t => of(T.shin, 'outedit', { id: me.id, day: '2027-03-02', name: 'shin', room: '2층 회의실', time: t }).ok; ok(E('14:30~15:30') && !E('14:30~16:30'), '고칠 때 자기 예약과는 겹쳐도 되고 남의 예약과는 안 됨');
  const q = of(T.i, 'rooms', { day: '2027-03-02' }).items; ok(q.length === 4 && q.every(x => x.room) && !JSON.stringify(q).includes(no.il), '그날 회의실 예약 목록'); }
ok(!JSON.stringify([of(T.shin, 'docs'), of(T.shin, 'teams'), of(T.il, 'outs', { ym: '2027-01' })]).includes(no.il), '회원번호는 회원에게 내보내지 않음');
Object.keys(books).forEach(k => { if (k !== '회원') delete books[k]; });

/* 화면 */
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), key = crypto.pbkdf2Sync(APP, Buffer.from(html.match(/EMBED_SALT="([^"]+)"/)[1], 'base64'), 250000, 32, 'sha256'), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([iv, ci.update(zlib.gzipSync(JSON.stringify({ fetchedAt: '2099-01-01', yoji: [], main: [], overrides: {}, cfg: {} }))), ci.final(), ci.getAuthTag()]).toString('base64');
const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' }; let old = false;
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]), body = f => { let b = ''; q.on('data', d => b += d).on('end', () => s.end(f(b))); };
  if (u === '/api') return body(b => old && /"t":"office"/.test(b) ? '{"ok":false,"error":"알 수 없는 요청입니다."}' : g.doPost({ postData: { contents: b } }));
  if (u === '/vault') return body(b => JSON.stringify(JSON.parse(b).pw === VPW ? { ok: true } : { ok: false, auth: true, error: '비밀번호가 맞지 않습니다.' }));
  if (u === '/s/data.txt') return s.end(data);
  const f = path.join(docs, u.replace(/^\/s\//, '') || 'index.html'); if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream');
  if (/\/(member|vault)\.js$/.test(u)) return s.end(fs.readFileSync(f, 'utf8').replace(/var API = '[^']*'/, `var API = '${u.includes('vault') ? '/vault' : '/api'}'`));
  fs.createReadStream(f).pipe(s);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/s/`, br = await chromium.launch(), errs = [];
const open = async (user, name, o) => {
  const c = await br.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, ...o }); c.setDefaultTimeout(8000); await c.addInitScript(() => localStorage.setItem('nlrc-updates-hide-until', '9999999999999')); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base);
  if (name) { await p.click('[data-mb=join]'); await p.fill('#mbApp', APP); await p.fill('#mbName', name); await p.fill('#mbMail', user + '@example.com'); await p.fill('#mbTeam', '자문 1팀'); await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.fill('#mbPw2', 'p'); await p.check('#mbT'); await p.check('#mbP'); await p.click('#mbForm [type=submit]'); await p.waitForSelector('[data-mb=login][aria-selected=true]'); }
  await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForFunction(() => document.getElementById('lock').style.display === 'none', null, { timeout: 20000 }); return p;
};
const go = async (p, m) => { await p.click(`#sideNav [data-mode=${m}]`); await p.mouse.move(700, 5); if (await p.locator('#officeWrap .sh-login input').count() && !await p.locator('#ofAdm').count()) { await p.fill('#officeWrap .sh-login input', VPW); await p.click('#officeWrap .sh-login button'); } };
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, n + '.png') }); } }, text = (p, t) => p.locator('#officeWrap', { hasText: t }).waitFor().then(() => true, () => false);
try {
  const a = await open('u1', '김신청'), b = await open('u2', '박일차'), c = await open('u3', '최이차');
  ok(await a.evaluate(() => [...document.querySelectorAll('#sideNav>*')].map(e => e.textContent.trim()).join('|')).then(t => (/^내부관리\|휴가 등 신청 \(준비중\)\|업무 일정 \(준비중\)\|업무 현황 \(준비중\)\|결재\/승인 \(준비중\)\|메신저\|업무관리\|(New)?행정해석/.test(t))), '왼쪽 메뉴가 내부관리와 업무관리로 나뉨');
  ok(await a.evaluate(() => [...document.querySelectorAll('#sideNav>*')].map(e => e.dataset.mode || e.textContent).join()) === '내부관리,leave,outing,work,approve,chat,업무관리,interp,case,guide,law,share,forms,opinion,qna,편의기능,rules,issue' && await a.evaluate(() => ['interp', 'guide'].map(m => document.querySelector('#sideNav [data-mode=' + m + ']').title).join()) === '행정해석,지침/매뉴얼', '편의기능 묶음과 바뀐 이름');
  await a.hover('#sideNav'); await shot(a, '1_왼쪽_메뉴');
  await a.click('#sideNav [data-mode=leave]'); await a.fill('#officeWrap .sh-login input', 'no'); await a.click('#officeWrap .sh-login button'); ok(await text(a, '맞지 않습니다') && !await a.locator('#ofLeave').count(), '관리자 비밀번호가 틀리면 안 열림');
  await go(a, 'leave'); ok(await text(a, '아직 등록된 팀이 없습니다'), '팀이 없으면 안내');
  // 관리자 팝업의 결재라인
  await a.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="tst" class="st-box wide" style="position:fixed;inset:30px;z-index:999;max-height:none"></div>'); NLRC_MEMBER.mount(document.getElementById('tst')); });
  await a.fill('#tst input', ADM); await a.click('#tst [type=submit]'); await a.waitForSelector('.of-lines tbody tr');
  const nr = a.locator('.of-lines tbody tr').last(); await nr.locator('.st-nm').fill('자문1팀'); await nr.locator('select').nth(0).selectOption({ label: '박일차 (u2)' }); await nr.locator('select').nth(1).selectOption({ label: '최이차 (u3)' }); await nr.locator('[data-l=save]').click();
  await a.waitForFunction(() => document.querySelectorAll('.of-lines tbody tr').length === 2); ok(true, '시스템 관리 창에서 결재라인 등록'); await shot(a, '2_결재라인_관리'); await a.evaluate(() => document.getElementById('tst').remove());
  await go(a, 'work'); ok(await text(a, '업무 진척도'), '업무현황이 열림(자세한 점검은 work-test.mjs)'); await go(a, 'leave'); await a.waitForSelector('#ofLeave'); ok(await a.locator('[name=team]').inputValue() === '자문1팀', '회원 정보의 소속팀을 미리 골라 둠'); ok(await text(a, '1차 박일차 → 2차 최이차'), '팀을 고르면 결재라인 표시');
  await a.selectOption('[name=kind]', '연차휴가'); await a.fill('[name=from]', '2027-01-11'); await a.fill('[name=to]', '2027-01-12'); await a.fill('[name=memo]', '가족 행사 참석'); await shot(a, '3_휴가_신청'); await a.click('#ofLeave [type=submit]'); ok(await text(a, '신청했습니다. 1차 결재권자 박일차'), '상신');
  ok((await a.locator('[name=kind] option').allTextContents()).join() === '선택,연차휴가,반차(오전),반차(오후),출산전후휴가,배우자출산휴가,경조휴가,여름휴가' && await a.locator('[name=memo]').getAttribute('placeholder') === '필요시 기재', '휴가 종류 일곱 가지'); { const B = await a.locator('#ofLeave [type=submit]').boundingBox(), F = await a.locator('#ofLeave').boundingBox(); ok(await a.locator('#ofLeave [type=submit]').textContent() === '신청하기' && F.x + F.width - B.x - B.width < 40, '신청하기 단추는 오른쪽 아래'); } await a.selectOption('[name=kind]', '여름휴가'); await a.fill('[name=from]', '2027-01-20'); await a.click('#ofLeave [type=submit]'); ok(await text(a, '신청했습니다'), '여름휴가 신청');
  await go(c, 'approve'); await c.click('[data-box=wait]'); ok(await text(c, '결재할 문서가 없습니다'), '2차 화면에는 아직 없음');
  await go(b, 'approve'); await b.click('[data-box=wait]'); ok(await text(b, '가족 행사 참석'), '결재권자에게 기타(사유 등)가 보임'); await shot(b, '4_결재_대기'); const r1 = b.locator('.of-t tr', { hasText: '연차휴가' }); await r1.locator('[data-of=yes]').click(); await r1.locator('textarea').fill('인수인계 후 사용하세요.'); await r1.locator('[data-of=accept]').click(); ok(await text(b, '최이차 님에게 올라갔습니다'), '1차 승인');
  const r2 = b.locator('.of-t tr', { hasText: '여름휴가' }); await r2.locator('[data-of=no]').click(); await r2.locator('[data-of=reject]').click(); ok(await text(b, '반려 사유를 적어 주세요'), '화면에서도 사유 없이는 반려 안 됨'); await shot(b, '4b_반려'); await r2.locator('textarea').fill('일정 조정'); await r2.locator('[data-of=reject]').click(); ok(await text(b, '반려했습니다'), '반려'); await b.click('[data-box=done]'); ok(await b.locator('.of-t tbody tr').count() === 2, '결재한 문서 현황');
  await go(c, 'work'); await go(c, 'approve'); await c.locator('.of-t tbody tr', { hasText: '연차휴가' }).waitFor(); ok(true, '1차 승인 뒤 2차 화면에 나옴');
  await go(a, 'approve'); await a.click('[data-box=mine]'); ok(await text(a, '반려 사유: 일정 조정') && await text(a, '의견: 인수인계 후'), '신청인이 결과와 사유를 봄'); await shot(a, '5_내가_올린_문서');
  await c.click('[data-box=all]'); await c.fill('#ofAdm input', ADM); await c.click('#ofAdm button'); await c.locator('.of-t tbody tr').nth(1).waitFor(); ok(true, '관리자 전체 문서'); await shot(c, '5b_전체_문서');
  const dr = c.locator('.of-t tbody tr', { hasText: '여름휴가' }); await dr.locator('.of-del').click(); await dr.locator('.of-del').click(); await dr.waitFor({ state: 'detached' }); ok(await c.locator('.of-t tbody tr').count() === 1 && books['휴가 등 신청'].length === 2, '관리자가 문서를 지움'); await c.click('[data-box=mine]');
  await go(a, 'outing'); await a.waitForSelector('.of-pw'); ok(await a.locator('.of-v button').allTextContents().then(x => x.join()) === '내 일정,전체 일정' && await a.locator('.of-pm').count() === 1 && (await a.locator('.of-pw').boundingBox()).y < (await a.locator('.of-pm').boundingBox()).y, '내 일정이 먼저 열리고 위는 주간, 아래는 월간');
  { await a.selectOption('[name=cat]', 'room'); const h = await a.locator('#ofOut .of-row').locator('input:visible,select:visible').evaluateAll(e => e.map(x => x.offsetHeight + getComputedStyle(x).appearance)); ok(h.length === 7 && h.every(x => /^42/.test(x)) && h.filter(x => /none/.test(x)).length >= 5, '입력 칸 높이가 모두 같음'); await a.selectOption('[name=cat]', ''); }
  await a.click('[data-v=all]'); await a.fill('[name=day]', '2027-01-05'); await a.fill('[name=place]', '가상 노동청'); const tm = async (p, t) => { const [x, y] = t.split('~'); await p.selectOption('[name=ts]', x); await p.selectOption('[name=te]', y); }; await a.selectOption('[name=ts]', '14:00'); ok(await a.locator('[name=te]').inputValue() === '15:00' && !await a.locator('[name=time]').count(), '시각은 목록에서 고르고, 종료는 1시간 뒤로 맞춰 둠'); await tm(a, '14:00~16:00'); await a.click('#ofOut [type=submit]'); await a.waitForSelector('.of-ev'); ok(await text(a, '2027년 1월'), '외근을 등록하면 그 달 달력에 나옴');
  for (const [d, n, pl, t] of [['2027-01-05', '박일차', '가상전자 본사', '09:30~12:30'], ['2027-01-14', '최이차', '가상지방노동위원회', '13:00~17:00'], ['2027-01-21', '김신청', '가상물류 공장', '08:30~10:30']]) { await a.fill('[name=day]', d); await a.fill('[name=name]', n); await a.fill('[name=place]', pl); await tm(a, t); await a.click('#ofOut [type=submit]'); await a.locator('.of-ev', { hasText: pl }).waitFor(); }
  ok(await a.locator('[name=mates]').isDisabled(), '동행자 칸은 체크하기 전에는 못 씀'); await a.locator('.of-ev', { hasText: '가상지방노동위원회' }).click(); ok(await a.locator('#ofOutH').textContent() === '일정 수정' && await a.locator('[name=place]').inputValue() === '가상지방노동위원회' && await a.locator('[name=day]').inputValue() === '2027-01-14', '달력에서 누르면 내용을 불러옴');
  await a.check('[name=withck]'); await a.click('#ofOut [type=submit]'); ok(await text(a, '동행자 이름을 적어 주세요'), '체크하고 이름이 없으면 안내'); await a.fill('[name=mates]', '박일차, 김신청'); await tm(a, '13:00~18:00'); await shot(a, '6b_외근_수정'); await a.click('#ofOut [type=submit]'); const ed = a.locator('.of-ev', { hasText: '가상지방노동위원회' }); await ed.filter({ hasText: '13:00~18:00' }).waitFor();
  ok(await ed.count() === 1 && await ed.locator('b').textContent() === '최이차, 박일차, 김신청' && await a.locator('#ofOutH').textContent() === '일정 등록' && !await a.locator('[name=withck]').isChecked(), '고친 내용과 동행자가 달력에 나오고 등록 화면으로 돌아옴');
  await shot(a, '6_외근_달력'); const ev = a.locator('.of-ev', { hasText: '가상물류' }); await ev.locator('button').click(); await ev.locator('button').click(); await ev.waitFor({ state: 'detached' }); await a.click('[data-of=next]'); ok(await text(a, '2027년 2월') && await text(a, '등록된 일정이 없습니다'), '지우기와 다음 달');
  // 회의실 예약
  const rv = async (p, d, room, t, memo) => { await p.selectOption('[name=cat]', 'room'); await p.fill('[name=day]', d); await p.selectOption('[name=room]', room); await tm(p, t); if (memo) await p.fill('[name=memo]', memo); await p.locator('.of-book').waitFor(); };
  await go(b, 'outing'); await b.waitForSelector('.of-pw'); await rv(b, '2027-01-05', '2층 회의실', '10:00~11:30', '가상 회의'); ok(!await b.locator('[name=place]').isVisible() && await b.locator('.of-room.clash').count() === 0, '회의실을 고르면 외근지 칸이 회의실 칸으로 바뀜'); await b.click('#ofOut [type=submit]'); ok(await text(b, '2층 회의실 예약을 등록했습니다'), '회의실 예약');
  await rv(a, '2027-01-05', '2층 회의실', '11:00~12:00'); await a.waitForSelector('.of-room.clash'); ok(await text(a, '2층 회의실은 10:00~11:30에 이미 예약되어 있습니다(박일차)') && await text(a, '비어 있는 시간: 09:00~10:00, 11:30~18:00') && await text(a, '4층 회의실은 비어 있습니다') && await a.locator('.of-room.clash b').first().evaluate(e => getComputedStyle(e).color) === 'rgb(198, 40, 40)', '겹치면 빨간 글자로 안내'); await a.evaluate(() => scrollTo(0, 0)); await shot(a, '6c_회의실_겹침');
  const nn = books['외근 등록'].length; await a.click('#ofOut [type=submit]'); ok(await text(a, '이미 예약된 시간입니다') && books['외근 등록'].length === nn, '겹치면 저장되지 않음'); await tm(a, '11:30~12:30'); ok(!await a.locator('.of-room.clash').count(), '시간을 바꾸면 안내가 사라짐');
  books['외근 등록'].push(['r9', new Date(), 'x', '2027-01-05', '다른사람', '2층 회의실', '12:00~13:00', '', '', '2층 회의실']); await a.click('#ofOut [type=submit]'); ok(await text(a, '12:00~13:00에 이미 예약되어 있습니다(다른사람)') && books['외근 등록'].length === nn + 1, '그사이 다른 사람이 먼저 예약해도 겹치지 않음'); await tm(a, '16:00~17:00'); await a.click('#ofOut [type=submit]'); ok(await text(a, '예약을 등록했습니다'), '다른 시간대로 예약');
  // 내 달력
  books['외근 등록'].push(['r8', new Date(), 'x', '2027-01-07', '김신청', '가상 옛 외근', '2시간', '', '', '']);
  books['외근 등록'].push(['r7', new Date(), 'x', '2027-01-20', '김신청', '가상 오전 외근', '09:00~11:00', '', '', ''], ['r6', new Date(), 'x', '2027-01-20', '김신청', '가상 점심 회의', '13:00~14:00', '', '', '2층 회의실'], ['r5', new Date(), 'x', '2027-01-20', '김신청', '가상 오후 외근', '14:00~18:00', '', '', '']); await a.click('[data-v=mine]'); await a.waitForSelector('.of-pw'); const bk = a.locator('.of-pw .of-bk'), Y = async t => (await a.locator('.of-bk', { hasText: t }).first().boundingBox()); ok(await bk.count() === 3 && await text(a, '2027. 1. 3. ~ 1. 9.') && await a.locator('.of-pw .of-bk', { hasText: '시각 없음' }).count() === 1, '내 주간: 내 일정과 동행만, 시각 없이 적은 옛 일정은 맨 위에');
  { const pm = await Y('14:00~16:00'), rm = await Y('16:00~17:00'); ok(pm.y < rm.y && Math.abs(pm.x - rm.x) < 2 && pm.height > rm.height, '늦은 일정일수록 아래, 긴 일정일수록 길게'); ok((await a.locator('.of-pw').boundingBox()).height < 260 && Math.abs(rm.height - 18) < 1.5, '주간은 한 시간 19px'); } await a.locator('#ofCal').scrollIntoViewIfNeeded(); await shot(a, '6d_내_주간');
  const YM = t => a.locator('.of-pm .of-bk', { hasText: t }).first().boundingBox(); ok(await a.locator('.of-pm .of-bk', { hasText: '가상지방노동위원회' }).count() === 1 && await text(a, '2027년 1월'), '내 월간: 동행한 외근도 나옴'); { const k = await a.locator('.of-pm .of-d', { hasText: '가상 노동청' }).boundingBox(), y = await YM('가상 노동청'); ok(y.y - k.y > k.height * 0.45, '오후 외근은 칸의 아래쪽'); } await a.click('[data-u=week][data-of=next]'); ok(await text(a, '2027. 1. 10. ~ 1. 16.') && await text(a, '2027년 1월') && await a.locator('.of-pw .of-bk', { hasText: '가상지방노동위원회' }).count() === 1, '주간만 다음 주로 넘김'); await a.click('[data-u=week][data-of=prev]'); await text(a, '2027. 1. 3. ~ 1. 9.'); ok((await a.locator('.of-pm .of-d').evaluateAll(e => [...new Set(e.map(x => x.offsetHeight))])).every(h => h < 115) && await a.locator('.of-pm .of-tl').evaluateAll(e => e.every(t => { const b = [...t.children].map(x => [x.offsetTop, x.offsetTop + x.offsetHeight]).sort((x, y) => x[0] - y[0]); return b.every((x, i) => x[1] <= t.offsetHeight + 1 && (!i || x[0] >= b[i - 1][1] - 1)); })), '월간 칸은 낮고, 일정이 서로 겹치거나 칸을 넘지 않음'); if (shots) { await a.setViewportSize({ width: 1360, height: 2200 }); await shot(a, '6e_내_일정'); await a.setViewportSize({ width: 1360, height: 860 }); }
  await a.locator('.of-pm .of-bk', { hasText: '16:00' }).click(); ok(await a.locator('[name=cat]').inputValue() === 'room' && await a.locator('[name=ts]').inputValue() === '16:00', '내 달력에서 눌러 고치기'); await a.click('#ofDel'); await a.click('#ofDel'); ok(await text(a, '지웠습니다') && await a.locator('#ofDel').isHidden(), '고치는 칸에서 지우기'); await a.click('[data-of=calv][data-v=all]'); await a.waitForSelector('#ofCal>.of-g');
  await a.evaluate(() => NLRC_VAULT.lock()); ok(await a.locator('#officeWrap .sh-login').count() === 1 && !await a.locator('.of-ev').count(), '잠기면 내용이 지워짐');
  await a.click('#sideNav [data-mode=case]'); ok(!await a.locator('#officeWrap').isVisible() && !await a.evaluate(() => location.hash), '업무관리 탭으로 돌아감');
  await a.setViewportSize({ width: 1360, height: 560 }); await a.click('#sideNav [data-mode=forms]'); ok(true, '창이 낮아도 마지막 탭까지 누를 수 있음');
  old = true; await go(b, 'leave'); ok(await text(b, '내부관리 코드가 아직 없습니다'), '구글 코드를 넣기 전에는 안내'); old = false;
  const m = await open('u1', '', { viewport: { width: 390, height: 780 } }); await shot(m, '7_휴대폰_메뉴'); await go(m, 'outing'); await m.waitForSelector('.of-d.today'); await m.click('[data-v=all]'); await m.waitForSelector('.of-pw', { state: 'detached' }); ok(await m.evaluate(() => document.documentElement.scrollWidth <= 390), '휴대폰 폭에서 옆으로 넘치지 않음'); await shot(m, '8_휴대폰_외근'); await m.click('[data-v=mine]'); await m.waitForSelector('.of-pm'); ok(await m.evaluate(() => document.documentElement.scrollWidth <= 390), '휴대폰에서 내 월간'); await m.locator('#ofCal').scrollIntoViewIfNeeded(); await shot(m, '9_휴대폰_월간');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
} catch (e) { bad++; console.log('FAIL', e.message.split('\n').slice(0, 8).join('\n')); }
await br.close(); srv.close(); console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
