// v10.820 — vitrine images from locally stored copies.
// Product images are downloaded into <dataDir>/product_images/ when
// profiles are saved (fire-and-forget warmer in the store write path)
// and lazily on vitrine renders; the storefront then serves the local
// copies via ?s4_sf_img_file= instead of the origin URLs. Until a
// download lands, the v10.819 remote proxy remains the fallback.
import { readFileSync, existsSync, mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer as httpCreateServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createServer } from '../server.mjs';
import { createStore } from '../src/store.mjs';
import {
  collectProductImageUrls, ensureProductImage, indexedImageName,
  productImageHash, productImagesDir, refreshImageIndex, sfImgProxyAllowedUrl,
} from '../src/productImages.mjs';
import { sfImgProxyAllowedUrl as sfReExport } from '../src/storefront.mjs';

const sfMjs = readFileSync(new URL('../src/storefront.mjs', import.meta.url), 'utf8');
const storeMjs = readFileSync(new URL('../src/store.mjs', import.meta.url), 'utf8');
const tpl = readFileSync(new URL('../public/storefront.html', import.meta.url), 'utf8');
const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');

test('v10.820 static guards: local store module, save hook, serving route, template', () => {
  assert.equal(sfReExport, sfImgProxyAllowedUrl, 'storefront re-exports the moved guard');
  assert.ok(storeMjs.includes("warmProfileImages(this.dataDir, data)"), 'profiles.json write warms images');
  assert.ok(sfMjs.includes("q.has('s4_sf_img_file')"), 'local file route');
  assert.ok(sfMjs.includes('serveLocalProductImage'), 'local serving handler');
  assert.ok(sfMjs.includes('indexedImageName(dataDir, u)'), 'render rewrites to local copies');
  assert.ok(sfMjs.includes("LEGACY_VERSION = '10.839'"), 'storefront version bump');
  assert.ok(tpl.includes("String(u).charAt(0) === '?'"), 'template recognizes local URLs');
  assert.ok(tpl.includes('sfRawAttr'), 'raw fallback suppressed for local copies');
  assert.ok(php.includes("const APP_VERSION = '10.839';"), 'php version parity');
  assert.ok(php.includes("{v:'10.822'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.822'"), 'php self-audit entry');
});

test('v10.820 collectProductImageUrls: field coverage + dedupe', () => {
  const profiles = {
    p1: {
      products: [
        ['k1', { image: 'https://x/a.jpg', gallery: ['https://x/b.jpg', { src: 'https://x/c.jpg' }] }],
        { key: 'k2', img: 'https://x/d.jpg', images: ['https://x/a.jpg'] },
      ],
    },
    p2: {
      products: {
        k3: { photo: 'https://x/e.jpg', thumbnail: 'https://x/f.jpg', _list_image: 'https://x/g.jpg', photos: ['https://x/h.jpg'] },
        k4: { title: 'no image' },
      },
    },
  };
  const urls = collectProductImageUrls(profiles);
  assert.deepEqual(new Set(urls), new Set([
    'https://x/a.jpg', 'https://x/b.jpg', 'https://x/c.jpg', 'https://x/d.jpg',
    'https://x/e.jpg', 'https://x/f.jpg', 'https://x/g.jpg', 'https://x/h.jpg',
  ]));
});

// ---- live: origin stub (hotlink-protected) + app server ----

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
let upstream; let img1; let img2; let app; let base; let dataDir; let store;
const ENV_KEY = 'SCRAPER4_ALLOW_PRIVATE_IMG_PROXY';

async function waitFor(fn, timeout = 9000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > timeout) return null;
    await new Promise((r) => setTimeout(r, 120));
  }
}
function storedNameFor(url) {
  const hash = productImageHash(sfImgProxyAllowedUrl(url) || url);
  let names = [];
  try { names = readdirSync(productImagesDir(dataDir)); } catch { return null; }
  return names.find((n) => n.startsWith(hash) && /^[a-f0-9]{40}\.(jpg|jpeg|png|webp|gif|avif|svg)$/.test(n)) || null;
}

before(async () => {
  upstream = httpCreateServer((req, res) => {
    const self = `http://127.0.0.1:${upstream.address().port}${req.url}`;
    if (req.headers.referer === self) {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(PNG);
    } else {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('hotlink protection');
    }
  });
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
  const port = upstream.address().port;
  img1 = `http://127.0.0.1:${port}/img.png`;
  img2 = `http://127.0.0.1:${port}/img2.png`;

  dataDir = mkdtempSync(join(tmpdir(), 's4-v1121-'));
  writeFileSync(join(dataDir, 'profiles.json'), JSON.stringify({
    p1: { products: { k1: { title: 'کالای یک', image: img1, price: 100, in_stock: true } } },
  }));
  writeFileSync(join(dataDir, 'connections.json'), '{}');
  process.env[ENV_KEY] = '1'; // loopback upstream stub
  app = createServer({ dataDir });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.address().port}`;
  store = createStore(dataDir);
});

after(async () => {
  delete process.env[ENV_KEY];
  if (app) await new Promise((r) => app.close(r));
  if (upstream) await new Promise((r) => upstream.close(r));
  if (dataDir) rmSync(dataDir, { recursive: true, force: true });
});

test('v10.820 live: vitrine render downloads the image, then serves the local copy', async () => {
  // origin refuses direct loads (the v10.819 root cause)
  assert.equal((await fetch(img1)).status, 403);
  assert.equal(storedNameFor(img1), null);

  // first vitrine render schedules the download in the background
  const first = await fetch(base + '/', { redirect: 'manual' });
  assert.equal(first.status, 200);
  const name = await waitFor(async () => storedNameFor(img1));
  assert.ok(name, 'image downloaded into product_images after vitrine render');
  assert.ok(existsSync(join(productImagesDir(dataDir), name)));

  // the local copy is served same-origin with immutable caching
  const served = await fetch(base + '/?s4_sf_img_file=' + encodeURIComponent(name), { redirect: 'manual' });
  assert.equal(served.status, 200);
  assert.match(served.headers.get('content-type') || '', /image\/png/);
  assert.match(served.headers.get('cache-control') || '', /immutable/);
  assert.ok(Buffer.from(await served.arrayBuffer()).equals(PNG));

  // subsequent renders point the boot data at the local copy
  await refreshImageIndex(dataDir);
  assert.equal(indexedImageName(dataDir, img1), name);
  const again = await (await fetch(base + '/', { redirect: 'manual' })).text();
  assert.ok(again.includes(`s4_sf_img_file=${name}`), 'boot products rewritten to local copies');
  assert.ok(again.includes('کالای یک'));
});

test('v10.820 live: saving profiles warms new images automatically', async () => {
  assert.equal(storedNameFor(img2), null);
  await store.saveProfiles({
    p1: { products: { k2: { title: 'کالای دو', image: img2, price: 200, in_stock: true } } },
  });
  const name = await waitFor(async () => storedNameFor(img2));
  assert.ok(name, 'saveProfiles hook downloaded the new product image');
});

test('v10.820 live: ensureProductImage dedupes + serving guards reject junk names', async () => {
  const [a, b] = await Promise.all([ensureProductImage(dataDir, img2), ensureProductImage(dataDir, img2)]);
  assert.ok(a && a === b, 'concurrent ensures resolve to the same stored file');
  assert.equal(await ensureProductImage(dataDir, 'file:///etc/passwd'), null);

  const traversal = await fetch(base + '/?s4_sf_img_file=' + encodeURIComponent('../profiles.json'), { redirect: 'manual' });
  assert.equal(traversal.status, 404);
  const junk = await fetch(base + '/?s4_sf_img_file=zzzz', { redirect: 'manual' });
  assert.equal(junk.status, 404);
  const missing = await fetch(base + '/?s4_sf_img_file=' + '0'.repeat(40) + '.png', { redirect: 'manual' });
  assert.equal(missing.status, 404);
});
