// 「자료 검색(노동부 매뉴얼 등)」의 검색 엔진. 화면은 guides.js, 규칙은 guides/intent.json(설명은 guides/검색지침.md).
// 답을 만들지 않고, 질문을 개념으로 나눠 같은 뜻의 말을 함께 찾고 자료의 순서만 정합니다.
// 브라우저에서는 window.NLRC_GUIDE_SEARCH, node 에서는 module.exports (tools/guides/check.mjs 가 씀)
(function (root) {
  'use strict';
  var DROP = /[\s·ㆍ․･⋅∙‧‘’“”'"｢｣「」『』()（）\[\]<>〈〉《》,.…\-‐‑–—~?!:;]/;
  var DROPG = new RegExp(DROP.source, 'g');
  function sq(s) { return String(s || '').toLowerCase().replace(DROPG, ''); }

  function create(D, I) {
    var U = [], docs = {}, CATS = {}, cache = {}, total = 0;
    D.docs.forEach(function (d) {
      docs[d.id] = d; CATS[d.cat] = 1;
      d.units.forEach(function (u) {
        var b = sq(u.t), own = u.r ? u.r[1] : u.c && u.c.length ? u.c[u.c.length - 1][1] : u.j ? u.j[1] : '';      // 회시일 또는 판결 선고일
        U.push({ u: u, d: d, b: b, h: sq(u.title), ph: sq(u.path), date: own || d.date || '', n: b.length, len: u.q ? sq(u.t.split('\n').slice(0, u.q).join('')).length : b.length });      // 질의회신(q)은 답변의 길이로 셉니다
        total += b.length;
      });
    });
    var N = U.length, AVG = total / Math.max(1, N);
    // 모든 단위를 한 줄로 이어 두고 한 번에 찾습니다(단위마다 따로 찾는 것보다 빠름)
    var ALL = [U.map(function (x) { return x.b; }).join('\n'), U.map(function (x) { return x.h; }).join('\n'), U.map(function (x) { return x.ph; }).join('\n')];
    var AT = ['b', 'h', 'ph'].map(function (k) { var a = new Uint32Array(N + 1), p = 0; U.forEach(function (x, i) { a[i] = p; p += x[k].length + 1; }); a[N] = p; return a; });
    function each(k, term, fn) {
      var s = ALL[k], a = AT[k], i = 0;
      for (var p = s.indexOf(term); p >= 0; p = s.indexOf(term, p + term.length)) {
        if (a[i + 1] <= p) { var lo = i + 1, hi = N; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (a[m] <= p) lo = m; else hi = m; } i = lo; }
        fn(i, p - a[i]);
      }
    }
    var STOP = {}; I.stop.forEach(function (s) { STOP[s] = 1; });
    var WEAK = {}; (I.weak || []).forEach(function (s) { WEAK[sq(s)] = 1; });   // 「코드」「신고」처럼 어느 분야에나 나오는 말
    var JOSA = I.josa.slice().sort(function (a, b) { return b.length - a.length; });
    var SAY = [];
    I.concepts.forEach(function (c) { c.say.forEach(function (s) { SAY.push([sq(s), c, c.ctx && c.ctx[s]]); }); });
    SAY.sort(function (a, b) { return b[0].length - a[0].length; });

    // 짧은 말이 「신고 용지」의 「고용」처럼 앞뒤 낱말에 걸쳐 우연히 이어진 것인지 봅니다. 낱말의 첫 글자에서 시작하면(「연차 휴가」) 맞는 것으로 봅니다.
    function heads(x) {
      if (x.w) return x.w;
      var w = new Uint8Array(x.n + 1), t = x.u.t.toLowerCase(), k = 0, gap = true;
      for (var i = 0; i < t.length && k < x.n; i++) {
        if (DROP.test(t[i])) { if (t[i] !== '\n') gap = true; continue; }
        if (gap) w[k] = 1;
        gap = false; k++;
      }
      return (x.w = w);
    }
    function real(x, p, len) {
      var w = heads(x);
      if (w[p]) return true;
      for (var i = p + 1; i < p + len; i++) if (w[i]) return false;
      return true;
    }
    // 낱말 하나가 단위마다 몇 번 나오는지(본문, 제목). 한 번 센 것은 다시 세지 않습니다.
    function hits(term) {
      if (cache[term]) return cache[term];
      var tf = new Uint16Array(N), ti = new Uint8Array(N), df = 0;
      each(0, term, function (i, p) { if (tf[i] < 60 && (term.length > 3 || real(U[i], p, term.length))) tf[i]++; });
      each(2, term, function (i) { ti[i] = 1; });
      each(1, term, function (i) { ti[i] = 2; });
      for (var i = 0; i < N; i++) if (tf[i] || ti[i]) df++;
      return (cache[term] = { tf: tf, ti: ti, df: df });
    }
    function edge(q, p, len) {                       // db, ps 같은 영문 약자는 다른 영문에 붙어 있으면 아님
      return !/^[a-z]/.test(q.substr(p, len)) || !(/[a-z]/.test(q[p - 1] || '') || /[a-z]/.test(q[p + len] || ''));
    }
    function strip(w) {
      for (var k = 0; k < 2; k++) {
        if (STOP[w]) return '';
        for (var i = 0; i < JOSA.length; i++) {
          var j = JOSA[i];
          if (w.length > j.length + 1 && w.slice(-j.length) === j) { w = w.slice(0, -j.length); break; }
        }
      }
      return STOP[w] ? '' : w;
    }

    // 서로 다른 것을 묶은 개념(each)은 질문에 나온 말을 앞세우고, 나머지는 참고로만 봅니다
    var FIND = {};
    I.concepts.forEach(function (c) { if (c.each) for (var k in c.each) FIND[c.id + '|' + sq(k)] = c.each[k]; });
    function own(c, said) {
      var o = {}, k;
      for (k in c.find) o[k] = c.find[k] * (sq(k).indexOf(said) >= 0 ? 1 : 0.3);
      if (hits(said).df) o[said] = 1.1;
      (FIND[c.id + '|' + said] || []).forEach(function (t) { o[t] = 1; });
      return o;
    }

    // ---------- 질문 이해 ----------
    function parse(text) {
      var q = '', tok = [], t = 0, raw = String(text || '').toLowerCase();
      for (var i = 0; i < raw.length; i++) {
        if (DROP.test(raw[i]) && !(raw[i] === '.' && /\d/.test(raw[i + 1] || ''))) { if (/\s/.test(raw[i]) || /[,.?!]/.test(raw[i])) t++; continue; }
        if (raw[i] === '.') continue;
        q += raw[i]; tok.push(t);
      }
      var used = new Array(q.length), slots = [], seen = {};
      SAY.forEach(function (s) {
        // 「신고」「변경」「대표」처럼 쓰임이 여럿인 말은 질문에 함께 나온 말(ctx)이 맞을 때만 그 개념으로 봅니다
        if (s[2] && !s[2].some(function (k) { return q.indexOf(k) >= 0; })) return;
        var p = q.indexOf(s[0]);
        while (p >= 0) {
          var free = edge(q, p, s[0].length);
          for (var k = p; free && k < p + s[0].length; k++) if (used[k]) free = false;
          // 앞 낱말의 끝 글자와 다음 낱말의 첫 글자가 우연히 이어진 것은 뺍니다(두 글자 이하)
          if (free && s[0].length <= 2 && tok[p] !== tok[p + s[0].length - 1]) free = false;
          // 「기간 제외」의 「기간제」처럼 다음 낱말의 앞부분만 걸친 세 글자 말도 뺍니다
          if (free && s[0].length === 3 && tok[p] !== tok[p + 2]) {
            var e = p + 3; while (e < q.length && tok[e] === tok[p + 2]) e++;
            var tail = q.slice(p + 3, e);
            if (tail && JOSA.indexOf(tail) < 0) free = false;
          }
          if (free) {
            for (k = p; k < p + s[0].length; k++) used[k] = 1;
            var c = s[1], id = c.id + (c.each ? ':' + s[0] : '');
            if (!seen[id]) {
              seen[id] = { key: 'c:' + id, id: c.id, label: c.each ? s[0] : c.id, said: s[0], pos: p, find: c.each ? own(c, s[0]) : c.find, law: c.law || [], cat: c.cat || [] };
              slots.push(seen[id]);
            }
          }
          p = q.indexOf(s[0], p + 1);
        }
      });
      var asks = I.asks.filter(function (a) { return a.say.some(function (s) { return q.indexOf(sq(s)) >= 0; }); });
      // 사전에 없는 말: 조사를 떼고 그대로 찾습니다
      var none = [];
      for (i = 0; i < q.length;) {
        if (used[i]) { i++; continue; }
        var j = i;
        while (j < q.length && !used[j] && tok[j] === tok[i]) j++;
        var whole = (i === 0 || tok[i - 1] !== tok[i]), w = q.slice(i, j);
        if (!whole && JOSA.indexOf(w) >= 0) w = '';
        if (!whole && w.length <= 2 && !/\d/.test(w)) w = '';          // 찾은 말에 붙은 어미
        w = w && strip(w);
        if (w && w.length > 1 && !/^\d+$/.test(w) && !asks.some(function (a) { return a.say.some(function (s) { return w.indexOf(sq(s)) === 0 || sq(s).indexOf(w) === 0; }); })) {
          var f = w;
          while (f.length > 2 && !hits(f).df && !/^\d{2,4}[가-힣]{1,3}\d+$/.test(w)) f = f.slice(0, -1);   // 어미가 남아 있으면 줄여 봅니다
          if (hits(f).df && f.length >= Math.min(2, w.length) && f.length >= w.length - 3) {
            if (!STOP[f] && !seen['w:' + f]) { var o = {}; o[f] = 1; seen['w:' + f] = 1; slots.push({ key: 'w:' + f, label: f, said: f, pos: i, find: o, law: [], cat: [], word: 1 }); }
          } else none.push(w);
        }
        i = j;
      }
      // 앞말에 따라 뜻이 정해지는 말(연차 … 수당 → 연차 미사용수당)
      (I.combine || []).forEach(function (m) {
        if (!slots.some(function (s) { return m.with.indexOf(s.id) >= 0; })) return;
        slots.forEach(function (s, k) {
          if (!s || !s.word || s.said !== m.word) return;
          var c = I.concepts.filter(function (x) { return x.id === m.to; })[0];
          if (seen[c.id]) slots[k] = null;                     // 이미 이해한 개념이면 이 말은 따로 세지 않습니다
          else { seen[c.id] = 1; slots[k] = { key: 'c:' + c.id, id: c.id, label: c.id, said: s.said, pos: s.pos, find: c.find, law: c.law || [], cat: c.cat || [] }; }
        });
        slots = slots.filter(Boolean);
      });
      slots.sort(function (a, b) { return a.pos - b.pos; });
      return { q: q, slots: slots, asks: asks, none: none };
    }

    // ---------- 점수 ----------
    function search(text, opt) {
      opt = opt || {};
      var P = parse(text), off = opt.off || {}, S = P.slots.filter(function (s) { return !off[s.key]; });
      if (!S.length) return { parsed: P, list: [], total: 0 };
      var cats = {}, sum = 0;
      S.forEach(function (s) {
        s.terms = Object.keys(s.find).map(function (t) { return [sq(t), s.find[t], hits(sq(t))]; });
        var said = sq(s.said);
        if (!s.terms.some(function (t) { return t[0] === said; }) && said.length > 1 && !s.word && said !== '수당') { var h = hits(said); if (h.df) s.terms.push([said, 0.8, h]); }
        var df = 0;
        for (var i = 0; i < N; i++) for (var k = 0; k < s.terms.length; k++) if (s.terms[k][1] >= 0.7 && (s.terms[k][2].tf[i] || s.terms[k][2].ti[i] > 1)) { df++; break; }
        s.idf = Math.max(0.7, Math.log(1 + (N - df + 0.5) / (df + 0.5)));
        s.weak = !!(s.word && (WEAK[s.said] || /^(?:19|20)\d\d년?도?$/.test(s.said)));
        if (s.weak) s.idf = Math.min(s.idf, 3) * 0.3;
        sum += s.idf;
        s.cat.forEach(function (c) { cats[c] = 1; });
      });
      var strong = S.some(function (s) { return !s.weak; }), main = 0;
      S.forEach(function (s) { if (!s.weak) main++; });
      var askT = P.asks.map(function (a) { return a.find.map(function (f) { return hits(sq(f)); }); });
      // 「언제까지」를 물으면 「3월 15일까지」「14일 이내」처럼 날짜가 적힌 대목을 찾습니다(지침의 re)
      var askRe = P.asks.filter(function (a) { return a.re; }).map(function (a) { return new RegExp(a.re); })[0] || null;
      var ck = Object.keys(cats), focus = ck.length > 0 && ck.every(function (c) { return CATS[c]; }), out = [];
      for (var i = 0; i < N; i++) {
        var x = U[i];
        if (opt.doc && x.d.id !== opt.doc || opt.cat && x.d.cat !== opt.cat || opt.kind && x.d.kind !== opt.kind || opt.from && x.date < opt.from) continue;
        var sc = 0, cov = 0, got = 0, miss = [], norm = 1.1 * (0.35 + 0.65 * x.len / AVG);
        for (var k = 0; k < S.length; k++) {
          var s = S[k], b = 0, h = 0;
          for (var m = 0; m < s.terms.length; m++) {
            var T = s.terms[m], tf = T[2].tf[i], ti = T[2].ti[i];
            if (tf) b = Math.max(b, T[1] * tf / (tf + norm));
            if (ti) h = Math.max(h, T[1] * (ti === 2 ? 0.75 : 0.2));
          }
          if (b + h < 0.12) miss.push(k); else if (!s.weak) got++;
          sc += s.idf * (b + h);
          cov += s.idf * Math.min(1, (b + h) * 2.2);
        }
        if (!sc || strong && !got) continue;                   // 흔한 말만 맞은 자료는 뺍니다
        cov /= sum;
        sc *= 0.1 + 0.9 * cov * cov;                            // 질문의 요소를 고루 갖춘 자료를 위로
        if (focus) sc *= cats[x.d.cat] ? 1.15 : got < main ? 0.7 : 0.9;   // 다른 분야 자료가 질문의 요소까지 빠뜨렸으면 더 내립니다

        for (k = 0; k < askT.length; k++) {                    // 묻는 유형: 요소가 적은 질문일수록 크게 봅니다
          var av = 0;
          for (m = 0; m < askT[k].length; m++) av = Math.max(av, (askT[k][m].ti[i] === 2 ? 0.6 : 0) + askT[k][m].tf[i] / (askT[k][m].tf[i] + norm));
          sc *= 1 + 0.35 * av / (S.length * askT.length);
        }
        var y = +((x.u.j ? x.d.date : x.date) || '2015').slice(0, 4);
        sc *= 0.94 + 0.008 * Math.max(0, Math.min(16, y - 2010));
        if (x.u.w) sc *= 0.93;
        out.push({ x: x, i: i, score: sc, miss: miss, cov: cov });
      }
      out.sort(function (a, b) { return b.score - a.score; });
      // 요소들이 한 문단 안에 모여 있는 자료를 위로(위쪽 200개만 다시 봅니다)
      out.slice(0, 200).forEach(function (r) { r.best = passage(r.x.u, S, askRe); r.score *= 1 + 0.45 * r.best.frac + (r.best.ask ? 0.6 : 0); });
      alike(text, out.slice(0, 200));
      var head = out.slice(0, 200).sort(function (a, b) { return b.score - a.score; });
      out = head.concat(out.slice(200));
      var top = out.length ? out[0].score : 0, by = {}, part = {}, list = [];
      out.forEach(function (r) {
        if (r.score < top * 0.25 || S.length > 1 && r.cov < 0.4) return;
        var c = r.x.u.c && r.x.u.c.length ? r.x.u.c[r.x.u.c.length - 1] : null, key = c && sq(c[0]) + c[1];
        if (key && by[key]) {                                   // 같은 회시는 최근 자료 하나로
          var g = by[key], a = r.x, o = g.x;
          if (a.d.id === o.d.id) { list.push(r); return; }
          if (a.d.date > o.d.date) { g.x = a; g.i = r.i; g.best = r.best || null; a = o; }
          (g.also = g.also || []).push({ d: a.d, u: a.u });
          return;
        }
        var gk = r.x.u.g && r.x.d.id + ':' + r.x.u.g;            // 길어서 나눈 한 판결은 가장 잘 맞는 부분 하나로
        if (gk && part[gk]) { part[gk].parts = (part[gk].parts || 1) + 1; return; }
        if (gk) part[gk] = r;
        if (key) by[key] = r;
        list.push(r);
      });
      return { parsed: P, slots: S, list: list, total: list.length };
    }

    // 글자 닮음: 질문과 자료를 두 글자씩 잘라, 드문 글자쌍이 얼마나 함께 나오는지 봅니다(코사인). 개념 사전에 없는 표현의 차이를 메웁니다.
    var BG = null, BN = 0;
    function pairs(str, m) {
      for (var j = 0; j + 1 < str.length; j++) { var g = str.charCodeAt(j) * 65536 + str.charCodeAt(j + 1); m.set(g, (m.get(g) || 0) + 1); }
      return m;
    }
    function rare(g) { return Math.max(0, Math.log(BN / ((BG.get(g) || 0) + 0.5))); }
    function alike(text, L) {
      if (!BG) {
        BG = new Map();
        for (var i = 0; i < N; i += 4) { BN++; pairs(U[i].b, new Map()).forEach(function (n, g) { BG.set(g, (BG.get(g) || 0) + 1); }); }
      }
      var Q = new Map(), qn = 0, top = 0;
      String(text).toLowerCase().split(/[^0-9a-z가-힣]+/).forEach(function (t) { t = strip(t); if (t.length > 1) pairs(t, Q); });
      Q.forEach(function (n, g) { var r = rare(g); if (r < 1.4) Q.delete(g); else { Q.set(g, r); qn += r * r; } });
      L.forEach(function (r) { top = Math.max(top, r.score); });
      if (!qn || !top) return;
      L.forEach(function (r) {
        var x = r.x, s = 0, M = x.m || (x.m = pairs(x.h, pairs(x.b, new Map())));
        if (!x.v) { x.v = 0; M.forEach(function (n, g) { var z = rare(g); if (z >= 1.4) { z *= 1 + Math.log(n); x.v += z * z; } }); x.v = Math.sqrt(x.v) || 1; }
        Q.forEach(function (z, g) { var n = M.get(g); if (n) s += z * z * (1 + Math.log(n)); });
        r.score += 3 * top * s / x.v / Math.sqrt(qn);
      });
    }
    // 요소가 가장 많이 모인 줄 묶음(발췌)
    // frac 은 요소가 모인 정도(점수용), a~z 는 보여 줄 줄. 보여 줄 줄은 제목에 이미 나온 요소보다 나머지 요소와 날짜(re)가 있는 곳을 먼저 고릅니다
    function passage(u, S, re) {
      var L = u.t.split('\n'), n = L.map(sq), best = { s: -1, a: 0, z: 0, frac: 0, ask: false }, all = 0, T = sq(u.title), top = 0;
      S.forEach(function (s) { all += s.idf; });
      var inT = S.map(function (s) { return s.terms.some(function (t) { return t[1] >= 0.7 && T.indexOf(t[0]) >= 0; }); });
      var W = L.length > 60 ? 5 : 4, end = u.q || L.length;      // 질의회신(q)은 답변에서만 고릅니다
      for (var a = 0; a < end; a++) {
        for (var z = a + 1, len = n[a].length; z < end && z < a + W && len + n[z].length <= 420; z++) len += n[z].length;      // 문단이 길면 적게 묶습니다
        var w = n.slice(a, z).join(''), sc = 0, see = 0;
        S.forEach(function (s, i) { var m = 0; s.terms.forEach(function (t) { if (t[1] > m && w.indexOf(t[0]) >= 0) m = t[1]; }); sc += s.idf * m; see += s.idf * m * (inT[i] ? 0.5 : 1); });
        var dated = !!re && sc >= all * 0.6 && re.test(w);
        if (dated) see += all;
        if (a > 0) see += 0.01;                                // 제목 줄보다 본문을 먼저
        top = Math.max(top, sc);
        if (see > best.s + 1e-9) best = { s: see, a: a, z: z, ask: dated };
      }
      best.frac = Math.min(1, top / all);
      return best;
    }
    function terms(S) {
      var o = {};
      (S || []).forEach(function (s) { (s.terms || []).forEach(function (t) { if (t[1] >= 0.6 && t[0].length > 1) o[t[0]] = 1; }); });
      return Object.keys(o).sort(function (a, b) { return b.length - a.length; });
    }
    // 검색 결과에 보여 줄 제목. 자료의 소제목은 「Ⅲ. 의의」, 「나. 절차」처럼 그것만으로는 무엇인지 알 수 없는 것이 많습니다.
    // 앞 번호를 떼고, 찾은 말이 들어 있는 제목(질의회시·판결은 뜻이 통하는 길이면)은 그대로 쓰고, 아니면 본문에서 찾은 말이 가장 많이 모인 문장을 옮깁니다.
    // → { t: 제목, cut: 본문에서 옮겼는지, sec: 번호를 뗀 원래 소제목 }
    function heading(u, S, best) {
      var bare = plain(u.title), sec = bare.split(/\s*\|\s*/).filter(Boolean)[0] || '', own = !!(u.r || u.j || u.q || u.c && u.c.length || /^\[(?:불?인정 의제|일부 인정)|^판단 결과 ·/.test(bare)), len = sq(sec).length;
      var got = function (t) { var w = sq(t), n = 0; (S || []).forEach(function (s) { var m = 0; s.terms.forEach(function (x) { if (x[1] > m && w.indexOf(x[0]) >= 0) m = x[1]; }); n += m * s.idf; }); return n; };
      var L = u.t.split('\n'), T = sq(u.title), out = { t: sec || u.title, cut: false, sec: sec, weak: false }, hit = got(sec) > 0;
      // 본문의 첫 문장이 제목 자리에 잘려 들어간 것
      var torn = BROKEN.test(sec) || len > 12 && TAIL.test(sec) || !own && T.length > 24 && L.slice(0, 3).some(function (l) { l = sq(l); return l.length > T.length + 6 && l.indexOf(T) >= 0; });
      if (!S || !S.length || !torn && (own && len >= 8 || hit && len >= 6)) return out;
      out.weak = torn || len < 6;
      var pick = null, end = u.q || L.length, from = best ? best.a : 0, to = best ? best.z : end;
      for (var i = 0; i < end; i++) {
        if (!torn && T.indexOf(sq(L[i])) >= 0) continue;                                             // 제목 줄
        L[i].replace(/\|/g, '  ').split(/([가-힣][.?!])\s+(?=\S)/).reduce(function (o, x, k) { if (k % 2) o[o.length - 1] += x; else o.push(x); return o; }, []).forEach(function (x) {
          x = plain(x); if (sq(x).length < 10) return;
          var n = got(x); if (!n) return;
          n *= (i >= from && i < to ? 1.15 : 1) * (sq(x).length < 16 ? 0.7 : 1) * (/^(?:따라서|다만|그러나|또한|이 경우|이때|이에|즉)|^【|^첨부/.test(x) ? 0.85 : 1);
          if (!pick || n > pick.n + 1e-9) pick = { n: n, t: x };
        });
      }
      if (!pick) return out;
      out.t = clip(pick.t, S); out.cut = true;
      return out;
    }
    // 긴 문장은 찾은 말이 보이는 자리부터 어절 단위로 자릅니다
    function clip(t, S) {
      var MAX = 78, W = t.split(' '), a = 0, z, n;
      if (t.length <= MAX) return t;
      var has = function (w) { w = sq(w); return S.some(function (s) { return s.terms.some(function (x) { return x[1] >= 0.6 && w.indexOf(x[0]) >= 0; }); }); };
      for (z = 1; z < W.length && !has(W.slice(0, z).join(' ')); z++);
      if (W.slice(0, z).join(' ').length > MAX - 25) for (a = z - 1, n = 0; a > 0 && n < 22; a--) n += W[a].length + 1;
      for (z = a, n = 0; z < W.length && n + W[z].length < MAX; z++) n += W[z].length + 1;
      return (a ? '… ' : '') + W.slice(a, z).join(' ') + (z < W.length ? ' …' : '');
    }
    return { parse: parse, search: search, passage: passage, terms: terms, heading: heading, docs: docs, size: N, units: U };
  }
  // 줄 앞의 번호와 글머리표를 뗍니다. 「1년」, 「2026. 1. 1.」, 「4대보험」 같은 말의 숫자는 두고 「제3조(…)」도 그대로 둡니다
  var LEAD = /^(?:[\s|\-–—∙•●○〇◈◦◌◎▶▷►▸☞✓✔※❏❍■□▪◆◇*·ㆍ:]+|ㅇ\s+|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+(?:[.．\-]\d*)?\s*|[IVX]{1,4}[.．]\s*|제\s?\d+\s?[장절]\s*|\(\s?(?:\d{1,2}|[가-하])\s?\)\s*|\d{1,2}(?:-\d{1,2})?\)\s*|\d{1,2}(?:-\d{1,2})?[.．](?!\s?\d)\s*|\d{1,2}(?:-\d{1,2})?\s+(?=[가-힣「｢『“‘])(?!(?:개월|이상|이하|미만|이내|시간|년|월|일|주|명|인|개|차|회|만|천|억)(?:$|[^가-힣]|[가-힣]?\s))|[가-하][.)]\s*|[①-⑳❶-❿➊-➓⑴-⒇㉮-㉻]\s*|Q\s?-?\s?\d{0,3}[.．:)]\s*|Q-\d{1,3}\s+|질의\s?\d*\)\s*)/;
  function plain(t) { t = t.replace(/\s+/g, ' ').trim(); for (var b; (b = t.replace(LEAD, '')) !== t && b.length > 1;) t = b; return t.replace(/ … 제\d+[장절].*$/, '').trim(); }
  // 문장 중간에서 시작하거나 서식의 칸 이름만 모인 제목
  var BROKEN = /^(?:및|또는|등|위와|이에|이를|그러나|다만|따라서|이 경우|경우)[\s,]|귀하$|^\[ ?\]/, TAIL = /[가-힣](?:의|을|를|은|는|에|에게|에서|와|과|으로|로서|하여|하고|하며|및|,)$/;
  var api = { create: create, sq: sq };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NLRC_GUIDE_SEARCH = api;
})(typeof window !== 'undefined' ? window : this);
