// 날짜별 새 건수 기록: { "2026-12-24": 7902, … }. 접속 첫 화면 「업데이트 안내」(docs/updates.js)가 읽습니다.
// 같은 날 여러 번 올리면 더하고, 새 건이 없으면 적지 않습니다. 30일이 지난 날짜는 지웁니다.
export function addCount(was, now, n) {
  const day = now.slice(0, 10), cut = new Date(Date.parse(day) - 30 * 864e5).toISOString().slice(0, 10);
  const out = Object.fromEntries(Object.entries(was || {}).filter(([d]) => d >= cut));
  if (n > 0) out[day] = (out[day] || 0) + n;
  return out;
}
