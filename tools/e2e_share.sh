#!/usr/bin/env bash
# End-to-end test of the share landing in headless Chrome (FER-1055).
#
# Starts tools/stub_api.py and tools/serve.py (Pages-like, with the stub as
# the share API), loads each scenario in headless Chrome, and asserts on the
# rendered DOM. Optional: SHOTS_DIR=/some/dir saves phone (390 px) and
# desktop screenshots of the key states.
#
#   tools/e2e_share.sh
#   SHOTS_DIR=/tmp/shots tools/e2e_share.sh
set -u
cd "$(dirname "$0")/.."

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
[ -x "$CHROME" ] || { echo "SKIP  headless Chrome not found at $CHROME"; exit 0; }

freeport() { python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()'; }
API_PORT=$(freeport); WEB_PORT=$(freeport)
python3 -I tools/stub_api.py --port "$API_PORT" >/dev/null 2>&1 & api=$!
python3 -I tools/serve.py --port "$WEB_PORT" --api "http://127.0.0.1:$API_PORT" >/dev/null 2>&1 & web=$!
PROFILE=$(mktemp -d)
trap 'kill $api $web 2>/dev/null; rm -rf "$PROFILE"' EXIT
for _ in $(seq 1 50); do curl -s -o /dev/null "http://127.0.0.1:$WEB_PORT/" && curl -s -o /dev/null "http://127.0.0.1:$API_PORT/" && break; sleep 0.1; done

BASE="http://127.0.0.1:$WEB_PORT"
P=00000000-0000-4000-8000-
fail=0

dom() { # url -> rendered DOM. Virtual time fast-forwards timers but pauses
  # while a request is in flight, so the timeout scenario uses REAL_TIME_MS.
  if [ -n "${REAL_TIME_MS:-}" ]; then
    "$CHROME" --headless=new --disable-gpu --no-first-run --no-default-browser-check \
      --user-data-dir="$PROFILE" --timeout="$REAL_TIME_MS" --dump-dom "$1" 2>/dev/null
  else
    "$CHROME" --headless=new --disable-gpu --no-first-run --no-default-browser-check \
      --user-data-dir="$PROFILE" --virtual-time-budget=12000 --dump-dom "$1" 2>/dev/null
  fi
}

check() { # name url expect-state [must-contain...] -- [must-not-contain...]
  local name=$1 url=$2 state=$3; shift 3
  local out; out=$(dom "$url")
  local errs=()
  if [ "$state" = "pending" ]; then
    echo "$out" | grep -q 'data-share-state=' && errs+=("expected the request still pending")
  else
    echo "$out" | grep -q "data-share-state=\"$state\"" || errs+=("state != $state ($(echo "$out" | grep -o 'data-share-state="[^"]*"' | head -1))")
  fi
  local mode=want
  for needle in "$@"; do
    if [ "$needle" = "--" ]; then mode=avoid; continue; fi
    if [ $mode = want ]; then
      echo "$out" | grep -q -F -- "$needle" || errs+=("missing: $needle")
    else
      echo "$out" | grep -q -F -- "$needle" && errs+=("must not contain: $needle")
    fi
  done
  if [ ${#errs[@]} -eq 0 ]; then echo "ok    $name"; else echo "FAIL  $name: ${errs[*]}"; fail=1; fi
}

# The rendered DOM must never carry a score, whatever the scenario.
NO_SCORE=(-- '6-4' '6-3' ' d. ')

check "match success: names + event, open-in-app link" "$BASE/match/${P}000000000001" named \
  '<span>A. Zverev</span><span class="versus">v</span><span>T. Fritz</span>' \
  'Australian Open 2027 · Round 1' '<title>A. Zverev v T. Fritz · LiveShot</title>' \
  "href=\"liveshot://match/${P}000000000001\"" 'Coming soon to the App Store' "${NO_SCORE[@]}"
check "match 404: generic copy" "$BASE/match/${P}000000000002" generic \
  'A match on LiveShot' "${NO_SCORE[@]}"
# Slow API (answers at 6 s): the generic copy is on screen while the request
# is pending. (The 4 s give-up itself is unit-tested in share.test.js:
# headless virtual time pauses while a request is in flight.)
REAL_TIME_MS=2000 check "match slow API: generic copy while pending" \
  "$BASE/match/${P}000000000003" pending 'A match on LiveShot' -- 'S. Slow'
check "match hostile payload: rendered as text, never as HTML" "$BASE/match/${P}000000000004" named \
  '&lt;img src=x onerror=' '&lt;b&gt;Bold&lt;/b&gt; Name' '&lt;script&gt;alert(1)&lt;/script&gt; Open' \
  -- '<img src="x"' '<b>Bold</b>' '<title>pwned</title>'
check "match spoiler payload: stays generic" "$BASE/match/${P}000000000005" generic \
  'A match on LiveShot' "${NO_SCORE[@]}"
check "match wrong id echoed: stays generic" "$BASE/match/${P}000000000006" generic \
  'A match on LiveShot' -- 'A. Zverev'
check "match unknown id (API 404): generic" "$BASE/match/${P}000000000099" generic 'A match on LiveShot'
check "reel success: neutral title, no open-in-app" "$BASE/h/${P}000000000011" named \
  '<h1 id="share-title">Gauff v Osaka</h1>' 'Australian Open 2027 · Round 1' 'id="share-open" href="/" hidden' \
  -- 'No ads' 'no tracking'
check "reel 500: generic" "$BASE/h/${P}000000000012" generic 'A highlight on LiveShot'
check "bad id: plain 404 page" "$BASE/match/not-a-uuid" not-found '<h1>404</h1>'
check "other unknown path: plain 404 page" "$BASE/nope/" not-found '<h1>404</h1>'

# A real 404 page must not keep the share class.
out=$(dom "$BASE/match/not-a-uuid")
echo "$out" | grep -q '<html lang="en" class="route-share"' && { echo "FAIL  bad id kept .route-share"; fail=1; } || echo "ok    bad id drops .route-share"

if [ -n "${SHOTS_DIR:-}" ]; then
  mkdir -p "$SHOTS_DIR"
  shot() { "$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$PROFILE" \
      --hide-scrollbars --virtual-time-budget=8000 ${DARK:+--force-dark-mode} \
      --window-size="$2" --screenshot="$SHOTS_DIR/$1.png" "$3" >/dev/null 2>&1; }
  # Phone width (390 px) goes through serve.py's /__frame__ iframe: desktop
  # Chrome won't lay out a window narrower than ~500 px. The screenshot is
  # 500 px wide; the page is the left 390 px.
  phone() { shot "$1" "500,$2" "$BASE/__frame__?w=390&path=$3"; }
  phone landing-phone 2700 "/"
  phone support-phone 1500 "/support/"
  phone share-match-phone 844 "/match/${P}000000000001"
  phone share-match-generic-phone 844 "/match/${P}000000000002"
  phone share-reel-phone 844 "/h/${P}000000000011"
  phone notfound-phone 844 "/nope/"
  shot landing-desktop 1280,3400 "$BASE/"
  shot share-match-desktop 1280,800 "$BASE/match/${P}000000000001"
  DARK=1 phone landing-phone-dark 2700 "/"
  DARK=1 phone share-match-phone-dark 844 "/match/${P}000000000001"
  echo "shots in $SHOTS_DIR"
fi

echo
if [ $fail -eq 0 ]; then echo "e2e_share: all scenarios passed"; else echo "e2e_share: FAILED"; fi
exit $fail
