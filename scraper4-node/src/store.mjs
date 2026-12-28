// Data layer compatible with the legacy PHP app's JSON files.
//
// The PHP app keeps all state in plain JSON files next to scraper4.php
// (connections.json, profiles.json, profiles_deleted.json, ...), written
// atomically via tmp-file + rename (writeJsonFile()).  This store keeps
// the same file names and the same load semantics so data produced by
// either implementation is readable by the other, and so the WebConsole
// `preserve_configs` protection keeps working unchanged.

import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { normalizeInputUrl, profileKey } from './compat/urls.mjs';

export const COMPACT_FILES = new Set([
  '.s4-user-access.json',
  'profiles.json',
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
    await mkdir(this.dataDir, { recursive: true });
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
      await writeFile(tmp, json, 'utf8');
      await rename(tmp, target);
      return { ok: true };
    } catch (err) {
      try { await unlink(tmp); } catch { /* ignore */ }
      return { ok: false, error: String(err?.message || err) };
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

  async loadProfiles() {
    const deleted = await this.loadDeletedProfiles();
    const strip = (profiles) => {
      if (!isPlainObject(profiles)) return {};
      const out = { ...profiles };
      for (const key of Object.keys(deleted)) delete out[key];
      return out;
    };
    const main = await this.readJsonRaw('profiles.json');
    if (isPlainObject(main)) return strip(main);
    // Recovery path 1 (simplified port): a valid .bak next to a missing/corrupt main file.
    const backup = await this.readJsonRaw('profiles.json.bak');
    if (isPlainObject(backup) && Object.keys(backup).length) return strip(backup);
    return {};
  }

  async saveProfiles(profiles) {
    return this.writeJson('profiles.json', profiles);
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
