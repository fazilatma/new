// Stage 10: root storefront + unified login + WordPress plugins submenu.
//
// Root '/' serves the storefront when standalone_storefront is enabled
// (and no scraper code is set); the scraper admin UI moves to /admin.
// One login form (sf_auth) serves staff (redirect /admin) and customers.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createServer } from '../server.mjs';
import { hashPassword } from '../src/bcrypt.mjs';
import { createStore } from '../src/store.mjs';
import { saveConnections } from '../src/connections.mjs';
import { standaloneProductRows } from '../src/storefront.mjs';

let server;
let base;
let dataDir;
let store;
delete process.env.S4_PHP_ORIGIN;
delete process.env.S4_DEPLOY_TOKEN;
delete process.env.S4_ACCESS_COOKIE_NAME;

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 's4-storefront-'));
  store = createStore(dataDir);
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(dataDir, { recursive: true, force: true });
});

async function req(path, { method = 'GET', form, cookie } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  let body;
  if (form) {
    body = new FormData();
    for (const [k, v] of Object.entries(form)) body.append(k, String(v));
  }
  const res = await fetch(base + path, { method, headers, body, redirect: 'manual' });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html */ }
  const setCookie = res.headers.get('set-cookie');
  return {
    status: res.status,
    headers: res.headers,
    text,
    json,
    setCookie,
    cookiePair: setCookie ? setCookie.split(';')[0] : null,
    location: res.headers.get('location'),
  };
}

const sfPost = (path, fields, cookie) =>
  req(path, { method: 'POST', cookie, form: fields });

async function seedStorefront(extra = {}) {
  await store.saveProfiles({
    shop1: {
      title: 'پروفایل فروشگاه',
      products: [
        ['k1', {
          title: 'کالای یک تستی', price: 150000,
          image: 'https://example.com/a.jpg', category: 'دیجیتال', in_stock: true,
        }],
        ['k2', {
          title: 'کالای دو تستی', sale_price: 90000, old_price: 120000,
          image: 'https://example.com/b.jpg', category: 'دیجیتال',
        }],
      ],
    },
  });
  const conn = await store.loadConnections();
  conn.standalone_storefront = {
    ...(conn.standalone_storefront || {}),
    enabled: true,
    shop_title: 'فروشگاه تستی',
    payment_bridge_secret: 'test-secret-10',
    payment_adapters: {
      zarinpal: { enabled: true, bridge_url: 'http://127.0.0.1:9/pay', title: 'زرین‌پال تستی' },
    },
    ...extra,
  };
  await store.saveConnections(conn);
}

function bootOf(text) {
  const m = text.match(/const BOOT = (\{.*?\});\nconst S =/s);
  assert.ok(m, 'BOOT json present');
  return JSON.parse(m[1]);
}

// ---------------------------------------------------------------------------

test('fresh install: root is the vitrine by default (no activation tick)', async () => {
  const root = await req('/');
  assert.equal(root.status, 200);
  assert.match(root.text, /فروشگاه آنلاین/); // default shop title from stock config
  assert.doesNotMatch(root.text, /S4_LOADED_VERSION/);
  // Self-hosted Vazirmatn subset (no CDN dependency for the vitrine).
  assert.match(root.text, /\/fonts\/vazirmatn-arabic-400-normal\.woff2/);
  assert.doesNotMatch(root.text, /cdn\.jsdelivr\.net/);
  const font = await req('/fonts/vazirmatn-arabic-400-normal.woff2');
  assert.equal(font.status, 200);
  assert.match(font.headers.get('content-type'), /font\/woff2/);
  assert.ok(font.text.length > 1000);

  const admin = await req('/admin');
  assert.equal(admin.status, 200);
  assert.match(admin.text, /S4_LOADED_VERSION='10\.809'/);

  // sf_auth is routed at the root with zero configuration (no enable flag).
  const reg = await sfPost('/?sf_auth=register', {
    name: 'مشتری پیش‌فرض', phone: '09120009988', password: 'demo-pass',
  });
  assert.equal(reg.status, 200);
  assert.match(reg.setCookie, /s4_sf_session=/);
});

test('enabled storefront: root is the vitrine, /admin is the scraper page', async () => {
  await seedStorefront();

  const root = await req('/');
  assert.equal(root.status, 200);
  assert.match(root.text, /فروشگاه تستی/);
  assert.match(root.text, /کالای یک تستی/);
  const boot = bootOf(root.text);
  assert.equal(boot.meta.standalone, true);
  assert.equal(boot.meta.catalog_source, 'scraper');
  assert.equal(boot.products.length, 2);
  assert.match(boot.ajax.cartNonce, /^[0-9a-f]{64}$/);
  assert.ok(boot.gateways.some((g) => g.id === 'zarinpal' && g.available === true));
  assert.ok(boot.gateways.some((g) => g.id === 'cod' && g.available === true));

  const admin = await req('/admin');
  assert.equal(admin.status, 200);
  assert.match(admin.text, /S4_LOADED_VERSION='10\.809'/);

  const legacy = await req('/index.html');
  assert.equal(legacy.status, 200);
  assert.match(legacy.text, /S4_LOADED_VERSION='10\.809'/);

  const detailId = boot.products[0].id;
  const detail = await req('/?product=' + encodeURIComponent(detailId));
  assert.equal(detail.status, 200);
  assert.match(detail.text, /"@type":"Product"/);
  assert.match(detail.text, /کالای یک تستی/);
});

let boot;
let nonce;
let productId;
test('gateways + shipping actions follow the standalone contract', async () => {
  const root = await req('/');
  boot = bootOf(root.text);
  nonce = boot.ajax.cartNonce;
  productId = boot.products[0].id;

  const gw = await sfPost('/?s4_standalone=1', { action: 'scraper_get_payment_gateways' });
  assert.equal(gw.status, 200);
  assert.equal(gw.json.success, true);
  assert.equal(gw.json.data.mode, 'standalone');
  assert.ok(gw.json.data.gateways.some((g) => g.id === 'zarinpal'));

  const shipLow = await sfPost('/?s4_standalone=1', { action: 'scraper_calc_shipping', subtotal: '100000' });
  assert.equal(shipLow.json.success, true);
  const postLow = shipLow.json.data.methods.find((m) => m.id === 'post');
  assert.equal(postLow.cost, 45000);

  const shipFree = await sfPost('/?s4_standalone=1', { action: 'scraper_calc_shipping', subtotal: '500000' });
  const postFree = shipFree.json.data.methods.find((m) => m.id === 'post');
  assert.equal(postFree.cost, 0);
});

let codOrderId;
test('place order: bad nonce 403, COD order succeeds with server-side totals', async () => {
  const bad = await sfPost('/?s4_standalone=1', {
    action: 'scraper_custom_checkout_place_order', nonce: 'nope',
    items: JSON.stringify([{ id: productId, qty: 1 }]),
    name: 'مشتری تستی', phone: '09123456789', province: 'تهران', city: 'تهران',
    address: 'خیابان تست ۱', shipping_method: 'post', payment_method: 'cod',
  });
  assert.equal(bad.status, 403);

  const ok = await sfPost('/?s4_standalone=1', {
    action: 'scraper_custom_checkout_place_order', nonce,
    items: JSON.stringify([{ id: productId, qty: 2 }]),
    name: 'مشتری تستی', phone: '09123456789', province: 'تهران', city: 'تهران',
    address: 'خیابان تست ۱', shipping_method: 'post', payment_method: 'cod',
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.success, true);
  assert.match(ok.json.data.order_id, /^s4o_/);
  assert.equal(ok.json.data.payment_method, 'cod');
  assert.equal(ok.json.data.needs_payment, false);
  // 2 × 150000 + post 45000 (below free threshold of 400000 subtotal? subtotal is 300000 < 400000)
  assert.equal(ok.json.data.total, 345000);
  codOrderId = ok.json.data.order_id;

  const empty = await sfPost('/?s4_standalone=1', {
    action: 'scraper_custom_checkout_place_order', nonce, items: '[]',
    name: 'x', phone: '09120000000', province: 'تهران', city: 'تهران', address: 'y',
    shipping_method: 'post', payment_method: 'cod',
  });
  assert.equal(empty.status, 422);
});

let onlineOrderId;
let onlineSig;
test('online gateway: unreachable bridge -> 502, callback sig flow -> paid return', async () => {
  const placed = await sfPost('/?s4_standalone=1', {
    action: 'scraper_custom_checkout_place_order', nonce,
    items: JSON.stringify([{ id: productId, qty: 1 }]),
    name: 'مشتری آنلاین', phone: '09129876543', province: 'تهران', city: 'تهران',
    address: 'خیابان پرداخت ۲', shipping_method: 'post', payment_method: 'zarinpal',
  });
  assert.equal(placed.status, 502);
  const m = String(placed.json.data).match(/s4o_[A-Za-z0-9_]+/);
  assert.ok(m, 'order id echoed on bridge failure');
  onlineOrderId = m[0];
  // PHP parity: nonce = HMAC(secret,'standalone-storefront');
  // sig = HMAC(nonce, `${orderId}|${gateway}`).
  const nonceKey = createHmac('sha256', 'test-secret-10').update('standalone-storefront').digest('hex');
  onlineSig = createHmac('sha256', nonceKey).update(`${onlineOrderId}|zarinpal`).digest('hex');

  const badCb = await req(`/?s4_standalone_payment=callback&order=${onlineOrderId}&gateway=zarinpal&sig=bad`);
  assert.equal(badCb.status, 403);

  const cb = await req(`/?s4_standalone_payment=callback&order=${onlineOrderId}&gateway=zarinpal&sig=${onlineSig}`);
  assert.equal(cb.status, 303);
  assert.match(cb.location, /s4_paid=1/);

  const back = await req(`/?s4_paid=1&s4_order=${onlineOrderId}&s4_gateway=zarinpal&s4_sig=${onlineSig}`);
  assert.equal(back.status, 200);
  const backBoot = bootOf(back.text);
  assert.equal(backBoot.paid_order.paid, true);
  assert.equal(backBoot.paid_order.order_id, onlineOrderId);
});

let customerCookie;
test('customer register/login: Persian-digit phone normalizes, orders attach to account', async () => {
  const reg = await sfPost('/?sf_auth=register', {
    name: 'مشتری یک', phone: '۰۹۱۲۳۴۵۶۷۸۹', password: 'cust-pass',
  });
  assert.equal(reg.status, 200);
  assert.equal(reg.json.success, true);
  assert.match(reg.setCookie, /s4_sf_session=/);
  customerCookie = reg.cookiePair;

  const dup = await sfPost('/?sf_auth=register', {
    name: 'مشتری یک', phone: '09123456789', password: 'cust-pass',
  });
  assert.equal(dup.status, 409);

  const me = await req('/?sf_me=1', { cookie: customerCookie });
  assert.equal(me.json.data.customer.phone, '09123456789');
  assert.equal(me.json.data.customer.name, 'مشتری یک');

  const orders = await req('/?sf_orders=1', { cookie: customerCookie });
  assert.equal(orders.json.success, true);
  assert.ok(orders.json.data.orders.some((o) => o.id === codOrderId));

  const badLogin = await sfPost('/?sf_auth=login', { username: '09123456789', password: 'wrong' });
  assert.equal(badLogin.status, 401);

  const login = await sfPost('/?sf_auth=login', { username: '09123456789', password: 'cust-pass' });
  assert.equal(login.status, 200);
  assert.equal(login.json.data.kind, 'customer');
  assert.equal(login.json.data.redirect, '/');
});

test('checkout_require_login: anonymous order 401, customer session passes', async () => {
  const conn = await store.loadConnections();
  conn.standalone_storefront.checkout_require_login = true;
  await store.saveConnections(conn);

  const anon = await sfPost('/?s4_standalone=1', {
    action: 'scraper_custom_checkout_place_order', nonce,
    items: JSON.stringify([{ id: productId, qty: 1 }]),
    name: 'ناشناس', phone: '09120000001', province: 'تهران', city: 'تهران',
    address: 'آدرس', shipping_method: 'post', payment_method: 'cod',
  });
  assert.equal(anon.status, 401);

  const authed = await sfPost('/?s4_standalone=1', {
    action: 'scraper_custom_checkout_place_order', nonce,
    items: JSON.stringify([{ id: productId, qty: 1 }]),
    name: 'مشتری یک', phone: '09123456789', province: 'تهران', city: 'تهران',
    address: 'آدرس', shipping_method: 'post', payment_method: 'cod',
  }, customerCookie);
  assert.equal(authed.status, 200);

  conn.standalone_storefront.checkout_require_login = false;
  await store.saveConnections(conn);
});

let staffCookie;
test('staff login through the storefront form redirects to /admin', async () => {
  const now = Math.floor(Date.now() / 1000);
  await writeFile(join(dataDir, '.s4-user-access.json'), JSON.stringify({
    schema: 1,
    enabled: true,
    users: {
      admin: {
        username: 'admin', display_name: 'مدیر', role: 'admin',
        password_hash: '', created_at: now, updated_at: now,
      },
      boss: {
        username: 'boss', display_name: 'رئیس فروشگاه', role: 'admin',
        password_hash: hashPassword('bosspass', 4), created_at: now, updated_at: now,
      },
      member1: {
        username: 'member1', display_name: 'کاربر عادی', role: 'user',
        password_hash: hashPassword('memberpass', 4), created_at: now, updated_at: now,
      },
    },
    sessions: {},
    updated_at: now,
  }));

  const login = await sfPost('/?sf_auth=login', { username: 'boss', password: 'bosspass' });
  assert.equal(login.status, 200);
  assert.equal(login.json.data.kind, 'staff');
  assert.equal(login.json.data.redirect, '/admin');
  assert.equal(login.json.data.user.username, 'boss');
  assert.match(login.setCookie, /s4_access_/);
  staffCookie = login.cookiePair;

  const admin = await req('/admin', { cookie: staffCookie });
  assert.equal(admin.status, 200);
  assert.match(admin.text, /S4_LOADED_VERSION='10\.809'/);

  const anonAdmin = await req('/admin');
  assert.equal(anonAdmin.status, 200);
  assert.match(anonAdmin.text, /ورود به فضای کاری/);

  // Plain staff users land in the member workspace, not the scraper UI.
  const memberLogin = await sfPost('/?sf_auth=login', { username: 'member1', password: 'memberpass' });
  assert.equal(memberLogin.json.data.kind, 'staff');
  assert.equal(memberLogin.json.data.redirect, '/admin');
  const ws = await req('/admin', { cookie: memberLogin.cookiePair });
  assert.equal(ws.status, 200);
  assert.match(ws.text, /بررسی واجد شرایط سفارش/);
  const noPanel = await req('/admin?wp_plugins=1', { cookie: memberLogin.cookiePair });
  assert.equal(noPanel.status, 403);

  // The storefront at root stays public even with access enabled.
  const root = await req('/');
  assert.equal(root.status, 200);
  assert.match(root.text, /فروشگاه تستی/);
});

test('torob feed is public and priced in IRR units', async () => {
  const feed = await req('/?torob_feed=1');
  assert.equal(feed.status, 200);
  assert.equal(feed.json.api_version, 'torob_api_v3');
  assert.equal(feed.json.total, 2);
  const item = feed.json.products[0];
  assert.match(item.page_unique, /^sp_[a-f0-9]{32}$/);
  assert.ok(item.current_price >= 900000); // تومان × 10
  assert.equal(typeof item.availability, 'boolean');

  const badApi = await sfPost('/?torob_api=1', { token: 'garbage' });
  assert.equal(badApi.status, 401);
});

test('wp_plugins status + bridge secret rotation (staff-gated)', async () => {
  const anon = await req('/admin?wp_plugins=1');
  assert.equal(anon.status, 401);

  const st = await req('/admin?wp_plugins=1', { cookie: staffCookie });
  assert.equal(st.status, 200);
  assert.equal(st.json.ok, true);
  assert.equal(st.json.storefront.enabled, true);
  assert.equal(st.json.storefront.root_active, true);
  assert.equal(st.json.bridge.secret_set, true);
  assert.ok(st.json.bridge.orders_total >= 3);
  assert.match(st.json.bridge.secret_masked, /^••••/);
  assert.ok(st.json.adapters.some((a) => a.id === 'zarinpal' && a.ready === true));

  const beforeSecret = (await store.loadConnections()).standalone_storefront.payment_bridge_secret;
  const rotated = await sfPost('/admin?wp_plugin_save=1', {
    action: 'wp_plugin_save', plugin: 'bridge', generate: '1',
  }, staffCookie);
  assert.equal(rotated.status, 200);
  assert.equal(rotated.json.ok, true);
  const afterSecret = (await store.loadConnections()).standalone_storefront.payment_bridge_secret;
  assert.notEqual(afterSecret, beforeSecret);
  assert.equal(afterSecret.length, 48);

  // Masked secret round-trip must not overwrite with bullets.
  const masked = await sfPost('/admin?wp_plugin_save=1', {
    action: 'wp_plugin_save', plugin: 'bridge', bridge_secret: '••••abcd',
  }, staffCookie);
  assert.equal(masked.status, 200);
  assert.equal((await store.loadConnections()).standalone_storefront.payment_bridge_secret, afterSecret);
});

test('scraper_code set disables the root storefront (PHP parity)', async () => {
  const conn = await store.loadConnections();
  conn.standalone_storefront.scraper_code = 'secret-code';
  await store.saveConnections(conn);

  const root = await req('/');
  assert.equal(root.status, 200);
  // Gate now applies: anonymous sees the access login page, not the vitrine.
  assert.match(root.text, /ورود به فضای کاری/);
  assert.doesNotMatch(root.text, /const BOOT =/);

  conn.standalone_storefront.scraper_code = '';
  await store.saveConnections(conn);
  const back = await req('/');
  assert.match(back.text, /فروشگاه تستی/);
});

test('array-shaped profiles.json (PHP numeric keys) loads and feeds the vitrine', async () => {
  // PHP loadProfiles() accepts a JSON list; the Node port must too, or a
  // list-shaped profiles.json reads as zero profiles and the storefront
  // (and Torob feed) come up empty despite extracted products on disk.
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify([
    {
      url: 'https://example.com/shop-array',
      products: [
        ['a1', { title: 'کالای آرایه‌ای یک', price: 210000, category: 'دیجیتال', in_stock: true }],
        ['a2', { title: 'کالای آرایه‌ای دو', sale_price: 99000, category: 'دیجیتال' }],
      ],
    },
    {
      key: 'explicit-key',
      products: [
        ['b1', { title: 'کالای کلید صریح', price: 50000, category: 'عمومی' }],
      ],
    },
  ]));

  const loaded = await store.loadProfiles();
  assert.equal(Object.keys(loaded).length, 2);
  assert.ok(Object.prototype.hasOwnProperty.call(loaded, 'explicit-key'));

  const feed = await req('/?torob_feed=1');
  assert.equal(feed.status, 200);
  assert.equal(feed.json.total, 3);
  assert.ok(feed.json.products.some((p) => p.title === 'کالای آرایه‌ای یک'));

  const root = await req('/');
  assert.equal(root.status, 200);
  assert.match(root.text, /کالای آرایه‌ای یک/);
  assert.match(root.text, /کالای کلید صریح/);
});

test('blank panel save does not wipe stored storefront settings (list adapters)', async () => {
  const blankAdapter = { enabled: false, bridge_url: '', secret: '', merchant_id: '', api_key: '', terminal_id: '' };
  const conn0 = await store.loadConnections();
  conn0.standalone_storefront = {
    enabled: true,
    shop_title: 'فروشگاه آنلاین صباشاپ',
    shop_subtitle: 'زیرعنوان قبلی',
    accent_color: '#0e7490',
    currency_symbol: 'تومان',
    products_per_page: 30,
    scraper_code: 'secret-code',
    payment_bridge_secret: 'old-bridge-secret',
    store_template: 'bazaar',
    store_palette: 'forest',
    // PHP-style LIST of adapters, as synced/legacy files may carry.
    payment_adapters: [
      { id: 'zarinpal', enabled: 1, bridge_url: 'https://bridge.example.com/pay', secret: 'zs-old', title: 'زرین‌پال' },
    ],
  };
  await store.saveConnections(conn0);

  // Collect from a not-yet-hydrated form: everything blank except enabled.
  const blanks = {
    enabled: true, scraper_code: '', payment_bridge_secret: '',
    shop_title: '', shop_subtitle: '', accent_color: '', currency_symbol: '',
    products_per_page: 20,
    payment_adapters: {
      zarinpal: { ...blankAdapter }, zibal: { ...blankAdapter },
      torobpay: { ...blankAdapter }, digipay: { ...blankAdapter },
    },
  };
  const r = await saveConnections(store, { standalone_storefront: JSON.stringify(blanks) });
  assert.equal(r.payload.ok, true);
  const ss = (await store.loadConnections()).standalone_storefront;
  assert.equal(ss.enabled, true);
  assert.equal(ss.shop_title, 'فروشگاه آنلاین صباشاپ');
  assert.equal(ss.shop_subtitle, 'زیرعنوان قبلی');
  assert.equal(ss.accent_color, '#0e7490');
  assert.equal(ss.payment_bridge_secret, 'old-bridge-secret');
  assert.equal(ss.store_template, 'bazaar');
  assert.equal(ss.store_palette, 'forest');
  assert.equal(ss.scraper_code, ''); // explicit clear still works
  assert.equal(ss.payment_adapters.zarinpal.bridge_url, 'https://bridge.example.com/pay');
  assert.equal(ss.payment_adapters.zarinpal.secret, 'zs-old');

  // Partial save without the enabled key must not disable the vitrine.
  const r2 = await saveConnections(store, {
    standalone_storefront: JSON.stringify({ shop_title: 'عنوان جدید صباشاپ' }),
  });
  assert.equal(r2.payload.ok, true);
  const ss2 = (await store.loadConnections()).standalone_storefront;
  assert.equal(ss2.enabled, true);
  assert.equal(ss2.shop_title, 'عنوان جدید صباشاپ');
  assert.equal(ss2.payment_bridge_secret, 'old-bridge-secret');
});

test('storefront gateway list reads list-shaped adapters from disk', async () => {
  const conn = await store.loadConnections();
  conn.standalone_storefront.enabled = true;
  conn.standalone_storefront.scraper_code = '';
  conn.standalone_storefront.payment_adapters = [
    { id: 'zarinpal', enabled: 1, bridge_url: 'https://bridge.example.com/pay', title: 'زرین‌پال لیستی' },
  ];
  await store.saveConnections(conn);

  const gw = await sfPost('/?s4_standalone=1', { action: 'scraper_get_payment_gateways' });
  assert.equal(gw.status, 200);
  const z = gw.json.data.gateways.find((g) => g.id === 'zarinpal');
  assert.equal(z.available, true);
  assert.equal(z.title, 'زرین‌پال لیستی');
});

test('product rows are cached by profiles mtime and invalidated on save', async () => {
  const cn = await store.loadConnections();
  const rows1 = await standaloneProductRows(store, cn);
  assert.ok(rows1.size >= 1);
  const rows2 = await standaloneProductRows(store, cn);
  assert.equal(rows2, rows1); // same Map instance: cache hit, no re-parse

  await store.saveProfiles({
    fresh1: {
      title: 'تازه',
      products: [['n1', { title: 'کالای کش جدید', price: 12345, category: 'عمومی' }]],
    },
  });
  const rows3 = await standaloneProductRows(store, await store.loadConnections());
  assert.notEqual(rows3, rows1);
  assert.ok([...rows3.values()].some((p) => p.title === 'کالای کش جدید'));
});
