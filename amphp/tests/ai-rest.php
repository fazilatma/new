<?php
/**
 * Assistant diagnostics and test endpoints (v13.3.49):
 * provider shapes, error reporting, time budget, fallback chain, key choice,
 * REST routes, and the data-file exposure check. No real outbound request is made.
 */
define( 'ABSPATH', __DIR__ );
$GLOBALS['fixture_dir'] = sys_get_temp_dir() . '/amphp-ai-rest-' . uniqid();
mkdir( $GLOBALS['fixture_dir'] );
$GLOBALS['opts'] = array();
$GLOBALS['posts'] = array();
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
function wp_safe_remote_get( $url, $args ) { $GLOBALS['gets'][] = array( $url, $args ); return array( 'status' => 404, 'body' => '' ); }
function wp_remote_get( $url, $args ) {
    $GLOBALS['gets'][] = array( $url, $args );
    $status = ( strpos( $url, '.s4-user-access.json' ) !== false ) ? 403 : 200;
    return array( 'status' => $status, 'body' => '{}', 'headers' => array( 'content-type' => 'application/json' ) );
}
function wp_remote_post( $url, $args ) {
    $GLOBALS['posts'][] = array( $url, $args );
    if ( isset( $GLOBALS['post_handler'] ) ) { return call_user_func( $GLOBALS['post_handler'], $url, $args ); }
    return $GLOBALS['post'];
}

require dirname( __DIR__ ) . '/agent.php';

function ck( $ok, $msg ) { if ( ! $ok ) { throw new RuntimeException( $msg ); } }
function sent_body( $i ) { return json_decode( $GLOBALS['posts'][ $i ][1]['body'], true ); }
function ok_post( $text ) { return array( 'status' => 200, 'body' => json_encode( array( 'choices' => array( array( 'message' => array( 'content' => $text ) ) ) ) ) ); }
function err_post( $status, $message ) { return array( 'status' => $status, 'body' => json_encode( array( 'error' => array( 'message' => $message ) ) ) ); }
function cf_post( $text ) { return array( 'status' => 200, 'body' => json_encode( array( 'success' => true, 'result' => array( 'response' => $text ) ) ) ); }

// --- fixtures -----------------------------------------------------------------
$dir = $GLOBALS['fixture_dir'] . '/';
$gemini_key = 'AIzaSyTESTKEYTESTKEYTESTKEY';
$mistral_key1 = 'mistral-test-key-0000000001';
$mistral_key2 = 'mistral-test-key-0000000002';
file_put_contents( $dir . 'connections.json', json_encode( array(
    'ai_selected_provider' => 'gemini',
    'ai_selected_model'    => 'gemini-3.5-flash-lite',
    'ai_candidates'        => array(
        array( 'provider' => 'gemini', 'model' => 'gemini-3.5-flash-lite' ),
        array( 'provider' => 'mistral', 'model' => 'mistral-small-latest' ),
        array( 'provider' => 'cloudflare', 'model' => '@cf/ibm-granite/granite-4.0-h-micro' ),
    ),
    'ai_master_fallbacks'  => array( 'mistral::mistral-small-latest' ),
    'worker_token'         => 'wt_0123456789abcdef',
    'telegram_bot_token'   => '123456789:AAHtesttoken',
) ) );
file_put_contents( $dir . 'ai_votes.json', json_encode( array(
    'master'      => 'gemini::gemini-3.5-flash-lite',
    'auto_master' => 'gemini::gemini-3.5-flash-lite',
    'pin'         => '',
    'fallbacks'   => array(),
    'scores'      => array( 'gemini::gemini-3.5-flash-lite' => array( 'wins' => 3, 'losses' => 1, 'votes' => 4 ) ),
) ) );
/** Provider file whose scraper tests are $age seconds old. */
function write_providers( $age ) {
    $at = gmdate( 'c', time() - $age );
    $epoch = time() - $age;
    $providers = array(
        'gemini' => array(
            'id' => 'gemini', 'name' => 'Google AI Studio / Gemini', 'vendor' => 'gemini', 'enabled' => true,
            'url' => 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
            'apiKeys' => array( array( 'id' => 'g1', 'key' => 'AIzaSyTESTKEYTESTKEYTESTKEY', 'enabled' => true, 'label' => 'کلید ۱' ) ),
            'models' => array( array(
                'id' => 'gemini-3.5-flash-lite', 'name' => 'Gemini 3.5 Flash Lite', 'tested' => true, 'available' => false, 'rateLimited' => false,
                'testDetails' => array( 'status' => 429, 'error' => 'You exceeded your current quota', 'via' => 'direct', 'latencyMs' => 41000, 'testedAt' => $at ),
                'testStats' => array( 'runs' => 33, 'ok_runs' => 0, 'fail_runs' => 33, 'streak_ok' => 0, 'streak_fail' => 33, 'avg_latency_ms' => 120000, 'last_ok_at' => 0, 'last_tested_at' => $epoch ),
            ) ),
        ),
        'mistral' => array(
            'id' => 'mistral', 'name' => 'Mistral AI', 'vendor' => 'mistral', 'enabled' => true,
            'url' => 'https://api.mistral.ai/v1/chat/completions', 'apiKey' => 'mistral-test-key-0000000001',
            'apiKeys' => array(
                array( 'id' => 'k1', 'key' => 'mistral-test-key-0000000001', 'enabled' => true, 'label' => 'کلید ۱' ),
                array( 'id' => 'k2', 'key' => 'mistral-test-key-0000000002', 'enabled' => true, 'label' => 'کلید ۲' ),
            ),
            'models' => array( array(
                'id' => 'mistral-small-latest', 'name' => 'Mistral Small', 'available' => false, 'rateLimited' => true,
                'testDetails' => array( 'status' => 429, 'error' => 'Rate limit exceeded', 'via' => 'direct', 'latencyMs' => 5389, 'testedAt' => $at ),
                'keyTests' => array(
                    'k1' => array( 'tested' => true, 'available' => false, 'status' => 429, 'error' => 'Rate limit exceeded', 'testedAt' => $at ),
                    'k2' => array( 'tested' => true, 'available' => true, 'status' => 200, 'error' => '', 'testedAt' => $at ),
                ),
                'testStats' => array( 'runs' => 33, 'ok_runs' => 13, 'fail_runs' => 20, 'last_ok_at' => $epoch, 'last_tested_at' => $epoch ),
            ) ),
        ),
        'cloudflare' => array(
            'id' => 'cloudflare', 'name' => 'Cloudflare Workers AI', 'vendor' => 'cloudflare', 'enabled' => true,
            'url' => 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/run/',
            'apiKeys' => array( array( 'id' => 'c1', 'key' => 'cf-key-one-0123456789', 'enabled' => true ), array( 'id' => 'c2', 'key' => 'cf-key-two-0123456789', 'enabled' => false ) ),
            'models' => array( array(
                'id' => '@cf/ibm-granite/granite-4.0-h-micro', 'name' => 'granite', 'available' => false,
                'testDetails' => array( 'status' => 401, 'error' => 'Authentication error', 'latencyMs' => 3500, 'testedAt' => $at ),
                'keyTests' => array( 'c1' => array( 'tested' => true, 'available' => true, 'status' => 200, 'error' => '', 'testedAt' => $at ) ),
            ) ),
        ),
    );
    file_put_contents( $GLOBALS['fixture_dir'] . '/ai_providers.json', json_encode( $providers ) );
    return $providers;
}
$providers = write_providers( 3600 );
file_put_contents( $dir . 'chat_threads.json', json_encode( array(
    array( 'id' => 't1', 'messages' => array(
        array( 'sender' => 'customer', 'sender_name' => 'علی', 'text' => 'قیمت مانتو چنده؟', 'timestamp' => 1796310000 ),
        array( 'sender' => 'ai', 'sender_name' => 'پشتیبان هوشمند (پاسخ محلی فروشگاه)', 'text' => 'پاسخ محلی', 'timestamp' => 1796310001 ),
    ) ),
    array( 'id' => 't2', 'customer_phone' => '09123456789', 'messages' => array(
        array( 'sender' => 'customer', 'sender_name' => 'سارا', 'text' => 'سلام', 'timestamp' => 1796310100 ),
    ) ),
) ) );
file_put_contents( $dir . 'profiles.json', json_encode( array( 'a' => array( 'products' => array(
    array( 'key-a', array( 'title' => 'مانتو آبی', 'link' => 'https://shop.example/item', 'price' => 1 ) ),
) ) ) ) );

$P = 'Scraper_Auto_Shop_Plugin';
$messages = array( array( 'role' => 'system', 'content' => 'سیستم' ), array( 'role' => 'user', 'content' => 'سلام' ) );
$key_aware = function ( $url, $args ) use ( $mistral_key2 ) {
    $auth = (string) ( $args['headers']['Authorization'] ?? '' );
    if ( strpos( $url, 'mistral.ai' ) !== false ) {
        return 'Bearer ' . $mistral_key2 === $auth ? ok_post( 'پاسخ میسترال' ) : err_post( 429, 'Rate limit exceeded' );
    }
    if ( strpos( $url, 'cloudflare.com' ) !== false ) { return cf_post( 'پاسخ کلادفلر' ); }
    return err_post( 403, 'Access denied by security policy.' );
};

// --- 1) OpenAI-compatible success and request shape ------------------------------
$GLOBALS['post'] = ok_post( '  سلام، چطور کمک کنم؟  ' );
$GLOBALS['posts'] = array();
$r = $P::ai_http_request( 'https://openrouter.ai/api/v1', 'sk-test-1234567890123456', 'x/y', array( 'messages' => $messages, 'max_tokens' => 50 ), 'فروشگاه' );
ck( $r['ok'] && $r['text'] === 'سلام، چطور کمک کنم؟' && $r['stage'] === 'ok' && $r['http'] === 200 && $r['shape'] === 'openai', 'OpenAI success' );
ck( $GLOBALS['posts'][0][0] === 'https://openrouter.ai/api/v1/chat/completions', 'Base URL gets /chat/completions' );
ck( $GLOBALS['posts'][0][1]['sslverify'] === true, 'TLS verification is on' );
ck( $GLOBALS['posts'][0][1]['timeout'] === 28, 'Default timeout' );
ck( $GLOBALS['posts'][0][1]['headers']['Authorization'] === 'Bearer sk-test-1234567890123456', 'Bearer header' );
ck( sent_body( 0 )['model'] === 'x/y' && sent_body( 0 )['max_tokens'] === 50, 'Model and options are sent' );
ck( $GLOBALS['opts']['amphp_ai_last_ok']['model'] === 'x/y', 'Success is recorded' );

// --- 2) provider errors are returned, scrubbed and recorded ------------------------
$GLOBALS['post'] = err_post( 403, 'Access denied by security policy.' );
$r = $P::ai_http_request( 'https://openrouter.ai/api/v1/chat/completions', 'sk-test-1234567890123456', 'x', array() );
ck( ! $r['ok'] && $r['stage'] === 'provider' && $r['http'] === 403 && strpos( $r['error'], 'Access denied' ) !== false, 'Provider error' );
ck( $GLOBALS['opts']['amphp_ai_last_error']['context'] === 'provider', 'Failure is recorded' );
ck( strpos( json_encode( $GLOBALS['opts']['amphp_ai_last_error'] ), 'sk-test' ) === false, 'No key in the record' );
$GLOBALS['post'] = err_post( 401, 'Invalid key sk-or-v1-abcdef0123456789abcdef for this model' );
$r = $P::ai_http_request( 'https://openrouter.ai/api/v1/chat/completions', 'sk-or-v1-abcdef0123456789abcdef', 'x', array() );
ck( strpos( $r['error'], 'sk-or-v1-abcdef' ) === false && strpos( $r['error'], '[redacted]' ) !== false, 'Keys inside provider messages are scrubbed' );
$GLOBALS['post'] = err_post( 401, 'API key not valid: AIzaSyTESTKEYTESTKEYTESTKEY' );
$r = $P::ai_http_request( 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', $gemini_key, 'x', array() );
ck( strpos( $r['error'], 'AIzaSy' ) === false, 'Gemini keys are scrubbed' );

// --- 3) transport failure and non-JSON body ------------------------------------------
$GLOBALS['post'] = new WP_Error( 'http_request_failed', 'cURL error 28: Operation timed out after 28000 milliseconds' );
$r = $P::ai_http_request( 'https://api.mistral.ai/v1/chat/completions', $mistral_key1, 'm', array() );
ck( ! $r['ok'] && $r['stage'] === 'transport' && $r['http'] === 0 && strpos( $r['error'], 'timed out' ) !== false, 'Transport failure' );
$GLOBALS['post'] = array( 'status' => 502, 'body' => '<html>Bad Gateway</html>' );
$r = $P::ai_http_request( 'https://api.mistral.ai/v1/chat/completions', $mistral_key1, 'm', array() );
ck( ! $r['ok'] && $r['stage'] === 'bad_body' && $r['http'] === 502, 'Non-JSON body' );
$GLOBALS['post'] = array( 'status' => 200, 'body' => json_encode( array( 'choices' => array( array( 'message' => array( 'content' => '<think>hidden</think>پاسخ' ) ) ) ) ) );
$r = $P::ai_http_request( 'https://api.mistral.ai/v1/chat/completions', $mistral_key1, 'm', array() );
ck( $r['ok'] && $r['text'] === 'پاسخ', 'Think blocks are removed' );

// --- 4) Cloudflare Workers AI (/ai/run) ----------------------------------------------
$GLOBALS['post'] = cf_post( 'پاسخ کلادفلر' );
$GLOBALS['posts'] = array();
$r = $P::ai_http_request( 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/run/', 'cf-key-one-0123456789', '@cf/ibm-granite/granite-4.0-h-micro', array( 'messages' => $messages ) );
ck( $r['ok'] && $r['text'] === 'پاسخ کلادفلر' && $r['shape'] === 'cloudflare', 'Cloudflare result.response' );
ck( $GLOBALS['posts'][0][0] === 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/run/@cf/ibm-granite/granite-4.0-h-micro', 'Model is appended to /ai/run/' );
ck( ! isset( sent_body( 0 )['model'] ) && isset( sent_body( 0 )['messages'] ), 'No model field in the body' );
$GLOBALS['post'] = array( 'status' => 401, 'body' => json_encode( array( 'result' => null, 'success' => false, 'errors' => array( array( 'code' => 10000, 'message' => 'Authentication error' ) ) ) ) );
$r = $P::ai_http_request( 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/run/@cf/x/y', 'cf-key-two-0123456789', '@cf/x/y', array() );
ck( ! $r['ok'] && $r['stage'] === 'provider' && $r['error'] === 'Authentication error', 'Cloudflare error shape' );

// --- 5) Gemini: base URL and native :generateContent -----------------------------------
$GLOBALS['post'] = ok_post( 'پاسخ جمینای' );
$GLOBALS['posts'] = array();
$r = $P::ai_http_request( 'https://generativelanguage.googleapis.com/v1beta', $gemini_key, 'gemini-3.5-flash-lite', array( 'messages' => $messages ) );
ck( $r['ok'] && $GLOBALS['posts'][0][0] === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'Gemini base URL uses the OpenAI-compatible route' );
$GLOBALS['post'] = array( 'status' => 200, 'body' => json_encode( array( 'candidates' => array( array( 'content' => array( 'parts' => array( array( 'text' => 'پاسخ ' ), array( 'text' => 'نیتیو' ) ) ) ) ) ) ) );
$GLOBALS['posts'] = array();
$r = $P::ai_http_request( 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' . $gemini_key, $gemini_key, 'gemini-3.5-flash-lite', array( 'messages' => $messages, 'max_tokens' => 40, 'temperature' => 0.3 ) );
ck( $r['ok'] && $r['text'] === 'پاسخ نیتیو' && $r['shape'] === 'gemini', 'Gemini native response' );
$body = sent_body( 0 );
ck( $body['contents'][0]['role'] === 'user' && $body['contents'][0]['parts'][0]['text'] === 'سلام', 'Gemini contents' );
ck( $body['systemInstruction']['parts'][0]['text'] === 'سیستم', 'Gemini system instruction' );
ck( $body['generationConfig']['maxOutputTokens'] === 40 && $body['generationConfig']['temperature'] === 0.3, 'Gemini generation config' );
ck( $GLOBALS['posts'][0][1]['headers']['x-goog-api-key'] === $gemini_key && ! isset( $GLOBALS['posts'][0][1]['headers']['Authorization'] ), 'Gemini key header' );
ck( $r['endpoint'] === 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', 'Endpoint is reported without the query string' );

// --- 6) master model, key choice, fallback list and the chat chain ---------------------
ck( file_exists( plugin_dir_path( __FILE__ ) . 'connections.json' ) && file_exists( plugin_dir_path( __FILE__ ) . 'ai_votes.json' ) && file_exists( plugin_dir_path( __FILE__ ) . 'ai_providers.json' ), 'Fixture files are in the plugin directory' );
$settings = $P::get_settings();
$master = $P::get_scraper_master_ai_model( $settings );
ck( $master['key'] === 'gemini::gemini-3.5-flash-lite' && $master['model_id'] === 'gemini-3.5-flash-lite', 'Master key' );
ck( $master['endpoint'] === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'Master endpoint' );
ck( $master['api_key'] === $gemini_key, 'Master key resolved from apiKeys' );
ck( $P::assistant_model_keys( $providers['mistral'], 'mistral-small-latest' ) === array( $mistral_key2, $mistral_key1 ), 'The key that passed the test comes first' );
ck( $P::assistant_model_keys( $providers['mistral'], 'other-model' ) === array( $mistral_key1, $mistral_key2 ), 'An untested model keeps the stored order' );
ck( $P::assistant_model_keys( $providers['cloudflare'], '@cf/ibm-granite/granite-4.0-h-micro' ) === array( 'cf-key-one-0123456789' ), 'Disabled keys are skipped' );
ck( $P::assistant_model_keys( null, 'x', 'custom-key-123' ) === array( 'custom-key-123' ), 'Custom key' );
$fallbacks = $P::get_scraper_ai_fallback_models( $settings, $master['key'] );
ck( count( $fallbacks ) === 2 && $fallbacks[0]['key'] === 'mistral::mistral-small-latest' && $fallbacks[1]['key'] === 'cloudflare::@cf/ibm-granite/granite-4.0-h-micro', 'Both models with a working key are fallbacks' );

$GLOBALS['post_handler'] = $key_aware;
$GLOBALS['posts'] = array();
$r = $P::call_ai_api( $master, 'سلام', 'کاربر', $settings, true );
ck( is_array( $r ) && $r['ok'] === true && $r['text'] === 'پاسخ میسترال', 'Fallback answers when the master is known to be down' );
ck( $r['attempts'] === 2 && count( $GLOBALS['posts'] ) === 1, 'Master is skipped, one fallback call' );
ck( $r['attempt_log'][0]['path'] === 'master' && $r['attempt_log'][0]['stage'] === 'skipped', 'Skipped master is logged' );
ck( $r['attempt_log'][1]['path'] === 'fallback1' && $r['attempt_log'][1]['model'] === 'mistral::mistral-small-latest' && $r['attempt_log'][1]['ok'] === true, 'Fallback is logged' );
ck( $GLOBALS['posts'][0][1]['timeout'] <= 25 && $GLOBALS['posts'][0][1]['headers']['Authorization'] === 'Bearer ' . $mistral_key2, 'The key that passed the test is used' );
ck( sent_body( 0 )['model'] === 'mistral-small-latest', 'Fallback uses its own model' );
ck( $P::call_ai_api( $master, 'سلام', 'کاربر', $settings ) === 'پاسخ میسترال', 'Plain call returns the text' );

$GLOBALS['post_handler'] = function ( $url, $args ) {
    return strpos( $url, 'cloudflare.com' ) !== false ? cf_post( 'پاسخ کلادفلر' ) : err_post( 429, 'Rate limit exceeded' );
};
$GLOBALS['posts'] = array();
$r = $P::call_ai_api( $master, 'سلام', 'کاربر', $settings, true );
ck( $r['ok'] === true && $r['text'] === 'پاسخ کلادفلر', 'Second fallback answers' );
ck( $r['attempts'] === 4 && count( $GLOBALS['posts'] ) === 3, 'Master skipped, two keys of fallback 1, fallback 2' );
ck( $r['attempt_log'][1]['path'] === 'fallback1' && $r['attempt_log'][2]['path'] === 'fallback1#key2' && $r['attempt_log'][3]['path'] === 'fallback2', 'Attempt order' );

// A stale verdict is not trusted: the master is tried once.
write_providers( 3 * 24 * 3600 );
$P::assistant_forget_providers_cache();
$master = $P::get_scraper_master_ai_model( $settings );
$GLOBALS['post_handler'] = $key_aware;
$GLOBALS['posts'] = array();
$r = $P::call_ai_api( $master, 'سلام', 'کاربر', $settings, true );
ck( $r['ok'] === true && $r['text'] === 'پاسخ میسترال' && $r['attempts'] === 2 && count( $GLOBALS['posts'] ) === 2, 'Stale verdict: master is tried once, then the fallback' );
ck( $GLOBALS['posts'][0][0] === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' && $GLOBALS['posts'][0][1]['timeout'] === 15, 'Master call and timeout' );
ck( $r['attempt_log'][0]['http'] === 403 && strpos( $r['attempt_log'][0]['error'], 'Access denied' ) !== false, 'Master failure is logged' );
ck( $GLOBALS['posts'][1][1]['timeout'] <= 25, 'Fallback timeout' );

$GLOBALS['post_handler'] = function ( $url, $args ) {
    return strpos( $url, 'mistral.ai' ) !== false ? ok_post( 'پاسخ میسترال' ) : new WP_Error( 'http_request_failed', 'cURL error 28: Operation timed out' );
};
$GLOBALS['posts'] = array();
$r = $P::call_ai_api( $master, 'سلام', 'کاربر', $settings, true );
ck( $r['ok'] === true && $r['attempts'] === 2, 'Timeout falls through to the fallback' );
$master_calls = array_filter( $GLOBALS['posts'], function ( $p ) { return strpos( $p[0], 'generativelanguage' ) !== false; } );
ck( count( $master_calls ) === 1, 'A timeout is not retried on the master model' );

$GLOBALS['filters']['amphp_ai_total_budget'] = function ( $v ) { return 5.0; };
$GLOBALS['post_handler'] = function ( $url, $args ) { usleep( 3500000 ); return err_post( 403, 'slow' ); };
$GLOBALS['posts'] = array();
$r = $P::call_ai_api( $master, 'سلام', 'کاربر', $settings, true );
ck( $r['ok'] === false && $r['attempts'] === 1 && count( $GLOBALS['posts'] ) === 1, 'No fallback once the budget is used up' );
unset( $GLOBALS['filters']['amphp_ai_total_budget'] );
ck( $P::ai_chat_timeout( $master ) === 15 && $P::ai_total_budget() === 40.0, 'Default budget' );
write_providers( 3600 );
$P::assistant_forget_providers_cache();
$master = $P::get_scraper_master_ai_model( $settings );

// --- 7) REST routes and permissions -------------------------------------------------------
$GLOBALS['routes'] = array();
$P::register_diagnostic_routes();
foreach ( array( '/diagnostics/dashboard', '/diagnostics/storefront', '/diagnostics/assistant', '/diagnostics/security', '/ai/status', '/ai/test' ) as $route ) {
    ck( isset( $GLOBALS['routes'][ 'amphp/v1' . $route ] ), 'Route registered: ' . $route );
}
ck( $GLOBALS['routes']['amphp/v1/ai/status']['methods'] === 'GET' && $GLOBALS['routes']['amphp/v1/ai/test']['methods'] === 'POST', 'Methods' );
$perm = $GLOBALS['routes']['amphp/v1/ai/test']['permission_callback'];
$GLOBALS['caps'] = array();
ck( $perm() === false, 'Test route is closed without manage_options' );
$GLOBALS['caps'] = array( 'manage_options' => true );
ck( $perm() === true && $GLOBALS['routes']['amphp/v1/ai/status']['permission_callback']() === true, 'Routes need manage_options' );
ck( $GLOBALS['routes']['amphp/v1/ai/status']['callback'] === array( $P, 'rest_diagnostic_assistant' ), 'Status callback' );

// --- 8) POST /ai/test ------------------------------------------------------------------------
$GLOBALS['post_handler'] = $key_aware;
$response = $P::rest_ai_test( new WP_REST_Request( array( 'message' => 'قیمت مانتو چنده؟' ) ) );
$data = $response->get_data();
ck( $response->get_status() === 200 && $data['check'] === 'assistant_test' && $data['message'] === 'قیمت مانتو چنده؟', 'Test response' );
ck( $data['master']['key'] === 'gemini::gemini-3.5-flash-lite' && $data['master']['api_key_set'] === true, 'Test master' );
ck( $data['ok'] === true && $data['reply'] === 'پاسخ میسترال' && $data['result']['attempts'] === 2, 'Test reply' );
ck( $data['result']['attempt_log'][0]['stage'] === 'skipped' && $data['result']['timeout_s'] === 15 && $data['result']['budget_s'] === 40.0, 'Test attempt log' );
ck( strpos( $response->get_headers()['Cache-Control'], 'no-store' ) !== false, 'Test response is not cached' );
$json = json_encode( $data, JSON_UNESCAPED_UNICODE );
ck( strpos( $json, 'AIzaSy' ) === false && strpos( $json, 'mistral-test-key' ) === false, 'No key in the test response' );
$GLOBALS['post_handler'] = function ( $url, $args ) { return err_post( 429, 'Rate limit exceeded' ); };
$data = $P::rest_ai_test( new WP_REST_Request() )->get_data();
ck( $data['ok'] === false && $data['message'] === 'سلام' && $data['result']['error'] === 'Rate limit exceeded' && $data['result']['attempts'] === 4, 'Failing test reports the provider error' );
ck( is_string( $data['local_fallback_reply'] ) && $data['local_fallback_reply'] !== '', 'Failing test shows the local reply the customer gets' );
ck( strpos( json_encode( $data, JSON_UNESCAPED_UNICODE ), 'AIzaSy' ) === false, 'No key in the failing test response' );

// --- 9) GET /ai/status (and /diagnostics/assistant) --------------------------------------------
$GLOBALS['post_handler'] = function ( $url, $args ) { return err_post( 403, 'Access denied by security policy.' ); };
$d = $P::rest_diagnostic_assistant( new WP_REST_Request( null, array( 'probe' => '1' ) ) );
ck( $d['ok'] === true && $d['check'] === 'assistant' && $d['version'] === $P::VERSION, 'Status response' );
ck( $d['master']['model_id'] === 'gemini-3.5-flash-lite' && $d['master']['api_key_set'] === true && $d['master']['api_key_length'] === strlen( $gemini_key ), 'Status master' );
ck( $d['master']['endpoint'] === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' && $d['master']['will_try_live'] === true && $d['master']['state'] === 'unavailable', 'Status endpoint and state' );
ck( $d['provider_test']['found'] && $d['provider_test']['usable_key_slots'] === 1 && $d['provider_test']['key_slots'] === 1, 'Status key slots' );
ck( $d['provider_test']['model']['available'] === false && $d['provider_test']['model']['status'] === 429 && $d['provider_test']['stats']['fail_runs'] === 33, 'Status provider test' );
ck( $d['chat']['chat_timeout_s'] === 15 && $d['chat']['total_budget_s'] === 40.0 && $d['chat']['nonce_ok'] === true, 'Status chat settings' );
ck( $d['fallback_models'] === array( 'mistral::mistral-small-latest', 'cloudflare::@cf/ibm-granite/granite-4.0-h-micro' ), 'Status fallback models' );
ck( is_array( $d['probe'] ) && $d['probe']['ok'] === false && $d['probe']['http'] === 403 && $d['probe']['stage'] === 'provider', 'Status probe' );
$codes = array_column( $d['likely_causes'], 'code' );
foreach ( array( 'master_unavailable', 'provider_test_failed', 'provider_slower_than_chat_timeout', 'last_call_failed', 'only_local_replies', 'probe_failed' ) as $code ) {
    ck( in_array( $code, $codes, true ), 'Cause listed: ' . $code );
}
ck( $d['summary'] !== '' && count( $d['fallbacks'] ) === 1 && $d['fallbacks'][0] === 'mistral::mistral-small-latest', 'Status summary and fallbacks' );
ck( $d['recent_chat']['threads_total'] === 2 && $d['recent_chat']['ai_messages'] === 1 && $d['recent_chat']['local_fallbacks'] === 1 && $d['recent_chat']['unanswered'] === 1, 'Status chat outcome' );
$json = json_encode( $d, JSON_UNESCAPED_UNICODE );
ck( strpos( $json, 'AIzaSy' ) === false && strpos( $json, 'mistral-test-key' ) === false && strpos( $json, 'cf-key' ) === false, 'No key in the status response' );
ck( strpos( $json, 'علی' ) === false && strpos( $json, 'سارا' ) === false && strpos( $json, '09123456789' ) === false && strpos( $json, 'مانتو چنده' ) === false, 'No customer data in the status response' );
$before = count( $GLOBALS['posts'] );
$d2 = $P::rest_diagnostic_assistant( new WP_REST_Request() );
ck( $d2['probe'] === null && count( $GLOBALS['posts'] ) === $before, 'No probe without ?probe=1' );

// --- 10) GET /diagnostics/security ----------------------------------------------------------------
$sec = $P::rest_diagnostic_security();
ck( $sec['check'] === 'plugin_data_file_exposure' && $sec['ok'] === false, 'Security check fails while files are public' );
foreach ( array( 'connections.json', 'ai_providers.json', 'chat_threads.json' ) as $name ) {
    ck( in_array( $name, $sec['exposed'], true ), 'Exposed: ' . $name );
}
ck( ! in_array( '.s4-user-access.json', $sec['exposed'], true ) && $sec['files']['.s4-user-access.json']['http_status'] === 403, 'Protected file is not listed' );
ck( in_array( 'gemini.apiKeys[0].key', $sec['files']['ai_providers.json']['secret_fields'], true ) && in_array( 'mistral.apiKey', $sec['files']['ai_providers.json']['secret_fields'], true ), 'Provider key fields are named' );
ck( in_array( 'worker_token', $sec['files']['connections.json']['secret_fields'], true ) && in_array( 'telegram_bot_token', $sec['files']['connections.json']['secret_fields'], true ), 'Connection secret fields are named' );
ck( $sec['files']['chat_threads.json']['chat_threads'] === 2 && $sec['files']['chat_threads.json']['chat_messages'] === 3, 'Chat volume' );
ck( $sec['server']['htaccess'] === false && count( $sec['fix'] ) >= 2, 'Fix instructions' );
$json = json_encode( $sec, JSON_UNESCAPED_UNICODE );
ck( strpos( $json, 'AIzaSy' ) === false && strpos( $json, 'mistral-test-key' ) === false && strpos( $json, 'cf-key' ) === false && strpos( $json, 'wt_0123' ) === false && strpos( $json, 'AAHtest' ) === false, 'No secret value in the security response' );
ck( strpos( $json, '09123456789' ) === false && strpos( $json, 'مانتو چنده' ) === false, 'No customer data in the security response' );

echo "Assistant REST tests passed\n";
