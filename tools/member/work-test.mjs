// 업무현황 점검. Code.gs, Office.gs, Work.gs 를 구글 기능을 흉내 낸 환경에서 돌리고, 지어낸 회원·회사·업무로 권한과 화면을 확인합니다.
// 사용법: node tools/member/work-test.mjs [화면을 저장할 폴더]   (playwright 필요. 바깥으로는 아무것도 보내지 않습니다)
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto'; import zlib from 'node:zlib';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(here, '../../docs'), shots = process.argv[2], APP = 'app-test', ADM = 'adm-test', VPW = 'vault-test';

/* 구글 Apps Script 흉내(시트 여러 개) */
const books = {}, props = {}, cache = {}, bytes = b => [...b].map(x => x > 127 ? x - 256 : x), strip = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
const mk = grid => ({ getLastRow: () => grid.length, appendRow: v => { grid.push([...v].map(strip)); }, deleteRow: n => { grid.splice(n - 1, 1); }, setFrozenRows() { },
  // 구글 새 시트는 26칸, 1000줄이고 그 밖을 읽거나 쓰면 오류가 납니다
  getMaxColumns: () => grid.C || 26, getMaxRows: () => grid.R || 1000, insertColumnsAfter: (n, k) => { grid.C = (grid.C || 26) + k; }, insertRowsAfter: (n, k) => { grid.R = (grid.R || 1000) + k; },
  getRange: (r, c, nr = 1, nc = 1) => { if (c + nc - 1 > (grid.C || 26) || r + nr - 1 > (grid.R || 1000)) throw new Error('out of bounds'); const o = { getValues: () => grid.slice(r - 1, r - 1 + nr).map(x => Array.from({ length: nc }, (_, i) => x[c - 1 + i] ?? '')), setValue: v => { grid[r - 1][c - 1] = strip(v); return o; }, setValues: v => { v.forEach((x, i) => { grid[r - 1 + i] ||= []; x.forEach((y, j) => { grid[r - 1 + i][c - 1 + j] = strip(y); }); }); return o; }, setFontWeight: () => o }; return o; } });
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

const mails = []; let mailDown = false;
const derive = (id, pw) => crypto.pbkdf2Sync(pw, 'x' + id, 1, 32, 'sha256').toString('hex'), T = {};
for (const [id, name, role, team] of [['kim', '김일반', '팀장', '자문 1팀'], ['lee', '이일반', '노무사', '자문 1팀'], ['choi', '최팀장', '팀장', '자문 1팀'], ['jo', '조팀장', '팀장', '자문 1팀'], ['han', '한일반', '노무사', '자문 2팀'], ['jung', '정파트', '파트너보', '자문 2팀']]) {
  post({ t: 'join', id, name, p: derive(id, 'p'), app: APP, agree: true, mail: id + '@example.com', role, team }); T[id] = post({ t: 'login', id, p: derive(id, 'p') }).token; }
const W = (title, o = {}) => ({ st: '진행중', from: '2026-03-02', to: '', c1: '사건', c2: '노동위', title, co: '가상전자', org: '', fee1: '1000000', fee2: '0.1', con: ['정파트'], per: ['김일반', '이일반'], memo: '', ...o });
const add = (k, ...v) => of(T[k], 'workadd', { items: v.map(x => typeof x === 'string' ? W(x) : x) }), see = k => of(T[k], 'worklist').items.map(x => x.v.title).sort().join(), item = (k, t) => of(T[k], 'worklist').items.find(x => x.v.title === t), edit = (k, t) => { const id = item('jung', t).id; return of(T[k], 'workedit', { id, v: W(t, { memo: k }) }).ok; };

/* 저장소: 권한 */
ok(['worklist', 'workadd', 'workedit', 'workdel'].every(a => post({ t: 'office', act: a }).code === 'login') && !post({ t: 'office', pw: 'x', act: 'adminWork' }).ok && !of(T.jung, 'adminWorkSave', { items: [] }).ok, '로그인과 회원 관리 비밀번호가 없으면 안 됨');
for (const k of Object.keys(T)) add(k, k);
ok(Object.keys(T).every(k => see(k) === k) && of(T.kim, 'worklist').grade === '일반' && of(T.jung, 'worklist').people.length === 1, '권한을 정하기 전에는 「내 정보」의 직책이 무엇이든 본인 업무만 보임');
const ad = adm('adminWork').members, num = Object.fromEntries(ad.map(m => [m.id, m.no])), P = (id, grade, team) => ({ no: num[id], grade, team });
ok(!adm('adminWorkSave', { items: [P('kim', '사장', '')] }).ok && adm('adminWorkSave', { items: [P('kim', '일반', '자문1팀'), P('lee', '일반', '자문 1팀'), P('choi', '팀장', '자문 1팀'), P('jo', '팀장', '자문 1팀'), P('han', '일반', '자문 2팀'), P('jung', '파트너보', '자문 2팀')] }).members.every(m => m.set), '관리자가 권한과 팀을 정함');
ok(see('kim') === 'kim' && see('han') === 'han' && of(T.kim, 'worklist').people.length === 1 && !JSON.stringify(of(T.kim, 'worklist')).includes('이일반","team'), '일반은 본인 업무만 보임');
ok(see('choi') === 'choi,kim,lee' && see('jo') === 'jo,kim,lee', '팀장은 본인과 같은 팀 일반 회원의 업무만 보임(띄어쓰기 차이는 무시)');
ok(['파트너보', '준파트너', '파트너'].every(gr => { adm('adminWorkSave', { items: [P('jung', gr, '')] }); return see('jung') === 'choi,han,jo,jung,kim,lee'; }), '파트너보, 준파트너, 파트너는 모두 보임');
ok(edit('choi', 'kim') && item('jung', 'kim').by === '최팀장' && item('kim', 'kim').v.memo === 'choi' && !edit('choi', 'jo') && !edit('choi', 'han'), '팀장은 팀원 업무를 고치고, 다른 팀장과 다른 팀은 못 고침');
ok(!edit('jung', 'kim') && edit('jung', 'jung') && !edit('kim', 'lee') && edit('kim', 'kim'), '파트너는 본인 업무만, 일반도 본인 업무만 고침');
ok(!of(T.choi, 'workdel', { id: item('jung', 'kim').id }).ok && !of(T.jung, 'workdel', { id: item('jung', 'kim').id }).ok && of(T.han, 'workdel', { id: item('jung', 'han').id }).ok && see('jung') === 'choi,jo,jung,kim,lee', '지우기는 올린 사람만');
post({ t: 'profile', token: T.kim, mail: 'kim@example.com', role: '파트너', team: '자문 2팀' }); ok(see('kim') === 'kim', '직책을 파트너로 바꿔 적어도 권한은 그대로');
g.RANK_TABLE = { '최팀장': { rank: '수석노무사', role: '가상직책', labels: { '팀장': '가상권한' } } }; vm.runInContext('TABLE_ = null', g); { const w = of(T.choi, 'worklist'), z = adm('adminWork').members.find(x => x.id === 'choi'); ok(w.grade === '가상권한' && see('choi').includes('kim') && z.grade === '팀장' && z.role === '수석노무사/가상직책' && of(T.jung, 'worklist').grade === '파트너', '권한 이름을 달리 적어도 권한은 그대로'); } g.RANK_TABLE = null; delete props.RANK_TABLE; vm.runInContext('TABLE_ = null', g);
/* 저장소: 이름이 바뀐 유형과 업무분류 */
{ const b = books['업무현황']; b.C = 28; b.forEach(x => { x.length = 28; }); const row = b.find(x => x[11] === 'kim'); row[27] = '컨설팅(인사제도)'; const i = item('kim', 'kim');
  ok(i.v.type === '컨설팅' && i.v.sub === '' && row[27] === '컨설팅(인사제도)', '세분류 칸이 없는 옛 시트와 옛 유형 이름도 읽음');
  const v = W('kim', { type: '괴롭힘/성희롱/징계조사', sub: '징계' }); delete v.c1; delete v.c2; of(T.kim, 'workedit', { id: i.id, v }); const n = b.find(x => x[11] === 'kim'); ok(b.C === 29 && b[0][28] === '세분류' && n[9] === '사건' && n[10] === '노동위' && n[27] === '조사' && n[28] === '징계', '고치면 세분류 칸을 늘려 저장하고, 전에 적은 업무분류1, 2는 그대로 둠'); }
/* 저장소: 세부과제 */
{ const tk = (k, o) => of(T[k], 'worktask', o), I = item('kim', 'kim').id, t = () => item('jung', 'kim').t;
  const A = tk('kim', { do: 'add', id: I, text: '=초안 쓰기', due: '2026-03-10' }).task, B = tk('choi', { do: 'add', id: I, text: '검토' }).task;
  ok(A.t === '=초안 쓰기' && A.d === '2026-03-10' && !A.done && t().length === 2 && t()[0].t === '=초안 쓰기' && t()[1].who === '최팀장' && item('kim', 'kim').todo && !item('jung', 'kim').todo, '본인과 팀장이 세부과제를 등록하고, 파트너는 보기만');
  ok(!tk('jung', { do: 'check', task: A.id, on: true }).ok && !tk('han', { do: 'add', id: I, text: '가' }).ok && !tk('han', { do: 'del', task: A.id }).ok && post({ t: 'office', act: 'worktask' }).code === 'login', '권한이 없으면 등록, 체크, 지우기 안 됨');
  const c = tk('kim', { do: 'check', task: A.id, on: true }).task, c2 = tk('choi', { do: 'check', task: A.id, on: true }).task; ok(c.done && c2.done === c.done && c2.by === '김일반' && t()[0].done, '체크를 두 번 보내도 뒤집히지 않고 처음 마친 사람이 남음');
  ok(!tk('kim', { do: 'check', task: A.id, on: false }).task.done && tk('kim', { do: 'edit', task: A.id, text: '초안 고치기', due: '' }).task.t === '초안 고치기' && t()[0].d === '' && !t()[0].done, '되돌리기와 고치기');
  ok(!tk('kim', { do: 'add', id: I, text: ' ' }).ok && !tk('kim', { do: 'add', id: I, text: '가', due: '2026-02-30' }).ok && !tk('kim', { do: 'check', task: '없음', on: true }).ok && !tk('kim', { do: '다른 일' }).ok, '빈 내용, 없는 날짜, 없는 과제는 거절');
  const J = item('jung', 'kim').id, v = W('kim', { per: ['김일반', '정 파트'] }); of(T.kim, 'workedit', { id: I, v }); ok(tk('jung', { do: 'check', task: B.id, on: true }).ok && J === I && item('jung', 'kim').todo, '볼 수 있는 업무의 수행자면 체크할 수 있음'); of(T.kim, 'workedit', { id: I, v: W('kim') });
  ok(tk('kim', { do: 'del', task: B.id }).ok && t().length === 1, '지우기');
  add('kim', '지울 업무'); const Z = item('kim', '지울 업무').id; tk('kim', { do: 'add', id: Z, text: '하나' }); tk('kim', { do: 'add', id: Z, text: '둘' }); of(T.kim, 'workdel', { id: Z }); ok(books['세부과제'].length === 2 && t().length === 1, '업무를 지우면 딸린 세부과제도 지워짐');
  for (let i = 0; i < 49; i++) tk('kim', { do: 'add', id: I, text: '과제' + i }); ok(t().length === 50 && !tk('kim', { do: 'add', id: I, text: '넘침' }).ok, '업무마다 50개까지'); books['세부과제'].splice(1); }
/* 저장소: 회원사 */
{ const co = k => of(T[k], 'workco'), set = (k, id, f, v) => of(T[k], 'workcoset', { id, f, v }), C0 = co('han');
  ok(['workco', 'workcoadd', 'workcoset', 'workcodel'].every(a => post({ t: 'office', act: a }).code === 'login') && C0.ok && !C0.items.length, '회원사도 로그인해야 보고, 명단을 넣기 전에는 비어 있음');
  vm.runInContext("WK_CO_SEED = '나가상|김일반,정파트|26.1.1 - 26.12.31|갱신 완료\\n가가상||2026-01-01|'", g); let L = co('han').items; ok(L.length === 2 && L[0].who.join() === '김일반,정파트,,,' && L[0].memo === '갱신 완료' && L[1].term === '2026-01-01' && co('kim').names.includes('한일반'), '처음 한 번 명단을 넣음');
  const A = L[0].id; ok(set('han', A, 'who1', '이일반').ok && set('kim', A, 'who1', '최팀장').ok && set('han', A, 'term', '=1+1').ok && set('han', A, 'who0', '').ok, '일반 회원도 고침'); L = co('jung').items; ok(L[0].who.join() === ',최팀장,,,' && L[0].term === '=1+1' && L[0].memo === '갱신 완료' && books['회원사 관리'][1][3] === '한일반', '같은 칸은 마지막 것이 남고 다른 칸은 그대로');
  ok(!set('han', A, 'x', '1').ok && !set('han', A, 'constructor', '1').ok && !set('han', A, 'co', '가 가상').ok && !set('han', A, 'co', '').ok && !set('han', '없음', 'memo', '1').ok && !of(T.han, 'workcoadd', { co: '나가상' }).ok, '없는 칸, 겹치는 이름, 빈 이름은 거절');
  ok(of(T.han, 'workcoadd', { co: '다가상' }).ok && of(T.kim, 'workcodel', { id: A }).ok && co('han').items.map(x => x.co).join() === '가가상,다가상' && books['회원사 관리'].length === 4, '추가와 지우기, 지운 줄은 시트에 남음');
  vm.runInContext("WK_WHO_SEED = '하담당,가담당'", g); ok(co('han').names.join() === '하담당,가담당', '담당자 명단이 있으면 그 사람만, 적힌 차례대로'); books['담당 노무사'].push(['나담당']); ok(co('han').names.join() === '하담당,가담당,나담당', '시트에서 이름을 더하면 바로 나옴'); vm.runInContext("WK_WHO_SEED = ''", g); delete props.WK_WHO_SEED;
  books['회원사 관리'].splice(1); ok(!co('han').items.length, '명단은 다시 넣지 않음'); delete props.WK_CO_SEED; }
/* 저장소: 값 */
ok(books['업무현황'].C === 29 && books['업무현황'][0][28] === '세분류' && !add('kim', W('가', { type: '없는 유형' })).ok, '26칸인 새 시트를 넓혀 쓰고, 없는 유형은 거절');
{ const h = Object.keys(books).length, b = books['업무현황']; books['업무현황'] = []; const big = Array.from({ length: 1000 }, (_, i) => W('줄' + i)); ok(add('han', ...big).added === 1000 && add('han', '넘침').added === 1 && books['업무현황'][0][0] === '등록번호' && of(T.han, 'worklist').items.length === 1001, '1000줄을 넘어도 저장되고, 머리글이 없던 빈 시트도 채워 씀'); books['업무현황'] = b; }
ok(item('kim', 'kim').v.sum === 1000000 && books['업무현황'][1][25] === 2 && item('kim', 'kim').v.fee2 === 0.1, '총금액과 수행인원 자동 계산, 비율은 더하지 않음');
ok(!add('kim', W('')).ok && !add('kim', W('가', { from: '2026-02-30' })).ok && !add('kim', W('가', { fee1: '많이' })).ok && !add('kim', W('가', { st: '보류' })).ok && /2번째/.test(add('kim', W('가'), W('')).error) && see('kim') === 'kim', '빈 내용, 없는 날짜, 글자 금액, 없는 진행상황은 거절하고 하나도 넣지 않음');
{ const r = of(T.kim, 'workadd', { items: [W('kim'), W('=새 업무')], skip: true }); ok(r.added === 1 && r.skipped === 1 && of(T.lee, 'workadd', { items: [W('kim')], skip: true }).added === 1 && item('kim', '=새 업무'), '이미 올린 줄은 건너뛰고, 다른 사람이 올린 같은 줄은 막지 않음'); }
ok(!Object.values(num).some(n => JSON.stringify(of(T.jung, 'worklist')).includes(n)), '회원번호는 회원에게 내보내지 않음');
post({ t: 'leave', token: T.lee, id: 'lee', p: derive('lee', 'p') }); ok(!books['업무현황 권한'].some(r => r[1] === 'lee') && see('jung').includes('lee') && of(T.jung, 'worklist').people.some(p => p.name === '이일반' && p.gone), '탈퇴하면 권한은 지워지고 업무는 파트너에게 남음');
Object.keys(books).forEach(k => { if (k !== '회원') delete books[k]; }); books['회원'].splice(1);

/* 엑셀 만들기(지어낸 내용) */
const zip = files => { let at = 0; const L = [], C = []; for (const [n, t] of Object.entries(files)) { const name = Buffer.from(n), d = zlib.deflateRawSync(Buffer.from(t)), h = Buffer.alloc(30), c = Buffer.alloc(46); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(d.length, 18); h.writeUInt16LE(name.length, 26); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42); L.push(h, name, d); C.push(c, name); at += 30 + name.length + d.length; }
  const cd = Buffer.concat(C), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...L, cd, e]); };
const col = i => String.fromCharCode(65 + i), sst = [], cell = (v, r, i) => v === '' ? '' : typeof v === 'number' ? `<c r="${col(i)}${r}"><v>${v}</v></c>` : v[0] === '=' ? `<c r="${col(i)}${r}"><f>J+K</f><v>${v.slice(1)}</v></c>` : `<c r="${col(i)}${r}" t="s"><v>${sst.push(v) - 1}</v></c>`;
const HD = ['2024', '진행상황', '착수일자', '완료일자', '업무분류1', '업무분류2', '세부 업무 내용', '회사명', '관련기관', '착수금', '완료금', '총금액', '계약자1', '계약자2', '계약자3', '계약자4', '수행자1', '수행자2', '수행자3', '수행자4', '수행인원', '비고'];
const RW = [[1, '완료', 46023, 46054, '사건', '노동위', '부당해고 구제신청', '가상전자 & 물류', '가상지노위', 2000000, 3000000, '=5000000', '정파트', '', '', '', '김일반', '', '', '', '=1', ''],
  [2, '진행중', 46100, '', '컨설팅', 'HR', '취업규칙 개정', '가상물산', '', 1500000, 0.1, '=1500000.1', '정파트', '', '', '', '이일반', '김일반', '', '', '=2', '분할 지급'],
  [3, '진행중', '2026.5.4', '', '강의', '성희롱 등', '예방교육', '가상병원', '', '회당 30', '', 900000, '최팀장', '', '', '', '이일반', '', '', '', '=1', ''], ['', '', '', '', '', '', '', '', '', '', '', '=0', '', '', '', '', '', '', '', '', '=0', '']];
const sheetXml = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${[HD, ...RW].map((r, i) => `<row r="${i + 1}">${r.map((v, j) => cell(v, i + 1, j)).join('')}</row>`).join('')}</sheetData></worksheet>`;
const xlsx = { name: '가상_업무내역.xlsx', mimeType: 'application/octet-stream', buffer: zip({ 'xl/workbook.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr/><sheets><sheet name="집계" sheetId="1" r:id="rId1"/><sheet name="업무내역" sheetId="2" r:id="rId2"/></sheets></workbook>', 'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml': '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>', 'xl/worksheets/sheet2.xml': sheetXml, 'xl/sharedStrings.xml': '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + sst.map(s => `<si><r><t>${s.slice(0, 1)}</t></r><r><t>${s.slice(1).replace(/&/g, '&amp;')}</t></r><rPh><t>윗주</t></rPh></si>`).join('') + '</sst>' }) };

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
  const c = await br.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, ...o }); c.setDefaultTimeout(8000); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base);
  if (name) { await p.click('[data-mb=join]'); await p.fill('#mbApp', APP); await p.fill('#mbName', name); await p.fill('#mbMail', user + '@example.com'); await p.fill('#mbTeam', '자문 1팀'); await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.fill('#mbPw2', 'p'); await p.check('#mbT'); await p.check('#mbP'); await p.click('#mbForm [type=submit]'); await p.waitForSelector('[data-mb=login][aria-selected=true]'); }
  await p.fill('#mbId', user); await p.fill('#mbPw', 'p'); await p.click('#mbForm [type=submit]'); await p.waitForFunction(() => document.getElementById('lock').style.display === 'none', null, { timeout: 20000 }); return p;
};
const go = async (p, m) => { await p.click(`#sideNav [data-mode=${m}]`); await p.mouse.move(700, 5); if (await p.locator('#officeWrap .sh-login input').count() && !await p.locator('#ofAdm').count()) { await p.fill('#officeWrap .sh-login input', VPW); await p.click('#officeWrap .sh-login button'); } };
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, n + '.png') }); } }, text = (p, t) => p.locator('#officeWrap', { hasText: t }).waitFor().then(() => true, () => false);
try {
  const a = await open('u1', '김일반'), c = await open('u2', '최팀장'), p = await open('u3', '정파트');
  g.RANK_TABLE = { '김일반': { role: '노무사' }, '최팀장': { role: '팀장' }, '정파트': { role: '파트너보' } }; vm.runInContext('TABLE_ = null', g);
  await go(a, 'work'); ok(await text(a, '아직 등록한 업무가 없습니다') && await a.locator('.wk-b').count() === 1, '처음 화면');
  // 시스템 관리 창
  const mount = async q => { await q.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="tst" class="st-box wide" style="position:fixed;inset:30px;z-index:999;max-height:none"></div>'); NLRC_MEMBER.mount(document.getElementById('tst')); }); await q.fill('#tst input', ADM); await q.click('#tst [type=submit]'); await q.waitForSelector('.pm-l button'); await q.click('[data-sub=m]'); };
  await mount(p); const grade = async (n, gr, team) => { await p.locator('.pm-l button', { hasText: n }).click(); const was = await p.inputValue('.pm [data-g]'); await p.selectOption('.pm [data-g]', gr); await p.fill('.pm [data-t]', team); await p.click('[data-p=save]'); await p.locator('.pm-e', { hasText: n + ' 님의 권한을 저장했습니다' }).waitFor(); return was; };
  ok([await grade('김일반', '일반', '자문1팀'), await grade('최팀장', '팀장', '자문 1팀'), await grade('정파트', '파트너보', '자문 1팀')].join() === ',,' && books['업무현황 권한'].length === 4 && await p.locator('.of-lines').count() === 1, '처음에는 정하지 않은 상태이고, 정하면 저장됨. 결재라인도 그대로'); await shot(p, '1_권한_관리'); await p.evaluate(() => document.getElementById('tst').remove());
  // 등록
  await a.click('[data-wk=new]'); const sub = async t => { await a.selectOption('[name=type]', t); return (await a.locator('[name=sub] option').allTextContents()).slice(1).join('|'); };
  ok(await sub('컨설팅') === '일터혁신|인사제도(임금,직급,승진)|도급진단|근로감독 대응|기타' && await sub('조사') === '성희롱|괴롭힘|징계' && await sub('노동위원회 사건') === '해고|징계|차별|부당노동행위|교섭창구단일화' && await sub('기타') === '' && await a.locator('[name=sub]').isDisabled() && await a.locator('[name=per]').first().inputValue() === '김일반' && !await a.locator('#wkForm', { hasText: '업무분류' }).count(), '세분류가 유형을 따라 바뀌고 수행자에 본인 이름'); await a.selectOption('[name=type]', ''); await a.fill('[name=title]', '인사노무 자문'); await a.click('#wkForm [type=submit]'); ok(await a.locator('[name=type]').evaluate(e => !e.validity.valid) && !books['업무현황'], '유형을 고르지 않으면 등록 안 됨'); await a.selectOption('[name=type]', '규정 검토'); await a.selectOption('[name=sub]', '제규정 검토');
  { const con = a.locator('#wkForm [name=con]'), per = a.locator('#wkForm [name=per]'), V = async () => (await per.evaluateAll(e => e.map(x => x.value))).join();
    await con.nth(0).fill('정파트'); await con.nth(1).fill('최팀장'); await a.check('#wkSame'); const A = await V(); await con.nth(2).fill('이일반'); const B = await V(); await per.nth(1).fill('김일반'); await con.nth(1).fill('조팀장'); await con.nth(0).fill('한일반'); const C = await V(); await shot(a, '2b_수행자_채우기'); await a.uncheck('#wkSame'); const E = await V();
    ok(A === '정파트,최팀장,,' && B === '정파트,최팀장,이일반,' && C === '한일반,김일반,이일반,' && E === '김일반,김일반,,', '수행자를 계약자와 같게 채우고, 직접 고친 칸은 그대로 ' + [A, B, C, E].join(' | ')); await per.nth(1).fill(''); for (const i of [0, 1, 2]) await con.nth(i).fill(''); }
  await a.fill('[name=co]', '가상건설'); await a.fill('[name=fee1]', '3000000'); await a.fill('[name=fee2]', '500000'); ok(await a.inputValue('#wkSum') === '3,500,000원', '총금액 자동 계산'); await shot(a, '2_업무_등록'); await a.click('#wkForm [type=submit]'); ok(await text(a, '등록했습니다') && await text(a, '3,500,000원'), '등록');
  // 엑셀
  await a.setInputFiles('#wkFile', xlsx); await a.waitForSelector('.wk-x'); const on = () => a.locator('[data-x]:checked').count();
  ok(await a.locator('[data-x]').count() === 3 && await on() === 2 && await text(a, '선택한 2건 올리기'), '엑셀에서 빈 줄은 빼고, 수행자에 본인이 있는 줄을 미리 고름');
  ok(await text(a, '착수금: 회당 30 / 엑셀의 총금액: 900,000') && await text(a, '가상전자 & 물류') && await text(a, '2026. 1. 1.') && await text(a, '2026. 5. 4.') && !await a.locator('.wk-x', { hasText: '윗주' }).count(), '날짜, 글자 금액, 합계 차이를 읽음'); ok((await a.locator('[data-xt]').evaluateAll(e => e.map(x => x.value))).join() === '노동위원회 사건,컨설팅,강의' && (await a.locator('[data-xs]').evaluateAll(e => e.map(x => x.value))).join() === ',,성희롱/괴롭힘', '업무분류로 유형과 세분류를 미리 고름'); await a.selectOption('[data-xt="1"]', '팀업무'); await a.selectOption('[data-xs="1"]', '개별분장'); await shot(a, '3_엑셀_고르기');
  await a.click('[data-wk=xsend]'); ok(await text(a, '2건을 올렸습니다') && await text(a, '전체 3건 중 완료 1건, 진행중 2건') && await text(a, '10%'), '올리면 진척도가 바뀜');
  await a.setInputFiles('#wkFile', xlsx); await a.waitForSelector('.wk-x'); await a.click('[data-wk=xall]'); await a.click('[data-wk=xsend]'); ok(await text(a, '1건을 올렸습니다. 이미 있는 2건은 건너뛰었습니다'), '다시 올려도 겹치지 않음');
  await a.setInputFiles('#wkFile', { name: 'x.xlsx', mimeType: 'text/plain', buffer: Buffer.from('엑셀 아님') }); ok(await text(a, '엑셀을 읽지 못했습니다'), '엑셀이 아니면 안내');
  // 고치기, 찾기, 지우기
  await a.locator('.wk-t tr', { hasText: '예방교육' }).locator('[data-wk=edit]').click(); await a.selectOption('[name=st]', '완료'); await a.fill('[name=to]', '2026-01-01'); await a.click('#wkForm [type=submit]'); ok(await text(a, '완료일자가 착수일자보다'), '거꾸로 된 날짜 안내'); await a.fill('[name=to]', '2026-05-04'); await a.click('#wkForm [type=submit]'); ok(await text(a, '고쳤습니다') && await text(a, '완료 2건, 진행중 2건'), '고치기');
  await a.fill('[data-f=q]', '가상병원'); ok(await a.locator('.wk-t tbody tr').count() === 1, '찾기'); await a.fill('[data-f=q]', ''); await a.selectOption('[data-f=st]', '완료'); ok(await a.locator('.wk-t tbody tr').count() === 2, '진행상황으로 거르기'); await a.selectOption('[data-f=st]', ''); await a.selectOption('[data-f=s]', '제규정 검토'); ok(await a.locator('.wk-t tbody tr').count() === 1 && await text(a, '인사노무 자문'), '세분류로 거르기'); await a.selectOption('[data-f=s]', ''); await a.selectOption('[data-f=c]', '강의'); ok(await a.locator('.wk-t tbody tr').count() === 1 && await text(a, '전체 1건 중 완료 1건'), '유형으로 거르면 진척도도 따라감'); await a.selectOption('[data-f=c]', '');
  { const r = a.locator('.wk-t tr', { hasText: '인사노무 자문' }), S = r.locator('[data-st]'), row = () => books['업무현황'].find(x => x[11] === '인사노무 자문'), lm = t => a.locator('#wkLm', { hasText: t }).waitFor().then(() => true, () => false), D0 = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), keep = row().slice(9, 29).join('|');
    await S.selectOption('완료'); ok(await lm('완료(으)로 바꿨습니다') && row()[6] === '완료' && row()[8] === D0 && await text(a, '완료 3건, 진행중 1건') && await S.inputValue() === '완료', '목록에서 완료로 바꾸면 완료일자에 오늘이 들어감');
    await S.selectOption('중단'); ok(await lm('중단(으)로 바꿨습니다') && row()[6] === '중단' && row()[8] === '' && await text(a, '완료 2건, 진행중 1건, 중단 1건') && await text(a, '67%'), '중단은 진척도 비율에서 뺌'); await shot(a, '4a_진행상황');
    await S.selectOption('진행중'); ok(await lm('진행중(으)로 바꿨습니다') && row()[6] === '진행중' && row()[8] === '' && row().slice(9, 29).join('|') === keep, '진행중으로 되돌리면 완료일자를 비우고 다른 칸은 그대로');
    old = true; await S.selectOption('완료'); await a.locator('#wkLm:not(.ok)').waitFor(); ok(await S.inputValue() === '진행중' && row()[6] === '진행중', '저장하지 못하면 원래대로'); old = false; }
  // 세부과제
  { const r = a.locator('.wk-t tr[data-id]', { hasText: '인사노무 자문' }), B = a.locator('.tk-b'), put = async (t, d) => { await B.locator('[name=t]').fill(t); await B.locator('[name=d]').fill(d || ''); await B.locator('[type=submit]').click(); await B.locator('.tk-c', { hasText: t }).waitFor(); }, D = n => new Date(Date.now() + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10), S = () => books['세부과제'] || [];
    await r.locator('[data-wk=tk]').click(); ok(await B.innerText().then(t => t.includes('아직 등록한 세부과제가 없습니다')), '업무 줄 아래에 펼쳐짐');
    await put('서명 받기'); await put('계약서 <b>초안</b>', D(0)); await put('자료 받기', D(-1)); await put('회의', D(3)); ok((await B.locator('.tk-c span').allInnerTexts()).join() === '자료 받기,계약서 <b>초안</b>,회의,서명 받기' && (await B.locator('em').allInnerTexts()).slice(0, 2).join().includes('지남,오늘까지') && await r.locator('.tk b.late').innerText() === '0 / 4', '기한이 급한 순서로 나오고 지난 기한을 표시');
    await B.locator('.tk-c', { hasText: '자료 받기' }).click(); await B.locator('.tk-c', { hasText: '회의' }).click(); await B.locator('[name=t]').fill('적던 글'); const z = B.locator('.tk-c.on span').first(); ok(await z.evaluate(e => getComputedStyle(e).textDecorationLine) === 'line-through' && await r.locator('.tk b').innerText() === '2 / 4' && !await r.locator('.tk b.late').count(), '누르면 취소선이 그어지고 진척도가 바뀜');
    await a.waitForFunction(() => true); for (let i = 0; i < 40 && S().filter(x => x[6]).length < 2; i++) await a.waitForTimeout(50); ok(S().slice(1).filter(x => x[6]).length === 2 && await B.locator('[name=t]').inputValue() === '적던 글', '저장되고, 적던 글은 그대로'); await shot(a, '4c_세부과제'); await B.locator('[name=t]').fill('');
    await B.locator('.tk-c', { hasText: '자료 받기' }).click(); await B.locator('.tk-c.on', { hasText: '자료 받기' }).waitFor({ state: 'detached' }); for (let i = 0; i < 40 && S().slice(1).filter(x => x[6]).length > 1; i++) await a.waitForTimeout(50); ok(S().slice(1).filter(x => x[6]).length === 1, '다시 누르면 되돌아감');
    const L = B.locator('li', { hasText: '서명 받기' }); await L.locator('[data-wk=tke]').click(); await B.locator('[name=t]').fill('도장 받기'); await B.locator('[type=submit]').click(); await B.locator('.tk-c', { hasText: '도장 받기' }).waitFor(); ok(!await L.count() && await B.locator('[type=submit]').innerText() === '추가', '고치기');
    const Q = B.locator('li', { hasText: '도장 받기' }); await Q.locator('[data-wk=tkd]').click(); await Q.locator('[data-wk=tkd]').click(); await Q.waitFor({ state: 'detached' }); ok(S().length === 4, '두 번 누르면 지워짐');
    await B.locator('.tk-c', { hasText: '자료 받기' }).click(); await B.locator('.tk-c', { hasText: '초안' }).click(); ok(await B.locator('.tk-end').count() === 1, '모두 마치면 업무를 완료로 바꿀지 물어봄'); for (let i = 0; i < 40 && S().slice(1).filter(x => x[6]).length < 3; i++) await a.waitForTimeout(50);
    await shot(a, '4d_모두_마침'); await B.locator('[data-wk=tkfin]').click(); await a.locator('#wkLm', { hasText: '완료(으)로 바꿨습니다' }).waitFor(); ok(books['업무현황'].find(x => x[11] === '인사노무 자문')[6] === '완료' && !await B.locator('.tk-end').count(), '완료로 바꾸기'); await r.locator('[data-st]').selectOption('진행중'); await a.locator('#wkLm', { hasText: '진행중(으)로' }).waitFor();
    old = true; const K = B.locator('.tk-c', { hasText: '회의' }); await K.click(); await a.locator('#tkMsg:not(.ok)').waitFor(); ok(await K.locator('input').isChecked(), '저장하지 못하면 체크가 원래대로'); old = false; await r.locator('[data-wk=tk]').click(); ok(!await B.count(), '다시 누르면 접힘'); }
  const cells = async q => (await q.locator('.wk-l tbody tr').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim()).join('|');
  ok(await cells(a) === '김일반 (나) 0 0 0 1 0 0 1 0 2', '현재 업무량: 진행중인 것만 유형별로 셈'); await a.click('[data-wk=cell][data-t=팀업무]'); ok(await a.locator('.wk-t tbody tr').count() === 1 && await text(a, '취업규칙 개정') && await a.locator('[data-f=t]').inputValue() === '팀업무', '숫자를 누르면 그 업무만'); await a.click('[data-wk=cell][data-t=팀업무]'); ok(await a.locator('.wk-t tbody tr').count() === 4, '다시 누르면 풀림');
  { const H = async q => q.evaluate(() => ({ r: [...new Set([...document.querySelectorAll('.wk-t tbody tr')].map(x => Math.round(x.offsetHeight)))], f: [...new Set([...document.querySelectorAll('.wk-f select,.wk-f input')].map(x => x.offsetHeight))] })); await a.locator('.wk-t tr', { hasText: '예방교육' }).locator('[data-wk=edit]').click(); await a.fill('[name=memo]', '긴 비고 '.repeat(40)); await a.click('#wkForm [type=submit]'); await text(a, '고쳤습니다'); const h = await H(a); ok(h.r.length === 1 && h.f.join() === '38', '목록의 줄 높이와 위쪽 칸 높이가 모두 같음 ' + JSON.stringify(h)); }
  // 저장 뒤 목록을 다시 그리는 도중이면 기다립니다
  ok(await a.waitForFunction(() => { const e = [...document.querySelectorAll('.wk-t th')]; return e.length && e.every(x => getComputedStyle(x).textAlign === 'center' && x.textContent.trim()) && e.at(-1).textContent === '관리'; }).then(() => true, () => false), '목록 제목은 가운데 정렬이고 빈 제목이 없음');
  ok(!await a.locator('#wkRoot', { hasText: '내 권한은' }).count(), '일반에게는 권한 안내가 안 보임'); await shot(a, '4_일반_화면');
  for (const [q, n] of [[c, '최팀장'], [p, '정파트']]) { await go(q, 'work'); await q.click('[data-wk=new]'); await q.fill('[name=title]', n + ' 업무'); await q.selectOption('[name=type]', '강의'); await q.click('#wkForm [type=submit]'); await text(q, '등록했습니다'); }
  // 내 업무와 전체 업무
  ok(!await a.locator('[data-wk=view]').count() && await c.locator('[data-wk=view][aria-pressed=true]').innerText() === '내 업무' && await c.locator('.wk-t tbody tr').count() === 1 && await c.locator('.wk-b').count() === 1 && await cells(c) === '최팀장 (나) 0 0 0 0 0 1 0 0 1', '처음에는 내 업무만, 볼 수 있는 사람이 본인뿐이면 나누지 않음');
  await a.locator('.wk-t tr', { hasText: '인사노무 자문' }).locator('[data-wk=edit]').click(); await a.locator('[name=per]').nth(1).fill('최 팀장'); await a.click('#wkForm [type=submit]'); await text(a, '고쳤습니다'); await go(c, 'leave'); await go(c, 'work'); await c.waitForSelector('.wk-t'); ok(await c.locator('.wk-t tbody tr').count() === 2 && await text(c, '전체 2건 중 완료 0건') && await c.locator('.wk-t tr', { hasText: '인사노무 자문' }).locator('td', { hasText: '김일반' }).count() > 0, '남이 올렸어도 수행자에 내 이름이 있으면 내 업무'); await shot(c, '5a_팀장_내_업무');
  await a.locator('.wk-t tr', { hasText: '인사노무 자문' }).locator('[data-wk=edit]').click(); await a.locator('[name=per]').nth(1).fill(''); await a.click('#wkForm [type=submit]'); await text(a, '고쳤습니다');
  for (const q of [c, p]) { await q.click('[data-wk=view][data-k=all]'); }
  ok(await c.locator('.wk-t tbody tr').count() === 5 && await c.locator('[data-wk=edit]').count() === 5 && await c.locator('[data-wk=del]').count() === 1 && await c.locator('.wk-b').count() === 3, '팀장 화면: 팀원 업무와 진척도, 고치기는 되고 지우기는 본인 것만'); 
  ok(await cells(c) === '최팀장 (나) 0 0 0 0 0 1 0 0 1|김일반 0 0 0 1 0 0 1 0 2|전체 0 0 0 1 0 1 1 0 3', '팀장은 팀원의 업무량과 합계도 봄');
  await c.locator('.wk-b', { hasText: '김일반' }).click(); ok(await c.locator('.wk-t tbody tr').count() === 4, '이름을 누르면 그 사람 업무만'); await shot(c, '5_팀장_화면');
  ok(await text(c, '내 권한은 「팀장」') && await text(p, '내 권한은 「파트너보」'), '팀장과 파트너보에게는 권한 안내가 보임');
  ok(await p.locator('.wk-t tbody tr').count() === 6 && await p.locator('[data-wk=edit]').count() === 1 && await p.locator('[data-st]').count() === 1 && await p.locator('.wk-b').count() === 4, '파트너보 화면: 모두 보이고 고치기는 본인 것만'); await shot(p, '6_파트너보_화면');
  const d = a.locator('.wk-t tr', { hasText: '예방교육' }); await d.locator('[data-wk=del]').click(); await d.locator('[data-wk=del]').click(); ok(await text(a, '지웠습니다') && await a.locator('.wk-t tbody tr').count() === 3, '두 번 누르면 지워짐');
  // 회원사 관리
  vm.runInContext("WK_CO_SEED = " + JSON.stringify(['하나가상|정파트|26.1.1 - 26.12.31|', 'AB가상||26.3.1 - 27.2.28|2027년도 갱신 완료', '가상전자|김일반,최팀장,정파트|26.5.1 - 27.4.30|', '나래가상|김일반||계약서 없음', '도움가상|최팀장,정파트|26.7.1 - 27.6.30|', '모두가상|김일반,최팀장|26.9.1 - 27.8.31|'].join('\n')), g);
  await a.click('[data-wk=tab][data-k=co]'); await c.click('[data-wk=tab][data-k=co]'); await a.waitForSelector('.co-t tbody tr'); await c.waitForSelector('.co-t tbody tr'); const cr = (q, n) => q.locator('.co-t tbody tr').nth(n), val = (q, n, f) => cr(q, n).locator(`[data-cf=${f}]`).inputValue(), saved = q => q.locator('#coMsg', { hasText: '저장했습니다' }).waitFor();
  ok((await a.locator('[data-cf=co]').evaluateAll(e => e.map(x => x.value))).join() === '가상전자,나래가상,도움가상,모두가상,하나가상,AB가상' && await cr(a, 0).locator('select').count() === 5 && await val(a, 0, 'who1') === '최팀장', '가나다순, 담당자 다섯 칸'); await shot(a, '8_회원사');
  books['담당 노무사'] = [['이름'], ['정파트'], ['김일반']]; await a.click('[data-wk=tab][data-k=my]'); await a.waitForSelector('.wk-t'); await a.click('[data-wk=tab][data-k=co]'); await a.waitForSelector('.co-t tbody tr');
  ok((await cr(a, 4).locator('[data-cf=who1] option').allTextContents()).join() === '-,정파트,김일반' && await val(a, 0, 'who1') === '최팀장', '정한 사람만 선택 칸에 나오고, 전에 적힌 이름은 지워지지 않음');
  await cr(a, 4).locator('[data-cf=who1]').selectOption('김일반'); await saved(a); await cr(c, 4).locator('[data-cf=who1]').selectOption('최팀장'); await cr(c, 4).locator('[data-cf=term]').fill('27.1.1 - 27.12.31'); await cr(c, 4).locator('[data-cf=term]').press('Enter'); await cr(c, 4).locator('[data-cf=memo]').fill('<b>갱신</b>'); await cr(c, 4).locator('[data-cf=memo]').blur(); await c.waitForTimeout(400); await saved(c);
  await a.click('[data-wk=tab][data-k=my]'); await a.waitForSelector('.wk-t'); await a.click('[data-wk=tab][data-k=co]'); await a.waitForSelector('.co-t tbody tr'); ok(await val(a, 4, 'who1') === '최팀장' && await val(a, 4, 'term') === '27.1.1 - 27.12.31' && await val(a, 4, 'memo') === '<b>갱신</b>' && !await a.locator('.co-t b').count(), '마지막에 고친 내용이 남음');
  { const D = (m, d) => { const n = new Date(Date.now() + 9 * 3600e3), e = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + m + 1, 0)); e.setUTCDate(Math.min(n.getUTCDate(), e.getUTCDate())); e.setUTCDate(e.getUTCDate() + d); return [e.getUTCFullYear() % 100, e.getUTCMonth() + 1, e.getUTCDate()].join('.'); }, i = cr(a, 5).locator('[data-cf=term]'), R = [];
    for (const t of ['26.1.1 - ' + D(2, 0), '26.1.1 - ' + D(2, 1), '26.1.1-' + D(0, 0), '계약시 - ' + D(1, 0), '26.1.1 - ' + D(0, -1), '26.1.1 - 20' + D(1, 0), '26.1.1 - ' + D(1, 0) + ' / 26.8.1 - 98.7.31', '26.1.1 -', '협의 중', '26.3.1 - 98.2.28']) { await i.fill(t); await i.blur(); R.push(+await i.evaluate(e => e.classList.contains('soon'))); }
    ok(R.join('') === '1011111000', '2개월 안에 끝나거나 이미 끝난 계약만 연한 빨강 ' + R.join('')); await i.fill('26.1.1 - ' + D(1, 0)); await i.blur(); await a.waitForTimeout(500); await shot(a, '10_만료_임박'); }
  await a.fill('#coQ', '최팀장'); ok(await a.locator('.co-t tbody tr:visible').count() === 4 && await text(a, '6곳 중 4곳'), '담당자로 찾기'); await a.fill('#coQ', '');
  await a.click('[data-co=new]'); await a.fill('#coNew input', '다솜가상'); await a.click('#coNew [type=submit]'); await a.locator('#coMsg', { hasText: '추가했습니다' }).waitFor(); ok(await val(a, 2, 'co') === '다솜가상', '추가하면 가나다순 자리에 들어감'); const dl = cr(a, 2).locator('[data-co=del]'); await dl.click(); await dl.click(); await a.locator('#coMsg', { hasText: '지웠습니다' }).waitFor(); ok(await a.locator('.co-t tbody tr').count() === 6, '지우기');
  old = true; await cr(a, 0).locator('[data-cf=memo]').fill('못 저장'); await cr(a, 0).locator('[data-cf=memo]').blur(); ok(await text(a, '저장하지 못했습니다') && await a.locator('.co-t .bad').count() === 1 && await val(a, 0, 'memo') === '못 저장', '저장하지 못하면 알리고 적은 내용은 남김'); old = false;
  await c.click('[data-wk=tab][data-k=my]');
  await a.evaluate(() => NLRC_VAULT.lock()); ok(!await a.locator('#wkRoot').count(), '잠기면 내용이 지워짐');
  old = true; await go(c, 'leave'); await go(c, 'work'); ok(await text(c, '내부관리 코드가 아직 없습니다'), '구글 코드를 넣기 전에는 안내'); old = false;
  const m = await open('u1', '', { viewport: { width: 390, height: 780 } }); await go(m, 'work'); await m.waitForSelector('.wk-t'); ok(await m.evaluate(() => document.documentElement.scrollWidth <= 390), '휴대폰 폭에서 옆으로 넘치지 않음'); await shot(m, '7_휴대폰'); await m.click('[data-wk=tab][data-k=co]'); await m.waitForSelector('.co-t tbody tr'); ok(await m.evaluate(() => document.documentElement.scrollWidth <= 390), '회원사 관리도 휴대폰 폭에서 넘치지 않음'); await shot(m, '9_휴대폰_회원사');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
} catch (e) { bad++; console.log('FAIL', e.message.split('\n').slice(0, 8).join('\n')); }
await br.close(); srv.close(); console.log(bad ? bad + '건 실패' : '모두 통과'); process.exit(bad ? 1 : 0);
