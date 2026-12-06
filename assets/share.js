/* Share landing for links shared from the app (FER-1055).
 *
 *   https://liveshotapp.com/match/{uuid}  (iOS MatchSharePayload)
 *   https://liveshotapp.com/h/{uuid}      (a Highlights reel, highlights-v3 D15)
 *
 * GitHub Pages is static, so these paths don't exist as files: Pages serves
 * 404.html for them, and this script turns that page into the share landing.
 *
 * Rules (never break them):
 *   - Names and event only. NEVER a score, a result, a winner or a status.
 *     The person opening the link chose nothing, so nothing is spoiled.
 *   - The generic state ("A match on LiveShot") renders first and stays on
 *     any error, timeout, bad id or suspicious payload.
 *   - API strings only ever reach the page through textContent.
 *   - Ids are validated as UUIDs before any request is made.
 */
(function (root) {
  'use strict';

  var UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
  var ROUTES = [
    { kind: 'match', re: new RegExp('^/match/(' + UUID + ')/?$'), endpoint: '/share/matches/' },
    { kind: 'reel', re: new RegExp('^/h/(' + UUID + ')/?$'), endpoint: '/share/reels/' }
  ];
  var TIMEOUT_MS = 4000;
  var MAX_NAME = 60;
  var MAX_TITLE = 120;
  var MAX_EVENT = 80;

  var GENERIC = {
    match: { title: 'A match on LiveShot', doc: 'A match on LiveShot' },
    reel: { title: 'A highlight on LiveShot', doc: 'A highlight on LiveShot' }
  };

  function parseRoute(pathname) {
    if (typeof pathname !== 'string') return null;
    for (var i = 0; i < ROUTES.length; i++) {
      var m = ROUTES[i].re.exec(pathname);
      if (m) return { kind: ROUTES[i].kind, id: m[1].toLowerCase(), endpoint: ROUTES[i].endpoint };
    }
    return null;
  }

  /* Belt and braces: the API contract is spoiler-free, but if a string ever
   * looks like a score or a result we drop it and keep the generic copy. */
  var SCORE_RE = /\d\s*[-–—:]\s*\d/;
  var RESULT_RE = /\b(beat|beats|beaten|defeat|defeats|defeated|def\.|wins|won|winner|champion|retired|ret\.|walkover|w\/o|final score)\b/i;
  var LOWER_D_RE = /\sd\.\s/; // "Zverev d. Fritz"; an initial like "D. Medvedev" is uppercase

  function looksLikeSpoiler(s) {
    return SCORE_RE.test(s) || RESULT_RE.test(s) || LOWER_D_RE.test(s);
  }

  function cleanText(value, max) {
    if (typeof value !== 'string') return '';
    var s = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s || s.length > max) return '';
    if (looksLikeSpoiler(s)) return '';
    return s;
  }

  function eventLabel(event) {
    if (!event || typeof event !== 'object') return '';
    var name = cleanText(event.name, MAX_EVENT);
    if (!name) return '';
    var year = (typeof event.year === 'number' && event.year >= 1900 && event.year <= 2100) ? String(event.year) : '';
    if (year && name.indexOf(year) === -1) name = name + ' ' + year;
    var round = cleanText(event.round_label, 40) || cleanText(event.round, 12);
    return round ? name + ' · ' + round : name;
  }

  function playerName(p) {
    if (!p || typeof p !== 'object') return '';
    return cleanText(p.short_name, MAX_NAME) || cleanText(p.last_name, MAX_NAME);
  }

  /* Fail closed: one spoiler-looking string anywhere we might display means
   * the whole payload is distrusted, not just that field. */
  function carriesSpoiler(data) {
    var fields = [data.title];
    if (Array.isArray(data.players)) {
      for (var i = 0; i < data.players.length; i++) {
        var p = data.players[i] || {};
        fields.push(p.short_name, p.last_name);
      }
    }
    if (data.event && typeof data.event === 'object') {
      fields.push(data.event.name, data.event.round, data.event.round_label);
    }
    for (var j = 0; j < fields.length; j++) {
      if (typeof fields[j] === 'string' && looksLikeSpoiler(fields[j])) return true;
    }
    return false;
  }

  /* -> { names: [a, b] | null, title: string, event: string } or null. */
  function validatePayload(route, data) {
    if (!route || !data || typeof data !== 'object') return null;
    if (data.kind !== route.kind) return null;
    if (typeof data.id !== 'string' || data.id.toLowerCase() !== route.id) return null;
    if (carriesSpoiler(data)) return null;

    var names = null;
    if (Array.isArray(data.players) && data.players.length === 2) {
      var a = playerName(data.players[0]);
      var b = playerName(data.players[1]);
      if (a && b) names = [a, b];
    }
    var title = cleanText(data.title, MAX_TITLE);
    var event = eventLabel(data.event);

    if (route.kind === 'match' && !names) return null;
    if (route.kind === 'reel' && !title) return null;
    // Reel titles are "Gauff v Osaka · AO R128"; with the event line above
    // it, the headline keeps only the players part so nothing reads twice.
    var headline = title;
    if (route.kind === 'reel' && event && title.indexOf(' \u00b7 ') > 0) {
      headline = title.split(' \u00b7 ')[0];
    }
    return { names: names, title: title, headline: headline, event: event };
  }

  function docTitle(route, view) {
    var main = route.kind === 'match' && view.names ? view.names[0] + ' v ' + view.names[1] : view.title;
    return main + ' · LiveShot';
  }

  /* ---- DOM ---- */

  function $(doc, id) { return doc.getElementById(id); }

  function setText(el, text) { if (el) el.textContent = text; }

  function renderGeneric(doc, route) {
    var g = GENERIC[route.kind];
    var h1 = $(doc, 'share-title');
    if (h1) { h1.textContent = g.title; }
    setText($(doc, 'share-event'), '');
    doc.title = g.doc;
    var open = $(doc, 'share-open');
    if (open) {
      if (route.kind === 'match') {
        open.setAttribute('href', 'liveshot://match/' + route.id);
        open.hidden = false;
      } else {
        open.hidden = true; // no in-app route for reels yet
      }
    }
    setText($(doc, 'share-note'), route.kind === 'match'
      ? 'The score lives in the app, so nothing here gives the result away.'
      : 'Highlights live in the LiveShot app.');
  }

  function renderView(doc, route, view) {
    var h1 = $(doc, 'share-title');
    if (!h1) return;
    while (h1.firstChild) h1.removeChild(h1.firstChild);
    if (route.kind === 'match') {
      var a = doc.createElement('span');
      a.textContent = view.names[0];
      var v = doc.createElement('span');
      v.className = 'versus';
      v.textContent = 'v';
      var b = doc.createElement('span');
      b.textContent = view.names[1];
      h1.appendChild(a);
      h1.appendChild(v);
      h1.appendChild(b);
      h1.setAttribute('aria-label', view.names[0] + ' versus ' + view.names[1]);
    } else {
      h1.textContent = view.headline || view.title;
    }
    setText($(doc, 'share-event'), view.event);
    doc.title = docTitle(route, view);
  }

  function fetchJSON(url, fetchImpl, timeoutMs) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer;
    var timeout = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        if (controller) controller.abort();
        reject(new Error('timeout'));
      }, timeoutMs);
    });
    var request = fetchImpl(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'default',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    });
    return Promise.race([request, timeout]).then(
      function (v) { clearTimeout(timer); return v; },
      function (e) { clearTimeout(timer); throw e; }
    );
  }

  /* Entry point on 404.html. Returns a promise for tests/tools. */
  function start(win) {
    var doc = win.document;
    var mark = function (state) {
      doc.documentElement.setAttribute('data-share-state', state);
      return state;
    };
    var route = parseRoute(win.location.pathname);
    if (!route) {
      doc.documentElement.classList.remove('route-share');
      return Promise.resolve(mark('not-found'));
    }
    doc.documentElement.classList.add('route-share');
    renderGeneric(doc, route);

    var site = win.LiveShotSite;
    var base = site ? site.apiBase(doc) : 'https://api.liveshotapp.com';
    if (!/^https?:\/\//.test(base) || typeof win.fetch !== 'function') return Promise.resolve(mark('generic'));
    var url = base.replace(/\/+$/, '') + route.endpoint + route.id + '/';

    return fetchJSON(url, win.fetch.bind(win), TIMEOUT_MS).then(function (data) {
      var view = validatePayload(route, data);
      if (!view) return 'generic';
      renderView(doc, route, view);
      return 'named';
    }, function () {
      return 'generic';
    }).then(mark);
  }

  var api = {
    parseRoute: parseRoute,
    looksLikeSpoiler: looksLikeSpoiler,
    cleanText: cleanText,
    eventLabel: eventLabel,
    validatePayload: validatePayload,
    docTitle: docTitle,
    fetchJSON: fetchJSON,
    start: start,
    TIMEOUT_MS: TIMEOUT_MS
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else if (root.document) {
    root.LiveShotShare = api;
    var run = function () { start(root); };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', run);
    } else {
      run();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
