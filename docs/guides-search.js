// 「노동부 가이드, 지침 등 자료 검색」의 검색 엔진. 화면은 guides.js, 규칙은 guides/intent.json(설명은 guides/검색지침.md).
// 답을 만들지 않고, 질문을 개념으로 나눠 같은 뜻의 말을 함께 찾고 자료의 순서만 정합니다.
// 브라우저에서는 window.NLRC_GUIDE_SEARCH, node 에서는 module.exports (tools/guides/check.mjs 가 씀)
(function (root) {
  'use strict';
  var DROP = /[\s·ㆍ․･⋅∙‧‘’“”'"｢｣「」『』()（）\[\]<>〈〉《》,.…\-‐‑–—~?!:;]/;
  var DROPG = new RegExp(DROP.source, 'g');
  function sq(s) { return String(s || '').toLowerCase().replace(DROPG, ''); }

  function create(D, I) {
    var U = [], docs = {}, cache = {}, total = 0;
    D.docs.forEach(function (d) {
      docs[d.id] = d;
      d.units.forEach(function (u) {
        var b = sq(u.t), own = u.c && u.c.length ? u.c[u.c.length - 1][1] : '';
        U.push({ u: u, d: d, b: b, h: sq(u.title), ph: sq(u.path), date: own || d.date || '', n: b.length });
        total += b.length;
      });
    });
    var N = U.length, AVG = total / Math.max(1, N);
    var STOP = {}; I.stop.forEach(function (s) { STOP[s] = 1; });
    var JOSA = I.josa.slice().sort(function (a, b) { return b.length - a.length; });
    var SAY = [];
    I.concepts.forEach(function (c) { c.say.forEach(function (s) { SAY.push([sq(s), c]); }); });
    SAY.sort(function (a, b) { return b[0].length - a[0].length; });

    // 낱말 하나가 단위마다 몇 번 나오는지(본문, 제목). 한 번 센 것은 다시 세지 않습니다.
    function hits(term) {
      if (cache[term]) return cache[term];
      var tf = new Uint16Array(N), ti = new Uint8Array(N), df = 0;
      for (var i = 0; i < N; i++) {
        var x = U[i], p = x.b.indexOf(term), n = 0;
        while (p >= 0 && n < 60) { n++; p = x.b.indexOf(term, p + term.length); }
        if (x.h.indexOf(term) >= 0) ti[i] = 2; else if (x.ph.indexOf(term) >= 0) ti[i] = 1;
        tf[i] = n;
        if (n || ti[i]) df++;
      }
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
        var p = q.indexOf(s[0]);
        while (p >= 0) {
          var free = edge(q, p, s[0].length);
          for (var k = p; free && k < p + s[0].length; k++) if (used[k]) free = false;
          // 앞 낱말의 끝 글자와 다음 낱말의 첫 글자가 우연히 이어진 것은 뺍니다(두 글자 이하)
          if (free && s[0].length <= 2 && tok[p] !== tok[p + s[0].length - 1]) free = false;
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
          while (f.length > 2 && !hits(f).df) f = f.slice(0, -1);   // 어미가 남아 있으면 줄여 봅니다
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
          if (!s.word || s.said !== m.word) return;
          var c = I.concepts.filter(function (x) { return x.id === m.to; })[0];
          if (!seen[c.id]) { seen[c.id] = 1; slots[k] = { key: 'c:' + c.id, id: c.id, label: c.id, said: s.said, pos: s.pos, find: c.find, law: c.law || [], cat: c.cat || [] }; }
        });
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
        if (s.word) s.idf *= 0.8;
        sum += s.idf;
        s.cat.forEach(function (c) { cats[c] = 1; });
      });
      var askT = P.asks.map(function (a) { return a.find.map(function (f) { return hits(sq(f)); }); });
      var out = [];
      for (var i = 0; i < N; i++) {
        var x = U[i];
        if (opt.doc && x.d.id !== opt.doc || opt.cat && x.d.cat !== opt.cat || opt.kind && x.d.kind !== opt.kind || opt.from && x.date < opt.from) continue;
        var sc = 0, cov = 0, miss = [], norm = 1.1 * (0.35 + 0.65 * x.n / AVG);
        for (var k = 0; k < S.length; k++) {
          var s = S[k], b = 0, h = 0;
          for (var m = 0; m < s.terms.length; m++) {
            var T = s.terms[m], tf = T[2].tf[i], ti = T[2].ti[i];
            if (tf) b = Math.max(b, T[1] * tf / (tf + norm));
            if (ti) h = Math.max(h, T[1] * (ti === 2 ? 0.75 : 0.2));
          }
          if (b + h < 0.12) miss.push(k);
          sc += s.idf * (b + h);
          cov += s.idf * Math.min(1, (b + h) * 2.2);
        }
        if (!sc) continue;
        cov /= sum;
        sc *= 0.25 + 0.75 * cov * cov;
        if (cats[x.d.cat]) sc *= 1.15;
        for (k = 0; k < askT.length; k++) {                    // 묻는 유형: 요소가 적은 질문일수록 크게 봅니다
          var av = 0;
          for (m = 0; m < askT[k].length; m++) av = Math.max(av, (askT[k][m].ti[i] === 2 ? 0.6 : 0) + askT[k][m].tf[i] / (askT[k][m].tf[i] + norm));
          sc *= 1 + 0.35 * av / (S.length * askT.length);
        }
        var y = +(x.date || '2015').slice(0, 4);
        sc *= 0.94 + 0.008 * Math.max(0, Math.min(16, y - 2010));
        if (x.u.w) sc *= 0.93;
        out.push({ x: x, i: i, score: sc, miss: miss, cov: cov });
      }
      out.sort(function (a, b) { return b.score - a.score; });
      // 요소들이 한 문단 안에 모여 있는 자료를 위로(위쪽 200개만 다시 봅니다)
      out.slice(0, 200).forEach(function (r) { r.best = passage(r.x.u, S); r.score *= 1 + 0.45 * r.best.frac; });
      var head = out.slice(0, 200).sort(function (a, b) { return b.score - a.score; });
      out = head.concat(out.slice(200));
      var top = out.length ? out[0].score : 0, by = {}, list = [];
      out.forEach(function (r) {
        if (r.score < top * 0.22 || S.length > 1 && r.cov < 0.3) return;
        var c = r.x.u.c && r.x.u.c.length ? r.x.u.c[r.x.u.c.length - 1] : null, key = c && sq(c[0]) + c[1];
        if (key && by[key]) {                                   // 같은 회시는 최근 자료 하나로
          var g = by[key], a = r.x, o = g.x;
          if (a.d.id === o.d.id) { list.push(r); return; }
          if (a.d.date > o.d.date) { g.x = a; g.i = r.i; g.best = r.best || null; a = o; }
          (g.also = g.also || []).push({ d: a.d, u: a.u });
          return;
        }
        if (key) by[key] = r;
        list.push(r);
      });
      return { parsed: P, slots: S, list: list, total: list.length };
    }

    // 요소가 가장 많이 모인 줄 묶음(발췌)
    function passage(u, S) {
      var L = u.t.split('\n'), n = L.map(sq), best = { s: -1, a: 0, z: 0, frac: 0 }, all = 0;
      S.forEach(function (s) { all += s.idf; });
      var W = L.length > 60 ? 5 : 4;
      for (var a = 0; a < L.length; a++) {
        var z = Math.min(L.length, a + W), w = n.slice(a, z).join(''), sc = 0;
        S.forEach(function (s) { var m = 0; s.terms.forEach(function (t) { if (t[1] > m && w.indexOf(t[0]) >= 0) m = t[1]; }); sc += s.idf * m; });
        if (a > 0) sc += 0.01;                                 // 제목 줄보다 본문을 먼저
        if (sc > best.s + 1e-9) best = { s: sc, a: a, z: z, frac: Math.min(1, sc / all) };
      }
      return best;
    }
    function terms(S) {
      var o = {};
      (S || []).forEach(function (s) { (s.terms || []).forEach(function (t) { if (t[1] >= 0.6 && t[0].length > 1) o[t[0]] = 1; }); });
      return Object.keys(o).sort(function (a, b) { return b.length - a.length; });
    }
    return { parse: parse, search: search, passage: passage, terms: terms, docs: docs, size: N, units: U };
  }
  var api = { create: create, sq: sq };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NLRC_GUIDE_SEARCH = api;
})(typeof window !== 'undefined' ? window : this);
