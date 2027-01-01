// v10.807 — Snappshop "best sellers" curated-list profiles
// (/product-list/Bge4yD?sort=…) extracted nothing: the Node apix route
// parser only knew /product/, /category/ and /search, so product-list
// URLs returned snappshop_route_unsupported and extraction fell through
// to the empty Next.js shell. The PHP parser already maps
// product-list/campaign/landing (and vendor/brand) to /landing/v2 with
// page_type + sort passthrough — Node now matches it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as httpCreateServer } from 'node:http';
import { readFile } from 'node:fs/promises';

let shopSrv;
let fx;
const landingBodies = [];

function startFakeApix() {
  const srv = httpCreateServer((req, res) => {
    const u = new URL(req.url, 'http://apix.invalid');
    if (u.pathname === '/guest/v2/token') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: true, data: { token: 'tok-1' } }));
    }
    if (u.pathname === '/landing/v2') {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        try { landingBodies.push(JSON.parse(raw)); } catch { landingBodies.push(null); }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: true,
          data: {
            structure: [{
              section_type: 'plp',
              items: [{ href: '/product/snp-777', title: 'کالای پرفروش تستی', image: { src: '/i777.jpg' }, price: { price: 5000 } }],
              pagination: { total: 20, current_page: 1, total_pages: 2 },
            }],
          },
        }));
      });
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: false }));
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

function resetState() {
  const st = fx.SNAP_APIX_STATE;
  st.rr = 0;
  st.popCooldown.clear();
  st.lastGoodPop = '';
  st.lastPlpAt = 0;
  st.lastPdpAt = 0;
  st.gapBoostUntil = 0;
  st.pdpStreak = 0;
  st.pdpCooldownUntil = 0;
  st.total200 = 0;
  st.total429 = 0;
  st.gateChain = Promise.resolve();
  landingBodies.length = 0;
}

before(async () => {
  const shop = await startFakeApix();
  shopSrv = shop.srv;
  process.env.S4_SNAPPSHOP_APIX_BASE = shop.base;
  process.env.S4_SNAPPSHOP_APIX_LIVE = '1';
  fx = await import('../src/fetch.mjs');
});

after(async () => {
  if (shopSrv) shopSrv.close();
});

test('v10.807 parser: product-list best-sellers URL with sort', () => {
  const r = fx.snappshopParseRoute('https://snappshop.ir/product-list/Bge4yD?sort=50aLgW');
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'landing');
  assert.equal(r.page_type, 'product_list');
  assert.equal(r.slug, 'Bge4yD');
  assert.equal(r.sort, '50aLgW');
  assert.equal(r.page, 1);
});

test('v10.807 parser: campaign / landing / vendor / seller / brand landings', () => {
  const cases = [
    ['https://snappshop.ir/campaign/AbC123', 'campaign', 'AbC123'],
    ['https://snappshop.ir/landing/XY9', 'landing', 'XY9'],
    ['https://snappshop.ir/vendor/shop-1', 'vendor', 'shop-1'],
    ['https://snappshop.ir/sellers/shop-2', 'vendor', 'shop-2'],
    ['https://snappshop.ir/brand/samsung', 'brand', 'samsung'],
    ['https://snappshop.ir/brands/apple', 'brand', 'apple'],
  ];
  for (const [url, pageType, slug] of cases) {
    const r = fx.snappshopParseRoute(url);
    assert.equal(r.ok, true, url);
    assert.equal(r.kind, 'landing', url);
    assert.equal(r.page_type, pageType, url);
    assert.equal(r.slug, slug, url);
  }
});

test('v10.807 parser: product-category prefix and category_brand regression', () => {
  const a = fx.snappshopParseRoute('https://snappshop.ir/product-category/kitchen-appliances?page=3');
  assert.equal(a.ok, true);
  assert.equal(a.kind, 'category');
  assert.equal(a.page_type, 'category');
  assert.equal(a.slug, 'kitchen-appliances');
  assert.equal(a.page, 3);
  const b = fx.snappshopParseRoute('https://snappshop.ir/category/mobile/samsung');
  assert.equal(b.kind, 'category_brand');
  assert.equal(b.page_type, 'category_brand');
  assert.equal(b.slug, 'mobile');
  assert.equal(b.slug_2, 'samsung');
});

test('v10.807 parser: search query variants; unsupported shapes stay unsupported', () => {
  assert.equal(fx.snappshopParseRoute('https://snappshop.ir/search?query=گوشی').kind, 'search');
  assert.equal(fx.snappshopParseRoute('https://snappshop.ir/search?query=گوشی').query, 'گوشی');
  assert.equal(fx.snappshopParseRoute('https://snappshop.ir/?q=گوشی').kind, 'search');
  assert.equal(fx.snappshopParseRoute('https://snappshop.ir/product-list/').ok, false);
  assert.equal(fx.snappshopParseRoute('https://snappshop.ir/some/other/path').ok, false);
});

test('v10.807 integration: product-list posts page_type/slug/sort/skip to /landing/v2', async () => {
  resetState();
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/product-list/Bge4yD?sort=50aLgW&page=2', 10);
  assert.equal(r.ok, true, `err=${r.error} code=${r.code}`);
  assert.equal(r.snappshop_route_kind, 'landing');
  assert.ok(landingBodies.length >= 1, 'landing called');
  const body = landingBodies[landingBodies.length - 1];
  assert.equal(body.page_type, 'product_list');
  assert.equal(body.slug, 'Bge4yD');
  assert.equal(body.sort, '50aLgW');
  assert.equal(body.skip, 1);
  assert.ok(r.html.includes('کالای پرفروش'), 'synthetic list HTML carries the product');
});

test('v10.807 integration: category keeps page_type and forwards sort when present', async () => {
  resetState();
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/category/women-shoes?sort=AbC', 10);
  assert.equal(r.ok, true, `err=${r.error} code=${r.code}`);
  const body = landingBodies[landingBodies.length - 1];
  assert.equal(body.page_type, 'category');
  assert.equal(body.slug, 'women-shoes');
  assert.equal(body.sort, 'AbC');
  assert.equal(body.skip, 0);
});

test('v10.807 static guards: parser routes + payload + changelog (Node & PHP)', async () => {
  const fetchSrc = await readFile(new URL('../src/fetch.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  assert.ok(fetchSrc.includes('(product-list|campaign|landing)'), 'node parser product-list route');
  assert.ok(fetchSrc.includes('route.page_type'), 'node payload uses route page_type');
  assert.ok(fetchSrc.includes('bodyObj.sort = route.sort'), 'node payload forwards sort');
  assert.match(html, /\{v:'10\.807'/);
  assert.ok(php.includes("(product-list|campaign|landing)"), 'php parser product-list route');
  assert.ok(php.includes("const APP_VERSION = '10.842';"), 'php version parity 10.807');
});
