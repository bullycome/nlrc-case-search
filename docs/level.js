// 레벨 계급장: 이름 앞에 붙는 표시와 「내 정보」의 레벨 칸. member.js, qna.js, chat.js 보다 먼저 불러야 합니다.
// 레벨과 경험치는 구글 쪽(tools/member/Point.gs 의 ptLv_)에서 셉니다. 여기서는 그리기만 합니다. 군 계급장을 본뜬 단순한 도형이며 실제 계급장이 아닙니다.
(function () {
  'use strict';
  var bar = function (y) { return '<rect x="9" y="' + y + '" width="16" height="2.6" rx=".6"/>'; };
  var vee = function (y) { return '<path d="M9 ' + y + 'l8 4.6 8-4.6v3l-8 4.6-8-4.6z"/>'; };
  var dia = function (x) { return '<path d="M' + x + ' 5.5l4 5.5-4 5.5-4-5.5z"/>'; };
  var star = function (x, y, r) { var p = ''; for (var i = 0; i < 10; i++) { var a = Math.PI * (i / 5 - .5), k = i % 2 ? r * .42 : r; p += (i ? 'L' : 'M') + (x + k * Math.cos(a)).toFixed(2) + ' ' + (y + k * Math.sin(a)).toFixed(2); } return '<path d="' + p + 'z"/>'; };
  var leaf = function (x) { var s = ''; for (var i = 0; i < 6; i++) s += '<ellipse cx="' + x + '" cy="8.5" rx="1.25" ry="2.2" transform="rotate(' + i * 60 + ' ' + x + ' 11)"/>'; return s + '<circle cx="' + x + '" cy="11" r="1.3" class="c"/>'; };
  var row = function (n, gap, f) { var s = ''; for (var i = 0; i < n; i++) s += f(17 + (i - (n - 1) / 2) * gap); return s; };
  var col = function (n, gap, h, f) { var s = '', y = 11 - ((n - 1) * gap + h) / 2; for (var i = 0; i < n; i++) s += f(+(y + i * gap).toFixed(2)); return s; };
  var ART = [1, 2, 3, 4].map(function (n) { return ['a', col(n, 4.2, 2.6, bar)]; })                                    // 1~4 가로줄
    .concat([1, 2, 3].map(function (n) { return ['b', col(n, 4.2, 7.6, vee)]; }), [['b', star(17, 4.9, 3.2) + vee(7.6) + vee(11.8)]])      // 5~8 갈매기
    .concat([1, 2, 3].map(function (n) { return ['c', row(n, 9, dia)]; }))                                            // 9~11 마름모
    .concat([1, 2, 3].map(function (n) { return ['d', row(n, 10, leaf)]; }))                                         // 12~14 꽃잎
    .concat([1, 2, 3, 4].map(function (n) { return ['e', row(n, 7.4, function (x) { return star(x, 11.3, n > 3 ? 3.9 : 4.3); })]; }));   // 15~18 별
  function mark(n, big) { var a = ART[Math.min(n, ART.length) - 1]; return a ? '<i class="lv-m lv-' + a[0] + (big ? ' big' : '') + '" role="img" aria-label="레벨 ' + n + '" title="레벨 ' + n + '"><svg viewBox="0 0 34 22" aria-hidden="true">' + a[1] + '</svg></i>' : ''; }
  // 「내 정보」의 레벨 칸. v: { n, exp, from, next }(구글이 알려 준 값)
  function box(v) {
    if (!v) return ''; var K = v.per ? Object.keys(NAMES).filter(function (k) { return v.per[k]; }).map(function (k) { return NAMES[k] + ' ' + v.per[k]; }).join(', ') : ''; var p = v.next ? Math.round((v.exp - v.from) / (v.next - v.from) * 100) : 100;
    return '<section class="lv-box"><div class="lv-top">' + mark(v.n, 1) + '<div><b>레벨 ' + v.n + '</b><span>경험치 ' + v.exp + (v.next ? ', 다음 레벨까지 ' + (v.next - v.exp) : ', 가장 높은 레벨입니다') + '</span></div></div>' +
      '<div class="lv-bar" role="progressbar" aria-label="다음 레벨까지" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + p + '"><i style="width:' + p + '%"></i></div>' +
      '<p class="mb-note">' + (K ? '활동별 경험치: ' + K + '. 올린 자료는 인정된 뒤에 올라갑니다. ' : '') + '의견서를 읽거나 받아 실적을 써도 경험치는 줄지 않고, 인정이 취소되면 그만큼 빠집니다.</p>' +
      '<details><summary>레벨별 계급장 보기</summary><div class="lv-all">' + ART.map(function (a, i) { return '<span' + (i + 1 === v.n ? ' class="on"' : '') + '>' + mark(i + 1) + (i + 1) + '</span>'; }).join('') + '</div></details></section>';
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
  window.NLRC_LEVEL = { names: NAMES, pop: pop, mark: mark, box: box, max: ART.length };
})();
