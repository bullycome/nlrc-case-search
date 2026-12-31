#!/bin/bash
# 공공데이터포털의 파일데이터를 받습니다: fetch.sh <자료 번호> <저장할 이름>
# 자동등록방지 문자를 요구하면 받지 않고 멈춥니다.
set -eu
id="$1"; name="$2"; H=https://www.data.go.kr; cd "$(dirname "$0")"
J=$(mktemp); trap 'rm -f "$J"' EXIT
C=(curl -sS -m 60 -b "$J" -c "$J" -A "Mozilla/5.0" -e "$H/data/$id/fileData.do")
page=$("${C[@]}" "$H/data/$id/fileData.do")
echo "$page" | grep -o '<title>[^<]*' | head -1
call=$(echo "$page" | grep -o "fn_fileDataDown([^)]*)" | head -1)
pk=$(echo "$call" | sed "s/[^']*'[^']*', *'\([^']*\)'.*/\1/"); sn=$(echo "$call" | awk -F"'" '{print $8}')
info=$("${C[@]}" --data-urlencode "publicDataDetailPk=$pk" --data "publicDataPk=$id&atchFileId=&fileDetailSn=$sn&publicDataTyCode=PR0051" "$H/tcs/dss/selectFileDataDownload.do")
f=$(echo "$info" | grep -o '"atchFileId":"[^"]*"' | head -1 | cut -d'"' -f4); s=$(echo "$info" | grep -o '"fileDetailSn":"\{0,1\}[0-9]*' | head -1 | grep -o '[0-9]*$')
[ -n "$f" ] && [ -n "$s" ] || { echo "파일 정보를 찾지 못했습니다: ${info:0:300}"; exit 2; }
lim=$("${C[@]}" --data "atchFileId=$f&fileDetailSn=$s" "$H/cmm/cmm/check-limit.json")
echo "제한 확인: ${lim:0:200}"
if echo "$lim" | grep -q '"needCaptcha" *: *true'; then echo "자동등록방지 문자를 요구해 멈췄습니다."; exit 3; fi
curl -sS -m 1500 -b "$J" -A "Mozilla/5.0" -e "$H/data/$id/fileData.do" -D "$name.head" -o "$name" "$H/cmm/cmm/fileDownload.do?atchFileId=$f&fileDetailSn=$s&dataNm=data"
grep -i 'HTTP/\|content-type\|content-disposition' "$name.head" || true; ls -l "$name"; file "$name" 2>/dev/null || true
