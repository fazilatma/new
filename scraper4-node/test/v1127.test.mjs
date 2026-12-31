// v10.823 — Task Manager "auto-resume all" checkbox regression.
//
// User report: on the Node instance the «ادامهٔ همهٔ خودکار» checkbox in
// Task Manager would not stay enabled. Root cause: tmToggleAutoResumeAll
// POSTs `enabled` in the FormData body, but the Node branch lived only
// in handleAiGet (which has no POST body), so the click saved nothing
// and the ~2.5s tasks poll re-rendered the checkbox unchecked. The PHP
// handler (reads $_POST['enabled']) was already correct.
//
// Live test: boot the real server on a temp data dir and replay the
// exact UI journey — multipart POST off → tasks_list poll → multipart
// POST on → tasks_list poll → persisted connections.json — plus the
// legacy GET toggle form.
import { readFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const SRC_NODE = new URL('../', import.meta.url).pathname;

test('v10.823 php parity + changelog guards for the toggle fix', () => {
  assert.match(php, /\$_POST\['tasks_auto_resume_toggle'\]/);
  assert.match(php, /\$_POST\['enabled'\] \?\?/);
  assert.match(php, /'auto_resume_all_cron'\] = \$enT/);
  assert.ok(php.includes("$add('10.823'"), 'php self-audit has the 10.823 entry');
  assert.ok(php.includes("{v:'10.823'"), 'php UI changelog has the 10.823 entry');
  assert.ok(ui.includes("{v:'10.823'"), 'node UI changelog has the 10.823 entry');
  // both UIs drive the toggle through the same POST action
  assert.match(php, /tmToggleAutoResumeAll\(checked\)/);
  assert.match(ui, /tmToggleAutoResumeAll\(checked\)/);
});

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

test('v10.823 live: auto-resume-all checkbox sticks (POST toggle -> poll -> persisted)', { timeout: 90000 }, async () => {
  const base = mkdtempSync(join(tmpdir(), 's4-autoresume-'));
  const stable = join(base, 'data');
  const app = join(base, 'app');
  mkdirSync(stable, { recursive: true });
  copyApp(app);
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  let srv = null;
  try {
    srv = await bootApp(app, port, stable);
    const listEnabled = async () => {
      const res = await fetch(`${origin}/?tasks_list=1`);
      assert.ok(res.ok, `tasks_list HTTP ${res.status}`);
      const body = await res.json();
      return body.auto_resume_all_enabled;
    };
    const postToggle = async (on) => {
      const fd = new FormData(); // exactly what tmToggleAutoResumeAll sends
      fd.append('tasks_auto_resume_toggle', '1');
      fd.append('enabled', on ? '1' : '0');
      const res = await fetch(`${origin}/?tasks_auto_resume_toggle=1`, { method: 'POST', body: fd });
      assert.ok(res.ok, `toggle POST HTTP ${res.status}`);
      return res.json();
    };

    // default (key absent) is enabled, like PHP (!array_key_exists || !empty)
    assert.equal(await listEnabled(), true, 'default auto-resume-all state');

    // user turns it OFF
    const off = await postToggle(false);
    assert.equal(off.ok, true, `toggle-off response: ${JSON.stringify(off)}`);
    assert.equal(off.auto_resume_all_enabled, false);
    assert.equal(await listEnabled(), false, 'poll must show OFF after toggle-off');

    // user turns it ON — the reported bug: this used to save nothing
    const on = await postToggle(true);
    assert.equal(on.ok, true, `toggle-on response: ${JSON.stringify(on)}`);
    assert.equal(on.auto_resume_all_enabled, true, 'toggle-on must report enabled=true');
    assert.equal(await listEnabled(), true, 'poll must show ON after toggle-on (checkbox sticks)');

    // persisted in connections.json
    const cnPath = join(stable, 'connections.json');
    assert.ok(existsSync(cnPath), 'connections.json must exist in the data dir');
    assert.equal(JSON.parse(readFileSync(cnPath, 'utf8')).auto_resume_all_cron, true);

    // legacy GET form still works (curl/API compatibility)
    const getRes = await fetch(`${origin}/?tasks_auto_resume_toggle=1&enabled=0`);
    const getBody = await getRes.json();
    assert.equal(getBody.auto_resume_all_enabled, false);
    assert.equal(await listEnabled(), false);
  } finally {
    if (srv) await stopApp(srv.child).catch(() => {});
    rmSync(base, { recursive: true, force: true });
  }
});
