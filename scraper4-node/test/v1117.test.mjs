// v10.817 — Snappshop "minimum products before complete" setting.
// Default 4000: end signals (reported total_pages cap, 404 past the
// cap, API end flag) are probed past instead of completing the run,
// bounded by a 30-page no-fresh probe streak. 0 = legacy behaviour.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapApixNormalizeCfg } from '../src/fetch.mjs';

test('v10.817 normalize: default 4000, explicit values and clamps', () => {
  assert.equal(snapApixNormalizeCfg({}).min_products_before_complete, 4000);
  assert.equal(snapApixNormalizeCfg(null).min_products_before_complete, 4000);
  assert.equal(snapApixNormalizeCfg({ min_products_before_complete: 0 }).min_products_before_complete, 0);
  assert.equal(snapApixNormalizeCfg({ min_products_before_complete: '777' }).min_products_before_complete, 777);
  assert.equal(snapApixNormalizeCfg({ min_products_before_complete: 999999 }).min_products_before_complete, 100000);
});

test('v10.817 static guards (Node + PHP)', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  const extract = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const fetchSrc = await readFile(new URL('../src/fetch.mjs', import.meta.url), 'utf8');
  const settings = await readFile(new URL('../src/settingsAdmin.mjs', import.meta.url), 'utf8');
  for (const [label, src] of [['node', html], ['php', php]]) {
    assert.ok(src.includes('id="snapMinProducts"'), `${label} settings input`);
    assert.ok(src.includes('cfg.min_products_before_complete'), `${label} fill from cfg`);
    assert.ok(src.includes("fd.append('min_products_before_complete'"), `${label} save payload`);
  }
  assert.ok(fetchSrc.includes('min_products_before_complete: 4000'), 'node default 4000');
  assert.ok(settings.includes("'min_products_before_complete'"), 'node save whitelist');
  assert.ok(extract.includes('snapBelowMin'), 'node backend gate');
  assert.ok(extract.includes('snapEndProbeStreak < SNAP_END_PROBE_LIMIT'), 'node bounded probe streak');
  assert.ok(php.includes("'min_products_before_complete' => $num"), 'php cfg normalize');
  assert.ok(php.includes('$_snapBelowMin'), 'php backend gate');
  assert.ok(php.includes('$_snapEndProbeStreak<30'), 'php bounded probe streak');
  assert.ok(php.includes("const APP_VERSION = '10.822';"), 'php version parity');
  assert.ok(php.includes("{v:'10.822'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.822'"), 'php self-audit entry');
});

let server;
let base;
let dataDir;

before(async () => {
  const { createServer } = await import('../server.mjs');
  dataDir = await mkdtemp(join(tmpdir(), 's4-v1117-'));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (dataDir) await rm(dataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
});

test('v10.817 settings roundtrip: default 4000, save 777, save 0 (off)', async () => {
  const getCfg = async () => {
    const d = await (await fetch(base + '/?snap_apix_settings=1')).json();
    assert.equal(d.ok, true);
    return d.cfg;
  };
  assert.equal((await getCfg()).min_products_before_complete, 4000, 'fresh install default');

  const save = async (v) => {
    const res = await fetch(base + '/?snap_apix_settings_save=1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ min_products_before_complete: String(v) }).toString(),
    });
    assert.equal(res.status, 200);
    const d = await res.json();
    assert.equal(d.ok, true);
    return d.cfg;
  };
  assert.equal((await save(777)).min_products_before_complete, 777);
  assert.equal((await getCfg()).min_products_before_complete, 777, 'persisted across GET');
  assert.equal((await save(0)).min_products_before_complete, 0, '0 disables the gate');
});
