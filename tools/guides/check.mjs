// 검색 지침을 고친 뒤 순위가 나빠지지 않았는지 봅니다. 질문마다 위쪽 5건 안에 있어야 할 자료(자료 이름표, 제목이나 본문의 말)를 적어 두었습니다.
//   node tools/guides/check.mjs <units.json> ["직접 물어볼 질문"]
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { create } = createRequire(import.meta.url)('../../docs/guides-search.js');
const [src, own] = process.argv.slice(2);
const E = create(JSON.parse(fs.readFileSync(src, 'utf8')), JSON.parse(fs.readFileSync(new URL('../../docs/guides/intent.json', import.meta.url), 'utf8')));
const T = [
  ['1년 계약직 퇴사하면 연차 며칠', /^leave-2021/, /1년/],
  ['연차 촉진했는데 안 쓰면 수당 줘야 하나', /^leave/, /미사용\s?수당|보상/],
  ['퇴직금 중간정산 전세', /^ret-/, /전세/],
  ['퇴직연금 중도인출 병원비', /^ret-/, /의료비/],
  ['육아휴직 중 퇴직연금 부담금 어떻게 계산', /^ret-qa/, /육아휴직.*부담금/s],
  ['DB에서 DC로 바꾸려면', /^ret-/, /전환/],
  ['임원도 퇴직금 줘야 하나요', /^ret-/, /임원/],
  ['하청 근로자가 사망하면 원청 대표가 처벌받나요', /^sapa/, /도급인/],
  ['안전관리자가 다른 일 겸직해도 되나', /^(osh|const)/, /겸직/],
  ['폭염 때 2시간마다 20분 휴식 꼭 줘야 하나', /^heat/, /20분/],
  ['TBM 시간이 안전교육으로 인정되나', /^osh-edu/, /TBM/],
  ['계약직 2년 넘으면 정규직 되나요', /^fixed/, /2년/],
  ['파견 직원 2년 지나면 직접 고용', /^dispatch/, /직접\s?고용/],
  ['노사협의회 근로자위원 선출 방법', /^council/, /선출/],
  ['복지기금으로 학자금 대출 가능한지', /^(welfare|fund)/, /학자금/],
  ['우리사주 퇴사하면 인출', /^(welfare|esop)/, /인출/],
  ['배우자 유산했는데 휴가', /^(spouse|maternity)/, /유산/],
  ['성희롱 예방교육 안하면 과태료', /^(equal|harass|sexdisc)/, /예방\s?교육/],
  ['취업규칙 불리하게 바꿀 때 동의', /./, /불이익/],
  ['재택근무 하면 연장수당 주나', /^(telework|flex)/, /연장\s?근로/],
  ['근로자의 날 대체휴무 가능?', /^mayday/, /대체/],
  ['4시간 근무 휴게시간 안 쓰고 퇴근', /^lsa-2026-break/, /휴게/],
  ['파업 기간 연차', /^lsa-qa/, /쟁의행위/],
  ['원청이 하청노조와 교섭해야 하나', /^union-(guide|bargain|amend)/, /원청/],
  ['영업이익 N% 성과급 요구로 파업 가능한가', /^union-bonus/, /영업이익|기업이익/],
  ['공장 해외이전 반대 파업', /^union-(guide|bonus|manual)/, /사업경영상/],
  ['타임오프 한도 초과', /^union-manual/, /근로시간면제/],
  ['교섭창구 단일화 절차', /^union-(manual|bargain)/, /교섭창구/],
  ['직장폐쇄 요건', /^union-manual/, /직장폐쇄/],
  ['파업 중 대체근로 가능한지', /^union-manual/, /대체근로|채용제한|채용\s?제한/],
  ['단체협약 해지하면 어떻게 되나', /^union-manual/, /해지/],
  ['면접에서 결혼 여부 물어봐도 되나', /^hire/, /혼인/],
  ['불합격자 이력서 돌려줘야 하나', /^hire/, /반환/],
  ['채용 신체검사 비용 누가 부담', /^hire/, /채용심사비용/],
  ['채용공고와 다르게 근로조건 변경', /^hire/, /불리하게|변경/],
  ['식대가 최저임금에 포함되나', /^minwage/, /복리후생/],
  ['최저임금 209시간 계산', /^minwage/, /209/],
  ['권고사직 상실사유 코드', /^ei-codes/, /권고사직/],
  ['권고사직시 실업급여 고용보험 상실 코드', /^(ei-codes|comwel)/, /권고사직/, /^occupation/],
  ['권고사직 코드', /^(ei-codes|comwel)/, /권고사직/, /^occupation/],
  ['권고사직시 고용보험 코드', /^(ei-codes|comwel)/, /권고사직/, /^occupation/],
  ['정년퇴직 상실코드', /^(ei-codes|comwel)/, /정년/, /^occupation/],
  ['휴직자 국민연금 납부예외', /^nps/, /납부예외/],
  ['육아휴직자 건강보험료 납입고지 유예', /^nhis/, /고지\s?유예/],
  ['건강보험 피부양자 등록 서류', /^nhis/, /피부양자/],
  ['2026년 산재보험료율 업종별', /^comwel/, /사업종류별/],
  ['2026년 건강보험료율', /^nhis/, /보험료율/],
  ['국민연금 기준소득월액 상한액', /^nps/, /상한액|상·하한액|상ㆍ하한액/],
  ['일용근로자 근로내용확인신고 기한', /^comwel/, /근로내용\s?확인\s?신고/],
  ['보수총액신고 언제까지', /^(comwel|nhis)/, /3월\s?15일까지|매년\s?3월\s?15일/],
  ['건설업 확정보험료 신고 기한', /^comwel/, /확정보험료/],
  ['이직확인서 발급 기한', /^comwel/, /이직확인서/],
  ['두루누리 지원 대상', /^(comwel|nps)/, /두루누리/],
  ['노동조합 가입 자격', /^union/, /가입/],
  ['안전관리자 선임 신고 서류', /^osh/, /선임/, /^(bully|harass)/],
  ['통근 곤란으로 퇴사 상실사유', /^ei-codes/, /통근|출․?퇴근/],
  ['도급인지 불법파견인지 판단기준', /^dispatch/, /지휘/],
  ['표준직업분류 수금원', /^occupation/, /수금/],
  ['여자만 승진에서 차별 시정신청', /^sexdisc/, /승진/],
  ['성희롱 신고 후 2차 피해', /^(harass|sexdisc)/, /2차/],
  ['포괄임금 오남용 지도 지침', /^lsa-inclusive/, /포괄임금/],
  ['임금명세서에 뭘 적어야 하나', /^lsa-2021-payslip/, /임금명세서/],
  ['재직자 조건 상여금 통상임금', /^ordwage-2025/, /재직/],
  ['무급인턴도 최저임금 줘야 하나', /^intern/, /수련생|일경험/],
  ['음주운전 징계해고 정당한가', /^case/, /음주/],
  ['징계시효 지난 뒤 징계', /^case/, /징계시효/],
  ['징계위원회에서 소명기회를 안 줬으면', /^case/, /소명|진술/],
  ['문자로 해고 통보하면 효력 있나', /^case/, /서면/],
  ['해고 구제신청 3개월 지나면', /^case/, /제척기간|3개월|3월/],
  ['해고 다투는 중에 계약기간 만료되면 구제이익', /^case/, /구제이익/],
  ['이행강제금 언제 부과되나', /^case/, /이행강제금/],
  ['수습 끝나고 본채용 거부', /^case/, /본채용|시용/],
  ['대기발령 오래 하면 부당한가', /^case/, /대기발령/],
  ['사직서 냈다가 철회할 수 있나', /^case/, /철회/],
  ['저성과자 해고', /^case/, /근무성적|저성과|근무능력|업무능력/],
  ['비교대상근로자가 없으면 차별시정', /^(case|disc)/, /비교대상\s?근로자/],
  ['노동쟁의 조정 신청하면 며칠 걸리나', /^(mediate|union)/, /10일|조정기간/],
  ['조정회의에서 행정지도 나오는 경우', /^(mediate|union|case-col)/, /행정지도/],
  ['파견 대상업무 위반하면 제재', /^dispatch/, /파견/],
  ['2019두52386', /^case-ind/, /2019두52386/],
  ['2005다3991 판결', /^case/, /2005다3991/],
  ['사장이 괴롭힘 가해자면 노동청이 조사하나', /^bully-case/, /사용자|사업주/],
];
const show = (q, r) => { console.log('■', q, '→', r.parsed.slots.map(s => s.label).join(' + '), `(${r.total}건)`); r.list.slice(0, 5).forEach(x => console.log('   ', x.x.u.id, x.x.u.title.slice(0, 80))); };
if (own) show(own, E.search(own));
else {
  let bad = 0;
  for (const [q, id, re, no] of T) {
    const r = E.search(q);
    if (!r.list.slice(0, 5).some(x => id.test(x.x.d.id) && re.test(x.x.u.title + '\n' + x.x.u.t)) || no && r.list.slice(0, 5).some(x => no.test(x.x.d.id))) { bad++; show('실패: ' + q, r); }
  }
  console.log(`${T.length}개 질문 중 ${T.length - bad}개 통과`);
  process.exit(bad ? 1 : 0);
}
