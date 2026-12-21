// 「업데이트 안내」 팝업(docs/updates.json)에 한 줄을 더합니다. 같은 날짜·같은 내용은 한 번만 들어갑니다.
// 사용법: node tools/add-update.mjs <기능|자료> "내용" [YYYY-MM-DD, 기본: 오늘(한국시간)]
// 예: node tools/add-update.mjs 자료 "노동위원회 사례 12건 추가"
// 관리자 화면(접속 통계 등)에 관한 변경은 적지 않습니다. 90일이 지난 항목은 지웁니다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs/updates.json');
const [type, text, date0] = process.argv.slice(2);
if (!['기능', '자료'].includes(type) || !text) { console.error('사용법: node tools/add-update.mjs <기능|자료> "내용" [YYYY-MM-DD]'); process.exit(1); }
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const date = date0 || today;
const d = JSON.parse(fs.readFileSync(file, 'utf8'));
const cut = new Date(Date.parse(today) - 90 * 864e5).toISOString().slice(0, 10);
d.items = d.items.filter(x => x.date >= cut);
if (!d.items.some(x => x.date === date && x.text === text.trim())) d.items.unshift({ date, type, text: text.trim() });
d.items.sort((a, b) => b.date.localeCompare(a.date));
fs.writeFileSync(file, JSON.stringify(d, null, 1) + '\n');
console.log('추가:', date, type, text.trim());
