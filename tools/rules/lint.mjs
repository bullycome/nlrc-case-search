// 취업규칙 검토결과 문구가 작성 지침(STYLE.md)에 맞는지 점검합니다.  node tools/rules/lint.mjs
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../../docs/' + f, import.meta.url), 'utf8');
const POLITE = /(?:니다|세요|시오|어요|아요)(?=[.'")\s]|$)/;
const PLAIN = /내보[내낼]|깎|잘라|옛 |빠져 있|못 미|모자라|주어야|(?<!영향을 )줄 수|쓸 수|써야|뺄 수|빼야|뺍|뺀다|나누어 쓰|나누어 쓸|바꿀 때|(?:^|\s)회사(?:가|는|의|에)/;
const END = /(?:함|임|됨|봄|둠|음|짐)(?:\([^)]*\))?\.$/;
let bad = 0, n = 0;
const say = (id, k, why, t) => { bad++; console.log(`${id} ${k}: ${why} | ${t.slice(0, 90)}`); };
for (const line of read('rules-check.js').split('\n')) {
  const id = /\{ id: '([^']+)'/.exec(line)?.[1], m = / t: (.*?), why: (.*), fix: ('[^']*')/.exec(line);
  if (!id || !m) continue;
  n++;
  ['제목', '이유', '고칠 방향'].forEach((k, i) => {
    const parts = m[i + 1].match(/'[^']*'/g).map((x) => x.slice(1, -1)), text = parts.join(''), own = text.replace(/「[^」]*」/g, '');
    if (POLITE.test(own)) say(id, k, '경어체', text);
    if (PLAIN.test(own)) say(id, k, '일상어 "' + PLAIN.exec(own)[0].trim() + '"', text);
    if (i === 0 && /\.$/.test(text)) say(id, k, '제목 끝 마침표', text);
    if (i > 0 && !END.test(text.trim())) say(id, k, '개조식 종결이 아님', text);
  });
}
for (const x of read('rules-model.js').matchAll(/"([^"]*(?:예시|반영|더한|모았)[^"]*)"\s*\]/g)) if (POLITE.test(x[1])) say('rules-model.js', '덧붙임', '경어체', x[1]);
console.log(`${n}개 기준 점검, 어긋난 곳 ${bad}개`);
process.exit(bad ? 1 : 0);
