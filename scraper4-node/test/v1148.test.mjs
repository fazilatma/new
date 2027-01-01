// v10.843 — live-test token: endpoints bypass the user-entry login.
//
// User: «برای نسخه پی اچ پی برای مثال برای آدرس بالا، کاری کن برای
// تست زنده، اندپوینت ها در لاگین ورودی کاربر گیر نکنند تا راحت بتونی
// تست زنده بگیری».
//
// Problem: with the access login wall enabled, every non-public
// endpoint answers 401 login_required (the main page renders the
// login page) unless the request carries a session cookie — script /
// curl live tests get stuck at the ورود gate.
//
// Fix (PHP only): an optional live-test token. Sources: the
// S4_LIVE_TEST_TOKEN constant (wp-config or the file) wins, else the
// `live_test_token` field in .s4-user-access.json (settable from the
// admin-only «دسترسی کاربران» settings panel). Presented via the
// `s4_live_test` request param or the `X-S4-Live-Test` header and
// compared with hash_equals. Fail-closed: an empty token or one
// shorter than 8 chars disables the bypass entirely. A valid token
// makes s4AccessCurrent() fall back to a synthetic admin user, so
// the existing gate, member_api and admin actions all treat the
// request as authenticated — no login page, no cookie. The login
// wall itself is untouched for requests without a valid token; the
// status endpoint reports only whether a token is set, never its
// value.
//
// No PHP runtime in this sandbox: covered statically + php-parser,
// per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const currentBody = () => slice(php,
  'function s4AccessCurrent(?array $d=null):?array{',
  'function s4LiveTestConfiguredToken(', 's4AccessCurrent');
const liveUserBody = () => slice(php,
  'function s4LiveTestUser(?array $d=null):?array{',
  'function s4AccessIssueSession(', 's4LiveTestUser');

test('v10.843 token sources: constant wins, else access-file field; fail-closed under 8 chars', () => {
  assert.match(php, /function s4LiveTestConfiguredToken\(\?array \$d=null\):string\{/);
  assert.ok(php.includes("if(defined('S4_LIVE_TEST_TOKEN'))$t=trim((string)S4_LIVE_TEST_TOKEN);"), 'constant source');
  assert.ok(php.includes("$t=trim((string)($d['live_test_token']??''));"), 'access-file field source');
  assert.ok(php.includes("return strlen($t)>=8?$t:'';"), 'empty/short token disables the bypass (fail-closed)');
});

test('v10.843 given token via param or header, hash_equals compare, synthetic admin user', () => {
  assert.match(php, /function s4LiveTestGivenToken\(\):string\{/);
  assert.ok(php.includes("$_REQUEST['s4_live_test']??''"), 's4_live_test param accepted');
  assert.ok(php.includes("$_SERVER['HTTP_X_S4_LIVE_TEST']??''"), 'X-S4-Live-Test header accepted');
  const u = liveUserBody();
  assert.ok(u.includes("if($want==='')return null;"), 'no configured token => no bypass');
  assert.ok(u.includes('!hash_equals($want,$given)'), 'constant-time compare');
  assert.ok(u.includes("'username'=>'__live_test__'"), 'synthetic live-test username');
  assert.ok(u.includes("'role'=>'admin'"), 'synthetic user is admin (endpoints run)');
  assert.ok(u.includes("'live_test'=>true"), 'synthetic user flagged live_test');
});

test('v10.843 s4AccessCurrent falls back to the token after the session check; login wall intact', () => {
  const c = currentBody();
  // previous behaviours preserved
  assert.ok(c.includes("'bootstrap'=>true"), 'disabled-access bootstrap admin kept');
  assert.ok(c.includes("'session_hash'=>$hash"), 'session user path kept');
  assert.ok(c.includes("empty($user['disabled'])"), 'disabled users still rejected on the session path');
  // new fallback at the end
  assert.ok(c.includes('return s4LiveTestUser($d);}'), 'token fallback after session branch');
  // the wall itself is not removed: gate still renders login page / 401
  assert.ok(php.includes('if($isMain)s4AccessLoginPage();'), 'login page for main requests kept');
  assert.ok(php.includes("s4AccessJson(['ok'=>false,'error'=>'login_required'],401)"), '401 login_required kept');
  assert.ok(php.includes('!s4AccessPublicAutomation()'), 'public-automation exemption kept');
});

test('v10.843 admin can set/clear the token from the settings panel; status never leaks the value', () => {
  assert.ok(php.includes("if($action==='live_test_token')"), 'admin action wired');
  assert.ok(php.includes("strlen($t)<8"), 'handler enforces the 8-char minimum');
  assert.ok(php.includes("$d['live_test_token']=$t;"), 'token persisted in the access file');
  assert.ok(php.includes("'live_test_token_set'=>s4LiveTestConfiguredToken($d)!==''"), 'status reports presence only');
  assert.ok(!php.includes("'live_test_token'=>s4LiveTestConfiguredToken"), 'token value never sent in a response');
  // panel UI
  assert.ok(php.includes('id="s4uaLiveTestToken"'), 'token input present');
  assert.ok(php.includes('id="s4uaLiveTestState"'), 'token state line present');
  assert.ok(php.includes('onclick="s4uaSaveLiveTestToken()"'), 'save button wired');
  assert.match(php, /async function s4uaSaveLiveTestToken\(\)\{/);
  assert.ok(php.includes('d.live_test_token_set'), 'panel reads the set-state from status');
});

test('v10.843 pins: scraper 10.843, plugin still 13.3.55', () => {
  assert.match(php, /const APP_VERSION = '10\.843';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.843'/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'plugin version unchanged');
});
