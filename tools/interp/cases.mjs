// 판례·결정례 원문(HTML)을 모아 docs/prec/ 를 만듭니다. 화면은 docs/prec.js.
//   node tools/interp/cases.mjs <원문 폴더> [docs 폴더]
// 원문 폴더(노무사님 컴퓨터에서 받아 묶은 것을 푼 모양)
//   law/<판례번호>.html      국가법령정보센터 판례    law_ids.tsv    번호 <탭> 참조법령들(쉼표)
//   sanjae/<id>.html         근로복지공단 산재판례(id 는 사건번호_법원)    sanjae_ids.tsv id <탭> 유형들(|) <탭> 선고일 <탭> 심급 <탭> 사건명
//   inkwon/<결정번호>.html   국가인권위원회 결정례(진정사건인 진정·진인·진차·진기·진재만 씁니다)
// 묶음: p 노동 판례(산재보험법만 걸린 것 제외), s 산재판례(산재보험법 판례 + 공단 산재판례), h 인권위 진정사례
// 나오는 것(묶음마다): index.gz(목록·요지), t/<n>.gz(전문 25건씩), w/<n>.gz(본문 두 글자 색인), 그리고 docs/prec/status.json
// 순서는 한 번 정하면 바꾸지 않고 새 것은 뒤에 붙입니다(전문 파일이 매번 바뀌지 않게). 원문 글은 고치지 않습니다.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parse, text, ymd } from './page.mjs';
import { addCount, recent } from './count.mjs';

const [work, docs = 'docs'] = process.argv.slice(2);
if (!work) { console.error('쓰는 법: node tools/interp/cases.mjs <원문 폴더> [docs]'); process.exit(1); }
const PER = 25, FILES = 256, SUM = 700, gz = o => zlib.gzipSync(typeof o === 'string' ? o : Buffer.isBuffer(o) ? o : JSON.stringify(o), { level: 9 });
const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00';
const files = d => fs.existsSync(path.join(work, d)) ? fs.readdirSync(path.join(work, d)).filter(f => /\.html(\.gz)?$/.test(f) && !f.startsWith('._')).sort() : [];
const read = (d, f) => { const b = fs.readFileSync(path.join(work, d, f)); return (f.endsWith('.gz') ? zlib.gunzipSync(b) : b).toString('utf8'); };
const tsv = f => fs.existsSync(path.join(work, f)) ? new Map(fs.readFileSync(path.join(work, f), 'utf8').normalize('NFC').split('\n').filter(Boolean).map(l => l.split('\t')).map(c => [c[0], c.slice(1)])) : new Map();
const bad = [];
const COURT = [[/행정법원|행법$/, '행정법원'], [/고등법원|고법$/, '고등법원'], [/지방법원|지법$/, '지방법원']];
const flatCourt = s => s.replace(/\s/g, '').replace(/행정법원/g, '행법').replace(/고등법원/g, '고법').replace(/지방법원/g, '지법').replace(/\(.*?\)/g, '');
const caseKey = (court, no) => flatCourt(court) + '|' + no.replace(/\s|^\([가-힣]+\)/g, '').split(',')[0];

// ---------- 국가법령정보센터 판례 ----------
function law(h, id) {
  // 여러 심급을 한 화면에 모은 것은 심급마다 읽어 이어 붙이고, 맨 위 심급을 대표로 씁니다
  const trials = h.split(/(?=<div class="trial-section")/), top = trials.length > 1 ? trials.shift() : '';
  const d = top ? { parts: trials.flatMap((t, i) => { const p = parse(top + '<div>' + t.replace(/^<div[^>]*>/, '').replace(/<div class="subtit2">[\s\S]*?<\/div>/, ''), id).parts; return p.map((x, k) => [x[0], x[1], k ? '' : text((/<h3[^>]*>([\s\S]*?)<\/h3>/.exec(t) || [])[1] || '')]); }) } : parse(h, id);
  const h0 = /<div id="conTop"[\s\S]*?<h2>([\s\S]*?)<\/h2>[\s\S]*?<span>([\s\S]*?)<\/span>/.exec(h), head = (text(h0[2]).split('\n')[0]).replace(/^\[|\]$/g, '');
  // 예: 대법원 2026. 10. 1. 선고 2024다279324 판결 / 부산고등법원 (울산)2023나11053 / 대전지방법원 홍성지원 2025. 2. 28. 선고 2024고단10 판결 : 항소
  const m = /^(\S+?(?:\s*\([^)\d]*\))?(?:\s+\S+(?:지원|재판부))?)\s*(?:(?<=\s)(\d{4}\. ?\d{1,2}\. ?\d{1,2})\.?,?\s*(?:선고|자)?,?\s*)?((?:\([가-힣]+\)\s*)?\d{2,4}\s*[가-힣].*?)\s*(판결|결정|명령|심판)?(?:\s*:\s*(.*))?$/.exec(head);
  if (!m) throw new Error('사건번호를 읽지 못함 ' + id + ' ' + head);
  let no = m[3], state = (m[5] || '').trim(); const r = top && / (\S+)$/.exec(no); if (r) { no = no.slice(0, r.index); state = r[1]; }
  let court = m[1].replace(/\s+\(/, '('); const b = /^(\([가-힣]+\))\s*(.*)$/.exec(no); if (b) { court += b[1]; no = b[2]; }
  const part = k => (d.parts.find(p => p[0] === k) || [])[1] || '';
  const full = d.parts.map(([a, b, t]) => (t ? t + '\n' : '') + `【${a}】\n${b}`).join('\n\n');
  // 요지가 없는 판결은 주문과 청구취지를 대신 보여 줍니다
  const say = (k, n) => { const x = (new RegExp('【\\s*' + k.split('').join('\\s*') + '[^】]*】\\s*([^【]+)').exec(full) || [])[1]; return x ? n + ': ' + x.trim() : ''; };
  return { id: 'l' + id, court, date: ymd(m[2]), no, kind: m[4] || '', state, title: text(h0[1]), sum: part('판시사항') || part('판결요지') || [say('주문', '주문'), say('청구취지', '청구취지')].filter(Boolean).join('\n'), text: full, fund: /※(?:(?!※)[\s\S]){0,400}?산재판례[\s\S]{0,60}?에서\s*수집/.test(h) };
}
// ---------- 근로복지공단 산재판례 ----------
function sanjae(h, id) {
  const a = h.indexOf('class="contMd"'), info = Object.fromEntries([...h.slice(a).matchAll(/<li class="item1">([\s\S]*?)<\/li>\s*<li class="item2">([\s\S]*?)<\/li>/g)].map(m => [text(m[1]).replace(/\s/g, ''), text(m[2])]));
  const body = h.slice(a), o = body.indexOf('<div class="order"');
  if (a < 0 || o < 0) throw new Error('본문 없음 ' + id);
  const end = body.indexOf('<button class="toTop"'); if (end < o) throw new Error('끝 표시 없음 ' + id);
  const t = text(body.slice(o, end).replace(/<span class="kakju_num">[\s\S]*?<\/span>/g, '').replace(/(data-kakju-num="\d+">)[\s\S]*?<\/span>/g, '$1</span>').replace(/<img\b[^>]*>/gi, '<p>[그림: 근로복지공단 원문에서 확인]</p>').replace(/<h1[^>]*>([\s\S]*?)<\/h1>/g, (_, x) => `<p>【${text(x)}】</p>`));
  const m = /^(?:사건)?\s*(.+)_([^_]+)$/.exec(id);
  if (!m || t.length < 30) throw new Error('내용 없음 ' + id);
  const b = /^(\([가-힣]+\))\s*(.*)$/.exec(m[1]); if (b) { m[1] = b[2]; m[2] += b[1]; }
  const order = (/【주문】\n([\s\S]*?)(?=\n【|$)/.exec(t) || [])[1] || '', claim = (/【청구취지[^】]*】\n([\s\S]*?)(?=\n【|$)/.exec(t) || [])[1] || '';
  return { id: 'c' + id.replace(/^사건\s*/, ''), court: m[2], no: m[1], rawDate: info['판결선고'] || info['선고일'] || '', date: ymd(info['판결선고']) || ymd(info['선고일']) || '', kind: '판결', title: info['사건명'] || '', sum: [order && '주문: ' + order, claim && '청구취지: ' + claim].filter(Boolean).join('\n'), text: (info['전심판결'] ? '【전심판결】\n' + info['전심판결'] + '\n' : '') + t };
}
// ---------- 국가인권위원회 결정례 ----------
const twice = s => text(text(s)).replace(/&#\d+;/g, m => text(m));
function inkwon(h, id) {
  const box = h.slice(h.indexOf('class="mainBox view-box"')), title = text((/<h3>([\s\S]*?)<\/h3>/.exec(box) || [])[1] || '');
  const get = k => text((new RegExp('<span class="gray">' + k + ' :</span>([\\s\\S]*?)</p>').exec(box) || [])[1] || '');
  const sec = k => (new RegExp('<p class="title">' + k + '\\s*</p>[\\s\\S]*?<p class="mobtop">([\\s\\S]*?)</p>').exec(box) || [])[1];
  const keep = s => (s || '').replace(/\r/g, '').replace(/\n/g, '<br>');
  const full = (/<textarea[^>]*id="atchInfo"[^>]*>([\s\S]*?)<\/textarea>/.exec(box) || [])[1] || '';
  const body = twice(full).replace(/\|\|(?=\.\.PAGE:|\s*$)/g, '\n').split('\n')   // || 는 첨부 문서를 나누는 표시
   .filter(l => !/^\.\.PAGE:\d+$/.test(l.trim()) && !/^-\s*\d+\s*-$/.test(l.trim())).join('\n').replace(/\n\n/g, '\n').trim();
  const order = text(keep(sec('주문 요지'))), why = text(keep(sec('판단 요지')));
  if (!title || !(body || why)) throw new Error('본문 없음 ' + id);
  return { id: 'h' + id, court: '국가인권위원회', no: id, date: ymd(get('의결일자')), kind: '결정', title, sum: why || order, cat: get('분류'), text: [order && '【주문 요지】\n' + order, why && '【판단 요지】\n' + why, body && '【결정례 전문】\n' + body].filter(Boolean).join('\n\n') };
}

function load(dir, fn) {
  const out = [];
  for (const f of files(dir)) {
    const id = decodeURIComponent(f.replace(/\.html(\.gz)?$/, '').normalize('NFC'));
    try { out.push(fn(read(dir, f), id)); } catch (e) { bad.push(dir + ' ' + e.message); }
  }
  return out;
}

const LAWS = tsv('law_ids.tsv'), KINDS = tsv('sanjae_ids.tsv'), SJ = '산업재해보상보험법';
const list = c => (c && c[0] || '').split(/[,|;]\s*/).map(s => s.trim()).filter(Boolean);
const P = [], S = [], seen = new Map();
let twin = 0;
for (const x of load('law', law)) {
  x.tags = list(LAWS.get(x.id.slice(1))); x.src = 'l';
  const only = x.tags.length && x.tags.every(t => t === SJ);
  // 같은 판결이 번호만 달리 두 번 올라온 것(법원·사건번호·날짜가 같고 글 길이도 거의 같은 것)은 나중에 올라온 쪽 하나만
  const k = caseKey(x.court, x.no), o = seen.get(k), into = only || x.fund ? S : P;
  if (o && o.date === x.date && o.kind === x.kind && Math.abs(o.text.length - x.text.length) < Math.max(60, o.text.length * 0.03)) {
    twin++; o.tags = [...new Set([...o.tags, ...x.tags])];
    if (+x.id.slice(1) > +o.id.slice(1)) Object.assign(o, x, { tags: o.tags });
    continue;
  }
  into.push(x); seen.set(k, x);
}
// 국가법령정보센터 원문에 선고일이 없는 판결은 근로복지공단 상세 화면의 「판결선고」로 채웁니다(sanjae_dates.tsv: 산재 id, 판례번호, 판결선고 …)
let filled = 0;
// 공단 화면에 잘못 적힌 날짜는 sanjae_date_fix.tsv 대로 바로잡거나(근거가 있는 것만) 비웁니다. 공단이 화면 값을 고치면 그 줄은 쓰지 않습니다.
// 표에 없어도 날짜가 아니거나 사건번호 연도보다 빠르면 비워 둡니다.
const FIX = new Map(fs.readFileSync(new URL('./sanjae_date_fix.tsv', import.meta.url), 'utf8').split('\n').slice(1).filter(Boolean).map(l => l.split('\t')).map(c => [c[0], c]));
const iso = s => /^\s*(\d{4})\. (\d{2})\. (\d{2})\s*$/.exec(s || '')?.slice(1).join('-') || '';
const caseYear = no => { const m = /(?:^|\D)(\d{4}|\d{2})[가-힣]/.exec(no); return m ? +m[1] + (m[1].length > 2 ? 0 : +m[1] > 50 ? 1900 : 2000) : 0; };
const real = (d, no) => { const t = new Date(d + 'T00:00:00Z'); return !isNaN(t) && t.toISOString().slice(0, 10) === d && t <= new Date() && +d.slice(0, 4) >= caseYear(no); };
const odd = [], fixed = [];
function setDate(x, id, raw) {
  const f = FIX.get(id), use = f && f[1].trim() === raw.trim(), d = use ? f[2] : iso(raw);
  x.date = d && real(d, x.no) ? d : '';
  if (!x.date) odd.push(x.no + ' ' + raw);
  if (!use) return;
  fixed.push(x.no);
  x.text = `【선고일 안내】\n근로복지공단 화면에는 「${raw.trim()}」로 적혀 있어 ${d ? '앱에서 바로잡았습니다' : '선고일을 비워 두었습니다'}. ${f[3]}. 인용하기 전에 판결문을 확인하세요.\n`.replace(/\.\. /g, '. ') + x.text;
}
const DATES = new Map([...tsv('sanjae_dates.tsv')].map(([id, c]) => ['l' + c[0], [id, c[1] || '']]));
for (const x of [...P, ...S]) if (!x.date && DATES.has(x.id)) { setDate(x, ...DATES.get(x.id)); if (x.date) filled++; }
let same = 0, blank = 0;
const typed = [...KINDS].map(([id, c]) => { const m = /^(?:사건)?\s*(.+)_([^_]+)$/.exec(id); return [m && caseKey(m[2], m[1]), list(c)]; });
for (const [k, t] of typed) { const x = seen.get(k); if (x) { x.types = t; same++; } }
for (const x of load('sanjae', sanjae)) {
  if (x.text.replace(/^【전심판결】\n.*\n/, '').replace(/【[^】]*】|\s/g, '').length < 60) { blank++; continue; }   // 취하 등으로 판결 본문이 없는 글
  if (FIX.has(x.id.slice(1))) setDate(x, x.id.slice(1), x.rawDate);
  const had = seen.get(caseKey(x.court, x.no)); if (had && !had.date) had.date = x.date;   // 국가법령정보센터 것에 선고일이 없으면 공단 것으로 채웁니다
  if (had) continue;            // 국가법령정보센터에 같은 법원·사건번호가 있으면 그것 하나로
  x.types = list(KINDS.get('사건' + x.id.slice(1)) || KINDS.get(x.id.slice(1))); x.tags = []; x.src = 'c'; S.push(x); seen.set(caseKey(x.court, x.no), x);
}
const H = load('inkwon', (h, id) => /-(진정|진인|진차|진기|진재)-/.test(id) ? inkwon(h, id) : null).filter(Boolean);
for (const x of H) { x.tags = []; x.types = x.cat ? [x.cat.split('-')[0]] : []; x.src = 'h'; }

// ---------- 저장 ----------
const sq = s => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
const level = x => x.src === 'h' ? '' : /^대법원/.test(x.court) ? '대법원' : /헌법재판소/.test(x.court) ? '헌법재판소' : (COURT.find(c => c[0].test(x.court)) || [0, '그 밖의 법원'])[1];
const report = {};
function save(k, title, by, rows) {
  if (!rows.length) return;
  const dir = path.join(docs, 'prec', k), idx = path.join(dir, 'index.gz');
  const prev = fs.existsSync(idx) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(idx))) : null;
  if (prev) prev.items.forEach(r => { if (r) r[0] = r[0].replace(/^c사건\s*/, 'c'); });
  if (prev && rows.length < prev.items.filter(Boolean).length * 0.98) { console.error(title, '건수가 줄어 저장하지 않습니다', prev.items.length, '→', rows.length); process.exitCode = 1; return; }
  fs.mkdirSync(path.join(dir, 't'), { recursive: true }); fs.mkdirSync(path.join(dir, 'w'), { recursive: true });
  const by_ = new Map(rows.map(x => [x.id, x])), at = new Map(prev ? prev.items.filter(Boolean).map(r => [r[0], r[10]]) : []);
  const order = prev ? prev.items.map(r => r && by_.get(r[0]) || null) : [], had = new Set(order.filter(Boolean));
  order.push(...rows.filter(x => !had.has(x)).sort((a, b) => prev ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));
  const tags = [], types = [], ti = (a, v) => { let i = a.indexOf(v); if (i < 0) i = a.push(v) - 1; return i; };
  const fresh = [];
  const items = order.map(x => {
    if (!x) return 0;
    const isNew = !at.has(x.id); if (isNew) fresh.push(x);
    return [x.id, x.court, x.no, x.date, x.title, x.sum.length > SUM ? x.sum.slice(0, SUM) + '…' : x.sum, level(x), x.tags.map(t => ti(tags, t)), (x.types || []).map(t => ti(types, t)), [x.kind, x.state].filter(Boolean).join(' : '), isNew ? now : at.get(x.id) || ''];
  });
  const same = f => (b, p = path.join(dir, f)) => { if (!fs.existsSync(p) || !zlib.gunzipSync(fs.readFileSync(p)).equals(zlib.gunzipSync(b))) { fs.writeFileSync(p, b); return 1; } return 0; };
  let wrote = same('index.gz')(gz({ title, by, per: PER, files: FILES, tags, types, items }));
  for (let i = 0; i < order.length; i += PER) wrote += same(`t/${i / PER}.gz`)(gz(order.slice(i, i + PER).map(x => x ? x.text : '')));
  // 본문 두 글자 색인: 글자쌍 → 그 쌍이 든 건의 번호. 40% 넘는 건에 나오는 쌍은 「흔함」으로만 적습니다.
  const post = new Map();
  order.forEach((x, i) => { if (!x) return; const t = sq(x.title + ' ' + x.text), u = new Set(); for (let j = 0; j + 1 < t.length; j++) u.add(t.charCodeAt(j) * 65536 + t.charCodeAt(j + 1)); for (const g of u) { const a = post.get(g); if (a) a.push(i); else post.set(g, [i]); } });
  const buf = Array.from({ length: FILES }, () => []), lim = rows.length > 500 ? rows.length * 0.4 : Infinity;
  for (const [g, a] of [...post].sort((p, q) => p[0] - q[0])) {
    const out = buf[(Math.floor(g / 65536) * 31 + g % 65536) % FILES], c = a.length > lim, v = [];
    if (!c) { let p = -1; for (const i of a) { let d = i - p - 1; p = i; while (d > 127) { v.push(d & 127 | 128); d >>>= 7; } v.push(d); } }
    const h = Buffer.alloc(8); h.writeUInt16LE(Math.floor(g / 65536), 0); h.writeUInt16LE(g % 65536, 2); h.writeUInt32LE(c ? 0xffffffff : v.length, 4);
    out.push(h, Buffer.from(v));
  }
  buf.forEach((b, n) => { wrote += same(`w/${n}.gz`)(gz(Buffer.concat(b))); });
  const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, f) => n + (f.isDirectory() ? size(path.join(d, f.name)) : fs.statSync(path.join(d, f.name)).size), 0);
  report[k] = { title, count: rows.length, added: fresh.map(x => [x.court, x.no, x.date, x.title]), wrote, MB: +(size(dir) / 1e6).toFixed(1), indexMB: +(fs.statSync(idx).size / 1e6).toFixed(1), noDate: rows.filter(x => !x.date).length, noSum: rows.filter(x => !x.sum).length, addedAt: items.reduce((m, r) => r && r[10] > m ? r[10] : m, '') };
  report[k].nNew = fresh.length;
  report[k].recent = recent(items.map(r => r && r[10]), now);
  if (!prev) report[k].added = '처음 ' + rows.length + '건';
}
save('p', '노동 판례', '국가법령정보센터', P);
save('s', '산재판례', '국가법령정보센터·근로복지공단', S);
save('h', '인권위 진정사례', '국가인권위원회', H);
const st = path.join(docs, 'prec/status.json'), old = fs.existsSync(st) ? JSON.parse(fs.readFileSync(st)) : {};
const at = fs.existsSync(path.join(work, 'checkedAt')) ? fs.readFileSync(path.join(work, 'checkedAt'), 'utf8').trim() : now;
for (const k in report) old[k] = { title: report[k].title, count: report[k].count, checkedAt: at, addedAt: report[k].addedAt, added: addCount(old[k] && old[k].added, now, report[k].nNew), recent: report[k].recent };
if (Object.keys(report).length) fs.writeFileSync(st, JSON.stringify(old, null, 1) + '\n');
console.log('두 번 올라와 하나로 합친 것', twin);
console.log('근로복지공단 화면으로 선고일을 채운 것', filled, '날짜를 비워 둔 것', odd.length, '표대로 고치거나 비운 것', fixed.length, '표에 있으나 쓰지 않은 것', [...FIX.keys()].filter(k => !fixed.includes(k.split('_')[0])), '본문이 없어 뺀 산재판례', blank);
console.log('산재판례 목록 가운데 국가법령정보센터에도 있는 것', same, '읽지 못한 것', bad.length, bad.slice(0, 10));
console.log('REPORT=' + JSON.stringify(report));
