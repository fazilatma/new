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

assert.match(source, /const APP_VERSION = '10\.772';/);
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
]);
assert.match(source, /settings_github_status[\s\S]{0,900}backupSettingsGithubPublicConfig/);
assert.match(source, /settings_github_list[\s\S]{0,900}backupSettingsGithubPublicConfig/);

// GitHub is the server-to-server path, while the legacy manual JSON path
// remains available in the same panel for users who still need it.
assert.equal(source.includes('<input type="file" id="sxFile"'), true);
assert.equal(source.includes('onchange="sxInspectFile()"'), true);
assert.equal(source.includes('function sxInspectFile'), true);
assert.equal(source.includes('function sxDownloadAll'), true);
assert.equal(source.includes('function sxRestoreAll'), true);
assert.match(source, /backup_export=1/);
assert.match(source, /fd\.append\('source','upload'\)/);
assert.match(source, /sxGithubPush\(\).*settings_github_push/s);
assert.match(source, /sxGithubRestore\(name\).*settings_github_restore/s);

// Cloud sync is server-to-GitHub: the browser receives status/list metadata,
// while the PHP endpoint reads/writes the bundle and restores it locally.
assert.match(source, /backupSettingsGithubPushBundle\(\$cfg, \$sel\)/);
assert.match(source, /backupSettingsGithubReadBundle\(\$cfg, \$name\)/);
assert.match(source, /backupRestoreBundle\(\(array\)\$read\['bundle'\], \[\], \$sections\)/);

console.log('settings GitHub sync contract: ok');
