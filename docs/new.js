// 24시간 안에 올라온 자료 표시(빨간 「New」). 모든 탭이 같이 씁니다. 다른 화면 스크립트보다 먼저 불러야 합니다.
// 올라온 시각은 자료를 갱신하는 도구가 적습니다(README 「New 표시」 참고).
//   사례: status.json 의 cases.added / 법령: laws/index.json·admrul.json 의 updatedAt, changes.json 의 addedAt
//   노동이슈: 그날 파일의 checkedAt / 자료 검색: guides/added.json / 업무자료 공유: 공개한 시각(date)
(function () {
  'use strict';
  var HOURS = 24, CASES = {};
  // 시간대가 없는 시각은 한국시간으로 봅니다. 날짜만 있는 값은 몇 시인지 알 수 없어 표시하지 않습니다.
  function is(ts) {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(ts || '')) return false;
    var t = Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(ts) ? ts : ts + '+09:00');
    return t > Date.now() - HOURS * 3600e3;
  }
  function badge(on) { return on ? ' <span class="new-b" title="24시간 안에 올라온 자료">New</span>' : ''; }
  // 새로 올라온 건수 문구. parts: [[이름, 건수, 단위], …]. 0건인 것은 빼고, 모두 0건이면 빈 글자
  function count(parts) {
    var a = parts.filter(function (p) { return p[1] > 0; });
    if (!a.length) return '';
    return '<span class="new-c"><span class="new-b">New</span> 24시간 안에 새로 올라온 ' + a.map(function (p) { return p[0] + ' <b>' + p[1].toLocaleString('ko-KR') + '</b>' + p[2]; }).join(', ') + '</span>';
  }
  // 사례는 status.json 에 묶음(올라온 시각 → 사건 열쇠 목록)으로 적혀 있습니다.
  var ready = fetch('status.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    var a = (d && d.cases && d.cases.added) || {};
    Object.keys(a).forEach(function (ts) { a[ts].forEach(function (k) { CASES[k] = ts; }); });
    return d;
  }).catch(function () { return null; });
  // 왼쪽 탭의 「New」: 탭마다 24시간 안에 올라온 자료가 있는지 가벼운 기록 파일로만 봅니다. 읽지 못하면 표시하지 않습니다.
  function get(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function some(list, key) { return (list || []).some(function (x) { return is(x[key]); }); }
  function recent(o) { return Object.keys(o && o.recent || {}).some(function (t) { return o.recent[t] > 0 && is(t); }); }
  var TAB = {
    case: function () { return ready.then(function () { return Object.keys(CASES).some(function (k) { return is(CASES[k]); }); }); },
    interp: function () {
      return Promise.all([get('interp/status.json'), get('prec/status.json')]).then(function (d) { return recent(d[0]) || Object.keys(d[1] || {}).some(function (k) { return recent(d[1][k]); }); });
    },
    guide: function () { return get('guides/added.json').then(function (d) { return Object.keys(d || {}).some(function (k) { return is(d[k][0]); }); }); },
    issue: function () {
      return get('issues/index.json').then(function (d) {
        if (!d) return false;
        var c = (d.counts || {})[(d.daily || [])[0]] || {};
        return (is(d.dailyCheckedAt) && (c.topics || 0) + (c.moel || 0) > 0) || is(d.weeklyCheckedAt);
      });
    },
    law: function () {                                                        // 개정 내용 파일은 커서, 앞의 둘에 새것이 없을 때만 받습니다
      return Promise.all([get('laws/index.json'), get('laws/admrul.json')]).then(function (d) {
        return d.some(function (x) { return x && some(x.laws, 'updatedAt'); }) || get('laws/changes.json').then(function (x) { return !!x && some(x.items, 'addedAt'); });
      });
    },
    share: function () { var S = window.NLRC_SHARE; return S ? S.call({ t: 'list' }).then(function (d) { return some(d.items, 'date'); }) : Promise.resolve(false); }
  };
  function tabs(fn) { Object.keys(TAB).forEach(function (m) { TAB[m]().then(function (on) { if (on) fn(m); }).catch(function () { }); }); }
  window.NLRC_NEW = {
    is: is,
    badge: function (ts) { return badge(is(ts)); },
    any: function (list) { return badge(list.some(is)); },
    isCase: function (key) { return is(CASES[key]); },
    count: count,
    tabs: tabs,
    ready: ready
  };
})();
