// v10.838 — bulk transfer fast paths (user: «انتقال یکجا با API بسیار
// کند و ضعیف است، من این را نمی‌خوام؛ داخل پنل افزونه یک امکان
// مشابه هست، آن را بازبینی کن»).
//
// Review: the plugin panel had its own older direct sync
// (sync_to_woocommerce / scraper_sync_to_woo: in-process but one
// long request, title dedupe, no variations/gallery/keys), while
// the scraper bulk transfer defaulted to API-first order even
// inside WordPress (2-3 HTTP roundtrips per product standalone).
//
// Fix: wooBulkEffectiveOrder() — inside WP the bulk transfer is
// always direct-first (WC CRUD in-process, no API/HTTP) unless the
// user explicitly chose API-only; standalone API mode sends each
// chunk as ONE POST products/batch (WooCommerce batch endpoint,
// ≤100 items, per-item results) with per-item fallback on 404/405.
// Fresh products skip the GET-existing-variations roundtrip.
// The plugin's legacy sync now dedupes/stamps the stable
// _amphp_product_key meta like the scraper direct upsert.
//
// Live endpoint contract verified during development against a
// local WooCommerce REST mock implementing the documented batch
// semantics: per-index results (product with id on success,
// {code,message,data} without id on error), 100-item limit → 400,
// unknown route → 404 (the fallback trigger). Woo's own sandbox
// has no PHP/WP runtime, so the PHP itself is covered statically
// here (repo convention) + php-parser.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const nodeUi = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const stepBody = () => slice(php,
  'function wooBulkTransferStep(array $state, int $chunk): array {',
  'v10.827: حذف یکجای همهٔ محصولات ووکامرس', 'bulk step');

test('v10.838 effective order: direct-first inside WordPress, api-batch outside', () => {
  assert.ok(php.includes('function wooBulkEffectiveOrder(array $w): array {'), 'helper exists');
  assert.ok(php.includes("if (!function_exists('wooDirectAvailable') || !wooDirectAvailable()) return ['api-batch'];"), 'standalone -> batch');
  assert.ok(php.includes("if ($mode === 'api' && $fb === 'none') return ['api-batch'];"), 'explicit API-only respected');
  assert.ok(php.includes("return $fb === 'none' ? ['direct'] : ['direct', 'api'];"), 'WP -> direct first');
  assert.ok(php.includes("$wEff['sync_mode'] = 'direct';"), 'step forces direct mode in WP');
  assert.ok(php.includes("$order[0] === 'direct'"), 'step branches on effective order');
});

test('v10.838 API mode sends one products/batch request per chunk with per-item mapping', () => {
  const step = stepBody();
  assert.ok(step.includes("wooBulkRestRequest($w, 'POST', 'products/batch', ['create' => $create], 120)"), 'single batch POST per chunk');
  assert.ok(step.includes("!empty($item['id']) && empty($item['code'])"), 'per-item success detection (id present, no error code)');
  assert.ok(step.includes("$recordOk($job, $id, 'api-batch', false)"), 'sent-map stamps api-batch via');
  assert.ok(step.includes("(int)($br['code'] ?? 0) === 404 || (int)($br['code'] ?? 0) === 405"), '404/405 falls back to per-item sends');
  assert.ok(!step.includes('$r = wooUpsertWithMode($w, $wp, null, $key);'), 'old per-product API-first call removed from step');
});

test('v10.838 fresh products skip the GET-variations roundtrip', () => {
  assert.ok(php.includes('function wooBulkSyncVariations(array $w, int $productId, array $varAttrs, array $varRows, bool $brandNew = false): array {'), 'brandNew param');
  assert.ok(php.includes("['ok' => false, 'body' => []] : wooBulkRestRequest($w, 'GET', 'products/' . $productId . '/variations?per_page=100')"), 'GET skipped for brand-new products');
  assert.ok(php.includes('$syncVars($job, $id, true)'), 'batch-created products pass brandNew');
  assert.ok(php.includes('$syncVars($job, $id, empty($r[\'updated\']))'), 'direct-created products pass brandNew');
});

test('v10.838 start + periodic tick record the effective transport', () => {
  const n = php.split("'transport' => implode('+', wooBulkEffectiveOrder($w))").length - 1;
  assert.equal(n, 2, 'start handler and periodic tick both record transport');
  assert.ok(php.includes("یک درخواست batch"), 'card text explains batch mode');
  assert.ok(php.includes('درون وردپرس، بدون HTTP و بدون API'), 'card text explains direct mode');
});

test('v10.838 plugin legacy direct sync aligned on _amphp_product_key', () => {
  assert.ok(plugin.includes("'meta_query'     => array( array( 'key' => '_amphp_product_key', 'value' => (string) $p['key'] ) )"), 'meta-key dedupe before title lookup');
  assert.ok(plugin.includes("update_post_meta( $product_id, '_amphp_product_key', (string) $p['key'] )"), 'key stamped on create/update');
  assert.ok(plugin.includes('کارت «⚡ انتقال یکجا» در تب ارسالِ اسکرپر'), 'panel hint points to the chunked bulk card');
  assert.ok(plugin.includes('function sync_to_woocommerce()'), 'legacy direct sync still present');
});

test('v10.838 bulk core intact (step machine, endpoint, dedupe)', () => {
  assert.ok(php.includes('function wooBulkTransferStep('), 'step machine present');
  assert.ok(php.includes("isset($_GET['woo_bulk_transfer'])"), 'bulk endpoint present');
  assert.ok(php.includes('function wooBulkPeriodicTick('), 'periodic tick present');
  assert.ok(php.includes('wooBulkDirectExistingId'), 'only-new direct-meta dedupe present');
  assert.ok(php.includes("function wooDirectUpsert("), 'direct WC CRUD upsert present');
});

test('v10.838 pins: scraper 10.838, plugin 13.3.55', () => {
  assert.match(php, /const APP_VERSION = '10\.848';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.848'/);
  assert.ok(php.includes("$add('10.848'"), 'php self-audit has the 10.838 entry');
  assert.ok(php.includes("{v:'10.848'"), 'php UI changelog has the 10.838 entry');
  assert.ok(nodeUi.includes("{v:'10.848'"), 'node UI changelog has the 10.838 entry');
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'plugin version var bumped');
});
