// 회원별 기능 권한: 탭과 탭 안의 기능을 관리자가 막으면 그 회원의 화면에서 숨깁니다. laws.js, member.js 보다 먼저 불러야 합니다.
// 정하지 않은 회원은 모두 쓸 수 있습니다(지금까지와 같음). 정한 값은 구글 쪽(tools/member/Perm.gs)에 있고 로그인할 때 함께 받습니다.
// lv: 'g' 는 구글 쪽에서도 막는 탭, 's' 는 자료가 공개 저장소에 있거나 저장소가 따로라 화면에서만 숨기는 탭, 'p' 는 화면에서 숨기고 자료는 따로 둔 비밀번호가 막는 탭
(function () {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // [탭, 이름, lv, [[기능, 이름, 숨길 곳], …]]. 기능 이름은 Perm.gs 의 PM_KEYS 와 같아야 합니다(opinion.see, opinion.dl 은 의견서 권한 시트에 저장)
  var send = function (m, q) { return [m + '.send', '메신저로 공유', q || '[data-send=' + m + ']']; };
  var LIST = [
    ['내부관리', [
      ['leave', '휴가 등 신청', 'g', []],
      ['outing', '업무 일정', 'g', [['outing.add', '일정 등록·수정·삭제', '#ofOut,#officeWrap [data-of=outdel]']]],
      ['work', '업무 현황', 'g', [['work.add', '업무 등록·수정·삭제', '#wkRoot [data-wk=new],#wkRoot [data-wk=xl],#wkRoot [data-wk=edit],#wkRoot [data-wk=del]'], ['work.co', '회원사 관리 보기', '.wk-tab [data-k=co]'], ['work.coedit', '회원사 수정', '#wkRoot [data-co],#wkRoot .co-g']]],
      ['approve', '결재/승인', 'g', []],
      ['chat', '메신저', 'g', [['chat.room', '단체방 만들기·초대', '#officeWrap [data-ch=new],#officeWrap [data-ch=invite]'], ['chat.file', '파일 보내기', '#officeWrap [data-ch=file]']]]]],
    ['업무관리', [
      ['interp', '행정해석', 's', [send('interp', '[data-send=interp],[data-send^=prec-]')]],
      ['case', '노동위원회 판정례', 's', [['case.gen', '의견서 문장 만들기', '.opbox'], send('case')]],
      ['guide', '지침/매뉴얼', 's', [['guide.dl', '공유 자료 원본 내려받기', '#guideWrap [data-act=file]'], send('guide')]],
      ['law', '노동관계법령', 's', [send('law')]],
      ['share', '업무자료 공유', 's', [['share.up', '자료 올리기', '#shUp,#shForm'], ['share.dl', '내려받기', '#shareWrap [data-act=get],#interpWrap [data-act=file]'], send('share')]],
      ['forms', '회원사 각종 서식 및 규정', 'p', [['forms.up', '회원사 규정 올리기', '#ruleWrap'], send('forms', '[data-send=forms],[data-send=pub]')]],
      ['opinion', '법인 의견서', 'g', [['opinion.add', '올리기', '#opUp,#opForm'], ['opinion.see', '검색·본문 보기', ''], ['opinion.dl', '다운로드', ''], ['opinion.point', '업로드 실적으로 읽기·다운로드, 요청', '#opDlg [data-act=use],#opDlg [data-act=ask],#opDlg [data-act=read]']]],
      ['qna', '질문/답변', 'g', [['qna.ask', '질문하기', '#qnAsk'], ['qna.com', '댓글 달기', '#qnCom']]],
      ['bully', '직장내 괴롭힘 판례', 'p', []]]],
    ['편의기능', [
      ['rules', '취업규칙 검토', 's', [['rules.dl', '검토결과 내려받기', '[data-act=pdf],[data-act=docx]'], send('rules')]],
      ['issue', '최근 노동이슈', 's', [send('issue')]]]],
    // 관리자는 처음부터 켜져 있고, 그 밖의 회원(팀장, 선임팀장 포함)은 여기서 켜야 됩니다
    ['관리자 권한', [
      ['mgr', '관리자 창', 'g', [['mgr.note', '공지사항 등록', ''], ['mgr.title', '직책 지정', ''], ['mgr.ask', '의견서 열람 승인', ''], ['mgr.line', '결재권자 설정', ''], ['mgr.rate', '의견서 열람 기준', '']]]]]
  ];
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

  /* ---------- 시스템 관리: 개인별 권한(시스템 관리 창, member.js 가 부름) ---------- */
  var LV = { g: ['서버에서 차단', '끄면 구글 저장소가 요청을 거절합니다.'], s: ['화면에서만 숨김', '끄면 화면에서 사라집니다. 자료 자체를 막지는 못합니다.'], p: ['비밀번호 별도', '끄면 화면에서 사라집니다. 켜도 관리자 비밀번호가 있어야 자료가 열립니다.'] };
  var GSAY = { '일반': '본인 업무만', '팀장': '본인과 같은 팀 일반 회원의 업무를 보고 수정', '파트너보': '모두 보기, 수정은 본인 것만', '준파트너': '모두 보기, 수정은 본인 것만', '파트너': '모두 보기, 수정은 본인 것만' };
  var GO = '';                                                  // 직책 지정의 「권한 조정」에서 넘어온 회원
  document.addEventListener('nlrc-perm-go', function (e) { GO = e.detail; });
  function mount(el, api) {
    var D = null, B = {}, E = {}, cur = GO, busy = false, $ = function (s) { return el.querySelector(s); };
    el.setAttribute('data-private', ''); el.innerHTML = '<h4>개인별 권한</h4><div class="st-err" role="status">불러오는 중입니다.</div>';
    function why(e) { return /알 수 없는 요청/.test(e.message) ? '구글 코드를 새 버전으로 배포하면 개인별 권한을 정할 수 있습니다. 그때까지는 전에 정한 권한이 그대로 쓰입니다.' : e.message; }
    function take(d) {
      D = d; B = {};
      // 괴롭힘 판례 탭은 정해 둔 아이디에게만 켜져 있는 것이 처음 상태입니다(bully.js)
      return Promise.all(D.members.map(function (x) { return window.NLRC_BULLY && x.bully === undefined ? window.NLRC_BULLY.mine(x.id).then(function (y) { x.bully = y; }) : 0; })).then(function () {
        D.members.forEach(function (x) {
          var v = B[x.no] = { grade: x.grade, team: x.grade ? x.wteam : x.team };
          TABS.forEach(function (t) { [t].concat(t[3]).forEach(function (f) { var k = f[0]; v[k] = k === 'opinion.see' ? x.see : k === 'opinion.dl' ? x.dl : x.off.indexOf(k) >= 0 ? false : x.on.indexOf(k) >= 0 || first(x, k); }); });
        });
      });
    }
    function first(x, k) { return k === 'bully' ? !!x.bully : k === 'mgr.rate' ? false : /^mgr/.test(k) ? !!x.badge : true; }      // 정하지 않았을 때의 상태
    function val(no) { return E[no] || B[no]; }
    function dirty(no) { return !!E[no] && JSON.stringify(E[no]) !== JSON.stringify(B[no]); }
    function who(no) { return D.members.filter(function (x) { return x.no === no; })[0]; }
    // 처음 상태보다 막힌 것의 수(의견서 검색·다운로드와 괴롭힘 판례는 처음부터 꺼져 있어 세지 않음)
    function cut(x) { var v = val(x.no), n = 0; TABS.forEach(function (t) { if (t[0] === 'bully' || (t[0] === 'mgr' && !x.badge)) return; if (!v[t[0]]) n++; else t[3].forEach(function (f) { if (!v[f[0]] && !/^opinion\.(see|dl)$|^mgr\.rate$/.test(f[0])) n++; }); }); return n; }
    function list() {
      var q = $('.pm-q').value.replace(/\s/g, '').toLowerCase();
      $('.pm-l').innerHTML = D.members.filter(function (x) { return (x.name + x.id + x.team).replace(/\s/g, '').toLowerCase().indexOf(q) >= 0; }).map(function (x) {
        var n = cut(x); return '<button type="button" data-no="' + esc(x.no) + '" aria-pressed="' + (x.no === cur) + '"><b>' + esc(x.name) + '</b> <small>' + esc(x.id) + (x.st === '정상' ? '' : ', ' + esc(x.st)) + '</small><small>' + esc([x.team, x.role].filter(Boolean).join(', ') || '-') + '</small>' + (dirty(x.no) ? '<i class="w">저장 전</i>' : n ? '<i>제한 ' + n + '</i>' : '') + '</button>';
      }).join('') || '<p class="st-note">맞는 회원이 없습니다.</p>';
    }
    function box(k, t, on, dis, cls) { return '<label class="' + (cls || '') + '"><input type="checkbox" data-k="' + k + '"' + (on ? ' checked' : '') + (dis ? ' disabled' : '') + '><span>' + t + '</span></label>'; }
    function paint() {
      var x = who(cur), v = val(cur); if (!x) { $('.pm-m').innerHTML = '<p class="st-note">회원을 선택하세요.</p>'; return; }
      var top = $('.pm-b') ? $('.pm-b').scrollTop : 0;
      $('.pm-m').innerHTML = '<div class="pm-h"><div><b>' + esc(x.name) + '</b> <small>' + esc([x.id, x.team, x.role].filter(Boolean).join(', ')) + '</small></div><select class="pm-cp" aria-label="다른 회원의 설정 불러오기"><option value="">다른 회원의 설정 불러오기</option>' + D.members.filter(function (y) { return y.no !== cur; }).map(function (y) { return '<option value="' + esc(y.no) + '">' + esc(y.name) + ' (' + esc(y.id) + ')</option>'; }).join('') + '</select></div><div class="pm-b">' +
        LIST.map(function (g) {
          return '<h5>' + g[0] + '</h5>' + g[1].map(function (t) {
            var on = v[t[0]], more = '';
            if (t[0] === 'work') more = '<div class="pm-w"><label>조회 범위 <select data-g>' + (x.grade ? '' : '<option value="">일반(정하지 않음)</option>') + D.grades.map(function (n) { return '<option' + (n === v.grade ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label><label>팀 <input data-t maxlength="40" value="' + esc(v.team) + '"' + (v.grade ? '' : ' disabled') + '></label><small>' + esc(GSAY[v.grade || '일반'] || '') + '</small></div>';
            if (t[0] === 'approve' && x.line) more = '<div class="pm-n">결재라인에 있는 회원입니다. 끄면 이 회원 차례에서 결재가 멈춥니다.</div>';
            return '<div class="pm-t' + (on ? '' : ' off') + '"><div class="pm-a">' + box(t[0], t[1], on, false, 'pm-s') + '<em class="' + t[2] + '" title="' + LV[t[2]][1] + '">' + LV[t[2]][0] + '</em></div><div class="pm-f">' + t[3].map(function (f) { return box(f[0], f[1], v[f[0]], !on || (f[0] === 'work.coedit' && !v['work.co'])); }).join('') + more + '</div></div>';
          }).join('');
        }).join('') + '</div><div class="pm-e"><span class="st-err" role="status"></span><button type="button" data-p="undo">되돌리기</button><button type="button" class="primary" data-p="save">저장</button></div>';
      $('.pm-b').scrollTop = top; bar();
    }
    function bar() { var d = dirty(cur); el.querySelectorAll('[data-p]').forEach(function (b) { b.disabled = busy || !d; }); }
    function edit(f) { if (!E[cur]) E[cur] = JSON.parse(JSON.stringify(B[cur])); f(E[cur]); }
    function say(t) { var m = $('.pm-e .st-err'); if (m) m.textContent = t; }
    function frame() {
      el.innerHTML = '<h4>개인별 권한</h4><div class="st-sum">회원을 고르고 체크를 바꾼 뒤 저장합니다. 정하지 않은 회원은 지금까지와 똑같이 쓰고, 바꾼 권한은 그 회원이 화면을 새로 열 때부터 모두 적용됩니다.</div>' +
        '<div class="pm"><div class="pm-side"><input type="search" class="pm-q" placeholder="이름, 아이디, 팀 찾기" aria-label="회원 찾기"><div class="pm-l"></div></div><div class="pm-m"></div></div>' +
        '<ul class="pm-lv">' + Object.keys(LV).map(function (k) { return '<li><em class="' + k + '">' + LV[k][0] + '</em> ' + LV[k][1] + '</li>'; }).join('') + '</ul>';
      if (!who(cur)) cur = D.members.length ? D.members[0].no : '';
      list(); paint(); if (GO) { var b = $('.pm-b'), h = b && b.querySelector('[data-k=mgr]'); if (h) b.scrollTop = h.closest('.pm-t').offsetTop - b.offsetTop - 30; GO = ''; }
    }
    function save() {
      var no = cur, x = who(no), v = E[no], off = [], on = []; if (!v || busy) return;
      TABS.forEach(function (t) { [t].concat(t[3]).forEach(function (f) { var k = f[0], def = first(x, k); if (/^opinion\.(see|dl)$/.test(k)) return; if (!v[k] && def) off.push(k); else if (v[k] && !def) on.push(k); }); });
      busy = true; bar(); el.querySelectorAll('.pm-m input,.pm-m select').forEach(function (i) { i.disabled = true; }); say('저장하는 중입니다.');
      api({ act: 'adminPermSave', no: no, off: off, on: on, see: v['opinion.see'], dl: v['opinion.dl'], grade: v.grade, wteam: v.team }).then(function (d) {
        d.members.forEach(function (m) { var o = who(m.no); if (o) m.bully = o.bully; });
        return take(d).then(function () { delete E[no]; return ''; });
      }).catch(function (e) { return why(e); }).then(function (bad) { busy = false; if (!el.isConnected) return; list(); paint(); say(bad || x.name + ' 님의 권한을 저장했습니다.'); });
    }
    el.oninput = function (e) {
      if (e.target.matches('.pm-q')) return list();
      if (e.target.matches('[data-t]')) { var s = e.target.value; edit(function (v) { v.team = s; }); bar(); list(); }
    };
    el.onchange = function (e) {
      var t = e.target, k = t.dataset.k; if (busy) return;
      if (t.matches('.pm-cp')) { if (!t.value) return; var from = val(t.value), n = who(t.value).name; edit(function (v) { Object.keys(from).forEach(function (f) { if (f !== 'grade' && f !== 'team' && f !== 'bully' && !/^mgr/.test(f)) v[f] = from[f]; }); }); list(); paint(); return say(n + ' 님의 설정을 불러왔습니다. 업무 조회 범위, 팀, 괴롭힘 판례, 관리자 권한은 그대로입니다. 저장해야 적용됩니다.'); }
      if (t.matches('[data-g]')) { var g = t.value; edit(function (v) { v.grade = g; }); }
      else if (k) edit(function (v) { v[k] = t.checked; if (k === 'mgr' && t.checked && !who(cur).badge) Object.keys(v).forEach(function (f) { if (/^mgr\./.test(f) && f !== 'mgr.rate') v[f] = true; }); if (k === 'opinion.dl' && t.checked) v['opinion.see'] = true; if (k === 'opinion.see' && !t.checked) v['opinion.dl'] = false; });   // 다운로드에는 검색이 필요합니다
      else return;
      list(); paint(); var f = k && $('.pm-m [data-k="' + k + '"]'); if (f) f.focus();
    };
    el.onclick = function (e) {
      var b = e.target.closest('button'); if (!b || busy) return;
      if (b.dataset.no) { cur = b.dataset.no; list(); paint(); $('.pm-b').scrollTop = 0; }
      else if (b.dataset.p === 'undo') { delete E[cur]; list(); paint(); }
      else if (b.dataset.p === 'save') save();
    };
    api({ act: 'adminPerm' }).then(take).then(function () { if (el.isConnected) frame(); }, function (e) { el.innerHTML = '<h4>개인별 권한</h4><div class="st-err" role="status">' + esc(why(e)) + '</div>'; });
  }
  window.NLRC_PERM = { set: set, ok: ok, on: function (k) { return ON.indexOf(k) >= 0; }, deny: deny, mount: mount, keys: function () { return TABS.reduce(function (a, t) { return a.concat(t[0], t[3].map(function (f) { return f[0]; })); }, []); } };
})();
