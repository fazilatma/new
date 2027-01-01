// v10.848 — daemon hang guards (live finding on sabashopping.ir).
//
// The daemon heartbeat froze for 10+ minutes on a matrix_fix job: the exec
// matrix_fix child ran with NO timeout (bare @exec) and the fix/build lock
// acquisition in the worker used a blocking LOCK_EX. A hung child (network
// stall, or an orphaned predecessor still holding the fix lock) therefore
// blocked the single daemon forever and stalled sends/builds behind it.
//
// Now: the exec child runs through s4ExecCaptureTimeout (proc_open, 600s
// cap, SIGKILL on expiry, heartbeat refreshed every 30s), and both matrix
// locks use bounded NB waits returning retryable lock_busy results.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function fnSlice(src, name) {
  const a = src.indexOf('function ' + name + '(');
  assert.ok(a > 0, `${name}: definition found`);
  const b = src.indexOf('\nfunction ', a + 10);
  assert.ok(b > a, `${name}: next function found`);
  return src.slice(a, b);
}

test('v10.848 exec child is bounded by s4ExecCaptureTimeout with heartbeat', () => {
  const fn = fnSlice(php, 's4ExecCaptureTimeout');
  assert.ok(fn.includes('proc_open'), 'proc_open based');
  assert.ok(fn.includes('proc_terminate($proc, 9)'), 'hard kill on expiry');
  assert.ok(fn.includes('if ($timedOut) $rc = 124;'), 'timeout maps to rc 124');
  assert.ok(fn.includes('$heartbeatCb'), 'heartbeat callback supported');
  assert.ok(php.includes('s4ExecCaptureTimeout($cmd,600'), 'matrix_fix child uses 600s cap');
  assert.ok(!php.includes(".escapeshellarg($arg).' 2>&1';@exec($cmd,$out,$rc);}"), 'bare exec path removed');
});

test('v10.848 matrix fix/build locks use bounded waits with retryable lock_busy', () => {
  assert.ok(php.includes("retry_reason'=>'matrix_fix_lock_busy'"), 'fix lock_busy retryable');
  assert.ok(php.includes("retry_reason'=>'matrix_build_lock_busy'"), 'build lock_busy retryable');
  assert.ok(php.includes("microtime(true)+30"), 'fix lock bounded wait 30s');
  assert.ok(php.includes("microtime(true) + 20"), 'build lock bounded wait 20s');
  assert.ok(!php.includes("if(!$fp||!@flock($fp,LOCK_EX)){if($fp)@fclose($fp);return ['ok'=>false,'error'=>'matrix_fix_lock_failed'];}"), 'old blocking fix lock removed');
});

test('v10.848 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.851';"), 'php version bumped');
  assert.ok(php.includes("{v:'10." + "848'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.851'"), 'node changelog entry');
});
