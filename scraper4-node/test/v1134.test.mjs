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
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

test('v10.829 plugin panel: delete-all card at the top of the settings panel', () => {
  assert.ok(php.includes('id="wpDelBtn"'), 'panel delete button');
  assert.ok(php.includes('id="wpDelAck"'), 'panel ack checkbox');
  assert.ok(php.includes('id="wpDelStopBtn"'), 'panel stop button');
  assert.ok(php.includes('onclick="wpDelStart()"'), 'button wired to wpDelStart');
  assert.ok(php.includes('onchange="wpDelAckToggle()"'), 'ack gates the button');
  // card sits at the very top of the settings-panel body (before phpRuntime)
  const bodyAt = php.indexOf('<div class="settings-panel-body" style="padding:0">');
  const cardAt = php.indexOf('id="wpDelBtn"', bodyAt);
  const runtimeAt = php.indexOf('id="phpRuntimeSmenu"', bodyAt);
  assert.ok(bodyAt > 0 && cardAt > bodyAt && runtimeAt > cardAt, 'card is first in the panel body');
  // destructive warning copy
  assert.ok(php.includes('حذف همهٔ محصولات ووکامرس'), 'card title');
  assert.ok(php.includes('برگشت‌پذیر نیست'), 'irreversible warning');
  assert.ok(php.includes('سفارش‌ها و مشتری‌ها دست نمی‌خورند'), 'orders/customers untouched note');
});

test('v10.829 panel delete reuses the v10.827 endpoint (no second backend)', () => {
  assert.ok(php.includes("wooBulkPost('del_start',{ack:'1',chunk:'100'})"), 'panel start posts del_start with ack');
  assert.ok(php.includes("wooBulkPost('del_step',{chunk:'100'})"), 'panel loop posts del_step');
  assert.ok(php.includes("wooBulkPost('del_stop',{})"), 'panel stop posts del_stop');
  assert.match(php, /function wpDelStart\(\)/);
  assert.match(php, /function wpDelLoop\(\)/);
  assert.match(php, /function wpDelStop\(\)/);
  assert.match(php, /function wpDelAckToggle\(\)/);
  // live progress + busy-retry in the panel loop
  assert.ok(php.includes("$('wpDelPB').style.width="), 'panel progress bar driven');
  assert.ok(php.includes('if(d&&!d.done&&(d.ok!==false||d.busy))wpDelLoop();'), 'busy-safe panel loop');
  // the canonical bulk-card render mirrors into the panel card, so a
  // delete started from either place (or resumed on reload) shows live
  // progress in both.
  assert.ok(php.includes("if(typeof wpDelMirror==='function')wpDelMirror(d);"), 'render mirror hook');
  assert.match(php, /function wpDelMirror\(d\)\{/);
});

test('v10.829 plugin version is written in the panel', () => {
  // page header: explicit label next to the version pill
  assert.ok(php.includes('>نسخهٔ افزونه:</span> <span class="app-ver" id="appVer"'), 'header version label');
  assert.match(php, /title="نسخهٔ افزونه — برای بررسی به‌روزرسانی کلیک کنید"/);
  // settings-panel head carries the written version
  assert.ok(php.includes('>نسخهٔ افزونه v<?=APP_VERSION?></span>'), 'panel-head written version');
  // and inside the delete card itself
  assert.ok(php.includes('نسخهٔ افزونه: <b style="color:#67e8f9" dir="ltr">v<?=APP_VERSION?></b>'), 'card version line');
});

test('v10.829 pins: version bump + changelogs + earlier bulk features intact', () => {
  assert.match(php, /const APP_VERSION = '10\.833';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.833'/);
  assert.ok(php.includes("$add('10.833'"), 'php self-audit has the 10.829 entry');
  assert.ok(php.includes("{v:'10.833'"), 'php UI changelog has the 10.829 entry');
  assert.ok(ui.includes("{v:'10.833'"), 'node UI changelog has the 10.829 entry');
  // v10.827 delete-all in the bulk card + v10.828 periodic transfer intact
  assert.ok(php.includes('id="wbDelBtn"'), 'bulk-card delete-all still present');
  assert.match(php, /function wooBulkDeleteStep\(/);
  assert.match(php, /function wooBulkDelRender\(/);
  assert.ok(php.includes('id="wbPeriodic"'), 'periodic tick still present');
  assert.match(php, /function wooBulkPeriodicTick\(/);
});
