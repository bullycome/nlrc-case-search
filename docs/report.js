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
    '<div class="rp-tabs"><button type="button" class="on" data-m="api">Anthropic API 키로 바로 만들기</button><button type="button" data-m="manual">API 키 없이(Claude 대화창 이용)</button></div>' +
    '<div id="rpModeApi"><div class="rp-form">' +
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

    '<div class="lw-card" id="rpOut" style="display:none"><h3 class="rp-h">4. 결과</h3>' +
    '<div class="rp-btns"><button type="button" class="primary" id="rpDocx">워드 파일(.docx) 내려받기</button><button type="button" id="rpSaveJson">작업 자료(JSON) 저장</button></div>' +
    '<div class="rp-note">워드에서 열 때 「필드를 업데이트할까요?」라고 물으면 「예」를 누르면 목차 쪽번호가 채워집니다(또는 목차를 누르고 F9). 한글에서는 워드 파일 불러오기로 열 수 있습니다. 내용은 반드시 원자료와 대조해 확인하세요.</div>' +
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
    R.meta = R.meta || {}; R.items = (R.items || []).map(function (it) {
      it.complainant = it.complainant || []; it.respondent = it.respondent || []; it.witnesses = it.witnesses || []; it.factOpinion = it.factOpinion || []; it.evidence = it.evidence || [];
      it.qa = it.qa || {}; it.qa.complainant = it.qa.complainant || []; it.qa.respondent = it.qa.respondent || []; it.qa.witnesses = it.qa.witnesses || [];
      return it;
    });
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

  // ---------- 결과 ----------
  function show(R) {
    RESULT = R; $('rpOut').style.display = 'block';
    var h = '<div class="rp-pv">';
    if (R.checks && R.checks.length) h += '<div class="rp-chk-list"><b>확인 필요 사항</b><ul>' + R.checks.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>';
    h += '<p><b>사건명</b> ' + esc(R.meta.caseName) + ' · <b>신고인</b> ' + esc(R.complainant.name) + ' · <b>피신고인</b> ' + esc(R.respondent.name) + ' · <b>참고인</b> ' + esc((R.witnesses || []).map(function (x) { return x.label; }).join(', ')) + '</p>';
    h += '<h4>Ⅰ-1. 인적사항 및 당사자 관계</h4><p>' + esc(R.complainant.profile) + '</p><p>' + esc(R.respondent.profile) + '</p>';
    h += '<h4>Ⅰ-2. 접수 경위</h4><p>' + esc(R.intake) + '</p>';
    h += '<h4>신고 항목 ' + R.items.length + '개</h4>';
    R.items.forEach(function (it) {
      h += '<details><summary>' + DOCX.circ(it.no) + ' ' + esc(it.title) + '</summary>' +
        sec('신고인 진술 요약', it.complainant) + sec('피신고인 진술 요약', it.respondent) +
        it.witnesses.map(function (x) { return sec(x.label, x.paras); }).join('') + sec('사실관계 조사 의견', it.factOpinion) +
        '<div class="rp-ev">입증자료: ' + esc(it.evidence.join(', ') || '없음') + ' · 별첨 문답 ' + (it.qa.complainant.length + it.qa.respondent.length + it.qa.witnesses.reduce(function (s, x) { return s + (x.qa || []).length; }, 0)) + '건</div></details>';
    });
    h += '<h4>입증자료 ' + R.evidence.length + '건</h4><ol class="rp-evl">' + R.evidence.map(function (e) { return '<li value="' + e.no + '">' + esc(e.title) + '</li>'; }).join('') + '</ol></div>';
    $('rpPreview').innerHTML = h;
    $('rpOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
    function sec(t, list) { return '<div class="rp-sec"><b>' + esc(t) + '</b>' + (list || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>'; }
  }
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
