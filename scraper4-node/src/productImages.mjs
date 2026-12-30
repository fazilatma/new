// productImages.mjs — v10.820: locally stored product images.
//
// The vitrine must serve product images from copies stored on this
// server (profile data dir), not from the origin sites the products
// were extracted from: origin CDNs refuse hotlinks and can disappear,
// while the stored copies are permanent and served same-origin.
//
// Layout: <dataDir>/product_images/<sha256(url).slice(0,40)><ext>
// The extension comes from the sniffed mime of the downloaded bytes.
// Downloads are deduplicated (in-flight map), concurrency-capped,
// failure-backed-off for an hour, and guarded by the same SSRF rules
// as the public ?s4_sf_img= proxy (moved here from storefront.mjs in
// v10.820 so the store save hook can warm images without a cycle).
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const PRODUCT_IMAGES_DIRNAME = 'product_images';
export const SF_IMG_MAX_BYTES = 12 * 1024 * 1024;
export const PRODUCT_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.svg'];
export const PRODUCT_IMAGE_MIME_BY_EXT = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml',
};
const EXT_BY_MIME = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp',
  'image/gif': '.gif', 'image/avif': '.avif', 'image/svg+xml': '.svg',
};
const MAX_CONCURRENT_DOWNLOADS = 4;
const FAIL_BACKOFF_MS = 3600_000;
const DOWNLOAD_TIMEOUT_MS = 20000;
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// --------------------------------------------------------------------------
// SSRF guard for remote image URLs (shared with the ?s4_sf_img= proxy)
// --------------------------------------------------------------------------

function sfPrivateImgHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h.includes(':')) {
    if (h === '::1' || h === '::') return true;
    const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return sfPrivateImgHost(mapped[1]);
    const first = parseInt(h.split(':')[0], 16);
    if (Number.isNaN(first)) return true;
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
    return false;
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]); const b = Number(m[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;   // CGNAT 100.64/10
  if (a === 169 && b === 254) return true;             // link-local (cloud metadata 169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true;    // 172.16/12
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15 benchmarking
  if (a >= 224) return true;                           // multicast/reserved
  return false;
}

// Returns the normalized URL when fetching is allowed, else ''.
// SCRAPER4_ALLOW_PRIVATE_IMG_PROXY=1 allows private/loopback hosts
// (LAN-hosted image servers; used by the test-suite upstream stub).
export function sfImgProxyAllowedUrl(raw) {
  let s = String(raw ?? '').trim();
  if (s.startsWith('//')) s = 'https:' + s;
  let u;
  try { u = new URL(s); } catch { return ''; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
  if (!u.hostname) return '';
  const allowPrivate = String(process.env.SCRAPER4_ALLOW_PRIVATE_IMG_PROXY || '') === '1';
  if (!allowPrivate && sfPrivateImgHost(u.hostname)) return '';
  return u.toString();
}

export function sfDetectImageMime(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return 'image/png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  const head = bytes.toString('utf8', 0, 256).trimStart();
  if (head.startsWith('<svg') || head.startsWith('<?xml')) return 'image/svg+xml';
  return null;
}

// --------------------------------------------------------------------------
// Local store: naming, index, download, warming
// --------------------------------------------------------------------------

export function productImagesDir(dataDir) {
  return join(String(dataDir || ''), PRODUCT_IMAGES_DIRNAME);
}

export function productImageHash(url) {
  return createHash('sha256').update(String(url), 'utf8').digest('hex').slice(0, 40);
}

const indexByDir = new Map(); // dir -> { mtimeMs, names:Set<string> }
const inFlight = new Map();   // key -> Promise<string|null>
const failedAt = new Map();   // key -> timestamp ms

export async function refreshImageIndex(dataDir) {
  const dir = productImagesDir(dataDir);
  let mtimeMs = -1;
  try { mtimeMs = (await stat(dir)).mtimeMs; } catch { indexByDir.set(dir, { mtimeMs: -1, names: new Set() }); return new Set(); }
  const cached = indexByDir.get(dir);
  if (cached && cached.mtimeMs === mtimeMs) return cached.names;
  const names = new Set(await readdir(dir).catch(() => []));
  indexByDir.set(dir, { mtimeMs, names });
  return names;
}

// Sync lookup against the refreshed index. The hash key is the
// normalized (allowed) URL so writers and readers always agree.
export function indexedImageName(dataDir, rawUrl) {
  const dir = productImagesDir(dataDir);
  const idx = indexByDir.get(dir);
  if (!idx) return null;
  const key = sfImgProxyAllowedUrl(rawUrl) || String(rawUrl ?? '').trim();
  if (!key) return null;
  const hash = productImageHash(key);
  for (const ext of PRODUCT_IMAGE_EXTS) {
    const name = hash + ext;
    if (idx.names.has(name)) return name;
  }
  return null;
}

let activeDownloads = 0;
const slotWaiters = [];
async function acquireSlot() {
  if (activeDownloads < MAX_CONCURRENT_DOWNLOADS) { activeDownloads++; return; }
  await new Promise((resolve) => slotWaiters.push(resolve));
  activeDownloads++;
}
function releaseSlot() {
  activeDownloads--;
  const next = slotWaiters.shift();
  if (next) next();
}

async function downloadImageBytes(startUrl) {
  let url = startUrl;
  for (let hop = 0; hop <= 3; hop++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), DOWNLOAD_TIMEOUT_MS);
    let r;
    try {
      r = await fetch(url, {
        signal: ctl.signal, redirect: 'manual',
        headers: { 'User-Agent': BROWSER_UA, Referer: url },
      });
    } catch { clearTimeout(timer); return null; }
    clearTimeout(timer);
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location') || '';
      let next = '';
      try { next = loc ? sfImgProxyAllowedUrl(new URL(loc, url).toString()) : ''; } catch { next = ''; }
      if (!next || hop === 3) return null;
      url = next;
      continue;
    }
    if (!r.ok) return null;
    const declared = Number(r.headers.get('content-length') || 0);
    if (declared > SF_IMG_MAX_BYTES) return null;
    let bytes = null;
    try { bytes = Buffer.from(await r.arrayBuffer()); } catch { return null; }
    if (!bytes.length || bytes.length > SF_IMG_MAX_BYTES) return null;
    const type = sfDetectImageMime(bytes) || String(r.headers.get('content-type') || '').split(';')[0].trim();
    if (!type.startsWith('image/')) return null;
    return { bytes, type };
  }
  return null;
}

// Downloads the image for `rawUrl` into the local store when missing.
// Returns the stored filename, or null (blocked / failed / backing off).
export async function ensureProductImage(dataDir, rawUrl) {
  const url = sfImgProxyAllowedUrl(rawUrl);
  if (!url) return null;
  const dir = productImagesDir(dataDir);
  await refreshImageIndex(dataDir).catch(() => {});
  const existing = indexedImageName(dataDir, url);
  if (existing) return existing;
  const key = dir + '|' + url;
  const prevFail = failedAt.get(key);
  if (prevFail && Date.now() - prevFail < FAIL_BACKOFF_MS) return null;
  if (inFlight.has(key)) return inFlight.get(key);
  const p = (async () => {
    await acquireSlot();
    try {
      const again = indexedImageName(dataDir, url);
      if (again) return again;
      const got = await downloadImageBytes(url);
      if (!got) { failedAt.set(key, Date.now()); return null; }
      const ext = EXT_BY_MIME[got.type] || '.jpg';
      const name = productImageHash(url) + ext;
      await mkdir(dir, { recursive: true });
      const tmp = join(dir, `${name}.tmp${process.pid}.${Math.floor(Math.random() * 1e9)}`);
      try {
        await writeFile(tmp, got.bytes);
        await rename(tmp, join(dir, name));
      } catch (err) {
        try { await unlink(tmp); } catch { /* ignore */ }
        throw err;
      }
      failedAt.delete(key);
      const idx = indexByDir.get(dir);
      if (idx) idx.names.add(name);
      return name;
    } catch {
      failedAt.set(key, Date.now());
      return null;
    } finally {
      releaseSlot();
    }
  })();
  inFlight.set(key, p);
  p.finally(() => inFlight.delete(key)).catch(() => {});
  return p;
}

// Collects every product image URL referenced by a profiles map
// (main image keys + gallery/images/photos lists; same field coverage
// as the storefront row builder).
export function collectProductImageUrls(profiles) {
  const out = new Set();
  const add = (v) => {
    if (typeof v === 'string') { if (v.trim()) out.add(v.trim()); return; }
    if (v && typeof v === 'object') add(v.src ?? v.url ?? v.href ?? '');
  };
  const addList = (v) => {
    if (Array.isArray(v)) { v.forEach(add); return; }
    if (typeof v === 'string' && v.trim().startsWith('[')) {
      try { const parsed = JSON.parse(v); if (Array.isArray(parsed)) parsed.forEach(add); } catch { /* ignore */ }
    }
  };
  if (!profiles || typeof profiles !== 'object') return [];
  for (const profile of Object.values(profiles)) {
    if (!profile || typeof profile !== 'object') continue;
    const prods = profile.products;
    const entries = Array.isArray(prods) ? prods : (prods && typeof prods === 'object' ? Object.values(prods) : []);
    for (const e of entries) {
      const p = Array.isArray(e) && e[1] && typeof e[1] === 'object' ? e[1] : e;
      if (!p || typeof p !== 'object') continue;
      add(p.image); add(p.img); add(p.image_url); add(p.photo); add(p.thumbnail); add(p._list_image);
      addList(p.gallery); addList(p.images); addList(p.photos);
    }
  }
  return [...out];
}

// Schedules background downloads for every referenced image that is
// not stored yet. Never blocks the caller (used from the profiles
// save path and from vitrine renders).
export function warmProfileImages(dataDir, profiles) {
  let urls = [];
  try { urls = collectProductImageUrls(profiles); } catch { return 0; }
  for (const u of urls) { ensureProductImage(dataDir, u).catch(() => {}); }
  return urls.length;
}

export async function readLocalProductImage(dataDir, name) {
  if (!/^[a-f0-9]{40}\.(jpg|jpeg|png|webp|gif|avif|svg)$/.test(String(name || ''))) return null;
  try { return await readFile(join(productImagesDir(dataDir), name)); } catch { return null; }
}
