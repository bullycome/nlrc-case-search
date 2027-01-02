// 첫 로그인 화면의 움직이는 사진·영상 배경. 파일과 출처·이용 조건은 login-bg/출처.md 에 적어 둡니다.
// 장면이 9초마다 겹치며 바뀌고, 자료 화면이 열리면 재생을 멈추고 내려놓습니다. 영상을 못 틀면 같은 장면의 사진이 천천히 움직입니다.
(function () {
  'use strict';
  var lock = document.getElementById('lock');
  if (!lock) return;
  // ▼ 장면: name 이름, img 사진(필수), mp4 영상(없으면 사진만), at 화면이 좁을 때 보여 줄 가로 위치
  // 이름, 파일, 좁은 화면에서 보일 가로 위치, 사진만 있으면 1(천천히 확대되는 움직임만)
  var LIST = [['법전과 서류 검토', 'law', '62%'], ['여의도와 한강', 'yeouido', '42%', 1], ['큰 나무', 'tree', '48%']].map(function (a) { return { name: a[0], img: 'login-bg/' + a[1] + '.jpg', mp4: a[3] ? '' : 'login-bg/' + a[1] + '.mp4', at: a[2] }; });
  var STAY = 9000, con = navigator.connection || {};
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, light = still || con.saveData;
  var cur = -1, paused = still, closed = false, timer = 0, S;

  var frag = document.createDocumentFragment();
  S = LIST.map(function (o) {
    var d = document.createElement('div'); d.className = 'ls-s'; d.setAttribute('aria-hidden', 'true'); d.style.setProperty('--at', o.at || '50%');
    frag.appendChild(d); return { o: o, d: d, v: null, ready: false };
  });
  var ti = document.createElement('div'); ti.className = 'ls-t'; ti.innerHTML = '<span>인간존중의 노사문화를 추구하는</span><b>홍익노무법인</b><span>자문업무 도우미</span>'; frag.appendChild(ti);
  lock.insertBefore(frag, lock.firstChild); lock.classList.add('ls');
  var nav = document.createElement('div'); nav.className = 'ls-n'; nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', '배경 화면');
  nav.innerHTML = LIST.map(function (o, i) { return '<button type="button" data-ls="' + i + '" aria-label="' + o.name + '" title="' + o.name + '"><i></i></button>'; }).join('') + '<button type="button" data-ls="p"></button>'; lock.appendChild(nav);

  /* ---------- 왼쪽 공지·업데이트 칸 ---------- */
  // 내용은 updates.js 가 넘겨줍니다(updates.json 과 날마다의 건수). 로그인하지 않은 사람도 보므로 관리자만 보는 탭(괴롭힘 판례)은 걸러 냅니다.
  // 약관 안내도 여기에는 넣지 않습니다
  var SKIP = /괴롭힘\s*판례|약관/, NOTICE = 30;                                     // 공지(종류 「안내」)는 30일 동안 위에 둡니다
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function day(s) { var p = s.split('-'); return +p[1] + '. ' + +p[2] + '.'; }
  window.NLRC_BOARD = function (all, cut) {
    if (closed || lock.querySelector('.ls-b')) return;
    var it = all.filter(function (x) { return x && x.text && x.date && !SKIP.test(x.text); }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), li = function (x) { return el('li', x.date === now ? 'td' : ''); };   // 오늘(한국시간) 항목은 강조
    var from = new Date(Date.parse(cut) - (NOTICE - 7) * 864e5).toISOString().slice(0, 10);
    var notes = it.filter(function (x) { return x.type === '안내' && x.date >= from; }), rest = it.filter(function (x) { return x.type !== '안내'; });
    var ups = rest.filter(function (x) { return x.date >= cut; }); if (!ups.length) ups = rest.slice(0, 10);
    if (!notes.length && !ups.length) return;
    var b = el('section', 'ls-b'), h = el('div', 'ls-bh'), c = el('div', 'ls-bc'), first = notes[0] || ups[0];
    b.setAttribute('aria-label', '공지·업데이트'); h.appendChild(el('h3', '', '공지·업데이트'));
    var more = el('button', 'ls-bo', '펼치기'); more.type = 'button'; more.setAttribute('aria-expanded', 'false'); h.appendChild(more);
    b.appendChild(h); b.appendChild(el('p', first.date === now ? 'ls-b1 td' : 'ls-b1', first.text)); c.tabIndex = 0; b.appendChild(c);
    if (notes.length) {
      c.appendChild(el('h4', '', '공지')); var u = el('ul', 'ls-bn');
      notes.forEach(function (x) { var l = li(x); l.appendChild(el('span', '', x.text)); l.appendChild(el('time', '', day(x.date))); u.appendChild(l); }); c.appendChild(u);
    }
    if (ups.length) {
      c.appendChild(el('h4', '', '업데이트')); var last = '', dl = el('ul', 'ls-bu');
      ups.forEach(function (x) { var l = li(x); l.appendChild(el('time', '', x.date === last ? '' : day(x.date))); last = x.date; l.appendChild(el('span', '', (x.type === '강조' ? '「' + x.text + '」 오픈' : x.text))); dl.appendChild(l); }); c.appendChild(dl);
    }
    b.addEventListener('click', function (e) {              // 휴대폰에서는 접혀 있고, 누르면 펼쳐집니다
      if (e.target !== more && (b.classList.contains('open') || getComputedStyle(more).display === 'none')) return;
      var on = b.classList.toggle('open'); more.textContent = on ? '접기' : '펼치기'; more.setAttribute('aria-expanded', on);
    });
    lock.insertBefore(b, nav); lock.classList.add('ls-hb');
  };
  // 공지 칸의 높이를 로그인 칸에 맞춥니다. 회원가입을 누르면 칸이 길어지므로 로그인일 때의 높이를 지킵니다
  var lb = lock.querySelector('.lb');
  function fit() { if (lb.offsetHeight && lb.querySelector('[data-mb=login][aria-selected=true]')) lock.style.setProperty('--lbh', lb.offsetHeight + 'px'); }
  if (lb && window.ResizeObserver) new ResizeObserver(fit).observe(lb);

  // 영상은 첫 화면을 그린 뒤에 받기 시작합니다. 그동안은 같은 장면의 사진이 보입니다
  var free = false;
  new Promise(function (ok) { if (document.readyState === 'complete') ok(); else window.addEventListener('load', ok); }).then(function () { free = true; if (closed) return; S.forEach(function (s) { if (s.ready) film(s); }); if (S[cur]) play(S[cur]); });
  function load(s) {                                    // 지금 장면과 다음 장면만 받습니다
    if (s.ready) return; s.ready = true;
    var i = document.createElement('img'); i.alt = ''; i.src = s.o.img; s.d.appendChild(i);
    if (!s.o.mp4 || light) return;
    s.d.classList.add('v'); if (free) film(s);
  }
  function film(s) {
    if (!s.o.mp4 || light || s.v) return;
    var v = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = s.o.mp4;
    v.addEventListener('playing', function () { v.classList.add('on'); }); v.addEventListener('error', function () { s.d.classList.remove('v'); }); s.v = v; s.d.appendChild(v);
  }
  function play(s) { if (s.v && !paused) { var p = s.v.play(); if (p) p.catch(function () { }); } }
  function icon() { var b = nav.lastChild; b.setAttribute('aria-label', paused ? '움직임 다시 시작' : '움직임 멈추기'); b.title = b.getAttribute('aria-label'); b.innerHTML = paused ? '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>'; lock.classList.toggle('ls-p', paused); }
  function go(i) {
    var old = S[cur]; cur = i; load(S[i]); if (S[i].v && old !== S[i] && S[i].v.currentTime) S[i].v.currentTime = 0; play(S[i]);
    S.forEach(function (s, j) { s.d.classList.toggle('on', j === i); nav.children[j].setAttribute('aria-pressed', j === i); });
    if (old && old !== S[i] && old.v) setTimeout(function () { if (S[cur] !== old) old.v.pause(); }, 2000);
    next();
  }
  function next() { clearTimeout(timer); if (paused || closed || S.length < 2) return; var n = (cur + 1) % S.length; timer = setTimeout(function () { load(S[n]); timer = setTimeout(function () { go(n); }, STAY - 3000); }, 3000); }
  function watch() {
    var off = lock.style.display === 'none'; if (off === closed) return; closed = off;
    if (off) { clearTimeout(timer); S.forEach(function (s) { if (s.v) { s.v.pause(); s.v.removeAttribute('src'); s.v.load(); } s.d.textContent = ''; s.v = null; s.ready = false; }); } else go(Math.max(cur, 0));
  }
  nav.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ls]'); if (!b) return;
    if (b.dataset.ls !== 'p') return go(+b.dataset.ls);
    paused = !paused; icon(); if (paused) S.forEach(function (s) { if (s.v) s.v.pause(); }); else play(S[cur]); next();
  });
  icon(); go(0);
  new MutationObserver(watch).observe(lock, { attributes: true, attributeFilter: ['style'] }); watch();
})();
