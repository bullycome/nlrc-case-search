// 접속 첫 화면 「업데이트 안내」 팝업 (데이터: updates.json, 추가는 tools/add-update.mjs)
// - 뉴스·판례·해석 건수는 갱신 도구가 적은 기록(issues/index.json 의 counts, prec/status.json·interp/status.json 의 added)에서 날마다 한 줄씩 만듭니다.
// - 비밀번호로 화면이 열린 뒤 한 번 띄웁니다.
// - 최근 7일 안의 항목이 없으면 띄우지 않습니다.
// - 「오늘 하루 보지 않음」을 체크하고 닫으면 24시간 동안 띄우지 않습니다(이 브라우저 기준).
(function () {
  'use strict';
  var DAYS = 7, KEY = 'nlrc-updates-hide-until';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function hidden() { try { return +localStorage.getItem(KEY) > Date.now(); } catch (e) { return false; } }
  if (hidden()) return;

  var css = '#updPop{position:fixed;inset:0;background:rgba(15,22,40,.45);display:flex;align-items:center;justify-content:center;z-index:265}' +
    '#updPop .ub{background:#fff;border-radius:14px;border-top:4px solid var(--brand,#0b7a33);width:520px;max-width:94vw;max-height:84vh;display:flex;flex-direction:column;box-shadow:0 14px 40px rgba(0,0,0,.2)}' +
    '#updPop .uh{display:flex;align-items:center;padding:14px 18px 10px;border-bottom:1px solid var(--line,#dde3da)}' +
    '#updPop .uh b{font-size:17px}#updPop .uh .x{margin-left:auto;border:0;background:none;font-size:22px;line-height:1;cursor:pointer;color:#888}' +
    '#updPop .uh .up{margin-left:8px;font-size:12px;color:var(--muted,#667)}' +
    '#updPop .uc{overflow:auto;padding:6px 18px 10px;font-size:14px;line-height:1.6}' +
    '#updPop .ud{margin:12px 0 4px;font-size:12.5px;font-weight:700;color:var(--muted,#667)}' +
    '#updPop ul{margin:0;padding:0;list-style:none}#updPop li{display:flex;gap:8px;padding:4px 0}' +
    '#updPop .ut{flex:0 0 auto;font-size:11.5px;padding:1px 8px;border-radius:999px;height:fit-content;margin-top:2px;background:#eef1f6;color:#334}' +
    '#updPop .ut.f{background:#e5f3e8;color:#0b6a2c}#updPop .ut.d{background:#e8eefc;color:#1d4fb8}' +
    '#updPop .uf{display:flex;align-items:center;gap:10px;padding:10px 18px;border-top:1px solid var(--line,#dde3da);font-size:13px}' +
    '#updPop .uf label{display:flex;align-items:center;gap:6px;cursor:pointer}#updPop .uf button{margin-left:auto;padding:6px 16px}';

  function kstToday() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  function fmtDate(s) { var p = s.split('-'); return p[0] + '. ' + (+p[1]) + '. ' + (+p[2]) + '.'; }

  function show(items) {
    if (hidden() || document.getElementById('updPop')) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var by = {}, dates = [];
    items.forEach(function (x) { if (!by[x.date]) { by[x.date] = []; dates.push(x.date); } by[x.date].push(x); });
    var h = '<div class="ub" role="dialog" aria-modal="true" aria-labelledby="updTitle"><div class="uh"><b id="updTitle">업데이트 안내</b><span class="up">최근 7일</span><button type="button" class="x" aria-label="닫기">×</button></div><div class="uc">' +
      dates.map(function (d) {
        return '<div class="ud">' + esc(fmtDate(d)) + '</div><ul>' + by[d].map(function (x) {
          return '<li><span class="ut ' + (x.type === '기능' ? 'f' : x.type === '자료' ? 'd' : '') + '">' + esc(x.type) + '</span><span>' + esc(x.text) + '</span></li>';
        }).join('') + '</ul>';
      }).join('') +
      '</div><div class="uf"><label><input type="checkbox" id="updHide"> 오늘 하루 보지 않음</label><button type="button" class="primary uclose">닫기</button></div></div>';
    var m = document.createElement('div'); m.id = 'updPop'; m.innerHTML = h;
    document.body.appendChild(m);
    function close() {
      if (document.getElementById('updHide').checked) { try { localStorage.setItem(KEY, String(Date.now() + 24 * 3600e3)); } catch (e) { } }
      m.remove(); document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.x') || e.target.closest('.uclose')) close(); });
    document.addEventListener('keydown', onKey);
    m.querySelector('.uclose').focus();
  }

  // 비밀번호 화면(#lock)이 닫힌 뒤에 띄웁니다.
  function whenUnlocked(fn) {
    var lock = document.getElementById('lock');
    var open = function () { return !lock || lock.style.display === 'none' || !document.body.contains(lock); };
    if (open()) return fn();
    var ob = new MutationObserver(function () { if (open()) { ob.disconnect(); fn(); } });
    ob.observe(lock, { attributes: true, attributeFilter: ['style'] });
    ob.observe(document.body, { childList: true });
  }

  function getJson(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function n(v) { return Number(v).toLocaleString('ko-KR') + '건'; }
  // 날짜별 건수 → 안내 줄. 0건인 것은 적지 않습니다.
  function counted(issues, prec, interp) {
    var out = [], add = function (date, text, order) { out.push({ date: date, type: '자료', text: text, order: order }); };
    var C = (issues && issues.counts) || {};
    Object.keys(C).forEach(function (d) {
      var c = C[d], a = [];
      if (c.topics) a.push('뉴스 ' + n(c.topics) + '(관련 기사 ' + n(c.articles) + ')');
      if (c.moel) a.push('고용노동부 보도자료·공지 등 ' + n(c.moel));
      if (a.length) add(d, '최근 노동이슈 추가: ' + a.join(', '), 1);
    });
    var P = {};
    Object.keys(prec || {}).forEach(function (k) {
      var by = prec[k].added || {};
      Object.keys(by).forEach(function (d) { (P[d] = P[d] || []).push([prec[k].title, by[d]]); });
    });
    Object.keys(P).forEach(function (d) {
      var sum = P[d].reduce(function (s, x) { return s + x[1]; }, 0);
      var parts = P[d].map(function (x) { return x[0] + ' ' + n(x[1]); }).join(', ');
      add(d, P[d].length > 1 ? '판례·결정례 ' + n(sum) + ' 추가: ' + parts : parts + ' 추가', 2);
    });
    var I = (interp && interp.added) || {};
    Object.keys(I).forEach(function (d) { add(d, '행정해석·법령해석례 ' + n(I[d]) + ' 추가', 3); });
    return out;
  }
  // 같은 날짜 안에서는 사례 → 뉴스 → 판례 → 해석 건수를 먼저, 나머지는 적힌 순서대로 보여 줍니다.
  function rank(x) { return x.order || (/^노동위원회 사례 [\d,]+건/.test(x.text) ? 0 : 9); }

  Promise.all(['updates.json', 'issues/index.json', 'prec/status.json', 'interp/status.json'].map(getJson)).then(function (r) {
    var all = ((r[0] && r[0].items) || []).concat(counted(r[1], r[2], r[3]));
    var cut = new Date(Date.parse(kstToday()) - (DAYS - 1) * 864e5).toISOString().slice(0, 10);
    var items = all.filter(function (x) { return x && x.date >= cut && x.text; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : rank(a) - rank(b); });
    if (items.length) whenUnlocked(function () { setTimeout(function () { show(items); }, 300); });
  }).catch(function () { });
})();
