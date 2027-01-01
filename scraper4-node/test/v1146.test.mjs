// v13.3.55 — trash-all cleanup in the plugin panel is server-side.
//
// User: «در پنل افزونه، در بخش انتقال همهٔ محصولات به زباله‌دان،
// عملیات حذف محصولات بصورت سرور ساید باشد».
//
// Before: the page JS looped amphp_wc_cleanup_batch (20/request)
// from the browser; closing the tab stopped the job mid-run and
// the stop button only stopped the client loop.
//
// After (mirrors the torob-purge continuation pattern already in
// the plugin): start creates ONE server job (transient + active
// pointer option), schedules a single WP-Cron tick and processes
// the first chunk inline; cron_wc_cleanup_tick() keeps processing
// batches and reschedules itself until done/stopped/error — the
// job completes with the browser closed. The card polls the new
// status endpoint for live progress (resume display on load), and
// a stale-tick inline fallback keeps progress moving when WP-Cron
// is dead on the host. Stop unschedules server-side and records a
// stopped report. The batch endpoint remains as a manual
// single-step wrapper over the same engine (REST back-compat).
//
// No WP runtime in this sandbox: covered statically + php-parser,
// per repo convention. The pre-existing v1135 cleanup surface
// (renderer, nonce, start/batch AJAX names) is preserved.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const nodeUi = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const processBody = () => slice(plugin,
  'private static function wc_cleanup_process( $token, $limit = 100 ) {',
  'private static function wc_cleanup_batch( $token ) {', 'cleanup process');
const startBody = () => slice(plugin,
  'private static function wc_cleanup_start( $confirm ) {',
  'private static function wc_cleanup_tick_limit()', 'cleanup start');

test('v13.3.55 start creates one server job, schedules cron tick, runs first chunk inline', () => {
  const st = startBody();
  assert.ok(st.includes("get_option( 'amphp_wc_cleanup_active', '' )"), 'active-job pointer checked');
  assert.ok(st.includes("'already_running' => true"), 'second start returns the running job');
  assert.ok(st.includes("update_option( 'amphp_wc_cleanup_active', $token, false )"), 'pointer stored');
  assert.ok(st.includes('self::wc_cleanup_schedule_tick( 15 )'), 'cron tick scheduled at start');
  assert.ok(st.includes('self::wc_cleanup_process( $token, self::wc_cleanup_tick_limit() )'), 'first chunk processed inline');
  assert.ok(st.includes("'started_at' => time(), 'updated_at' => time(),"), 'job timestamps stored');
});

test('v13.3.55 server engine: owner switch for cron, lock, progress persistence, finish report', () => {
  const p = processBody();
  assert.ok(p.includes('wp_set_current_user( $owner )'), 'switches to job owner (cron runs as user 0)');
  assert.ok(p.includes('wp_set_current_user( $prev_user )'), 'restores previous user');
  assert.ok(p.includes("add_option( $lock, time(), '', false )"), 'batch lock retained');
  assert.ok(p.includes("$job['processed'] = (int) ( $job['processed'] ?? 0 ) + $processed;"), 'processed persisted');
  assert.ok(p.includes("set_transient( 'amphp_wc_cleanup_' . $token, $job, 2 * HOUR_IN_SECONDS )"), 'job transient refreshed per tick');
  assert.ok(p.includes('self::wc_cleanup_finish( $token, $job, true, false,'), 'finish report on done');
  assert.ok(plugin.includes("update_option( 'amphp_wc_cleanup_report'"), 'report option written');
  assert.ok(plugin.includes("wp_clear_scheduled_hook( 'amphp_wc_cleanup_tick' )"), 'schedule cleared on finish');
});

test('v13.3.55 cron tick self-reschedules like torob purge; status has stale-tick fallback', () => {
  assert.ok(plugin.includes("add_action( 'amphp_wc_cleanup_tick', array( __CLASS__, 'cron_wc_cleanup_tick' ) );"), 'cron hook registered');
  const cron = slice(plugin, 'public static function cron_wc_cleanup_tick() {',
    'private static function wc_cleanup_finish(', 'cron tick');
  assert.ok(cron.includes('self::wc_cleanup_process( $token, self::wc_cleanup_tick_limit() )'), 'cron processes a chunk');
  assert.ok(cron.includes("if ( ! empty( $result['running'] ) ) { self::wc_cleanup_schedule_tick( 30 ); }"), 'cron reschedules while running');
  assert.ok(plugin.includes('wp_schedule_single_event('), 'single-event scheduling (torob pattern)');
  assert.ok(plugin.includes("time() - (int) $job['updated_at'] > 60"), 'status poll runs a stale tick inline (dead WP-Cron fallback)');
});

test('v13.3.55 stop is server-side; batch endpoint kept as manual single-step', () => {
  assert.ok(plugin.includes("add_action( 'wp_ajax_amphp_wc_cleanup_status'"), 'status ajax registered');
  assert.ok(plugin.includes("add_action( 'wp_ajax_amphp_wc_cleanup_stop'"), 'stop ajax registered');
  assert.ok(plugin.includes("'/wc-cleanup/status'"), 'status REST route');
  assert.ok(plugin.includes("'/wc-cleanup/stop'"), 'stop REST route');
  const stop = slice(plugin, 'private static function wc_cleanup_stop() {',
    '/* ───────── v13.3.44:', 'cleanup stop');
  assert.ok(stop.includes('self::wc_cleanup_finish( $token, $job, false, true,'), 'stop writes stopped report + clears schedule');
  assert.ok(plugin.includes('private static function wc_cleanup_batch( $token )'), 'batch endpoint retained');
  assert.ok(plugin.includes("self::wc_cleanup_process( $token, 20 )"), 'batch delegates to the engine (20/call, as before)');
});

test('v13.3.55 panel JS polls server status instead of looping batches from the browser', () => {
  assert.ok(!plugin.includes("while(!paused){let r=await call('amphp_wc_cleanup_batch'"), 'old client-side batch loop removed');
  assert.ok(plugin.includes("call('amphp_wc_cleanup_status',{})"), 'JS polls status endpoint');
  assert.ok(plugin.includes('async function pollCleanupStatus(initial)'), 'poll helper present');
  assert.ok(plugin.includes("call('amphp_wc_cleanup_stop',{})"), 'stop button calls server stop');
  assert.ok(plugin.includes('حذف سمت سرور در حال انجام است'), 'live server progress text');
  assert.ok(plugin.includes('pollCleanupStatus(true);'), 'status resumed on page load');
  assert.ok(plugin.includes("id=\"amphp-wc-stop\" disabled>توقف حذف سمت سرور<"), 'stop button relabelled');
});

test('v13.3.55 pins: plugin 13.3.55, scraper 10.841', () => {
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'plugin version var bumped');
  assert.match(php, /const APP_VERSION = '10\.842';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.842'/);
  assert.ok(php.includes("$add('10.842'"), 'php self-audit has the 10.841 entry');
  assert.ok(php.includes("{v:'10.842'"), 'php UI changelog has the 10.841 entry');
  assert.ok(nodeUi.includes("{v:'10.842'"), 'node UI changelog has the 10.841 entry');
});
