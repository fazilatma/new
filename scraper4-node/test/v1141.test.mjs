// v10.836 / plugin v13.3.55 — WP-Cron also pings admin-added cron
// addresses, right after the default scraper4.php?cron_run=1 one.
//
// User request: «در داخل افزونه وردپرس از کران جاب وردپرس برای ارسال
// دستور کران جاب به آدرس پیش فرض
// https://sabashopping.ir/wp-content/plugins/tst/scraper4.php?cron_run=1
// و آدرس های قابل افزودن دیگر استفاده کن»
//
// The default address already existed (plugins_url-derived, so the
// site's real plugin folder - e.g. `tst` - is used automatically).
// This adds the missing piece: an admin-editable extra-URL list in
// the existing WP-Cron panel card. Every scheduled/manual run pings
// the default address first, then each extra address, and records
// per-URL results (panel last-run summary + Run-Now response).
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const pluginDeploy = readFileSync(new URL('../../amphp/deploy/agent.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const helperBody = () => slice(plugin,
  'public static function cron_ping_extra_urls(',
  'public static function execute_scraper_cron_job()', 'helper');
const executeBody = () => slice(plugin,
  'public static function execute_scraper_cron_job()',
  'public static function process_pending_chat_alerts()', 'execute');
const statusBody = () => slice(plugin,
  'public static function get_wpcron_status_info(',
  'public static function is_admin_noise_suppression_enabled()', 'status');
const ajaxNowBody = () => slice(plugin,
  'public static function ajax_run_wpcron_now()',
  'public static function get_wpcron_status_info(', 'ajax-now');

test('v13.3.55 extra URL list: http/https only, deduped, default excluded, capped at 20', () => {
  const body = helperBody();
  assert.ok(body.includes("preg_split( '/[\\r\\n]+/', $raw )"), 'one URL per line');
  assert.ok(body.includes('parse_url( $url )'), 'URL parsed before acceptance');
  assert.ok(body.includes("array( 'http', 'https' )"), 'http/https schemes only');
  assert.ok(body.includes("esc_url_raw( $url, array( 'http', 'https' ) )"), 'raw URL sanitized');
  assert.ok(body.includes('isset( $seen[ $key ] )'), 'duplicates skipped');
  assert.ok(body.includes('count( $out ) >= 20'), 'capped at 20 addresses');
  assert.ok(body.includes('$default => true'), 'default address pre-seeded as excluded');
});

test('v13.3.55 every cron run pings default address first, then the extras', () => {
  const body = executeBody();
  assert.ok(body.includes("plugins_url( 'scraper4.php?cron_run=1', __FILE__ )"), 'default URL from real plugin path');
  assert.ok(plugin.includes("add_action( 'scraper_auto_shop_cron_sync', array( __CLASS__, 'execute_scraper_cron_job' ) )"), 'WP-Cron hook registered');
  const di = body.indexOf('$scraper_cron_url = plugins_url(');
  const xi = body.indexOf('foreach ( self::cron_ping_extra_urls() as $extra_url )');
  assert.ok(di > 0 && xi > di, 'extras pinged after the default address');
  assert.ok(body.includes('microtime( true ) - $t0 > 240'), 'total extra time capped');
  assert.ok(body.includes("'extra_results' => $extra_results"), 'per-URL results recorded');
  assert.ok(body.includes("'extra_count'"), 'extra count recorded');
});

test('v13.3.55 extra URLs persist through main save and autosave', () => {
  assert.match(plugin, /'wp_cron_extra_urls'\s*=> sanitize_textarea_field\( \$_POST\['wp_cron_extra_urls'\]/);
  assert.ok(plugin.includes("'checkout_success_msg', 'wp_cron_interval', 'wp_cron_extra_urls',"), 'autosave map includes the key');
  assert.ok(plugin.includes("'checkout_success_msg', 'wp_cron_extra_urls' ), true )"), 'autosave sanitizes it as textarea');
  assert.ok(plugin.includes("'wp_cron_extra_urls' => '',") || plugin.includes("'wp_cron_extra_urls'          => '',"), 'default setting registered');
});

test('v13.3.55 panel card shows default URL, extra textarea and last-run extra summary', () => {
  assert.ok(plugin.includes('آدرس پیش‌فرض کرون:'), 'default URL row');
  assert.ok(plugin.includes("$wpcron_info['default_url']"), 'default URL rendered');
  assert.ok(plugin.includes('name="wp_cron_extra_urls"'), 'extra URLs textarea');
  assert.ok(plugin.includes("esc_textarea( $opts['wp_cron_extra_urls']"), 'saved value rendered');
  assert.ok(plugin.includes('آدرس اضافه:'), 'last-run extra summary line');
  const status = statusBody();
  assert.match(status, /'default_url'\s*=> plugins_url\( 'scraper4\.php\?cron_run=1', __FILE__ \)/);
  assert.ok(status.includes("'extra_urls'      => self::cron_ping_extra_urls( $settings )"), 'parsed extras exposed');
  const ajax = ajaxNowBody();
  assert.ok(ajax.includes("'extra_count' => isset( $res['extra_count'] )"), 'Run-Now response carries extra summary');
});

test('v13.3.55 pins: plugin version bump + identical deploy copy', () => {
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'panel fallback version');
  assert.equal(pluginDeploy, plugin, 'deploy copy identical');
});

test('v10.836 pins: scraper version bump + changelogs', () => {
  assert.match(php, /const APP_VERSION = '10\.842';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.842'/);
  assert.ok(php.includes("$add('10.842'"), 'php self-audit has the 10.836 entry');
  assert.ok(php.includes("{v:'10.842'"), 'php UI changelog has the 10.836 entry');
  assert.ok(ui.includes("{v:'10.842'"), 'node UI changelog has the 10.836 entry');
});
