// 의견서 읽기 시험(지어낸 의견서만 씁니다): node tools/opinions/test.mjs
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import assert from 'node:assert/strict';
const D = path.join(path.dirname(new URL(import.meta.url).pathname), '../../docs/');
const w = {}; vm.createContext(w); w.window = w;
for (const f of ['opinions-toc.js', 'opinions-read.js']) vm.runInContext(fs.readFileSync(D + f, 'utf8'), w);
const R = w.NLRC_OPREAD, ids = new Set(w.NLRC_OPTOC.flatMap(c => c.items.map(t => t[0])));
for (const k of Object.keys(R.WORD)) assert(k === R.ETC || ids.has(k), '목차에 없는 이름: ' + k);
const J = x => JSON.parse(JSON.stringify(x));
const T = [
  { n: '표지형 PDF', f: '검토_최종.pdf', p: ['정기상여금의 통상임금 산입 여부에 관한\n의 견 서\n2025. 3. 12.\n주식회사 가나다전자 귀중\n노무법인 한빛\n공인노무사 홍 길 동\n공인노무사 김영희', '1. 질의 요지\n주식회사 가나다전자는 2024. 1. 5. 노동조합과 합의하였다. 통상임금 통상임금 통상임금 통상임금', '근로기준법 제2조 제1항 제6호 및 근로기준법 제56조에 따라 정기상여금은 통상임금에 해당한다.\n끝.'],
    title: '정기상여금의 통상임금 산입 여부에 관한 의견서', day: '2025-03-12', co: '주식회사 가나다전자', a: ['홍길동', '김영희'], top: '제2조 제1항 제6호, 제2항' },
  { n: '맨 뒤 서명', f: 'a.hwp', p: ['수신 : ㈜라마바 대표이사\n제목 : 저성과자 통상해고의 정당성 검토\n\n귀사의 무궁한 발전을 기원합니다. 대법원 2021. 2. 25. 선고 판결을 본다.\n' + '통상해고는 업무능력 부족을 이유로 한다. '.repeat(120) + '\n이상과 같이 의견을 드립니다.\n2026년 11월 3일\n노무법인 한빛 대표 공인노무사 남궁민수, 이철수, 박 영 희 (인)'],
    title: '저성과자 통상해고의 정당성 검토', day: '2026-11-03', co: '㈜라마바', a: ['남궁민수', '이철수', '박영희'], top: '제23조 제1항 해설 1' },
  { n: '이름이 앞', f: '사아자공단 연차 의견서.docx', p: ['연차유급휴가 사용촉진 절차에 대한 검토의견\n작성일: 2024-07-01\n작성자: 최지우 공인노무사\n연차휴가 사용촉진은 서면으로 하여야 한다. 공인노무사 자격이 있는 담당자가 확인하였다. 회사직원 전보다 이상계속 사용촉진 사용촉진 사용촉진 사용촉진'],
    title: '연차유급휴가 사용촉진 절차에 대한 검토의견', day: '2024-07-01', co: '', a: ['최지우'], top: '제61조' },
  { n: '이름만 다음 줄', f: 'b.docx', p: ['법률의견서\n직장 내 괴롭힘 성립 여부\n2025년 1월\n\n학교법인 차카학원 귀중\n직장 내 괴롭힘은 업무상 적정범위를 넘어야 한다. 직장 내 괴롭힘 직장 내 괴롭힘\n공인노무사\n정다은\n강하늘\n감사합니다.'],
    title: '직장 내 괴롭힘 성립 여부', day: '', co: '학교법인 차카학원', a: ['정다은', '강하늘'], top: '제76조의2' },
  { n: '아무것도 없음', f: '메모.txt', p: ['이 문서는 회의 내용을 옮긴 것으로 2023. 5. 6. 회의에서 나온 말을 적었습니다. 공인노무사 의견을 받기로 하였다. 회사직원이 전보다 이상 계속 근무하였다.'],
    title: '메모', day: '', co: '', a: [], top: undefined },
  { n: '목차 밖', f: 'c.txt', p: ['교섭창구 단일화 절차 검토의견서\n교섭창구 단일화 절차에서 교섭대표노동조합을 정한다. 단체교섭 단체교섭 부당노동행위'], title: '교섭창구 단일화 절차 검토의견서', day: '', co: '', a: [], top: R.ETC }
];
let bad = 0;
for (const t of T) {
  const r = J(R.read(t.p, t.f));
  try { assert.deepEqual([r.title.title, r.day.day, r.company.co, r.authors.list, r.topics[0]?.id], [t.title, t.day, t.co, t.a, t.top]); console.log('통과', t.n, '|', r.topics.map(x => x.id + ' ' + x.score + ' ' + x.why).join(' / ')); }
  catch (e) { bad++; console.log('실패', t.n, JSON.stringify(r, null, 1)); }
}
// 본문 시작 줄: [이름, 줄, 시작하는 줄 번호]
const S = '귀사는 징계해고의 정당성에 관하여 질의하셨습니다.', P = '회사는 이 건 취업규칙의 적용 범위와 절차에 관하여 다음과 같은 사정을 설명하고 있습니다.';
for (const [n, L, at] of [
  ['표지', ['징계해고에 관한', '의 견 서', '2025. 3. 12.', '주식회사 가나다전자 귀중', '공인노무사 홍길동', 'I. 질의 요지', S], 5],
  ['차례가 있는 표지', ['의견서', 'Ⅰ. 질의 요지 1', 'Ⅱ. 검토 의견 2', 'Ⅰ. 질의 요지', 'Ⅱ. 검토 의견', '1. 쟁점', '2. 결론', 'Ⅰ. 질의 요지', S], 7],
  ['작은 제목이 이어짐', ['수신: 가나다', 'Ⅰ. 질의', '1. 질의 내용', '가. 배경', S], 1],
  ['번호 없는 제목', ['의견서', '홍길동', '【질의 요지】', S], 2],
  ['날짜를 제목으로 보지 않음', ['의견서', '1. 5. 접수', '1. 질의 요지', S], 2],
  ['처음부터 본문', ['Ⅰ. 질의 요지', S], 0], ['제목이 없음', ['의견서', S, S], 0],
  ['앞에 긴 글이 있으면 접지 않음', ['의견서', P, P, P, '1. 질의 요지', S], 0]
]) { const r = R.start(L); if (r !== at) bad++; console.log(r === at ? '통과' : '실패 ' + r, '본문 시작:', n); }
process.exit(bad ? 1 : 0);
