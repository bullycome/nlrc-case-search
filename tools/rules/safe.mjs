// 취업규칙 검토가 문제없는 원문을 건드리지 않는지 점검합니다(STYLE.md 「지적의 원칙」).  node tools/rules/safe.mjs
import { createRequire } from 'node:module';
import { FINE, HIT } from './cases.mjs';
const require = createRequire(import.meta.url), C = require('../../docs/rules-check.js'), D = require('../../docs/rules-draft.js');
const PAD = '제1조(목적) 이 규칙은 근로조건을 정함을 목적으로 한다.\n제2조(복장) 단정히 한다.\n제3조(친절) 친절히 한다.\n제4조(청소) 청결히 한다.\n제5조(비품) 아껴 쓴다.\n';
const review = (t, b) => C.review([`${PAD}제6조(${t}) ${b}`]);
const base = new Set(review('기타', '기타 사항은 따로 정한다.').find.map((f) => f.id));
// 규정이 빠졌다는 지적은 원문을 두고 문구를 더하기만 하므로, 짧은 시험 문구에서는 세지 않습니다
const OMIT = ['명세서', 'IRP', '노동절없음', '서면통지', '감급한도', '배우자유산', '공휴일없음'];
const found = (r) => r.find.filter((f) => !base.has(f.id));
const lines = (r) => D.build(r).fix.filter((f) => /제6조/.test(f.at)).flatMap((f) => f.lines.filter((l) => l.o).map((l) => ({ ...l, f })));
// 원문의 글자가 차례대로 모두 남아 있는지(더하기만 했는지)
const kept = (o, t) => { let j = -1; return [...o.replace(/\s/g, '')].every((ch) => (j = t.indexOf(ch, j + 1)) >= 0); };
let bad = 0;
const say = (...a) => { bad++; console.log(...a); };

// 1. 문제없는 문구는 걸리지 않습니다
for (const [t, b] of FINE) for (const f of found(review(t, b))) if (!OMIT.includes(f.id)) say('잘못 걸림', f.id, '|', t, '|', (f.q || '').slice(0, 90));
// 2. 걸려야 할 문구는 걸립니다
for (const [id, t, b] of HIT) { const ids = found(review(t, b)).map((f) => f.id); if (id ? !ids.includes(id) : ids.some((x) => !OMIT.includes(x))) say(id ? '못 찾음' : '잘못 걸림', id || ids.join(), '|', b.slice(0, 60)); }
// 3. 확인 필요(Q)만 있는 조문은 원문을 지우거나 바꾸지 않습니다
for (const [, t, b] of HIT) for (const l of lines(review(t, b))) if (l.f.finds.every((x) => x.lv === 'Q') && !kept(l.o, l.t)) say('확인 필요인데 원문이 바뀜', l.f.finds.map((x) => x.id).join(), '|', l.o.slice(0, 60), '=>', l.t.slice(0, 60));
// 4. 지적된 문장의 앞뒤 문장은 그대로 남습니다. 폐지된 해고예고 예외는 호 전체를 현행 조문으로 바꾸므로 뺍니다
const A = '만 50세 이상인 사원은 5일마다 1회 비품을 살핀다', Z = '무급 봉사자는 3일 안에 총무부에 알린다';
for (const [id, t, b] of HIT) {
  if (id === '예고예외') continue;
  const body = b.split('\n').map((x) => x.replace(/^((?:[①-⑮]|\d+\.|[가-하]\.)\s*)?(.*?)\.?\s*$/, (m, k, s) => `${k || ''}${A}. ${s}. ${Z}.`)).join('\n');
  for (const l of lines(review(t, body))) if (l.o.includes(A) && !(l.t.includes(A) && l.t.includes(Z))) say('다른 문장이 지워짐', id, '|', l.t.slice(0, 90));
}
console.log(`문제없는 문구 ${FINE.length}개, 걸려야 할 문구 ${HIT.length}개 점검, 어긋난 곳 ${bad}개`);
process.exit(bad ? 1 : 0);
