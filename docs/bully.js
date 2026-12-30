// 관리자 전용 탭 「직장내 괴롭힘 판례 조사」. vault.js 뒤에, laws.js 보다 먼저 불러야 합니다.
// 저장소와 배포 파일에는 판례 정리 내용을 두지 않습니다. 관리자가 이 화면에서 엑셀을 올리면 브라우저 안에서 읽어
// 비공개 구글 드라이브에 저장하고, 비밀번호가 맞을 때만 받아 옵니다. 받은 내용은 메모리에만 두고 잠기면 지웁니다.
(function () {
  'use strict';
  var V = window.NLRC_VAULT;
  if (!V) return;
  var NAME = 'bully', PAGE = 40, MAXRAW = 100 * 1048576;
  var DATA = null, SHEETS = [], S = null, PICK = {}, SHOWN = PAGE, PENDING = null, on = false, gen = 0;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return n.toLocaleString('ko-KR'); };
  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'bullyWrap'; w.setAttribute('data-private', '');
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

  // ---------- 화면에 쓸 꼴로 바꾸기 ----------
  function split(s) {                                // 괄호 밖의 쉼표에서 나누고, 끝의 괄호는 세부 내용으로 봅니다
    var out = [], b = '', d = 0;
    for (var c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && d <= 0) { out.push(b); b = ''; } else b += c; }
    return out.concat(b).map(function (x) { return x.replace(/\s+/g, ' ').trim().replace(/\s*\(.*\)$/, '') || x.trim(); }).filter(function (x, i, a) { return x && x !== '-' && a.indexOf(x) === i; });
  }
  function court(s) { return s.replace(/\s+/g, ' ').trim().replace(/지법(?=\s|$|[가-힣]+지원)/, '지방법원').replace(/지방법원(?=[가-힣]+지원)/, '지방법원 '); }
  function verdict(s) { s = s.trim(); return !s || s === '-' ? '판단 없음' : /^불인정/.test(s) ? '불인정' : /^인정/.test(s) ? '인정' : s; }
  function prepare(d) {
    DATA = d;
    SHEETS = d.sheets.map(function (s) {
      var at = function (re) { return s.head.findIndex(function (h) { return re.test(h); }); };
      var o = { name: s.name, head: s.head, rows: s.rows, cases: s.head.indexOf('사건번호') >= 0 };
      if (!o.cases) return o;
      var iD = at(/^판결일$/), iC = at(/^법원$/), iN = at(/^사건번호$/), iT = at(/^(유형|구분)$/), iO = at(/원래 표기/), iV = at(/(판단|여부|여부\(결론\))$/);
      o.byType = s.head[iT] === '유형' && s.rows.length > 20 ? 1 : 0; o.byVerdict = iV >= 0; o.verdictName = iV >= 0 ? s.head[iV] : '';
      var spell = {}, count = {};                    // 띄어쓰기만 다른 유형은 더 많이 쓴 표기로 모읍니다
      if (o.byType) s.rows.forEach(function (r) { split(r[iT + 1]).forEach(function (t) { count[t] = (count[t] || 0) + 1; }); });
      Object.keys(count).forEach(function (t) { var k = t.replace(/\s/g, ''); if (!spell[k] || count[t] > count[spell[k]]) spell[k] = t; });
      o.list = s.rows.map(function (r) {
        var g = function (i) { return i < 0 ? '' : r[i + 1]; };
        return {
          sheet: o, row: r[0], day: g(iD), court: court(g(iC)), no: g(iN).replace(/\s+/g, ' ').trim(), type: g(iT).trim(), orig: iO >= 0 && g(iO).trim() !== g(iT).trim() ? g(iO).trim() : '',
          types: o.byType ? split(g(iT)).map(function (t) { return spell[t.replace(/\s/g, '')]; }) : [], verdict: iV >= 0 ? verdict(g(iV)) : '', vraw: g(iV).replace(/\s+/g, ' ').trim(),
          more: s.head.map(function (h, i) { return [i, h, r[i + 1]]; }).filter(function (x) { return x[2] && [iD, iC, iN, iT, iO, iV].indexOf(x[0]) < 0; }),
          key: r.slice(1).concat(court(g(iC))).join('\n').replace(/\s+/g, '').toLowerCase()
        };
      }).sort(function (a, b) { return b.day.localeCompare(a.day) || a.row - b.row; });
      return o;
    });
    S = null; PICK = {}; SHOWN = PAGE;
  }
  var cases = function () { return SHEETS.filter(function (s) { return s.cases; }); };
  function terms() { return $('blQ').value.toLowerCase().split(/\s+/).filter(Boolean); }
  function hitAll(x, q) { return q.every(function (k) { return x.key.indexOf(k) >= 0; }); }
  function marker(q) {                               // 띄어쓰기가 달라도 찾은 말을 표시합니다
    if (!q.length) return esc;
    var re = new RegExp('(' + q.slice().sort(function (a, b) { return b.length - a.length; }).map(function (k) { return Array.from(k).map(function (c) { return c.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&'); }).join('\\s*'); }).join('|') + ')', 'gi');
    return function (s) { return String(s).split(re).map(function (t, i) { return i % 2 ? '<mark>' + esc(t) + '</mark>' : esc(t); }).join(''); };
  }

  // ---------- 화면 ----------
  function frame() {
    var cs = cases(), etc = SHEETS.filter(function (s) { return !s.cases; });
    w.innerHTML = '<div class="panel"><div class="lw-top"><input type="search" id="blQ" placeholder="판례 찾기: 낱말(띄어 쓰면 모두 포함), 사건번호, 법원" aria-label="판례 찾기" autocomplete="off">' +
      '<select id="blV" aria-label="판단"></select><select id="blC" aria-label="법원"></select><button type="button" data-bl="up">엑셀 올리기</button><button type="button" data-bl="lock">잠그기</button></div>' +
      '<div class="bl-tabs" id="blTabs"></div><div class="lw-hint">노무사님이 올린 엑셀 「' + esc(DATA.file || '') + '」의 내용입니다. ' + esc(day(DATA.at)) + ' 저장. 관리자 비밀번호로만 열립니다.</div></div>' +
      '<div id="blUp"></div><div class="lw-body"><aside class="lw-side bl-types" id="blSide"></aside><section class="lw-main" id="blMain"></section></div>';
    S = cs[0];
    frame.tabs = [{ all: true, name: '전체', cases: true, list: [].concat.apply([], cs.map(function (s) { return s.list; })), byType: 0 }].concat(cs, etc);
    $('blQ').addEventListener('input', function () { clearTimeout(frame.t); frame.t = setTimeout(function () { SHOWN = PAGE; draw(); }, 200); });
    ['blV', 'blC'].forEach(function (i) { $(i).addEventListener('change', function () { SHOWN = PAGE; draw(); }); });
    $('blSide').addEventListener('input', sideFilter);
    choose(S);
  }
  function day(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '. ' + +m[3] + '.' : s || ''; }
  function tally(list, f) { var o = {}; list.forEach(function (x) { [].concat(f(x)).forEach(function (k) { if (k) o[k] = (o[k] || 0) + 1; }); }); return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0], 'ko'); }); }
  function options(id, first, rows, keep) { $(id).innerHTML = '<option value="">' + first + '</option>' + rows.map(function (r) { return '<option value="' + esc(r[0]) + '"' + (r[0] === keep ? ' selected' : '') + '>' + esc(r[0]) + ' (' + num(r[1]) + ')</option>'; }).join(''); $(id).hidden = !rows.length; }
  function choose(s) {
    S = s; PICK = {}; SHOWN = PAGE;
    var c = $('blC').value;
    options('blV', '모든 판단', s.byVerdict ? tally(s.list, function (x) { return x.verdict; }) : []);
    options('blC', '모든 법원', s.cases ? tally(s.list, function (x) { return x.court; }) : [], c);
    $('blSide').hidden = !s.byType;
    if (s.byType) $('blSide').innerHTML = '<h4>유형</h4><input type="search" placeholder="유형 이름 찾기" aria-label="유형 이름 찾기" autocomplete="off"><div id="blTypes"></div>';
    draw();
  }
  function sideFilter() {
    var i = $('blSide').querySelector('input'), k = i ? i.value.replace(/\s/g, '') : '';
    $('blSide').querySelectorAll('[data-type]').forEach(function (b) { b.hidden = !!k && b.dataset.type.replace(/\s/g, '').indexOf(k) < 0; });
  }
  function draw() {
    if (!S || !$('blQ')) return;
    var q = terms(), v = $('blV').value, c = $('blC').value, p = Object.keys(PICK);
    var fit = function (x) { return (!c || x.court === c) && (!v || x.verdict === v) && hitAll(x, q); };
    $('blTabs').innerHTML = frame.tabs.map(function (s, i) {
      return '<button type="button" class="tab sm' + (s === S ? ' on' : '') + '" data-sheet="' + i + '" aria-pressed="' + (s === S) + '">' + esc(s.name) + '<span class="n">' + num(s.cases ? s.list.filter(function (x) { return hitAll(x, q); }).length : s.rows.length) + '</span></button>';
    }).join('');
    if (!S.cases) { $('blMain').innerHTML = table(S, q); return; }
    var base = S.list.filter(fit), L = base.filter(function (x) { return p.every(function (t) { return x.types.indexOf(t) >= 0; }); }), m = marker(q);
    if (S.byType) {
      var T = tally(L, function (x) { return x.types; });
      p.forEach(function (t) { if (!T.some(function (r) { return r[0] === t; })) T.unshift([t, 0]); });
      $('blTypes').innerHTML = T.map(function (r) { return '<button type="button" data-type="' + esc(r[0]) + '" aria-pressed="' + !!PICK[r[0]] + '"><span>' + esc(r[0]) + '</span><span class="n">' + num(r[1]) + '</span></button>'; }).join('');
      sideFilter();
    }
    var sum = '<b>' + num(L.length) + '건</b>' + (S.byVerdict && L.length ? ' (' + tally(L, function (x) { return x.verdict; }).map(function (r) { return esc(r[0]) + ' ' + num(r[1]); }).join(', ') + ')' : '');
    $('blMain').innerHTML = '<div class="bl-sum" role="status">' + (p.length ? esc(p.join(' + ')) + ': ' : '') + sum + (p.length ? '<button type="button" data-bl="clear">유형 선택 지우기</button>' : '') + '</div>' +
      (L.length ? L.slice(0, SHOWN).map(function (x) { return card(x, m); }).join('') : '<div class="lw-card lw-empty">조건에 맞는 판례가 없습니다.</div>') +
      (L.length > SHOWN ? '<button type="button" data-bl="more">' + num(Math.min(PAGE, L.length - SHOWN)) + '건 더 보기 (남은 ' + num(L.length - SHOWN) + '건)</button>' : '');
    $('blMain').querySelectorAll('.bl-f').forEach(function (f) {
      f.classList.add('cut');
      if (f.scrollHeight <= f.clientHeight + 4) f.classList.remove('cut');
      else f.insertAdjacentHTML('afterend', '<button type="button" class="bl-more" data-bl="open" aria-expanded="false">내용 모두 보기</button>');
    });
  }
  function card(x, m) {
    var cls = x.verdict === '인정' ? ' r' : x.verdict === '불인정' ? ' g' : '', V1 = x.sheet.byVerdict;
    return '<article class="lw-card bl-case"><div class="t"><b>' + m(x.court) + (x.day ? ' ' + esc(day(x.day)) + ' 선고' : '') + ' ' + m(x.no) + '</b>' +
      (V1 ? '<span class="bl-v' + cls + '" title="' + esc(x.sheet.verdictName) + '">' + esc(/^(-|)$/.test(x.vraw) ? '판단 없음' : x.vraw) + '</span>' : '') +
      '<span class="s">' + (S.all ? esc(x.sheet.name) + ' 시트 ' : '엑셀 ') + x.row + '행</span></div>' +
      '<div class="bl-k">' + (x.type && x.type !== '-' ? m(x.type) : '유형 미기재') + (x.orig ? '<small>원래 표기: ' + esc(x.orig) + '</small>' : '') + '</div>' +
      (x.more.length ? x.more.map(function (f) { return '<div class="bl-f"><i>' + esc(f[1]) + '</i>' + m(f[2].trim()) + '</div>'; }).join('') : '<div class="bl-f">엑셀에 적힌 내용이 없습니다.</div>') + '</article>';
  }
  function table(s, q) {
    var m = marker(q), R = s.rows.filter(function (r) { var t = r.slice(1).join('\n').replace(/\s+/g, '').toLowerCase(); return q.every(function (k) { return t.indexOf(k) >= 0; }); });
    return '<div class="lw-card bl-table"><table><thead><tr>' + s.head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      R.map(function (r) { return '<tr>' + r.slice(1).map(function (c) { return '<td>' + m(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }

  // ---------- 엑셀 올리기 ----------
  function uploader(first) {
    var h = '<div class="lw-card bl-up"><b>엑셀 올리기</b><p class="lw-hint">첫 줄에 「사건번호」가 있는 시트를 판례로 읽습니다. 저장하면 지금 내용 전체를 새 파일 내용으로 바꾸고, 바로 앞 내용은 구글 드라이브에 한 벌 남습니다.</p>' +
      '<input type="file" id="blFile" accept=".xlsx" aria-label="엑셀 파일"><div id="blPre"></div><span class="sh-msg" id="blMsg" role="status"></span></div>';
    if (first) w.innerHTML = '<div id="blUp">' + h + '</div>'; else $('blUp').innerHTML = $('blUp').innerHTML ? '' : h;
    PENDING = null;
  }
  function say(t, ok) { var m = $('blMsg'); if (m) { m.textContent = t; m.className = 'sh-msg' + (ok ? ' ok' : ''); } }
  w.addEventListener('change', function (e) {
    if (e.target.id !== 'blFile') return;
    var f = e.target.files[0], g = gen; PENDING = null; $('blPre').innerHTML = ''; say('');
    if (!f) return;
    if (f.size > 20 * 1048576) return say('파일이 20MB를 넘습니다.');
    f.arrayBuffer().then(function (b) { return readXlsx(new Uint8Array(b)); }).then(function (d) {
      if (g !== gen || !$('blPre')) return;
      d.file = f.name.normalize('NFC'); d.at = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); PENDING = d;
      $('blPre').innerHTML = '<ul>' + d.sheets.map(function (s) { return '<li>' + esc(s.name) + ': ' + num(s.rows.length) + '행' + (s.head.indexOf('사건번호') < 0 ? ' (참고 표)' : '') + '</li>'; }).join('') + '</ul><button type="button" class="primary" data-bl="save">이 내용으로 저장</button> ';
    }).catch(function (err) { if (g === gen) say(err.message || '파일을 읽지 못했습니다.'); });
  });

  w.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sheet) return choose(frame.tabs[+b.dataset.sheet]);
    if (b.dataset.type) { if (PICK[b.dataset.type]) delete PICK[b.dataset.type]; else PICK[b.dataset.type] = 1; SHOWN = PAGE; return draw(); }
    var a = b.dataset.bl;
    if (a === 'lock') V.lock();
    else if (a === 'up') uploader(false);
    else if (a === 'clear') { PICK = {}; draw(); }
    else if (a === 'more') { SHOWN += PAGE; draw(); }
    else if (a === 'reload') load();
    else if (a === 'open') { var o = b.previousElementSibling.classList.toggle('cut'); b.textContent = o ? '내용 모두 보기' : '접기'; b.setAttribute('aria-expanded', !o); }
    else if (a === 'save' && PENDING) {
      var d = PENDING, g = gen; b.disabled = true; say('저장하는 중입니다.', true);
      V.call({ t: 'data', act: 'put', name: NAME, json: JSON.stringify(d) }).then(function () { if (g !== gen) return; PENDING = null; prepare(d); frame(); })
        .catch(function (err) { if (g !== gen) return; b.disabled = false; say(err.message); });
    }
  });

  function load() {
    var g = ++gen;
    w.innerHTML = '<div class="lw-card lw-empty">판례 자료를 불러오는 중입니다.</div>';
    V.call({ t: 'data', act: 'get', name: NAME }).then(function (r) {
      if (g !== gen) return;
      if (!r.json) return uploader(true);
      prepare(JSON.parse(r.json)); frame();
    }).catch(function (e) { if (g === gen) w.innerHTML = '<div class="lw-card lw-empty">' + esc(e.message) + ' <button type="button" data-bl="reload">다시 불러오기</button></div>'; });
  }
  function open() {
    if (V.on()) { if (!DATA) load(); return; }
    V.gate(w, '직장내 괴롭힘 판례 조사', load);
  }
  V.onLock(function () { gen++; DATA = S = PENDING = null; SHEETS = []; PICK = {}; frame.tabs = []; w.innerHTML = ''; if (on) open(); });
  window.NLRC_BULLY = { show: function (v) { on = v; w.style.display = v ? 'block' : 'none'; if (v) open(); } };
})();
