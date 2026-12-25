// 날짜별 새 건수 기록: { "2026-12-24": 7902, … }. 접속 첫 화면 「업데이트 안내」(docs/updates.js)가 읽습니다.
// 같은 날 여러 번 올리면 더하고, 새 건이 없으면 적지 않습니다. 30일이 지난 날짜는 지웁니다.
export function addCount(was, now, n) {
  const day = now.slice(0, 10), cut = new Date(Date.parse(day) - 30 * 864e5).toISOString().slice(0, 10);
  const out = Object.fromEntries(Object.entries(was || {}).filter(([d]) => d >= cut));
  if (n > 0) out[day] = (out[day] || 0) + n;
  return out;
}
// 최근 3일에 올라온 시각별 건수: { "2026-12-25T01:55:00+09:00": 357 }. 「행정해석, 판례 검색」 위쪽 단추의 「New +건수」(24시간)가 읽습니다.
export function recent(ats, now) {
  const from = Date.parse(now) - 3 * 864e5, out = {};
  for (const t of ats) if (t && Date.parse(t) >= from) out[t] = (out[t] || 0) + 1;
  return out;
}
