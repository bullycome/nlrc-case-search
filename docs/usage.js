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
 * 접속 차단·허용: 관리자가 정한 상태를 이 브라우저의 방문자 번호로 구글 쪽에 물어, 막힌 브라우저면 안내 화면으로 덮습니다.
 *           승인제에서 이용자가 「승인 요청」을 누르면 적은 이름을 방문자 번호와 함께 보냅니다.
 * 로그인한 회원 이름: 「지금 접속 중」에 보이도록 잠시 두는 목록에만 보내고, 시트의 접속·검색 기록에는 적지 않습니다.
 * 보내지 않는 것: IP 주소, 사건 데이터 비밀번호, 화면 내용.
 */
(function(){
  'use strict';
  // ▼ Apps Script 웹 앱 주소(https://script.google.com/macros/s/.../exec)
  var LOG_URL = 'https://script.google.com/macros/s/AKfycbxoF0NDVC_3hEeECubqEw4rKefl0QzIK0WYr6wtGarLAYJVO4tmJnIbk1W1aVTeJ3Qg/exec';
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
    var t = on ? (on.getAttribute('title') || on.textContent || '').replace(/\s+/g, ' ').trim() : '';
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
      .then(function(r){ return r.json(); }).catch(function(){ return null; }).then(function(j){ liveName(); return j; });
  }
  // 로그인한 회원 이름은 「지금 접속 중」 목록에만 올립니다. row와 ev를 비워 보내므로 접속기록·이용기록 시트(검색어)에는 이름이 적히지 않습니다.
  function memberName(){ var m = window.NLRC_MEMBER && window.NLRC_MEMBER.me && window.NLRC_MEMBER.me(); return m && m.name ? String(m.name).slice(0, 30) : ''; }
  function liveName(){
    var n = memberName(); if(!n) return;
    send({ t:'ping', sid:sid, vid:vid, name:n, dev:dev, tab:curTab(), unlocked:unlocked, row:0, ev:[] }).catch(function(){});
  }
  function applyGate(j){ if(j && j.g) setGate(j.g); }

  /* ---------- 접속 차단·허용 ----------
   * 서버가 없는 사이트라 화면에서 막습니다. 상태는 브라우저에 적어 두어 다음에 열 때 바로 막고,
   * 구글 쪽이 응답하지 않으면 마지막으로 받은 상태를 따릅니다(처음 온 브라우저는 들여보냄).
   */
  var GATE_KEY = 'nlrcGate', gate = ls(GATE_KEY) || 'ok', gateBox = null, gateTimer = null;
  function isAdmin(){ return !!(window.NLRC_ADMIN && window.NLRC_ADMIN.on()); }
  function setGate(g){
    if(['ok', 'blocked', 'need', 'wait'].indexOf(g) < 0) return;
    var was = gate; gate = g; ls(GATE_KEY, g);
    // 이미 자료를 연 화면이면 새로 고쳐 풀어 둔 자료를 화면과 메모리에서 지웁니다.
    if(g !== 'ok' && unlocked && !isAdmin()){ location.reload(); return; }
    if(g !== was || (g !== 'ok') !== !!gateBox) drawGate();
  }
  function askGate(){
    if(!LOG_URL) return Promise.resolve(null);
    return send({ t:'gate', vid:vid }).then(function(j){ applyGate(j); return j; }, function(){ return null; });
  }
  function send(o){
    return fetch(LOG_URL, { method:'POST', body:JSON.stringify(o), headers:{ 'Content-Type':'text/plain;charset=utf-8' }, redirect:'follow' }).then(function(r){ return r.json(); });
  }
  function drawGate(){
    clearInterval(gateTimer);
    if(gateBox){ gateBox.remove(); gateBox = null; }
    var lock = document.getElementById('lock'), lb = lock && lock.querySelector('.lb');
    if(lb) lb.style.display = gate === 'ok' ? '' : 'none';
    if(gate === 'ok' || !lock) return;
    var T = {
      blocked: ['접속이 제한되었습니다', '관리자가 이 브라우저의 접속을 막았습니다. 이용이 필요하면 관리자에게 아래 접속번호를 알려 주세요.'],
      need: ['관리자 승인이 필요합니다', '이름을 적어 승인을 요청해 주세요. 관리자가 허용하면 이 브라우저로 들어올 수 있습니다.'],
      wait: ['승인을 기다리고 있습니다', '관리자가 허용하면 이 화면이 저절로 바뀝니다.']
    }[gate];
    gateBox = el('div', { 'class':'lb', id:'gateBox', role:'alert' });
    gateBox.appendChild(el('h2', null, T[0]));
    gateBox.appendChild(el('p', null, T[1]));
    if(gate === 'need'){
      var f = el('form'), inp = el('input', { type:'text', maxlength:'30', placeholder:'이름', 'aria-label':'이름', style:'letter-spacing:0' });
      var b = el('button', { type:'submit', 'class':'primary' }, '승인 요청'), err = el('div', { style:'color:var(--red,#c62828);font-size:12.5px;min-height:18px;margin-top:8px' });
      f.appendChild(inp); f.appendChild(b); f.appendChild(err);
      f.addEventListener('submit', function(e){
        e.preventDefault();
        var n = inp.value.replace(/\s+/g, ' ').trim(); if(!n){ err.textContent = '이름을 적어 주세요.'; return; }
        b.disabled = true; err.textContent = '';
        send({ t:'request', vid:vid, name:n }).then(function(j){ if(!j.ok) throw new Error(j.error); applyGate(j); })
          .catch(function(x){ b.disabled = false; err.textContent = x instanceof TypeError ? '보내지 못했습니다. 잠시 뒤 다시 해 주세요.' : x.message; });
      });
      gateBox.appendChild(f);
      gateBox.appendChild(el('p', { style:'margin:4px 0 12px' }, '적은 이름과 접속번호가 관리자에게 전달됩니다.'));
    }
    gateBox.appendChild(el('div', { style:'font-size:13px' }, '접속번호 ' + vid));
    lock.appendChild(gateBox);
    if(gate === 'wait') gateTimer = setInterval(askGate, 30000);
  }
  // 막힌 브라우저에서는 비밀번호를 넣어도 자료를 풀지 않습니다.
  document.addEventListener('submit', function(e){
    if(gate !== 'ok' && e.target && e.target.id === 'lockForm'){ e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  function startLog(){
    if(started || !LOG_URL) return; started = true;
    tab = curTab();
    post('start').then(function(j){ if(j && j.row) row = j.row; applyGate(j); });
    setInterval(function(){ tab = curTab(); post('ping').then(applyGate); }, PING_MS);
    setInterval(function(){ if(queue.length && row) post('ping').then(applyGate); }, FLUSH_MS);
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
    if(t.closest('[data-private]')) return;   // 관리자 전용 탭(회원사 서류 등)에서 고른 값은 기록하지 않음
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
        if(row) post('ping').then(applyGate);
        setTimeout(liveName, 3000);   // 이름은 자료가 열린 직후에 정해지므로 잠시 뒤 한 번 더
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
  // 접속 관리에서 적은 이름이 있으면 그것을, 없으면 names.json 의 이름을 씁니다.
  var ACL = null, aclErr = '';
  function aclOf(v){ return ACL && ACL.items.filter(function(x){ return x.vid === v; })[0] || null; }
  function nameOf(v){ var a = aclOf(v); return (a && a.name) || NAMES[v] || ''; }
  function aclCall(pw, o){
    o.t = 'acl'; o.pw = pw;
    return send(o).then(function(j){
      if(j && j.ok){ ACL = j; aclErr = ''; return j; }
      var m = j && j.error;
      throw new Error(m === 'unknown' ? '구글 쪽 코드(Code.gs)를 새 버전으로 바꾸고 다시 배포해야 접속 관리를 쓸 수 있습니다.' : m === 'auth' ? '구글 시트 쪽 관리자 비밀번호가 이 비밀번호와 다릅니다.' : (m || '처리하지 못했습니다.'));
    });
  }
  function who(x){
    x.vid = vidOf(x.vid);
    var n = x.vid && nameOf(x.vid);
    if(n) return n + ' (' + x.vid + ')';
    return x.name || ('방문자 ' + (x.vid || ''));
  }
  function whoLabel(s){   // 서버가 「방문자 72DF48」처럼 묶어 준 이름에 이름표를 붙임
    var m = /^방문자 ([0-9A-F]{1,6})$/.exec(s || '');
    if(m && m[1].length < 6){ m[1] = m[1].padStart(6, '0'); s = '방문자 ' + m[1]; }
    return m && nameOf(m[1]) ? nameOf(m[1]) + ' (' + m[1] + ')' : s;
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

  // only: 'acl' 이면 접속 관리만, 'log' 이면 그 밖의 기록만(시스템 관리 창의 메뉴)
  function mount(box, pw, only){
    var namesP = loadNames(pw);
    var wrap = el('div', { 'class':'st-detail' });
    if(!LOG_URL){
      wrap.appendChild(el('div', { 'class':'st-note' }, '누가 접속했는지와 검색어 기록은 아직 설정 전입니다(구글 시트 연결 필요).'));
      box.appendChild(wrap); return;
    }
    var bar = el('div', { 'class':'st-tabs' });
    var views = [['live','지금 접속 중'], ['acl','접속 관리'], ['sess','접속 기록'], ['people','사람별'], ['terms','검색어 순위'], ['recent','이용 내역']].filter(function(v){ return !only || (only === 'acl') === (v[0] === 'acl'); });
    var pane = el('div', { 'class':'st-pane' });
    var sel = el('select', { 'aria-label':'기간' });
    [[1,'최근 1일'],[7,'최근 7일'],[30,'최근 30일'],[90,'최근 90일'],[365,'최근 1년']].forEach(function(o){ var op = el('option', { value:String(o[0]) }, o[1]); if(o[0] === 30) op.selected = true; sel.appendChild(op); });
    var cur = views[0][0], data = null;
    views.forEach(function(v){
      var b = el('button', { type:'button', 'class':'st-tb' + (v[0] === cur ? ' on' : ''), 'data-v':v[0] }, v[1]);
      b.addEventListener('click', function(){ cur = v[0]; bar.querySelectorAll('.st-tb').forEach(function(x){ x.classList.toggle('on', x === b); }); draw(); });
      bar.appendChild(b);
    });
    bar.appendChild(sel); if(only === 'acl') bar.hidden = true;
    wrap.appendChild(el('h4', null, only === 'acl' ? '접속 차단·허용' : '누가·무엇을 이용했나'));
    wrap.appendChild(bar); wrap.appendChild(pane);
    box.appendChild(wrap);

    function draw(){
      pane.textContent = '';
      if(!data){ pane.appendChild(el('div', { 'class':'st-note' }, '불러오는 중입니다…')); return; }
      if(!data.ok){ pane.appendChild(el('div', { 'class':'st-err' }, data.error === 'auth' ? '구글 시트 쪽 관리자 비밀번호(Code.gs의 ADMIN_PASSWORD)가 이 비밀번호와 다릅니다.' : ('기록을 불러오지 못했습니다: ' + (data.error || '')))); return; }
      if(cur === 'acl') drawAcl();
      else if(cur === 'live'){
        pane.appendChild(table(['누구', '기기', '접속 시작', '접속 시간', '보는 탭'],
          data.live.map(function(x){ return [(x.name || who(x)) + (x.unlocked ? '' : ' (잠금 화면)'), x.dev, hm(x.start), dur(x.mins), x.tab]; })));
        pane.appendChild(el('div', { 'class':'st-note' }, '최근 3분 안에 신호가 온 탭입니다. 한 사람이 탭을 여러 개 열면 여러 줄로 보입니다. 로그인한 회원은 이름으로, 로그인 전이면 방문자 번호로 보입니다.'));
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
    // 접속 관리: 이용한 브라우저마다 차단·허용을 정하고, 처음 온 사람을 승인받게 할지 고릅니다.
    var ST = { '차단':'차단됨', '허용':'허용됨', '대기':'승인 요청' };
    function run(o, node){
      node.querySelectorAll('button,input').forEach(function(x){ x.disabled = true; });
      var fail = '';
      aclCall(pw, o).catch(function(e){ fail = e instanceof TypeError ? '연결하지 못했습니다. 다시 눌러 주세요.' : e.message; })
        .then(function(){ if(cur === 'acl') draw(); if(fail){ var m = pane.querySelector('.st-aclmsg'); if(m) m.textContent = fail; } askGate(); });
    }
    function drawAcl(){
      if(!ACL){ pane.appendChild(el('div', { 'class':'st-err' }, aclErr || '불러오지 못했습니다.')); return; }
      var ap = ACL.mode === 'approve', top = el('div', { 'class':'st-acl' });
      top.appendChild(el('b', null, ap ? '지금: 허용한 사람만 접속' : '지금: 차단한 사람만 빼고 모두 접속'));
      var sw = el('button', { type:'button' }, ap ? '모두 접속으로 바꾸기' : '허용한 사람만 접속으로 바꾸기');
      top.appendChild(sw);
      sw.addEventListener('click', function(){
        if(ap) return run({ act:'mode', mode:'open' }, pane);
        sw.remove();
        var c = el('div', { 'class':'st-aclask' }), lab = el('label'), ck = el('input', { type:'checkbox' }); ck.checked = true;
        lab.appendChild(ck); lab.appendChild(document.createTextNode(' 지금까지 비밀번호로 들어온 브라우저는 계속 허용(차단한 것은 제외)'));
        c.appendChild(el('div', null, '바꾸면 처음 온 브라우저는 이름을 적어 승인을 요청하고, 여기서 허용해야 들어옵니다. 이 브라우저는 자동으로 허용됩니다.'));
        c.appendChild(lab);
        var go = el('button', { type:'button', 'class':'primary' }, '바꾸기'), no = el('button', { type:'button' }, '취소');
        go.addEventListener('click', function(){ run({ act:'mode', mode:'approve', keep:ck.checked, self:vid }, pane); });
        no.addEventListener('click', draw);
        c.appendChild(go); c.appendChild(document.createTextNode(' ')); c.appendChild(no); top.appendChild(c);
      });
      pane.appendChild(top);
      pane.appendChild(el('div', { 'class':'st-err st-aclmsg', role:'alert' }));

      var rows = {}, live = {};
      data.live.forEach(function(x){ if(x.unlocked) live[vidOf(x.vid)] = 1; });
      data.people.forEach(function(p){
        var v = p.vid && vidOf(p.vid);
        if(/^[0-9A-F]{6}$/.test(v) && (p.unlocked || aclOf(v))) rows[v] = { vid:v, dev:p.dev, visits:p.visits, last:p.last };
      });
      ACL.items.forEach(function(a){ if(!rows[a.vid]) rows[a.vid] = { vid:a.vid, dev:'', visits:'', last:'' }; });
      var rank = { '대기':0, '차단':1 };
      var list = Object.keys(rows).map(function(k){ var x = rows[k], a = aclOf(k); x.st = a ? a.st : ''; x.live = !!live[k]; return x; })
        .sort(function(a, b){ return (a.st in rank ? rank[a.st] : 2) - (b.st in rank ? rank[b.st] : 2) || b.live - a.live || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0); });

      var t = table(['접속번호', '이름', '상태', '기기', '마지막 접속', '관리'], []), tb = t.querySelector('tbody');
      if(list.length) tb.textContent = '';
      list.forEach(function(x){
        var tr = el('tr'), me = x.vid === vid;
        tr.appendChild(el('td', null, x.vid + (me ? ' (이 브라우저)' : '')));
        var td = el('td'), inp = el('input', { type:'text', 'class':'st-nm', maxlength:'30', placeholder:'이름 적기', 'aria-label':x.vid + ' 이름' });
        inp.value = nameOf(x.vid);
        inp.addEventListener('change', function(){ run({ act:'set', vid:x.vid, st:x.st, name:inp.value.trim() }, tr); });
        td.appendChild(inp); tr.appendChild(td);
        tr.appendChild(el('td', { 'class':x.st === '차단' ? 'st-no' : x.st === '대기' ? 'st-wait' : '' }, (ST[x.st] || (ap ? '승인 전' : '기본')) + (x.live ? ' · 접속 중' : '')));
        tr.appendChild(el('td', null, x.dev)); tr.appendChild(el('td', null, hm(x.last)));
        var act = el('td', { 'class':'st-act' });
        [['허용', '허용'], ['차단', '차단'], ['', '해제']].forEach(function(o){
          if(o[0] === x.st || (o[0] !== '허용' && me)) return;
          var b = el('button', { type:'button', 'aria-label':x.vid + ' ' + o[1] }, o[1]);
          b.addEventListener('click', function(){ run({ act:'set', vid:x.vid, st:o[0], name:inp.value.trim() }, tr); });
          act.appendChild(b);
        });
        tr.appendChild(act); tb.appendChild(tr);
      });
      pane.appendChild(t);

      var f = el('form', { 'class':'st-acl' }), no2 = el('input', { type:'text', 'class':'st-nm', maxlength:'6', placeholder:'접속번호 6자리', 'aria-label':'접속번호' });
      f.appendChild(document.createTextNode('목록에 없는 번호: ')); f.appendChild(no2);
      ['허용', '차단'].forEach(function(o){
        var b = el('button', { type:'button' }, o);
        b.addEventListener('click', function(){
          var v = no2.value.trim().toUpperCase(), m = pane.querySelector('.st-aclmsg');
          if(!/^[0-9A-F]{6}$/.test(v)){ m.textContent = '접속번호는 숫자와 A~F로 된 6자리입니다.'; return; }
          if(v === vid && o === '차단'){ m.textContent = '지금 쓰는 브라우저는 차단할 수 없습니다.'; return; }
          run({ act:'set', vid:v, st:o }, pane);
        });
        f.appendChild(b);
      });
      f.addEventListener('submit', function(e){ e.preventDefault(); });
      pane.appendChild(f);
      pane.appendChild(el('div', { 'class':'st-note' }, '차단하면 그 브라우저가 열려 있어도 1~2분 안에 막힙니다. 접속번호는 브라우저마다 다르므로 차단된 사람이 다른 기기를 쓰거나 브라우저 기록을 지우면 새 번호로 들어올 수 있습니다. 더 확실히 막으려면 「허용한 사람만 접속」으로 바꾸세요. 「해제」는 정한 상태를 지웁니다.'));
    }
    function load(){
      data = null; draw();
      var aclP = aclCall(pw, { act:'list' }).catch(function(e){ ACL = null; aclErr = e instanceof TypeError ? '연결하지 못했습니다.' : e.message; });
      Promise.all([adminFetch(pw, Number(sel.value)), namesP, aclP]).then(function(r){ return r[0]; }).then(function(j){ data = j || { ok:false }; draw(); }, function(e){ data = { ok:false, error:'연결 실패' }; draw(); });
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

  function init(){ addNameField(); drawGate(); askGate(); watchUnlock(); startLog(); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
