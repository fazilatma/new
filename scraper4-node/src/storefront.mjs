// storefront.mjs — Stage 10: optional standalone storefront (vitrin) at the
// site root + unified login (staff admin/user + customers) + orders.
//
// Port of the PHP standalone-storefront.php contract (v10.778 module):
//  - always active at '/' unless a scraper_code is set (no enable toggle)
//    AND no scraper code is set (request or stored candidates);
//  - public actions keep the PHP names/envelope
//    ({success:true,data:...}): scraper_get_payment_gateways,
//    scraper_get_iran_cities, scraper_calc_shipping, scraper_get_product,
//    scraper_track_event, scraper_neshan_geocode (503),
//    scraper_ai_enrich_one_image (503), scraper_submit_support_chat,
//    scraper_custom_checkout_place_order;
//  - payment callback ?s4_standalone_payment=callback (HMAC sig),
//    torob feed (?torob_feed=1 public, ?s4_torob_products=1 EdDSA JWT).
// Beyond PHP (as requested): customer accounts (phone+password, scrypt)
// with `checkout_require_login` enforcement, and a unified sf_auth login
// that first tries staff (s4 access) then customers.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual, verify as cryptoVerify, createPublicKey } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyCompression } from './httpCompress.mjs';

export const LEGACY_VERSION = '10.819';
const PUBLIC_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'public');
const ORDERS_FILE = 'standalone_orders.json';
const CHAT_FILE = 'standalone_chat.json';
const CUSTOMERS_FILE = 'storefront_customers.json';
const SF_COOKIE = 's4_sf_session';
const ORDERS_KEEP = 500;
const CHAT_KEEP = 1000;

const sha256hex = (s) => createHash('sha256').update(String(s), 'utf8').digest('hex');
const hmacHex = (key, msg) => createHmac('sha256', String(key)).update(String(msg), 'utf8').digest('hex');
function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function nowSec() { return Math.floor(Date.now() / 1000); }
function truthy(v) { return v !== undefined && v !== null && v !== '' && v !== '0' && v !== false; }
function toInt(v, d = 0) { const n = parseInt(v ?? '', 10); return Number.isFinite(n) ? n : d; }
function str(v, max = 1000) {
  const s = (v === null || v === undefined ? '' : String(v)).replace(/<[^>]*>/g, '').trim();
  return [...s].slice(0, max).join('');
}
function num(v) {
  if (typeof v === 'number') return Math.max(0, v);
  let s = String(v ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[٬,\s]/g, '');
  const m = s.match(/[-+]?\d+(?:\.\d+)?/);
  return m ? Math.max(0, parseFloat(m[0])) : 0;
}
function tsOf(v) {
  if (typeof v === 'number') return Math.max(0, Math.trunc(v));
  const s = String(v ?? '').trim();
  if (/^\d{1,12}$/.test(s)) return Math.max(0, parseInt(s, 10) || 0);
  const t = Date.parse(s);
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}
function sendJsonRaw(res, status, obj, headers = {}) {
  const body = JSON.stringify(obj);
  const hdrs = { 'Content-Type': 'application/json; charset=UTF-8', ...headers };
  const outBody = applyCompression(res, hdrs, body);
  res.writeHead(status, hdrs);
  res.end(outBody);
  return true;
}
function sfOk(res, data, status = 200, headers = {}) {
  return sendJsonRaw(res, status, { success: true, data }, headers);
}
function sfErr(res, data, status = 400) {
  return sendJsonRaw(res, status, { success: false, data: String(data) });
}

// --------------------------------------------------------------------------
// config
// --------------------------------------------------------------------------

export function standaloneDefaults() {
  return {
    enabled: false,
    scraper_code: '',
    payment_bridge_secret: '',
    payment_adapters: {},
    shop_title: 'فروشگاه آنلاین',
    shop_subtitle: 'تنوع بی‌نظیر کالاها با تضمین اصالت، سلامت فیزیکی و ارسال سریع به سراسر کشور',
    accent_color: '#ef394e',
    store_template: 'digikala',
    store_palette: 'digikala-red',
    currency_symbol: 'تومان',
    products_per_page: 20,
    show_top_bar: true,
    top_bar_notice: 'ارسال سریع و تضمین اصالت کالا',
    contact_phone: '',
    support_hours: '',
    enamad_html: '',
    show_features_banner: true,
    show_animated_stats: true,
    show_special_badge: true,
    sticky_header: true,
    enable_support_chat: true,
    enable_ai_product_images: false,
    enable_custom_checkout: true,
    checkout_title: 'تسویه حساب امن',
    checkout_note: 'پس از ثبت سفارش، به درگاه پرداخت هدایت می‌شوید یا با شما تماس گرفته می‌شود.',
    checkout_require_login: false,
    checkout_show_gateways: true,
    checkout_show_shipping: true,
    checkout_show_map: false,
    checkout_cod_label: 'پرداخت در محل (COD)',
    checkout_success_msg: 'سفارش شما با موفقیت ثبت شد. از خریدتان سپاسگزاریم!',
    checkout_field_name: true,
    checkout_field_name_req: true,
    checkout_field_phone: true,
    checkout_field_phone_req: true,
    checkout_field_email: true,
    checkout_field_email_req: false,
    checkout_field_province: true,
    checkout_field_province_req: true,
    checkout_field_city: true,
    checkout_field_city_req: true,
    checkout_field_address: true,
    checkout_field_address_req: true,
    checkout_field_postal: true,
    checkout_field_postal_req: false,
    checkout_field_notes: true,
    checkout_field_notes_req: false,
    free_shipping_threshold: 400000,
    shipping_base_post: 45000,
    shipping_base_chapar: 65000,
    shipping_base_tipax: 75000,
    shipping_per_kg: 12000,
    post_shipping_enabled: true,
    chapar_shipping_enabled: true,
    tipax_shipping_enabled: true,
    neshan_api_key: '',
    chat_window_title: 'پشتیبانی آنلاین فروشگاه',
    chat_welcome_message: 'سلام! خوش آمدید 👋 هرگونه سوالی درباره کالاها، قیمت‌ها یا ثبت سفارش دارید بنویسید تا همکاران ما سریعاً پاسخ دهیم.',
    chat_button_position: 'left',
    chat_theme: 'royal-blue',
    chat_button_style: 'pill-label',
  };
}

export function standaloneConfig(cn) {
  const raw = isObj(cn?.standalone_storefront) ? cn.standalone_storefront : {};
  const cfg = { ...standaloneDefaults(), ...raw };
  const adapters = raw.payment_adapters ?? raw.adapters;
  cfg.payment_adapters = (isObj(adapters) || Array.isArray(adapters)) ? adapters : {};
  cfg.enabled = truthy(cfg.enabled) && cfg.enabled !== 'false';
  return cfg;
}

export function standaloneCodeEmpty(cn, q) {
  if (q) {
    for (const k of ['code', 'scraper_code', 's4_code']) {
      if (q.has(k) && String(q.get(k) || '').trim() !== '') return false;
    }
  }
  const candidates = [
    cn?.scraper_code ?? '', cn?.s4_code ?? '', cn?.access_code ?? '',
    isObj(cn?.scraper) ? (cn.scraper.code ?? cn.scraper.scraper_code ?? '') : '',
    isObj(cn?.standalone_storefront) ? (cn.standalone_storefront.scraper_code ?? '') : '',
  ];
  return candidates.every((v) => String(v ?? '').trim() === '');
}

export async function standaloneActive(store, q) {
  // The vitrine is ALWAYS on at '/' — there is no activation toggle.
  // The only gate left is the protective scraper_code: when one is set
  // (stored or supplied in the request), '/' falls back to the scraper
  // admin UI; with no code anywhere, the root is the storefront.
  const cn = await store.loadConnections().catch(() => ({}));
  return standaloneCodeEmpty(cn, q);
}

function nonceSecret(cfg) {
  const s = String(cfg.payment_bridge_secret || '').trim();
  if (s) return s;
  return sha256hex(`standalone-storefront.mjs|${LEGACY_VERSION}`);
}
export function standaloneNonce(cfg) {
  return hmacHex(nonceSecret(cfg), 'standalone-storefront');
}
function nonceValid(cfg, given) {
  const g = String(given || '').trim();
  if (!g) return false;
  const want = Buffer.from(standaloneNonce(cfg), 'utf8');
  const got = Buffer.from(g, 'utf8');
  return want.length === got.length && timingSafeEqual(want, got);
}
function orderSig(cfg, orderId, gateway) {
  return hmacHex(standaloneNonce(cfg), `${orderId}|${gateway}`);
}

function reqBase(req) {
  const headers = req?.headers || {};
  const proto = String(headers['x-forwarded-proto'] || '').split(',')[0].trim()
    || (req?.socket?.encrypted ? 'https' : 'http');
  const host = String(headers.host || '').trim();
  return host ? `${proto}://${host}` : '';
}
function reqHost(req) {
  const u = reqBase(req);
  try { const p = new URL(u); return p.port ? `${p.hostname}:${p.port}` : p.hostname; } catch { return ''; }
}

// --------------------------------------------------------------------------
// catalog (port of s4StandaloneProductRows)
// --------------------------------------------------------------------------

function entryKeyOf(entry, outer) {
  if (Array.isArray(entry) && isObj(entry[1]) && (typeof entry[0] === 'string' || typeof entry[0] === 'number')) {
    return String(entry[0]);
  }
  if (isObj(entry)) return String(entry.key ?? entry.id ?? outer);
  return String(outer);
}
function httpUrl(v) {
  const s = String(v ?? '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}
function imgUrlOf(v, seen) {
  if (Array.isArray(v)) {
    for (const item of v) { const u = imgUrlOf(item, seen); if (u) return u; }
    return null;
  }
  if (typeof v === 'string') {
    let s = v.trim();
    if (s.startsWith('//')) s = 'https:' + s;
    const u = httpUrl(s);
    if (u && !seen.has(u)) { seen.add(u); return u; }
    return null;
  }
  if (isObj(v)) return imgUrlOf(v.src ?? v.url ?? v.href ?? '', seen);
  return null;
}

// Rows are rebuilt from the full profiles file on every call otherwise
// (parse + per-product hashing). Cache the last build keyed by the
// profiles/deleted files' mtime+size and the display currency; any
// save or external edit changes the key and rebuilds. Callers only
// read rows (productForClient copies), so sharing the Map is safe.
let rowsCache = null;
async function profilesCacheKey(store, currency) {
  const parts = [];
  for (const name of ['profiles.json', 'profiles.json.bak', 'profiles_deleted.json']) {
    try {
      const st = await stat(store.filePath(name));
      parts.push(`${st.mtimeMs}:${st.size}`);
    } catch { parts.push('x'); }
  }
  // loadProfiles() falls back to .bak when the main file is unreadable,
  // so its stat is part of the key as well.
  return `${parts.join('|')}|${currency}`;
}

export async function standaloneProductRows(store, cn) {
  const cfg = standaloneConfig(cn);
  const currency = String(cfg.currency_symbol || 'تومان');
  const cacheKey = await profilesCacheKey(store, currency).catch(() => '');
  if (cacheKey && rowsCache && rowsCache.key === cacheKey) return rowsCache.rows;
  const profiles = await store.loadProfiles().catch(() => ({}));
  const rows = new Map();
  if (!isObj(profiles)) return rows;
  for (const [profileKey, profile] of Object.entries(profiles)) {
    if (!isObj(profile) || (!isObj(profile.products) && !Array.isArray(profile.products))) continue;
    const entries = profile.products;
    const isArr = Array.isArray(entries);
    const outers = isArr ? entries.map((_, i) => i) : Object.keys(entries);
    const keyMap = new Map();
    for (const outer of outers) {
      const ek = entryKeyOf(entries[outer], outer);
      if (!keyMap.has(ek)) keyMap.set(ek, []);
      keyMap.get(ek).push(String(outer));
    }
    const order = Array.isArray(profile.productsOrder) ? profile.productsOrder : outers.map(String);
    const ordered = [];
    const used = new Set();
    for (const wanted of order) {
      for (const outer of keyMap.get(String(wanted)) || []) {
        if (!used.has(outer)) { ordered.push(outer); used.add(outer); }
      }
    }
    for (const outer of outers.map(String)) if (!used.has(outer)) ordered.push(outer);
    let profileTs = 0;
    for (const k of ['updatedAt', 'updated_at', 'lastUpdate', 'last_update']) {
      profileTs = Math.max(profileTs, tsOf(profile[k]));
    }
    for (const outer of ordered) {
      const entry = entries[outer];
      const product = Array.isArray(entry) && isObj(entry[1]) ? entry[1] : entry;
      if (!isObj(product)) continue;
      const entryKey = entryKeyOf(entry, outer);
      const title = str(product.title ?? product.name ?? '', 500);
      if (title === '') continue;
      const dupOuters = keyMap.get(entryKey) || [];
      const duplicate = dupOuters.length > 1 ? String(outer) : '';
      const stable = 'sp_' + sha256hex(JSON.stringify([String(profileKey), entryKey, duplicate])).slice(0, 32);
      const price = num(product.final_price ?? product.sale_price ?? product.price ?? product.raw_price ?? 0);
      const old = num(product.old_price ?? product.regular_price ?? product.original_price ?? 0);
      const discount = old > price && price > 0;
      const imageSeen = new Set();
      const gallery = [];
      const firstImg = imgUrlOf(product.image ?? product.img ?? product.image_url ?? product.photo ?? product.thumbnail ?? product._list_image ?? '', imageSeen);
      if (firstImg) gallery.push(firstImg);
      const galleryRaw = Array.isArray(product.gallery) ? product.gallery : (Array.isArray(product.images) ? product.images : (Array.isArray(product.photos) ? product.photos : []));
      for (const g of galleryRaw) {
        const u = imgUrlOf(g, imageSeen);
        if (u && gallery.length < 10) gallery.push(u);
      }
      const image = firstImg || gallery[0] || '';
      let category = product.category ?? product.cat ?? 'عمومی';
      if (Array.isArray(category)) category = category.name ?? category[0] ?? 'عمومی';
      else if (isObj(category)) category = category.name ?? 'عمومی';
      category = str(category, 200) || 'عمومی';
      const description = str(product.description ?? product.long_desc ?? product.longDesc ?? product.desc ?? product.short_desc ?? '', 5000);
      let stock = true;
      if (Object.prototype.hasOwnProperty.call(product, 'in_stock')) {
        const sr = product.in_stock;
        stock = typeof sr === 'boolean' ? sr : !['0', 'false', 'no', 'outofstock', 'out_of_stock'].includes(String(sr).toLowerCase());
      } else if (product.stock !== undefined && product.stock !== null && product.stock !== ''
        && !Number.isNaN(Number(product.stock))) {
        stock = Number(product.stock) > 0;
      } else if (truthy(product.unavailable) || truthy(product.out_of_stock)) {
        stock = false;
      }
      const createdTs = tsOf(product.created_ts ?? product.first_seen_ts ?? product.created_at ?? profileTs) || profileTs;
      const updatedTs = Math.max(createdTs, tsOf(product.updated_ts ?? product.updated_at ?? profileTs) || profileTs);
      rows.set(stable, {
        id: stable,
        stable_id: stable,
        profile_key: String(profileKey),
        entry_key: entryKey,
        key: String(product.key ?? entryKey),
        title,
        price,
        has_price: price > 0,
        price_formatted: price > 0 ? `${fmtNum(price)} ${currency}` : 'برای استعلام',
        old_price: discount ? old : 0,
        old_price_formatted: discount ? `${fmtNum(old)} ${currency}` : '',
        has_discount: discount,
        discount_pct: discount ? Math.round(((old - price) / old) * 100) : 0,
        image,
        gallery,
        category,
        description,
        short_desc: str(product.short_desc ?? product.shortDesc ?? '', 500),
        in_stock: stock,
        torob_in_stock: stock,
        variations_text: str(product.variations_text ?? '', 1000),
        variation_groups: Array.isArray(product.variation_groups) ? product.variation_groups : [],
        source: 'scraper',
        source_label: 'پروفایل اسکرپر',
        created_ts: createdTs,
        updated_ts: updatedTs,
        source_url: httpUrl(product.link ?? product.url ?? ''),
      });
    }
  }
  if (cacheKey) rowsCache = { key: cacheKey, rows };
  return rows;
}

function productForClient(p) {
  const out = { ...p };
  delete out.entry_key;
  delete out.profile_key;
  delete out.source_url;
  return out;
}
function fmtNum(v) {
  return Math.round(Number(v) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
export function formatPrice(cfg, value) {
  const symbol = String(cfg.currency_symbol || 'تومان');
  return value > 0 ? `${fmtNum(value)} ${symbol}` : 'برای استعلام';
}
function amountInRial(cfg, amount) {
  const symbol = String(cfg.currency_symbol || 'تومان').toLowerCase();
  const isRial = ['irr', 'rial', 'ریال'].includes(symbol) || symbol.includes('ریال');
  return Math.round(Math.max(0, amount) * (isRial ? 1 : 10));
}
function isHttpUrl(u) {
  try {
    const p = new URL(String(u || '').trim());
    return (p.protocol === 'http:' || p.protocol === 'https:') && p.hostname !== '';
  } catch { return false; }
}

// --------------------------------------------------------------------------
// shipping + gateways (ports)
// --------------------------------------------------------------------------

export function standaloneShippingMethods(cfg, subtotal = 0) {
  const rows = [];
  const defs = [
    ['post', 'پست پیشتاز', 'post_shipping_enabled', 'shipping_base_post', 'post'],
    ['chapar', 'چاپار', 'chapar_shipping_enabled', 'shipping_base_chapar', 'chapar'],
    ['tipax', 'تیپاکس', 'tipax_shipping_enabled', 'shipping_base_tipax', 'tipax'],
  ];
  const free = Number(cfg.free_shipping_threshold || 0) > 0 && subtotal >= Number(cfg.free_shipping_threshold || 0);
  for (const [id, title, enabledKey, costKey, carrier] of defs) {
    if (cfg[enabledKey] !== undefined && !truthy(cfg[enabledKey])) continue;
    const amount = free ? 0 : Math.max(0, Number(cfg[costKey] || 0));
    rows.push({
      id, title,
      description: free ? 'ارسال رایگان بر اساس حداقل مبلغ سفارش.' : 'برآورد مستقل؛ هزینه نهایی با bridge یا پشتیبانی هماهنگ می‌شود.',
      cost: amount,
      cost_formatted: amount > 0 ? formatPrice(cfg, amount) : 'رایگان',
      source: 'standalone',
      carrier,
    });
  }
  return rows;
}

export const SUPPORTED_ADAPTERS = {
  zarinpal: { title: 'زرین‌پال', aliases: ['zarinpal', 'zarinpal_woocommerce', 'wc_zarinpal'] },
  zibal: { title: 'زیبال', aliases: ['zibal', 'zibal_woocommerce', 'wc_zibal'] },
  torobpay: { title: 'ترب‌پی', aliases: ['torobpay', 'torob_pay', 'wc_torobpay'] },
  digipay: { title: 'دیجی‌پی', aliases: ['digipay', 'wc_digipay'] },
};

export function standaloneAdapterConfig(cfg, id) {
  const meta = SUPPORTED_ADAPTERS[id] || { title: id, aliases: [] };
  // Tolerate a PHP-style LIST of adapters ([{id:'zarinpal',...}]).
  let raw = isObj(cfg.payment_adapters) ? cfg.payment_adapters : {};
  if (Array.isArray(cfg.payment_adapters)) {
    raw = {};
    for (const item of cfg.payment_adapters) {
      if (isObj(item) && typeof item.id === 'string' && item.id !== '') raw[item.id] = item;
    }
  }
  let item = isObj(raw[id]) ? raw[id] : {};
  if (!Object.keys(item).length) {
    for (const alias of meta.aliases) if (isObj(raw[alias])) { item = raw[alias]; break; }
  }
  const out = {
    enabled: false, bridge_url: '', secret: '', title: meta.title,
    merchant_id: '', api_key: '', terminal_id: '', mode: 'bridge',
    ...item,
  };
  if (String(out.bridge_url || '').trim() === '' && String(out.endpoint || '').trim() !== '') out.bridge_url = out.endpoint;
  return out;
}

export function standaloneGatewayList(cfg) {
  const list = [];
  for (const [id, meta] of Object.entries(SUPPORTED_ADAPTERS)) {
    const ac = standaloneAdapterConfig(cfg, id);
    const url = String(ac.bridge_url || '').trim();
    const ready = truthy(ac.enabled) && isHttpUrl(url);
    list.push({
      id,
      title: String(ac.title || meta.title),
      description: ready ? 'درگاه از طریق bridge مستقل آماده است.' : 'در دسترس نیست: bridge و تنظیمات این درگاه در حالت مستقل کامل نشده است.',
      icon: '',
      method_title: meta.title,
      available: ready,
    });
  }
  list.push({
    id: 'cod',
    title: String(cfg.checkout_cod_label || 'پرداخت در محل (COD)'),
    description: 'ثبت سفارش برای هماهنگی و پرداخت هنگام تحویل.',
    icon: '',
    method_title: 'COD',
    available: true,
  });
  return list;
}
function gatewayById(cfg, id) {
  return standaloneGatewayList(cfg).find((g) => g.id === id) || null;
}
export function paymentNotice(cfg) {
  const missing = [];
  for (const [id, meta] of Object.entries(SUPPORTED_ADAPTERS)) {
    const ac = standaloneAdapterConfig(cfg, id);
    if (!truthy(ac.enabled) || !isHttpUrl(String(ac.bridge_url || ''))) missing.push(meta.title);
  }
  return missing.length
    ? 'درگاه‌های مستقلِ آماده: پس از تنظیم bridge قابل استفاده‌اند (' + missing.join('، ') + '). در این حالت هیچ کلاس ووکامرس فرض نمی‌شود.'
    : '';
}

async function httpJsonPost(url, payload, secret = '') {
  if (!isHttpUrl(url)) return { ok: false, error: 'bridge_url نامعتبر است', code: 0 };
  const body = JSON.stringify(payload);
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-S4-Standalone-Adapter': '1',
  };
  const cleanSecret = String(secret || '').replace(/[\r\n]/g, '');
  if (cleanSecret) headers['X-S4-Standalone-Secret'] = cleanSecret;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(url, { method: 'POST', headers, body, signal: ctl.signal, redirect: 'manual' });
    clearTimeout(timer);
    const text = await r.text();
    let decoded = null;
    try { decoded = JSON.parse(text); } catch { decoded = null; }
    if (!isObj(decoded)) return { ok: false, error: 'bridge پاسخ JSON معتبر نداد', code: r.status };
    const payUrl = String(decoded.pay_url ?? decoded.payment_url ?? decoded.data?.pay_url ?? decoded.data?.payment_url ?? '').trim();
    return {
      ok: r.status >= 200 && r.status < 300 && truthy(decoded.ok) && payUrl !== '',
      code: r.status, pay_url: payUrl, body: decoded,
      error: String(decoded.error ?? decoded.message ?? ''),
    };
  } catch (e) {
    return { ok: false, error: String(e?.message || e), code: 0 };
  }
}

// --------------------------------------------------------------------------
// orders + chat storage
// --------------------------------------------------------------------------

async function readOrders(store) {
  const d = await store.readJsonRaw(ORDERS_FILE).catch(() => null);
  return isObj(d) ? d : {};
}
async function writeOrders(store, orders) {
  await store.writeJson(ORDERS_FILE, orders);
  try { await chmod(store.filePath(ORDERS_FILE), 0o600); } catch { /* ignore */ }
}
async function readChatLog(store) {
  const d = await store.readJsonRaw(CHAT_FILE).catch(() => null);
  return Array.isArray(d) ? d : [];
}
async function writeChatLog(store, log) {
  await store.writeJson(CHAT_FILE, log.slice(-CHAT_KEEP));
  try { await chmod(store.filePath(CHAT_FILE), 0o600); } catch { /* ignore */ }
}

// --------------------------------------------------------------------------
// customers (phone + password, scrypt)
// --------------------------------------------------------------------------

function normalizePhone(v) {
  let s = String(v ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[\s()\-]/g, '');
  if (s.startsWith('+98')) s = '0' + s.slice(3);
  else if (s.startsWith('98') && s.length === 12) s = '0' + s.slice(2);
  return s;
}
function hashCustomerPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(password), salt, 64);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}
function verifyCustomerPassword(password, saltHex, hashHex) {
  try {
    const hash = scryptSync(String(password), Buffer.from(saltHex, 'hex'), 64);
    const want = Buffer.from(hashHex, 'hex');
    return hash.length === want.length && timingSafeEqual(hash, want);
  } catch { return false; }
}
async function readCustomers(store) {
  const d = await store.readJsonRaw(CUSTOMERS_FILE).catch(() => null);
  const out = isObj(d) ? d : { customers: {}, sessions: {} };
  if (!isObj(out.customers)) out.customers = {};
  if (!isObj(out.sessions)) out.sessions = {};
  return out;
}
async function writeCustomers(store, data) {
  await store.writeJson(CUSTOMERS_FILE, data);
  try { await chmod(store.filePath(CUSTOMERS_FILE), 0o600); } catch { /* ignore */ }
}
function sfCookieHeader(token, req) {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const secure = proto === 'https' || req?.socket?.encrypted ? '; Secure' : '';
  if (!token) return `${SF_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  return `${SF_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${secure}`;
}
function sfTokenFromRequest(req) {
  const cookie = String(req?.headers?.cookie || '');
  for (const part of cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SF_COOKIE) return rest.join('=').trim();
  }
  return '';
}
async function currentCustomer(store, req) {
  const token = sfTokenFromRequest(req);
  if (!token) return null;
  const data = await readCustomers(store);
  const sess = data.sessions[sha256hex(token)];
  if (!isObj(sess)) return null;
  const cust = data.customers[String(sess.phone || '')];
  if (!isObj(cust)) return null;
  return { name: String(cust.name || ''), phone: String(cust.phone || sess.phone || '') };
}
async function issueCustomerSession(store, phone) {
  const token = randomBytes(32).toString('base64url');
  await store.withLock(CUSTOMERS_FILE, async () => {
    const data = await readCustomers(store);
    data.sessions[sha256hex(token)] = { phone, created_at: nowSec(), last_seen_at: nowSec() };
    // prune sessions older than 45 days / cap 5000
    const cutoff = nowSec() - 45 * 86400;
    for (const [k, v] of Object.entries(data.sessions)) {
      if (!isObj(v) || toInt(v.created_at, 0) < cutoff) delete data.sessions[k];
    }
    const keys = Object.keys(data.sessions);
    if (keys.length > 5000) for (const k of keys.slice(0, keys.length - 5000)) delete data.sessions[k];
    await writeCustomers(store, data);
  });
  return token;
}

// --------------------------------------------------------------------------
// staff identity via AccessManager
// --------------------------------------------------------------------------

async function currentStaff(access, req) {
  if (!access || typeof access.tokenFromRequest !== 'function') return null;
  try {
    const accessData = await access.loadAccess();
    const user = access.currentUser(accessData, access.tokenFromRequest(req));
    if (!user) return null;
    return {
      username: String(user.username || ''),
      display_name: String(user.display_name || user.username || ''),
      role: String(user.role || 'user'),
    };
  } catch { return null; }
}

// --------------------------------------------------------------------------
// order placement (port of s4StandalonePlaceOrder) + customer login binding
// --------------------------------------------------------------------------

async function placeOrder(store, cfg, fields, req) {
  if (nonceValid(cfg, fields.nonce) !== true) {
    return { status: 403, payload: { success: false, data: 'نشست پرداخت نامعتبر یا منقضی شده است. صفحه را تازه کنید.' } };
  }
  let items = [];
  try { items = JSON.parse(String(fields.items || '[]')); } catch { items = []; }
  if (!Array.isArray(items) || !items.length) {
    return { status: 422, payload: { success: false, data: 'سبد خرید خالی است.' } };
  }
  const cust = await currentCustomer(store, req);
  if (truthy(cfg.checkout_require_login) && !cust) {
    return { status: 401, payload: { success: false, data: 'برای ثبت سفارش ابتدا وارد حساب مشتری شوید.' } };
  }
  const rows = await standaloneProductRows(store, await store.loadConnections().catch(() => ({})));
  const clean = [];
  let total = 0;
  for (const item of items.slice(0, 50)) {
    if (!isObj(item)) continue;
    const id = str(item.id ?? '', 150);
    const p = rows.get(id);
    if (!p) return { status: 422, payload: { success: false, data: 'یکی از کالاهای سبد دیگر در پروفایل‌ها نیست. صفحه را تازه کنید.' } };
    const qty = Math.max(1, Math.min(99, toInt(item.qty, 1) || 1));
    const unit = Number(p.price || 0);
    if (unit <= 0) return { status: 422, payload: { success: false, data: `کالای «${p.title}» قیمت قابل پرداخت ندارد.` } };
    total += unit * qty;
    clean.push({
      id, title: p.title, price: unit,
      price_formatted: formatPrice(cfg, unit),
      qty, image: p.image, profile_key: p.profile_key,
    });
  }
  if (!clean.length) return { status: 422, payload: { success: false, data: 'سبد خرید معتبر نیست.' } };
  const customer = {};
  for (const key of ['name', 'phone', 'email', 'province', 'city', 'address', 'postal', 'notes', 'lat', 'lng']) {
    customer[key] = str(fields[key] ?? '', key === 'address' || key === 'notes' ? 2000 : 300);
  }
  if (cust) {
    if (!customer.name) customer.name = cust.name;
    if (!customer.phone) customer.phone = cust.phone;
    customer.customer_phone = cust.phone;
  }
  customer.phone = normalizePhone(customer.phone);
  const required = {
    name: 'checkout_field_name_req', phone: 'checkout_field_phone_req',
    province: 'checkout_field_province_req', city: 'checkout_field_city_req',
    address: 'checkout_field_address_req',
  };
  for (const [field, setting] of Object.entries(required)) {
    const reqFlag = cfg[setting] === undefined ? true : truthy(cfg[setting]);
    if (reqFlag && !customer[field]) {
      return { status: 422, payload: { success: false, data: `لطفاً فیلد سفارش را تکمیل کنید: ${field}` } };
    }
  }
  const shippingMethodId = str(fields.shipping_method ?? '', 50).toLowerCase();
  const shippingRows = standaloneShippingMethods(cfg, total);
  let ship = 0;
  if (shippingMethodId !== '') {
    const row = shippingRows.find((r) => r.id === shippingMethodId);
    if (!row) return { status: 422, payload: { success: false, data: 'روش ارسال انتخاب‌شده معتبر نیست.' } };
    ship = Number(row.cost || 0);
  } else if (truthy(cfg.checkout_show_shipping) && shippingRows.length) {
    return { status: 422, payload: { success: false, data: 'روش ارسال را انتخاب کنید.' } };
  }
  const gatewayId = str(fields.payment_method ?? 'cod', 50).toLowerCase();
  const gateway = gatewayById(cfg, gatewayId);
  if (!gateway || !gateway.available) {
    return { status: 422, payload: { success: false, data: 'این درگاه در حالت مستقل آماده نیست. از تنظیمات bridge آن را فعال کنید.' } };
  }
  const nonce = standaloneNonce(cfg);
  const orderId = 's4o_' + new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14) + '_' + sha256hex(`${Date.now()}|${Math.random()}`).slice(0, 10);
  const orderKey = hmacHex(nonce, orderId).slice(0, 32);
  const order = {
    id: orderId,
    order_key: orderKey,
    status: gatewayId === 'cod' ? 'pending_manual_payment' : 'awaiting_payment',
    items: clean,
    customer,
    subtotal: total,
    shipping_method: shippingMethodId,
    shipping_cost: ship,
    total: total + ship,
    payment_method: gatewayId,
    payment_title: gateway.title,
    created_at: nowSec(),
  };
  const saved = await store.withLock(ORDERS_FILE, async () => {
    const orders = await readOrders(store);
    orders[orderId] = order;
    const keys = Object.keys(orders);
    if (keys.length > ORDERS_KEEP) for (const k of keys.slice(0, keys.length - ORDERS_KEEP)) delete orders[k];
    await writeOrders(store, orders);
    return true;
  }).catch(() => false);
  if (!saved) return { status: 500, payload: { success: false, data: 'ذخیره سفارش ممکن نشد.' } };
  const grand = total + ship;
  if (gatewayId === 'cod') {
    return {
      status: 200,
      payload: {
        success: true,
        data: {
          order_id: orderId, order_key: orderKey,
          total: grand, total_formatted: formatPrice(cfg, grand),
          payment_method: 'cod', payment_title: gateway.title,
          needs_payment: false, message: String(cfg.checkout_success_msg || ''),
        },
      },
    };
  }
  const adapter = standaloneAdapterConfig(cfg, gatewayId);
  const sig = orderSig(cfg, orderId, gatewayId);
  const base = reqBase(req);
  const bridgePayload = {
    protocol: 's4-standalone-payment-v1',
    adapter: gatewayId,
    order_id: orderId,
    order_key: orderKey,
    amount: amountInRial(cfg, grand),
    amount_unit: 'IRR',
    currency_display: String(cfg.currency_symbol || 'تومان'),
    items: clean,
    customer,
    subtotal: total,
    shipping_cost: ship,
    total: grand,
    return_url: `${base}/?s4_standalone_payment=callback&order=${encodeURIComponent(orderId)}&gateway=${encodeURIComponent(gatewayId)}&sig=${encodeURIComponent(sig)}`,
  };
  for (const k of ['merchant_id', 'api_key', 'terminal_id']) {
    if (String(adapter[k] || '').trim() !== '') bridgePayload[k] = String(adapter[k]);
  }
  const res2 = await httpJsonPost(
    String(adapter.bridge_url || '').trim(),
    bridgePayload,
    String(adapter.secret || cfg.payment_bridge_secret || ''),
  );
  if (!res2.ok || !isHttpUrl(res2.pay_url)) {
    await store.withLock(ORDERS_FILE, async () => {
      const orders = await readOrders(store);
      if (orders[orderId]) {
        orders[orderId].status = 'payment_bridge_failed';
        orders[orderId].bridge_error = str(res2.error || 'bridge failed', 500);
        await writeOrders(store, orders);
      }
    }).catch(() => {});
    return { status: 502, payload: { success: false, data: `درگاه ${gateway.title} پاسخ پرداخت نداد. سفارش شما ایجاد شده است: ${orderId}` } };
  }
  await store.withLock(ORDERS_FILE, async () => {
    const orders = await readOrders(store);
    if (orders[orderId]) {
      orders[orderId].pay_url = res2.pay_url;
      await writeOrders(store, orders);
    }
  }).catch(() => {});
  return {
    status: 200,
    payload: {
      success: true,
      data: {
        order_id: orderId, order_key: orderKey,
        total: grand, total_formatted: formatPrice(cfg, grand),
        payment_method: gatewayId, payment_title: gateway.title,
        pay_url: res2.pay_url, needs_payment: true,
      },
    },
  };
}

async function paymentCallback(store, cfg, q, fields, res) {
  const orderId = str(q.get('order') ?? fields?.order_id ?? '', 100);
  const gateway = str(q.get('gateway') ?? fields?.gateway ?? '', 40).toLowerCase();
  const sig = String(q.get('sig') ?? fields?.sig ?? '').trim();
  const expected = orderSig(cfg, orderId, gateway);
  const sigOk = sig.length === expected.length
    && timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expected, 'utf8'));
  if (!orderId || !gateway || !sig || !sigOk) return sfErr(res, 'callback نامعتبر است', 403);
  let found = null;
  await store.withLock(ORDERS_FILE, async () => {
    const orders = await readOrders(store);
    const ord = orders[orderId];
    if (!isObj(ord)) { found = 'missing'; return; }
    if (String(ord.payment_method || '') !== gateway || !gatewayById(cfg, gateway)) { found = 'mismatch'; return; }
    const status = str(q.get('status') ?? fields?.status ?? 'success', 30).toLowerCase();
    const success = ['1', 'true', 'ok', 'success', 'paid', 'completed'].includes(status);
    ord.status = success ? 'paid' : 'payment_failed';
    ord.paid_at = success ? nowSec() : 0;
    ord.gateway_callback = { at: nowSec(), success };
    found = 'ok';
    await writeOrders(store, orders);
  }).catch(() => { found = 'missing'; });
  if (found === 'missing') return sfErr(res, 'سفارش یافت نشد', 404);
  if (found !== 'ok') return sfErr(res, 'درگاه callback با سفارش همخوان نیست', 409);
  const orders = await readOrders(store);
  const success = String(orders[orderId]?.status || '') === 'paid';
  const target = `/?s4_paid=${success ? 1 : 0}&s4_order=${encodeURIComponent(orderId)}&s4_gateway=${encodeURIComponent(gateway)}&s4_sig=${encodeURIComponent(sig)}`;
  res.writeHead(303, { Location: target });
  res.end();
  return true;
}

async function paidOrderAsync(store, cfg, q) {
  if (String(q.get('s4_paid') || '') !== '1') return null;
  const orderId = str(q.get('s4_order') ?? '', 100);
  const gateway = str(q.get('s4_gateway') ?? '', 40).toLowerCase();
  const sig = String(q.get('s4_sig') || '').trim();
  if (!orderId || !gateway || !sig) return null;
  const expected = orderSig(cfg, orderId, gateway);
  if (!(sig.length === expected.length && timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expected, 'utf8')))) return null;
  const orders = await readOrders(store);
  const ord = orders[orderId];
  if (!isObj(ord)) return null;
  if (String(ord.status || '') !== 'paid' || String(ord.payment_method || '') !== gateway) return null;
  return {
    order_id: orderId,
    order_key: String(ord.order_key || ''),
    total: Number(ord.total || 0),
    total_formatted: formatPrice(cfg, Number(ord.total || 0)),
    payment_method: gateway,
    payment_title: String(ord.payment_title || gateway),
    message: String(cfg.checkout_success_msg || 'سفارش شما با موفقیت تکمیل شد.'),
    paid: true,
  };
}

// --------------------------------------------------------------------------
// torob feed
// --------------------------------------------------------------------------

const TOROB_ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
function torobJwtValid(jwt, version, audience) {
  if (version !== '1' || jwt.length > 8192 || !audience) return false;
  const parts = jwt.split('.');
  if (parts.length !== 3) return false;
  const decode = (v) => {
    if (!v || !/^[A-Za-z0-9_-]+$/.test(v)) return null;
    const buf = Buffer.from(v.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const re = buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return re === v ? buf : null;
  };
  const headRaw = decode(parts[0]);
  const claimsRaw = decode(parts[1]);
  const sig = decode(parts[2]);
  if (!headRaw || !claimsRaw || !sig || sig.length !== 64) return false;
  let head; let claims;
  try { head = JSON.parse(headRaw.toString('utf8')); claims = JSON.parse(claimsRaw.toString('utf8')); } catch { return false; }
  if (!isObj(head) || !isObj(claims) || head.alg !== 'EdDSA' || head.typ !== 'JWT' || head.v !== 1) return false;
  const rawKey = Buffer.from('t6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=', 'base64');
  if (rawKey.length !== 32) return false;
  let pub;
  try {
    pub = createPublicKey({ key: Buffer.concat([TOROB_ED25519_SPKI_PREFIX, rawKey]), format: 'der', type: 'spki' });
  } catch { return false; }
  let ok = false;
  try { ok = cryptoVerify(null, Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8'), pub, sig); } catch { ok = false; }
  if (!ok) return false;
  const now = nowSec();
  return Number.isInteger(claims.exp) && Number.isInteger(claims.nbf)
    && typeof claims.aud === 'string'
    && claims.exp > now && claims.nbf <= now && claims.aud === audience;
}

function torobItem(cfg, p, base) {
  const price = Number(p.price || 0);
  const available = !!p.in_stock && price > 0;
  const seen = new Set();
  const images = [];
  for (const img of [p.image || '', ...(Array.isArray(p.gallery) ? p.gallery : [])]) {
    const u = httpUrl(img);
    if (u && !seen.has(u)) { seen.add(u); images.push(u); }
  }
  const added = Math.max(0, toInt(p.created_ts, 0));
  const updated = Math.max(added, toInt(p.updated_ts, added));
  return {
    page_unique: String(p.stable_id),
    page_url: base ? `${base}/?product=${encodeURIComponent(String(p.stable_id))}` : '',
    title: String(p.title || ''),
    current_price: available ? amountInRial(cfg, price) : 0,
    availability: available,
    category_name: String(p.category || 'عمومی'),
    image_links: images,
    spec: {},
    short_desc: String(p.short_desc || p.description || ''),
    date_added: new Date((added > 0 ? added : 1) * 1000).toISOString(),
    date_updated: new Date((updated > 0 ? updated : 1) * 1000).toISOString(),
  };
}

async function torobEndpoint(store, cfg, q, fields, res, req) {
  const isFeed = q.has('torob_feed');
  const base = reqBase(req);
  if (!isFeed) {
    const token = String(req?.headers?.['x-torob-token'] || '');
    const version = String(req?.headers?.['x-torob-token-version'] || '');
    const host = reqHost(req);
    if (!host || !torobJwtValid(token, version, host)) {
      return sendJsonRaw(res, 401, { error: 'Invalid Torob token.' });
    }
  }
  const rows = await standaloneProductRows(store, await store.loadConnections().catch(() => ({})));
  const items = new Map();
  for (const p of rows.values()) items.set(String(p.stable_id), torobItem(cfg, p, base));
  if (isFeed) {
    return sendJsonRaw(res, 200, { api_version: 'torob_api_v3', total: items.size, products: [...items.values()] });
  }
  let body = fields?._rawJson;
  if (!isObj(body)) {
    return sendJsonRaw(res, 400, { error: 'Invalid request.' });
  }
  const allowed = ['page_urls', 'page_uniques', 'page', 'sort', 'cursor'];
  if (Object.keys(body).some((k) => !allowed.includes(k))) return sendJsonRaw(res, 400, { error: 'Invalid parameters.' });
  const sortIds = (ids, field) => {
    const times = new Map();
    for (const p of rows.values()) times.set(String(p.stable_id), Math.max(0, toInt(p[field], 0)));
    return [...ids].sort((a, b) => (times.get(b) || 0) - (times.get(a) || 0) || (a < b ? 1 : a > b ? -1 : 0));
  };
  const urlMode = Object.prototype.hasOwnProperty.call(body, 'page_urls');
  const idMode = Object.prototype.hasOwnProperty.call(body, 'page_uniques');
  let list = [];
  let current = 1;
  let next = null;
  let total = 0;
  let max = 1;
  if (urlMode || idMode) {
    if (urlMode === idMode || Object.keys(body).length !== 1) return sendJsonRaw(res, 400, { error: 'Choose one request mode.' });
    const values = body[urlMode ? 'page_urls' : 'page_uniques'];
    if (!Array.isArray(values) || !values.length || values.length > 1000) return sendJsonRaw(res, 400, { error: 'Invalid lookup list.' });
    const wanted = new Set();
    for (const v of values) {
      if (typeof v !== 'string' || v.length > 1500) return sendJsonRaw(res, 400, { error: 'Invalid lookup.' });
      wanted.add(v);
    }
    if (idMode) {
      for (const id of wanted) if (items.has(id)) list.push(items.get(id));
    } else {
      for (const [id, it] of items.entries()) if (wanted.has(it.page_url)) list.push(it);
    }
    total = list.length;
    max = Math.max(1, Math.ceil(total / 100));
  } else {
    const sort = body.sort ?? '';
    if (!['date_added_desc', 'date_updated_desc', 'product_id_desc'].includes(sort)) return sendJsonRaw(res, 400, { error: 'Invalid sort.' });
    let ids = [...items.keys()];
    ids = sort === 'date_added_desc' ? sortIds(ids, 'created_ts')
      : sort === 'date_updated_desc' ? sortIds(ids, 'updated_ts')
        : ids.sort().reverse();
    if (Object.prototype.hasOwnProperty.call(body, 'page')) {
      if (Object.keys(body).length !== 2 || !Number.isInteger(body.page) || body.page < 1) return sendJsonRaw(res, 400, { error: 'Invalid page.' });
      current = body.page;
      total = ids.length;
      max = Math.max(1, Math.ceil(total / 100));
      const selected = current > max ? [] : ids.slice((current - 1) * 100, current * 100);
      for (const id of selected) if (items.has(id)) list.push(items.get(id));
    } else {
      if (sort !== 'product_id_desc' || Object.keys(body).length > 2
        || (body.cursor !== undefined && (typeof body.cursor !== 'string' || !/^sp_[a-f0-9]{32}$/.test(body.cursor)))) {
        return sendJsonRaw(res, 400, { error: 'Invalid cursor.' });
      }
      const cursor = String(body.cursor ?? '');
      current = null; total = null; max = null;
      for (const id of ids) {
        if (cursor !== '' && id >= cursor) continue;
        list.push(items.get(id));
        if (list.length > 100) { list.pop(); next = list.length ? list[list.length - 1].page_unique : null; break; }
      }
    }
  }
  for (const it of list) it.spec = {};
  return sendJsonRaw(res, 200, { api_version: 'torob_api_v3', current_page: current, total, max_pages: max, next_cursor: next, products: list });
}

// --------------------------------------------------------------------------
// page render
// --------------------------------------------------------------------------

let templateCache = null;
async function loadTemplate() {
  const path = join(PUBLIC_DIR, 'storefront.html');
  if (templateCache && templateCache.path === path) return templateCache.body;
  const body = await readFile(path, 'utf8');
  templateCache = { path, body };
  return body;
}

export function bootSettings(cfg) {
  const b = (k, d) => (cfg[k] === undefined ? d : cfg[k]);
  return {
    shop_title: String(cfg.shop_title || ''),
    shop_subtitle: String(cfg.shop_subtitle || ''),
    accent_color: String(cfg.accent_color || '#ef394e'),
    currency_symbol: String(cfg.currency_symbol || 'تومان'),
    contact_phone: String(cfg.contact_phone || ''),
    support_hours: String(cfg.support_hours || ''),
    enamad_html: String(cfg.enamad_html || ''),
    top_bar_notice: String(cfg.top_bar_notice || ''),
    show_top_bar: truthy(b('show_top_bar', true)),
    show_features_banner: truthy(b('show_features_banner', true)),
    show_animated_stats: truthy(b('show_animated_stats', true)),
    show_special_badge: truthy(b('show_special_badge', true)),
    sticky_header: truthy(b('sticky_header', true)),
    default_column_layout: '1',
    products_per_page: Math.max(1, toInt(cfg.products_per_page, 20) || 20),
    store_template: String(cfg.store_template || 'digikala'),
    store_palette: String(cfg.store_palette || 'digikala-red'),
    enable_custom_checkout: truthy(b('enable_custom_checkout', true)),
    checkout_title: String(cfg.checkout_title || ''),
    checkout_note: String(cfg.checkout_note || ''),
    checkout_require_login: truthy(cfg.checkout_require_login),
    checkout_field_name: truthy(b('checkout_field_name', true)),
    checkout_field_name_req: truthy(b('checkout_field_name_req', true)),
    checkout_field_phone: truthy(b('checkout_field_phone', true)),
    checkout_field_phone_req: truthy(b('checkout_field_phone_req', true)),
    checkout_field_email: truthy(b('checkout_field_email', true)),
    checkout_field_email_req: truthy(cfg.checkout_field_email_req),
    checkout_field_province: truthy(b('checkout_field_province', true)),
    checkout_field_province_req: truthy(b('checkout_field_province_req', true)),
    checkout_field_city: truthy(b('checkout_field_city', true)),
    checkout_field_city_req: truthy(b('checkout_field_city_req', true)),
    checkout_field_address: truthy(b('checkout_field_address', true)),
    checkout_field_address_req: truthy(b('checkout_field_address_req', true)),
    checkout_field_postal: truthy(b('checkout_field_postal', true)),
    checkout_field_postal_req: truthy(cfg.checkout_field_postal_req),
    checkout_field_notes: truthy(b('checkout_field_notes', true)),
    checkout_field_notes_req: truthy(cfg.checkout_field_notes_req),
    checkout_show_gateways: truthy(b('checkout_show_gateways', true)),
    checkout_cod_label: String(cfg.checkout_cod_label || ''),
    checkout_success_msg: String(cfg.checkout_success_msg || ''),
    checkout_show_shipping: truthy(b('checkout_show_shipping', true)),
    checkout_show_map: false,
    neshan_api_key_set: false,
    enable_ai_product_images: false,
    enable_support_chat: truthy(b('enable_support_chat', true)),
    chat_theme: String(cfg.chat_theme || 'royal-blue'),
    chat_button_style: String(cfg.chat_button_style || 'pill-label'),
    chat_button_position: String(cfg.chat_button_position || 'left'),
    chat_window_title: String(cfg.chat_window_title || ''),
    chat_welcome_message: String(cfg.chat_welcome_message || ''),
    free_shipping_threshold: Number(cfg.free_shipping_threshold || 0),
    catalog_source: 'scraper',
  };
}

// --------------------------------------------------------------------------
// Public storefront image proxy (v10.819)
// Marketplace CDNs frequently refuse cross-origin <img> loads (Referer /
// hotlink checks) and http:// images are blocked as mixed content on an
// https:// shop, so direct product images silently degrade to the
// placeholder in the vitrine. The admin panel already solves this with
// its server-side ?image_proxy= fetch; the public vitrine gets the same
// treatment via ?s4_sf_img=, with SSRF guards against private hosts.
// --------------------------------------------------------------------------

const SF_IMG_MAX_BYTES = 12 * 1024 * 1024;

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
  if (a === 169 && b === 254) return true;             // link-local
  if (a === 172 && b >= 16 && b <= 31) return true;    // 172.16/12
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15 benchmarking
  if (a >= 224) return true;                           // multicast/reserved
  return false;
}

// Returns the normalized URL when the proxy may fetch it, else ''.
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

function sfDetectImageMime(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return 'image/png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  const head = bytes.toString('utf8', 0, 256).trimStart();
  if (head.startsWith('<svg') || head.startsWith('<?xml')) return 'image/svg+xml';
  return null;
}

async function serveStorefrontImage(q, res) {
  const fail = (code, msg) => { sfErr(res, msg, code); return true; };
  let url = sfImgProxyAllowedUrl(q.get('s4_sf_img'));
  if (!url) return fail(403, 'image url not allowed');
  let bytes = null;
  let upstreamType = null;
  for (let hop = 0; hop <= 3; hop++) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(url, {
        signal: ctl.signal, redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          Referer: url,
        },
      });
      clearTimeout(timer);
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location') || '';
        const next = loc ? sfImgProxyAllowedUrl(new URL(loc, url).toString()) : '';
        if (!next || hop === 3) return fail(404, 'image fetch failed');
        url = next;
        continue;
      }
      upstreamType = r.headers.get('content-type') || null;
      if (!r.ok) return fail(404, 'image fetch failed');
      const declared = Number(r.headers.get('content-length') || 0);
      if (declared > SF_IMG_MAX_BYTES) return fail(413, 'image too large');
      bytes = Buffer.from(await r.arrayBuffer());
      break;
    } catch { return fail(404, 'image fetch failed'); }
  }
  if (!bytes || bytes.length === 0) return fail(404, 'empty image');
  if (bytes.length > SF_IMG_MAX_BYTES) return fail(413, 'image too large');
  const type = sfDetectImageMime(bytes) || upstreamType || '';
  if (!type.startsWith('image/')) return fail(404, 'not an image');
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': 'public, max-age=86400',
    'Content-Length': bytes.length,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(bytes);
  return true;
}

async function renderStorefrontPage(store, access, q, res, req) {
  const cn = await store.loadConnections().catch(() => ({}));
  const cfg = standaloneConfig(cn);
  const rows = await standaloneProductRows(store, cn);
  const products = [...rows.values()].map(productForClient);
  const base = reqBase(req);
  const requested = str(q.get('product') ?? '', 150);
  const pageProduct = requested ? rows.get(requested) : null;
  const staff = await currentStaff(access, req);
  const nonce = standaloneNonce(cfg);
  let assetVersion = '';
  try {
    const tpl = await loadTemplate();
    assetVersion = sha256hex(tpl).slice(0, 16);
  } catch { assetVersion = ''; }
  const boot = {
    mode: 'standalone',
    settings: bootSettings(cfg),
    products,
    ajax: {
      ajaxUrl: base ? `${base}/?s4_standalone=1` : '/?s4_standalone=1',
      cartNonce: nonce,
      chatNonce: nonce,
      checkoutUrl: base ? `${base}/?s4_standalone=1` : '/?s4_standalone=1',
    },
    gateways: standaloneGatewayList(cfg),
    paid_order: await paidOrderAsync(store, cfg, q),
    meta: {
      version: LEGACY_VERSION,
      asset_ver: assetVersion,
      engine: 'node',
      count: products.length,
      total_count: products.length,
      catalog_source: 'scraper',
      scraper_count: products.length,
      woo_count: 0,
      is_admin: !!staff && staff.role === 'admin',
      standalone: true,
      payment_notice: paymentNotice(cfg),
    },
    me: {
      customer: await currentCustomer(store, req).catch(() => null),
      staff,
    },
  };
  let tpl;
  try { tpl = await loadTemplate(); } catch {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=UTF-8' });
    res.end('storefront template unavailable');
    return true;
  }
  const json = JSON.stringify(boot)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/'/g, '\\u0027').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const title = pageProduct ? `${pageProduct.title} | ${cfg.shop_title}` : String(cfg.shop_title || '');
  const desc = pageProduct ? str(pageProduct.description || '', 500) : String(cfg.shop_subtitle || '');
  let ldJson = '';
  if (pageProduct) {
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: pageProduct.title,
      description: pageProduct.description || pageProduct.short_desc || '',
      sku: pageProduct.stable_id,
      category: pageProduct.category || 'عمومی',
    };
    if (pageProduct.image) ld.image = pageProduct.image;
    const price = num(pageProduct.price ?? 0);
    if (price > 0) {
      ld.offers = {
        '@type': 'Offer',
        url: `${base}/?product=${encodeURIComponent(String(pageProduct.stable_id))}`,
        priceCurrency: /ریال|irr|rial/i.test(String(cfg.currency_symbol || '')) ? 'IRR' : 'IRT',
        price,
        availability: pageProduct.in_stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      };
    }
    ldJson = '<script type="application/ld+json">'
      + JSON.stringify(ld).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
      + '</script>\n';
  }
  const html = tpl
    .split('%%BOOT_JSON%%').join(json)
    .split('%%PAGE_TITLE%%').join(esc(title))
    .split('%%PAGE_DESC%%').join(esc(desc))
    .split('</head>').join(ldJson + '</head>');
  const pageHeaders = {
    'Content-Type': 'text/html; charset=UTF-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    'X-S4-Storefront': 'standalone-node',
  };
  const outHtml = applyCompression(res, pageHeaders, html);
  res.writeHead(200, pageHeaders);
  res.end(outHtml);
  return true;
}

// --------------------------------------------------------------------------
// auth (sf_auth) + me/orders
// --------------------------------------------------------------------------

async function handleSfAuth(store, access, q, fields, res, req) {
  const act = str(fields.sf_auth ?? q.get('sf_auth') ?? '', 30).toLowerCase();
  if (act === 'register') {
    const name = str(fields.name ?? '', 120);
    const phone = normalizePhone(fields.phone ?? '');
    const password = String(fields.password ?? '');
    if (!name) return sfErr(res, 'نام و نام خانوادگی را وارد کنید.', 422);
    if (!/^\d{10,15}$/.test(phone)) return sfErr(res, 'شماره موبایل معتبر نیست.', 422);
    if (password.length < 4) return sfErr(res, 'رمز عبور باید حداقل ۴ نویسه باشد.', 422);
    let token = null;
    let created = null;
    const dup = await store.withLock(CUSTOMERS_FILE, async () => {
      const data = await readCustomers(store);
      if (data.customers[phone]) return true;
      const { salt, hash } = hashCustomerPassword(password);
      data.customers[phone] = { name, phone, salt, hash: hash, created_at: nowSec() };
      await writeCustomers(store, data);
      created = { name, phone };
      return false;
    }).catch(() => 'error');
    if (dup === 'error') return sfErr(res, 'ذخیره حساب مشتری ممکن نشد.', 500);
    if (dup) return sfErr(res, 'حسابی با این شماره موبایل از قبل ثبت شده است. وارد شوید.', 409);
    token = await issueCustomerSession(store, phone);
    return sfOk(res, { kind: 'customer', customer: created, redirect: '/' }, 200, { 'Set-Cookie': sfCookieHeader(token, req) });
  }
  if (act === 'login') {
    const identifier = str(fields.username ?? fields.phone ?? fields.identifier ?? '', 120);
    const password = String(fields.password ?? '');
    // 1) staff (admin/user/...) via the access manager when enabled.
    if (access && identifier && typeof access.handleAction === 'function') {
      try {
        const out = await access.handleAction('login', { username: identifier, password }, req);
        if (out?.status === 200 && out.payload?.ok) {
          const role = String(out.payload.user?.role || 'user');
          const headers = out.setCookie ? { 'Set-Cookie': out.setCookie } : {};
          return sfOk(res, {
            kind: 'staff',
            role,
            user: { username: String(out.payload.user?.username || ''), display_name: String(out.payload.user?.display_name || '') },
            redirect: '/admin',
          }, 200, headers);
        }
      } catch { /* fall through to customer */ }
    }
    // 2) customer by phone.
    const phone = normalizePhone(identifier);
    if (phone && password) {
      const data = await readCustomers(store);
      const cust = data.customers[phone];
      if (isObj(cust) && verifyCustomerPassword(password, String(cust.salt || ''), String(cust.hash || ''))) {
        const token = await issueCustomerSession(store, phone);
        return sfOk(res, {
          kind: 'customer',
          customer: { name: String(cust.name || ''), phone },
          redirect: '/',
        }, 200, { 'Set-Cookie': sfCookieHeader(token, req) });
      }
    }
    return sfErr(res, 'نام کاربری/موبایل یا رمز عبور درست نیست.', 401);
  }
  if (act === 'logout') {
    const token = sfTokenFromRequest(req);
    if (token) {
      await store.withLock(CUSTOMERS_FILE, async () => {
        const data = await readCustomers(store);
        delete data.sessions[sha256hex(token)];
        await writeCustomers(store, data);
      }).catch(() => {});
    }
    const cookies = [sfCookieHeader('', req)];
    if (access && typeof access.handleAction === 'function') {
      try {
        const out = await access.handleAction('logout', {}, req);
        if (out?.setCookie) cookies.push(out.setCookie);
      } catch { /* ignore */ }
    }
    return sfOk(res, { logged_out: true }, 200, { 'Set-Cookie': cookies });
  }
  return sfErr(res, 'عملیات ورود نامعتبر است.', 422);
}

async function handleSfMe(store, access, res, req) {
  let accessEnabled = false;
  try {
    const ad = access ? await access.loadAccess() : null;
    accessEnabled = !!ad?.enabled;
  } catch { accessEnabled = false; }
  return sfOk(res, {
    customer: await currentCustomer(store, req).catch(() => null),
    staff: await currentStaff(access, req),
    access_enabled: accessEnabled,
  });
}

async function handleSfOrders(store, res, req) {
  const cust = await currentCustomer(store, req).catch(() => null);
  if (!cust) return sfErr(res, 'برای مشاهده سفارش‌ها ابتدا وارد شوید.', 401);
  const cfg = standaloneConfig(await store.loadConnections().catch(() => ({})));
  const orders = await readOrders(store);
  const mine = Object.values(orders)
    .filter((o) => isObj(o) && (String(o.customer?.phone || '') === cust.phone || String(o.customer?.customer_phone || '') === cust.phone))
    .sort((a, b) => toInt(b.created_at, 0) - toInt(a.created_at, 0))
    .slice(0, 100)
    .map((o) => ({
      id: o.id, status: o.status, total: o.total,
      total_formatted: formatPrice(cfg, Number(o.total || 0)),
      items: Array.isArray(o.items) ? o.items.map((i) => ({ title: i.title, qty: i.qty, price: i.price })) : [],
      created_at: o.created_at ?? 0,
      payment_method: o.payment_method || 'cod',
    }));
  return sfOk(res, { orders: mine });
}

// --------------------------------------------------------------------------
// dispatchers
// --------------------------------------------------------------------------

const STANDALONE_ACTIONS = new Set([
  'scraper_get_payment_gateways', 'scraper_get_iran_cities', 'scraper_calc_shipping',
  'scraper_neshan_geocode', 'scraper_track_event', 'scraper_get_product',
  'scraper_submit_support_chat', 'scraper_ai_enrich_one_image', 'scraper_custom_checkout_place_order',
]);
const IRAN_PROVINCES = [
  'آذربایجان شرقی', 'آذربایجان غربی', 'اردبیل', 'اصفهان', 'البرز', 'ایلام', 'بوشهر', 'تهران',
  'چهارمحال و بختیاری', 'خراسان جنوبی', 'خراسان رضوی', 'خراسان شمالی', 'خوزستان', 'زنجان',
  'سمنان', 'سیستان و بلوچستان', 'فارس', 'قزوین', 'قم', 'کردستان', 'کرمان', 'کرمانشاه',
  'کهگیلویه و بویراحمد', 'گلستان', 'گیلان', 'لرستان', 'مازندران', 'مرکزی', 'هرمزگان', 'همدان', 'یزد',
];

function isPublicStandaloneGet(q) {
  if (q.has('s4_admin') || q.has('admin')) return false;
  if (q.has('s4_standalone_asset') || q.has('s4_standalone_payment') || q.has('torob_feed') || q.has('s4_torob_products')) return true;
  if (q.has('sf_me') || q.has('sf_orders')) return true;
  const allowed = ['product', 's4_standalone', 's4_paid', 's4_order', 's4_gateway', 's4_sig', '_', '_v', 'sf_me', 'sf_orders'];
  const keys = [...q.keys()];
  return keys.every((k) => allowed.includes(k));
}

export async function handleStandaloneGet(store, access, q, res, req) {
  try {
    const cn = await store.loadConnections().catch(() => ({}));
    const cfg = standaloneConfig(cn);
    if (q.has('s4_standalone_asset')) {
      return sfErr(res, 'storefront_asset_unavailable', 404);
    }
    if (q.has('s4_sf_img')) {
      return await serveStorefrontImage(q, res);
    }
    if (q.has('s4_standalone_payment') && String(q.get('s4_standalone_payment') || '') === 'callback') {
      return await paymentCallback(store, cfg, q, {}, res);
    }
    if (q.has('torob_feed') || q.has('s4_torob_products')) {
      return await torobEndpoint(store, cfg, q, {}, res, req);
    }
    if (q.has('sf_me')) return await handleSfMe(store, access, res, req);
    if (q.has('sf_orders')) return await handleSfOrders(store, res, req);
    if (req.method === 'GET' && isPublicStandaloneGet(q)) {
      return await renderStorefrontPage(store, access, q, res, req);
    }
  } catch (e) {
    try { return sfErr(res, `خطای داخلی ویترین: ${String(e?.message || e).slice(0, 200)}`, 500); } catch { return true; }
  }
  return false;
}

export async function handleStandalonePost(store, access, q, fields, res, req) {
  try {
    const cn = await store.loadConnections().catch(() => ({}));
    const cfg = standaloneConfig(cn);
    if (q.has('sf_auth') || fields?.sf_auth !== undefined) {
      return await handleSfAuth(store, access, q, fields || {}, res, req);
    }
    if (q.has('s4_standalone_payment') && String(q.get('s4_standalone_payment') || '') === 'callback') {
      return await paymentCallback(store, cfg, q, fields || {}, res);
    }
    if (q.has('s4_torob_products') || q.has('torob_feed')) {
      const f2 = { ...(fields || {}) };
      if (fields?._rawJson === undefined && fields && typeof fields === 'object') {
        // body may already be JSON-parsed into fields by the server parser
        const probe = {};
        for (const [k, v] of Object.entries(fields)) {
          if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
            try { probe[k] = JSON.parse(v); continue; } catch { /* ignore */ }
          }
          probe[k] = v;
        }
        f2._rawJson = probe;
      }
      return await torobEndpoint(store, cfg, q, f2, res, req);
    }
    const action = String(fields?.action ?? q.get('action') ?? '');
    if (!STANDALONE_ACTIONS.has(action)) return false;
    if (action === 'scraper_get_payment_gateways') {
      return sfOk(res, { gateways: standaloneGatewayList(cfg), notice: paymentNotice(cfg), mode: 'standalone' });
    }
    if (action === 'scraper_get_iran_cities') {
      const province = str(fields.province ?? q.get('province') ?? '', 200);
      if (province !== '') return sfOk(res, { province, cities: [] });
      return sfOk(res, { provinces: IRAN_PROVINCES, map: {} });
    }
    if (action === 'scraper_calc_shipping') {
      return sfOk(res, { methods: standaloneShippingMethods(cfg, num(fields.subtotal ?? 0)), source: 'standalone' });
    }
    if (action === 'scraper_get_product') {
      const rows = await standaloneProductRows(store, cn);
      const p = rows.get(str(fields.id ?? '', 150));
      if (!p) return sfErr(res, 'محصول یافت نشد', 404);
      return sfOk(res, { product: productForClient(p) });
    }
    if (action === 'scraper_track_event') {
      return sfOk(res, { recorded: false, mode: 'standalone' });
    }
    if (action === 'scraper_neshan_geocode') {
      return sfErr(res, 'تبدیل مختصات در حالت مستقل تا زمان تنظیم سرویس نشان در دسترس نیست.', 503);
    }
    if (action === 'scraper_ai_enrich_one_image') {
      return sfErr(res, 'غنی‌سازی تصویر هوش مصنوعی به اتصال وردپرس/هوش مصنوعی نیاز دارد.', 503);
    }
    if (action === 'scraper_submit_support_chat') {
      if (!nonceValid(cfg, fields.nonce ?? fields.chat_nonce ?? '')) {
        return sfErr(res, 'نشست پشتیبانی نامعتبر یا منقضی شده است. صفحه را تازه کنید.', 403);
      }
      const log = await readChatLog(store);
      const sid = String(fields.session_id ?? '').replace(/[^A-Za-z0-9_-]/g, '')
        || sha256hex(`${Date.now()}|${Math.random()}`).slice(0, 18);
      log.push({
        session_id: sid,
        message: str(fields.message ?? '', 2000),
        product_id: str(fields.product_id ?? '', 150),
        created_at: nowSec(),
      });
      await writeChatLog(store, log).catch(() => {});
      return sfOk(res, { session_id: sid, reply: 'پیام شما دریافت شد. پشتیبانی فروشگاه در اولین فرصت پاسخ می‌دهد.' });
    }
    if (action === 'scraper_custom_checkout_place_order') {
      const r = await placeOrder(store, cfg, fields || {}, req);
      return sendJsonRaw(res, r.status, r.payload);
    }
  } catch (e) {
    try { return sfErr(res, `خطای داخلی ویترین: ${String(e?.message || e).slice(0, 200)}`, 500); } catch { return true; }
  }
  return false;
}

export { ORDERS_FILE as STANDALONE_ORDERS_FILE, CUSTOMERS_FILE as STOREFRONT_CUSTOMERS_FILE, normalizePhone as sfNormalizePhone };
