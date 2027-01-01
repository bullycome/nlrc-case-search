/**
 * 자문업무 도우미: 내부관리(휴가 등 신청, 결재/승인, 외근 등록)
 *
 * 회원 저장소(Code.gs)와 같은 Apps Script 프로젝트에 파일을 하나 더 만들어 붙여 넣습니다. 이 파일에는 적을 비밀번호가 없습니다.
 * Code.gs 의 doPost 안에 아래 한 줄이 있어야 동작합니다.
 *      case 'office': return out_(office_(r));
 *
 *  - 누가 신청했고 누가 결재하는지는 로그인 표(member_)로 확인합니다. 화면에서 보낸 이름은 믿지 않습니다(외근의 이름 칸은 예외).
 *  - 관리자 요청은 회원 관리 비밀번호(admin_)로 확인합니다.
 *  - 기록은 회원 시트와 같은 비공개 구글 시트에 「결재라인」, 「휴가 등 신청」, 「외근 등록」 시트로 저장합니다.
 */
var OF_STEPS = 3;                                              // 결재는 3차까지
var OF_YEARS = 1;                                              // 관리자가 아닌 사람이 볼 수 있는 기간(상신한 때부터, 년)
var OF_SITE = 'https://bullycome.github.io/nlrc-case-search/#approve';
var OF_LINE = { name: '결재라인', head: ['팀', '1차 회원번호', '1차 결재권자', '2차 회원번호', '2차 결재권자', '3차 회원번호', '3차 결재권자'] };
var OF_DOC = { name: '휴가 등 신청', head: ['문서번호', '상신 시각', '회원번호', '성명', '소속팀', '휴가 종류', '시작일', '종료일', '상태', '기타(사유 등)',
  '1차 회원번호', '1차 결재권자', '1차 결과', '1차 결재 시각', '1차 의견(반려 사유)', '2차 회원번호', '2차 결재권자', '2차 결과', '2차 결재 시각', '2차 의견(반려 사유)', '3차 회원번호', '3차 결재권자', '3차 결과', '3차 결재 시각', '3차 의견(반려 사유)'] };
var OF_OUT = { name: '외근 등록', head: ['등록번호', '등록 시각', '회원번호', '날짜', '이름', '외근지', '소요시간', '비고', '동행자', '회의실'] };
var OF_ROOMS = ['2층 회의실', '4층 회의실'];                   // 업무 일정에서 예약하는 법인 회의실

function office_(r) {
  if (/^admin/.test(r.act || '')) return ofAdmin_(r);
  var m = member_(r.token);                                    // 이 줄보다 앞에서는 아무 자료도 읽지 않습니다
  if (/^work/.test(r.act || '')) return work_(m, r);           // 업무현황(Work.gs)
  switch (r.act) {
    case 'teams': return { ok: true, name: m.name, team: m.team, teams: ofLines_().map(function (x) { return { team: x.team, steps: x.steps.map(function (s) { return s.name; }) }; }) };
    case 'submit': return ofSubmit_(m, r);
    case 'docs': return ofMyDocs_(m);
    case 'decide': return ofDecide_(m, r);
    case 'outs': return ofOuts_(m, r);
    case 'rooms': return ofRooms_(m, r);
    case 'outadd': return ofOutAdd_(m, r);
    case 'outedit': return ofOutEdit_(m, r);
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

/* ---------- 외근 등록 ---------- */
function ofOuts_(m, r) {
  if (!/^\d{4}-\d{2}$/.test(r.ym || '')) fail_('달을 알 수 없습니다.');
  return { ok: true, name: m.name, edit: true, rooms: OF_ROOMS, items: ofRows_(OF_OUT).filter(function (x) { return String(x[3]).slice(0, 7) === r.ym; })
    .map(function (x) { return { id: String(x[0]), day: String(x[3]), name: String(x[4]), place: String(x[5]), time: String(x[6]), memo: String(x[7]), mates: String(x[8] || ''), room: String(x[9] || ''), mine: String(x[2]) === m.no }; }) };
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
    ofRoomFree_(v, '');
    ofOutSheet_().appendRow([txt_(rand_().slice(0, 16)), new Date(), txt_(m.no)].concat(v));
    return { ok: true };
  });
}
function ofOutEdit_(m, r) {
  var v = ofOutVals_(r);
  return locked_(function () {
    var a = ofRows_(OF_OUT);
    for (var i = 0; i < a.length; i++) if (r.id && String(a[i][0]) === r.id && String(a[i][2]) === m.no) { ofRoomFree_(v, r.id); ofOutSheet_().getRange(i + 2, 4, 1, v.length).setValues([v]); return { ok: true }; }
    fail_('본인이 등록한 일정만 고칠 수 있습니다.');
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
  var who = admin_({ pw: r.pw }).items;                        // 비밀번호가 맞지 않으면 여기서 멈춥니다
  if (/^adminWork/.test(r.act)) return wkAdmin_(r);            // 업무현황 권한(Work.gs)
  if (r.act === 'adminDocs') return { ok: true, docs: ofDocs_().reverse().map(ofShow_) };
  if (r.act === 'adminDocDel') return locked_(function () {    // 결재 문서 지우기. 시트에서 그 줄이 없어집니다
    var d = ofDocs_().filter(function (x) { return r.id && x.id === r.id; })[0]; if (!d) fail_('이미 지워졌거나 없는 문서입니다.');
    ofSheet_(OF_DOC).deleteRow(d.n); return { ok: true };
  });
  if (r.act === 'adminSave') ofLineSave_(r, who);
  else if (r.act === 'adminDel') locked_(function () { ofSheet_(OF_LINE).deleteRow(ofLineAt_(r.old).n); });
  else if (r.act !== 'adminLines') fail_('알 수 없는 요청입니다.');
  return { ok: true, lines: ofLines_().map(function (x) { return { team: x.team, steps: x.steps }; }), members: who.filter(function (x) { return x.st !== '정지'; }).map(function (x) { return { no: x.no, id: x.id, name: x.name, mail: !!x.mail }; }) };
}
function ofLineSave_(r, who) {
  var team = clean_(r.team, 40), v = [txt_(team)];
  if (!team) fail_('팀 이름을 적어 주세요.');
  var nos = (Array.isArray(r.nos) ? r.nos : []).slice(0, OF_STEPS).filter(String);
  if (!nos.length) fail_('1차 결재권자를 선택해 주세요.');
  nos.forEach(function (no) {
    var a = who.filter(function (x) { return x.no === no && x.st !== '정지'; })[0]; if (!a) fail_('결재권자를 회원 목록에서 찾을 수 없습니다.');
    v.push(txt_(a.no), txt_(a.name));
  });
  while (v.length < OF_LINE.head.length) v.push('');
  locked_(function () {
    var old = r.old ? ofLineAt_(r.old) : null;
    if (ofLines_().some(function (x) { return x.team === team && (!old || x.n !== old.n); })) fail_('이미 있는 팀 이름입니다.');
    var sh = ofSheet_(OF_LINE);
    if (old) sh.getRange(old.n, 1, 1, v.length).setValues([v]); else sh.appendRow(v);
  });
}
function ofLineAt_(team) { var x = ofLines_().filter(function (y) { return y.team === String(team || ''); })[0]; if (!x) fail_('팀을 찾을 수 없습니다. 새로 고쳐 확인해 주세요.'); return x; }
function ofLines_() {
  return ofRows_(OF_LINE).map(function (x, i) {
    var s = []; for (var k = 0; k < OF_STEPS; k++) if (x[1 + k * 2]) s.push({ no: String(x[1 + k * 2]), name: String(x[2 + k * 2]) });
    return { n: i + 2, team: String(x[0]), steps: s };
  });
}

/* ---------- 도우미 ---------- */
function ofDay_(s) { s = String(s || ''); var d = new Date(s + 'T00:00:00Z'); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : ''; }
function ofSheet_(t) {
  var ss = SpreadsheetApp.openById(prop_('SHEET_ID')), sh = ss.getSheetByName(t.name);
  if (!sh) { sh = ss.insertSheet(t.name); sh.getRange(1, 1, 1, t.head.length).setValues([t.head]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function ofRows_(t) {
  var sh = SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName(t.name), last = sh ? sh.getLastRow() : 0;
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, t.head.length).getValues();
}
