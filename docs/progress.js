// 진행바: 올리기, 저장, 등록처럼 구글 저장소의 답을 기다리는 동안 화면 위쪽 가운데에 0~100%로 채워지는 막대를 보입니다. member.js, share.js, vault.js 보다 먼저 불러야 합니다.
// Apps Script 는 처리한 정도를 알려 주지 않고, 보낸 양을 재려면 브라우저가 사전 확인 요청(OPTIONS)을 보내는데 Apps Script 가 답하지 못합니다.
// 그래서 전에 걸린 시간과 파일 크기로 예상해 채우고(97%에서 멈춤), 답이 와야 100%가 됩니다. 여러 파일과 쪽 만들기처럼 셀 수 있는 것은 실제로 끝난 수를 씁니다.
// 걸린 시간은 기능 이름별 평균만 이 브라우저에 저장합니다(nlrcBar). 내용은 저장하지 않습니다.
(function () {
  'use strict';
  var KEY = 'nlrcBar', MB = 1048576, BASE = 2600, PER = 3500;                      // 처음 쓸 때의 예상: 기본 2.6초 + 1MB에 3.5초
  var QUIET = /^(info|chat\/(cfg|open|get|quit)|point\/(asks|me)|news\/(get|use)|office\/teams|texts)$/;      // 사람이 누르지 않아도 때때로 오가는 것
  var READ = /(^|\/)(list|get|docs|outs|rooms|worklist|workco|state|asks|titles|rates|mine|members|copyget|page|read|lines|adm|adminPerm|adminDocs|adminLines|adminWork|admfile|data\/get)$/;
  var ALWAYS = /^(me|login|join)$/;
  var acted = 0, S = null, box = null, tick = null;
  ['pointerdown', 'keydown', 'change', 'submit'].forEach(function (k) { document.addEventListener(k, function () { acted = Date.now(); }, { capture: true, passive: true }); });
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function name(o) { return [o.t, o.act].filter(Boolean).join('/'); }
  function label(k, size) {
    if (k === 'login') return '로그인하는 중'; if (k === 'me') return '로그인 확인하는 중'; if (k === 'join') return '가입하는 중';
    if (/^(opinion|admin|point)?\/?(get|admfile)$/.test(k) && !/^(news|qna)/.test(k)) return '내려받는 중';
    if (READ.test(k)) return '불러오는 중'; if (/(del|admdel|leave)$/i.test(k)) return '지우는 중'; if (/ask$/.test(k)) return '요청하는 중'; if (/(decide|admok|admno|use)$/.test(k)) return '처리하는 중';
    return size > MB / 5 ? '올리는 중' : /(add|submit|upload|com)$/.test(k) ? '등록하는 중' : '저장하는 중';
  }
  function guess(k, size) { var s = load()[k] || {}; return (s.b || BASE) + size / MB * (s.r || PER); }
  function learn(k, size, ms) {
    var A = load(), s = A[k] = A[k] || {}, mix = function (old, v) { return Math.round(old ? old * .6 + v * .4 : v); };
    if (size < MB / 5) s.b = mix(s.b, Math.max(300, Math.min(ms, 60000))); else s.r = mix(s.r, Math.max(300, Math.min((ms - (s.b || BASE)) / (size / MB), 60000)));
    try { localStorage.setItem(KEY, JSON.stringify(A)); } catch (e) { }
  }
  // 예상 시간까지는 고르게 92%까지, 넘기면 97%를 향해 천천히
  function part(j, now) { if (j.done) return 1; if (j.p !== undefined) return j.p; var x = (now - j.at) / j.ms; return x < 1 ? x * .92 : .92 + .05 * (1 - Math.exp(1 - x)); }
  function total(now) {
    var w = 0, s = 0; S.jobs.forEach(function (j) { w += j.ms; s += j.ms * part(j, now); }); var f = w ? s / w : 0;
    return S.plan ? (S.plan.i + f * .98) / S.plan.n : f;
  }
  function left(now) { return S.plan ? 0 : S.jobs.reduce(function (m, j) { return j.done || j.p !== undefined ? m : Math.max(m, j.at + j.ms - now); }, 0); }
  function card() {
    if (!box) { box = document.createElement('div'); box.id = 'pgBar'; box.innerHTML = '<div class="pg-t"><span role="status"></span><b></b></div><div class="pg-l" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div><small></small>'; }
    document.body.appendChild(box); if (box.showPopover) { box.popover = 'manual'; try { box.hidePopover(); } catch (e) { } try { box.showPopover(); } catch (e) { } }      // 열려 있는 창보다 위에
  }
  function paint(f, t, sub, cls) {
    var n = Math.floor(f * 100), l = box.querySelector('.pg-l'); box.className = cls || ''; var s = box.querySelector('span'); if (s.textContent !== t) s.textContent = t;
    box.querySelector('b').textContent = n + '%'; l.setAttribute('aria-valuenow', n); l.setAttribute('aria-label', t); l.firstChild.style.transform = 'scaleX(' + f + ')'; box.querySelector('small').textContent = sub || '';
  }
  function open() { if (!S) { S = { jobs: [], f: 0, at: Date.now(), end: 0, bad: false }; clearInterval(tick); if (box) box.remove(); tick = setInterval(draw, 80); } return S; }
  function draw() {
    if (!S) return; var now = Date.now(), live = S.jobs.filter(function (j) { return !j.done; }), busy = live.length || S.plan;
    if (!busy) { if (!S.end) S.end = now; if (now - S.end > 160) finish(); return; } S.end = 0;
    if (!S.on) { if (now - S.at < (S.plan ? 0 : 350)) return; S.on = true; card(); }
    var j = live[0] || S.jobs[S.jobs.length - 1], sec = Math.ceil(left(now) / 1000); S.f = Math.max(S.f, Math.min(total(now), .97)); S.t = S.plan ? S.plan.t : j.t;
    paint(S.f, S.t, S.plan ? S.plan.n > 1 ? S.plan.n + '건 가운데 ' + (S.plan.i + 1) + '번째' + (j && !j.done && j.p !== undefined ? ', ' + j.t : '') : '' : j && j.p !== undefined ? '' : sec > 0 ? '약 ' + sec + '초 남음(예상)' : '예상보다 조금 더 걸리고 있습니다');
  }
  function finish() {
    var s = S; S = null; clearInterval(tick); if (!s.on) return;
    if (s.bad) paint(s.f, '마치지 못했습니다', '화면의 안내를 확인해 주세요.', 'bad'); else paint(1, s.t.replace(/는 중$/, '기 완료').replace('만드기', '만들기').replace('하기 완료', ' 완료').replace('내려받기 완료', '받기 완료'), '', 'ok');
    setTimeout(function () { if (!S && box) box.remove(); }, s.bad ? 2200 : 700);
  }
  // o: 보낸 요청, size: 보낸 글자 수, p: 답을 기다리는 약속. p 를 그대로 돌려줍니다
  function watch(o, size, p) {
    var k = name(o), read = READ.test(k); if (QUIET.test(k) || (read && !ALWAYS.test(k) && Date.now() - acted > 1500)) return p;
    var s = open(), j = { at: Date.now(), ms: guess(k, size), t: label(k, size) }; s.jobs.push(j);
    var end = function (bad) { j.done = true; if (bad) { if (!read && !s.plan) s.bad = true; } else learn(k, size, Date.now() - j.at); };
    p.then(function () { end(false); }, function () { end(true); }); return p;
  }
  // 여러 건을 차례로 할 때: each(몇 번째, 모두 몇 건, 이름), 끝나면 over(). 쪽처럼 셀 수 있는 일: step(끝난 수, 모두, 이름), 마치면 step()
  function each(i, n, t) { var s = open(); s.jobs = []; s.plan = { i: i, n: n, t: t }; }
  function over(bad) { if (S && S.plan) { S.plan = null; S.jobs = []; S.bad = !!bad; S.f = Math.max(S.f, 0); } }
  function step(i, n, t) {
    var s = S; if (i === undefined) { if (s && s.step) { s.step.done = true; s.step = null; } return; } s = open();
    if (!s.step) { s.step = { at: Date.now(), ms: 6000, t: t, p: 0 }; s.jobs.push(s.step); } s.step.p = Math.min(1, i / n); s.step.t = t;
  }
  window.NLRC_BAR = { watch: watch, each: each, over: over, step: step };
})();
