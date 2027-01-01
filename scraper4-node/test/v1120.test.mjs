// v10.819 — vitrine product images + Enamad footer slot.
// Root cause of "product images do not appear in the showcase": the
// standalone storefront template loaded p.image directly, but source
// CDNs (Digikala/Basalam/…) refuse cross-origin hotlinks (403), so the
// onerror fallback swapped every card to the 🛍️ placeholder. The admin
// panel never had this problem because it always loads via the
// server-side ?image_proxy=. Fix: a public, SSRF-guarded storefront
// image proxy (?s4_sf_img=) + template wrapping; the Enamad badge gets
// a settings-driven footer slot (enamad_html) in the vitrine.
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { createServer as httpCreateServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createServer } from '../server.mjs';
import { sfImgProxyAllowedUrl, bootSettings } from '../src/storefront.mjs';
import { normalizeSaveConnections } from '../src/connections.mjs';

const sfMjs = readFileSync(new URL('../src/storefront.mjs', import.meta.url), 'utf8');
const piMjs = readFileSync(new URL('../src/productImages.mjs', import.meta.url), 'utf8');
const tpl = readFileSync(new URL('../public/storefront.html', import.meta.url), 'utf8');
const idx = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const connMjs = readFileSync(new URL('../src/connections.mjs', import.meta.url), 'utf8');
const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');

test('v10.819 static guards: proxy route, template wrapping, enamad plumbing', () => {
  // server-side proxy + SSRF guard
  assert.ok(sfMjs.includes("q.has('s4_sf_img')"), 'public sf image route');
  assert.ok(sfMjs.includes('export { sfImgProxyAllowedUrl }'), 'guard re-exported (moved to productImages.mjs in v10.820)');
  assert.ok(piMjs.includes('SCRAPER4_ALLOW_PRIVATE_IMG_PROXY'), 'private-host escape hatch documented (productImages.mjs)');
  assert.ok(sfMjs.includes("LEGACY_VERSION = '10.839'"), 'node version bump');
  // template wraps every product-image site through the proxy
  assert.ok((tpl.match(/esc\(sfImg\(/g) || []).length >= 4, 'card/detail/thumb/cart images proxied');
  assert.ok(tpl.includes('__sfImgFallback'), 'raw-url fallback then placeholder');
  assert.ok(tpl.includes("'?s4_sf_img='"), 'client builds proxy URLs');
  // enamad footer slot
  assert.ok(tpl.includes('id="footEnamad"'), 'footer slot markup');
  assert.ok(tpl.includes('S.enamad_html'), 'paintChrome renders enamad_html');
  assert.ok(sfMjs.includes("enamad_html: String(cfg.enamad_html || '')"), 'boot carries enamad_html');
  assert.ok(connMjs.includes("'enamad_html' in ss"), 'normalize keeps/clears enamad_html');
  // admin panel field (Node + PHP parity)
  assert.ok(idx.includes('id="s4StandaloneEnamad"'), 'panel textarea');
  assert.ok(idx.includes("enamad_html:(document.getElementById('s4StandaloneEnamad')"), 'panel collect');
  assert.ok(idx.includes("put('s4StandaloneEnamad',ss.enamad_html||'')"), 'panel hydrate');
  assert.ok(php.includes("const APP_VERSION = '10.839';"), 'php version parity');
  assert.ok(php.includes("'enamad_html' => array_key_exists('enamad_html', $ss)"), 'php allowlist');
  assert.ok(php.includes("id=\"s4StandaloneEnamad\""), 'php panel textarea');
  assert.ok(php.includes("{v:'10.822'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.822'"), 'php self-audit entry');
});

test('v10.819 sfImgProxyAllowedUrl: public ok, private/loopback/metadata blocked', () => {
  const envKey = 'SCRAPER4_ALLOW_PRIVATE_IMG_PROXY';
  const saved = process.env[envKey];
  delete process.env[envKey];
  try {
    assert.equal(sfImgProxyAllowedUrl('https://cdn.example.com/a.jpg'), 'https://cdn.example.com/a.jpg');
    assert.equal(sfImgProxyAllowedUrl('http://example.com/a.jpg'), 'http://example.com/a.jpg');
    assert.equal(sfImgProxyAllowedUrl('//cdn.example.com/a.jpg'), 'https://cdn.example.com/a.jpg');
    assert.equal(sfImgProxyAllowedUrl('https://8.8.8.8/a.jpg'), 'https://8.8.8.8/a.jpg');
    assert.equal(sfImgProxyAllowedUrl(''), '');
    assert.equal(sfImgProxyAllowedUrl('not a url'), '');
    assert.equal(sfImgProxyAllowedUrl('file:///etc/passwd'), '');
    assert.equal(sfImgProxyAllowedUrl('javascript:alert(1)'), '');
    assert.equal(sfImgProxyAllowedUrl('http://127.0.0.1/a.jpg'), '');
    assert.equal(sfImgProxyAllowedUrl('http://localhost/a.jpg'), '');
    assert.equal(sfImgProxyAllowedUrl('http://192.168.1.10/a.jpg'), '');
    assert.equal(sfImgProxyAllowedUrl('http://10.1.2.3/a.jpg'), '');
    assert.equal(sfImgProxyAllowedUrl('http://172.20.0.1/a.jpg'), '');
    assert.equal(sfImgProxyAllowedUrl('http://[::1]/a.jpg'), '');
    assert.equal(sfImgProxyAllowedUrl('http://169.254.169.254/latest/meta-data'), '');
    process.env[envKey] = '1';
    assert.equal(sfImgProxyAllowedUrl('http://127.0.0.1:9000/a.jpg'), 'http://127.0.0.1:9000/a.jpg');
  } finally {
    if (saved === undefined) delete process.env[envKey]; else process.env[envKey] = saved;
  }
});

test('v10.819 enamad_html: bootSettings + save normalization (set, keep, clear)', () => {
  assert.equal(bootSettings({ enamad_html: '<div id="e">x</div>' }).enamad_html, '<div id="e">x</div>');
  assert.equal(bootSettings({}).enamad_html, '');
  const { conn } = normalizeSaveConnections({}, { standalone_storefront: { enamad_html: '<b>badge</b>' } });
  assert.equal(conn.standalone_storefront.enamad_html, '<b>badge</b>');
  // absent key (old panel) keeps the stored snippet
  const { conn: kept } = normalizeSaveConnections(conn, { standalone_storefront: { shop_title: 'x' } });
  assert.equal(kept.standalone_storefront.enamad_html, '<b>badge</b>');
  // explicit blank (new panel textarea emptied) clears it
  const { conn: cleared } = normalizeSaveConnections(conn, { standalone_storefront: { enamad_html: '' } });
  assert.equal(cleared.standalone_storefront.enamad_html, '');
});

// ---- live: hotlink-protected upstream vs storefront proxy ----

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
let upstream; let upstreamUrl; let app; let base; let dataDir;
const ENV_KEY = 'SCRAPER4_ALLOW_PRIVATE_IMG_PROXY';

before(async () => {
  upstream = httpCreateServer((req, res) => {
    // simulate CDN hotlink protection: only requests whose Referer is the
    // image URL itself (what the server-side proxy sends) succeed
    if (req.headers.referer === upstreamUrl) {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(PNG);
    } else {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('hotlink protection');
    }
  });
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
  upstreamUrl = `http://127.0.0.1:${upstream.address().port}/img.png`;

  dataDir = mkdtempSync(join(tmpdir(), 's4-v1120-'));
  writeFileSync(join(dataDir, 'profiles.json'), JSON.stringify({
    p1: { products: { k1: { title: 'کالای تستی', image: upstreamUrl, price: 1000, in_stock: true } } },
  }));
  writeFileSync(join(dataDir, 'connections.json'), JSON.stringify({
    standalone_storefront: { enamad_html: '<div id="enamad-marker-819">نماد اعتماد</div>' },
  }));
  delete process.env[ENV_KEY];
  app = createServer({ dataDir });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.address().port}`;
});

after(async () => {
  delete process.env[ENV_KEY];
  if (app) await new Promise((r) => app.close(r));
  if (upstream) await new Promise((r) => upstream.close(r));
  if (dataDir) rmSync(dataDir, { recursive: true, force: true });
});

test('v10.819 live: direct hotlink is 403, proxy serves the image, SSRF guard holds', async () => {
  // the bug: browser-style direct load (no self-referer) is refused
  const direct = await fetch(upstreamUrl);
  assert.equal(direct.status, 403);

  // SSRF guard: loopback upstream refused while the escape hatch is off
  const blocked = await fetch(base + '/?s4_sf_img=' + encodeURIComponent(upstreamUrl), { redirect: 'manual' });
  assert.equal(blocked.status, 403);

  // with the hatch on (LAN image servers / this test), proxy fetches it
  process.env[ENV_KEY] = '1';
  const proxied = await fetch(base + '/?s4_sf_img=' + encodeURIComponent(upstreamUrl), { redirect: 'manual' });
  assert.equal(proxied.status, 200);
  assert.match(proxied.headers.get('content-type') || '', /image\/png/);
  const bytes = Buffer.from(await proxied.arrayBuffer());
  assert.ok(bytes.equals(PNG), 'proxy returns the exact upstream bytes');
  delete process.env[ENV_KEY];

  // bad schemes stay blocked even with the hatch on
  process.env[ENV_KEY] = '1';
  const bad = await fetch(base + '/?s4_sf_img=' + encodeURIComponent('file:///etc/passwd'), { redirect: 'manual' });
  assert.equal(bad.status, 403);
  delete process.env[ENV_KEY];
});

test('v10.819 live: vitrine root serves template proxy helper + product + enamad', async () => {
  const res = await fetch(base + '/', { redirect: 'manual' });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes('s4_sf_img'), 'template builds proxy URLs');
  assert.ok(html.includes('کالای تستی'), 'product present in boot data');
  assert.ok(html.includes('enamad-marker-819'), 'enamad snippet carried in boot settings');
  assert.ok(html.includes('footEnamad'), 'footer enamad slot present');
});
