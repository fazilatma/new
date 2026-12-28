// scraper4-node — Node.js port of the legacy scraper4.php admin app (v10.778).
//
// What this server does today (see MIGRATION.md for the full status):
//   * serves the UI with HTML/CSS/JS preserved verbatim from the PHP
//     template (public/index.html, extracted by tools/extract-legacy-ui.py),
//     including the server-side colour-theme mapping keyed by the
//     `scraper_theme` cookie (src/theme.mjs);
//   * answers the legacy boot triage probe `/?ping=1` and `/healthz`;
//   * exposes the already-ported compat helpers under /api/compat/*;
//   * proxies to a legacy PHP origin when S4_PHP_ORIGIN is set, so the
//     not-yet-migrated endpoints keep working through the Node front door
//     during the transition;
//   * otherwise answers un-migrated endpoints with an explicit 501 JSON
//     (never a silent fake success).
//
// No third-party dependencies: Node >= 18 standard library only.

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

export const LEGACY_VERSION = '10.778';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = join(HERE, 'public');
const INDEX_FILE = join(PUBLIC_DIR, 'index.html');
const STARTED_AT = Date.now();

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

let indexCache = null;
async function loadIndexHtml() {
  if (!indexCache) indexCache = await readFile(INDEX_FILE, 'utf8');
  return indexCache;
}

async function serveIndex(req, res) {
  let html;
  try {
    html = await loadIndexHtml();
  } catch {
    return sendText(res, 500, 'public/index.html not found — run tools/extract-legacy-ui.py first\n');
  }
  const themed = applyThemeToHtml(html, themeFromCookieHeader(req.headers.cookie));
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

function handleHealth(res) {
  return sendJson(res, 200, {
    ok: true,
    service: 'scraper4-node',
    legacyVersion: LEGACY_VERSION,
    node: process.version,
    uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
    migrated: ['ui_static', 'theme_filter', 'ping', 'compat_helpers'],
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

export function createServer() {
  return createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;
      const isPing = url.searchParams.has('ping');
      const isHealth = pathname === '/healthz' || pathname === '/api/health';
      const legacyOrigin = process.env.S4_PHP_ORIGIN || '';

      // Boot triage + health are always answered by Node itself.
      if (isPing && req.method === 'GET') return handlePing(res);
      if (isHealth && req.method === 'GET') return handleHealth(res);

      // The preserved UI page load itself (no query string) is served by Node.
      const isPageLoad = pathname === '/' && !url.search && req.method === 'GET';

      // During transition, everything else can be proxied to the legacy PHP app.
      if (legacyOrigin && !isPageLoad && !COMPAT_ROUTES[pathname]) {
        return proxyToLegacy(req, res, legacyOrigin);
      }

      if (isPageLoad) return serveIndex(req, res);

      if (COMPAT_ROUTES[pathname] && req.method === 'GET') {
        return sendJson(res, 200, COMPAT_ROUTES[pathname](url.searchParams));
      }

      if (req.method === 'GET' && pathname !== '/') {
        const served = await serveStatic(req, res, pathname);
        if (served) return;
      }

      return sendJson(res, 501, {
        ok: false,
        error: 'endpoint_not_migrated_yet',
        path: pathname,
        query: [...url.searchParams.keys()],
        legacyVersion: LEGACY_VERSION,
        hint: 'This endpoint is not ported to Node yet. Set S4_PHP_ORIGIN to the legacy PHP service to proxy it during transition. See MIGRATION.md.',
      });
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
  const server = createServer();
  server.listen(port, host, () => {
    console.log(`scraper4-node v${LEGACY_VERSION} listening on http://${host}:${port}/ (node ${process.version})`);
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
