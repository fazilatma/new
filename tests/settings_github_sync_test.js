#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootPath = path.join(__dirname, '..', 'scraper4.php');
const source = fs.readFileSync(rootPath, 'utf8');
for (const copy of ['amphp/scraper4.php', 'amphp/deploy/scraper4.php']) {
  assert.equal(fs.readFileSync(path.join(__dirname, '..', copy), 'utf8'), source,
    `stale scraper copy: ${copy}`);
}
const mustContain = needles => needles.forEach(needle => {
  assert.ok(source.includes(needle), `missing source contract: ${needle}`);
});

assert.match(source, /const APP_VERSION = '10\.777';/);
mustContain([
  "isset($_GET['settings_github_status'])",
  "isset($_GET['settings_github_list'])",
  "settings_github_push",
  "settings_github_restore",
  'function backupSettingsGithubConfig',
  'function backupSettingsGithubBuildBundle',
  'function backupSettingsGithubReadBundle',
  "'settings_latest.json'",
  "$bundle['transfer'] = 'server-to-github'",
  'function sxGithubPush',
  'function sxGithubList',
  'function sxGithubRestore',
  'id="sxGithubBox"',
  'function backupSettingsGithubPublicConfig',
  'CURLOPT_SSL_VERIFYPEER => 1',
  'CURLOPT_SSL_VERIFYHOST => 2',
  'Content-Type: application/json',
  'curl_extension_missing_and_allow_url_fopen_disabled',
  'api.github.com برقرار نشد',
  'http_get_last_response_headers',
  'id="sxGithubProgress"',
  'id="sxGithubProgressBar"',
  'function sxGithubProgressStart',
  'function sxGithubProgressFinish',
  "sxGithubProgressStart('push')",
  "sxGithubProgressStart('list')",
  "sxGithubProgressStart('restore')",
  '@keyframes sxGhProgressSweep',
  'function sxGithubReadJson',
  'پاسخ JSON از سرور دریافت نشد',
  '.then(sxGithubReadJson)',
  'settings_github_job_status',
  'function settingsGithubQueueEnqueue',
  "settingsGithubQueueEnqueue('list'",
  'function settingsGithubProcessQueue',
  'function settingsGithubQueueGet',
  'function settingsGithubQueueWriteUnlocked',
  "tempnam($dir, '.settings-github-queue.tmp.')",
  "'queued' => true",
  'function sxGithubTrackJob',
  'function sxGithubRenderList',
  'function sxGithubJobRemember',
  'settingsGithubProcessQueue($_cronVisualKind',
  'function s4BackupUploadId',
  'backup_upload_chunk',
  'function s4ChunkUpload',
  "fd.append('action','backup_upload_chunk')",
  "fd.append('upload_id'",
  "fd.append('action','backup_inspect')",
  'فایل JSON مربوط به «ذخیره و بازیابی همهٔ تنظیمات» است',
  'function s4SettingsDropRestore',
  'SETTINGS_RESTORE_DROP_FILE',
  'settings_drop_restore',
  'drop_removed',
]);
assert.match(source, /settings_github_status[\s\S]{0,900}backupSettingsGithubPublicConfig/);
assert.match(source, /settings_github_list[\s\S]{0,900}settingsGithubQueueEnqueue\('list'/);
const listRouteStart = source.indexOf("isset($_GET['settings_github_list'])");
const listRouteEnd = source.indexOf("($_POST['action'] ?? '') === 'settings_github_push'", listRouteStart);
assert.ok(listRouteStart >= 0 && listRouteEnd > listRouteStart);
assert.equal(source.slice(listRouteStart, listRouteEnd).includes('backupSettingsGithubList($cfg)'), false,
  'settings_github_list must not perform synchronous GitHub I/O');

// GitHub is the server-to-server path, while the legacy manual JSON path
// remains available in the same panel for users who still need it.
assert.equal(source.includes('<input type="file" id="sxFile"'), true);
assert.equal(source.includes('onchange="sxInspectFile()"'), true);
assert.equal(source.includes('function sxInspectFile'), true);
assert.equal(source.includes('function sxDownloadAll'), true);
assert.equal(source.includes('function sxRestoreAll'), true);
assert.match(source, /backup_export=1/);
assert.match(source, /fd\.append\('source','upload'\)/);
assert.match(source, /backup_upload_chunk/);
assert.match(source, /s4ChunkUpload\(file/);
assert.match(source, /upload_id/);
assert.match(source, /function sxInspectFile/);
assert.match(source, /function bkRestoreUpload/);
assert.match(source, /backup_inspect/);
assert.match(source, /backup_restore/);
assert.match(source, /settings_drop_restore/);
assert.match(source, /drop_removed/);
assert.match(source, /sxGithubPush\(\).*settings_github_push/s);
assert.match(source, /sxGithubRestore\(name\).*settings_github_restore/s);

// Cloud sync is server-to-GitHub: the browser only queues a durable job;
// cron performs the bundle transfer and local restore on the server.
assert.match(source, /settingsGithubQueueEnqueue\('push',/);
assert.match(source, /settingsGithubQueueEnqueue\('restore',/);
assert.match(source, /backupSettingsGithubPushBundle\(\$cfg, \(array\)\(\$job\['sections'\]/);
assert.match(source, /backupSettingsGithubRestoreBundle\(\$cfg, \(string\)\(\$job\['name'\]/);
assert.match(source, /backupSettingsGithubReadBundle\(\$cfg, \$name\)/);
assert.match(source, /backupRestoreBundle\(\(array\)\$read\['bundle'\], \[\], \$sections\)/);

console.log('settings GitHub sync contract: ok');
