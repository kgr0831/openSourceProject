#!/bin/bash
# LMS 모아 (macOS). Double-click opens Terminal and runs this; closing the window stops the app.
# CAMPUS_NO_BROWSER=1 skips opening a browser; CAMPUS_SMOKE=1 stops once the app answers (used by CI).
cd "$(dirname "$0")/lms-parser" || exit 1

fail() {
  printf '\n\033[31m%s\033[0m\n' "$1"
  if [ -t 0 ] && [ -z "$CAMPUS_SMOKE" ]; then printf '아무 키나 누르면 이 창을 닫습니다.'; read -r -n 1 -s; fi
  exit 1
}
# An app counts as installed when its bundle is in /Applications or ~/Applications.
has_app() { [ -d "/Applications/$1.app" ] || [ -d "$HOME/Applications/$1.app" ]; }
printf '\033[36m내 공부 자료를 모을 준비 중이에요.\033[0m\n이 창을 닫으면 LMS 모아가 함께 종료돼요.\n\n'

NODE=""
for candidate in "$(command -v node 2>/dev/null)" /opt/homebrew/bin/node /usr/local/bin/node \
  "$HOME"/.nvm/versions/node/*/bin/node "$HOME/.volta/bin/node" "$HOME"/.local/share/fnm/node-versions/*/installation/bin/node; do
  [ -n "$candidate" ] && [ -x "$candidate" ] && NODE="$candidate"
  [ -n "$NODE" ] && "$NODE" -e 'const [a,b,c]=process.versions.node.split(".").map(Number);process.exit(a>20||a===20&&(b>18||b===18&&c>=1)?0:1)' 2>/dev/null && break
  NODE=""
done
[ -n "$NODE" ] || fail 'Node.js 20.18.1 이상이 필요해요. nodejs.org에서 설치한 뒤 이 파일을 다시 열어 주세요.'
export PATH="$(dirname "$NODE"):$PATH"

# The school login runs in Chrome or Edge.
has_app 'Google Chrome' || has_app 'Microsoft Edge' || [ -n "$CAMPUS_SMOKE" ] \
  || fail 'Google Chrome 또는 Microsoft Edge를 설치한 뒤 다시 열어 주세요.'

PORT="${SSU_LMS_PORT:-4318}"
URL="http://127.0.0.1:$PORT"
if ! curl -fsS --max-time 2 "$URL/api/health" 2>/dev/null | grep -q '"app":"ssu-lms-moa"'; then
  if [ ! -f node_modules/playwright/package.json ] || [ ! -f node_modules/cheerio/package.json ]; then
    echo '처음 한 번 필요한 구성 요소를 준비해요. 인터넷에 연결해 주세요.'
    NPM="$(dirname "$NODE")/../lib/node_modules/npm/bin/npm-cli.js"
    [ -f "$NPM" ] || NPM="$(dirname "$NODE")/node_modules/npm/bin/npm-cli.js"
    [ -f "$NPM" ] || fail '구성 요소 설치 도구(npm)가 없어요. nodejs.org에서 Node.js를 다시 설치해 주세요.'
    "$NODE" "$NPM" ci --ignore-scripts --no-fund --no-audit || fail '구성 요소를 준비하지 못했어요. 인터넷 연결을 확인한 뒤 다시 열어 주세요.'
  fi
  "$NODE" server.mjs &
  SERVER=$!
  trap 'kill "$SERVER" 2>/dev/null; wait "$SERVER" 2>/dev/null' EXIT
  trap 'exit 0' INT TERM HUP
  READY=""
  for _ in $(seq 1 150); do
    kill -0 "$SERVER" 2>/dev/null || fail '앱을 열지 못했어요. 이미 열린 창이 있는지 확인한 뒤 다시 실행해 주세요.'
    if curl -fsS --max-time 1 "$URL/api/health" 2>/dev/null | grep -q "\"pid\":$SERVER"; then READY=1; break; fi
    sleep 0.2
  done
  [ -n "$READY" ] || fail '앱 준비가 늦어지고 있어요. 잠시 후 다시 실행해 주세요.'
fi
if [ -n "$CAMPUS_SMOKE" ]; then echo "SMOKE LMS 모아 answered at $URL"; exit 0; fi
if [ -z "$CAMPUS_NO_BROWSER" ]; then
  if has_app 'Google Chrome'; then open -na 'Google Chrome' --args --new-window "$URL"; else open -na 'Microsoft Edge' --args --new-window "$URL"; fi
fi
printf '\n\033[32m준비 완료. 브라우저 창을 열었어요.\033[0m\n사용하는 동안 이 창을 열어 두세요. 종료: 창 닫기 또는 Control+C.\n'
if [ -n "$SERVER" ]; then wait "$SERVER"; fi
