// 「검토결과 예시」에 쓰는 가상의 취업규칙. 실제 회사의 규칙이 아니며, 화면에서 다른 파일과 똑같이 검토합니다.
// 문제 있는 조항은 여기 적고, 나머지는 rules-model.js 의 예시 조문으로 채웁니다. SKIP 은 일부러 빠뜨린 조항입니다.
(function (root) {
  'use strict';
  var node = typeof module === 'object' && module.exports;
  var MODEL = node ? require('./rules-model.js') : root.NLRC_RULES_MODEL;
  var BAD = {
    '배우자 출산(전후)휴가': ['배우자 출산휴가', ['회사는 배우자가 출산한 사원이 청구하는 경우 10일의 유급휴가를 준다.']],
    '정년': ['정년', ['사원의 정년은 만 55세로 하고, 정년에 도달한 날이 속하는 달의 말일에 퇴직한다.']],
    '징계의 종류': ['징계의 종류', ['사원에 대한 징계의 종류는 다음과 같다.', '1. 견책: 징계사유 발생자에 대하여 시말서를 받고 문서로 견책한다.', '2. 감봉: 월 급여의 20%를 3개월간 감액한다.', '3. 정직: 3개월 이내로 하고, 그 기간 중 임금은 지급하지 않는다.', '4. 해고: 근로계약을 해지한다.']]
  };
  var SKIP = ['배우자 유산·사산휴가', '가족돌봄휴가'];
  var MORE = [['수습기간', ['① 신규로 채용된 사원은 3개월의 수습기간을 둔다.', '② 수습기간 중인 사원은 회사가 언제든지 즉시 해고할 수 있다.']]];
  var text = Object.keys(MODEL).filter(function (k) { return SKIP.indexOf(k) < 0; }).map(function (k) {
    return BAD[k] || MODEL[k];
  }).concat(MORE).map(function (m, i) { return '제' + (i + 1) + '조(' + m[0] + ')\n' + m[1].join('\n'); }).join('\n');
  // pick: 화면에 먼저 보일 줄(지적 id)
  var api = { name: '예시 취업규칙(가상)', text: text, pick: ['배우자출산일수', '감급비율', '배우자유산'] };
  if (node) module.exports = api; else root.NLRC_RULES_SAMPLE = api;
})(this);
