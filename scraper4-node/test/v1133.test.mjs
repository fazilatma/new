// v10.828 — periodic (scheduled) bulk transfer to WooCommerce.
//
// User request: «این انتقال یکجا بصورت دوره ای هم باشد» — the bulk
// transfer should also run periodically on its own.
//
// Design: schedule settings (enabled / every-hours / scope snapshot /
// image+publish snapshots) live in woo_bulk_schedule.json, edited via
// ?woo_bulk_schedule=1 (op=save) with scope validation against the
// profiles file. wooBulkPeriodicTick() is hooked into BOTH existing
// tick drivers — ?cron_run (next to the daily-AI-test tick) and the
// internal worker loop (next to its twin) — and: starts a state-
// machine run when due (only_new always on = incremental), continues
// a running one for a bounded 10 chunks per tick, stamps last_run at
// start AND completion, respects the shared flock and the stop flag.
// Status output carries the schedule (incl. next_in_sec) so the card
// shows the next-run countdown.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
const webconsole = readFileSync(new URL('../../webconsole.php', import.meta.url), 'utf8');

test('v10.828 schedule: storage, endpoint validation and status output', () => {
  assert.match(php, /const WOO_BULK_SCHEDULE_FILE = __DIR__ \. '\/woo_bulk_schedule\.json'/);
  assert.match(php, /function wooBulkScheduleRead\(\): array/);
  assert.match(php, /function wooBulkScheduleOut\(array \$sch\): array/);
  assert.match(php, /'next_in_sec' => \$next,/);
  // endpoint + save validation (unknown scope falls back to all profiles)
  assert.match(php, /isset\(\$_GET\['woo_bulk_schedule'\]\)/);
  assert.match(php, /if \(!isset\(\$profilesAll\[\$scope\]\)\) \$scope = '__all';/);
  assert.match(php, /\$sch\['every_hours'\] = max\(0, min\(8760,/);
  assert.match(php, /if \(\$sch\['every_hours'\] === 0\) \$sch\['enabled'\] = false;/);
  // status response carries the schedule for the next-run countdown
  assert.match(php, /\$outSt\['schedule'\] = wooBulkScheduleOut\(wooBulkScheduleRead\(\)\);/);
});

test('v10.828 periodic tick: hooked into cron_run AND the internal worker loop', () => {
  assert.match(php, /function wooBulkPeriodicTick\(string \$source = 'cron'\): array/);
  // cron_run handler tick (same guarded-try pattern as its neighbours)
  assert.ok(php.includes("wooBulkPeriodicTick($_cronVisualKind.'_cron')"), 'cron_run tick hooked');
  // internal worker loop tick
  assert.ok(php.includes("wooBulkPeriodicTick('internal_worker')"), 'worker-loop tick hooked');
  // due-ness + shared lock + bounded continuation
  assert.match(php, /return \['ok' => true, 'skipped' => 'not_due', 'next_in_sec' => \$last \+ \$interval - \$now\];/);
  assert.match(php, /@flock\(\$lockF, LOCK_EX \| LOCK_NB\)/);
  assert.match(php, /while \(\$chunks < 10 && !empty\(\$state\['running'\]\) && empty\(\$state\['done'\]\)\)/);
  assert.match(php, /\$state = wooBulkTransferStep\(\$state, 25\);/);
  // periodic runs are incremental and snapshot the publish tick
  assert.match(php, /'only_new' => true,\n\s+'force_publish' => !empty\(\$sch\['force_publish'\]\),/);
  assert.match(php, /'periodic' => true,/);
  // last_run stamped at start and at completion; unavailable Woo backs off
  assert.match(php, /'skipped' => 'woo_unavailable'/);
  assert.ok((php.match(/\$sch\['last_run'\] = /g) || []).length >= 3, 'last_run stamped on start/complete/fail paths');
});

test('v10.828 periodic UI: schedule block in the bulk card', () => {
  assert.ok(php.includes('id="wbPeriodic"'), 'periodic enable tick');
  assert.ok(php.includes('id="wbPeriodicEvery"'), 'interval select');
  assert.ok(php.includes('id="wbPeriodicScope"'), 'scope select');
  assert.ok(php.includes('id="wbPeriodicInfo"'), 'next-run info span');
  assert.ok(php.includes('انتقال دوره‌ای خودکار'), 'periodic label');
  assert.ok(php.includes('function wooBulkSaveSchedule()'), 'JS save fn');
  assert.ok(php.includes('function wooBulkApplySchedule('), 'JS apply fn');
  assert.ok(php.includes('function wooBulkScheduleInfo('), 'JS info fn');
  assert.ok(php.includes("fetch('?woo_bulk_schedule=1'"), 'JS calls schedule endpoint');
  assert.ok(php.includes("if(d.schedule)wooBulkApplySchedule(d.schedule);"), 'resume applies schedule');
  assert.ok(php.includes("بعدی تا ~'"), 'next-run countdown copy');
});

test('v10.828 pins: version bump + changelogs + deploy safety', () => {
  assert.match(php, /const APP_VERSION = '10\.851';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.851'/);
  assert.ok(php.includes("$add('10.851'"), 'php self-audit has the 10.828 entry');
  assert.ok(php.includes("{v:'10.851'"), 'php UI changelog has the 10.828 entry');
  assert.ok(ui.includes("{v:'10.851'"), 'node UI changelog has the 10.828 entry');
  assert.ok(webconsole.includes("'woo_bulk_schedule.json'"), 'webconsole excludes schedule file');
  // earlier bulk features intact
  assert.match(php, /function wooBulkTransferStep\(/);
  assert.match(php, /function wooBulkDeleteStep\(/);
  assert.ok(php.includes('id="wbPublish"'), 'publish tick still present');
  assert.ok(php.includes('id="wbDelBtn"'), 'delete-all still present');
});
