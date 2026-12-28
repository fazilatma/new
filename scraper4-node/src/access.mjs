// Port of the legacy access subsystem (s4Access* in scraper4.php):
// file-backed users/sessions (.s4-user-access.json), cookie sessions,
// the login page, role workspaces (admin UI / member workspace /
// vendor workspace), the request gate, member_api (attendance +
// popular products) and the storefront bridge secret used by the
// public-automation rules.
//
// Behavioural notes vs PHP:
//  * When access is disabled every request runs as bootstrap admin,
//    exactly like s4AccessCurrent().
//  * Passwords are bcrypt ($2y$ cost 10) in both directions — see
//    src/bcrypt.mjs — so .s4-user-access.json files are interchangeable.
//  * The vendor workspace page body is deferred to the Basalam
//    vendor-outreach stage; vendors get an honest placeholder page.
//  * Web-worker token lanes and the Explorer signed nonce are deferred
//    to their stages (the PHP code itself guards them with
//    function_exists checks).

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hashPassword, verifyPassword } from './bcrypt.mjs';
import { phpEmpty, phpInt } from './connections.mjs';
import { isPlainObject } from './store.mjs';

export const ACCESS_FILE = '.s4-user-access.json';
export const ACCESS_ROLES = ['admin', 'user', 'supervisor', 'vendor'];
export const PUBLIC_AUTOMATION_KEYS = [
  'code_auto_update', 'code_update_status', 'ops_feedback', 'cron_run',
  'worker_status', 'sync_matrix_fix_status', 'matrix_execution_status',
  'matrix_status', 'selftest', 'basalam_webhook',
];
const TEMPLATES_DIR = fileURLToPath(new URL('./templates/', import.meta.url));

const nowSec = () => Math.floor(Date.now() / 1000);
const sha256 = (text) => createHash('sha256').update(String(text), 'utf8').digest('hex');

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** s4AccessUserKey(): strip control chars, lowercase. */
export function accessUserKey(username) {
  return String(username ?? '').replace(/[\u0000-\u001F\u007F]+/gu, '').toLowerCase();
}

/** s4AccessTextLen(): character (code point) length. */
export function accessTextLen(value) {
  return [...String(value ?? '')].length;
}

function timingSafeStringEqual(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Port of s4AccessTodayJalali(): Jalali date in Asia/Tehran computed
 * from the Gregorian civil date (Farvardin 1 = Mar 20, adjusted).
 */
export function todayJalali(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  const gy = get('year');
  const gm = get('month');
  const gd = get('day');
  const dayMs = 86400000;
  let jy = gy - 621;
  let startYear = gy;
  let days = Math.floor((Date.UTC(gy, gm - 1, gd) - Date.UTC(gy, 2, 20)) / dayMs);
  if (days < 0) {
    jy -= 1;
    startYear = gy - 1;
    days = Math.floor((Date.UTC(gy, gm - 1, gd) - Date.UTC(startYear, 2, 20)) / dayMs);
  }
  let jm = 1;
  while (jm <= 6 && days >= 31) { days -= 31; jm += 1; }
  while (jm <= 11 && days >= 30) { days -= 30; jm += 1; }
  if (days > 29) days = 29;
  const pad = (n) => String(n).padStart(2, '0');
  return `${jy}/${pad(jm)}/${pad(days + 1)}`;
}

const FA_DIGITS = { '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
function toEnglishDigits(text) {
  return String(text ?? '').replace(/[۰-۹٠-٩]/g, (c) => FA_DIGITS[c] ?? c);
}

export class AccessManager {
  constructor({ dataDir, store, cookieName }) {
    this.dataDir = dataDir;
    this.store = store;
    this.cookieName = cookieName;
    this._templates = new Map();
  }

  // -- storage (s4AccessLoad / s4AccessSave) -----------------------------------

  accessDefaults() {
    const now = nowSec();
    return {
      schema: 1,
      enabled: false,
      users: {
        admin: {
          username: 'admin',
          display_name: 'مدیر',
          role: 'admin',
          password_hash: '',
          created_at: now,
          updated_at: now,
        },
      },
      sessions: {},
      updated_at: now,
    };
  }

  async loadAccess() {
    const raw = await this.store.readJsonRaw(ACCESS_FILE);
    const def = this.accessDefaults();
    const d = { ...def, ...(isPlainObject(raw) ? raw : {}) };
    d.users = isPlainObject(d.users) ? d.users : {};
    d.sessions = isPlainObject(d.sessions) ? d.sessions : {};
    if (Object.keys(d.users).length === 0) d.users = structuredClone(def.users);
    const hasAdmin = Object.values(d.users).some((u) => isPlainObject(u) && u.role === 'admin');
    if (!Object.prototype.hasOwnProperty.call(d.users, 'admin') && !hasAdmin) {
      d.users.admin = structuredClone(def.users.admin);
    }
    return d;
  }

  async saveAccess(d) {
    d.schema = 1;
    d.updated_at = nowSec();
    const saved = await this.store.writeJson(ACCESS_FILE, d);
    if (saved.ok) {
      try { await chmod(join(this.dataDir, ACCESS_FILE), 0o600); } catch { /* best effort */ }
    }
    return saved.ok;
  }

  // -- cookies / sessions ---------------------------------------------------------

  tokenFromRequest(req) {
    const header = String(req?.headers?.cookie || '');
    for (const part of header.split(';')) {
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      if (part.slice(0, eq).trim() !== this.cookieName) continue;
      const value = part.slice(eq + 1).trim();
      try { return decodeURIComponent(value); } catch { return value; }
    }
    return '';
  }

  sessionCookieHeader(token, req = null) {
    const secure = Boolean(
      req?.socket?.encrypted
      || String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() === 'https',
    );
    const expires = token
      ? new Date(Date.now() + 315360000 * 1000).toUTCString()
      : new Date(Date.now() - 3600 * 1000).toUTCString();
    return `${this.cookieName}=${token}; Expires=${expires}; Path=/; ${secure ? 'Secure; ' : ''}HttpOnly; SameSite=Lax`;
  }

  issueSession(access, userKey) {
    const token = randomBytes(32).toString('hex');
    if (!isPlainObject(access.sessions)) access.sessions = {};
    access.sessions[sha256(token)] = { user_key: userKey, created_at: nowSec(), last_seen_at: nowSec() };
    return token;
  }

  /** s4AccessCurrent() */
  currentUser(access, token) {
    if (!access?.enabled) {
      return { username: 'admin', display_name: 'مدیر', role: 'admin', bootstrap: true };
    }
    if (!token) return null;
    const hash = sha256(token);
    const session = isPlainObject(access.sessions?.[hash]) ? access.sessions[hash] : null;
    if (!session) return null;
    const key = String(session.user_key ?? '');
    const user = isPlainObject(access.users?.[key]) ? access.users[key] : null;
    if (!user || user.disabled) return null;
    return { ...user, user_key: key, session_hash: hash };
  }

  /** s4AccessPublicUser() */
  publicUser(u) {
    return {
      username: String(u?.username ?? ''),
      display_name: String(u?.display_name ?? ''),
      role: String(u?.role ?? 'user'),
      disabled: Boolean(u?.disabled),
      created_at: parseInt(u?.created_at, 10) || 0,
      updated_at: parseInt(u?.updated_at, 10) || 0,
      password_set: String(u?.password_hash ?? '') !== '',
    };
  }

  /** s4AccessSameOrigin() */
  sameOrigin(req) {
    const origin = String(req?.headers?.origin || req?.headers?.referer || '');
    if (origin === '') return true;
    let originHost = '';
    try { originHost = new URL(origin).hostname.toLowerCase(); } catch { originHost = ''; }
    const requestHost = String(req?.headers?.host || '').replace(/:\d+$/, '').toLowerCase();
    return originHost !== '' && originHost === requestHost;
  }

  // -- storefront bridge secret (used by the public-automation rules) ------------

  bridgeFilePath() {
    return join(this.dataDir, '.s4-storefront-bridge.php');
  }

  async bridgeSecret(create = false) {
    const file = this.bridgeFilePath();
    const read = async () => {
      try {
        const text = await readFile(file, 'utf8');
        const m = /'secret'\s*=>\s*'([a-f0-9]{64})'/.exec(text);
        return m ? m[1] : '';
      } catch {
        return '';
      }
    };
    const existing = await read();
    if (existing || !create) return existing;
    const secret = randomBytes(32).toString('hex');
    const code = `<?php\nreturn array('secret'=>'${secret}','created_at'=>${nowSec()});\n`;
    try {
      await writeFile(file, code, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      return secret;
    } catch {
      return read();
    }
  }

  async bridgeTokenValid(token) {
    const value = String(token ?? '').trim();
    if (!/^[a-f0-9]{64}$/.test(value)) return false;
    const secret = await this.bridgeSecret(false);
    return secret !== '' && timingSafeStringEqual(secret, value);
  }

  async bridgeRequest(req, fields) {
    const token = String(req?.headers?.['x-s4-storefront-token'] || fields?.storefront_token || '');
    if (token === '') return false;
    return this.bridgeTokenValid(token);
  }

  // -- public automation + mutation guard ------------------------------------------

  /**
   * s4AccessPublicAutomation(): requests that may run without a session
   * even when access control is enabled.  Web-worker token lanes are
   * deferred to the cron/worker stage (PHP guards them with
   * function_exists checks as well).
   */
  async isPublicAutomation({ query, fields = {}, req }) {
    if ((query.has('procurement_api') || 'procurement_api' in fields) && await this.bridgeRequest(req, fields)) {
      return true;
    }
    for (const key of PUBLIC_AUTOMATION_KEYS) {
      if (query.has(key) || key in fields) return true;
    }
    if (query.has('sw') && Object.keys(fields).length === 0) {
      const keys = [...query.keys()];
      if (keys.every((k) => ['sw', 'app_v', '_'].includes(k))) return true;
    }
    if (String(fields.action || '') === 'cron_run') return true;
    return false;
  }

  /**
   * s4RequireAuthenticatedMutation(): session (when access enabled) or
   * the deploy token.  The token source is the vc deploy config in PHP;
   * in this port it is S4_DEPLOY_TOKEN (header x-s4-update-token or the
   * `token` POST field) until the deploy stage lands.  The Explorer
   * signed-nonce path belongs to that same later stage.
   */
  authorizeMutation({ access, current, fields = {}, req }) {
    if (access?.enabled && current) return true;
    const expected = String(process.env.S4_DEPLOY_TOKEN || '').trim();
    if (expected !== '') {
      const given = String(req?.headers?.['x-s4-update-token'] || fields.token || '').trim();
      if (given !== '' && timingSafeStringEqual(expected, given)) return true;
    }
    return false;
  }

  // -- member private files ---------------------------------------------------------

  async ensurePrivateDir() {
    const dir = join(this.dataDir, '.s4_private');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const htaccess = join(dir, '.htaccess');
    try {
      await writeFile(htaccess, 'Require all denied\nDeny from all\n', { encoding: 'utf8', flag: 'wx' });
    } catch { /* exists already */ }
    return dir;
  }

  async handleAttendance(current, fields) {
    await this.ensurePrivateDir();
    const relPath = '.s4_private/member_attendance.json';
    const allRaw = await this.store.readJsonRaw(relPath);
    const all = isPlainObject(allRaw) ? allRaw : {};
    const key = String(current.username ?? '');
    const days = isPlainObject(all[key]) ? all[key] : {};
    let day = toEnglishDigits(String(fields.day || '').trim());
    if (String(current.role ?? '') !== 'supervisor') {
      return { status: 403, payload: { ok: false, error: 'ثبت حضور فقط برای نقش سرپرست فعال است' } };
    }
    if (day === '') day = todayJalali();
    if (!/^14[0-9]{2}\/(0[1-9]|1[0-2])\/([0-2][0-9]|3[01])$/.test(day)) {
      return { status: 422, payload: { ok: false, error: 'تاریخ شمسی نامعتبر است' } };
    }
    if ('hours' in fields) {
      let hours = parseFloat(String(fields.hours).replaceAll(',', '.'));
      if (!Number.isFinite(hours)) hours = 0;
      hours = Math.max(0, Math.min(24, hours));
      days[day] = { hours, updated_at: nowSec() };
      all[key] = days;
      try {
        await writeFile(join(this.dataDir, relPath), JSON.stringify(all, null, 4), 'utf8');
      } catch {
        return { status: 500, payload: { ok: false, error: 'ذخیره ناموفق بود' } };
      }
    }
    const sortedDays = {};
    for (const k of Object.keys(days).sort().reverse()) sortedDays[k] = days[k];
    return {
      status: 200,
      payload: { ok: true, day, days: Object.fromEntries(Object.entries(sortedDays).slice(0, 90)) },
    };
  }

  async handlePopular() {
    const statsRaw = await this.store.readJsonRaw('.s4_private/member_product_stats.json');
    const stats = isPlainObject(statsRaw) ? statsRaw : {};
    const profiles = await this.store.loadProfiles();
    const rows = [];
    const num = (v) => phpInt(v ?? 0);
    for (const stat of Object.values(stats)) {
      if (!isPlainObject(stat)) continue;
      const title = String(stat.title ?? '').trim();
      if (title === '') continue;
      // Supplier resolution by title suffix (s4ProcurementResolveProfileBySuffix)
      // belongs to the procurement stage; unresolved titles keep the PHP default.
      const orders = num(stat.orders);
      const asked = num(stat.asked);
      rows.push({
        title,
        count: orders + asked,
        orders,
        asked,
        price: num(stat.price),
        supplier: 'پروفایل تأمین‌کننده یافت نشد',
        shop: String(stat.shop ?? ''),
      });
    }
    if (rows.length === 0) {
      for (const [pk, profile] of Object.entries(profiles)) {
        if (!isPlainObject(profile)) continue;
        for (const prod of Array.isArray(profile.products) ? profile.products : []) {
          if (!isPlainObject(prod)) continue;
          const pick3 = (...vals) => vals.find((v) => v !== undefined && v !== null) ?? 0;
          const count = Math.max(
            num(prod.order_count), num(prod.orders_count), num(prod.asked_count),
            num(prod.inquiry_count), num(prod.sales_count), num(prod.sold_count),
          );
          if (count < 1) continue;
          rows.push({
            title: String(prod.title ?? prod.name ?? pk),
            count,
            orders: num(pick3(prod.order_count, prod.orders_count, prod.sales_count)),
            asked: num(pick3(prod.asked_count, prod.inquiry_count)),
            price: num(pick3(prod.price, prod.cost)),
            supplier: String(profile.name ?? pk),
            shop: String(prod.basalam_shop_name ?? prod.shop_name ?? profile.basalam_shop_name ?? '').trim(),
          });
        }
      }
    }
    rows.sort((a, b) => b.count - a.count);
    return { status: 200, payload: { ok: true, items: rows.slice(0, 100) } };
  }

  // -- s4_access_action dispatcher -----------------------------------------------------

  /**
   * @returns {{status:number, payload:object, setCookie?:string|null}}
   */
  async handleAction(action, fields, req) {
    const token = this.tokenFromRequest(req);
    if (action === 'login') {
      return this.store.withLock('s4-access', async () => {
        const access = await this.loadAccess();
        const key = accessUserKey(fields.username);
        const pass = String(fields.password ?? '');
        const user = isPlainObject(access.users?.[key]) ? access.users[key] : null;
        const hash = String(user?.password_hash ?? '');
        const ok = Boolean(user)
          && Boolean(access.enabled)
          && !user.disabled
          && (hash === '' ? pass === '' : verifyPassword(pass, hash));
        if (!ok) {
          return { status: 401, payload: { ok: false, error: 'نام کاربری یا کلمه عبور نادرست است' } };
        }
        const sessionToken = this.issueSession(access, key);
        if (!(await this.saveAccess(access))) {
          return { status: 500, payload: { ok: false, error: 'ذخیره نشست ناموفق بود' } };
        }
        return {
          status: 200,
          payload: { ok: true, user: this.publicUser(user) },
          setCookie: this.sessionCookieHeader(sessionToken, req),
        };
      });
    }
    if (action === 'logout') {
      return this.store.withLock('s4-access', async () => {
        if (token !== '') {
          const access = await this.loadAccess();
          delete access.sessions[sha256(token)];
          await this.saveAccess(access);
        }
        return { status: 200, payload: { ok: true }, setCookie: this.sessionCookieHeader('', req) };
      });
    }

    const access = await this.loadAccess();
    const current = this.currentUser(access, token);

    if (action === 'member_api') {
      if (!current) return { status: 401, payload: { ok: false, error: 'login_required' } };
      if (!this.sameOrigin(req)) return { status: 403, payload: { ok: false, error: 'origin_mismatch' } };
      const sub = String(fields.member_action ?? '');
      if (sub === 'attendance') return this.handleAttendance(current, fields);
      if (sub === 'popular') return this.handlePopular();
      return { status: 400, payload: { ok: false, error: 'عملیات ناشناخته' } };
    }

    if (!current || String(current.role ?? '') !== 'admin') {
      return { status: 403, payload: { ok: false, error: 'دسترسی مدیر لازم است' } };
    }
    if (action === 'status') {
      const users = Object.values(access.users).filter(isPlainObject).map((u) => this.publicUser(u));
      return {
        status: 200,
        payload: {
          ok: true,
          enabled: Boolean(access.enabled),
          current: this.publicUser(current),
          users,
          roles: [...ACCESS_ROLES],
          persistent_sessions: true,
          member_workspace: 'order_eligibility',
        },
      };
    }
    if (!this.sameOrigin(req)) {
      return { status: 403, payload: { ok: false, error: 'origin_mismatch' } };
    }

    return this.store.withLock('s4-access', async () => {
      const locked = await this.loadAccess();
      const lockedCurrent = this.currentUser(locked, token);
      if (!lockedCurrent || String(lockedCurrent.role ?? '') !== 'admin') {
        return { status: 403, payload: { ok: false, error: 'دسترسی مدیر لازم است' } };
      }

      if (action === 'settings') {
        const enabled = !phpEmpty(fields.enabled);
        locked.enabled = enabled;
        let setCookie = null;
        if (enabled && !lockedCurrent.session_hash) {
          const adminKey = accessUserKey(lockedCurrent.username);
          const sessionToken = this.issueSession(locked, adminKey);
          setCookie = this.sessionCookieHeader(sessionToken, req);
        }
        if (!(await this.saveAccess(locked))) {
          return { status: 500, payload: { ok: false, error: 'ذخیره تنظیمات ناموفق بود' } };
        }
        return { status: 200, payload: { ok: true, enabled }, setCookie };
      }

      if (action === 'save_user') {
        return this.saveUser(locked, lockedCurrent, fields, req);
      }

      if (action === 'delete_user') {
        const key = accessUserKey(fields.username);
        if (key === accessUserKey(lockedCurrent.username)) {
          return { status: 422, payload: { ok: false, error: 'مدیر نمی‌تواند حساب فعال خودش را حذف کند' } };
        }
        const adminCount = Object.values(locked.users).filter((u) => isPlainObject(u) && u.role === 'admin').length;
        if (String(locked.users?.[key]?.role ?? '') === 'admin' && adminCount <= 1) {
          return { status: 422, payload: { ok: false, error: 'آخرین مدیر قابل حذف نیست' } };
        }
        delete locked.users[key];
        for (const sh of Object.keys(locked.sessions)) {
          if (String(locked.sessions[sh]?.user_key ?? '') === key) delete locked.sessions[sh];
        }
        await this.saveAccess(locked);
        return { status: 200, payload: { ok: true } };
      }

      return { status: 400, payload: { ok: false, error: 'عملیات ناشناخته' } };
    });
  }

  async saveUser(access, current, fields, req) {
    const original = accessUserKey(fields.original_username);
    const username = String(fields.username ?? '').trim();
    const key = accessUserKey(username);
    const display = String(fields.display_name ?? '').trim();
    let role = String(fields.role ?? 'user');
    const password = String(fields.password ?? '');
    if (key === '' || accessTextLen(username) < 3 || accessTextLen(username) > 64) {
      return { status: 422, payload: { ok: false, error: 'نام کاربری باید ۳ تا ۶۴ نویسه باشد' } };
    }
    if (!ACCESS_ROLES.includes(role)) role = 'user';
    const hadOld = original !== '' && isPlainObject(access.users?.[original]);
    const old = hadOld ? access.users[original] : {};
    const hasOldData = hadOld && Object.keys(old).length > 0;
    if (!hasOldData && Object.prototype.hasOwnProperty.call(access.users, key)) {
      return { status: 409, payload: { ok: false, error: 'نام کاربری تکراری است' } };
    }
    const allowBlank = role === 'admin' && !phpEmpty(fields.allow_blank_password);
    if (!hasOldData && password === '' && !allowBlank) {
      return { status: 422, payload: { ok: false, error: 'برای کاربر جدید کلمه عبور تعیین کنید' } };
    }
    if (password !== '' && accessTextLen(password) < 4) {
      return { status: 422, payload: { ok: false, error: 'کلمه عبور حداقل ۴ نویسه باشد' } };
    }
    const adminOthers = Object.entries(access.users).some(
      ([uk, u]) => isPlainObject(u) && u.role === 'admin' && uk !== original,
    );
    const disabled = !phpEmpty(fields.disabled);
    if (hasOldData && old.role === 'admin' && !adminOthers && (role !== 'admin' || disabled)) {
      return { status: 422, payload: { ok: false, error: 'آخرین مدیر باید فعال و با نقش مدیر باقی بماند' } };
    }
    let hash = Object.prototype.hasOwnProperty.call(old, 'password_hash') ? String(old.password_hash) : '';
    if (password !== '' || allowBlank) {
      hash = password === '' ? '' : hashPassword(password, 10);
    }
    const user = {
      ...old,
      username,
      display_name: display !== '' ? display : username,
      role,
      password_hash: hash,
      disabled,
      created_at: parseInt(old.created_at, 10) || nowSec(),
      updated_at: nowSec(),
    };
    if (original !== '' && original !== key) {
      if (Object.prototype.hasOwnProperty.call(access.users, key)) {
        return { status: 409, payload: { ok: false, error: 'نام کاربری تکراری است' } };
      }
      delete access.users[original];
      for (const sess of Object.values(access.sessions)) {
        if (isPlainObject(sess) && String(sess.user_key ?? '') === original) sess.user_key = key;
      }
    }
    access.users[key] = user;
    if (password !== '' || allowBlank) {
      for (const sh of Object.keys(access.sessions)) {
        if (String(access.sessions[sh]?.user_key ?? '') === key && sh !== String(current.session_hash ?? '')) {
          delete access.sessions[sh];
        }
      }
    }
    if (!(await this.saveAccess(access))) {
      return { status: 500, payload: { ok: false, error: 'ذخیره کاربر ناموفق بود' } };
    }
    void req;
    return { status: 200, payload: { ok: true, user: this.publicUser(user) } };
  }

  // -- request gate (line 840 of the PHP file) -----------------------------------------

  /**
   * @returns {{kind:'pass',access:object,current:object|null}
   *  | {kind:'login'} | {kind:'member'|'vendor', user:object}
   *  | {kind:'json', status:number, payload:object}}
   */
  async evaluateGate({ method, query, fields = {}, req }) {
    const access = await this.loadAccess();
    const current = this.currentUser(access, this.tokenFromRequest(req));
    if (!access.enabled || await this.isPublicAutomation({ query, fields, req })) {
      return { kind: 'pass', access, current };
    }
    const queryKeys = [...query.keys()];
    if (!current) {
      const noPost = Object.keys(fields).length === 0;
      const isMain = method === 'GET' && noPost
        && queryKeys.every((k) => ['_v', 's4_shell_cache', '_', 's4_admin'].includes(k));
      if (isMain) return { kind: 'login', access, current };
      return { kind: 'json', status: 401, payload: { ok: false, error: 'login_required' }, access, current };
    }
    if (String(current.role ?? 'user') !== 'admin') {
      const isEligibility = query.has('procurement_eligibility_api') || 'procurement_eligibility_api' in fields;
      const isMemberApi = String(fields.s4_access_action ?? '') === 'member_api';
      const isSw = query.has('sw') && Object.keys(fields).length === 0
        && queryKeys.every((k) => ['sw', 'app_v', '_'].includes(k));
      const isShell = method === 'GET' && Object.keys(fields).length === 0
        && queryKeys.every((k) => ['_v', 's4_shell_cache', '_'].includes(k));
      if (isEligibility || isMemberApi || isSw) {
        return { kind: 'pass', access, current };
      }
      if (isShell) {
        return { kind: current.role === 'vendor' ? 'vendor' : 'member', user: current, access, current };
      }
      return { kind: 'json', status: 403, payload: { ok: false, error: 'workspace_restricted' }, access, current };
    }
    return { kind: 'pass', access, current };
  }

  // -- page rendering -----------------------------------------------------------------------

  async template(name) {
    if (!this._templates.has(name)) {
      const text = await readFile(join(TEMPLATES_DIR, name), 'utf8');
      this._templates.set(name, text);
    }
    return this._templates.get(name);
  }

  async renderLoginPage(error = '') {
    const [tpl, fontBoot] = await Promise.all([this.template('login-page.tpl'), this.template('font-boot.tpl')]);
    return tpl.split('{{FONT_BOOT}}').join(fontBoot).split('{{ERROR}}').join(escapeHtml(error));
  }

  async renderMemberWorkspace(user, { version, sha }) {
    const [tpl, fontBoot, attendanceTab] = await Promise.all([
      this.template('member-workspace.tpl'),
      this.template('font-boot.tpl'),
      this.template('attendance-tab.tpl'),
    ]);
    const name = escapeHtml(user?.display_name || user?.username || 'کاربر');
    return tpl
      .split('{{FONT_BOOT}}').join(fontBoot)
      .split('{{ATTENDANCE_TAB}}').join(user?.role === 'supervisor' ? attendanceTab : '')
      .split('{{VERSION}}').join(escapeHtml(version))
      .split('{{SHA}}').join(escapeHtml(sha))
      .split('{{NAME}}').join(name);
  }

  /** Honest placeholder until the vendor workspace lands in the Basalam stage. */
  renderVendorWorkspaceDeferred(user) {
    const name = escapeHtml(user?.display_name || user?.username || 'کاربر');
    return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>فضای کاری غرفه‌داران</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(circle at top,#164e63,#07111f 55%);font-family:Vazirmatn,Tahoma,system-ui,sans-serif;color:#e2e8f0}.card{width:min(92vw,420px);background:#0f172a;border:1px solid #334155;border-radius:18px;padding:25px;text-align:center}.card p{color:#94a3b8;font-size:13px;line-height:1.9}button{font-family:inherit;width:100%;padding:12px;border:0;border-radius:9px;background:linear-gradient(90deg,#0891b2,#2563eb);color:#fff;font-weight:800;cursor:pointer}</style></head><body><form class="card" id="f"><h1>فضای کاری غرفه‌داران</h1><p>کاربر گرامی «${name}»، این بخش در نسخه‌ی Node.js هنوز پورت نشده است و در گام فروش باسلام مهاجرت فعال می‌شود.</p><button type="submit">خروج از حساب</button></form><script>document.getElementById('f').onsubmit=async e=>{e.preventDefault();const f=new FormData();f.append('s4_access_action','logout');try{await fetch(location.pathname,{method:'POST',body:f,credentials:'same-origin'});}catch(_){}location.replace(location.pathname);};</script></body></html>`;
  }

  async renderServiceWorker(version) {
    const tpl = await this.template('service-worker.tpl');
    return tpl.split('__S4_VERSION__').join(String(version ?? ''));
  }
}

export function defaultAccessCookieName(mainFileUrl) {
  const mainPath = fileURLToPath(mainFileUrl);
  return `s4_access_${createHash('sha1').update(mainPath, 'utf8').digest('hex').slice(0, 10)}`;
}
