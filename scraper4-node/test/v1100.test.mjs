// v10.800 — every long operation rides a long-lived SSE stream that
// is decoupled from the browser connection:
//  - ?extract_progress_stream=1 tails worker progress/queue state
//    until the job is terminal (observer only),
//  - detail_stream keeps fetching after a disconnect and persists
//    the collected fields into the profile server-side,
//  - explicit stream_stop (stream_id) aborts without persisting,
//  - SSE writer disables socket timeouts; list/detail/fetch-missing
//    stream loops never abort on disconnect.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as httpCreateServer } from 'node:http';
import { createServer } from '../server.mjs';

const SELECTORS = { container: '.card', title: '.name', price: '.price', link: 'a', image: 'img' };
const PK_A = 'fake_shop_a';
const PK_D = 'fake_shop_d';
const PK_E = 'fake_shop_e';

let server;
let base;
let dataDir;
let shopSrv;
let shopBase;

function cardHtml(n) {
  return `<div class="card"><a href="/item/${n}"><img src="/img${n}.jpg"></a>`
    + `<h3 class="name">محصول ${n}</h3><span class="price">${n * 1000}</span></div>`;
}

function pageHtml(cards) {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>${cards.join('')}</body></html>`;
}

function startFakeShop() {
  const srv = httpCreateServer((req, res) => {
    const u = new URL(req.url, 'http://shop.invalid');
    if (u.pathname.startsWith('/item/')) {
      const n = u.pathname.slice('/item/'.length);
      // Slow detail pages so abort/stop land mid-loop.
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><head><meta charset="utf-8"></head><body>`
          + `<img src="/img${n}.jpg"><span class="price">999000</span>`
          + `<div class="short-description">توضیحات محصول ${n}</div></body></html>`);
      }, 700);
      return;
    }
    setTimeout(() => {
      const page = Math.max(1, parseInt(u.searchParams.get('page') ?? '1', 10) || 1);
      if (u.pathname === '/shop-a') {
        if (page === 1) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(pageHtml([cardHtml(1), cardHtml(2)])); }
        if (page === 2) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(pageHtml([cardHtml(3), cardHtml(4)])); }
        res.writeHead(404, { 'Content-Type': 'text/html' });
        return res.end('not found');
      }
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end('not found');
    }, 120);
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

function detailProfile(pk, oldPrice) {
  return {
    name: pk,
    url: `${shopBase}/shop-a`,
    pages: 0,
    pagType: 'query_page',
    pagVal: 'page',
    extractionEngine: 'selectors',
    selectors: SELECTORS,
    detailSelectors: {},
    products: [1, 2, 3].map((n) => [`k${n}`, {
      title: `محصول ${n}`, link: `${shopBase}/item/${n}`, price: oldPrice, image: `/img${n}.jpg`,
    }]),
    productsOrder: ['k1', 'k2', 'k3'],
  };
}

before(async () => {
  const shop = await startFakeShop();
  shopSrv = shop.srv;
  shopBase = shop.base;

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1100-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({}));
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    [PK_A]: {
      name: PK_A, url: `${shopBase}/shop-a`, pages: 0, pagType: 'query_page', pagVal: 'page',
      extractionEngine: 'selectors', selectors: SELECTORS, detailSelectors: {},
      products: [], productsOrder: [],
    },
    [PK_D]: detailProfile(PK_D, '1,000'),
    [PK_E]: detailProfile(PK_E, '2,000'),
  }));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (shopSrv) shopSrv.close();
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

async function getJson(path) {
  const res = await fetch(base + path);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

async function readProfiles() {
  return JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
}

async function waitFor(check, timeoutMs = 9000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let v = null;
    try { v = await check(); } catch { v = null; }
    if (v) return v;
    await new Promise((r) => setTimeout(r, 120));
  }
  return null;
}

async function readUntil(reader, needle, timeoutMs = 20000) {
  const dec = new TextDecoder();
  let buf = '';
  const deadline = Date.now() + timeoutMs;
  while (!buf.includes(needle) && Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
  }
  return buf;
}

function productOf(profiles, pk, key) {
  const rows = profiles[pk]?.products ?? [];
  const pair = rows.find((e) => Array.isArray(e) && e[0] === key);
  return pair ? pair[1] : null;
}

test('v10.800 extract_progress_stream tails a worker job to its done event', async () => {
  const enq = await getJson(`/?action=backend_extract&phase=list&profile_key=${PK_A}&pages=0`);
  assert.equal(enq.status, 200);
  assert.equal(enq.json && enq.json.ok, true, enq.text);

  const ctrl = new AbortController();
  const res = await fetch(`${base}/?extract_progress_stream=1`, { signal: ctrl.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
  const buf = await readUntil(res.body.getReader(), 'event: done');
  ctrl.abort();
  assert.ok(buf.includes('event: progress'), 'progress events streamed');
  assert.ok(buf.includes('event: done'), `done event received; tail=${buf.slice(-300)}`);
  const doneIdx = buf.lastIndexOf('event: done');
  const dataLine = buf.slice(doneIdx).split('\n').find((l) => l.startsWith('data: '));
  assert.ok(dataLine, 'done payload present');
  const payload = JSON.parse(dataLine.slice('data: '.length));
  assert.equal(payload.row && payload.row.profile_key, PK_A);
  assert.equal(payload.row && payload.row.status, 'done');
});

async function startDetailStream(pk, streamId) {
  const detailSelectors = JSON.stringify({ price: '.price', shortDesc: '.short-description' });
  const qs = new URLSearchParams({
    detail_stream: '1',
    keys: 'k1,k2,k3',
    detailSelectors,
    profile_key: pk,
    stream_id: streamId,
  });
  const fd = new FormData();
  fd.append('urlMap', JSON.stringify({
    k1: `${shopBase}/item/1`, k2: `${shopBase}/item/2`, k3: `${shopBase}/item/3`,
  }));
  const ctrl = new AbortController();
  const res = await fetch(`${base}/?${qs.toString()}`, { method: 'POST', body: fd, signal: ctrl.signal });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const first = await readUntil(reader, 'detail_extracted', 15000);
  assert.ok(first.includes('detail_extracted'), `first detail event seen: ${first.slice(0, 160)}`);
  return ctrl;
}

test('v10.800 detail stream survives disconnect and persists remaining keys', async () => {
  const ctrl = await startDetailStream(PK_D, 'ds-detach-1');
  ctrl.abort(); // browser gone after k1 — k2/k3 must still land in the profile
  const found = await waitFor(async () => {
    const profiles = await readProfiles();
    const k2 = productOf(profiles, PK_D, 'k2');
    const k3 = productOf(profiles, PK_D, 'k3');
    const digits = (v) => String(v ?? '').replace(/[^0-9]/g, '');
    return (digits(k2?.price) === '999000' && digits(k3?.price) === '999000') ? profiles : null;
  });
  assert.ok(found, 'detached detail run persisted k2+k3 prices server-side');
  const k3 = productOf(found, PK_D, 'k3');
  assert.ok(String(k3.shortDesc ?? '').includes('توضیحات'), `shortDesc=${k3.shortDesc}`);
});

test('v10.800 stream_stop aborts detail stream without persisting', async () => {
  const ctrl = await startDetailStream(PK_E, 'ds-stop-1');
  const stop = await getJson(`/?stream_stop=1&stream_id=ds-stop-1`);
  assert.equal(stop.json && stop.json.ok, true, stop.text);
  ctrl.abort();
  await new Promise((r) => setTimeout(r, 1800));
  const profiles = await readProfiles();
  const digits = (v) => String(v ?? '').replace(/[^0-9]/g, '');
  assert.equal(digits(productOf(profiles, PK_E, 'k2')?.price), '2000', 'k2 unchanged after explicit stop');
  assert.equal(digits(productOf(profiles, PK_E, 'k3')?.price), '2000', 'k3 unchanged after explicit stop');
});

test('v10.800 static guards: progress route, SSE watcher, no abort-on-close in streams', async () => {
  const extractSrc = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const srvSrc = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(srvSrc, /extract_progress_stream/);
  assert.ok(html.includes("EventSource('?extract_progress_stream=1')"), 'progress watcher rides SSE');
  assert.ok(html.includes('applyExtractProgress'), 'shared progress renderer');
  assert.ok(html.includes('stream_stop=1&stream_id='), 'stop buttons signal stream_stop');
  assert.ok(extractSrc.includes('res.setTimeout(0)'), 'SSE writer disables socket timeout');
  const detailSeg = extractSrc.slice(
    extractSrc.indexOf('async handleDetailStream'),
    extractSrc.indexOf('async handleFetchMissingStream'),
  );
  assert.equal(detailSeg.includes('sse.isClosed()) return'), false, 'detail stream must not abort on disconnect');
  const fmSeg = extractSrc.slice(extractSrc.indexOf('async handleFetchMissingStream'));
  assert.equal(fmSeg.slice(0, 6000).includes('sse.isClosed()) return'), false, 'fetch-missing stream must not abort on disconnect');
  assert.match(html, /\{v:'10\.804'/);
});
