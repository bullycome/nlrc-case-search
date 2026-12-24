// 조문 속 위임 링크(예: "대통령령으로 정하는", "고용노동부령으로 정하는")가 가리키는 하위법령 조문을
// 국가법령정보센터에서 확인해 docs/laws/links.json 에 저장합니다.
//
// 사용법(fetch-laws.mjs 다음에):
//   NODE_USE_ENV_PROXY=1 NLRC_TOOL_DIR=/home/user/nlrc-tool node tools/laws/fetch-links.mjs docs/laws
//
// - 각 법령 JSON 의 articles[].links([시작, 길이, 연결번호])에서 연결번호를 모읍니다.
// - 연결번호마다 lsPttnLinkChk.do 로 연결 종류를 묻고, 조문 연결(jo)이면 lsLinkCommonInfo.do 화면에서
//   법령명과 조문 번호를 읽습니다. 연결 대상 조문이 없으면(ne 등) 빈 목록으로 남깁니다.
// - 한 번 확인한 연결번호는 다시 묻지 않습니다(--force 로 전부 다시).
//   결과 형식: { "70858": [{ "law": "근로기준법 시행령", "lsId": "003058", "k": "7-0", "no": "제7조", "title": "적용범위" }], ... }
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(process.env.NLRC_TOOL_DIR ? path.join(process.env.NLRC_TOOL_DIR, 'x.js') : import.meta.url);
const { JSDOM } = require('jsdom');

const dir = path.resolve(process.argv[2] || path.join(here, '../../docs/laws'));
const force = process.argv.includes('--force');
const BASE = 'https://www.law.go.kr';
const outFile = path.join(dir, 'links.json');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const prev = (() => { try { return JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch { return null; } })();
const known = force ? {} : (prev?.links || {});
for (const k in known) known[k].forEach(x => { x.law = x.law.replace(/\s*\(\s*약칭\s*:[^)]*\)\s*$/, ''); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => (s || '').replace(/\u00a0/g, ' ').replace(/[ \t\r\n]+/g, ' ').trim();

let cookie = '';
// 세션 쿠키 받기. 접속이 불안정할 때를 대비해 5번까지(3·6·9·12초 간격) 다시 시도합니다.
async function session() {
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(BASE + '/LSW/lsInfoP.do?lsiSeq=' + index.laws[0].lsiSeq, { signal: AbortSignal.timeout(120000) });
      cookie = (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
      await r.text();
      return;
    } catch (e) { last = e; }
    if (i < 4) await sleep(3000 * (i + 1));
  }
  throw last;
}
async function req(url, opt = {}) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { ...opt, headers: { 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie, Referer: BASE + '/LSW/lsInfoP.do', ...(opt.headers || {}) }, signal: AbortSignal.timeout(60000) });
      if (r.ok) return await r.text();
      last = new Error('HTTP ' + r.status);
    } catch (e) { last = e; }
    await sleep(2000 * (i + 1));
    if (i === 1) await session().catch(() => {});
  }
  throw last;
}
async function resolve(seq) {
  const kind = clean(await req(BASE + '/LSW/lsPttnLinkChk.do', { method: 'POST', body: new URLSearchParams({ lspttninfSeq: seq }), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }));
  if (kind !== 'jo') return [];
  const html = await req(BASE + '/LSW/lsLinkCommonInfo.do?lspttninfSeq=' + seq + '&chrClsCd=010202');
  const doc = new JSDOM(html).window.document;
  const h2 = doc.querySelector('#conTop h2');
  const law = clean(h2?.textContent).replace(/\s*\(\s*약칭\s*:[^)]*\)\s*$/, ''), lsId = h2?.id || ''; // 「… ( 약칭: … )」 떼기
  const out = [];
  for (const a of doc.querySelectorAll('#linkedJoContent a[name]')) {
    const m = a.getAttribute('name').match(/^J(\d+):(\d+)$/);
    if (!m) continue;
    const lab = clean(a.nextElementSibling?.querySelector('label')?.textContent || '');
    const lm = lab.match(/^(제\d+조(?:의\d+)?)\s*(?:\((.*)\))?/);
    out.push({ law, lsId, k: m[1] + '-' + m[2], no: lm ? lm[1] : `제${m[1]}조` + (+m[2] ? `의${m[2]}` : ''), title: lm && lm[2] ? lm[2] : '' });
  }
  return out;
}

const seqs = new Set();
for (const x of index.laws) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, x.id + '.json'), 'utf8'));
  for (const a of d.articles) for (const l of a.links || []) seqs.add(l[2]);
}
const todo = [...seqs].filter(s => !(s in known));
console.error('연결번호', seqs.size, '새로 확인', todo.length);
// 새로 물을 연결번호가 없으면 접속하지 않습니다. 세션을 끝내 받지 못해도 멈추지 않고,
// 요청마다 다시 시도합니다(req). 실패한 연결번호는 links.json 에 넣지 않고 다음 실행 때 다시 묻습니다.
if (todo.length) await session().catch(e => console.error('세션 받기 실패(요청마다 다시 시도합니다):', e.message || e));
const report = { total: seqs.size, resolved: 0, empty: 0, failed: 0 };
const links = {};
for (const s of seqs) if (s in known) links[s] = known[s];
let n = 0, streak = 0;
for (const s of todo) {
  try { links[s] = await resolve(s); links[s].length ? report.resolved++ : report.empty++; streak = 0; }
  catch (e) { report.failed++; streak++; console.error('실패', s, e.message || e); }
  // 20번 연달아 실패하면 접속이 끊긴 것으로 보고 멈춥니다(받은 것까지 저장, 나머지는 다음 실행 때).
  if (streak >= 20) { report.stopped = '연속 실패 20회'; console.error('연속 실패로 중단'); break; }
  if (++n % 100 === 0) { console.error(n + '/' + todo.length); fs.writeFileSync(outFile, JSON.stringify({ source: '국가법령정보센터 법령 연계정보', checkedAt: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00', links })); }
  await sleep(150);
}
fs.writeFileSync(outFile, JSON.stringify({ source: '국가법령정보센터 법령 연계정보', checkedAt: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00', links }));
console.log('REPORT=' + JSON.stringify(report));
