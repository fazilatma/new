// v10.810 — master switch for the Snappshop rest mechanism:
// «مکانیزم استراحت فعال باشد» checkbox in the «تنظیمات موتور
// استخراج اسنپ‌شاپ» submenu. ON (default): v10.808 behaviour —
// soft-block detection, product-count rests, long same-page rests.
// OFF: the engine behaves exactly as before v10.808 (ban text not
// inspected, immediate edge failover on 403, no rests).
// Also: the PHP settings-save handler moved to the proven
// php_runtime_apply dispatch pattern with try/catch, so a runtime
// error returns readable JSON instead of an empty body
// ("Unexpected end of JSON input" on the client).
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
const PK_OK = 'snap_switch_ok';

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
  fx.snapApixSetConfig(null); // defaults, enabled: true
  landingHits.clear();
  banLeftForTestCat = 0;
}

before(async () => {
  const shop = await startFakeApix();
  shopSrv = shop.srv;
  process.env.S4_SNAPPSHOP_APIX_BASE = shop.base;
  process.env.S4_SNAPPSHOP_APIX_LIVE = '1';
  process.env.S4_DEPLOY_TOKEN = 'v1110-deploy-token';
  fx = await import('../src/fetch.mjs');
  const { createServer } = await import('../server.mjs');

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1110-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({
    snap_apix: {
      enabled: true,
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

test('v10.810 unit: enabled defaults true; explicit off values respected', () => {
  assert.equal(fx.snapApixNormalizeCfg(null).enabled, true);
  assert.equal(fx.snapApixNormalizeCfg({}).enabled, true);
  assert.equal(fx.snapApixNormalizeCfg({ enabled: false }).enabled, false);
  assert.equal(fx.snapApixNormalizeCfg({ enabled: '0' }).enabled, false);
  assert.equal(fx.snapApixNormalizeCfg({ enabled: 0 }).enabled, false);
  assert.equal(fx.snapApixNormalizeCfg({ enabled: 'false' }).enabled, false);
  assert.equal(fx.snapApixNormalizeCfg({ enabled: '1' }).enabled, true);
  assert.equal(fx.snapApixNormalizeCfg({ enabled: 'yes' }).enabled, true);
});

test('v10.810 fetch disabled: ban is legacy — failover continues, no softBlock flag', async () => {
  resetSnapState();
  fx.snapApixSetConfig({ enabled: false });
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/category/always-ban', 10);
  assert.equal(r.ok, false);
  assert.equal(r.code, 403);
  assert.ok(!r.softBlock, 'no softBlock flag when disabled');
  assert.notEqual(r.error, 'snappshop_automated_access_prohibited');
  assert.ok((landingHits.get('always-ban') ?? 0) > 1, 'legacy edge failover kept hammering');
  const snap = fx.snapApixStateSnapshot();
  assert.equal(snap.soft_blocks, 0);
  assert.equal(snap.cfg.enabled, false);
});

test('v10.810 fetch disabled: product-count rest never fires', async () => {
  resetSnapState();
  fx.snapApixSetConfig({ enabled: false, rest_after_products: 2, rest_seconds: 0 });
  fx.snapApixAddProducts(5);
  const r = await fx.fetchHtmlSnappshopApi('https://snappshop.ir/category/test-cat', 10);
  assert.equal(r.ok, true, `err=${r.error} code=${r.code}`);
  const snap = fx.snapApixStateSnapshot();
  assert.equal(snap.rests_done, 0);
  assert.equal(snap.products_since_rest, 7, 'counter untouched (5) + this page (2)');
});

test('v10.810 extractor disabled: legacy failover succeeds with no rests and no soft-block bookkeeping', async () => {
  resetSnapState();
  const cnPath = join(dataDir, 'connections.json');
  const cn = JSON.parse(await readFile(cnPath, 'utf8'));
  cn.snap_apix = { ...(cn.snap_apix || {}), enabled: false };
  await writeFile(cnPath, JSON.stringify(cn));
  banLeftForTestCat = 2;
  const run = await postForm({
    action: 'backend_extract', profile_key: PK_OK, phase: 'list', direct: '1', pages: '0',
  });
  assert.equal(run.body && run.body.ok, true, run.text.slice(0, 300));
  assert.equal(run.body.extracted, 2);
  assert.ok((landingHits.get('test-cat') ?? 0) >= 3, `failover hits=${landingHits.get('test-cat')}`);
  assert.equal(fx.snapApixStateSnapshot().soft_blocks, 0);
});

test('v10.810 settings routes: enabled persists both ways', async () => {
  const save = async (enabled) => {
    const fd = new FormData();
    fd.append('enabled', enabled);
    const res = await fetch(`${base}/?snap_apix_settings_save=1`, { method: 'POST', body: fd });
    return res.json();
  };
  const off = await save('0');
  assert.equal(off.ok, true, JSON.stringify(off));
  assert.equal(off.cfg.enabled, false);
  const on = await save('1');
  assert.equal(on.cfg.enabled, true);
  const get = await (await fetch(`${base}/?snap_apix_settings=1`)).json();
  assert.equal(get.cfg.enabled, true);
});

test('v10.810 static guards: switch wired everywhere + PHP hardened dispatch', async () => {
  const fetchSrc = await readFile(new URL('../src/fetch.mjs', import.meta.url), 'utf8');
  const extractSrc = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const settingsSrc = await readFile(new URL('../src/settingsAdmin.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');

  assert.ok((fetchSrc.match(/enabled && snapIsSoftBlockText/g) || []).length >= 3, 'all detection points gated');
  assert.ok(fetchSrc.includes('SNAP_APIX_CFG.enabled && SNAP_APIX_CFG.rest_after_products'), 'gate rest gated');
  assert.ok(extractSrc.includes('snapCfg.enabled'), 'extractor rest loop gated');
  assert.ok(settingsSrc.includes("'enabled', 'rest_after_products'"), 'settings save persists enabled');
  assert.ok(html.includes('id="snapEnabled"'), 'node checkbox');
  assert.ok(html.includes("fd.append('enabled'"), 'node JS saves enabled');
  assert.match(html, /\{v:'10\.810'/);

  assert.ok(php.includes("const APP_VERSION = '10.820';"), 'php version 10.810');
  assert.ok(php.includes("!empty($snapCfgSb['enabled'])"), 'php detection gated');
  assert.ok(php.includes("!empty($snapCfgPace['enabled'])"), 'php pacing gated');
  assert.equal(php.split("isset($_GET['snap_apix_settings_save'])").length - 1, 1, 'single save dispatch');
  assert.ok(php.includes("(($_POST['action']??'')==='snap_apix_settings_save')"), 'php action dispatch');
  assert.ok(php.includes('id="snapEnabled"'), 'php checkbox');
  assert.ok(php.includes("{v:'10.810'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.810'"), 'php self-audit entry');
});
