// 「행정해석, 판례 검색」 탭 안의 판례·결정례 화면(노동 판례, 산재판례, 인권위 진정사례). interp.js 보다 먼저 불러야 합니다.
// 자료는 prec/<묶음>/ : index.gz(목록·요지, 묶음을 처음 열 때), t/<n>.gz(전문 25건씩, 볼 때), w/<n>.gz(본문 두 글자 색인, 찾을 때). 만들기는 tools/interp/cases.mjs
// 찾는 순서: 사건번호 → 제목·요지에서 찾은 말이 모두 맞은 것 → 본문에 찾은 말이 모두 있는 것 → 일부만 맞은 것
(function () {
  'use strict';
  var PAGE = 30, CF = window.NLRC_CONFLICT;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return Number(n).toLocaleString('ko-KR'); };
  var ymd = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '. ' + +m[3] + '.' : ''; };
  var flat = function (s) { return String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); };
  function get(u, how) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip')))[how](); }); }

  // 왼쪽 목차 + 오른쪽 내용. 행정해석(interp.js)도 같이 씁니다. 좁은 화면에서는 누른 제목 바로 아래에 내용을 폅니다.
  // o.list() 전체 목록, o.row(건) 목차 한 줄, o.pane(건, 순서) 오른쪽 카드, o.onPage(앞 순서, 건들) 목차를 더 그린 뒤
  function split(box, o) {
    box.innerHTML = '<div class="ip-split"><div class="ip-list"><div class="ip-rows"></div><div class="gd-more"></div></div><div class="ip-pane" aria-live="polite"></div></div>';
    var root = box.firstChild, rows = root.querySelector('.ip-rows'), foot = root.querySelector('.gd-more'), pane = root.querySelector('.ip-pane'), shown = 0, sel = -1;
    var wide = function () { return window.innerWidth > 900; };
    var at = function (n) { return rows.querySelector('.ip-item[data-i="' + n + '"]'); };
    function place() {
      var b = at(sel);
      if (wide() || !b) { if (pane.parentNode !== root) root.appendChild(pane); } else if (b.nextSibling !== pane) b.insertAdjacentElement('afterend', pane);
      pane.style.display = b ? '' : 'none';
    }
    function pick(n, again) {
      var old = at(sel); if (old) old.removeAttribute('aria-current');
      sel = n; var b = at(n);
      if (b) { if (!again) o.fresh && o.fresh(o.list()[n]); b.setAttribute('aria-current', 'true'); pane.innerHTML = o.pane(o.list()[n], n); }
      place(); pane.scrollTop = 0;
    }
    function more() {
      var L = o.list(), from = shown, a = L.slice(from, from + PAGE);
      rows.insertAdjacentHTML('beforeend', a.map(function (r, i) { return '<button type="button" class="ip-item" data-i="' + (from + i) + '">' + o.row(r) + '</button>'; }).join(''));
      shown += a.length;
      foot.innerHTML = shown < L.length ? '<button type="button">더 보기(' + num(L.length - shown) + '건 남음)</button>' : '';
      if (sel < 0 && wide()) pick(0);
      if (o.onPage) o.onPage(from, a);
    }
    rows.addEventListener('click', function (e) {
      var b = e.target.closest('.ip-item'); if (!b) return;
      var n = +b.dataset.i;
      if (n === sel && !wide()) return pick(-1);
      pick(n);
      if (!wide()) b.scrollIntoView({ block: 'nearest' });
    });
    rows.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowDown' ? 'nextElementSibling' : e.key === 'ArrowUp' ? 'previousElementSibling' : '', b = d && e.target.closest('.ip-item');
      if (!b) return;
      do b = b[d]; while (b && !b.matches('.ip-item'));
      if (b) { e.preventDefault(); b.focus(); if (wide()) pick(+b.dataset.i); }
    });
    foot.addEventListener('click', function (e) { if (e.target.closest('button')) more(); });
    window.addEventListener('resize', function f() { if (!root.isConnected) return window.removeEventListener('resize', f); if (sel < 0 && wide() && rows.firstChild) pick(+rows.firstChild.dataset.i); place(); });
    more();
    return {
      fill: function (k) { if (rows.querySelectorAll('.ip-item').length < k && shown < o.list().length) more(); },
      redraw: function (n) { if (n === sel) pick(n, true); },
      drop: function (n) { var b = at(n), m = b && (b.nextElementSibling && b.nextElementSibling !== pane ? b.nextElementSibling : b.previousElementSibling); if (!b) return; if (n === sel) pick(wide() && m && m.dataset.i ? +m.dataset.i : -1); b.remove(); }
    };
  }
  // 「원문출처」를 누르면 나오는 줄
  function source(rows) { return '<div class="ip-src" hidden>' + rows.filter(function (r) { return r[1]; }).map(function (r) { return '<div><b>' + esc(r[0]) + '</b> ' + esc(r[1]) + '</div>'; }).join('') + '</div>'; }
  function toggleSource(b) { var d = b.closest('.gd-card').querySelector('.ip-src'); d.hidden = !d.hidden; b.setAttribute('aria-expanded', !d.hidden); }

  // ---------- 본문 모양 ----------
  // 원문은 한 글자도 바꾸지 않고 모양만 지침서처럼 나눕니다: 질의·회시 제목 줄 → 제목 띠, 「□ ○ - *」와 번호 → 들여쓰기.
  // 원문마다 제목을 적는 꼴이 다릅니다: 【질의】, [회시], <답변내용>, □ 질의1
  var HQ = '질\\s*의(?:\\s*(?:요지|내용|사항))?', HA = '(?:질의\\s*)?(?:회\\s*[시신답]|답\\s*변)(?:\\s*(?:요지|내용|사항))?';
  var HB = new RegExp('^\\s*(?:【\\s*([^】]+?)\\s*】|[\\[<〈＜〔]\\s*((?:' + HQ + '|' + HA + '|검토\\s*의견)[\\s.]*\\d*)\\s*[\\]>〉＞〕]|[□■]\\s*((?:' + HQ + '|' + HA + '|검토\\s*의견)[\\s.]*\\d*))\\s*$');
  var IS_A = new RegExp('^' + HA), IS_Q = new RegExp('^' + HQ);
  // PDF 에서 뽑은 글(자료 검색)은 「질의」「A 회시」「주 문」처럼 제목만 적힌 줄이 제목입니다
  var HP = new RegExp('^\\s*((?:[QA]\\s+)?(?:' + HQ + '|' + HA + ')\\s*\\d*|주\\s*문|이\\s*유)\\s*$');
  function head(l, wrap) { var m = HB.exec(l), t = m ? m[1] || m[2] || m[3] : wrap && (HP.exec(l) || [])[1]; var b = t && t.replace(/^[QA]\s+/, ''); return t ? { t: t, k: IS_A.test(b) ? 'a' : IS_Q.test(b) ? 'q' : 'x' } : null; }
  // 본문 → [{ h: 제목 또는 null, L: [줄] }]
  function parts(t, wrap) {
    var P = [{ h: null, L: [] }];
    t.split('\n').forEach(function (l) { var h = head(l, wrap); if (h) P.push({ h: h, raw: l, L: [] }); else P[P.length - 1].L.push(l); });
    return P.filter(function (p) { return p.h || p.L.some(function (l) { return l.trim(); }); });
  }
  // 줄 앞 표시와 그 순위(작을수록 위 단계). 「○○시」 같은 가린 이름이나 「1.5배」는 표시가 아닙니다
  var MARK = [[1, /^[□■❏◆▣▶◾](?=\s*[^\s□■])/], [2, /^\d{1,2}(?:-\d{1,2})?\.(?=\s*[^\s\d.])/], [3, /^[가나다라마바사아자차카타파하]\.(?=\s)/], [4, /^(?:[○〇◦❍●•∙](?=\s*[^\s○〇◦●△×])|ㅇ(?=\s*[^\sㅇ]))/], [5, /^(?:\d{1,2}\)|\(\d{1,2}\)|[①-⑳](?!\s*[ㆍ,~]))(?=\s*\S)/], [6, /^(?:[-‒–－⇒](?=\s*[^\s\d-])|[-‒–－⇒](?=\s+\S))/], [7, /^(?:\*{1,3}|※|[ㆍ·](?=\s*[^\sㆍ·]))/]];
  function mark(s) { for (var i = 0; i < MARK.length; i++) { var m = MARK[i][1].exec(s); if (m) return [MARK[i][0], m[0]]; } return null; }
  // 문장이 끝나지 않은 줄의 다음 줄은 같은 문단입니다. 띄어쓰기를 알 수 없어 붙이지 않고 줄바꿈 그대로 한 문단에 둡니다
  function unwrap(L) {
    var o = [];
    L.forEach(function (l) {
      var s = l.trim(), p = o[o.length - 1];
      if (p && s && !ROW.test(p) && !ROW.test(s) && p !== '…' && s !== '…' && !mark(s) && !WHOLE.test(s) && !WHOLE.test(p) && p.split('\n').pop().length > 18 && !/(?:[.?!:;。]|[다음함임됨])[)\]」”"’']*$/.test(p)) o[o.length - 1] = p + '\n' + s;
      else o.push(s);
    });
    return o;
  }
  var WHOLE = /^(?:【[^】]+】|\[[^\]]+\]|[<＜〈《〔][^>＞〉》〕]+[>＞〉》〕])$/;
  // 표의 한 줄: 「| 칸 | 칸 |」. 칸 안의 빈칸 두 개는 칸 안에서 바뀐 줄입니다
  var ROW = /^\|.*\|$/;
  // mk: 찾은 말 칠하기(글자 → html). plain: 판결문처럼 번호만 있는 글은 들여쓰지 않고 짧은 번호 제목만 굵게
  function lines(L, mk, plain, wrap) {
    var up = [], o = '', gap = false, T = false;
    L.forEach(function (l) {
      var s = l.trim(); if (!s) { gap = true; return; }
      if (wrap && ROW.test(s)) { o += (T ? '' : '<div class="dc-t"><table>') + '<tr>' + s.slice(1, -1).split('|').map(function (c) { return '<td>' + mk(c.trim()).replace(/ {2,}/g, '<br>') + '</td>'; }).join('') + '</tr>'; T = true; gap = false; return; }
      if (T) { o += '</table></div>'; T = false; }
      var m = mark(s), n = 0, c = gap ? ' g' : ''; gap = false;
      if (!m) {
        up = [5];                                              // 표시 없는 문단 아래의 「-」는 한 단계 들여씁니다
        if (WHOLE.test(s) && s.length < 50 || wrap && /^[Ⅰ-Ⅻ]\s*\./.test(s) && s.length < 60) c += ' b';
        o += '<p class="dc-p' + c + '">' + mk(s) + '</p>'; return;
      }
      if (!plain) { while (up.length && up[up.length - 1] >= m[0]) up.pop(); n = Math.min(up.length, 4); up.push(m[0]); }
      if ((plain || wrap && s.indexOf('\n') < 0) && (m[0] === 2 || m[0] === 3) && s.length < 45 && !/[.다]$/.test(s)) c += ' b';
      o += '<div class="dc-l l' + n + (m[0] === 7 ? ' s' : '') + c + '"><span>' + esc(m[1]) + '</span><div>' + mk(s.slice(m[1].length).trim()) + '</div></div>';
    });
    return o + (T ? '</table></div>' : '');
  }
  // how: true 판결문, 'wrap' PDF 에서 뽑아 줄마다 끊긴 글(자료 검색)
  function doc(t, mk, how) {
    var wrap = how === 'wrap', plain = how === true;
    return parts(t, wrap).map(function (p) { return (p.h ? '<div class="dc-h ' + p.h.k + '"><b>' + mk(p.h.t) + '</b></div>' : '') + '<div class="dc-b">' + lines(wrap ? unwrap(p.L) : p.L, mk, plain, wrap) + '</div>'; }).join('');
  }

  // 정렬 단추. 검색어가 없으면 최신선고일순이 기본, 검색하면 정확도순이 기본입니다. 행정해석(interp.js)도 같이 씁니다.
  // how: 'hit' 정확도순(검색했을 때만), 'date' 최신선고일순, 'reg' 최신등록일순. day: 날짜 이름(선고일·회시일·결정일)
  function sorter(name, day, how, asked, text) {
    var rd = function (v, t) { return '<label><input type="radio" name="' + name + '" value="' + v + '"' + (how === v ? ' checked' : '') + '>' + t + '</label>'; };
    return '<div class="gd-sort" role="radiogroup" aria-label="정렬"><span data-r="n">' + text + '</span>' + (asked ? rd('hit', '정확도순') : '') + rd('date', '최신' + day + '순') + rd('reg', '최신등록일순') + '</div>';
  }
  // 날짜가 없는 것은 맨 뒤. 같은 등록일끼리는 선고일이 늦은 것부터. on(건) → { date, at }
  function order(list, how, on) {
    if (how === 'hit') return list.slice();
    var by = function (k) { return function (a, b) { return (on(b)[k] || '').localeCompare(on(a)[k] || ''); }; }, d = by('date'), r = by('at');
    return list.slice().sort(how === 'reg' ? function (a, b) { return r(a, b) || d(a, b); } : d);
  }
  function regDay(at) { return ' · 등록 ' + ymd(at); }

  function mount(el, key, I) {
    var D = null, E = null, ALL = [], LIST = [], RE = null, VIEW = null, RUN = 0, DROP = 0, BASE = [], HOW = 'date', lastQ = '', ASKED = false, NOTE = '', TX = {}, WX = {}, SL = [];
    var $ = function (c) { return el.querySelector('[data-r="' + c + '"]'); };
    var dir = 'prec/' + key + '/';
    function say(t, retry) {
      el.innerHTML = '<div class="lw-card gd-load" role="status">' + esc(t) + (retry ? '<br><button type="button" class="primary" data-r="retry">다시 불러오기</button>' : '') + '</div>';
      if (retry) $('retry').addEventListener('click', load);
    }
    function load() {
      say('자료를 불러오는 중입니다.');
      Promise.all([get(dir + 'index.gz', 'json'), CF && CF.load()]).then(function (z) {
        var d = z[0];
        d.items.forEach(function (r, i) {
          if (!r) return;
          ALL.push({ i: i, id: r[0], court: r[1], no: r[2], date: r[3], title: r[4], sum: r[5], level: r[6], tags: r[7].map(function (t) { return d.tags[t]; }), types: r[8].map(function (t) { return d.types[t]; }), kind: r[9], at: r[10] });
        });
        // 선고일이 없는 판결은 사건번호의 접수연도로 날짜 조건을 가리고(그보다 먼저 선고될 수는 없음), 순서는 맨 뒤에 그 연도순으로 둡니다
        ALL.forEach(function (x) { var y = /^(\d{4}|\d{2})(?=[가-힣])/.exec(x.no); x.on = x.date || (y ? (y[1].length === 2 ? '19' : '') + y[1] : ''); });
        ALL.sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || b.on.localeCompare(a.on); });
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
        sel('from', '날짜', ['2024', '2020', '2015', '2010', '2000'].map(function (y) { return [y, y + '년부터']; }), '모든 날짜') + '<span class="new-line">' + (window.NLRC_NEW.count ? window.NLRC_NEW.count([[D.title, ALL.filter(function (x) { return window.NLRC_NEW.is(x.at); }).length, '건']]) : '') + '</span></div>' +
        '<div class="gd-get" data-r="get" style="display:none"></div><div class="lw-hint">' + { p: '선고 당시 법령을 기준으로 한 판결입니다. 인용하기 전에 이후 판례 변경과 조문 개정, 하급심은 상급심 결과를 확인하세요. 원문: 법제처 국가법령정보센터', s: '선고 당시 법령을 기준으로 한 판결입니다. 인용하기 전에 상급심 결과와 조문 개정을 확인하세요. 선고일이 원문에 없는 판결은 최신선고일순에서 맨 뒤에 놓이고, 날짜 조건은 사건번호의 접수연도로 가립니다. 같은 판결이 두 곳에 있으면 국가법령정보센터 것 하나만 실었습니다. 원문: 법제처 국가법령정보센터, 근로복지공단 산재판례', h: '국가인권위원회가 공개한 결정례 가운데 진정사건입니다. 원문: 국가인권위원회 결정례' }[key] + '</div>' +
        '</div><div data-r="out"></div>';
      $('go').addEventListener('click', run);
      $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
      ['court', 'type', 'tag', 'from'].forEach(function (r) { $(r).addEventListener('change', run); });
      $('out').addEventListener('change', function (e) { if (e.target.name !== 'pcSort-' + key) return; HOW = e.target.value; RUN++; BASE = BASE.filter(function (r) { return !r.gone; }); show(ASKED, NOTE); el.querySelector('input[name="pcSort-' + key + '"]:checked').focus(); });
      $('out').addEventListener('click', onCard);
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
      var me = ++RUN, q = $('q').value.trim(), g = $('get'), f = { court: $('court').value, type: $('type').value, tag: $('tag').value, from: $('from').value };
      if (q !== lastQ) HOW = q ? 'hit' : 'date'; lastQ = q;
      var pass = function (x) { return !(f.court && x.level !== f.court || f.type && x.types.indexOf(f.type) < 0 || f.tag && x.tags.indexOf(f.tag) < 0 || f.from && x.on < f.from); };
      RE = null; SL = []; g.style.display = 'none';
      if (!q) { BASE = ALL.filter(pass).map(function (x) { return { x: x }; }); return show(false, ''); }
      var k = flat(q), no = /\d{2,}[가-힣]{1,3}\d+/.test(k) || /진[정인차기재]\d{3,}/.test(k) ? ALL.filter(function (x) { return pass(x) && flat(x.no).indexOf(k.replace(/^.*?(\d{2,}[가-힣]{1,3}\d+).*$/, '$1')) >= 0; }) : [];
      if (no.length) { BASE = no.map(function (x) { return { x: x }; }); return show(true, ''); }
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
        BASE = A.concat(B, C);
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
      DROP = 0; ASKED = asked; NOTE = note; LIST = order(BASE, HOW, function (r) { return r.x; });
      if (!LIST.length) { return none(note); }
      $('out').innerHTML = sorter('pcSort-' + key, key === 'h' ? '결정일' : '선고일', HOW, asked, (asked ? '검색 결과 ' : '전체 ') + num(LIST.length) + '건' + (note ? ' · ' + esc(note) : '')) + '<div data-r="cards"></div>';
      VIEW = split($('cards'), { list: function () { return LIST; }, row: row, pane: card, fresh: function (r) { r.bad = 0; }, onPage: check });
    }
    function cite(x) { return x.id[0] === 'h' ? '국가인권위원회 ' + (x.date ? ymd(x.date) + ' ' : '') + x.no + ' 결정' : x.court + ' ' + (x.date ? ymd(x.date) + ' 선고 ' : '') + x.no + ' ' + (x.kind.split(' : ')[0] || '판결'); }
    function origin(x) { return x.id[0] === 'l' ? '국가법령정보센터' : x.id[0] === 'c' ? '근로복지공단 산재판례' : '국가인권위원회 결정례'; }
    function row(r) { var x = r.x; return '<span class="t">' + (mk(x.title) || '(사건명 없음)') + '</span><span class="c">' + esc(cite(x)) + (HOW === 'reg' ? regDay(x.at) : '') + window.NLRC_NEW.badge(x.at) + (CF && CF.marked(x.id) ? ' <i>주의</i>' : '') + '</span>'; }
    function card(r, n) {
      var x = r.x, me = RUN;
      // 전문은 볼 때 받습니다. 받는 동안은 요지를 보여 줍니다
      if (r.tx == null && !r.bad) text(x.i).then(function (t) { r.tx = t; }, function () { r.bad = 1; }).then(function () { if (me === RUN) VIEW.redraw(n); });
      return '<div class="gd-card" data-n="' + n + '"><h3>' + (mk(x.title) || '(사건명 없음)') + '</h3><div class="gd-src"><b>' + esc(cite(x)) + '</b>' + (x.kind.split(' : ')[1] ? ' (' + esc(x.kind.split(' : ')[1]) + ')' : '') + window.NLRC_NEW.badge(x.at) + (x.date ? '' : ' · 선고일 표시 없음') + '</div>' +
        '<div class="gd-acts"><button type="button" data-act="src" aria-expanded="false">원문출처</button><button type="button" data-act="copy">원문·출처 복사</button><button type="button" data-send="prec-' + key + '">공유</button></div>' +
        source([['출처', origin(x)], [key === 'h' ? '분류' : '재해 유형', x.types.join(', ')], ['참조법령', x.tags.join(', ')]]) +
        (CF ? CF.box({ set: key, id: x.id, court: x.court, no: x.no, date: x.date, title: x.title, text: r.tx || '', w: CF.wOf(x.id) }) : '') +
        (r.tx != null && window.NLRC_GUIDES && key !== 'h' ? window.NLRC_GUIDES.related({ set: key, no: x.no, date: x.date, text: r.tx }) : '') +
        '<div class="gd-tx">' + (r.tx != null ? doc(r.tx, mk, true) : '<p class="gd-note" role="status">' + (r.bad ? '전문을 불러오지 못했습니다. 인터넷 연결을 확인하고 왼쪽 제목을 다시 눌러 주세요.' : '전문을 불러오는 중입니다.') + '</p>' + (x.sum ? doc(x.sum, mk, true) : '')) + '</div></div>';
    }
    // 「공유」(send.js)로 보낼 내용. 원문 주소는 국가법령정보센터 판례만 있습니다
    (window.NLRC_SHARES = window.NLRC_SHARES || {})['prec-' + key] = function (b) {
      var x = LIST[+b.closest('.gd-card').dataset.n].x;
      return text(x.i).then(function (t) { return { title: x.title || cite(x), cite: cite(x) + ' (' + origin(x) + ')', text: t, url: /^l\d+$/.test(x.id) ? 'https://www.law.go.kr/precInfoP.do?precSeq=' + x.id.slice(1) : '', app: 'interp|' + key + '|' + x.no }; }, function () { throw new Error('전문을 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); });
    };
    function none(note) { $('out').innerHTML = '<div class="lw-card lw-empty">맞는 자료가 없습니다. 말을 줄이거나 조건을 풀어 보세요.' + (note ? '<br>' + esc(note) : '') + '</div>'; }
    function check(from, a) {
      var me = RUN;
      // 본문에서 찾은 건: 색인은 글자쌍이라 실제로 그 말이 없으면 빼고 셉니다
      Promise.all(a.map(function (r, i) {
        if (!r.body) return;
        return text(r.x.i).then(function (t) {
          if (me !== RUN) return;
          var s = flat(r.x.title + t);
          if (!SL.every(function (o) { return o.terms.some(function (w) { return s.indexOf(w[0]) >= 0; }); })) { r.gone = 1; VIEW.drop(from + i); if (++DROP >= LIST.length) { LIST = []; return none(''); } var n = $('n'); n.innerHTML = n.innerHTML.replace(/^검색 결과 [\d,]+건/, '검색 결과 ' + num(LIST.length - DROP) + '건'); return; }
        }).catch(function () { });
      })).then(function () { if (me === RUN && LIST.length) VIEW.fill(15); });   // 걸러지고 몇 건 안 남으면 이어서 더 그립니다
    }
    function onCard(e) {
      if (e.target.closest('a')) return;
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act;
      if (act === 'src') return toggleSource(b);
      var c = b.closest('.gd-card'), x = LIST[+c.dataset.n].x;
      if (act === 'copy') {
        b.textContent = '복사하는 중';
        text(x.i).then(function (t) { return navigator.clipboard.writeText(x.title + '\n\n' + t + '\n\n[출처] ' + cite(x) + ' (' + origin(x) + ')'); }).then(function () { b.textContent = '복사했습니다'; }, function () { b.textContent = '복사하지 못했습니다'; });
        setTimeout(function () { b.textContent = '원문·출처 복사'; }, 2000);
        return;
      }
    }
    load();
    return { focus: function () { if (D) $('q').focus(); } };
  }
  window.NLRC_PREC = { mount: mount, split: split, source: source, toggleSource: toggleSource, sorter: sorter, order: order, regDay: regDay, doc: doc, parts: parts };
})();
