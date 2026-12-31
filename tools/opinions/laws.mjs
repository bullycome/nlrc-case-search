// 「의견서 찾기」의 노동조합법, 기간제/파견법 목차(docs/opinions-laws.js)를 docs/laws 의 현행 법령에서 만듭니다.
// 사용법: node tools/opinions/laws.mjs   (docs/laws 의 세 법률이 바뀌면 다시 돌립니다. test.mjs 가 어긋남을 잡습니다)
import fs from 'node:fs'; import path from 'node:path';
const D = path.join(path.dirname(new URL(import.meta.url).pathname), '../../docs/');
const BOOKS = [
  { tab: '노동조합법', laws: [{ id: '000143L', abbr: '노동조합법', part: '노동조합법' }] },
  { tab: '기간제/파견법', laws: [{ id: '010356L', abbr: '기간제법', part: '파트1 기간제법' }, { id: '000122L', abbr: '파견법', part: '파트2 파견법' }] }
];
export function build() {
  return BOOKS.map(b => ({ tab: b.tab, laws: b.laws.map(l => {
    const d = JSON.parse(fs.readFileSync(`${D}laws/${l.id}.json`, 'utf8')), ch = [];
    for (const a of d.articles) {
      const name = a.ch.replace(/\s*<[^>]*\d{4}[^>]*>/g, '').replace(/ > /g, ' ').trim(), gone = /^삭제/.test(a.text.trim()) && !a.title;
      if (!ch.length || ch.at(-1).name !== name) ch.push({ name, items: [] });
      ch.at(-1).items.push([a.no, gone ? '삭제' : a.title]);
    }
    return { abbr: l.abbr, part: l.part, name: d.name, head: d.head, url: d.url, ch };
  }) }));
}
export const text = () => '// 「의견서 찾기」 탭의 노동조합법, 기간제/파견법 목차. tools/opinions/laws.mjs 가 docs/laws 의 현행 법령(국가법령정보센터)으로 만들었습니다(직접 고치지 않음).\nwindow.NLRC_OPLAWS = ' + JSON.stringify(build()).replace(/\{"name":"제/g, '\n{"name":"제') + ';\n';
if (process.argv[1] && process.argv[1].endsWith('laws.mjs')) fs.writeFileSync(D + 'opinions-laws.js', text());
