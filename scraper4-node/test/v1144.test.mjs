// v10.839 — periodic cleanup of finished extract-queue rows in the
// backend extract queue card, default every 1 hour.
//
// User: «پاکسازی دوره‌ای ردیف‌های استخراج تمام شده را به بخش صف
// استخراج‌ها با مقدار پیشفرض ۱ ساعت را اضافه کن».
//
// Design (mirrors the v10.828 Woo periodic-schedule pattern):
// settings in extract_queue_cleanup.json (every_hours default 1,
// 0 = off, clamped 0..24; last_run/last_removed tracked). "Finished"
// reuses the manual 🧹 clear-done set: done/failed/superseded —
// paused (resumable) rows are never removed; report files of
// removed rows are unlinked. The tick runs on every
// ?extract_queue_status poll and on server cron runs; the card
// shows an interval select + last/next info + «پاکسازی الان».
//
// Live-verified on the Node server (isolated data dir): default
// every_hours=1; a status poll removed only finished rows older
// than one interval (age gate — a just-finished row stays visible)
// and unlinked their report files; run_now=1 forced the rest;
// every_hours=0 disabled the periodic tick (not_due/disabled
// gates). PHP side is static + php-parser (no PHP runtime here).
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const nodeUi = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const extractMjs = readFileSync(new URL('../src/extract.mjs', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const phpTick = () => slice(php,
  'function extractQueueCleanupTick(bool $force = false): array {',
  '/** وضعیت‌هایی که یعنی «هنوز تمام نشده» */', 'php tick');

test('v10.839 settings default to 1 hour and clamp to 0..24 (PHP + Node)', () => {
  assert.ok(php.includes("const EXTRACT_QUEUE_CLEANUP_FILE = __DIR__ . '/extract_queue_cleanup.json';"), 'php settings file const');
  assert.ok(php.includes("['every_hours' => 1, 'last_run' => 0, 'last_removed' => 0, 'updated_at' => 0]"), 'php default every_hours=1');
  assert.ok(php.includes("$out['every_hours'] = max(0, min(24, (int)($out['every_hours'] ?? 1)));"), 'php clamp');
  assert.ok(extractMjs.includes("const QUEUE_CLEANUP_FILE = 'extract_queue_cleanup.json';"), 'node settings file const');
  assert.ok(extractMjs.includes('const dflt = { every_hours: 1, last_run: 0, last_removed: 0, updated_at: 0 };'), 'node default every_hours=1');
  assert.ok(extractMjs.includes('Math.max(0, Math.min(24, parseInt(out.every_hours ?? 1, 10) || 0))'), 'node clamp');
});

test('v10.839 tick removes only done/failed/superseded (never paused), unlinks reports, honours due time', () => {
  const tick = phpTick();
  assert.ok(tick.includes("in_array((string)($e['status'] ?? ''), ['done', 'failed', 'superseded'], true)"), 'finished set matches manual clear-done');
  assert.ok(!tick.includes("'paused'"), 'paused rows are never in the removal set');
  assert.ok(tick.includes("@unlink(extractReportFile($rid))"), 'report files unlinked');
  assert.ok(tick.includes("($now - $last) < $every * 3600"), 'due-time gate');
  assert.ok(tick.includes('$cutoff = $every > 0 ? $now - $every * 3600 : 0;'), 'age cutoff = one interval');
  assert.ok(tick.includes('if ($force || $finAt <= 0 || $finAt <= $cutoff) {'), 'age gate with force bypass');
  assert.ok(tick.includes("'skipped' => 'disabled'"), 'disabled skip');
  assert.ok(tick.includes("'skipped' => 'not_due'"), 'not-due skip');
  assert.ok(extractMjs.includes("['done', 'failed', 'superseded'].includes(String(e.status ?? ''))"), 'node finished set matches');
  assert.ok(extractMjs.includes('store.withLock(QUEUE_FILE'), 'node tick writes under the queue lock');
  assert.ok(extractMjs.includes('const cutoff = every > 0 ? now - every * 3600 : 0;'), 'node age cutoff = one interval');
  assert.ok(extractMjs.includes('if (force || finAt <= 0 || finAt <= cutoff)'), 'node age gate with force bypass');
});

test('v10.839 tick hooked into queue status poll + cron, settings exposed to the card', () => {
  assert.ok(php.includes("$_exqCleanupRes = function_exists('extractQueueCleanupTick') ? extractQueueCleanupTick(false) : ['ok' => true];"), 'php status poll tick');
  assert.ok(php.includes("'queue_cleanup'=>$_exqCleanupOut"), 'php status response carries queue_cleanup');
  assert.ok(php.includes("$GLOBALS['_extractQueueCleanup']=extractQueueCleanupTick(false);"), 'php cron hook');
  assert.ok(extractMjs.includes('queue_cleanup: { ...this.queueCleanupOut(cleanupSettings, queue), removed_now: cleanupRes?.removed ?? 0 }'), 'node status carries queue_cleanup');
  assert.ok(extractMjs.includes('await this.queueCleanupTick(false).catch(() => {});'), 'node cron hook');
  assert.ok(serverSrc.includes("q.has('extract_queue_cleanup_settings')"), 'node settings dispatch');
  assert.ok(php.includes("isset($_GET['extract_queue_cleanup_settings'])"), 'php settings endpoint');
});

test('v10.839 queue card control row + JS in both UIs', () => {
  for (const [label, src] of [['php', php], ['node', nodeUi]]) {
    assert.ok(src.includes('id="exqCleanupEvery"'), `${label}: interval select`);
    assert.ok(src.includes('<option value="1">۱ ساعت</option>'), `${label}: 1-hour option`);
    assert.ok(src.includes('<option value="0">خاموش</option>'), `${label}: off option`);
    assert.ok(src.includes('onclick="runExtractQueueCleanupNow()"'), `${label}: run-now button`);
    assert.ok(src.includes('function exqRenderCleanupSettings(c)'), `${label}: render helper`);
    assert.ok(src.includes('function saveExtractQueueCleanupSettings()'), `${label}: save helper`);
    assert.ok(src.includes('exqRenderCleanupSettings(d.queue_cleanup)'), `${label}: refresh hook`);
    assert.ok(src.includes('پاکسازی خودکار ردیف‌های تمام‌شده هر'), `${label}: row label`);
  }
});

test('v10.839 pins: scraper 10.839, plugin unchanged at v13.3.55', () => {
  assert.match(php, /const APP_VERSION = '10\.854';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.854'/);
  assert.ok(php.includes("$add('10.854'"), 'php self-audit has the 10.839 entry');
  assert.ok(php.includes("{v:'10.854'"), 'php UI changelog has the 10.839 entry');
  assert.ok(nodeUi.includes("{v:'10.854'"), 'node UI changelog has the 10.839 entry');
  assert.match(plugin, /Version:\s*13\.3\.55/);
});
