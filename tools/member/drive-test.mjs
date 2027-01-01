// 내부관리 기록 폴더 점검. 회원 시트에 쌓인 기록이 드라이브 폴더로 그대로 옮겨지는지, 실패해도 잃지 않는지 지어낸 자료로 확인합니다.
// 사용법: node tools/member/drive-test.mjs   (바깥으로는 아무것도 보내지 않습니다)
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), APP = 'app-test', ADM = 'adm-test';
const B = {}, D = {}, props = {}, cache = {}, bytes = b => [...b].map(x => x > 127 ? x - 256 : x), strip = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
let seq = 0, spoil = false, noDrive = true;
// 구글 시트처럼 ' 없이 쓴 날짜 글자는 날짜로 바뀌고, 새 시트는 26칸 1000줄이며, 그 밖은 오류입니다
const cell = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v) : strip(v);
const sheet = (bk, name, grid = [], C = 26, R = 1000) => { const s = { name, grid, getName: () => s.name, setName: n => { if (bk.sheets.some(x => x.name === n)) throw new Error('same name'); s.name = n; },
  getLastRow: () => grid.length, getMaxColumns: () => C, getMaxRows: () => R, insertColumnsAfter: (n, k) => { C += k; }, insertRowsAfter: (n, k) => { R += k; }, setFrozenRows() { }, deleteRow: n => { grid.splice(n - 1, 1); },
  appendRow: v => { if (v.length > C) throw new Error('bounds'); grid.push([...v].map(cell)); }, getDataRange: () => s.getRange(1, 1, Math.max(grid.length, 1), Math.max(1, ...grid.map(x => x.length))),
  copyTo: to => { const c = sheet(to, name + '의 사본', grid.map(x => [...x]), C, R); if (spoil) c.grid.pop(); to.sheets.push(c); return c; },
  getRange: (r, c, nr = 1, nc = 1) => { if (c + nc - 1 > C || r + nr - 1 > R) throw new Error('bounds'); const o = { getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => grid[r - 1 + i]?.[c - 1 + j] ?? '')), setValue: v => { grid[r - 1][c - 1] = cell(v); return o; }, setValues: v => { v.forEach((x, i) => { grid[r - 1 + i] ||= []; x.forEach((y, j) => { grid[r - 1 + i][c - 1 + j] = cell(y); }); }); return o; }, setFontWeight: () => o }; return o; } }; return s; };
const book = n => { const b = { id: 'B' + ++seq, title: n, tz: 'America/New_York', sheets: [], getId: () => b.id, getUrl: () => b.id, getSheets: () => b.sheets, getSheetByName: x => b.sheets.find(s => s.name === x) || null, insertSheet: x => { const s = sheet(b, x); b.sheets.push(s); return s; }, deleteSheet: s => { b.sheets.splice(b.sheets.indexOf(s), 1); }, getSpreadsheetTimeZone: () => b.tz, setSpreadsheetTimeZone: z => { b.tz = z; } }; b.sheets.push(sheet(b, '시트1')); B[b.id] = b; return b; };
const folder = (name, up) => { const f = { id: 'D' + ++seq, name, up, trash: false, getId: () => f.id, getUrl: () => f.id, isTrashed: () => f.trash, createFolder: n => folder(n, f.id), getFoldersByName: n => { const a = Object.values(D).filter(x => x.up === f.id && x.name === n); return { hasNext: () => a.length > 0, next: () => a.shift() }; } }; D[f.id] = f; return f; };
const need = () => { if (noDrive) throw new Error('permission'); };
const g = { console: { ...console, error() { } }, MailApp: { getRemainingDailyQuota: () => 100, sendEmail() { } }, Date, Logger: { log() { } }, SpreadsheetApp: { create: book, openById: id => { if (!B[id]) throw new Error('not found'); return B[id]; }, flush() { } },
  DriveApp: { createFolder: n => { need(); return folder(n, ''); }, getFolderById: id => { need(); if (!D[id]) throw new Error('none'); return D[id]; }, getFileById: id => { need(); return { moveTo: d => { B[id].dir = d.id; }, setTrashed: v => { B[id].trash = v; } }; } },
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }), getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  // 이미 잠근 채 다시 잠그면 안쪽이 먼저 풀어 버리므로 오류로 봅니다
  LockService: { getScriptLock: () => ({ waitLock() { if (lock) throw new Error('nested lock'); lock = true; }, releaseLock() { lock = false; } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, formatDate: d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 19),
    computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', k).update(v).digest()), computeDigest: (a, v) => bytes(crypto.createHash('sha256').update(v).digest()) } };
let lock = false, bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
vm.createContext(g); const src = f => fs.readFileSync(path.join(here, f), 'utf8');
vm.runInContext(src('Code.gs').replace('여기에_첫_화면_비밀번호', APP).replace('여기에_회원_관리_비밀번호', ADM) + src('Office.gs') + src('Work.gs') + src('Perm.gs'), g); g.setup(); g.APPROVE = false;
const post = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(o) } })), of = (k, act, o = {}) => post({ t: 'office', token: T[k], act, ...o }), adm = (act, o = {}) => post({ t: 'office', pw: ADM, act, ...o }), T = {};
const derive = id => crypto.pbkdf2Sync('p', 'x' + id, 1, 32, 'sha256').toString('hex'), main = () => B[props.SHEET_ID]; main().tz = 'Asia/Seoul';
for (const [id, name] of [['shin', '신청인'], ['il', '일차장']]) { post({ t: 'join', id, name, p: derive(id), app: APP, agree: true, mail: id + '@example.com', role: '노무사', team: '자문 1팀' }); T[id] = post({ t: 'login', id, p: derive(id) }).token; }
const no = Object.fromEntries(adm('adminLines').members.map(m => [m.id, m.no]));
const W = t => ({ st: '진행중', from: '2026-03-02', to: '', c1: '사건', c2: '', title: t, co: '가상전자', org: '', fee1: '1000000', fee2: '0.1', con: [], per: ['신청인'], memo: '', type: '강의' });
const fill = n => { const r = [of('shin', 'submit', { team: '자문1팀', kind: n ? '여름휴가' : '병가', from: '2027-01-04', to: '2027-01-05', memo: '가상 사유' }), of('shin', 'outadd', { day: '2027-01-1' + n, name: '신청인', room: '2층 회의실', time: '10:00~11:00' }), of('shin', 'workadd', { items: [W('업무' + n)] })]; return r.every(x => x.ok); };
const all = () => JSON.stringify([adm('adminLines'), adm('adminDocs'), of('shin', 'docs'), of('il', 'docs'), of('shin', 'outs', { ym: '2027-01' }), of('shin', 'worklist'), adm('adminWork')]);

adm('adminSave', { team: '자문1팀', nos: [no.il] }); adm('adminWorkSave', { items: [{ no: no.shin, grade: '팀장', team: '자문 1팀' }] });
ok(fill(0) && main().getSheetByName('휴가 등 신청') && !props.OF_BOOK_leave && cache.OF_WAIT, '드라이브를 쓸 수 없으면 지금까지처럼 회원 시트에 저장');
const before = all();
noDrive = false; spoil = true; delete cache.OF_WAIT; of('shin', 'docs');
ok(!props.OF_BOOK_leave && Object.values(B).filter(b => b.dir).every(b => b.trash) && all() === before, '옮긴 내용이 다르면 새 파일을 버리고 원래 시트를 그대로 씀');
spoil = false; delete cache.OF_WAIT; post({ t: 'office', act: 'docs' }); ok(!props.OF_BOOK_leave, '로그인하지 않은 요청으로는 옮기지 않음');
ok(all() === before, '옮긴 뒤에도 결재라인, 휴가 문서, 일정, 업무, 권한이 모두 같음');
const live = Object.values(B).filter(b => b.dir && !b.trash), tree = live.map(b => [D[D[b.dir].up].name, D[b.dir].name, b.title, b.sheets.map(s => s.name).join('+'), b.tz].join('/')).join('\n');
console.log(tree); ok(live.length === 3 && Object.values(D).length === 4 && live.every(b => b.tz === 'Asia/Seoul') && !/시트1|사본/.test(tree), '폴더 하나에 세분류 셋, 시트 파일 셋');
const kept = JSON.stringify(main().sheets.map(s => [s.name, s.grid])); ok(['결재라인', '휴가 등 신청', '외근 등록', '업무현황', '업무현황 권한'].every(n => main().getSheetByName('(옮김) ' + n) && !main().getSheetByName(n)), '원래 시트는 지우지 않고 이름만 바꿈');
ok(fill(1) && of('shin', 'docs').mine.length === 2 && of('shin', 'outs', { ym: '2027-01' }).items.length === 2 && of('shin', 'worklist').items.length === 2 && of('shin', 'outadd', { day: '2027-01-11', name: '신청인', room: '2층 회의실', time: '10:30~12:00' }).code === 'busy', '옮긴 뒤 새로 등록한 것도 함께 쌓이고 회의실 중복도 막음');
const w = of('il', 'docs').wait; ok(w.length === 2 && of('il', 'decide', { id: w[0].id, ok: true }).ok && of('il', 'docs').done[0].st === '승인', '옮긴 문서도 결재됨');
const o = of('shin', 'outs', { ym: '2027-01' }).items[0], x = of('shin', 'worklist').items[0]; ok(of('shin', 'outdel', { id: o.id }).ok && of('shin', 'workedit', { id: x.id, v: W('고친 업무') }).ok && of('shin', 'workdel', { id: x.id }).ok && of('shin', 'worklist').items.length === 1, '수정과 지우기도 새 파일에서 됨');
ok(JSON.stringify(main().sheets.map(s => [s.name, s.grid])) === kept, '옮긴 뒤에는 회원 시트에 내부관리 기록을 더 쓰지 않음');
const count = Object.keys(B).length; g.setupOffice(); g.setupOffice(); ok(Object.keys(B).length === count && Object.keys(D).length === 4, 'setupOffice 를 여러 번 눌러도 폴더와 파일이 늘지 않음');
const id = props.OF_BOOK_plan, hold = B[id]; delete B[id]; const e = of('shin', 'outs', { ym: '2027-01' }); ok(!e.ok && /열 수 없습니다/.test(JSON.stringify(e)) && of('shin', 'docs').ok, '파일이 없어지면 빈 표를 새로 만들지 않고 알림'); B[id] = hold;
console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
