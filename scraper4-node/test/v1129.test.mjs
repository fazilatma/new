// install-helper.sh — update must never silently keep old code.
//
// User report: re-running the helper left the site on v10.818. Root
// cause: git_sync swallowed git errors (`fetch || true`, `checkout ||
// true`) and on `pull --ff-only` failure merely warned "Keeping the
// files as they are", then restarted the OLD code; verify_health only
// checked ok:true — which the old code also returns — so the helper
// printed success while nothing had been updated. Same trap if the
// target directory was a previous manual/rsync install without .git
// (clone into a non-empty dir simply failed).
//
// Fix (this test): git_sync fetches with visible errors and resets the
// tracked code files to origin/$BRANCH (untracked/data files kept),
// adopts a non-git directory in place, and verify_health compares the
// SERVING version (runtime_health) against the CHECKOUT version — a
// mismatch fails loudly instead of passing silently.
//
// Live scenarios run the real helper with a fake systemctl/id on PATH
// and a separate fake health server process (spawnSync would otherwise
// deadlock against an in-process server).
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const sh = readFileSync(new URL('../../install-helper.sh', import.meta.url), 'utf8');
const SH_PATH = new URL('../../install-helper.sh', import.meta.url).pathname;
const BRANCH = 'arena/test-helper';

let HAS_GIT = true;
try { execFileSync('git', ['--version'], { stdio: 'pipe' }); } catch { HAS_GIT = false; }

test('install-helper.sh static: no silent keep-old-code path remains', () => {
  const syn = spawnSync('bash', ['-n', SH_PATH], { encoding: 'utf8' });
  if (!syn.error) assert.equal(syn.status, 0, `bash -n failed: ${syn.stderr}`);
  assert.ok(!sh.includes('Keeping the files as they are'), 'silent keep-old-code warning removed');
  assert.match(sh, /reset --hard -q FETCH_HEAD/);
  assert.match(sh, /Adopting it in place/);
  assert.match(sh, /did NOT take effect/);
  assert.match(sh, /reports version/);
  assert.match(sh, /checkout_version/);
  // fetch failures are hard errors now, not swallowed
  assert.ok(!/fetch origin "\$BRANCH" >\/dev\/null 2>&1 \|\| true/.test(sh), 'fetch is no longer swallowed');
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

const SERVER_V1 = "export const LEGACY_VERSION = '10.818';\n// fixture server\n";
const SERVER_V2 = "export const LEGACY_VERSION = '10.824';\n// fixture server\n";

// Bare remote with the fixture branch at v10.824; v10.818 is its parent.
function buildRemote(base) {
  const bare = join(base, 'remote.git');
  git(base, ['init', '-q', '--bare', '-b', 'main', bare]);
  const seed = join(base, 'seed');
  git(base, ['clone', '-q', bare, seed]);
  git(seed, ['checkout', '-q', '--orphan', BRANCH]);
  mkdirSync(join(seed, 'scraper4-node'), { recursive: true });
  writeFileSync(join(seed, 'scraper4-node', 'server.mjs'), SERVER_V1);
  writeFileSync(join(seed, 'scraper4-node', 'index.html'), '<!-- fixture -->\n');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-q', '-m', 'v10.818']);
  writeFileSync(join(seed, 'scraper4-node', 'server.mjs'), SERVER_V2);
  git(seed, ['commit', '-qam', 'v10.824']);
  git(seed, ['push', '-q', 'origin', BRANCH]);
  return bare;
}

function fakeBin(base) {
  const bin = join(base, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'systemctl'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(join(bin, 'journalctl'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  let realId = '/usr/bin/id';
  try { realId = execFileSync('which', ['id']).toString().trim() || realId; } catch { /* keep default */ }
  writeFileSync(join(bin, 'id'), `#!/bin/sh\nif [ "$1" = "-u" ]; then echo 0; exit 0; fi\nexec "${realId}" "$@"\n`, { mode: 0o755 });
  return bin;
}

async function freePort() {
  const s = createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}

async function startHealthServer(base, port, version) {
  const script = join(base, `health-${port}.mjs`);
  writeFileSync(script, [
    "import { createServer } from 'node:http';",
    `const s = createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ ok: true, version: ${JSON.stringify(version)} })); });`,
    `s.listen(${port}, '127.0.0.1');`,
    '',
  ].join('\n'));
  const proc = spawn(process.execPath, [script], { stdio: 'ignore' });
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/?runtime_health=1`);
      if (r.ok) return proc;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  proc.kill('SIGKILL');
  throw new Error('fake health server did not start');
}

function runHelper({ bare, bin, units, crons, dir, dataDir, port }) {
  return spawnSync('bash', [SH_PATH, 'install-node', '--yes',
    `--port=${port}`, `--dir=${dir}`, `--data-dir=${dataDir}`, `--branch=${BRANCH}`], {
    encoding: 'utf8',
    timeout: 90000,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      S4_HELPER_REEXEC: '1',
      S4_HELPER_REPO: `file://${bare}`,
      S4_UNIT_DIR: units,
      S4_CRON_DIR: crons,
    },
  });
}

const out = (r) => `${r.stdout || ''}\n${r.stderr || ''}`;

// Common per-scenario scaffolding: base dirs + a pre-existing unit file
// recording our port (so the helper's port-busy check treats the fake
// health server as "our own service being updated", like a real re-run).
async function scenarioBase() {
  const base = mkdtempSync(join(tmpdir(), 's4-helper-upd-'));
  const units = join(base, 'units');
  const crons = join(base, 'cron.d');
  const dir = join(base, 'opt', 'scraper4-node');
  const dataDir = join(base, 'data');
  mkdirSync(units, { recursive: true });
  mkdirSync(crons, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  const port = await freePort();
  writeFileSync(join(units, 'scraper4-node.service'),
    `[Service]\nEnvironment=PORT=${port}\nWorkingDirectory=${dir}/scraper4-node\n`);
  const bare = buildRemote(base);
  const bin = fakeBin(base);
  return { base, units, crons, dir, dataDir, port, bare, bin };
}

test('v1129 live: dirty checkout is reset to the branch tip (data kept) and version-verified',
  { skip: !HAS_GIT, timeout: 180000 }, async () => {
    const ctx = await scenarioBase();
    let srv = null;
    try {
      const { base, dir, dataDir } = ctx;
      // existing shallow checkout at v10.818 with a tracked local edit
      // (the exact state that made `git pull --ff-only` fail before)
      git(base, ['clone', '-q', '--depth', '1', '--branch', BRANCH, `file://${ctx.bare}`, dir]);
      const serverFile = join(dir, 'scraper4-node', 'server.mjs');
      appendFileSync(serverFile, '// my local edit\n');
      // untracked state inside the checkout + external data dir file
      writeFileSync(join(dir, 'scraper4-node', 'profiles.json'), '{"keep":"checkout-state"}\n');
      writeFileSync(join(dataDir, 'connections.json'), '{"keep":"external-data"}\n');
      srv = await startHealthServer(base, ctx.port, '10.824');

      const r = runHelper(ctx);
      const text = out(r);
      assert.equal(r.status, 0, text);
      assert.match(text, /will be reset to origin\//);
      assert.match(text, /Health check passed.*version 10\.824/);
      assert.match(text, /Version:\s+10\.824/);
      const now = readFileSync(serverFile, 'utf8');
      assert.ok(now.includes("LEGACY_VERSION = '10.824'"), 'code fast-forwarded to the tip');
      assert.ok(!now.includes('my local edit'), 'tracked local edit reset (warned, not silent)');
      assert.equal(readFileSync(join(dir, 'scraper4-node', 'profiles.json'), 'utf8'), '{"keep":"checkout-state"}\n', 'untracked in-checkout state kept');
      assert.equal(readFileSync(join(dataDir, 'connections.json'), 'utf8'), '{"keep":"external-data"}\n', 'external data dir untouched');
    } finally {
      if (srv) srv.kill('SIGKILL');
      rmSync(ctx.base, { recursive: true, force: true });
    }
  });

test('v1129 live: previous non-git install dir is adopted in place (code replaced, data kept)',
  { skip: !HAS_GIT, timeout: 180000 }, async () => {
    const ctx = await scenarioBase();
    let srv = null;
    try {
      const { base, dir, dataDir } = ctx;
      // rsync/manual style install: code files present, no .git
      mkdirSync(join(dir, 'scraper4-node'), { recursive: true });
      const serverFile = join(dir, 'scraper4-node', 'server.mjs');
      writeFileSync(serverFile, SERVER_V1);
      writeFileSync(join(dir, 'scraper4-node', 'profiles.json'), '{"keep":"rsync-state"}\n');
      writeFileSync(join(dataDir, 'connections.json'), '{"keep":"external-data"}\n');
      srv = await startHealthServer(base, ctx.port, '10.824');

      const r = runHelper(ctx);
      const text = out(r);
      assert.equal(r.status, 0, text);
      assert.match(text, /Adopting it in place/);
      assert.match(text, /Health check passed.*version 10\.824/);
      assert.ok(existsSync(join(dir, '.git')), 'directory adopted as a git checkout');
      assert.ok(readFileSync(serverFile, 'utf8').includes("LEGACY_VERSION = '10.824'"), 'code replaced with the branch tip');
      assert.equal(readFileSync(join(dir, 'scraper4-node', 'profiles.json'), 'utf8'), '{"keep":"rsync-state"}\n', 'untracked state kept');
      assert.equal(readFileSync(join(dataDir, 'connections.json'), 'utf8'), '{"keep":"external-data"}\n', 'external data dir untouched');
    } finally {
      if (srv) srv.kill('SIGKILL');
      rmSync(ctx.base, { recursive: true, force: true });
    }
  });

test('v1129 live: serving an old version fails loudly instead of passing silently',
  { skip: !HAS_GIT, timeout: 180000 }, async () => {
    const ctx = await scenarioBase();
    let srv = null;
    try {
      const { base, dir } = ctx;
      git(base, ['clone', '-q', '--depth', '1', '--branch', BRANCH, `file://${ctx.bare}`, dir]);
      const serverFile = join(dir, 'scraper4-node', 'server.mjs');
      // checkout updates fine, but the RUNNING process (fake health
      // server) still reports the old version - e.g. another instance
      // owns the port, or the unit runs a different directory.
      srv = await startHealthServer(base, ctx.port, '10.818');

      const r = runHelper(ctx);
      const text = out(r);
      assert.equal(r.status, 1, text);
      assert.match(text, /reports version 10\.818, but the checkout/);
      assert.match(text, /did NOT take effect/);
      assert.match(text, /aborted at verification/);
      assert.ok(readFileSync(serverFile, 'utf8').includes("LEGACY_VERSION = '10.824'"), 'checkout itself was updated');
    } finally {
      if (srv) srv.kill('SIGKILL');
      rmSync(ctx.base, { recursive: true, force: true });
    }
  });
