// 「판례, 해석」 탭 안의 판례·결정례 화면(노동 판례, 산재판례, 인권위 진정사례). interp.js 보다 먼저 불러야 합니다.
// 자료는 prec/<묶음>/ : index.gz(목록·요지, 묶음을 처음 열 때), t/<n>.gz(전문 25건씩, 볼 때), w/<n>.gz(본문 두 글자 색인, 찾을 때). 만들기는 tools/interp/cases.mjs
// 찾는 순서: 사건번호 → 제목·요지에서 찾은 말이 모두 맞은 것 → 본문에 찾은 말이 모두 있는 것 → 일부만 맞은 것
(function () {
  'use strict';
  var PAGE = 20;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return Number(n).toLocaleString('ko-KR'); };
  var ymd = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '. ' + +m[3] + '.' : ''; };
  var flat = function (s) { return String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); };
  function get(u, how) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip')))[how](); }); }

  function mount(el, key, I) {
    var D = null, E = null, ALL = [], LIST = [], RE = null, SHOWN = 0, RUN = 0, DROP = 0, TX = {}, WX = {}, SL = [];
    var $ = function (c) { return el.querySelector('[data-r="' + c + '"]'); };
    var dir = 'prec/' + key + '/';
    function say(t, retry) {
      el.innerHTML = '<div class="lw-card gd-load" role="status">' + esc(t) + (retry ? '<br><button type="button" class="primary" data-r="retry">다시 불러오기</button>' : '') + '</div>';
      if (retry) $('retry').addEventListener('click', load);
    }
    function load() {
      say('자료를 불러오는 중입니다.');
      get(dir + 'index.gz', 'json').then(function (d) {
        d.items.forEach(function (r, i) {
          if (!r) return;
          ALL.push({ i: i, id: r[0], court: r[1], no: r[2], date: r[3], title: r[4], sum: r[5], level: r[6], tags: r[7].map(function (t) { return d.tags[t]; }), types: r[8].map(function (t) { return d.types[t]; }), kind: r[9], at: r[10] });
        });
        // 선고일이 없는 판결은 사건번호의 접수연도로 자리를 정합니다(그보다 먼저 선고될 수는 없음)
        ALL.forEach(function (x) { var y = /^(\d{4}|\d{2})(?=[가-힣])/.exec(x.no); x.on = x.date || (y ? (y[1].length === 2 ? '19' : '') + y[1] : ''); });
        ALL.sort(function (a, b) { return b.on.localeCompare(a.on); });
        E = window.NLRC_GUIDE_SEARCH.create({ docs: [{ id: key, title: d.title, cat: '', kind: d.title, date: '', units: ALL.map(function (x) { return { title: x.title, t: x.sum, path: x.types.concat(x.tags).join(' '), c: [[x.id, x.date]], x: x }; }) }] }, I);
        D = d; draw();
      }).catch(function (e) { say('자료를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. (' + e.message + ')', true); });
    }
    function count(f) { var o = {}; ALL.forEach(function (x) { f(x).forEach(function (k) { if (k) o[k] = (o[k] || 0) + 1; }); }); return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; }).map(function (k) { return [k, k + ' (' + num(o[k]) + ')']; }); }
    function draw() {
      var opts = function (a, all) { return '<option value="">' + all + '</option>' + a.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join(''); };
      var sel = function (r, label, a, all) { return '<select data-r="' + r + '" aria-label="' + label + '"' + (a.length ? '' : ' style="display:none"') + '>' + opts(a, all) + '</select>'; };
      var eg = { p: '통상임금 재직조건, 2023다302838', s: '출퇴근 중 교통사고, 소음성 난청', h: '채용 나이 차별, 직장 내 성희롱' }[key] || '';
      var courts = count(function (x) { return [x.level]; }), types = count(function (x) { return x.types; }), tags = count(function (x) { return x.tags; });
      el.innerHTML = '<div class="panel"><div class="lw-top"><input type="search" data-r="q" placeholder="찾는 내용이나 사건번호를 적어 보세요. 예: ' + esc(eg) + '" aria-label="' + esc(D.title) + ' 검색"><button type="button" class="primary" data-r="go">검색</button></div>' +
        '<div class="gd-filters">' + sel('court', '법원', courts, '모든 법원') + sel('type', key === 'h' ? '분류' : '재해 유형', types, key === 'h' ? '모든 분류' : '모든 재해 유형') + sel('tag', '참조법령', tags.length > 1 ? tags : [], '모든 참조법령') +
        sel('from', '날짜', ['2024', '2020', '2015', '2010', '2000'].map(function (y) { return [y, y + '년부터']; }), '모든 날짜') + '<select data-r="sort" aria-label="순서"><option value="">관련도순</option><option value="new">최신순</option></select></div>' +
        '<div class="gd-get" data-r="get" style="display:none"></div><div class="lw-hint">' + { p: '선고 당시 법령을 기준으로 한 판결입니다. 인용하기 전에 이후 판례 변경과 조문 개정, 하급심은 상급심 결과를 확인하세요. 원문: 법제처 국가법령정보센터', s: '선고 당시 법령을 기준으로 한 판결입니다. 인용하기 전에 상급심 결과와 조문 개정을 확인하세요. 선고일이 원문에 없는 판결은 사건번호의 접수연도로 순서를 정했습니다. 같은 판결이 두 곳에 있으면 국가법령정보센터 것 하나만 실었습니다. 원문: 법제처 국가법령정보센터, 근로복지공단 산재판례', h: '국가인권위원회가 공개한 결정례 가운데 진정사건입니다. 원문: 국가인권위원회 결정례' }[key] + '</div>' +
        '<div class="new-line">' + (window.NLRC_NEW.count ? window.NLRC_NEW.count([[D.title, ALL.filter(function (x) { return window.NLRC_NEW.is(x.at); }).length, '건']]) : '') + '</div></div><div data-r="out"></div>';
      $('go').addEventListener('click', run);
      $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
      ['court', 'type', 'tag', 'from', 'sort'].forEach(function (r) { $(r).addEventListener('change', run); });
      $('out').addEventListener('click', onCard);
      $('out').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches('.gd-card h3')) e.target.click(); });
      run();
    }

    // ---------- 찾기 ----------
    function text(i) { var n = Math.floor(i / D.per); TX[n] = TX[n] || get(dir + 't/' + n + '.gz', 'json').catch(function (e) { delete TX[n]; throw e; }); return TX[n].then(function (a) { return a[i % D.per]; }); }
    function postings(g) {                                   // 글자쌍 하나 → 번호 목록. null 은 흔해서 색인하지 않은 쌍
      var a = g.charCodeAt(0), b = g.charCodeAt(1), n = (a * 31 + b) % D.files;
      WX[n] = WX[n] || get(dir + 'w/' + n + '.gz', 'arrayBuffer').then(function (buf) {
        var v = new DataView(buf), m = {}, p = 0;
        while (p < buf.byteLength) { var k = String.fromCharCode(v.getUint16(p, true), v.getUint16(p + 2, true)), len = v.getUint32(p + 4, true); p += 8; if (len === 0xffffffff) m[k] = null; else { m[k] = new Uint8Array(buf, p, len); p += len; } }
        return m;
      }).catch(function (e) { delete WX[n]; throw e; });
      return WX[n].then(function (m) {
        if (!(g in m)) return []; if (!m[g]) return null;
        for (var o = [], q = m[g], i = -1, d = 0, s = 0, k = 0; k < q.length; k++) { d |= (q[k] & 127) << s; if (q[k] & 128) s += 7; else { i += d + 1; o.push(i); d = s = 0; } }
        return o;
      });
    }
    function docsOf(term) {
      var gs = {}; for (var j = 0; j + 1 < term.length; j++) gs[term.substr(j, 2)] = 1;
      return Promise.all(Object.keys(gs).map(postings)).then(function (L) {
        L = L.filter(Boolean).sort(function (a, b) { return a.length - b.length; });
        if (!L.length) return null;
        var s = new Set(L[0]); L.slice(1).forEach(function (a) { var t = new Set(); a.forEach(function (i) { if (s.has(i)) t.add(i); }); s = t; });
        return s;
      });
    }
    // 찾는 말마다(비슷한 말 포함) 본문에 있는 건을 모아, 모든 말이 있는 건만 남깁니다
    function inBody(slots) {
      return Promise.all(slots.map(function (s) {
        return Promise.all(s.terms.filter(function (t) { return t[1] >= 0.7 && t[0].length > 1; }).map(function (t) { return docsOf(t[0]); })).then(function (L) {
          if (!L.length || L.indexOf(null) >= 0) return null;
          var u = new Set(); L.forEach(function (x) { x.forEach(function (i) { u.add(i); }); }); return u;
        });
      })).then(function (L) {
        L = L.filter(Boolean); if (!L.length) return new Set();
        return L.reduce(function (a, b) { var t = new Set(); a.forEach(function (i) { if (b.has(i)) t.add(i); }); return t; });
      });
    }
    function run() {
      var me = ++RUN, q = $('q').value.trim(), g = $('get'), f = { court: $('court').value, type: $('type').value, tag: $('tag').value, from: $('from').value }, late = $('sort').value;
      var pass = function (x) { return !(f.court && x.level !== f.court || f.type && x.types.indexOf(f.type) < 0 || f.tag && x.tags.indexOf(f.tag) < 0 || f.from && x.on < f.from); };
      RE = null; SL = []; g.style.display = 'none';
      if (!q) { LIST = ALL.filter(pass).map(function (x) { return { x: x }; }); return show(false, ''); }
      var k = flat(q), no = /\d{2,}[가-힣]{1,3}\d+/.test(k) || /진[정인차기재]\d{3,}/.test(k) ? ALL.filter(function (x) { return pass(x) && flat(x.no).indexOf(k.replace(/^.*?(\d{2,}[가-힣]{1,3}\d+).*$/, '$1')) >= 0; }) : [];
      if (no.length) { LIST = no.map(function (x) { return { x: x }; }); return show(true, ''); }
      var R = E.search(q, {}), P = R.parsed;
      SL = (R.slots || []).filter(function (s) { return !s.weak; });
      var gone = P.none.map(function (w) { return { idf: 5, find: {}, terms: [[flat(w), 1]], label: w }; }).filter(function (s) { return s.terms[0][0].length > 1; });
      SL = SL.concat(gone);
      RE = markRe(E.terms(SL));
      if (SL.length) { g.style.display = ''; g.innerHTML = '<b>함께 찾은 말</b>' + SL.map(function (s) { return '<span class="ip-term" title="' + esc(s.terms.map(function (t) { return t[0]; }).join(', ')) + '">' + esc(s.label) + '</span>'; }).join(''); }
      $('out').innerHTML = '<div class="lw-hint" role="status">본문에서도 찾고 있습니다.</div>';
      inBody(SL).then(function (set) { return [set, '']; }, function () { return [new Set(), '본문 색인을 불러오지 못해 제목과 요지에서만 찾았습니다.']; }).then(function (b) {
        if (me !== RUN) return;
        var A = [], C = [], had = {};
        R.list.forEach(function (r) { var x = r.x.u.x; if (!pass(x)) return; var full = !gone.length && !r.miss.length; had[x.i] = 1; if (!full && b[0].has(x.i)) { had[x.i] = 0; return; } (full ? A : C).push({ x: x, best: r.best }); });
        var B = ALL.filter(function (x) { return b[0].has(x.i) && !had[x.i] && pass(x); }).map(function (x) { return { x: x, body: 1 }; });
        if (gone.length) C = [];
        LIST = A.concat(B, C);
        if (late) LIST.sort(function (p, r) { return r.x.on.localeCompare(p.x.on); });
        show(true, b[1]);
      });
    }
    function markRe(words) { return words.length ? new RegExp(words.map(function (t) { return t.split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('[\\s·ㆍ․･\\-]*'); }).join('|'), 'gi') : null; }
    function mk(t) {
      if (!RE) return esc(t);
      var o = '', p = 0; RE.lastIndex = 0;
      for (var m; (m = RE.exec(t));) { if (!m[0]) { RE.lastIndex++; continue; } o += esc(t.slice(p, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; p = m.index + m[0].length; }
      return o + esc(t.slice(p));
    }

    // ---------- 목록 ----------
    function show(asked, note) {
      SHOWN = DROP = 0;
      if (!LIST.length) { return none(note); }
      $('out').innerHTML = '<div class="lw-hint" style="margin:0 2px 8px" data-r="n">' + (asked ? '검색 결과 ' : '전체 ') + num(LIST.length) + '건' + (asked && !$('sort').value ? '' : ', 최신순') + (note ? ' · ' + esc(note) : '') + '</div><div data-r="cards"></div><div class="gd-more" data-r="more"></div>';
      more();
    }
    function cite(x) { return x.id[0] === 'h' ? '국가인권위원회 ' + (x.date ? ymd(x.date) + ' ' : '') + x.no + ' 결정' : x.court + ' ' + (x.date ? ymd(x.date) + ' 선고 ' : '') + x.no + ' ' + (x.kind.split(' : ')[0] || '판결'); }
    function origin(x) { return x.id[0] === 'l' ? '국가법령정보센터' : x.id[0] === 'c' ? '근로복지공단 산재판례' : '국가인권위원회 결정례'; }
    function card(r, n) {
      var x = r.x;
      return '<div class="gd-card" data-n="' + n + '"><h3 tabindex="0" role="button" aria-expanded="false">' + (mk(x.title) || '(사건명 없음)') + '</h3><div class="gd-src"><b>' + esc(cite(x)) + '</b>' + (x.kind.split(' : ')[1] ? ' (' + esc(x.kind.split(' : ')[1]) + ')' : '') + window.NLRC_NEW.badge(x.at) + ' · ' + esc(origin(x)) + (x.date ? '' : ' · 선고일 표시 없음') + (x.types.length ? ' · ' + x.types.map(esc).join(', ') : '') + '</div>' +
        '<div class="gd-tx cut">' + (x.sum && !r.body ? mk(x.sum.slice(0, 600)) : r.body ? '본문을 불러오는 중입니다.' : '요지가 실리지 않은 판결입니다. 「전문 보기」를 눌러 주세요.') + '</div>' +
        '<div class="gd-acts"><button type="button" data-act="open">전문 보기</button><button type="button" data-act="copy">원문·출처 복사</button></div></div>';
    }
    function none(note) { $('out').innerHTML = '<div class="lw-card lw-empty">맞는 자료가 없습니다. 말을 줄이거나 조건을 풀어 보세요.' + (note ? '<br>' + esc(note) : '') + '</div>'; }
    function more() {
      var from = SHOWN, a = LIST.slice(from, from + PAGE), me = RUN;
      $('cards').insertAdjacentHTML('beforeend', a.map(function (r, i) { return card(r, from + i); }).join(''));
      SHOWN += a.length;
      $('more').innerHTML = SHOWN < LIST.length ? '<button type="button" data-act="more">더 보기(' + num(LIST.length - SHOWN) + '건 남음)</button>' : '';
      // 본문에서 찾은 건은 찾은 말이 모인 대목을 보여 줍니다. 색인은 글자쌍이라 실제로 그 말이 없으면 빼고 셉니다
      a.forEach(function (r, i) {
        if (!r.body) return;
        text(r.x.i).then(function (t) {
          if (me !== RUN) return;
          var c = $('cards').querySelector('[data-n="' + (from + i) + '"]'), s = flat(r.x.title + t);
          if (!SL.every(function (o) { return o.terms.some(function (w) { return s.indexOf(w[0]) >= 0; }); })) { c.remove(); if (++DROP >= LIST.length) { LIST = []; return none(''); } var n = $('n'); n.innerHTML = n.innerHTML.replace(/^검색 결과 [\d,]+건/, '검색 결과 ' + num(LIST.length - DROP) + '건'); return; }
          var b = E.passage({ title: r.x.title, t: t }, SL), L = t.split('\n'), h = L.slice(b.a, b.z).join('\n'), p = 0;
          if (RE) { RE.lastIndex = 0; var m = RE.exec(h); p = m ? Math.max(0, m.index - 120) : 0; }
          c.querySelector('.gd-tx').innerHTML = '<span class="gd-note">본문 중</span> … ' + mk(h.slice(p, p + 500)) + ' …';
        }).catch(function () { if (me === RUN) { var c = $('cards').querySelector('[data-n="' + (from + i) + '"] .gd-tx'); if (c) c.textContent = r.x.sum || '본문을 불러오지 못했습니다.'; } });
      });
    }
    function onCard(e) {
      if (e.target.closest('a')) return;
      var b = e.target.closest('[data-act],.gd-card h3'); if (!b) return;
      var act = b.dataset.act || 'open';
      if (act === 'more') return more();
      var c = b.closest('.gd-card'), x = LIST[+c.dataset.n].x;
      if (act === 'copy') {
        b.textContent = '복사하는 중';
        text(x.i).then(function (t) { return navigator.clipboard.writeText(x.title + '\n\n' + t + '\n\n[출처] ' + cite(x) + ' (' + origin(x) + ')'); }).then(function () { b.textContent = '복사했습니다'; }, function () { b.textContent = '복사하지 못했습니다'; });
        setTimeout(function () { b.textContent = '원문·출처 복사'; }, 2000);
        return;
      }
      var tx = c.querySelector('.gd-tx'), on = tx.classList.contains('cut'), o = c.querySelector('[data-act=open]');
      if (!on) { tx.innerHTML = c._cut; tx.classList.add('cut'); o.textContent = '전문 보기'; c.querySelector('h3').setAttribute('aria-expanded', false); return; }
      o.textContent = '불러오는 중';
      text(x.i).then(function (t) { c._cut = tx.innerHTML; tx.innerHTML = (x.tags.length ? '<span class="gd-note">참조법령 ' + x.tags.map(esc).join(', ') + '</span>\n' : '') + mk(t); tx.classList.remove('cut'); o.textContent = '접기'; c.querySelector('h3').setAttribute('aria-expanded', true); }, function () { o.textContent = '불러오지 못했습니다. 다시 누르기'; });
    }
    load();
    return { focus: function () { if (D) $('q').focus(); } };
  }
  window.NLRC_PREC = { mount: mount };
})();
