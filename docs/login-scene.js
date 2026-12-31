// 첫 로그인 화면의 움직이는 그림. 사진이나 외부 그림 파일 없이 전부 이 코드가 직접 그립니다(저작권 문제 없음).
// 장면 3개(들판과 민들레 → 아침의 도시 → 큰 나무 아래)가 9초마다 바뀝니다. 자료 화면이 열리면 그리기를 멈춥니다.
(function () {
  'use strict';
  var lock = document.getElementById('lock');
  if (!lock || !window.requestAnimationFrame) return;
  var STAY = 9000, FADE = 1900, FPS = 30;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var PI2 = Math.PI * 2;

  /* ---------- 도구 ---------- */
  function rng(s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function sheet(w, h, k, f) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(h * k)); var g = c.getContext('2d'); g.scale(k, k); f(g); c.w = w; c.h = h; return c; }
  function grad(g, y0, y1, a) { var l = g.createLinearGradient(0, y0, 0, y1); a.forEach(function (c, i) { l.addColorStop(i / (a.length - 1), c); }); return l; }
  function glow(g, x, y, r, c0, c1) { var l = g.createRadialGradient(x, y, 0, x, y, r); var m = c0.replace(/[\d.]+\)$/, function (a) { return parseFloat(a) * .32 + ')'; }), e = c0.replace(/[\d.]+\)$/, function (a) { return parseFloat(a) * .08 + ')'; }); l.addColorStop(0, c0); l.addColorStop(.35, m); l.addColorStop(.68, e); l.addColorStop(1, c1); g.fillStyle = l; g.fillRect(x - r, y - r, r * 2, r * 2); }
  function ridge(g, W, H, y, amp, seed, fill) {
    var r = rng(seed), p = [r() * 6, r() * 6, r() * 6]; g.beginPath(); g.moveTo(0, H);
    for (var x = 0; x <= W + 8; x += 8) { var t = x / W; g.lineTo(x, y - amp * (.55 * Math.sin(t * 4 + p[0]) + .3 * Math.sin(t * 9 + p[1]) + .15 * Math.sin(t * 21 + p[2]))); }
    g.lineTo(W, H); g.closePath(); g.fillStyle = fill; g.fill();
  }
  // 구름 한 덩이: 아래는 그늘, 위는 햇빛
  function cloud(w, seed, k, lit, shade) {
    var h = w * .42;
    return sheet(w, h, k, function (g) {
      var r = rng(seed), i, a = [];
      for (i = 0; i < 46; i++) { var t = r(), e = Math.sin(t * Math.PI); a.push([w * (.12 + .76 * t), h * (.72 - e * .42 * r()), w * (.035 + .085 * e * (.5 + r() * .5))]); }
      [[shade, h * .06, .5], [lit, -h * .02, .62]].forEach(function (L) {
        a.forEach(function (b) { var q = g.createRadialGradient(b[0], b[1] + L[1], 0, b[0], b[1] + L[1], b[2]); q.addColorStop(0, 'rgba(' + L[0] + ',' + L[2] + ')'); q.addColorStop(.55, 'rgba(' + L[0] + ',' + L[2] * .6 + ')'); q.addColorStop(1, 'rgba(' + L[0] + ',0)'); g.fillStyle = q; g.fillRect(b[0] - b[2], b[1] + L[1] - b[2], b[2] * 2, b[2] * 2); });
      });
    });
  }
  function clouds(list, W) { return function (g, t) { list.forEach(function (c) { var span = W + c.s.w, x = ((c.x + t * c.v) % span + span) % span - c.s.w; g.globalAlpha = c.a; g.drawImage(c.s, x, c.y, c.s.w, c.s.h); }); g.globalAlpha = 1; }; }
  // 풀잎: 뿌리는 고정, 끝만 바람에 흔들립니다
  function blades(W, H, n, hgt, seed, cols) {
    var r = rng(seed), a = [];
    for (var i = 0; i < n; i++) a.push({ x: (i + r()) / n * W, h: hgt * (.45 + .75 * r() * r()), l: (r() - .35) * .5, w: 1.6 + r() * 2.6, p: r() * 1.4, c: cols[r() * cols.length | 0] });
    return function (g, t) {
      a.forEach(function (b) {
        var s = b.l + .2 * Math.sin(t * 1.1 + b.x * .006 + b.p) + .07 * Math.sin(t * 2.7 + b.x * .02), tx = b.x + s * b.h, ty = H - b.h * (1 - s * s * .22), mx = b.x + s * b.h * .3, my = H - b.h * .55;
        g.fillStyle = b.c; g.beginPath(); g.moveTo(b.x - b.w, H + 2); g.quadraticCurveTo(mx - b.w * .7, my, tx, ty); g.quadraticCurveTo(mx + b.w * .7, my, b.x + b.w, H + 2); g.fill();
      });
    };
  }
  function pappus(g, x, y, a, len, r, col) {              // 민들레 홀씨 하나: 자루와 갓털
    var ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len; g.strokeStyle = col; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey);
    for (var i = -4; i <= 4; i++) { g.moveTo(ex, ey); g.lineTo(ex + Math.cos(a + i * .27) * r, ey + Math.sin(a + i * .27) * r); } g.stroke();
  }

  /* ---------- 장면 ---------- */
  // 1. 들판과 민들레
  function meadow(W, H, k) {
    var u = Math.max(.62, Math.min(W * 1.15, H * 1.6) / 1300), small = W < 700, base = H;
    var bg = sheet(W, H, k, function (g) {
      g.fillStyle = grad(g, 0, H * .86, ['#2c6fb0', '#5a9fd6', '#a9d3ee', '#e6f3ee']); g.fillRect(0, 0, W, H);
      glow(g, W * .72, H * .12, H * .8, 'rgba(255,252,232,.95)', 'rgba(255,250,222,0)');
    });
    var land = sheet(W, H, k, function (g) {
      ridge(g, W, H, H * .72, H * .05, 11, '#9cc6bf'); ridge(g, W, H, H * .77, H * .045, 23, '#76b084'); ridge(g, W, H, H * .83, H * .035, 37, grad(g, H * .78, H, ['#6fb352', '#3f8a37']));
      blades(W, H, W / 3 | 0, H * .2, 5, ['#4f9a3c', '#5fa945', '#458c38'])(g, 0);
    });
    var sky = clouds([[.02, .06, 560, 3, 9, .95], [.42, .2, 420, 9, 6, .8], [.7, .02, 640, 17, 10, .95], [1.05, .3, 340, 29, 5, .75], [1.25, .12, 480, 41, 8, .9]].map(function (c) { return { s: cloud(c[2] * u, c[3], k, '255,255,255', '150,178,204'), x: c[0] * W, y: c[1] * H, v: c[4] * u, a: c[5] }; }), W);
    var front = blades(W, H, Math.min(260, W / 6 | 0), H * .25, 71, ['#2f7a2c', '#3d8c33', '#57a03c', '#7cb84a', '#256726']);
    var R = 62 * u, head = sheet(R * 2.6, R * 2.6, k * 1.2, function (g) {
      var c = R * 1.3, r = rng(8); glow(g, c, c, R * 1.25, 'rgba(255,255,255,.5)', 'rgba(255,255,255,0)'); g.lineWidth = .8;
      for (var i = 0; i < 92; i++) { var a = i * 2.39996, d = .45 + .55 * Math.sqrt((i + 1) / 92); pappus(g, c, c, a, R * .78 * d, R * .27, 'rgba(255,255,255,' + (.5 + r() * .45) + ')'); }
      g.fillStyle = '#8a7a4a'; g.beginPath(); g.arc(c, c, R * .12, 0, PI2); g.fill();
    });
    var fl = (small ? [[.3, .46, .8], [.52, .34, .62], [.12, .3, .5]] : [[.47, .56, 1.15], [.56, .4, .85], [.385, .36, .72], [.2, .27, .5]]).map(function (f, i) { return { x: f[0] * W, h: f[1] * H, z: f[2], p: i * 1.9 }; });
    function tip(f, t) { var s = .1 + .05 * Math.sin(t * .9 + f.p) + .02 * Math.sin(t * 2.1 + f.p); return [f.x + s * f.h, base - f.h, s]; }
    var r = rng(99), seeds = []; for (var i = 0; i < (small ? 16 : 34); i++) seeds.push({ f: fl[i % Math.min(3, fl.length)], o: r(), d: 11 + r() * 9, y: r(), z: .45 + r() * .75, p: r() * 6 });
    return function (g, t) {
      g.drawImage(bg, 0, 0, W, H); sky(g, t); g.drawImage(land, 0, 0, W, H);
      fl.forEach(function (f) {
        var q = tip(f, t); g.strokeStyle = '#5c8f3a'; g.lineWidth = 4.2 * u * f.z; g.lineCap = 'round'; g.beginPath(); g.moveTo(f.x, base); g.quadraticCurveTo(f.x - f.h * .03, base - f.h * .55, q[0], q[1]); g.stroke();
        g.save(); g.translate(q[0], q[1]); g.rotate(q[2]); var w = head.w * f.z; g.drawImage(head, -w / 2, -w / 2, w, w); g.restore();
      });
      front(g, t);
      seeds.forEach(function (s) {
        var q = (t / s.d + s.o) % 1, b = tip(s.f, t), x = b[0] + q * W * .75, y = b[1] - Math.pow(q, .8) * H * (.05 + .42 * s.y) + Math.sin(t * .9 + s.p) * 14 * u;
        g.globalAlpha = Math.min(1, q * 8) * Math.min(1, (1 - q) * 4); g.lineWidth = 1.1; pappus(g, x, y, -1.1 + .35 * Math.sin(t * .8 + s.p), 17 * u * s.z, 11 * u * s.z, '#fff');
        g.fillStyle = '#6d5a35'; g.beginPath(); g.arc(x, y, 1.5 * s.z, 0, PI2); g.fill();
      }); g.globalAlpha = 1;
    };
  }

  // 2. 아침의 도시(일터)
  function city(W, H, k) {
    var u = Math.max(.62, Math.min(W * 1.15, H * 1.6) / 1300), wy = H * .8, wins = [];
    var bg = sheet(W, H, k, function (g) { g.fillStyle = grad(g, 0, wy, ['#2f6a94', '#6ba3ba', '#f0cfa4', '#fbe3b4']); g.fillRect(0, 0, W, H); });
    var sx = W * .5, sy = H * .57;
    var land = sheet(W, H, k, function (g) {
      ridge(g, W, wy, H * .6, H * .06, 51, '#a9bdb4'); ridge(g, W, wy, H * .66, H * .05, 87, '#86a89b');
      // 산 위의 탑
      var tx = W * .3, ty = H * .6; g.fillStyle = '#789a90'; g.beginPath(); g.moveTo(tx - W * .16, wy); g.quadraticCurveTo(tx - W * .05, ty + 6, tx, ty); g.quadraticCurveTo(tx + W * .06, ty + 8, tx + W * .18, wy); g.fill();
      g.fillStyle = '#5d8078'; g.fillRect(tx - 3 * u, ty - 62 * u, 6 * u, 66 * u); g.fillRect(tx - 10 * u, ty - 72 * u, 20 * u, 15 * u); g.fillRect(tx - 7 * u, ty - 80 * u, 14 * u, 9 * u); g.fillRect(tx - 1.2 * u, ty - 122 * u, 2.4 * u, 44 * u);
      [[7, .2, ['#8fb0ac', '#84a7a4'], 0], [19, .25, ['#5f8c8b', '#6b9693', '#557f80'], 1], [31, .17, ['#2f6560', '#3a706a', '#28594f'], 2]].forEach(function (L) {
        var r = rng(L[0]), x = -20;
        while (x < W + 20) {
          var w = (30 + r() * 46) * u * (1 + L[3] * .22), h = H * L[1] * (.35 + r() * .75), y = wy - h, c = L[2][r() * L[2].length | 0];
          g.fillStyle = c; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,226,170,.28)'; var lit = x + w / 2 < sx; g.fillRect(lit ? x + w - 3 * u : x, y, 3 * u, h);
          if (r() > .6) { g.fillStyle = c; g.fillRect(x + w * .3, y - 9 * u, w * .4, 9 * u); }
          if (L[3]) for (var yy = y + 9 * u; yy < wy - 12 * u; yy += 11 * u) for (var xx = x + 7 * u; xx < x + w - 9 * u; xx += 9 * u) { var q = r(); if (q < .3) { g.fillStyle = 'rgba(255,232,170,' + (.35 + q) + ')'; g.fillRect(xx, yy, 4.4 * u, 5.5 * u); } else if (q > .93) wins.push([xx, yy, r() * 20, 6 + r() * 9]); }
          x += w + (r() > .7 ? 10 * u * r() : 0);
        }
      });
      g.fillStyle = grad(g, wy, H, ['#e9cf9f', '#7fb0a4', '#2f7566']); g.fillRect(0, wy, W, H - wy);
    });
    var sky = clouds([[.05, .1, 520, 63, 6, .7], [.55, .25, 460, 72, 4, .6], [.9, .05, 600, 84, 7, .7], [1.2, .32, 380, 95, 4, .55]].map(function (c) { return { s: cloud(c[2] * u, c[3], k, '255,240,214', '190,170,176'), x: c[0] * W, y: c[1] * H, v: c[4] * u, a: c[5] }; }), W);
    var front = blades(W, H, Math.min(220, W / 7 | 0), H * .13, 64, ['#1f5a35', '#2a6d3a', '#3c8040', '#184a2d']);
    var r = rng(12), rip = [], birds = [], i; for (i = 0; i < 70; i++) { var d = r(); rip.push([r(), d, r() * 6, 14 + r() * 44]); }
    for (i = 0; i < 9; i++) birds.push([i < 5 ? i * 34 : (9 - i) * 30 - 20, (i < 5 ? i : 9 - i) * 13 + r() * 8, r() * 6]);
    return function (g, t) {
      g.drawImage(bg, 0, 0, W, H); var rise = Math.min(1, (t % 60) / 14), y = sy - H * .11 * rise;
      glow(g, sx, y, H * .5, 'rgba(255,232,170,.75)', 'rgba(255,220,150,0)'); g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(sx, y, 36 * u, 0, PI2); g.fill();
      sky(g, t); g.drawImage(land, 0, 0, W, H);
      wins.forEach(function (w) { var a = Math.sin((t + w[2]) / w[3] * PI2); if (a > 0) { g.fillStyle = 'rgba(255,240,180,' + Math.min(.95, a * 2) + ')'; g.fillRect(w[0], w[1], 4.4 * u, 5.5 * u); } });
      rip.forEach(function (p) { var near = Math.abs(p[0] - sx / W) < .09, yy = wy + 4 + p[1] * (H - wy); g.fillStyle = near ? 'rgba(255,240,196,' + (.45 + .3 * Math.sin(t * 1.6 + p[2])) + ')' : 'rgba(255,255,255,' + (.12 + .1 * Math.sin(t * 1.3 + p[2])) + ')'; g.fillRect(p[0] * W + Math.sin(t * .7 + p[2]) * 9, yy, p[3] * u * (.6 + p[1]), 1.6); });
      g.strokeStyle = '#2b5560'; g.lineWidth = 1.8 * u; var bx = (t * 24 * u + W * .28) % (W + 320) - 200;
      birds.forEach(function (b) { var x = bx + b[0] * u, yy = H * .34 + b[1] * u + Math.sin(t * .6 + b[2]) * 4, f = Math.sin(t * 6 + b[2]) * 5 * u; g.beginPath(); g.moveTo(x - 9 * u, yy - f); g.quadraticCurveTo(x - 3 * u, yy - 3 * u, x, yy); g.quadraticCurveTo(x + 3 * u, yy - 3 * u, x + 9 * u, yy - f); g.stroke(); });
      front(g, t);
    };
  }

  // 3. 큰 나무 아래 나란히 앉은 두 사람
  function tree(W, H, k) {
    var u = Math.max(.62, Math.min(W * 1.15, H * 1.6) / 1300), small = W < 700, gy = H * .84, S = H * (small ? .0011 : .00118), cx = small ? W * .66 : Math.min(W * .49, W * .95 - 372 - 225 * S);   // 의자가 로그인 칸에 가리지 않게
    function hill(x) { return gy + Math.pow((x - cx) / W, 2) * H * .42; }
    var bg = sheet(W, H, k, function (g) { g.fillStyle = grad(g, 0, H * .85, ['#3a86a0', '#7fbcb6', '#d5e3b4', '#fbeeb8']); g.fillRect(0, 0, W, H); glow(g, W * .78, H * .3, H * .7, 'rgba(255,246,196,.9)', 'rgba(255,246,196,0)'); });
    var land = sheet(W, H, k, function (g) {
      ridge(g, W, H, H * .7, H * .05, 14, '#b4cfa2'); ridge(g, W, H, H * .76, H * .04, 45, '#8fbb74');
      g.fillStyle = grad(g, gy, H, ['#7db54a', '#3f8733']); g.beginPath(); g.moveTo(0, H); for (var x = 0; x <= W + 10; x += 10) g.lineTo(x, hill(x)); g.lineTo(W, H); g.fill();
      g.save(); g.translate(cx - 60 * S, gy + 16 * S); g.scale(1, .13); g.fillStyle = 'rgba(28,80,34,.38)'; g.beginPath(); g.arc(0, 0, 300 * S, 0, PI2); g.fill(); g.restore();
      // 줄기
      g.save(); g.translate(cx, gy + 8 * S); g.scale(S, S); g.fillStyle = '#5b4630'; g.beginPath(); g.moveTo(-46, 6); g.quadraticCurveTo(-20, -30, -22, -150); g.quadraticCurveTo(-30, -215, -120, -290); g.lineTo(-108, -300); g.quadraticCurveTo(-30, -250, -8, -215); g.quadraticCurveTo(0, -290, -14, -380); g.lineTo(6, -380); g.quadraticCurveTo(14, -290, 14, -220); g.quadraticCurveTo(50, -270, 122, -310); g.lineTo(130, -298); g.quadraticCurveTo(40, -220, 26, -150); g.quadraticCurveTo(24, -30, 56, 6); g.fill();
      g.fillStyle = 'rgba(255,226,160,.25)'; g.beginPath(); g.moveTo(30, 0); g.quadraticCurveTo(12, -40, 15, -150); g.lineTo(26, -150); g.quadraticCurveTo(24, -30, 56, 6); g.fill(); g.restore();
    });
    var tone = [['#2f6f33', '#285f2d', '#377a37'], ['#4a9440', '#3f8639', '#579f45'], ['#86bf4f', '#a3cf5c', '#6fb048']];
    var tufts = tone.map(function (c, n) { return sheet(170 * S, 150 * S, k, function (g) { g.scale(S, S); var r = rng(7 + n * 13); for (var i = 0; i < 210; i++) { var a = r() * PI2, d = Math.sqrt(r()); g.save(); g.translate(85 + Math.cos(a) * d * 72, 75 + Math.sin(a) * d * 60); g.rotate(r() * 3); g.fillStyle = c[r() * 3 | 0]; g.beginPath(); g.ellipse(0, 0, 9, 4.6, 0, 0, PI2); g.fill(); g.restore(); } }); });
    var r = rng(33), crown = [], n, i; for (n = 0; n < 3; n++) for (i = 0; i < [34, 34, 22][n]; i++) { var a = r() * PI2, d = Math.sqrt(r()), px = Math.cos(a) * d * 235, py = -395 + Math.sin(a) * d * 145; if (py > -290 && Math.abs(px) < 60) py -= 60; crown.push([n, px + n * 22 - 14, py - n * 24, r() * 6]); }
    var leaves = []; for (i = 0; i < (small ? 14 : 30); i++) leaves.push([(r() - .5) * 420, r(), 8 + r() * 8, r() * 6, r()]);
    var sky = clouds([[.1, .08, 480, 21, 6, .75], [.6, .16, 420, 33, 4, .7], [1.0, .04, 560, 47, 7, .8]].map(function (c) { return { s: cloud(c[2] * u, c[3], k, '255,255,246', '176,200,190'), x: c[0] * W, y: c[1] * H, v: c[4] * u, a: c[5] }; }), W);
    var front = blades(W, H, Math.min(240, W / 6 | 0), H * .12, 28, ['#3c8534', '#4f9a3c', '#6bb046', '#2f722d']);
    function person(g, x, top, hair, lean) {              // 뒷모습
      g.save(); g.translate(x, -34); g.rotate(lean); g.fillStyle = top; g.beginPath(); g.moveTo(-17, 6); g.quadraticCurveTo(-20, -38, -9, -42); g.lineTo(9, -42); g.quadraticCurveTo(20, -38, 17, 6); g.fill();
      g.fillStyle = '#f0c9a4'; g.fillRect(-4, -49, 8, 9); g.fillStyle = hair; g.beginPath(); g.ellipse(0, -59, 11, 13, 0, 0, PI2); g.fill(); g.restore();
    }
    return function (g, t) {
      g.drawImage(bg, 0, 0, W, H); sky(g, t); g.drawImage(land, 0, 0, W, H);
      g.save(); g.translate(cx, gy + 8 * S); g.scale(S, S);
      crown.forEach(function (c) { var s = Math.sin(t * .9 + c[3] * .5 + c[1] * .008); g.drawImage(tufts[c[0]], c[1] - 85 + s * 5, c[2] - 75 + Math.cos(t * .7 + c[3]) * 2.5, 170, 150); });
      // 긴 의자와 두 사람
      g.translate(128, 14); g.scale(1.12, 1.12); g.fillStyle = '#4d3a26'; g.fillRect(-58, -30, 5, 34); g.fillRect(53, -30, 5, 34);
      person(g, -22, '#2f6fa8', '#2b2320', .03 + .015 * Math.sin(t * .8)); person(g, 22, '#f4f1e6', '#4a3224', -.03 + .015 * Math.sin(t * .7 + 1));
      g.fillStyle = '#8a6a45'; g.fillRect(-62, -32, 124, 7); g.fillStyle = '#77593a'; g.fillRect(-62, -52, 124, 6); g.fillRect(-62, -43, 124, 6); g.fillStyle = '#4d3a26'; g.fillRect(-55, -54, 4, 26); g.fillRect(51, -54, 4, 26);
      g.restore();
      leaves.forEach(function (l) { var q = (t / l[2] + l[1]) % 1, x = cx + l[0] * S + q * W * .16 + Math.sin(t * 1.3 + l[3]) * 22 * u, y = gy - 330 * S + q * 390 * S; g.save(); g.globalAlpha = Math.min(1, q * 6, (1 - q) * 6); g.translate(x, y); g.rotate(t * .9 + l[3]); g.scale(1, .35 + .65 * Math.abs(Math.sin(t * 1.4 + l[3]))); g.fillStyle = l[4] > .5 ? '#b7d765' : '#7fbb4c'; g.beginPath(); g.ellipse(0, 0, 8 * u, 4 * u, 0, 0, PI2); g.fill(); g.restore(); });
      front(g, t);
    };
  }

  /* ---------- 화면에 붙이기 ---------- */
  var S = [['들판과 민들레', meadow], ['아침의 도시', city], ['큰 나무 아래', tree]].map(function (s) { var c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); return { name: s[0], make: s[1], c: c, draw: null, off: 0 }; });
  var frag = document.createDocumentFragment(); S.forEach(function (s) { frag.appendChild(s.c); });
  var ti = document.createElement('div'); ti.className = 'ls-t'; ti.innerHTML = '<span>인간존중의 노사문화를 추구하는</span><b>홍익노무법인</b><span>자문업무 도우미</span>'; frag.appendChild(ti);
  lock.insertBefore(frag, lock.firstChild); lock.classList.add('ls');
  var nav = document.createElement('div'); nav.className = 'ls-n'; nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', '배경 그림');
  nav.innerHTML = S.map(function (s, i) { return '<button type="button" data-ls="' + i + '" aria-label="' + s.name + '" title="' + s.name + '"><i></i></button>'; }).join('') + '<button type="button" data-ls="p"></button>'; lock.appendChild(nav);
  var cur = 0, paused = still, clock = 0, last = 0, since = 0, W = 0, H = 0, k = 1, raf = 0, closed = false;
  function icon() { var b = nav.lastChild; b.setAttribute('aria-label', paused ? '움직임 다시 시작' : '움직임 멈추기'); b.title = b.getAttribute('aria-label'); b.innerHTML = paused ? '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>'; }
  function paint(s) { if (!W || !H) return; if (!s.draw) { s.c.width = Math.round(W * k); s.c.height = Math.round(H * k); s.draw = s.make(W, H, k); } var g = s.c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); s.draw(g, clock + 3); }
  function go(i) { if (i !== cur) S[cur].off = performance.now() + FADE; cur = i; since = 0; S.forEach(function (s, j) { s.c.classList.toggle('on', j === i); nav.children[j].setAttribute('aria-pressed', j === i); }); paint(S[i]); }
  function size() {
    var r = S[0].c.getBoundingClientRect(); if (!r.width || (Math.abs(r.width - W) < 1 && Math.abs(r.height - H) < 1)) return;
    W = r.width; H = r.height; k = Math.min(window.devicePixelRatio || 1, 1.5, 2400 / W); S.forEach(function (s) { s.draw = null; }); paint(S[cur]);
  }
  function tick(now) {
    raf = requestAnimationFrame(tick); var d = now - last; if (d < 1000 / FPS - 3) return; last = now; d = Math.min(d, 100);
    if (paused) return;
    clock += d / 1000; since += d;
    if (since > STAY) go((cur + 1) % S.length);
    S.forEach(function (s, i) { if (i === cur || s.off > now) paint(s); });
  }
  function watch() {                                     // 자료 화면이 열리면 멈추고, 메모리도 비웁니다
    var off = lock.style.display === 'none'; if (off === closed) return; closed = off;
    if (off) { cancelAnimationFrame(raf); S.forEach(function (s) { s.draw = null; s.c.width = s.c.height = 1; }); W = 0; } else { size(); raf = requestAnimationFrame(tick); }
  }
  nav.addEventListener('click', function (e) { var b = e.target.closest('[data-ls]'); if (!b) return; if (b.dataset.ls === 'p') { paused = !paused; icon(); } else go(+b.dataset.ls); });
  icon(); size(); go(0); raf = requestAnimationFrame(tick);
  new MutationObserver(watch).observe(lock, { attributes: true, attributeFilter: ['style'] }); watch();
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (!closed) size(); }, 150); });
})();
