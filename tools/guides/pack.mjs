// units.json(units.py 결과)에 조문 연결·주의 표시를 붙이고 암호화해 docs/guides/data.bin 으로 만듭니다.
//   GUIDES_PW=<앱 비밀번호> node tools/guides/pack.mjs <units.json> [docs 폴더]
//   GUIDES_PW 는 환경변수로만 받습니다. 원문 자료는 공개 저장소에 평문으로 올리지 않습니다.
// 함께 하는 일
//   - 검색 지침(docs/guides/intent.json)의 낱말이 자료에 실제로 있는지, 적어 둔 조문이 docs/laws 에 있는지 검사
//   - 사람이 읽는 검색 지침 docs/guides/검색지침.md 생성
// 파일 꼴: iv(12) + AES-256-GCM(gzip(JSON)). 열쇠는 앱 첫 화면의 비밀번호로 만든 것(data.txt 와 같음).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const [src, docs = 'docs'] = process.argv.slice(2);
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const pw = process.env.GUIDES_PW;
if (!src || !pw) { console.error('쓰는 법: GUIDES_PW=… node tools/guides/pack.mjs units.json [docs]'); process.exit(1); }

// 앱 첫 화면과 같은 열쇠(index.html 의 EMBED_SALT, 250,000회). 사건 데이터 data.txt 가 풀리는지로 비밀번호를 확인합니다.
const salt = /EMBED_SALT="([^"]+)"/.exec(fs.readFileSync(path.join(docs, 'index.html'), 'utf8'))[1];
const k = crypto.pbkdf2Sync(pw, Buffer.from(salt, 'base64'), 250000, 32, 'sha256');
try {
  const u = Buffer.from(fs.readFileSync(path.join(docs, 'data.txt'), 'utf8'), 'base64');
  const dc = crypto.createDecipheriv('aes-256-gcm', k, u.subarray(0, 12)).setAuthTag(u.subarray(-16));
  dc.update(u.subarray(12, -16)); dc.final();
} catch { console.error('앱 비밀번호가 아닙니다.'); process.exit(1); }

const D = read(src), I = read(path.join(docs, 'guides/intent.json'));
const sq = s => s.toLowerCase().replace(/[\s·ㆍ․･⋅∙‧‘’“”'"｢｣「」『』()（）\[\]<>〈〉《》,.…\-‐‑–—~]/g, '');

// ---------- 조문 연결 ----------
const LAW = {};
const law = id => LAW[id] ??= (() => {
  const d = read(path.join(docs, 'laws', id + '.json')), m = {};
  for (const a of d.articles) {
    const ds = [...a.text.matchAll(/(?:개정|신설|전문개정|본조신설|삭제)\s?((?:\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.?,?\s?)+)/g)]
      .flatMap(x => [...x[1].matchAll(/(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})/g)]).map(x => `${x[1]}-${x[2].padStart(2, '0')}-${x[3].padStart(2, '0')}`);
    m[a.k] = { no: a.no, title: a.title, last: ds.sort().pop() || '' };
  }
  return { name: d.name, a: m };
})();
const alias = Object.keys(I.lawAlias).sort((a, b) => b.length - a.length);
const flat = s => s.replace(/[\s·ㆍ․･]/g, '');
const byFlat = Object.fromEntries(alias.map(a => [flat(a), I.lawAlias[a]]));
const nameRe = [...new Set(alias.map(flat))].sort((a, b) => b.length - a.length).join('|');
const REF = new RegExp(`(?<![가-힣])[｢「『]?(${nameRe})[｣」』]?(시행령|시행규칙)?(?:\\([^)]{0,30}\\))?제(\\d+)조(?:의(\\d+))?`, 'g');
const key = (n, s) => `${n}-${s || 0}`;
function refs(text) {
  const out = new Map(), t = flat(text);
  for (const m of t.matchAll(REF)) {
    const id = m[2] ? byFlat[m[1] + m[2]] : byFlat[m[1]];
    if (!id) continue;
    const k = key(m[3], m[4]);
    if (law(id).a[k]) out.set(id + '|' + k, [id, k]);
  }
  return [...out.values()];
}
const need = c => new RegExp(c);
const CA = I.cautions.map((c, i) => ({ ...c, i, r: need(c.re), n: c.need && need(c.need) }));

const count = { unit: 0, ref: 0, amended: 0 }, cau = I.cautions.map(() => 0);
for (const d of D.docs) for (const u of d.units) {
  const own = u.c?.length ? u.c.at(-1)[1] : '';
  const date = own || (d.date ? d.date + '-28' : '');
  count.unit++;
  if (date) {
    const rs = refs(u.t), keep = [], old = new Set();
    for (const [id, k] of rs) {
      if (I.fullRevision[id] && date < I.fullRevision[id]) { old.add(id); continue; }  // 전부개정 전 조문 번호는 잇지 않습니다
      const last = law(id).a[k].last;
      keep.push(last > date ? [id, k, last] : [id, k]);
    }
    if (keep.length) { u.a = keep.slice(0, 12); count.ref++; if (keep.some(x => x[2])) count.amended++; }
    if (old.size) u.v = [...old];
  }
  const s = sq(u.title + '\n' + u.t), hit = CA.filter(c => (date || c.only) && date < c.before && !(c.doc === d.id) && (!c.only || c.only === d.id) && c.r.test(s) && (!c.n || c.n.test(s)));
  if (hit.length) { u.w = hit.map(c => c.i); hit.forEach(c => cau[c.i]++); }
}
D.laws = {};
for (const id in LAW) D.laws[id] = { name: LAW[id].name, a: Object.fromEntries(Object.entries(LAW[id].a).map(([k, v]) => [k, [v.no, v.title]])) };

// ---------- 지침 검사 ----------
const all = sq(D.docs.flatMap(d => d.units.map(u => u.title + ' ' + u.t)).join(' '));
let bad = 0;
for (const c of I.concepts) {
  for (const f in c.find) if (!all.includes(sq(f))) { console.log('자료에 없는 말:', c.id, '→', f); bad++; }
  for (const l of c.law || []) {
    const m = /^(.+) (\d+)(?:의(\d+))?$/.exec(l), id = m && I.lawAlias[m[1]];
    if (!id || !law(id).a[key(m[2], m[3])]) { console.log('없는 조문:', c.id, '→', l); bad++; }
  }
  for (const k of c.cat || []) if (!D.cats.includes(k)) { console.log('없는 분류:', c.id, k); bad++; }
}
if (bad) { console.error(`지침에 고칠 곳 ${bad}개`); process.exit(1); }
const lawOf = l => { const m = /^(.+) (\d+)(?:의(\d+))?$/.exec(l), id = I.lawAlias[m[1]], a = law(id).a[key(m[2], m[3])]; return [id, key(m[2], m[3]), law(id).name, a.no, a.title]; };

// ---------- 사람이 읽는 지침 ----------
const url = u => encodeURI(u);
const md = ['# 자료 검색 지침', '',
  '「자료 검색(노동부 매뉴얼 등)」 탭이 질문의 취지를 읽고 자료를 고르는 규칙입니다. 이 문서는 `docs/guides/intent.json` 에서 만들어지므로, 고칠 때는 그 파일을 고친 뒤 `tools/guides/pack.mjs` 를 다시 돌립니다.', '',
  '## 1. 원칙', '', ...I.rules.map(([h, t], i) => `${i + 1}. **${h}.** ${t}`), '',
  '## 2. 묻는 유형', '', '| 유형 | 질문에 이런 말이 있으면 | 자료에서 함께 보는 말 |', '|---|---|---|', ...I.asks.map(a => `| ${a.label} | ${a.say.join(', ')} | ${a.find.join(', ')} |`), '',
  '## 3. 개념 사전', '', '질문에 왼쪽 말이 있으면 오른쪽 말을 같은 뜻으로 보고 함께 찾습니다. 조문은 이 앱의 노동관계법령 자료(국가법령정보센터 현행 법령)에 있는 것만 적었습니다.', '',
  '| 개념 | 질문의 말 | 자료에서 찾는 말 | 관련 조문 |', '|---|---|---|---|',
  ...I.concepts.map(c => `| ${c.id} | ${c.say.join(', ')} | ${Object.keys(c.find).join(', ')} | ${(c.law || []).map(l => { const x = lawOf(l); return `[${l.replace(/ (\d+)(의\d+)?$/, ' 제$1조$2')}](https://www.law.go.kr/법령/${encodeURIComponent(x[2])}/${encodeURIComponent(x[3])})`; }).join(', ')} |`), '',
  '## 4. 유효성 주의 표시', '', '아래 날짜 전의 자료에 해당 내용이 있으면 주의 표시를 붙입니다. 확인된 것만 넣었습니다.', '',
  ...I.cautions.map(c => `- **${c.id}**${c.before < '9' ? ` (${c.before} 전 자료)` : ''}: ${c.note}${c.url ? ` [근거](${url(c.url)})` : c.law ? ` [근거 조문](https://www.law.go.kr/법령/${encodeURIComponent(law(c.law[0]).name)}/${encodeURIComponent(law(c.law[0]).a[c.law[1]].no)})` : ''}${c.url2 ? `, [${c.url2[0]}](${c.url2[1]})` : ''}`),
  '- **회시 후 조문 개정**: 자료가 인용한 조문의 마지막 개정일이 자료 날짜보다 늦으면 그 조문과 개정일을 적습니다. 개정일은 현행 법령 조문에 적힌 「<개정 …>」에서 읽습니다.', ''].join('\n');
fs.writeFileSync(path.join(docs, 'guides/검색지침.md'), md);

// ---------- 암호화 ----------
const iv = crypto.randomBytes(12);
const c = crypto.createCipheriv('aes-256-gcm', k, iv);
const body = zlib.gzipSync(Buffer.from(JSON.stringify(D)), { level: 9 });
const out = Buffer.concat([iv, c.update(body), c.final(), c.getAuthTag()]);
fs.writeFileSync(path.join(docs, 'guides/data.bin'), out);
// ---------- 올라온 시각(화면의 New 표시) ----------
// 새 자료이거나 원본(md5)이 바뀐 자료만 지금 시각을 적고, 나머지는 그대로 둡니다. 지침만 고쳐 다시 만들 때는 바뀌지 않습니다.
const af = path.join(docs, 'guides/added.json'), was = fs.existsSync(af) ? read(af) : {};
const md5 = Object.fromEntries(read(new URL('docs.json', import.meta.url)).docs.map(d => [d.id, d.md5]));
const nowTs = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00';
fs.writeFileSync(af, JSON.stringify(Object.fromEntries(D.docs.map(({ id }) => [id, was[id] && was[id][1] === md5[id] ? was[id] : [nowTs, md5[id]]])), null, 1) + '\n');
console.log(`단위 ${count.unit}, 조문이 이어진 단위 ${count.ref}, 회시 후 개정된 조문이 있는 단위 ${count.amended}, data.bin ${(out.length / 1e6).toFixed(1)}MB`);
I.cautions.forEach((x, i) => console.log('  주의', x.id, cau[i]));
