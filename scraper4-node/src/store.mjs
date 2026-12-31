// Data layer compatible with the legacy PHP app's JSON files.
//
// The PHP app keeps all state in plain JSON files next to scraper4.php
// (connections.json, profiles.json, profiles_deleted.json, ...), written
// atomically via tmp-file + rename (writeJsonFile()).  This store keeps
// the same file names and the same load semantics so data produced by
// either implementation is readable by the other, and so the WebConsole
// `preserve_configs` protection keeps working unchanged.

import { copyFile, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

import { normalizeInputUrl, profileKey } from './compat/urls.mjs';
import { warmProfileImages } from './productImages.mjs';

const profilesWriteContext = new AsyncLocalStorage();

export const COMPACT_FILES = new Set([
  '.s4-user-access.json',
  '.profile_summary_cache.json',
  'profiles.json',
  'profiles_deleted.json',
  'extract_queue.json',
  'extract_progress.json',
  'worker_queue.json',
  'sync_state.json',
  'sync_matrix.json',
  'sync_matrix_checkpoint.json',
  'remote_map.json',
  'woo_queue.json',
  'bsl_queue.json',
]);

export function defaultConnectionsForMissingFile() {
  // Exact port of loadConnections() "file does not exist" branch.
  return {
    woocommerce: [],
    basalam: {
      token: '',
      vendor_id: 0,
      preparation_days: 3,
      weight: 500,
      package_weight: 600,
      stock: 10,
      category_id: 0,
      auto_category: false,
      net_indirect: false,
      send_shop_ids: null,
    },
    standalone_storefront: { enabled: false, scraper_code: '', payment_adapters: [] },
  };
}

export function defaultConnectionsForInvalidFile() {
  // Exact port of loadConnections() "file exists but is not a JSON object".
  return {
    woocommerce: [],
    basalam: [],
    standalone_storefront: { enabled: false, scraper_code: '', payment_adapters: [] },
  };
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export class DataStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this._queues = new Map();
    this._lastWriteError = null;
    this._lastWriteErrorLogAt = 0;
  }

  filePath(name) {
    return join(this.dataDir, name);
  }

  /** Serialize read-modify-write cycles per key (single-process flock equivalent). */
  withLock(key, fn) {
    const previous = this._queues.get(key) || Promise.resolve();
    const run = previous.then(fn, fn);
    this._queues.set(key, run.then(() => {}, () => {}));
    return run;
  }

  /** profiles.json write lock, re-entrant via AsyncLocalStorage: code
   *  already holding it (endpoints, extract checkpoints) can call
   *  saveProfilesGuarded/saveOneProfile without deadlocking (v10.786). */
  withProfilesWriteLock(fn) {
    if (profilesWriteContext.getStore()) return fn();
    return this.withLock('profiles.json', () => profilesWriteContext.run(true, fn));
  }

  /** Single-instance lock file (v10.788): payload {pid, started_at}.
   *  Returns {ok:true, path, release()} or {ok:false, error, peer_pid?}.
   *  A lock whose owner pid is dead is stale and taken over. The JSON
   *  file locks elsewhere are in-process only; this stops a second node
   *  process on the same data dir from silently clobbering state. */
  async acquireInstanceLock() {
    const path = this.filePath('server-instance.lock.json');
    const payload = JSON.stringify({ pid: process.pid, started_at: Math.floor(Date.now() / 1000) });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await writeFile(path, payload, { flag: 'wx' });
        return {
          ok: true,
          path,
          release: async () => { try { await unlink(path); } catch { /* ignore */ } },
        };
      } catch (err) {
        if (err?.code !== 'EEXIST') {
          return { ok: false, path, error: String(err?.message || err) };
        }
        let pid = 0;
        try { pid = parseInt(JSON.parse(await readFile(path, 'utf8'))?.pid, 10) || 0; } catch { pid = 0; }
        let alive = false;
        if (pid > 0) {
          if (pid === process.pid) alive = true;
          else {
            try { process.kill(pid, 0); alive = true; }
            catch (e) { alive = e?.code === 'EPERM'; }
          }
        }
        if (alive) return { ok: false, path, error: 'instance_lock_held', peer_pid: pid };
        try { await unlink(path); } catch { /* ignore */ }
      }
    }
    return { ok: false, path, error: 'instance_lock_held' };
  }

  async readJson(name, fallback) {
    try {
      const text = await readFile(this.filePath(name), 'utf8');
      if (!text.trim()) return structuredClone(fallback);
      const data = JSON.parse(text);
      return data === undefined ? structuredClone(fallback) : data;
    } catch {
      return structuredClone(fallback);
    }
  }

  async readJsonRaw(name) {
    try {
      const text = await readFile(this.filePath(name), 'utf8');
      if (!text.trim()) return null;
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  /**
   * Atomic write mirroring PHP writeJsonFile(): tmp file + rename.
   * Compact JSON for the big profile/queue files, pretty (4 spaces)
   * otherwise, falling back to compact above 256KB like the PHP code.
   */
  async writeJson(name, data) {
    let json;
    if (COMPACT_FILES.has(name)) {
      json = JSON.stringify(data);
    } else {
      json = JSON.stringify(data, null, 4);
      if (Buffer.byteLength(json, 'utf8') > 262144) json = JSON.stringify(data);
    }
    const target = this.filePath(name);
    const tmp = `${target}.tmp.${process.pid}.${Date.now()}`;
    try {
      await mkdir(this.dataDir, { recursive: true });
      await writeFile(tmp, json, 'utf8');
      await rename(tmp, target);
      this._lastWriteError = null;
      // v10.820: after every profiles.json write, warm the local
      // product-image store in the background (fire-and-forget;
      // downloads are deduped/capped inside productImages.mjs).
      if (name === 'profiles.json') {
        try { warmProfileImages(this.dataDir, data); } catch { /* ignore */ }
      }
      return { ok: true };
    } catch (err) {
      try { await unlink(tmp); } catch { /* ignore */ }
      const message = String(err?.message || err);
      // v10.804: never fail silently — record + throttled log; the
      // health endpoints surface this so a read-only data dir is
      // visible instead of looking like "profiles keep getting wiped".
      this._lastWriteError = { file: name, error: message, at: Math.floor(Date.now() / 1000) };
      const nowMs = Date.now();
      if (nowMs - (this._lastWriteErrorLogAt || 0) > 60000) {
        this._lastWriteErrorLogAt = nowMs;
        try { console.error(`[store] write failed (${name}): ${message}`); } catch { /* ignore */ }
      }
      return { ok: false, error: message };
    }
  }

  // -- connections -----------------------------------------------------------

  async loadConnections() {
    let text;
    try {
      text = await readFile(this.filePath('connections.json'), 'utf8');
    } catch {
      return defaultConnectionsForMissingFile();
    }
    try {
      const data = JSON.parse(text);
      return isPlainObject(data) ? data : defaultConnectionsForInvalidFile();
    } catch {
      return defaultConnectionsForInvalidFile();
    }
  }

  async saveConnections(conn) {
    return this.writeJson('connections.json', conn);
  }

  // -- profiles --------------------------------------------------------------

  async loadDeletedProfiles() {
    const data = await this.readJsonRaw('profiles_deleted.json');
    return isPlainObject(data) ? data : {};
  }

  /**
   * Flat tombstone map {key: ts} — tolerates the legacy nested shapes
   * ({deleted:{...}}, {deleted_profiles:[...]}) if they ever appear.
   */
  deletedProfileKeySet(deleted) {
    const out = {};
    const src = isPlainObject(deleted) ? deleted : {};
    for (const [k, v] of Object.entries(src)) {
      if (k === 'deleted' && isPlainObject(v)) {
        for (const [kk, vv] of Object.entries(v)) out[kk] = vv;
      } else if (k === 'deleted_profiles' && Array.isArray(v)) {
        for (const kk of v) out[String(kk)] = 0;
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  /** Port of s4StripDeletedProfiles(). */
  stripDeletedProfiles(profiles, deletedMap = null) {
    if (!isPlainObject(profiles)) return {};
    const del = deletedMap || this.deletedProfileKeySet(this._deletedCache || {});
    const out = { ...profiles };
    for (const key of Object.keys(del)) delete out[key];
    return out;
  }

  /**
   * Normalize a decoded profiles.json payload to a keyed map. PHP's
   * loadProfiles() accepts any array (json_decode assoc), so a file
   * written as a JSON list (e.g. by the PHP app with numeric keys, or a
   * GitHub-synced backup) must load identically here instead of reading
   * as zero profiles. Keys: explicit profile.key/id, else the URL slug
   * (profileKey), else a positional fallback; collisions get suffixes.
   */
  normalizeProfilesMap(raw) {
    if (Array.isArray(raw)) {
      const out = {};
      raw.forEach((profile, i) => {
        if (!isPlainObject(profile)) return;
        let key = String(profile.key ?? profile.id ?? '').trim();
        if (!key && profile.url) {
          try { key = profileKey(String(profile.url)); } catch { key = ''; }
        }
        if (!key) key = `profile-${i + 1}`;
        let finalKey = key;
        let n = 2;
        while (Object.prototype.hasOwnProperty.call(out, finalKey)) finalKey = `${key}-${n++}`;
        out[finalKey] = profile;
      });
      return out;
    }
    return isPlainObject(raw) ? raw : {};
  }

  async profilesFileStampSec() {
    try {
      const st = await stat(this.filePath('profiles.json'));
      return Math.floor(st.mtimeMs / 1000) || 0;
    } catch { return 0; }
  }

  async loadProfiles() {
    const deleted = this.deletedProfileKeySet(await this.loadDeletedProfiles());
    this._deletedCache = deleted;
    // v10.798: profiles seeded/imported without lifecycle stamps
    // (updatedAt/settingsUpdatedAt = 0) dead-end autosave and the
    // start-extract save step. Derive stamps from the profiles file
    // mtime in-memory (persisted on the next real save).
    const fileStamp = await this.profilesFileStampSec().catch(() => 0);
    const stampMissing = (map) => {
      if (!fileStamp) return map;
      for (const p of Object.values(map)) {
        if (!isPlainObject(p)) continue;
        if (!parseInt(p.updatedAt, 10)) p.updatedAt = fileStamp;
        if (!parseInt(p.settingsUpdatedAt, 10)) p.settingsUpdatedAt = parseInt(p.updatedAt, 10) || fileStamp;
      }
      return map;
    };
    const strip = (profiles) => {
      const out = stampMissing({ ...this.normalizeProfilesMap(profiles) });
      for (const key of Object.keys(deleted)) delete out[key];
      return out;
    };
    const main = await this.readJsonRaw('profiles.json');
    const mainMap = this.normalizeProfilesMap(main);
    if (Object.keys(mainMap).length) {
      // v10.794 seed bootstrap: on a wiped/fresh store (empty, or
      // only the managed best-sellers profile) merge the shipped
      // profiles-seed.json once. No-op on any store with real
      // profiles — see seedProfilesOnce().
      const seededMain = await this.seedProfilesOnce(mainMap).catch(() => null);
      return strip(seededMain && Object.keys(seededMain).length ? seededMain : mainMap);
    }
    // Recovery path 1 (simplified port): a valid .bak next to a missing/corrupt main file.
    const backup = await this.readJsonRaw('profiles.json.bak');
    const backupMap = this.normalizeProfilesMap(backup);
    if (Object.keys(backupMap).length) return strip(backupMap);
    // Recovery path 2 (v10.793): both main and .bak are gone/empty —
    // self-heal from the newest timestamped profiles snapshot kept in
    // _backups/ (or profiles.json.before-restore) so a wiped runtime
    // dir restores itself instead of showing zero profiles forever.
    const healed = await this.healProfilesFromBackups().catch(() => null);
    if (healed && Object.keys(healed).length) return strip(healed);
    const seeded = await this.seedProfilesOnce({}).catch(() => null);
    if (seeded && Object.keys(seeded).length) return strip(seeded);
    return {};
  }

  /**
   * v10.793 last-resort recovery: find the newest non-empty profiles
   * snapshot under _backups/ (profiles-snapshot-*.json, written by
   * saveProfilesGuarded) or profiles.json.before-restore, rewrite
   * profiles.json + profiles.json.bak from it and return the map.
   * Checked at most once per 30s so fresh installs stay cheap.
   */
  /**
   * v10.794 one-time bootstrap: merge the repo-shipped
   * profiles-seed.json (recovered profile configs) into an empty
   * store — or one holding only the managed basalam best-sellers
   * profile — so a fresh/wiped deploy self-populates profiles
   * without a manual backup upload. Runs once per data dir
   * (in-memory flag + .profiles-seeded.json marker), never merges
   * into a store with real profiles, never resurrects tombstones.
   * v10.804: with a marker present, seed configs missing from the
   * store (and not tombstoned) are re-added — healing deploy wipes
   * that removed profiles.json entries while keeping the marker
   * (live evidence: profiles_count dropped 11 -> 1). Boot copies
   * profiles-seed.json into managed data dirs (resolveDataDir).
   */
  async seedProfilesOnce(currentMap) {
    if (this._seedDone) return null;
    this._seedDone = true;
    const base = isPlainObject(currentMap) ? currentMap : {};
    let managedKey = '';
    try { managedKey = profileKey('https://basalam.com/s/products?sort=sales&s4_profile=best-sellers'); } catch { managedKey = ''; }
    let marker = null;
    try { marker = await this.readJsonRaw('.profiles-seeded.json').catch(() => null); } catch { marker = null; }
    const hasMarker = isPlainObject(marker) && marker.seeded === true;
    const onlyManaged = !Object.keys(base).some((k) => k !== managedKey);
    // First-ever bootstrap (no marker) only seeds an empty or
    // managed-only store. With a marker present, missing seed
    // configs are re-added below (deploy-wipe healing).
    if (!hasMarker && !onlyManaged) return null;
    let raw = null;
    try { raw = JSON.parse(await readFile(this.filePath('profiles-seed.json'), 'utf8')); } catch { return null; }
    const seedMap = this.normalizeProfilesMap(raw);
    if (!Object.keys(seedMap).length) return null;
    const deleted = this.deletedProfileKeySet(await this.loadDeletedProfiles().catch(() => null));
    const stamp = Math.floor(Date.now() / 1000);
    const merged = { ...base };
    let added = 0;
    for (const [k, v] of Object.entries(seedMap)) {
      if (Object.prototype.hasOwnProperty.call(merged, k)) continue;
      if (Object.prototype.hasOwnProperty.call(deleted, k)) continue;
      // v10.798: stamp lifecycle timestamps so autosave and the
      // start-extract save step work on freshly seeded profiles.
      const entry = isPlainObject(v) ? { ...v } : v;
      if (isPlainObject(entry) && !parseInt(entry.updatedAt, 10)) entry.updatedAt = stamp;
      if (isPlainObject(entry) && !parseInt(entry.settingsUpdatedAt, 10)) entry.settingsUpdatedAt = parseInt(entry.updatedAt, 10) || stamp;
      merged[k] = entry;
      added++;
    }
    if (!added) {
      if (!hasMarker) {
        await this.writeJson('.profiles-seeded.json', { seeded: true, at: stamp, added: 0 }).catch(() => null);
      }
      return null;
    }
    await this.writeJson('profiles.json', merged).catch(() => null);
    await copyFile(this.filePath('profiles.json'), this.filePath('profiles.json.bak')).catch(() => {});
    await this.writeJson('.profiles-seeded.json', { seeded: true, at: stamp, added }).catch(() => null);
    try { console.error(`[store] profiles.json seeded from profiles-seed.json (+${added} profiles)`); } catch { /* ignore */ }
    return merged;
  }

  async healProfilesFromBackups() {
    const nowMs = Date.now();
    if (this._healCheckedAt && nowMs - this._healCheckedAt < 30000) return null;
    this._healCheckedAt = nowMs;
    const candidates = [];
    const consider = async (fullPath) => {
      try {
        const st = await stat(fullPath);
        if (st.isFile() && st.size >= 2) candidates.push({ p: fullPath, mtime: st.mtimeMs });
      } catch { /* ignore */ }
    };
    try {
      const rootNames = await readdir(this.dataDir).catch(() => []);
      for (const n of rootNames) {
        if (/^profiles\.json\.before-restore$/.test(n) || /^profiles.*\.bak(-\d+)?$/.test(n)) {
          await consider(join(this.dataDir, n));
        }
      }
    } catch { /* ignore */ }
    try {
      const bakDir = this.filePath('_backups');
      const bakNames = await readdir(bakDir).catch(() => []);
      for (const n of bakNames) {
        if (/^profiles.*\.json$/.test(n) && !/^backup_/.test(n)) {
          await consider(join(bakDir, n));
        }
      }
    } catch { /* ignore */ }
    candidates.sort((a, b) => b.mtime - a.mtime);
    for (const c of candidates) {
      let raw = null;
      try { raw = JSON.parse(await readFile(c.p, 'utf8')); } catch { continue; }
      const map = this.normalizeProfilesMap(raw);
      if (!Object.keys(map).length) continue;
      await this.writeJson('profiles.json', map).catch(() => null);
      await copyFile(this.filePath('profiles.json'), this.filePath('profiles.json.bak')).catch(() => {});
      try { console.error(`[store] profiles.json recovered from ${c.p} (${Object.keys(map).length} profiles)`); } catch { /* ignore */ }
      return map;
    }
    return null;
  }

  async saveProfiles(profiles) {
    return this.writeJson('profiles.json', profiles);
  }

  /** Port of s4IsProfileDeletedTombstone(). */
  async isProfileDeleted(key) {
    if (!key) return false;
    const map = this.deletedProfileKeySet(await this.loadDeletedProfiles());
    return Object.prototype.hasOwnProperty.call(map, key);
  }

  /** Port of s4MarkProfileDeletedTombstone() (cap 500, oldest dropped). */
  async markProfileDeleted(key, url = '') {
    const k = String(key ?? '').trim();
    if (k === '') return;
    const map = this.deletedProfileKeySet(await this.loadDeletedProfiles());
    const now = Math.floor(Date.now() / 1000);
    map[k] = now;
    if (url) {
      const normKey = profileKey(normalizeInputUrl(url));
      if (normKey !== '') map[normKey] = now;
    }
    const entries = Object.entries(map).sort((a, b) => Number(a[1] || 0) - Number(b[1] || 0));
    const trimmed = Object.fromEntries(entries.slice(-500));
    this._deletedCache = trimmed;
    await this.writeJson('profiles_deleted.json', trimmed);
  }

  /** Port of s4ClearProfileDeletedTombstone(). */
  async clearProfileDeleted(key, url = '') {
    const map = this.deletedProfileKeySet(await this.loadDeletedProfiles());
    if (!Object.keys(map).length) return;
    let changed = false;
    const k = String(key ?? '').trim();
    if (k !== '' && Object.prototype.hasOwnProperty.call(map, k)) { delete map[k]; changed = true; }
    if (url) {
      const normKey = profileKey(normalizeInputUrl(url));
      if (normKey !== '' && Object.prototype.hasOwnProperty.call(map, normKey)) { delete map[normKey]; changed = true; }
    }
    if (changed) {
      this._deletedCache = map;
      await this.writeJson('profiles_deleted.json', map);
    }
  }

  /**
   * Legacy-default pages migration (v10.785, completed in v10.821):
   * profiles saved with the legacy UI default `pages: 10` switch to
   * unlimited auto mode (`pages: 0`) so extraction no longer stops
   * after 10 listing pages. The original one-time marker gate missed
   * profiles whose `pages` field is ABSENT (the UI renders those as
   * the legacy default 10, so they stayed capped forever) and
   * profiles saved with the UI default after the marker was written.
   * Now every boot scans: missing/10 -> 0, and each handled profile
   * gets `_pagesV792Migrated: true` so a deliberate `pages: 10` set
   * later is preserved. Returns { migrated, stamped, skipped }.
   */
  async migrateLegacyDefaultPagesOnce() {
    const MARKER = 'pages_unlimited_migration.json';
    const profiles = await this.loadProfiles().catch(() => ({}));
    let migrated = 0;
    let stamped = 0;
    for (const [key, profile] of Object.entries(profiles)) {
      if (!isPlainObject(profile)) continue;
      if (profile._pagesV792Migrated === true) continue;
      const raw = profile.pages;
      const missing = raw === undefined || raw === null || String(raw).trim() === '';
      if (missing || Number(raw) === 10) {
        profile.pages = 0;
        migrated++;
      }
      profile._pagesV792Migrated = true;
      profiles[key] = profile;
      stamped++;
    }
    if (stamped > 0) await this.saveProfilesGuarded(profiles).catch(() => {});
    const done = await this.readJsonRaw(MARKER).catch(() => null);
    const prevMigrated = isPlainObject(done) && Number(done.migrated) > 0 ? Number(done.migrated) : 0;
    await this.writeJson(MARKER, {
      done: true,
      at: Math.floor(Date.now() / 1000),
      migrated: prevMigrated + migrated,
      scanned: 'v10.824',
    }).catch(() => {});
    return { migrated, stamped, skipped: false };
  }

  /**
   * Port of saveProfiles() guards: strip tombstones (unless allowDelete),
   * refuse to overwrite a non-empty file with an empty map, and merge back
   * any on-disk profiles missing from the incoming map (salvage).
   * Returns {ok} — ok:false mirrors the PHP `false` return.
   */
  async saveProfilesGuarded(profiles, { allowDelete = false, deletedKeys = null } = {}) {
    // v10.786 hardening: the guards below ALWAYS run. `allowDelete` is
    // accepted for call-site compatibility but no longer disables them.
    // In the long-running Node server, writers holding a stale whole-map
    // snapshot (long extract/AI runs) used to wipe profiles changed
    // since their load. Deletions are explicit only now: tombstones
    // (markProfileDeleted) or the deletedKeys option. Absence from a
    // snapshot is never treated as a deletion.
    void allowDelete;
    const explicitDeleted = new Set(
      (Array.isArray(deletedKeys) ? deletedKeys : []).map((k) => String(k ?? '')).filter((k) => k !== ''),
    );
    return this.withProfilesWriteLock(async () => {
      const deleted = this.deletedProfileKeySet(await this.loadDeletedProfiles());
      this._deletedCache = deleted;
      const isGone = (k) => deleted[k] !== undefined || explicitDeleted.has(k);
      let next = isPlainObject(profiles) ? { ...profiles } : {};
      for (const k of Object.keys(next)) if (isGone(k)) delete next[k];
      const onDiskMap = this.normalizeProfilesMap(await this.readJsonRaw('profiles.json'));
      const onDisk = {};
      for (const [k, v] of Object.entries(onDiskMap)) {
        if (!isGone(k)) onDisk[k] = v;
      }
      if (!Object.keys(next).length && Object.keys(onDisk).length) {
        return { ok: false, error: 'empty_overwrite_refused' };
      }
      // Salvage: on-disk profiles missing from the incoming snapshot survive.
      for (const [k, v] of Object.entries(onDisk)) {
        if (!Object.prototype.hasOwnProperty.call(next, k)) next[k] = v;
      }
      // Freshness: when both sides have the profile, keep the newer stamp
      // (updated_at / updatedAt); ties keep the incoming copy.
      const stampOf = (p) => (isPlainObject(p)
        ? Math.max(parseInt(p.updated_at, 10) || 0, parseInt(p.updatedAt, 10) || 0)
        : 0);
      for (const k of Object.keys(next)) {
        const diskProfile = onDisk[k];
        if (isPlainObject(diskProfile) && stampOf(diskProfile) > stampOf(next[k])) {
          next[k] = diskProfile;
        }
      }
      const res = await this.writeJson('profiles.json', next);
      if (res.ok) {
        // v10.788: keep profiles.json.bak current on every guarded save
        // so the loadProfiles recovery fallback is at most one save old
        // (previously nothing in the Node port wrote .bak and recovery
        // resurrected an ancient PHP-era file, cementing data loss).
        await copyFile(this.filePath('profiles.json'), this.filePath('profiles.json.bak')).catch(() => {});
        // v10.793: timestamped profiles snapshot in _backups/ (at most
        // one per hour, last 8 kept) — the loadProfiles self-heal
        // source if profiles.json + .bak are ever both lost (deploy
        // wipe). Cheap: skipped while a fresh snapshot exists.
        try {
          const bakDir = this.filePath('_backups');
          await mkdir(bakDir, { recursive: true });
          const before = (await readdir(bakDir).catch(() => []))
            .filter((f) => /^profiles-snapshot-.*\.json$/.test(f)).sort();
          let freshEnough = false;
          if (before.length) {
            try {
              const st = await stat(join(bakDir, before[before.length - 1]));
              freshEnough = st.isFile() && (Date.now() - st.mtimeMs < 3600 * 1000);
            } catch { freshEnough = false; }
          }
          if (!freshEnough) {
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            await copyFile(this.filePath('profiles.json'), join(bakDir, `profiles-snapshot-${stamp}.json`)).catch(() => {});
            const after = (await readdir(bakDir).catch(() => []))
              .filter((f) => /^profiles-snapshot-.*\.json$/.test(f)).sort();
            while (after.length > 8) {
              const old = after.shift();
              await unlink(join(bakDir, old)).catch(() => {});
            }
          }
        } catch { /* best effort */ }
        try { await this.refreshProfileSummaryCache(next); } catch { /* best effort */ }
      }
      return res;
    });
  }

  /** Port of saveOneProfileAtomic(). */
  async saveOneProfile(key, profile) {
    if (!key) return { ok: false, error: 'empty_key' };
    if (await this.isProfileDeleted(key)) return { ok: false, error: 'tombstoned' };
    return this.withProfilesWriteLock(async () => {
      if (await this.isProfileDeleted(key)) return { ok: false, error: 'tombstoned' };
      const all = await this.loadProfiles();
      all[key] = profile;
      return this.saveProfilesGuarded(all);
    });
  }

  /** Summary sidecar `.profile_summary_cache.json` (schema 1), refreshed on save. */
  async refreshProfileSummaryCache(profiles) {
    let src = {};
    try {
      const st = await stat(this.filePath('profiles.json'));
      src = { size: st.size, mtime: Math.floor(st.mtimeMs / 1000), inode: Number(st.ino) || 0 };
    } catch { /* keep zeros */ }
    const rows = {};
    for (const [key, profile] of Object.entries(profiles || {})) {
      if (!key || !isPlainObject(profile)) continue;
      rows[key] = this.profileSummaryEntry(key, profile);
    }
    await this.writeJson('.profile_summary_cache.json', {
      schema: 1,
      source: src,
      profiles: rows,
    });
  }

  /** One lightweight summary row (shape shared with the duplicate response). */
  profileSummaryEntry(key, profile) {
    return {
      key,
      name: profile.name ?? key,
      url: profile.url ?? '',
      pages: profile.pages ?? 10,
      engine: profile.extractionEngine ?? 'selectors',
      has_selectors: Boolean(profile.selectors && profile.selectors.container),
      has_detail_selectors: Boolean(profile.detailSelectors && Object.keys(profile.detailSelectors).length),
      updatedAt: profile.updatedAt ?? 0,
      settingsUpdatedAt: this.profileSettingsTimestamp(profile),
      productCount: Array.isArray(profile.products) ? profile.products.length : 0,
    };
  }

  /**
   * First-screen summary rows without re-parsing the whole profiles
   * file when the sidecar is provably current (same size/mtime/inode
   * as profiles.json and no tombstoned keys inside). Any doubt falls
   * back to the full load and refreshes the sidecar.
   */
  async loadProfileSummaryRowsCached() {
    try {
      const st = await stat(this.filePath('profiles.json'));
      const side = await this.readJsonRaw('.profile_summary_cache.json');
      if (side && side.schema === 1 && isPlainObject(side.source) && isPlainObject(side.profiles)
        && side.source.size === st.size
        && side.source.mtime === Math.floor(st.mtimeMs / 1000)
        && Number(side.source.inode || 0) === Number(st.ino || 0)) {
        const deleted = this.deletedProfileKeySet(await this.loadDeletedProfiles());
        const rows = [];
        let stale = false;
        for (const entry of Object.values(side.profiles)) {
          if (!isPlainObject(entry)) continue;
          if (Object.prototype.hasOwnProperty.call(deleted, entry.key)) { stale = true; break; }
          rows.push({
            key: entry.key,
            name: entry.name ?? entry.key,
            url: entry.url ?? '',
            updatedAt: entry.updatedAt ?? 0,
            productCount: entry.productCount ?? 0,
          });
        }
        if (!stale) {
          rows.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
          return rows;
        }
      }
    } catch { /* fall through to the full load */ }
    const profiles = await this.loadProfiles();
    const rows = this.profileSummaryRows(profiles);
    try { await this.refreshProfileSummaryCache(profiles); } catch { /* best effort */ }
    return rows;
  }

  /** Port of s4ProfileSummaryRows(): the lightweight first-screen list. */
  profileSummaryRows(profiles) {
    const rows = [];
    for (const [key, profile] of Object.entries(profiles || {})) {
      if (!key || !isPlainObject(profile)) continue;
      rows.push({
        key,
        name: profile.name ?? key,
        url: profile.url ?? '',
        updatedAt: profile.updatedAt ?? 0,
        productCount: Array.isArray(profile.products) ? profile.products.length : 0,
      });
    }
    rows.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    return rows;
  }

  /** Port of s4ProfileSettingsTimestamp(). */
  profileSettingsTimestamp(profile, fallback = 0) {
    const settings = Math.max(0, parseInt(profile?.settingsUpdatedAt, 10) || 0);
    if (settings > 0) return settings;
    const updated = Math.max(0, parseInt(profile?.updatedAt, 10) || 0);
    return updated > 0 ? updated : Math.max(0, fallback || 0);
  }

  /** Port of profileResolveKey(). */
  profileResolveKey(given, profiles) {
    const g = String(given ?? '').trim();
    if (g === '') return null;
    const gn = normalizeInputUrl(g);
    if (Object.prototype.hasOwnProperty.call(profiles, g)) return g;
    if (gn !== g && Object.prototype.hasOwnProperty.call(profiles, gn)) return gn;
    const candidates = [];
    for (const [key, profile] of Object.entries(profiles || {})) {
      const url = String(profile?.url ?? '');
      const urlNormalized = normalizeInputUrl(url);
      if (url !== '' && (url === g || url === gn || urlNormalized === g || urlNormalized === gn)) {
        candidates.push(key);
      } else if (url !== '' && (profileKey(url) === g || profileKey(url) === gn)) {
        candidates.push(key);
      }
    }
    if (candidates.length === 1) return candidates[0];
    if (gn.includes('://')) {
      try {
        // FILTER_VALIDATE_URL equivalent (approximation): parseable absolute URL.
        new URL(gn);
        const pk = profileKey(gn);
        if (Object.prototype.hasOwnProperty.call(profiles, pk)) return pk;
      } catch {
        /* not a valid URL */
      }
    }
    return null;
  }

  // -- settings menu clicks ----------------------------------------------------

  async loadMenuClicks() {
    const data = await this.readJsonRaw('.settings-menu-clicks.json');
    return isPlainObject(data) ? data : {};
  }

  async recordMenuClick(keyRaw, labelRaw) {
    const key = String(keyRaw ?? '').trim();
    const label = String(labelRaw ?? '').trim();
    if (key === '' || [...key].length > 180) return { ok: false, error: 'invalid_menu_key' };
    return this.withLock('menu-clicks', async () => {
      const clicks = await this.loadMenuClicks();
      const old = isPlainObject(clicks[key]) ? clicks[key] : {};
      const count = Math.max(0, parseInt(old.count, 10) || 0) + 1;
      clicks[key] = {
        count,
        label: [...label].slice(0, 120).join(''),
        last_clicked_at: Math.floor(Date.now() / 1000),
      };
      const saved = await this.writeJson('.settings-menu-clicks.json', clicks);
      return { ok: saved.ok, key, count };
    });
  }

  // -- cron visual pulse ---------------------------------------------------------

  async readCronVisualPulse() {
    const state = await this.readJsonRaw('.cron_visual_pulse.json');
    if (!isPlainObject(state)) return { latest_id: 0, events: [] };
    let latest = Math.max(0, parseInt(state.latest_id, 10) || 0);
    const events = [];
    for (const event of Array.isArray(state.events) ? state.events : []) {
      if (!isPlainObject(event)) continue;
      const id = parseInt(event.id, 10) || 0;
      const kind = String(event.kind ?? '');
      if (id < 1 || !['internal', 'external'].includes(kind)) continue;
      events.push({ id, kind, at_ms: Math.max(0, parseInt(event.at_ms, 10) || 0) });
      latest = Math.max(latest, id);
    }
    events.sort((a, b) => a.id - b.id);
    return { latest_id: latest, events: events.slice(-64) };
  }

  async writeCronVisualPulse(kind) {
    if (!['internal', 'external'].includes(kind)) return null;
    return this.withLock('cron-visual-pulse', async () => {
      const state = await this.readCronVisualPulse();
      const event = {
        id: state.latest_id + 1,
        kind,
        at_ms: Date.now(),
      };
      const events = [...state.events, event].slice(-64);
      await this.writeJson('.cron_visual_pulse.json', { latest_id: event.id, events });
      return event;
    });
  }

  // -- misc small state files ----------------------------------------------------

  async readCodeUpdateState() {
    const data = await this.readJsonRaw('.scraper4-auto-update.json');
    return isPlainObject(data) ? data : {};
  }

  async writeCodeUpdateState(state) {
    return this.writeJson('.scraper4-auto-update.json', state);
  }

  /** Internal heartbeat bookkeeping for the browser feedback beats (stage 2). */
  async recordBeat(name) {
    return this.withLock('feedback-beats', async () => {
      const current = await this.readJsonRaw('.node-feedback-state.json');
      const state = isPlainObject(current) ? current : { beats: {} };
      if (!isPlainObject(state.beats)) state.beats = {};
      state.beats[name] = Math.floor(Date.now() / 1000);
      await this.writeJson('.node-feedback-state.json', state);
      return state;
    });
  }

  async readMatrixProgress(file) {
    const data = await this.readJsonRaw(file);
    return isPlainObject(data) ? data : {};
  }
}

export function createStore(dataDir) {
  return new DataStore(dataDir);
}
