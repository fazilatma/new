// v10.833 / plugin v13.3.49 — ZarinPal option missing from the
// customer payment page.
//
// User report: «لینک پرداخت با زرین پال در صفحه پرداخت مشتری نمی آید»
//
// The React storefront renders EVERY entry of the boot-data
// 'gateways' list (verified in the bundle: m.map(...) with only an
// `available === false` disable state) — so a missing ZarinPal option
// means the entry never reached the list. The list was built solely
// from get_available_payment_gateways() at storefront-boot render
// time (empty cart / boot context), where some gateways'
// is_available() returns false (cart/context-dependent checks), even
// though the gateway is enabled and works at native WC checkout.
//
// Fix: the display list is the union of all registered ENABLED
// gateways and the available ones (available=true; final validation
// happens at order submit). Order submit now also resolves the
// gateway from the registered list (not only 'available'), and a
// non-COD gateway that produces no redirect returns a clear error
// instead of a silent "order completed" with no payment. Icon
// extraction also accepts a plain URL from get_icon().
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const pluginDeploy = readFileSync(new URL('../../amphp/deploy/agent.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

// slice out get_active_payment_gateways_list() body
function listBody(src) {
  const start = src.indexOf('public static function get_active_payment_gateways_list()');
  assert.ok(start > 0, 'list builder exists');
  const next = src.indexOf('\n\tpublic static function ajax_get_payment_gateways()', start);
  assert.ok(next > start, 'list builder end found');
  return src.slice(start, next);
}

test('v13.3.49 display list: enabled registered gateways included (boot-context proof)', () => {
  const body = listBody(plugin);
  // union: registered + enabled=yes, merged with available extras
  assert.ok(body.includes("$gw_enabled = isset( $gw->enabled ) && 'yes' === $gw->enabled;"), 'enabled check');
  assert.ok(body.includes('if ( $gw_enabled || isset( $available[ $gid ] ) )'), 'enabled OR available included');
  assert.ok(body.includes('(array) WC()->payment_gateways()->payment_gateways()'), 'registered registry read');
  // available flags are computed defensively (a throwing gateway must not empty the list)
  assert.ok(body.includes('catch ( \\Throwable $e2 )'), 'available fetch is failure-isolated');
  // entries are selectable in the React list (available !== false)
  assert.ok(body.includes("'available'    => true,"), 'entries marked available');
  // old behavior (available-only, fallback when empty) is gone
  assert.ok(!body.includes('if ( empty( $gateways ) && method_exists'), 'available-only gate removed');
  // boot data still carries the list to the storefront
  assert.ok(plugin.includes("'gateways' => $gateways,"), 'boot data carries gateways');
});

test('v13.3.49 icon extraction accepts plain-URL get_icon() returns', () => {
  const body = listBody(plugin);
  assert.ok(body.includes("preg_match( '~^(https?:)?//~', $raw_icon )"), 'plain URL icon accepted');
  assert.ok(body.includes("strpos( $raw_icon, '/' ) === 0"), 'root-relative icon accepted');
});

test('v13.3.49 submit: gateway resolved from registered list; no-redirect errors clearly', () => {
  // registered fallback at submit time
  assert.ok(plugin.includes('$registered_gws = (array) WC()->payment_gateways()->payment_gateways();'), 'registered lookup at submit');
  assert.ok(plugin.includes('if ( isset( $registered_gws[ $payment_method ] ) )'), 'registered id match');
  // non-COD gateway without redirect -> explicit error, not silent success
  assert.ok(
    plugin.includes("if ( $pay_url === '' && ! in_array( $payment_method, array( 'cod', 'cheque', 'bacs' ), true ) )"),
    'no-redirect guard for online gateways'
  );
  assert.ok(plugin.includes('درگاه پرداخت انتخاب‌شده در دسترس نیست'), 'clear Persian error');
  // COD/cheque/bacs remain payment-free paths
  assert.ok(plugin.includes("$is_cod = ( $payment_method === 'cod' || $payment_method === 'cheque' || $payment_method === 'bacs' );"), 'offline methods untouched');
});

test('v13.3.49 pins: plugin version bump + identical deploy copy', () => {
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'panel fallback version');
  assert.equal(pluginDeploy, plugin, 'deploy copy identical');
});

test('v10.833 pins: scraper version bump + changelogs', () => {
  assert.match(php, /const APP_VERSION = '10\.845';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.845'/);
  assert.ok(php.includes("$add('10.845'"), 'php self-audit has the 10.833 entry');
  assert.ok(php.includes("{v:'10.845'"), 'php UI changelog has the 10.833 entry');
  assert.ok(ui.includes("{v:'10.845'"), 'node UI changelog has the 10.833 entry');
});
