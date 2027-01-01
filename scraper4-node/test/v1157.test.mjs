// v10.853 — global Basalam request-start pacing (read/write/photo).
//
// Live on v10.852 lanes 1/2/4 still crawled at ~1 item/min/lane and sat in
// the adaptive pause («مکث تطبیقی محدودیت باسلام»): 429s kept arriving even
// at learned concurrency 2, i.e. Basalam's ceiling is rate-based
// (requests/second), and burst starts from several lane workers kept
// tripping it into cooldown sleeps.
//
// Fix: claim a shared start slot per request kind from the adaptive state
// file (read every 400ms, write 350ms, photo 300ms across ALL workers),
// sleep outside the state flock with stop/deadline checks, in both
// bslReqMulti launches and sequential bslReq. The adaptive concurrency
// limiter + cooldowns remain as the safety net on top.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('v10.853 pacing helpers claim shared slots per kind', () => {
  const a = php.indexOf('function bslAdaptivePaceInterval(string $kind): float {');
  assert.ok(a > 0, 'pace interval fn found');
  const b = php.indexOf('function bslAdaptiveObserve(string $kind', a);
  assert.ok(b > a, 'pace helpers bounded by observe fn');
  const block = php.slice(a, b);
  assert.ok(block.includes("'read' => 0.40"), 'read interval 400ms');
  assert.ok(block.includes("'write' => 0.35"), 'write interval 350ms');
  assert.ok(block.includes("'photo' => 0.30"), 'photo interval 300ms');
  assert.ok(block.includes('function bslAdaptivePace(string $kind, bool $skipStop = false): bool {'), 'pace fn signature');
  assert.ok(block.includes('bslAdaptiveStateMutate'), 'slot claimed under shared state flock');
  assert.ok(block.includes("pace_next"), 'shared slot sequence stored');
  assert.ok(block.includes('$slot = max($now, $next);'), 'slot never in the past');
  assert.ok(block.includes('bslProductDeadlineExceeded()'), 'deadline honored while pacing');
  assert.ok(block.includes('bslStopRequestedForQueue()'), 'user stop honored while pacing');
  assert.ok(block.includes("bslLongOperationHeartbeat('adaptive_pace')"), 'heartbeat kept fresh');
});

test('v10.853 both request paths pace before launch', () => {
  assert.ok(php.includes('bslAdaptivePace($__multiKind, $skipStop)'), 'curl_multi launches paced');
  assert.ok(php.includes('bslAdaptivePace($__adaptiveKind,$skipStop)'), 'sequential bslReq paced');
  assert.ok(php.includes('min(30,2*(2**min(4,$streak-1)))'), 'v10.852 cooldown cap retained');
});

test('v10.853 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.854';"), 'php version bumped');
  assert.ok(php.includes("{v:'10.854'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.854'"), 'node changelog entry');
});
