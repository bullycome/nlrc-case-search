// 「최근 노동이슈 › 주요 정책 동향」 자료를 만듭니다.
//   node tools/issues/policy.mjs <docs 폴더>
// tools/issues/policies.json 에 적힌 정책마다
//   1) 국회 의안정보(열린국회정보 공개 API)에서 법안별 발의·회부·상정·의결·공포 날짜를 읽고,
//   2) docs/issues/daily/*.json 에 실린 고용노동부 글 가운데 제목이 맞는 것을 붙여
// docs/issues/policy.json 을 씁니다. 날짜와 결과는 국회·고용노동부 기록에 있는 것만 옮기고, 지어내지 않습니다.
// 국회 자료를 읽지 못한 법안은 지난번에 읽은 값을 그대로 두고 failed 에 적습니다.
// 마지막 줄 REPORT=JSON 이 결과입니다.
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://open.assembly.go.kr/portal/openapi/';
const UA = 'Mozilla/5.0 (compatible; nlrc-case-search policy updater)';
const STAGES = ['발의', '소관위 회부', '소관위 상정', '소관위 의결', '법사위 회부', '본회의 의결', '공포'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kstIso = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00';
const readJson = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return dflt; } };

async function api(name, params) {
  const u = new URL(API + name);
  for (const [k, v] of Object.entries({ Type: 'json', pIndex: 1, pSize: 5, ...params })) u.searchParams.set(k, v);
  let last;
  for (let i = 0; i < 5; i++) {  // 국회 API 는 가끔 응답 없이 끊겨 넉넉히 다시 시도합니다
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = JSON.parse(await r.text());
      if (j[name]) return j[name][1].row || [];
      if (j.RESULT && j.RESULT.CODE === 'INFO-200') return [];  // 해당 자료 없음
      throw new Error((j.RESULT && j.RESULT.MESSAGE) || '응답 형식이 다름');
    } catch (e) { last = e; await sleep(3000 * (i + 1)); }
  }
  throw new Error(name + ' ' + JSON.stringify(params) + ': ' + (last && last.message));
}

// 의안번호 → 의안 기본정보(제22대). 공개 API 는 한 번에 5건까지만 주므로 의안번호로 한 건씩 읽습니다.
async function billByNo(no) {
  const rows = await api('nzmimeepazxkubdpn', { AGE: 22, BILL_NO: no });
  return rows[0] || null;
}
async function billDetail(id) {
  const rows = await api('BILLINFODETAIL', { BILL_ID: id });
  return rows[0] || null;
}

function billRecord(base, det) {
  const v = (k) => (det && det[k]) || null;
  const committee = v('JRCMIT_NM') || base.COMMITTEE || '';
  const c = committee;
  const ev = [];
  const add = (date, stage, text, extra) => { if (date) ev.push({ date, stage, text, ...extra }); };
  add(v('PPSL_DT') || base.PROPOSE_DT, 0, '발의');
  add(v('JRCMIT_CMMT_DT') || base.COMMITTEE_DT, 1, c ? c + ' 회부' : '소관위원회 회부');
  add(v('JRCMIT_PRSNT_DT') || base.CMT_PRESENT_DT, 2, c ? c + ' 상정' : '소관위원회 상정');
  const cRes = v('JRCMIT_PROC_RSLT') || base.CMT_PROC_RESULT_CD;
  add(v('JRCMIT_PROC_DT') || base.CMT_PROC_DT, 3, (c || '소관위원회') + ' 처리' + (cRes ? '(' + cRes + ')' : ''));
  add(v('LAW_CMMT_DT') || base.LAW_SUBMIT_DT, 4, '법제사법위원회 회부');
  add(v('LAW_PRSNT_DT') || base.LAW_PRESENT_DT, 4, '법제사법위원회 상정');
  const lRes = v('LAW_PROC_RSLT') || base.LAW_PROC_RESULT_CD;
  add(v('LAW_PROC_DT') || base.LAW_PROC_DT, 4, '법제사법위원회 처리' + (lRes ? '(' + lRes + ')' : ''));
  add(v('RGS_PRSNT_DT'), 4, '본회의 상정');
  const pRes = v('RGS_CONF_RSLT') || base.PROC_RESULT;
  add(v('RGS_RSLN_DT') || base.PROC_DT, 5, '본회의 처리' + (pRes ? '(' + pRes + ')' : ''));
  add(v('GVRN_TRSF_DT'), 5, '정부 이송');
  add(v('PROM_DT'), 6, '공포' + (v('PROM_LAW_NM') ? '(' + v('PROM_LAW_NM') + (v('PROM_NO') ? ' 제' + v('PROM_NO') + '호' : '') + ')' : ''));
  // 대안반영폐기·폐기·철회처럼 법안 자체가 끝난 경우는 단계 계산에서 그 법안을 '종료'로 봅니다.
  const ended = [cRes, lRes, pRes].some((r) => r && /폐기|철회|부결/.test(r));
  const stage = ev.length ? Math.max(...ev.filter((e) => !/폐기|철회|부결/.test(e.text)).map((e) => e.stage), 0) : 0;
  return {
    no: String(base.BILL_NO), id: base.BILL_ID, name: base.BILL_NAME, proposer: base.PROPOSER,
    committee: c, url: 'https://likms.assembly.go.kr/bill/billDetail.do?billId=' + encodeURIComponent(base.BILL_ID),
    stage, ended, endedText: ended ? [pRes, lRes, cRes].find((r) => r && /폐기|철회|부결/.test(r)) : '', events: ev,
  };
}

function moelEvents(docs, re) {
  const dir = path.join(docs, 'issues', 'daily');
  const out = new Map();
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
  for (const f of files) {
    const d = readJson(path.join(dir, f), {});
    for (const [k, rows] of Object.entries(d.moel || {})) {
      if (!['report', 'explain', 'policy', 'lawmaking'].includes(k) || !Array.isArray(rows)) continue;
      for (const r of rows) if (r && r.url && r.title && re.test(r.title) && !out.has(r.url)) out.set(r.url, { date: r.date, text: r.title, url: r.url, board: k });
    }
  }
  return [...out.values()];
}

const BOARD = { report: '고용노동부 보도자료', explain: '고용노동부 설명자료', policy: '고용노동부 정책자료', lawmaking: '고용노동부 입법·행정예고' };

async function main() {
  const docs = process.argv[2] || 'docs';
  const def = readJson(path.join(path.dirname(new URL(import.meta.url).pathname), 'policies.json'), null);
  if (!def) throw new Error('policies.json 을 읽지 못함');
  const outFile = path.join(docs, 'issues', 'policy.json');
  const prev = readJson(outFile, { policies: [] });
  const prevBills = new Map();
  for (const p of prev.policies || []) for (const b of p.bills || []) prevBills.set(b.no, b);
  const failed = [];
  const report = { policies: [] };
  const policies = [];
  for (const p of def.policies) {
    const nos = new Set(p.billNos || []);
    for (const b of (prev.policies || []).find((x) => x.id === p.id)?.bills || []) if (b.auto) nos.add(b.no);
    const auto = new Set([...nos].filter((n) => !(p.billNos || []).includes(n)));
    // 새 법안 찾기: 법안 이름에 정해 둔 말이 들어간 최근 법안(공개 API 가 주는 최근 5건)
    for (const w of p.watch || []) {
      try {
        const rows = await api('nzmimeepazxkubdpn', { AGE: 22, BILL_NAME: w.BILL_NAME });
        for (const r of rows) if (new RegExp(w.re).test(r.BILL_NAME) && !nos.has(String(r.BILL_NO))) { nos.add(String(r.BILL_NO)); auto.add(String(r.BILL_NO)); }
      } catch (e) { failed.push({ policy: p.id, what: '새 법안 찾기(' + w.BILL_NAME + ')', error: e.message }); }
    }
    const bills = [];
    for (const no of nos) {
      try {
        const base = await billByNo(no);
        if (!base) throw new Error('의안번호 ' + no + ' 없음');
        let det = null;
        try { det = await billDetail(base.BILL_ID); } catch (e) { /* 상세가 안 오면 기본정보만으로 */ }
        const rec = billRecord(base, det);
        if (auto.has(no)) rec.auto = true;
        if (p.basis && p.basis[no]) rec.basis = p.basis[no];
        bills.push(rec);
      } catch (e) {
        failed.push({ policy: p.id, what: '의안 ' + no, error: e.message });
        if (prevBills.has(no)) bills.push({ ...prevBills.get(no), stale: true });
      }
    }
    bills.sort((a, b) => (a.events[0]?.date || '').localeCompare(b.events[0]?.date || ''));
    let re = null; try { re = p.moel ? new RegExp(p.moel) : null; } catch { re = null; }
    const moel = re ? moelEvents(docs, re) : [];
    // 시점별 동향: 법안 단계 기록 + 고용노동부 글. 최신이 위로.
    const timeline = [];
    for (const b of bills) for (const e of b.events) timeline.push({ date: e.date, kind: 'bill', stage: e.stage, text: e.text, bill: b.no, url: b.url });
    for (const m of moel) timeline.push({ date: m.date, kind: 'moel', text: m.text, src: BOARD[m.board] || '고용노동부', url: m.url });
    timeline.sort((a, b) => b.date.localeCompare(a.date) || (b.stage ?? -1) - (a.stage ?? -1));
    const live = bills.filter((b) => !b.ended);
    const stage = bills.length ? Math.max(...(live.length ? live : bills).map((b) => b.stage)) : -1;
    policies.push({ id: p.id, title: p.title, law: p.law, stage, stageName: stage >= 0 ? STAGES[stage] : '', empty: bills.length ? '' : (p.empty || ''), bills, timeline, last: timeline[0] || null });
    report.policies.push({ id: p.id, bills: bills.length, stage: stage >= 0 ? STAGES[stage] : '-', last: timeline[0] ? timeline[0].date + ' ' + timeline[0].text : '' });
  }
  const out = { checkedAt: kstIso(new Date()), stages: STAGES, source: '국회 의안정보(열린국회정보 공개 API)·고용노동부 누리집', policies, failed };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
  report.failed = failed;
  console.log('REPORT=' + JSON.stringify(report));
}

main().catch((e) => { console.error(e); console.log('REPORT=' + JSON.stringify({ error: e.message })); process.exit(1); });
