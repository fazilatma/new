<?php
/**
 * Storefront cards: last update time of each product and its default-on setting.
 *
 * Run with the PHP-WASM runner: node /tmp/phpwasm/run-php.mjs amphp/tests/product-updated-time.php
 */
define( 'ABSPATH', __DIR__ );
define( 'MINUTE_IN_SECONDS', 60 );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'DAY_IN_SECONDS', 86400 );
$GLOBALS['fixture_dir'] = sys_get_temp_dir() . '/amphp-updated-' . uniqid();
mkdir( $GLOBALS['fixture_dir'] );
$GLOBALS['options']     = array( 'scraper_auto_shop_settings' => array( 'catalog_source' => 'scraper' ) );
$GLOBALS['posts_return'] = array();
$GLOBALS['wc_return']    = array();
function register_activation_hook( ...$a ) {}
function register_deactivation_hook( ...$a ) {}
function did_action( $a ) { return false; }
function add_action( ...$a ) {}
function get_option( $key, $default = false ) { return array_key_exists( $key, $GLOBALS['options'] ) ? $GLOBALS['options'][ $key ] : $default; }
function update_option( $key, $val, $auto = null ) { $GLOBALS['options'][ $key ] = $val; return true; }
function add_option( $key, $val, $deprecated = '', $auto = null ) { if ( array_key_exists( $key, $GLOBALS['options'] ) ) { return false; } $GLOBALS['options'][ $key ] = $val; return true; }
function delete_option( $key ) { unset( $GLOBALS['options'][ $key ] ); }
function plugin_dir_path( $f ) { return $GLOBALS['fixture_dir'] . '/'; }
function sanitize_key( $s ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( $s ) ); }
function wp_json_encode( $v, $flags = 0 ) { return json_encode( $v, $flags ); }
function esc_url_raw( $v ) { return $v; }
function wp_strip_all_tags( $v ) { return strip_tags( $v ); }
function get_posts( $args ) { return $GLOBALS['posts_return']; }
function get_post_meta( ...$args ) { return ''; }
function get_the_post_thumbnail_url( $id, $size = 'thumbnail' ) { return ''; }
function get_the_title( $id ) { return 'محصول ووکامرس'; }
function wp_get_post_terms( $id, $tax, $args = array() ) { return array( 'کالا' ); }
function wc_get_product_category_list( $id ) { return 'کالا'; }
function wc_get_products( $args ) { return $GLOBALS['wc_return']; }
class WP_Error {
	public $code, $message, $data;
	public function __construct( $c = '', $m = '', $d = array() ) { $this->code = $c; $this->message = $m; $this->data = $d; }
	public function get_error_message() { return $this->message; }
}
function is_wp_error( $v ) { return $v instanceof WP_Error; }

require dirname( __DIR__ ) . '/agent.php';
function ck( $ok, $msg ) { if ( ! $ok ) { throw new RuntimeException( $msg ); } }
$c = 'Scraper_Auto_Shop_Plugin';

/* Creation dates never change meaning. */
ck( $c::catalog_creation_timestamp( array( 'created_at' => '2021-03-01T00:00:00Z' ) ) === 1614556800, 'ISO creation date converted' );
ck( $c::catalog_creation_timestamp( array( 'created_at' => '1614556800000' ) ) === 1614556800, 'Milliseconds converted' );
ck( $c::catalog_creation_timestamp( array( 'updated_at' => '2024-01-01', 'created_at' => 'not a date' ) ) === 0, 'No fabricated creation date from updates' );
ck( $c::catalog_creation_timestamp( array( 'date_created' => new DateTime( '2020-01-02T00:00:00Z' ) ) ) === 1577923200, 'WooCommerce date object' );

/* Update time: the product's own modification date first, then its profile. */
ck( $c::catalog_update_timestamp( array( 'updated_at' => '2024-01-01T00:00:00Z' ) ) === 1704067200, 'ISO update date' );
ck( $c::catalog_update_timestamp( array( 'updated_at' => '1704067200000' ) ) === 1704067200, 'Update date in milliseconds' );
ck( $c::catalog_update_timestamp( array( 'date_modified' => new DateTime( '2020-01-02T00:00:00Z' ) ) ) === 1577923200, 'WooCommerce modification object' );
ck( $c::catalog_update_timestamp( array( 'date_modified_gmt' => '2024-03-04 05:06:07', 'date_modified' => '2024-03-04 08:36:07' ) ) === strtotime( '2024-03-04 05:06:07' ), 'GMT modification wins over the local copy' );
ck( $c::catalog_update_timestamp( array( 'title' => 'x' ), array( 'updatedAt' => 1704067200 ) ) === 1704067200, 'Profile timestamp is the fallback' );
ck( $c::catalog_update_timestamp( array( 'title' => 'x' ), array( 'lastUpdate' => '2024-01-01 00:00:00' ) ) === strtotime( '2024-01-01 00:00:00' ), 'Profile date string is the fallback' );
ck( $c::catalog_update_timestamp( array( 'updated_at' => 1704067200 ), array( 'updatedAt' => 1600000000 ) ) === 1704067200, 'Product timestamp wins over the profile' );
ck( $c::catalog_update_timestamp( array( 'created_at' => '2021-03-01T00:00:00Z' ) ) === 0, 'Creation date is not an update time' );
ck( $c::catalog_update_timestamp( array( 'updated_at' => 'not a date' ) ) === 0, 'Unparsable update date is dropped' );
ck( $c::catalog_update_timestamp( array( 'updated_at' => 0 ) ) === 0, 'Zero is not an update time' );
ck( $c::catalog_update_timestamp( array( 'updated_at' => time() + 30 * DAY_IN_SECONDS ) ) === 0, 'Far future dates are rejected' );
ck( $c::catalog_update_timestamp( null ) === 0 && $c::catalog_update_timestamp( array() ) === 0, 'Nothing stored means no time' );

/* Scraper catalog rows. */
$profiles = array( 'a' => array(
	'updatedAt' => 1704067200,
	'products'  => array(
		array( 'first', array( 'title' => 'محصول یک', 'link' => 'https://a.example/1' ) ),
		array( 'second', array( 'title' => 'محصول دو', 'link' => 'https://a.example/2', 'updated_at' => '2025-05-01T00:00:00Z' ) ),
	),
) );
file_put_contents( $GLOBALS['fixture_dir'] . '/profiles.json', json_encode( $profiles ) );
$rows = $c::get_all_scraped_products();
ck( count( $rows ) === 2, 'Both profile products are listed' );
ck( $rows[0]['updated_ts'] === 1704067200, 'Undated product inherits the profile update time' );
ck( $rows[1]['updated_ts'] === strtotime( '2025-05-01T00:00:00Z' ), 'Product with its own update time keeps it' );

/* A profile without any timestamp never invents one. */
file_put_contents( $GLOBALS['fixture_dir'] . '/profiles.json', json_encode( array( 'a' => array( 'products' => array( array( 'first', array( 'title' => 'بدون زمان', 'link' => 'https://a.example/3' ) ) ) ) ) ) );
$rows = $c::get_all_scraped_products();
ck( $rows[0]['updated_ts'] === 0, 'Unknown update time stays zero' );

/* WooCommerce rows carry the product modification date. */
class UpdatedWooProduct {
	function get_id() { return 99; }
	function get_name() { return 'ووکامرس'; }
	function get_price() { return 42; }
	function get_regular_price() { return 42; }
	function get_sale_price() { return 0; }
	function get_image_id() { return 0; }
	function get_short_description() { return ''; }
	function get_description() { return ''; }
	function is_in_stock() { return true; }
	function get_date_created() { return new DateTime( '2020-01-02T00:00:00Z' ); }
	function get_date_modified() { return new DateTime( '2024-03-04T05:06:07Z' ); }
}
$GLOBALS['wc_return'] = array( new UpdatedWooProduct() );
$GLOBALS['options']['scraper_auto_shop_settings']['catalog_source'] = 'woocommerce';
$woo = $c::get_all_scraped_products();
ck( count( $woo ) === 1 && $woo[0]['created_ts'] === 1577923200, 'WooCommerce creation date unchanged' );
ck( $woo[0]['updated_ts'] === strtotime( '2024-03-04T05:06:07Z' ), 'WooCommerce modification date reaches the catalog' );

/* The get_posts fallback uses the post modification columns. */
$GLOBALS['wc_return']    = array();
$GLOBALS['posts_return'] = array( (object) array(
	'ID'               => 5,
	'post_date_gmt'    => '2020-01-02 00:00:00',
	'post_date'        => '2020-01-02 00:00:00',
	'post_modified_gmt'=> '2024-03-04 05:06:07',
	'post_modified'    => '2024-03-04 08:36:07',
	'post_excerpt'     => '',
	'post_content'     => '',
) );
$woo = $c::get_woocommerce_native_products();
ck( count( $woo ) === 1 && $woo[0]['updated_ts'] === strtotime( '2024-03-04 05:06:07' ), 'Fallback path reads post_modified_gmt' );

/* Boot payload: the timestamp ships only when the card shows it. */
$sample = array( 'id' => 'x', 'title' => 't', 'updated_ts' => 1704067200, 'image' => 'https://i.example/a.jpg', 'source' => 'scraper' );
$on     = $c::storefront_boot_products( array( $sample ), true );
ck( isset( $on[0]['updated_ts'] ) && $on[0]['updated_ts'] === 1704067200, 'Boot rows carry the timestamp when the setting is on' );
$off = $c::storefront_boot_products( array( $sample ), false );
ck( ! array_key_exists( 'updated_ts', $off[0] ), 'Boot rows omit the timestamp when the setting is off' );
ck( $c::storefront_boot_products( array( array( 'id' => 'x', 'updated_ts' => -5 ) ), true )[0]['updated_ts'] === 0, 'Negative timestamps are clamped' );
ck( $c::storefront_boot_products( array( $sample ) ) === $off, 'Timestamp is off unless requested' );
ck( $c::storefront_boot_products( array( 'not a row', $sample ), true ) === array( $on[0] ), 'Non-array rows are skipped' );

/* Setting: a default-on boolean that both save paths and the REST schema understand. */
$defaults = $c::get_default_settings();
ck( array_key_exists( 'show_product_updated_time', $defaults ) && true === $defaults['show_product_updated_time'], 'Setting is enabled by default' );
$schema = $c::get_settings_schema();
ck( 'boolean' === $schema['show_product_updated_time']['type'] && true === $schema['show_product_updated_time']['default'], 'REST schema exposes a default-on boolean' );
$GLOBALS['options']['scraper_auto_shop_settings'] = array( 'catalog_source' => 'scraper' );
ck( true === $c::get_settings()['show_product_updated_time'], 'Installs without the stored key default to on' );
$GLOBALS['options']['scraper_auto_shop_settings'] = array( 'catalog_source' => 'scraper', 'show_product_updated_time' => false );
ck( false === $c::get_settings()['show_product_updated_time'], 'A stored off value is respected' );

$_POST = array( 'show_product_updated_time' => '0' );
ck( false === $c::build_settings_from_request()['show_product_updated_time'], 'Autosave with the hidden 0 turns it off' );
$_POST = array( 'show_product_updated_time' => '1' );
ck( true === $c::build_settings_from_request()['show_product_updated_time'], 'Autosave with the checkbox on keeps it on' );
$GLOBALS['options']['scraper_auto_shop_settings'] = array( 'catalog_source' => 'scraper' );
$_POST = array();
ck( true === $c::build_settings_from_request()['show_product_updated_time'], 'A partial autosave keeps the current value' );
$_POST = array();

unlink( $GLOBALS['fixture_dir'] . '/profiles.json' );
rmdir( $GLOBALS['fixture_dir'] );
echo "Product updated time tests passed\n";
