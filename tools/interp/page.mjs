// 국가법령정보센터 본문 화면(해석·판례)을 글로 바꿉니다. fetch.mjs, cases.mjs 가 같이 씁니다.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', apos: "'",
  rarr: '→', larr: '←', uarr: '↑', darr: '↓', harr: '↔', rArr: '⇒', lArr: '⇐', hArr: '⇔', times: '×', divide: '÷', hellip: '…', sim: '∼', ndash: '–',
  mdash: '—', deg: '°', sup1: '¹', sup2: '²', sup3: '³', bull: '•', sdot: '⋅', Prime: '″', prime: '′', plusmn: '±', ge: '≥', le: '≤', ne: '≠', radic:
  '√', sect: '§', para: '¶', copy: '©', reg: '®', ordm: 'º', ordf: 'ª', ouml: 'ö', uml: '¨', thorn: 'þ', asymp: '≈', equiv: '≡', infin: '∞', sum: '∑',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', mu: 'μ', micro: 'µ', frac12: '½', frac14: '¼', frac34: '¾', laquo: '«', raquo: '»', sbquo: '‚',
  bdquo: '„', dagger: '†', permil: '‰', euro: '€', yen: '¥', cent: '¢', pound: '£', acute: '´', cedil: '¸', iexcl: '¡', shy: '', ensp: ' ', emsp: ' ',
  thinsp: ' ', zwnj: '', zwj: '', lrm: '', rlm: '', loz: '◊', spades: '♠', clubs: '♣', hearts: '♥', diams: '♦', there4: '∴', part: '∂', cap: '∩', cup:
  '∪', sub: '⊂', sup: '⊃', isin: '∈', forall: '∀', exist: '∃', empty: '∅', minus: '−', lowast: '∗', prop: '∝', ang: '∠', and: '∧', or: '∨', int: '∫',
  cong: '≅', omega: 'ω', Omega: 'Ω', pi: 'π', sigma: 'σ', tau: 'τ', phi: 'φ', theta: 'θ', lambda: 'λ' };
// 128~159 번 기호는 브라우저처럼 windows-1252 로 읽습니다(예: &#133; → …)
const chr = n => n > 127 && n < 160 ? new TextDecoder('windows-1252').decode(Uint8Array.of(n)) : String.fromCodePoint(n);
export const text = h => h.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
  .replace(/\s*\n\s*/g, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|h\d|li|table)>/gi, '\n').replace(/<\/t[dh]>\s*(?=<t[dh])/gi, ' | ')
  .replace(/<img\b[^>]*>/gi, '[그림]').replace(/<[^>]+>/g, '')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? chr(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m)
  .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
export const ymd = s => { const m = /(\d{4})\. ?(\d{1,2})\. ?(\d{1,2})/.exec(s || ''); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; };

// 본문 화면 하나 → { id, title, head, date, no, note, parts:[[머리, 글]…] }
export function parse(h, id) {
  const top = /<div id="conTop"[\s\S]*?<h2>([\s\S]*?)<\/h2>([\s\S]*?)<div id="conScroll"/.exec(h);
  if (!top) throw new Error('본문 없음 ' + id);
  const head = text(top[2]).replace(/^\[|\]$/g, '');
  let body = h.slice(top.index + top[0].length);
  const s = body.search(/<h4\b/), note = text((/<div class="cont_subtit">([\s\S]*?)<\/div>/.exec(body.slice(0, s)) || [])[1] || '');
  // 본문은 pgroup 안에 있고, 그 div 가 닫히는 데서 끝납니다
  const g = body.lastIndexOf('<div', s); let depth = 0, end = body.length;
  for (const m of body.slice(g).matchAll(/<(\/?)div\b[^>]*>/g)) { depth += m[1] ? -1 : 1; if (!depth) { end = g + m.index; break; } }
  body = body.slice(s, end);
  const parts = [...body.matchAll(/<h4\b[^>]*>([\s\S]*?)<\/h4>([\s\S]*?)(?=<h4\b|$)/g)].map(m => [text(m[1]).replace(/[【】]/g, ''), text(m[2])]).filter(p => p[1]);
  if (!parts.length) throw new Error('내용 없음 ' + id);
  return { id, title: text(top[1]), head, date: ymd(head), note, parts };
}
