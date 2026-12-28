<?php
define( 'ABSPATH', __DIR__ );
$GLOBALS['enabled'] = true; $GLOBALS['admin'] = false; $GLOBALS['ajax'] = false; $GLOBALS['status'] = 0; $GLOBALS['home'] = 'https://example.test/store/';
function register_activation_hook(...$args) {} function register_deactivation_hook(...$args) {} function add_action(...$args) {}
function is_admin() { return $GLOBALS['admin']; } function wp_doing_ajax() { return $GLOBALS['ajax']; }
function is_404() { return $GLOBALS['wp_query']->is_404; } function status_header($status) { $GLOBALS['status'] = $status; } function nocache_headers() {}
function home_url($path) { return $GLOBALS['home']; } function wp_parse_url($url, $part) { return parse_url($url, $part); }
function untrailingslashit($value) { return rtrim($value, '/\\'); }
function get_option($key, $default = false) { if ($key === 'scraper_auto_shop_settings') return array('enable_shop_takeover' => $GLOBALS['enabled']); return $default; }
function is_front_page() { return false; } function is_home() { return false; } function is_page($id = null) { return false; } function did_action($name) { return $name === 'wp' ? 1 : 0; }
require dirname(__DIR__) . '/agent.php';
function check($yes, $message) { if (!$yes) throw new RuntimeException($message); }
function run_case($uri, $query, $method, $enabled, $admin, $ajax, $expected) {
 $_SERVER['REQUEST_URI'] = $uri; $_SERVER['REQUEST_METHOD'] = $method; $_GET = $query;
 $GLOBALS['wp_query'] = (object) array('is_404' => true); $GLOBALS['enabled'] = $enabled; $GLOBALS['admin'] = $admin; $GLOBALS['ajax'] = $ajax; $GLOBALS['status'] = 0; unset($GLOBALS['amphp_recovered_storefront_home']);
 Scraper_Auto_Shop_Plugin::maybe_recover_storefront_home_404();
 check($GLOBALS['wp_query']->is_404 === !$expected, "404: $uri");
 check(($GLOBALS['status'] === 200) === $expected, "status: $uri");
 if ($expected) check(Scraper_Auto_Shop_Plugin::is_site_home_request(), "home: $uri");
}
run_case('/store/', array(), 'GET', true, false, false, true);
run_case('/store/?utm_source=a', array('utm_source'=>'a'), 'HEAD', true, false, false, true);
run_case('/store/missing/', array(), 'GET', true, false, false, false);
run_case('/', array(), 'GET', true, false, false, false);
foreach (array('p','page_id','pagename','name','product','product_cat','post_type','s','rest_route','wc-ajax','preview','amphp_sf','paged','page','feed','attachment','attachment_id','error') as $key) run_case('/store/?'.$key.'=1', array($key=>'1'), 'GET', true, false, false, false);
run_case('/store/', array(), 'POST', true, false, false, false);
run_case('/store/', array(), 'GET', false, false, false, false);
run_case('/store/', array(), 'GET', true, true, false, false);
run_case('/store/', array(), 'GET', true, false, true, false);
$GLOBALS['wp_query'] = (object) array('is_404'=>false); $GLOBALS['status']=0; $_SERVER['REQUEST_URI']='/store/'; $_SERVER['REQUEST_METHOD']='GET'; $_GET=array();
Scraper_Auto_Shop_Plugin::maybe_recover_storefront_home_404(); check($GLOBALS['status']===0, 'non-404 untouched');
echo "Storefront home 404 tests passed\n";
