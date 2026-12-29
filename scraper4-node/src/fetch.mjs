// Fetchers — ports of fetch_html (direct mode), fetch_html_smart,
// fetch_html_for_engine, the browser-render client
// (fetch_html_render against the configured renderer service),
// fetch_html_jina_reader, fetch_html_digikala_api and
// fetch_html_basalam_api.
//
// Deferred on purpose (later stages): the srcNet alternative transports
// (DoH/manual-DNS/proxy/cloud-worker). The Snappshop apix API fetcher
// (v10.793) sits below next to the Digikala/Basalam fast-paths.
// Direct fetching is always attempted, which matches the PHP default
// when no fallback transport is configured.

import https from 'node:https';
import { md5hex } from './compat/productKey.mjs';
import { normalizeText } from './compat/text.mjs';
import { makeAbsoluteUrl } from './compat/urls.mjs';
import {
  extractionEngineLabel, extractionEngineRenderDriver, extractionEngineUsesRender,
  normalizeExtractionEngine,
} from './engines.mjs';
import {
  isBasalamUrl, isDigikalaUrl, isSnappshopUrl, s4JinaProductsFromReaderText,
  s4JinaSyntheticHtml, s4JinaUnwrapTargetUrl,
} from './parsers.mjs';

export function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, Math.max(0, ms)));
}

export const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function decodeBody(buffer, contentType) {
  const buf = Buffer.from(buffer);
  const m = /charset=([^;]+)/i.exec(String(contentType ?? ''));
  const labels = [];
  if (m) labels.push(m[1].trim().replace(/["']/g, ''));
  labels.push('utf-8');
  for (const label of labels) {
    try {
      return new TextDecoder(label).decode(buf);
    } catch { /* try next */ }
  }
  return buf.toString('utf8');
}

/** Low-level text fetch returning PHP fetch_html-shaped fields. */
export async function httpText(url, { timeoutSec = 25, headers = {}, method = 'GET', body = null } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1000, timeoutSec * 1000));
  try {
    const res = await fetch(url, {
      method,
      headers: {
        'User-Agent': CHROME_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7',
        ...headers,
      },
      body,
      redirect: 'follow',
      signal: ctrl.signal,
    });
    const buf = await res.arrayBuffer();
    const text = decodeBody(buf, res.headers.get('content-type'));
    return { ok: res.status >= 200 && res.status < 400, code: res.status, url: res.url || url, text, error: '' };
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    return {
      ok: false, code: 0, url, text: '',
      error: aborted ? `timeout after ${timeoutSec}s` : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Direct fetch_html equivalent (before the marketplace fast-paths). */
export async function fetchHtmlDirect(url, timeoutSec = 25) {
  const r = await httpText(url, { timeoutSec });
  if (!r.ok && r.code === 0) {
    return { ok: false, error: r.error, code: 0, url, html: '', mode: 'direct' };
  }
  if (!r.ok) {
    return { ok: false, error: r.error || `HTTP ${r.code}`, code: r.code, url: r.url || url, html: r.text || '', mode: 'direct' };
  }
  return { ok: true, error: '', code: r.code || 200, url: r.url || url, html: r.text || '', mode: 'direct' };
}

// ------------------------------------------------------------ digikala

export function digikalaCleanImageUrl(img) {
  let value = String(img ?? '').trim();
  if (value === '') return '';
  if (value.startsWith('//')) value = 'https:' + value;
  if (value.toLowerCase().includes('dkstatics') && value.includes('?')) {
    const base = value.split('?')[0];
    if (/\.(?:jpe?g|png|webp)$/i.test(base)) return base;
  }
  return value;
}

export function digikalaParseTargetRoute(url) {
  const target = s4JinaUnwrapTargetUrl(url);
  let parsed = null;
  try { parsed = new URL(target); } catch { parsed = null; }
  if (!parsed || !parsed.hostname) return { ok: false, url: target };
  if (!isDigikalaUrl(target)) return { ok: false, url: target };
  const path = '/' + parsed.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
  const q = {};
  for (const [k, v] of parsed.searchParams.entries()) q[k] = v;
  const page = Math.max(1, parseInt(q.page ?? 1, 10) || 1);
  const passKeys = ['q', 'sort', 'has_selling_stock', 'has_ready_to_ship', 'brands', 'price', 'seller_types', 'only_original', 'camCode'];
  const filters = {};
  for (const pk of passKeys) {
    if (q[pk] !== undefined && q[pk] !== '') filters[pk] = q[pk];
  }
  let m;
  if ((m = /^\/product\/dkp-(\d+)(?:\/|$)/i.exec(path))) {
    return { ok: true, kind: 'product', product_id: m[1], page: 1, filters: {}, url: target };
  }
  if ((m = /^\/search\/category-([^/?#]+)\/([^/?#]+)(?:\/|$)/i.exec(path))) {
    return { ok: true, kind: 'category_brand', category_slug: decodeURIComponent(m[1]), brand_slug: decodeURIComponent(m[2]), page, filters, url: target };
  }
  if ((m = /^\/search\/category-([^/?#]+)(?:\/|$)/i.exec(path))) {
    return { ok: true, kind: 'category', category_slug: decodeURIComponent(m[1]), page, filters, url: target };
  }
  if ((m = /^\/main\/([^/?#]+)(?:\/|$)/i.exec(path))) {
    return { ok: true, kind: 'category', category_slug: decodeURIComponent(m[1]), page, filters, url: target };
  }
  if ((m = /^\/brand(?:-landing)?\/([^/?#]+)(?:\/|$)/i.exec(path))) {
    return { ok: true, kind: 'brand', brand_slug: decodeURIComponent(m[1]), page, filters, url: target };
  }
  if ((m = /^\/seller\/([^/?#]+)(?:\/|$)/i.exec(path))) {
    return { ok: true, kind: 'seller', seller_code: decodeURIComponent(m[1]), page, filters, url: target };
  }
  if (/^\/incredible-offers(?:\/|$)/i.test(path)) {
    return { ok: true, kind: 'incredible', page, filters, url: target };
  }
  if (/^\/promotion-center(?:\/|$)/i.test(path)) {
    return { ok: true, kind: 'promotion', page, filters, url: target };
  }
  if ((m = /^\/search\/([^/?#]+)(?:\/|$)/i.exec(path))) {
    return { ok: true, kind: 'category_or_search', category_slug: decodeURIComponent(m[1]), page, filters, url: target };
  }
  if (/^\/search\/?$/i.test(path) || filters.q) {
    return { ok: true, kind: 'search', page, filters, url: target };
  }
  return { ok: false, url: target };
}

export function digikalaBuildApiEndpoint(route) {
  const kind = String(route.kind ?? '');
  if (kind === 'product') {
    return 'v2/product/' + encodeURIComponent(String(route.product_id ?? '')) + '/';
  }
  const params = { ...(route.filters || {}) };
  params.page = Math.max(1, parseInt(route.page ?? 1, 10) || 1);
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((vv) => qs.append(k, String(vv)));
    else qs.set(k, String(v));
  }
  const suffix = '?' + qs.toString();
  if (kind === 'category') return `v1/categories/${encodeURIComponent(String(route.category_slug ?? ''))}/search/${suffix}`;
  if (kind === 'category_brand') return `v1/categories/${encodeURIComponent(String(route.category_slug ?? ''))}/brands/${encodeURIComponent(String(route.brand_slug ?? ''))}/search/${suffix}`;
  if (kind === 'category_or_search') return `v1/categories/${encodeURIComponent(String(route.category_slug ?? ''))}/search/${suffix}`;
  if (kind === 'brand') return `v1/brands/${encodeURIComponent(String(route.brand_slug ?? ''))}/${suffix}`;
  if (kind === 'seller') return `v1/sellers/${encodeURIComponent(String(route.seller_code ?? ''))}/${suffix}`;
  if (kind === 'incredible') return `v1/incredible-offers/products/${suffix}`;
  if (kind === 'promotion') return `v1/promotion-center/products/${suffix}`;
  return `v1/search/${suffix}`;
}

let _dkLastReqAt = 0;
export async function digikalaApiHttpRequest(endpoint, timeoutSec = 25) {
  const now = Date.now();
  const wait = 120 - (now - _dkLastReqAt);
  if (_dkLastReqAt > 0 && wait > 5 && wait <= 500) await sleep(wait);
  _dkLastReqAt = Date.now();
  const apiUrl = 'https://api.digikala.com/' + String(endpoint).replace(/^\/+/, '');
  const timeout = Math.max(8, Math.min(40, timeoutSec));
  const r = await httpText(apiUrl, {
    timeoutSec: timeout,
    headers: {
      Accept: 'application/json, text/plain, */*',
      Origin: 'https://www.digikala.com',
      Referer: 'https://www.digikala.com/',
      'X-Web-Client': 'desktop',
    },
  });
  let decoded = null;
  try { decoded = r.text ? JSON.parse(r.text) : null; } catch { decoded = null; }
  if (r.ok && decoded && typeof decoded === 'object') {
    const apiSt = Object.prototype.hasOwnProperty.call(decoded, 'status') ? parseInt(decoded.status, 10) : 200;
    if (apiSt >= 200 && apiSt < 400) {
      return { ok: true, code: r.code, api_status: apiSt, via: 'direct', api_url: apiUrl, data: decoded, error: '' };
    }
    if (apiSt === 404) {
      return { ok: false, code: 404, api_status: 404, via: 'direct', api_url: apiUrl, data: decoded, error: 'Digikala API 404' };
    }
  }
  return { ok: false, code: r.code || 0, via: 'digikala-api', api_url: apiUrl, data: null, error: r.error || `HTTP ${r.code || 0}` };
}

function fmtToman(n) {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Port of digikalaProductsFromApiPayload(). Returns {products, meta}. */
export function digikalaProductsFromApiPayload(payload, baseUrl, reqPage = 1) {
  const data = (payload && typeof payload.data === 'object' && payload.data !== null) ? payload.data : (payload || {});
  const pager = (data.pager && typeof data.pager === 'object') ? data.pager : {};
  const curPage = parseInt(pager.current_page ?? reqPage, 10) || 0;
  const totPages = parseInt(pager.total_pages ?? 0, 10) || 0;
  const meta = {
    current_page: curPage > 0 ? curPage : reqPage,
    total_pages: totPages,
    total_items: parseInt(pager.total_items ?? 0, 10) || 0,
    exceeded_total_pages: false,
    raw_rows_count: 0,
    all_rows_out_of_stock: false,
  };
  let rows = [];
  if (Array.isArray(data.products)) rows = data.products;
  else if (Array.isArray(data.widgets)) {
    for (const w of data.widgets) {
      if (w && w.data && Array.isArray(w.data.products)) rows.push(...w.data.products);
    }
  }
  if (totPages > 0 && reqPage > totPages) {
    meta.exceeded_total_pages = true;
    return { products: {}, meta };
  }
  // productKey is needed for dedup; import lazily via the parsers' addProduct
  // behaviour is identical: key = productKey(p).
  const products = {};
  let rawRowsCount = 0;
  let marketableRowsCount = 0;
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const id = parseInt(item.id ?? 0, 10) || 0;
    const title = normalizeText(String(item.title_fa ?? item.title_en ?? ''));
    if (title === '' && id <= 0) continue;
    let uri = '';
    if (item.url && typeof item.url === 'object') uri = String(item.url.uri ?? '').trim();
    else if (typeof item.url === 'string') uri = item.url.trim();
    const link = uri !== ''
      ? makeAbsoluteUrl(uri, 'https://www.digikala.com')
      : (id > 0 ? `https://www.digikala.com/product/dkp-${id}/` : '');
    if (link === '') continue;
    rawRowsCount++;
    let imgRaw = '';
    const mainImg = item.images?.main;
    if (mainImg && Array.isArray(mainImg.url) && mainImg.url[0]) imgRaw = String(mainImg.url[0]);
    else if (mainImg && typeof mainImg.url === 'string') imgRaw = mainImg.url;
    else if (mainImg && Array.isArray(mainImg.webp_url) && mainImg.webp_url[0]) imgRaw = String(mainImg.webp_url[0]);
    let img = digikalaCleanImageUrl(imgRaw);
    if (img !== '') img = makeAbsoluteUrl(img, 'https://www.digikala.com');
    const dkStatus = String(item.status ?? '').trim().toLowerCase();
    const defVar = (item.default_variant && typeof item.default_variant === 'object') ? item.default_variant : {};
    const priceObj = (defVar.price && typeof defVar.price === 'object') ? defVar.price : {};
    const sellRial = Math.round(parseFloat(priceObj.selling_price ?? 0) || 0);
    const rrpRial = Math.round(parseFloat(priceObj.rrp_price ?? 0) || 0);
    const inStock = dkStatus === 'marketable' && (sellRial > 0 || Object.keys(defVar).length > 0);
    const sellToman = (inStock && sellRial > 0) ? Math.floor(sellRial / 10) : 0;
    const rrpToman = (inStock && rrpRial > 0) ? Math.floor(rrpRial / 10) : 0;
    if (!inStock || sellToman <= 0) continue;
    marketableRowsCount++;
    const p = {
      title: [...title].slice(0, 240).join(''),
      price: `${fmtToman(sellToman)} تومان`,
      oldPrice: rrpToman > sellToman ? `${fmtToman(rrpToman)} تومان` : '',
      link,
      image: img,
      sku: id > 0 ? `dkp-${id}` : '',
      stock: 'موجود',
      in_stock: true,
    };
    const seller = normalizeText(String(defVar.seller?.title ?? defVar.seller?.name ?? ''));
    if (seller !== '') { p.vendor_name = seller; p.shop_name = seller; }
    const brand = normalizeText(String(item.data_layer?.brand ?? item.brand?.title_fa ?? ''));
    if (brand !== '') p.brand = brand;
    let catRaw = String(item.data_layer?.category ?? item.category?.title_fa ?? '').trim();
    if (catRaw !== '') {
      catRaw = normalizeText(catRaw.replace(/^[[\] ]+|[[\] ]+$/g, '').replace(/,/g, ' / '));
    }
    if (catRaw !== '') p.category = catRaw;
    const key = dkProductKey(p);
    if (key !== '' && !Object.prototype.hasOwnProperty.call(products, key)) products[key] = p;
  }
  meta.raw_rows_count = rawRowsCount;
  meta.all_rows_out_of_stock = rawRowsCount > 0 && marketableRowsCount === 0;
  return { products, meta };
}

// productKey without a circular import (parsers.mjs does not import fetch.mjs).
import { productKey as _dkProductKey } from './compat/productKey.mjs';
function dkProductKey(p) { return _dkProductKey(p); }

function hEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

export function digikalaSyntheticListHtml(productsMap, sourceUrl, note = '', meta = {}) {
  const listArr = Object.values(productsMap || {});
  let cards = '';
  for (const p of listArr) {
    const title = hEsc(p.title ?? '');
    const link = hEsc(p.link ?? '');
    const img = hEsc(p.image ?? '');
    const price = hEsc(p.price ?? '');
    const oldP = hEsc(p.oldPrice ?? '');
    const stock = hEsc(p.stock ?? '');
    const sku = hEsc(p.sku ?? '');
    cards += `<article class="product-card digikala-product" data-digikala-api="1"${sku !== '' ? ` data-sku="${sku}"` : ''}>`
      + `<a class="product-link" href="${link}">`
      + (img !== '' ? `<img class="product-image" src="${img}" alt="${title}">` : '')
      + `<h2 class="product-title title">${title}</h2></a>`
      + (oldP !== '' ? `<del class="old-price">${oldP}</del> ` : '')
      + (price !== '' ? `<div class="price product-price">${price}</div>` : `<div class="stock out-of-stock">${stock !== '' ? stock : 'ناموجود'}</div>`)
      + '</article>';
  }
  if (cards === '') cards = '<p>پایان فهرست یا عدم وجود کالا در این صفحهٔ دیجی‌کالا.</p>';
  const jsonText = JSON.stringify(listArr).replace(/<\//g, '<\\/');
  const totP = parseInt(meta.total_pages ?? 0, 10) || 0;
  const curP = parseInt(meta.current_page ?? 1, 10) || 1;
  const jsonAttr = hEsc(JSON.stringify({ current_page: curP, total_pages: totP }));
  return '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>Digikala API ('
    + hEsc(sourceUrl) + ')</title>'
    + '<style>body{font-family:tahoma,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:18px}.dk-note{background:#fef2f2;border:1px solid #fecaca;border-radius:12px;padding:12px;margin-bottom:16px;line-height:1.9}.product-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px}.product-card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:12px}.product-card a{text-decoration:none;color:inherit}.product-image{width:100%;height:175px;object-fit:contain;background:#fff;border-radius:10px}.product-title{font-size:13px;line-height:1.7;margin:10px 0;color:#0f172a}.price{font-weight:800;color:#dc2626;margin-top:6px}.old-price{color:#94a3b8;font-size:12px}</style>'
    + `</head><body data-digikala-api-list="1" data-total-pages="${totP}" data-current-page="${curP}">`
    + `<script type="application/json" id="s4-digikala-api-json">${jsonText}</script>`
    + `<div class="dk-note" data-products-count="${listArr.length}" data-dk-meta="${jsonAttr}"><b>موتور رسمی API دیجی‌کالا فعال است.</b>`
    + (note !== '' ? ' · ' + hEsc(note) : '')
    + (totP > 0 ? ` · صفحه ${curP} از ${totP}` : '')
    + `<br><small style="direction:ltr;display:block">${hEsc(sourceUrl)}</small></div>`
    + `<main class="product-grid products">${cards}</main></body></html>`;
}

/** Port of digikalaDetailSyntheticHtml() (compact but shape-faithful). */
export function digikalaDetailSyntheticHtml(payloadData, sourceUrl) {
  const prod = (payloadData && typeof payloadData.product === 'object' && payloadData.product) ? payloadData.product : (payloadData || {});
  const id = parseInt(prod.id ?? 0, 10) || 0;
  const sku = id > 0 ? `dkp-${id}` : '';
  const title = normalizeText(String(prod.title_fa ?? prod.title_en ?? ''));
  const brand = normalizeText(String(prod.brand?.title_fa ?? prod.brand?.title_en ?? ''));
  const dkStatus = String(prod.status ?? '').trim().toLowerCase();
  const defVar = (prod.default_variant && typeof prod.default_variant === 'object') ? prod.default_variant : {};
  const defPriceObj = (defVar.price && typeof defVar.price === 'object') ? defVar.price : {};
  let bestToman = 0;
  let origToman = 0;
  let inStock = dkStatus === 'marketable';
  if (inStock && Object.keys(defPriceObj).length) {
    const sr = Math.round(parseFloat(defPriceObj.selling_price ?? 0) || 0);
    const rr = Math.round(parseFloat(defPriceObj.rrp_price ?? 0) || 0);
    if (sr > 0) {
      bestToman = Math.floor(sr / 10);
      origToman = rr > sr ? Math.floor(rr / 10) : bestToman;
    }
  }
  const imgs = [];
  const pushImg = (raw) => {
    if (Array.isArray(raw)) {
      for (const v of raw) {
        const u = (v && typeof v === 'object') ? String(v.url?.[0] ?? v[0] ?? v.url ?? '') : String(v ?? '');
        const c = digikalaCleanImageUrl(u);
        if (c !== '' && !imgs.includes(c)) imgs.push(c);
      }
      return;
    }
    if (raw && typeof raw === 'object') {
      const u = Array.isArray(raw.url) ? String(raw.url[0] ?? '') : String(raw.url ?? '');
      const c = digikalaCleanImageUrl(u);
      if (c !== '' && !imgs.includes(c)) imgs.push(c);
      return;
    }
    if (typeof raw === 'string') {
      const c = digikalaCleanImageUrl(raw);
      if (c !== '' && !imgs.includes(c)) imgs.push(c);
    }
  };
  pushImg(prod.images?.main ?? null);
  for (const li of (Array.isArray(prod.images?.list) ? prod.images.list : [])) pushImg(li);
  const mainImg = imgs[0] ?? '';
  let galleryHtml = '';
  for (const gi of imgs) {
    galleryHtml += `<div class="woocommerce-product-gallery__image image-thumbnail"><a href="${hEsc(gi)}"><img src="${hEsc(gi)}" data-large_image="${hEsc(gi)}" alt="${hEsc(title)}"></a></div>`;
  }

  const attrMeta = {};
  const comboBest = {};
  const warrantyNames = [];
  const sellerNames = [];
  let allVariants = Array.isArray(prod.variants) ? prod.variants : [];
  if (!allVariants.length && Object.keys(defVar).length) allVariants = [defVar];
  for (const vr of allVariants) {
    if (!vr || typeof vr !== 'object') continue;
    const vAvail = String(vr.status ?? 'marketable').trim().toLowerCase() === 'marketable';
    const vpObj = (vr.price && typeof vr.price === 'object') ? vr.price : {};
    const vSell = vAvail ? Math.floor(Math.round(parseFloat(vpObj.selling_price ?? 0) || 0) / 10) : 0;
    const vOrig = vAvail ? Math.floor(Math.round(parseFloat(vpObj.rrp_price ?? 0) || 0) / 10) : 0;
    if (vAvail && vSell > 0 && bestToman <= 0) {
      bestToman = vSell;
      origToman = vOrig > vSell ? vOrig : vSell;
    }
    const wt = normalizeText(String(vr.warranty?.title_fa ?? vr.warranty?.title ?? ''));
    if (wt !== '' && !warrantyNames.includes(wt)) warrantyNames.push(wt);
    const st = normalizeText(String(vr.seller?.title ?? ''));
    if (st !== '' && !sellerNames.includes(st)) sellerNames.push(st);
    const varAttrs = {};
    if (vr.color && typeof vr.color === 'object') {
      const cid = String(vr.color.id ?? '').trim();
      const ctitle = normalizeText(String(vr.color.title ?? ''));
      if (ctitle !== '') {
        const ckey = cid !== '' ? cid : md5hex(ctitle);
        if (!attrMeta.color) attrMeta.color = { title: 'رنگ', values: {} };
        if (!attrMeta.color.values[ckey]) attrMeta.color.values[ckey] = { title: ctitle, hex: String(vr.color.hex_code ?? '').trim(), price: 0 };
        const cur = attrMeta.color.values[ckey];
        if (vSell > 0 && (cur.price <= 0 || vSell < cur.price)) cur.price = vSell;
        varAttrs.attribute_color = ctitle;
      }
    }
    if (vr.size && typeof vr.size === 'object') {
      const sid = String(vr.size.id ?? '').trim();
      const stitle = normalizeText(String(vr.size.title ?? ''));
      if (stitle !== '') {
        const skey = sid !== '' ? sid : md5hex(stitle);
        if (!attrMeta.size) attrMeta.size = { title: 'سایز', values: {} };
        if (!attrMeta.size.values[skey]) attrMeta.size.values[skey] = { title: stitle, hex: '', price: 0 };
        const cur = attrMeta.size.values[skey];
        if (vSell > 0 && (cur.price <= 0 || vSell < cur.price)) cur.price = vSell;
        varAttrs.attribute_size = stitle;
      }
    }
    if (Object.keys(varAttrs).length && vSell > 0) {
      const cSig = Object.values(varAttrs).join('|');
      if (!comboBest[cSig] || vSell < comboBest[cSig].display_price) {
        comboBest[cSig] = {
          variation_id: String(vr.id ?? ''),
          display_price: vSell,
          display_regular_price: vOrig > vSell ? vOrig : vSell,
          is_in_stock: vAvail,
          attributes: varAttrs,
        };
      }
    }
  }
  if (bestToman <= 0) inStock = false;
  const wcVariationsJson = Object.values(comboBest);
  let variationsHtml = '';
  if (Object.keys(attrMeta).length) {
    let groupsHtml = '';
    let listGroupsHtml = '';
    for (const [aid, gInfo] of Object.entries(attrMeta)) {
      const values = Object.values(gInfo.values || {});
      if (!values.length) continue;
      let optsHtml = '';
      let liHtml = '';
      for (const vInfo of values) {
        const vp = parseInt(vInfo.price ?? 0, 10) || 0;
        const pAttr = vp > 0 ? ` data-price="${vp}"` : '';
        optsHtml += `<option value="${hEsc(vInfo.title)}"${pAttr}>${hEsc(vInfo.title)}</option>`;
        liHtml += `<li data-value="${hEsc(vInfo.title)}"${pAttr}>${hEsc(vInfo.title)}</li>`;
      }
      groupsHtml += `<div class="variations snappshop-variation-group" data-name="${hEsc(gInfo.title)}" aria-label="${hEsc(gInfo.title)}">`
        + `<label>${hEsc(gInfo.title)}</label>`
        + `<select name="attribute_${hEsc(aid)}" data-attribute_name="${hEsc(gInfo.title)}">${optsHtml}</select></div>`;
      listGroupsHtml += `<ul class="list-unstyled snappshop-variation-list" data-name="${hEsc(gInfo.title)}" aria-label="${hEsc(gInfo.title)}" style="display:none">${liHtml}</ul>`;
    }
    if (groupsHtml !== '') {
      const varJsonAttr = wcVariationsJson.length ? ` data-product_variations="${hEsc(JSON.stringify(wcVariationsJson))}"` : '';
      variationsHtml = `<form class="variations_form cart"${varJsonAttr}>${groupsHtml}${listGroupsHtml}</form>`;
    }
  }

  const seenAttrTitles = new Set();
  let attrRows = '';
  let shortItems = '';
  let shortCount = 0;
  let weightVal = '';
  const appendSpecRow = (k, v) => {
    const kk = normalizeText(k);
    const vv = normalizeText(v);
    if (kk === '' || vv === '') return;
    const sig = kk.toLowerCase();
    if (seenAttrTitles.has(sig)) return;
    seenAttrTitles.add(sig);
    attrRows += `<tr><th>${hEsc(kk)}</th><td>${hEsc(vv)}</td></tr>`;
    if (shortCount < 6 && [...vv].length <= 120) {
      shortItems += `<li>${hEsc(`${kk}: ${vv}`)}</li>`;
      shortCount++;
    }
    if (weightVal === '' && /(?:^|\s)وزن(?:\s|$|‌)/u.test(kk)) weightVal = vv;
  };
  const valuesText = (vals) => {
    if (Array.isArray(vals)) return vals.map((x) => String(x)).filter(Boolean).join('، ');
    return String(vals ?? '');
  };
  for (const ra of (Array.isArray(prod.review?.attributes) ? prod.review.attributes : [])) {
    if (!ra || typeof ra !== 'object') continue;
    appendSpecRow(String(ra.title ?? ''), valuesText(ra.values));
  }
  for (const sg of (Array.isArray(prod.specifications) ? prod.specifications : [])) {
    if (!sg || typeof sg !== 'object') continue;
    for (const sa of (Array.isArray(sg.attributes) ? sg.attributes : [])) {
      if (!sa || typeof sa !== 'object') continue;
      appendSpecRow(String(sa.title ?? ''), valuesText(sa.values));
    }
  }
  const rawWeight = parseInt(prod.dimension?.weight ?? prod.properties?.weight ?? 0, 10) || 0;
  if (weightVal === '' && rawWeight > 0) {
    weightVal = `${rawWeight} گرم`;
    appendSpecRow('وزن', weightVal);
  }
  if (warrantyNames.length) appendSpecRow('گارانتی', warrantyNames.slice(0, 3).join('، '));
  if (sellerNames.length) appendSpecRow('فروشنده', sellerNames.slice(0, 4).join('، '));

  const cats = [];
  const catLinksHtml = [];
  for (const bc of (Array.isArray(prod.breadcrumb) ? prod.breadcrumb : [])) {
    if (!bc || typeof bc !== 'object') continue;
    const ct = normalizeText(String(bc.title ?? ''));
    if (ct === '' || ct === 'دیجی‌کالا' || ct === 'دیجی کالا' || ct.includes('فروشگاه اینترنتی دیجی')) continue;
    if (ct === title) continue;
    const curi = String(bc.url?.uri ?? '').trim();
    cats.push(ct);
    catLinksHtml.push(`<a href="${hEsc(curi !== '' ? makeAbsoluteUrl(curi, 'https://www.digikala.com') : '#')}">${hEsc(ct)}</a>`);
  }
  if (!cats.length && prod.category?.title_fa) {
    const ct = normalizeText(String(prod.category.title_fa));
    if (ct !== '') {
      cats.push(ct);
      catLinksHtml.push(`<a href="#">${hEsc(ct)}</a>`);
    }
  }

  let descRaw = String(prod.review?.description ?? '').trim();
  if (descRaw !== '') {
    descRaw = descRaw.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p\s*>/gi, '\n\n');
    descRaw = descRaw.replace(/<[^>]*>/g, '').trim();
    // html_entity_decode equivalent for the common entities
    descRaw = descRaw.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'");
  }
  const specHtml = attrRows !== '' ? `<table class="woocommerce-product-attributes shop_attributes"><tbody>${attrRows}</tbody></table>` : '';
  const descNorm = descRaw !== '' ? descRaw.replace(/\r\n|\r/g, '\n') : '';
  const nl2br = (s) => s.replace(/\n/g, '<br />\n');
  const longInner = (descNorm !== '' ? `<div class="snappshop-desc-text">${nl2br(hEsc(descNorm))}</div>` : '') + specHtml;
  const descHtml = longInner !== '' ? `<div id="tab-description" class="product-description entry-content woocommerce-Tabs-panel--description">${longInner}</div>` : '';
  const shortHtml = shortItems !== '' ? `<div class="short-description product-short-description woocommerce-product-details__short-description"><ul>${shortItems}</ul></div>` : '';
  const tagItems = [];
  if (brand !== '') tagItems.push(`<a href="#">${hEsc(brand)}</a>`);
  for (const cTag of cats.slice(-2)) tagItems.push(`<a href="#">${hEsc(cTag)}</a>`);
  const metaHtml = '<div class="product_meta">'
    + (sku !== '' ? `<span class="sku_wrapper">SKU: <span class="sku">${hEsc(sku)}</span></span> ` : '')
    + (catLinksHtml.length ? `<span class="posted_in">${catLinksHtml.join('، ')}</span> ` : '')
    + (tagItems.length ? `<span class="tagged_as">${tagItems.join('، ')}</span> ` : '')
    + (brand !== '' ? `<span class="brand product-brand">${hEsc(brand)}</span> ` : '')
    + (weightVal !== '' ? `<span class="weight product-weight">${hEsc(weightVal)}</span>` : '')
    + '</div>';
  const priceFormatted = (inStock && bestToman > 0) ? `${fmtToman(bestToman)} تومان` : '';
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: title,
    url: sourceUrl,
    sku,
    image: imgs,
    description: [...descRaw].slice(0, 2000).join(''),
  };
  if (brand !== '') ld.brand = { '@type': 'Brand', name: brand };
  if (bestToman > 0) {
    ld.offers = {
      '@type': 'Offer',
      price: String(bestToman),
      priceCurrency: 'IRT',
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: sourceUrl,
    };
  }
  return '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8">'
    + `<title>${hEsc(title)}</title>`
    + (mainImg !== '' ? `<meta property="og:image" content="${hEsc(mainImg)}">` : '')
    + (bestToman > 0 ? `<meta property="product:price:amount" content="${bestToman}">` : '')
    + `<meta property="product:availability" content="${inStock ? 'in stock' : 'out of stock'}">`
    + '<style>body{font-family:tahoma,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:20px;line-height:1.9}.single-product{max-width:980px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:22px}.product-gallery{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}.product-gallery img{width:150px;height:150px;object-fit:contain;border:1px solid #e2e8f0;border-radius:10px;background:#fff}.price{font-size:18px;font-weight:800;color:#dc2626;margin:10px 0}.old-price{color:#94a3b8;font-weight:400;margin-left:8px}.shop_attributes{width:100%;border-collapse:collapse;margin-top:14px}.shop_attributes th,.shop_attributes td{border:1px solid #e2e8f0;padding:8px 12px;text-align:right}.shop_attributes th{background:#f1f5f9;width:220px}.snappshop-variation-group{margin:10px 0;padding:10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px}.product_meta span{display:inline-block;margin-left:12px;font-size:12px;color:#475569}</style>'
    + `<script type="application/ld+json">${JSON.stringify(ld)}</script>`
    + '</head><body data-snappshop-api-detail="1" data-digikala-api-detail="1"><main class="product single-product"><div class="summary entry-summary">'
    + (cats.length ? `<nav class="woocommerce-breadcrumb breadcrumb">${hEsc(cats.join(' / '))}</nav>` : '')
    + `<h1 class="product_title entry-title product-title">${hEsc(title)}</h1>`
    + '<p class="price product-price">'
    + (origToman > bestToman ? `<del class="old-price">${hEsc(`${fmtToman(origToman)} تومان`)}</del> ` : '')
    + (priceFormatted !== '' ? `<ins><span class="amount text-bold">${hEsc(priceFormatted)}</span></ins>` : '')
    + '</p>'
    + `<p class="stock ${inStock ? 'in-stock' : 'out-of-stock'}">${inStock ? 'موجود' : 'ناموجود'}</p>`
    + variationsHtml
    + shortHtml
    + metaHtml
    + `</div><div class="product-gallery gallery woocommerce-product-gallery images-box">${galleryHtml}</div>`
    + descHtml
    + '</main></body></html>';
}

/** Port of fetch_html_digikala_api() (direct transport only). */
export async function fetchHtmlDigikalaApi(url, timeoutSec = 25, prev = {}, redirectDepth = 0) {
  const route = digikalaParseTargetRoute(url);
  const target = String(route.url ?? url);
  if (!route.ok) {
    return { ok: false, error: String(prev.error ?? 'آدرس دیجی‌کالا پشتیبانی نمی‌شود'), code: parseInt(prev.code ?? 0, 10) || 0, url: target, html: '', mode: 'digikala-api' };
  }
  if (route.kind === 'product') {
    const pid = encodeURIComponent(String(route.product_id ?? ''));
    const epCandidates = [`v2/product/${pid}/`, `v1/product/${pid}/`];
    let lastRes = {};
    let lastKeys = [];
    for (const ep of epCandidates) {
      const res = await digikalaApiHttpRequest(ep, timeoutSec);
      lastRes = res;
      const d = (res.data && typeof res.data === 'object' && res.data.data && typeof res.data.data === 'object') ? res.data.data : {};
      lastKeys = Object.keys(d || {});
      if (redirectDepth < 2 && res.ok) {
        const redirUri = String(d.redirect_url?.uri ?? res.data?.redirect_url?.uri ?? '');
        const rm = /\/product\/dkp-(\d+)/i.exec(redirUri);
        if (redirUri !== '' && rm && rm[1] !== String(route.product_id ?? '')) {
          return fetchHtmlDigikalaApi(`https://www.digikala.com/product/dkp-${rm[1]}/`, timeoutSec, prev, redirectDepth + 1);
        }
      }
      let prodNode = (d.product && typeof d.product === 'object') ? d.product
        : ((d.id !== undefined && (d.title_fa !== undefined || d.title_en !== undefined)) ? d : {});
      if (res.ok && Object.keys(prodNode).length && (prodNode.id !== undefined || prodNode.title_fa !== undefined || prodNode.images !== undefined)) {
        if (!d.product) d.product = prodNode;
        return {
          ok: true, error: '', code: parseInt(res.code ?? 200, 10) || 200,
          url: target, html: digikalaDetailSyntheticHtml(d, target),
          mode: 'digikala-api', digikala_api: String(res.api_url ?? ''),
          digikala_api_via: String(res.via ?? 'direct'),
          digikala_route_kind: 'product', jina_product_count: 1,
        };
      }
    }
    let errMsg = String(lastRes.error ?? '').trim();
    if (errMsg === '') {
      errMsg = `Digikala product API empty (status=${parseInt(lastRes.api_status ?? lastRes.code ?? 0, 10) || 0}`
        + `${lastKeys.length ? `, keys=${lastKeys.slice(0, 6).join(',')}` : ''})`;
    }
    return { ok: false, error: errMsg, code: parseInt(lastRes.code ?? 0, 10) || 0, url: target, html: '', mode: 'digikala-api' };
  }

  const reqPage = Math.max(1, parseInt(route.page ?? 1, 10) || 1);
  if (reqPage > 100) {
    return {
      ok: true, error: '', code: 200, url: target,
      html: digikalaSyntheticListHtml({}, target, 'سقف ۱۰۰ صفحهٔ API دیجی‌کالا', { current_page: reqPage, total_pages: 100 }),
      mode: 'digikala-api', digikala_api_via: 'ceiling-guard',
      digikala_route_kind: String(route.kind ?? 'category'),
      digikala_end_of_pages: true, digikala_total_pages: 100, jina_product_count: 0,
    };
  }

  const ep = digikalaBuildApiEndpoint(route);
  let res = await digikalaApiHttpRequest(ep, timeoutSec);
  if (!res.ok && route.kind === 'category_brand') {
    const fbRoute = { ...route, kind: 'category', filters: { ...(route.filters || {}), q: `${String(route.filters?.q ?? '').trim()} ${String(route.brand_slug ?? '').replace(/-/g, ' ')}`.trim() } };
    const resFb = await digikalaApiHttpRequest(digikalaBuildApiEndpoint(fbRoute), timeoutSec);
    if (resFb.ok) res = resFb;
  } else if (!res.ok && route.kind === 'category_or_search') {
    const fbRoute = { ...route, kind: 'search', filters: { ...(route.filters || {}), q: String(route.category_slug ?? '').replace(/-/g, ' ') } };
    const resFb = await digikalaApiHttpRequest(digikalaBuildApiEndpoint(fbRoute), timeoutSec);
    if (resFb.ok) res = resFb;
  }

  if (res.ok && res.data && typeof res.data === 'object') {
    const rawPayload = res.data;
    const redirUri = String(rawPayload.data?.redirect_url?.uri ?? rawPayload.redirect_url?.uri ?? '').trim();
    if (redirUri !== '' && redirectDepth < 2 && !rawPayload.data?.products) {
      let redirUrl = makeAbsoluteUrl(redirUri, 'https://www.digikala.com');
      if (reqPage > 1) redirUrl += (redirUrl.includes('?') ? '&' : '?') + `page=${reqPage}`;
      return fetchHtmlDigikalaApi(redirUrl, timeoutSec, prev, redirectDepth + 1);
    }
    let { products: ps, meta: apiMeta } = digikalaProductsFromApiPayload(rawPayload, target, reqPage);
    let totPages = parseInt(apiMeta.total_pages ?? 0, 10) || 0;
    if (!Object.keys(ps).length && reqPage > 1 && !apiMeta.exceeded_total_pages && !apiMeta.all_rows_out_of_stock
      && (apiMeta.raw_rows_count ?? 0) === 0 && totPages > 0 && reqPage < totPages) {
      await sleep(300);
      const resRetry = await digikalaApiHttpRequest(ep, timeoutSec);
      if (resRetry.ok && resRetry.data && typeof resRetry.data === 'object') {
        res = resRetry;
        const again = digikalaProductsFromApiPayload(res.data, target, reqPage);
        ps = again.products;
        apiMeta = again.meta;
        totPages = parseInt(apiMeta.total_pages ?? totPages, 10) || totPages;
      }
    }
    if (Object.keys(ps).length) {
      const note = `Digikala API (${route.kind ?? 'list'} · via ${res.via ?? 'direct'})`;
      return {
        ok: true, error: '', code: parseInt(res.code ?? 200, 10) || 200, url: target,
        html: digikalaSyntheticListHtml(ps, target, note, apiMeta),
        mode: 'digikala-api', digikala_api: String(res.api_url ?? ''),
        digikala_api_via: String(res.via ?? 'direct'),
        digikala_route_kind: String(route.kind ?? 'category'),
        digikala_total_pages: totPages, digikala_end_of_pages: false,
        jina_product_count: Object.keys(ps).length,
      };
    }
    if (reqPage > 1 && !apiMeta.exceeded_total_pages && !apiMeta.all_rows_out_of_stock
      && (apiMeta.raw_rows_count ?? 0) === 0 && totPages > 0 && reqPage < totPages) {
      return {
        ok: false, error: `Digikala API empty page ${reqPage} before total_pages=${totPages}`,
        code: parseInt(res.code ?? 200, 10) || 200, url: target, html: '', mode: 'digikala-api', jina_product_count: 0,
      };
    }
    if (reqPage > 1 || apiMeta.all_rows_out_of_stock) {
      const endPages = apiMeta.all_rows_out_of_stock ? Math.max(1, reqPage - 1) : (totPages > 0 ? totPages : Math.max(1, reqPage - 1));
      return {
        ok: true, error: '', code: parseInt(res.code ?? 200, 10) || 200, url: target,
        html: digikalaSyntheticListHtml({}, target, `پایان کالاهای موجود دیجی‌کالا در صفحهٔ ${endPages}`, apiMeta),
        mode: 'digikala-api', digikala_api: String(res.api_url ?? ''),
        digikala_api_via: String(res.via ?? 'direct'),
        digikala_route_kind: String(route.kind ?? 'category'),
        digikala_end_of_pages: true, digikala_total_pages: endPages, jina_product_count: 0,
      };
    }
    return {
      ok: false, error: 'Digikala API returned 0 products for page 1',
      code: parseInt(res.code ?? 200, 10) || 200, url: target, html: '', mode: 'digikala-api', jina_product_count: 0,
    };
  }
  return {
    ok: false, error: String(res.error ?? 'Digikala API failed'),
    code: parseInt(res.code ?? 0, 10) || 0, url: target, html: '', mode: 'digikala-api', jina_product_count: 0,
  };
}

// ------------------------------------------------------------ basalam

export function basalamApiImageUrl(photo) {
  if (typeof photo === 'string') return photo.trim();
  if (!photo || typeof photo !== 'object') return '';
  for (const k of ['original', 'lg', 'md', 'sm', 'url']) {
    let v = photo[k];
    if (Array.isArray(v)) v = v[0] ?? '';
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return '';
}

export function basalamApiCategoryPath(cat) {
  const parts = [];
  let guard = 0;
  let cur = cat;
  while (cur && typeof cur === 'object' && guard++ < 12) {
    const t = normalizeText(String(cur.title ?? cur.name ?? ''));
    if (t !== '') parts.unshift(t);
    cur = cur.parent ?? null;
  }
  return [...new Set(parts)].join(' > ');
}

export function basalamApiVariantRows(row) {
  let raw = row.variants ?? row.variations ?? row.product_variations ?? row.selectable_variations ?? [];
  if (Array.isArray(raw)) { /* ok */ }
  else if (raw && typeof raw === 'object' && Array.isArray(raw.data)) raw = raw.data;
  else raw = [];
  const out = [];
  for (const v of raw) {
    if (!v || typeof v !== 'object') continue;
    const attrs = {};
    for (const ak of ['attributes', 'properties', 'attribute_values']) {
      const list = v[ak];
      if (!Array.isArray(list)) continue;
      for (const a of list) {
        if (!a || typeof a !== 'object') continue;
        const n = normalizeText(String(a.property?.title ?? a.attribute?.title ?? a.title ?? a.name ?? ''));
        const av = a.value ?? null;
        const val = (av && typeof av === 'object')
          ? normalizeText(String(av.title ?? av.value ?? ''))
          : normalizeText(String(av ?? a.value_title ?? a.title ?? ''));
        if (n !== '' && val !== '') attrs[n] = val;
      }
    }
    for (const [vk, label] of [['color', 'رنگ'], ['size', 'سایز']]) {
      if (v[vk] && typeof v[vk] === 'object') {
        const vv = normalizeText(String(v[vk].title ?? v[vk].name ?? ''));
        if (vv !== '') attrs[label] = vv;
      }
    }
    const vp = parseFloat(v.price ?? 0) || 0;
    const vpp = parseFloat(v.primary_price ?? 0) || 0;
    let vEff = (vp > 0 && (vpp <= 0 || vp <= vpp)) ? vp : (vpp > 0 ? vpp : vp);
    if (vEff <= 0) {
      const rp = parseFloat(row.price ?? 0) || 0;
      const rpp = parseFloat(row.primary_price ?? 0) || 0;
      vEff = (rp > 0 && (rpp <= 0 || rp <= rpp)) ? rp : (rpp > 0 ? rpp : rp);
    }
    const price = Math.round(vEff / 10);
    const stock = Math.max(0, parseInt(v.inventory ?? v.stock ?? 0, 10) || 0);
    out.push({
      id: parseInt(v.id ?? 0, 10) || 0,
      variation_id: parseInt(v.id ?? 0, 10) || 0,
      title: normalizeText(String(v.title ?? v.name ?? Object.values(attrs).join(' / '))),
      price,
      display_price: price,
      stock,
      is_in_stock: stock > 0,
      attributes: attrs,
      sku: String(v.sku ?? ''),
    });
  }
  return out;
}

export function basalamApiSpecs(r) {
  const out = {};
  const sets = [r.properties ?? [], r.attributes ?? [], r.attribute_values ?? [], r.specifications ?? []];
  for (let set of sets) {
    if (set && typeof set === 'object' && Array.isArray(set.data)) set = set.data;
    if (!Array.isArray(set)) continue;
    for (const item of set) {
      if (!item || typeof item !== 'object') continue;
      const name = normalizeText(String(item.property?.title ?? item.attribute?.title ?? item.title ?? item.name ?? item.key ?? ''));
      let raw = item.value ?? item.values ?? item.value_title ?? '';
      if (Array.isArray(raw)) {
        if (raw.title !== undefined || raw.name !== undefined || raw.value !== undefined) {
          raw = raw.title ?? raw.name ?? raw.value;
        } else {
          const vals = [];
          for (const v of raw) {
            const vv = (v && typeof v === 'object') ? (v.title ?? v.name ?? v.value ?? '') : v;
            if ((typeof vv === 'string' || typeof vv === 'number') && String(vv).trim() !== '') vals.push(String(vv).trim());
          }
          raw = vals.join('، ');
        }
      } else if (raw && typeof raw === 'object') {
        raw = raw.title ?? raw.name ?? raw.value ?? '';
      }
      const value = normalizeText((typeof raw === 'string' || typeof raw === 'number') ? String(raw) : '');
      if (name !== '' && value !== '') out[name] = value;
    }
  }
  return out;
}

export function basalamApiProductMap(r) {
  const id = parseInt(r.id ?? 0, 10) || 0;
  const photos = [];
  const photoSources = [r.photo ?? null, ...(Array.isArray(r.photos) ? r.photos : [])];
  for (const ph of photoSources) {
    const u = basalamApiImageUrl(ph);
    if (u !== '' && !photos.includes(u)) photos.push(u);
  }
  const status = parseInt(r.status?.value ?? r.status ?? 0, 10) || 0;
  const stock = Math.max(0, parseInt(r.inventory ?? r.stock ?? 0, 10) || 0);
  const rp = parseFloat(r.price ?? 0) || 0;
  const rpp = parseFloat(r.primary_price ?? 0) || 0;
  const rEff = (rp > 0 && (rpp <= 0 || rp <= rpp)) ? rp : (rpp > 0 ? rpp : rp);
  const price = Math.round(rEff / 10);
  const p = {
    title: normalizeText(String(r.title ?? r.name ?? '')),
    price: price > 0 ? `${price} تومان` : '',
    price_num: price,
    link: String(r.url ?? (id > 0 ? `https://basalam.com/p/${id}` : '')),
    image: photos[0] ?? '',
    images: photos,
    sku: String(r.sku ?? ''),
    source_id: id,
    basalam_product_id: id,
    stock,
    inventory: stock,
    stock_status: stock > 0 ? 'instock' : 'outofstock',
    in_stock: stock > 0,
    status,
    description: String(r.description ?? ''),
    longDesc: String(r.description ?? ''),
    shortDesc: String(r.summary ?? ''),
    category: basalamApiCategoryPath(r.category ?? null),
    category_id: parseInt(r.category?.id ?? 0, 10) || 0,
    weight: Math.round(parseFloat(r.net_weight ?? r.net_weight_decimal ?? 0) || 0),
    packaged_weight: Math.round(parseFloat(r.packaged_weight ?? 0) || 0),
    vendor_id: parseInt(r.vendor?.id ?? 0, 10) || 0,
    vendor_name: String(r.vendor?.title ?? ''),
    brand: normalizeText(String(
      (r.brand && typeof r.brand === 'object') ? (r.brand.title ?? r.brand.name ?? '') : (r.brand ?? ''),
    )),
    tags: (Array.isArray(r.tags) ? r.tags : []).map((v) => normalizeText(String(
      (v && typeof v === 'object') ? (v.title ?? v.name ?? '') : v,
    ))).filter(Boolean),
    specs: basalamApiSpecs(r),
    variations: basalamApiVariantRows(r),
    _basalam_api: true,
  };
  for (const optional of ['variations', 'specs', 'tags']) {
    if (!p[optional] || (Array.isArray(p[optional]) && !p[optional].length)
      || (typeof p[optional] === 'object' && !Array.isArray(p[optional]) && !Object.keys(p[optional]).length)) {
      delete p[optional];
    }
  }
  if (p.brand === '') delete p.brand;
  return p;
}

export async function basalamApiFetchJson(url, timeoutSec = 20) {
  const r = await httpText(url, { timeoutSec, headers: { Accept: 'application/json' } });
  if (!r.ok) {
    return { ok: false, code: r.code || 0, error: r.error || `HTTP ${r.code || 0}` };
  }
  let body = null;
  try { body = r.text ? JSON.parse(r.text) : null; } catch { body = null; }
  if (!body || typeof body !== 'object') {
    return { ok: false, code: r.code || 0, error: 'پاسخ JSON باسلام نامعتبر است' };
  }
  return { ok: true, code: r.code || 200, body, url: r.url || url };
}

const _basalamVendorCache = new Map();
export async function basalamApiResolveVendorId(sourceUrl, timeoutSec = 20) {
  if (_basalamVendorCache.has(sourceUrl)) return _basalamVendorCache.get(sourceUrl);
  let vid = 0;
  let parsed = null;
  try { parsed = new URL(sourceUrl); } catch { parsed = null; }
  const q = parsed ? Object.fromEntries(parsed.searchParams.entries()) : {};
  vid = parseInt(q.s4_bsl_vendor_id ?? q.vendor_id ?? 0, 10) || 0;
  const text = String(sourceUrl ?? '');
  if (vid <= 0 && /^\s*\d+\s*$/.test(text)) vid = parseInt(text, 10) || 0;
  if (vid <= 0) {
    const m = /\/(?:vendors?|vendor)\/(\d+)(?:\/|$)/i.exec(text);
    if (m) vid = parseInt(m[1], 10) || 0;
  }
  let pid = 0;
  if (vid <= 0) {
    const m = /\/(?:product|p)\/(\d+)(?:\/|$|[?#])/i.exec(text);
    if (m) pid = parseInt(m[1], 10) || 0;
  }
  let identifier = '';
  if (vid <= 0 && pid <= 0 && parsed) {
    const seg = parsed.pathname.replace(/^\/+/, '').split('/');
    identifier = /^[a-z0-9_-]{2,100}$/i.test(seg[0] ?? '') ? seg[0] : '';
  }
  if (vid <= 0 && identifier !== '') {
    const vr = await basalamApiFetchJson(`https://core.basalam.com/v3/vendors?identifiers=${encodeURIComponent(identifier)}`, timeoutSec);
    for (const vendor of (Array.isArray(vr.body?.data) ? vr.body.data : [])) {
      if (vendor && String(vendor.identifier ?? '').toLowerCase() === identifier.toLowerCase()) {
        vid = parseInt(vendor.id ?? 0, 10) || 0;
        break;
      }
    }
  }
  if (vid <= 0 && pid > 0) {
    const one = await basalamApiFetchJson(`https://core.basalam.com/v4/products/${pid}`, timeoutSec);
    if (one.ok) vid = parseInt(one.body?.vendor?.id ?? 0, 10) || 0;
  }
  _basalamVendorCache.set(sourceUrl, vid);
  return vid;
}

export async function basalamApiFetchProductDetails(ids, timeoutSec = 8) {
  const unique = [...new Set((ids || []).map((x) => parseInt(x, 10) || 0).filter((x) => x > 0))];
  const out = {};
  if (!unique.length) return out;
  for (let k = 0; k < unique.length; k += 8) {
    const batch = unique.slice(k, k + 8);
    await Promise.all(batch.map(async (pid) => {
      const r = await basalamApiFetchJson(`https://core.basalam.com/v4/products/${pid}`, timeoutSec);
      if (r.ok) out[pid] = r.body;
    }));
  }
  return out;
}

export function basalamApiSyntheticHtml(products) {
  const json = JSON.stringify(products.map((p) => p)).replace(/<\//g, '<\\/');
  return `<!doctype html><html><body data-basalam-api="1"><script type="application/json" id="s4-basalam-api-json">${json}</script></body></html>`;
}

/** Port of fetch_html_basalam_api(). */
export async function fetchHtmlBasalamApi(sourceUrl, timeoutSec = 20) {
  const vid = await basalamApiResolveVendorId(sourceUrl, timeoutSec);
  if (vid <= 0) {
    return { ok: false, code: 422, error: 'شناسهٔ غرفه از آدرس عمومی باسلام پیدا نشد', url: sourceUrl, html: '' };
  }
  let cursor = 0;
  try {
    const parsed = new URL(sourceUrl);
    cursor = Math.max(0, parseInt(parsed.searchParams.get('s4_bsl_cursor') ?? 0, 10) || 0);
  } catch { cursor = 0; }
  const api = `https://core.basalam.com/v4/products?vendor_ids=${vid}&per_page=20&status=2976${cursor > 0 ? `&cursor=${cursor}` : ''}`;
  const r = await basalamApiFetchJson(api, timeoutSec);
  if (!r.ok) {
    return { ok: false, code: r.code || 0, error: r.error || 'Basalam API failed', url: sourceUrl, html: '' };
  }
  const rawRows = [];
  const variantIds = [];
  for (const row of (Array.isArray(r.body?.data) ? r.body.data : [])) {
    if (!row || typeof row !== 'object') continue;
    if ((parseInt(row.status?.value ?? 0, 10) || 0) !== 2976) continue;
    rawRows.push(row);
    if (row.has_variation && (parseInt(row.id ?? 0, 10) || 0) > 0) variantIds.push(parseInt(row.id, 10));
  }
  const details = await basalamApiFetchProductDetails(variantIds, Math.min(8, timeoutSec));
  const rows = [];
  for (const row0 of rawRows) {
    let row = row0;
    const pid = parseInt(row.id ?? 0, 10) || 0;
    if (details[pid] && typeof details[pid] === 'object') row = { ...row, ...details[pid] };
    const mapped = basalamApiProductMap(row);
    if (row.has_variation && !mapped.variations) mapped._variation_detail_unavailable = true;
    rows.push(mapped);
  }
  const next = Math.max(0, parseInt(r.body?.next_cursor ?? 0, 10) || 0);
  let nextUrl = '';
  if (next > 0 && rows.length) {
    try {
      const parts = new URL(sourceUrl);
      const base = `${parts.protocol}//${parts.host}${parts.pathname}`;
      nextUrl = `${base}?s4_bsl_vendor_id=${vid}&s4_bsl_cursor=${next}`;
    } catch { nextUrl = ''; }
  }
  return {
    ok: true, code: 200, error: '', url: sourceUrl,
    html: basalamApiSyntheticHtml(rows),
    basalam_vendor_id: vid,
    basalam_next_url: nextUrl,
    basalam_last_page: nextUrl === '' || !rows.length,
    basalam_product_count: rows.length,
  };
}

// ------------------------------------------------------------ render client

/** Port of renderCfg(). */
export function renderCfg(cn = {}) {
  const r = (cn && typeof cn.render === 'object' && cn.render) ? cn.render : {};
  const mode = String(r.mode ?? 'auto');
  const wu = String(r.wait_until ?? 'domcontentloaded');
  return {
    enabled: Boolean(r.enabled),
    url: String(r.url ?? 'http://127.0.0.1:3100').trim().replace(/\/+$/, ''),
    token: String(r.token ?? ''),
    timeout_ms: Math.max(5000, Math.min(120000, parseInt(r.timeout_ms ?? 60000, 10) || 60000)),
    mode: ['auto', 'js'].includes(mode) ? mode : 'auto',
    scroll: Boolean(r.scroll),
    wait_until: ['load', 'domcontentloaded', 'networkidle'].includes(wu) ? wu : 'domcontentloaded',
    engine_retries: r.engine_retries,
  };
}

/** Port of looks_like_js_shell(). */
export function looksLikeJsShell(html) {
  const source = String(html ?? '');
  if (source === '' || source.length < 1500) return false;
  const visible = source.replace(/<(script|style|noscript|template)[^>]*>.*?<\/\1>/gis, ' ');
  const visibleText = visible.replace(/<[^>]*>/g, '').trim();
  const visibleLen = [...visibleText.replace(/\s+/g, ' ')].length;
  if (visibleLen >= 400) return false;
  if (/(you need to enable javascript|javascript is required|please enable javascript|جاوا اسکریپت را (فعال|روشن)|لطفاً? جاوا اسکریپت)/iu.test(source)) return true;
  if (/<(div|main|section)[^>]+(?:id|class)=["'][^"']*(?:__next|__nuxt|app-root|ng-|id="root"|id="app"|\broot\b|\bapp\b)[^"']*["'][^>]*>\s*(?:<[^a/][^>]*>\s*){0,3}<\/(div|main|section)>/i.test(source)) return true;
  if (visibleLen < 120) {
    const scriptSrcCount = (source.match(/<script[^>]+src=/gi) || []).length;
    if (scriptSrcCount >= 2 && /(data-reactroot|window\.__NUXT__|ng-version|__NEXT_DATA__)/i.test(source)) return true;
  }
  return false;
}

/** Port of fetch_html_render(). */
export async function fetchHtmlRender(url, rcfg, opts = {}) {
  const base = String(rcfg?.url ?? '');
  if (base === '' || !/^https?:\/\//i.test(base)) {
    return { ok: false, error: 'renderer url not configured', code: 0, url, html: '', mode: 'render' };
  }
  const payload = {
    url,
    waitUntil: String(opts.wait_until ?? rcfg.wait_until ?? 'domcontentloaded'),
    timeout: parseInt(rcfg.timeout_ms ?? 60000, 10) || 60000,
    scroll: Boolean(opts.scroll ?? rcfg.scroll ?? false),
  };
  if (opts.selector) payload.selector = String(opts.selector);
  if (opts.driver && ['playwright', 'selenium'].includes(String(opts.driver))) {
    payload.driver = String(opts.driver);
  }
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (String(rcfg.token ?? '') !== '') headers.Authorization = `Bearer ${rcfg.token}`;
  const timeoutSec = Math.ceil((parseInt(payload.timeout, 10) || 60000) / 1000) + 10;
  const r = await httpText(`${base}/render`, {
    timeoutSec,
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  let j = null;
  try { j = r.text ? JSON.parse(r.text) : null; } catch { j = null; }
  if (!r.ok && r.code >= 200 && r.code < 300) {
    // httpText marks 2xx as ok; keep the PHP shape check below authoritative.
  }
  if (r.code < 200 || r.code >= 300 || !j || typeof j !== 'object' || !j.ok) {
    const e = (j && typeof j === 'object') ? String(j.error ?? '') : '';
    return {
      ok: false,
      error: e !== '' ? e : (r.error || `render failed (HTTP ${r.code || 0})`),
      code: r.code || 0, url, html: '', mode: 'render',
    };
  }
  return {
    ok: true, error: '', code: parseInt(j.code ?? 200, 10) || 200,
    url: String(j.url ?? url) || url, html: String(j.html ?? ''),
    mode: 'render', driver: String(j.driver ?? ''), took_ms: parseInt(j.took_ms ?? 0, 10) || 0,
  };
}

/** Port of fetch_html_render_health(). */
export async function fetchHtmlRenderHealth(rcfg) {
  const base = String(rcfg?.url ?? '');
  if (base === '' || !/^https?:\/\//i.test(base)) {
    return { ok: false, error: 'renderer url not configured' };
  }
  const r = await httpText(`${base}/health`, { timeoutSec: 6, headers: { Accept: 'application/json' } });
  if (r.code === 0) return { ok: false, error: r.error || 'connect failed' };
  if (r.code < 200 || r.code >= 300) return { ok: false, error: `HTTP ${r.code}` };
  let j = null;
  try { j = r.text ? JSON.parse(r.text) : null; } catch { j = null; }
  if (!j || typeof j !== 'object') return { ok: false, error: 'invalid health response' };
  return {
    ok: true,
    driver: String(j.driver ?? ''),
    available: Array.isArray(j.available) ? j.available : [],
    max_concurrency: parseInt(j.max_concurrency ?? 0, 10) || 0,
    active: parseInt(j.active ?? 0, 10) || 0,
  };
}

// ------------------------------------------------------------ jina reader

/** Direct-transport port of fetch_html_jina_reader(). */
export async function fetchHtmlJinaReader(url, timeoutSec = 25, prev = {}) {
  const target = s4JinaUnwrapTargetUrl(url);
  const timeout = Math.max(8, Math.min(75, timeoutSec));
  const readerUrl = `https://r.jina.ai/${target}`;
  const r = await httpText(readerUrl, {
    timeoutSec: timeout,
    headers: { Accept: 'text/plain, text/markdown, */*', 'X-Return-Format': 'markdown' },
  });
  const body = r.text || '';
  if (r.ok && body.trim() !== '') {
    const ps = s4JinaProductsFromReaderText(body, target);
    if (Object.keys(ps).length) {
      return {
        ok: true, error: '', code: r.code || 200, url: target,
        html: s4JinaSyntheticHtml(Object.values(ps), target, `Reader URL: ${readerUrl} · via direct`),
        mode: 'jina-reader', jina_reader: readerUrl, jina_reader_via: 'direct',
        jina_product_count: Object.keys(ps).length,
        jina_reader_trace: [], jina_reader_modes: ['direct'],
        source_error: String(prev.error ?? ''),
      };
    }
    const escaped = body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return {
      ok: true, error: '', code: r.code || 200, url: target,
      html: `<!doctype html><html lang="fa" dir="rtl"><meta charset="UTF-8"><body><pre data-jina-reader="1" style="white-space:pre-wrap;font-family:tahoma,sans-serif;line-height:1.8">${escaped}</pre></body></html>`,
      mode: 'jina-reader-text', jina_reader: readerUrl, jina_reader_via: 'direct',
      jina_product_count: 0, jina_reader_trace: [], jina_reader_modes: ['direct'],
      source_error: String(prev.error ?? ''),
    };
  }
  return {
    ok: false,
    error: r.error || String(prev.error ?? 'Empty'),
    code: r.code || parseInt(prev.code ?? 0, 10) || 0,
    url: target, html: '', mode: 'jina-reader',
    jina_reader: readerUrl, jina_reader_via: 'direct', jina_product_count: 0,
    jina_reader_trace: [], jina_reader_modes: ['direct'],
  };
}

// ------------------------------------------------------------ snappshop apix
//
// Public API behind snappshop.ir (apix.snappshop.ir). Prices are in
// Toman exactly as returned. A guest JWT is fetched anonymously and
// refreshed once on 401. NOTE: apix answers Iranian IPs only — from
// outside Iran it 403s, in which case callers fall back to the direct
// page / jina paths exactly like the Digikala fast-path failures.

const SNAPPSHOP_APIX_BASE = String(process.env.S4_SNAPPSHOP_APIX_BASE || 'https://apix.snappshop.ir').replace(/\/+$/, '');

let _snapGuestToken = '';
let _snapGuestTokenAt = 0;

// ------------------------------------------------------------ v10.802
// Port of the PHP apix protections (snappshopApiHttpRequest on
// branch arena/5492d2fa-new): Sotoon edge-PoP rotation with
// per-edge cooldowns + instant failover, a global pacing gate
// (PLP 200ms / PDP 450ms, boosted after 429s), PDP cooldown
// silence (35/65/95s) so the CDN sliding window resets, and a 2h
// guest-token reuse. Active only against the real apix host (or
// S4_SNAPPSHOP_APIX_LIVE=1); fake local bases keep the plain path.
export const SNAP_APIX_EDGE_POOL = [
  '185.143.232.5', '185.143.233.5', '185.143.234.5',
  '185.143.235.5', '185.143.233.104', '185.143.234.104', '',
];
export const SNAP_APIX_STATE = {
  rr: 0,
  popCooldown: new Map(),
  lastGoodPop: '',
  lastPlpAt: 0,
  lastPdpAt: 0,
  gapBoostUntil: 0,
  pdpStreak: 0,
  pdpCooldownUntil: 0,
  total200: 0,
  total429: 0,
  productsSinceRest: 0,
  restsDone: 0,
  softBlocks: 0,
  lastRestAt: 0,
  lastSoftBlockAt: 0,
  gateChain: Promise.resolve(),
};

// v10.808: configurable rest mechanism. Snappshop answers
// "automated access prohibited" (403) after roughly 900-1000 rapid
// products; the cure is pacing by product count + long rests on the
// same page (extractor), fresh guest token and a long edge cooldown
// on the soft-block signal. Settings live in cn.snap_apix and are
// pushed here via snapApixSetConfig() by the extractor/settings.
export const SNAP_APIX_DEFAULT_CFG = {
  enabled: true,
  rest_after_products: 250,
  rest_seconds: 60,
  softblock_rest_seconds: 120,
  softblock_cooldown_seconds: 300,
  softblock_max_rests: 6,
  // v10.817: don't declare a natural end until this many products were
  // collected (0 = legacy end signals). Default 4000.
  min_products_before_complete: 4000,
};
export const SNAP_APIX_CFG = { ...SNAP_APIX_DEFAULT_CFG };

function snapCfgNum(v, def, min, max) {
  if (v === '' || v === null || v === undefined) return def;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
}

function snapCfgEnabled(v) {
  // v10.810: master switch — disabled = legacy pre-v10.808 behaviour.
  if (v === false || v === 0 || v === '0' || v === 'false') return false;
  return true;
}

export function snapApixNormalizeCfg(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    enabled: snapCfgEnabled(r.enabled),
    rest_after_products: snapCfgNum(r.rest_after_products, SNAP_APIX_DEFAULT_CFG.rest_after_products, 0, 100000),
    rest_seconds: snapCfgNum(r.rest_seconds, SNAP_APIX_DEFAULT_CFG.rest_seconds, 0, 1800),
    softblock_rest_seconds: snapCfgNum(r.softblock_rest_seconds, SNAP_APIX_DEFAULT_CFG.softblock_rest_seconds, 5, 1800),
    softblock_cooldown_seconds: snapCfgNum(r.softblock_cooldown_seconds, SNAP_APIX_DEFAULT_CFG.softblock_cooldown_seconds, 30, 3600),
    softblock_max_rests: snapCfgNum(r.softblock_max_rests, SNAP_APIX_DEFAULT_CFG.softblock_max_rests, 0, 24),
    min_products_before_complete: snapCfgNum(r.min_products_before_complete, SNAP_APIX_DEFAULT_CFG.min_products_before_complete, 0, 100000),
  };
}

export function snapApixSetConfig(raw) {
  Object.assign(SNAP_APIX_CFG, snapApixNormalizeCfg(raw));
  return SNAP_APIX_CFG;
}

export function snapApixAddProducts(n) {
  const inc = Math.max(0, parseInt(n, 10) || 0);
  if (inc > 0) SNAP_APIX_STATE.productsSinceRest += inc;
}

export function snapApixStateSnapshot() {
  const st = SNAP_APIX_STATE;
  const now = Date.now();
  let cooledEdges = 0;
  for (const until of st.popCooldown.values()) if (until > now) cooledEdges++;
  return {
    products_since_rest: st.productsSinceRest,
    rests_done: st.restsDone,
    soft_blocks: st.softBlocks,
    last_rest_at: st.lastRestAt ? Math.floor(st.lastRestAt / 1000) : 0,
    last_soft_block_at: st.lastSoftBlockAt ? Math.floor(st.lastSoftBlockAt / 1000) : 0,
    cooled_edges: cooledEdges,
    cfg: { ...SNAP_APIX_CFG },
  };
}

export function snapIsSoftBlockText(text) {
  return /automated access prohibited/i.test(String(text ?? ''));
}

export function snapApixLiveMode() {
  if (process.env.S4_SNAPPSHOP_APIX_LIVE === '1') return true;
  try { return new URL(SNAPPSHOP_APIX_BASE).hostname === 'apix.snappshop.ir'; }
  catch { return false; }
}

function snapApixUseHttps() {
  try { return new URL(SNAPPSHOP_APIX_BASE).hostname === 'apix.snappshop.ir'; }
  catch { return false; }
}

function snapPickEdges() {
  const st = SNAP_APIX_STATE;
  const now = Date.now();
  const pool = SNAP_APIX_EDGE_POOL;
  const n = pool.length;
  const rr = st.rr;
  st.rr = (rr + 1) % n;
  for (const [k, until] of st.popCooldown) {
    if (until <= now) st.popCooldown.delete(k);
  }
  const healthy = [];
  const cooled = [];
  for (let i = 0; i < n; i++) {
    const ip = pool[(rr + i) % n];
    const key = ip || 'default_dns';
    ((st.popCooldown.get(key) ?? 0) <= now ? healthy : cooled).push(ip);
  }
  return [...healthy, ...cooled.slice(0, 1)];
}

function snapReserveSlot(isPdp) {
  const st = SNAP_APIX_STATE;
  const task = async () => {
    // v10.808: product-count rest (PLP only) — pause briefly after
    // every N fetched products so the automated-access quota resets.
    if (!isPdp && SNAP_APIX_CFG.enabled && SNAP_APIX_CFG.rest_after_products > 0 && st.productsSinceRest >= SNAP_APIX_CFG.rest_after_products) {
      const restMs = SNAP_APIX_CFG.rest_seconds * 1000;
      if (restMs > 0) await sleep(restMs);
      st.productsSinceRest = 0;
      st.restsDone++;
      st.lastRestAt = Date.now();
    }
    const now0 = Date.now();
    if (isPdp && st.pdpCooldownUntil > now0) {
      await sleep(Math.min(95000, st.pdpCooldownUntil - now0));
    }
    const boosted = Date.now() < st.gapBoostUntil;
    const gap = isPdp ? (boosted ? 1150 : 450) : (boosted ? 575 : 200);
    const last = isPdp ? st.lastPdpAt : st.lastPlpAt;
    const wait = Math.max(0, last + gap - Date.now());
    if (wait > 0) await sleep(wait);
    const t = Date.now();
    if (isPdp) st.lastPdpAt = t; else st.lastPlpAt = t;
  };
  st.gateChain = st.gateChain.then(task, task);
  return st.gateChain;
}

function snapBookkeepSuccess(isPdp, edgeIp) {
  const st = SNAP_APIX_STATE;
  st.popCooldown.delete(edgeIp || 'default_dns');
  if (edgeIp) st.lastGoodPop = edgeIp;
  st.total200++;
  if (isPdp) { st.pdpStreak = 0; st.pdpCooldownUntil = 0; }
}

function snapBookkeepFailure(code, isPdp, edgeIp, isLastPop, softBlock = false) {
  const st = SNAP_APIX_STATE;
  const key = edgeIp || 'default_dns';
  const now = Date.now();
  if (softBlock) {
    // v10.808: "automated access prohibited" — long edge cooldown,
    // hard guest-token invalidation (next attempt mints a fresh one
    // on another edge); the caller stops hammering immediately.
    st.popCooldown.set(key, now + Math.max(30, SNAP_APIX_CFG.softblock_cooldown_seconds) * 1000);
    st.gapBoostUntil = now + 300000;
    st.softBlocks++;
    st.lastSoftBlockAt = now;
    _snapGuestToken = '';
    _snapGuestTokenAt = 0;
    return;
  }
  if (code === 429 || code === 425) {
    st.popCooldown.set(key, now + 150000);
    st.total429++;
    st.gapBoostUntil = now + 300000;
    if (isPdp && isLastPop) {
      st.pdpStreak++;
      const cd = st.pdpStreak === 1 ? 35 : st.pdpStreak === 2 ? 65 : 95;
      st.pdpCooldownUntil = Math.max(st.pdpCooldownUntil, now + cd * 1000);
    }
  } else if (code === 403 || code === 0 || code >= 500) {
    st.popCooldown.set(key, now + 60000);
  }
}

function snapHttpsText({ method, path, headers, body, timeoutSec, edgeIp }) {
  return new Promise((resolve) => {
    const url = `https://apix.snappshop.ir${path}`;
    const opts = {
      hostname: 'apix.snappshop.ir',
      path,
      method,
      headers,
      servername: 'apix.snappshop.ir',
      timeout: Math.max(1000, timeoutSec * 1000),
    };
    if (edgeIp) {
      opts.lookup = (_h, _o, cb) => cb(null, edgeIp, 4);
    }
    const done = (v) => resolve(v);
    const req = https.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        done({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          code: res.statusCode || 0,
          url,
          text: Buffer.concat(chunks).toString('utf8'),
          error: '',
        });
      });
    });
    req.on('timeout', () => req.destroy(new Error(`timeout after ${timeoutSec}s`)));
    req.on('error', (err) => done({ ok: false, code: 0, url, text: '', error: String(err?.message || err) }));
    if (body) req.write(body);
    req.end();
  });
}

function snapIsObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function snappshopParseRoute(url) {
  const target = s4JinaUnwrapTargetUrl(url);
  let parsed = null;
  try { parsed = new URL(target); } catch { parsed = null; }
  if (!parsed || !parsed.hostname || !isSnappshopUrl(target)) return { ok: false, url: target };
  const path = '/' + parsed.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
  const q = {};
  for (const [k, v] of parsed.searchParams.entries()) q[k] = v;
  const page = Math.max(1, parseInt(q.page ?? 1, 10) || 1);
  const sort = String(q.sort ?? '').trim();
  let m;
  if ((m = /^\/product\/(?:snp-)?(\d+)(?:[/?#-]|$)/i.exec(path))) {
    return { ok: true, kind: 'product', product_id: m[1], page: 1, url: target };
  }
  if ((m = /^\/(?:product-)?category\/([^/?#]+)(?:\/([^/?#]+))?$/i.exec(path))) {
    const slug = decodeURIComponent(m[1]);
    const slug2 = m[2] ? decodeURIComponent(m[2]) : '';
    if (slug2 && (/^\d+$/.test(slug2) || slug2.toLowerCase() === 'page')) {
      return { ok: true, kind: 'category', page_type: 'category', slug, slug_2: '', sort, page: /^\d+$/.test(slug2) ? parseInt(slug2, 10) : page, url: target };
    }
    return { ok: true, kind: slug2 ? 'category_brand' : 'category', page_type: slug2 ? 'category_brand' : 'category', slug, slug_2: slug2, sort, page, url: target };
  }
  // v10.807: route kinds the PHP parser already had — vendor/brand landings
  // and curated lists (best-sellers product-list, campaigns, landings).
  // Without these they returned snappshop_route_unsupported and extraction
  // fell through to the empty Next.js shell (zero products).
  if ((m = /^\/(?:vendor|vendors|seller|sellers)\/([^/?#]+)/i.exec(path))) {
    return { ok: true, kind: 'landing', page_type: 'vendor', slug: decodeURIComponent(m[1]), slug_2: '', sort, page, url: target };
  }
  if ((m = /^\/(?:brand|brands)\/([^/?#]+)/i.exec(path))) {
    return { ok: true, kind: 'landing', page_type: 'brand', slug: decodeURIComponent(m[1]), slug_2: '', sort, page, url: target };
  }
  if ((m = /^\/(product-list|campaign|landing)\/([^/?#]+)/i.exec(path))) {
    return { ok: true, kind: 'landing', page_type: m[1].toLowerCase().replace('-', '_'), slug: decodeURIComponent(m[2]), slug_2: '', sort, page, url: target };
  }
  const searchQuery = String(q.q ?? q.query ?? q.s ?? '').trim();
  if ((/^\/search$/i.test(path) && searchQuery !== '') || (path === '/' && searchQuery !== '')) {
    return { ok: true, kind: 'search', query: searchQuery, page, url: target };
  }
  return { ok: false, url: target };
}

async function snappshopGuestToken(timeoutSec = 20, force = false) {
  const now = Date.now();
  // v10.802: 2h reuse like PHP (was 25min) — fewer token storms.
  if (!force && _snapGuestToken && now - _snapGuestTokenAt < 2 * 60 * 60 * 1000) return _snapGuestToken;
  const parseTok = (text) => {
    let j = null;
    try { j = JSON.parse(text); } catch { j = null; }
    return String(j?.data?.token ?? j?.token ?? '').trim();
  };
  if (snapApixLiveMode()) {
    const useHttps = snapApixUseHttps();
    const headers = {
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7',
      Origin: 'https://snappshop.ir',
      Referer: 'https://snappshop.ir/',
      'X-Origin': 'https://snappshop.ir',
      'x-origin': 'https://snappshop.ir',
      's-device': 'DESKTOP',
      's-device-source': 'shop',
    };
    const tSec = Math.min(10, timeoutSec);
    let lastErr = '';
    for (const edgeIp of snapPickEdges().slice(0, 3)) {
      const r = useHttps
        ? await snapHttpsText({ method: 'GET', path: '/guest/v2/token?lat=35.77331&lng=51.418591', headers, body: null, timeoutSec: tSec, edgeIp })
        : await httpText(`${SNAPPSHOP_APIX_BASE}/guest/v2/token?lat=35.77331&lng=51.418591`, { timeoutSec: tSec, headers });
      if (r.code >= 200 && r.code < 300) {
        const tok = parseTok(r.text);
        if (tok) {
          _snapGuestToken = tok;
          _snapGuestTokenAt = Date.now();
          return tok;
        }
      }
      if (r.code === 429 || r.code === 425) snapBookkeepFailure(r.code, false, edgeIp, false);
      lastErr = r.error || `HTTP ${r.code}`;
    }
    throw new Error(lastErr || 'snappshop guest token failed');
  }
  const r = await httpText(`${SNAPPSHOP_APIX_BASE}/guest/v2/token?lat=35.77331&lng=51.418591`, {
    timeoutSec,
    headers: {
      Accept: 'application/json',
      Origin: 'https://snappshop.ir',
      Referer: 'https://snappshop.ir/',
      'x-origin': 'https://snappshop.ir',
    },
  });
  if (!r.ok) throw new Error(r.error || `HTTP ${r.code}`);
  const tok = parseTok(r.text);
  if (!tok) throw new Error('snappshop guest token missing');
  _snapGuestToken = tok;
  _snapGuestTokenAt = now;
  return tok;
}

async function snappshopApiRequest(method, path, bodyObj, timeoutSec = 25) {
  const headersFor = (token) => ({
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    Origin: 'https://snappshop.ir',
    Referer: 'https://snappshop.ir/',
    'x-origin': 'https://snappshop.ir',
    's-device': 'DESKTOP',
    's-device-source': 'shop',
    's-area-ids': '29,197',
  });
  const body = bodyObj ? JSON.stringify(bodyObj) : null;
  if (!snapApixLiveMode()) {
    const doFetch = async (token) => httpText(`${SNAPPSHOP_APIX_BASE}${path}`, {
      timeoutSec, method, headers: headersFor(token), body,
    });
    let token = await snappshopGuestToken(timeoutSec);
    let r = await doFetch(token);
    if (SNAP_APIX_CFG.enabled && snapIsSoftBlockText(r.text)) return { ...r, softBlock: true, error: 'snappshop_automated_access_prohibited' };
    // v10.801: 403/429 can also be token-bound on apix — one fresh
    // guest token retry before surfacing the failure upstream.
    if (r.code === 401 || r.code === 403 || r.code === 429 || r.code === 425) {
      token = await snappshopGuestToken(timeoutSec, true);
      r = await doFetch(token);
      if (SNAP_APIX_CFG.enabled && snapIsSoftBlockText(r.text)) return { ...r, softBlock: true, error: 'snappshop_automated_access_prohibited' };
    }
    return r;
  }
  // v10.802 live mode: global pacing gate + edge-PoP failover.
  const isPdp = /^\/products\/v2\//.test(path);
  const sep = path.includes('?') ? '&' : '?';
  const livePath = `${path}${sep}lat=35.77331&lng=51.418591`;
  const useHttps = snapApixUseHttps();
  let token = await snappshopGuestToken(timeoutSec);
  await snapReserveSlot(isPdp);
  const edges = snapPickEdges();
  let refreshed = false;
  let last = null;
  for (let attempt = 0; attempt < edges.length; attempt++) {
    const edgeIp = edges[attempt] ?? '';
    const isLastPop = attempt >= edges.length - 1;
    const r = useHttps
      ? await snapHttpsText({ method, path: livePath, headers: headersFor(token), body, timeoutSec, edgeIp })
      : await httpText(`${SNAPPSHOP_APIX_BASE}${livePath}`, { timeoutSec, method, headers: headersFor(token), body });
    last = r;
    if (SNAP_APIX_CFG.enabled && snapIsSoftBlockText(r.text)) {
      snapBookkeepFailure(r.code || 403, isPdp, edgeIp, true, true);
      return { ...r, ok: false, softBlock: true, error: 'snappshop_automated_access_prohibited' };
    }
    if (r.code === 401 && !refreshed) {
      refreshed = true;
      try { token = await snappshopGuestToken(timeoutSec, true); } catch { /* keep old token */ }
      attempt--; // retry on the same edge slot with a fresh token (PHP parity)
      continue;
    }
    if (r.code >= 200 && r.code < 300) {
      let j = null;
      try { j = JSON.parse(r.text); } catch { j = null; }
      if (j && typeof j === 'object' && 'status' in j && !j.status) {
        return { ...r, ok: false, error: 'snappshop_api_status_false' };
      }
      snapBookkeepSuccess(isPdp, edgeIp);
      return r;
    }
    snapBookkeepFailure(r.code, isPdp, edgeIp, isLastPop);
    if (r.code === 404 || r.code === 400 || r.code === 422) return r;
    // 429/425 (PLP+PDP) / 403 / 5xx / network: immediate failover to the
    // next healthy edge — no sleep (PHP parity); the per-edge
    // cooldown + PDP streak silence govern subsequent calls.
    if (r.code === 429 || r.code === 425 || r.code === 403 || r.code === 0 || r.code >= 500) continue;
    return r;
  }
  return last || { ok: false, code: 0, url: '', text: '', error: 'snappshop_api_no_attempt' };
}

function snappshopPlpSection(json) {
  const structure = json?.data?.structure;
  if (!Array.isArray(structure)) return null;
  return structure.find((s) => s && s.section_type === 'plp') || null;
}

function snappshopItemPrice(item) {
  const disc = parseInt(item?.price?.discounted_price ?? 0, 10) || 0;
  const base = parseInt(item?.price?.price ?? 0, 10) || 0;
  return { price: disc > 0 ? disc : base, orig: base > 0 ? base : (disc > 0 ? disc : 0) };
}

/** Synthetic list HTML that parseSnappshopProductsHtml() understands. */
function buildSnappshopListHtml(items) {
  let cards = '';
  let count = 0;
  for (const it of items) {
    if (!snapIsObj(it) || it.is_fake) continue;
    const href = String(it.href ?? '').trim();
    const idm = /\/product\/snp-(\d+)/i.exec(href);
    if (!idm) continue;
    const title = normalizeText(String(it.title ?? ''));
    if (title === '') continue;
    const link = `https://snappshop.ir/product/snp-${idm[1]}`;
    const img = String(snapIsObj(it.image) ? (it.image.src ?? '') : (it.image ?? '')).trim();
    const { price, orig } = snappshopItemPrice(it);
    const oldHtml = orig > price && price > 0 ? `<del>${hEsc(`${fmtToman(orig)} تومان`)}</del> ` : '';
    const priceHtml = price > 0 ? `<span class="price">${hEsc(`${fmtToman(price)} تومان`)}</span>` : '';
    cards += `<article class="snappshop-product-card"><a href="${hEsc(link)}" title="${hEsc(title)}">${img !== '' ? `<img src="${hEsc(img)}" alt="${hEsc(title)}">` : ''}<h3>${hEsc(title)}</h3></a>${oldHtml}${priceHtml}</article>`;
    count++;
  }
  const html = '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8">'
    + '<title>اسنپ‌شاپ</title></head><body data-snappshop-api="1">'
    + `<main><div class="product-list">${cards}</div></main></body></html>`;
  return { html, count };
}

/** Synthetic Woo-style detail HTML (mirrors the Digikala synth builder). */
function buildSnappshopDetailHtml(data, sourceUrl, productId = '') {
  const content = snapIsObj(data?.content) ? data.content : {};
  const title = normalizeText(String(content.title_fa ?? content.title_en ?? data?.title ?? 'محصول اسنپ‌شاپ'));
  const brand = normalizeText(String(data?.brand?.title_fa ?? data?.brand?.title ?? data?.brand?.title_en ?? ''));
  const sku = String(productId || data?.id || '').trim();
  const imgs = [];
  for (const im of (Array.isArray(data?.images) ? data.images : [])) {
    const u = String(snapIsObj(im) ? (im.src ?? im.url ?? '') : (im ?? '')).trim();
    if (u !== '' && !imgs.includes(u)) imgs.push(u);
  }
  const mainImg = imgs[0] ?? '';
  let galleryHtml = '';
  for (const gi of imgs) {
    galleryHtml += `<div class="woocommerce-product-gallery__image image-thumbnail"><a href="${hEsc(gi)}"><img src="${hEsc(gi)}" data-large_image="${hEsc(gi)}" alt="${hEsc(title)}"></a></div>`;
  }

  const attrTitleById = {};
  const attrMeta = {};
  for (const ca of (Array.isArray(data?.configurable_attribute) ? data.configurable_attribute : [])) {
    if (!snapIsObj(ca)) continue;
    const atitle = normalizeText(String(ca.title ?? ''));
    const vals = Array.isArray(ca.value) ? ca.value : (ca.value ? [ca.value] : []);
    for (const v of vals) {
      if (!snapIsObj(v)) continue;
      const vid = String(v.id ?? '').trim();
      const vtitle = normalizeText(String(v.title ?? v.title_fa ?? ''));
      if (vid && vtitle !== '') attrTitleById[vid] = { attr: atitle, title: vtitle };
    }
  }
  const vendorTitle = {};
  for (const vd of (Array.isArray(data?.vendors) ? data.vendors : [])) {
    if (snapIsObj(vd) && vd.id !== undefined && vd.id !== null) vendorTitle[String(vd.id)] = normalizeText(String(vd.title ?? ''));
  }
  const warrantyName = {};
  for (const wd of (Array.isArray(data?.warranties) ? data.warranties : [])) {
    if (snapIsObj(wd) && wd.id !== undefined && wd.id !== null) warrantyName[String(wd.id)] = normalizeText(String(wd.name ?? wd.title ?? ''));
  }

  let bestToman = 0;
  let origToman = 0;
  let inStock = false;
  const comboBest = {};
  const warrantyNames = [];
  const sellerNames = [];
  const addNamed = (arr, v) => {
    const t = normalizeText(v);
    if (t !== '' && !arr.includes(t)) arr.push(t);
  };
  for (const vr of (Array.isArray(data?.variants) ? data.variants : [])) {
    if (!snapIsObj(vr)) continue;
    let vBest = 0;
    let vOrig = 0;
    for (const off of (Array.isArray(vr.vendor) ? vr.vendor : [])) {
      if (!snapIsObj(off)) continue;
      const sp = parseInt(off.special_price ?? 0, 10) || 0;
      const bp = parseInt(off.price ?? 0, 10) || 0;
      const sell = sp > 0 ? sp : bp;
      const orig = bp > 0 ? bp : sell;
      const stockRaw = off.stock;
      const stock = (stockRaw === undefined || stockRaw === null) ? 1 : (parseInt(stockRaw, 10) || 0);
      if (sell <= 0 || stock <= 0) continue;
      if (vBest <= 0 || sell < vBest) { vBest = sell; vOrig = orig; }
      addNamed(sellerNames, vendorTitle[String(off.vendor_id ?? '')] ?? '');
      addNamed(warrantyNames, warrantyName[String(off.warranty_id ?? '')] ?? '');
    }
    if (vBest > 0) {
      inStock = true;
      if (bestToman <= 0 || vBest < bestToman) {
        bestToman = vBest;
        origToman = vOrig > vBest ? vOrig : vBest;
      }
    }
    const varAttrs = {};
    for (const aidRaw of (Array.isArray(vr.attribute_ids) ? vr.attribute_ids : [])) {
      const aid = (snapIsObj(aidRaw) ? String(aidRaw.attribute_value_id ?? aidRaw.id ?? '') : String(aidRaw ?? '')).trim();
      const info = attrTitleById[aid];
      if (!info) continue;
      const akey = info.attr || 'ویژگی';
      varAttrs[`attribute_${akey}`] = info.title;
      if (!attrMeta[akey]) attrMeta[akey] = { title: akey, values: {} };
      if (!attrMeta[akey].values[aid]) attrMeta[akey].values[aid] = { title: info.title, price: 0 };
      const cur = attrMeta[akey].values[aid];
      if (vBest > 0 && (cur.price <= 0 || vBest < cur.price)) cur.price = vBest;
    }
    if (Object.keys(varAttrs).length && vBest > 0) {
      const sig = Object.values(varAttrs).join('|');
      if (!comboBest[sig] || vBest < comboBest[sig].display_price) {
        comboBest[sig] = {
          variation_id: String(vr.variation_id ?? vr.id ?? ''),
          display_price: vBest,
          display_regular_price: vOrig > vBest ? vOrig : vBest,
          is_in_stock: true,
          attributes: varAttrs,
        };
      }
    }
  }

  let variationsHtml = '';
  if (Object.keys(attrMeta).length) {
    let groupsHtml = '';
    let listGroupsHtml = '';
    for (const [akey, gInfo] of Object.entries(attrMeta)) {
      const values = Object.values(gInfo.values || {});
      if (!values.length) continue;
      let optsHtml = '';
      let liHtml = '';
      for (const vInfo of values) {
        const vp = parseInt(vInfo.price ?? 0, 10) || 0;
        const pAttr = vp > 0 ? ` data-price="${vp}"` : '';
        optsHtml += `<option value="${hEsc(vInfo.title)}"${pAttr}>${hEsc(vInfo.title)}</option>`;
        liHtml += `<li data-value="${hEsc(vInfo.title)}"${pAttr}>${hEsc(vInfo.title)}</li>`;
      }
      groupsHtml += `<div class="variations snappshop-variation-group" data-name="${hEsc(gInfo.title)}" aria-label="${hEsc(gInfo.title)}">`
        + `<label>${hEsc(gInfo.title)}</label>`
        + `<select name="attribute_${hEsc(akey)}" data-attribute_name="${hEsc(gInfo.title)}">${optsHtml}</select></div>`;
      listGroupsHtml += `<ul class="list-unstyled snappshop-variation-list" data-name="${hEsc(gInfo.title)}" aria-label="${hEsc(gInfo.title)}" style="display:none">${liHtml}</ul>`;
    }
    if (groupsHtml !== '') {
      const wcVariationsJson = Object.values(comboBest);
      const varJsonAttr = wcVariationsJson.length ? ` data-product_variations="${hEsc(JSON.stringify(wcVariationsJson))}"` : '';
      variationsHtml = `<form class="variations_form cart"${varJsonAttr}>${groupsHtml}${listGroupsHtml}</form>`;
    }
  }

  const seenAttrTitles = new Set();
  let attrRows = '';
  let shortItems = '';
  let shortCount = 0;
  let weightVal = '';
  const appendSpecRow = (k, v) => {
    const kk = normalizeText(k);
    const vv = normalizeText(v);
    if (kk === '' || vv === '') return;
    const sig = kk.toLowerCase();
    if (seenAttrTitles.has(sig)) return;
    seenAttrTitles.add(sig);
    attrRows += `<tr><th>${hEsc(kk)}</th><td>${hEsc(vv)}</td></tr>`;
    if (shortCount < 6 && [...vv].length <= 120) {
      shortItems += `<li>${hEsc(`${kk}: ${vv}`)}</li>`;
      shortCount++;
    }
    if (weightVal === '' && /وزن/u.test(kk)) weightVal = vv;
  };
  const valuesText = (vals) => {
    if (Array.isArray(vals)) return vals.map((x) => (snapIsObj(x) ? String(x.title ?? x.value ?? x.title_fa ?? '') : String(x))).filter(Boolean).join('، ');
    if (snapIsObj(vals)) return String(vals.title ?? vals.value ?? vals.title_fa ?? '');
    return String(vals ?? '');
  };
  for (const ra of (Array.isArray(data?.attributes) ? data.attributes : [])) {
    if (!snapIsObj(ra)) continue;
    appendSpecRow(String(ra.title ?? ''), valuesText(ra.value ?? ra.values ?? ''));
  }
  if (warrantyNames.length) appendSpecRow('گارانتی', warrantyNames.slice(0, 3).join('، '));
  if (sellerNames.length) appendSpecRow('فروشنده', sellerNames.slice(0, 4).join('، '));

  const cats = [];
  const catLinksHtml = [];
  for (const c of (Array.isArray(data?.categories) ? data.categories : [])) {
    const ct = normalizeText(snapIsObj(c) ? String(c.title_fa ?? c.title ?? c.name ?? '') : String(c ?? ''));
    if (ct === '' || ct === title || ct === 'اسنپ شاپ' || ct === 'اسنپ‌شاپ') continue;
    if (!cats.includes(ct)) cats.push(ct);
    const curi = snapIsObj(c) ? String(c.href ?? '').trim() : '';
    catLinksHtml.push(`<a href="${hEsc(curi !== '' ? makeAbsoluteUrl(curi, 'https://snappshop.ir') : '#')}">${hEsc(ct)}</a>`);
  }

  let descRaw = String(content.description ?? '').trim();
  if (descRaw !== '') {
    descRaw = descRaw.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p\s*>/gi, '\n\n');
    descRaw = descRaw.replace(/<[^>]*>/g, '').trim();
    descRaw = descRaw.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'");
  }
  const specHtml = attrRows !== '' ? `<table class="woocommerce-product-attributes shop_attributes"><tbody>${attrRows}</tbody></table>` : '';
  const descNorm = descRaw !== '' ? descRaw.replace(/\r\n|\r/g, '\n') : '';
  const nl2br = (s) => s.replace(/\n/g, '<br />\n');
  const longInner = (descNorm !== '' ? `<div class="snappshop-desc-text">${nl2br(hEsc(descNorm))}</div>` : '') + specHtml;
  const descHtml = longInner !== '' ? `<div id="tab-description" class="product-description entry-content woocommerce-Tabs-panel--description">${longInner}</div>` : '';
  const shortHtml = shortItems !== '' ? `<div class="short-description product-short-description woocommerce-product-details__short-description"><ul>${shortItems}</ul></div>` : '';
  const tagItems = [];
  if (brand !== '') tagItems.push(`<a href="#">${hEsc(brand)}</a>`);
  for (const cTag of cats.slice(-2)) tagItems.push(`<a href="#">${hEsc(cTag)}</a>`);
  const metaHtml = '<div class="product_meta">'
    + (sku !== '' ? `<span class="sku_wrapper">SKU: <span class="sku">${hEsc(sku)}</span></span> ` : '')
    + (catLinksHtml.length ? `<span class="posted_in">Categories: ${catLinksHtml.join('، ')}</span> ` : '')
    + (tagItems.length ? `<span class="tagged_as">Tags: ${tagItems.join('، ')}</span> ` : '')
    + (brand !== '' ? `<span class="brand product-brand">${hEsc(brand)}</span> ` : '')
    + (weightVal !== '' ? `<span class="weight product-weight">${hEsc(weightVal)}</span>` : '')
    + '</div>';
  const priceFormatted = (inStock && bestToman > 0) ? `${fmtToman(bestToman)} تومان` : '';
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: title,
    url: sourceUrl,
    sku,
    image: imgs,
    description: [...descRaw].slice(0, 2000).join(''),
  };
  if (brand !== '') ld.brand = { '@type': 'Brand', name: brand };
  if (bestToman > 0) {
    ld.offers = {
      '@type': 'Offer',
      price: String(bestToman),
      priceCurrency: 'IRT',
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: sourceUrl,
    };
  }
  return '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8">'
    + `<title>${hEsc(title)}</title>`
    + (mainImg !== '' ? `<meta property="og:image" content="${hEsc(mainImg)}">` : '')
    + (bestToman > 0 ? `<meta property="product:price:amount" content="${bestToman}">` : '')
    + `<meta property="product:availability" content="${inStock ? 'in stock' : 'out of stock'}">`
    + `<script type="application/ld+json">${JSON.stringify(ld)}</script>`
    + '</head><body data-snappshop-api-detail="1" data-digikala-api-detail="1"><main class="product single-product"><div class="summary entry-summary">'
    + (cats.length ? `<nav class="woocommerce-breadcrumb breadcrumb">${hEsc(cats.join(' / '))}</nav>` : '')
    + `<h1 class="product_title entry-title product-title">${hEsc(title)}</h1>`
    + '<p class="price product-price">'
    + (origToman > bestToman ? `<del class="old-price">${hEsc(`${fmtToman(origToman)} تومان`)}</del> ` : '')
    + (priceFormatted !== '' ? `<ins><span class="amount text-bold">${hEsc(priceFormatted)}</span></ins>` : '')
    + '</p>'
    + `<p class="stock ${inStock ? 'in-stock' : 'out-of-stock'}">${inStock ? 'موجود' : 'ناموجود'}</p>`
    + variationsHtml
    + shortHtml
    + metaHtml
    + `</div><div class="product-gallery gallery woocommerce-product-gallery images-box">${galleryHtml}</div>`
    + descHtml
    + '</main></body></html>';
}

/** Port of fetch_html_snappshop_api() — apix fast-path for snappshop.ir. */
export async function fetchHtmlSnappshopApi(url, timeoutSec = 25) {
  const route = snappshopParseRoute(url);
  const base = {
    ok: false, error: '', code: 0, url: route.url || url, html: '',
    mode: 'snappshop-api', snappshop_api: true, snappshop_api_via: 'apix',
    snappshop_route_kind: route.kind || '',
  };
  if (!route.ok) return { ...base, error: 'snappshop_route_unsupported' };
  try {
    if (route.kind === 'product') {
      const r = await snappshopApiRequest('GET', `/products/v2/${encodeURIComponent(route.product_id)}`, null, timeoutSec);
      if (r.code === 404) return { ...base, code: 404, error: 'Snappshop API product 404' };
      if (!r.ok) return { ...base, code: r.code || 0, error: r.error || `HTTP ${r.code}`, ...(r.softBlock ? { softBlock: true } : {}) };
      let j = null;
      try { j = JSON.parse(r.text); } catch { j = null; }
      const data = snapIsObj(j?.data) ? j.data : null;
      if (!data) return { ...base, code: r.code || 200, error: 'snappshop_api_empty_detail' };
      const html = buildSnappshopDetailHtml(data, route.url, route.product_id);
      return { ...base, ok: true, code: r.code || 200, html, snappshop_total_pages: 1 };
    }
    let path;
    let bodyObj;
    if (route.kind === 'search') {
      path = '/search/v1';
      bodyObj = { render: 4, query: route.query, skip: route.page - 1 };
    } else {
      path = '/landing/v2';
      bodyObj = {
        render: 4,
        slug: route.slug,
        exclude_filters: true,
        page_type: route.page_type || (route.kind === 'category_brand' ? 'category_brand' : 'category'),
        referrer: '',
        skip: route.page - 1,
      };
      if (route.slug_2) bodyObj.slug_2 = route.slug_2;
      // v10.807: preserve the list's own ordering (e.g. best-sellers ?sort=…).
      if (route.sort) bodyObj.sort = route.sort;
    }
    const r = await snappshopApiRequest('POST', path, bodyObj, timeoutSec);
    if (!r.ok) return { ...base, code: r.code || 0, error: r.error || `HTTP ${r.code}`, ...(r.softBlock ? { softBlock: true } : {}) };
    let j = null;
    try { j = JSON.parse(r.text); } catch { j = null; }
    const section = j ? snappshopPlpSection(j) : null;
    if (!section) return { ...base, code: r.code || 200, error: 'snappshop_no_plp_section' };
    const items = Array.isArray(section.items) ? section.items : [];
    snapApixAddProducts(items.length);
    const { html, count } = buildSnappshopListHtml(items);
    const pag = snapIsObj(section.pagination) ? section.pagination : {};
    const totalPages = parseInt(pag.total_pages ?? 0, 10) || 0;
    const totalItems = parseInt(pag.total ?? pag.total_items ?? pag.count ?? pag.items_count ?? 0, 10) || 0;
    return {
      ...base, ok: true, code: r.code || 200, html,
      snappshop_total_pages: totalPages, snappshop_product_count: count,
      snappshop_pagination_total: totalItems,
      snappshop_items_count: items.length,
      snappshop_current_page: parseInt(pag.current_page ?? 0, 10) || 0,
    };
  } catch (err) {
    return { ...base, error: String(err?.message || err) };
  }
}

// ------------------------------------------------------------ top-level fetch_html / smart / for-engine

/**
 * Port of fetch_html() with the Digikala and Snappshop (apix)
 * fast-paths. Marketplace JS shells never reach the direct fetcher
 * when their public APIs answer; failures fall through to a direct
 * web fetch (the shell-quality gates in fetchHtmlSmart still apply).
 */
export async function fetchHtml(url, timeoutSec = 25) {
  if (isDigikalaUrl(url)) {
    const route = digikalaParseTargetRoute(url);
    if (route.ok && route.kind === 'product') {
      const api = await fetchHtmlDigikalaApi(url, timeoutSec, {});
      if (api.ok) return api;
      if (parseInt(api.code ?? 0, 10) === 404) {
        return {
          ok: false,
          error: String(api.error ?? '').trim() !== '' ? String(api.error) : 'Digikala API PDP 404',
          code: 404, url, html: '', mode: 'digikala-api',
        };
      }
      // Fall through to a direct web fetch (SEO/JSON-LD pages).
      const web = await fetchHtmlDirect(url, Math.min(12, timeoutSec));
      if (web.ok && /application\/ld\+json/i.test(web.html)) return web;
      return api;
    }
  }
  if (isSnappshopUrl(url)) {
    const route = snappshopParseRoute(url);
    if (route.ok) {
      const api = await fetchHtmlSnappshopApi(url, timeoutSec);
      if (api.ok) return api;
      if (parseInt(api.code ?? 0, 10) === 404) return api;
      if (api.softBlock) return api; // v10.808: resting is the extractor's job — do not fall through to the shell
      // Fall through to a direct web fetch (JS shell; fetchHtmlSmart
      // applies the jina/render fallbacks from there).
    }
  }
  return fetchHtmlDirect(url, timeoutSec);
}

/** Port of fetch_html_smart(). */
export async function fetchHtmlSmart(url, timeoutSec = 25, cn = null) {
  const rc = renderCfg(cn || {});
  const renderReady = Boolean(rc.enabled) && String(rc.url ?? '') !== '';
  if (!renderReady) {
    const s = await fetchHtml(url, timeoutSec);
    if (s.ok && looksLikeJsShell(s.html)) {
      const jr = await fetchHtmlJinaReader(url, timeoutSec, s);
      if (jr.ok && (parseInt(jr.jina_product_count ?? 0, 10) || 0) > 0) {
        jr.js_shell_detected = true;
        jr.jina_js_fallback = true;
        return jr;
      }
      s.js_shell_detected = true;
      s.jina_error = String(jr.error ?? '');
      s.jina_reader = String(jr.jina_reader ?? '');
      s.jina_reader_via = String(jr.jina_reader_via ?? '');
      s.jina_product_count = parseInt(jr.jina_product_count ?? 0, 10) || 0;
      if (Array.isArray(jr.jina_reader_trace)) s.jina_reader_trace = jr.jina_reader_trace;
      if (Array.isArray(jr.jina_reader_modes)) s.jina_reader_modes = jr.jina_reader_modes;
    }
    return s;
  }
  if (rc.mode === 'js') {
    const r = await fetchHtmlRender(url, rc);
    if (r.ok) return r;
    const s = await fetchHtml(url, timeoutSec);
    s.render_error = String(r.error ?? '');
    return s;
  }
  const s = await fetchHtml(url, timeoutSec);
  if (s.ok && looksLikeJsShell(s.html)) {
    const was = String(s.html ?? '').length;
    const r = await fetchHtmlRender(url, rc);
    if (r.ok && String(r.html ?? '').length > was) {
      r.js_shell_detected = true;
      return r;
    }
    s.js_shell_detected = true;
    s.render_error = String(r.error ?? '');
    const jr = await fetchHtmlJinaReader(url, timeoutSec, s);
    if (jr.ok && (parseInt(jr.jina_product_count ?? 0, 10) || 0) > 0) {
      jr.js_shell_detected = true;
      jr.render_error = String(s.render_error ?? '');
      jr.jina_js_fallback = true;
      return jr;
    }
    return s;
  }
  return s;
}

/** Port of fetch_html_for_engine(). */
export async function fetchHtmlForEngine(url, timeoutSec, engine, sel = {}, cn = null) {
  const e = normalizeExtractionEngine(engine);
  if (e === 'digikala_api') return fetchHtmlDigikalaApi(url, timeoutSec);
  if (e === 'basalam_api') return fetchHtmlBasalamApi(url, timeoutSec);
  if (e === 'snappshop_api') return fetchHtmlSnappshopApi(url, timeoutSec);
  if (isSnappshopUrl(url)) {
    // v10.793: apix first for every snappshop.ir URL (even profiles
    // still set to jina/selectors) — the direct page is a JS shell
    // and jina returns Empty for snappshop from Iranian servers.
    const api = await fetchHtmlSnappshopApi(url, timeoutSec);
    if (api.ok || parseInt(api.code ?? 0, 10) === 404 || api.softBlock) return api;
  }
  if (e === 'jina') return fetchHtmlJinaReader(url, timeoutSec);
  if (!extractionEngineUsesRender(e)) return fetchHtmlSmart(url, timeoutSec, cn);
  const rc = renderCfg(cn || {});
  rc.enabled = true;
  const opts = { driver: extractionEngineRenderDriver(e) };
  if (sel && sel.container) opts.selector = String(sel.container);
  let r = { ok: false, error: 'render not attempted', code: 0, url, html: '' };
  const attempts = Math.max(1, Math.min(3, parseInt(rc.engine_retries ?? 2, 10) || 2));
  let lastAttempt = 0;
  for (let i = 1; i <= attempts; i++) {
    lastAttempt = i;
    r = await fetchHtmlRender(url, rc, opts);
    if (r.ok) {
      r.forced_render_engine = e;
      r.render_attempts = i;
      return r;
    }
    const code = parseInt(r.code ?? 0, 10) || 0;
    const err = String(r.error ?? '').toLowerCase();
    const retryable = [0, 502, 503, 504].includes(code)
      || err.includes('timeout') || err.includes('busy') || err.includes('queue');
    if (!retryable || i >= attempts) break;
    await sleep(i * 1000);
  }
  r.render_attempts = lastAttempt;
  const renderErr = String(r.error ?? '').trim() !== ''
    ? `موتور ${extractionEngineLabel(e)} شکست خورد: ${r.error}`
    : `موتور ${extractionEngineLabel(e)} شکست خورد`;
  r.error = renderErr;
  return r;
}

export { isSnappshopUrl };
