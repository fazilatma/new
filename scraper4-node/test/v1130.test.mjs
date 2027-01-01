// v10.825 — fast bulk transfer of stored profile products to WooCommerce.
//
// User request: in the PHP edition, in plugin mode (inside WordPress),
// transfer ALL stored profile products to WooCommerce products in one
// go — fast. The existing Woo queue consumer always does a REST
// title-search per product (even inside WordPress), which is the slow
// path; the direct WC CRUD path (wooDirectUpsert via
// wooUpsertWithMode) existed but was not used for bulk stored-product
// transfer.
//
// Added: ?woo_bulk_transfer=1 (op=start|step|status|stop) iterating
// stored products server-side in chunks with a persisted cursor
// (woo_bulk_state.json), a sent-map (woo_bulk_sent.json) + plugin-mode
// _amphp_product_key meta check for "only new", gallery images via
// productImageList, canonical payload via matrixFixBuildWooPayload.
// UI: «⚡ شروع انتقال یکجا» card in Send → WooCommerce with resume on
// load. WebConsole deploy excludes cover the new state files.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
const webconsole = readFileSync(new URL('../../webconsole.php', import.meta.url), 'utf8');

test('v10.825 bulk transfer: backend endpoint + chunked state machine', () => {
  // state files + constants
  assert.match(php, /const WOO_BULK_STATE_FILE\s*=\s*__DIR__ \. '\/woo_bulk_state\.json'/);
  assert.match(php, /const WOO_BULK_SENT_FILE\s*=\s*__DIR__ \. '\/woo_bulk_sent\.json'/);
  assert.match(php, /const WOO_BULK_LOCK_FILE\s*=/);
  // endpoint + ops
  assert.match(php, /isset\(\$_GET\['woo_bulk_transfer'\]\)/);
  for (const op of ["'start'", "'step'", "'status'", "'stop'"]) {
    assert.ok(php.includes(`$op === ${op}`) || php.includes(`$op !== ${op}`), `op ${op} handled`);
  }
  // core step function reuses the proven payload builders / upsert
  assert.match(php, /function wooBulkTransferStep\(/);
  assert.match(php, /matrixFixBuildWooPayload\(\$p, \$profile, \$cn\)/);
  assert.match(php, /wooUpsertWithMode\(\$w, \$wp, null, \$key\)/);
  assert.match(php, /productImageList\(\$p\)/);
  assert.match(php, /function wooBulkDirectExistingId\(/);
  assert.match(php, /_amphp_product_key/);
  // plugin-mode availability is checked up front (direct OR rest keys)
  assert.match(php, /wooDirectAvailable\(\)/);
  assert.match(php, /plugin_mode/);
  // chunk cursor persists and resumes; stop flag honored
  assert.match(php, /\$state\['p'\]/);
  assert.match(php, /'cancelled' => !empty\(\$st\['cancelled'\]\)/);
  // flock guard against concurrent chunks
  assert.match(php, /LOCK_EX \| LOCK_NB/);
});

test('v10.825 bulk transfer: Send-tab UI card + chunk loop JS', () => {
  assert.ok(php.includes('id="wbStartBtn"'), 'start button present');
  assert.ok(php.includes('onclick="wooBulkStart()"'), 'start wired');
  assert.ok(php.includes('id="wbAllProfiles"'), 'all-profiles scope toggle');
  assert.ok(php.includes('id="wbImages"'), 'images toggle');
  assert.ok(php.includes('id="wbOnlyNew"'), 'only-new toggle');
  assert.ok(php.includes('function wooBulkStart()'), 'JS start fn');
  assert.ok(php.includes('function wooBulkLoop()'), 'JS chunk loop');
  assert.ok(php.includes('function wooBulkResumeCheck()'), 'JS resume-on-load');
  assert.ok(php.includes("fetch('?woo_bulk_transfer=1'"), 'JS calls the endpoint');
  assert.ok(php.includes("s4WhenAppReady(()=>wooBulkResumeCheck(),1200);"), 'resume hooked into app-ready');
  // the fast path is honest about variations staying on the regular send
  assert.ok(php.includes('تنوع‌ها') && php.includes('wbMode'), 'variation caveat shown in UI copy');
});

test('v10.825 bulk transfer: deploy safety + version/changelog pins', () => {
  for (const f of ['woo_bulk_state.json', 'woo_bulk_sent.json', 'woo_bulk_state.lock']) {
    assert.ok(webconsole.includes(`'${f}'`), `webconsole excludes ${f}`);
  }
  assert.match(php, /const APP_VERSION = '10\.830';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.830'/);
  assert.ok(php.includes("$add('10.825'"), 'php self-audit has the 10.825 entry');
  assert.ok(php.includes("{v:'10.825'"), 'php UI changelog has the 10.825 entry');
  assert.ok(ui.includes("{v:'10.825'"), 'node UI changelog has the 10.825 entry');
});

test('v10.825 bulk transfer: previous queue consumer untouched (REST search path intact)', () => {
  // the regular queue send still exists with its search-based dedupe;
  // the new endpoint is additive, not a replacement
  assert.match(php, /products\?search=/);
  assert.match(php, /function wooDirectUpsert\(/);
  assert.match(php, /function wooUpsertWithMode\(/);
  // matrix single-send chain reused by the bulk payload builder is intact
  assert.match(php, /function matrixFixBuildWooPayload\(/);
  assert.match(php, /function matrixFixSendWoo\(/);
});
