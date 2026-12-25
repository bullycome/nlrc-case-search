// 「원본 자료 보기」의 원본 쪽 그림. guides.js 의 팝업 안에서 원본 PDF를 찾은 대목부터 보여 줍니다.
// PDF 는 256KB 조각마다 암호화되어 있어(tools/guides/original.mjs) 보는 쪽에 필요한 조각만 받아 풉니다. 그리기는 PDF.js(pdfjs/, Apache-2.0)
(function () {
  'use strict';
  var BLOCK = 262144, HEAD = 28, INDEX = null, LIB = null;
  function index() { return INDEX = INDEX || fetch('guides/pdf/index.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { INDEX = null; return {}; }); }
  function lib() {
    return LIB = LIB || import('./pdfjs/pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.min.mjs', document.baseURI).href; return m; }, function (e) { LIB = null; throw e; });
  }
  // 조각 a ~ z-1 을 받아 풉니다
  function blocks(id, x, a, z) {
    var from = a * (BLOCK + HEAD), to = Math.min(z * (BLOCK + HEAD), x.len + Math.ceil(x.len / BLOCK) * HEAD), enc = new TextEncoder();
    return fetch('guides/pdf/' + id + '.bin?' + x.md5.slice(0, 8), { headers: { Range: 'bytes=' + from + '-' + (to - 1) } }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.arrayBuffer().then(function (b) { return r.status === 206 ? b : b.slice(from, to); });      // 나눠 받기를 모르는 서버는 전부 보냅니다
    }).then(function (b) {
      var jobs = [];
      for (var i = a; i < z; i++) {
        var s = (i - a) * (BLOCK + HEAD), e = Math.min(s + BLOCK + HEAD, b.byteLength);
        jobs.push(crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(s, s + 12), additionalData: enc.encode(id + ':' + i) }, window.KEY, b.slice(s + 12, e)));
      }
      return Promise.all(jobs);
    }).then(function (l) {
      var n = l.reduce(function (t, x) { return t + x.byteLength; }, 0), o = new Uint8Array(n), at = 0;
      l.forEach(function (x) { o.set(new Uint8Array(x), at); at += x.byteLength; });
      return o;
    });
  }
  function load(id, x, fail) {
    return lib().then(function (L) {
      var n = Math.ceil(x.len / BLOCK), T = new L.PDFDataRangeTransport(x.len, null);
      T.requestDataRange = function (a, z) {
        var i = Math.floor(a / BLOCK), j = Math.min(n, Math.ceil(z / BLOCK));
        var go = function (left) { blocks(id, x, i, j).then(function (b) { T.onDataRange(a, b.subarray(a - i * BLOCK, z - i * BLOCK)); }, function (e) { if (left) setTimeout(function () { go(left - 1); }, 900); else fail(e); }); };
        go(2);
      };
      return L.getDocument({ range: T, length: x.len, rangeChunkSize: BLOCK, disableAutoFetch: true, disableStream: true, wasmUrl: new URL('pdfjs/', document.baseURI).href, isEvalSupported: false, enableXfa: false }).promise;
    });
  }

  // el(스크롤되는 칸)에 자료 id 를 펼칩니다. marks: [[쪽, 위, 아래, 왼쪽, 오른쪽] (천분율)]. on: { page(쪽), error(글) }
  function open(el, id, x, marks, on) {
    var sizes = [], doc = null, dead = false, zoom = 1, P = [], busy = {}, task = {}, seen = 0;
    x.s.forEach(function (s) { for (var i = 0; i < s[0]; i++) sizes.push([s[1], s[2]]); });
    el.innerHTML = '<div class="gp"></div>';
    var box = el.firstChild;
    sizes.forEach(function (s, i) {
      var p = document.createElement('div');
      p.className = 'gp-p'; p.dataset.p = i + 1;
      p.style.aspectRatio = s[0] + '/' + s[1];
      p.innerHTML = '<span class="gp-n">' + (i + 1) + '쪽</span>';
      box.appendChild(p); P.push(p);
    });
    marks.forEach(function (m) {
      if (!P[m[0] - 1]) return;
      var d = document.createElement('div');
      d.className = 'gp-m';
      d.style.cssText = 'top:' + (m[1] / 10 - .4) + '%;height:' + ((m[2] - m[1]) / 10 + .8) + '%;left:' + Math.max(0, m[3] / 10 - .8) + '%;width:' + ((m[4] - m[3]) / 10 + 1.6) + '%';
      P[m[0] - 1].appendChild(d);
    });
    var near = new Set();
    var io = new IntersectionObserver(function (l) { l.forEach(function (e) { var n = +e.target.dataset.p; if (e.isIntersecting) near.add(n); else near.delete(n); }); draw(); }, { root: el, rootMargin: '60% 0px' });
    P.forEach(function (p) { io.observe(p); });
    function draw() {
      if (!doc || dead) return;
      Object.keys(task).forEach(function (n) { if (!near.has(+n)) { task[n].cancel(); delete task[n]; } });
      P.forEach(function (p, i) { if (p._w && !near.has(i + 1)) { var c = p.querySelector('canvas'); c.width = c.height = 0; c.remove(); p._w = 0; } });      // 멀어진 쪽은 비워 메모리를 아낍니다
      near.forEach(function (n) { one(n); });
    }
    function one(n) {
      var p = P[n - 1], w = p.clientWidth; if (!w || p._w === w || busy[n]) return;
      busy[n] = 1;
      doc.getPage(n).then(function (g) {
        if (dead || !near.has(n)) return;
        var v = g.getViewport({ scale: 1 }), k = Math.min(2, Math.max(1, window.devicePixelRatio || 1)), c = document.createElement('canvas');
        v = g.getViewport({ scale: Math.min(w * k, 3000) / v.width });
        c.width = Math.round(v.width); c.height = Math.round(v.height);
        task[n] = g.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: v });
        return task[n].promise.then(function () { delete task[n]; if (dead) return; var o = p.querySelector('canvas'); if (o) o.remove(); p.insertBefore(c, p.firstChild); p._w = w; g.cleanup(); });
      }).catch(function (e) { delete task[n]; if (!e || e.name !== 'RenderingCancelledException') { p.classList.add('bad'); } }).then(function () { delete busy[n]; if (near.has(n) && !dead && P[n - 1].clientWidth !== P[n - 1]._w && !p.classList.contains('bad')) one(n); });
    }
    function go(n, y) {                                          // y: 쪽 안의 자리(천분율). 그 대목이 창 위쪽에 오게
      var p = P[Math.max(0, Math.min(P.length, n) - 1)];
      el.scrollTop += p.getBoundingClientRect().top - el.getBoundingClientRect().top + (y ? p.clientHeight * y / 1000 - Math.min(90, el.clientHeight * .15) : -6);
    }
    function where() {
      var top = el.getBoundingClientRect().top + el.clientHeight * .35, a = 0, z = P.length - 1;
      while (a < z) { var m = (a + z) >> 1; if (P[m].getBoundingClientRect().bottom < top) a = m + 1; else z = m; }
      if (a + 1 !== seen) on.page(seen = a + 1);
    }
    el.addEventListener('scroll', where, { passive: true });
    var rt, onsize = function () { clearTimeout(rt); rt = setTimeout(draw, 200); };
    window.addEventListener('resize', onsize);
    load(id, x, function () { if (!dead) on.error('원본을 받지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.'); }).then(function (d) { if (dead) { d.loadingTask.destroy(); return; } doc = d; draw(); }).catch(function () { if (!dead) on.error('원본을 열지 못했습니다.'); });
    return {
      go: go, pages: P.length,
      zoom: function (k) {                                       // 읽던 자리를 지키며 키웁니다
        var n = seen || 1, r = P[n - 1].getBoundingClientRect(), at = (el.getBoundingClientRect().top - r.top) / r.height;
        zoom = k ? Math.max(.6, Math.min(3, zoom * k)) : 1; box.style.width = zoom * 100 + '%';
        el.scrollTop += P[n - 1].getBoundingClientRect().top - el.getBoundingClientRect().top + P[n - 1].clientHeight * at;
        el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
        onsize(); return zoom;
      },
      close: function () { dead = true; io.disconnect(); el.removeEventListener('scroll', where); window.removeEventListener('resize', onsize); if (doc) doc.loadingTask.destroy(); el.innerHTML = ''; }
    };
  }
  window.NLRC_PDF = { index: index, open: open };
})();
