// 「의견서 찾기」 탭의 목차 지도(window.NLRC_OPMAP). 끌어서 상하좌우로 옮기고, 휠·단추·두 손가락으로 확대합니다.
// 멀리서 보면 장 이름만, 가까이 가면 조문이 보입니다. 첫 화면과 「목차 고르기」 창이 같은 지도를 씁니다. 목차는 opinions-toc.js 에 있습니다.
(function () {
  'use strict';
  var TOC = window.NLRC_OPTOC, ETC = window.NLRC_OPREAD.ETC;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var CW = 350, RH = 42, HEAD = 56, GAP = 24, BAR = 52;
  var AREAS = TOC.map(function (c) { return { vol: c.vol, name: c.name, items: c.items }; }).concat([{ vol: 0, name: ETC, items: [[ETC, '노동조합법, 파견법 등', 0]] }]);
  // 지도에서의 자리: 줄마다 [세로로 쌓을 장들], 장마다 [번호, 칸 수]
  var PLAN = [[[[0, 1], [1, 2]], [[2, 3]], [[3, 2]]], [[[4, 2]], [[5, 2]], [[6, 1], [7, 1], [8, 1]], [[9, 2]]]], SIDE = [[10, 1], [11, 1], [12, 1], [13, 1]], W = 0, H = 0;
  // 장마다 필요한 크기를 잡은 뒤, 줄과 기둥의 끝이 나란하도록 남는 자리를 나눠 줍니다
  (function () {
    var y = 0;
    PLAN.forEach(function (row) { row.forEach(function (st) { st.forEach(function (a) { size(a); }); st.w = Math.max.apply(null, st.map(function (a) { return AREAS[a[0]].w; })); st.h = tall(st); }); W = Math.max(W, row.reduce(function (n, st) { return n + st.w; }, GAP * (row.length - 1))); });
    function size(a) { var A = AREAS[a[0]]; A.cols = a[1]; A.w = a[1] * CW + 24; A.h = Math.max(150, HEAD + Math.ceil(A.items.length / a[1]) * RH + 16); }
    function tall(st) { return st.reduce(function (n, a) { return n + AREAS[a[0]].h; }, GAP * (st.length - 1)); }
    function stack(st, x, y0, w, h) { var more = (h - tall(st)) / st.length; st.forEach(function (a) { var A = AREAS[a[0]]; A.x = x; A.y = y0; A.w = w; A.h += more; y0 += A.h + GAP; }); }
    PLAN.forEach(function (row) {
      var x = 0, h = Math.max.apply(null, row.map(function (st) { return st.h; })), more = (W - row.reduce(function (n, st) { return n + st.w; }, GAP * (row.length - 1))) / row.length;
      row.forEach(function (st) { stack(st, x, y, st.w + more, h); x += st.w + more + GAP; }); y += h + GAP;
    });
    H = y - GAP; SIDE.forEach(size); H = Math.max(H, tall(SIDE)); stack(SIDE, W + GAP, 0, AREAS[SIDE[0][0]].w, H); W += GAP + AREAS[SIDE[0][0]].w;
  })();
  // 멀리서 볼 때 쓰는 글: 장 번호, 이름, 조문 범위, 그 장의 제목들(모두 목차에 있는 말)
  AREAS.forEach(function (A) {
    var m = /^(제\d+장(?:의\d+)?)\s+(.+)$/.exec(A.name), N = []; A.no = m ? m[1] : ''; A.nm = m ? m[2] : A.name;
    A.items.forEach(function (t) { (t[0].match(/제\d+조(?:의\d+)?/g) || []).forEach(function (k) { var d = k.match(/\d+/g); N.push([+d[0] * 100 + +(d[1] || 0), k]); }); });
    N.sort(function (a, b) { return a[0] - b[0]; }); A.range = !N.length ? '' : N[0][1] === N[N.length - 1][1] ? N[0][1] : N[0][1] + '~' + N[N.length - 1][1];
    A.topics = A.items.map(function (t) { return t[1]; }).filter(function (t, i, a) { return t && !/^삭제/.test(t) && a.indexOf(t) === i; }).join('\u00a0· ');
  });
  var INFO = {}; AREAS.forEach(function (A) { A.items.forEach(function (t) { INFO[t[0]] = { no: t[0], title: t[1], vol: A.vol, ch: A.name, page: t[2], area: A }; }); });
  function label(id) { var t = INFO[id]; return !t || id === ETC ? ETC : t.title ? id + ' ' + t.title : id; }

  // o: { pick: 고르기 창인지, mute: 건수를 보이지 않을지, count(id) → 건수, on(id) → 누른 목차, picked(id) → 골랐는지 }
  function mount(box, o) {
    var z = 1, x = 0, y = 0, fitZ = 1, moved = false, P = {}, last = null, gone = false;
    box.className = 'op-map' + (o.pick ? ' pick' : ''); box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', '목차 지도. 화살표로 옮기고 더하기와 빼기로 확대합니다');
    box.innerHTML = '<div class="op-world" style="width:' + W + 'px;height:' + H + 'px">' + AREAS.map(function (A, i) {
      return '<section class="op-area v' + A.vol + '" data-area="' + i + '" style="left:' + A.x + 'px;top:' + A.y + 'px;width:' + A.w + 'px;height:' + A.h + 'px"><h3>' + (A.no ? '<small>' + esc(A.no) + '</small>' : '') + esc(A.nm) + '<span>' + esc(A.range) + '</span></h3><div class="op-rows" style="grid-template-columns:repeat(' + A.cols + ',1fr);grid-template-rows:repeat(' + Math.ceil(A.items.length / A.cols) + ',' + RH + 'px)">' +
        A.items.map(function (t) {
          var dead = /^삭제/.test(t[1]);
          return '<button type="button" class="op-row" data-id="' + esc(t[0]) + '"' + (dead ? ' disabled' : '') + ' title="' + esc(label(t[0]) + (A.vol ? ' (주해 제' + A.vol + '권 ' + t[2] + '쪽)' : '')) + '"><span class="n">' + (t[0] === t[1] || !t[1] ? '<b>' + esc(t[0]) + '</b>' : '<b>' + esc(t[0]) + '</b> ' + esc(t[1])) + '</span>' + (dead ? '' : '<span class="c"></span>') + '</button>';
        }).join('') + '</div><button type="button" class="op-far' + (A.w < 500 ? ' s' : '') + '" tabindex="-1" aria-label="' + esc(A.name) + '"><small>' + esc([A.no, A.w < 500 && (A.no + A.range).length > 17 ? '' : A.range].filter(Boolean).join('  ') || (A.vol ? '제' + A.vol + '권' : '기타')) + '</small><b>' + esc(A.nm) + '</b>' + (A.w < 500 && A.h < 330 ? '' : '<span>' + esc(A.topics) + '</span>') + '<i></i></button></section>';
    }).join('') + '</div><div class="op-bar"><div class="op-vols"><span class="v1">제1권</span><span class="v2">제2권</span><span class="v3">제3권</span><em>끌어서 이동, 휠로 확대</em></div><div class="op-zoom"><button type="button" data-z="in" aria-label="확대" title="확대">＋</button><button type="button" data-z="out" aria-label="축소" title="축소">－</button><button type="button" data-z="fit" title="전체 보기">전체 보기</button></div></div>';
    var world = box.firstChild;
    function clamp() {                                         // 지도가 화면 밖으로 다 나가지 않게
      var w = box.clientWidth, h = box.clientHeight, m = 120;
      x = Math.min(w - m, Math.max(m - W * z, x)); y = Math.min(h - m, Math.max(m - H * z, y));
    }
    function draw(ease) {
      clamp(); world.classList.toggle('ease', !!ease);
      world.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')';
      box.classList.toggle('far', z < .56); world.style.setProperty('--inv', 1 / z);
    }
    function fit(ease) { var w = box.clientWidth, h = box.clientHeight; if (!w) return; fitZ = Math.min((w - 32) / W, (h - 16 - BAR) / H); z = Math.max(fitZ, .4); x = z > fitZ ? 16 : (w - W * z) / 2;      /* 아래쪽 단추 자리는 비워 둡니다 */ y = Math.max(16, (h - BAR - H * z) / 2); draw(ease); }
    function zoom(k, cx, cy, ease) {
      if (cx === undefined) { cx = box.clientWidth / 2; cy = box.clientHeight / 2; }
      var n = Math.min(2, Math.max(Math.min(fitZ, .3), z * k)); x = cx - (cx - x) * n / z; y = cy - (cy - y) * n / z; z = n; draw(ease);
    }
    function goArea(A) { var w = box.clientWidth, h = box.clientHeight - BAR; z = Math.max(.72, Math.min(1.1, (w - 40) / A.w, (h - 40) / A.h)); x = A.w * z < w ? (w - A.w * z) / 2 - A.x * z : 20 - A.x * z; y = A.h * z < h ? (h - A.h * z) / 2 - A.y * z : 20 - A.y * z; draw(true); }
    function rowOf(id) { return [].filter.call(world.querySelectorAll('.op-row'), function (b) { return b.dataset.id === id; })[0]; }
    function go(id, flash) {
      var b = rowOf(id); if (!b) return; var A = INFO[id].area, r = b.parentNode;
      z = Math.max(z, 1); x = box.clientWidth / 2 - (A.x + r.offsetLeft + b.offsetLeft - r.offsetLeft + b.offsetWidth / 2) * z; y = box.clientHeight / 2 - (A.y + b.offsetTop + RH / 2) * z; draw(true);
      if (flash) { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
    }
    function refresh() {
      world.querySelectorAll('.op-row').forEach(function (b) {
        var n = o.count(b.dataset.id), c = b.querySelector('.c'); if (!c) return;
        c.textContent = n ? '의견서 ' + n : o.pick || o.mute ? '' : '의견서'; b.classList.toggle('has', !!n);
        if (o.pick) { var on = o.picked(b.dataset.id); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }
      });
      world.querySelectorAll('.op-area').forEach(function (s) {
        var A = AREAS[+s.dataset.area], n = o.areaCount(A.items.map(function (t) { return t[0]; })), sel = o.pick && A.items.some(function (t) { return o.picked(t[0]); });
        s.querySelector('.op-far i').textContent = n ? '의견서 ' + n : ''; s.classList.toggle('sel', !!sel);
      });
    }
    // 끌기와 두 손가락 확대. 조금이라도 끌었으면 누른 것으로 보지 않습니다
    box.addEventListener('pointerdown', function (e) {
      if (e.button || e.target.closest('.op-zoom')) return;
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
    box.addEventListener('wheel', function (e) { e.preventDefault(); var r = box.getBoundingClientRect(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY * 30 : e.deltaY)) * (e.ctrlKey ? .008 : .0018)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (moved && e.detail) { moved = false; return; }
      if (!b) return;
      if (b.dataset.z) return b.dataset.z === 'fit' ? fit(true) : zoom(b.dataset.z === 'in' ? 1.35 : 1 / 1.35, undefined, undefined, true);
      if (b.classList.contains('op-far')) return goArea(AREAS[+b.parentNode.dataset.area]);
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
