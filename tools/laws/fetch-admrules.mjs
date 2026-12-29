// 국가법령정보센터(www.law.go.kr)에서 고용노동부 소관 현행 훈령·예규·고시·공고(행정규칙) 본문을 받아
// docs/laws/A<행정규칙ID>.json 과 docs/laws/admrul.json(목록)에 저장합니다.
//
// 사용법:
//   NODE_USE_ENV_PROXY=1 NLRC_TOOL_DIR=/home/user/nlrc-tool node tools/laws/fetch-admrules.mjs docs/laws [--force]
//
// 동작:
//   1) 행정규칙 검색 화면(admRulSc.do)에서 종류 = 훈령·예규·고시·공고, 소관부처 = 고용노동부(1492000)인 현행 목록을 읽습니다.
//      그중 종류가 「고용노동부훈령」·「고용노동부예규」·「고용노동부고시」·「고용노동부공고」인 것만 담습니다(국무총리훈령, 소속기관 훈령은 빼고).
//   2) 본문은 행정규칙 화면이 불러오는 admRulLsInfoR.do 를 받아 법령과 같은 방식으로 조문·부칙으로 나눕니다.
//   3) 이전에 받은 것과 행정규칙 일련번호(admRulSeq)가 같으면 다시 받지 않습니다.
//   마지막 줄 REPORT=JSON 에 바뀐 훈령·예규 목록이 나옵니다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, sleep, get, clean, parse } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(process.argv[2] || path.join(here, '../../docs/laws'));
const force = process.argv.includes('--force');
const KINDS = ['고용노동부훈령', '고용노동부예규', '고용노동부고시', '고용노동부공고'];

// 종류 하나씩(AA1 = 훈령, AB1 = 예규, AC1 = 고시, AD1 = 공고) 따로 묻습니다. 한 번에 둘을 보내면 앞의 것만 적용됩니다.
async function list() {
  const rows = [];
  for (const cls of ['AA1', 'AB1', 'AC1', 'AD1']) {
    // 시작 직후 연결이 한동안 끊겨 get()의 재시도(약 1분)를 다 써 버리는 일이 있어(12-29·12-30), 목록 하나를 1분 간격으로 4번까지 다시 묻습니다.
    let r, last;
    for (let i = 0; i < 4; i++) {
      try {
        r = await list1(cls);
        // 훈령은 늘 있으므로 0건이면 화면을 잘못 읽은 것으로 봅니다. 공고 등은 0건일 수 있습니다.
        if ((cls === 'AA1' && !r.rows.length) || r.rows.length < r.total) throw new Error(`목록을 다 읽지 못함(${cls}: ${r.rows.length}/${r.total})`);
        last = null; break;
      } catch (e) { last = e; console.error('목록 다시 묻기', cls, i + 1, e.message || e, e.cause?.code || ''); if (i < 3) await sleep(60000); }
    }
    if (last) throw last;
    rows.push(...r.rows);
  }
  return rows;
}
async function list1(cls) {
  const q = 'menuId=5&subMenuId=41&tabMenuId=183&outmax=500&pg=1&lsCls=' + cls + '&cptOfis=1492000&lsCoDbY=N';
  const h = await get(BASE + '/LSW/admRulSc.do?' + q);
  const rows = [];
  for (const tr of h.split(/<tr>/).slice(1)) {
    const seq = (tr.match(/lawInfPop\('(\d+)'\)/) || [])[1];
    if (!seq) continue;
    const td = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => clean(m[1].replace(/<[^>]+>/g, ' ')));
    // 번호, 행정규칙명, 종류, 발령번호, 발령일자, 시행일자, 제정·개정구분, 소관부처
    rows.push({ seq, name: td[1], kind: td[2], no: td[3], date: td[4].replace(/^발령\s*/, ''), ef: td[5].replace(/^시행\s*/, ''), rvs: td[6], org: td[7] });
  }
  const total = +((h.match(/총\s*<span>([\d,]+)/) || [])[1] || '0').replace(/,/g, '');
  return { rows, total };
}

async function body(seq) {
  const ref = BASE + '/LSW/admRulInfoP.do?admRulSeq=' + seq;
  const res = await fetch(ref, { signal: AbortSignal.timeout(120000) });
  const cookie = (res.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
  const p = await res.text();
  const v = id => { const m = p.match(new RegExp('id="' + id + '"[^>]*value="([^"]*)"')); return m ? m[1] : ''; };
  const m = { admRulSeq: seq, admRulId: v('admRulId'), prmlNo: v('prmlNo'), prmlYd: v('prmlYd'), efYd: v('efYd'), name: v('admNm') };
  const form = new URLSearchParams({ ...m, tabMenuIdx: '', query: '' });
  form.delete('name');
  const html = await get(BASE + '/LSW/admRulLsInfoR.do', {
    method: 'POST', body: form,
    headers: { Referer: ref, 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' }
  });
  return { m, html };
}

// 조문이 없는 훈령·예규(별표·첨부파일만 있는 것 등)는 본문 글을 한 덩어리로 남깁니다.
function wholeText(html) {
  const t = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  const i = t.indexOf('id="conScroll"');
  const seg = i >= 0 ? t.slice(i) : t;
  const j = seg.indexOf('id="arDivArea"');
  return (j >= 0 ? seg.slice(0, j).replace(/<[^>]*$/, '') : seg).replace(/<\/p>|<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, ' ')
    .split('\n').map(clean).filter(Boolean).slice(1).join('\n')
    .replace(/\n?<[a-zA-Z]*\s*$/, '');   // 끝에 남는 "<div" 찌꺼기
}

const idxFile = path.join(outDir, 'admrul.json');
const prev = (() => { try { return JSON.parse(fs.readFileSync(idxFile, 'utf8')); } catch { return null; } })();
const prevById = new Map((prev?.laws || []).map(x => [x.id, x]));
const kst = new Date(Date.now() + 9 * 3600e3).toISOString();
const now = kst.slice(0, 10), nowTs = kst.slice(0, 19) + '+09:00';
const out = { source: '국가법령정보센터(https://www.law.go.kr) 현행 행정규칙: 고용노동부 훈령·예규·고시·공고', checkedAt: nowTs, group: '고용노동부 훈령·예규', laws: [] };
const report = { checkedAt: nowTs, listed: 0, changed: [], unchanged: 0, failed: [] };

const rows = await list();
const picked = rows.filter(r => KINDS.includes(r.kind));
// 법령 조문이 위임한 행정규칙(admdeleg.json, fetch-admdelegates.mjs) 중 위 목록에 없는 것(다른 부처 소관 등)도 받습니다.
const deleg = (() => { try { return JSON.parse(fs.readFileSync(path.join(outDir, 'admdeleg.json'), 'utf8')).rules || {}; } catch { return {}; } })();
const have = new Set(rows.map(r => r.seq));
for (const [seq, x] of Object.entries(deleg)) if (!have.has(seq)) picked.push({ seq, name: x.name, kind: '', no: '', date: '', ef: '', rvs: '', deleg: true });
picked.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
report.listed = picked.length;
const usedIds = new Set();
// 예전 목록에서 두 행정규칙이 한 파일을 같이 쓰던 것은 다시 받습니다.
const dupIds = new Set((prev?.laws || []).map(x => x.id).filter((x, i, arr) => arr.indexOf(x) !== i));
for (const r of picked) {
  try {
    const old = [...prevById.values()].find(x => x.admRulSeq === r.seq);
    // 같은 파일 이름을 이미 다른 행정규칙이 쓰고 있으면(예전 판의 겹침) 다시 받습니다.
    if (!force && old && !usedIds.has(old.id) && !dupIds.has(old.id) && fs.existsSync(path.join(outDir, old.id + '.json'))) {
      usedIds.add(old.id); out.laws.push({ ...old, checkedAt: nowTs }); report.unchanged++; continue;
    }
    const { m, html } = await body(r.seq);
    if (!m.admRulId) throw new Error('행정규칙 정보를 찾지 못함');
    // 파일 이름은 A<행정규칙ID>. 같은 ID를 쓰는 현행 행정규칙이 여럿이면(예: 연도별 최저임금 고시) 뒤의 것은 일련번호를 붙입니다.
    let id = 'A' + m.admRulId;
    if (usedIds.has(id)) id += '-' + r.seq;
    usedIds.add(id);
    const p = parse(html, m);
    let articles = p.articles;
    if (!articles.length) {
      const t = wholeText(html);
      if (!t) throw new Error('본문을 찾지 못함');
      articles = [{ k: '0-0', no: '본문', title: '', ch: '', text: t }];
    }
    // 종류·소관: 목록의 「고용노동부고시」 등, 위임 목록에서 온 것은 머리글 「[보건복지부고시 제…호, …]」에서 읽습니다.
    const kf = r.kind || ((p.head.match(/\]\s*\[([^\s,\]]+)/) || [])[1] || '');
    const km = kf.match(/^(.*?)(훈령|예규|고시|공고)$/);
    const kind = km ? km[2] : '기타', org = km && km[1] ? km[1] : (kf || '');
    if (r.deleg && !r.name) r.name = (html.match(/<h2[^>]*>\s*([^<]+?)\s*<\/h2>/) || [])[1] || m.name || r.seq;
    const url = BASE + '/LSW/admRulInfoP.do?admRulSeq=' + r.seq;
    const data = {
      id, name: r.name, kind, org, admRulSeq: r.seq, admRulId: m.admRulId, ancYd: m.prmlYd, ancNo: r.no, efYd: m.efYd,
      head: p.head || `[시행 ${r.ef}] [${r.kind} ${r.no}, ${r.date}, ${r.rvs}]`, url, fetchedAt: now,
      articles, addenda: p.addenda, tables: []
    };
    fs.writeFileSync(path.join(outDir, id + '.json'), JSON.stringify(data));
    const updatedAt = old ? old.updatedAt : nowTs;   // 새로 담았거나 바뀐 때(화면의 New 표시)
    out.laws.push({ id, name: r.name, kind, org, ...(r.deleg ? { deleg: true } : {}), admRulSeq: r.seq, ancYd: m.prmlYd, ancNo: r.no, efYd: m.efYd, head: data.head, url, fetchedAt: now, updatedAt, checkedAt: nowTs, articles: articles.length, bytes: fs.statSync(path.join(outDir, id + '.json')).size });
    report.changed.push({ name: r.name, head: data.head, prev: old ? old.head : null, articles: articles.length });
    console.error('받음', r.name, data.head, '조문', articles.length);
  } catch (e) {
    report.failed.push({ name: r.name, error: String(e.message || e) });
    console.error('실패', r.name, e.message || e);
    const old = [...prevById.values()].find(x => x.name === r.name);
    if (old) out.laws.push(old);
  }
  await sleep(500);
}
fs.writeFileSync(idxFile, JSON.stringify(out, null, 1));
console.log('REPORT=' + JSON.stringify(report));
