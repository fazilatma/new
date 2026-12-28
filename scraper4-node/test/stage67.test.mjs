// Stage 6/7 tests: sync matrix build/fix against fake WooCommerce +
// Basalam APIs, manual sync (extract-resume → enqueue → send), send
// queue endpoints, retire-after-extract core, orders/chats endpoints
// and notifier helpers.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createFakeServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createServer } from '../server.mjs';
import { profileKey } from '../src/compat/urls.mjs';
import { createStore } from '../src/store.mjs';
import { matrixBareTitle, matrixPriceTone } from '../src/matrix.mjs';
import { prepareForSend, retireGuard } from '../src/send.mjs';
import {
  notifEventOn, notifMessengerChatId, notifPrereq,
} from '../src/notify.mjs';

// ------------------------------------------------------------ fake WooCommerce

const wooDb = new Map();
let wooNextId = 503;
wooDb.set(501, { id: 501, name: 'محصول یک', regular_price: '9000', status: 'publish', date_created_gmt: '2026-01-01T00:00:00Z' });
wooDb.set(502, { id: 502, name: 'محصول دو', regular_price: '20000', status: 'publish', date_created_gmt: '2026-01-01T00:00:00Z' });

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { resolve({}); }
    });
  });
}

function startFakeWoo() {
  const srv = createFakeServer(async (req, res) => {
    const u = new URL(req.url || '/', 'http://localhost');
    if (u.pathname === '/img1.jpg') {
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      return res.end(Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    }
    const path = u.pathname.replace(/^\/wp-json\/wc\/v3/, '');
    const json = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (path === '/products' && req.method === 'GET') {
      let rows = [...wooDb.values()].filter((p) => p.status !== 'trash');
      const search = u.searchParams.get('search') || '';
      if (search) rows = rows.filter((p) => p.name.includes(search));
      const perPage = parseInt(u.searchParams.get('per_page') || '100', 10) || 100;
      const page = parseInt(u.searchParams.get('page') || '1', 10) || 1;
      return json(200, rows.slice((page - 1) * perPage, page * perPage));
    }
    if (path === '/products' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const id = wooNextId++;
      const row = {
        id, name: String(body.name ?? ''), regular_price: String(body.regular_price ?? ''),
        status: String(body.status ?? 'draft'), date_created_gmt: '2026-01-01T00:00:00Z',
      };
      wooDb.set(id, row);
      return json(201, row);
    }
    const mProd = /^\/products\/(\d+)$/.exec(path);
    if (mProd) {
      const id = parseInt(mProd[1], 10);
      const row = wooDb.get(id);
      if (!row) return json(404, { message: 'not found' });
      if (req.method === 'PUT') {
        const body = await readJsonBody(req);
        if (body.regular_price !== undefined) row.regular_price = String(body.regular_price);
        if (body.name !== undefined) row.name = String(body.name);
        if (body.status !== undefined) row.status = String(body.status);
        return json(200, row);
      }
      if (req.method === 'DELETE') {
        wooDb.delete(id);
        return json(200, { id, deleted: true });
      }
      if (req.method === 'GET') return json(200, row);
    }
    if (path === '/orders' && req.method === 'GET') return json(200, []);
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: `unhandled ${req.method} ${u.pathname}` }));
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// ------------------------------------------------------------ fake Basalam

const bslDb = new Map();
let bslNextId = 610;
bslDb.set(601, {
  id: 601, title: 'محصول یک', status: 2976,
  revision: { primary_price: 90000, stock: 5, title: 'محصول یک' },
  created_at: '2026-01-01T00:00:00Z',
});

const PARCEL = {
  id: 7001,
  status: { value: 5017, title: 'در انتظار بررسی' },
  customer: { name: 'مشتری تست', cellphone: '09120000000' },
  address: { city: 'تهران', full_address: 'نشانی تست' },
  items: [{ title: 'محصول یک', quantity: 2, price: 100000, product_id: 601 }],
  total_price: 100000,
  tracking_code: '',
  created_at: '2026-01-01T00:00:00Z',
};

const CHAT = {
  id: 88,
  contact: { name: 'سارا محمدی' },
  last_message: { content: { text: 'سلام، موجوده؟' }, sender: { name: 'سارا محمدی' } },
  unseen_message_count: 2,
  updated_at: '2026-01-02T00:00:00Z',
  vendor_id: 100,
};

function bslRow(row) {
  return {
    id: row.id, title: row.title, status: row.status,
    revision: { ...row.revision },
    created_at: row.created_at || '2026-01-01T00:00:00Z',
  };
}

function startFakeBsl() {
  const srv = createFakeServer(async (req, res) => {
    const u = new URL(req.url || '/', 'http://localhost');
    const json = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (!u.pathname.startsWith('/v1/')) { res.writeHead(404); return res.end('nf'); }
    if (req.headers.authorization !== 'Bearer tok123') return json(401, { message: 'unauthorized' });
    const path = u.pathname.slice(3); // strip /v1

    if (path === '/files' && req.method === 'POST') {
      req.resume();
      req.on('end', () => json(200, { id: 9001 }));
      return;
    }
    if (path === '/categories' && req.method === 'GET') {
      return json(200, { data: [{ id: 1, title: 'دستهٔ اصلی', children: [{ id: 2, title: 'زیرشاخه' }] }] });
    }
    if (path === '/vendor-parcels' && req.method === 'GET') {
      return json(200, { data: [PARCEL] });
    }
    if (path === '/chats' && req.method === 'GET') {
      return json(200, { data: { chats: [CHAT] } });
    }
    const chatMsgs = /^\/chats\/(\d+)\/messages$/.exec(path);
    if (chatMsgs) {
      if (req.method === 'GET') return json(200, { data: { messages: [] } });
      if (req.method === 'POST') { await readJsonBody(req); return json(200, { data: { id: 1 } }); }
    }
    const vendorProducts = /^\/vendors\/100\/products(?:\/(\d+))?$/.exec(path);
    if (vendorProducts) {
      const pid = vendorProducts[1] ? parseInt(vendorProducts[1], 10) : 0;
      if (req.method === 'GET' && !pid) {
        let rows = [...bslDb.values()];
        const titleQ = u.searchParams.get('title') || '';
        if (titleQ) rows = rows.filter((r) => r.title === titleQ || r.title.includes(titleQ));
        const page = parseInt(u.searchParams.get('page') || '1', 10) || 1;
        const per = parseInt(u.searchParams.get('per_page') || '100', 10) || 100;
        return json(200, { data: rows.slice((page - 1) * per, page * per).map(bslRow) });
      }
      if (req.method === 'POST' && !pid) {
        const body = await readJsonBody(req);
        const id = bslNextId++;
        const row = {
          id, title: String(body.title ?? ''), status: parseInt(body.status ?? 2976, 10) || 2976,
          revision: { primary_price: parseInt(body.primary_price ?? 0, 10) || 0, stock: parseInt(body.stock ?? 0, 10) || 0, title: String(body.title ?? '') },
          created_at: '2026-01-01T00:00:00Z',
        };
        bslDb.set(id, row);
        return json(201, { data: bslRow(row) });
      }
      if (pid) {
        const row = bslDb.get(pid);
        if (!row) return json(404, { message: 'not found' });
        if (req.method === 'GET') return json(200, { data: bslRow(row) });
        if (req.method === 'PATCH' || req.method === 'PUT') {
          const body = await readJsonBody(req);
          if (body.primary_price !== undefined) row.revision.primary_price = parseInt(body.primary_price, 10) || 0;
          if (body.stock !== undefined) row.revision.stock = parseInt(body.stock, 10) || 0;
          if (body.status !== undefined) row.status = parseInt(body.status, 10) || row.status;
          if (body.title !== undefined) row.title = String(body.title);
          return json(200, { data: bslRow(row) });
        }
        if (req.method === 'DELETE') { bslDb.delete(pid); return json(200, { data: {} }); }
      }
    }
    const globalProduct = /^\/products(?:\/(\d+))?$/.exec(path);
    if (globalProduct) {
      const pid = globalProduct[1] ? parseInt(globalProduct[1], 10) : 0;
      if (req.method === 'POST' && !pid) {
        const body = await readJsonBody(req);
        const id = bslNextId++;
        const row = {
          id, title: String(body.title ?? ''), status: parseInt(body.status ?? 2976, 10) || 2976,
          revision: { primary_price: parseInt(body.primary_price ?? 0, 10) || 0, stock: parseInt(body.stock ?? 0, 10) || 0, title: String(body.title ?? '') },
          created_at: '2026-01-01T00:00:00Z',
        };
        bslDb.set(id, row);
        return json(201, { data: bslRow(row) });
      }
      if (pid) {
        const row = bslDb.get(pid);
        if (!row) return json(404, { message: 'not found' });
        if (req.method === 'GET') return json(200, { data: bslRow(row) });
        if (req.method === 'PATCH' || req.method === 'PUT') {
          const body = await readJsonBody(req);
          if (body.primary_price !== undefined) row.revision.primary_price = parseInt(body.primary_price, 10) || 0;
          if (body.stock !== undefined) row.revision.stock = parseInt(body.stock, 10) || 0;
          if (body.status !== undefined) row.status = parseInt(body.status, 10) || row.status;
          return json(200, { data: bslRow(row) });
        }
        if (req.method === 'DELETE') { bslDb.delete(pid); return json(200, { data: {} }); }
      }
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: `unhandled ${req.method} ${u.pathname}` }));
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// ------------------------------------------------------------ setup

let server; let base; let dataDir; let wooSrv; let wooBase; let bslSrv; let bslBase;
let PROFILE_KEY;
let wooState; let bslState;

async function getJson(path) {
  const res = await fetch(base + path);
  return res.json();
}

async function waitFor(label, fn, timeoutMs = 30000, stepMs = 250) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeoutMs) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error(`timeout waiting for ${label}`);
}

before(async () => {
  ({ srv: wooSrv, base: wooBase } = await startFakeWoo());
  ({ srv: bslSrv, base: bslBase } = await startFakeBsl());
  dataDir = await mkdtemp(join(tmpdir(), 's4-stage67-'));

  const connections = {
    woocommerce: {
      store_url: wooBase, consumer_key: 'ck_test', consumer_secret: 'cs_test',
      default_category: 0, default_status: 'publish', stock_quantity: 10, manage_stock: false,
      price_mode: 'none', price_val: 0, price_round: 0,
      sync_mode: 'api', sync_fallback: 'api_then_direct',
    },
    basalam: {
      token: 'tok123', vendor_id: 100, preparation_days: 3, weight: 500, package_weight: 0,
      stock: 10, category_id: 0, auto_category: false, send_all_shops: false,
      shop_send_mode: 'serial', delay_ms: 1, retry_delay_ms: 1,
      product_timeout_sec: 30, send_parallel_n: 1, fallback_cat_ids: [],
      price_mode: 'none', price_val: 0, price_round: 0,
      api_base: `${bslBase}/v1/`,
    },
    retire_mode: 'delete', retire_woo_action: 'delete', retire_bsl_action: 'delete',
    retire_max_pct: 30, retire_max_count: 50,
  };
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify(connections));

  const products = [
    ['p1', { key: 'p1', title: 'محصول یک', price: '10000', image: `${wooBase}/img1.jpg`, link: 'https://example.com/1' }],
    ['p2', { key: 'p2', title: 'محصول دو', price: '20000', image: `${wooBase}/img1.jpg`, link: 'https://example.com/2' }],
    ['p3', { key: 'p3', title: 'محصول سه', price: '30000', image: `${wooBase}/img1.jpg`, link: 'https://example.com/3' }],
  ];
  PROFILE_KEY = profileKey('https://example.com/shop');
  const profiles = {
    [PROFILE_KEY]: {
      name: 'فروشگاه تست',
      url: 'https://example.com/shop',
      products,
      productsOrder: ['p1', 'p2', 'p3'],
      priceMode: 'none', priceVal: 0, roundPrice: '0', titleSuffix: '',
      syncConfig: { enabled: false, target: 'both', wooAddUpdate: true, bslAddUpdate: true },
      selectors: {}, detailSelectors: {},
    },
  };
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify(profiles));

  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  wooState = wooDb;
  bslState = bslDb;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (wooSrv) wooSrv.close();
  if (bslSrv) bslSrv.close();
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

// ------------------------------------------------------------ units

test('matrixPriceTone thresholds', () => {
  assert.equal(matrixPriceTone(0, 0), 'na');
  assert.equal(matrixPriceTone(0, 50), 'no_src');
  assert.equal(matrixPriceTone(100, 0), 'missing_dst');
  assert.equal(matrixPriceTone(100, 100), 'ok');
  assert.equal(matrixPriceTone(100, 101), 'ok');
  assert.equal(matrixPriceTone(100, 104), 'warn');
  assert.equal(matrixPriceTone(100, 120), 'bad');
});

test('matrixBareTitle strips longest matching suffix once', () => {
  const bare = matrixBareTitle('محصول یک پسوند', ['پسوند']);
  assert.equal(bare, matrixBareTitle('محصول یک', []));
});

test('retireGuard: pct + count ceilings', () => {
  assert.equal(retireGuard(0, 10, {}).allow, false);
  assert.equal(retireGuard(1, 0, {}).blocked, true);
  assert.equal(retireGuard(1, 10, {}).allow, true);
  assert.equal(retireGuard(60, 1000, {}).blocked, true);
  assert.equal(retireGuard(40, 1000, {}).allow, true);
});

test('prepareForSend: suffix + profile price adjustment', () => {
  const prepared = prepareForSend(
    { titleSuffix: 'ویژه', priceMode: 'percent', priceVal: 10, roundPrice: '0' },
    'k1',
    { title: 'کالا', price: '10,000', image: 'a.jpg' },
  );
  assert.equal(prepared.title, 'کالا ویژه');
  assert.equal(prepared.final_price, '11000');
  assert.equal(prepared.price_unit, 'toman');
});

test('notifier helpers: chat routing, event defaults, prereq', () => {
  const cfg = { chat_id: '111', all_same: true, chat_ids: { orders: '222', conversations: '333' } };
  assert.equal(notifMessengerChatId(cfg, 'orders'), '111');
  assert.equal(notifMessengerChatId({ ...cfg, all_same: false }, 'orders'), '222');
  assert.equal(notifMessengerChatId({ ...cfg, all_same: false }, 'conversations'), '333');
  assert.equal(notifEventOn({}, 'order_new'), true);
  assert.equal(notifEventOn({ order_new: false }, 'order_new'), false);
  assert.equal(notifEventOn({}, 'cron_ping'), false);
  assert.match(notifPrereq({ basalam: { token: '', vendor_id: 0 } }), /توکن/);
  assert.match(
    notifPrereq({ basalam: { token: 't', vendor_id: 5 } }),
    /پیام‌رسان/,
  );
});

test('notifSend without messengers reports no_messenger; enabled-without-token fails loudly', async () => {
  const notifier = server.notifierService;
  const none = await notifier.notifSend({ basalam: { token: 't', vendor_id: 5 } }, 'سلام', 'order', [], 'orders', false);
  assert.equal(none.none, 'no_messenger');
  const fail = await notifier.notifSend(
    { basalam: { token: 't', vendor_id: 5 }, baleh: { enabled: true, token: '', chat_id: '1' } },
    'سلام تست',
    'order', [], 'orders', false,
  );
  assert.equal(fail.baleh, 'fail');
  assert.match(fail.baleh_err, /توکن/);
});

// ------------------------------------------------------------ connection test

test('test_woo probes the fake store', async () => {
  const out = await getJson('/?test_woo=1');
  assert.equal(out.ok, true);
});

// ------------------------------------------------------------ matrix build

test('sync matrix build: mismatch + missing detection vs fake dests', async () => {
  const start = await getJson('/?sync_matrix_start=1&destinations=woo,bsl:100');
  assert.equal(start.ok, true, JSON.stringify(start));

  const status = await waitFor('matrix done', async () => {
    const s = await getJson('/?sync_matrix_status=1');
    return s.done && !s.running ? s : null;
  }, 30000);
  const sum = status.summary;
  assert.ok(sum, 'summary present');
  assert.equal(sum.total, 3);
  assert.ok(sum.price_mismatch >= 1, `price_mismatch=${sum.price_mismatch}`);
  assert.ok(sum.missing_woo >= 1, `missing_woo=${sum.missing_woo}`);
  assert.ok(sum.missing_bsl >= 1, `missing_bsl=${sum.missing_bsl}`);

  const report = await getJson('/?sync_report=1');
  assert.equal(report.matrix.row_count, 3);
  const diag = await getJson('/?sync_diagnose=1');
  assert.ok(Array.isArray(diag.checks) && diag.checks.length >= 3);
});

// ------------------------------------------------------------ manual sync

test('manual sync (resume) sends all products to woo + basalam', async () => {
  const start = await getJson(`/?manual_sync=1&profile=${encodeURIComponent(PROFILE_KEY)}&resume=1`);
  assert.equal(start.ok, true, JSON.stringify(start));

  const done = await waitFor('manual sync done', async () => {
    const s = await getJson('/?manual_sync_status=1');
    return s.done && !s.running ? s : null;
  }, 40000);
  assert.equal(done.phase, 'done', JSON.stringify(done));
  assert.ok(done.woo?.queue_id, 'woo queue created');
  assert.ok(Array.isArray(done.bsl?.queue_ids) && done.bsl.queue_ids.length >= 1, 'bsl queue created');

  // Woo: محصول سه created at 30000, محصول یک corrected to 10000
  const wooByName = new Map([...wooState.values()].map((p) => [p.name, p]));
  assert.ok(wooByName.has('محصول سه'), 'woo has محصول سه');
  assert.equal(wooByName.get('محصول سه').regular_price, '30000');
  assert.equal(wooByName.get('محصول یک').regular_price, '10000');

  // Basalam: all three present, محصول یک patched to 100000 rial
  const bslByTitle = new Map([...bslState.values()].map((p) => [p.title, p]));
  assert.ok(bslByTitle.has('محصول دو'), 'bsl has محصول دو');
  assert.ok(bslByTitle.has('محصول سه'), 'bsl has محصول سه');
  assert.equal(bslByTitle.get('محصول یک').revision.primary_price, 100000);
  assert.equal(bslByTitle.get('محصول سه').revision.primary_price, 300000);

  // Queue + poll endpoints reflect the finished rows
  const qStatus = await getJson('/?woo_queue_status=1');
  assert.ok(qStatus.entries.length >= 1);
  assert.equal(qStatus.entries[0].status, 'done');
  const poll = await getJson('/?poll_woo=1');
  assert.ok(poll.queue_count >= 1);
  assert.equal(poll.has_more, false);
  const bslPoll = await getJson('/?poll_bsl=1');
  assert.ok(bslPoll.queue_count >= 1);

  // Pipeline rows exist
  const pipe = await getJson('/?sync_pipeline_status=1');
  assert.ok(Array.isArray(pipe.rows) && pipe.rows.length >= 1);
});

// ------------------------------------------------------------ retire

test('retireAfterExtract deletes removed woo product (guard allows)', async () => {
  const store = createStore(dataDir);
  const cn = await store.loadConnections();
  const profiles = await store.loadProfiles();
  const profile = profiles[PROFILE_KEY];
  const res = await server.syncService.retireAfterExtract(cn, profile, {
    ok: true, extracted: 10,
    removed_items: [{ key: 'p2', title: 'محصول دو', reason: 'حذف از مبدأ' }],
  }, 'woo', profile.syncConfig, PROFILE_KEY);
  assert.equal(res.result.retired, 1, JSON.stringify(res.result));
  assert.ok(![...wooState.values()].some((p) => p.name === 'محصول دو'), 'woo محصول دو deleted');

  const log = await getJson('/?retire_log=1');
  assert.equal(log.ok, true);
  assert.ok(log.rows.length >= 1);
});

test('retireAfterExtract skips when extract incomplete', async () => {
  const store = createStore(dataDir);
  const cn = await store.loadConnections();
  const profiles = await store.loadProfiles();
  const res = await server.syncService.retireAfterExtract(cn, profiles[PROFILE_KEY], {
    ok: true, partial: true, extracted: 3, removed_items: [{ key: 'p1', title: 'محصول یک' }],
  }, 'woo', profiles[PROFILE_KEY].syncConfig, PROFILE_KEY);
  assert.equal(res.skipped, 'extract_incomplete_or_guarded');
});

// ------------------------------------------------------------ orders/chats

test('bsl orders + chats endpoints normalize fake payloads', async () => {
  const orders = await getJson('/?bsl_orders_list=1');
  assert.equal(orders.ok, true, JSON.stringify(orders));
  assert.equal(orders.rows.length, 1);
  assert.equal(orders.rows[0].parcel_id, 7001);
  assert.equal(orders.rows[0].customer, 'مشتری تست');

  const chats = await getJson('/?bsl_chats_list=1');
  assert.equal(chats.ok, true, JSON.stringify(chats));
  assert.equal(chats.rows.length, 1);
  assert.equal(chats.rows[0].who, 'سارا محمدی');
  assert.equal(chats.rows[0].unseen, 2);

  const mgr = await getJson('/?orders_mgr_api=list&channel=bsl');
  assert.equal(mgr.ok, true);
  assert.ok(mgr.rows.some((r) => r.parcel_id === 7001));
});

test('queue stop endpoint responds ok', async () => {
  const out = await getJson('/?woo_stop=1');
  assert.equal(out.ok, true);
});
