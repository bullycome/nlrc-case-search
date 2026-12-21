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
