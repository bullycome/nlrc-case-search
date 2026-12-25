// 이용자가 적은 추가 지침을 취업규칙과 대조합니다(rules.js 가 부름). AI를 쓰지 않습니다.
// 지침 한 줄마다 주제어로 관련 조항을 찾고, 핵심어와 숫자(65세, 3개월 이내 등)가 있는지 봅니다. 뜻을 해석하지는 않습니다.
(function (root) {
  'use strict';
  var node = typeof module === 'object' && module.exports;
  var CHK = node ? require('./rules-check.js') : root.NLRC_RULES_CHECK, DRAFT = node ? require('./rules-draft.js') : root.NLRC_RULES_DRAFT;
  var MAX = 60;
  // 같은 뜻으로 보는 말
  var SAME = [['연차유급휴가', '연차휴가', '연차'], ['감급', '감봉'], ['배우자출산전후휴가', '배우자출산휴가'], ['시말서', '경위서'], ['수습기간', '수습', '시용'], ['경조휴가', '경조사휴가', '경조사'], ['겸업', '겸직'], ['재택근무', '원격근무'], ['상여금', '상여'], ['사직', '의원면직'], ['정년', '정년퇴직'], ['퇴직금', '퇴직급여']];
  var STOP = /^(?:회사|사원|직원|근로자|종업원|임직원|규정|조항|조문|내용|문구|사항|경우|기간|기준|반드시|명시|기재|포함|추가|신설|반영|확인|검토|작성|설정|이상|이하|이내|초과|미만|최소|최대|최소한|관한|관련|대한|대하여|대해|따라|따른|위한|위하여|통해|통하여|또는|그리고|다만|모든|해당|별도|있는지|없는지|여부|삭제|폐지|제외|금지|취업규칙|우리|저희|당사|있도록|하도록|가능|가능한|필요|적용|실시|운영|부여|지급|사용|매년|매월|연간|월|연|까지|전까지|한도|단위|아니|나누어|내지|으로|에서|에게)$/;
  var VERB = /(?:다|다는|하여서|해서|어서|으면|것|요|줘|함|하여야|해야|하며|하고|하여|해서|되어|되는|하는|한|할|된|될|않는|않을|있는|있을|없는|없이|두지|하지|되지|않고|못|수|때|등)$/;
  var JOSA = /(?:으로서|으로써|으로|에서|에게|부터|까지|마다|이나|이며|은|는|이|가|을|를|의|에|로|와|과|도|만|나)$/;
  var UNIT = '세|개월|년|주일|주|일|시간|분|회|퍼센트|%|만\\s*원|원|명|배';

  function flat(s) { return String(s).replace(/[\sㆍ·・,()「」'"]/g, ''); }
  function forms(k) { var g = SAME.filter(function (x) { return x.indexOf(k) >= 0; })[0]; return g || [k]; }
  function has(t, k) { return forms(k).some(function (x) { return t.indexOf(x) >= 0; }); }
  // 숫자와 단위. 「100분의 50」은 50%, 1년은 12개월로 셉니다
  function nums(s) {
    var o = [], m, re = new RegExp('(\\d+)\\s*분의\\s*(\\d+)(?!\\s*(?:' + UNIT + '))\\s*(이상|이하|이내|미만|초과)?|(?:(\\d+)\\s*년\\s*)?(\\d[\\d,]*(?:\\.\\d+)?)\\s*(' + UNIT + ')(?:\\s*(?:간|분))?\\s*(이상|이하|이내|미만|초과|까지|한도)?', 'g');
    while ((m = re.exec(s))) {
      if (m[1]) { o.push({ v: +m[2] / +m[1] * 100, u: '%', raw: m[0].replace(/\s*(?:이상|이하|이내|미만|초과)?\s*$/, ''), at: m.index, b: m[3] || '' }); continue; }
      if (m[5] === '1' && !m[4] && /^(?:주|주일|일|년|개월|회)$/.test(m[6]) && /^\s*(?:에|당|평균|최대|마다)?\s*\d/.test(s.slice(re.lastIndex))) continue;    // 「1주 12시간」의 1주는 단위 기간
      var v = +m[5].replace(/,/g, ''), u = m[6].replace(/\s/g, '');
      if (m[4] && u !== '개월') { re.lastIndex = m.index + m[0].indexOf('년') + 1; o.push({ v: m[4] * 12, u: '개월', raw: m[4] + '년', at: m.index, b: '' }); continue; }
      if (m[4]) v += m[4] * 12;
      if (u === '퍼센트') u = '%'; if (u === '년') { v *= 12; u = '개월'; } if (u === '주일') u = '주'; if (u === '만원') { v *= 1e4; u = '원'; }
      o.push({ v: v, u: u, raw: m[0].replace(/\s*(?:이상|이하|이내|미만|초과|까지|한도)$/, '').trim(), at: m.index, b: m[7] || '' });
    }
    return o;
  }
  function fits(n, x) {     // 규칙의 숫자 n 이 지침의 숫자 x 에 맞는지
    if (n.u !== x.u) return false;
    return x.b === '이상' ? n.v >= x.v : x.b === '초과' ? n.v > x.v : x.b === '미만' ? n.v < x.v : x.b === '이하' || x.b === '이내' || x.b === '까지' || x.b === '한도' ? n.v <= x.v : n.v === x.v;
  }
  // 지침 한 줄에서 주제어(첫 구의 말)와 나머지 핵심어
  function read(s) {
    var topic = [], rest = [], open = true;
    (s.replace(/\d[\d,.]*\s*분의\s*\d+/g, ' ').replace(new RegExp('\\d[\\d,.]*\\s*(?:' + UNIT + ')?(?:간)?', 'g'), ' ').match(/[가-힣A-Za-z]+|,/g) || []).forEach(function (w) {
      if (w === ',') { if (topic.length) open = false; return; }
      var j = JOSA.exec(w), k = j && w.length - j[0].length >= 2 ? w.slice(0, -j[0].length) : w, cut = k !== w;
      if (k.length >= 2 && !STOP.test(k) && !STOP.test(w) && !(cut ? /(?:다|하여서|해서|어서|하는지|있는지)$/.test(k) : VERB.test(w))) { var L = open ? topic : rest; if (topic.concat(rest).indexOf(k) < 0) L.push(k); }
      if (cut && topic.length && !/^(?:의|와|과|나|이나)$/.test(j[0])) open = false;
    });
    return { topic: topic, rest: rest, nums: nums(s), drop: /(?:삭제|폐지|두지\s*(?:않|아니)|없앤|없애|규정하지\s*(?:않|아니))/.test(s) };
  }
  function split(text) {
    var o = [];
    String(text || '').normalize('NFC').split(/\r?\n/).forEach(function (l) {
      l.replace(/^\s*(?:[-*•ㆍ·○▪■]|\d{1,2}[.)](?!\d)|[①-⑳])\s*/, '').replace(/다\.\s+/g, '다.\n').split('\n').forEach(function (x) { x = x.replace(/\s+/g, ' ').trim(); if (x.length > 1) o.push(x); });
    });
    return o;
  }
  function find(R, q) {
    var best = null;
    if (!q.topic.length) return null;
    R.map.main.forEach(function (a) {
      var ti = flat(a.title), tx = flat(a.t);
      if (!q.topic.every(function (k) { return has(ti, k) || has(tx, k); })) return;
      var sc = 0;
      q.topic.forEach(function (k) { if (has(ti, k)) sc += 10 + 5 * k.length / Math.max(ti.length, k.length); else { sc += Math.min(4, tx.split(k).length - 1) * 0.5; if (k.length > 2 && ti.indexOf(k.slice(0, 2)) >= 0) sc += 5; } });
      q.rest.forEach(function (k) { if (has(ti, k)) sc += 3; else if (has(tx, k)) sc += 2; });
      q.nums.forEach(function (x) { var N = nums(a.t); if (N.some(function (n) { return n.u === x.u; })) sc += 1; if (N.some(function (n) { return fits(n, x) && n.v === x.v; })) sc += 2; });
      if (!best || sc > best.sc) best = { a: a, sc: sc };
    });
    return best && best.a;
  }
  // 지침대로 쓴 문구가 법정 기준에 어긋나는지 같은 기준으로 봅니다
  function law(title, t) {
    var pad = [1, 2, 3, 4, 5].map(function (n) { return '제' + n + '조(총칙) 정한다.\n'; }).join('');
    return CHK.review([pad + '제6조(' + title + ')\n' + t]).find.filter(function (f) { return f.a && f.a.no === 6 && f.lv === 'X'; });
  }
  function one(R, s) {
    var q = read(s), a = find(R, q), sent = /다\.?$/.test(s) && !q.drop && !/(?:규정|명시|기재|반영|포함|추가|신설|확인|검토)한다\.?$/.test(s), full = sent ? DRAFT.term(s.replace(/\.?$/, '.'), R.map.words) : '';
    var w = { g: 'mine', name: '', title: '', lines: [], finds: [], must: [], src: '', note: '', todo: [], head: '', org: [], own: { s: s, st: '', why: '' } }, o = w.own;
    if (!q.topic.length) { o.st = 'ask'; o.why = '지침에서 대조할 주제어를 찾지 못함. 「정년은 65세로 한다」와 같이 대상과 내용을 적을 것을 요함.'; return w; }
    var name = q.topic.join(' ');
    // 다른 조항에 주제어만 스친 것은 관련 조항으로 보지 않습니다
    if (a && !q.drop && q.rest.length && !q.topic.some(function (k) { return has(flat(a.title), k); }) && !q.rest.some(function (k) { return has(flat(a.t), k); })) a = null;
    if (!a) {
      if (q.drop) { o.st = 'ok'; o.why = '「' + name + '」에 관한 조항이 확인되지 아니하여 삭제할 대상이 없음.'; return w; }
      o.st = 'none'; o.why = '「' + name + '」에 관한 조항이 확인되지 아니함.';
      if (sent) { w.title = '제○조(' + name + ')'; w.lines = [{ m: '', o: '', t: full, add: true }]; w.finds = law(name, full); } else w.todo = [{ fix: '지침의 내용을 반영한 조항의 신설을 요함.' }];
      return w;
    }
    w.name = CHK.nameOf(a, R.map); w.title = w.name; w.head = a.head;
    w.org = a.segs.map(function (x) { return { t: x.raw, ho: !!(x.ho || x.mok) }; });
    if (R.mode === 'para') { var hit = a.segs.filter(function (x) { return q.topic.every(function (k) { return has(flat(x.t), k); }); }); w.org = (hit.length ? hit : a.segs.slice(0, 1)).map(function (x) { return { t: x.raw, ho: false }; }); w.name = w.title = '관련 문단'; w.head = ''; }
    if (q.drop) { o.st = 'diff'; o.why = '지침상 두지 아니하기로 한 사항에 관한 조항이 확인됨.'; w.todo = [{ fix: '해당 조항의 삭제 여부에 관한 확인을 요함.' }]; return w; }
    var all = flat(a.title + a.t), lack = q.rest.filter(function (k) { return !has(all, k); }), have = nums(a.t);
    var off = q.nums.filter(function (x) { return !have.some(function (n) { return fits(n, x); }); });
    if (!lack.length && !off.length) { if (sent) w.finds = law(a.title, full); o.st = 'ok'; o.why = (q.nums.length ? '지침의 핵심어와 숫자가' : '지침의 핵심어가') + ' 해당 조항에서 확인됨. 세부 내용이 지침과 일치하는지는 원문 확인을 요함.'; return w; }
    // 단위가 같은 숫자가 조항에 하나뿐이면 그 숫자만 바꿉니다
    var x = off[0], seg = null, was = null;
    if (off.length === 1 && !lack.length && R.mode !== 'para') {
      var c = a.segs.map(function (g) { return { g: g, n: nums(g.t).filter(function (n) { return n.u === x.u; }) }; }).filter(function (y) { return y.n.length; });
      if (c.length === 1 && c[0].n.length === 1) { seg = c[0].g; was = c[0].n[0]; }
    }
    var same = off.filter(function (y) { return have.some(function (n) { return n.u === y.u; }); });
    o.st = same.length ? 'diff' : 'part';
    o.why = [same.length ? '숫자가 지침과 일치하지 아니함(지침: ' + same.map(function (y) { return y.raw + (y.b ? ' ' + y.b : ''); }).join(', ') + (was ? ', 현행: ' + was.raw + (was.b ? ' ' + was.b : '') : '') + ').' : '',
      off.length > same.length ? '지침의 숫자(' + off.filter(function (y) { return same.indexOf(y) < 0; }).map(function (y) { return y.raw + (y.b ? ' ' + y.b : ''); }).join(', ') + ')가 확인되지 아니함.' : '',
      lack.length ? '지침의 핵심어(' + lack.join(', ') + ')가 해당 조항에서 확인되지 아니함.' : ''].filter(Boolean).join(' ');
    if (seg) {
      var end = was.at + was.raw.length, t = seg.t.slice(0, was.at) + x.raw + seg.t.slice(end);
      w.lines = a.segs.map(function (g) { return { m: g.mok ? g.mok + '.' : g.ho ? g.ho + '.' : g.h ? '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'.charAt(g.h - 1) : '', o: g.t, t: g === seg ? t : g.t }; });
      w.finds = law(a.title, t);
    } else w.todo = [{ fix: '지침의 내용(' + s.replace(/\.$/, '') + ')에 맞추어 해당 조항의 개정을 요함.' }];
    if (!seg && sent) w.finds = law(a.title, full);
    return w;
  }
  function build(text, R) { return split(text).slice(0, MAX).map(function (s) { return one(R, s); }); }
  var api = { build: build, read: read, MAX: MAX };
  if (node) module.exports = api; else root.NLRC_RULES_GUIDE = api;
})(this);
