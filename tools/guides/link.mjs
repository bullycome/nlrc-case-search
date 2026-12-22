// 자료 한 단위에 현행 조문 연결·개정 표시·주의 표시를 붙입니다. pack.mjs(자료 검색)와 ../interp/build.mjs(유권해석 검색)가 함께 씁니다.
import fs from 'node:fs';
import path from 'node:path';

export const sq = s => s.toLowerCase().replace(/[\s·ㆍ․･⋅∙‧‘’“”'"｢｣「」『』()（）\[\]<>〈〉《》,.…\-‐‑–—~]/g, '');
export const key = (n, s) => `${n}-${s || 0}`;

export function createLinker(docs, I) {
  const LAW = {};
  const law = id => LAW[id] ??= (() => {
    const d = JSON.parse(fs.readFileSync(path.join(docs, 'laws', id + '.json'), 'utf8')), m = {};
    for (const a of d.articles) {
      const ds = [...a.text.matchAll(/(?:개정|신설|전문개정|본조신설|삭제)\s?((?:\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.?,?\s?)+)/g)]
        .flatMap(x => [...x[1].matchAll(/(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})/g)]).map(x => `${x[1]}-${x[2].padStart(2, '0')}-${x[3].padStart(2, '0')}`);
      m[a.k] = { no: a.no, title: a.title, last: ds.sort().pop() || '' };
    }
    return { name: d.name, a: m };
  })();
  const flat = s => s.replace(/[\s·ㆍ․･]/g, '');
  const alias = Object.keys(I.lawAlias), byFlat = Object.fromEntries(alias.map(a => [flat(a), I.lawAlias[a]]));
  const nameRe = [...new Set(alias.map(flat))].sort((a, b) => b.length - a.length).join('|');
  const REF = new RegExp(`(?<![가-힣])[｢「『]?(${nameRe})[｣」』]?(시행령|시행규칙)?(?:\\([^)]{0,30}\\))?제(\\d+)조(?:의(\\d+))?`, 'g');
  function refs(text) {
    const out = new Map(), t = flat(text);
    for (const m of t.matchAll(REF)) {
      const id = m[2] ? byFlat[m[1] + m[2]] : byFlat[m[1]];
      if (!id) continue;
      const k = key(m[3], m[4]);
      if (law(id).a[k]) out.set(id + '|' + k, [id, k]);
    }
    return [...out.values()];
  }
  const CA = I.cautions.map((c, i) => ({ ...c, i, r: new RegExp(c.re), n: c.need && new RegExp(c.need) }));

  // u: { title, t }, date: 회시일(없으면 자료 날짜). u.a 인용 조문, u.v 전부개정 전 법령, u.w 주의 번호
  function annotate(u, date, docId) {
    if (date) {
      const keep = [], old = new Set();
      for (const [id, k] of refs(u.t)) {
        if (I.fullRevision[id] && date < I.fullRevision[id]) { old.add(id); continue; }  // 전부개정 전 조문 번호는 잇지 않습니다
        const last = law(id).a[k].last;
        keep.push(last > date ? [id, k, last] : [id, k]);
      }
      if (keep.length) u.a = keep.slice(0, 12);
      if (old.size) u.v = [...old];
    }
    const s = sq(u.title + '\n' + u.t);
    const hit = CA.filter(c => (date || c.only) && date < c.before && !(c.doc === docId) && (!c.only || [].concat(c.only).includes(docId)) && c.r.test(s) && (!c.n || c.n.test(s)));
    if (hit.length) u.w = hit.map(c => c.i);
    return u;
  }
  const table = ids => Object.fromEntries((ids || Object.keys(LAW)).map(id => [id, { name: law(id).name, a: Object.fromEntries(Object.entries(law(id).a).map(([k, v]) => [k, [v.no, v.title]])) }]));
  return { law, refs, annotate, table };
}
