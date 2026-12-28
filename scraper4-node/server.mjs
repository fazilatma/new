// scraper4-node — Node.js port of the legacy scraper4.php admin app (v10.778).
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
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildPageUrlCustom, normalizeKind } from './src/compat/pagination.mjs';
import { productKey } from './src/compat/productKey.mjs';
import { normalizeInputUrl, profileKey } from './src/compat/urls.mjs';
import { extractPrice, extractPriceNum, normalizeHtml, normalizeText } from './src/compat/text.mjs';
import { applyThemeToHtml, themeFromCookieHeader } from './src/theme.mjs';
import { createStore } from './src/store.mjs';
import { saveConnections } from './src/connections.mjs';
import {
  getCodeAutoUpdate,
  getCodeUpdateStatus,
  getCronRunDeferred,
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

export const LEGACY_VERSION = '10.778';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = join(HERE, 'public');
const INDEX_FILE = join(PUBLIC_DIR, 'index.html');
const STARTED_AT = Date.now();
const PAGE_PATHS = new Set(['/', '/index.html', '/index.php', '/scraper4.php']);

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

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  });
  res.end(text);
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
    const profiles = await store.loadProfiles();
    const rows = store.profileSummaryRows(profiles);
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
async function handleStage2Get(store, q, res) {
  const disk = await diskMeta();
  if (q.has('load_profile')) {
    sendJson(res, 200, await getLoadProfile(store, q.get('load_profile')));
    return true;
  }
  if (q.has('runtime_health')) {
    sendJson(res, 200, getRuntimeHealth(LEGACY_VERSION));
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
  if (q.has('ops_feedback')) {
    const repair = q.has('repair') && q.get('repair') !== '0' && q.get('repair') !== '';
    sendJson(res, 200, await getOpsFeedback(store, LEGACY_VERSION, { repair }));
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
    sendJson(res, 200, await getCronRunDeferred(store, LEGACY_VERSION));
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
  const dataDir = options.dataDir || process.env.S4_DATA_DIR || HERE;
  const store = createStore(dataDir);
  return createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;
      const q = url.searchParams;
      const isHealth = pathname === '/healthz' || pathname === '/api/health';
      const legacyOrigin = process.env.S4_PHP_ORIGIN || '';
      const isPagePath = PAGE_PATHS.has(pathname);

      // Boot triage + health are always answered by Node itself.
      if (q.has('ping') && req.method === 'GET') return handlePing(res);
      if (isHealth && req.method === 'GET') return handleHealth(res, dataDir);

      // The preserved UI page load itself (no query string) is served by Node.
      const isPageLoad = isPagePath && !url.search && req.method === 'GET';
      if (isPageLoad) return serveIndex(req, res, store);

      if (COMPAT_ROUTES[pathname] && req.method === 'GET') {
        return sendJson(res, 200, COMPAT_ROUTES[pathname](q));
      }

      // Stage-2 GET pollers (page-path query endpoints).
      if (req.method === 'GET' && isPagePath) {
        if (await handleStage2Get(store, q, res)) return;
      }

      // Stage-2 POST endpoints on the page path.  The body is buffered
      // once so un-migrated actions can still be proxied raw.
      if (req.method === 'POST' && isPagePath) {
        let raw;
        try {
          raw = await readBody(req, DEFAULT_BODY_LIMIT);
        } catch (err) {
          if (err instanceof BodyTooLargeError) {
            return sendJson(res, 413, { ok: false, error: 'body_too_large' });
          }
          throw err;
        }
        const parsed = parseBodyBuffer(raw, String(req.headers['content-type'] || ''));
        const fields = parsed.fields;
        const action = String(fields.action || '');
        if (action === 'load_connections') {
          return sendJson(res, 200, { ok: true, connections: await store.loadConnections() });
        }
        if (action === 'save_connections') {
          const result = await saveConnections(store, fields);
          return sendJson(res, result.status, result.payload);
        }
        if (action === 'sync_matrix_status' || q.has('sm_live_status')) {
          return sendJson(res, 200, await getSyncMatrixStatus(store));
        }
        if ('settings_menu_click' in fields) {
          return sendJson(res, 200, await recordSettingsMenuClick(store, fields));
        }
        if (action === 'php_runtime_status') {
          return sendJson(res, 200, getPhpRuntimeStatus(LEGACY_VERSION));
        }
        if (action === 'php_runtime_apply') {
          return sendJson(res, 200, { ok: false, http: 400, error: 'php_runtime_apply_not_applicable_to_node', deferred: true });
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
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8000);
  const host = process.env.HOST || '0.0.0.0';
  const dataDir = process.env.S4_DATA_DIR || HERE;
  const server = createServer({ dataDir });
  server.listen(port, host, () => {
    console.log(`scraper4-node v${LEGACY_VERSION} listening on http://${host}:${port}/ (node ${process.version})`);
    console.log(`data dir: ${dataDir}`);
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
}
