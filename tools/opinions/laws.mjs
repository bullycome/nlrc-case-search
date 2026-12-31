// 「법인 의견서」의 노동조합법, 기간제/파견법, 기타 법령 목차(docs/opinions-laws.js)를 docs/laws 의 현행 법령에서 만듭니다.
// 사용법: node tools/opinions/laws.mjs   (docs/laws 의 세 법률이 바뀌면 다시 돌립니다. test.mjs 가 어긋남을 잡습니다)
import fs from 'node:fs'; import path from 'node:path';
const D = path.join(path.dirname(new URL(import.meta.url).pathname), '../../docs/');
const BOOKS = [
  { tab: '노동조합법', laws: [{ id: '000143L', abbr: '노동조합법', part: '노동조합법' }] },
  { tab: '기간제/파견법', laws: [{ id: '010356L', abbr: '기간제법', keep: ['제16조', '제17조'], part: '파트1 기간제법' }, { id: '000122L', abbr: '파견법', part: '파트2 파견법' }] }
];
// 보칙과 벌칙 장은 넣지 않습니다(노무사님 요청, 2027. 1. 1.). keep: 보칙 장에 있어도 남기는 조문(불리한 처우의 금지, 근로조건의 서면명시)
const DROP = /^제\d+장\s*(?:보칙|벌칙)$/;
// 기타 법령: 법률 하나가 목차 한 줄입니다(노무사님이 정한 이름과 순서). [목차 이름, 정식 명칭]
const REST = [['남녀고용평등법', '남녀고용평등과 일ㆍ가정 양립 지원에 관한 법률'], ['근로자참여법', '근로자참여 및 협력증진에 관한 법률'], ['근로자퇴직급여보장법', '근로자퇴직급여 보장법'], ['산업재해보상보험법', '산업재해보상보험법'], ['고용보험법', '고용보험법'], ['장애인고용법', '장애인고용촉진 및 직업재활법'], ['외국인고용법', '외국인근로자의 고용 등에 관한 법률'], ['채용절차법', '채용절차의 공정화에 관한 법률'],
  ['고령자고용법', '고용상 연령차별금지 및 고령자고용촉진에 관한 법률'], ['산업안전보건법', '산업안전보건법'], ['중대재해처벌법', '중대재해 처벌 등에 관한 법률'], ['공무원노조법', '공무원의 노동조합 설립 및 운영 등에 관한 법률'], ['교원노조법', '교원의 노동조합 설립 및 운영 등에 관한 법률'], ['국가인권위원회법', '국가인권위원회법'], ['개인정보보호법', '개인정보 보호법'], ['근로복지기본법', '근로복지기본법']];
export function build() {
  return BOOKS.map(b => ({ tab: b.tab, laws: b.laws.map(l => {
    const d = JSON.parse(fs.readFileSync(`${D}laws/${l.id}.json`, 'utf8')), ch = [];
    for (const a of d.articles) {
      const name = a.ch.replace(/\s*<[^>]*\d{4}[^>]*>/g, '').replace(/ > /g, ' ').trim(), gone = /^삭제/.test(a.text.trim()) && !a.title;
      if (DROP.test(name) && !(l.keep || []).includes(a.no)) continue;
      if (!ch.length || ch.at(-1).name !== name) ch.push({ name, items: [] });
      ch.at(-1).items.push([a.no, gone ? '삭제' : a.title]);
    }
    return { abbr: l.abbr, part: l.part, name: d.name, head: d.head, url: d.url, ch };
  }) }));
}
export const text = () => '// 「법인 의견서」 탭의 노동조합법, 기간제/파견법, 기타 법령 목차. tools/opinions/laws.mjs 가 docs/laws 의 현행 법령(국가법령정보센터)으로 만들었습니다(직접 고치지 않음).\nwindow.NLRC_OPLAWS = ' + JSON.stringify(build()).replace(/\{"name":"제/g, '\n{"name":"제') + ';\nwindow.NLRC_OPREST = ' + JSON.stringify(REST) + ';\n';
if (process.argv[1] && process.argv[1].endsWith('laws.mjs')) fs.writeFileSync(D + 'opinions-laws.js', text());
