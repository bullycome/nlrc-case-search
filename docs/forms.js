// 왼쪽 탭 「회원사 규정 및 서식」. vault.js, share.js, rules-check.js 뒤, laws.js 보다 먼저 불러야 합니다.
// 서류 원본과 본문은 노무사님 구글 드라이브의 비공개 폴더에만 있습니다(tools/vault/Code.gs). 이 화면의 메모리에만 둡니다.
// 회원은 회원 저장소(tools/member/Form.gs)가 회사명을 이니셜로 바꿔 보낸 글을 읽고 비교만 합니다(RO). 올리기, 고치기, 지우기, 원본 내려받기는 비밀번호를 넣은 사람만 합니다.
// 회사명과 서류 내용은 저장소, 브라우저 저장소, 이용 기록에 남기지 않고 다른 서비스로 보내지 않습니다. 본문 추출과 비교도 브라우저 안에서 합니다.
(function () {
  'use strict';
  var LD = null, RO = false, PUB = window.NLRC_PUB, SEG = window.NLRC_PUB ? 'pub' : 'mine';                    // SEG: 회원사 자료(mine) · 공공기관 자료(pub)
  var V = window.NLRC_VAULT, CHK = window.NLRC_RULES_CHECK, SHR = window.NLRC_SHARE;
  if (!V || !CHK) return;
  var KINDS = ['취업규칙', '단체협약', '근로계약서', '유연근무제 합의서', '보안서약서', '개인정보 수집·이용 동의서', '각종 동의서', '기타 서류'], ADDED = ['단체협약', '유연근무제 합의서'];      // ADDED: 구글 쪽 코드가 모르는 종류라 메모의 첫 줄에 적습니다
  var NOYEAR = '날짜 없음';
  var EXTS = ['hwp', 'hwpx', 'docx', 'pdf', 'txt', 'xlsx', 'pptx', 'doc', 'xls', 'ppt', 'jpg', 'jpeg', 'png'], MAX = 20 * 1024 * 1024;
  var ITEMS = null, TEXT = {}, ARTS = {}, PICK = [], busy = false, CMP = null, CKS = [], SENT = '';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }
  function ymd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[1] + '. ' + +m[2] + '. ' + +m[3] + '.' : ''; }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  function ko(a, b) { return a.localeCompare(b, 'ko'); }

  // ---------- 조항 나누기 ----------
  // 회사마다 제목이 조금씩 달라도(연차휴가, 연차유급휴가) 같은 조항으로 묶는 말. 앞에 적은 것이 먼저입니다.
  // 조 제목으로 묶고, 제목이 없는 문장(서약서의 번호 문장 등)만 본문으로 묶습니다
  var TOPIC = [
    ['조합 활동·근로시간 면제', /조합\s*활동|근로시간\s*면제|노조\s*전임/], ['단체교섭', /단체\s*교섭|교섭\s*(?:위원|절차|요구)/], ['쟁의행위', /쟁의/], ['정산기간·단위기간', /정산\s*기간|단위\s*기간/],
    ['개인정보 제3자 제공', /제\s*3\s*자/], ['고유식별정보·민감정보', /고유\s*식별|민감\s*정보/], ['개인정보 수집·이용 목적', /(?:수집|이용|처리).{0,8}목적/], ['개인정보 수집 항목', /(?:수집|처리).{0,10}항목|개인정보의?\s*항목/], ['개인정보 보유·이용 기간', /(?:보유|보존|이용).{0,8}기간|파기/], ['동의 거부권', /동의.{0,10}거부|거부.{0,6}권리/], ['영상정보·CCTV', /영상\s*정보|cctv|폐쇄회로/i],
    ['비밀유지', /비밀|기밀|보안/], ['경업금지·겸업', /경업|겸업|겸직|전직\s*금지|경쟁\s*(?:업체|회사)/], ['지식재산·직무발명', /지식\s*재산|지적\s*재산|직무\s*발명|저작권/], ['자료 반환', /반환|반납/], ['손해배상', /손해\s*배상|변상/],
    ['직장 내 괴롭힘', /괴롭힘/], ['직장 내 성희롱', /성희롱|성폭력/],
    ['육아휴직', /육아\s*휴직/], ['육아기 근로시간 단축', /육아기/], ['임신기 근로시간 단축', /임신.{0,12}단축/], ['가족돌봄휴직·휴가', /가족\s*돌봄/], ['배우자 출산휴가', /배우자/], ['출산전후휴가·모성보호', /출산|유산|임산부|임신|모성|수유|육아\s*시간|태아/], ['난임치료휴가', /난임/], ['생리휴가', /생리\s*휴가|보건\s*휴가/],
    ['연차유급휴가', /연차|연월차|유급\s*휴가(?!.*(?:경조|병))/], ['경조휴가', /경조|특별\s*휴가|청원\s*휴가|경조사/], ['병가', /병가|질병\s*휴가/], ['하계휴가', /하계|하기\s*휴가/], ['휴일대체·보상휴가', /휴일.{0,6}(?:대체|대휴)|보상\s*휴가|대휴/], ['휴일', /휴일|공휴일|주휴/], ['휴가 일반', /휴가/],
    ['휴직', /휴직/], ['복직', /복직/], ['휴게', /휴게/],
    ['탄력적·선택적 근로시간', /탄력적|선택적\s*근로|유연\s*근무|시차\s*출퇴근|재량\s*근로|간주\s*근로/], ['연장·야간·휴일근로', /연장|시간\s*외|초과\s*근[로무]|야간|휴일\s*근[로무]/], ['교대근무', /교대/], ['재택·원격근무', /재택|원격/], ['근로시간', /(?:근로|근무)\s*시간|시업|종업|소정\s*근로/], ['출근·결근·지각·조퇴', /출근|결근|지각|조퇴|외출|출퇴근/],
    ['퇴직금·퇴직연금', /퇴직\s*(?:금|연금|급여)/], ['임금피크제', /임금\s*피크/], ['상여금·성과급', /상여|성과급|인센티브/], ['임금 공제', /공제(?!\s*(?:회|조합|계약|사업|증권))/], ['휴업수당', /휴업/], ['임금 지급', /(?:임금|급여|연봉|보수|월급).{0,8}(?:지급|계산|산정|마감)|지급\s*(?:일|방법|시기)/], ['임금 구성·수당', /임금|급여|연봉|보수|수당|월급|시급/],
    ['정년', /정년|재고용/], ['사직', /사직|퇴사/], ['해고 예고·통지', /해고.{0,6}(?:예고|통지|서면)/], ['해고', /해고|해약|계약\s*해지|근로계약의?\s*(?:해지|종료)/], ['퇴직', /퇴직|당연\s*면직/],
    ['징계 절차·인사위원회', /징계.{0,8}(?:절차|위원회|심의|의결|재심)|인사\s*위원회|재심|소명/], ['징계 사유', /징계.{0,8}(?:사유|대상)/], ['징계 종류·양정', /징계|제재/], ['표창·포상', /표창|포상|상벌/],
    ['인사이동·전보', /인사\s*(?:이동|발령)|전보|전직|배치\s*전환|배치|파견|전출/], ['대기발령·직위해제', /대기\s*발령|직위\s*해제/], ['승진·인사평가', /승진|승급|평가|고과/], ['수습·시용', /수습|시용/], ['채용·제출서류', /채용|전형|입사|제출\s*서류|구비\s*서류/], ['계약기간', /계약\s*기간|근로계약기간/], ['근로계약 체결', /근로\s*계약/], ['근무장소·업무', /(?:근무|취업|근로)\s*장소|업무의?\s*(?:내용|종류)|담당\s*업무|직무\s*내용/],
    ['복무 의무·금지행위', /복무|의무|금지|준수|신의|성실|품위/], ['출장·여비', /출장|여비/], ['안전보건', /안전|보건|건강\s*진단|위생/], ['재해보상', /재해|산재/], ['교육', /교육|훈련/], ['복리후생', /복리|후생|복지|식사|기숙사/], ['사회보험', /사회\s*보험|4대\s*보험|고용\s*보험/], ['취업규칙 변경·비치', /규칙.{0,8}(?:변경|개정|비치|게시)|개폐/], ['정의', /정의/], ['적용범위', /적용/], ['목적', /목적/],
    ['유효기간', /유효\s*기간/]
  ];
  var RE = {}; TOPIC.forEach(function (t) { RE[t[0]] = t[1]; });
  function topicOf(s) { for (var i = 0; i < TOPIC.length; i++) if (TOPIC[i][1].test(s)) return TOPIC[i][0]; return ''; }
  function key(title, body) {
    if (title) return topicOf(title) || title.replace(/[\s·ㆍ,]+/g, '').slice(0, 30);
    return topicOf(body.slice(0, 200));
  }
  // 「제○조」가 없는 서류(근로계약서, 서약서, 동의서)는 번호나 머리표로 시작하는 줄에서 나눕니다
  var NUM = /^(제\s*\d{1,3}\s*조(?:\s*의\s*\d+)?|\d{1,2}\s*[.)](?!\s*\d)|[Ⅰ-Ⅻ]\s*[.)]?|[□■◆◇▶▷●])\s*(.+)$/;
  function byNumber(pages) {
    var out = [], cur = null;
    pages.join('\n').split('\n').forEach(function (l) {
      l = l.normalize('NFC').replace(/\s+/g, ' ').trim(); if (!l) return;
      var m = NUM.exec(l), t = '', b = l;
      if (m) {
        var x = /^[(（\[【]?\s*([^:：()（）\[\]【】]{2,28}?)\s*[)）\]】]?\s*(?:[:：]\s*(.*)|$)/.exec(m[2]) || /^[(（\[【]\s*([^)）\]】]{2,28})\s*[)）\]】]\s*(.*)$/.exec(m[2]);
        if (x && !/[다요함음]\.?$/.test(x[1])) { t = x[1]; b = x[2] || ''; }
        cur = { no: m[1].replace(/\s+/g, '').replace(/^[□■◆◇▶▷●]$/, ''), title: t, body: b ? [b] : [] }; out.push(cur);
      } else if (cur) cur.body.push(l); else { cur = { no: '', title: '', body: [l], lead: true }; out.push(cur); }
    });
    return out;
  }
  // → [{ no, title, text, key, extra }]. extra 는 부칙·별지, 번호 앞의 첫머리처럼 비교에 넣지 않는 부분
  function split(pages) {
    var D = CHK.parse(pages), a;
    if (D.mode !== 'para') {
      a = D.arts.map(function (x) {
        return { no: x.no ? '제' + x.no + '조' + (x.sub ? '의' + x.sub : '') : '', title: x.title, body: x.segs.map(function (s) { return s.raw; }), extra: x.part === '본칙' ? '' : x.part };
      });
    } else a = byNumber(pages).map(function (x) { x.extra = x.lead ? '첫머리' : ''; return x; });
    return a.map(function (x) { var t = x.body.join('\n'); return { no: x.no, title: x.title, text: t, key: x.extra ? '' : key(x.title, t), extra: x.extra }; }).filter(function (x) { return x.title || x.text; });
  }
  function arts(id) {
    if (ARTS[id]) return ARTS[id];
    var x = ITEMS.filter(function (y) { return y.id === id; })[0], m = x.ro ? String : masker(x.co);
    return (ARTS[id] = (TEXT[id] ? split(TEXT[id]) : []).map(function (a) { a.title = m(a.title); a.text = m(a.text); return a; }));
  }
  function headOf(x) { return x.title ? (x.no ? x.no + (/^제/.test(x.no) ? '(' + x.title + ')' : ' ' + x.title) : x.title) : x.no || x.extra || '본문'; }

  // ---------- 회사명 이니셜 ----------
  // 화면에는 회사명을 첫 글자의 영어 이니셜로만 보입니다(포스코 → P사). 원본 파일과 드라이브의 대장에는 적은 이름이 그대로 남습니다.
  // (주)·주식회사 같은 말은 빼고 첫 글자를 봅니다. 한글은 국어의 로마자 표기법에 따른 첫 글자, 엘지·에스케이처럼 영어 글자를 한글로 적은 이름은 그 글자를 씁니다
  var CORP = '(?:주식\\s*회사|유한\\s*(?:책임\\s*)?회사|합자\\s*회사|합명\\s*회사|재단\\s*법인|사단\\s*법인|[(（]\\s*(?:주|유|합|재|사)\\s*[)）]|㈜)';
  var CORPS = new RegExp(CORP, 'g');
  var CHO = 'GKNDTRMBPSS?JJCKTPH', JUNG = 'AAYYEEYYOWWOYUWWWYEUI';
  var ABC = [['에이치', 'H'], ['더블유', 'W'], ['에이', 'A'], ['에프', 'F'], ['제이', 'J'], ['케이', 'K'], ['아이', 'I'], ['에스', 'S'], ['엑스', 'X'], ['와이', 'Y'], ['비', 'B'], ['씨', 'C'], ['시', 'C'], ['디', 'D'], ['이', 'E'], ['지', 'G'], ['엘', 'L'], ['엠', 'M'], ['엔', 'N'], ['오', 'O'], ['피', 'P'], ['큐', 'Q'], ['알', 'R'], ['티', 'T'], ['유', 'U'], ['브이', 'V']];
  function core(co) { return String(co).normalize('NFC').replace(CORPS, ' ').replace(/\s+/g, ' ').trim() || String(co).trim(); }
  function same(co) { return core(co).replace(/\s+/g, '').toLowerCase(); }     // (주)포스코와 포스코는 같은 회사로 봅니다
  function letter(t) { return ABC.filter(function (a) { return t.indexOf(a[0]) === 0; })[0]; }
  function nick(co) {
    var n = core(co).replace(/^[^0-9A-Za-z가-힣]+/, ''), c = n.charCodeAt(0) - 0xac00, a = letter(n), b = a && letter(n.slice(a[0].length));
    if (b && (a[0].length > 1 || b[0].length > 1 || /^[엘씨]/.test(n) || n.length === 2)) return a[1] + '사';
    if (!(c >= 0 && c < 11172)) return (n.charAt(0).toUpperCase() || '○') + '사';
    var k = CHO.charAt(Math.floor(c / 588));
    return (k === '?' ? JUNG.charAt(Math.floor(c % 588 / 28)) : k) + '사';
  }
  // 제목·메모·본문에 적힌 회사명도 이니셜로 바꿔 보여 줍니다. 두 글자 이하 이름은 본문의 다른 말(대한, 우리)과 겹쳐서 (주)·주식회사가 붙은 곳만 바꿉니다
  function masker(co, loose) {
    var n = core(co), name = n.replace(/\s+/g, '').split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s*'), to = nick(co);
    var short = !loose && n.replace(/\s+/g, '').length < 3;
    var re = new RegExp(short ? '(?:' + CORP + '\\s*' + name + '|' + name + '\\s*' + CORP + ')' : '(?:' + CORP + '[ \\t]*)?' + name + '(?:[ \\t]*' + CORP + ')?', 'gi');
    var tail = { '은': '는', '이': '가', '을': '를', '과': '와' };
    return function (t) { return String(t).replace(new RegExp(re.source + '(?:(은|이|을|과)(?=[\\s,]))?', 'gi'), function (m, j) { return to + (j ? tail[j] : ''); }); };
  }
  // 네이버 검색을 새 창에서 엽니다. 나가는 것은 회사명과 검색어(업종 상시근로자수)뿐입니다. 값은 노무사님이 보고 적습니다
  var NAVER = '<div class="fm-naver"><button type="button" data-act="naver">네이버에서 업종·상시근로자수 찾기</button><span class="sh-msg" role="status"></span></div>';
  function naver(co, b) {
    co = one(co); b.nextElementSibling.textContent = co ? '' : '회사명을 먼저 적어 주세요.';
    if (co) window.open('https://search.naver.com/search.naver?query=' + encodeURIComponent(co + ' 업종 상시근로자수'), '_blank', 'noopener,noreferrer');
  }
  // 업종·상시근로자수·비고는 대장의 「메모」 칸에 세 줄로 함께 적습니다(구글 쪽 코드를 바꾸지 않으려고). 이 꼴이 아닌 메모는 비고로 봅니다
  function pack(b, n, t, k) { b = one(b); n = one(n); t = String(t || '').trim(); return (ADDED.indexOf(k) >= 0 ? '종류: ' + k + '\n' : '') + (b || n ? '업종: ' + b + '\n상시근로자수: ' + n + '\n비고: ' + t : t); }
  function one(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function unpack(m) { var x = /^업종: ?(.*)\n상시근로자수: ?(.*)\n비고: ?([\s\S]*)$/.exec(m || ''); return x ? [x[1], x[2], x[3]] : ['', '', m || '']; }
  function info(x) { return [x.biz, x.num ? '상시근로자 ' + x.num + (/\d$/.test(x.num) ? '명' : '') : '', x.mm].filter(Boolean).join(' · '); }
  // 화면에 쓰는 값(nm 회사, tt 제목, biz 업종, num 상시근로자수, mm 비고)을 붙입니다. co, title, memo 는 적은 그대로이고 저장할 때만 씁니다
  function dress(x) { if (x.nm) { x.ro = 1; x.co = x.nm; x.title = x.tt; x.memo = x.note = x.mm = ''; return x; } var m = masker(x.co, true); x.nm = nick(x.co); x.ck = same(x.co); x.tt = m(x.title); var a = /^종류: (.+)(?:\n|$)/.exec(x.memo || ''); if (a && ADDED.indexOf(a[1]) >= 0) { x.kind = a[1]; x.memo = x.memo.slice(a[0].length); } var u = unpack(x.memo); x.biz = u[0]; x.num = u[1]; x.note = u[2]; x.mm = m(x.note); return x; }

  // ---------- 찾기 ----------
  // 띄어쓰기가 달라도 찾습니다
  function flat(s) { return String(s).toLowerCase().replace(/\s+/g, ''); }
  function terms(q) { return q.normalize('NFC').trim().split(/\s+/).filter(Boolean); }
  function reOf(ws) { return ws.length ? new RegExp('(' + ws.map(function (w) { return w.split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s*'); }).join('|') + ')', 'gi') : null; }
  function hl(s, re) { return re ? String(s).split(re).map(function (x, i) { return i % 2 ? '<mark>' + esc(x) + '</mark>' : esc(x); }).join('') : esc(s); }
  function cut(s, re) {
    if (s.length < 420) return s;
    var i = re ? s.search(re) : 0, a = Math.max(0, i - 120);
    return (a ? '… ' : '') + s.slice(a, a + 400) + (a + 400 < s.length ? ' …' : '');
  }

  // ---------- 화면 ----------
  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'formsWrap'; w.setAttribute('data-private', '');
  var foot = $('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);
  var dlg = document.createElement('dialog');
  dlg.id = 'fmDlg'; dlg.setAttribute('data-private', ''); dlg.setAttribute('aria-labelledby', 'fmT'); document.body.appendChild(dlg);
  function opts(a, sel, all) { return (all ? '<option value="">' + all + '</option>' : '') + a.map(function (c) { return '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join(''); }
  function say(el, t, ok) { if (el) { el.textContent = t; el.className = 'sh-msg' + (ok ? ' ok' : ''); } }

  function wipe() {                                           // 잠기면 화면과 메모리의 서류 내용을 지웁니다
    ITEMS = LD = null; TEXT = {}; ARTS = {}; PICK = []; CMP = null; CKS = []; busy = false;
    if (dlg.open) dlg.close();
    dlg.innerHTML = ''; if (!$('fmMine')) return;
    $('fmMine').innerHTML = ''; if (SEG === 'mine') enter();
  }
  V.onLock(wipe);
  // 회원은 비밀번호 없이 읽기만 합니다. 비밀번호를 넣어 둔 동안에는 관리 단추까지 나옵니다
  function enter() { if (ITEMS) return; if (V.on()) return load(); if (M()) load(true); else V.gate($('fmMine'), '회원사 자료', load); }
  function M() { var m = window.NLRC_MEMBER; return m && m.form && m.me() ? m : null; }
  function manage() { LD = null; ITEMS = null; TEXT = {}; ARTS = {}; V.gate($('fmMine'), '회원사 자료 관리', function () { load(); }); }
  function frame() {
    w.innerHTML = (PUB ? '<div class="fm-seg" role="group" aria-label="자료 구분"><button type="button" data-act="seg" data-v="mine">회원사 자료</button><button type="button" data-act="seg" data-v="pub">공공기관 자료</button></div>' : '') + '<div id="fmMine"></div><div id="fmPub"></div>';
    seg(SEG);
  }
  function seg(v) {                                           // 회원사 서류와 공개된 공공기관 자료를 따로 보여 줍니다
    SEG = v; $('fmMine').hidden = v !== 'mine'; $('fmPub').hidden = v !== 'pub';
    w.querySelectorAll('[data-act="seg"]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.v === v); });
    if (v === 'mine' && w.style.display === 'block') enter();
    if (v === 'pub') PUB.mount($('fmPub'), dlg, { esc: esc, ko: ko, uniq: uniq, ymd: ymd, flat: flat, terms: terms, reOf: reOf, hl: hl, cut: cut, headOf: headOf, top: top, RE: RE, years: years, yearOf: yearOf });
  }
  function load(ro) {
    ro = ro === true; if (LD) return; var me = LD = {};                         // 불러오는 중에 자료 구분을 오가도 한 번만 부릅니다
    $('fmMine').innerHTML = '<div class="lw-card lw-empty">서류를 불러오는 중입니다.</div>';
    (ro ? M().form({ act: 'list' }) : V.call({ t: 'list' })).then(function (d) {
      var u = bytes(d.z);
      return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).json().then(function (T) { if (LD !== me) return; LD = null; RO = ro; ITEMS = d.items.map(dress); TEXT = T; ARTS = {}; draw(); });
    }).catch(function (e) {
      if (LD !== me) return; LD = null;
      if (ro && /알 수 없는 요청/.test(e.message)) return V.gate($('fmMine'), '회원사 자료', function () { load(); });      // 구글 코드가 옛 버전이면 전처럼 비밀번호로
      $('fmMine').innerHTML = '<div class="lw-card lw-empty">' + esc(e.message) + ' <button type="button" data-act="reload">다시 불러오기</button></div>';
    });
  }
  function bytes(b64) { var s = atob(b64), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

  function draw() {
    $('fmMine').innerHTML = '<div class="panel"><div class="lw-top"><input type="search" id="fmQ" placeholder="조항 찾기: 예) 경조휴가, 수습 3개월, 비밀유지" aria-label="조항 찾기">' +
      '<select id="fmCo" aria-label="회사"></select><select id="fmKind" aria-label="서류 종류">' + opts(KINDS, '', '모든 서류') + '</select><select id="fmYear" aria-label="연도"></select>' +
      '<button type="button" class="primary" data-act="cmp">각사별 비교</button>' + (!RO ? '<button type="button" data-act="up" id="fmUp" aria-expanded="false">서류 올리기</button><button type="button" data-act="lock">잠그기</button>' : document.body.classList.contains('sys-off') ? '' : '<button type="button" data-act="manage">자료 관리</button>') + '</div>' +
      '<div class="lw-hint" id="fmHint"></div></div><div id="fmForm"></div><div id="fmList"></div>';
    $('fmQ').addEventListener('input', list);
    $('fmCo').addEventListener('change', list); $('fmKind').addEventListener('change', list); $('fmYear').addEventListener('change', list);
    companies(); list();
  }
  function companies() {
    var s = $('fmCo'), v = s.value, C = {}; ITEMS.forEach(function (x) { C[x.ck] = x.nm; });
    var K = Object.keys(C).sort(function (a, b) { return ko(C[a], C[b]) || ko(a, b); });
    s.innerHTML = '<option value="">모든 회사</option>' + K.map(function (k, i) { return '<option value="' + i + '">' + esc(C[k]) + '</option>'; }).join('');
    s.value = K.indexOf(CKS[+v]) >= 0 && v !== '' ? String(K.indexOf(CKS[+v])) : ''; CKS = K;
    $('fmYear').innerHTML = years(ITEMS, $('fmYear').value);
  }
  // 연도는 기준일(취업규칙은 최근 개정일)의 연도입니다.
  function yearOf(x) { return (x.day || '').slice(0, 4) || NOYEAR; }
  function years(D, sel) {
    var Y = {}; D.forEach(function (x) { var y = yearOf(x); Y[y] = (Y[y] || 0) + 1; });
    var K = Object.keys(Y).sort(function (a, b) { return a === NOYEAR ? 1 : b === NOYEAR ? -1 : b - a; });
    return '<option value="">모든 연도</option>' + K.map(function (y) { return '<option value="' + y + '"' + (y === sel ? ' selected' : '') + '>' + (y === NOYEAR ? y : y + '년') + ' (' + Y[y].toLocaleString('ko-KR') + '건)</option>'; }).join('');
  }
  function meta(x) { return [x.kind, byOcr(x) ? '스캔본 인식(원본 확인)' : '', x.day ? '기준일 ' + ymd(x.day) : '', x.ext.toUpperCase() + ' ' + size(x.size), ymd(x.at) + ' 등록'].filter(Boolean).map(esc).join(' · '); }
  function list() {
    var q = terms($('fmQ').value), co = $('fmCo').value === '' ? '' : CKS[+$('fmCo').value], kind = $('fmKind').value, yr = $('fmYear').value, box = $('fmList');
    var D = ITEMS.filter(function (x) { return (!co || x.ck === co) && (!kind || x.kind === kind) && (!yr || yearOf(x) === yr); }).sort(function (a, b) { return ko(a.nm, b.nm) || ko(a.ck, b.ck) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || (a.at < b.at ? 1 : -1); });
    if (!q.length) {
      $('fmHint').textContent = ITEMS.length ? '회사 ' + uniq(D.map(function (x) { return x.ck; })).length + '곳, 서류 ' + D.length + '건' : '';
      box.innerHTML = D.length ? D.map(card).join('') : '<div class="lw-card lw-empty">' + (ITEMS.length ? '조건에 맞는 서류가 없습니다.' : '아직 올린 서류가 없습니다.' + (RO ? '' : ' 「서류 올리기」로 등록해 주세요.')) + '</div>';
      return;
    }
    var fq = q.map(flat), re = reOf(q), n = 0, docs = 0, html = '';
    D.forEach(function (x) {
      var pre = flat(x.nm + x.co + x.kind + x.title + x.tt + x.memo);
      var hit = arts(x.id).filter(function (a) { var t = flat(a.title + a.text), own = false; return fq.every(function (k) { var i = t.indexOf(k) >= 0; own = own || i; return i || pre.indexOf(k) >= 0; }) && own; });
      var named = !hit.length && fq.every(function (k) { return pre.indexOf(k) >= 0; });
      if (!hit.length && !named) return;
      docs++; n += hit.length;
      if (html.length > 1500000) return;
      html += named ? card(x) : '<div class="lw-card fm-doc" data-id="' + esc(x.id) + '"><div class="fm-h"><h3>' + hl(x.nm, re) + ' <small>' + hl(x.tt, re) + '</small></h3><span class="sh-meta">' + esc(x.kind) + (x.day ? ' · 기준일 ' + ymd(x.day) : '') + '</span><button type="button" data-act="view">전체 보기</button></div>' +
        hit.map(function (a) { return art(a, re, arts(x.id).indexOf(a)); }).join('') + '</div>';
    });
    $('fmHint').textContent = '서류 ' + docs + '건에서 조항 ' + n + '개를 찾았습니다.';
    box.innerHTML = html || '<div class="lw-card lw-empty">찾는 말이 모두 들어 있는 조항이 없습니다. 낱말을 줄여 보세요.</div>';
  }
  function art(a, re, i) {
    return '<div class="fm-art"><div class="fm-h"><b>' + hl(headOf(a), re) + '</b>' + (a.extra ? '<span class="sh-meta">' + esc(a.extra) + '</span>' : '') + (a.key ? '<button type="button" class="fm-sm" data-act="cmp" data-art="' + i + '">각사별 비교</button>' : '') + '</div><div class="fm-tx">' + hl(cut(a.text, re), re) + '</div></div>';
  }
  function card(x) {
    return '<div class="lw-card fm-doc" data-id="' + esc(x.id) + '"><div class="fm-h"><h3>' + esc(x.nm) + ' <small>' + esc(x.tt) + '</small></h3><button type="button" data-act="view"' + (x.len ? '' : ' disabled') + '>전체 보기</button>' + (RO ? '' : '<button type="button" data-act="get">내려받기</button><button type="button" data-act="edit">관리</button>') + '</div>' +
      '<div class="sh-meta">' + meta(x) + '</div>' + (info(x) ? '<p>' + esc(info(x)) + '</p>' : '') +
      (x.len ? '' : '<div class="fm-warn">글자를 읽지 못한 파일이라 검색과 비교에 나오지 않습니다.' + (RO ? '' : ' 「관리」에서 본문을 붙여 넣으면 나옵니다.') + '</div>' + (!RO && /^(pdf|jpe?g|png)$/.test(x.ext) ? '<div class="fm-scan"><button type="button" data-act="scan">스캔본 글자 읽기</button><span class="sh-msg" role="status"></span></div>' : '')) + '<div class="fm-edit"></div></div>';
  }

  // ---------- 올리기 ----------
  function guess(n) {
    return /취업\s*규칙/.test(n) ? '취업규칙' : /단체\s*협약|단협/.test(n) ? '단체협약' : /합의/.test(n) && /유연|탄력|선택적?\s*근[로무]|재량|간주|시차\s*출퇴근|재택|원격/.test(n) ? '유연근무제 합의서' :
      /개인\s*정보/.test(n) ? '개인정보 수집·이용 동의서' : /보안|비밀|기밀/.test(n) ? '보안서약서' : /근로\s*계약|연봉\s*계약|임금\s*계약/.test(n) ? '근로계약서' : /동의/.test(n) ? '각종 동의서' : '기타 서류';
  }
  function form() {
    var f = $('fmForm'), on = !f.innerHTML; $('fmUp').setAttribute('aria-expanded', on);
    if (!on) { if (!busy) { f.innerHTML = ''; PICK = []; } return; }
    f.innerHTML = '<form class="lw-card sh-form" autocomplete="off"><h2>서류 올리기</h2>' +
      '<label>회사<input id="fmNewCo" maxlength="60" required placeholder="회사명"><small><b>자료 업로드 시 회사명은 자동으로 이니셜 처리됩니다.</b> 원본 파일은 그대로 보관됩니다.</small></label>' +
      '<div class="sh-row fm-co"><label>업종(선택)<input id="fmBiz" maxlength="60" placeholder="예) 제조업"></label><label>상시근로자수(선택)<input id="fmNum" maxlength="60" inputmode="numeric" placeholder="예) 120"></label><label>비고(그룹 등, 선택)<input id="fmNote" maxlength="300"></label></div>' + NAVER + '<div class="fm-firm" id="fmFirm" role="status">' + ASK + '</div>' +
      '<label>파일(여러 개 선택할 수 있습니다)<input type="file" id="fmFile" multiple accept="' + EXTS.map(function (e) { return '.' + e; }).join(',') + '"><small>한글(hwp·hwpx), 워드(docx), PDF, 엑셀, 텍스트는 본문까지 검색됩니다. 스캔한 PDF와 사진(jpg·png)은 이 컴퓨터 안에서 글자를 읽어 검색되게 합니다. 쪽수가 많으면 시간이 걸립니다. 옛 형식(doc·xls·ppt)은 보관만 됩니다. 파일마다 20MB까지</small></label>' +
      '<div id="fmPick"></div><div class="sh-acts"><button type="submit" class="primary">올리기</button><button type="button" data-act="up">닫기</button><span class="sh-msg" id="fmMsg" role="status"></span></div></form>';
    $('fmFile').addEventListener('change', function () { PICK = [].map.call(this.files, function (x) { var n = x.name.normalize('NFC'); return { f: x, name: n, kind: guess(n), title: n.replace(/\.[^.]+$/, '').slice(0, 100), day: '', st: '' }; }); picks(); PICK.forEach(function (p) { p.wait = dated(p); }); });
    $('fmPick').addEventListener('change', function (e) {
      var c = e.target.closest('[data-i]'), p = c && PICK[+c.dataset.i], k = e.target.dataset.f; if (!p || !k) return;
      p[k] = e.target.value;
      if (k === 'kind') { if (p.kind === KINDS[0]) p.wait = dated(p); else { if (p.day === p.auto) p.day = ''; p.hint = ''; hint(p); } }
      if (k === 'day') { p.auto = ''; p.hint = ''; hint(p); }
    });
    f.querySelector('form').addEventListener('submit', send);
    $('fmNewCo').addEventListener('change', function () {     // 이미 올린 회사면 빈칸을 지난번에 적은 값으로 채웁니다
      var k = same(this.value);
      if (SENT && SENT !== k) { SENT = ''; ['fmBiz', 'fmNum', 'fmNote'].forEach(function (i) { $(i).value = ''; }); }      // 앞에 올린 회사의 값이 다른 회사에 남지 않게
      for (var i in AUTO) if ($(i).value === AUTO[i]) $(i).value = '';      // 저절로 채운 값은 회사가 바뀌면 지웁니다(직접 고친 값은 둠)
      AUTO = {};
      var x = this.value.trim() && ITEMS.filter(function (y) { return y.ck === k && y.memo; })[0];
      if (x) [['fmBiz', x.biz], ['fmNum', x.num], ['fmNote', x.note]].forEach(function (v) { if (!$(v[0]).value) $(v[0]).value = v[1]; });
      firm(this.value);
    });
    $('fmNewCo').focus();
  }
  // ---------- 취업규칙의 최근 개정일 ----------
  // 1) 「개정」 바로 앞이나 뒤에 붙은 연월일 가운데 가장 늦은 날. 일(日)이 없는 날짜와 법령의 개정일은 쓰지 않습니다
  // 2) 없으면 부칙마다 머리의 날짜 → 제정일 → 첫 시행일 순서로 하나씩 고르고, 그 가운데 가장 늦은 날(노무사님 요청)
  // 3) 그것도 없으면 부칙 밖의 제정일
  // → { day, src: 찾은 글귀, by: '개정일' | '부칙의 날짜' | '제정일' | '부칙의 시행일' }, 없으면 { day: '' }
  var D8 = "(?:(?:19|20)\\d\\d|['’‘]\\d\\d)\\s*(?:년|[.\\/-])\\s*\\d{1,2}\\s*(?:월|[.\\/-])\\s*\\d{1,2}(?!\\d)\\s*(?:일|\\.)?", GAP = '[\\s:：|<>〈〉《》()\\[\\]·,.~-]*';
  function iso(s) {
    var m = /(\d{4}|\d\d)\D+(\d{1,2})\D+(\d{1,2})/.exec(s), y = +m[1] < 100 ? 2000 + +m[1] : +m[1], d = new Date(Date.UTC(y, m[2] - 1, +m[3]));
    return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3] ? d.toISOString().slice(0, 10) : '';
  }
  var LAW = /(?:[가-힣]법|법률|시행령|시행규칙|고시)[^가-힣]*(?:제\s*\d+\s*호)?[^가-힣]*$/, NTH = '(?:제?\\s*\\d+\\s*차)?';
  function lawful(t, at) { return LAW.test(t.slice(Math.max(0, at - 40), at).split('\n').pop()); }
  function quote(s) { return s.replace(/\s+/g, ' ').trim(); }
  function near(t, word) {                                  // word(개정, 제정)에 붙은 날짜 가운데 가장 늦은 날
    var best = { day: '' }, m, re = new RegExp(word, 'g');
    var after = new RegExp('^' + word + '\\s*(?:일자|일)?' + GAP + NTH + GAP + '((?:' + D8 + '[\\s,·]*)+)'), before = new RegExp('(' + D8 + ')\\s*(?:부터|부로|자로|자|에)?' + GAP + NTH + GAP + '(?:전부|전면|일부)?\\s*$');
    var other = new RegExp('^' + GAP + NTH + '\\s*(?:전부|전면|일부)?\\s*(?:시행|제정|개정)(?!\\s*(?:일자|일)?' + GAP + D8 + ')');
    function put(raw, at, end) {
      if (lawful(t, at)) return;
      (raw.match(new RegExp(D8, 'g')) || []).forEach(function (x) { var d = iso(x); if (d > best.day) best = { day: d, src: quote(t.slice(at, end)), by: word + '일' }; });
    }
    while ((m = re.exec(t))) {
      var tail = t.slice(m.index, m.index + 400), a = after.exec(tail), head = t.slice(Math.max(0, m.index - 60), m.index), b = before.exec(head);
      if (/^..(?:된|되|법|\s*(?:근로|법률))/.test(tail)) continue;
      if (a && !other.test(tail.slice(a[0].length))) put(a[1], m.index, m.index + a[0].length);
      else if (b) put(b[1], m.index - head.length + b.index, m.index + 2);
    }
    return best;
  }
  function addenda(t) {                                     // 부칙마다 날짜 하나
    var at = [], m, re = /(?:^|\n)[ \t]*[<(\[〈【]?[ \t]*부[ \t]*칙(?![가-힣])/g; while ((m = re.exec(t))) at.push(m.index);
    var top = new RegExp('^\\s*[<(\\[〈【]?\\s*부[ \\t]*칙[\\s:<>〈〉()\\[\\]【】,.-]*(?:제\\s*\\d+\\s*호[\\s,]*)?(' + D8 + ')(?!\\s*(?:부터|부로|자로|에)?\\s*(?:시행|적용|부터|제정))');
    var eff = new RegExp('시행(?:일자|일)?[^\\S\\n]*[)）]?[^\\S\\n]*[:：]?[^\\S\\n]*(' + D8 + ')|(' + D8 + ')\\s*(?:부터|부로|자로|에)?\\s*(?:효력[^\\n]{0,12})?시행', 'g');
    return at.map(function (a, i) {
      var p = t.slice(a, at[i + 1]), h = top.exec(p), n, x; if (h && iso(h[1])) return { day: iso(h[1]), src: quote(h[0]), by: '부칙의 날짜' };
      n = near(p, '제정'); if (n.day) return n;
      for (eff.lastIndex = 0; (x = eff.exec(p));) if (iso(x[1] || x[2]) && !lawful(p, x.index)) return { day: iso(x[1] || x[2]), src: quote(x[0]), by: '부칙의 시행일' };
      return { day: '' };
    }).reduce(function (a, b) { return b.day > a.day ? b : a; }, { day: '' });
  }
  function revised(text) {
    var t = String(text).normalize('NFC').replace(/[^\S\n]+/g, ' '), r = near(t, '개정');
    if (!r.day) r = addenda(t);
    return r.day ? r : near(t, '제정');
  }
  function told(r) {
    if (!r.day) return '본문과 부칙에서 개정일이나 제정일을 찾지 못했습니다. 기준일을 직접 입력해 주세요.';
    return (r.by === '개정일' ? '본문의 「' : '개정일이 적혀 있지 않아 「') + r.src.slice(0, 60) + '」에서 ' + (r.by === '개정일' ? '최근 개정일' : r.by) + ' ' + ymd(r.day) + '을 넣었습니다. 맞는지 확인해 주세요.';
  }
  function ext(n) { return (/\.([a-z0-9]+)$/i.exec(n) || ['', ''])[1].toLowerCase(); }
  function read(p) { return p.pages || (p.pages = p.f.size > MAX ? Promise.resolve([]) : extract(p.f, ext(p.name)).then(async function (g) {
    var x = ext(p.name); if (!scanned(g, x)) return g;
    try { g = await ocr(new Uint8Array(await p.f.arrayBuffer()), x, g, function (t) { p.scan = t; hint(p); }, function () { return PICK.indexOf(p) >= 0; }); p.scan = g.length ? OCRED : ''; }
    catch (e) { p.scan = '스캔본의 글자를 읽지 못했습니다.'; }
    hint(p); return g;
  }).catch(function (e) { p.pages = null; throw e; })); }
  // ---------- 스캔본 글자 인식(ocr.js, 이 브라우저 안에서만) ----------
  var MARK = '[스캔본에서 읽은 글]', OCRED = '스캔본에서 글자를 읽었습니다. 잘못 읽은 글자가 있을 수 있으니 인용할 때는 원본을 확인해 주세요.', OCRJS = null;
  function byOcr(x) { return !!TEXT[x.id] && String(TEXT[x.id][0]).indexOf(MARK) === 0; }
  function weak(t) { return (String(t).match(/[가-힣A-Za-z]/g) || []).length < 20; }
  function scanned(g, x) { return /^(jpe?g|png)$/.test(x) || x === 'pdf' && g.filter(weak).length * 2 >= g.length; }        // 글자가 거의 없는 쪽이 절반 이상인 PDF
  function ocrjs() { return window.NLRC_OCR ? Promise.resolve() : (OCRJS = OCRJS || new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'ocr.js?v=20270103a'; s.onload = ok; s.onerror = function () { OCRJS = null; s.remove(); no(new Error('글자 인식 도구를 불러오지 못했습니다.')); }; document.head.appendChild(s); })); }
  async function ocr(u, x, g, tell, on) {
    tell('스캔본의 글자를 읽을 준비를 하는 중입니다.');
    await ocrjs();
    var out = await window.NLRC_OCR(u, x, g, { on: on, step: function (n, all) { tell('스캔본의 글자를 읽는 중입니다. ' + all + '쪽 가운데 ' + n + '쪽을 읽었습니다.'); } });
    if (out.length) out[0] = MARK + '\n' + out[0];
    return out;
  }
  // 이미 올린 스캔본: 원본을 받아 글자를 읽고 검색용 본문으로 저장합니다
  function scan(b, x, c) {
    var m = c.querySelector('.fm-scan .sh-msg'), tell = function (t, ok) { if (m.isConnected) say(m, t, ok); };
    lockBtns(c, true); tell('원본을 받는 중입니다.', true);
    V.call({ t: 'get', id: x.id }).then(async function (d) {
      var u = bytes(d.data), g = await ocr(u, x.ext, await extract(new Blob([u]), x.ext), function (t) { tell(t, true); }, function () { return !!ITEMS; });
      if (!g.length) throw new Error('읽을 수 있는 글자가 없습니다.');
      return V.call({ t: 'text', id: x.id, pages: g }).then(function (d) { if (!ITEMS) return; ITEMS[ITEMS.indexOf(x)] = dress(d.item); TEXT[x.id] = g; delete ARTS[x.id]; companies(); list(); });
    }).catch(function (e) { if (m.isConnected) { lockBtns(c, false); c.querySelector('[data-act=view]').disabled = true; } tell(e.message); });
  }
  // 고른 파일이 취업규칙이면 기준일을 채웁니다. 직접 적은 날짜는 건드리지 않습니다
  async function dated(p) {
    if (p.done || p.kind !== KINDS[0] || p.day && p.day !== p.auto) return;
    p.hint = '최근 개정일을 찾는 중입니다.'; hint(p);
    try {
      var g = await read(p), r = revised(g.join('\n'));
      if (p.kind !== KINDS[0]) return;
      if (p.day && p.day !== p.auto) p.hint = '';
      else { p.day = p.auto = r.day; p.hint = g.length ? told(r) : '글자를 읽지 못하는 파일입니다. 기준일을 직접 입력해 주세요.'; }
    } catch (e) { p.hint = '파일을 읽지 못했습니다. 기준일을 직접 입력해 주세요.'; }
    hint(p);
  }
  function hints(p) { return [p.scan, p.hint].filter(Boolean).join(' '); }
  function hint(p) {
    var c = $('fmPick') && $('fmPick').querySelector('[data-i="' + PICK.indexOf(p) + '"]'); if (!c) return;
    c.querySelector('[data-f=day]').value = p.day; c.querySelector('.fm-hint').textContent = hints(p);
  }
  // 회사명으로 공개 자료를 찾아 빈칸을 채웁니다. 이름이 같은 사업장이 여럿이면 고르게 하고, 없으면 비워 둡니다
  var FIRM = null, FQ = 0, AUTO = {}, FP = null;       // ASK: 찾는 동안 아래 단추가 밀려 눌리지 않는 일이 없게 늘 한 줄을 차지합니다
  var ASK = '회사명을 적으면 근로복지공단과 국민연금공단의 공개 자료에서 업종과 상시근로자수를 찾아 채웁니다.';
  function firm(name) {
    var q = ++FQ, box = $('fmFirm'); box.textContent = ASK; FIRM = FP = null;
    if (!window.NLRC_FIRMS || !name.trim() || $('fmBiz').value && $('fmNum').value) return;
    box.textContent = '업종과 상시근로자수를 찾는 중입니다.';
    FP = window.NLRC_FIRMS.find(name).then(function (d) {
      if (q !== FQ || !$('fmFirm')) return;
      FIRM = d;
      if (!d.rows.length) { box.textContent = '근로복지공단과 국민연금공단 공개 자료에서 이 회사를 찾지 못해 비워 두었습니다. 위 버튼으로 네이버에서 확인해 주세요.'; return; }
      if (d.rows.length === 1) return fill(0);
      box.innerHTML = '이름이 같은 사업장이 ' + d.rows.length + '곳입니다. 맞는 곳을 선택하면 채워집니다.<div class="fm-firms">' + d.rows.slice(0, 200).map(function (f, i) { return '<button type="button" data-act="firm" data-i="' + i + '">' + esc([f.name, f.addr, f.n.toLocaleString('ko-KR') + '명', f.biz].filter(Boolean).join(' · ')) + '</button>'; }).join('') + '</div>' + (d.rows.length > 200 ? '인원이 많은 200곳만 보입니다.' : '');
    }).catch(function (e) { if (q === FQ && $('fmFirm')) box.textContent = e.message + ' 위 버튼으로 네이버에서 확인해 주세요.'; });
  }
  function on(d) { var m = /^(\d{4})-(\d{2})$/.exec(d); return m ? m[1] + '. ' + +m[2] + '.' : ymd(d); }      // 국민연금공단 자료는 달까지만 있습니다
  function fill(i) {
    var f = FIRM.rows[i], many = FIRM.rows.length > 1;
    if (many || !$('fmBiz').value) AUTO.fmBiz = $('fmBiz').value = f.biz;
    if (many || !$('fmNum').value) AUTO.fmNum = $('fmNum').value = f.n.toLocaleString('ko-KR') + '명(' + f.src.tag + ', ' + on(f.src.day) + ')';
    $('fmFirm').innerHTML = esc(f.name + (f.addr ? ' · ' + f.addr : '')) + '의 값으로 채웠습니다. 출처는 <a href="' + esc(f.src.url) + '" target="_blank" rel="noopener">' + esc(f.src.name) + '</a>(' + on(f.src.day) + ' 기준)이며, ' + esc(f.src.what) + ' 근로기준법의 상시근로자수와 다를 수 있습니다.';
  }
  function picks() {
    $('fmPick').innerHTML = PICK.map(function (p, i) {
      return '<div class="fm-pick" data-i="' + i + '"><div class="sh-row"><label>제목<input data-f="title" maxlength="100" value="' + esc(p.title) + '"></label><label>종류<select data-f="kind" aria-label="종류">' + opts(KINDS, p.kind) + '</select></label><label>기준일(선택)<input type="date" data-f="day" value="' + p.day + '"></label></div><div class="sh-meta">' + esc(p.name) + ' · ' + size(p.f.size) + ' <span class="sh-msg' + (p.bad ? '' : ' ok') + '">' + esc(p.st) + '</span></div><div class="fm-hint" role="status">' + esc(hints(p)) + '</div></div>';
    }).join('');
  }
  function b64(file) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = function () { no(new Error('파일을 읽지 못했습니다.')); }; r.readAsDataURL(file); }); }
  async function extract(file, ext, notes) {      // notes: 각주를 달린 자리에 표시(의견서 찾기)
    if (!SHR || !/^(hwp|hwpx|docx|pdf|txt|xlsx|pptx)$/.test(ext)) return [];
    var L = await SHR.textLib();
    try { return await L.extract(new Uint8Array(await file.arrayBuffer()), ext, notes); } catch (e) { if (e.retry) throw e; return []; }        // 암호가 걸렸거나 깨진 파일
  }
  async function firstTop(file, ext) { try { return await (await SHR.textLib()).top(new Uint8Array(await file.arrayBuffer()), ext); } catch (e) { return []; } }      // 첫 장 위쪽의 글(의견서 날짜)
  async function send(e) {
    e.preventDefault();
    if (busy) return;
    var co = $('fmNewCo').value.normalize('NFC').trim(), todo = PICK.filter(function (p) { return !p.done; }), n = 0, bad = 0;
    if (!co) return say($('fmMsg'), '회사명을 적어 주세요.');
    if (!todo.length) return say($('fmMsg'), '파일을 선택해 주세요.');
    $('fmPick').querySelectorAll('[data-f]').forEach(function (i) { PICK[+i.closest('[data-i]').dataset.i][i.dataset.f] = i.value; });
    busy = true; w.querySelector('#fmForm button[type=submit]').disabled = true;
    say($('fmMsg'), '올릴 준비를 하는 중입니다.', true);
    await FP;                                                 // 업종·상시근로자수를 찾는 중이면 끝난 뒤에 읽습니다
    if (!ITEMS) { busy = false; return; }
    var biz = $('fmBiz').value, num = $('fmNum').value, note = $('fmNote').value;      // 올리는 동안 칸을 고쳐도 섞이지 않게
    var over = function (x) { if (window.NLRC_BAR) window.NLRC_BAR.over(x); };
    for (var k = 0; k < todo.length; k++) {
      var p = todo[k];
      p.bad = false; p.st = '올리는 중입니다'; if ($('fmPick')) picks();
      say($('fmMsg'), todo.length + '개 가운데 ' + (k + 1) + '번째 파일을 올리는 중입니다. 창을 닫지 마세요.', true); if (window.NLRC_BAR) window.NLRC_BAR.each(k, todo.length, '파일 올리는 중');
      try {
        if (EXTS.indexOf(ext(p.name)) < 0) throw new Error('올릴 수 없는 파일 형식입니다.');
        if (!p.f.size) throw new Error('빈 파일입니다.');
        if (p.f.size > MAX) throw new Error('파일이 20MB를 넘습니다.');
        if (ITEMS.some(function (x) { return x.ck === same(co) && x.orig === p.name && x.size === p.f.size; })) throw new Error('이 회사에 이름과 크기가 같은 파일이 이미 있어 올리지 않았습니다.');
        if (p.wait) await p.wait;
        var pages = await read(p), d = await V.call({ t: 'add', co: co, kind: p.kind, title: p.title, day: p.day, memo: pack(biz, num, note, p.kind), file: p.name, data: await b64(p.f), pages: pages });
        if (!ITEMS) return over(true);                        // 올리는 사이 잠김
        ITEMS.unshift(dress(d.item)); if (pages.length) TEXT[d.item.id] = pages;
        p.done = true; n++; p.st = d.item.len ? '올렸습니다' : '올렸습니다. 글자를 읽지 못해 보관만 됩니다';
      } catch (err) { if (!ITEMS) return over(true); p.bad = true; bad++; p.st = err.message; }
      picks();
    }
    over(bad && !n);
    busy = false; w.querySelector('#fmForm button[type=submit]').disabled = false;
    if (n) SENT = same(co);
    say($('fmMsg'), n + '개를 올렸습니다.' + (bad ? ' ' + bad + '개는 올리지 못했습니다. 파일별 안내를 확인해 주세요.' : ''), !bad);
    companies(); list();
  }

  // ---------- 고치기 ----------
  function edit(x, c) {
    var b = c.querySelector('.fm-edit');
    if (b.innerHTML) { b.innerHTML = ''; return; }
    var look = !x.day && x.kind === KINDS[0] && TEXT[x.id], rv = look ? revised(shown(x)) : { day: '' };
    b.innerHTML = '<div class="sh-form"><div class="sh-row"><label>제목<input data-f="title" maxlength="100" value="' + esc(x.tt) + '"></label><label>회사(바꿀 때만 적기)<input data-f="co" maxlength="60" placeholder="' + esc(x.nm) + '"></label><label>종류<select data-f="kind">' + opts(KINDS, x.kind) + '</select></label><label>기준일<input type="date" data-f="day" value="' + esc(x.day || rv.day) + '"></label></div>' + (look ? '<div class="fm-hint">' + esc(told(rv)) + '</div>' : '') +
      '<div class="sh-row fm-co"><label>업종<input data-f="biz" maxlength="60" value="' + esc(x.biz) + '"></label><label>상시근로자수<input data-f="num" maxlength="60" inputmode="numeric" value="' + esc(x.num) + '"></label><label>비고(그룹 등)<input data-f="note" maxlength="300" value="' + esc(x.mm) + '"></label></div>' + NAVER + '<label>검색용 본문<textarea rows="8" class="fm-body"></textarea><small>검색과 비교에 쓰는 글입니다. 고쳐도 원본 파일은 바뀌지 않습니다.</small></label>' +
      '<div class="sh-acts"><button type="button" class="primary" data-act="save">저장</button><button type="button" data-act="edit">닫기</button><span class="sp"></span><button type="button" class="sh-del" data-act="del">삭제</button><span class="sh-msg" role="status"></span></div></div>';
    b.querySelector('.fm-body').value = shown(x);
  }
  function shown(x) { return masker(x.co)((TEXT[x.id] || []).join('\n')); }
  function save(x, c) {
    var req = { t: 'edit', id: x.id }, m = c.querySelector('.fm-edit .sh-msg'), body = c.querySelector('.fm-body').value, was = shown(x);
    c.querySelectorAll('[data-f]').forEach(function (i) { req[i.dataset.f] = i.value; });
    if (!req.co.trim()) req.co = x.co; if (req.title === x.tt) req.title = x.title; req.memo = pack(req.biz, req.num, req.note === x.mm ? x.note : req.note, req.kind);     // 고치지 않은 칸은 적었던 원래 값을 지킵니다
    lockBtns(c, true); say(m, '저장하는 중입니다.', true);
    V.call(req).then(function (d) {
      if (body === was) return d;
      return V.call({ t: 'text', id: x.id, pages: body.trim() ? [body] : [] }).then(function (d) { if (body.trim()) TEXT[x.id] = [body]; else delete TEXT[x.id]; delete ARTS[x.id]; return d; });
    }).then(function (d) { if (!ITEMS) return; ITEMS[ITEMS.indexOf(x)] = dress(d.item); delete ARTS[x.id]; companies(); list(); }).catch(function (e) { lockBtns(c, false); say(m, e.message); });
  }
  function lockBtns(c, on) { c.querySelectorAll('button').forEach(function (b) { b.disabled = on; }); }
  function del(b, x, c) {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 삭제'; return; }
    lockBtns(c, true);
    V.call({ t: 'del', id: x.id }).then(function () { if (!ITEMS) return; ITEMS.splice(ITEMS.indexOf(x), 1); delete TEXT[x.id]; delete ARTS[x.id]; companies(); list(); }).catch(function (e) { lockBtns(c, false); say(c.querySelector('.fm-edit .sh-msg'), e.message); });
  }
  function down(b, x) {
    var t = b.textContent; b.disabled = true; b.textContent = '받는 중'; b.title = '';
    V.call({ t: 'get', id: x.id }).then(function (d) {
      var a = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes(d.data)], { type: 'application/octet-stream' }));
      a.href = url; a.download = d.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      b.textContent = t;
    }).catch(function (e) { b.textContent = '다시 받기'; b.title = e.message; }).then(function () { b.disabled = false; });
  }

  // ---------- 팝업: 전체 보기 ----------
  function top(t, sub) { return '<div class="fm-top"><b id="fmT">' + t + '</b><span class="sh-meta">' + (sub || '') + '</span><button type="button" class="fm-x" data-act="close" aria-label="닫기">×</button></div>'; }
  function view(x) {
    dlg.className = ''; dlg.innerHTML = top(esc(x.nm) + ' ' + esc(x.tt), meta(x)) + '<div class="fm-bd" data-id="' + esc(x.id) + '">' + arts(x.id).map(function (a, i) {
      return '<div class="fm-art"><div class="fm-h"><b>' + esc(headOf(a)) + '</b>' + (a.key ? '<button type="button" class="fm-sm" data-act="cmp" data-art="' + i + '">각사별 비교</button>' : '') + '</div><div class="fm-tx">' + esc(a.text) + '</div></div>';
    }).join('') + '</div>';
    if (!dlg.open) dlg.showModal();
  }

  // ---------- 팝업: 각사별 비교 ----------
  // 업종·상시근로자수는 서류에 적힌 값이고, 비어 있으면 같은 회사의 가장 최근 서류에 적힌 값을 씁니다
  function of(x, f) { return x[f] || (ITEMS.filter(function (y) { return y.ck === x.ck && y[f]; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; })[0] || {})[f] || ''; }
  var NONE = '적지 않음', SIZES = [['5명 미만', 0, 5], ['5명 이상 10명 미만', 5, 10], ['10명 이상 30명 미만', 10, 30], ['30명 이상 50명 미만', 30, 50], ['50명 이상 100명 미만', 50, 100], ['100명 이상 300명 미만', 100, 300], ['300명 이상', 300, Infinity]];
  function sizeOf(x) {                                       // 「17,667명(근로복지공단 …)」처럼 적힌 값의 첫 숫자
    var v = of(x, 'num'), m = /(\d[\d,]*(?:\.\d+)?)\s*(만|천)?\s*(?:명|인)?\s*(미만)?/.exec(v); if (!m) return NONE;
    var n = +m[1].replace(/,/g, '') * (m[2] === '만' ? 10000 : m[2] === '천' ? 1000 : 1) - (m[3] ? 1 : 0);
    return SIZES.filter(function (z) { return n >= z[1] && n < z[2]; })[0][0];
  }
  function fits(x) {
    return (!CMP.biz.length || CMP.biz.indexOf(of(x, 'biz') || NONE) >= 0) && (!CMP.size || sizeOf(x) === CMP.size) && (!CMP.year || yearOf(x) === CMP.year);
  }
  function filters() {                                       // 지금 고른 종류의 서류에 있는 업종과 인원 구간만 보여 줍니다
    var D = ITEMS.filter(function (x) { return x.len && (!CMP.kind || x.kind === CMP.kind); }), B = {}, Z = {};
    D.forEach(function (x) { var b = of(x, 'biz') || NONE, z = sizeOf(x); (B[b] = B[b] || {})[x.ck] = 1; (Z[z] = Z[z] || {})[x.ck] = 1; });
    function n(o) { return Object.keys(o).length; }
    function o(v, t, c, sel) { return '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(t) + ' (' + n(c) + '개사)</option>'; }
    var b = Object.keys(B).filter(function (k) { return k !== NONE; }).sort(ko).concat(B[NONE] ? [NONE] : []);
    CMP.biz = CMP.biz.filter(function (k) { return B[k]; });
    if (CMP.size && !Z[CMP.size]) CMP.size = '';
    if (CMP.year && !D.some(function (x) { return yearOf(x) === CMP.year; })) CMP.year = '';
    $('cmYear').innerHTML = years(D, CMP.year);
    $('cmBiz').innerHTML = '<legend>업종 <small>선택하지 않으면 모든 업종</small></legend>' + b.map(function (k) { return '<label><input type="checkbox" value="' + esc(k) + '"' + (CMP.biz.indexOf(k) >= 0 ? ' checked' : '') + '>' + esc(k) + ' (' + n(B[k]) + '개사)</label>'; }).join('');
    $('cmSize').innerHTML = '<option value="">모든 인원</option>' + SIZES.map(function (z) { return z[0]; }).concat(NONE).filter(function (z) { return Z[z]; }).map(function (z) { return o(z, z, Z[z], CMP.size); }).join('');
  }
  function pool() { return ITEMS.filter(function (x) { return x.len && (!CMP.kind || x.kind === CMP.kind) && fits(x); }).sort(function (a, b) { return ko(a.nm, b.nm) || ko(a.ck, b.ck) || (a.at < b.at ? 1 : -1); }); }
  function keysOf(D) {                                       // 조항 이름마다 몇 개 회사에 있는지
    var m = {};
    D.forEach(function (x) { arts(x.id).forEach(function (a) { if (a.key) { m[a.key] = m[a.key] || {}; m[a.key][x.ck] = 1; } }); });
    return Object.keys(m).map(function (k) { return [k, Object.keys(m[k]).length]; }).sort(function (a, b) { return b[1] - a[1] || ko(a[0], b[0]); });
  }
  // 한 서류에서 고른 조항을 찾습니다. 제목이 같은 뜻이면 그것을, 없으면 본문에 그 말이 나오는 조항을 셋까지
  function pick(x) {
    var A = arts(x.id).filter(function (a) { return !a.extra; }), hit, re;
    if (CMP.word) {
      var k = flat(CMP.word); hit = A.filter(function (a) { return flat(a.title).indexOf(k) >= 0; });
      return hit.length ? [hit, false] : [A.filter(function (a) { return flat(a.text).indexOf(k) >= 0; }).slice(0, 3), true];
    }
    hit = A.filter(function (a) { return a.key === CMP.key; }); re = RE[CMP.key];
    return hit.length ? [hit, false] : [re ? A.filter(function (a) { return re.test(a.text); }).slice(0, 3) : [], true];
  }
  function compare(k, kind) {
    CMP = { key: k || '', kind: kind === undefined ? KINDS[0] : kind, word: '', off: {}, biz: [], size: '', year: '' };
    if (!pool().length) { var h = KINDS.filter(function (c) { return ITEMS.some(function (x) { return x.len && x.kind === c; }); })[0]; CMP.kind = h || CMP.kind; }
    dlg.className = 'wide';
    dlg.innerHTML = top('각사별 비교', '같은 조항을 회사별로 나란히 봅니다') + '<div class="fm-ctl"><label>서류<select id="cmKind">' + opts(KINDS, CMP.kind, '모든 서류') + '</select></label><label>상시근로자수<select id="cmSize"></select></label><label>연도<select id="cmYear"></select></label><label>조항<select id="cmKey"></select></label><label>직접 찾기<input type="search" id="cmWord" placeholder="예) 경조금"></label></div><fieldset class="fm-biz" id="cmBiz"></fieldset><div class="fm-chips" id="cmCo"></div><div class="fm-bd" id="cmBody"></div>';
    $('cmKind').addEventListener('change', function () { CMP.kind = this.value; CMP.off = {}; filters(); keys(); show(); });
    $('cmBiz').addEventListener('change', function () { CMP.biz = [].map.call(this.querySelectorAll('input:checked'), function (c) { return c.value; }); keys(true); show(); });
    $('cmSize').addEventListener('change', function () { CMP.size = this.value; keys(true); show(); });
    $('cmYear').addEventListener('change', function () { CMP.year = this.value; keys(true); show(); });
    $('cmKey').addEventListener('change', function () { CMP.key = this.value; CMP.word = $('cmWord').value = ''; show(); });
    $('cmWord').addEventListener('input', function () { CMP.word = this.value.trim(); show(); });
    filters(); keys(); show();
    if (!dlg.open) dlg.showModal();
  }
  function keys(stay) {                                      // stay: 업종·인원을 바꿔도 보던 조항을 그대로 둡니다
    var K = keysOf(pool());
    if (stay && CMP.key && !K.some(function (k) { return k[0] === CMP.key; })) K.push([CMP.key, 0]);
    if (!K.some(function (k) { return k[0] === CMP.key; })) CMP.key = K.length ? K[0][0] : '';
    $('cmKey').innerHTML = K.map(function (k) { return '<option value="' + esc(k[0]) + '"' + (k[0] === CMP.key ? ' selected' : '') + '>' + esc(k[0]) + ' (' + k[1] + '개사)</option>'; }).join('');
  }
  function show() {
    var D = pool(), none = [], cols = [], re = CMP.word ? reOf([CMP.word]) : null;
    $('cmCo').innerHTML = D.map(function (x) { return '<button type="button" class="tab sm' + (CMP.off[x.id] ? '' : ' on') + '" data-act="co" data-id="' + esc(x.id) + '" aria-pressed="' + !CMP.off[x.id] + '">' + esc(x.nm) + (D.filter(function (y) { return y.nm === x.nm; }).length > 1 ? ' · ' + esc(x.tt) : '') + '</button>'; }).join('');
    D.forEach(function (x) {
      if (CMP.off[x.id]) return;
      var r = pick(x); if (!r[0].length) return none.push(x);
      cols.push('<section class="fm-col"><h4>' + esc(x.nm) + '<small>' + esc(x.tt) + (x.day ? ' · ' + ymd(x.day) : '') + (info(x) ? '<br>' + esc(info(x)) : '') + (byOcr(x) ? '<br>스캔본에서 읽은 글(원본 확인)' : '') + '</small></h4>' + (r[1] ? '<div class="fm-warn">제목이 같은 조항은 없고, 본문에 관련 문구가 있는 조항입니다.</div>' : '') +
        r[0].map(function (a) { return '<div class="fm-art"><b>' + hl(headOf(a), re) + '</b><div class="fm-tx">' + hl(a.text, re) + '</div></div>'; }).join('') + '</section>');
    });
    $('cmBody').innerHTML = (cols.length ? (RO ? '' : '<div class="fm-send"><button type="button" data-send="forms">공유</button></div>') + '<div class="fm-cols">' + cols.join('') + '</div>' : '<div class="lw-empty">' + (D.length ? '비교할 조항이 없습니다. 조항이나 회사를 바꿔 보세요.' : CMP.biz.length || CMP.size || CMP.year ? '선택한 업종, 상시근로자수, 연도에 맞는 서류가 없습니다.' : '비교할 서류가 없습니다.') + '</div>') +
      (none.length ? '<div class="fm-none">조항을 찾지 못한 서류: ' + none.map(function (x) { return esc(x.nm + ' ' + x.tt); }).join(', ') + '. 제목이나 표현이 다르면 찾지 못할 수 있으니 원문을 확인해 주세요.</div>' : '');
  }

  // 「공유」(send.js)로 보낼 내용: 지금 견주어 보는 조항. 회사명은 화면처럼 이니셜로, 업종·인원·비고는 뺍니다
  (window.NLRC_SHARES = window.NLRC_SHARES || {}).forms = function () {
    var k = CMP.word || CMP.key, t = '각사별 비교: ' + k, c = pool().filter(function (x) { return !CMP.off[x.id]; }).map(function (x) { return [x, pick(x)]; }).filter(function (y) { return y[1][0].length; });
    var s = c.map(function (y) { var x = y[0]; return '■ ' + (x.tt.indexOf(x.nm) === 0 ? '' : x.nm + ' ') + x.tt + (x.day ? ' (' + ymd(x.day) + ')' : '') + (byOcr(x) ? ' (스캔본에서 읽은 글)' : '') + (y[1][1] ? '\n(제목이 같은 조항은 없고, 본문에 관련 문구가 있는 조항입니다.)' : '') + '\n' + y[1][0].map(function (a) { return headOf(a) + '\n' + a.text; }).join('\n'); }).join('\n\n');
    return { title: t, cite: [CMP.kind, c.length + '건'].filter(Boolean).join(', '), text: s, lock: true, name: ('각사별 비교_' + k).replace(/[\\/:*?"<>|]/g, ' ') + '.docx', file: function () { return window.NLRC_SEND.doc(t, s); },
      warn: '회사명은 이니셜로 바꿔 보냅니다. 조문 안에 줄여 쓴 회사명이나 사람 이름이 남아 있을 수 있으니 보낼 내용을 확인해 주세요. 받는 사람은 비밀번호로 잠긴 회원사 자료는 열 수 없고 메시지와 파일만 봅니다.' };
  };
  function click(e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'seg') return seg(b.dataset.v);
    if (b.dataset.act === 'close') return dlg.close();
    if (!ITEMS && b.dataset.act !== 'reload') return;
    if (b.dataset.act === 'manage') return manage();
    var act = b.dataset.act, c = b.closest('[data-id]'), x = c && ITEMS && ITEMS.filter(function (y) { return y.id === c.dataset.id; })[0];
    if (act === 'reload') return enter();
    if (act === 'lock') return V.lock();
    if (act === 'up') return form();
    if (act === 'naver') return naver(x ? c.querySelector('[data-f="co"]').value || x.co : $('fmNewCo').value, b);
    if (act === 'firm') return fill(+b.dataset.i);
    if (act === 'co') { CMP.off[x.id] = !CMP.off[x.id]; return show(); }
    if (act === 'cmp') { var a = b.dataset.art !== undefined && x && arts(x.id)[+b.dataset.art]; return a ? compare(a.key, x.kind) : compare('', $('fmKind').value || undefined); }
    if (!x) return;
    if (act === 'view') view(x); else if (act === 'get') down(b, x); else if (act === 'edit') edit(x, c); else if (act === 'save') save(x, c); else if (act === 'del') del(b, x, c); else if (act === 'scan') scan(b, x, c);
  }
  w.addEventListener('click', click); dlg.addEventListener('click', click);
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });

  // tools: 「법인 의견서」 탭(opinions.js)이 함께 쓰는 파일 읽기와 글자 표시
  window.NLRC_FORMS = { tools: { esc: esc, ymd: ymd, size: size, reOf: reOf, hl: hl, bytes: bytes, b64: b64, extract: extract, firstTop: firstTop, scanned: scanned, ocr: ocr, pictures: function () { return ocrjs().then(function () { return window.NLRC_PICTURES; }); }, byOcr: function (g) { return !!g && String(g[0]).indexOf(MARK) === 0; } }, split: split, key: key, revised: revised, nick: nick, masker: masker, show: function (on) { w.style.display = on ? 'block' : 'none'; if (window.NLRC_POINT) window.NLRC_POINT.rule(on, w); if (!on) { if (dlg.open) dlg.close(); return; } if (!$('fmMine')) frame(); else if (SEG === 'mine') enter(); } };
})();
