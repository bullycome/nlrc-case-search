// 고용노동부 홈페이지 「행정해석(질의회시)」 게시판(www.moel.go.kr/info/publicdata/qnrinfo)의 본문 화면 하나를 읽습니다.
// fetch.mjs 가 쓰고, 따로 받아 둔 HTML 폴더를 작업 폴더로 옮길 때는 이렇게 돌립니다(담당자 이름·전화번호는 저장하지 않습니다).
//   node tools/interp/moel.mjs <HTML 폴더> <작업 폴더>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BOARD = 'https://www.moel.go.kr/info/publicdata/qnrinfo/';
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', apos: "'" };
// 게시판 본문에는 태그와 부호가 두 번 바뀌어 글자로 남은 것(<BR>, &nbsp;, &lt;1&gt;)이 있어 한 번 더 풉니다. <질의> 같은 본문 제목은 태그가 아니므로 그대로 둡니다.
export const clean = t => /<br\s*\/?>|&(#\d+|[a-z]+);/i.test(t) ? plain(t) : t;
const plain = h => h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li)>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, '')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m)
  .replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export function parseList(h) {
  return { total: +((/class="total">전체 <b>([\d,]+)/.exec(h) || [])[1] || '0').replace(/,/g, ''), ids: [...new Set([...h.matchAll(/qnrInfoView\.do\?qnr_uid=(\d+)/g)].map(m => m[1]))] };
}
export function parseView(h, id) {
  const box = h.slice(h.indexOf('board_view_wrap')), dd = Object.fromEntries([...box.matchAll(/<dt>([^<]*)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map(m => [m[1].trim(), plain(m[2])]));
  const b = /<div class="b_content">([\s\S]*?)<\/div>\s*(?:<!--|<div|<\/div|<dl)/.exec(box), t = b && /<textarea[^>]*>([\s\S]*?)<\/textarea>/.exec(b[1]), text = b ? plain(t ? t[1] : b[1]) : '';
  if (!dd['제목'] || !text) throw new Error('본문 없음 ' + id);
  return { id, title: dd['제목'], no: dd['문서번호'] || '', date: (/^\d{4}-\d\d-\d\d/.exec(dd['회시일자'] || '') || [''])[0], dept: dd['담당부서'] || '', posted: dd['등록일'] || '', text };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [from, work] = process.argv.slice(2), files = fs.readdirSync(from).filter(f => /^\d{16}\.html$/.test(f));
  fs.mkdirSync(path.join(work, 'b'), { recursive: true });
  const ids = files.map(f => f.slice(0, -5)), bad = [];
  for (const id of ids) try { fs.writeFileSync(path.join(work, 'b', id + '.json'), JSON.stringify(parseView(fs.readFileSync(path.join(from, id + '.html'), 'utf8'), id))); } catch (e) { bad.push(e.message); }
  const at = new Date(Math.min(...files.map(f => +fs.statSync(path.join(from, f)).mtime)) + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00';
  fs.writeFileSync(path.join(work, 'b.json'), JSON.stringify({ checkedAt: at, total: ids.length, ids, bad }));
  console.log('읽음', ids.length, '실패', bad, at);
}
