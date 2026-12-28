// Legacy-compatible handlers for the endpoints the admin UI hits while
// the page loads and idles (stage 2 of the migration, see MIGRATION.md).
// Each handler mirrors the corresponding PHP endpoint's response shape;
// operational engines behind them (cron worker, extraction, matrix
// build) are deferred to later stages and say so explicitly instead of
// pretending to have run.

import { stat } from 'node:fs/promises';

import { normalizeInputUrl, profileKey } from './compat/urls.mjs';
import { matrixPricingFingerprint } from './connections.mjs';
import { isPlainObject } from './store.mjs';

export const CODE_UPDATE_REPO = 'fazilatma/new';
export const CODE_UPDATE_BRANCH_DEFAULT = 'arena/5c1ba61d-new';
export const CODE_UPDATE_PATH = 'server.mjs';
export const CODE_UPDATE_INTERVAL = 120;

const nowSec = () => Math.floor(Date.now() / 1000);

// -- ?load_profile= ------------------------------------------------------------

export async function getLoadProfile(store, rawInput) {
  const rawLoad = String(rawInput ?? '').trim();
  const url = normalizeInputUrl(rawLoad);
  const profiles = await store.loadProfiles();
  let key = null;
  if (rawLoad !== '' && Object.prototype.hasOwnProperty.call(profiles, rawLoad)) {
    key = rawLoad;
  } else {
    key = store.profileResolveKey(url, profiles)
      || (url.includes('://') ? profileKey(url) : rawLoad);
  }
  const profile = profiles[key];
  if (isPlainObject(profile)) {
    const loadedProfile = structuredClone(profile);
    const settingsUpdatedAt = store.profileSettingsTimestamp(loadedProfile);
    loadedProfile.settingsUpdatedAt = settingsUpdatedAt;
    return {
      ok: true,
      key,
      updated_at: parseInt(loadedProfile.updatedAt, 10) || 0,
      settings_updated_at: settingsUpdatedAt,
      profile: loadedProfile,
    };
  }
  return { ok: false, error: 'Not found', key };
}

// -- code update status / auto update -------------------------------------------

export async function getCodeAutoUpdate(store, disk) {
  const state = await store.readCodeUpdateState();
  return {
    ok: true,
    skipped: true,
    reason: 'auto_update_not_migrated_to_node',
    restart_required: false,
    disk_version: disk.version,
    disk_sha: disk.sha,
    state,
  };
}

export async function getCodeUpdateStatus(store, disk, env = process.env) {
  const branch = env.S4_GH_BRANCH || CODE_UPDATE_BRANCH_DEFAULT;
  const branches = [branch];
  return {
    ok: true,
    version: disk.version,
    disk_version: disk.version,
    disk_sha: disk.sha,
    endpoint: `${CODE_UPDATE_PATH}?code_update=1`,
    method: 'POST',
    auto_update: true,
    auto_interval: CODE_UPDATE_INTERVAL,
    auto_endpoint: '?code_auto_update=1',
    auto_state: await store.readCodeUpdateState(),
    auto_state_recovery: {},
    deploy_php_required: false,
    source: `${CODE_UPDATE_REPO}@${branches.join(',')}:${CODE_UPDATE_PATH}`,
    branches,
    pinned_branch: '',
    token_configured: false,
    admin: false,
    nonce: '',
  };
}

export async function syncCodeUpdateState(store, disk, branchRaw) {
  const branch = String(branchRaw ?? '').trim();
  const now = nowSec();
  const state = {
    checked_at: now,
    finished_at: now,
    ok: true,
    updated: false,
    from_version: disk.version,
    to_version: disk.version,
    error: '',
    sha: disk.sha,
    branch,
  };
  await store.writeCodeUpdateState(state);
  return { ok: true, version: state.to_version, sha: state.sha, branch };
}

// -- cron visual pulse -------------------------------------------------------------

export async function getCronVisualPulse(store, query) {
  const state = await store.readCronVisualPulse();
  const hasCursor = query.has('after');
  const after = Math.max(0, parseInt(query.get('after'), 10) || 0);
  const since = Math.max(0, parseInt(query.get('since_ms'), 10) || 0);
  const events = state.events.filter((event) =>
    hasCursor ? event.id > after : (since > 0 && event.at_ms >= since),
  );
  return { ok: true, latest_id: state.latest_id, events };
}

// -- runtime health ------------------------------------------------------------------

export function getRuntimeHealth(version) {
  return { ok: true, version, at: nowSec(), sapi: 'node' };
}

// -- php runtime status --------------------------------------------------------------
// The PHP report describes PHP/host capabilities; on Node there is no PHP
// runtime to tune.  Return the same top-level shape (which the settings
// panel renders defensively) with an explicit deferred marker instead of
// fabricating PHP values.

export function getPhpRuntimeStatus(version) {
  return {
    ok: true,
    deferred: true,
    reason: 'php_runtime_report_not_applicable_to_node',
    version,
    php: {
      version: `${version}-node`,
      sapi: 'node',
      os: process.platform,
      architecture: process.arch === 'x64' ? 64 : 32,
    },
    node: process.version,
    extensions: { loaded: {}, required: [], recommended: [] },
    functions: {},
    ini: {},
    user_ini: {},
    worker: { active: false, persistent_capable: false },
    provider_actions: [
      'گزارش تنظیمات PHP روی اجرای Node.js کاربرد ندارد؛ نسخه‌ی Node فعال است و تنظیمات ini از طریق متغیرهای محیطی و WebConsole انجام می‌شود.',
    ],
  };
}

// -- settings menu clicks ----------------------------------------------------------------

export async function getSettingsMenuClicks(store) {
  return { ok: true, items: await store.loadMenuClicks() };
}

export async function recordSettingsMenuClick(store, fields) {
  return store.recordMenuClick(fields?.menu_key, fields?.menu_label);
}

// -- feedback beats (browser-kept-alive workers) --------------------------------------

async function internalCronEnabled(store) {
  const cn = await store.loadConnections();
  if (!('internal_cron_enabled' in cn)) return { enabled: true, interval: 60 };
  const enabled = Boolean(cn.internal_cron_enabled);
  const interval = Math.max(5, Math.min(86400, parseInt(cn.internal_cron_sec, 10) || 60));
  return { enabled, interval };
}

export async function getInternalCronFeedback(store, version) {
  const { enabled, interval } = await internalCronEnabled(store);
  if (!enabled) {
    await store.recordBeat('internal_cron');
    return { ok: true, enabled: false, version, reference: '' };
  }
  // Read the previous beat before recording this one, so `due` means
  // "the configured interval elapsed since the previous browser beat"
  // (the PHP reserve-first semantics, minus the actual cron engine).
  const before = await store.readJsonRaw('.node-feedback-state.json').catch(() => null);
  const last = isPlainObject(before) && isPlainObject(before.beats)
    ? parseInt(before.beats.internal_cron, 10) || 0
    : 0;
  await store.recordBeat('internal_cron');
  const now = nowSec();
  const due = last <= 0 || now - last >= interval;
  // v10.793: real activity signal — the server-side scheduler writes
  // cron_last_run.json every tick, so recency means the worker lives.
  let cronLastAt = 0;
  try {
    const cr = await store.readJsonRaw('cron_last_run.json').catch(() => null);
    if (isPlainObject(cr)) cronLastAt = parseInt(cr.time ?? cr.at ?? 0, 10) || 0;
  } catch { cronLastAt = 0; }
  const cronRecent = cronLastAt > 0 && nowSec() - cronLastAt < 3600;
  return {
    ok: true,
    enabled: true,
    due,
    interval,
    last_at: last,
    worker_active: cronRecent,
    worker_action: { mode: 'server_scheduler', active: cronRecent },
    matrix_pulse: {},
    cron: { ok: cronRecent, last_at: cronLastAt || null, skipped: cronRecent ? undefined : 'no_recent_cron_run' },
    tasks_resume_all: {},
    reference: '',
  };
}

export async function getInternalMatrixFeedback(store) {
  await store.recordBeat('internal_matrix');
  const { enabled } = await internalCronEnabled(store);
  if (!enabled) return { ok: true, skipped: 'internal_cron_disabled' };
  return { ok: true, skipped: 'no_pending_matrix_job', node_port_pending: true };
}

export async function getInternalExtractFeedback(store) {
  await store.recordBeat('internal_extract');
  return { ok: true, deferred: true, reason: 'extract_engine_not_migrated_yet' };
}

export async function getOpsFeedback(store, version, { repair = false } = {}) {
  await store.recordBeat('ops');
  const profiles = await store.loadProfiles();
  const now = nowSec();
  // v10.793: report REAL state instead of the migration-era stub —
  // profiles corruption (empty main file with a surviving .bak),
  // cron recency from cron_last_run.json, browser feedback beats.
  let profilesCorrupt = false;
  try {
    const mainRaw = await store.readJsonRaw('profiles.json').catch(() => null);
    const mainCount = Object.keys(store.normalizeProfilesMap(mainRaw)).length;
    if (mainCount === 0) {
      const bakRaw = await store.readJsonRaw('profiles.json.bak').catch(() => null);
      profilesCorrupt = Object.keys(store.normalizeProfilesMap(bakRaw)).length > 0;
    }
  } catch { profilesCorrupt = false; }
  let cronLastAt = 0;
  try {
    const cronRaw = await store.readJsonRaw('cron_last_run.json').catch(() => null);
    if (isPlainObject(cronRaw)) cronLastAt = parseInt(cronRaw.time ?? cronRaw.at ?? 0, 10) || 0;
  } catch { cronLastAt = 0; }
  const cronAge = cronLastAt > 0 ? Math.max(0, now - cronLastAt) : null;
  let beats = {};
  try {
    const fb = await store.readJsonRaw('.node-feedback-state.json').catch(() => null);
    if (isPlainObject(fb) && isPlainObject(fb.beats)) beats = fb.beats;
  } catch { beats = {}; }
  const beatAge = (k) => {
    const t = parseInt(beats[k] ?? 0, 10) || 0;
    return t > 0 ? Math.max(0, now - t) : null;
  };
  return {
    ok: true,
    version,
    now,
    healthy: !profilesCorrupt,
    repair: Boolean(repair),
    profiles_count: Object.keys(profiles).length,
    profiles_corrupt: profilesCorrupt,
    worker: {
      active: cronAge !== null && cronAge < 3600,
      heartbeat_age: beatAge('internal_extract'),
      state: { scheduler: 'server_setInterval', cron_last_at: cronLastAt, cron_age: cronAge, beats },
      active_jobs: 0,
      note: 'server_in_process_scheduler',
    },
    cron: { last_at: cronLastAt || null, age: cronAge, stale: cronAge === null || cronAge > 3600 },
    matrix: { running: false, phase: '', heartbeat_age: beatAge('internal_matrix'), lock_held: false, checkpoint: false },
    logs: { worker: '', matrix: '', queue_watchdog: '' },
    code_update: {
      status: '?code_update_status=1',
      endpoint: '?code_update=1',
      method: 'POST',
      source: `${CODE_UPDATE_REPO}@${CODE_UPDATE_BRANCH_DEFAULT}`,
    },
    actions: repair ? { skipped: 'worker_repair_not_migrated_yet' } : {},
    next: '',
  };
}

// -- sync matrix status -----------------------------------------------------------------

const FIX_KEEP_KEYS = [
  'running', 'queued', 'done', 'phase', 'pct', 'cur', 'total', 'ok_n', 'fail_n',
  'skip_n', 'sent_n', 'del_n', 'price_n', 'processed_n', 'finished_at', 'error',
  'stopped', 'stale', 'selected_destinations',
];

export async function getSyncMatrixStatus(store) {
  const prog = await store.readMatrixProgress('sync_matrix_progress.json');
  const fix = await store.readMatrixProgress('sync_matrix_fix_progress.json');

  let hasResult = false;
  let resultAt = 0;
  let result = {};
  try {
    const info = await stat(store.filePath('sync_matrix_result.json'));
    hasResult = info.isFile();
    resultAt = Math.floor(info.mtimeMs / 1000);
    const parsed = await store.readJsonRaw('sync_matrix_result.json');
    result = isPlainObject(parsed) ? parsed : {};
  } catch {
    hasResult = false;
  }
  const now = nowSec();
  const age = hasResult ? now - resultAt : -1;

  const actualFixRunning = Boolean(fix.running) && !fix.queued;
  const buildAt = Math.max(resultAt, parseInt(prog.finished_at, 10) || 0, parseInt(prog.ts, 10) || 0, parseInt(prog.started_at, 10) || 0);
  const fixAt = Math.max(parseInt(fix.finished_at, 10) || 0, parseInt(fix.ts, 10) || 0, parseInt(fix.started_at, 10) || 0);
  const preferFinishedFix = !actualFixRunning && !fix.queued && Boolean(fix.done) && fixAt >= buildAt;
  const buildOwnState = Boolean(prog.running || prog.yielded || prog.stop_requested || prog.stopped || (prog.done && !preferFinishedFix));

  let fixView = fix;
  if (!actualFixRunning) {
    fixView = {};
    for (const key of FIX_KEEP_KEYS) {
      if (key in fix) fixView[key] = fix[key];
    }
  }
  const shownProgress = actualFixRunning ? fix : (buildOwnState ? prog : (preferFinishedFix ? fixView : prog));
  const shownJob = actualFixRunning || fix.queued || preferFinishedFix ? 'fix' : 'build';
  const anyRun = Boolean(prog.running || actualFixRunning || fix.queued);

  let pricingStale = false;
  if (hasResult) {
    const profiles = await store.loadProfiles();
    const conn = await store.loadConnections();
    pricingStale = String(result.pricing_signature ?? '') !== matrixPricingFingerprint(profiles, conn);
  }

  return {
    ok: true,
    running: anyRun,
    build_running: Boolean(prog.running),
    fix_running: actualFixRunning,
    fix_queued: Boolean(fix.queued),
    done: Boolean(prog.done || fix.done),
    progress: shownProgress,
    build_progress: prog,
    fix_progress: fixView,
    has_result: hasResult,
    result_age_sec: age,
    result_rows: hasResult ? (parseInt(result.row_count, 10) || (Array.isArray(result.rows) ? result.rows.length : 0)) : 0,
    result_destinations: Array.isArray(result.selected_destinations) ? result.selected_destinations : [],
    result_pricing_stale: pricingStale,
    job: shownJob,
    state_order: { build_at: buildAt, fix_at: fixAt, preferred: shownJob },
  };
}
