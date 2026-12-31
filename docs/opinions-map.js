// 「법인 의견서」 탭의 목차 책(window.NLRC_OPMAP). 법령마다 한 권인 목차(근로기준법은 주해 목차, 나머지는 조문)를 펼친 책처럼 두 쪽씩 보여 주고 책장을 넘깁니다.
// 양옆 단추, 쪽의 빈 곳, 화살표 키, 휴대폰의 옆으로 밀기로 넘기고, 왼쪽 장 목록을 누르면 그 장이 있는 쪽을 폅니다. 끌어서 옮기기와 확대는 없습니다.
// 첫 화면과 「목차 고르기」 창이 같은 책을 씁니다. 목차는 opinions-toc.js(근로기준법 주해)와 opinions-laws.js(노동조합법, 기간제/파견법)에 있습니다.
(function () {
  'use strict';
  var TOC = window.NLRC_OPTOC, ETC = window.NLRC_OPREAD.ETC;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ROW = 29, ROWN = 34, HEAD = 46, GAP = 20, FLIP = 1000, STRIPS = 12, LAG = .55;     // 조문 한 줄(휴대폰은 ROWN)과 장 제목의 높이, 장 사이 간격, 넘기는 시간(ms), 낱장을 나누는 수, 책등 쪽이 늦게 따라오는 정도. 높이는 opinions.css 와 맞춥니다
  // BOOKS[0] 근로기준법, [1] 노동조합법, [2] 기간제/파견법, [3] 기타 법령. 장(area)의 vol 은 색과 새 쪽을 나누는 번호, part 는 장 목록의 머리말, run 은 쪽 위의 책 이름입니다
  // 목차 값(id)은 근로기준법은 「제60조」, 다른 법은 「노동조합법 제81조」처럼 법 이름을 붙입니다. 저장되는 값이라 바꾸면 안 됩니다
  var BOOKS = [TOC.map(function (c) { return { vol: c.vol, part: '제' + c.vol + '권', run: '근로기준법 주해 제' + c.vol + '권', name: c.name, items: c.items }; })]
    .concat(window.NLRC_OPLAWS.map(function (b, n) {
      return [].concat.apply([], b.laws.map(function (l, i) { return l.ch.map(function (c) { return { vol: n ? i * 2 + 1 : 2, part: l.part, run: l.name, law: l, name: c.name, items: c.items.map(function (t) { return [l.abbr + ' ' + t[0], t[1], 0]; }) }; }); }));
    }));
  // [3] 기타 법령. 법률 하나가 한 줄이고, 두 쪽에 반씩 나눕니다(half). 맨 끝에 어디에도 맞지 않는 의견서 자리를 둡니다
  var REST = window.NLRC_OPREST; BOOKS.push([{ vol: 2, part: '', run: '기타 법령', name: '기타 법령', half: Math.ceil(REST.length / 2), items: REST.map(function (r) { return [r[0], r[1].replace(/\s/g, '') === r[0] ? '' : r[1], 0]; }) }, { vol: 0, part: '', run: '기타 법령', name: '그 밖', items: [[ETC, '', 0]] }]);
  var INFO = {}; BOOKS.forEach(function (B, n) { B.forEach(function (A) { A.items.forEach(function (t) { INFO[t[0]] = { no: A.law ? t[0].slice(A.law.abbr.length + 1) : t[0], title: t[1], vol: A.vol, ch: A.name, page: t[2], book: n, law: A.law }; }); }); });
  // 장 번호, 이름, 조문 범위(모두 목차에 있는 말)
  BOOKS.forEach(function (B) { B.forEach(function (A) {
    var m = /^(제\d+장(?:의\d+)?)\s+(.+)$/.exec(A.name), s = m && /^.+?\s(제\d+절)\s+(.+)$/.exec(m[2]); if (s) m = [0, m[1] + ' ' + s[1], s[2]];
    var N = []; A.no = m ? m[1] : ''; A.nm = m ? m[2] : A.name;
    A.items.forEach(function (t) { (t[0].match(/제\d+조(?:의\d+)?/g) || []).forEach(function (k) { var d = k.match(/\d+/g); N.push([+d[0] * 100 + +(d[1] || 0), k]); }); });
    N.sort(function (a, b) { return a[0] - b[0]; }); A.range = !N.length ? '' : N[0][1] === N[N.length - 1][1] ? N[0][1] : N[0][1] + '~' + N[N.length - 1][1];
  }); });
  function label(id) { var t = INFO[id]; return !t || id === ETC ? ETC : t.title && t.book < 3 ? id + ' ' + t.title : id; }

  // 높이 h 인 쪽에 권 > 장 > 조문을 차례로 채웁니다. 권이 바뀌면 새 쪽에서 시작합니다. → [{ vol, parts: [{ i: 장 번호, from, to }] }]
  function paginate(AREAS, h, row, two) {
    var out = [], pg = null, left = 0;
    function turn(v) { pg = { vol: v, parts: [] }; out.push(pg); left = h; }
    AREAS.forEach(function (A, i) {
      if (!pg || A.vol && A.vol !== pg.vol) turn(A.vol);
      for (var k = 0; k < A.items.length;) {
        var top = (pg.parts.length ? GAP : 0) + HEAD, n = Math.floor((left - top) / row), rest = A.items.length - k;
        if (n < Math.min(rest, 3) && pg.parts.length) { turn(A.vol || pg.vol); continue; }          // 제목만 남거나 두 줄만 들어가면 다음 쪽으로
        n = Math.max(1, Math.min(n, rest, A.half && !k && two ? A.half : n)); pg.parts.push({ i: i, from: k, to: k + n }); left -= top + n * row; k += n; if (A.half && two && k < A.items.length) turn(A.vol);
      }
    });
    return out;
  }
  function pageHtml(AREAS, pg, n) {
    var a = AREAS[pg.parts[0].i], v = pg.vol;
    return '<div class="op-run v' + v + '"><b>' + esc(a.run) + '</b><span>' + esc(a.name) + '</span></div>' + pg.parts.map(function (p) {
      var A = AREAS[p.i];
      return '<section class="op-area v' + A.vol + '" data-area="' + p.i + '"><h3>' + (A.no ? '<small>' + esc(A.no) + '</small>' : '') + esc(A.nm) + '<span>' + (p.from ? '이어서' : esc(A.range)) + '</span></h3>' +
        A.items.slice(p.from, p.to).map(function (t) {
          var dead = /^삭제/.test(t[1]), solo = t[0] === t[1] || !t[1];
          return '<button type="button" class="op-row" data-id="' + esc(t[0]) + '"' + (dead ? ' disabled' : '') + ' title="' + esc(label(t[0]) + (t[2] ? ' (주해 제' + A.vol + '권 ' + t[2] + '쪽)' : '')) + '"><span class="n"><b>' + esc(INFO[t[0]].no) + '</b>' + (solo ? '' : ' ' + esc(t[1])) + '</span><u></u>' + (dead ? '' : '<span class="c"></span>') + '</button>';
        }).join('') + '</section>';
    }).join('') + '<div class="op-folio">' + (n + 1) + '</div>';
  }

  // o: { book: 책 번호(BOOKS), pick: 고르기 창인지, mute: 건수를 보이지 않을지, count(id) → 건수, on(id) → 누른 목차, picked(id) → 골랐는지 }
  function mount(box, o) {
    var AREAS = BOOKS[o.book || 0], pages = [], at = 0, two = true, leaf = null, gone = false;                                   // at: 펼친 왼쪽(휴대폰은 한 쪽)의 번호
    box.className = 'op-map' + (o.pick ? ' pick' : '') + (o.mute ? ' mute' : '') + (o.book === 3 ? ' flat' : ''); box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', '목차 책. 왼쪽과 오른쪽 화살표로 책장을 넘깁니다');
    box.innerHTML = '<nav class="op-nav" aria-label="장 바로가기">' + AREAS.map(function (A, i) { return (A.vol && (!i || AREAS[i - 1].vol !== A.vol) ? '<div class="v' + A.vol + '">' + esc(A.part) + '</div>' : '') + '<button type="button" data-nav="' + i + '" class="v' + A.vol + '" title="' + esc(A.name) + '">' + (A.no ? '<b>' + esc(A.no.replace(/제/g, '')) + '</b>' : '') + '<span>' + esc(A.nm) + '</span><i></i></button>'; }).join('') + '</nav>' +
      '<div class="op-desk"><button type="button" class="op-turn prev" data-turn="-1" aria-label="앞 쪽으로" title="앞 쪽으로"></button><div class="op-book"><div class="op-edge l"></div><div class="op-edge r"></div><div class="op-slot l"></div><div class="op-slot r"></div></div><button type="button" class="op-turn next" data-turn="1" aria-label="다음 쪽으로" title="다음 쪽으로"></button><span class="op-where" role="status"></span></div>';
    var book = box.querySelector('.op-book'), L = book.querySelector('.op-slot.l'), R = book.querySelector('.op-slot.r');
    function step() { return two ? 2 : 1; }
    function put(slot, n) { slot.textContent = ''; if (pages[n]) slot.appendChild(pages[n]); }
    function layout() {                                        // 크기가 바뀌면 쪽을 다시 나누고, 보던 조문이 있는 쪽을 폅니다
      var w = box.clientWidth; if (!w) return; settle();
      var keep = pages[at] && pages[at].querySelector('.op-row'); two = w >= 760; box.classList.toggle('one', !two);
      var P = paginate(AREAS, book.clientHeight - 88, two ? ROW : ROWN, two);
      pages = P.map(function (pg, n) { var d = document.createElement('article'); d.className = 'op-page'; d.innerHTML = pageHtml(AREAS, pg, n); return d; });
      at = keep ? spread(find(keep.dataset.id)) : 0; paint(); show();
    }
    function spread(n) { return Math.max(0, n - n % step()); }
    function find(id) { for (var n = 0; n < pages.length; n++) if (rowIn(n, id)) return n; return 0; }
    function rowIn(n, id) { return [].filter.call(pages[n].querySelectorAll('.op-row'), function (b) { return b.dataset.id === id; })[0]; }
    function show() { if (two) { put(L, at); put(R, at + 1); } else { L.textContent = ''; put(R, at); } mark(); }
    function mark() {
      var last = pages.length - 1, on = {}, end = Math.min(last, at + step() - 1);
      for (var n = at; n <= end; n++) pages[n].querySelectorAll('.op-area').forEach(function (s) { on[s.dataset.area] = 1; });
      box.querySelectorAll('[data-nav]').forEach(function (b) { b.classList.toggle('now', !!on[b.dataset.nav]); });
      box.querySelector('.prev').disabled = at === 0; box.querySelector('.next').disabled = end === last;
      box.querySelector('.op-where').textContent = (end > at ? (at + 1) + '-' + (end + 1) : at + 1) + ' / ' + pages.length + '쪽';
      book.querySelector('.op-edge.l').style.width = 2 + 9 * at / last + 'px'; book.querySelector('.op-edge.r').style.width = 2 + 9 * (last - end) / last + 'px';      // 넘긴 만큼 왼쪽이 두꺼워짐
    }
    function settle() { if (leaf) { var l = leaf; leaf = null; cancelAnimationFrame(l.id); l.el.remove(); l.cast.remove(); show(); if (l.then) l.then(); } }
    // 책장 넘기기. 넘어가는 낱장의 앞면과 뒷면에 실제 쪽을 넣습니다
    function turnTo(n, then) {
      settle(); n = spread(Math.max(0, Math.min(pages.length - 1, n)));
      if (n === at) { if (then) then(); return; }
      var fwd = n > at, from = at; at = n;
      if (matchMedia('(prefers-reduced-motion:reduce)').matches) { show(); if (then) then(); return; }
      // 낱장을 세로로 잘게 나누어 바깥쪽부터 들어 올립니다. 책등 쪽은 늦게 따라와 종이처럼 휘었다가 펴집니다
      var W = R.clientWidth, w = W / STRIPS, el = document.createElement('div'), S = []; el.className = 'op-leaf'; el.inert = true; el.setAttribute('aria-hidden', 'true');
      var front = pages[two ? (fwd ? from + 1 : n + 1) : fwd ? from : n], back = two ? pages[fwd ? n : from] : null;      // front: 오른쪽에 놓일 면, back: 왼쪽에 놓일 면(휴대폰은 빈 종이)
      function face(k, pg, x) { var f = document.createElement('div'), c; f.className = 'op-face ' + k; f.style.width = w + .8 + 'px'; c = pg ? pg.cloneNode(true) : document.createElement('div'); c.classList.add('op-page'); c.style.cssText = 'width:' + W + 'px;right:auto;left:' + x + 'px'; f.appendChild(c); f.appendChild(document.createElement('i')); f.appendChild(document.createElement('i')); return f; }
      for (var k = 0; k < STRIPS; k++) { var d = document.createElement('div'); d.className = 'op-strip'; d.style.width = w + .8 + 'px'; d.appendChild(face('a', front, -k * w)); d.appendChild(face('b', back, (k + 1) * w - W + .8)); el.appendChild(d); S.push({ el: d, a: d.firstChild.children, b: d.lastChild.children }); }
      var cast = document.createElement('div'); cast.className = 'op-cast'; cast.style.left = (two ? W : 0) + 'px'; cast.style.width = W + 'px'; book.appendChild(cast); book.appendChild(el);
      if (two) { if (fwd) put(R, n + 1); else put(L, n); } else if (fwd) put(R, n);
      mark();
      function pose(t) {
        var x = 0, z = 0;
        function ang(u) { var v = Math.max(0, Math.min(1, t * (1 + LAG) - LAG * (1 - u))), a = Math.PI * v * v * (3 - 2 * v); return fwd ? a : Math.PI - a; }
        function ink(a, m) { return (m * Math.sin(a)).toFixed(3); }
        S.forEach(function (s, k) {
          var a = ang((k + .5) / STRIPS), p = ang(k / STRIPS), q = ang((k + 1) / STRIPS);
          s.el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,' + z.toFixed(2) + 'px) rotateY(' + (-a * 180 / Math.PI).toFixed(2) + 'deg)';
          x += w * Math.cos(a); z += w * Math.sin(a); s.a[1].style.opacity = ink(p, .3); s.a[2].style.opacity = ink(q, .3); s.b[1].style.opacity = ink(q, .2); s.b[2].style.opacity = ink(p, .2);
        });
        var h = Math.min(1, z / (W * .5)); cast.style.transform = 'scaleX(' + ((x < 0 ? -1 : 1) * (Math.abs(x) + 26 * h) / W).toFixed(4) + ')'; cast.style.opacity = (.34 * h).toFixed(3);      // 들린 종이가 아래 쪽에 드리우는 그늘
      }
      var me = leaf = { el: el, cast: cast, then: then, id: 0 }, t0 = 0; pose(0);
      me.id = requestAnimationFrame(function tick(now) { if (leaf !== me) return; t0 = t0 || now; var t = (now - t0) / FLIP; if (t >= 1) return settle(); pose(t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)); me.id = requestAnimationFrame(tick); });
    }
    function turn(d) { turnTo(at + d * step()); }
    function goArea(i) { for (var n = 0; n < pages.length; n++) { var s = pages[n].querySelector('[data-area="' + i + '"]'); if (s) return turnTo(n, function () { flash(pages[n].querySelector('[data-area="' + i + '"]')); }); } }
    function flash(e) { if (!e) return; e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); }
    function go(id) { var n = find(id); turnTo(n, function () { flash(rowIn(n, id)); }); }
    function paint() {
      pages.forEach(function (p) {
        p.querySelectorAll('.op-row').forEach(function (b) {
          var n = o.count(b.dataset.id), c = b.querySelector('.c'); if (!c) return;
          c.textContent = n ? '의견서 ' + n : o.pick || o.mute ? '' : '의견서'; b.classList.toggle('has', !!n);
          if (o.pick) { var on = o.picked(b.dataset.id); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }
        });
      });
      box.querySelectorAll('[data-nav]').forEach(function (b) {
        var A = AREAS[+b.dataset.nav], n = o.areaCount(A.items.map(function (t) { return t[0]; }));
        b.querySelector('i').textContent = n || ''; b.classList.toggle('sel', !!(o.pick && A.items.some(function (t) { return o.picked(t[0]); })));
      });
    }
    var px = 0, py = 0; box.addEventListener('pointerdown', function (e) { px = e.clientX; py = e.clientY; });
    box.addEventListener('click', function (e) {
      if (swiped) { swiped = false; return; }
      var b = e.target.closest('button'), s;
      if (b) { if (b.dataset.nav) return goArea(b.dataset.nav); if (b.dataset.turn) return turn(+b.dataset.turn); if (b.dataset.id) o.on(b.dataset.id); return; }
      if (e.detail && Math.hypot(e.clientX - px, e.clientY - py) > 8) return;      // 끌었으면 아무 일도 하지 않습니다
      if (two && !String(getSelection()) && (s = e.target.closest('.op-slot')) && !e.target.closest('.op-row')) turn(s === R ? 1 : -1);      // 쪽의 빈 곳
    });
    box.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') turn(1); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn(-1); else if (e.key === 'Home') turnTo(0); else if (e.key === 'End') turnTo(pages.length - 1); else return;
      e.preventDefault(); if (!box.contains(document.activeElement) || document.activeElement.disabled) box.focus({ preventScroll: true });
    });
    var tx = null, ty = 0, swiped = false;                     // 휴대폰: 옆으로 밀면 넘깁니다
    box.addEventListener('touchstart', function (e) { swiped = false; tx = e.touches.length === 1 && e.target.closest('.op-book') ? e.touches[0].clientX : null; ty = e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchend', function (e) { if (tx === null) return; var dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = true; setTimeout(function () { swiped = false; }, 400); turn(dx < 0 ? 1 : -1); } }, { passive: true });
    var size = '', ro = window.ResizeObserver && new ResizeObserver(function () { var s = box.clientWidth + 'x' + box.clientHeight; if (!gone && box.clientWidth && s !== size) { size = s; layout(); } }); if (ro) ro.observe(box); layout(); size = box.clientWidth ? box.clientWidth + 'x' + box.clientHeight : '';
    return { refresh: paint, go: go, off: function () { gone = true; if (ro) ro.disconnect(); } };
  }
  window.NLRC_OPMAP = { mount: mount, label: label, info: INFO, laws: window.NLRC_OPLAWS, ids: Object.keys(INFO) };
})();
