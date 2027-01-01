// v10.842 — the «حذف همهٔ محصولات ووکامرس» box removed from the
// scraper hamburger (☰) settings panel.
//
// User: «این باکس حذف همهٔ محصولات ووکامرس را از منوی همبرگری
// اسکریپر حذف کن».
//
// The box (v10.829, wpDel* controls) sat at the very top of the
// settings panel opened by the ☰ button — a destructive delete-all
// one misclick away. It is gone now (HTML card + wpDel JS family +
// the mirror hook in the shared renderer).
//
// Two delete-all surfaces REMAIN, and this test pins both:
// 1. The Send-tab bulk-transfer card (wbDel*) — sends del_start/
//    del_step/del_stop to ?woo_bulk_transfer=1 (ack-gated).
// 2. The plugin panel server-side trash-all job (v13.3.55,
//    amphp-wc-cleanup) — independent of the scraper UI.
//
// Also pins: the DOM contract of the remaining surfaces is intact
// (all their element ids present), the shared server-side del
// endpoints still exist, and the «نسخهٔ افزونه» written version in
// the settings-panel head survives (only the card-internal copy
// went with the box).
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

// --- the hamburger/settings-panel box is gone -----------------------

test('v10.842 the settings (hamburger) panel no longer carries the delete-all box', () => {
  assert.ok(!php.includes('id="wpDelBtn"'), 'panel delete button gone');
  assert.ok(!php.includes('id="wpDelAck"'), 'panel ack checkbox gone');
  assert.ok(!php.includes('id="wpDelStopBtn"'), 'panel stop button gone');
  assert.ok(!php.includes('onclick="wpDelStart()"'), 'no wpDelStart wiring in HTML');
  assert.ok(!php.includes('onchange="wpDelAckToggle()"'), 'no ack wiring in HTML');
  // the panel itself survives, with its first section intact
  const panelAt = php.indexOf('id="settingsPanel"');
  const bodyAt = php.indexOf('<div class="settings-panel-body" style="padding:0">', panelAt);
  const runtimeAt = php.indexOf('id="phpRuntimeSmenu"', bodyAt);
  assert.ok(panelAt > 0 && bodyAt > panelAt && runtimeAt > bodyAt, 'settings panel + sections intact');
  assert.equal(php.slice(bodyAt, runtimeAt).indexOf('wpDel'), -1, 'no wpDel remnant in the panel body head');
  // written plugin version in the panel head survives the removal
  assert.ok(php.includes('>نسخهٔ افزونه v<?=APP_VERSION?></span>'), 'panel-head written version kept');
});

test('v10.842 wpDel JS family and the render mirror hook are removed', () => {
  assert.ok(!/function wpDelStart\(\)/.test(php), 'wpDelStart gone');
  assert.ok(!/function wpDelLoop\(\)/.test(php), 'wpDelLoop gone');
  assert.ok(!/function wpDelStop\(\)/.test(php), 'wpDelStop gone');
  assert.ok(!/function wpDelAckToggle\(\)/.test(php), 'wpDelAckToggle gone');
  assert.ok(!/function wpDelMirror\(d\)/.test(php), 'wpDelMirror gone');
  // exactly the Send-tab card's own posts remain (start/step/stop/status):
  // the panel's duplicate del_start/del_step/del_stop posts went with the box
  const delPosts = php.match(/wooBulkPost\('del_(start|step|stop|status)'/g) ?? [];
  assert.equal(delPosts.length, 4, 'only the Send-tab wbDel posts remain (start/step/stop/status)');
  // no live wpDel handler call remains (only removal comments mention it)
  assert.ok(!php.includes('wpDelStart('), 'no wpDelStart call left');
  assert.ok(!php.includes('wpDelLoop('), 'no wpDelLoop call left');
  assert.ok(!php.includes('wpDelStop('), 'no wpDelStop call left');
});

// --- the remaining delete-all surfaces still work -------------------

test('v10.842 Send-tab bulk-card delete-all (wbDel*) untouched', () => {
  assert.ok(php.includes('id="wbDelBtn"'), 'bulk-card delete button present');
  assert.ok(php.includes('id="wbDelAck"'), 'bulk-card ack present');
  assert.match(php, /function wooBulkDelStart\(\)/, 'wbDel start JS');
  assert.match(php, /function wooBulkDelRender\(d\)/, 'shared renderer serves the bulk card');
  assert.ok(php.includes("wooBulkPost('del_start',{ack:'1',chunk:'100'})"), 'bulk card posts del_start');
  assert.match(php, /function wooBulkDeleteStep\(/, 'server delete engine');
  for (const op of ['del_status', 'del_step', 'del_stop', 'del_start']) {
    assert.ok(php.includes(`'${op}'`), `del endpoint ${op} still routed`);
  }
});

test('v10.842 plugin panel server-side trash-all (amphp-wc-cleanup) untouched', () => {
  assert.ok(plugin.includes('private static function wc_cleanup_process('), 'server engine present');
  assert.ok(plugin.includes('public static function cron_wc_cleanup_tick('), 'cron continuation present');
  assert.ok(plugin.includes("update_option( 'amphp_wc_cleanup_report'"), 'report option present');
  assert.ok(plugin.includes('function render_wc_cleanup_page('), 'cleanup page renderer present');
});

// --- pins ---------------------------------------------------------

test('v10.842 pins: scraper 10.842, plugin still 13.3.55', () => {
  assert.match(php, /const APP_VERSION = '10\.846';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.846'/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'plugin version unchanged');
});
