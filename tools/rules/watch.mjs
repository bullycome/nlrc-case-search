// 법령이 바뀌었을 때 검토 기준에서 고쳐야 할 곳을 찾습니다(매일 새벽 3시 예약 작업이 씁니다).
//   node tools/rules/watch.mjs          지난번에 맞춘 조문(watched.json)과 지금의 docs/laws 를 견줘 달라진 조문과 시행 예정 개정을 보여 줍니다. 달라진 조문이 있으면 종료 코드 1
//   node tools/rules/watch.mjs --save   기준을 다 고친 뒤, 지금 조문을 새 기준점으로 남깁니다
// 검토 기준이 근거로 드는 법령(rules-check.js 의 LAW)은 근거로 들지 않은 조문까지 모두 봅니다. 새로 생긴 조문도 취업규칙에 적을 사항일 수 있기 때문입니다.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url), C = require('../../docs/rules-check.js');
const at = (p) => new URL(p, import.meta.url), read = (p) => readFileSync(at(p), 'utf8'), json = (p) => JSON.parse(read(p));
const FILE = './watched.json', SRC = ['../../docs/rules-check.js', '../../docs/rules-draft.js', '../../docs/rules-model.js', './elements.mjs'];

// 조문마다 어느 파일의 어느 줄이 근거로 드는지
const used = {};
for (const f of SRC) read(f).split('\n').forEach((line, i) => { for (const m of line.matchAll(/'([가-힣]+ \d+-\d+)'/g)) if (C.LAW[m[1].split(' ')[0]]) { const u = used[m[1]] ||= []; const w = f.replace(/^.*\//, '') + ':' + (i + 1); if (!u.includes(w)) u.push(w); } });

// 띄어쓰기, 가운뎃점의 글자 모양(· ㆍ ‧), 따옴표 모양, <개정 …> 표시는 바뀌어도 내용이 같으므로 보지 않습니다
const hash = (s) => createHash('sha256').update(s.replace(/<(?:개정|신설|전문개정|제목개정)[^>]*>|\[(?:제목|전문)개정[^\]]*\]/g, '').replace(/[ㆍ‧･∙]/g, '·').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s/g, '')).digest('hex').slice(0, 16);
const now = {};
for (const [k, id] of Object.entries(C.LAW)) {
  const l = json(`../../docs/laws/${id}.json`), a = {};
  if (!l.articles?.length) throw new Error(`${l.name}: 조문이 없습니다`);
  for (const x of l.articles) { const key = `${k} ${x.k}`; a[x.k] = used[key] ? { h: hash(x.title + x.text), text: x.text } : { h: hash(x.title + x.text) }; }
  now[k] = { name: l.name, efYd: l.efYd, ancNo: l.ancNo, articles: a };
}
if (process.argv.includes('--save')) {
  writeFileSync(at(FILE), JSON.stringify(now, null, 1) + '\n');
  console.log(`기준점 저장: 법령 ${Object.keys(now).length}개, 근거로 드는 조문 ${Object.keys(used).length}개`);
  process.exit(0);
}

const old = json(FILE), idx = json('../../docs/laws/index.json');
const plain = (s) => s.replace(/[\u0001-\u0004]/g, '');
const text = (k, a) => json(`../../docs/laws/${C.LAW[k]}.json`).articles.find((x) => x.k === a)?.text;
let hit = 0, other = 0;
console.log(`법령 확인 시각 ${idx.checkedAt}, 검토 기준일 ${C.basis}`);
for (const [k, n] of Object.entries(now)) {
  const o = old[k] || { articles: {} };
  if (o.efYd !== n.efYd || o.ancNo !== n.ancNo) console.log(`\n[개정] ${n.name}: 시행 ${o.efYd} 제${o.ancNo}호 → 시행 ${n.efYd} 제${n.ancNo}호`);
  for (const a of new Set([...Object.keys(o.articles), ...Object.keys(n.articles)])) {
    const x = o.articles[a], y = n.articles[a], key = `${k} ${a}`;
    if (x && y && x.h === y.h) continue;
    const kind = !x ? '신설' : !y ? '없어짐' : '바뀜';
    if (used[key]) { hit++; console.log(`\n★ 근거 조문 ${kind}: ${C.lawOf(key).label} | ${used[key].join(', ')}\n  전: ${x?.text ?? '(없음)'}\n  후: ${y?.text ?? '(없음)'}`); }
    else { other++; console.log(`\n· 그 밖의 조문 ${kind}: ${C.lawOf(key).label}\n  후: ${text(k, a) ?? '(없음)'}`); }
  }
}
// 공포되었으나 아직 시행 전인 개정. 시행일이 되면 위에서 걸립니다
const kOf = Object.fromEntries(Object.entries(C.LAW).map(([k, id]) => [id, k])), today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
for (const c of json('../../docs/laws/changes.json').items.filter((c) => kOf[c.lawId] && c.efDate > today).sort((a, b) => (a.efDate < b.efDate ? -1 : 1))) {
  // 대비표의 줄을 조문별로 묶고, 조문별 시행일이 달라 이미 시행 중인 것(지금 조문에 새 문구가 다 있음)은 뺍니다
  const by = {}; let cur = '';
  for (const r of c.rows) {
    const m = /^\s*제(\d+)조(?:의(\d+))?/.exec(plain(r[1])) || /^\s*제(\d+)조(?:의(\d+))?/.exec(plain(r[0]));
    if (m) cur = `${m[1]}-${m[2] || 0}`;
    if (cur && plain(r[0]) !== plain(r[1]) && !/\((?:현행과 같음)\)/.test(r[1])) (by[cur] ||= []).push(r);
  }
  const bare = (s) => plain(s).replace(/^\s*제\d+조(?:의\d+)?\([^)]*\)/, '').replace(/<[^>]*>|\s/g, '');
  const arts = Object.keys(by).filter((a) => { const t = bare(text(kOf[c.lawId], a) || ''); return !by[a].every((r) => bare(r[1]) && t.includes(bare(r[1]))); });
  console.log(`\n[시행 예정 ${c.efDate}] ${c.name} ${c.no}: ${arts.map((a) => { const key = `${kOf[c.lawId]} ${a}`; return (used[key] ? '★' : '') + C.lawOf(key).label.replace(/^.* 제/, '제'); }).join(', ') || '남은 조문 없음'}`);
}
// 「2027년부터」처럼 때를 적은 문구는 그때가 되면 현재형으로 고칩니다
const year = +today.slice(0, 4);
for (const f of SRC.slice(0, 3)) read(f).split('\n').forEach((line, i) => { for (const m of line.matchAll(/(20\d\d)년(?: ?\d+월)?(?: ?\d+일)?부터[^.'"]{0,40}/g)) if (+m[1] >= year) console.log(`\n[때를 적은 문구] ${f.replace(/^.*\//, '')}:${i + 1} ${m[0]}`); });
console.log(`\n달라진 조문: 근거로 드는 조문 ${hit}개, 그 밖의 조문 ${other}개`);
process.exit(hit + other ? 1 : 0);
