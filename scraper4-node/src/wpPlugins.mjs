// wpPlugins.mjs — WordPress site plugin management (v10.789).
//
// Lets the admin panel manage plugins on the *connected WordPress site*
// (install from wordpress.org by slug, activate/deactivate, delete, list
// installed, and install an uploaded .zip) using WordPress core APIs:
//
//   - REST (WP ≥5.5): POST/GET/DELETE /wp-json/wp/v2/plugins — requires a
//     user with install_plugins/activate_plugins. Preferred auth is an
//     Application Password (WP ≥5.6, HTTPS); the WooCommerce consumer
//     key/secret pair is tried as a fallback when configured.
//   - Zip upload: core REST has no zip endpoint, so this uses the classic
//     wp-admin cookie flow (wp-login.php → plugin-install.php nonce →
//     update.php?action=upload-plugin) with the account password.
//
// Credentials live in connections.wordpress {site_url, username,
// app_password, password}; site_url falls back to woocommerce.store_url.

const WP_ORG_API = 'https://api.wordpress.org/plugins/info/1.2/';

function str(v) { return String(v ?? '').trim(); }
function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function stripTags(s) { return String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); }

// ------------------------------------------------------------ config

/** Resolve the effective WP-site config from a connections object. */
export function wpSiteConfig(cn) {
  const wp = isObj(cn?.wordpress) ? cn.wordpress : {};
  const woo = isObj(cn?.woocommerce) ? cn.woocommerce : {};
  return {
    site_url: str(wp.site_url) || str(woo.store_url),
    username: str(wp.username),
    app_password: str(wp.app_password),
    password: str(wp.password),
    woo_ck: str(woo.consumer_key),
    woo_cs: str(woo.consumer_secret),
  };
}

/** Ordered Basic-auth attempts for WP REST calls. */
export function wpRestAuthOptions(cfg) {
  const out = [];
  if (cfg.username && cfg.app_password) {
    out.push({ label: 'app_password', user: cfg.username, pass: cfg.app_password });
  }
  if (cfg.woo_ck && cfg.woo_cs) {
    out.push({ label: 'woocommerce_keys', user: cfg.woo_ck, pass: cfg.woo_cs });
  }
  return out;
}

/** Masked status block for wp_plugins responses (never leaks secrets). */
export function wpSiteStatus(cn) {
  const cfg = wpSiteConfig(cn);
  const attempts = wpRestAuthOptions(cfg);
  return {
    site_url: cfg.site_url,
    username: cfg.username,
    has_app_password: cfg.app_password !== '',
    has_password: cfg.password !== '',
    app_password_masked: cfg.app_password ? '••••' + cfg.app_password.slice(-4) : '',
    password_masked: cfg.password ? '••••' + cfg.password.slice(-4) : '',
    auth_mode: attempts.length ? attempts[0].label : 'none',
    configured: cfg.site_url !== '' && (attempts.length > 0 || (cfg.username !== '' && cfg.password !== '')),
  };
}

export function wpNotConfiguredError(cfg) {
  if (!cfg.site_url) {
    return 'آدرس سایت وردپرس ثبت نشده است؛ آدرس فروشگاه (ووکامرس) یا آدرس سایت را در بخش اتصال وردپرس وارد کنید.';
  }
  if (!wpRestAuthOptions(cfg).length && !(cfg.username && cfg.password)) {
    return 'اتصال وردپرس تنظیم نشده است؛ نام کاربری مدیر + Application Password (یا کلیدهای ووکامرس) را ثبت کنید.';
  }
  return '';
}

// ------------------------------------------------------------ validation

export function isValidPluginSlug(s) {
  return /^[a-z0-9][a-z0-9-]{0,200}$/.test(str(s));
}

/**
 * Canonicalise a plugin identifier to the REST form `folder/file`
 * (no .php). Accepts `folder/file.php` too. Returns null when invalid.
 */
export function sanitizePluginPath(p) {
  let s = str(p).replace(/\\/g, '/');
  if (!s || s.includes('..') || s.startsWith('/') || s.includes('\0')) return null;
  if (s.toLowerCase().endsWith('.php')) s = s.slice(0, -4);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s)) return null;
  if (s.split('/').some((seg) => seg.startsWith('.'))) return null;
  return s;
}

export function isZipBuffer(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 4
    && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}

// ------------------------------------------------------------ HTTP helpers

async function timedFetch(url, opts, timeoutSec) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(5, timeoutSec || 30) * 1000);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function restUrls(site, path) {
  const base = str(site).replace(/\/+$/, '');
  const clean = String(path).replace(/^\/+/, '');
  const [route, qs] = clean.split('?');
  const pretty = `${base}/wp-json/${clean}`;
  const plain = `${base}/?rest_route=/${route}${qs ? `&${qs}` : ''}`;
  return [pretty, plain];
}

/** One REST attempt (fixed URL + auth). Returns {code, body, text}. */
async function restAttempt(url, auth, method, data, timeoutSec) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Basic ${Buffer.from(`${auth.user}:${auth.pass}`).toString('base64')}`,
  };
  const res = await timedFetch(url, {
    method,
    headers,
    body: data !== null && data !== undefined ? JSON.stringify(data) : undefined,
  }, timeoutSec);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = null; }
  return { code: res.status, body, text };
}

/**
 * WP REST request with permalink fallback (?rest_route=) and auth
 * fallback (app password → WooCommerce keys). Never throws.
 * Returns {ok, code, body, wp_code, message, auth_mode, error}.
 */
export async function wpRestRequest(cfg, method, path, data = null, { timeoutSec = 30 } = {}) {
  const attempts = wpRestAuthOptions(cfg);
  if (!cfg.site_url) return { ok: false, code: 0, body: null, wp_code: '', message: '', auth_mode: 'none', error: 'site_url_missing' };
  if (!attempts.length) return { ok: false, code: 0, body: null, wp_code: '', message: '', auth_mode: 'none', error: 'auth_not_configured' };
  let lastError = '';
  for (let a = 0; a < attempts.length; a++) {
    const auth = attempts[a];
    const urls = restUrls(cfg.site_url, path);
    for (let u = 0; u < urls.length; u++) {
      let r;
      try {
        r = await restAttempt(urls[u], auth, method, data, timeoutSec);
      } catch (err) {
        lastError = err?.name === 'AbortError' ? 'timeout' : String(err?.message || err);
        continue;
      }
      const noRoute = r.code === 404 && (!isObj(r.body) || r.body.code === 'rest_no_route');
      if (noRoute && u === 0) continue; // try ?rest_route= form
      const out = {
        ok: r.code >= 200 && r.code < 300,
        code: r.code,
        body: r.body,
        wp_code: isObj(r.body) ? str(r.body.code) : '',
        message: isObj(r.body) ? stripTags(r.body.message || '') : '',
        auth_mode: auth.label,
        error: '',
      };
      if ((r.code === 401 || r.code === 403) && a < attempts.length - 1) break; // next auth
      return out;
    }
  }
  return { ok: false, code: 0, body: null, wp_code: '', message: '', auth_mode: attempts[attempts.length - 1].label, error: lastError || 'network_error' };
}

/** Translate a WP REST/network failure into a Persian admin-facing message. */
export function wpErrorFa(r, fallback = 'عملیات روی سایت وردپرس ناموفق بود') {
  const code = str(r?.wp_code || '');
  const msg = str(r?.message || '');
  if (r?.error === 'site_url_missing') return 'آدرس سایت وردپرس ثبت نشده است.';
  if (r?.error === 'auth_not_configured') return 'اتصال وردپرس تنظیم نشده است؛ Application Password مدیر یا کلیدهای ووکامرس را ثبت کنید.';
  if (r?.error === 'timeout') return 'پاسخ سایت وردپرس طول کشید (تایم‌اوت). دوباره تلاش کنید.';
  if (r?.error) return `ارتباط با سایت وردپرس برقرار نشد: ${r.error}`;
  if (code === 'rest_not_logged_in' || r?.code === 401) return 'ورود به وردپرس ناموفق بود؛ Application Password را بررسی کنید (ساخته‌شده برای کاربر مدیر، روی HTTPS).';
  if (code === 'rest_forbidden' || r?.code === 403) return 'دسترسی کافی نیست؛ کاربر متصل باید نقش Administrator (با قابلیت نصب افزونه) داشته باشد.';
  if (code === 'plugin_not_found' || code === 'rest_plugin_not_found') return 'این افزونه در سایت/مخزن پیدا نشد.';
  if (code === 'already_installed') return 'این افزونه قبلاً نصب شده است.';
  if (code === 'rest_invalid_plugin' || code === 'invalid_plugin') return 'شناسهٔ افزونه نامعتبر است.';
  if (String(code).includes('could_not_create_dir') || String(code).includes('download_failed')) {
    return 'نصب روی سرور وردپرس ناموفق بود (دسترسی فایل یا دانلود از مخزن). 권한 پوشهٔ plugins را بررسی کنید.';
  }
  if (msg) return `${fallback}: ${msg.slice(0, 240)}`;
  return fallback;
}

// ------------------------------------------------------------ plugin ops

function normalizePlugin(p) {
  if (!isObj(p)) return null;
  return {
    plugin: str(p.plugin),
    name: str(p.name),
    version: str(p.version),
    status: str(p.status),
    author: stripTags(p.author || ''),
    description: stripTags(isObj(p.description) ? (p.description.rendered || '') : (p.description || '')),
    plugin_uri: str(p.plugin_uri),
    network_only: Boolean(p.network_only),
  };
}

export async function wpListPlugins(cfg) {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const r = await wpRestRequest(cfg, 'GET', `wp/v2/plugins?per_page=100&page=${page}`, null, { timeoutSec: 30 });
    if (!r.ok) return { ...r, plugins: [] };
    const items = Array.isArray(r.body) ? r.body.map(normalizePlugin).filter(Boolean) : [];
    all.push(...items);
    if (items.length < 100) break;
  }
  return { ok: true, code: 200, body: null, wp_code: '', message: '', auth_mode: '', error: '', plugins: all };
}

export async function wpInstallFromOrg(cfg, slug, activate) {
  const r = await wpRestRequest(cfg, 'POST', 'wp/v2/plugins', {
    slug,
    status: activate ? 'active' : 'inactive',
  }, { timeoutSec: 120 });
  return { ...r, plugin: r.ok ? normalizePlugin(r.body) : null };
}

export async function wpSetPluginStatus(cfg, plugin, status) {
  const r = await wpRestRequest(cfg, 'POST', `wp/v2/plugins/${plugin}`, { status }, { timeoutSec: 60 });
  return { ...r, plugin: r.ok ? normalizePlugin(r.body) : null };
}

export async function wpDeletePlugin(cfg, plugin) {
  return wpRestRequest(cfg, 'DELETE', `wp/v2/plugins/${plugin}`, null, { timeoutSec: 60 });
}

/** Search wordpress.org for installable plugins (UI helper). */
export async function wpOrgSearch(query) {
  const q = str(query);
  if (q.length < 2) return { ok: false, error: 'عبارت جستجو را وارد کنید', results: [] };
  const url = `${WP_ORG_API}?action=query-plugins&request[search]=${encodeURIComponent(q)}&request[per_page]=12&request[fields][rating]=1&request[fields][active_installs]=1`;
  try {
    const res = await timedFetch(url, { headers: { Accept: 'application/json' } }, 20);
    const body = await res.json().catch(() => null);
    const list = Array.isArray(body?.plugins) ? body.plugins : [];
    const results = list.map((p) => ({
      slug: str(p.slug),
      name: str(p.name),
      version: str(p.version),
      rating: typeof p.rating === 'number' ? p.rating : 0,
      active_installs: typeof p.active_installs === 'number' ? p.active_installs : 0,
      short_description: stripTags(p.short_description || ''),
    })).filter((p) => p.slug);
    return { ok: true, error: '', results };
  } catch (err) {
    return { ok: false, error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || err), results: [] };
  }
}

// ------------------------------------------------------------ zip install (wp-admin cookie flow)

function cookieJarFromResponse(res, jar) {
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  for (const sc of setCookies) {
    const pair = String(sc).split(';')[0].trim();
    const eq = pair.indexOf('=');
    if (eq > 0) jar[pair.slice(0, eq)] = pair.slice(eq + 1);
  }
  return jar;
}
function cookieHeader(jar) {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
}
function extractNonce(html) {
  const a = /name=["']_wpnonce["'][^>]*value=["']([^"']+)["']/.exec(html);
  if (a) return a[1];
  const b = /value=["']([^"']+)["'][^>]*name=["']_wpnonce["']/.exec(html);
  return b ? b[1] : '';
}
function extractActivatePlugin(html) {
  const m = /plugins\.php\?action=activate(?:&amp;|&)plugin=([^&"'\s<>]+)/.exec(html);
  if (!m) return '';
  try { return sanitizePluginPath(decodeURIComponent(m[1])) || ''; } catch { return ''; }
}
function extractWpErrorText(html) {
  const m = /<div[^>]*class=["'][^"']*\berror\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/.exec(html);
  if (m) {
    const t = stripTags(m[1]);
    if (t) return t.slice(0, 300);
  }
  const u = /(Upload failed[^<]{0,200})/.exec(html);
  if (u) return stripTags(u[1]).slice(0, 300);
  return '';
}

/**
 * Install a plugin .zip via the wp-admin upload flow.
 * `file` = {filename, data:Buffer}. Returns
 * {ok, plugin, activated, error, step}.
 */
export async function wpInstallPluginZip(cfg, file, activate) {
  const site = str(cfg.site_url).replace(/\/+$/, '');
  if (!site) return { ok: false, plugin: '', activated: false, error: 'site_url_missing', step: 'config' };
  if (!cfg.username || !cfg.password) return { ok: false, plugin: '', activated: false, error: 'wp_password_missing', step: 'config' };
  const jar = {};
  // 1) Login (cookie auth). Application Passwords cannot do this step.
  let loginRes;
  try {
    const body = new URLSearchParams({
      log: cfg.username,
      pwd: cfg.password,
      'wp-submit': 'Log In',
      redirect_to: `${site}/wp-admin/plugin-install.php?tab=upload`,
      testcookie: '1',
    });
    loginRes = await timedFetch(`${site}/wp-login.php`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: 'wordpress_test_cookie=WP%20Cookie%20check',
      },
      body,
    }, 30);
  } catch (err) {
    return { ok: false, plugin: '', activated: false, error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || err), step: 'login' };
  }
  cookieJarFromResponse(loginRes, jar);
  await loginRes.text().catch(() => '');
  if (!Object.keys(jar).some((k) => k.startsWith('wordpress_logged_in'))) {
    return { ok: false, plugin: '', activated: false, error: 'login_failed', step: 'login' };
  }
  // 2) Fetch the upload form to obtain the _wpnonce.
  let nonce = '';
  try {
    const pageRes = await timedFetch(`${site}/wp-admin/plugin-install.php?tab=upload`, {
      headers: { Cookie: cookieHeader(jar) },
    }, 30);
    cookieJarFromResponse(pageRes, jar);
    const html = await pageRes.text();
    nonce = extractNonce(html);
    if (!nonce) return { ok: false, plugin: '', activated: false, error: 'nonce_not_found', step: 'nonce' };
  } catch (err) {
    return { ok: false, plugin: '', activated: false, error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || err), step: 'nonce' };
  }
  // 3) Upload the zip; follow redirects manually, scanning every body.
  const fd = new FormData();
  fd.append('pluginzip', new Blob([file.data], { type: 'application/zip' }), file.filename || 'plugin.zip');
  fd.append('_wpnonce', nonce);
  fd.append('_wp_http_referer', '/wp-admin/plugin-install.php?tab=upload');
  fd.append('install-plugin-submit', 'Install Now');
  let url = `${site}/wp-admin/update.php?action=upload-plugin`;
  let plugin = '';
  let installed = false;
  let lastErrorText = '';
  try {
    for (let hop = 0; hop < 6; hop++) {
      const res = await timedFetch(url, {
        method: hop === 0 ? 'POST' : 'GET',
        redirect: 'manual',
        headers: { Cookie: cookieHeader(jar) },
        body: hop === 0 ? fd : undefined,
      }, 120);
      cookieJarFromResponse(res, jar);
      const text = await res.text();
      if (/Plugin installed successfully/i.test(text)) installed = true;
      if (!plugin) plugin = extractActivatePlugin(text);
      if (!lastErrorText) lastErrorText = extractWpErrorText(text);
      const loc = res.headers.get('location');
      if ((res.status === 301 || res.status === 302 || res.status === 303) && loc) {
        url = new URL(loc, site).toString();
        continue;
      }
      break;
    }
  } catch (err) {
    return { ok: false, plugin, activated: false, error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || err), step: 'upload' };
  }
  if (!installed && !plugin) {
    return { ok: false, plugin: '', activated: false, error: lastErrorText || 'upload_failed', step: 'upload' };
  }
  // 4) Optionally activate via REST (when REST auth is available).
  let activated = false;
  if (activate && plugin) {
    const r = await wpSetPluginStatus(cfg, plugin, 'active');
    activated = Boolean(r.ok);
    if (!r.ok) {
      return { ok: true, plugin, activated: false, error: '', step: 'done', activate_error: wpErrorFa(r, 'فعال‌سازی خودکار ناموفق بود') };
    }
  }
  return { ok: true, plugin, activated, error: '', step: 'done' };
}

/** Persian message for a zip-flow failure. */
export function wpZipErrorFa(step, error) {
  if (error === 'wp_password_missing') return 'برای نصب با فایل زیپ، «گذرواژهٔ ورود به wp-admin» (رمز حساب مدیر) لازم است؛ Application Password برای آپلود زیپ کافی نیست.';
  if (error === 'login_failed' || step === 'login') return 'ورود به wp-admin ناموفق بود؛ نام کاربری و گذرواژهٔ ورود را بررسی کنید (اگر ورود دومرحله‌ای فعال است، از نصب مستقیم با slug استفاده کنید).';
  if (error === 'nonce_not_found' || step === 'nonce') return 'فرم آپلود وردپرس پیدا نشد؛ احتمالاً افزونهٔ امنیتی یا ورود دومرحله‌ای مانع ورود خودکار شده است. از نصب با slug مخزن استفاده کنید.';
  if (error === 'timeout') return 'عملیات روی سایت وردپرس طول کشید (تایم‌اوت). دوباره تلاش کنید.';
  if (step === 'upload') return error && error !== 'upload_failed' ? `نصب زیپ روی وردپرس ناموفق بود: ${String(error).slice(0, 240)}` : 'آپلود/نصب زیپ روی وردپرس ناموفق بود؛ فایل زیپ افزونه را بررسی کنید.';
  return `خطای نصب زیپ: ${String(error || '').slice(0, 240)}`;
}
