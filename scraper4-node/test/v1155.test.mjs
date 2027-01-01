// v10.851 — reconcile overflow must accept cell-equalize rows, not only
// periodic auto-sync rows.
//
// Live on v10.850: the overflow rebalance never moved a row. Destination-
// equalize rows («برابر‌سازی مقصد») are enqueued with
// 'auto_sync'=>$isPeriodicQueue, which is false for cell_equalize triggers,
// so the pick guard rejected every waiter (no_safe_reconcile_waiter) while
// the detail lane sat idle. System rows — periodic auto-sync OR
// cell-equalize origin/trigger — that are untouched and not user-stopped
// are safe to relabel onto the detail lane; the products payload is never
// rewritten, and its file is resolved through the standard resolver so
// fan-out rows without a recorded path are covered too.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('v10.851 overflow pick accepts periodic or cell-equalize system rows', () => {
  const a = php.indexOf('function bslRebalanceReconcileOverflowToDetail(array $queue): array {');
  assert.ok(a > 0, 'overflow fn found');
  const b = php.indexOf('function bslCronPumpProfileLanes(): array {', a);
  assert.ok(b > a, 'overflow fn bounded by pump fn');
  const fn = php.slice(a, b);
  assert.ok(
    fn.includes("(!empty($row['auto_sync'])||(string)($row['origin']??'')==='cell_equalize'||(string)($row['trigger']??'')==='cell_equalize')"),
    'pick guard accepts cell_equalize origin/trigger');
  assert.ok(fn.includes("(int)($row['current']??0)<=0"), 'untouched rows only');
  assert.ok(fn.includes("queueHasExplicitUserStop('bsl',(string)($row['id']??''))"), 'user stop respected at pick');
  assert.ok(
    fn.includes("(empty($disk['entries'][$idx]['auto_sync'])&&(string)($disk['entries'][$idx]['origin']??'')!=='cell_equalize'&&(string)($disk['entries'][$idx]['trigger']??'')!=='cell_equalize')"),
    'disk re-check mirrors pick guard');
  assert.ok(fn.includes('bslResolveQueueProductsFile($pick)'), 'products file via standard resolver');
  assert.ok(fn.includes("if($qid===''||$file===''||!is_file($file))"), 'payload existence still required');
  assert.ok(fn.includes("$disk['entries'][$idx]['lane']='detail'"), 'lane flip unchanged');
});

test('v10.851 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.854';"), 'php version bumped');
  assert.ok(php.includes("{v:'10.854'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.854'"), 'node changelog entry');
});
