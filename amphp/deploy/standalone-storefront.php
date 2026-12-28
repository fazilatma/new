<?php
/**
 * Optional standalone React storefront for scraper4.php.
 *
 * This file is deliberately WordPress-free. It reuses the exact storefront
 * bundle shipped with the plugin, reads only profiles.json, and exposes a
 * small, explicit adapter contract for payment gateways. It never calls a
 * WooCommerce class or assumes that WordPress is loaded.
 */

if (!function_exists('s4StandaloneDefaults')) {
function s4StandaloneDefaults(): array {
    return [
        'enabled' => false,
        'scraper_code' => '',
        'payment_bridge_secret' => '',
        'payment_adapters' => [],
        'shop_title' => 'فروشگاه آنلاین',
        'shop_subtitle' => 'تنوع بی‌نظیر کالاها با تضمین اصالت، سلامت فیزیکی و ارسال سریع به سراسر کشور',
        'accent_color' => '#ef394e',
        'store_template' => 'digikala',
        'store_palette' => 'digikala-red',
        'currency_symbol' => 'تومان',
        'products_per_page' => 20,
        'show_top_bar' => true,
        'top_bar_notice' => 'ارسال سریع و تضمین اصالت کالا',
        'contact_phone' => '',
        'support_hours' => '',
        'show_features_banner' => true,
        'show_animated_stats' => true,
        'show_special_badge' => true,
        'sticky_header' => true,
        'enable_support_chat' => true,
        'enable_ai_product_images' => false,
        'enable_custom_checkout' => true,
        'checkout_title' => 'تسویه حساب امن',
        'checkout_note' => 'پس از ثبت سفارش، به درگاه پرداخت هدایت می‌شوید یا با شما تماس گرفته می‌شود.',
        'checkout_require_login' => false,
        'checkout_show_gateways' => true,
        'checkout_show_shipping' => true,
        'checkout_show_map' => false,
        'checkout_cod_label' => 'پرداخت در محل (COD)',
        'checkout_success_msg' => 'سفارش شما با موفقیت ثبت شد. از خریدتان سپاسگزاریم!',
        'checkout_field_name' => true,
        'checkout_field_name_req' => true,
        'checkout_field_phone' => true,
        'checkout_field_phone_req' => true,
        'checkout_field_email' => true,
        'checkout_field_email_req' => false,
        'checkout_field_province' => true,
        'checkout_field_province_req' => true,
        'checkout_field_city' => true,
        'checkout_field_city_req' => true,
        'checkout_field_address' => true,
        'checkout_field_address_req' => true,
        'checkout_field_postal' => true,
        'checkout_field_postal_req' => false,
        'checkout_field_notes' => true,
        'checkout_field_notes_req' => false,
        'free_shipping_threshold' => 400000,
        'shipping_base_post' => 45000,
        'shipping_base_chapar' => 65000,
        'shipping_base_tipax' => 75000,
        'shipping_per_kg' => 12000,
        'post_shipping_enabled' => true,
        'chapar_shipping_enabled' => true,
        'tipax_shipping_enabled' => true,
        'neshan_api_key' => '',
        'chat_window_title' => 'پشتیبانی آنلاین فروشگاه',
        'chat_welcome_message' => 'سلام! خوش آمدید 👋 هرگونه سوالی درباره کالاها، قیمت‌ها یا ثبت سفارش دارید بنویسید تا همکاران ما سریعاً پاسخ دهیم.',
        'chat_button_position' => 'left',
        'chat_theme' => 'royal-blue',
        'chat_button_style' => 'pill-label',
    ];
}

function s4StandaloneConfig(): array {
    static $cfg = null;
    if (is_array($cfg)) return $cfg;
    $base = s4StandaloneDefaults();
    $all = function_exists('loadConnections') ? loadConnections() : [];
    $raw = is_array($all['standalone_storefront'] ?? null) ? $all['standalone_storefront'] : [];
    $cfg = array_replace($base, $raw);
    $adapters = $raw['payment_adapters'] ?? ($raw['adapters'] ?? []);
    $cfg['payment_adapters'] = is_array($adapters) ? $adapters : [];
    $cfg['enabled'] = !empty($cfg['enabled']);
    return $cfg;
}

function s4StandaloneCodeEmpty(): bool {
    /* A non-empty explicit code is reserved for the normal scraper/admin
       route. The standalone option is intentionally safe when no code exists. */
    foreach (['code', 'scraper_code', 's4_code'] as $key) {
        if (isset($_REQUEST[$key]) && trim((string)$_REQUEST[$key]) !== '') return false;
    }
    $all = function_exists('loadConnections') ? loadConnections() : [];
    $candidates = [
        $all['scraper_code'] ?? '', $all['s4_code'] ?? '', $all['access_code'] ?? '',
        is_array($all['scraper'] ?? null) ? ($all['scraper']['code'] ?? ($all['scraper']['scraper_code'] ?? '')) : '',
        is_array($all['standalone_storefront'] ?? null) ? ($all['standalone_storefront']['scraper_code'] ?? '') : '',
    ];
    foreach ($candidates as $stored) if (trim((string)$stored) !== '') return false;
    return true;
}

function s4StandaloneEnabled(): bool {
    return !empty(s4StandaloneConfig()['enabled']) && s4StandaloneCodeEmpty();
}

function s4StandaloneBaseUrl(): string {
    $host = trim((string)($_SERVER['HTTP_HOST'] ?? ''));
    $path = (string)($_SERVER['SCRIPT_NAME'] ?? '');
    if ($host === '' || $path === '' || !preg_match('~^[A-Za-z0-9.\-:\[\]]+$~', $host)) return '';
    $https = (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off')
        || strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
    return ($https ? 'https' : 'http') . '://' . $host . $path;
}

function s4StandaloneJson(array $data, int $code = 200): void {
    while (@ob_get_level()) @ob_end_clean();
    http_response_code($code);
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=UTF-8');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        header('X-Content-Type-Options: nosniff');
    }
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function s4StandaloneAssetPath(string $file): string {
    if (!in_array($file, ['storefront.js', 'storefront.css'], true)) return '';
    $candidates = [
        __DIR__ . '/asset/js/storefront/' . $file,
        __DIR__ . '/amphp/asset/js/storefront/' . $file,
        dirname(__DIR__) . '/asset/js/storefront/' . $file,
        dirname(__DIR__) . '/amphp/asset/js/storefront/' . $file,
    ];
    foreach ($candidates as $path) if (is_readable($path)) return $path;
    return '';
}

function s4StandaloneEmbeddedAsset(string $file): string {
    $candidates = [
        __DIR__ . '/includes/storefront/embedded-assets.php',
        __DIR__ . '/amphp/includes/storefront/embedded-assets.php',
        dirname(__DIR__) . '/includes/storefront/embedded-assets.php',
        dirname(__DIR__) . '/amphp/includes/storefront/embedded-assets.php',
    ];
    foreach ($candidates as $path) {
        if (!is_readable($path)) continue;
        $map = @include $path;
        if (!is_array($map) || empty($map[$file]['gz'])) continue;
        $raw = base64_decode((string)$map[$file]['gz'], true);
        if ($raw === false || !function_exists('gzdecode')) continue;
        $body = @gzdecode($raw);
        if (is_string($body)) return $body;
    }
    return '';
}

function s4StandaloneAssetBody(string $file): string {
    $path = s4StandaloneAssetPath($file);
    if ($path !== '') return (string)@file_get_contents($path);
    return s4StandaloneEmbeddedAsset($file);
}

function s4StandaloneAssetVersion(): string {
    static $ver = null;
    if ($ver !== null) return $ver;
    $js = s4StandaloneAssetBody('storefront.js');
    $css = s4StandaloneAssetBody('storefront.css');
    $ver = substr(hash('sha256', $js . '|' . $css), 0, 16);
    return $ver;
}

function s4StandaloneNonce(): string {
    $secret = '';
    if (function_exists('s4StorefrontBridgeSecret')) $secret = s4StorefrontBridgeSecret(true);
    if ($secret === '') $secret = hash('sha256', __FILE__ . '|' . (defined('APP_VERSION') ? APP_VERSION : 'standalone'));
    return hash_hmac('sha256', 'standalone-storefront', $secret);
}

function s4StandaloneNonceValid(string $given): bool {
    $given = trim($given);
    return $given !== '' && hash_equals(s4StandaloneNonce(), $given);
}

function s4StandaloneRawValue($value, int $max = 1000): string {
    $value = is_scalar($value) ? trim(strip_tags((string)$value)) : '';
    if (function_exists('mb_substr')) return mb_substr($value, 0, $max, 'UTF-8');
    return substr($value, 0, $max);
}

function s4StandaloneNumber($value): float {
    if (is_int($value) || is_float($value)) return max(0, (float)$value);
    $v = s4StandaloneRawValue($value, 100);
    $v = strtr($v, ['۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9','٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9']);
    $v = str_replace(['٬', ',', ' '], '', $v);
    if (preg_match('~[-+]?\d+(?:\.\d+)?~', $v, $m)) return max(0, (float)$m[0]);
    return 0;
}

function s4StandaloneTimestamp($value): int {
    if (is_int($value) || is_float($value)) return max(0, (int)$value);
    if (!is_string($value)) return 0;
    $value = trim($value);
    if ($value === '') return 0;
    if (preg_match('~^\d{1,12}$~', $value)) return max(0, (int)$value);
    $parsed = strtotime($value);
    return $parsed === false ? 0 : max(0, (int)$parsed);
}

function s4StandaloneEntryKey($entry, $outer): string {
    if (is_array($entry) && isset($entry[1]) && is_array($entry[1]) && is_scalar($entry[0] ?? null)) return (string)$entry[0];
    if (is_array($entry)) return (string)($entry['key'] ?? $entry['id'] ?? $outer);
    return (string)$outer;
}

function s4StandaloneProfileId(string $profile, string $entryKey, $entry, array $keyMap, string $outer): string {
    $duplicate = count($keyMap[$entryKey] ?? []) > 1 ? $outer : '';
    $json = json_encode([$profile, $entryKey, $duplicate], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    return 'sp_' . md5((string)$json);
}

function s4StandaloneImage($value): string {
    $v = trim((string)$value);
    return preg_match('~^https?://~i', $v) ? $v : '';
}

function s4StandaloneProductRows(): array {
    static $rows = null;
    if (is_array($rows)) return $rows;
    $rows = [];
    $profiles = function_exists('loadProfiles') ? loadProfiles() : [];
    if (!is_array($profiles)) return $rows;
    foreach ($profiles as $profileKey => $profile) {
        if (!is_array($profile) || !is_array($profile['products'] ?? null)) continue;
        $entries = $profile['products'];
        $map = [];
        foreach ($entries as $outer => $entry) $map[s4StandaloneEntryKey($entry, $outer)][] = (string)$outer;
        $order = is_array($profile['productsOrder'] ?? null) ? $profile['productsOrder'] : array_keys($entries);
        $ordered = [];
        $used = [];
        foreach ($order as $wanted) {
            foreach ($map[(string)$wanted] ?? [] as $outer) {
                if (!isset($used[$outer]) && array_key_exists($outer, $entries)) { $ordered[] = $outer; $used[$outer] = true; }
            }
        }
        foreach (array_keys($entries) as $outer) if (!isset($used[$outer])) $ordered[] = $outer;
        foreach ($ordered as $outer) {
            $entry = $entries[$outer];
            $product = is_array($entry) && isset($entry[1]) && is_array($entry[1]) ? $entry[1] : $entry;
            if (!is_array($product)) continue;
            $entryKey = s4StandaloneEntryKey($entry, $outer);
            $title = s4StandaloneRawValue($product['title'] ?? $product['name'] ?? '', 500);
            if ($title === '') continue;
            $stable = s4StandaloneProfileId((string)$profileKey, $entryKey, $entry, $map, (string)$outer);
            $priceValue = $product['final_price'] ?? ($product['sale_price'] ?? ($product['price'] ?? ($product['raw_price'] ?? 0)));
            $price = s4StandaloneNumber($priceValue);
            $old = s4StandaloneNumber($product['old_price'] ?? ($product['regular_price'] ?? ($product['original_price'] ?? 0)));
            $image = s4StandaloneImage($product['image'] ?? ($product['img'] ?? ''));
            $galleryRaw = is_array($product['gallery'] ?? null) ? $product['gallery'] : (is_array($product['images'] ?? null) ? $product['images'] : []);
            $gallery = [];
            foreach (array_merge([$image], $galleryRaw) as $img) {
                $img = s4StandaloneImage($img);
                if ($img !== '' && !in_array($img, $gallery, true)) $gallery[] = $img;
                if (count($gallery) >= 10) break;
            }
            if ($image === '' && $gallery) $image = $gallery[0];
            $category = $product['category'] ?? ($product['cat'] ?? 'عمومی');
            if (is_array($category)) $category = $category['name'] ?? ($category[0] ?? 'عمومی');
            $category = s4StandaloneRawValue($category, 200) ?: 'عمومی';
            $description = s4StandaloneRawValue($product['description'] ?? ($product['long_desc'] ?? ($product['longDesc'] ?? ($product['desc'] ?? ($product['short_desc'] ?? '')))), 5000);
            $stock = true;
            if (array_key_exists('in_stock', $product)) {
                $stockRaw = $product['in_stock'];
                $stock = is_bool($stockRaw) ? $stockRaw : !in_array(strtolower((string)$stockRaw), ['0','false','no','outofstock','out_of_stock'], true);
            } elseif (isset($product['stock']) && is_numeric($product['stock'])) $stock = (int)$product['stock'] > 0;
            elseif (!empty($product['unavailable']) || !empty($product['out_of_stock'])) $stock = false;
            $discount = $old > $price && $price > 0;
            $discountPct = $discount ? (int)round((($old - $price) / $old) * 100) : 0;
            $profileTs = 0;
            foreach (['updatedAt', 'updated_at', 'lastUpdate', 'last_update'] as $profileTimeKey) {
                $profileTs = max($profileTs, s4StandaloneTimestamp($profile[$profileTimeKey] ?? 0));
            }
            $createdValue = array_key_exists('created_ts', $product) ? $product['created_ts'] : ($product['created_at'] ?? $profileTs);
            $updatedValue = array_key_exists('updated_ts', $product) ? $product['updated_ts'] : ($product['updated_at'] ?? $profileTs);
            $createdTs = s4StandaloneTimestamp($createdValue) ?: $profileTs;
            $updatedTs = max($createdTs, s4StandaloneTimestamp($updatedValue) ?: $profileTs);
            $currency = (string)(s4StandaloneConfig()['currency_symbol'] ?? 'تومان');
            $rows[$stable] = [
                'id' => $stable, 'stable_id' => $stable, 'profile_key' => (string)$profileKey,
                'entry_key' => $entryKey, 'key' => (string)($product['key'] ?? $entryKey),
                'title' => $title, 'price' => $price, 'has_price' => $price > 0,
                'price_formatted' => $price > 0 ? number_format($price) . ' ' . $currency : 'برای استعلام',
                'old_price' => $discount ? $old : 0,
                'old_price_formatted' => $discount ? number_format($old) . ' ' . $currency : '',
                'has_discount' => $discount, 'discount_pct' => $discountPct,
                'image' => $image, 'gallery' => $gallery, 'category' => $category,
                'description' => $description,
                'short_desc' => s4StandaloneRawValue($product['short_desc'] ?? ($product['shortDesc'] ?? ''), 500),
                'in_stock' => $stock, 'torob_in_stock' => $stock,
                'variations_text' => s4StandaloneRawValue($product['variations_text'] ?? '', 1000),
                'variation_groups' => is_array($product['variation_groups'] ?? null) ? $product['variation_groups'] : [],
                'source' => 'scraper', 'source_label' => 'پروفایل اسکرپر',
                'created_ts' => $createdTs, 'updated_ts' => $updatedTs,
                'source_url' => s4StandaloneImage($product['link'] ?? ($product['url'] ?? '')),
            ];
        }
    }
    return $rows;
}

function s4StandaloneProductUrl(string $id): string {
    $base = s4StandaloneBaseUrl();
    return $base === '' ? '' : $base . '?' . http_build_query(['product' => $id], '', '&', PHP_QUERY_RFC3986);
}

function s4StandaloneProductById(string $id): ?array {
    $rows = s4StandaloneProductRows();
    return isset($rows[$id]) && is_array($rows[$id]) ? $rows[$id] : null;
}

function s4StandaloneProductForClient(array $product): array {
    $out = $product;
    unset($out['entry_key'], $out['profile_key'], $out['source_url']);
    return $out;
}

function s4StandaloneFormatPrice(float $value): string {
    $symbol = (string)(s4StandaloneConfig()['currency_symbol'] ?? 'تومان');
    return $value > 0 ? number_format($value) . ' ' . $symbol : 'برای استعلام';
}

function s4StandaloneSupportedAdapters(): array {
    return [
        'zarinpal' => ['title' => 'زرین‌پال', 'aliases' => ['zarinpal','zarinpal_woocommerce','wc_zarinpal']],
        'zibal' => ['title' => 'زیبال', 'aliases' => ['zibal','zibal_woocommerce','wc_zibal']],
        'torobpay' => ['title' => 'ترب‌پی', 'aliases' => ['torobpay','torob_pay','wc_torobpay']],
        'digipay' => ['title' => 'دیجی‌پی', 'aliases' => ['digipay','wc_digipay']],
    ];
}

function s4StandaloneHttpUrl(string $url): bool {
    $parts = parse_url(trim($url));
    return is_array($parts) && in_array(strtolower((string)($parts['scheme'] ?? '')), ['http', 'https'], true)
        && trim((string)($parts['host'] ?? '')) !== '';
}

function s4StandaloneAmountInRial(float $amount): int {
    $symbol = strtolower(trim((string)(s4StandaloneConfig()['currency_symbol'] ?? 'تومان')));
    $isRial = in_array($symbol, ['irr', 'rial', 'ریال'], true) || strpos($symbol, 'ریال') !== false;
    return (int)round(max(0, $amount) * ($isRial ? 1 : 10));
}

function s4StandaloneAdapterConfig(string $id): array {
    $supported = s4StandaloneSupportedAdapters();
    $cfg = s4StandaloneConfig();
    $raw = $cfg['payment_adapters'] ?? [];
    $item = is_array($raw[$id] ?? null) ? $raw[$id] : [];
    if (!$item) foreach ($supported[$id]['aliases'] ?? [] as $alias) if (is_array($raw[$alias] ?? null)) { $item = $raw[$alias]; break; }
    $item = array_replace(['enabled' => false, 'bridge_url' => '', 'secret' => '', 'title' => $supported[$id]['title'] ?? $id, 'merchant_id' => '', 'api_key' => '', 'terminal_id' => '', 'mode' => 'bridge'], $item);
    if (trim((string)$item['bridge_url']) === '' && trim((string)($item['endpoint'] ?? '')) !== '') $item['bridge_url'] = (string)$item['endpoint'];
    return $item;
}

function s4StandaloneGatewayList(): array {
    $list = [];
    foreach (s4StandaloneSupportedAdapters() as $id => $meta) {
        $cfg = s4StandaloneAdapterConfig($id);
        $url = trim((string)($cfg['bridge_url'] ?? ''));
        $ready = !empty($cfg['enabled']) && s4StandaloneHttpUrl($url);
        $list[] = [
            'id' => $id, 'title' => (string)($cfg['title'] ?: $meta['title']),
            'description' => $ready ? 'درگاه از طریق bridge مستقل آماده است.' : 'در دسترس نیست: bridge و تنظیمات این درگاه در حالت مستقل کامل نشده است.',
            'icon' => '', 'method_title' => $meta['title'], 'available' => $ready,
        ];
    }
    $list[] = ['id' => 'cod', 'title' => (string)(s4StandaloneConfig()['checkout_cod_label'] ?? 'پرداخت در محل (COD)'), 'description' => 'ثبت سفارش برای هماهنگی و پرداخت هنگام تحویل.', 'icon' => '', 'method_title' => 'COD', 'available' => true];
    return $list;
}

function s4StandaloneGateway(string $id): ?array {
    foreach (s4StandaloneGatewayList() as $gateway) if ((string)$gateway['id'] === $id) return $gateway;
    return null;
}

function s4StandalonePaymentNotice(): string {
    $missing = [];
    foreach (s4StandaloneSupportedAdapters() as $id => $meta) {
        $adapter = s4StandaloneAdapterConfig($id);
        if (empty($adapter['enabled']) || !s4StandaloneHttpUrl(trim((string)($adapter['bridge_url'] ?? '')))) $missing[] = $meta['title'];
    }
    return $missing ? 'درگاه‌های مستقلِ آماده: پس از تنظیم bridge قابل استفاده‌اند (' . implode('، ', $missing) . '). در این حالت هیچ کلاس ووکامرس فرض نمی‌شود.' : '';
}

function s4StandaloneHttpJson(string $url, array $payload, string $secret = ''): array {
    if (!s4StandaloneHttpUrl($url)) return ['ok' => false, 'error' => 'bridge_url نامعتبر است', 'code' => 0];
    $body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    if (!is_string($body)) return ['ok' => false, 'error' => 'payload سفارش قابل تبدیل نیست', 'code' => 0];
    $headers = ['Content-Type: application/json', 'Accept: application/json', 'X-S4-Standalone-Adapter: 1'];
    $secret = str_replace(["\r", "\n"], '', $secret);
    if ($secret !== '') $headers[] = 'X-S4-Standalone-Secret: ' . $secret;
    $response = ''; $code = 0; $error = '';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $headers, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 20, CURLOPT_FOLLOWLOCATION => false]);
        $response = (string)curl_exec($ch); $error = (string)curl_error($ch); $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE); curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => ['method' => 'POST', 'header' => implode("\r\n", $headers), 'content' => $body, 'timeout' => 20, 'ignore_errors' => true]]);
        $response = @file_get_contents($url, false, $ctx);
        $response = is_string($response) ? $response : '';
        foreach ((array)($http_response_header ?? []) as $line) if (preg_match('~^HTTP/\S+\s+(\d+)~', $line, $m)) $code = (int)$m[1];
    }
    $decoded = json_decode($response, true);
    if (!is_array($decoded)) return ['ok' => false, 'error' => $error !== '' ? $error : 'bridge پاسخ JSON معتبر نداد', 'code' => $code];
    $payUrl = trim((string)($decoded['pay_url'] ?? $decoded['payment_url'] ?? ($decoded['data']['pay_url'] ?? ($decoded['data']['payment_url'] ?? ''))));
    return ['ok' => ($code >= 200 && $code < 300 && !empty($decoded['ok']) && $payUrl !== ''), 'code' => $code, 'pay_url' => $payUrl, 'body' => $decoded, 'error' => (string)($decoded['error'] ?? $decoded['message'] ?? '')];
}

function s4StandaloneOrderFile(): string { return __DIR__ . '/standalone_orders.json'; }
function s4StandaloneChatFile(): string { return __DIR__ . '/standalone_chat.json'; }
function s4StandaloneReadJsonFile(string $path, $fallback) { $d = json_decode((string)@file_get_contents($path), true); return is_array($d) ? $d : $fallback; }
function s4StandaloneWriteJsonFile(string $path, $data): bool {
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    if (!is_string($json)) return false;
    $tmp = $path . '.tmp.' . getmypid();
    if (@file_put_contents($tmp, $json, LOCK_EX) === false) { @unlink($tmp); return false; }
    if (@rename($tmp, $path)) { @chmod($path, 0600); return true; }
    @unlink($tmp); return false;
}

function s4StandaloneCallbackUrl(string $order, string $gateway, string $sig): string {
    $base = s4StandaloneBaseUrl();
    return $base . '?' . http_build_query(['s4_standalone_payment' => 'callback', 'order' => $order, 'gateway' => $gateway, 'sig' => $sig], '', '&', PHP_QUERY_RFC3986);
}

function s4StandalonePaymentCallback(): void {
    $orderId = s4StandaloneRawValue($_GET['order'] ?? $_POST['order_id'] ?? '', 100);
    $gateway = strtolower(s4StandaloneRawValue($_GET['gateway'] ?? $_POST['gateway'] ?? '', 40));
    $sig = trim((string)($_GET['sig'] ?? $_POST['sig'] ?? ''));
    $expected = hash_hmac('sha256', $orderId . '|' . $gateway, s4StandaloneNonce());
    if ($orderId === '' || $gateway === '' || $sig === '' || !hash_equals($expected, $sig)) s4StandaloneJson(['ok' => false, 'error' => 'callback نامعتبر است'], 403);
    $orders = s4StandaloneReadJsonFile(s4StandaloneOrderFile(), []);
    if (!is_array($orders) || !is_array($orders[$orderId] ?? null)) s4StandaloneJson(['ok' => false, 'error' => 'سفارش یافت نشد'], 404);
    if ((string)($orders[$orderId]['payment_method'] ?? '') !== $gateway || !s4StandaloneGateway($gateway)) s4StandaloneJson(['ok' => false, 'error' => 'درگاه callback با سفارش همخوان نیست'], 409);
    $status = strtolower(s4StandaloneRawValue($_GET['status'] ?? $_POST['status'] ?? 'success', 30));
    $success = in_array($status, ['1', 'true', 'ok', 'success', 'paid', 'completed'], true);
    $orders[$orderId]['status'] = $success ? 'paid' : 'payment_failed';
    $orders[$orderId]['paid_at'] = $success ? time() : 0;
    $orders[$orderId]['gateway_callback'] = ['at' => time(), 'success' => $success];
    s4StandaloneWriteJsonFile(s4StandaloneOrderFile(), array_slice($orders, -500, null, true));
    $target = s4StandaloneBaseUrl() . '?' . http_build_query(['s4_paid' => $success ? 1 : 0, 's4_order' => $orderId, 's4_gateway' => $gateway, 's4_sig' => $sig], '', '&', PHP_QUERY_RFC3986);
    if (!headers_sent()) { header('Location: ' . $target, true, 303); }
    exit;
}

function s4StandalonePlaceOrder(): void {
    $cfg = s4StandaloneConfig();
    if (!empty($cfg['checkout_require_login'])) s4StandaloneJson(['success' => false, 'data' => 'ورود مشتری در حالت مستقل فعال نیست؛ آن را خاموش کنید یا bridge احراز هویت بسازید.'], 422);
    if (!s4StandaloneNonceValid((string)($_POST['nonce'] ?? ''))) s4StandaloneJson(['success' => false, 'data' => 'نشست پرداخت نامعتبر یا منقضی شده است. صفحه را تازه کنید.'], 403);
    $items = json_decode(stripslashes((string)($_POST['items'] ?? '[]')), true);
    if (!is_array($items) || !$items) s4StandaloneJson(['success' => false, 'data' => 'سبد خرید خالی است.'], 422);
    $catalog = s4StandaloneProductRows(); $clean = []; $total = 0.0;
    foreach (array_slice($items, 0, 50) as $item) {
        if (!is_array($item)) continue;
        $id = s4StandaloneRawValue($item['id'] ?? '', 150); $p = $catalog[$id] ?? null;
        if (!is_array($p)) s4StandaloneJson(['success' => false, 'data' => 'یکی از کالاهای سبد دیگر در پروفایل‌ها نیست. صفحه را تازه کنید.'], 422);
        $qty = max(1, min(99, (int)($item['qty'] ?? 1))); $unit = (float)$p['price'];
        if ($unit <= 0) s4StandaloneJson(['success' => false, 'data' => 'کالای «' . $p['title'] . '» قیمت قابل پرداخت ندارد.'], 422);
        $line = $unit * $qty; $total += $line;
        $clean[] = ['id' => $id, 'title' => $p['title'], 'price' => $unit, 'price_formatted' => s4StandaloneFormatPrice($unit), 'qty' => $qty, 'image' => $p['image'], 'profile_key' => $p['profile_key']];
    }
    if (!$clean) s4StandaloneJson(['success' => false, 'data' => 'سبد خرید معتبر نیست.'], 422);
    $customer = [];
    foreach (['name','phone','email','province','city','address','postal','notes','lat','lng'] as $key) $customer[$key] = s4StandaloneRawValue($_POST[$key] ?? '', $key === 'address' || $key === 'notes' ? 2000 : 300);
    $required = ['name' => 'checkout_field_name_req', 'phone' => 'checkout_field_phone_req', 'province' => 'checkout_field_province_req', 'city' => 'checkout_field_city_req', 'address' => 'checkout_field_address_req'];
    foreach ($required as $field => $setting) if (!empty($cfg[$setting]) && empty($customer[$field])) s4StandaloneJson(['success' => false, 'data' => 'لطفاً فیلد سفارش را تکمیل کنید: ' . $field], 422);
    $shippingMethodId = strtolower(s4StandaloneRawValue($_POST['shipping_method'] ?? '', 50));
    $shippingRows = s4StandaloneShippingMethods($total);
    $ship = 0.0;
    if ($shippingMethodId !== '') {
        foreach ($shippingRows as $shippingRow) if ((string)($shippingRow['id'] ?? '') === $shippingMethodId) { $ship = (float)($shippingRow['cost'] ?? 0); break; }
        if ($ship < 0 || !array_filter($shippingRows, static fn($row) => (string)($row['id'] ?? '') === $shippingMethodId)) s4StandaloneJson(['success' => false, 'data' => 'روش ارسال انتخاب‌شده معتبر نیست.'], 422);
    } elseif (!empty($cfg['checkout_show_shipping']) && $shippingRows) {
        s4StandaloneJson(['success' => false, 'data' => 'روش ارسال را انتخاب کنید.'], 422);
    }
    $gatewayId = strtolower(s4StandaloneRawValue($_POST['payment_method'] ?? 'cod', 50)); $gateway = s4StandaloneGateway($gatewayId);
    if (!$gateway || empty($gateway['available'])) s4StandaloneJson(['success' => false, 'data' => 'این درگاه در حالت مستقل آماده نیست. از تنظیمات bridge آن را فعال کنید.'], 422);
    $orderId = 's4o_' . gmdate('YmdHis') . '_' . substr(hash('sha256', microtime(true) . '|' . mt_rand()), 0, 10);
    $orderKey = substr(hash_hmac('sha256', $orderId, s4StandaloneNonce()), 0, 32);
    $orders = s4StandaloneReadJsonFile(s4StandaloneOrderFile(), []); if (!is_array($orders)) $orders = [];
    $orders[$orderId] = ['id' => $orderId, 'order_key' => $orderKey, 'status' => $gatewayId === 'cod' ? 'pending_manual_payment' : 'awaiting_payment', 'items' => $clean, 'customer' => $customer, 'subtotal' => $total, 'shipping_method' => $shippingMethodId, 'shipping_cost' => $ship, 'total' => $total + $ship, 'payment_method' => $gatewayId, 'payment_title' => $gateway['title'], 'created_at' => time(), 'version' => defined('APP_VERSION') ? APP_VERSION : 'standalone'];
    if (!s4StandaloneWriteJsonFile(s4StandaloneOrderFile(), array_slice($orders, -500, null, true))) s4StandaloneJson(['success' => false, 'data' => 'ذخیره سفارش ممکن نشد.'], 500);
    if ($gatewayId === 'cod') s4StandaloneJson(['success' => true, 'data' => ['order_id' => $orderId, 'order_key' => $orderKey, 'total' => $total + $ship, 'total_formatted' => s4StandaloneFormatPrice($total + $ship), 'payment_method' => 'cod', 'payment_title' => $gateway['title'], 'needs_payment' => false, 'is_cod' => true, 'message' => (string)$cfg['checkout_success_msg']]]);
    $adapter = s4StandaloneAdapterConfig($gatewayId); $sig = hash_hmac('sha256', $orderId . '|' . $gatewayId, s4StandaloneNonce());
    $returnUrl = s4StandaloneBaseUrl() . '?' . http_build_query(['s4_paid' => 1, 's4_order' => $orderId, 's4_gateway' => $gatewayId, 's4_sig' => $sig], '', '&', PHP_QUERY_RFC3986);
    $bridgePayload = ['protocol' => 's4-standalone-payment-v1', 'adapter' => $gatewayId, 'order_id' => $orderId, 'order_key' => $orderKey, 'amount' => s4StandaloneAmountInRial($total + $ship), 'amount_unit' => 'IRR', 'currency_display' => (string)$cfg['currency_symbol'], 'items' => $clean, 'customer' => $customer, 'callback_url' => s4StandaloneCallbackUrl($orderId, $gatewayId, $sig), 'return_url' => $returnUrl];
    foreach (['merchant_id','api_key','terminal_id'] as $key) if (trim((string)($adapter[$key] ?? '')) !== '') $bridgePayload[$key] = (string)$adapter[$key];
    $res = s4StandaloneHttpJson(trim((string)($adapter['bridge_url'] ?? '')), $bridgePayload, trim((string)($adapter['secret'] ?? ($cfg['payment_bridge_secret'] ?? ''))));
    if (empty($res['ok']) || empty($res['pay_url']) || !preg_match('~^https?://~i', (string)$res['pay_url'])) {
        $orders[$orderId]['status'] = 'payment_bridge_failed'; $orders[$orderId]['bridge_error'] = s4StandaloneRawValue($res['error'] ?? 'bridge failed', 500); s4StandaloneWriteJsonFile(s4StandaloneOrderFile(), array_slice($orders, -500, null, true));
        s4StandaloneJson(['success' => false, 'data' => 'درگاه ' . $gateway['title'] . ' پاسخ پرداخت نداد. bridge را بررسی کنید.'], 502);
    }
    $orders[$orderId]['pay_url'] = (string)$res['pay_url']; s4StandaloneWriteJsonFile(s4StandaloneOrderFile(), array_slice($orders, -500, null, true));
    s4StandaloneJson(['success' => true, 'data' => ['order_id' => $orderId, 'order_key' => $orderKey, 'total' => $total + $ship, 'total_formatted' => s4StandaloneFormatPrice($total + $ship), 'payment_method' => $gatewayId, 'payment_title' => $gateway['title'], 'pay_url' => (string)$res['pay_url'], 'needs_payment' => true, 'is_cod' => false, 'message' => 'سفارش ثبت شد. در حال انتقال به درگاه پرداخت…']]);
}

function s4StandaloneShippingMethods(float $subtotal = 0): array {
    $c = s4StandaloneConfig(); $rows = [];
    $defs = [['post','پست پیشتاز','post_shipping_enabled','shipping_base_post','post'],['chapar','چاپار','chapar_shipping_enabled','shipping_base_chapar','chapar'],['tipax','تیپاکس','tipax_shipping_enabled','shipping_base_tipax','tipax']];
    $free = (float)($c['free_shipping_threshold'] ?? 0) > 0 && $subtotal >= (float)$c['free_shipping_threshold'];
    foreach ($defs as [$id,$title,$enabled,$cost,$carrier]) if (!isset($c[$enabled]) || !empty($c[$enabled])) {
        $amount = $free ? 0.0 : max(0, (float)($c[$cost] ?? 0));
        $rows[] = ['id' => $id, 'title' => $title, 'description' => $free ? 'ارسال رایگان بر اساس حداقل مبلغ سفارش.' : 'برآورد مستقل؛ هزینه نهایی با bridge یا پشتیبانی هماهنگ می‌شود.', 'cost' => $amount, 'cost_formatted' => $amount > 0 ? s4StandaloneFormatPrice($amount) : 'رایگان', 'source' => 'standalone', 'carrier' => $carrier];
    }
    return $rows;
}

function s4StandaloneTorobItem(array $p): array {
    $price = (float)($p['price'] ?? 0); $available = !empty($p['in_stock']) && $price > 0;
    $images = array_values(array_filter(array_merge([$p['image'] ?? ''], (array)($p['gallery'] ?? [])), static fn($x) => is_string($x) && preg_match('~^https?://~i', $x)));
    $added = max(0, (int)($p['created_ts'] ?? 0));
    $updated = max($added, (int)($p['updated_ts'] ?? $added));
    return [
        'page_unique' => (string)$p['stable_id'],
        'page_url' => s4StandaloneProductUrl((string)$p['stable_id']),
        'title' => (string)$p['title'],
        'current_price' => $available ? s4StandaloneAmountInRial($price) : 0,
        'availability' => $available,
        'category_name' => (string)($p['category'] ?? 'عمومی'),
        'image_links' => array_values(array_unique($images)),
        'spec' => (object)[],
        'short_desc' => (string)($p['short_desc'] ?? $p['description'] ?? ''),
        'date_added' => gmdate('c', $added > 0 ? $added : 1),
        'date_updated' => gmdate('c', $updated > 0 ? $updated : 1),
    ];
}

function s4StandaloneTorobJwtValid(string $jwt, string $version, string $audience): bool {
    if (!function_exists('sodium_crypto_sign_verify_detached') || $version !== '1' || strlen($jwt) > 8192 || $audience === '') return false;
    $parts = explode('.', $jwt); if (count($parts) !== 3) return false;
    $decode = static function(string $v) {
        if ($v === '' || !preg_match('~^[A-Za-z0-9_-]+$~D', $v)) return false;
        $decoded = base64_decode(strtr($v, '-_', '+/') . str_repeat('=', (4 - strlen($v) % 4) % 4), true);
        if ($decoded === false || rtrim(strtr(base64_encode($decoded), '+/', '-_'), '=') !== $v) return false;
        return $decoded;
    };
    $headRaw = $decode($parts[0]); $claimsRaw = $decode($parts[1]); $sig = $decode($parts[2]);
    if ($headRaw === false || $claimsRaw === false || $sig === false || strlen($sig) !== 64) return false;
    $head = json_decode($headRaw, true); $claims = json_decode($claimsRaw, true);
    if (!is_array($head) || !is_array($claims) || ($head['alg'] ?? '') !== 'EdDSA' || ($head['typ'] ?? '') !== 'JWT' || ($head['v'] ?? null) !== 1) return false;
    $key = base64_decode('t6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=', true); if (!is_string($key) || strlen($key) !== 32) return false;
    try { if (!sodium_crypto_sign_verify_detached($sig, $parts[0] . '.' . $parts[1], $key)) return false; } catch (Throwable $e) { return false; }
    return isset($claims['exp'],$claims['nbf'],$claims['aud']) && is_int($claims['exp']) && is_int($claims['nbf']) && is_string($claims['aud']) && $claims['exp'] > time() && $claims['nbf'] <= time() && hash_equals(strtolower($audience), strtolower($claims['aud']));
}

function s4StandaloneTorobEndpoint(): void {
    $isFeed = isset($_GET['torob_feed']);
    if (!$isFeed) {
        if (!function_exists('sodium_crypto_sign_verify_detached')) s4StandaloneJson(['error' => 'PHP sodium is required.'], 503);
        $token = (string)($_SERVER['HTTP_X_TOROB_TOKEN'] ?? ''); $version = (string)($_SERVER['HTTP_X_TOROB_TOKEN_VERSION'] ?? '');
        $parsed = parse_url(s4StandaloneBaseUrl());
        $host = strtolower((string)($parsed['host'] ?? ''));
        if (isset($parsed['port'])) $host .= ':' . (int)$parsed['port'];
        if (!$host || !s4StandaloneTorobJwtValid($token, $version, $host)) s4StandaloneJson(['error' => 'Invalid Torob token.'], 401);
    }
    $rows = s4StandaloneProductRows(); $items = [];
    foreach ($rows as $p) $items[(string)$p['stable_id']] = json_encode(s4StandaloneTorobItem($p), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($isFeed) s4StandaloneJson(['api_version' => 'torob_api_v3', 'total' => count($items), 'products' => array_values(array_map(static fn($x) => json_decode($x, true), $items))]);
    $raw = file_get_contents('php://input'); $body = json_decode(is_string($raw) ? $raw : '', true);
    if (!is_array($body) || !$body) s4StandaloneJson(['error' => 'Invalid request.'], 400);
    $allowed = ['page_urls','page_uniques','page','sort','cursor']; if (array_diff(array_keys($body), $allowed)) s4StandaloneJson(['error' => 'Invalid parameters.'], 400);
    $ids = array_keys($items); $sortIds = static function(array $a, string $field) use ($rows): array {
        $times = [];
        foreach ($rows as $p) $times[(string)$p['stable_id']] = max(0, (int)($p[$field] ?? 0));
        usort($a, static function($left, $right) use ($times) { $d = ($times[$right] ?? 0) <=> ($times[$left] ?? 0); return $d !== 0 ? $d : strcmp((string)$right, (string)$left); });
        return $a;
    };
    $list = []; $current = 1; $next = null; $total = 0; $max = 1;
    $urlMode = array_key_exists('page_urls', $body); $idMode = array_key_exists('page_uniques', $body);
    if ($urlMode || $idMode) {
        if ($urlMode === $idMode || count($body) !== 1) s4StandaloneJson(['error' => 'Choose one request mode.'], 400);
        $values = $body[$urlMode ? 'page_urls' : 'page_uniques'];
        if (!is_array($values) || !$values || count($values) > 1000) s4StandaloneJson(['error' => 'Invalid lookup list.'], 400);
        $wanted = [];
        foreach ($values as $value) {
            if (!is_string($value) || strlen($value) > 1500) s4StandaloneJson(['error' => 'Invalid lookup.'], 400);
            $wanted[$value] = true;
        }
        if ($idMode) foreach ($wanted as $id => $_) if (isset($items[$id])) $list[] = json_decode($items[$id], true);
        else foreach ($items as $id => $encoded) if (isset($wanted[s4StandaloneProductUrl($id)])) $list[] = json_decode($encoded, true);
        $total = count($list); $max = max(1, (int)ceil($total / 100));
    } else {
        $sort = $body['sort'] ?? '';
        if (!is_string($sort) || !in_array($sort, ['date_added_desc','date_updated_desc','product_id_desc'], true)) s4StandaloneJson(['error' => 'Invalid sort.'], 400);
        $ids = $sort === 'date_added_desc' ? $sortIds($ids, 'created_ts') : ($sort === 'date_updated_desc' ? $sortIds($ids, 'updated_ts') : (function(array $v): array { rsort($v, SORT_STRING); return $v; })($ids));
        if (array_key_exists('page', $body)) {
            if (count($body) !== 2 || !is_int($body['page']) || $body['page'] < 1) s4StandaloneJson(['error' => 'Invalid page.'], 400);
            $current = (int)$body['page']; $total = count($ids); $max = max(1, (int)ceil($total / 100));
            $selected = $current > $max ? [] : array_slice($ids, ($current - 1) * 100, 100);
            foreach ($selected as $id) if (isset($items[$id])) $list[] = json_decode($items[$id], true);
        } else {
            if ($sort !== 'product_id_desc' || count($body) > 2 || (array_key_exists('cursor', $body) && (!is_string($body['cursor']) || !preg_match('~^sp_[a-f0-9]{32}$~D', $body['cursor'])))) s4StandaloneJson(['error' => 'Invalid cursor.'], 400);
            $cursor = (string)($body['cursor'] ?? ''); $current = null; $total = null; $max = null;
            foreach ($ids as $id) { if ($cursor !== '' && strcmp($id, $cursor) >= 0) continue; $list[] = json_decode($items[$id], true); if (count($list) > 100) { array_pop($list); $next = end($list)['page_unique'] ?? null; break; } }
        }
    }
    foreach ($list as &$item) if (!is_array($item)) s4StandaloneJson(['error' => 'Catalog snapshot is invalid.'], 503); else $item['spec'] = (object)[]; unset($item);
    s4StandaloneJson(['api_version' => 'torob_api_v3', 'current_page' => $current, 'total' => $total, 'max_pages' => $max, 'next_cursor' => $next, 'products' => $list]);
}

function s4StandalonePublicRequest(): bool {
    if (!s4StandaloneEnabled()) return false;
    if (isset($_GET['s4_admin']) || isset($_GET['admin'])) return false;
    if (isset($_GET['s4_standalone_asset']) || isset($_GET['s4_standalone_payment']) || isset($_GET['torob_feed']) || isset($_GET['s4_torob_products'])) return true;
    $action = (string)($_POST['action'] ?? $_GET['action'] ?? '');
    if ($action !== '') return in_array($action, ['scraper_get_payment_gateways','scraper_get_iran_cities','scraper_calc_shipping','scraper_neshan_geocode','scraper_track_event','scraper_get_product','scraper_submit_support_chat','scraper_ai_enrich_one_image','scraper_custom_checkout_place_order'], true);
    $allowed = ['product','s4_standalone','s4_paid','s4_order','s4_gateway','s4_sig','_','_v'];
    return empty($_POST) && !array_diff(array_keys($_GET), $allowed);
}

function s4StandalonePaidOrderFromReturn(): ?array {
    if ((string)($_GET['s4_paid'] ?? '') !== '1') return null;
    $orderId = s4StandaloneRawValue($_GET['s4_order'] ?? '', 100);
    $gateway = strtolower(s4StandaloneRawValue($_GET['s4_gateway'] ?? '', 40));
    $sig = trim((string)($_GET['s4_sig'] ?? ''));
    if ($orderId === '' || $gateway === '' || $sig === '') return null;
    $expected = hash_hmac('sha256', $orderId . '|' . $gateway, s4StandaloneNonce());
    if (!hash_equals($expected, $sig)) return null;
    $orders = s4StandaloneReadJsonFile(s4StandaloneOrderFile(), []);
    $order = is_array($orders[$orderId] ?? null) ? $orders[$orderId] : null;
    if (!$order || (string)($order['status'] ?? '') !== 'paid' || (string)($order['payment_method'] ?? '') !== $gateway) return null;
    $cfg = s4StandaloneConfig();
    return ['order_id' => $orderId, 'order_key' => (string)($order['order_key'] ?? ''),
        'total' => (float)($order['total'] ?? 0), 'total_formatted' => s4StandaloneFormatPrice((float)($order['total'] ?? 0)),
        'payment_method' => $gateway, 'payment_title' => (string)($order['payment_title'] ?? $gateway),
        'message' => (string)($cfg['checkout_success_msg'] ?? 'سفارش شما با موفقیت تکمیل شد.'), 'paid' => true];
}

function s4StandaloneRender(): void {
    $cfg = s4StandaloneConfig(); $rows = s4StandaloneProductRows(); $products = [];
    foreach ($rows as $p) $products[] = s4StandaloneProductForClient($p);
    $requested = s4StandaloneRawValue($_GET['product'] ?? '', 150); $pageProduct = $requested !== '' ? s4StandaloneProductById($requested) : null;
    $base = s4StandaloneBaseUrl(); $canonical = $pageProduct ? s4StandaloneProductUrl((string)$pageProduct['stable_id']) : $base;
    $boot = ['mode' => 'standalone', 'settings' => [
        'shop_title' => (string)$cfg['shop_title'], 'shop_subtitle' => (string)$cfg['shop_subtitle'], 'accent_color' => (string)$cfg['accent_color'], 'currency_symbol' => (string)$cfg['currency_symbol'], 'contact_phone' => (string)$cfg['contact_phone'], 'support_hours' => (string)$cfg['support_hours'], 'top_bar_notice' => (string)$cfg['top_bar_notice'], 'show_top_bar' => !empty($cfg['show_top_bar']), 'show_features_banner' => !empty($cfg['show_features_banner']), 'show_animated_stats' => !empty($cfg['show_animated_stats']), 'show_special_badge' => !empty($cfg['show_special_badge']), 'sticky_header' => !empty($cfg['sticky_header']), 'default_column_layout' => '1', 'products_per_page' => max(1, (int)$cfg['products_per_page']), 'store_template' => (string)$cfg['store_template'], 'store_palette' => (string)$cfg['store_palette'], 'enable_custom_checkout' => !empty($cfg['enable_custom_checkout']), 'checkout_title' => (string)$cfg['checkout_title'], 'checkout_note' => (string)$cfg['checkout_note'], 'checkout_require_login' => false, 'checkout_field_name' => !empty($cfg['checkout_field_name']), 'checkout_field_name_req' => !empty($cfg['checkout_field_name_req']), 'checkout_field_phone' => !empty($cfg['checkout_field_phone']), 'checkout_field_phone_req' => !empty($cfg['checkout_field_phone_req']), 'checkout_field_email' => !empty($cfg['checkout_field_email']), 'checkout_field_email_req' => !empty($cfg['checkout_field_email_req']), 'checkout_field_province' => !empty($cfg['checkout_field_province']), 'checkout_field_province_req' => !empty($cfg['checkout_field_province_req']), 'checkout_field_city' => !empty($cfg['checkout_field_city']), 'checkout_field_city_req' => !empty($cfg['checkout_field_city_req']), 'checkout_field_address' => !empty($cfg['checkout_field_address']), 'checkout_field_address_req' => !empty($cfg['checkout_field_address_req']), 'checkout_field_postal' => !empty($cfg['checkout_field_postal']), 'checkout_field_postal_req' => !empty($cfg['checkout_field_postal_req']), 'checkout_field_notes' => !empty($cfg['checkout_field_notes']), 'checkout_field_notes_req' => !empty($cfg['checkout_field_notes_req']), 'checkout_show_gateways' => !empty($cfg['checkout_show_gateways']), 'checkout_cod_label' => (string)$cfg['checkout_cod_label'], 'checkout_success_msg' => (string)$cfg['checkout_success_msg'], 'checkout_show_shipping' => !empty($cfg['checkout_show_shipping']), 'checkout_show_map' => false, 'neshan_api_key_set' => false, 'enable_ai_product_images' => false, 'enable_support_chat' => !empty($cfg['enable_support_chat']), 'chat_theme' => (string)$cfg['chat_theme'], 'chat_button_style' => (string)$cfg['chat_button_style'], 'chat_button_position' => (string)$cfg['chat_button_position'], 'chat_window_title' => (string)$cfg['chat_window_title'], 'chat_welcome_message' => (string)$cfg['chat_welcome_message'], 'free_shipping_threshold' => (float)$cfg['free_shipping_threshold'], 'catalog_source' => 'scraper', 'catalog_merge_prefer' => 'scraper', 'shop_title_font' => 'system', 'app_font' => 'system'], 'products' => $products, 'urls' => ['account' => '#', 'admin' => $base . '?s4_admin=1', 'home' => $base, 'checkout' => $base . '?s4_standalone=1', 'shop' => $base], 'ajax' => ['ajaxUrl' => $base . '?s4_standalone=1', 'cartNonce' => s4StandaloneNonce(), 'chatNonce' => s4StandaloneNonce(), 'checkoutUrl' => $base . '?s4_standalone=1'], 'gateways' => s4StandaloneGatewayList(), 'paid_order' => s4StandalonePaidOrderFromReturn(), 'meta' => ['version' => defined('APP_VERSION') ? APP_VERSION : 'standalone', 'asset_ver' => s4StandaloneAssetVersion(), 'engine' => 'react', 'count' => count($products), 'total_count' => count($products), 'catalog_source' => 'scraper', 'scraper_count' => count($products), 'woo_count' => 0, 'is_admin' => false, 'standalone' => true, 'payment_notice' => s4StandalonePaymentNotice()]];
    $json = json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
    $title = $pageProduct ? $pageProduct['title'] . ' | ' . $cfg['shop_title'] : (string)$cfg['shop_title'];
    $desc = $pageProduct ? s4StandaloneRawValue($pageProduct['description'] ?? '', 500) : (string)$cfg['shop_subtitle'];
    $schema = null;
    if ($pageProduct) { $price = (float)$pageProduct['price']; $schema = ['@context'=>'https://schema.org','@type'=>'Product','name'=>$pageProduct['title'],'url'=>$canonical,'sku'=>$pageProduct['stable_id'],'description'=>$desc,'image'=>array_values(array_filter(array_merge([$pageProduct['image']], (array)$pageProduct['gallery']))),'offers'=>['@type'=>'Offer','url'=>$canonical,'priceCurrency'=>'IRR','price'=>s4StandaloneAmountInRial($price),'availability'=>!empty($pageProduct['in_stock']) && $price > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock']]; }
    $cssUrl = $base . '?s4_standalone_asset=storefront.css&v=' . rawurlencode(s4StandaloneAssetVersion()); $jsUrl = $base . '?s4_standalone_asset=storefront.js&v=' . rawurlencode(s4StandaloneAssetVersion());
    if (!headers_sent()) { header('Content-Type: text/html; charset=UTF-8'); header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0'); header('X-AMPHP-Storefront: standalone-react'); }
    echo '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="index,follow"><title>' . htmlspecialchars($title, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</title><link rel="canonical" href="' . htmlspecialchars($canonical, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"><meta property="og:url" content="' . htmlspecialchars($canonical, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"><meta property="og:title" content="' . htmlspecialchars($title, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"><meta name="description" content="' . htmlspecialchars($desc, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '">';
    if (is_array($schema)) echo '<script type="application/ld+json">' . json_encode($schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) . '</script>';
    echo '<link rel="stylesheet" href="' . htmlspecialchars($cssUrl, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '" id="amphp-storefront-css"><style>html,body{margin:0;padding:0;background:#f5f5f5}*{box-sizing:border-box}</style></head><body class="scraper-standalone-shop-takeover amphp-react-storefront amphp-bare"><div id="amphp-storefront-root" class="amphp-storefront-root" data-engine="react" dir="rtl"><div class="amphp-sf-bootwait" style="padding:32px 16px;text-align:center;font-family:Tahoma,sans-serif;color:#64748b;font-size:.95rem;font-weight:700">در حال بارگذاری…</div></div><script>window.AMPHP_STOREFRONT=' . ($json ?: '{}') . ';</script><script src="' . htmlspecialchars($jsUrl, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '" id="amphp-storefront-js"></script><script>setTimeout(function(){var e=document.getElementById("amphp-storefront-root");if(e&&!e.getAttribute("data-mounted")){e.innerHTML="<div style=\'padding:28px;text-align:center;font-family:Tahoma,sans-serif;color:#b91c1c;font-weight:800\'>فروشگاه بارگذاری نشد؛ کش مرورگر را پاک کنید.</div>"}},8000);</script></body></html>';
    exit;
}

function s4StandaloneDispatch(): void {
    if (!s4StandaloneEnabled() || !s4StandalonePublicRequest()) return;
    if (isset($_GET['s4_standalone_asset'])) {
        $file = (string)$_GET['s4_standalone_asset']; $body = s4StandaloneAssetBody($file);
        if ($body === '') s4StandaloneJson(['ok' => false, 'error' => 'storefront_asset_unavailable'], 404);
        while (@ob_get_level()) @ob_end_clean(); header('Content-Type: ' . ($file === 'storefront.js' ? 'application/javascript' : 'text/css') . '; charset=UTF-8'); header('Cache-Control: public, max-age=300'); echo $body; exit;
    }
    if (isset($_GET['s4_standalone_payment']) && $_GET['s4_standalone_payment'] === 'callback') s4StandalonePaymentCallback();
    if (isset($_GET['s4_torob_products']) || isset($_GET['torob_feed'])) s4StandaloneTorobEndpoint();
    $action = (string)($_POST['action'] ?? $_GET['action'] ?? '');
    if ($action === 'scraper_get_payment_gateways') s4StandaloneJson(['success' => true, 'data' => ['gateways' => s4StandaloneGatewayList(), 'notice' => s4StandalonePaymentNotice(), 'mode' => 'standalone']]);
    if ($action === 'scraper_get_iran_cities') {
        $map = [];
        foreach ([__DIR__.'/includes/geo/iran-cities.json',__DIR__.'/amphp/includes/geo/iran-cities.json',dirname(__DIR__).'/includes/geo/iran-cities.json'] as $path) if (is_readable($path)) { $map = json_decode((string)@file_get_contents($path), true); if (is_array($map)) break; }
        $province = s4StandaloneRawValue($_POST['province'] ?? $_GET['province'] ?? '', 200);
        s4StandaloneJson(['success' => true, 'data' => $province !== '' ? ['province' => $province, 'cities' => (array)($map[$province] ?? [])] : ['provinces' => array_keys($map), 'map' => $map]]);
    }
    if ($action === 'scraper_calc_shipping') s4StandaloneJson(['success' => true, 'data' => ['methods' => s4StandaloneShippingMethods(s4StandaloneNumber($_POST['subtotal'] ?? 0)), 'source' => 'standalone']]);
    if ($action === 'scraper_get_product') { $p = s4StandaloneProductById(s4StandaloneRawValue($_POST['id'] ?? '', 150)); s4StandaloneJson(['success' => (bool)$p, 'data' => ['product' => $p ? s4StandaloneProductForClient($p) : null]] , $p ? 200 : 404); }
    if ($action === 'scraper_track_event') s4StandaloneJson(['success' => true, 'data' => ['recorded' => false, 'mode' => 'standalone']]);
    if ($action === 'scraper_neshan_geocode') s4StandaloneJson(['success' => false, 'data' => 'تبدیل مختصات در حالت مستقل تا زمان تنظیم سرویس نشان در دسترس نیست.'], 503);
    if ($action === 'scraper_ai_enrich_one_image') s4StandaloneJson(['success' => false, 'data' => 'غنی‌سازی تصویر هوش مصنوعی به اتصال وردپرس/هوش مصنوعی نیاز دارد.'], 503);
    if ($action === 'scraper_submit_support_chat') {
        $chatNonce = (string)($_POST['nonce'] ?? $_POST['chat_nonce'] ?? '');
        if (!s4StandaloneNonceValid($chatNonce)) s4StandaloneJson(['success' => false, 'data' => 'نشست پشتیبانی نامعتبر یا منقضی شده است. صفحه را تازه کنید.'], 403);
        $log = s4StandaloneReadJsonFile(s4StandaloneChatFile(), []); if (!is_array($log)) $log = [];
        $sid = preg_replace('~[^A-Za-z0-9_-]~', '', (string)($_POST['session_id'] ?? '')) ?: substr(hash('sha256', microtime(true) . mt_rand()), 0, 18);
        $log[] = ['session_id' => $sid, 'message' => s4StandaloneRawValue($_POST['message'] ?? '', 2000), 'product_id' => s4StandaloneRawValue($_POST['product_id'] ?? '', 150), 'created_at' => time()];
        s4StandaloneWriteJsonFile(s4StandaloneChatFile(), array_slice($log, -1000));
        s4StandaloneJson(['success' => true, 'data' => ['session_id' => $sid, 'reply' => 'پیام شما دریافت شد. پشتیبانی فروشگاه در اولین فرصت پاسخ می‌دهد.']]);
    }
    if ($action === 'scraper_custom_checkout_place_order') s4StandalonePlaceOrder();
    if ($action !== '') s4StandaloneJson(['success' => false, 'data' => 'عملیات مستقل پشتیبانی نمی‌شود.'], 400);
    s4StandaloneRender();
}
}
