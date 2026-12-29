// 국가법령정보센터에 새로 올라온 노동 판례를 매일 확인해 docs/prec 에 더합니다(노무사님 요청, 매일 02시경).
//   NODE_USE_ENV_PROXY=1 node tools/interp/prec-daily.mjs <묶음 폴더> <작업 폴더> [docs 폴더]
//   묶음 폴더: 지금까지 받은 원문(law_*.tar.xz, sanjae_*.tar.xz, sanjae_dates.tsv.xz). 새로 받은 원문도 law_추가_<날짜>.tar.xz 로 여기에 더합니다.
// 하는 일
//   1. 노동관계법령(docs/laws/index.json 가운데 아래 GROUPS)마다 판례 목록을 모두 읽어 지난번 목록(law_ids.tsv.gz)과 견줍니다. 새 판례는 선고일순 목록의 어디에나 끼어들 수 있어 앞쪽만 보지 않습니다.
//   2. 새 판례도, 참조법령이 늘어난 판례도 없으면 확인 시각만 적고 끝냅니다.
//   3. 있으면 원문을 받아 묶어 두고, 전체 원문으로 cases.mjs 를 돌려 새 건만 뒤에 붙인 뒤 conflict.mjs(주의 표시)를 돌립니다.
// 목록에 없어진 판례는 지우지 않고 REPORT 의 gone 에만 적습니다. 목록이나 원문을 다 받지 못하면 아무것도 바꾸지 않고 종료 코드 1로 끝냅니다. 마지막 줄 REPORT=JSON 이 결과입니다.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

const [store, work, docs = 'docs'] = process.argv.slice(2);
if (!store || !work) { console.error('쓰는 법: node tools/interp/prec-daily.mjs <묶음 폴더> <작업 폴더> [docs]'); process.exit(1); }
const HERE = path.dirname(fileURLToPath(import.meta.url)), KNOWN = path.join(HERE, 'law_ids.tsv.gz'), run = promisify(execFile);
const BASE = 'https://www.law.go.kr/LSW/', LANES = 6, ROWS = 150;
const now = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00', sleep = ms => new Promise(r => setTimeout(r, ms));
const stop = (why, more) => { console.log('REPORT=' + JSON.stringify({ ok: false, why, ...more })); process.exit(1); };

async function get(u, ok) {
  let last;
  for (let i = 0; i < 10; i++) {
    try {
      const r = await fetch(BASE + u, { signal: AbortSignal.timeout(30000) }), t = await r.text();
      if (r.ok && t.includes('</html>') && !t.includes('오류페이지') && ok(t)) return t;
      last = new Error(`HTTP ${r.status} 내용이 다름 ${u}`);
    } catch (e) { last = new Error(e.message + ' ' + u); }
    await sleep(600 * (i + 1));
  }
  throw last;
}
async function pool(list, fn) {
  let i = 0; const bad = [];
  await Promise.all(Array.from({ length: LANES }, async () => { while (i < list.length) { const x = list[i++]; try { await fn(x); } catch (e) { bad.push(e.message); } } }));
  return bad;
}

// ---------- 1. 목록 ----------
const known = new Map(zlib.gunzipSync(fs.readFileSync(KNOWN)).toString('utf8').split('\n').filter(Boolean).map(l => l.split('\t')).map(([id, t]) => [id, t.split('|')]));
// 법령검색에는 협동조합법·영유아보육법처럼 노동 판례와 거리가 먼 법령도 있어 노동관계법령 묶음만 씁니다. 다른 묶음은 REPORT 의 skipped 에 적습니다.
const GROUPS = ['개별적 근로관계', '집단적 노사관계', '산업안전·재해보상', '고용·사회보험', '기타'];
const groups = JSON.parse(fs.readFileSync(path.join(docs, 'laws/index.json'), 'utf8')).groups, skipped = groups.filter(g => !GROUPS.includes(g.group)).map(g => g.group);
const names = groups.filter(g => GROUPS.includes(g.group)).flatMap(g => g.laws.map(l => l.name));
if (names.length < 29) stop('법령 목록이 줄었습니다', { names });
const by = {}, total = {}, pages = [], read = {};
const page = async (n, p) => {
  const t = await get(`precSc.do?menuId=7&subMenuId=47&tabMenuId=213&outmax=${ROWS}&pg=${p}&lsBasicDts=${encodeURIComponent(n)}`, t => /총 <span>[\d,]+/.test(t));
  const all = +/총 <span>([\d,]+)/.exec(t)[1].replace(/,/g, '');
  for (const m of t.matchAll(/precView\('(\d+)'/g)) { (by[m[1]] ??= new Set()).add(n); (read[n] ??= new Set()).add(m[1]); }
  return all;
};
let bad = await pool([...names], async n => { total[n] = await page(n, 1); for (let p = 2; p <= Math.ceil(total[n] / ROWS); p++) pages.push([n, p]); });
bad.push(...await pool(pages, ([n, p]) => page(n, p)));
const short = names.filter(n => (read[n]?.size || 0) !== total[n]).map(n => `${n} ${total[n]}건 중 ${read[n]?.size || 0}건`);
if (bad.length || short.length) stop('목록을 다 읽지 못했습니다', { bad: bad.slice(0, 5), short });
const checkedAt = now(), ids = Object.keys(by);
const fresh = ids.filter(i => !known.has(i)), gone = [...known.keys()].filter(i => !by[i]);
const more = ids.filter(i => known.has(i) && [...by[i]].some(n => !known.get(i).includes(n)));
console.log('법령', names.length, '목록', ids.length, '지난번', known.size, '새 판례', fresh.length, '참조법령이 늘어난 것', more.length, '목록에서 없어진 것', gone.length);

if (fresh.length > 150) stop('새 판례가 너무 많습니다. 법령 목록이 바뀌었는지 먼저 확인합니다', { fresh: fresh.length, checkedAt });

const ST = path.join(docs, 'prec/status.json'), status = () => JSON.parse(fs.readFileSync(ST, 'utf8')), was = status();
const base = { ok: true, checkedAt, listed: ids.length, fresh: fresh.length, moreLaws: more.length, gone: gone.slice(0, 20), skipped };
if (!fresh.length && !more.length) {
  was.p.checkedAt = checkedAt;
  fs.writeFileSync(ST, JSON.stringify(was, null, 1) + '\n');
  console.log('REPORT=' + JSON.stringify({ ...base, added: [] }));
  process.exit(0);
}

// ---------- 2. 원문 ----------
fs.rmSync(work, { recursive: true, force: true });
const raw = path.join(work, 'raw'), LAW = path.join(raw, 'law'), NEW = path.join(work, 'new/law');
for (const d of [LAW, path.join(raw, 'sanjae'), NEW, path.join(work, 'x')]) fs.mkdirSync(d, { recursive: true });
// 묶음을 풉니다. 안쪽 폴더 이름은 묶음마다 다릅니다(law_view, sanjae_view, law)
await Promise.all(fs.readdirSync(store).filter(f => /^(law|sanjae)_.*\.tar\.xz$/.test(f)).map(async f => {
  const to = path.join(work, 'x', f); fs.mkdirSync(to);
  await run('tar', ['xJf', path.join(store, f), '-C', to]);
  for (const d of fs.readdirSync(to)) {
    const s = path.join(to, d);
    if (fs.statSync(s).isDirectory()) for (const h of fs.readdirSync(s)) fs.renameSync(path.join(s, h), path.join(raw, f.split('_')[0], h));
    else if (d === 'sanjae_ids.tsv') fs.renameSync(s, path.join(raw, d));
  }
}));
fs.writeFileSync(path.join(raw, 'sanjae_dates.tsv'), execFileSync('xz', ['-dc', path.join(store, 'sanjae_dates.tsv.xz')], { maxBuffer: 1e8 }));
// 지난번 목록에 있는데 묶음에 원문이 없는 것도 다시 받습니다
const todo = [...new Set([...fresh, ...known.keys()])].filter(i => !fs.existsSync(path.join(LAW, i + '.html')));
bad = await pool(todo, async i => {
  const h = await get('precInfoP.do?mode=0&precSeq=' + i, t => t.includes('id="conTop"'));
  fs.writeFileSync(path.join(LAW, i + '.html'), h); fs.writeFileSync(path.join(NEW, i + '.html'), h);
});
if (bad.length) stop('원문을 다 받지 못했습니다', { bad: bad.slice(0, 5) });
if (todo.length) {
  const f = `law_추가_${checkedAt.slice(0, 16).replace(/\D/g, '')}.tar.xz`;
  execFileSync('tar', ['cJf', path.join(work, f), '-C', path.join(work, 'new'), 'law']);
  fs.copyFileSync(path.join(work, f), path.join(store, f));
}
for (const i of ids) known.set(i, [...new Set([...(known.get(i) || []), ...by[i]])]);
const tsv = [...known].map(([i, t]) => i + '\t' + t.join('|')).join('\n') + '\n';
fs.writeFileSync(path.join(raw, 'law_ids.tsv'), tsv);

// ---------- 3. 만들기 ----------
const out = execFileSync('node', [path.join(HERE, 'cases.mjs'), raw, docs], { maxBuffer: 1e8 }).toString(), R = JSON.parse(/REPORT=(.*)/.exec(out)[1]);
const unread = /읽지 못한 것[^\[]*(\[[\s\S]*?\n?\])/.exec(out)?.[1].match(/'law [^']*'/g) || [];
const st = status();
st.p.checkedAt = checkedAt; st.s.checkedAt = was.s.checkedAt;      // 산재판례는 근로복지공단까지 본 시각을 그대로 둡니다
fs.writeFileSync(ST, JSON.stringify(st, null, 1) + '\n');
fs.writeFileSync(KNOWN, zlib.gzipSync(tsv, { level: 9 }));
let caution = 'ok';
try { execFileSync('node', [path.join(HERE, 'conflict.mjs'), docs], { maxBuffer: 1e8 }); } catch (e) { caution = String(e.stdout || e.message).slice(-1500); }      // 읽지 않은 판례 변경이 있으면 종료 코드 1
console.log('REPORT=' + JSON.stringify({ ...base, added: R.p.added, addedSanjae: R.s.added, count: { p: R.p.count, s: R.s.count }, unread, caution }));
