// v10.793 tests: Snappshop apix fast-path (fake apix server), variation
// chrome guard, queue-kick retry, periodic circuit-breaker, BBS status
// route, real ops_feedback, stable Torob date_added, store self-heal +
// snapshot-on-save, webconsole anti-wipe static guards.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, mkdir, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as httpCreateServer } from 'node:http';
import { profileKey } from '../src/compat/urls.mjs';

let server;
let base;
let dataDir;
let apixSrv;
let fetchMod;
let parsersMod;
let detailMod;
let domMod;
let storeMod;

const SNAP_DETAIL = {
  data: {
    id: 123456789,
    content: { title_fa: 'هدفون تست', title_en: 'Test Headphones', description: 'توضیحات محصول تست' },
    brand: { title_fa: 'برند تست' },
    attributes: [
      { title: 'رنگ', value: 'مشکی' },
      { title: 'وزن', value: '۲۵۰ گرم' },
    ],
    images: [
      { src: 'https://cdn.snappshop.ir/img1.jpg', alt: 'هدفون تست' },
      { src: 'https://cdn.snappshop.ir/img2.jpg' },
    ],
    categories: [{ id: 'x1', title: 'دیجیتال' }, { id: 'x2', title: 'هدفون' }],
    configurable_attribute: [
      { title: 'رنگ', value: [{ id: 11, title: 'قرمز' }, { id: 12, title: 'آبی' }] },
    ],
    variants: [
      {
        variation_id: 101,
        attribute_ids: [{ attribute_value_id: 11 }],
        vendor: [{ vendor_id: 5, price: 1200000, special_price: 1000000, stock: 3, warranty_id: 7 }],
      },
      {
        variation_id: 102,
        attribute_ids: [{ attribute_value_id: 12 }],
        vendor: [{ vendor_id: 5, price: 1100000, special_price: 0, stock: 0, warranty_id: 7 }],
      },
    ],
    vendors: [{ id: 5, title: 'فروشنده تست' }],
    warranties: [{ id: 7, name: 'گارانتی تست' }],
  },
};

const SNAP_ITEMS = [
  {
    id: 'abc123', title: 'محصول الف', href: '/product/snp-111222333',
    image: { src: 'https://cdn.snappshop.ir/a.jpg', alt: 'محصول الف' },
    price: { price: 2000000, discounted_price: 1500000, discount: 25 },
    state: { rate: 4.5, rate_count: 10 },
  },
  {
    id: 'def456', title: 'محصول ب', href: '/product/snp-444555666',
    image: { src: 'https://cdn.snappshop.ir/b.jpg', alt: 'محصول ب' },
    price: { price: 900000, discounted_price: null },
    state: { rate: 4, rate_count: 3 },
  },
];

function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; });
    req.on('end', () => {
      try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); }
    });
  });
}

function startFakeApix() {
  const srv = httpCreateServer(async (req, res) => {
    const u = new URL(req.url, 'http://apix.invalid');
    const json = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (u.pathname === '/guest/v2/token') return json(200, { data: { token: 'tok-test' } });
    if (req.headers.authorization !== 'Bearer tok-test') return json(401, { error: 'unauthorized' });
    if (u.pathname === '/landing/v2' && req.method === 'POST') {
      const body = await readBody(req);
      if (body.slug !== 'women-shoes') return json(200, { data: { structure: [] } });
      return json(200, {
        data: {
          structure: [{
            section_type: 'plp',
            pagination: { total: 100, total_pages: 9, current_page: body.skip || 0 },
            items: SNAP_ITEMS,
          }],
        },
      });
    }
    if (u.pathname === '/search/v1' && req.method === 'POST') {
      await readBody(req);
      return json(200, {
        data: { structure: [{ section_type: 'plp', pagination: { total: 2, total_pages: 1 }, items: SNAP_ITEMS }] },
      });
    }
    const mp = /^\/products\/v2\/(\d+)$/.exec(u.pathname);
    if (mp) {
      if (mp[1] !== '123456789') return json(404, { error: 'not found' });
      return json(200, SNAP_DETAIL);
    }
    return json(404, { error: `unhandled ${req.method} ${u.pathname}` });
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

async function getJson(path) {
  const res = await fetch(base + path);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

before(async () => {
  const apix = await startFakeApix();
  apixSrv = apix.srv;
  const apixPort = apixSrv.address().port;
  process.env.S4_SNAPPSHOP_APIX_BASE = `http://127.0.0.1:${apixPort}`;

  fetchMod = await import('../src/fetch.mjs');
  parsersMod = await import('../src/parsers.mjs');
  detailMod = await import('../src/detail.mjs');
  domMod = await import('../src/dom.mjs');
  storeMod = await import('../src/store.mjs');

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1093-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({}));

  const { createServer } = await import('../server.mjs');
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (apixSrv) apixSrv.close();
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

// ------------------------------------------------------------ snappshop apix

test('v10.793: snappshop apix category list fast-path parses to products', async () => {
  const url = 'https://snappshop.ir/category/women-shoes?page=2';
  const r = await fetchMod.fetchHtml(url, 10);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.mode, 'snappshop-api');
  assert.equal(r.snappshop_total_pages, 9);
  const products = parsersMod.parseSnappshopProductsHtml(r.html, url);
  const rows = Object.values(products);
  assert.equal(rows.length, 2);
  const first = rows.find((p) => String(p.title).includes('الف'));
  assert.ok(first, 'first product present');
  // snappshop parser stores formatted price strings ("1,500,000 تومان");
  // the discounted price must win over the struck-through original.
  assert.equal(Number(String(first.price).replace(/[^0-9]/g, '')), 1500000, `price=${first.price}`);
  assert.ok(String(first.link).includes('/product/snp-111222333'), first.link);
  assert.ok(String(first.image).includes('cdn.snappshop.ir'), first.image);
});

test('v10.793: snappshop apix product detail synthesizes price + variations', async () => {
  const url = 'https://snappshop.ir/product/snp-123456789';
  const r = await fetchMod.fetchHtml(url, 10);
  assert.equal(r.ok, true, r.error);
  assert.ok(r.html.includes('data-snappshop-api-detail="1"'));
  assert.ok(r.html.includes('هدفون تست'));
  assert.ok(r.html.includes('قرمز'), 'variation value present');
  assert.ok(r.html.includes('گارانتی تست'), 'warranty spec present');
  assert.ok(r.html.includes('1,000,000'), 'cheapest special_price formatted as Toman');
});

test('v10.793: fetchHtmlForEngine prefers apix over jina; product 404 passthrough', async () => {
  const r = await fetchMod.fetchHtmlForEngine('https://snappshop.ir/category/women-shoes', 10, 'jina', {}, {});
  assert.equal(r.ok, true, r.error);
  assert.equal(r.mode, 'snappshop-api');
  const r404 = await fetchMod.fetchHtmlForEngine('https://snappshop.ir/product/snp-999999999', 10, 'snappshop_api', {}, {});
  assert.equal(r404.ok, false);
  assert.equal(r404.code, 404);
});

// ------------------------------------------------------------ variations guard

test('v10.793: variation selector never reads header/nav chrome', () => {
  const doc = domMod.parseHtml(`<!doctype html><html><body>
    <header><nav><ul class="list-unstyled"><li>خانه</li><li>فروشگاه</li><li>تماس با ما</li></ul></nav></header>
    <main><form class="variations_form cart"><div class="variations snappshop-variation-group" data-name="رنگ"><label>رنگ</label><select name="attribute_color" data-attribute_name="رنگ"><option value="قرمز">قرمز</option><option value="آبی">آبی</option></select></div></form></main>
  </body></html>`);
  const dirty = detailMod.variationsExtract(doc, null, 'ul.list-unstyled', 'https://example.com/p1');
  assert.ok(!dirty.values.includes('خانه'), `header nav leaked: ${dirty.values.join(',')}`);
  assert.ok(!dirty.values.includes('فروشگاه'));
  assert.ok(!dirty.values.includes('تماس با ما'));
  const clean = detailMod.variationsExtract(doc, null, '.variations_form', 'https://example.com/p1');
  assert.ok(clean.values.includes('قرمز'), `real variation missing: ${clean.values.join(',')}`);
  assert.ok(clean.values.includes('آبی'));
});

// ------------------------------------------------------------ store self-heal

test('v10.793: loadProfiles self-heals from _backups snapshot when main+.bak are gone', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-heal-'));
  try {
    await mkdir(join(dir, '_backups'), { recursive: true });
    const profs = { 'example.com_shop': { name: 'تست', url: 'https://example.com/shop' } };
    await writeFile(join(dir, '_backups', 'profiles-snapshot-2026-01-01.json'), JSON.stringify(profs));
    const st = storeMod.createStore(dir);
    const loaded = await st.loadProfiles();
    assert.deepEqual(Object.keys(loaded), ['example.com_shop']);
    const main = JSON.parse(await readFile(join(dir, 'profiles.json'), 'utf8'));
    assert.ok(main['example.com_shop'], 'profiles.json rewritten by heal');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.793: guarded save keeps a timestamped snapshot in _backups', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-snap-'));
  try {
    const st = storeMod.createStore(dir);
    const r = await st.saveProfilesGuarded({ 'example.com_shop': { name: 'تست', url: 'https://example.com/shop' } });
    assert.equal(r.ok, true);
    const names = await readdir(join(dir, '_backups')).catch(() => []);
    assert.ok(names.some((n) => /^profiles-snapshot-.*\.json$/.test(n)), `snapshot missing: ${names.join(',')}`);
    const bak = JSON.parse(await readFile(join(dir, 'profiles.json.bak'), 'utf8'));
    assert.ok(bak['example.com_shop'], '.bak rotated');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------ queue-kick

test('v10.793: lane-blocked job re-queues itself without a new enqueue', async () => {
  const svc = server.extractService;
  const orig = svc.runExtract.bind(svc);
  svc._retryDelayMs = 50;
  let calls = 0;
  svc.runExtract = async () => {
    calls++;
    return calls === 1
      ? { ok: false, locked: true, retryable: true, error: 'busy' }
      : { ok: true, queue_id: 'ex_t' };
  };
  try {
    svc.enqueue({ profileKey: 'whatever', url: 'https://example.com/x' });
    const t0 = Date.now();
    while (calls < 2 && Date.now() - t0 < 5000) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.ok(calls >= 2, `expected automatic retry launch, calls=${calls}`);
  } finally {
    svc.runExtract = orig;
    delete svc._retryDelayMs;
  }
});

// ------------------------------------------------------------ circuit breaker

test('v10.793: periodic sync circuit-breaker opens after 3 consecutive failures', async () => {
  const url = 'http://127.0.0.1:1/shop';
  const key = profileKey(url);
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    [key]: {
      name: 'cb', url, pages: 1, selectors: {}, detailSelectors: {},
      syncConfig: { enabled: true, interval: 0 },
    },
  }));
  const svc = server.extractService;
  let st = {};
  for (let i = 0; i < 8; i++) {
    // eslint-disable-next-line no-await-in-loop
    await svc.cronTick();
    // eslint-disable-next-line no-await-in-loop
    st = JSON.parse(await readFile(join(dataDir, 'sync_state.json'), 'utf8').catch(() => '{}'));
    if ((st[key]?.fail_streak || 0) >= 3) break;
  }
  assert.ok((st[key]?.fail_streak || 0) >= 3, `fail_streak=${st[key]?.fail_streak}`);
  assert.ok((st[key]?.paused_until || 0) > Math.floor(Date.now() / 1000), 'paused_until in future');
  const r4 = await svc.cronTick();
  const row = (r4.profiles || []).find((x) => x.profile_key === key);
  assert.ok(row, 'cronTick row present');
  assert.equal(row.status, 'circuit_open');
});

// ------------------------------------------------------------ routes + feeds

test('v10.793: basalam_best_sellers_status route answers with profile_key', async () => {
  const r = await getJson('/?basalam_best_sellers_status=1');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.ok(String(r.json.profile_key || '').length > 0, 'profile_key present');
});

test('v10.793: ops_feedback reports real counts and cron state', async () => {
  const r = await getJson('/?ops_feedback=1');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.ok(r.json.profiles_count >= 1, `profiles_count=${r.json.profiles_count}`);
  assert.equal(r.json.profiles_corrupt, false);
  assert.equal(typeof r.json.cron.stale, 'boolean');
  assert.equal(r.json.version, '10.847');
});

test('v10.793: torob date_added stays at created_ts (no per-save drift)', async () => {
  const key = profileKey('https://example.com/torob-shop');
  const all = JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
  all[key] = {
    name: 't',
    url: 'https://example.com/torob-shop',
    updatedAt: 1900000000,
    products: [['p1', {
      key: 'p1', title: 'محصول توروب', price: '50000',
      image: 'https://example.com/a.jpg', link: 'https://example.com/p1',
      created_ts: 1700000000,
    }]],
    productsOrder: ['p1'],
  };
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify(all));
  const r = await getJson('/?torob_feed=1');
  assert.equal(r.status, 200);
  const items = Array.isArray(r.json?.products) ? r.json.products : [];
  const item = items.find((i) => String(i.title || '').includes('محصول توروب'));
  assert.ok(item, `torob item present (total=${r.json?.total})`);
  assert.ok(String(item.date_added).startsWith('2023-11-14T22:13:20'), `date_added=${item.date_added}`);
});

// ------------------------------------------------------------ webconsole guards

test('v10.793: webconsole.php anti-wipe guards present (both deploy branches)', async () => {
  const php = await readFile(new URL('../../webconsole.php', import.meta.url), 'utf8');
  assert.ok(php.includes("'_predeploy_snapshots/'"), 'snapshot dir excluded from rsync --delete');
  assert.ok(php.includes('clean-reset requested for scraper4 project'), 'clean-reset still preserves scraper state');
  assert.ok(php.includes('pre-deploy scraper state snapshot'), 'pre-deploy snapshot taken');
  assert.ok(php.includes('restored from pre-deploy snapshot'), 'post-deploy verify restores profiles.json');
  assert.ok(php.includes('$isScraperProject'), 'scraper project detection');
});

// ------------------------------------------------------------ v10.794 seed bootstrap

test('v10.794: profiles seed bootstraps an empty store (one-time, with marker)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-seed-'));
  try {
    await writeFile(join(dir, 'profiles-seed.json'), JSON.stringify({
      'example.com_shop': { name: 'سید', url: 'https://example.com/shop', products: [], productsOrder: [] },
    }));
    const st = storeMod.createStore(dir);
    const loaded = await st.loadProfiles();
    assert.deepEqual(Object.keys(loaded), ['example.com_shop']);
    const main = JSON.parse(await readFile(join(dir, 'profiles.json'), 'utf8'));
    assert.ok(main['example.com_shop'], 'profiles.json written by seed');
    const marker = JSON.parse(await readFile(join(dir, '.profiles-seeded.json'), 'utf8'));
    assert.equal(marker.seeded, true);
    assert.equal(marker.added, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.794: seed merges into a managed-only store but never into real profiles', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-seed2-'));
  try {
    const managedKey = profileKey('https://basalam.com/s/products?sort=sales&s4_profile=best-sellers');
    await writeFile(join(dir, 'profiles.json'), JSON.stringify({
      [managedKey]: { name: 'پرفروش‌ترین‌های باسلام', url: 'https://basalam.com/s/products?sort=sales&s4_profile=best-sellers' },
    }));
    await writeFile(join(dir, 'profiles-seed.json'), JSON.stringify({
      'example.com_shop': { name: 'سید', url: 'https://example.com/shop' },
      [managedKey]: { name: 'seed version must not overwrite', url: 'https://basalam.com/' },
    }));
    const st = storeMod.createStore(dir);
    const loaded = await st.loadProfiles();
    assert.ok(loaded['example.com_shop'], 'seed profile merged');
    assert.equal(loaded[managedKey].name, 'پرفروش‌ترین‌های باسلام', 'existing managed profile untouched');

    // A store with real profiles must never be seeded into.
    const dir2 = await mkdtemp(join(tmpdir(), 's4-seed3-'));
    try {
      await writeFile(join(dir2, 'profiles.json'), JSON.stringify({
        'shop.ir_main': { name: 'اصلی', url: 'https://shop.ir/' },
      }));
      await writeFile(join(dir2, 'profiles-seed.json'), JSON.stringify({
        'example.com_shop': { name: 'سید', url: 'https://example.com/shop' },
      }));
      const st2 = storeMod.createStore(dir2);
      const loaded2 = await st2.loadProfiles();
      assert.deepEqual(Object.keys(loaded2), ['shop.ir_main']);
    } finally {
      await rm(dir2, { recursive: true, force: true });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
