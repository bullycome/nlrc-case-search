// 원본 PDF → 「원본 자료 보기」가 쓰는 암호화 파일(docs/guides/pdf/<자료>.bin)과 목록(index.json)
//   GUIDES_PW=<앱 비밀번호> node tools/guides/original.mjs <PDF 폴더> [docs 폴더]
//   PDF 이름은 docs.json 의 id 입니다. 내용이 그대로인 자료는 다시 만들지 않습니다.
// 파일 꼴: 256KB씩 끊어 조각마다 iv(12) + AES-256-GCM(조각). 앱은 보는 쪽에 필요한 조각만 받아서 풉니다. 조각 순서를 바꿔치기하지 못하게 번호를 함께 인증합니다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const [src, docs = 'docs'] = process.argv.slice(2), pw = process.env.GUIDES_PW;
if (!src || !pw) { console.error('쓰는 법: GUIDES_PW=… node tools/guides/original.mjs <PDF 폴더> [docs]'); process.exit(1); }
const salt = /EMBED_SALT="([^"]+)"/.exec(fs.readFileSync(path.join(docs, 'index.html'), 'utf8'))[1];
const key = crypto.pbkdf2Sync(pw, Buffer.from(salt, 'base64'), 250000, 32, 'sha256');
const old = fs.readFileSync(path.join(docs, 'guides/data.bin')), dc = crypto.createDecipheriv('aes-256-gcm', key, old.subarray(0, 12)).setAuthTag(old.subarray(-16));
try { dc.update(old.subarray(12, -16)); dc.final(); } catch { console.error('앱 비밀번호가 아닙니다.'); process.exit(1); }

const BLOCK = 256 * 1024, dir = path.join(docs, 'guides/pdf'), at = path.join(dir, 'index.json');
fs.mkdirSync(dir, { recursive: true });
const was = fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, 'utf8')) : {}, now = {};
const ids = JSON.parse(fs.readFileSync(new URL('docs.json', import.meta.url), 'utf8')).docs.map(d => d.id);
for (const id of ids) {
  const f = path.join(src, id + '.pdf');
  if (!fs.existsSync(f)) { if (was[id]) now[id] = was[id]; else console.log('PDF 없음:', id); continue; }
  const b = fs.readFileSync(f), md5 = crypto.createHash('md5').update(b).digest('hex');
  if (was[id]?.md5 === md5 && fs.existsSync(path.join(dir, id + '.bin'))) { now[id] = was[id]; continue; }
  const out = [];
  for (let i = 0; i * BLOCK < b.length; i++) {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(id + ':' + i));
    out.push(iv, c.update(b.subarray(i * BLOCK, (i + 1) * BLOCK)), c.final(), c.getAuthTag());
  }
  fs.writeFileSync(path.join(dir, id + '.bin'), Buffer.concat(out));
  // 쪽 크기 [[이어지는 쪽 수, 너비, 높이], …]: 받기 전에 자리를 잡아 두려고 적어 둡니다
  const s = JSON.parse(execFileSync('python3', ['-c', 'import sys,json,pymupdf\nd=pymupdf.open(sys.argv[1]);o=[]\nfor p in d:\n w,h=round(p.rect.width),round(p.rect.height)\n if o and o[-1][1:]==[w,h]: o[-1][0]+=1\n else: o.append([1,w,h])\nprint(json.dumps(o))', f], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n').pop());
  now[id] = { len: b.length, md5, s };
  console.log(id, (b.length / 1e6).toFixed(1) + 'MB', s.reduce((a, x) => a + x[0], 0) + '쪽');
}
for (const f of fs.readdirSync(dir)) if (f.endsWith('.bin') && !now[f.slice(0, -4)]) fs.unlinkSync(path.join(dir, f));
fs.writeFileSync(at, JSON.stringify(now) + '\n');
console.log(Object.keys(now).length + '종', (Object.values(now).reduce((a, x) => a + x.len, 0) / 1e6).toFixed(0) + 'MB');
