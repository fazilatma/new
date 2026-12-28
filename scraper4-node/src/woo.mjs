// WooCommerce client + payload helpers — ports of wooReq(),
// wooFindExisting()/wooFindExistingSmart(), wooUpsertWithMode(),
// wooEditProduct()/wooDeleteProduct(), productHashComputeWoo()/
// productHashDiffWoo() and the remote-id map (remote_map.json).
//
// The PHP "direct" sync mode writes through WordPress APIs when the
// script runs inside the store's own WP install; that mode cannot exist
// in this Node process, so direct attempts fail soft and the configured
// fallback order still applies (api_then_direct etc.).

import { createHash } from 'node:crypto';

import { extractPriceNum, normalizeText } from './compat/text.mjs';
import { reconNormTitle } from './engines.mjs';
import { isPlainObject } from './store.mjs';

const REMOTE_MAP_FILE = 'remote_map.json';
const PRODUCT_HASH_FILE = 'product_hash_cache.json';

function nowSec() { return Math.floor(Date.now() / 1000); }
function sha256Of(text) { return createHash('sha256').update(String(text)).digest('hex'); }
function cpLen(s) { return [...String(s ?? '')].length; }

/** Port of wooSyncMode(). */
export function wooSyncMode(w = null) {
  const m = String(w?.sync_mode ?? 'api').trim().toLowerCase();
  return ['api', 'direct'].includes(m) ? m : 'api';
}

/** Port of wooSyncFallback(). */
export function wooSyncFallback(w = null) {
  let f = String(w?.sync_fallback ?? 'api_then_direct').trim().toLowerCase();
  const ok = ['api_then_direct', 'direct_then_api', 'none', 'api', 'direct'];
  if (!ok.includes(f)) f = 'api_then_direct';
  if (f === 'api') f = 'api_then_direct';
  if (f === 'direct') f = 'direct_then_api';
  return f;
}

/** Port of wooSyncAttemptOrder(). */
export function wooSyncAttemptOrder(w = null) {
  const mode = wooSyncMode(w);
  const fb = wooSyncFallback(w);
  if (fb === 'none') return [mode];
  if (fb === 'api_then_direct') return mode === 'api' ? ['api', 'direct'] : ['direct', 'api'];
  return mode === 'direct' ? ['direct', 'api'] : ['api', 'direct'];
}

/** Port of effectiveStock(). */
export function effectiveStock(p, defaultStock) {
  if (!isPlainObject(p)) return Math.max(0, defaultStock);
  if (Object.prototype.hasOwnProperty.call(p, 'in_stock') && !p.in_stock) {
    for (const priceKey of ['price', 'final_price', 'orig_price', 'original_price']) {
      if (Object.prototype.hasOwnProperty.call(p, priceKey) && extractPriceNum(p[priceKey]) > 0) {
        return Math.max(0, defaultStock);
      }
    }
    return 0;
  }
  return Math.max(0, defaultStock);
}

/** Port of contentSyncOn() (content fields follow cn.content_sync). */
export function contentSyncOn(cn = {}) {
  if (cn.content_sync === undefined) return true;
  return Boolean(cn.content_sync);
}

// ------------------------------------------------------------ HTTP client

/** Port of wooReq(): WooCommerce REST with basic auth. */
export async function wooReq(storeUrl, ck, cs, method, endpoint, data = null, timeoutSec = 60) {
  const url = `${String(storeUrl ?? '').replace(/\/+$/, '')}/wp-json/wc/v3/${String(endpoint ?? '').replace(/^\/+/, '')}`;
  const timeout = Math.max(5, Math.min(120, timeoutSec || 60));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout * 1000);
  try {
    const res = await fetch(url, {
      method: String(method || 'GET').toUpperCase(),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Basic ${Buffer.from(`${ck}:${cs}`).toString('base64')}`,
      },
      body: data !== null && data !== undefined ? JSON.stringify(data) : undefined,
      signal: ctrl.signal,
    });
    const raw = await res.text();
    let body = null;
    try { body = JSON.parse(raw); } catch { body = null; }
    return { ok: res.status >= 200 && res.status < 300, code: res.status, error: '', body, raw };
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    return {
      ok: false, code: 0,
      error: aborted ? `timeout after ${timeout}s` : String(err?.message || err),
      body: null, raw: '',
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Port of wooTestConnection() (report shape the settings panel renders). */
export async function wooTestConnection(w) {
  const store = String(w?.store_url ?? '').trim();
  const ck = String(w?.consumer_key ?? '').trim();
  const cs = String(w?.consumer_secret ?? '').trim();
  const report = {
    ok: false, store_url: store, code: 0, error: '',
    mode: wooSyncMode(w), attempts: wooSyncAttemptOrder(w),
    api_configured: store !== '' && ck !== '' && cs !== '',
    direct_available: false,
    products_sample: 0, site: '', name: '', version: '',
  };
  if (!report.api_configured) {
    report.error = 'تنظیمات API ناقص است (آدرس فروشگاه + کلید مصرف‌کننده + رمز)';
    return report;
  }
  const site = await wooReq(store, ck, cs, 'GET', 'products?per_page=1&_fields=id,name,date_created', null, 20);
  report.code = site.code;
  if (site.ok && Array.isArray(site.body)) {
    report.ok = true;
    report.products_sample = site.body.length;
    report.site = store;
    const first = site.body[0];
    if (isPlainObject(first)) report.name = String(first.name ?? '');
    return report;
  }
  report.error = String(site.error || `HTTP ${site.code}`) || 'خطای اتصال';
  if (isPlainObject(site.body) && site.body.message) report.error = String(site.body.message);
  return report;
}

// ------------------------------------------------------------ find existing

/** Port of findRemoteByTitle(). Returns {row, how} or null row. */
export function findRemoteByTitle(rows, title, altTitle = '', nameKey = 'name') {
  if (!Array.isArray(rows) || !rows.length) return { row: null, how: '' };
  const t = String(title ?? '').trim();
  const alt = String(altTitle ?? '').trim();
  for (const r of rows) {
    if (!isPlainObject(r)) continue;
    const n = String(r[nameKey] ?? r.title ?? '').trim();
    if (n !== '' && (n === t || (alt !== '' && n === alt))) return { row: r, how: 'exact' };
  }
  const nt = reconNormTitle(t);
  const nal = alt !== '' ? reconNormTitle(alt) : '';
  if (nt !== '' || nal !== '') {
    for (const r of rows) {
      if (!isPlainObject(r)) continue;
      const n = reconNormTitle(String(r[nameKey] ?? r.title ?? '').trim());
      if (n === '') continue;
      if (n === nt || (nal !== '' && n === nal)) return { row: r, how: 'normalized' };
    }
  }
  return { row: null, how: '' };
}

export function remoteMapShardFile(target) {
  if (target === 'woo' || target === 'bsl') return REMOTE_MAP_FILE;
  const m = /^bsl:(\d+)$/.exec(String(target));
  if (m) return `remote_map_v${m[1]}.json`;
  return REMOTE_MAP_FILE;
}

/** Load the merged remote-id map (legacy single file + vendor shards). */
export async function remoteMapLoad(store) {
  const out = { woo: {}, bsl: {} };
  const main = await store.readJsonRaw(REMOTE_MAP_FILE);
  if (isPlainObject(main)) {
    for (const t of ['woo', 'bsl']) {
      if (isPlainObject(main[t])) out[t] = { ...out[t], ...main[t] };
    }
  }
  let names = [];
  try {
    const { readdir } = await import('node:fs/promises');
    names = await readdir(store.dataDir).catch(() => []);
  } catch { names = []; }
  for (const name of names) {
    if (!/^remote_map_v\d+\.json$/.test(name)) continue;
    const d = await store.readJsonRaw(name);
    if (isPlainObject(d) && isPlainObject(d.bsl)) out.bsl = { ...out.bsl, ...d.bsl };
  }
  return out;
}

export async function remoteMapStore(store, target, productKey, entry) {
  if (!productKey) return;
  const file = remoteMapShardFile(target);
  const readKey = target.startsWith('bsl') ? 'bsl' : 'woo';
  await store.withLock(file, async () => {
    const d = (await store.readJsonRaw(file)) || {};
    const shard = isPlainObject(d) ? d : {};
    if (!isPlainObject(shard[readKey])) shard[readKey] = {};
    shard[readKey][productKey] = entry;
    if (!isPlainObject(shard.woo)) shard.woo = {};
    if (!isPlainObject(shard.bsl)) shard.bsl = {};
    await store.writeJson(file, shard);
  });
}

/** Port of findRemoteById(). */
export function findRemoteById(rows, remoteMap, target, productKey) {
  if (!productKey || !Array.isArray(rows)) return null;
  const want = parseInt(remoteMap?.[target]?.[productKey]?.id ?? 0, 10) || 0;
  if (want <= 0) return null;
  return rows.find((r) => isPlainObject(r) && (parseInt(r.id ?? 0, 10) || 0) === want) || null;
}

/** Port of wooFindExisting(). */
export async function wooFindExisting(store, w, title, suffix = '', productKey = '') {
  const tries = [title];
  const base = suffix !== '' ? String(title).split(suffix).join('').trim() : '';
  if (base !== '' && base !== title) tries.push(base);
  const remoteMap = await remoteMapLoad(store);
  for (const q of tries) {
    if (String(q).trim() === '') continue;
    const r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'GET',
      `products?search=${encodeURIComponent(q)}&status=any&per_page=20`);
    if (!r.ok || !Array.isArray(r.body)) continue;
    const { row: hit } = findRemoteByTitle(r.body, title, base, 'name');
    if (hit) return hit;
    const byId = findRemoteById(r.body, remoteMap, 'woo', productKey);
    if (byId) return byId;
  }
  return null;
}

/** Port of wooFindExistingSmart() (API path only in Node). */
export async function wooFindExistingSmart(store, w, title, suffix = '', productKey = '') {
  const ex = await wooFindExisting(store, w, title, suffix, productKey);
  if (isPlainObject(ex) && ex.id) return ex;
  return null;
}

// ------------------------------------------------------------ upsert

/** Port of wooUpsertWithMode() (API attempt; direct is unavailable in Node). */
export async function wooUpsertWithMode(store, w, wp, existing = null, productKey = '') {
  const attempts = wooSyncAttemptOrder(w);
  let last = { ok: false, error: 'no attempt', via: '' };
  const exId = existing ? (parseInt(existing.id ?? 0, 10) || 0) : 0;
  for (const via of attempts) {
    if (via === 'direct') {
      last = { ok: false, error: 'direct_not_available_in_node', via: 'direct', attempt: 'direct' };
      continue;
    }
    const storeUrl = String(w?.store_url ?? '');
    const ck = String(w?.consumer_key ?? '');
    const cs = String(w?.consumer_secret ?? '');
    if (storeUrl === '' || ck === '' || cs === '') {
      last = { ok: false, error: 'تنظیمات API ووکامرس ناقص', via: 'api', attempt: 'api' };
      continue;
    }
    const r = exId > 0
      ? await wooReq(storeUrl, ck, cs, 'PUT', `products/${exId}`, wp)
      : await wooReq(storeUrl, ck, cs, 'POST', 'products', wp);
    r.via = 'api';
    r.attempt = 'api';
    if (r.ok) {
      const newId = parseInt(r.body?.id ?? 0, 10) || 0;
      if (newId > 0 && productKey !== '') {
        await remoteMapStore(store, 'woo', productKey, {
          id: newId, title: String(wp?.name ?? ''), updated_at: nowSec(),
        }).catch(() => {});
      }
      return r;
    }
    last = r;
  }
  return last;
}

/** Port of wooEditProduct(). */
export async function wooEditProduct(w, pid, fields) {
  if (!pid || !isPlainObject(fields) || !Object.keys(fields).length) {
    return { ok: false, code: 0, error: 'ورودی ناقص' };
  }
  return wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'PUT', `products/${pid}`, fields);
}

/** Port of wooDeleteProduct(). */
export async function wooDeleteProduct(w, pid, force = false) {
  if (!pid) return { ok: false, code: 0, error: 'شناسه نامعتبر' };
  return wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'DELETE', `products/${pid}?force=${force ? 'true' : 'false'}`);
}

// ------------------------------------------------------------ product hash

/** Port of productHashComputeWoo(). */
export function productHashComputeWoo(item) {
  return sha256Of([
    String(item?.id ?? ''),
    String(item?.name ?? ''),
    String(item?.price ?? item?.regular_price ?? ''),
    String(item?.stock_quantity ?? ''),
    String(item?.status ?? ''),
    String(item?.categories?.[0]?.id ?? ''),
  ].join('|'));
}

export async function productHashRead(store) {
  const d = await store.readJsonRaw(PRODUCT_HASH_FILE);
  const out = isPlainObject(d) ? d : { bsl: {}, woo: {} };
  if (!isPlainObject(out.bsl)) out.bsl = {};
  if (!isPlainObject(out.woo)) out.woo = {};
  return out;
}

export async function productHashWrite(store, data) {
  return store.writeJson(PRODUCT_HASH_FILE, data);
}

/** Port of productHashDiffWoo(). */
export function productHashDiffWoo(siteKey, currentItems, cache) {
  const old = isPlainObject(cache?.woo?.[siteKey]) ? cache.woo[siteKey] : {};
  const next = {};
  const added = [];
  const changed = [];
  const deleted = [];
  for (const item of currentItems || []) {
    const pid = String(item?.id ?? '');
    if (pid === '') continue;
    const h = productHashComputeWoo(item);
    next[pid] = h;
    if (!Object.prototype.hasOwnProperty.call(old, pid)) added.push(pid);
    else if (old[pid] !== h) changed.push(pid);
  }
  for (const pid of Object.keys(old)) {
    if (!Object.prototype.hasOwnProperty.call(next, pid)) deleted.push(pid);
  }
  return { added, changed, deleted, hashes: next };
}

// ------------------------------------------------------------ payloads

/** prepareForSend() item → WooCommerce payload (create shape). */
export function wooBuildPayload(p, cfg) {
  const images = [];
  const seen = new Set();
  const pushImg = (u) => {
    const s = String(u ?? '').trim();
    if (s !== '' && !seen.has(s)) { seen.add(s); images.push({ src: s }); }
  };
  if (Array.isArray(p.images)) for (const im of p.images) pushImg(typeof im === 'string' ? im : im?.src);
  pushImg(p.image);
  const payload = {
    name: p.title,
    type: Array.isArray(p.variations) && p.variations.length ? 'variable' : 'simple',
    regular_price: String(cfg.price),
    status: cfg.status || 'draft',
    manage_stock: Boolean(cfg.manage_stock),
    stock_quantity: cfg.stock,
  };
  if (cfg.category_id > 0) payload.categories = [{ id: cfg.category_id }];
  if (images.length) payload.images = images;
  if (cfg.content) {
    const desc = String(p.long_desc ?? '').trim();
    const short = String(p.short_desc ?? '').trim();
    if (desc !== '') payload.description = desc;
    if (short !== '') payload.short_description = short;
  }
  if (p.sku) payload.sku = String(p.sku);
  return payload;
}

export { cpLen, normalizeText };
