<?php
/**
 * Root login gate (v13.3.50): what an anonymous visitor gets at the site root,
 * the state of the scraper's own access gate, the opt-in repairs, and the font
 * boot that stops loading scraper4.php when the inline source is selected.
 * No real outbound request is made.
 */
define( 'ABSPATH', __DIR__ );
$GLOBALS['fixture_dir'] = sys_get_temp_dir() . '/amphp-root-gate-' . uniqid();
mkdir( $GLOBALS['fixture_dir'] );
$GLOBALS['opts'] = array();
$GLOBALS['gets'] = array();
$GLOBALS['routes'] = array();
$GLOBALS['caps'] = array();
$GLOBALS['filters'] = array();
$GLOBALS['transients'] = array();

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
function get_transient( $k ) { return $GLOBALS['transients'][ $k ] ?? false; }
function set_transient( $k, $v, $ttl ) { $GLOBALS['transients'][ $k ] = $v; }
function get_current_user_id() { return 0; }
function current_user_can( $cap ) { return ! empty( $GLOBALS['caps'][ $cap ] ); }
function wp_create_nonce( $action ) { return 'n-' . md5( (string) $action ); }
function wp_verify_nonce( $nonce, $action ) { return $nonce === 'n-' . md5( (string) $action ) ? 1 : false; }
function register_rest_route( $namespace, $route, $args ) { $GLOBALS['routes'][ $namespace . $route ] = $args; }
function rest_ensure_response( $response ) { return $response; }
function apply_filters( $tag, $value, ...$args ) {
    if ( isset( $GLOBALS['filters'][ $tag ] ) ) { return call_user_func_array( $GLOBALS['filters'][ $tag ], array_merge( array( $value ), $args ) ); }
    return $value;
}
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
function wp_safe_remote_get( $url, $args ) {
    $GLOBALS['gets'][] = array( $url, $args );
    return call_user_func( $GLOBALS['root_handler'], $url, $args );
}
function wp_remote_get( $url, $args ) { $GLOBALS['gets'][] = array( $url, $args ); return array( 'status' => 200, 'body' => '{}', 'headers' => array() ); }
function wp_remote_post( $url, $args ) { return array( 'status' => 200, 'body' => '{}', 'headers' => array() ); }

require dirname( __DIR__ ) . '/agent.php';

function ck( $ok, $msg ) { if ( ! $ok ) { throw new RuntimeException( $msg ); } }

$P = 'Scraper_Auto_Shop_Plugin';
$dir = $GLOBALS['fixture_dir'] . '/';
$scraper = $dir . 'scraper4.php';
$access_file = $dir . '.s4-user-access.json';

/** Fake scraper4.php: version, font boot, and the unguarded access gate of v10.760. */
function write_scraper( $guarded = false ) {
    $gate_open = "if(PHP_SAPI!=='cli'){";
    if ( $guarded ) {
        $gate_open = "if(PHP_SAPI!=='cli' && !defined('SCRAPER4_NO_RENDER')){";
    }
    $code = "<?php\n"
        . "const APP_VERSION = '10.760';\n"
        . "define( 'S4_ROOT_GATE_TEST_LOADED', true );\n"
        . "function app_font_boot() { return '<style id=\"scraperFontBoot\">scraper</style>'; }\n"
        . $gate_open . "\$u=s4AccessCurrent();if(!\$u){s4AccessLoginPage();}}\n";
    file_put_contents( $GLOBALS['fixture_dir'] . '/scraper4.php', $code );
}

$token = bin2hex( random_bytes( 32 ) );
$disabled_token = bin2hex( random_bytes( 32 ) );
$access = array(
    'schema'     => 1,
    'enabled'    => true,
    'users'      => array(
        'admin'   => array( 'username' => 'admin', 'role' => 'admin', 'password_hash' => '$2y$10$ADMINTESTHASH' ),
        'member1' => array( 'username' => 'member', 'role' => 'user', 'password_hash' => '$2y$10$MEMBERTESTHASH' ),
        'vendor1' => array( 'username' => 'vendor', 'role' => 'vendor', 'password_hash' => '$2y$10$VENDORTESTHASH', 'disabled' => true ),
    ),
    'sessions'   => array(
        hash( 'sha256', $token )          => array( 'user_key' => 'member1', 'created_at' => 1796000000, 'last_seen_at' => 1796000100 ),
        hash( 'sha256', $disabled_token ) => array( 'user_key' => 'vendor1', 'created_at' => 1796000000, 'last_seen_at' => 1796000100 ),
    ),
    'updated_at' => 1796000200,
);
function write_access( $data ) {
    file_put_contents( $GLOBALS['fixture_dir'] . '/.s4-user-access.json', is_string( $data ) ? $data : json_encode( $data ) );
}
write_scraper( false );
write_access( $access );
$cookie = 's4_access_' . substr( sha1( realpath( $scraper ) ), 0, 10 );

$login_body = '<html><head><title>ورود به سامانه</title></head><body><h1>ورود به فضای کاری</h1><form id="login"></form></body></html>';
$storefront_body = '<html><body class="amphp-react-storefront"><div id="amphp-bare-root"><div id="amphp-storefront-root"></div></div></body></html>';
$member_body = '<html><head><title>بررسی واجد شرایط سفارش</title></head><body>استعلام</body></html>';
$vendor_body = '<html><head><title>غرفه داران — استعلام قیمت و موجودی</title></head><body></body></html>';
$wp_body = '<html><head><title>صبا شاپ</title></head><body>خانه</body></html>';
function root_answers( $status, $body ) { return function ( $url, $args ) use ( $status, $body ) { return array( 'status' => $status, 'body' => $body, 'headers' => array() ); }; }

// --- 1) Defaults keep the current behaviour ----------------------------------------------
$o = $P::root_guard_options();
ck( $o === array( 'font_boot_source' => 'scraper', 'scraper_module_web_guard' => false ), 'Default options' );
$GLOBALS['opts']['amphp_root_guard'] = array( 'font_boot_source' => 'bogus', 'scraper_module_web_guard' => '1' );
$o = $P::root_guard_options();
ck( $o['font_boot_source'] === 'scraper' && $o['scraper_module_web_guard'] === true, 'Unknown font source falls back to scraper' );
$GLOBALS['opts']['amphp_root_guard'] = 'not-an-array';
$o = $P::root_guard_options();
ck( $o['font_boot_source'] === 'scraper' && $o['scraper_module_web_guard'] === false, 'Broken option value falls back to the defaults' );
unset( $GLOBALS['opts']['amphp_root_guard'] );

// --- 2) Scraper access-gate state ----------------------------------------------------------
$s = $P::scraper_access_state( $dir . 'missing/scraper4.php' );
ck( $s['exists'] === false && $s['enabled'] === false && $s['has_session'] === false && $s['users'] === 0, 'No access file' );
$s = $P::scraper_access_state( $scraper );
ck( $s['exists'] && $s['readable'] && $s['valid_json'] && $s['enabled'] === true, 'Access file is read' );
ck( $s['users'] === 3 && $s['roles'] === array( 'admin' => 1, 'user' => 1, 'vendor' => 1 ) && $s['sessions'] === 2 && $s['updated_at'] === 1796000200, 'Counts and roles' );
ck( $s['has_session'] === false, 'No cookie, no session' );
$json = json_encode( $s, JSON_UNESCAPED_UNICODE );
ck( strpos( $json, 'TESTHASH' ) === false && strpos( $json, $token ) === false && strpos( $json, hash( 'sha256', $token ) ) === false && strpos( $json, 'member' ) === false && strpos( $json, 'vendor1' ) === false, 'No secret in the state' );
$_COOKIE[ $cookie ] = $token;
ck( $P::scraper_access_state( $scraper )['has_session'] === true, 'Valid session cookie' );
$_COOKIE[ $cookie ] = $disabled_token;
ck( $P::scraper_access_state( $scraper )['has_session'] === false, 'Session of a disabled user' );
$_COOKIE[ $cookie ] = 'wrong-token';
ck( $P::scraper_access_state( $scraper )['has_session'] === false, 'Unknown token' );
$_COOKIE[ $cookie ] = '';
ck( $P::scraper_access_state( $scraper )['has_session'] === false, 'Empty token' );
unset( $_COOKIE[ $cookie ] );
write_access( array( 'enabled' => false, 'users' => array( 'a' => array( 'role' => 'user' ) ), 'sessions' => array() ) );
$s = $P::scraper_access_state( $scraper );
ck( $s['users'] === 2 && $s['roles'] === array( 'user' => 1, 'admin' => 1 ) && $s['enabled'] === false, 'The admin account is always counted' );
write_access( '{not json' );
$s = $P::scraper_access_state( $scraper );
ck( $s['exists'] && $s['readable'] && $s['valid_json'] === false && $s['enabled'] === false, 'Broken JSON' );
write_access( $access );

// --- 3) GET /diagnostics/root: the anonymous visitor gets the scraper login ----------------
$GLOBALS['root_handler'] = root_answers( 200, $login_body );
$d = $P::rest_diagnostic_root();
ck( is_array( $d ) && $d['ok'] === false && $d['check'] === 'storefront_root' && $d['version'] === $P::VERSION, 'Root diagnostics response' );
ck( $d['root']['kind'] === 'scraper_login' && $d['root']['http_status'] === 200 && $d['root']['body_bytes'] === strlen( $login_body ), 'Root shows the scraper login' );
ck( $d['scraper']['exists'] && $d['scraper']['version'] === '10.760' && $d['scraper']['gate'] === true && $d['scraper']['gate_guarded'] === false && $d['scraper']['gate_line'] > 0, 'The scraper gate is not guarded for library use' );
ck( $d['scraper']['access']['enabled'] === true && $d['plugin']['font_boot_source'] === 'scraper' && $d['plugin']['loads_scraper_on_storefront_render'] === true, 'Gate state and plugin source' );
ck( count( $d['likely_causes'] ) === 1 && $d['likely_causes'][0]['code'] === 'scraper_gate_on_storefront_render', 'Likely cause' );
ck( is_string( $d['summary'] ) && strpos( $d['summary'], 'scraper4.php' ) !== false, 'Persian summary' );
ck( count( $d['fix'] ) === 3 && strpos( $d['fix'][1], "if(PHP_SAPI!=='cli' && !defined('SCRAPER4_NO_RENDER')){" ) !== false, 'Fix proposal' );
ck( $GLOBALS['gets'][0][0] === 'https://example.test/' && $GLOBALS['gets'][0][1]['redirection'] === 0 && ! isset( $GLOBALS['gets'][0][1]['cookies'] ), 'The root is requested without cookies and without following redirects' );
ck( strpos( json_encode( $d, JSON_UNESCAPED_UNICODE ), 'TESTHASH' ) === false, 'No secret in the diagnostics' );
foreach ( array( 'ورود به فضای کاری', 'ورود به سامانه', 's4_access_action' ) as $marker ) {
    $GLOBALS['root_handler'] = root_answers( 200, '<html><body>' . $marker . '</body></html>' );
    ck( $P::rest_diagnostic_root()['root']['kind'] === 'scraper_login', 'Login marker: ' . $marker );
}

$GLOBALS['root_handler'] = root_answers( 200, $storefront_body );
$d = $P::rest_diagnostic_root();
ck( $d['ok'] === true && $d['root']['kind'] === 'storefront' && $d['likely_causes'][0]['code'] === 'none_found', 'Storefront at the root' );
$GLOBALS['root_handler'] = root_answers( 200, $member_body );
$d = $P::rest_diagnostic_root();
ck( $d['ok'] === false && $d['root']['kind'] === 'scraper_member_workspace' && $d['likely_causes'][0]['code'] === 'scraper_workspace_after_login', 'Member workspace at the root' );
$GLOBALS['root_handler'] = root_answers( 200, $vendor_body );
$d = $P::rest_diagnostic_root();
ck( $d['ok'] === false && $d['root']['kind'] === 'scraper_vendor_workspace' && $d['likely_causes'][0]['code'] === 'scraper_workspace_after_login', 'Vendor workspace at the root' );
$GLOBALS['root_handler'] = root_answers( 200, $wp_body );
$d = $P::rest_diagnostic_root();
ck( $d['ok'] === true && $d['root']['kind'] === 'wordpress', 'Plain WordPress page' );
$GLOBALS['root_handler'] = function ( $url, $args ) { return new WP_Error( 'http_request_failed', 'Connection refused' ); };
$d = $P::rest_diagnostic_root();
ck( $d['ok'] === false && $d['root']['kind'] === 'other' && $d['root']['http_status'] === 0 && $d['root']['error'] === 'Connection refused', 'Loopback request failed' );

// The gate is guarded in the scraper file itself: no cause is reported.
write_scraper( true );
$GLOBALS['root_handler'] = root_answers( 200, $login_body );
$d = $P::rest_diagnostic_root();
ck( $d['scraper']['gate'] === true && $d['scraper']['gate_guarded'] === true && $d['likely_causes'][0]['code'] === 'none_found', 'Guarded gate' );
write_scraper( false );

// With the inline font boot the storefront no longer loads the scraper.
$GLOBALS['opts']['amphp_root_guard'] = array( 'font_boot_source' => 'inline', 'scraper_module_web_guard' => false );
$GLOBALS['root_handler'] = root_answers( 200, $login_body );
$d = $P::rest_diagnostic_root();
ck( $d['plugin']['loads_scraper_on_storefront_render'] === false && $d['likely_causes'][0]['code'] === 'scraper_loaded_elsewhere', 'Inline font boot: the scraper is loaded elsewhere' );
unset( $GLOBALS['opts']['amphp_root_guard'] );

// --- 4) POST /root/repair --------------------------------------------------------------------
$r = $P::rest_root_repair( new WP_REST_Request( array( 'action' => 'status' ) ) );
ck( $r->get_status() === 200 && $r->get_data()['changed'] === false && $r->get_data()['after']['font_boot_source'] === 'scraper', 'Repair status' );
$r = $P::rest_root_repair( new WP_REST_Request( array( 'action' => 'inline_font_boot', 'dry_run' => true ) ) );
$d = $r->get_data();
ck( $d['dry_run'] === true && $d['changed'] === true && $d['after']['font_boot_source'] === 'inline' && ! isset( $GLOBALS['opts']['amphp_root_guard'] ), 'Dry run stores nothing' );
$r = $P::rest_root_repair( new WP_REST_Request( array( 'action' => 'inline_font_boot' ) ) );
ck( $GLOBALS['opts']['amphp_root_guard'] === array( 'font_boot_source' => 'inline', 'scraper_module_web_guard' => false ) && $P::root_guard_options()['font_boot_source'] === 'inline', 'Inline font boot stored' );
ck( strpos( $r->get_headers()['Cache-Control'], 'no-store' ) !== false, 'Repair response is not cached' );
$r = $P::rest_root_repair( new WP_REST_Request( null, array( 'action' => 'guard_scraper_module', 'dry_run' => '1' ) ) );
ck( $r->get_data()['dry_run'] === true && $P::root_guard_options()['scraper_module_web_guard'] === false, 'Guard dry run through the query string' );
$r = $P::rest_root_repair( new WP_REST_Request( array( 'action' => 'guard_scraper_module' ) ) );
ck( $P::root_guard_options()['scraper_module_web_guard'] === true, 'Guard stored' );
$r = $P::rest_root_repair( new WP_REST_Request( array( 'action' => 'restore' ) ) );
ck( $P::root_guard_options() === array( 'font_boot_source' => 'scraper', 'scraper_module_web_guard' => false ), 'Restore' );
$err = $P::rest_root_repair( new WP_REST_Request( array( 'action' => 'drop_all' ) ) );
ck( is_wp_error( $err ) && $err->get_error_data()['status'] === 400, 'Unknown action' );

// --- 5) Guard decision for require_scraper_module() -----------------------------------------
ck( $P::scraper_web_gate_blocks( $scraper ) === false, 'The guard is off by default' );
$GLOBALS['opts']['amphp_root_guard'] = array( 'font_boot_source' => 'scraper', 'scraper_module_web_guard' => true );
ck( $P::scraper_web_gate_blocks( $scraper ) === true, 'Guard blocks a request without a scraper session' );
$_COOKIE[ $cookie ] = $token;
ck( $P::scraper_web_gate_blocks( $scraper ) === false, 'Guard allows a scraper session' );
unset( $_COOKIE[ $cookie ] );
write_access( array( 'enabled' => false ) );
ck( $P::scraper_web_gate_blocks( $scraper ) === false, 'Guard allows when the scraper gate is off' );
write_access( $access );

// --- 6) Routes and capability -----------------------------------------------------------------
$P::register_diagnostic_routes();
ck( isset( $GLOBALS['routes']['amphp/v1/diagnostics/root'] ) && $GLOBALS['routes']['amphp/v1/diagnostics/root']['methods'] === 'GET', 'Root diagnostics route' );
ck( isset( $GLOBALS['routes']['amphp/v1/root/repair'] ) && $GLOBALS['routes']['amphp/v1/root/repair']['methods'] === 'POST', 'Root repair route' );
$perm = $GLOBALS['routes']['amphp/v1/diagnostics/root']['permission_callback'];
ck( is_callable( $perm ) && $perm() === false, 'Diagnostics needs manage_options' );
$GLOBALS['caps']['manage_options'] = true;
ck( $perm() === true && $GLOBALS['routes']['amphp/v1/root/repair']['permission_callback']() === true, 'Administrator passes' );

// --- 7) Inline font boot: the storefront never loads scraper4.php -----------------------------
$GLOBALS['opts']['amphp_root_guard'] = array( 'font_boot_source' => 'inline', 'scraper_module_web_guard' => false );
$html = $P::get_storefront_font_boot_html();
ck( ! defined( 'S4_ROOT_GATE_TEST_LOADED' ) && ! defined( 'SCRAPER4_NO_RENDER' ), 'The inline font boot does not load scraper4.php' );
ck( strpos( $html, 'appFontVars' ) !== false && strpos( $html, 'scraperFontBoot' ) === false, 'The plugin font registry is used' );

echo "Root gate tests passed\n";
