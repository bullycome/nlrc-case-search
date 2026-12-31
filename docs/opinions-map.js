// 「의견서 찾기」 탭의 목차 지도(window.NLRC_OPMAP). 끌어서 상하좌우로 옮기고, 휠·단추·두 손가락으로 확대합니다.
// 책의 목차처럼 권 > 장 > 조문을 좌우 두 단에 늘어놓고, 왼쪽 장 목록을 누르면 그 장으로 옮깁니다. 첫 화면과 「목차 고르기」 창이 같은 지도를 씁니다. 목차는 opinions-toc.js 에 있습니다.
(function () {
  'use strict';
  var TOC = window.NLRC_OPTOC, ETC = window.NLRC_OPREAD.ETC;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var NAV = 206, BAR = 52, LEFT = 4;                          // LEFT: 왼쪽 단에 놓는 장의 수(서론, 제1장~제3장, 모두 넷). 나머지는 오른쪽 단
  var AREAS = TOC.map(function (c) { return { vol: c.vol, name: c.name, items: c.items }; }).concat([{ vol: 0, name: ETC, items: [[ETC, '노동조합법, 파견법 등', 0]] }]);
  var INFO = {}; AREAS.forEach(function (A) { A.items.forEach(function (t) { INFO[t[0]] = { no: t[0], title: t[1], vol: A.vol, ch: A.name, page: t[2], area: A }; }); });
  // 장 번호, 이름, 조문 범위(모두 목차에 있는 말)
  AREAS.forEach(function (A) {
    var m = /^(제\d+장(?:의\d+)?)\s+(.+)$/.exec(A.name), N = []; A.no = m ? m[1] : ''; A.nm = m ? m[2] : A.name;
    A.items.forEach(function (t) { (t[0].match(/제\d+조(?:의\d+)?/g) || []).forEach(function (k) { var d = k.match(/\d+/g); N.push([+d[0] * 100 + +(d[1] || 0), k]); }); });
    N.sort(function (a, b) { return a[0] - b[0]; }); A.range = !N.length ? '' : N[0][1] === N[N.length - 1][1] ? N[0][1] : N[0][1] + '~' + N[N.length - 1][1];
  });
  function label(id) { var t = INFO[id]; return !t || id === ETC ? ETC : t.title ? id + ' ' + t.title : id; }

  // o: { pick: 고르기 창인지, mute: 건수를 보이지 않을지, count(id) → 건수, on(id) → 누른 목차, picked(id) → 골랐는지 }
  function mount(box, o) {
    var z = 1, x = 0, y = 0, fitZ = 1, moved = false, P = {}, last = null, gone = false;
    box.className = 'op-map' + (o.pick ? ' pick' : '') + (o.mute ? ' mute' : ''); box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', '목차 지도. 화살표로 옮기고 더하기와 빼기로 확대합니다');
    var volOf = function (v) { return v ? '제' + v + '권' : ''; };
    function sheet(from, to) {                                 // 책의 목차처럼 권 > 장 > 조문 순서로 한 단을 채웁니다
      return '<div class="op-sheet">' + AREAS.slice(from, to).map(function (A, k) {
        var i = from + k, first = A.vol && (!k || AREAS[i - 1].vol !== A.vol);
        return (first ? '<div class="op-vol v' + A.vol + '">근로기준법 주해 ' + volOf(A.vol) + (i && AREAS[i - 1].vol === A.vol ? ' (이어짐)' : '') + '</div>' : '') +
          '<section class="op-area v' + A.vol + '" data-area="' + i + '"><h3>' + (A.no ? '<small>' + esc(A.no) + '</small>' : '') + esc(A.nm) + '<span>' + esc(A.range) + '</span></h3>' +
          A.items.map(function (t) {
            var dead = /^삭제/.test(t[1]), solo = t[0] === t[1] || !t[1];
            return '<button type="button" class="op-row" data-id="' + esc(t[0]) + '"' + (dead ? ' disabled' : '') + ' title="' + esc(label(t[0]) + (A.vol ? ' (주해 제' + A.vol + '권 ' + t[2] + '쪽)' : '')) + '"><span class="n"><b>' + esc(t[0]) + '</b>' + (solo ? '' : ' ' + esc(t[1])) + '</span><u></u>' + (dead ? '' : '<span class="c"></span>') + '</button>';
          }).join('') + '</section>';
      }).join('') + '</div>';
    }
    box.innerHTML = '<div class="op-world">' + sheet(0, LEFT) + sheet(LEFT, AREAS.length) + '</div>' +
      '<nav class="op-nav" aria-label="장 바로가기">' + AREAS.map(function (A, i) { return (A.vol && (!i || AREAS[i - 1].vol !== A.vol) ? '<div class="v' + A.vol + '">' + volOf(A.vol) + '</div>' : '') + '<button type="button" data-nav="' + i + '" class="v' + A.vol + '" title="' + esc(A.name) + '">' + (A.no ? '<b>' + esc(A.no.replace(/^제/, '')) + '</b>' : '') + '<span>' + esc(A.nm) + '</span><i></i></button>'; }).join('') + '</nav>' +
      '<div class="op-bar"><em>끌어서 이동, 휠로 확대</em><div class="op-zoom"><button type="button" data-z="in" aria-label="확대" title="확대">＋</button><button type="button" data-z="out" aria-label="축소" title="축소">－</button><button type="button" data-z="fit" title="처음 크기와 자리로">처음 화면</button></div></div>';
    var world = box.firstChild;
    var W = 0, H = 0;
    function left() { return box.clientWidth > 900 ? NAV : 0; }  // 왼쪽 장 목록의 폭(좁은 화면에서는 없음)
    function clamp() {                                         // 목차가 화면 밖으로 다 나가지 않게
      var w = box.clientWidth, h = box.clientHeight, m = 160, l = left();
      x = Math.min(w - m, Math.max(l + m - W * z, x)); y = Math.min(h - m - BAR, Math.max(m - H * z, y));
    }
    function draw(ease) {
      clamp(); world.classList.toggle('ease', !!ease);
      world.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')';
    }
    function middle() { var l = left(), w = box.clientWidth - l; return l + (w - W * z) / 2; }
    function fit(ease) {                                       // 두 단이 가로로 꽉 차게. 좁은 화면에서는 한 단으로 이어 놓음
      var w = box.clientWidth - left(); if (!w) return; box.classList.toggle('narrow', w < 700); world.style.width = w < 700 ? w - 20 + 'px' : ''; W = world.offsetWidth; H = world.offsetHeight;
      fitZ = w < 700 ? 1 : Math.min(1.25, (w - 40) / W); z = fitZ; x = middle(); y = 18; draw(ease);
    }
    function zoom(k, cx, cy, ease) {
      if (cx === undefined) { cx = (box.clientWidth + left()) / 2; cy = (box.clientHeight - BAR) / 2; }
      var n = Math.min(2.2, Math.max(Math.min(fitZ, .3), z * k)); x = cx - (cx - x) * n / z; y = cy - (cy - y) * n / z; z = n; draw(ease);
    }
    function goArea(i) {
      var s = world.querySelector('[data-area="' + i + '"]'); z = Math.max(z, fitZ); if (z > fitZ * 1.3) z = fitZ;
      var v = s.previousElementSibling, top = v && v.classList.contains('op-vol') ? v : s; x = middle(); y = 18 - top.offsetTop * z; draw(true);
      s.classList.remove('hit'); void s.offsetWidth; s.classList.add('hit');
    }
    function rowOf(id) { return [].filter.call(world.querySelectorAll('.op-row'), function (b) { return b.dataset.id === id; })[0]; }
    function go(id, flash) {
      var b = rowOf(id); if (!b) return;
      z = Math.max(z, fitZ); x = W * z <= box.clientWidth - left() ? middle() : (box.clientWidth + left()) / 2 - (b.offsetLeft + b.offsetWidth / 2) * z;
      y = (box.clientHeight - BAR) / 2 - (b.offsetTop + b.offsetHeight / 2) * z; draw(true);
      if (flash) { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
    }
    function refresh() {
      world.querySelectorAll('.op-row').forEach(function (b) {
        var n = o.count(b.dataset.id), c = b.querySelector('.c'); if (!c) return;
        c.textContent = n ? '의견서 ' + n : o.pick || o.mute ? '' : '의견서'; b.classList.toggle('has', !!n);
        if (o.pick) { var on = o.picked(b.dataset.id); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }
      });
      box.querySelectorAll('[data-nav]').forEach(function (b) {
        var A = AREAS[+b.dataset.nav], n = o.areaCount(A.items.map(function (t) { return t[0]; }));
        b.querySelector('i').textContent = n || ''; b.classList.toggle('sel', !!(o.pick && A.items.some(function (t) { return o.picked(t[0]); })));
      });
    }
    // 끌기와 두 손가락 확대. 조금이라도 끌었으면 누른 것으로 보지 않습니다
    box.addEventListener('pointerdown', function (e) {
      if (e.button || e.target.closest('.op-zoom,.op-nav')) return;
      if (!Object.keys(P).length) moved = false;
      P[e.pointerId] = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }; last = null;
    });
    function move(e) {
      if (gone || !box.isConnected) { window.removeEventListener('pointermove', move); return; }
      var p = P[e.pointerId]; if (!p) return;
      var K = Object.keys(P), dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (!moved && Math.hypot(p.x - p.sx, p.y - p.sy) < 6 && K.length < 2) return;
      moved = true; box.classList.add('drag');
      if (K.length >= 2) {
        var a = P[K[0]], b = P[K[1]], d = Math.hypot(a.x - b.x, a.y - b.y), r = box.getBoundingClientRect(), cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
        if (last) { x += cx - last.x; y += cy - last.y; zoom(d / last.d, cx, cy); }
        last = { d: d || 1, x: cx, y: cy }; return;
      }
      x += dx; y += dy; draw();
    }
    function up(e) { if (gone || !box.isConnected) { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); return; } delete P[e.pointerId]; last = null; if (!Object.keys(P).length) box.classList.remove('drag'); }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    box.addEventListener('wheel', function (e) { if (e.target.closest('.op-nav')) return; e.preventDefault(); var r = box.getBoundingClientRect(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY * 30 : e.deltaY)) * (e.ctrlKey ? .008 : .0018)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (moved && e.detail) { moved = false; return; }
      if (!b) return;
      if (b.dataset.z) return b.dataset.z === 'fit' ? fit(true) : zoom(b.dataset.z === 'in' ? 1.35 : 1 / 1.35, undefined, undefined, true);
      if (b.dataset.nav) return goArea(b.dataset.nav);
      if (b.dataset.id) o.on(b.dataset.id);
    });
    box.addEventListener('keydown', function (e) {
      var s = 70, k = { ArrowLeft: [s, 0], ArrowRight: [-s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key];
      if (k) { x += k[0]; y += k[1]; draw(); } else if (e.key === '+' || e.key === '=') zoom(1.2); else if (e.key === '-') zoom(1 / 1.2); else if (e.key === '0') fit(true); else return;
      e.preventDefault();
    });
    // Tab 으로 조문을 옮겨 다니면 그 자리로 지도를 옮깁니다(브라우저가 틀 안을 밀어 놓지 않게 되돌림)
    box.addEventListener('focusin', function (e) { box.scrollLeft = box.scrollTop = 0; if (e.target.classList.contains('op-row') && e.target.matches(':focus-visible')) go(e.target.dataset.id); });
    box.addEventListener('scroll', function () { box.scrollLeft = box.scrollTop = 0; });
    var size = '', ro = window.ResizeObserver && new ResizeObserver(function () { var s = box.clientWidth + 'x' + box.clientHeight; if (box.clientWidth && s !== size) { size = s; fit(); } }); if (ro) ro.observe(box); else fit();
    refresh();
    return { refresh: refresh, go: function (id) { go(id, true); }, fit: fit, off: function () { gone = true; if (ro) ro.disconnect(); } };
  }
  window.NLRC_OPMAP = { mount: mount, label: label, info: INFO, ids: Object.keys(INFO) };
})();
