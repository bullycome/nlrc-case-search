// 사례 검색기(index.html)의 왼쪽 탭과 노동관계법령 검색 화면 (데이터: laws/index.json, laws/<id>.json — 국가법령정보센터 현행 법령을 tools/laws/fetch-laws.mjs 로 받은 것)
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var LAWURL = 'https://www.law.go.kr/법령/';

  // 약칭 → 법령명(법률). 시행령·시행규칙은 뒤에 붙는 말로 고릅니다.
  var ABBR = {
    '근기법': '근로기준법', '근로기준법': '근로기준법',
    '최임법': '최저임금법', '최저임금법': '최저임금법',
    '퇴직급여법': '근로자퇴직급여 보장법', '근퇴법': '근로자퇴직급여 보장법', '퇴직급여보장법': '근로자퇴직급여 보장법',
    '임채법': '임금채권보장법', '임금채권보장법': '임금채권보장법',
    '남녀고용평등법': '남녀고용평등과 일ㆍ가정 양립 지원에 관한 법률', '고평법': '남녀고용평등과 일ㆍ가정 양립 지원에 관한 법률', '남녀고평법': '남녀고용평등과 일ㆍ가정 양립 지원에 관한 법률',
    '기간제법': '기간제 및 단시간근로자 보호 등에 관한 법률', '단시간법': '기간제 및 단시간근로자 보호 등에 관한 법률',
    '파견법': '파견근로자 보호 등에 관한 법률', '파견근로자법': '파견근로자 보호 등에 관한 법률',
    '채용절차법': '채용절차의 공정화에 관한 법률',
    '가사근로자법': '가사근로자의 고용개선 등에 관한 법률',
    '노조법': '노동조합 및 노동관계조정법', '노동조합법': '노동조합 및 노동관계조정법', '노동조합및노동관계조정법': '노동조합 및 노동관계조정법', '노란봉투법': '노동조합 및 노동관계조정법',
    '노위법': '노동위원회법', '노동위원회법': '노동위원회법',
    '근참법': '근로자참여 및 협력증진에 관한 법률', '근로자참여법': '근로자참여 및 협력증진에 관한 법률',
    '공무원노조법': '공무원의 노동조합 설립 및 운영 등에 관한 법률',
    '교원노조법': '교원의 노동조합 설립 및 운영 등에 관한 법률',
    '공무원직협법': '공무원직장협의회의 설립ㆍ운영에 관한 법률', '직협법': '공무원직장협의회의 설립ㆍ운영에 관한 법률',
    '산안법': '산업안전보건법', '산업안전보건법': '산업안전보건법',
    '중처법': '중대재해 처벌 등에 관한 법률', '중대재해처벌법': '중대재해 처벌 등에 관한 법률',
    '산재법': '산업재해보상보험법', '산재보험법': '산업재해보상보험법', '산업재해보상보험법': '산업재해보상보험법',
    '고용보험법': '고용보험법', '고보법': '고용보험법',
    '보험료징수법': '고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률', '징수법': '고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률',
    '고용정책기본법': '고용정책 기본법',
    '직안법': '직업안정법', '직업안정법': '직업안정법',
    '고령자고용법': '고용상 연령차별금지 및 고령자고용촉진에 관한 법률', '연령차별금지법': '고용상 연령차별금지 및 고령자고용촉진에 관한 법률', '고령자법': '고용상 연령차별금지 및 고령자고용촉진에 관한 법률',
    '장애인고용법': '장애인고용촉진 및 직업재활법', '장애인고용촉진법': '장애인고용촉진 및 직업재활법',
    '외국인고용법': '외국인근로자의 고용 등에 관한 법률', '외국인근로자법': '외국인근로자의 고용 등에 관한 법률',
    '건설근로자법': '건설근로자의 고용개선 등에 관한 법률',
    '직업능력개발법': '국민 평생 직업능력 개발법', '평생직업능력법': '국민 평생 직업능력 개발법', '국민평생직업능력개발법': '국민 평생 직업능력 개발법',
    '근로복지기본법': '근로복지기본법', '근복법': '근로복지기본법',
    '노무사법': '공인노무사법', '공인노무사법': '공인노무사법',
    '모자보건법': '모자보건법', '영유아보육법': '영유아보육법', '보육법': '영유아보육법',
    '농협법': '농업협동조합법', '수협법': '수산업협동조합법', '신협법': '신용협동조합법', '새마을금고법': '새마을금고법', '금고법': '새마을금고법',
    '공공기관운영법': '공공기관의 운영에 관한 법률', '공운법': '공공기관의 운영에 관한 법률',
    '기업규제완화법': '기업활동 규제완화에 관한 특별조치법'
  };

  var IDX = null, IDXP = null;          // 목록
  var DOCS = {};                         // id → 본문
  var BYNAME = {};                       // 법령명 → id
  var NNAME = {};                        // 띄어쓰기·가운뎃점을 맞춘 법령명 → id
  var ATTACH = {};                       // 첨부파일로만 올라온 행정규칙 본문을 옮긴 것 (laws/attach.json)
  var NOTICES = [];                      // 조문에 딸린 고용노동부 누리집 공고 (laws/notices.json, 손으로 관리)
  var DLINK = {};                        // 위임 링크 연결번호 → 하위법령 조문 (laws/links.json)
  var NAMERE = null;                     // 「」 없이 쓴 법령명(행정규칙 본문용)
  var CUR = null;                        // 보고 있는 법령 id
  var LAST = null;                       // 마지막 검색 결과
  var SHOWN = 0;

  // ---------- 화면 뼈대 ----------
  var ICON = {
    chat: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 9h8M8 12.5h5"/></svg>',
    leave: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M4 10h16"/><path d="M9 15.5l2 2 4-4"/></svg>',
    outing: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    work: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"/><path d="M7 20v-6"/><path d="M12 20V9"/><path d="M17 20V4"/></svg>',
    approve: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V6a3 3 0 0 1 6 0v5"/><path d="M6 11h12l1 5H5z"/><path d="M5 20h14"/></svg>',
    case: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><circle cx="11.5" cy="14" r="2.6"/><path d="M13.5 16l2 2"/></svg>',
    law: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M7 21h10"/><path d="M4 7h16"/><path d="M6 7l-3 6a3 3 0 0 0 6 0z"/><path d="M18 7l-3 6a3 3 0 0 0 6 0z"/></svg>',
    issue: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h13a2 2 0 0 1 2 2v11a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2z"/><path d="M19 9h2v9a2 2 0 0 1-2 2"/><path d="M8 9h7"/><path d="M8 13h7"/><path d="M8 17h4"/></svg>',
    guide: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 21H19v-3"/><circle cx="11.5" cy="9.5" r="2.7"/><path d="M13.5 11.5l2.2 2.2"/></svg>',
    interp: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6l-5 5v-5H6a2 2 0 0 1-2-2z"/><path d="M8 7.5h8"/><path d="M8 11.5h5"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 17v-6"/><path d="M9.5 13.2L12 10.7l2.5 2.5"/></svg>',
    bully: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 15v2"/></svg>',
    forms: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="8" height="16" rx="1.5"/><rect x="13" y="4" width="8" height="16" rx="1.5"/><path d="M5.5 8.5h3"/><path d="M5.5 12h3"/><path d="M15.5 8.5h3"/><path d="M15.5 12h3"/><path d="M15.5 15.5h3"/></svg>',
    opinion: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14"/><path d="M15 6v14"/></svg>',
    qna: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8l-5 4z"/><path d="M19 8a2 2 0 0 1 2 2v11l-4-3h-5a2 2 0 0 1-2-2"/><path d="M7.9 6.4a1.7 1.7 0 1 1 2.3 1.6c-.5.2-.7.5-.7 1"/><path d="M9.5 10.7v.1"/></svg>',
    rules: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 13l2.3 2.3 4.7-4.8"/></svg>'
  };
  // 위쪽에는 왼쪽 메뉴의 구역 이름(내부관리 등, #modeGrp)이 작게, 그 아래 지금 보는 화면 이름(h1, #modeName)이 크게 나옵니다.
  // 브라우저 탭 이름은 어느 화면에서나 같습니다.
  var TAB_TITLE = '홍익 업무도우미';
  var MODES = { case: { label: '노동위원회 판정례', h1: '노동위원회 판정례' }, law: { label: '노동관계법령', h1: '노동관계법령 검색' } };
  // 「최근 노동이슈」 탭은 issues.js 가 화면을 만들고 window.NLRC_ISSUES 로 알려 줍니다.
  var ISS = window.NLRC_ISSUES || null;
  if (ISS) MODES.issue = { label: '최근 노동이슈', h1: '최근 노동이슈' };
  // 「자료 검색」 탭은 guides.js 가 화면을 만들고 window.NLRC_GUIDES 로 알려 줍니다.
  var GUI = window.NLRC_GUIDES || null;
  if (GUI) MODES.guide = { label: '지침/매뉴얼', h1: '지침/매뉴얼' };
  // 「행정해석, 판례 검색」 탭은 interp.js 가 화면을 만들고 window.NLRC_INTERP 로 알려 줍니다.
  var ITP = window.NLRC_INTERP || null;
  if (ITP) MODES.interp = { label: '행정해석', h1: '행정해석' };
  // 「업무자료 공유」 탭은 share.js 가 화면을 만들고 window.NLRC_SHARE 로 알려 줍니다(저장소 주소가 없으면 나오지 않음).
  var SHR = window.NLRC_SHARE || null;
  if (SHR) MODES.share = { label: '업무자료 공유', h1: '업무자료 공유' };
  // 「취업규칙 검토 시스템」(beta)는 rules.js 가 화면을 만들고 window.NLRC_RULES 로 알려 줍니다.
  var RUL = window.NLRC_RULES || null;
  if (RUL) MODES.rules = { label: '취업규칙 검토 시스템', h1: '취업규칙 검토 시스템' };
  // 「회원사 규정 및 서식」은 forms.js 가 화면을 만들고 window.NLRC_FORMS 로 알려 줍니다. 탭은 누구나 열고, 그 안의 회원사 자료만 비밀번호로 잠급니다.
  var FRM = window.NLRC_FORMS || null;
  if (FRM) MODES.forms = { label: '회원사 규정 및 서식', h1: '회원사 규정 및 서식' };
  // 「법인 의견서」 탭은 opinions.js 가 화면을 만들고 window.NLRC_OPINIONS 로 알려 줍니다. 회원이면 올릴 수 있고, 검색·다운로드는 허용된 회원만 됩니다.
  var OPN = window.NLRC_OPINIONS || null;
  if (OPN) MODES.opinion = { label: '법인 의견서', h1: '법인 의견서' };
  // 「질문/답변」 탭은 qna.js 가 화면을 만들고 window.NLRC_QNA 로 알려 줍니다.
  var QNA = window.NLRC_QNA || null;
  if (QNA) MODES.qna = { label: '질문/답변', h1: '질문/답변' };
  // 「직장내 괴롭힘 판례」(bully.js)는 정해 둔 회원이 로그인한 뒤에만 넣습니다(아래 bullyTab). 그 전과 다른 회원에게는 BUL 이 비어 있어 탭도, #bully 주소도 없는 것과 같습니다.
  var BUL = null;
  // 「내부관리」의 네 탭은 office.js 가 화면을 만들고 window.NLRC_OFFICE 로 알려 줍니다. 다 열리면 office.js 의 READY 를 바꿉니다.
  var OFC = window.NLRC_OFFICE || null, INNER = OFC ? Object.keys(OFC.tabs) : [];
  INNER.forEach(function (m) { MODES[m] = { label: OFC.tabs[m], h1: OFC.tabs[m] }; });
  function hashMode() { var h = location.hash.slice(1); return INNER.indexOf(h) >= 0 || h === 'case' || h === 'main' && MAIN ? h : ''; }
  // 왼쪽 메뉴에 나오는 차례. 화면이 없는 탭은 건너뜁니다. stats.js 의 TABS_FALLBACK 도 같은 차례로 둡니다.
  // 묶음은 내부관리, 업무관리(ORDER), 편의기능(EASY) 차례입니다.
  var has = function (m) { return MODES[m]; }, ORDER = ['interp', 'case', 'guide', 'law', 'share', 'forms', 'opinion', 'qna'].filter(has), EASY = ['rules', 'issue'].filter(has);
  // 메인화면(main.js)은 메뉴 맨 위에 따로 둡니다. 로그인하면 이 탭이 먼저 열립니다
  var MAIN = window.NLRC_MAIN || null; if (MAIN) MODES.main = { label: MAIN.label, h1: MAIN.label };
  var MODE = 'case', H1 = null, STATUS = null, P = window.NLRC_PERM;
  // 자동 업데이트가 마지막으로 확인한 시각: 법령은 laws/index.json 의 checkedAt, 사례는 status.json 의 cases.checkedAt 과
  // 사건 데이터의 fetchedAt 중 늦은 것(매일 갱신 작업이 status.json 에 확인 시각을 적습니다).
  function fmtTs(v) {
    if (!v) return '';
    var d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? null : new Date(v);
    if (!d || isNaN(d)) return v.replace(/^(\d{4})-(\d{2})-(\d{2}).*/, function (_, y, m, dd) { return y + '. ' + (+m) + '. ' + (+dd) + '.'; });
    var k = new Date(d.getTime() + 9 * 3600e3), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return k.getUTCFullYear() + '. ' + (k.getUTCMonth() + 1) + '. ' + k.getUTCDate() + '. ' + p(k.getUTCHours()) + ':' + p(k.getUTCMinutes());
  }
  function later(a, b) { if (!a) return b; if (!b) return a; return new Date(a) > new Date(b) ? a : b; }
  function drawAsof() {
    var el = $('asofTop'); if (!el) return;
    var v = '';
    if (MODE === 'law') v = IDX ? IDX.checkedAt : '';
    else if (MODE === 'issue') v = ISS ? ISS.checkedAt() : '';
    else if (MODE === 'interp') v = ITP.checkedAt();
    else if (MODE === 'guide' || MODE === 'share' || MODE === 'rules' || MODE === 'forms' || MODE === 'opinion' || MODE === 'qna' || MODE === 'bully' || MODE === 'main' || INNER.indexOf(MODE) >= 0) v = '';
    else v = later(STATUS && STATUS.cases && STATUS.cases.checkedAt, window.store && window.store.yoji && window.store.yoji.length ? window.store.fetchedAt : '');
    window.NLRC_HISTORY.show(el, MODE, v);                                    // 직접 올린 것까지 합친 최종 업데이트와 내역(history.js)
  }
  // 처음 접속하면(새 탭, 새로 로그인) 주소에 다른 탭이 적혀 있어도 메인화면부터 엽니다(노무사님 요청, 2027. 1. 2.). 새로 고칠 때는 보던 탭 그대로입니다
  var CAME = 'nlrcCame';
  function came(v) { try { if (v) sessionStorage.setItem(CAME, '1'); return !!sessionStorage.getItem(CAME); } catch (e) { return true; } }
  function build() {
    if (MAIN && location.hash && !came()) history.replaceState(null, '', location.pathname + location.search);
    // 왼쪽 탭(마우스를 올리면 펼쳐짐)
    var nav = document.createElement('nav');
    nav.id = 'sideNav';
    // 휴대폰 아래 메뉴는 좁아서 이름 끝(.lx)을 뺍니다. OPENTAB 은 새로 연 기능 표시(Open)로, 시간이 지나도 남습니다(뺄 때는 빈 배열로).
    // 나머지 탭에는 24시간 안에 올라온 자료가 있을 때만 New 를 답니다(new.js 의 tabs)
    var OPENTAB = ['rules'], mark = '<span class="sn-open">Open</span>', hid = function (s) { return s.replace('>', ' aria-hidden="true">'); };
    function item(m) {
      return '<button type="button" class="sn-item' + (m === 'case' ? ' on' : '') + '" data-mode="' + m + '" title="' + MODES[m].label + '"><span class="ic">' + ICON[m] + (OPENTAB.indexOf(m) >= 0 ? hid(mark) : '') + '</span><span class="lb">' + MODES[m].label.replace(/( ?\((?!준비중).*\)| 시스템)$/, '<span class="lx">$1</span>') + (OPENTAB.indexOf(m) >= 0 ? mark : '') + '</span></button>';
    }
    nav.innerHTML = (MAIN ? MAIN.button : '') + (INNER.length ? '<div class="sn-grp">내부관리</div>' + INNER.map(item).join('') + '<div class="sn-grp">업무관리</div>' : '') + ORDER.map(item).join('') + (EASY.length ? '<div class="sn-grp" id="snEasy">편의기능</div>' + EASY.map(item).join('') : '');
    document.body.insertBefore(nav, document.body.firstChild);
    document.body.classList.add('has-sidenav');
    navTo();
    nav.addEventListener('click', function (e) { var b = e.target.closest('.sn-item'); if (b) setMode(b.dataset.mode, true); });
    setTimeout(function () {                                                  // 첫 화면을 그린 뒤에 확인
      NLRC_NEW.tabs(function (m) {
        var b = nav.querySelector('[data-mode=' + m + ']'), s = '<span class="sn-new" title="24시간 안에 올라온 자료">New</span>';
        if (!b || OPENTAB.indexOf(m) >= 0) return;
        b.querySelector('.ic').insertAdjacentHTML('beforeend', hid(s)); b.querySelector('.lb').insertAdjacentHTML('beforeend', s);
      });
    }, 800);
    H1 = $('modeName');
    document.addEventListener('nlrc-login', function (e) {                    // 로그인한 회원(member.js)
      if (allow() && MAIN && (!came() || !location.hash)) setMode('main', true);
      came(true);
      var B = window.NLRC_BULLY; if (!B || BUL) return;
      B.mine(e.detail.id).then(function (y) {
        y = P.ok('bully') && (y || P.on('bully'));                            // 관리자가 개인별 권한에서 따로 켜거나 끈 경우
        if (!y) { if (/^#bully/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); return; }
        BUL = B; MODES.bully = { label: '직장내 괴롭힘 판례 (준비중)', h1: '직장내 괴롭힘 판례 (준비중)' };
        var ez = nav.querySelector('#snEasy'); if (ez) ez.insertAdjacentHTML('beforebegin', item('bully')); else nav.insertAdjacentHTML('beforeend', item('bully'));
        if (/^#bully/.test(location.hash)) setMode('bully', false);
      });
    });
    var asof = document.createElement('div'); asof.id = 'asofTop';
    document.querySelector('header').appendChild(asof);
    NLRC_NEW.ready.then(function (d) { STATUS = d; drawAsof(); });
    var foot = $('foot');
    if (foot && window.MutationObserver) new MutationObserver(drawAsof).observe(foot, { childList: true, characterData: true, subtree: true });

    var w = document.createElement('div');
    w.className = 'wrap'; w.id = 'lawWrap';
    var cw = document.querySelector('body > .wrap');
    cw.parentNode.insertBefore(w, cw.nextSibling);
    w.innerHTML =
      '<div class="panel"><div class="lw-top">' +
      '<input type="search" id="lwQ" placeholder="법령 검색: 낱말(띄어 쓰면 모두 포함된 조문) 또는 조문 번호(예: 근기법 23조, 노조법 시행령 14조의2)">' +
      '<label><input type="radio" name="lwScope" value="all" checked> 전체 법령</label>' +
      '<label><input type="radio" name="lwScope" value="cur"> 보고 있는 법령만</label>' +
      '<label><input type="checkbox" id="lwAdd"> 부칙도 검색</label>' +
      '<button type="button" class="primary" id="lwChgBtn">최근 개정 내용</button>' +
      '</div><div class="lw-hint" id="lwHint"></div></div>' +
      '<div class="lw-body"><aside class="lw-side" id="lwSide"></aside><section class="lw-main" id="lwMain"><div class="lw-card lw-empty">법령 목록을 불러오는 중입니다.</div></section></div>';

    var t;
    $('lwQ').addEventListener('input', function () { clearTimeout(t); t = setTimeout(runQuery, 250); });
    $('lwQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') { clearTimeout(t); runQuery(); } });
    w.querySelectorAll('input[name=lwScope]').forEach(function (r) { r.addEventListener('change', runQuery); });
    $('lwAdd').addEventListener('change', runQuery);
    $('lwChgBtn').addEventListener('click', function () { openChanges(); });
    $('lwSide').addEventListener('click', onSide);
    $('lwMain').addEventListener('click', onMain);
    window.addEventListener('hashchange', fromHash);
    window.addEventListener('hashchange', function () {
      if (/^#law/.test(location.hash) && MODE !== 'law') setMode('law', false);
      if (ISS && /^#issue/.test(location.hash) && MODE !== 'issue') setMode('issue', false);
      if (GUI && /^#guide/.test(location.hash) && MODE !== 'guide') setMode('guide', false);
      if (ITP && /^#interp/.test(location.hash) && MODE !== 'interp') setMode('interp', false);
      if (SHR && /^#share/.test(location.hash) && MODE !== 'share') setMode('share', false);
      if (RUL && /^#rules/.test(location.hash) && MODE !== 'rules') setMode('rules', false);
      if (FRM && /^#forms/.test(location.hash) && MODE !== 'forms') setMode('forms', false);
      if (OPN && /^#opinion/.test(location.hash) && MODE !== 'opinion') setMode('opinion', false);
      if (QNA && /^#qna/.test(location.hash) && MODE !== 'qna') setMode('qna', false);
      if (BUL && /^#bully/.test(location.hash) && MODE !== 'bully') setMode('bully', false);
      if (hashMode() && MODE !== hashMode()) setMode(hashMode(), false);
    });
    if (ISS) ISS.onCheckedAt(drawAsof);
    if (ITP) ITP.onCheckedAt(drawAsof);
    if (/^#law/.test(location.hash)) { setMode('law', false); fromHash(); }
    else if (ISS && /^#issue/.test(location.hash)) setMode('issue', false);
    else if (GUI && /^#guide/.test(location.hash)) setMode('guide', false);
    else if (ITP && /^#interp/.test(location.hash)) setMode('interp', false);
    else if (SHR && /^#share/.test(location.hash)) setMode('share', false);
    else if (RUL && /^#rules/.test(location.hash)) setMode('rules', false);
    else if (FRM && /^#forms/.test(location.hash)) setMode('forms', false);
    else if (OPN && /^#opinion/.test(location.hash)) setMode('opinion', false);
    else if (QNA && /^#qna/.test(location.hash)) setMode('qna', false);
    else if (BUL && /^#bully/.test(location.hash)) setMode('bully', false);
    else if (hashMode()) setMode(hashMode(), false);
  }

  // 관리자가 막은 탭(perm.js)을 메뉴에서 빼고, 지금 그 탭이면 쓸 수 있는 첫 탭으로 옮깁니다
  function allow() {
    var nav = $('sideNav'), g = null, n = 0, all = 0;
    Array.prototype.forEach.call(nav.children, function (b) {
      if (b.classList.contains('sn-grp')) { if (g) g.style.display = n ? '' : 'none'; g = b; n = 0; return; }
      if (!b.dataset.mode) return;
      var y = P.ok(b.dataset.mode); b.style.display = y ? '' : 'none'; if (y && b.dataset.mode !== 'main') { n++; all++; }
    });
    if (g) g.style.display = n ? '' : 'none';
    if (!P.ok(MODE) && all) { if (location.hash) P.deny(); setMode(firstTab(), true); }
    if (!all && MAIN) { MAIN.show(false); nav.querySelector('[data-mode=main]').style.display = 'none'; var hb = $('homeBtn'); if (hb) hb.style.display = 'none'; }
    if (!all) { var d = document.createElement('div'); d.id = 'pmNone'; d.className = 'lw-card'; d.textContent = '쓸 수 있는 탭이 없습니다. 관리자에게 권한을 요청해 주세요.'; document.body.appendChild(d); document.querySelectorAll('body > .wrap').forEach(function (x) { x.style.display = 'none'; }); }
    return all;
  }
  function firstTab() { return ['main', 'case'].concat(ORDER, BUL ? 'bully' : [], EASY, 'chat', INNER).filter(function (m) { return MODES[m] && P.ok(m); })[0] || ''; }

  // 휴대폰 아래 메뉴에서 고른 탭이 보이게
  function navTo() { var nv = $('sideNav'), ob = nv && nv.querySelector('.on'); if (ob && nv.scrollWidth > nv.clientWidth) nv.scrollLeft = MODE === 'main' ? 0 : ob.offsetLeft - (nv.clientWidth - ob.offsetWidth) / 2; }

  function setMode(m, push) {
    if (!P.ok(m)) { P.deny(); var to = MODE !== m && P.ok(MODE) ? MODE : firstTab(); if (!to) return; m = to; push = true; }
    MODE = m;
    var law = m === 'law', iss = m === 'issue';
    document.querySelectorAll('#sideNav .sn-item').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === m); });
    navTo();
    document.querySelector('body > .wrap:not([id])').style.display = m === 'case' ? '' : 'none';
    $('lawWrap').style.display = law ? 'block' : 'none';
    if (ISS) ISS.show(iss);
    if (GUI) GUI.show(m === 'guide');
    if (ITP) ITP.show(m === 'interp');
    if (SHR) SHR.show(m === 'share');
    if (RUL) RUL.show(m === 'rules');
    if (FRM) FRM.show(m === 'forms');
    if (OPN) OPN.show(m === 'opinion');
    if (QNA) QNA.show(m === 'qna');
    if (BUL) BUL.show(m === 'bully');
    if (OFC) OFC.show(INNER.indexOf(m) >= 0 ? m : '');
    if (MAIN) MAIN.show(m === 'main');
    if (window.NLRC_CASE) window.NLRC_CASE(m === 'case');
    var foot = $('foot'); if (foot) foot.style.display = m === 'case' ? '' : 'none';
    if (H1) H1.innerHTML = MODES[m].h1.replace(/\(.*?\)/g, '<small>$&</small>');   // 괄호 부분은 작고 가늘게
    var g = document.querySelector('#sideNav [data-mode=' + m + ']');          // 구역 이름은 메뉴에서 읽습니다
    while (g && !g.classList.contains('sn-grp')) g = g.previousElementSibling;
    $('modeGrp').textContent = g ? g.textContent : '자문업무 도우미';
    document.title = TAB_TITLE;
    drawAsof();
    if (law) loadIndex().then(function () { drawAsof(); if (!CUR && !$('lwQ').value && !/^#law=/.test(location.hash)) showHome(); });
    if (push) {
      if (law && !/^#law/.test(location.hash)) history.replaceState(null, '', '#law');
      else if (iss && !/^#issue/.test(location.hash)) history.replaceState(null, '', '#issue');
      else if (m === 'guide' && !/^#guide/.test(location.hash)) history.replaceState(null, '', '#guide');
      else if (m === 'interp' && !/^#interp/.test(location.hash)) history.replaceState(null, '', '#interp');
      else if (m === 'share' && !/^#share/.test(location.hash)) history.replaceState(null, '', '#share');
      else if (m === 'rules' && !/^#rules/.test(location.hash)) history.replaceState(null, '', '#rules');
      else if (m === 'forms' && !/^#forms/.test(location.hash)) history.replaceState(null, '', '#forms');
      else if (m === 'opinion' && !/^#opinion/.test(location.hash)) history.replaceState(null, '', '#opinion');
      else if (m === 'qna' && !/^#qna/.test(location.hash)) history.replaceState(null, '', '#qna');
      else if (m === 'bully' && !/^#bully/.test(location.hash)) history.replaceState(null, '', '#bully');
      else if (INNER.indexOf(m) >= 0 || m === 'main' || m === 'case') history.replaceState(null, '', '#' + m);
    }
    window.scrollTo(0, 0);
  }

  // ---------- 데이터 ----------
  function loadIndex() {
    if (IDXP) return IDXP;
    var opt = function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    IDXP = Promise.all([
      fetch('laws/index.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('index ' + r.status); return r.json(); }),
      opt('laws/admrul.json'), opt('laws/links.json'), opt('laws/notices.json'), opt('laws/attach.json')
    ]).then(function (all) {
      var d = all[0], adm = all[1], lk = all[2];
      if (all[3] && all[3].items) NOTICES = all[3].items;
      if (all[4] && all[4].items) ATTACH = all[4].items;
      // 고용노동부 훈령·예규·고시(laws/admrul.json, tools/laws/fetch-admrules.mjs)는 목록 맨 뒤에 「훈령·예규」, 「고시」 두 묶음으로 붙입니다.
      var moel = function (x) { return !x.org || x.org === '고용노동부'; };
      if (adm && adm.laws && adm.laws.length) {
        d.laws = d.laws.concat(adm.laws);
        [['고용노동부 훈령·예규', function (x) { return moel(x) && (x.kind === '훈령' || x.kind === '예규'); }], ['고용노동부 고시', function (x) { return moel(x) && x.kind === '고시'; }], ['고용노동부 공고', function (x) { return moel(x) && x.kind === '공고'; }],
          ['관계 부처 고시·공고 (노동관계법령이 위임한 것)', function (x) { return !moel(x); }]].forEach(function (g) {
          var ls = adm.laws.filter(g[1]);
          if (ls.length) d.groups.push({ group: g[0], adm: true, laws: ls.map(function (x) { return { name: x.name, items: [x.id] }; }) });
        });
        d.admCheckedAt = adm.checkedAt;
      }
      if (lk && lk.links) DLINK = lk.links;
      IDX = d; d.laws.forEach(function (x) { BYNAME[x.name] = x.id; NNAME[norm(x.name)] = x.id; });
      var nm = d.laws.filter(function (x) { return x.kind === '법률' || x.kind === '시행령' || x.kind === '시행규칙'; }).map(function (x) { return x.name; })
        .sort(function (a, b) { return b.length - a.length; }).map(function (n) { return n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
      NAMERE = nm.length ? new RegExp('(?:' + nm.join('|') + ')(?=\\s*제\\d+조)', 'g') : null;
      drawSide(); return d;
    }).catch(function (e) { IDXP = null; $('lwMain').innerHTML = '<div class="lw-card lw-empty">법령 목록을 받지 못했습니다. 새로고침(F5) 후 다시 해 주세요. (' + esc(e.message) + ')</div>'; throw e; });
    return IDXP;
  }
  function meta(id) { return IDX.laws.filter(function (x) { return x.id === id; })[0]; }
  function newOf(ids) { return NLRC_NEW.any(ids.map(function (id) { return (meta(id) || {}).updatedAt; })); }  // 24시간 안에 새로 받은 법령
  function loadDoc(id) {
    if (DOCS[id]) return DOCS[id];
    var m = meta(id);
    DOCS[id] = fetch('laws/' + id + '.json?v=' + encodeURIComponent((m.lsiSeq || m.admRulSeq) + '-' + m.efYd)).then(function (r) { if (!r.ok) throw new Error(id + ' ' + r.status); return r.json(); }).then(function (d) {
      d.articles.forEach(function (a) { a.lc = (a.no + ' ' + a.title + '\n' + a.text).toLowerCase(); });
      d.addenda.forEach(function (a) { a.lc = (a.title + '\n' + a.text).toLowerCase(); });
      // 첨부파일·그림에서 옮긴 본문과 표도 검색되게 첫 조문의 검색 글에 붙입니다.
      var at = ATTACH[id];
      if (at && at.admRulSeq === d.admRulSeq && d.articles.length) d.articles[0].lc += ('\n' + (at.text || '') + '\n' + (at.table ? at.table.rows.map(function (r) { return r.join(' '); }).join('\n') : '')).toLowerCase();
      return d;
    }).catch(function (e) { delete DOCS[id]; throw e; });
    return DOCS[id];
  }
  function loadAll(ids) { return Promise.all(ids.map(loadDoc)); }

  // ---------- 왼쪽 목록 ----------
  var KN = { '법률': '법', '시행령': '령', '시행규칙': '규칙', '훈령': '훈령', '예규': '예규', '고시': '고시', '공고': '공고', '기타': '규칙' };
  function drawSide() {
    var h = '';
    IDX.groups.forEach(function (g) {
      var fams = g.laws.map(function (f) {
        var on = f.items.indexOf(CUR) >= 0;
        return '<div class="lw-fam' + (on ? ' on' : '') + '" data-id="' + esc(f.items[0]) + '"><div class="nm">' + esc(f.name) + newOf(f.items) + '</div><div class="ks">' +
          f.items.map(function (id) { var m = meta(id); return '<button type="button" class="lw-k' + (id === CUR ? ' on' : '') + '" data-id="' + esc(id) + '"' + (m.short ? ' title="' + esc(m.name) + '"' : '') + '>' + esc(m.short || ((m.kind === '기타' ? (m.org || '규칙') : (m.org && m.org !== '고용노동부' ? m.org + ' ' : '') + (KN[m.kind] || m.kind)))) + '</button>'; }).join('') + '</div></div>';
      }).join('');
      // 훈령·예규·고시는 수가 많아 접어 둡니다(보고 있는 것이 그 안에 있으면 펼침).
      if (g.adm) h += '<details class="lw-admg"' + (g.laws.some(function (f) { return f.items.indexOf(CUR) >= 0; }) ? ' open' : '') + '><summary><h4>' + esc(g.group) + ' (' + g.laws.length + ')' + newOf(g.laws.map(function (f) { return f.items[0]; })) + '</h4></summary>' + fams + '</details>';
      else h += '<h4>' + esc(g.group) + '</h4>' + fams;
    });
    h += '<div class="lw-meta" style="margin-top:12px">출처: <a href="https://www.law.go.kr" target="_blank" rel="noopener">국가법령정보센터</a> 현행 법령·행정규칙</div>';
    $('lwSide').innerHTML = h;
  }
  function onSide(e) {
    var b = e.target.closest('[data-id]'); if (!b) return;
    e.stopPropagation();
    $('lwQ').value = '';
    openLaw(b.dataset.id, null);
  }

  // ---------- 첫 화면 ----------
  function showHome() {
    var isAdm = function (x) { return !!x.admRulSeq; };
    var na = IDX.laws.filter(isAdm).length, n = IDX.laws.length - na, arts = IDX.laws.reduce(function (s, x) { return s + (x.articles || 0); }, 0);
    var rows = IDX.laws.filter(function (x) { return !isAdm(x); }).sort(function (a, b) { return a.efYd < b.efYd ? 1 : -1; }).slice(0, 12);
    $('lwMain').innerHTML = '<div class="lw-card"><div class="lw-title"><h2>노동관계법령</h2><span class="hd">' + n + '개 법령(법률·시행령·시행규칙)' + (na ? ', 고용노동부 훈령·예규·고시·공고 ' + na + '개' : '') + ', 조문 ' + arts.toLocaleString() + '개</span></div>' +
      '</div>' +
      '<div class="lw-card"><b>최근 시행된 법령</b>' + rows.map(function (x) {
        return '<div class="lw-res" data-open="' + esc(x.id) + '"><div class="t"><span class="ln">' + esc(x.name) + '</span>' + newOf([x.id]) + '</div><div class="s">' + esc(x.head) + '</div></div>';
      }).join('') + '</div>';
  }

  // ---------- 법령 보기 ----------
  function fmt(text, terms, d, a) {
    var h = d ? linked(text, d, a) : esc(text);
    h = h.replace(/(&lt;(?:개정|신설|전문개정|본조신설|제목개정|종전)[^&]*?&gt;|\[(?:본조신설|전문개정|제목개정|종전|시행일|본조제목개정|조번호변경|본조변경|제\d+조[^\]]*에서 이동)[^\]]*\])/g, '<span class="ann">$1</span>');
    return mark(h, terms);
  }

  // ---------- 연결 조문 링크 ----------
  // 1) 위임 링크: "대통령령으로", "고용노동부령으로" 등. 국가법령정보센터가 본문에 걸어 둔 연결(a.links)을
  //    laws/links.json(tools/laws/fetch-links.mjs)으로 하위법령 조문에 잇습니다.
  // 2) 조문 인용: 「법령명」 제N조, 같은 법 제N조, (시행령·시행규칙에서) 법 제N조·영 제N조, 그냥 제N조(이 법령).
  //    "제3조부터 제5조까지", "제2조 및 제4조"처럼 이어 쓴 조문은 앞의 법령을 따라갑니다.
  //    이 DB에 있는 법령이면 화면 안에서 조문을 띄우고, 없으면 국가법령정보센터 조문 화면으로 엽니다.
  var ART = '제(\\d+)조(?:의(\\d+))?';
  var SUBP = '(?:제\\d+항|제\\d+호|[가-하]목|본문|단서|전단|후단|각\\s?호|각\\s?목)*';
  var CONN = '(?:\\s*(?:,|ㆍ|·|및|또는|부터|까지|와|과|이나|나|에서)\\s*|\\s+)';
  function baseName(n) { return n.replace(/ 시행(령|규칙)$/, ''); }
  function lawId(name) { return BYNAME[name] || NNAME[norm(name)] || null; }
  function refTag(name, no, k, body) {
    var id = lawId(name);
    if (id) return '<a class="lw-ref" href="#law=' + esc(id) + '&amp;a=' + esc(k) + '" data-ref="' + esc(id) + '|' + esc(k) + '" title="「' + esc(name) + '」 ' + esc(no) + '">' + body + '</a>';
    return '<a class="lw-ref ext" href="' + esc(LAWURL + encodeURIComponent(name) + '/' + encodeURIComponent(no)) + '" target="_blank" rel="noopener" title="국가법령정보센터: 「' + esc(name) + '」 ' + esc(no) + '">' + body + '</a>';
  }
  function linked(text, d, a) {
    var isAdm = !!d.admRulSeq, kind = d.kind;
    var parent = d.parent || (kind === '시행령' || kind === '시행규칙' ? baseName(d.name) : null);
    // 위임 링크 위치
    var dl = (a && a.links ? a.links : []).filter(function (l) { return DLINK[l[2]] && DLINK[l[2]].length; });
    var out = '', pos = 0, last = null; // last: 앞에서 「」로 인용한 법령(같은 법)
    function plain(seg) {
      // seg 안의 조문 인용에 링크를 겁니다.
      var re = new RegExp('「([^」]{2,80})」\\s*' + '|(같은\\s?법(?:\\s?(시행령|시행규칙))?)\\s*' + '|(?:^|(?<=[\\s(（\\[“"「』,ㆍ·]))(이\\s?)?(법|영|규칙)\\s+(?=제\\d+조)' + (NAMERE && isAdm ? '|(' + NAMERE.source + ')\\s*' : '') + '|' + ART, 'g');
      var r = '', i = 0, m, artRe = new RegExp('^' + ART);
      while ((m = re.exec(seg))) {
        var target = null, am, startArt;
        if (/^제\d+조/.test(m[0])) {                // 그냥 제N조: 이 법령(행정규칙에서는 어느 법령인지 알 수 없어 걸지 않음)
          if (isAdm) continue;
          if (/부\s*칙\s*(?:<[^>]*>)?\s*$/.test(seg.slice(Math.max(0, m.index - 20), m.index))) continue;
          target = d.name; startArt = m.index; am = m[0].match(artRe);
          r += esc(seg.slice(i, startArt));
        } else {
          if (m[1] != null) { target = m[1].trim(); last = target; }
          else if (m[2] != null) { if (!last) continue; target = m[3] ? baseName(last) + ' ' + m[3] : last; }
          else if (m[5] != null) {
            if (m[4]) target = d.name;
            else if (isAdm) target = null;
            else if (m[5] === '법') target = parent || d.name;
            else if (m[5] === '영') target = kind === '시행규칙' ? parent + ' 시행령' : kind === '시행령' ? d.name : null;
            else target = kind === '시행규칙' ? d.name : null;
            if (!target) continue;
          } else if (m[6] != null) { target = m[6]; last = target; }
          else continue;
          am = seg.slice(re.lastIndex).match(artRe);
          if (!am) continue;                        // 법령명 뒤에 바로 조문이 와야 링크를 겁니다.
          r += esc(seg.slice(i, re.lastIndex));
          startArt = re.lastIndex;
        }
        // 첫 조문과, 이어 쓴 조문들(제3조부터 제5조까지, 제2조제1항 및 제4조 …)
        var p = startArt, chain = new RegExp('^(' + SUBP + CONN + '(?:' + SUBP + CONN + ')?)' + ART);
        for (;;) {
          var no = '제' + am[1] + '조' + (am[2] ? '의' + am[2] : ''), k = am[1] + '-' + (am[2] || '0');
          r += refTag(target, no, k, esc(am[0]));
          p += am[0].length;
          var cm = seg.slice(p).match(chain);
          if (!cm) break;
          r += esc(cm[1]); p += cm[1].length;
          am = [cm[0].slice(cm[1].length), cm[2], cm[3]];
        }
        i = p; re.lastIndex = p;
      }
      return r + esc(seg.slice(i));
    }
    dl.forEach(function (l) {
      if (l[0] < pos) return;
      out += plain(text.slice(pos, l[0]));
      var t = DLINK[l[2]], tt = t.slice(0, 3).map(function (x) { return '「' + x.law + '」 ' + x.no + (x.title ? '(' + x.title + ')' : ''); }).join(', ') + (t.length > 3 ? ' 외 ' + (t.length - 3) + '개 조문' : '');
      out += '<a class="lw-ref dl" href="#" data-dl="' + esc(l[2]) + '" title="' + esc(tt) + '">' + esc(text.substr(l[0], l[1])) + '</a>';
      pos = l[0] + l[1];
    });
    return tblLinks(out + plain(text.slice(pos)), d, parent, kind);
  }
  // 3) 별표·서식: "별표 1", "별표 2의3", "별지 제5호서식". 이 법령의 별표는 국가법령정보센터 별표 화면으로 바로 열고,
  //    "법 별표 1"·"영 별표 2"처럼 다른 법령의 별표는 작은 창에서 그 별표를 찾아 보여 줍니다. 이미 걸린 링크 안은 건드리지 않습니다.
  function tblKey(s) { var m = s.replace(/\s+/g, '').match(/^(별표|별지)(?:제)?(\d+)(?:호)?(?:의(\d+))?/); return m ? m[1] + m[2] + (m[3] ? '의' + m[3] : '') : null; }
  function tblOf(d, key) { return (d.tables || []).filter(function (t) { var m = t.title.match(/^\[([^\]]+)\]/); return m && tblKey(m[1]) === key; })[0] || null; }
  function tblLinks(html, d, parent, kind) {
    var isAdm = !!d.admRulSeq;
    var re = /(?:(법|영|규칙)\s+)?(별표\s*\d+(?:의\s*\d+)?|별지\s*제\s*\d+호(?:의\s*\d+)?\s*서식)/g;
    return html.split(/(<a\b[\s\S]*?<\/a>|<[^>]+>)/).map(function (part) {
      if (part.charAt(0) === '<') return part;
      return part.replace(re, function (all, who, lab, off, str) {
        if (off > 0 && /[가-힣]/.test(str.charAt(off - 1)) && !who) return all;   // "개별표" 같은 낱말 속은 건너뜀
        var key = tblKey(lab); if (!key) return all;
        var pre = who ? who + ' ' : '', target = d.name;
        if (who) {
          if (isAdm) return all;
          target = who === '법' ? (parent || d.name) : who === '영' ? (kind === '시행규칙' ? parent + ' 시행령' : kind === '시행령' ? d.name : null) : (kind === '시행규칙' ? d.name : null);
          if (!target) return all;
        }
        if (target === d.name) {
          var t = tblOf(d, key);
          return t ? pre + '<a class="lw-ref ext tbl" href="' + esc(t.url) + '" target="_blank" rel="noopener" title="' + esc(t.title) + '">' + lab + '</a>' : all;
        }
        var id = lawId(target);
        return id ? pre + '<a class="lw-ref tbl" href="#" data-tbl="' + esc(id) + '|' + esc(key) + '" title="「' + esc(target) + '」 ' + lab + '">' + lab + '</a>' : all;
      });
    }).join('');
  }
  function mark(h, terms) {
    if (!terms || !terms.length) return h;
    var re = new RegExp('(' + terms.map(function (t) { return esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
    return h.split(/(<[^>]+>)/).map(function (p) { return p.charAt(0) === '<' ? p : p.replace(re, '<mark>$1</mark>'); }).join('');
  }
  function artUrl(d, a) { return d.admRulSeq ? d.url : LAWURL + encodeURIComponent(d.name) + '/' + encodeURIComponent(a.no); }
  // 「공유」(send.js)로 보낼 내용: 조문 하나, 또는 법령 이름과 시행일
  (window.NLRC_SHARES = window.NLRC_SHARES || {}).law = function (b) {
    return loadDoc(b.dataset.d).then(function (d) {
      var a = b.dataset.a && d.articles.filter(function (x) { return x.k === b.dataset.a; })[0], n = a && '「' + d.name + '」 ' + a.no + (a.title ? '(' + a.title + ')' : '');
      return a ? { title: n, cite: d.head, text: a.text, url: artUrl(d, a), app: '#law=' + d.id + '&a=' + a.k } : { title: d.name, cite: d.head, text: '', url: d.url, app: '#law=' + d.id };
    });
  };
  function artHtml(d, a, terms, hit) {
    return '<div class="lw-art' + (hit ? ' hit' : '') + '" id="lwA-' + esc(a.k) + '"><div class="h"><b>' + esc(a.no) + (a.title ? '(' + esc(a.title) + ')' : '') + '</b>' +
      '<span class="tools"><button type="button" data-copy="' + esc(a.k) + '">복사</button><button type="button" data-send="law" data-d="' + esc(d.id) + '" data-a="' + esc(a.k) + '">공유</button><a href="' + esc(artUrl(d, a)) + '" target="_blank" rel="noopener">원문</a></span></div>' +
      '<div class="tx">' + fmt(a.text, terms, d, a) + '</div>' + noticeHtml(d, a) + '</div>';
  }
  // 이 조문에 따라 고용노동부가 누리집에 공고하는 자료(국가법령정보센터 행정규칙에 없는 것)
  function noticeHtml(d, a) {
    var ns = NOTICES.filter(function (n) { return n.law === d.name && n.k === a.k; });
    if (!ns.length) return '';
    return '<div class="lw-notice">' + ns.map(function (n) {
      return '<div><b>관련 공고</b> <a href="' + esc(n.url) + '" target="_blank" rel="noopener">' + esc(n.title) + '</a> <span>' + esc(n.org) + ' 누리집 · ' + esc(n.date) + (n.note ? ' · ' + esc(n.note) : '') + '</span></div>';
    }).join('') + '</div>';
  }
  // 첨부파일에서 옮긴 본문: 어느 파일에서 어떻게 옮겼고 무엇과 대조했는지 함께 보여 줍니다.
  function attachHtml(t, d) {
    if (!t.text) return '';
    return '<div class="lw-notice"><b>첨부파일 본문</b> 국가법령정보센터에 본문이 첨부파일로만 올라와 있어, 첨부파일 「' + esc(t.file) + '」의 ' + esc(t.how) + '를 그대로 옮겼습니다' + (t.ocr ? ' (스캔본 글자 인식)' : ' (스캔본 아님, 글자 인식 안 씀)') + '. <span>대조: ' + esc(t.checked) + '</span> <a href="' + esc(d.url) + '" target="_blank" rel="noopener">국가법령정보센터 원문</a></div>' +
      '<div class="lw-attach">' + esc(t.text) + '</div>';
  }
  // 본문에 그림으로만 들어 있는 표(예: 취업규칙 심사요령 「4. 구체적인 심사요령」)를 옮긴 것: 복사할 수 있는 표와 원문 그림.
  function tableHtml(t, d) {
    var tb = t.table, rows = tb.rows, h = '<div class="lw-card lw-tblcard" id="lwTbl"><div class="lw-tblh"><b>' + esc(t.after || '표') + '</b> <span>(원문은 그림, 글자로 옮김)</span>' +
      '<button type="button" class="lw-tcopy" data-tcopy="1">표 복사 (엑셀·한글에 붙여넣기)</button></div>' +
      '<div class="lw-notice"><b>옮긴 방법</b> ' + esc(t.how) + '. <span>' + esc(t.checked) + '</span> <a href="' + esc(t.source || d.url) + '" target="_blank" rel="noopener">국가법령정보센터 원문</a></div>' +
      '<div class="lw-tblwrap"><table class="lw-tbl"><thead><tr>' + tb.head.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>';
    // 같은 심사 항목·세부 항목·중점착안사항이 이어지면 칸을 합쳐 보여 줍니다(복사 버튼은 칸마다 값을 다 넣습니다).
    var same = function (a, b, col) { for (var k = 0; k <= col; k++) if (a[k] !== b[k]) return false; return true; };
    var span = function (col, i) { var n = 1; while (i + n < rows.length && same(rows[i + n], rows[i], col)) n++; return n; };
    rows.forEach(function (r, i) {
      h += '<tr>';
      for (var c = 0; c < 5; c++) {
        if (c < 3 && i > 0 && same(rows[i - 1], r, c)) continue;
        var n = c < 3 ? span(c, i) : 1;
        h += '<td' + (n > 1 ? ' rowspan="' + n + '"' : '') + (c === 4 ? ' class="act' + (r[4] === '변경명령' ? ' red' : '') + '"' : '') + '>' + esc(r[c]).replace(/\n/g, '<br>') + '</td>';
      }
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    if (t.images && t.images.length) h += '<details class="lw-timgs"><summary>원문 그림 ' + t.images.length + '장 보기 (대조용)</summary>' + t.images.map(function (u, i) { return '<img loading="lazy" src="' + esc(u) + '" alt="원문 그림 ' + (i + 1) + '">'; }).join('') + '</details>';
    return h + '</div>';
  }
  function copyTable(btn) {
    var t = ATTACH[CUR]; if (!t || !t.table) return;
    var q = function (v) { return /[\t\n"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var tsv = [t.table.head].concat(t.table.rows).map(function (r) { return r.map(q).join('\t'); }).join('\n');
    var tbl = document.querySelector('#lwTbl table');
    var done = function () { btn.textContent = '복사했습니다'; setTimeout(function () { btn.textContent = '표 복사 (엑셀·한글에 붙여넣기)'; }, 1500); };
    try {
      if (window.ClipboardItem && navigator.clipboard.write) navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([tsv], { type: 'text/plain' }), 'text/html': new Blob([tbl.outerHTML], { type: 'text/html' }) })]).then(done, function () { navigator.clipboard.writeText(tsv).then(done); });
      else navigator.clipboard.writeText(tsv).then(done);
    } catch (e) { }
  }
  function openLaw(id, artKey, terms) {
    CUR = id; drawSide();
    $('lwMain').innerHTML = '<div class="lw-card lw-empty">법령 본문을 불러오는 중입니다.</div>';
    return loadDoc(id).then(function (d) {
      var chs = [], seen = {};
      d.articles.forEach(function (a) { var c = a.ch.split(' > ')[0]; if (c && !seen[c]) { seen[c] = 1; chs.push([c, a.k]); } });
      var h = '<div class="lw-card"><div class="lw-title"><h2>' + esc(d.name) + newOf([id]) + '</h2><span class="hd">' + esc(d.head) + '</span> <button type="button" data-send="law" data-d="' + esc(id) + '">공유</button></div>' +
        '<div class="lw-meta">조문 ' + d.articles.length + '개 · <a href="' + esc(d.url) + '" target="_blank" rel="noopener">국가법령정보센터 원문</a> · 받은 날 ' + esc(d.fetchedAt) + '</div>' +
        // 본문이 첨부파일(PDF·HWP)로만 올라온 행정규칙(예: 최저임금 고시): 받은 글은 담당 부서 한 줄뿐이라 원문 첨부파일을 보라고 알립니다.
        (/폐지\]\s*$/.test(d.head || '') ? '<div class="lw-notice lw-repeal"><b>폐지 고시</b> 이 고시는 다른 고시를 폐지하는 고시입니다. 시행일(' + esc((d.head.match(/시행\s*([\d.\s]+?)\.?\]/) || ['', ''])[1]) + '.)부터 폐지 대상 고시는 효력을 잃습니다.</div>' : '') +
        (ATTACH[id] && ATTACH[id].admRulSeq === d.admRulSeq ? attachHtml(ATTACH[id], d) :
        (d.admRulSeq && d.articles.length === 1 && d.articles[0].no === '본문' && d.articles[0].text.length < 120
          ? '<div class="lw-notice"><b>본문은 첨부파일</b> 국가법령정보센터에 이 ' + esc(d.kind || '행정규칙') + '의 본문이 첨부파일로만 올라와 있어 여기에는 내용(금액 등)이 없습니다. <a href="' + esc(d.url) + '" target="_blank" rel="noopener">국가법령정보센터 원문</a>에서 첨부파일을 열어 확인하세요.</div>' : '')) +
        (chs.length ? '<div class="lw-toc">' + chs.map(function (c) { return '<button type="button" data-go="' + esc(c[1]) + '">' + esc(c[0].replace(/\s*<[^>]*>\s*$/, '')) + '</button>'; }).join('') + '</div>' : '') +
        '</div><div class="lw-card">';
      var prev = null;
      d.articles.forEach(function (a) {
        if (a.ch !== prev) { if (a.ch) h += '<div class="lw-ch">' + esc(a.ch) + '</div>'; prev = a.ch; }
        h += artHtml(d, a, terms, artKey === a.k);
      });
      h += '</div>';
      if (ATTACH[id] && ATTACH[id].admRulSeq === d.admRulSeq && ATTACH[id].table) h += tableHtml(ATTACH[id], d);
      if (d.addenda.length || d.tables.length) {
        h += '<div class="lw-card lw-add">';
        if (d.tables.length) h += '<details open><summary>별표·서식 (' + d.tables.length + '건)</summary>' + d.tables.map(function (t) { return '<div class="ad"><a href="' + esc(t.url) + '" target="_blank" rel="noopener">' + esc(t.title) + '</a></div>'; }).join('') + '</details>';
        if (d.addenda.length) h += '<details><summary>부칙 (' + d.addenda.length + '건, 최근 것부터)</summary>' + d.addenda.slice().reverse().map(function (a) { return '<div class="ad"><b>' + esc(a.title) + '</b><div class="tx">' + fmt(a.text, terms) + '</div></div>'; }).join('') + '</details>';
        h += '</div>';
      }
      $('lwMain').innerHTML = h;
      if (artKey) { var el = $('lwA-' + artKey); if (el) el.scrollIntoView({ block: 'start' }); } else window.scrollTo(0, 0);
      var hs = '#law=' + id + (artKey ? '&a=' + artKey : '');
      if (location.hash !== hs) history.replaceState(null, '', hs);
    }).catch(function (e) { $('lwMain').innerHTML = '<div class="lw-card lw-empty">법령 본문을 받지 못했습니다. (' + esc(e.message) + ')</div>'; });
  }
  // ---------- 연결 조문 미리보기(작은 창) ----------
  function refTargets(r) {
    if (r.dataset.dl) return (DLINK[r.dataset.dl] || []).map(function (x) { return { id: lawId(x.law), name: x.law, k: x.k, no: x.no }; });
    var p = r.dataset.ref.split('|'), m = meta(p[0]);
    return [{ id: p[0], name: m ? m.name : '', k: p[1], no: r.title.replace(/^.*」\s*/, '') }];
  }
  var POPSTACK = [], POPTOK = 0;            // 작은 창 안에서 링크를 따라가면 앞 화면을 쌓아 두고 「← 이전」로 돌아갑니다.
  function closePop() { var p = $('lwPop'); if (p) p.classList.remove('show'); POPSTACK = []; }
  function showPop(r) {
    var p = $('lwPop');
    if (!p) {
      p = document.createElement('div'); p.id = 'lwPop'; p.className = 'lw-pop'; p.setAttribute('role', 'dialog');
      document.body.appendChild(p);
      p.addEventListener('click', function (e) {
        if (e.target.closest('.x')) { closePop(); return; }
        if (e.target.closest('.bk')) { if (POPSTACK.length) { POPTOK++; p.innerHTML = POPSTACK.pop(); p.scrollTop = 0; } return; }
        var o = e.target.closest('[data-open]');
        if (o) { closePop(); if (MODE !== 'law') setMode('law', true); $('lwQ').value = ''; openLaw(o.dataset.open, o.dataset.art || null); return; }
        var rr = e.target.closest('a.lw-ref');
        if (rr && !rr.classList.contains('ext')) { e.preventDefault(); showPop(rr); }
      });
      document.addEventListener('mousedown', function (e) { if (p.classList.contains('show') && !p.contains(e.target) && !e.target.closest('a.lw-ref')) closePop(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePop(); });
    }
    var inner = p.contains(r);
    if (inner && p.classList.contains('show')) POPSTACK.push(p.innerHTML); else POPSTACK = [];
    var tok = ++POPTOK;
    var head = function (title) { return '<div class="pt">' + (POPSTACK.length ? '<button type="button" class="bk" aria-label="앞 화면">← 이전</button>' : '') + '<b>' + title + '</b><button type="button" class="x" aria-label="닫기">×</button></div>'; };
    if (!inner) {
      var b = r.getBoundingClientRect(), w = Math.min(560, window.innerWidth - 16);
      p.style.width = w + 'px';
      p.style.left = Math.max(8, Math.min(b.left, window.innerWidth - w - 8)) + 'px';
      var below = window.innerHeight - b.bottom;
      if (below > 260 || below > b.top) { p.style.top = (b.bottom + 6) + 'px'; p.style.bottom = ''; p.style.maxHeight = Math.max(160, below - 16) + 'px'; }
      else { p.style.top = ''; p.style.bottom = (window.innerHeight - b.top + 6) + 'px'; p.style.maxHeight = Math.max(160, b.top - 16) + 'px'; }
    }
    if (r.dataset.tbl) {                     // 다른 법령의 별표·서식
      var tp = r.dataset.tbl.split('|');
      p.innerHTML = head('별표·서식: ' + esc(r.textContent)) + '<div class="pb">불러오는 중입니다.</div>';
      p.classList.add('show'); p.scrollTop = 0;
      loadDoc(tp[0]).then(function (d) {
        if (tok !== POPTOK) return;
        var t = tblOf(d, tp[1]), pb = p.querySelector('.pb'); if (!pb) return;
        pb.innerHTML = t ? '<div class="pa"><div class="ph">「' + esc(d.name) + '」 ' + esc(t.title) + '</div><div class="pn"><a href="' + esc(t.url) + '" target="_blank" rel="noopener">국가법령정보센터에서 이 별표·서식 열기</a></div></div><div class="ps">연결: 「' + esc(d.name) + '」의 별표·서식 목록에서 찾은 것</div>'
          : '<div class="pn">「' + esc(d.name) + '」의 별표·서식 목록에서 ' + esc(r.textContent) + '을(를) 찾지 못했습니다. <a href="' + esc(d.url) + '" target="_blank" rel="noopener">국가법령정보센터 원문</a></div>';
      }).catch(function (e) { var pb = p.querySelector('.pb'); if (pb) pb.textContent = '받지 못했습니다. (' + e.message + ')'; });
      return;
    }
    var ts = refTargets(r);
    p.innerHTML = head(r.dataset.dl ? '위임된 조문: ' + esc(r.textContent) : '인용 조문') + '<div class="pb">불러오는 중입니다.</div>';
    p.classList.add('show'); p.scrollTop = 0;
    // 연결된 조문이 많으면(예: 산업안전보건법 제38조 → 안전보건규칙 수백 개 조문) 목록만 보여 주고, 누르면 그 조문을 띄웁니다.
    if (ts.length > 6) {
      p.querySelector('.pb').innerHTML = '<div class="pn">연결된 조문 ' + ts.length + '개</div><div class="plist">' + ts.map(function (t) {
        var x = r.dataset.dl ? DLINK[r.dataset.dl].filter(function (y) { return y.k === t.k && y.law === t.name; })[0] : null;
        var lab = '「' + esc(t.name) + '」 ' + esc(t.no) + (x && x.title ? '(' + esc(x.title) + ')' : '');
        return t.id ? '<a class="lw-ref" href="#law=' + esc(t.id) + '&amp;a=' + esc(t.k) + '" data-ref="' + esc(t.id) + '|' + esc(t.k) + '" title="「' + esc(t.name) + '」 ' + esc(t.no) + '">' + lab + '</a>'
          : '<a class="lw-ref ext" href="' + esc(LAWURL + encodeURIComponent(t.name) + '/' + encodeURIComponent(t.no)) + '" target="_blank" rel="noopener">' + lab + '</a>';
      }).join('') + '</div><div class="ps">연결 정보: 국가법령정보센터 위임조문 링크</div>';
      return;
    }
    Promise.all(ts.map(function (t) {
      if (!t.id) return Promise.resolve('<div class="pa"><div class="ph">「' + esc(t.name) + '」 ' + esc(t.no) + '</div><div class="pn">이 DB에 없는 법령입니다. <a href="' + esc(LAWURL + encodeURIComponent(t.name) + '/' + encodeURIComponent(t.no)) + '" target="_blank" rel="noopener">국가법령정보센터에서 보기</a></div></div>');
      return loadDoc(t.id).then(function (d) {
        var a = d.articles.filter(function (x) { return x.k === t.k; })[0];
        if (!a) return '<div class="pa"><div class="ph">「' + esc(d.name) + '」 ' + esc(t.no) + '</div><div class="pn">현행 본문에서 이 조문을 찾지 못했습니다(삭제되었거나 번호가 바뀌었을 수 있습니다). <a href="' + esc(LAWURL + encodeURIComponent(d.name) + '/' + encodeURIComponent(t.no)) + '" target="_blank" rel="noopener">국가법령정보센터에서 보기</a></div></div>';
        return '<div class="pa"><div class="ph">「' + esc(d.name) + '」 ' + esc(a.no) + (a.title ? '(' + esc(a.title) + ')' : '') +
          '<span class="tools"><button type="button" data-open="' + esc(d.id) + '" data-art="' + esc(a.k) + '">조문 보기</button><button type="button" data-send="law" data-d="' + esc(d.id) + '" data-a="' + esc(a.k) + '">공유</button><a href="' + esc(artUrl(d, a)) + '" target="_blank" rel="noopener">원문</a></span></div>' +
          '<div class="tx">' + fmt(a.text, null, d, a) + '</div></div>';
      });
    })).then(function (hs) {
      if (tok !== POPTOK) return;
      var pb = p.querySelector('.pb'); if (!pb) return;
      pb.innerHTML = (hs.length ? hs.join('') : '<div class="pn">연결된 조문 정보가 없습니다.</div>') +
        '<div class="ps">' + (r.dataset.dl ? '연결 정보: 국가법령정보센터 위임조문 링크' : '연결: 조문 인용 문구를 읽어 이은 것(「법령명」·같은 법·법·영 + 제N조)') + '</div>';
    }).catch(function (e) { var pb = p.querySelector('.pb'); if (pb) pb.textContent = '조문을 받지 못했습니다. (' + e.message + ')'; });
  }
  function onMain(e) {
    var t = e.target;
    var rf = t.closest('a.lw-ref');
    if (rf) { if (!rf.classList.contains('ext')) { e.preventDefault(); showPop(rf); } return; }
    var tc = t.closest('[data-tcopy]');
    if (tc) { copyTable(tc); return; }
    var c = t.closest('[data-copy]');
    if (c) {
      loadDoc(CUR).then(function (d) {
        var a = d.articles.filter(function (x) { return x.k === c.dataset.copy; })[0];
        var s = '「' + d.name + '」 ' + a.no + (a.title ? '(' + a.title + ')' : '') + '\n' + a.text;
        try { navigator.clipboard.writeText(s); } catch (er) { }
        c.textContent = '복사했습니다'; setTimeout(function () { c.textContent = '복사'; }, 1500);
      });
      return;
    }
    var g = t.closest('[data-go]');
    if (g) { var el = $('lwA-' + g.dataset.go); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    var o = t.closest('[data-open]');
    if (o && !t.closest('a')) { openLaw(o.dataset.open, o.dataset.art || null, LAST ? LAST.terms : null); }
    var mo = t.closest('.lw-more');
    if (mo) drawResults(true);
  }

  // ---------- 검색 ----------
  function norm(s) { return s.replace(/\s+/g, '').replace(/[·ㆍ・]/g, 'ㆍ'); }
  function findLaw(name, kind) {
    var n = norm(name);
    var base = ABBR[n] || null;
    if (!base) {
      var cands = IDX.laws.filter(function (x) { return x.kind === '법률' && norm(x.name).indexOf(n) >= 0; });
      if (cands.length) base = cands[0].name;
    }
    if (!base) return null;
    var full = base + (kind === '시행령' ? ' 시행령' : kind === '시행규칙' ? ' 시행규칙' : '');
    return BYNAME[full] || null;
  }
  // "근기법 23조", "노조법 시행령 제14조의2", "23조의2"
  function parseJump(q) {
    var m = q.match(/^\s*(.*?)\s*(시행령|시행규칙|령|규칙)?\s*제?\s*(\d+)\s*조(?:\s*의\s*(\d+))?\s*$/);
    if (!m) return null;
    var kind = m[2] === '령' ? '시행령' : m[2] === '규칙' ? '시행규칙' : m[2] || '';
    var id = m[1] ? findLaw(m[1], kind) : (kind && CUR ? findLaw(meta(CUR).name.replace(/ 시행(령|규칙)$/, ''), kind) : CUR);
    if (!id) return null;
    return { id: id, k: m[3] + '-' + (m[4] || '0') };
  }
  function runQuery() {
    if (!IDX) return;
    var q = $('lwQ').value.trim();
    $('lwHint').innerHTML = '';
    if (!q) { LAST = null; if (CUR) openLaw(CUR, null); else showHome(); return; }
    var j = parseJump(q);
    if (j) {
      loadDoc(j.id).then(function (d) {
        var ok = d.articles.some(function (a) { return a.k === j.k; });
        $('lwHint').innerHTML = ok ? '<b>' + esc(d.name) + '</b>의 해당 조문으로 이동했습니다.' : '<b>' + esc(d.name) + '</b>에 그 조문이 없습니다.';
        LAST = null; openLaw(j.id, ok ? j.k : null);
      });
      return;
    }
    var terms = q.split(/\s+/).filter(Boolean);
    var lt = terms.map(function (t) { return t.toLowerCase(); });
    var scope = document.querySelector('input[name=lwScope]:checked').value;
    var ids = scope === 'cur' && CUR ? [CUR] : IDX.laws.map(function (x) { return x.id; });
    var withAdd = $('lwAdd').checked;
    var my = (runQuery.seq = (runQuery.seq || 0) + 1);
    if (ids.some(function (id) { return !DOCS[id]; })) $('lwMain').innerHTML = '<div class="lw-card lw-empty">법령 본문을 불러오는 중입니다(처음 한 번만).</div>';
    loadAll(ids).then(function (docs) {
      if (my !== runQuery.seq) return;
      var res = [];
      docs.forEach(function (d) {
        d.articles.forEach(function (a) {
          if (lt.every(function (t) { return a.lc.indexOf(t) >= 0; })) {
            var tl = (a.no + ' ' + a.title).toLowerCase();
            res.push({ d: d, a: a, sc: lt.filter(function (t) { return tl.indexOf(t) >= 0; }).length });
          }
        });
        if (withAdd) d.addenda.forEach(function (a, i) {
          if (lt.every(function (t) { return a.lc.indexOf(t) >= 0; })) res.push({ d: d, ad: a, sc: -1 });
        });
      });
      res.sort(function (x, y) { return y.sc - x.sc; });
      LAST = { q: q, terms: terms, res: res, scope: scope };
      SHOWN = 0;
      drawResults(false);
    }).catch(function (e) { $('lwMain').innerHTML = '<div class="lw-card lw-empty">법령 본문을 받지 못했습니다. (' + esc(e.message) + ')</div>'; });
  }
  function snippet(text, lt) {
    var lc = text.toLowerCase(), i = -1;
    for (var k = 0; k < lt.length && i < 0; k++) i = lc.indexOf(lt[k]);
    var s = Math.max(0, i - 80), e = Math.min(text.length, (i < 0 ? 0 : i) + 220);
    return (s > 0 ? '…' : '') + text.slice(s, e) + (e < text.length ? '…' : '');
  }
  function drawResults(more) {
    var L = LAST; if (!L) return;
    var lt = L.terms.map(function (t) { return t.toLowerCase(); });
    var from = more ? SHOWN : 0, to = Math.min(L.res.length, from + 100);
    var h = L.res.slice(from, to).map(function (r) {
      if (r.ad) return '<div class="lw-res" data-open="' + esc(r.d.id) + '"><div class="t"><span class="ln">' + esc(r.d.name) + '</span>' + newOf([r.d.id]) + ' ' + esc(r.ad.title) + '</div><div class="s">' + mark(esc(snippet(r.ad.text, lt)), L.terms) + '</div></div>';
      return '<div class="lw-res" data-open="' + esc(r.d.id) + '" data-art="' + esc(r.a.k) + '"><div class="t"><span class="ln">' + esc(r.d.name) + '</span>' + newOf([r.d.id]) + ' ' + mark(esc(r.a.no + (r.a.title ? '(' + r.a.title + ')' : '')), L.terms) + '</div><div class="s">' + mark(esc(snippet(r.a.text, lt)), L.terms) + '</div></div>';
    }).join('');
    SHOWN = to;
    var moreBtn = SHOWN < L.res.length ? '<button type="button" class="lw-more">100건 더 보기 (' + (L.res.length - SHOWN).toLocaleString() + '건 남음)</button>' : '';
    if (more) {
      var box = $('lwResBox'); var old = box.querySelector('.lw-more'); if (old) old.remove();
      box.insertAdjacentHTML('beforeend', h + moreBtn);
      return;
    }
    $('lwHint').innerHTML = '<b>' + L.res.length.toLocaleString() + '</b>개 조문' + ($('lwAdd').checked ? '·부칙' : '') + '에 「' + esc(L.q) + '」의 낱말이 모두 들어 있습니다' + (L.scope === 'cur' && CUR ? ' (' + esc(meta(CUR).name) + ')' : ' (전체 법령)') + '. 조문을 누르면 법령 본문에서 그 조문을 엽니다.';
    $('lwMain').innerHTML = '<div class="lw-card" id="lwResBox">' + (h || '<div class="lw-empty">찾은 조문이 없습니다.</div>') + moreBtn + '</div>';
    window.scrollTo(0, 0);
  }


  // ---------- 최근 개정 내용(AS-IS / TO-BE) ----------
  // 데이터: laws/changes.json — tools/laws/fetch-changes.mjs 가 국가법령정보센터 신구조문대비표를 받아 만듭니다.
  // 변경 부분은 \u0001…\u0002(국가법령정보센터의 빨간 글씨), 조문 제목은 \u0003…\u0004 로 저장돼 있습니다.
  var CHG = null, CHGP = null, CHGS = { months: 3, basis: 'anc', scope: '' };
  function loadChanges() {
    if (CHGP) return CHGP;
    CHGP = fetch('laws/changes.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('changes ' + r.status); return r.json(); })
      .then(function (d) { CHG = d; return d; }).catch(function (e) { CHGP = null; throw e; });
    return CHGP;
  }
  function chgCell(t) {
    return esc(t || '').replace(/\u0001/g, '<span class="chg">').replace(/\u0002/g, '</span>').replace(/\u0003/g, '<b>').replace(/\u0004/g, '</b>').replace(/\n/g, '<br>');
  }
  function dot(d) { return d ? d.replace(/^(\d{4})-?(\d{2})-?(\d{2})$/, function (_, y, m, dd) { return y + '. ' + (+m) + '. ' + (+dd) + '.'; }) : ''; }
  function iso(d8) { return d8 && d8.length === 8 ? d8.slice(0, 4) + '-' + d8.slice(4, 6) + '-' + d8.slice(6) : d8 || ''; }
  function todayKst() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  function monthsAgo(n) { var d = new Date(Date.now() + 9 * 3600e3); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); }
  function openChanges() {
    if (!$('lwChg')) {
      var m = document.createElement('div');
      m.id = 'lwChg'; m.className = 'lw-modal';
      m.innerHTML = '<div class="lw-mbox" role="dialog" aria-modal="true" aria-label="최근 개정 내용">' +
        '<div class="lw-mhead"><b>최근 개정 내용</b><span class="lw-msub">AS-IS(개정 전) / TO-BE(개정 후) · 바뀐 부분은 <span class="chg">파란 밑줄</span></span>' +
        '<span class="lw-mtools"><button type="button" id="lwChgPrint">인쇄</button><button type="button" id="lwChgClose" aria-label="닫기">닫기</button></span></div>' +
        '<div class="lw-mctl"><span class="lw-seg" id="lwChgPer">' + [[1, '1개월'], [3, '3개월'], [6, '6개월'], [12, '1년']].map(function (x) { return '<button type="button" data-m="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</span>' +
        '<select id="lwChgBasis"><option value="anc">공포일 기준</option><option value="ef">시행일 기준</option></select>' +
        '<select id="lwChgScope"></select></div>' +
        '<div class="lw-mbody" id="lwChgBody"></div></div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (e) { if (e.target === m) closeChanges(); });
      $('lwChgClose').addEventListener('click', closeChanges);
      $('lwChgPrint').addEventListener('click', function () { document.body.classList.add('lw-printing'); window.print(); setTimeout(function () { document.body.classList.remove('lw-printing'); }, 500); });
      $('lwChgPer').addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (b) { CHGS.months = +b.dataset.m; drawChanges(); } });
      $('lwChgBasis').addEventListener('change', function () { CHGS.basis = this.value; drawChanges(); });
      $('lwChgScope').addEventListener('change', function () { CHGS.scope = this.value; drawChanges(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('lwChg').classList.contains('show')) closeChanges(); });
    }
    // 범위: 보고 있는 법령이 있으면 그 법령(법·령·규칙 묶음), 없으면 전체
    var fam = CUR ? famOf(CUR) : null;
    var opts = '<option value="">전체 법령</option>' + IDX.groups.filter(function (g) { return !g.adm; }).map(function (g) {
      return '<optgroup label="' + esc(g.group) + '">' + g.laws.map(function (f) {
        return '<option value="f:' + esc(f.items[0]) + '">' + esc(f.name) + ' (법·령·규칙)</option>' + f.items.map(function (id) { return '<option value="' + esc(id) + '">　' + esc(meta(id).name) + '</option>'; }).join('');
      }).join('') + '</optgroup>';
    }).join('');
    $('lwChgScope').innerHTML = opts;
    CHGS.scope = fam ? 'f:' + fam.items[0] : '';
    $('lwChgScope').value = CHGS.scope;
    $('lwChg').classList.add('show');
    document.body.style.overflow = 'hidden';
    $('lwChgBody').innerHTML = '<div class="lw-empty">개정 내용을 불러오는 중입니다.</div>';
    loadChanges().then(drawChanges).catch(function (e) { $('lwChgBody').innerHTML = '<div class="lw-empty">개정 내용을 받지 못했습니다. (' + esc(e.message) + ')</div>'; });
  }

  // 제·개정이유를 조문별로 잇기: 이유 원문의 괄호 안에 적힌 조문 번호(예: "(제60조제5항 신설)")로만 연결합니다.
  // 표의 조문과 맞는 번호가 없거나 타법개정이면 표 전체에 이유 원문을 한 칸으로 붙입니다. 추정해서 나누지 않습니다.
  function artKeyOf(t) { var m = /\u0003\s*제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/.exec(t || ''); return m ? m[1] + '-' + (m[2] || '0') : null; }
  function reasonItems(reason) {
    var lines = String(reason || '').split('\n'), items = [], cur = null;
    lines.forEach(function (l) {
      if (/^(\[[^\]]+\]|<법제처 제공>)$/.test(l)) return;
      if (!cur || /^(?:[가-하]\.|\d+\)|\d+\.|[①-⑳]|[-○●▶◦·]|◇)/.test(l)) { cur = { text: l, keys: [] }; items.push(cur); }
      else cur.text += '\n' + l;
    });
    items.forEach(function (it) {
      var re = /\(([^()]*?제\s*\d+\s*조[^()]*)\)/g, m;
      while ((m = re.exec(it.text))) {
        var inner = m[1].replace(/「[^」]*」\s*(?:제\s*\d+\s*조(?:\s*의\s*\d+)?[^,ㆍ·및]*)?/g, ' ');
        var rg = /제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:[^,ㆍ·및부]*?부터\s*제\s*(\d+)\s*조(?:\s*의\s*(\d+))?\s*까지)?/g, a;
        while ((a = rg.exec(inner))) {
          if (a[3]) { for (var n = +a[1]; n <= +a[3] && n - +a[1] < 60; n++) it.keys.push(n + '-0'); if (a[4]) it.keys.push(a[3] + '-' + a[4]); if (a[2]) it.keys.push(a[1] + '-' + a[2]); }
          else it.keys.push(a[1] + '-' + (a[2] || '0'));
        }
      }
    });
    return items;
  }
  function cmpTable(x) {
    var rows = x.rows, keys = [], k = null;
    rows.forEach(function (r) { k = artKeyOf(r[1]) || artKeyOf(r[0]) || k; keys.push(k); });
    // 타법개정은 다른 법령의 제·개정이유가 실려 조문 번호가 이 법령과 맞지 않으므로 잇지 않습니다.
    var other = /타법/.test(x.kind || '');
    var items = other ? [] : reasonItems(x.reason);
    var mapped = items.some(function (it) { return it.keys.some(function (kk) { return keys.indexOf(kk) >= 0; }); });
    var src = '<div class="lw-rsrc">출처: 국가법령정보센터 「제정·개정이유」</div>';
    var h = '';
    if (mapped) h += '<details class="lw-rall"><summary>제·개정이유 전문 보기</summary><div>' + esc(x.reason).replace(/\n/g, '<br>') + '</div></details>';
    h += '<table class="lw-cmp"><colgroup><col style="width:38%"><col style="width:38%"><col style="width:24%"></colgroup><thead><tr><th>AS-IS (개정 전)</th><th>TO-BE (개정 후)</th><th>비고 (제·개정이유)</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      var note = '';
      if (!mapped) {
        if (i === 0) note = '<td class="lw-note" rowspan="' + rows.length + '">' + (x.reason ? '<div class="lw-rlab">' + (other ? '타법개정: 이 개정을 일으킨 법령의 제·개정이유' : '조문별로 나누어 밝히지 않은 제·개정이유') + '</div>' + esc(x.reason).replace(/\n/g, '<br>') + src : '<span class="muted">' + esc(x.reasonNote || '국가법령정보센터에 실린 제·개정이유가 없습니다.') + '</span>') + '</td>';
      } else if (i === 0 || keys[i] !== keys[i - 1]) {
        var span = 1; while (i + span < rows.length && keys[i + span] === keys[i]) span++;
        var hit = keys[i] ? items.filter(function (it) { return it.keys.indexOf(keys[i]) >= 0; }) : [];
        note = '<td class="lw-note" rowspan="' + span + '">' + (hit.length ? hit.map(function (it) { return '<div class="lw-ritem">' + esc(it.text).replace(/\n/g, '<br>') + '</div>'; }).join('') + src : '<span class="muted">이유 원문에 이 조문을 가리킨 내용이 없습니다. 위 「제·개정이유 전문」을 참고하세요.</span>') + '</td>';
      }
      h += '<tr><td>' + chgCell(r[0]) + '</td><td>' + chgCell(r[1]) + '</td>' + note + '</tr>';
    });
    return h + '</tbody></table>';
  }
  function closeChanges() { $('lwChg').classList.remove('show'); document.body.style.overflow = ''; }
  function famOf(id) { var r = null; IDX.groups.forEach(function (g) { g.laws.forEach(function (f) { if (f.items.indexOf(id) >= 0) r = f; }); }); return r; }
  function drawChanges() {
    if (!CHG) return;
    document.querySelectorAll('#lwChgPer button').forEach(function (b) { b.classList.toggle('on', +b.dataset.m === CHGS.months); });
    var from = monthsAgo(CHGS.months), today = todayKst();
    var ids = null;
    if (CHGS.scope.indexOf('f:') === 0) { var f = famOf(CHGS.scope.slice(2)); ids = f ? f.items : []; }
    else if (CHGS.scope) ids = [CHGS.scope];
    var list = CHG.items.filter(function (x) {
      if (ids && ids.indexOf(x.lawId) < 0) return false;
      var d = CHGS.basis === 'ef' ? x.efDate : iso(x.ancYd);
      return d && d >= from;
    });
    list.sort(function (a, b) { var da = CHGS.basis === 'ef' ? a.efDate : iso(a.ancYd), db = CHGS.basis === 'ef' ? b.efDate : iso(b.ancYd); return da < db ? 1 : da > db ? -1 : 0; });
    var per = { 1: '1개월', 3: '3개월', 6: '6개월', 12: '1년' }[CHGS.months];
    var h = '<div class="lw-mnote">' + (CHGS.basis === 'ef' ? '시행일' : '공포일') + '이 ' + dot(from) + ' 이후인 개정 <b>' + list.length + '</b>건' +
      (CHGS.basis === 'ef' ? ' (시행 예정 포함)' : '') + ' · 최근 ' + per + ' · 출처: 국가법령정보센터 신구조문대비표 · 최종 확인 시점 ' + esc(fmtTs(CHG.checkedAt)) + '</div>';
    if (!list.length) h += '<div class="lw-empty">이 기간에 개정된 내용이 없습니다.</div>';
    list.forEach(function (x) {
      var soon = x.efDate && x.efDate > today;
      h += '<section class="lw-amd"><div class="lw-amdh"><b>' + esc(x.name) + '</b>' + NLRC_NEW.badge(x.addedAt) + ' <span>' + esc(x.no) + ' · ' + esc(x.kind) + '</span>' +
        '<span class="lw-dates">공포 ' + esc(dot(iso(x.ancYd))) + ' · 시행 ' + esc(dot(x.efDate)) + (soon ? ' <em class="lw-soon">시행 예정</em>' : '') + '</span>' +
        '<a href="' + esc(LAWURL + encodeURIComponent(x.name)) + '" target="_blank" rel="noopener">원문</a></div>' +
        cmpTable(x) + '</section>';
    });
    $('lwChgBody').innerHTML = h;
    $('lwChgBody').scrollTop = 0;
  }

  // ---------- 주소(#law=ID&a=23-0) ----------
  function fromHash() {
    var h = location.hash;
    if (!/^#law/.test(h)) return;
    var m = h.match(/^#law=([0-9A-Z-]+)(?:&a=(\d+-\d+))?/);
    if (m) loadIndex().then(function () { if (meta(m[1])) openLaw(m[1], m[2] || null); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
