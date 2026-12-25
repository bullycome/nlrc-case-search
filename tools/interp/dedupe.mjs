// 번호가 같은 행정해석 가운데 내용까지 같은 것을 하나로 모읍니다(노무사님 요청). build.mjs 가 부르고, 따로 돌릴 수도 있습니다.
//   node tools/interp/dedupe.mjs [docs 폴더] [--dry]
// 지우는 기준: 회시번호가 같고, 회시일이 같거나 31일 이내이거나 한쪽에 없고(글이 양쪽 다 같으면 날짜를 따지지 않음), 한쪽 글이 다른 쪽에 모두 들어 있는 것.
//   짧은 쪽에만 있는 문장이 있거나, 있다·없다가 엇갈리는 곳이 있으면 둘 다 둡니다(KEEP·SAME 은 사람이 읽고 정한 것).
// 법제처 해석례는 같은 날 같은 답을 여러 번호로 낸 것이 있어, 글이 똑같으면 법제처·고용노동부가 뒤에 인용한 번호(main), 없으면 가장 앞선 번호의 것만 둡니다.
// 남기는 쪽에 n: [뺀 것의 다른 번호, …] (그 번호로도 검색됨)과 d: [[실린 자료, 회시일이 다르면 그 날짜], …] 를 적어 「원문출처」에 보입니다.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const RULE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dedupe.json');
const key = s => s.replace(/[^가-힣A-Za-z\d]/g, '');
const plain = t => key(t.replace(/【[^】]*】|<(?:질의|답변|회시|회답)>|\[(?:질의|회시|답변|회답)\]/g, '').trim().replace(/\(?\s*끝\.?\s*$/, ''));
const nos = x => (x.no || '').split(/,\s*/).map(key).filter(n => /\d/.test(n));
const grams = s => { const o = new Set(); for (let i = 0; i + 4 <= s.length; i++) o.add(s.slice(i, i + 4)); return o; };
const day = d => Date.parse((d + '-01').slice(0, 10));

// 서로 다른 토막들 [a에만, b에만, 앞뒤 글]. 가장 긴 공통 토막을 찾고 그 양옆을 다시 견줍니다.
export function diff(a, b) {
  const cuts = [], stack = [[0, a.length, 0, b.length]], pos = new Map();
  for (let j = 0; j < b.length; j++) { const l = pos.get(b[j]); l ? l.push(j) : pos.set(b[j], [j]); }
  while (stack.length) {
    const [a0, a1, b0, b1] = stack.pop(); let best = [0, 0, 0], run = new Map();
    for (let i = a0; i < a1; i++) {
      const next = new Map();
      for (const j of pos.get(a[i]) || []) { if (j < b0) continue; if (j >= b1) break; const k = (run.get(j - 1) || 0) + 1; next.set(j, k); if (k > best[0]) best = [k, i - k + 1, j - k + 1]; }
      run = next;
    }
    const [n, i, j] = best;
    if (n < 2) { if (a1 > a0 || b1 > b0) cuts.push([a.slice(a0, a1), b.slice(b0, b1), a.slice(Math.max(0, a0 - 12), a0), a.slice(a1, a1 + 12), a0]); continue; }
    stack.push([a0, i, b0, j], [i + n, a1, j + n, b1]);
  }
  return cuts.sort((x, y) => x[4] - y[4]);
}
// 뜻이 갈릴 수 있는 차이: 부정하는 말이 한쪽에만 있거나, 결론을 적은 말이 서로 다른 것
const NEG = /없|않|아니|못|불가|무효|위법|부당|제외|불필요|곤란|어렵/g;
const turns = c => { if (Math.abs(c[0].length - c[1].length) > 25) return false; const f = s => (s.match(NEG) || []).length % 2; return f(c[0]) !== f(c[1]); };
// 순서만 바뀐 문장인가(그 토막이 상대 글의 다른 곳에 있음)
const moved = (s, B) => { const g = [...grams(s)]; return g.filter(x => B.has(x)).length >= g.length * .8; };
const LONG = 25;      // 이보다 긴 토막이 한쪽에만 있으면 그쪽에만 있는 내용으로 봅니다

export function dedupe(items) {
  const R = fs.existsSync(RULE) ? JSON.parse(fs.readFileSync(RULE, 'utf8')) : { keep: [], same: [] };
  const pk = (a, b) => [a, b].sort().join(' = '), KEEP = new Set(R.keep.map(k => pk(...k))), SAME = new Set(R.same.map(k => pk(...k)));
  const by = new Map(), T = new Map(), G = new Map(), df = new Map();
  for (const x of items) { T.set(x, plain(x.text)); if ('mguk'.includes(x.s)) for (const n of nos(x)) by.set(n, [...(by.get(n) || []), x]); }
  for (const l of by.values()) if (l.length > 1) for (const x of l) if (!G.has(x)) G.set(x, grams(T.get(x)));
  for (const x of items) for (const g of G.get(x) || grams(T.get(x))) df.set(g, (df.get(g) || 0) + 1);
  // 글자가 깨진 정도: 다른 어느 글에도 나오지 않는 네 글자 토막 수
  const odd = x => [...G.get(x)].filter(g => df.get(g) === 1).length, year = x => +((String(x.src || '').match(/(?:19|20)\d\d/g) || ['0']).sort().pop());
  const gone = new Map(), log = [], ask = [];
  const seen = new Set();
  const drop = (d, k, c) => { gone.set(d, k); log.push([d, k, c]); };
  const judge = (d, k) => {      // d 의 글이 k 에 모두 들어 있는가. 0 아님, 1 들어 있음, 2 서로 같음
    const A = G.get(d), B = G.get(k); if (!A.size || !B.size) return [0];
    let n = 0; for (const g of A) if (B.has(g)) n++;
    if (n / A.size < .35) return [0];
    const c = diff(T.get(d), T.get(k)), only = c.reduce((s, x) => s + (x[0].length >= LONG && moved(x[0], B) ? 0 : x[0].length), 0), hit = 1 - only / T.get(d).length;
    if (hit < .85) return [0, c, hit, hit > .6 ? '많이 다름' : ''];
    const mine = c.some(x => x[0].length - x[1].length >= LONG && !moved(x[0], B)), more = c.some(x => x[1].length - x[0].length >= LONG);
    const same = !mine && !more && T.get(d).length / T.get(k).length > .85, near = !d.date || !k.date || Math.abs(day(d.date) - day(k.date)) <= 31 * 864e5;
    const id = pk(d.id, k.id);
    if (KEEP.has(id)) return [0, c, hit];
    if (SAME.has(id)) return [same ? 2 : 1, c, hit];
    if (!near && !(same && hit > .93)) return [0, c, hit, '날짜'];
    if (mine) return [0, c, hit, '한쪽에만 있는 문장'];
    if (c.some(turns)) return [0, c, hit, '있다·없다'];
    return [same ? 2 : 1, c, hit];
  };
  for (const l of by.values()) {
    if (l.length < 2) continue;
    const kept = [];
    for (const d of [...l].sort((a, b) => T.get(b).length - T.get(a).length)) {
      if (gone.has(d)) continue;
      let put = true;
      for (let i = 0; i < kept.length; i++) {
        const k = kept[i]; if (gone.has(k)) continue;
        const [r, c, hit, why] = judge(d, k);
        if (why && !seen.has(pk(d.id, k.id))) { seen.add(pk(d.id, k.id)); ask.push([why, hit, d, k, c]); }
        if (!r) continue;
        // 폐기 표시가 있는 것, 날짜가 있는 것, 글이 덜 깨진 것, 새 책의 것 순으로 남깁니다
        const f = x => [/^<폐기>/.test(x.title) ? 1 : 0, x.date ? 1 : 0], [a, b] = [f(d), f(k)], o = odd(k) - odd(d);
        const swap = a[0] !== b[0] ? a[0] > b[0] : r === 2 && (a[1] !== b[1] ? a[1] > b[1] : Math.abs(o) > 12 ? o > 0 : year(d) > year(k));
        if (swap) { drop(k, d, c); kept[i] = d; } else drop(d, k, c);
        put = false; break;
      }
      if (put) kept.push(d);
    }
  }
  const same = new Map(), order = x => (R.main || []).includes(x.no) ? '' : x.no;
  for (const x of items) if (x.s === 'e') { const k = x.date + key(x.text); same.set(k, [...(same.get(k) || []), x]); }
  for (const l of same.values()) { const [k, ...rest] = l.sort((a, b) => order(a) < order(b) ? -1 : 1); for (const d of rest) drop(d, k, []); }
  const root = x => { while (gone.has(x)) x = gone.get(x); return x; };
  for (const d of gone.keys()) {
    const k = root(d);
    if (d.s === 'e') { k.n = [...(k.n || []), d.no, ...(d.n || [])].sort(); continue; }
    const L = k.d || (k.d = []);
    for (const s of [[d.src || '고용노동부 질의회시', d.date !== k.date && d.date || ''], ...(d.d || [])]) { const e = s[1] ? s : [s[0]]; if ((e[0] !== k.src || e[1]) && !L.some(q => q[0] === e[0] && q[1] === e[1])) L.push(e); }
    delete d.d; if (!L.length) delete k.d;
  }
  return { items: items.filter(x => !gone.has(x)), gone: [...gone.keys()].map(d => [d, root(d)]), log, ask };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), dry = a.includes('--dry'), f = path.join(a.find(x => x[0] !== '-') || 'docs', 'interp/data.gz');
  const D = JSON.parse(zlib.gunzipSync(fs.readFileSync(f))), n = D.items.length, r = dedupe(D.items);
  D.items = r.items; console.log(`${n}건 → ${r.items.length}건, 겹쳐서 뺀 것 ${r.gone.length}건, 사람이 읽을 것 ${r.ask.length}쌍`);
  if (!dry) fs.writeFileSync(f, zlib.gzipSync(JSON.stringify(D), { level: 9 }));
}
