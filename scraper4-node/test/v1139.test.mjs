// v10.834 / plugin v13.3.50 — WooCommerce (native template) product-page
// visits announced clearly, like a React storefront product view.
//
// User report: visiting a native WooCommerce product page
// (e.g. /product/<slug>/) produced a vague «بازدید از سایت — صفحه محصول»
// notice with no product identity. The request: announce it like the
// React storefront does, but say the visit came from the WooCommerce
// product page.
//
// Fix: print_native_visit_tracker() reads the product server-side on
// is_product() pages (id/title/price/permalink) and beacons it with
// visit_source=woo_native. The site_visit notice then shows
// 📦 کالا / 💰 قیمت / 🔗 لینک محصول ووکامرس under a
// «بازدید از صفحه محصول ووکامرس» header with page label
// «صفحه محصول ووکامرس», keeping the device details. Title/price/link
// are re-read from WooCommerce by id in visitor_notice_details() and
// the client-sent link is host-validated with its query stripped.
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

const trackerBody = () => slice(plugin,
  'public static function print_native_visit_tracker()',
  'public static function maybe_send_analytics_messenger_notification', 'tracker');
const detailsBody = () => slice(plugin,
  'public static function visitor_notice_details(',
  'public static function visitor_notice_allowed', 'details');
const noticeBody = () => slice(plugin,
  'public static function maybe_send_analytics_messenger_notification',
  'public static function ajax_track_analytics_event', 'notice');
const ajaxBody = () => slice(plugin,
  'public static function ajax_track_analytics_event()',
  'public static function ajax_reset_analytics', 'ajax');
const recordBody = () => slice(plugin,
  'public static function record_analytics_event(',
  'public static function visitor_notice_details(', 'record');

test('v13.3.50 native tracker reads the WooCommerce product server-side and beacons woo_native', () => {
  const body = trackerBody();
  // server-side product detection on native WooCommerce product pages
  assert.ok(body.includes("function_exists( 'is_product' ) && is_product()"), 'is_product gate');
  assert.ok(body.includes('wc_get_product( $oid )'), 'product loaded by queried id');
  assert.ok(body.includes('get_queried_object_id()'), 'queried object id');
  assert.ok(body.includes('$product->get_name()'), 'title read');
  assert.ok(body.includes('$product->get_price()'), 'price read');
  assert.ok(body.includes('$product->get_permalink()'), 'link read');
  assert.ok(body.includes('wp_json_encode( $native_product'), 'product JSON to the beacon');
  // beacon fields
  assert.ok(body.includes("var P=' . $product_json"), 'JS receives server product');
  assert.ok(body.includes('f.append("visit_source","woo_native")'), 'woo_native source');
  assert.ok(body.includes('f.append("product_id",P.id'), 'product_id sent');
  assert.ok(body.includes('f.append("product_title",P.title'), 'product_title sent');
  assert.ok(body.includes('f.append("price",P.price'), 'price sent');
  assert.ok(body.includes('f.append("visit_product_url",P.url'), 'product url sent');
  // server-confirmed product wins page typing; URL fallback retained
  assert.ok(body.includes('P?"product":(u.searchParams.has("product")'), 'server product page type wins');
  assert.ok(body.includes('.test(u.pathname)'), 'regex fallback retained');
  // existing guards unchanged: setting gate + React takeover skip
  assert.ok(body.includes("empty( $settings['notif_event_site_visit'] )"), 'site_visit setting gate');
  assert.ok(body.includes('amphp-storefront-root'), 'React takeover skip retained');
});

test('v13.3.50 visitor details label WooCommerce product pages and re-read the product canonically', () => {
  const body = detailsBody();
  assert.ok(body.includes("'woo_native' === trim( (string) ( $meta['visit_source'] ?? '' ) )"), 'woo_native detection');
  assert.ok(body.includes("$page = 'صفحه محصول ووکامرس';"), 'WooCommerce page label');
  assert.ok(body.includes('$phost === $home_host'), 'client link host-validated');
  assert.ok(body.includes("strtok( esc_url_raw( $raw_purl ), '?#' )"), 'link query stripped');
  assert.ok(body.includes('wc_get_product( $pid )'), 'canonical re-read by id');
  assert.ok(body.includes('$wprod->get_name()'), 'canonical title');
  assert.ok(body.includes('$wprod->get_permalink()'), 'canonical link');
  assert.ok(body.includes("'woo_native_product' => $woo_native_product"), 'flag returned');
  assert.ok(body.includes("'product_url' => $product_url"), 'link returned');
  // React site_visit keeps its generic label (no woo_native source)
  assert.ok(body.includes("'product' => 'صفحه محصول'"), 'React product label unchanged');
});

test('v13.3.50 site_visit notice: WooCommerce product header + product lines, details retained', () => {
  const body = noticeBody();
  assert.ok(body.includes('🛍️ [{$shop_name}] بازدید از صفحه محصول ووکامرس'), 'Woo product header');
  assert.ok(body.includes('🌐 [{$shop_name}] بازدید از سایت'), 'generic header retained');
  assert.ok(body.includes('📦 کالا: {$info[\'product_title\']}'), 'product name line');
  assert.ok(body.includes('self::format_price( $info[\'product_price\'] )'), 'formatted price line');
  assert.ok(body.includes('لینک محصول ووکامرس'), 'Woo product link label');
  assert.ok(body.includes('📱 نوع دستگاه: {$info[\'device\']}'), 'device details retained');
  // panel hint documents the richer Woo notice
  assert.ok(plugin.includes('بازدید از صفحهٔ محصول ووکامرس (قالب بومی) با نام، قیمت و لینک محصول'), 'panel hint');
  // React product_view notice untouched
  assert.ok(plugin.includes('مشاهده محصول توسط مشتری'), 'React product_view notice intact');
});

test('v13.3.50 ajax meta accepts visit fields; native product visits count in top products', () => {
  const ajax = ajaxBody();
  assert.ok(ajax.includes("'visit_source' => sanitize_text_field( $_POST['visit_source']"), 'source meta');
  assert.ok(ajax.includes("'visit_product_url' => esc_url_raw("), 'product url meta');
  const record = recordBody();
  assert.ok(
    record.includes("'site_visit' === $event_type && 'product' === ( $meta['visit_page_type'] ?? '' )"),
    'native Woo views counted like React views'
  );
});

test('v13.3.50 pins: plugin version bump + identical deploy copy', () => {
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'panel fallback version');
  assert.equal(pluginDeploy, plugin, 'deploy copy identical');
});

test('v10.834 pins: scraper version bump + changelogs', () => {
  assert.match(php, /const APP_VERSION = '10\.854';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.854'/);
  assert.ok(php.includes("$add('10.854'"), 'php self-audit has the 10.834 entry');
  assert.ok(php.includes("{v:'10.854'"), 'php UI changelog has the 10.834 entry');
  assert.ok(ui.includes("{v:'10.854'"), 'node UI changelog has the 10.834 entry');
});
