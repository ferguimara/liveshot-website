/* LiveShot site config + the App Store button.
 *
 * ONE place for the two values that change at launch:
 *   - APP_STORE_URL: empty until the App Store listing is live. While empty,
 *     every [data-app-store] element stays a non-link "Coming soon" label,
 *     so the site never ships a dead App Store link. Set it to the
 *     listing URL (https://apps.apple.com/app/id<NUMBER>) on release day.
 *   - API_BASE: the backend that answers the share landing's
 *     /share/matches/{id}/ and /share/reels/{id}/ lookups. A
 *     <meta name="liveshot-api" content="..."> tag on the page overrides it
 *     (used only by tools/serve.py for local testing).
 *
 * No analytics, no cookies, no storage: the site doesn't track anyone.
 */
(function (root) {
  'use strict';

  var CONFIG = {
    APP_STORE_URL: '',
    API_BASE: 'https://api.liveshotapp.com'
  };

  function apiBase(doc) {
    var meta = doc && doc.querySelector ? doc.querySelector('meta[name="liveshot-api"]') : null;
    var override = meta && meta.getAttribute('content');
    return (override && override.trim()) || CONFIG.API_BASE;
  }

  /* Turn each [data-app-store] placeholder into a real link once the
   * listing URL exists. Only https://apps.apple.com URLs are accepted. */
  function upgradeAppStoreButtons(doc) {
    var url = CONFIG.APP_STORE_URL;
    if (!url || !/^https:\/\/apps\.apple\.com\//.test(url)) return 0;
    var nodes = doc.querySelectorAll('[data-app-store]');
    for (var i = 0; i < nodes.length; i++) {
      var span = nodes[i];
      var a = doc.createElement('a');
      a.className = 'btn btn-primary';
      a.href = url;
      a.textContent = 'Download on the App Store';
      span.parentNode.replaceChild(a, span);
    }
    return nodes.length;
  }

  var api = { CONFIG: CONFIG, apiBase: apiBase, upgradeAppStoreButtons: upgradeAppStoreButtons };
  root.LiveShotSite = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else if (root.document) {
    var run = function () { upgradeAppStoreButtons(root.document); };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', run);
    } else {
      run();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
