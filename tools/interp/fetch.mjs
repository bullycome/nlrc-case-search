// 국가법령정보센터(www.law.go.kr)에서 유권해석 원문을 받아 작업 폴더에 한 건씩 저장합니다.
//   NODE_USE_ENV_PROXY=1 node tools/interp/fetch.mjs <작업 폴더> [docs 폴더]
// 받는 것
//   m: 「중앙부처 1차 해석」 가운데 해석기관이 고용노동부인 것 전부
//   b: 고용노동부 홈페이지 「행정해석(질의회시)」 게시판(moel.mjs)
//   e: 법제처 「법령해석례」 가운데 이 앱의 노동관계법령(docs/laws/index.json, 기본법 제외)을 참조법령으로 둔 것
// 이미 받은 건은 다시 받지 않으므로, 끊기면 그대로 다시 돌리면 됩니다. 다음은 build.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { BOARD, parseList, parseView } from './moel.mjs';

const [work, docs = 'docs'] = process.argv.slice(2);
if (!work) { console.error('쓰는 법: node tools/interp/fetch.mjs <작업 폴더> [docs]'); process.exit(1); }
const BASE = 'https://www.law.go.kr/LSW/', LANES = 5, ROWS = 150;
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const k of ['m', 'e', 'b']) fs.mkdirSync(path.join(work, k), { recursive: true });

async function get(u) {
  let last;
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch(u.startsWith('https:') ? u : BASE + u, { signal: AbortSignal.timeout(60000) });
      const t = await r.text();
      if (r.ok && t.includes('</html>') && !t.includes('오류페이지')) return t;
      last = new Error(`HTTP ${r.status}${t.includes('오류페이지') ? ' 오류페이지' : ''} ${u}`);
    } catch (e) { last = new Error(e.message + ' ' + u); }
    await sleep(800 * (i + 1));
  }
  throw last;
}
async function pool(list, fn) {
  let i = 0; const bad = [];
  await Promise.all(Array.from({ length: LANES }, async () => {
    while (i < list.length) { const x = list[i++]; try { await fn(x); } catch (e) { bad.push([x, e.message]); } }
  }));
  return bad;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', apos: "'" };
export const text = h => h.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
  .replace(/\s*\n\s*/g, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|h\d|li|table)>/gi, '\n').replace(/<\/t[dh]>\s*(?=<t[dh])/gi, ' | ')
  .replace(/<img\b[^>]*>/gi, '[그림]').replace(/<[^>]+>/g, '')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m)
  .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const ymd = s => { const m = /(\d{4})\. ?(\d{1,2})\. ?(\d{1,2})/.exec(s || ''); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; };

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

async function lists(url, re) {
  const ids = new Set(), one = async p => { const t = await get(`${url}&outmax=${ROWS}&pg=${p}`); for (const m of t.matchAll(re)) ids.add(m[1]); return t; };
  const total = +((/총 <span>([\d,]+)/.exec(await one(1)) || [])[1] || '0').replace(/,/g, '');
  const bad = await pool(Array.from({ length: Math.max(0, Math.ceil(total / ROWS) - 1) }, (_, i) => i + 2), one);
  if (bad.length) console.error('목록 실패', bad);
  return { total, ids: [...ids] };
}
async function details(k, ids, url, read = parse) {
  const todo = ids.filter(id => !fs.existsSync(path.join(work, k, id + '.json')));
  console.log(k, '목록', ids.length, '받을 것', todo.length);
  let n = 0;
  const bad = await pool(todo, async id => {
    fs.writeFileSync(path.join(work, k, id + '.json'), JSON.stringify(read(await get(url(id)), id)));
    if (++n % 500 === 0) console.log(k, n, new Date().toISOString());
  });
  console.log(k, '받음', n, '실패', bad.length, bad.slice(0, 5));
  return bad.map(b => b[0]);
}

const only = process.env.ONLY, out = { checkedAt: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00' };
if (!only || only === 'b') {
  const first = parseList(await get(BOARD + 'qnrInfoList.do')), ids = new Set(first.ids);
  for (let p = 2; p <= Math.ceil(first.total / 10); p++) for (const id of parseList(await get(BOARD + 'qnrInfoList.do?pageIndex=' + p)).ids) ids.add(id);
  console.log('고용노동부 게시판 총', first.total, '목록에서 읽은 것', ids.size);
  out.b = { total: first.total, ids: [...ids], bad: await details('b', [...ids], id => BOARD + 'qnrInfoView.do?qnr_uid=' + id, parseView) };
  fs.writeFileSync(path.join(work, 'b.json'), JSON.stringify({ checkedAt: out.checkedAt, ...out.b }));
}
if (!only || only === 'm') {
  const m = await lists('cgmExpcSc.do?menuId=7&subMenuId=729&tabMenuId=733&tabMenuIdx=1&ofiCls1=%EB%B6%80&ofiCls2=350101&selSort1=2&selSort2=DESC', /cgmExpcView\('(\d+)', '350101'/g);
  console.log('고용노동부 1차 해석 총', m.total, '목록에서 읽은 것', m.ids.length);
  out.m = { ...m, bad: await details('m', m.ids, id => `cgmExpcInfoP.do?cgmExpcDatSeq=${id}&ofiClsCd=350101`) };
  fs.writeFileSync(path.join(work, 'm.json'), JSON.stringify({ checkedAt: out.checkedAt, ...out.m }));
}
if (!only || only === 'e') {
  const idx = JSON.parse(fs.readFileSync(path.join(docs, 'laws/index.json'), 'utf8'));
  const names = idx.groups.filter(g => g.group !== '기본법').flatMap(g => g.laws.map(l => l.name)), by = {};
  for (const n of names) {
    const r = await lists('expcSc.do?menuId=7&subMenuId=51&tabMenuId=237&lsBasicDts=' + encodeURIComponent(n), /expcView\('(\d+)'/g);
    console.log('법제처', n, r.total, r.ids.length);
    for (const id of r.ids) (by[id] ??= []).push(n);
  }
  out.e = { by, ids: Object.keys(by), bad: await details('e', Object.keys(by), id => 'expcInfoP.do?expcSeq=' + id) };
  fs.writeFileSync(path.join(work, 'e.json'), JSON.stringify({ checkedAt: out.checkedAt, ...out.e }));
}
