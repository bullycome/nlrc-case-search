// 제목 칸에 사실관계·조문·질의 전체가 함께 적힌 해석은 제목 부분만 제목으로 씁니다(노무사님 요청).
// titles.json { 일련번호: { from: 원문 제목 앞 40자, to: 쓸 제목 } }: 사람이 읽고 정한 것. to 는 원문의 말을 그대로 쓰고, 질의가 더 이어지면 「등」을 붙입니다. 원문 제목이 바뀌면 쓰지 않습니다.
// 떼어 낸 내용이 본문에 없으면 본문 맨 앞 【원문 제목】에 원문 제목 전체를 남깁니다.
import fs from 'node:fs';

const T = JSON.parse(fs.readFileSync(new URL('./titles.json', import.meta.url), 'utf8'));
const sq = s => s.replace(/[^0-9A-Za-z가-힣]/g, '');

function short(x) {
  const t = T[x.id];
  if (t && x.title.startsWith(t.from)) return t.to;
  const m = /요\s?점\s+(\S.{5,120})$/.exec(x.title) || /^(.{8,120}?)\s*[(\[【<]\s?사실\s?관계\s?[)\]】>]/.exec(x.title);      // 새로 들어오는 해석
  return m ? m[1] : x.title;
}
function kept(title, text) {
  const a = sq(title), b = sq(text), n = Math.ceil(a.length / 15);
  let hit = 0;
  for (let i = 0; i < n; i++) if (b.includes(a.slice(i * 15, i * 15 + 15))) hit++;
  return hit >= n * .8;
}
const lines = t => t.replace(/\s+(?=[○●]\s|[▒⇒※]|[①-⑳]|- |-\d{4}|\((?:사실\s?관계)|\[사실관계|【|질의\d\)|요점 )/g, '\n').replace(/\n-(?=\d)/g, '\n- ');
export function retitle(items) {
  const out = [];
  for (const x of items) {
    const to = short(x); if (to === x.title) continue;
    if (sq(x.title).length > sq(to).length + 3 && !kept(x.title, x.text)) x.text = '【원문 제목】\n' + lines(x.title) + '\n\n' + x.text;
    out.push(x.id); x.title = to;
  }
  return out;
}
