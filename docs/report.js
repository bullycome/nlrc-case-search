// 네 번째 왼쪽 탭 「괴롭힘 조사보고서 작성」 화면.
// 신고서·문답서·증거자료·기본정보 파일을 칸별로 올리면, 작성지침(report/guide.md)에 따라 Claude 가 사실관계 부분 초안을 만들고
// report-docx.js 가 워드 파일(.docx)로 만듭니다. 판례·판단·결론은 비워 둡니다.
// 파일은 이 브라우저에서 글자를 뽑은 뒤 사용자의 Anthropic API 키로 Anthropic API 에만 직접 보냅니다(이 사이트 서버나 GitHub 로 가지 않음).
// laws.js 보다 먼저 불러야 합니다(laws.js 가 window.NLRC_REPORT 를 보고 탭을 하나 더 만듭니다).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var READ = window.NLRC_READ, DOCX = window.NLRC_DOCX;

  var BOXES = [
    { id: 'complaint', label: '신고서', hint: '직장 내 괴롭힘 신고서, 추가 신고서, 상담 기록' },
    { id: 'qa', label: '문답서', hint: '신고인·피신고인·참고인 조사 문답서, 녹취록' },
    { id: 'evidence', label: '기타 증거자료', hint: '메신저·메일 캡처, 진료확인서 등 당사자 제출자료' },
    { id: 'basic', label: '기본정보', hint: '인사기록카드, 조직도, 조사 의뢰서 등' }
  ];
  var ROLES = ['자동', '신고인', '피신고인', '참고인'];
  var FILES = { complaint: [], qa: [], evidence: [], basic: [] }; // {name, size, role, data:{kind,text|base64,media}, err}
  var GUIDE = '', MANUAL = [], LAW = null, RESULT = null, BUSY = false, shown = false;
  var KEY_STORE = 'nlrc-report-apikey';

  // ---------- 화면 뼈대 ----------
  var w = document.createElement('div');
  w.className = 'wrap'; w.id = 'reportWrap';
  w.innerHTML =
    '<div class="lw-card rp-gate" id="rpGate"><b>시험판: 관리자 비밀번호를 넣어야 열립니다</b>' +
    '<form id="rpGateForm" class="rp-btns"><input type="password" id="rpGatePw" placeholder="관리자 비밀번호" autocomplete="off"><button type="submit" class="primary" id="rpGateBtn">열기</button><span id="rpGateMsg" class="rp-err"></span></form></div>' +
    '<div id="rpBody" style="display:none">' +
    '<div class="lw-card rp-intro"><b>직장 내 괴롭힘 조사보고서 초안 작성</b>' +
    '<div class="rp-note">자료를 칸별로 올리면 작성지침에 맞춰 표지·목차, 당사자 인적사항·관계, 사건 경위, 신고 항목, 항목별 신고인·피신고인·참고인 진술 요지, 사실관계 조사 의견, 증거 목록, 별첨 문답을 채운 워드 파일을 만듭니다. ' +
    '<b>관련 판례, 판단 근거·내용, 종합의견·후속조치(결론)는 비워 둡니다.</b> 근로기준법 조문은 이 사이트 「노동관계법령」의 현행 조문을, 고용노동부 매뉴얼은 고정 문구를 싣습니다. 자료에서 확인되지 않는 값은 <code>[확인 필요: …]</code>로 표시됩니다.</div>' +
    '<div class="rp-btns"><button type="button" id="rpGuideBtn">작성지침 보기</button></div></div>' +

    '<div class="lw-card"><h3 class="rp-h">1. 기본 정보</h3><div class="rp-form">' +
    fld('rpCase', '사건명', '예: 직장 내 괴롭힘 신고 사건 (비우면 자료에서 찾음)') +
    fld('rpCompany', '회사명', '비우면 자료에서 찾음') +
    fld('rpOrg', '조사기관', '예: ○○노무법인') +
    fld('rpInv', '조사자', '예: 공인노무사 홍길동, 김철수') +
    fld('rpDate', '보고일', '예: 2026. 12. 21.') +
    fld('rpChannel', '신고 명칭(선택)', '예: 사내 고충신고, RW 위반 신고') +
    '</div></div>' +

    '<div class="lw-card"><h3 class="rp-h">2. 자료 올리기 <span class="rp-sub">파일을 칸에 끌어다 놓거나 칸을 눌러 고르세요. .hwp .hwpx .docx .pdf .txt 그림(.png .jpg) 가능</span></h3>' +
    '<div class="rp-drops">' + BOXES.map(function (b) {
      return '<div class="rp-drop" data-box="' + b.id + '"><div class="rp-dh"><b>' + b.label + '</b><span>' + b.hint + '</span></div>' +
        '<input type="file" multiple id="rpIn_' + b.id + '" accept=".hwp,.hwpx,.docx,.pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.gif,.webp" hidden>' +
        '<div class="rp-zone" data-pick="' + b.id + '">여기에 끌어다 놓기 또는 눌러서 고르기</div><ul class="rp-files" id="rpList_' + b.id + '"></ul></div>';
    }).join('') + '</div></div>' +

    '<div class="lw-card"><h3 class="rp-h">3. 초안 만들기</h3>' +
    '<div class="rp-tabs"><button type="button" class="on" data-m="free">무료: 자료에서 자동 정리</button><button type="button" data-m="api">선택: Claude API로 요약(유료)</button><button type="button" data-m="manual">선택: claude.ai 대화창 이용</button></div>' +
    '<div id="rpModeFree"><div class="rp-note">AI를 쓰지 않고 이 브라우저 안에서만 처리합니다(요금·외부 전송 없음). 문답서의 ‘문 :’/‘답 :’ 문답을 신고 항목별로 나누고, 답변의 말끝을 개조식(~음, ~하였음)으로 바꿔 진술 요약 칸에 넣습니다. ' +
    '신고서에서 번호(①, 1., 가.)가 붙은 줄을 신고 항목으로, 문답서·인사기록카드의 성명·소속·직위·입사일·조사일시를 인적사항으로 가져옵니다. <b>요약·정리는 하지 않으므로</b> 아래 편집 칸에서 다듬은 뒤 복사하거나 워드로 내려받으세요.</div>' +
    '<div class="rp-btns"><button type="button" class="primary" id="rpFree">자료에서 초안 정리하기</button></div></div>' +
    '<div id="rpModeApi" style="display:none"><div class="rp-form">' +
    '<label class="rp-f rp-wide"><span>Anthropic API 키</span><input type="password" id="rpKey" placeholder="sk-ant-…" autocomplete="off"></label>' +
    '<label class="rp-f"><span>모델</span><select id="rpModel"><option value="claude-opus-5-5">Claude Opus 5.5 (권장)</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5 (빠름·저렴)</option></select></label>' +
    '<label class="rp-chk"><input type="checkbox" id="rpKeep"> 이 브라우저에 키 기억</label></div>' +
    '<div class="rp-note">올린 파일 내용은 이 브라우저에서 Anthropic API(api.anthropic.com)로만 직접 보내집니다. 조사 자료가 외부 AI 서비스로 전송되므로 의뢰인 동의·보안 정책을 확인한 뒤 사용하세요. 사용 요금은 키 소유자에게 청구됩니다. ' +
    'API 키는 <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Claude Console</a>에서 만듭니다.</div>' +
    '<div class="rp-btns"><button type="button" class="primary" id="rpRun">보고서 초안 만들기</button></div></div>' +
    '<div id="rpModeManual" style="display:none"><div class="rp-note">① 「요청문 복사」를 눌러 claude.ai 새 대화에 붙여 넣고, PDF·그림 자료는 대화창에 직접 첨부해 보내세요. ② Claude 가 돌려준 JSON 전체를 아래 칸에 붙여 넣고 「붙여 넣은 결과로 만들기」를 누르세요. 자료가 많으면 대화창 길이 제한에 걸릴 수 있어 API 방식이 더 안정적입니다.</div>' +
    '<div class="rp-btns"><button type="button" id="rpCopy">요청문 복사</button><span id="rpCopyMsg" class="rp-sub"></span></div>' +
    '<textarea id="rpPaste" placeholder="Claude 가 돌려준 JSON 을 여기에 붙여 넣기"></textarea>' +
    '<div class="rp-btns"><button type="button" class="primary" id="rpUsePaste">붙여 넣은 결과로 만들기</button></div></div>' +
    '<div id="rpLog" class="rp-log" style="display:none"></div></div>' +

    '<div class="lw-card" id="rpOut" style="display:none"><h3 class="rp-h">4. 고치고 복사하기</h3>' +
    '<div class="rp-note">칸마다 바로 고칠 수 있고, 「복사」로 그 칸 글을, 「보고서 전체 글 복사」로 표지부터 별첨까지 전체 글을 복사합니다(한글에 붙여 넣기). 워드 파일은 이 브라우저에서 만들어지며 요금이 들지 않습니다. 워드에서 「필드를 업데이트할까요?」에 「예」를 누르면 목차 쪽번호가 채워집니다. 내용은 반드시 원자료와 대조해 확인하세요.</div>' +
    '<div class="rp-btns"><button type="button" class="primary" id="rpCopyAll">보고서 전체 글 복사</button><button type="button" class="primary" id="rpDocx">워드 파일(.docx) 내려받기</button><button type="button" id="rpSaveJson">작업 자료(JSON) 저장</button><span id="rpAllMsg" class="rp-sub"></span></div>' +
    '<div id="rpPreview"></div></div>' +
    '<div class="lw-card"><div class="rp-btns"><button type="button" id="rpLoadJson">저장한 작업 자료(JSON) 불러오기</button><input type="file" id="rpJsonIn" accept=".json" hidden></div></div>' +

    '</div>' +
    '<div class="rp-modal" id="rpGuide" style="display:none"><div class="rp-mbox"><div class="rp-mh"><b>작성지침</b><button type="button" id="rpGuideX">닫기</button></div><div id="rpGuideBody" class="rp-md"></div></div></div>';
  function fld(id, label, ph) { return '<label class="rp-f"><span>' + label + '</span><input type="text" id="' + id + '" placeholder="' + esc(ph) + '"></label>'; }
  var foot = document.getElementById('foot');
  if (foot) foot.parentNode.insertBefore(w, foot); else document.body.appendChild(w);

  var today = new Date(Date.now() + 9 * 3600e3);
  $('rpDate').value = today.getUTCFullYear() + '. ' + (today.getUTCMonth() + 1) + '. ' + today.getUTCDate() + '.';
  try { var k0 = localStorage.getItem(KEY_STORE); if (k0) { $('rpKey').value = k0; $('rpKeep').checked = true; } } catch (e) { }

  // ---------- 파일 칸 ----------
  function addFiles(box, list) {
    Array.prototype.forEach.call(list, function (f) {
      var ent = { name: f.name, size: f.size, role: box === 'qa' ? guessRole(f.name) : '', data: null, err: '' };
      FILES[box].push(ent); drawList(box);
      f.arrayBuffer().then(function (b) { return READ.extract(f.name, new Uint8Array(b)); })
        .then(function (d) { ent.data = d; drawList(box); })
        .catch(function (e) { ent.err = e.message || String(e); drawList(box); });
    });
  }
  function guessRole(n) {
    if (/피신고인|피해?신고|행위자/.test(n)) return '피신고인';
    if (/신고인|피해자/.test(n)) return '신고인';
    if (/참고인/.test(n)) return '참고인';
    return '자동';
  }
  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }
  function drawList(box) {
    $('rpList_' + box).innerHTML = FILES[box].map(function (f, i) {
      var st = f.err ? '<span class="rp-err">' + esc(f.err) + '</span>' : !f.data ? '<span class="rp-sub">읽는 중…</span>' :
        f.data.kind === 'text' ? '<span class="rp-ok">글자 ' + f.data.text.length.toLocaleString() + '자</span>' : '<span class="rp-ok">' + (f.data.kind === 'pdf' ? 'PDF' : '그림') + ' 원본 전송</span>';
      return '<li><span class="nm" title="' + esc(f.name) + '">' + esc(f.name) + '</span> <span class="rp-sub">' + size(f.size) + '</span> ' + st +
        (box === 'qa' ? ' <select data-role="' + i + '" data-box="' + box + '">' + ROLES.map(function (r) { return '<option' + (r === f.role ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select>' : '') +
        ' <button type="button" class="rp-x" data-del="' + i + '" data-box="' + box + '" title="빼기">×</button></li>';
    }).join('');
  }
  w.addEventListener('click', function (e) {
    var t = e.target;
    if (t.dataset.pick) { $('rpIn_' + t.dataset.pick).click(); return; }
    if (t.dataset.del != null) { FILES[t.dataset.box].splice(+t.dataset.del, 1); drawList(t.dataset.box); return; }
    var mb = t.closest('.rp-tabs button');
    if (mb) {
      w.querySelectorAll('.rp-tabs button').forEach(function (b) { b.classList.toggle('on', b === mb); });
      $('rpModeFree').style.display = mb.dataset.m === 'free' ? '' : 'none';
      $('rpModeApi').style.display = mb.dataset.m === 'api' ? '' : 'none';
      $('rpModeManual').style.display = mb.dataset.m === 'manual' ? '' : 'none';
    }
  });
  w.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset.role != null) FILES[t.dataset.box][+t.dataset.role].role = t.value;
  });
  BOXES.forEach(function (b) {
    $('rpIn_' + b.id).addEventListener('change', function () { addFiles(b.id, this.files); this.value = ''; });
    var d = w.querySelector('.rp-drop[data-box="' + b.id + '"]');
    d.addEventListener('dragover', function (e) { e.preventDefault(); d.classList.add('over'); });
    d.addEventListener('dragleave', function () { d.classList.remove('over'); });
    d.addEventListener('drop', function (e) { e.preventDefault(); d.classList.remove('over'); if (e.dataTransfer && e.dataTransfer.files.length) addFiles(b.id, e.dataTransfer.files); });
  });

  // ---------- 고정 자료(작성지침, 매뉴얼, 현행 근로기준법) ----------
  var FIXP = null;
  function loadFixed() {
    if (FIXP) return FIXP;
    var get = function (u, json) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return json ? r.json() : r.text(); }); };
    FIXP = Promise.all([get('report/guide.md'), get('report/manual.txt'), get('laws/001872L.json', true)]).then(function (a) {
      GUIDE = a[0]; MANUAL = a[1].split('\n').filter(function (l) { return l.trim(); });
      LAW = { law: DOCX.lawFromJson(a[2]), lawSource: '출처: 국가법령정보센터 「근로기준법」 ' + (a[2].head || '') + ' (이 사이트 법령 데이터 ' + (a[2].fetchedAt || '') + ' 확인)', manual: MANUAL };
    }).catch(function (e) { FIXP = null; throw e; });
    return FIXP;
  }

  // ---------- 작성지침 보기 ----------
  function md(s) {
    var out = [], inCode = false, inTable = false;
    s.split('\n').forEach(function (l) {
      if (/^```/.test(l)) { out.push(inCode ? '</pre>' : '<pre>'); inCode = !inCode; return; }
      if (inCode) { out.push(esc(l)); return; }
      if (/^\|/.test(l)) {
        if (/^\|[-| ]+\|$/.test(l)) return;
        var cells = l.replace(/^\||\|$/g, '').split('|');
        out.push((inTable ? '' : '<table>') + '<tr>' + cells.map(function (c) { return '<td>' + inl(c.trim()) + '</td>'; }).join('') + '</tr>'); inTable = true; return;
      }
      if (inTable) { out.push('</table>'); inTable = false; }
      var m;
      if ((m = /^(#{1,4}) (.*)/.exec(l))) { out.push('<h' + (m[1].length + 1) + '>' + inl(m[2]) + '</h' + (m[1].length + 1) + '>'); return; }
      if ((m = /^(\s*)(?:[-*]|\d+\.) (.*)/.exec(l))) { out.push('<div class="li" style="margin-left:' + (m[1].length * 8 + 12) + 'px">• ' + inl(m[2]) + '</div>'); return; }
      out.push(l.trim() ? '<p>' + inl(l) + '</p>' : '');
    });
    if (inTable) out.push('</table>');
    return out.join('\n');
    function inl(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>'); }
  }
  $('rpGuideBtn').addEventListener('click', function () {
    $('rpGuide').style.display = 'flex'; $('rpGuideBody').innerHTML = '불러오는 중입니다.';
    loadFixed().then(function () { $('rpGuideBody').innerHTML = md(GUIDE); }).catch(function (e) { $('rpGuideBody').textContent = '작성지침을 받지 못했습니다: ' + e.message; });
  });
  $('rpGuideX').addEventListener('click', function () { $('rpGuide').style.display = 'none'; });
  $('rpGuide').addEventListener('click', function (e) { if (e.target === this) this.style.display = 'none'; });

  // ---------- 진행 기록 ----------
  function log(t, cls) { var el = $('rpLog'); el.style.display = 'block'; var d = document.createElement('div'); if (cls) d.className = cls; d.textContent = t; el.appendChild(d); el.scrollTop = el.scrollHeight; return d; }

  // ---------- Claude 에게 보낼 내용 ----------
  function metaInput() {
    return { caseName: $('rpCase').value.trim(), company: $('rpCompany').value.trim(), org: $('rpOrg').value.trim(), investigators: $('rpInv').value.trim(), reportDate: $('rpDate').value.trim(), channel: $('rpChannel').value.trim() };
  }
  function allFiles() {
    var a = [], n = 0;
    BOXES.forEach(function (b) { FILES[b.id].forEach(function (f) { if (f.data && !f.err) { n++; a.push({ no: n, box: b.label, role: f.role, name: f.name, data: f.data }); } }); });
    return a;
  }
  function fileHead(f) { return '자료 ' + f.no + ' | 구분: ' + f.box + (f.role && f.role !== '자동' ? ' | 진술자: ' + f.role : '') + ' | 파일명: ' + f.name; }
  function docBlocks(files) {
    var blocks = [];
    files.forEach(function (f) {
      if (f.data.kind === 'text') blocks.push({ type: 'text', text: '<자료 번호="' + f.no + '">\n[' + fileHead(f) + ']\n' + f.data.text + '\n</자료>' });
      else if (f.data.kind === 'pdf') { blocks.push({ type: 'text', text: '[다음 PDF는 ' + fileHead(f) + ']' }); blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data.base64 }, title: f.name }); }
      else if (f.data.kind === 'image') { blocks.push({ type: 'text', text: '[다음 그림은 ' + fileHead(f) + ']' }); blocks.push({ type: 'image', source: { type: 'base64', media_type: f.data.media, data: f.data.base64 } }); }
    });
    if (blocks.length) blocks[blocks.length - 1].cache_control = { type: 'ephemeral' };
    return blocks;
  }
  var SYSTEM_HEAD = '당신은 공인노무사의 직장 내 괴롭힘 조사보고서 작성을 돕는 보조자입니다. 아래 작성지침을 반드시 따르십시오. ' +
    '보고서에는 업로드된 자료에 적힌 내용만 쓰고, 자료에 없는 사실·날짜·직위·발언은 만들지 말고 [확인 필요: …]로 표시하십시오. ' +
    '판례, 괴롭힘 해당 여부 판단, 결론은 쓰지 마십시오. 응답은 지정된 JSON 형식으로만 하십시오.\n\n=== 작성지침 ===\n';

  // JSON 형식(구조화 출력)
  var S = { str: { type: 'string' }, int: { type: 'integer' } };
  function obj(p) { return { type: 'object', properties: p, required: Object.keys(p), additionalProperties: false }; }
  function arr(i) { return { type: 'array', items: i }; }
  var QA = arr(obj({ q: S.str, a: S.str }));
  var OVERVIEW = obj({
    meta: obj({ caseName: S.str, company: S.str }),
    complainant: obj({ name: S.str, profile: S.str }),
    respondent: obj({ name: S.str, profile: S.str }),
    intake: S.str,
    investigation: obj({ period: S.str, investigator: S.str, subjects: S.str, log: arr(obj({ date: S.str, person: S.str, method: S.str, note: S.str })) }),
    witnesses: arr(obj({ label: S.str, sourceFiles: arr(S.int) })),
    items: arr(obj({ no: S.int, title: S.str })),
    categories: arr(obj({ name: S.str, items: arr(S.int) })),
    evidence: arr(obj({ no: S.int, title: S.str, sourceFile: S.int })),
    checks: arr(S.str)
  });
  var ITEM = obj({
    no: S.int,
    complainant: arr(S.str), respondent: arr(S.str),
    witnesses: arr(obj({ label: S.str, paras: arr(S.str) })),
    factOpinion: arr(S.str), evidence: arr(S.int),
    qa: obj({ complainant: QA, respondent: QA, witnesses: arr(obj({ label: S.str, qa: QA })) })
  });
  var ITEMS = obj({ items: arr(ITEM) });
  var FULL = JSON.parse(JSON.stringify(OVERVIEW));
  FULL.properties.items = arr(obj({ no: S.int, title: S.str, complainant: ITEM.properties.complainant, respondent: ITEM.properties.respondent, witnesses: ITEM.properties.witnesses, factOpinion: ITEM.properties.factOpinion, evidence: ITEM.properties.evidence, qa: ITEM.properties.qa }));
  FULL.properties.items.items.required = Object.keys(FULL.properties.items.items.properties);

  function overviewTask(meta, files) {
    return '위 자료로 보고서의 개요 부분을 작성하십시오.\n' +
      '- 조사자가 입력한 기본 정보(빈 값은 자료에서 찾거나 [확인 필요]로): ' + JSON.stringify(meta) + '\n' +
      '- 올린 자료 목록:\n' + files.map(function (f) { return '  · ' + fileHead(f); }).join('\n') + '\n' +
      '작성 항목:\n' +
      '1) meta.caseName(입력값이 있으면 그대로), meta.company\n' +
      '2) complainant/respondent: 이름과 인적사항·당사자 관계 문단(지침 3-2 형식)\n' +
      '3) intake: 사건의 접수 경위 문단(지침 3-3)\n' +
      '4) investigation: 조사 기간, 조사자, 조사대상자, 조사 경과 표(문답서의 조사 일시·방식에서). 조사자 문구는 입력된 조사기관을 사용\n' +
      '5) witnesses: 참고인 목록. label 은 "참고인1(이름)" 형식, 번호는 문답서 조사 순서. sourceFiles 는 그 참고인 문답서의 자료 번호\n' +
      '6) items: 신고 행위 목록(지침 3-4). no 는 1부터\n' +
      '7) categories: 같은 성격의 행위를 묶은 유형(지침 3-4)\n' +
      '8) evidence: 입증자료 목록(지침 3-5). sourceFile 은 자료 번호. 한 파일에 여러 자료가 묶여 있으면 나눠도 됨\n' +
      '9) checks: 자료에서 확인되지 않아 조사자가 확인해야 할 사항 목록';
  }
  function itemTask(ov, nos) {
    return '위 자료로 아래 신고 행위들의 「(1) 사실관계 조사내용 및 의견」과 별첨 문답을 작성하십시오(지침 3-6, 3-7).\n' +
      '- 보고서 개요(이미 작성됨): ' + JSON.stringify({ complainant: ov.complainant.name, respondent: ov.respondent.name, witnesses: ov.witnesses, items: ov.items, evidence: ov.evidence }) + '\n' +
      '- 이번에 작성할 행위 번호: ' + nos.join(', ') + '\n' +
      '각 행위마다: complainant/respondent(진술 요약 문단들), witnesses(그 행위에 진술한 참고인만, label 은 개요의 label 그대로), factOpinion(사실관계 조사 의견 문단들), ' +
      'evidence(관련 입증자료 번호), qa(문답서에서 그 행위와 관련된 문답을 고치지 말고 그대로 옮김). 해당 진술이 없으면 빈 배열로 두십시오.';
  }

  // ---------- Anthropic API 호출(스트리밍) ----------
  function callClaude(key, model, system, content, schema, onProgress, noFallback) {
    var body = {
      model: model, max_tokens: 64000, stream: true,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: { type: 'json_schema', schema: schema } },
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: content }]
    };
    var headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' };
    if (!noFallback) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
    return fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: headers, body: JSON.stringify(body) }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) {
        var msg = t; try { msg = JSON.parse(t).error.message; } catch (e) { }
        if (!noFallback && r.status === 400 && /fallback/i.test(msg)) return callClaude(key, model, system, content, schema, onProgress, true);
        var err = new Error('API 오류 ' + r.status + ': ' + msg); err.status = r.status; throw err;
      });
      return readStream(r, onProgress);
    });
  }
  function readStream(r, onProgress) {
    var reader = r.body.getReader(), dec = new TextDecoder(), buf = '', text = '', types = {}, stop = null, usage = {};
    function handle(ev) {
      if (ev.type === 'content_block_start') types[ev.index] = ev.content_block.type;
      else if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta' && types[ev.index] === 'text') { text += ev.delta.text; if (onProgress) onProgress(text.length); }
      else if (ev.type === 'message_delta') { stop = ev.delta.stop_reason; if (ev.usage) usage = ev.usage; }
      else if (ev.type === 'error') throw new Error('API 오류: ' + ((ev.error && ev.error.message) || '알 수 없음'));
    }
    function pump() {
      return reader.read().then(function (res) {
        if (res.value) buf += dec.decode(res.value, { stream: true });
        var parts = buf.split('\n\n'); buf = parts.pop();
        parts.forEach(function (p) { var d = p.split('\n').filter(function (l) { return l.indexOf('data:') === 0; }).map(function (l) { return l.slice(5).trim(); }).join(''); if (d) handle(JSON.parse(d)); });
        if (res.done) return { text: text, stop: stop, usage: usage };
        return pump();
      });
    }
    return pump().then(function (o) {
      if (o.stop === 'refusal') throw new Error('Claude 가 이 요청을 거절했습니다(안전 정책). 자료 구성을 바꿔 다시 시도해 주세요.');
      if (o.stop === 'max_tokens') throw new Error('응답이 너무 길어 중간에 끊겼습니다. 자료를 나누어 다시 시도해 주세요.');
      try { return JSON.parse(o.text); } catch (e) { throw new Error('응답을 JSON 으로 읽지 못했습니다'); }
    });
  }
  function pool(tasks, n) {
    var i = 0, out = [];
    function next() { if (i >= tasks.length) return Promise.resolve(); var k = i++; return tasks[k]().then(function (v) { out[k] = v; return next(); }); }
    var runners = []; for (var j = 0; j < Math.min(n, tasks.length); j++) runners.push(next());
    return Promise.all(runners).then(function () { return out; });
  }

  // ---------- 실행 ----------
  function ready() {
    var pending = [], files = allFiles();
    BOXES.forEach(function (b) { FILES[b.id].forEach(function (f) { if (!f.data && !f.err) pending.push(f.name); }); });
    if (pending.length) { alert('아직 읽는 중인 파일이 있습니다: ' + pending.join(', ')); return null; }
    if (!FILES.complaint.some(function (f) { return f.data; }) && !FILES.qa.some(function (f) { return f.data; })) { alert('신고서나 문답서를 하나 이상 올려 주세요.'); return null; }
    return files;
  }
  $('rpRun').addEventListener('click', function () {
    if (BUSY) return;
    var files = ready(); if (!files) return;
    var key = $('rpKey').value.trim(); if (!key) { alert('Anthropic API 키를 넣어 주세요.'); return; }
    try { if ($('rpKeep').checked) localStorage.setItem(KEY_STORE, key); else localStorage.removeItem(KEY_STORE); } catch (e) { }
    var model = $('rpModel').value, meta = metaInput();
    BUSY = true; $('rpRun').disabled = true; $('rpLog').innerHTML = '';
    var t0 = Date.now();
    loadFixed().then(function () {
      var system = SYSTEM_HEAD + GUIDE, docs = docBlocks(files);
      log('자료 ' + files.length + '건을 보냈습니다. 1단계: 당사자·경위·신고 항목 정리 중…');
      var l1 = log('');
      return callClaude(key, model, system, docs.concat([{ type: 'text', text: overviewTask(meta, files) }]), OVERVIEW, function (n) { l1.textContent = '  받는 중 ' + n.toLocaleString() + '자'; })
        .then(function (ov) {
          l1.textContent = '  신고 항목 ' + ov.items.length + '개, 참고인 ' + ov.witnesses.length + '명, 입증자료 ' + ov.evidence.length + '건 정리됨';
          var nos = ov.items.map(function (it) { return it.no; }), groups = [];
          for (var i = 0; i < nos.length; i += 3) groups.push(nos.slice(i, i + 3));
          log('2단계: 항목별 진술 요지·사실관계 정리 중(' + groups.length + '묶음)…');
          var done = 0, l2 = log('');
          return pool(groups.map(function (g) {
            return function () {
              return callClaude(key, model, system, docs.concat([{ type: 'text', text: itemTask(ov, g) }]), ITEMS, null).then(function (res) {
                done++; l2.textContent = '  ' + done + ' / ' + groups.length + ' 묶음 완료 (행위 ' + g.join(', ') + ')';
                return res.items;
              });
            };
          }), 2).then(function (parts) { return merge(meta, ov, [].concat.apply([], parts)); });
        });
    }).then(function (R) {
      log('완료 (' + Math.round((Date.now() - t0) / 1000) + '초). 아래에서 내려받으세요.', 'rp-ok');
      show(R);
    }).catch(function (e) {
      log('중단: ' + (e.message || e), 'rp-err');
      if (/Failed to fetch|NetworkError/i.test(String(e.message))) log('네트워크 오류입니다. 인터넷 연결과 API 키를 확인해 주세요.', 'rp-err');
    }).then(function () { BUSY = false; $('rpRun').disabled = false; });
  });

  $('rpFree').addEventListener('click', function () {
    var files = ready(); if (!files) return;
    var tf = files.filter(function (f) { return f.data.kind === 'text'; }).map(function (f) { return { no: f.no, box: f.box, role: f.role, name: f.name, text: f.data.text }; });
    var skipped = files.filter(function (f) { return f.data.kind !== 'text'; });
    $('rpLog').innerHTML = '';
    var R = normalize(window.NLRC_RULES.draft(tf, metaInput()));
    if (skipped.length) R.checks.unshift('PDF·그림 자료는 글자를 읽지 못해 목록에만 넣었습니다: ' + skipped.map(function (f) { return f.name; }).join(', '));
    skipped.forEach(function (f) { R.evidence.push({ no: R.evidence.length + 1, title: f.name.replace(/\.[^.]+$/, '') }); });
    log('정리 완료: 신고 항목 ' + R.items.length + '개, 참고인 ' + (R.witnesses || []).length + '명, 입증자료 ' + R.evidence.length + '건', 'rp-ok');
    loadFixed().catch(function () { }).then(function () { show(R); });
  });

  function merge(meta, ov, itemParts) {
    var by = {}; itemParts.forEach(function (x) { if (x) by[x.no] = x; });
    return normalize({
      meta: { caseName: meta.caseName || ov.meta.caseName, company: meta.company || ov.meta.company, org: meta.org, investigators: meta.org && meta.investigators ? meta.org + ' ' + meta.investigators : (meta.investigators || meta.org), reportDate: meta.reportDate, channel: meta.channel },
      complainant: ov.complainant, respondent: ov.respondent, intake: ov.intake, investigation: ov.investigation,
      witnesses: ov.witnesses, categories: ov.categories, evidence: ov.evidence, checks: ov.checks,
      items: ov.items.map(function (it) { var d = by[it.no] || {}; return Object.assign({}, d, { no: it.no, title: it.title }); })
    });
  }
  function normalize(R) {
    R.meta = R.meta || {}; R.items = (R.items || []).map(normalizeItem);
    R.evidence = R.evidence || []; R.categories = R.categories || []; R.checks = R.checks || [];
    R.complainant = R.complainant || {}; R.respondent = R.respondent || {}; R.investigation = R.investigation || {};
    return R;
  }

  // ---------- API 키 없이 ----------
  $('rpCopy').addEventListener('click', function () {
    var files = ready(); if (!files) return;
    var meta = metaInput();
    loadFixed().then(function () {
      var texts = files.filter(function (f) { return f.data.kind === 'text'; }), atts = files.filter(function (f) { return f.data.kind !== 'text'; });
      var prompt = SYSTEM_HEAD + GUIDE + '\n\n=== 자료 ===\n' +
        texts.map(function (f) { return '<자료 번호="' + f.no + '">\n[' + fileHead(f) + ']\n' + f.data.text + '\n</자료>'; }).join('\n\n') +
        (atts.length ? '\n\n(다음 자료는 이 대화에 파일로 첨부함: ' + atts.map(fileHead).join(' / ') + ')' : '') +
        '\n\n=== 작업 ===\n' + overviewTask(meta, files) + '\n그리고 items 의 각 행위마다 complainant, respondent, witnesses, factOpinion, evidence, qa 도 함께 작성하십시오(지침 3-6, 3-7).\n' +
        '\n=== 응답 형식 ===\n아래 JSON 스키마에 맞는 JSON 하나만 출력하십시오(설명 문장 없이).\n' + JSON.stringify(FULL);
      var done = function () { $('rpCopyMsg').textContent = '복사했습니다(' + prompt.length.toLocaleString() + '자).' + (atts.length ? ' PDF·그림 ' + atts.length + '건은 대화창에 직접 첨부하세요.' : ''); };
      if (navigator.clipboard) navigator.clipboard.writeText(prompt).then(done, function () { fallbackCopy(prompt); done(); });
      else { fallbackCopy(prompt); done(); }
    }).catch(function (e) { alert('작성지침을 받지 못했습니다: ' + e.message); });
  });
  function fallbackCopy(t) { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) { } ta.remove(); }
  function parseLoose(t) {
    t = t.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    return JSON.parse(a >= 0 ? t.slice(a, b + 1) : t);
  }
  $('rpUsePaste').addEventListener('click', function () {
    var ov; try { ov = parseLoose($('rpPaste').value); } catch (e) { alert('JSON 으로 읽지 못했습니다. Claude 응답의 JSON 부분 전체를 붙여 넣어 주세요.'); return; }
    var meta = metaInput(); ov.meta = ov.meta || {}; ov.complainant = ov.complainant || {}; ov.respondent = ov.respondent || {};
    loadFixed().then(function () { show(merge(meta, Object.assign({ items: [] }, ov), ov.items || [])); }).catch(function (e) { alert(e.message); });
  });

  // ---------- 결과: 고치고 복사하기 ----------
  // 칸 글 ↔ 자료: 문단 목록은 한 줄에 한 문단, 참고인은 [참고인1(이름)] 줄 아래 문단, 문답은 '문 :'/'답 :' 줄.
  var IO = {
    line: { out: function (v) { return v || ''; }, in: function (t) { return t; } },
    paras: { out: function (v) { return (v || []).join('\n'); }, in: function (t) { return t.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); } },
    nums: { out: function (v) { return (v || []).join(', '); }, in: function (t) { return (t.match(/\d+/g) || []).map(Number); } },
    wit: {
      out: function (v) { return (v || []).map(function (x) { return '[' + x.label + ']\n' + (x.paras || []).join('\n'); }).join('\n'); },
      in: function (t) { var out = [], cur = null; t.split('\n').forEach(function (l) { var m = /^\s*\[(.+)\]\s*$/.exec(l); if (m) { cur = { label: m[1], paras: [] }; out.push(cur); } else if (l.trim()) { if (!cur) { cur = { label: '참고인', paras: [] }; out.push(cur); } cur.paras.push(l.trim()); } }); return out; }
    },
    qa: {
      out: function (v) { return (v || []).map(function (p) { return '문 : ' + p.q + '\n답 : ' + p.a; }).join('\n'); },
      in: function (t) { return window.NLRC_RULES.parseQA(t); }
    },
    wqa: {
      out: function (v) { return (v || []).map(function (x) { return '[' + x.label + ']\n' + IO.qa.out(x.qa); }).join('\n'); },
      in: function (t) { var out = []; t.split(/\n(?=\s*\[[^\]]+\]\s*\n)/).forEach(function (blk) { var m = /^\s*\[([^\]]+)\]\s*\n?([\s\S]*)$/.exec(blk); if (m) out.push({ label: m[1], qa: window.NLRC_RULES.parseQA(m[2]) }); }); return out; }
    },
    log: {
      out: function (v) { return (v || []).map(function (r) { return [r.date, r.person, r.method, r.note].join(' | '); }).join('\n'); },
      in: function (t) { return t.split('\n').filter(function (l) { return l.trim(); }).map(function (l) { var c = l.split('|').map(function (x) { return x.trim(); }); return { date: c[0] || '', person: c[1] || '', method: c[2] || '', note: c[3] || '' }; }); }
    },
    ev: {
      out: function (v) { return (v || []).map(function (e) { return e.no + '. ' + e.title; }).join('\n'); },
      in: function (t) { var n = 0; return t.split('\n').filter(function (l) { return l.trim(); }).map(function (l) { n++; var m = /^\s*(\d+)\s*[.)]\s*(.*)$/.exec(l); return m ? { no: +m[1], title: m[2] } : { no: n, title: l.trim() }; }); }
    },
    cats: {
      out: function (v) { return (v || []).map(function (c) { return c.name + ': ' + (c.items || []).join(', '); }).join('\n'); },
      in: function (t) { return t.split('\n').filter(function (l) { return l.indexOf(':') > 0; }).map(function (l) { var i = l.lastIndexOf(':'); return { name: l.slice(0, i).trim(), items: (l.slice(i + 1).match(/\d+/g) || []).map(Number) }; }); }
    }
  };
  function getP(o, path) { return path.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function setP(o, path, v) { var ks = path.split('.'), last = ks.pop(); var t = ks.reduce(function (a, k) { return a[k]; }, o); t[last] = v; }
  function box(label, path, type, rows, extra) {
    var v = IO[type].out(getP(RESULT, path));
    var input = type === 'line' || type === 'nums' ? '<input type="text" data-p="' + path + '" data-t="' + type + '" value="' + esc(v) + '">' :
      '<textarea data-p="' + path + '" data-t="' + type + '" rows="' + (rows || Math.min(14, Math.max(3, v.split('\n').length + 1))) + '">' + esc(v) + '</textarea>';
    return '<div class="rp-ed"><div class="rp-edh"><b>' + label + '</b>' + (extra || '') + '<button type="button" class="rp-cp" data-cp="' + path + '">복사</button></div>' + input + '</div>';
  }
  function show(R) {
    RESULT = R; $('rpOut').style.display = 'block';
    var h = '';
    if (R.checks && R.checks.length) h += '<div class="rp-chk-list"><b>확인할 점</b><ul>' + R.checks.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>';
    h += '<h4 class="rp-eh">표지·머리말</h4><div class="rp-grid">' + box('사건명', 'meta.caseName', 'line') + box('보고일', 'meta.reportDate', 'line') + box('조사기관', 'meta.org', 'line') + box('조사자(머리말)', 'meta.investigators', 'line') + '</div>';
    h += '<h4 class="rp-eh">Ⅰ-1. 신고인, 피신고인의 인적사항 및 당사자 관계</h4><div class="rp-grid">' + box('신고인 성명', 'complainant.name', 'line') + box('피신고인 성명', 'respondent.name', 'line') + '</div>' +
      box('(1) 신고인', 'complainant.profile', 'line', 3).replace('<input', '<textarea rows="3"').replace(/ value="([^"]*)">/, '>$1</textarea>') +
      box('(2) 피신고인', 'respondent.profile', 'line', 3).replace('<input', '<textarea rows="3"').replace(/ value="([^"]*)">/, '>$1</textarea>');
    h += '<h4 class="rp-eh">Ⅰ-2. 사건의 경위</h4>' + box('(1) 사건의 접수 경위', 'intake', 'line').replace('<input', '<textarea rows="3"').replace(/ value="([^"]*)">/, '>$1</textarea>') +
      '<div class="rp-grid">' + box('조사 기간', 'investigation.period', 'line') + box('조사자', 'investigation.investigator', 'line') + box('조사대상자', 'investigation.subjects', 'line') + '</div>' +
      box('조사 경과(일시 | 조사대상자 | 방식 | 비고)', 'investigation.log', 'log');
    h += '<h4 class="rp-eh">신고 항목·유형·입증자료</h4>' +
      '<div class="rp-ed"><div class="rp-edh"><b>신고 항목(한 줄에 하나, 순서대로 ①②③…)</b><button type="button" id="rpApplyItems">항목 목록 반영</button><button type="button" class="rp-cp" data-cp="__titles">복사</button></div><textarea id="rpTitles" rows="' + Math.min(14, R.items.length + 2) + '">' + esc(R.items.map(function (it) { return it.title; }).join('\n')) + '</textarea></div>' +
      box('Ⅱ-3. 유형 분류(유형명: 항목번호, …) — 비우면 분류 없이 나열', 'categories', 'cats', 4) +
      box('입증자료 목록(번호. 이름)', 'evidence', 'ev');
    h += '<h4 class="rp-eh">Ⅲ. 항목별 사실관계 조사내용 및 의견</h4><div class="rp-note">(2) 직장 내 괴롭힘 여부에 대한 판단, 관련 판례, Ⅳ. 종합 의견 및 후속조치(안)은 공란으로 나갑니다.</div>';
    R.items.forEach(function (it, i) {
      var P = 'items.' + i + '.';
      h += '<details class="rp-item"' + (i === 0 ? ' open' : '') + '><summary>' + DOCX.circ(it.no) + ' ' + esc(it.title) + ' <span class="rp-sub">문답 ' + (it.qa.complainant.length + it.qa.respondent.length + it.qa.witnesses.reduce(function (s, x) { return s + (x.qa || []).length; }, 0)) + '건 배정</span></summary>' +
        box('신고인 진술 요약', P + 'complainant', 'paras') + box('피신고인 진술 요약', P + 'respondent', 'paras') +
        box('참고인 진술 요약([참고인N(이름)] 줄 아래에 문단)', P + 'witnesses', 'wit') + box('사실관계 조사 의견', P + 'factOpinion', 'paras') +
        box('입증 자료 번호', P + 'evidence', 'nums') +
        '<details class="rp-qa"><summary>별첨: 주요 진술(문답 원문)</summary>' + box('신고인', P + 'qa.complainant', 'qa') + box('피신고인', P + 'qa.respondent', 'qa') + box('참고인([참고인N(이름)] 줄 아래 문답)', P + 'qa.witnesses', 'wqa') + '</details></details>';
    });
    $('rpPreview').innerHTML = h;
    $('rpOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('rpPreview').addEventListener('input', function (e) {
    var t = e.target; if (!t.dataset.p) return;
    setP(RESULT, t.dataset.p, IO[t.dataset.t].in(t.value));
  });
  function copyText(txt, btn, label) {
    var done = function () { if (btn) { var o = label || btn.textContent; btn.textContent = '복사했습니다'; setTimeout(function () { btn.textContent = o; }, 1500); } };
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, function () { fallbackCopy(txt); done(); }); else { fallbackCopy(txt); done(); }
  }
  $('rpPreview').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.id === 'rpApplyItems') {
      var titles = $('rpTitles').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      RESULT.items = titles.map(function (t, i) {
        var old = RESULT.items[i] || {};
        return normalizeItem(Object.assign({}, old, { no: i + 1, title: t }));
      });
      var y = window.scrollY; show(RESULT); window.scrollTo(0, y); return;
    }
    if (b.dataset.cp === '__titles') { copyText(RESULT.items.map(function (it) { return DOCX.circ(it.no) + ' ' + it.title; }).join('\n'), b, '복사'); return; }
    if (b.dataset.cp) { var el = b.closest('.rp-ed').querySelector('textarea,input'); copyText(el.value, b, '복사'); }
  });
  function normalizeItem(it) {
    it.complainant = it.complainant || []; it.respondent = it.respondent || []; it.witnesses = it.witnesses || []; it.factOpinion = it.factOpinion || []; it.evidence = it.evidence || [];
    it.qa = it.qa || {}; it.qa.complainant = it.qa.complainant || []; it.qa.respondent = it.qa.respondent || []; it.qa.witnesses = it.qa.witnesses || [];
    return it;
  }
  $('rpCopyAll').addEventListener('click', function () {
    if (!RESULT) return; var b = this;
    loadFixed().then(function () { var t = DOCX.plainText(RESULT, LAW); copyText(t, b, '보고서 전체 글 복사'); $('rpAllMsg').textContent = t.length.toLocaleString() + '자'; })
      .catch(function (e) { alert(e.message); });
  });
  function download(name, data, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function fname(ext) { var n = (RESULT.meta.caseName || '직장 내 괴롭힘') + ' 조사보고서(초안)_' + (RESULT.meta.reportDate || '').replace(/[.\s]+/g, '').slice(0, 8); return n.replace(/[\\/:*?"<>|]/g, '_') + ext; }
  $('rpDocx').addEventListener('click', function () {
    if (!RESULT) return;
    loadFixed().then(function () { download(fname('.docx'), DOCX.makeDocx(RESULT, LAW), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); })
      .catch(function (e) { alert('근로기준법·매뉴얼 자료를 받지 못했습니다: ' + e.message); });
  });
  $('rpSaveJson').addEventListener('click', function () { if (RESULT) download(fname('.json'), JSON.stringify(RESULT, null, 1), 'application/json'); });
  $('rpLoadJson').addEventListener('click', function () { $('rpJsonIn').click(); });
  $('rpJsonIn').addEventListener('change', function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    f.text().then(function (t) { show(normalize(JSON.parse(t))); }).catch(function () { alert('작업 자료(JSON)를 읽지 못했습니다.'); });
  });

  // ---------- 시험판 잠금 ----------
  // 화면을 가리는 용도입니다(코드는 공개). 비밀번호는 PBKDF2(SHA-256) 값만 둡니다. 잠금을 풀려면 GATE 를 false 로 바꿉니다.
  // 비밀번호를 바꾸려면: node -e 'console.log(require("crypto").pbkdf2Sync("새비밀번호","nlrc-report-v1",150000,32,"sha256").toString("hex"))'
  var GATE = true, GATE_HASH = '700f18be94833defa6ae6e7d80ab3cb8f734ad5ba165c6bcc5ce362f5102c8f3', GATE_KEY = 'nlrc-report-open';
  function openBody() { $('rpGate').style.display = 'none'; $('rpBody').style.display = ''; }
  function gateOk() { try { return sessionStorage.getItem(GATE_KEY) === GATE_HASH; } catch (e) { return false; } }
  if (!GATE || gateOk()) openBody();
  $('rpGateForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = $('rpGatePw').value; if (!pw) return;
    var enc = new TextEncoder(); $('rpGateMsg').textContent = '확인 중입니다'; $('rpGateBtn').disabled = true;
    crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('nlrc-report-v1'), iterations: 150000 }, k, 256);
    }).then(function (b) {
      var h = Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      if (h === GATE_HASH) { try { sessionStorage.setItem(GATE_KEY, h); } catch (er) { } $('rpGateMsg').textContent = ''; openBody(); }
      else $('rpGateMsg').textContent = '비밀번호가 맞지 않습니다';
    }).catch(function () { $('rpGateMsg').textContent = '확인하지 못했습니다'; }).then(function () { $('rpGateBtn').disabled = false; });
  });

  window.NLRC_REPORT = {
    show: function (on) { w.style.display = on ? 'block' : 'none'; if (on && !shown) { shown = true; loadFixed().catch(function () { }); } }
  };
})();
