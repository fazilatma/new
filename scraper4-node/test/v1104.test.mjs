// v10.804 — data persistence hardening:
//  - data dir picked by writability probe (env -> app -> home ->
//    vartmp -> tmp) with one-time state migration when falling
//    back past the app dir,
//  - write failures recorded (lastWriteError) instead of silent,
//  - seed read from the app root when missing in the data dir, and
//    missing non-tombstoned seed configs re-added when a marker
//    exists (deploy-wipe healing),
//  - ops_feedback/runtime_health expose data_dir/source/writable.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, chmod, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../src/store.mjs';
import { createServer, resolveDataDir } from '../server.mjs';

let baseDir;

before(async () => {
  baseDir = await mkdtemp(join(tmpdir(), 's4-v1104-'));
});

after(async () => {
  if (baseDir) {
    // restore perms so rm works on the read-only fixtures
    await chmod(join(baseDir, 'ro-app'), 0o755).catch(() => {});
    await chmod(join(baseDir, 'ro-store'), 0o755).catch(() => {});
    await rm(baseDir, { recursive: true, force: true });
  }
});

test('v10.804 resolveDataDir falls back past a read-only app dir and migrates state', async () => {
  const roApp = join(baseDir, 'ro-app');
  await mkdir(roApp, { recursive: true });
  await writeFile(join(roApp, 'profiles.json'), JSON.stringify({ kept: { name: 'kept' } }));
  await chmod(roApp, 0o555);
  const homeDir = join(baseDir, 'home-data');
  const out = resolveDataDir({
    envDir: '',
    hereDir: roApp,
    homeDir,
    varTmpDir: join(baseDir, 'nope-vt'),
    tmpDir: join(baseDir, 'nope-tmp'),
  });
  assert.equal(out.dir, homeDir);
  assert.equal(out.source, 'home');
  assert.equal(out.writable, true);
  assert.ok(out.migrated >= 1, `migrated=${out.migrated}`);
  assert.ok(existsSync(join(homeDir, 'profiles.json')), 'profiles.json migrated');
  await chmod(roApp, 0o755);
});

test('v10.804 resolveDataDir prefers env, then the writable app dir', async () => {
  const envDir = join(baseDir, 'env-data');
  const outEnv = resolveDataDir({
    envDir,
    hereDir: join(baseDir, 'ro-app'),
    homeDir: join(baseDir, 'home-data-2'),
    varTmpDir: join(baseDir, 'nope-vt2'),
    tmpDir: join(baseDir, 'nope-tmp2'),
  });
  assert.equal(outEnv.dir, envDir);
  assert.equal(outEnv.source, 'env');

  const appDir = join(baseDir, 'app-ok');
  const outApp = resolveDataDir({
    envDir: '',
    hereDir: appDir,
    homeDir: join(baseDir, 'home-data-3'),
    varTmpDir: join(baseDir, 'nope-vt3'),
    tmpDir: join(baseDir, 'nope-tmp3'),
  });
  assert.equal(outApp.dir, appDir);
  assert.equal(outApp.source, 'app');
});

test('v10.804 writeJson failures are recorded, not silent', async () => {
  const roStore = join(baseDir, 'ro-store');
  await mkdir(roStore, { recursive: true });
  await chmod(roStore, 0o555);
  const store = createStore(roStore);
  const res = await store.writeJson('probe.json', { x: 1 });
  assert.equal(res.ok, false);
  assert.ok(store._lastWriteError, 'lastWriteError recorded');
  assert.equal(store._lastWriteError.file, 'probe.json');
  await chmod(roStore, 0o755);
  const res2 = await store.writeJson('probe.json', { x: 2 });
  assert.equal(res2.ok, true);
  assert.equal(store._lastWriteError, null, 'cleared after a successful write');
});

test('v10.804 seed recovery re-adds missing configs with marker present, tombstones win', async () => {
  const seedText = await readFile(new URL('../profiles-seed.json', import.meta.url), 'utf8');
  const seedKeys = Object.keys(JSON.parse(seedText));
  assert.ok(seedKeys.length >= 2, `seed keys=${seedKeys.length}`);
  const dir = await mkdtemp(join(tmpdir(), 's4-v1104-seed-'));
  try {
    const store = createStore(dir);
    // Production boot copies profiles-seed.json into managed data
    // dirs (resolveDataDir); mirror that here.
    await writeFile(join(dir, 'profiles-seed.json'), seedText);
    await writeFile(join(dir, 'profiles.json'), JSON.stringify({
      'my-real-profile': { name: 'mine', url: 'https://example.com/' },
    }));
    await writeFile(join(dir, '.profiles-seeded.json'), JSON.stringify({ seeded: true, at: 1, added: seedKeys.length }));
    await writeFile(join(dir, 'profiles_deleted.json'), JSON.stringify({ [seedKeys[1]]: 1798466577 }));
    const loaded = await store.loadProfiles();
    assert.ok(loaded['my-real-profile'], 'real profile kept');
    assert.ok(loaded[seedKeys[0]], 'missing seed config recovered');
    assert.equal(loaded[seedKeys[1]], undefined, 'tombstoned seed key not resurrected');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.804 app-root seed never pours into a store with its own profiles on disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-v1104-arr-'));
  try {
    const store = createStore(dir);
    // Array-shaped profiles.json (PHP numeric keys), no marker, and
    // NO profiles-seed.json in the data dir: the app-root fallback
    // must not add the shipped seed (regression guard).
    await writeFile(join(dir, 'profiles.json'), JSON.stringify([
      { url: 'https://example.com/shop-array', products: [] },
      { key: 'explicit-key', products: [] },
    ]));
    const loaded = await store.loadProfiles();
    assert.equal(Object.keys(loaded).length, 2, `keys=${Object.keys(loaded).join(',')}`);
    assert.ok(Object.prototype.hasOwnProperty.call(loaded, 'explicit-key'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.804 ops_feedback exposes data_dir/source/writable', async () => {
  const dir = await mkdtemp(join(tmpdir(), 's4-v1104-ops-'));
  let srv = null;
  try {
    await writeFile(join(dir, 'connections.json'), '{}');
    srv = createServer({ dataDir: dir });
    await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/?ops_feedback=1`);
    const body = await res.json();
    assert.equal(body.data_dir, dir);
    assert.equal(body.data_source, 'option');
    assert.equal(body.data_writable, true);
    assert.equal(body.last_write_error, null);
    const rh = await (await fetch(`http://127.0.0.1:${port}/?runtime_health=1`)).json();
    assert.equal(rh.data_dir, dir);
  } finally {
    if (srv) await new Promise((r) => srv.close(r));
    await rm(dir, { recursive: true, force: true });
  }
});

test('v10.804 static guards', async () => {
  const serverSrc = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  const storeSrc = await readFile(new URL('../src/store.mjs', import.meta.url), 'utf8');
  const extractSrc = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(serverSrc.includes('resolveDataDir'), 'data dir resolver present');
  assert.ok(serverSrc.includes('.scraper4-data'), 'home fallback present');
  assert.ok(storeSrc.includes('_lastWriteError'), 'write error recording present');
  assert.ok(serverSrc.includes("join(hereDir, 'profiles-seed.json')"), 'seed copied into managed data dirs at boot');
  assert.ok(extractSrc.includes('void this.writeProgress'), 'BBS heartbeat present');
  assert.match(html, /\{v:'10\.804'/);
});
