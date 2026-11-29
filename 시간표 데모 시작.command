#!/bin/bash
# 시간표 추천 데모 (macOS). Double-click opens Terminal and runs this; closing the window stops the demo.
# CAMPUS_NO_BROWSER=1 skips opening a browser; CAMPUS_SMOKE=1 stops once the server answers (used by CI).
cd "$(dirname "$0")/timetable-demo" || exit 1

fail() {
  printf '\n\033[31m%s\033[0m\n' "$1"
  if [ -t 0 ] && [ -z "$CAMPUS_SMOKE" ]; then printf '아무 키나 누르면 이 창을 닫습니다.'; read -r -n 1 -s; fi
  exit 1
}
# An app counts as installed when its bundle is in /Applications or ~/Applications.
has_app() { [ -d "/Applications/$1.app" ] || [ -d "$HOME/Applications/$1.app" ]; }
printf '\033[36m시간표 추천 데모를 준비하고 있습니다.\033[0m\n이 창을 닫으면 데모가 함께 종료됩니다.\n\n'

# Node.js from PATH, Homebrew, the nodejs.org installer, nvm, Volta or fnm.
NODE=""
for candidate in "$(command -v node 2>/dev/null)" /opt/homebrew/bin/node /usr/local/bin/node \
  "$HOME"/.nvm/versions/node/*/bin/node "$HOME/.volta/bin/node" "$HOME"/.local/share/fnm/node-versions/*/installation/bin/node; do
  [ -n "$candidate" ] && [ -x "$candidate" ] && NODE="$candidate"
  [ -n "$NODE" ] && "$NODE" -e 'const [a,b,c]=process.versions.node.split(".").map(Number);process.exit(a>20||a===20&&(b>18||b===18&&c>=1)?0:1)' 2>/dev/null && break
  NODE=""
done
[ -n "$NODE" ] || fail 'Node.js 20.18.1 이상이 필요합니다. nodejs.org에서 설치한 뒤 이 파일을 다시 열어 주세요.'
export PATH="$(dirname "$NODE"):$PATH"

"$NODE" prepare-dependencies.mjs || fail '데모 구성 요소를 준비하지 못했습니다. 위의 안내를 확인해 주세요.'

# The recommendation engine (OR-Tools) lives in a project-only Python; it is installed once.
if ! "$NODE" scripts/check-solver.mjs >/dev/null 2>&1; then
  PYTHON="$(command -v python3 2>/dev/null)"
  [ -n "$PYTHON" ] && "$PYTHON" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' 2>/dev/null \
    || fail 'Python 3.10 이상이 필요합니다. python.org에서 설치한 뒤 이 파일을 다시 열어 주세요.'
  echo '처음 한 번 추천 엔진(OR-Tools)을 설치합니다. 몇 분 걸릴 수 있어요.'
  "$NODE" scripts/setup-solver.mjs || fail '추천 엔진을 설치하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.'
fi

PORT="${PORT:-4317}"
case "$PORT" in ''|*[!0-9]*) fail 'PORT 값이 올바르지 않습니다.';; esac
[ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ] || fail 'PORT는 1024~65535 사이여야 합니다.'
URL="http://127.0.0.1:$PORT"
if curl -fsS --max-time 2 "$URL/api/health" 2>/dev/null | grep -q '"app":"timetable-demo"'; then
  echo '이미 실행 중인 데모를 엽니다.'
  [ -z "$CAMPUS_NO_BROWSER$CAMPUS_SMOKE" ] && open "$URL"
  exit 0
fi

"$NODE" server.mjs &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null; wait "$SERVER" 2>/dev/null' EXIT
trap 'exit 0' INT TERM HUP
READY=""
for _ in $(seq 1 150); do
  kill -0 "$SERVER" 2>/dev/null || fail '서버가 시작되지 않았습니다. 위의 오류를 확인해 주세요.'
  if curl -fsS --max-time 2 "$URL/api/health" 2>/dev/null | grep -q "\"pid\":$SERVER"; then READY=1; break; fi
  sleep 0.2
done
[ -n "$READY" ] || fail '서버 준비 시간이 초과됐습니다. 다시 실행해 주세요.'
if [ -n "$CAMPUS_SMOKE" ]; then echo "SMOKE timetable demo answered at $URL"; exit 0; fi

# Chrome is preferred (the LMS connection drives it); any browser can show the timetable.
if [ -z "$CAMPUS_NO_BROWSER" ]; then
  if has_app 'Google Chrome'; then open -na 'Google Chrome' --args --new-window "$URL"
  else echo 'Google Chrome이 없어 기본 브라우저로 엽니다. LMS 연결에는 Chrome 또는 Edge가 필요해요.'; open "$URL"; fi
fi
printf '\n\033[32m준비 완료. 브라우저 창을 열었습니다.\033[0m\n사용하는 동안 이 창을 열어 두세요. 종료: 창 닫기 또는 Control+C.\n'
wait "$SERVER"
