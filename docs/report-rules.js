// 「괴롭힘 조사보고서 작성」 무료 방식: AI 없이 규칙만으로 업로드 자료에서 보고서 초안 자료를 뽑습니다.
// - 문답서: '문 :' / '답 :' 으로 시작하는 줄을 묶어 문답 쌍을 만듭니다.
// - 인적사항: '성명', '소속', '직위', '입사일', '조사일시' 같은 항목명 뒤(같은 줄 또는 다음 줄)의 값을 찾습니다.
// - 신고 항목: 신고서에서 ①, 1., 가., (1) 같은 번호로 시작하는 줄을 항목으로 봅니다.
// - 항목별 진술: 문답의 질문·답변 낱말이 신고 항목 제목과 많이 겹치는 항목에 문답을 배정하고,
//   답변의 말끝을 개조식(~습니다 → ~음, ~했습니다 → ~하였음)으로 바꿉니다. 요약은 하지 않으므로 조사자가 다듬어야 합니다.
// 찾지 못한 값은 [확인 필요: …] 로 남깁니다. Node 에서도 쓸 수 있도록 module.exports 로도 내보냅니다(시험용).
(function (root) {
  'use strict';
  // '으로/로' 고르기: 받침이 없거나 ㄹ 받침이면 '로'
  function ro(w) { w = String(w || ''); var c = w.charCodeAt(w.length - 1) - 0xAC00; if (c < 0 || c >= 11172) return w + '(으)로'; var j = c % 28; return w + (j === 0 || j === 8 ? '로' : '으로'); }

  var CIRC = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔㉕㉖㉗㉘㉙㉚㉛㉜㉝㉞㉟';

  // ---------- 말끝 바꾸기(개조식) ----------
  function jong(ch) { var c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c < 11172 ? c % 28 : -1; }
  function setJong(ch, j) { var c = ch.charCodeAt(0) - 0xAC00; return String.fromCharCode(0xAC00 + c - (c % 28) + j); }
  var ENDS = [
    [/하였습니다/g, '하였음'], [/했습니다/g, '하였음'], [/했었습니다/g, '하였음'], [/였습니다/g, '였음'], [/았습니다/g, '았음'], [/었습니다/g, '었음'],
    [/겠습니다/g, '겠음'], [/있습니다/g, '있음'], [/없습니다/g, '없음'], [/입니다/g, '임'], [/됩니다/g, '됨'], [/합니다/g, '함'], [/습니다/g, '음'],
    [/했어요/g, '하였음'], [/였어요/g, '였음'], [/있어요/g, '있음'], [/없어요/g, '없음'], [/이에요|예요/g, '임'], [/해요/g, '함']
  ];
  var PRON = [[/(^|[\s"'‘“(])저는/g, '$1본인은'], [/(^|[\s"'‘“(])저도/g, '$1본인도'], [/(^|[\s"'‘“(])제가/g, '$1본인이'], [/(^|[\s"'‘“(])저에게/g, '$1본인에게'], [/(^|[\s"'‘“(])저한테/g, '$1본인에게'], [/(^|[\s"'‘“(])저를/g, '$1본인을'], [/(^|[\s"'‘“(])저만/g, '$1본인만'], [/(^|[\s"'‘“(])저와/g, '$1본인과'], [/(^|[\s"'‘“(])저의/g, '$1본인의']];
  function toGaejo(s) {
    s = String(s || '');
    // 따옴표 안(직접 인용)은 바꾸지 않습니다.
    return s.split(/([“"‘'][^”"’']*[”"’'])/).map(function (part, i) {
      if (i % 2) return part;
      ENDS.forEach(function (r) { part = part.replace(r[0], r[1]); });
      part = part.replace(/([가-힣])니다/g, function (m, ch) { return jong(ch) === 17 ? setJong(ch, 16) : m; }); // 갑니다 → 감
      PRON.forEach(function (r) { part = part.replace(r[0], r[1]); });
      return part;
    }).join('').trim();
  }

  // ---------- 문답 ----------
  var Q_RE = /^\s*(?:문|질문|Q|問)\s*\d*\s*[:：.)\]]\s*/i, A_RE = /^\s*(?:답|답변|A|答)\s*\d*\s*[:：.)\]]\s*/i;
  function parseQA(text) {
    var out = [], cur = null, mode = '';
    String(text || '').split('\n').forEach(function (line) {
      if (Q_RE.test(line)) { cur = { q: line.replace(Q_RE, '').trim(), a: '' }; out.push(cur); mode = 'q'; return; }
      if (A_RE.test(line) && cur) { cur.a += (cur.a ? '\n' : '') + line.replace(A_RE, '').trim(); mode = 'a'; return; }
      if (!cur || !line.trim()) return;
      if (mode === 'q') cur.q += ' ' + line.trim(); else if (mode === 'a') cur.a += '\n' + line.trim();
    });
    return out.filter(function (p) { return p.q || p.a; });
  }

  // ---------- 항목명: 값 ----------
  function kv(text, labels) {
    var lines = String(text || '').split('\n').map(function (l) { return l.trim(); });
    for (var li = 0; li < labels.length; li++) {
      var lab = labels[li], re = new RegExp('^' + lab + '\\s*[:：]?\\s*(.*)$');
      for (var i = 0; i < Math.min(lines.length, 400); i++) {
        var m = re.exec(lines[i]); if (!m) continue;
        var v = m[1].trim() || (lines[i + 1] || '').trim();
        if (v && v.length <= 60 && !/^[:：]/.test(v)) return v.replace(/\s{2,}/g, ' ');
      }
    }
    return '';
  }
  function spaced(w) { return w.split('').join('\\s*'); }
  var L = {
    name: [spaced('성명'), '이\\s*름'], dept: [spaced('소속'), '부\\s*서(?:명)?', '소속\\s*부서'], pos: ['직\\s*위', '직\\s*급', '직\\s*책', '직위\\s*/\\s*직급'],
    join: ['입\\s*사\\s*일(?:자)?', '입사\\s*일시', '입\\s*사', '채용일'], type: ['고용\\s*형태', '근로\\s*형태', '채용\\s*구분'],
    date: ['조\\s*사\\s*일\\s*시', '조\\s*사\\s*일(?:자)?', '일\\s*시', '작\\s*성\\s*일(?:자)?'], filed: ['신고\\s*일(?:자)?', '접수\\s*일(?:자)?', '작\\s*성\\s*일(?:자)?', '제출\\s*일(?:자)?'],
    company: ['회\\s*사\\s*명', '사\\s*업\\s*장\\s*명', '법\\s*인\\s*명']
  };
  function info(text) {
    var o = {}; Object.keys(L).forEach(function (k) { o[k] = kv(text, L[k]); }); return o;
  }
  // 날짜 → { dot: '2026. 9. 17.', ko: '2026년 9월 17일', t }
  function date(s) {
    var m = /(20\d{2}|19\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/.exec(String(s || ''));
    if (!m) { m = /\b(\d{2})(\d{2})(\d{2})\b/.exec(String(s || '')); if (m) m = [m[0], '20' + m[1], m[2], m[3]]; }
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { dot: y + '. ' + mo + '. ' + d + '.', ko: y + '년 ' + mo + '월 ' + d + '일', t: Date.UTC(y, mo - 1, d) };
  }

  // ---------- 신고 항목 ----------
  var ENUMS = [
    { re: new RegExp('^\\s*([' + CIRC + '])\\s*(.+)$') },
    { re: /^\s*(\d{1,2})\s*[.)]\s+(.+)$/ },
    { re: /^\s*\((\d{1,2})\)\s*(.+)$/ },
    { re: /^\s*([가나다라마바사아자차카타파하])\s*[.)]\s+(.+)$/ }
  ];
  function complaintItems(text) {
    var lines = String(text || '').split('\n'), best = null;
    ENUMS.forEach(function (e) {
      var hits = [];
      lines.forEach(function (l) { var m = e.re.exec(l); if (m && m[2].trim().length >= 6) hits.push(m[2].trim()); });
      if (hits.length >= 2 && (!best || hits.length > best.length)) best = hits;
    });
    return (best || []).map(function (t) { return t.length > 160 ? t.slice(0, 157) + '…' : t; });
  }

  // ---------- 낱말 겹침으로 문답 배정 ----------
  var STOP = '신고인 피신고인 참고인 행위 하지 않은 않고 있는 있음 없는 귀하 귀하는 당시 관련 대해 대하여 내용 말씀 어떠한 어떻게 무엇 사실 있나요 있었나요 해주세요 주세요 구체적으로 경우 위해 통해 그리고 하는 했던 하였 이후 이전 정도 부분 생각 업무'.split(' ');
  var JOSA = /(으로부터|에게서|으로서|으로써|에서는|에게는|이라고|라고|에서|에게|으로|부터|까지|처럼|보다|하고|이나|이며|이고|와|과|은|는|이|가|을|를|의|에|로|도|만|께)$/;
  function words(s) {
    var seen = {}, out = [];
    (String(s || '').match(/[가-힣A-Za-z0-9]{2,}/g) || []).forEach(function (w) {
      w = w.replace(JOSA, ''); if (w.length < 2 || STOP.indexOf(w) >= 0 || seen[w]) return; seen[w] = 1; out.push(w);
    });
    return out;
  }
  function score(itemWords, text) {
    var n = 0;
    itemWords.forEach(function (w) {
      if (text.indexOf(w) >= 0) n += w.length >= 3 ? 2 : 1;
      else if (w.length >= 3 && /^[가-힣]{2}/.test(w) && text.indexOf(w.slice(0, 2)) >= 0) n += 1; // 제외한 ~ 제외되었다
    });
    return n;
  }
  function assign(items, pairs) {
    var iw = items.map(function (t) { return words(t); });
    var res = items.map(function () { return []; });
    pairs.forEach(function (p) {
      var qa = p.q + ' ' + p.a, best = -1, bs = 0;
      items.forEach(function (t, i) {
        var s = score(iw[i], qa);
        var no = i + 1;
        if (new RegExp('(^|[^0-9])' + no + '\\s*번|' + CIRC[i]).test(p.q)) s += 6;
        if (s > bs) { bs = s; best = i; }
      });
      if (best >= 0 && bs >= 2) res[best].push(p);
    });
    return res;
  }

  // ---------- 전체 초안 ----------
  // files: [{no, box:'신고서'|'문답서'|'기타 증거자료'|'기본정보', role:'자동'|'신고인'|'피신고인'|'참고인', name, text}]
  function draft(files, meta) {
    meta = meta || {};
    var NEED = function (w) { return '[확인 필요: ' + w + ']'; };
    var byBox = function (b) { return files.filter(function (f) { return f.box === b && f.text; }); };
    var complaints = byBox('신고서'), qas = byBox('문답서'), basics = byBox('기본정보'), evs = byBox('기타 증거자료');
    var allText = files.map(function (f) { return f.text || ''; }).join('\n');

    // 문답서 진술자 정하기
    var people = qas.map(function (f) {
      var role = f.role && f.role !== '자동' ? f.role : '';
      var head = (f.text || '').slice(0, 1500);
      if (!role) role = /피\s*신\s*고\s*인|행\s*위\s*자/.test(f.name) ? '피신고인' : /참\s*고\s*인/.test(f.name) ? '참고인' : /신\s*고\s*인|피\s*해\s*자/.test(f.name) ? '신고인' :
        /피신고인\s*문답|피신고인\s*조사/.test(head) ? '피신고인' : /참고인\s*문답|참고인\s*조사/.test(head) ? '참고인' : /신고인\s*문답|신고인\s*조사/.test(head) ? '신고인' : '참고인';
      var inf = info(f.text);
      return { file: f, role: role, info: inf, pairs: parseQA(f.text), date: date(inf.date) || date(head) };
    });
    var wi = 0;
    people.forEach(function (p) { if (p.role === '참고인') { wi++; p.label = '참고인' + wi + '(' + (p.info.name || NEED('성명')) + ')'; } });
    var comp = people.filter(function (p) { return p.role === '신고인'; })[0], resp = people.filter(function (p) { return p.role === '피신고인'; })[0];

    // 인적사항: 문답서 첫머리 → 기본정보 → 신고서 순으로 찾음
    var basicInfo = basics.map(function (f) { return { f: f, i: info(f.text) }; });
    function pick(person, roleWord) {
      var o = person ? Object.assign({}, person.info) : {};
      basicInfo.forEach(function (b) { if (o.name && b.i.name && b.i.name !== o.name) return; Object.keys(b.i).forEach(function (k) { if (!o[k] && b.i[k]) o[k] = b.i[k]; }); });
      if (!o.name) complaints.forEach(function (f) { if (o.name) return; var m = new RegExp(roleWord + '\\s*(?:성명)?\\s*[:：]\\s*([가-힣]{2,4})').exec(f.text); if (m) o.name = m[1]; });
      return o;
    }
    var ci = pick(comp, '(?<!피)신고인'), ri = pick(resp, '피신고인');
    var company = meta.company || kv(allText, L.company);
    var compName = company || NEED('회사명');
    function profile(i, who, josa) {
      var jd = date(i.join);
      return who + ' ' + (i.name || NEED('성명')) + '(이하 ‘' + who + '’이라 함)' + josa + ' ' + (jd ? jd.ko : NEED('입사일')) + ' ' +
        (who === '신고인' ? compName + '(이하 ‘회사’라 함)' : '회사') + '에 ' + (i.type ? ro(i.type) + ' ' : '') + '입사하였으며, ' +
        (i.dept || NEED('소속')) + '에서 ' + (i.pos ? ro(i.pos) + ' ' : '') + '근무하고 있음' +
        (who === '피신고인' ? '. 피신고인은 신고인과 ' + NEED('업무상 관계') + '의 관계임' : '');
    }

    // 신고 항목
    var titles = [];
    complaints.forEach(function (f) { titles = titles.concat(complaintItems(f.text)); });
    if (!titles.length) titles = [NEED('신고 항목 1 — 신고서에서 번호 붙은 항목을 찾지 못함')];

    // 입증자료: 신고서 → 기타 증거자료 → 기본정보 → 문답서(신고인, 피신고인, 참고인 순)
    var evidence = [], n = 0, stem = function (s) { return s.replace(/\.[^.]+$/, ''); };
    complaints.concat(evs, basics).forEach(function (f) { evidence.push({ no: ++n, title: stem(f.name), file: f.no }); });
    var order = { '신고인': 0, '피신고인': 1, '참고인': 2 };
    people.slice().sort(function (a, b) { return order[a.role] - order[b.role]; }).forEach(function (p) {
      evidence.push({ no: ++n, title: (p.role === '참고인' ? p.label.replace(/\(.*/, '') : p.role) + ' 문답서', file: p.file.no });
    });

    // 문답 배정
    var assigned = people.map(function (p) { return assign(titles, p.pairs); });
    var items = titles.map(function (t, i) {
      var get = function (role) { var out = []; people.forEach(function (p, k) { if (p.role === role) out = out.concat(assigned[k][i]); }); return out; };
      var cPairs = get('신고인'), rPairs = get('피신고인');
      var wit = people.map(function (p, k) { return p.role === '참고인' && assigned[k][i].length ? { label: p.label, pairs: assigned[k][i] } : null; }).filter(Boolean);
      var sum = function (pairs) { return pairs.map(function (p) { return toGaejo(p.a.replace(/\n+/g, ' ')); }).filter(Boolean); };
      var evNos = evidence.filter(function (e) { return /문답서$/.test(e.title) && people.some(function (p) { return p.file.no === e.file && (p.role === '신고인' && cPairs.length || p.role === '피신고인' && rPairs.length || p.role === '참고인' && wit.some(function (w) { return w.label === p.label; })); }); }).map(function (e) { return e.no; });
      return {
        no: i + 1, title: t,
        complainant: sum(cPairs), respondent: sum(rPairs),
        witnesses: wit.map(function (w) { return { label: w.label, paras: sum(w.pairs) }; }),
        factOpinion: [
          '신고인은 ' + NEED('신고인 진술 요지') + '라고 진술함.',
          '피신고인은 ' + NEED('피신고인 진술 요지') + '라고 진술함.'
        ].concat(wit.length ? [wit.map(function (w) { return w.label.replace(/\(.*/, ''); }).join('·') + '은 ' + NEED('참고인 진술 요지') + '라고 진술함.'] : [])
          .concat(['상기 진술을 종합하면, ' + NEED('당사자 진술이 일치하거나 자료로 확인되는 사실') + ' 사실은 확인됨.']),
        evidence: evNos,
        qa: { complainant: cPairs, respondent: rPairs, witnesses: wit.map(function (w) { return { label: w.label, qa: w.pairs }; }) }
      };
    });

    // 조사 경과
    var log = people.slice().sort(function (a, b) { return (a.date ? a.date.t : 9e15) - (b.date ? b.date.t : 9e15); }).map(function (p) {
      return { date: p.date ? p.date.dot : NEED('일시'), person: (p.info.name || NEED('성명')) + '(' + (p.role === '참고인' ? p.label.replace(/\(.*/, '') : p.role) + ')', method: '문답서', note: '' };
    });
    var ds = people.map(function (p) { return p.date; }).filter(Boolean).sort(function (a, b) { return a.t - b.t; });
    var filed = null; complaints.forEach(function (f) { if (!filed) filed = date(kv(f.text, L.filed)); });
    var orgTxt = meta.org || NEED('조사기관');

    var unassigned = people.reduce(function (s, p, k) { var used = assigned[k].reduce(function (a, x) { return a + x.length; }, 0); return s + (p.pairs.length - used); }, 0);
    var checks = [];
    if (!comp) checks.push('신고인 문답서를 찾지 못함(문답서 칸에서 진술자를 「신고인」으로 지정)');
    if (!resp) checks.push('피신고인 문답서를 찾지 못함(문답서 칸에서 진술자를 「피신고인」으로 지정)');
    people.forEach(function (p) { if (!p.pairs.length) checks.push(p.file.name + ': ‘문 :’ / ‘답 :’ 형식의 문답을 찾지 못함'); });
    if (unassigned) checks.push('어느 신고 항목에도 배정되지 않은 문답 ' + unassigned + '건(인적사항·일반 질문 포함). 필요하면 직접 옮기세요');
    checks.push('진술 요약은 답변 원문의 말끝만 개조식으로 바꾼 것입니다. 요약·정리는 조사자가 해야 합니다');

    return {
      meta: { caseName: meta.caseName || '직장 내 괴롭힘 신고 사건', company: company, org: meta.org || '', investigators: meta.org && meta.investigators ? meta.org + ' ' + meta.investigators : (meta.investigators || meta.org || ''), reportDate: meta.reportDate || '', channel: meta.channel || '' },
      complainant: { name: ci.name || NEED('신고인 성명'), profile: profile(ci, '신고인', '은') },
      respondent: { name: ri.name || NEED('피신고인 성명'), profile: profile(ri, '피신고인', '는') },
      intake: (filed ? filed.ko + ' 경' : NEED('신고일')) + ' 신고인은 피신고인의 행위에 대하여 ' + (meta.channel ? ro(meta.channel) : NEED('신고 경로') + '(으)로') + ' 신고하였고, 이에 회사는 사실관계 파악을 위하여 ' + orgTxt + '에 조사를 의뢰하였음',
      investigation: {
        period: ds.length ? ds[0].ko + ' ~ ' + ds[ds.length - 1].ko : NEED('조사 기간'),
        investigator: '외부전문가 (' + orgTxt + ' 공인노무사 ' + (meta.investigators ? (meta.investigators.split(/[,，、]/).length + '명') : NEED('인원')) + ')',
        subjects: ['신고인', '피신고인'].concat(wi ? ['참고인1' + (wi > 1 ? '~' + wi : '')] : []).join(', '),
        log: log
      },
      witnesses: people.filter(function (p) { return p.role === '참고인'; }).map(function (p) { return { label: p.label }; }),
      categories: [], evidence: evidence.map(function (e) { return { no: e.no, title: e.title }; }), items: items, checks: checks
    };
  }

  var api = { draft: draft, parseQA: parseQA, toGaejo: toGaejo, complaintItems: complaintItems, info: info, date: date, assign: assign };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NLRC_RULES = api;
})(typeof window !== 'undefined' ? window : globalThis);
