// 로그인 화면 왼쪽의 「공지·업데이트」 칸(login-scene.js 의 NLRC_BOARD)에 넣을 최근 업데이트 (데이터: updates.json, 추가는 tools/add-update.mjs)
// - 뉴스·판례·해석 건수는 갱신 도구가 적은 기록(issues/index.json 의 counts, prec/status.json·interp/status.json 의 added)에서 날마다 한 줄씩 만듭니다.
// - 로그인하지 않은 사람도 봅니다. 로그인한 뒤 뜨던 「업데이트 안내」 팝업은 없앴습니다(노무사님 요청, 2027. 1. 2.). 그 자리에는 오늘 브리핑(brief.js)이 뜹니다.
(function () {
  'use strict';
  var DAYS = 7;
  function kstToday() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }

  function getJson(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function n(v) { return Number(v).toLocaleString('ko-KR') + '건'; }
  // 날짜별 건수 → 안내 줄. 0건인 것은 적지 않습니다.
  function counted(issues, prec, interp) {
    var out = [], add = function (date, text, order) { out.push({ date: date, type: '자료', text: text, order: order }); };
    var C = (issues && issues.counts) || {};
    Object.keys(C).forEach(function (d) {
      var c = C[d], a = [];
      if (c.topics) a.push('뉴스 ' + n(c.topics));
      if (c.moel) a.push('고용노동부 보도자료 등 ' + n(c.moel));
      if (a.length) add(d, a.join(', ') + ' 추가', 1);
    });
    var P = {};
    Object.keys(prec || {}).forEach(function (k) {
      var by = prec[k].added || {};
      Object.keys(by).forEach(function (d) { (P[d] = P[d] || []).push([prec[k].title, by[d]]); });
    });
    Object.keys(P).forEach(function (d) {
      add(d, P[d].map(function (x) { return x[0] + ' ' + n(x[1]); }).join(', ') + ' 추가', 2);
    });
    var I = (interp && interp.added) || {};
    Object.keys(I).forEach(function (d) { add(d, '행정해석·법령해석례 ' + n(I[d]) + ' 추가', 3); });
    return out;
  }

  Promise.all(['updates.json', 'issues/index.json', 'prec/status.json', 'interp/status.json'].map(getJson)).then(function (r) {
    var all = ((r[0] && r[0].items) || []).concat(counted(r[1], r[2], r[3]));
    var cut = new Date(Date.parse(kstToday()) - (DAYS - 1) * 864e5).toISOString().slice(0, 10);
    if (window.NLRC_BOARD) window.NLRC_BOARD(all, cut);
    // 시행일이 아직 지나지 않은 약관 개정은 로그인 뒤 오늘 브리핑에 계속 보여 줍니다(약관 제10조의 사전 안내). 로그인 화면의 칸에는 약관 안내가 나오지 않습니다
    var terms = all.filter(function (x) { return x.type === '안내' && /약관/.test(x.text || ''); }), on = {};
    terms.forEach(function (x) { var m = /(\d{4})\. (\d+)\. (\d+)\. 시행/.exec(x.text); if (m && new Date(Date.UTC(m[1], m[2] - 1, m[3])).toISOString().slice(0, 10) > kstToday()) on[x.date] = 1; });
    window.NLRC_TERMS = terms.filter(function (x) { return on[x.date]; }).map(function (x) { return x.text; });
  }).catch(function () { });
})();
