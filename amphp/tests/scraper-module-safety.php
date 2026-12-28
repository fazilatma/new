<?php
define('ABSPATH', __DIR__);
function register_activation_hook(...$args) {} function register_deactivation_hook(...$args) {} function add_action(...$args) {} function did_action($x) { return false; }
function plugin_dir_path($f) { return dirname($f) . '/'; }
function get_option($key, $default = false) { return $default; }
function esc_attr($s) { return htmlspecialchars($s, ENT_QUOTES); } function esc_url($s) { return $s; }
function wp_json_encode($value, $flags = 0) { return json_encode($value, $flags); }
require dirname(__DIR__) . '/agent.php';
function check_safety($v, $msg) { if (!$v) throw new RuntimeException($msg); }
$sentinel = tempnam(sys_get_temp_dir(), 'scraper');
file_put_contents($sentinel, "<?php throw new Exception('standalone scraper was executed');");
check_safety(Scraper_Auto_Shop_Plugin::require_scraper_module($sentinel) === false, 'unsafe module not loaded');
unlink($sentinel);
$html = Scraper_Auto_Shop_Plugin::get_storefront_font_boot_html();
check_safety(is_string($html) && strpos($html, 'font') !== false, 'font fallback rendered');
check_safety(!function_exists('s4AccessLoginPage'), 'font loader did not execute scraper');
$source = file_get_contents(dirname(__DIR__) . '/agent.php');
check_safety(!preg_match('/require(?:_once)?\s*\(?\s*\$scraper(?:_file)?\b/', $source), 'no direct standalone include');
echo "Scraper module safety tests passed\n";
