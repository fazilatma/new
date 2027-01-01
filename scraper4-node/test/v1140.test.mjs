// v10.835 / plugin v13.3.51 — automatic GitHub updates actually happening.
//
// User report: in the plugin panel the GitHub auto-update folder was
// set to `amphp`, yet automatic updates never happened.
//
// Root causes (verified against the live GitHub API):
// 1. The branch stored on older sites is still the pre-v13.3.48
//    default `arena/9c213522-new` (head frozen 2026-12-05, SHA
//    0742b96…) or the 5492 import branch. Their head SHA never
//    changes, so every hourly check answers "Already up to date"
//    and nothing is ever pulled from the current branch — the
//    correct folder alone cannot fix that.
// 2. If the host's WP-Cron never fires (DISABLE_WP_CRON, lost event,
//    no traffic), the hourly check never runs at all.
//
// Fix: github_update_migrate_stale_branch() rewrites known stale
// branches for this repo to arena/5c1ba61d-new with installed_sha
// cleared (called from schedule-on-init and at the start of every
// run); github_update_maybe_run_due() on admin_init runs the due
// check opportunistically (at most hourly) when WP-Cron did not;
// the panel now shows the next cron time and the installed SHA.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const pluginDeploy = readFileSync(new URL('../../amphp/deploy/agent.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const migrateBody = () => slice(plugin,
  'public static function github_update_migrate_stale_branch()',
  'public static function github_update_maybe_run_due()', 'migrate');
const dueBody = () => slice(plugin,
  'public static function github_update_maybe_run_due()',
  'public static function github_update_schedule()', 'due');
const scheduleBody = () => slice(plugin,
  'public static function github_update_schedule()',
  'public static function github_update_admin_save()', 'schedule');
const runBody = () => slice(plugin,
  'public static function github_update_run(',
  'public static function purge_storefront_caches()', 'run');

test('v13.3.51 stale branches migrate to the current project branch', () => {
  const body = migrateBody();
  assert.ok(body.includes("!== 'fazilatma/new'"), 'migration scoped to this repo');
  assert.ok(body.includes("'arena/9c213522-new'"), 'pre-v13.3.48 default migrated');
  assert.ok(body.includes("'arena/5492d2fa-new'"), 'import branch migrated');
  assert.ok(body.includes("$config['branch'] = 'arena/5c1ba61d-new';"), 'current branch written');
  assert.ok(body.includes("$config['installed_sha'] = '';"), 'installed SHA cleared');
  assert.ok(body.includes('update_option( self::GITHUB_UPDATE_OPTION, $config, false )'), 'migration persisted');
});

test('v13.3.51 migration wired into schedule-init and every update run', () => {
  const sched = scheduleBody();
  const mi = sched.indexOf('self::github_update_migrate_stale_branch();');
  assert.ok(mi > 0 && mi < sched.indexOf('self::github_update_config()'), 'schedule migrates before reading config');
  const run = runBody();
  const ri = run.indexOf('self::github_update_migrate_stale_branch();');
  assert.ok(ri > 0 && ri < run.indexOf('self::github_update_config()'), 'run migrates before reading config');
});

test('v13.3.51 due check also runs from the admin when WP-Cron did not (hourly throttle)', () => {
  assert.ok(plugin.includes("add_action( 'admin_init', array( __CLASS__, 'github_update_maybe_run_due' ) )"), 'admin_init hook registered');
  const body = dueBody();
  assert.ok(body.includes('wp_doing_ajax()'), 'AJAX requests skipped');
  assert.ok(body.includes("$action === 'amphp_github_update'"), 'own save-post skipped');
  assert.ok(body.includes('self::github_update_migrate_stale_branch()'), 'migrates first');
  assert.ok(body.includes("empty( $config['enabled'] )"), 'enabled gate');
  assert.ok(body.includes("strtotime( $config['last_check'] )"), 'throttle reads last_check');
  assert.ok(body.includes('HOUR_IN_SECONDS'), 'at most hourly');
  assert.ok(body.includes('self::github_update_run( false )'), 'runs the normal update path');
});

test('v13.3.51 panel diagnostics: next cron time + installed SHA', () => {
  assert.ok(plugin.includes('زمان اجرای بعدی کرون:'), 'next cron line');
  assert.ok(plugin.includes('wp_next_scheduled( self::GITHUB_UPDATE_HOOK )'), 'next cron read');
  assert.ok(plugin.includes('آخرین نسخهٔ نصب‌شده از گیت‌هاب (SHA):'), 'installed SHA line');
  assert.ok(plugin.includes("substr( $update_config['installed_sha'], 0, 12 )"), 'SHA shortened');
  assert.ok(plugin.includes('اگر کرون هاست اجرا نشود، هنگام ورود به مدیریت هم حداکثر ساعتی یک بار بررسی می‌شود'), 'fallback documented');
});

test('v13.3.51 installer retains the v13.3.48 layout tolerance', () => {
  assert.ok(plugin.includes("if ( $path !== '' && $file === 'scraper4.php' )"), 'scraper4.php also tried at repo root');
  assert.ok(plugin.includes("false !== strpos( $last_error, 'HTTP 404' )"), 'optional-file 404 skipped');
});

test('v13.3.51 pins: plugin version bump + identical deploy copy', () => {
  assert.match(plugin, /Version:\s*13\.3\.55/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'panel fallback version');
  assert.equal(pluginDeploy, plugin, 'deploy copy identical');
});

test('v10.835 pins: scraper version bump + changelogs', () => {
  assert.match(php, /const APP_VERSION = '10\.850';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.850'/);
  assert.ok(php.includes("$add('10.850'"), 'php self-audit has the 10.835 entry');
  assert.ok(php.includes("{v:'10.850'"), 'php UI changelog has the 10.835 entry');
  assert.ok(ui.includes("{v:'10.850'"), 'node UI changelog has the 10.835 entry');
});
