// v10.803 — Basalam best-sellers collector deep sweep:
//  - offset/partition persisted between runs (resumable), so the
//    catalog grows past the first pages instead of restarting at 0,
//  - failed pages retried with backoff instead of ending the run,
//  - partition advance global -> categories when a window ends
//    (PHP parity), shared by bbsExtract and bbsTick,
//  - browser UA on the search fetches.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../src/store.mjs';
import * as basalam from '../src/basalam.mjs';

const GLOBAL_ITEMS = Array.from({ length: 120 }, (_, i) => i + 1);
const CAT7_ITEMS = Array.from({ length: 40 }, (_, i) => 1001 + i);
let failOnceFrom50 = false;
let seenHeaders = [];
const origFetch = globalThis.fetch;

function rowsFor(ids) {
  return ids.map((id) => ({
    id, title: `محصول ${id}`, price: 10000, stock: 3, status: 2976,
    category: { id: 7, title: 'دسته هفت' },
  }));
}

function fakeFetch(url, opts = {}) {
  seenHeaders.push(opts.headers || {});
  const u = new URL(String(url));
  if (u.pathname === '/web/v1/search/product/search') {
    const from = parseInt(u.searchParams.get('from') || '0', 10) || 0;
    const size = parseInt(u.searchParams.get('size') || '50', 10) || 50;
    const cat = parseInt(u.searchParams.get('filters.categories') || '0', 10) || 0;
    if (failOnceFrom50 && cat === 0 && from === 50) {
      failOnceFrom50 = false;
      return Promise.resolve({
        ok: false, status: 429,
        text: async () => 'rate limited',
        json: async () => null,
      });
    }
    const all = cat === 7 ? CAT7_ITEMS : GLOBAL_ITEMS;
    const body = { products: rowsFor(all.slice(from, from + size)), meta: { count: all.length } };
    return Promise.resolve({
      ok: true, status: 200,
      text: async () => JSON.stringify(body),
      json: async () => body,
    });
  }
  return Promise.resolve({
    ok: false, status: 404,
    text: async () => '',
    json: async () => null,
  });
}

async function makeStore() {
  const dir = await mkdtemp(join(tmpdir(), 's4-v1103-'));
  await writeFile(join(dir, 'connections.json'), '{}');
  const store = createStore(dir);
  await basalam.bbsEnsureManagedProfile(store);
  return { store, dir };
}

before(() => {
  globalThis.fetch = fakeFetch;
});

after(() => {
  globalThis.fetch = origFetch;
});

test('v10.803 bbsExtract resumes from persisted offset and advances to category partition', async () => {
  const { store, dir } = await makeStore();
  try {
    const r1 = await basalam.bbsExtract(store, {}, {}, { maxPages: 2 });
    assert.equal(r1.ok, true);
    assert.equal(Object.keys(r1.products).length, 100);
    let st = await basalam.bbsLoadState(store);
    assert.equal(st.offset, 100, `persisted offset=${st.offset}`);

    const r2 = await basalam.bbsExtract(store, {}, {}, { maxPages: 5 });
    assert.equal(r2.ok, true);
    // 20 remaining global items (101..120), then category-7 partition (40).
    assert.equal(Object.keys(r2.products).length, 60);
    assert.ok(r2.products['basalam:115'], 'global tail present');
    assert.ok(r2.products['basalam:1020'], 'category partition swept');
    st = await basalam.bbsLoadState(store);
    assert.equal(st.offset, 0);
    assert.equal(st.partition?.category_id ?? 0, 0, 'full cycle done -> back to global');
    assert.ok((st.partition_categories || []).includes(7), 'category 7 learned');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.803 failed page is retried with backoff; browser UA sent', async () => {
  const { store, dir } = await makeStore();
  try {
    failOnceFrom50 = true;
    seenHeaders = [];
    const r = await basalam.bbsExtract(store, { bbs_retry_delays_ms: [5, 5, 5] }, {}, { maxPages: 3 });
    assert.equal(r.ok, true);
    assert.equal(Object.keys(r.products).length, 120, 'run completed despite one 429');
    assert.ok(
      seenHeaders.some((h) => String(h['User-Agent'] || '').includes('Mozilla')),
      'browser UA on search fetches',
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.803 bbsTick advances partition when the global window exhausts', async () => {
  const { store, dir } = await makeStore();
  try {
    await basalam.bbsSaveState(store, {
      offset: 100,
      partition: { category_id: 0, keyword: '', min_price: 0, max_price: 0 },
      partition_categories: [],
      partition_index: -1,
      verify_queue: [],
    });
    const t = await basalam.bbsTick(store, {}, 'test', true);
    assert.equal(t.ok, true);
    assert.equal(t.rows, 20);
    const st = await basalam.bbsLoadState(store);
    assert.equal(st.partition?.category_id, 7, 'advanced to learned category partition');
    assert.equal(st.offset, 0);
    const status = await basalam.bbsStatus(store);
    assert.equal(status.partition?.category_id, 7);
    assert.ok(status.partition_categories >= 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.803 static guards', async () => {
  const src = await readFile(new URL('../src/basalam.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('bbsAdvancePartition'), 'partition advance present');
  assert.ok(src.includes('BBS_PRICE_BANDS'), 'price bands present');
  assert.ok(src.includes("'User-Agent': CHROME_UA"), 'browser UA wired');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /\{v:'10\.804'/);
});
