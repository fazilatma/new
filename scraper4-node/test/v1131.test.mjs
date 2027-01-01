// v10.826 — variations in the fast bulk transfer + publish (anti-404) tick.
//
// User requests after v10.825:
//  1) «تنوع‌ها هم ارسال شوند» — variations must be transferred too.
//     Bulk step now builds variation rows with the existing
//     wooBuildVariationPayloadRows, sends the parent as type=variable
//     with attributes, defines parent attributes in direct mode
//     (wooDirectUpsert skips attributes by design), and syncs
//     variation rows in batch — via internal REST (rest_do_request,
//     no external HTTP) in plugin mode, wooReq REST otherwise.
//     Variation failures are reported per product, not swallowed.
//  2) Where does the bulk card live — plugin panel or scraper? It is
//     in the scraper UI (scraper4.php, Send tab); in plugin mode that
//     same page is embedded in WordPress, i.e. the plugin panel IS
//     this page. The new tick therefore lives in the same card.
//  3) «آن حالت که باعث ۴۰۴ شدن محصولات می‌شود» as a toggle: the app's
//     Woo default_status defaults to 'draft', and draft products 404
//     on the storefront for visitors. The bulk card gains a
//     default-on «انتشار مستقیم (publish)» tick forcing
//     status=publish for transferred products; off = respect the Woo
//     setting. A hint next to the default-status select explains it.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

test('v10.826 variations: bulk step sends variable products + batch variation sync', () => {
  // helpers exist: internal-REST transport, direct parent attributes, batch sync
  assert.match(php, /function wooBulkRestRequest\(/);
  assert.match(php, /function_exists\('rest_do_request'\)/);
  assert.match(php, /new WP_REST_Request\(/);
  assert.match(php, /function wooBulkDirectParentAttributes\(/);
  assert.match(php, /new WC_Product_Attribute\(\)/);
  assert.match(php, /function wooBulkSyncVariations\(/);
  assert.match(php, /variations\/batch/);
  // step: detects variations with the proven builders, marks parent variable
  assert.match(php, /wooVariationAttributes\(\$p, true\)/);
  assert.match(php, /wooBuildVariationPayloadRows\(\$p, \$parentPriceNum/);
  assert.match(php, /\$wp\['type'\] = 'variable';/);
  assert.match(php, /\$wp\['attributes'\] = \$varAttrs;/);
  // after a successful upsert, variations are synced and failures surfaced
  assert.match(php, /wooBulkSyncVariations\(\$w, \$vid, \(array\)\$job\['varAttrs'\], \(array\)\$job\['varRows'\], \$brandNew\)/);
  assert.match(php, /تنوع‌ها همگام نشد/);
  // old caveat copy is gone; card now says variations are included
  assert.ok(!php.includes('(برای تنوع از «ارسال ووکامرس» معمولی استفاده کنید)'), 'old no-variations caveat removed from the card');
  assert.ok(php.includes('و <b>تنوع‌ها</b> (قیمت و موجودی هر ترکیب) هم منتقل می‌شوند'), 'card copy updated');
});

test('v10.826 publish tick: anti-404 control in the panel (bulk card + settings hint)', () => {
  // backend wiring: state + payload override
  assert.match(php, /'force_publish' => !empty\(\$_POST\['force_publish'\]\),/);
  assert.match(php, /if \(!empty\(\$state\['force_publish'\]\)\) \$wp\['status'\] = 'publish';/);
  // UI tick (default on) + JS param
  assert.ok(php.includes('id="wbPublish"'), 'publish tick present');
  assert.ok(php.includes('انتشار مستقیم (publish)'), 'publish tick label');
  assert.ok(php.includes("force_publish:$('wbPublish').checked?'1':'0'"), 'JS sends force_publish');
  // card copy explains the draft->404 behaviour
  assert.ok(php.includes('وضعیت پیش‌نویس ۴۰۴ می‌دهد'), 'card explains draft 404');
  // settings hint next to the default-status select
  assert.ok(php.includes('id="wcSt"'), 'default-status select still present');
  assert.ok(php.includes('«پیش‌نویس» یعنی محصول در سایت برای بازدیدکننده'), 'wcSt hint present');
  assert.ok(php.includes('۴۰۴</b> می‌دهد (فقط در مدیریت ووکامرس دیده می‌شود)'), 'hint wording present');
});

test('v10.826 pins: version bump + changelogs', () => {
  assert.match(php, /const APP_VERSION = '10\.847';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.847'/);
  assert.ok(php.includes("$add('10.826'"), 'php self-audit has the 10.826 entry');
  assert.ok(php.includes("{v:'10.826'"), 'php UI changelog has the 10.826 entry');
  assert.ok(ui.includes("{v:'10.826'"), 'node UI changelog has the 10.826 entry');
});

test('v10.826 untouched: regular send paths remain intact', () => {
  assert.match(php, /function wooSyncProductVariations\(/);
  assert.match(php, /function wooDirectUpsert\(/);
  assert.match(php, /function wooUpsertWithMode\(/);
  assert.match(php, /products\/\?search=|products\?search=/);
  // bulk endpoint from v10.825 still present
  assert.match(php, /function wooBulkTransferStep\(/);
  assert.ok(php.includes('id="wbStartBtn"'), 'bulk card still present');
});
