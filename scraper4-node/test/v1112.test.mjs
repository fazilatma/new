// v10.812 — on PC (viewport >= 900px) the main tab bar
// («شروع، تنظیمات، نتایج و…») was deliberately un-stuck by a
// desktop media query (.main-tabs{position:static;…} pill under
// the header), so it scrolled away. It is now fixed to the
// viewport bottom on desktop too (same as mobile), with body
// bottom padding raised to clear the bar height. Node + PHP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.mjs';

const FIXED_RULE = '.main-tabs{position:fixed;bottom:0;left:0;right:0;border-radius:0';

test('v10.812 static guards: desktop tab bar sticky in Node + PHP', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');

  for (const [name, src] of [['node', html], ['php', php]]) {
    assert.ok(src.includes(FIXED_RULE), `${name}: desktop fixed rule`);
    assert.equal(src.includes('.main-tabs{position:static'), false, `${name}: static override gone`);
    const mediaAt = src.indexOf('@media(min-width:900px){body{padding:16px;padding-bottom:92px}');
    assert.ok(mediaAt > 0, `${name}: desktop media query with bottom clearance`);
    const seg = src.slice(mediaAt, mediaAt + 700);
    assert.ok(seg.includes('position:fixed;bottom:0'), `${name}: fixed inside desktop media query`);
    assert.ok(seg.includes('justify-content:center'), `${name}: desktop row tabs centered`);
  }

  assert.match(html, /\{v:'10\.822'/);
  assert.ok(php.includes("const APP_VERSION = '10.846';"), 'php version 10.812');
  assert.ok(php.includes("{v:'10.822'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.822'"), 'php self-audit entry');
});

test('v10.812 served admin page carries the sticky desktop bar CSS', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 's4-v1112-'));
  const server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const res = await fetch(`${base}/admin`);
    const text = await res.text();
    assert.ok(text.includes(FIXED_RULE), 'admin page serves fixed desktop tab bar rule');
    assert.equal(text.includes('.main-tabs{position:static'), false, 'no static override served');
  } finally {
    await new Promise((r) => server.close(r));
    await rm(dataDir, { recursive: true, force: true });
  }
});
