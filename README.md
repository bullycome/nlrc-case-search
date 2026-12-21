# 노동위원회 사례 검색기

노동위원회 홈페이지 「주요사례 > 판정·결정요지」 공개 자료를 분류·검색하는 페이지입니다. 사건 데이터(data.txt)는 암호화되어 있어 비밀번호가 있어야 열립니다.

작성자: 편민수 노무사

## 노동관계법령 검색

사례 검색기 왼쪽 탭(마우스를 올리면 펼쳐짐)에서 「노동위원회 사례검색기」와 「노동관계법령」을 오갑니다. 같은 비밀번호로 열리며, `laws.html` 주소는 `index.html#law`로 넘어갑니다. 국가법령정보센터(https://www.law.go.kr)의 현행 노동관계법령 29개(법률·시행령·시행규칙 85건)를 조문 단위로 담았습니다. 법령 데이터 파일은 공개 법령 원문이라 암호화하지 않았습니다.

- 화면: `docs/laws.js`, `docs/laws.css` (index.html에서 불러옴)
- 데이터: `docs/laws/index.json`(목록), `docs/laws/<법령ID>.json`(조문·부칙·별표 목록)
- 수록 법령 목록: `tools/laws/law-list.json`
- 갱신: `NODE_USE_ENV_PROXY=1 NLRC_TOOL_DIR=<jsdom 설치 폴더> node tools/laws/fetch-laws.mjs docs/laws`
  (공포번호·시행일이 바뀐 법령만 다시 받습니다. 마지막 줄 `REPORT=` 에 바뀐 법령이 나옵니다.)
- 최근 개정 내용(AS-IS / TO-BE 팝업): `docs/laws/changes.json`. 국가법령정보센터 신구조문대비표에서 공포일 또는 시행일이 1년 안인 개정(시행 예정 포함)을 담습니다.
  갱신: `fetch-laws.mjs` 다음에 `NODE_USE_ENV_PROXY=1 NLRC_TOOL_DIR=<jsdom 설치 폴더> node tools/laws/fetch-changes.mjs docs/laws`

## 최근 노동이슈

왼쪽 세 번째 탭(`index.html#issue`)입니다. 「금일 노동이슈」(매일 02시경)와 「금주 주요 노동이슈」(매주 화요일 20시경) 두 화면이 있습니다.

- 화면: `docs/issues.js`, `docs/issues.css` (index.html에서 laws.js보다 먼저 불러옴)
- 데이터: `docs/issues/index.json`(날짜 목록·확인 시각), `docs/issues/daily/<날짜>.json`, `docs/issues/weekly/<날짜>.json`
- 출처: 고용노동부 누리집 게시판 6곳(보도자료, 설명자료, 공지사항, 입법·행정예고, 최근 제·개정 법령, 훈령·예규·고시)과 노동 뉴스 목록(구글 뉴스 RSS 검색, 매일노동뉴스 RSS). 기사는 제목·언론사·링크와 한두 줄 요약만 싣습니다.
- 도구: `tools/issues/issues.mjs`
  - 일간: `NODE_USE_ENV_PROXY=1 node tools/issues/issues.mjs collect docs /tmp/cand.json` → 요약 초안 작성 → `node tools/issues/issues.mjs save-daily docs /tmp/cand.json /tmp/draft.json`
  - 주간: `NODE_USE_ENV_PROXY=1 node tools/issues/issues.mjs weekly docs /tmp/wcand.json` → 초안 작성 → `node tools/issues/issues.mjs save-weekly docs /tmp/wcand.json /tmp/wdraft.json`
  - 저장할 때 초안의 모든 링크가 수집 결과에 있던 링크인지 검사합니다. 수집되지 않은 기사·자료는 저장되지 않습니다. 초안 형식은 스크립트 주석에 있습니다.

## 접속자 통계(관리자)

화면 오른쪽 아래 「관리자」 버튼을 누르고 비밀번호를 넣으면 현재 접속자, 오늘·이번 주(월요일부터)·전체 방문자, 최근 7일 방문자·페이지 열람 수가 나옵니다.

- 화면·집계: `docs/stats.js` (index.html 맨 끝에서 불러옴)
- 집계 저장소: 무료 공개 카운터 API Abacus(https://abacus.jasoncameron.dev), 이름공간 `bullycome-nlrc-case-search`. 서버·요금이 없습니다.
- 방문자는 같은 브라우저를 기간마다 한 번만 셉니다(localStorage). 현재 접속자는 열려 있는 탭이 2분 칸마다 보내는 신호 수입니다.
- 관리자 비밀번호는 코드에 PBKDF2 값으로만 들어 있습니다. 카운터 값은 공개 API로 누구나 읽을 수 있으므로, 비밀번호는 화면을 가리는 용도입니다.
- 비밀번호를 바꾸려면: `node -e 'console.log(require("crypto").pbkdf2Sync("새비밀번호","nlrc-admin-v1",150000,32,"sha256").toString("hex"))'` 결과를 `stats.js`의 `HASH`에 넣습니다.

## 괴롭힘 조사보고서 작성

왼쪽 네 번째 탭(`index.html#report`)입니다. 신고서·문답서·기타 증거자료·기본정보(인사기록카드 등) 칸에 파일을 올리면 직장 내 괴롭힘 조사보고서 초안을 워드 파일(.docx)로 만듭니다.

- 화면: `docs/report.js`, `docs/report.css`, 파일 읽기 `docs/report-read.js`(.hwp .hwpx .docx .txt; PDF·그림은 원본 전송), 워드 만들기 `docs/report-docx.js`
- 작성지침: `docs/report/guide.md` (Claude 에게 그대로 보내는 지침, 화면의 「작성지침 보기」), 고용노동부 매뉴얼 고정 문구: `docs/report/manual.txt`
- 근로기준법 조문(제76조의2·제76조의3·제109조제1항·제116조 관련 부분)은 `docs/laws/001872L.json` 현행 조문에서 가져옵니다.
- 관련 판례, 항목별 판단, 종합의견·후속조치는 공란으로 둡니다.
- 시험판 잠금: 탭을 열면 관리자 비밀번호를 물습니다(`report.js` 의 `GATE`, `GATE_HASH`). 같은 탭에서는 한 번만 넣으면 됩니다. 풀려면 `GATE = false`.
- 기본은 무료 방식(`docs/report-rules.js`): AI 없이 브라우저 안에서 문답서의 ‘문 :’/‘답 :’ 문답을 신고 항목별로 나누고(낱말 겹침), 답변 말끝을 개조식으로 바꿔 진술 요약 칸에 넣습니다. 신고서의 번호 붙은 줄을 신고 항목으로, 성명·소속·직위·입사일·조사일시를 인적사항으로 가져옵니다. 요약은 하지 않으므로 편집 칸에서 다듬고 칸별·전체 복사 또는 워드로 내려받습니다.
- 선택: Anthropic API 키(유료)나 claude.ai 대화창으로 요약 초안을 받을 수도 있습니다.
