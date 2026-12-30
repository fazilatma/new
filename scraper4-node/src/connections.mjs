// Port of the legacy `action=load_connections` / `action=save_connections`
// handlers (scraper4.php lines ~31410 and ~90746) including their field
// normalisation rules.  Post-write side effects that belong to later
// migration stages (matrix reprice execution, Basalam shop-selection
// reconciliation, worker queue mutation) are reported in the response
// with the same shapes the PHP code returns for the no-op cases, plus
// an explicit `node_port_pending` marker where PHP would have done
// operational work.

import { createHash } from 'node:crypto';

import { isPlainObject } from './store.mjs';

// -- PHP semantics helpers ---------------------------------------------------

export function phpEmpty(value) {
  return (
    value === undefined ||
    value === null ||
    value === false ||
    value === 0 ||
    value === '' ||
    value === '0' ||
    (Array.isArray(value) && value.length === 0) ||
    (isPlainObject(value) && Object.keys(value).length === 0)
  );
}

const notEmpty = (v) => !phpEmpty(v);

export function phpStr(value) {
  if (value === undefined || value === null) return '';
  if (value === true) return '1';
  if (value === false) return '';
  if (typeof value === 'object') return '';
  return String(value);
}

export function phpInt(value) {
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Math.trunc(value);
  if (Array.isArray(value)) return value.length ? 1 : 0;
  if (typeof value === 'string') {
    const m = value.match(/^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
    return m ? Math.trunc(parseFloat(m[0])) : 0;
  }
  return 0;
}

export function phpFloat(value) {
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const m = value.match(/^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  }
  return 0;
}

const clampInt = (value, fallback, min, max) =>
  Math.max(min, Math.min(max, phpInt(value ?? fallback)));
const clampFloatMin = (value, fallback, min) =>
  Math.max(min, phpFloat(value ?? fallback));
const trimStr = (value) => phpStr(value).trim();
const substrChars = (text, max) => [...text].slice(0, max).join('');
const strField = (raw, old, key, max, fallback = '') =>
  substrChars(trimStr(raw?.[key] ?? old?.[key] ?? fallback), max);
const pick = (...values) => values.find((v) => v !== undefined && v !== null);
const pickNonEmpty = (...values) => values.find((v) => v !== undefined && v !== null && String(v).trim() !== '');
const inSet = (value, set, fallback) => (set.includes(phpStr(value)) ? phpStr(value) : fallback);
const boolUnlessFalseString = (value) => notEmpty(value) && phpStr(value) !== 'false';
const absentOrNotEmpty = (obj, key) => !(key in obj) || notEmpty(obj[key]);

function jsonObjectField(post, key) {
  const raw = post?.[key];
  if (raw === undefined) return null;
  if (isPlainObject(raw)) return raw;
  try {
    const parsed = JSON.parse(phpStr(raw));
    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function uniquePositiveInts(list) {
  if (!Array.isArray(list)) return null;
  const seen = [];
  for (const item of list) {
    const n = phpInt(item);
    if (n > 0 && !seen.includes(n)) seen.push(n);
  }
  return seen;
}

export const RETIRE_MODES = ['off', 'draft', 'outofstock', 'delete'];
export const RETIRE_WOO_ACTIONS = ['delete', 'delete_force', 'draft', 'outofstock'];
export const RETIRE_BSL_ACTIONS = ['delete', 'draft', 'outofstock'];
const PRICE_MODES = ['none', 'percent', 'multiplier'];

/** Port of aiWorkerNormalizeUrl() + aiUrlStripDefaultPort(). */
export function aiWorkerNormalizeUrl(input) {
  let w = trimStr(input).replace(/^[ \t\n\r\0\x0B}\])>]+/, '');
  if (!/^https?:\/\//i.test(w)) {
    const m = w.match(/https?:\/\//i);
    if (m && m.index > 0 && m.index <= 8) w = w.slice(m.index);
  }
  if (w === '') return '';
  if (!/^https?:\/\//i.test(w) && /^[a-z0-9.-]+(?:\/|\?|$)/i.test(w)) w = 'https://' + w;
  try {
    const url = new URL(w);
    if ((url.protocol === 'http:' && url.port === '80') || (url.protocol === 'https:' && url.port === '443')) {
      url.port = '';
    }
    w = url.toString();
  } catch {
    /* keep w as-is, like the PHP fallback path */
  }
  return w.replace(/\/+$/, '');
}

/** Port of shopPricingSignature(). */
export function shopPricingSignature(cn) {
  const parts = [];
  for (const dest of ['woocommerce', 'basalam']) {
    const d = isPlainObject(cn?.[dest]) ? cn[dest] : {};
    parts.push(`${dest}:${phpStr(d.price_mode ?? 'none')}/${phpStr(d.price_val ?? 0)}/${phpStr(d.price_round ?? 0)}`);
  }
  parts.push(`v0:${phpInt(cn?.basalam?.vendor_id ?? 0)}`);
  const vendors = Array.isArray(cn?.basalam?.vendors) ? cn.basalam.vendors : [];
  const rows = [];
  for (const v of vendors) {
    if (!isPlainObject(v)) continue;
    const vid = phpInt(v.vendor_id ?? 0);
    if (vid <= 0) continue;
    rows.push(`v${vid}:${phpStr(v.price_mode ?? 'none')}/${phpStr(v.price_val ?? 0)}`);
  }
  rows.sort();
  return [...parts, ...rows].join('|');
}

/** Port of matrixPricingFingerprint(). */
export function matrixPricingFingerprint(profiles, cn) {
  const parts = [
    'matrix-pricing-schema-v4-live-shop-rounding',
    'matrix-pricing-schema-v5-global-dest-all-shops',
  ];
  for (const [pk, p] of Object.entries(profiles || {})) {
    if (!isPlainObject(p)) continue;
    parts.push(`${pk}|${phpStr(p.priceMode ?? 'none')}|${phpStr(p.priceVal ?? 0)}|${phpStr(p.roundPrice ?? 0)}`);
  }
  parts.sort();
  parts.push('dest|' + shopPricingSignature(cn));
  return createHash('sha256').update(parts.join('\n'), 'utf8').digest('hex');
}

// -- save_connections normalisation -------------------------------------------

const STORE_TEMPLATES = ['digikala', 'snappshop', 'basalam', 'torob', 'digistyle', 'technolife', 'modern', 'midnight', 'minimal', 'bazaar', 'boutique'];
const STORE_PALETTES = ['digikala-red', 'snapp-green', 'basalam-coral', 'torob-red', 'digistyle-rose', 'technolife-blue', 'royal-blue', 'luxury-purple', 'amber-gold', 'persian-turquoise', 'midnight-ink', 'forest', 'sunset'];
const PAYMENT_ADAPTERS = ['zarinpal', 'zibal', 'torobpay', 'digipay'];

function normalizeStandaloneStorefront(ss, oldSs) {
  // Adapter maps may arrive as a PHP-style LIST ([{id:'zarinpal',...}]).
  // Resolve both shapes by id so stored gateways are never wiped by a
  // list-shaped file (same lesson as profiles.json normalization).
  const adapterMapOf = (value) => {
    if (Array.isArray(value)) {
      const out = {};
      for (const item of value) {
        if (isPlainObject(item) && typeof item.id === 'string' && item.id !== '') out[item.id] = item;
      }
      return out;
    }
    return isPlainObject(value) ? value : {};
  };
  const ssAdapters = adapterMapOf(ss.payment_adapters);
  const oldAdapters = adapterMapOf(oldSs.payment_adapters);
  // Blank incoming strings mean "not provided" for storefront fields the
  // panel always submits (possibly from a not-yet-hydrated form): keep the
  // stored value instead of wiping secrets/settings. scraper_code is the
  // one field where blank is an explicit, meaningful value (clearing it
  // enables the public vitrine), so it keeps the plain strField semantics.
  const ssStr = (key, max, fallback = '') =>
    substrChars(trimStr(pickNonEmpty(ss[key], oldSs[key]) ?? fallback), max);
  const adapters = {};
  for (const adapterId of PAYMENT_ADAPTERS) {
    const raw = isPlainObject(ssAdapters[adapterId]) ? ssAdapters[adapterId] : {};
    const old = isPlainObject(oldAdapters[adapterId]) ? oldAdapters[adapterId] : {};
    let bridge = trimStr(pickNonEmpty(raw.bridge_url, raw.endpoint, old.bridge_url) || '');
    if (bridge !== '') {
      let valid = false;
      try {
        const url = new URL(bridge);
        valid = ['http:', 'https:'].includes(url.protocol) && url.hostname !== '';
      } catch {
        valid = false;
      }
      if (!valid) bridge = '';
    }
    adapters[adapterId] = {
      enabled: 'enabled' in raw ? notEmpty(raw.enabled) : notEmpty(old.enabled),
      bridge_url: substrChars(bridge, 1000),
      secret: substrChars(trimStr(pickNonEmpty(raw.secret, old.secret) || ''), 500),
      title: substrChars(trimStr(pickNonEmpty(raw.title, old.title) || ''), 120),
      merchant_id: substrChars(trimStr(pickNonEmpty(raw.merchant_id, old.merchant_id) || ''), 180),
      api_key: substrChars(trimStr(pickNonEmpty(raw.api_key, old.api_key) || ''), 500),
      terminal_id: substrChars(trimStr(pickNonEmpty(raw.terminal_id, old.terminal_id) || ''), 180),
      mode: inSet(pickNonEmpty(raw.mode, old.mode) || 'bridge', ['bridge', 'direct'], 'bridge'),
    };
  }
  const accentRaw = trimStr(pickNonEmpty(ss.accent_color, oldSs.accent_color) || '#ef394e');
  const accent = /^#[0-9a-f]{6}$/i.test(accentRaw) ? accentRaw : '#ef394e';
  const boolAbsent = (key) => absentOrNotEmpty(ss, key);
  const numField = (key, fallback) => clampFloatMin(pick(ss[key], oldSs[key]), fallback, 0);
  return {
    enabled: 'enabled' in ss ? notEmpty(ss.enabled) : notEmpty(oldSs.enabled),
    scraper_code: strField(ss, oldSs, 'scraper_code', 180),
    payment_bridge_secret: ssStr('payment_bridge_secret', 500),
    payment_adapters: adapters,
    shop_title: ssStr('shop_title', 180, 'فروشگاه آنلاین'),
    shop_subtitle: ssStr('shop_subtitle', 500),
    accent_color: accent,
    store_template: inSet(pickNonEmpty(ss.store_template, oldSs.store_template) || '', STORE_TEMPLATES, 'digikala'),
    store_palette: inSet(pickNonEmpty(ss.store_palette, oldSs.store_palette) || '', STORE_PALETTES, 'digikala-red'),
    currency_symbol: ssStr('currency_symbol', 30, 'تومان'),
    products_per_page: clampInt(pick(ss.products_per_page, oldSs.products_per_page), 20, 1, 200),
    show_top_bar: boolAbsent('show_top_bar'),
    top_bar_notice: ssStr('top_bar_notice', 300),
    contact_phone: ssStr('contact_phone', 80),
    support_hours: ssStr('support_hours', 120),
    // Clearable-when-present: the panel always submits this field, so an
    // explicit blank clears the badge; an absent key keeps the old value.
    enamad_html: 'enamad_html' in ss ? substrChars(trimStr(ss.enamad_html ?? ''), 4000) : substrChars(trimStr(oldSs.enamad_html ?? ''), 4000),
    show_features_banner: boolAbsent('show_features_banner'),
    show_animated_stats: boolAbsent('show_animated_stats'),
    show_special_badge: boolAbsent('show_special_badge'),
    sticky_header: boolAbsent('sticky_header'),
    enable_support_chat: boolAbsent('enable_support_chat'),
    enable_custom_checkout: boolAbsent('enable_custom_checkout'),
    checkout_title: ssStr('checkout_title', 180, 'تسویه حساب امن'),
    checkout_note: ssStr('checkout_note', 500),
    checkout_show_gateways: boolAbsent('checkout_show_gateways'),
    checkout_show_shipping: boolAbsent('checkout_show_shipping'),
    checkout_cod_label: ssStr('checkout_cod_label', 120, 'پرداخت در محل (COD)'),
    checkout_success_msg: ssStr('checkout_success_msg', 500, 'سفارش شما با موفقیت ثبت شد. از خریدتان سپاسگزاریم!'),
    free_shipping_threshold: numField('free_shipping_threshold', 400000),
    shipping_base_post: numField('shipping_base_post', 45000),
    shipping_base_chapar: numField('shipping_base_chapar', 65000),
    shipping_base_tipax: numField('shipping_base_tipax', 75000),
    shipping_per_kg: numField('shipping_per_kg', 12000),
    post_shipping_enabled: boolAbsent('post_shipping_enabled'),
    chapar_shipping_enabled: boolAbsent('chapar_shipping_enabled'),
    tipax_shipping_enabled: boolAbsent('tipax_shipping_enabled'),
    chat_window_title: ssStr('chat_window_title', 180, 'پشتیبانی آنلاین فروشگاه'),
    chat_welcome_message: ssStr('chat_welcome_message', 1000),
    chat_button_position: inSet(pickNonEmpty(ss.chat_button_position, oldSs.chat_button_position) || 'left', ['left', 'right'], 'left'),
    chat_theme: ssStr('chat_theme', 60, 'royal-blue'),
    chat_button_style: ssStr('chat_button_style', 60, 'pill-label'),
  };
}
function messengerInput(raw) {
  const ids = isPlainObject(raw.chat_ids) ? raw.chat_ids : {};
  const conversation = trimStr(pick(ids.conversations, ids.customer_chat, ids.vendor_chat, raw.conversation_chat_id, ''));
  return {
    enabled: notEmpty(raw.enabled),
    token: trimStr(raw.token ?? ''),
    chat_id: trimStr(raw.chat_id ?? ''),
    all_same: !('all_same' in raw) || notEmpty(raw.all_same),
    chat_ids: {
      conversations: conversation,
      orders: trimStr(pick(ids.orders, raw.orders_chat_id, '')),
      visits: trimStr(pick(ids.visits, raw.visits_chat_id, '')),
    },
  };
}

/**
 * Normalise a save_connections POST.  `post` is the field map
 * (strings from multipart/urlencoded, or already-parsed objects).
 * Returns { conn, meta } where conn starts as a deep clone of the old
 * connections (unknown keys are preserved, exactly like the PHP code).
 */
export function normalizeSaveConnections(oldConnInput, post) {
  const conn = structuredClone(isPlainObject(oldConnInput) ? oldConnInput : {});
  const old = structuredClone(conn);
  const meta = {
    destinationPriceChanged: false,
    bslShopSelectionChanged: false,
    reconAutoChanged: false,
    oldMatrixExecMode: phpStr(old.recon_auto?.execution_mode ?? 'cron_first'),
    newMatrixExecMode: phpStr(old.recon_auto?.execution_mode ?? 'cron_first'),
  };
  const has = (key) => post?.[key] !== undefined;

  if (has('standalone_storefront')) {
    const ss = jsonObjectField(post, 'standalone_storefront') || {};
    const oldSs = isPlainObject(old.standalone_storefront) ? old.standalone_storefront : [];
    conn.standalone_storefront = normalizeStandaloneStorefront(ss, isPlainObject(oldSs) ? oldSs : {});
  }

  // v10.815: /admin sub-address switch (default on; only an explicit
  // 0/false disables the path aliases).
  if (has('admin_path_enabled')) {
    const v = post.admin_path_enabled;
    conn.admin_path_enabled = (v === 0 || v === '0' || v === false || v === 'false') ? 0 : 1;
  }

  // v10.818: header pulse CPU bar switch (default on).
  if (has('pulse_cpu_bar')) {
    const v = post.pulse_cpu_bar;
    conn.pulse_cpu_bar = (v === 0 || v === '0' || v === false || v === 'false') ? 0 : 1;
  }

  if (has('woocommerce')) {
    const w = jsonObjectField(post, 'woocommerce') || {};
    conn.woocommerce = {
      enabled: notEmpty(w.enabled),
      store_url: trimStr(w.store_url ?? ''),
      consumer_key: trimStr(w.consumer_key ?? ''),
      consumer_secret: trimStr(w.consumer_secret ?? ''),
      default_category: phpInt(w.default_category ?? 0),
      default_status: w.default_status ?? 'draft',
      stock_quantity: phpInt(w.stock_quantity ?? 10),
      manage_stock: notEmpty(w.manage_stock),
      price_mode: inSet(w.price_mode ?? 'none', PRICE_MODES, 'none'),
      price_val: phpFloat(w.price_val ?? 0),
      price_round: Math.max(0, phpInt(w.price_round ?? 0)),
      sync_mode: inSet(phpStr(w.sync_mode ?? 'api').toLowerCase(), ['api', 'direct'], 'api'),
      sync_fallback: inSet(phpStr(w.sync_fallback ?? 'api_then_direct').toLowerCase(), ['api_then_direct', 'direct_then_api', 'none'], 'api_then_direct'),
    };
  }

  if (has('wordpress')) {
    const wp = jsonObjectField(post, 'wordpress') || {};
    conn.wordpress = {
      site_url: trimStr(wp.site_url ?? ''),
      username: trimStr(wp.username ?? ''),
      app_password: trimStr(wp.app_password ?? ''),
      password: trimStr(wp.password ?? ''),
    };
  }

  if (has('basalam')) {
    const b = jsonObjectField(post, 'basalam') || {};
    const prevBsl = isPlainObject(old.basalam) ? old.basalam : {};
    const fallbackCats = Array.isArray(b.fallback_cat_ids)
      ? b.fallback_cat_ids.map(phpInt).filter((n) => n > 0)
      : [];
    const vendors = [];
    if (Array.isArray(b.vendors)) {
      for (const v of b.vendors) {
        if (!isPlainObject(v)) continue;
        const vid = phpInt(v.vendor_id ?? 0);
        const token = trimStr(v.token ?? '');
        if (vid > 0 && token !== '') {
          vendors.push({
            vendor_id: vid,
            token,
            name: trimStr(v.name ?? ''),
            shop_name: trimStr(v.shop_name ?? ''),
            price_mode: inSet(v.price_mode ?? 'none', PRICE_MODES, 'none'),
            price_val: phpFloat(v.price_val ?? 0),
          });
        }
      }
    }
    const newSendShopIds = uniquePositiveInts(b.send_shop_ids);
    const oldSendShopIds = Array.isArray(prevBsl.send_shop_ids) ? prevBsl.send_shop_ids : null;
    meta.bslShopSelectionChanged = JSON.stringify(newSendShopIds) !== JSON.stringify(oldSendShopIds);
    const sendShopIdsAt = meta.bslShopSelectionChanged ? Math.floor(Date.now() / 1000) : phpInt(prevBsl.send_shop_ids_at ?? 0);
    const shopSendMode = inSet(b.shop_send_mode ?? '', ['serial', 'parallel'], null)
      ?? inSet(prevBsl.shop_send_mode ?? '', ['serial', 'parallel'], 'serial');
    conn.basalam = {
      enabled: notEmpty(b.enabled),
      token: trimStr(b.token ?? ''),
      vendor_id: phpInt(b.vendor_id ?? 0),
      preparation_days: phpInt(b.preparation_days ?? 3),
      weight: phpInt(b.weight ?? 500),
      package_weight: phpInt(b.package_weight ?? 0),
      stock: phpInt(b.stock ?? 10),
      net_indirect: notEmpty(b.net_indirect),
      category_id: phpInt(b.category_id ?? 0),
      auto_category: notEmpty(b.auto_category),
      send_all_shops: notEmpty(b.send_all_shops),
      send_shop_ids: newSendShopIds,
      send_shop_ids_at: sendShopIdsAt,
      shop_send_mode: shopSendMode,
      delay_ms: Math.max(0, phpInt(b.delay_ms ?? 500)),
      retry_delay_ms: Math.max(0, phpInt(b.retry_delay_ms ?? 1000)),
      product_timeout_sec: clampInt(b.product_timeout_sec, 180, 30, 1800),
      send_parallel_n: clampInt(b.send_parallel_n, 4, 1, 8),
      send_parallel_auto: !('send_parallel_auto' in b) || notEmpty(b.send_parallel_auto),
      fallback_cat_ids: fallbackCats,
      vendors,
      price_mode: inSet(b.price_mode ?? 'none', PRICE_MODES, 'none'),
      price_val: phpFloat(b.price_val ?? 0),
      price_round: Math.max(0, phpInt(b.price_round ?? 0)),
    };
  }

  if (has('basalam_webhook_enabled')) {
    if (!isPlainObject(conn.basalam) || Array.isArray(conn.basalam)) conn.basalam = {};
    conn.basalam.webhook_enabled = notEmpty(post.basalam_webhook_enabled);
  }
  if (has('basalam_webhook_secret')) {
    if (!isPlainObject(conn.basalam) || Array.isArray(conn.basalam)) conn.basalam = {};
    conn.basalam.webhook_secret = substrChars(trimStr(post.basalam_webhook_secret), 180);
  }

  if (has('ai')) {
    const a = jsonObjectField(post, 'ai') || {};
    conn.ai = {
      enabled: notEmpty(a.enabled),
      api_key: trimStr(a.api_key ?? ''),
      base_url: trimStr(a.base_url ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1'),
      model: trimStr(a.model ?? 'qwen-plus'),
      temperature: phpFloat(a.temperature ?? 0.1),
    };
  }

  if (has('ai_net')) {
    const n = jsonObjectField(post, 'ai_net') || {};
    conn.ai_net = {
      mode: inSet(n.mode ?? 'direct', ['direct', 'dns', 'doh', 'worker', 'gateway', 'proxy'], 'direct'),
      resolve_ip: trimStr(n.resolve_ip ?? ''),
      doh_url: trimStr(n.doh_url ?? '') || 'https://cloudflare-dns.com/dns-query',
      worker_url: aiWorkerNormalizeUrl(trimStr(n.worker_url ?? '')),
      proxy: trimStr(n.proxy ?? ''),
      proxy_type: inSet(n.proxy_type ?? 'http', ['http', 'socks5', 'socks4'], 'http'),
      proxy_auth: trimStr(n.proxy_auth ?? ''),
      timeout: clampInt(n.timeout, 25, 5, 120),
      ipv4: notEmpty(n.ipv4),
      fallback: notEmpty(n.fallback),
    };
  }

  if (has('ai_content_auto')) {
    const aca = jsonObjectField(post, 'ai_content_auto') || {};
    conn.ai_content_auto = {
      enabled: notEmpty(aca.enabled),
      web_search: !('web_search' in aca) || notEmpty(aca.web_search),
      per_run: clampInt(aca.per_run, 8, 1, 40),
      only_missing: !('only_missing' in aca) || notEmpty(aca.only_missing),
      bsl_cats: !('bsl_cats' in aca) || notEmpty(aca.bsl_cats),
    };
  }

  for (const key of ['baleh', 'rubika', 'telegram']) {
    if (has(key)) conn[key] = messengerInput(jsonObjectField(post, key) || {});
  }

  if (has('notif_events')) {
    const ne = jsonObjectField(post, 'notif_events') || {};
    conn.notif_events = {
      order_new: notEmpty(ne.order_new),
      order_status: notEmpty(ne.order_status),
      order_eligibility: !('order_eligibility' in ne) || notEmpty(ne.order_eligibility),
      order_cancel_customer_msg: notEmpty(ne.order_cancel_customer_msg),
      chat_msg: notEmpty(ne.chat_msg),
      chat_digest_single: notEmpty(ne.chat_digest_single),
      product_view: !('product_view' in ne) || notEmpty(ne.product_view),
      product_status: notEmpty(ne.product_status),
      product_new: notEmpty(ne.product_new),
      order_refund: notEmpty(ne.order_refund),
      src_price: notEmpty(ne.src_price),
      src_stock: notEmpty(ne.src_stock),
      run_fail: notEmpty(ne.run_fail),
      retire: notEmpty(ne.retire),
      cron_ping: notEmpty(ne.cron_ping),
      sync_report: !('sync_report' in ne) || notEmpty(ne.sync_report),
      quoted_product_reply: notEmpty(ne.quoted_product_reply),
    };
  }

  if (has('notif_source_text')) conn.notif_source_text = substrChars(trimStr(post.notif_source_text), 160);
  if (has('notif_quoted_product_template')) conn.notif_quoted_product_template = substrChars(trimStr(post.notif_quoted_product_template), 1000);
  if (has('notif_order_cancel_template')) conn.notif_order_cancel_template = substrChars(trimStr(post.notif_order_cancel_template), 1500);

  if (has('recon_auto')) {
    const ra = jsonObjectField(post, 'recon_auto') || {};
    const buildOnly = notEmpty(ra.build_only);
    conn.recon_auto = {
      enabled: notEmpty(ra.enabled),
      build_only: buildOnly,
      woo: !('woo' in ra) || notEmpty(ra.woo),
      bsl: !('bsl' in ra) || notEmpty(ra.bsl),
      all_vendors: !('all_vendors' in ra) || notEmpty(ra.all_vendors),
      all_profiles: !('all_profiles' in ra) || notEmpty(ra.all_profiles),
      fix_price: !('fix_price' in ra) || notEmpty(ra.fix_price),
      apply: buildOnly ? false : notEmpty(ra.apply),
      extra_mode: inSet(ra.extra_mode ?? 'off', RETIRE_MODES, 'off'),
      interval_h: clampInt(ra.interval_h, 6, 1, 168),
      notify: !('notify' in ra) || notEmpty(ra.notify),
      enqueue_missing: buildOnly ? false : notEmpty(ra.enqueue_missing),
      build_matrix: buildOnly ? true : (!('build_matrix' in ra) || notEmpty(ra.build_matrix)),
      matrix_fix: buildOnly ? false : (!('matrix_fix' in ra) || notEmpty(ra.matrix_fix)),
      execution_mode: inSet(ra.execution_mode ?? 'cron_first', ['cron_only', 'delay_only', 'cron_first', 'delay_first'], 'cron_first'),
      execution_pause_ms: clampInt(ra.execution_pause_ms, 250, 0, 2000),
      cron_lease_sec: clampInt(ra.cron_lease_sec, 180, 30, 900),
    };
    meta.newMatrixExecMode = conn.recon_auto.execution_mode;
  }

  if (has('catfix_auto')) {
    const ca = jsonObjectField(post, 'catfix_auto') || {};
    conn.catfix_auto = {
      enabled: notEmpty(ca.enabled),
      mode: inSet(ca.mode ?? 'master', ['ai_text', 'master', 'quorum', 'fallback', 'learned'], 'master'),
      all_vendors: !('all_vendors' in ca) || notEmpty(ca.all_vendors),
      use_learn: !('use_learn' in ca) || notEmpty(ca.use_learn),
      interval_h: clampInt(ca.interval_h, 12, 1, 168),
      quorum: clampInt(ca.quorum, 2, 1, 8),
      notify: notEmpty(ca.notify),
    };
  }

  if (has('notif_chat_shop')) conn.notif_chat_shop = Math.max(0, phpInt(post.notif_chat_shop));
  if (has('notif_scan_limit')) conn.notif_scan_limit = clampInt(post.notif_scan_limit, 20, 5, 50);
  if (has('retire_mode')) conn.retire_mode = inSet(post.retire_mode, RETIRE_MODES, 'off');
  if (has('retire_woo_action')) conn.retire_woo_action = inSet(post.retire_woo_action, RETIRE_WOO_ACTIONS, 'delete');
  if (has('retire_bsl_action')) conn.retire_bsl_action = inSet(post.retire_bsl_action, RETIRE_BSL_ACTIONS, 'delete');
  if (has('retire_max_pct')) conn.retire_max_pct = clampFloatMin(post.retire_max_pct, 30, 1) > 100 ? 100 : clampFloatMin(post.retire_max_pct, 30, 1);
  if (has('retire_max_count')) conn.retire_max_count = Math.max(1, phpInt(post.retire_max_count));
  if (has('stall_watchdog')) conn.stall_watchdog = boolUnlessFalseString(post.stall_watchdog);
  if (has('stall_after')) conn.stall_after = Math.max(60, phpInt(post.stall_after));
  if (has('auto_resume')) conn.auto_resume = boolUnlessFalseString(post.auto_resume);
  if (has('auto_resume_max')) conn.auto_resume_max = clampInt(post.auto_resume_max, 2, 1, 10);
  if (has('detail_budget_sec')) conn.detail_budget_sec = clampInt(post.detail_budget_sec, 0, 0, 3600);
  if (has('list_budget_sec')) conn.list_budget_sec = clampInt(post.list_budget_sec, 0, 0, 3600);
  if (has('extract_page_pause_ms')) conn.extract_page_pause_ms = clampInt(post.extract_page_pause_ms, 80, 0, 5000);
  if (has('proxy_timeout_sec')) conn.proxy_timeout_sec = clampInt(post.proxy_timeout_sec, 45, 0, 180);

  if (has('src_net')) {
    const sn = jsonObjectField(post, 'src_net') || {};
    conn.src_net = {
      mode: inSet(sn.mode ?? 'direct', ['direct', 'doh', 'dns', 'proxy', 'worker'], 'direct'),
      resolve_ip: trimStr(sn.resolve_ip ?? ''),
      doh_url: trimStr(sn.doh_url ?? ''),
      worker_url: trimStr(sn.worker_url ?? ''),
      proxy: trimStr(sn.proxy ?? ''),
      proxy_type: inSet(sn.proxy_type ?? 'http', ['http', 'socks5', 'socks4'], 'http'),
      proxy_auth: trimStr(sn.proxy_auth ?? ''),
      gap_ms: clampInt(sn.gap_ms, 0, 0, 10000),
      hosts: trimStr(sn.hosts ?? ''),
      inherit_ai: notEmpty(sn.inherit_ai),
      fallback: notEmpty(sn.fallback),
    };
  }

  if (has('render')) {
    const rr = jsonObjectField(post, 'render') || {};
    conn.render = {
      enabled: notEmpty(rr.enabled),
      url: trimStr(rr.url ?? '').replace(/\/+$/, ''),
      token: phpStr(rr.token ?? ''),
      timeout_ms: clampInt(rr.timeout_ms, 60000, 5000, 120000),
      mode: inSet(rr.mode ?? 'auto', ['auto', 'js'], 'auto'),
      scroll: notEmpty(rr.scroll),
      wait_until: inSet(rr.wait_until ?? 'domcontentloaded', ['load', 'domcontentloaded', 'networkidle'], 'domcontentloaded'),
    };
  }

  if (has('ping_every')) conn.ping_every = Math.max(0, phpInt(post.ping_every));
  if (has('notif_remind_after')) conn.notif_remind_after = Math.max(0, phpInt(post.notif_remind_after));
  if (has('notif_remind_max')) conn.notif_remind_max = Math.max(0, phpInt(post.notif_remind_max));
  if (has('queue_dedup')) conn.queue_dedup = boolUnlessFalseString(post.queue_dedup);
  if (has('queue_dedup_stale')) conn.queue_dedup_stale = Math.max(0, phpInt(post.queue_dedup_stale));
  if (has('extract_task_concurrency')) conn.extract_task_concurrency = clampInt(post.extract_task_concurrency, 3, 1, 8);
  if (has('cron_lock_min')) conn.cron_lock_min = clampInt(post.cron_lock_min, 30, 1, 240);
  if (has('internal_cron_enabled')) conn.internal_cron_enabled = boolUnlessFalseString(post.internal_cron_enabled);
  if (has('internal_cron_sec')) conn.internal_cron_sec = clampInt(post.internal_cron_sec, 60, 5, 86400);
  if (has('auto_resume_all_cron')) conn.auto_resume_all_cron = boolUnlessFalseString(post.auto_resume_all_cron);
  if (has('keep_reports')) conn.keep_reports = clampInt(post.keep_reports, 20, 1, 200);
  if (has('content_sync')) conn.content_sync = boolUnlessFalseString(post.content_sync);
  if (has('catlearn_words')) conn.catlearn_words = clampInt(post.catlearn_words, 1, 1, 5);

  if (has('autoreply')) {
    const ar = jsonObjectField(post, 'autoreply') || {};
    conn.autoreply = {
      enabled: notEmpty(ar.enabled),
      shop_ids: uniquePositiveInts(Array.isArray(ar.shop_ids) ? ar.shop_ids : []) || [],
      grace_min: clampInt(ar.grace_min, 10, 0, 1440),
      per_chat_min: clampInt(ar.per_chat_min, 180, 0, 10080),
      max_per_run: clampInt(ar.max_per_run, 5, 1, 50),
      only_offhours: notEmpty(ar.only_offhours),
      work_from: clampInt(ar.work_from, 9, 0, 23),
      work_to: clampInt(ar.work_to, 21, 0, 23),
      sign: substrChars(trimStr(ar.sign ?? ''), 120),
      notify: notEmpty(ar.notify),
      scan_limit: clampInt(ar.scan_limit, 20, 5, 50),
      fallback: inSet(ar.fallback ?? '', ['none', 'premade', 'ai'], 'none'),
      fallback_text: substrChars(trimStr(ar.fallback_text ?? ''), 500),
      ai_system_mode: inSet(ar.ai_system_mode ?? 'default', ['default', 'custom'], 'default'),
      ai_system_text: substrChars(trimStr(ar.ai_system_text ?? ''), 2000),
      reply_order: inSet(ar.reply_order ?? 'rules_first', ['rules_first', 'ai_first', 'rules_only', 'ai_only'], 'rules_first'),
    };
  }

  if (has('digest_enabled')) conn.digest_enabled = boolUnlessFalseString(post.digest_enabled);
  if (has('digest_hour')) conn.digest_hour = clampInt(post.digest_hour, 23, 0, 23);
  if (has('digest_hours')) conn.digest_hours = clampInt(post.digest_hours, 24, 1, 168);
  if (has('digest_tz')) conn.digest_tz = trimStr(post.digest_tz);

  meta.reconAutoChanged = has('recon_auto') && JSON.stringify(old.recon_auto ?? null) !== JSON.stringify(conn.recon_auto ?? null);
  meta.destinationPriceChanged = shopPricingSignature(old) !== shopPricingSignature(conn);
  return { conn, meta };
}

/**
 * Full save_connections handler (storage part).
 * Returns the exact success payload shape of the PHP handler; the
 * operational side effects are deferred to later stages and marked.
 */
export async function saveConnections(store, post) {
  const old = await store.loadConnections();
  const { conn, meta } = normalizeSaveConnections(old, post);
  const saved = await store.saveConnections(conn);
  if (!saved.ok) {
    return { status: 200, payload: { ok: false, error: 'خطا در ذخیره: ' + (saved.error || 'نامشخص') } };
  }
  const payload = {
    ok: true,
    message: 'ذخیره شد',
    matrix_repriced: { ok: true, changed: false, deferred: meta.destinationPriceChanged, rows: 0 },
    matrix_refresh_pending: meta.destinationPriceChanged,
    matrix_execution:
      meta.oldMatrixExecMode !== meta.newMatrixExecMode
        ? { ok: true, pending: true, reason: 'node_port_pending', mode: meta.newMatrixExecMode, previous: meta.oldMatrixExecMode }
        : null,
    bsl_shop_selection: meta.bslShopSelectionChanged
      ? { ok: true, skipped: true, reason: 'node_port_pending' }
      : { ok: true, skipped: true, reason: 'selection_unchanged' },
  };
  return { status: 200, payload };
}
