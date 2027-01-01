import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createServer, LEGACY_VERSION } from '../server.mjs';
import { AccessManager, todayJalali } from '../src/access.mjs';
import { hashPassword, verifyPassword } from '../src/bcrypt.mjs';
import { createStore } from '../src/store.mjs';

let server;
let base;
let baseOrigin;
let dataDir;
let store;
delete process.env.S4_PHP_ORIGIN;
delete process.env.S4_DEPLOY_TOKEN;
delete process.env.S4_ACCESS_COOKIE_NAME;

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 's4-access-'));
  store = createStore(dataDir);
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  baseOrigin = base;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(dataDir, { recursive: true, force: true });
});

async function req(path, { method = 'GET', form, cookie } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  let body;
  if (form) {
    body = new FormData();
    for (const [k, v] of Object.entries(form)) body.append(k, String(v));
  }
  const res = await fetch(base + path, { method, headers, body, redirect: 'manual' });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html */ }
  const setCookie = res.headers.get('set-cookie');
  return {
    status: res.status,
    headers: res.headers,
    text,
    json,
    setCookie,
    cookiePair: setCookie ? setCookie.split(';')[0] : null,
  };
}

const access = (action, fields = {}, cookie) =>
  req('/', { method: 'POST', cookie, form: { s4_access_action: action, ...fields } });

// -- unit: bcrypt against system crypt(3) vectors --------------------------------

test('bcrypt verifies libxcrypt/PHP hashes and rejects wrong passwords', () => {
  const vectors = [
    ['testpass', '$2b$12$abcdefghijklmnopqrstuuXn6hjQgs7nkD0yDAys3c.PnqXXzcia2'],
    ['', '$2b$06$abcdefghijklmnopqrstuuDqVCX9YSxXQXEJE1On1Ptib/W28qLxG'],
    ['رمزعبور۱', '$2b$06$abcdefghijklmnopqrstuu0taDWewfdIFHFcKMwavqYmnKopHkWem'],
  ];
  for (const [password, hash] of vectors) {
    assert.equal(verifyPassword(password, hash), true, `verify ${hash.slice(0, 12)}`);
    assert.equal(verifyPassword(password + '!', hash), false, 'wrong password rejected');
  }
  // >72 byte passwords truncate like libxcrypt (72 and 80 x's share a hash).
  const longHash = '$2b$06$abcdefghijklmnopqrstuueHLWckpI7Ut91D6aWthlKy4VKsT9yUG';
  assert.equal(verifyPassword('x'.repeat(80), longHash), true);
  assert.equal(verifyPassword('x'.repeat(72), longHash), true);
  assert.equal(verifyPassword('x'.repeat(71), longHash), false);
  const fresh = hashPassword('correct horse', 4);
  assert.match(fresh, /^\$2y\$04\$[./A-Za-z0-9]{53}$/);
  assert.equal(verifyPassword('correct horse', fresh), true);
});

test('todayJalali matches the PHP algorithm (Farvardin 1 pinned to Mar 20)', () => {
  // PHP's s4AccessTodayJalali hardcodes Mar 20 as Farvardin 1, so in
  // years when astronomical Nowruz is Mar 21 it is off by one — the
  // port reproduces that behaviour exactly.
  assert.equal(todayJalali(new Date('2025-03-21T00:00:00Z')), '1404/01/02');
  assert.equal(todayJalali(new Date('2025-03-20T20:00:00Z')), '1404/01/01'); // Tehran Mar 20 23:30
  assert.equal(todayJalali(new Date('2024-03-19T12:00:00Z')), '1402/12/30');
});

test('sameOrigin mirrors the PHP host comparison', async () => {
  const mgr = new AccessManager({ dataDir, store, cookieName: 's4_access_test' });
  const fake = (headers) => ({ headers });
  assert.equal(mgr.sameOrigin(fake({ host: 'x.test:3000' })), true); // no origin -> allowed
  assert.equal(mgr.sameOrigin(fake({ host: 'x.test:3000', origin: 'http://x.test:3000' })), true);
  assert.equal(mgr.sameOrigin(fake({ host: 'x.test:3000', origin: 'http://evil.test' })), false);
  assert.equal(mgr.sameOrigin(fake({ host: 'x.test', referer: 'https://x.test/page' })), true);
});

// -- HTTP flow ---------------------------------------------------------------------

let adminCookie;
let memberCookie;
let supervisorCookie;

test('status works in bootstrap mode (access disabled)', async () => {
  const r = await access('status');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.enabled, false);
  assert.equal(r.json.current.username, 'admin');
  assert.equal(r.json.current.role, 'admin');
  assert.equal(r.json.current.password_set, false);
  assert.deepEqual(r.json.roles, ['admin', 'user', 'supervisor', 'vendor']);
  assert.equal(r.json.persistent_sessions, true);
});

test('guarded mutation without token/session is 403 while disabled (PHP parity)', async () => {
  const r = await req('/', { method: 'POST', form: { settings_menu_click: '1', menu_key: 'g', menu_label: 'G' } });
  assert.equal(r.status, 403);
  assert.equal(r.json.error, 'unauthorized');
});

test('enabling access issues a session cookie for the bootstrap admin', async () => {
  const r = await access('settings', { enabled: '1' });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.enabled, true);
  assert.match(r.setCookie, /^s4_access_[a-f0-9]{10}=/);
  assert.match(r.setCookie, /HttpOnly/);
  assert.match(r.setCookie, /SameSite=Lax/);
  assert.match(r.setCookie, /Path=\//);
  adminCookie = r.cookiePair;
});

test('gate: anonymous main load is the login page; other paths are 401', async () => {
  const main = await req('/admin');
  assert.equal(main.status, 200);
  assert.match(main.text, /ورود به فضای کاری/);
  assert.match(main.text, /s4_access_action/);

  // runtime_health is NOT in PHP's public-automation list: anonymous
  // callers get 401 when access is enabled; the admin session passes.
  const pubAnon = await req('/?runtime_health=1');
  assert.equal(pubAnon.status, 401);
  const pub = await req('/?runtime_health=1', { cookie: adminCookie });
  assert.equal(pub.status, 200);
  assert.equal(pub.json.sapi, 'node');
  // ...but code-update watchers ARE public in PHP.
  const watch = await req('/?code_update_status=1');
  assert.equal(watch.status, 200);
  assert.equal(watch.json.ok, true);

  const priv = await req('/?load_profile=x');
  assert.equal(priv.status, 401);
  assert.equal(priv.json.error, 'login_required');

  const adminView = await req('/admin', { cookie: adminCookie });
  assert.equal(adminView.status, 200);
  assert.match(adminView.text, /اسکرپر ووکامرس/);
});

test('save_user creates users with PHP validation rules', async () => {
  const dupSeed = await access('save_user', {
    original_username: '', username: 'member1', display_name: 'عضو یک',
    password: 'member-pass', role: 'user',
  }, adminCookie);
  assert.equal(dupSeed.status, 200);
  assert.equal(dupSeed.json.user.role, 'user');
  assert.equal(dupSeed.json.user.password_set, true);

  const dup = await access('save_user', {
    original_username: '', username: 'member1', password: 'whatever1', role: 'user',
  }, adminCookie);
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error, 'نام کاربری تکراری است');

  const short = await access('save_user', {
    original_username: '', username: 'ab', password: 'whatever1', role: 'user',
  }, adminCookie);
  assert.equal(short.status, 422);

  const noPass = await access('save_user', {
    original_username: '', username: 'nopass1', password: '', role: 'user',
  }, adminCookie);
  assert.equal(noPass.status, 422);
});

test('login issues a session; wrong password is 401', async () => {
  const bad = await access('login', { username: 'member1', password: 'wrong-pass' });
  assert.equal(bad.status, 401);
  assert.equal(bad.json.error, 'نام کاربری یا کلمه عبور نادرست است');

  const good = await access('login', { username: 'member1', password: 'member-pass' });
  assert.equal(good.status, 200);
  assert.equal(good.json.user.username, 'member1');
  assert.equal(good.json.user.display_name, 'عضو یک');
  memberCookie = good.cookiePair;
});

test('member shell serves the member workspace and blocks admin endpoints', async () => {
  const shell = await req('/admin', { cookie: memberCookie });
  assert.equal(shell.status, 200);
  assert.match(shell.text, /عضو یک/);
  assert.match(shell.text, new RegExp('S4_LOADED_VERSION="' + LEGACY_VERSION + '"'));
  assert.match(shell.text, /س4_access_action|member_api/);

  const blocked = await req('/', {
    method: 'POST',
    cookie: memberCookie,
    form: { action: 'save_connections', ping_every: '5' },
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.error, 'workspace_restricted');
});

test('member_api popular falls back to profile product counts', async () => {
  await store.saveProfiles({
    pk1: {
      name: 'تأمین‌کننده نمونه',
      url: 'https://a.test/',
      products: [{ title: 'کالای پرفروش', order_count: 5, price: 2500, basalam_shop_name: 'غرفه الف' }],
    },
  });
  const r = await access('member_api', { member_action: 'popular' }, memberCookie);
  assert.equal(r.status, 200);
  assert.equal(r.json.items[0].title, 'کالای پرفروش');
  assert.equal(r.json.items[0].count, 5);
  assert.equal(r.json.items[0].supplier, 'تأمین‌کننده نمونه');
  assert.equal(r.json.items[0].shop, 'غرفه الف');
});

test('attendance is supervisor-only and accepts Persian digits', async () => {
  const asMember = await access('member_api', { member_action: 'attendance', day: '1404/01/02', hours: '7.5' }, memberCookie);
  assert.equal(asMember.status, 403);
  assert.match(asMember.json.error, /سرپرست/);

  const created = await access('save_user', {
    original_username: '', username: 'sup1', display_name: 'سرپرست یک',
    password: 'super-pass', role: 'supervisor',
  }, adminCookie);
  assert.equal(created.status, 200);
  const login = await access('login', { username: 'sup1', password: 'super-pass' });
  supervisorCookie = login.cookiePair;

  const saved = await access('member_api', { member_action: 'attendance', day: '۱۴۰۴/۰۱/۰۲', hours: '7,5' }, supervisorCookie);
  assert.equal(saved.status, 200);
  assert.equal(saved.json.day, '1404/01/02');
  assert.equal(saved.json.days['1404/01/02'].hours, 7.5);

  const today = await access('member_api', { member_action: 'attendance' }, supervisorCookie);
  assert.equal(today.status, 200);
  assert.match(today.json.day, /^14\d{2}\/\d{2}\/\d{2}$/);

  const badDay = await access('member_api', { member_action: 'attendance', day: '1404/13/40' }, supervisorCookie);
  assert.equal(badDay.status, 422);
});

test('last-admin and self-delete protections', async () => {
  const mk2 = await access('save_user', {
    original_username: '', username: 'admin2', password: 'admin2-pass', role: 'admin',
  }, adminCookie);
  assert.equal(mk2.status, 200);

  const del2 = await access('delete_user', { username: 'admin2' }, adminCookie);
  assert.equal(del2.status, 200);

  const delSelf = await access('delete_user', { username: 'admin' }, adminCookie);
  assert.equal(delSelf.status, 422);
  assert.match(delSelf.json.error, /حساب فعال خودش/);

  const demote = await access('save_user', {
    original_username: 'admin', username: 'admin', display_name: 'مدیر',
    password: '', role: 'user',
  }, adminCookie);
  assert.equal(demote.status, 422);
  assert.match(demote.json.error, /آخرین مدیر/);
});

test('password change invalidates other sessions but keeps the admin one', async () => {
  const second = await access('login', { username: 'member1', password: 'member-pass' });
  const memberCookie2 = second.cookiePair;

  const changed = await access('save_user', {
    original_username: 'member1', username: 'member1', display_name: 'عضو یک',
    password: 'new-member-pass', role: 'user',
  }, adminCookie);
  assert.equal(changed.status, 200);

  const stale = await access('member_api', { member_action: 'popular' }, memberCookie2);
  assert.equal(stale.status, 401);

  const alsoStale = await access('member_api', { member_action: 'popular' }, memberCookie);
  assert.equal(alsoStale.status, 401);

  const oldPass = await access('login', { username: 'member1', password: 'member-pass' });
  assert.equal(oldPass.status, 401);
  const newLogin = await access('login', { username: 'member1', password: 'new-member-pass' });
  assert.equal(newLogin.status, 200);
  memberCookie = newLogin.cookiePair;

  // The admin session that performed the change is still valid.
  const stillAdmin = await access('status', {}, adminCookie);
  assert.equal(stillAdmin.status, 200);
});

test('logout clears the session cookie and invalidates the token', async () => {
  const out = await access('logout', {}, memberCookie);
  assert.equal(out.status, 200);
  assert.match(out.setCookie, /=; Expires=/);
  const after = await access('member_api', { member_action: 'popular' }, memberCookie);
  assert.equal(after.status, 401);
});

test('service worker endpoint serves the shell script publicly', async () => {
  const sw = await req('/?sw=1&app_v=' + LEGACY_VERSION);
  assert.equal(sw.status, 200);
  assert.match(sw.headers.get('content-type'), /application\/javascript/);
  assert.equal(sw.headers.get('service-worker-allowed'), '/');
  assert.match(sw.text, new RegExp("const S4_VERSION='" + LEGACY_VERSION + "'"));
});

test('procurement capabilities: members allowed, anonymous gets 401', async () => {
  const anon = await req('/?procurement_eligibility_api=capabilities');
  assert.equal(anon.status, 401);

  const login = await access('login', { username: 'member1', password: 'new-member-pass' });
  memberCookie = login.cookiePair;
  const caps = await req('/?procurement_eligibility_api=capabilities', { cookie: memberCookie });
  assert.equal(caps.status, 200);
  assert.equal(caps.json.version, '10.843');
  assert.equal(caps.json.research_action, 'research');
  assert.equal(caps.json.default_basalam_commission_pct, 15);
});

test('vendor role gets the deferred workspace page; admin endpoints stay blocked', async () => {
  const created = await access('save_user', {
    original_username: '', username: 'ven1', display_name: 'غرفه‌دار یک',
    password: 'vendor-pass', role: 'vendor',
  }, adminCookie);
  assert.equal(created.status, 200);
  const login = await access('login', { username: 'ven1', password: 'vendor-pass' });
  const vendorCookie = login.cookiePair;

  const shell = await req('/admin', { cookie: vendorCookie });
  assert.equal(shell.status, 200);
  assert.match(shell.text, /فضای کاری غرفه‌داران/);
  assert.match(shell.text, /هنوز پورت نشده/);

  const blocked = await req('/?load_profile=x', { cookie: vendorCookie });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.error, 'workspace_restricted');
});

test('access file on disk matches the PHP schema', async () => {
  const raw = JSON.parse(await readFile(join(dataDir, '.s4-user-access.json'), 'utf8'));
  assert.equal(raw.schema, 1);
  assert.equal(raw.enabled, true);
  assert.ok(raw.users.admin);
  assert.ok(raw.users.member1);
  assert.match(raw.users.member1.password_hash, /^\$2y\$10\$/);
  const sessions = Object.values(raw.sessions);
  assert.ok(sessions.length >= 1);
  assert.ok(sessions.every((s) => s.user_key && s.created_at));
});
