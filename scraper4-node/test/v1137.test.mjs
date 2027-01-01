// v10.832 / plugin v13.3.48 — WP plugin self-update never landed.
//
// User report: «با اینکه اسم همین برنچ را در فیلد آپدیت پنل افزونه
// گذاشته ام اما چیزی آپدیت نمی شود و نسخه قدیمی را نشان می دهد»
// (branch arena/5c1ba61d-new entered in the updater fields).
//
// Verified live against the GitHub API for this branch:
//   commits/arena%2F5c1ba61d-new        -> 200 (branch encoding was fine)
//   contents/amphp/agent.php            -> 200
//   contents/amphp/scraper4.php         -> 404 (scraper4.php is at repo
//                                          ROOT on this branch, not amphp/)
//   contents/scraper4.php               -> 200
//
// Root cause: github_update_install() downloaded every locally-present
// plugin file from {path}/{file} and THREW on the first error; the
// throw rolled the whole update back. With path=amphp on this branch,
// scraper4.php 404'd every time, so the old version stayed forever.
//
// Fix (v13.3.48): optional files that 404 are skipped, scraper4.php is
// also tried at the repo root, agent.php stays required, the default
// branch is corrected, and the panel writes the correct field values.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const pluginDeploy = readFileSync(new URL('../../amphp/deploy/agent.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

// slice out github_update_install() (up to the next top-level method)
function installBody(src) {
  const start = src.indexOf('public static function github_update_install(');
  assert.ok(start > 0, 'installer exists');
  const next = src.indexOf('\n\tpublic static function register_admin_menus()', start);
  assert.ok(next > start, 'installer end found');
  return src.slice(start, next);
}

test('v13.3.48 installer: optional-file 404 skips instead of rolling back all', () => {
  const body = installBody(plugin);
  // per-file candidate loop with 404 detection
  assert.ok(body.includes('$candidates = array('), 'candidate paths built');
  assert.ok(body.includes("strpos( $last_error, 'HTTP 404' )"), '404 detected from fetch error');
  // optional files: skip on 404 (continue), agent.php stays required
  assert.ok(
    body.includes("if ( $file !== 'agent.php' && false !== strpos( $last_error, 'HTTP 404' ) ) { continue; }"),
    'optional 404 -> continue'
  );
  assert.ok(body.includes("throw new \\RuntimeException( $file . ': ' . $last_error )"), 'required/non-404 still throws');
  // the old unconditional throw-on-any-error is gone
  assert.ok(!body.includes("if ( is_wp_error( $body ) ) { throw"), 'old hard-fail removed');
});

test('v13.3.48 installer: scraper4.php falls back to repo root', () => {
  const body = installBody(plugin);
  assert.ok(
    body.includes("if ( $path !== '' && $file === 'scraper4.php' ) { $candidates[] = $file; }"),
    'root scraper4.php candidate added'
  );
  // first candidate is still the configured path
  assert.ok(body.includes("$path . '/' ) . $file"), 'configured path tried first');
  // agent.php header validation untouched (still required + verified)
  assert.ok(body.includes("'Plugin Name: Scraper & Auto Shop Pro'"), 'agent.php header check intact');
});

test('v13.3.48 defaults + panel guidance: correct repo/branch/path written', () => {
  assert.ok(plugin.includes("'repo' => 'fazilatma/new'"), 'default repo');
  assert.ok(plugin.includes("'branch' => 'arena/5c1ba61d-new'"), 'default branch is this branch');
  assert.ok(plugin.includes("'path' => 'amphp'"), 'default path amphp');
  assert.ok(!plugin.includes("'branch' => 'arena/9c213522-new'"), 'stale default branch gone');
  // panel writes the correct values for the user
  assert.ok(plugin.includes('مقادیر درست برای این مخزن:'), 'panel hint present');
  assert.ok(plugin.includes('<code dir="ltr">arena/5c1ba61d-new</code>'), 'hint shows branch');
  assert.ok(plugin.includes('<code dir="ltr">amphp</code>'), 'hint shows path');
});

test('v13.3.48 pins: plugin version bump + identical deploy copy', () => {
  assert.match(plugin, /Version:\s*13\.3\.53/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.53';"), 'panel fallback version');
  assert.equal(pluginDeploy, plugin, 'deploy copy identical');
});

test('v10.832 pins: scraper version bump + changelogs', () => {
  assert.match(php, /const APP_VERSION = '10\.838';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.838'/);
  assert.ok(php.includes("$add('10.838'"), 'php self-audit has the 10.832 entry');
  assert.ok(php.includes("{v:'10.838'"), 'php UI changelog has the 10.832 entry');
  assert.ok(ui.includes("{v:'10.838'"), 'node UI changelog has the 10.832 entry');
});
