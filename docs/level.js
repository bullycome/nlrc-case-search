// 활동 계급(아이언부터 챌린저까지): 이름 앞에 붙는 표시와 「내 정보」의 계급 칸. member.js, qna.js, chat.js 보다 먼저 불러야 합니다.
// 레벨과 경험치는 구글 쪽(tools/member/Point.gs 의 ptLv_)에서 셉니다. 여기서는 그리기만 합니다. 티어 이름과 순서는 롤을 참고했고, 그림은 게임의 그림을 쓰지 않고 직접 그린 도형입니다.
(function () {
  'use strict';
  // [이름, 단계 수, 테두리(밝은 면, 어두운 면), 보석(밝은 면, 중간, 어두운 면), 날개 수, 왕관(1, 2), 글자 색]
  var TIER = [
    ['아이언', 4, '#8a8482', '#5b5553', '#b3aaa5', '#8d837e', '#6a605c', 0, 0, '#5b5553'],
    ['브론즈', 4, '#b9784c', '#7d4a2b', '#e3ab82', '#c17e52', '#8f5632', 0, 0, '#8a4f2c'],
    ['실버', 4, '#b4c3ce', '#748591', '#f2f7fa', '#c9d6de', '#93a5b1', 1, 0, '#566772'],
    ['골드', 4, '#f0c44c', '#b47b16', '#fff0b3', '#f5cf5b', '#cf9724', 2, 0, '#8f5f08'],
    ['플래티넘', 4, '#5cc4c0', '#237b80', '#d3f6f2', '#7ed9d3', '#3a9da0', 2, 0, '#17696d'],
    ['에메랄드', 4, '#35bd78', '#0d7546', '#c9f8dc', '#4fdc92', '#159a5c', 3, 0, '#0b6b3f'],
    ['다이아몬드', 4, '#7ea6f7', '#3b5cc4', '#e6f0ff', '#9cc4ff', '#5a86e8', 3, 1, '#3350b0'],
    ['마스터', 1, '#b070e8', '#6a2fa6', '#f4dcff', '#d196fb', '#9148cf', 3, 2, '#6a2fa6'],
    ['그랜드마스터', 1, '#ef5b5b', '#9c1c2c', '#ffd9cf', '#ff8f7c', '#cf3340', 4, 2, '#9c1c2c'],
    ['챌린저', 1, '#f6cf62', '#2c6fc0', '#ffffff', '#8fe3ff', '#2f9fe6', 4, 3, '#1f5ca8']], STEP = ['IV', 'III', 'II', 'I'], LIST = [];
  TIER.forEach(function (t, i) { for (var k = 0; k < t[1]; k++) LIST.push([i, t[1] > 1 ? STEP[k] : '']); });
  var poly = function (p, c) { return '<path d="M' + p + 'z" fill="' + c + '"/>'; };
  // 왼쪽 날개 깃. 위에서부터 차례로 늘어납니다
  var WING = ['13 15L3 9L6 19L13 23', '13 21L4 19.5L8 27L14 28', '12 14L0 2.5L3 12L10 17', '14 26L7 27.5L12 33L17 32'];
  function art(i) {
    var t = TIER[i], a = t[2], b = t[3], wing = function (c, d) { return WING.slice(0, t[7]).reverse().map(function (w, k) { return poly(w, k % 2 ? c : d); }).join(''); }, s = '';
    s += wing(a, b) + '<g transform="matrix(-1 0 0 1 48 0)">' + wing(b, a) + '</g>';
    if (t[8] > 1) s += poly('15 9L13 1L19 5L24 -1L24 9', a) + poly('33 9L35 1L29 5L24 -1L24 9', b);
    if (t[8] === 1) s += poly('24 0L19.5 7L24 10', a) + poly('24 0L28.5 7L24 10', b);
    s += poly('24 5L12 10L13 27L24 40', a) + poly('24 5L36 10L35 27L24 40', b);                        // 방패
    s += poly('24 10L16.5 20L24 33', t[5]) + poly('24 10L31.5 20L24 33', t[6]) + poly('24 10L16.5 20L24 20', t[4]) + poly('24 10L31.5 20L24 20', t[5]);      // 보석
    if (i < 2) s += poly('24 10L16.5 20L31.5 20', i ? t[4] : t[5]);
    if (t[8] === 3) s += '<circle cx="24" cy="-1" r="2" fill="#fff" stroke="' + b + '"/><circle cx="13" cy="1" r="1.5" fill="' + a + '"/><circle cx="35" cy="1" r="1.5" fill="' + a + '"/>';
    return s;
  }
  var ART = TIER.map(function (t, i) { return '<svg viewBox="0 -4 48 46" aria-hidden="true">' + art(i) + '</svg>'; });
  function at(n) { return LIST[Math.min(n, LIST.length) - 1]; }
  function name(n) { var x = at(n); return x ? TIER[x[0]][0] + (x[1] ? ' ' + x[1] : '') : ''; }
  function mark(n, big) { var x = at(n); return x ? '<i class="lv-m' + (big ? ' big' : '') + '" role="img" aria-label="' + name(n) + '" title="' + name(n) + '" style="color:' + TIER[x[0]][9] + '">' + ART[x[0]] + (x[1] && !big ? '<b aria-hidden="true">' + x[1] + '</b>' : '') + '</i>' : ''; }
  // 「내 정보」의 레벨 칸. v: { n, exp, from, next }(구글이 알려 준 값)
  function box(v) {
    if (!v) return ''; var K = v.per ? Object.keys(NAMES).filter(function (k) { return v.per[k]; }).map(function (k) { return NAMES[k] + ' ' + v.per[k]; }).join(', ') : ''; var p = v.next ? Math.round((v.exp - v.from) / (v.next - v.from) * 100) : 100;
    return '<section class="lv-box"><div class="lv-top">' + mark(v.n, 1) + '<div><b style="color:' + TIER[at(v.n)[0]][9] + '">' + name(v.n) + '</b><span>경험치 ' + v.exp + (v.next ? ', ' + name(v.n + 1) + '까지 ' + (v.next - v.exp) : ', 가장 높은 계급입니다') + '</span></div></div>' +
      '<div class="lv-bar" role="progressbar" aria-label="다음 계급까지" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + p + '"><i style="width:' + p + '%"></i></div>' +
      '<p class="mb-note">' + (K ? '활동별 경험치: ' + K + '. 올린 자료는 인정된 뒤에 올라갑니다. ' : '') + '의견서를 읽거나 받아 실적을 써도 경험치는 줄지 않고, 인정이 취소되면 그만큼 빠집니다.</p>' + (v.cut || v.lost ? '<p class="lv-cut">' + (v.cut ? '매월 1일에 경험치가 ' + cut(v.cut) + ' 줄어듭니다. 다음은 ' + +v.cut.day.slice(5, 7) + '월 1일입니다.' : '') + (v.lost ? ' 이번 달 1일에는 ' + v.lost + ' 줄었습니다.' : '') + '</p>' : '') +
      '<details><summary>계급 모두 보기</summary><div class="lv-all">' + TIER.map(function (t, i) { return '<span' + (at(v.n)[0] === i ? ' class="on"' : '') + '>' + ART[i] + '<b>' + t[0] + '</b>' + (v.steps ? '<small>' + v.steps[LIST.map(function (x) { return x[0]; }).indexOf(i)] + '부터</small>' : '') + '</span>'; }).join('') + '</div><p class="mb-note">아이언부터 다이아몬드까지는 IV, III, II, I 순서로 올라갑니다.</p></details></section>';
  }
  function cut(c) { return c.how === 'fix' ? c.n + '씩' : c.n + '%씩'; }
  // 승급 알림. 오른쪽 위 내 정보(pill)를 밝게 빛내고 그 아래에 창을 띄웁니다. was 는 전 계급, v 는 구글이 알려 준 지금 값
  function up(pill, was, v) {
    var old = document.querySelector('dialog.lv-up'); if (old) { was = old.was; old.remove(); }      // 여러 개를 이어 올려 거듭 오르면 창 하나로 알립니다
    if (pill && pill.getBoundingClientRect().top < 0) pill.classList.add('lv-fix');      // 아래로 내려 본 화면이면 내 정보를 잠시 화면 위에 띄웁니다
    var d = document.createElement('dialog'), t = TIER[at(v.n)[0]], r = pill && pill.getBoundingClientRect(); d.className = 'lv-up'; d.was = was; d.setAttribute('aria-label', '승급 알림'); d.style.setProperty('--lv', t[2]);
    d.innerHTML = '<div class="lv-halo">' + mark(v.n, 1) + '</div><p>축하합니다! 승급했습니다.</p><b style="color:' + t[9] + '">' + name(v.n) + '</b><span>' + (was ? name(was) + ' → ' + name(v.n) : '') + '<br>' + (v.next ? '다음 계급 ' + name(v.n + 1) + '까지 경험치 ' + (v.next - v.exp) : '가장 높은 계급입니다.') + '</span><button type="button" class="primary">확인</button>';
    var shut = function () { if (d.open) d.close(); }; d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('button')) shut(); });
    d.addEventListener('close', function () { d.remove(); if (pill) pill.classList.remove('lv-glow', 'lv-fix'); });
    if (pill) { pill.style.setProperty('--lv', t[2]); pill.classList.add('lv-glow'); }
    document.body.appendChild(d); d.showModal();
    if (r && innerWidth > 640) { d.style.top = Math.max(8, Math.min(r.bottom + 14, innerHeight - d.offsetHeight - 8)) + 'px'; d.style.left = Math.max(8, Math.min(r.left + r.width / 2 - d.offsetWidth / 2, innerWidth - d.offsetWidth - 12)) + 'px'; d.style.margin = 0; }
  }
  var NAMES = { '자료': '업무자료', '규정': '회원사 규정', '의견서': '본인이 작성한 의견서', '답변': '공개 댓글', '조언': '비공개 댓글', '질문': '질문' };
  // 활동한 자리(at: 요소나 getBoundingClientRect 값)에서 글자가 이어서 떠오르며 사라집니다. L: [글자, 아래의 작은 글자, 실적이면 1], wait 는 아직 인정되지 않은 것
  function pop(at, L, wait) { var r = at && at.getBoundingClientRect ? at.getBoundingClientRect() : at; if (r) L.forEach(function (x, i) { setTimeout(function () { one(r, x[0], x[1], wait, x[2]); }, i * 750); }); }
  function one(r, text, sub, wait, pt) {
    var e = document.createElement('div'); e.className = 'lv-pop' + (pt ? ' pt' : '') + (wait ? ' wait' : ''); e.setAttribute('role', 'status'); e.innerHTML = '<b></b><small></small>'; e.firstChild.textContent = text; e.lastChild.textContent = sub || '';
    e.style.left = Math.max(80, Math.min(innerWidth - 80, r.left + r.width / 2)) + 'px'; e.style.top = Math.max(90, Math.min(innerHeight - 70, r.top)) + 'px';
    document.body.appendChild(e); if (e.showPopover) { e.popover = 'manual'; try { e.showPopover(); } catch (x) { } }      // 열려 있는 창보다 위에
    setTimeout(function () { e.remove(); }, 2400);
  }
  window.NLRC_LEVEL = { arts: function () { return TIER.map(function (t, i) { return [t[0], ART[i]]; }); }, names: NAMES, pop: pop, up: up, tiers: TIER.map(function (t) { return [t[0], t[1]]; }), mark: mark, name: name, box: box, max: LIST.length };
})();
