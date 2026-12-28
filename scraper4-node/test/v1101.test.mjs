// v10.801 — ending the "works a bit, stops again" resume loop:
//  - apix 429/403 bursts are retried in place on the same page
//    (with sleeps) instead of counting as pause strikes,
//  - auto-resume backoff is stronger (120s doubling to 30min) and
//    a checkpoint with zero progress across >=8 resumes is parked
//    until a manual resume clears it,
//  - periodic sync never fresh-starts over a live checkpoint.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as httpCreateServer } from 'node:http';
import { createServer } from '../server.mjs';
import { createStore } from '../src/store.mjs';
import { APP_VERSION, createExtractService, extractResumeSig } from '../src/extract.mjs';

const SELECTORS = { container: '.card', title: '.name', price: '.price', link: 'a', image: 'img' };
const PK_C = 'fake_checkpoint';
const PK_R = 'fake_ratelimit';
const PK_P = 'fake_parked';

let server;
let base;
let dataDir;
let shopSrv;
let shopBase;
const hits = new Map();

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
    const page = Math.max(1, parseInt(u.searchParams.get('page') ?? '1', 10) || 1);
    if (u.pathname === '/shop-429') {
      const hitKey = `${u.pathname}?page=${page}`;
      const count = (hits.get(hitKey) ?? 0) + 1;
      hits.set(hitKey, count);
      if (page === 1 && count <= 2) {
        res.writeHead(429, { 'Content-Type': 'text/plain' });
        return res.end('rate limited');
      }
      if (page === 1) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(pageHtml([cardHtml(1), cardHtml(2)])); }
      res.writeHead(404, { 'Content-Type': 'text/html' });
      return res.end('not found');
    }
    if (u.pathname === '/shop-a') {
      if (page === 1) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(pageHtml([cardHtml(1)])); }
      if (page === 2) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(pageHtml([cardHtml(2)])); }
      res.writeHead(404, { 'Content-Type': 'text/html' });
      return res.end('not found');
    }
    res.writeHead(404, { 'Content-Type': 'text/html' });
    res.end('not found');
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

before(async () => {
  const shop = await startFakeShop();
  shopSrv = shop.srv;
  shopBase = shop.base;

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1101-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({}));
  const now = Math.floor(Date.now() / 1000);
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    [PK_C]: {
      name: PK_C, url: `${shopBase}/shop-a`, pages: 0, pagType: 'query_page', pagVal: 'page',
      extractionEngine: 'selectors', selectors: SELECTORS, detailSelectors: {},
      syncConfig: { enabled: true, interval: 0 },
      _extract_stage: 'list', _extract_resume_needed: 1, _extract_list_incomplete: true,
      _extract_resume_from: 2, _extract_list_page_ok: 1, _extract_list_page_try: 2,
      products: [['k1', { title: 'محصول 1', link: `${shopBase}/item/1`, price: '1,000' }]],
      productsOrder: ['k1'],
    },
    [PK_R]: {
      name: PK_R, url: `${shopBase}/shop-429`, pages: 0, pagType: 'query_page', pagVal: 'page',
      extractionEngine: 'selectors', selectors: SELECTORS, detailSelectors: {},
      products: [], productsOrder: [],
    },
  }));
  await writeFile(join(dataDir, 'extract_queue.json'), JSON.stringify({
    id: 'q_test',
    entries: [{
      id: 'ex_checkpoint_1', status: 'paused', profile_key: PK_C,
      resumable: true, resume_needed: 1, resume_phase: 'list', resume_page: 2,
      phase: 'list', products_count: 1, started_at: now - 100, updated_at: now - 100,
    }],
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

test('v10.801 periodic sync skips fresh start over a live checkpoint', async () => {
  const cron = await postForm({ action: 'cron_run' });
  assert.equal(cron.status, 200);
  const results = cron.body?.profile_extraction?.results ?? cron.body?.profiles ?? [];
  const mine = results.find((r) => r.profile_key === PK_C);
  assert.ok(mine, `periodic result for ${PK_C} present: ${JSON.stringify(results)}`);
  assert.equal(mine.status, 'checkpoint_active');
  // Let the auto-resumed segment finish; still exactly one row.
  await new Promise((r) => setTimeout(r, 1200));
  const q = JSON.parse(await readFile(join(dataDir, 'extract_queue.json'), 'utf8'));
  const mine2 = (q.entries ?? []).filter((e) => e.profile_key === PK_C);
  assert.equal(mine2.length, 1, `rows=${mine2.map((e) => e.id).join(',')}`);
});

test('v10.801 429 pages are retried in place with sleeps, not counted as strikes', async () => {
  hits.clear();
  const run = await postForm({
    action: 'backend_extract',
    profile_key: PK_R,
    phase: 'list',
    direct: '1',
    pages: '0',
  });
  assert.equal(run.body && run.body.ok, true, run.text);
  assert.equal(run.body.extracted, 2, `extracted=${run.body.extracted} text=${run.text.slice(0, 200)}`);
  assert.ok((hits.get('/shop-429?page=1') ?? 0) >= 3, 'page 1 was retried after 429s');
});

test('v10.801 zero-progress checkpoint parks after repeated resumes; manual resume unparks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-v1101-park-'));
  try {
    await writeFile(join(dir, 'connections.json'), JSON.stringify({}));
    const profile = {
      name: PK_P, url: 'https://shop.invalid/listing', pages: 0,
      extractionEngine: 'selectors', selectors: SELECTORS,
      _extract_stage: 'list', _extract_resume_needed: 1,
      _extract_resume_from: 5, _extract_list_page_ok: 4, _extract_list_page_try: 5,
      _extract_list_saved_count: 4,
      products: [], productsOrder: [],
    };
    const sig = extractResumeSig(profile);
    profile._extract_resume_meta = { sig, at: Math.floor(Date.now() / 1000), tries: 8, ver: APP_VERSION };
    await writeFile(join(dir, 'profiles.json'), JSON.stringify({ [PK_P]: profile }));

    const store = createStore(dir);
    const svc = createExtractService(store);

    const first = await svc.autoResume('test', false);
    const parked1 = (first.skipped ?? []).find((s) => s.key === PK_P && s.reason === 'parked_no_progress');
    assert.ok(parked1, `first pass parked: ${JSON.stringify(first.skipped)}`);
    assert.equal(svc.jobs.length, 0, 'no job enqueued for parked checkpoint');

    const onDisk = JSON.parse(await readFile(join(dir, 'profiles.json'), 'utf8'));
    assert.equal(onDisk[PK_P]._extract_auto_blocked?.sig, sig);

    const second = await svc.autoResume('test', false);
    const parked2 = (second.skipped ?? []).find((s) => s.key === PK_P && s.reason === 'parked_no_progress');
    assert.ok(parked2, 'second pass still parked');
    assert.equal(svc.jobs.length, 0);

    const prep = await svc.resumePrepare(PK_P, '', true);
    assert.equal(prep.ok, true, JSON.stringify(prep));
    const afterPrep = JSON.parse(await readFile(join(dir, 'profiles.json'), 'utf8'));
    assert.equal(afterPrep[PK_P]._extract_auto_blocked, undefined, 'manual resume cleared the park');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.801 static guards: apix 403/429 token retry, pause floor, park + checkpoint skip', async () => {
  const fetchSrc = await readFile(new URL('../src/fetch.mjs', import.meta.url), 'utf8');
  const extractSrc = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(fetchSrc, /r\.code === 403 \|\| r\.code === 429/);
  assert.ok(extractSrc.includes('Math.max(300'), 'snappshop page-pause floor');
  assert.ok(extractSrc.includes('parked_no_progress'), 'park logic present');
  assert.ok(extractSrc.includes('checkpoint_active'), 'periodic checkpoint skip present');
  assert.ok(extractSrc.includes('_extract_auto_blocked'), 'park flag wired');
  assert.match(html, /\{v:'10\.805'/);
});
