// v10.827 — live progress/status in bulk transfer + bulk delete-all.
//
// User request: the bulk-transfer section must have a live progress
// bar with live status display, plus a button to delete ALL
// WooCommerce products in bulk.
//
// Live status: transfer step records a ring-buffer event log
// (ok/upd/skip/fail), the current profile name, elapsed/ETA;
// StateOut exposes log/current_profile/profile_idx/elapsed_sec/
// eta_sec; the card renders a live event feed and polls at 120ms.
//
// Delete-all: del_start/del_step/del_status/del_stop ops on the same
// endpoint (same flock, ack=1 required server-side too), state in
// woo_bulk_delete_state.json. Direct mode: first-page WP_Query +
// wp_delete_post(force) loop. REST mode: page-1 fetch +
// products/batch delete. No-progress batches abort (no infinite
// loop). Only product posts are deleted — orders/customers untouched.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
const webconsole = readFileSync(new URL('../../webconsole.php', import.meta.url), 'utf8');

test('v10.827 live status: event log + timing in transfer step and StateOut', () => {
  assert.match(php, /const WOO_BULK_DELETE_STATE_FILE = __DIR__ \. '\/woo_bulk_delete_state\.json'/);
  // ring-buffer log collected during the chunk
  assert.match(php, /\$events\[\] = \['k' => !empty\(\$r\['updated'\]\) \? 'upd' : 'ok', 't' => \$title\];/);
  assert.match(php, /\$events\[\] = \['k' => 'fail', 't' => \$title\];/);
  assert.match(php, /\$state\['log'\] = array_slice\(array_merge\(\(array\)\(\$state\['log'\] \?\? \[\]\), \$events\), -40\);/);
  // current profile tracking
  assert.match(php, /\$state\['current_profile'\] = trim\(\(string\)\(\$profile\['name'\]/);
  // StateOut exposes live fields
  assert.match(php, /'current_profile' => \(string\)\(\$st\['current_profile'\] \?\? ''\),/);
  assert.match(php, /'profile_idx' => \(int\)\(\$st\['p'\] \?\? 0\),/);
  assert.match(php, /'elapsed_sec' => \$elapsed,/);
  assert.match(php, /'eta_sec' => \$eta,/);
  assert.match(php, /'log' => array_slice\(\(array\)\(\$st\['log'\] \?\? \[\]\), -25\),/);
  // UI: log box + rich render + faster polling
  assert.ok(php.includes('id="wbLog"'), 'live log box present');
  assert.ok(php.includes('function wooBulkRenderLog('), 'log renderer present');
  assert.ok(php.includes('function wooBulkFmtDur('), 'duration formatter present');
  assert.ok(php.includes("پروفایل '+toFa(Math.min((d.profile_idx||0)+1,d.profiles_total))"), 'profile progress in status line');
  assert.ok(php.includes("wooBulkFmtDur(d.eta_sec)"), 'ETA shown in status line');
  assert.ok(php.includes('},120);'), 'faster 120ms poll loop');
});

test('v10.827 delete-all: guarded chunked deletion (direct + REST batch)', () => {
  assert.match(php, /function wooBulkDeleteStep\(/);
  assert.match(php, /function wooBulkDeleteStateOut\(/);
  // direct mode: first-page query + forced delete
  assert.match(php, /'post_type' => 'product', 'post_status' => 'any',/);
  assert.match(php, /wp_delete_post\(\$id, true\)/);
  // REST mode: batch delete endpoint
  assert.match(php, /wooBulkRestRequest\(\$w, 'POST', 'products\/batch', \['delete' => \$ids\]\)/);
  // ops + ack guard (server-side, not just the UI checkbox)
  for (const op of ['del_start', 'del_step', 'del_status', 'del_stop']) {
    assert.ok(php.includes(`$op === '${op}'`), `op ${op} handled`);
  }
  assert.match(php, /\(string\)\(\$_POST\['ack'\] \?\? ''\) !== '1'/);
  // no-progress abort (no infinite loop when deletes keep failing)
  assert.match(php, /پیشرفتی در حذف دیده نشد/);
  // total estimate in direct mode
  assert.match(php, /wp_count_posts\('product'\)/);
  // UI danger card + ack-gated button + JS flow
  assert.ok(php.includes('id="wbDelBtn"'), 'delete button present');
  assert.ok(php.includes('id="wbDelAck"'), 'ack checkbox present');
  assert.ok(php.includes('حذف یکجای همهٔ محصولات ووکامرس'), 'danger card title');
  assert.ok(php.includes('function wooBulkDelStart()'), 'JS delete start');
  assert.ok(php.includes('function wooBulkDelResumeCheck()'), 'JS delete resume');
  assert.ok(php.includes("wooBulkPost('del_start',{ack:'1',chunk:'100'})"), 'JS sends ack + chunk');
  assert.ok(php.includes("s4WhenAppReady(()=>wooBulkDelResumeCheck(),1400);"), 'delete resume hooked');
});

test('v10.827 pins: version bump + changelogs + deploy safety', () => {
  assert.match(php, /const APP_VERSION = '10\.834';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.834'/);
  assert.ok(php.includes("$add('10.827'"), 'php self-audit has the 10.827 entry');
  assert.ok(php.includes("{v:'10.827'"), 'php UI changelog has the 10.827 entry');
  assert.ok(ui.includes("{v:'10.827'"), 'node UI changelog has the 10.827 entry');
  assert.ok(webconsole.includes("'woo_bulk_delete_state.json'"), 'webconsole excludes delete state');
  // previous bulk features intact
  assert.match(php, /function wooBulkTransferStep\(/);
  assert.match(php, /function wooBulkSyncVariations\(/);
  assert.ok(php.includes('id="wbPublish"'), 'publish tick still present');
  assert.ok(php.includes('id="wbStartBtn"'), 'bulk card still present');
});
