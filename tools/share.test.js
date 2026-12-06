// Unit tests for assets/share.js and assets/site.js (pure functions).
// Run: node --test tools/share.test.js
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const share = require(path.join(__dirname, '..', 'assets', 'share.js'));
const site = require(path.join(__dirname, '..', 'assets', 'site.js'));

const ID = '00000000-0000-4000-8000-000000000001';

test('parseRoute accepts only /match/<uuid> and /h/<uuid>', () => {
  assert.deepEqual(share.parseRoute('/match/' + ID), { kind: 'match', id: ID, endpoint: '/share/matches/' });
  assert.deepEqual(share.parseRoute('/match/' + ID + '/'), { kind: 'match', id: ID, endpoint: '/share/matches/' });
  assert.deepEqual(share.parseRoute('/h/' + ID), { kind: 'reel', id: ID, endpoint: '/share/reels/' });
  assert.equal(share.parseRoute('/match/' + ID.toUpperCase()).id, ID, 'ids are lower-cased');
  for (const bad of ['/match/', '/match/123', '/match/' + ID + 'x', '/match/' + ID + '/extra',
                     '/h/../../etc', '/m/' + ID, '/match/%3Cscript%3E', '/tournament/' + ID, '', null]) {
    assert.equal(share.parseRoute(bad), null, String(bad));
  }
});

test('looksLikeSpoiler catches scores and result words, not initials or rounds', () => {
  for (const s of ['6-4', '7–6', '6 - 3', 'Zverev d. Fritz', 'Sinner beats Alcaraz', 'Gauff wins',
                   'Osaka retired', 'walkover', '6:4', 'Champion']) {
    assert.equal(share.looksLikeSpoiler(s), true, s);
  }
  for (const s of ['D. Medvedev', 'A. Zverev', 'Round 1', 'R128', 'Gauff v Osaka · AO R128',
                   'Australian Open 2027', "Quarter-finals", 'Round of 16']) {
    assert.equal(share.looksLikeSpoiler(s), false, s);
  }
});

test('cleanText rejects non-strings, empties, overlong and spoiler strings', () => {
  assert.equal(share.cleanText('  A.\n Zverev ', 60), 'A. Zverev');
  assert.equal(share.cleanText(42, 60), '');
  assert.equal(share.cleanText('', 60), '');
  assert.equal(share.cleanText('x'.repeat(61), 60), '');
  assert.equal(share.cleanText('A. Zverev 6-4', 60), '');
});

test('eventLabel joins name, year and round', () => {
  assert.equal(share.eventLabel({ name: 'Australian Open', round: 'R1', round_label: 'Round 1', year: 2027 }),
               'Australian Open 2027 · Round 1');
  assert.equal(share.eventLabel({ name: 'United Cup 2027', year: 2027 }), 'United Cup 2027');
  assert.equal(share.eventLabel({ name: 'Brisbane', round: 'QF' }), 'Brisbane · QF');
  assert.equal(share.eventLabel(null), '');
  assert.equal(share.eventLabel({ name: '' }), '');
});

test('validatePayload: a good match payload yields names + event, never more', () => {
  const route = share.parseRoute('/match/' + ID);
  const view = share.validatePayload(route, {
    kind: 'match', id: ID, title: 'Zverev v Fritz',
    players: [{ short_name: 'A. Zverev', last_name: 'Zverev' }, { short_name: 'T. Fritz', last_name: 'Fritz' }],
    event: { name: 'Australian Open', round: 'R1', round_label: 'Round 1', year: 2027 },
    score: '6-4 6-3', winner_id: 'x', status: 'completed'
  });
  assert.deepEqual(view, { names: ['A. Zverev', 'T. Fritz'], title: 'Zverev v Fritz', headline: 'Zverev v Fritz', event: 'Australian Open 2027 · Round 1' });
  assert.equal(share.docTitle(route, view), 'A. Zverev v T. Fritz · LiveShot');
});

test('validatePayload: falls back to last_name, rejects wrong kind/id/shape/spoilers', () => {
  const route = share.parseRoute('/match/' + ID);
  const players = [{ short_name: '', last_name: 'Zverev' }, { last_name: 'Fritz' }];
  assert.deepEqual(share.validatePayload(route, { kind: 'match', id: ID, players }).names, ['Zverev', 'Fritz']);
  assert.equal(share.validatePayload(route, { kind: 'reel', id: ID, players }), null);
  assert.equal(share.validatePayload(route, { kind: 'match', id: '00000000-0000-4000-8000-000000000009', players }), null);
  assert.equal(share.validatePayload(route, { kind: 'match', id: ID, players: [players[0]] }), null);
  assert.equal(share.validatePayload(route, { kind: 'match', id: ID,
    players: [{ short_name: 'A. Zverev 6-4' }, { short_name: 'T. Fritz' }] }), null);
  // Fail closed: one spoiler string anywhere rejects the whole payload, even
  // when a clean fallback (last_name) exists or the bad field is the title.
  assert.equal(share.validatePayload(route, { kind: 'match', id: ID,
    players: [{ short_name: 'A. Zverev 6-4', last_name: 'Zverev' }, { short_name: 'T. Fritz' }] }), null);
  assert.equal(share.validatePayload(route, { kind: 'match', id: ID, title: 'Zverev d. Fritz',
    players: [{ short_name: 'A. Zverev' }, { short_name: 'T. Fritz' }] }), null);
  assert.equal(share.validatePayload(route, { kind: 'match', id: ID,
    players: [{ short_name: 'A. Zverev' }, { short_name: 'T. Fritz' }], event: { name: 'Final: Zverev won' } }), null);
  assert.equal(share.validatePayload(route, null), null);
  assert.equal(share.validatePayload(route, 'nope'), null);
});

test('validatePayload: reels need a clean title', () => {
  const route = share.parseRoute('/h/' + ID);
  assert.deepEqual(share.validatePayload(route, { kind: 'reel', id: ID, title: 'Gauff v Osaka · AO R128', event: null }),
                   { names: null, title: 'Gauff v Osaka · AO R128', headline: 'Gauff v Osaka · AO R128', event: '' });
  const withEvent = share.validatePayload(route, { kind: 'reel', id: ID, title: 'Gauff v Osaka · AO R128',
    event: { name: 'Australian Open', round_label: 'Round of 128', year: 2027 } });
  assert.equal(withEvent.headline, 'Gauff v Osaka', 'the event line carries the context');
  assert.equal(share.docTitle(route, withEvent), 'Gauff v Osaka · AO R128 · LiveShot');
  assert.equal(share.validatePayload(route, { kind: 'reel', id: ID, title: 'Gauff beats Osaka' }), null);
  assert.equal(share.validatePayload(route, { kind: 'reel', id: ID }), null);
});

test('site.js: App Store buttons stay placeholders until a real apps.apple.com URL is set', () => {
  assert.equal(site.CONFIG.APP_STORE_URL, '', 'ships empty until the listing is live');
  const fakeDoc = { querySelectorAll: () => { throw new Error('should not query'); } };
  assert.equal(site.upgradeAppStoreButtons(fakeDoc), 0);
  site.CONFIG.APP_STORE_URL = 'https://evil.example/app';
  assert.equal(site.upgradeAppStoreButtons(fakeDoc), 0, 'non-Apple URLs are ignored');
  site.CONFIG.APP_STORE_URL = '';
});

test('site.js: apiBase prefers the meta override, then the default', () => {
  const doc = (content) => ({ querySelector: () => (content === null ? null : { getAttribute: () => content }) });
  assert.equal(site.apiBase(doc(null)), 'https://api.liveshotapp.com');
  assert.equal(site.apiBase(doc('')), 'https://api.liveshotapp.com');
  assert.equal(site.apiBase(doc('http://127.0.0.1:8001')), 'http://127.0.0.1:8001');
});

test('fetchJSON gives up after the timeout and aborts the request', async () => {
  let aborted = false;
  const neverAnswers = (url, opts) => {
    opts.signal.addEventListener('abort', () => { aborted = true; });
    return new Promise(() => {});
  };
  const t0 = Date.now();
  await assert.rejects(share.fetchJSON('https://api.example/x', neverAnswers, 60), /timeout/);
  assert.ok(Date.now() - t0 < 1000, 'rejects promptly');
  assert.equal(aborted, true, 'the request is aborted');
  assert.equal(share.TIMEOUT_MS, 4000, 'the page gives up after 4 s');
});

test('fetchJSON rejects non-2xx and sends no credentials', async () => {
  let seen;
  const f = (url, opts) => { seen = opts; return Promise.resolve({ ok: false, status: 404, json: () => ({}) }); };
  await assert.rejects(share.fetchJSON('https://api.example/x', f, 1000), /http 404/);
  assert.equal(seen.credentials, 'omit');
  assert.equal(seen.method, 'GET');
  const g = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ a: 1 }) });
  assert.deepEqual(await share.fetchJSON('https://api.example/x', g, 1000), { a: 1 });
});
