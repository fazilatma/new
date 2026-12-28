// Stage 9 tests: hamburger-menu admin endpoints — vc_* code-version,
// backup_* + settings_github queue, push_*, sec/src/render probes,
// queues overview/watchdog, remote_map, catlearn, notif health/test,
// logs, start_product_stats, bulk/photo status, dest_list, selagent &
// catprompt previews, php_runtime_apply auth.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.mjs';
import { deflateSync as zlibDeflateSync } from 'node:zlib';
import { createServer as httpCreateServer } from 'node:http';
import { profileKey } from '../src/compat/urls.mjs';

let server; let base; let dataDir;
const PROFILE_KEY = profileKey('https://example.com/shop');

async function getJson(path) {
  const res = await fetch(base + path);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text, headers: res.headers };
}
async function postForm(path, params) {
  const body = new URLSearchParams(params);
  const res = await fetch(base + path, { method: 'POST', body });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text, headers: res.headers };
}
async function postJson(path, obj) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(obj),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}
async function readJsonFile(name, fallback = null) {
  try { return JSON.parse(await readFile(join(dataDir, name), 'utf8')); }
  catch { return fallback; }
}
async function writeJsonFile(name, data) {
  await writeFile(join(dataDir, name), JSON.stringify(data));
}

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 's4-stage9-'));
  const connections = {
    basalam: { token: 'tok', vendor_id: 100, api_base: 'https://invalid.invalid/v1/' },
  };
  await writeJsonFile('connections.json', connections);
  const profiles = {
    [PROFILE_KEY]: {
      name: 'فروشگاه تست', url: 'https://example.com/shop',
      products: [
        ['p1', { key: 'p1', title: 'کفش ورزشی مدل A', price: '500000', link: 'https://example.com/1', stock: 3, images: ['https://example.com/a.jpg'], sku: 'SKU1' }],
        ['p2', { key: 'p2', title: 'کلاه تابستانی', price: '', link: '', stock: 0 }],
      ],
      productsOrder: ['p1', 'p2'],
      selectors: {},
    },
  };
  await writeJsonFile('profiles.json', profiles);
  await writeJsonFile('category_learning.json', {
    'کفش': { cats: { '11': { n: 3, name: 'پوشاک', at: 1700000000 } }, total: 3 },
  });
  await writeJsonFile('woo_queue.json', {
    entries: [
      { id: 'q1', profile_key: PROFILE_KEY, profile_name: 'فروشگاه تست', status: 'running', updated_at: 1000, created_at: 900 },
      { id: 'q2', profile_key: PROFILE_KEY, profile_name: 'فروشگاه تست', status: 'waiting', updated_at: 1000, created_at: 900 },
    ],
  });
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

// ------------------------------------------------------------ vc_*
test('vc_settings: save + masked read + pin validation', async () => {
  const save = await postForm('/?vc_settings=1', {
    repo: 'fazilatma/new', branch: 'arena/01a0ebf7-new',
    branches: 'arena/01a0ebf7-new,main', github_token: 'ghtoken12345',
    deploy_token: 'deptoken6789', path: 'scraper4.php', deploy_file: 'deploy.php',
  });
  assert.equal(save.json.ok, true);
  assert.equal(save.json.settings.github_token, '');
  assert.equal(save.json.settings.has_gh_token, true);
  assert.equal(save.json.settings.has_dep_token, true);
  assert.equal(save.json.settings.repo, 'fazilatma/new');
  assert.deepEqual(save.json.settings.branches, ['arena/01a0ebf7-new', 'main']);

  const pinned = await postForm('/?vc_settings=1', { pin_branch: 'main', pin_only: '1' });
  assert.equal(pinned.json.ok, true);
  assert.equal(pinned.json.settings.pinned_branch, 'main');

  const badPin = await postForm('/?vc_settings=1', { pin_branch: 'nope/none', pin_only: '1' });
  assert.equal(badPin.status, 422);
  assert.equal(badPin.json.error, 'branch_not_configured');

  const unpinned = await postForm('/?vc_settings=1', { unpin_only: '1' });
  assert.equal(unpinned.json.settings.pinned_branch, '');

  const cleared = await postForm('/?vc_settings=1', { github_token: '__CLEAR__' });
  assert.equal(cleared.json.settings.has_gh_token, false);
});

test('vc_deploy_info + vc_check skipped + repo validation', async () => {
  const info = await getJson('/?vc_deploy_info=1');
  assert.equal(info.json.ok, false); // deploy.php absent in temp dir
  assert.equal(info.json.file, 'deploy.php');
  assert.equal(info.json.token, 'deptoken6789');
  assert.equal(info.json.can_self_update, true);

  const skipped = await getJson('/?vc_check=1');
  assert.equal(skipped.json.ok, true);
  assert.equal(skipped.json.skipped, true);
  assert.equal(skipped.json.update, false);

  const badRepo = await getJson('/?vc_branches=1&repo=notaurl');
  assert.equal(badRepo.json.ok, false);

  const badFilesRepo = await getJson('/?vc_files=1&repo=x&branch=main');
  assert.equal(badFilesRepo.json.ok, false);
});

test('code_update: GET 405, POST without/with wrong token 403', async () => {
  const g = await getJson('/?code_update=1');
  assert.equal(g.status, 405);
  assert.equal(g.json.error, 'POST required');

  const noTok = await postForm('/?code_update=1', { branch: 'main' });
  assert.equal(noTok.status, 403);
  assert.equal(noTok.json.ok, false);

  const wrong = await postForm('/?code_update=1', { branch: 'main', token: 'wrong-token' });
  assert.equal(wrong.status, 403);

  const badBranch = await postForm('/?code_update=1', { branch: 'evil/branch', token: 'deptoken6789' });
  assert.equal(badBranch.status, 403);
  assert.equal(badBranch.json.error, 'branch_not_configured');
});

test('php_runtime_apply: 403 without token, ok with deploy token', async () => {
  const denied = await postForm('/?', { action: 'php_runtime_apply', php_runtime_apply: '1' });
  assert.equal(denied.status, 403);
  const applied = await postForm('/?', { action: 'php_runtime_apply', php_runtime_apply: '1', token: 'deptoken6789' });
  assert.equal(applied.json.ok, true);
  assert.ok(applied.json.report);
});

// ------------------------------------------------------------ backup
test('backup_save_cfg + backup_status masking', async () => {
  const save = await postForm('/?', {
    action: 'backup_save_cfg', own_repo: '1', repo: 'me/my-backups',
    branch: 'main', token: 'bktoken98765', path: 'backups',
    include_data: '1', auto_every_h: '12', keep: '5',
  });
  assert.equal(save.json.ok, true);
  assert.equal(save.json.cfg.repo, 'me/my-backups');
  assert.match(save.json.cfg.token, /^••••/);
  assert.equal(save.json.cfg.include_data, true);

  const st = await getJson('/?backup_status=1');
  assert.equal(st.json.ok, true);
  assert.equal(st.json.cfg.repo, 'me/my-backups');
  assert.ok(Array.isArray(st.json.local));
  assert.ok(st.json.data_files.includes('connections.json'));
  assert.equal(typeof st.json.code_files, 'number');
});

test('backup_run creates local file; download + peek work', async () => {
  const run = await getJson('/?backup_run=1');
  assert.ok(run.json.local);
  assert.ok(run.json.files >= 1);
  // github push attempted with the fake token/repo and fails -> ok=false is fine here
  assert.ok(run.json.github === 'ok' || String(run.json.github).startsWith('failed:'));
  const st = await stat(join(dataDir, '_backups', run.json.local));
  assert.ok(st.size > 100);

  const name = run.json.local;
  const dl = await fetch(`${base}/?backup_download=${encodeURIComponent(name)}`);
  assert.equal(dl.status, 200);
  assert.match(dl.headers.get('content-disposition') || '', /attachment/);
  const bundle = JSON.parse(await dl.text());
  assert.ok(bundle.files['connections.json']);

  const bad = await getJson(`/?backup_download=${encodeURIComponent('../../etc/passwd')}`);
  assert.equal(bad.json.ok, false);

  const peek = await getJson(`/?backup_peek=${encodeURIComponent(name)}`);
  assert.equal(peek.json.ok, true);
  assert.ok(peek.json.files.some((f) => f.name === 'profiles.json' && f.profiles === 1));
});

test('backup_sections + backup_export', async () => {
  const secs = await getJson('/?backup_sections=1');
  assert.equal(secs.json.ok, true);
  const ids = secs.json.sections.map((s) => s.id);
  assert.ok(ids.includes('profiles') && ids.includes('ai') && ids.includes('system'));
  const sys = secs.json.sections.find((s) => s.id === 'system');
  const sysUpdate = sys.subs.find((s) => s.id === 'sys_update');
  assert.equal(sysUpdate.secret, true);
  assert.equal(sysUpdate.off, true);

  const exp = await fetch(`${base}/?backup_export=1&sections=ai,connections`);
  assert.equal(exp.status, 200);
  assert.match(exp.headers.get('content-disposition') || '', /settings_/);
  const bundle = JSON.parse(await exp.text());
  assert.equal(bundle.kind, 'settings-export');
  assert.ok(bundle.files['connections.json']);
  assert.ok(!bundle.files['profiles.json']);
});

test('chunked upload -> inspect -> restore (sections)', async () => {
  const bundle = {
    app: 'scraper', version: '10.789', created_at: 1, created_at_h: 'x',
    files: {
      'connections.json': {
        size: 2,
        b64: Buffer.from(JSON.stringify({ basalam: { token: 'restored', vendor_id: 7 } }), 'utf8').toString('base64'),
      },
    },
  };
  const raw = Buffer.from(JSON.stringify(bundle), 'utf8');
  const uploadId = 'testupload123456';
  const half = Math.floor(raw.length / 2);
  const mkForm = (chunk, offset) => {
    const fd = new FormData();
    fd.append('action', 'backup_upload_chunk');
    fd.append('upload_id', uploadId);
    fd.append('offset', String(offset));
    fd.append('total_size', String(raw.length));
    fd.append('chunk', new Blob([chunk]), 'chunk.bin');
    return fd;
  };
  const r1 = await fetch(`${base}/?`, { method: 'POST', body: mkForm(raw.subarray(0, half), 0) });
  const j1 = await r1.json();
  assert.equal(j1.ok, true);
  assert.equal(j1.offset, half);

  const badOrder = await fetch(`${base}/?`, { method: 'POST', body: mkForm(raw.subarray(half), 999) });
  assert.equal(badOrder.status, 409);

  const r2 = await fetch(`${base}/?`, { method: 'POST', body: mkForm(raw.subarray(half), half) });
  const j2 = await r2.json();
  assert.equal(j2.ok, true);
  assert.equal(j2.done, true);

  const fdInspect = new FormData();
  fdInspect.append('action', 'backup_inspect');
  fdInspect.append('upload_id', uploadId);
  const insp = await fetch(`${base}/?`, { method: 'POST', body: fdInspect });
  const inspJson = await insp.json();
  assert.equal(inspJson.ok, true);
  assert.equal(inspJson.total_files, 1);

  const fdRestore = new FormData();
  fdRestore.append('action', 'backup_restore');
  fdRestore.append('source', 'upload');
  fdRestore.append('upload_id', uploadId);
  fdRestore.append('sections', 'conn_main');
  const rest = await fetch(`${base}/?`, { method: 'POST', body: fdRestore });
  const restJson = await rest.json();
  assert.equal(restJson.ok, true);
  assert.deepEqual(restJson.restored, ['connections.json']);
  const cnNow = await readJsonFile('connections.json');
  assert.equal(cnNow.basalam.token, 'restored');
  // restore the test basalam config for later tests
  await writeJsonFile('connections.json', { basalam: { token: 'tok', vendor_id: 100, api_base: 'https://invalid.invalid/v1/' } });
});

test('settings_github_status + queue enqueue/job_status', async () => {
  const st = await getJson('/?settings_github_status=1');
  assert.equal(st.json.ok, true);
  assert.equal(st.json.configured, true); // token+repo saved above
  assert.equal(st.json.config.file, 'settings_latest.json');

  const enq = await getJson('/?settings_github_list=1');
  assert.equal(enq.json.ok, true);
  assert.equal(enq.json.queued, true);
  assert.ok(enq.json.job_id);

  const js = await getJson(`/?settings_github_job_status=1&job=${encodeURIComponent(enq.json.job_id)}`);
  assert.equal(js.json.ok, true);
  assert.equal(js.json.job.id, enq.json.job_id);

  const missing = await getJson('/?settings_github_job_status=1&job=nope123');
  assert.equal(missing.status, 404);
});

// ------------------------------------------------------------ push
test('push_status/subscribe/unsubscribe/route_save/test', async () => {
  const st = await getJson('/?push_status=1');
  assert.equal(st.json.ok, true);
  assert.equal(st.json.count, 0);
  assert.ok(st.json.public_key.length > 20);

  const sub = await postJson('/?push_subscribe=1', {
    endpoint: 'https://push.example/abc',
    keys: { p256dh: 'pk123', auth: 'auth123' },
  });
  assert.equal(sub.json.ok, true);
  assert.equal(sub.json.count, 1);

  const st2 = await getJson('/?push_status=1');
  assert.equal(st2.json.count, 1);

  const unsub = await postJson('/?push_unsubscribe=1', { endpoint: 'https://push.example/abc' });
  assert.equal(unsub.json.ok, true);
  const st3 = await getJson('/?push_status=1');
  assert.equal(st3.json.count, 0);

  const route = await postJson('/?push_route_save=1', { proxy: '', worker_url: '', najva_script: '<script>x</script>' });
  assert.equal(route.json.ok, true);
  assert.ok(route.json.worker_token.length >= 16);
  const cn = await readJsonFile('connections.json');
  assert.equal(cn.najva_script, '<script>x</script>');

  const test1 = await getJson('/?push_test=1');
  assert.equal(test1.json.ok, true);
  assert.match(test1.json.error || '', /اشتراکی ثبت نشده/);
});

// ------------------------------------------------------------ probes & queues
test('sec_check shape', async () => {
  const r = await getJson('/?sec_check=1');
  assert.equal(r.json.ok, true);
  assert.equal(r.json.checks.length, 5);
  assert.equal(typeof r.json.exposed, 'number');
});

test('src_probe invalid + unreachable diagnosis; render_probe diagnosis', async () => {
  const bad = await getJson('/?src_probe=1&url=notaurl');
  assert.equal(bad.json.ok, false);
  const down = await getJson(`/?src_probe=1&url=${encodeURIComponent('http://127.0.0.1:9/')}`);
  assert.equal(down.json.ok, false);
  assert.ok(String(down.json.diagnosis || '').length > 0);
  assert.equal(down.json.mode, 'direct');

  const rp = await getJson('/?render_probe=1');
  assert.equal(rp.json.ok, false);
  assert.ok('diagnosis' in rp.json);
});

test('queues_overview + queue_watchdog dry/recover', async () => {
  const ov = await getJson('/?queues_overview=1');
  assert.equal(ov.json.ok, true);
  assert.equal(ov.json.queues.woo.total, 2);
  assert.equal(ov.json.queues.woo.active, 2);

  const dry = await getJson('/?queue_watchdog=1&dry=1&after=300&which=woo');
  assert.equal(dry.json.ok, true);
  const chk = dry.json.checks.find((c) => c.which === 'woo');
  assert.equal(chk.stalled, true);
  assert.ok(chk.idle > 300);

  const real = await getJson('/?queue_watchdog=1&after=300&which=woo');
  const chk2 = real.json.checks.find((c) => c.which === 'woo');
  assert.equal(chk2.recovered, 1);
  const q = await readJsonFile('woo_queue.json');
  assert.equal(q.entries[0].status, 'waiting');
});

test('remote_map default + clear', async () => {
  await writeJsonFile('remote_map.json', { woo: { k1: { id: 55, title: 'x' } }, bsl: {} });
  const m = await getJson('/?remote_map=1');
  assert.equal(m.json.ok, true);
  assert.equal(m.json.woo, 1);
  assert.equal(m.json.sample.woo[0].id, 55);

  const clr = await getJson('/?remote_map=1&clear=woo');
  assert.equal(clr.json.cleared, 'woo');
  const m2 = await getJson('/?remote_map=1');
  assert.equal(m2.json.woo, 0);
});

// ------------------------------------------------------------ catlearn / logs / misc
test('catlearn list/test/forget/bulk/clear', async () => {
  const list = await getJson('/?catlearn=1');
  assert.equal(list.json.ok, true);
  assert.equal(list.json.rows[0].word, 'کفش');
  assert.equal(list.json.rows[0].cat_id, 11);

  const tst = await getJson(`/?catlearn=1&test=${encodeURIComponent('کفش ورزشی')}`);
  assert.equal(tst.json.learned_cat, 11);
  assert.ok(tst.json.rounds.length >= 1);

  const bulk = await postForm('/?catlearn_bulk=1', {
    titles: JSON.stringify([{ id: 5, title: 'کفش چرم' }, { id: 6, title: 'نامرتبط چیزی' }]),
  });
  assert.equal(bulk.json.ok, true);
  assert.equal(bulk.json.count, 1);
  assert.equal(bulk.json.matches[0].id, 5);

  const forget = await getJson(`/?catlearn=1&forget=${encodeURIComponent('کفش')}`);
  assert.equal(forget.json.ok, true);
  assert.equal(forget.json.left, 0);
});

test('logs + sync_report_clear + whoami/app_ready/runtime_health', async () => {
  const ml = await getJson('/?msgr_log=1');
  assert.equal(ml.json.ok, true);
  assert.ok(Array.isArray(ml.json.rows));
  const pl = await getJson('/?ping_log=1');
  assert.equal(pl.json.ok, true);
  assert.ok(Array.isArray(pl.json.log));
  const sc = await getJson('/?sync_report_clear=1');
  assert.equal(sc.json.ok, true);

  const who = await fetch(`${base}/?whoami=1`);
  const whoText = await who.text();
  assert.match(whoText, /نسخهٔ کد/);
  assert.match(who.headers.get('content-type') || '', /text\/plain/);

  const ready = await getJson('/?app_ready=1');
  assert.equal(ready.json.ready, true);
  const health = await getJson('/?runtime_health=1');
  assert.equal(health.json.ok, true);
});

test('notif_health shape; notif_test without messenger errors', async () => {
  const h = await getJson('/?notif_health=1');
  assert.equal(h.json.ok, true);
  assert.ok(h.json.checks.messenger);
  assert.ok(Array.isArray(h.json.problems));
  assert.equal(typeof h.json.healthy, 'boolean');

  const t = await getJson('/?notif_test=1&kind=ping');
  assert.equal(t.json.ok, false);
  assert.match(t.json.error || '', /پیام‌رسان/);
});

// ------------------------------------------------------------ stats / bulk / photo / editor
test('start_product_stats totals + by_profile + matrix destinations', async () => {
  const r = await getJson('/?start_product_stats=1');
  assert.equal(r.json.ok, true);
  assert.equal(r.json.totals.total, 2);
  assert.equal(r.json.totals.priced, 1);
  assert.equal(r.json.totals.with_image, 1);
  assert.equal(r.json.by_profile.length, 1);
  assert.equal(r.json.by_profile[0].key, PROFILE_KEY);
  assert.ok(Array.isArray(r.json.matrix.destinations));
  const carry = await readJsonFile('start_destination_counts.json', {});
  assert.ok(carry);
});

test('bulk_status/result + photo_status shapes; dest_list woo missing config', async () => {
  const bs = await getJson('/?bulk_status=1');
  assert.equal(bs.json.ok, true);
  assert.ok(isObjLike(bs.json.status));
  const br = await getJson('/?bulk_result=1');
  assert.equal(br.json.ok, false); // no result file yet
  const ps = await getJson('/?photo_status=1');
  assert.equal(ps.json.ok, true);
  assert.ok(isObjLike(ps.json.status));

  const dl = await getJson('/?dest_list=1&target=woo&page=1');
  assert.equal(dl.json.ok, false);
  assert.match(dl.json.error || '', /ووکامرس/);
});

function isObjLike(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

test('bulk_edit POST start (dry, no creds) responds started', async () => {
  const fd = new FormData();
  fd.append('target', 'woo');
  fd.append('ids', JSON.stringify([101, 102]));
  fd.append('ops', JSON.stringify({ price: { op: 'set', val: '1000' } }));
  fd.append('dry', '1');
  const res = await fetch(`${base}/?bulk_edit=1`, { method: 'POST', body: fd });
  const j = await res.json();
  assert.equal(j.ok, true);
  assert.equal(j.started, true);
  assert.equal(j.total, 2);
  // second start while running (or finished fast) must not 501
  const again = await fetch(`${base}/?bulk_edit=1`, { method: 'POST', body: fd });
  const j2 = await again.json();
  assert.ok(j2.ok === true || j2.running === true);
});

test('photo_fix GET start dry responds started (no woo config -> completes with error state)', async () => {
  const r = await getJson('/?photo_fix=1&dry=1');
  assert.equal(r.json.ok, true);
  assert.equal(r.json.started, true);
  assert.equal(r.json.dry, true);
});

// ------------------------------------------------------------ selagent/catprompt previews
test('selagent_prompt_save + preview; catprompt_preview', async () => {
  const save = await postForm('/?selagent_prompt_save=1', { kind: 'list', mode: 'append', text: 'قاعدهٔ تست' });
  assert.equal(save.json.ok, true);
  assert.equal(save.json.saved.text, 'قاعدهٔ تست');

  const prev = await postForm('/?selagent_prompt_preview=1', { kind: 'list', url: 'https://example.com/', mode: 'append', text: 'قاعدهٔ تست' });
  assert.equal(prev.json.ok, true);
  assert.match(prev.json.prompt, /قاعدهٔ تست/);
  assert.ok(prev.json.chars > 10);

  const cp = await postForm('/?catprompt_preview=1', { title: 'کیف چرم', mode: 'append', text: 'یادآوری تست' });
  assert.equal(cp.json.ok, true);
  assert.ok(cp.json.prompt.length > 20);
  assert.ok(cp.json.chars >= cp.json.prompt.length - 2);
});

test('ai_test_start does not 501', async () => {
  const r = await getJson('/?ai_test_start=1');
  assert.ok(r.json.started === true || r.json.running === true || r.json.ok === true);
});

test('bsl_chats with unreachable API returns structured error (not 501)', async () => {
  const r = await getJson('/?bsl_chats=1&limit=5&shop=0');
  assert.equal(r.json.ok, false);
  assert.ok(Array.isArray(r.json.shop_errors));
});

test('internal_browser_keep + code_update_status + s4_feedback snappshop', async () => {
  const ibk = await getJson('/?internal_browser_keep=1');
  assert.equal(ibk.json.ok, true);
  const st = await getJson('/?code_update_status=1');
  assert.equal(st.json.ok, true);
  assert.equal(st.json.method, 'POST');
  const fb = await getJson('/?s4_feedback=snappshop_pdp_probe');
  assert.equal(fb.json.ok, true);
  assert.equal(fb.json.has_guest_token, false);
});

test('start_profile_destination_equalize validation', async () => {
  const missing = await postForm('/?', {
    action: 'x', start_profile_destination_equalize: '1',
    profile_key: 'nope', destination: 'woo',
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error, 'profile_not_found');
});

// ------------------------------------------------------------ queue product files + worker controls
test('queue_save_products chunks + get_products via HTTP', async () => {
  // bsl: chunk 0 then chunk 1
  const fd0 = new FormData();
  fd0.append('queue_id', 'qtest1');
  fd0.append('chunk_index', '0');
  fd0.append('products', JSON.stringify([{ id: 1, title: 'الف' }]));
  const r0 = await fetch(`${base}/?bsl_queue_save_products=1`, { method: 'POST', body: fd0 });
  const j0 = await r0.json();
  assert.equal(j0.ok, true);
  assert.equal(j0.total_saved, 1);

  const fd1 = new FormData();
  fd1.append('queue_id', 'qtest1');
  fd1.append('chunk_index', '1');
  fd1.append('products', JSON.stringify([{ id: 2, title: 'ب' }]));
  const r1 = await fetch(`${base}/?bsl_queue_save_products=1`, { method: 'POST', body: fd1 });
  const j1 = await r1.json();
  assert.equal(j1.total_saved, 2);

  // woo file name check
  const fdw = new FormData();
  fdw.append('queue_id', 'qw1');
  fdw.append('chunk_index', '0');
  fdw.append('products', JSON.stringify([{ id: 9 }]));
  const rw = await fetch(`${base}/?woo_queue_save_products=1`, { method: 'POST', body: fdw });
  assert.equal((await rw.json()).ok, true);
  const wooFile = await readJsonFile('woo_queue_products_qw1.json', null);
  assert.equal(wooFile[0].id, 9);

  // empty queue_id rejected
  const bad = await postForm('/?bsl_queue_save_products=1', { products: '[]' });
  assert.equal(bad.json.ok, false);

  // get_products needs a queue row; create one then fetch
  await writeJsonFile('bsl_queue.json', {
    entries: [
      { id: 'qtest1', status: 'waiting', products_file: 'bsl_queue_products_qtest1.json', config: { lane: 'x' }, total: 2, current: 0 },
    ],
  });
  const gp = await getJson('/?bsl_queue_get_products=1&queue_id=qtest1');
  assert.equal(gp.json.ok, true);
  assert.equal(gp.json.total, 2);
  assert.equal(gp.json.config.lane, 'x');

  const missing = await getJson('/?bsl_queue_get_products=1&queue_id=nope');
  assert.equal(missing.json.ok, false);
});

test('bsl queue worker controls: progress/pause/checkpoint/done/resume (no worker)', async () => {
  await writeJsonFile('bsl_queue.json', {
    entries: [
      { id: 'qtest1', status: 'running', products_file: 'bsl_queue_products_qtest1.json', config: {}, total: 2, current: 0, sent: 0 },
    ],
  });
  const prog = await getJson('/?bsl_queue_update_progress=1&queue_id=qtest1&current=1&sent=1&updated=0&skipped=0&failed=0');
  assert.equal(prog.json.ok, true);
  let qnow = await readJsonFile('bsl_queue.json');
  assert.equal(qnow.entries[0].current, 1);
  assert.equal(qnow.entries[0].sent, 1);

  const paused = await getJson('/?bsl_queue_pause=1&queue_id=qtest1');
  assert.equal(paused.json.ok, true);
  qnow = await readJsonFile('bsl_queue.json');
  assert.equal(qnow.entries[0].status, 'paused');

  const cp = await getJson('/?bsl_queue_set_checkpoint=1&queue_id=qtest1&current=5&sent=9');
  assert.equal(cp.json.ok, true);
  assert.equal(cp.json.current, 2); // clamped to total
  assert.equal(cp.json.total, 2);

  const rec = await getJson('/?bsl_queue_recycle=1&queue_id=qtest1');
  // recycle requires paused; after checkpoint the row is still paused -> waiting
  assert.ok(rec.json.ok === true || rec.json.error === 'queue_must_be_paused');

  const done = await getJson('/?bsl_queue_mark_done=1&queue_id=qtest1&total=2&sent=2');
  assert.equal(done.json.ok, true);
  qnow = await readJsonFile('bsl_queue.json');
  assert.equal(qnow.entries[0].status, 'done');
  assert.equal(qnow.entries[0].current, 2);

  // resume on a completed row is refused
  const res = await getJson('/?bsl_queue_resume=1&queue_id=qtest1');
  assert.equal(res.json.ok, false);
  assert.equal(res.json.complete, true);

  // restart_server on done row refused
  const rst = await getJson('/?bsl_queue_restart_server=1&queue_id=qtest1');
  assert.equal(rst.json.ok, false);
});

test('bsl_queue_resume paused row flips to running (worker startBestEffort via POST ctx)', async () => {
  await writeJsonFile('bsl_queue.json', {
    entries: [
      { id: 'qtest2', status: 'paused', products_file: 'bsl_queue_products_qtest1.json', config: {}, total: 2, current: 1, sent: 1, paused_by: 'user' },
    ],
  });
  const res = await getJson('/?bsl_queue_resume=1&queue_id=qtest2');
  assert.equal(res.json.ok, true);
  assert.equal(res.json.resumed, true);
  const qnow = await readJsonFile('bsl_queue.json');
  assert.equal(qnow.entries[0].status, 'running');
});

// ------------------------------------------------------------ image_proxy
function makePng(w, h) {
  // tiny valid PNG via raw chunks (filter 0 rows)
  const { deflateSync } = { deflateSync: zlibDeflateSync };
  const crcTable = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
    return t;
  })();
  const crc = (buf) => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const tb = Buffer.from(type, 'ascii');
    const cb = Buffer.alloc(4); cb.writeUInt32BE(crc(Buffer.concat([tb, data])) >>> 0, 0);
    return Buffer.concat([len, tb, data, cb]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((1 + w * 4) * h);
  for (let y = 0; y < h; y++) {
    const rowStart = y * (1 + w * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < w; x++) {
      const p = rowStart + 1 + x * 4;
      raw[p] = 200; raw[p + 1] = 50; raw[p + 2] = 80; raw[p + 3] = 255;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('image_proxy: passthrough + crop_bottom_px on PNG + bad url 400', async () => {
  const png = makePng(20, 100);
  const fixture = httpCreateServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(png);
  });
  await new Promise((r) => fixture.listen(0, '127.0.0.1', r));
  const fport = fixture.address().port;
  try {
    const bad = await fetch(`${base}/?image_proxy=notaurl`);
    assert.equal(bad.status, 400);

    const plain = await fetch(`${base}/?image_proxy=${encodeURIComponent(`http://127.0.0.1:${fport}/x.png`)}&no_crop=1`);
    assert.equal(plain.status, 200);
    assert.match(plain.headers.get('content-type') || '', /image\/png/);
    const plainBytes = Buffer.from(await plain.arrayBuffer());
    assert.equal(plainBytes.length, png.length);

    const croppedRes = await fetch(`${base}/?image_proxy=${encodeURIComponent(`http://127.0.0.1:${fport}/x.png`)}&crop_bottom_px=30`);
    assert.equal(croppedRes.status, 200);
    const cropped = Buffer.from(await croppedRes.arrayBuffer());
    assert.equal(cropped.readUInt32BE(20), 70); // IHDR height 100-30
  } finally {
    await new Promise((r) => fixture.close(r));
  }
});

// ------------------------------------------------------------ github_product_files / pag_probe / product_hash_diff
test('github_product_files returns shape (local fallback offline)', async () => {
  const r = await getJson('/?github_product_files=1&repo=x');
  assert.equal(r.json.ok, true);
  assert.ok(Array.isArray(r.json.branches));
  assert.ok(Array.isArray(r.json.files));
  assert.equal(r.json.branch, 'arena/01a0ebf7-new');
});

test('pag_probe invalid url + next_selector no-built-url diagnosis', async () => {
  const bad = await getJson('/?pag_probe=1&url=notaurl');
  assert.equal(bad.json.ok, false);
  assert.match(bad.json.diagnosis || '', /نامعتبر/);
});

test('product_hash_diff clear + woo-disabled shape', async () => {
  await writeJsonFile('product_hash_cache.json', { bsl: { '100': { a: 'h1' } }, woo: {} });
  const clr = await getJson('/?product_hash_diff=1&target=bsl&clear=1');
  assert.equal(clr.json.ok, true);
  assert.equal(clr.json.cleared, 1);
  const cache = await readJsonFile('product_hash_cache.json', {});
  assert.deepEqual(cache.bsl, {});

  const d = await getJson('/?product_hash_diff=1&target=woo');
  assert.equal(d.json.ok, true);
  assert.equal(d.json.diff.woo.error, 'ووکامرس فعال نیست یا آدرس ندارد');
});

// ------------------------------------------------------------ procurement_eligibility_api
import { procurementProfitMetrics, procurementRecommendedPrice, procurementParseIntInput } from '../src/settingsAdmin.mjs';

test('procurement math: parseIntInput fa/en, recommended price fixed point', () => {
  assert.equal(procurementParseIntInput('۲۵۰٬۰۰۰'), 250000);
  assert.equal(procurementParseIntInput('1,250,000'), 1250000);
  assert.equal(procurementParseIntInput('  ۳  '), 3);
  assert.equal(procurementParseIntInput(''), 0);
  // cost 65000, fixed 0, commission 15%, margin 20% -> rec solves rec*0.65 = 65000 -> 100000
  const rec = procurementRecommendedPrice(65000, 0, 15.0, 0, 0, 20.0);
  assert.equal(rec.recommended_price, 100000);
  const pm = procurementProfitMetrics(100000, 65000, 15000, 0, 1, { bsl_commission_pct: 15 }, -1, 20.0);
  assert.equal(pm.net_profit_unit, 20000);
  assert.equal(pm.net_margin_pct, 20);
  assert.equal(pm.recommended_price, 100000);
});

test('eligibility capabilities + research over stored profile', async () => {
  const cap = await getJson('/?procurement_eligibility_api=capabilities');
  assert.equal(cap.json.ok, true);
  assert.equal(cap.json.research_action, 'research');
  assert.equal(cap.json.default_basalam_commission_pct, 15);
  assert.ok(cap.json.platforms.includes('basalam'));

  const res = await postForm('/?procurement_eligibility_api=research', {
    title: 'کفش ورزشی مدل A', sale_price: '1000000', qty: '1',
  });
  assert.equal(res.json.ok, true);
  assert.equal(res.json.platform, 'all');
  assert.ok(res.json.results.length >= 1);
  const row = res.json.results.find((r) => r.profile_key === PROFILE_KEY);
  assert.ok(row);
  assert.equal(row.cost_unit, 500000);
  assert.equal(row.candidate.score, 50); // exact normalized title
  assert.equal(row.eligible, true); // sale 1,000,000 cost 500,000 commission 150,000 -> margin 35%
  assert.equal(row.profit.net_profit_unit, 350000);

  const missingTitle = await postForm('/?procurement_eligibility_api=research', { sale_price: '5' });
  assert.equal(missingTitle.json.ok, false);

  const upd = await postForm('/?procurement_eligibility_api=update_all_shops_price', { title: 'x' });
  assert.equal(upd.json.ok, false);
  assert.match(upd.json.error || '', /not available/);
});

// ------------------------------------------------------------ bsl_cats + suggest_selectors
test('bsl_cats status/clear forms; rebuild needs token failure shape', async () => {
  await writeJsonFile('bsl_categories.json', { items: [{ id: 1 }, { id: 2 }], roots: 1, fetched_at: 1700000000 });
  const st = await getJson('/?bsl_cats=1');
  assert.equal(st.json.ok, true);
  assert.equal(st.json.cached, true);
  assert.equal(st.json.count, 2);
  assert.equal(st.json.ttl, 30 * 24 * 3600);

  const clr = await getJson('/?bsl_cats=1&clear=1');
  assert.equal(clr.json.ok, true);
  assert.equal(clr.json.cleared, true);
  const st2 = await getJson('/?bsl_cats=1');
  assert.equal(st2.json.cached, false);
});

test('suggest_selectors against local fixture page', async () => {
  const fixture = httpCreateServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
    res.end(`<html><head><title>t</title></head><body><ul>
      <li class="product"><h2 class="title"><a href="/p1" title="الف">الف</a></h2><span class="price">100</span><img src="/a.jpg"></li>
      <li class="product"><h2 class="title"><a href="/p2" title="ب">ب</a></h2><span class="price">200</span><img src="/b.jpg"></li>
      <li class="product"><h2 class="title"><a href="/p3" title="ج">ج</a></h2><span class="price">300</span><img src="/c.jpg"></li>
    </ul></body></html>`);
  });
  await new Promise((r) => fixture.listen(0, '127.0.0.1', r));
  const fport = fixture.address().port;
  try {
    const bad = await getJson('/?suggest_selectors=notaurl');
    assert.equal(bad.json.ok, false);
    const r = await getJson(`/?suggest_selectors=${encodeURIComponent(`http://127.0.0.1:${fport}/`)}`);
    assert.equal(r.json.ok, true);
    const s = r.json.suggestions;
    assert.ok(s.container.some((c) => c.selector === 'li.product' && c.count === 3));
    assert.ok(s.title.some((t) => t.selector === 'h2.title'));
    assert.ok(s.price.some((p) => p.selector === 'span.price'));
    assert.ok(s.image.some((i) => i.selector === 'img'));
  } finally {
    await new Promise((r) => fixture.close(r));
  }
});

// ------------------------------------------------------------ v10.789 wp site plugins
let mockWp = null;

function mockWpPlugin(plugin, name, version, status) {
  return {
    plugin, name, version, status,
    author: '<a href="https://example.com">Vendor</a>',
    description: { rendered: '<p>Fixture plugin</p>' },
    plugin_uri: 'https://example.com/plugins/' + plugin.split('/')[0],
    network_only: false,
  };
}

async function startMockWp() {
  if (mockWp) return mockWp;
  const plugins = new Map();
  plugins.set('akismet/akismet', mockWpPlugin('akismet/akismet', 'Akismet Anti-spam', '5.0', 'active'));
  const readBodyBuf = (req) => new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
  const authOk = (req) => {
    const h = String(req.headers.authorization || '');
    if (!h.startsWith('Basic ')) return false;
    const dec = Buffer.from(h.slice(6), 'base64').toString('utf8');
    return dec === 'admin:app-pass-1234' || dec === 'ck_admin:cs_admin';
  };
  const json = (res, code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  const server = httpCreateServer(async (req, res) => {
    const u = new URL(req.url, 'http://mock.local');
    const path = u.pathname;
    const segs = path.split('/').filter(Boolean);
    if (req.method === 'POST' && path === '/wp-login.php') {
      const buf = await readBodyBuf(req);
      const params = new URLSearchParams(buf.toString('utf8'));
      if (params.get('log') === 'admin' && params.get('pwd') === 'secret123') {
        res.writeHead(302, {
          Location: '/wp-admin/plugin-install.php?tab=upload',
          'Set-Cookie': ['wordpress_logged_in_mock=tok123; Path=/; HttpOnly', 'wordpress_test_cookie=WP%20Cookie%20check; Path=/'],
        });
        res.end('');
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body><div id="login_error">ERROR</div></body></html>');
      }
      return;
    }
    if (req.method === 'GET' && path === '/wp-admin/plugin-install.php') {
      if (!String(req.headers.cookie || '').includes('wordpress_logged_in_mock')) {
        res.writeHead(302, { Location: '/wp-login.php' });
        res.end('');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body><form><input type="hidden" name="_wpnonce" value="NONCE123"></form></body></html>');
      return;
    }
    if (req.method === 'POST' && path === '/wp-admin/update.php') {
      const buf = await readBodyBuf(req);
      const text = buf.toString('latin1');
      if (text.includes('NONCE123') && text.includes('pluginzip')) {
        plugins.set('testplug/testplug', mockWpPlugin('testplug/testplug', 'Test Plug', '1.2', 'inactive'));
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body><p>Plugin installed successfully.</p><a href="plugins.php?action=activate&amp;plugin=testplug%2Ftestplug.php&amp;_wpnonce=x">Activate Plugin</a></body></html>');
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body><div class="error"><p>Upload failed.</p></div></body></html>');
      }
      return;
    }
    if (segs[0] === 'wp-json' && segs[1] === 'wp' && segs[2] === 'v2' && segs[3] === 'plugins') {
      if (!authOk(req)) { json(res, 401, { code: 'rest_not_logged_in', message: 'Not logged in.' }); return; }
      const pluginId = segs.length >= 6 ? segs[4] + '/' + segs[5] : '';
      if (req.method === 'GET' && !pluginId) { json(res, 200, [...plugins.values()]); return; }
      if (req.method === 'POST' && !pluginId) {
        const buf = await readBodyBuf(req);
        let data = {};
        try { data = JSON.parse(buf.toString('utf8')); } catch { /* ignore */ }
        if (String(data.slug || '') === 'woocommerce') {
          const p = mockWpPlugin('woocommerce/woocommerce', 'WooCommerce', '8.5', data.status === 'active' ? 'active' : 'inactive');
          plugins.set(p.plugin, p);
          json(res, 201, p);
        } else {
          json(res, 404, { code: 'plugin_not_found', message: 'Plugin not found.' });
        }
        return;
      }
      const existing = plugins.get(pluginId);
      if (!existing) { json(res, 404, { code: 'plugin_not_found', message: 'Plugin not found.' }); return; }
      if (req.method === 'POST') {
        const buf = await readBodyBuf(req);
        let data = {};
        try { data = JSON.parse(buf.toString('utf8')); } catch { /* ignore */ }
        if (data.status === 'active' || data.status === 'inactive') existing.status = data.status;
        json(res, 200, existing);
        return;
      }
      if (req.method === 'DELETE') {
        if (existing.status === 'active') { json(res, 400, { code: 'rest_cannot_delete_active_plugin', message: 'Cannot delete active plugin.' }); return; }
        plugins.delete(pluginId);
        json(res, 200, { deleted: true, previous: pluginId });
        return;
      }
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  mockWp = { server, plugins, base: 'http://127.0.0.1:' + server.address().port };
  return mockWp;
}

after(async () => {
  if (mockWp) await new Promise((r) => mockWp.server.close(r));
});

test('v10.789: wp_site_save stores wordpress config and never leaks secrets', async () => {
  const mock = await startMockWp();
  const save = await postForm('/?wp_site_save=1', {
    action: 'wp_site_save',
    wp_site_url: mock.base,
    wp_username: 'admin',
    wp_app_password: 'app-pass-1234',
    wp_password: 'secret123',
  });
  assert.equal(save.json.ok, true);
  assert.equal(save.json.wordpress.has_app_password, true);
  assert.equal(save.json.wordpress.has_password, true);
  assert.ok(!JSON.stringify(save.json).includes('app-pass-1234'));
  assert.ok(!JSON.stringify(save.json).includes('secret123'));
  const cn = await readJsonFile('connections.json', {});
  assert.equal(cn.wordpress.site_url, mock.base);
  assert.equal(cn.wordpress.username, 'admin');
  assert.equal(cn.wordpress.app_password, 'app-pass-1234');

  const masked = await postForm('/?wp_site_save=1', {
    action: 'wp_site_save', wp_site_url: mock.base, wp_username: 'admin',
    wp_app_password: '••••1234', wp_password: '••••0123',
  });
  assert.equal(masked.json.ok, true);
  const cn2 = await readJsonFile('connections.json', {});
  assert.equal(cn2.wordpress.app_password, 'app-pass-1234');
  assert.equal(cn2.wordpress.password, 'secret123');

  const st = await getJson('/?wp_plugins=1');
  assert.equal(st.json.wordpress.has_app_password, true);
  assert.ok(!st.text.includes('app-pass-1234'));
});

test('v10.789: site plugin list/install/toggle/delete over mock WP REST', async () => {
  const list1 = await getJson('/?wp_site_plugins=1');
  assert.equal(list1.json.ok, true);
  assert.ok(list1.json.plugins.some((p) => p.plugin === 'akismet/akismet' && p.status === 'active'));

  const badSlug = await postForm('/?wp_site_plugin_install=1', { action: 'wp_site_plugin_install', slug: '../evil' });
  assert.equal(badSlug.status, 422);
  assert.equal(badSlug.json.ok, false);

  const missing = await postForm('/?wp_site_plugin_install=1', { action: 'wp_site_plugin_install', slug: 'nope-not-real' });
  assert.equal(missing.json.ok, false);

  const inst = await postForm('/?wp_site_plugin_install=1', { action: 'wp_site_plugin_install', slug: 'woocommerce', activate: '1' });
  assert.equal(inst.json.ok, true);
  assert.equal(inst.json.plugin.plugin, 'woocommerce/woocommerce');
  assert.equal(inst.json.plugin.status, 'active');

  const toggleOff = await postForm('/?wp_site_plugin_toggle=1', { action: 'wp_site_plugin_toggle', plugin: 'woocommerce/woocommerce', status: 'inactive' });
  assert.equal(toggleOff.json.ok, true);
  assert.equal(toggleOff.json.plugin.status, 'inactive');

  const badPath = await postForm('/?wp_site_plugin_toggle=1', { action: 'wp_site_plugin_toggle', plugin: '../evil', status: 'active' });
  assert.equal(badPath.status, 422);

  const delActive = await postForm('/?wp_site_plugin_delete=1', { action: 'wp_site_plugin_delete', plugin: 'akismet/akismet' });
  assert.equal(delActive.json.ok, false);

  const off = await postForm('/?wp_site_plugin_toggle=1', { action: 'wp_site_plugin_toggle', plugin: 'akismet/akismet.php', status: 'inactive' });
  assert.equal(off.json.ok, true);
  const del = await postForm('/?wp_site_plugin_delete=1', { action: 'wp_site_plugin_delete', plugin: 'akismet/akismet' });
  assert.equal(del.json.ok, true);

  const list2 = await getJson('/?wp_site_plugins=1');
  assert.ok(list2.json.plugins.some((p) => p.plugin === 'woocommerce/woocommerce'));
  assert.ok(!list2.json.plugins.some((p) => p.plugin === 'akismet/akismet'));
});

test('v10.789: zip upload installs via wp-admin flow and activates via REST', async () => {
  const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(128, 7)]);
  const fd = new FormData();
  fd.append('action', 'wp_site_plugin_upload');
  fd.append('activate', '1');
  fd.append('pluginzip', new Blob([zip], { type: 'application/zip' }), 'testplug.zip');
  const res = await fetch(base + '/?wp_site_plugin_upload=1', { method: 'POST', body: fd });
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.plugin, 'testplug/testplug');
  assert.equal(json.activated, true);

  const list = await getJson('/?wp_site_plugins=1');
  assert.ok(list.json.plugins.some((p) => p.plugin === 'testplug/testplug' && p.status === 'active'));
});

test('v10.789: zip upload without wp password fails with guidance; non-zip rejected', async () => {
  const mock = await startMockWp();
  const cleared = await postForm('/?wp_site_save=1', { action: 'wp_site_save', wp_site_url: mock.base, wp_username: 'admin', wp_password: '__CLEAR__' });
  assert.equal(cleared.json.ok, true);

  const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(32, 1)]);
  const fd = new FormData();
  fd.append('action', 'wp_site_plugin_upload');
  fd.append('pluginzip', new Blob([zip], { type: 'application/zip' }), 'testplug.zip');
  const res = await fetch(base + '/?wp_site_plugin_upload=1', { method: 'POST', body: fd });
  const json = await res.json();
  assert.equal(json.ok, false);
  assert.ok(String(json.error).includes('گذرواژهٔ ورود'));

  const fd2 = new FormData();
  fd2.append('action', 'wp_site_plugin_upload');
  fd2.append('pluginzip', new Blob(['not a zip'], { type: 'text/plain' }), 'fake.txt');
  const res2 = await fetch(base + '/?wp_site_plugin_upload=1', { method: 'POST', body: fd2 });
  const json2 = await res2.json();
  assert.equal(json2.ok, false);
  assert.ok(String(json2.error).includes('ZIP'));

  await postForm('/?wp_site_save=1', { action: 'wp_site_save', wp_site_url: mock.base, wp_username: 'admin', wp_password: 'secret123' });
});
