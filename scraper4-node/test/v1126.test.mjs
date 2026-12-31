// v1126 — LIVE UPDATE SIMULATION ("debug"): prove that profiles/data
// survive a WebConsole-style code update, twice over:
//
//  A) Deploy simulation: an "old install" tree full of user state
//     (both layouts: repo root + scraper4-node/) is updated from a
//     "new version" tree using (1) real rsync --delete with the exact
//     flags/excludes WebConsole builds — or a faithful simulation of
//     rsync --delete semantics when rsync is unavailable — and
//     (2) the tar fallback WebConsole uses. Every state file must
//     survive byte-identical while code files update.
//  B) Fresh-checkout redeploy: the REAL Node server boots from a brand
//     new app dir with the v2.9.2-mandated stable S4_DATA_DIR. Its
//     pre-existing profiles must migrate into the stable dir on first
//     boot and still be there after the app dir is thrown away and
//     replaced by a fresh copy (the exact "profiles vanished after
//     update" scenario).
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const wc = readFileSync(new URL('../../webconsole.php', import.meta.url), 'utf8');
const SRC_NODE = new URL('../', import.meta.url).pathname;

// --- exclude machinery (patterns extracted from the real webconsole.php) --
function stateExcludes() {
  const start = wc.indexOf('$scraperStateExcludes = [');
  assert.ok(start > 0, 'scraperStateExcludes block not found');
  const block = wc.slice(start, wc.indexOf('];', start));
  return [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}
// clean-reset branch generics in proj_perform_deploy (state excludes are
// merged into BOTH branches since v10.793; the clean branch is the
// more dangerous one, so the simulation uses it)
const GENERIC = ['.git', '.git*', '.git-cache', 'node_modules', '.env.wcp'];
const escRe = (c) => c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
const globRe = (g) => new RegExp('^' + g.split('*').map(escRe).join('.*') + '$');
const ALL_PATS = [...GENERIC, ...stateExcludes()];

function matchAny(rel, isDir) {
  const segs = rel.split('/');
  const base = segs[segs.length - 1];
  for (const pat of ALL_PATS) {
    if (pat.endsWith('/')) {
      const dp = pat.slice(0, -1);
      if (isDir && globRe(dp).test(base)) return true;
      for (let i = 0; i < segs.length - 1; i++) if (globRe(dp).test(segs[i])) return true;
    } else if (pat.includes('/')) {
      if (globRe(pat).test(rel)) return true;
    } else if (globRe(pat).test(base)) {
      return true;
    }
  }
  return false;
}

// Faithful simulation of: rsync -rlD --delete --exclude=PAT... src/ dest/
function simRsync(src, dest) {
  const copyRec = (rel) => {
    const sAbs = join(src, rel);
    const st = statSync(sAbs);
    if (st.isDirectory()) {
      if (rel && matchAny(rel, true)) return;
      mkdirSync(join(dest, rel), { recursive: true });
      for (const e of readdirSync(sAbs)) copyRec(rel ? rel + '/' + e : e);
    } else {
      if (matchAny(rel, false)) return;
      writeFileSync(join(dest, rel), readFileSync(sAbs));
    }
  };
  copyRec('');
  const delRec = (rel) => {
    const dAbs = join(dest, rel);
    for (const e of readdirSync(dAbs)) {
      const r = rel ? rel + '/' + e : e;
      const st = statSync(join(dest, r));
      if (st.isDirectory()) {
        delRec(r);
        if (!existsSync(join(src, r)) && !matchAny(r, true)) rmSync(join(dest, r), { recursive: true, force: true });
      } else if (!existsSync(join(src, r)) && !matchAny(r, false)) {
        rmSync(join(dest, r), { force: true });
      }
    }
  };
  delRec('');
}

function put(root, rel, content) {
  const p = join(root, rel);
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, content);
}
const read = (root, rel) => readFileSync(join(root, rel), 'utf8');

// state files planted in the "old install" — [relPath, marker content]
const STATE_FILES = [
  ['profiles.json', 'ROOT-PROFILES'],
  ['connections.json', 'ROOT-CONN'],
  ['scraper4-node/profiles.json', 'NODE-PROFILES-KEEP-ME'],
  ['scraper4-node/connections.json', 'NODE-CONN'],
  ['scraper4-node/bsl_queue.json', 'BSL-QUEUE'],
  ['scraper4-node/extract_queue.json', 'EXTRACT-QUEUE'],
  ['scraper4-node/bsl_progress_fast.json', 'LANE-FAST'],
  ['scraper4-node/bsl_products_detail_temp.json', 'LANE-TEMP'],
  ['scraper4-node/.s4-urgent-inquiry-state.json', 'URGENT'],
  ['scraper4-node/ai_test_state.json', 'AI-STATE'],
  ['scraper4-node/settings_latest.json', 'SETTINGS-LATEST'],
  ['scraper4-node/manifest.json', 'MANIFEST'],
  ['scraper4-node/product_images/ab12cd.jpg', 'JPEG-BYTES'],
  ['scraper4-node/_backups/profiles-2026.json', 'BACKUP'],
  ['scraper4-node/.s4_private/api-key.txt', 'SECRET'],
];

function buildTrees(base) {
  const dest = join(base, 'install');
  const src = join(base, 'new-version');
  // OLD install: old code + all user state
  put(dest, 'server.mjs', 'OLD-CODE');
  put(dest, 'scraper4.php', 'OLD-CODE');
  put(dest, 'public/index.html', 'OLD-CODE');
  put(dest, 'scraper4-node/server.mjs', 'OLD-CODE');
  put(dest, '.env.wcp', 'OLD-ENV');
  put(dest, 'node_modules/dep/index.js', 'OLD-DEP');
  put(dest, 'removed-in-new.txt', 'OBSOLETE');
  for (const [rel, marker] of STATE_FILES) put(dest, rel, marker);
  // NEW version: new code, NO state files (like a git checkout)
  put(src, 'server.mjs', 'NEW-CODE');
  put(src, 'scraper4.php', 'NEW-CODE');
  put(src, 'public/index.html', 'NEW-CODE');
  put(src, 'scraper4-node/server.mjs', 'NEW-CODE');
  put(src, '.env.wcp', 'NEW-ENV-SHOULD-NOT-WIN');
  put(src, 'node_modules/dep/index.js', 'NEW-DEP-SHOULD-NOT-WIN');
  put(src, 'brand-new-feature.txt', 'NEW-FILE');
  return { dest, src };
}

function assertAfterUpdate(dest, { expectDeletion }) {
  for (const [rel, marker] of STATE_FILES) {
    assert.equal(read(dest, rel), marker, `state file must survive the update: ${rel}`);
  }
  assert.equal(read(dest, 'server.mjs'), 'NEW-CODE', 'code must update');
  assert.equal(read(dest, 'scraper4.php'), 'NEW-CODE', 'code must update');
  assert.equal(read(dest, 'public/index.html'), 'NEW-CODE', 'code must update');
  assert.equal(read(dest, 'scraper4-node/server.mjs'), 'NEW-CODE', 'code must update');
  assert.equal(read(dest, 'brand-new-feature.txt'), 'NEW-FILE', 'new files must arrive');
  assert.equal(read(dest, '.env.wcp'), 'OLD-ENV', '.env.wcp is deploy-excluded');
  assert.equal(read(dest, 'node_modules/dep/index.js'), 'OLD-DEP', 'node_modules is deploy-excluded');
  if (expectDeletion) {
    assert.equal(existsSync(join(dest, 'removed-in-new.txt')), false, 'rsync --delete removes obsolete code files');
  }
}

test('update simulation A: WebConsole deploy preserves all state (rsync semantics + tar fallback)', { timeout: 60000 }, () => {
  // the generic clean-branch patterns really are what webconsole.php builds
  assert.match(wc, /'\.git\*',\s*'\.git-cache',\s*'node_modules',\s*'\.env\.wcp'/);
  assert.match(wc, /rsync -rlD --no-perms --no-owner --no-group --omit-dir-times --delete/);
  const base = mkdtempSync(join(tmpdir(), 's4-update-sim-'));
  try {
    // ---- path 1: rsync --delete (real binary if present, else faithful sim)
    const { dest, src } = buildTrees(base);
    const whichRsync = spawnSync('which', ['rsync'], { encoding: 'utf8' });
    const rsyncBin = (whichRsync.stdout || '').trim();
    if (rsyncBin) {
      const r = spawnSync('rsync', ['-rlD', '--no-perms', '--no-owner', '--no-group', '--omit-dir-times', '--delete',
        ...ALL_PATS.map((p) => '--exclude=' + p), src + '/', dest + '/'], { encoding: 'utf8', timeout: 30000 });
      assert.equal(r.status, 0, `real rsync failed: ${r.stdout}\n${r.stderr}`);
      console.log('[debug] A/rsync: REAL rsync --delete executed');
    } else {
      simRsync(src, dest);
      console.log('[debug] A/rsync: rsync binary unavailable — faithful --delete simulation with the real exclude list');
    }
    assertAfterUpdate(dest, { expectDeletion: true });
    console.log(`[debug] A/rsync: ${STATE_FILES.length} state files intact, code updated, obsolete file deleted`);

    // ---- path 2: tar fallback (real tar, same exclude construction as PHP)
    const tarBin = (spawnSync('which', ['tar'], { encoding: 'utf8' }).stdout || '').trim();
    if (tarBin) {
      const dest2 = join(base, 'install-tar');
      const src2 = join(base, 'new-version-tar');
      mkdirSync(dest2, { recursive: true });
      mkdirSync(src2, { recursive: true });
      // rebuild identical trees for tar
      put(dest2, 'server.mjs', 'OLD-CODE');
      put(dest2, 'scraper4.php', 'OLD-CODE');
      put(dest2, 'public/index.html', 'OLD-CODE');
      put(dest2, 'scraper4-node/server.mjs', 'OLD-CODE');
      put(dest2, '.env.wcp', 'OLD-ENV');
      put(dest2, 'node_modules/dep/index.js', 'OLD-DEP');
      for (const [rel, marker] of STATE_FILES) put(dest2, rel, marker);
      put(src2, 'server.mjs', 'NEW-CODE');
      put(src2, 'scraper4.php', 'NEW-CODE');
      put(src2, 'public/index.html', 'NEW-CODE');
      put(src2, 'scraper4-node/server.mjs', 'NEW-CODE');
      put(src2, '.env.wcp', 'NEW-ENV-SHOULD-NOT-WIN');
      put(src2, 'node_modules/dep/index.js', 'NEW-DEP-SHOULD-NOT-WIN');
      put(src2, 'brand-new-feature.txt', 'NEW-FILE');
      const tarExcludes = ALL_PATS.map((p) => p.replace(/\/$/, '')).map((p) => `--exclude='${p}'`).join(' ');
      const script = `tar -C '${src2}' ${tarExcludes} -cf - . | tar -C '${dest2}' -xf -`;
      const r = spawnSync('bash', ['-o', 'pipefail', '-c', script], { encoding: 'utf8', timeout: 30000 });
      assert.equal(r.status, 0, `tar fallback failed: ${r.stderr}`);
      assertAfterUpdate(dest2, { expectDeletion: false });
      console.log('[debug] A/tar: REAL tar fallback executed — all state files intact, code updated');
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

// --- B: real Node server, fresh app dir, stable S4_DATA_DIR ----------------
function copyApp(destDir) {
  cpSync(SRC_NODE, destDir, {
    recursive: true,
    filter: (s) => {
      const rel = relative(SRC_NODE, s);
      return !(rel === 'node_modules' || rel.startsWith('node_modules/') || rel === 'test' || rel.startsWith('test/'));
    },
  });
  rmSync(join(destDir, 'server-instance.lock.json'), { force: true });
}

async function freePort() {
  const s = createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}

async function bootApp(appDir, port, stableDir) {
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: appDir,
    env: { ...process.env, PORT: String(port), S4_DATA_DIR: stableDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (d) => { logs += d; });
  child.stderr.on('data', (d) => { logs += d; });
  const deadline = Date.now() + 20000;
  let lastErr = null;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) { child.kill('SIGKILL'); throw new Error(`server exited early (code=${child.exitCode}):\n${logs}`); }
    try {
      const res = await fetch(`http://127.0.0.1:${port}/?runtime_health=1`);
      if (res.ok) return { child, health: await res.json(), logs: () => logs };
    } catch (e) { lastErr = e; }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill('SIGKILL');
  throw new Error(`health timeout (${lastErr?.message || 'no response'}):\n${logs}`);
}

async function stopApp(child) {
  if (child.exitCode !== null) return;
  const exited = new Promise((r) => child.once('exit', r));
  child.kill('SIGTERM');
  await Promise.race([exited, new Promise((r) => setTimeout(r, 8000))]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

test('update simulation B: fresh app dir + stable S4_DATA_DIR keeps profiles', { timeout: 90000 }, async () => {
  const base = mkdtempSync(join(tmpdir(), 's4-redeploy-sim-'));
  const stable = join(base, 'stable-data');
  mkdirSync(stable, { recursive: true });
  let first = null;
  let second = null;
  try {
    // --- first install: app dir HAS user profiles, stable dir is empty
    const app1 = join(base, 'app-v1');
    copyApp(app1);
    const seeded = { debug_keepme: { name: 'DEBUG KEEP ME', url: 'https://example.com/' } };
    writeFileSync(join(app1, 'profiles.json'), JSON.stringify(seeded));
    writeFileSync(join(app1, 'connections.json'), '{}');

    first = await bootApp(app1, await freePort(), stable);
    assert.equal(resolve(first.health.data_dir), resolve(stable), 'health must report the stable data dir');
    // main() hands the resolved dir to createServer as an option, so the
    // store reports source 'option' here; the env resolution itself is
    // proven by data_dir === S4_DATA_DIR and by the migration log below.
    assert.notEqual(first.health.data_source, 'app', 'data must NOT fall back to the app dir');
    assert.equal(first.health.data_writable, true);
    const migratedProfiles = JSON.parse(readFileSync(join(stable, 'profiles.json'), 'utf8'));
    assert.equal(migratedProfiles.debug_keepme?.name, 'DEBUG KEEP ME', 'profiles must migrate into the stable dir');
    const migMatch = /migrated=(\d+)/.exec(first.logs());
    assert.ok(migMatch && Number(migMatch[1]) >= 2,
      `first boot must migrate profiles.json + connections.json into the stable dir (log: ${first.logs().split('\n').slice(-3).join(' | ')})`);
    await stopApp(first.child); first = null;
    console.log(`[debug] B/first-boot: data_dir=${stable} migrated=${migMatch[1]} files — profiles now live outside the app dir`);

    // --- "update": app dir thrown away, replaced by a FRESH copy (no state)
    rmSync(app1, { recursive: true, force: true });
    const app2 = join(base, 'app-v2');
    copyApp(app2);
    assert.equal(existsSync(join(app2, 'profiles.json')), false, 'fresh checkout must start without profiles.json');

    second = await bootApp(app2, await freePort(), stable);
    assert.equal(resolve(second.health.data_dir), resolve(stable));
    const afterRedeploy = JSON.parse(readFileSync(join(stable, 'profiles.json'), 'utf8'));
    assert.equal(afterRedeploy.debug_keepme?.name, 'DEBUG KEEP ME',
      'profiles must SURVIVE the fresh-checkout redeploy via the stable S4_DATA_DIR');
    await stopApp(second.child); second = null;
    console.log('[debug] B/redeploy: fresh app dir booted on the same stable dir — profiles intact');
  } finally {
    if (first) await stopApp(first.child).catch(() => {});
    if (second) await stopApp(second.child).catch(() => {});
    rmSync(base, { recursive: true, force: true });
  }
});
