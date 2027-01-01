/* 접속자 통계 + 오른쪽 아래 「시스템 코딩」 버튼
 *
 * 서버가 없는 정적 사이트라 무료 공개 카운터 API(Abacus, https://abacus.jasoncameron.dev)를 씁니다.
 *  - 방문자 수: 같은 브라우저는 하루·한 주·전체 기간마다 한 번만 셉니다(localStorage 표시).
 *  - 현재 접속자: 페이지를 열어 둔 탭이 2분 칸마다 한 번 신호를 보내고, 최근 칸의 값을 읽습니다.
 *  - 날짜·주는 한국 시간(KST) 기준, 주는 월요일 시작입니다.
 * 관리자 비밀번호는 코드에 그대로 두지 않고 PBKDF2(SHA-256) 값만 둡니다.
 * 다만 카운터 값 자체는 공개 API라서, 이 비밀번호는 화면을 가리는 용도일 뿐입니다.
 */
(function(){
  'use strict';
  var API = 'https://abacus.jasoncameron.dev';
  var NS = 'bullycome-nlrc-case-search';
  var SALT = 'nlrc-admin-v1', ITER = 150000;
  var HASH = '1c2f45a7309c427c49523b836fe16831cabc2fc9ae57eee0cdb3563ce5d82eb6';
  var LIVE_SEC = 120;           // 현재 접속자 집계 칸(초)
  var MARK = 'nlrcVisitMark';   // 이 브라우저에서 이미 센 기간

  /* ---------- 날짜(KST) ---------- */
  function kst(ms){ return new Date((ms==null?Date.now():ms) + 9*3600*1000); }
  function ymd(d){ return d.toISOString().slice(0,10); }
  function dayKey(ms){ return ymd(kst(ms)); }
  function weekStart(ms){ // 이번 주 월요일(KST) 날짜
    var d = kst(ms); var wd = (d.getUTCDay()+6)%7;
    return ymd(new Date(d.getTime() - wd*86400000));
  }
  function liveSlot(ms){ return Math.floor((ms==null?Date.now():ms)/1000/LIVE_SEC); }

  /* ---------- 카운터 호출 ---------- */
  function call(kind, key){
    return fetch(API+'/'+kind+'/'+NS+'/'+key, {cache:'no-store'}).then(function(r){
      if(r.status===404) return {value:0};
      if(!r.ok) throw new Error('HTTP '+r.status);
      return r.json();
    }).then(function(j){ return (j && typeof j.value==='number') ? j.value : 0; });
  }
  function hit(key){ return call('hit', key).catch(function(){ return null; }); }
  // 카운터 서버는 IP당 10초에 30번까지만 받으므로, 관리자 화면의 조회는 0.35초 간격으로 줄 세워 보냅니다.
  var Q = [], qBusy = false;
  function get(key){
    return new Promise(function(res, rej){ Q.push([key, res, rej]); if(!qBusy) pump(); });
  }
  function pump(){
    var job = Q.shift(); if(!job){ qBusy = false; return; }
    qBusy = true;
    call('get', job[0]).then(job[1], job[2]);
    setTimeout(pump, 350);
  }

  /* ---------- 방문 기록 ---------- */
  function loadMark(){ try{ return JSON.parse(localStorage.getItem(MARK)||'{}')||{}; }catch(e){ return {}; } }
  function saveMark(m){ try{ localStorage.setItem(MARK, JSON.stringify(m)); }catch(e){} }

  function countVisit(){
    var m = loadMark(), d = dayKey(), w = weekStart();
    var tasks = [hit('pv-total'), hit('pv-d-'+d)];          // 페이지 열람(새로고침 포함)
    if(m.d!==d){ tasks.push(hit('uv-d-'+d)); m.d=d; }        // 오늘 방문자
    if(m.w!==w){ tasks.push(hit('uv-w-'+w)); m.w=w; }        // 이번 주 방문자
    if(!m.t){ tasks.push(hit('uv-total')); m.t=1; }          // 전체 방문자
    saveMark(m);
    return Promise.all(tasks);
  }

  // 같은 탭에서 새로고침해도 한 칸에 한 번만 신호를 보냅니다(sessionStorage는 탭마다 따로).
  var lastSlot = -1;
  try{ lastSlot = +sessionStorage.getItem('nlrcLiveSlot') || -1; }catch(e){}
  function beat(){
    var s = liveSlot();
    if(s!==lastSlot){ lastSlot = s; try{ sessionStorage.setItem('nlrcLiveSlot', String(s)); }catch(e){} hit('live-'+s); }
  }

  /* ---------- 관리자 화면 ---------- */
  var css = ''+
  '#stAdminBtn{position:fixed;right:14px;bottom:14px;z-index:260;padding:6px 12px;border:1px solid var(--line,#e2e6df);background:rgba(255,255,255,.92);color:var(--muted,#6f706c);border-radius:999px;font:inherit;font-size:12px;cursor:pointer;box-shadow:0 1px 3px rgba(20,30,60,.08)}'+
  '#stAdminBtn:hover{color:var(--ink,#231f20);background:#fff}'+
  '.st-modal{position:fixed;inset:0;z-index:270;background:rgba(15,22,40,.45);display:none;align-items:center;justify-content:center;padding:16px}'+
  '.st-modal.on{display:flex}'+
  '.st-box{background:#fff;border-radius:14px;box-shadow:0 12px 40px rgba(15,22,40,.25);width:100%;max-width:420px;padding:20px 22px;position:relative}'+
  '.st-box h3{margin:0 0 12px;font-size:17px;font-weight:800}'+
  '.st-x{position:absolute;right:10px;top:8px;border:0;background:none;font-size:22px;line-height:1;padding:4px 8px;color:var(--muted,#6f706c);cursor:pointer}'+
  '.st-box input{width:100%;padding:10px 12px;border:1px solid var(--line,#e2e6df);border-radius:10px;font:inherit;font-size:15px;margin-bottom:10px;text-align:center;letter-spacing:2px}'+
  '.st-err{color:var(--red,#c62828);font-size:12.5px;min-height:18px}'+
  '.st-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:12px}'+
  '.st-tile{border:1px solid var(--line,#e2e6df);border-radius:10px;padding:10px 12px}'+
  '.st-tile .k{font-size:12px;color:var(--muted,#6f706c)}'+
  '.st-tile .v{font-size:24px;font-weight:800;line-height:1.3}'+
  '.st-tile.uniq{border-color:#b9d7c1}'+
  '.st-tile.live{border-color:var(--brand2,#24a042);background:var(--greenbg,#e6f4ec)}'+
  '.st-tile.live .v::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--brand2,#24a042);margin-right:7px;vertical-align:middle}'+
  '.st-box table.st-days{width:100%;min-width:0;border-collapse:collapse;font-size:12.5px;margin-bottom:10px}'+
  '.st-box .st-days th,.st-box .st-days td{padding:4px 6px;border:0;border-bottom:1px dotted var(--dot,#c4cac0);text-align:right;vertical-align:middle;position:static;background:none;cursor:default;font-size:12.5px;font-weight:400;color:inherit;white-space:nowrap}'+
  '.st-box .st-days tbody tr:nth-child(even) td{background:none}'+
  '.st-box .st-days th{color:var(--muted,#6f706c)}'+
  '.st-box .st-days td:first-child,.st-box .st-days th:first-child{text-align:left}'+
  '.st-note{font-size:11.5px;color:var(--muted,#6f706c);line-height:1.55}'+
  '.st-foot{display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:11.5px;color:var(--muted,#6f706c)}'+
  '.st-box.wide{max-width:900px}'+
  '.st-tabsec h4{margin:4px 0 8px;font-size:15px;font-weight:800}'+
  '.st-sum{font-size:12.5px;margin:-4px 0 10px;color:var(--ink,#231f20)}'+
  '.st-box{max-height:calc(100vh - 32px);overflow:auto}'+
  '.st-detail{border-top:1px solid var(--line,#e2e6df);margin-top:14px;padding-top:12px}'+
  '.st-detail h4{margin:0 0 8px;font-size:15px;font-weight:800}'+
  '.st-tabs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}'+
  '.st-tabs .st-tb{padding:5px 12px;border-radius:999px;font-size:12.5px}'+
  '.st-tabs .st-tb.on{background:var(--brand,#076324);border-color:var(--brand,#076324);color:#fff;font-weight:700}'+
  '.st-tabs select{margin-left:auto;padding:5px 8px;font-size:12.5px}'+
  '.st-pane{max-height:46vh;overflow:auto;border:1px solid var(--line,#e2e6df);border-radius:10px;padding:2px 8px;margin-bottom:6px}'+
  '.st-box .st-wide td,.st-box .st-wide th{text-align:left;white-space:normal}'+
  '.st-box .st-wide th{position:sticky;top:0;background:#fff}'+
  '.st-acl{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 2px;font-size:13px}'+
  '.st-aclask{flex-basis:100%;line-height:1.7}.st-aclask label{display:block;margin:2px 0 6px}'+
  '.st-box .st-acl button,.st-box .st-act button{padding:4px 11px;font-size:12.5px}'+
  '.st-box .st-act{white-space:nowrap}.st-act button+button{margin-left:4px}'+
  '.st-box input.st-nm{width:108px;padding:4px 7px;margin:0;font-size:12.5px;text-align:left;letter-spacing:0;border-radius:7px}'+
  '.st-box .st-acl input[type=checkbox]{width:auto;margin:0 4px 0 0;vertical-align:middle}'+
  '.st-box .st-days td.st-no{color:var(--red,#c62828);font-weight:700}.st-box .st-days td.st-wait{color:#a15c00;font-weight:700}'+
  '@media (max-width:900px){#stAdminBtn{bottom:70px}}';

  var modal, box, body, timer = null, unlocked = false, adminPw = '';

  function el(tag, attrs, text){
    var e = document.createElement(tag);
    if(attrs) for(var k in attrs) e.setAttribute(k, attrs[k]);
    if(text!=null) e.textContent = text;
    return e;
  }
  function fmt(n){ return (n==null) ? '–' : Number(n).toLocaleString('ko-KR'); }

  function build(){
    var st = el('style'); st.textContent = css; document.head.appendChild(st);
    var btn = el('button', {id:'stAdminBtn', type:'button', title:'시스템 코딩'}, '시스템 코딩');
    btn.addEventListener('click', open);
    modal = el('div', {'class':'st-modal', role:'dialog', 'aria-modal':'true', 'aria-label':'시스템 코딩'});
    box = el('div', {'class':'st-box'});
    var x = el('button', {'class':'st-x', type:'button', 'aria-label':'닫기'}, '×');
    x.addEventListener('click', close);
    body = el('div');
    box.appendChild(x); box.appendChild(body); modal.appendChild(box);
    modal.addEventListener('click', function(e){ if(e.target===modal) close(); });
    document.addEventListener('keydown', function(e){ if(e.key==='Escape' && modal.classList.contains('on')) close(); });
    document.body.appendChild(btn); document.body.appendChild(modal);
  }

  function open(){
    modal.classList.add('on');
    if(unlocked) showAdmin(); else showLogin();
  }
  function close(){
    modal.classList.remove('on');
    if(timer){ clearInterval(timer); timer = null; }
  }

  function showLogin(){
    box.classList.remove('wide', 'ad'); body.textContent = '';
    body.appendChild(el('h3', null, '시스템 코딩 확인'));
    var f = el('form');
    var inp = el('input', {type:'password', autocomplete:'current-password', placeholder:'비밀번호'});
    var err = el('div', {'class':'st-err'});
    var ok = el('button', {type:'submit', 'class':'primary', style:'width:100%'}, '확인');
    f.appendChild(inp); f.appendChild(err); f.appendChild(ok);
    f.addEventListener('submit', function(e){
      e.preventDefault(); err.textContent = '';
      ok.disabled = true;
      check(inp.value).then(function(good){
        ok.disabled = false;
        if(good){ unlocked = true; adminPw = inp.value; showAdmin(); }
        else { err.textContent = '비밀번호가 맞지 않습니다.'; inp.select(); }
      }, function(){
        ok.disabled = false; err.textContent = '이 브라우저에서는 확인할 수 없습니다(https 주소에서 열어 주세요).';
      });
    });
    body.appendChild(f);
    setTimeout(function(){ inp.focus(); }, 30);
  }

  // 관리자 전용 탭(interp.js)도 같은 확인을 씁니다. on(): 이 화면에서 관리자 확인을 마쳤는지
  window.NLRC_ADMIN = { check: function(pw){ return check(pw); }, on: function(){ return unlocked; } };
  function check(pw){
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']).then(function(k){
      return crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:enc.encode(SALT), iterations:ITER}, k, 256);
    }).then(function(bits){
      var h = Array.prototype.map.call(new Uint8Array(bits), function(b){ return ('0'+b.toString(16)).slice(-2); }).join('');
      return h===HASH;
    });
  }

  function tile(cls, k, id){
    var t = el('div', {'class':'st-tile'+(cls?' '+cls:'')});
    t.appendChild(el('div', {'class':'k'}, k));
    t.appendChild(el('div', {'class':'v', id:id}, '…'));
    return t;
  }

  // 시스템 코딩 창(전 이름: 시스템 관리): 왼쪽 메뉴에서 하나씩 골라 봅니다. 회원 쪽 세 화면은 회원 관리 비밀번호를 한 번 더 묻습니다(member.js)
  var sec = '', permGo = null;
  document.addEventListener('nlrc-perm-go', function(){ if(permGo) permGo(); });    // 직책 지정의 「권한 조정」
  function showAdmin(){
    var U = window.NLRC_USAGE, MB = window.NLRC_MEMBER, body0 = body;
    var S = [];
    if(MB) S.push(['', '회원'], ['members', '회원 관리', function(p){ MB.mount(p, 'members'); }], ['perm', '개인별 권한', function(p){ MB.mount(p, 'perm'); }], ['lines', '결재라인', function(p){ MB.mount(p, 'lines'); }]);
    var NW = window.NLRC_NEWS, mine = MB && MB.me();
    if(NW && mine && mine.news) S.push(['', '소식'], ['notes', '공지사항', NW.notes], ['titles', '직책 지정', NW.titles]);
    var PT = window.NLRC_POINT;
    if(PT && mine && mine.point) S.push(['', '의견서와 업로드 실적'], ['asks', '열람 승인', PT.asks], ['rates', '의견서 열람 기준', PT.rates], ['point', '업로드 실적', PT.admin]);
    S.push(['', '접속과 이용'], ['stats', '접속자 통계', showStats], ['use', '이용 기록', function(p){ p.appendChild(tabSection()); if(U) U.mount(p, adminPw, 'log'); loadTabs(); }]);
    if(U) S.push(['acl', '접속 차단·허용', function(p){ U.mount(p, adminPw, 'acl'); }]);
    box.classList.add('wide', 'ad'); body0.textContent = '';
    var nav = el('nav', {'class':'ad-n', 'aria-label':'시스템 코딩 메뉴'}); nav.appendChild(el('b', null, '시스템 코딩'));
    body0.appendChild(nav); var pane = null;
    function go(k){
      sec = k; if(timer){ clearInterval(timer); timer = null; }
      tabGen++; Q.length = 0;                                    // 앞 화면이 기다리던 통계 조회는 그만둡니다
      if(pane) pane.remove(); pane = el('div', {'class':'ad-p'}); body0.appendChild(pane);
      nav.querySelectorAll('button').forEach(function(b){ if(b.dataset.s === k) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
      S.filter(function(s){ return s[0] === k; })[0][2](pane);
    }
    S.forEach(function(s){
      if(!s[0]) return nav.appendChild(el('span', null, s[1]));
      var b = el('button', {type:'button', 'data-s':s[0]}, s[1]); b.addEventListener('click', function(){ go(s[0]); }); nav.appendChild(b);
    });
    permGo = function(){ go('perm'); };
    go(S.some(function(s){ return s[0] && s[0] === sec; }) ? sec : S[1][0]);
  }

  function showStats(body){
    body.appendChild(el('h4', null, '접속자 통계'));
    var g = el('div', {'class':'st-grid'});
    g.appendChild(tile('live', '현재 접속자', 'stLive'));
    g.appendChild(tile('uniq', '오늘 순 이용자', 'stUDay'));
    g.appendChild(tile('uniq', '이번 주 순 이용자', 'stUWeek'));
    g.appendChild(tile('uniq', '전체 순 이용자', 'stUTotal'));
    g.appendChild(tile('', '오늘 앱 이용 횟수', 'stUn'));
    g.appendChild(tile('', '오늘 방문 브라우저', 'stDay'));
    g.appendChild(tile('', '이번 주 방문 브라우저', 'stWeek'));
    g.appendChild(tile('', '전체 방문 브라우저', 'stTotal'));
    body.appendChild(g);
    var tb = el('table', {'class':'st-days'});
    var hr = el('tr'); ['날짜','순 이용자','앱 이용 횟수','방문 브라우저'].forEach(function(h){ hr.appendChild(el('th', null, h)); });
    var th = el('thead'); th.appendChild(hr); tb.appendChild(th);
    var tbd = el('tbody', {id:'stDays'}); tb.appendChild(tbd);
    body.appendChild(tb);
    body.appendChild(el('div', {'class':'st-note'},
      '순 이용자는 비밀번호를 넣고 들어온 사람을 기간(하루·이번 주·전체)마다 한 번만 센 수입니다(같은 사람이 여러 번 들어와도 1명, 2026. 12. 25.부터 집계). '+
      '다만 사람이 아니라 브라우저 단위라서, 한 사람이 PC와 휴대폰을 모두 쓰거나 브라우저 기록을 지우면 2명으로 셉니다. '+
      '방문 브라우저는 비밀번호를 넣지 않고 첫 화면만 연 경우와 카카오톡 등의 링크 미리보기까지 포함한 수입니다. '+
      '앱 이용 횟수는 비밀번호를 넣고 화면을 연 횟수입니다. 이용 시간은 화면을 보며 조작한 시간만 셉니다(다른 창에 가 있거나 5분 넘게 아무 조작이 없으면 빼고 1분 단위로 더함). '+
      '검색 수는 검색어를 입력하고 20초 동안 고치지 않은 것만 셉니다. 탭별 집계는 이 기능을 넣은 뒤부터 쌓입니다. '+
      '현재 접속자는 최근 1~2분 사이 이 페이지를 열어 두고 있던 탭 수입니다(관리자 본인 포함, 30초마다 갱신). 날짜는 한국 시간 기준입니다.'));
    var foot = el('div', {'class':'st-foot'});
    var when = el('span', {id:'stWhen'});
    var re = el('button', {type:'button'}, '새로고침');
    re.addEventListener('click', refresh);
    foot.appendChild(when); foot.appendChild(re);
    body.appendChild(foot);
    refresh();
    if(timer) clearInterval(timer);
    timer = setInterval(refreshLive, 30000);
  }

  /* ---------- 탭별 이용 ---------- */
  var TABS_FALLBACK = [['leave','휴가 등 신청 (준비중)'],['outing','업무 일정 (준비중)'],['work','업무 현황 (준비중)'],['approve','결재/승인 (준비중)'],['chat','메신저'],['interp','행정해석'],['case','노동위원회 판정례'],['guide','지침/매뉴얼'],['law','노동관계법령'],['share','업무자료 공유'],['forms','회원사 각종 서식 및 규정 (준비중)'],['opinion','법인 의견서'],['qna','질문/답변'],['rules','취업규칙 검토 시스템'],['issue','최근 노동이슈']];
  var NO_SEARCH = { issue:1 };
  var tabPeriod = 'd';
  function tabList(){
    var b = document.querySelectorAll('#sideNav .sn-item[data-mode]');
    if(!b.length) return TABS_FALLBACK;
    return Array.prototype.map.call(b, function(x){ return [x.dataset.mode, x.getAttribute('title') || x.textContent.trim()]; });
  }
  function suffix(p, now){ return p==='d' ? '-d-'+dayKey(now) : p==='w' ? '-w-'+weekStart(now) : '-all'; }
  function mins(m){ m = Number(m)||0; if(!m) return '0분'; var h = Math.floor(m/60), r = m%60; return h ? h+'시간 '+(r? r+'분' : '') : r+'분'; }
  function tabSection(){
    var w = el('div', {'class':'st-tabsec'});
    w.appendChild(el('h4', null, '탭별 이용'));
    var bar = el('div', {'class':'st-tabs'});
    [['d','오늘'],['w','이번 주'],['a','전체']].forEach(function(o){
      var b = el('button', {type:'button', 'class':'st-tb'+(o[0]===tabPeriod?' on':''), 'data-p':o[0]}, o[1]);
      b.addEventListener('click', function(){ tabPeriod = o[0]; bar.querySelectorAll('.st-tb').forEach(function(x){ x.classList.toggle('on', x===b); }); loadTabs(); });
      bar.appendChild(b);
    });
    w.appendChild(bar);
    var t = el('table', {'class':'st-days'});
    var hr = el('tr'); ['탭','이용 시간','열어 본 횟수','검색 수'].forEach(function(h){ hr.appendChild(el('th', null, h)); });
    var th = el('thead'); th.appendChild(hr); t.appendChild(th);
    t.appendChild(el('tbody', {id:'stTabs'}));
    w.appendChild(t);
    w.appendChild(el('div', {'class':'st-sum', id:'stTabSum'}));
    return w;
  }
  var tabGen = 0;
  function loadTabs(){
    var tbd = document.getElementById('stTabs'); if(!tbd) return;
    var gen = ++tabGen, now = Date.now(), sfx = suffix(tabPeriod, now), tabs = tabList();
    tbd.textContent = '';
    var tot = {tm:0, vi:0, sr:0}, jobs = [];
    tabs.forEach(function(t){
      var tr = el('tr'); tr.appendChild(el('td', null, t[1]));
      var c = {};
      ['tm','vi','sr'].forEach(function(k){ c[k] = el('td', null, (k==='sr' && NO_SEARCH[t[0]]) ? '–' : '…'); tr.appendChild(c[k]); });
      tbd.appendChild(tr);
      ['tm','vi','sr'].forEach(function(k){
        if(k==='sr' && NO_SEARCH[t[0]]) return;
        jobs.push(get(k+'-'+t[0]+sfx).then(function(v){ if(gen!==tabGen) return; tot[k]+=v; c[k].textContent = k==='tm' ? mins(v) : fmt(v); },
          function(){ c[k].textContent = '–'; }));
      });
    });
    var sum = document.getElementById('stTabSum'); if(sum) sum.textContent = '';
    var un = 0;
    jobs.push(get('un'+sfx).then(function(v){ un = v; }, function(){}));
    Promise.all(jobs).then(function(){
      if(gen!==tabGen || !sum) return;
      sum.textContent = '합계: 앱 이용 '+fmt(un)+'회 · 이용 시간 '+mins(tot.tm)+' · 탭 열기 '+fmt(tot.vi)+'회 · 검색 '+fmt(tot.sr)+'회';
    });
  }

  function setText(id, v){ var e = document.getElementById(id); if(e) e.textContent = v; }

  function refreshLive(){
    // 열린 탭은 20초마다 확인하므로, 새 칸이 시작되고 30초가 지나면 지금 칸만 봐도 모두 잡힙니다.
    // 그 전에는 지금 칸이 아직 덜 찼으니 바로 앞 칸을 봅니다.
    var now = Date.now(), s = liveSlot(now);
    var fresh = (now/1000 - s*LIVE_SEC) < 30;
    return get('live-'+(fresh ? s-1 : s)).then(function(v){
      setText('stLive', fmt(v));
    }, function(){ setText('stLive', '확인 실패'); });
  }

  function refresh(){
    var now = Date.now();
    setText('stWhen', '');
    refreshLive();
    get('uv-w-'+weekStart(now)).then(function(v){ setText('stWeek', fmt(v)); }, function(){ setText('stWeek', '확인 실패'); });
    get('uv-total').then(function(v){ setText('stTotal', fmt(v)); }, function(){ setText('stTotal', '확인 실패'); });
    get('ul-w-'+weekStart(now)).then(function(v){ setText('stUWeek', fmt(v)); }, function(){ setText('stUWeek', '확인 실패'); });
    get('ul-all').then(function(v){ setText('stUTotal', fmt(v)); }, function(){ setText('stUTotal', '확인 실패'); });
    var tbd = document.getElementById('stDays'); if(!tbd) return;
    tbd.textContent = '';
    var jobs = [];
    for(var i=0;i<7;i++){
      (function(d){
        var tr = el('tr');
        tr.appendChild(el('td', null, d.slice(5).replace('-','.')+(d===dayKey(now)?' (오늘)':'')));
        var u = el('td', null, '…'), b = el('td', null, '…'), a = el('td', null, '…');
        tr.appendChild(u); tr.appendChild(b); tr.appendChild(a); tbd.appendChild(tr);
        var today = (d===dayKey(now));
        jobs.push(get('ul-d-'+d).then(function(v){ u.textContent = fmt(v); if(today) setText('stUDay', fmt(v)); },
          function(){ u.textContent = '–'; if(today) setText('stUDay', '확인 실패'); }));
        jobs.push(get('uv-d-'+d).then(function(v){ a.textContent = fmt(v); if(today) setText('stDay', fmt(v)); },
          function(){ a.textContent = '–'; if(today) setText('stDay', '확인 실패'); }));
        jobs.push(get('un-d-'+d).then(function(v){ b.textContent = fmt(v); if(today) setText('stUn', fmt(v)); }, function(){ b.textContent = '–'; }));
      })(dayKey(now - i*86400000));
    }
    Promise.all(jobs).then(function(){
      var t = kst(); setText('stWhen', t.toISOString().slice(11,16)+' 기준');
    });
  }

  /* ---------- 시작 ---------- */
  function start(){
    build();
    countVisit();
    beat();
    setInterval(beat, 20000);
    document.addEventListener('visibilitychange', function(){ if(!document.hidden) beat(); });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
