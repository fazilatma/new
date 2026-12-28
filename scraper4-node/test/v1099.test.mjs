// v10.799 — the ?stream=1 browser extraction must not die with the
// HTTP connection. Node SSE itself can stay open indefinitely; the
// old handler aborted the run on socket close. Now:
//  - disconnect mid-run: extraction continues in the background and
//    persists its result into the profile server-side,
//  - explicit ?stream_stop=1 (stop button): run aborts, nothing saved,
//  - the capped snappshop total_pages probing applies to the stream too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as httpCreateServer } from 'node:http';
import { createServer } from '../server.mjs';

const SELECTORS = { container: '.card', title: '.name', price: '.price', link: 'a', image: 'img' };
const PK_A = 'fake_shop_a';
const PK_B = 'fake_shop_b';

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
    // Slow pages so the client-side abort lands mid-loop, not after it.
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const page = Math.max(1, parseInt(u.searchParams.get('page') ?? '1', 10) || 1);
      if (u.pathname === '/shop-a') {
        if (page === 1) return res.end(pageHtml([cardHtml(1), cardHtml(2)]));
        if (page === 2) return res.end(pageHtml([cardHtml(3), cardHtml(4)]));
        return res.end(pageHtml([]));
      }
      if (u.pathname === '/shop-b') {
        const first = 5 + (page - 1) * 2;
        return res.end(pageHtml([cardHtml(first), cardHtml(first + 1)]));
      }
      return res.end(pageHtml([]));
    }, 250);
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

function prof(pk, pathStr) {
  return {
    name: pk,
    url: `${shopBase}${pathStr}`,
    pages: 0,
    pagType: 'query_page',
    pagVal: 'page',
    extractionEngine: 'selectors',
    selectors: SELECTORS,
    detailSelectors: {},
    products: [],
    productsOrder: [],
  };
}

before(async () => {
  const shop = await startFakeShop();
  shopSrv = shop.srv;
  shopBase = shop.base;

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1099-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({}));
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    [PK_A]: prof(PK_A, '/shop-a'),
    [PK_B]: prof(PK_B, '/shop-b'),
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

function streamUrl(pk, pathStr) {
  const qs = new URLSearchParams({
    stream: '1',
    url: `${shopBase}${pathStr}`,
    pages: '0',
    pagType: 'query_page',
    pagVal: 'page',
    extractionEngine: 'selectors',
    selectors: JSON.stringify(SELECTORS),
    profile_key: pk,
  });
  return `${base}/?${qs.toString()}`;
}

/** Start a stream; resolve with the abort handle once page 1 completed. */
async function startStreamUntilFirstPage(pk, pathStr) {
  const ctrl = new AbortController();
  const res = await fetch(streamUrl(pk, pathStr), { signal: ctrl.signal });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const deadline = Date.now() + 10000;
  while (!buf.includes('page_done') && Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
  }
  assert.ok(buf.includes('page_done'), `first page event seen: ${buf.slice(0, 200)}`);
  return ctrl;
}

async function readProfiles() {
  return JSON.parse(await readFile(join(dataDir, 'profiles.json'), 'utf8'));
}

async function waitFor(check, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try { last = await check(); } catch { last = null; }
    if (last) return last;
    await new Promise((r) => setTimeout(r, 120));
  }
  return null;
}

test('v10.799 disconnect mid-stream: run continues and persists server-side', async () => {
  const ctrl = await startStreamUntilFirstPage(PK_A, '/shop-a');
  ctrl.abort(); // browser/tab gone — the old handler aborted the run here
  const found = await waitFor(async () => {
    const profiles = await readProfiles();
    const rows = profiles[PK_A]?.products ?? [];
    return rows.length === 4 ? rows : null;
  });
  assert.ok(found, 'detached stream persisted 4 products into the profile');
  const titles = found.map((e) => (Array.isArray(e) ? e[1]?.title : e?.title));
  assert.ok(titles.some((t) => String(t).includes('4')), `titles=${titles.join('|')}`);
});

test('v10.799 explicit stream_stop aborts the run without persisting', async () => {
  const ctrl = await startStreamUntilFirstPage(PK_B, '/shop-b');
  const stopRes = await fetch(`${base}/?stream_stop=1&url=${encodeURIComponent(`${shopBase}/shop-b`)}`);
  assert.equal(stopRes.status, 200);
  const stopBody = await stopRes.json();
  assert.equal(stopBody.ok, true);
  ctrl.abort();
  await new Promise((r) => setTimeout(r, 1600));
  const profiles = await readProfiles();
  assert.equal((profiles[PK_B]?.products ?? []).length, 0, 'stopped run must not persist');
});

test('v10.799 static guards: stream_stop route + stop button + no abort-on-close in list stream', async () => {
  const extractSrc = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const srvSrc = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const listSeg = extractSrc.slice(
    extractSrc.indexOf('async handleListStream'),
    extractSrc.indexOf('async handleDetailStream'),
  );
  assert.ok(listSeg.length > 1000, 'list stream segment found');
  assert.equal(listSeg.includes('sse.isClosed()) return'), false, 'list stream must not abort on disconnect');
  assert.ok(listSeg.includes('snappshop_pagination_total'), 'stream loop uses item-total probing');
  assert.ok(listSeg.includes('persistStreamDetached'), 'detached persist wired');
  assert.match(srvSrc, /stream_stop/);
  assert.ok(html.includes("stream_stop=1&url="), 'stop button sends stream_stop');
  assert.match(html, /\{v:'10\.800'/);
});
