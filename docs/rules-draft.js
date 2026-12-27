// 「취업규칙 검토 시스템」의 개정안. rules-check.js 의 검토결과를 받아 조문마다 고친 문구를 만듭니다. 화면은 rules.js.
// AI가 쓰지 않습니다. 빠진 조항은 rules-model.js 의 예시 조문을 넣고, 문제 조항은 아래 FIX 규칙대로 해당 문장만 바꿉니다.
// 원문을 지우거나 바꾸는 것은 법령·판례의 근거가 분명한 지적(X, U)만 합니다. 확인 필요(Q)는 원문을 그대로 두고 문구를 더하거나, 개정 방향만 보여 줍니다(gone).
// 바꾼 문구는 같은 기준으로 다시 검토해, 지적이 없어진 것만 개정안으로 냅니다. 없어지지 않으면 고칠 방향만 보여 줍니다.
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var CHK = node ? require('./rules-check.js') : root.NLRC_RULES_CHECK, MODEL = node ? require('./rules-model.js') : root.NLRC_RULES_MODEL;
  var CIRC = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

  // ---------- 원본이 쓰는 호칭에 맞추기 ----------
  // 예시 문구는 「회사」와 「사원」으로 적어 두고, W = { w 근로자를 부르는 말, e 회사를 부르는 말, user 원본이 사용자·사업주도 쓰는지 }로 바꿉니다.
  // 법에 정해진 말(근로자대표, 근로자의 날)과 법령 이름, 사직원, 주식회사는 그대로 둡니다.
  var KEEP = /「[^」]*」|근로자\s*대표|근로자\s*과반수|근로자의\s*날|파견\s*근로자|사직원|주식회사/g;
  function term(t, W) {
    var hold = [];
    t = t.replace(KEEP, function (m) { hold.push(m); return '\u0001' + (hold.length - 1) + '\u0002'; });
    t = CHK.swap(t, '사원|직원|근로자|종업원', '\u0003');
    if (W.e === '사용자' || W.e === '사업주') {
      // 장소나 조직을 뜻하는 「회사」(회사 내, 회사의 명예)는 두고, 행위하는 쪽만 바꿉니다
      t = t.replace(/회사(?=는|가|와|로부터|에게)|회사(?=에\s*(?:신고|제출|신청|통보|통지|청구|알))|회사(?=의\s*(?:승인|허가|동의|지시|명령))/g, '\u0004').replace(/사용자|사업주/g, '\u0004');
      t = CHK.swap(t, '\u0004', W.e);
    } else {
      // 「사용자, 사원이 지위를 이용하여」의 사용자는 행위를 한 사람을 뜻하므로 둡니다(근로기준법 제76조의2)
      if (!W.user) t = t.replace(/(사용자|사업주)(?!\s*(?:,|또는)\s*\u0003)/g, '\u0004');
      t = t.replace(/회사/g, '\u0004').replace(/\u0004에게/g, '\u0004에'); t = CHK.swap(t, '\u0004', W.e);
    }
    t = CHK.swap(t, '\u0003', W.w);
    return t.replace(/\u0001(\d+)\u0002/g, function (m, n) { return hold[n]; });
  }

  // ---------- 고치는 방법 ----------
  // c.s 낱말 바꾸기, c.r 문장 바꾸기, c.cut 문장 빼기, c.app 문장 덧붙이기, c.para 항 더하기, c.item 호 더하기, c.drop 줄 빼기, c.each 같은 조의 모든 줄에서 바꾸기
  // 하나의 id 에 여러 방법을 두면 앞에서부터 해 보고, 다시 검토해 지적이 없어지는 첫 방법을 씁니다.
  function num(re, ok, to) { return function (c) { c.only(function (t) { return t.replace(re, function (m, n) { return ok(+n) ? m.replace(n, to) : m; }); }); }; }
  function sub(re, to) { return function (c) { if (!c.only(function (t) { return t.replace(re, c.T(to)); })) c.s(re, to); }; }
  function sen(re, t) { return function (c) { c.r(re, t); }; }
  function app(t) { return function (c) { c.app(t); }; }
  // 「~할 수 있다」를 「~한다」로
  function must(c) { c.only(function (t) { return t.replace(/(줄|할)\s*수\s*있(다|으며|고)/g, function (m, a, b) { return (a === '줄' ? { 다: '준다', 으며: '주며', 고: '주고' } : { 다: '한다', 으며: '하며', 고: '하고' })[b]; }); }); }
  function cut(re) { return function (c) { c.cut(re); }; }
  function sign(t) { return function (c) { if (!c.s(/회사는\s*/, '회사는 근로자대표와의 서면 합의에 따라 ')) c.w.t = '근로자대표와의 서면 합의에 따라 ' + c.w.t; if (t) c.para(t); }; }
  var CUTPAY = '1회의 금액이 평균임금 1일분의 2분의 1을, 총액이 1임금지급기 임금 총액의 10분의 1을 초과하지 않는 범위에서 감액한다.';
  function cutPay(c) { var done = false; c.w.t = c.hit(/\d/).map(function (p) { if (!p[1] || done) return p[0]; done = true; var m = /^[^:：.]{0,14}[:：]/.exec(p[0]); return (m ? m[0] : '감봉(감급):') + ' ' + CUTPAY + ' '; }).join('').trim(); }
  var SPOUSE = '사용할 수 있고, 배우자가 출산한 날부터 120일이 지나면 사용할 수 없다.';
  var ATT = { '업무상 부상·질병으로 휴업한 기간': '사원이 업무상의 부상 또는 질병으로 휴업한 기간', '출산전후휴가·유산사산휴가 기간': '임신 중의 여성이 「근로기준법」 제74조제1항부터 제3항까지의 규정에 따른 휴가로 휴업한 기간', '육아휴직 기간': '「남녀고용평등과 일·가정 양립 지원에 관한 법률」 제19조에 따른 육아휴직으로 휴업한 기간', '육아기 근로시간 단축으로 줄어든 시간': '「남녀고용평등과 일·가정 양립 지원에 관한 법률」 제19조의2제1항에 따른 육아기 근로시간 단축을 사용하여 단축된 근로시간', '임신기 근로시간 단축으로 줄어든 시간': '「근로기준법」 제74조제7항에 따른 임신기 근로시간 단축을 사용하여 단축된 근로시간' };
  var SWAP = /대체|다른|바꾸|바꿀|변경|교체/;
  var HOLI = '「관공서의 공휴일에 관한 규정」에 따른 공휴일(일요일 제외) 및 대체공휴일', NOTICE = ['사원이 계속 근로한 기간이 3개월 미만인 경우', '천재·사변, 그 밖의 부득이한 사유로 사업을 계속하는 것이 불가능한 경우', '사원이 고의로 사업에 막대한 지장을 초래하거나 재산상 손해를 끼친 경우로서 「근로기준법 시행규칙」에서 정하는 사유에 해당하는 경우'];
  function list(t, p) { return function (c) { if (c.hasItem()) c.item(t); else c.para(p || t + '은 유급휴일로 한다.'); }; }
  var FIX = {
    채용서류: [],                                                              // 직무에 필요한 정보인지는 문구만으로 알 수 없으므로 개정 방향만
    수습임금: [app('다만, 최저임금의 적용을 받는 사원에게는 최저임금액 이상의 임금을 지급한다.')],
    수습근속: [sen(/수습/, '수습기간은 근속기간에 포함한다.')],
    수습해고: [function (c) { if (c.x.lv === 'X') c.s(/언제든지/, '정당한 이유가 있는 경우'); c.app('이 경우에도 해고의 사유와 시기를 서면으로 통지하고, 계속 근로한 기간이 3개월 이상인 사원에게는 30일 전에 예고하거나 30일분 이상의 통상임금을 지급한다.'); }],
    적용제외: [app('이 경우 제외된 근로자의 근로조건은 별도의 취업규칙으로 정하며, 따로 정한 것이 없으면 이 규칙을 적용한다.')],
    차별: [sub(/(?:정규직|정사원)\s*(?:사원|직원|근로자)?\s*(?:에게만|에\s*한하여|에\s*한정하여)/, '사원에게'), app('다만, 합리적인 이유 없이 기간제·단시간 사원을 같은 종류 또는 유사한 업무에 종사하는 사원과 다르게 대우하지 않는다.')],
    정치활동: [],
    노조: [cut(/노동조합/)],
    지각결근: [sen(/지각|조퇴|외출/, '사원이 지각, 조퇴 또는 외출한 시간은 무급으로 처리한다.')],
    육휴연령: [sub(/(?:만\s*)?[1-7]\s*세\s*(?:이하|미만|까지)(?:의)?(?:\s*(?:또는|이거나)\s*(?:초등학교\s*)?\d\s*학년\s*이하(?:의)?)?/, '만 8세 이하 또는 초등학교 2학년 이하의')],
    육휴근속요건: [sub(/(?:1\s*년|12\s*개?월)(?=\s*(?:이상|미만))/, '6개월'), sen(/육아\s*휴직/, '회사는 육아휴직을 시작하려는 날의 전날까지 계속 근로한 기간이 6개월 미만인 사원이 신청한 경우에는 육아휴직을 허용하지 않을 수 있다.')],
    육휴거부: [sen(/지장|사정|형편/, '회사는 육아휴직을 시작하려는 날의 전날까지 계속 근로한 기간이 6개월 미만인 사원이 신청한 경우에는 육아휴직을 허용하지 않을 수 있다.')],
    육휴근속: [sen(/육아\s*휴직/, '육아휴직 기간은 근속기간에 포함한다.')],
    휴직근속: [app('다만, 육아휴직과 가족돌봄휴직 기간은 근속기간에 포함한다.')],
    육휴연장: [function (c) { c.para('육아휴직 기간은 1년 이내로 하되, 같은 자녀를 대상으로 부모가 모두 육아휴직을 각각 3개월 이상 사용한 경우의 부 또는 모, 「한부모가족지원법」 제4조제1호의 부 또는 모, 고용노동부령으로 정하는 장애아동의 부 또는 모는 6개월 이내에서 추가로 육아휴직을 사용할 수 있다.'); }],
    육휴배우자: [function (c) { c.para('고용노동부령으로 정하는 유산, 조산 등 위험이 있는 임신 중인 배우자를 돌보려는 남성 사원도 육아휴직을 신청할 수 있다.'); }],
    단기육휴: [function (c) { c.para('사원은 만 8세 이하 또는 초등학교 2학년 이하의 자녀가 소속된 기관의 휴원, 휴교, 방학 및 자녀의 질병 등 고용노동부령으로 정하는 사유로 자녀를 양육하기 위하여 1년에 1회, 1주 또는 2주의 육아휴직을 주 단위로 사용할 수 있다. 이 기간은 육아휴직 기간에 포함하고, 육아휴직을 나누어 사용한 횟수에는 포함하지 아니한다. 다만, 방학기간에 사원이 신청한 시기에 사용하게 하는 것이 사업 운영에 막대한 지장이 있는 경우에는 사원과 협의하여 그 시기를 변경할 수 있으며, 변경 사유와 변경한 기간 등을 서면으로 알린다.'); }],
    육휴분할: [sub(/(?:1|2|한|두)\s*(?:회|번|차례)/, '3회')],
    돌봄근속: [sub(/1\s*년(?=[^.]{0,8}(?:이상|미만))/, '6개월'), sub(/1\s*년/, '6개월')],
    돌봄가족: [function (c) { c.para('가족돌봄휴직의 대상이 되는 가족은 조부모, 부모, 배우자, 배우자의 부모, 자녀 또는 손자녀로 한다.'); }],
    법정시간: [num(/(\d{2})\s*시간/g, function (n) { return n > 40 && n < 70; }, '40')],
    연장한도: [num(/(\d{2})\s*시간/g, function (n) { return n > 12; }, '12')],
    연소: [function (c) { c.w.t = c.w.t.replace(/((?:18\s*세\s*미만|연소)[^.]*?(?:1\s*주|주)[^.]{0,30}?)(\d{1,2})(\s*시간)/, function (m, a, n, b) { return a + (+n > 35 ? 35 : 5) + b; }); }],
    산후연장: [function (c) { c.w.t = c.w.t.replace(/산후\s*1\s*년[^.]*/, function (u) { return u.replace(/(1\s*일[^.\d]{0,8}?)(\d+)(\s*시간)/, function (m, a, n, b) { return a + Math.min(+n, 2) + b; }).replace(/(1\s*주[^.\d]{0,10}?)(\d+)(\s*시간)/, function (m, a, n, b) { return a + Math.min(+n, 6) + b; }).replace(/(1\s*년[^.\d]{0,8}?)(\d{3})(\s*시간)/, function (m, a, n, b) { return a + Math.min(+n, 150) + b; }); }); }],
    임신연장: [sen(/임신/, '임신 중인 여성 사원에게는 연장근로를 시키지 아니한다.')],
    휴게: [sen(/시간[^.]*분/, '휴게시간은 근로시간이 4시간인 경우에는 30분 이상, 8시간인 경우에는 1시간 이상을 근로시간 도중에 준다.')],
    탄력48: [sub(/(특정[^.]{0,20}주[^.]{0,20}?)\d{2}(\s*시간)/, '$148$2')],
    탄력합의: [sign('근로자대표와의 서면 합의에는 대상 사원의 범위, 단위기간, 단위기간의 근로일과 근로시간 등 「근로기준법」 제51조 및 제51조의2에서 정한 사항을 적는다.')],
    선택합의: [sign('근로자대표와의 서면 합의에는 대상 사원의 범위, 정산기간, 정산기간의 총 근로시간 등 「근로기준법」 제52조제1항 각 호의 사항을 적는다.')],
    공휴일없음: [list(HOLI)],
    공휴일무급: [sub(/무급/g, '유급')],
    노동절없음: [list('노동절(5월 1일)')],
    노동절이름: [function (c) { c.each(/「?근로자의\s*날」?/g, '노동절'); }],
    휴일대체: [function (c) {
      var t = c.w.t.replace(/대체\s*공휴일/g, '공휴일'), H = /노동절|근로자의\s*날/.test(t) && !/공휴일|국경일|명절|설날|추석/.test(t) ? '노동절(5월 1일)' : HOLI, rest = t.replace(/공휴일/g, '');
      if (c.x.lv === 'X' && !/휴일|휴무일/.test(rest)) return c.r(SWAP, H + '은 근로자대표와 서면으로 합의한 경우 특정한 근로일로 대체할 수 있다.');
      if (c.x.lv === 'X') c.r(SWAP, '회사는 업무상 필요한 경우 주휴일과 약정휴일을 다른 근로일로 대체할 수 있다.');
      if (!/미리|사전|전에|전까지|통[지보]|고지/.test(c.w.t)) c.app('이 경우 대체할 날을 특정하여 적어도 24시간 전에 사원에게 알린다.');
      c.app('다만, ' + H + '은 근로자대표와 서면으로 합의한 경우에 한하여 특정한 근로일로 대체할 수 있다.');
    }],
    가산율: [num(/(\d{1,2})\s*(?:%|퍼센트|프로)/g, function (n) { return n < 50; }, '50'), sub(/100분의\s*\d{1,2}(?!\d)/, '100분의 50')],
    휴일8초과: [app('다만, 8시간을 초과한 휴일근로에 대하여는 통상임금의 100분의 100을 가산하여 지급한다.')],
    포괄임금: [app('다만, 실제 연장·야간·휴일근로시간에 따라 계산한 수당이 미리 정한 금액보다 많은 경우에는 그 차액을 지급한다.')],
    보상휴가: [sign()],
    연차출근율: [sen(/1\s*년/, '1년간 80퍼센트 이상 출근한 사원에게 15일의 유급휴가를 준다.')],
    연차15: [sub(/((?:1\s*년간?|80\s*(?:%|퍼센트)|8\s*할)[^.]{0,50}?)\d{1,2}(\s*일)/, '$115$2')],
    연차공제: [cut(/공제|제외|뺀|빼/)],
    연차25: [num(/(\d{2})\s*일/g, function (n) { return n > 15 && n < 25; }, '25'), num(/(\d{2})\s*일/g, function (n) { return n < 25; }, '25')],
    연차가산: [sub(/매\s*[3-9]\s*년/, '매 2년')],
    연차첫해: [sen(/1\s*년\s*미만/, '계속하여 근로한 기간이 1년 미만인 사원 또는 1년간 80퍼센트 미만 출근한 사원에게는 1개월 개근 시 1일의 유급휴가를 준다.')],
    출근간주: [function (c) { var L = c.x.need.map(function (k) { return ATT[k]; }); if (c.hasItem()) L.forEach(function (t) { c.item(t); }); else c.app('이 경우 ' + L.join(', ') + '도 출근한 것으로 본다.'); }],
    연차승인: [app('이 경우 회사는 사원이 청구한 시기에 휴가를 준다. 다만, 청구한 시기에 휴가를 주는 것이 사업 운영에 막대한 지장이 있는 경우에는 그 시기를 변경할 수 있다.')],
    연차공휴일: [sub(/(?:법정\s*)?(?:관공서의?\s*)?(?:공휴일|국경일|명절|설날|추석)\s*(?:연휴)?\s*(?:및|과|와|또는|,|ㆍ)\s*(?=[^.]*(?:하기|하계|여름|징검다리|샌드위치))/, ''), cut(/연차/)],
    연차대체: [sign(), sen(/대체|갈음|사용한\s*것|공제|차감|포함/, '회사는 근로자대표와의 서면 합의에 따라 연차유급휴가일을 갈음하여 특정한 근로일에 사원을 휴무시킬 수 있다.')],
    연차소멸: [sen(/미사용|사용하지/, '사용하지 아니한 연차유급휴가에 대하여는 연차유급휴가 미사용수당을 지급한다. 다만, 회사가 「근로기준법」 제61조에 따른 사용촉진 조치를 한 경우에는 그러하지 아니하다.')],
    연차미보상: [app('이 경우 사용하지 아니한 휴가에 대하여는 연차유급휴가 미사용수당을 지급한다. 다만, 회사가 「근로기준법」 제61조에 따른 사용촉진 조치를 한 경우에는 그러하지 아니하다.')],
    연차촉진: [function (c) { c.pick(/\d\s*개?월\s*전/); c.r(/\d\s*개?월\s*전/, '회사는 연차유급휴가 사용기간이 끝나기 6개월 전을 기준으로 10일 이내에 사원별로 사용하지 않은 휴가 일수를 알려 주고, 사원이 그 사용 시기를 정하여 회사에 통보하도록 서면으로 촉구한다. 사원이 촉구를 받은 때부터 10일 이내에 통보하지 않으면 사용기간이 끝나기 2개월 전까지 회사가 사용 시기를 정하여 서면으로 통보한다. 회사가 이 촉진 조치를 하였는데도 사용하지 않은 휴가에 대하여는 금전으로 보상하지 아니한다.'); }],
    병가연차: [],
    배우자출산일수: [function (c) { c.only(function (t) { return t.replace(/(주\s*)?(\d{1,2})(\s*일)(?!\s*(?:이내|전|부터|이\s*(?:지|경)))/g, function (m, a, n, b) { return a || +n >= 20 ? m : '20' + b; }); }); }],
    배우자출산무급: [sub(/무급/g, '유급')],
    배우자출산고지: [sub(/(?:청구|신청|요청)(?=하|한|할|이\s*있)/g, '고지')],
    배우자출산승인: [function (c) { c.each(/신청서/, '고지서'); c.only(function (t) { return t.replace(/(회사|[가-힣]*(?:장|이사|자))?(?:의\s*)?(?:사전\s*)?(?:승인|허가|결재)(?:을|를)?\s*(받아야|얻어야|득하여야|받아|얻어|득하여|받은|얻은|득한)/g, function (m, who, v) { return (who ? who + (who === '회사' ? '에 ' : '에게 ') : c.T('회사') + '에 ') + (/야$/.test(v) ? '고지하여야' : /[은한]$/.test(v) ? '고지한' : '고지하고'); }); }); }],
    배우자출산전: [function (c) {
      c.title(/배우자\s*출산\s*휴가/, '배우자 출산전후휴가');
      var o = c.u.filter(function (w) { return !w.del && w !== c.w && /(?:30|90|120)\s*일[^.]{0,20}(?:지나|이내|경과|까지)/.test(w.t); })[0];
      if (o) o.t = '배우자 출산전후휴가는 배우자 출산예정일 50일 전부터 ' + SPOUSE;
      else c.para('배우자의 임신 및 출산을 이유로 하는 휴가(이하 “배우자 출산전후휴가”라 한다)는 배우자 출산예정일 50일 전부터 ' + SPOUSE + ' 이 휴가는 3회에 한정하여 나누어 사용할 수 있다.');
    }],
    배우자출산기한: [function (c) { c.each(/(?:90|30)(\s*일[^.]{0,20}(?:지나|이내|경과))/, '120$1'); }],
    배우자출산분할: [function (c) { c.each(/1\s*회(?=[^.]{0,14}(?:나누|분할))/, '3회'); }],
    난임일수: [function (c) { c.s(/(연간?\s*)\d(\s*일)/, '$16$2'); c.s(/(최초\s*(?:의\s*)?)\d(\s*일)/, '$14$2'); }],
    난임유급: [sub(/(최초\s*(?:의\s*)?)\d(\s*일)/, '$14$2')],
    생리휴가: [],
    돌봄휴가: [sub(/(연간?\s*(?:최장\s*)?)\d{1,2}(\s*일)/, '$110$2')],
    돌봄휴직: [sub(/(연간?\s*(?:최장\s*)?)\d{2}(\s*일)/, '$190$2')],
    외조부모: [sub(/(^|[^외])조부모/, '$1조부모·외조부모')],
    출산90: [num(/(\d{2})\s*일/, function (n) { return n < 90; }, '90')],
    미숙아: [baby, babyApp], 다태아: [baby, babyApp],
    유산일수: [function (c) {
      if (!(c.s(/1[01]\s*주\s*(?:이내|이하|까지)/, '15주 이내') && c.s(/(^|\D)5\s*일/, '$110일'))) c.w.t = '임신기간이 15주 이내인 경우: 유산 또는 사산한 날부터 10일까지';
      c.u.forEach(function (w) { if (w !== c.w && !w.del && /1[12]\s*주\s*(?:이상|부터)[^.]*15\s*주/.test(w.t)) w.del = true; });
      if (!c.u.some(function (w) { return !w.del && /2[18]\s*주/.test(w.t); })) { c.item('임신기간이 16주 이상 21주 이내인 경우: 유산 또는 사산한 날부터 30일까지'); c.item('임신기간이 22주 이상 27주 이내인 경우: 유산 또는 사산한 날부터 60일까지'); c.item('임신기간이 28주 이상인 경우: 유산 또는 사산한 날부터 90일까지'); }
    }],
    임신단축: [sub(/36\s*주/, '32주')],
    태아검진: [sub(/무급/g, '유급')],
    수유: [sub(/무급/g, '유급')],
    육아기연령: [sub(/(?:만\s*)?8\s*세\s*이하(?:의)?(?:\s*또는\s*(?:초등학교\s*)?2\s*학년\s*이하)?/, '만 12세 이하 또는 초등학교 6학년 이하')],
    육아기대체인력: [sub(/대체\s*인력\s*(?:의\s*)?채용이?\s*(?:불가능|곤란)한?\s*경우\s*[,ㆍ]?\s*(?:또는\s*)?/, ''), function (c) { if (c.w.ho) c.drop(); else c.s(/[^,.]*대체\s*인력[^,.]*(?:,\s*|(?=\.))/, ' '); }],
    육아기가산: [sub(/그\s*기간을\s*가산/, '그 기간의 두 배를 가산'), app('다만, 사원이 육아휴직 기간 중 사용하지 아니한 기간이 있으면 그 기간의 두 배를 가산한 기간 이내로 한다.')],
    육아기최소: [sub(/3\s*개?월/g, '1개월')],
    육아기시간: [sub(/(15\s*시간[^.]{0,30}?)\d{2}(\s*시간)/, '$135$2')],
    임금공제: [sen(/공제|상계|차감|충당/, '사원이 고의 또는 과실로 회사에 손해를 끼친 경우 회사는 그 배상을 청구할 수 있다. 이 경우 손해액을 임금이나 퇴직금에서 일방적으로 공제하지 아니한다.')],
    위약예정: [sen(/위약|배상|변상|벌금|무단/, '회사는 근로계약 불이행에 대한 위약금 또는 손해배상액을 예정하지 아니한다. 사원의 고의 또는 과실로 실제 손해가 발생한 경우에는 그 배상을 청구할 수 있다.')],
    교육비: [app('이 경우 반환 대상은 회사가 실제로 부담한 교육비용으로 한정하며, 교육기간 중에 지급한 임금은 제외한다.')],
    강제저금: [cut(/저[축금]/)],
    명세서: [function (c) { c.para('회사는 사원에게 임금을 지급하는 때에 임금의 총액, 구성항목, 계산방법, 공제내역, 지급일 등을 기재한 임금명세서를 서면(전자문서를 포함한다)으로 교부한다.'); }],
    휴업수당: [sen(/휴업/, '회사의 귀책사유로 휴업하는 경우에는 휴업기간 동안 사원에게 평균임금의 100분의 70의 수당을 지급한다. 다만, 평균임금의 100분의 70에 해당하는 금액이 통상임금을 초과하는 경우에는 통상임금으로 지급한다.')],
    대기무급: [app('다만, 회사의 귀책사유로 대기하는 기간에는 평균임금의 100분의 70 이상을 지급한다.')],
    통상임금: [],
    재직자: [app('이 상여금이 소정근로의 대가로서 정기적·일률적으로 지급하는 것인 경우에는 통상임금에 포함하여 연장·야간·휴일근로수당을 계산한다.')],
    정년: [num(/(\d{2})\s*세(?!\s*(?:이상|이후|부터))/g, function (n) { return n >= 40 && n < 60; }, '60')],
    정년성별: [function (c) { var n = Math.max.apply(null, [60].concat((c.w.t.match(/\d{2}\s*세/g) || []).map(parseFloat))); c.r(/\d{2}\s*세/, '사원의 정년은 성별에 관계없이 만 ' + n + '세로 한다.'); }],
    혼인퇴직: [cut(/결혼|혼인|임신|출산/)],
    당연퇴직: [function (c) { c.para('무단결근, 휴직기간 만료 후 미복직 등 회사가 근로관계를 종료하는 사유로 퇴직 처리하는 경우에는 정당한 이유가 있어야 하며, 30일 전에 예고하고 그 사유와 시기를 서면으로 통지한다.'); }],
    예고일: [sub(/\d{1,2}(\s*일\s*(?:전|분|이전))/g, '30$1')],
    예고예외: [function (c) {
      if (!c.w.ho) return c.r(/일용|2\s*개?월|6\s*개?월|계절|수습/, '다만, 계속 근로한 기간이 3개월 미만인 경우 등 「근로기준법」 제26조 각 호의 어느 하나에 해당하는 경우에는 그러하지 아니하다.');
      var L = c.same(), want = NOTICE.filter(function (t, i) { var re = [/3\s*개?월\s*미만/, /천재/, /고의/][i]; return !c.u.some(function (w) { return !w.del && L.indexOf(w) < 0 && re.test(w.t); }); });
      L.forEach(function (w) { var t = want.shift(); if (t) w.t = c.term(t); else w.del = true; }); want.forEach(function (t) { c.item(t); });
    }],
    서면통지: [function (c) { c.para('회사는 사원을 해고하는 경우에는 서면으로 그 사유와 시기를 기재하여 통지한다.'); }],
    문자해고: [sen(/해고/, '회사는 사원을 해고하는 경우에는 서면으로 그 사유와 시기를 기재하여 통지한다.')],
    사직기한: [],
    사직수리: [app('다만, 사직원을 제출한 날부터 30일이 지나면 회사가 수리하지 아니한 경우에도 그날 퇴직한 것으로 본다.')],
    퇴직14: [sub(/\d{1,2}\s*(?:일|개?월)\s*(?:이내|내)/, '14일 이내')],
    퇴직감액: [app('다만, 감액한 후의 퇴직금은 「근로자퇴직급여 보장법」에 따라 산정한 퇴직금보다 적을 수 없다.')],
    퇴직금포함: [sen(/퇴직금/, '퇴직금은 연봉이나 월급에 포함하지 아니하며, 사원이 퇴직할 때 따로 지급한다.')],
    중간정산: [sen(/중간\s*정산/, '회사는 주택구입 등 「근로자퇴직급여 보장법 시행령」 제3조에서 정한 사유로 사원이 요구하는 경우에는 퇴직하기 전에 해당 사원의 계속근로기간에 대한 퇴직금을 미리 정산하여 지급할 수 있다. 이 경우 미리 정산하여 지급한 후의 퇴직금 산정을 위한 계속근로기간은 정산시점부터 새로이 기산한다.')],
    퇴직30: [sub(/\d{1,2}(\s*일분)/, '30$1')],
    IRP: [function (c) { c.para('퇴직금은 사원이 지정한 개인형퇴직연금제도의 계정으로 지급하며, 사원이 계정을 지정하지 아니한 경우에는 사원 명의의 개인형퇴직연금제도의 계정으로 이전한다. 다만, 「근로자퇴직급여 보장법 시행령」 제3조의2에서 정한 사유가 있는 경우에는 그러하지 아니하다.'); }],
    감급비율: [cutPay], 감급한도: [app('이 경우 1회의 금액은 평균임금 1일분의 2분의 1을, 총액은 1임금지급기 임금 총액의 10분의 1을 초과하지 아니한다.')],
    시말서: [sub(/[^:：.,]*(?:반성|사죄|뉘우치|잘못)[^:：.,]*?시말서|시말서[^.:：,]{0,24}(?:반성|사죄|뉘우치)[가-힣]*(?:\s*(?:내용|글))?|(?:반성문|사죄문)/, ' 사건의 경위를 사실대로 적은 경위서'), function (c) { c.r(/시말서|반성문|사죄문/, '사원은 사건의 경위를 사실대로 적은 경위서를 제출한다.'); c.cut(/(?:시말서|반성문|사죄문)[^.]*(?:반성|사죄|뉘우)|(?:반성|사죄|뉘우)[^.]*(?:시말서|반성문|사죄문)/); }],
    괴롭힘신고: [app('이 경우에도 회사는 직장 내 괴롭힘을 신고한 사원과 피해를 입은 사원에게 신고를 이유로 해고나 그 밖의 불리한 처우를 하지 아니한다.')],
    재량부여: [must], 괴롭힘조사: [must],
    연차시기변경: [sub(/(?:중대한\s*|상당한\s*|현저한\s*)?지장/, '막대한 지장'), sen(/시기/, '다만, 사원이 청구한 시기에 휴가를 주는 것이 사업 운영에 막대한 지장이 있는 경우에는 그 시기를 변경할 수 있다.')],
    시기협의: [sub(/(?:그\s*)?(?:사용\s*)?시기를?(?=\s*(?:변경|조정))/, '사원과 협의하여 그 시기를')],
    신청기한: [sub(/(?:\d{2,3}\s*일|[2-9]\s*개?월)(?=\s*이?전)/, '30일')],
    건강진단: [sen(/건강/, '회사는 사무직 사원에게는 2년에 1회 이상, 그 밖의 사원에게는 1년에 1회 이상 건강진단을 실시한다.')],
    변경동의: [function (c) { if (/의견/.test(c.w.t)) c.app('다만, 사원에게 불리하게 변경하는 경우에는 그 동의를 받아야 한다.'); else c.app('이 경우 사원의 과반수로 조직된 노동조합이 있으면 그 노동조합, 그러한 노동조합이 없으면 사원 과반수의 의견을 듣는다. 다만, 사원에게 불리하게 변경하는 경우에는 그 동의를 받아야 한다.'); }]
  };
  function baby(c) { if (!c.s(/90\s*일(?!\s*[(（])/, '90일(미숙아를 출산한 경우에는 100일, 한 번에 둘 이상 자녀를 임신한 경우에는 120일)')) return; c.s(/45\s*일(?!\s*[(（])/, '45일(한 번에 둘 이상 자녀를 임신한 경우에는 60일)'); }
  function babyApp(c) { c.app(c.x.id === '미숙아' ? '미숙아를 출산한 경우의 출산전후휴가는 100일로 한다.' : '한 번에 둘 이상 자녀를 임신한 경우의 출산전후휴가는 120일로 하고, 출산 후에 60일 이상이 되도록 한다.'); }
  // 필수기재사항 중 일부만 적힌 조에 더할 문구
  var LACK = {
    '업무 시작·종료 시각': '1일의 근로시간은 휴게시간을 제외하고 00:00부터 00:00까지 8시간으로 한다.',
    '주휴일': '1주 동안 소정근로일을 개근한 사원에게는 매주 일요일을 유급주휴일로 부여한다.',
    '관공서의 공휴일(대체공휴일 포함)': HOLI + '은 유급휴일로 한다. 다만, 근로자대표와 서면 합의한 경우 특정한 근로일로 대체할 수 있다.',
    '노동절(5월 1일)': '노동절(5월 1일)은 유급휴일로 한다.',
    '1년간 80퍼센트 이상 출근 시 15일': '1년간 80퍼센트 이상 출근한 사원에게는 15일의 유급휴가를 준다.',
    '1년 미만 근로자의 1개월 개근 시 1일': '계속하여 근로한 기간이 1년 미만인 사원 또는 1년간 80퍼센트 미만 출근한 사원에게 1개월 개근 시 1일의 유급휴가를 준다.',
    '2년마다 1일 가산(25일 한도)': '3년 이상 근속한 사원에 대하여는 15일의 유급휴가에 최초 1년을 초과하는 계속 근로연수 매 2년에 대하여 1일을 가산한 유급휴가를 주며, 가산휴가를 포함한 총 휴가일수는 25일을 한도로 한다.',
    '출산전후휴가 90일': '임신 중의 여성 사원에게는 출산 전과 출산 후를 통하여 90일(미숙아를 출산한 경우에는 100일, 한 번에 둘 이상 자녀를 임신한 경우에는 120일)의 출산전후휴가를 준다. 이 경우 반드시 출산 후에 45일(한 번에 둘 이상 자녀를 임신한 경우에는 60일) 이상 부여한다.',
    '산후 45일 이상': '출산전후휴가는 출산 후에 45일(한 번에 둘 이상 자녀를 임신한 경우에는 60일) 이상 부여한다.',
    '다태아 120일': '한 번에 둘 이상 자녀를 임신한 경우의 출산전후휴가는 120일로 한다.',
    '미숙아 100일': '미숙아를 출산한 경우의 출산전후휴가는 100일로 한다.',
    '유산·사산휴가': '임신 중인 여성 사원이 유산 또는 사산한 경우로서 해당 사원이 청구하면 유산 또는 사산한 날부터 임신기간이 15주 이내인 경우 10일, 16주 이상 21주 이내인 경우 30일, 22주 이상 27주 이내인 경우 60일, 28주 이상인 경우 90일까지 휴가를 부여한다. 다만, 「모자보건법」에서 허용되지 않는 인공중절 수술은 제외한다.',
    '임신기 근로시간 단축': '회사는 임신 후 12주 이내 또는 32주 이후에 있는 여성 사원(「근로기준법 시행규칙」에서 정하는 유산, 조산 등 위험이 있는 경우 임신 전 기간)이 1일 2시간의 근로시간 단축을 신청하는 경우 이를 허용하여야 하며, 이를 이유로 임금을 삭감하지 아니한다. 다만, 1일 근로시간이 8시간 미만인 사원에 대하여는 1일 근로시간이 6시간이 되도록 근로시간 단축을 허용할 수 있다.',
    '업무 시작·종료 시각 변경': '회사는 임신 중인 여성 사원이 1일 소정근로시간을 유지하면서 업무의 시작 및 종료 시각의 변경을 신청하는 경우 이를 허용하여야 한다. 다만, 정상적인 사업 운영에 중대한 지장을 초래하는 경우 등 「근로기준법 시행령」 제43조의3제2항 각 호에 해당하는 경우에는 그러하지 아니하다.',
    '산정기간': '임금은 매월 초일부터 말일까지를 산정기간으로 한다.',
    '지급일': '임금은 해당 월의 00일에 지급한다. 다만, 지급일이 휴일인 경우에는 그 전일에 지급한다.',
    '조사 내용의 비밀 유지': '직장 내 괴롭힘 발생 사실을 조사한 사람, 조사 내용을 보고받은 사람 및 그 밖에 조사 과정에 참여한 사람은 조사 과정에서 알게 된 비밀을 피해자 의사에 반하여 다른 사람에게 누설하여서는 아니 된다. 다만, 조사와 관련된 내용을 사용자에게 보고하거나 관계 기관의 요청에 따라 필요한 정보를 제공하는 경우는 제외한다.',
    '신고자·피해자에 대한 불리한 처우 금지': '회사는 직장 내 괴롭힘 발생 사실을 신고한 사원 및 피해사원등에게 해고나 그 밖의 불리한 처우를 하지 않는다.'
  };

  // ---------- 조 하나를 고치기 ----------
  function sentences(t) { return t.match(/(?:[^.]|\.(?=\S))+\.?\s*/g) || [t]; }
  function tools(U, w, x, W) {
    var T = function (t) { return term(t, W); }, u = U.w;
    function end(h) { var i = u.length; if (h !== undefined) for (i = u.length; i > 0 && u[i - 1].h !== h; i--); return i || u.length; }
    var c = {
      u: u, w: w, x: x, term: T,
      s: function (re, to) { var t = c.w.t; c.w.t = t.replace(re, T(to)).replace(/\s{2,}/g, ' '); return c.w.t !== t; },
      each: function (re, to) { u.forEach(function (y) { if (!y.del && !y.add) y.t = y.t.replace(re, T(to)); }); },
      // 지적된 문장만 바꾸거나 뺍니다. 같은 낱말이 있는 다른 문장은 그대로 둡니다
      hit: function (re) { var L = sentences(c.w.t), k = x.re && L.some(function (s) { return x.re.test(s) && re.test(s); }); return L.map(function (s) { return [s, re.test(s) && (!k || x.re.test(s))]; }); },
      // 지적된 문장에만 f 를 적용합니다. 지적된 문장을 가릴 수 없으면 줄 전체에 적용합니다
      only: function (f) { var t = c.w.t; c.w.t = c.hit(/./).map(function (p) { return p[1] ? f(p[0]) : p[0]; }).join('').replace(/\s{2,}/g, ' '); return c.w.t !== t; },
      T: T,
      r: function (re, to) { var done = false, L = c.hit(re).map(function (p) { if (!p[1] || done) return p[0]; done = true; return T(to) + ' '; }); if (done) c.w.t = L.join('').trim(); },
      cut: function (re) { c.w.t = c.hit(re).filter(function (p) { return !p[1]; }).map(function (p) { return p[0]; }).join('').trim(); if (!c.w.t) c.w.del = true; },
      drop: function () { c.w.del = true; },
      app: function (t) { var a = c.w.t.trim(); c.w.t = a + (/[.다]$/.test(a) ? (/\.$/.test(a) ? ' ' : '. ') : ' ') + T(t); },
      para: function (t) {
        var h = Math.max.apply(null, [0].concat(u.map(function (y) { return y.h; })));
        if (!h && u.length) { u.forEach(function (y) { y.h = 1; }); U.first = true; h = 1; }
        u.push({ h: h + 1, ho: 0, mok: '', t: T(t), o: '', add: true });
      },
      hasItem: function () { return u.some(function (y) { return y.ho && y.h === (c.w ? c.w.h : 0); }); },
      item: function (t) { var h = c.w.h, n = Math.max.apply(null, u.filter(function (y) { return y.h === h; }).map(function (y) { return y.ho; })); u.splice(end(h), 0, { h: h, ho: n + 1, mok: '', t: T(t), o: '', add: true }); },
      pick: function (re) { c.w = u.filter(function (y) { return !y.del && re.test(y.t); })[0] || c.w; },
      once: function (k, f) { if (!U.did[k]) { U.did[k] = 1; f(); } },
      title: function (re, to) { U.title = (U.title || U.a.title).replace(re, to); },
      same: function () { return U.finds.filter(function (f) { return f.id === x.id && f.s; }).map(function (f) { return u.filter(function (y) { return y.s === f.s; })[0]; }).filter(Boolean); }
    };
    return c;
  }
  // 고친 문구를 잠깐 원래 자리에 넣고 같은 기준으로 다시 검토합니다
  function trial(D, U) {
    var a = U.a, at = a.t, as = a.segs, ti = a.title, ds = D.segs, keep = as.map(function (s) { return [s, s.t, s.h]; });
    var mine = U.w.filter(function (w) { return !w.del; }).map(function (w) { if (w.s) { w.s.t = w.t; w.s.h = w.h; return w.s; } return w.n || (w.n = { a: a, h: w.h, ho: w.ho, mok: '', pos: 0, para: 1e5 + Math.random(), t: w.t }); });
    mine.forEach(function (s, i) { var w = U.w.filter(function (x) { return (x.s || x.n) === s; })[0]; s.t = w.t; });
    var rest = U.seg ? as.filter(function (s) { return s !== U.seg; }) : [], i = ds.length; as.forEach(function (s) { var j = ds.indexOf(s); if (j >= 0 && j < i) i = j; });
    a.segs = rest.concat(mine); a.t = a.segs.map(function (s) { return s.t; }).join(' '); if (U.title) a.title = U.title;
    var other = ds.filter(function (s) { return as.indexOf(s) < 0; }); D.segs = other.slice(0, i).concat(a.segs, other.slice(i));
    try { return CHK.checks(D); } finally { D.segs = ds; a.segs = as; a.t = at; a.title = ti; keep.forEach(function (k) { k[0].t = k[1]; k[0].h = k[2]; }); }
  }
  function snap(U) { return { w: U.w.map(function (w) { var o = {}; for (var k in w) o[k] = w[k]; return o; }), first: U.first, title: U.title, did: JSON.stringify(U.did) }; }
  function back(U, s) { U.w = s.w; U.first = s.first; U.title = s.title; U.did = JSON.parse(s.did); }
  // 원문의 글자가 차례대로 남아 있지 않은 줄의 수(더하기만 했으면 0)
  function gone(U) {
    return U.w.filter(function (w) { if (w.add) return false; if (w.del) return true; for (var i = 0, j = 0, a = w.o.replace(/\s/g, ''), b = w.t; i < a.length; i++, j++) { j = b.indexOf(a.charAt(i), j); if (j < 0) return true; } return false; }).length;
  }
  function still(L, U, x) { return L.some(function (f) { return f.id === x.id && (x.s ? f.s === x.s || (f.a === U.a && !f.s) : f.a === U.a); }); }

  function revise(R, U, W) {
    var D = R.map, now = U.finds;
    U.finds.forEach(function (x) {
      if (now !== U.finds && !still(now, U, x)) { x.done = true; return; }         // 앞에서 고친 것으로 함께 풀린 지적
      (FIX[x.id] || []).some(function (f) {
        var s = snap(U), w = U.w.filter(function (y) { return y.s && y.s === x.s; })[0] || U.w.filter(function (y) { return !y.del; })[0];
        if (!w) return true;
        var lost = gone(U); f(tools(U, w, x, W));
        var L = trial(D, U);
        if (still(L, U, x) || (x.lv === 'Q' && gone(U) > lost)) { back(U, s); return false; }
        now = L; x.done = true; return true;
      });
    });
    U.lack.forEach(function (k) { if (LACK[k.t] && !U.w.some(function (w) { return !w.del && k.re.test(w.t); })) tools(U, U.w[0], null, W).para(LACK[k.t]); });
  }
  function mark(w) { return w.mok ? w.mok + '.' : w.ho ? w.ho + '.' : w.h ? CIRC.charAt(w.h - 1) : ''; }

  // 결과: add 새로 넣을 조항, fix 고칠 조항(문서 차례), cond 해당하는 경우만 필요한 조항
  function build(R) {
    if (R.draft) return R.draft;
    var D = R.map, W = D.words || CHK.wordsOf(D), units = [], out = { add: [], fix: [], cond: [], word: W };
    function model(k) { var m = MODEL[k]; return m && { title: term(m[0], W), lines: m[1].map(function (t) { return term(t, W); }), src: m[2], note: m[3] || '' }; }
    function unit(a, s) {
      var u = units.filter(function (x) { return x.a === a && (D.mode !== 'para' || x.seg === s); })[0];
      if (!u) {
        var L = D.mode === 'para' ? (s ? [s] : a.segs.slice(0, 1)) : a.segs;
        units.push(u = { a: a, seg: D.mode === 'para' ? L[0] : null, w: L.map(function (y) { return { h: y.h, ho: y.ho, mok: y.mok, t: y.t, o: y.t, h0: y.h, s: y }; }), finds: [], lack: [], must: [], did: {}, ord: L[0] ? L[0].para : 0 });
      }
      return u;
    }
    R.must.forEach(function (m) {
      if (m.st === '있음') return;
      if (m.st === '일부') { var u = unit(m.a, null); u.must.push(m); m.lack.forEach(function (t) { u.lack.push({ t: t, re: CHK.lackOf(m.t, t) }); }); return; }
      out[m.st === '없음' ? 'add' : 'cond'].push({ must: m, finds: [], model: model(m.t) });
    });
    R.find.forEach(function (x) { if (x.a) unit(x.a, x.s).finds.push(x); else out.add.push({ must: null, finds: [x], model: x.id === '배우자유산' ? model('배우자 유산·사산휴가') : null }); });
    units.sort(function (a, b) { return a.ord - b.ord; }).forEach(function (U) {
      revise(R, U, W);
      out.fix.push({ at: CHK.nameOf(U.a, D) || (U.seg ? U.seg.para + '번째 문단' : ''), title: U.title && U.title !== U.a.title ? CHK.nameOf({ no: U.a.no, sub: U.a.sub, title: U.title, doc: U.a.doc }, D) : '', finds: U.finds, must: U.must, lines: lines(U), head: U.seg ? '' : U.a.head, org: (U.seg ? [U.seg] : U.a.segs).map(function (s) { return { t: s.raw, ho: !!(s.ho || s.mok) }; }) });
    });
    return (R.draft = out);
  }
  // 표에 보일 줄: { m 표시(①, 1.), o 지금 문구, t 고친 문구('' 이면 삭제), add, hit 지적된 줄 } 또는 { skip: '②~④' }
  function lines(U) {
    var out = [], hit = U.finds.map(function (x) { return x.s; }).filter(Boolean), run = [];
    function show(w) { return w.add || w.del || w.t !== w.o || (w.s && hit.indexOf(w.s) >= 0); }
    var open = {}; U.w.forEach(function (w) { if (show(w)) open[w.h] = 1; });
    function flush() { if (run.length) { var a = mark(run[0]), b = mark(run[run.length - 1]); out.push({ skip: run.length > 1 && a !== b ? a + '~' + b : a }); } run = []; }
    U.w.forEach(function (w) {
      if (show(w) || (open[w.h] && !w.ho && w.t.length < 160) || U.w.length === 1) { flush(); out.push({ m: mark(w), o: w.o, t: w.del ? '' : w.t, add: !!w.add, hit: hit.indexOf(w.s) >= 0 }); }
      else if (!w.ho || open[w.h]) run.push(w);
    });
    flush();
    return out;
  }
  var api = { build: build, term: term, FIX: FIX, LACK: LACK };
  if (node) module.exports = api; else root.NLRC_RULES_DRAFT = api;
})(this);
