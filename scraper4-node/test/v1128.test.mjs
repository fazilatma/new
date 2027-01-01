// v10.824 — in-place Node self-update from git (install-helper installs).
//
// User report: Node installed via install-helper.sh; entering the branch
// name in the version-check updater fails with
// «فایل deploy.php کنار برنامه نیست» ("deploy.php is not next to the app").
//
// Root causes (Node):
//  1. handleCodeUpdate was a deliberate stub returning 422
//     node_self_update_unavailable — no in-place update existed, while the
//     UI flow is built around deploy.php (a PHP file that is not even in
//     this repo and cannot run under a pure Node install).
//  2. deploy_present / deploy_ready checked join(store.dataDir, ...) —
//     with the helper's external S4_DATA_DIR that is never the app dir
//     (PHP checks __DIR__).
//  3. serverFilePath() only guessed dataDir-relative locations, so on
//     helper installs the local version id/size came out empty.
//
// Fix: when the install is a git checkout (helper installs are),
// code_update fetches the requested branch, checks it out (dirty tracked
// tree -> 409, untracked files untouched), then exits so the supervisor
// (systemd Restart=always / WebConsole watchdog) restarts on new code.
// deploy_present/deploy_ready/deploy-info now check the app root.
//
// Test 2 drives the real handlers against a real git fixture (bare
// origin + checkout clone + external data dir); test 3 replays the full
// HTTP journey: boot -> vc_deploy_info -> POST code_update -> process
// exit -> relaunch on the updated code.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
const settingsAdminSrc = readFileSync(new URL('../src/settingsAdmin.mjs', import.meta.url), 'utf8');
const SRC_NODE = new URL('../', import.meta.url).pathname;
const MARKER = '// s4-update-marker-v1128';
const TOKEN = 'test-deploy-token-v1128';

let HAS_GIT = true;
try { execFileSync('git', ['--version'], { stdio: 'pipe' }); } catch { HAS_GIT = false; }

test('v10.824 static guards (changelog, version pins, git updater markers)', () => {
  assert.ok(php.includes("$add('10.824'"), 'php self-audit has the 10.824 entry');
  assert.ok(php.includes("{v:'10.824'"), 'php UI changelog has the 10.824 entry');
  assert.ok(ui.includes("{v:'10.824'"), 'node UI changelog has the 10.824 entry');
  assert.match(serverSrc, /LEGACY_VERSION = '10\.842'/);
  assert.match(settingsAdminSrc, /const LEGACY_VERSION = '10\.842'/);
  // the git checkout updater + app-root deploy checks are in place
  assert.match(settingsAdminSrc, /function vcGitRoot\(\)/);
  assert.match(settingsAdminSrc, /git_worktree_dirty/);
  assert.match(settingsAdminSrc, /git_update: gitRoot !== ''/);
  assert.match(settingsAdminSrc, /existsSync\(join\(APP_ROOT, basename\(String\(cfg\.deploy_file/);
  assert.match(settingsAdminSrc, /join\(APP_ROOT, 'server\.mjs'\)/);
});

function git(cwd, args) {
  return execFileSync('git', [
    '-c', 'safe.directory=*',
    '-c', 'user.email=s4-test@example.invalid',
    '-c', 'user.name=s4-test',
    '-c', 'commit.gpgsign=false',
    ...args,
  ], { cwd, stdio: 'pipe', timeout: 60000 }).toString();
}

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

// Builds: base/checkout (git clone under test, HEAD = v1) with
// origin = base/origin.git advanced by one marker commit on main,
// base/data = stable external S4_DATA_DIR with .versioncheck.json.
function buildFixture(base) {
  const root = join(base, 'checkout');
  const appDir = join(root, 'scraper4-node');
  const dataDir = join(base, 'data');
  mkdirSync(root, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  copyApp(appDir);
  writeFileSync(join(dataDir, '.versioncheck.json'), JSON.stringify({
    repo: 'fazilatma/new',
    branch: 'main',
    branches: ['main', 'bad..branch'],
    pinned_branch: '',
    pinned_at: 0,
    pinned_max_unix: 0,
    path: 'scraper4.php',
    github_token: '',
    deploy_file: 'deploy.php',
    deploy_token: TOKEN,
    last_check: 0,
    check_on_load: false,
  }, null, 2) + '\n');
  // local state that must survive every update
  writeFileSync(join(dataDir, 'profiles.json'), JSON.stringify([{ id: 'keep-me' }]));
  git(root, ['init', '-b', 'main']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'v1']);
  const bare = join(base, 'origin.git');
  git(base, ['clone', '-q', '--bare', root, bare]);
  git(root, ['remote', 'add', 'origin', bare]);
  // advance origin with a marker change to server.mjs
  const adv = join(base, 'advance');
  git(base, ['clone', '-q', bare, adv]);
  appendFileSync(join(adv, 'scraper4-node', 'server.mjs'), `\n${MARKER}\n`);
  git(adv, ['add', '-A']);
  git(adv, ['commit', '-q', '-m', 'v2 marker']);
  git(adv, ['push', '-q', 'origin', 'main']);
  return { root, appDir, dataDir };
}

function fakeStore(dataDir) {
  return {
    dataDir,
    filePath: (n) => join(dataDir, n),
    readJsonRaw: async (n) => {
      try { return JSON.parse(await readFile(join(dataDir, n), 'utf8')); }
      catch { return null; }
    },
  };
}

function fakeRes() {
  return {
    status: 0,
    body: '',
    writeHead(s) { this.status = s; },
    end(b) { this.body = Buffer.isBuffer(b) ? b.toString('utf8') : String(b ?? ''); },
    json() { return JSON.parse(this.body); },
  };
}

async function callDeployInfo(mod, store) {
  const res = fakeRes();
  await mod.handleAdminGet(store, new URLSearchParams('vc_deploy_info=1'), res, { headers: {} });
  return res;
}

async function callCodeUpdate(mod, store, fields) {
  const res = fakeRes();
  await mod.handleAdminPost(store, new URLSearchParams('code_update=1'), fields, null, res, { headers: {} });
  return res;
}

test('v10.824 handler-level: git checkout update (auth, dirty guard, same-sha, data survival)',
  { skip: !HAS_GIT, timeout: 180000 }, async () => {
    const base = mkdtempSync(join(tmpdir(), 's4-gitupdate-'));
    const realExit = process.exit;
    let exitCode = null;
    try {
      const { root, appDir, dataDir } = buildFixture(base);
      const store = fakeStore(dataDir);
      const serverFile = join(appDir, 'server.mjs');
      const mod = await import(pathToFileURL(join(appDir, 'src', 'settingsAdmin.mjs')).href);

      // vc_deploy_info without deploy.php: git install gets guidance to the
      // internal updater, NOT the misleading «کنار برنامه نیست» error.
      let res = await callDeployInfo(mod, store);
      assert.equal(res.status, 200);
      let j = res.json();
      assert.equal(j.ok, false, 'deploy.php absent -> not ok');
      assert.equal(j.git_update, true, 'git checkout detected');
      assert.equal(j.can_self_update, true, 'token configured');
      assert.ok(j.error.includes('deploy.php ندارد'), `guidance error, got: ${j.error}`);
      assert.ok(!j.error.includes('کنار برنامه نیست'), 'must not claim the file is merely misplaced');

      // wrong token -> 403, nothing changes
      res = await callCodeUpdate(mod, store, { token: 'wrong-token', branch: 'main' });
      assert.equal(res.status, 403);
      assert.ok(res.json().error.includes('unauthorized'));
      assert.ok(!readFileSync(serverFile, 'utf8').includes(MARKER), 'no checkout on auth failure');

      // branch not in the allowlist -> 403
      res = await callCodeUpdate(mod, store, { token: TOKEN, branch: 'feature/not-allowed' });
      assert.equal(res.status, 403);
      assert.equal(res.json().error, 'branch_not_configured');

      // malformed branch: vcNormalizeBranches drops '..' names from the
      // allowlist entirely, so it is rejected as not-configured (403) —
      // the handler's own branch regex is defense-in-depth behind that.
      res = await callCodeUpdate(mod, store, { token: TOKEN, branch: 'bad..branch' });
      assert.equal(res.status, 403);
      assert.equal(res.json().error, 'branch_not_configured');

      // an untracked local file must survive the checkout
      writeFileSync(join(root, 'UNTRACKED_keep.txt'), 'do not touch\n');

      // right token + branch -> fetch + checkout + exit scheduled
      process.exit = (c) => { exitCode = c; };
      res = await callCodeUpdate(mod, store, { token: TOKEN, branch: 'main' });
      assert.equal(res.status, 200, `update response: ${res.body}`);
      j = res.json();
      assert.equal(j.ok, true);
      assert.equal(j.updated, true);
      assert.equal(j.restart_required, true);
      assert.equal(j.version, '10.842');
      assert.equal(j.to_version, '10.842', 'new version read from the updated tree');
      assert.match(j.sha, /^[0-9a-f]{12}$/);
      await new Promise((r) => setTimeout(r, 900));
      assert.equal(exitCode, 0, 'process exit scheduled so the supervisor restarts on new code');
      process.exit = realExit;

      assert.ok(readFileSync(serverFile, 'utf8').includes(MARKER), 'checkout fast-forwarded to origin main');
      assert.equal(readFileSync(join(root, 'UNTRACKED_keep.txt'), 'utf8'), 'do not touch\n', 'untracked file untouched');
      assert.deepEqual(JSON.parse(readFileSync(join(dataDir, 'profiles.json'), 'utf8')), [{ id: 'keep-me' }], 'external data dir untouched');
      assert.equal(JSON.parse(readFileSync(join(dataDir, '.versioncheck.json'), 'utf8')).deploy_token, TOKEN, 'deploy token preserved');

      // second call: already at the tip -> same:true, no exit
      exitCode = null;
      process.exit = (c) => { exitCode = c; };
      res = await callCodeUpdate(mod, store, { token: TOKEN, branch: 'main' });
      process.exit = realExit;
      assert.equal(res.status, 200);
      j = res.json();
      assert.equal(j.ok, true);
      assert.equal(j.same, true);
      assert.equal(j.updated, false);
      assert.equal(exitCode, null, 'no exit when nothing changed');

      // dirty tracked tree -> 409, local edit preserved
      appendFileSync(serverFile, '\n// local dirty edit\n');
      exitCode = null;
      process.exit = (c) => { exitCode = c; };
      res = await callCodeUpdate(mod, store, { token: TOKEN, branch: 'main' });
      process.exit = realExit;
      assert.equal(res.status, 409);
      assert.equal(res.json().error, 'git_worktree_dirty');
      assert.ok(readFileSync(serverFile, 'utf8').includes('// local dirty edit'), 'dirty edit preserved');
      assert.equal(exitCode, null);
      git(root, ['checkout', '--', 'scraper4-node/server.mjs']);

      // deploy.php next to the app (PHP __DIR__ parity) -> deploy info ok
      writeFileSync(join(appDir, 'deploy.php'), '<?php // test fixture\n');
      res = await callDeployInfo(mod, store);
      j = res.json();
      assert.equal(j.ok, true, 'deploy.php in app root is detected');
      assert.equal(j.git_update, true);
      rmSync(join(appDir, 'deploy.php'), { force: true });
    } finally {
      process.exit = realExit;
      rmSync(base, { recursive: true, force: true });
    }
  });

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
  const deadline = Date.now() + 25000;
  let lastErr = null;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) { child.kill('SIGKILL'); throw new Error(`server exited early (code=${child.exitCode}):\n${logs}`); }
    try {
      const res = await fetch(`http://127.0.0.1:${port}/?runtime_health=1`);
      if (res.ok) return { child, logs: () => logs };
    } catch (e) { lastErr = e; }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill('SIGKILL');
  throw new Error(`health timeout (${lastErr?.message || 'no response'}):\n${logs}`);
}

async function stopApp(child) {
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((r) => child.once('exit', r));
  child.kill('SIGTERM');
  await Promise.race([exited, new Promise((r) => setTimeout(r, 8000))]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

test('v10.824 live: helper-style install updates itself over HTTP (exit + relaunch)',
  { skip: !HAS_GIT, timeout: 180000 }, async () => {
    const base = mkdtempSync(join(tmpdir(), 's4-gitlive-'));
    let child = null;
    try {
      const { appDir, dataDir } = buildFixture(base);
      const port = await freePort();
      const first = await bootApp(appDir, port, dataDir);
      child = first.child;

      // user data in the stable dir: the version-check config (untouched
      // by this journey) + a note file created while the server runs.
      const vcPath = join(dataDir, '.versioncheck.json');
      const vcBefore = readFileSync(vcPath, 'utf8');
      writeFileSync(join(dataDir, 'user-note.json'), '{"keep":"me"}\n');

      // exactly what the UI does first: ask for deploy info (no deploy.php here)
      let res = await fetch(`http://127.0.0.1:${port}/?vc_deploy_info=1`);
      assert.equal(res.status, 200);
      let j = await res.json();
      assert.equal(j.git_update, true, 'live server sees its git checkout');
      assert.equal(j.can_self_update, true);
      assert.ok(!String(j.error || '').includes('کنار برنامه نیست'), `live guidance, got: ${j.error}`);

      // wrong token over HTTP -> 403
      let form = new FormData();
      form.set('token', 'nope');
      form.set('branch', 'main');
      res = await fetch(`http://127.0.0.1:${port}/?code_update=1`, { method: 'POST', body: form });
      assert.equal(res.status, 403);

      // correct token (multipart, like the UI) -> updated + process exits
      form = new FormData();
      form.set('token', TOKEN);
      form.set('branch', 'main');
      res = await fetch(`http://127.0.0.1:${port}/?code_update=1`, { method: 'POST', body: form });
      assert.equal(res.status, 200, `code_update response status ${res.status}`);
      j = await res.json();
      assert.equal(j.ok, true, JSON.stringify(j));
      assert.equal(j.updated, true);
      assert.equal(j.restart_required, true);
      assert.equal(j.to_version, '10.842');

      const exited = new Promise((r) => child.once('exit', (code) => r(code)));
      const code = await Promise.race([
        exited,
        new Promise((r) => setTimeout(() => r('timeout'), 12000)),
      ]);
      assert.equal(code, 0, 'server exited so the supervisor can restart it on new code');
      child = null;
      assert.ok(readFileSync(join(appDir, 'server.mjs'), 'utf8').includes(MARKER), 'marker commit checked out');

      // supervisor-style relaunch: new code boots healthy on the same data dir
      const second = await bootApp(appDir, port, dataDir);
      child = second.child;
      res = await fetch(`http://127.0.0.1:${port}/?vc_deploy_info=1`);
      j = await res.json();
      assert.equal(j.git_update, true);
      assert.equal(readFileSync(vcPath, 'utf8'), vcBefore, 'version-check config byte-identical across the update');
      assert.equal(readFileSync(join(dataDir, 'user-note.json'), 'utf8'), '{"keep":"me"}\n', 'user data file survived the whole journey');
      const profiles = JSON.parse(readFileSync(join(dataDir, 'profiles.json'), 'utf8'));
      assert.equal(typeof profiles, 'object', 'profiles.json still parses after relaunch');
    } finally {
      await stopApp(child);
      rmSync(base, { recursive: true, force: true });
    }
  });
