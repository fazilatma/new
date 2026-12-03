<?php
/**
 * Update REST endpoint: registration, permissions, status, immediate update,
 * branch switch, forced reinstall, lock handling and failure reporting.
 *
 * The plugin is loaded from a disposable copy and GitHub is mocked, so nothing
 * outside the temporary directory is touched.
 */
define( 'ABSPATH', __DIR__ );
$dir = sys_get_temp_dir() . '/amphp-update-rest-' . uniqid();
mkdir( $dir ); mkdir( $dir . '/asset/js/storefront', 0777, true );
$agent = file_get_contents( dirname( __DIR__ ) . '/agent.php' );
file_put_contents( $dir . '/agent.php', $agent );
file_put_contents( $dir . '/scraper4.php', '<?php // old scraper' );
file_put_contents( $dir . '/asset/js/storefront/storefront.css', 'old css' );
file_put_contents( $dir . '/profiles.json', 'user data' );

$GLOBALS['opts'] = array(); $GLOBALS['http'] = array(); $GLOBALS['routes'] = array(); $GLOBALS['caps'] = array(); $GLOBALS['purges'] = 0;
$GLOBALS['sha'] = str_repeat( 'a', 40 ); $GLOBALS['sha_b'] = str_repeat( 'b', 40 ); $GLOBALS['fail_file'] = '';
$GLOBALS['new_agent'] = preg_replace( '~^ \* Version: [0-9.]+$~m', ' * Version: 13.9.9', $agent, 1 );

function add_action( ...$args ) {}
function did_action( $name ) { return false; }
function register_activation_hook( ...$args ) {}
function register_deactivation_hook( ...$args ) {}
function plugin_dir_path( $file ) { return dirname( $file ) . '/'; }
function wp_cache_flush() { $GLOBALS['purges']++; }
function get_option( $key, $default = false ) { return $GLOBALS['opts'][ $key ] ?? $default; }
function update_option( $key, $value, $autoload = null ) { $GLOBALS['opts'][ $key ] = $value; return true; }
function add_option( $key, $value, $deprecated = '', $autoload = null ) { if ( isset( $GLOBALS['opts'][ $key ] ) ) { return false; } $GLOBALS['opts'][ $key ] = $value; return true; }
function delete_option( $key ) { unset( $GLOBALS['opts'][ $key ] ); }
function wp_next_scheduled( $hook ) { return false; }
function wp_clear_scheduled_hook( $hook ) {}
function wp_schedule_event( ...$args ) {}
function register_rest_route( $namespace, $route, $args ) { $GLOBALS['routes'][ $namespace . $route ] = $args; }
function current_user_can( $cap ) { return ! empty( $GLOBALS['caps'][ $cap ] ); }
function rest_url( $path = '' ) { return 'https://example.test/wp-json/' . ltrim( (string) $path, '/' ); }
function wp_unslash( $value ) { return is_string( $value ) ? stripslashes( $value ) : $value; }
function sanitize_text_field( $value ) { return trim( preg_replace( '/[\r\n\t ]+/', ' ', strip_tags( (string) $value ) ) ); }
class WP_Error {
    private $code; private $message; private $data;
    function __construct( $code = '', $message = '', $data = '' ) { $this->code = $code; $this->message = $message; $this->data = $data; }
    function get_error_code() { return $this->code; }
    function get_error_message() { return $this->message; }
    function get_error_data() { return $this->data; }
}
function is_wp_error( $value ) { return $value instanceof WP_Error; }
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
function wp_remote_retrieve_response_code( $response ) { return $response['status']; }
function wp_remote_retrieve_body( $response ) { return $response['body']; }
function wp_safe_remote_get( $url, $options ) {
    $GLOBALS['http'][] = array( $url, $options );
    if ( strpos( $url, '/commits/' ) !== false ) {
        if ( strpos( $url, 'no-such-branch' ) !== false ) { return array( 'status' => 404, 'body' => '' ); }
        $sha = strpos( $url, rawurlencode( 'feature/branch' ) ) !== false ? $GLOBALS['sha_b'] : $GLOBALS['sha'];
        return array( 'status' => 200, 'body' => json_encode( array( 'sha' => $sha ) ) );
    }
    if ( $GLOBALS['fail_file'] && strpos( $url, $GLOBALS['fail_file'] ) !== false ) { return array( 'status' => 404, 'body' => '' ); }
    if ( strpos( $url, '/agent.php?' ) !== false ) { return array( 'status' => 200, 'body' => $GLOBALS['new_agent'] ); }
    if ( strpos( $url, '/scraper4.php?' ) !== false ) { return array( 'status' => 200, 'body' => '<?php // new scraper' ); }
    if ( strpos( $url, '/storefront.css?' ) !== false ) { return array( 'status' => 200, 'body' => 'new css' ); }
    return array( 'status' => 404, 'body' => '' );
}
function ck( $ok, $msg ) { if ( ! $ok ) { throw new RuntimeException( $msg ); } }
function request( $json = null, $query = array(), $body = array() ) { return new WP_REST_Request( $json, $query, $body ); }

require $dir . '/agent.php';
$c = 'Scraper_Auto_Shop_Plugin';
ck( $GLOBALS['new_agent'] !== $agent && strpos( $GLOBALS['new_agent'], ' * Version: 13.9.9' ) !== false, 'Fixture version bumped' );
$GLOBALS['opts'][ $c::GITHUB_UPDATE_OPTION ] = array( 'enabled' => false, 'repo' => 'fazilatma/new', 'branch' => 'arena/9c213522-new', 'path' => 'amphp' );

/* Routes and permissions. */
$c::register_update_routes();
ck( count( $GLOBALS['routes'] ) === 1 && isset( $GLOBALS['routes']['amphp/v1/update'] ), 'One route registered' );
$route = $GLOBALS['routes']['amphp/v1/update'];
ck( count( $route ) === 2 && $route[0]['methods'] === 'GET' && $route[1]['methods'] === 'POST', 'GET status and POST update' );
foreach ( $route as $handler ) {
    ck( is_callable( $handler['callback'] ) && is_callable( $handler['permission_callback'] ), 'Callable handlers' );
    ck( ! $handler['permission_callback'](), 'Denied without capabilities' );
    $GLOBALS['caps'] = array( 'manage_options' => true );
    ck( ! $handler['permission_callback'](), 'Denied with manage_options alone' );
    $GLOBALS['caps'] = array( 'update_plugins' => true );
    ck( ! $handler['permission_callback'](), 'Denied with update_plugins alone' );
    $GLOBALS['caps'] = array( 'manage_options' => true, 'update_plugins' => true );
    ck( $handler['permission_callback'](), 'Allowed to an administrator who may update plugins' );
    $GLOBALS['caps'] = array();
}

/* GET: status without any GitHub request. */
$response = $c::rest_update_status( request() );
ck( $response->get_status() === 200, 'Status returns HTTP 200' );
$data = $response->get_data();
ck( $data['ok'] === true && $data['version'] === $c::VERSION, 'Running version reported' );
ck( $data['repo'] === 'fazilatma/new' && $data['branch'] === 'arena/9c213522-new' && $data['path'] === 'amphp', 'Stored configuration reported' );
ck( $data['enabled'] === false && $data['update_running'] === false && $data['next_scheduled'] === null, 'Idle updater' );
ck( in_array( 'agent.php', $data['files'], true ) && in_array( 'scraper4.php', $data['files'], true ) && ! in_array( 'profiles.json', $data['files'], true ), 'Only code files are listed' );
ck( ! isset( $data['remote_sha'] ) && $GLOBALS['http'] === array(), 'Status alone contacts nobody' );
ck( $response->get_headers()['Cache-Control'] === 'no-store, no-cache, must-revalidate, max-age=0', 'Responses are not cached' );

$checked = $c::rest_update_status( request( null, array( 'check' => '1' ) ) )->get_data();
ck( $checked['remote_sha'] === $GLOBALS['sha'] && $checked['update_available'] === true, 'check=1 reports the branch head' );
ck( count( $GLOBALS['http'] ) === 1 && strpos( $GLOBALS['http'][0][0], '/commits/' ) !== false, 'check=1 reads only the head commit' );

/* POST: immediate update, even though the schedule is disabled. */
$response = $c::rest_run_update( request() );
ck( $response->get_status() === 200, 'Update returns HTTP 200' );
$data = $response->get_data();
ck( $data['ok'] === true && $data['status'] === 'updated', 'Update succeeded' );
ck( $data['previous_sha'] === '' && $data['installed_sha'] === $GLOBALS['sha'] && $data['remote_sha'] === $GLOBALS['sha'], 'SHA transition reported' );
ck( $data['files'] === array( 'asset/js/storefront/storefront.css', 'scraper4.php', 'agent.php' ), 'Replaced files reported' );
ck( $data['version'] === $c::VERSION && $data['installed_version'] === '13.9.9', 'Running and installed versions' );
ck( $data['branch'] === 'arena/9c213522-new' && is_int( $data['duration_ms'] ), 'Branch and duration reported' );
ck( file_get_contents( $dir . '/agent.php' ) === $GLOBALS['new_agent'], 'Agent installed' );
ck( file_get_contents( $dir . '/scraper4.php' ) === '<?php // new scraper', 'Scraper installed' );
ck( file_get_contents( $dir . '/asset/js/storefront/storefront.css' ) === 'new css', 'Asset installed' );
ck( file_get_contents( $dir . '/profiles.json' ) === 'user data', 'Site data preserved' );
ck( $GLOBALS['purges'] === 1, 'Caches purged once' );
ck( ! isset( $GLOBALS['opts']['amphp_github_update_lock'] ), 'Lock released' );
ck( $GLOBALS['opts'][ $c::GITHUB_UPDATE_OPTION ]['installed_sha'] === $GLOBALS['sha'], 'Installed SHA stored' );
foreach ( $GLOBALS['http'] as $call ) {
    ck( strpos( $call[0], 'https://api.github.com/repos/fazilatma/new/' ) === 0 && $call[1]['redirection'] === 0, 'Fixed GitHub host, no redirects' );
    if ( strpos( $call[0], '/contents/' ) !== false ) { ck( strpos( $call[0], 'ref=' . $GLOBALS['sha'] ) !== false, 'Files pinned to the commit' ); }
}
ck( $c::rest_update_status( request( null, array( 'check' => '1' ) ) )->get_data()['update_available'] === false, 'Nothing left to update' );

/* POST again: nothing to do. */
$count = count( $GLOBALS['http'] );
$again = $c::rest_run_update( request() )->get_data();
ck( $again['status'] === 'up_to_date' && $again['ok'] === true && $again['files'] === array(), 'Second call is a no-op' );
ck( $again['installed_version'] === '13.9.9', 'Installed version still reported' );
ck( count( $GLOBALS['http'] ) === $count + 1, 'No files downloaded when already up to date' );

/* POST with force: reinstall the same SHA. */
$forced = $c::rest_run_update( request( array( 'force' => true ) ) )->get_data();
ck( $forced['status'] === 'updated' && $forced['previous_sha'] === $GLOBALS['sha'] && $forced['installed_sha'] === $GLOBALS['sha'], 'force reinstalls the same commit' );
ck( $c::rest_run_update( request( null, array(), array( 'force' => '1' ) ) )->get_data()['status'] === 'updated', 'force works from a form body too' );

/* POST with branch: the new branch is checked first, then saved and installed. */
$count = count( $GLOBALS['http'] );
$switched = $c::rest_run_update( request( array( 'branch' => 'feature/branch' ) ) );
ck( $switched->get_status() === 200 && $switched->get_data()['status'] === 'updated', 'Branch switch installs' );
ck( $switched->get_data()['branch'] === 'feature/branch' && $switched->get_data()['installed_sha'] === $GLOBALS['sha_b'], 'New branch head installed' );
ck( $GLOBALS['opts'][ $c::GITHUB_UPDATE_OPTION ]['branch'] === 'feature/branch', 'Branch persisted' );
ck( count( $GLOBALS['http'] ) === $count + 2 + 3, 'Head checked before saving, then the run downloads the files' );
ck( strpos( $GLOBALS['http'][ $count ][0], '/commits/feature%2Fbranch' ) !== false, 'Branch name is URL encoded' );
$same = $c::rest_run_update( request( array( 'branch' => ' feature/branch ' ) ) )->get_data();
ck( $same['status'] === 'up_to_date', 'Re-sending the current branch changes nothing' );

/* Bad branch input never touches the stored configuration. */
$count = count( $GLOBALS['http'] );
$bad = $c::rest_run_update( request( array( 'branch' => '../etc' ) ) );
ck( $bad instanceof WP_Error && $bad->get_error_code() === 'amphp_invalid_branch' && $bad->get_error_data()['status'] === 400, 'Traversal branch rejected' );
$bad_type = $c::rest_run_update( request( array( 'branch' => array( 'x' ) ) ) );
ck( $bad_type instanceof WP_Error && $bad_type->get_error_data()['status'] === 400, 'Non-string branch rejected' );
$missing = $c::rest_run_update( request( array( 'branch' => 'no-such-branch' ) ) );
ck( $missing instanceof WP_Error && $missing->get_error_code() === 'amphp_github_http' && $missing->get_error_data()['status'] === 502, 'Missing branch reported' );
ck( count( $GLOBALS['http'] ) === $count + 1, 'Only the missing branch was looked up' );
ck( $GLOBALS['opts'][ $c::GITHUB_UPDATE_OPTION ]['branch'] === 'feature/branch' && $GLOBALS['opts'][ $c::GITHUB_UPDATE_OPTION ]['installed_sha'] === $GLOBALS['sha_b'], 'Configuration untouched by bad input' );

/* Concurrency: a running update is reported, a stale lock is reclaimed. */
$GLOBALS['opts']['amphp_github_update_lock'] = time();
$count = count( $GLOBALS['http'] );
$busy = $c::rest_run_update( request() );
ck( $busy->get_status() === 409 && $busy->get_data()['status'] === 'busy' && $busy->get_data()['ok'] === false, 'Concurrent update reported' );
ck( count( $GLOBALS['http'] ) === $count, 'No GitHub request while locked' );
ck( $c::rest_update_status( request() )->get_data()['update_running'] === true, 'Status shows the running update' );
$GLOBALS['opts']['amphp_github_update_lock'] = time() - 601;
ck( $c::rest_run_update( request() )->get_data()['status'] === 'up_to_date', 'Stale lock reclaimed' );
ck( ! isset( $GLOBALS['opts']['amphp_github_update_lock'] ), 'Lock released again' );

/* Failure: files stay untouched, the response says so. */
$GLOBALS['fail_file'] = 'agent.php?';
$purges = $GLOBALS['purges'];
$failed = $c::rest_run_update( request( array( 'force' => true ) ) );
ck( $failed->get_status() === 502 && $failed->get_data()['status'] === 'failed' && $failed->get_data()['ok'] === false, 'Failed download reported' );
ck( strpos( $failed->get_data()['message'], 'Update failed:' ) === 0, 'Failure message' );
ck( file_get_contents( $dir . '/agent.php' ) === $GLOBALS['new_agent'] && file_get_contents( $dir . '/scraper4.php' ) === '<?php // new scraper' && file_get_contents( $dir . '/asset/js/storefront/storefront.css' ) === 'new css', 'Files untouched' );
ck( $GLOBALS['purges'] === $purges, 'Failed update does not purge caches' );
ck( ! isset( $GLOBALS['opts']['amphp_github_update_lock'] ), 'Lock released after failure' );
$GLOBALS['fail_file'] = '';

/* Scheduled runs keep their own rules. */
$count = count( $GLOBALS['http'] );
ck( $c::github_update_run()['status'] === 'disabled', 'Scheduled run stays off while disabled' );
ck( count( $GLOBALS['http'] ) === $count, 'Disabled schedule contacts nobody' );
$GLOBALS['opts'][ $c::GITHUB_UPDATE_OPTION ]['path'] = '../etc';
$invalid = $c::rest_run_update( request() );
ck( $invalid->get_status() === 400 && $invalid->get_data()['status'] === 'invalid_config', 'Invalid stored configuration rejected' );
$invalid_check = $c::rest_update_status( request( null, array( 'check' => '1' ) ) );
ck( $invalid_check instanceof WP_Error && $invalid_check->get_error_data()['status'] === 400, 'check=1 rejects an invalid configuration' );
ck( $c::github_update_run( true )['status'] === 'invalid_config', 'Manual run rejects an invalid configuration' );

unlink( $dir . '/agent.php' ); unlink( $dir . '/scraper4.php' ); unlink( $dir . '/profiles.json' ); unlink( $dir . '/asset/js/storefront/storefront.css' );
rmdir( $dir . '/asset/js/storefront' ); rmdir( $dir . '/asset/js' ); rmdir( $dir . '/asset' ); rmdir( $dir );
echo "Update REST endpoint tests passed\n";
