// Destination send queues (woo_queue.json / bsl_queue.json), their
// in-process runners, the manual-sync orchestration (extract → enqueue
// → send), retire-after-extract, and the sync-pipeline reconcile tick
// — ports of woo_backend/bsl_backend queue engines,
// manualSyncEnqueueSends(), retireAfterExtract()/retireRemoved()/
// retireGuard() and syncPipelineReconcileMissingSendQueues().
//
// PHP runs each send as a detached child process; here the runners are
// async tasks inside the single Node process guarded by in-process
// flags.  Queue/progress file shapes mirror the PHP ones so the
// legacy UI polls work unchanged.

import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';

import { extractPriceNum, normalizeText } from './compat/text.mjs';
import { destAdjustPrice, profileFinalPrice, reconNormTitle } from './engines.mjs';
import { sleep } from './fetch.mjs';
import { isPlainObject } from './store.mjs';
import {
  bslAllShops, bslArchiveSmart, bslDeleteProduct, bslEditProduct, bslErrText,
  bslFindExisting, bslSetProductStatus, bslShopSelectedForSend, bslUpsertToShop,
  destPriceCfg, productHashComputeBsl, readProductHash, writeProductHash,
} from './basalam.mjs';
import { matrixBareTitle, matrixCollectSuffixes, matrixResultLoad, syncPipelineMark, syncPipelineRows } from './matrix.mjs';
import {
  effectiveStock, productHashComputeWoo, productHashDiffWoo, productHashRead,
  productHashWrite, wooBuildPayload, wooFindExistingSmart, wooReq,
  wooSyncAttemptOrder, wooUpsertWithMode,
} from './woo.mjs';

export const WOO_QUEUE_FILE = 'woo_queue.json';
export const BSL_QUEUE_FILE = 'bsl_queue.json';
export const WOO_PROGRESS_FILE = 'woo_progress.json';
export const BSL_PROGRESS_FILE = 'bsl_progress.json';
export const WOO_PRODUCTS_FILE = 'woo_products_temp.json';
export const BSL_PRODUCTS_FILE = 'bsl_products_temp.json';
export const MANUAL_SYNC_PROGRESS_FILE = 'manual_sync_progress.json';
const RETIRE_LOG_FILE = 'retire_log.json';
const WOO_STOP_HOLD_SEC = 900;

function nowSec() { return Math.floor(Date.now() / 1000); }
function cpSlice(s, n) { return [...String(s ?? '')].slice(0, n).join(''); }
function safeKey(k) { return String(k ?? '').replace(/[^a-zA-Z0-9_\-]+/g, '_'); }
function rand4() { return randomBytes(2).toString('hex').slice(0, 4); }
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// ------------------------------------------------------------ prepareForSend

function isPlaceholderImg(u) {
  return /placeholder|no-image|no_image|default\.png|spacer/i.test(String(u ?? ''));
}

export function productImageList(p) {
  const list = [];
  const main = String(p?.image ?? '').trim();
  if (main !== '' && !isPlaceholderImg(main)) list.push(main);
  let imgs = p?.images ?? null;
  if (typeof imgs === 'string') { try { imgs = JSON.parse(imgs); } catch { imgs = null; } }
  if (Array.isArray(imgs)) {
    for (let u of imgs) {
      if (isPlainObject(u)) u = u.src ?? u.url ?? '';
      u = String(u ?? '').trim();
      if (u !== '' && !isPlaceholderImg(u)) list.push(u);
    }
  }
  return [...new Set(list)];
}

/** Port of prepareForSend(). */
export function prepareForSend(profile, key, p) {
  const raw = String(p?.price ?? '');
  let title = String(p?.title ?? p?.name ?? '').trim();
  const suffix = String(profile?.titleSuffix ?? '').trim();
  if (suffix !== '' && title !== '' && !title.includes(suffix)) title += ` ${suffix}`;
  const unit = raw.includes('ریال') || raw.includes('ر.ی') ? 'rial' : 'toman';
  return {
    key: String(key ?? ''),
    title,
    final_price: String(profileFinalPrice(profile, raw)),
    price: raw,
    price_unit: unit,
    image: String(p?.image ?? ''),
    list_image: String(p?._list_image ?? p?.list_image ?? p?.image ?? ''),
    images: productImageList(p),
    sku: String(p?.sku ?? ''),
    short_desc: String(p?.shortDesc ?? p?.short_desc ?? ''),
    long_desc: String(p?.longDesc ?? p?.long_desc ?? ''),
    specs: isPlainObject(p?.specs) || Array.isArray(p?.specs) ? JSON.stringify(p.specs) : String(p?.specs ?? ''),
    brand: String(p?.brand ?? ''),
    category: String(p?.category ?? ''),
    bsl_category_id: parseInt(p?.bsl_category_id ?? p?.bslCategoryId ?? p?.category_id ?? 0, 10) || 0,
    stock: String(p?.stock ?? ''),
    in_stock: Object.prototype.hasOwnProperty.call(p ?? {}, 'in_stock') ? Boolean(p.in_stock) : null,
    weight: String(p?.weight ?? ''),
    package_weight: String(p?.package_weight ?? p?.packaged_weight ?? ''),
    link: String(p?.link ?? ''),
    orig_price: String(p?.origPrice ?? p?.originalPrice ?? ''),
    variations: Array.isArray(p?.variations) ? p.variations : [],
    variation_groups: Array.isArray(p?.variation_groups) ? p.variation_groups : [],
    variation_prices: isPlainObject(p?.variation_prices) ? p.variation_prices : {},
    variation_combinations: Array.isArray(p?.variation_combinations) ? p.variation_combinations : [],
    variations_text: Array.isArray(p?.variations) ? p.variations.join(' / ') : '',
  };
}

/** Port of profileOrderedProducts($profile, null, true). */
export function profileOrderedProducts(profile, onlyKeys = null) {
  const raw = Array.isArray(profile?.products) ? profile.products : [];
  const map = new Map();
  for (const entry of raw) {
    if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'string' && isPlainObject(entry[1])) {
      map.set(entry[0], entry[1]);
    }
  }
  const only = onlyKeys ? new Set(onlyKeys) : null;
  const out = [];
  const order = Array.isArray(profile?.productsOrder) ? profile.productsOrder : [];
  if (order.length) {
    for (const k of order) {
      if (!map.has(k)) continue;
      if (only && !only.has(k)) continue;
      out.push(prepareForSend(profile, k, map.get(k)));
    }
    return out;
  }
  if (map.size) {
    for (const [k, p] of map) {
      if (only && !only.has(k)) continue;
      out.push(prepareForSend(profile, k, p));
    }
    return out;
  }
  for (const entry of raw) {
    if (!isPlainObject(entry) || (!entry.title && !entry.price)) continue;
    out.push(prepareForSend(profile, String(entry.key ?? ''), entry));
  }
  return out;
}

/** Port of s4ApplyQueuePriceOverrides(). */
export function s4ApplyQueuePriceOverrides(profile, overrides = {}) {
  const out = { ...profile };
  if (overrides.title_suffix !== undefined && overrides.title_suffix !== null) {
    out.titleSuffix = String(overrides.title_suffix).trim();
  }
  if (['none', 'percent', 'multiplier', 'fixed'].includes(String(overrides.price_mode ?? ''))) {
    out.priceMode = String(overrides.price_mode);
  }
  if (overrides.price_val !== undefined && overrides.price_val !== '' && overrides.price_val !== null) {
    out.priceVal = parseFloat(overrides.price_val) || 0;
  }
  if (overrides.round_price !== undefined && overrides.round_price !== '' && overrides.round_price !== null) {
    out.roundPrice = String(overrides.round_price);
  }
  return out;
}

function productKeyOf(item) {
  const k = String(item?.key ?? '').trim();
  if (k !== '') return k;
  return String(item?.link ?? item?.title ?? '').trim();
}

// ------------------------------------------------------------ retire pieces

const RETIRE_WOO_ACTIONS = ['delete', 'delete_force', 'draft', 'outofstock'];
const RETIRE_BSL_ACTIONS = ['delete', 'archive', 'draft', 'outofstock'];

export function retireAddUpdateAction(cn, dest) {
  if (dest === 'woo') {
    const a = String(cn?.retire_woo_action ?? 'delete');
    return RETIRE_WOO_ACTIONS.includes(a) ? a : 'delete';
  }
  const a = String(cn?.retire_bsl_action ?? 'delete');
  return RETIRE_BSL_ACTIONS.includes(a) ? a : 'delete';
}

/** Port of retireGuard(). */
export function retireGuard(removed, total, cfg) {
  const maxPct = parseFloat(cfg?.retire_max_pct ?? 30) || 30;
  const maxCount = parseInt(cfg?.retire_max_count ?? 50, 10) || 50;
  if (removed <= 0) return { allow: false, reason: 'موردی برای بازنشستگی نیست' };
  if (total <= 0) {
    return { allow: false, blocked: true, reason: 'استخراج هیچ محصولی برنگرداند — احتمال خرابی سایت مبدأ' };
  }
  const pct = (removed / Math.max(1, total + removed)) * 100;
  if (pct > maxPct) {
    return { allow: false, blocked: true, pct: Math.round(pct * 10) / 10, reason: `نسبت حذف‌ها (${Math.round(pct * 10) / 10}٪) از آستانهٔ ${maxPct}٪ بیشتر است` };
  }
  if (removed > maxCount) {
    return { allow: false, blocked: true, pct: Math.round(pct * 10) / 10, reason: `تعداد حذف‌ها (${removed}) از سقف ${maxCount} بیشتر است` };
  }
  return { allow: true, pct: Math.round(pct * 10) / 10 };
}

/** Port of collectOosRetireItems(). */
export function collectOosRetireItems(profile) {
  const out = [];
  for (const p of profileOrderedProducts(profile)) {
    if (Object.prototype.hasOwnProperty.call(p, 'in_stock') && p.in_stock === false) {
      out.push({
        title: String(p.title ?? p.key ?? ''),
        key: String(p.key ?? ''),
        link: String(p.link ?? ''),
        image: String(p.image ?? ''),
        price: String(p.price ?? ''),
        reason: 'ناموجود (in_stock=false)',
      });
    }
  }
  return out;
}

/** Port of mergeRetireItems(). */
export function mergeRetireItems(removed, extra) {
  const seen = new Set();
  const out = [];
  for (const it of [...(Array.isArray(removed) ? removed : []), ...(Array.isArray(extra) ? extra : [])]) {
    if (!isPlainObject(it)) continue;
    const k = String(it.key ?? '');
    const t = String(it.title ?? '').trim();
    const id = k !== '' ? `k:${k}` : `t:${t.toLowerCase()}`;
    if (id === 'k:' || id === 't:') continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(it);
  }
  return out;
}

// ------------------------------------------------------------ service

export function createSendService(store, extractService, deps = {}) {
  const svc = {
    store,
    extractService,
    notifier: deps.notifier || null,
    _wooRunning: false,
    _bslRunning: false,
    _manualRunning: false,
    _reconcileTimer: null,

    queueFile(kind) { return kind === 'woo' ? WOO_QUEUE_FILE : BSL_QUEUE_FILE; },
    progressFile(kind) { return kind === 'woo' ? WOO_PROGRESS_FILE : BSL_PROGRESS_FILE; },
    stopFile(kind) { return kind === 'woo' ? 'woo_stop_signal.json' : 'bsl_stop_signal.json'; },

    async readQueue(kind) {
      const d = await store.readJsonRaw(this.queueFile(kind));
      if (isPlainObject(d) && Array.isArray(d.entries)) return { entries: d.entries };
      return { entries: [] };
    },

    async writeQueue(kind, queue) {
      await store.writeJson(this.queueFile(kind), { entries: queue.entries });
    },

    async updateQueueRow(kind, queueId, patchFn) {
      return store.withLock(this.queueFile(kind), async () => {
        const q = await this.readQueue(kind);
        const idx = q.entries.findIndex((e) => isPlainObject(e) && String(e.id) === String(queueId));
        if (idx < 0) return null;
        q.entries[idx] = patchFn(q.entries[idx]);
        await this.writeQueue(kind, q);
        return q.entries[idx];
      });
    },

    async readProgress(kind) {
      const d = await store.readJsonRaw(this.progressFile(kind));
      return isPlainObject(d) ? d : {};
    },

    async writeProgress(kind, data) {
      await store.writeJson(this.progressFile(kind), data);
    },

    async stopRequested(kind, queueId = '') {
      const d = await store.readJsonRaw(this.stopFile(kind));
      if (!isPlainObject(d)) return false;
      const at = parseInt(d.time ?? d.ts ?? 0, 10) || 0;
      if (nowSec() - at > WOO_STOP_HOLD_SEC) return false;
      const qid = String(d.queue_id ?? '').trim();
      if (queueId && qid !== '' && qid !== String(queueId)) return false;
      return true;
    },

    async requestStop(kind, queueId = '', msg = '') {
      await store.writeJson(this.stopFile(kind), { stop: true, time: nowSec(), queue_id: String(queueId ?? '') });
      const prev = await this.readProgress(kind);
      const locked = await store.withLock(this.queueFile(kind), async () => {
        const q = await this.readQueue(kind);
        const stopQid = String(queueId || prev.queue_id || '');
        let changed = false;
        for (const e of q.entries) {
          if (!isPlainObject(e)) continue;
          const st = String(e.status ?? '');
          if (st === 'running' && (stopQid === '' || String(e.id) === stopQid)) {
            e.status = 'paused'; e.paused_by = 'user'; e.stopped_by_user = true; e.paused_at = nowSec();
            e.sent = prev.sent ?? e.sent ?? 0; e.updated = prev.updated ?? e.updated ?? 0;
            e.skipped = prev.skipped ?? e.skipped ?? 0; e.failed = prev.failed ?? e.failed ?? 0;
            e.current = prev.current ?? e.current ?? 0;
            changed = true;
          } else if (st === 'waiting' || st === 'paused') {
            e.status = 'paused'; e.paused_by = 'user'; e.stopped_by_user = true; e.paused_at = nowSec();
            changed = true;
          }
        }
        if (changed) await this.writeQueue(kind, q);
        return changed;
      });
      void locked;
      const log = [...(Array.isArray(prev.recent_log) ? prev.recent_log : []), msg || '❌ ارسال توسط کاربر متوقف شد'];
      await this.writeProgress(kind, {
        ...prev, running: false, done: true, cancelled: true, stopped: true, partial: true,
        resumable: true, last_title: '', recent_log: log.slice(-200),
        total_log_count: log.length, last_progress_ts: nowSec(),
      });
      return { ok: true };
    },

    async clearStop(kind) {
      try { await store.writeJson(this.stopFile(kind), { stop: false, time: 0 }); } catch { /* ignore */ }
    },

    profileRunningSync(kind, profileKey) {
      // sync check used only for log lines; authoritative checks are async below
      return false;
    },

    async profileRunning(kind, profileKey) {
      const q = await this.readQueue(kind);
      return q.entries.some((e) => isPlainObject(e)
        && String(e.profile_key ?? '') === String(profileKey)
        && ['running', 'waiting'].includes(String(e.status ?? '')));
    },

    // ---------------------------------------------------------- enqueue

    /** Port of manualSyncEnqueueSends() core (serial fanout form). */
    async enqueueSends(profileKey, profile, cn, enqueueOpts = {}) {
      const out = { log: [], woo: false, bsl: false, queue_ids: [] };
      const syncCfg = isPlainObject(profile?.syncConfig) ? profile.syncConfig : {};
      const target = ['woo', 'bsl', 'both', 'none'].includes(enqueueOpts.target ?? syncCfg.target)
        ? (enqueueOpts.target ?? syncCfg.target) : 'woo';
      if (target === 'none') { out.log.push('⏭ مقصد none'); return out; }
      const queueTrigger = String(enqueueOpts.trigger ?? 'manual_sync');
      const isPeriodic = queueTrigger === 'periodic_sync' || queueTrigger === 'periodic';
      const replaceWaiting = enqueueOpts.replace_waiting === undefined ? true : Boolean(enqueueOpts.replace_waiting);
      const allowParallel = Boolean(enqueueOpts.allow_parallel);
      const effectiveCn = { ...cn };
      if (target === 'bsl' && enqueueOpts.bsl_vendor_id) {
        effectiveCn.basalam = { ...(cn.basalam || {}), send_shop_ids: [parseInt(enqueueOpts.bsl_vendor_id, 10) || 0] };
      }

      let prepared = profileOrderedProducts(profile);
      prepared = prepared.filter((p) => String(p.key ?? '').trim() !== '' || String(p.title ?? '').trim() !== '');
      for (const p of prepared) p._profile_key = profileKey;
      const products = prepared;
      if (!products.length) {
        out.log.push('⚠️ محصولی روی دیسک نیست — صف ارسال خالی');
        return out;
      }
      let wooProducts = products;
      let bslProducts = products;
      if ((syncCfg.actionBasis ?? 'profile') === 'matrix') {
        const picked = await this.matrixActionItems(profileKey, profile, cn);
        if (!picked) {
          out.log.push('⚠️ مبنای جدول: نتیجهٔ مغایرت موجود نیست؛ ارسال امن متوقف شد');
          return out;
        }
        const byKey = new Map(products.map((p) => [String(p.key), p]));
        wooProducts = picked.woo.map((k) => byKey.get(k)).filter(Boolean);
        bslProducts = picked.bsl.map((k) => byKey.get(k)).filter(Boolean);
        out.log.push(`📊 مبنای جدول: WC ${wooProducts.length} · باسلام ${bslProducts.length} ردیف مغایر`);
      }
      out.log.push(`📦 ${products.length} محصول در پروفایل ذخیره‌شده`);

      let wooOn = (target === 'woo' || target === 'both');
      let bslOn = (target === 'bsl' || target === 'both');
      if (bslOn && Array.isArray(effectiveCn.basalam?.send_shop_ids) && effectiveCn.basalam.send_shop_ids.length === 0) {
        bslOn = false;
        out.log.push('⏭ باسلام: هیچ غرفه‌ای انتخاب نشده است');
      }
      const now = nowSec();
      const st = stamp();
      const sk = safeKey(profileKey);
      const origin = queueTrigger === 'cell_equalize' ? 'cell_equalize' : (isPeriodic ? 'periodic' : 'manual');

      // ---- Woo
      if (wooOn && wooProducts.length && (allowParallel || !(await this.profileRunning('woo', profileKey)))) {
        try {
          const sendList = wooProducts.map((p) => ({ ...p }));
          const qFileName = `woo_queue_${sk}_${st}.json`;
          await store.writeJson(qFileName, sendList);
          const wooSuffix = String(profile.titleSuffix ?? '').trim() || String(cn.woocommerce?.title_suffix ?? '').trim();
          let wooCatId = parseInt(profile.wooCategoryId ?? syncCfg.wooCategoryId ?? 0, 10) || 0;
          if (wooCatId <= 0) wooCatId = parseInt(cn.woocommerce?.default_category ?? 0, 10) || 0;
          const queueId = `woo_${sk}_${now}_${rand4()}`;
          await store.withLock(WOO_QUEUE_FILE, async () => {
            const q = await this.readQueue('woo');
            if (replaceWaiting) {
              for (const e of q.entries) {
                if (!isPlainObject(e) || String(e.profile_key ?? '') !== String(profileKey)) continue;
                if (['waiting', 'paused'].includes(String(e.status ?? ''))) {
                  e.status = 'done'; e.completion_kind = 'superseded';
                  e.completion_label = 'جایگزین‌شده با همگام‌سازی دستی جدید';
                  e.superseded_at = now; e.done_at = now;
                  delete e.error; delete e.fail_reason; delete e.resume_exhausted;
                }
              }
            }
            q.entries.push({
              id: queueId, status: 'waiting', products_file: qFileName, total: sendList.length,
              sent: 0, updated: 0, skipped: 0, failed: 0, current: 0, started_at: 0, done_at: 0,
              profile_key: profileKey, profile_name: String(profile.name ?? profileKey),
              only_changed: false, trigger: queueTrigger, origin,
              origin_trigger: queueTrigger === 'cell_equalize' ? 'manual' : (isPeriodic ? 'periodic' : 'manual'),
              auto_sync: isPeriodic,
              config: {
                title_suffix: wooSuffix, category_id: wooCatId, force_all: true,
                price_mode: enqueueOpts.price_mode ?? String(profile.priceMode ?? 'none'),
                price_val: enqueueOpts.price_val ?? (parseFloat(profile.priceVal ?? 0) || 0),
                round_price: enqueueOpts.round_price ?? String(profile.roundPrice ?? '0'),
              },
            });
            await this.writeQueue('woo', q);
          });
          out.woo = true; out.woo_id = queueId; out.queue_ids.push(queueId);
          out.woo_total = sendList.length;
          out.log.push(`🛒 ووکامرس: ${sendList.length} در صف`);
        } catch (err) {
          out.log.push(`⚠️ ووکامرس: ${cpSlice(err?.message || err, 120)}`);
        }
      }

      // ---- Basalam
      const fanoutShops = bslAllShops(effectiveCn).filter((s) => bslShopSelectedForSend(effectiveCn, parseInt(s.vendor_id ?? 0, 10) || 0));
      if (bslOn && bslProducts.length && fanoutShops.length && (allowParallel || !(await this.profileRunning('bsl', profileKey)))) {
        try {
          const sendList = bslProducts.map((p) => ({ ...p }));
          const qFileName = `bsl_queue_${sk}_${st}.json`;
          await store.writeJson(qFileName, sendList);
          const catId = parseInt(profile.bslCategoryId ?? syncCfg.bslCategoryId ?? 0, 10) || 0;
          const autoCat = Boolean(syncCfg.bslAutoCategory);
          const delayMs = parseInt(effectiveCn.basalam?.delay_ms ?? 400, 10) || 400;
          const retryDelayMs = parseInt(effectiveCn.basalam?.retry_delay_ms ?? 1500, 10) || 1500;
          const allFallbackCats = Array.isArray(profile.bslFallbackCatIds) ? profile.bslFallbackCatIds : [];
          const baseId = `bsl_${sk}_${now}_${rand4()}`;
          const created = [];
          const shopMode = String(effectiveCn.basalam?.shop_send_mode ?? 'serial');
          await store.withLock(BSL_QUEUE_FILE, async () => {
            const q = await this.readQueue('bsl');
            if (replaceWaiting) {
              for (const e of q.entries) {
                if (!isPlainObject(e) || String(e.profile_key ?? '') !== String(profileKey)) continue;
                if (['waiting', 'paused'].includes(String(e.status ?? ''))) {
                  e.status = 'done'; e.completion_kind = 'superseded';
                  e.completion_label = 'جایگزین‌شده با همگام‌سازی دستی جدید';
                  e.superseded_at = now; e.done_at = now;
                  delete e.error; delete e.fail_reason; delete e.resume_exhausted;
                }
              }
            }
            const cfgBase = {
              category_id: catId, auto_category: autoCat,
              title_suffix: String(profile.titleSuffix ?? ''),
              delay_ms: delayMs, retry_delay_ms: retryDelayMs,
              fallback_cat_ids: allFallbackCats, force_all: true,
              price_mode: enqueueOpts.price_mode ?? String(profile.priceMode ?? 'none'),
              price_val: enqueueOpts.price_val ?? (parseFloat(profile.priceVal ?? 0) || 0),
              round_price: enqueueOpts.round_price ?? String(profile.roundPrice ?? '0'),
            };
            const rowBase = {
              status: 'waiting', products_file: qFileName, total: sendList.length,
              sent: 0, updated: 0, skipped: 0, failed: 0, current: 0,
              started_at: 0, created_at: now, done_at: 0, paused_at: 0,
              only_changed: false, profile_key: profileKey,
              profile_name: String(profile.name ?? profileKey),
              trigger: queueTrigger, origin,
              origin_trigger: queueTrigger === 'cell_equalize' ? 'manual' : (isPeriodic ? 'periodic' : 'manual'),
              auto_sync: isPeriodic,
            };
            if (shopMode === 'parallel' && fanoutShops.length > 1 && !enqueueOpts.bsl_vendor_id) {
              const vids = fanoutShops.map((s) => parseInt(s.vendor_id ?? 0, 10) || 0);
              const names = fanoutShops.map((s) => String(s.shop_name ?? ''));
              created.push(baseId);
              q.entries.push({
                ...rowBase, id: baseId, shop_send_mode: 'parallel',
                parallel_shop_vids: vids,
                shop_name: `⚡ موازی (${fanoutShops.length} غرفه)`,
                explicit_shop_target: 0,
                config: { ...cfgBase, send_all_shops: 0, fanout: 0, shop_send_mode: 'parallel', parallel_shop_vids: vids, parallel_shop_names: names },
              });
            } else {
              fanoutShops.forEach((sh, i) => {
                const vid = parseInt(sh.vendor_id ?? 0, 10) || 0;
                const id = i === 0 ? baseId : `${baseId}_s${vid}`;
                created.push(id);
                q.entries.push({
                  ...rowBase, id,
                  shop_vendor_id: vid, shop_name: String(sh.shop_name ?? ''),
                  shop_is_default: Boolean(sh.is_default),
                  shop_send_mode: 'serial',
                  explicit_shop_target: enqueueOpts.bsl_vendor_id ? 1 : 0,
                  batch_id: baseId,
                  config: {
                    ...cfgBase, send_all_shops: 0, fanout: 1, shop_send_mode: 'serial',
                    shop_vendor_id: vid, shop_name: String(sh.shop_name ?? ''),
                  },
                });
              });
            }
            await this.writeQueue('bsl', q);
          });
          out.bsl = true; out.bsl_ids = created;
          out.queue_ids.push(...created);
          out.bsl_total = sendList.length;
          out.log.push(`⭐ باسلام: ${sendList.length} در صف`);
        } catch (err) {
          out.log.push(`⚠️ باسلام: ${cpSlice(err?.message || err, 120)}`);
        }
      }

      if (wooOn && await this.profileRunning('woo', profileKey) && !out.woo) {
        out.woo_existing = true;
        out.log.push('ℹ️ ارسال ووکامرس همین پروفایل هم‌اکنون در حال اجراست؛ صف تکراری ساخته نشد');
      }
      if (bslOn && await this.profileRunning('bsl', profileKey) && !out.bsl) {
        out.bsl_existing = true;
        out.log.push('ℹ️ ارسال باسلام همین پروفایل هم‌اکنون در حال اجراست؛ صف تکراری ساخته نشد');
      }
      if (!out.woo && !out.bsl && !out.woo_existing && !out.bsl_existing) {
        out.log.push(`ℹ️ مقصد فعالی برای صف ارسال نبود (target=${target})`);
      }
      return out;
    },

    /** Matrix-basis action keys (simplified syncMatrixActionKeys). */
    async matrixActionItems(profileKey, profile, cn) {
      const result = await matrixResultLoad(store);
      if (!isPlainObject(result) || !Array.isArray(result.rows) || !result.rows.length) return null;
      const profiles = await store.loadProfiles();
      const suffixes = matrixCollectSuffixes(profiles);
      const byBare = new Map();
      for (const r of result.rows) if (isPlainObject(r)) byBare.set(String(r.bare ?? ''), r);
      const wooKeys = [];
      const bslKeys = [];
      for (const p of profileOrderedProducts(profile)) {
        const bare = matrixBareTitle(String(p.title ?? ''), suffixes);
        const row = byBare.get(reconNormTitle(bare));
        if (!row || String(row.profile_key ?? '') !== String(profileKey)) continue;
        const flags = Array.isArray(row.flags) ? row.flags : [];
        const bad = flags.includes('price_mismatch') || flags.includes('missing_woo') || flags.includes('missing_bsl');
        if (!bad) continue;
        if (flags.includes('price_mismatch') || flags.includes('missing_woo')) wooKeys.push(String(p.key));
        if (flags.includes('price_mismatch') || flags.includes('missing_bsl')) bslKeys.push(String(p.key));
      }
      return { woo: wooKeys, bsl: bslKeys };
    },

    async loadQueueProducts(kind, row) {
      const candidates = [];
      const pf = String(row?.products_file ?? '').trim();
      if (pf !== '') candidates.push(basename(pf));
      candidates.push(`${kind}_queue_products_${row?.id ?? ''}.json`);
      candidates.push(kind === 'woo' ? WOO_PRODUCTS_FILE : BSL_PRODUCTS_FILE);
      for (const name of candidates) {
        if (!name || name === '.json') continue;
        const d = await store.readJsonRaw(name);
        if (Array.isArray(d) && d.length) return d;
      }
      return [];
    },

    async claimRow(kind, requestedId) {
      return store.withLock(this.queueFile(kind), async () => {
        const q = await this.readQueue(kind);
        let idx = -1;
        const wanted = String(requestedId ?? '').trim();
        if (wanted !== '') {
          idx = q.entries.findIndex((e) => isPlainObject(e) && String(e.id) === wanted
            && ['running', 'waiting', 'paused'].includes(String(e.status ?? '')));
        }
        if (idx < 0) idx = q.entries.findIndex((e) => isPlainObject(e) && String(e.status ?? '') === 'running');
        if (idx < 0) idx = q.entries.findIndex((e) => isPlainObject(e) && String(e.status ?? '') === 'waiting');
        if (idx < 0) return null;
        let changed = false;
        q.entries.forEach((e, i) => {
          if (i !== idx && isPlainObject(e) && String(e.status ?? '') === 'running') {
            e.status = 'waiting'; e.resume_requested_at = 0; changed = true;
          }
        });
        const row = q.entries[idx];
        if (String(row.status ?? '') !== 'running') { row.status = 'running'; row.started_at = nowSec(); changed = true; }
        if (changed) await this.writeQueue(kind, q);
        return { ...row };
      });
    },

    // ---------------------------------------------------------- woo runner

    async runWooQueue(requestedId = '') {
      if (this._wooRunning) return { ok: false, skipped: true, error: 'woo_backend already running' };
      await this.clearStop('woo');
      this._wooRunning = true;
      const startedAt = nowSec();
      const sentList = []; const updatedList = []; const skippedList = []; const failedList = [];
      const log = [];
      try {
        const cn = await store.loadConnections();
        const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
        const attempts = wooSyncAttemptOrder(w);
        const apiOk = Boolean(w.store_url && w.consumer_key && w.consumer_secret);
        if (attempts.includes('api') && !apiOk && !attempts.includes('direct')) {
          await this.writeProgress('woo', {
            running: false, done: true, sent: 0, updated: 0, skipped: 0, failed: 0, total: 0, current: 0,
            started_at: startedAt, recent_log: ['❌ تنظیمات ووکامرس ناقص (برای API: آدرس+کلید)'],
            total_log_count: 1, sent_details: [], updated_details: [], skipped_details: [], failed_details: [], last_progress_ts: nowSec(),
          });
          return { ok: false, error: 'تنظیمات ووکامرس ناقص است' };
        }

        const row0 = await this.claimRow('woo', requestedId);
        if (!row0) {
          await this.writeProgress('woo', {
            running: false, done: true, sent: 0, updated: 0, skipped: 0, failed: 0, total: 0, current: 0,
            started_at: startedAt, recent_log: ['ℹ️ صفِ ووکامرس خالی است'], total_log_count: 1,
            sent_details: [], updated_details: [], skipped_details: [], failed_details: [], last_progress_ts: nowSec(),
          });
          return { ok: true, started: false, msg: 'صف خالی است' };
        }
        const queueId = String(row0.id);
        const profiles = await store.loadProfiles();
        const profile = isPlainObject(profiles[row0.profile_key]) ? profiles[row0.profile_key] : {};
        const cfg = isPlainObject(row0.config) ? row0.config : {};
        const profileOv = s4ApplyQueuePriceOverrides(profile, cfg);
        const wooCfg = destPriceCfg(cn, 'woocommerce');
        const suffix = String(cfg.title_suffix ?? profileOv.titleSuffix ?? '').trim();
        const catId = parseInt(cfg.category_id ?? 0, 10) || 0;
        const forceAll = Boolean(cfg.force_all);
        const onlyChanged = Boolean(row0.only_changed) && !forceAll;
        const contentSync = Boolean(cn.content_sync ?? true);
        const products = await this.loadQueueProducts('woo', row0);
        const total = products.length || parseInt(row0.total ?? 0, 10) || 0;
        if (row0.total === 0 && total > 0) {
          await this.updateQueueRow('woo', queueId, (e) => { e.total = total; return e; });
        }
        const startIdx = Math.max(0, parseInt(row0.current ?? 0, 10) || 0);
        let sent = parseInt(row0.sent ?? 0, 10) || 0;
        let updated = parseInt(row0.updated ?? 0, 10) || 0;
        let skipped = parseInt(row0.skipped ?? 0, 10) || 0;
        let failed = parseInt(row0.failed ?? 0, 10) || 0;
        log.push(startIdx > 0 ? `✅ [woo_backend] ادامه از #${startIdx} — ${total} محصول` : `✅ [woo_backend] شروع — ${total} محصول`);

        const flush = async (idx, lastTitle) => {
          const cur = Math.max(idx, startIdx);
          await this.writeProgress('woo', {
            running: true, done: false, queue_id: queueId,
            sent, updated, skipped, failed, total, current: cur, last_title: lastTitle,
            started_at: startedAt, last_progress_ts: nowSec(),
            recent_log: log.slice(-200), total_log_count: log.length,
            sent_details: sentList, updated_details: updatedList,
            skipped_details: skippedList, failed_details: failedList,
            checkpoint: { queue_id: queueId, current: cur, total, sent, updated, skipped, failed, started_at: startedAt },
          });
          await this.updateQueueRow('woo', queueId, (e) => {
            e.current = Math.max(parseInt(e.current ?? 0, 10) || 0, cur);
            e.sent = sent; e.updated = updated; e.skipped = skipped; e.failed = failed;
            if (sentList.length) e.sent_details = sentList;
            if (updatedList.length) e.updated_details = updatedList;
            if (skippedList.length) e.skipped_details = skippedList;
            if (failedList.length) e.failed_details = failedList;
            return e;
          });
        };

        await flush(startIdx, '');
        let stopped = false;
        for (let i = startIdx; i < products.length; i++) {
          if (await this.stopRequested('woo', queueId)) { stopped = true; break; }
          const item = products[i];
          if (!isPlainObject(item)) { skipped++; skippedList.push({ title: '', reason: 'ردیف نامعتبر' }); continue; }
          const key = String(item.key ?? '');
          let title = String(item.title ?? '').trim();
          if (suffix !== '' && title !== '' && !title.includes(suffix)) title = `${title} ${suffix}`;
          const profP = profileFinalPrice(profileOv, String(item.price ?? ''));
          const destCfg = { mode: wooCfg.mode, val: wooCfg.val, round: wooCfg.round };
          // queue config price overrides already applied to profileOv; dest adjust:
          let price = profP > 0 ? destAdjustPrice(profP, { mode: String(cfg.price_mode ?? wooCfg.mode), val: parseFloat(cfg.price_val ?? wooCfg.val ?? 0) || 0, round: parseInt(cfg.round_price ?? wooCfg.round ?? 0, 10) || 0 }) : 0;
          if (price <= 0 && profP > 0) price = profP;
          if (title === '' || price <= 0) {
            skipped++; skippedList.push({ title, reason: price <= 0 ? 'قیمت صفر' : 'عنوان خالی' });
            if (i % 5 === 0) await flush(i + 1, title);
            continue;
          }
          if (onlyChanged) {
            const hash = productHashComputeWoo({ id: '', name: title, price: String(price), stock_quantity: String(item.stock ?? ''), status: String(w.default_status ?? 'draft') });
            const cache = await productHashRead(store);
            if (cache.woo?.[key] === hash) {
              skipped++; skippedList.push({ title, reason: 'بدون تغییر' });
              continue;
            }
          }
          try {
            const existing = apiOk ? await wooFindExistingSmart(store, w, title, suffix, key) : null;
            const stock = effectiveStock(item, parseInt(w.stock_quantity ?? 10, 10) || 10);
            let payload = wooBuildPayload(
              { ...item, title },
              {
                price, status: String(w.default_status ?? 'draft'),
                manage_stock: Boolean(w.manage_stock), stock,
                category_id: catId, content: contentSync,
              },
            );
            if (existing && existing.id) {
              payload = { regular_price: String(price), stock_quantity: stock };
              if (contentSync) {
                if (item.long_desc) payload.description = String(item.long_desc);
                if (item.short_desc) payload.short_description = String(item.short_desc);
              }
            }
            let r = await wooUpsertWithMode(store, w, payload, existing, key);
            if (!r.ok && /image/i.test(String(r.error ?? '')) && payload.images) {
              delete payload.images;
              r = await wooUpsertWithMode(store, w, payload, existing, key);
            }
            if (r.ok) {
              const rid = parseInt(r.body?.id ?? existing?.id ?? 0, 10) || null;
              if (!(existing && existing.id)) { sent++; sentList.push({ title, id: rid }); }
              else { updated++; updatedList.push({ title, id: rid }); }
              if (onlyChanged) {
                const cache = await productHashRead(store);
                cache.woo[key] = productHashComputeWoo({ id: rid ?? '', name: title, price: String(price), stock_quantity: String(stock), status: String(w.default_status ?? 'draft') });
                await productHashWrite(store, cache);
              }
            } else {
              failed++; failedList.push({ title, error: String(r.error ?? `HTTP ${r.code ?? ''}`) });
            }
          } catch (err) {
            failed++; failedList.push({ title, error: String(err?.message || err) });
          }
          if ((i + 1) % 5 === 0 || i === products.length - 1) await flush(i + 1, title);
        }

        const doneAt = nowSec();
        await this.updateQueueRow('woo', queueId, (e) => {
          e.status = stopped ? 'paused' : 'done';
          e.current = stopped ? e.current : total;
          e.sent = sent; e.updated = updated; e.skipped = skipped; e.failed = failed;
          if (stopped) { e.paused_at = doneAt; e.paused_by = 'user'; e.stopped_by_user = true; }
          else { e.done_at = doneAt; e.completion_kind = 'finished'; }
          return e;
        });
        await this.writeProgress('woo', {
          running: false, done: !stopped, stopped, partial: stopped, resumable: stopped,
          queue_id: queueId, sent, updated, skipped, failed, total,
          current: stopped ? Math.max(startIdx, sent + updated + skipped + failed) : total,
          started_at: startedAt, last_progress_ts: doneAt,
          recent_log: [...log, stopped ? '⏹ ارسال متوقف شد — می‌توانید ادامه دهید' : `✅ ارسال تمام شد: ${sent} جدید · ${updated} بروز · ${skipped} ردشده · ${failed} خطا`],
          total_log_count: log.length + 1,
          sent_details: sentList, updated_details: updatedList, skipped_details: skippedList, failed_details: failedList,
        });
        const result = { ok: !stopped && failed === 0, queue_id: queueId, sent, updated, skipped, failed, total, stopped };
        if (!stopped) {
          // chain next waiting row
          const q = await this.readQueue('woo');
          if (q.entries.some((e) => isPlainObject(e) && String(e.status ?? '') === 'waiting')) {
            this._wooRunning = false;
            return this.runWooQueue('');
          }
        }
        return result;
      } catch (err) {
        await this.writeProgress('woo', {
          running: false, done: true, sent: 0, updated: 0, skipped: 0, failed: 0, total: 0, current: 0,
          started_at: startedAt, recent_log: [`❌ خطای موتور ووکامرس: ${String(err?.message || err)}`],
          total_log_count: 1, sent_details: [], updated_details: [], skipped_details: [], failed_details: [], last_progress_ts: nowSec(),
        }).catch(() => {});
        return { ok: false, error: String(err?.message || err) };
      } finally {
        this._wooRunning = false;
      }
    },

    startWooQueue(queueId = '') {
      if (this._wooRunning) return Promise.resolve({ ok: true, msg: 'در حال اجرا', already_running: true });
      const p = this.runWooQueue(queueId);
      p.catch(() => {});
      return Promise.resolve({ ok: true, msg: 'woo_backend started' });
    },

    // ---------------------------------------------------------- bsl runner

    async runBslQueue(requestedId = '') {
      if (this._bslRunning) return { ok: false, skipped: true, error: 'bsl_backend already running' };
      await this.clearStop('bsl');
      this._bslRunning = true;
      const startedAt = nowSec();
      const sentList = []; const updatedList = []; const skippedList = []; const failedList = [];
      const log = [];
      try {
        const cn = await store.loadConnections();
        const row0 = await this.claimRow('bsl', requestedId);
        if (!row0) {
          await this.writeProgress('bsl', {
            running: false, done: true, sent: 0, updated: 0, skipped: 0, failed: 0, total: 0, current: 0,
            started_at: startedAt, recent_log: ['ℹ️ صفِ باسلام خالی است'], total_log_count: 1,
            sent_details: [], updated_details: [], skipped_details: [], failed_details: [], last_progress_ts: nowSec(),
          });
          return { ok: true, started: false, msg: 'صف خالی است' };
        }
        const queueId = String(row0.id);
        const cfg = isPlainObject(row0.config) ? row0.config : {};
        const profiles = await store.loadProfiles();
        const baseProfile = isPlainObject(profiles[row0.profile_key]) ? profiles[row0.profile_key] : {};
        const profileOv = s4ApplyQueuePriceOverrides(baseProfile, cfg);
        const shopsAll = bslAllShops(cn);
        let shops = [];
        if (Array.isArray(row0.parallel_shop_vids) && row0.parallel_shop_vids.length) {
          shops = shopsAll.filter((s) => row0.parallel_shop_vids.includes(parseInt(s.vendor_id ?? 0, 10) || 0));
        } else if (row0.shop_vendor_id) {
          shops = shopsAll.filter((s) => (parseInt(s.vendor_id ?? 0, 10) || 0) === (parseInt(row0.shop_vendor_id, 10) || 0));
        } else if (cn.basalam?.send_all_shops) {
          shops = shopsAll;
        } else {
          shops = shopsAll.filter((s) => Boolean(s.is_default));
          if (!shops.length) shops = shopsAll.slice(0, 1);
        }
        if (!shops.length || !String(shops[0].token ?? '').trim()) {
          await this.updateQueueRow('bsl', queueId, (e) => {
            e.status = 'done'; e.done_at = nowSec(); e.error = 'توکن/غرفهٔ باسلام تنظیم نیست'; return e;
          });
          await this.writeProgress('bsl', {
            running: false, done: true, sent: 0, updated: 0, skipped: 0, failed: 0, total: 0, current: 0,
            started_at: startedAt, recent_log: ['❌ توکن یا شناسهٔ غرفهٔ باسلام تنظیم نیست'], total_log_count: 1,
            sent_details: [], updated_details: [], skipped_details: [], failed_details: [], last_progress_ts: nowSec(),
          });
          return { ok: false, error: 'توکن/غرفهٔ باسلام تنظیم نیست' };
        }
        const products = await this.loadQueueProducts('bsl', row0);
        const total = products.length || parseInt(row0.total ?? 0, 10) || 0;
        if (row0.total === 0 && total > 0) {
          await this.updateQueueRow('bsl', queueId, (e) => { e.total = total; return e; });
        }
        const delayMs = Math.max(0, parseInt(cfg.delay_ms ?? cn.basalam?.delay_ms ?? 500, 10) || 0);
        const retryDelayMs = Math.max(0, parseInt(cfg.retry_delay_ms ?? cn.basalam?.retry_delay_ms ?? 1000, 10) || 0);
        const forceAll = Boolean(cfg.force_all);
        const onlyChanged = Boolean(row0.only_changed) && !forceAll;
        const startIdx = Math.max(0, parseInt(row0.current ?? 0, 10) || 0);
        let sent = parseInt(row0.sent ?? 0, 10) || 0;
        let updated = parseInt(row0.updated ?? 0, 10) || 0;
        let skipped = parseInt(row0.skipped ?? 0, 10) || 0;
        let failed = parseInt(row0.failed ?? 0, 10) || 0;
        log.push(startIdx > 0 ? `✅ [bsl_backend] ادامه از #${startIdx} — ${total} محصول` : `✅ [bsl_backend] شروع — ${total} محصول · ${shops.length} غرفه`);

        const flush = async (idx, lastTitle) => {
          const cur = Math.max(idx, startIdx);
          await this.writeProgress('bsl', {
            running: true, done: false, queue_id: queueId,
            sent, updated, skipped, failed, total, current: cur, last_title: lastTitle,
            started_at: startedAt, last_progress_ts: nowSec(),
            recent_log: log.slice(-200), total_log_count: log.length,
            sent_details: sentList, updated_details: updatedList,
            skipped_details: skippedList, failed_details: failedList,
            checkpoint: { queue_id: queueId, current: cur, total, sent, updated, skipped, failed, started_at: startedAt },
          });
          await this.updateQueueRow('bsl', queueId, (e) => {
            e.current = Math.max(parseInt(e.current ?? 0, 10) || 0, cur);
            e.sent = sent; e.updated = updated; e.skipped = skipped; e.failed = failed;
            if (sentList.length) e.sent_details = sentList;
            if (updatedList.length) e.updated_details = updatedList;
            if (skippedList.length) e.skipped_details = skippedList;
            if (failedList.length) e.failed_details = failedList;
            return e;
          });
        };

        await flush(startIdx, '');
        let stopped = false;
        for (let i = startIdx; i < products.length; i++) {
          if (await this.stopRequested('bsl', queueId)) { stopped = true; break; }
          const item = products[i];
          if (!isPlainObject(item)) { skipped++; continue; }
          const key = String(item.key ?? '');
          const title = String(item.title ?? '').trim();
          if (title === '') { skipped++; skippedList.push({ title, reason: 'عنوان خالی' }); continue; }
          let itemFailed = false;
          let itemSkippedAll = true;
          for (const shop of shops) {
            if (await this.stopRequested('bsl', queueId)) { stopped = true; break; }
            const vid = parseInt(shop.vendor_id ?? 0, 10) || 0;
            try {
              if (onlyChanged) {
                const cache = await readProductHash(store);
                const h = productHashComputeBsl({ title, price: String(item.price ?? ''), stock: String(item.stock ?? '') });
                if (cache.bsl?.[`v${vid}:${key}`] === h) continue;
              }
              let r = await bslUpsertToShop(store, cn, shop, { ...item, key }, {
                profile: profileOv,
                category_id: parseInt(cfg.category_id ?? 0, 10) || undefined,
                stock: parseInt(cn.basalam?.stock ?? 10, 10) || 10,
                stopCheck: () => this.stopRequested('bsl', queueId),
              });
              if (!r.ok && retryDelayMs >= 0 && r.error !== 'stopped') {
                await sleep(Math.min(retryDelayMs, 5000));
                r = await bslUpsertToShop(store, cn, shop, { ...item, key }, {
                  profile: profileOv,
                  category_id: parseInt(cfg.category_id ?? 0, 10) || undefined,
                  stock: parseInt(cn.basalam?.stock ?? 10, 10) || 10,
                  stopCheck: () => this.stopRequested('bsl', queueId),
                });
              }
              if (r.ok) {
                itemSkippedAll = false;
                if (onlyChanged) {
                  const cache = await readProductHash(store);
                  cache.bsl[`v${vid}:${key}`] = productHashComputeBsl({ id: r.id ?? '', title, price: String(item.price ?? ''), stock: String(item.stock ?? '') });
                  await writeProductHash(store, cache);
                }
                if (r.created) sentList.push({ title, id: r.id ?? null, shop_name: shop.shop_name ?? '' });
                else updatedList.push({ title, id: r.id ?? null, shop_name: shop.shop_name ?? '' });
              } else if (r.error === 'stopped') {
                stopped = true; itemFailed = false;
              } else {
                itemFailed = true; itemSkippedAll = false;
                failedList.push({ title, shop_name: String(shop.shop_name ?? ''), error: String(r.error ?? '') });
              }
            } catch (err) {
              itemFailed = true; itemSkippedAll = false;
              failedList.push({ title, shop_name: String(shop.shop_name ?? ''), error: String(err?.message || err) });
            }
            if (!stopped && delayMs > 0) await sleep(Math.min(delayMs, 10000));
          }
          if (stopped) break;
          const createdHere = sentList.filter((x) => x.title === title).length;
          void createdHere;
          if (itemSkippedAll) { skipped++; skippedList.push({ title, reason: 'بدون تغییر' }); }
          else if (itemFailed && !sentList.some((x) => x.title === title) && !updatedList.some((x) => x.title === title)) failed++;
          // count sent/updated net by list growth is complex with resumes; recompute from row deltas below
          if ((i + 1) % 5 === 0 || i === products.length - 1) await flush(i + 1, title);
        }
        // Recompute counters from lists when starting fresh (resume keeps row counters + new entries appended this run)
        sent = (parseInt(row0.sent ?? 0, 10) || 0) + sentList.length;
        updated = (parseInt(row0.updated ?? 0, 10) || 0) + updatedList.length;
        // failed counted inline (failedList may contain multi-shop entries); keep `failed` var but sync:
        // (failed already incremented per-item; skipped likewise)
        const doneAt = nowSec();
        await this.updateQueueRow('bsl', queueId, (e) => {
          e.status = stopped ? 'paused' : 'done';
          e.sent = sent; e.updated = updated; e.skipped = skipped; e.failed = failed;
          e.current = Math.max(parseInt(e.current ?? 0, 10) || 0, stopped ? (parseInt(e.current ?? 0, 10) || 0) : total);
          if (stopped) { e.paused_at = doneAt; e.paused_by = 'user'; e.stopped_by_user = true; }
          else { e.done_at = doneAt; e.completion_kind = 'finished'; }
          return e;
        });
        await this.writeProgress('bsl', {
          running: false, done: !stopped, stopped, partial: stopped, resumable: stopped,
          queue_id: queueId, sent, updated, skipped, failed, total,
          current: stopped ? Math.max(startIdx, sent + updated + skipped + failed) : total,
          started_at: startedAt, last_progress_ts: doneAt,
          recent_log: [...log, stopped ? '⏹ ارسال متوقف شد — می‌توانید ادامه دهید' : `✅ ارسال تمام شد: ${sent} جدید · ${updated} بروز · ${skipped} ردشده · ${failed} خطا`],
          total_log_count: log.length + 1,
          sent_details: sentList, updated_details: updatedList, skipped_details: skippedList, failed_details: failedList,
        });
        const result = { ok: !stopped && failed === 0, queue_id: queueId, sent, updated, skipped, failed, total, stopped };
        if (!stopped) {
          const q = await this.readQueue('bsl');
          const batchNext = queueId.includes('_')
            ? q.entries.some((e) => isPlainObject(e) && String(e.status ?? '') === 'waiting')
            : q.entries.some((e) => isPlainObject(e) && String(e.status ?? '') === 'waiting');
          if (batchNext) {
            this._bslRunning = false;
            return this.runBslQueue('');
          }
        }
        return result;
      } catch (err) {
        await this.writeProgress('bsl', {
          running: false, done: true, sent: 0, updated: 0, skipped: 0, failed: 0, total: 0, current: 0,
          started_at: startedAt, recent_log: [`❌ خطای موتور باسلام: ${String(err?.message || err)}`],
          total_log_count: 1, sent_details: [], updated_details: [], skipped_details: [], failed_details: [], last_progress_ts: nowSec(),
        }).catch(() => {});
        return { ok: false, error: String(err?.message || err) };
      } finally {
        this._bslRunning = false;
      }
    },

    startBslQueue(queueId = '') {
      if (this._bslRunning) return Promise.resolve({ ok: true, msg: 'در حال اجرا', already_running: true });
      const p = this.runBslQueue(queueId);
      p.catch(() => {});
      return Promise.resolve({ ok: true, msg: 'bsl_backend started' });
    },

    // ---------------------------------------------------------- send one (bsl)

    async bslSendOne(profileKey, itemKey) {
      const cn = await store.loadConnections();
      const profiles = await store.loadProfiles();
      const profile = profiles[profileKey];
      if (!isPlainObject(profile)) return { ok: false, error: 'پروفایل یافت نشد' };
      const item = profileOrderedProducts(profile).find((p) => String(p.key) === String(itemKey));
      if (!item) return { ok: false, error: 'محصول یافت نشد' };
      const shops = bslAllShops(cn).filter((s) => bslShopSelectedForSend(cn, parseInt(s.vendor_id ?? 0, 10) || 0));
      if (!shops.length) return { ok: false, error: 'غرفهٔ باسلامی تنظیم نیست' };
      const results = [];
      for (const shop of shops) {
        const r = await bslUpsertToShop(store, cn, shop, item, { profile });
        results.push({ vendor_id: shop.vendor_id, ok: r.ok, id: r.id ?? null, error: r.error ?? '' });
      }
      return { ok: results.every((r) => r.ok), results };
    },

    // ---------------------------------------------------------- retire

    async retireRemoved(cn, items, target, mode, extracted, opts = {}) {
      const perTarget = opts.perTarget || null;
      const modeWoo = perTarget?.woo ? String(perTarget.woo) : mode;
      const modeBsl = perTarget?.bsl ? String(perTarget.bsl) : mode;
      const out = {
        mode, target, checked: 0, retired: 0, not_found: 0, failed: 0,
        items: [], dry_run: Boolean(opts.dryRun),
      };
      if (perTarget) { out.mode_woo = modeWoo; out.mode_bsl = modeBsl; }
      if (mode === 'off' || !items?.length) { out.skipped = 'غیرفعال'; return out; }
      if (target === 'none') { out.skipped = 'مقصد «هیچ‌کدام» است'; return out; }
      const guard = retireGuard(items.length, extracted, cn);
      out.guard = guard;
      if (!guard.allow) { out.skipped = guard.reason; return out; }

      const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
      const suffix = String(w.title_suffix ?? '').trim();
      const profiles = await store.loadProfiles();
      const suffixes = matrixCollectSuffixes(profiles);
      const matrix = await matrixResultLoad(store).catch(() => ({}));
      const rowsByBare = new Map();
      if (Array.isArray(matrix?.rows)) {
        for (const r of matrix.rows) if (isPlainObject(r)) rowsByBare.set(String(r.bare ?? ''), r);
      }
      const profileKey = String(opts.profileKey ?? '');

      const matrixMatch = (dest, title, vid = 0) => {
        const bare = matrixBareTitle(title, suffixes);
        const row = rowsByBare.get(reconNormTitle(bare));
        if (!row) return null;
        if (profileKey && String(row.profile_key ?? '') !== profileKey) return null;
        if (dest === 'woo') return isPlainObject(row.woo) ? { id: row.woo.id, match: 'profile_matrix' } : null;
        const cell = isPlainObject(row.shops) ? row.shops[vid] : null;
        return isPlainObject(cell) ? { id: cell.id, match: 'profile_matrix' } : null;
      };

      for (const it of items) {
        const title = String(it.title ?? '').trim();
        if (title === '') continue;
        const pKey = String(it.key ?? '');
        out.checked++;
        const row = { title: cpSlice(title, 60), reason: it.reason ?? '', key: pKey };

        if (target === 'woo' || target === 'both') {
          let ex = matrixMatch('woo', title);
          if (ex) row.woo_match = ex.match;
          if (!ex) {
            const { wooFindExisting } = await import('./woo.mjs');
            const t = suffix !== '' && !title.includes(suffix) ? `${title} ${suffix}` : title;
            ex = await wooFindExisting(store, w, t, suffix, pKey).catch(() => null)
              || await wooFindExisting(store, w, title, suffix, pKey).catch(() => null);
            if (ex) row.woo_match = 'profile_title';
          }
          if (!ex) { out.not_found++; row.woo = 'یافت نشد در مقصد برای پروفایل'; }
          else if (opts.dryRun) row.woo = `آماده: #${ex.id}`;
          else {
            const id = ex.id;
            let r;
            if (modeWoo === 'delete') r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'DELETE', `products/${id}?force=false`);
            else if (modeWoo === 'delete_force') r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'DELETE', `products/${id}?force=true`);
            else if (modeWoo === 'outofstock') r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'PUT', `products/${id}`, { stock_status: 'outofstock', stock_quantity: 0 });
            else r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'PUT', `products/${id}`, { status: 'draft' });
            if (r.ok) { out.retired++; row.woo = `انجام شد #${id}`; }
            else { out.failed++; row.woo = `خطا ${r.code ?? 0}`; }
          }
        }

        if (target === 'bsl' || target === 'both') {
          const shops = bslAllShops(cn);
          const defaultShop = shops.find((s) => s.is_default) || shops[0];
          const tk = String(defaultShop?.token ?? '').trim();
          const vid = parseInt(defaultShop?.vendor_id ?? 0, 10) || 0;
          if (tk === '' || vid <= 0) {
            row.bsl = 'اتصالِ باسلام تنظیم نیست (توکن/شناسهٔ غرفه)';
            out.no_conn = (out.no_conn ?? 0) + 1;
          } else {
            let ex = matrixMatch('bsl', title, vid);
            if (ex) row.bsl_match = ex.match;
            if (!ex) {
              ex = await bslFindExisting(store, cn, tk, vid, title, pKey).catch(() => null);
              if (ex) row.bsl_match = 'profile_title';
            }
            if (!ex) { out.not_found++; row.bsl = 'یافت نشد در مقصد برای پروفایل'; }
            else if (opts.dryRun) row.bsl = `آماده: #${ex.id}`;
            else {
              const id = parseInt(ex.id ?? 0, 10) || 0;
              let r;
              if (modeBsl === 'delete') r = await bslDeleteProduct(cn, tk, vid, id);
              else if (modeBsl === 'archive') r = await bslArchiveSmart(cn, tk, vid, id);
              else if (modeBsl === 'outofstock') r = await bslEditProduct(cn, tk, vid, id, { stock: 0, status: 3790 });
              else r = await bslSetProductStatus(cn, tk, vid, id, 3790);
              if (r.ok) { out.retired++; row.bsl = `انجام شد #${id}`; }
              else { out.failed++; row.bsl = `خطا ${r.code ?? 0}`; }
            }
          }
        }
        out.items.push(row);
      }
      return out;
    },

    async profileRetirePendingWrite(profileKey, items) {
      if (!profileKey) return;
      await store.withLock('profiles.json', async () => {
        const profiles = await store.loadProfiles();
        const prof = profiles[profileKey];
        if (!isPlainObject(prof)) return;
        if (items && items.length) prof._retire_pending = items;
        else delete prof._retire_pending;
        await store.saveProfilesGuarded(profiles, { allowDelete: true });
      });
    },

    async retireAfterExtract(cn, profile, exRes, target, syncCfg, profileKey = '') {
      const empty = { items: [], result: null, mode: 'off', target, skipped: '' };
      if (!exRes?.ok) { empty.skipped = 'extract_not_ok'; return empty; }
      if (exRes.partial || exRes.ran_out || exRes.resume_needed || exRes.cancelled
        || exRes.products_saved === false || String(exRes.guard ?? '').trim() !== '') {
        empty.skipped = 'extract_incomplete_or_guarded';
        return empty;
      }
      if (!['woo', 'bsl', 'both'].includes(target)) { empty.skipped = 'target_none'; return empty; }
      const removed = Array.isArray(exRes.removed_items) ? exRes.removed_items : [];
      const oos = collectOosRetireItems(profile);
      const pending = Array.isArray(profile?._retire_pending) ? profile._retire_pending : [];
      let items = mergeRetireItems(mergeRetireItems(removed, oos), pending);
      if (!items.length) { empty.skipped = 'no_items'; return empty; }

      if ((syncCfg?.actionBasis ?? 'profile') === 'matrix') {
        const mx = await matrixResultLoad(store);
        if (!mx || !Array.isArray(mx.rows) || !mx.rows.length) { empty.skipped = 'matrix_result_missing'; return empty; }
        const profiles = await store.loadProfiles();
        const suffixes = matrixCollectSuffixes(profiles);
        const byBare = new Map(mx.rows.map((r) => [String(r.bare ?? ''), r]));
        const shops = bslAllShops(cn);
        const safe = [];
        for (const it of items) {
          const bare = reconNormTitle(matrixBareTitle(String(it.title ?? ''), suffixes));
          const row = byBare.get(bare);
          let found = false;
          if (row) {
            if ((target === 'woo' || target === 'both') && isPlainObject(row.woo)) found = true;
            if (!found && (target === 'bsl' || target === 'both')) {
              found = shops.some((sh) => {
                const vid = parseInt(sh.vendor_id ?? 0, 10) || 0;
                return vid > 0 && isPlainObject(row.shops?.[vid]);
              });
            }
          }
          if (found) safe.push(it);
        }
        items = safe;
        if (!items.length) { empty.skipped = 'no_matrix_destination_discrepancy'; return empty; }
      }

      let mode = String(cn?.retire_mode ?? 'off');
      const auW = Boolean(syncCfg?.wooAddUpdate);
      const auB = Boolean(syncCfg?.bslAddUpdate);
      const auT = [];
      if (auW && (target === 'woo' || target === 'both')) auT.push('woo');
      if (auB && (target === 'bsl' || target === 'both')) auT.push('bsl');
      if (!auT.length) {
        if (target === 'woo' || target === 'both') auT.push('woo');
        if (target === 'bsl' || target === 'both') auT.push('bsl');
      }
      const retTarget = auT.length === 2 ? 'both' : auT[0];
      const per = { woo: retireAddUpdateAction(cn, 'woo'), bsl: retireAddUpdateAction(cn, 'bsl') };
      if (mode === 'off') mode = 'delete';
      const name = String(profile?.name ?? profileKey);
      const pk = profileKey || String(profile?.key ?? '');
      const rt = await this.retireRemoved(cn, items, retTarget, mode, parseInt(exRes.extracted ?? 0, 10) || 0, {
        perTarget: per, profileKey: pk, profileName: name,
      });
      const keepPending = (parseInt(rt.failed ?? 0, 10) || 0) > 0
        || (parseInt(rt.no_conn ?? 0, 10) || 0) > 0 || Boolean(rt.skipped);
      await this.profileRetirePendingWrite(pk, keepPending ? items : []);
      try {
        if (this.notifier?.notifRetire) {
          rt.woo_action = per.woo; rt.bsl_action = per.bsl;
          rt.mode_woo = per.woo; rt.mode_bsl = per.bsl;
          await this.notifier.notifRetire(cn, rt, name);
        }
      } catch { /* ignore */ }
      const queueRep = { bsl: false, woo: false };
      try {
        if ((parseInt(rt.retired ?? 0, 10) || 0) > 0) {
          const logRow = {
            at: nowSec(), profile_key: pk, profile_name: name, target: retTarget,
            mode, retired: rt.retired, not_found: rt.not_found, failed: rt.failed,
            items: rt.items,
          };
          const existing = await store.readJsonRaw(RETIRE_LOG_FILE);
          const arr = Array.isArray(existing) ? existing : [];
          arr.push(logRow);
          await store.writeJson(RETIRE_LOG_FILE, arr.slice(-200));
          queueRep.reported = true;
        }
      } catch { /* ignore */ }
      return {
        items, result: rt, mode, target: retTarget,
        skipped: String(rt.skipped ?? ''),
        oos_merged: oos.length, removed_src: removed.length,
        pending_retry: keepPending ? items.length : 0,
        woo_action: per.woo, bsl_action: per.bsl,
        queue_report: queueRep,
      };
    },

    /** Extract-completion hook: retire + periodic enqueue. */
    async afterExtract(result, profileIn) {
      try {
        const profileKey = String(result?.profile_key ?? '');
        if (!profileKey) return;
        const profiles = await store.loadProfiles();
        const profile = isPlainObject(profiles[profileKey]) ? profiles[profileKey] : profileIn;
        if (!isPlainObject(profile)) return;
        const cn = await store.loadConnections();
        const syncCfg = isPlainObject(profile.syncConfig) ? profile.syncConfig : {};
        await syncPipelineMark(store, profileKey, String(profile.name ?? profileKey), 'extracted', String(result.trigger ?? ''), {
          extracted: result.extracted ?? 0,
          removed: Array.isArray(result.removed_items) ? result.removed_items.length : 0,
        }).catch(() => {});
        const target = String(syncCfg.target ?? 'woo');
        if (['woo', 'bsl', 'both'].includes(target)) {
          await this.retireAfterExtract(cn, profile, result, target, syncCfg, profileKey).catch(() => null);
        }
        const isPeriodic = String(result.trigger ?? '') === 'periodic_sync'
          || String(result.origin_trigger ?? '') === 'periodic';
        if (isPeriodic && syncCfg.enabled && target !== 'none') {
          const enq = await this.enqueueSends(profileKey, profile, cn, { trigger: 'periodic_sync' });
          if (enq.woo) this.startWooQueue(enq.woo_id);
          if (enq.bsl) this.startBslQueue(enq.bsl_ids?.[0] || '');
          await syncPipelineMark(store, profileKey, String(profile.name ?? profileKey), 'send', 'periodic', {
            queue_ids: enq.queue_ids,
          }).catch(() => {});
        }
      } catch { /* hook must never break extraction */ }
    },

    // ---------------------------------------------------------- manual sync

    async manualSyncProgressRead() {
      const d = await store.readJsonRaw(MANUAL_SYNC_PROGRESS_FILE);
      return isPlainObject(d) ? d : {};
    },

    async manualSyncProgressWrite(patch) {
      const cur = await this.manualSyncProgressRead();
      const log = Array.isArray(cur.log) ? [...cur.log] : [];
      if (Array.isArray(patch.log_add)) {
        for (const l of patch.log_add) log.push({ t: nowSec(), m: String(l) });
        while (log.length > 120) log.shift();
      }
      const { log_add, ...rest } = patch;
      const merged = { ...cur, ...rest, log, ts: nowSec() };
      await store.writeJson(MANUAL_SYNC_PROGRESS_FILE, merged);
      return merged;
    },

    async manualSyncStopRequested() {
      const d = await store.readJsonRaw('manual_sync_stop.json');
      if (!isPlainObject(d)) return false;
      const at = parseInt(d.time ?? d.ts ?? 0, 10) || 0;
      return nowSec() - at <= 900;
    },

    async manualSyncStop() {
      await store.writeJson('manual_sync_stop.json', { stop: true, time: nowSec() });
      await this.requestStop('woo', '', '⏹ همگام‌سازی دستی متوقف شد');
      await this.requestStop('bsl', '', '⏹ همگام‌سازی دستی متوقف شد');
      await this.manualSyncProgressWrite({
        running: false, done: true, stopped: true, phase: 'stopped',
        log_add: ['⏹ توسط کاربر متوقف شد'],
      });
      return { ok: true, msg: 'متوقف شد' };
    },

    /** Full manual sync: extract (unless resume-ready) → enqueue → send → done. */
    async manualSync(profileKey, opts = {}) {
      const pk = String(profileKey ?? '').trim();
      if (!pk) return { ok: false, error: 'پروفایل مشخص نشده است' };
      if (this._manualRunning) {
        const cur = await this.manualSyncProgressRead();
        if (cur.running && String(cur.profile_key ?? '') === pk) {
          return { ok: true, already_running: true, msg: 'همگام‌سازی این پروفایل در حال اجراست', progress: cur };
        }
        return { ok: false, error: 'یک همگام‌سازی دستی دیگر در حال اجراست' };
      }
      const profiles = await store.loadProfiles();
      const profile = profiles[pk];
      if (!isPlainObject(profile)) return { ok: false, error: 'پروفایل یافت نشد' };
      const cn = await store.loadConnections();
      this._manualRunning = true;
      const startedAt = nowSec();
      const stopCheck = () => this.manualSyncStopRequested();
      try {
        await store.writeJson('manual_sync_stop.json', { stop: false, time: 0 });
        await this.clearStop('woo');
        await this.clearStop('bsl');
        await syncPipelineMark(store, pk, String(profile.name ?? pk), 'manual_sync', opts.origin || 'manual', {
          phase: 'extract', started_at: startedAt,
        }).catch(() => {});

        let exRes = null;
        const resume = Boolean(opts.resume);
        if (!resume || !Array.isArray(profile.products) || !profile.products.length) {
          if (await stopCheck()) throw Object.assign(new Error('stopped'), { stopped: true });
          await this.manualSyncProgressWrite({
            running: true, done: false, stopped: false, profile_key: pk,
            profile_name: String(profile.name ?? pk), phase: 'extract',
            started_at: startedAt, extract: { running: true },
            log_add: [`🚀 همگام‌سازی دستی «${profile.name ?? pk}» — استخراج شروع شد`],
          });
          const withDetail = Object.prototype.hasOwnProperty.call(profile, 'backendExtractWithDetail')
            ? Boolean(profile.backendExtractWithDetail) : true;
          exRes = await this.extractService.runExtract({
            profileKey: pk, trigger: 'manual_sync',
            phase: withDetail ? 'all' : 'list',
            originTrigger: String(opts.origin || 'manual'),
          });
          await this.manualSyncProgressWrite({
            phase: exRes.ok ? 'enqueue' : 'extract_failed',
            extract: {
              ok: Boolean(exRes.ok), extracted: exRes.extracted ?? 0,
              partial: Boolean(exRes.partial), cancelled: Boolean(exRes.cancelled),
              error: String(exRes.error ?? ''), queue_id: exRes.queue_id ?? '',
            },
            log_add: [exRes.ok
              ? `✅ استخراج تمام شد: ${exRes.extracted ?? 0} محصول`
              : `❌ استخراج ناموفق: ${cpSlice(exRes.error ?? '', 160)}`],
          });
          if (!exRes.ok) {
            await this.manualSyncProgressWrite({ running: false, done: true, phase: 'error', error: String(exRes.error ?? '') });
            await syncPipelineMark(store, pk, String(profile.name ?? pk), 'error', 'manual', { error: String(exRes.error ?? '') }).catch(() => {});
            if (this.notifier?.notifRunFailure) {
              await this.notifier.notifRunFailure(cn, { stage: 'extract', profile_name: profile.name ?? pk, error: exRes.error }).catch(() => {});
            }
            return { ok: false, error: exRes.error || 'extract_failed', extract: exRes };
          }
        } else {
          exRes = { ok: true, extracted: Array.isArray(profile.products) ? profile.products.length : 0, resumed: true };
          await this.manualSyncProgressWrite({
            running: true, done: false, profile_key: pk, phase: 'enqueue',
            started_at: startedAt, extract: { ok: true, resumed: true, extracted: exRes.extracted },
            log_add: ['↩️ ادامه از چک‌پوینت — استخراج رد شد'],
          });
        }

        const freshProfiles = await store.loadProfiles();
        const freshProfile = isPlainObject(freshProfiles[pk]) ? freshProfiles[pk] : profile;
        const enq = await this.enqueueSends(pk, freshProfile, cn, {
          trigger: 'manual_sync', allow_parallel: Boolean(opts.allow_parallel),
          target: opts.target, bsl_vendor_id: opts.bsl_vendor_id,
        });
        await this.manualSyncProgressWrite({
          phase: 'send',
          woo: enq.woo ? { queue_id: enq.woo_id, total: enq.woo_total } : null,
          bsl: enq.bsl ? { queue_ids: enq.bsl_ids, total: enq.bsl_total } : null,
          log_add: enq.log,
        });
        await syncPipelineMark(store, pk, String(freshProfile.name ?? pk), 'send', 'manual', {
          queue_ids: enq.queue_ids,
        }).catch(() => {});

        const waits = [];
        if (enq.woo) waits.push(this.runWooQueue(enq.woo_id));
        if (enq.bsl) waits.push(this.runBslQueue(enq.bsl_ids[0]));
        for (const w of waits) {
          const r = await w;
          await this.manualSyncProgressWrite({
            log_add: [`🏁 صف تمام شد: ${JSON.stringify({ sent: r.sent ?? 0, updated: r.updated ?? 0, failed: r.failed ?? 0 })}`],
          });
        }
        const stoppedNow = await stopCheck();
        await this.manualSyncProgressWrite({
          running: false, done: true, stopped: stoppedNow,
          phase: stoppedNow ? 'stopped' : 'done', finished_at: nowSec(),
          log_add: [stoppedNow ? '⏹ همگام‌سازی دستی متوقف شد' : '✅ همگام‌سازی دستی کامل شد'],
        });
        await syncPipelineMark(store, pk, String(freshProfile.name ?? pk), stoppedNow ? 'paused' : 'done', 'manual', {
          done: !stoppedNow, finished_at: nowSec(),
        }).catch(() => {});
        return {
          ok: !stoppedNow,
          extract: exRes,
          woo: enq.woo, bsl: enq.bsl,
          queue_ids: enq.queue_ids,
          stopped: stoppedNow,
        };
      } catch (err) {
        if (err?.stopped) {
          await this.manualSyncProgressWrite({ running: false, done: true, stopped: true, phase: 'stopped' });
          return { ok: false, stopped: true, error: 'stopped' };
        }
        await this.manualSyncProgressWrite({
          running: false, done: true, phase: 'error', error: String(err?.message || err),
          log_add: [`❌ خطای همگام‌سازی دستی: ${cpSlice(err?.message || err, 160)}`],
        }).catch(() => {});
        return { ok: false, error: String(err?.message || err) };
      } finally {
        this._manualRunning = false;
      }
    },

    startManualSync(profileKey, opts = {}) {
      const p = this.manualSync(profileKey, opts);
      p.catch(() => {});
      return p;
    },

    // ---------------------------------------------------------- pipeline reconcile

    async reconcilePipeline() {
      try {
        const rows = await syncPipelineRows(store);
        const now = nowSec();
        const wooQ = await this.readQueue('woo');
        const bslQ = await this.readQueue('bsl');
        const activeOwner = (profileKey) => [...wooQ.entries, ...bslQ.entries].some((e) => isPlainObject(e)
          && String(e.profile_key ?? '') === String(profileKey)
          && ['waiting', 'running', 'paused'].includes(String(e.status ?? '')));
        const enqueued = [];
        for (const row of rows) {
          if (!isPlainObject(row) || row.stage !== 'send') continue;
          if (String(row.trigger ?? '') === 'cell_equalize') continue;
          if (row.done) continue;
          const pk = String(row.profile_key ?? '');
          if (!pk) continue;
          const updatedAt = parseInt(row.updated_at ?? 0, 10) || 0;
          if (now - updatedAt < 60) continue;
          if (activeOwner(pk)) continue;
          const profiles = await store.loadProfiles();
          const profile = profiles[pk];
          if (!isPlainObject(profile)) continue;
          const cn = await store.loadConnections();
          const enq = await this.enqueueSends(pk, profile, cn, { trigger: 'manual_sync', replace_waiting: false });
          if (enq.woo) this.startWooQueue(enq.woo_id);
          if (enq.bsl) this.startBslQueue(enq.bsl_ids?.[0] || '');
          if (enq.queue_ids.length) {
            enqueued.push({ profile_key: pk, queue_ids: enq.queue_ids });
            await syncPipelineMark(store, pk, String(profile.name ?? pk), 'send', String(row.trigger ?? 'manual'), {
              send_recovery_queued_at: now, send_recovery_queue_ids: enq.queue_ids,
            }).catch(() => {});
          }
        }
        return { ok: true, enqueued };
      } catch (err) {
        return { ok: false, error: String(err?.message || err) };
      }
    },

    start() {
      if (this._reconcileTimer) return;
      this._reconcileTimer = setInterval(() => { this.reconcilePipeline().catch(() => {}); }, 60000);
      if (typeof this._reconcileTimer.unref === 'function') this._reconcileTimer.unref();
    },

    // ---------------------------------------------------------- status payloads

    async pollPayload(kind) {
      const p = await this.readProgress(kind);
      const q = await this.readQueue(kind);
      p.has_more = q.entries.some((e) => isPlainObject(e) && String(e.status ?? '') === 'waiting');
      p.queue_count = q.entries.length;
      p.retired = 0; p.retired_not_found = 0; p.retired_failed = 0; p.retired_details = [];
      // auto-recover: stuck queue with nothing running in-process
      const runningInProc = kind === 'woo' ? this._wooRunning : this._bslRunning;
      if (!runningInProc && !p.running) {
        const hasRunnable = q.entries.some((e) => isPlainObject(e) && ['waiting', 'running'].includes(String(e.status ?? '')));
        if (hasRunnable && !(await this.stopRequested(kind))) {
          if (kind === 'woo') this.startWooQueue(''); else this.startBslQueue('');
          p.recovered = { queue_id: p.queue_id ?? '' };
        }
      }
      return p;
    },

    async queueStatusPayload(kind) {
      const q = await this.readQueue(kind);
      const p = await this.readProgress(kind);
      return {
        ok: true,
        entries: q.entries,
        queue_count: q.entries.length,
        waiting: q.entries.filter((e) => e.status === 'waiting').length,
        running: q.entries.filter((e) => e.status === 'running').length,
        done: q.entries.filter((e) => e.status === 'done').length,
        progress: p,
      };
    },

    async queueDetailPayload(kind, queueId) {
      const q = await this.readQueue(kind);
      const entry = q.entries.find((e) => isPlainObject(e) && String(e.id) === String(queueId));
      if (!entry) return { ok: false, error: 'صف یافت نشد' };
      const products = await this.loadQueueProducts(kind, entry);
      return { ok: true, entry, products_count: products.length, products: products.slice(0, 200) };
    },

    async clearDone(kind) {
      return store.withLock(this.queueFile(kind), async () => {
        const q = await this.readQueue(kind);
        const before = q.entries.length;
        q.entries = q.entries.filter((e) => !(isPlainObject(e) && String(e.status ?? '') === 'done'));
        const removed = before - q.entries.length;
        await this.writeQueue(kind, q);
        return { ok: true, removed };
      });
    },

    async deleteQueueRow(kind, queueId) {
      return store.withLock(this.queueFile(kind), async () => {
        const q = await this.readQueue(kind);
        const idx = q.entries.findIndex((e) => isPlainObject(e) && String(e.id) === String(queueId));
        if (idx < 0) return { ok: false, error: 'صف یافت نشد' };
        if (String(q.entries[idx].status ?? '') === 'running') return { ok: false, error: 'صف در حال اجراست؛ اول متوقفش کنید' };
        q.entries.splice(idx, 1);
        await this.writeQueue(kind, q);
        return { ok: true };
      });
    },
  };

  return svc;
}

export { bslErrText };
