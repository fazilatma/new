// v10.802 — PHP apix protections ported to Node: Sotoon edge-PoP
// rotation with per-edge cooldowns + instant failover, global
// pacing gate (PLP 200ms / PDP 450ms), PDP streak cooldown
// silence, 2h guest-token reuse. Driven against a fake apix by
// forcing live mode (S4_SNAPPSHOP_APIX_LIVE=1) with a local base.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as httpCreateServer } from 'node:http';
import { readFile } from 'node:fs/promises';

let shopSrv;
let shopBase;
let fx;
const hits = new Map();
let search429Left = 0;
let pdpAlways429 = false;

function hit(key) {
  const n = (hits.get(key) ?? 0) + 1;
  hits.set(key, n);
  return n;
}

function startFakeApix() {
  const srv = httpCreateServer((req, res) => {
    const u = new URL(req.url, 'http://apix.invalid');
    if (u.pathname === '/guest/v2/token') {
      hit('token');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: true, data: { token: 'tok-1' } }));
    }
    if (u.pathname === '/search/v1') {
      hit('search');
      if (search429Left > 0) {
        search429Left--;
        res.writeHead(429, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: false, message: 'rate limited' }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        status: true,
        data: {
          structure: [{
            section_type: 'plp',
            items: [{ href: '/product/snp-777', title: 'کالای تستی', image: { src: '/i777.jpg' }, price: { price: 5000 } }],
            pagination: { total: 1, current_page: 1, total_pages: 1 },
          }],
        },
      }));
    }
    if (u.pathname.startsWith('/products/v2/')) {
      hit('pdp');
      if (pdpAlways429) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: false, message: 'rate limited' }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        status: true,
        data: { id: 777, content: { title_fa: 'کالای تستی' }, images: [{ src: '/i777.jpg' }] },
      }));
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
  search429Left = 0;
  pdpAlways429 = false;
}

before(async () => {
  const shop = await startFakeApix();
  shopSrv = shop.srv;
  shopBase = shop.base;
  process.env.S4_SNAPPSHOP_APIX_BASE = shopBase;
  process.env.S4_SNAPPSHOP_APIX_LIVE = '1';
  fx = await import('../src/fetch.mjs');
});

after(async () => {
  if (shopSrv) shopSrv.close();
});

test('v10.802 PLP 429s fail over across edges until success; cooldowns booked', async () => {
  resetState();
  hits.clear();
  search429Left = 2;
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/search?q=test', 10);
  assert.equal(r.ok, true, `err=${r.error} code=${r.code}`);
  assert.ok((hits.get('search') ?? 0) >= 3, `search hits=${hits.get('search')}`);
  const st = fx.SNAP_APIX_STATE;
  assert.ok(st.total429 >= 2, `total429=${st.total429}`);
  assert.ok(st.popCooldown.size >= 1, 'cooled edges recorded');
  assert.ok(st.total200 >= 1);
});

test('v10.802 PDP always-429 exhausts edges and books streak cooldown silence', async () => {
  resetState();
  hits.clear();
  pdpAlways429 = true;
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/product/snp-777', 10);
  assert.equal(r.ok, false);
  assert.equal(r.code, 429);
  assert.ok((hits.get('pdp') ?? 0) >= 6, `pdp hits=${hits.get('pdp')} (edge failover)`);
  const st = fx.SNAP_APIX_STATE;
  assert.ok(st.pdpStreak >= 1, `pdpStreak=${st.pdpStreak}`);
  assert.ok(st.pdpCooldownUntil > Date.now(), 'PDP cooldown silence booked');
  resetState();
});

test('v10.802 global pacing gate: PLP gap >=200ms, PDP gap >=450ms', async () => {
  resetState();
  const t0 = Date.now();
  const r1 = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/search?q=a', 10);
  const r2 = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/search?q=b', 10);
  assert.equal(r1.ok && r2.ok, true);
  const plpElapsed = Date.now() - t0;
  assert.ok(plpElapsed >= 180, `two PLP calls took ${plpElapsed}ms (gate 200ms)`);

  const t1 = Date.now();
  const p1 = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/product/snp-777', 10);
  const p2 = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/product/snp-777', 10);
  assert.equal(p1.ok && p2.ok, true);
  const pdpElapsed = Date.now() - t1;
  assert.ok(pdpElapsed >= 400, `two PDP calls took ${pdpElapsed}ms (gate 450ms)`);
});

test('v10.802 edge pool + static guards', async () => {
  assert.equal(fx.SNAP_APIX_EDGE_POOL.length, 7);
  assert.ok(fx.SNAP_APIX_EDGE_POOL.includes('185.143.232.5'));
  assert.ok(fx.SNAP_APIX_EDGE_POOL.includes('185.143.234.104'));
  assert.equal(fx.snapApixLiveMode(), true);
  const src = await readFile(new URL('../src/fetch.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('snapReserveSlot'), 'pacing gate present');
  assert.ok(src.includes('pdpCooldownUntil'), 'PDP cooldown present');
  assert.ok(src.includes('185.143.233.104'), 'edge pool present');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /\{v:'10\.804'/);
});
