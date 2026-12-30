// v10.809 — the Snappshop engine settings submenu in the hamburger
// menu is titled «تنظیمات موتور استخراج اسنپ‌شاپ» (generic, so future
// extraction-engine settings can join the same section), not the
// rest-only «استراحت موتور اسنپ‌شاپ (apix)» from v10.808. Settings
// behaviour is unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from '../server.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NEW_TITLE = '<h3>تنظیمات موتور استخراج اسنپ‌شاپ</h3>';
const OLD_TITLE = '<h3>🧊 استراحت موتور اسنپ‌شاپ (apix)</h3>';

test('v10.809 static guards: submenu title renamed in Node + PHP, rest settings intact', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  assert.ok(html.includes(NEW_TITLE), 'node submenu title');
  assert.equal(html.includes(OLD_TITLE), false, 'old rest-only title gone (node)');
  assert.ok(html.includes('id="snapApixSmenu"'), 'node smenu id kept');
  assert.ok(html.includes('id="snapRestAfter"'), 'rest fields still in the submenu (node)');
  assert.match(html, /\{v:'10\.809'/);
  assert.ok(php.includes(NEW_TITLE), 'php submenu title');
  assert.equal(php.includes(OLD_TITLE), false, 'old rest-only title gone (php)');
  assert.ok(php.includes('id="snapApixSmenu"'), 'php smenu id kept');
  assert.ok(php.includes("const APP_VERSION = '10.819';"), 'php version 10.809');
  assert.ok(php.includes("{v:'10.809'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.809'"), 'php self-audit entry');
});

test('v10.809 live page: hamburger submenu carries the new title and settings load', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 's4-v1109-'));
  const server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const res = await fetch(`${base}/admin`);
    const text = await res.text();
    assert.ok(text.includes('تنظیمات موتور استخراج اسنپ‌شاپ'), 'admin page shows the renamed submenu');
    const cfg = await (await fetch(`${base}/?snap_apix_settings=1`)).json();
    assert.equal(cfg.ok, true);
    assert.equal(cfg.cfg.rest_after_products, 250);
  } finally {
    await new Promise((r) => server.close(r));
    await rm(dataDir, { recursive: true, force: true });
  }
});
