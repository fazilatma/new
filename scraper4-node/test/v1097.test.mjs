// v10.797 — Snappshop apix capped total_pages: extraction must not
// stop at the API-reported page count when pages still deliver
// fresh products. Scenarios against a fake apix server:
//  - fragrances-perfumes: reported total_pages=3 (capped), but
//    pagination.total=12 items over 3-per-page -> 4 real pages.
//  - women-shoes: reported total_pages=2, no item total, 3 real pages.
//  - kitchen-appliances: reported total_pages=2, total=6; pages past
//    the end wrap to duplicates -> natural end, no resume loop.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as httpCreateServer } from 'node:http';

let server;
let base;
let dataDir;
let apixSrv;
let fetchMod;

function snapItem(i) {
  return {
    id: `p${i}`,
    title: `محصول تست ${i + 1}`,
    href: `/product/snp-${880000 + i}`,
    image: { src: `https://cdn.snappshop.ir/x/${i}.jpg` },
    price: { price: 100000 + i * 1000, discounted_price: 0 },
  };
}

const SCEN = {
  'fragrances-perfumes': { total: 12, reported: 3, per: 3 },
  'women-shoes': { total: 9, reported: 2, per: 3, omitTotal: true },
  'kitchen-appliances': { total: 6, reported: 2, per: 3, wrap: true },
};

function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; });
    req.on('end', () => {
      try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); }
    });
  });
}

function startFakeApix() {
  const srv = httpCreateServer(async (req, res) => {
    const u = new URL(req.url, 'http://apix.invalid');
    const json = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (u.pathname === '/guest/v2/token') return json(200, { data: { token: 'tok-test' } });
    if (req.headers.authorization !== 'Bearer tok-test') return json(401, { error: 'unauthorized' });
    if (u.pathname === '/landing/v2' && req.method === 'POST') {
      const body = await readBody(req);
      const sc = SCEN[body.slug];
      if (!sc) return json(200, { data: { structure: [] } });
      const skip = parseInt(body.skip ?? 0, 10) || 0;
      let items;
      if (sc.wrap && skip * sc.per >= sc.total) {
        items = Array.from({ length: sc.per }, (_, k) => snapItem(k));
      } else {
        items = [];
        for (let i = skip * sc.per; i < Math.min(sc.total, (skip + 1) * sc.per); i++) {
          items.push(snapItem(i));
        }
      }
      const pagination = { total_pages: sc.reported, current_page: skip };
      if (!sc.omitTotal) pagination.total = sc.total;
      return json(200, { data: { structure: [{ section_type: 'plp', pagination, items }] } });
    }
    return json(404, { error: `unhandled ${req.method} ${u.pathname}` });
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

async function getJson(path) {
  const res = await fetch(base + path);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

async function postForm(fields) {
  const res = await fetch(base + '/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, body, text };
}

function snapProfile(slug, name) {
  return {
    name,
    url: `https://snappshop.ir/category/${slug}`,
    pages: 0,
    pagType: 'query_page',
    pagVal: '',
    extractionEngine: 'snappshop_api',
    selectors: {},
    detailSelectors: {},
    gallery: { mode: 'off', enabled: false },
    syncConfig: { enabled: false, interval: 0 },
    products: [],
    productsOrder: [],
  };
}

before(async () => {
  const apix = await startFakeApix();
  apixSrv = apix.srv;
  process.env.S4_SNAPPSHOP_APIX_BASE = apix.base;

  fetchMod = await import('../src/fetch.mjs');

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1097-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({}));
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    'snappshop.ir_category_fragrances_perfumes': snapProfile('fragrances-perfumes', 'عطر تست'),
    'snappshop.ir_category_women_shoes': snapProfile('women-shoes', 'کفش تست'),
    'snappshop.ir_category_kitchen_appliances': snapProfile('kitchen-appliances', 'آشپزخانه تست'),
  }));

  const { createServer } = await import('../server.mjs');
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (apixSrv) apixSrv.close();
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

async function runList(profileKey) {
  const run = await postForm({
    action: 'backend_extract',
    profile_key: profileKey,
    phase: 'list',
    direct: '1',
    pages: '0',
  });
  assert.equal(run.status, 200, run.text);
  assert.ok(run.body && run.body.ok !== false, run.text);
  const qs = await getJson('/?extract_queue_status=1');
  assert.equal(qs.status, 200);
  const row = (qs.json.entries || []).find((e) => e.profile_key === profileKey);
  return { run: run.body, row };
}

test('v10.797 fetch layer surfaces apix pagination item total + raw items count', async () => {
  const r = await fetchMod.fetchHtml('https://snappshop.ir/category/fragrances-perfumes?page=2', 10);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.snappshop_total_pages, 3); // capped report
  assert.equal(r.snappshop_pagination_total, 12); // real item total
  assert.equal(r.snappshop_items_count, 3);
  assert.equal(r.snappshop_current_page, 1);
});

test('v10.797 derived total: fragrances extracts all 12 items past the reported 3 pages', async () => {
  const { run, row } = await runList('snappshop.ir_category_fragrances_perfumes');
  assert.equal(run.extracted, 12, JSON.stringify(run));
  assert.ok(row, 'queue row present');
  assert.equal(row.products_count, 12);
  const ev = row.list_evidence || {};
  assert.equal(ev.api_total_items, 12);
  assert.ok(ev.last_page >= 4, `last_page=${ev.last_page}`);
  assert.equal(ev.stop_reason, 'api_total_pages');
});

test('v10.797 probing without item total: women-shoes extracts past reported 2 pages', async () => {
  const { run, row } = await runList('snappshop.ir_category_women_shoes');
  assert.equal(run.extracted, 9, JSON.stringify(run));
  assert.ok(row, 'queue row present');
  assert.equal(row.products_count, 9);
  const ev = row.list_evidence || {};
  assert.ok(ev.last_page >= 3, `last_page=${ev.last_page}`);
  assert.equal(ev.stop_reason, 'api_total_pages');
});

test('v10.797 wrap-around duplicates past the end settle as natural end (no resume loop)', async () => {
  const { run, row } = await runList('snappshop.ir_category_kitchen_appliances');
  assert.equal(run.extracted, 6, JSON.stringify(run));
  assert.ok(row, 'queue row present');
  assert.equal(row.products_count, 6);
  const ev = row.list_evidence || {};
  assert.equal(ev.stop_reason, 'api_total_pages');
  assert.equal(ev.natural_end, true);
});

test('v10.797 index.html carries the v10.797 changelog entry', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /const S4_LOADED_VERSION='10\.845';/);
  assert.match(html, /\{v:'10\.822'/);
});
