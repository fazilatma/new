// scraper4-node — Node.js port of the legacy scraper4.php admin app (v10.850).
//
// What this server does today (see MIGRATION.md for the full status):
//   * serves the UI with HTML/CSS/JS preserved verbatim from the PHP
//     template (public/index.html, extracted by tools/extract-legacy-ui.py),
//     including the server-side colour-theme mapping keyed by the
//     `scraper_theme` cookie (src/theme.mjs), the embedded profile
//     summary list (`let profiles = ...`, like loadProfileSummaries())
//     and the loaded-code SHA stamp;
//   * answers the legacy boot triage probe `/?ping=1` and `/healthz`;
//   * stage 2: legacy-compatible JSON data layer (src/store.mjs) plus
//     the initial-page-load APIs (src/connections.mjs,
//     src/initialHandlers.mjs): load/save connections, load_profile,
//     code-update status watcher shape, runtime health, cron visual
//     pulse, ops/internal feedback beats (explicitly deferred engines),
//     sync matrix status, settings-menu click ordering;
//   * stage 3: the s4-access subsystem (src/access.mjs): file-backed
//     users/sessions with bcrypt passwords, login page, role gate,
//     member workspace, attendance/popular member APIs, app-shell
//     service worker, mutation guard;
//   * stage 4: profile CRUD (src/profiles.mjs: save/duplicate/delete/
//     test_selector with tombstones + summary cache) and the
//     extraction engine (src/extract.mjs over src/dom.mjs,
//     src/engines.mjs, src/parsers.mjs, src/fetch.mjs, src/detail.mjs):
//     backend_extract list+detail runs with staging/checkpoints,
//     shrinkage guards and live compare reports;
//   * stage 5: extract queue + stop signals, auto-resume, cron tick
//     (?cron_run), worker_status, and the SSE streams (?stream=1,
//     ?detail_stream=1, ?fetch_missing_stream);
//   * exposes the ported compat helpers under /api/compat/*;
//   * proxies to a legacy PHP origin when S4_PHP_ORIGIN is set, so the
//     not-yet-migrated endpoints keep working through the Node front
//     door during the transition (POST bodies are buffered once, the
//     action is inspected, and un-migrated posts are replayed raw);
//   * otherwise answers un-migrated endpoints with an explicit 501 JSON
//     (never a silent fake success).
//
// Data files live next to this server by default (S4_DATA_DIR override),
// with the same names the PHP app uses (connections.json, profiles.json,
// ...), so data is interchangeable between the two implementations.
//
// No third-party dependencies: Node >= 18 standard library only.

import { createHash } from 'node:crypto';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import { copyFileSync, existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { cpus as osCpus, homedir, loadavg as osLoadavg, tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildPageUrlCustom, normalizeKind } from './src/compat/pagination.mjs';
import { productKey } from './src/compat/productKey.mjs';
import { normalizeInputUrl, profileKey } from './src/compat/urls.mjs';
import { extractPrice, extractPriceNum, normalizeHtml, normalizeText } from './src/compat/text.mjs';
import { applyThemeToHtml, themeFromCookieHeader } from './src/theme.mjs';
import { createStore } from './src/store.mjs';
import { saveConnections } from './src/connections.mjs';
import { AccessManager, defaultAccessCookieName } from './src/access.mjs';
import { createExtractService } from './src/extract.mjs';
import { createSendService } from './src/send.mjs';
import { createNotifier } from './src/notify.mjs';
import { handleSyncGet, handleSyncPost } from './src/syncHandlers.mjs';
import { createAiService, handleAiGet, handleAiPost } from './src/aiRun.mjs';
import { branchSyncTick, handleAdminGet, handleAdminPost, phpRuntimeApply } from './src/settingsAdmin.mjs';
import { handleStandaloneGet, handleStandalonePost, standaloneActive } from './src/storefront.mjs';
import { applyCompression } from './src/httpCompress.mjs';
import {
  handleDeleteProfile,
  handleDeleteProfileProducts,
  handleDuplicateProfile,
  handleSaveProfile,
  handleTestSelector,
} from './src/profiles.mjs';
import {
  getCodeAutoUpdate,
  getCodeUpdateStatus,
  getCronVisualPulse,
  getInternalCronFeedback,
  getInternalExtractFeedback,
  getInternalMatrixFeedback,
  getLoadProfile,
  getOpsFeedback,
  getPhpRuntimeStatus,
  getRuntimeHealth,
  getSettingsMenuClicks,
  getSyncMatrixStatus,
  recordSettingsMenuClick,
} from './src/initialHandlers.mjs';
import { BodyTooLargeError, DEFAULT_BODY_LIMIT, parseBodyBuffer, readBody } from './src/httpBody.mjs';

export const LEGACY_VERSION = '10.850';
const HERE = fileURLToPath(new URL('.', import.meta.url));

// ------------------------------------------------------------ v10.804
// Data-dir resolution with a writability probe. State used to live
// next to the code (HERE) unconditionally: on deployments where the
// app tree is read-only or wiped by code deploys, every write failed
// silently and profiles/queues/state vanished between restarts
// (live evidence: profiles_count dropped 11 -> 1). Resolution
// order: S4_DATA_DIR env -> app dir -> ~/.scraper4-data ->
// /var/tmp/scraper4-data -> tmpdir. First writable candidate wins;
// when falling back past the app dir, existing state files are
// copied over once (best effort) so nothing is stranded.
export const DATA_DIR_STATE = {
  dir: '', source: '', writable: false, migrated: 0, resolved: false,
};

function probeWritableDir(dir) {
  try {
    mkdirSync(dir, { recursive: true });
    const probe = join(dir, '.scraper4-write-probe.json');
    writeFileSync(probe, '{}', 'utf8');
    try { unlinkSync(probe); } catch { /* ignore */ }
    return true;
  } catch { return false; }
}

const DATA_STATE_FILES = [
  'profiles.json', 'profiles.json.bak', 'connections.json', 'extract_queue.json',
  'extract_progress.json', 'profiles_deleted.json', '.basalam-bestsellers.json',
  'sync_state.json', '.profiles-seeded.json', 'worker_queue.json',
];

export function resolveDataDir(overrides = {}) {
  const hasOverrides = Boolean(overrides && Object.keys(overrides).length);
  if (!hasOverrides && DATA_DIR_STATE.resolved) return DATA_DIR_STATE;
  const envDir = overrides.envDir !== undefined ? overrides.envDir : (process.env.S4_DATA_DIR || '');
  const hereDir = overrides.hereDir || HERE;
  const homeDir = overrides.homeDir || (() => { try { return join(homedir(), '.scraper4-data'); } catch { return ''; } })();
  const varTmpDir = overrides.varTmpDir || '/var/tmp/scraper4-data';
  const tmpDir = overrides.tmpDir || (() => { try { return join(tmpdir(), 'scraper4-data'); } catch { return ''; } })();
  const candidates = [];
  const push = (dir, source) => {
    const d = String(dir || '').trim();
    if (d && !candidates.some((c) => c.dir === d)) candidates.push({ dir: d, source });
  };
  push(envDir, 'env');
  push(hereDir, 'app');
  push(homeDir, 'home');
  push(varTmpDir, 'vartmp');
  push(tmpDir, 'tmp');
  let chosen = null;
  for (const c of candidates) {
    if (probeWritableDir(c.dir)) { chosen = { dir: c.dir, source: c.source, writable: true }; break; }
  }
  if (!chosen) {
    const appCand = candidates.find((c) => c.source === 'app') || candidates[0] || { dir: hereDir, source: 'app' };
    chosen = { dir: appCand.dir, source: appCand.source, writable: false };
  }
  let migrated = 0;
  if (chosen.writable && resolve(chosen.dir) !== resolve(hereDir)) {
    for (const name of DATA_STATE_FILES) {
      const src = join(hereDir, name);
      const dst = join(chosen.dir, name);
      try {
        if (existsSync(src) && !existsSync(dst)) { copyFileSync(src, dst); migrated++; }
      } catch { /* best effort */ }
    }
    // v10.804: ship the seed file into managed data dirs so the
    // seeder (which reads from the data dir) works there too.
    try {
      const seedSrc = join(hereDir, 'profiles-seed.json');
      const seedDst = join(chosen.dir, 'profiles-seed.json');
      if (existsSync(seedSrc) && !existsSync(seedDst)) copyFileSync(seedSrc, seedDst);
    } catch { /* best effort */ }
  }
  const out = { dir: chosen.dir, source: chosen.source, writable: chosen.writable, migrated };
  if (!hasOverrides) {
    DATA_DIR_STATE.dir = out.dir;
    DATA_DIR_STATE.source = out.source;
    DATA_DIR_STATE.writable = out.writable;
    DATA_DIR_STATE.migrated = out.migrated;
    DATA_DIR_STATE.resolved = true;
    if (out.source !== 'app') {
      try { console.error(`[server] data dir: ${out.dir} (source=${out.source}, migrated=${out.migrated} files)`); } catch { /* ignore */ }
    }
    return DATA_DIR_STATE;
  }
  return out;
}

const PUBLIC_DIR = join(HERE, 'public');
const INDEX_FILE = join(PUBLIC_DIR, 'index.html');
const STARTED_AT = Date.now();
const PAGE_PATHS = new Set(['/', '/scraper', '/index.html', '/index.php', '/scraper4.php']);
// v10.815: /admin sub-address aliases — served as page paths only while
// the admin_path_enabled connection toggle is on (default on). With the
// toggle off these paths are removed (normal dispatch / not-migrated).
const ADMIN_PATHS = new Set(['/admin', '/index.php/admin', '/scraper4.php/admin']);
function adminPathEnabledOf(cn) {
  const v = cn && typeof cn === 'object' ? cn.admin_path_enabled : undefined;
  return !(v === 0 || v === '0' || v === false || v === 'false');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  };
  const outBody = applyCompression(res, headers, body);
  res.writeHead(status, headers);
  res.end(outBody);
}

// Static shape of the PHP procurement_eligibility_api=capabilities
// response (the research actions themselves land in the procurement
// stage; the member workspace only needs `version` to detect reloads).
function procurementCapabilities() {
  return {
    ok: true,
    version: LEGACY_VERSION,
    research_action: 'research',
    deep_basalam_action: 'deep_basalam',
    deep_digikala_action: 'deep_digikala',
    update_all_shops_price_action: 'update_all_shops_price',
    method: 'POST',
    fields: ['title', 'sale_price', 'qty', 'commission', 'target_margin_pct', 'inquiry_mode', 'shipping_cost', 'platform', 'exact_title', 'exact_title_around'],
    platforms: ['all', 'basalam', 'digikala', 'snappshop', 'torob', 'emalls'],
    default_basalam_commission_pct: 15,
    recommended_margin_pct: 14,
    default_order_shipping_cost: 150000,
    callable: 's4ProcurementResearchItem',
    storefront_plugin: true,
  };
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  const headers = {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  };
  const outText = applyCompression(res, headers, text);
  res.writeHead(status, headers);
  res.end(outText);
}

function notMigrated(res, pathname, query) {
  return sendJson(res, 501, {
    ok: false,
    error: 'endpoint_not_migrated_yet',
    path: pathname,
    query: [...query.keys()],
    legacyVersion: LEGACY_VERSION,
    hint: 'This endpoint is not ported to Node yet. Set S4_PHP_ORIGIN to the legacy PHP service to proxy it during transition. See MIGRATION.md.',
  });
}

let indexCache = null;
async function loadIndexHtml() {
  if (!indexCache) indexCache = await readFile(INDEX_FILE, 'utf8');
  return indexCache;
}

// Port of s4DiskCodeMeta()/vc_content_id() for this file: git-blob sha1,
// first 12 hex chars.  Version stays the legacy app version so the UI
// code watcher (disk_version vs S4_LOADED_VERSION) does not reload-loop.
let diskMetaCache = null;
async function diskMeta() {
  if (diskMetaCache) return diskMetaCache;
  try {
    const raw = await readFile(fileURLToPath(import.meta.url));
    const sha = createHash('sha1')
      .update(`blob ${raw.length}\0`, 'utf8')
      .update(raw)
      .digest('hex')
      .slice(0, 12);
    diskMetaCache = { version: LEGACY_VERSION, sha };
  } catch {
    diskMetaCache = { version: LEGACY_VERSION, sha: '' };
  }
  return diskMetaCache;
}

async function serveIndex(req, res, store) {
  let html;
  try {
    html = await loadIndexHtml();
  } catch {
    return sendText(res, 500, 'public/index.html not found — run tools/extract-legacy-ui.py first\n');
  }
  let out = html;
  // Parity with the PHP template: `let profiles =<?=json_encode($initialProfiles)?>`
  // where $initialProfiles = loadProfileSummaries().  The extracted static
  // file carries an empty array; inject the real summary rows here.
  try {
    const rows = await store.loadProfileSummaryRowsCached();
    const json = JSON.stringify(rows).replace(/</g, '\\u003c');
    out = out.replace('let profiles =[];', `let profiles =${json};`);
  } catch {
    /* keep the extracted empty list */
  }
  const meta = await diskMeta();
  if (meta.sha) {
    out = out.replace("S4_LOADED_SHA=''", `S4_LOADED_SHA='${meta.sha}'`);
  }
  const themed = applyThemeToHtml(out, themeFromCookieHeader(req.headers.cookie));
  return sendText(res, 200, themed, 'text/html; charset=utf-8');
}

async function serveStatic(req, res, pathname) {
  const relative = pathname.replace(/^\/+/, '');
  const target = resolve(PUBLIC_DIR, relative);
  if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + sep)) {
    return sendJson(res, 403, { ok: false, error: 'path_traversal_blocked' });
  }
  try {
    const info = await stat(target);
    if (!info.isFile()) return null;
    const body = await readFile(target);
    res.writeHead(200, {
      'Content-Type': MIME[extname(target).toLowerCase()] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(body);
    return true;
  } catch {
    return null;
  }
}

function handlePing(res) {
  const line = [
    `boot-ok | scraper4 v${LEGACY_VERSION}-node`,
    `node ${process.version}`,
    'compat=productKey,pagination,text,urls',
    `uptime=${Math.round((Date.now() - STARTED_AT) / 1000)}s`,
  ].join(' | ');
  return sendText(res, 200, line + '\n');
}

function handleHealth(res, dataDir) {
  return sendJson(res, 200, {
    ok: true,
    service: 'scraper4-node',
    legacyVersion: LEGACY_VERSION,
    node: process.version,
    uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
    migrated: [
      'ui_static',
      'theme_filter',
      'ping',
      'compat_helpers',
      'data_layer_json',
      'load_save_connections',
      'load_profile',
      'profile_summaries_embedded',
      'initial_status_pollers',
      'profile_crud',
      'extraction_engine',
      'extract_queue',
      'cron_tick',
      'sse_streams',
      'woo_bsl_send_queues',
      'sync_matrix',
      'manual_sync_pipeline',
      'retire_after_extract',
      'basalam_orders_chats',
      'messenger_notifications',
    ],
    dataDir,
    proxyOrigin: process.env.S4_PHP_ORIGIN || '',
  });
}

const COMPAT_ROUTES = {
  '/api/compat/pagination': (q) => ({
    ok: true,
    url: buildPageUrlCustom(q.get('current') || '', q.get('base') || '', Number(q.get('page') || 1), normalizeKind(q.get('kind') || undefined), q.get('value') || ''),
  }),
  '/api/compat/product-key': (q) => {
    let product = {};
    try {
      product = q.get('product') ? JSON.parse(q.get('product')) : {};
    } catch {
      product = { link: q.get('link') || '', title: q.get('title') || '', price: q.get('price') || '' };
    }
    return { ok: true, productKey: productKey(product) };
  },
  '/api/compat/profile-key': (q) => ({ ok: true, profileKey: profileKey(q.get('url') || '') }),
  '/api/compat/normalize-url': (q) => ({ ok: true, url: normalizeInputUrl(q.get('url') || '') }),
  '/api/compat/extract-price': (q) => {
    const text = q.get('text') || '';
    return { ok: true, price: extractPrice(text), priceNum: extractPriceNum(text), text: normalizeText(text), htmlText: normalizeHtml(text) };
  },
};

// Stage-2 GET endpoints the preserved UI polls while loading/idling.
// Returns true when the request was handled.
// v10.818: cheap server-CPU sampler for the header pulse bar. System
// percent is computed from os.cpus() deltas between calls (the pulse
// polls every 15s); process percent from process.cpuUsage(). No timers,
// no background work — sampling happens only inside runtime_health.
let _cpuSample = null;
let _cpuCache = { percent: 0, process_percent: 0 };
function serverCpuSample() {
  try {
    const list = osCpus();
    let idle = 0; let total = 0;
    for (const c of list) {
      const t = c.times || {};
      idle += t.idle || 0;
      total += (t.user || 0) + (t.nice || 0) + (t.sys || 0) + (t.idle || 0) + (t.irq || 0);
    }
    const pu = process.cpuUsage();
    const proc = (pu.user || 0) + (pu.system || 0);
    const now = Date.now();
    if (_cpuSample && now - _cpuSample.t >= 400) {
      const dt = now - _cpuSample.t;
      const dTotal = total - _cpuSample.total;
      const dIdle = idle - _cpuSample.idle;
      if (dTotal > 0) _cpuCache.percent = Math.round(Math.max(0, Math.min(100, (1 - dIdle / dTotal) * 100)) * 10) / 10;
      _cpuCache.process_percent = Math.round(Math.max(0, Math.min(100, (proc - _cpuSample.proc) / (10 * dt))) * 10) / 10;
    }
    _cpuSample = { t: now, idle, total, proc };
    return {
      percent: _cpuCache.percent,
      process_percent: _cpuCache.process_percent,
      cores: list.length,
      load1: Math.round((osLoadavg()[0] || 0) * 100) / 100,
    };
  } catch { return { percent: 0, process_percent: 0, cores: 1, load1: 0 }; }
}

async function handleStage2Get(store, q, res, extract) {
  const disk = await diskMeta();
  if (q.has('load_profile')) {
    sendJson(res, 200, await getLoadProfile(store, q.get('load_profile')));
    return true;
  }
  if (q.has('runtime_health')) {
    const rhOut = {
      ...getRuntimeHealth(LEGACY_VERSION),
      data_dir: store._dataDirInfo?.dir || store.dataDir || DATA_DIR_STATE.dir,
      data_source: store._dataDirInfo?.source || DATA_DIR_STATE.source,
      data_writable: Boolean(store._dataDirInfo?.writable),
      last_write_error: store._lastWriteError || null,
    };
    // v10.818: pulse CPU bar data — only sampled while the general
    // settings toggle is on (default on; explicit 0/false disables).
    try {
      const cnRh = await store.loadConnections().catch(() => ({}));
      const vRh = cnRh && typeof cnRh === 'object' ? cnRh.pulse_cpu_bar : undefined;
      if (!(vRh === 0 || vRh === '0' || vRh === false || vRh === 'false')) rhOut.cpu = serverCpuSample();
    } catch { /* ignore */ }
    sendJson(res, 200, rhOut);
    return true;
  }
  if (q.has('code_update_status')) {
    sendJson(res, 200, await getCodeUpdateStatus(store, disk));
    return true;
  }
  if (q.has('code_auto_update')) {
    sendJson(res, 200, await getCodeAutoUpdate(store, disk));
    return true;
  }
  if (q.has('cron_visual_pulse')) {
    sendJson(res, 200, await getCronVisualPulse(store, q));
    return true;
  }
  if (q.has('basalam_best_sellers_status')) {
    // v10.793: wire the best-sellers collector status (the UI has
    // called this endpoint since stage 9 but no route answered it).
    const bbs = await import('./src/basalam.mjs');
    sendJson(res, 200, await bbs.bbsStatus(store));
    return true;
  }
  if (q.has('branch_sync_run')) {
    // v10.795: force one periodic-sync pass now (seed + bundle).
    sendJson(res, 200, await branchSyncTick(store, { force: true }));
    return true;
  }
  if (q.has('ops_feedback')) {
    const repair = q.has('repair') && q.get('repair') !== '0' && q.get('repair') !== '';
    const fb = await getOpsFeedback(store, LEGACY_VERSION, { repair });
    fb.data_dir = store._dataDirInfo?.dir || store.dataDir || DATA_DIR_STATE.dir;
    fb.data_source = store._dataDirInfo?.source || DATA_DIR_STATE.source;
    fb.data_writable = Boolean(store._dataDirInfo?.writable);
    fb.last_write_error = store._lastWriteError || null;
    sendJson(res, 200, fb);
    return true;
  }
  if (q.has('internal_cron_feedback')) {
    sendJson(res, 200, await getInternalCronFeedback(store, LEGACY_VERSION));
    return true;
  }
  if (q.has('internal_matrix_feedback')) {
    sendJson(res, 200, await getInternalMatrixFeedback(store));
    return true;
  }
  if (q.has('internal_extract_feedback')) {
    sendJson(res, 200, await getInternalExtractFeedback(store));
    return true;
  }
  if (q.has('cron_run')) {
    await store.recordBeat('cron_run');
    sendJson(res, 200, await extract.cronTick());
    return true;
  }
  if (q.has('php_runtime_status')) {
    sendJson(res, 200, getPhpRuntimeStatus(LEGACY_VERSION));
    return true;
  }
  if (q.has('settings_menu_clicks')) {
    sendJson(res, 200, await getSettingsMenuClicks(store));
    return true;
  }
  if (q.get('procurement_eligibility_api') === 'capabilities') {
    sendJson(res, 200, procurementCapabilities());
    return true;
  }
  return false;
}

// Stage-4/5 GET endpoints: SSE streams, extract pollers, queue admin,
// stop/resume and the test_selector probe.  Returns true when handled.
async function handleExtractGet(extract, q, res) {
  if (q.has('extract_progress_stream')) {
    await extract.handleExtractProgressStream(res, q);
    return true;
  }
  if (q.has('stream_stop')) {
    sendJson(res, 200, await extract.handleStreamStop(q));
    return true;
  }
  if (q.has('stream')) {
    await extract.handleListStream(res, q);
    return true;
  }
  if (q.has('detail_stream')) {
    await extract.handleDetailStream(res, q, Object.fromEntries(q));
    return true;
  }
  if (q.has('fetch_missing_stream')) {
    await extract.handleFetchMissingStream(res, Object.fromEntries(q));
    return true;
  }
  if (q.has('test_selector')) {
    sendJson(res, 200, await handleTestSelector(q));
    return true;
  }
  if (q.get('action') === 'backend_extract') {
    sendJson(res, 200, await extract.backendExtract({}, q));
    return true;
  }
  if (q.has('poll_extract')) {
    sendJson(res, 200, await extract.pollExtract());
    return true;
  }
  if (q.has('extract_queue_status')) {
    sendJson(res, 200, await extract.queueStatus());
    return true;
  }
  if (q.has('worker_status')) {
    sendJson(res, 200, await extract.workerStatus());
    return true;
  }
  if (q.has('extract_report')) {
    sendJson(res, 200, await extract.extractReport(q.get('queue_id')));
    return true;
  }
  if (q.has('extract_queue_delete')) {
    sendJson(res, 200, await extract.queueDelete(q.get('queue_id')));
    return true;
  }
  if (q.has('extract_queue_clear_done')) {
    sendJson(res, 200, await extract.queueClearDone());
    return true;
  }
  if (q.has('extract_queue_cleanup_settings')) {
    sendJson(res, 200, await extract.queueCleanupSettings({ every_hours: q.get('every_hours'), run_now: q.get('run_now') }));
    return true;
  }
  if (q.has('extract_stop')) {
    sendJson(res, 200, await extract.requestStop(q.get('queue_id') || ''));
    return true;
  }
  if (q.has('extract_resume')) {
    sendJson(res, 200, await extract.extractResume({}, q));
    return true;
  }
  return false;
}

function proxyToLegacy(req, res, origin) {
  let target;
  try {
    target = new URL(req.url || '/', origin);
  } catch {
    return sendJson(res, 500, { ok: false, error: 'invalid S4_PHP_ORIGIN' });
  }
  const headers = { ...req.headers };
  delete headers.host;
  headers['x-forwarded-host'] = req.headers.host || '';
  headers['x-forwarded-proto'] = 'http';
  const doRequest = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstream = doRequest(
    target,
    { method: req.method, headers },
    (upstreamRes) => {
      const responseHeaders = { ...upstreamRes.headers };
      delete responseHeaders['content-length'];
      delete responseHeaders['transfer-encoding'];
      delete responseHeaders['connection'];
      res.writeHead(upstreamRes.statusCode || 502, responseHeaders);
      upstreamRes.pipe(res);
    },
  );
  upstream.on('error', (err) => {
    if (!res.headersSent) {
      sendJson(res, 502, { ok: false, error: 'legacy_proxy_failed', detail: String(err?.message || err) });
    } else {
      res.destroy(err);
    }
  });
  req.pipe(upstream);
}

// Replay an already-buffered POST body to the legacy origin byte-for-byte.
function proxyRaw(req, res, origin, body) {
  let target;
  try {
    target = new URL(req.url || '/', origin);
  } catch {
    return sendJson(res, 500, { ok: false, error: 'invalid S4_PHP_ORIGIN' });
  }
  const headers = { ...req.headers };
  delete headers.host;
  delete headers['content-length'];
  headers['x-forwarded-host'] = req.headers.host || '';
  headers['x-forwarded-proto'] = 'http';
  headers['content-length'] = String(body.length);
  const doRequest = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstream = doRequest(
    target,
    { method: req.method, headers },
    (upstreamRes) => {
      const responseHeaders = { ...upstreamRes.headers };
      delete responseHeaders['content-length'];
      delete responseHeaders['transfer-encoding'];
      delete responseHeaders['connection'];
      res.writeHead(upstreamRes.statusCode || 502, responseHeaders);
      upstreamRes.pipe(res);
    },
  );
  upstream.on('error', (err) => {
    if (!res.headersSent) {
      sendJson(res, 502, { ok: false, error: 'legacy_proxy_failed', detail: String(err?.message || err) });
    } else {
      res.destroy(err);
    }
  });
  upstream.end(body);
}

export function createServer(options = {}) {
  const dataDir = options.dataDir || resolveDataDir().dir;
  const store = createStore(dataDir);
  store._dataDirInfo = options.dataDir
    ? { dir: dataDir, source: 'option', writable: probeWritableDir(dataDir) }
    : { dir: DATA_DIR_STATE.dir || dataDir, source: DATA_DIR_STATE.source || 'app', writable: DATA_DIR_STATE.writable };
  const extract = createExtractService(store);
  const notifier = createNotifier(store);
  const sync = createSendService(store, extract, { notifier });
  const ai = createAiService(store, { extract, sync, notifier });
  extract.setAfterExtractHook((result, profile) => sync.afterExtract(result, profile));
  sync.start();
  const access = new AccessManager({
    dataDir,
    store,
    cookieName: options.accessCookieName
      || process.env.S4_ACCESS_COOKIE_NAME
      || defaultAccessCookieName(import.meta.url),
  });

  async function gateTerminal(res, decision) {
    if (decision.kind === 'login') {
      return sendText(res, 200, await access.renderLoginPage(), 'text/html; charset=utf-8');
    }
    if (decision.kind === 'member') {
      const meta = await diskMeta();
      const html = await access.renderMemberWorkspace(decision.user, { version: LEGACY_VERSION, sha: meta.sha });
      return sendText(res, 200, html, 'text/html; charset=utf-8');
    }
    if (decision.kind === 'vendor') {
      return sendText(res, 200, access.renderVendorWorkspaceDeferred(decision.user), 'text/html; charset=utf-8');
    }
    if (decision.kind === 'json') {
      return sendJson(res, decision.status, decision.payload);
    }
    return null;
  }

  async function respondAccessAction(res, action, fields, req) {
    const out = await access.handleAction(action, fields, req);
    const headers = out.setCookie ? { 'Set-Cookie': out.setCookie } : {};
    return sendJson(res, out.status, out.payload, headers);
  }

  // Returns the gate decision when the request may pass, or null after
  // sending the terminal gate response (login page / workspace / error).
  async function respondGate(req, res, method, query, fields) {
    const decision = await access.evaluateGate({ method, query, fields, req });
    if (decision.kind === 'pass') return decision;
    await gateTerminal(res, decision);
    return null;
  }

  const server = createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;
      const q = url.searchParams;
      const isHealth = pathname === '/healthz' || pathname === '/api/health';
      const legacyOrigin = process.env.S4_PHP_ORIGIN || '';
      let isPagePath = PAGE_PATHS.has(pathname);
      if (!isPagePath && ADMIN_PATHS.has(pathname)) {
        const cnGate = await store.loadConnections().catch(() => ({}));
        isPagePath = adminPathEnabledOf(cnGate);
      }

      // Boot triage + health are always answered by Node itself.
      if (q.has('ping') && req.method === 'GET') return handlePing(res);
      if (isHealth && req.method === 'GET') return handleHealth(res, dataDir);

      if (COMPAT_ROUTES[pathname] && req.method === 'GET') {
        return sendJson(res, 200, COMPAT_ROUTES[pathname](q));
      }

      // App-shell service worker (public for the exact ?sw shape, like PHP).
      if (req.method === 'GET' && q.has('sw') && [...q.keys()].every((k) => ['sw', 'app_v', '_'].includes(k))) {
        const js = await access.renderServiceWorker(LEGACY_VERSION);
        const swHeaders = {
          'Content-Type': 'application/javascript; charset=UTF-8',
          'Cache-Control': 'no-cache',
          'Service-Worker-Allowed': '/',
        };
        const swOut = applyCompression(res, swHeaders, js);
        res.writeHead(200, swHeaders);
        return res.end(swOut);
      }

      // Access actions can also arrive via GET ($_REQUEST in PHP).
      if (req.method === 'GET' && q.has('s4_access_action')) {
        return respondAccessAction(res, String(q.get('s4_access_action') || ''), Object.fromEntries(q), req);
      }

      // Stage-10 standalone storefront at the root (only when enabled in
      // connections and no scraper code is set, mirroring the PHP module
      // dispatch that runs before the access gate). Non-public shapes
      // fall through to the gate + endpoint dispatch on '/'.
      if (req.method === 'GET' && pathname === '/' && await standaloneActive(store, q)) {
        if (await handleStandaloneGet(store, access, q, res, req)) return;
      }

      // Access gate for page-path GETs: login page for anonymous main
      // loads, member/vendor workspaces for non-admin shells, 401/403
      // JSON for everything else when access control is enabled.
      if (req.method === 'GET' && isPagePath) {
        const decision = await respondGate(req, res, 'GET', q, {});
        if (!decision) return;
      }

      // The preserved UI page load (bare, or only reload/cache params
      // like PHP's isMain shell load) is served by Node.
      const isPageLoad = isPagePath && req.method === 'GET'
        && [...q.keys()].every((k) => ['_v', 's4_shell_cache', '_', 's4_admin'].includes(k));
      if (isPageLoad) return serveIndex(req, res, store);

      // Stage-2 GET pollers (page-path query endpoints).
      if (req.method === 'GET' && isPagePath) {
        if (await handleStage2Get(store, q, res, extract)) return;
      }

      // Stage-4/5 GET endpoints (SSE streams + extract pollers).
      if (req.method === 'GET' && isPagePath) {
        if (await handleExtractGet(extract, q, res)) return;
      }

      // Stage-8 GET endpoints (AI, auto jobs, runners, explorer).
      if (req.method === 'GET' && isPagePath) {
        if (await handleAiGet(ai, notifier, q, res)) return;
      }

      // Stage-6/7 GET endpoints (matrix, send queues, orders/chats).
      if (req.method === 'GET' && isPagePath) {
        if (await handleSyncGet(sync, notifier, store, q, res)) return;
      }

      // Stage-9 hamburger-menu admin endpoints (vc/backup/push/probes/...).
      if (req.method === 'GET' && isPagePath) {
        if (await handleAdminGet(store, q, res, req, { sync })) return;
      }

      // Stage-2 POST endpoints on the page path.  The body is buffered
      // once so un-migrated actions can still be proxied raw.
      if (req.method === 'POST' && isPagePath) {
        let raw;
        try {
          raw = await readBody(req, q.has('wp_plugin_upload') ? 64 * 1024 * 1024 : DEFAULT_BODY_LIMIT);
        } catch (err) {
          if (err instanceof BodyTooLargeError) {
            return sendJson(res, 413, { ok: false, error: 'body_too_large' });
          }
          throw err;
        }
        const parsed = parseBodyBuffer(raw, String(req.headers['content-type'] || ''));
        const fields = parsed.fields;
        const action = String(fields.action || '');

        // Stage-10 standalone storefront actions/auth run before the gate
        // (nonce HMAC + customer sessions are their own auth), like PHP.
        if (pathname === '/' && await standaloneActive(store, q)) {
          if (await handleStandalonePost(store, access, q, fields, res, req)) return;
        }
        // s4AccessHandle() runs before the access gate in PHP.
        if (fields.s4_access_action !== undefined) {
          return respondAccessAction(res, String(fields.s4_access_action || ''), fields, req);
        }
        const gateDecision = await respondGate(req, res, 'POST', q, fields);
        if (!gateDecision) return;
        if (action === 'load_connections') {
          return sendJson(res, 200, { ok: true, connections: await store.loadConnections() });
        }
        if (action === 'save_connections') {
          const result = await saveConnections(store, fields);
          return sendJson(res, result.status, result.payload);
        }
        // Stage 4: profile CRUD.
        if (action === 'save_profile') {
          const result = await handleSaveProfile(store, fields);
          return sendJson(res, result.status, result.payload);
        }
        if (action === 'duplicate_profile') {
          const result = await handleDuplicateProfile(store, fields);
          return sendJson(res, result.status, result.payload);
        }
        if (action === 'delete_profile') {
          const result = await handleDeleteProfile(store, fields);
          return sendJson(res, result.status, result.payload);
        }
        if (action === 'delete_profile_products') {
          const result = await handleDeleteProfileProducts(store, fields);
          return sendJson(res, result.status, result.payload);
        }
        // Task Manager: extraction pool size (PHP top-level
        // isset($_POST['tasks_extract_concurrency']) check, v10.792).
        if (fields.tasks_extract_concurrency !== undefined) {
          const n = Math.max(1, Math.min(8, parseInt(fields.tasks_extract_concurrency, 10) || 3));
          const cnNow = await store.loadConnections();
          cnNow.extract_task_concurrency = n;
          const saveRes = await store.saveConnections(cnNow);
          const okConc = Boolean(saveRes && saveRes.ok !== false);
          if (okConc) extract.pump();
          return sendJson(res, 200, {
            ok: okConc,
            extract_task_concurrency: n,
            default: 3,
            dispatch: { running: extract.parallelRunning(), pending: extract.pendingCount() },
          });
        }
        // Stage 4/5: extraction engine + queue admin.
        if (action === 'backend_extract') {
          return sendJson(res, 200, await extract.backendExtract(fields, q));
        }
        if (action === 'extract_resume') {
          return sendJson(res, 200, await extract.extractResume(fields, q));
        }
        if (action === 'extract_stop') {
          return sendJson(res, 200, await extract.requestStop(String(fields.queue_id ?? q.get('queue_id') ?? '')));
        }
        if (action === 'extract_queue_delete') {
          return sendJson(res, 200, await extract.queueDelete(fields.queue_id ?? q.get('queue_id')));
        }
        if (action === 'extract_queue_clear_done') {
          return sendJson(res, 200, await extract.queueClearDone());
        }
        if (action === 'cron_run') {
          await store.recordBeat('cron_run');
          return sendJson(res, 200, await extract.cronTick());
        }
        // Stage 8: AI actions (keys, tests, candidates, runners, explorer).
        if (await handleAiPost(ai, notifier, q, fields, res)) return;
        // Stage 6/7: destination sync actions (matrix, queues, resend).
        if (await handleSyncPost(sync, notifier, store, fields, q, res)) return;
        if (await handleAdminPost(store, q, fields, parsed.files, res, req, { sync })) return;
        if (q.has('detail_stream')) {
          return extract.handleDetailStream(res, q, fields);
        }
        if (action === 'fetch_missing_stream' || 'fetch_missing_stream' in fields) {
          return extract.handleFetchMissingStream(res, fields);
        }
        if (action === 'sync_matrix_status' || q.has('sm_live_status')) {
          return sendJson(res, 200, await getSyncMatrixStatus(store));
        }
        if ('settings_menu_click' in fields) {
          // PHP guards this mutation with s4RequireAuthenticatedMutation().
          if (!access.authorizeMutation({ access: gateDecision.access, current: gateDecision.current, fields, req })) {
            return sendJson(res, 403, { ok: false, error: 'unauthorized' });
          }
          return sendJson(res, 200, await recordSettingsMenuClick(store, fields));
        }
        if (String(fields.procurement_eligibility_api || '') === 'capabilities') {
          return sendJson(res, 200, procurementCapabilities());
        }
        if (action === 'php_runtime_status') {
          return sendJson(res, 200, getPhpRuntimeStatus(LEGACY_VERSION));
        }
        if (action === 'php_runtime_apply') {
          const r = await phpRuntimeApply(store, fields, req);
          return sendJson(res, r.http || 200, r);
        }
        if (legacyOrigin) return proxyRaw(req, res, legacyOrigin, raw);
        return notMigrated(res, pathname, q);
      }

      if (req.method === 'GET' && pathname !== '/') {
        const served = await serveStatic(req, res, pathname);
        if (served) return;
      }

      // During transition, everything not migrated above can be proxied
      // to the legacy PHP app.
      if (legacyOrigin && !isPageLoad) {
        return proxyToLegacy(req, res, legacyOrigin);
      }

      return notMigrated(res, pathname, q);
    } catch (err) {
      if (!res.headersSent) {
        return sendJson(res, 500, { ok: false, error: 'internal_error', detail: String(err?.message || err) });
      }
      res.destroy(err);
    }
  });
  server.extractService = extract;
  server.syncService = sync;
  server.notifierService = notifier;
  server.aiService = ai;
  server.store = store;
  // Internal extract scheduler (v10.792): the Node server must keep
  // paused/stalled extractions moving without a browser tab polling or
  // an external cron hitting ?cron_run. autoResume('cron') resumes
  // checkpointed profiles and force-releases wedged runs; periodic
  // due-profile syncs still happen via ?cron_run.
  const extractSchedulerMs = Math.max(1000, parseInt(options.extractSchedulerMs ?? 15000, 10) || 15000);
  const extractTick = () => {
    extract.autoResume('cron', true).catch((err) => {
      try { console.error('[extract-scheduler]', err?.message || err); } catch { /* ignore */ }
    });
    // v10.793: keep pending pump jobs moving even if a completion
    // path missed its kick, and run one bounded managed
    // best-sellers tick (self-throttled by its own
    // next_run_at/backoff state inside bbsTick).
    try { extract.pump(); } catch { /* ignore */ }
    import('./src/basalam.mjs')
      .then((m) => m.bbsTick(store, {}, 'cron'))
      .catch(() => {});
    // v10.796: one-time cleanup of pre-existing duplicate active
    // queue rows per profile (self-guarded; steady state is handled
    // by dedupe-on-write inside the queue writers).
    extract.dedupeQueueNow().catch(() => {});
    // v10.795: periodic branch sync — full backup bundle per
    // backupCfg.auto/auto_every_h + profiles-seed.json refresh on
    // the code branch (self-throttled; no-op without a GitHub token).
    branchSyncTick(store).catch(() => {});
  };
  const extractTimer = setInterval(extractTick, extractSchedulerMs);
  extractTimer.unref?.();
  const extractBootTimer = setTimeout(extractTick, Math.min(3000, extractSchedulerMs));
  extractBootTimer.unref?.();
  server.on('close', () => { clearInterval(extractTimer); clearTimeout(extractBootTimer); });
  return server;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8000);
  const host = process.env.HOST || '0.0.0.0';
  const dataDir = resolveDataDir().dir;
  const server = createServer({ dataDir });
  // One-time v10.792 migration: legacy default pages=10 -> unlimited (0).
  await server.store.migrateLegacyDefaultPagesOnce().catch((err) => {
    console.error('pages migration failed:', err?.message || err);
  });
  // Single-instance guard (v10.792): in-process locks cannot stop a
  // second node process on the same data dir from clobbering JSON state
  // (profiles/connections). Refuse to start while a live peer owns the
  // dir; brief waits cover graceful-restart overlap.
  let instanceLock = null;
  let instanceLockBlocked = false;
  for (let attempt = 0; attempt < 20; attempt++) {
    const lockRes = await server.store.acquireInstanceLock().catch((err) => ({ ok: false, error: String(err?.message || err) }));
    if (lockRes.ok) { instanceLock = lockRes; break; }
    if (lockRes.error !== 'instance_lock_held') {
      console.error(`instance lock unavailable (${lockRes.error}); continuing without it`);
      break;
    }
    instanceLockBlocked = true;
    if (attempt === 0) console.error('another scraper4-node instance holds this data dir; waiting for it to exit…');
    await new Promise((r2) => setTimeout(r2, 250));
  }
  if (!instanceLock && instanceLockBlocked) {
    console.error('FATAL: another live scraper4-node instance owns this data dir (server-instance.lock.json). Stop it first — two instances on one data dir corrupt profiles/connections.');
    process.exit(1);
  }
  if (instanceLock) {
    const releaseInstanceLock = () => { try { unlinkSync(instanceLock.path); } catch { /* ignore */ } };
    process.on('exit', releaseInstanceLock);
  }
  server.listen(port, host, () => {
    console.log(`scraper4-node v${LEGACY_VERSION} listening on http://${host}:${port}/ (node ${process.version})`);
    console.log(`data dir: ${dataDir} (source=${DATA_DIR_STATE.source}, writable=${DATA_DIR_STATE.writable}, migrated=${DATA_DIR_STATE.migrated})`);
    if (process.env.S4_PHP_ORIGIN) {
      console.log(`legacy proxy: ${process.env.S4_PHP_ORIGIN}`);
    }
  });
  const shutdown = (signal) => {
    console.log(`received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  // Process guards (main entry only): an uncaught exception leaves the
  // process in an unknown state, so fail fast and let the supervisor
  // (pm2/systemd) restart a clean instance. Rejections are logged and
  // the server keeps serving.
  process.on('uncaughtException', (err) => {
    console.error('uncaughtException (fatal; restart via supervisor):', err);
    setTimeout(() => process.exit(1), 150);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('unhandledRejection (continuing):', reason);
  });
}
