// 법령 조문이 위임한 행정규칙(고시·공고·훈령·예규, 소관부처 무관)을 국가법령정보센터 「위임 행정규칙」 링크로 모읍니다.
//
// 사용법(fetch-laws.mjs 다음, fetch-admrules.mjs 앞에):
//   NODE_USE_ENV_PROXY=1 NLRC_TOOL_DIR=<jsdom 설치 폴더> node tools/laws/fetch-admdelegates.mjs docs/laws [--debug 폴더]
//
// 동작:
//   1) docs/laws/index.json 의 법률·시행령·시행규칙마다 본문(lsInfoR.do)을 받아 joDelegatePop('lsiSeq','조번호','가지번호','010102', …)
//      버튼(조문 옆 「위임행정규칙」)을 찾습니다.
//   2) 버튼마다 conAdmrulByLsPop.do 화면에서 행정규칙 일련번호(admRulSeq)와 이름을 읽습니다.
//   3) docs/laws/admdeleg.json 에 { rules: { admRulSeq: { name, from: [[법령ID, 조문키]] } } } 로 씁니다.
//      fetch-admrules.mjs 가 이 목록 중 아직 없는 행정규칙(다른 부처 소관 포함)을 함께 받습니다.
//   --debug 폴더를 주면 화면 원문을 그 폴더에 남깁니다(화면 형식이 바뀌었을 때 확인용).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, sleep, get, clean } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(process.argv[2] || path.join(here, '../../docs/laws'));
const di = process.argv.indexOf('--debug');
const debugDir = di > 0 ? process.argv[di + 1] : null;
if (debugDir) fs.mkdirSync(debugDir, { recursive: true });
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));

async function session(lsiSeq) {
  const ref = BASE + '/LSW/lsInfoP.do?lsiSeq=' + lsiSeq;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(ref, { signal: AbortSignal.timeout(60000) });
      const cookie = (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
      await r.text();
      return { ref, cookie };
    } catch (e) { if (i === 4) throw e; await sleep(3000 * (i + 1)); }
  }
}

// 위임 행정규칙 화면에서 행정규칙 일련번호와 이름 읽기.
//   <li> <a … title="이름…[시행 …] [통계청고시 제…호, …]" onclick="lumSearchContent('2100000243058', 'Y','0', …)"> <span class="tx">1. 이름</span> …
function rulesIn(html) {
  const out = new Map();
  for (const m of html.matchAll(/<a\b[^>]*onclick="lumSearchContent\('(\d{10,})'[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) {
    const name = clean(((m[2].match(/<span class="tx">\s*\d+\.\s*([\s\S]*?)<\/span>/) || [])[1] || '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    if (!out.has(m[1]) || (name && !out.get(m[1]))) out.set(m[1], name);
  }
  return out;
}
// 목록이 여러 쪽이면(한 쪽에 10건) 쪽수: 「이동할 페이지 번호」 옆 <span>/3</span>
const pagesIn = html => +((html.match(/<span>\/(\d+)<\/span>/) || [])[1] || 1);

const kst = new Date(Date.now() + 9 * 3600e3).toISOString();
const out = { source: '국가법령정보센터 조문별 위임 행정규칙', checkedAt: kst.slice(0, 19) + '+09:00', rules: {} };
const report = { laws: 0, buttons: 0, rules: 0, empty: [], failed: [] };
let streak = 0;
const done = new Set();   // 위임 버튼을 다 확인한 법령
for (const law of index.laws) {
  if (!law.lsiSeq) continue;
  try {
    const s = await session(law.lsiSeq);
    const q = new URLSearchParams({ lsiSeq: law.lsiSeq, efYd: law.efYd, chrClsCd: '010202', urlMode: 'lsInfoP', viewCls: 'lsInfoP', ancYnChk: '0' });
    const html = await get(BASE + '/LSW/lsInfoR.do?' + q, { headers: { Referer: s.ref, 'X-Requested-With': 'XMLHttpRequest', Cookie: s.cookie } });
    const btns = new Map();
    for (const m of html.matchAll(/joDelegatePop\(\s*'(\d+)'\s*,\s*'(\d+)'\s*,\s*'(\d+)'\s*,\s*'(010102)'([^)]*)\)/g)) {
      const key = m[2] + '-' + m[3];
      if (!btns.has(key)) btns.set(key, { joNo: m[2], joBrNo: m[3] });
    }
    report.laws++;
    for (const [key, b] of btns) {
      report.buttons++;
      const url = BASE + '/LSW/conAdmrulByLsPop.do?' + new URLSearchParams({ lsiSeq: law.lsiSeq, joNo: b.joNo, joBrNo: b.joBrNo, datClsCd: '010102', dguBun: 'DEG' });
      const h = await get(url, { headers: { Referer: s.ref, Cookie: s.cookie } });
      if (debugDir) fs.writeFileSync(path.join(debugDir, `${law.id}_${key}.html`), h);
      const k = (+b.joNo) + '-' + (+b.joBrNo);
      const found = rulesIn(h);
      for (let pg = 2; pg <= pagesIn(h); pg++) {
        await sleep(400);
        const h2 = await get(BASE + '/LSW/conAdmrulByLsPop.do', {
          method: 'POST', headers: { Referer: url, Cookie: s.cookie, 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ lsiSeq: law.lsiSeq, joNo: b.joNo, datClsCd: '010102', joBrNo: b.joBrNo, pageIndex: String(pg), chk: 'Y', lnkText: '', admRulPttninfSeq: '0', maxLnkJoNo: '0000' })
        });
        if (debugDir) fs.writeFileSync(path.join(debugDir, `${law.id}_${key}.p${pg}.html`), h2);
        for (const [seq, name] of rulesIn(h2)) if (!found.has(seq)) found.set(seq, name);
      }
      if (!found.size) report.empty.push(law.name + ' ' + k);
      for (const [seq, name] of found) {
        const r = out.rules[seq] || (out.rules[seq] = { name, from: [] });
        if (!r.name && name) r.name = name;
        if (!r.from.some(f => f[0] === law.id && f[1] === k)) r.from.push([law.id, k]);
      }
      await sleep(400);
    }
    streak = 0; done.add(law.id);
    console.error('확인', law.name, '위임 버튼', btns.size);
  } catch (e) {
    report.failed.push({ name: law.name, error: String(e.message || e) });
    console.error('실패', law.name, e.message || e);
    if (++streak >= 5) { report.stopped = '연속 실패 5회'; break; }
  }
  await sleep(500);
}
// 이번에 받지 못한 법령의 위임 행정규칙은 이전 파일의 것을 그대로 둡니다(하루 접속 실패로 목록에서 빠지지 않게).
const failedIds = new Set(index.laws.filter(l => l.lsiSeq && !done.has(l.id)).map(l => l.id));
try {
  const prev = JSON.parse(fs.readFileSync(path.join(dir, 'admdeleg.json'), 'utf8')).rules || {};
  for (const [seq, x] of Object.entries(prev)) for (const f of x.from || []) {
    if (!failedIds.has(f[0])) continue;
    const r = out.rules[seq] || (out.rules[seq] = { name: x.name, from: [] });
    if (!r.from.some(g => g[0] === f[0] && g[1] === f[1])) { r.from.push(f); report.kept = (report.kept || 0) + 1; }
  }
} catch { }
report.rules = Object.keys(out.rules).length;
// 하나도 못 받았으면 이전 파일을 그대로 둡니다.
if (report.rules) fs.writeFileSync(path.join(dir, 'admdeleg.json'), JSON.stringify(out, null, 1));
console.log('REPORT=' + JSON.stringify(report));
