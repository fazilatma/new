// v10.813 — queue rows must not say «متوقف شد» (paused) while the
// extraction is actually running. Scenario: list page 1 succeeds,
// page 2 hits the Snappshop soft-block, rests exhaust and the run
// pauses resumable; then the ban lifts and auto-resume restarts
// the SAME queue row — during that resumed segment the row status
// must be 'running', matching the live progress, never 'paused'.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as httpCreateServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let shopSrv;
let server;
let base;
let dataDir;
let queueId = '';
let banPage2 = true;

const PK = 'snap_pause_resume';

function startFakeApix() {
  const srv = httpCreateServer((req, res) => {
    const u = new URL(req.url, 'http://apix.invalid');
    if (u.pathname === '/guest/v2/token') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: true, data: { token: 'tok-1' } }));
    }
    if (u.pathname === '/landing/v2') {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(raw); } catch { /* ignore */ }
        const skip = parseInt(body.skip ?? 0, 10) || 0;
        const page = skip + 1;
        const sendPage = () => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            status: true,
            data: {
              structure: [{
                section_type: 'plp',
                items: [
                  { href: `/product/snp-${page}01`, title: `کالای صفحه ${page} یک`, image: { src: '/i.jpg' }, price: { price: 1000 } },
                  { href: `/product/snp-${page}02`, title: `کالای صفحه ${page} دو`, image: { src: '/i.jpg' }, price: { price: 2000 } },
                ],
                pagination: { total: 4, current_page: page, total_pages: 2 },
              }],
            },
          }));
        };
        if (page === 2 && banPage2) {
          res.writeHead(403, { 'Content-Type': 'text/plain' });
          return res.end('automated access prohibited');
        }
        if (page === 2) {
          // slow success so the resumed segment stays observable
          return setTimeout(sendPage, 3000);
        }
        return sendPage();
      });
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: false }));
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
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

async function readQueueEntries() {
  try {
    const q = JSON.parse(await readFile(join(dataDir, 'extract_queue.json'), 'utf8'));
    return Array.isArray(q.entries) ? q.entries : [];
  } catch { return []; }
}

async function readProgressFile() {
  try {
    return JSON.parse(await readFile(join(dataDir, 'extract_progress.json'), 'utf8'));
  } catch { return {}; }
}

before(async () => {
  const shop = await startFakeApix();
  shopSrv = shop.srv;
  process.env.S4_SNAPPSHOP_APIX_BASE = shop.base;
  process.env.S4_SNAPPSHOP_APIX_LIVE = '1';
  process.env.S4_DEPLOY_TOKEN = 'v1113-deploy-token';
  const { createServer } = await import('../server.mjs');

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1113-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({
    snap_apix: {
      enabled: true,
      rest_after_products: 0,
      rest_seconds: 0,
      softblock_rest_seconds: 5,
      softblock_cooldown_seconds: 30,
      softblock_max_rests: 1,
    },
  }));
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    [PK]: {
      name: PK, url: 'https://snappshop.ir/category/slow-cat', pages: 0,
      extractionEngine: 'snappshop_api', selectors: {}, detailSelectors: {},
      products: [], productsOrder: [],
    },
  }));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (shopSrv) shopSrv.close();
  if (dataDir) await rm(dataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
});

test('v10.813 pause -> auto-resume: row is running (not paused) while the resumed segment extracts', async () => {
  // Segment 1: page 2 soft-blocked, rests exhaust -> resumable pause.
  const run1 = await postForm({
    action: 'backend_extract', profile_key: PK, phase: 'list', direct: '1', pages: '0',
  });
  assert.ok(run1.body, run1.text.slice(0, 200));
  queueId = String(run1.body.queue_id || '');
  assert.ok(queueId, `queue_id present: ${run1.text.slice(0, 200)}`);
  const after1 = (await readQueueEntries()).filter((e) => e.profile_key === PK);
  assert.equal(after1.length, 1, `one row after segment 1: ${JSON.stringify(after1.map((e) => e.status))}`);
  assert.equal(after1[0].status, 'paused', 'segment 1 ends paused (soft-block rests exhausted)');

  // Ban lifts; cron tick triggers auto-resume of the same row.
  banPage2 = false;
  const cron = await postForm({ action: 'cron_run' });
  assert.equal(cron.status, 200, cron.text.slice(0, 200));

  // Sample queue + progress while segment 2 runs (page 2 responds slowly).
  const samples = [];
  for (let i = 0; i < 24; i++) {
    const entries = await readQueueEntries();
    const rows = entries.filter((e) => e.profile_key === PK);
    const row = rows.find((e) => e.id === queueId) || rows[0] || null;
    const prog = await readProgressFile();
    samples.push({
      status: row ? String(row.status ?? '') : '(none)',
      rowId: row ? String(row.id ?? '') : '',
      progressRunning: Boolean(prog.running),
      progressQueue: String(prog.queue_id ?? ''),
      rows: rows.map((r) => `${r.id}:${r.status}`).join(','),
    });
    await new Promise((r) => setTimeout(r, 300));
    if (prog.done && samples.length > 4) break;
  }

  const mismatches = samples.filter((s) => s.progressRunning && s.progressQueue === queueId && s.status !== 'running');
  assert.deepEqual(
    mismatches,
    [],
    `row must be 'running' whenever its progress is running; samples=${JSON.stringify(samples)}`,
  );
  const sawRunning = samples.some((s) => s.status === 'running');
  assert.equal(sawRunning, true, `resumed segment must flip the row to running; samples=${JSON.stringify(samples)}`);
});

// ---------------------------------------------------------------------------
// v10.813 unit regressions (direct ExtractService, temp store, stubbed
// enqueue): owned rows are never labelled paused while their runner is
// alive; wedged/orphan rows still pause; progress+watchdog heal stale
// paused labels; auto-resume reuses the existing row and respects
// user stops on every path.
// ---------------------------------------------------------------------------
const nowS = () => Math.floor(Date.now() / 1000);

async function makeSvc() {
  const { createStore } = await import('../src/store.mjs');
  const { createExtractService } = await import('../src/extract.mjs');
  const dir = await mkdtemp(join(tmpdir(), 's4-v1113u-'));
  const store = createStore(dir);
  const svc = createExtractService(store);
  const enqueued = [];
  svc.enqueue = (job) => {
    enqueued.push(job);
    return { ok: true, queued: true, job_id: 'tj', queue_id: job.reservedQueueId || '' };
  };
  return { dir, store, svc, enqueued };
}

async function seedQueue(store, entries) {
  await store.writeJson('extract_queue.json', { entries });
}

async function queueRow(svc, id) {
  const q = await svc.readQueue();
  return q.entries.find((e) => e && e.id === id);
}

test('v10.813 queueStatus sweep: owned quiet row stays running; orphan stale row still pauses', async () => {
  const { dir, store, svc } = await makeSvc();
  try {
    const now = nowS();
    await seedQueue(store, [
      { id: 'ex_owned_1', status: 'running', profile_key: 'p_owned', url: 'https://x/', started_at: now - 500, updated_at: now - 400, last_product_progress_at: now - 400, run_extracted: 10 },
      { id: 'ex_orphan_1', status: 'running', profile_key: 'p_orphan', url: 'https://y/', started_at: now - 500, updated_at: now - 400, last_product_progress_at: now - 400, run_extracted: 10 },
    ]);
    svc.runningMap.set('ex_owned_1', { queueId: 'ex_owned_1', profileKey: 'p_owned', startedAt: now - 500, beatAt: now - 400 });
    await svc.queueStatus();
    assert.equal((await queueRow(svc, 'ex_owned_1'))?.status, 'running', 'owned row must not be stale-paused by a queue poll');
    assert.equal((await queueRow(svc, 'ex_orphan_1'))?.status, 'paused', 'orphan stale row still pauses');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.813 watchdog: owned quiet row immune; wedged row pauses and resumes reusing its row id', async () => {
  const { dir, store, svc, enqueued } = await makeSvc();
  try {
    const now = nowS();
    await store.saveOneProfile('p_quiet', { name: 'quiet', url: 'https://x/', _extract_stage: 'list', _extract_resume_needed: 1 });
    await store.saveOneProfile('p_wedge', { name: 'wedge', url: 'https://y/', _extract_stage: 'list', _extract_resume_needed: 1 });
    await seedQueue(store, [
      { id: 'ex_quiet', status: 'running', profile_key: 'p_quiet', url: 'https://x/', started_at: now - 300, updated_at: now - 120, last_product_progress_at: now - 120, run_extracted: 5 },
      { id: 'ex_wedge', status: 'running', profile_key: 'p_wedge', url: 'https://y/', started_at: now - 1100, updated_at: now - 1000, last_product_progress_at: now - 1000, run_extracted: 5 },
    ]);
    svc.runningMap.set('ex_quiet', { queueId: 'ex_quiet', profileKey: 'p_quiet', startedAt: now - 300, beatAt: now - 120 });
    svc.runningMap.set('ex_wedge', { queueId: 'ex_wedge', profileKey: 'p_wedge', startedAt: now - 1100, beatAt: now - 1000 });
    await svc.autoResume('cron', false);
    assert.equal((await queueRow(svc, 'ex_quiet'))?.status, 'running', 'owned quiet row (120s idle) must stay running');
    assert.equal((await queueRow(svc, 'ex_wedge'))?.status, 'paused', 'wedged row (1000s idle) must pause');
    const wedgeJob = enqueued.find((j) => j.profileKey === 'p_wedge');
    assert.ok(wedgeJob, 'wedged profile gets an auto-resume enqueue');
    assert.equal(wedgeJob.reservedQueueId, 'ex_wedge', 'auto-resume reuses the existing row id (no fresh id churn)');
    assert.ok(!enqueued.some((j) => j.profileKey === 'p_quiet'), 'quiet owned profile is not double-resumed');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.813 recordRunProgress heals owned paused row; never heals a user-stopped row', async () => {
  const { dir, store, svc } = await makeSvc();
  try {
    const now = nowS();
    await seedQueue(store, [
      { id: 'ex_heal', status: 'paused', profile_key: 'p_heal', url: 'https://x/', started_at: now - 100, updated_at: now - 50, run_extracted: 10, resumable: true },
      { id: 'ex_userstop', status: 'paused', profile_key: 'p_stop', url: 'https://y/', started_at: now - 100, updated_at: now - 50, run_extracted: 10, resumable: true, stopped_by_user: true },
    ]);
    svc.runningMap.set('ex_heal', { queueId: 'ex_heal', profileKey: 'p_heal', startedAt: now - 100, beatAt: now });
    svc.runningMap.set('ex_userstop', { queueId: 'ex_userstop', profileKey: 'p_stop', startedAt: now - 100, beatAt: now });
    assert.equal(await svc.recordRunProgress('ex_heal', 50, now), true);
    assert.equal(await svc.recordRunProgress('ex_userstop', 50, now), true);
    assert.equal((await queueRow(svc, 'ex_heal'))?.status, 'running', 'owned paused row heals to running on progress');
    assert.equal((await queueRow(svc, 'ex_userstop'))?.status, 'paused', 'user-stopped row is never healed');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.813 watchdog self-heal: paused row with a live slot flips back to running', async () => {
  const { dir, store, svc, enqueued } = await makeSvc();
  try {
    const now = nowS();
    await store.saveOneProfile('p_h', { name: 'h', url: 'https://x/', _extract_stage: 'detail', _extract_resume_needed: 1 });
    await seedQueue(store, [
      { id: 'ex_h', status: 'paused', profile_key: 'p_h', url: 'https://x/', started_at: now - 200, updated_at: now - 30, last_product_progress_at: now - 30, run_extracted: 20, resumable: true, resume_needed: 1, resume_phase: 'detail' },
    ]);
    svc.runningMap.set('ex_h', { queueId: 'ex_h', profileKey: 'p_h', startedAt: now - 200, beatAt: now - 5 });
    await svc.autoResume('cron', false);
    assert.equal((await queueRow(svc, 'ex_h'))?.status, 'running', 'paused+owned row heals to running');
    assert.equal(enqueued.length, 0, 'healed owned profile is not re-enqueued');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.813 auto-resume never enqueues a user-stopped profile (checkpoint path)', async () => {
  const { dir, store, svc, enqueued } = await makeSvc();
  try {
    const now = nowS();
    await store.saveOneProfile('p_ustop', { name: 'us', url: 'https://x/', _extract_stage: 'stopped', _extract_resume_needed: 1, _extract_resume_phase: 'detail' });
    await seedQueue(store, [
      { id: 'ex_ustop', status: 'paused', profile_key: 'p_ustop', url: 'https://x/', started_at: now - 200, updated_at: now - 60, run_extracted: 20, resumable: true, resume_needed: 1, stopped_by_user: true, error: 'با دکمهٔ توقف متوقف شد؛ checkpoint حفظ شد' },
    ]);
    const res = await svc.autoResume('cron', false);
    assert.equal(enqueued.length, 0, 'user-stopped profile must not auto-resume');
    assert.ok(
      (res.skipped || []).some((s) => s.key === 'p_ustop' && s.reason === 'stopped_by_user'),
      `skip reason recorded: ${JSON.stringify(res.skipped)}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});

test('v10.813 PHP parity guards: owned exemptions, heals and row-reuse markers in scraper4.php', async () => {
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  assert.ok(php.includes("const APP_VERSION = '10.822';"), 'php version parity');
  assert.ok(php.includes('$idle <= 900'), 'php watchdog owned exemption');
  assert.ok(php.includes('!$_ownedLive'), 'php queueStatus owned exemption');
  assert.ok(php.includes('extractLockHeldForQueue($_hqid)'), 'php watchdog self-heal');
  assert.ok(php.includes("($row['status']??'')==='paused'"), 'php recordRunProgress heal');
  assert.ok(php.includes('$_bestRow'), 'php auto-resume row resolution');
  assert.ok(php.includes("{v:'10.822'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.822'"), 'php self-audit entry');
  const nodeSrc = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  assert.ok(nodeSrc.includes('idle <= 900'), 'node watchdog owned exemption');
  assert.ok(nodeSrc.includes('ownerPresentQ'), 'node queueStatus owned exemption');
  assert.ok(nodeSrc.includes('bestRow'), 'node auto-resume row resolution');
});
