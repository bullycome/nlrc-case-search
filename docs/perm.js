// 회원별 기능 권한: 탭과 탭 안의 기능을 관리자가 막으면 그 회원의 화면에서 숨깁니다. laws.js, member.js 보다 먼저 불러야 합니다.
// 정하지 않은 회원은 모두 쓸 수 있습니다(지금까지와 같음). 정한 값은 구글 쪽(tools/member/Perm.gs)에 있고 로그인할 때 함께 받습니다.
// lv: 'g' 는 구글 쪽에서도 막는 탭, 's' 는 자료가 공개 저장소에 있거나 저장소가 따로라 화면에서만 숨기는 탭, 'm' 은 둘이 섞인 탭(회원사 자료는 구글이 막고 공공기관 자료는 화면에서만 숨김), 'p' 는 화면에서 숨기고 자료는 따로 둔 비밀번호가 막는 탭
(function () {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // [탭, 이름, lv, [[기능, 이름, 숨길 곳], …]]. 기능 이름은 Perm.gs 의 PM_KEYS 와 같아야 합니다(opinion.see, opinion.dl 은 의견서 권한 시트에 저장)
  var send = function (m, q) { return [m + '.send', '메신저로 공유', q || '[data-send=' + m + ']']; };
  var LIST = [
    ['내부관리', [
      ['leave', '휴가 등 신청', 'g', []],
      ['outing', '업무 일정', 'g', [['outing.add', '일정 등록·수정·삭제', '#ofOut,#officeWrap [data-of=outdel]']]],
      ['work', '업무 현황', 'g', [['work.add', '업무 등록·수정·삭제', '#wkRoot [data-wk=new],#wkRoot [data-wk=edit],#wkRoot [data-wk=del]'], ['work.co', '회원사 관리 보기', '.wk-tab [data-k=co]'], ['work.coedit', '회원사 수정', '#wkRoot [data-co],#wkRoot .co-g']]],
      ['approve', '결재/승인', 'g', []],
      ['chat', '메신저', 'g', [['chat.room', '단체방 만들기·초대', '#officeWrap [data-ch=new],#officeWrap [data-ch=invite]'], ['chat.file', '파일 보내기', '#officeWrap [data-ch=file]']]]]],
    ['업무관리', [
      ['interp', '행정해석', 's', [send('interp', '[data-send=interp],[data-send^=prec-]')]],
      ['case', '노동위원회 판정례', 's', [['case.gen', '의견서 문장 만들기', '.opbox'], send('case')]],
      ['guide', '지침/매뉴얼', 's', [['guide.dl', '공유 자료 원본 내려받기', '#guideWrap [data-act=file]'], send('guide')]],
      ['law', '노동관계법령', 's', [send('law')]],
      ['share', '업무자료 공유', 's', [['share.up', '자료 올리기', '#shUp,#shForm'], ['share.dl', '내려받기', '#shareWrap [data-act=get],#interpWrap [data-act=file]'], send('share')]],
      ['forms', '회원사 규정 및 서식', 'm', [['forms.up', '회원사 규정 올리기', '#ruleWrap'], send('forms', '[data-send=forms],[data-send=pub]')]],
      ['opinion', '법인 의견서', 'g', [['opinion.add', '올리기', '#opUp,#opForm'], ['opinion.see', '실적 없이 검색·본문 보기', ''], ['opinion.dl', '실적 없이 다운로드', ''], ['opinion.point', '업로드 실적으로 읽기·다운로드, 요청', '#opDlg [data-act=use],#opDlg [data-act=ask],#opDlg [data-act=read]']]],
      ['qna', '질문/답변', 'g', [['qna.ask', '질문하기', '#qnAsk'], ['qna.com', '댓글 달기', '#qnCom']]],
      ['bully', '직장내 괴롭힘 판례', 'p', []]]],
    ['편의기능', [
      ['rules', '취업규칙 검토', 's', [['rules.dl', '검토결과 내려받기', '[data-act=pdf],[data-act=docx]'], send('rules')]],
      ['issue', '최근 노동이슈', 's', [send('issue')]]]],
    // 관리자는 처음부터 켜져 있고, 그 밖의 회원(팀장, 선임팀장 포함)은 여기서 켜야 됩니다
    ['관리자 권한', [
      ['mgr', '관리자 창', 'g', [['mgr.note', '공지사항 등록', ''], ['mgr.read', '의견서 열람(읽기) 승인', ''], ['mgr.down', '의견서 다운로드 승인', ''], ['mgr.line', '결재권자 설정', '']]]]]
  ];
  // 관리자 기능의 처음 상태(tools/member/Perm.gs 의 pmFirst_ 와 같아야 합니다). lead: 열람 승인을 팀장·선임팀장이 맡는 구글 코드인지
  function mgr0(g, k, lead) { var L = g === '팀장' || g === '선임팀장', M = g === '관리자'; return !lead ? M : k === 'mgr' ? M || L : k === 'mgr.read' ? L : M; }
  // 승인을 둘로 나누기 전의 mgr.ask 는 둘 다로 봅니다
  function old(a) { return (a || []).reduce(function (b, k) { return b.concat(k === 'mgr.ask' ? ['mgr.read', 'mgr.down'] : k); }, []); }
  var TABS = [], HIDE = {}; LIST.forEach(function (g) { g[1].forEach(function (t) { TABS.push(t); t[3].forEach(function (f) { HIDE[f[0]] = f[2]; }); }); });

  /* ---------- 로그인한 회원에게 적용 ---------- */
  var OFF = [], ON = [], css = null;
  function need(k) { return [k.split('.')[0], k].concat(k === 'work.coedit' ? 'work.co' : []); }
  function ok(k) { return need(k).every(function (x) { return OFF.indexOf(x) < 0; }); }
  function set(p) {
    OFF = (p && p.off) || []; ON = (p && p.on) || [];
    var q = Object.keys(HIDE).filter(function (k) { return HIDE[k] && !ok(k); }).map(function (k) { return HIDE[k]; });
    if (!ok('chat')) q.push('[data-send]');                    // 「공유」는 메신저로 보내므로 메신저가 막히면 모두 숨깁니다
    if (!css) { css = document.createElement('style'); document.head.appendChild(css); }
    // 화면마다 있는 !important 규칙(send.css)보다 앞서게 html[lang] 등을 겹쳐 적습니다
    css.textContent = q.length ? q.join(',').split(',').map(function (s) { return 'html:root:root body ' + s; }).join(',') + '{display:none!important}' : '';
  }
  var tt = null;
  function deny() {
    var e = document.getElementById('pmSay'); if (!e) { e = document.createElement('div'); e.id = 'pmSay'; e.setAttribute('role', 'status'); document.body.appendChild(e); }
    e.textContent = '관리자가 허용하지 않은 탭입니다.'; e.className = 'on'; clearTimeout(tt); tt = setTimeout(function () { e.className = ''; }, 4000);
  }

  /* ---------- 시스템 관리: 권한 조정(시스템 관리 창, member.js 가 부름) ---------- */
  var LV = { g: ['서버에서 차단', '끄면 구글 저장소가 요청을 거절합니다.'], s: ['화면에서만 숨김', '끄면 화면에서 사라집니다. 자료 자체를 막지는 못합니다.'], m: ['회원사 자료는 서버에서 차단', '끄면 구글 저장소가 회원사 자료 요청을 거절합니다. 공공기관 자료는 공개 자료라 화면에서만 숨깁니다.'], p: ['비밀번호 별도', '끄면 화면에서 사라집니다. 켜도 관리자 비밀번호가 있어야 자료가 열립니다.'] };
  var GSAY = { '일반': '본인 업무만', '팀장': '본인과 같은 팀 일반 회원의 업무를 보고 수정', '파트너보': '모두 보기, 수정은 본인 것만', '준파트너': '모두 보기, 수정은 본인 것만', '파트너': '모두 보기, 수정은 본인 것만' };
  var NOTE = { '관리자': '이름표가 관리자인 회원', '준파트너 이상': '준파트너, 파트너보, 파트너', '선임팀장': '', '팀장': '', '담당노무사': '위의 어디에도 들지 않는 회원(책임노무사, 수석노무사 포함)' };
  var GO = '', SUB = 'g';                                       // GO: 직책 지정의 「권한 조정」에서 넘어온 회원, SUB: 보고 있는 탭(g 직급·직책별, m 개인별)
  document.addEventListener('nlrc-perm-go', function (e) { GO = e.detail; });
  // 직급·직책별 기본값과 개인별 조정을 같은 표로 정합니다. 개인별로는 기본값과 다른 것만 저장하므로, 나머지는 기본값을 바꾸면 함께 바뀝니다
  // 번호(id)는 직급·직책이면 'g:이름', 회원이면 회원번호입니다. B 저장된 값, E 바꾸는 중인 값
  function mount(el, api) {
    var D = null, B = {}, E = {}, cur = GO, at = { g: '', m: GO }, busy = false, $ = function (s) { return el.querySelector(s); };
    if (GO) SUB = 'm';
    el.setAttribute('data-private', ''); el.innerHTML = '<h4>권한 조정</h4><div class="st-err" role="status">불러오는 중입니다.</div>';
    function why(e) { return /알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 권한을 정할 수 있습니다. 그때까지는 전에 정한 권한이 그대로 쓰입니다.' : e.message; }
    function keys(fn) { TABS.forEach(function (t) { [t].concat(t[3]).forEach(function (f) { fn(f[0]); }); }); }
    function grp(id) { return /^g:/.test(id) ? D.groups.filter(function (g) { return 'g:' + g.name === id; })[0] : null; }
    function who(no) { return D.members.filter(function (x) { return x.no === no; })[0]; }
    function first(k, g, bully) { return k === 'bully' ? !!bully : /^mgr/.test(k) ? mgr0(g, k, D.lead) : !/^opinion\.(see|dl)$/.test(k); }      // 아무것도 정하지 않았을 때의 상태
    function gval(g) {
      var v = { grade: g.grade === '일반' ? '' : g.grade, team: '', c0: g.cost ? String(g.cost[0]) : '', c1: g.cost ? String(g.cost[1]) : '' };
      keys(function (k) { v[k] = k === 'opinion.see' ? g.see : k === 'opinion.dl' ? g.dl : g.off.indexOf(k) >= 0 ? false : g.on.indexOf(k) >= 0 || first(k, g.name); }); return v;
    }
    // 그 회원이 따르는 기본값. 저장된 직급·직책별 값에서 가져옵니다
    function def(x) {
      var g = D.groups && grp('g:' + x.grp), v = g ? gval(g) : { grade: '', team: '', c0: '', c1: '' };
      keys(function (k) { if (!g) v[k] = first(k, x.badge ? '관리자' : x.grp, x.bully); else if (k === 'bully') v[k] = v[k] || !!x.bully; }); v.team = x.team || ''; return v;
    }
    function mval(x) {
      var d = def(x), v = { grade: x.grade, team: x.grade ? x.wteam : x.team, c0: x.cost ? String(x.cost[0]) : '', c1: x.cost ? String(x.cost[1]) : '' };
      keys(function (k) { v[k] = k === 'opinion.see' ? (x.see === null ? d[k] : x.see) : k === 'opinion.dl' ? (x.dl === null ? d[k] : x.dl) : x.off.indexOf(k) >= 0 ? false : x.on.indexOf(k) >= 0 || d[k]; });
      if (!v['opinion.see']) v['opinion.dl'] = false; return v;
    }
    function take(d) {
      D = d; B = {}; if (!d.split) d.members.concat(d.groups || []).forEach(function (x) { x.off = old(x.off); x.on = old(x.on); });
      // 괴롭힘 판례 탭은 정해 둔 아이디에게만 켜져 있는 것이 처음 상태입니다(bully.js)
      return Promise.all(D.members.map(function (x) { return window.NLRC_BULLY && x.bully === undefined ? window.NLRC_BULLY.mine(x.id).then(function (y) { x.bully = y; }) : 0; })).then(function () {
        (D.groups || []).forEach(function (g) { B['g:' + g.name] = gval(g); }); D.members.forEach(function (x) { B[x.no] = mval(x); });
      });
    }
    function val(id) { return E[id] || B[id]; }
    function dirty(id) { return !!E[id] && JSON.stringify(E[id]) !== JSON.stringify(B[id]); }
    // 기본값과 다르게 정한 것
    function diff(x) { var v = val(x.no), d = def(x), L = []; keys(function (k) { if (v[k] !== d[k]) L.push(k); }); if (v.grade) L.push('grade'); if (v.c0 !== '') L.push('c0'); if (v.c1 !== '') L.push('c1'); return L; }
    function mates(g) { return D.members.filter(function (x) { return x.grp === g.name; }); }
    function list() {
      if (SUB === 'g') return $('.pm-l').innerHTML = D.groups.map(function (g) { var id = 'g:' + g.name, n = mates(g); return '<button type="button" data-no="' + esc(id) + '" aria-pressed="' + (id === cur) + '"><b>' + esc(g.name) + '</b><small>' + n.length + '명' + (n.some(function (x) { return diff(x).length; }) ? ', 개별 조정 ' + n.filter(function (x) { return diff(x).length; }).length + '명' : '') + '</small>' + (dirty(id) ? '<i class="w">저장 전</i>' : '') + '</button>'; }).join('');
      var q = $('.pm-q').value.replace(/\s/g, '').toLowerCase();
      $('.pm-l').innerHTML = D.members.filter(function (x) { return (x.name + x.id + x.team).replace(/\s/g, '').toLowerCase().indexOf(q) >= 0; }).map(function (x) {
        var n = diff(x).length; return '<button type="button" data-no="' + esc(x.no) + '" aria-pressed="' + (x.no === cur) + '"><b>' + esc(x.name) + '</b> <small>' + esc(x.id) + (x.st === '정상' ? '' : ', ' + esc(x.st)) + '</small><small>' + esc([x.team, x.role].filter(Boolean).join(', ') || '-') + '</small>' + (dirty(x.no) ? '<i class="w">저장 전</i>' : n ? '<i>개별 ' + n + '</i>' : '') + '</button>';
      }).join('') || '<p class="st-note">맞는 회원이 없습니다.</p>';
    }
    function box(k, t, on, dis, cls, own) { return '<label class="' + (cls || '') + '"><input type="checkbox" data-k="' + k + '"' + (on ? ' checked' : '') + (dis ? ' disabled' : '') + '><span>' + t + '</span>' + (own ? '<i>개별</i>' : '') + '</label>'; }
    function paint() {
      var g = D.groups && grp(cur), x = g ? null : who(cur), v = val(cur); if (!g && !x) { $('.pm-m').innerHTML = '<p class="st-note">회원을 선택하세요.</p>'; return; }
      var top = $('.pm-b') ? $('.pm-b').scrollTop : 0, d = g ? null : def(x), own = function (k) { return !!x && !!D.groups && v[k] !== d[k]; }, n = g ? mates(g) : [], ex = n.filter(function (y) { return diff(y).length; });
      $('.pm-m').innerHTML = '<div class="pm-h">' + (g ? '<div><b>' + esc(g.name) + '</b> <small>' + esc([NOTE[g.name], '해당 회원 ' + n.length + '명'].filter(Boolean).join(', ')) + '</small></div>' :
        '<div><b>' + esc(x.name) + '</b> <small>' + esc([x.id, x.team, x.role].filter(Boolean).join(', ')) + (D.groups ? '<br>기본값: ' + esc(x.grp || '시스템 관리자(기본값을 쓰지 않음)') : '') + '</small></div>' + (D.groups ? '<button type="button" data-p="base"' + (diff(x).length ? '' : ' disabled') + '>모두 기본값으로</button>' : '') + '<select class="pm-cp" aria-label="다른 회원의 설정 불러오기"><option value="">다른 회원의 설정 불러오기</option>' + D.members.filter(function (y) { return y.no !== cur; }).map(function (y) { return '<option value="' + esc(y.no) + '">' + esc(y.name) + ' (' + esc(y.id) + ')</option>'; }).join('') + '</select>') + '</div><div class="pm-b">' +
        (ex.length ? '<div class="pm-x">개별로 조정해 둔 회원에게는 그 값이 먼저 적용됩니다. ' + ex.map(function (y) { return '<button type="button" data-go="' + esc(y.no) + '">' + esc(y.name) + '</button>'; }).join('') + '</div>' : '') +
        LIST.map(function (G) {
          return '<h5>' + G[0] + '</h5>' + G[1].map(function (t) {
            var on = v[t[0]], more = '', gr = v.grade || (d && d.grade) || '일반';
            if (t[0] === 'work') more = '<div class="pm-w"><label>조회 범위 <select data-g>' + (g ? '' : '<option value="">기본값(' + esc(d.grade || '일반') + ')</option>') + D.grades.map(function (n) { return '<option' + (n === (g ? gr : v.grade) ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>' + (g ? '' : '<label>팀 <input data-t maxlength="40" value="' + esc(v.team) + '"' + (v.grade ? '' : ' disabled') + '></label>') + '<small>' + esc(GSAY[gr] || '') + (gr === '팀장' && !v.team ? '. 팀은 회원 정보에 적힌 소속팀을 따릅니다.' : '') + '</small></div>';
            if (t[0] === 'approve' && x && x.line) more = '<div class="pm-n">결재라인에 있는 회원입니다. 끄면 이 회원 차례에서 결재가 멈춥니다.</div>';
            if (t[0] === 'opinion' && D.groups && D.groups[0].cost) more = '<div class="pm-w"><b>소비 실적(건)</b>' + ['읽기', '다운로드'].map(function (w, i) { return '<label>' + w + ' <input type="number" min="0" max="1000" step="0.5" data-c="c' + i + '" value="' + esc(v['c' + i]) + '"' + (g ? '' : ' placeholder="' + esc(d['c' + i]) + '"') + '>' + (x && v['c' + i] !== '' ? '<i>개별</i>' : '') + '</label>'; }).join('') + '<small>' + (v['opinion.see'] && v['opinion.dl'] ? '실적 없이 읽고 내려받도록 켜 두어 지금은 쓰이지 않습니다.' : g ? '0건이면 실적 없이 됩니다. 의견서마다 따로 정한 값이 있으면 그 값이 먼저입니다.' : '비워 두면 기본값(흐린 숫자)입니다. 적으면 모든 의견서에 이 값이 먼저 쓰입니다.') + '</small></div>';
            return '<div class="pm-t' + (on ? '' : ' off') + '"><div class="pm-a">' + box(t[0], t[1], on, false, 'pm-s', own(t[0])) + '<em class="' + t[2] + '" title="' + LV[t[2]][1] + '">' + LV[t[2]][0] + '</em></div><div class="pm-f">' + t[3].map(function (f) { return box(f[0], f[1], v[f[0]], !on || (f[0] === 'work.coedit' && !v['work.co']), '', own(f[0])); }).join('') + more + '</div></div>';
          }).join('');
        }).join('') + '</div><div class="pm-e"><span class="st-err" role="status"></span><button type="button" data-p="undo">되돌리기</button><button type="button" class="primary" data-p="save">저장</button></div>';
      $('.pm-b').scrollTop = top; bar();
    }
    function bar() { var d = dirty(cur); el.querySelectorAll('.pm-e [data-p]').forEach(function (b) { b.disabled = busy || !d; }); }
    function edit(f) { if (!E[cur]) E[cur] = JSON.parse(JSON.stringify(B[cur])); f(E[cur]); }
    function say(t) { var m = $('.pm-e .st-err'); if (m) m.textContent = t; }
    function frame() {
      if (!D.groups) SUB = 'm';
      el.innerHTML = '<h4>권한 조정</h4>' + (D.groups ? '<div class="pm-sub" role="tablist">' + [['g', '직급·직책별'], ['m', '개인별']].map(function (s) { return '<button type="button" role="tab" data-sub="' + s[0] + '" aria-selected="' + (s[0] === SUB) + '">' + s[1] + '</button>'; }).join('') + '</div>' : '') + '<div class="st-sum">' + (SUB === 'g' ? '직급·직책마다 기본 권한과 의견서 소비 실적을 정합니다. 둘 이상에 해당하면 관리자, 선임팀장, 팀장, 준파트너 이상 순서로 하나만 따릅니다.' : D.groups ? '한 사람만 다르게 할 때 씁니다. 기본값과 다르게 바꾼 것만 「개별」로 저장되고, 나머지는 직급·직책별 기본값을 계속 따릅니다.' : '회원을 고르고 체크를 바꾼 뒤 저장합니다. 구글 코드를 새 버전으로 배포하면 직급·직책별로도 정할 수 있습니다.') + ' 바꾼 권한은 회원이 화면을 새로 열 때부터 모두 적용됩니다.</div>' +
        '<div class="pm"><div class="pm-side">' + (SUB === 'g' ? '<div class="pm-q0"></div>' : '<input type="search" class="pm-q" placeholder="이름, 아이디, 팀 찾기" aria-label="회원 찾기">') + '<div class="pm-l"></div></div><div class="pm-m"></div></div>' +
        '<ul class="pm-lv">' + Object.keys(LV).map(function (k) { return '<li><em class="' + k + '">' + LV[k][0] + '</em> ' + LV[k][1] + '</li>'; }).join('') + '</ul>';
      cur = at[SUB]; if (SUB === 'g' ? !grp(cur) : !who(cur)) cur = SUB === 'g' ? 'g:' + D.groups[0].name : D.members.length ? D.members[0].no : ''; at[SUB] = cur;
      list(); paint(); if (GO) { var b = $('.pm-b'), h = b && b.querySelector('[data-k=mgr]'); if (h) b.scrollTop = h.closest('.pm-t').offsetTop - b.offsetTop - 30; GO = ''; }
    }
    function save() {
      var id = cur, g = D.groups && grp(id), x = g ? null : who(id), v = E[id], d = g ? null : def(x), off = [], on = [], o; if (!v || busy) return;
      var bad = [].some.call(el.querySelectorAll('[data-c]'), function (i) { return !i.validity.valid; }); if (bad) return say('실적은 0건부터 1000건까지 0.5건 단위로 적어 주세요.');
      // 회원은 기본값과 다른 것만, 직급·직책은 처음 상태와 다른 것만 보냅니다
      keys(function (k) { if (/^opinion\.(see|dl)$/.test(k)) return; var b = g ? first(k, g.name) : d[k]; if (!v[k] && b) off.push(k); else if (v[k] && !b) on.push(k); });
      if (!D.split) {                                             // 구글 코드가 옛 버전이면 둘을 따로 저장할 수 없습니다
        if (v['mgr.read'] !== v['mgr.down']) return say('구글 코드를 새 버전으로 배포하면 열람 승인과 다운로드 승인을 따로 정할 수 있습니다.');
        [off, on].forEach(function (a) { var i = a.indexOf('mgr.read'); if (i >= 0) a[i] = 'mgr.ask'; i = a.indexOf('mgr.down'); if (i >= 0) a.splice(i, 1); });
      }
      if (g) o = { act: 'adminPermGroup', g: g.name, off: off, on: on, see: v['opinion.see'], dl: v['opinion.dl'], grade: v.grade, cost: [0, 1].map(function (i) { return !g.set[i] && v['c' + i] === B[id]['c' + i] ? '' : v['c' + i]; }) };
      else {
        o = { act: 'adminPermSave', no: id, off: off, on: on, see: v['opinion.see'], dl: v['opinion.dl'], grade: v.grade, wteam: v.team };
        if (D.groups) { ['see', 'dl'].forEach(function (k) { if (v['opinion.' + k] === d['opinion.' + k]) o[k] = null; }); o.cost = [v.c0, v.c1]; o.follow = true; }
      }
      busy = true; bar(); el.querySelectorAll('.pm-m input,.pm-m select,.pm-m button,.pm-sub button').forEach(function (i) { i.disabled = true; }); say('저장하는 중입니다.');
      api(o).then(function (r) {
        r.members.forEach(function (m) { var w = who(m.no); if (w) m.bully = w.bully; });
        // 기본값이 바뀌면 다른 회원에게 저장 전인 것도 새 기본값 위에서 다시 견주어야 하므로, 바꾼 칸만 옮깁니다
        var old = B, ed = E; return take(r).then(function () { E = {}; Object.keys(ed).forEach(function (n) { if (n === id || !B[n]) return; var e = JSON.parse(JSON.stringify(B[n])); Object.keys(ed[n]).forEach(function (k) { if (ed[n][k] !== old[n][k]) e[k] = ed[n][k]; }); E[n] = e; }); return ''; });
      }).catch(function (e) { return why(e); }).then(function (bad) { busy = false; if (!el.isConnected) return; el.querySelectorAll('.pm-sub button').forEach(function (i) { i.disabled = false; }); list(); paint(); say(bad || (g ? g.name + '의 기본 권한을 저장했습니다.' : x.name + ' 님의 권한을 저장했습니다.')); });
    }
    el.oninput = function (e) {
      if (e.target.matches('.pm-q')) return list();
      if (e.target.matches('[data-t]')) { var s = e.target.value; edit(function (v) { v.team = s; }); bar(); list(); }
      if (e.target.matches('[data-c]')) { var c = e.target; edit(function (v) { v[c.dataset.c] = c.value; }); bar(); list(); }
    };
    el.onchange = function (e) {
      var t = e.target, k = t.dataset.k, g = D && D.groups && grp(cur); if (busy || t.dataset.c) return;
      if (t.matches('.pm-cp')) { if (!t.value) return; var from = val(t.value), n = who(t.value).name; edit(function (v) { Object.keys(from).forEach(function (f) { if (f !== 'grade' && f !== 'team' && f !== 'bully' && !/^mgr/.test(f)) v[f] = from[f]; }); }); list(); paint(); return say(n + ' 님의 설정을 불러왔습니다. 업무 조회 범위, 팀, 괴롭힘 판례, 관리자 권한은 그대로입니다. 저장해야 적용됩니다.'); }
      if (t.matches('[data-g]')) { var s = t.value; edit(function (v) { v.grade = g && s === '일반' ? '' : s; }); }
      else if (k) edit(function (v) { v[k] = t.checked; if (k === 'mgr' && t.checked && !(g ? g.name === '관리자' : who(cur).badge)) Object.keys(v).forEach(function (f) { if (/^mgr\./.test(f)) v[f] = D.lead && /팀장$/.test(g ? g.name : who(cur).grp) ? f === 'mgr.read' : true; }); if (k === 'opinion.dl' && t.checked) v['opinion.see'] = true; if (k === 'opinion.see' && !t.checked) v['opinion.dl'] = false; });   // 다운로드에는 검색이 필요합니다
      else return;
      list(); paint(); var f = k && $('.pm-m [data-k="' + k + '"]'); if (f) f.focus();
    };
    function show(id) { at[SUB] = cur = id; list(); paint(); $('.pm-b').scrollTop = 0; }
    el.onclick = function (e) {
      var b = e.target.closest('button'); if (!b || busy || !D) return;
      if (b.dataset.sub) { SUB = b.dataset.sub; frame(); }
      else if (b.dataset.go) { SUB = 'm'; at.m = b.dataset.go; frame(); }
      else if (b.dataset.no) show(b.dataset.no);
      else if (b.dataset.p === 'base') { var d = def(who(cur)); edit(function (v) { Object.keys(v).forEach(function (k) { v[k] = k === 'team' ? d.team : /^(grade|c0|c1)$/.test(k) ? '' : d[k]; }); }); list(); paint(); say('모두 기본값으로 바꿨습니다. 저장해야 적용됩니다.'); }
      else if (b.dataset.p === 'undo') { delete E[cur]; list(); paint(); }
      else if (b.dataset.p === 'save') save();
    };
    api({ act: 'adminPerm' }).then(take).then(function () { if (el.isConnected) frame(); }, function (e) { el.innerHTML = '<h4>권한 조정</h4><div class="st-err" role="status">' + esc(why(e)) + '</div>'; });
  }

  /* ---------- 내 정보의 「권한 안내」(member.js 가 부름) ---------- */
  // 내 권한과 직책별 설명 모두 구글 쪽의 지금 값으로 그립니다. 시스템 관리자가 「권한 조정」에서 기본값을 바꾸면 카드의 글도 따라 바뀝니다
  var MGR = [['mgr.note', '공지사항 등록', '하단에 흐르는 공지와 로그인 팝업'], ['mgr.read', '의견서 열람(읽기) 승인', '본문을 읽겠다는 요청을 승인하거나 거부. 팀장과 선임팀장은 자기 팀의 요청을 맡습니다'], ['mgr.down', '의견서 다운로드 승인', '한 번 내려받겠다는 요청을 팀과 관계없이 승인하거나 거부'], ['mgr.line', '결재권자 설정', '팀별 결재 순서']];
  function bare(n, c) { return { name: n, off: [], on: [], see: false, dl: false, grade: '', cost: c }; }
  function roles(d) {
    var R = d.rate, G = d.groups || (R ? [bare('관리자', R.base), bare('준파트너 이상', R.base), bare('선임팀장', R.lead), bare('팀장', R.lead), bare('담당노무사', R.base)] : ['관리자', '준파트너 이상', '선임팀장', '팀장', '담당노무사'].map(function (n) { return bare(n, null); }));
    var base = G[4].cost, name = {}; TABS.forEach(function (t) { name[t[0]] = t[1]; t[3].forEach(function (f) { name[f[0]] = t[1] + '의 ' + f[1]; }); });
    var cost = function (g) {
      var n = function (i) { return (i ? g.see && g.dl : g.see) || !g.cost[i] ? '업로드 실적 없이 가능' : '업로드 실적 ' + g.cost[i] + '건'; };
      if (g.see && g.dl) return ['의견서를 업로드 실적 없이 읽기·다운로드'];
      if (!g.cost) return [];
      return ['의견서 읽기 ' + n(0) + ', 다운로드 ' + n(1) + '<small>' + (g.name === '담당노무사' ? '실적이 모자라면 요청해 승인받을 수 있습니다. 의견서마다 다르게 정해질 수 있습니다.' : '담당노무사는 읽기 ' + base[0] + '건, 다운로드 ' + base[1] + '건입니다. 의견서마다 다르게 정해질 수 있습니다.') + '</small>'];
    };
    var can = function (g, k) { return need(k).every(function (x) { return mgr0(g.name, x, d.lead) ? g.off.indexOf(x) < 0 : g.on.indexOf(x) >= 0; }); };
    var tail = function (g) { var L = g.off.filter(function (k) { return !/^mgr/.test(k) && (k.indexOf('.') < 0 || g.off.indexOf(k.split('.')[0]) < 0); }).map(function (k) { return name[k]; }).filter(Boolean); return L.length ? ['쓸 수 없는 기능<small>' + L.map(esc).join(', ') + '</small>'] : []; };
    var work = function (g) { var n = g.grade || '일반'; return g.off.indexOf('work') >= 0 ? [] : ['업무 현황 조회 범위: ' + esc(n) + '<small>' + esc(GSAY[n] || '') + '. 따로 정한 범위가 있으면 위의 「내 권한」에 나옵니다.</small>']; };
    G.forEach(function (g) { g.off = old(g.off); g.on = old(g.on); });
    return G.map(function (g) {
      var L = MGR.filter(function (x) { return can(g, x[0]); }).map(function (x) { return x[1] + '<small>' + x[2] + '</small>'; }), w = work(g), c = cost(g);
      if (g.name === '관리자') return [g.name, L.concat(c, w, tail(g))];
      if (g.name === '준파트너 이상') return [g.name, L.concat(w, c, tail(g))];
      if (g.name !== '담당노무사') return [g.name, L.concat(c, w, tail(g))];
      // 마지막 칸은 아래에 넓게 두고, 업로드 실적 등급의 그림을 브론즈부터 챌린저까지 보여 줍니다. 등급별 경험치는 적지 않습니다
      return [g.name, L.concat(c, w, '사용 실적에 따라 등급이 올라갑니다<small>자료와 의견서를 올리고 질문에 답하면 브론즈부터 챌린저까지 오르고, 이름 앞의 그림이 바뀝니다.</small>', tail(g)), window.NLRC_LEVEL ? '<div class="pg-lv">' + window.NLRC_LEVEL.arts().slice(1).map(function (t) { return '<span>' + t[1] + t[0] + '</span>'; }).join('') + '</div>' : ''];
    });
  }
  function guide(d) {
    var can = function (k) { return /^mgr/.test(k) ? d.pow.indexOf(k) >= 0 : k === 'opinion.see' ? d.see && !no('opinion') : k === 'opinion.dl' ? d.dl && !no('opinion') : !no(k); }, no = function (k) { return need(k).some(function (x) { return d.off.indexOf(x) >= 0; }); };
    var chip = function (k, t) { var on = can(k); return '<li class="' + (on ? 'y' : 'n') + '">' + t + '<em>' + (on ? '가능' : '안 됨') + '</em>' + '</li>'; };
    var say = function (k) {
      if (k === 'work') return '조회 범위: ' + esc(d.grade || '일반') + (d.wteam && d.grade === '팀장' ? '(' + esc(d.wteam) + ')' : '') + '. ' + esc(GSAY[d.grade || '일반'] || '');
      if (k === 'approve') return d.lines.length ? '결재 순서에 들어 있는 팀: ' + esc(d.lines.join(', ')) : '';
      if (k === 'opinion' && !d.see && no('opinion.point')) return '목차와 회사명을 가린 제목만 볼 수 있습니다.';
      if (k === 'opinion' && !d.see && d.cost) return '목차와 제목은 차감 없이 볼 수 있습니다. 업로드 실적으로 읽기 ' + d.cost[0] + '건, 다운로드 ' + d.cost[1] + '건(기본 기준)';
      return k === 'forms' ? '회원사 자료는 읽기와 비교만 됩니다. 회사명은 이니셜로 나옵니다.' : '';
    };
    var M0 = window.NLRC_MEMBER, who = d.own ? '시스템 관리자' : [d.badge, d.rank, d.role].filter(function (s, i, a) { return s && a.indexOf(s) === i; }).join(' / ') || '일반 회원', at = d.own ? -1 : d.groups ? d.groups.map(function (g) { return g.name; }).indexOf(d.grp) : d.badge ? 0 : d.role === '선임팀장' ? 2 : d.role === '팀장' ? 3 : ['준파트너', '파트너보', '파트너'].indexOf(d.rank) >= 0 ? 1 : 4;
    return '<section><h4>내 권한</h4><p class="pg-me">지금 <b>' + esc(who) + '</b>입니다. ' + (d.own ? '회원 권한과 모든 기준을 「시스템 코딩」에서 정합니다.' : '') + '</p>' +
      (d.pow.length || d.badge ? '<h5>관리자 기능</h5><ul class="pg-c">' + MGR.map(function (x) { return chip(x[0], x[1]); }).join('') + '</ul>' : '') +
      LIST.filter(function (g) { return g[0] !== '관리자 권한'; }).map(function (g) {
        return '<h5>' + g[0] + '</h5>' + g[1].filter(function (t) { return t[0] !== 'bully' || d.bully; }).map(function (t) { var on = can(t[0]), m = on ? say(t[0]) : ''; return '<div class="pgm-t"><ul class="pg-c">' + chip(t[0], '<b>' + t[1] + '</b>') + (on ? t[3].map(function (f) { return f[0] === 'opinion.point' && d.see ? '' : chip(f[0], f[1]); }).join('') : '') + '</ul>' + (m ? '<p>' + m + '</p>' : '') + '</div>'; }).join('');
      }).join('') + '</section><section><h4>직책별 권한</h4><p class="pg-me">직책에 따라 기본으로 달라지는 것만 적었습니다. 나머지는 모든 회원이 같습니다.</p><div class="pg-r">' +
      roles(d).map(function (r, i) { var on = at === i; return '<article class="' + (i < 4 ? '' : 'all') + (on ? ' on' : '') + '"><b>' + M0.sign(r[0]) + r[0] + (i === 4 ? ' <small>책임노무사, 수석노무사 포함</small>' : '') + (on ? ' <em>내 직책</em>' : '') + '</b><ul>' + r[1].map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' + (r[2] || '') + '</article>'; }).join('') + '</div></section>';
  }
  function mine() {
    var M = window.NLRC_MEMBER, d = M.dialog('권한 안내', '<div class="pg" data-private><p class="pg-me" role="status">지금 권한을 불러오는 중입니다.</p></div>'), box = d.querySelector('.pg'); d.classList.add('pg-d');
    // 창이 열려 있는 동안 20초마다, 그리고 이 창으로 돌아올 때 다시 읽어 바뀐 권한을 바로 보여 줍니다(노무사님 요청, 2027. 1. 2.)
    var was = '', pow = '', busy = false, key = function (a) { return a.slice().sort().join(); };
    function load() {
      if (busy) return Promise.resolve(); busy = true;
      return M.office({ act: 'myperm' }).then(function (r) {
        r.pow = old(r.pow);
        return (r.off.indexOf('bully') >= 0 ? Promise.resolve(false) : r.on.indexOf('bully') >= 0 ? Promise.resolve(true) : window.NLRC_BULLY ? window.NLRC_BULLY.mine(M.me().id) : Promise.resolve(false)).then(function (b) {
          r.bully = b; var s = JSON.stringify(r); if (s === was) return; var first = !was; was = s;
          var now = key(r.off) !== key(OFF.filter(function (k) { return k !== 'qna' || r.off.indexOf(k) >= 0; })) || key(r.on) !== key(ON), c = d.querySelector('.mb-c'), top = [d.scrollTop, c.scrollTop];
          box.innerHTML = (now || !first ? '<p class="pg-w" role="status">권한이 바뀌었습니다. 아래는 지금 권한입니다.' + (now ? ' <button type="button" data-re>화면에도 적용하기</button>' : '') + '</p>' : '') + guide(r); d.scrollTop = top[0]; c.scrollTop = top[1];
          if (pow !== key(r.pow)) { pow = key(r.pow); document.dispatchEvent(new CustomEvent('nlrc-pow', { detail: r.pow })); }      // 관리자 창의 메뉴와 승인 알림도 지금 권한을 따릅니다
        });
      }).catch(function (e) { if (!was) box.innerHTML = '<p class="pg-me" role="alert">' + esc(/알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 볼 수 있습니다.' : e.message) + '</p>'; }).then(function () { busy = false; });
    }
    box.addEventListener('click', function (e) { if (e.target.closest('[data-re]')) location.reload(); });
    var see = function () { if (!document.hidden) load(); }, t = setInterval(function () { if (d.isConnected && d.open) see(); else end(); }, 20000), end = function () { clearInterval(t); document.removeEventListener('visibilitychange', see); };
    document.addEventListener('visibilitychange', see); d.addEventListener('close', end);
    return load();
  }
  window.NLRC_PERM = { mine: mine, old: old, set: set, ok: ok, on: function (k) { return ON.indexOf(k) >= 0; }, deny: deny, mount: mount, keys: function () { return TABS.reduce(function (a, t) { return a.concat(t[0], t[3].map(function (f) { return f[0]; })); }, []); } };
})();
