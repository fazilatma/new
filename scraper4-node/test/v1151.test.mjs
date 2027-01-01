// v10.847 — stale cron-lock takeover (live finding on sabashopping.ir).
//
// A cron_run request stuck for hours inside the scheduler (the
// set_time_limit(0) extraction/matrix paths) kept holding the real
// .cron_run.lock flock, so every later pulse answered
// «رد شد: اجرای قبلی کران هنوز قفل واقعی را در اختیار دارد» and the
// scheduler never ran (live: last_cron_at frozen ~5.6h, tail from v10.828).
//
// The holder writes its start ts (+pid) into the lock file. A contender
// that finds the ts older than 1800s rotates the path — serialized by a
// steal lock with the ts re-checked inside the rotation — and locks the
// fresh inode. HTTP cron slices are bounded to ~25-75s, so 1800s can never
// be a healthy holder; the orphaned previous holder keeps its dead inode
// and per-work locks downstream still serialize real work.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const index = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const lockBlock = () => slice(php,
  "$cronLock = __DIR__ . '/.cron_run.lock';",
  "/* اگر handle را نگرفتیم", 'cron lock block');

test('v10.847 lock holder stamps start ts + pid into the lock file', () => {
  const b = lockBlock();
  assert.ok(b.includes('@flock($cronLockFp, LOCK_EX | LOCK_NB)'), 'non-blocking flock kept');
  assert.ok(b.includes('@fwrite($cronLockFp, time() . "\\n" . (int)@getmypid())'), 'ts+pid stamped');
});

test('v10.847 stale holder (>1800s) is rotated under a steal lock with in-lock recheck', () => {
  const b = lockBlock();
  assert.ok(b.includes('$__cronLockAge > 1800'), 'staleness threshold');
  assert.ok(b.includes("$cronLock . '.steal'"), 'steal lock serializes rotation');
  assert.ok(b.includes('$__clAge2 > 1800'), 'ts re-checked inside steal lock');
  assert.ok(b.includes("@rename($cronLock, $cronLock . '.stale-' . time())"), 'path rotated to fresh inode');
  assert.ok(b.includes("$GLOBALS['_cronLockStolen']"), 'takeover recorded');
  assert.ok(php.includes("'lock_age_sec' => $__cronLockAge"), 'skip response reports lock age');
});

test('v10.847 takeover runs before the skip-and-exit path', () => {
  const b = lockBlock();
  assert.ok(php.indexOf('_cronLockStolen') < php.indexOf('cronEmit($lockOut)'), 'takeover precedes skip-and-exit emit');
  assert.ok(php.includes('cronEmit($lockOut)'), 'skip path still emits when truly locked');
});

test('v10.847 version + changelog entries present', () => {
  assert.ok(php.includes("const APP_VERSION = '10.854';"), 'php version bumped');
  assert.ok(php.includes("{v:'10." + "847'"), 'php changelog entry');
  assert.ok(index.includes("{v:'10.854'"), 'node changelog entry');
});
