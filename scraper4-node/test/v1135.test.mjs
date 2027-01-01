// v10.830 — WordPress plugin agent.php (Scraper & Auto Shop Pro).
//
// User correction: «منظورم افزونه وردپرس است نه جایی داخل اسکرپر» — the
// delete-all button and the written plugin version belong in the WP
// plugin itself. The plugin already lives at amphp/agent.php in
// branch arena/5492d2fa-new (imported here, deploy copy kept identical
// at amphp/deploy/agent.php). Verified state of that plugin:
//
//   * the chunked delete-all flow ALREADY existed on the
//     «مدیریت سبک محصولات ووکامرس» page (amphp-wc-cleanup): phrase
//     confirmation «حذف همه», nonce + manage_options/delete_products,
//     batched AJAX trash of products + variations, stoppable;
//   * but the MAIN plugin panel (render_admin_settings_page) had no
//     delete-all button, and its hero badge carried a stale hardcoded
//     «v13.3.32» while the plugin header said 13.3.45.
//
// v13.3.46 (this change): header Version bumped; the panel reads the
// version live from the file header (get_file_data) and WRITES
// «نسخهٔ افزونه v…» in the hero badge and the delete card; a red
// danger card with the «حذف همهٔ محصولات ووکامرس» button now sits on
// the main panel and links to the existing cleanup page (single
// implementation of the destructive flow, no duplication).
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const pluginDeploy = readFileSync(new URL('../../amphp/deploy/agent.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

test('v10.830 WP plugin agent.php: header version + identical deploy copy', () => {
  assert.match(plugin, /Plugin Name: Scraper & Auto Shop Pro/);
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("if ( ! defined( 'ABSPATH' ) )"), 'ABSPATH guard');
  assert.ok(plugin.includes('class Scraper_Auto_Shop_Plugin'), 'main plugin class');
  assert.equal(pluginDeploy, plugin, 'amphp/deploy/agent.php identical to amphp/agent.php');
});

test('v10.830 plugin version is WRITTEN in the main WP panel (live, not stale)', () => {
  // read live from this file's header, fallback pinned to current version
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'fallback version pinned');
  assert.ok(plugin.includes("get_file_data( __FILE__, array( 'Version' => 'Version' ), 'plugin' )"), 'live header read');
  // hero badge writes it (the old hardcoded v13.3.32 badge is gone)
  assert.ok(plugin.includes('نسخهٔ افزونه v<?php echo esc_html( $amphp_plugin_version ); ?>'), 'hero badge writes version');
  assert.ok(!plugin.includes('پنل فروشگاه · v13.3.32'), 'stale hardcoded badge removed');
  // and the delete card writes it too
  assert.ok(plugin.includes('نسخهٔ افزونه: <b dir="ltr">v<?php echo esc_html( $amphp_plugin_version ); ?></b>'), 'card writes version');
});

test('v10.830 delete-all button on the MAIN plugin panel', () => {
  // danger card lives in render_admin_settings_page, before the
  // GitHub-update card, and its button opens the cleanup page
  const mainAt = plugin.indexOf('public static function render_admin_settings_page()');
  const cardAt = plugin.indexOf('حذف همهٔ محصولات ووکامرس', mainAt);
  const updateAt = plugin.indexOf('id="amphp-github-update"', mainAt);
  assert.ok(mainAt > 0 && cardAt > mainAt && updateAt > cardAt, 'card is on the main panel');
  assert.ok(plugin.includes("admin_url( 'admin.php?page=amphp-wc-cleanup' )"), 'button links to cleanup page');
  assert.ok(plugin.includes('سفارش‌ها، مشتری‌ها، پروفایل‌ها و فایل‌های رسانه دست نمی‌خورند'), 'scope note intact');
  // card is AFTER the hero (version badge) in the same renderer
  const heroAt = plugin.indexOf('amphp-hero-badge', mainAt);
  assert.ok(heroAt > mainAt && heroAt < cardAt, 'card follows the hero');
});

test('v10.830 existing chunked trash-all flow intact (single implementation)', () => {
  // submenu + page
  assert.ok(plugin.includes("'amphp-wc-cleanup'"), 'cleanup slug');
  assert.ok(plugin.includes('function render_wc_cleanup_page()') || plugin.includes('render_wc_cleanup_page()'), 'cleanup page renderer');
  // phrase confirmation + nonce/capability-gated AJAX batch flow
  assert.ok(plugin.includes("$confirm !== 'حذف همه'"), 'phrase confirmation required server-side');
  assert.ok(plugin.includes("check_ajax_referer( 'amphp_wc_cleanup', 'nonce' )"), 'nonce verified');
  assert.ok(plugin.includes("current_user_can( 'delete_products' )"), 'delete_products capability');
  assert.ok(plugin.includes("'amphp_wc_cleanup_start'") || plugin.includes('amphp_wc_cleanup_start'), 'cleanup start ajax');
  assert.ok(plugin.includes('amphp_wc_cleanup_batch'), 'cleanup batch ajax');
  // trash semantics (recoverable), not permanent force-delete
  assert.ok(plugin.includes('wp_trash_post'), 'moves to trash (recoverable)');
});

test('v10.830 pins: scraper version bump + changelogs', () => {
  assert.match(php, /const APP_VERSION = '10\.853';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.853'/);
  assert.ok(php.includes("$add('10.853'"), 'php self-audit has the 10.830 entry');
  assert.ok(php.includes("{v:'10.853'"), 'php UI changelog has the 10.830 entry');
  assert.ok(ui.includes("{v:'10.853'"), 'node UI changelog has the 10.830 entry');
  assert.ok(php.includes('amphp/agent.php'), 'scraper changelog references the WP plugin file');
});
