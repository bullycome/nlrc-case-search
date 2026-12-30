// fetch.mjs 가 받은 원문을 모아 docs/interp/data.gz 를 만듭니다(현행 조문 연결·개정 표시·주의 표시 포함).
//   node tools/interp/build.mjs <작업 폴더> [docs 폴더]
// 내용이 그대로면 data.gz 는 다시 쓰지 않고 docs/interp/status.json 의 확인 시각만 바꿉니다. 마지막 줄 REPORT=JSON 이 결과입니다.
// 원문 글은 고치지 않습니다. 같은 회시번호·날짜에 글까지 같은 것만 하나로 합칩니다.
import { dedupe } from './dedupe.mjs';
import { retitle } from './titles.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createLinker, sq } from '../guides/link.mjs';
import { addCount, recent } from './count.mjs';
import { clean } from './moel.mjs';

const [work, docs = 'docs'] = process.argv.slice(2);
if (!work) { console.error('쓰는 법: node tools/interp/build.mjs <작업 폴더> [docs]'); process.exit(1); }
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const M = read(path.join(work, 'm.json')), X = read(path.join(work, 'e.json')), B = read(path.join(work, 'b.json'));
const I = read(path.join(docs, 'guides/intent.json')), LK = createLinker(docs, I);
const out = path.join(docs, 'interp/data.gz');
const prev = fs.existsSync(out) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(out))) : null;
const was = prev && new Map(prev.items.map(x => [x.s + x.id, x.at || '']));
const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00';

// 분야: 원문에 적힌 출처 책 → 담당부서 → 회시번호의 부서 순서로 정합니다. 어느 것도 아니면 「기타」.
const CAT = [
  ['산업안전보건', /산업안전|산압언전|산안|산보|안전보건|산재예방|산업보건|건안/],
  ['퇴직급여', /퇴직연금|퇴직급여|퇴직보장/],
  ['노동조합·교섭', /노사협의회|근로자 참여|복수노조|근로시간면제/],
  ['근로복지·우리사주', /근로복지기본법|우리사주|근로복지과|임금복지|노사협력복지|^복지/],
  ['공무원·교원 노사관계', /공무원 및 교원|공무원노사|공공노사/],
  ['노동조합·교섭', /노동조합|노사관계법제|노조|근로시간면제|노사협의회|근로자 참여|^협력|노사협력정책|^노사/],
  ['기간제·파견·차별', /기간제|파견법|파견|고용차별|비정규직|차별개선/],
  ['모성보호·고용평등', /모성보호|여성고용|고용평등|남녀고용|평등|여원/],
  ['고용보험·고용서비스', /고용보험|고용서비스|고용지원|실업|보험|직업|인적자원|고관|^안정|외국인/],
  ['근로기준·임금·근로시간', /근로기준|근기|임금|근로시간|근로개선|근로조건|근로감독|해지/]
];
const pick = (...a) => { for (const s of a) if (s) for (const [c, r] of CAT) if (r.test(s)) return c; return ''; };
const LAWCAT = { '산업안전보건법': '산업안전보건', '중대재해 처벌 등에 관한 법률': '산업안전보건', '근로자퇴직급여 보장법': '퇴직급여', '근로복지기본법': '근로복지·우리사주', '공무원의 노동조합 설립 및 운영 등에 관한 법률': '공무원·교원 노사관계', '교원의 노동조합 설립 및 운영 등에 관한 법률': '공무원·교원 노사관계', '공무원직장협의회의 설립ㆍ운영에 관한 법률': '공무원·교원 노사관계', '노동조합 및 노동관계조정법': '노동조합·교섭', '노동위원회법': '노동조합·교섭', '근로자참여 및 협력증진에 관한 법률': '노동조합·교섭', '기간제 및 단시간근로자 보호 등에 관한 법률': '기간제·파견·차별', '파견근로자 보호 등에 관한 법률': '기간제·파견·차별', '남녀고용평등과 일ㆍ가정 양립 지원에 관한 법률': '모성보호·고용평등', '근로기준법': '근로기준·임금·근로시간', '최저임금법': '근로기준·임금·근로시간', '임금채권보장법': '근로기준·임금·근로시간', '산업재해보상보험법': '산재보험', '고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률': '산재보험' };
const lawCat = names => { for (const n of names) { const v = LAWCAT[n]; if (v) return v; if (names[0] === '고용보험법') break; } return '고용보험·고용서비스'; };

// 2018. 4. ~ 2023. 6. 질의회시집의 회시인데 국가법령정보센터에는 본문에 인용된 옛 해석의 번호·날짜가 회시번호로 적힌 것(노무사님이 주신 자료의 번호로 바로잡음)
const NOFIX = { 16920: ['임금근로시간과-319', '2023-02-16'], 16758: ['근로기준정책과-1662', '2020-04-22'], 16740: ['근로기준정책과-7921', '2018-11-30'], 16640: ['근로기준정책과-2983', '2021-09-24'] };
const DROP = new Set(['2700683', '2700685']);
const items = [], seen = new Map(), count = { dup: 0, noDate: 0, noNo: 0, faqEtc: 0, boardDup: 0, bookDup: 0 };
function add(x) {
  // 제목이 「질의회신(…)」이면 괄호 안 제목만(노무사님 요청). 「<폐기> 」 표시는 남깁니다
  x.title = x.title.replace(/^(<폐기>\s*)?질의(?:에 대한)?\s*(?:회신|회시)\s*[(<](.*)[)>]$/s, (m, a, t) => (a || '') + t.trim());
  if (x.s === 'e') x.title = x.title.replace(/^민원인\s*-\s*/, '');      // 노무사님 요청: 법제처 제목 앞의 질의자 표시 「민원인 - 」는 싣지 않음
  const k = x.s + sq(x.no + x.date + x.title + x.text);
  if (seen.has(k)) { count.dup++; return; }
  seen.set(k, 1);
  if (!x.date) count.noDate++;
  if (!x.no) count.noNo++;
  const u = LK.annotate({ title: x.title, t: x.text }, x.date, '');
  for (const f of ['a', 'v', 'w']) if (u[f]) x[f] = u[f];
  const old = was && was.get(x.s + x.id);
  if (was) { if (old === undefined) x.at = now; else if (old) x.at = old; }
  items.push(x);
}
const body = p => p.filter(([h]) => !/안내$/.test(h)).map(([h, t]) => `【${h}】\n${t}`).join('\n\n');
const load = (k, ids) => ids.map(id => path.join(work, k, id + '.json')).filter(f => fs.existsSync(f)).map(read);

// 목록의 순서는 받을 때마다 달라집니다. 글까지 같은 것 가운데 이미 실려 있던 것이 남도록 앞에 둡니다(아니면 실린 번호만 바뀌어 새 해석으로 잘못 셉니다)
const had = id => was?.has('m' + id) ? 1 : 0;
M.ids.sort((a, b) => had(b) - had(a) || a - b);
for (const d of load('m', M.ids)) {
  const faq = /국민신문고에서 수집/.test(d.note), src = (/출처: ?(.*)/.exec(d.note) || [])[1]?.replace(/\.pdf$/i, '').replace(/^\(\d+\) \(고용노동부\) (★\(최종\) )?/, '').replace(/^\(\d+\)\s*(\(고용노동부\))?/, '').replace(/\.hwp$/i, '').replace('산압언전', '산업안전').trim() || '';
  let no = d.head.replace(/^고용노동부\s*/, '').replace(/,?\s*\d{4}\. ?\d{1,2}\. ?\d{1,2}\.?\s*$/, '').replace(/^,\s*/, '').trim();
  if (NOFIX[d.id]) [no, d.date] = NOFIX[d.id];
  const dept = (/^고용노동부 \(([^)]*)\)/.exec(d.note) || [])[1] || '';
  const text = body(d.parts);
  let cat = pick(src.replace(/^근로기준 분야 주요 법령\(근로기준법 등\) 질의회시집_/, ''), no, dept);
  // 근로기준법 질의회시집에는 퇴직금·모성보호 회시가 섞여 있어 제목으로 한 번 더 나눕니다
  if (cat === '근로기준·임금·근로시간') cat = /퇴직금|퇴직연금|퇴직급여|중간정산/.test(d.title) ? '퇴직급여' : /육아|출산|임신|임산부|산전|생리휴가|성희롱|모성|수유/.test(d.title) ? '모성보호·고용평등' : cat;
  if (!cat || faq) { const r = LK.refs(d.title + '\n' + text)[0]; cat = r ? lawCat([LK.law(r[0]).name.replace(/ 시행(령|규칙)$/, '')]) : cat || '기타'; }
  // 국민신문고 답변 가운데 노동관계법령과 이어지지 않는 「기타」(민원 절차·지원사업 안내 등)는 싣지 않습니다(DROP 은 「기타」로 보이던 때 함께 빼기로 한 2건)
  if (faq && (cat === '기타' || DROP.has(d.id))) { count.faqEtc++; continue; }
  add({ s: faq ? 'q' : 'm', id: d.id, title: d.title, no, date: d.date, cat, src, text });
}
for (const d of load('e', X.ids)) {
  const no = (/법제처 ?\d{2}-\d+/.exec(d.head) || [d.head.split(',')[0]])[0];
  add({ s: 'e', id: d.id, title: d.title, no, date: d.date, cat: lawCat([...d.title.matchAll(/「([^」]+?)(?: 시행(?:령|규칙))?」/g)].map(m => m[1].replace(/·/g, 'ㆍ')).filter(n => n in LAWCAT || X.by[d.id].includes(n)).slice(0, 1).concat(X.by[d.id])), text: body(d.parts) });
}
// 고용노동부 게시판: 질의회시집에 같은 번호로 실린 것(회시일 차이 31일 이내)은 넣지 않습니다. 부서 번호는 해마다 다시 시작해 날짜까지 봅니다.
const key = s => s.replace(/[\s,]/g, '').replace(/[－–]/g, '-'), byNo = new Map();
for (const x of items) if (x.no) byNo.set(key(x.no), [...(byNo.get(key(x.no)) || []), x.date]);
for (const d of load('b', B.ids)) {
  if ((byNo.get(key(d.no)) || []).some(t => Math.abs(Date.parse(t) - Date.parse(d.date)) <= 31 * 864e5)) { count.boardDup++; continue; }
  const title = d.title.replace(/^\[auto\]\s*/, '');
  let cat = pick(d.no, d.dept) || '기타';
  if (cat === '퇴직급여' && /체당금|도산|사업가동기간|물량팀|집행권원|회생절차/.test(title)) cat = '근로기준·임금·근로시간';
  add({ s: 'm', id: d.id, title, no: d.no, date: d.date, cat, src: '고용노동부 홈페이지 행정해석', text: clean(d.text) });      // 「고용노동부 질의회시」와 합침
}
// 고용노동부 질의회시집(책자, books.py 가 만든 g.json): 이미 실린 회시(같은 번호·31일 이내, 또는 부서 이름이 달라도 번호와 회시일이 같은 것)는 넣지 않습니다.
// 책자는 새로 나올 때만 바뀌므로 작업 폴더에 g.json 이 없으면 지난번 것을 그대로 둡니다.
const num = s => (/(\d+)\D*$/.exec(s) || [])[1] || '', byNum = new Set(items.flatMap(x => x.no ? [num(x.no) + '|' + x.date] : []));
const tail = x => key(x.no.split(', ').at(-1)) + '|' + x.text.replace(/[^가-힣A-Za-z\d]/g, '').slice(-60), byTail = new Set(items.map(tail));      // 회시일이 다르게 적혔을 뿐 글까지 같은 것
// 책마다 번호나 날짜를 조금 다르게 적은 같은 글(질의 첫머리와 글 끝이 모두 같음)
const plain = x => x.text.replace(/【[^】]*】/g, '').replace(/[^가-힣A-Za-z\d]/g, ''), twin = x => plain(x).slice(0, 50) + '|' + plain(x).slice(-50), twins = new Set(items.map(twin));
const G = path.join(work, 'g.json');
const books = fs.existsSync(G) ? read(G) : prev ? prev.items.filter(x => x.s === 'g') : [];
for (const d of books.sort((a, b) => (/\((\d{4})/.exec(b.src) || [])[1] - (/\((\d{4})/.exec(a.src) || [])[1])) {      // 같은 회시가 두 책에 있으면 새 책의 것
  const nos = d.no.split(', '), last = nos.at(-1);
  if (nos.some(n => (byNo.get(key(n)) || []).some(t => Math.abs(Date.parse(t) - Date.parse(d.date)) <= 31 * 864e5)) || byNum.has(num(last) + '|' + d.date) || byTail.has(tail(d)) || twins.has(twin(d))) { count.bookDup++; continue; }
  byNo.set(key(last), [...(byNo.get(key(last)) || []), d.date]); byNum.add(num(last) + '|' + d.date);
  twins.add(twin(d));
  add({ s: 'g', id: d.id, title: d.title, no: d.no, date: d.date, cat: d.cat, src: d.src, text: d.text });
}
// 노무사님이 주신 정리본의 회시(u.json: [{id:'u-…',title,no,date,text,cat?,s?,src?}]). 이미 실린 것과 대조해 겹치지 않는 것만 담은 파일입니다.
// 나중에 공식 자료로 같은 회시가 들어오면 아래 dedupe 가 번호와 글을 견줘 하나로 합칩니다(번호만 같고 내용이 다른 회시가 있어 번호로만 빼지 않음).
// 작업 폴더에 u.json 이 없으면 이미 실린 것을 그대로 둡니다.
const U = path.join(work, 'u.json');
for (const d of fs.existsSync(U) ? read(U) : prev ? prev.items.filter(x => /^u-/.test(x.id)) : []) {
  let cat = d.cat || pick(d.no);
  if (!d.cat && cat === '근로기준·임금·근로시간' && /퇴직금|퇴직연금|퇴직급여/.test(d.title)) cat = '퇴직급여';
  if (!cat) { const r = LK.refs(d.title + '\n' + d.text)[0]; cat = r ? lawCat([LK.law(r[0]).name.replace(/ 시행(령|규칙)$/, '')]) : '기타'; }
  add({ s: d.s || (/^법제처/.test(d.no) ? 'e' : 'u'), id: d.id, title: d.title, no: d.no, date: d.date, cat, src: d.src || '추가 등록 자료', text: d.text, ...(d.n && { n: d.n }), ...(d.d && { d: d.d }) });
}
items.sort((a, b) => b.date.localeCompare(a.date) || a.id - b.id || String(a.id).localeCompare(b.id));
// 「자료 검색」에 올린 책(tools/guides/docs.json)의 회시는 그 탭에서만 찾습니다(노무사님 요청). 국가법령정보센터·홈페이지에서 받은 질의회시는 책에 실렸더라도 둡니다.
{ const G = new Set(read(new URL('../guides/docs.json', import.meta.url)).docs.map(d => d.id)), n = items.length; items.splice(0, n, ...items.filter(x => x.s !== 'g' || !G.has(String(x.id).split(':')[0]))); count.inGuides = n - items.length; }
// 번호와 내용이 같은 것은 하나만
{ const r = dedupe(items); count.same = r.gone.length; count.sameAsk = r.ask.length; items.splice(0, items.length, ...r.items); }
// 정리본에 다른 번호로 실려 있던 같은 글: 그 번호로도 찾아지게 합니다(alias.json: { 실린 해석의 출처+일련번호: [번호, …] })
{ const T = read(new URL('./alias.json', import.meta.url)); for (const x of items) { const n = T[x.s + x.id]; if (n) x.n = [...(x.n || []), ...n]; if (x.n) x.n = [...new Set(x.n)].filter(v => v !== x.no); if (x.n && !x.n.length) delete x.n; if (x.d) x.d = [...new Map(x.d.map(v => [v.join('|'), v])).values()]; } }
// 받은 자료에 회시번호가 없어 노무사님이 알려 주신 번호를 적는 해석(numbers.json: { 출처+일련번호: { no, src: 원문출처에 보일 설명 } })
{ const T = read(new URL('./numbers.json', import.meta.url)); for (const x of items) { const n = T[x.s + x.id]; if (n && !x.no) Object.assign(x, n); } }
count.retitled = retitle(items).length;
const used = new Set(items.flatMap(x => [...(x.a || []).map(a => a[0]), ...(x.v || [])]));
const checkedAt = [M.checkedAt, X.checkedAt, B.checkedAt].sort()[0], bad = [...M.bad, ...X.bad, ...B.bad];
if (M.ids.length < M.total) bad.push(`목록 ${M.total}건 중 ${M.ids.length}건만 읽음`);
if (prev && items.length < prev.items.length * 0.98) { console.error(`수록 건수가 ${prev.items.length}건에서 ${items.length}건으로 줄어 저장하지 않습니다. 사이트 오류인지 확인하세요.`); process.exit(1); }
const D = {
  sources: {
    m: { title: '고용노동부 질의회시', by: '고용노동부' },
    // g(책자)·u(추가 등록)는 화면에서 「고용노동부 질의회시」 하나로 보입니다(노무사님 요청). 어디에서 온 것인지는 src 에 남습니다
    g: { title: '고용노동부 질의회시', by: '고용노동부' },
    u: { title: '고용노동부 질의회시', by: '고용노동부' },
    k: { title: '근로복지공단 질의회시', by: '근로복지공단' },
    e: { title: '법제처 법령해석례', by: '법제처' },
    x: { title: '다른 부처 회신', by: '담당 부처' },
    q: { title: '국민신문고 답변(고용노동부)', by: '고용노동부' }
  },
  laws: LK.table([...used]), items
};
fs.mkdirSync(path.dirname(out), { recursive: true });
const json = JSON.stringify(D), z = zlib.gzipSync(json, { level: 9 });
if (prev) delete prev.checkedAt;
const changed = !prev || JSON.stringify(prev) !== json;
if (changed) fs.writeFileSync(out, z);
const st = path.join(docs, 'interp/status.json'), old = fs.existsSync(st) ? read(st) : {};
const nNew = was ? items.filter(x => !was.has(x.s + x.id)).length : items.length;
// 오른쪽 위 「업데이트 내역」(docs/history.js)이 읽는 기록 [올라온 시각, 직접|자동, 건수]. 직접: 노무사님이 주신 정리본·질의회시집에서 실은 것
const byHand = x => x.s === 'g' || /^추가 등록/.test(x.src || ''), groups = {};
for (const x of items) { const k = (x.at || '2026-12-22') + '|' + (byHand(x) ? '직접' : '자동'); groups[k] = (groups[k] || 0) + 1; }
const log = Object.keys(groups).sort().map(k => [...k.split('|'), groups[k]]);
fs.writeFileSync(st, JSON.stringify({ checkedAt, count: items.length, added: addCount(old.added, now, nNew), recent: recent(items.map(x => x.at), now), log }) + '\n');
const tally = f => Object.fromEntries(Object.entries(items.reduce((o, x) => (o[f(x)] = (o[f(x)] || 0) + 1, o), {})).sort((a, b) => b[1] - a[1]));
console.log('수록', items.length, '목록', M.ids.length, '+', X.ids.length, '+', B.ids.length, count, `${(z.length / 1e6).toFixed(1)}MB`);
console.log(tally(x => D.sources[x.s].title)); console.log(tally(x => x.cat));
console.log('주의 표시', Object.fromEntries(I.cautions.map((c, i) => [c.id, items.filter(x => x.w?.includes(i)).length])), '조문 연결', items.filter(x => x.a).length, '회시 뒤 개정', items.filter(x => x.a?.some(a => a[2])).length);
const fresh = items.filter(x => x.at === now), ids = new Set(items.map(x => x.s + x.id));
console.log('REPORT=' + JSON.stringify({ checkedAt, count: items.length, changed, added: fresh.map(x => [D.sources[x.s].title, x.no, x.date, x.title]), removed: was ? [...was.keys()].filter(k => !ids.has(k)) : [], failed: bad }));
