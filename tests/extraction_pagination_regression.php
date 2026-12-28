<?php
/**
 * Offline regression suite for list pagination evidence.
 *
 * Run with:
 *   php -d memory_limit=512M tests/extraction_pagination_regression.php
 *
 * Only the two pure evidence helpers are extracted from scraper4.php. No
 * application bootstrap, filesystem state, network request, or live API is
 * used here.
 */
declare(strict_types=1);
error_reporting(E_ALL);
ini_set('display_errors', '1');
ini_set('memory_limit', '512M');

$root = dirname(__DIR__);
$source = file_get_contents($root . '/scraper4.php');
if (!is_string($source) || $source === '') {
    throw new RuntimeException('scraper4.php is unreadable');
}

function extract_named_function(string $source, string $wanted): string {
    $tokens = token_get_all($source);
    $count = count($tokens);
    for ($i = 0; $i < $count; $i++) {
        if (!is_array($tokens[$i]) || $tokens[$i][0] !== T_FUNCTION) continue;
        $j = $i + 1;
        while ($j < $count && is_array($tokens[$j]) && $tokens[$j][0] === T_WHITESPACE) $j++;
        if ($j >= $count || !is_array($tokens[$j]) || $tokens[$j][0] !== T_STRING || $tokens[$j][1] !== $wanted) continue;
        $code = '';
        $depth = 0;
        $opened = false;
        for (; $i < $count; $i++) {
            $token = $tokens[$i];
            $text = is_array($token) ? $token[1] : $token;
            $code .= $text;
            if ($text === '{') {
                $depth++;
                $opened = true;
            } elseif ($text === '}' && $opened && --$depth === 0) {
                return $code;
            }
        }
    }
    throw new RuntimeException('function not found: ' . $wanted);
}

eval(extract_named_function($source, 'extractListEvidenceSummary'));
eval(extract_named_function($source, 'extractListEvidenceIdentity'));

$checks = 0;
function check(bool $condition, string $message): void {
    global $checks;
    $checks++;
    if (!$condition) throw new RuntimeException('FAIL: ' . $message);
    echo "PASS: {$message}\n";
}

$pages = [
    ['page' => 1, 'ok' => true, 'api_total_pages' => 4],
    ['page' => 2, 'ok' => true, 'api_total_pages' => 4],
];
$keys = ['p1' => 1, 'p2' => 1];
$urls = ['https://shop.test/p/1' => 1, 'https://shop.test/p/2' => 1];
$ids = ['snp-1' => 1, 'snp-2' => 1];

$cap = extractListEvidenceSummary($pages, $keys, $urls, $ids, 'max_pages_reached', false, 2, false);
check(empty($cap['complete']), 'page cap is incomplete');
check(!empty($cap['max_pages_reached']), 'page cap reason is explicit');
check((int)$cap['pages_attempted'] === 2 && (int)$cap['api_total_pages'] === 4, 'attempted and API totals are retained');
check((int)$cap['unique_url_count'] === 2 && (int)$cap['unique_id_count'] === 2, 'unique URL and ID counts are retained');

$natural = extractListEvidenceSummary($pages, $keys, $urls, $ids, 'api_total_pages', true, 10, false);
check(!empty($natural['complete']) && !empty($natural['natural_end']), 'explicit API end is complete');
$auditable = extractListEvidenceSummary($pages, $keys, $urls, $ids, 'api_total_pages', true, 10, false, true);
check($auditable['unique_urls'] === array_keys($urls), 'full URL identity set is in the audit report');
check($auditable['unique_ids'] === array_keys($ids), 'full ID identity set is in the audit report');
check(count($auditable['page_evidence']) === 2, 'per-page evidence is in the audit report');

foreach (['empty_page_streak', 'next_selector_missing', 'basalam_cursor_missing', 'page_fetch_error', 'time_budget'] as $reason) {
    $incomplete = extractListEvidenceSummary($pages, $keys, $urls, $ids, $reason, false, 10, false);
    check(empty($incomplete['complete']) && empty($incomplete['natural_end']), $reason . ' cannot claim natural end');
}

$identity = extractListEvidenceIdentity([
    'link' => 'https://snappshop.ir/product/snp-123?utm_source=regression',
]);
check($identity['url'] === 'https://snappshop.ir/product/snp-123', 'product URL is canonicalized for comparison');
check($identity['id'] === 'snp-123', 'SnappShop product ID is extracted from URL');

$identityBySku = extractListEvidenceIdentity(['sku' => 'custom-456', 'title' => 'A']);
check($identityBySku['id'] === 'custom-456', 'SKU is a fallback identity');

check((bool)preg_match("~const APP_VERSION\\s*=\\s*'10\\.778'~", $source), 'source version is 10.778');
check(strpos($source, "{v:'10." . "778'") !== false, 'inline changelog contains 10.778');
check(strpos(file_get_contents($root . '/CHANGELOG.md'), '## scraper4 10.778') !== false, 'release changelog contains 10.778');
check(strpos($source, '\'list_evidence\'=> $_listEvidenceReport') !== false, 'final report carries full pagination evidence');
check(strpos($source, "'invalid_rows'") !== false, 'invalid rows are counted separately from fetched rows');
check(strpos($source, '\'ok\'=>($_finalComplete&&$_productsSavedFinal)') !== false, 'partial/failing final runs do not claim ok');

printf("OK: %d checks passed\n", $checks);
