// Basalam vendor API client + shop/price/category logic + orders/chats
// + the best-sellers collector — ports of bslReq()/bslReqMode()
// (direct transport), bslAllShops(), bslResolveShopLayers(),
// bslShopPriceFor()/bslShopPriceForProfile(), destPriceCfg(),
// bslCatsFetch()/bslCatsFlatten(), bslFindExisting(),
// bslUpsertToShop() (create/update core), bslEditProduct(),
// bslSetProductStatus(), bslUpload(), productHashComputeBsl(),
// bslNormalizeChat(), bslFetchVendorParcels() and the
// s4BasalamBestSellers* collector state machine (discovery + exact
// sales verify + detail enrichment, one bounded step per tick).
//
// The indirect transports (DoH/DNS/proxy/worker) and adaptive
// throttling of the PHP client are not ported: requests here go direct
// with bearer auth, retry only on network-level failures, and honour
// the preparation-days decrement loop on validation errors.

import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';

import { extractPriceNum, normalizeText } from './compat/text.mjs';
import { sleep, CHROME_UA } from './fetch.mjs';
import { destAdjustPrice, profileFinalPrice } from './engines.mjs';
import { effectiveStock, remoteMapLoad, remoteMapStore } from './woo.mjs';
import { basalamBestSellersProfileKey, basalamBestSellersProfileUrl } from './profiles.mjs';
import { isPlainObject } from './store.mjs';

const CATS_FILE = 'bsl_categories.json';
const PHOTO_CACHE_FILE = 'bsl_photo_cache.json';
const BBS_STATE_FILE = '.basalam-bestsellers.json';
const PRODUCT_HASH_FILE = 'product_hash_cache.json';

function nowSec() { return Math.floor(Date.now() / 1000); }
function sha256Of(text) { return createHash('sha256').update(String(text)).digest('hex'); }
function cpSlice(s, len) { return [...String(s ?? '')].slice(0, len).join(''); }
function stripTags(s) { return String(s ?? '').replace(/<[^>]*>/g, ' '); }

// ------------------------------------------------------------ config / shops

export function bslApiBase(cn = {}) {
  let b = String(cn?.basalam?.api_base ?? '').trim();
  if (b === '' || !/^https?:\/\//i.test(b)) b = 'https://openapi.basalam.com/v1/';
  return b.replace(/\/+$/, '') + '/';
}

/** Port of destPriceCfg(). */
export function destPriceCfg(cn, dest) {
  const d = isPlainObject(cn?.[dest]) ? cn[dest] : {};
  return {
    mode: String(d.price_mode ?? 'none'),
    val: parseFloat(d.price_val ?? 0) || 0,
    round: parseInt(d.price_round ?? 0, 10) || 0,
  };
}

/** Port of bslAllShops(). */
export function bslAllShops(cn = {}) {
  const out = [];
  const b = isPlainObject(cn.basalam) ? cn.basalam : {};
  const defTok = String(b.token ?? '').trim();
  const defVid = parseInt(b.vendor_id ?? 0, 10) || 0;
  let defName = String(b.shop_name ?? '').trim();
  if (defName === '') defName = 'غرفهٔ پیش‌فرض';
  const defPM = String(b.price_mode ?? 'none');
  const defPV = parseFloat(b.price_val ?? 0) || 0;
  const defPR = Math.max(0, parseInt(b.price_round ?? 0, 10) || 0);
  if (defTok !== '' && defVid > 0) {
    out.push({
      vendor_id: defVid, token: defTok, shop_name: defName, is_default: true,
      price_mode: defPM, price_val: defPV, price_round: defPR,
      global_price_mode: defPM, global_price_val: defPV,
      shop_price_mode: 'none', shop_price_val: 0,
      category_id: parseInt(b.category_id ?? 0, 10) || 0,
      stock: parseInt(b.stock ?? 10, 10) || 10,
      weight: parseInt(b.weight ?? 500, 10) || 500,
      package_weight: parseInt(b.package_weight ?? 0, 10) || 0,
      preparation_days: parseInt(b.preparation_days ?? 3, 10) || 3,
    });
  }
  const vs = Array.isArray(b.vendors) ? b.vendors : [];
  for (const v of vs) {
    if (!isPlainObject(v)) continue;
    const vid = parseInt(v.vendor_id ?? 0, 10) || 0;
    const tok = String(v.token ?? '').trim();
    if (vid <= 0 || tok === '') continue;
    if (defVid > 0 && vid === defVid) continue;
    let name = String(v.shop_name ?? v.name ?? '').trim();
    if (name === '') name = `غرفهٔ ${vid}`;
    const vMode = String(v.price_mode ?? 'none');
    const vVal = parseFloat(v.price_val ?? 0) || 0;
    out.push({
      vendor_id: vid, token: tok, shop_name: name, is_default: false,
      price_mode: vMode, price_val: vVal, price_round: defPR,
      global_price_mode: defPM, global_price_val: defPV,
      shop_price_mode: vMode, shop_price_val: vVal,
      category_id: parseInt(v.category_id ?? b.category_id ?? 0, 10) || 0,
      stock: parseInt(v.stock ?? b.stock ?? 10, 10) || 10,
      weight: parseInt(v.weight ?? b.weight ?? 500, 10) || 500,
      package_weight: parseInt(v.package_weight ?? b.package_weight ?? 0, 10) || 0,
      preparation_days: parseInt(v.preparation_days ?? b.preparation_days ?? 3, 10) || 3,
    });
  }
  return out;
}

/** Port of bslShopSelectedForSend(). */
export function bslShopExistsForSend(cn, vendorId) {
  if (!vendorId || vendorId <= 0) return false;
  const b = isPlainObject(cn?.basalam) ? cn.basalam : {};
  if (Object.prototype.hasOwnProperty.call(b, 'enabled') && !b.enabled) return false;
  for (const sh of bslAllShops(cn)) {
    if ((parseInt(sh.vendor_id ?? 0, 10) || 0) !== vendorId) continue;
    return String(sh.token ?? '').trim() !== '';
  }
  return false;
}

export function bslShopSelectedForSend(cn, vendorId) {
  if (!bslShopExistsForSend(cn, vendorId)) return false;
  const b = isPlainObject(cn?.basalam) ? cn.basalam : {};
  const selected = b.send_shop_ids ?? null;
  if (!Array.isArray(selected)) return true;
  return selected.map((v) => parseInt(v, 10) || 0).includes(vendorId);
}

/** Port of bslResolveShopLayers(). */
export function bslResolveShopLayers(shop, round = 0, cn = {}) {
  const isDef = Boolean(shop?.is_default);
  let gMode; let gVal; let sMode; let sVal; let effRound;
  if (shop && Object.prototype.hasOwnProperty.call(shop, 'global_price_mode')) {
    gMode = String(shop.global_price_mode ?? 'none');
    gVal = parseFloat(shop.global_price_val ?? 0) || 0;
    sMode = isDef ? 'none' : String(shop.shop_price_mode ?? shop.price_mode ?? 'none');
    sVal = isDef ? 0 : (parseFloat(shop.shop_price_val ?? shop.price_val ?? 0) || 0);
    effRound = round > 0 ? round : Math.max(0, parseInt(shop.price_round ?? 0, 10) || 0);
  } else if (isDef) {
    gMode = String(shop?.price_mode ?? 'none');
    gVal = parseFloat(shop?.price_val ?? 0) || 0;
    sMode = 'none'; sVal = 0;
    effRound = round > 0 ? round : Math.max(0, parseInt(shop?.price_round ?? 0, 10) || 0);
  } else {
    const gCfg = destPriceCfg(cn, 'basalam');
    gMode = gCfg.mode; gVal = gCfg.val;
    sMode = String(shop?.price_mode ?? 'none');
    sVal = parseFloat(shop?.price_val ?? 0) || 0;
    effRound = round > 0 ? round : Math.max(0, parseInt(shop?.price_round ?? gCfg.round ?? 0, 10) || 0);
  }
  return { g_mode: gMode, g_val: gVal, s_mode: sMode, s_val: sVal, round: effRound, is_default: isDef };
}

/** Port of bslShopPriceFor(). */
export function bslShopPriceFor(basePrice, shop, round = 0, cn = {}) {
  const zero = { price: 0, pct: 0, eff_pct: 0, profile_pct: 0, global_pct: 0, vendor_pct: 0, shop_pct: 0 };
  if (!basePrice || basePrice <= 0) return zero;
  const ly = bslResolveShopLayers(shop, round, cn);
  const gpct = ly.g_mode === 'percent' ? ly.g_val : (ly.g_mode === 'multiplier' && ly.g_val > 0 ? (ly.g_val - 1) * 100 : 0);
  const vpct = ly.s_mode === 'percent' ? ly.s_val : (ly.s_mode === 'multiplier' && ly.s_val > 0 ? (ly.s_val - 1) * 100 : 0);
  const pct = gpct + vpct;
  let out;
  if (ly.s_mode === 'none') {
    out = destAdjustPrice(basePrice, { mode: ly.g_mode, val: ly.g_val, round: ly.round });
  } else if (ly.g_mode === 'none') {
    out = destAdjustPrice(basePrice, { mode: ly.s_mode, val: ly.s_val, round: ly.round });
  } else {
    out = Math.round(basePrice * (1 + pct / 100));
    if (ly.round > 0) out = Math.round(out / ly.round) * ly.round;
    if (out <= 0) out = basePrice;
  }
  return {
    price: out, pct: Math.round(pct * 10) / 10, eff_pct: Math.round(pct * 10) / 10,
    profile_pct: 0, global_pct: Math.round(gpct * 10) / 10,
    vendor_pct: Math.round(vpct * 10) / 10, shop_pct: Math.round(pct * 10) / 10,
  };
}

/** Port of bslShopPriceForProfile(). */
export function bslShopPriceForProfile(profile, rawPrice, shop, round = 0, cn = {}) {
  const src = extractPriceNum(rawPrice);
  if (src <= 0) return { price: 0, eff_pct: 0, profile_pct: 0, global_pct: 0, vendor_pct: 0, shop_pct: 0 };
  const pm = String(profile?.priceMode ?? 'none');
  const pv = parseFloat(profile?.priceVal ?? 0) || 0;
  let ppct = 0;
  if (pm === 'percent') ppct = pv;
  else if (pm === 'multiplier') ppct = pv > 0 ? (pv - 1) * 100 : 0;
  let profPrice = profileFinalPrice(profile, rawPrice);
  if (profPrice <= 0) profPrice = src;
  const shopRes = bslShopPriceFor(profPrice, shop, round, cn);
  const spct = parseFloat(shopRes.shop_pct ?? 0) || 0;
  const eff = ppct + spct;
  let out = parseInt(shopRes.price ?? profPrice, 10) || 0;
  if (out <= 0) out = src;
  const actualEff = src > 0 ? Math.round(((out - src) / src) * 1000) / 10 : Math.round(eff * 10) / 10;
  return {
    price: out, eff_pct: actualEff,
    profile_pct: Math.round(ppct * 10) / 10,
    global_pct: parseFloat(shopRes.global_pct ?? 0) || 0,
    vendor_pct: parseFloat(shopRes.vendor_pct ?? 0) || 0,
    shop_pct: Math.round(spct * 10) / 10,
  };
}

// ------------------------------------------------------------ HTTP client

export function bslErrText(r) {
  if (!isPlainObject(r)) return '';
  const body = r.body;
  if (isPlainObject(body)) {
    if (typeof body.message === 'string' && body.message.trim() !== '') return body.message.trim();
    if (typeof body.error === 'string' && body.error.trim() !== '') return body.error.trim();
    const data = body.data;
    if (isPlainObject(data)) {
      if (typeof data.message === 'string' && data.message.trim() !== '') return data.message.trim();
    }
    if (isPlainObject(body.errors)) {
      const first = Object.values(body.errors)[0];
      if (typeof first === 'string') return first;
      if (Array.isArray(first) && typeof first[0] === 'string') return first[0];
    }
  }
  return String(r.error ?? '').trim();
}

function isPreparationDaysError(r) {
  const text = `${bslErrText(r)} ${String(r?.raw ?? '').slice(0, 500)}`.toLowerCase();
  return text.includes('preparation') || text.includes('آماده‌سازی') || text.includes('اماده سازی');
}

async function bslOnce(cn, tk, method, ep, data, isMultipart, timeoutSec) {
  const url = bslApiBase(cn) + String(ep).replace(/^\/+/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(5, timeoutSec || 30) * 1000);
  try {
    let body;
    let headers;
    if (isMultipart) {
      body = data; // FormData passed through
      headers = { Authorization: `Bearer ${tk}`, Accept: 'application/json' };
    } else {
      headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${tk}`,
      };
      body = data !== null && data !== undefined ? JSON.stringify(data) : undefined;
    }
    const res = await fetch(url, {
      method: String(method || 'GET').toUpperCase(),
      headers, body, signal: ctrl.signal,
    });
    const raw = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
    const retryAfter = parseInt(res.headers.get('retry-after') ?? '0', 10) || 0;
    return {
      ok: res.status >= 200 && res.status < 300, code: res.status, error: '',
      body: parsed, raw, mode: 'direct', retry_after: retryAfter,
    };
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    return {
      ok: false, code: 0,
      error: aborted ? `timeout after ${timeoutSec || 30}s` : String(err?.message || err),
      body: null, raw: '', mode: 'direct', retry_after: 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Port of bslReq() (direct transport path): network retries, then the
 * preparation-days decrement loop for product writes.
 */
export async function bslReq(cn, tk, method, ep, data = null, opts = {}) {
  const { multipart = false, maxAttempts = 3, timeoutSec = 30, stopCheck = null } = opts;
  let payload = data;
  let last = { ok: false, code: 0, error: 'هیچ روشی اجرا نشد', body: null, raw: '' };
  const maxRetries = Math.max(1, maxAttempts);
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    if (stopCheck && await stopCheck()) {
      return { ok: false, code: 0, error: 'stopped', body: null, raw: '' };
    }
    let r = await bslOnce(cn, tk, method, ep, payload, multipart, timeoutSec);
    // preparation-days decrement loop (product writes only)
    const isWrite = ['POST', 'PATCH', 'PUT'].includes(String(method).toUpperCase());
    if (!r.ok && !multipart && isWrite && isPlainObject(payload)
      && String(ep).toLowerCase().includes('product') && isPreparationDaysError(r)) {
      let days = parseInt(payload.preparation_days ?? cn?.basalam?.preparation_days ?? 5, 10);
      if (Number.isNaN(days)) days = 5;
      while (!r.ok && days > 0 && isPreparationDaysError(r)) {
        days--;
        payload = { ...payload, preparation_days: days };
        if (stopCheck && await stopCheck()) return { ok: false, code: 0, error: 'stopped', body: null, raw: '' };
        r = await bslOnce(cn, tk, method, ep, payload, multipart, timeoutSec);
      }
    }
    last = r;
    if (r.code > 0) break;
    if (attempt < maxRetries && r.error !== '') await sleep(Math.min(3000, 400 * attempt));
  }
  return last;
}

/** GET convenience (bslReqRead). */
export async function bslReqRead(cn, tk, ep, opts = {}) {
  return bslReq(cn, tk, 'GET', ep, null, opts);
}

// ------------------------------------------------------------ categories

/** Port of bslCatsFlatten(). */
export function bslCatsFlatten(data, parentId = 0, depth = 0) {
  const out = [];
  if (!Array.isArray(data)) return out;
  for (const c of data) {
    if (!isPlainObject(c)) continue;
    const id = parseInt(c.id ?? c.value ?? 0, 10) || 0;
    if (id <= 0) continue;
    const title = String(c.title ?? c.name ?? c.label ?? '').trim();
    out.push({ id, title, parent_id: parentId, level: depth });
    const kids = c.children ?? c.sub_categories ?? c.subcategories ?? [];
    if (Array.isArray(kids) && kids.length) out.push(...bslCatsFlatten(kids, id, depth + 1));
  }
  return out;
}

export async function bslCatsFetch(cn, tk) {
  const r = await bslReqRead(cn, tk, 'categories');
  if (!r.ok) {
    return { ok: false, items: [], roots: 0, error: `HTTP ${r.code} ${cpSlice(r.raw, 200)}` };
  }
  const data = r.body?.data ?? r.body ?? [];
  const flat = bslCatsFlatten(Array.isArray(data) ? data : []);
  if (!flat.length) return { ok: false, items: [], roots: 0, error: 'پاسخِ خالی' };
  return { ok: true, items: flat, roots: Array.isArray(data) ? data.length : 0, error: '' };
}

export async function bslCatsWrite(store, items, roots) {
  await store.writeJson(CATS_FILE, { items, roots, fetched_at: nowSec() });
}

export async function bslCatsRead(store) {
  const d = await store.readJsonRaw(CATS_FILE);
  if (isPlainObject(d) && Array.isArray(d.items)) return d;
  return { items: [], roots: 0, fetched_at: 0 };
}

export async function bslCatsAll(store, cn, tk) {
  const cached = await bslCatsRead(store);
  if (cached.items.length) return cached;
  const fresh = await bslCatsFetch(cn, tk);
  if (fresh.ok) {
    await bslCatsWrite(store, fresh.items, fresh.roots);
    return { items: fresh.items, roots: fresh.roots, fetched_at: nowSec() };
  }
  return cached;
}

// ------------------------------------------------------------ find / upload

async function bslRemoteRowTitle(row) {
  if (!isPlainObject(row)) return '';
  const rev = isPlainObject(row.revision?.data) ? row.revision.data : (isPlainObject(row.revision) ? row.revision : {});
  return String(row.title ?? row.name ?? rev.title ?? '').trim();
}

/** Simplified port of bslFindExisting(): remote map → title search → paging. */
export async function bslFindExisting(store, cn, tk, vid, title, productKey = '') {
  const remoteMap = await remoteMapLoad(store);
  const mapped = parseInt(remoteMap?.bsl?.[productKey]?.id ?? 0, 10) || 0;
  if (mapped > 0) {
    let one = await bslReqRead(cn, tk, `products/${mapped}`);
    if (!one.ok) one = await bslReqRead(cn, tk, `vendors/${vid}/products/${mapped}`);
    if (one.ok && isPlainObject(one.body?.data ?? one.body)) return one.body.data ?? one.body;
  }
  const want = String(title ?? '').trim();
  if (want === '') return null;
  const titleMatch = (rows) => {
    if (!Array.isArray(rows)) return null;
    const exact = rows.find((r) => bslRemoteRowTitle(r) === want);
    if (exact) return exact;
    const norm = (s) => normalizeText(s).toLowerCase();
    const n = norm(want);
    return rows.find((r) => norm(bslRemoteRowTitle(r)) === n) || null;
  };
  const stQ = '&statuses=2976&statuses=3790';
  const r1 = await bslReqRead(cn, tk, `vendors/${vid}/products?per_page=50&title=${encodeURIComponent(want)}${stQ}`);
  if (r1.ok) {
    const hit = titleMatch(r1.body?.data ?? []);
    if (hit) return hit;
  }
  for (let page = 1; page <= 3; page++) {
    const r = await bslReqRead(cn, tk, `vendors/${vid}/products?per_page=100&page=${page}${stQ}`);
    if (!r.ok || !Array.isArray(r.body?.data)) break;
    const hit = titleMatch(r.body.data);
    if (hit) return hit;
    if (r.body.data.length < 100) break;
  }
  return null;
}

const photoCacheMem = new Map();

/** Port of bslUpload() core: download image → multipart POST files. */
export async function bslUpload(store, cn, tk, imageUrl) {
  const url = String(imageUrl ?? '').trim();
  if (url === '') return { ok: 0, error: 'آدرس تصویر خالی است' };
  let buf;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return { ok: 0, error: `دانلود تصویر ناموفق (HTTP ${res.status})`, error_code: res.status };
    buf = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    return { ok: 0, error: String(err?.message || err) };
  }
  if (!buf.length) return { ok: 0, error: 'تصویر خالی است' };
  const hash = sha256Of(buf);
  let cache = null;
  try { cache = await store.readJsonRaw(PHOTO_CACHE_FILE); } catch { cache = null; }
  const cachedId = parseInt(photoCacheMem.get(hash) ?? cache?.[hash] ?? 0, 10) || 0;
  if (cachedId > 0) return { ok: 1, file_id: cachedId, content_hash: hash };
  const ext = /\.(png|webp|gif|jpe?g)(?:\?|$)/i.exec(url)?.[1]?.toLowerCase() || 'jpg';
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/jpeg';
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type: mime }), `product_${hash.slice(0, 12)}.${ext}`);
  fd.append('file_type', 'product.photo');
  const r = await bslReq(cn, tk, 'POST', 'files', fd, { multipart: true, timeoutSec: 60 });
  if (r.ok && r.body && (r.body.id ?? r.body.data?.id)) {
    const pid = parseInt(r.body.id ?? r.body.data.id, 10) || 0;
    if (pid > 0) {
      photoCacheMem.set(hash, pid);
      const next = isPlainObject(cache) ? cache : {};
      next[hash] = pid;
      await store.writeJson(PHOTO_CACHE_FILE, next).catch(() => {});
      return { ok: 1, file_id: pid, content_hash: hash };
    }
  }
  if (parseInt(r.code ?? 0, 10) === 429) return { ok: 0, error: bslErrText(r) || '429', error_code: 429 };
  return { ok: 0, error: bslErrText(r) || `HTTP ${r.code}`, error_code: parseInt(r.code ?? 0, 10) || 0 };
}

// ------------------------------------------------------------ product ops

/** Port of bslEditProduct() (global path with vendor-path fallback). */
export async function bslEditProduct(cn, tk, vid, pid, fields, opts = {}) {
  if (!pid || !isPlainObject(fields) || !Object.keys(fields).length) {
    return { ok: false, code: 0, error: 'ورودی ناقص' };
  }
  let r = await bslReq(cn, tk, 'PATCH', `products/${pid}`, fields, opts);
  if ([401, 403, 404, 422].includes(parseInt(r.code ?? 0, 10)) && vid > 0) {
    const r2 = await bslReq(cn, tk, 'PATCH', `vendors/${vid}/products/${pid}`, fields, opts);
    if (r2.ok || parseInt(r2.code ?? 0, 10) !== 404) r = r2;
  }
  return r;
}

/** Port of bslStatusStep() simplified: simple/full patch attempts. */
export async function bslStatusStep(cn, tk, vid, pid, newStatus, step = 'simple', opts = {}) {
  if (step === 'archive') {
    return bslReq(cn, tk, 'PATCH', `vendors/${vid}/products/${pid}`, { status: newStatus }, opts);
  }
  const r = await bslEditProduct(cn, tk, vid, pid, { status: newStatus }, opts);
  return r.ok ? { ...r, next: false } : { ...r, next: true };
}

/** Port of bslSetProductStatus(). */
export async function bslSetProductStatus(cn, tk, vid, pid, newStatus, opts = {}) {
  const steps = newStatus === 4184 ? ['simple', 'full', 'archive', 'disable', 'hide'] : ['simple', 'full'];
  const attempts = [];
  let last = null;
  for (const st of steps) {
    const r = await bslStatusStep(cn, tk, vid, pid, newStatus, st, opts);
    last = r;
    if (r.ok) return r;
    attempts.push(`${st}=${parseInt(r.code ?? 0, 10) || 0}`);
    if (!r.next) break;
  }
  if (!last) last = { ok: false, code: 0, body: null };
  last.attempts = attempts;
  return last;
}

/** Port of bslDeleteProduct() (DELETE with vendor fallback). */
export async function bslDeleteProduct(cn, tk, vid, pid, opts = {}) {
  if (!pid) return { ok: false, code: 0, error: 'شناسه نامعتبر' };
  let r = await bslReq(cn, tk, 'DELETE', `products/${pid}`, null, opts);
  if (!r.ok && [401, 403, 404, 422].includes(parseInt(r.code ?? 0, 10)) && vid > 0) {
    const r2 = await bslReq(cn, tk, 'DELETE', `vendors/${vid}/products/${pid}`, null, opts);
    if (r2.ok || parseInt(r2.code ?? 0, 10) !== 404) r = r2;
  }
  return r;
}

/** Port of bslArchiveSmart() simplified: archive via status 4184. */
export async function bslArchiveSmart(cn, tk, vid, pid, opts = {}) {
  return bslSetProductStatus(cn, tk, vid, pid, 4184, opts);
}

/** Port of productHashComputeBsl(). */
export function productHashComputeBsl(item) {
  return sha256Of([
    String(item?.id ?? item?.product_id ?? ''),
    String(item?.title ?? item?.name ?? ''),
    String(item?.price ?? ''),
    String(item?.stock ?? item?.stock_quantity ?? ''),
    String(item?.status ?? ''),
    String(item?.category_id ?? ''),
  ].join('|'));
}

function bslPlainDescription(item) {
  const parts = [];
  const short = normalizeText(stripTags(String(item.short_desc ?? item.shortDesc ?? '')));
  const long = normalizeText(stripTags(String(item.long_desc ?? item.longDesc ?? '')));
  const specs = normalizeText(stripTags(String(item.specs ?? '')));
  const vars = Array.isArray(item.variations) && item.variations.length
    ? `تنوع‌ها: ${item.variations.join('، ')}` : '';
  for (const p of [short, long, specs, vars]) if (p && !parts.includes(p)) parts.push(p);
  return parts.join('\n');
}

/**
 * Core of bslUpsertToShop(): find existing → PATCH price/stock/status/
 * photos; otherwise POST create. Returns {ok, id, created, error}.
 */
export async function bslUpsertToShop(store, cn, shop, item, opts = {}) {
  const tk = String(shop.token ?? '').trim();
  const vid = parseInt(shop.vendor_id ?? 0, 10) || 0;
  if (tk === '' || vid <= 0) return { ok: false, error: 'تنظیمات غرفه ناقص است' };
  const round = parseInt(cn?.basalam?.price_round ?? 0, 10) || 0;
  const priced = opts.profile
    ? bslShopPriceForProfile(opts.profile, String(item.price ?? ''), shop, round, cn)
    : bslShopPriceFor(extractPriceNum(item.price ?? item.final_price ?? ''), shop, round, cn);
  const priceToman = parseInt(priced.price ?? 0, 10) || 0;
  if (priceToman <= 0) return { ok: false, error: 'قیمت نامعتبر است' };
  const stock = effectiveStock(item, parseInt(opts.stock ?? shop.stock ?? cn?.basalam?.stock ?? 10, 10) || 10);
  const priceRial = priceToman * 10;
  const title = String(item.title ?? '').trim();
  if (title === '') return { ok: false, error: 'عنوان خالی است' };

  // photos (best effort)
  const photoIds = [];
  const imgUrls = [];
  const seenImg = new Set();
  for (const u of [item.image, ...(Array.isArray(item.images) ? item.images.map((x) => (typeof x === 'string' ? x : x?.src)) : [])]) {
    const s = String(u ?? '').trim();
    if (s !== '' && !seenImg.has(s)) { seenImg.add(s); imgUrls.push(s); }
  }
  for (const u of imgUrls.slice(0, 10)) {
    const up = await bslUpload(store, cn, tk, u);
    if (up.ok && up.file_id) photoIds.push(up.file_id);
    if (opts.stopCheck && await opts.stopCheck()) return { ok: false, error: 'stopped' };
  }

  const existing = await bslFindExisting(store, cn, tk, vid, title, String(item.key ?? ''));
  const existingId = isPlainObject(existing) ? (parseInt(existing.id ?? 0, 10) || 0) : 0;
  if (existingId > 0) {
    const patch = {
      primary_price: priceRial,
      stock,
      status: stock > 0 ? 2976 : 3790,
    };
    if (photoIds.length) { patch.photo = photoIds[0]; patch.photos = photoIds; }
    const catId = parseInt(opts.category_id ?? item.bsl_category_id ?? 0, 10) || 0;
    if (catId > 0) patch.category_id = catId;
    const r = await bslEditProduct(cn, tk, vid, existingId, patch, opts);
    if (r.ok) {
      await remoteMapStore(store, `bsl:${vid}`, String(item.key ?? ''), {
        id: existingId, title, updated_at: nowSec(),
      }).catch(() => {});
      return { ok: true, id: existingId, created: false, via: 'patch' };
    }
    return { ok: false, id: existingId, error: bslErrText(r) || `HTTP ${r.code}` };
  }

  const catId = parseInt(opts.category_id ?? item.bsl_category_id ?? shop.category_id ?? cn?.basalam?.category_id ?? 0, 10) || 0;
  const create = {
    title,
    description: bslPlainDescription(item),
    primary_price: priceRial,
    stock,
    is_wholesale: false,
    status: stock > 0 ? 2976 : 3790,
    preparation_days: parseInt(opts.preparation_days ?? shop.preparation_days ?? cn?.basalam?.preparation_days ?? 3, 10) || 0,
  };
  if (catId > 0) create.category_id = catId;
  if (photoIds.length) { create.photo = photoIds[0]; create.photos = photoIds; }
  const weight = parseInt(item.weight ?? shop.weight ?? 0, 10) || 0;
  if (weight > 0) create.weight = weight;
  const pkg = parseInt(item.package_weight ?? shop.package_weight ?? 0, 10) || 0;
  if (pkg > 0) create.package_weight = pkg;
  if (Array.isArray(item.variations) && item.variations.length && isPlainObject(item.variation_prices)) {
    create.variants = item.variations.map((v) => {
      const vp = extractPriceNum(item.variation_prices?.[v] ?? item.price ?? '');
      return { title: String(v), primary_price: vp > 0 ? vp * 10 * (priceToman > 0 ? 1 : 1) : priceRial, stock };
    });
  }
  let r = await bslReq(cn, tk, 'POST', `vendors/${vid}/products`, create, opts);
  if (!r.ok && [400, 404, 422].includes(parseInt(r.code ?? 0, 10))) {
    r = await bslReq(cn, tk, 'POST', 'products', { ...create, vendor_id: vid }, opts);
  }
  if (!r.ok) return { ok: false, error: bslErrText(r) || `HTTP ${r.code}` };
  const newId = parseInt(r.body?.data?.id ?? r.body?.id ?? 0, 10) || 0;
  if (newId > 0 && item.key) {
    await remoteMapStore(store, `bsl:${vid}`, String(item.key), {
      id: newId, title, updated_at: nowSec(),
    }).catch(() => {});
  }
  return { ok: true, id: newId, created: true, via: 'create' };
}

// ------------------------------------------------------------ orders

/** Port of bslFetchVendorParcels() (openapi path; v3 fallback omitted). */
export async function bslFetchVendorParcels(cn, tk, vid = 0, perPage = 20, extra = {}) {
  const token = String(tk ?? '').trim();
  if (token === '') return { ok: false, code: 0, error: 'توکن خالی است' };
  const per = Math.min(30, Math.max(1, perPage || 20));
  const qp = [`per_page=${per}`];
  if (!phpEmptyVal(extra.statuses)) {
    const st = Array.isArray(extra.statuses) ? extra.statuses.map((v) => parseInt(v, 10) || 0).filter(Boolean).join(',') : String(extra.statuses).trim();
    if (st !== '') qp.push(`statuses=${encodeURIComponent(st)}`);
  }
  if (extra.cursor) qp.push(`cursor=${encodeURIComponent(String(extra.cursor))}`);
  const r = await bslReqRead(cn, token, `vendor-parcels?${qp.join('&')}`);
  return r;
}

function phpEmptyVal(v) {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

export function bslParcelStatuses() {
  return [
    { value: 5017, title: 'در انتظار بررسی' }, { value: 3572, title: 'در انتظار ارسال' },
    { value: 3740, title: 'ارسال شده' }, { value: 4633, title: 'تحویل داده شده' },
    { value: 5075, title: 'لغو شده' }, { value: 3233, title: 'مرجوعی' },
    { value: 6440, title: 'مشکل‌دار' },
  ];
}
export function bslUnsentStatuses() { return [5017, 3572]; }
export function bslAllStatuses() { return bslParcelStatuses(); }

/** Simplified port of s4OrderMgrNormalizeBslFull(). */
export function s4OrderMgrNormalizeBslFull(raw, shopName = '', vid = 0, notesMap = {}) {
  if (!isPlainObject(raw)) return null;
  const statusObj = isPlainObject(raw.status) ? raw.status : {};
  const statusId = parseInt(raw.status_id ?? statusObj.value ?? statusObj.id ?? 0, 10) || 0;
  const customer = isPlainObject(raw.customer) ? raw.customer : (isPlainObject(raw.buyer) ? raw.buyer : {});
  const name = String(customer.name ?? customer.full_name ?? raw.customer_name ?? '').trim();
  const phone = String(customer.cellphone ?? customer.phone ?? customer.mobile ?? raw.phone ?? '').trim();
  const address = isPlainObject(raw.address) ? raw.address : {};
  const city = String(address.city ?? raw.city ?? '').trim();
  const itemsRaw = Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.products) ? raw.products : []);
  const items = itemsRaw.filter(isPlainObject).map((it) => ({
    title: String(it.title ?? it.name ?? it.product?.title ?? '').trim(),
    qty: parseInt(it.quantity ?? it.count ?? 1, 10) || 1,
    price: parseInt(it.price ?? it.total_price ?? it.product?.price ?? 0, 10) || 0,
    product_id: parseInt(it.product_id ?? it.product?.id ?? 0, 10) || 0,
  }));
  const totalRial = parseInt(raw.total_price ?? raw.total ?? raw.sum ?? 0, 10) || 0;
  const parcelId = parseInt(raw.id ?? raw.parcel_id ?? 0, 10) || 0;
  const orderId = parseInt(raw.order_id ?? raw.id ?? 0, 10) || 0;
  return {
    channel: 'bsl',
    parcel_id: parcelId,
    order_id: orderId,
    status_id: statusId,
    status_title: String(statusObj.title ?? statusObj.name ?? ''),
    customer: name,
    phone,
    city,
    address: String(address.full_address ?? address.address ?? raw.address_text ?? '').trim(),
    shop_name: shopName,
    vendor_id: vid,
    tracking_code: String(raw.tracking_code ?? raw.post_tracking_code ?? '').trim(),
    total: totalRial,
    total_toman: Math.round(totalRial / 10),
    items,
    created_at: String(raw.created_at ?? raw.createdAt ?? ''),
    note: String(notesMap?.[parcelId] ?? notesMap?.[`bsl:${parcelId}`] ?? ''),
  };
}

// ------------------------------------------------------------ chats

export function bslChatShops(cn) {
  return bslAllShops(cn).filter((s) => String(s.token ?? '').trim() !== '' && (parseInt(s.vendor_id ?? 0, 10) || 0) > 0);
}

function chatLastText(lm) {
  const cands = [lm?.content?.text, lm?.text];
  for (const c of cands) {
    if (typeof c === 'string' && c.trim() !== '') return c.trim();
  }
  return '';
}

/** Simplified port of bslNormalizeChat(). */
export function bslNormalizeChat(c, shop = {}) {
  const lm = isPlainObject(c?.last_message) ? c.last_message : {};
  let who = '';
  const ct = c?.contact;
  if (isPlainObject(ct)) {
    for (const k of ['name', 'title', 'username', 'hash_id']) {
      if (String(ct[k] ?? '').trim() !== '') { who = String(ct[k]).trim(); break; }
    }
  } else if (typeof ct === 'string') who = ct.trim();
  if (who === '') who = String(lm?.sender?.name ?? '').trim();
  if (who === '') who = 'مشتری';
  const txtRaw = chatLastText(lm);
  const product = isPlainObject(lm?.product) ? lm.product : (isPlainObject(c?.product) ? c.product : {});
  const prodTitle = String(product.title ?? product.name ?? '').trim();
  let txt = txtRaw;
  if (prodTitle !== '' && txt === '') txt = `🛍 ${prodTitle}`;
  else if (prodTitle !== '' && !txt.includes(prodTitle)) txt = `🛍 ${prodTitle} | ${txt}`;
  if (txt === '') txt = '—';
  const vid = parseInt(shop.vendor_id ?? 0, 10) || 0;
  const chatId = parseInt(c?.id ?? c?.chat_id ?? 0, 10) || 0;
  const payloadVid = parseInt(c?.vendor_id ?? c?.vendor?.id ?? c?.shop?.vendor_id ?? c?.shop?.id ?? 0, 10) || 0;
  return {
    chat_id: chatId,
    who,
    text: txt,
    text_raw: txtRaw,
    unseen: parseInt(c?.unseen_message_count ?? c?.unseen_count ?? c?.unseen ?? 0, 10) || 0,
    updated_at: String(c?.updated_at ?? c?.created_at ?? ''),
    vendor_id: payloadVid > 0 ? payloadVid : vid,
    shop_name: String(shop.shop_name ?? shop.name ?? ''),
    shop: vid,
    row_key: `${payloadVid > 0 ? payloadVid : vid}:${chatId}`,
    product: {
      id: parseInt(product.id ?? 0, 10) || 0,
      title: prodTitle,
      image: String(product.image ?? product.photo ?? '').trim(),
      url: String(product.url ?? '').trim(),
      price: parseInt(product.price ?? 0, 10) || 0,
    },
    has_product: prodTitle !== '',
  };
}

export async function bslChatsList(cn, { limit = 20, filter = 'all' } = {}) {
  const shops = bslChatShops(cn);
  if (!shops.length) return { ok: false, error: 'غرفهٔ باسلامی با توکن تنظیم نشده است' };
  const lim = Math.min(50, Math.max(5, parseInt(limit, 10) || 20));
  let ep = `chats?limit=${lim}&order_by=updated_at`;
  if (filter === 'unseen') ep += '&filters=unseen';
  const rows = [];
  const shopErrors = [];
  let shopsOk = 0;
  for (const shop of shops) {
    const r = await bslReqRead(cn, String(shop.token), ep);
    if (!r.ok) {
      shopErrors.push({
        vendor_id: parseInt(shop.vendor_id ?? 0, 10) || 0,
        shop_name: String(shop.shop_name ?? ''),
        error: bslErrText(r) || `HTTP ${r.code}`,
      });
      continue;
    }
    shopsOk++;
    const raw = r.body?.data?.chats ?? r.body?.data ?? [];
    if (Array.isArray(raw)) {
      for (const c of raw) {
        if (!isPlainObject(c)) continue;
        const n = bslNormalizeChat(c, shop);
        if (n.chat_id <= 0) continue;
        rows.push(n);
      }
    }
  }
  if (shopsOk === 0) {
    const msg = shopErrors.length
      ? shopErrors.map((e) => `${e.shop_name}: ${e.error}`).join(' | ')
      : 'دریافت گفتگوها ناموفق';
    return { ok: false, error: msg, shop_errors: shopErrors };
  }
  rows.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const unseen = rows.filter((x) => x.unseen > 0).length;
  return { ok: true, rows, total: rows.length, unseen, filter, shops_queried: shops.length, shops_ok: shopsOk, shop_errors: shopErrors };
}

export async function bslFetchChatMessages(cn, tk, chatId) {
  const r = await bslReqRead(cn, tk, `chats/${chatId}/messages`);
  if (!r.ok) return r;
  const data = r.body?.data?.messages ?? r.body?.data ?? r.body?.messages ?? [];
  const rows = (Array.isArray(data) ? data : []).filter(isPlainObject).map((m) => ({
    id: parseInt(m.id ?? 0, 10) || 0,
    text: chatLastText(m) || String(m.text ?? ''),
    sender_name: String(m.sender?.name ?? (m.is_mine || m.mine ? 'غرفه' : '')).trim(),
    is_mine: Boolean(m.is_mine || m.mine || m.sender?.is_vendor),
    created_at: String(m.created_at ?? ''),
    product: isPlainObject(m.product) ? {
      id: parseInt(m.product.id ?? 0, 10) || 0,
      title: String(m.product.title ?? m.product.name ?? '').trim(),
      image: String(m.product.image ?? ''),
      url: String(m.product.url ?? ''),
      price: parseInt(m.product.price ?? 0, 10) || 0,
    } : null,
  }));
  return { ok: true, body: r.body, rows };
}

export async function bslSendChatMessage(cn, tk, chatId, text) {
  return bslReq(cn, tk, 'POST', `chats/${chatId}/messages`, { text: String(text ?? '') });
}

// ------------------------------------------------------------ best sellers

const BBS_DEFAULTS = {
  enabled: false, interval_sec: 3600, pages: 5, target: 'sales',
  detail_mode: 'two_stage', with_detail: true,
};

export async function bbsLoadState(store) {
  const d = await store.readJsonRaw(BBS_STATE_FILE);
  return isPlainObject(d) ? d : {};
}

export async function bbsSaveState(store, state) {
  await store.writeJson(BBS_STATE_FILE, state);
}

export async function bbsProfileConfig(store) {
  const key = basalamBestSellersProfileKey();
  const profiles = await store.loadProfiles();
  const prof = isPlainObject(profiles[key]) ? profiles[key] : {};
  const syncCfg = isPlainObject(prof.syncConfig) ? prof.syncConfig : {};
  return {
    ...BBS_DEFAULTS,
    enabled: syncCfg.enabled !== undefined ? Boolean(syncCfg.enabled) : Boolean(prof.enabled ?? false),
    interval_sec: parseInt(syncCfg.interval ?? BBS_DEFAULTS.interval_sec, 10) || BBS_DEFAULTS.interval_sec,
    pages: Math.max(0, parseInt(prof.pages ?? BBS_DEFAULTS.pages, 10) || 0),
    target: String(prof.target ?? BBS_DEFAULTS.target),
    detail_mode: String(prof.detailExtractMode ?? BBS_DEFAULTS.detail_mode),
    with_detail: prof.backendExtractWithDetail !== undefined ? Boolean(prof.backendExtractWithDetail) : BBS_DEFAULTS.with_detail,
    profile_key: key,
  };
}

/** Seed/ensure the managed best-sellers profile (unless tombstoned). */
export async function bbsEnsureManagedProfile(store) {
  const key = basalamBestSellersProfileKey();
  if (await store.isProfileDeleted(key)) return null;
  const profiles = await store.loadProfiles();
  if (isPlainObject(profiles[key])) return profiles[key];
  const now = nowSec();
  const profile = {
    name: 'پرفروش‌ترین‌های باسلام',
    url: basalamBestSellersProfileUrl(),
    source: 'basalam_best_sellers',
    best_sellers_managed: true,
    pages: 5,
    pagType: 'query_page',
    pagVal: '',
    extractionEngine: 'basalam_api',
    selectors: {},
    detailSelectors: {},
    detailExtractMode: 'two_stage',
    backendExtractWithDetail: true,
    priceMode: 'none',
    priceVal: 0,
    roundPrice: '0',
    minPrice: 10000,
    iframeHeight: 600,
    products: [],
    productsOrder: [],
    syncConfig: { enabled: false, interval: 3600 },
    createdAt: now,
    updatedAt: now,
    settingsUpdatedAt: now,
  };
  await store.withProfilesWriteLock( async () => {
    const all = await store.loadProfiles();
    if (!isPlainObject(all[key]) && !(await store.isProfileDeleted(key))) {
      all[key] = profile;
      await store.saveProfilesGuarded(all, { allowDelete: true });
    }
  });
  const after = await store.loadProfiles();
  return isPlainObject(after[key]) ? after[key] : profile;
}

function bbsMapSearchRow(row) {
  if (!isPlainObject(row)) return null;
  const id = parseInt(row.id ?? row.product_id ?? 0, 10) || 0;
  if (id <= 0) return null;
  if (Object.prototype.hasOwnProperty.call(row, 'IsAvailable') && row.IsAvailable === false) return null;
  let stock = row.stock ?? row.inventory ?? null;
  if (isPlainObject(stock)) stock = stock.quantity ?? stock.value ?? null;
  if (stock !== null && stock !== undefined && (parseInt(stock, 10) || 0) <= 0) return null;
  let status = row.status ?? row.status_id ?? 2976;
  if (isPlainObject(status)) status = status.id ?? 2976;
  status = parseInt(status, 10) || 2976;
  if (![2976, 1].includes(status)) return null;
  const title = String(row.title ?? row.name ?? '').trim();
  if (title === '') return null;
  const rial = parseInt(row.price ?? row.primary_price ?? row.price_rial ?? 0, 10) || 0;
  const image = String(row.photo?.url ?? row.primary_photo?.url ?? row.image ?? row.photo_url ?? '').trim();
  const images = [];
  if (Array.isArray(row.photos)) {
    for (const ph of row.photos) {
      const u = typeof ph === 'string' ? ph : (ph?.url ?? ph?.src ?? '');
      if (u) images.push(String(u));
    }
  }
  if (image !== '' && !images.includes(image)) images.unshift(image);
  const cat = isPlainObject(row.category) ? row.category : {};
  return {
    key: `basalam:${id}`,
    title,
    price: String(rial),
    price_toman: rial > 0 ? Math.round(rial / 10) : 0,
    link: `https://basalam.com/product/${id}`,
    image,
    images: images.slice(0, 10),
    sku: String(row.sku ?? ''),
    category: String(cat.title ?? cat.name ?? '').trim(),
    basalam_product_id: id,
    source: 'basalam_best_sellers',
    sales: parseInt(row.sales_count ?? row.sold_count ?? row.sales ?? 0, 10) || 0,
    stock: stock === null || stock === undefined ? '' : String(stock),
  };
}

async function bbsSearchPage(offset, size, partition = {}) {
  const url = new URL('https://services.basalam.com/web/v1/search/product/search');
  url.searchParams.set('sort', 'sales');
  url.searchParams.set('from', String(offset));
  url.searchParams.set('size', String(size));
  if (partition.category_id > 0) url.searchParams.set('filters.categories', String(partition.category_id));
  if (partition.min_price > 0) url.searchParams.set('filters.minPrice', String(partition.min_price));
  if (partition.max_price > 0) url.searchParams.set('filters.maxPrice', String(partition.max_price));
  if (partition.keyword) url.searchParams.set('q', partition.keyword);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json', 'Accept-Language': 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7', 'User-Agent': CHROME_UA } });
    const raw = await res.text();
    let body = null;
    try { body = JSON.parse(raw); } catch { body = null; }
    return { ok: res.ok, code: res.status, body, error: res.ok ? '' : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, code: 0, body: null, error: String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

function bbsRowsOf(body) {
  if (!isPlainObject(body)) return [];
  const arr = body.products ?? body.data?.products ?? body.data ?? [];
  return Array.isArray(arr) ? arr : [];
}

export async function bbsMergeProducts(store, mapped) {
  const key = basalamBestSellersProfileKey();
  let saved = 0;
  let catalogCount = 0;
  await store.withProfilesWriteLock( async () => {
    const profiles = await store.loadProfiles();
    const prof = isPlainObject(profiles[key]) ? profiles[key] : null;
    if (!prof) return;
    const current = new Map();
    const order = [];
    const raw = Array.isArray(prof.products) ? prof.products : [];
    for (const entry of raw) {
      if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'string') {
        current.set(entry[0], entry[1]);
        order.push(entry[0]);
      }
    }
    for (const p of mapped) {
      if (!p?.key) continue;
      if (!current.has(p.key)) order.push(p.key);
      const prev = current.get(p.key);
      current.set(p.key, prev ? { ...prev, ...p } : p);
      saved++;
    }
    prof.products = order.map((k) => [k, current.get(k)]);
    prof.productsOrder = order;
    prof.updatedAt = nowSec();
    profiles[key] = prof;
    await store.saveProfilesGuarded(profiles, { allowDelete: true });
    catalogCount = order.length;
  });
  return { ok: true, saved_count: saved, catalog_count: catalogCount };
}

/**
 * Full collector run for the managed profile (used by runExtract).
 * v10.803: resumable sweep like the PHP engine — starts from the
 * persisted offset/partition, merges page-by-page, retries failed
 * pages with backoff, and advances global -> categories -> price
 * bands when a partition window exhausts (previously it restarted
 * at offset 0 every run and broke on the first failed page, so the
 * catalog never grew past the first few pages). maxPages: explicit
 * page budget per run; 0 = auto (up to 400 pages per run).
 */
// ------------------------------------------------------------ v10.803
// Partition sweep (port of the PHP tick's partition/price-band
// machine): global window -> per-category windows -> Rial price
// bands (mid-split when a band still caps). Global bands are only
// used as a fallback when no categories are known yet (PHP parity).
const BBS_PRICE_BANDS = [
  [1, 500000], [500001, 1000000], [1000001, 2000000], [2000001, 3500000],
  [3500001, 5000000], [5000001, 8000000], [8000001, 15000000],
  [15000001, 30000000], [30000001, 80000000], [80000001, 250000000],
  [250000001, 0],
];

function bbsNormPartition(p) {
  const o = isPlainObject(p) ? p : {};
  return {
    category_id: Math.max(0, parseInt(o.category_id ?? 0, 10) || 0),
    keyword: String(o.keyword ?? ''),
    min_price: Math.max(0, parseInt(o.min_price ?? 0, 10) || 0),
    max_price: Math.max(0, parseInt(o.max_price ?? 0, 10) || 0),
  };
}

function bbsRowCategoryId(row) {
  const c = isPlainObject(row?.category) ? row.category : null;
  const id = parseInt(c?.id ?? row?.category_id ?? row?.cat_id ?? 0, 10) || 0;
  return id > 0 ? id : 0;
}

function bbsCollectCategories(state, rows) {
  if (!Array.isArray(state.partition_categories)) state.partition_categories = [];
  for (const row of rows) {
    const cid = bbsRowCategoryId(row);
    if (cid > 0 && !state.partition_categories.includes(cid)) state.partition_categories.push(cid);
  }
}

/**
 * Advance to the next partition after the current window exhausted.
 * `capped` = the 10k window cut us off (more items exist beyond).
 * Returns 'next' (state.partition/offset updated) or 'done' (full
 * cycle finished; state rewound to the global partition).
 */
function bbsAdvancePartition(state, capped) {
  if (!Array.isArray(state.partition_categories)) state.partition_categories = [];
  if (!Array.isArray(state.price_subqueue)) state.price_subqueue = [];
  const cur = bbsNormPartition(state.partition);
  const hasBand = cur.min_price > 0 || cur.max_price > 0;
  if (capped && !hasBand && (cur.category_id > 0 || state.partition_categories.length === 0)) {
    for (const [lo, hi] of BBS_PRICE_BANDS) {
      state.price_subqueue.push({
        category_id: cur.category_id, keyword: cur.keyword, min_price: lo, max_price: hi,
      });
    }
  } else if (capped && hasBand && cur.max_price > cur.min_price && (cur.max_price - cur.min_price) >= 1000) {
    const mid = Math.floor((cur.min_price + cur.max_price) / 2);
    state.price_subqueue.unshift({
      category_id: cur.category_id, keyword: cur.keyword, min_price: mid + 1, max_price: cur.max_price,
    });
    state.price_subqueue.unshift({
      category_id: cur.category_id, keyword: cur.keyword, min_price: cur.min_price, max_price: mid,
    });
  }
  if (state.price_subqueue.length) {
    state.partition = bbsNormPartition(state.price_subqueue.shift());
    state.offset = 0;
    return 'next';
  }
  const pi = parseInt(state.partition_index ?? -1, 10);
  let idx = Number.isFinite(pi) ? pi : -1;
  idx++;
  if (idx < state.partition_categories.length) {
    state.partition_index = idx;
    state.partition = {
      category_id: state.partition_categories[idx], keyword: '', min_price: 0, max_price: 0,
    };
    state.offset = 0;
    return 'next';
  }
  state.partition_index = -1;
  state.partition = bbsNormPartition(null);
  state.price_subqueue = [];
  state.offset = 0;
  return 'done';
}

export async function bbsExtract(store, cn, profile, { maxPages = 5, log = null } = {}) {
  const size = 50;
  const autoMode = !(maxPages > 0);
  const pageCap = autoMode ? 400 : Math.max(1, maxPages);
  const customDelays = Array.isArray(cn?.bbs_retry_delays_ms) && cn.bbs_retry_delays_ms.length > 0;
  const retryDelays = customDelays ? cn.bbs_retry_delays_ms : [1500, 3000, 6000];
  const products = {};
  const seenIds = new Set();
  let pages = 0;
  const state = await bbsLoadState(store);
  state.partition = bbsNormPartition(state.partition);
  if (!Array.isArray(state.partition_categories)) state.partition_categories = [];
  if (!Array.isArray(state.price_subqueue)) state.price_subqueue = [];
  if (!Number.isFinite(parseInt(state.partition_index ?? -1, 10))) state.partition_index = -1;
  let offset = Math.max(0, parseInt(state.offset ?? 0, 10) || 0);
  const saveState = async () => { try { await bbsSaveState(store, state); } catch { /* ignore */ } };
  for (let page = 0; page < pageCap; page++) {
    if (offset >= 10000) offset = Math.max(0, 10000 - size);
    if (offset + size > 10000) offset = Math.max(0, 10000 - size);
    let r = null;
    let attempt = 0;
    for (;;) {
      r = await bbsSearchPage(offset, size, state.partition);
      const retryable = !r.ok && (r.code === 429 || r.code === 0 || r.code >= 500);
      if (!retryable || attempt >= retryDelays.length) break;
      const base = parseInt(retryDelays[Math.min(attempt, retryDelays.length - 1)], 10) || 0;
      const wait = r.code === 429 ? (customDelays ? base * 2 : Math.max(base * 2, 3000)) : base;
      if (log) log(`⏳ صفحهٔ پرفروش‌ها از offset ${offset} با HTTP ${r.code} رد شد — ${Math.round(wait / 100) / 10}ث صبر و تلاش مجدد`);
      if (wait > 0) await sleep(wait);
      attempt++;
    }
    if (!r.ok) {
      state.offset = offset;
      state.last_error = r.error || 'خطای دریافت پرفروش‌ها';
      await saveState();
      if (pages === 0) return { ok: false, error: state.last_error, products: {} };
      break;
    }
    const rows = bbsRowsOf(r.body);
    bbsCollectCategories(state, rows);
    const mappedPage = [];
    let fresh = 0;
    for (const row of rows) {
      const mapped = bbsMapSearchRow(row);
      if (!mapped || seenIds.has(mapped.basalam_product_id)) continue;
      seenIds.add(mapped.basalam_product_id);
      products[mapped.key] = mapped;
      mappedPage.push(mapped);
      fresh++;
    }
    if (mappedPage.length) {
      try { await bbsMergeProducts(store, mappedPage); } catch { /* caller merge is the backstop */ }
    }
    pages++;
    if (log) log(`📄 صفحهٔ پرفروش‌ها ${page + 1}: +${fresh} محصول (کل: ${Object.keys(products).length})`);
    offset += rows.length;
    const total = parseInt(r.body?.meta?.count ?? r.body?.count ?? 0, 10) || 0;
    const exhausted = !rows.length || (total > 0 && offset >= total) || offset >= 9999;
    state.offset = offset;
    state.last_error = '';
    if (exhausted) {
      const capped = total >= 9999 || offset >= 9999;
      const adv = bbsAdvancePartition(state, capped);
      state.offset = 0;
      offset = 0;
      await saveState();
      if (adv === 'done') break;
      continue;
    }
    await saveState();
    if (page + 1 < pageCap) await sleep(250);
  }
  state.offset = offset;
  await saveState();
  return { ok: true, products, pages };
}

/**
 * One bounded tick of the periodic collector (verify 1 + discover 1
 * page), mirroring s4BasalamBestSellersTick's cadence without the
 * partition/price-band splitting state machine.
 */
export async function bbsTick(store, cn, source = 'cron', force = false) {
  const cfg = await bbsProfileConfig(store);
  if (await store.isProfileDeleted(cfg.profile_key)) {
    return { ok: true, skipped: 'profile_deleted', profile_key: cfg.profile_key };
  }
  await bbsEnsureManagedProfile(store);
  const state = await bbsLoadState(store);
  const now = nowSec();
  if (!cfg.enabled && !force) return { ok: true, skipped: 'profile_sync_disabled', profile_key: cfg.profile_key };
  if (state.backoff_until && now < state.backoff_until) {
    return { ok: true, skipped: 'backoff', retry_at: state.backoff_until };
  }
  if (!force && state.next_run_at && now < state.next_run_at) {
    return { ok: true, skipped: 'profile_interval', retry_at: state.next_run_at, interval_sec: cfg.interval_sec };
  }
  state.last_run_at = now;
  state.next_run_at = cfg.interval_sec > 0 ? now + cfg.interval_sec : now;
  state.enabled = cfg.enabled;
  state.profile_pages = cfg.pages;
  state.profile_with_detail = cfg.with_detail;

  // verify one queued product (exact sales)
  const queue = Array.isArray(state.verify_queue) ? state.verify_queue : [];
  let verification = { skipped: 'queue_empty' };
  if (queue.length) {
    const row = queue.shift();
    const id = parseInt(row.id ?? row.product_id ?? 0, 10) || 0;
    if (id > 0) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      try {
        const res = await fetch(`https://services.basalam.com/web/v1/order-processing/orders-calculate-stats?product_id=${id}&resource_count=number-of-sales-per-product`, { signal: ctrl.signal, headers: { Accept: 'application/json', 'Accept-Language': 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7', 'User-Agent': CHROME_UA } });
        const body = await res.json().catch(() => null);
        const exact = parseInt(body?.data ?? body?.count ?? body?.sales ?? NaN, 10);
        if (res.ok && Number.isFinite(exact)) {
          const mapped = { key: `basalam:${id}`, basalam_product_id: id, sales: exact, source: 'basalam_best_sellers' };
          await bbsMergeProducts(store, [mapped]);
          state.products_verified = (parseInt(state.products_verified ?? 0, 10) || 0) + 1;
          verification = { product_id: id, exact_sales: exact };
        } else if (res.status === 429) {
          state.backoff_until = now + 300;
          queue.unshift(row);
        }
      } catch { /* keep going */ } finally { clearTimeout(timer); }
    }
  }
  state.verify_queue = queue;

  // discover one page
  const size = Math.max(1, Math.min(50, parseInt(state.page_size ?? 50, 10) || 50));
  let offset = Math.max(0, parseInt(state.offset ?? 0, 10) || 0);
  if (offset >= 10000) offset = Math.max(0, 10000 - size);
  if (offset + size > 10000) offset = Math.max(0, 10000 - size);
  state.partition = bbsNormPartition(state.partition);
  if (!Array.isArray(state.partition_categories)) state.partition_categories = [];
  if (!Array.isArray(state.price_subqueue)) state.price_subqueue = [];
  if (!Number.isFinite(parseInt(state.partition_index ?? -1, 10))) state.partition_index = -1;
  const r = await bbsSearchPage(offset, size, state.partition);
  if (!r.ok) {
    if (r.code === 429) state.backoff_until = now + 300;
    state.last_error = r.error || 'Best-seller discovery failed';
    await bbsSaveState(store, state);
    return { ok: false, code: r.code, error: state.last_error };
  }
  state.backoff_until = 0;
  const rows = bbsRowsOf(r.body);
  const fresh = [];
  const mapped = [];
  if (!Array.isArray(state.partition_categories)) state.partition_categories = [];
  const known = isPlainObject(state.known_ids) ? state.known_ids : {};
  let newThisPage = 0;
  for (const row of rows) {
    const m = bbsMapSearchRow(row);
    if (!m) continue;
    fresh.push(row);
    mapped.push(m);
    if (!known[String(m.basalam_product_id)]) newThisPage++;
    known[String(m.basalam_product_id)] = now;
    { const cid = bbsRowCategoryId(row); if (cid > 0 && !state.partition_categories.includes(cid)) state.partition_categories.push(cid); }
  }
  state.known_ids = known;
  if (mapped.length) {
    const merge = await bbsMergeProducts(store, mapped);
    state.saved_count = merge.saved_count;
    state.catalog_count = merge.catalog_count;
  }
  const pending = new Map();
  for (const row of [...queue, ...fresh]) {
    const pid = parseInt(row.id ?? row.product_id ?? 0, 10) || 0;
    if (pid > 0 && !pending.has(pid)) pending.set(pid, row);
  }
  state.verify_queue = [...pending.values()];
  state.pages_scanned = (parseInt(state.pages_scanned ?? 0, 10) || 0) + 1;
  state.products_discovered = (parseInt(state.products_discovered ?? 0, 10) || 0) + newThisPage;
  state.offset = offset + rows.length;
  const total = parseInt(r.body?.meta?.count ?? r.body?.count ?? 0, 10) || 0;
  state.reported_total = total;
  // v10.803: advance through partitions (global -> categories ->
  // price bands) like PHP instead of rewinding to offset 0 forever.
  if (!rows.length || (total > 0 && state.offset >= total) || state.offset >= 9999) {
    const capped = total >= 9999 || state.offset >= 9999;
    bbsAdvancePartition(state, capped);
    state.offset = 0;
  }
  state.last_error = '';
  state.last_action = `discovered ${mapped.length} products at offset ${offset}`;
  await bbsSaveState(store, state);
  return {
    ok: true, source, verification,
    rows: mapped.length, offset: state.offset, reported_total: total,
    verify_pending: state.verify_queue.length,
    saved_count: state.saved_count ?? 0, catalog_count: state.catalog_count ?? 0,
  };
}

export async function bbsStatus(store) {
  const state = await bbsLoadState(store);
  const cfg = await bbsProfileConfig(store);
  return {
    ok: true,
    enabled: cfg.enabled,
    interval_sec: cfg.interval_sec,
    profile_key: cfg.profile_key,
    last_run_at: parseInt(state.last_run_at ?? 0, 10) || 0,
    next_run_at: parseInt(state.next_run_at ?? 0, 10) || 0,
    backoff_until: parseInt(state.backoff_until ?? 0, 10) || 0,
    pages_scanned: parseInt(state.pages_scanned ?? 0, 10) || 0,
    products_discovered: parseInt(state.products_discovered ?? 0, 10) || 0,
    products_verified: parseInt(state.products_verified ?? 0, 10) || 0,
    catalog_count: parseInt(state.catalog_count ?? 0, 10) || 0,
    saved_count: parseInt(state.saved_count ?? 0, 10) || 0,
    verify_pending: Array.isArray(state.verify_queue) ? state.verify_queue.length : 0,
    offset: parseInt(state.offset ?? 0, 10) || 0,
    partition: isPlainObject(state.partition) ? state.partition : {},
    partition_categories: Array.isArray(state.partition_categories) ? state.partition_categories.length : 0,
    partition_index: (Number.isFinite(parseInt(state.partition_index ?? -1, 10)) ? parseInt(state.partition_index ?? -1, 10) : -1),
    reported_total: parseInt(state.reported_total ?? 0, 10) || 0,
    last_error: String(state.last_error ?? ''),
    last_action: String(state.last_action ?? ''),
  };
}

export { PRODUCT_HASH_FILE };
export async function readProductHash(store) {
  const d = await store.readJsonRaw(PRODUCT_HASH_FILE);
  const out = isPlainObject(d) ? d : { bsl: {}, woo: {} };
  if (!isPlainObject(out.bsl)) out.bsl = {};
  if (!isPlainObject(out.woo)) out.woo = {};
  return out;
}
export async function writeProductHash(store, data) {
  await store.writeJson(PRODUCT_HASH_FILE, data);
}
