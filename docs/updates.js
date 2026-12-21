// 접속 첫 화면 「업데이트 안내」 팝업 (데이터: updates.json, 추가는 tools/add-update.mjs)
// - 비밀번호로 화면이 열린 뒤 한 번 띄웁니다.
// - 최근 7일 안의 항목이 없으면 띄우지 않습니다.
// - 「오늘 하루 보지 않음」을 체크하고 닫으면 24시간 동안 띄우지 않습니다(이 브라우저 기준).
(function () {
  'use strict';
  var DAYS = 7, KEY = 'nlrc-updates-hide-until';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function hidden() { try { return +localStorage.getItem(KEY) > Date.now(); } catch (e) { return false; } }
  if (hidden()) return;

  var css = '#updPop{position:fixed;inset:0;background:rgba(15,22,40,.45);display:flex;align-items:center;justify-content:center;z-index:160}' +
    '#updPop .ub{background:#fff;border-radius:14px;border-top:4px solid var(--brand,#0b7a33);width:520px;max-width:94vw;max-height:84vh;display:flex;flex-direction:column;box-shadow:0 14px 40px rgba(0,0,0,.2)}' +
    '#updPop .uh{display:flex;align-items:center;padding:14px 18px 10px;border-bottom:1px solid var(--line,#dde3da)}' +
    '#updPop .uh b{font-size:17px}#updPop .uh .x{margin-left:auto;border:0;background:none;font-size:22px;line-height:1;cursor:pointer;color:#888}' +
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
    var h = '<div class="ub" role="dialog" aria-modal="true" aria-labelledby="updTitle"><div class="uh"><b id="updTitle">업데이트 안내</b><button type="button" class="x" aria-label="닫기">×</button></div><div class="uc">' +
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

  fetch('updates.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d || !d.items) return;
    var cut = new Date(Date.parse(kstToday()) - (DAYS - 1) * 864e5).toISOString().slice(0, 10);
    var items = d.items.filter(function (x) { return x && x.date >= cut && x.text; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    if (items.length) whenUnlocked(function () { setTimeout(function () { show(items); }, 300); });
  }).catch(function () { });
})();
