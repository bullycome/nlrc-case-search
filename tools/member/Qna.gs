/**
 * 자문업무 도우미: 질문 탭(질문, 공개·비공개 댓글, 댓글의 업로드 실적 인정)
 *
 * Code.gs, Office.gs, Perm.gs, Point.gs 와 같은 Apps Script 프로젝트에 넣습니다. 시트는 처음 쓸 때 저절로 생깁니다.
 *
 *  - 질문과 공개 댓글은 이 탭을 쓸 수 있는 회원이 모두 봅니다. 비공개 댓글은 질문한 사람, 댓글을 쓴 사람, 시스템 관리자에게만 보냅니다.
 *  - 비공개 댓글에 단 답글도 비공개이고 그 댓글을 쓴 사람과 질문한 사람만 달 수 있습니다.
 *  - 댓글의 실적은 확인 없이 바로 인정하고 「포인트 기록」에 「답변」(공개)과 「조언」(비공개)으로 적습니다. 하루(한국시간)에 QN_DAY 건까지만 인정합니다.
 *  - 자기 질문에 쓴 댓글은 인정하지 않습니다. 댓글을 지우면 그 실적도 취소됩니다. 질문이 지워진 경우에는 답한 사람의 실적을 그대로 둡니다.
 */
var QN_Q = { name: '질문', head: ['질문번호', '시각', '회원번호', '이름', '제목', '내용', '고친 시각'] };
var QN_A = { name: '질문 댓글', head: ['댓글번호', '질문번호', '시각', '회원번호', '이름', '공개', '내용', '답글 대상', '고친 시각'] };
var QN_DAY = 3, QN_MAX = 4000, QN_ASK = 20, QN_COM = 100;       // 하루에 인정하는 실적(건), 글자 수, 한 사람이 하루에 올릴 수 있는 질문과 댓글 수

function qna_(r) {
  var m = member_(r.token); pmNeed_(m, 'qna', r);
  switch (r.act) {
    case 'list': return qnList_(m);
    case 'get': return qnGet_(m, String(r.id || ''));
    case 'add': return qnAdd_(m, r);
    case 'com': return qnCom_(m, r);
    case 'edit': return qnEdit_(m, r);
    case 'del': return qnDel_(m, r);
    default: fail_('알 수 없는 요청입니다.');
  }
}
function qnText_(v, what) {
  var s = String(v == null ? '' : v).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim();
  if (!s) fail_(what + '을 적어 주세요.'); if (s.length > QN_MAX) fail_(what + '은 ' + QN_MAX + '자까지 적을 수 있습니다.'); return s;
}
function qnQs_() { return ofRows_(QN_Q).map(function (x, i) { return { n: i + 2, id: String(x[0]), at: x[1], no: String(x[2]), who: String(x[3]), title: String(x[4]), text: String(x[5]), ed: x[6] }; }); }
function qnAs_() { return ofRows_(QN_A).map(function (x, i) { return { n: i + 2, id: String(x[0]), q: String(x[1]), at: x[2], no: String(x[3]), who: String(x[4]), priv: String(x[5]) !== '공개', text: String(x[6]), to: String(x[7]), ed: x[8] }; }); }
function qnOne_(L, id) { var x = L.filter(function (y) { return id && y.id === id; })[0]; if (!x) fail_('지워진 글입니다. 목록을 새로 고쳐 주세요.', 'gone'); return x; }
// 비공개 댓글을 볼 수 있는지. 답글은 처음 댓글을 쓴 사람도 봅니다
function qnSee_(m, top, q, a, A) {
  if (!a.priv || top || q.no === m.no || a.no === m.no) return true;
  return !!a.to && A.some(function (x) { return x.id === a.to && x.no === m.no; });
}
function qnToday_(no, R) { var d = iso_(new Date()).slice(0, 10); return (R || ptRows_()).reduce(function (s, x) { return s + (x.no === no && /^(답변|조언)$/.test(x.kind) && x.st !== '취소' && iso_(x.at).slice(0, 10) === d ? x.pt : 0); }, 0); }

function qnList_(m) {
  var top = ptTop_(m), lv = ptLvs_(), A = qnAs_(), G = {}; A.forEach(function (a) { (G[a.q] = G[a.q] || []).push(a); });
  return { ok: true, today: qnToday_(m.no), max: QN_DAY, items: qnQs_().reverse().slice(0, 500).map(function (q) {
    var L = G[q.id] || [], see = L.filter(function (a) { return qnSee_(m, top, q, a, L); }), last = see.filter(function (a) { return a.no !== m.no; }).pop();
    return { id: q.id, at: iso_(q.at), who: q.who, lv: lv(q.no), title: q.title, text: q.text.slice(0, 160), mine: q.no === m.no, my: L.some(function (a) { return a.no === m.no; }),
      pub: L.filter(function (a) { return !a.priv; }).length, priv: L.filter(function (a) { return a.priv; }).length, done: L.some(function (a) { return a.no !== q.no; }), last: last ? iso_(last.at) : '' };
  }) };
}
function qnGet_(m, id) {
  var q = qnOne_(qnQs_(), id), top = ptTop_(m), lv = ptLvs_(), A = qnAs_().filter(function (a) { return a.q === q.id; });
  return { ok: true, today: qnToday_(m.no), max: QN_DAY, q: { id: q.id, at: iso_(q.at), ed: iso_(q.ed), who: q.who, lv: lv(q.no), title: q.title, text: q.text, mine: q.no === m.no, del: top || q.no === m.no },
    items: A.filter(function (a) { return qnSee_(m, top, q, a, A); }).map(function (a) {
      return { id: a.id, at: iso_(a.at), ed: iso_(a.ed), who: a.who, lv: lv(a.no), priv: a.priv, text: a.text, to: a.to, mine: a.no === m.no, asker: !!q.no && a.no === q.no, del: top || a.no === m.no };
    }), hid: A.filter(function (a) { return !qnSee_(m, top, q, a, A); }).length };
}
function qnMany_(L, m, max) { var t = Date.now() - 86400000; if (L.filter(function (x) { return x.no === m.no && x.at >= t; }).length >= max) fail_('하루에 올릴 수 있는 수를 넘었습니다. 내일 다시 올려 주세요.'); }
function qnAdd_(m, r) {
  var t = clean_(r.title, 100), s = qnText_(r.text, '질문 내용'), id = rand_().slice(0, 16); if (!t) fail_('제목을 적어 주세요.');
  locked_(function () {
    var Q = qnQs_(); qnMany_(Q, m, QN_ASK); if (Q.some(function (x) { return x.no === m.no && x.title === t && x.text === s; })) fail_('이미 올린 질문입니다.');
    ofSheet_(QN_Q).appendRow([txt_(id), new Date(), txt_(m.no), txt_(m.name), txt_(t), txt_(s), '']);
  });
  var o = qnGet_(m, id); o.lv = ptLv_(m); o.earn = ptEarn_(m.no); return o;
}
function qnCom_(m, r) {
  var s = qnText_(r.text, '댓글'), got = 0, qid = String(r.q || '');
  locked_(function () {
    var q = qnOne_(qnQs_(), qid), all = qnAs_(), A = all.filter(function (a) { return a.q === q.id; }), to = '', own = q.no === m.no, priv = r.priv === true;
    if (r.to) {
      var p = qnOne_(A, String(r.to)); if (!qnSee_(m, false, q, p, A)) fail_('지워진 글입니다. 목록을 새로 고쳐 주세요.', 'gone');
      to = p.to || p.id; priv = p.priv;                          // 답글은 한 단계까지이고, 공개 여부는 처음 댓글을 따릅니다
    } else if (own) priv = false;                                // 질문한 사람이 혼자만 보는 댓글은 만들지 않습니다
    qnMany_(all, m, QN_COM); if (A.some(function (a) { return a.no === m.no && a.text === s; })) fail_('같은 내용의 댓글이 이미 있습니다.');
    var id = rand_().slice(0, 16); ofSheet_(QN_A).appendRow([txt_(id), txt_(q.id), new Date(), txt_(m.no), txt_(m.name), priv ? '비공개' : '공개', txt_(s), txt_(to), '']);
    if (own) return; var k = priv ? '조언' : '답변'; got = Math.max(0, Math.min(PT_GIVE[k], QN_DAY - qnToday_(m.no)));
    if (got) ptPut_(m, k, got, '완료', q.title, { doc: id });
  });
  var o = qnGet_(m, qid); o.got = got; o.lv = ptLv_(m); o.earn = ptEarn_(m.no); return o;
}
function qnEdit_(m, r) {
  var id = String(r.id || ''), c = r.kind === 'com', s = qnText_(r.text, c ? '댓글' : '질문 내용'), t = clean_(r.title, 100), qid = id; if (!c && !t) fail_('제목을 적어 주세요.');
  locked_(function () {
    var x = qnOne_(c ? qnAs_() : qnQs_(), id); if (x.no !== m.no) fail_('본인이 쓴 글만 고칠 수 있습니다.');
    if (c) { qid = x.q; ofSheet_(QN_A).getRange(x.n, 7).setValue(txt_(s)); ofSheet_(QN_A).getRange(x.n, 9).setValue(new Date()); }
    else ofSheet_(QN_Q).getRange(x.n, 5, 1, 3).setValues([[txt_(t), txt_(s), new Date()]]);
  });
  return qnGet_(m, qid);
}
function qnWipe_(ids) { var sh = ofSheet_(QN_A); qnAs_().reverse().forEach(function (a) { if (ids.indexOf(a.id) >= 0) sh.deleteRow(a.n); }); }
function qnDel_(m, r) {
  var id = String(r.id || ''), c = r.kind === 'com', qid = '', top = ptTop_(m);
  locked_(function () {
    var A = qnAs_(), x = qnOne_(c ? A : qnQs_(), id); if (x.no !== m.no && !top) fail_('본인이 쓴 글만 지울 수 있습니다.');
    if (!c) { qnWipe_(A.filter(function (a) { return a.q === id; }).map(function (a) { return a.id; })); return ofSheet_(QN_Q).deleteRow(x.n); }
    qid = x.q;
    // 답글이 달린 댓글은 자리만 남기면 헷갈리므로 답글도 함께 지웁니다. 답글의 실적은 쓴 사람의 것이라 그대로 둡니다
    qnWipe_([id].concat(A.filter(function (a) { return a.to === id; }).map(function (a) { return a.id; })));
    ptRows_().forEach(function (y) { if (y.doc === id && /^(답변|조언)$/.test(y.kind) && y.st === '완료') ptSt_(y, '취소'); });
  });
  var o = c ? qnGet_(m, qid) : qnList_(m); o.lv = ptLv_(m); o.earn = ptEarn_(m.no); return o;
}
// 탈퇴하거나 삭제된 회원(Code.gs 가 부름). 글은 남기고 회원번호와 이름을 지웁니다
function qnOut_(m) {
  locked_(function () { [[QN_Q, qnQs_()], [QN_A, qnAs_()]].forEach(function (t) { t[1].forEach(function (x) { if (x.no === m.no) ofSheet_(t[0]).getRange(x.n, t[0] === QN_Q ? 3 : 4, 1, 2).setValues([['', '']]); }); }); });
}
