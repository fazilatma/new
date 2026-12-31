// WebConsole v2.9.2 — permanent, data-safe project services.
//
// Problems fixed (user reports: projects "not always running", data/
// settings/profiles vanishing after updates):
//  1. The Linux cron watchdog only polled git updates; nothing restarted
//     a dead service watchdog, and nothing started projects after a
//     reboot (the code itself admitted "reboot startup still requires
//     an OS supervisor"). v2.9.2 adds proj_ensure_services() wired into
//     the every-minute cron (also inside the existing --auto-update
//     line, so existing installs heal without a cron reinstall) plus
//     an @reboot line, auto-installed whenever a service starts.
//     Start/Stop now maintain auto_start as the desired state.
//  2. Scraper4 Node projects kept runtime data inside the deploy dir,
//     so a redeploy into a new folder orphaned profiles/settings. They
//     now get one stable S4_DATA_DIR (DATA_DIR/scraper4-data/<id>),
//     outside every deploy target; Node migrates existing state there.
//  3. The deploy rsync/tar exclude list missed 41 real state files/dirs
//     the apps write (product_images/, lane progress/temp/stop files,
//     urgent-inquiry state, ai/task/sync state, caches, logs, prompts)
//     — wiped by `rsync --delete` on every deploy. Covered now, plus
//     the pre-deploy snapshot/anti-wipe verify handles BOTH layouts
//     (repo root and scraper4-node/), not only the PHP root layout.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const wc = readFileSync(new URL('../../webconsole.php', import.meta.url), 'utf8');

test('webconsole v2.9.2: cron watchdog keeps auto_start services alive (incl. reboot)', () => {
  assert.match(wc, /define\('WCP_VERSION',\s*'2\.9\.2'\)/);
  // watchdog function: gated on auto_start, skips running services and
  // projects with a deploy in flight, single-instance locked
  assert.match(wc, /function proj_ensure_services\(\): array/);
  assert.match(wc, /ensure-services\.lock/);
  assert.match(wc, /wcp_acquire_lock\(\$lockFile, \$lockHandle\)/);
  assert.match(wc, /empty\(\$p\['auto_start'\]\) \|\| empty\(\$p\['start_cmd'\]\)/);
  assert.match(wc, /proj_service_job\(\$p\)/);
  assert.match(wc, /job_status\(\$svc\)\['status'\] === 'running'/);
  assert.match(wc, /cli_start_service\(\$p\)/);
  assert.match(wc, /\$deployRunning/);
  // CLI modes: dedicated ensure mode, and the EXISTING --auto-update
  // cron line now also ensures services after polling updates
  assert.match(wc, /in_array\('--ensure-services', \$argv, true\)/);
  const autoBlock = wc.slice(wc.indexOf("in_array('--auto-update'"));
  assert.ok(autoBlock.indexOf('proj_poll_auto_updates()') < autoBlock.indexOf('proj_ensure_services()'),
    '--auto-update must poll first, then ensure services');
  // cron installer: three idempotent lines incl. @reboot
  assert.match(wc, /function proj_install_cron\(\): array/);
  assert.match(wc, /'@reboot '/);
  assert.match(wc, /--ensure-services/);
  assert.match(wc, /\^@reboot/);
  assert.match(wc, /strpos\(\$current, '--ensure-services'\) === false/);
  // auto-installed whenever a service starts (no manual button needed)
  assert.match(wc, /function cli_start_service\(array \$p\) \{[\s\S]{0,900}proj_install_cron\(\)/,
    'cli_start_service must best-effort install the cron watchdog');
  // Start/Stop maintain the desired state (auto_start)
  assert.match(wc, /\$desired = \(\$act === 'stop'\) \? false : true;/);
  assert.match(wc, /\$x\['auto_start'\] = \$desired/);
  // UI copy no longer claims a manual systemd service is required
  assert.equal(wc.includes('راه‌اندازی پس از بوت نیازمند systemd است'), false);
  assert.match(wc, /بدون نیاز به systemd/);
});

test('webconsole v2.9.2: stable S4_DATA_DIR for Scraper4 Node projects', () => {
  assert.match(wc, /function wcp_is_scraper4_node_project\(array \$p\): bool/);
  assert.match(wc, /scraper4-node\/server\.mjs/);
  assert.match(wc, /function wcp_scraper_data_dir\(array \$p\): string/);
  assert.match(wc, /DATA_DIR \. '\/scraper4-data\/' \. gh_slug\(\(string\)\$p\['id'\]\)/);
  // injected into the service runner env (user env still wins via merge)
  assert.match(wc, /function proj_runtime_env\(array \$p\): array \{[\s\S]{0,2500}\$defaults\['S4_DATA_DIR'\] = \$scraperDataDir;/);
  // and into the deploy .env for manual launches
  assert.match(wc, /\$finalEnv\['S4_DATA_DIR'\] = \$scraperDataDirEnv;/);
});

test('webconsole v2.9.2: deploy excludes cover every app-written state file', () => {
  const start = wc.indexOf('$scraperStateExcludes = [');
  assert.ok(start > 0, 'scraperStateExcludes block not found');
  const block = wc.slice(start, wc.indexOf('];', start));
  const pats = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const esc = (c) => c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const res = pats.map((g) => new RegExp('^' + g.split('*').map(esc).join('.*') + '$'));
  const covered = (name) => res.some((r) => r.test(name));

  // the 41 names an extraction audit found uncovered in v2.9.1, plus
  // the local product-images directory and the core state files
  const mustCover = [
    'profiles.json', 'connections.json', 'bsl_queue.json', 'extract_queue.json',
    'product_images/', '.s4-urgent-inquiry-state.json',
    '.s4-urgent-inquiry-state.json', '.scraper4-php-runtime-10638.json', '.scraper4-write-probe.json',
    '_prompt.json', 'ai_daily_test_state.json', 'ai_test_state.json', 'aicontent_items.json',
    'backup_latest.json', 'bsl_ai_cat_pending.json', 'bsl_chat_response_stats.json',
    'bsl_chats_cache.json', 'bsl_excel_state.json', 'bsl_photo_cache.json', 'bsl_products_temp.json',
    'bsl_products_fast_temp.json', 'bsl_progress_detail.json', 'bsl_progress_fast.json',
    'bsl_progress_reconcile.json', 'bsl_progress_urgent.json', 'bsl_stop_signal.json',
    'catfix_prompt.json', 'ders.json', 'digest_state.json', 'last_notification_check.json',
    'live_feed.json', 'manifest.json', 'msgr_send_log.json', 'notif_ping_log.json',
    'procurement_center.json', 'product_hash_cache.json', 'recon_auto_log.json', 'retire_log.json',
    'selagent_prompt.json', 'send_autorecover_state.json', 'settings_20261210_123456.json',
    'settings_latest.json', 'sync_pipeline.json', 'tasks_order.json', 'tasks_resume_all_state.json',
    'tasks_stop_all_last.json', 'woo_products_temp.json', 'woo_stop_signal.json',
  ];
  for (const name of mustCover) {
    assert.ok(covered(name), `deploy excludes must cover runtime state: ${name}`);
  }
  // the new generic patterns themselves
  for (const p of ['product_images/', 'bsl_*.json', '*_temp.json', '*_state.json', '*_stop_signal.json', '.scraper4-*.json']) {
    assert.ok(pats.includes(p), `missing exclude pattern ${p}`);
  }
});

test('webconsole v2.9.2: pre-deploy snapshot covers Node layout too', () => {
  assert.match(wc, /\$stateDirs = \[\$dest\]/);
  assert.match(wc, /\$dest \. '\/scraper4-node'/);
  assert.match(wc, /\$predeploySnapshots\[\] = \[/);
  // old single-path snapshot variable fully retired
  assert.equal(wc.includes('$predeploySnapProfiles'), false);
  // snapshot dir itself still excluded from rsync --delete (v1093 contract)
  assert.ok(wc.includes("'_predeploy_snapshots/'"));
});
