// 세 번째 왼쪽 탭 「최근 노동이슈」 화면 (데이터: issues/index.json, issues/daily/<날짜>.json, issues/weekly/<날짜>.json)
// 데이터는 tools/issues/issues.mjs 가 고용노동부 누리집 게시판과 뉴스 목록에서 모은 것입니다.
// laws.js 보다 먼저 불러야 합니다(laws.js 가 window.NLRC_ISSUES 를 보고 탭을 하나 더 만듭니다).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var safeUrl = function (u) { return /^https:\/\//.test(u || '') ? u : '#'; };
  var WD = ['일', '월', '화', '수', '목', '금', '토'];

  var IDX = null, IDXP = null, VIEW = 'day', DAY = '', WEEK = '', cb = [], shown = false;
  var cache = {};

  // ---------- 화면 뼈대 ----------
  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'issueWrap';
  w.innerHTML =
    '<div class="panel is-top">' +
    '<div class="lw-seg" id="isSeg"><button type="button" data-v="day" class="on">금일 노동이슈</button><button type="button" data-v="week">금주 주요 노동이슈</button></div>' +
    '<select id="isPick" title="날짜 고르기"></select>' +
    '<span class="is-sched" id="isSched">매일 02시 갱신</span>' +
    '</div>' +
    '<div id="isMain"><div class="lw-card lw-empty">불러오는 중입니다.</div></div>';
  var foot = document.getElementById('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);

  $('isSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    go(b.dataset.v, '');
  });
  $('isPick').addEventListener('change', function () { go(VIEW, this.value); });

  // ---------- 날짜 표시 ----------
  function d8(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; }
  function fDay(s, withYear) {
    var d = d8(s); if (!d) return esc(s || '');
    return (withYear === false ? '' : d.getUTCFullYear() + '. ') + (d.getUTCMonth() + 1) + '. ' + d.getUTCDate() + '.(' + WD[d.getUTCDay()] + ')';
  }
  function fTs(v) {
    if (!v) return '';
    var d = new Date(v); if (isNaN(d)) return esc(v);
    var k = new Date(d.getTime() + 9 * 3600e3), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return k.getUTCFullYear() + '. ' + (k.getUTCMonth() + 1) + '. ' + k.getUTCDate() + '. ' + p(k.getUTCHours()) + ':' + p(k.getUTCMinutes());
  }
  function num(n) { return Number(n).toLocaleString('ko-KR'); }

  // ---------- 데이터 ----------
  function getJson(u) {
    if (cache[u]) return cache[u];
    cache[u] = fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status === 404 ? '아직 자료가 없습니다' : 'HTTP ' + r.status); return r.json(); });
    cache[u].catch(function () { delete cache[u]; });
    return cache[u];
  }
  function loadIndex() {
    if (IDXP) return IDXP;
    IDXP = getJson('issues/index.json').then(function (d) { IDX = d; cb.forEach(function (f) { f(); }); return d; })
      .catch(function (e) { IDXP = null; throw e; });
    return IDXP;
  }

  // ---------- 그리기 ----------
  function link(u, t) { return '<a href="' + esc(safeUrl(u)) + '" target="_blank" rel="noopener">' + t + '</a>'; }
  function views(r) { return r.views != null ? '<span class="is-v" title="' + esc(fTs(r.viewsAt)) + ' 확인">조회 ' + num(r.views) + '</span>' : ''; }

  // at: 그날 자료를 모은 시각(24시간 안이면 New)
  function moelItem(r, withSum, at) {
    var meta = [fDay(r.date), r.no ? esc(r.no) : '', r.dept ? esc(r.dept) : '', r.contact && !r.dept ? esc(r.contact) : '', views(r)].filter(Boolean).join(' · ');
    return '<li class="is-it">' + '<div class="t">' + link(r.url, esc(r.title)) + NLRC_NEW.badge(at) + '</div>' +
      (withSum && r.summary ? '<div class="s">' + esc(r.summary) + '</div>' : '') +
      '<div class="m">' + meta + '</div></li>';
  }
  function moelBlock(title, rows, withSum, at, note) {
    if (!rows || !rows.length) return '';
    return '<section class="lw-card is-sec"><h3>' + esc(title) + ' <span class="n">' + rows.length + '건</span></h3>' + (note ? '<div class="is-note">' + note + '</div>' : '') +
      '<ul class="is-list">' + rows.map(function (r) { return moelItem(r, withSum, at); }).join('') + '</ul></section>';
  }
  function compactBlock(title, rows, open, at) {
    if (!rows || !rows.length) return '';
    var body = '<ul class="is-list is-compact">' + rows.map(function (r) { return moelItem(r, false, at); }).join('') + '</ul>';
    return '<details class="is-det"' + (open ? ' open' : '') + '><summary>' + esc(title) + ' <span class="n">' + rows.length + '건</span></summary>' + body + '</details>';
  }
  function articles(arr) {
    return '<ul class="is-arts">' + (arr || []).map(function (a) {
      return '<li>' + link(a.url, esc(a.title)) + ' <span class="pr">' + esc(a.press || '') + (a.pubDate ? ' · ' + esc(fTs(a.pubDate)) : '') + '</span></li>';
    }).join('') + '</ul>';
  }

  var BNAME = { report: '고용노동부 보도자료', explain: '고용노동부 설명자료(언론보도 대응)', policy: '고용노동부 정책자료', lawmaking: '입법·행정예고', revision: '최근 제·개정 법령', instruction: '훈령·예규·고시', notice: '고용노동부 공지사항' };
  // 순서: 뉴스 → 정책자료 → 입법·행정예고 → 제·개정 법령·훈령·예규·고시 → 보도자료·설명자료 → 공지사항
  function drawDay(d) {
    var m = d.moel || {};
    var h = '<div class="lw-card is-head"><div class="is-h"><b>' + fDay(d.date) + ' 노동이슈</b>' +
      '<span class="is-rng">수집 범위 ' + esc(fTs(d.from)) + ' ~ ' + esc(fTs(d.to)) + '</span></div>' +
      '<div class="is-note">같은 기간 노동 관련 기사 ' + num((d.news && d.news.scanned) || 0) + '건(구글 뉴스 검색·매일노동뉴스 RSS) 가운데 고른 주요 기사와, 고용노동부 누리집에 이 기간 새로 올라온 글입니다. 요약은 원문(기사 제목, 보도자료 본문)에 적힌 내용만 옮겼고, 제목을 누르면 원문이 열립니다.</div></div>';
    var tp = (d.news && d.news.topics) || [];
    h += '<section class="lw-card is-sec"><h3>노동 뉴스 하이라이트 <span class="n">' + tp.length + '건</span></h3>' +
      '<div class="is-note">같은 주제를 다룬 기사를 묶어 보도가 많은 주제부터 실었습니다. 요약은 아래 기사 제목에 나온 내용만 옮겼습니다. 언론사별 기사 조회수는 공개되지 않아 쓰지 않습니다.</div>' +
      (tp.length ? tp.map(function (t) {
        return '<div class="is-topic"><div class="t"><b>' + esc(t.title) + '</b>' + NLRC_NEW.badge(d.checkedAt) + '</div>' +
          '<div class="s">' + esc(t.summary) + '</div>' + articles(t.articles) +
          (t.related && t.related.length ? '<div class="is-rel">관련 고용노동부 자료: ' + t.related.map(function (u) { return link(u, '원문'); }).join(', ') + '</div>' : '') + '</div>';
      }).join('') : '<div class="lw-empty">이 기간에 고른 기사가 없습니다.</div>') + '</section>';
    h += moelBlock(BNAME.policy, m.policy, false, d.checkedAt);
    h += moelBlock(BNAME.lawmaking, m.lawmaking, false, d.checkedAt);
    var law = ['revision', 'instruction'].filter(function (k) { return m[k] && m[k].length; });
    if (law.length) h += '<section class="lw-card is-sec"><h3>제·개정 법령, 훈령·예규·고시</h3>' + law.map(function (k) { return compactBlock(BNAME[k], m[k], true, d.checkedAt); }).join('') + '</section>';
    h += moelBlock(BNAME.report, m.report, true, d.checkedAt);
    h += moelBlock(BNAME.explain, m.explain, true, d.checkedAt, '언론 기사에 대해 고용노동부가 낸 설명·반박 자료입니다.');
    if (m.notice && m.notice.length) h += '<section class="lw-card is-sec">' + compactBlock(BNAME.notice, m.notice, m.notice.length <= 8, d.checkedAt) + '</section>';
    var any = ['policy', 'lawmaking', 'revision', 'instruction', 'report', 'explain', 'notice'].some(function (k) { return m[k] && m[k].length; });
    if (!any) h += '<div class="lw-card lw-empty">이 기간 고용노동부 누리집에 새로 올라온 글이 없습니다.</div>';
    h += failedNote(d.failed);
    return h;
  }

  function drawWeek(d) {
    var h = '<div class="lw-card is-head"><div class="is-h"><b>금주 주요 노동이슈</b>' +
      '<span class="is-rng">' + esc(fTs(d.from)) + ' ~ ' + esc(fTs(d.to)) + '</span></div>' +
      (d.criteria ? '<div class="is-note">선정 기준: ' + esc(d.criteria) + '</div>' : '') + '</div>';
    h += (d.items || []).map(function (t) {
      return '<section class="lw-card is-wk"><div class="is-rank">' + t.rank + '</div><div class="is-wb">' +
        '<div class="t"><b>' + esc(t.title) + '</b>' + NLRC_NEW.badge(d.checkedAt) + '</div>' +
        '<div class="s">' + esc(t.summary) + '</div>' +
        '<div class="is-why"><span class="k">선정 근거</span> ' + esc(t.why) + '</div>' +
        (t.moel && t.moel.length ? '<ul class="is-list is-compact">' + t.moel.map(function (r) { return moelItem(r, false); }).join('') + '</ul>' : '') +
        (t.articles && t.articles.length ? articles(t.articles) : '') +
        '</div></section>';
    }).join('');
    h += failedNote(d.failed);
    return h;
  }
  function failedNote(f) {
    if (!f || !f.length) return '';
    return '<div class="is-fail">이번 수집에서 읽지 못한 곳: ' + f.map(function (x) { return esc(x.source); }).join(', ') + '</div>';
  }

  // ---------- 이동 ----------
  function setPick() {
    var list = (IDX && (VIEW === 'day' ? IDX.daily : IDX.weekly)) || [];
    var cur = VIEW === 'day' ? DAY : WEEK;
    $('isPick').innerHTML = list.map(function (x, i) {
      var label = VIEW === 'day' ? fDay(x) : fDay(x) + ' 발표';
      return '<option value="' + esc(x) + '"' + (x === cur ? ' selected' : '') + '>' + label + (i === 0 ? ' (최신)' : '') + '</option>';
    }).join('');
    $('isPick').style.display = list.length ? '' : 'none';
    $('isSched').textContent = VIEW === 'day' ? '매일 02시 갱신' : '매주 화요일 20시 갱신';
    $('isSeg').querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === VIEW); });
  }
  function go(v, date, keepHash) {
    VIEW = v === 'week' ? 'week' : 'day';
    var main = $('isMain');
    loadIndex().then(function () {
      var list = (VIEW === 'day' ? IDX.daily : IDX.weekly) || [];
      var pick = date && list.indexOf(date) >= 0 ? date : list[0];
      if (VIEW === 'day') DAY = pick || ''; else WEEK = pick || '';
      setPick();
      cb.forEach(function (f) { f(); });
      if (!keepHash) {
        var hh = '#issue' + (VIEW === 'week' ? '=week' : '') + (pick && pick !== list[0] ? (VIEW === 'week' ? ':' : '=day:') + pick : '');
        if (location.hash !== hh) history.replaceState(null, '', hh);
      }
      if (!pick) { main.innerHTML = '<div class="lw-card lw-empty">' + (VIEW === 'day' ? '아직 일간 자료가 없습니다. 매일 02시에 만들어집니다.' : '아직 주간 자료가 없습니다. 매주 화요일 20시에 만들어집니다.') + '</div>'; return; }
      main.innerHTML = '<div class="lw-card lw-empty">불러오는 중입니다.</div>';
      return getJson('issues/' + (VIEW === 'day' ? 'daily/' : 'weekly/') + pick + '.json').then(function (d) {
        main.innerHTML = VIEW === 'day' ? drawDay(d) : drawWeek(d);
      });
    }).catch(function (e) { main.innerHTML = '<div class="lw-card lw-empty">자료를 받지 못했습니다. 새로고침(F5) 후 다시 해 주세요. (' + esc(e.message) + ')</div>'; });
  }
  function fromHash() {
    var m = /^#issue(?:=(week|day))?(?::|=day:)?(\d{4}-\d{2}-\d{2})?/.exec(location.hash);
    if (!m) return;
    var h = location.hash, wk = /^#issue=week/.test(h), dt = (h.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || '';
    go(wk ? 'week' : 'day', dt, true);
  }
  window.addEventListener('hashchange', function () { if (shown && /^#issue/.test(location.hash)) fromHash(); });

  window.NLRC_ISSUES = {
    show: function (on) {
      w.style.display = on ? 'block' : 'none';
      if (on && !shown) { shown = true; if (/^#issue/.test(location.hash)) fromHash(); else go(VIEW, ''); }
      if (!on) shown = false;
    },
    checkedAt: function () { return IDX ? (VIEW === 'week' ? IDX.weeklyCheckedAt : IDX.dailyCheckedAt) || '' : ''; },
    onCheckedAt: function (f) { cb.push(f); }
  };
})();
