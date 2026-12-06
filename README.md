# liveshotapp.com

Static website for LiveShot: landing page, privacy, terms, support, and the
share landing for links shared from the app. Vanilla HTML/CSS/JS, no build
step. Served by GitHub Pages on the custom domain `liveshotapp.com`.

## Structure

```
.
├── index.html              landing page (1.0 copy, FER-1055)
├── privacy/index.html      privacy policy (App Store URL)
├── terms/index.html        terms of use, links Apple's EULA (App Store URL)
├── support/index.html      FAQ + support email (App Store URL)
├── 404.html                missing-page fallback AND the share landing (below)
├── assets/style.css        shared styles (light + dark)
├── assets/site.js          APP_STORE_URL + API_BASE, App Store button upgrade
├── assets/share.js         share-landing router, fetch, spoiler guard
├── assets/img/             app icon (favicon, touch icon, OG image)
├── tools/                  local checks (not part of the site)
├── CNAME                   GitHub Pages custom domain → liveshotapp.com
├── robots.txt              crawler config
└── sitemap.xml             URL list for search engines
```

The four URLs App Review opens. Each must return 200 before submission:

- `https://liveshotapp.com/`
- `https://liveshotapp.com/privacy/`
- `https://liveshotapp.com/terms/`
- `https://liveshotapp.com/support/`

## Copy rules (1.0)

The landing and support copy mirror `liveshot-ios/app-store-listing.md`
(FER-1059). Keep them in step:

- Name only what the 1.0 build does. No chat, simulator, projections, win
  probability, widgets, Apple Watch, Android or pickleball.
- No event or Slam names and no tour marks in titles, meta tags or headings.
  ATP, WTA and ITF appear only descriptively in body copy and in the
  non-affiliation line, which is in every footer.
- "No ads. No tracking." holds only while Highlights is hidden (licensing L10).
  The release that turns Highlights on switches to "We don't sell ads. We
  don't track you." (`launch-v1/specs/highlights-compliance-pack.md` §1), and
  Highlights never sits near "no ads" wording. `404.html` serves `/h/` reel
  links, so it carries no "no ads" wording at all.
- No real player photos anywhere on the site (F-8).
- Lime (`#CAFF00`) is never a letter on a light background; light mode uses
  `--accent-text` (olive).

`tools/check_site.sh` enforces these (plus the footer and © year) and checks
the four URLs. Run it before every push.

## Share landing (`/match/{id}`, `/h/{id}`)

The app shares `https://liveshotapp.com/match/{uuid}` (and, once Highlights
ships, `https://liveshotapp.com/h/{uuid}`). Pages has no such files, so it
serves `404.html` (with HTTP status 404, which people never see).
`assets/share.js` turns that page into the share landing:

1. An inline script adds `.route-share` before first paint, so a share link
   never flashes the 404 copy.
2. `share.js` validates the id as a UUID (anything else → the plain 404).
3. It renders a generic state ("A match on LiveShot"), then asks the backend
   `GET {API_BASE}/share/matches/{id}/` (or `/share/reels/{id}/`) with a 4 s
   timeout and upgrades to the player names and the event.
4. **Never a score, a result, a winner or a status.** The contract carries
   none, and `share.js` distrusts the whole payload if any string looks like a
   score or a result. API strings only reach the page through `textContent`.
5. Buttons: "Open in LiveShot" (`liveshot://match/{id}`, matches only) and
   the App Store button.

Crawlers don't run JavaScript, so the Open Graph tags on `404.html` stay
generic. iMessage gets its rich preview from the app's share sheet.

### On release day

- Set `APP_STORE_URL` in `assets/site.js` to the listing URL
  (`https://apps.apple.com/app/id<NUMBER>`). Until then every App Store
  button reads "Coming soon to the App Store" and links nowhere.
- The backend must allow CORS from `https://liveshotapp.com` (and `www`) on
  `/share/*`, and `api.liveshotapp.com` must be live.

### Universal Links (not set up yet)

The iOS app claims `applinks:liveshotapp.com`, but the
`apple-app-site-association` file is only served by the backend (api domain),
not by this site, so shared links open this page instead of the app. To fix:
add `.well-known/apple-app-site-association` here (Pages needs a `.nojekyll`
file or a `_config.yml` `include` to publish a dot-folder) with the app id
`<TEAM_ID>.com.fernandodevelopment.liveshot` and the paths `/match/*` (add
`/h/*` only once the app routes it).

## Local preview and tests

```bash
python3 -I tools/serve.py --port 8000          # serves like Pages (404.html for unknown paths)
tools/check_site.sh                            # copy lint + footer + the 4 URLs
node --test tools/share.test.js                # share.js / site.js unit tests
tools/e2e_share.sh                             # headless Chrome scenarios vs a stub API
SHOTS_DIR=/tmp/shots tools/e2e_share.sh        # ...plus phone/desktop screenshots
```

`tools/stub_api.py` stubs the backend share API (success, 404, slow, hostile
and spoiler payloads). `tools/serve.py --api http://127.0.0.1:8001` points the
share page at it. `python3 -m http.server` can't test the share landing: it
returns its own 404 page for unknown paths.

## Updating content

Edit the HTML and push to `main`; GitHub Pages redeploys within a minute.
The privacy/terms HTML is the source of truth. The
`liveshot-backend/docs/legal/*.md` files are historical drafts.

## One-time setup (done)

GitHub Pages: **Settings → Pages**, deploy from `main` / root, custom domain
`liveshotapp.com`, Enforce HTTPS. DNS: four `A` records at `@` for
`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`,
and `www CNAME ferguimara.github.io.`
