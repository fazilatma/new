// v10.850 — Basalam send lanes must not stall behind a single reconcile row,
// and lane-3 urgent reports must show live queue status.
//
// Live probe (sabashopping.ir, v10.849): urgent/fast/detail lanes had zero
// waiting rows (idle-empty, not deadlocked) while the reconcile lane crawled
// at ~1 item per 20-40s (single worker, read-kind adaptive limit learned down
// to 2 after repeated Basalam 429s) with ~30k items queued behind it. The
// stored lane-3 reports also kept their frozen "queued in lane 3" text long
// after their rows had finished.
//
// Fix: (1) when the detail lane is idle, the pump moves the oldest untouched
// auto-sync reconcile waiter onto the detail lane under its flock + the queue
// mutex (full re-check on disk), so a second physical worker drains the
// reconcile backlog in parallel; (2) bsl_queue_status overlays live entry
// status onto stored lane-3 reports (done/failed/superseded).
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('v10.850 reconcile overflow moves untouched waiter to idle detail lane', () => {
  const a = php.indexOf('function bslRebalanceReconcileOverflowToDetail(array $queue): array {');
  assert.ok(a > 0, 'overflow rebalance fn found');
  const b = php.indexOf('function bslCronPumpProfileLanes(): array {', a);
  assert.ok(b > a, 'overflow fn bounded by pump fn');
  const fn = php.slice(a, b);
  assert.ok(fn.includes("if($detailActive)return ['changed'=>false,'reason'=>'detail_not_idle']"), 'detail idle required');
  assert.ok(fn.includes("if(!$recRunning)return ['changed'=>false,'reason'=>'reconcile_not_running']"), 'running reconcile row required');
  assert.ok(fn.includes('no_safe_reconcile_waiter'), 'safe waiter required');
  assert.ok(fn.includes("!empty($row['auto_sync'])"), 'auto-sync rows only');
  assert.ok(fn.includes("(int)($row['current']??0)<=0"), 'untouched rows only');
  assert.ok(fn.includes('queueHasExplicitUserStop'), 'user stop respected');
  assert.ok(fn.includes('detail_lock_held'), 'detail flock probed');
  assert.ok(fn.includes('BSL_QUEUE_MUTEX_FILE'), 'queue mutex taken');
  assert.ok(fn.includes("bslRowLane($disk['entries'][$idx])!=='reconcile'"), 'disk re-check of lane');
  assert.ok(fn.includes("$disk['entries'][$idx]['lane']='detail'"), 'lane flipped on disk');
  assert.ok(fn.includes('sendQueueAtomicWrite(BSL_QUEUE_FILE,$disk)'), 'atomic queue write');
  assert.ok(fn.includes('reconcile_waiter_moved_to_detail'), 'success reason marker');
  assert.ok(!fn.includes('profileOrderedProducts'), 'payload untouched (no rehydration)');
});

test('v10.850 pump invokes overflow rebalance and refreshes queue', () => {
  assert.ok(
    php.includes("$recOverflow=bslRebalanceReconcileOverflowToDetail($queue);if(!empty($recOverflow['changed']))$queue=bslReadQueue();"),
    'pump calls overflow after fast->detail rebalance');
  assert.ok(php.includes("'rec_overflow'=>$recOverflow"), 'pump output carries rec_overflow');
});

test('v10.850 lane-3 reports overlay live queue status', () => {
  const a = php.indexOf('function bslOverlayUrgentReportStatuses(array $reports,array $entries): array {');
  assert.ok(a > 0, 'overlay helper found');
  const b = php.indexOf("if(isset($_GET['bsl_queue_status'])){", a);
  assert.ok(b > a, 'overlay helper before status handler');
  const fn = php.slice(a, b);
  assert.ok(fn.includes("$rep['queued']=false;$rep['synced']=true;"), 'done rows un-queued + synced');
  assert.ok(fn.includes("completion_kind"), 'superseded rows distinguished');
  assert.ok(fn.includes("$rep['queued']=false;$rep['synced']=false;"), 'failed rows un-queued');
  assert.ok(fn.includes("$rep['queued']=true;"), 'active rows stay queued');
  assert.ok(fn.includes('s4UrgentFormatLane3ReportLine'), 'summary line regenerated');
  assert.ok(php.includes('bslOverlayUrgentReportStatuses(s4UrgentLoadLane3Reports(25)'), 'summary branch overlays');
  assert.ok(php.includes("bslOverlayUrgentReportStatuses($queue['urgent_inquiry_reports']"), 'full branch overlays');
});

test('v10.850 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.853';"), 'php version bumped');
  assert.ok(php.includes("{v:'10.853'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.853'"), 'node changelog entry');
});
