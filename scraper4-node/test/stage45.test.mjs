// Stage 4/5 tests: extraction engine units (engines/parsers/extract
// helpers), profile CRUD + tombstones (store/profiles), and end-to-end
// runs against a tiny local fake shop (backend_extract direct run,
// pollers, queue status, SSE streams, cron tick, resume).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createShopServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createServer } from '../server.mjs';
import { productKey } from '../src/compat/productKey.mjs';
import { extractPriceNum } from '../src/compat/text.mjs';
import {
  extractCountValidProducts,
  extractMergeDetail,
  extractNormalizeDetailSelectors,
  extractShouldBlockShrinkage,
  galleryNormalizeCfg,
  normalizeDetailExtractMode,
  normalizeExtractionEngine,
} from '../src/engines.mjs';
import { parseListByEngine } from '../src/parsers.mjs';
import {
  detailStockFromPrice,
  extractListEvidenceIdentity,
  extractListEvidenceSummary,
  extractLiveCompare,
  extractPrevMap,
  extractResumePhase,
} from '../src/extract.mjs';
import { createStore } from '../src/store.mjs';

// ------------------------------------------------------------ fake shop

const LIST_PAGE_1 = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<div class="card"><a href="/item/1"><img src="/img1.jpg"></a><h3 class="name">محصول یک</h3><span class="price">10,000</span></div>
<div class="card"><a href="/item/2"><img src="/img2.jpg"></a><h3 class="name">محصول دو</h3><span class="price">20,000</span></div>
</body></html>`;

const LIST_PAGE_2 = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<div class="card"><a href="/item/3"><img src="/img3.jpg"></a><h3 class="name">محصول سه</h3><span class="price">30,000</span></div>
</body></html>`;

function itemHtml(n, price) {
  return `<!doctype html><html><head><meta charset="utf-8">
<title>item ${n}</title></head><body>
<img class="wp-post-image" src="/img${n}.jpg">
<span class="price">${price}</span>
<div class="short-description">توضیح کوتاه ${n}</div>
<table class="shop_attributes">
<tr><th>وزن</th><td>250 گرم</td></tr>
<tr><th>رنگ</th><td>قرمز</td></tr>
</table>
</body></html>`;
}

const ITEM_PRICES = { 1: '11,500', 2: '21,000', 3: '31,000' };

function startShop() {
  const shop = createShopServer((req, res) => {
    const u = new URL(req.url || '/', 'http://localhost');
    if (u.pathname === '/shop') {
      const page = Math.max(1, parseInt(u.searchParams.get('page') || '1', 10) || 1);
      if (page === 1) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(LIST_PAGE_1); }
      if (page === 2) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(LIST_PAGE_2); }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('not found');
    }
    const m = /^\/item\/(\d)$/.exec(u.pathname);
    if (m && ITEM_PRICES[m[1]]) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(itemHtml(m[1], ITEM_PRICES[m[1]]));
    }
    if (/^\/img\d\.jpg$/.test(u.pathname)) {
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      return res.end(Buffer.from([0xff, 0xd8, 0xff]));
    }
    res.writeHead(404);
    res.end('nf');
  });
  return new Promise((resolve) => {
    shop.listen(0, '127.0.0.1', () => resolve({ shop, base: `http://127.0.0.1:${shop.address().port}` }));
  });
}

// ------------------------------------------------------------ unit tests

test('engines: normalizeExtractionEngine aliases', () => {
  assert.equal(normalizeExtractionEngine('browser'), 'playwright');
  assert.equal(normalizeExtractionEngine('reader'), 'jina');
  assert.equal(normalizeExtractionEngine('digikala'), 'digikala_api');
  assert.equal(normalizeExtractionEngine('basalam'), 'basalam_api');
  assert.equal(normalizeExtractionEngine('weird'), 'selectors');
  assert.equal(normalizeDetailExtractMode('inline'), 'inline');
  assert.equal(normalizeDetailExtractMode('bogus'), 'two_stage');
});

test('engines: gallery cfg clamp + detail selector normalization', () => {
  const g = galleryNormalizeCfg({ mode: 'auto', max: 999 });
  assert.equal(g.enabled, true);
  assert.equal(g.max, 30);
  assert.equal(galleryNormalizeCfg({ mode: 'off' }).enabled, false);
  const ds = extractNormalizeDetailSelectors({
    price: { enabled: true, selector: '.p' },
    sku: { enabled: false, selector: '.s' },
    brand: '.b',
    weight: '  ',
  });
  assert.deepEqual(ds, { price: '.p', brand: '.b' });
});

test('engines: merge detail carries fields, count valid, shrinkage guard', () => {
  const merged = extractMergeDetail(
    { title: 'T', price: '100', shortDesc: '' },
    { title: 'T', price: '90', shortDesc: 'desc', sku: 'S1', weight: '100 گرم' },
  );
  assert.equal(merged.price, '100');
  assert.equal(merged.shortDesc, 'desc');
  assert.equal(merged.sku, 'S1');
  assert.equal(extractCountValidProducts([['a', { title: 'x', price: '5' }], ['b', { title: '', price: '5' }]]), 1);
  assert.equal(extractShouldBlockShrinkage(100, 0, {}).blocked, true);
  assert.equal(extractShouldBlockShrinkage(100, 100, {}).blocked, false);
  assert.equal(extractShouldBlockShrinkage(10, 9, {}).blocked, false);
  assert.equal(extractShouldBlockShrinkage(100, 50, { incomplete: true }).blocked, true);
});

test('parsers: parseListByEngine with selectors', () => {
  const sel = { container: '.card', title: '.name', price: '.price', link: 'a', image: 'img' };
  const { rows, usedEngine } = parseListByEngine(LIST_PAGE_1, 'http://shop.test/shop', sel, 'selectors');
  assert.equal(usedEngine, 'selectors');
  const list = Object.values(rows);
  assert.equal(list.length, 2);
  const first = list.find((p) => String(p.title).includes('یک'));
  assert.ok(first);
  assert.equal(first.link, 'http://shop.test/item/1');
  assert.equal(extractPriceNum(first.price), 10000);
});

test('extract helpers: prevMap, live compare, stock, resume phase, identity', () => {
  const pairs = extractPrevMap({ products: [['a', { title: 'A', price: '100' }], ['b', { title: 'B', price: '200' }]] });
  assert.equal(pairs.b.price, '200');
  const flat = extractPrevMap({ products: { a: { title: 'A', price: '1' } } });
  assert.equal(flat.a.title, 'A');

  const cmp = extractLiveCompare(
    { a: { title: 'A', price: '100' }, c: { title: 'C', price: '50' } },
    { a: { title: 'A', price: '100' }, b: { title: 'B', price: '200' } },
  );
  assert.equal(cmp.new, 1);
  assert.equal(cmp.unchanged, 1);
  assert.equal(cmp.price_changed, 0);
  assert.equal(cmp.removed, 1);
  assert.equal(cmp.gone_from_site, 1);

  assert.equal(detailStockFromPrice({ price: '100' }, true), true);
  assert.equal(detailStockFromPrice({ price: '' }, true), false);
  assert.equal(detailStockFromPrice({ price: '100' }, false), null);

  assert.equal(extractResumePhase({ _extract_stage: 'list' }), 'list');
  assert.equal(extractResumePhase({ _extract_stage: 'detail' }), 'detail');
  assert.equal(extractResumePhase({}), 'all');
  assert.equal(extractResumePhase({ _extract_stage: 'stopped', _extract_resume_phase: 'detail' }), 'detail');

  assert.equal(extractListEvidenceIdentity({ link: 'https://x.ir/p/dkp-123?c=1' }).id, 'dkp-123');
  assert.equal(extractListEvidenceIdentity({ link: 'https://x.ir/a/', sku: 'S9' }).id, 'S9');
  const prod = { link: 'https://x.ir/a/1', title: 'T', price: '5' };
  assert.equal(extractListEvidenceIdentity(prod).id, productKey(prod));

  const summary = extractListEvidenceSummary(
    [{ page: 1, ok: true }, { page: 2, ok: true }],
    new Set(['a']), new Set(['u']), new Set(['i']),
    'natural_end', true, 0, true,
  );
  assert.equal(summary.complete, true);
  assert.equal(summary.pages_ok, 2);
});

test('store: tombstones strip deleted profiles and refuse empty overwrite', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-stage45-store-'));
  try {
    const st = createStore(dir);
    const r1 = await st.saveProfilesGuarded({ k1: { url: 'https://a.ir/1', name: 'A' }, k2: { url: 'https://b.ir/2', name: 'B' } });
    assert.equal(r1.ok, true);
    const entry = st.profileSummaryEntry('k1', { url: 'https://a.ir/1', name: 'A', products: [1, 2] });
    assert.equal(entry.key, 'k1');
    assert.equal(entry.productCount, 2);

    await st.markProfileDeleted('k1', 'https://a.ir/1');
    assert.equal(await st.isProfileDeleted('k1'), true);
    const stripped = st.stripDeletedProfiles({ k1: {}, k2: {} }, { k1: 123 });
    assert.deepEqual(Object.keys(stripped), ['k2']);
    const loaded = await st.loadProfiles();
    assert.deepEqual(Object.keys(loaded), ['k2']);

    const refused = await st.saveProfilesGuarded({});
    assert.equal(refused.ok, false);

    await st.clearProfileDeleted('k1', 'https://a.ir/1');
    assert.equal(await st.isProfileDeleted('k1'), false);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

// ------------------------------------------------------------ integration

let server;
let base;
let dataDir;
let shop;
let shopBase;
let profileKeySaved = null;
const savedProxyOrigin = process.env.S4_PHP_ORIGIN;
delete process.env.S4_PHP_ORIGIN;

before(async () => {
  ({ shop, base: shopBase } = await startShop());
  dataDir = await mkdtemp(join(tmpdir(), 's4-stage45-'));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => shop.close(resolve));
  if (savedProxyOrigin !== undefined) process.env.S4_PHP_ORIGIN = savedProxyOrigin;
  await rm(dataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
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

async function getText(path) {
  const res = await fetch(base + path);
  return { status: res.status, text: await res.text() };
}

const SELECTORS = { container: '.card', title: '.name', price: '.price', link: 'a', image: 'img' };
const DETAIL_SELECTORS = { price: '.price', shortDesc: '.short-description', specs: 'table.shop_attributes' };

test('save_profile creates a profile and rejects invalid URLs', async () => {
  const bad = await postForm({ action: 'save_profile', url: 'not-a-url' });
  assert.equal(bad.body.ok, false);

  const saved = await postForm({
    action: 'save_profile',
    url: `${shopBase}/shop`,
    name: 'فروشگاه تست',
    selectors: SELECTORS,
    detailSelectors: DETAIL_SELECTORS,
    detailExtractMode: 'two_stage',
    extractionEngine: 'selectors',
    pages: '0',
    pagType: 'query_page',
    pagVal: 'page',
    syncConfig: { enabled: true, interval: 0 },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.ok, true);
  assert.ok(saved.body.key);
  profileKeySaved = saved.body.key;
});

test('backend_extract direct run extracts list + detail into the profile', async () => {
  const run = await postForm({
    action: 'backend_extract',
    profile_key: profileKeySaved,
    phase: 'all',
    direct: '1',
    pages: '0',
  });
  assert.equal(run.body.ok, true);
  assert.equal(run.body.extracted, 3);
  assert.equal(run.body.products_saved, true);

  const poll = await getJson('/?poll_extract=1');
  assert.equal(poll.body.done, true);
  assert.equal(poll.body.extracted, 3);

  const profiles = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
  const prof = profiles[profileKeySaved];
  assert.ok(prof);
  assert.equal(prof.products.length, 3);
  const first = prof.products.map((e) => e[1]).find((p) => String(p.title).includes('یک'));
  assert.ok(first);
  // Detail price (11,500) replaced the list price (10,000).
  assert.equal(extractPriceNum(first.price), 11500);
  assert.ok(first.specs && String(first.specs).length > 0);
  assert.ok(first._detail_cycle);

  // Queue status + report.
  const qs = await getJson('/?extract_queue_status=1');
  assert.equal(qs.body.ok, true);
  const doneRow = qs.body.entries.find((e) => e.profile_key === profileKeySaved && e.status === 'done');
  assert.ok(doneRow);
  const rep = await getJson(`/?extract_report=1&queue_id=${encodeURIComponent(doneRow.id)}`);
  assert.equal(rep.body.ok, true);
  assert.equal(rep.body.report.extracted, 3);

  const ws = await getJson('/?worker_status=1');
  assert.equal(ws.body.ok, true);
  assert.ok('queue' in ws.body);
});

test('SSE: ?stream=1 emits product/page_done/complete', async () => {
  const qs = new URLSearchParams({
    stream: '1',
    url: `${shopBase}/shop`,
    pages: '10',
    selectors: JSON.stringify(SELECTORS),
    extractionEngine: 'selectors',
    pagType: 'query_page',
    pagVal: 'page',
  });
  const { status, text } = await getText(`/?${qs}`);
  assert.equal(status, 200);
  assert.ok(text.includes('event: product'));
  assert.ok(text.includes('event: page_done'));
  assert.ok(text.includes('event: complete'));
  assert.ok(text.includes('محصول یک') || text.includes('item/1'));
});

test('SSE: ?detail_stream=1 and fetch_missing_stream enrich products', async () => {
  const profiles = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
  const firstKey = profiles[profileKeySaved].products[0][0];
  const qs = new URLSearchParams({
    detail_stream: '1',
    keys: firstKey,
    detailSelectors: JSON.stringify({ price: '.price', shortDesc: '.short-description' }),
    urlMap: JSON.stringify({ [firstKey]: `${shopBase}/item/1` }),
  });
  const ds = await getText(`/?${qs}`);
  assert.equal(ds.status, 200);
  assert.ok(ds.text.includes('event: detail_extracted'));
  assert.ok(ds.text.includes('event: detail_complete'));

  // fetch_missing_stream is SSE: read the raw event stream.
  const fd = new FormData();
  fd.append('action', 'fetch_missing_stream');
  fd.append('items', JSON.stringify([{ key: firstKey, link: `${shopBase}/item/1`, title: 'محصول یک' }]));
  const res = await fetch(base + '/', { method: 'POST', body: fd });
  const text = await res.text();
  assert.ok(text.includes('event: missing_done'));
  assert.ok(text.includes('event: fetch_complete'));
});

test('cron_run extracts due profiles (interval elapsed)', async () => {
  const { status, body } = await getJson('/?cron_run=1');
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  const results = body.profile_extraction?.results ?? body.profiles ?? [];
  assert.equal(results.length, 1);
  assert.equal(results[0].status, 'extracted');
});

test('profile CRUD: duplicate, delete, test_selector', async () => {
  const dup = await postForm({ action: 'duplicate_profile', source_key: profileKeySaved });
  assert.equal(dup.body.ok, true);
  assert.ok(dup.body.key);
  assert.notEqual(dup.body.key, profileKeySaved);

  const loadDup = await getJson(`/?load_profile=${encodeURIComponent(dup.body.key)}`);
  assert.equal(loadDup.body.ok, true);

  const del = await postForm({ action: 'delete_profile', key: dup.body.key });
  assert.equal(del.body.ok, true);
  const loadGone = await getJson(`/?load_profile=${encodeURIComponent(dup.body.key)}`);
  assert.equal(loadGone.body.ok, false);

  const ts = await getJson(`/?test_selector=${encodeURIComponent(`${shopBase}/shop`)}&type=text&selector=${encodeURIComponent('.name')}`);
  assert.equal(ts.body.ok, true);
  assert.ok(ts.body.count >= 1);
});

test('extract_resume prepares a resume run for a completed profile', async () => {
  const { status, body } = await getJson(`/?extract_resume=1&profile_key=${encodeURIComponent(profileKeySaved)}`);
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.started, true);
});

// ------------------------------------------------------------ v10.785

async function waitExtractIdle(extract, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (extract && extract.running && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

test('v10.785: legacy default pages=10 migrates to unlimited once (marker-guarded)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-pages-migration-'));
  try {
    const st = createStore(dir);
    await st.saveProfiles({
      aaa: { url: 'https://a.example/shop', pages: 10, products: [] },
      bbb: { url: 'https://b.example/shop', pages: 5, products: [] },
      ccc: { url: 'https://c.example/shop', products: [] },
    });
    const first = await st.migrateLegacyDefaultPagesOnce();
    // v10.821: aaa (explicit 10) AND ccc (pages field absent — the UI
    // rendered it as the legacy default 10) both migrate to unlimited.
    assert.equal(first.migrated, 2);
    let profiles = await st.loadProfiles();
    assert.equal(profiles.aaa.pages, 0);
    assert.equal(profiles.bbb.pages, 5);
    assert.equal(profiles.ccc.pages, 0);
    // A deliberate pages=10 set afterwards must survive (marker present).
    profiles.aaa.pages = 10;
    await st.saveProfiles(profiles);
    const second = await st.migrateLegacyDefaultPagesOnce();
    assert.equal(second.migrated, 0);
    profiles = await st.loadProfiles();
    assert.equal(profiles.aaa.pages, 10);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.785: profile without pages scrapes past page 10 (unlimited default)', async () => {
  const shop2 = createShopServer((req, res) => {
    const u = new URL(req.url || '/', 'http://localhost');
    if (u.pathname === '/s') {
      const page = Math.max(1, parseInt(u.searchParams.get('page') || '1', 10) || 1);
      if (page <= 15) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><html><body><div class="card"><a href="/i/${page}"><img src="/i.jpg"></a><h3 class="name">محصول صفحه ${page}</h3><span class="price">${page * 1000}</span></div></body></html>`);
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('nf');
    }
    const m = /^\/i\/(\d+)$/.exec(u.pathname);
    if (m) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(itemHtml(Number(m[1]), `${Number(m[1]) * 1000}`));
    }
    res.writeHead(404);
    res.end('nf');
  });
  await new Promise((r) => shop2.listen(0, '127.0.0.1', r));
  const shop2Base = `http://127.0.0.1:${shop2.address().port}`;
  try {
    await waitExtractIdle(server.extractService);
    const saved = await postForm({
      action: 'save_profile',
      url: `${shop2Base}/s`,
      name: 'فروشگاه پانزده صفحه‌ای',
      selectors: SELECTORS,
      detailSelectors: DETAIL_SELECTORS,
      extractionEngine: 'selectors',
      pagType: 'query_page',
      pagVal: 'page',
      // NOTE: no `pages` field — must default to unlimited (0/auto).
    });
    assert.equal(saved.body.ok, true);
    const pk = saved.body.key;
    const profilesBefore = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
    assert.equal(profilesBefore[pk].pages, 0);
    const run = await postForm({
      action: 'backend_extract',
      profile_key: pk,
      phase: 'all',
      direct: '1',
      // no pages param either — stored profile value (0/auto) applies
    });
    assert.equal(run.body.ok, true);
    assert.equal(run.body.extracted, 15);
    const profiles = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
    assert.equal(profiles[pk].products.length, 15);
  } finally {
    await new Promise((r) => shop2.close(r));
  }
});

test('v10.785: manual start clears a stale global stop signal', async () => {
  const st = createStore(dataDir);
  await st.writeJson('extract_stop_signal.json', { stop: true, time: Math.floor(Date.now() / 1000), queue_id: '' });
  await waitExtractIdle(server.extractService);
  const run = await postForm({
    action: 'backend_extract',
    profile_key: profileKeySaved,
    phase: 'list',
    direct: '1',
    pages: '0',
  });
  assert.equal(run.body.ok, true);
  assert.equal(run.body.extracted, 3);
  const leftover = await st.readJsonRaw('extract_stop_signal.json');
  assert.ok(!leftover);
});

test('v10.785: autoResume force-releases a wedged in-memory run and resumes it', async () => {
  const extract = server.extractService;
  assert.ok(extract);
  await waitExtractIdle(extract);
  const saved = await postForm({
    action: 'save_profile',
    url: `${shopBase}/shop`,
    name: 'پروفایل گیرکرده',
    selectors: SELECTORS,
    detailSelectors: DETAIL_SELECTORS,
    extractionEngine: 'selectors',
    pages: '0',
    pagType: 'query_page',
    pagVal: 'page',
  });
  assert.equal(saved.body.ok, true);
  const pk = saved.body.key;
  const st = createStore(dataDir);
  const profiles0 = await st.loadProfiles();
  profiles0[pk]._extract_want_detail = 1;
  await st.saveProfiles(profiles0);
  const now = Math.floor(Date.now() / 1000);
  const queue = (await st.readJsonRaw('extract_queue.json').catch(() => null)) || { entries: [] };
  queue.entries.push({
    id: 'ex_hung_test', profile_key: pk, status: 'running',
    started_at: now - 7200, updated_at: now - 7200,
    last_product_progress_at: now - 7200, resume_page: 1, current: 1,
    run_extracted: 0, products_count: 0, phase: 'list',
  });
  await st.writeJson('extract_queue.json', queue);
  // Simulate a wedged runner: slot held, beats 2h old.
  extract.runningMap.set('ex_hung_test', { queueId: 'ex_hung_test', profileKey: pk, startedAt: now - 7200, beatAt: now - 7200 });
  extract._syncRunningCompat();
  const res = await extract.autoResume('cron', false);
  assert.equal(res.ok, true);
  assert.ok(res.resumed.some((r) => r.key === pk));
  const deadline = Date.now() + 10000;
  let count = 0;
  while (Date.now() < deadline) {
    const profiles = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8').catch(() => '{}'));
    count = Array.isArray(profiles[pk]?.products) ? profiles[pk].products.length : 0;
    if (count === 3 && !extract.running) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.equal(count, 3);
  assert.equal(extract.running, null);
});

test('v10.785: internal scheduler resumes a checkpointed profile without any poll/cron', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-scheduler-'));
  const srv = createServer({ dataDir: dir, extractSchedulerMs: 120 });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base2 = `http://127.0.0.1:${srv.address().port}`;
  try {
    const fd = new FormData();
    fd.append('action', 'save_profile');
    fd.append('url', `${shopBase}/shop`);
    fd.append('name', 'پروفایل زمان‌بند');
    fd.append('selectors', JSON.stringify(SELECTORS));
    fd.append('detailSelectors', JSON.stringify(DETAIL_SELECTORS));
    fd.append('extractionEngine', 'selectors');
    fd.append('pages', '0');
    fd.append('pagType', 'query_page');
    fd.append('pagVal', 'page');
    const savedRes = await fetch(base2 + '/', { method: 'POST', body: fd });
    const saved = await savedRes.json();
    assert.equal(saved.ok, true);
    const pk = saved.key;
    assert.ok(pk);
    const st2 = createStore(dir);
    const profiles = await st2.loadProfiles();
    profiles[pk]._extract_resume_needed = 1;
    profiles[pk]._extract_resume_phase = 'list';
    profiles[pk]._extract_want_detail = 1;
    await st2.saveProfiles(profiles);
    // Deliberately NO poll_extract / worker_status / cron_run calls here:
    // only the internal scheduler tick may drive the resume.
    const deadline = Date.now() + 12000;
    let count = 0;
    while (Date.now() < deadline) {
      const nowProfiles = JSON.parse(await readFile(join(dir, 'profiles.json'), 'utf8').catch(() => '{}'));
      count = Array.isArray(nowProfiles[pk]?.products) ? nowProfiles[pk].products.length : 0;
      if (count === 3) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(count, 3);
  } finally {
    await new Promise((r) => srv.close(r));
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

// ------------------------------------------------------------ v10.786

test('v10.786: stale whole-map save cannot delete profiles added since its snapshot (salvage)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-guard-salvage-'));
  try {
    const st = createStore(dir);
    await st.saveProfilesGuarded({
      aaa: { url: 'https://a.example/', updated_at: 100, products: [] },
      bbb: { url: 'https://b.example/', updated_at: 100, products: [] },
    });
    // A writer holding a stale snapshot (missing bbb, older aaa) saves
    // with the legacy allowDelete flag — bbb must survive regardless.
    const res = await st.saveProfilesGuarded({
      aaa: { url: 'https://a.example/', updated_at: 90, products: [['p1', { key: 'p1', title: 'stale product' }]] },
    }, { allowDelete: true });
    assert.equal(res.ok, true);
    const after = await st.loadProfiles();
    assert.ok(after.bbb, 'bbb must survive a stale snapshot save');
    // On-disk aaa (stamp 100) is newer than the stale copy (90) -> kept.
    assert.equal(after.aaa.updated_at, 100);
    assert.equal(after.aaa.products.length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.786: newer incoming profile wins the freshness merge', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-guard-fresh-'));
  try {
    const st = createStore(dir);
    await st.saveProfilesGuarded({
      aaa: { url: 'https://a.example/', updated_at: 100, products: [] },
    });
    const res = await st.saveProfilesGuarded({
      aaa: { url: 'https://a.example/', updated_at: 200, products: [['p1', { key: 'p1', title: 'fresh product' }]] },
    });
    assert.equal(res.ok, true);
    const after = await st.loadProfiles();
    assert.equal(after.aaa.updated_at, 200);
    assert.equal(after.aaa.products.length, 1);
    assert.equal(after.aaa.products[0][1].title, 'fresh product');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.786: empty overwrite refused; tombstoned profile is not resurrected by stale saves', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-guard-tomb-'));
  try {
    const st = createStore(dir);
    await st.saveProfilesGuarded({
      keep: { url: 'https://keep.example/', updated_at: 100, products: [] },
      gone: { url: 'https://gone.example/', updated_at: 100, products: [] },
    });
    // Explicit delete (tombstone-first, like the delete_profile endpoint):
    await st.markProfileDeleted('gone', 'https://gone.example/');
    const delRes = await st.saveProfilesGuarded({
      keep: { url: 'https://keep.example/', updated_at: 100, products: [] },
    }, { deletedKeys: ['gone'] });
    assert.equal(delRes.ok, true);
    let after = await st.loadProfiles();
    assert.ok(after.keep);
    assert.equal(after.gone, undefined);
    // A stale snapshot still containing 'gone' must not resurrect it:
    const res2 = await st.saveProfilesGuarded({
      keep: { url: 'https://keep.example/', updated_at: 100, products: [] },
      gone: { url: 'https://gone.example/', updated_at: 100, products: [] },
    }, { allowDelete: true });
    assert.equal(res2.ok, true);
    after = await st.loadProfiles();
    assert.equal(after.gone, undefined);
    // Empty overwrite refused even with the legacy allowDelete flag:
    const res3 = await st.saveProfilesGuarded({}, { allowDelete: true });
    assert.equal(res3.ok, false);
    assert.equal(res3.error, 'empty_overwrite_refused');
    after = await st.loadProfiles();
    assert.ok(after.keep);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.786: saveOneProfile inside withProfilesWriteLock does not deadlock', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-guard-lock-'));
  try {
    const st = createStore(dir);
    const work = st.withProfilesWriteLock(async () => {
      const r = await st.saveOneProfile('lk1', { url: 'https://lk.example/', updated_at: 5, products: [] });
      assert.equal(r.ok, true);
      return st.saveProfilesGuarded({
        lk1: { url: 'https://lk.example/', updated_at: 6, products: [] },
        lk2: { url: 'https://lk2.example/', updated_at: 6, products: [] },
      });
    });
    const res = await Promise.race([
      work,
      new Promise((_, reject) => setTimeout(() => reject(new Error('deadlock suspected')), 5000)),
    ]);
    assert.equal(res.ok, true);
    const after = await st.loadProfiles();
    assert.ok(after.lk1);
    assert.ok(after.lk2);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

// ------------------------------------------------------------ v10.787

test('v10.787: tasks_extract_concurrency drives parallel backend extracts (and serial at 1)', async () => {
  // Delayed shop tracking simultaneous in-flight list-page fetches.
  let inFlight = 0;
  let maxInFlight = 0;
  const dshop = createShopServer((req, res) => {
    const u = new URL(req.url || '/', 'http://localhost');
    const m = /^\/d([a-d])$/.exec(u.pathname);
    if (m) {
      const page = Math.max(1, parseInt(u.searchParams.get('page') || '1', 10) || 1);
      if (page === 1) {
        inFlight++;
        if (inFlight > maxInFlight) maxInFlight = inFlight;
        setTimeout(() => {
          inFlight--;
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<!doctype html><html><body><div class="card"><a href="/i/${m[1]}"><img src="/i.jpg"></a><h3 class="name">محصول ${m[1]}</h3><span class="price">5000</span></div></body></html>`);
        }, 400);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('nf');
    }
    res.writeHead(404);
    res.end('nf');
  });
  await new Promise((r) => dshop.listen(0, '127.0.0.1', r));
  const dBase = `http://127.0.0.1:${dshop.address().port}`;
  const mkProfile = async (name, path) => {
    const saved = await postForm({
      action: 'save_profile', url: `${dBase}${path}`, name,
      selectors: SELECTORS, extractionEngine: 'selectors',
      pages: '0', pagType: 'query_page', pagVal: 'page',
    });
    assert.equal(saved.body.ok, true);
    return saved.body.key;
  };
  const setConcurrency = async (n) => {
    const res = await postForm({ tasks_extract_concurrency: String(n) });
    assert.equal(res.body.ok, true);
    assert.equal(res.body.extract_task_concurrency, n);
  };
  const waitProducts = async (pk, timeoutMs = 15000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const profiles = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8').catch(() => '{}'));
      const count = Array.isArray(profiles[pk]?.products) ? profiles[pk].products.length : 0;
      if (count >= 1) return count;
      await new Promise((r) => setTimeout(r, 200));
    }
    return 0;
  };
  try {
    await waitExtractIdle(server.extractService);
    // --- concurrency = 2: two backend extracts overlap
    await setConcurrency(2);
    const ws2 = await getJson('/?worker_status=1');
    assert.equal(ws2.body.extract_task_concurrency, 2);
    maxInFlight = 0;
    const pkA = await mkProfile('موازی الف', '/da');
    const pkB = await mkProfile('موازی ب', '/db');
    await postForm({ action: 'backend_extract', profile_key: pkA, phase: 'list' });
    await postForm({ action: 'backend_extract', profile_key: pkB, phase: 'list' });
    assert.equal(await waitProducts(pkA), 1);
    assert.equal(await waitProducts(pkB), 1);
    assert.ok(maxInFlight >= 2, `expected overlap with concurrency=2, maxInFlight=${maxInFlight}`);
    // --- concurrency = 1: strictly serial again
    await setConcurrency(1);
    await waitExtractIdle(server.extractService);
    maxInFlight = 0;
    const pkC = await mkProfile('سری ج', '/dc');
    const pkD = await mkProfile('سری د', '/dd');
    await postForm({ action: 'backend_extract', profile_key: pkC, phase: 'list' });
    await postForm({ action: 'backend_extract', profile_key: pkD, phase: 'list' });
    assert.equal(await waitProducts(pkC), 1);
    assert.equal(await waitProducts(pkD), 1);
    assert.equal(maxInFlight, 1);
    // Restore the PHP default for cleanliness.
    await setConcurrency(3);
  } finally {
    await new Promise((r) => dshop.close(r));
  }
});

// ------------------------------------------------------------ v10.792

test('v10.792: profiles.json.bak rotates on guarded save and recovery uses it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-bak-'));
  try {
    const st = createStore(dir);
    await st.saveProfilesGuarded({
      aaa: { url: 'https://a.example/', updated_at: 100, products: [] },
    });
    // Main file disappears (deploy mishap, disk hiccup...): recovery
    // must come from the freshly rotated .bak, never an ancient one.
    await rm(join(dir, 'profiles.json'));
    const loaded = await st.loadProfiles();
    assert.ok(loaded.aaa);
    assert.equal(loaded.aaa.url, 'https://a.example/');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.792: instance lock refuses a second live holder and takes over stale locks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-instlock-'));
  try {
    const st = createStore(dir);
    const first = await st.acquireInstanceLock();
    assert.equal(first.ok, true);
    const second = await st.acquireInstanceLock();
    assert.equal(second.ok, false);
    assert.equal(second.error, 'instance_lock_held');
    await first.release();
    const third = await st.acquireInstanceLock();
    assert.equal(third.ok, true);
    await third.release();
    // Stale lock left by a dead process is taken over:
    await st.writeJson('server-instance.lock.json', { pid: 99999999, started_at: 1 });
    const fourth = await st.acquireInstanceLock();
    assert.equal(fourth.ok, true);
    await fourth.release();
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

// ------------------------------------------------------------ v10.792

test('v10.792: snappshop profile with default selectors engine actually starts extracting', async () => {
  await waitExtractIdle(server.extractService);
  const st = createStore(dataDir);
  const profs = await st.loadProfiles();
  profs['snappshop.ir_category_digital'] = {
    url: 'https://snappshop.ir/category/digital',
    name: 'اسنپ‌شاپ تست',
    extractionEngine: 'selectors',
    selectors: {},
    pages: 0,
    products: [],
  };
  await st.saveProfilesGuarded(profs);
  const pk = 'snappshop.ir_category_digital';
  try {
    const start = await getJson(`/?action=backend_extract&phase=list&profile_key=${encodeURIComponent(pk)}&pages=0`);
    assert.equal(start.body.ok, true);
    let sawRunning = false;
    let sawSelectorsError = false;
    let doneError = '';
    let seenOwn = false;
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const poll = await getJson('/?poll_extract=1');
      const d = poll.body || {};
      // Skip stale progress left by earlier tests (different profile_key).
      if (d.profile_key && d.profile_key !== pk) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      if (d.profile_key === pk) seenOwn = true;
      if (d.running || d.worker_continuing) sawRunning = true;
      if (String(d.error || '').includes('سلکتورها ذخیره نشده')) sawSelectorsError = true;
      if (d.done && !d.worker_continuing && (seenOwn || String(d.error || '') !== '')) { doneError = String(d.error || ''); break; }
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(sawSelectorsError, false, 'snappshop extract must not die at the selectors gate');
    assert.ok(sawRunning || doneError.length > 0, 'extraction should have started (running, or finished with a fetch outcome)');
  } finally {
    await getJson('/?extract_stop=1').catch(() => null);
    await waitExtractIdle(server.extractService, 20000);
  }
});

test('v10.792: admin UI gate exempts platform-auto URLs (snappshop/digikala/basalam)', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const gateAt = html.indexOf("prof.extractionEngine||'selectors'");
  assert.ok(gateAt > 0, 'backendExtractFor gate found');
  const region = html.slice(gateAt, gateAt + 400);
  assert.ok(region.includes('_autoApiProfile'), 'UI gate must exempt platform-auto URLs');
});
