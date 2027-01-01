// v10.831 / plugin v13.3.47 — WooCommerce Settings → Payments was empty.
//
// User report: «چرا در بخش پرداخت ها در تنظیمات ووکامرس، چیزی نیست و
// خالی است؟» (sabashopping.ir, plugins at wp-content/plugins/tst/)
//
// Root cause (in amphp/agent.php): the admin-noise suppression
// feature (setting hide_admin_nags, default true) hooked
// dequeue_common_plugin_promo_assets() on admin_enqueue_scripts:999
// for EVERY admin page, and its promo-handle list contained
// 'woocommerce-admin-app' and 'wc-admin-app' — the WooCommerce Admin
// React app bundles that render the WC Settings screens (Payments
// included). Dequeue + deregister removed the settings app entirely,
// leaving the Payments tab blank.
//
// Fix: those two handles are out of the promo list (they are core WC
// Admin, not promos). The rest of the noise suppression (other
// plugins' promo assets/notices) is unchanged.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const pluginDeploy = readFileSync(new URL('../../amphp/deploy/agent.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

// slice out one static method body (from its signature to the next method)
function methodBody(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > 0, `${name} exists`);
  const next = src.indexOf('\n\tpublic static function ', start + 10);
  const next2 = src.indexOf('\n\tprivate static function ', start + 10);
  const end = [next, next2].filter((x) => x > 0).sort((a, b) => a - b)[0];
  return src.slice(start, end);
}

test('v13.3.47 fix: WC Admin app handles are NOT dequeued/deregistered', () => {
  const body = methodBody(plugin, 'dequeue_common_plugin_promo_assets');
  assert.ok(!body.includes("'woocommerce-admin-app'"), 'woocommerce-admin-app not in promo list');
  assert.ok(!body.includes("'wc-admin-app'"), 'wc-admin-app not in promo list');
  // the fix is documented in-code (the handles explained, not silent)
  assert.ok(plugin.includes('v13.3.47:'), 'fix comment present');
  assert.ok(plugin.includes('(از جمله پرداخت‌ها) را رندر می‌کند'), 'comment explains the Payments link');
  // suppression of genuine third-party promo assets still in place
  for (const h of ['elementor-admin-top-bar', 'yoast-seo-premium-promotion', 'freemius']) {
    assert.ok(body.includes(`'${h}'`), `${h} still suppressed`);
  }
  assert.ok(body.includes('wp_dequeue_script'), 'dequeue mechanism intact');
  assert.ok(body.includes('wp_deregister_script'), 'deregister mechanism intact');
});

test('v13.3.47 context: noise suppression is default-on and admin-wide (why it broke)', () => {
  assert.ok(plugin.includes("'hide_admin_nags'             => true,"), 'default on in settings');
  assert.ok(plugin.includes('function is_admin_noise_suppression_enabled()'), 'gate fn');
  assert.ok(
    plugin.includes("add_action( 'admin_enqueue_scripts', array( __CLASS__, 'dequeue_common_plugin_promo_assets' ), 999 )"),
    'hooked on every admin page at 999'
  );
});

test('v13.3.47 pins: plugin version bump + identical deploy copy', () => {
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'panel fallback version');
  assert.equal(pluginDeploy, plugin, 'deploy copy identical');
});

test('v10.831 pins: scraper version bump + changelogs', () => {
  assert.match(php, /const APP_VERSION = '10\.847';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.847'/);
  assert.ok(php.includes("$add('10.847'"), 'php self-audit has the 10.831 entry');
  assert.ok(php.includes("{v:'10.847'"), 'php UI changelog has the 10.831 entry');
  assert.ok(ui.includes("{v:'10.847'"), 'node UI changelog has the 10.831 entry');
});
