// v10.795 tests: periodic branch sync — profiles-seed.json refresh to the
// code branch (configs only, volatile fields stripped, sha-unchanged skip),
// full backup bundle push per backupCfg.auto, not-due throttling,
// no-config safe skip, ?branch_sync_run=1 route and backup_status surface.
// The GitHub Contents API is faked over HTTP (S4_GITHUB_API_BASE).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as httpCreateServer } from 'node:http';
import { createHash } from 'node:crypto';

let server;
let base;
let dataDir;
let ghSrv;
let ghFiles;
let ghPuts;
let branchSyncTick;
let createStoreFn;

function gitBlobSha1(content) {
  const buf = Buffer.from(String(content), 'utf8');
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; });
    req.on('end', () => {
      try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); }
    });
  });
}

function startFakeGithub() {
  ghFiles = new Map();
  ghPuts = [];
  const srv = httpCreateServer(async (req, res) => {
    const u = new URL(req.url, 'http://gh.invalid');
    const json = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    const m = /^\/repos\/([^/]+)\/([^/]+)\/contents\/(.+)$/.exec(u.pathname);
    if (!m) return json(404, { message: 'Not Found' });
    const repo = `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`;
    const path = decodeURIComponent(m[3]);
    if (req.method === 'GET') {
      const ent = ghFiles.get(`${repo}:${path}`);
      if (!ent) return json(404, { message: 'Not Found' });
      return json(200, {
        sha: ent.sha, content: ent.content, encoding: 'base64',
        type: 'file', name: path.split('/').pop(), path,
      });
    }
    if (req.method === 'PUT') {
      const body = await readBody(req);
      const decoded = Buffer.from(String(body.content || ''), 'base64').toString('utf8');
      const sha = gitBlobSha1(decoded);
      ghFiles.set(`${repo}:${path}`, { sha, content: String(body.content || '') });
      ghPuts.push({ repo, path, branch: body.branch || '', message: String(body.message || ''), decoded });
      return json(200, { content: { sha, html_url: `https://example.invalid/${path}`, path } });
    }
    return json(405, { message: 'Method Not Allowed' });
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

const SEED_PATH = 'scraper4-node/profiles-seed.json';

before(async () => {
  const gh = await startFakeGithub();
  ghSrv = gh.srv;
  process.env.S4_GITHUB_API_BASE = gh.base;

  dataDir = await mkdtemp(join(tmpdir(), 's4-v1095-'));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({}));
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({
    'example.com_shop': {
      name: 'فروشگاه تست', url: 'https://example.com/shop', pages: 5,
      selectors: { container: 'div.p' }, extractionEngine: 'selectors',
      products: [['p1', { key: 'p1', title: 'محصول', price: '1000' }]],
      productsOrder: ['p1'],
      updatedAt: 1798457000, settingsUpdatedAt: 1798457000, _extract_stage: 'list',
      syncConfig: { enabled: false },
    },
    'snappshop.ir_category_test': {
      name: 'اسنپ تست', url: 'https://snappshop.ir/category/test', pages: 0,
      extractionEngine: 'snappshop_api', selectors: {},
      products: [], productsOrder: [], _extract_resume_needed: 1,
    },
  }));
  await writeFile(join(dataDir, '.backup-config.json'), JSON.stringify({
    own_repo: true, repo: 'o/r', token: 'tok', branch: 'main', path: 'backups',
    auto: true, auto_every_h: 1, keep: 5, include_data: true, include_code: false,
  }));

  const settingsAdmin = await import('../src/settingsAdmin.mjs');
  branchSyncTick = settingsAdmin.branchSyncTick;
  assert.equal(typeof branchSyncTick, 'function');
  const storeMod = await import('../src/store.mjs');
  createStoreFn = storeMod.createStore;

  const { createServer } = await import('../server.mjs');
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (ghSrv) ghSrv.close();
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

test('v10.795: forced tick pushes seed (configs only) to the code branch + bundle to backups/', async () => {
  const store = createStoreFn(dataDir);
  const out = await branchSyncTick(store, { force: true });
  assert.equal(out.seed.ok, true, JSON.stringify(out.seed));
  assert.equal(out.seed.pushed, true);
  assert.equal(out.seed.profiles, 2);

  const seedPut = ghPuts.find((p) => p.path === SEED_PATH);
  assert.ok(seedPut, `seed PUT recorded: ${ghPuts.map((p) => p.path).join(',')}`);
  assert.equal(seedPut.repo, 'fazilatma/new', 'seed goes to the code repo (vc defaults)');
  assert.equal(seedPut.branch, 'arena/5c1ba61d-new', 'seed goes to the current code branch, not the legacy fixed branch');

  const seed = JSON.parse(seedPut.decoded);
  assert.deepEqual(Object.keys(seed).sort(), ['example.com_shop', 'snappshop.ir_category_test']);
  const ex = seed['example.com_shop'];
  assert.deepEqual(ex.products, [], 'products stripped');
  assert.deepEqual(ex.productsOrder, []);
  assert.ok(!('updatedAt' in ex), 'volatile updatedAt stripped');
  assert.ok(!('_extract_stage' in ex), 'extract state stripped');
  assert.equal(ex.selectors.container, 'div.p', 'real settings kept');
  assert.ok(!('_extract_resume_needed' in seed['snappshop.ir_category_test']));

  const disk = JSON.parse(await readFile(join(dataDir, '.backup-config.json'), 'utf8'));
  assert.ok(disk.seed_last_at > 0, 'seed_last_at persisted');
  assert.equal(disk.seed_sha, gitBlobSha1(seedPut.decoded), 'seed_sha matches pushed content');
  assert.ok(disk.last_run > 0, 'bundle last_run persisted by backupRun');

  const bundlePut = ghPuts.find((p) => /^backups\/backup_.*\.json$/.test(p.path));
  assert.ok(bundlePut, 'full bundle pushed under backups/');
  assert.equal(bundlePut.repo, 'o/r', 'bundle uses the backup repo config');
});

test('v10.795: immediate second tick is throttled (not_due for both jobs)', async () => {
  const store = createStoreFn(dataDir);
  const out = await branchSyncTick(store);
  assert.equal(out.seed.skipped, 'not_due');
  assert.equal(out.backup.skipped, 'not_due');
});

test('v10.795: forced tick with unchanged seed content does not re-PUT the seed', async () => {
  const before = ghPuts.filter((p) => p.path === SEED_PATH).length;
  const store = createStoreFn(dataDir);
  const out = await branchSyncTick(store, { force: true });
  assert.equal(out.seed.skipped, 'unchanged');
  assert.equal(ghPuts.filter((p) => p.path === SEED_PATH).length, before);
});

test('v10.795: no GitHub config → safe skip, no crash', async () => {
  const dir2 = await mkdtemp(join(tmpdir(), 's4-v1095-nocfg-'));
  try {
    await writeFile(join(dir2, 'profiles.json'), JSON.stringify({
      'example.com_shop': { name: 'x', url: 'https://example.com/shop', products: [], productsOrder: [] },
    }));
    const store2 = createStoreFn(dir2);
    const out = await branchSyncTick(store2, { force: true });
    assert.equal(out.seed.skipped, 'no_github_config');
  } finally {
    await rm(dir2, { recursive: true, force: true });
  }
});

test('v10.795: ?branch_sync_run=1 route and backup_status.branch_sync surface', async () => {
  const run = await getJson('/?branch_sync_run=1');
  assert.equal(run.status, 200);
  assert.equal(run.json.ok, true);
  assert.ok(run.json.seed && run.json.backup, 'seed+backup keys present');

  const st = await getJson('/?backup_status=1');
  assert.equal(st.status, 200);
  assert.equal(st.json.branch_sync.configured, true);
  assert.equal(st.json.branch_sync.code_branch, 'arena/5c1ba61d-new');
  assert.ok(st.json.branch_sync.seed.last_at > 0, 'seed last_at surfaced');
  assert.ok(st.json.branch_sync.seed.sha, 'seed sha surfaced');
  assert.equal(st.json.branch_sync.bundle.auto, true);
  assert.ok(st.json.branch_sync.bundle.next_at > 0, 'bundle next_at computed');
});
