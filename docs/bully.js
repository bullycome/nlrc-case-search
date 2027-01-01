// 관리자 전용 탭 「직장내 괴롭힘 판례」. vault.js 뒤에, laws.js 보다 먼저 불러야 합니다.
// 화면과 검색 방식은 「노동위원회 판정례」 탭과 같습니다. 표시 도우미(esc, hl, nz, stripJosa, SYN, STOP)도 index.html 것을 같이 씁니다.
// 판례 내용은 저장소와 배포 파일에 두지 않습니다. 관리자가 엑셀을 고르면 브라우저 안에서 읽어 비공개 구글 드라이브(vault)에
// 저장하고, 비밀번호가 맞을 때만 받아 옵니다. 받은 내용은 메모리에만 두고 잠기면 지웁니다.
(function () {
  'use strict';
  var V = window.NLRC_VAULT;
  if (!V) return;
  var on = false, gen = 0, MAXRAW = 100 * 1048576;
  var TOPS = ['괴롭힘 여부', '성희롱 여부'];           // 엑셀에서 이 두 시트만 보여 줍니다(노무사님 요청, 2026. 12. 31.)
  var ROWS = [], SUB = {}, top = TOPS[0], allTypes = false, page = 1, per = 50, sortKey = 'date', sortDir = -1, QI = null;
  var $ = function (id) { return document.getElementById(id); }, num = function (n) { return n.toLocaleString('ko-KR'); };

  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'bullyWrap'; w.style.display = 'none'; w.setAttribute('data-private', '');
  var foot = $('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);

  // ---------- 엑셀 읽기 ----------
  async function inflate(b) {
    var r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), out = [], n = 0;
    for (var x; !(x = await r.read()).done;) {
      n += x.value.length; if (n > MAXRAW) { r.cancel(); throw new Error('파일이 너무 큽니다.'); }
      out.push(x.value);
    }
    return new Uint8Array(await new Blob(out).arrayBuffer());
  }
  function unzip(u) {
    var v = new DataView(u.buffer, u.byteOffset, u.length), e = u.length - 22, files = {};
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('엑셀(xlsx) 파일이 아니거나 암호가 걸려 있습니다.');
    for (var i = 0, n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); i < n && v.getUint32(p, true) === 0x02014b50; i++) {
      var nl = v.getUint16(p + 28, true);
      files[new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl))] = { m: v.getUint16(p + 10, true), s: v.getUint32(p + 20, true), o: v.getUint32(p + 42, true) };
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return async function (name) {
      var f = files[name]; if (!f) return null;
      var a = f.o + 30 + v.getUint16(f.o + 26, true) + v.getUint16(f.o + 28, true), b = u.subarray(a, a + f.s);
      return new DOMParser().parseFromString(new TextDecoder().decode(f.m === 8 ? await inflate(b) : b), 'application/xml');
    };
  }
  var all = function (n, t) { return n ? Array.prototype.slice.call(n.getElementsByTagNameNS('*', t)) : []; };
  // 후리가나(rPh)를 뺀 글자
  function texts(n) { return all(n, 't').filter(function (t) { return t.parentNode.localName !== 'rPh'; }).map(function (t) { return t.textContent; }).join(''); }
  function colNo(ref) { for (var i = 0, n = 0; i < ref.length && /[A-Z]/.test(ref[i]); i++) n = n * 26 + ref.charCodeAt(i) - 64; return n - 1; }
  function ymd(v) {                                  // 엑셀 날짜 숫자, 2023.6.23., 2023-06-23 → 2023-06-23
    v = String(v).trim();
    if (/^\d{4,6}(\.\d+)?$/.test(v)) return new Date(Math.round((+v - 25569) * 864e5)).toISOString().slice(0, 10);
    var m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(v), z = function (s) { return ('0' + s).slice(-2); };
    return m ? m[1] + '-' + z(m[2]) + '-' + z(m[3]) : '';
  }
  // → { sheets: [{ name, head: [열 이름], rows: [[행 번호, 칸, …]] }] }. 사건번호가 있는 시트는 「판결일」 하나로 합칩니다
  async function readXlsx(u) {
    var get = unzip(u), book = await get('xl/workbook.xml'), rel = {}, out = [];
    if (!book) throw new Error('엑셀(xlsx) 파일이 아닙니다.');
    all(await get('xl/_rels/workbook.xml.rels'), 'Relationship').forEach(function (r) { rel[r.getAttribute('Id')] = r.getAttribute('Target'); });
    var ss = all(await get('xl/sharedStrings.xml'), 'si').map(texts);
    for (var sh of all(book, 'sheet')) {
      var t = rel[sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')] || '';
      var x = await get(t[0] === '/' ? t.slice(1) : 'xl/' + t), raw = [];
      all(x, 'row').forEach(function (r) {
        var a = [];
        all(r, 'c').forEach(function (c) {
          var k = c.getAttribute('t'), v = all(c, 'v')[0], s = k === 'inlineStr' ? texts(c) : v ? v.textContent : '';
          if (k === 's') s = ss[+s] || '';
          if (k === 'e') s = '';
          s = s.replace(/_x000D_|\r/g, '');
          if (s.trim()) a[colNo(c.getAttribute('r'))] = s;
        });
        if (a.length) raw.push([+r.getAttribute('r'), a]);
      });
      if (raw.length < 2) continue;
      var h = raw[0][1], width = raw.reduce(function (m, r) { return Math.max(m, r[1].length); }, 0), head = [], cols = [];
      for (var i = 0; i < width; i++) {
        var nm = (h[i] || '비고').trim();
        if (nm === '판결일') { if (head[0] !== nm) { head.unshift(nm); cols.unshift([]); } cols[0].push(i); }
        else { head.push(nm); cols.push([i]); }
      }
      out.push({ name: sh.getAttribute('name').trim(), head: head, rows: raw.slice(1).map(function (r) {
        return [r[0]].concat(cols.map(function (c, j) {
          if (head[j] !== '판결일') return r[1][c[0]] || '';
          return c.map(function (k) { return r[1][k] ? ymd(r[1][k]) || r[1][k] : ''; }).filter(Boolean)[0] || '';
        }));
      }) });
    }
    if (!out.some(function (s) { return s.head.indexOf('사건번호') >= 0; })) throw new Error('첫 줄에 「사건번호」 칸이 있는 시트를 찾지 못했습니다.');
    return { sheets: out };
  }

  // ---------- 자료 ----------
  function split(s) {                                // 괄호 밖의 쉼표에서 나누고, 괄호 안 세부 내용은 유형 이름에서 뺍니다
    var out = [], b = '', d = 0;
    for (var c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && d <= 0) { out.push(b); b = ''; } else b += c; }
    return out.concat(b).map(function (x) { return x.trim().replace(/\s*\(.*\)$/, '') || x.trim(); }).filter(function (x, i, a) { return x && x !== '-' && a.indexOf(x) === i; });
  }
  function verdict(s) { return !s || s === '-' ? '' : /^불인정/.test(s) ? '불인정' : /^인정/.test(s) ? '인정' : s; }
  function prepare(d) {
    ROWS = [];
    d.sheets.filter(function (s) { return TOPS.indexOf(s.name.trim()) >= 0; }).forEach(function (s) {
      var at = function (re) { return s.head.findIndex(function (h) { return re.test(h); }); };
      var iD = at(/^판결일$/), iC = at(/^법원$/), iN = at(/^사건번호$/), iT = at(/^(유형|구분)$/), iO = at(/원래 표기/), iV = at(/(판단|여부|여부\(결론\))$/), iU = at(/^상급심$/), iB = at(/^비고/), iX = at(/^이유$/);
      if (iN < 0) return;
      if (iX < 0) iX = at(/^내용$/);
      s.rows.forEach(function (r) {
        var g = function (i) { return i < 0 ? '' : String(r[i + 1] || '').trim(); }, one = function (i) { return g(i).replace(/\s+/g, ' '); };
        var x = {
          top: s.name.trim(), date: g(iD), court: g(iC).replace(/\s+/g, ' ').replace(/지법(?=[가-힣\s]|$)/, '지방법원').replace(/지방법원(?=[가-힣]+지원)/, '지방법원 '), no: one(iN),
          type: one(iT) === '-' ? '' : one(iT), orig: one(iO) !== one(iT) ? one(iO) : '', sub: split(one(iT)), vraw: one(iV) === '-' ? '' : one(iV), win: verdict(one(iV)), text: g(iX), note: g(iB), upper: g(iU),
          more: s.head.map(function (h, i) { return [i, h, g(i)]; }).filter(function (y) { return y[2] && [iD, iC, iN, iT, iO, iV, iU, iB, iX].indexOf(y[0]) < 0; })
        };
        x.extra = x.more.map(function (y) { return y[1] + ': ' + y[2]; }).join('\n');
        x.hay = nz([x.date, x.no, x.court, x.vraw, x.top, x.type, x.orig, x.text, x.note, x.upper, x.extra].join(' ')); x.tag = nz(x.type + ' ' + x.extra);
        ROWS.push(x);
      });
    });
  }

  // ---------- 검색(「노동위원회 판정례」와 같은 유사어·조사 처리) ----------
  function parse(q) {
    var I = { groups: [], win: '', year: '', recent: false };
    q.trim().split(/\s+/).filter(Boolean).forEach(function (t0) {
      var t = t0.toLowerCase(), y = /^(20\d\d)년?(?:도)?$/.exec(t);
      if (t === '인정' || t === '불인정') { I.win = t; return; }
      if (y) { I.year = y[1]; return; }
      if (t === '최근') { I.recent = true; return; }
      t = stripJosa(t); if (STOP[t] || STOP[t0]) return;
      var n = nz(t), g = [n]; if (!n) return;
      Object.keys(SYN).forEach(function (k) { if (n === nz(k)) SYN[k].forEach(function (s) { s = nz(s); if (g.indexOf(s) < 0) g.push(s); }); });
      I.groups.push(g);
    });
    return I;
  }
  function base(r, skipTop) {
    var c = $('blC').value, v = $('blV').value, a = $('blFrom').value, b = $('blTo').value;
    if (c && r.court !== c || v && r.win !== v || a && r.date < a || b && r.date > b || !skipTop && r.top !== top) return false;
    if (QI.win && r.win !== QI.win || QI.year && r.date.slice(0, 4) !== QI.year) return false;
    if (QI.recent) { var d = new Date(); d.setFullYear(d.getFullYear() - 2); if (r.date < d.toISOString().slice(0, 10)) return false; }
    return QI.groups.every(function (g) { return g.some(function (t) { return r.hay.indexOf(t) >= 0; }); });
  }
  function score(r) { return QI.groups.reduce(function (s, g) { return s + Math.max.apply(null, g.map(function (t, i) { return (r.tag.indexOf(t) >= 0 ? 3 : r.hay.indexOf(t) >= 0 ? 1 : 0) * (i ? 0.8 : 1); })); }, 0); }
  function picked() { return Object.keys(SUB).filter(function (k) { return SUB[k]; }); }
  function list() {
    var p = picked(), L = ROWS.filter(function (r) { return base(r) && p.every(function (t) { return r.sub.indexOf(t) >= 0; }); });
    if (sortKey === '_rel') L.forEach(function (r) { r._rel = score(r); });
    var k = sortKey, d = k === '_rel' ? -1 : sortDir;
    return L.sort(function (a, b) { return a[k] < b[k] ? -d : a[k] > b[k] ? d : a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  }

  // ---------- 화면 ----------
  var COLS = [['date', '판결일'], ['no', '사건번호'], ['court', '법원'], ['win', '판단'], ['type', '분류'], ['text', '주요 내용'], ['note', '비고 (고려요소)'], ['upper', '상급심']];
  function opts(id, label, f) {
    var c = {}; ROWS.forEach(function (r) { var k = f(r); if (k) c[k] = (c[k] || 0) + 1; });
    $(id).innerHTML = '<option value="">' + label + '</option>' + Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }).map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('');
  }
  function frame() {
    w.innerHTML = '<div class="panel"><div class="bar"><input type="search" id="blQ" autocomplete="off" placeholder="검색: 사건번호, 법원, 유형, 판결 내용 (띄어 쓴 단어는 모두 포함된 사건만 표시)">' +
      '<select id="blC" aria-label="법원"></select><select id="blV" aria-label="판단"></select><input type="date" id="blFrom" title="판결일 시작"><input type="date" id="blTo" title="판결일 끝"><button type="button" data-bl="reset">필터 초기화</button><button type="button" data-bl="pick">엑셀 바꾸기</button></div><div class="qhint" id="blHint"></div></div>' +
      '<div id="blUp"></div>' +
      '<div class="tabs" id="blTabs"></div><div id="blSubs"></div>' +
      '<div class="tablewrap" id="blWrap"><table><thead><tr id="blHead"></tr></thead><tbody id="blBody"></tbody></table></div><div class="pager" id="blPager"></div>';
    opts('blC', '법원 전체', function (r) { return r.court; }); opts('blV', '판단 전체', function (r) { return r.win; });
    render();
  }
  // 큰따옴표 안의 내용만 파란 글자로 표시합니다. 짝이 빠져 닫는 따옴표로 보이는 것은 여는 따옴표로 쓰지 않습니다
  function quotes(t) {
    var p = [], out = [], i, m, re = /["“”]/g;
    while ((m = re.exec(t))) p.push(m.index);
    for (i = 0; i < p.length - 1; i++) {
      var after = t.slice(p[i] + 1, p[i] + 6), before = t[p[i] - 1] || ' ';
      if (t[p[i]] === '”' || /^(이?라[고는며면]|이?란|고\s|며\s|는\s|등\s)/.test(after) || /^[\s,.)]/.test(after) && !/[\s(]/.test(before)) continue;
      out.push([p[i] + 1, p[++i]]);
    }
    return out;
  }
  function paint(t, end, q) {
    var h = '', at = 0;
    quotes(t).forEach(function (x) { if (x[0] >= end) return; var e = Math.min(x[1], end); h += hl(t.slice(at, x[0]), q) + '<span class="blu">' + hl(t.slice(x[0], e), q) + '</span>'; at = e; });
    return h + hl(t.slice(at, end), q);
  }
  function cell(r, q) {
    var t = r.text, cut = 420, n = t.length;
    if (n > cut) { var e = t.slice(0, cut).search(/[.다]\s[^.]*$/); n = e > 200 ? e + 1 : cut; }
    return (r.extra ? '<div><b>' + hl(r.extra, q).replace(/\n/g, '<br>') + '</b></div>' : '') + (t ? paint(t, n, q) : '<span class="muted">엑셀에 적힌 내용이 없습니다.</span>') +
      (n < t.length ? ' …<div class="ex" style="max-width:none"><details><summary>내용 전체 펼치기</summary><div class="full">' + paint(t, t.length, q) + '</div></details></div>' : '');
  }
  function render() {
    QI = parse($('blQ').value);
    var L = list(), q = [].concat.apply([], QI.groups).slice(0, 40), pages = Math.max(1, Math.ceil(L.length / per)); page = Math.min(Math.max(1, page), pages);
    var S = L.slice((page - 1) * per, page * per);
    $('blHead').innerHTML =
      COLS.map(function (c) { return '<th data-blk="' + c[0] + '">' + c[1] + '<span class="ar">' + (sortKey === c[0] ? sortDir > 0 ? '▲' : '▼' : '↕') + '</span></th>'; }).join('');
    $('blBody').innerHTML = S.map(function (r) {
      return '<tr><td style="white-space:nowrap">' + esc(r.date) + '</td><td style="white-space:nowrap">' + hl(r.no, q) + '</td><td>' + hl(r.court, q) + '</td>' +
        '<td>' + (r.vraw ? '<span class="tag ' + (/^(인정|부당)/.test(r.win) ? 'res-red' : /^(불인정|정당)/.test(r.win) ? 'res-green' : 'res-u') + '">' + esc(r.win) + '</span>' + (r.vraw !== r.win ? '<div class="src">' + esc(r.vraw) + '</div>' : '') : '') + '</td>' +
        '<td style="min-width:150px"><div class="src" style="margin-bottom:2px">' + esc(r.top) + '</div><b>' + hl(r.type, q) + '</b>' + (r.orig ? '<div class="src">원래 표기: ' + esc(r.orig) + '</div>' : '') + '</td>' +
        '<td class="sum" style="max-width:620px;white-space:pre-line">' + cell(r, q) + '</td><td style="min-width:180px;max-width:320px;white-space:pre-line">' + hl(r.note, q) + '</td><td style="max-width:220px;white-space:pre-line">' + hl(r.upper, q) + '</td></tr>';
    }).join('') || '<tr><td colspan="8" style="text-align:center;padding:40px" class="muted">조건에 맞는 사건이 없습니다.</td></tr>';
    $('blPager').innerHTML = '<span class="muted">' + num(L.length) + '건 중 ' + (L.length ? num((page - 1) * per + 1) + '–' + num(Math.min(page * per, L.length)) : 0) + '</span> <button data-blpg="1">≪</button><button data-blpg="' + (page - 1) + '">‹</button> <span>' + page + ' / ' + pages + '</span> <button data-blpg="' + (page + 1) + '">›</button><button data-blpg="' + pages + '">≫</button> <select id="blPer">' + [25, 50, 100, 200].map(function (k) { return '<option' + (k === per ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select>건씩';
    var h = QI.groups.map(function (g) { return g[0] + (g.length > 1 ? '(+' + (g.length - 1) + '개 유사어)' : ''); }).concat(QI.win ? '판단 ' + QI.win : [], QI.year ? QI.year + '년' : [], QI.recent ? '최근 2년' : []);
    $('blHint').textContent = h.length ? '검색 해석: ' + h.join(' · ') + (sortKey === '_rel' ? ' · 관련도순 정렬' : '') : '';
    facets();
  }
  function facets() {
    var A = ROWS.filter(function (r) { return base(r, true); }), c = {}, s = {}, p = picked();
    A.forEach(function (r) { c[r.top] = (c[r.top] || 0) + 1; });
    var tab = function (v, t, n) { return '<span class="tab' + (top === v ? ' on' : '') + '" data-bltop="' + esc(v) + '">' + esc(t) + '<span class="n">' + num(n) + '</span></span>'; };
    $('blTabs').innerHTML = '<span class="lbl">분류</span>' + TOPS.map(function (t) { return tab(t, t, c[t] || 0); }).join('');
    A.forEach(function (r) { if (r.top === top && p.every(function (t) { return r.sub.indexOf(t) >= 0; })) r.sub.forEach(function (t) { s[t] = (s[t] || 0) + 1; }); });
    p.forEach(function (t) { s[t] = s[t] || 0; });
    var T = Object.keys(s).sort(function (a, b) { return s[b] - s[a] || a.localeCompare(b, 'ko'); }), few = T.filter(function (t) { return s[t] < 2 && !SUB[t]; }), cut = T.length > 40 && few.length > 5;
    $('blSubs').innerHTML = '<span class="lbl">유형 (여러 개 체크하면 체크한 유형을 모두 가진 사건만 표시)</span><div class="subbox">' + T.filter(function (t) { return !cut || allTypes || few.indexOf(t) < 0; }).map(function (t) { return '<label style="white-space:normal"><input type="checkbox" data-blsub="' + esc(t) + '"' + (SUB[t] ? ' checked' : '') + '> ' + esc(t) + '<span class="n">' + num(s[t]) + '</span></label>'; }).join('') +
      (cut ? '<span class="lk" style="margin:0" data-bl="types">' + (allTypes ? '1건인 유형 접기' : '1건인 유형 ' + num(few.length) + '개 더 보기') + '</span>' : '') + '</div>';
  }

  // index.html 의 표·탭 처리가 이 화면의 누름을 자기 것으로 받지 않게 여기서 멈춥니다
  w.addEventListener('click', function (e) {
    e.stopPropagation();
    var g = function (a) { return e.target.closest('[data-' + a + ']'); }, b;
    if ((b = g('bltop'))) { top = b.dataset.bltop; SUB = {}; allTypes = false; page = 1; return render(); }
    if ((b = g('blpg'))) { page = +b.dataset.blpg || 1; render(); $('blWrap').scrollTop = 0; return; }
    if ((b = g('blk'))) { var k = b.dataset.blk; if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = k === 'date' ? -1 : 1; } return render(); }
    if (!(b = g('bl'))) return;
    var a = b.dataset.bl;
    if (a === 'reset') { ['blQ', 'blC', 'blV', 'blFrom', 'blTo'].forEach(function (i) { $(i).value = ''; }); SUB = {}; page = 1; sortKey = 'date'; sortDir = -1; render(); }
    else if (a === 'types') { allTypes = !allTypes; facets(); }
    else if (a === 'pick') picker(false);
    else if (a === 'reload') load();
  });
  w.addEventListener('change', function (e) {
    e.stopPropagation();
    var t = e.target, d = t.dataset;
    if (t.id === 'blFile') { if (t.files[0]) save(t.files[0]); }
    else if (t.id === 'blPer') { per = +t.value; page = 1; render(); }
    else if (d.blsub != null) { SUB[d.blsub] = t.checked; page = 1; render(); }
  });
  var tmr;
  w.addEventListener('input', function (e) {
    var i = e.target.id;
    if (i === 'blQ') { clearTimeout(tmr); tmr = setTimeout(function () { if (!$('blQ')) return; var q = !!$('blQ').value.trim(); if (q && sortKey === 'date' && sortDir < 0) sortKey = '_rel'; if (!q && sortKey === '_rel') { sortKey = 'date'; sortDir = -1; } page = 1; render(); }, 250); }
    else if (/^bl(C|V|From|To)$/.test(i)) { page = 1; render(); }
  });

  // ---------- 열기와 잠그기 ----------
  function say(t, again) { w.innerHTML = '<div class="lw-card lw-empty">' + esc(t) + (again ? ' <button type="button" data-bl="reload">다시 불러오기</button>' : '') + '</div>'; }
  function picker(first) {
    var h = '<div class="panel"><b>' + (first ? '판례 엑셀을 한 번만 선택해 주세요' : '엑셀 바꾸기') + '</b><p class="muted" style="margin:4px 0 10px">' + (first ? '선택하면 바로 저장되고, 다음부터는 비밀번호만 넣으면 열립니다.' : '선택하면 지금 내용이 새 엑셀 내용으로 바뀝니다.') + ' 비공개 구글 드라이브에만 저장됩니다.</p><input type="file" id="blFile" accept=".xlsx" aria-label="판례 엑셀"> <span class="sh-msg" id="blMsg" role="status"></span></div>';
    if (first) w.innerHTML = h; else $('blUp').innerHTML = $('blUp').innerHTML ? '' : h;
  }
  async function save(f) {
    var g = gen, m = function (t, ok) { var e = $('blMsg'); if (g === gen && e) { e.textContent = t; e.className = 'sh-msg' + (ok ? ' ok' : ''); } };
    try {
      m('저장하는 중입니다. 창을 닫지 마세요.', true); $('blFile').disabled = true;
      var d = await readXlsx(new Uint8Array(await f.arrayBuffer()));
      await V.call({ t: 'data', act: 'put', name: 'bully', json: JSON.stringify(d) });
      if (g !== gen) return;
      SUB = {}; page = 1; prepare(d); frame();
    } catch (e) { m(e.message || '파일을 읽지 못했습니다.'); if (g === gen && $('blFile')) { $('blFile').disabled = false; $('blFile').value = ''; } }
  }
  async function load() {
    var g = ++gen;
    say('판례 자료를 불러오는 중입니다.');
    try {
      var r = await V.call({ t: 'data', act: 'get', name: 'bully' }), d = r.json ? JSON.parse(r.json) : {};
      if (g !== gen) return;
      if (!d.sheets) return picker(true);
      prepare(d); frame();
    } catch (e) { if (g === gen) say(e.message || '판례 자료를 열지 못했습니다.', true); }
  }
  function open() { if (!V.on()) V.gate(w, '직장내 괴롭힘 판례', load); else if (!ROWS.length && !$('blFile')) load(); }
  V.onLock(function () { gen++; ROWS = []; SUB = {}; page = 1; w.innerHTML = ''; if (on) open(); });
  // 이 탭은 정해 둔 회원 아이디로 로그인했을 때만 나옵니다(laws.js 가 물어봄). 아이디는 적지 않고 바꾼 값만 둡니다.
  // 화면에서 감추는 장치일 뿐이고, 자료를 막는 것은 vault 의 비밀번호입니다. 값 만드는 법은 README.md 에 있습니다.
  var WHO = '6cfb46bf2e73f045194ff54f6515db50f33812e6a4f73c16da210d5da7f0c6bf';
  async function mine(id) {
    var t = new TextEncoder(), k = await crypto.subtle.importKey('raw', t.encode(String(id).normalize('NFC').trim().toLowerCase()), 'PBKDF2', false, ['deriveBits']);
    var b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: t.encode('nlrc-bully-tab-v1'), iterations: 250000 }, k, 256);
    return Array.from(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('') === WHO;
  }
  window.NLRC_BULLY = { mine: mine, show: function (v) { on = v; w.style.display = v ? 'block' : 'none'; if (v) open(); } };
})();
