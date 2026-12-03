<?php
/**
 * Storefront images: WooCommerce fallback and the widened bulk enrichment scan.
 *
 * Run with the PHP-WASM runner: node /tmp/phpwasm/run-php.mjs amphp/tests/woocommerce-image-fallback.php
 */
define( 'ABSPATH', __DIR__ );
define( 'MINUTE_IN_SECONDS', 60 );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'DAY_IN_SECONDS', 86400 );
define( 'ARRAY_A', 'ARRAY_A' );

$GLOBALS['dir']                  = sys_get_temp_dir() . '/wc-image-fallback-' . uniqid();
$GLOBALS['options']              = array( 'scraper_auto_shop_settings' => array( 'catalog_source' => 'scraper', 'enable_ai_product_images' => true ) );
$GLOBALS['transients']           = array();
$GLOBALS['get_posts_calls']      = array();
$GLOBALS['get_posts_return']     = array();
$GLOBALS['wc_get_products_calls'] = array();
mkdir( $GLOBALS['dir'] );

function register_activation_hook( ...$a ) {}
function register_deactivation_hook( ...$a ) {}
function did_action( $a ) { return false; }
function add_action( ...$a ) {}
function add_filter( ...$a ) {}
function register_rest_route( ...$a ) {}
function get_option( $k, $default = false ) { return $GLOBALS['options'][ $k ] ?? $default; }
function update_option( $k, $v, $auto = false ) { $GLOBALS['options'][ $k ] = $v; return true; }
function add_option( $k, $v, $x = '', $auto = false ) { if ( isset( $GLOBALS['options'][ $k ] ) ) { return false; } $GLOBALS['options'][ $k ] = $v; return true; }
function delete_option( $k ) { unset( $GLOBALS['options'][ $k ] ); }
function get_transient( $k ) { return $GLOBALS['transients'][ $k ] ?? false; }
function set_transient( $k, $v, $ttl = 0 ) { $GLOBALS['transients'][ $k ] = $v; return true; }
function delete_transient( $k ) { unset( $GLOBALS['transients'][ $k ] ); }
function plugin_dir_path( $file ) { return $GLOBALS['dir'] . '/'; }
function sanitize_key( $s ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $s ) ); }
function wp_json_encode( $v, $flags = 0 ) { return json_encode( $v, $flags ); }
function wp_strip_all_tags( $v ) { return strip_tags( (string) $v ); }
function esc_url_raw( $url ) { return $url; }
function home_url( $path = '/' ) { return 'https://store.example/'; }
function wp_parse_url( $url, $component = -1 ) { return parse_url( $url, $component ); }
function add_query_arg( $key, $val, $url ) { return $url . '?' . rawurlencode( $key ) . '=' . rawurlencode( $val ); }
function rest_url( $path = '' ) { return 'https://store.example/wp-json/' . $path; }
function esc_attr( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES, 'UTF-8' ); }
function esc_url( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES, 'UTF-8' ); }
function get_post_meta( $id, $key, $single = false ) { return $GLOBALS['wpdb']->meta[ (int) $id ][ $key ] ?? ''; }
function update_post_meta( $id, $key, $value ) { $GLOBALS['wpdb']->meta[ (int) $id ][ $key ] = $value; return true; }
function delete_post_meta( $id, $key ) { unset( $GLOBALS['wpdb']->meta[ (int) $id ][ $key ] ); return true; }
function wp_get_attachment_image_url( $id, $size = 'thumbnail' ) { return 'https://store.example/uploads/attachment-' . (int) $id . '.jpg'; }
function get_posts( $args ) { $GLOBALS['get_posts_calls'][] = $args; return $GLOBALS['get_posts_return']; }
function wc_get_products( $args ) { $GLOBALS['wc_get_products_calls'][] = $args; return array(); }
function wc_get_product( $id ) { return null; }
function wp_next_scheduled( $hook ) { return false; }
function wp_schedule_event( $ts, $recurrence, $hook ) { return true; }
function wp_unschedule_event( $ts, $hook ) { return true; }

/** Minimal $wpdb double: returns every stored meta row and title; the plugin filters them itself. */
class FakeWpdb {
	public $posts    = 'wp_posts';
	public $postmeta = 'wp_postmeta';
	public $meta     = array();
	public $titles   = array();
	public $queries  = array();
	public $prepared = array();
	public function prepare( $sql, $args = array() ) { $this->prepared[] = array( $sql, $args ); return $sql; }
	public function get_results( $sql, $output = null ) {
		$this->queries[] = $sql;
		if ( strpos( $sql, 'pm.meta_value IN' ) !== false ) {
			$rows = array();
			foreach ( $this->meta as $pid => $metas ) {
				foreach ( $metas as $key => $value ) {
					if ( in_array( $key, array( '_amphp_product_key', '_scraped_hash', '_amphp_profile_id', '_sku' ), true ) ) {
						$rows[] = array( 'post_id' => $pid, 'meta_key' => $key, 'meta_value' => $value );
					}
				}
			}
			return $rows;
		}
		if ( strpos( $sql, 'post_title IN' ) !== false ) {
			$rows = array();
			foreach ( $this->titles as $pid => $title ) {
				$rows[] = array( 'ID' => $pid, 'post_title' => $title );
			}
			return $rows;
		}
		return array();
	}
}
$GLOBALS['wpdb'] = new FakeWpdb();

class WP_Error {
	public $code, $message, $data;
	public function __construct( $c, $m, $d = array() ) { $this->code = $c; $this->message = $m; $this->data = $d; }
	public function get_error_message() { return $this->message; }
	public function get_error_data() { return $this->data; }
}
function is_wp_error( $v ) { return $v instanceof WP_Error; }
class WP_REST_Response {
	public $data, $status;
	public function __construct( $d, $s ) { $this->data = $d; $this->status = $s; }
}

require dirname( __DIR__ ) . '/agent.php';

function ck( $ok, $message ) {
	if ( ! $ok ) {
		throw new RuntimeException( $message );
	}
}

$db         = $GLOBALS['wpdb'];
$db->meta   = array(
	10 => array( '_amphp_product_key' => 'snp-1001', '_sku' => 'snp-1001', '_thumbnail_id' => '501' ),
	20 => array( '_sku' => 'snp-1002', '_amphp_ai_image_url' => 'https://cdn.example/ai-1002.jpg' ),
	30 => array( '_amphp_product_key' => 'snp-1003', '_thumbnail_id' => '503' ),
	40 => array( '_thumbnail_id' => '504' ),
	41 => array( '_thumbnail_id' => '505' ),
	50 => array( '_amphp_product_key' => 'snp-1005', '_scraped_image_url' => 'https://cdn.snapp.shop/placeholder.png' ),
	60 => array( '_scraped_hash' => 'hash-1006', '_thumbnail_id' => '506' ),
	70 => array( '_sku' => 'snp-1007', '_thumbnail_id' => '507' ),
	71 => array( '_amphp_product_key' => 'snp-1007', '_thumbnail_id' => '508' ),
);
$db->titles = array(
	10 => 'کفش کتانی',
	20 => 'کیف چرمی',
	30 => 'ساعت مچی',
	40 => 'پیراهن مردانه',
	41 => 'پیراهن مردانه',
	50 => 'عطر تلخ',
	60 => 'هدفون بی‌سیم',
	70 => 'کوله پشتی',
	71 => 'کوله پشتی',
);

$products = array(
	array( 'id' => 'a', 'key' => 'snp-1001', 'title' => 'کفش کتانی', 'image' => 'https://cdn.example/good.jpg', 'gallery' => array( 'https://cdn.example/good.jpg' ), 'source' => 'scraper' ),
	array( 'id' => 'b', 'key' => 'snp-1002', 'title' => 'کیف چرمی', 'image' => '', 'gallery' => array(), 'source' => 'scraper' ),
	array( 'id' => 'c', 'key' => 'snp-1003', 'title' => 'ساعت مچی', 'image' => 'https://cdn.snapp.shop/static/placeholder.png', 'gallery' => array(), 'source' => 'scraper' ),
	array( 'id' => 'd', 'key' => 'snp-1004', 'title' => 'پیراهن مردانه', 'image' => '', 'gallery' => array(), 'source' => 'scraper' ),
	array( 'id' => 'e', 'key' => 'snp-1005', 'title' => 'عطر تلخ', 'image' => '', 'gallery' => array(), 'source' => 'scraper' ),
	array( 'id' => 'hash-1006', 'key' => 'snp-1006', 'title' => 'هدفون بی‌سیم', 'image' => '', 'gallery' => array(), 'source' => 'scraper' ),
	array( 'id' => 'g', 'key' => 'snp-1007', 'title' => 'کوله پشتی', 'image' => '', 'gallery' => array(), 'source' => 'scraper' ),
	array( 'id' => 'h', 'key' => 'snp-1008', 'title' => 'بدون کپی', 'image' => '', 'gallery' => array(), 'source' => 'scraper' ),
	array( 'id' => 'wc_99', 'title' => 'ردیف ووکامرس', 'image' => '', 'gallery' => array(), 'source' => 'woocommerce' ),
);

$out = Scraper_Auto_Shop_Plugin::apply_woocommerce_image_fallback( $products );

ck( $out[0]['image'] === 'https://cdn.example/good.jpg' && ! isset( $out[0]['wc_id'] ), 'a product with a usable image is left untouched' );
ck( $out[1]['image'] === 'https://cdn.example/ai-1002.jpg' && (int) $out[1]['wc_id'] === 20, 'empty image borrows the AI image stored on the WooCommerce copy (SKU link)' );
ck( $out[2]['image'] === 'https://store.example/uploads/attachment-503.jpg' && (int) $out[2]['wc_id'] === 30, 'rejected SnappShop URL is replaced by the local featured image' );
ck( $out[2]['gallery'] === array( 'https://store.example/uploads/attachment-503.jpg' ), 'borrowed image is added to the gallery' );
ck( $out[2]['image_source'] === 'woocommerce', 'borrowed image is labelled' );
ck( $out[3]['image'] === '' && ! isset( $out[3]['wc_id'] ), 'ambiguous title never guesses' );
ck( $out[4]['image'] === '' && ! isset( $out[4]['wc_id'] ), 'WooCommerce copy without a usable image stays empty' );
ck( $out[5]['image'] === 'https://store.example/uploads/attachment-506.jpg' && (int) $out[5]['wc_id'] === 60, 'scraped hash links to the WooCommerce copy' );
ck( $out[6]['image'] === 'https://store.example/uploads/attachment-508.jpg' && (int) $out[6]['wc_id'] === 71, 'product key wins over SKU' );
ck( $out[7]['image'] === '' && ! isset( $out[7]['wc_id'] ), 'no WooCommerce copy means no fallback' );
ck( $out[8]['image'] === '' && ! isset( $out[8]['wc_id'] ), 'WooCommerce rows are not rewritten' );
ck( count( $out ) === count( $products ), 'row count is preserved' );
ck( count( $db->queries ) === 2, 'one key query and one title query' );
ck( strpos( $db->queries[0], "p.post_type = 'product'" ) !== false && strpos( $db->queries[0], "p.post_status = 'publish'" ) !== false, 'only published products are considered' );

// Nothing to do when every product already has an image.
$db->queries = array();
Scraper_Auto_Shop_Plugin::apply_woocommerce_image_fallback( array( $products[0] ) );
ck( empty( $db->queries ), 'no database query when no image is missing' );

// Title-only match for a product without a stored key.
$by_title = Scraper_Auto_Shop_Plugin::apply_woocommerce_image_fallback( array( array( 'id' => 'x', 'title' => 'ساعت مچی', 'image' => '', 'gallery' => array(), 'source' => 'scraper' ) ) );
ck( $by_title[0]['image'] === 'https://store.example/uploads/attachment-503.jpg' && (int) $by_title[0]['wc_id'] === 30, 'unique exact title links to the WooCommerce copy' );

// Numeric key resolves the snp- SKU form as well.
$by_numeric = Scraper_Auto_Shop_Plugin::apply_woocommerce_image_fallback( array( array( 'id' => 'y', 'key' => '1002', 'title' => 'کیف چرمی', 'image' => '', 'gallery' => array(), 'source' => 'scraper' ) ) );
ck( $by_numeric[0]['image'] === 'https://cdn.example/ai-1002.jpg' && (int) $by_numeric[0]['wc_id'] === 20, 'numeric key resolves the snp- SKU' );

// Large catalogs are looked up in a few big queries, not one query per product.
$db->queries = array();
$many = array();
for ( $i = 0; $i < 600; $i++ ) {
	$many[] = array( 'id' => 'k-' . $i, 'key' => 'k-' . $i, 'title' => 'عنوان ' . $i, 'image' => '', 'gallery' => array(), 'source' => 'scraper' );
}
$many = Scraper_Auto_Shop_Plugin::apply_woocommerce_image_fallback( $many );
ck( count( $many ) === 600 && $many[0]['image'] === '' && $many[599]['image'] === '', 'unmatched rows stay empty' );
ck( count( $db->queries ) === 4, '600 rows are resolved with two key queries and two title queries' );
ck( substr_count( $db->queries[0], '%s' ) === 500 && substr_count( $db->queries[1], '%s' ) === 100, 'lookups are batched in chunks of 500' );

ck( Scraper_Auto_Shop_Plugin::woocommerce_product_image_url( 10 ) === 'https://store.example/uploads/attachment-501.jpg', 'featured image wins' );
ck( Scraper_Auto_Shop_Plugin::woocommerce_product_image_url( 20 ) === 'https://cdn.example/ai-1002.jpg', 'AI URL is the second choice' );
ck( Scraper_Auto_Shop_Plugin::woocommerce_product_image_url( 50 ) === '', 'placeholder-only product has no usable image' );
ck( Scraper_Auto_Shop_Plugin::woocommerce_product_image_url( 0 ) === '', 'invalid id has no image' );

// Bulk enrichment scans every product without a featured image instead of the 80 newest.
$GLOBALS['get_posts_calls']       = array();
$GLOBALS['wc_get_products_calls'] = array();
$result = Scraper_Auto_Shop_Plugin::enrich_missing_product_images( 8 );
ck( is_array( $result ) && ! empty( $result['ok'] ), 'bulk job returns a result' );
ck( count( $GLOBALS['get_posts_calls'] ) === 1, 'bulk job runs one product query' );
$args = $GLOBALS['get_posts_calls'][0];
ck( $args['post_type'] === 'product' && $args['post_status'] === 'publish' && $args['fields'] === 'ids', 'bulk job queries published product ids' );
ck( (int) $args['posts_per_page'] === 500, 'bulk job is not limited to 80 products' );
$keys = array();
foreach ( (array) ( $args['meta_query'] ?? array() ) as $clause ) {
	if ( is_array( $clause ) && isset( $clause['key'] ) ) {
		$keys[] = $clause['key'];
	}
}
ck( in_array( '_thumbnail_id', $keys, true ), 'bulk job targets products without a featured image' );
ck( empty( $GLOBALS['wc_get_products_calls'] ), 'the fixed 80-product window is gone' );

rmdir( $GLOBALS['dir'] );
echo "WooCommerce image fallback tests passed\n";
