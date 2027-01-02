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
  # 막 켠 아이폰은 몇 분 동안 뒤에서 바쁘다. 그때 누르면 화면이 30초씩 멈춰 눌러 주는 도구가 죽는다
  for _ in $(seq 1 20); do
    IDLE=$(top -l 2 -n 0 -s 2 | awk '/CPU usage/ { idle = $7 } END { print int(idle) }')
    [ "${IDLE:-0}" -ge 60 ] && break
    sleep 5
  done
  echo "쉬는 정도 ${IDLE:-모름}%"
  xcrun simctl spawn "$ID" log stream --level error --predicate "process CONTAINS[c] 'zip'" > app.log 2>&1 & LOG=$!
fi

PICKED=()
for FLOW in "$ROOT"/apps/mobile/devices/flows/*.yaml; do
  # 업데이트로 바뀌는지는 올려 둔 것이 있어야 볼 수 있어 따로 돌린다
  if [[ "$FLOW" == *-update*.yaml ]]; then [ -n "${UPDATE_ONLY:-}" ] && PICKED+=("$FLOW"); continue; fi
  [ -n "${UPDATE_ONLY:-}" ] && continue
  case "$(basename "$FLOW")" in
    *tablet*) [[ "$2" == *tablet ]] || continue ;;
    *phone*) [[ "$2" == *phone ]] || continue ;;
    *android*) [ "$1" = android ] || continue ;;
    *ios*) [ "$1" = ios ] || continue ;;
  esac
  PICKED+=("$FLOW")
done

FAILED=()
# run <이름> <파일이나 폴더>
run() {
  echo "== $1"
  maestro test --no-ansi --debug-output "$SHOTS/debug-$1" --flatten-debug-output "$2" > "$1.txt" 2>&1 || FAILED+=("$1")
  grep -vE "^\s+at |^$" "$1.txt" | tail -40
}
# group <이름> <흐름 이름...>: 도구를 한 번만 띄우고 차례로 이어 누른다
group() {
  local NAME=$1 FLOW; shift
  mkdir -p "flows-$NAME"
  { echo "flows: ['*.yaml']"; echo "executionOrder:"; echo "  continueOnFailure: true"; echo "  flowsOrder:"; } > "flows-$NAME/config.yaml"
  for FLOW in "$@"; do
    cp "$ROOT/apps/mobile/devices/flows/$FLOW.yaml" "flows-$NAME/"
    echo "    - $FLOW" >> "flows-$NAME/config.yaml"
  done
  run "$NAME" "flows-$NAME"
}
# 도구가 죽어서 누르지 못한 흐름. 앱이 틀려서 막힌 것에는 "(Element not found…)"처럼 까닭이 붙고, 이것에는 걸린 시간뿐이다
died() { sed -nE 's/^\[Failed\] ([^ ]+) \([^()]*\)[[:space:]]*$/\1/p' "$1.txt"; }
# 캘린더 안을 들여다본다: 무엇이 며칠에 들어 있는지
peek() {
  echo "-- $1" >> calendar.txt
  if [ "$PLATFORM" = android ]; then
    adb shell content query --uri content://com.android.calendar/calendars --projection name:account_type:visible >> calendar.txt 2>&1
    adb shell content query --uri content://com.android.calendar/events --projection title:dtstart:dtend:allDay:eventTimezone:deleted >> calendar.txt 2>&1
  else
    sqlite3 -readonly "$HOME/Library/Developer/CoreSimulator/Devices/$ID/data/Library/Calendar/Calendar.sqlitedb" "select c.title, i.summary, date(i.start_date + 978307200, 'unixepoch'), i.all_day from CalendarItem i join Calendar c on c.ROWID = i.calendar_id where c.title like '%zip%'" >> calendar.txt 2>&1
  fi
  sed -n "/-- $1/,\$p" calendar.txt
}
PLATFORM=$1

if [ "$1" = android ]; then
  for FLOW in "${PICKED[@]}"; do
    NAME=$(basename "$FLOW" .yaml)
    [[ "$NAME" == *shade* ]] && adb shell cmd statusbar expand-notifications
    run "$NAME" "$FLOW"
    [[ "$NAME" == *-calendar-* ]] && peek "$NAME"
  done
else
  # 도구를 띄우는 데 몇 분이 걸려서, 되도록 한 번만 띄우고 차례로 이어 누른다. 캘린더만 하나씩 누르며 안을 들여다본다
  TOGETHER=()
  for FLOW in "${PICKED[@]}"; do [[ "$FLOW" == *calendar* ]] || TOGETHER+=("$(basename "$FLOW" .yaml)"); done
  group all "${TOGETHER[@]}"
  AGAIN=$(died all)
  if [ -n "$AGAIN" ]; then
    echo "도구가 죽어서 다시 누른다:" $AGAIN
    # 앱이 틀려서 막힌 것이 하나도 없으면, 다시 누른 결과로만 판단한다
    [ "$(grep -c '^\[Failed\]' all.txt)" -eq "$(died all | wc -l)" ] && FAILED=()
    group again $AGAIN
  fi
  for FLOW in "${PICKED[@]}"; do
    NAME=$(basename "$FLOW" .yaml)
    [[ "$NAME" == *calendar* ]] || continue
    run "$NAME" "$FLOW"
    peek "$NAME"
  done
fi
kill "$LOG" 2>/dev/null
[ ${#FAILED[@]} -eq 0 ] && echo "모두 통과" || { echo "막힌 것: ${FAILED[*]}"; exit 1; }
