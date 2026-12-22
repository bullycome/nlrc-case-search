// 관리자 화면에서 익명 방문자 번호 옆에 보일 이름표를 암호화해 docs/names.json 으로 저장합니다.
// 사이트·저장소가 공개라서 이름은 평문으로 두지 않고, 관리자 비밀번호로만 풀리게 합니다(PBKDF2-SHA256 + AES-GCM).
// 사용: node tools/usage-log/names.mjs <이름표.json> <관리자 비밀번호> [docs/names.json]
//   이름표.json 예: {"72DF48":"홍길동","87E9D5":"김철수"}   ← 이 파일은 저장소에 올리지 마세요.
import { readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';

const [src, pw, out = 'docs/names.json'] = process.argv.slice(2);
if (!src || !pw) { console.error('사용: node tools/usage-log/names.mjs <이름표.json> <관리자 비밀번호> [docs/names.json]'); process.exit(1); }
const map = JSON.parse(readFileSync(src, 'utf8'));
for (const k of Object.keys(map)) if (!/^[0-9A-F]{6}$/.test(k)) throw new Error('방문자 번호는 16진수 6자리여야 합니다: ' + k);
const ITER = 600000;
const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(map)));
const b64 = (u) => Buffer.from(u).toString('base64');
writeFileSync(out, JSON.stringify({ v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(ct)) }) + '\n');
console.log(out + ' 에 ' + Object.keys(map).length + '명 저장');
