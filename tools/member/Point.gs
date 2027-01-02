/**
 * 자문업무 도우미: 업로드 실적, 실적으로 의견서 읽기와 다운로드, 읽기·다운로드 요청과 승인
 * (시트 이름과 구분에 남은 「포인트」「지급」은 이미 적힌 기록을 읽기 위한 것이고, 화면에서는 「업로드 실적」「부여」라고 합니다)
 *
 * Code.gs, Office.gs, Opinion.gs, Perm.gs, News.gs 와 같은 Apps Script 프로젝트에 넣습니다. 시트와 폴더는 처음 쓸 때 저절로 생깁니다.
 *
 *  - 의견서(3)는 올리는 즉시 올린 사람의 실적으로 인정됩니다(노무사님 결정, 2027. 1. 1.). 업무자료(1)는 공개되면 저절로, 회원사 규정(1)은 시스템 관리자가 확인하면 인정됩니다.
 *  - 잔액은 따로 저장하지 않고 「포인트 기록」의 「완료」 줄을 더해 셉니다. 같은 파일(내용의 SHA-256이 같은 파일)은 한 번만 적습니다.
 *  - 의견서를 읽거나 내려받으면 정한 포인트를 뺍니다. 기준과 의견서별 값, 공개 여부는 관리자와 시스템 관리자가 정하고 시스템 관리자가 정한 값이 늘 우선합니다(ptRate_).
 *  - 포인트를 써서 받은 의견서는 다시 받을 때 포인트를 쓰지 않습니다. 승인받은 요청은 한 번만 받을 수 있고, 받은 때를 적습니다.
 *  - 열람 승인은 요청한 회원 팀의 팀장·선임팀장, 다운로드 승인은 관리자가 하고, 시스템 관리자는 모두 할 수 있습니다(ptSeen_). 누구인지는 로그인 표로 확인하고, 잠근 채로 다시 읽어 먼저 처리한 것만 남깁니다.
 *  - 적립 확인, 포인트를 쓸 수 있는 회원의 범위, 포인트 지급과 회수는 시스템 관리자만 합니다(회원 관리 비밀번호와 계정).
 */
var PT_LOG = { name: '포인트 기록', head: ['기록번호', '시각', '회원번호', '이름', '구분', '포인트', '상태', '내용', '자료번호', '파일 확인값', '확장자', '크기(바이트)', '파일ID', '처리 시각', '인정 비율'] };
var PT_ASK = { name: '의견서 다운로드 요청', head: ['요청번호', '요청 시각', '회원번호', '이름', '등록번호', '의견서', '사유', '상태', '처리한 사람', '처리 시각', '내려받은 시각', '시스템 관리자 결정', '종류'] };
var PT_SELLS = ['all', 'see', 'off'];   // 포인트 다운로드·요청 범위: 모든 회원, 검색이 허용된 회원만, 받지 않음
// 의견서마다(등록번호 * 는 모든 의견서의 기준) 시스템 관리자의 줄과 관리자의 줄을 따로 둡니다. 빈칸은 정하지 않음
var PT_SET = { name: '의견서 차감 기준', head: ['등록번호', '정한 쪽', '공개', '읽기', '다운로드', '팀장·선임팀장 읽기', '팀장·선임팀장 다운로드', '바꾼 사람', '바꾼 시각'] };
var PT_RATE = ['Y', 0.5, 2, 0, 1], PT_LEAD = ['팀장', '선임팀장'];                                    // 처음 값(노무사님 결정, 2027. 1. 1.)
var PT_DIR = '회원사 규정 접수(공유 금지)', PT_DAY = 50;                                               // 회원 한 사람이 하루에 올릴 수 있는 규정과 자료 수
var PT_SHARE = 'https://script.google.com/macros/s/AKfycbzBEX9GjIu9s0wn9kIXLsOX1gTnEParGMvRrL0Z48OkESYR-cUJJ2-uQw-vgy-hxCvp/exec';   // 업무자료 공유 저장소(docs/share.js 의 API 와 같음)

function point_(r) {
  if (/^adm/.test(String(r.act))) { admin_({ pw: r.pw, token: r.token }); return ptAdmin_(r); }
  var m = member_(r.token);
  switch (r.act) {
    case 'me': ptSettle_(); return ptMe_(m);
    case 'share': pmNeed_(m, 'point', r); return ptShare_(m, r);
    case 'rule': pmNeed_(m, 'point', r); return ptRule_(m, r);
    case 'mine': return ptMine_(m);
    case 'asks': ptNeedAsk_(m); return ptAskAll_(m);
    case 'decide': ptNeedAsk_(m); return ptDecide_(m, r);
    case 'rates': ptMgr_(m, 'mgr.rate'); return ptRates_(m);
    case 'rateset': ptMgr_(m, 'mgr.rate'); ptRateSet_(m, r); return ptRates_(m);
    default: fail_('알 수 없는 요청입니다.');
  }
}
function ptProp_(k, v) { var p = props_(); if (v === undefined) return p.getProperty(k); p.setProperty(k, String(v)); }
function ptSell_() { var v = ptProp_('PT_SELL'); return PT_SELLS.indexOf(v) >= 0 ? v : 'all'; }        // 정하기 전에는 모든 회원(노무사님 결정, 2027. 1. 1.)

/* ---------- 기록 ---------- */
function ptRows_() {
  return ofRows_(PT_LOG).map(function (x, i) { return { n: i + 2, id: String(x[0]), at: x[1], no: String(x[2]), who: String(x[3]), kind: String(x[4]), pt: Number(x[5]) || 0, st: String(x[6]), what: String(x[7]).replace(/^시스템 관리자가 (?=부여$|회수$)/, '관리자가 '), doc: String(x[8]), hash: String(x[9]), ext: String(x[10]), size: Number(x[11]) || 0, file: String(x[12]), done: x[13], r: typeof x[14] === 'number' ? x[14] : '' }; });
}
function ptShow_(x) { return { id: x.id, at: iso_(x.at), who: x.who, kind: x.kind, pt: x.pt, st: x.st, what: x.what, file: !!x.file || ptDocOn_(x), doc: ptDocOn_(x) }; }
function ptDocOn_(x) { return x.kind === '의견서' && !!x.doc && x.st !== '취소'; }        // 지우지 않은 의견서의 줄
function ptBal_(no, R) { return (R || ptRows_()).reduce(function (s, x) { return s + (x.no === no && x.st === '완료' ? x.pt : 0); }, 0); }
// 잠근 뒤(locked_ 안)에서 부릅니다
function ptPut_(m, kind, pt, st, what, o) {
  o = o || {};
  ofSheet_(PT_LOG).appendRow([txt_(rand_().slice(0, 16)), new Date(), txt_(m.no), txt_(m.name), kind, pt, st, txt_(what), txt_(o.doc || ''), txt_(o.hash || ''), o.ext || '', o.size || '', txt_(o.file || ''), st === '완료' ? new Date() : '', o.r === undefined ? '' : o.r]);
}
function ptSt_(x, st) { var sh = ofSheet_(PT_LOG); sh.getRange(x.n, 7).setValue(st); sh.getRange(x.n, 14).setValue(new Date()); }
function ptHash_(b) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, b)); }
function ptDup_(hash) { return ptRows_().some(function (x) { return x.hash === hash && x.st !== '취소'; }); }
function ptMany_(m) { var t = Date.now() - 86400000; if (ptRows_().filter(function (x) { return x.no === m.no && /^(자료|규정)$/.test(x.kind) && x.at >= t; }).length >= PT_DAY) fail_('하루에 올릴 수 있는 수를 넘었습니다. 내일 다시 올려 주세요.'); }
// 레벨. 인정받은 활동마다 정한 경험치(PT_ACTS, 시스템 관리자가 바꿈)를 더해 정합니다. 따로 저장하지 않으므로 값을 바꾸면 지난 활동에도 적용됩니다. 실적을 써도 줄지 않고, 인정이 취소되면 빠지며, 시스템 관리자의 부여·회수는 넣지 않습니다
// 계급마다 필요한 경험치. 아이언부터 다이아몬드까지 네 단계씩(IV, III, II, I), 그 뒤로 마스터, 그랜드마스터, 챌린저. docs/level.js 의 단계 수와 같아야 합니다
var PT_STEP = [0, 10, 20, 30, 40, 60, 80, 100, 120, 150, 180, 210, 240, 290, 340, 390, 440, 510, 580, 650, 720, 820, 920, 1020, 1120, 1270, 1420, 1570, 1800, 2600, 4000];
// 시스템 관리자가 바꾼 값은 PT_LEVEL 에 { step, cut } 로 적습니다
function ptSteps_() { return memo_('계급', function () { var s = ptJson_('PT_LEVEL').step; return Array.isArray(s) && s.length === PT_STEP.length ? s : PT_STEP; }); }
function ptLevel_(e) { return ptSteps_().filter(function (x) { return e >= x; }).length; }
// 매월 1일에 줄이는 경험치(노무사님 요청, 2027. 1. 1.). cut 은 [{ from: '2027-02', how: 'rate'|'fix', n }] 이고 그 달부터 다음 줄의 달 앞까지 적용합니다. 그래서 기준을 바꿔도 이미 지난 달에 줄어든 것은 그대로이고, 바꾼 기준은 다음 달 1일부터 적용됩니다
function ptCuts_() { var c = ptJson_('PT_LEVEL').cut; return Array.isArray(c) ? c : []; }
function ptCutAt_(C, ym) { return C.filter(function (c) { return c.from <= ym; }).pop() || { from: '', how: 'rate', n: 0 }; }
function ptNext_(ym) { var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)); return m === 12 ? (y + 1) + '-01' : y + '-' + ('0' + (m + 1)).slice(-2); }
// 달마다 얻은 경험치 G 를 처음부터 차례로 더하고 매월 1일에 줄입니다. 따로 저장하지 않으므로 몇 번을 계산해도 같습니다. L 을 주면 줄어든 달을 적습니다
function ptSum_(G, L) {
  var C = ptCuts_(), now = iso_(new Date()).slice(0, 7), all = Object.keys(G).sort(), e = 0; if (!all.length) return 0;
  for (var ym = all[0]; ym <= now; ym = ptNext_(ym)) {
    var c = ptCutAt_(C, ym), lost = Math.min(e, c.how === 'fix' ? c.n : e * c.n / 100);
    if (lost > 0) { if (L) L.push({ at: ym + '-01', exp: Math.round(e - lost) - Math.round(e) }); e -= lost; }
    e += G[ym] || 0;
  }
  return e;
}
function ptStepSet_(r) {
  var S = Array.isArray(r.step) ? r.step.map(Number) : [], c = r.cut || {}, n = Number(c.n), now = iso_(new Date()).slice(0, 7), to = ptNext_(now);
  if (S.length !== PT_STEP.length || S[0] !== 0 || S.some(function (x, i) { return !/^\d{1,7}$/.test(String(r.step[i])) || (i && x <= S[i - 1]); })) fail_('필요 경험치는 높은 계급일수록 큰 정수로 적어 주세요. 처음 계급은 0입니다.');
  if (['rate', 'fix'].indexOf(c.how) < 0) fail_('줄이는 방식을 선택해 주세요.');
  if (c.on === true && (!/^\d{1,5}$/.test(String(c.n)) || n < 1 || n > (c.how === 'rate' ? 100 : 10000))) fail_(c.how === 'rate' ? '줄이는 비율은 1%부터 100%까지의 정수로 적어 주세요.' : '줄이는 경험치는 1부터 10000까지의 정수로 적어 주세요.');
  var C = ptCuts_().filter(function (x) { return x.from <= now; }), old = ptCutAt_(C, now), v = { from: to, how: c.how, n: c.on === true ? n : 0 };
  if (old.n !== v.n || (v.n && old.how !== v.how)) C.push(v);
  ptProp_('PT_LEVEL', JSON.stringify({ step: S, cut: C })); MEMO_ = {};
}
// 활동마다 실적(p, 건)과 경험치(x)의 수치, 켜짐 여부(po, xo). 시스템 관리자가 한 표에서 바꿉니다(PT_ACTS). 실적은 그때의 값이 기록에 남고, 경험치는 늘 지금 값으로 셉니다
var PT_BASE = { '자료': { p: 1, po: true, x: 10, xo: true }, '규정': { p: 1, po: true, x: 10, xo: true }, '의견서': { p: 3, po: true, x: 30, xo: true }, '답변': { p: 1, po: true, x: 10, xo: true }, '조언': { p: 0.5, po: true, x: 5, xo: true }, '질문': { p: 0.5, po: false, x: 5, xo: false } }, PT_CAP = 3;
function ptIs_(k) { return Object.prototype.hasOwnProperty.call(PT_BASE, k); }
function ptJson_(k) { try { return JSON.parse(ptProp_(k) || '{}') || {}; } catch (e) { return {}; } }
function ptActs_() { return memo_('활동', ptActsRead_); }
function ptActsRead_() {
  var s = ptJson_('PT_ACTS'), old = ptJson_('PT_EXP'), o = {};        // PT_EXP: 경험치만 정하던 때의 값
  Object.keys(PT_BASE).forEach(function (k) { var b = PT_BASE[k], v = (s.acts || {})[k], e = old[k]; o[k] = v || { p: b.p, po: b.po, x: typeof e === 'number' && e ? e : b.x, xo: typeof e === 'number' ? e > 0 : b.xo }; });
  return { acts: o, day: typeof s.day === 'number' ? s.day : PT_CAP };
}
function ptActSet_(r) {
  var o = {}, half = function (v, lo) { var n = Number(v); return String(v) !== '' && n >= lo && n <= 1000 && n * 2 === Math.floor(n * 2); };
  Object.keys(PT_BASE).forEach(function (k) {
    var v = (r.acts || {})[k] || {}, x = Number(v.x); if (!half(v.p === undefined ? '' : v.p, 0.5)) fail_('실적은 0.5건부터 1000건까지 0.5건 단위로 적어 주세요. 주지 않으려면 표시를 끄면 됩니다.');
    if (!/^\d{1,4}$/.test(String(v.x)) || x < 1 || x > 1000) fail_('경험치는 1부터 1000까지의 정수로 적어 주세요. 주지 않으려면 표시를 끄면 됩니다.');
    o[k] = { p: Number(v.p), po: v.po === true, x: x, xo: v.xo === true };
  });
  if (!half(r.day === undefined ? '' : r.day, 0.5)) fail_('하루 한도는 0.5건부터 1000건까지 0.5건 단위로 적어 주세요.');
  ptProp_('PT_ACTS', JSON.stringify({ acts: o, day: Number(r.day) })); MEMO_ = {};
}
function ptMap_(f, on) { var A = ptActs_().acts, o = {}; Object.keys(A).forEach(function (k) { o[k] = A[k][on] ? A[k][f] : 0; }); return o; }
function ptGives_() { return ptMap_('p', 'po'); }
function ptPer_() { return ptMap_('x', 'xo'); }
// 인정한 비율. 하루 한도 때문에 일부만 인정된 댓글은 1보다 작습니다. 이 칸이 생기기 전의 줄은 그때의 기준으로 셉니다
function ptRatio_(x) { return x.r !== '' ? x.r : PT_BASE[x.kind].p ? x.pt / PT_BASE[x.kind].p : 1; }
// 회원마다, 인정된 달마다 얻은 경험치
function ptGot_(R) {
  var E = {}, P = ptPer_(); (R || ptRows_()).forEach(function (x) { if (!x.no || !ptIs_(x.kind) || x.st !== '완료') return; var g = E[x.no] = E[x.no] || {}, ym = iso_(x.done instanceof Date ? x.done : x.at).slice(0, 7); g[ym] = (g[ym] || 0) + P[x.kind] * ptRatio_(x); }); return E;
}
function ptExps_(R) { var E = ptGot_(R); Object.keys(E).forEach(function (no) { E[no] = Math.round(ptSum_(E[no])); }); return E; }
// 질문과 댓글처럼 바로 인정하는 활동. 하루 한도(댓글끼리, 질문끼리 따로) 안에서 적고 더해진 실적을 돌려줍니다. 잠근 뒤에 부릅니다
function ptToday_(no, kinds, R) { var d = iso_(new Date()).slice(0, 10); return (R || ptRows_()).reduce(function (s, x) { return s + (x.no === no && kinds.indexOf(x.kind) >= 0 && x.st !== '취소' && iso_(x.at).slice(0, 10) === d ? x.pt || ptRatio_(x) * PT_BASE[x.kind].p : 0); }, 0); }
function ptNow_(m, kind, what, doc, kinds) {
  var A = ptActs_(), a = A.acts[kind]; if (!a.po && !a.xo) return 0;
  var w = a.po ? a.p : PT_BASE[kind].p, t = Math.max(0, Math.min(w, A.day - ptToday_(m.no, kinds))); if (!t) return 0;
  ptPut_(m, kind, a.po ? t : 0, '완료', what, { doc: doc, r: t / w }); return a.po ? t : 0;
}
// 계급장과 레벨은 관리자, 시스템 관리자, 팀장, 선임팀장이 아닌 회원에게만 둡니다(노무사님 결정, 2027. 1. 1.). 경험치는 계속 쌓여 직책이 바뀌면 그때의 레벨이 나옵니다
function ptRanked_(x) { return !!x && PT_LEAD.indexOf(x.role) < 0 && (typeof nwBadge_ === 'function' ? !nwBadge_(x.no, x.name) && !nwTopNo_(x.no, x.name) : !rankOf_(x.name).badge && !rankOf_(x.name).owner); }
function ptLvs_(R) { var E = ptExps_(R), Y = {}; rows_().map(view_).forEach(function (x) { Y[x.no] = ptRanked_(x); }); return function (no) { return no && Y[no] ? ptLevel_(E[no] || 0) : 0; }; }
// got: 줄이기 전까지 모두 더한 경험치(화면이 「+EXP」를 띄울 때 견줍니다). cut: 다음 달 1일에 줄이는 기준, lost: 이번 달 1일에 줄어든 것
function ptLv_(m, R) {
  if (!ptRanked_(m)) return null; var G = ptGot_(R)[m.no] || {}, L = [], S = ptSteps_(), e = Math.round(ptSum_(G, L)), n = ptLevel_(e), now = iso_(new Date()).slice(0, 7), to = ptNext_(now), c = ptCutAt_(ptCuts_(), to), x = L[L.length - 1];
  return { n: n, exp: e, from: S[n - 1], next: S[n] || 0, per: ptPer_(), steps: S, got: Math.round(Object.keys(G).reduce(function (s, k) { return s + G[k]; }, 0)), cut: c.n ? { how: c.how, n: c.n, day: to + '-01' } : null, lost: x && x.at.slice(0, 7) === now ? -x.exp : 0 };
}
// 활동으로 인정받은 실적의 합(쓴 것과 부여·회수는 빼고). 화면이 「+실적」을 띄우는 데 씁니다
function ptEarn_(no, R) { return (R || ptRows_()).reduce(function (s, x) { return s + (x.no === no && ptIs_(x.kind) && x.st === '완료' ? x.pt : 0); }, 0); }
function ptMe_(m) {
  var R = ptRows_();
  return { ok: true, lv: ptLv_(m, R), earn: ptEarn_(m.no, R), bal: ptBal_(m.no, R), cost: ptCost_(ptSet_(), '*', m), sell: ptSell_(), give: ptGives_(), day: ptActs_().day, mgr: ptKinds_(m).length > 0, log: R.filter(function (x) { return x.no === m.no; }).reverse().slice(0, 100).map(ptShow_), asks: ptAsks_().filter(function (x) { return x.no === m.no; }).reverse().slice(0, 50).map(ptAskShow_).map(function (x) { if (x.top) { x.by = ''; delete x.top; } return x; }) };
}
function ptLost_(m, R) { var L = []; ptSum_(ptGot_(R)[m.no] || {}, L); return L; }
// 「내 정보」의 실적 집계와 최근 1달 취득내역. 경험치는 지금 기준으로 세고, 계급이 없는 회원(관리자, 팀장 등)에게는 주지 않습니다
function ptMine_(m) {
  var R = ptRows_().filter(function (x) { return x.no === m.no; }), P = ptPer_(), lv = ptLv_(m, R), sum = function (f) { return R.reduce(function (s, x) { return s + (x.st === '완료' && f(x) ? x.pt : 0); }, 0); };
  var d = new Date(), n = d.getDate(); d.setMonth(d.getMonth() - 1); if (d.getDate() !== n) d.setDate(0); var from = iso_(d).slice(0, 10);      // 3월 31일의 한 달 전은 2월 말일
  return { ok: true, bal: ptBal_(m.no, R), earn: ptEarn_(m.no, R), used: -sum(function (x) { return /^(읽기|다운로드)$/.test(x.kind); }), adj: sum(function (x) { return /^(지급|회수)$/.test(x.kind); }),
    wait: R.reduce(function (s, x) { return s + (x.st === '대기' ? x.pt : 0); }, 0), exp: lv ? lv.exp : null, from: from, cuts: lv ? ptLost_(m, R).filter(function (x) { return x.at >= from; }).reverse() : [],
    got: R.filter(function (x) { return (ptIs_(x.kind) || x.kind === '지급') && /^(완료|대기|제외)$/.test(x.st) && iso_(x.at).slice(0, 10) >= from; }).reverse().map(function (x) {
      return { at: iso_(x.at), kind: x.kind, what: x.what, pt: x.pt, st: x.st, exp: lv && ptIs_(x.kind) ? Math.round(P[x.kind] * ptRatio_(x) * 10) / 10 : 0 };
    }) };
}

/* ---------- 올리기 ---------- */
// 업무자료: 누가 올렸는지와 파일 확인값을 여기서 적고, 파일은 업무자료 공유 저장소로 넘깁니다
function ptShare_(m, r) {
  ptMany_(m);
  var b; try { b = Utilities.base64Decode(String(r.data || '')); } catch (e) { fail_('파일을 읽지 못했습니다.'); }
  var hash = ptHash_(b), ext = (/\.([a-z0-9]+)$/i.exec(clean_(r.file, 150)) || ['', ''])[1].toLowerCase();
  var d = ptCall_({ t: 'upload', title: r.title, desc: r.desc, by: r.by, cat: r.cat, agree: r.agree === true, file: r.file, data: r.data });
  if (!d.ok) fail_(d.error || '자료 저장소가 받지 않았습니다.');
  return locked_(function () {
    if (ptDup_(hash)) return { ok: true, pt: 'dup' };
    ptPut_(m, '자료', ptGives_()['자료'], '대기', clean_(r.title, 80), { r: 1, hash: hash, ext: ext, size: b.length }); return { ok: true, pt: 'wait' };
  });
}
function ptCall_(o) {
  try { var d = JSON.parse(UrlFetchApp.fetch(PT_SHARE, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(o), muteHttpExceptions: true }).getContentText()); return d && typeof d === 'object' ? d : {}; }
  catch (e) { console.error(e); return { ok: false, error: '업무자료 저장소에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.' }; }
}
// 대기 중인 자료가 공개되었는지 봅니다. 저장소가 접수번호를 알려 주지 않아, 올린 뒤에 공개된 자료 가운데 크기(바이트)와 확장자가 같은 것을 그 자료로 봅니다
function ptSettle_() {
  var c = CacheService.getScriptCache(), W = ptRows_().filter(function (x) { return x.kind === '자료' && x.st === '대기'; });
  if (!W.length || c.get('PT_SETTLE')) return; c.put('PT_SETTLE', '1', 120);
  var d = ptCall_({ t: 'list' }); if (!d.ok || !Array.isArray(d.items)) return;
  locked_(function () {
    var R = ptRows_(), used = {}; R.forEach(function (x) { if (x.doc) used[x.doc] = 1; });
    R.filter(function (x) { return x.kind === '자료' && x.st === '대기'; }).forEach(function (x) {
      var hit = d.items.filter(function (y) { return !used[y.id] && y.size === x.size && y.ext === x.ext && String(y.date) >= iso_(x.at).slice(0, 16); })[0]; if (!hit) return;
      used[hit.id] = 1; ofSheet_(PT_LOG).getRange(x.n, 9).setValue(txt_(hit.id)); ptSt_(x, '완료');
    });
  });
}
// 회원사 규정: 비공개 폴더에 받아 두고 시스템 관리자가 확인합니다. 회원에게는 목록이나 파일을 내주지 않습니다
function ptRule_(m, r) {
  var co = clean_(r.co, 60), title = clean_(r.title, 100), orig = clean_(r.file, 150), ext = (/\.([a-z0-9]+)$/i.exec(orig) || ['', ''])[1].toLowerCase();
  if (!co) fail_('회사명을 적어 주세요.'); if (!title) fail_('규정 이름을 적어 주세요.');
  ptMany_(m);
  var b = opBytes_(r.data, ext), hash = ptHash_(b);
  return locked_(function () {
    if (ptDup_(hash)) fail_('이미 올린 파일입니다.');
    var f = ptDir_().createFile(Utilities.newBlob(b, 'application/octet-stream', opName_({ co: co, title: title, day: '' }, ext)));
    try { ptPut_(m, '규정', ptGives_()['규정'], '대기', co + ' / ' + title, { r: 1, hash: hash, ext: ext, size: b.length, file: f.getId() }); } catch (e) { f.setTrashed(true); throw e; }
    return { ok: true, pt: 'wait' };
  });
}
function ptDir_() {
  var id = ptProp_('PT_DIR'); if (id) try { var o = DriveApp.getFolderById(id); if (!o.isTrashed()) return o; } catch (e) { }
  var d = DriveApp.createFolder(PT_DIR); ptProp_('PT_DIR', d.getId()); return d;
}
// 의견서(Opinion.gs 의 opAdd_ 가 잠근 채로 부름). 작성자와 상관없이 올린 사람에게 바로 인정합니다. 같은 파일은 인정하지 않고 이유만 적으며, 글자를 읽지 못한 파일은 시스템 관리자가 확인합니다
function ptOpinion_(m, id, f, b, ext, n) {
  var h = ptHash_(b); if (ptDup_(h)) { ptPut_(m, '의견서', 0, '제외', f.title + ' (전에 올린 파일과 같음)', { doc: id }); return 'dup'; }
  ptPut_(m, '의견서', ptGives_()['의견서'], n ? '완료' : '대기', f.title, { r: 1, doc: id, hash: h, ext: ext, size: b.length }); return n ? 'done' : 'wait';
}
// 의견서를 지우면 차감 기준도 지웁니다
function ptSetGone_(id) { var d = ptSet_()[id] || {}; [d.top, d.mgr].filter(Boolean).map(function (x) { return x.n; }).sort(function (a, b) { return b - a; }).forEach(function (n) { ofSheet_(PT_SET).deleteRow(n); }); }
// 의견서를 지우면 그 포인트도 거둡니다(이미 썼으면 잔액이 0보다 작아질 수 있음). 기다리던 요청은 닫습니다
function ptGone_(id) {
  ptSetGone_(id);
  ptRows_().forEach(function (x) { if (x.kind === '의견서' && x.doc === id && x.st !== '취소') ptSt_(x, '취소'); });
  ptAsks_().forEach(function (x) { if (x.doc === id && (x.st === '대기' || x.st === '승인')) ofSheet_(PT_ASK).getRange(x.n, 8).setValue('닫힘'); });
}

/* ---------- 포인트 다운로드와 요청(Opinion.gs 가 부름) ---------- */
// 이 회원이 보낸 요청의 상태. 의견서마다 마지막 요청만 봅니다
function ptAsked_(m, kind) {
  var S = {}, L = {}; ptAsks_().forEach(function (x) { if (x.no === m.no && x.kind === kind) L[x.doc] = x.st; });
  Object.keys(L).forEach(function (k) { var v = { '대기': 'wait', '승인': 'ok', '거부': 'no' }[L[k]]; if (v) S[k] = v; }); return S;
}
// 이 회원이 이 의견서를 어떻게 받을 수 있는지: own 올린 본인, paid 포인트로 받음, ok 승인됨(한 번), wait 승인 대기, no 거부
function ptStates_(m, D) {
  var S = ptAsked_(m, '다운로드');
  ptRows_().forEach(function (x) { if (x.no === m.no && x.kind === '다운로드' && x.st === '완료') S[x.doc] = 'paid'; });
  D.forEach(function (x) { if (x.by === m.no) S[x.id] = 'own'; });
  return S;
}
function ptOpen_(m, see) { var s = ptSell_(); return (s === 'all' || (s === 'see' && see)) && pmOk_(pmOf_(m.no).off, 'opinion.point'); }
// cost: 의견서마다 [읽기, 다운로드] 포인트. 비공개로 정한 의견서는 들어가지 않습니다. rd: 이미 읽었거나 읽기를 승인받아 실적을 더 빼지 않고 읽는 의견서, rs: 읽기 요청의 상태
function ptInfo_(m, see, D) {
  var S = ptSet_(), st = ptStates_(m, D), cost = {}, rd = ptReads_(m), rs = ptAsked_(m, '읽기'), price = ptCostOf_(S, m);
  D.forEach(function (x) { if (ptPub_(S, x.id)) cost[x.id] = price(x.id); else { if (st[x.id] !== 'own') delete st[x.id]; delete rd[x.id]; delete rs[x.id]; } });
  Object.keys(st).forEach(function (k) { if (st[k] === 'own' || st[k] === 'paid') rd[k] = 1; });
  return { bal: ptBal_(m.no), cost: cost, rd: rd, rs: rs, open: ptOpen_(m, see), st: st };
}
function ptReads_(m) { var o = {}, A = ptAsked_(m, '읽기'); Object.keys(A).forEach(function (k) { if (A[k] === 'ok') o[k] = 1; }); ptRows_().forEach(function (x) { if (x.no === m.no && x.kind === '읽기' && x.st === '완료') o[x.doc] = 1; }); return o; }

/* ---------- 차감 기준과 공개 여부 ---------- */
function ptSet_() { var o = {}; ofRows_(PT_SET).forEach(function (x, i) { var d = o[String(x[0])] = o[String(x[0])] || {}; d[x[1] === '시스템 관리자' ? 'top' : 'mgr'] = { n: i + 2, v: x.slice(2, 7).map(function (y, j) { return y === '' ? '' : j ? Number(y) : String(y); }), by: String(x[7]) }; }); return o; }
// i: 0 공개, 1 읽기, 2 다운로드, 3 팀장·선임팀장 읽기, 4 팀장·선임팀장 다운로드. 그 의견서에 정한 값, 기준, 처음 값 순서이고 각각 시스템 관리자가 정한 것이 먼저입니다
function ptRate_(S, id, i, skip) {
  var L = []; (id === '*' ? ['*'] : [id, '*']).forEach(function (k) { var d = S[k] || {}; ['top', 'mgr'].forEach(function (w) { if (!(k === id && w === skip)) L.push(d[w]); }); });      // skip: 그 의견서에서 빼고 볼 쪽
  for (var j = 0; j < L.length; j++) if (L[j] && L[j].v[i] !== '') return L[j].v[i];
  return PT_RATE[i];
}
function ptPub_(S, id) { return ptRate_(S, id, 0) !== 'N'; }
// 개인별로 정한 값, 그 의견서에 정한 값, 직급·직책별 값(Perm.gs), 전에 정한 기준, 처음 값 순서입니다. 의견서마다 부르므로 권한 표는 한 번만 읽습니다
function ptCostOf_(S, m) {
  var k = PT_LEAD.indexOf(m.role) >= 0 ? 3 : 1, me = pmRaw_(m.no).cost, g = pmDef_(m.no).cost;
  return function (id) { return [0, 1].map(function (i) { var d = id === '*' ? '' : ptOne_(S, id, k + i); return me[i] !== '' ? me[i] : d !== '' ? d : g[i] !== '' ? g[i] : ptRate_(S, '*', k + i); }); };
}
function ptOne_(S, id, i) { var d = S[id] || {}; return d.top && d.top.v[i] !== '' ? d.top.v[i] : d.mgr ? d.mgr.v[i] : ''; }
function ptCost_(S, id, m) { return ptCostOf_(S, m)(id); }
// own: 내가 정한 값, lock: 시스템 관리자가 정해 바꿀 수 없는 칸, base: 내가 정하지 않으면 쓰이는 값
function ptRates_(m) {
  var S = ptSet_(), top = ptTop_(m), see = top || opPermOf_(m.no).see, G = pmGroups_(), one = function (id) {
    var d = S[id] || {}, me = top ? d.top : d.mgr, o = { id: id, own: [], lock: [], base: [] };
    PT_RATE.forEach(function (x, i) {
      o.own.push(me ? me.v[i] : ''); o.lock.push(!top && !!d.top && d.top.v[i] !== '');
      var w = d[top ? 'mgr' : 'top'], g = i && id !== '*' && !(w && w.v[i] !== '') ? G[i > 2 ? '팀장' : '담당노무사'].cost[(i - 1) % 2] : '';      // 직급·직책별로 정한 값이 있으면 그것이 기준입니다
      o.base.push(g !== '' ? g : ptRate_(S, id, i, top ? 'top' : 'mgr'));
    });
    return o;
  };
  return { ok: true, top: top, grp: pmShow_(S).map(function (g) { return { name: g.name, cost: g.cost }; }), all: one('*'), docs: opDocs_().reverse().map(function (x) { var o = one(x.id); o.title = see ? x.title : ptMask_(x.title, x.co); o.day = x.day; o.top = x.top; return o; }) };
}
function ptRateSet_(m, r) {
  var id = String(r.id || ''), v = Array.isArray(r.v) ? r.v : [], top = ptTop_(m), who = top ? '시스템 관리자' : '관리자';
  if (v.length !== 5 || ['', 'Y', 'N'].indexOf(v[0]) < 0 || (id === '*' && v[0])) fail_('공개 여부를 선택해 주세요.');
  v = v.map(function (x, i) { if (!i || x === '' || x === null) return x || ''; var n = Number(x); if (!(n >= 0 && n <= 1000 && n * 2 === Math.floor(n * 2))) fail_('실적은 0건부터 1000건까지 0.5건 단위로 적어 주세요.'); return n; });
  locked_(function () {
    if (id !== '*') opFind_(id);
    var d = ptSet_()[id] || {}, old = top ? d.top : d.mgr, sh = ofSheet_(PT_SET);
    if (!top && d.top) v = v.map(function (x, i) { return d.top.v[i] === '' ? x : old ? old.v[i] : ''; });      // 시스템 관리자가 정한 칸은 바꾸지 못합니다
    if (v.every(function (x) { return x === ''; })) { if (old) sh.deleteRow(old.n); return; }
    var row = [txt_(id), who].concat(v, [txt_(m.name), new Date()]);
    if (old) sh.getRange(old.n, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
  });
}
// 검색이 허용되지 않은 회원에게 보내는 목록. 회사명, 올린 사람, 작성자, 파일 이름, 본문은 보내지 않고 제목에 든 회사명은 가립니다
// body: 본문은 회사명 전체만 가립니다(「한국」처럼 회사명에 든 낱말까지 가리면 읽을 수 없으므로)
function ptMask_(title, co, body) {
  var k = String(co).replace(/\(주\)|㈜|\(유\)|\(사\)|\(재\)|주식\s*회사|유한\s*회사|(?:재단|사단|의료|학교|사회복지)\s*법인/g, ' ').trim(), t = String(title);
  [String(co).trim(), k, k.replace(/\s+/g, '')].concat(body ? [] : k.split(/\s+/)).filter(function (s) { return s.length > 1; }).sort(function (a, b) { return b.length - a.length; }).forEach(function (s) { t = t.split(s).join('○○'); });
  return t;
}
// 비공개로 정한 의견서는 올린 본인에게만 보냅니다
function ptShop_(D, m) { var S = ptSet_(); return D.filter(function (x) { return x.by === m.no || ptPub_(S, x.id); }).reverse().map(function (x) { return { id: x.id, at: '', who: '', co: '', type: '', title: ptMask_(x.title, x.co), by: '', day: x.day, top: x.top, orig: '', ext: x.ext, size: x.size, len: x.len, own: false, copy: !!x.copy }; }); }
function ptFind_(c, id) {
  if (!c.m || !ptOpen_(c.m, c.see)) fail_('지금은 읽거나 내려받을 수 없습니다.', 'perm');
  var x = opFind_(id); if (x.by !== c.m.no && !ptPub_(ptSet_(), x.id)) fail_('공개하지 않은 의견서입니다.', 'perm'); return x;
}
// 잠근 뒤에 부릅니다. i: 0 읽기, 1 다운로드
function ptPay_(c, r, x, i, kind) {
  var p = ptCost_(ptSet_(), x.id, c.m)[i], have = ptBal_(c.m.no);
  if (Number(r.price) !== p) fail_('필요한 실적이 ' + p + '건으로 바뀌었습니다. 다시 눌러 주세요.', 'price');
  if (have < p) fail_('업로드 실적이 모자랍니다. 지금 ' + have + '건, 필요한 실적 ' + p + '건. 관리자에게 요청할 수 있습니다.', 'short');
  return function () { if (p || i) ptPut_(c.m, kind, p ? -p : 0, '완료', ptMask_(x.title, x.co), { doc: x.id }); };
}
function ptUse_(c, r) {
  ptFind_(c, r.id);
  return locked_(function () {
    var x = ptFind_(c, r.id), s = ptStates_(c.m, [x])[x.id];
    if (s !== 'own' && s !== 'paid') { var pay = ptPay_(c, r, x, 1, '다운로드'); if (!opStampOk_(x)) opStamp_(c, x); opFile_(x); pay(); }
    return { ok: true, pt: ptInfo_(c.m, c.see, opDocs_()) };
  });
}
// 읽기. 본문은 이때 보냅니다. 올린 본인이 아니면 본문에 든 회사명도 가립니다
function ptRead_(c, r) {
  ptFind_(c, r.id);
  return locked_(function () {
    var x = ptFind_(c, r.id), s = ptStates_(c.m, [x])[x.id], t = opTexts_()[x.id]; if (!t) fail_('글자를 읽지 못한 파일이라 내려받아 확인해야 합니다.');
    if (s !== 'own' && s !== 'paid' && !ptReads_(c.m)[x.id]) ptPay_(c, r, x, 0, '읽기')();
    return { ok: true, pages: s === 'own' ? t : t.map(function (y) { return ptMask_(y, x.co, true); }), pt: ptInfo_(c.m, c.see, opDocs_()) };
  });
}
function ptAsk_(c, r) {
  ptFind_(c, r.id);
  return locked_(function () {
    var x = ptFind_(c, r.id), read = r.kind === 'read', s = ptStates_(c.m, [x])[x.id];
    if (read && s !== 'own' && s !== 'paid') { s = ptReads_(c.m)[x.id] ? 'ok' : ptAsked_(c.m, '읽기')[x.id]; if (!s && !x.len) fail_('글자를 읽지 못한 파일이라 다운로드를 요청해 주세요.'); }
    if (!read && !s && !opStampOk_(x)) opStamp_(c, x);
    if (s === 'no') fail_('관리자가 거부한 의견서입니다.'); if (s) fail_(s === 'wait' ? '이미 요청했습니다. 승인을 기다려 주세요.' : '지금 ' + (read ? '읽을' : '내려받을') + ' 수 있는 의견서입니다.');
    ofSheet_(PT_ASK).appendRow([txt_(rand_().slice(0, 16)), new Date(), txt_(c.m.no), txt_(c.m.name), txt_(x.id), txt_(ptMask_(x.title, x.co)), txt_(clean_(r.why, 200)), '대기', '', '', '', '', read ? '읽기' : '다운로드']);
    return { ok: true, pt: ptInfo_(c.m, c.see, opDocs_()) };
  });
}
// 다운로드 권한이 없는 회원이 받을 때. 승인받은 요청이면 잠근 채로 「사용」으로 바꾸고, 그사이 다른 창에서 썼으면 멈춥니다
function ptMay_(m, x) { if (m && x.by !== m.no && !ptPub_(ptSet_(), x.id)) return ''; var s = m && ptStates_(m, [x])[x.id]; return s === 'own' || s === 'paid' || s === 'ok' ? s : ''; }
function ptSpend_(m, x) {
  locked_(function () {
    var q = ptAsks_().filter(function (y) { return y.no === m.no && y.doc === x.id && y.kind === '다운로드' && y.st === '승인'; })[0], sh = ofSheet_(PT_ASK);
    if (!q) fail_('승인받은 1회를 이미 썼습니다.', 'perm');
    sh.getRange(q.n, 8).setValue('사용'); sh.getRange(q.n, 11).setValue(new Date());
  });
}

/* ---------- 요청 승인(관리자와 시스템 관리자) ---------- */
// 왕관 이름과 똑같은 이름으로 가입한 사람이 승인 상태로 둘 이상이면, 누구인지 가려질 때까지 시스템 관리자만 처리합니다
function ptCan_(m, key) {
  if (!nwCan_(m, key)) return false; if (ownerSet_() && sys_(m)) return true; if (nwTops_()[m.no] === NW_MGR || PM_LEAD.indexOf(nwTops_()[m.no]) >= 0 || pmRaw_(m.no).on.indexOf(key) >= 0) return true;   // 시스템 관리자가 회원번호로 정한 관리자, 팀장, 선임팀장
  var k = function (s) { return String(s).replace(/\s/g, ''); };
  return rows_().map(view_).filter(function (x) { return x.st === '정상' && k(x.name) === k(m.name); }).length === 1;
}
function ptMgr_(m, key) { if (!ptCan_(m, key)) fail_('관리자만 할 수 있습니다.', 'perm'); }
function ptAsks_() { return ofRows_(PT_ASK).map(function (x, i) { return { n: i + 2, id: String(x[0]), at: x[1], no: String(x[2]), who: String(x[3]), doc: String(x[4]), what: String(x[5]), why: String(x[6]), st: String(x[7]), by: String(x[8]), done: x[9], used: x[10], top: x[11] === '예', kind: x[12] === '읽기' ? '읽기' : '다운로드' }; }); }
function ptAskShow_(x) { return { id: x.id, at: iso_(x.at), who: x.who, what: x.what, why: x.why, st: x.st, by: x.by, done: iso_(x.done), used: iso_(x.used), top: x.top, kind: x.kind }; }
function ptTop_(m) { return ownerSet_() && sys_(m); }
// 승인은 열람(읽기)과 다운로드로 나뉘고, 시스템 관리자가 사람마다 또는 직급·직책별로 켜고 끕니다(노무사님 요청, 2027. 1. 2.). 맡은 종류의 요청만 보내고, 처리도 그것만 받습니다
function ptKinds_(m) { return [['읽기', 'mgr.read'], ['다운로드', 'mgr.down']].filter(function (x) { return ptCan_(m, x[1]); }).map(function (x) { return x[0]; }); }
function ptNeedAsk_(m) { if (!ptKinds_(m).length) fail_('관리자만 할 수 있습니다.', 'perm'); }
function ptAskAll_(m) { var top = ptTop_(m), K = ptKinds_(m); return { ok: true, top: top, kinds: K, asks: ptAskList_(m, top), team: !top && K.indexOf('읽기') >= 0 && PM_LEAD.indexOf((pmWho_()[m.no] || {}).g) >= 0 ? m.team : '' }; }
// 열람 요청은 요청한 회원과 같은 팀의 팀장·선임팀장에게, 다운로드 요청은 팀과 관계없이 관리자에게 갑니다(노무사님 요청, 2027. 1. 2.)
// 같은 팀에 본인 말고 승인할 팀장·선임팀장이 없으면 요청이 멈추지 않게 다운로드 승인을 맡은 관리자에게 갑니다. 시스템 관리자가 따로 연 다른 회원은 모든 팀의 열람 요청을 봅니다
function ptTeam_(s) { return wkTeam_(s).replace(/^자문(?=\d)/, ''); }                         // 가입할 때 적은 「1팀」과 「자문 1팀」을 같은 팀으로 봅니다
function ptSeen_(m) {
  if (ptTop_(m)) return function () { return true; };
  var who = pmWho_(), lead = function (no) { return PM_LEAD.indexOf((who[no] || {}).g) >= 0; }, team = function (no) { return ptTeam_((who[no] || {}).team); }, rd = ptCan_(m, 'mgr.read'), dn = ptCan_(m, 'mgr.down');
  var L = rows_().map(view_).filter(function (x) { return lead(x.no) && ptCan_(x, 'mgr.read'); }).map(function (x) { return x.no; });
  return function (x) {
    if (x.kind !== '읽기') return dn;
    if (x.no === m.no) return false;                                                         // 본인의 열람 요청은 스스로 승인하지 못합니다
    var t = team(x.no); if (rd && (!lead(m.no) || (t && t === team(m.no)))) return true;
    return dn && !L.some(function (no) { return no !== x.no && t && team(no) === t; });
  };
}
// 시스템 관리자가 처리한 요청은 다른 관리자의 창에 보내지 않습니다(노무사님 결정, 2027. 1. 1.)
function ptAskList_(m, top) {
  var T = {}, see = ptSeen_(m); rows_().map(view_).forEach(function (x) { T[x.no] = [x.team, title_(x)].filter(String).join(', '); });
  return ptAsks_().reverse().filter(function (x) { return (top || !x.top) && see(x); }).filter(function (x, i) { return x.st === '대기' || i < 300; }).map(function (x) { var o = ptAskShow_(x); o.team = T[x.no] || ''; return o; });
}
// to: 승인 또는 거부. 대기 중인 요청에 더해, 잘못 누른 것을 바로잡게 거부한 요청의 승인과 아직 받지 않은 승인의 취소를 받습니다(from 은 화면에서 보고 있던 상태)
// 관리자끼리는 먼저 처리한 것이 남고, 시스템 관리자의 결정은 늘 우선합니다(다른 관리자가 처리한 뒤에도 바꿀 수 있고, 다른 관리자는 되돌리지 못함)
function ptDecide_(m, r) {
  var to = String(r.to || ''); if (to !== '승인' && to !== '거부') fail_('승인이나 거부를 선택해 주세요.');
  var top = ptTop_(m), see = ptSeen_(m);                                                     // 표를 여러 번 읽으므로 잠그기 전에 정합니다
  locked_(function () {
    var A = ptAsks_(), x = A.filter(function (y) { return r.id && y.id === r.id; })[0]; if (!x) fail_('요청을 찾을 수 없습니다.');
    if (!see(x)) fail_('이 요청의 ' + (x.kind === '읽기' ? '열람' : '다운로드') + ' 승인 권한이 없습니다.', 'perm');
    if (x.top && !top) fail_('이미 처리가 끝난 요청입니다.', 'done');
    var open = ['대기', '승인', '거부'].indexOf(x.st) >= 0;
    if (!(top && open) && x.st !== String(r.from || '대기')) fail_(x.st === '닫힘' ? '의견서가 지워졌거나 회원이 탈퇴해 닫힌 요청입니다.' : x.st === '사용' ? '이미 내려받은 요청입니다.' : '이미 ' + x.by + ' 님이 ' + x.st + '한 요청입니다.', 'done');
    if (!open || (x.st === to && !top)) fail_('바꿀 수 없는 요청입니다.');
    ofSheet_(PT_ASK).getRange(x.n, 8, 1, 5).setValues([[to, txt_(m.name), new Date(), '', top ? '예' : '']]);
  });
  return ptAskAll_(m);
}

/* ---------- 시스템 관리 ---------- */
function ptAdmin_(r) {
  if (r.act === 'admfile') {
    var y = ptRows_().filter(function (x) { return r.id && x.id === r.id && (x.file || ptDocOn_(x)); })[0]; if (!y) fail_('파일을 찾을 수 없습니다.');
    var f = y.file ? DriveApp.getFileById(y.file) : opFile_(opFind_(y.doc)); return { ok: true, name: f.getName(), data: Utilities.base64Encode(f.getBlob().getBytes()) };
  }
  if (r.act === 'admact') ptActSet_(r); else if (r.act === 'admstep') ptStepSet_(r);
  else if (r.act === 'admset') {
    if (PT_SELLS.indexOf(r.sell) < 0) fail_('읽고 받을 수 있는 회원을 선택해 주세요.');
    ptProp_('PT_SELL', r.sell);
  } else if (r.act === 'admok' || r.act === 'admno') {
    var ids = Array.isArray(r.ids) ? r.ids : [];
    locked_(function () {
      ptRows_().forEach(function (x) {
        if (ids.indexOf(x.id) < 0 || !ptIs_(x.kind) || !x.no) return;
        if (r.act === 'admok' && x.st === '대기') ptSt_(x, '완료'); else if (r.act === 'admno' && (x.st === '대기' || x.st === '완료')) ptSt_(x, '반려');
      });
    });
  } else if (r.act === 'admdel') {                            // 이상한 의견서: 의견서를 지우고 실적도 거둡니다
    locked_(function () {
      var z = ptRows_().filter(function (x) { return r.id && x.id === r.id && ptDocOn_(x); })[0]; if (!z) fail_('이미 지운 의견서입니다.');
      var x = opDocs_().filter(function (y) { return y.id === z.doc; })[0]; if (x) opRemove_(x); else ptGone_(z.doc);
    });
  } else if (r.act === 'admadj') {
    var m = byNo_(String(r.no || '')), n = Number(r.n); if (!m) fail_('회원을 선택해 주세요.');
    if (!n || n * 2 !== Math.floor(n * 2) || Math.abs(n) > 1000) fail_('실적은 0.5건부터 1000건까지 0.5건 단위로 적어 주세요.');
    locked_(function () {
      var b = ptBal_(m.no); if (n < 0 && b + n < 0) fail_('남은 실적(' + b + '건)보다 많이 회수할 수 없습니다.');
      ptPut_(m, n > 0 ? '지급' : '회수', n, '완료', clean_(r.memo, 100) || '관리자가 ' + (n > 0 ? '부여' : '회수'));
    });
  } else if (r.act === 'adm') { ptSettle_(); ptOld_(); }
  else fail_('알 수 없는 요청입니다.');
  var R = ptRows_(), B = {}; R.forEach(function (x) { if (x.st === '완료') B[x.no] = (B[x.no] || 0) + x.pt; });
  return { ok: true, sell: ptSell_(), acts: ptActs_().acts, day: ptActs_().day, step: ptSteps_(), step0: PT_STEP, cut: ptCutAt_(ptCuts_(), ptNext_(iso_(new Date()).slice(0, 7))), cutNow: ptCutAt_(ptCuts_(), iso_(new Date()).slice(0, 7)), cutDay: ptNext_(iso_(new Date()).slice(0, 7)) + '-01', base: PT_BASE, cap: PT_CAP, log: R.slice().reverse().filter(function (x, i) { return x.st === '대기' || i < 300; }).map(ptShow_),
    members: rows_().map(view_).filter(usable_).map(function (x) { return { no: x.no, name: x.name, id: x.id, team: x.team, bal: B[x.no] || 0 }; }) };
}
// 바로 인정하기 전에 올린 의견서를 한 번 정리합니다. 기다리던 것과 작성자가 달라 빠졌던 것을 올린 사람에게 인정하고, 반려한 것과 같은 파일은 그대로 둡니다
function ptOld_() {
  if (ptProp_('PT_OLD2')) return;
  locked_(function () {
    var R = ptRows_(), H = {}, seen = {}, g = ptGives_()['의견서']; R.forEach(function (x) { if (x.kind === '의견서') H[x.doc] = x; if (x.hash && x.st !== '취소') seen[x.hash] = 1; });
    opDocs_().forEach(function (x) {
      var y = H[x.id]; if (y) { if (y.st === '대기' && x.len) ptSt_(y, '완료'); return; } if (!x.by) return; var h = '';
      try { h = ptHash_(DriveApp.getFileById(x.file).getBlob().getBytes()); } catch (e) { }
      if (!h || seen[h]) return; seen[h] = 1;
      ptPut_({ no: x.by, name: x.who }, '의견서', g, x.len ? '완료' : '대기', x.title, { r: 1, doc: x.id, hash: h, ext: x.ext, size: x.size });
    });
    ptProp_('PT_OLD2', '1');
  });
}
// 탈퇴하거나 삭제된 회원(Code.gs 가 부름). 같은 파일이 다시 적립되지 않게 줄은 남기고 회원번호와 이름, 요청 사유를 지웁니다
function ptOut_(m) {
  locked_(function () {
    ptRows_().forEach(function (x) { if (x.no !== m.no) return; ofSheet_(PT_LOG).getRange(x.n, 3, 1, 2).setValues([['', '']]); if (x.st === '대기') ptSt_(x, '반려'); });
    ptAsks_().forEach(function (x) { if (x.no !== m.no) return; var sh = ofSheet_(PT_ASK); sh.getRange(x.n, 3, 1, 2).setValues([['', '']]); sh.getRange(x.n, 7).setValue(''); if (x.st === '대기' || x.st === '승인') sh.getRange(x.n, 8).setValue('닫힘'); });
  });
}
