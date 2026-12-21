// fetch-laws.mjs · fetch-admrules.mjs 가 함께 쓰는 도구(내려받기, 조문 나누기)
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(process.env.NLRC_TOOL_DIR ? path.join(process.env.NLRC_TOOL_DIR, 'x.js') : import.meta.url);
const { JSDOM } = require('jsdom');
export const BASE = 'https://www.law.go.kr';
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function get(url, opt = {}) {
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
export const clean = s => (s || '').replace(/\u00a0/g, ' ').replace(/[ \t\r\n]+/g, ' ').trim();
export const ymd = s => s && s.length === 8 ? `${s.slice(0, 4)}. ${+s.slice(4, 6)}. ${+s.slice(6)}.` : '';

export function parse(html, m) {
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
    const jm = nm.match(/^J(\d+):(\d+)$/) || nm.match(/^J(\d+)-(\d+):\d+$/); // 법령 J23:2, 행정규칙 J23-2:0
    if (!jm) continue;
    const con = box.querySelector('.lawcon');
    if (!con) continue;
    const ps = [...con.querySelectorAll('p')].map(p => {
      p.querySelectorAll('input').forEach(i => i.remove());
      // 위임 링크(대통령령·고용노동부령 등 → 하위법령 조문): 표시문자로 감싸 두었다가 아래에서 위치로 바꿉니다
      p.querySelectorAll('a[onclick*="fncLsPttnLinkPop"]').forEach(a => {
        const m = a.getAttribute('onclick').match(/fncLsPttnLinkPop\('(\d+)'\)/);
        if (m && a.textContent.trim()) a.textContent = '\u0005' + m[1] + '\u0006' + a.textContent.trim() + '\u0007';
      });
      return clean(p.textContent);
    }).filter(Boolean);
    if (!ps.length) continue;
    const label = clean(con.querySelector('label')?.textContent || '');
    const lm = label.match(/^(제\d+조(?:의\d+)?)\s*(?:\((.*)\))?$/);
    const no = lm ? lm[1] : `제${jm[1]}조` + (+jm[2] ? `의${jm[2]}` : '');
    const title = lm && lm[2] ? lm[2] : '';
    if (label && ps[0].startsWith(label)) ps[0] = clean(ps[0].slice(label.length));
    if (!ps[0]) ps.shift();
    // 표시문자를 빼고 링크 위치를 [시작, 길이, 연결번호]로 남깁니다
    let raw = ps.join('\n'), text = '', links = [];
    raw.replace(/([^\u0005]*)(?:\u0005(\d+)\u0006([^\u0007]*)\u0007)?/g, (all, pre, seq, t) => {
      text += pre; if (seq) { links.push([text.length, t.length, seq]); text += t; } return '';
    });
    const art = { k: `${jm[1]}-${jm[2]}`, no, title, ch: chapter, text };
    if (links.length) art.links = links;
    articles.push(art);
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

