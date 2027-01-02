// 로그인 화면의 「공지·업데이트」(docs/updates.json)에 한 줄을 더합니다. 같은 날짜·같은 내용은 한 번만 들어갑니다.
// 사용법: node tools/add-update.mjs <기능|자료|안내> "내용" [YYYY-MM-DD, 기본: 오늘(한국시간)]
// 예: node tools/add-update.mjs 자료 "노동위원회 사례 12건 추가"
// 90일이 지난 항목은 지웁니다.
//
// 작성 기준(노무사님 요청, 2026-12-25). 아래 RULES 에 있고, 길이와 기능 형식이 맞지 않으면 저장하지 않습니다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX = 45;
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs/updates.json');
const RULES = `작성 기준
- 기능: 새 탭이나 시스템을 열었을 때만 「이름」 오픈 이라고 적습니다. 이름·모양·배치 변경, 문구 정리, 정확도 개선, 오류 수정, 기존 화면에 더한 작은 기능은 적지 않습니다.
- 자료: 무엇이 몇 건 늘거나 개정됐는지만 적습니다. 예) 고용노동부 고시 266건 추가 / 근로기준법 시행령 개정 반영(2026. 12. 7.)
- 안내: 이용약관 변경처럼 이용자에게 꼭 알려야 하는 것만 적습니다.
- 한 줄 ${MAX}자 안. 전체 건수, 사용 방법, 화면 설명은 붙이지 않습니다.
- 뉴스·판례·해석 건수는 팝업이 자동으로 보여 주므로 적지 않습니다. 관리자 화면 변경도 적지 않습니다.
- 로그인하지 않은 사람도 로그인 화면에서 봅니다. 공개하면 안 되는 내용(관리자만 보는 탭 등)은 적지 않습니다.`;
const [type, text0, date0] = process.argv.slice(2), text = (text0 || '').trim();
const stop = why => { console.error(why + '\n\n사용법: node tools/add-update.mjs <기능|자료|안내> "내용" [YYYY-MM-DD]\n' + RULES); process.exit(1); };
if (!['기능', '자료', '안내'].includes(type) || !text) stop('종류와 내용을 적어 주세요.');
if (text.length > MAX) stop(`${text.length}자입니다. ${MAX}자 안으로 줄여 주세요.`);
if (type === '기능' && !/^「[^」]+」 오픈$/.test(text)) stop('기능은 「이름」 오픈 형식만 적습니다. 새로 연 탭이나 시스템이 아니면 적지 않습니다.');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const date = date0 || today;
const d = JSON.parse(fs.readFileSync(file, 'utf8'));
const cut = new Date(Date.parse(today) - 90 * 864e5).toISOString().slice(0, 10);
d.items = d.items.filter(x => x.date >= cut);
if (!d.items.some(x => x.date === date && x.text === text)) d.items.unshift({ date, type, text });
d.items.sort((a, b) => b.date.localeCompare(a.date));
fs.writeFileSync(file, JSON.stringify(d, null, 1) + '\n');
console.log('추가:', date, type, text);
