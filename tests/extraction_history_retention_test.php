<?php
/**
 * Offline regression suite for the bounded extraction-history contract.
 *
 * Only the pure retention helpers are extracted from scraper4.php. No
 * application bootstrap, runtime JSON, filesystem state, network request, or
 * live API is used here.
 *
 * Run with:
 *   php -d memory_limit=512M tests/extraction_history_retention_test.php
 */
declare(strict_types=1);

error_reporting(E_ALL);
ini_set('display_errors', '1');
ini_set('memory_limit', '512M');

$root = dirname(__DIR__);
$source = file_get_contents($root . '/scraper4.php');
if (!is_string($source) || $source === '') throw new RuntimeException('scraper4.php is unreadable');

function extract_history_named_function(string $source, string $wanted): string {
    $tokens = token_get_all($source);
    for ($i = 0, $count = count($tokens); $i < $count; $i++) {
        if (!is_array($tokens[$i]) || $tokens[$i][0] !== T_FUNCTION) continue;
        $j = $i + 1;
        while ($j < $count && is_array($tokens[$j]) && $tokens[$j][0] === T_WHITESPACE) $j++;
        if ($j >= $count || !is_array($tokens[$j]) || $tokens[$j][0] !== T_STRING || $tokens[$j][1] !== $wanted) continue;
        $code = '';
        $depth = 0;
        $opened = false;
        for (; $i < $count; $i++) {
            $text = is_array($tokens[$i]) ? $tokens[$i][1] : $tokens[$i];
            $code .= $text;
            if ($text === '{') { $depth++; $opened = true; }
            elseif ($text === '}' && $opened && --$depth === 0) return $code;
        }
    }
    throw new RuntimeException('function not found: ' . $wanted);
}

if (!defined('EXTRACT_HISTORY_DEFAULT_LIMIT')) define('EXTRACT_HISTORY_DEFAULT_LIMIT', 20);
if (!defined('EXTRACT_HISTORY_MAX_LIMIT')) define('EXTRACT_HISTORY_MAX_LIMIT', 200);
function loadConnections(): array { return []; }
eval(extract_history_named_function($source, 'extractHistoryLimit'));
eval(extract_history_named_function($source, 'extractHistoryEntryTimestamp'));
eval(extract_history_named_function($source, 'extractHistoryPruneQueue'));

$checks = 0;
function check_history(bool $condition, string $message): void {
    global $checks;
    $checks++;
    if (!$condition) throw new RuntimeException('FAIL: ' . $message);
    echo "PASS: {$message}\n";
}

$fixture = ['entries' => [
    ['id' => 'old-done', 'status' => 'done', 'done_at' => 100],
    ['id' => 'new-failed', 'status' => 'failed', 'done_at' => 300],
    ['id' => 'mid-done', 'status' => 'done', 'done_at' => 200],
    ['id' => 'active', 'status' => 'running', 'updated_at' => 400],
    ['id' => 'waiting', 'status' => 'waiting', 'updated_at' => 500],
    ['id' => 'pending', 'status' => 'pending', 'updated_at' => 600],
    ['id' => 'resume-failed', 'status' => 'failed', 'done_at' => 50, 'resumable' => true],
]];
$trimmed = extractHistoryPruneQueue($fixture, 2);
$rows = (array)($trimmed['queue']['entries'] ?? []);
$ids = array_values(array_filter(array_map(static fn($row) => is_array($row) ? ($row['id'] ?? '') : '', $rows)));
$terminalCount = count(array_filter($rows, static fn($row) => is_array($row) && in_array($row['status'] ?? '', ['done', 'failed', 'error', 'superseded', 'cancelled'], true) && empty($row['resumable']) && empty($row['resume_needed']) && empty($row['resuming']) && empty($row['stop_requested'])));
check_history($terminalCount === 2, 'the configured cap applies to terminal extraction rows');
check_history(in_array('new-failed', $ids, true) && in_array('mid-done', $ids, true), 'the newest successful and failed records remain');
check_history(!in_array('old-done', $ids, true), 'the oldest terminal record is removed');
check_history(in_array('active', $ids, true) && in_array('waiting', $ids, true) && in_array('pending', $ids, true), 'active and unknown nonterminal rows are never removed by retention');
check_history(in_array('resume-failed', $ids, true), 'failed checkpoint rows remain available for Continue');
check_history(extractHistoryLimit([]) === 20, 'the default retention limit is twenty');
check_history(extractHistoryLimit(['extract_history_limit' => 7, 'keep_reports' => 2]) === 7, 'the new setting takes precedence over the legacy key');
check_history(extractHistoryLimit(['keep_reports' => 6]) === 6, 'legacy keep_reports remains a compatible fallback');
check_history(extractHistoryLimit(['extract_history_limit' => 999]) === 200, 'the retention setting is capped at two hundred');
check_history(extractHistoryLimit(['extract_history_limit' => 0]) === 20, 'zero or invalid limits fall back to the default');

check_history((bool)preg_match("~const APP_VERSION\\s*=\\s*'10\\.779'~", $source), 'source version is 10.779');
check_history(strpos($source, 'EXTRACT_HISTORY_DEFAULT_LIMIT = 20') !== false, 'source declares the default limit');
check_history(strpos($source, "'extract_history_limit'") !== false, 'connections persistence uses the canonical setting');
check_history(strpos($source, 'حداکثر تعداد سوابق استخراج') !== false, 'general settings expose the history control');
check_history(strpos($source, 'extractPrunePersistedHistory') !== false, 'queue reads/settings saves trigger persisted pruning');
check_history(strpos(file_get_contents($root . '/CHANGELOG.md'), '## scraper4 10.779') !== false, 'release changelog contains 10.779');

printf("OK: %d extraction-history checks passed\n", $checks);
