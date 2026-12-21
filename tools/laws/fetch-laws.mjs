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
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(process.env.NLRC_TOOL_DIR ? path.join(process.env.NLRC_TOOL_DIR, 'x.js') : import.meta.url);
const { JSDOM } = require('jsdom');

const outDir = path.resolve(process.argv[2] || path.join(here, '../../docs/laws'));
const force = process.argv.includes('--force');
const BASE = 'https://www.law.go.kr';
const list = JSON.parse(fs.readFileSync(path.join(here, 'law-list.json'), 'utf8'));
fs.mkdirSync(outDir, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, opt = {}) {
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(120000) });
      if (r.ok) return await r.text();
      last = new Error('HTTP ' + r.status + ' ' + url);
    } catch (e) { last = e; }
    await sleep(3000 * (i + 1));
  }
  throw last;
}
const clean = s => (s || '').replace(/\u00a0/g, ' ').replace(/[ \t\r\n]+/g, ' ').trim();
const ymd = s => s && s.length === 8 ? `${s.slice(0, 4)}. ${+s.slice(4, 6)}. ${+s.slice(6)}.` : '';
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

function parse(html, m) {
  const doc = new JSDOM(html).window.document;
  // 머리글: 법령명 아래 "[시행 …] [법률 제…호, …, 일부개정]"
  const all = clean(doc.body.textContent);
  const hm = all.match(/\[시행\s*[^\]]+\]\s*\[[^\]]+\]/);
  const head = hm ? clean(hm[0]) : '';
  const articles = [];
  let chapter = '';
  const lvl = [];
  // 본문 영역: 부칙 영역(#arDivArea) 앞까지
  const anchors = [...doc.querySelectorAll('a[name]')];
  const arArea = doc.querySelector('#arDivArea');
  for (const a of anchors) {
    if (arArea && arArea.contains(a)) break;
    const nm = a.getAttribute('name');
    const box = a.nextElementSibling;
    if (!box || !box.classList.contains('pgroup')) continue;
    if (/^pjuk:/.test(nm)) {
      const g = box.querySelector('.gtit');
      if (g) {
        const t = clean(g.textContent);
        // 편·장·절·관: 상위 단계가 바뀌면 하위 단계는 지웁니다
        const lv = ['편', '장', '절', '관'].indexOf((t.match(/^제\d+(?:의\d+)?\s*(편|장|절|관)/) || [])[1]);
        if (lv >= 0) { lvl.length = lv; lvl[lv] = t; } else { lvl.length = 0; lvl[0] = t; }
        chapter = lvl.filter(Boolean).join(' > ');
      }
      continue;
    }
    const jm = nm.match(/^J(\d+):(\d+)$/);
    if (!jm) continue;
    const con = box.querySelector('.lawcon');
    if (!con) continue;
    const ps = [...con.querySelectorAll('p')].map(p => {
      p.querySelectorAll('input').forEach(i => i.remove());
      return clean(p.textContent);
    }).filter(Boolean);
    if (!ps.length) continue;
    const label = clean(con.querySelector('label')?.textContent || '');
    const lm = label.match(/^(제\d+조(?:의\d+)?)\s*(?:\((.*)\))?$/);
    const no = lm ? lm[1] : `제${jm[1]}조` + (+jm[2] ? `의${jm[2]}` : '');
    const title = lm && lm[2] ? lm[2] : '';
    if (label && ps[0].startsWith(label)) ps[0] = clean(ps[0].slice(label.length));
    if (!ps[0]) ps.shift();
    articles.push({ k: `${jm[1]}-${jm[2]}`, no, title, ch: chapter, text: ps.join('\n') });
  }
  // 부칙
  const addenda = [];
  if (arArea) {
    for (const g of arArea.querySelectorAll(':scope > .pgroup')) {
      const tp = g.querySelector('p.pty3');
      const title = tp ? clean(tp.textContent).replace(/^부\s*칙/, '부칙') : '부칙';
      const lines = [...g.querySelectorAll('p')].filter(p => p !== tp).map(p => clean(p.textContent)).filter(Boolean);
      addenda.push({ title, text: lines.join('\n') });
    }
  }
  // 별표·서식(제목과 원문 링크만)
  const tables = [];
  for (const a of doc.querySelectorAll('.pconfile a.blu')) {
    const t = clean(a.textContent);
    const id = (a.getAttribute('onclick') || '').match(/bylInfoDiv\('(\d+)'\)/);
    if (t && id && !tables.some(x => x.bylSeq === id[1])) tables.push({ title: t, bylSeq: id[1] });
  }
  return { head, articles, addenda, tables };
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
    for (const suf of ['', ' 시행령', ' 시행규칙']) {
      const name = base + suf;
      try {
        const m = await meta(name);
        if (!m) { if (!suf) report.missing.push(name); continue; }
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
            id, name: m.name, kind: kindOf(m.name), lsiSeq: m.lsiSeq, lsId: m.lsId,
            ancYd: m.ancYd, ancNo: m.ancNo, efYd: m.efYd, head: p.head,
            url: BASE + '/법령/' + encodeURIComponent(m.name),
            fetchedAt: now, articles: p.articles, addenda: p.addenda,
            tables: p.tables.map(t => ({ title: t.title, url: `${BASE}/LSW/lsBylInfoPLinkR.do?bylSeq=${t.bylSeq}&lsiSeq=${m.lsiSeq}&viewerPopYn=Y` }))
          };
          fs.writeFileSync(file, JSON.stringify(data));
          rec = { id, name: m.name, kind: data.kind, lsiSeq: m.lsiSeq, ancYd: m.ancYd, ancNo: m.ancNo, efYd: m.efYd, head: p.head, url: data.url, fetchedAt: now, checkedAt: nowTs, articles: p.articles.length, bytes: fs.statSync(file).size };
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
