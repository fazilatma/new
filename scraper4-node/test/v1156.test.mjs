// v10.852 — faster Basalam sends on lanes 1/2/4 (fast/detail/reconcile).
//
// Live on v10.851: lane workers sat in the adaptive-limit pause
// («مکث تطبیقی محدودیت باسلام») — after a 429 without Retry-After the
// synthetic cooldown grew 5,10,20,40,80,120s and bslReqMulti/bslReq sleep
// through it globally, so most wall time was idle at a learned limit of 2.
// Recovery needed 10 straight successes per +1 limit, and the unset
// send_parallel_n default of 4 capped windows below the adaptive ceiling.
//
// Fix: synthetic 429 cooldown capped at 30s (Basalam Retry-After still
// honored), recovery threshold 10/6 -> 6/4 successes, and the unset
// send_parallel_n default 4 -> 8 in bslSendParallelCount and in the
// handler's bslParallelLaneBudget call. Explicit user settings always win;
// the adaptive limiter still caps real per-kind concurrency.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('v10.852 synthetic 429 cooldown is capped at 30s, Retry-After honored', () => {
  assert.ok(
    php.includes('$wait=$retryAfter>0?min(300,$retryAfter):min(30,2*(2**min(4,$streak-1)));'),
    'short synthetic cooldown schedule');
  assert.ok(!php.includes('min(120,5*(2**min(5,$streak-1)))'), 'old 120s schedule gone');
});

test('v10.852 adaptive limit recovery is faster', () => {
  assert.ok(
    php.includes("$__recoverAt=((int)($row['last_429_at']??0)>0&&($now-(int)$row['last_429_at'])>=120)?4:6;"),
    'recovery threshold 6 successes (4 when quiet >=120s)');
  assert.ok(!php.includes(">=180)?6:10;"), 'old 10/6 thresholds gone');
});

test('v10.852 unset send_parallel_n defaults to 8 in both resolution points', () => {
  assert.ok(
    php.includes("$manual = max(1, min(8, (int)($b['send_parallel_n'] ?? 8)));"),
    'bslSendParallelCount default 8');
  assert.ok(
    php.includes("bslParallelLaneBudget((int)($cn['basalam']['send_parallel_n']??8),$_bslLane,$__both,$__urgentBusy)"),
    'handler lane-budget default 8');
  // Explicit user settings must still be respected everywhere.
  assert.ok(php.includes("if (!$auto) return $manual;"), 'manual mode still returns user setting');
});

test('v10.852 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.854';"), 'php version bumped');
  assert.ok(php.includes("{v:'10.854'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.854'"), 'node changelog entry');
});
