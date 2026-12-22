// 국가법령정보센터(www.law.go.kr)에서 현행 노동관계법령 본문을 받아 docs/laws/ 에 조문 단위 JSON으로 저장합니다.
//
// 사용법:
//   NODE_USE_ENV_PROXY=1 NLRC_TOOL_DIR=/home/user/nlrc-tool node tools/laws/fetch-laws.mjs docs/laws
//   (NLRC_TOOL_DIR: jsdom 이 설치된 폴더. 없으면 이 스크립트 위치의 node_modules 를 찾습니다.)
//
// 동작:
//   1) tools/laws/law-list.json 의 법령명마다 법률·시행령·시행규칙의 현행본 정보를
//      https://www.law.go.kr/법령/<법령명> 화면에서 읽습니다(lsiSeq, 공포일, 공포번호, 시행일).
//   2) 본문은 같은 화면이 불러오는 lsInfoR.do 를 받아 조문·부칙·별표 목록으로 나눕니다.
//   3) 이전에 받은 파일과 lsiSeq·시행일이 같으면 다시 받지 않습니다(--force 로 전부 다시 받기).
//   4) docs/laws/index.json(목록)과 docs/laws/<법령ID>.json(본문)을 씁니다.
//   index.json 의 checkedAt(한국시간)이 화면 오른쪽 위 「최종 확인 시점」입니다. 바뀐 법령이 없어도 매번 갱신됩니다.
//   마지막 줄 REPORT=JSON 에 바뀐 법령 목록이 나옵니다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, sleep, get, clean, parse } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

const outDir = path.resolve(process.argv[2] || path.join(here, '../../docs/laws'));
const force = process.argv.includes('--force');
const list = JSON.parse(fs.readFileSync(path.join(here, 'law-list.json'), 'utf8'));
fs.mkdirSync(outDir, { recursive: true });

const kindOf = nm => / 시행규칙$/.test(nm) ? '시행규칙' : / 시행령$/.test(nm) ? '시행령' : '법률';

// 법령 화면에서 현행본 정보 읽기. 해당 법령이 없으면 null.
async function meta(name) {
  const url = BASE + '/법령/' + encodeURIComponent(name);
  const h = await get(url);
  const v = id => { const m = h.match(new RegExp('id="' + id + '"[^>]*value="([^"]*)"')); return m ? m[1] : ''; };
  const lsNm = v('lsNm');
  if (!lsNm || lsNm.replace(/\s/g, '') !== name.replace(/\s/g, '')) return null;
  return { name: lsNm, lsiSeq: v('lsiSeq'), ancYd: v('ancYd'), ancNo: v('ancNo'), efYd: v('frm_efYd'), lsId: v('lsId'), chrClsCd: v('lsBdyChrCls') || '010202' };
}

// 본문 받기
async function body(m) {
  const ref = BASE + '/LSW/lsInfoP.do?lsiSeq=' + m.lsiSeq;
  const res = await fetch(ref, { signal: AbortSignal.timeout(120000) });
  const cookie = (res.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
  await res.text();
  const q = new URLSearchParams({ lsiSeq: m.lsiSeq, efYd: m.efYd, chrClsCd: m.chrClsCd, urlMode: 'lsInfoP', viewCls: 'lsInfoP', ancYnChk: '0' });
  return get(BASE + '/LSW/lsInfoR.do?' + q, { headers: { Referer: ref, 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie } });
}

const prevIndex = (() => { try { return JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8')); } catch { return null; } })();
const prevById = new Map((prevIndex?.laws || []).map(x => [x.id, x]));
const kst = new Date(Date.now() + 9 * 3600e3).toISOString();
const now = kst.slice(0, 10);                       // 받은 날(법령별)
const nowTs = kst.slice(0, 19) + '+09:00';          // 최종 확인 시점(한국시간). 화면 오른쪽 위에 표시됩니다.
const out = { source: '국가법령정보센터(https://www.law.go.kr) 현행 법령', checkedAt: nowTs, groups: [], laws: [] };
const report = { checkedAt: nowTs, changed: [], unchanged: 0, missing: [], failed: [] };

for (const g of list.groups) {
  const grp = { group: g.group, laws: [] };
  for (const base of g.laws) {
    const fam = { name: base, items: [] };
    // 법률·시행령·시행규칙, 그리고 law-list.json 의 extras(이름이 「… 시행규칙」이 아닌 하위 부령. 예: 산업안전보건기준에 관한 규칙)
    const parts = [{ suf: '' }, { suf: ' 시행령' }, { suf: ' 시행규칙' }].map(x => ({ ...x, name: base + x.suf }))
      .concat((list.extras?.[base] || []).map(e => ({ suf: ' 시행규칙', name: e.name, extra: e })));
    for (const { suf, name, extra } of parts) {
      try {
        const m = await meta(name);
        if (!m) { if (!suf || extra) report.missing.push(name); continue; }
        const id = m.lsId + (suf === ' 시행령' ? 'D' : suf === ' 시행규칙' ? 'R' : 'L');
        const file = path.join(outDir, id + '.json');
        const prev = prevById.get(id);
        let rec;
        if (!force && prev && prev.lsiSeq === m.lsiSeq && prev.efYd === m.efYd && fs.existsSync(file)) {
          rec = prev; rec.checkedAt = nowTs; report.unchanged++;
        } else {
          const p = parse(await body(m), m);
          if (!p.articles.length) throw new Error('조문을 찾지 못함');
          const data = {
            id, name: m.name, kind: extra ? '시행규칙' : kindOf(m.name), lsiSeq: m.lsiSeq, lsId: m.lsId,
            ...(extra ? { parent: base, short: extra.short || m.name } : {}),
            ancYd: m.ancYd, ancNo: m.ancNo, efYd: m.efYd, head: p.head,
            url: BASE + '/법령/' + encodeURIComponent(m.name),
            fetchedAt: now, articles: p.articles, addenda: p.addenda,
            tables: p.tables.map(t => ({ title: t.title, url: `${BASE}/LSW/lsBylInfoPLinkR.do?bylSeq=${t.bylSeq}&lsiSeq=${m.lsiSeq}&viewerPopYn=Y` }))
          };
          fs.writeFileSync(file, JSON.stringify(data));
          // 새로 담았거나 개정본으로 바뀐 때(화면의 New 표시). 같은 본을 --force 로 다시 받은 것은 바뀐 것이 아닙니다.
          const updatedAt = prev && prev.lsiSeq === m.lsiSeq && prev.efYd === m.efYd ? prev.updatedAt : nowTs;
          rec = { id, name: m.name, kind: data.kind, ...(extra ? { parent: base, short: data.short } : {}), lsiSeq: m.lsiSeq, ancYd: m.ancYd, ancNo: m.ancNo, efYd: m.efYd, head: p.head, url: data.url, fetchedAt: now, updatedAt, checkedAt: nowTs, articles: p.articles.length, bytes: fs.statSync(file).size };
          report.changed.push({ name: m.name, head: p.head, prev: prev ? prev.head : null, articles: p.articles.length });
          console.error('받음', m.name, p.head, '조문', p.articles.length);
        }
        out.laws.push(rec);
        fam.items.push(id);
      } catch (e) {
        report.failed.push({ name, error: String(e.message || e) });
        console.error('실패', name, e.message || e);
        const prev = [...prevById.values()].find(x => x.name === name);
        if (prev) { out.laws.push(prev); fam.items.push(prev.id); }
      }
      await sleep(500);
    }
    if (fam.items.length) grp.laws.push(fam);
  }
  out.groups.push(grp);
}
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(out, null, 1));
console.log('REPORT=' + JSON.stringify(report));
