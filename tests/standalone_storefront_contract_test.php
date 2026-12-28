<?php
/**
 * Offline contract checks for the optional WordPress-free storefront.
 *
 * Run with:
 *   php tests/standalone_storefront_contract_test.php
 *
 * The fixture stubs only loadConnections()/loadProfiles(); it never starts
 * WordPress, WooCommerce, a network bridge, or a live Torob request.
 */
declare(strict_types=1);

error_reporting(E_ALL);
ini_set('display_errors', '1');

define('APP_VERSION', '10.779');
$GLOBALS['s4_test_connections'] = [
    'standalone_storefront' => [
        'enabled' => true,
        'scraper_code' => '',
        'currency_symbol' => 'تومان',
        'checkout_show_shipping' => true,
        'payment_adapters' => [
            'zarinpal' => ['enabled' => true, 'bridge_url' => 'https://bridge.test/zarinpal'],
            'zibal' => ['enabled' => false, 'bridge_url' => ''],
            'torobpay' => ['enabled' => true, 'bridge_url' => 'not-a-url'],
            'digipay' => ['enabled' => false, 'bridge_url' => ''],
        ],
    ],
];
$GLOBALS['s4_test_profiles'] = [
    'fixture-profile' => [
        'productsOrder' => ['sku-a', 'sku-b'],
        'products' => [
            ['sku-a', [
                'title' => 'کالای آزمایشی A', 'price' => 125000, 'old_price' => 150000,
                'image' => 'https://img.test/a.jpg', 'url' => 'https://source.test/a',
                'category' => 'آزمایشی', 'in_stock' => true,
            ]],
            ['sku-b', [
                'title' => 'کالای آزمایشی B', 'price' => 0,
                'image' => 'https://img.test/b.jpg', 'in_stock' => false,
            ]],
        ],
    ],
];

function loadConnections(): array { return $GLOBALS['s4_test_connections']; }
function loadProfiles(): array { return $GLOBALS['s4_test_profiles']; }

$_SERVER['HTTP_HOST'] = 'shop.test';
$_SERVER['SCRIPT_NAME'] = '/scraper4.php';
$_SERVER['HTTPS'] = 'on';
$_GET = [];
$_POST = [];

require dirname(__DIR__) . '/standalone-storefront.php';

$checks = 0;
function check_s4(bool $condition, string $message): void {
    global $checks;
    $checks++;
    if (!$condition) throw new RuntimeException('FAIL: ' . $message);
    echo "PASS: {$message}\n";
}

$defaults = s4StandaloneDefaults();
check_s4($defaults['enabled'] === false && $defaults['scraper_code'] === '', 'standalone defaults are explicit and off');
check_s4(s4StandaloneEnabled(), 'blank scraper code permits the explicitly enabled route');

$rows = s4StandaloneProductRows();
check_s4(count($rows) === 2, 'fixture profile catalogue is normalized');
$first = reset($rows);
$stableId = (string)$first['stable_id'];
check_s4($stableId !== '' && s4StandaloneProductUrl($stableId) === 'https://shop.test/scraper4.php?product=' . rawurlencode($stableId), 'stable product ID and URL are deterministic');
check_s4((int)$first['old_price'] === 150000 && !empty($first['has_discount']), 'price and discount data are preserved');
$second = $rows[array_key_last($rows)];
check_s4(empty($second['in_stock']) && !s4StandaloneTorobItem($second)['availability'], 'boolean out-of-stock values remain unavailable');

$gateways = s4StandaloneGatewayList();
$byId = [];
foreach ($gateways as $gateway) $byId[(string)$gateway['id']] = $gateway;
check_s4($byId['zarinpal']['available'] === true, 'valid enabled bridge is available');
check_s4($byId['zibal']['available'] === false && $byId['torobpay']['available'] === false && $byId['digipay']['available'] === false, 'disabled or invalid bridges are exposed as unavailable');
check_s4($byId['cod']['available'] === true, 'manual COD fallback remains available');
check_s4(s4StandaloneAmountInRial(125000) === 1250000, 'toman amount is converted to rial for providers');
check_s4(s4StandaloneTorobItem($first)['current_price'] === 1250000, 'Torob product price uses the same rial conversion');

check_s4(s4StandalonePublicRequest(), 'plain public request is eligible');
$_GET = ['s4_admin' => '1'];
check_s4(!s4StandalonePublicRequest(), 'explicit admin query never enters public storefront');
$_GET = ['code' => 'nonblank'];
check_s4(!s4StandalonePublicRequest(), 'non-blank request scraper code blocks public storefront');
$_GET = [];
$GLOBALS['s4_test_connections']['scraper_code'] = 'stored-code';
check_s4(!s4StandalonePublicRequest(), 'stored non-blank scraper code blocks public storefront');
unset($GLOBALS['s4_test_connections']['scraper_code']);
$_GET = ['s4_standalone_asset' => 'storefront.js'];
check_s4(s4StandalonePublicRequest(), 'standalone asset request remains public');
$_GET = [];

$shipping = s4StandaloneShippingMethods(500000);
check_s4($shipping !== [] && (float)$shipping[0]['cost'] === 0.0, 'free-shipping threshold is applied server-side');

$torob = s4StandaloneTorobItem($first);
check_s4($torob['page_unique'] === $stableId && $torob['page_url'] === s4StandaloneProductUrl($stableId), 'Torob payload carries the stable identity and canonical URL');
check_s4(is_object($torob['spec']) && get_object_vars($torob['spec']) === [], 'Torob spec remains a JSON object');

printf("OK: %d standalone storefront checks passed\n", $checks);
