// v10.805 — HTTP 425 (Too Early) from the Sotoon CDN is a
// rate-limit signal and must be handled exactly like 429:
// per-edge cooldown + instant failover, gap boost, PDP streak
// silence, and in-loop page retries in the extractor. Before this
// fix a 425 was a hard failure — two in a row ended the run early.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as httpCreateServer } from 'node:http';
import { readFile } from 'node:fs/promises';

let shopSrv;
let fx;
const hits = new Map();
let search425Left = 0;
let pdpAlways425 = false;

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
      if (search425Left > 0) {
        search425Left--;
        res.writeHead(425, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: false, message: 'too early' }));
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
      if (pdpAlways425) {
        res.writeHead(425, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: false, message: 'too early' }));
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
  search425Left = 0;
  pdpAlways425 = false;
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

test('v10.805 PLP 425s fail over across edges until success; cooldowns booked', async () => {
  resetState();
  hits.clear();
  search425Left = 2;
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/search?q=test', 10);
  assert.equal(r.ok, true, `err=${r.error} code=${r.code}`);
  assert.ok((hits.get('search') ?? 0) >= 3, `search hits=${hits.get('search')}`);
  const st = fx.SNAP_APIX_STATE;
  assert.ok(st.total429 >= 2, `425s booked like 429s (total429=${st.total429})`);
  assert.ok(st.popCooldown.size >= 1, 'cooled edges recorded');
});

test('v10.805 PDP always-425 exhausts edges and books streak cooldown silence', async () => {
  resetState();
  hits.clear();
  pdpAlways425 = true;
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/product/snp-777', 10);
  assert.equal(r.ok, false);
  assert.equal(r.code, 425);
  assert.ok((hits.get('pdp') ?? 0) >= 6, `pdp hits=${hits.get('pdp')} (edge failover)`);
  const st = fx.SNAP_APIX_STATE;
  assert.ok(st.pdpStreak >= 1, `pdpStreak=${st.pdpStreak}`);
  assert.ok(st.pdpCooldownUntil > Date.now(), 'PDP cooldown silence booked');
  resetState();
});

test('v10.805 static guards: 425 in apix layer + extractor in-loop retry', async () => {
  const fetchSrc = await readFile(new URL('../src/fetch.mjs', import.meta.url), 'utf8');
  const extractSrc = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(fetchSrc.includes('code === 429 || code === 425'), 'bookkeep treats 425 as 429');
  assert.ok(fetchSrc.includes('r.code === 425'), 'failover includes 425');
  assert.ok(extractSrc.includes('=== 425'), 'extractor in-loop retry includes 425');
  assert.ok(extractSrc.includes('=== 408'), 'extractor in-loop retry includes 408');
  assert.match(html, /\{v:'10\.807'/);
});
