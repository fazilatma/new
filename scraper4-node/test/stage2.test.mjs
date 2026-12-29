import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createServer } from '../server.mjs';
import { profileKey } from '../src/compat/urls.mjs';
import { createStore } from '../src/store.mjs';
import {
  aiWorkerNormalizeUrl,
  matrixPricingFingerprint,
  normalizeSaveConnections,
  shopPricingSignature,
} from '../src/connections.mjs';

let server;
let base;
let dataDir;
let store;
const savedProxyOrigin = process.env.S4_PHP_ORIGIN;
delete process.env.S4_PHP_ORIGIN;
delete process.env.S4_GH_BRANCH;
// Stage 3: settings_menu_click is guarded by s4RequireAuthenticatedMutation;
// with access control disabled the deploy token is the PHP-parity path.
process.env.S4_DEPLOY_TOKEN = 'stage2-deploy-token';

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 's4-stage2-'));
  store = createStore(dataDir);
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  if (savedProxyOrigin !== undefined) process.env.S4_PHP_ORIGIN = savedProxyOrigin;
  await rm(dataDir, { recursive: true, force: true });
});

async function postForm(fields, path = '/') {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    fd.append(key, typeof value === 'string' ? value : JSON.stringify(value));
  }
  const res = await fetch(base + path, { method: 'POST', body: fd });
  return { status: res.status, body: await res.json() };
}

async function getJson(path) {
  const res = await fetch(base + path);
  return { status: res.status, body: await res.json() };
}

test('load_connections returns the PHP missing-file defaults', async () => {
  const { status, body } = await postForm({ action: 'load_connections' });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.deepEqual(body.connections.woocommerce, []);
  assert.equal(body.connections.basalam.vendor_id, 0);
  assert.equal(body.connections.basalam.preparation_days, 3);
  assert.equal(body.connections.basalam.weight, 500);
  assert.equal(body.connections.basalam.send_shop_ids, null);
  assert.deepEqual(body.connections.standalone_storefront.payment_adapters, []);
});

const SAVE_PAYLOAD = {
  woocommerce: {
    enabled: true,
    store_url: ' https://x.test ',
    consumer_key: 'ck',
    consumer_secret: 'cs',
    default_category: '7',
    default_status: 'publish',
    stock_quantity: 5,
    manage_stock: true,
    price_mode: 'percent',
    price_val: 12.5,
    price_round: 100,
    sync_mode: 'API',
    sync_fallback: 'bogus',
  },
  basalam: {
    enabled: true,
    token: 'tok',
    vendor_id: 42,
    preparation_days: 2,
    weight: 800,
    package_weight: 900,
    stock: 3,
    category_id: 11,
    auto_category: true,
    send_shop_ids: [42, 42, 7, 0],
    shop_send_mode: 'parallel',
    delay_ms: 100,
    fallback_cat_ids: [1, 0, 2],
    price_mode: 'multiplier',
    price_val: 1.2,
    price_round: 10,
    vendors: [
      { vendor_id: 42, token: 'vt', name: 'Shop', price_mode: 'percent', price_val: 5 },
      { vendor_id: 0, token: 'x' },
    ],
  },
  ping_every: '3',
  catlearn_words: '99',
  retire_mode: 'delete',
  retire_bsl_action: 'delete_force',
  telegram: { enabled: true, token: 'tt', chat_ids: { orders: '-100' } },
  cron_lock_min: '9999',
};

test('save_connections normalises like PHP and persists to connections.json', async () => {
  const { status, body } = await postForm({ action: 'save_connections', ...SAVE_PAYLOAD });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.message, 'ذخیره شد');
  assert.equal(body.matrix_refresh_pending, true);
  assert.equal(body.matrix_repriced.deferred, true);

  const loaded = await postForm({ action: 'load_connections' });
  const cn = loaded.body.connections;
  assert.equal(cn.woocommerce.store_url, 'https://x.test');
  assert.equal(cn.woocommerce.sync_mode, 'api');
  assert.equal(cn.woocommerce.sync_fallback, 'api_then_direct');
  assert.equal(cn.woocommerce.default_category, 7);
  assert.deepEqual(cn.basalam.send_shop_ids, [42, 7]);
  assert.ok(cn.basalam.send_shop_ids_at > 0);
  assert.equal(cn.basalam.vendors.length, 1);
  assert.equal(cn.basalam.vendors[0].vendor_id, 42);
  assert.deepEqual(cn.basalam.fallback_cat_ids, [1, 2]);
  assert.equal(cn.ping_every, 3);
  assert.equal(cn.catlearn_words, 5); // clamped to CATLEARN_MAX_WORDS
  assert.equal(cn.retire_mode, 'delete');
  assert.equal(cn.retire_bsl_action, 'delete'); // delete_force is Woo-only; Basalam falls back
  assert.equal(cn.telegram.chat_ids.orders, '-100');
  assert.equal(cn.telegram.chat_ids.conversations, '');
  assert.equal(cn.telegram.all_same, true);
  assert.equal(cn.cron_lock_min, 240);

  const raw = await readFile(join(dataDir, 'connections.json'), 'utf8');
  assert.match(raw, /\n {4}"/); // pretty-printed like PHP writeJsonFile
  assert.deepEqual(JSON.parse(raw), cn);
});

test('identical second save reports no matrix refresh pending', async () => {
  const { body } = await postForm({ action: 'save_connections', ...SAVE_PAYLOAD });
  assert.equal(body.ok, true);
  assert.equal(body.matrix_refresh_pending, false);
  assert.equal(body.matrix_repriced.deferred, false);
});

const PROFILE_URL = 'https://shop.example/cat?page=1';
const PROFILE_KEY = profileKey(PROFILE_URL);

test('load_profile resolves by URL and reports settings timestamp', async () => {
  await store.saveProfiles({
    [PROFILE_KEY]: {
      name: 'Stage2UniqueShopZZ',
      url: PROFILE_URL,
      updatedAt: 111,
      settingsUpdatedAt: 222,
      products: [{ a: 1 }, { b: 2 }],
    },
  });
  const { status, body } = await getJson(`/?load_profile=${encodeURIComponent(PROFILE_URL)}`);
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.key, PROFILE_KEY);
  assert.equal(body.updated_at, 111);
  assert.equal(body.settings_updated_at, 222);
  assert.equal(body.profile.products.length, 2);

  const missing = await getJson('/?load_profile=https%3A%2F%2Fnope.example%2Fx');
  assert.equal(missing.body.ok, false);
  assert.equal(missing.body.error, 'Not found');
});

test('index embeds profile summaries; tombstoned profiles disappear', async () => {
  const html = await (await fetch(base + '/admin')).text();
  assert.match(html, /"productCount":2/);
  assert.match(html, /Stage2UniqueShopZZ/);
  assert.match(html, /S4_LOADED_SHA='[0-9a-f]{12}'/);

  await writeFile(join(dataDir, 'profiles_deleted.json'), JSON.stringify({ [PROFILE_KEY]: { deleted_at: 1 } }));
  const gone = await getJson(`/?load_profile=${encodeURIComponent(PROFILE_URL)}`);
  assert.equal(gone.body.ok, false);
  const html2 = await (await fetch(base + '/admin')).text();
  assert.doesNotMatch(html2, /Stage2UniqueShopZZ/);
});

test('runtime_health, code_update_status and code_auto_update shapes', async () => {
  const health = await getJson('/?runtime_health=1&_health=123');
  assert.equal(health.body.ok, true);
  assert.equal(health.body.version, '10.816');
  assert.equal(health.body.sapi, 'node');
  assert.equal(typeof health.body.at, 'number');

  const status = await getJson('/?code_update_status=1');
  assert.equal(status.body.ok, true);
  assert.equal(status.body.disk_version, '10.816'); // must equal S4_LOADED_VERSION: no reload loop
  assert.match(status.body.disk_sha, /^[0-9a-f]{12}$/);
  assert.match(status.body.source, /^fazilatma\/new@/);
  assert.equal(status.body.auto_interval, 120);
  assert.equal(status.body.deploy_php_required, false);

  const auto = await getJson('/?code_auto_update=1&_watch=1');
  assert.equal(auto.body.ok, true);
  assert.equal(auto.body.disk_sha, status.body.disk_sha);
  assert.equal(auto.body.skipped, true);
});

test('cron_visual_pulse filters by after cursor and since_ms', async () => {
  await store.writeJson('.cron_visual_pulse.json', {
    latest_id: 2,
    events: [
      { id: 1, kind: 'internal', at_ms: 1000 },
      { id: 2, kind: 'external', at_ms: 2000 },
    ],
  });
  const after1 = await getJson('/?cron_visual_pulse=1&after=1');
  assert.equal(after1.body.latest_id, 2);
  assert.deepEqual(after1.body.events.map((e) => e.id), [2]);
  const after2 = await getJson('/?cron_visual_pulse=1&after=2');
  assert.deepEqual(after2.body.events, []);
  const since = await getJson('/?cron_visual_pulse=1&since_ms=1500');
  assert.deepEqual(since.body.events.map((e) => e.id), [2]);
});

test('settings menu clicks are recorded and listed', async () => {
  const first = await postForm({ settings_menu_click: '1', menu_key: 'general', menu_label: 'تنظیمات عمومی', token: 'stage2-deploy-token' });
  assert.equal(first.body.ok, true);
  assert.equal(first.body.count, 1);
  const second = await postForm({ settings_menu_click: '1', menu_key: 'general', menu_label: 'تنظیمات عمومی', token: 'stage2-deploy-token' });
  assert.equal(second.body.count, 2);
  const list = await getJson('/?settings_menu_clicks=1');
  assert.equal(list.body.ok, true);
  assert.equal(list.body.items.general.count, 2);
});

test('sync_matrix_status reads progress/result files', async () => {
  const empty = await getJson('/?sm_live_status=1');
  // GET without action falls through to 501; the UI always POSTs the action.
  assert.equal(empty.status, 501);

  const initial = await postForm({ action: 'sync_matrix_status' }, '/?sm_live_status=1');
  assert.equal(initial.body.ok, true);
  assert.equal(initial.body.running, false);
  assert.equal(initial.body.has_result, false);
  assert.equal(initial.body.job, 'build');

  await writeFile(join(dataDir, 'sync_matrix_result.json'), JSON.stringify({
    rows: [{}, {}],
    selected_destinations: ['woo'],
  }));
  const withResult = await postForm({ action: 'sync_matrix_status' }, '/?sm_live_status=1');
  assert.equal(withResult.body.has_result, true);
  assert.equal(withResult.body.result_rows, 2);
  assert.deepEqual(withResult.body.result_destinations, ['woo']);
  assert.equal(withResult.body.result_pricing_stale, true); // no stored signature yet
});

test('feedback pollers answer with explicit deferred shapes', async () => {
  const cron = await getJson('/?internal_cron_feedback=1&_pulse=1');
  assert.equal(cron.body.ok, true);
  assert.equal(cron.body.enabled, true);
  assert.equal(typeof cron.body.due, 'boolean');

  const ops = await getJson('/?ops_feedback=1&repair=1');
  assert.equal(ops.body.ok, true);
  assert.equal(ops.body.worker.active, false);
  assert.equal(typeof ops.body.profiles_count, 'number');

  const php = await getJson('/?php_runtime_status=1');
  assert.equal(php.body.ok, true);
  assert.equal(php.body.deferred, true);
  assert.equal(php.body.php.sapi, 'node');

  const extract = await getJson('/?internal_extract_feedback=1');
  assert.equal(extract.body.ok, true);
  assert.equal(extract.body.deferred, true);
});

test('un-migrated endpoints still return the explicit 501', async () => {
  const post = await postForm({ action: 'some_future_action' });
  assert.equal(post.status, 501);
  assert.equal(post.body.error, 'endpoint_not_migrated_yet');
  const get = await getJson('/?some_future_probe=1');
  assert.equal(get.status, 501);
  assert.equal(get.body.error, 'endpoint_not_migrated_yet');
});

test('unit: pricing signature, fingerprint and url cleanup', () => {
  const cn = {
    woocommerce: { price_mode: 'percent', price_val: 5, price_round: 100 },
    basalam: {
      vendor_id: 42,
      vendors: [
        { vendor_id: 9, price_mode: 'none', price_val: 0 },
        { vendor_id: 3, price_mode: 'multiplier', price_val: 1.5 },
      ],
    },
  };
  const sig = shopPricingSignature(cn);
  assert.ok(sig.indexOf('v3:') < sig.indexOf('v9:'), 'vendor rows are sorted');
  const fp1 = matrixPricingFingerprint({ p1: { priceMode: 'percent', priceVal: 10, roundPrice: 100 } }, cn);
  const fp2 = matrixPricingFingerprint({ p1: { priceMode: 'percent', priceVal: 10, roundPrice: 100 } }, cn);
  const fp3 = matrixPricingFingerprint({ p1: { priceMode: 'percent', priceVal: 11, roundPrice: 100 } }, cn);
  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fp3);
  assert.equal(aiWorkerNormalizeUrl('}])>badhttps://api.example.com:443/v1/'), 'https://api.example.com/v1');
  assert.equal(aiWorkerNormalizeUrl(''), '');
});

test('unit: profileResolveKey unique-URL match and retire clamp', () => {
  const profiles = { k1: { url: 'https://a.test/list?x=1' } };
  assert.equal(store.profileResolveKey('https://a.test/list?x=1', profiles), 'k1');
  assert.equal(store.profileResolveKey('', profiles), null);
  const { conn } = normalizeSaveConnections({}, { retire_max_pct: '150', telegram: { all_same: '0' } });
  assert.equal(conn.retire_max_pct, 100);
  assert.equal(conn.telegram.all_same, false);
});

test('unit: profiles.json is written compact like PHP writeJsonFile', async () => {
  await store.saveProfiles({ a: { name: 'A' } });
  const raw = await readFile(join(dataDir, 'profiles.json'), 'utf8');
  assert.doesNotMatch(raw, /\n/);
  assert.deepEqual(JSON.parse(raw), { a: { name: 'A' } });
});
