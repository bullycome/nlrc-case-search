// 최근 개정 법령의 신구조문대비표(AS-IS / TO-BE)를 국가법령정보센터에서 받아 docs/laws/changes.json 에 저장합니다.
//
// 사용법(fetch-laws.mjs 를 먼저 실행해 docs/laws/index.json 이 있어야 합니다):
//   NODE_USE_ENV_PROXY=1 NLRC_TOOL_DIR=/home/user/nlrc-tool node tools/laws/fetch-changes.mjs docs/laws
//
// 동작:
//   - 법령마다 현행본에서 시작해 「다음 법령」(공포됐지만 아직 시행 전인 개정 포함)을 끝까지 따라가고,
//     「이전 법령」을 거슬러 올라가며 신구조문대비표를 받습니다. 공포일 또는 시행일이 1년(366일) 안인 개정만 담습니다.
//   - 국가법령정보센터가 빨간 글씨로 표시한 변경 부분은 \u0001…\u0002, 조문 제목은 \u0003…\u0004 로 감싸 저장합니다.
//   - 개정마다 국가법령정보센터 「제정·개정이유」 원문도 받아 reason 에 저장합니다(조문별 연결은 화면에서 원문에 적힌 조문 번호로만 합니다).
//   - 한 번 받은 대비표(법령ID+공포번호)는 다시 받지 않습니다(--force 로 전부 다시 받기).
//   마지막 줄 REPORT=JSON 에 새로 받은 개정 목록이 나옵니다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(process.env.NLRC_TOOL_DIR ? path.join(process.env.NLRC_TOOL_DIR, 'x.js') : import.meta.url);
const { JSDOM } = require('jsdom');

const outDir = path.resolve(process.argv[2] || path.join(here, '../../docs/laws'));
const force = process.argv.includes('--force');
const BASE = 'https://www.law.go.kr';
const index = JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8'));
const outFile = path.join(outDir, 'changes.json');
const prev = (() => { try { return JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch { return null; } })();
const cache = new Map((prev?.items || []).map(x => [x.lsId + ':' + x.ancNo, x]));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => (s || '').replace(/\u00a0/g, ' ').replace(/[ \t\r\n]+/g, ' ').trim();
const kstNow = new Date(Date.now() + 9 * 3600e3);
const nowTs = kstNow.toISOString().slice(0, 19) + '+09:00';
const ymd = d => d.toISOString().slice(0, 10);
const cutoffDate = ymd(new Date(kstNow.getTime() - 366 * 864e5));      // 1년 전(공포일·시행일 기준)
const cutoff = cutoffDate.replace(/-/g, '');
const walkTo = ymd(new Date(kstNow.getTime() - 3 * 366 * 864e5)).replace(/-/g, ''); // 시행일이 1년 안인 개정을 찾으려고 공포일 3년 전까지 거슬러 봅니다
const recent = x => x.ancYd >= cutoff || (x.efDate && x.efDate >= cutoffDate);

let cookie = '';
// 법령 화면을 열어 쿠키를 받습니다. 이 요청 한 번이 끊기면 그 법령 전체가 실패로 남던 것(공인노무사법 등)을 막으려고 5번까지 다시 시도합니다.
async function session(lsiSeq) {
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(BASE + '/LSW/lsInfoP.do?lsiSeq=' + lsiSeq, { signal: AbortSignal.timeout(120000) });
      cookie = (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
      await r.text();
      return;
    } catch (e) { last = e; await sleep(3000 * (i + 1)); }
  }
  throw last;
}
// "fetch failed"만으로는 원인을 알 수 없어 연결 오류 코드를 덧붙입니다.
const errText = e => String(e?.message || e) + (e?.cause ? ' (' + (e.cause.code || e.cause.message || e.cause) + ')' : '');
async function compare(v) {
  const q = new URLSearchParams({ lsiSeq: v.lsiSeq, lsId: v.lsId, ancYd: v.ancYd, ancNo: v.ancNo, chrClsCd: '010202', ancYnChk: '0' });
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(BASE + '/LSW/lsOldAndNew.do?' + q, { headers: { Referer: BASE + '/LSW/lsInfoP.do?lsiSeq=' + v.lsiSeq, 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie }, signal: AbortSignal.timeout(120000) });
      if (r.ok) { const t = await r.text(); if (/oldAndNewDiv|prevAncNo/.test(t)) return t; last = new Error('형식이 다른 응답'); }
      else last = new Error('HTTP ' + r.status);
    } catch (e) { last = e; }
    await sleep(3000 * (i + 1));
    if (i === 1) await session(v.lsiSeq).catch(() => {});
  }
  throw last;
}

// 제정·개정이유(국가법령정보센터 lsRvsDocInfoR). 그 개정(공포번호)의 이유가 맞는지 확인해 돌려줍니다.
async function reasonOf(v) {
  const q = new URLSearchParams({ lsiSeq: v.lsiSeq, chrClsCd: '010202' });
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(BASE + '/LSW/lsRvsDocInfoR.do?' + q, { headers: { Referer: BASE + '/LSW/lsInfoP.do?lsiSeq=' + v.lsiSeq, 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie }, signal: AbortSignal.timeout(120000) });
      if (r.ok) {
        const doc = new JSDOM(await r.text()).window.document;
        const no = doc.getElementById('ancNo')?.getAttribute('value') || '';
        if (no && no !== v.ancNo) return { reason: '', reasonNote: '국가법령정보센터가 다른 개정(제' + no + '호)의 이유를 돌려주어 싣지 않음' };
        const sbj = [...doc.querySelectorAll('p.sbj02')].find(p => /제정·개정이유/.test(p.textContent));
        let box = sbj && sbj.nextElementSibling;
        while (box && !box.classList.contains('pgroup')) box = box.nextElementSibling;
        if (!box) return { reason: '' };
        box.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
        const t = box.textContent.replace(/\u00a0/g, ' ').split('\n').map(x => x.replace(/[ \t\r]+/g, ' ').trim()).filter(Boolean).join('\n');
        return { reason: t };
      }
      last = new Error('HTTP ' + r.status);
    } catch (e) { last = e; }
    await sleep(3000 * (i + 1));
  }
  throw last;
}

// 문단 안의 글자를 표시와 함께 꺼냅니다
function cellText(td) {
  const lines = [];
  const walk = (n) => {
    if (n.nodeType === 3) return n.textContent;
    if (n.nodeType !== 1) return '';
    const st = (n.getAttribute('style') || '').replace(/\s/g, '').toLowerCase();
    const inner = [...n.childNodes].map(walk).join('');
    if (/color:#ff0000/.test(st)) return '\u0001' + inner + '\u0002';
    if (/color:#151594/.test(st)) return '\u0003' + inner + '\u0004';
    return inner;
  };
  for (const p of td.querySelectorAll('p')) {
    const t = walk(p).replace(/\u00a0/g, ' ').replace(/[ \t\r\n]+/g, ' ').trim()
      .replace(/\u0001\s*\u0002/g, '').replace(/\u0003\s*\u0004/g, '');
    if (t) lines.push(t);
  }
  return lines.join('\n');
}

function parse(html) {
  const doc = new JSDOM(html).window.document;
  const v = id => doc.getElementById(id)?.getAttribute('value') || '';
  const th = [...doc.querySelectorAll('thead th')];
  const heads = th.filter(t => /cne[12]/.test(t.className)).map(t => clean(t.textContent));
  const seqOf = kind => { const m = html.match(new RegExp("sideInfo\\('lsOldAndNew" + kind + "',\\s*'(\\d+)'")); return m ? m[1] : ''; };
  const rows = [];
  for (const tr of doc.querySelectorAll('tbody tr')) {
    const tds = tr.querySelectorAll(':scope > td');
    if (tds.length < 2) continue;
    const a = cellText(tds[0]), b = cellText(tds[1]);
    if (a || b) rows.push([a, b]);
  }
  return {
    oldHead: heads[0] || '', newHead: heads[1] || '', rows,
    prev: v('prevAncNo') ? { lsiSeq: seqOf('Prev'), lsId: v('prevLsId'), ancYd: v('prevAncYd'), ancNo: v('prevAncNo') } : null,
    next: v('nextAncNo') ? { lsiSeq: seqOf('Next'), lsId: v('nextLsId'), ancYd: v('nextAncYd'), ancNo: v('nextAncNo') } : null
  };
}
// "[시행 2027. 6. 10.] [법률 제21784호, 2026. 6. 9., 일부개정]"
function headInfo(h) {
  const m = h.match(/\[시행\s*([\d.\s]+?)\.?\]\s*\[([^,\]]+),\s*([\d.\s]+?)\.?,\s*([^\]]+)\]/);
  if (!m) return {};
  const d = s => { const p = s.split('.').map(x => x.trim()).filter(Boolean); return p.length === 3 ? p[0] + '-' + p[1].padStart(2, '0') + '-' + p[2].padStart(2, '0') : ''; };
  return { efDate: d(m[1]), no: m[2].trim(), ancDate: d(m[3]), kind: m[4].trim() };
}

const items = [];
const report = { checkedAt: nowTs, cutoff, added: [], failed: [] };
// 실행 직후 첫 연결이 자리 잡기 전에 앞쪽 법령들이 연달아 실패하는 일이 있어(12-23~25),
// 먼저 사이트에 한 번 접속해 두고(최대 5번 재시도), 실패한 법령은 끝에서 30초 쉬었다가 한 번 더 받습니다.
for (let i = 0; i < 5; i++) {
  try { const r = await fetch(BASE + '/LSW/main.html', { signal: AbortSignal.timeout(30000) }); await r.text(); break; }
  catch (e) { console.error('첫 접속 재시도', i + 1, e.message || e); await sleep(5000 * (i + 1)); }
}
async function doLaw(law, last) {
  const failedBefore = report.failed.length;
  try {
    await session(law.lsiSeq);
    const start = { lsiSeq: law.lsiSeq, lsId: (law.id.match(/^\d+/) || [''])[0], ancYd: law.ancYd, ancNo: law.ancNo };
    const seen = new Set();
    // 앞뒤 개정 하나를 받지 못하면 지난번에 받아 둔 그 개정 항목을 그대로 둡니다(연결이 끊겨 그 개정이 화면에서 빠지지 않도록).
    const keepPrev = v => { const o = (prev?.items || []).find(x => x.lsId === v.lsId && x.ancNo === v.ancNo); if (o && recent(o) && !items.some(y => y.lsId === o.lsId && y.ancNo === o.ancNo)) items.push(o); };
    const get = async (v) => {
      const key = v.lsId + ':' + v.ancNo;
      if (!force && cache.has(key)) {
        const c = cache.get(key);
        if (c.reason === undefined && recent(c)) { Object.assign(c, await reasonOf(c)); console.error('개정이유', law.name, c.no); await sleep(300); }
        return c;
      }
      const p = parse(await compare(v));
      const hi = headInfo(p.newHead);
      const it = { lawId: law.id, name: law.name, lsId: v.lsId, lsiSeq: v.lsiSeq, ancYd: v.ancYd, ancNo: v.ancNo,
        efDate: hi.efDate || '', kind: hi.kind || '', no: hi.no || '', oldHead: p.oldHead, newHead: p.newHead, rows: p.rows, prev: p.prev, next: p.next,
        addedAt: cache.has(key) ? cache.get(key).addedAt : nowTs };   // 처음 담은 때(화면의 New 표시)
      if (recent(it) && it.rows.length) Object.assign(it, await reasonOf(v));
      report.added.push(law.name + ' ' + (hi.no || v.ancNo) + ' (' + (hi.ancDate || v.ancYd) + ')');
      console.error('대비표', law.name, p.newHead, '행', p.rows.length);
      await sleep(400);
      return it;
    };
    // 앞으로(시행 예정 포함)
    let cur = await get(start), chain = [cur];
    for (let n = cur.next, k = 0; n && n.ancNo && k < 10; k++) { if (seen.has(n.ancNo)) break; seen.add(n.ancNo); let x; try { x = await get(n); } catch (e) { report.failed.push({ name: law.name + ' (다음 개정 ' + n.ancNo + ')', error: errText(e) }); keepPrev(n); break; } chain.push(x); n = x.next; }
    // 뒤로(1년 안)
    // 1년 안이 아닌 개정이 두 번 이어지면 멈춥니다(시행일을 늦춘 개정이 사이에 있을 수 있어 한 번은 더 봅니다)
    for (let p = cur.prev, k = 0, miss = 0; p && p.ancNo && p.ancYd >= walkTo && k < 30 && miss < 2; k++) { if (seen.has(p.ancNo)) break; seen.add(p.ancNo); let x; try { x = await get(p); } catch (e) { report.failed.push({ name: law.name + ' (이전 개정 ' + p.ancNo + ')', error: errText(e) }); keepPrev(p); break; } chain.push(x); miss = recent(x) ? 0 : miss + 1; p = x.prev; }
    for (const x of chain) if (recent(x) && x.rows.length && !items.some(y => y.lsId === x.lsId && y.ancNo === x.ancNo)) { x.lawId = law.id; x.name = law.name; items.push(x); }
    return true;
  } catch (e) {
    console.error('실패', law.name, e.message || e);
    if (!last) { report.failed.length = failedBefore; return false; }   // 첫 번째 실패는 기록하지 않고 다시 받습니다
    report.failed.push({ name: law.name, error: errText(e) });
    for (const x of prev?.items || []) if (x.lawId === law.id && recent(x)) items.push(x);
    return false;
  }
}
const retry = [];
for (const law of index.laws) if (!(await doLaw(law, false))) retry.push(law);
if (retry.length) {
  console.error('다시 받기', retry.length, '건 (30초 뒤)');
  await sleep(30000);
  for (const law of retry) await doLaw(law, true);
  report.retried = retry.map(l => l.name);
}
items.sort((a, b) => (b.ancYd + b.ancNo).localeCompare(a.ancYd + a.ancNo));
fs.writeFileSync(outFile, JSON.stringify({ source: '국가법령정보센터(https://www.law.go.kr) 신구조문대비표', checkedAt: nowTs, cutoff: cutoffDate, items }));
console.log('REPORT=' + JSON.stringify(report));
