// v10.798 — start-extract dead-end for seeded Snappshop profiles:
//  - admin engine selects must offer snappshop_api (loading the
//    profile previously reset its engine to 'selectors'),
//  - seeded profiles must carry lifecycle stamps so autosave and
//    the pre-start save work (updated_at was 0),
//  - save_profile must not downgrade a stored API engine when a
//    stale form sends 'selectors' without a container selector,
//  - backendExtractFor falls back to server settings when the
//    pre-start save is rejected as profile_form_not_ready and the
//    form has no unsaved edits.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.mjs';
import { createStore } from '../src/store.mjs';

const PK = 'snappshop.ir_category_fragrances_perfumes';
const PURL = 'https://snappshop.ir/category/fragrances-perfumes';

function snapProfile(over = {}) {
  return {
    name: 'اسنپ شاپ- عطر و ادکلن (9)',
    url: PURL,
    pages: 0,
    pagType: 'query_page',
    pagVal: '',
    extractionEngine: 'snappshop_api',
    selectors: {},
    detailSelectors: {},
    products: [],
    productsOrder: [],
    ...over,
  };
}

// ------------------------------------------------------------ store unit

test('v10.798 seeded profiles get lifecycle stamps on first load', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-v1098-seed-'));
  try {
    await writeFile(join(dir, 'profiles-seed.json'), JSON.stringify({ [PK]: snapProfile() }));
    const store = createStore(dir);
    const profiles = await store.loadProfiles();
    assert.ok(profiles[PK], 'seeded profile present');
    assert.ok(parseInt(profiles[PK].updatedAt, 10) > 0, `updatedAt=${profiles[PK].updatedAt}`);
    assert.ok(parseInt(profiles[PK].settingsUpdatedAt, 10) > 0,
      `settingsUpdatedAt=${profiles[PK].settingsUpdatedAt}`);
    assert.ok(store.profileSettingsTimestamp(profiles[PK]) > 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------ server level

let server;
let base;
let dataDir;

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 's4-v1098-srv-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({}));
  // Simulate the live seeded file: real profile, no stamps at all.
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({ [PK]: snapProfile() }));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

async function getJson(path) {
  const res = await fetch(base + path);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

async function postForm(fields) {
  const res = await fetch(base + '/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, body, text };
}

test('v10.798 load_profile stamps missing timestamps from the profiles file', async () => {
  const r = await getJson(`/?load_profile=${encodeURIComponent(PK)}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true, r.text);
  assert.ok(parseInt(r.json.updated_at, 10) > 0, `updated_at=${r.json.updated_at}`);
  assert.ok(parseInt(r.json.settings_updated_at, 10) > 0,
    `settings_updated_at=${r.json.settings_updated_at}`);
  assert.equal(r.json.profile.extractionEngine, 'snappshop_api');
});

test('v10.798 autosave from a stale form does not downgrade the snappshop engine', async () => {
  const loaded = await getJson(`/?load_profile=${encodeURIComponent(PK)}`);
  assert.equal(loaded.json.ok, true, loaded.text);
  const save = await postForm({
    action: 'save_profile',
    autosave: '1',
    target_key: PK,
    url: PURL,
    loaded_updated_at: String(loaded.json.updated_at),
    loaded_settings_updated_at: String(loaded.json.settings_updated_at),
    // What a stale cached admin page used to send after the engine
    // select silently reset snappshop_api -> selectors on load.
    extractionEngine: 'selectors',
    selectors: '{}',
  });
  assert.equal(save.status, 200, save.text);
  assert.equal(save.body && save.body.ok, true, save.text);
  const onDisk = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
  assert.equal(onDisk[PK].extractionEngine, 'snappshop_api');
});

test('v10.798 intentional switch to selectors WITH a container is honored', async () => {
  const loaded = await getJson(`/?load_profile=${encodeURIComponent(PK)}`);
  assert.equal(loaded.json.ok, true, loaded.text);
  const save = await postForm({
    action: 'save_profile',
    autosave: '1',
    target_key: PK,
    url: PURL,
    loaded_updated_at: String(loaded.json.updated_at),
    loaded_settings_updated_at: String(loaded.json.settings_updated_at),
    extractionEngine: 'selectors',
    selectors: JSON.stringify({ container: 'div.product-list article' }),
  });
  assert.equal(save.body && save.body.ok, true, save.text);
  const onDisk = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
  assert.equal(onDisk[PK].extractionEngine, 'selectors');
});

// ------------------------------------------------------------ static guards

test('v10.798 admin form offers snappshop_api in both engine selects', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const count = (html.match(/<option value="snappshop_api">/g) || []).length;
  assert.ok(count >= 2, `snappshop_api options=${count}`);
  assert.match(html, /profile_form_not_ready'&&typeof isDirty/);
  assert.match(html, /\{v:'10\.801'/);
});
