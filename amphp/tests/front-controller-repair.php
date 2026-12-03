<?php
// The web server needs index.php before any request reaches WordPress; verify the plugin restores it safely.
$root = sys_get_temp_dir() . '/amphp-front-' . uniqid();
mkdir( $root );
file_put_contents( $root . '/wp-blog-header.php', '<?php echo "HEADER-OK\n";' );
ini_set( 'error_log', $root . '/error.log' );
define( 'ABSPATH', $root . '/' );
define( 'MINUTE_IN_SECONDS', 60 );
$GLOBALS['opts'] = array( 'permalink_structure' => '/%postname%/' );
$GLOBALS['transients'] = array(); $GLOBALS['flushed'] = 0; $GLOBALS['disable_repair'] = false; $GLOBALS['admin'] = true;
function register_activation_hook( ...$args ) {}
function register_deactivation_hook( ...$args ) {}
function add_action( ...$args ) {}
function did_action( $name ) { return false; }
function get_option( $key, $default = false ) { return $GLOBALS['opts'][ $key ] ?? $default; }
function apply_filters( $tag, $value ) { return ( 'amphp_auto_restore_front_controller' === $tag && $GLOBALS['disable_repair'] ) ? false : $value; }
function wp_generate_password( $length = 12, $special = true, $extra = false ) { return substr( str_repeat( uniqid(), 4 ), 0, $length ); }
function get_transient( $key ) { return $GLOBALS['transients'][ $key ] ?? false; }
function set_transient( $key, $value, $exp = 0 ) { $GLOBALS['transients'][ $key ] = $value; return true; }
function flush_rewrite_rules( $hard = true ) { $GLOBALS['flushed']++; file_put_contents( ABSPATH . '.htaccess', "# BEGIN WordPress\n# END WordPress\n" ); }
function current_user_can( $cap ) { return $GLOBALS['admin']; }
function esc_html( $text ) { return htmlspecialchars( (string) $text, ENT_QUOTES, 'UTF-8' ); }
require dirname( __DIR__ ) . '/agent.php';
function check_front( $test, $message ) { if ( ! $test ) throw new RuntimeException( $message ); }
function parses( $code ) { try { token_get_all( $code, TOKEN_PARSE ); return true; } catch ( ParseError $e ) { return false; } }
$c = 'Scraper_Auto_Shop_Plugin';

// 1. A missing front controller is restored with the standard WordPress file and really runs.
$status = $c::front_controller_status();
check_front( ! $status['index_php'] && $status['wp_blog_header'] && $status['root_writable'] && ! $status['htaccess'], 'Initial status' );
$c::maybe_restore_front_controller();
check_front( is_file( $root . '/index.php' ), 'index.php restored' );
$source = file_get_contents( $root . '/index.php' );
check_front( $source === $c::front_controller_source(), 'Standard source written' );
check_front( 0 === strpos( $source, '<?php' ) && parses( $source ), 'Restored file is valid PHP' );
check_front( false === strpos( $source, '<?php' ) || false === strpos( substr( $source, 5 ), '<?php' ), 'Single PHP tag' );
check_front( array() === glob( $root . '/index.php.amphp-*' ), 'No temporary files left behind' );
check_front( strpos( (string) @file_get_contents( $root . '/error.log' ), 'restored the missing WordPress front controller' ) !== false, 'Restore is logged' );
ob_start(); include $root . '/index.php'; $out = ob_get_clean();
check_front( "HEADER-OK\n" === $out && defined( 'WP_USE_THEMES' ) && WP_USE_THEMES, 'Restored front controller loads wp-blog-header.php' );
$status = $c::front_controller_status();
check_front( $status['index_php'] && $status['index_php_readable'], 'Status reports the restored file' );

// 2. Pretty permalinks: a missing rewrite file is regenerated once, then rate-limited.
check_front( 1 === $GLOBALS['flushed'] && is_file( $root . '/.htaccess' ), 'Rewrite file regenerated once' );
check_front( $c::front_controller_status()['htaccess_wordpress'], 'Rewrite file carries the WordPress block' );
unlink( $root . '/.htaccess' );
$c::maybe_restore_front_controller();
check_front( 1 === $GLOBALS['flushed'], 'Repeated rewrite repair is rate-limited' );
$GLOBALS['transients'] = array(); $GLOBALS['opts']['permalink_structure'] = '';
$c::maybe_restore_front_controller();
check_front( 1 === $GLOBALS['flushed'] && ! is_file( $root . '/.htaccess' ), 'No rewrite file for plain permalinks' );

// 3. An existing front controller is never overwritten.
file_put_contents( $root . '/index.php', '<?php // custom' );
$c::maybe_restore_front_controller();
check_front( '<?php // custom' === file_get_contents( $root . '/index.php' ), 'Existing file untouched' );

// 4. The repair can be switched off with the filter.
unlink( $root . '/index.php' ); $GLOBALS['disable_repair'] = true;
$c::maybe_restore_front_controller();
check_front( ! file_exists( $root . '/index.php' ), 'Filter disables the repair' );
$GLOBALS['disable_repair'] = false;

// 5. A broken symlink is an intentional layout, not a missing file.
if ( @symlink( $root . '/missing-target.php', $root . '/index.php' ) ) {
	$c::maybe_restore_front_controller();
	check_front( is_link( $root . '/index.php' ), 'Symlink left untouched' );
	unlink( $root . '/index.php' );
}

// 6. Without wp-blog-header.php nothing is written (the restored file would fatal).
rename( $root . '/wp-blog-header.php', $root . '/wp-blog-header.php.bak' );
$c::maybe_restore_front_controller();
check_front( ! file_exists( $root . '/index.php' ), 'No front controller without wp-blog-header.php' );
rename( $root . '/wp-blog-header.php.bak', $root . '/wp-blog-header.php' );

// 7. A read-only root cannot be repaired and the administrator is told.
chmod( $root, 0555 );
$c::maybe_restore_front_controller();
check_front( ! file_exists( $root . '/index.php' ), 'Read-only root is not modified' );
chmod( $root, 0755 );
ob_start(); $c::maybe_print_front_controller_notice(); $notice = ob_get_clean();
check_front( strpos( $notice, 'notice-error' ) !== false && strpos( $notice, 'index.php' ) !== false, 'Administrator notice' );
$GLOBALS['admin'] = false;
ob_start(); $c::maybe_print_front_controller_notice(); check_front( '' === ob_get_clean(), 'No notice for other users' );
$GLOBALS['admin'] = true;

// 8. The notice disappears once the front controller is back.
$c::maybe_restore_front_controller();
check_front( is_file( $root . '/index.php' ), 'Repaired after the root became writable again' );
ob_start(); $c::maybe_print_front_controller_notice(); check_front( '' === ob_get_clean(), 'No notice after repair' );

foreach ( glob( $root . '/*' ) ?: array() as $file ) { @unlink( $file ); }
@rmdir( $root );
echo "Front controller repair tests passed\n";
