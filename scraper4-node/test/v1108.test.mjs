// v10.808 — Snappshop answers "automated access prohibited" (403)
// after roughly 900-1000 rapid products and extraction used to end
// there: the ban text was never inspected, apix failed over to the
// next edge immediately (deepening the ban), the extractor counted
// two strikes and saved the partial ~900-1000 products as final.
// Now: soft-block detection (long edge cooldown + guest-token
// invalidation + stop hammering), long same-page rests in the
// extractor (bounded, resumable pause on exhaustion), and a
// configurable product-count rest in the pacing gate — settings
// live in cn.snap_apix behind the hamburger "🧊 استراحت موتور
// اسنپ‌شاپ (apix)" submenu (Node + PHP parity).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as httpCreateServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let shopSrv;
let server;
let base;
let dataDir;
let fx;
const landingHits = new Map();
let banLeftForTestCat = 0;

const PK_OK = 'snap_rest_ok';
const PK_BAN = 'snap_rest_ban';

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
        let slug = '';
        try { slug = String(JSON.parse(raw)?.slug ?? ''); } catch { /* ignore */ }
        landingHits.set(slug, (landingHits.get(slug) ?? 0) + 1);
        const banned = slug === 'always-ban'
          || (slug === 'test-cat' && banLeftForTestCat > 0);
        if (banned) {
          if (slug === 'test-cat') banLeftForTestCat--;
          res.writeHead(403, { 'Content-Type': 'text/plain' });
          return res.end('automated access prohibited');
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: true,
          data: {
            structure: [{
              section_type: 'plp',
              items: [
                { href: '/product/snp-101', title: 'کالای تست ۱۰۱', image: { src: '/i101.jpg' }, price: { price: 1000 } },
                { href: '/product/snp-102', title: 'کالای تست ۱۰۲', image: { src: '/i102.jpg' }, price: { price: 2000 } },
              ],
              pagination: { total: 2, current_page: 1, total_pages: 1 },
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

function resetSnapState() {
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
  st.productsSinceRest = 0;
  st.restsDone = 0;
  st.softBlocks = 0;
  st.lastRestAt = 0;
  st.lastSoftBlockAt = 0;
  st.gateChain = Promise.resolve();
  fx.snapApixSetConfig(null); // back to defaults
  landingHits.clear();
  banLeftForTestCat = 0;
}

before(async () => {
  const shop = await startFakeApix();
  shopSrv = shop.srv;
  process.env.S4_SNAPPSHOP_APIX_BASE = shop.base;
  process.env.S4_SNAPPSHOP_APIX_LIVE = '1';
  process.env.S4_DEPLOY_TOKEN = 'v1108-deploy-token';
  fx = await import('../src/fetch.mjs');
  const { createServer } = await import('../server.mjs');

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1108-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({
    snap_apix: {
      rest_after_products: 0,
      rest_seconds: 0,
      softblock_rest_seconds: 5,
      softblock_cooldown_seconds: 30,
      softblock_max_rests: 3,
    },
  }));
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    [PK_OK]: {
      name: PK_OK, url: 'https://snappshop.ir/category/test-cat', pages: 0,
      extractionEngine: 'snappshop_api', selectors: {}, detailSelectors: {},
      products: [], productsOrder: [],
    },
    [PK_BAN]: {
      name: PK_BAN, url: 'https://snappshop.ir/category/always-ban', pages: 0,
      extractionEngine: 'snappshop_api', selectors: {}, detailSelectors: {},
      products: [], productsOrder: [],
    },
  }));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (shopSrv) shopSrv.close();
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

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

test('v10.808 unit: soft-block text detection', () => {
  assert.equal(fx.snapIsSoftBlockText('automated access prohibited'), true);
  assert.equal(fx.snapIsSoftBlockText('Error 403: Automated Access Prohibited!'), true);
  assert.equal(fx.snapIsSoftBlockText('forbidden'), false);
  assert.equal(fx.snapIsSoftBlockText(''), false);
  assert.equal(fx.snapIsSoftBlockText(null), false);
});

test('v10.808 unit: cfg normalize defaults + clamps', () => {
  const d = fx.snapApixNormalizeCfg(null);
  assert.deepEqual(d, {
    enabled: true,
    rest_after_products: 250,
    rest_seconds: 60,
    softblock_rest_seconds: 120,
    softblock_cooldown_seconds: 300,
    softblock_max_rests: 6,
    min_products_before_complete: 4000, // v10.817 default
  });
  const c = fx.snapApixNormalizeCfg({
    rest_after_products: -5, rest_seconds: 99999,
    softblock_rest_seconds: 1, softblock_cooldown_seconds: 1,
    softblock_max_rests: 'x',
  });
  assert.equal(c.rest_after_products, 0);
  assert.equal(c.rest_seconds, 1800);
  assert.equal(c.softblock_rest_seconds, 5);
  assert.equal(c.softblock_cooldown_seconds, 30);
  assert.equal(c.softblock_max_rests, 6); // garbage -> default
});

test('v10.808 unit: setConfig + product counter + snapshot', () => {
  resetSnapState();
  fx.snapApixAddProducts(7);
  fx.snapApixAddProducts(-2);
  const cfg = fx.snapApixSetConfig({ rest_after_products: 10 });
  assert.equal(cfg.rest_after_products, 10);
  const snap = fx.snapApixStateSnapshot();
  assert.equal(snap.products_since_rest, 7);
  assert.equal(snap.rests_done, 0);
  assert.equal(snap.soft_blocks, 0);
  assert.equal(snap.cfg.rest_after_products, 10);
});

test('v10.808 fetch: ban text -> immediate softBlock, no edge hammering, cooldown booked', async () => {
  resetSnapState();
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/category/always-ban', 10);
  assert.equal(r.ok, false);
  assert.equal(r.code, 403);
  assert.equal(r.softBlock, true);
  assert.equal(r.error, 'snappshop_automated_access_prohibited');
  assert.equal(landingHits.get('always-ban') ?? 0, 1, 'exactly one landing hit — failover stopped');
  const snap = fx.snapApixStateSnapshot();
  assert.equal(snap.soft_blocks, 1);
  assert.ok(snap.last_soft_block_at > 0);
  assert.ok(snap.cooled_edges >= 1);
});

test('v10.808 fetch: product-count rest fires in the pacing gate and resets the counter', async () => {
  resetSnapState();
  fx.snapApixSetConfig({ rest_after_products: 2, rest_seconds: 0 });
  fx.snapApixAddProducts(3);
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/category/test-cat', 10);
  assert.equal(r.ok, true, `err=${r.error} code=${r.code}`);
  const snap = fx.snapApixStateSnapshot();
  assert.equal(snap.rests_done, 1);
  assert.equal(snap.products_since_rest, 2, 'counter reset by the rest, then refilled by this page');
  assert.ok(snap.last_rest_at > 0);
});

test('v10.808 fetchHtmlForEngine: softBlock surfaces instead of falling through to the shell', async () => {
  resetSnapState();
  const r = await fx.fetchHtmlForEngine('https://snappshop.ir/category/always-ban', 10, 'snappshop_api', {}, null);
  assert.equal(r.ok, false);
  assert.equal(r.softBlock, true);
  assert.equal(r.mode, 'snappshop-api');
});

test('v10.808 extractor e2e: ban on page 1 -> long rest -> same page succeeds', async () => {
  resetSnapState();
  banLeftForTestCat = 1;
  const run = await postForm({
    action: 'backend_extract', profile_key: PK_OK, phase: 'list', direct: '1', pages: '0',
  });
  assert.equal(run.body && run.body.ok, true, run.text.slice(0, 300));
  assert.equal(run.body.extracted, 2, `extracted=${run.body.extracted} text=${run.text.slice(0, 300)}`);
  assert.ok((landingHits.get('test-cat') ?? 0) >= 2, `landing hits=${landingHits.get('test-cat')}`);
  const snap = fx.snapApixStateSnapshot();
  assert.ok(snap.soft_blocks >= 1, `soft_blocks=${snap.soft_blocks}`);
});

test('v10.808 extractor e2e: persistent ban stops after bounded rests (no infinite hammering)', async () => {
  resetSnapState();
  // cap rests at 1 for this run (~5s), then the run must fail cleanly
  const cnPath = join(dataDir, 'connections.json');
  const cn = JSON.parse(await readFile(cnPath, 'utf8'));
  cn.snap_apix = { ...(cn.snap_apix || {}), softblock_max_rests: 1 };
  await writeFile(cnPath, JSON.stringify(cn));
  const t0 = Date.now();
  const run = await postForm({
    action: 'backend_extract', profile_key: PK_BAN, phase: 'list', direct: '1', pages: '0',
  });
  const elapsed = Date.now() - t0;
  assert.equal(run.body && run.body.ok, false, run.text.slice(0, 300));
  assert.equal(landingHits.get('always-ban') ?? 0, 2, 'initial hit + one post-rest retry, then stop');
  assert.ok(elapsed < 20000, `bounded: ${elapsed}ms`);
});

test('v10.808 settings routes: GET defaults, POST persists + clamps, GET reflects', async () => {
  const get1 = await (await fetch(`${base}/?snap_apix_settings=1`)).json();
  assert.equal(get1.ok, true);
  assert.equal(get1.cfg.rest_after_products, 0);
  assert.equal(get1.state.cfg.softblock_rest_seconds, 5);

  const fd = new FormData();
  fd.append('rest_after_products', '120');
  fd.append('rest_seconds', '30');
  fd.append('softblock_rest_seconds', '99999'); // clamped to 1800
  const saveRes = await fetch(`${base}/?snap_apix_settings_save=1`, { method: 'POST', body: fd });
  const saved = await saveRes.json();
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.equal(saved.cfg.rest_after_products, 120);
  assert.equal(saved.cfg.rest_seconds, 30);
  assert.equal(saved.cfg.softblock_rest_seconds, 1800);
  assert.equal(saved.cfg.softblock_max_rests, 1, 'untouched fields preserved');

  const get2 = await (await fetch(`${base}/?snap_apix_settings=1`)).json();
  assert.equal(get2.cfg.rest_after_products, 120);
});

test('v10.808 static guards: fetch/extractor/settings/UI + PHP parity', async () => {
  const fetchSrc = await readFile(new URL('../src/fetch.mjs', import.meta.url), 'utf8');
  const extractSrc = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const settingsSrc = await readFile(new URL('../src/settingsAdmin.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');

  assert.ok(fetchSrc.includes('snapIsSoftBlockText'), 'node detection');
  assert.ok(fetchSrc.includes('snapBookkeepFailure(r.code || 403, isPdp, edgeIp, true, true)'), 'node long cooldown on soft-block');
  assert.ok(fetchSrc.includes('st.productsSinceRest >= SNAP_APIX_CFG.rest_after_products'), 'node product-count rest gate');
  assert.ok(fetchSrc.includes('snapApixAddProducts(items.length)'), 'node counts PLP items');
  assert.ok(extractSrc.includes('res.softBlock'), 'extractor rest loop');
  assert.ok(extractSrc.includes('pageFailStreak = 1'), 'extractor primes resumable pause');
  assert.ok(extractSrc.includes('!(res && res.softBlock)'), 'ride-out skipped on soft-block');
  assert.ok(settingsSrc.includes("q.has('snap_apix_settings')"), 'settings GET route');
  assert.ok(settingsSrc.includes("q.has('snap_apix_settings_save')"), 'settings POST route');
  assert.ok(html.includes('id="snapApixSmenu"'), 'hamburger submenu');
  assert.ok(html.includes('function snapApixSave()'), 'submenu save JS');
  assert.match(html, /\{v:'10\.808'/);

  assert.ok(php.includes("const APP_VERSION = '10.837';"), 'php version 10.809');
  assert.ok(php.includes('function s4SnapApixSoftBlock'), 'php detection');
  assert.ok(php.includes('function s4SnapApixCfg'), 'php cfg');
  assert.ok(php.includes("'snappshop_soft_block' => true"), 'php soft-block return');
  assert.ok(php.includes('s4SnapApixNoteProducts($rawRowsSeen'), 'php counts products');
  assert.ok(php.includes('products_since_rest'), 'php rest counter');
  assert.ok(php.includes('$_pageFailStreak=1'), 'php extractor primes pause');
  assert.ok(php.includes("isset($_GET['snap_apix_settings_save'])"), 'php settings save handler');
  assert.ok(php.includes('id="snapApixSmenu"'), 'php hamburger submenu');
  assert.ok(php.includes("{v:'10.808'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.808'"), 'php self-audit entry');
});
