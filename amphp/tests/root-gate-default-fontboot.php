<?php
/**
 * Default font boot source (v13.3.50): with no option set, the storefront font
 * boot still loads scraper4.php and returns its app_font_boot() snippet.
 * The inline source is covered by root-gate.php (the font boot is cached per request).
 */
define( 'ABSPATH', __DIR__ );
$GLOBALS['fixture_dir'] = sys_get_temp_dir() . '/amphp-root-gate-default-' . uniqid();
mkdir( $GLOBALS['fixture_dir'] );
$GLOBALS['opts'] = array();

function register_activation_hook( ...$args ) {}
function register_deactivation_hook( ...$args ) {}
function did_action( $name ) { return false; }
function add_action( ...$args ) {}
function add_filter( ...$args ) {}
function plugin_dir_path( $file ) { return $GLOBALS['fixture_dir'] . '/'; }
function plugin_dir_url( $file ) { return 'https://example.test/wp-content/plugins/tst/'; }
function get_option( $name, $default = false ) { return array_key_exists( $name, $GLOBALS['opts'] ) ? $GLOBALS['opts'][ $name ] : $default; }
function update_option( $name, $value, $autoload = null ) { $GLOBALS['opts'][ $name ] = $value; return true; }
function delete_option( $name ) { unset( $GLOBALS['opts'][ $name ] ); return true; }
function sanitize_key( $s ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( $s ) ); }
function sanitize_text_field( $v ) { return trim( preg_replace( '/[\r\n\t ]+/', ' ', strip_tags( (string) $v ) ) ); }
function wp_unslash( $v ) { return is_string( $v ) ? stripslashes( $v ) : $v; }
function wp_json_encode( $v, $flags = 0 ) { return json_encode( $v, $flags ); }
function esc_url_raw( $url ) { return $url; }
function esc_url( $url ) { return htmlspecialchars( (string) $url, ENT_QUOTES ); }
function esc_html( $v ) { return htmlspecialchars( (string) $v, ENT_QUOTES ); }
function esc_attr( $v ) { return htmlspecialchars( (string) $v, ENT_QUOTES ); }
function wp_strip_all_tags( $v ) { return strip_tags( $v ); }
function get_posts( $args ) { return array(); }
function get_bloginfo( $name ) { return 'فروشگاه'; }
function home_url( $path = '' ) { return 'https://example.test' . $path; }
function admin_url( $path = '' ) { return 'https://example.test/wp-admin/' . $path; }
function rest_url( $path = '' ) { return 'https://example.test/wp-json/' . ltrim( (string) $path, '/' ); }
function wp_parse_url( $url ) { return parse_url( $url ); }
function wp_http_validate_url( $url ) { return strpos( $url, '127.0.0.1' ) === false ? $url : false; }
function get_transient( $k ) { return false; }
function set_transient( $k, $v, $ttl ) { return true; }
function get_current_user_id() { return 0; }
function current_user_can( $cap ) { return false; }
function wp_create_nonce( $action ) { return 'n-' . md5( (string) $action ); }
function wp_verify_nonce( $nonce, $action ) { return $nonce === 'n-' . md5( (string) $action ) ? 1 : false; }
function register_rest_route( $namespace, $route, $args ) {}
function rest_ensure_response( $response ) { return $response; }
function apply_filters( $tag, $value, ...$args ) { return $value; }
class WP_Error {
    private $code; private $message; private $data;
    function __construct( $code = '', $message = '', $data = '' ) { $this->code = $code; $this->message = $message; $this->data = $data; }
    function get_error_code() { return $this->code; }
    function get_error_message() { return $this->message; }
    function get_error_data() { return $this->data; }
}
function is_wp_error( $v ) { return $v instanceof WP_Error; }
class WP_REST_Response {
    public $data; private $status; private $headers = array();
    function __construct( $data = null, $status = 200 ) { $this->data = $data; $this->status = $status; }
    function header( $key, $value ) { $this->headers[ $key ] = $value; }
    function get_status() { return $this->status; }
    function get_data() { return $this->data; }
    function get_headers() { return $this->headers; }
}
class WP_REST_Request {
    private $json; private $body; private $query;
    function __construct( $json = null, $query = array(), $body = array() ) { $this->json = $json; $this->query = $query; $this->body = $body; }
    function get_param( $key ) {
        foreach ( array( $this->json, $this->body, $this->query ) as $source ) {
            if ( is_array( $source ) && array_key_exists( $key, $source ) ) { return $source[ $key ]; }
        }
        return null;
    }
}
function wp_remote_retrieve_response_code( $v ) { return is_array( $v ) ? ( $v['status'] ?? $v['code'] ?? 0 ) : 0; }
function wp_remote_retrieve_body( $v ) { return is_array( $v ) ? (string) ( $v['body'] ?? '' ) : ''; }
function wp_remote_retrieve_header( $v, $name ) { return is_array( $v ) ? (string) ( $v['headers'][ strtolower( $name ) ] ?? '' ) : ''; }
function wp_safe_remote_get( $url, $args ) { return array( 'status' => 200, 'body' => '', 'headers' => array() ); }
function wp_remote_get( $url, $args ) { return array( 'status' => 200, 'body' => '{}', 'headers' => array() ); }
function wp_remote_post( $url, $args ) { return array( 'status' => 200, 'body' => '{}', 'headers' => array() ); }

require dirname( __DIR__ ) . '/agent.php';

function ck( $ok, $msg ) { if ( ! $ok ) { throw new RuntimeException( $msg ); } }

$P = 'Scraper_Auto_Shop_Plugin';
file_put_contents( $GLOBALS['fixture_dir'] . '/scraper4.php', "<?php\n"
    . "const APP_VERSION = '10.760';\n"
    . "define( 'S4_ROOT_GATE_TEST_LOADED', true );\n"
    . "function app_font_boot() { return '<style id=\"scraperFontBoot\">scraper</style>'; }\n"
    . "if(PHP_SAPI!=='cli'){\$u=s4AccessCurrent();if(!\$u){s4AccessLoginPage();}}\n" );

ck( $P::root_guard_options()['font_boot_source'] === 'scraper', 'Default font boot source is the scraper' );
$html = $P::get_storefront_font_boot_html();
ck( defined( 'S4_ROOT_GATE_TEST_LOADED' ) && defined( 'SCRAPER4_NO_RENDER' ), 'Default: scraper4.php is loaded for the font boot' );
ck( $html === '<style id="scraperFontBoot">scraper</style>', 'Default: the scraper font boot snippet is returned' );

echo "Default font boot test passed\n";
