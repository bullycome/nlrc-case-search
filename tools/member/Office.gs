/**
 * 자문업무 도우미: 내부관리(휴가 등 신청, 결재/승인, 외근 등록)
 *
 * 회원 저장소(Code.gs)와 같은 Apps Script 프로젝트에 파일을 하나 더 만들어 붙여 넣습니다. 이 파일에는 적을 비밀번호가 없습니다.
 * Code.gs 의 doPost 안에 아래 한 줄이 있어야 동작합니다.
 *      case 'office': return out_(office_(r));
 *
 *  - 누가 신청했고 누가 결재하는지는 로그인 표(member_)로 확인합니다. 화면에서 보낸 이름은 믿지 않습니다(외근의 이름 칸은 예외).
 *  - 관리자 요청은 회원 관리 비밀번호(admin_)로 확인합니다.
 *  - 기록은 노무사님 구글 드라이브의 비공개 폴더 「내부관리 기록」에 세분류 폴더마다 구글 시트 하나로 저장합니다(OF_BOOKS).
 *    전에 회원 시트 안에 쌓은 기록은 처음 한 번 그대로 옮기고, 원래 시트는 지우지 않고 이름 앞에 「(옮김) 」을 붙여 둡니다.
 */
var OF_STEPS = 3;                                              // 결재는 3차까지
var OF_YEARS = 1;                                              // 관리자가 아닌 사람이 볼 수 있는 기간(상신한 때부터, 년)
var OF_SITE = 'https://bullycome.github.io/nlrc-case-search/#approve';
var OF_LINE = { book: 'leave', name: '결재라인', head: ['팀', '1차 회원번호', '1차 결재권자', '2차 회원번호', '2차 결재권자', '3차 회원번호', '3차 결재권자', '고정', '바꾼 사람', '바꾼 시각'] };
var OF_DOC = { book: 'leave', name: '휴가 등 신청', head: ['문서번호', '상신 시각', '회원번호', '성명', '소속팀', '휴가 종류', '시작일', '종료일', '상태', '기타(사유 등)',
  '1차 회원번호', '1차 결재권자', '1차 결과', '1차 결재 시각', '1차 의견(반려 사유)', '2차 회원번호', '2차 결재권자', '2차 결과', '2차 결재 시각', '2차 의견(반려 사유)', '3차 회원번호', '3차 결재권자', '3차 결과', '3차 결재 시각', '3차 의견(반려 사유)'] };
var OF_OUT = { book: 'plan', name: '외근 등록', head: ['등록번호', '등록 시각', '회원번호', '날짜', '이름', '외근지', '소요시간', '비고', '동행자', '회의실', '다른 일정'] };      // 다른 일정: 같은 시간이지만 동일한 미팅이 아니라고 확인한 일정(ofPair_)
// 드라이브 폴더. book 은 아래 표(t.book)가 들어갈 시트 파일을 가리킵니다. 한 건마다 파일을 만들지 않고 표에 한 줄씩 쌓습니다
var OF_DIR = '내부관리 기록';
var OF_BOOKS = { leave: ['1_휴가 신청과 결재', '휴가 신청과 결재 기록'], plan: ['2_업무 일정', '업무 일정 기록(외근, 회의실 예약)'], work: ['3_업무 현황', '업무 현황 기록'] };
var OF_ROOMS = ['2층 회의실', '4층 회의실'];                   // 업무 일정에서 예약하는 법인 회의실

function office_(r) {
  if (/^admin/.test(r.act || '')) return ofAdmin_(r);
  var m = member_(r.token);                                    // 이 줄보다 앞에서는 아무 자료도 읽지 않습니다
  ofReady_();
  pmNeed_(m, 'office', r);                                     // 관리자가 막은 기능(Perm.gs)
  if (/^line/.test(r.act || '')) return ofMgrLine_(m, r);      // 관리자가 하는 결재권자 설정
  if (/^work/.test(r.act || '')) return work_(m, r);           // 업무현황(Work.gs)
  switch (r.act) {
    case 'teams': return { ok: true, name: m.name, team: m.team, teams: ofLines_().map(function (x) { return { team: x.team, steps: x.steps.map(function (s) { return s.name; }) }; }) };
    case 'submit': return ofSubmit_(m, r);
    case 'myperm': return pmMine_(m);                          // 「내 정보」의 권한 안내(Perm.gs)
    case 'brief': return ofBrief_(m);                          // 로그인하면 띄우는 오늘 브리핑
    case 'docs': return ofMyDocs_(m);
    case 'decide': return ofDecide_(m, r);
    case 'outs': return ofOuts_(m, r);
    case 'rooms': return ofRooms_(m, r);
    case 'outadd': return ofOutAdd_(m, r);
    case 'outedit': return ofOutEdit_(m, r);
    case 'outsame': return ofOutSame_(m, r);
    case 'outdel': return ofOutDel_(m, r);
    default: fail_('알 수 없는 요청입니다.');
  }
}

/* ---------- 휴가 등 신청 ---------- */
function ofSubmit_(m, r) {
  var team = clean_(r.team, 40), kind = clean_(r.kind, 40), from = ofDay_(r.from), to = ofDay_(r.to);
  if (!team) fail_('소속팀을 선택해 주세요.');
  if (!kind) fail_('휴가 종류를 적어 주세요.');
  if (!from || !to) fail_('휴가기간을 적어 주세요.');
  if (to < from) fail_('휴가 종료일이 시작일보다 빠릅니다.');
  var out = locked_(function () {
    var line = ofLines_().filter(function (x) { return x.team === team; })[0];
    if (!line || !line.steps.length) fail_('이 팀의 결재라인이 아직 없습니다. 관리자에게 알려 주세요.');
    var all = rows_().map(view_), v = [txt_(rand_().slice(0, 16)), new Date(), txt_(m.no), txt_(m.name), txt_(team), txt_(kind), txt_(from), txt_(to), '진행', txt_(clean_(r.memo, 500))];
    // 결재라인은 상신할 때의 것을 문서에 적어 둡니다. 나중에 라인을 바꿔도 이미 올린 문서는 그대로입니다
    line.steps.forEach(function (s) {
      var a = all.filter(function (x) { return x.no === s.no && x.st !== '정지'; })[0];
      if (!a) fail_('결재권자 ' + s.name + ' 님이 지금 회원이 아닙니다. 관리자에게 결재라인을 고쳐 달라고 해 주세요.');
      v.push(txt_(s.no), txt_(a.name), '', '', '');
    });
    while (v.length < OF_DOC.head.length) v.push('');
    ofSheet_(OF_DOC).appendRow(v);
    return { ok: true, first: line.steps[0].name, no: line.steps[0].no };
  });
  return { ok: true, first: out.first, mailed: ofMail_(out.no, m.name, team) };
}
function ofMyDocs_(m) {
  var since = new Date(); since.setFullYear(since.getFullYear() - OF_YEARS);
  var a = ofDocs_().filter(function (d) { return d.at instanceof Date && d.at >= since; }).reverse(), pick = function (f) { return a.filter(f).map(ofShow_); };
  return { ok: true,
    mine: pick(function (d) { return d.no === m.no; }),
    // 앞 차수가 승인해야 다음 차수에게 나옵니다
    wait: pick(function (d) { return ofTurn_(d, m); }),
    done: pick(function (d) { return d.steps.some(function (s) { return s.no === m.no && s.res; }); }) };
}
function ofDecide_(m, r) {
  if (r.ok !== true && r.ok !== false) fail_('승인인지 반려인지 알 수 없습니다.');
  var note = clean_(r.note, 300);
  if (!r.ok && !note) fail_('반려 사유를 적어 주세요.');
  var out = locked_(function () {
    var d = ofDocs_().filter(function (x) { return r.id && x.id === r.id; })[0];
    if (!d || !ofTurn_(d, m)) fail_('지금 결재할 수 있는 문서가 아닙니다. 새로 고쳐 확인해 주세요.');
    var sh = ofSheet_(OF_DOC), i = d.cur, last = i === d.steps.length - 1;
    sh.getRange(d.n, 13 + i * 5, 1, 3).setValues([[r.ok ? '승인' : '반려', new Date(), note ? txt_(note) : '']]);
    if (!r.ok || last) sh.getRange(d.n, 9).setValue(r.ok ? '승인' : '반려');
    var n = r.ok && !last ? d.steps[i + 1] : null;
    return { next: n ? n.name : '', no: n ? n.no : '', name: d.name, team: d.team };
  });
  return { ok: true, next: out.next, mailed: out.no ? ofMail_(out.no, out.name, out.team) : false };
}
// 결재 차례가 된 사람에게 메일로 알립니다. 휴가 종류와 사유는 메일에 적지 않습니다. 메일을 못 보내도 상신과 결재는 그대로 됩니다
function ofMail_(no, name, team) {
  try {
    var a = byNo_(no); if (!a || !a.mail) return false;
    MailApp.sendEmail({ to: a.mail, name: '자문업무 도우미', subject: '[자문업무 도우미] 결재할 문서가 있습니다: ' + name,
      body: a.name + ' 님,\n\n' + name + ' 님(' + team + ')이 올린 휴가 등 신청 문서가 결재를 기다리고 있습니다.\n아래 주소에서 로그인한 뒤 「결재/승인」의 「결재 대기」에서 확인해 주세요.\n\n' + OF_SITE });
    return true;
  } catch (e) { console.error(e && e.stack || e); return false; }
}
function ofTurn_(d, m) { return d.st === '진행' && d.cur >= 0 && d.steps[d.cur].no === m.no; }
function ofDocs_() {
  return ofRows_(OF_DOC).map(function (x, i) {
    var d = { n: i + 2, id: String(x[0]), at: x[1], no: String(x[2]), name: String(x[3]), team: String(x[4]), kind: String(x[5]), from: String(x[6]), to: String(x[7]), st: String(x[8]), memo: String(x[9]), steps: [], cur: -1 };
    for (var s = 0; s < OF_STEPS; s++) { var c = 10 + s * 5; if (x[c]) d.steps.push({ no: String(x[c]), name: String(x[c + 1]), res: String(x[c + 2]), at: x[c + 3], note: String(x[c + 4]) }); }
    for (var k = 0; k < d.steps.length; k++) if (!d.steps[k].res) { d.cur = k; break; }
    return d;
  });
}
function ofShow_(d) {
  return { id: d.id, at: iso_(d.at), name: d.name, team: d.team, kind: d.kind, from: d.from, to: d.to, st: d.st, memo: d.memo, cur: d.st === '진행' ? d.cur : -1,
    steps: d.steps.map(function (s) { return { name: s.name, res: s.res, at: iso_(s.at), note: s.note }; }) };
}

/* ---------- 오늘 브리핑 ---------- */
// 본인의 오늘 외근과 회의실 예약(동행자로 적힌 것 포함), 앞으로의 본인 휴가, 진행중인 본인 업무의 세부과제를 한 번에 보냅니다. 막힌 탭의 내용은 보내지 않습니다
// 오늘 휴가인 다른 회원은 이름과 오전·오후만 보냅니다. 휴가 종류와 사유는 보내지 않습니다
function ofBrief_(m) {
  var day = iso_(new Date()).slice(0, 10), off = pmOf_(m.no).off, can = function (k) { return pmOk_(off, k); }, me = wkTeam_(m.name), o = { ok: true, name: m.name, day: day, at: iso_(new Date()), outs: null, mine: null, off: [], works: null, crew: null };
  if (can('outing')) o.outs = ofRows_(OF_OUT).filter(function (x) { return String(x[3]) === day && [String(x[4])].concat(String(x[8] || '').split(',')).some(function (n) { return wkTeam_(n) === me; }); })
    .map(function (x) { return { name: String(x[4]), place: String(x[5]), time: String(x[6]), memo: String(x[7]), mates: String(x[8] || ''), room: String(x[9] || '') }; }).sort(function (a, b) { return a.time < b.time ? -1 : 1; });
  if (o.outs) o.same = ofSame_(m);
  if (can('leave')) {
    var L = ofDocs_(), seen = {};
    o.mine = L.filter(function (d) { return d.no === m.no && d.to >= day && (d.st === '승인' || d.st === '진행'); }).sort(function (a, b) { return a.from < b.from ? -1 : 1; }).slice(0, 3).map(function (d) { return { kind: d.kind, from: d.from, to: d.to, st: d.st }; });
    L.forEach(function (d) { if (d.no !== m.no && d.st === '승인' && d.from <= day && d.to >= day && !seen[d.no]) { seen[d.no] = 1; o.off.push({ name: d.name, half: ofHalf_(d.kind) }); } });
    o.crew = ofCrew_(m, day);
  }
  if (can('work')) o.works = wkBrief_(m, day);
  return o;
}

// 로그인 답에 함께 보내는 메인화면의 내용: 브리핑, 결재 문서, 이번 주가 든 달(yms)의 업무 일정. 따로 물을 때와 같은 권한을 확인하고, 못 읽으면 보내지 않아 화면이 전처럼 따로 묻습니다
function ofStart_(m, yms) {
  var f = function (act, fn) { try { pmNeed_(m, 'office', { act: act }); return fn(); } catch (e) { if (!e.user) console.error(e && e.stack || e); return null; } };
  if (!Array.isArray(yms) || ofLeft_().length) return null;
  return { brief: f('brief', function () { return ofBrief_(m); }), docs: f('docs', function () { return ofMyDocs_(m); }), outs: f('outs', function () { var o = {}; yms.slice(0, 2).forEach(function (ym) { o[ym] = ofOuts_(m, { ym: ym }).items; }); return o; }) };
}

/* ---------- 외근 등록 ---------- */
function ofOuts_(m, r) {
  if (!/^\d{4}-\d{2}$/.test(r.ym || '')) fail_('달을 알 수 없습니다.');
  return { ok: true, name: m.name, edit: true, rooms: OF_ROOMS, same: ofSame_(m), offs: pmOk_(pmOf_(m.no).off, 'leave') ? ofOffs_(m, r.ym + '-01', r.ym + '-31') : [], items: ofRows_(OF_OUT).filter(function (x) { return String(x[3]).slice(0, 7) === r.ym; })
    .map(function (x) { return { id: String(x[0]), day: String(x[3]), name: String(x[4]), place: String(x[5]), time: String(x[6]), memo: String(x[7]), mates: String(x[8] || ''), room: String(x[9] || ''), mine: String(x[2]) === m.no }; }) };
}
// 그 기간에 걸친, 결재가 끝난 휴가. 달력에 따로 옮겨 적지 않고 결재 문서에서 바로 읽으므로 결재가 나면 나타나고 문서를 지우면 사라집니다. 다른 회원의 휴가 종류와 사유는 보내지 않습니다
function ofOffs_(m, a, b) {
  return ofDocs_().filter(function (d) { return d.st === '승인' && d.from <= b && d.to >= a; }).map(function (d) { var me = d.no === m.no; return { name: d.name, from: d.from, to: d.to, half: ofHalf_(d.kind), mine: me, kind: me ? d.kind : '' }; });
}
function ofHalf_(kind) { return (/^반차\((오전|오후)\)$/.exec(kind) || [])[1] || ''; }
// 메인화면의 「구성원 휴가 현황」(노무사님 요청, 2027. 1. 2.). 관리자와 시스템 관리자에게는 모두의, 팀장과 선임팀장에게는 자기 팀의 승인된 휴가와 결재 중인 휴가를 이번 주 월요일부터 6주치 보냅니다. 그 밖의 회원에게는 null
// 이름, 팀, 기간, 오전·오후와 결재 중인지만 보내고 휴가 종류와 사유는 보내지 않습니다
function ofCrew_(m, day) {
  var who = pmWho_(), g = (who[m.no] || {}).g, all = nwOwn_(m) || g === '관리자'; if (!all && PM_LEAD.indexOf(g) < 0) return null;
  var w = wkOf_(wkPerms_(), m.no), team = (w.grade === '팀장' && w.team) || m.team, in_ = {}, from = nwMonday_(day), to = nwAdd_(from, 41); if (!all && !wkTeam_(team)) return null;
  rows_().map(view_).forEach(function (x) { if (x.st === '정상' && (all || wkTeam_(x.team) === wkTeam_(team))) in_[x.no] = x; });
  return { all: all, team: all ? '' : team, n: Object.keys(in_).length, from: from, items: ofDocs_().filter(function (d) { return in_[d.no] && (d.st === '승인' || d.st === '진행') && d.from <= to && d.to >= from; })
    .map(function (d) { return { name: d.name, team: in_[d.no].team, from: d.from, to: d.to, half: ofHalf_(d.kind), st: d.st }; }) };
}
// 그날의 회의실 예약
function ofRooms_(m, r) {
  if (!ofDay_(r.day)) fail_('날짜를 적어 주세요.');
  return { ok: true, items: ofBooked_(r.day).map(function (x) { return { id: x.id, room: x.room, time: x.time, name: x.name }; }) };
}
function ofBooked_(day) {
  return ofRows_(OF_OUT).filter(function (x) { return String(x[3]) === day && x[9]; }).map(function (x) { return { id: String(x[0]), room: String(x[9]), time: String(x[6]), name: String(x[4]) }; });
}
// 같은 회의실을 겹치는 시간에 두 번 예약하지 못하게 합니다. 잠근 뒤(locked_ 안)에서만 불러야 동시에 눌러도 겹치지 않습니다
function ofRoomFree_(v, id) {
  var p = v.map(function (s) { return s.slice(1); }), day = p[0], room = p[6], t = p[3].split('~'); if (!room) return;   // 앞의 ' 를 뗌
  var hit = ofBooked_(day).filter(function (x) { var y = x.time.split('~'); return x.id !== id && x.room === room && t[0] < y[1] && y[0] < t[1]; })[0];
  if (hit) fail_(room + '은 ' + hit.time + '에 이미 예약되어 있습니다(' + hit.name + '). 다른 시간대를 선택해 주세요.', 'busy');
}
// 날짜부터 회의실까지 시트에 적을 값. 등록과 수정이 같이 씁니다
function ofOutVals_(r) {
  var day = ofDay_(r.day), name = clean_(r.name, 40), room = clean_(r.room, 40), place = room || clean_(r.place, 100), time = clean_(r.time, 40), t = time.split('~');
  if (!day) fail_('날짜를 적어 주세요.');
  if (!name) fail_('이름을 적어 주세요.');
  if (!place) fail_('외근지를 적어 주세요.');
  if (room && OF_ROOMS.indexOf(room) < 0) fail_('회의실을 선택해 주세요.');
  if (!/^([01]\d|2[0-3]):[0-5]\d~(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(time)) fail_('시작 시각과 종료 시각을 선택해 주세요. 선택하는 칸이 보이지 않으면 화면을 새로 고쳐 주세요.');
  if (t[0] >= t[1]) fail_('종료 시각은 시작 시각보다 늦어야 합니다.');
  var mates = clean_(r.mates, 200).split(/[,，、]/).map(function (s) { return s.trim(); }).filter(function (s, i, a) { return s && s !== name && a.indexOf(s) === i; }).join(', ');
  return [day, name, place, time, clean_(r.memo, 200), mates, room].map(txt_);
}
function ofOutAdd_(m, r) {
  var v = ofOutVals_(r);
  return locked_(function () {
    var t = ofAsk_(m, r, v, null); if (t.ask) return t.ask;
    ofRoomFree_(v, '');
    ofOutSheet_().appendRow([txt_(rand_().slice(0, 16)), new Date(), txt_(m.no)].concat(v, txt_(t.keep)));
    return { ok: true };
  });
}
function ofOutEdit_(m, r) {
  var v = ofOutVals_(r);
  return locked_(function () {
    var a = ofRows_(OF_OUT);
    for (var i = 0; i < a.length; i++) if (r.id && String(a[i][0]) === r.id && String(a[i][2]) === m.no) {
      var t = ofAsk_(m, r, v, a[i]); if (t.ask) return t.ask; v.push(txt_(t.keep));
      ofRoomFree_(v, r.id); ofOutSheet_().getRange(i + 2, 4, 1, v.length).setValues([v]); return { ok: true };
    }
    fail_('본인이 등록한 일정만 고칠 수 있습니다.');
  });
}
/* 같은 시간에 겹치는 일정(노무사님 요청, 2027. 1. 2.): 다른 회원이 나를 이름이나 동행자(참석자)로 적어 등록한 일정과 내가 등록하는 일정이 겹치면 동일한 미팅인지 묻습니다 */
// 동일한 미팅이면 내 일정은 두지 않고 그 일정으로 대신하고, 아니면 둘 다 둡니다. 다르다고 확인한 것은 「다른 일정」 칸에 적어 다시 묻지 않으며, 어느 쪽이든 날짜나 시각이 바뀌면 다시 묻습니다
// 이름으로 가리므로 이름이 같은 회원이 둘이면 둘 다에게 묻습니다
function ofPair_(x) { return [x[0], x[3], x[6]].join('|'); }
function ofHas_(x, name) { var me = wkTeam_(name); return !!me && [String(x[4])].concat(String(x[8] || '').split(',')).some(function (n) { return wkTeam_(n) === me; }); }
function ofOver_(a, b) { var s = String(a).split('~'), t = String(b).split('~'); return /^\d\d:\d\d~\d\d:\d\d$/.test(a) && /^\d\d:\d\d~\d\d:\d\d$/.test(b) && s[0] < t[1] && t[0] < s[1]; }
// x: 내 일정 한 줄. 나를 적은 다른 회원의 일정 가운데 시간이 겹치고 아직 확인하지 않은 것
function ofTwins_(m, x, A) {
  if (!ofHas_(x, m.name)) return []; var seen = String(x[10] || '').split(' '), me = ofPair_(x);
  return A.filter(function (y) { return String(y[2]) !== m.no && String(y[0]) !== String(x[0]) && String(y[3]) === String(x[3]) && ofOver_(y[6], x[6]) && ofHas_(y, m.name) && seen.indexOf(ofPair_(y)) < 0 && String(y[10] || '').split(' ').indexOf(me) < 0; });
}
function ofTwin_(x) { var b = byNo_(String(x[2])); return { id: String(x[0]), by: b ? b.name : String(x[4]), day: String(x[3]), name: String(x[4]), place: String(x[5]), time: String(x[6]), memo: String(x[7]), mates: String(x[8] || ''), room: String(x[9] || '') }; }
// 저장하기 전에 묻습니다. r.ask: 물을 줄 아는 화면인지, r.diff: 다른 일정이라고 답한 번호. 잠근 뒤에만 부릅니다
function ofAsk_(m, r, v, old) {
  var p = v.map(function (s) { return s.slice(1); }), still = old && String(old[3]) === p[0] && String(old[6]) === p[3], x = [old ? old[0] : '', '', m.no].concat(p, still ? String(old[10] || '') : ''), diff = Array.isArray(r.diff) ? r.diff : [], T = ofTwins_(m, x, ofRows_(OF_OUT)), no = T.filter(function (y) { return diff.indexOf(String(y[0])) >= 0; });
  if (r.ask === true && no.length < T.length) return { ask: { ok: true, same: T.filter(function (y) { return no.indexOf(y) < 0; }).map(ofTwin_) } };
  return { keep: String(x[10]).split(' ').concat(no.map(ofPair_)).filter(String).join(' ') };
}
// 내가 먼저 등록한 뒤에 다른 회원이 나를 적어 겹치는 일정을 올린 것. 오늘부터의 일정만 봅니다
function ofSame_(m) {
  if (!pmOk_(pmOf_(m.no).off, 'outing.add')) return []; var day = iso_(new Date()).slice(0, 10), A = ofRows_(OF_OUT).filter(function (x) { return String(x[3]) >= day; }), L = [];
  A.forEach(function (x) { if (String(x[2]) === m.no) ofTwins_(m, x, A).forEach(function (y) { L.push({ mine: ofTwin_(x), other: ofTwin_(y) }); }); }); return L;
}
// 답을 받습니다. same 이면 내 일정을 지우고 그 일정만 남깁니다
function ofOutSame_(m, r) {
  return locked_(function () {
    var A = ofRows_(OF_OUT), i = A.map(function (x) { return String(x[0]); }).indexOf(String(r.id || '')), y = A.filter(function (x) { return r.other && String(x[0]) === r.other; })[0];
    if (i < 0 || String(A[i][2]) !== m.no || !y || String(y[2]) === m.no || !ofHas_(y, m.name)) fail_('그사이 일정이 바뀌었거나 지워졌습니다. 달력에서 확인해 주세요.', 'gone');
    if (r.same === true) ofSheet_(OF_OUT).deleteRow(i + 2);
    else { var k = String(A[i][10] || '').split(' ').filter(String); if (k.indexOf(ofPair_(y)) < 0) k.push(ofPair_(y)); ofOutSheet_().getRange(i + 2, 11).setValue(txt_(k.join(' '))); }
    return { ok: true };
  });
}
// 동행자, 회의실 칸이 없던 때 만든 시트의 머리글을 채웁니다
function ofOutSheet_() { var sh = ofSheet_(OF_OUT); sh.getRange(1, 1, 1, OF_OUT.head.length).setValues([OF_OUT.head]); return sh; }
function ofOutDel_(m, r) {
  return locked_(function () {
    var a = ofRows_(OF_OUT);
    for (var i = 0; i < a.length; i++) if (r.id && String(a[i][0]) === r.id && String(a[i][2]) === m.no) { ofSheet_(OF_OUT).deleteRow(i + 2); return { ok: true }; }
    fail_('본인이 등록한 일정만 지울 수 있습니다.');
  });
}

/* ---------- 관리자: 결재라인, 전체 문서 ---------- */
function ofAdmin_(r) {
  var who = admin_({ pw: r.pw, token: r.token }).items;                        // 비밀번호가 맞지 않으면 여기서 멈춥니다
  ofReady_();
  if (/^adminWork/.test(r.act)) return wkAdmin_(r);            // 업무현황 권한(Work.gs)
  if (/^adminPerm/.test(r.act)) return pmAdmin_(r);            // 회원별 기능 권한(Perm.gs)
  if (r.act === 'adminDocs') return { ok: true, docs: ofDocs_().reverse().map(ofShow_) };
  if (r.act === 'adminDocDel') return locked_(function () {    // 결재 문서 지우기. 시트에서 그 줄이 없어집니다
    var d = ofDocs_().filter(function (x) { return r.id && x.id === r.id; })[0]; if (!d) fail_('이미 지워졌거나 없는 문서입니다.');
    ofSheet_(OF_DOC).deleteRow(d.n); return { ok: true };
  });
  if (r.act === 'adminSave') ofLineSave_(r, who, '시스템 관리자', true);
  else if (r.act === 'adminDel') ofLineDel_(r, true);
  else if (r.act !== 'adminLines') fail_('알 수 없는 요청입니다.');
  return ofLineView_(who, true);
}
// 관리자가 자기 로그인으로 하는 결재권자 설정(Perm.gs 의 mgr.line). 시스템 관리자가 고정한 팀은 바꾸지 못합니다
function ofMgrLine_(m, r) {
  if (typeof nwMgr_ !== 'function') fail_('알 수 없는 요청입니다.'); nwMgr_(m, 'mgr.line');
  var who = rows_().map(view_), own = nwOwn_(m);
  if (r.act === 'lineset') ofLineSave_({ old: r.old, team: r.team, nos: r.nos }, who, m.name, own);
  else if (r.act === 'linedel') ofLineDel_(r, own);
  else if (r.act !== 'lines') fail_('알 수 없는 요청입니다.');
  return ofLineView_(who, false, own);
}
function ofLineDel_(r, own) { locked_(function () { var x = ofLineAt_(r.old); ofLineFree_(x, own); ofSheet_(OF_LINE).deleteRow(x.n); }); }
function ofLineFree_(x, own) { if (x && x.fix && !own) fail_('이 팀의 결재권자는 바꿀 수 없습니다.'); }
// 시스템 관리자가 바꾼 것은 다른 관리자에게 누가 언제 바꿨는지 보내지 않습니다(노무사님 결정, 2027. 1. 1.)
function ofLineView_(who, own, top) {
  var hide = function (by) { return !own && !top && (by === '시스템 관리자' || who.some(function (x) { return x.name === by && nwTopNo_(x.no, x.name); })); };
  return { ok: true, lines: ofLines_().map(function (x) { var h = hide(x.by); return { team: x.team, steps: x.steps, fix: x.fix, by: h ? '' : x.by, at: h ? '' : x.at }; }), own: own, members: who.filter(function (x) { return x.st !== '정지' && (own || x.st === '정상'); }).map(function (x) { return { no: x.no, id: x.id, name: x.name, mail: !!x.mail }; }) };
}
function ofLineSave_(r, who, by, own) {
  var team = clean_(r.team, 40), v = [txt_(team)];
  if (!team) fail_('팀 이름을 적어 주세요.');
  var nos = (Array.isArray(r.nos) ? r.nos : []).slice(0, OF_STEPS).filter(String);
  if (!nos.length) fail_('1차 결재권자를 선택해 주세요.');
  nos.forEach(function (no) {
    var a = who.filter(function (x) { return x.no === no && x.st !== '정지' && (own || x.st === '정상'); })[0]; if (!a) fail_('결재권자를 회원 목록에서 찾을 수 없습니다.');
    v.push(txt_(a.no), txt_(a.name));
  });
  while (v.length < OF_LINE.head.length - 3) v.push('');
  locked_(function () {
    var old = r.old ? ofLineAt_(r.old) : null; ofLineFree_(old, own);
    v.push((typeof r.fix === 'boolean' ? own && r.fix : !!old && old.fix) ? 'Y' : '', txt_(by), new Date());      // 고정은 시스템 관리자만 바꿉니다
    if (ofLines_().some(function (x) { return x.team === team && (!old || x.n !== old.n); })) fail_('이미 있는 팀 이름입니다.');
    var sh = ofSheet_(OF_LINE);
    if (old) sh.getRange(old.n, 1, 1, v.length).setValues([v]); else sh.appendRow(v);
  });
}
function ofLineAt_(team) { var x = ofLines_().filter(function (y) { return y.team === String(team || ''); })[0]; if (!x) fail_('팀을 찾을 수 없습니다. 새로 고쳐 확인해 주세요.'); return x; }
function ofLines_() {
  return ofRows_(OF_LINE).map(function (x, i) {
    var s = []; for (var k = 0; k < OF_STEPS; k++) if (x[1 + k * 2]) s.push({ no: String(x[1 + k * 2]), name: String(x[2 + k * 2]) });
    return { n: i + 2, team: String(x[0]), steps: s, fix: x[7] === 'Y', by: String(x[8] || ''), at: x[9] instanceof Date ? iso_(x[9]) : '' };
  });
}

/* ---------- 도우미 ---------- */
function ofDay_(s) { s = String(s || ''); var d = new Date(s + 'T00:00:00Z'); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : ''; }
function ofSheet_(t) {
  var ss = ofBook_(t), sh = ss.getSheetByName(t.name);
  if (!sh) { sh = ss.insertSheet(t.name); sh.getRange(1, 1, 1, t.head.length).setValues([t.head]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function ofRows_(t) {
  return read_(t.name, function () {
    var sh = ofBook_(t).getSheetByName(t.name), last = sh ? sh.getLastRow() : 0;
    return last < 2 ? [] : sh.getRange(2, 1, last - 1, t.head.length).getValues();
  });
}

/* ---------- 드라이브 폴더 ---------- */
// 표가 들어 있는 시트 파일. 아직 폴더로 옮기지 않은 표는 회원 시트에서 읽고 씁니다
function ofBook_(t) {
  var id = t.book && props_().getProperty('OF_BOOK_' + t.book);
  if (!id) return book_(prop_('SHEET_ID'));
  try { return book_(id); } catch (e) { console.error(e && e.stack || e); fail_('구글 드라이브의 「' + OF_BOOKS[t.book][1] + '」 파일을 열 수 없습니다. 관리자에게 알려 주세요.'); }
}
function ofLeft_() { var p = props_(); return Object.keys(OF_BOOKS).filter(function (k) { return !p.getProperty('OF_BOOK_' + k); }); }
// 폴더가 없으면 만들고 기록을 옮깁니다. 못 옮기면 지금까지처럼 회원 시트에 저장하고 10분 뒤 다시 해 봅니다
function ofReady_() {
  if (!ofLeft_().length) return;
  var c = CacheService.getScriptCache(); if (c.get('OF_WAIT')) return;
  try { locked_(function () { try { ofMove_(); } catch (e) { c.put('OF_WAIT', '1', 600); throw e; } }); } catch (e) { console.error(e && e.stack || e); }
}
// 편집기에서 직접 눌러 폴더를 만들고 주소를 확인할 때 씁니다. 여러 번 눌러도 됩니다
function setupOffice() {
  locked_(ofMove_);
  Logger.log('내부관리 기록 폴더: ' + ofDir_().getUrl());
}
function ofDir_() {
  var p = props_(), id = p.getProperty('OF_DIR');
  if (id) try { var o = DriveApp.getFolderById(id); if (!o.isTrashed()) return o; } catch (e) { }
  var d = DriveApp.createFolder(OF_DIR); p.setProperty('OF_DIR', d.getId()); return d;
}
// 잠근 뒤에만 부릅니다. 새 파일의 내용이 원래 시트와 똑같은 것을 확인한 뒤에야 새 파일을 쓰기 시작합니다
function ofMove_() {
  var p = props_(), old = book_(prop_('SHEET_ID'));
  ofLeft_().forEach(function (k) {
    var b = OF_BOOKS[k], top = ofDir_(), it = top.getFoldersByName(b[0]), dir = it.hasNext() ? it.next() : top.createFolder(b[0]), moved = [];
    var ss = SpreadsheetApp.create(b[1]), file = DriveApp.getFileById(ss.getId());
    try {
      file.moveTo(dir);
      ss.setSpreadsheetTimeZone(old.getSpreadsheetTimeZone());   // 시간대가 다르면 옮긴 시각이 달라집니다
      var blank = ss.getSheets()[0];
      [OF_LINE, OF_DOC, OF_OUT, WK_DOC, WK_PERM, WK_CO, WK_WHO].filter(function (t) { return t.book === k; }).forEach(function (t) {
        var from = old.getSheetByName(t.name), h = t.head, sh;
        if (from) { sh = from.copyTo(ss); sh.setName(t.name); moved.push([t, from, sh]); return; }
        sh = ss.insertSheet(t.name); if (sh.getMaxColumns() < h.length) sh.insertColumnsAfter(sh.getMaxColumns(), h.length - sh.getMaxColumns());
        sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold'); sh.setFrozenRows(1);
      });
      ss.deleteSheet(blank);
      SpreadsheetApp.flush();
      moved.forEach(function (x) {
        var all = function (sh) { return JSON.stringify(sh.getDataRange().getValues()); };
        if (all(x[1]) !== all(x[2])) throw new Error('옮긴 내용이 원래 시트와 다릅니다: ' + x[0].name);
      });
    } catch (e) { file.setTrashed(true); throw e; }               // 방금 만든 새 파일만 휴지통으로. 원래 시트는 그대로입니다
    p.setProperty('OF_BOOK_' + k, ss.getId());
    moved.forEach(function (x) { try { x[1].setName('(옮김) ' + x[0].name); } catch (e) { console.error(e); } });
  });
}
