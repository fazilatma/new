<?php
/**
 * fix-permissions.php — WebConsole Pro v2.9.1
 * Recursively make a project folder tree writable.
 *
 * Usage (run on the server):
 *   sudo php fix-permissions.php /var/www/myproject
 *   php fix-permissions.php /path/to/project          (as the web-server user)
 *   php fix-permissions.php /path/a /path/b           (several trees)
 *
 * What it does:
 *   - Directories  -> 0777 (always traversable/writable)
 *   - Files        -> 0666 (writable), executable files keep 0777
 *   - Symlinks are NEVER followed (their targets stay untouched)
 * Contents are never read or modified — only modes change.
 *
 * Why: project folders extracted from zip/tar archives keep the
 * archive's modes (often read-only or owned by another user), so the
 * app cannot persist profiles/queues/settings and data "disappears".
 */
declare(strict_types=1);

function wcp_fix_tree(string $dir, int $maxEntries = 200000): array
{
    $res = ['dirs' => 0, 'files' => 0, 'failed' => 0, 'skipped_links' => 0, 'capped' => false];
    if (!is_dir($dir) || is_link($dir)) { $res['failed']++; return $res; }
    $stack = [$dir]; $seen = 0;
    while ($stack) {
        $d = array_pop($stack);
        if (@chmod($d, 0777)) $res['dirs']++; else { $res['failed']++; echo "FAIL dir  $d\n"; }
        $items = @scandir($d);
        if (!is_array($items)) { $res['failed']++; echo "FAIL read $d\n"; continue; }
        foreach ($items as $it) {
            if ($it === '.' || $it === '..') continue;
            if (++$seen > $maxEntries) { $res['capped'] = true; break 2; }
            $path = $d . '/' . $it;
            if (is_link($path)) { $res['skipped_links']++; continue; }
            if (is_dir($path)) { $stack[] = $path; continue; }
            if (is_file($path)) {
                $mode = @fileperms($path);
                $target = ($mode !== false && ($mode & 0111)) ? 0777 : 0666;
                if (@chmod($path, $target)) $res['files']++; else { $res['failed']++; echo "FAIL file $path\n"; }
            }
        }
    }
    return $res;
}

if (empty($argv[1])) {
    fwrite(STDERR, "Usage: sudo php fix-permissions.php /path/to/project [/path2 ...]\n");
    exit(2);
}
$exit = 0;
foreach (array_slice($argv, 1) as $target) {
    $target = rtrim(trim($target), '/') ?: '/';
    if (!is_dir($target) || is_link($target)) {
        fwrite(STDERR, "Not a directory (or a symlink, refused): $target\n");
        $exit = 1;
        continue;
    }
    echo "Fixing: $target\n";
    $r = wcp_fix_tree($target);
    echo "  dirs={$r['dirs']} files={$r['files']} failed={$r['failed']} links_skipped={$r['skipped_links']}"
        . ($r['capped'] ? ' CAPPED_AT_LIMIT' : '') . "\n";
    if ($r['failed'] > 0) $exit = 1;
}
exit($exit);
