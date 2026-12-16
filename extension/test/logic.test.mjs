import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDomain, parseDomains, matchesDomain, buildRules, domainPermissions } from '../lib/domains.js';
import { allowanceLeft, localDate } from '../lib/allowance.js';

test('domain parsing and matching use domain boundaries', () => {
  assert.deepEqual(parseDomains(' YouTube.com\nreddit.com, youtube.com.'), ['youtube.com', 'reddit.com']);
  assert.equal(matchesDomain('m.youtube.com', 'youtube.com'), true);
  assert.equal(matchesDomain('notyoutube.com', 'youtube.com'), false);
  for (const invalid of ['https://youtube.com', '*.youtube.com', 'bad domain.com', 'x.com/path']) assert.throws(() => normalizeDomain(invalid));
});
test('rules redirect main-frame requests for each domain and subdomains', () => {
  const rules = buildRules(['youtube.com', 'youtube.com', 'reddit.com'], 'chrome-extension://id/blocked.html');
  assert.equal(rules.length, 2);
  assert.deepEqual(rules[0].condition, { requestDomains: ['youtube.com'], resourceTypes: ['main_frame'] });
  assert.equal(rules[0].action.redirect.url, 'chrome-extension://id/blocked.html');
  assert.deepEqual(domainPermissions(['x.com']), ['http://*.x.com/*', 'https://*.x.com/*']);
});
test('allowance uses local calendar day and never goes below zero', () => {
  const now = new Date(2026, 11, 15, 12).getTime();
  const yesterday = new Date(2026, 11, 14, 23, 59).getTime();
  assert.equal(localDate(now), '2026-12-15');
  assert.equal(allowanceLeft([{ startedAt: yesterday, minutes: 15 }, { startedAt: now, minutes: 10 }], now), 20);
  assert.equal(allowanceLeft([{ startedAt: now, minutes: 40 }], now), 0);
  assert.equal(allowanceLeft([{ startedAt: now + 1, minutes: 15 }], now), 30);
});
