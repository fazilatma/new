// v10.854 — widened Basalam pacing intervals (read 400ms, write 350ms,
// photo 300ms).
//
// Live on v10.853 aggregate throughput rose to ~3.6 items/min across
// lanes 2+4 (from ~1.2/min single-lane), but the detail worker still sat
// in the adaptive pause at probe instants: at 4 read-starts/s aggregate
// Basalam still answered 429s, so the rate ceiling is lower. Wider
// spacing keeps the aggregate start rate under the ceiling and removes
// most 429 -> cooldown cycles; the adaptive limiter remains the net.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('v10.854 pacing intervals widened to read 400ms / write 350ms / photo 300ms', () => {
  assert.ok(
    php.includes("$map = ['read' => 0.40, 'write' => 0.35, 'photo' => 0.30];"),
    'widened interval map');
  assert.ok(!php.includes("$map = ['read' => 0.25, 'write' => 0.20, 'photo' => 0.20];"), 'old intervals gone');
  assert.ok(php.includes('function bslAdaptivePace(string $kind, bool $skipStop = false): bool {'), 'pacing retained');
  assert.ok(php.includes('bslAdaptivePace($__multiKind, $skipStop)'), 'multi launches still paced');
  assert.ok(php.includes('bslAdaptivePace($__adaptiveKind,$skipStop)'), 'sequential requests still paced');
});

test('v10.854 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.854';"), 'php version bumped');
  assert.ok(php.includes("{v:'10.854'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.854'"), 'node changelog entry');
});
