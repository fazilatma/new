// v10.818 — (1) header pulse CPU bar: runtime_health carries a cheap
// server CPU sample while pulse_cpu_bar is on (default), and omits it
// when the general-settings toggle is off. (2) Task Manager backend
// extraction rows are split per profile with profile names; terminal
// failed history and the aggregate 'extract' card are not tasks.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let server;
let base;
let dataDir;
const NOW = Math.floor(Date.now() / 1000);

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 's4-v1118-'));
  await writeFile(join(dataDir, 'extract_queue.json'), JSON.stringify({
    entries: [
      { id: 'q_run_1', profile_key: 'snappshop.ir_category_x', profile_name: 'پروفایل اسنپ تست', status: 'running', total: 100, current: 40, started_at: NOW, updated_at: NOW },
      { id: 'q_pause_1', profile_key: 'digikala.ir_search_y', profile_name: 'پروفایل مکث‌کرده', status: 'paused', resumable: true, total: 50, current: 10, started_at: NOW - 200, updated_at: NOW - 100 },
      { id: 'q_fail_1', profile_key: 'emalls.ir_z', profile_name: 'پروفایل خطادار', status: 'failed', started_at: NOW - 5000, updated_at: NOW - 5000 },
      { id: 'q_failr_1', profile_key: 'torob.com_w', profile_name: 'پروفایل خطای قابل ادامه', status: 'failed', resume_needed: 1, started_at: NOW - 300, updated_at: NOW - 120 },
      { id: 'q_done_1', profile_key: 'basalam.com_v', profile_name: 'پروفایل تمام‌شده', status: 'done', started_at: NOW - 9000, updated_at: NOW - 9000 },
    ],
  }));
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify({}));
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify({}));
  await writeFile(join(dataDir, 'extract_progress.json'), JSON.stringify({
    running: true, done: false, started_at: NOW, ts: NOW, last_progress_ts: NOW, total: 10, current: 5,
  }));
  const { createServer } = await import('../server.mjs');
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (dataDir) await rm(dataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
});

test('v10.818 runtime_health CPU sample follows the pulse_cpu_bar toggle', async () => {
  const getHealth = async () => (await fetch(base + '/?runtime_health=1')).json();
  const h1 = await getHealth();
  assert.equal(h1.ok, true);
  assert.ok(h1.cpu && typeof h1.cpu.percent === 'number', 'cpu present by default');
  assert.ok(h1.cpu.percent >= 0 && h1.cpu.percent <= 100);
  assert.ok(Number.isInteger(h1.cpu.cores) && h1.cpu.cores >= 1);
  await new Promise((r) => setTimeout(r, 450));
  const h2 = await getHealth();
  assert.ok(typeof h2.cpu.percent === 'number', 'cpu still sampled on later polls');

  const postToggle = async (v) => {
    const res = await fetch(base + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ action: 'save_connections', pulse_cpu_bar: v }).toString(),
    });
    assert.equal(res.status, 200);
    await res.json().catch(() => ({}));
  };
  await postToggle('0');
  const h3 = await getHealth();
  assert.equal(h3.cpu, undefined, 'toggle off: no cpu sampling payload');
  await postToggle('1');
  const h4 = await getHealth();
  assert.ok(h4.cpu && typeof h4.cpu.percent === 'number', 'toggle on: cpu payload back');
});

test('v10.818 task manager: split backend extraction rows with profile names, no phantom history', async () => {
  const d = await (await fetch(base + '/?tasks_list=1')).json();
  assert.equal(d.ok, true);
  const tasks = d.tasks || [];
  const byPk = new Map(tasks.filter((t) => t.profile_task === 'extract_queue').map((t) => [t.profile_key, t]));
  const run = byPk.get('snappshop.ir_category_x');
  assert.ok(run, 'running extraction row present');
  assert.equal(run.profile_name, 'پروفایل اسنپ تست');
  assert.ok(run.title.includes('پروفایل اسنپ تست'), `title carries profile name: ${run.title}`);
  const paused = byPk.get('digikala.ir_search_y');
  assert.ok(paused && paused.profile_name === 'پروفایل مکث‌کرده', 'paused resumable row present with name');
  assert.ok(byPk.has('torob.com_w'), 'resumable failed row present');
  assert.ok(!byPk.has('emalls.ir_z'), 'terminal failed history excluded');
  assert.ok(!byPk.has('basalam.com_v'), 'done row excluded');
  assert.ok(!tasks.some((t) => t.key === 'extract'), 'aggregate extract registry card dropped when split rows exist');
});

test('v10.818 static guards (Node + PHP)', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  const srv = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  const extract = await readFile(new URL('../src/extract.mjs', import.meta.url), 'utf8');
  const aiRun = await readFile(new URL('../src/aiRun.mjs', import.meta.url), 'utf8');
  for (const [label, src] of [['node', html], ['php', php]]) {
    assert.ok(src.includes('id="runtimeCpuBar"'), `${label} pulse cpu bar markup`);
    assert.ok(src.includes('id="pulseCpuBarEnabled"'), `${label} general-settings toggle`);
    assert.ok(src.includes('syncPulseCpuBar'), `${label} bar sync helper`);
    assert.ok(src.includes("fd.append('pulse_cpu_bar'"), `${label} save payload`);
  }
  assert.ok(srv.includes('function serverCpuSample'), 'node cpu sampler');
  assert.ok(extract.includes('async profileExtractionRows'), 'node per-profile extraction rows');
  assert.ok(aiRun.includes("rows[i].key === 'extract'"), 'node aggregate drop');
  assert.ok(php.includes('function s4ServerCpuPercent'), 'php cpu sampler');
  assert.ok(php.includes("empty($entry['resumable'])"), 'php terminal-failed filter');
  assert.ok(php.includes('$idle > 86400'), 'php pipeline history age gate');
  assert.ok(php.includes("($r['key'] ?? '') !== 'extract'"), 'php aggregate drop');
  assert.ok(php.includes("const APP_VERSION = '10.824';"), 'php version parity');
  assert.ok(php.includes("{v:'10.822'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.822'"), 'php self-audit entry');
});
