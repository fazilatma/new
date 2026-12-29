// v10.814 — the live-progress box shows the extracting profile's name
// in a distinct color next to its title; PHP gains the uniform /admin
// sub-address (like Node) so live testing uses one URL pattern on
// every instance.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let server;
let base;
let dataDir;

before(async () => {
  const { createServer } = await import('../server.mjs');
  dataDir = await mkdtemp(join(tmpdir(), 's4-v1114-'));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (dataDir) await rm(dataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
});

test('v10.814 live box: profile-name span + setter + payload hook + queue name map (Node + PHP)', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  for (const [label, src] of [['node', html], ['php', php]]) {
    assert.ok(src.includes('id="extractLiveProfile"'), `${label} skeleton profile-name span`);
    assert.ok(src.includes('color:#38bdf8'), `${label} profile span distinct sky color`);
    assert.ok(src.includes('function setExtractLiveProfile(name)'), `${label} setter`);
    assert.ok(src.includes('setExtractLiveProfile(d.profile_name||'), `${label} payload hook`);
    assert.ok(src.includes('window._extractProfileNames'), `${label} queue name map`);
  }
});

test('v10.814 PHP /admin sub-address: admin-path detection skips storefront dispatch', async () => {
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  assert.ok(php.includes('$__s4AdminPath'), 'admin path flag');
  assert.ok(php.includes("preg_match('#(^|/)admin/?$#'"), 'path /admin detector');
  assert.ok(
    php.includes("if (!$__s4AdminPath && function_exists('s4StandaloneDispatch')) s4StandaloneDispatch();"),
    'storefront dispatch skipped for /admin',
  );
  assert.ok(php.includes("const APP_VERSION = '10.814';"), 'php version parity');
  assert.ok(php.includes("{v:'10.814'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.814'"), 'php self-audit entry');
});

test('v10.814 Node serves admin at /admin and /scraper4.php/admin (uniform test address)', async () => {
  for (const path of ['/admin', '/scraper4.php/admin', '/?s4_admin=1']) {
    const res = await fetch(base + path);
    assert.equal(res.status, 200, `${path} status`);
    const text = await res.text();
    assert.ok(text.includes("S4_LOADED_VERSION='10.814'"), `${path} serves the admin shell v10.814`);
    assert.ok(text.includes('extractLiveProfile'), `${path} carries the live profile-name span`);
  }
});
