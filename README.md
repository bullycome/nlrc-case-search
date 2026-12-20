# 노동위원회 사례 검색기

노동위원회 홈페이지 「주요사례 > 판정·결정요지」 공개 자료를 분류·검색하는 페이지입니다. 사건 데이터(data.txt)는 암호화되어 있어 비밀번호가 있어야 열립니다.

작성자: 편민수 노무사

## 노동관계법령 검색 (laws.html)

사건 검색기와 별도 페이지입니다. 국가법령정보센터(https://www.law.go.kr)의 현행 노동관계법령 29개(법률·시행령·시행규칙 85건)를 조문 단위로 담았습니다. 법령 원문은 공개 자료라 암호화하지 않습니다.

- 페이지: `docs/laws.html`, `docs/laws.js`, `docs/laws.css`
- 데이터: `docs/laws/index.json`(목록), `docs/laws/<법령ID>.json`(조문·부칙·별표 목록)
- 수록 법령 목록: `tools/laws/law-list.json`
- 갱신: `NODE_USE_ENV_PROXY=1 NLRC_TOOL_DIR=<jsdom 설치 폴더> node tools/laws/fetch-laws.mjs docs/laws`
  (공포번호·시행일이 바뀐 법령만 다시 받습니다. 마지막 줄 `REPORT=` 에 바뀐 법령이 나옵니다.)
