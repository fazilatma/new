// v10.806 — Start-table equalize must not be gated by the send-tab
// shop picker (send_shop_ids): the per-cell click is itself the
// explicit destination selection. The vendor must still exist with
// a token and the Basalam master toggle must not be off.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.mjs';
import { bslShopExistsForSend, bslShopSelectedForSend } from '../src/basalam.mjs';

let server;
let base;
let dataDir;

const CN_PICKER_EMPTY = { basalam: { token: 'tok-555', vendor_id: 555, send_shop_ids: [] } };

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 's4-v1106-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify(CN_PICKER_EMPTY));
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    testprof: { name: 'پروفایل تست', url: 'https://example.com/shop', products: [], productsOrder: [] },
  }));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

async function postEqualize(destination) {
  const res = await fetch(base + '/?start_profile_destination_equalize=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      start_profile_destination_equalize: '1',
      profile_key: 'testprof',
      destination,
    }).toString(),
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, body, text };
}

test('v10.806 unit: exists ignores picker, selected still honors it', () => {
  assert.equal(bslShopExistsForSend(CN_PICKER_EMPTY, 555), true);
  assert.equal(bslShopSelectedForSend(CN_PICKER_EMPTY, 555), false, 'picker filter unchanged for matrix/fan-out');
  assert.equal(bslShopExistsForSend(CN_PICKER_EMPTY, 999), false, 'unknown vendor');
  assert.equal(bslShopExistsForSend({ basalam: { token: '', vendor_id: 555 } }, 555), false, 'no token');
  assert.equal(bslShopExistsForSend({ basalam: { token: 't', vendor_id: 555, enabled: false } }, 555), false, 'master off');
  assert.equal(bslShopExistsForSend(CN_PICKER_EMPTY, 0), false);
  assert.equal(bslShopSelectedForSend({ basalam: { token: 't', vendor_id: 555 } }, 555), true, 'legacy null selection = all shops');
});

test('v10.806 equalize passes the gate with an empty send picker', async () => {
  const r = await postEqualize('bsl:555');
  assert.notEqual(r.body?.error, 'destination_not_enabled', `gate passed (status=${r.status} body=${r.text.slice(0, 200)})`);
});

test('v10.806 equalize still rejects unknown/malformed destinations', async () => {
  const unknown = await postEqualize('bsl:999');
  assert.equal(unknown.status, 400);
  assert.equal(unknown.body?.error, 'destination_not_enabled');
  const empty = await postEqualize('');
  assert.equal(empty.status, 400);
  assert.equal(empty.body?.error, 'destination_not_enabled');
  const junk = await postEqualize('telegram');
  assert.equal(junk.status, 400);
  assert.equal(junk.body?.error, 'destination_not_enabled');
});

test('v10.806 equalize respects the Basalam master toggle', async () => {
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({
    basalam: { token: 'tok-555', vendor_id: 555, enabled: false, send_shop_ids: [555] },
  }));
  try {
    const r = await postEqualize('bsl:555');
    assert.equal(r.status, 400);
    assert.equal(r.body?.error, 'destination_not_enabled');
  } finally {
    await writeFile(join(dataDir, 'connections.json'), JSON.stringify(CN_PICKER_EMPTY));
  }
});

test('v10.806 static guards', async () => {
  const sa = await readFile(new URL('../src/settingsAdmin.mjs', import.meta.url), 'utf8');
  const bs = await readFile(new URL('../src/basalam.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(bs.includes('export function bslShopExistsForSend'), 'exists helper exported');
  assert.ok(sa.includes('bslShopExistsForSend(cn, parseInt(destMatch[1]'), 'equalize gate uses exists helper');
  assert.match(html, /\{v:'10\.807'/);
});
