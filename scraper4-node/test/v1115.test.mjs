// v10.815 — general-settings tick for the /admin sub-address (default
// on). Unchecking it removes the /admin path aliases server-side
// (connections.admin_path_enabled), while ?s4_admin=1 stays available.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let server;
let base;
let dataDir;

before(async () => {
  const { createServer } = await import('../server.mjs');
  dataDir = await mkdtemp(join(tmpdir(), 's4-v1115-'));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (dataDir) await rm(dataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
});

test('v10.815 toggle wiring static guards (Node + PHP)', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');
  const conn = await readFile(new URL('../src/connections.mjs', import.meta.url), 'utf8');
  const srv = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  for (const [label, src] of [['node', html], ['php', php]]) {
    assert.ok(src.includes('id="adminPathEnabled"'), `${label} checkbox in general settings`);
    assert.ok(src.includes('cn.admin_path_enabled'), `${label} applyCn fill`);
    assert.ok(src.includes("fd.append('admin_path_enabled'"), `${label} saveConn payload`);
  }
  assert.ok(conn.includes("has('admin_path_enabled')"), 'node save_connections persists the toggle');
  assert.ok(srv.includes('ADMIN_PATHS'), 'node admin path alias set');
  assert.ok(srv.includes('function adminPathEnabledOf'), 'node gate helper');
  assert.ok(php.includes('$__s4AdminPathEnabled'), 'php admin path gate flag');
  assert.ok(php.includes("$conn['admin_path_enabled']"), 'php save handler persists the toggle');
  assert.ok(php.includes("const APP_VERSION = '10.837';"), 'php version parity');
  assert.ok(php.includes("{v:'10.822'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.822'"), 'php self-audit entry');
});

test('v10.815 /admin toggle behavior: default on, off removes sub-address, on restores it', async () => {
  const getAdmin = async () => {
    const res = await fetch(base + '/admin');
    const text = await res.text();
    return { status: res.status, admin: text.includes("S4_LOADED_VERSION='10.837'") };
  };
  assert.equal((await getAdmin()).admin, true, 'default (no saved key): /admin serves admin');

  const postToggle = async (v) => {
    const res = await fetch(base + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ action: 'save_connections', admin_path_enabled: v }).toString(),
    });
    assert.equal(res.status, 200, `save_connections(${v}) status`);
    return res.json().catch(() => ({}));
  };

  await postToggle('0');
  assert.equal((await getAdmin()).admin, false, 'toggle off: /admin no longer serves the admin shell');
  const q = await (await fetch(base + '/?s4_admin=1')).text();
  assert.ok(q.includes("S4_LOADED_VERSION='10.837'"), '?s4_admin=1 still reaches admin (switch scopes to the path alias)');

  await postToggle('1');
  assert.equal((await getAdmin()).admin, true, 'toggle on: /admin serves admin again');
  const cn = JSON.parse(await readFile(join(dataDir, 'connections.json'), 'utf8'));
  assert.equal(cn.admin_path_enabled, 1, 'toggle persisted as 1 in connections');
});
