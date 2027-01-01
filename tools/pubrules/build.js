// 공공기관 규정과 단체협약(알리오 공개자료)의 본문을 조로 나누어 docs/pubrules 에 넣습니다. 조 나누기는 화면과 같은 코드(docs/forms.js 의 split)를 씁니다.
// node tools/pubrules/build.js <plan.json> <본문 폴더> <규정을 받은 날 YYYY-MM-DD> <단체협약을 받은 날 YYYY-MM-DD>
// plan.json: [{ org, type, group, title, day, seq, note, files, pack }], 본문 폴더: <파일 이름>.json = { p: [쪽별 글], ocr }
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const [plan, dir, at, pactAt] = process.argv.slice(2), DOCS = path.join(__dirname, '../../docs'), OUT = path.join(DOCS, 'pubrules');
const G = ['취업규칙', '고용형태별', '복무근로시간', '보수급여', '복리후생', '퇴직', '징계상벌', '인사', '단체협약'], SHARD = 3.2e6;
// 여러 규정을 한 압축 파일로 올린 기관은 규정 이름으로 분류를 다시 정합니다
const REGROUP = [['취업규칙', /취업\s*규칙/], ['징계상벌', /징계|상벌|포상|문책/], ['퇴직', /퇴직/], ['보수급여', /급여|보수|수당|연봉|성과급|임금\s*피크|여비|호봉/], ['고용형태별', /계약직|공무직|기간제|별정|전문직원|파견근로|인턴|시간선택제|위촉|비정규직|업무지원직/], ['복무근로시간', /복무|근무|휴직|휴가|유연|행동|괴롭힘|성희롱|출장|여행|겸직|윤리|청렴|이해충돌/], ['복리후생', /학자금|휴대전화|기숙사|복지|건강/]];
// 예시로 적힌 주민등록번호 꼴의 숫자도 싣지 않습니다
const hide = s => s.replace(/(?<!\d)\d{6}(\s*-\s*)[1-8]\d{6}(?!\d)/g, '******$1*******');
const mail = s => s.replace(/[\w.+-]+@(?=[\w-]+\.)/g, '***@');      // 협약에 붙은 공문의 담당자 이메일

(async () => {
  const D = JSON.parse(fs.readFileSync(plan)), b = await chromium.launch(), pages = [];
  for (let i = 0; i < 4; i++) {
    const p = await b.newPage(); await p.setContent('<!doctype html><meta charset="utf-8"><div id="foot"></div>');
    await p.evaluate(() => { window.NLRC_VAULT = { onLock() { }, gate() { }, on() { } }; });
    for (const f of ['rules-check.js', 'forms.js']) await p.addScriptTag({ content: fs.readFileSync(path.join(DOCS, f), 'utf8') });
    pages.push(p);
  }
  const M = JSON.parse(fs.readFileSync(path.join(__dirname, 'ministries.json')));      // 기관명: [주무부처, 근거]
  const orgs = [...new Map(D.map(d => [d.org, d.type]))].map(o => [...o, (M[o[0]] || [''])[0]]).sort((a, b) => a[0].localeCompare(b[0], 'ko')), no = new Map(orgs.map((o, i) => [o[0], i]));
  D.forEach(d => { if (d.pack) d.group = (REGROUP.find(r => r[1].test(d.title)) || ['인사'])[0]; });
  D.sort((a, b) => G.indexOf(a.group) - G.indexOf(b.group) || no.get(a.org) - no.get(b.org) || a.title.localeCompare(b.title, 'ko') || (a.day < b.day ? 1 : -1));
  let next = 0;
  await Promise.all(pages.map(async p => {
    for (let i; (i = next) < D.length;) {
      next += 20; const part = D.slice(i, i + 20), T = part.map(d => {
        const R = d.files.map(f => JSON.parse(fs.readFileSync(path.join(dir, f + '.json')))); d.ocr = R.some(r => r.ocr);
        return R.flatMap(r => r.p || []).map(s => d.group === '단체협약' ? mail(hide(s)) : hide(s));
      });
      const A = await p.evaluate(T => T.map(t => /[가-힣]/.test(t.join('')) ? NLRC_FORMS.split(t).map(a => [a.no, a.title, a.text, a.extra, a.key]) : []), T);
      part.forEach((d, k) => { d.arts = A[k]; });
    }
  }));
  await b.close();
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const notes = [''], ALL = {}, keys = {}, shards = []; let cur = null, size = 0;
  const flush = () => { if (cur) { fs.writeFileSync(path.join(OUT, shards.length - 1 + '.gz'), zlib.gzipSync(JSON.stringify(cur), { level: 9 })); shards[shards.length - 1].push(Object.keys(cur).length); } cur = null; size = 0; };
  let g0 = '';
  const docs = D.map((d, i) => {
    const n = d.arts.reduce((s, a) => s + a[1].length + a[2].length, 0); let sh = -1;
    if (d.arts.length) {
      if (!cur || d.group !== g0 || size > SHARD) { flush(); cur = {}; shards.push([G.indexOf(d.group)]); g0 = d.group; }
      cur[i] = d.arts; size += n; sh = shards.length - 1;
      const K = keys[d.group] = keys[d.group] || {}; new Set(d.arts.map(a => a[4]).filter(Boolean)).forEach(k => { (K[k] = K[k] || new Set()).add(d.org); (ALL[k] = ALL[k] || new Set()).add(d.org); });
    }
    let t = notes.indexOf(d.note || ''); if (t < 0) t = notes.push(d.note) - 1;
    return [no.get(d.org), G.indexOf(d.group), d.title, d.day, d.seq, sh, t, d.ocr ? 1 : 0];
  });
  flush();
  // 두 기관 이상에 있는 조항만 고르는 칸에 보입니다. 나머지는 「직접 찾기」로 찾습니다
  // 맨 끝(분류 번호 9)은 「전체 규정·단체협약」
  const K = [...G.map(g => keys[g] || {}), ALL].map((o, i) => Object.entries(o).map(([k, s]) => [k, s.size]).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, i < G.length ? 150 : 200));
  fs.writeFileSync(path.join(OUT, 'index.gz'), zlib.gzipSync(JSON.stringify({ at, pactAt, groups: G, orgs, notes, shards: shards.map(s => s[0]), keys: K, docs }), { level: 9 }));
  console.log(docs.length, '건', orgs.length, '곳', shards.length, '묶음', docs.filter(d => d[5] < 0).length, '건 본문 없음');
})();
