// v10.829 — delete-all-WooCommerce-products button IN the plugin panel
// + the plugin version written in the panel.
//
// User request: «یک دکمه حذف همه محصولات ووکامرس را به پنل افزونه اضافه
// کن، اگر چنین امکانی قبلا وجود نداشته، همچنین نسخه افزونه را هم بنویس»
//
// The delete-all capability itself shipped in v10.827 (bulk card in
// Send → WooCommerce, ops del_start/del_step/del_status/del_stop on
// ?woo_bulk_transfer=1, ack-gated, direct-mode fast path). v10.829 puts
// the same operation directly in the plugin panel (top of the settings
// panel) with its own wpDel* controls, rendering mirrored from the
// canonical wooBulkDelRender, and writes «نسخهٔ افزونه» explicitly in
// the page header, the settings-panel head and the card itself.
//
// v10.842 (user: «این باکس حذف همهٔ محصولات ووکامرس را از منوی همبرگری
// اسکریپر حذف کن»): the wpDel box + its JS were removed from the
// settings (hamburger ☰) panel. The Send-tab wbDel card and the
// del_* server endpoints remain; the asserts below now pin the
// removal instead of the card.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

test('v10.842 plugin panel: delete-all box removed from the settings (hamburger) panel', () => {
  assert.ok(!php.includes('id="wpDelBtn"'), 'panel delete button gone');
  assert.ok(!php.includes('id="wpDelAck"'), 'panel ack checkbox gone');
  assert.ok(!php.includes('id="wpDelStopBtn"'), 'panel stop button gone');
  assert.ok(!php.includes('onclick="wpDelStart()"'), 'no wpDelStart wiring left');
  assert.ok(!php.includes('onchange="wpDelAckToggle()"'), 'no ack wiring left');
  // settings panel itself intact; phpRuntime section follows the panel body head
  const bodyAt = php.indexOf('<div class="settings-panel-body" style="padding:0">');
  const runtimeAt = php.indexOf('id="phpRuntimeSmenu"', bodyAt);
  assert.ok(bodyAt > 0 && runtimeAt > bodyAt, 'settings panel + phpRuntime section intact');
  assert.equal(php.indexOf('id="wpDelBtn"', bodyAt), -1, 'no wpDel card anywhere in the panel');
});

test('v10.842 wpDel JS removed; Send-tab wbDel card + del_* endpoint intact', () => {
  assert.ok(!/function wpDelStart\(\)/.test(php), 'wpDelStart gone');
  assert.ok(!/function wpDelLoop\(\)/.test(php), 'wpDelLoop gone');
  assert.ok(!/function wpDelStop\(\)/.test(php), 'wpDelStop gone');
  assert.ok(!/function wpDelAckToggle\(\)/.test(php), 'wpDelAckToggle gone');
  assert.ok(!/function wpDelMirror\(d\)/.test(php), 'wpDelMirror gone');
  assert.ok(!php.includes('wpDelMirror(d);'), 'mirror hook call gone');
  // remaining delete-all surface: bulk-card (wbDel) + server endpoints
  assert.ok(php.includes('id="wbDelBtn"'), 'Send-tab delete button remains');
  assert.ok(php.includes("wooBulkPost('del_start',{ack:'1',chunk:'100'})"), 'wbDel start posts del_start with ack');
  assert.match(php, /function wooBulkDelStart\(\)/);
  assert.match(php, /function wooBulkDelRender\(/);
  assert.match(php, /function wooBulkDeleteStep\(/);
});

test('v10.829 plugin version is written in the panel', () => {
  // page header: explicit label next to the version pill
  assert.ok(php.includes('>نسخهٔ افزونه:</span> <span class="app-ver" id="appVer"'), 'header version label');
  assert.match(php, /title="نسخهٔ افزونه — برای بررسی به‌روزرسانی کلیک کنید"/);
  // settings-panel head carries the written version
  assert.ok(php.includes('>نسخهٔ افزونه v<?=APP_VERSION?></span>'), 'panel-head written version');
  // and inside the delete card itself
  assert.ok(!php.includes('نسخهٔ افزونه: <b style="color:#67e8f9" dir="ltr">v<?=APP_VERSION?></b>'), 'card version line removed with the box');
});

test('v10.829 pins: version bump + changelogs + earlier bulk features intact', () => {
  assert.match(php, /const APP_VERSION = '10\.850';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.850'/);
  assert.ok(php.includes("$add('10.850'"), 'php self-audit has the 10.829 entry');
  assert.ok(php.includes("{v:'10.850'"), 'php UI changelog has the 10.829 entry');
  assert.ok(ui.includes("{v:'10.850'"), 'node UI changelog has the 10.829 entry');
  // v10.827 delete-all in the bulk card + v10.828 periodic transfer intact
  assert.ok(php.includes('id="wbDelBtn"'), 'bulk-card delete-all still present');
  assert.match(php, /function wooBulkDeleteStep\(/);
  assert.match(php, /function wooBulkDelRender\(/);
  assert.ok(php.includes('id="wbPeriodic"'), 'periodic tick still present');
  assert.match(php, /function wooBulkPeriodicTick\(/);
});
