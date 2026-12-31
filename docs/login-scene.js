// 첫 로그인 화면의 움직이는 사진·영상 배경. 파일과 출처·이용 조건은 login-bg/출처.md 에 적어 둡니다.
// 장면이 9초마다 겹치며 바뀌고, 자료 화면이 열리면 재생을 멈추고 내려놓습니다. 영상을 못 틀면 같은 장면의 사진이 천천히 움직입니다.
(function () {
  'use strict';
  var lock = document.getElementById('lock');
  if (!lock) return;
  // ▼ 장면: name 이름, img 사진(필수), mp4 영상(없으면 사진만), at 화면이 좁을 때 보여 줄 가로 위치
  var LIST = [['법전과 서류 검토', 'law', '62%'], ['한강과 서울', 'hangang', '20%'], ['큰 나무', 'tree', '48%']].map(function (a) { return { name: a[0], img: 'login-bg/' + a[1] + '.jpg', mp4: 'login-bg/' + a[1] + '.mp4', at: a[2] }; });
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

  // 영상은 사건 자료(index.html 의 DATA_P)를 다 받은 뒤에 받기 시작합니다. 그동안은 같은 장면의 사진이 보입니다
  var free = false;
  Promise.resolve(window.DATA_P).catch(function () { }).then(function () { free = true; if (closed) return; S.forEach(function (s) { if (s.ready) film(s); }); if (S[cur]) play(S[cur]); });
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
