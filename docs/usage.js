/* 이용 기록: 누가·언제·얼마나 접속했는지, 무엇을 검색했는지
 *
 * 기록은 노무사님 구글 계정의 비공개 구글 시트(Apps Script 웹 앱)에 쌓습니다.
 * 저장소 코드와 설정 방법: tools/usage-log/ (Code.gs, README.md)
 * LOG_URL이 비어 있으면 시트로는 아무것도 보내지 않습니다.
 *
 * 그와 별개로, 탭별 이용 시간·열어 본 횟수·검색 수·앱 이용 횟수는 숫자만 공개 카운터(Abacus)에 더합니다
 * (stats.js와 같은 이름공간). 검색어 내용이나 방문자 번호는 카운터로 보내지 않습니다.
 *
 * 보내는 것: 브라우저별 익명 방문자 번호, 이름(잠금 화면에서 적은 경우), 기기 종류(PC·모바일, 운영체제, 브라우저),
 *           접속 시작·마지막 확인 시각, 이용한 탭, 검색어, 필터 선택, 열어 본 법령.
 * 보내지 않는 것: IP 주소, 사건 데이터 비밀번호, 화면 내용.
 */
(function(){
  'use strict';
  // ▼ Apps Script 웹 앱 주소(https://script.google.com/macros/s/.../exec)
  var LOG_URL = 'https://script.google.com/macros/s/AKfycbyfpAsVRuN3BjxyLVQ8dA1cxFkvD4I_XOHdvUFOjYkM3yUqPSsHF1ekTrVgg5gEGcGI/exec';
  // ▼ 잠금 화면 이름 입력칸: 'optional'(선택), 'required'(필수), 'off'(없음)
  var NAME_MODE = 'off';

  var PING_MS = 60000, FLUSH_MS = 15000;
  var ABACUS = 'https://abacus.jasoncameron.dev', NS = 'bullycome-nlrc-case-search';
  var TICK_SEC = 15, IDLE_MS = 5 * 60 * 1000;   // 5분 넘게 아무 조작이 없으면 이용 시간에 넣지 않음
  var VID_KEY = 'nlrcVid', NAME_KEY = 'nlrcName';

  function rand(n){ var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function(b){ return ('0'+b.toString(16)).slice(-2); }).join('').toUpperCase(); }
  function ls(k, v){ try{ if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k, v); }catch(e){ return null; } }

  var vid = ls(VID_KEY); if(!vid || !/^[0-9A-F]{6}$/.test(vid)){ vid = rand(3); ls(VID_KEY, vid); }
  var sid = rand(8);
  var name = (ls(NAME_KEY) || '').slice(0, 30);
  var row = 0, started = false, unlocked = false, queue = [], tab = '';
  var tabTime = {};   // 이 접속에서 탭별로 쓴 시간(초). 키는 탭 이름

  function device(){
    var u = navigator.userAgent, os = 'PC', br = '기타';
    if(/iPad|Tablet/i.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) os = '태블릿';
    else if(/Android/i.test(u)) os = /Mobile/i.test(u) ? '안드로이드 폰' : '안드로이드 태블릿';
    else if(/iPhone/i.test(u)) os = '아이폰';
    else if(/Windows/i.test(u)) os = 'Windows PC';
    else if(/Macintosh/i.test(u)) os = 'Mac';
    if(/Whale/i.test(u)) br = '웨일'; else if(/SamsungBrowser/i.test(u)) br = '삼성 인터넷';
    else if(/Edg\//.test(u)) br = '엣지'; else if(/KAKAOTALK/i.test(u)) br = '카카오톡';
    else if(/Firefox|FxiOS/.test(u)) br = '파이어폭스'; else if(/Chrome|CriOS/.test(u)) br = '크롬';
    else if(/Safari/.test(u)) br = '사파리';
    return os + ' · ' + br;
  }
  var dev = device();

  /* ---------- 공개 카운터(숫자만) ---------- */
  function kst(ms){ return new Date((ms == null ? Date.now() : ms) + 9 * 3600 * 1000); }
  function dayKey(){ return kst().toISOString().slice(0, 10); }
  function weekStart(){ var d = kst(), wd = (d.getUTCDay() + 6) % 7; return new Date(d.getTime() - wd * 86400000).toISOString().slice(0, 10); }
  function hit(key, keep){ try{ fetch(ABACUS + '/hit/' + NS + '/' + key, { cache:'no-store', keepalive:!!keep }).catch(function(){}); }catch(e){} }
  // 오늘·이번 주·전체 세 칸에 한 번씩 더합니다. 예: tm-law → tm-law-d-2026-12-22, tm-law-w-2026-12-21, tm-law-all
  function count(prefix, keep){ hit(prefix + '-d-' + dayKey(), keep); hit(prefix + '-w-' + weekStart(), keep); hit(prefix + '-all', keep); }

  // 순 이용자: 비밀번호를 넣고 들어온 브라우저를 하루·이번 주·전체마다 한 번만 셈(ul-d-날짜, ul-w-월요일, ul-all)
  function countUser(){
    var m = {}; try{ m = JSON.parse(ls('nlrcUseMark') || '{}') || {}; }catch(e){}
    var d = dayKey(), w = weekStart();
    if(m.d !== d){ hit('ul-d-' + d); m.d = d; }
    if(m.w !== w){ hit('ul-w-' + w); m.w = w; }
    if(!m.t){ hit('ul-all'); m.t = 1; }
    ls('nlrcUseMark', JSON.stringify(m));
  }

  function curMode(){
    var on = document.querySelector('#sideNav .sn-item.on');
    if(on && on.dataset.mode) return on.dataset.mode.replace(/[^a-z]/g, '').slice(0, 12) || 'case';
    var h = location.hash;
    return /^#law/.test(h) ? 'law' : /^#issue/.test(h) ? 'issue' : 'case';
  }

  function curTab(){
    var on = document.querySelector('#sideNav .sn-item.on');
    var t = on ? (on.textContent || '').replace(/\s+/g, ' ').trim() : '';
    // 시트는 탭 이름을 ", "로 이어 적으므로 이름 안의 쉼표는 가운뎃점으로 바꿔 보냅니다(행정해석·판례 검색).
    if(t) return t.replace(/,\s*/g, '·').slice(0, 20);
    var h = location.hash;
    return /^#law/.test(h) ? '노동관계법령' : /^#issue/.test(h) ? '최근 노동이슈' : '노동위원회 판정례';
  }

  /* ---------- 보내기 ---------- */
  function payload(t){ var p = { t:t, sid:sid, vid:vid, name:name, dev:dev, tab:tab, unlocked:unlocked, row:row, tt:tabTime, ev:queue.splice(0, 50) }; return JSON.stringify(p); }
  function post(t){
    if(!LOG_URL) return Promise.resolve(null);
    // text/plain이면 브라우저가 사전 확인(preflight) 없이 바로 보냅니다(Apps Script 웹 앱이 받는 방식).
    return fetch(LOG_URL, { method:'POST', body:payload(t), headers:{ 'Content-Type':'text/plain;charset=utf-8' }, redirect:'follow' })
      .then(function(r){ return r.json(); }).catch(function(){ return null; });
  }
  function startLog(){
    if(started || !LOG_URL) return; started = true;
    tab = curTab();
    post('start').then(function(j){ if(j && j.row) row = j.row; });
    setInterval(function(){ tab = curTab(); post('ping'); }, PING_MS);
    setInterval(function(){ if(queue.length && row) post('ping'); }, FLUSH_MS);
    window.addEventListener('pagehide', function(){
      if(navigator.sendBeacon) navigator.sendBeacon(LOG_URL, new Blob([payload('end')], { type:'text/plain;charset=utf-8' }));
    });
  }

  function log(k, v){
    if(!LOG_URL) return;
    v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 200);
    queue.push({ at:new Date().toISOString(), k:k, v:v, tab:curTab() });
    if(queue.length > 200) queue.splice(0, queue.length - 200);
  }

  /* ---------- 이용 내역 수집 ---------- */
  var SEARCH = { q:'검색-사례', lwQ:'검색-법령', gdQ:'검색-자료', shQ:'검색-공유' };
  var SMODE = { q:'case', lwQ:'law', gdQ:'guide', ipQ:'interp', shQ:'share' };
  var lastTerm = {}, timers = {}, pendingCount = {};
  // 검색 수는 20초 동안 이어서 고치지 않은 검색어만 셉니다(타이핑 중간 글자를 따로 세지 않도록).
  function scheduleCount(id, cont){
    if(pendingCount[id]){
      clearTimeout(pendingCount[id]);
      if(!cont) count('sr-' + SMODE[id]);   // 앞 검색어를 이어 고친 게 아니면 앞 것은 바로 셈
    }
    pendingCount[id] = setTimeout(function(){ delete pendingCount[id]; count('sr-' + SMODE[id]); }, 20000);
  }
  function flushCounts(){ Object.keys(pendingCount).forEach(function(id){ clearTimeout(pendingCount[id]); delete pendingCount[id]; count('sr-' + SMODE[id], true); }); }
  function noteSearch(id, now){
    var el = document.getElementById(id); if(!el) return;
    var v = (el.value || '').replace(/\s+/g, ' ').trim();
    if(v.length < 2) return;
    var last = lastTerm[id];
    if(last && last.v === v) return;
    // 이어서 타이핑한 것(앞 검색어를 늘린 것)이면 아직 보내지 않은 앞 기록을 바꿉니다.
    var cont = !!(last && Date.now() - last.t < 30000 && (v.indexOf(last.v) === 0 || last.v.indexOf(v) === 0));
    if(unlocked) scheduleCount(id, cont);
    if(cont){
      for(var i = queue.length - 1; i >= 0; i--){ if(queue[i] === last.ev){ queue.splice(i, 1); break; } }
    }
    log(SEARCH[id], v);
    lastTerm[id] = { v:v, t:Date.now(), ev:queue[queue.length - 1] };
  }
  document.addEventListener('input', function(e){
    var id = e.target && e.target.id; if(!SEARCH[id]) return;
    clearTimeout(timers[id]); timers[id] = setTimeout(function(){ noteSearch(id); }, 2000);
  }, true);
  document.addEventListener('keydown', function(e){
    var id = e.target && e.target.id; if(!SEARCH[id] || e.key !== 'Enter') return;
    clearTimeout(timers[id]); noteSearch(id);
  }, true);

  document.addEventListener('change', function(e){
    var t = e.target; if(!t || t.tagName !== 'SELECT' || !unlocked) return;
    var o = t.options[t.selectedIndex]; if(!o) return;
    var lab = t.getAttribute('aria-label') || t.title || t.id;
    log('필터', lab + ': ' + (o.textContent || o.value));
  }, true);

  document.addEventListener('click', function(e){
    if(!unlocked) return;
    var nav = e.target.closest && e.target.closest('#sideNav .sn-item');
    if(nav){ setTimeout(function(){ var t = curTab(); if(t !== tab){ tab = t; log('탭', t); count('vi-' + curMode()); } }, 50); return; }
    var b = e.target.closest && e.target.closest('button, .tab');
    if(!b) return;
    if(b.id === 'genOp') log('기능', '의견서 문장 만들기');
    else if(b.id === 'copyOp') log('기능', '의견서 문장 복사');
    else if(b.classList.contains('tab') && b.closest('#tabs, #chips, #hchips')) log('분류', (b.firstChild && b.firstChild.textContent || b.textContent).trim());
  }, true);

  var LAWS = null;
  function lawName(id){
    if(!LAWS) LAWS = fetch('laws/index.json').then(function(r){ return r.json(); }).then(function(j){
      var m = {}; (j.laws || []).forEach(function(x){ m[x.id] = x.name; }); return m;
    }).catch(function(){ LAWS = null; return {}; });
    return LAWS.then(function(m){ return m[id] || id; });
  }
  var lastHash = '';
  function watchHash(){
    var h = location.hash;
    if(h === lastHash) return; lastHash = h;
    if(!unlocked) return;
    var m = /^#law=([0-9A-Z]+)(?:&a=(\d+)-(\d+))?/.exec(h);
    if(m){
      var art = m[2] ? ' 제' + m[2] + '조' + (m[3] !== '0' ? '의' + m[3] : '') : '';
      lawName(m[1]).then(function(n){ log('법령 열람', n + art); });
    }
  }
  setInterval(watchHash, 2000);

  /* ---------- 잠금 화면: 이름 입력칸 ---------- */
  function addNameField(){
    var form = document.getElementById('lockForm'), pw = document.getElementById('pw');
    if(!form || !pw || NAME_MODE === 'off' || !LOG_URL) return;
    var inp = document.createElement('input');
    inp.id = 'stName'; inp.type = 'text'; inp.maxLength = 30; inp.autocomplete = 'name';
    inp.placeholder = NAME_MODE === 'required' ? '이름' : '이름 (선택)';
    inp.value = name;
    inp.style.letterSpacing = '0';
    pw.parentNode.insertBefore(inp, pw);
    var note = document.createElement('div');
    note.style.cssText = 'font-size:11.5px;color:var(--muted,#6f706c);margin-top:10px;line-height:1.5';
    note.textContent = '이름(적은 경우)과 접속 시각, 이용 시간, 검색어 등 이용 기록이 관리자에게 저장됩니다.';
    form.appendChild(note);
    // 기존 잠금 해제 처리보다 먼저 이름을 저장합니다.
    document.addEventListener('submit', function(e){
      if(e.target !== form) return;
      var v = inp.value.replace(/\s+/g, ' ').trim().slice(0, 30);
      if(NAME_MODE === 'required' && !v){
        e.preventDefault(); e.stopImmediatePropagation();
        var err = document.getElementById('pwErr'); if(err) err.textContent = '이름을 적어 주세요.';
        inp.focus(); return;
      }
      if(v !== name){ name = v; ls(NAME_KEY, v); }
    }, true);
  }

  function watchUnlock(){
    var lock = document.getElementById('lock');
    var check = function(){
      var open = !lock || lock.style.display === 'none' || getComputedStyle(lock).display === 'none';
      if(open && !unlocked){
        unlocked = true; tab = curTab(); lastHash = '';
        log('잠금 해제', tab);
        count('un'); count('vi-' + curMode()); countUser();
        if(row) post('ping');
      }
      return open;
    };
    if(!check()){ var t = setInterval(function(){ if(check()) clearInterval(t); }, 1000); }
  }

  /* ---------- 관리자 화면(상세) ---------- */
  function el(tag, attrs, text){
    var e = document.createElement(tag);
    if(attrs) for(var k in attrs) e.setAttribute(k, attrs[k]);
    if(text != null) e.textContent = text;
    return e;
  }
  function hm(iso){ return iso ? iso.slice(5, 16).replace('-', '.').replace('T', ' ') : ''; }
  function dur(m){ m = Number(m) || 0; if(m < 1) return '1분 미만'; var h = Math.floor(m / 60), r = Math.round(m % 60); return h ? h + '시간 ' + r + '분' : r + '분'; }
  // 관리자가 정한 이름표(docs/names.json, 관리자 비밀번호로 암호화). 만드는 법: tools/usage-log/names.mjs
  var NAMES = {};
  function loadNames(pw){
    return fetch('names.json', { cache:'no-store' }).then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(j){
      var b = function(s){ return Uint8Array.from(atob(s), function(c){ return c.charCodeAt(0); }); };
      var enc = new TextEncoder();
      return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']).then(function(base){
        return crypto.subtle.deriveKey({ name:'PBKDF2', hash:'SHA-256', salt:b(j.salt), iterations:j.iter }, base, { name:'AES-GCM', length:256 }, false, ['decrypt']);
      }).then(function(k){ return crypto.subtle.decrypt({ name:'AES-GCM', iv:b(j.iv) }, k, b(j.data)); })
        .then(function(buf){ NAMES = JSON.parse(new TextDecoder().decode(buf)) || {}; });
    }).catch(function(){ NAMES = {}; });
  }
  // 시트가 숫자로만 된 번호(예: 026615)를 숫자로 바꿔 앞의 0이 빠지는 것을 되돌림
  function vidOf(v){ return typeof v === 'number' ? String(v).padStart(6, '0') : String(v || ''); }
  function who(x){
    x.vid = vidOf(x.vid);
    var n = x.vid && NAMES[x.vid];
    if(n) return n + ' (' + x.vid + ')';
    return x.name || ('방문자 ' + (x.vid || ''));
  }
  function whoLabel(s){   // 서버가 「방문자 72DF48」처럼 묶어 준 이름에 이름표를 붙임
    var m = /^방문자 ([0-9A-F]{1,6})$/.exec(s || '');
    if(m && m[1].length < 6){ m[1] = m[1].padStart(6, '0'); s = '방문자 ' + m[1]; }
    return m && NAMES[m[1]] ? NAMES[m[1]] + ' (' + m[1] + ')' : s;
  }
  function table(head, rows){
    var t = el('table', { 'class':'st-days st-wide' }), th = el('thead'), tr = el('tr');
    head.forEach(function(h){ tr.appendChild(el('th', null, h)); }); th.appendChild(tr); t.appendChild(th);
    var tb = el('tbody');
    if(!rows.length){ var r = el('tr'), c = el('td', { colspan:String(head.length) }, '기록이 없습니다.'); r.appendChild(c); tb.appendChild(r); }
    rows.forEach(function(cells){ var r = el('tr'); cells.forEach(function(c){ r.appendChild(el('td', null, c == null ? '' : String(c))); }); tb.appendChild(r); });
    t.appendChild(tb); return t;
  }

  function adminFetch(pw, days){
    return fetch(LOG_URL, { method:'POST', body:JSON.stringify({ t:'admin', pw:pw, days:days }), headers:{ 'Content-Type':'text/plain;charset=utf-8' }, redirect:'follow' })
      .then(function(r){ return r.json(); });
  }

  function mount(box, pw){
    var namesP = loadNames(pw);
    var wrap = el('div', { 'class':'st-detail' });
    if(!LOG_URL){
      wrap.appendChild(el('div', { 'class':'st-note' }, '누가 접속했는지와 검색어 기록은 아직 설정 전입니다(구글 시트 연결 필요).'));
      box.appendChild(wrap); return;
    }
    var bar = el('div', { 'class':'st-tabs' });
    var views = [['live','지금 접속 중'], ['sess','접속 기록'], ['people','사람별'], ['terms','검색어 순위'], ['recent','이용 내역']];
    var pane = el('div', { 'class':'st-pane' });
    var sel = el('select', { 'aria-label':'기간' });
    [[1,'최근 1일'],[7,'최근 7일'],[30,'최근 30일'],[90,'최근 90일'],[365,'최근 1년']].forEach(function(o){ var op = el('option', { value:String(o[0]) }, o[1]); if(o[0] === 30) op.selected = true; sel.appendChild(op); });
    var cur = 'live', data = null;
    views.forEach(function(v){
      var b = el('button', { type:'button', 'class':'st-tb' + (v[0] === cur ? ' on' : ''), 'data-v':v[0] }, v[1]);
      b.addEventListener('click', function(){ cur = v[0]; bar.querySelectorAll('.st-tb').forEach(function(x){ x.classList.toggle('on', x === b); }); draw(); });
      bar.appendChild(b);
    });
    bar.appendChild(sel);
    wrap.appendChild(el('h4', null, '누가·무엇을 이용했나'));
    wrap.appendChild(bar); wrap.appendChild(pane);
    box.appendChild(wrap);

    function draw(){
      pane.textContent = '';
      if(!data){ pane.appendChild(el('div', { 'class':'st-note' }, '불러오는 중입니다…')); return; }
      if(!data.ok){ pane.appendChild(el('div', { 'class':'st-err' }, data.error === 'auth' ? '구글 시트 쪽 관리자 비밀번호(Code.gs의 ADMIN_PASSWORD)가 이 비밀번호와 다릅니다.' : ('기록을 불러오지 못했습니다: ' + (data.error || '')))); return; }
      if(cur === 'live'){
        pane.appendChild(table(['누구', '기기', '접속 시작', '접속 시간', '보는 탭'],
          data.live.map(function(x){ return [who(x) + (x.unlocked ? '' : ' (잠금 화면)'), x.dev, hm(x.start), dur(x.mins), x.tab]; })));
        pane.appendChild(el('div', { 'class':'st-note' }, '최근 3분 안에 신호가 온 탭입니다. 한 사람이 탭을 여러 개 열면 여러 줄로 보입니다.'));
      } else if(cur === 'sess'){
        pane.appendChild(table(['누구', '접속 시작', '접속 시간', '기기', '탭별 이용 시간(분)'],
          data.sessions.map(function(x){ return [who(x) + (x.unlocked ? '' : ' (잠금 화면)'), hm(x.start), dur(x.mins), x.dev, x.tabTime || x.tabs]; })));
      } else if(cur === 'people'){
        pane.appendChild(table(['누구', '기기', '접속 횟수', '접속 시간 합계', '많이 쓴 탭', '마지막 접속'],
          data.people.map(function(x){ return [whoLabel(x.who), x.dev, x.visits, dur(x.mins), x.topTabs || '', hm(x.last)]; })));
        pane.appendChild(el('div', { 'class':'st-note' }, '이름을 적지 않은 사람은 브라우저별 익명 번호로 묶입니다. 같은 사람도 기기·브라우저가 다르면 따로 보입니다.'));
      } else if(cur === 'terms'){
        pane.appendChild(table(['검색어', '어디서', '횟수', '찾은 사람'],
          data.terms.map(function(x){ return [x.term, x.kind.replace('검색-', ''), x.n, x.people]; })));
      } else {
        pane.appendChild(table(['시각', '누구', '종류', '내용'],
          data.recent.map(function(x){ return [hm(x.at), who(x), x.k, x.v]; })));
      }
    }
    function load(){
      data = null; draw();
      Promise.all([adminFetch(pw, Number(sel.value)), namesP]).then(function(r){ return r[0]; }).then(function(j){ data = j || { ok:false }; draw(); }, function(e){ data = { ok:false, error:'연결 실패' }; draw(); });
    }
    sel.addEventListener('change', load);
    load();
    return { reload:load };
  }

  window.NLRC_USAGE = { mount:mount, enabled:!!LOG_URL };

  /* ---------- 탭별 이용 시간 ---------- */
  var lastAct = Date.now(), pend = {};
  ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'].forEach(function(ev){
    window.addEventListener(ev, function(){ lastAct = Date.now(); }, { passive:true, capture:true });
  });
  function tick(){
    if(!unlocked || document.hidden || Date.now() - lastAct > IDLE_MS) return;
    var m = curMode(), t = curTab();
    tabTime[t] = (tabTime[t] || 0) + TICK_SEC;
    pend[m] = (pend[m] || 0) + TICK_SEC;
    if(pend[m] >= 60){ pend[m] -= 60; count('tm-' + m); }   // 1분마다 그 탭 칸에 1을 더함(단위: 분)
  }
  setInterval(tick, TICK_SEC * 1000);
  window.addEventListener('pagehide', flushCounts);

  function init(){ addNameField(); watchUnlock(); startLog(); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
