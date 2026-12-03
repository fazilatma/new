<?php
/**
 * Settings REST endpoint: registration, permissions, read, schema, partial
 * update, validation, derived values, side effects, secrets and reset.
 *
 * The plugin is loaded from a temporary copy so that file side effects
 * (connections.json, theme template) never touch the repository.
 */
define( 'ABSPATH', __DIR__ );
define( 'WP_CONTENT_DIR', sys_get_temp_dir() . '/amphp-settings-rest-content-' . getmypid() );
$tmp = sys_get_temp_dir() . '/amphp-settings-rest-' . getmypid();
@mkdir( $tmp . '/templates', 0777, true );
@mkdir( $tmp . '/theme', 0777, true );
copy( dirname( __DIR__ ) . '/agent.php', $tmp . '/agent.php' );
copy( dirname( __DIR__ ) . '/templates/native-shop.php', $tmp . '/templates/native-shop.php' );
file_put_contents( $tmp . '/connections.json', json_encode( array( 'ui_font' => 'vazirmatn', 'app_font' => 'vazirmatn' ) ) );

$GLOBALS['routes']            = array();
$GLOBALS['options']           = array();
$GLOBALS['posts']             = array();
$GLOBALS['post_meta']         = array();
$GLOBALS['cron']              = array();
$GLOBALS['transients_deleted'] = array();
$GLOBALS['next_post_id']      = 100;
$GLOBALS['admin_allowed']     = false;
$GLOBALS['rest_as_object']    = false;

function register_activation_hook( ...$args ) {}
function register_deactivation_hook( ...$args ) {}
function did_action( $name ) { return false; }
function add_action( ...$args ) {}
function add_filter( ...$args ) {}
function register_rest_route( $namespace, $route, $args ) { $GLOBALS['routes'][ $namespace . $route ] = $args; }
function current_user_can( $cap ) { return 'manage_options' === $cap && $GLOBALS['admin_allowed']; }
function get_option( $name, $default = false ) { return array_key_exists( $name, $GLOBALS['options'] ) ? $GLOBALS['options'][ $name ] : $default; }
function update_option( $name, $value, $autoload = null ) { $GLOBALS['options'][ $name ] = $value; return true; }
function delete_option( $name ) { unset( $GLOBALS['options'][ $name ] ); return true; }
function delete_transient( $name ) { $GLOBALS['transients_deleted'][] = $name; return true; }
function plugin_dir_path( $file ) { return dirname( $file ) . '/'; }
function home_url( $path = '' ) { return 'https://example.test/' . ltrim( (string) $path, '/' ); }
function admin_url( $path = '' ) { return 'https://example.test/wp-admin/' . ltrim( (string) $path, '/' ); }
function rest_url( $path = '' ) { return 'https://example.test/wp-json/' . ltrim( (string) $path, '/' ); }
function get_bloginfo( $name ) { return 'name' === $name ? 'Test Shop' : '6.8'; }
function current_time( $type ) { return '2026-12-03 12:00:00'; }
function get_current_user_id() { return 1; }
function is_wp_error( $thing ) { return $thing instanceof WP_Error; }
function wp_unslash( $value ) { return is_string( $value ) ? stripslashes( $value ) : $value; }
function wp_strip_all_tags( $text, $remove_breaks = false ) {
    $text = preg_replace( '@<(script|style)[^>]*?>.*?</\\1>@si', '', (string) $text );
    $text = strip_tags( $text );
    return $remove_breaks ? trim( preg_replace( '/[\r\n\t ]+/', ' ', $text ) ) : trim( $text );
}
function sanitize_text_field( $value ) {
    $value = wp_strip_all_tags( (string) $value );
    $value = preg_replace( '/[\r\n\t ]+/', ' ', $value );
    return trim( $value );
}
function sanitize_textarea_field( $value ) { return wp_strip_all_tags( (string) $value ); }
function sanitize_key( $key ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $key ) ); }
function wp_json_encode( $data, $flags = 0 ) { return json_encode( $data, $flags ); }
function wp_mkdir_p( $dir ) { return is_dir( $dir ) || mkdir( $dir, 0777, true ); }
function trailingslashit( $value ) { return rtrim( (string) $value, '/\\' ) . '/'; }
function get_stylesheet_directory() { global $tmp; return $tmp . '/theme'; }
function get_post( $id ) { return isset( $GLOBALS['posts'][ $id ] ) ? $GLOBALS['posts'][ $id ] : null; }
function get_posts( $args ) { return array(); }
function get_page_by_path( $path ) { return null; }
function get_page_template_slug( $id ) { return isset( $GLOBALS['post_meta'][ $id ]['_wp_page_template'] ) ? $GLOBALS['post_meta'][ $id ]['_wp_page_template'] : ''; }
function get_post_status( $id ) { return isset( $GLOBALS['posts'][ $id ] ) ? 'publish' : false; }
function get_permalink( $id ) { return 'https://example.test/?page_id=' . (int) $id; }
function wp_insert_post( $args, $wp_error = false ) {
    $id = ++$GLOBALS['next_post_id'];
    $GLOBALS['posts'][ $id ] = (object) array_merge( $args, array( 'ID' => $id ) );
    return $id;
}
function wp_update_post( $args ) { $GLOBALS['posts'][ $args['ID'] ] = (object) array_merge( (array) $GLOBALS['posts'][ $args['ID'] ], $args ); return $args['ID']; }
function update_post_meta( $id, $key, $value ) { $GLOBALS['post_meta'][ $id ][ $key ] = $value; return true; }
function delete_post_meta( $id, $key ) { unset( $GLOBALS['post_meta'][ $id ][ $key ] ); return true; }
function wp_next_scheduled( $hook ) { return isset( $GLOBALS['cron'][ $hook ] ) ? $GLOBALS['cron'][ $hook ]['time'] : false; }
function wp_get_scheduled_event( $hook ) {
    return isset( $GLOBALS['cron'][ $hook ] ) ? (object) array( 'hook' => $hook, 'schedule' => $GLOBALS['cron'][ $hook ]['schedule'] ) : false;
}
function wp_clear_scheduled_hook( $hook ) { unset( $GLOBALS['cron'][ $hook ] ); return 1; }
function wp_unschedule_event( $timestamp, $hook ) { unset( $GLOBALS['cron'][ $hook ] ); return true; }
function wp_schedule_event( $timestamp, $recurrence, $hook ) {
    $GLOBALS['cron'][ $hook ] = array( 'time' => $timestamp, 'schedule' => $recurrence );
    return true;
}
class WP_Error {
    private $code;
    private $message;
    private $data;
    function __construct( $code = '', $message = '', $data = '' ) { $this->code = $code; $this->message = $message; $this->data = $data; }
    function get_error_code() { return $this->code; }
    function get_error_message() { return $this->message; }
    function get_error_data() { return $this->data; }
}
class WP_REST_Response {
    public $data;
    private $headers = array();
    function __construct( $data = null ) { $this->data = $data; }
    function header( $key, $value ) { $this->headers[ $key ] = $value; }
    function get_headers() { return $this->headers; }
}
function rest_ensure_response( $data ) { return $GLOBALS['rest_as_object'] ? new WP_REST_Response( $data ) : $data; }
class WP_REST_Request {
    private $json;
    private $body;
    private $query;
    function __construct( $json = null, $query = array(), $body = array() ) { $this->json = $json; $this->query = $query; $this->body = $body; }
    function get_json_params() { return $this->json; }
    function get_body_params() { return $this->body; }
    function get_query_params() { return $this->query; }
    function get_param( $key ) {
        foreach ( array( $this->json, $this->body, $this->query ) as $source ) {
            if ( is_array( $source ) && array_key_exists( $key, $source ) ) { return $source[ $key ]; }
        }
        return null;
    }
}

require $tmp . '/agent.php';

function check( $value, $message ) { if ( ! $value ) { throw new RuntimeException( $message ); } }
function request( $json = null, $query = array(), $body = array() ) { return new WP_REST_Request( $json, $query, $body ); }
function expect_error( $result, $code, $status = 400 ) {
    check( $result instanceof WP_Error, 'Expected WP_Error ' . $code );
    check( $result->get_error_code() === $code, 'Expected error code ' . $code . ', got ' . $result->get_error_code() );
    check( (int) ( $result->get_error_data()['status'] ?? 0 ) === $status, 'Expected HTTP ' . $status . ' for ' . $code );
    return $result;
}
function has_effect( $response, $effect ) { return in_array( $effect, $response['side_effects'], true ); }

$plugin    = 'Scraper_Auto_Shop_Plugin';
$defaults  = $plugin::get_default_settings();
$option    = $plugin::OPTION_NAME;

// --- Routes and permissions -------------------------------------------------
$plugin::register_settings_routes();
$routes = $GLOBALS['routes'];
check( isset( $routes['amphp/v1/settings'], $routes['amphp/v1/settings/schema'] ), 'Both settings routes are registered' );
check( count( $routes['amphp/v1/settings'] ) === 3, 'Three handlers on /settings' );
check( array_column( $routes['amphp/v1/settings'], 'methods' ) === array( 'GET', 'POST, PATCH, PUT', 'DELETE' ), 'GET, write and reset methods' );
foreach ( array_merge( $routes['amphp/v1/settings'], array( $routes['amphp/v1/settings/schema'] ) ) as $handler ) {
    check( is_callable( $handler['callback'] ), 'Every handler has a callback' );
    check( ! $handler['permission_callback'](), 'Denied to a user without manage_options' );
    $GLOBALS['admin_allowed'] = true;
    check( $handler['permission_callback'](), 'Allowed to an administrator' );
    $GLOBALS['admin_allowed'] = false;
}

// --- Schema -----------------------------------------------------------------
$schema = $plugin::rest_get_settings_schema();
check( $schema['count'] === count( $defaults ) && count( $schema['keys'] ) === count( $defaults ), 'Schema covers every default key' );
check( $schema['keys']['shop_title']['type'] === 'string', 'shop_title is a string' );
check( $schema['keys']['enable_shop_takeover']['type'] === 'boolean', 'enable_shop_takeover is a boolean' );
check( $schema['keys']['products_per_page']['type'] === 'integer' && 1 === $schema['keys']['products_per_page']['minimum'] && 200 === $schema['keys']['products_per_page']['maximum'], 'products_per_page is an integer with limits' );
check( $schema['keys']['price_markup_percent']['type'] === 'number', 'price_markup_percent accepts decimals' );
check( in_array( 'native-wp', $schema['keys']['store_template']['enum'], true ), 'store_template enum contains native-wp' );
check( $schema['keys']['ai_api_key']['secret'] && $schema['keys']['telegram_token']['secret'] && $schema['keys']['neshan_api_key']['secret'], 'Credentials are marked secret' );
check( ! isset( $schema['keys']['telegram_chat_id']['secret'] ) && ! isset( $schema['keys']['google_cse_cx']['secret'] ), 'Chat ids and the search engine id are not secrets' );
check( $schema['keys']['chat_welcome_message']['multiline'], 'chat_welcome_message is multiline' );
check( count( $schema['palette_accents'] ) === 13, 'Thirteen palettes' );
check( $plugin::is_secret_setting( 'rubika_token' ) && ! $plugin::is_secret_setting( 'rubika_chat_id' ), 'Secret detection' );

// --- Read -------------------------------------------------------------------
$get = $plugin::rest_get_settings( request() );
check( $get['ok'] && 'masked' === $get['secrets'], 'GET returns masked settings' );
check( array_keys( $get['settings'] ) === array_keys( $defaults ), 'GET returns every setting' );
check( '' === $get['settings']['ai_api_key'], 'An unset secret stays an empty string' );
check( $get['settings']['shop_title'] === $defaults['shop_title'], 'Defaults are reported before the first save' );
check( true === $get['state']['takeover'] && 'digikala' === $get['state']['template'] && 'scraper' === $get['state']['catalog_source'], 'State summary' );
check( 'https://example.test/wp-json/amphp/v1/settings/schema' === $get['schema_url'], 'Schema URL' );
check( array() === $get['audit'] && array() === $get['changed_from_defaults'], 'No audit entries and no changes yet' );
$subset = $plugin::rest_get_settings( request( null, array( 'keys' => 'shop_title, store_template' ) ) );
check( array( 'shop_title', 'store_template' ) === array_keys( $subset['settings'] ), 'keys= returns a subset' );
expect_error( $plugin::rest_get_settings( request( null, array( 'keys' => 'shop_title,nope' ) ) ), 'amphp_unknown_setting' );

// --- Partial update ---------------------------------------------------------
$res = $plugin::rest_update_settings( request( array( 'settings' => array(
    'shop_title'        => 'فروشگاه تست',
    'products_per_page' => 500,
    'show_top_bar'      => 'false',
    'enable_support_chat' => 0,
) ) ) );
check( ! is_wp_error( $res ), 'Valid partial update succeeds' );
check( array( 'shop_title', 'products_per_page', 'show_top_bar', 'enable_support_chat' ) === $res['updated'], 'Updated keys are reported' );
check( array( 'products_per_page' => array( 'requested' => 500, 'stored' => 200 ) ) === $res['clamped'], 'Out-of-range number is clamped and reported' );
check( 'فروشگاه تست' === $res['settings']['shop_title'] && 200 === $res['settings']['products_per_page'], 'New values are returned' );
check( false === $res['settings']['show_top_bar'] && false === $res['settings']['enable_support_chat'], 'Boolean strings and 0 are coerced' );
check( $res['settings']['shop_subtitle'] === $defaults['shop_subtitle'], 'Keys that were not sent are preserved' );
$stored = $GLOBALS['options'][ $option ];
check( 'فروشگاه تست' === $stored['shop_title'] && 200 === $stored['products_per_page'] && false === $stored['show_top_bar'], 'Option row holds the new values' );
check( has_effect( $res, 'product_cache_cleared' ) && has_effect( $res, 'cron_synced' ), 'Cache and cron side effects ran' );
check( '2026-12-03 12:00:00' === $res['saved_at'] && 1 === count( $GLOBALS['transients_deleted'] ), 'Timestamp and one transient deletion' );
$changed = $res['changed_from_defaults'];
sort( $changed );
check( array( 'enable_support_chat', 'products_per_page', 'shop_title', 'show_top_bar' ) === $changed, 'Changed keys are listed' );
check( isset( $GLOBALS['cron']['scraper_auto_shop_cron_sync'] ) && isset( $GLOBALS['cron']['scraper_ai_image_enrich_cron'] ), 'Both cron hooks are scheduled' );

// --- Atomic rejection -------------------------------------------------------
$before = $GLOBALS['options'][ $option ];
$err    = expect_error( $plugin::rest_update_settings( request( array( 'settings' => array(
    'shop_title'     => 'X',
    'store_template' => 'bogus',
    'nope'           => 1,
) ) ) ), 'amphp_invalid_settings' );
$invalid = $err->get_error_data()['invalid'];
check( isset( $invalid['store_template'], $invalid['nope'] ) && ! isset( $invalid['shop_title'] ), 'Invalid keys are listed' );
check( 'not_allowed' === $invalid['store_template']['reason'] && in_array( 'digikala', $invalid['store_template']['allowed'], true ), 'Enum failure lists the allowed values' );
check( 'unknown_key' === $invalid['nope']['reason'], 'Unknown key reason' );
check( $GLOBALS['options'][ $option ] === $before, 'Nothing is written when one key is invalid' );

// --- Secrets ----------------------------------------------------------------
$res = $plugin::rest_update_settings( request( array( 'ai_api_key' => 'sk-test-123456', 'telegram_token' => 'tg-abcde' ) ) );
check( array( 'ai_api_key', 'telegram_token' ) === $res['updated'], 'Secrets are writable' );
check( array( 'masked' => true, 'length' => 14 ) === $res['settings']['ai_api_key'], 'Write response masks secrets' );
check( false === strpos( json_encode( $res ), 'sk-test-123456' ), 'Write response never contains the raw secret' );
$get = $plugin::rest_get_settings( request() );
check( array( 'masked' => true, 'length' => 14 ) === $get['settings']['ai_api_key'] && array( 'masked' => true, 'length' => 8 ) === $get['settings']['telegram_token'], 'GET masks secrets' );
check( false === strpos( json_encode( $get ), 'sk-test-123456' ), 'GET never contains the raw secret' );
$revealed = $plugin::rest_get_settings( request( null, array( 'reveal_secrets' => '1' ) ) );
check( 'sk-test-123456' === $revealed['settings']['ai_api_key'] && 'revealed' === $revealed['secrets'], 'reveal_secrets=1 returns the raw value' );
$res = $plugin::rest_update_settings( request( array( 'ai_api_key' => null, 'telegram_token' => '' ) ) );
check( 'sk-test-123456' === $GLOBALS['options'][ $option ]['ai_api_key'] && '' === $GLOBALS['options'][ $option ]['telegram_token'], 'null keeps a secret, an empty string clears it' );
check( array( 'telegram_token' ) === $res['updated'], 'Only the cleared secret counts as updated' );
$err = expect_error( $plugin::rest_update_settings( request( array( 'ai_api_key' => array( 'masked' => true ) ) ) ), 'amphp_invalid_settings' );
check( 'invalid_type' === $err->get_error_data()['invalid']['ai_api_key']['reason'], 'A masked object is rejected on write' );

// --- Derived values ---------------------------------------------------------
$res = $plugin::rest_update_settings( request( array( 'catalog_source' => 'woocommerce' ) ) );
check( false === $res['settings']['enable_scraped_products'] && false === $res['derived']['enable_scraped_products'] && 'woocommerce' === $res['state']['catalog_source'], 'catalog_source derives enable_scraped_products' );
$res = $plugin::rest_update_settings( request( array( 'catalog_source' => 'merge' ) ) );
check( true === $res['settings']['enable_scraped_products'], 'merge keeps scraped products on' );
$res = $plugin::rest_update_settings( request( array( 'enable_scraped_products' => false ) ) );
check( 'woocommerce' === $res['settings']['catalog_source'] && 'woocommerce' === $res['derived']['catalog_source'], 'Legacy key alone updates catalog_source' );
$res = $plugin::rest_update_settings( request( array( 'enable_scraped_products' => true ) ) );
check( 'scraper' === $res['settings']['catalog_source'], 'Legacy key turns the scraper back on' );
$res = $plugin::rest_update_settings( request( array( 'store_palette' => 'technolife-blue' ) ) );
check( '#0284c7' === $res['settings']['accent_color'] && '#0284c7' === $res['derived']['accent_color'], 'Palette derives the accent colour' );
$res = $plugin::rest_update_settings( request( array( 'store_palette' => 'forest', 'accent_color' => '#ABCDEF' ) ) );
check( '#abcdef' === $res['settings']['accent_color'] && ! isset( $res['derived']['accent_color'] ), 'An explicit accent wins over the palette' );
$err = expect_error( $plugin::rest_update_settings( request( array( 'accent_color' => 'red' ) ) ), 'amphp_invalid_settings' );
check( 'invalid_color' === $err->get_error_data()['invalid']['accent_color']['reason'], 'Accent must be a hex colour' );

// --- Storefront takeover and page side effects ------------------------------
$res = $plugin::rest_update_settings( request( array( 'enable_shop_takeover' => false, 'takeover_front_page' => false ) ) );
check( false === $res['settings']['enable_shop_takeover'] && false === $res['settings']['takeover_front_page'] && false === $res['state']['takeover'], 'Takeover can be turned off' );
check( ! has_effect( $res, 'primary_shop_page_ensured' ), 'No shop page work while takeover is off' );
$res = $plugin::rest_update_settings( request( array( 'enable_shop_takeover' => true, 'store_template' => 'digikala', 'set_wc_shop_to_fallback' => true ) ) );
check( true === $res['settings']['takeover_front_page'] && true === $res['derived']['takeover_front_page'], 'Takeover derives the front page flag' );
check( false === $res['settings']['set_wc_shop_to_fallback'] && false === $res['derived']['set_wc_shop_to_fallback'], 'A React template keeps the WooCommerce shop off the fallback page' );
check( ! in_array( 'set_wc_shop_to_fallback', $res['updated'], true ), 'The overridden value is not reported as updated' );
check( has_effect( $res, 'primary_shop_page_ensured' ), 'Primary shop page is ensured' );
check( $res['extra']['shop_page_id'] > 0 && $GLOBALS['options']['scraper_shop_page_id'] === $res['extra']['shop_page_id'] && $res['state']['shop_page_id'] === $res['extra']['shop_page_id'], 'Primary shop page id is stored' );

// --- Font sync --------------------------------------------------------------
$res = $plugin::rest_update_settings( request( array( 'shop_title_font' => 'dana' ) ) );
check( has_effect( $res, 'ui_font_synced' ), 'Font is synced to connections.json' );
$connections = json_decode( file_get_contents( $tmp . '/connections.json' ), true );
check( 'dana' === $connections['ui_font'] && 'dana' === $connections['app_font'], 'connections.json holds the new font' );
check( 'dana' === $res['settings']['shop_title_font'] && ! isset( $res['overrides']['shop_title_font'] ), 'The font is effective immediately' );

// --- Validation details -----------------------------------------------------
$err = expect_error( $plugin::rest_update_settings( request( array( 'show_top_bar' => 'maybe' ) ) ), 'amphp_invalid_settings' );
check( 'invalid_boolean' === $err->get_error_data()['invalid']['show_top_bar']['reason'], 'Unknown boolean is rejected' );
$err = expect_error( $plugin::rest_update_settings( request( array( 'products_per_page' => 'many' ) ) ), 'amphp_invalid_settings' );
check( 'invalid_number' === $err->get_error_data()['invalid']['products_per_page']['reason'], 'Non-numeric number is rejected' );
$err = expect_error( $plugin::rest_update_settings( request( array( 'shipping_origin_lat' => '120' ) ) ), 'amphp_invalid_settings' );
check( 'invalid_coordinate' === $err->get_error_data()['invalid']['shipping_origin_lat']['reason'], 'Latitude range is enforced' );
$err = expect_error( $plugin::rest_update_settings( request( array( 'shop_title' => str_repeat( 'a', 1001 ) ) ) ), 'amphp_invalid_settings' );
check( 'too_long' === $err->get_error_data()['invalid']['shop_title']['reason'], 'Overlong value is rejected' );
$err = expect_error( $plugin::rest_update_settings( request( array( 'shop_title' => array( 'x' ) ) ) ), 'amphp_invalid_settings' );
check( 'invalid_type' === $err->get_error_data()['invalid']['shop_title']['reason'], 'Array value is rejected' );

// --- Sanitising, numbers, null ----------------------------------------------
$res = $plugin::rest_update_settings( request( array(
    'shop_title'           => '<script>alert(1)</script>Hello',
    'chat_welcome_message' => "line1\nline2",
    'price_markup_percent' => 12.5,
    'ai_image_batch_size'  => 0,
    'products_per_page'    => '35',
    'top_bar_notice'       => null,
) ) );
check( 'Hello' === $res['settings']['shop_title'], 'Markup is stripped' );
check( "line1\nline2" === $res['settings']['chat_welcome_message'], 'Multiline text keeps its line break' );
check( 12.5 === $res['settings']['price_markup_percent'], 'Decimals are stored' );
check( 1 === $res['settings']['ai_image_batch_size'] && 1 === $res['clamped']['ai_image_batch_size']['stored'], 'Batch size is clamped to the minimum' );
check( 35 === $res['settings']['products_per_page'], 'Numeric strings are accepted' );
check( $res['settings']['top_bar_notice'] === $defaults['top_bar_notice'], 'null resets a key to its default' );
$res = $plugin::rest_update_settings( request( array( 'products_per_page' => 1e30, 'ai_image_batch_size' => -5, 'price_markup_percent' => 1e9 ) ) );
check( 200 === $res['settings']['products_per_page'] && 1 === $res['settings']['ai_image_batch_size'] && 100000 === $res['settings']['price_markup_percent'], 'Huge and negative numbers are clamped' );
$err = expect_error( $plugin::rest_update_settings( request( array( 'products_per_page' => '1e999' ) ) ), 'amphp_invalid_settings' );
check( 'invalid_number' === $err->get_error_data()['invalid']['products_per_page']['reason'], 'Infinity is rejected' );

// --- Body shapes ------------------------------------------------------------
expect_error( $plugin::rest_update_settings( request( array() ) ), 'amphp_empty_payload' );
expect_error( $plugin::rest_update_settings( request( array( 'a', 'b' ) ) ), 'amphp_invalid_body' );
expect_error( $plugin::rest_update_settings( request( array( 'settings' => 'x' ) ) ), 'amphp_invalid_body' );
expect_error( $plugin::rest_update_settings( request( 'not-an-object' ) ), 'amphp_invalid_body' );
$res = $plugin::rest_update_settings( request( null, array(), array( 'shop_title' => 'Form' ) ) );
check( 'Form' === $res['settings']['shop_title'], 'Form-encoded bodies work' );

// --- Dry run and no-op ------------------------------------------------------
$transients = count( $GLOBALS['transients_deleted'] );
$res = $plugin::rest_update_settings( request( array( 'settings' => array( 'shop_title' => 'Dry' ), 'dry_run' => true ) ) );
check( true === $res['dry_run'] && array( 'shop_title' ) === $res['would_update'], 'Dry run reports what would change' );
check( 'Form' === $res['settings']['shop_title'] && $transients === count( $GLOBALS['transients_deleted'] ) && null === $res['saved_at'], 'Dry run writes nothing' );
$res = $plugin::rest_update_settings( request( array( 'shop_title' => 'Form' ) ) );
check( ! empty( $res['noop'] ) && array() === $res['updated'] && array() === $res['side_effects'], 'Sending the current value is a no-op' );

// --- Response headers -------------------------------------------------------
$GLOBALS['rest_as_object'] = true;
$response = $plugin::rest_get_settings( request() );
check( $response instanceof WP_REST_Response, 'REST responses are WP_REST_Response objects' );
check( 'no-store, no-cache, must-revalidate, max-age=0' === $response->get_headers()['Cache-Control'], 'Responses are not cacheable' );
$GLOBALS['rest_as_object'] = false;

// --- Audit ------------------------------------------------------------------
$audit = $GLOBALS['options']['scraper_shop_settings_audit'];
check( count( $audit ) > 3 && 'rest' === $audit[0]['source'] && 1 === $audit[0]['user_id'] && '2026-12-03 12:00:00' === $audit[0]['at'], 'Audit entries are recorded' );
check( false === strpos( json_encode( $audit ), 'sk-test-123456' ), 'The audit log never stores a secret' );
check( in_array( 'shop_title', $audit[0]['keys'], true ), 'The audit log lists the changed keys' );

// --- Reset ------------------------------------------------------------------
$res = $plugin::rest_reset_settings( request() );
check( true === $res['reset'], 'DELETE resets the settings' );
check( $res['settings']['shop_title'] === $defaults['shop_title'] && 20 === $res['settings']['products_per_page'] && '' === $res['settings']['ai_api_key'], 'Defaults are restored' );
check( 'vazirmatn' === $res['settings']['shop_title_font'], 'Font is restored' );
$connections = json_decode( file_get_contents( $tmp . '/connections.json' ), true );
check( 'vazirmatn' === $connections['ui_font'], 'connections.json font is restored' );
foreach ( array( 'product_cache_cleared', 'ui_font_synced', 'fallback_page_ensured', 'primary_shop_page_ensured', 'cron_synced' ) as $effect ) {
    check( has_effect( $res, $effect ), 'Reset runs ' . $effect );
}
check( array( 'native_fallback_page_id' ) === $res['changed_from_defaults'] && $res['state']['native_fallback_page_id'] > 0, 'Only the fallback page id differs from the defaults' );
check( $res['extra']['shop_page_id'] > 0 && true === $res['audit'][0]['reset'], 'Primary page and audit entry for the reset' );
$res = $plugin::rest_update_settings( request( array( 'reset' => true, 'settings' => array( 'shop_title' => 'After reset' ) ) ) );
check( true === $res['reset'] && 'After reset' === $res['settings']['shop_title'] && 20 === $res['settings']['products_per_page'], 'POST with reset=true resets and then applies the payload' );

// --- Cleanup ----------------------------------------------------------------
function rmtree( $dir ) {
    if ( ! is_dir( $dir ) ) { return; }
    foreach ( scandir( $dir ) as $entry ) {
        if ( '.' === $entry || '..' === $entry ) { continue; }
        $path = $dir . '/' . $entry;
        is_dir( $path ) ? rmtree( $path ) : unlink( $path );
    }
    rmdir( $dir );
}
rmtree( $tmp );
rmtree( WP_CONTENT_DIR );

echo "Settings REST tests passed\n";
