// settingsAdmin.mjs — Stage 9: hamburger-menu admin endpoints ported from
// the PHP legacy (vc_* code-version, backup_*, settings_github_*, push_*,
// sec_check, src_probe, render_probe, queue_watchdog, queues_overview,
// remote_map, catlearn, notif_health/notif_test, bsl_chats(+stats),
// start_product_stats, gallery_test/suggest, visual_proxy, diag endpoints).
import { createHash, randomBytes } from 'node:crypto';
import { inflateSync, deflateSync } from 'node:zlib';
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';
import { fetchHtml, fetchHtmlRenderHealth, fetchHtmlSmart, renderCfg, snapApixNormalizeCfg, snapApixSetConfig, snapApixStateSnapshot } from './fetch.mjs';
import { normalizeInputUrl } from './compat/urls.mjs';
import { buildPageUrlCustom } from './compat/pagination.mjs';
import { parseHtml, queryAllCss } from './dom.mjs';
import { galleryNormalizeCfg, galleryEffectiveCfgForUrl, extractionEngineAllowed, extractionEngineLabel, reconNormTitle } from './engines.mjs';
import { galleryExtract } from './detail.mjs';
import { fetchHtmlForEngine } from './fetch.mjs';
import { parseListByEngine } from './parsers.mjs';
import { normalizeExtractionEngine } from './engines.mjs';
import { bslAllShops, bslShopExistsForSend, bslReq, bslReqRead, bslFetchChatMessages, bslErrText, productHashComputeBsl, readProductHash, writeProductHash, bslCatsFetch, bslCatsRead, bslCatsWrite } from './basalam.mjs';
import { wooReq, remoteMapLoad } from './woo.mjs';
import { reconFetchWoo, reconFetchBslActive, matrixResultLoad, matrixNormalizeDestinations, matrixTitleHasCode } from './matrix.mjs';
import { profileOrderedProducts, productImageList } from './send.mjs';
import { extractPriceNum } from './compat/text.mjs';
import { notifMessengerReady, notifMessengerConfigured, notifMessengerChatId, notifEventOn, notifSend, notifCheckOrders, notifCronPing, notifPrereq } from './notify.mjs';
import { catLearnLoad, CATLEARN_FILE, catFirstWord, catLearnWordCount, catLearnLookup } from './ai.mjs';
import { CODE_UPDATE_BRANCH_DEFAULT, getPhpRuntimeStatus } from './initialHandlers.mjs';
import { saveConnections as saveConnectionsAction } from './connections.mjs';
import { standaloneConfig, standaloneCodeEmpty, standaloneAdapterConfig, SUPPORTED_ADAPTERS, STANDALONE_ORDERS_FILE } from './storefront.mjs';
import { wpSiteConfig, wpSiteStatus, wpRestAuthOptions, wpListPlugins, wpInstallFromOrg, wpSetPluginStatus, wpDeletePlugin, wpInstallPluginZip, wpOrgSearch, isValidPluginSlug, sanitizePluginPath, isZipBuffer, wpErrorFa, wpZipErrorFa } from './wpPlugins.mjs';
import { applyCompression } from './httpCompress.mjs';

const LEGACY_VERSION = '10.835';
const VC_FILE = '.versioncheck.json';
// v10.824: app root (where server.mjs lives) + git-checkout detection for
// the in-place Node updater. This module sits in <appRoot>/src/.
const APP_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
function vcGitRoot() {
  for (const cand of [dirname(APP_ROOT), APP_ROOT]) {
    try { if (existsSync(join(cand, '.git'))) return cand; } catch { /* ignore */ }
  }
  return '';
}
const execFileAsync = promisify(execFileCb);
async function vcGit(cwd, args, timeoutMs = 120000) {
  const r = await execFileAsync('git', ['-c', 'safe.directory=*', ...args], {
    cwd, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true,
  });
  return { stdout: String(r.stdout || ''), stderr: String(r.stderr || '') };
}
async function vcReadVersionAfterUpdate(gitRoot) {
  const tries = [
    join(gitRoot, 'scraper4-node', 'src', 'extract.mjs'),
    join(gitRoot, 'scraper4.php'),
    join(APP_ROOT, 'src', 'extract.mjs'),
  ];
  for (const p of tries) {
    try {
      const txt = await readFile(p, 'utf8');
      const m = txt.match(/(?:APP_VERSION|LEGACY_VERSION)\s*=\s*'([^']+)'/);
      if (m) return m[1];
    } catch { /* try next */ }
  }
  return '';
}
let vcUpdateInFlight = false;
const BACKUP_CFG_FILE = '.backup-config.json';
const BACKUP_LOG_FILE = '.backup-log.json';
const BACKUP_DIR = '_backups';
const PUSH_SUBS_FILE = 'push_subscriptions.json';
const SGH_QUEUE_FILE = 'settings_github_queue.json';
const SYNC_REPORT_FILE = 'sync_report.json';
const START_DEST_COUNTS_FILE = 'start_destination_counts.json';
const START_SHOP_DAILY_FILE = 'start_shop_daily_history.json';
const START_SHOP_UPDATE_FILE = 'start_shop_update_history.json';
const VAPID_PUBLIC_KEY_B64URL = 'BBaeLmkwi914ePh09ho2OaQM0fg1Rs3I3GDcsLk1GWISzaiQ6qGtVyO4e94T2DtVcZIFNpn34e_gLrAakV6sFZo';
const FIXED_UPDATE_BRANCH = 'arena/01a0ebf7-new';
const SGH_QUEUE_KEEP = 60;

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function nowSec() { return Math.floor(Date.now() / 1000); }
function toInt(v, d = 0) { const n = parseInt(v ?? '', 10); return Number.isFinite(n) ? n : d; }
function truthy(v) { return v !== undefined && v !== null && v !== '' && v !== '0' && v !== 'false' && v !== false; }
function hasField(obj, k) { return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, k); }
function sendJson(res, obj, status = 200) {
  const body = JSON.stringify(obj);
  const headers = { 'Content-Type': 'application/json; charset=UTF-8' };
  const outBody = applyCompression(res, headers, body);
  res.writeHead(status, headers);
  res.end(outBody);
  return true;
}
function sendText(res, text, status = 200) {
  const headers = { 'Content-Type': 'text/plain; charset=UTF-8', 'Cache-Control': 'no-store' };
  const outText = applyCompression(res, headers, text);
  res.writeHead(status, headers);
  res.end(outText);
  return true;
}
function param(q, fields, name) {
  if (q && q.has(name)) return String(q.get(name) ?? '');
  if (fields && fields[name] !== undefined) return String(fields[name] ?? '');
  return '';
}
function sha1hex(data) { return createHash('sha1').update(data).digest('hex'); }
function vcContentId(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data ?? ''), 'utf8');
  return createHash('sha1').update(Buffer.from(`blob ${buf.length}\0`, 'utf8')).update(buf).digest('hex');
}
function tehranShifted(tsSec) { return new Date(tsSec * 1000 + 3.5 * 3600 * 1000); }
function pad2(n) { return String(n).padStart(2, '0'); }
function tehranFmt(tsSec, fmt = 'Y/m/d H:i:s') {
  const d = tehranShifted(tsSec);
  const map = {
    Y: d.getUTCFullYear(), m: pad2(d.getUTCMonth() + 1), d: pad2(d.getUTCDate()),
    H: pad2(d.getUTCHours()), i: pad2(d.getUTCMinutes()), s: pad2(d.getUTCSeconds()),
  };
  return fmt.replace(/[YmdHis]/g, (c) => String(map[c] ?? c));
}
function jalaliDateTime(tsSec) {
  try {
    return new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(new Date(tsSec * 1000));
  } catch { return tehranFmt(tsSec, 'Y/m/d H:i'); }
}
async function exists(store, name) {
  try { await stat(store.filePath(name)); return true; } catch { return false; }
}
async function readTextSafe(store, name) {
  try { return await readFile(store.filePath(name), 'utf8'); } catch { return null; }
}
async function writeTextAtomic(store, name, text, mode = null) {
  await mkdir(store.dataDir, { recursive: true });
  const target = store.filePath(name);
  const tmp = `${target}.tmp.${process.pid}.${Date.now()}`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, target);
  if (mode !== null) { try { await chmod(target, mode); } catch { /* ignore */ } }
  return target;
}
function serverFilePath(store) {
  // v10.824: also look next to the running code — with a stable S4_DATA_DIR
  // outside the checkout (install-helper), dataDir-only guesses miss
  // server.mjs and the version-check local id/size came out empty.
  const cands = [
    join(store.dataDir, 'server.mjs'),
    join(APP_ROOT, 'server.mjs'),
    join(store.dataDir, '..', 'server.mjs'),
  ];
  for (const c of cands) if (existsSync(c)) return c;
  return join(APP_ROOT, 'server.mjs');
}
async function serverFileMeta(store) {
  const p = serverFilePath(store);
  try {
    const buf = await readFile(p);
    return { path: p, size: buf.length, sha: vcContentId(buf), md5: createHash('md5').update(buf).digest('hex'), mtime: Math.floor((await stat(p)).mtimeMs / 1000) };
  } catch {
    return { path: p, size: 0, sha: sha1hex(''), md5: sha1hex(''), mtime: 0 };
  }
}

// ------------------------------------------------------------ GitHub HTTP
async function ghRequest(url, { method = 'GET', token = '', body = null, timeoutSec = 25 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1, timeoutSec) * 1000);
  try {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'scraper4-node',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await res.text().catch(() => '');
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { ok: res.status >= 200 && res.status < 300, code: res.status, json, error: '', text };
  } catch (e) {
    return { ok: false, code: 0, json: null, error: String(e?.message || e), text: '' };
  } finally {
    clearTimeout(timer);
  }
}
async function vcGetJsonAuto(url, token = '', timeoutSec = 25) {
  const r = await ghRequest(url, { token, timeoutSec });
  if (!r.ok && r.code === 401 && token !== '') {
    const retry = await ghRequest(url, { token: '', timeoutSec });
    if (retry.ok) { retry.token_rejected = true; return retry; }
  }
  r.token_rejected = false;
  return r;
}
function vcHttpError(code, fallback, hadToken) {
  if (code === 401) return 'توکن گیت‌هاب نامعتبر یا منقضی است (۴۰۱) — چون ریپو عمومی است، توکن را حذف کنید';
  if (code === 403) return hadToken
    ? 'دسترسی رد شد (۴۰۳) — توکن مجوز لازم را ندارد'
    : 'محدودیت نرخ گیت‌هاب (۴۰۳) — ساعتی ۶۰ درخواست برای هر IP؛ کمی بعد دوباره تلاش کنید';
  if (code === 404) return 'فایل، برنچ یا ریپو پیدا نشد (۴۰۴)';
  return fallback || (`خطا HTTP ${code}`);
}

// ------------------------------------------------------------ vc (version check / code update)
function vcNormalizeBranches(list) {
  const out = [];
  for (const raw of (Array.isArray(list) ? list : [list])) {
    let b = String(raw ?? '').trim();
    if (typeof raw === 'string' && raw.includes(',')) {
      for (const part of raw.split(',')) {
        const p = part.trim();
        if (p && !out.includes(p)) out.push(p);
      }
      continue;
    }
    if (!b) continue;
    const bad = b.includes('..') || b.startsWith('/') || b.endsWith('/') || b.includes('//')
      || b.length > 180 || /[\u0000-\u0020\u007f]/.test(b);
    if (bad || out.includes(b)) continue;
    out.push(b);
    if (out.length >= 20) break;
  }
  return out;
}
const VC_LEGACY_BRANCH_MAP = {
  'arena/ae9391a9-new': FIXED_UPDATE_BRANCH,
  'arena/821be8f1-new': FIXED_UPDATE_BRANCH,
  'arena/be64d982-new': FIXED_UPDATE_BRANCH,
  'arena/e868e86a-new': FIXED_UPDATE_BRANCH,
};
function vcDefaults() {
  return {
    repo: 'fazilatma/new',
    branch: FIXED_UPDATE_BRANCH,
    branches: [FIXED_UPDATE_BRANCH],
    pinned_branch: '',
    pinned_at: 0,
    pinned_max_unix: 0,
    path: 'scraper4.php',
    github_token: '',
    deploy_file: 'deploy.php',
    deploy_token: '',
    last_check: 0,
    check_on_load: false,
  };
}
async function vcLoad(store) {
  const dflt = vcDefaults();
  let c = { ...dflt };
  const raw = await store.readJsonRaw(VC_FILE).catch(() => null);
  if (isObj(raw)) c = { ...dflt, ...raw };
  c.branches = vcNormalizeBranches(c.branches).map((b) => VC_LEGACY_BRANCH_MAP[b] || b);
  c.branches = [...new Set(c.branches)];
  if (!c.branches.length) c.branches = [FIXED_UPDATE_BRANCH];
  if (VC_LEGACY_BRANCH_MAP[c.branch]) c.branch = VC_LEGACY_BRANCH_MAP[c.branch];
  if (!c.path) c.path = 'scraper4.php';
  if (!c.branches.includes(c.branch)) c.branch = c.branches[0];
  if (c.pinned_branch && !vcIsAllowedUpdateBranch(c.pinned_branch, c.branches)) {
    c.pinned_branch = ''; c.pinned_at = 0; c.pinned_max_unix = 0;
  }
  c.pinned_at = toInt(c.pinned_at); c.pinned_max_unix = toInt(c.pinned_max_unix);
  c.last_check = toInt(c.last_check);
  c.check_on_load = truthy(c.check_on_load);
  return c;
}
async function vcSave(store, cfg) {
  try {
    await writeTextAtomic(store, VC_FILE, JSON.stringify(cfg, null, 4) + '\n', 0o600);
    return true;
  } catch { return false; }
}
function vcIsAllowedUpdateBranch(branch, allowed) {
  const b = String(branch ?? '').trim();
  if (b === '') return false;
  if (b === FIXED_UPDATE_BRANCH) return true;
  return (allowed || []).includes(b);
}
async function vcProbeBranches(cfg) {
  const rows = [];
  const errors = [];
  let tokenRejected = false;
  const repo = String(cfg.repo || '');
  const path = String(cfg.path || '');
  for (const branch of vcNormalizeBranches(cfg.branches)) {
    const [commits, contents] = await Promise.all([
      vcGetJsonAuto(`https://api.github.com/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}&per_page=1`, cfg.github_token || '', 25),
      vcGetJsonAuto(`https://api.github.com/repos/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`, cfg.github_token || '', 25),
    ]);
    if (commits.token_rejected || contents.token_rejected) tokenRejected = true;
    const first = Array.isArray(commits.json) ? commits.json[0] : null;
    const date = first?.commit?.committer?.date || first?.commit?.author?.date || '';
    const unix = date ? Math.floor(Date.parse(date) / 1000) || 0 : 0;
    if (!commits.ok && !contents.ok) {
      errors.push({ branch, error: vcHttpError(commits.code || contents.code, commits.error || contents.error || '', !!cfg.github_token) });
      continue;
    }
    rows.push({
      branch,
      timestamp: date,
      unix,
      commit_sha: String(first?.sha || ''),
      sha: String(contents.json?.sha || ''),
      size: toInt(contents.json?.size),
      download_url: String(contents.json?.download_url || ''),
    });
  }
  rows.sort((a, b) => b.unix - a.unix);
  return { rows, errors, tokenRejected };
}
function vcPickTargetBranch(cfg, rows) {
  if (!rows || !rows.length) return null;
  const pinned = String(cfg.pinned_branch || '');
  if (pinned) {
    const row = rows.find((r) => r.branch === pinned);
    const baseline = Math.max(toInt(cfg.pinned_at), toInt(cfg.pinned_max_unix));
    if (row && row.unix <= baseline) return row;
  }
  return rows[0];
}
async function vcPublicSettings(store, cfg) {
  const meta = await serverFileMeta(store);
  const out = { ...cfg };
  out.github_token = '';
  out.deploy_token = '';
  out.has_gh_token = String(cfg.github_token || '') !== '';
  out.has_dep_token = String(cfg.deploy_token || '') !== '';
  out.deploy_present = existsSync(join(APP_ROOT, basename(String(cfg.deploy_file || 'deploy.php'))));
  out.self_name = basename(meta.path);
  out.local_id = meta.sha.slice(0, 8);
  out.local_size = meta.size;
  return out;
}
async function vcDeployTokenOk(store, given) {
  const cfg = await vcLoad(store);
  const expected = String(cfg.deploy_token || '').trim();
  const g = String(given || '').trim();
  return expected !== '' && g !== '' && g === expected;
}

// ------------------------------------------------------------ backup
function backupDataFiles() {
  return [
    'profiles.json', 'connections.json', 'sync_state.json', 'extract_queue.json',
    'bsl_queue.json', 'woo_queue.json', 'category_learning.json', 'bsl_cat_names.json',
    'remote_map.json', 'autoreply_rules.json', 'autoreply_state.json', 'autoreply_log.json',
    'digest_state.json', 'cron_last_run.json', 'last_notification_check.json',
    'ai_providers.json', 'ai_votes.json', 'ai_key_state.json', 'category_attempts.json',
    'auto_jobs.json', 'procurement_center.json',
    'cat_tried.json',
  ];
}
function backupSystemFiles() { return ['.versioncheck.json', '.backup-config.json', '.backup-log.json']; }
function backupIsSecretFile(name) { return name === '.versioncheck.json' || name === '.backup-config.json'; }
async function backupCodeFiles(store) {
  const out = [];
  let names = [];
  try { names = await readdir(store.dataDir); } catch { names = []; }
  const dataFiles = new Set(backupDataFiles());
  for (const f of names.sort()) {
    if (f.startsWith('.')) continue;
    if (/\.(log|lock)$/i.test(f)) continue;
    if (dataFiles.has(f)) continue;
    try {
      const st = await stat(join(store.dataDir, f));
      if (!st.isFile() || st.size > 8 * 1024 * 1024) continue;
    } catch { continue; }
    out.push(f);
  }
  return out;
}
const BACKUP_SECTION_MAP = {
  profiles: {
    title: '👤 پروفایل‌ها',
    desc: 'سایت‌های تعریف‌شده، سلکتورها و محصولاتِ استخراج‌شده',
    subs: {
      profiles_cfg: { title: 'تنظیماتِ پروفایل‌ها', desc: 'آدرس، سلکتورها، گزینه‌های استخراج و ارسال — بدون محصولات', file: 'profiles.json', slice: 'omit', keys: ['products', 'productsOrder'] },
      profiles_products: { title: 'محصولاتِ پروفایل‌ها', desc: 'محصولاتِ استخراج‌شدهٔ هر پروفایل (حجیم‌ترین بخش)', file: 'profiles.json', slice: 'only', keys: ['products', 'productsOrder'] },
    },
  },
  ai: {
    title: '🤖 هوش مصنوعی',
    desc: 'ارائه‌دهنده‌ها، کلیدهای API، مدل‌ها و پایگاه رأی',
    subs: {
      ai_providers: { title: 'ارائه‌دهنده‌ها، کلیدها و مدل‌ها', desc: 'همهٔ سرویس‌های هوش مصنوعی با کلیدهای API و فهرستِ مدل‌ها', files: ['ai_providers.json'] },
      ai_votes: { title: 'مدل‌های کاندید، مدل مستر و پایگاه رأی', desc: 'اینکه کدام مدل در آزمون‌ها بهتر جواب داده است', files: ['ai_votes.json'] },
      ai_keystate: { title: 'وضعیتِ سلامتِ کلیدها', desc: 'کدام کلید ریت‌لیمیت یا بی‌اعتبار شده — معمولاً لازم نیست منتقل شود', files: ['ai_key_state.json'] },
    },
  },
  connections: {
    title: '🔌 اتصالِ فروشگاه‌ها',
    desc: 'ووکامرس و باسلام، دفترچهٔ شناسه‌ها و وضعیتِ همگام‌سازی',
    subs: {
      conn_main: { title: 'تنظیماتِ اتصال (ووکامرس و باسلام)', desc: 'آدرس فروشگاه، کلیدها، توکن، وزن و انبار پیش‌فرض', files: ['connections.json'] },
      conn_remote_map: { title: 'دفترچهٔ «محصول ↔ شناسهٔ مقصد»', desc: 'بدونِ این، محصولاتِ ارسال‌شده دوباره تکراری ساخته می‌شوند', files: ['remote_map.json'] },
      conn_sync: { title: 'وضعیتِ همگام‌سازی', desc: 'آخرین وضعیتِ ارسال و به‌روزرسانیِ هر پروفایل', files: ['sync_state.json'] },
    },
  },
  category: {
    title: '🗂 دسته‌بندی',
    desc: 'حافظهٔ یادگیری، تلاش‌های انجام‌شده و نامِ دسته‌های باسلام',
    subs: {
      cat_learning: { title: 'حافظهٔ یادگیریِ دسته‌بندی', desc: 'نگاشتِ «کلمه ⇒ دسته» که با هر اصلاحِ موفق پر می‌شود', files: ['category_learning.json'] },
      cat_attempts: { title: 'حافظهٔ دسته‌های امتحان‌شده', desc: 'برای هر محصول چه دسته‌ای قبلاً امتحان و رد شده است', files: ['category_attempts.json', 'cat_tried.json'] },
      cat_names: { title: 'کشِ نامِ دسته‌های باسلام', desc: 'فقط یک کش است؛ اگر نباشد دوباره از باسلام گرفته می‌شود', files: ['bsl_cat_names.json'] },
    },
  },
  queues: {
    title: '📋 صف‌های کار',
    desc: 'کارهای در انتظارِ استخراج و ارسال',
    subs: {
      q_extract: { title: 'صفِ استخراج', desc: 'پروفایل‌های در نوبتِ استخراجِ بک‌اند', files: ['extract_queue.json'] },
      q_bsl: { title: 'صفِ ارسال به باسلام', desc: 'محصولاتِ در نوبتِ ارسال به باسلام', files: ['bsl_queue.json'] },
      q_woo: { title: 'صفِ ارسال به ووکامرس', desc: 'محصولاتِ در نوبتِ ارسال به ووکامرس', files: ['woo_queue.json'] },
    },
  },
  autoreply: {
    title: '💬 پاسخِ خودکار',
    desc: 'قواعد، وضعیت و گزارشِ پاسخ‌گوییِ خودکار به مشتری',
    subs: {
      ar_rules: { title: 'قواعدِ پاسخِ خودکار', desc: 'همان چیزی که واقعاً باید منتقل شود', files: ['autoreply_rules.json'] },
      ar_state: { title: 'وضعیتِ پاسخِ خودکار', desc: 'به کدام پیام قبلاً پاسخ داده شده', files: ['autoreply_state.json'] },
      ar_log: { title: 'گزارشِ پاسخِ خودکار', desc: 'تاریخچه — برای انتقال معمولاً لازم نیست', files: ['autoreply_log.json'] },
    },
  },
  system: {
    title: '⚙️ تنظیماتِ سیستمی',
    desc: 'به‌روزرسانی، مخزنِ گیت‌هاب، توکن‌ها و زمان‌بندیِ بکاپ',
    subs: {
      sys_update: { title: 'به‌روزرسانی و مخزنِ گیت‌هاب', desc: '⚠️ شاملِ توکنِ گیت‌هاب و توکنِ deploy — پیش‌فرض خاموش', files: ['.versioncheck.json'], secret: true, off: true },
      sys_backupcfg: { title: 'زمان‌بندی و مقصدِ بکاپِ خودکار', desc: '⚠️ شاملِ توکنِ مخزنِ بکاپ و دورهٔ اجرا — پیش‌فرض خاموش', files: ['.backup-config.json'], secret: true, off: true },
      sys_backuplog: { title: 'گزارشِ بکاپ‌ها', desc: 'تاریخچهٔ اجرا — برای انتقال معمولاً لازم نیست', files: ['.backup-log.json'], off: true },
    },
  },
  automation: {
    title: '⏱ اتوماسیون و کران',
    desc: 'کارهای زمان‌بندی‌شده و نشانه‌های زمانیِ اجرا',
    subs: {
      auto_jobs: { title: 'کارهای زمان‌بندی‌شده', desc: 'تعریفِ کارهای خودکارِ ایجنتی', files: ['auto_jobs.json'] },
      procurement: { title: 'مرکز تأمین سفارش', desc: 'سیاست‌ها، تطبیق‌ها و شناسه‌های خرید منبع؛ ممکن است شامل نشانی گیرنده باشد', files: ['procurement_center.json'] },
      auto_stamp: { title: 'نشانه‌های زمانیِ اجرا', desc: 'آخرین اجرای کران، آخرین بررسیِ اعلان و خلاصهٔ روزانه', files: ['cron_last_run.json', 'last_notification_check.json', 'digest_state.json'] },
    },
  },
};
function backupSubDef(sid) {
  for (const sec of Object.values(BACKUP_SECTION_MAP)) {
    if (sec.subs && Object.prototype.hasOwnProperty.call(sec.subs, sid)) return sec.subs[sid];
  }
  return null;
}
function backupAllSubIds() {
  const out = [];
  for (const sec of Object.values(BACKUP_SECTION_MAP)) for (const sid of Object.keys(sec.subs || {})) out.push(sid);
  return out;
}
function backupDefaultSubIds() {
  const out = [];
  for (const sec of Object.values(BACKUP_SECTION_MAP)) {
    for (const [sid, sub] of Object.entries(sec.subs || {})) if (!sub.off) out.push(sid);
  }
  return out;
}
function backupExpandSections(sel) {
  const clean = (Array.isArray(sel) ? sel : []).map((v) => String(v ?? '').trim()).filter(Boolean);
  if (!clean.length) return backupDefaultSubIds();
  const out = [];
  for (const id of clean) {
    if (Object.prototype.hasOwnProperty.call(BACKUP_SECTION_MAP, id)) {
      for (const sid of Object.keys(BACKUP_SECTION_MAP[id].subs || {})) out.push(sid);
      continue;
    }
    if (backupSubDef(id)) out.push(id);
  }
  return [...new Set(out)];
}
function backupSliceEntries(data, mode, keys) {
  if (!isObj(data) && !Array.isArray(data)) return data;
  const out = {};
  for (const [k, entry] of Object.entries(data)) {
    if (!isObj(entry)) { if (mode === 'omit') out[k] = entry; continue; }
    const row = {};
    for (const [ek, ev] of Object.entries(entry)) {
      const hit = keys.includes(String(ek));
      if ((mode === 'only' && hit) || (mode === 'omit' && !hit)) row[ek] = ev;
    }
    if (mode === 'omit') { out[k] = row; continue; }
    for (const rv of Object.values(row)) {
      if (rv !== null && rv !== undefined && rv !== '' && !(Array.isArray(rv) && rv.length === 0)) { out[k] = row; break; }
    }
  }
  return out;
}
function backupFilterFileContent(file, content, subs) {
  let whole = false;
  const slices = [];
  for (const sid of subs) {
    const d = backupSubDef(sid);
    if (!d) continue;
    if (Array.isArray(d.files) && d.files.includes(file)) { whole = true; continue; }
    if (d.file === file) slices.push(d);
  }
  if (whole) return content;
  if (!slices.length) return null;
  let data;
  try { data = JSON.parse(content); } catch { return content; }
  if (data === null || typeof data !== 'object') return content;
  const modes = slices.map((d) => String(d.slice || ''));
  if (modes.includes('only') && modes.includes('omit')) return content;
  const d = slices[0];
  const sliced = backupSliceEntries(data, String(d.slice || 'omit'), (d.keys || []).map(String));
  return JSON.stringify(sliced);
}
function backupStripImageData(content) {
  return String(content).replace(/data:image\/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, '');
}
async function backupCfg(store) {
  const disk = (await store.readJsonRaw(BACKUP_CFG_FILE).catch(() => null)) || {};
  const vc = await vcLoad(store);
  const own = !!disk.own_repo;
  let repo = own ? String(disk.repo || '') : String(vc.repo || '');
  let token = own ? String(disk.token || '') : String(vc.github_token || '');
  let branch = own ? String(disk.branch || '') : String(vc.branch || '');
  if (own) {
    if (!repo) repo = String(vc.repo || '');
    if (!token) token = String(vc.github_token || '');
    if (!branch) branch = String(vc.branch || 'main');
  }
  if (!branch) branch = 'main';
  return {
    own_repo: own,
    from_installer: !!disk.from_installer,
    repo, branch, token,
    path: String(disk.path ?? 'backups').replace(/^\/+/, '').replace(/\/+$/, ''),
    include_data: disk.include_data === undefined ? true : !!disk.include_data,
    include_code: !!disk.include_code,
    auto: !!disk.auto,
    auto_every_h: Math.max(1, toInt(disk.auto_every_h, 24) || 24),
    keep: Math.max(1, toInt(disk.keep, 20) || 20),
    last_run: toInt(disk.last_run),
  };
}
async function backupSaveCfgDisk(store, diskCfg) {
  try {
    await writeTextAtomic(store, BACKUP_CFG_FILE, JSON.stringify(diskCfg, null, 4) + '\n', 0o600);
    return true;
  } catch { return false; }
}
async function backupLogRead(store) {
  const d = await store.readJsonRaw(BACKUP_LOG_FILE).catch(() => null);
  if (Array.isArray(d)) return d;
  if (isObj(d) && Array.isArray(d.log)) return d.log;
  return [];
}
async function backupLog(store, row) {
  const log = await backupLogRead(store);
  log.push({ ...row, at: nowSec(), at_h: tehranFmt(nowSec()) });
  while (log.length > 50) log.shift();
  try { await writeTextAtomic(store, BACKUP_LOG_FILE, JSON.stringify(log)); } catch { /* ignore */ }
}
async function backupFileList(store, cfg, subs = []) {
  const list = [];
  if (cfg.include_data) list.push(...backupDataFiles());
  if (cfg.include_code) list.push(...await backupCodeFiles(store));
  const sys = new Set(backupSystemFiles());
  for (const sid of subs) {
    const d = backupSubDef(String(sid));
    if (!d) continue;
    for (const f of (d.files || [])) if (sys.has(f)) list.push(f);
  }
  return [...new Set(list)];
}
async function backupBuildBundle(store, cfg, { stripImages = false, subs = [] } = {}) {
  const files = await backupFileList(store, cfg, subs);
  const bundle = {
    app: 'scraper', version: LEGACY_VERSION,
    created_at: nowSec(), created_at_h: tehranFmt(nowSec()),
    host: 'node', files: {},
  };
  let bytes = 0;
  for (const f of files) {
    let c;
    try { c = await readFile(store.filePath(f), 'utf8'); } catch { continue; }
    if (stripImages) {
      const stripped = backupStripImageData(c);
      if (stripped !== c) { c = stripped; bundle.stripped_images = true; }
    }
    const size = Buffer.byteLength(c, 'utf8');
    bytes += size;
    bundle.files[f] = { size, b64: Buffer.from(c, 'utf8').toString('base64') };
  }
  bundle.total_files = Object.keys(bundle.files).length;
  bundle.total_bytes = bytes;
  return bundle;
}
function backupApplySections(bundle, sel) {
  const subs = backupExpandSections(sel);
  const all = backupAllSubIds();
  const cmp = [...subs].sort();
  const allSorted = [...all].sort();
  if (JSON.stringify(cmp) === JSON.stringify(allSorted)) return bundle;
  const files = {};
  let bytes = 0;
  for (const [name, meta] of Object.entries(bundle.files || {})) {
    const raw = Buffer.from(String(meta?.b64 || ''), 'base64').toString('utf8');
    const f = backupFilterFileContent(String(name), raw, subs);
    if (f === null) continue;
    const size = Buffer.byteLength(f, 'utf8');
    bytes += size;
    files[name] = { size, b64: Buffer.from(f, 'utf8').toString('base64') };
  }
  bundle.files = files;
  bundle.total_files = Object.keys(files).length;
  bundle.total_bytes = bytes;
  bundle.sections = subs;
  return bundle;
}
async function backupWriteLocal(store, bundle, keep = 20) {
  const dir = store.filePath(BACKUP_DIR);
  await mkdir(dir, { recursive: true });
  const name = `backup_${tehranFmt(nowSec(), 'Ymd_His')}.json`;
  await writeFile(join(dir, name), JSON.stringify(bundle), 'utf8');
  let all = [];
  try { all = (await readdir(dir)).filter((f) => /^backup_.*\.json$/.test(f)).sort(); } catch { all = []; }
  const k = Math.max(1, toInt(keep, 20) || 20);
  while (all.length > k) {
    const old = all.shift();
    try { await unlink(join(dir, old)); } catch { /* ignore */ }
  }
  return name;
}
function ghContentsUrl(repo, path, ref = '') {
  const p = String(path || '').split('/').map((s) => encodeURIComponent(s)).join('/');
  const apiBase = String(process.env.S4_GITHUB_API_BASE || 'https://api.github.com').replace(/\/+$/, '');
  const base = `${apiBase}/repos/${repo}/contents/${p}`;
  return ref ? `${base}?ref=${encodeURIComponent(ref)}` : base;
}
async function backupPushGithub(cfg, bundle, name) {
  if (!cfg.token || !cfg.repo) return { ok: false, error: 'توکن یا مخزن تنظیم نشده' };
  const path = (cfg.path ? `${cfg.path}/` : '') + name;
  const url = ghContentsUrl(cfg.repo, path);
  const cur = await ghRequest(`${url}?ref=${encodeURIComponent(cfg.branch)}`, { token: cfg.token });
  const body = {
    message: `backup ${bundle.created_at_h} (v${LEGACY_VERSION})`,
    content: Buffer.from(JSON.stringify(bundle), 'utf8').toString('base64'),
    branch: cfg.branch,
  };
  if (cur.json && cur.json.sha) body.sha = cur.json.sha;
  const r = await ghRequest(url, { method: 'PUT', token: cfg.token, body });
  if (!r.ok) {
    const msg = String(r.json?.message || r.error || (`HTTP ${r.code}`));
    return { ok: false, error: msg, code: r.code };
  }
  return { ok: true, path, html_url: String(r.json?.content?.html_url || '') };
}
async function backupRun(store, cfgIn = null) {
  const cfg = cfgIn || await backupCfg(store);
  const bundle = await backupBuildBundle(store, cfg);
  if (!Object.keys(bundle.files).length) {
    const res = { ok: false, error: 'هیچ فایلی برای بکاپ انتخاب نشده' };
    await backupLog(store, res);
    return res;
  }
  const local = await backupWriteLocal(store, bundle, cfg.keep);
  const res = { ok: true, local, files: bundle.total_files, bytes: bundle.total_bytes };
  if (cfg.token !== '' && cfg.repo !== '') {
    const gh = await backupPushGithub(cfg, bundle, local);
    res.github = gh.ok ? 'ok' : (`failed: ${gh.error || '?'}`);
    if (gh.html_url) res.url = gh.html_url;
    if (!gh.ok) res.ok = false;
  } else {
    res.github = 'skipped';
  }
  const disk = (await store.readJsonRaw(BACKUP_CFG_FILE).catch(() => null)) || {};
  disk.last_run = nowSec();
  await backupSaveCfgDisk(store, disk).catch(() => {});
  await backupLog(store, res);
  return res;
}
// ------------------------------------------------------------ periodic branch sync (v10.795)
// Two self-throttled jobs driven by the server scheduler tick
// (server.mjs extractTick) and force-runnable via ?branch_sync_run=1:
//  (a) profiles-seed.json refresh — latest profile CONFIGS (never
//      products, never secrets) PUT to the code branch every 6h
//      when changed, so a wiped store self-heals with current
//      settings (v10.794 seed bootstrap reads exactly this file).
//  (b) full backup bundle push per backupCfg.auto/auto_every_h
//      (existing backupRun machinery, backups/ path on cfg.branch).
// Both no-op safely when no GitHub token/repo is configured.

const BRANCH_SEED_INTERVAL_SEC = 6 * 3600;
const BRANCH_SEED_PATH = 'scraper4-node/profiles-seed.json';
let branchSyncRunning = false;

function gitBlobSha1(content) {
  const buf = Buffer.from(String(content ?? ''), 'utf8');
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

/**
 * Branch the seed belongs on = the branch the app deploys from.
 * vc.pinned_branch wins; an explicitly configured vc.branch is
 * respected; the factory-default legacy FIXED_UPDATE_BRANCH falls
 * back to CODE_UPDATE_BRANCH_DEFAULT (the current code branch).
 */
function seedBranchOf(vc, cfg) {
  const pinned = String(vc?.pinned_branch || '').trim();
  if (pinned) return pinned;
  const b = String(vc?.branch || '').trim();
  if (b && b !== FIXED_UPDATE_BRANCH) return b;
  return String(CODE_UPDATE_BRANCH_DEFAULT || b || cfg?.branch || '');
}

function seedProfileClean(prof) {
  const clean = { ...prof };
  delete clean.products;
  delete clean.productsOrder;
  for (const kk of Object.keys(clean)) {
    if (kk.startsWith('_extract')) { delete clean[kk]; continue; }
    if (['updatedAt', 'updated_at', 'settingsUpdatedAt', 'settings_updated_at', 'lastUpdate', 'last_update'].includes(kk)) delete clean[kk];
  }
  clean.products = [];
  clean.productsOrder = [];
  return clean;
}

async function seedRefreshPush(store, { repo, token, branch }) {
  const profiles = await store.loadProfiles().catch(() => ({}));
  const seed = {};
  for (const [k, prof] of Object.entries(isObj(profiles) ? profiles : {})) {
    if (!isObj(prof)) continue;
    seed[k] = seedProfileClean(prof);
  }
  const count = Object.keys(seed).length;
  if (!count) return { ok: true, skipped: 'no_profiles' };
  const content = JSON.stringify(seed, null, 1) + '\n';
  const sha = gitBlobSha1(content);
  const url = ghContentsUrl(repo, BRANCH_SEED_PATH);
  const cur = await ghRequest(`${url}?ref=${encodeURIComponent(branch || 'main')}`, { token });
  if (cur.json && cur.json.sha === sha) {
    return { ok: true, skipped: 'unchanged', sha, profiles: count };
  }
  const body = {
    message: `auto-seed: refresh profiles-seed.json (${count} profiles, ${tehranFmt(nowSec(), 'Ymd_His')})`,
    content: Buffer.from(content, 'utf8').toString('base64'),
  };
  if (branch) body.branch = branch;
  if (cur.json && cur.json.sha) body.sha = cur.json.sha;
  const r = await ghRequest(url, { method: 'PUT', token, body });
  if (!r.ok) {
    return { ok: false, error: String(r.json?.message || r.error || `HTTP ${r.code}`), sha };
  }
  return {
    ok: true, pushed: true, sha: String(r.json?.content?.sha || sha),
    profiles: count, html_url: String(r.json?.content?.html_url || ''),
  };
}

export async function branchSyncTick(store, { force = false } = {}) {
  if (branchSyncRunning) return { ok: true, skipped: 'already_running' };
  branchSyncRunning = true;
  try {
    const cfg = await backupCfg(store);
    const vc = await vcLoad(store).catch(() => ({}));
    const repo = String(vc.repo || cfg.repo || '');
    const token = String(vc.github_token || cfg.token || '');
    const codeBranch = seedBranchOf(vc, cfg);
    const now = nowSec();
    const out = { ok: true, at: now, force: Boolean(force) };
    const disk = (await store.readJsonRaw(BACKUP_CFG_FILE).catch(() => null)) || {};
    // (a) seed refresh — every 6h when changed (or forced)
    const seedLast = toInt(disk.seed_last_at);
    if (!repo || !token) {
      out.seed = { skipped: 'no_github_config' };
    } else if (!force && seedLast && now - seedLast < BRANCH_SEED_INTERVAL_SEC) {
      out.seed = { skipped: 'not_due', next_at: seedLast + BRANCH_SEED_INTERVAL_SEC };
    } else {
      out.seed = await seedRefreshPush(store, { repo, token, branch: codeBranch })
        .catch((e) => ({ ok: false, error: String(e?.message || e) }));
      if (out.seed && out.seed.ok !== false) {
        const fresh = (await store.readJsonRaw(BACKUP_CFG_FILE).catch(() => null)) || {};
        fresh.seed_last_at = now;
        if (out.seed.sha) fresh.seed_sha = String(out.seed.sha);
        await backupSaveCfgDisk(store, fresh).catch(() => {});
        await backupLog(store, { branch_seed: out.seed }).catch(() => {});
      }
    }
    // (b) full bundle backup — per backupCfg.auto / auto_every_h (or forced)
    const everySec = Math.max(1, toInt(cfg.auto_every_h, 24) || 24) * 3600;
    const lastRun = toInt(cfg.last_run);
    if (!force && !cfg.auto) {
      out.backup = { skipped: 'auto_disabled' };
    } else if (!force && lastRun && now - lastRun < everySec) {
      out.backup = { skipped: 'not_due', next_at: lastRun + everySec };
    } else {
      out.backup = await backupRun(store, cfg).catch((e) => ({ ok: false, error: String(e?.message || e) }));
    }
    out.ok = out.seed?.ok !== false && out.backup?.ok !== false;
    return out;
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  } finally {
    branchSyncRunning = false;
  }
}

async function backupMergeSlice(store, name, sliceJson) {
  let slice;
  try { slice = JSON.parse(sliceJson); } catch { return sliceJson; }
  if (slice === null || typeof slice !== 'object') return sliceJson;
  let cur = {};
  try {
    const t = await readFile(store.filePath(name), 'utf8');
    const parsed = JSON.parse(t);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) cur = parsed;
  } catch { cur = {}; }
  for (const [k, row] of Object.entries(slice)) {
    if (!isObj(row) || !isObj(cur[k])) { cur[k] = row; continue; }
    for (const [ck, cv] of Object.entries(row)) cur[k][ck] = cv;
  }
  return JSON.stringify(cur);
}
async function backupRestoreBundle(store, bundle, only = [], sections = []) {
  const subs = (sections && sections.length) ? backupExpandSections(sections) : [];
  const done = [];
  const skipped = [];
  const merged = [];
  const restoreErrors = [];
  let profileCount = 0;
  let profileTombstonesCleared = 0;
  for (const [name, meta] of Object.entries(bundle?.files || {})) {
    const safe = basename(String(name));
    if (safe === '' || safe !== String(name)) { skipped.push(name); continue; }
    if (only && only.length && !only.includes(safe)) continue;
    if (!subs.length && backupSystemFiles().includes(safe)) { skipped.push(safe); continue; }
    let text = Buffer.from(String(meta?.b64 || ''), 'base64').toString('utf8');
    if (subs.length) {
      const cut = backupFilterFileContent(safe, text, subs);
      if (cut === null) continue;
      if (cut !== text) {
        text = await backupMergeSlice(store, safe, cut);
        merged.push(safe);
      } else {
        text = cut;
      }
    }
    const dst = store.filePath(safe);
    try {
      if (existsSync(dst)) await copyFile(dst, `${dst}.before-restore`);
    } catch { /* ignore */ }
    if (safe === 'profiles.json') {
      let decoded;
      try { decoded = JSON.parse(text); } catch { decoded = null; }
      if (!isObj(decoded)) {
        skipped.push(safe);
        restoreErrors.push('profiles.json در بسته JSON معتبر نیست');
        continue;
      }
      const wr = await store.writeJson('profiles.json', decoded).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      if (wr && wr.ok !== false) {
        await store.refreshProfileSummaryCache(store.normalizeProfilesMap(decoded)).catch(() => {});
        profileCount = Object.keys(decoded).length;
        profileTombstonesCleared = 0;
        done.push(safe);
      } else {
        skipped.push(safe);
        restoreErrors.push('نوشتن امن profiles.json ناموفق بود');
      }
      continue;
    }
    try {
      await writeTextAtomic(store, safe, text);
      if (backupIsSecretFile(safe)) { try { await chmod(dst, 0o600); } catch { /* ignore */ } }
      done.push(safe);
    } catch {
      skipped.push(safe);
    }
  }
  const res = { ok: done.length > 0, restored: done, skipped };
  if (subs.length) res.sections = subs;
  if (merged.length) res.merged = [...new Set(merged)];
  if (done.includes('profiles.json')) {
    res.profile_count = profileCount;
    res.profile_tombstones_cleared = profileTombstonesCleared;
  }
  if (restoreErrors.length) res.errors = restoreErrors;
  return res;
}
async function backupSubStat(store, sid) {
  const d = backupSubDef(sid);
  if (!d) return { exists: false, bytes: 0, count: 0 };
  const files = d.file ? [d.file] : (d.files || []);
  let bytes = 0;
  let count = 0;
  let exists = false;
  for (const f of files) {
    let raw;
    try { raw = await readFile(store.filePath(f), 'utf8'); } catch { continue; }
    exists = true;
    if (f === 'profiles.json' && d.slice) {
      raw = backupFilterFileContent(f, raw, [sid]) || '';
    }
    bytes += Buffer.byteLength(raw, 'utf8');
    try {
      const j = JSON.parse(raw);
      if (j && typeof j === 'object') {
        if (sid === 'profiles_products') {
          for (const e of Object.values(j)) count += isObj(e) ? ((e.products && typeof e.products === 'object') ? Object.keys(e.products).length : 0) : 0;
        } else {
          count += Object.keys(j).length;
        }
      }
    } catch { /* ignore */ }
  }
  return { exists, bytes, count };
}
function backupInspectBundle(bundle) {
  const have = {};
  for (const [n, m] of Object.entries(bundle?.files || {})) have[basename(String(n))] = toInt(m?.size);
  const out = [];
  for (const [secId, sec] of Object.entries(BACKUP_SECTION_MAP)) {
    const subs = [];
    for (const [sid, sub] of Object.entries(sec.subs || {})) {
      const files = sub.file ? [sub.file] : (sub.files || []);
      let bytes = 0;
      let inBundle = false;
      let count = 0;
      for (const f of files) {
        if (!Object.prototype.hasOwnProperty.call(have, f)) continue;
        let raw = Buffer.from(String(bundle.files[f]?.b64 || ''), 'base64').toString('utf8');
        if (sub.slice) {
          const cut = backupFilterFileContent(f, raw, [sid]);
          raw = cut === null ? '' : cut;
        }
        bytes += Buffer.byteLength(raw, 'utf8');
        let j = null;
        try { j = JSON.parse(raw); } catch { j = null; }
        if (j && typeof j === 'object') {
          if (sid === 'profiles_products') {
            for (const e of Object.values(j)) count += isObj(e) ? ((e.products && typeof e.products === 'object') ? Object.keys(e.products).length : 0) : 0;
          } else {
            count += Object.keys(j).length;
          }
        }
        inBundle = !(sub.slice && (raw === '' || raw === '{}' || raw === '[]'));
      }
      subs.push({
        id: sid, title: String(sub.title), desc: String(sub.desc ?? ''),
        secret: !!sub.secret, off: !!sub.off,
        exists: inBundle, bytes, count,
      });
    }
    out.push({ id: secId, title: String(sec.title), desc: String(sec.desc ?? ''), subs });
  }
  return {
    ok: true, sections: out,
    created_at_h: String(bundle?.created_at_h || ''),
    version: String(bundle?.version || ''),
    kind: String(bundle?.kind || ''),
    total_files: Object.keys(have).length,
  };
}
function backupSettingsGithubConfig(cfg) {
  const repo = String(cfg?.repo || '').trim();
  const branch = String(cfg?.branch || '').trim();
  const path = String(cfg?.path || '').replace(/^\/+|\/+$/g, '');
  const token = String(cfg?.token || '').trim();
  if (token === '') return { ok: false, error: 'توکن گیت‌هاب تنظیم نشده است' };
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(repo)) {
    return { ok: false, error: 'مخزن گیت‌هاب باید به شکل owner/repository باشد' };
  }
  if (branch === '' || branch.length > 180 || /[\u0000-\u0020\u007f]|\.\.|^\/|\/$|\/\//.test(branch)) {
    return { ok: false, error: 'برنچ گیت‌هاب معتبر نیست' };
  }
  if (path !== '' && /(?:^|\/)\.{1,2}(?:\/|$)|[\u0000-\u001f\u007f]/.test(path)) {
    return { ok: false, error: 'مسیر بکاپ گیت‌هاب معتبر نیست' };
  }
  return { ok: true, repo, branch, path, token };
}
function backupSettingsGithubPublicConfig(cfg) {
  const check = backupSettingsGithubConfig(cfg);
  return {
    repo: String(cfg?.repo || ''), branch: String(cfg?.branch || ''),
    path: String(cfg?.path || '').replace(/^\/+|\/+$/g, ''),
    file: 'settings_latest.json',
    has_token: String(cfg?.token || '').trim() !== '',
    from_installer: !!cfg?.from_installer,
    valid: !!check.ok,
  };
}
function backupSettingsGithubNameAllowed(name) {
  return /^settings_(?:latest|[0-9]{8}_[0-9]{6})\.json$/.test(String(name || ''));
}
async function backupSettingsGithubLastLog(store) {
  const log = await backupLogRead(store);
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i] && (log[i].github !== undefined || log[i].restore !== undefined || log[i].local !== undefined)) return log[i];
  }
  return log.length ? log[log.length - 1] : null;
}
function sghNormalizeSections(list) {
  const out = [];
  for (const s of (Array.isArray(list) ? list : [])) {
    const v = String(s ?? '').trim();
    if (v === '' || v.length > 120 || !/^[A-Za-z0-9_.-]+$/.test(v)) continue;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}
function sghPublicJob(job) {
  return {
    id: String(job?.id || ''), kind: String(job?.kind || ''),
    name: String(job?.name || ''), status: String(job?.status || 'queued'),
    sections: Array.isArray(job?.sections) ? [...job.sections] : [],
    attempts: toInt(job?.attempts), progress: toInt(job?.progress),
    stage: String(job?.stage || ''), last_error: String(job?.last_error || ''),
    next_attempt_at: toInt(job?.next_attempt_at), created_at: toInt(job?.created_at),
    updated_at: toInt(job?.updated_at), finished_at: toInt(job?.finished_at),
    result: isObj(job?.result) ? job.result : {},
  };
}
async function sghMutate(store, fn) {
  return store.withLock(SGH_QUEUE_FILE, async () => {
    let state = await store.readJsonRaw(SGH_QUEUE_FILE).catch(() => null);
    if (!isObj(state) || !isObj(state.jobs)) state = { jobs: {} };
    const r = await fn(state);
    await store.writeJson(SGH_QUEUE_FILE, state).catch(() => {});
    return r;
  });
}
function sghNewId() {
  return Date.now().toString(36) + randomBytes(6).toString('hex');
}
async function sghEnqueue(store, kind, name, sections = []) {
  if (!['list', 'push', 'restore'].includes(kind)) return { ok: false, error: 'نوع کار GitHub معتبر نیست' };
  let nm = basename(String(name || ''));
  if (kind === 'list') { nm = 'settings_list'; sections = []; }
  else if (kind === 'restore' && !backupSettingsGithubNameAllowed(nm)) {
    return { ok: false, error: 'نام فایل تنظیمات گیت‌هاب معتبر نیست' };
  }
  const secs = sghNormalizeSections(sections);
  const now = nowSec();
  return sghMutate(store, async (state) => {
    for (const job of Object.values(state.jobs)) {
      if (job.kind !== kind || job.name !== nm) continue;
      if ((job.sections || []).join(',') !== secs.join(',')) continue;
      if (!['queued', 'retrying', 'running'].includes(job.status)) continue;
      return { ok: true, queued: true, duplicate: true, job_id: String(job.id), job: sghPublicJob(job) };
    }
    const id = sghNewId();
    state.jobs[id] = {
      id, kind, name: nm, sections: secs,
      status: 'queued', attempts: 0, progress: 0, stage: 'در صف کران',
      last_error: '', next_attempt_at: now, created_at: now,
      updated_at: now, started_at: 0, finished_at: 0, result: {},
    };
    for (const [oldId, old] of Object.entries(state.jobs)) {
      if (['success', 'cancelled'].includes(old.status) && now - toInt(old.finished_at || old.updated_at) > 604800) delete state.jobs[oldId];
    }
    while (Object.keys(state.jobs).length > SGH_QUEUE_KEEP) {
      let remove = null;
      let oldest = Infinity;
      for (const [oldId, old] of Object.entries(state.jobs)) {
        if (['queued', 'retrying', 'running'].includes(old.status)) continue;
        const stamp = toInt(old.updated_at);
        if (stamp < oldest) { oldest = stamp; remove = oldId; }
      }
      if (remove === null) break;
      delete state.jobs[remove];
    }
    return { ok: true, queued: true, duplicate: false, job_id: id, job: sghPublicJob(state.jobs[id]) };
  });
}
async function sghGet(store, id) {
  const state = await store.readJsonRaw(SGH_QUEUE_FILE).catch(() => null);
  const job = isObj(state?.jobs) ? state.jobs[String(id || '')] : null;
  if (!job) return { ok: false, error: 'کار GitHub پیدا نشد' };
  return { ok: true, job: sghPublicJob(job) };
}
let sghRunning = false;
async function sghRunJob(store, jobId) {
  const start = await sghMutate(store, async (state) => {
    const job = state.jobs[jobId];
    if (!job) return null;
    job.status = 'running';
    job.attempts = toInt(job.attempts) + 1;
    job.started_at = nowSec();
    job.updated_at = nowSec();
    job.stage = job.kind === 'list' ? 'خواندن فهرست از گیت‌هاب' : (job.kind === 'push' ? 'ساخت و ارسال بستهٔ تنظیمات' : 'بازیابی از گیت‌هاب');
    job.last_error = '';
    return { ...job };
  });
  if (!start) return;
  const fail = async (message) => {
    await sghMutate(store, async (state) => {
      const job = state.jobs[jobId];
      if (!job) return;
      job.last_error = String(message || 'خطا');
      job.updated_at = nowSec();
      if (toInt(job.attempts) < 3) {
        job.status = 'retrying';
        job.next_attempt_at = nowSec() + 60 * Math.max(1, toInt(job.attempts));
        job.stage = 'تلاش مجدد در صف کران';
      } else {
        job.status = 'failed';
        job.finished_at = nowSec();
        job.stage = 'ناموفق';
      }
    });
  };
  try {
    const cfg = await backupCfg(store);
    const check = backupSettingsGithubConfig(cfg);
    if (!check.ok) throw new Error(check.error || 'پیکربندی گیت‌هاب ناقص است');
    let result = {};
    if (start.kind === 'list') {
      const url = ghContentsUrl(cfg.repo, cfg.path, cfg.branch);
      const r = await ghRequest(url, { token: cfg.token, timeoutSec: 30 });
      if (!r.ok) throw new Error(String(r.json?.message || `HTTP ${r.code}`));
      const items = [];
      for (const it of (Array.isArray(r.json) ? r.json : [])) {
        if (it?.type !== 'file') continue;
        if (!/\.json$/.test(String(it.name || ''))) continue;
        items.push({ name: it.name, size: toInt(it.size), sha: String(it.sha || '') });
      }
      items.sort((a, b) => String(b.name).localeCompare(String(a.name)));
      result = { items };
    } else if (start.kind === 'push') {
      const dataCfg = { ...cfg, include_data: true, include_code: false };
      let bundle = await backupBuildBundle(store, dataCfg, { stripImages: true });
      bundle = backupApplySections(bundle, start.sections || []);
      if (!Object.keys(bundle.files || {}).length) throw new Error('بخش‌های انتخاب‌شده هیچ داده‌ای روی این نصب ندارند');
      const gh = await backupPushGithub(cfg, bundle, 'settings_latest.json');
      if (!gh.ok) throw new Error(gh.error || 'ارسال به گیت‌هاب ناموفق بود');
      result = { file: 'settings_latest.json', path: gh.path, html_url: gh.html_url || '', files: bundle.total_files, bytes: bundle.total_bytes };
    } else if (start.kind === 'restore') {
      const path = (cfg.path ? `${cfg.path}/` : '') + start.name;
      const url = ghContentsUrl(cfg.repo, path, cfg.branch);
      const r = await ghRequest(url, { token: cfg.token, timeoutSec: 60 });
      if (!r.ok || !r.json?.content) throw new Error(String(r.json?.message || `HTTP ${r.code}`));
      const raw = Buffer.from(String(r.json.content).replace(/\n/g, ''), 'base64').toString('utf8');
      let bundle;
      try { bundle = JSON.parse(raw); } catch { throw new Error('بستهٔ بکاپ خوانده نشد'); }
      const res = await backupRestoreBundle(store, bundle, [], start.sections || []);
      if (!res.ok) throw new Error((res.errors && res.errors[0]) || 'بازیابی ناموفق بود');
      result = res;
    } else {
      throw new Error('نوع کار نامعتبر');
    }
    await sghMutate(store, async (state) => {
      const job = state.jobs[jobId];
      if (!job) return;
      job.status = 'success';
      job.progress = 100;
      job.stage = 'تمام شد';
      job.finished_at = nowSec();
      job.updated_at = nowSec();
      job.result = result;
    });
  } catch (e) {
    await fail(e?.message || e);
  }
}
async function sghKick(store) {
  if (sghRunning) return;
  sghRunning = true;
  setImmediate(async () => {
    try {
      for (let guard = 0; guard < 50; guard++) {
        const state = await store.readJsonRaw(SGH_QUEUE_FILE).catch(() => null);
        const now = nowSec();
        const due = Object.values(isObj(state?.jobs) ? state.jobs : {})
          .filter((j) => ['queued', 'retrying'].includes(j.status) && toInt(j.next_attempt_at) <= now)
          .sort((a, b) => toInt(a.created_at) - toInt(b.created_at))[0];
        if (!due) break;
        await sghRunJob(store, String(due.id));
      }
    } catch { /* ignore */ } finally {
      sghRunning = false;
    }
  });
}

// ------------------------------------------------------------ push (WebPush subscriptions)
function pushRouteCfg(cn) {
  const pr = isObj(cn?.push_route) ? cn.push_route : {};
  let proxy = String(pr.proxy || '').trim();
  let source = 'push_route';
  if (proxy === '') {
    for (const k of ['ai_net', 'src_net']) {
      const w = String(cn?.[k]?.worker_url || '').trim();
      if (w === '') continue;
      if (w.includes('{url}')) { proxy = w; source = k; break; }
      let pb = '';
      try { pb = new URL(w).pathname || ''; } catch { pb = ''; }
      if (pb && basename(pb).toLowerCase().endsWith('.php')) { proxy = w; source = k; break; }
    }
  }
  return {
    proxy,
    worker: String(pr.worker_url || '').trim(),
    token: String(pr.worker_token || ''),
    site_source: source,
  };
}
async function pushLoadSubs(store) {
  const d = await store.readJsonRaw(PUSH_SUBS_FILE).catch(() => null);
  return isObj(d?.subs) ? d.subs : {};
}
async function pushSaveSubs(store, subs) {
  try {
    await store.writeJson(PUSH_SUBS_FILE, { subs });
    return true;
  } catch { return false; }
}
async function pushUpsertSub(store, sub) {
  const subs = await pushLoadSubs(store);
  const ep = String(sub?.endpoint || '');
  const p256 = String(sub?.keys?.p256dh || '');
  const auth = String(sub?.keys?.auth || '');
  if (ep === '' || p256 === '' || auth === '') return false;
  subs[ep] = { endpoint: ep, keys: { p256dh: p256, auth }, at: nowSec() };
  const keys = Object.keys(subs);
  if (keys.length > 30) {
    for (const k of keys.slice(0, keys.length - 30)) delete subs[k];
  }
  return pushSaveSubs(store, subs);
}
async function pushDropSub(store, ep) {
  const subs = await pushLoadSubs(store);
  if (subs[ep]) delete subs[ep];
  return pushSaveSubs(store, subs);
}

// ------------------------------------------------------------ src/render probes
function srcNetCfg(cn) {
  const n = isObj(cn?.src_net) ? cn.src_net : {};
  const ai = isObj(cn?.ai_net) ? cn.ai_net : {};
  const pick = (k, def) => {
    if (Object.prototype.hasOwnProperty.call(n, k) && String(n[k] ?? '').trim() !== '') return n[k];
    if (n.inherit_ai && Object.prototype.hasOwnProperty.call(ai, k)) return ai[k];
    return def;
  };
  let mode = String(n.mode ?? 'direct');
  if (mode === 'inherit') mode = String(ai.mode ?? 'direct');
  return {
    mode: ['direct', 'doh', 'dns', 'proxy', 'worker'].includes(mode) ? mode : 'direct',
    resolve_ip: String(pick('resolve_ip', '')).trim(),
    doh_url: String(pick('doh_url', 'https://cloudflare-dns.com/dns-query')).trim(),
    worker_url: String(pick('worker_url', '')).trim(),
    proxy: String(pick('proxy', '')).trim(),
    proxy_type: String(pick('proxy_type', 'http')),
    proxy_auth: String(pick('proxy_auth', '')).trim(),
    ipv4: n.ipv4 === undefined ? true : !!n.ipv4,
    gap_ms: Math.max(0, Math.min(10000, toInt(n.gap_ms))),
    hosts: String(n.hosts ?? '').trim(),
    fallback: !!n.fallback,
  };
}
function srcNetApplies(net, host) {
  if (net.mode === 'direct') return false;
  const list = String(net.hosts || '').trim();
  if (list === '') return true;
  const h = String(host || '').toLowerCase();
  for (const part of list.toLowerCase().split(/[\s,;\r\n]+/)) {
    const x = part.trim();
    if (x === '') continue;
    if (h === x || h.endsWith(`.${x}`)) return true;
  }
  return false;
}
async function handleSrcProbe(store, q, res) {
  const u = normalizeInputUrl(param(q, null, 'url'));
  let valid = false;
  try { valid = !!new URL(u) && /^https?:\/\//i.test(u); } catch { valid = false; }
  if (u === '' || !valid) return sendJson(res, { ok: false, error: 'آدرس نامعتبر' });
  const cn = await store.loadConnections().catch(() => ({}));
  const net = srcNetCfg(cn);
  let host = '';
  try { host = new URL(u).hostname.toLowerCase(); } catch { host = ''; }
  const t0 = Date.now();
  const r = await fetchHtml(u, 30).catch((e) => ({ ok: false, code: 0, error: String(e?.message || e), html: '' }));
  const ms = Date.now() - t0;
  const code = toInt(r?.code);
  const out = {
    ok: !!r?.ok, code, ms, host,
    mode: net.mode,
    applies: srcNetApplies(net, host),
    gap_ms: net.gap_ms,
    error: String(r?.error || ''),
    bytes: Buffer.byteLength(String(r?.html || ''), 'utf8'),
  };
  if (code === 403 || code === 429) {
    out.diagnosis = `سایت مبدأ درخواست سرور را رد کرد (${code}) — یعنی IP هاست بلاک یا محدود شده. تغییر DNS اینجا فایده ندارد؛ فاصلهٔ بین درخواست‌ها را زیاد کنید یا پروکسی بگذارید.`;
  } else if (r?.ok) {
    out.diagnosis = `اتصال سالم است — صفحه در ${ms} میلی‌ثانیه گرفته شد.`;
  } else if (String(r?.error || '').toLowerCase().includes('resolve')) {
    out.diagnosis = 'نام دامنه از روی سرور پیدا نشد — اینجا DoH یا IP دستی کمک می‌کند.';
  } else {
    out.diagnosis = `اتصال برقرار نشد: ${String(r?.error || '')}`;
  }
  return sendJson(res, out);
}
async function handleRenderProbe(store, q, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const rc = renderCfg(cn);
  const out = { ok: false, enabled: !!rc.enabled, url: String(rc.url || '') };
  const disabledNote = rc.enabled ? '' : 'رندر خودکار در تنظیمات خاموش است؛ اما موتورهای Playwright/Selenium هنگام انتخاب شدن همین سرویس را اجباری صدا می‌زنند. ';
  if (!rc.url || !/^https?:\/\//i.test(rc.url)) {
    out.diagnosis = 'آدرس سرویس رندر تنظیم نشده است (پیش‌فرض: http://127.0.0.1:3100).';
    return sendJson(res, out);
  }
  const t0 = Date.now();
  let hc = { ok: false, error: 'fn missing' };
  try { hc = await fetchHtmlRenderHealth(rc); } catch (e) { hc = { ok: false, error: String(e?.message || e) }; }
  out.ms = Date.now() - t0;
  Object.assign(out, hc);
  if (out.ok) {
    const avail = isObj(hc.available) ? hc.available : {};
    const drvNote = (Object.keys(avail).length && !avail.cdp && !avail.selenium)
      ? ' ولی هیچ مرورگر/درایوری پیدا نشده؛ bootstrap مرورگر لازم است.' : '';
    out.diagnosis = `${disabledNote}سرویس رندر سالم است${drvNote}؛ در حالتِ خودکار فقط صفحه‌های «پوستهٔ JS» رندر می‌شوند.`;
  } else {
    const launchHint = (q.has('launch') || q.has('start')) ? '' : ' برای راه‌اندازی محدود از همین عیب‌یاب، launch=1 را هم بفرستید.';
    out.diagnosis = `${disabledNote}به سرویس رندر وصل نشد — سرویس browser-php/start.sh باید روی 127.0.0.1:3100 بالا باشد.${launchHint} خطا: ${String(out.error || '').slice(0, 120)}`;
    if (q.has('launch') || q.has('start')) out.launch = { ok: false, error: 'launch_not_supported_in_node' };
  }
  return sendJson(res, out);
}
async function handleSecCheck(store, req, res) {
  const host = String(req?.headers?.host || 'localhost');
  const proto = (req?.headers?.['x-forwarded-proto'] === 'https' || req?.socket?.encrypted) ? 'https' : 'http';
  const base = `${proto}://${host}/`;
  const checks = [];
  let exposed = 0;
  for (const f of ['connections.json', 'profiles.json', 'category_learning.json', 'remote_map.json', 'autoreply_rules.json']) {
    if (!(await exists(store, f))) { checks.push({ file: f, state: 'nofile' }); continue; }
    let code = 0;
    let isOpen = false;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(base + f, { signal: ctrl.signal });
      clearTimeout(timer);
      code = r.status;
      const body = await r.text().catch(() => '');
      let looksJson = false;
      try { JSON.parse(body); looksJson = true; } catch { looksJson = body.trimStart().startsWith('{') || body.trimStart().startsWith('['); }
      isOpen = code >= 200 && code < 300 && body !== '' && looksJson;
    } catch { code = 0; isOpen = false; }
    if (isOpen) exposed++;
    checks.push({ file: f, state: isOpen ? 'open' : 'protected', http: code });
  }
  return sendJson(res, {
    ok: true, base, exposed, checks,
    htaccess: await exists(store, '.htaccess'),
    advice: exposed > 0
      ? 'فایل‌های داده از اینترنت قابل خواندن‌اند — فایل htaccess-sample.txt را با نام .htaccess کنار همین فایل بگذارید'
      : 'فایل‌های داده از بیرون قابل خواندن نیستند',
  });
}

// ------------------------------------------------------------ queues overview / watchdog
function queueEntriesOf(data) {
  if (Array.isArray(data)) return data;
  if (isObj(data) && Array.isArray(data.entries)) return data.entries;
  if (isObj(data) && Array.isArray(data.queue)) return data.queue;
  return [];
}
async function readQueueEntries(store, file) {
  const d = await store.readJsonRaw(file).catch(() => null);
  return queueEntriesOf(d);
}
async function handleQueuesOverview(store, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const profs = await store.loadProfiles().catch(() => ({}));
  const active = ['running', 'waiting', 'paused'];
  const mk = (entries) => {
    const out = { total: entries.length, active: 0, profiles: [] };
    for (const e of entries) {
      if (!isObj(e)) continue;
      const st = String(e.status || '');
      if (!active.includes(st)) continue;
      out.active++;
      const k = String(e.profile_key || '');
      out.profiles.push({ key: k, status: st, name: String(e.profile_name || profs?.[k]?.name || k) });
    }
    return out;
  };
  const dedupOn = cn.queue_dedup === undefined ? true : !(cn.queue_dedup === false || cn.queue_dedup === 0 || cn.queue_dedup === '0' || cn.queue_dedup === '');
  const staleRaw = toInt(cn.queue_dedup_stale, 7200);
  const stale = staleRaw > 0 ? Math.max(300, staleRaw) : 0;
  return sendJson(res, {
    ok: true,
    dedup: dedupOn,
    stale_after: stale,
    queues: {
      extract: mk(await readQueueEntries(store, 'extract_queue.json')),
      bsl: mk(await readQueueEntries(store, 'bsl_queue.json')),
      woo: mk(await readQueueEntries(store, 'woo_queue.json')),
    },
  });
}
function entryTimeSec(e) {
  for (const k of ['updated_at', 'started_at', 'created_at', 'ts', 'time']) {
    const v = toInt(e?.[k]);
    if (v > 0) return v;
  }
  return 0;
}
async function handleQueueWatchdog(store, q, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const after = Math.max(30, toInt(param(q, null, 'after'), toInt(cn.stall_after, 300) || 300));
  const dry = !!(param(q, null, 'dry') && param(q, null, 'dry') !== '0');
  const which = String(param(q, null, 'which') || 'both');
  const targets = which === 'both' ? ['bsl', 'woo'] : [which];
  const checks = [];
  for (const wq of targets) {
    if (wq !== 'bsl' && wq !== 'woo') continue;
    const file = wq === 'bsl' ? 'bsl_queue.json' : 'woo_queue.json';
    const entries = await readQueueEntries(store, file);
    const now = nowSec();
    let first = null;
    let firstIdx = -1;
    let maxIdle = 0;
    let stalledCount = 0;
    entries.forEach((e, i) => {
      if (!isObj(e) || String(e.status || '') !== 'running') return;
      const t = entryTimeSec(e);
      const idle = t > 0 ? now - t : 0;
      if (t > 0 && idle > after) {
        stalledCount++;
        if (idle > maxIdle) maxIdle = idle;
        if (first === null) { first = e; firstIdx = i; }
      }
    });
    if (!first) {
      checks.push({ which: wq, stalled: false, idle: 0, current: 0, total: entries.length, recovered: 0, dry, reason: 'سالم' });
      continue;
    }
    let recovered = 0;
    if (!dry) {
      await store.withLock(file, async () => {
        const fresh = queueEntriesOf(await store.readJsonRaw(file).catch(() => null));
        const tnow = nowSec();
        for (const e of fresh) {
          if (!isObj(e) || String(e.status || '') !== 'running') continue;
          const t = entryTimeSec(e);
          if (t > 0 && tnow - t > after) {
            e.status = 'waiting';
            e.started_at = 0;
            e.updated_at = tnow;
            recovered++;
          }
        }
        const raw = await store.readJsonRaw(file).catch(() => null);
        const outData = isObj(raw) ? { ...raw, entries: fresh } : { entries: fresh };
        await store.writeJson(file, outData);
      }).catch(() => {});
    }
    checks.push({
      which: wq, stalled: true, idle: maxIdle,
      current: firstIdx + 1, total: entries.length,
      recovered, stalled_count: stalledCount, dry,
      reason: dry ? 'گیرکرده (پیش‌نمایش)' : 'گیرکرده — به صف برگردانده شد',
    });
  }
  return sendJson(res, { ok: true, checks });
}

// ------------------------------------------------------------ remote_map
async function handleRemoteMap(store, q, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const clr = String(param(q, null, 'clear') || '');
  if (clr === 'woo' || clr === 'bsl') {
    const main = (await store.readJsonRaw('remote_map.json').catch(() => null)) || {};
    const out = { woo: isObj(main.woo) ? main.woo : {}, bsl: isObj(main.bsl) ? main.bsl : {} };
    out[clr] = {};
    await store.writeJson('remote_map.json', out).catch(() => {});
    if (clr === 'bsl') {
      try {
        for (const f of await readdir(store.dataDir)) {
          if (/^remote_map_v\d+\.json$/.test(f)) await unlink(join(store.dataDir, f)).catch(() => {});
        }
      } catch { /* ignore */ }
    }
    return sendJson(res, { ok: true, cleared: clr });
  }
  const rb = String(param(q, null, 'rebuild') || '');
  if (rb === 'woo' || rb === 'bsl') {
    const profs = await store.loadProfiles().catch(() => ({}));
    const byTitleKey = {};
    for (const pv of Object.values(isObj(profs) ? profs : {})) {
      if (!isObj(pv)) continue;
      for (const pp of profileOrderedProducts(pv)) {
        const t = reconNormTitle(String(pp?.title || ''));
        const kk = String(pp?.key || '').trim();
        if (t !== '' && kk !== '' && !byTitleKey[t]) byTitleKey[t] = { key: kk, title: String(pp?.title || '') };
      }
    }
    let remote = [];
    if (rb === 'woo') {
      const w = isObj(cn.woocommerce) ? cn.woocommerce : {};
      if (!w.store_url) return sendJson(res, { ok: false, error: 'تنظیمات ووکامرس ناقص' });
      remote = await reconFetchWoo(w, {}).catch(() => []);
    } else {
      const shop = bslAllShops(cn).find((s) => String(s.token || '').trim() !== '' && toInt(s.vendor_id) > 0);
      if (!shop) return sendJson(res, { ok: false, error: 'تنظیمات باسلام ناقص' });
      remote = await reconFetchBslActive(cn, shop, {}).catch(() => []);
    }
    const rows = [];
    for (const r of (Array.isArray(remote) ? remote : [])) {
      const t = reconNormTitle(String(r?.title || ''));
      if (!byTitleKey[t]) continue;
      rows.push({ key: byTitleKey[t].key, remote_id: toInt(r?.id), title: String(r?.title || '') });
    }
    const main = (await store.readJsonRaw('remote_map.json').catch(() => null)) || {};
    const out = { woo: isObj(main.woo) ? { ...main.woo } : {}, bsl: isObj(main.bsl) ? { ...main.bsl } : {} };
    for (const row of rows) out[rb][row.key] = { id: row.remote_id, title: row.title };
    await store.writeJson('remote_map.json', out).catch(() => {});
    const n = rows.length;
    return sendJson(res, {
      ok: true, rebuilt: rb, recorded: n,
      remote_seen: Array.isArray(remote) ? remote.length : 0,
      profile_titles: Object.keys(byTitleKey).length,
      note: `${n} شناسه ثبت شد — از این به بعد تغییر نام محصول تطبیق را خراب نمی‌کند`,
    });
  }
  const m = await remoteMapLoad(store).catch(() => ({ woo: {}, bsl: {} }));
  const sample = { woo: [], bsl: [] };
  for (const t of ['woo', 'bsl']) {
    const entries = Object.entries(isObj(m?.[t]) ? m[t] : {});
    for (const [k, v] of entries.slice(0, 8)) {
      sample[t].push({ key: String(k).slice(0, 10), id: toInt(v?.id), title: String(v?.title || '') });
    }
  }
  return sendJson(res, { ok: true, woo: Object.keys(m?.woo || {}).length, bsl: Object.keys(m?.bsl || {}).length, sample });
}

// ------------------------------------------------------------ catlearn
const CATLEARN_SKIP = new Set(['خرید', 'فروش', 'قیمت', 'ارسال', 'رایگان', 'تخفیف', 'ویژه', 'جدید', 'اصل', 'اصلی']);
function catFirstWords(title, n = 1) {
  const maxN = Math.max(1, Math.min(5, toInt(n, 1) || 1));
  const s = String(title || '').toLowerCase()
    .replace(/[0-9!@#$%^&*()+=_[\]{}|\\:;"'<>,.?\/~\-\u2013\u2014\u2026\u00b7\u00ab\u00bb]/gu, ' ')
    .replace(/\s{2,}/g, ' ').trim();
  if (s === '') return '';
  const out = [];
  for (const w of s.split(/\s+/u)) {
    if ([...w].length < 2) continue;
    if (CATLEARN_SKIP.has(w)) continue;
    out.push(w);
    if (out.length >= maxN) break;
  }
  return out.join(' ');
}
function catLearnBestFor(key, d) {
  if (key === '') return 0;
  const row = d?.[key];
  if (!isObj(row) || !isObj(row.cats) || !Object.keys(row.cats).length) return 0;
  let bestId = 0;
  let bestN = 0;
  let bestAt = 0;
  for (const [cid, info] of Object.entries(row.cats)) {
    const n = toInt(info?.n);
    const at = toInt(info?.at);
    if (n > bestN || (n === bestN && at > bestAt)) { bestN = n; bestAt = at; bestId = toInt(cid); }
  }
  return bestId;
}
async function handleCatlearn(store, q, res) {
  const d = await catLearnLoad(store).catch(() => ({}));
  if (truthy(param(q, null, 'export'))) {
    return sendJson(res, { ok: true, count: Object.keys(d).length, file: CATLEARN_FILE, exported_at: nowSec(), data: d });
  }
  const forget = String(param(q, null, 'forget') || '').trim();
  if (forget !== '') {
    const w = catFirstWord(forget) || forget;
    delete d[w];
    await store.withLock(CATLEARN_FILE, async () => { await store.writeJson(CATLEARN_FILE, d); }).catch(() => {});
    return sendJson(res, { ok: true, forgot: w, left: Object.keys(d).length });
  }
  if (truthy(param(q, null, 'clear'))) {
    await store.withLock(CATLEARN_FILE, async () => { await store.writeJson(CATLEARN_FILE, {}); }).catch(() => {});
    return sendJson(res, { ok: true, cleared: true });
  }
  const test = String(param(q, null, 'test') || '').trim();
  if (test !== '') {
    const maxN = catLearnWordCount(test);
    const rounds = [];
    for (let i = 1; i <= maxN; i++) {
      const k = catFirstWords(test, i);
      rounds.push({ words: i, key: k, cat_id: catLearnBestFor(k, d) });
    }
    return sendJson(res, {
      ok: true, title: test, first_word: catFirstWord(test),
      word_count: maxN, rounds, learned_cat: catLearnLookup(d, test),
    });
  }
  const rows = [];
  for (const [w, row] of Object.entries(d)) {
    if (!isObj(row)) continue;
    let bestId = 0;
    let bestN = 0;
    let bestName = '';
    let last = 0;
    const cats = isObj(row.cats) ? row.cats : {};
    for (const [cid, info] of Object.entries(cats)) {
      const nn = toInt(info?.n);
      if (nn > bestN) { bestN = nn; bestId = toInt(cid); bestName = String(info?.name || ''); }
      if (toInt(info?.at) > last) last = toInt(info?.at);
    }
    const total = toInt(row.total) || Object.values(cats).reduce((s, info) => s + toInt(info?.n), 0) || toInt(row.n);
    rows.push({
      word: w, cat_id: bestId, cat_name: bestName,
      times: bestN, total, variants: Object.keys(cats).length, last: last || toInt(row.last),
    });
  }
  rows.sort((a, b) => b.last - a.last);
  return sendJson(res, { ok: true, count: rows.length, rows: rows.slice(0, 300) });
}
async function handleCatlearnBulk(store, q, fields, res) {
  const raw = String(param(q, fields, 'titles') || '[]');
  let rows = [];
  try { rows = JSON.parse(raw); } catch { rows = []; }
  if (!Array.isArray(rows)) rows = [];
  const learned = await catLearnLoad(store).catch(() => ({}));
  const out = [];
  for (const r of rows) {
    if (!isObj(r)) continue;
    const t = String(r.title || '').trim();
    if (t === '') continue;
    const cid = catLearnLookup(learned, t);
    if (cid > 0) {
      let usedKey = catFirstWord(t);
      for (let i = catLearnWordCount(t); i >= 1; i--) {
        const k = catFirstWords(t, i);
        if (catLearnBestFor(k, learned) === cid) { usedKey = k; break; }
      }
      out.push({ id: toInt(r.id), title: t, word: usedKey, cat_id: cid });
    }
  }
  return sendJson(res, { ok: true, matches: out, count: out.length });
}

// ------------------------------------------------------------ chunked settings upload
function uploadIdValid(id) { return /^[A-Za-z0-9_-]{12,96}$/.test(String(id || '')); }
function uploadPartPath(store, id) { return store.filePath(`.settings-upload-${id}.part`); }
function uploadDonePath(store, id) { return store.filePath(`.settings-upload-${id}.json`); }
async function uploadGc(store) {
  const cutoff = nowSec() - 3600;
  let names = [];
  try { names = await readdir(store.dataDir); } catch { names = []; }
  for (const f of names) {
    if (!f.startsWith('.settings-upload-')) continue;
    try {
      const st = await stat(join(store.dataDir, f));
      if (Math.floor(st.mtimeMs / 1000) < cutoff) await unlink(join(store.dataDir, f));
    } catch { /* ignore */ }
  }
}
async function handleBackupUploadChunk(store, fields, files, res) {
  await uploadGc(store).catch(() => {});
  const uploadId = String(fields?.upload_id || '');
  if (!uploadIdValid(uploadId)) return sendJson(res, { ok: false, error: 'شناسهٔ آپلود نامعتبر است' }, 400);
  const offset = Math.max(0, toInt(fields?.offset));
  const totalSize = toInt(fields?.total_size);
  if (totalSize <= 0 || totalSize > 256 * 1024 * 1024) return sendJson(res, { ok: false, error: 'اندازهٔ کل نامعتبر است' }, 400);
  const chunkFile = files?.chunk;
  let chunk;
  if (chunkFile && Buffer.isBuffer(chunkFile.data)) chunk = chunkFile.data;
  else if (fields?.chunk_b64) chunk = Buffer.from(String(fields.chunk_b64), 'base64');
  else return sendJson(res, { ok: false, error: 'قطعه‌ای دریافت نشد' }, 400);
  const part = uploadPartPath(store, uploadId);
  let current = 0;
  try { current = (await stat(part)).size; } catch { current = 0; }
  if (offset === 0) {
    await writeFile(part, chunk);
    current = chunk.length;
  } else {
    if (current !== offset) {
      return sendJson(res, { ok: false, error: 'ترتیب قطعه‌ها درست نیست', expected_offset: current }, 409);
    }
    await writeFile(part, chunk, { flag: 'a' });
    current += chunk.length;
  }
  if (current >= totalSize) {
    const done = uploadDonePath(store, uploadId);
    await rename(part, done).catch(async () => {
      await copyFile(uploadDonePath(store, uploadId).replace('.json', '.part'), done).catch(() => {});
    });
    let bundle = null;
    try { bundle = JSON.parse(await readFile(done, 'utf8')); } catch { bundle = null; }
    if (!isObj(bundle) || !isObj(bundle.files) || !Object.keys(bundle.files).length) {
      return sendJson(res, { ok: false, error: 'فایل کامل خوانده نشد — JSON معتبر نیست' }, 422);
    }
    return sendJson(res, { ok: true, done: true, offset: current, upload_id: uploadId });
  }
  return sendJson(res, { ok: true, done: false, offset: current, upload_id: uploadId });
}

// ------------------------------------------------------------ Basalam chats (manual reply section)
function bslChatShops(cn) {
  const out = [];
  for (const sh of bslAllShops(cn)) {
    const tok = String(sh?.token || '').trim();
    const vid = toInt(sh?.vendor_id);
    if (tok === '' || vid <= 0) continue;
    out.push({
      shop: out.length + 1, vendor_id: vid, token: tok,
      name: String(sh?.shop_name || (`غرفهٔ ${vid}`)),
      is_default: !!sh?.is_default,
    });
  }
  return out;
}
function getAttr(node, name) {
  if (!node) return '';
  try {
    if (typeof node.getAttribute === 'function') return String(node.getAttribute(name) || '');
  } catch { /* ignore */ }
  const attrs = node.attrs || node.attributes || {};
  const v = attrs[name];
  if (v === undefined) return '';
  return String(typeof v === 'object' && v !== null ? (v.value ?? '') : v);
}
function bslNormalizeChatLite(c) {
  const lm = isObj(c?.last_message) ? c.last_message : {};
  let txtRaw = '';
  for (const cand of [lm?.content?.text, lm?.text]) {
    if (typeof cand === 'string' && cand.trim() !== '') { txtRaw = cand.trim(); break; }
  }
  const ct = c?.contact;
  let who = '';
  if (isObj(ct)) {
    for (const k of ['name', 'title', 'username', 'hash_id']) {
      const v = String(ct[k] ?? '').trim();
      if (v !== '') { who = v; break; }
    }
  } else if (typeof ct === 'string') {
    who = ct.trim();
  }
  if (who === '') who = String(lm?.sender?.name || '').trim();
  if (who === '') who = 'مشتری';
  const type = String(lm?.message_type || '');
  const prod = isObj(lm?.product) ? lm.product : (isObj(lm?.content?.product) ? lm.content.product : {});
  const prodTitle = String(prod.title || prod.name || '').trim();
  const prodImg = String(prod.image || prod.photo || '').trim();
  const prodUrl = String(prod.url || '').trim();
  const prodId = toInt(prod.id);
  const prodPrice = toInt(prod.price);
  const mediaUrls = [];
  const imgCands = [
    lm?.attachment?.files?.[0]?.url, lm?.content?.url,
    lm?.content?.files?.[0]?.url, lm?.url, lm?.content?.image, lm?.image,
  ];
  for (const u of imgCands) {
    if (typeof u === 'string' && u.startsWith('http') && !mediaUrls.includes(u)) mediaUrls.push(u);
  }
  let txt = txtRaw;
  if (prodTitle !== '') {
    if (txt === '') txt = `🛍 ${prodTitle}`;
    else if (!txt.includes(prodTitle)) txt = `🛍 ${prodTitle} | ${txt}`;
  } else if (txt === '') {
    txt = (type !== '' && type !== 'text') ? `[${type}]` : '—';
  }
  return {
    chat_id: toInt(c?.id),
    who,
    text: txt,
    text_raw: txtRaw,
    unseen: toInt(c?.unseen_message_count),
    updated_at: String(c?.updated_at || c?.created_at || ''),
    chat_type: String(c?.chat_type || ''),
    sender: String(lm?.sender?.name || '').trim(),
    media_url: mediaUrls[0] || '',
    media_type: mediaUrls.length ? 'image' : '',
    media_urls: mediaUrls,
    media_links: [],
    product_id: prodId,
    product_title: prodTitle,
    product_image: prodImg,
    product_url: prodUrl,
    product_price: prodPrice,
    quote: {},
    quote_text: '',
    has_quoted_product: prodId > 0 || prodTitle !== '',
    customer_id: toInt(c?.user?.id || c?.contact?.id),
    last_msg_id: toInt(lm?.id),
  };
}
async function handleBslChats(store, q, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const shops = bslChatShops(cn);
  if (!shops.length) return sendJson(res, { ok: false, error: 'غرفهٔ باسلامی با توکن تنظیم نشده است' });
  const limit = Math.max(5, Math.min(50, toInt(param(q, null, 'limit'), 30) || 30));
  const onlyShop = toInt(param(q, null, 'shop'));
  const filter = String(param(q, null, 'filter') || 'all');
  const cacheFile = 'bsl_chats_cache.json';
  let cachedRows = {};
  try {
    const st = await stat(store.filePath(cacheFile));
    if (nowSec() - Math.floor(st.mtimeMs / 1000) <= 2) {
      const d = await store.readJsonRaw(cacheFile).catch(() => null);
      if (isObj(d?.rows)) cachedRows = d.rows;
    }
  } catch { cachedRows = {}; }
  const rows = [];
  const shopErrors = [];
  const shopOut = [];
  let shopsOk = 0;
  const freshCache = { ...cachedRows };
  for (const sh of shops) {
    if (onlyShop > 0 && sh.shop !== onlyShop) continue;
    const k = String(sh.shop);
    if (Array.isArray(cachedRows[k])) {
      rows.push(...cachedRows[k]);
      shopOut.push({ shop: sh.shop, name: sh.name, ok: true, n: cachedRows[k].length });
      shopsOk++;
      continue;
    }
    let ep = `chats?limit=${limit}&order_by=updated_at`;
    if (filter === 'unseen') ep += '&filters=unseen';
    const r = await bslReqRead(cn, sh.token, ep).catch(() => ({ ok: false, code: 0 }));
    if (!r?.ok) {
      shopErrors.push({ shop: sh.shop, name: sh.name, error: bslErrText(r) || (r?.code ? `HTTP ${r.code}` : 'دریافت گفتگوها ناموفق') });
      shopOut.push({ shop: sh.shop, name: sh.name, ok: false, n: 0 });
      continue;
    }
    shopsOk++;
    const raw = r.body?.data?.chats ?? r.body?.data ?? [];
    const outSh = [];
    for (const c of (Array.isArray(raw) ? raw : [])) {
      if (!isObj(c)) continue;
      const n = bslNormalizeChatLite(c);
      if (n.chat_id <= 0) continue;
      const payloadVendor = toInt(c.vendor_id || c?.vendor?.id || c?.shop?.vendor_id || c?.shop?.id);
      n.vendor_id = payloadVendor > 0 ? payloadVendor : sh.vendor_id;
      n.shop_name = sh.name;
      n.shop = sh.shop;
      n.row_key = `${n.vendor_id}:${n.chat_id}`;
      outSh.push(n);
    }
    freshCache[k] = outSh;
    rows.push(...outSh);
    shopOut.push({ shop: sh.shop, name: sh.name, ok: true, n: outSh.length });
  }
  await store.writeJson(cacheFile, { rows: freshCache }).catch(() => {});
  if (shopsOk === 0) {
    const msg = shopErrors.length
      ? shopErrors.map((e) => `${e.name}: ${e.error}`).join(' | ')
      : 'دریافت گفتگوها ناموفق';
    return sendJson(res, { ok: false, error: msg, shop_errors: shopErrors });
  }
  rows.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  const unseen = rows.reduce((s, r) => s + (r.unseen > 0 ? 1 : 0), 0);
  return sendJson(res, {
    ok: true, rows, total: rows.length, unseen, filter,
    shops_queried: shops.filter((s) => onlyShop === 0 || s.shop === onlyShop).length,
    shops_ok: shopsOk, shop_errors: shopErrors, shops: shopOut,
  });
}
function parseApiTs(s) {
  const str = String(s || '').trim();
  if (str === '') return 0;
  if (/^\d+$/.test(str)) return toInt(str);
  let iso = str;
  const hasTz = /(Z|[+-]\d{2}:?\d{2})$/i.test(iso);
  if (!hasTz) {
    iso = iso.replace(' ', 'T') + '+03:30';
  }
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}
function bslChatResponseSamples(thread, now) {
  const out = [];
  let customerAt = 0;
  for (const m of thread) {
    if (!isObj(m)) continue;
    const at = parseApiTs(m.at);
    if (at <= 0 || at > now + 300) continue;
    if (m.mine) {
      if (customerAt > 0 && at >= customerAt) {
        out.push({ at, seconds: at - customerAt });
        customerAt = 0;
      }
    } else if (customerAt <= 0) {
      customerAt = at;
    }
  }
  return out;
}
async function handleBslChatResponseStats(store, q, res) {
  const fresh = truthy(param(q, null, 'fresh'));
  const cacheFile = 'bsl_chat_response_stats.json';
  if (!fresh) {
    try {
      const st = await stat(store.filePath(cacheFile));
      if (nowSec() - Math.floor(st.mtimeMs / 1000) < 900) {
        const cached = await store.readJsonRaw(cacheFile).catch(() => null);
        if (isObj(cached) && cached.ok) return sendJson(res, { ...cached, cached: true });
      }
    } catch { /* ignore */ }
  }
  const cn = await store.loadConnections().catch(() => ({}));
  const now = nowSec();
  const shopsOut = [];
  const errors = [];
  for (const sh of bslChatShops(cn)) {
    const r = await bslReqRead(cn, sh.token, 'chats?limit=30&order_by=updated_at').catch(() => ({ ok: false, code: 0 }));
    if (!r?.ok) {
      const e = `${sh.name}: ${bslErrText(r) || (r?.code ? `HTTP ${r.code}` : 'دریافت گفتگوها ناموفق')}`;
      errors.push(e);
      shopsOut.push({ vendor_id: sh.vendor_id, shop_name: sh.name, ok: false, periods: {} });
      continue;
    }
    const raw = r.body?.data?.chats ?? r.body?.data ?? [];
    const samples = [];
    let chatCount = 0;
    for (const chat of (Array.isArray(raw) ? raw : [])) {
      if (!isObj(chat)) continue;
      const chatId = toInt(chat.id);
      if (chatId <= 0) continue;
      const threadRes = await bslFetchChatMessages(cn, sh.token, chatId).catch(() => null);
      const trows = Array.isArray(threadRes?.rows) ? threadRes.rows : [];
      if (!trows.length) continue;
      chatCount++;
      const thread = trows.map((m) => ({ mine: !!m.is_mine, at: m.created_at || '' })).reverse();
      for (const s of bslChatResponseSamples(thread, now)) samples.push(s);
    }
    const periods = {};
    for (const [key, span] of [['day', 86400], ['week', 604800], ['month', 2592000]]) {
      const vals = samples.filter((s) => s.at >= now - span).map((s) => s.seconds);
      periods[key] = {
        avg_seconds: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null,
        responses: vals.length,
      };
    }
    shopsOut.push({ vendor_id: sh.vendor_id, shop_name: sh.name, ok: true, chats_scanned: chatCount, periods });
  }
  const out = { ok: true, generated_at: now, shops: shopsOut, errors, cached: false };
  await store.writeJson(cacheFile, out).catch(() => {});
  return sendJson(res, out);
}

// ------------------------------------------------------------ notifications health/test
async function handleNotifHealth(store, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const stH = (await store.readJsonRaw('.notif_state.json').catch(() => null)) || {};
  const now = nowSec();
  const out = { ok: true, now, checks: {}, problems: [] };
  const add = (k, ok, msg, detail = null) => {
    const row = { ok: !!ok, msg };
    if (detail !== null) row.detail = detail;
    out.checks[k] = row;
    if (!ok) out.problems.push(msg);
  };
  const messengerStates = {};
  let hasAny = false;
  let hasConversationRoute = false;
  for (const key of ['baleh', 'rubika', 'telegram']) {
    const cfg = isObj(cn[key]) ? cn[key] : {};
    const ready = notifMessengerReady(cn, key);
    if (ready) hasAny = true;
    messengerStates[key] = {
      enabled: !!cfg.enabled,
      configured: notifMessengerConfigured(cn, key),
      ready,
      ping_destination_ready: notifMessengerChatId(cfg, 'ping') !== '',
      conversation_destination_ready: notifMessengerChatId(cfg, 'chat_customer') !== '',
      separate_conversation_destination: Object.prototype.hasOwnProperty.call(cfg, 'all_same') && !cfg.all_same,
    };
    if (ready && notifMessengerChatId(cfg, 'chat_customer') !== '') hasConversationRoute = true;
  }
  const activeNames = `${messengerStates.baleh.ready ? 'بله ' : ''}${messengerStates.rubika.ready ? 'روبیکا ' : ''}${messengerStates.telegram.ready ? 'تلگرام' : ''}`.trim();
  add('messenger', hasAny,
    hasAny ? `پیام‌رسان فعال: ${activeNames}` : 'هیچ پیام‌رسان فعالی نیست؛ تیک، توکن و شناسهٔ چت را بررسی کنید',
    messengerStates);
  add('conversation_route', hasConversationRoute,
    hasConversationRoute ? 'مقصد پیام‌های گفتگو برای دست‌کم یک پیام‌رسان فعال است'
      : 'مقصد اختصاصی/عمومی گفتگوها برای هیچ پیام‌رسان فعالی resolve نمی‌شود',
    messengerStates);
  const shopsWithToken = bslAllShops(cn).filter((s) => String(s?.token || '').trim() !== '');
  const wantsBsl = ['order_new', 'order_status', 'chat_msg', 'product_status', 'product_new'].some((e) => notifEventOn(cn, e));
  const shopsOk = shopsWithToken.length > 0;
  add('prereq', shopsOk || !wantsBsl,
    shopsOk ? `${shopsWithToken.length} غرفه با توکن در دسترس است${shopsWithToken.length > 1 ? ' — اعلان‌ها برای همهٔ غرفه‌هاست' : ''}`
      : (wantsBsl ? 'اعلان‌های باسلام کار نمی‌کنند — هیچ غرفه‌ای با توکن تنظیم نشده'
        : 'اعلانِ باسلام خاموش است — پینگِ دوره‌ای مستقل کار می‌کند'));
  const pingOn = !!cn?.notif_events?.cron_ping;
  add('ping_enabled', pingOn, pingOn ? 'تیکِ پینگِ کران‌جاب روشن است' : 'تیکِ «📡 پینگ اجرای کران‌جاب» خاموش است — پیامِ دوره‌ای فرستاده نمی‌شود');
  const every = toInt(cn.ping_every, 360);
  const lastP = toInt(stH.last_cron_ping);
  const sinceP = lastP > 0 ? now - lastP : -1;
  add('ping_interval', true,
    `فاصلهٔ پینگ: ${every > 0 ? `${every} دقیقه` : 'هر اجرا'}`,
    { every_min: every, last_ping_at: lastP, since_sec: sinceP });
  if (lastP > 0 && every > 0 && sinceP > every * 60 * 3) {
    out.problems.push(`آخرین پینگ ${Math.round(sinceP / 3600)} ساعت پیش بوده — بیش از سه برابرِ فاصلهٔ تنظیم‌شده`);
  }
  let doneAt = 0;
  try { doneAt = Math.floor((await stat(store.filePath('cron_last_run.json'))).mtimeMs / 1000); } catch { doneAt = 0; }
  const startAt = toInt(stH.last_cron_start);
  const ranOk = doneAt > 0 && (now - doneAt) < 86400;
  add('cron_runs', ranOk,
    doneAt > 0 ? `آخرین اجرای کاملِ کران: ${jalaliDateTime(doneAt)}` : 'هیچ اجرای کاملی ثبت نشده — کران‌جاب را بررسی کنید',
    { last_complete_at: doneAt, last_start_at: startAt });
  const killed = startAt > 0 && doneAt > 0 && (startAt - doneAt) > 120;
  add('cron_completes', !killed,
    killed ? 'کران شروع می‌شود ولی به پایان نمی‌رسد — هاست پردازه را وسطِ کار می‌کُشد' : 'اجراها تا پایان می‌روند');
  add('lock', true, 'قفل آزاد است (سرور Node تک‌پردازه است)', { locked: false, probe_ok: true });
  let lastNotifErr = null;
  const cronRun = await store.readJsonRaw('cron_last_run.json').catch(() => null);
  if (isObj(cronRun?.notifications) && Array.isArray(cronRun.notifications.errors) && cronRun.notifications.errors.length) {
    lastNotifErr = cronRun.notifications.errors.slice(0, 2).join('؛ ');
  }
  add('notif_errors', lastNotifErr === null,
    lastNotifErr === null ? 'خطای اعلان در آخرین اجرا: نیست' : `خطای اعلان در آخرین اجرا: ${lastNotifErr}`);
  out.last_notif_run = toInt(stH.last_notif_run);
  if (out.last_notif_run > 0) {
    const age = Math.max(0, now - out.last_notif_run);
    let fa = age < 90 ? `${age} ثانیه پیش` : (age < 5400 ? `${Math.round(age / 60)} دقیقه پیش` : `${Math.round(age / 3600)} ساعت پیش`);
    if (fa === '0 ثانیه پیش') fa = 'همین حالا';
    out.last_notif_run_fa = fa;
  }
  out.last_notif_seen = isObj(stH.last_notif_seen) ? stH.last_notif_seen : null;
  out.last_notif_found = isObj(stH.last_notif_found) ? stH.last_notif_found : null;
  out.last_notif_pending = toInt(stH.last_notif_pending);
  out.queued_chats = Array.isArray(stH.chat_outbox) ? stH.chat_outbox.length : 0;
  out.last_notif_errors = Array.isArray(stH.last_notif_errors) ? [...stH.last_notif_errors] : [];
  add('chat_outbox', out.queued_chats === 0,
    out.queued_chats === 0 ? 'صف ارسال پیام‌ها خالی است'
      : `${out.queued_chats} اعلان گفتگو منتظر ارسال مجدد؛ خطا و مقصد پیام‌رسان را بررسی کنید`);
  out.healthy = out.problems.length === 0;
  return sendJson(res, out);
}
async function handleNotifTest(store, q, res) {
  const kind = String(param(q, null, 'kind') || '');
  const cn = await store.loadConnections().catch(() => ({}));
  const hasMsgr = ['baleh', 'rubika', 'telegram'].some((k) => notifMessengerConfigured(cn, k));
  if (!hasMsgr) return sendJson(res, { ok: false, error: 'هیچ پیام‌رسانی تنظیم نشده (بله/روبیکا/تلگرام)' });
  if (kind !== 'ping' && kind !== 'source') {
    const hasShop = bslAllShops(cn).some((s) => String(s?.token || '').trim() !== '');
    if (!hasShop) return sendJson(res, { ok: false, error: 'تنظیمات باسلام ناقص است (توکن غرفه)' });
  }
  try {
    if (kind === 'orders') {
      const r = await notifCheckOrders(store, cn, { test: true });
      const out = {
        ok: r?.ok !== false, found: toInt(r?.found), total_seen: toInt(r?.total_seen),
        sent: Array.isArray(r?.sent) ? r.sent : [], sample: String(r?.sample || ''),
      };
      if (Array.isArray(r?.errors) && r.errors.length) out.error = r.errors.join('؛ ');
      if (r?.ok === false && !out.error) out.error = 'بررسی سفارش‌ها ناموفق بود';
      return sendJson(res, out);
    }
    if (kind === 'chats') {
      let total = 0;
      let found = 0;
      const errs = [];
      for (const sh of bslAllShops(cn).filter((s) => String(s?.token || '').trim() !== '')) {
        const r = await bslReqRead(cn, String(sh.token), 'chats?limit=20&order_by=updated_at').catch(() => ({ ok: false, code: 0 }));
        if (!r?.ok) { errs.push(`${sh.shop_name || ''}: ${bslErrText(r) || `HTTP ${r?.code || 0}`}`); continue; }
        const raw = r.body?.data?.chats ?? r.body?.data ?? [];
        const arr = Array.isArray(raw) ? raw : [];
        total += arr.length;
        found += arr.reduce((s, c) => s + toInt(c?.unseen_message_count), 0);
      }
      const out = { ok: errs.length === 0 || total > 0, found, total_seen: total, sent: [], sample: `${found} پیام خوانده‌نشده در ${total} گفتگو` };
      if (errs.length) out.error = errs.join('؛ ');
      return sendJson(res, out);
    }
    if (kind === 'products') {
      const profs = await store.loadProfiles().catch(() => ({}));
      let total = 0;
      let noImg = 0;
      for (const pv of Object.values(isObj(profs) ? profs : {})) {
        if (!isObj(pv)) continue;
        for (const p of profileOrderedProducts(pv)) {
          total++;
          if (productImageList(p).length === 0) noImg++;
        }
      }
      return sendJson(res, { ok: true, found: noImg, total_seen: total, sent: [], sample: `${total} محصول در پروفایل‌ها؛ ${noImg} تایی بی‌عکس` });
    }
    if (kind === 'ping') {
      if (!notifEventOn(cn, 'cron_ping')) {
        return sendJson(res, { ok: false, error: 'رویداد پینگ خاموش است — تیک «📡 پینگ اجرای کران‌جاب» را روشن کنید' });
      }
      const pr = await notifCronPing(store, { ...cn, notif_events: { ...(cn.notif_events || {}), cron_ping: true } }).catch((e) => ({ error: String(e?.message || e) }));
      const sent = Array.isArray(pr) ? pr : (Array.isArray(pr?.delivery) ? pr.delivery : []);
      const ok = pr?.skipped ? false : (Array.isArray(pr) ? sent.length > 0 : (pr?.error ? false : true));
      const out = { ok, found: 1, total_seen: 1, sent, sample: '💓 کران زنده است' };
      if (pr?.error) out.error = String(pr.error);
      else if (pr?.skipped) out.error = 'پینگ ارسال نشد (رویداد خاموش است)';
      return sendJson(res, out);
    }
    if (kind === 'source') {
      let rep = null;
      let names = [];
      try { names = await readdir(store.dataDir); } catch { names = []; }
      for (const f of names.filter((x) => /^extract_report_.*\.json$/.test(x)).sort()) {
        const d = await store.readJsonRaw(f).catch(() => null);
        if (!isObj(d)) continue;
        if (toInt(d.price_up) || toInt(d.price_down) || toInt(d.no_price) || toInt(d.gone_from_site)) { rep = d; break; }
        if (rep === null) rep = d;
      }
      if (rep === null) {
        rep = {
          price_up: 1, price_down: 1, no_price: 1, gone_from_site: 0, extracted: 0,
          changed_items: [
            { title: 'نمونه — کالای گران‌شده', old_price: '100,000', new_price: '130,000', dir: 'up', pct: 30 },
            { title: 'نمونه — کالای ارزان‌شده', old_price: '80,000', new_price: '60,000', dir: 'down', pct: -25 },
          ],
          removed_items: [{ title: 'نمونه — کالای ناموجود', reason: 'ناموجود شد' }],
          new_items: [],
        };
      }
      const nothing = !toInt(rep.price_up) && !toInt(rep.price_down) && !toInt(rep.no_price) && !toInt(rep.gone_from_site)
        && !(Array.isArray(rep.changed_items) && rep.changed_items.length)
        && !(Array.isArray(rep.removed_items) && rep.removed_items.length);
      if (nothing) {
        return sendJson(res, { ok: true, found: 0, total_seen: toInt(rep.extracted), sent: [], sample: 'تغییری برای گزارش نبود' });
      }
      const cnTest = { ...cn, notif_events: { ...(isObj(cn.notif_events) ? cn.notif_events : {}), src_price: true, src_stock: true } };
      const sample = `▲ گران: ${toInt(rep.price_up)} | ▼ ارزان: ${toInt(rep.price_down)} | 🚫 ناموجود: ${toInt(rep.no_price)}`;
      const delivery = await notifSend(store, cnTest, `💰 تغییرات مبدأ (تست)\n${sample}`, 'report').catch(() => []);
      const sentArr = Array.isArray(delivery) ? delivery : (Array.isArray(delivery?.delivery) ? delivery.delivery : []);
      return sendJson(res, { ok: true, found: sentArr.length, total_seen: toInt(rep.extracted), sent: sentArr, sample });
    }
    return sendJson(res, { ok: false, error: 'نوع تست نامعتبر' });
  } catch (e) {
    return sendJson(res, { ok: false, error: `خطای داخلی: ${String(e?.message || e).slice(0, 200)}` });
  }
}
async function handleNotifTestSend(store, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const why = notifPrereq(cn);
  if (why !== null) return sendJson(res, { ok: false, error: why });
  const d = await notifSend(store, cn, `🔔 پیام آزمایشی\nزمان: ${jalaliDateTime(nowSec())}\nنسخه: ${LEGACY_VERSION}`);
  const vals = Array.isArray(d) ? d : Object.values(isObj(d) ? d : {});
  const anyOk = vals.includes('sent');
  return sendJson(res, { ok: anyOk, delivery: d });
}

// ------------------------------------------------------------ start_product_stats
function startConfiguredDestinations(cn) {
  const out = {};
  if (String(cn?.woocommerce?.store_url || '').trim() !== '') {
    out.woo = { key: 'woo', type: 'woo', label: 'ووکامرس' };
  }
  for (const sh of bslAllShops(cn)) {
    const vid = toInt(sh?.vendor_id);
    if (vid <= 0) continue;
    out[`bsl:${vid}`] = { key: `bsl:${vid}`, type: 'bsl', vendor_id: vid, label: String(sh?.shop_name || `غرفه ${vid}`) };
  }
  return out;
}
function matrixRowHasCode(row) {
  return matrixTitleHasCode(String(row?.title || '')) || matrixTitleHasCode(String(row?.code || ''));
}
function bslCellSellable(cell) {
  const stxt = String(cell?.status_text || cell?.status || '');
  if (stxt.includes('بایگانی') || stxt.toLowerCase().includes('archiv')) return false;
  const sid = toInt(cell?.status_id);
  if (sid > 0) return [2976, 3790, 3568, 3567].includes(sid);
  return true;
}
function matrixRowProfileScopeKey(row, profiles) {
  const pk = String(row?.profile_key || '');
  if (pk && profiles && profiles[pk]) return pk;
  const pname = String(row?.profile || '');
  if (pname) {
    for (const [k, v] of Object.entries(profiles || {})) {
      if (String(v?.name || k) === pname) return k;
    }
  }
  return '';
}
function startMatrixDestinationStats(matrix, profiles, cn) {
  const selected = Array.isArray(matrix?.selected_destinations) ? matrix.selected_destinations.map(String) : [];
  const selSet = new Set(selected);
  const dest = {};
  const inMatrix = {};
  if (selSet.has('woo')) { dest.woo = { key: 'woo', type: 'woo', label: 'ووکامرس' }; inMatrix.woo = true; }
  for (const shop of (Array.isArray(matrix?.shops) ? matrix.shops : [])) {
    if (!isObj(shop)) continue;
    const vid = toInt(shop.vendor_id);
    const key = `bsl:${vid}`;
    if (vid <= 0 || !selSet.has(key)) continue;
    dest[key] = { key, type: 'bsl', vendor_id: vid, label: String(shop.name || `غرفه ${vid}`) };
    inMatrix[key] = true;
  }
  const configured = startConfiguredDestinations(cn);
  for (const [ck, meta] of Object.entries(configured)) {
    if (dest[ck]) { if (!dest[ck].label) dest[ck].label = meta.label; continue; }
    dest[ck] = { ...meta };
  }
  for (const dk of Object.keys(dest)) {
    dest[dk].in_matrix = !!inMatrix[dk];
    dest[dk].configured = !!configured[dk];
  }
  const known = new Set(Object.keys(profiles || {}));
  const ids = {};
  const priceMismatch = {};
  for (const pk of known) {
    ids[pk] = {};
    priceMismatch[pk] = {};
    for (const dk of Object.keys(dest)) { ids[pk][dk] = {}; priceMismatch[pk][dk] = {}; }
  }
  const uncoded = {};
  for (const dk of Object.keys(dest)) if (dest[dk].type === 'bsl') uncoded[dk] = {};
  const rows = Array.isArray(matrix?.rows) ? matrix.rows : [];
  rows.forEach((row, ri) => {
    if (!isObj(row)) return;
    for (const [dk, meta] of Object.entries(dest)) {
      if (meta.type !== 'bsl') continue;
      const vid = meta.vendor_id;
      const cells = [];
      const main = row.shops?.[vid] ?? row.shops?.[String(vid)];
      if (isObj(main)) cells.push(main);
      const extras = row.shop_extra?.[vid] ?? row.shop_extra?.[String(vid)] ?? [];
      if (Array.isArray(extras)) for (const ex of extras) if (isObj(ex)) cells.push(ex);
      for (const c of cells) {
        const id = toInt(c.id);
        const title = String(c.title || row.title || '');
        const coded = matrixTitleHasCode(title) || matrixRowHasCode(row);
        if (id > 0 && bslCellSellable(c) && !coded) uncoded[dk][String(id)] = true;
      }
    }
    const pk = matrixRowProfileScopeKey(row, profiles);
    if (pk === '' || !known.has(pk)) return;
    if (dest.woo && isObj(row.woo)) {
      const id = toInt(row.woo.id);
      if (id > 0) ids[pk].woo[String(id)] = true;
      if (id > 0 && ['bad', 'warn'].includes(String(row.woo_tone || 'na'))) priceMismatch[pk].woo[String(ri)] = true;
      for (const ex of (Array.isArray(row.woo_extra) ? row.woo_extra : [])) {
        const eid = toInt(ex?.id);
        if (eid > 0) ids[pk].woo[String(eid)] = true;
      }
    }
    for (const [dk, meta] of Object.entries(dest)) {
      if (meta.type !== 'bsl') continue;
      const vid = meta.vendor_id;
      const cell = row.shops?.[vid] ?? row.shops?.[String(vid)];
      if (isObj(cell)) {
        const id = toInt(cell.id);
        if (id > 0) ids[pk][dk][String(id)] = true;
        if (id > 0 && ['bad', 'warn'].includes(String(cell.tone || 'na'))) priceMismatch[pk][dk][String(ri)] = true;
      }
      const extras = row.shop_extra?.[vid] ?? row.shop_extra?.[String(vid)] ?? [];
      if (Array.isArray(extras)) for (const ex of extras) {
        const eid = toInt(ex?.id);
        if (eid > 0) ids[pk][dk][String(eid)] = true;
      }
    }
  });
  const counts = {};
  const totals = {};
  const mismatchCounts = {};
  const mismatchTotals = {};
  for (const dk of Object.keys(dest)) { totals[dk] = 0; mismatchTotals[dk] = 0; }
  for (const pk of known) {
    counts[pk] = {};
    mismatchCounts[pk] = {};
    for (const dk of Object.keys(dest)) {
      const n = Object.keys(ids[pk][dk] || {}).length;
      counts[pk][dk] = n;
      totals[dk] += n;
      const mn = Object.keys(priceMismatch[pk][dk] || {}).length;
      mismatchCounts[pk][dk] = mn;
      mismatchTotals[dk] += mn;
    }
  }
  for (const dk of Object.keys(dest)) dest[dk].uncoded = Object.keys(uncoded[dk] || {}).length;
  const measuredKeys = Object.keys(dest).filter((dk) => dest[dk].in_matrix);
  return {
    generated_at: toInt(matrix?.generated_at),
    source: String(matrix?.source || ''),
    measured_destinations: measuredKeys,
    partial_scope: measuredKeys.length < Object.keys(dest).length,
    destinations: Object.values(dest),
    counts, totals,
    price_mismatch_counts: mismatchCounts,
    price_mismatch_totals: mismatchTotals,
    uncoded: Object.fromEntries(Object.entries(uncoded).map(([k, v]) => [k, Object.keys(v).length])),
    uncoded_products: {},
  };
}
async function handleStartProductStats(store, res) {
  const defs = ['total', 'priced', 'no_price', 'in_stock', 'out_stock', 'stock_unknown', 'with_image', 'no_image',
    'gallery', 'variations', 'linked', 'sku', 'description', 'category', 'brand', 'ready'];
  const totals = Object.fromEntries(defs.map((d) => [d, 0]));
  const byProfile = [];
  const samples = Object.fromEntries(defs.map((d) => [d, []]));
  const profiles = await store.loadProfiles().catch(() => ({}));
  const cn = await store.loadConnections().catch(() => ({}));
  const matrix = await matrixResultLoad(store).catch(() => ({}));
  const stats = startMatrixDestinationStats(isObj(matrix) ? matrix : {}, profiles, cn);
  const matrixAt = toInt(stats.generated_at);
  // durable per-destination carry (v10.739)
  let carry = await store.readJsonRaw(START_DEST_COUNTS_FILE).catch(() => null);
  if (!isObj(carry)) carry = {};
  const validKeys = new Set();
  const restored = new Set();
  for (const dm of stats.destinations) {
    const dk = String(dm.key || '');
    if (dk === '') continue;
    validKeys.add(dk);
    if (dm.in_matrix) {
      const cnts = {};
      const mis = {};
      for (const pk of Object.keys(stats.counts || {})) cnts[pk] = toInt(stats.counts[pk]?.[dk]);
      for (const pk of Object.keys(stats.price_mismatch_counts || {})) mis[pk] = toInt(stats.price_mismatch_counts[pk]?.[dk]);
      carry[dk] = {
        at: matrixAt, total: toInt(stats.totals[dk]),
        uncoded: toInt(dm.uncoded), counts: cnts, mismatch: mis,
      };
      dm.last_measured_at = matrixAt;
      dm.stale = false;
      restored.add(dk);
    }
  }
  for (const dm of stats.destinations) {
    const dk = String(dm.key || '');
    if (dm.in_matrix) continue;
    const c = carry[dk];
    if (!isObj(c)) continue;
    dm.last_measured_at = toInt(c.at);
    dm.stale = true;
    dm.uncoded = toInt(c.uncoded);
    if (isObj(c.counts)) for (const pk of Object.keys(c.counts)) {
      if (stats.counts[pk]) stats.counts[pk][dk] = toInt(c.counts[pk]);
    }
    if (isObj(c.mismatch)) for (const pk of Object.keys(c.mismatch)) {
      if (stats.price_mismatch_counts[pk]) stats.price_mismatch_counts[pk][dk] = toInt(c.mismatch[pk]);
    }
    stats.totals[dk] = toInt(c.total);
    restored.add(dk);
  }
  const carryOut = {};
  for (const k of Object.keys(carry)) if (validKeys.has(k)) carryOut[k] = carry[k];
  await store.writeJson(START_DEST_COUNTS_FILE, carryOut).catch(() => {});
  const isNum = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()));
  for (const [pk, profile] of Object.entries(isObj(profiles) ? profiles : {})) {
    if (!isObj(profile)) continue;
    const pn = String(profile.name || pk);
    const pm = Object.fromEntries(defs.map((d) => [d, 0]));
    for (const p of profileOrderedProducts(profile)) {
      if (!isObj(p)) continue;
      const priceOk = extractPriceNum(p.price ?? 0) > 0;
      const images = productImageList(p);
      const imageOk = images.length > 0;
      const linkRaw = String(p.link ?? p.url ?? '').trim();
      const linkOk = linkRaw !== '' && /^https?:\/\//i.test(linkRaw);
      const skuOk = String(p.sku || '').trim() !== '';
      const descOk = String(p.shortDesc ?? p.short_desc ?? p.longDesc ?? p.description ?? '').trim() !== '';
      const cat = p.category ?? p.categories ?? '';
      const catOk = Array.isArray(cat) ? cat.length > 0 : String(cat).trim() !== '';
      const brandOk = String(p.brand || '').trim() !== '';
      const vars = p.variations ?? [];
      const varOk = Array.isArray(vars) ? vars.length > 0 : !!vars;
      const hasStock = ('stock' in p) || ('inventory' in p) || ('stock_quantity' in p) || ('stock_status' in p);
      const stockRaw = p.stock ?? p.inventory ?? p.stock_quantity ?? null;
      const stockStatus = String(p.stock_status || '').toLowerCase().trim();
      const stockIn = hasStock && (stockStatus === 'instock' || (isNum(stockRaw) && Number(stockRaw) > 0));
      const stockOut = hasStock && (stockStatus === 'outofstock' || stockStatus === 'out_of_stock' || (isNum(stockRaw) && Number(stockRaw) <= 0));
      const flags = {
        total: true, priced: priceOk, no_price: !priceOk, in_stock: stockIn, out_stock: stockOut,
        stock_unknown: !stockIn && !stockOut, with_image: imageOk, no_image: !imageOk,
        gallery: images.length > 1, variations: varOk, linked: linkOk, sku: skuOk,
        description: descOk, category: catOk, brand: brandOk,
        ready: priceOk && imageOk && linkOk,
      };
      const sample = {
        title: String(p.title || p.key || pk).slice(0, 100), profile: pn,
        price: extractPriceNum(p.price ?? 0), images: images.length, link: linkOk ? linkRaw : '',
      };
      for (const [metric, yes] of Object.entries(flags)) {
        if (yes) {
          totals[metric]++;
          pm[metric]++;
          if (samples[metric].length < 8) samples[metric].push(sample);
        }
      }
    }
    byProfile.push({
      key: String(pk), name: pn, updated_at: toInt(profile.updatedAt),
      counts: pm, detail: {},
      destinations: isObj(stats.counts?.[pk]) ? stats.counts[pk] : {},
      price_mismatches: isObj(stats.price_mismatch_counts?.[pk]) ? stats.price_mismatch_counts[pk] : {},
    });
  }
  byProfile.sort((a, b) => toInt(b.counts.total) - toInt(a.counts.total));
  const bslDest = {};
  for (const d of stats.destinations) if (d.type === 'bsl') bslDest[d.key] = !!d.in_matrix;
  const shopCount = Object.keys(bslDest).length;
  const measuredCount = Object.values(bslDest).filter(Boolean).length;
  const measuredNow = {};
  for (const [dk, covered] of Object.entries(bslDest)) {
    if (!covered && !restored.has(dk)) continue;
    measuredNow[dk] = Math.max(0, toInt(stats.totals[dk]));
  }
  let daily = await store.readJsonRaw(START_SHOP_DAILY_FILE).catch(() => null);
  if (!isObj(daily)) daily = {};
  const day = tehranFmt(nowSec(), 'Y-m-d');
  const prevDay = isObj(daily[day]) ? daily[day] : {};
  const perDest = { ...(isObj(prevDay.per_dest) ? prevDay.per_dest : {}) };
  const perDestAt = { ...(isObj(prevDay.per_dest_at) ? prevDay.per_dest_at : {}) };
  for (const [dk, n] of Object.entries(measuredNow)) { perDest[dk] = n; perDestAt[dk] = matrixAt; }
  for (const k of Object.keys(perDest)) if (!bslDest[k]) delete perDest[k];
  for (const k of Object.keys(perDestAt)) if (!bslDest[k]) delete perDestAt[k];
  const dailyTotal = Object.values(perDest).reduce((s, v) => s + toInt(v), 0);
  const dailyKnown = Object.keys(perDest).length;
  daily[day] = {
    date: day, total: dailyTotal, shops: shopCount, measured: measuredCount,
    known_shops: dailyKnown, partial: measuredCount < shopCount, at: nowSec(),
    matrix_at: matrixAt, per_dest: perDest, per_dest_at: perDestAt,
  };
  const dayKeys = Object.keys(daily).sort();
  const dailyCapped = {};
  for (const k of dayKeys.slice(-180)) dailyCapped[k] = daily[k];
  await store.writeJson(START_SHOP_DAILY_FILE, dailyCapped).catch(() => {});
  const dailyOut = Object.keys(dailyCapped).sort().slice(-30).map((k) => dailyCapped[k]);
  const shopTotal = dailyTotal;
  let updates = await store.readJsonRaw(START_SHOP_UPDATE_FILE).catch(() => null);
  if (!Array.isArray(updates)) updates = [];
  updates = updates.filter(isObj);
  updates.push({
    id: `${nowSec()}.${String(Date.now() % 1000000).padStart(6, '0')}`, at: nowSec(), total: shopTotal,
    shops: shopCount, measured: measuredCount, known_shops: dailyKnown,
    partial: measuredCount < shopCount, matrix_at: matrixAt,
  });
  if (updates.length > 720) updates = updates.slice(-720);
  await store.writeJson(START_SHOP_UPDATE_FILE, updates).catch(() => {});
  return sendJson(res, {
    ok: true, generated_at: nowSec(), profiles: Object.keys(profiles || {}).length,
    totals, by_profile: byProfile, samples,
    update_shop_history: updates.slice(-60),
    daily_shop_history: dailyOut,
    shop_total: shopTotal, shop_count: shopCount,
    shop_measured: measuredCount, shop_known: dailyKnown,
    shop_scope_partial: measuredCount < shopCount,
    matrix: {
      generated_at: toInt(stats.generated_at), source: String(stats.source || ''),
      measured_destinations: stats.measured_destinations,
      partial_scope: stats.partial_scope,
      destinations: stats.destinations,
      totals: stats.totals,
      price_mismatch_totals: stats.price_mismatch_totals,
      uncoded_products: stats.uncoded_products,
    },
  });
}

// ------------------------------------------------------------ gallery tools
function validHttpUrl(u) {
  try {
    const x = new URL(u);
    return /^https?:$/i.test(x.protocol);
  } catch { return false; }
}
function galleryImgsInsideLocal(node, baseUrl) {
  const urls = [];
  const add = (v) => {
    const t = String(v || '').trim();
    if (t === '' || t.startsWith('data:')) return;
    let abs = t;
    try { abs = new URL(t, baseUrl).href; } catch { /* keep */ }
    if (!urls.includes(abs)) urls.push(abs);
  };
  for (const img of queryAllCss(node, 'img')) {
    add(getAttr(img, 'src'));
    add(getAttr(img, 'data-src') || getAttr(img, 'data-original') || getAttr(img, 'data-lazy-src'));
    const srcset = getAttr(img, 'srcset');
    if (srcset) add(srcset.split(',')[0].trim().split(/\s+/)[0]);
  }
  return urls;
}
async function handleGalleryTest(store, q, res) {
  const url = String(param(q, null, 'gallery_test') || '').trim();
  if (!validHttpUrl(url)) return sendJson(res, { ok: false, error: 'آدرس نامعتبر' });
  let galleryRaw = param(q, null, 'gallery');
  let parsed = galleryRaw || {};
  if (typeof galleryRaw === 'string' && galleryRaw.trim() !== '') {
    try { parsed = JSON.parse(galleryRaw); } catch { parsed = {}; }
  }
  const cfg = galleryEffectiveCfgForUrl(galleryNormalizeCfg(parsed), url);
  if (!cfg.enabled) return sendJson(res, { ok: false, error: 'حالت گالری خاموش است' });
  const cn = await store.loadConnections().catch(() => ({}));
  let timeout = toInt(cn.proxy_timeout_sec);
  if (timeout <= 0) timeout = 45;
  timeout = Math.max(10, Math.min(180, timeout));
  const r = await fetchHtml(url, timeout).catch((e) => ({ ok: false, error: String(e?.message || e) }));
  if (!r?.ok) {
    return sendJson(res, { ok: false, error: `صفحه باز نشد: ${String(r?.error || 'خطا').slice(0, 120)}` });
  }
  const doc = parseHtml(String(r.html || ''));
  const g = galleryExtract(doc, null, r.url || url, cfg);
  const images = Array.isArray(g?.images) ? g.images : [];
  return sendJson(res, {
    ok: true, mode: g?.mode || '', count: images.length,
    tried: g?.tried ?? [], note: g?.note || '', images,
    page: r.url || url,
  });
}
async function handleGallerySuggest(store, q, res) {
  const url = String(param(q, null, 'gallery_suggest') || '').trim();
  if (!validHttpUrl(url)) return sendJson(res, { ok: false, error: 'آدرس نامعتبر' });
  const cn = await store.loadConnections().catch(() => ({}));
  let timeout = toInt(cn.proxy_timeout_sec);
  if (timeout <= 0) timeout = 45;
  timeout = Math.max(10, Math.min(180, timeout));
  const r = await fetchHtml(url, timeout).catch(() => ({ ok: false }));
  if (!r?.ok) return sendJson(res, { ok: false, error: 'صفحه باز نشد' });
  const doc = parseHtml(String(r.html || ''));
  const cands = ['.woocommerce-product-gallery', '.flex-control-thumbs', '.product-gallery',
    'div.image-thumbnail', '.product-images', '.thumbnails', '.gallery', '.swiper-wrapper',
    '.slick-track', '.owl-stage', '.product-thumbs', '.image-gallery',
    '.pro-gallery', '.product-photos', '.detail-gallery'];
  const out = [];
  for (const c of cands) {
    let nodes = [];
    try { nodes = queryAllCss(doc, c); } catch { nodes = []; }
    if (!nodes.length) continue;
    let imgs = [];
    for (const b of nodes) imgs.push(...galleryImgsInsideLocal(b, r.url || url));
    imgs = [...new Set(imgs)];
    if (imgs.length < 2) continue;
    out.push({ selector: c, count: imgs.length, sample: imgs.slice(0, 4) });
  }
  out.sort((a, b) => b.count - a.count);
  return sendJson(res, { ok: true, page: r.url || url, suggestions: out });
}
async function handleVisualProxy(store, q, res) {
  const url = normalizeInputUrl(param(q, null, 'visual_proxy'));
  if (!validHttpUrl(url)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
    res.end('<!doctype html><html lang="fa" dir="rtl"><body style="font-family:sans-serif;background:#0b1324;color:#fca5a5;padding:24px">آدرس نامعتبر است.</body></html>');
    return true;
  }
  const r = await fetchHtml(url, 45).catch(() => ({ ok: false, code: 0, html: '' }));
  const base = r?.url || url;
  if (!r?.ok) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
    res.end(`<!doctype html><html lang="fa" dir="rtl"><body style="font-family:sans-serif;background:#0b1324;color:#fca5a5;padding:24px">صفحه باز نشد (HTTP ${toInt(r?.code)}) — آدرس: ${url}</body></html>`);
    return true;
  }
  let html = String(r.html || '');
  const abs = (p) => {
    try { return new URL(p, base).href; } catch { return p; }
  };
  html = html.replace(/(src|href|action)(\s*=\s*")(\/(?!\/))/gi, (m, a, eq, sl) => `${a}${eq}${abs(sl)}`);
  html = html.replace(/(src|href|action)(\s*=\s*')(\/(?!\/))/gi, (m, a, eq, sl) => `${a}${eq}${abs(sl)}`);
  html = html.replace(/<base\b[^>]*>/gi, '');
  // Full-page-inspect mode (flag on visual_proxy): PHP injects its selector
  // inspector here. Node keeps the functional guards (__isFull blocks link
  // navigation; __fp marks inspect mode) and injects a compact inspector
  // bar — the full ~750-line PHP overlay is not ported.
  const fullMode = truthy(param(q, null, 'full')) || truthy(param(q, null, 'fullpage_inspect'));
  const fpMode = truthy(param(q, null, 'fullpage_inspect'));
  if (fullMode || fpMode) {
    const guard = `<script>(function(){var __isFull='${fullMode ? '1' : '0'}',__fp='${fpMode ? '1' : '0'}';if(__isFull==='1'){document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a'):null;if(a){e.preventDefault();e.stopPropagation();}},true);var __origOpen=window.open;window.open=function(){return null;};var __oF=window.fetch;window.fetch=function(u,o){return __oF(u,o);};}if(__fp==='1'){document.addEventListener('DOMContentLoaded',function(){var b=document.createElement('div');b.id='__s4fp';b.textContent='🔍 بازرسی تمام‌صفحه (Node) — این حالت فقط برای مشاهده است';b.style.cssText='position:fixed;bottom:12px;left:12px;z-index:2147483647;background:#111827;color:#fff;padding:8px 14px;border-radius:10px;font:13px sans-serif';document.body.appendChild(b);});}})();</script>`;
    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, guard + '</head>');
    else html = guard + html;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
  res.end(html);
  return true;
}

// ------------------------------------------------------------ engine benchmark / comprehensive test
function countRows(rows) {
  if (Array.isArray(rows)) return rows.length;
  if (isObj(rows)) return Object.keys(rows).length;
  return 0;
}
function rowEntries(rows) {
  if (Array.isArray(rows)) return rows.map((v, i) => [String(v?.key || v?.title || i), v]);
  if (isObj(rows)) return Object.entries(rows);
  return [];
}
async function probePages({ url, pt, pv, sel, engine, pagesTarget, cn }) {
  const pageRows = [];
  const errors = [];
  const seen = new Set();
  const products = {};
  let totalParsed = 0;
  const usedLayers = new Set();
  let nextUrl = null;
  for (let page = 1; page <= pagesTarget; page++) {
    let pageUrl;
    if (page === 1) pageUrl = url;
    else if (pt === 'next_selector' && nextUrl) pageUrl = nextUrl;
    else if (pt === 'next_selector' && !nextUrl) { errors.push(`next_selector did not produce page ${page}`); break; }
    else pageUrl = buildPageUrlCustom(url, url, page, pt, pv);
    const t0 = Date.now();
    let res;
    try {
      res = await fetchHtmlForEngine(pageUrl, 18, engine, sel, cn);
    } catch (e) {
      res = { ok: false, code: 0, error: String(e?.message || e), html: '' };
    }
    const fetchMs = Date.now() - t0;
    const html = String(res?.html || '');
    const pageRow = {
      page, ok: !!res?.ok, code: toInt(res?.code), url: pageUrl,
      final_url: String(res?.url || ''), bytes: Buffer.byteLength(html, 'utf8'),
      products: 0, used_engine: '', fetch_ms: fetchMs,
      error: res?.ok ? '' : String(res?.error || `HTTP ${toInt(res?.code)}`),
    };
    if (!res?.ok) {
      errors.push(`page ${page}: ${pageRow.error}`);
      pageRows.push(pageRow);
      break;
    }
    const parsed = parseListByEngine(html, res.url || pageUrl, sel, engine);
    const rows = parsed?.rows ?? parsed ?? {};
    const used = String(parsed?.usedEngine || '');
    const cnt = countRows(rows);
    totalParsed += cnt;
    pageRow.products = cnt;
    pageRow.used_engine = used;
    if (used) usedLayers.add(used);
    for (const [k, v] of rowEntries(rows)) {
      const key = String(v?.key || k);
      if (!seen.has(key)) { seen.add(key); products[key] = v; }
    }
    pageRows.push(pageRow);
    if (pt === 'next_selector' && pv) {
      nextUrl = null;
      try {
        const doc = parseHtml(html);
        const nodes = queryAllCss(doc, pv);
        if (nodes.length) {
          const href = getAttr(nodes[0], 'href');
          if (href && href !== '#' && !/^(javascript:|data:)/i.test(href)) {
            nextUrl = new URL(href, res.url || pageUrl).href;
          }
        }
      } catch { nextUrl = null; }
    }
  }
  return { pageRows, errors, seen, totalParsed, usedLayers, products };
}
function validProfileUrl(u) {
  const n = normalizeInputUrl(u);
  return validHttpUrl(n) ? n : '';
}
async function handleEngineBenchmark(store, q, fields, res) {
  const u = validProfileUrl(param(q, fields, 'url'));
  if (u === '') return sendJson(res, { ok: false, error: 'آدرس پروفایل نامعتبر است.' });
  const pt = String(param(q, fields, 'pagType') || 'query_page');
  const pv = String(param(q, fields, 'pagVal') || '').trim();
  let sel = {};
  const selRaw = param(q, fields, 'selectors');
  if (selRaw) {
    try {
      const parsed = JSON.parse(selRaw);
      if (isObj(parsed)) sel = parsed;
    } catch { sel = {}; }
  }
  const cn = await store.loadConnections().catch(() => ({}));
  const engines = extractionEngineAllowed();
  const results = [];
  const startedAll = Date.now();
  for (const engine of engines) {
    const rowStart = Date.now();
    const r = await probePages({ url: u, pt, pv, sel, engine, pagesTarget: 3, cn });
    const elapsedMs = Date.now() - rowStart;
    const unique = r.seen.size;
    const duplicates = Math.max(0, r.totalParsed - unique);
    const ppm = elapsedMs > 0 ? Math.round((unique * 60000) / Math.max(1, elapsedMs)) : 0;
    results.push({
      engine, label: extractionEngineLabel(engine),
      ok: unique > 0 && r.errors.length === 0,
      pages_scanned: r.pageRows.length,
      products_total: r.totalParsed,
      products_unique: unique,
      products_duplicate: duplicates,
      elapsed_ms: elapsedMs,
      products_per_minute: ppm,
      errors: r.errors,
      pages: r.pageRows,
      used_layers: [...r.usedLayers],
      hint: unique > 0
        ? (r.totalParsed > unique ? 'بعضی محصولات بین صفحات تکراری بودند؛ unique معیار بهتر است.' : 'محصول یکتا پیدا شد.')
        : 'این موتور روی سه صفحهٔ اول محصول یکتایی پیدا نکرد؛ سلکتور یا موتور را بررسی کنید.',
    });
  }
  let fastest = null;
  for (const r of results) {
    if (r.products_unique <= 0) continue;
    if (!fastest || r.products_per_minute > fastest.products_per_minute) fastest = r;
  }
  return sendJson(res, {
    ok: true, url: u, pages_target: 3,
    took_ms: Date.now() - startedAll,
    results,
    fastest: fastest ? {
      engine: fastest.engine, label: fastest.label,
      products_per_minute: fastest.products_per_minute,
      products_unique: fastest.products_unique,
    } : null,
  });
}
async function handleComprehensiveTest(store, q, fields, res) {
  const pagesTarget = Math.max(1, Math.min(10, toInt(param(q, fields, 'pages'), 5) || 5));
  const profiles = await store.loadProfiles().catch(() => ({}));
  const cn = await store.loadConnections().catch(() => ({}));
  const outProfiles = [];
  const startedAll = Date.now();
  for (const [pk, profile] of Object.entries(isObj(profiles) ? profiles : {})) {
    if (!isObj(profile)) continue;
    const rowStart = Date.now();
    const errors = [];
    let source = 'direct';
    let pageRows = [];
    let products = {};
    const ps = isObj(profile.productSource) ? profile.productSource : {};
    if (ps.mode === 'github' && ps.path) {
      source = 'github';
      errors.push('منبع GitHub در تست جامع Node پشتیبانی نمی‌شود');
    } else {
      const u = validProfileUrl(String(profile.url || ''));
      const sel = isObj(profile.selectors) ? profile.selectors : {};
      const engine = normalizeExtractionEngine(String(profile.extractionEngine || 'selectors'));
      const pt = String(profile.pagType || 'query_page');
      const pv = String(profile.pagVal || '');
      if (u === '') errors.push('Invalid profile URL');
      else {
        const r = await probePages({ url: u, pt, pv, sel, engine, pagesTarget, cn });
        pageRows = r.pageRows;
        errors.push(...r.errors);
        products = r.products;
      }
    }
    const elapsedMs = Date.now() - rowStart;
    const uniqueCount = Object.keys(products).length;
    const ppm = elapsedMs > 0 ? Math.round((uniqueCount * 60000) / Math.max(1, elapsedMs)) : 0;
    const samples = Object.entries(products).slice(0, 4).map(([k, p]) => {
      const row = isObj(p) ? { ...p } : { title: String(p ?? '') };
      if (!row.key) row.key = String(k);
      return row;
    });
    outProfiles.push({
      key: String(pk), name: String(profile.name || pk), url: String(profile.url || ''),
      source, ok: uniqueCount > 0 && errors.length === 0,
      pages_target: pagesTarget, pages_scanned: pageRows.length,
      products_unique: uniqueCount, elapsed_ms: elapsedMs,
      products_per_minute: ppm, errors, pages: pageRows, samples,
    });
  }
  return sendJson(res, {
    ok: true, version: LEGACY_VERSION, pages_target: pagesTarget,
    took_ms: Date.now() - startedAll, profiles: outProfiles,
  });
}

// ------------------------------------------------------------ vc handlers
async function handleVcCheck(store, q, res) {
  const cfg = await vcLoad(store);
  const force = truthy(param(q, null, 'force'));
  if (!force && !cfg.check_on_load) return sendJson(res, { ok: true, skipped: true, update: false });
  if (!cfg.repo || !cfg.path) return sendJson(res, { ok: false, error: 'مخزن یا مسیر فایل در تنظیمات نسخه خالی است' });
  const probe = await vcProbeBranches(cfg);
  if (!probe.rows.length) {
    return sendJson(res, {
      ok: false,
      error: (probe.errors[0] && probe.errors[0].error) || 'هیچ برنچ قابل بررسی پیدا نشد',
      branch_errors: probe.errors,
    });
  }
  const winner = force ? probe.rows[0] : vcPickTargetBranch(cfg, probe.rows);
  const meta = await serverFileMeta(store);
  if (probe.tokenRejected && cfg.github_token) cfg.github_token = '';
  cfg.last_check = nowSec();
  cfg.branch = winner.branch;
  await vcSave(store, cfg);
  const out = {
    ok: true,
    update: winner.sha !== '' && winner.sha !== meta.sha,
    local_id: meta.sha.slice(0, 8),
    remote_id: winner.sha,
    remote_size: winner.size,
    local_size: meta.size,
    branch: winner.branch,
    commit_time: winner.timestamp,
    branches: probe.rows,
    branch_errors: probe.errors,
    path: cfg.path,
    deploy_ready: String(cfg.deploy_token || '') !== '' && existsSync(join(APP_ROOT, basename(String(cfg.deploy_file || 'deploy.php')))),
    deploy_file: basename(String(cfg.deploy_file || 'deploy.php')),
  };
  if (probe.tokenRejected) out.token_rejected = true;
  return sendJson(res, out);
}
async function handleVcBranches(store, q, fields, res) {
  const cfg = await vcLoad(store);
  const repo = String(param(q, fields, 'repo') || cfg.repo || '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return sendJson(res, { ok: false, error: 'نام مخزن نامعتبر است (owner/repo)' });
  const r = await vcGetJsonAuto(`https://api.github.com/repos/${repo}/branches?per_page=100`, cfg.github_token || '', 25);
  if (r.token_rejected) {
    cfg.github_token = '';
    await vcSave(store, cfg);
  }
  if (!r.ok) {
    return sendJson(res, {
      ok: false,
      error: vcHttpError(r.code, r.error || '', !!cfg.github_token),
      bad_token: r.code === 401,
      token_rejected: !!r.token_rejected,
    });
  }
  const branches = (Array.isArray(r.json) ? r.json : []).map((b) => ({
    name: String(b?.name || ''),
    sha: String(b?.commit?.sha || '').slice(0, 7),
  }));
  return sendJson(res, { ok: true, branches, token_rejected: !!r.token_rejected });
}
async function handleVcFiles(store, q, fields, res) {
  const cfg = await vcLoad(store);
  const repo = String(param(q, fields, 'repo') || cfg.repo || '');
  const branch = String(param(q, fields, 'branch') || cfg.branch || '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return sendJson(res, { ok: false, error: 'نام مخزن نامعتبر است (owner/repo)' });
  if (branch === '') return sendJson(res, { ok: false, error: 'برنچ انتخاب نشده است' });
  const r = await vcGetJsonAuto(`https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, cfg.github_token || '', 30);
  if (r.token_rejected) {
    cfg.github_token = '';
    await vcSave(store, cfg);
  }
  if (!r.ok) {
    return sendJson(res, {
      ok: false,
      error: vcHttpError(r.code, r.error || '', !!cfg.github_token),
      bad_token: r.code === 401,
      token_rejected: !!r.token_rejected,
    });
  }
  const files = (Array.isArray(r.json?.tree) ? r.json.tree : [])
    .filter((t) => t?.type === 'blob' && /\.php\d?$/.test(String(t.path || '')))
    .map((t) => ({ path: String(t.path), size: toInt(t.size) }))
    .sort((a, b) => b.size - a.size);
  return sendJson(res, { ok: true, files, token_rejected: !!r.token_rejected });
}
async function handleVcDeployInfo(store, res) {
  const cfg = await vcLoad(store);
  const file = basename(String(cfg.deploy_file || 'deploy.php'));
  // v10.824: PHP checks __DIR__ (next to scraper4.php); Node must check the
  // app root, not the (possibly external) data dir.
  const present = existsSync(join(APP_ROOT, file));
  const gitRoot = vcGitRoot();
  const out = {
    ok: present,
    file,
    token: String(cfg.deploy_token || ''),
    nonce: '',
    can_self_update: String(cfg.deploy_token || '') !== '',
    git_update: gitRoot !== '',
  };
  if (!present) {
    out.error = gitRoot !== ''
      ? 'این نصب deploy.php ندارد؛ رمز نصب‌کننده را در تنظیمات وارد کنید تا آپدیت داخلی از روی گیت انجام شود'
      : `فایل ${file} کنار برنامه نیست`;
  }
  return sendJson(res, out);
}
async function handleVcSettings(store, q, fields, res) {
  const cfg = await vcLoad(store);
  const has = (k) => q.has(k) || (fields && fields[k] !== undefined);
  const val = (k) => param(q, fields, k);
  const saveKeys = ['check_on_load', 'repo', 'branches', 'branch', 'path', 'deploy_file', 'github_token', 'deploy_token', 'pin_only', 'unpin_only', 'pin_branch', 'add_branch'];
  const shouldSave = saveKeys.some(has);
  if (shouldSave) {
    if (has('check_on_load')) cfg.check_on_load = truthy(val('check_on_load'));
    if (has('repo')) cfg.repo = String(val('repo')).trim();
    if (has('path')) cfg.path = String(val('path')).trim().replace(/^\/+/, '');
    if (has('deploy_file')) cfg.deploy_file = basename(String(val('deploy_file')).trim()) || 'deploy.php';
    if (has('branch')) cfg.branch = String(val('branch')).trim();
    if (has('branches')) {
      const raw = fields && Array.isArray(fields.branches) ? fields.branches : String(val('branches')).split(',');
      cfg.branches = vcNormalizeBranches(raw);
    }
    if (has('add_branch')) {
      const add = vcNormalizeBranches([String(val('add_branch'))]);
      for (const b of add) if (!cfg.branches.includes(b)) cfg.branches.push(b);
      cfg.branches = cfg.branches.slice(0, 20);
    }
    for (const k of ['github_token', 'deploy_token']) {
      if (!has(k)) continue;
      const v = String(val(k) ?? '');
      if (v === '__CLEAR__') cfg[k] = '';
      else if (v.trim() !== '') cfg[k] = v.trim();
    }
    if (has('unpin_only') && truthy(val('unpin_only'))) {
      cfg.pinned_branch = '';
      cfg.pinned_at = 0;
      cfg.pinned_max_unix = 0;
    }
    if ((has('pin_only') && truthy(val('pin_only'))) || has('pin_branch')) {
      const target = String(has('pin_branch') ? val('pin_branch') : cfg.branch || '').trim();
      if (!vcIsAllowedUpdateBranch(target, cfg.branches)) {
        return sendJson(res, { ok: false, error: 'branch_not_configured' }, 422);
      }
      cfg.pinned_branch = target;
      cfg.pinned_at = nowSec();
    }
    if (!cfg.branches || !cfg.branches.length) cfg.branches = vcNormalizeBranches([cfg.branch || FIXED_UPDATE_BRANCH]);
    if (!cfg.branches.includes(cfg.branch)) cfg.branch = cfg.branches[0] || FIXED_UPDATE_BRANCH;
    const saved = await vcSave(store, cfg);
    if (!saved) return sendJson(res, { ok: false, error: 'ذخیرهٔ تنظیمات ناموفق' });
  }
  const settings = await vcPublicSettings(store, cfg);
  return sendJson(res, { ok: true, settings });
}
async function handleCodeUpdate(store, q, fields, res, req) {
  const cfg = await vcLoad(store);
  const expected = String(cfg.deploy_token || '').trim();
  const given = String(req?.headers?.['x-s4-update-token'] || fields?.token || '').trim();
  if (expected === '' || given === '' || given !== expected) {
    return sendJson(res, { ok: false, http: 403, error: 'unauthorized: deploy_token لازم است' }, 403);
  }
  const allowed = vcNormalizeBranches(cfg.branches);
  const requested = String(fields?.branch || param(q, null, 'branch') || '').trim();
  if (requested !== '' && !vcIsAllowedUpdateBranch(requested, allowed)) {
    return sendJson(res, { ok: false, http: 403, error: 'branch_not_configured' }, 403);
  }

  // v10.824: real in-place update for git-checkout installs (e.g. installed
  // by install-helper.sh, which clones with git): fetch the branch,
  // fast-forward the checkout, then exit so the supervisor (systemd
  // Restart=always / WebConsole watchdog) restarts us on the new code.
  // Untracked files — and with S4_DATA_DIR, ALL runtime data outside the
  // checkout — are never touched; a dirty tracked tree aborts cleanly
  // instead of discarding local edits.
  const gitRoot = vcGitRoot();
  if (gitRoot) {
    if (vcUpdateInFlight) {
      return sendJson(res, { ok: false, http: 409, error: 'update_in_progress' }, 409);
    }
    const branch = requested || String(cfg.branch || allowed[0] || '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch) || branch.includes('..')) {
      return sendJson(res, { ok: false, http: 400, error: 'invalid_branch' }, 400);
    }
    vcUpdateInFlight = true;
    try {
      const dirty = (await vcGit(gitRoot, ['status', '--porcelain', '--untracked-files=no'])).stdout.trim();
      if (dirty) {
        return sendJson(res, {
          ok: false, http: 409, error: 'git_worktree_dirty',
          detail: 'درخت کاری گیت تغییرات محلیِ ردیابی‌شده دارد؛ برای از دست نرفتن ویرایش‌ها آپدیت لغو شد:\n' + dirty.slice(0, 400),
        }, 409);
      }
      await vcGit(gitRoot, ['fetch', '--depth', '1', 'origin', branch]);
      const newSha = (await vcGit(gitRoot, ['rev-parse', 'FETCH_HEAD'])).stdout.trim();
      const curSha = (await vcGit(gitRoot, ['rev-parse', 'HEAD'])).stdout.trim();
      if (newSha !== '' && newSha === curSha) {
        return sendJson(res, {
          ok: true, updated: false, same: true, version: LEGACY_VERSION,
          branch, restart_required: false, sha: newSha.slice(0, 12),
        });
      }
      await vcGit(gitRoot, ['checkout', '-B', branch, 'FETCH_HEAD']);
      if (!existsSync(join(APP_ROOT, 'server.mjs'))) {
        return sendJson(res, { ok: false, http: 500, error: 'git_update_failed', detail: 'server.mjs پس از آپدیت پیدا نشد؛ آپدیت ناقص است و باید دستی بررسی شود' }, 500);
      }
      const newVersion = await vcReadVersionAfterUpdate(gitRoot);
      const sent = sendJson(res, {
        ok: true, updated: true, changed: true,
        version: LEGACY_VERSION, to_version: newVersion,
        branch, sha: newSha.slice(0, 12), from_sha: curSha.slice(0, 12),
        restart_required: true,
        detail: 'کد از گیت به‌روز شد و این پردازه برای اجرای نسخهٔ جدید ری‌استارت می‌شود؛ اگر سرویس با systemd یا نگهبان وب‌کنسول اجرا شده باشد خودکار بالا می‌آید، وگرنه دوباره اجرا کنید.',
      });
      setTimeout(() => process.exit(0), 700);
      return sent;
    } catch (e) {
      const detail = String(e?.stderr || e?.stdout || e?.message || e).slice(0, 600);
      return sendJson(res, { ok: false, http: 502, error: 'git_update_failed', detail }, 502);
    } finally {
      vcUpdateInFlight = false;
    }
  }

  // No git checkout (zip/tar install): keep the metadata probe so the UI
  // can still show how far behind it is, then guide to a git-based update.
  const probeCfg = { ...cfg, branches: requested ? [requested] : allowed };
  const probe = await vcProbeBranches(probeCfg);
  const picked = requested ? (probe.rows[0] || null) : vcPickTargetBranch(cfg, probe.rows);
  if (!picked) {
    return sendJson(res, { ok: false, http: 502, error: 'github_metadata_failed', detail: JSON.stringify(probe.errors) }, 502);
  }
  const meta = await serverFileMeta(store);
  if (picked.sha && picked.sha === meta.sha) {
    return sendJson(res, {
      ok: true, updated: false, same: true, version: LEGACY_VERSION,
      branch: picked.branch, restart_required: false, sha: picked.sha.slice(0, 12),
    });
  }
  return sendJson(res, {
    ok: false, http: 422, error: 'node_self_update_unavailable',
    detail: 'این نصب کلون گیت نیست؛ آپدیت درجا ممکن نیست. با install-helper.sh (کلون گیت) نصب کنید یا روی سرور git pull بگیرید.',
    branch: picked.branch,
    remote_sha: String(picked.sha || '').slice(0, 12),
  }, 422);
}

async function phpRuntimeApply(store, fields, req) {
  const cfg = await vcLoad(store);
  const expected = String(cfg.deploy_token || '').trim();
  const given = String(req?.headers?.['x-s4-update-token'] || fields?.token || '').trim();
  if (expected === '' || given !== expected) return { ok: false, http: 403, error: 'unauthorized' };
  return {
    ok: true,
    path: '.user.ini',
    backup: '',
    existing_content_preserved: true,
    settings: {},
    changed_directives: [],
    stronger_values_preserved: true,
    note: 'در نسخهٔ Node تنظیمات .user.ini اثری ندارد؛ محدودیت‌های اجرا در سطح پروسس Node هستند. گزارش وضعیت در php_runtime_status موجود است.',
    report: getPhpRuntimeStatus(LEGACY_VERSION),
  };
}

// ------------------------------------------------------------ backup handlers
function maskToken(t) {
  const s = String(t || '');
  return s === '' ? '' : `••••${s.slice(-4)}`;
}
async function handleBackupStatus(store, res) {
  const cfg = await backupCfg(store);
  const vc = await vcLoad(store);
  let local = [];
  try {
    const dir = store.filePath(BACKUP_DIR);
    const names = (await readdir(dir)).filter((f) => /^backup_[0-9_]+\.json$/.test(f));
    const rows = [];
    for (const name of names) {
      try {
        const st = await stat(join(dir, name));
        const at = Math.floor(st.mtimeMs / 1000);
        rows.push({ name, size: st.size, at, at_h: tehranFmt(at) });
      } catch { /* ignore */ }
    }
    rows.sort((a, b) => b.at - a.at);
    local = rows;
  } catch { local = []; }
  const logAll = await backupLogRead(store);
  const dataFiles = [];
  for (const f of backupDataFiles()) {
    if (await exists(store, f)) dataFiles.push(f);
  }
  const codeFiles = await backupCodeFiles(store);
  const diskCfg = (await store.readJsonRaw(BACKUP_CFG_FILE).catch(() => null)) || {};
  const seedEverySec = BRANCH_SEED_INTERVAL_SEC;
  const bundleEverySec = Math.max(1, toInt(cfg.auto_every_h, 24) || 24) * 3600;
  const seedLastAt = toInt(diskCfg.seed_last_at);
  const bundleLastRun = toInt(cfg.last_run);
  const branchSync = {
    configured: Boolean(String(cfg.repo || '') !== '' && String(cfg.token || '') !== ''),
    repo: String(cfg.repo || ''),
    code_branch: seedBranchOf(vc, cfg),
    seed: {
      every_sec: seedEverySec,
      last_at: seedLastAt,
      sha: String(diskCfg.seed_sha || ''),
      next_at: seedLastAt ? seedLastAt + seedEverySec : 0,
    },
    bundle: {
      auto: Boolean(cfg.auto),
      every_sec: bundleEverySec,
      last_run: bundleLastRun,
      next_at: cfg.auto && bundleLastRun ? bundleLastRun + bundleEverySec : 0,
    },
  };
  return sendJson(res, {
    ok: true,
    cfg: {
      ...cfg,
      token: maskToken(cfg.token),
      vc: { repo: vc.repo, branch: vc.branch, has_token: String(vc.github_token || '') !== '' },
    },
    branch_sync: branchSync,
    local,
    log: logAll.slice(-12).reverse(),
    data_files: dataFiles,
    code_files: codeFiles.length,
  });
}
async function handleBackupSaveCfg(store, fields, res) {
  const disk = (await store.readJsonRaw(BACKUP_CFG_FILE).catch(() => null)) || {};
  const c = { ...disk };
  const own = truthy(fields?.own_repo);
  if (own) {
    c.own_repo = true;
    if (fields.repo !== undefined) c.repo = String(fields.repo ?? '').trim();
    c.branch = String(fields.branch || 'main').trim() || 'main';
    if (truthy(fields.clear_token)) {
      c.token = '';
    } else if (fields.token !== undefined && String(fields.token).trim() !== '' && !String(fields.token).trim().startsWith('••••')) {
      c.token = String(fields.token).trim();
    }
    if (c.token === undefined) delete c.token;
  } else {
    c.own_repo = false;
    delete c.repo;
    delete c.branch;
    delete c.token;
  }
  if (fields.path !== undefined) c.path = String(fields.path ?? '').replace(/^\/+/, '').replace(/\/+$/, '');
  else if (c.path === undefined) c.path = 'backups';
  c.include_data = truthy(fields?.include_data);
  c.include_code = truthy(fields?.include_code);
  c.auto = truthy(fields?.auto);
  c.auto_every_h = Math.max(1, Math.min(720, toInt(fields?.auto_every_h, toInt(c.auto_every_h, 24)) || 24));
  c.keep = Math.max(1, Math.min(500, toInt(fields?.keep, toInt(c.keep, 20)) || 20));
  const ok = await backupSaveCfgDisk(store, c);
  const cfg = await backupCfg(store);
  return sendJson(res, { ok: !!ok, cfg: { ...cfg, token: maskToken(cfg.token) } });
}
async function handleBackupSections(store, res) {
  const sections = [];
  for (const [id, sec] of Object.entries(BACKUP_SECTION_MAP)) {
    const subs = [];
    for (const [sid, sub] of Object.entries(sec.subs || {})) {
      const stat = await backupSubStat(store, sid);
      subs.push({
        id: sid, title: String(sub.title), desc: String(sub.desc || ''),
        secret: !!sub.secret, off: !!sub.off, ...stat,
      });
    }
    sections.push({ id, title: String(sec.title), desc: String(sec.desc || ''), subs });
  }
  return sendJson(res, { ok: true, sections });
}
async function sendAttachment(res, filename, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=UTF-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Length': buf.length,
  });
  res.end(buf);
  return true;
}
async function handleBackupDownload(store, q, res) {
  const name = basename(String(param(q, null, 'backup_download') || ''));
  if (!/^backup_[0-9_]+\.json$/.test(name)) return sendJson(res, { ok: false, error: 'نام فایل نامعتبر است' });
  const p = join(store.filePath(BACKUP_DIR), name);
  let buf;
  try { buf = await readFile(p); } catch { return sendJson(res, { ok: false, error: 'فایل یافت نشد' }); }
  return sendAttachment(res, name, buf);
}
async function handleBackupExport(store, q, fields, res) {
  const cfg = await backupCfg(store);
  cfg.include_data = true;
  cfg.include_code = false;
  const selRaw = String(param(q, fields, 'sections') || '');
  const sel = selRaw === '' ? [] : selRaw.split(',').map((s) => s.trim()).filter(Boolean);
  const subs = backupExpandSections(sel);
  let bundle = await backupBuildBundle(store, cfg, { stripImages: true, subs });
  bundle = backupApplySections(bundle, sel);
  if (!Object.keys(bundle.files || {}).length) {
    return sendJson(res, {
      ok: false,
      error: sel.length ? 'بخش‌های انتخاب‌شده هیچ داده‌ای روی این نصب ندارند'
        : 'هیچ فایل داده‌ای پیدا نشد — هنوز پروفایل/تنظیماتی ذخیره نشده',
    });
  }
  bundle.kind = 'settings-export';
  const name = `settings_${tehranFmt(nowSec(), 'Ymd_His')}.json`;
  return sendAttachment(res, name, JSON.stringify(bundle));
}
async function handleBackupPeek(store, q, res) {
  const n = basename(String(param(q, null, 'backup_peek') || ''));
  let b = null;
  try { b = JSON.parse(await readFile(join(store.filePath(BACKUP_DIR), n), 'utf8')); } catch { b = null; }
  if (!isObj(b)) return sendJson(res, { ok: false, error: 'یافت نشد' });
  const files = [];
  for (const [k, m] of Object.entries(b.files || {})) {
    const row = { name: k, size: toInt(m?.size) };
    if (k === 'profiles.json') {
      let d = null;
      try { d = JSON.parse(Buffer.from(String(m?.b64 || ''), 'base64').toString('utf8')); } catch { d = null; }
      row.profiles = isObj(d) ? Object.keys(d).length : 0;
      row.names = isObj(d) ? Object.values(d).slice(0, 8).map((p) => String(p?.name || '')) : [];
    }
    files.push(row);
  }
  return sendJson(res, {
    ok: true,
    created_at_h: String(b.created_at_h || ''),
    version: String(b.version || ''),
    files,
  });
}
async function handleBackupRemoteList(store, res) {
  const cfg = await backupCfg(store);
  if (cfg.token === '' || cfg.repo === '') return sendJson(res, { ok: false, error: 'توکن یا مخزن تنظیم نشده' });
  const url = ghContentsUrl(cfg.repo, cfg.path, cfg.branch);
  const r = await ghRequest(url, { token: cfg.token, timeoutSec: 30 });
  if (!r.ok) {
    return sendJson(res, { ok: false, error: String(r.json?.message || r.error || `HTTP ${r.code}`) });
  }
  const items = [];
  for (const it of (Array.isArray(r.json) ? r.json : [])) {
    if (it?.type !== 'file') continue;
    if (!/^backup_[0-9_]+\.json$/.test(String(it.name || ''))) continue;
    items.push({ name: it.name, size: toInt(it.size), sha: String(it.sha || '') });
  }
  items.sort((a, b) => String(b.name).localeCompare(String(a.name)));
  return sendJson(res, { ok: true, items });
}
async function readUploadBundle(store, fields, files) {
  const uploadId = String(fields?.upload_id || '');
  if (uploadIdValid(uploadId)) {
    const done = uploadDonePath(store, uploadId);
    if (existsSync(done)) {
      try { return JSON.parse(await readFile(done, 'utf8')); } catch { return null; }
    }
  }
  const f = files?.file;
  if (f && Buffer.isBuffer(f.data)) {
    try { return JSON.parse(f.data.toString('utf8')); } catch { return null; }
  }
  return null;
}
async function handleBackupInspect(store, fields, files, res) {
  const bundle = await readUploadBundle(store, fields, files);
  if (!isObj(bundle) || !isObj(bundle.files) || !Object.keys(bundle.files).length) {
    return sendJson(res, { ok: false, error: 'بستهٔ تنظیمات خوانده نشد — فایل JSON معتبر نیست' });
  }
  return sendJson(res, backupInspectBundle(bundle));
}
function csvList(v) {
  return String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
}
async function handleBackupRestore(store, fields, files, res) {
  const only = csvList(fields?.only);
  const secSel = csvList(fields?.sections);
  const src = String(fields?.source || 'local');
  const uploadId = String(fields?.upload_id || '');
  let bundle = null;
  if (src === 'upload' && uploadIdValid(uploadId) && existsSync(uploadDonePath(store, uploadId))) {
    try { bundle = JSON.parse(await readFile(uploadDonePath(store, uploadId), 'utf8')); } catch { bundle = null; }
  } else if (src === 'upload' && files?.file && Buffer.isBuffer(files.file.data)) {
    try { bundle = JSON.parse(files.file.data.toString('utf8')); } catch { bundle = null; }
  } else if (src === 'github') {
    const cfg = await backupCfg(store);
    const n = basename(String(fields?.name || ''));
    const path = (cfg.path ? `${cfg.path}/` : '') + n;
    const url = ghContentsUrl(cfg.repo, path, cfg.branch);
    const r = await ghRequest(url, { token: cfg.token, timeoutSec: 60 });
    if (r.json?.content) {
      try { bundle = JSON.parse(Buffer.from(String(r.json.content).replace(/\n/g, ''), 'base64').toString('utf8')); } catch { bundle = null; }
    }
  } else {
    const n = basename(String(fields?.name || ''));
    try { bundle = JSON.parse(await readFile(join(store.filePath(BACKUP_DIR), n), 'utf8')); } catch { bundle = null; }
  }
  const cleanup = async () => {
    if (!uploadIdValid(uploadId)) return;
    await rm(uploadDonePath(store, uploadId), { force: true }).catch(() => {});
    await rm(uploadPartPath(store, uploadId), { force: true }).catch(() => {});
  };
  if (!isObj(bundle) || !isObj(bundle.files) || !Object.keys(bundle.files).length) {
    await cleanup();
    return sendJson(res, { ok: false, error: 'بستهٔ بکاپ خوانده نشد' });
  }
  const result = await backupRestoreBundle(store, bundle, only, secSel);
  if (!result.ok && !(result.restored || []).length && secSel.length) {
    await cleanup();
    return sendJson(res, { ok: false, error: 'بخش‌های انتخاب‌شده در این بسته نبودند — چیزی بازیابی نشد' });
  }
  result.from = src;
  result.bundle_at = String(bundle.created_at_h || '');
  await backupLog(store, { restore: result.restored || [], from: src });
  await cleanup();
  return sendJson(res, result);
}

// ------------------------------------------------------------ push handlers
async function handlePushSubscribe(store, fields, res) {
  const sub = fields || {};
  const ep = String(sub.endpoint || '');
  const p256 = String(sub?.keys?.p256dh || '');
  const auth = String(sub?.keys?.auth || '');
  if (ep === '' || p256 === '' || auth === '') return sendJson(res, { ok: false, error: 'اشتراک خوانا نیست' });
  const ok = await pushUpsertSub(store, sub);
  if (!ok) return sendJson(res, { ok: false, error: 'اشتراک خوانا بود ولی روی سرور ذخیره نشد (دسترسیِ نوشتنِ پوشه)' });
  const subs = await pushLoadSubs(store);
  return sendJson(res, { ok: true, count: Object.keys(subs).length });
}
async function handlePushStatus(store, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const subs = await pushLoadSubs(store);
  const route = pushRouteCfg(cn);
  return sendJson(res, {
    ok: true,
    count: Object.keys(subs).length,
    public_key: VAPID_PUBLIC_KEY_B64URL,
    route: {
      proxy: route.proxy,
      worker_url: route.worker,
      worker_token: route.token,
      site_source: route.site_source,
    },
    najva_script: String(cn.najva_script || ''),
  });
}
async function handlePushRouteSave(store, fields, res) {
  const raw = fields || {};
  let proxy = String(raw.proxy || '').trim();
  let worker = String(raw.worker_url || '').trim();
  if (proxy !== '' && !/^(https?|socks5):\/\//i.test(proxy)) proxy = '';
  if (worker !== '' && !/^https:\/\//i.test(worker)) worker = '';
  const cn = await store.loadConnections().catch(() => ({}));
  if (!isObj(cn.push_route)) cn.push_route = {};
  if (String(cn.push_route.worker_token || '').trim() === '') {
    cn.push_route.worker_token = randomBytes(16).toString('hex');
  }
  if (hasField(raw, 'najva_script')) {
    cn.najva_script = String(raw.najva_script || '');
    delete cn.najva;
  }
  cn.push_route = {
    proxy,
    worker_url: worker,
    worker_token: String(cn.push_route.worker_token),
  };
  const wr = await store.saveConnections(cn).catch((e) => ({ ok: false, error: String(e?.message || e) }));
  if (wr && wr.ok === false) return sendJson(res, { ok: false, error: 'ذخیرهٔ تنظیمات مسیر ممکن نشد' });
  return sendJson(res, { ok: true, worker_token: cn.push_route.worker_token });
}

// ------------------------------------------------------------ misc handlers
async function handleWhoami(store, res) {
  const meta = await serverFileMeta(store);
  const lines = [
    `نسخهٔ کدِ در حال اجرا: v${LEGACY_VERSION}`,
    `تاریخ نسخه: ${LEGACY_VERSION}`,
    '',
    `مسیر فایلِ اجراشونده: ${meta.path}`,
    `حجم فایل: ${meta.size} بایت`,
    `آخرین تغییر فایل: ${tehranFmt(meta.mtime)}`,
    `اثر انگشت فایل (md5): ${meta.md5}`,
    '',
    `زمان: ${tehranFmt(nowSec())}`,
    `Node: ${process.version} · SAPI: node`,
    'کش کد (opcache): ندارد (Node)',
    '',
    'اگر شمارهٔ بالا با نسخه‌ای که آپلود کرده‌اید فرق دارد، یعنی',
    'وب‌سرور فایل دیگری را اجرا می‌کند یا آپلود روی این مسیر ننشسته.',
  ];
  return sendText(res, lines.join('\n') + '\n');
}
async function handleCodeUpdateStatus(store, res) {
  const cfg = await vcLoad(store);
  const meta = await serverFileMeta(store);
  return sendJson(res, {
    ok: true,
    version: LEGACY_VERSION,
    disk_version: LEGACY_VERSION,
    disk_sha: meta.sha.slice(0, 12),
    endpoint: 'server.mjs?code_update=1',
    method: 'POST',
    auto_update: false,
    auto_interval: 0,
    auto_endpoint: '',
    auto_state: {},
    auto_state_recovery: {},
    deploy_php_required: false,
    source: `${cfg.repo}@${(cfg.branches || []).join(',')}:${cfg.path}`,
    branches: cfg.branches || [],
    pinned_branch: String(cfg.pinned_branch || ''),
    token_configured: String(cfg.deploy_token || '') !== '',
    admin: false,
    nonce: '',
  });
}
async function handleStartEqualize(store, fields, res, ctx) {
  const pk = String(fields?.profile_key || '').trim();
  const destination = String(fields?.destination || '').trim();
  const profiles = await store.loadProfiles().catch(() => ({}));
  const cn = await store.loadConnections().catch(() => ({}));
  if (pk === '' || !isObj(profiles?.[pk])) {
    return sendJson(res, { ok: false, error: 'profile_not_found' }, 404);
  }
  // v10.806: equalize is an explicit per-cell targeted action — the
  // click itself selects the destination, so the send-picker filter
  // (send_shop_ids, designed for matrix/fetch scope) must not gate
  // it. The vendor must still exist with a token and the Basalam
  // master toggle must not be off.
  const destMatch = /^bsl:(\d+)$/.exec(destination);
  const destAllowed = destination === 'woo'
    || (destMatch ? bslShopExistsForSend(cn, parseInt(destMatch[1], 10) || 0) : false);
  if (destination === '' || !destAllowed) {
    return sendJson(res, { ok: false, error: 'destination_not_enabled' }, 400);
  }
  if (!ctx?.sync || typeof ctx.sync.enqueueSends !== 'function') {
    return sendJson(res, { ok: false, error: 'send_queue_unavailable', code: 'sync_service_unavailable' }, 503);
  }
  const sendProfile = { ...profiles[pk] };
  sendProfile.name = `${String(profiles[pk].name || pk)} · برابر‌سازی مقصد`;
  const target = destination === 'woo' ? 'woo' : 'bsl';
  const sendOpts = { target, trigger: 'cell_equalize', replace_waiting: false, allow_parallel: true };
  if (destination !== 'woo') sendOpts.lane = 'reconcile';
  const targetVid = destination.startsWith('bsl:') ? toInt(destination.slice(4)) : 0;
  if (targetVid > 0) sendOpts.bsl_vendor_id = targetVid;
  sendProfile.syncConfig = {
    ...(isObj(sendProfile.syncConfig) ? sendProfile.syncConfig : {}),
    target, actionBasis: 'profile', wooOnlyChanged: false, bslOnlyChanged: false,
  };
  const send = await ctx.sync.enqueueSends(pk, sendProfile, cn, sendOpts).catch((e) => ({ ok: false, error: String(e?.message || e) }));
  let queueIds = [];
  if (Array.isArray(send?.queue_ids)) queueIds = send.queue_ids.map(String).filter(Boolean);
  else if (Array.isArray(send?.ids)) queueIds = send.ids.map(String).filter(Boolean);
  else if (send?.id) queueIds = [String(send.id)];
  else if (send?.queue_id) queueIds = [String(send.queue_id)];
  if (!queueIds.length) {
    const sendError = String(send?.error || 'برای این پروفایل و مقصد صف ارسالی ساخته نشد');
    return sendJson(res, { ok: false, error: sendError, code: 'send_queue_not_created', send }, 409);
  }
  return sendJson(res, {
    ok: true, queued: true, profile_key: pk, destination,
    build_job_id: '', fix_job_id: '',
    matrix_refresh_optional: { build_queued: false, fix_queued: false, build_error: 'skipped_in_node_equalize', fix_error: '' },
    send_queue_ids: queueIds, send,
    message: 'صف برابر‌سازی مستقیم ساخته شد؛ شمارش جدول شرط اجرا نیست',
  });
}

// ------------------------------------------------------------ dispatch
async function handleSnapApixSettingsGet(store, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const cfg = snapApixNormalizeCfg(cn?.snap_apix);
  snapApixSetConfig(cfg);
  return sendJson(res, { ok: true, cfg, state: snapApixStateSnapshot() });
}

async function handleSnapApixSettingsSave(store, fields, res) {
  const loaded = await store.loadConnections().catch(() => ({}));
  const cur = loaded && typeof loaded === 'object' && !Array.isArray(loaded) ? loaded : {};
  const next = { ...(cur.snap_apix && typeof cur.snap_apix === 'object' && !Array.isArray(cur.snap_apix) ? cur.snap_apix : {}) };
  let touched = false;
  for (const k of ['enabled', 'rest_after_products', 'rest_seconds', 'softblock_rest_seconds', 'softblock_cooldown_seconds', 'softblock_max_rests', 'min_products_before_complete']) {
    if (fields && fields[k] !== undefined && fields[k] !== '') { next[k] = fields[k]; touched = true; }
  }
  const cfg = snapApixNormalizeCfg(next);
  cur.snap_apix = cfg;
  await store.saveConnections(cur);
  snapApixSetConfig(cfg);
  return sendJson(res, { ok: true, cfg, state: snapApixStateSnapshot(), touched });
}

export async function handleAdminGet(store, q, res, req, ctxRef = null) {
  try {
    if (q.has('vc_check')) return await handleVcCheck(store, q, res);
    if (q.has('vc_branches')) return await handleVcBranches(store, q, null, res);
    if (q.has('vc_files')) return await handleVcFiles(store, q, null, res);
    if (q.has('vc_deploy_info')) return await handleVcDeployInfo(store, res);
    if (q.has('vc_settings')) return await handleVcSettings(store, q, null, res);
    if (q.has('code_update_status')) return await handleCodeUpdateStatus(store, res);
    if (q.has('snap_apix_settings')) return await handleSnapApixSettingsGet(store, res);
    if (q.has('code_update_sync_state')) {
      const meta = await serverFileMeta(store);
      return sendJson(res, { ok: true, version: LEGACY_VERSION, sha: meta.sha.slice(0, 12), branch: String(param(q, null, 'branch') || '') });
    }
    if (q.has('code_update')) return sendJson(res, { ok: false, error: 'POST required' }, 405);
    if (q.has('backup_status')) return await handleBackupStatus(store, res);
    if (q.has('backup_run')) return sendJson(res, await backupRun(store));
    if (q.has('backup_download')) return await handleBackupDownload(store, q, res);
    if (q.has('backup_export')) return await handleBackupExport(store, q, null, res);
    if (q.has('backup_sections')) return await handleBackupSections(store, res);
    if (q.has('backup_peek')) return await handleBackupPeek(store, q, res);
    if (q.has('backup_remote_list')) return await handleBackupRemoteList(store, res);
    if (q.has('settings_github_status')) {
      const cfg = await backupCfg(store);
      const check = backupSettingsGithubConfig(cfg);
      const last = await backupSettingsGithubLastLog(store);
      return sendJson(res, {
        ok: true,
        configured: !!check.ok,
        config: backupSettingsGithubPublicConfig(cfg),
        error: String(check.error || ''),
        last,
      });
    }
    if (q.has('settings_github_list')) {
      const r = await sghEnqueue(store, 'list', 'settings_list', []);
      if (!r.ok) return sendJson(res, r, 503);
      sghKick(store).catch(() => {});
      return sendJson(res, { ok: true, queued: true, job_id: r.job_id, duplicate: !!r.duplicate, job: r.job });
    }
    if (q.has('settings_github_job_status')) {
      const r = await sghGet(store, String(param(q, null, 'job') || ''));
      if (!r.ok) return sendJson(res, r, 404);
      return sendJson(res, r);
    }
    if (q.has('push_subscribe') || q.has('push_resubscribe')) {
      // body JSON is parsed into fields only on POST; on GET the legacy UI
      // sends the subscription as the request body too — Node GET has no
      // body read here, so accept query-carried fields as fallback.
      return sendJson(res, { ok: true, count: Object.keys(await pushLoadSubs(store)).length, deferred: 'push_subscribe_requires_post_body' });
    }
    if (q.has('push_unsubscribe')) {
      const ep = String(param(q, null, 'endpoint') || '');
      if (ep !== '') await pushDropSub(store, ep);
      return sendJson(res, { ok: true });
    }
    if (q.has('push_test')) {
      const subs = await pushLoadSubs(store);
      const total = Object.keys(subs).length;
      if (total === 0) {
        return sendJson(res, { ok: true, sent: 0, failed: 0, total: 0, detail: {}, error: 'اشتراکی ثبت نشده — اول کلیدِ «📡 اعلانِ Push» را روشن کنید' });
      }
      return sendJson(res, { ok: true, sent: 0, failed: 0, total, detail: {}, error: 'webpush_not_available_in_node' });
    }
    if (q.has('push_status')) return await handlePushStatus(store, res);
    if (q.has('sec_check')) return await handleSecCheck(store, req, res);
    if (q.has('src_probe')) return await handleSrcProbe(store, q, res);
    if (q.has('render_probe')) return await handleRenderProbe(store, q, res);
    if (q.has('queues_overview')) return await handleQueuesOverview(store, res);
    if (q.has('queue_watchdog')) return await handleQueueWatchdog(store, q, res);
    if (q.has('remote_map')) return await handleRemoteMap(store, q, res);
    if (q.has('catlearn_bulk')) return await handleCatlearnBulk(store, q, null, res);
    if (q.has('catlearn')) return await handleCatlearn(store, q, res);
    if (q.has('bsl_chats') || q.has('bsl_chats_list')) return await handleBslChats(store, q, res);
    if (q.has('bsl_chat_response_stats')) return await handleBslChatResponseStats(store, q, res);
    if (q.has('notif_health')) return await handleNotifHealth(store, res);
    if (q.has('notif_test_send')) return await handleNotifTestSend(store, res);
    if (q.has('notif_test')) return await handleNotifTest(store, q, res);
    if (q.has('msgr_log')) {
      const d = await store.readJsonRaw('msgr_send_log.json').catch(() => null);
      const rows = Array.isArray(d?.rows) ? d.rows : [];
      return sendJson(res, { ok: true, rows: rows.slice(-25) });
    }
    if (q.has('ping_log')) {
      const d = await store.readJsonRaw('notif_ping_log.json').catch(() => null);
      const log = Array.isArray(d?.log) ? d.log : [];
      return sendJson(res, { ok: true, log: log.slice(0, 30) });
    }
    if (q.has('sync_report_clear')) {
      await rm(store.filePath(SYNC_REPORT_FILE), { force: true }).catch(() => {});
      return sendJson(res, { ok: true });
    }
    if (q.has('whoami')) return await handleWhoami(store, res);
    if (q.has('app_ready')) {
      return sendJson(res, {
        ok: true, ready: true, version: LEGACY_VERSION, at: nowSec(),
        stop_all_pending: existsSync(store.filePath('tasks_stop_all_clear.json')),
      });
    }
    if (q.has('runtime_health')) return sendJson(res, { ok: true, version: LEGACY_VERSION, at: nowSec(), sapi: 'node' });
    if (q.has('start_product_stats')) return await handleStartProductStats(store, res);
    if (q.has('gallery_test') && String(param(q, null, 'gallery_test') || '') !== '') return await handleGalleryTest(store, q, res);
    if (q.has('gallery_suggest') && String(param(q, null, 'gallery_suggest') || '') !== '') return await handleGallerySuggest(store, q, res);
    if (q.has('wp_plugins')) return sendJson(res, await wpPluginStatus(store));
    if (q.has('wp_site_plugins')) return await handleWpSitePlugins(store, res);
    if (q.has('bsl_cats')) return await handleBslCats(store, q, res);
    if (q.has('suggest_selectors') && String(param(q, null, 'suggest_selectors') || '') !== '') return await handleSuggestSelectors(store, q, res);
    if (q.has('visual_proxy')) return await handleVisualProxy(store, q, res);
    if (q.has('engine_benchmark')) return await handleEngineBenchmark(store, q, null, res);
    if (q.has('s4_feedback')) {
      const kind = String(param(q, null, 's4_feedback') || '').trim();
      if (kind.toLowerCase() === 'snappshop_pdp_probe') {
        const out = {
          ok: true, version: LEGACY_VERSION,
          cooldown_remaining_sec: 0, pdp_429_streak: 0,
          last_200_at: 0, last_429_at: 0, total_200: 0, total_429: 0,
          has_guest_token: false, guest_token_age_sec: null,
        };
        if (truthy(param(q, null, 'reset_cooldown'))) out.cooldown_reset = true;
        return sendJson(res, out);
      }
      return sendJson(res, { ok: true, kind, version: LEGACY_VERSION });
    }
    if (q.has('internal_browser_keep')) return sendJson(res, { ok: true, skipped: 'node_no_browser_worker' });
    if (q.has('procurement_eligibility_api')) return await handleProcurementEligibility(store, q, null, res);
    if (q.has('image_proxy')) return await handleImageProxy(store, q, res);
    if (q.has('github_product_files')) return await handleGithubProductFiles(store, q, res);
    if (q.has('pag_probe')) return await handlePagProbe(store, q, res);
    if (q.has('product_hash_diff')) return await handleProductHashDiff(store, q, res);
    if (q.has('bsl_queue_get_products')) return await handleBslQueueGetProducts(store, q, res);
    if (q.has('bsl_queue_update_progress')) return await handleBslQueueUpdateProgress(store, q, res);
    if (q.has('bsl_queue_mark_done')) return await handleBslQueueMarkDone(store, q, res);
    if (q.has('bsl_queue_pause')) return await handleBslQueuePause(store, q, res);
    if (q.has('bsl_queue_set_checkpoint')) return await handleBslQueueSetCheckpoint(store, q, res);
    if (q.has('bsl_queue_resume')) return await handleBslQueueResume(store, q, res, ctxRef);
    if (q.has('bsl_queue_restart_server')) return await handleBslQueueRestartServer(store, q, res, ctxRef);
    if (q.has('bsl_queue_recycle')) return await handleBslQueueRecycle(store, q, res, ctxRef);
    if (q.has('bsl_queue_resume_all') || q.has('bsl_queue_resume_paused')) return await handleBslQueueResumeAll(store, q, res, ctxRef);
    if (q.has('bsl_queue_requeue_profile')) return await handleBslQueueRequeueProfile(store, q, res, ctxRef);
  } catch (e) {
    try { return sendJson(res, { ok: false, error: String(e?.message || e) }); } catch { return true; }
  }
  return false;
}

export async function handleAdminPost(store, q, fields, files, res, req, ctx) {
  try {
    const action = String(fields?.action || '');
    if (q.has('vc_settings')) return await handleVcSettings(store, q, fields, res);
    if (q.has('snap_apix_settings_save')) return await handleSnapApixSettingsSave(store, fields || {}, res);
    if (action === 'php_runtime_apply' || fields?.php_runtime_apply !== undefined) {
      const r = await phpRuntimeApply(store, fields || {}, req);
      return sendJson(res, r, toInt(r.http, 200) || 200);
    }
    if (q.has('code_update') || action === 'code_update') return await handleCodeUpdate(store, q, fields || {}, res, req);
    if (q.has('code_update_sync_state')) {
      const meta = await serverFileMeta(store);
      return sendJson(res, { ok: true, version: LEGACY_VERSION, sha: meta.sha.slice(0, 12), branch: String(param(q, fields, 'branch') || '') });
    }
    if (action === 'backup_save_cfg' || q.has('backup_save_cfg')) return await handleBackupSaveCfg(store, fields || {}, res);
    if (action === 'backup_run' || q.has('backup_run')) return sendJson(res, await backupRun(store));
    if (action === 'backup_upload_chunk' || q.has('backup_upload_chunk')) return await handleBackupUploadChunk(store, fields || {}, files || {}, res);
    if (action === 'backup_inspect' || q.has('backup_inspect')) return await handleBackupInspect(store, fields || {}, files || {}, res);
    if (action === 'backup_restore' || q.has('backup_restore')) return await handleBackupRestore(store, fields || {}, files || {}, res);
    if (action === 'settings_github_push' || q.has('settings_github_push')) {
      const sel = csvList(fields?.sections || param(q, null, 'sections'));
      const r = await sghEnqueue(store, 'push', 'settings_latest.json', sel);
      if (!r.ok) return sendJson(res, r, 503);
      sghKick(store).catch(() => {});
      return sendJson(res, { ok: true, queued: true, job_id: r.job_id, duplicate: !!r.duplicate, job: r.job });
    }
    if (action === 'settings_github_restore' || q.has('settings_github_restore')) {
      const name = basename(String(fields?.name || param(q, null, 'name') || ''));
      const sel = csvList(fields?.sections || param(q, null, 'sections'));
      const r = await sghEnqueue(store, 'restore', name, sel);
      if (!r.ok) return sendJson(res, r, 400);
      sghKick(store).catch(() => {});
      return sendJson(res, { ok: true, queued: true, job_id: r.job_id, duplicate: !!r.duplicate, job: r.job });
    }
    if (q.has('push_subscribe') || q.has('push_resubscribe') || action === 'push_subscribe') {
      return await handlePushSubscribe(store, fields || {}, res);
    }
    if (q.has('push_unsubscribe') || action === 'push_unsubscribe') {
      const ep = String(fields?.endpoint || param(q, null, 'endpoint') || '');
      if (ep !== '') await pushDropSub(store, ep);
      return sendJson(res, { ok: true });
    }
    if (q.has('push_route_save') || action === 'push_route_save') {
      return await handlePushRouteSave(store, fields || {}, res);
    }
    if (q.has('start_profile_destination_equalize') || fields?.start_profile_destination_equalize !== undefined) {
      return await handleStartEqualize(store, fields || {}, res, ctx);
    }
    if (q.has('s4_comprehensive_test')) return await handleComprehensiveTest(store, q, fields || {}, res);
    if (q.has('engine_benchmark')) return await handleEngineBenchmark(store, q, fields || {}, res);
    if (q.has('catlearn_bulk')) return await handleCatlearnBulk(store, q, fields || {}, res);
    if (q.has('backup_export')) return await handleBackupExport(store, q, fields || {}, res);
    if (q.has('bsl_queue_save_products')) return await handleQueueSaveProducts(store, q, fields || {}, 'bsl', res);
    if (q.has('woo_queue_save_products')) return await handleQueueSaveProducts(store, q, fields || {}, 'woo', res);
    if (q.has('internal_browser_keep')) return sendJson(res, { ok: true, skipped: 'node_no_browser_worker' });
    if (q.has('procurement_eligibility_api') || fields?.procurement_eligibility_api !== undefined) return await handleProcurementEligibility(store, q, fields || {}, res);
    if (q.has('wp_plugin_save') || String(fields?.action || '') === 'wp_plugin_save') return await handleWpPluginSave(store, q, fields || {}, res);
    if (q.has('wp_site_save') || String(fields?.action || '') === 'wp_site_save') return await handleWpSiteSave(store, q, fields || {}, res);
    if (q.has('wp_site_plugin_install') || String(fields?.action || '') === 'wp_site_plugin_install') return await handleWpSitePluginInstall(store, q, fields || {}, res);
    if (q.has('wp_site_plugin_toggle') || String(fields?.action || '') === 'wp_site_plugin_toggle') return await handleWpSitePluginToggle(store, q, fields || {}, res);
    if (q.has('wp_site_plugin_delete') || String(fields?.action || '') === 'wp_site_plugin_delete') return await handleWpSitePluginDelete(store, q, fields || {}, res);
    if (q.has('wp_site_plugin_upload') || String(fields?.action || '') === 'wp_site_plugin_upload') return await handleWpSitePluginUpload(store, q, fields || {}, files || {}, res);
    if (q.has('wp_site_plugin_search') || String(fields?.action || '') === 'wp_site_plugin_search') return await handleWpSitePluginSearch(store, q, fields || {}, res);
  } catch (e) {
    try { return sendJson(res, { ok: false, error: String(e?.message || e) }); } catch { return true; }
  }
  return false;
}

export { phpRuntimeApply, procurementProfitMetrics, procurementRecommendedPrice, procurementParseIntInput, procurementEligibilityCapabilities, procurementCandidateForItem, procurementCodesInText };

// --------------------------------------------------------------------------
// image_proxy / queue product files & worker controls / github_product_files
// / pag_probe / product_hash_diff (Stage 9b leftovers from the probe pass)
// --------------------------------------------------------------------------

function detectImageMime(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return 'image/png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  const head = bytes.toString('utf8', 0, 256).trimStart();
  if (head.startsWith('<svg') || head.startsWith('<?xml')) return 'image/svg+xml';
  return null;
}

function sniffPngSize(bytes) {
  if (bytes.length < 24 || bytes.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
}
function sniffGifSize(bytes) {
  if (bytes.length < 10 || bytes.toString('ascii', 0, 3) !== 'GIF') return null;
  return { w: bytes.readUInt16LE(6), h: bytes.readUInt16LE(8) };
}
function sniffJpegSize(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xFF) return null;
    const marker = bytes[i + 1];
    if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
      return { w: bytes.readUInt16BE(i + 7), h: bytes.readUInt16BE(i + 5) };
    }
    if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { i += 2; continue; }
    const len = bytes.readUInt16BE(i + 2);
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}
function sniffWebpSize(bytes) {
  if (bytes.length < 30 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && bytes.length >= 30) {
    const w = 1 + bytes.readUIntLE(24, 3);
    const h = 1 + bytes.readUIntLE(27, 3);
    return { w, h };
  }
  if (chunk === 'VP8 ' && bytes.length >= 30) {
    const w = bytes.readUInt16LE(26) & 0x3FFF;
    const h = bytes.readUInt16LE(28) & 0x3FFF;
    return { w, h };
  }
  if (chunk === 'VP8L' && bytes.length >= 25) {
    const b0 = bytes[21]; const b1 = bytes[22]; const b2 = bytes[23]; const b3 = bytes[24];
    const w = 1 + (((b1 & 0x3F) << 8) | b0);
    const h = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6));
    return { w, h };
  }
  return null;
}
function sniffImageSize(bytes) {
  return sniffPngSize(bytes) || sniffJpegSize(bytes) || sniffWebpSize(bytes) || sniffGifSize(bytes);
}

function normalizeImageEditCfg(raw) {
  const r = isObj(raw) ? raw : {};
  let mode = String(r.edit_mode ?? r.mode ?? '');
  if (mode !== 'white_square' && mode !== 'crop') mode = mode === 'white_square' ? 'white_square' : 'crop';
  const square_pct = Math.max(0, Math.min(45, toInt(r.square_pct ?? r.sq_pct, 0)));
  const square_px = Math.max(0, Math.min(600, toInt(r.square_px ?? r.sq_px, 0)));
  const crop_bottom_pct = Math.max(0, Math.min(45, toInt(r.crop_bottom_pct ?? r.pct, 0)));
  const crop_bottom_px = Math.max(0, Math.min(600, toInt(r.crop_bottom_px ?? r.px, 0)));
  const active = mode === 'white_square'
    ? (square_pct > 0 || square_px > 0)
    : (crop_bottom_pct > 0 || crop_bottom_px > 0);
  return {
    active,
    edit_mode: mode,
    square_corner: String(r.square_corner ?? 'bottom_right'),
    square_pct, square_px, crop_bottom_pct, crop_bottom_px,
  };
}

// PNG-only pixel crop (bottom strip). Other formats keep the PHP-style
// "unchanged" behaviour — stdlib Node has no JPEG/WebP encoder.
function cropPngBottom(bytes, cutPx) {
  // minimal PNG walk: IHDR, IDAT(s), IEND; only 8-bit non-interlaced RGB/RGBA/gray
  let pos = 8;
  let ihdr = null;
  const idatParts = [];
  while (pos + 12 <= bytes.length) {
    const len = bytes.readUInt32BE(pos);
    const type = bytes.toString('ascii', pos + 4, pos + 8);
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') ihdr = data;
    else if (type === 'IDAT') idatParts.push(Buffer.from(data));
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (!ihdr || idatParts.length === 0) return null;
  const w = ihdr.readUInt32BE(0);
  const h = ihdr.readUInt32BE(4);
  const bitDepth = ihdr[8];
  const colorType = ihdr[9];
  const interlace = ihdr[12];
  if (bitDepth !== 8 || interlace !== 0) return null;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) return null;
  const bpp = channels;
  const stride = w * bpp;
  let raw;
  try { raw = inflateSync(Buffer.concat(idatParts)); } catch { return null; }
  if (raw.length < (stride + 1) * h) return null;
  const newH = h - cutPx;
  if (newH < 1) return null;
  // unfilter rows
  const rows = [];
  let prev = Buffer.alloc(stride);
  let off = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[off++];
    const line = Buffer.from(raw.subarray(off, off + stride));
    off += stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0;
      const b = prev[x] || 0;
      const c = x >= bpp ? (prev[x - bpp] || 0) : 0;
      if (filter === 1) line[x] = (line[x] + a) & 0xFF;
      else if (filter === 2) line[x] = (line[x] + b) & 0xFF;
      else if (filter === 3) line[x] = (line[x] + ((a + b) >> 1)) & 0xFF;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
        line[x] = (line[x] + pr) & 0xFF;
      }
    }
    rows.push(line);
    prev = line;
  }
  const outRaw = Buffer.alloc((stride + 1) * newH);
  for (let y = 0; y < newH; y++) {
    outRaw[y * (stride + 1)] = 0;
    rows[y].copy(outRaw, y * (stride + 1) + 1);
  }
  const compressed = deflateSync(outRaw, { level: 6 });
  const ihdrOut = Buffer.from(ihdr);
  ihdrOut.writeUInt32BE(newH, 4);
  const chunk = (type, data) => {
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = crc32(Buffer.concat([typeBuf, data]));
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc >>> 0, 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdrOut),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function zlibInflateB64(b64) {
  const buf = Buffer.from(String(b64), 'base64');
  return inflateSync(buf).toString('utf8');
}
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function handleImageProxy(store, q, res) {
  const rawUrl = String(param(q, null, 'image_proxy') || '').trim();
  const url = normalizeInputUrl(rawUrl);
  let parsed = null;
  try { parsed = new URL(url); } catch { parsed = null; }
  if (!parsed || !/^(https?):$/.test(parsed.protocol)) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=UTF-8' });
    res.end('bad image url');
    return true;
  }
  let bytes = null;
  let upstreamType = null;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(url, {
      signal: ctl.signal, redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        Referer: url,
      },
    });
    clearTimeout(timer);
    upstreamType = r.headers.get('content-type') || null;
    if (!r.ok) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=UTF-8' });
      res.end('image fetch failed');
      return true;
    }
    bytes = Buffer.from(await r.arrayBuffer());
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=UTF-8' });
    res.end('image fetch failed');
    return true;
  }
  if (!bytes || bytes.length === 0) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=UTF-8' });
    res.end('empty image');
    return true;
  }
  let type = detectImageMime(bytes) || upstreamType || 'image/jpeg';
  const hasExplicitEdit = q.has('edit_mode') || q.has('square_pct') || q.has('square_px') || q.has('crop_bottom_pct') || q.has('crop_bottom_px');
  const noCrop = truthy(param(q, null, 'no_crop'));
  if (!noCrop) {
    let cfg = null;
    if (hasExplicitEdit) {
      cfg = normalizeImageEditCfg({
        edit_mode: param(q, null, 'edit_mode'),
        square_corner: param(q, null, 'square_corner'),
        square_pct: param(q, null, 'square_pct'),
        square_px: param(q, null, 'square_px'),
        crop_bottom_pct: param(q, null, 'crop_bottom_pct'),
        crop_bottom_px: param(q, null, 'crop_bottom_px'),
      });
    }
    if (!cfg || !cfg.active) {
      // auto: profile list/gallery edit configs by host or product image
      try {
        const profiles = await store.loadProfiles();
        const pUrl = String(param(q, null, 'product_url') || '');
        const role = String(param(q, null, 'img_role') || '');
        const host = String(parsed.hostname || '').replace(/^www\./i, '').toLowerCase();
        for (const pr of Object.values(profiles || {})) {
          if (!isObj(pr)) continue;
          const listCfg = normalizeImageEditCfg(pr.listImageEdit);
          const galCfg = normalizeImageEditCfg(pr.gallery);
          if (!listCfg.active && !galCfg.active) continue;
          let matched = false;
          const profHost = (() => { try { return new URL(String(pr.url || '')).hostname.replace(/^www\./i, '').toLowerCase(); } catch { return ''; } })();
          if (host && profHost && host === profHost) matched = true;
          if (!matched && pUrl) {
            const prods = profileProductsEntries(pr);
            for (const [, p] of prods) {
              if (String(p?.image || '') === url || String(p?.link || '') === pUrl) { matched = true; break; }
              const imgs = productImageList(p);
              if (imgs.includes(url)) { matched = true; break; }
            }
          }
          if (!matched) continue;
          cfg = role === 'gallery' ? (galCfg.active ? galCfg : listCfg) : (listCfg.active ? listCfg : galCfg);
          break;
        }
      } catch { /* ignore */ }
    }
    if (cfg && cfg.active && cfg.edit_mode === 'crop') {
      const size = sniffImageSize(bytes);
      if (size && type === 'image/png') {
        let cut = cfg.crop_bottom_px > 0 ? cfg.crop_bottom_px : Math.round(size.h * (cfg.crop_bottom_pct / 100));
        cut = Math.min(cut, Math.floor(size.h * 0.45));
        if (cut > 0 && size.h - cut >= 40 && size.w >= 20 && size.h >= 60) {
          const cropped = cropPngBottom(bytes, cut);
          if (cropped && cropped.length > 100) { bytes = cropped; type = 'image/png'; }
        }
      }
      // JPEG/WebP crop needs GD-like encoder; pass through unchanged (preview only).
    }
    // white_square needs compositing; pass through unchanged in Node proxy.
  }
  const headers = {
    'Content-Type': type,
    'Cache-Control': hasExplicitEdit ? 'no-store' : 'public, max-age=86400',
    'Content-Length': bytes.length,
  };
  res.writeHead(200, headers);
  res.end(bytes);
  return true;
}

function profileProductsEntries(profile) {
  const out = [];
  const products = profile?.products;
  if (Array.isArray(products)) {
    for (const e of products) {
      if (Array.isArray(e) && isObj(e[1])) out.push([String(e[0] ?? ''), e[1]]);
      else if (isObj(e)) out.push([String(e.key ?? ''), e]);
    }
  } else if (isObj(products)) {
    for (const [k, v] of Object.entries(products)) {
      if (isObj(v)) out.push([k, v]);
    }
  }
  return out;
}

// ---- queue product files (bsl/woo snapshots the UI ships to the server) ----

function queueProductsFileName(kind, queueId) {
  return `${kind}_queue_products_${queueId}.json`;
}

function decodePostedProducts(fields) {
  // s4DecodePostedProductsPayload: compressed / base64 forms first.
  const b64 = String(fields?.products_b64 || fields?.productsB64 || '');
  if (b64) {
    try {
      const raw = zlibInflateB64(b64);
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch { /* fall through */ }
    try {
      const parsed = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
      if (Array.isArray(parsed)) return parsed;
    } catch { /* fall through */ }
  }
  const raw = fields?.products;
  if (typeof raw === 'string' && raw.trim() !== '') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch { /* fall through */ }
  }
  if (Array.isArray(raw)) return raw;
  return [];
}

async function handleQueueSaveProducts(store, q, fields, kind, res) {
  const queueId = String(fields?.queue_id || param(q, null, 'queue_id') || '').trim();
  if (queueId === '') return sendJson(res, { ok: false, error: 'queue_id خالی' });
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(queueId)) return sendJson(res, { ok: false, error: 'queue_id نامعتبر' });
  const qFile = queueProductsFileName(kind, queueId);
  const pd = decodePostedProducts(fields || {});
  const chunkIndex = toInt(fields?.chunk_index ?? param(q, null, 'chunk_index'), 0);
  if (!pd.length) return sendJson(res, { ok: false, error: 'محصولی دریافت نشد' });
  let total;
  if (chunkIndex === 0) {
    await store.writeJson(qFile, pd);
    total = pd.length;
  } else {
    const existing = await store.readJsonRaw(qFile).catch(() => null);
    const merged = [...(Array.isArray(existing) ? existing : []), ...pd];
    await store.writeJson(qFile, merged);
    total = merged.length;
  }
  return sendJson(res, { ok: true, saved: pd.length, chunk: chunkIndex, total_saved: total, queue_id: queueId });
}

async function readQueueEntriesFull(store, kind) {
  const fname = kind === 'woo' ? 'woo_queue.json' : 'bsl_queue.json';
  const d = await store.readJsonRaw(fname).catch(() => null);
  const entries = Array.isArray(d?.entries) ? d.entries : [];
  return { file: fname, entries };
}

async function mutateQueue(store, kind, fn) {
  const fname = kind === 'woo' ? 'woo_queue.json' : 'bsl_queue.json';
  return store.withLock(fname, async () => {
    const d = await store.readJsonRaw(fname).catch(() => null);
    const queue = isObj(d) ? d : { entries: [] };
    if (!Array.isArray(queue.entries)) queue.entries = [];
    const out = await fn(queue);
    await store.writeJson(fname, queue);
    return out;
  });
}

async function handleBslQueueGetProducts(store, q, res) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  if (queueId === '') return sendJson(res, { ok: false, error: 'queue_id خالی' });
  const { entries } = await readQueueEntriesFull(store, 'bsl');
  const entry = entries.find((e) => isObj(e) && String(e.id) === queueId);
  if (!entry) return sendJson(res, { ok: false, error: 'ورودی یافت نشد' });
  let products = [];
  const pf = String(entry.products_file || '').trim();
  if (pf) {
    const raw = await store.readJsonRaw(basename(pf)).catch(() => null);
    if (Array.isArray(raw)) products = raw;
  }
  return sendJson(res, { ok: true, products, total: products.length, queue_id: queueId, config: isObj(entry.config) ? entry.config : {} });
}

async function handleBslQueueUpdateProgress(store, q, res) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  if (queueId === '') return sendJson(res, { ok: false });
  await mutateQueue(store, 'bsl', async (queue) => {
    for (const e of queue.entries) {
      if (isObj(e) && String(e.id) === queueId && e.status === 'running') {
        e.sent = toInt(param(q, null, 'sent'), 0);
        e.updated = toInt(param(q, null, 'updated'), 0);
        e.skipped = toInt(param(q, null, 'skipped'), 0);
        e.failed = toInt(param(q, null, 'failed'), 0);
        e.current = toInt(param(q, null, 'current'), 0);
        e.updated_at = nowSec();
        break;
      }
    }
  });
  return sendJson(res, { ok: true });
}

async function handleBslQueueMarkDone(store, q, res) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  if (queueId === '') return sendJson(res, { ok: false });
  await mutateQueue(store, 'bsl', async (queue) => {
    for (const e of queue.entries) {
      if (isObj(e) && String(e.id) === queueId) {
        e.status = 'done';
        e.sent = toInt(param(q, null, 'sent'), 0);
        e.updated = toInt(param(q, null, 'updated'), 0);
        e.skipped = toInt(param(q, null, 'skipped'), 0);
        e.failed = toInt(param(q, null, 'failed'), 0);
        e.total = toInt(param(q, null, 'total'), toInt(e.total, 0));
        e.current = e.total;
        e.done_at = nowSec();
        e.updated_at = nowSec();
        break;
      }
    }
  });
  return sendJson(res, { ok: true });
}

async function handleBslQueuePause(store, q, res) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  if (queueId === '') return sendJson(res, { ok: false, error: 'queue_id خالی' });
  // cooperative stop signal for the in-process worker (PHP writes a stop file)
  try { await store.writeJson('bsl_stop.json', { stop: true, time: nowSec(), queue_id: queueId, by: 'user' }); } catch { /* ignore */ }
  let found = false;
  await mutateQueue(store, 'bsl', async (queue) => {
    for (const e of queue.entries) {
      if (isObj(e) && String(e.id) === queueId && e.status === 'running') {
        e.status = 'paused';
        e.paused_by = 'user';
        e.stopped_by_user = true;
        e.paused_at = nowSec();
        e.updated_at = nowSec();
        found = true;
        break;
      }
    }
  });
  return sendJson(res, { ok: found, queue_id: queueId });
}

async function handleBslQueueSetCheckpoint(store, q, res) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  let result = null;
  await mutateQueue(store, 'bsl', async (queue) => {
    const e = queue.entries.find((x) => isObj(x) && String(x.id) === queueId);
    if (!e) { result = { ok: false, error: 'queue_not_found' }; return; }
    if (e.status !== 'paused') { result = { ok: false, error: 'queue_must_be_paused', status: String(e.status || '') }; return; }
    const total = Math.max(0, toInt(e.total, 0));
    const current = Math.max(0, Math.min(total, toInt(param(q, null, 'current'), toInt(e.current, 0))));
    e.current = current;
    e.phase_current = current;
    e.phase_total = total;
    e.phase_pct = total > 0 ? Math.floor((current * 100) / total) : 0;
    for (const f of ['sent', 'updated', 'skipped', 'failed']) {
      if (q.has(f)) e[f] = Math.max(0, toInt(param(q, null, f), 0));
    }
    e.checkpoint_repaired_at = nowSec();
    e.checkpoint_repaired_version = LEGACY_VERSION;
    e.updated_at = nowSec();
    result = { ok: true, queue_id: queueId, current, total };
  });
  return sendJson(res, result || { ok: false, error: 'queue_not_found' });
}

async function handleBslQueueResume(store, q, res, ctx) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  if (queueId === '') return sendJson(res, { ok: false, error: 'queue_id خالی' });
  const svc = ctx?.sync;
  let reply = null;
  await mutateQueue(store, 'bsl', async (queue) => {
    const idx = queue.entries.findIndex((x) => isObj(x) && String(x.id) === queueId);
    if (idx < 0) { reply = { ok: false, error: 'ورودی یافت نشد' }; return; }
    const row = queue.entries[idx];
    const current = Math.max(0, toInt(row.current, 0));
    const total0 = Math.max(0, toInt(row.total, 0));
    if (row.status === 'done' && (total0 === 0 || current >= total0)) {
      reply = { ok: false, complete: true, error: 'این ردیف کامل شده است' };
      return;
    }
    let pf = String(row.products_file || '').trim();
    if (pf) pf = basename(pf);
    if (pf === '') {
      reply = { ok: false, error: 'فایل محصولات این ردیف یافت نشد', reason_code: 'products_file_missing', queue_id: queueId, products_file: String(row.products_file || '') };
      return;
    }
    const exists = await store.readJsonRaw(pf).then((v) => Array.isArray(v)).catch(() => false);
    if (!exists) {
      reply = { ok: false, error: 'فایل محصولات این ردیف یافت نشد', reason_code: 'products_file_missing', queue_id: queueId, products_file: String(row.products_file || '') };
      return;
    }
    if (row.status === 'paused') {
      delete row.paused_by;
      delete row.stopped_by_user;
      row.paused_at = 0;
    }
    // free-lock semantics: other stale running rows in the same lane go back to waiting
    for (let i = 0; i < queue.entries.length; i++) {
      if (i === idx) continue;
      const other = queue.entries[i];
      if (isObj(other) && other.status === 'running') {
        other.status = 'waiting';
        other.resume_requested_at = 0;
        other.updated_at = nowSec();
      }
    }
    const now = nowSec();
    row.status = 'running';
    row.started_at = now;
    row.updated_at = now;
    row.resume_requested_at = now;
    row.fail_reason = '';
    delete row.resume_exhausted;
    delete row.error;
    reply = { ok: true, queue_id: queueId, current, total: total0, resumed: true };
  });
  if (reply?.ok && svc && typeof svc.startBslQueue === 'function') {
    try {
      const started = await svc.startBslQueue(queueId);
      reply.started = started;
    } catch { /* queue state already persisted */ }
  }
  try { await rm(store.filePath('bsl_stop.json'), { force: true }); } catch { /* ignore */ }
  return sendJson(res, reply || { ok: false, error: 'ورودی یافت نشد' });
}

async function handleBslQueueRestartServer(store, q, res, ctx) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  if (queueId === '') return sendJson(res, { ok: false, error: 'queue_id خالی' });
  const { entries } = await readQueueEntriesFull(store, 'bsl');
  const entry = entries.find((e) => isObj(e) && String(e.id) === queueId);
  if (!entry) return sendJson(res, { ok: false, error: 'ورودی یافت نشد' });
  if (!['running', 'waiting', 'paused'].includes(String(entry.status || ''))) {
    return sendJson(res, { ok: false, error: 'ورودی در وضعیت running نیست' });
  }
  const pf = String(entry.products_file || '').trim();
  if (!pf) return sendJson(res, { ok: false, error: 'فایل محصولات یافت نشد', reason_code: 'products_file_missing' });
  const products = await store.readJsonRaw(basename(pf)).catch(() => null);
  if (!Array.isArray(products)) {
    return sendJson(res, { ok: false, error: 'فایل محصولات یافت نشد', reason_code: 'products_file_missing' });
  }
  const now = nowSec();
  await mutateQueue(store, 'bsl', async (queue) => {
    const e = queue.entries.find((x) => isObj(x) && String(x.id) === queueId);
    if (!e) return;
    e.products_file = basename(pf);
    if (toInt(e.total, 0) <= 0 && products.length > 0) e.total = products.length;
    e.status = 'running';
    e.started_at = now;
    e.updated_at = now;
    delete e.done_at;
  });
  try { await rm(store.filePath('bsl_stop.json'), { force: true }); } catch { /* ignore */ }
  const svc = ctx?.sync;
  let started = null;
  if (svc && typeof svc.startBslQueue === 'function') {
    try { started = await svc.startBslQueue(queueId); } catch { /* ignore */ }
  }
  return sendJson(res, { ok: true, queue_id: queueId, started, restarted: true });
}

async function handleBslQueueRecycle(store, q, res, ctx) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  if (queueId === '') return sendJson(res, { ok: false, error: 'queue_id خالی' });
  const { entries } = await readQueueEntriesFull(store, 'bsl');
  const row = entries.find((e) => isObj(e) && String(e.id) === queueId);
  if (!row) return sendJson(res, { ok: false, error: 'ورودی یافت نشد' });
  if (String(row.status || '') !== 'paused') {
    return sendJson(res, { ok: false, error: 'queue_must_be_paused', status: String(row.status || '') });
  }
  try { await store.writeJson('bsl_stop.json', { stop: true, time: nowSec(), queue_id: queueId, by: 'code_recycle' }); } catch { /* ignore */ }
  // Node: no flock owner to retire — reset the row to waiting and let the
  // watchdog/resume path pick it up from its checkpoint.
  let reply = null;
  await mutateQueue(store, 'bsl', async (queue) => {
    const e = queue.entries.find((x) => isObj(x) && String(x.id) === queueId);
    if (!e) { reply = { ok: false, error: 'ورودی یافت نشد' }; return; }
    e.status = 'waiting';
    e.paused_at = 0;
    delete e.paused_by;
    delete e.stopped_by_user;
    e.recycle_at = nowSec();
    e.updated_at = nowSec();
    reply = { ok: true, queue_id: queueId, resumed: true, result: { resumed: 1 } };
  });
  try { await rm(store.filePath('bsl_stop.json'), { force: true }); } catch { /* ignore */ }
  const svc = ctx?.sync;
  if (reply?.ok && svc && typeof svc.startBslQueue === 'function') {
    try { const st = await svc.startBslQueue(queueId); reply.started = st; } catch { /* ignore */ }
  }
  return sendJson(res, reply || { ok: false, error: 'ورودی یافت نشد' });
}

async function handleBslQueueRequeueProfile(store, q, res, ctx) {
  const queueId = String(param(q, null, 'queue_id') || '').trim();
  const { entries } = await readQueueEntriesFull(store, 'bsl');
  const row = entries.find((e) => isObj(e) && String(e.id) === queueId);
  if (!row || !['done', 'failed', 'cancelled'].includes(String(row.status || ''))) {
    return sendJson(res, { ok: false, error: 'ردیف پایان‌یافته یافت نشد' });
  }
  const pk = String(row.profile_key || '').trim();
  if (pk === '') return sendJson(res, { ok: false, error: 'پروفایل ردیف مشخص نیست' });
  const profiles = await store.loadProfiles();
  const resolved = profiles[pk] && isObj(profiles[pk]) ? profiles[pk] : null;
  if (!resolved) return sendJson(res, { ok: false, error: 'پروفایل یافت نشد' });
  const cn = await store.loadConnections().catch(() => ({}));
  const svc = ctx?.sync;
  if (!svc || typeof svc.enqueueSends !== 'function') {
    return sendJson(res, { ok: false, error: 'queue service unavailable' });
  }
  const cfg = isObj(row.config) ? row.config : {};
  const enq = await svc.enqueueSends(pk, resolved, cn, {
    trigger: 'requeue_profile',
    target: 'bsl',
    force: true,
    from_profile: true,
  }).catch(() => null);
  if (!enq) return sendJson(res, { ok: false, error: 'صف‌بندی ناموفق بود' });
  const newId = enq.bsl_ids?.[0] || enq.bsl_id || '';
  if (newId && typeof svc.startBslQueue === 'function') {
    try { await svc.startBslQueue(newId); } catch { /* ignore */ }
  }
  return sendJson(res, { ok: true, old_queue_id: queueId, queue_id: newId, enqueued: enq });
}

// ---- github_product_files ----

const GH_DEFAULT_REPO = 'fazilatma/new';
const GH_DEFAULT_BRANCH = 'arena/01a0ebf7-new';
const GH_PRODUCT_EXTS = ['.csv', '.xls', '.xlsx', '.xml'];

function ghCleanRepo(repo) {
  const r = String(repo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+/, '');
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r) ? r : GH_DEFAULT_REPO;
}
function ghCleanBranch(branch) {
  const b = String(branch || '').trim();
  return b !== '' && !/[\s\x00-\x1F\x7F~^:?*[\]\\]/.test(b) && !b.includes('..') ? b : GH_DEFAULT_BRANCH;
}
async function ghApiJson(url, token, timeoutMs = 28000) {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'scraper4-node' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(url, { signal: ctl.signal, headers });
    clearTimeout(timer);
    if (!r.ok) return { ok: false, code: r.status };
    return { ok: true, json: await r.json().catch(() => null) };
  } catch {
    return { ok: false, code: 0 };
  }
}
async function ghBranchesList(repo, token) {
  const j = await ghApiJson(`https://api.github.com/repos/${repo}/branches?per_page=100`, token, 18000);
  const out = [];
  if (j.ok && Array.isArray(j.json)) {
    for (const b of j.json) {
      const name = String(b?.name || '').trim();
      if (name) out.push(name);
    }
  }
  for (const b of [GH_DEFAULT_BRANCH, 'main', 'master']) {
    if (!out.includes(b)) out.push(b);
  }
  return out;
}
async function handleGithubProductFiles(store, q, res) {
  const vc = await vcLoad(store).catch(() => ({}));
  const token = String(vc?.github_token || '');
  const repo = ghCleanRepo(param(q, null, 'repo') || vc?.repo || GH_DEFAULT_REPO);
  const branch = ghCleanBranch(param(q, null, 'branch') || '');
  const [branches, tree] = await Promise.all([
    ghBranchesList(repo, token),
    ghApiJson(`https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, token, 28000),
  ]);
  let files = [];
  if (tree.ok && isObj(tree.json) && Array.isArray(tree.json.tree)) {
    for (const n of tree.json.tree) {
      if (String(n?.type || '') !== 'blob') continue;
      const path = String(n?.path || '');
      const ext = path.slice(path.lastIndexOf('.')).toLowerCase();
      if (!GH_PRODUCT_EXTS.includes(ext)) continue;
      files.push({ path, name: basename(path), size: toInt(n?.size, 0), source: 'github' });
    }
  }
  if (!files.length) {
    files = await localProductFiles(store);
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return sendJson(res, {
    ok: true, repo, branch,
    default_repo: GH_DEFAULT_REPO, default_branch: GH_DEFAULT_BRANCH,
    branches, files,
  });
}
async function localProductFiles(store) {
  const base = store?.dataDir ? store.dataDir : process.cwd();
  const out = [];
  const skip = new Set(['.git', 'node_modules', 'vendor', '.cache', '_backups', 'browser-php', '_uploads']);
  const walk = async (dir, rel) => {
    if (out.length >= 300) return;
    let entries = [];
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (out.length >= 300) return;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (skip.has(e.name)) continue;
        await walk(join(dir, e.name), r);
      } else if (e.isFile()) {
        const ext = e.name.slice(e.name.lastIndexOf('.')).toLowerCase();
        if (!GH_PRODUCT_EXTS.includes(ext)) continue;
        const st = await stat(join(dir, e.name)).catch(() => null);
        out.push({ path: r, name: e.name, size: st ? st.size : 0, source: 'local' });
      }
    }
  };
  await walk(base, '');
  return out;
}

// ---- pag_probe ----

function pagProbeHrefSet(html) {
  const set = new Set();
  const re = /href\s*=\s*(?:"([^"]{1,400})"|'([^']{1,400})')/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1] ?? m[2] ?? '';
    if (href) set.add(href);
  }
  return set;
}
function pagProbeCandidates(hA, hB) {
  const collect = (html) => {
    const map = new Map();
    if (!html) return map;
    // crude ancestor signatures: href + nearest block tag class (best-effort)
    const re = /<(li|article|section|div)\b[^>]*\bclass\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)(?=<\/(?:li|article|section|div)>|$)/gi;
    let m;
    let guard = 0;
    while ((m = re.exec(html)) !== null && guard++ < 4000) {
      const sig = `${m[1].toLowerCase()}.${String(m[2]).trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')}`;
      const hrefs = pagProbeHrefSet(m[3] || '');
      if (!hrefs.size) continue;
      if (!map.has(sig)) map.set(sig, hrefs);
      else for (const h of hrefs) map.get(sig).add(h);
    }
    return map;
  };
  const A = collect(hA);
  const B = collect(hB);
  const out = [];
  for (const [sig, hrefsB] of B.entries()) {
    if (hrefsB.size < 4) continue;
    const hrefsA = A.get(sig);
    if (!hrefsA) continue;
    let fresh = 0;
    for (const h of hrefsB) if (!hrefsA.has(h)) fresh++;
    if (fresh < 1) continue;
    out.push({ sig, on_page2: hrefsB.size, new_on_page2: fresh });
  }
  out.sort((a, b) => b.new_on_page2 - a.new_on_page2);
  return out.slice(0, 3);
}

async function handlePagProbe(store, q, res) {
  const u = normalizeInputUrl(String(param(q, null, 'url') || ''));
  let valid = false;
  try { const t = new URL(u); valid = /^(https?):$/.test(t.protocol); } catch { valid = false; }
  if (!valid) return sendJson(res, { ok: false, diagnosis: 'آدرس نامعتبر است.' });
  const pt = String(param(q, null, 'pagType') || 'query_page');
  const pv = String(param(q, null, 'pagVal') || '').trim();
  const built2 = pt === 'next_selector' ? '' : buildPageUrlCustom(u, u, 2, pt, pv);
  let sel = {};
  const selRaw = param(q, null, 'selectors');
  if (selRaw) {
    try { const t = JSON.parse(selRaw); if (isObj(t)) sel = t; } catch { /* ignore */ }
  }
  const probeEngine = normalizeExtractionEngine(String(param(q, null, 'extractionEngine') || (sel.container ? 'selectors' : 'heuristic')));
  const cn = await store.loadConnections().catch(() => ({}));
  const fetchProbe = async (link) => {
    const r = await fetchHtmlForEngine(link, 25, probeEngine, sel, cn);
    const html = String(r?.html || '');
    const samples = [];
    let keys = [];
    if (r?.ok && html !== '') {
      const prods = parseListByEngine(html, String(r.url || link), sel, probeEngine) || {};
      keys = Object.keys(prods);
      if (isObj(prods)) {
        for (const p of Object.values(prods)) {
          if (samples.length >= 3) break;
          const t = String(p?.title || p?.link || '');
          if (t) samples.push(t.slice(0, 60));
        }
      }
    }
    let title = '';
    const tm = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (tm) {
      title = tm[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    }
    return { r, keys, html, samples, title };
  };
  const p1 = await fetchProbe(u);
  const p2 = (built2 !== '' && built2 !== u) ? await fetchProbe(built2) : null;
  const rc = renderCfg(cn);
  const out = {
    ok: false, built_url: built2,
    page1_products: p1.keys.length, engine: probeEngine,
    render_enabled: !!(rc && rc.enabled),
  };
  if (!p1.r?.ok) {
    out.diagnosis = 'حتی صفحهٔ ۱ باز نشد: ' + String(p1.r?.error || `HTTP ${toInt(p1.r?.code, 0)}`);
    return sendJson(res, out);
  }
  if (p2 === null) {
    out.diagnosis = 'برای حالتِ «' + pt + '» نشانیِ صفحهٔ ۲ ثابت ساخته نمی‌شود — این آزمون برای الگوهای مسیر/پارامتر است.';
    return sendJson(res, out);
  }
  const n2 = p2.keys.length;
  const new2 = p2.keys.filter((k) => !p1.keys.includes(k)).length;
  out.final_url = String(p2.r?.url || '');
  out.code = toInt(p2.r?.code, 0);
  out.bytes = Buffer.byteLength(p2.html, 'utf8');
  out.page2_products = n2;
  out.new_in_page2 = new2;
  const trimSlash = (s) => String(s || '').replace(/\/+$/, '');
  const bouncedTo1 = !!p2.r?.ok && trimSlash(out.final_url) !== '' && trimSlash(out.final_url) !== trimSlash(built2)
    && trimSlash(out.final_url).toLowerCase() === trimSlash(u).toLowerCase();
  if (!p2.r?.ok) {
    const c = toInt(p2.r?.code, 0);
    if (c === 404 || c === 400) {
      out.diagnosis = 'صفحهٔ ۲ → HTTP ' + c + ': الگوی صفحه‌بندی با این سایت نمی‌خورد. نشانیِ امتحان‌شده را در مرورگر باز کنید و با نشانیِ واقعیِ «صفحهٔ ۲» مقایسه کنید و الگو بازیابی/اصلاح شود.';
    } else if (c === 401 || c === 403 || c === 429) {
      out.diagnosis = 'صفحهٔ ۲ → HTTP ' + c + ': سرور درخواستِ دومِ متوالی را محدود/بلاک کرد. «فاصلهٔ بین درخواست‌ها» (src_net) را چند ثانیه بالا ببرید.';
    } else {
      out.diagnosis = 'صفحهٔ ۲ باز نشد: ' + String(p2.r?.error || ('HTTP ' + c));
    }
    return sendJson(res, out);
  }
  if (bouncedTo1) {
    out.diagnosis = 'سرور نشانیِ صفحهٔ ۲ را گرفت و به «نشانیِ صفحهٔ ۱» ریدایرکت کرد — یعنی روش/الگوی فعلیِ صفحه‌بندی (' + pt + ' = ' + (pv !== '' ? pv : '(پیش‌فرض)') + ') از نگاهِ این سایت بی‌معنی است.';
    return sendJson(res, out);
  }
  if (new2 > 0) {
    out.ok = true;
    out.diagnosis = 'الگو درست است! صفحهٔ ۲ با ' + new2 + ' محصولِ تازه جواب داد (صفحهٔ ۱: ' + n1len(p1) + ').';
    return sendJson(res, out);
  }
  if (n2 > 0 && new2 === 0) {
    const sameDoc = p1.html !== '' && p1.html === p2.html;
    const cands = pagProbeCandidates(p1.html, p2.html);
    out.samples_page1 = p1.samples;
    out.samples_page2 = p2.samples;
    out.title_page1 = p1.title;
    out.title_page2 = p2.title;
    out.candidates = cands;
    if (!sameDoc) {
      out.diagnosis = 'سندِ صفحهٔ ۲ واقعاً متفاوت است ولی سلکتورِ فعلی همان بلاکِ ثابتِ بالای صفحه را می‌گیرد، نه گریدِ صفحه‌بندی‌شونده.';
      if (cands.length) out.diagnosis += ' نامزد(ها): ' + cands.map((c) => c.sig).join('، ');
      return sendJson(res, out);
    }
    out.diagnosis = 'سندِ صفحهٔ ۲ با صفحهٔ ۱ یکسان است — سرور نشانهٔ صفحه‌بندی را نادیده گرفت.';
    return sendJson(res, out);
  }
  if (/__next_data__|id\s*=\s*["']__NEXT_DATA__["']|react|vue|angular/i.test(p2.html) && p2.html.length < 30000) {
    out.diagnosis = 'صفحهٔ ۲ «پوستهٔ JS» است — سرویس رندر (تنظیمات ← رندر جاوااسکریپت) را فعال و سالم نگه‌دارید تا این دامنه رندر شود.';
    return sendJson(res, out);
  }
  if (/آروان|arvancloud|__arc|cf-chl|__cf_chl|checking your browser|ddos-guard|کمی صبر/i.test(p2.html)) {
    out.diagnosis = 'صفحهٔ ۲ یک «چالش ضدربات» (آروان/کلادفلر) است — مرورگرِ واقعی لازم است: سرویس رندر را فعال کنید، یا فاصلهٔ درخواست‌ها را در تنظیمات عبور (src_net) بالا ببرید.';
    return sendJson(res, out);
  }
  out.diagnosis = 'در صفحهٔ ۲ هیچ کارتی شناخته نشد (بایت: ' + out.bytes + '). سلکتور ظرف را بازبینی کنید یا این می‌تواند یعنی پایانِ واقعیِ فهرست/تغییر قالب روی صفحهٔ ۲.';
  return sendJson(res, out);
}
function n1len(p1) { return p1.keys.length; }

// ---- product_hash_diff ----

function productHashComputeWoo(item) {
  const it = isObj(item) ? item : {};
  return createHash('sha256').update([
    String(it.id ?? ''),
    String(it.name ?? ''),
    String(it.price ?? it.regular_price ?? ''),
    String(it.stock_quantity ?? ''),
    String(it.status ?? ''),
    String(it.categories?.[0]?.id ?? ''),
  ].join('|'), 'utf8').digest('hex');
}

function productHashDiffOf(oldMap, currentItems, compute) {
  const old = isObj(oldMap) ? oldMap : {};
  const hashes = {};
  const added = [];
  const changed = [];
  for (const item of currentItems || []) {
    const pid = String(item?.id ?? item?.product_id ?? '').trim();
    if (pid === '') continue;
    const h = compute(item);
    hashes[pid] = h;
    if (!Object.prototype.hasOwnProperty.call(old, pid)) added.push(pid);
    else if (old[pid] !== h) changed.push(pid);
  }
  const deleted = [];
  for (const pid of Object.keys(old)) {
    if (!Object.prototype.hasOwnProperty.call(hashes, pid)) deleted.push(pid);
  }
  return { added, changed, deleted, hashes };
}

async function handleProductHashDiff(store, q, res) {
  const target = String(param(q, null, 'target') || 'all');
  const doUpdate = truthy(param(q, null, 'update'));
  if (truthy(param(q, null, 'clear'))) {
    const clearTarget = String(param(q, null, 'target') || 'all');
    const key = String(param(q, null, 'key') || '');
    const cache = await readProductHash(store);
    let n = 0;
    if (clearTarget === 'bsl') {
      if (key === '') { n = Object.keys(cache.bsl).length; cache.bsl = {}; }
      else if (cache.bsl[key]) { n = Object.keys(cache.bsl[key]).length; delete cache.bsl[key]; }
    } else if (clearTarget === 'woo') {
      if (key === '') { n = Object.keys(cache.woo).length; cache.woo = {}; }
      else if (cache.woo[key]) { n = Object.keys(cache.woo[key]).length; delete cache.woo[key]; }
    } else {
      n = Object.keys(cache.bsl).length + Object.keys(cache.woo).length;
      cache.bsl = {};
      cache.woo = {};
    }
    await writeProductHash(store, cache);
    return sendJson(res, { ok: true, cleared: n });
  }
  const out = {};
  const cn = await store.loadConnections().catch(() => ({}));
  if (target === 'bsl' || target === 'all') {
    let shops = [];
    try { shops = await bslAllShops(cn); } catch { shops = []; }
    const vidFilter = toInt(param(q, null, 'vid'), 0);
    const result = await store.readJsonRaw(MATRIX_RESULT_FILE).catch(() => null);
    const itemsAll = Array.isArray(result?.items) ? result.items : [];
    for (const sh of shops || []) {
      const vid = toInt(sh?.vendor_id, 0);
      const tk = String(sh?.token || '');
      if (vid <= 0 || tk === '') continue;
      if (vidFilter > 0 && vid !== vidFilter) continue;
      const items = itemsAll.filter((it) => isObj(it) && (toInt(it.vendor_id ?? it.vendorId, 0) === vid || toInt(it.shop_id, 0) === vid));
      if (!items.length) {
        out.bsl = out.bsl || {};
        out.bsl[String(vid)] = { error: 'جدول مغایرتِ غرفه خالی، قدیمی یا ناموجود است', shop: String(sh?.shop_name || '') };
        continue;
      }
      const cache = await readProductHash(store);
      const diff = productHashDiffOf(cache.bsl[String(vid)], items, (it) => productHashComputeBsl(it));
      if (doUpdate) {
        const fresh = await readProductHash(store);
        fresh.bsl[String(vid)] = diff.hashes;
        await writeProductHash(store, fresh);
      }
      out.bsl = out.bsl || {};
      out.bsl[String(vid)] = {
        shop: String(sh?.shop_name || ''),
        added: diff.added.length,
        changed: diff.changed.length,
        deleted: diff.deleted.length,
        total: Object.keys(diff.hashes).length,
        deleted_ids: diff.deleted,
      };
    }
  }
  if (target === 'woo' || target === 'all') {
    const w = isObj(cn.woocommerce) ? cn.woocommerce : {};
    const siteUrl = String(w.store_url || '').trim();
    if (siteUrl !== '' && truthy(w.enabled)) {
      const siteKey = createHash('md5').update(siteUrl, 'utf8').digest('hex');
      const { rows, meta } = await reconFetchWoo(w);
      if (meta && meta.partial && !rows.length) {
        out.woo = { error: 'دریافت محصولات ووکامرس ناموفق بود', site: siteUrl };
      } else {
        const cache = await readProductHash(store);
        const diff = productHashDiffOf(cache.woo[siteKey], rows, (it) => productHashComputeWoo({
          id: it.id, name: it.title, price: it.price, status: it.status,
        }));
        if (doUpdate) {
          const fresh = await readProductHash(store);
          fresh.woo[siteKey] = diff.hashes;
          await writeProductHash(store, fresh);
        }
        out.woo = {
          site: siteUrl,
          added: diff.added.length,
          changed: diff.changed.length,
          deleted: diff.deleted.length,
          total: Object.keys(diff.hashes).length,
          deleted_ids: diff.deleted,
        };
      }
    } else {
      out.woo = { error: 'ووکامرس فعال نیست یا آدرس ندارد' };
    }
  }
  return sendJson(res, { ok: true, updated: doUpdate, diff: out, version: LEGACY_VERSION });
}

async function handleBslQueueResumeAll(store, q, res, ctx) {
  // Resume every paused/waiting bsl row (watchdog-style bulk continue).
  const svc = ctx?.sync;
  const resumed = [];
  const { entries } = await readQueueEntriesFull(store, 'bsl');
  for (const e of entries) {
    if (!isObj(e)) continue;
    if (e.status !== 'paused' && e.status !== 'waiting') continue;
    const id = String(e.id || '');
    if (!id) continue;
    // reuse single-resume state transition via a synthetic response shim
    let statusCode = 200;
    const payload = await new Promise((resolve) => {
      const fakeRes = {
        writeHead(code) { statusCode = code; },
        end(body) { try { resolve(JSON.parse(body)); } catch { resolve({ ok: false }); } },
      };
      const qq = new URLSearchParams({ queue_id: id });
      handleBslQueueResume(store, qq, fakeRes, ctx).catch(() => resolve({ ok: false }));
    });
    if (payload?.ok) resumed.push(id);
  }
  return sendJson(res, { ok: true, resumed: resumed.length, queue_ids: resumed });
}

// --------------------------------------------------------------------------
// procurement_eligibility_api — capabilities + profile-based research
// (profit math ported from PHP; live/direct site scrapers deferred)
// --------------------------------------------------------------------------

function procurementParseIntInput(v, dflt = 0) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : dflt;
  if (v === null || v === undefined) return dflt;
  let s = String(v).replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/٬/g, '').replace(/،/g, '').replace(/,/g, '').replace(/\s+/g, '');
  if (s === '') return dflt;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : dflt;
}

function procurementCodesInText(text) {
  const t = String(text || '')
    .replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
  const out = new Set();
  let m;
  const re1 = /(?:کد|کُد|code|sku|شناسه)\s*[:：#-]?\s*([0-9]{1,12})/giu;
  while ((m = re1.exec(t)) !== null) out.add(String(parseInt(m[1], 10) || 0));
  const re2 = /[\(\[]\s*([0-9]{1,12})\s*[\)\]]/gu;
  while ((m = re2.exec(t)) !== null) out.add(String(parseInt(m[1], 10) || 0));
  return [...out];
}

function procurementProfilePlatform(profile) {
  const url = String(profile?.url || '');
  if (/basalam\.com/i.test(url)) return 'basalam';
  if (/snappshop\.ir/i.test(url)) return 'snappshop';
  if (/digikala\.com/i.test(url)) return 'digikala';
  if (/torob\.com/i.test(url)) return 'torob';
  if (/emalls\.ir/i.test(url)) return 'emalls';
  return url ? 'web' : 'unknown';
}

function procurementItemTargetMargin(item, settings = {}) {
  const raw = item?.target_margin_pct ?? settings?.recommended_margin_pct ?? 14.0;
  let val;
  if (typeof raw === 'string') {
    let clean = raw.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
      .replace(/[٬ %٪]/g, '')
      .replace(/[،٫/]/g, '.');
    const dot = clean.indexOf('.');
    if (dot >= 0) clean = clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, '');
    clean = clean.replace(/[^0-9.]/g, '');
    val = (clean === '' || clean === '.') ? 14.0 : parseFloat(clean);
  } else {
    val = Number(raw);
  }
  if (!Number.isFinite(val)) val = 14.0;
  return Math.round(Math.max(0, Math.min(95, val)) * 100) / 100;
}

function procurementInquiryShipping(item, settings = {}) {
  const rawMode = String(item?.inquiry_mode ?? (item?.is_order_inquiry ? 'order' : 'question')).trim().toLowerCase();
  const mode = rawMode === 'order' ? 'order' : 'question';
  const qty = Math.max(1, toInt(item?.qty, 1) || 1);
  const defaultShip = Math.max(0, toInt(settings?.default_order_shipping_cost, 150000));
  if (mode !== 'order') {
    return { inquiry_mode: 'question', shipping_cost_total: 0, shipping_cost_unit: 0, qty, default_shipping_cost: defaultShip };
  }
  const rawShip = item?.shipping_cost ?? null;
  let shipTotal;
  if (rawShip === null || (typeof rawShip === 'string' && rawShip.trim() === '')) shipTotal = defaultShip;
  else shipTotal = Math.max(0, procurementParseIntInput(rawShip, defaultShip));
  const shipUnit = shipTotal > 0 ? Math.round(shipTotal / qty) : 0;
  return { inquiry_mode: 'order', shipping_cost_total: shipTotal, shipping_cost_unit: shipUnit, qty, default_shipping_cost: defaultShip };
}

function procurementRecommendedPrice(cost, fixed = 0, commissionPct = 15.0, explicitCommission = 0, sale = 0, targetMarginPct = 14.0) {
  cost = Math.max(0, cost);
  fixed = Math.max(0, fixed);
  commissionPct = Math.max(0, Math.min(99, commissionPct));
  targetMarginPct = Math.max(0, Math.min(99, targetMarginPct));
  if (cost <= 0) {
    return { recommended_price: 0, target_margin_pct: targetMarginPct, effective_commission_pct: Math.round(commissionPct * 100) / 100, commission_amount: 0, net_profit_unit: 0, net_margin_pct: 0, achievable: false, commission_mode: 'percentage' };
  }
  let useFixed = false;
  let effPct = commissionPct;
  if (explicitCommission > 0) {
    if (sale > 0) effPct = (explicitCommission / sale) * 100;
    else useFixed = true;
  }
  if (useFixed) {
    const denom = Math.round((100 - targetMarginPct) * 1e6) / 1e6;
    if (denom <= 0) {
      return { recommended_price: 0, target_margin_pct: targetMarginPct, effective_commission_pct: 0, commission_amount: explicitCommission, net_profit_unit: 0, net_margin_pct: 0, achievable: false, commission_mode: 'fixed' };
    }
    let rec = Math.ceil(Math.round((((cost + fixed + explicitCommission) * 100) / denom) * 10000) / 10000);
    let net = rec - cost - explicitCommission - fixed;
    for (let step = 0; step < 10 && rec > 0 && (net / rec) * 100 + 1e-9 < targetMarginPct; step++) {
      rec++;
      net = rec - cost - explicitCommission - fixed;
    }
    return {
      recommended_price: rec, target_margin_pct: targetMarginPct,
      effective_commission_pct: rec > 0 ? Math.round((explicitCommission / rec) * 100 * 100) / 100 : 0,
      commission_amount: explicitCommission, net_profit_unit: net,
      net_margin_pct: rec > 0 ? Math.round((net / rec) * 100 * 100) / 100 : 0,
      achievable: true, commission_mode: 'fixed',
    };
  }
  const denom = Math.round((100 - effPct - targetMarginPct) * 1e6) / 1e6;
  if (denom <= 0) {
    return { recommended_price: 0, target_margin_pct: targetMarginPct, effective_commission_pct: Math.round(effPct * 100) / 100, commission_amount: 0, net_profit_unit: 0, net_margin_pct: 0, achievable: false, commission_mode: 'percentage' };
  }
  let rec = Math.ceil(Math.round((((cost + fixed) * 100) / denom) * 10000) / 10000);
  let recComm = Math.round(rec * (effPct / 100));
  let net = rec - cost - recComm - fixed;
  for (let step = 0; step < 10 && rec > 0 && (net / rec) * 100 + 1e-9 < targetMarginPct; step++) {
    rec++;
    recComm = Math.round(rec * (effPct / 100));
    net = rec - cost - recComm - fixed;
  }
  return {
    recommended_price: rec, target_margin_pct: targetMarginPct,
    effective_commission_pct: Math.round(effPct * 100) / 100,
    commission_amount: recComm, net_profit_unit: net,
    net_margin_pct: rec > 0 ? Math.round((net / rec) * 100 * 100) / 100 : 0,
    achievable: true, commission_mode: 'percentage',
  };
}

function procurementProfitMetrics(sale, cost, commission, fixed, qty, settings = {}, explicitCommission = -1, targetMarginPct = -1, shippingTotal = 0) {
  qty = Math.max(1, qty);
  shippingTotal = cost > 0 ? Math.max(0, shippingTotal) : 0;
  const shippingUnit = shippingTotal > 0 ? Math.round(shippingTotal / qty) : 0;
  const effectiveCost = cost > 0 ? cost + shippingUnit : 0;
  const gross = sale - effectiveCost;
  const net = gross - commission - fixed;
  const netTotal = (sale - cost - commission - fixed) * qty - shippingTotal;
  const margin = sale > 0 ? (net / sale) * 100 : 0;
  const marginOrder = sale > 0 ? (netTotal / (sale * qty)) * 100 : 0;
  const commPct = parseFloat(settings?.bsl_commission_pct ?? 15) || 0;
  const tMargin = targetMarginPct >= 0
    ? Math.round(Math.max(0, Math.min(95, targetMarginPct)) * 100) / 100
    : procurementItemTargetMargin({}, settings);
  const expComm = explicitCommission >= 0
    ? explicitCommission
    : ((sale > 0 && commission > 0 && commission === Math.round(sale * (commPct / 100))) ? 0 : Math.max(0, commission));
  const rec = procurementRecommendedPrice(effectiveCost, fixed, commPct, expComm, sale, tMargin);
  const minMargin = parseFloat(settings?.min_margin_pct ?? 10) || 0;
  const minNet = toInt(settings?.min_net_profit_toman, 0);
  return {
    gross_profit_unit: gross,
    net_profit_unit: net,
    net_margin_pct: Math.round(margin * 100) / 100,
    net_margin_pct_order: Math.round(marginOrder * 100) / 100,
    net_profit_total: netTotal,
    base_cost_unit: cost,
    shipping_cost_total: shippingTotal,
    shipping_cost_unit: shippingUnit,
    effective_cost_unit: effectiveCost,
    eligible_profit: sale > 0 && cost > 0 && margin >= minMargin && net >= minNet,
    recommended_price: rec.recommended_price,
    recommended_margin_pct: rec.target_margin_pct,
    recommended_net_profit_unit: rec.net_profit_unit,
    recommended_commission_pct: rec.effective_commission_pct,
    recommended_commission_amount: rec.commission_amount,
  };
}

function procurementProfileEntries(profile) {
  return profileProductsEntries(profile);
}

function procurementCandidateForItem(key, profile, item) {
  const titleNeedle = String(item?.title || '').trim();
  const codes = procurementCodesInText(`${item?.title || ''} ${item?.sku || ''}`);
  let best = null;
  for (const [pkey, p] of procurementProfileEntries(profile)) {
    if (!isObj(p)) continue;
    const pTitle = String(p.title || p.name || '');
    const pText = `${pTitle} ${String(p.sku || '')} ${String(p.code || '')}`;
    const pCodes = procurementCodesInText(pText);
    const codeHit = codes.some((c) => c !== '0' && pCodes.includes(c));
    const price = toInt(String(p.price ?? p.price_num ?? '').replace(/[^0-9]/g, ''), 0);
    const stockRaw = p.stock ?? p.inventory;
    const stock = stockRaw === null || stockRaw === undefined || stockRaw === '' ? 0 : toInt(stockRaw, 0);
    let score = 0;
    if (codeHit) score += 50;
    if (titleNeedle && pTitle) {
      const a = reconNormTitle(titleNeedle);
      const b = reconNormTitle(pTitle);
      if (a && b) {
        if (a === b) score += 50;
        else {
          const wordsA = new Set(a.split(/\s+/).filter(Boolean));
          const wordsB = b.split(/\s+/).filter(Boolean);
          let inter = 0;
          for (const w of wordsB) if (wordsA.has(w)) inter++;
          const union = new Set([...wordsA, ...wordsB]).size;
          score += union > 0 ? Math.round((inter / union) * 40) : 0;
        }
      }
    }
    if (score <= 0 && !pTitle) continue;
    const cand = {
      key: String(pkey || p.key || ''),
      title: pTitle,
      price,
      stock,
      in_stock: stock > 0,
      link: String(p.link || p.url || ''),
      image: String(p.image || ''),
      score,
      platform: procurementProfilePlatform(profile),
      variations: Array.isArray(p.variations) ? p.variations : [],
    };
    if (!best || cand.score > best.score || (cand.score === best.score && cand.price > 0 && (best.price <= 0 || cand.price < best.price))) {
      best = cand;
    }
  }
  return best;
}

function procurementEnrichVariations(vars, sale = 0, commission = 0, fixed = 0, qty = 1, settings = {}, baseCost = 0, explicitCommission = -1, targetMarginPct = -1, shippingTotal = 0) {
  const out = [];
  const prices = [];
  const recPrices = [];
  qty = Math.max(1, qty);
  shippingTotal = Math.max(0, shippingTotal);
  const shippingUnit = shippingTotal > 0 ? Math.round(shippingTotal / qty) : 0;
  const commPct = parseFloat(settings?.bsl_commission_pct ?? 15) || 0;
  const tMargin = targetMarginPct >= 0
    ? Math.round(Math.max(0, Math.min(95, targetMarginPct)) * 100) / 100
    : procurementItemTargetMargin({}, settings);
  const expComm = explicitCommission >= 0
    ? explicitCommission
    : ((sale > 0 && commission > 0 && commission === Math.round(sale * (commPct / 100))) ? 0 : Math.max(0, commission));
  for (const v of Array.isArray(vars) ? vars : []) {
    if (!isObj(v)) continue;
    const attrs = isObj(v.attributes) ? v.attributes : {};
    let lbl = String(v.label || '').trim();
    if (lbl === '' && Object.keys(attrs).length) {
      lbl = Object.entries(attrs).map(([k, val]) => `${k}: ${val}`).join(' · ');
    }
    if (lbl === '') lbl = String(v.title || 'تنوع');
    const vp = Math.max(0, toInt(v.price, 0));
    const effCost = vp > 0 ? vp : Math.max(0, baseCost);
    const effCostWithShip = effCost > 0 ? effCost + shippingUnit : 0;
    const stk = Math.max(0, toInt(v.stock, 0));
    const inStk = !!v.in_stock || stk > 0;
    const profit = procurementProfitMetrics(sale, effCost, commission, fixed, qty, settings, expComm, tMargin, shippingTotal);
    const row = {
      variation_id: toInt(v.variation_id ?? v.id, 0),
      attributes: attrs,
      label: lbl,
      price: vp,
      stock: stk,
      in_stock: inStk,
      effective_cost_unit: effCostWithShip,
      profit,
      recommended_price: profit.recommended_price,
      eligible: sale > 0 && effCost > 0 && inStk && profit.eligible_profit,
    };
    out.push(row);
    if (vp > 0) prices.push(vp);
    if (profit.recommended_price > 0) recPrices.push(profit.recommended_price);
  }
  return {
    variations: out,
    price_min: prices.length ? Math.min(...prices) : 0,
    price_max: prices.length ? Math.max(...prices) : 0,
    price_varies: new Set(prices).size > 1,
    recommended_price_min: recPrices.length ? Math.min(...recPrices) : 0,
    recommended_price_max: recPrices.length ? Math.max(...recPrices) : 0,
  };
}

const PROCUREMENT_ELIGIBILITY_PLATFORMS = ['all', 'basalam', 'digikala', 'snappshop', 'torob', 'emalls'];

function procurementEligibilityCapabilities() {
  return {
    ok: true,
    version: LEGACY_VERSION,
    research_action: 'research',
    deep_basalam_action: 'deep_basalam',
    deep_digikala_action: 'deep_digikala',
    update_all_shops_price_action: 'update_all_shops_price',
    method: 'POST',
    fields: ['title', 'sale_price', 'qty', 'commission', 'target_margin_pct', 'inquiry_mode', 'shipping_cost', 'platform', 'exact_title', 'exact_title_around'],
    platforms: PROCUREMENT_ELIGIBILITY_PLATFORMS,
    default_basalam_commission_pct: 15,
    recommended_margin_pct: 14,
    default_order_shipping_cost: 150000,
    callable: 's4ProcurementResearchItem',
    storefront_plugin: true,
    note: 'Node: capabilities + stored-profile research; live profile fetch and direct digikala/torob/emalls scrapers are not ported.',
  };
}

async function procurementEligibilityResearch(store, q, fields) {
  const settings = {
    bsl_commission_pct: 15,
    recommended_margin_pct: 14,
    fixed_cost_per_item: 0,
    min_margin_pct: 10,
    min_net_profit_toman: 0,
    default_order_shipping_cost: 150000,
  };
  const item = {
    title: String(fields?.title ?? param(q, null, 'title') ?? '').trim(),
    sku: String(fields?.sku ?? param(q, null, 'sku') ?? ''),
    unit_price: procurementParseIntInput(fields?.sale_price ?? fields?.unit_price ?? param(q, null, 'sale_price'), 0),
    qty: Math.max(1, procurementParseIntInput(fields?.qty ?? param(q, null, 'qty'), 1) || 1),
    commission: Math.max(0, procurementParseIntInput(fields?.commission ?? param(q, null, 'commission'), 0)),
    target_margin_pct: fields?.target_margin_pct ?? param(q, null, 'target_margin_pct'),
    inquiry_mode: String(fields?.inquiry_mode ?? param(q, null, 'inquiry_mode') ?? ''),
    shipping_cost: fields?.shipping_cost ?? param(q, null, 'shipping_cost'),
    is_order_inquiry: String(fields?.inquiry_mode ?? param(q, null, 'inquiry_mode') ?? '').toLowerCase() === 'order',
    platform_filter: String(fields?.platform ?? param(q, null, 'platform') ?? 'all').trim().toLowerCase(),
    exact_title: truthy(fields?.exact_title ?? param(q, null, 'exact_title')),
    exact_title_around: truthy(fields?.exact_title_around ?? param(q, null, 'exact_title_around')),
  };
  if (!PROCUREMENT_ELIGIBILITY_PLATFORMS.includes(item.platform_filter)) item.platform_filter = 'all';
  if (item.title === '') {
    return { ok: false, error: 'عنوان محصول لازم است', version: LEGACY_VERSION };
  }
  const profiles = await store.loadProfiles();
  const codes = procurementCodesInText(`${item.title} ${item.sku}`);
  const codesSet = new Set(codes);
  const sale = Math.max(0, item.unit_price);
  const qty = item.qty;
  const explicitCommission = item.commission;
  const commPct = settings.bsl_commission_pct;
  const targetMargin = procurementItemTargetMargin(item, settings);
  const inq = procurementInquiryShipping(item, settings);
  const shippingTotal = inq.shipping_cost_total;
  const shippingUnit = inq.shipping_cost_unit;
  const commission = explicitCommission > 0 ? explicitCommission : Math.round(sale * (commPct / 100));
  const fixed = settings.fixed_cost_per_item;

  const out = [];
  let checked = 0;
  for (const [key, profile] of Object.entries(profiles || {})) {
    if (!isObj(profile)) continue;
    const platform = procurementProfilePlatform(profile);
    if (item.platform_filter !== 'all' && platform !== item.platform_filter) continue;
    const suffix = String(profile.titleSuffix || '');
    const suffixCodes = procurementCodesInText(suffix);
    const codeHit = suffixCodes.some((c) => codesSet.has(c));
    if (codes.length > 0 && suffix !== '' && !codeHit && !codes.some((c) => suffix.includes(c))) {
      // supplied code is authoritative when the profile carries a suffix code
      const profileHasCode = suffixCodes.length > 0;
      if (profileHasCode) continue;
    }
    checked++;
    const cand = procurementCandidateForItem(key, profile, item);
    const cost = cand ? Math.max(0, cand.price) : 0;
    const rowShipTotal = cost > 0 ? shippingTotal : 0;
    const rowShipUnit = cost > 0 ? shippingUnit : 0;
    const effCost = cost > 0 ? cost + rowShipUnit : 0;
    const profit = procurementProfitMetrics(sale, cost, commission, fixed, qty, settings, explicitCommission, targetMargin, rowShipTotal);
    let stock = 0;
    if (cand) {
      const variant = Array.isArray(cand.variations) && cand.variations.length ? cand.variations.find((v) => isObj(v) && (v.in_stock || toInt(v.stock, 0) > 0)) : null;
      stock = variant ? (variant.in_stock ? Math.max(1, toInt(variant.stock, 0)) : toInt(variant.stock, 0)) : toInt(cand.stock, 0);
    }
    const ev = cand ? procurementEnrichVariations(cand.variations || [], sale, commission, fixed, qty, settings, cost, explicitCommission, targetMargin, shippingTotal) : { variations: [], price_min: 0, price_max: 0, price_varies: false, recommended_price_min: 0, recommended_price_max: 0 };
    const row = {
      ok: !!cand && cost > 0,
      profile_key: key,
      profile_name: String(profile.name || key),
      supplier_url: String(profile.url || ''),
      suffix,
      source_platform: platform,
      candidate: cand ? { ...cand, variations: ev.variations, price_min: ev.price_min, price_max: ev.price_max, price_varies: ev.price_varies } : null,
      products_count: procurementProfileEntries(profile).length,
      sale_unit: sale,
      cost_unit: cost,
      shipping_cost_total: rowShipTotal,
      shipping_cost_unit: rowShipUnit,
      effective_cost_unit: effCost,
      qty,
      inquiry_mode: inq.inquiry_mode,
      commission_unit: commission,
      explicit_commission_unit: explicitCommission,
      commission_pct: commPct,
      fixed_cost_unit: fixed,
      profit,
      recommended_price: profit.recommended_price,
      recommended_margin_pct: profit.recommended_margin_pct,
      recommended_net_profit_unit: profit.recommended_net_profit_unit,
      recommended_commission_pct: profit.recommended_commission_pct,
      recommended_price_min: ev.recommended_price_min,
      recommended_price_max: ev.recommended_price_max,
      eligible: !!(cand && cost > 0 && stock > 0 && profit.eligible_profit),
      stock,
      variations: ev.variations,
      price_min: ev.price_min,
      price_max: ev.price_max,
      price_varies: ev.price_varies,
      live: false,
    };
    out.push(row);
  }
  const hasSalePrice = sale > 0;
  out.sort((a, b) => {
    const ea = a.eligible ? 1 : 0;
    const eb = b.eligible ? 1 : 0;
    if (eb !== ea) return eb - ea;
    const ca = a.candidate ? 1 : 0;
    const cb = b.candidate ? 1 : 0;
    if (cb !== ca) return cb - ca;
    if (hasSalePrice) {
      const pa = a.profit?.net_profit_unit ?? Number.MIN_SAFE_INTEGER;
      const pb = b.profit?.net_profit_unit ?? Number.MIN_SAFE_INTEGER;
      if (pb !== pa) return pb - pa;
      return (b.candidate?.score || 0) - (a.candidate?.score || 0);
    }
    const sa = a.stock > 0 ? 1 : 0;
    const sb = b.stock > 0 ? 1 : 0;
    if (sb !== sa) return sb - sa;
    const scoreDiff = Math.round((b.candidate?.score || 0) * 1e2) / 1e2 - Math.round((a.candidate?.score || 0) * 1e2) / 1e2;
    if (scoreDiff !== 0) return scoreDiff;
    return (a.cost_unit || Number.MAX_SAFE_INTEGER) - (b.cost_unit || Number.MAX_SAFE_INTEGER);
  });
  return {
    ok: true,
    version: LEGACY_VERSION,
    platform: item.platform_filter,
    query: item.title,
    exact_title: !!item.exact_title,
    exact_title_around: !!(item.exact_title && item.exact_title_around),
    recommended_target_margin_pct: targetMargin,
    inquiry_mode: inq.inquiry_mode,
    shipping_cost: shippingTotal,
    shipping_cost_unit: shippingUnit,
    qty,
    profit_rules: { min_margin_pct: settings.min_margin_pct, min_net_profit_toman: settings.min_net_profit_toman },
    codes,
    profiles_checked: checked,
    direct_digikala_count: 0,
    direct_digikala_errors: [],
    direct_torob_count: 0,
    direct_torob_errors: [],
    direct_emalls_count: 0,
    direct_emalls_errors: [],
    eligible_profiles: out.filter((x) => x.eligible).length,
    own_shop_filtered: 0,
    results: out,
    checked_at: nowSec(),
    live: false,
    note: 'Node stored-profile research; live fetch + direct site search deferred.',
  };
}

async function handleProcurementEligibility(store, q, fields, res) {
  const act = String(fields?.procurement_eligibility_api ?? param(q, null, 'procurement_eligibility_api') ?? 'capabilities').trim();
  if (act === 'capabilities' || act === '') {
    return sendJson(res, procurementEligibilityCapabilities());
  }
  if (act === 'research' || act === 'deep_basalam' || act === 'deep_digikala') {
    const result = await procurementEligibilityResearch(store, q, fields || {});
    const status = result.ok ? 200 : (String(result.error || '').includes('لازم') ? 422 : 200);
    return sendJson(res, result, status);
  }
  if (act === 'update_all_shops_price') {
    let payload = {};
    const rawPayload = String(fields?.payload || '');
    if (rawPayload) {
      try { const t = JSON.parse(rawPayload); if (isObj(t)) payload = t; } catch { /* ignore */ }
    }
    const input = {
      query_title: String(fields?.query_title || fields?.title || payload.query_title || payload.title || ''),
      cand_title: String(fields?.cand_title || payload.cand_title || ''),
      profile_key: String(fields?.profile_key || payload.profile_key || ''),
      product_key: String(fields?.product_key || payload.product_key || ''),
      sku: String(fields?.sku || payload.sku || ''),
      cand_vendor_id: toInt(fields?.cand_vendor_id ?? payload.cand_vendor_id, 0),
      cand_product_id: toInt(fields?.cand_product_id ?? payload.cand_product_id, 0),
      recommended_price: toInt(fields?.recommended_price ?? payload.recommended_price, 0),
      recommended_margin_pct: parseFloat(fields?.recommended_margin_pct ?? payload.recommended_margin_pct ?? 14) || 14,
      cost_unit: toInt(fields?.cost_unit ?? payload.cost_unit, 0),
      effective_cost_unit: toInt(fields?.effective_cost_unit ?? payload.effective_cost_unit, 0),
      ...payload,
    };
    // Node: no multi-shop price fan-out wired for eligibility; report honestly.
    return sendJson(res, {
      ok: false,
      error: 'update_all_shops_price not available in Node eligibility research',
      shops: {},
      input,
      version: LEGACY_VERSION,
    }, 422);
  }
  return sendJson(res, { ok: false, error: 'عملیات ناشناخته', version: LEGACY_VERSION }, 422);
}

// --------------------------------------------------------------------------
// bsl_cats status/clear/rebuild + suggest_selectors
// --------------------------------------------------------------------------

const BSL_CATS_TTL_SEC = 30 * 24 * 3600;

function bslCatsStatusOf(cache) {
  const items = Array.isArray(cache?.items) ? cache.items : [];
  const at = toInt(cache?.at ?? cache?.fetched_at, 0);
  if (!items.length) return { cached: false, count: 0, at: 0, fresh: false, levels: [] };
  return {
    cached: true,
    count: toInt(cache?.count, items.length),
    at,
    fresh: at > 0 && (nowSec() - at) < BSL_CATS_TTL_SEC,
    roots: toInt(cache?.roots, 0),
    levels: Array.isArray(cache?.levels) ? cache.levels : [],
  };
}

async function handleBslCats(store, q, res) {
  if (truthy(param(q, null, 'clear'))) {
    const existed = existsSync(store.filePath('bsl_categories.json'));
    if (existed) {
      try { await rm(store.filePath('bsl_categories.json'), { force: true }); } catch { /* ignore */ }
    }
    return sendJson(res, { ok: true, cleared: existed });
  }
  if (truthy(param(q, null, 'rebuild'))) {
    const cn = await store.loadConnections().catch(() => ({}));
    let tk = '';
    try {
      const shops = await bslAllShops(cn);
      for (const sh of shops || []) {
        const t = String(sh?.token || '').trim();
        if (t) { tk = t; break; }
      }
    } catch { /* ignore */ }
    if (!tk) {
      const b = isObj(cn.basalam) ? cn.basalam : {};
      tk = String(b.token || '').trim();
    }
    if (!tk) return sendJson(res, { ok: false, error: 'توکنِ باسلام موجود نیست' });
    const fresh = await bslCatsFetch(cn, tk).catch(() => ({ ok: false, items: [] }));
    if (!fresh?.ok) return sendJson(res, { ok: false, rebuilt: true, count: 0, error: 'دريافت دسته‌ها ناموفق بود', cache: bslCatsStatusOf(await bslCatsRead(store).catch(() => null)) });
    await bslCatsWrite(store, fresh.items, fresh.roots);
    const cache = await bslCatsRead(store);
    return sendJson(res, { ok: true, rebuilt: true, count: (cache.items || []).length, cache: bslCatsStatusOf(cache) });
  }
  const st = bslCatsStatusOf(await bslCatsRead(store).catch(() => null));
  return sendJson(res, {
    ok: true, ...st,
    ttl: BSL_CATS_TTL_SEC,
    at_h: st.at ? new Date(st.at * 1000).toISOString().slice(0, 16).replace('T', ' ') : '—',
    age_fa: st.at ? `${Math.max(0, Math.floor((nowSec() - st.at) / 86400))} روز` : '—',
  });
}

async function handleSuggestSelectors(store, q, res) {
  const url = normalizeInputUrl(String(param(q, null, 'suggest_selectors') || ''));
  if (!validHttpUrl(url)) return sendJson(res, { ok: false, error: 'Invalid URL' });
  let r = await fetchHtml(url, 15).catch(() => ({ ok: false, code: 0, html: '', error: 'fetch failed' }));
  const isEmalls = /emalls\.ir/i.test(url);
  if ((!r?.ok || (isEmalls && !String(r.html || '').includes('~id~')))) {
    const smart = await fetchHtmlSmart(url, 25, await store.loadConnections().catch(() => null)).catch(() => null);
    if (smart?.ok) r = smart;
  }
  if (!r?.ok) return sendJson(res, { ok: false, error: String(r?.error || 'fetch failed') });
  const html = String(r.html || '');
  let doc = null;
  try { doc = parseHtml(html); } catch { doc = null; }
  const containerPatterns = [
    'li.product', 'div.product', 'div.product-card', 'div.product-item',
    'article.product', 'div.card', 'div.col', 'div.item', 'li.col', 'article', 'li',
  ];
  const containers = [];
  if (doc) {
    for (const sel of containerPatterns) {
      let nodes = [];
      try { nodes = queryAllCss(doc, sel); } catch { nodes = []; }
      if (!nodes.length) continue;
      let usable = 0;
      for (const n of nodes) {
        let hasLink = false;
        let hasTitle = false;
        let hasImg = false;
        try { hasLink = queryAllCss(n, 'a[href]').length > 0; } catch { /* ignore */ }
        try { hasTitle = queryAllCss(n, 'h1, h2, h3, a[title], [class*="title"]').length > 0; } catch { /* ignore */ }
        try { hasImg = queryAllCss(n, 'img').length > 0; } catch { /* ignore */ }
        if (hasLink && (hasTitle || hasImg)) usable++;
      }
      if (usable >= 2) containers.push({ selector: sel, count: usable });
    }
  }
  containers.sort((a, b) => b.count - a.count);
  const presets = (list) => list.map((s) => ({ selector: s }));
  return sendJson(res, {
    ok: true,
    suggestions: {
      container: containers,
      title: presets(['h2.title', 'h3.title', 'h2.product-title', 'a.product-title', 'h2 a', 'h3 a', 'h4 a', 'a.title', 'span.title', 'div.title a']),
      price: presets(['span.price', 'div.price', 'span.amount', 'ins .amount', 'span.woocommerce-Price-amount', 'p.price']),
      link: presets(['a[href*="~id~"]', 'a.woocommerce-LoopProduct-link', 'a.product-link', 'a[href*="product"]', 'h2 a', 'h3 a', 'a.title']),
      image: presets(['img.wp-post-image', 'img.product-image', 'img.attachment-woocommerce', 'img[data-src]', 'img.lazy', 'img']),
    },
  });
}

// --------------------------------------------------------------------------
// wp_plugins — WordPress plugins submenu status/save (Stage 10)
// --------------------------------------------------------------------------

async function wpPluginStatus(store) {
  const cn = await store.loadConnections().catch(() => ({}));
  const woo = isObj(cn.woocommerce) ? cn.woocommerce : {};
  const ssCfg = standaloneConfig(cn);
  const orders = await store.readJsonRaw(STANDALONE_ORDERS_FILE).catch(() => null);
  const orderList = isObj(orders) ? Object.values(orders) : [];
  let lastOrderAt = 0;
  let pending = 0;
  let paid = 0;
  for (const o of orderList) {
    if (!isObj(o)) continue;
    lastOrderAt = Math.max(lastOrderAt, toInt(o.created_at, 0));
    if (o.status === 'pending_manual_payment' || o.status === 'awaiting_payment') pending++;
    if (o.status === 'paid') paid++;
  }
  const bridgeSecret = String(ssCfg.payment_bridge_secret || '').trim();
  return {
    ok: true,
    version: LEGACY_VERSION,
    woocommerce: {
      configured: String(woo.store_url || '').trim() !== ''
        && String(woo.consumer_key || '').trim() !== ''
        && String(woo.consumer_secret || '').trim() !== '',
      enabled: truthy(woo.enabled),
      store_url: String(woo.store_url || ''),
      has_consumer_key: String(woo.consumer_key || '').trim() !== '',
      has_consumer_secret: String(woo.consumer_secret || '').trim() !== '',
      sync_mode: String(woo.sync_mode || 'api'),
    },
    storefront: {
      enabled: standaloneCodeEmpty(cn, null),
      always_on: true,
      root_active: standaloneCodeEmpty(cn, null),
      shop_title: String(ssCfg.shop_title || ''),
      products_per_page: toInt(ssCfg.products_per_page, 20),
      currency_symbol: String(ssCfg.currency_symbol || 'تومان'),
      scraper_code_set: String(ssCfg.scraper_code || '').trim() !== '',
      admin_paths: ['/admin', '/scraper', '/index.html'],
    },
    bridge: {
      secret_set: bridgeSecret !== '',
      secret_masked: bridgeSecret ? '••••' + bridgeSecret.slice(-4) : '',
      orders_total: orderList.length,
      orders_pending: pending,
      orders_paid: paid,
      last_order_at: lastOrderAt,
    },
    wordpress: wpSiteStatus(cn),
    adapters: Object.entries(SUPPORTED_ADAPTERS).map(([id, meta]) => {
      const ac = standaloneAdapterConfig(ssCfg, id);
      return {
        id, title: meta.title,
        enabled: truthy(ac.enabled),
        ready: truthy(ac.enabled) && isHttpUrlSafe(ac.bridge_url),
        bridge_url: String(ac.bridge_url || ''),
      };
    }),
  };
}
function isHttpUrlSafe(u) {
  try {
    const p = new URL(String(u || '').trim());
    return (p.protocol === 'http:' || p.protocol === 'https:') && p.hostname !== '';
  } catch { return false; }
}
function wpMaskedInput(v) {
  const s = String(v ?? '');
  return s === '' || s.startsWith('•');
}

async function handleWpPluginSave(store, q, fields, res) {
  const plugin = String(fields.plugin || param(q, null, 'plugin') || '').trim().toLowerCase();
  const cn = await store.loadConnections().catch(() => ({}));
  if (plugin === 'woocommerce') {
    const cur = isObj(cn.woocommerce) ? { ...cn.woocommerce } : {};
    if (fields.woo_url !== undefined) cur.store_url = String(fields.woo_url).trim();
    if (fields.woo_key !== undefined && !wpMaskedInput(fields.woo_key)) cur.consumer_key = String(fields.woo_key).trim();
    if (fields.woo_secret !== undefined && !wpMaskedInput(fields.woo_secret)) cur.consumer_secret = String(fields.woo_secret).trim();
    if (fields.woo_enabled !== undefined) cur.enabled = truthy(fields.woo_enabled);
    if (fields.woo_mode !== undefined) cur.sync_mode = String(fields.woo_mode) === 'direct' ? 'direct' : 'api';
    const r = await saveConnectionsAction(store, { woocommerce: JSON.stringify(cur) });
    if (!r?.payload?.ok) return sendJson(res, { ok: false, error: String(r?.payload?.error || 'save failed') }, r?.status || 500);
    return sendJson(res, { ok: true, plugins: await wpPluginStatus(store) });
  }
  if (plugin === 'storefront' || plugin === 'bridge') {
    const cur = isObj(cn.standalone_storefront) ? { ...cn.standalone_storefront } : {};
    if (plugin === 'storefront') {
      if (fields.sf_enabled !== undefined) cur.enabled = truthy(fields.sf_enabled);
      if (fields.shop_title !== undefined) cur.shop_title = String(fields.shop_title).slice(0, 180);
    } else {
      if (truthy(fields.generate)) {
        cur.payment_bridge_secret = randomBytes(24).toString('hex');
      } else if (fields.bridge_secret !== undefined && !wpMaskedInput(fields.bridge_secret)) {
        cur.payment_bridge_secret = String(fields.bridge_secret).trim().slice(0, 500);
      }
    }
    const r = await saveConnectionsAction(store, { standalone_storefront: JSON.stringify(cur) });
    if (!r?.payload?.ok) return sendJson(res, { ok: false, error: String(r?.payload?.error || 'save failed') }, r?.status || 500);
    return sendJson(res, { ok: true, plugins: await wpPluginStatus(store) });
  }
  return sendJson(res, { ok: false, error: 'افزونهٔ نامعتبر' }, 422);
}
// --------------------------------------------------------------------------
// wp_site_* — connected WordPress site plugin manager (v10.792)
// --------------------------------------------------------------------------

async function handleWpSiteSave(store, q, fields, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const cur = isObj(cn.wordpress) ? { ...cn.wordpress } : {};
  const siteUrl = param(q, fields, 'wp_site_url').trim();
  if (siteUrl !== '' && !isHttpUrlSafe(siteUrl)) {
    return sendJson(res, { ok: false, error: 'آدرس سایت وردپرس نامعتبر است (باید با http:// یا https:// شروع شود)' }, 422);
  }
  cur.site_url = siteUrl.replace(/\/+$/, '');
  const username = param(q, fields, 'wp_username').trim();
  if (username !== '') cur.username = username;
  // Secrets: blank/masked inputs never overwrite; '__CLEAR__' clears.
  const applySecret = (key, incoming) => {
    const v = String(incoming ?? '').trim();
    if (v === '__CLEAR__') { cur[key] = ''; return; }
    if (v !== '' && !wpMaskedInput(v)) cur[key] = v;
  };
  applySecret('app_password', param(q, fields, 'wp_app_password'));
  applySecret('password', param(q, fields, 'wp_password'));
  const r = await saveConnectionsAction(store, { wordpress: JSON.stringify(cur) });
  if (!r?.payload?.ok) return sendJson(res, { ok: false, error: String(r?.payload?.error || 'save failed') }, r?.status || 500);
  const fresh = await store.loadConnections().catch(() => ({}));
  return sendJson(res, { ok: true, wordpress: wpSiteStatus(fresh) });
}

async function wpRestCfgOrError(store, res) {
  const cn = await store.loadConnections().catch(() => ({}));
  const cfg = wpSiteConfig(cn);
  if (!cfg.site_url) {
    sendJson(res, { ok: false, error: 'آدرس سایت وردپرس ثبت نشده است؛ ابتدا اتصال وردپرس را تنظیم کنید.' });
    return null;
  }
  if (!wpRestAuthOptions(cfg).length) {
    sendJson(res, { ok: false, error: 'برای مدیریت افزونه‌ها از طریق REST، Application Password مدیر وردپرس (یا کلیدهای ووکامرس) را در بخش اتصال وردپرس ثبت کنید.' });
    return null;
  }
  return cfg;
}

async function handleWpSitePlugins(store, res) {
  const cfg = await wpRestCfgOrError(store, res);
  if (!cfg) return true;
  const r = await wpListPlugins(cfg);
  if (!r.ok) return sendJson(res, { ok: false, error: wpErrorFa(r, 'خواندن فهرست افزونه‌ها ناموفق بود'), wp_code: r.wp_code || '', code: r.code || 0 });
  return sendJson(res, { ok: true, site_url: cfg.site_url, auth_mode: r.auth_mode || '', plugins: r.plugins });
}

async function handleWpSitePluginInstall(store, q, fields, res) {
  const slug = param(q, fields, 'slug').trim().toLowerCase();
  if (!isValidPluginSlug(slug)) return sendJson(res, { ok: false, error: 'شناسهٔ (slug) افزونه نامعتبر است؛ فقط حروف کوچک، عدد و خط تیره مجاز است.' }, 422);
  const cfg = await wpRestCfgOrError(store, res);
  if (!cfg) return true;
  const activate = truthy(param(q, fields, 'activate'));
  const r = await wpInstallFromOrg(cfg, slug, activate);
  if (!r.ok) return sendJson(res, { ok: false, error: wpErrorFa(r, 'نصب افزونه ناموفق بود'), wp_code: r.wp_code || '', code: r.code || 0 });
  return sendJson(res, { ok: true, plugin: r.plugin });
}

async function handleWpSitePluginToggle(store, q, fields, res) {
  const plugin = sanitizePluginPath(param(q, fields, 'plugin'));
  const status = param(q, fields, 'status').trim().toLowerCase();
  if (!plugin) return sendJson(res, { ok: false, error: 'شناسهٔ افزونه نامعتبر است.' }, 422);
  if (status !== 'active' && status !== 'inactive') return sendJson(res, { ok: false, error: 'وضعیت نامعتبر است (active|inactive).' }, 422);
  const cfg = await wpRestCfgOrError(store, res);
  if (!cfg) return true;
  const r = await wpSetPluginStatus(cfg, plugin, status);
  if (!r.ok) return sendJson(res, { ok: false, error: wpErrorFa(r, 'تغییر وضعیت افزونه ناموفق بود'), wp_code: r.wp_code || '', code: r.code || 0 });
  return sendJson(res, { ok: true, plugin: r.plugin });
}

async function handleWpSitePluginDelete(store, q, fields, res) {
  const plugin = sanitizePluginPath(param(q, fields, 'plugin'));
  if (!plugin) return sendJson(res, { ok: false, error: 'شناسهٔ افزونه نامعتبر است.' }, 422);
  const cfg = await wpRestCfgOrError(store, res);
  if (!cfg) return true;
  const r = await wpDeletePlugin(cfg, plugin);
  if (!r.ok) return sendJson(res, { ok: false, error: wpErrorFa(r, 'حذف افزونه ناموفق بود؛ افزونه باید ابتدا غیرفعال شده باشد'), wp_code: r.wp_code || '', code: r.code || 0 });
  return sendJson(res, { ok: true, plugin });
}

async function handleWpSitePluginUpload(store, q, fields, files, res) {
  const file = files?.pluginzip;
  if (!file || !file.data) return sendJson(res, { ok: false, error: 'فایل زیپ افزونه دریافت نشد.' }, 422);
  if (!isZipBuffer(file.data)) return sendJson(res, { ok: false, error: 'فایل ارسالی یک فایل ZIP معتبر نیست.' }, 422);
  const cn = await store.loadConnections().catch(() => ({}));
  const cfg = wpSiteConfig(cn);
  if (!cfg.site_url) return sendJson(res, { ok: false, error: 'آدرس سایت وردپرس ثبت نشده است؛ ابتدا اتصال وردپرس را تنظیم کنید.' });
  const activate = truthy(param(q, fields, 'activate'));
  const r = await wpInstallPluginZip(cfg, { filename: file.filename || 'plugin.zip', data: file.data }, activate);
  if (!r.ok) return sendJson(res, { ok: false, error: wpZipErrorFa(r.step, r.error) });
  const out = { ok: true, plugin: r.plugin, activated: Boolean(r.activated) };
  if (r.activate_error) { out.activated = false; out.warning = r.activate_error; }
  return sendJson(res, out);
}

async function handleWpSitePluginSearch(store, q, fields, res) {
  const r = await wpOrgSearch(param(q, fields, 'q'));
  if (!r.ok) return sendJson(res, { ok: false, error: r.error === 'timeout' ? 'جستجو در مخزن وردپرس طول کشید (تایم‌اوت).' : String(r.error), results: [] });
  return sendJson(res, { ok: true, results: r.results });
}
