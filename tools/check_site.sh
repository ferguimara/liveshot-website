#!/usr/bin/env bash
# Site lint for liveshotapp.com (FER-1055). Run from anywhere:
#   tools/check_site.sh            # content checks + local URL checks
#   tools/check_site.sh --no-serve # content checks only
#
# Fails (exit 1) on:
#   - banned terms on the pages this repo markets with (landing, support, 404):
#     pickleball, event/Slam marks, old prices, unbuilt features, "official",
#     tour acronyms outside the non-affiliation line, a keywords meta tag
#   - Highlights on the landing, or "no ads"/"no tracking" on the 404/share
#     page (it serves /h/ reel links; licensing L10: Highlights never sits
#     near "no ads")
#   - score-like text (6-4) in page copy that could read as a result
#   - a page missing the footer links, the Apple EULA link, the
#     non-affiliation line or "© 2027"
#   - the four App Review URLs not returning 200, or a share path not
#     reaching the share router (served by tools/serve.py like Pages does)
# Warns (no failure) on banned terms in the live privacy/terms pages: their
# text is Fernando's to rewrite (FER-1052 / F-6).
set -u
cd "$(dirname "$0")/.."

fail=0
bad() { echo "FAIL  $*"; fail=1; }
ok() { echo "ok    $*"; }
warn() { echo "WARN  $*"; }

MARKETING=(index.html support/index.html 404.html assets/share.js)
LEGAL=(privacy/index.html terms/index.html)
ALL_PAGES=(index.html support/index.html 404.html privacy/index.html terms/index.html)

BANNED='pickleball|wimbledon|roland|garros|french open|grand slam|\bslams?\b|us open|australian open|\$6\.99|\$9\.99|ready for|in-match|\bchat\b|simulator|projection|win probability|\bofficial\b|android beta|coming in a future update'

# 1. Banned terms. (share.js may name "Australian Open"? No: it holds no
#    event names; they come from the API at runtime.)
for f in "${MARKETING[@]}"; do
  hits=$(grep -n -i -E "$BANNED" "$f" || true)
  if [ -n "$hits" ]; then bad "banned term in $f:"; echo "$hits" | sed 's/^/      /'; else ok "no banned terms: $f"; fi
done
for f in "${LEGAL[@]}"; do
  hits=$(grep -n -i -E "$BANNED" "$f" || true)
  if [ -n "$hits" ]; then warn "stale text in $f (FER-1052 / F-6 rewrites it):"; echo "$hits" | sed 's/^/      /'; fi
done

# 2. Tour acronyms: plain-text body copy only (descriptive, nominative use,
#    like the App Store description). Never in titles, meta/OG tags or
#    headings, where they'd read as branding or keyword stuffing.
for f in "${MARKETING[@]}"; do
  hits=$(grep -n -E '<title|<meta|<h[1-3]|og:' "$f" | grep -E '\b(ATP|WTA|ITF)\b' || true)
  if [ -n "$hits" ]; then bad "tour acronym in a title/meta/heading in $f:"; echo "$hits" | sed 's/^/      /'; else ok "no tour acronyms in titles/meta/headings: $f"; fi
done
if grep -q -i '<meta name="keywords"' "${ALL_PAGES[@]}"; then bad "keywords meta tag present"; fi

# 3. Highlights never near "no ads".
if grep -n -i 'highlight' index.html >/dev/null; then bad "index.html mentions Highlights (it carries 'No ads')"; else ok "landing doesn't mention Highlights"; fi
for f in 404.html assets/share.js; do
  if grep -n -i -E 'no ads|no tracking|ad-free|ads-free' "$f" >/dev/null; then bad "$f carries 'no ads' wording but serves /h/ reel links"; else ok "no 'no ads' wording: $f"; fi
done

# 4. No score-like text in page copy.
for f in index.html support/index.html 404.html; do
  hits=$(sed -e 's/<[^>]*>/ /g' "$f" | grep -n -E '[0-9][[:space:]]*(-|–|—)[[:space:]]*[0-9]' || true)
  if [ -n "$hits" ]; then bad "score-like text in $f:"; echo "$hits" | sed 's/^/      /'; else ok "no score-like text: $f"; fi
done

# 5. Footer on every page.
EULA='https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
for f in "${ALL_PAGES[@]}"; do
  missing=()
  grep -q '© 2027' "$f" || missing+=("© 2027")
  grep -q 'href="/privacy/"' "$f" || missing+=("/privacy/ link")
  grep -q 'href="/terms/"' "$f" || missing+=("/terms/ link")
  grep -q 'href="/support/"' "$f" || missing+=("/support/ link")
  grep -q "$EULA" "$f" || missing+=("Apple EULA link")
  grep -q 'not affiliated with or endorsed by the ATP, WTA, ITF or any tournament' "$f" || missing+=("non-affiliation line")
  grep -q '© 2026' "$f" && missing+=("stale © 2026")
  if [ ${#missing[@]} -gt 0 ]; then bad "$f footer: ${missing[*]}"; else ok "footer complete: $f"; fi
done

# 6. URLs, served the way GitHub Pages serves them.
if [ "${1:-}" != "--no-serve" ]; then
  port=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')
  python3 -I tools/serve.py --port "$port" >/dev/null 2>&1 &
  srv=$!
  trap 'kill $srv 2>/dev/null' EXIT
  for _ in $(seq 1 50); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.1; done
  for p in / /privacy/ /terms/ /support/; do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$p")
    [ "$code" = "200" ] && ok "200 $p" || bad "$code $p (App Review needs 200)"
  done
  uuid=00000000-0000-4000-8000-000000000001
  for p in "/match/$uuid" "/h/$uuid"; do
    body=$(curl -s "http://127.0.0.1:$port$p")
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$p")
    if [ "$code" = "404" ] && echo "$body" | grep -q 'id="share"' && echo "$body" | grep -q '/assets/share.js'; then
      ok "$p reaches the share router (404 status, as on Pages)"
    else
      bad "$p doesn't reach the share router (status $code)"
    fi
  done
  for p in /assets/share.js /assets/site.js /assets/style.css /assets/img/icon-180.png; do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$p")
    [ "$code" = "200" ] && ok "200 $p" || bad "$code $p"
  done
fi

echo
if [ $fail -eq 0 ]; then echo "check_site: all checks passed"; else echo "check_site: FAILED"; fi
exit $fail
