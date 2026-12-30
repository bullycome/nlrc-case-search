// 「주의: 충돌되는 내용」 상자의 자료 docs/conflict.gz 를 만듭니다. 화면은 docs/conflict.js. cases.mjs·build.mjs 를 돌린 뒤에 돌립니다.
//   node tools/interp/conflict.mjs [docs 폴더]
// 원문에 적힌 것만 씁니다.
//   cases 판례 변경: 대법원 전원합의체 판결의 다수의견에서 변경을 선언한 문장과, 【참조판례】에 (변경)·(폐기)로 표시된 판결
//   rev   파기·취소: 【원심판결】【제1심판결】【전심판결】로 이어지는 상급심의 주문
//   nlrc  중앙노동위원회 재심판정을 취소한 법원 판결의 주문
//   admin 행정해석 변경·폐기: conflict.json(사람이 확인해 적은 표). 인용 문장이 실린 해석의 글과 다르면 그 줄은 빼고 알립니다.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import '../../docs/conflict.js';

const docs = process.argv[2] || 'docs', gun = f => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(docs, f)))), CF = globalThis.NLRC_CONFLICT;
const NO = /(?<!\d)(?:19|20|42)?\d{2}[가-힣]{1,3}\d+/g, nos = s => String(s).match(NO) || [], one = s => s.replace(/\s+/g, ' ').trim();
const ROWS = [];
for (const g of ['p', 's']) {
  const D = gun(`prec/${g}/index.gz`), T = {};
  D.items.forEach((r, i) => { if (!r) return; const n = Math.floor(i / D.per); T[n] ??= gun(`prec/${g}/t/${n}.gz`); ROWS.push({ g, id: r[0], c: r[1], no: r[2], d: r[3], title: r[4], sum: r[5], k: r[9].split(' : ')[0], t: T[n][i % D.per] }); });
}
const BY = new Map(); for (const x of ROWS) for (const n of nos(x.no)) BY.set(n, [...(BY.get(n) || []), x]);
// 판시사항 항목들. 변경 문장(q)이 있으면 그 문장과 가장 많이 겹치는 항목을, 없거나 가릴 수 없으면 차례대로 잇습니다
const cutTo = (s, n) => s.length > n ? s.slice(0, n).replace(/\s\S*$/, '') + ' …' : s;
const pairs = s => { const t = s.replace(/[^가-힣]/g, ''), o = new Set(); for (let i = 0; i + 2 < t.length; i++) o.add(t.slice(i, i + 3)); return o; };
const issue = (x, q) => {
  const m = /【판시사항】\s*([^【]*)/.exec(x.t); if (!m) return '';
  const L = m[1].split(/(?:^|\n|\s)(?=\[\d+\]|[가-하]\.\s)/).map(s => one(s).replace(/^(?:\[\d+\]|[가-하]\.)\s*/, '')).filter(Boolean);
  if (q && L.length > 1) { const Q = pairs(q), n = L.map(s => { const p = pairs(s); return [...p].filter(g => Q.has(g)).length / Math.sqrt(p.size || 1); }), hi = Math.max(...n); if (hi > 1) return cutTo(L[n.indexOf(hi)], 300); }
  return cutTo(L.join(' / '), 300);
};
const court = s => s.replace(/\s|\(.*?\)/g, '').replace(/고등법원/g, '고법').replace(/지방법원/g, '지법').replace(/행정법원/g, '행법');
const fullNo = x => one(x.no.replace(/\(.*?\)/g, '')).replace(/\s*전원합의체$/, ''), en = x => /전원합의체/.test(x.no) && /^대법원/.test(x.c);
const ref = x => ({ i: x.id, g: x.g, n: nos(x.no)[0], c: x.c, d: x.d, f: fullNo(x), k: (en(x) ? '전원합의체 ' : '') + (x.k || '판결') });

// ---------- 판례 변경 ----------
const DO = /(?:변경하기로 ?(?:한다|하였다)|변경한다|변경되어야 한다|폐기하기로 ?한다)\.?$/;
// 참조판례에 (변경) 표시가 없어, 본문 문장을 읽고 넣은 것
const READ = ['95도2870', '94다26721', '87다카2803', '81다카351', '78다2312', '95다37421'];
// 반대의견의 문장이라 넣지 않는 것
const DISSENT = ['2018다248855', '2018다296229'];
const cases = [], unread = [];
for (const x of ROWS) {
  if (!en(x)) continue;
  const R = /【참조판례】\s*([^【]*)/.exec(x.t), S = new Set();
  if (R) for (const m of R[1].matchAll(/선고\s*([^선]*?)\s*(?:전원합의체\s*)?(?:판결|결정)(?:\((?!변경|폐기)[^)]*\))?\((?:변경|폐기)\)/g)) nos(m[1]).forEach(n => S.add(n));
  // 다수의견(「주문과 같이 판결한다」까지)에 적힌 문장만 씁니다. 【참조판례】의 (변경)은 반대의견이 바꾸자고 한 판결에도 붙어 있어 그것만으로는 넣지 않습니다(예: 2018다296229)
  let b = x.t.slice(Math.max(0, x.t.search(/【이\s*유】/)));
  const cut = [/주문과\s*같이\s*(?:판결|결정)/, /\n[^\n]{0,120}의\s*(?:반대의견|별개의견|보충의견)/].map(r => b.search(r)).filter(i => i > 0); if (cut.length) b = b.slice(0, Math.min(...cut));
  const st = b.split(/(?<=다\.)\s*(?=\S)|\n/).map(one).filter(s => DO.test(s) && /판결|판례|견해/.test(s) && !/변경하여야 한다고|이를 폐기하기로 한다\.?"/.test(s));
  const best = st.map(s => [s, nos(s).filter(n => S.has(n)).length]).sort((p, q) => q[1] - p[1])[0];
  if (!S.size) { if (best && nos(best[0]).length) { if (READ.includes(nos(x.no)[0])) nos(best[0]).forEach(n => S.add(n)); else if (!DISSENT.includes(nos(x.no)[0])) unread.push(x.no); } }
  nos(x.no).forEach(n => S.delete(n));
  if (!S.size || !best) { if (S.size && !DISSENT.includes(nos(x.no)[0])) unread.push(x.no + ' (문장 없음)'); continue; }
  // 긴 문장은 인용한 판결의 나열을 줄여 앞뒤만
  let q = best[0].replace(/^(?:[가-하]\)|\(\d+\)|[가-하]\.|\d+\.)\s*/, ''); if (q.length > 520) { const h = q.slice(0, 330).replace(/\s\S*$/, ''), t = q.slice(-150).replace(/^\S*\s/, ''); q = h + ' … ' + t; }
  // 「다음의 판결들을 … 변경하기로 한다」 뒤에 번호를 붙여 나눠 적은 것은 판결마다 해당 항목을 씁니다
  const by = [];
  if (/^다음의 판결/.test(q)) for (const p of b.slice(b.indexOf(best[0]) + best[0].length).split('\n').map(one).filter(Boolean)) { if (!/^\d+\)/.test(p)) break; by.push([nos(p).filter(n => S.has(n)), p.replace(/^\d+\)\s*/, '').split(/\s*대법원 \d{4}\. /)[0] + ' … 판결']); }
  cases.push({ ...ref(x), o: [...S], q, s: issue(x, q), ...(by.length ? { by } : {}), ...(/^20(?:20다247190|23다302838)/.test(x.no) ? { x: '새 법리는 이 판결 선고일 이후의 통상임금 산정부터 적용되고, 선고 당시 법원에 계속 중이던 사건에는 소급 적용됩니다(같은 판결).' } : {}) });
}
cases.sort((a, b) => b.d.localeCompare(a.d));
for (const c of cases) { const u = cases.find(k => k.d > c.d && nos(c.f).some(n => k.o.includes(n))); if (u) c.up = u.c + ' ' + u.f + ' ' + u.k; }

// ---------- 상급심의 파기·취소 ----------
const order = x => { const m = /【\s*주\s*문\s*】\s*([^【]*)/.exec(x.t); return m ? m[1] : ''; };
const BROKE = k => new RegExp(k + '[^\\n]{0,200}?(?:파기|취소|변경)(?:한다|하고|하며|하여)');
const HI = BROKE('(?:원심\\s*판결|원판결)'), LO = BROKE('제\\s*[1１]\\s*심\\s*판결'), rev = {}, had = new Set();
const cite = s => { let o = one(s).replace(/\s*(?:\d\.|[가-하]\.)?\s*소송\s*(?:총)?비용.*$/, ''); return o.length > 280 ? o.slice(0, 280).replace(/\s\S*$/, '') + ' …' : o; };
for (const x of ROWS) {
  const j = order(x); if (!j) continue;
  const top = /^대법원/.test(x.c), hi = HI.test(j), lo = LO.test(j); if (!hi && !lo) continue;
  for (const h of ['원심판결', '제1심판결', '전심판결']) {
    const m = new RegExp('【\\s*' + h.split('').join('\\s*') + '\\s*】\\s*([^【]*)').exec(x.t); if (!m) continue;
    for (const n of nos(m[1].slice(0, 300))) for (const y of BY.get(n) || []) {
      if (y.id === x.id || y.g === x.g && y.d && x.d && y.d > x.d || /^대법원/.test(y.c)) continue;
      const a = court(y.c); if (!court(m[1]).includes(a.slice(0, 4)) && !court(m[1]).includes(a)) continue;
      const appeal = /고법/.test(a);
      if (h === '원심판결' ? !(hi || !top && lo) : h === '제1심판결' ? !lo : top ? !(appeal ? hi : lo) : !lo && !hi) continue;
      if (had.has(x.id + y.id)) continue; had.add(x.id + y.id);
      (rev[y.id] ??= []).push({ ...ref(x), q: cite(j), s: issue(x) });
    }
  }
}
for (const L of Object.values(rev)) for (const r of L) if (rev[r.i]) { const u = rev[r.i][0]; r.up = u.c + ' ' + u.f; }

// ---------- 법원이 취소한 중앙노동위원회 재심판정 ----------
const nlrc = [];
for (const x of ROWS) {
  const j = one(order(x)); if (!/중앙노동위원회/.test(j) || /^대법원/.test(x.c)) continue;
  for (const m of j.matchAll(/중앙노동위원회(?:위원장)?가(?:(?!중앙노동위원회).)*?(?:재심|구제|분리)[^.]*?(?:판정|결정)(?:(?!중앙노동위원회).)*?취소한다/g)) {
    // 2015부해176, 177/부노 26(병합) → 세 사건
    const k = [...m[0].matchAll(/(20\d\d)\s*(부해|부노|차별|공정|교섭|단위|단협|손해)\s*(\d+)((?:\s*호?\s*[,/·ㆍ]\s*(?:부해|부노|차별|공정|교섭|단위|단협|손해)?\s*\d+(?!\d|\.))*)/g)].flatMap(a => { let kd = a[2]; return [a[1] + kd + +a[3], ...[...a[4].matchAll(/(부해|부노|차별|공정|교섭|단위|단협|손해)?\s*(\d+)/g)].map(b => a[1] + (kd = b[1] || kd) + +b[2])]; }); if (!k.length) continue;
    const r = { ...ref(x), q: m[0].length > 280 ? m[0].slice(0, 280) + ' …' : m[0] + '.', s: issue(x) };
    if (rev[x.id]) r.up = rev[x.id][0].c + ' ' + rev[x.id][0].f;
    nlrc.push({ ...r, kind: r.k, k });
  }
}

// ---------- 행정해석 표 ----------
const IT = gun('interp/data.gz').items, key = s => String(s).replace(/[\s,.]/g, ''), sq = s => s.replace(/[\s『』「」｢｣]/g, ''), wrong = [];
const admin = JSON.parse(fs.readFileSync(new URL('./conflict.json', import.meta.url), 'utf8')).filter(a => {
  const from = IT.filter(x => x.no.split(/,\s*/).some(n => key(n) === key(a.k || a.n[0])) && (a.k || x.date === a.n[1])), book = !from.length && a.s;
  if (from.length) { for (const q of [a.q, a.q2]) if (q && !from.some(x => sq(x.title + x.text).includes(sq(q)))) { if (a.s) continue; wrong.push(a.n[0] + ': ' + q.slice(0, 40)); return false; } a.go = a.k || a.n[0]; return true; }
  if (!book) wrong.push(a.n[0] + ': 실린 해석을 찾지 못함'); return !!book;
});

// ---------- 규칙(판례 변경)과 목록 표시 ----------
const cautions = JSON.parse(fs.readFileSync(path.join(docs, 'guides/intent.json'), 'utf8')).cautions;
const out = { cases, rev, nlrc: nlrc.map(({ kind, ...n }) => ({ ...n, kd: kind })), admin, w: {}, mark: {} };
CF.use(out, cautions);
const RK = CF.court(); if (RK.length !== 5) { console.log('판례에 쓰는 규칙의 이름이 intent.json 과 다릅니다(conflict.js 의 COURT 를 고치세요)', RK); process.exitCode = 1; }
const stat = { 변경된판결: 0, 변경된판례인용: 0, 파기취소: 0, 규칙: 0, 표시: 0 };
for (const x of ROWS) {
  const w = CF.court().filter(k => x.d && x.d < cautions[k].before && CF.ruleHit(k, x.t, x.title)); if (w.length) out.w[x.id] = w;
  const L = CF.find({ set: x.g, id: x.id, court: x.c, no: x.no, date: x.d, title: x.title, text: x.t, w }); if (!L.length) continue;
  out.mark[x.id] = 1; stat.표시++;
  if (L.some(l => /이 판결이 전원/.test(l.t))) stat.변경된판결++; if (L.some(l => /인용함/.test(l.t))) stat.변경된판례인용++; if (L.some(l => /상급심/.test(l.t))) stat.파기취소++; if (L.some(l => l.soft)) stat.규칙++;
}
for (const k of ['over', 'old', 'nlrcBy']) delete out[k];
out.cau = cautions.map(c => c.id);      // w 의 번호가 가리키는 규칙 이름
const f = path.join(docs, 'conflict.gz'), body = JSON.stringify(out), same = fs.existsSync(f) && zlib.gunzipSync(fs.readFileSync(f)).toString() === body;
if (!same) fs.writeFileSync(f, zlib.gzipSync(body, { level: 9 }));
console.log('판례를 변경한 전원합의체 판결', cases.length, '변경된 판결', new Set(cases.flatMap(c => c.o)).size, '파기·취소·변경된 하급심', Object.keys(rev).length, '취소된 재심판정', nlrc.length, '행정해석 변경', admin.length);
if (unread.length) console.log('변경 문장이 있으나 넣지 않은 전원합의체 판결(읽어 보고 READ 에 넣을지 정하세요)', unread);
if (wrong.length) { console.log('인용 문장이 원문과 달라 뺀 행정해석', wrong); process.exitCode = 1; }
console.log('REPORT=' + JSON.stringify({ ...stat, wrote: !same, KB: Math.round(fs.statSync(f).size / 1000) }));
