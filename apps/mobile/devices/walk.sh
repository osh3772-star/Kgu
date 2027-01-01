#!/bin/bash
# 가상 기기에 앱을 깔고 차례로 눌러 본다: walk.sh <android|ios> <기기 이름> [아이폰 시뮬레이터 이름]
# 하나가 막혀도 나머지는 계속 본다. 그림과 기록은 shots에 남는다.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"; SHOTS="$ROOT/shots"; mkdir -p "$SHOTS"; cd "$SHOTS"
# 아이폰 쪽은 눌러 주는 도구를 그 자리에서 만들어 띄우느라 오래 걸린다
export MAESTRO_DRIVER_STARTUP_TIMEOUT=300000

if [ "$1" = android ]; then
  adb install -r "$ROOT/made/daehaksaeng-zip.apk"
  adb shell settings put system accelerometer_rotation 0
  adb logcat -c; adb logcat "ReactNativeJS:V" "AndroidRuntime:E" "*:S" > app.log & LOG=$!
else
  tar -xzf "$ROOT/made/app.tar.gz" -C "$ROOT/made"
  ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print([x['udid'] for k in sorted(d) for x in d[k] if x['name']==sys.argv[1]][-1])" "$3")
  xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" -b > /dev/null
  xcrun simctl install "$ID" "$(ls -d "$ROOT"/made/*.app | head -1)"
  xcrun simctl spawn "$ID" log stream --level error --predicate "process CONTAINS[c] 'zip'" > app.log 2>&1 & LOG=$!
fi

FAILED=()
for FLOW in "$ROOT"/apps/mobile/devices/flows/*.yaml; do
  NAME=$(basename "$FLOW" .yaml)
  case "$NAME" in
    *tablet*) [[ "$2" == *tablet ]] || continue ;;
    *android*) [ "$1" = android ] || continue ;;
  esac
  echo "== $NAME"
  maestro test --no-ansi --debug-output "$SHOTS/debug-$NAME" --flatten-debug-output "$FLOW" > "$NAME.txt" 2>&1 || FAILED+=("$NAME")
  grep -vE "^\s+at |^$" "$NAME.txt" | tail -25
  [ "$1" = android ] && adb exec-out screencap -p > "$NAME-끝.png" || xcrun simctl io "$ID" screenshot "$NAME-끝.png" > /dev/null 2>&1
done
kill "$LOG" 2>/dev/null
[ ${#FAILED[@]} -eq 0 ] && echo "모두 통과" || { echo "막힌 것: ${FAILED[*]}"; exit 1; }
