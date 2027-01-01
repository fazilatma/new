// Extraction engine — ports of runBackendExtract(), the
// ?stream=1 / ?detail_stream=1 / ?fetch_missing_stream SSE endpoints,
// ?poll_extract / ?extract_queue_status, the extract queue + stop
// signals, ?action=backend_extract, ?extract_resume, ?worker_status
// and the cron tick (auto-resume + due-profile segments).
//
// Architecture note: PHP runs these in separate worker processes
// guarded by flock files.  This port is a single Node process, so the
// "persistent worker" is an in-process FIFO runner; all shared state
// still lives in the same JSON files (extract_queue.json,
// extract_progress.json, extract_staging_<md5>.json,
// extract_stop_signal.json[.q.<hash>.json], extract.lock,
// worker_queue.json, extract_report_<id>.json) with the same shapes,
// and every read-modify-write cycle is serialized through the store
// locks.  The Basalam best-sellers collector and the destination-sync
// half of cron are separate later stages.

import { createHash, randomBytes } from 'node:crypto';
import { readdir, stat, unlink } from 'node:fs/promises';

import { buildPageUrlCustom } from './compat/pagination.mjs';
import { extractPrice, extractPriceNum, normalizeText } from './compat/text.mjs';
import { productKey } from './compat/productKey.mjs';
import { makeAbsoluteUrl, normalizeInputUrl, profileKey, urlIsImage } from './compat/urls.mjs';
import {
  findAll, findFirst, getAttr, parseHtml, queryAllCss, textContent,
} from './dom.mjs';
import {
  extractAnalyzeProductSet, extractAvgPpmValue, extractCountValidProducts,
  extractMergeDetail, extractNormalizeDetailSelectors, extractNormalizeOriginTrigger,
  extractShouldBlockShrinkage, extractSourcePrice,
  FETCH_MISSING_IMAGES, galleryEffectiveCfgForUrl, galleryNormalizeCfg,
  normalizeDetailExtractMode, normalizeExtractionEngine,
  tasksHeartbeat,
} from './engines.mjs';
import {
  extractImageFromHtml, extractProductDetailFields, galleryApplyToProduct,
  galleryExtract, galleryImgFromNode, s4ExtractDetailNodeValue,
  s4ParseWeightGrams, variationsExtract,
} from './detail.mjs';
import { fetchHtml, fetchHtmlForEngine, sleep, snapApixNormalizeCfg, snapApixSetConfig } from './fetch.mjs';
import { isDigikalaUrl, isEmallsUrl, isSnappshopUrl, parseListByEngine } from './parsers.mjs';
import { basalamBestSellersProfileKey, basalamBestSellersProfileUrl } from './profiles.mjs';
import { isPlainObject } from './store.mjs';

export const APP_VERSION = '10.840';
const AUTO_RESUME_WINDOW = 3600;
const QUEUE_FILE = 'extract_queue.json';
const QUEUE_CLEANUP_FILE = 'extract_queue_cleanup.json'; // v10.839: periodic cleanup of finished queue rows
const PROGRESS_FILE = 'extract_progress.json';
const WORKER_QUEUE_FILE = 'worker_queue.json';
const STOP_FILE = 'extract_stop_signal.json';
// Auto page mode (profile pages = 0 / unset, v10.792+): effectively
// unlimited. The list loop still ends at natural stops — API-reported
// total pages, missing Basalam cursor, HTTP 404/410, empty-page streak,
// or the list time budget (with checkpoint resume).
const AUTO_MAX_PAGES = 1000000;

/** Pool size for parallel backend extractions (PHP extractTaskConcurrency
 *  minus the CPU-guard cap, which the in-process Node pool does not
 *  apply): clamp(cn.extract_task_concurrency ?? 3, 1, 8), default 3. */
function extractConcurrencyOf(cn) {
  const n = parseInt(isPlainObject(cn) ? cn.extract_task_concurrency ?? 3 : 3, 10) || 3;
  return Math.max(1, Math.min(8, n));
}
const LOCK_META_FILE = 'extract.lock';

function nowSec() { return Math.floor(Date.now() / 1000); }
function cpLen(s) { return [...String(s ?? '')].length; }
function cpSlice(s, start, len) {
  return [...String(s ?? '')].slice(start, len === undefined ? undefined : start + len).join('');
}
function md5hexOf(text) { return createHash('md5').update(String(text)).digest('hex'); }
function sha256Of(text) { return createHash('sha256').update(String(text)).digest('hex'); }
function phpEmpty(v) {
  if (v === undefined || v === null || v === false) return true;
  if (v === 0 || v === '0' || v === '') return true;
  if (Array.isArray(v) && v.length === 0) return true;
  if (isPlainObject(v) && !Object.keys(v).length) return true;
  return false;
}
function validAbsoluteUrl(u) {
  try { return Boolean(new URL(u)) && String(u).includes('://'); } catch { return false; }
}
function digikalaDefaultDetailSelectors() {
  return {
    price: '.price ins .amount, .price .amount',
    oldPrice: '.price del.oldPrice, del.old-price',
    stock: 'p.stock',
    sku: '.product_meta .sku',
    brand: '.product_meta .brand',
    category: '.woocommerce-breadcrumb, .product_meta .posted_in',
    weight: '.product_meta .weight',
    shortDesc: '.short-description',
    longDesc: '#tab-description .snappshop-desc-text, #tab-description',
    specs: 'table.shop_attributes',
    variations: '.variations_form, .snappshop-variation-group',
  };
}

// ------------------------------------------------------------ small ports

/** Port of extractPrevMap(). */
export function extractPrevMap(profile) {
  const prev = profile?.products ?? [];
  if (Array.isArray(prev) && prev.length === 0) return {};
  if (isPlainObject(prev) && !Object.keys(prev).length) return {};
  if (!Array.isArray(prev) && !isPlainObject(prev)) return {};
  const first = Array.isArray(prev) ? prev[0] : Object.values(prev)[0];
  if (Array.isArray(first) && first.length >= 2 && typeof first[0] === 'string') {
    const map = {};
    for (const entry of prev) {
      if (Array.isArray(entry) && entry.length >= 2) map[entry[0]] = entry[1];
    }
    return map;
  }
  return isPlainObject(prev) ? prev : (Array.isArray(prev) ? Object.fromEntries(
    prev.filter((e) => Array.isArray(e) && e.length >= 2).map((e) => [e[0], e[1]]),
  ) : {});
}

/** Port of extractedProductIsValid(). */
export function extractedProductIsValid(p) {
  if (!isPlainObject(p)) return false;
  return String(p.title ?? '').replace(/<[^>]*>/g, '').trim() !== ''
    && extractPriceNum(p.price ?? '') > 0;
}

/** Port of extractLiveCompare(). */
export function extractLiveCompare(current, prevMap, limit = 300) {
  const newItems = [];
  const changed = [];
  const removed = [];
  let nNew = 0; let nChanged = 0; let nUnchanged = 0; let nUp = 0; let nDown = 0;
  let nGone = 0;
  const titleOf = (p, k) => p?.title ?? p?.name ?? k;
  for (const [key, p] of Object.entries(current)) {
    const curr = extractSourcePrice(p);
    const prev = prevMap[key] ?? null;
    const currHas = extractPriceNum(curr) > 0;
    if (!prev) {
      if (!currHas) {
        nGone++;
        if (removed.length < limit) removed.push({ title: titleOf(p, key), price: '', key, link: p.link ?? '', image: p.image ?? '', reason: 'بدون قیمت' });
        continue;
      }
      nNew++;
      if (newItems.length < limit) newItems.push({ title: titleOf(p, key), price: curr, key, link: p.link ?? '', image: p.image ?? '' });
      continue;
    }
    const prevPrice = extractSourcePrice(isPlainObject(prev) ? prev : {});
    const prevHas = extractPriceNum(prevPrice) > 0;
    if (prevHas && !currHas) {
      nGone++;
      if (removed.length < limit) removed.push({ title: titleOf(p, key), price: prevPrice, key, link: p.link ?? '', image: p.image ?? '', reason: 'ناموجود شد' });
      continue;
    }
    if (!prevHas && currHas) {
      nNew++;
      if (newItems.length < limit) newItems.push({ title: titleOf(p, key), price: curr, key, link: p.link ?? '', image: p.image ?? '', reason: 'دوباره موجود شد' });
      continue;
    }
    if (!prevHas && !currHas) { nGone++; continue; }
    const oldN = extractPriceNum(prevPrice);
    const newN = extractPriceNum(curr);
    if (oldN === newN) { nUnchanged++; continue; }
    nChanged++;
    const dir = newN > oldN ? 'up' : 'down';
    if (dir === 'up') nUp++; else nDown++;
    const diff = newN - oldN;
    const pct = oldN > 0 ? Math.round((diff / oldN) * 100 * 10) / 10 : 0;
    if (changed.length < limit) {
      changed.push({ title: titleOf(p, key), old_price: prevPrice, new_price: curr, dir, diff, pct, key, link: p.link ?? '', image: p.image ?? '' });
    }
  }
  let nRemovedGone = 0;
  for (const [key, prev] of Object.entries(prevMap)) {
    if (current[key]) continue;
    nRemovedGone++;
    removed.push({
      title: isPlainObject(prev) ? (prev.title ?? prev.name ?? key) : key,
      price: extractSourcePrice(isPlainObject(prev) ? prev : {}),
      key,
      link: isPlainObject(prev) ? (prev.link ?? '') : '',
      image: isPlainObject(prev) ? (prev.image ?? '') : '',
      reason: 'از سایت حذف شد',
    });
    if (removed.length > limit) removed.pop();
  }
  return {
    new: nNew, price_changed: nChanged,
    removed: nRemovedGone + nGone,
    gone_from_site: nRemovedGone, no_price: nGone,
    unchanged: nUnchanged, price_up: nUp, price_down: nDown,
    new_items: newItems, changed_items: changed, removed_items: removed,
  };
}

/** Port of mergeRetireItems(). */
export function mergeRetireItems(removed, extra) {
  const seen = new Set();
  const out = [];
  for (const it of [...(removed || []), ...(extra || [])]) {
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

/** Port of extractListEvidenceIdentity(). */
export function extractListEvidenceIdentity(product) {
  let link = String(product?.link ?? product?.url ?? '').trim();
  if (link !== '') link = link.replace(/[?#].*$/, '').replace(/\/+$/, '');
  let id = '';
  const m = /\/(snp-\d+|dkp-\d+)\b/i.exec(link);
  if (m) id = m[1].toLowerCase();
  if (id === '') {
    for (const field of ['sku', 'id', 'product_id']) {
      const v = String(product?.[field] ?? '').trim();
      if (v !== '') { id = v; break; }
    }
  }
  if (id === '') id = productKey(product);
  return { url: link, id: id || '' };
}

/** Port of extractListEvidenceSummary(). `uniqueKeys` is a Set-like object. */
export function extractListEvidenceSummary(pageEvidence, uniqueKeys, uniqueUrls, uniqueIds, stopReason = '', naturalEnd = false, maxPages = 0, autoPageMode = false, includeIdentities = false) {
  const attempted = pageEvidence.length;
  let ok = 0;
  let lastPage = 0;
  let apiTotal = 0;
  let apiItemsTotal = 0;
  for (const row of pageEvidence) {
    if (!row) continue;
    if (row.ok) ok++;
    lastPage = Math.max(lastPage, parseInt(row.page ?? 0, 10) || 0);
    apiTotal = Math.max(apiTotal, parseInt(row.api_total_pages ?? 0, 10) || 0);
    apiItemsTotal = Math.max(apiItemsTotal, parseInt(row.api_total_items ?? 0, 10) || 0);
  }
  let reason = String(stopReason ?? '').trim();
  if (reason === '') reason = naturalEnd ? 'natural_end' : 'unknown';
  const uniqCount = uniqueKeys instanceof Set ? uniqueKeys.size : Object.keys(uniqueKeys || {}).length;
  const complete = naturalEnd && attempted > 0 && ok === attempted && uniqCount > 0;
  const summary = {
    complete,
    natural_end: Boolean(naturalEnd),
    stop_reason: reason,
    pages_attempted: attempted,
    pages_ok: ok,
    last_page: lastPage,
    max_pages: autoPageMode ? 0 : (parseInt(maxPages, 10) || 0),
    page_mode: autoPageMode ? 'auto' : 'fixed',
    max_pages_reached: reason === 'max_pages_reached',
    api_total_pages: apiTotal,
    api_total_items: apiItemsTotal,
    unique_product_count: uniqCount,
    unique_url_count: uniqueUrls instanceof Set ? uniqueUrls.size : Object.keys(uniqueUrls || {}).length,
    unique_id_count: uniqueIds instanceof Set ? uniqueIds.size : Object.keys(uniqueIds || {}).length,
  };
  if (includeIdentities) {
    summary.page_evidence = [...pageEvidence];
    summary.unique_urls = [...(uniqueUrls instanceof Set ? uniqueUrls : Object.keys(uniqueUrls || {}))];
    summary.unique_ids = [...(uniqueIds instanceof Set ? uniqueIds : Object.keys(uniqueIds || {}))];
  }
  return summary;
}

/** Port of detailStockFromPrice(). */
export function detailStockFromPrice(p, pageOk) {
  if (!pageOk) return null;
  return extractPriceNum(p?.price ?? '') > 0;
}

/** Port of detailPageHasExplicitOosSignal(). `doc` may be null. */
export function detailPageHasExplicitOosSignal(doc, html = '') {
  const source = String(html ?? '');
  if (source !== '') {
    if (source.toLowerCase().includes('property="product:availability" content="in stock"')
      || source.toLowerCase().includes("property='product:availability' content='in stock'")) return false;
    if (source.toLowerCase().includes('property="product:availability" content="out of stock"')
      || source.toLowerCase().includes("property='product:availability' content='out of stock'")) return true;
    if (/"availability"\s*:\s*"https?:\/\/schema\.org\/(OutOfStock|SoldOut|Discontinued)"/i.test(source)
      && !/"availability"\s*:\s*"https?:\/\/schema\.org\/InStock"/i.test(source)) return true;
  }
  if (doc) {
    const inStock = findAll(doc, (el) => {
      const cls = ` ${getAttr(el, 'class').split(/\s+/).filter(Boolean).join(' ')} `;
      return cls.includes(' in-stock ');
    });
    if (inStock.length) return false;
    const oos = findAll(doc, (el) => {
      const cls = ` ${getAttr(el, 'class').split(/\s+/).filter(Boolean).join(' ')} `;
      return cls.includes(' out-of-stock ') || cls.includes(' outofstock ')
        || cls.includes(' sold-out ') || cls.includes(' unavailable ');
    });
    if (oos.length) return true;
    const stockNodes = findAll(doc, (el) => {
      const c = getAttr(el, 'class');
      return c.includes('stock') || c.includes('availability') || c.includes('status') || c.includes('price');
    });
    let checked = 0;
    for (const sn of stockNodes) {
      if (++checked > 12) break;
      const txt = normalizeText(textContent(sn));
      if (txt === '' || cpLen(txt) > 120) continue;
      if (/(ناموجود|اتمام\s*موجودی|توقف\s*تولید|موجود\s*نیست|تماس\s*بگیرید)/u.test(txt)) return true;
    }
  }
  return false;
}

/** Port of extractListShouldResume(). */
export function extractListShouldResume(profile, trigger) {
  if (profile?._extract_list_incomplete || profile?._extract_resume_req) return true;
  if (String(profile?._extract_stage ?? '') === 'list') return true;
  return ['manual_resume', 'watchdog_resume', 'auto_resume'].includes(String(trigger ?? ''));
}

/** Port of extractResumeStartPage(). */
export function extractResumeStartPage(profile) {
  const tryPage = parseInt(profile?._extract_list_page_try ?? 0, 10) || 0;
  const okPage = parseInt(profile?._extract_list_page_ok ?? 0, 10) || 0;
  const base = tryPage > 0 ? tryPage : (okPage > 0 ? okPage + 1 : 0);
  if (base <= 1) return 1;
  return Math.max(1, base - 1);
}

/** Port of extractResumePhase(). */
export function extractResumePhase(profile) {
  const stage = String(profile?._extract_stage ?? '');
  let saved = String(profile?._extract_resume_phase ?? '');
  if (!['list', 'detail'].includes(saved)) saved = '';
  if (stage === 'stopped' && saved !== '') return saved;
  if (stage === 'detail' || (stage === 'list_done' && !profile?._extract_list_incomplete)) return 'detail';
  if (stage === 'list' || profile?._extract_list_incomplete || (parseInt(profile?._extract_resume_from ?? 0, 10) || 0) > 0) return 'list';
  return 'all';
}

/** Approximate port of extractResumeSig() (progress signature for backoff). */
export function extractResumeSig(profile) {
  const parts = [
    String(profile?._extract_stage ?? ''),
    parseInt(profile?._extract_resume_from ?? 0, 10) || 0,
    parseInt(profile?._extract_list_page_ok ?? 0, 10) || 0,
    parseInt(profile?._extract_list_page_try ?? 0, 10) || 0,
    Array.isArray(profile?.products) ? profile.products.length : 0,
    parseInt(profile?._extract_detail_done ?? 0, 10) || 0,
    parseInt(profile?._extract_detail_total ?? 0, 10) || 0,
    parseInt(profile?._extract_list_saved_count ?? 0, 10) || 0,
  ];
  return md5hexOf(JSON.stringify(parts));
}

// ------------------------------------------------------------ SSE writer

export function makeSseWriter(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=UTF-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  // v10.800: long-lived streams — never let a socket idle timeout
  // sever an SSE connection mid-operation.
  try { if (typeof res.setTimeout === 'function') res.setTimeout(0); } catch { /* ignore */ }
  let closed = false;
  res.on('close', () => { closed = true; });
  return {
    send(type, data) {
      if (closed) return;
      try { res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); } catch { closed = true; }
    },
    ping() {
      if (closed) return;
      try { res.write(`: keepalive ${nowSec()}\n\n`); } catch { closed = true; }
    },
    isClosed: () => closed,
    end() {
      if (closed) return;
      closed = true;
      try { res.end(); } catch { /* ignore */ }
    },
  };
}

// ------------------------------------------------------------ service

export class ExtractService {
  constructor(store) {
    this.afterExtractHook = null;
    this._streamStopKeys = new Set(); // v10.799 explicit stop signals for detached stream runs
    this.store = store;
    this.jobs = [];
    this.running = null; // compat mirror of the first runningMap slot {queueId, profileKey, startedAt, beatAt}
    this.runningMap = new Map(); // queueId -> slot: parallel extract slots (v10.792)
    this._lastCn = null; // last connections snapshot (taskConcurrency cache)
    this._pumping = false;
    this._queueDedupDone = false; // v10.796 boot dedupe guard
    this._lastPulseAt = 0;
    this._runProgressSaved = new Map();
  }

  now() { return nowSec(); }

  /** Hook awaited (best-effort) after a successful runExtract. */
  setAfterExtractHook(fn) { this.afterExtractHook = fn; }

  // -- queue / progress / lock file helpers ---------------------------------

  async readQueue() {
    const q = await this.store.readJsonRaw(QUEUE_FILE);
    const out = isPlainObject(q) ? q : { entries: [] };
    if (!Array.isArray(out.entries)) out.entries = [];
    return out;
  }

  /**
   * v10.796: one-time cleanup of pre-existing duplicate active rows
   * (accumulated before this guard existed). Called from the server
   * scheduler tick after boot; self-guarded to run once per process.
   * Steady-state protection is dedupe-on-write in writeQueue /
   * updateQueueRow.
   */
  async dedupeQueueNow() {
    if (this._queueDedupDone) return { changed: false };
    this._queueDedupDone = true;
    const q = await this.readQueue();
    const { entries, changed } = dedupeQueueEntries(q.entries, this.now());
    if (changed) await this.writeQueue({ ...q, entries });
    return { changed };
  }

  async writeQueue(queue) {
    return this.store.withLock(QUEUE_FILE, async () => {
      const cur = await this.readQueue();
      // Merge our own running rows over the disk snapshot so concurrent
      // poller updates are not lost (all parallel slots, v10.792).
      if (this.runningMap.size && isPlainObject(cur)) {
        const incomingById = new Map();
        for (const e of queue.entries || []) {
          if (e && e.id) incomingById.set(String(e.id), e);
        }
        const merged = cur.entries.map((e) => {
          const inc = e && e.id ? incomingById.get(String(e.id)) : null;
          return inc && this.runningMap.has(String(e.id)) ? { ...e, ...inc } : e;
        });
        for (const slot of this.runningMap.values()) {
          if (!merged.some((e) => e && e.id === slot.queueId)) {
            const inc = incomingById.get(slot.queueId);
            if (inc) merged.push(inc);
          }
        }
        queue = { ...queue, entries: merged };
      }
      // v10.796: persistence-layer invariant — at most one active
      // row per profile in the queue file, whatever path wrote it.
      const dedupedW = dedupeQueueEntries(queue.entries || [], this.now());
      queue = { ...queue, entries: dedupedW.entries };
      return this.store.writeJson(QUEUE_FILE, queue);
    });
  }

  async updateQueueRow(queueId, patchFn) {
    return this.store.withLock(QUEUE_FILE, async () => {
      const q = await this.readQueue();
      let found = false;
      q.entries = q.entries.map((e) => {
        if (!e || e.id !== queueId) return e;
        found = true;
        const next = patchFn({ ...e });
        return next || e;
      });
      const dedupedQ = dedupeQueueEntries(q.entries, this.now());
      q.entries = dedupedQ.entries;
      await this.store.writeJson(QUEUE_FILE, q);
      return found ? q.entries.find((e) => e && e.id === queueId) : null;
    });
  }

  async readProgress() {
    const p = await this.store.readJsonRaw(PROGRESS_FILE);
    if (isPlainObject(p)) return p;
    return {
      running: false, sent: 0, updated: 0, skipped: 0, failed: 0, total: 0,
      last_title: '', last_index: 0, done: false, started_at: 0, total_log_count: 0,
    };
  }

  async writeProgress(data) {
    await this.store.writeJson(PROGRESS_FILE, data);
    const qid = String(data.queue_id ?? '');
    const extracted = parseInt(data.extracted ?? 0, 10) || 0;
    if (qid !== '' && extracted > 0) {
      await this.recordRunProgress(qid, extracted, parseInt(data.last_progress_ts ?? 0, 10) || this.now());
    }
  }

  /** Port of extractQueueRecordRunProgress() (simplified, in-process). */
  async recordRunProgress(queueId, extracted, at = 0) {
    if (!queueId || extracted <= 0 || extracted <= (this._runProgressSaved.get(queueId) || 0)) return false;
    let ok = false;
    await this.store.withLock(QUEUE_FILE, async () => {
      const q = await this.readQueue();
      const row = q.entries.find((e) => e && e.id === queueId);
      if (!row) return;
      const old = Math.max(parseInt(row.run_extracted ?? 0, 10) || 0, parseInt(row.products_count ?? 0, 10) || 0);
      if (extracted > old) {
        row.run_extracted = extracted;
        row.last_product_progress_at = at > 0 ? at : this.now();
        row.updated_at = Math.max(parseInt(row.updated_at ?? 0, 10) || 0, row.last_product_progress_at);
        // v10.813: advancing progress from a live owned runner means
        // the row IS running — heal a stale paused label in place
        // (user stops are never healed).
        if (row.status === 'paused' && this.runningMap.has(queueId)
          && !row.stop_requested && !row.stopped_by_user && String(row.paused_by ?? '') !== 'user') {
          row.status = 'running';
          delete row.done_at;
        }
        await this.store.writeJson(QUEUE_FILE, q);
      }
      ok = true;
    });
    if (ok) this._runProgressSaved.set(queueId, extracted);
    return ok;
  }

  stopSignalFileForQueue(queueId) {
    return `${STOP_FILE}.q.${sha256Of(queueId).slice(0, 24)}.json`;
  }

  async setStopSignal(queueId) {
    const body = { stop: true, time: this.now(), queue_id: queueId };
    if (queueId) await this.store.writeJson(this.stopSignalFileForQueue(queueId), body);
    else await this.store.writeJson(STOP_FILE, body);
  }

  async stopSignalState(queueId) {
    const candidates = [];
    if (queueId) candidates.push({ file: this.stopSignalFileForQueue(queueId), rowSpecific: true });
    candidates.push({ file: STOP_FILE, rowSpecific: false });
    for (const c of candidates) {
      const data = await this.store.readJsonRaw(c.file);
      if (!isPlainObject(data)) continue;
      const target = String(data.queue_id ?? '').trim();
      let at = parseInt(data.time ?? data.at ?? 0, 10) || 0;
      if (!at) {
        try { at = Math.floor((await stat(this.store.filePath(c.file))).mtimeMs / 1000); } catch { at = 0; }
      }
      if (at > 0 && this.now() - at > 900 && !c.rowSpecific && target === '') {
        try { await unlink(this.store.filePath(c.file)); } catch { /* ignore */ }
        continue;
      }
      if (target !== '' && target !== queueId) continue;
      if (queueId === '' && target !== '') continue;
      return { found: true, file: c.file, at, rowSpecific: c.rowSpecific, target, globalAll: !c.rowSpecific && target === '' };
    }
    return { found: false };
  }

  async stopRequested(queueId, consumeSpecific = true) {
    const state = await this.stopSignalState(queueId);
    if (!state.found) return false;
    if (queueId !== '' && state.globalAll) {
      const q = await this.readQueue();
      const row = q.entries.find((e) => e && e.id === queueId);
      if (row && (parseInt(row.resume_requested_at ?? 0, 10) || 0) >= (state.at || Number.MAX_SAFE_INTEGER)) return false;
    }
    const specific = state.rowSpecific || String(state.target ?? '').trim() !== '';
    if (consumeSpecific && specific) {
      try { await unlink(this.store.filePath(state.file)); } catch { /* ignore */ }
    }
    return true;
  }

  async clearStopSignal(queueId) {
    if (!queueId) return;
    try { await unlink(this.store.filePath(this.stopSignalFileForQueue(queueId))); } catch { /* ignore */ }
    const data = await this.store.readJsonRaw(STOP_FILE);
    if (isPlainObject(data) && String(data.queue_id ?? '') === queueId) {
      try { await unlink(this.store.filePath(STOP_FILE)); } catch { /* ignore */ }
    }
  }

  /** Lift a stale stop-all signal (v10.792). Explicit user starts call
   *  this so an old global stop cannot silently cancel every fresh run;
   *  per-row stop flags (stopped_by_user / stop_requested) are untouched. */
  async clearGlobalStopSignal() {
    try { await unlink(this.store.filePath(STOP_FILE)); } catch { /* ignore */ }
  }

  async lockBeat(queueId, profileKey) {
    const slot = this.runningMap.get(String(queueId ?? ''));
    if (slot) slot.beatAt = this.now();
    await this.store.writeJson(LOCK_META_FILE, {
      queue_id: queueId, profile_key: profileKey, at: this.now(),
    }).catch(() => {});
  }

  lockBeatForQueue(queueId) {
    const slot = this.runningMap.get(String(queueId ?? ''));
    return slot ? slot.beatAt : 0;
  }

  isRunning() { return this.runningMap.size > 0; }

  /** Pool size for parallel backend extractions (see extractConcurrencyOf).
   *  With no cn argument, uses the last connections snapshot the engine
   *  loaded (pump/runExtract refresh it); default 3 like PHP. */
  taskConcurrency(cn) {
    return extractConcurrencyOf(isPlainObject(cn) ? cn : this._lastCn);
  }

  /** Number of backend extractions currently running in-process. */
  parallelRunning() {
    return this.runningMap.size;
  }

  /** v10.818: one Task Manager row per backend extraction queue entry,
   *  each with its profile name (mirrors PHP tasksProfileExtractionRows).
   *  waiting/running/paused always; failed only when resumable — terminal
   *  history must not show up as phantom tasks. */
  async profileExtractionRows(now) {
    const t = parseInt(now ?? this.now(), 10) || this.now();
    const q = await this.readQueue().catch(() => ({ entries: [] }));
    const rows = [];
    for (const entry of (q.entries || [])) {
      if (!isPlainObject(entry) || entry.sync_stage) continue;
      const qid = String(entry.id ?? '').trim();
      const pk = String(entry.profile_key ?? '').trim();
      const status = String(entry.status ?? '');
      if (qid === '' || pk === '') continue;
      if (!['waiting', 'running', 'paused', 'failed'].includes(status)) continue;
      if (status === 'failed' && !entry.resumable && !entry.retryable && !entry.resume_needed) continue;
      const name = String(entry.profile_name ?? pk).trim() || pk;
      const updated = parseInt(entry.updated_at ?? entry.started_at ?? 0, 10) || 0;
      const age = updated > 0 ? Math.max(0, t - updated) : Number.MAX_SAFE_INTEGER;
      const owner = this.runningMap.has(qid);
      const activeStatus = status === 'waiting' || status === 'running';
      const state = activeStatus ? ((!owner && age > 300) ? 'stale' : 'running') : 'stale';
      const total = parseInt(entry.total ?? 0, 10) || 0;
      rows.push({
        key: `profile_extract_${md5hexOf(qid).slice(0, 20)}`,
        title: `استخراج بک‌اند · ${name}`,
        icon: '🔎', queue_id: qid, profile_key: pk, profile_name: name, shop_name: '',
        tab: 'استخراج', pane: 'start', smenu: '', ai: '', el: '', open: '', resume: '',
        resumable: Boolean(entry.resumable || entry.resume_needed || (activeStatus && state === 'stale')),
        state,
        percent: total > 0 ? Math.max(0, Math.min(100, Math.round(((parseInt(entry.current ?? 0, 10) || 0) * 100) / total))) : -1,
        total, current: parseInt(entry.current ?? 0, 10) || 0,
        phase: String(entry.phase ?? entry.resume_phase ?? 'استخراج'),
        last: String(entry.error ?? ''),
        started: parseInt(entry.started_at ?? 0, 10) || 0,
        ts: updated, age, cancelled: false,
        stoppable: activeStatus && state === 'running', stop: 'extract_stop', clearable: false,
        stats: [], log: [],
        profile_task: 'extract_queue', pipeline_key: '', pipeline_stage: '',
        bulk_resumable: !entry.stopped_by_user && String(entry.paused_by ?? '') !== 'user',
      });
    }
    return rows;
  }

  _slotForQueue(queueId) {
    return this.runningMap.get(String(queueId ?? '')) || null;
  }

  _slotForProfile(profileKey) {
    const pk = String(profileKey ?? '');
    if (pk === '') return null;
    for (const slot of this.runningMap.values()) {
      if (slot.profileKey === pk) return slot;
    }
    return null;
  }

  _syncRunningCompat() {
    const first = this.runningMap.values().next();
    this.running = first.done ? null : first.value;
  }

  _releaseSlot(queueId) {
    const qid = String(queueId ?? '');
    if (qid && this.runningMap.delete(qid)) {
      this._syncRunningCompat();
      // v10.793 queue-kick fix: freeing a lane must immediately look
      // for pending jobs. Completions through _launchJob already
      // re-pump, but direct runExtract callers (cronTick periodic
      // syncs) release here — without this, a manual job queued while
      // lanes were busy sat pending until the next enqueue.
      this.pump();
    }
  }
  pendingCount() { return this.jobs.length; }

  // -- staging ---------------------------------------------------------------

  stagingFile(pk) { return `extract_staging_${md5hexOf(pk)}.json`; }

  async writeStagingRaw(pk, productsMap, cycle = '') {
    if (!pk) return;
    await this.store.writeJson(this.stagingFile(pk), {
      products: productsMap,
      stage_cycle: cycle,
      saved_at: this.now(),
    });
  }

  async loadStagingPayload(pk) {
    const empty = { products: {}, stage_cycle: '', saved_at: 0 };
    if (!pk) return empty;
    const j = await this.store.readJsonRaw(this.stagingFile(pk));
    if (!isPlainObject(j) || !isPlainObject(j.products)) return empty;
    const out = {};
    for (const [k, p] of Object.entries(j.products)) {
      if (k !== '' && isPlainObject(p)) out[k] = p;
    }
    return { products: out, stage_cycle: String(j.stage_cycle ?? ''), saved_at: parseInt(j.saved_at ?? 0, 10) || 0 };
  }

  async clearStaging(pk) {
    if (!pk) return;
    try { await unlink(this.store.filePath(this.stagingFile(pk))); } catch { /* ignore */ }
  }

  /** Apply profile meta fields (never products/order/updatedAt). */
  async applyProfileMeta(pk, meta) {
    if (!pk || !isPlainObject(meta) || !Object.keys(meta).length) return;
    await this.store.withProfilesWriteLock( async () => {
      const profiles = await this.store.loadProfiles();
      const one = profiles[pk];
      if (!isPlainObject(one)) return;
      for (const [k, v] of Object.entries(meta)) {
        if (k === 'products' || k === 'productsOrder' || k === 'updatedAt') continue;
        one[k] = v;
      }
      profiles[pk] = one;
      await this.store.saveProfilesGuarded(profiles, { allowDelete: true });
    });
  }

  async saveListStaging(pk, productsMapOrNull, meta = {}, cycle = '') {
    if (!pk) return;
    if (isPlainObject(productsMapOrNull)) {
      await this.writeStagingRaw(pk, productsMapOrNull, cycle);
    }
    if (isPlainObject(meta) && Object.keys(meta).length) {
      await this.applyProfileMeta(pk, meta);
    }
  }

  /** Port of extractCheckpoint(). */
  async extractCheckpoint(pkFinal, allProducts, extra = {}) {
    if (!pkFinal) return;
    await this.store.withProfilesWriteLock( async () => {
      const profilesNow = await this.store.loadProfiles();
      const one = profilesNow[pkFinal];
      if (!isPlainObject(one)) return;
      const diskValid = extractCountValidProducts(Array.isArray(one.products) ? one.products : []);
      const newValid = extractCountValidProducts(allProducts);
      const cpStage = String(extra._extract_stage ?? '');
      const cpGuard = extractShouldBlockShrinkage(diskValid, newValid, {
        checkpoint: true,
        incomplete: ['list', 'detail'].includes(cpStage) || Boolean(extra._extract_resume_needed),
        stage: cpStage !== '' ? cpStage : 'checkpoint',
      });
      const pairs = Object.entries(allProducts).map(([k, p]) => [k, p]);
      if (cpGuard.blocked) {
        const cyc = String(extra._extract_detail_cycle ?? one._extract_detail_cycle ?? '');
        // staging write happens inside the same lock cycle below (file write is safe here)
        await this.writeStagingRaw(pkFinal, allProducts, cyc);
        for (const [k, v] of Object.entries(extra)) {
          if (k === 'products' || k === 'productsOrder' || k === 'updatedAt') continue;
          one[k] = v;
        }
      } else {
        one.settingsUpdatedAt = this.store.profileSettingsTimestamp(one);
        one.products = pairs;
        one.productsOrder = Object.keys(allProducts);
        one.updatedAt = this.now();
        for (const [k, v] of Object.entries(extra)) one[k] = v;
      }
      profilesNow[pkFinal] = one;
      await this.store.saveProfilesGuarded(profilesNow, { allowDelete: true });
    });
  }

  // -- reports ----------------------------------------------------------------

  reportFile(queueId) { return `extract_report_${queueId}.json`; }

  async saveReport(queueId, data) {
    await this.store.writeJson(this.reportFile(queueId), data);
    let keep = 20;
    try {
      const cn = await this.store.loadConnections();
      if (!phpEmpty(cn.keep_reports)) keep = Math.max(1, Math.min(200, parseInt(cn.keep_reports, 10) || 20));
    } catch { /* keep default */ }
    try {
      const files = (await readdir(this.store.dataDir))
        .filter((f) => f.startsWith('extract_report_') && f.endsWith('.json'));
      if (files.length > keep) {
        const withAge = [];
        for (const f of files) {
          try { withAge.push({ f, m: (await stat(this.store.filePath(f))).mtimeMs }); } catch { /* skip */ }
        }
        withAge.sort((a, b) => b.m - a.m);
        for (const old of withAge.slice(keep)) {
          try { await unlink(this.store.filePath(old.f)); } catch { /* ignore */ }
        }
      }
    } catch { /* ignore */ }
  }

  async loadReport(queueId) {
    const rep = await this.store.readJsonRaw(this.reportFile(queueId));
    return isPlainObject(rep) ? rep : null;
  }

  // -- retryable checkpoint / resume prepare ----------------------------------

  /** Port of extractRememberRetryableCheckpoint(). */
  async rememberRetryableCheckpoint(profileKey, phase, reason = 'extract_lock_busy') {
    if (!profileKey) return false;
    const ph = phase === 'detail' ? 'detail' : 'list';
    try {
      const profiles = await this.store.loadProfiles();
      const profile = profiles[profileKey];
      if (!isPlainObject(profile)) return false;
      const now = this.now();
      const stage = String(profile._extract_stage ?? '');
      if (ph === 'list') {
        if (!profile._extract_list_incomplete && !['list', 'stopped'].includes(stage)) {
          profile._extract_resume_from = 1;
          profile._extract_list_page_try = 1;
          profile._extract_list_page_ok = 0;
        } else if (!profile._extract_resume_from) {
          profile._extract_resume_from = extractResumeStartPage(profile);
        }
        profile._extract_stage = 'list';
        profile._extract_list_incomplete = true;
      } else {
        profile._extract_stage = 'detail';
        profile._extract_list_incomplete = false;
      }
      profile._extract_stage_at = now;
      profile._extract_resume_phase = ph;
      profile._extract_resume_needed = 1;
      profile._extract_resume_req = now;
      profile._extract_retry_at = now;
      profile._extract_retry_reason = reason;
      const r = await this.store.saveOneProfile(profileKey, profile);
      return Boolean(r.ok);
    } catch {
      return false;
    }
  }

  async resumeQueueIdFor(profileKey, preferredQueueId) {
    const q = await this.readQueue();
    const resumable = (e) => e && ['paused', 'failed', 'waiting'].includes(String(e.status ?? ''))
      && e.profile_key === profileKey;
    if (preferredQueueId) {
      const row = q.entries.find((e) => e && e.id === preferredQueueId);
      if (row && row.profile_key === profileKey && resumable(row)) return preferredQueueId;
      return '';
    }
    const candidates = q.entries.filter((e) => resumable(e) && e.resumable);
    if (!candidates.length) return '';
    candidates.sort((a, b) => (parseInt(b.updated_at ?? 0, 10) || 0) - (parseInt(a.updated_at ?? 0, 10) || 0));
    return String(candidates[0].id ?? '');
  }

  /** Port of extractResumePrepare() (in-process lock equivalent). */
  async resumePrepare(profileKey, preferredQueueId = '', allowUserStopped = false) {
    const out = { ok: false, phase: 'all', reason: '', queue_id: '', reused_row: false };
    if (!profileKey) { out.reason = 'no_key'; return out; }
    const profiles = await this.store.loadProfiles();
    const pr = isPlainObject(profiles[profileKey]) ? profiles[profileKey] : null;
    if (!pr) { out.reason = 'no_profile'; return out; }
    let resumeQueueId = await this.resumeQueueIdFor(profileKey, preferredQueueId);
    if (preferredQueueId !== '' && resumeQueueId === '') {
      out.reason = 'resume_row_not_found_or_not_resumable';
      return out;
    }
    const q = await this.readQueue();
    const row = resumeQueueId ? q.entries.find((e) => e && e.id === resumeQueueId) : null;
    if (!allowUserStopped && row && (row.stopped_by_user || String(row.paused_by ?? '') === 'user')) {
      out.reason = 'explicit_user_stop';
      return out;
    }
    const busySlot = this._slotForProfile(profileKey);
    if (busySlot) {
      out.reason = 'lock_held';
      out.busy_queue_id = busySlot.queueId;
      return out;
    }
    const reusedRow = resumeQueueId !== '';
    if (resumeQueueId === '') {
      resumeQueueId = `exresume_${profileKey}_${this.now()}_${randomBytes(3).toString('hex')}`;
    }
    const phase = extractResumePhase(pr);
    pr._extract_resume_req = this.now();
    if (phase === 'list' && !pr._extract_resume_from) {
      pr._extract_resume_from = extractResumeStartPage(pr);
    }
    delete pr._extract_auto_blocked; // v10.801: manual resume unparks the checkpoint
    pr._extract_list_incomplete = phase === 'list';
    pr._extract_resume_phase = phase === 'detail' ? 'detail' : 'list';
    const saved = await this.store.saveOneProfile(profileKey, pr);
    if (!saved.ok) { out.reason = 'profile_save'; return out; }
    if (allowUserStopped && reusedRow) {
      await this.updateQueueRow(resumeQueueId, (e) => {
        delete e.stopped_by_user;
        delete e.paused_by;
        delete e.auto_resume_blocked;
        delete e.auto_resume_blocked_at;
        e.resume_requested_at = this.now();
        return e;
      });
    }
    if (allowUserStopped) await this.clearStopSignal(resumeQueueId);
    out.ok = true;
    out.phase = phase;
    out.queue_id = resumeQueueId;
    out.reused_row = reusedRow;
    return out;
  }

  // -- enqueue / pump ----------------------------------------------------------

  enqueue(job) {
    // v10.796: never stack the same profile+phase twice in the
    // in-memory pending list (double-clicks / retry storms).
    const existingJob = this.jobs.find((j) => j && j.profileKey === job.profileKey
      && String(j.phase ?? 'all') === String(job.phase ?? 'all'));
    if (existingJob) {
      return { ok: true, queued: true, job_id: existingJob.jobId || '', queue_id: existingJob.queueId || '', deduped: true };
    }
    const jobId = job.jobId || `wj_${this.now()}_${randomBytes(3).toString('hex')}`;
    const record = { ...job, jobId };
    this.jobs.push(record);
    this.pump();
    return { ok: true, queued: true, job_id: jobId, queue_id: job.queueId || '' };
  }

  pump() {
    if (this._pumping) return;
    this._pumping = true;
    (async () => {
      let limit = extractConcurrencyOf(null);
      try {
        const cn = await this.store.loadConnections().catch(() => ({}));
        this._lastCn = isPlainObject(cn) ? cn : {};
        limit = extractConcurrencyOf(this._lastCn);
        while (this.jobs.length && this.runningMap.size < limit) {
          const job = this.jobs.shift();
          if (!job) break;
          this._launchJob(job);
        }
      } catch (err) {
        // Defensive: a pump failure must never wedge the queue.
        try { console.error('[extract] pump error:', err); } catch { /* ignore */ }
      } finally {
        this._pumping = false;
        // Jobs enqueued while connections were loading (or a slot freed
        // meanwhile) get another pass; completions also re-pump.
        if (this.jobs.length && this.runningMap.size < limit) this.pump();
      }
    })();
  }

  _launchJob(job) {
    // Pre-register the slot synchronously so the pump loop's capacity
    // check sees this run immediately (runExtract registers its slot
    // only after several awaits). runExtract then finds its own slot
    // and skips the busy check.
    if (!job.reservedQueueId) {
      job.reservedQueueId = `ex_${job.profileKey}_${this.now()}_${randomBytes(3).toString('hex')}`;
    }
    const qid = String(job.reservedQueueId);
    if (!this.runningMap.has(qid)) {
      this.runningMap.set(qid, { queueId: qid, profileKey: job.profileKey, startedAt: this.now(), beatAt: this.now() });
      this._syncRunningCompat();
    }
    (async () => {
      let res = null;
      try {
        res = await this.runExtract(job);
      } catch (err) {
        // Defensive: runExtract handles its own errors; never wedge the queue.
        try { console.error('[extract] runner error:', err); } catch { /* ignore */ }
      } finally {
        this.pump();
      }
      // v10.793 queue-kick fix: runExtract returns {locked/retryable}
      // when every lane (or this profile) was busy; the job used to
      // sit pending until something else was enqueued. Re-enqueue
      // lane-blocked jobs with a short backoff so they start as soon
      // as a slot frees (bounded attempts; the profile checkpoint +
      // auto-resume remain the long-term fallback).
      if (res && (res.locked || res.retryable)) {
        const attempts = (parseInt(job._retryAttempts ?? 0, 10) || 0) + 1;
        if (attempts <= 40) {
          const base = Math.max(50, parseInt(this._retryDelayMs ?? 3000, 10) || 3000);
          const delay = Math.min(30000, base * attempts);
          const t = setTimeout(() => {
            try { this.enqueue({ ...job, _retryAttempts: attempts }); } catch { /* ignore */ }
          }, delay);
          t.unref?.();
        }
      }
    })();
  }

  // -- inline detail (extractProductDetailInline) -----------------------------

  async extractInlineDetail(allProducts, key, detailSelectors, galleryCfg, forceAll) {
    const out = { ok: false, opened: false, fields: 0, imgs: 0, vars: 0, error: '' };
    const p = allProducts[key];
    if (!isPlainObject(p)) return out;
    if (!p._list_image && String(p.image ?? '').trim() !== '') p._list_image = String(p.image).trim();
    if (!p.link) return out;
    out.opened = true;
    const dr = await fetchHtml(p.link, 10);
    if (!dr.ok) {
      out.error = String(dr.error ?? '').trim() || `HTTP ${parseInt(dr.code ?? 0, 10) || 0}`;
      return out;
    }
    out.ok = true;
    const doc = parseHtml(dr.html);
    const synth = String(dr.html).includes('data-snappshop-api-detail="1"')
      || String(dr.html).includes('data-digikala-api-detail="1"');
    const effGalleryCfg = galleryEffectiveCfgForUrl(galleryCfg, String(p.link ?? ''));
    const r = extractProductDetailFields(doc, String(p.link), String(dr.url ?? p.link), detailSelectors, effGalleryCfg, p, { forceAll, synth });
    out.fields = r.fields;
    out.imgs = parseInt(p.images_count ?? (Array.isArray(p.images) ? p.images.length : 0), 10) || 0;
    out.vars = Array.isArray(p.variations) ? p.variations.length : 0;
    return out;
  }

  // -- the big one: runBackendExtract ------------------------------------------

  async runExtract(opts) {
    const {
      profileKey: pkIn,
      trigger = 'manual',
      phase: phaseIn = 'all',
      forceAll = false,
      reservedQueueId = '',
      maxPagesOverride = -1,
      detailModeOverride = '',
      originTrigger = '',
      sliceSec = 0,
    } = opts;
    let phase = ['all', 'list', 'detail'].includes(phaseIn) ? phaseIn : 'all';
    const startedAt = this.now();
    const store = this.store;
    const cn = await store.loadConnections();

    const profiles0 = await store.loadProfiles();
    let profile = isPlainObject(profiles0[pkIn]) ? profiles0[pkIn] : null;
    const profileKey = String(pkIn ?? '');
    if (!profile && profileKey === basalamBestSellersProfileKey()) {
      // v10.793: seed the managed best-sellers profile on demand
      // (the collector lives in basalam.mjs) instead of erroring.
      try {
        const bbsSeed = await import('./basalam.mjs');
        profile = await bbsSeed.bbsEnsureManagedProfile(store);
      } catch { profile = null; }
      if (!profile) {
        await this.writeProgress({
          running: false, done: true, error: 'basalam_best_sellers_not_seeded', total: 0, current: 0,
          started_at: startedAt, recent_log: ['❌ پروفایل پرفروش‌های باسلام ساخته نشد'], total_log_count: 1,
        });
        return { ok: false, error: 'basalam_best_sellers_not_seeded', deferred: true };
      }
    }
    if (!profile) {
      await this.writeProgress({
        running: false, done: true, error: 'پروفایل یافت نشد', total: 0, current: 0,
        started_at: startedAt, recent_log: ['❌ پروفایل یافت نشد'], total_log_count: 1,
      });
      return { ok: false, error: 'پروفایل یافت نشد' };
    }

    const url = normalizeInputUrl(String(profile.url ?? ''));
    const isManagedBbs = profile.source === 'basalam_best_sellers' || Boolean(profile.best_sellers_managed)
      || url.toLowerCase().includes('s4_profile=best-sellers')
      || profileKey === basalamBestSellersProfileKey();
    const savedMaxPages = Math.max(0, parseInt(profile.pages ?? 0, 10) || 0);
    const pageSetting = maxPagesOverride >= 0 ? Math.max(0, maxPagesOverride) : savedMaxPages;
    const autoPageMode = pageSetting === 0;
    const maxPages = autoPageMode ? AUTO_MAX_PAGES : Math.max(1, pageSetting);
    const progressPageTarget = autoPageMode ? 0 : maxPages;
    const selectors = isPlainObject(profile.selectors) ? profile.selectors : {};
    let extractEngine = normalizeExtractionEngine(String(profile.extractionEngine ?? 'selectors'));
    if (isManagedBbs) extractEngine = 'basalam_api';
    if (isDigikalaUrl(url) && extractEngine === 'selectors' && !selectors.container) extractEngine = 'digikala_api';
    if (isBasalamUrlFor(url) && extractEngine === 'selectors' && !selectors.container) extractEngine = 'basalam_api';
    // Snappshop is API/URL-driven (apix + platform parsers keyed on the
    // host, like digikala/basalam above): a profile saved with the
    // default 'selectors' engine and no container must still start;
    // 'auto' routes to the platform parsers in parseListByEngine.
    // (v10.792 — was missing, so snappshop extracts died instantly
    // with 'سلکتورها ذخیره نشده'.)
    if (isSnappshopUrl(url) && extractEngine === 'selectors' && !selectors.container) extractEngine = 'auto';
    const pagType = String(profile.pagType ?? 'query_page');
    const pagVal = String(profile.pagVal ?? '');
    let detailSelectors = extractNormalizeDetailSelectors(profile.detailSelectors ?? {});
    if (!Object.keys(detailSelectors).length && extractEngine === 'digikala_api') {
      detailSelectors = digikalaDefaultDetailSelectors();
    }
    const detailExtractMode = normalizeDetailExtractMode(
      detailModeOverride !== '' ? detailModeOverride : String(profile.detailExtractMode ?? 'two_stage'));
    const detailConfigured = Object.keys(detailSelectors).length > 0 || isManagedBbs;
    const isResumeRun = reservedQueueId !== '' || Boolean(profile._extract_resume_req)
      || ['manual_resume', 'watchdog_resume', 'auto_resume', 'cron_resume'].includes(String(trigger));
    if (phase === 'list' && isResumeRun && profile._extract_want_detail && detailConfigured) phase = 'all';
    const wantDetailAfterList = ((phase === 'all' || (phase === 'detail' && profile._extract_want_detail)) && detailConfigured) ? 1 : 0;
    let detailSkippedNoSelectors = false;
    if (!isManagedBbs && !detailConfigured && phase === 'all') { phase = 'list'; detailSkippedNoSelectors = true; }
    if (!isManagedBbs && !detailConfigured && phase === 'detail') {
      detailSkippedNoSelectors = true;
      profile._extract_stage = 'complete';
      profile._extract_stage_at = this.now();
      profile._extract_resume_needed = 0;
      profile._extract_resume_phase = '';
      profile._extract_list_incomplete = false;
      profile._extract_resume_req = 0;
      await store.saveOneProfile(profileKey, profile);
      await this.writeProgress({
        running: false, done: true, skipped: true, detail_skip_why: 'no_detail_selectors',
        profile_key: profileKey, phase: 'list', total: 0, current: 0,
        started_at: startedAt, finished_at: this.now(),
        recent_log: ['⏭ مرحلهٔ دوم اجرا نشد — هیچ سلکتور جزئیات فعالی برای این پروفایل ذخیره نشده است'],
        total_log_count: 1,
      });
      if (reservedQueueId !== '') {
        await this.updateQueueRow(reservedQueueId, (e) => {
          e.status = 'done'; e.done_at = this.now(); e.updated_at = this.now();
          e.detail_skip_why = 'no_detail_selectors'; e.detail_total = 0; e.current = 0; e.total = 0;
          e.resumable = false; e.resume_needed = 0;
          return e;
        });
      }
      return {
        ok: true, skipped: true, detail_skipped: true, detail_skip_why: 'no_detail_selectors',
        phase: 'list', extracted: Array.isArray(profile.products) ? profile.products.length : 0,
      };
    }

    const prevProducts = Array.isArray(profile.products) ? profile.products : [];
    if (!validAbsoluteUrl(url)) {
      await this.writeProgress({
        running: false, done: true, error: 'URL نامعتبر', total: 0, current: 0,
        started_at: startedAt, recent_log: ['❌ URL نامعتبر'], total_log_count: 1,
      });
      return { ok: false, error: 'URL نامعتبر' };
    }
    if (!isManagedBbs) {
      if (phase === 'detail') {
        if (!Object.keys(detailSelectors).length) {
          await this.writeProgress({
            running: false, done: true, error: 'سلکتورِ جزئیات ذخیره نشده', total: 0, current: 0,
            started_at: startedAt, recent_log: ['❌ سلکتورِ جزئیات ذخیره نشده'], total_log_count: 1,
          });
          return { ok: false, error: 'سلکتورِ جزئیات ذخیره نشده' };
        }
      } else if (extractEngine === 'selectors' && !selectors.container) {
        await this.writeProgress({
          running: false, done: true, error: 'سلکتورها ذخیره نشده — ابتدا سلکتور بگذارید یا موتور Auto/Heuristic/Playwright/Selenium را انتخاب کنید',
          total: 0, current: 0, started_at: startedAt,
          recent_log: ['❌ سلکتورها ذخیره نشده — موتور فعلی به CSS selector نیاز دارد'], total_log_count: 1,
        });
        return { ok: false, error: 'سلکتورها ذخیره نشده' };
      }
    }

    let queueId = String(reservedQueueId ?? '').trim();
    if (queueId === '') queueId = `ex_${profileKey}_${this.now()}_${randomBytes(3).toString('hex')}`;

    // Concurrency slots (v10.792, PHP extract_task_concurrency pool):
    // up to extract_task_concurrency profiles extract in parallel; the
    // same profile never runs twice at once. Jobs launched by pump()
    // already own a slot (ownSlot) and skip the busy check.
    this._lastCn = cn;
    const ownSlot = this._slotForQueue(queueId);
    const busySlot = this._slotForProfile(profileKey);
    if ((!ownSlot && busySlot) || (!ownSlot && this.runningMap.size >= extractConcurrencyOf(cn))) {
      await this.rememberRetryableCheckpoint(profileKey, phase, busySlot ? 'extract_lock_busy' : 'extract_concurrency_full');
      return {
        ok: false, retryable: true, resume_needed: true, queued: true,
        error: 'استخراجِ دیگری در حال اجراست', locked: true, phase, profile_key: profileKey,
        queue_id: reservedQueueId, retry_reason: busySlot ? 'extract_lock_busy' : 'extract_concurrency_full',
        busy_queue_id: (busySlot || ownSlot || {}).queueId ?? '',
      };
    }
    if (!ownSlot) {
      this.runningMap.set(queueId, { queueId, profileKey, startedAt, beatAt: this.now() });
      this._syncRunningCompat();
    }
    await this.lockBeat(queueId, profileKey);

    const releaseLock = async () => {
      this._releaseSlot(queueId);
    };

    try {
      // Stop recheck after taking the slot.
      if (await this.stopRequested(queueId, false)) {
        await releaseLock();
        return { ok: false, cancelled: true, queue_id: queueId, error: 'stopped_by_user' };
      }

      let queue = await this.readQueue();
      let resumeRowIndex = -1;
      if (reservedQueueId !== '') {
        queue.entries.forEach((e, i) => {
          if (e && e.id === queueId && e.profile_key === profileKey) resumeRowIndex = i;
        });
      }
      const reuseQueueRow = resumeRowIndex >= 0;

      // Dedup: same profile already queued/running (not for detail phase).
      const dedupOn = !Object.prototype.hasOwnProperty.call(cn, 'queue_dedup') || !phpEmpty(cn.queue_dedup);
      if (dedupOn && phase !== 'detail' && !reuseQueueRow) {
        const dup = queue.entries.find((e) => e && e.profile_key === profileKey
          && ['running', 'waiting', 'paused'].includes(String(e.status ?? ''))
          && !queueRowStale(e, cn, this.now()));
        if (dup) {
          const msg = `این پروفایل هم‌اکنون در صف استخراج است (${dup.status ?? ''})`;
          await this.writeProgress({
            running: false, done: true, error: msg, total: 0, current: 0,
            started_at: startedAt, recent_log: [`⏭ ${msg}`], total_log_count: 1,
          });
          await releaseLock();
          return { ok: false, error: msg, duplicate: true, queue_id: dup.id ?? '' };
        }
        // Close dead rows for this profile.
        let dirty = false;
        for (const e of queue.entries) {
          if (e && e.profile_key === profileKey && e.status === 'running' && queueRowStale(e, cn, this.now())) {
            e.status = 'failed';
            e.error = `بی‌حرکت ماند (${this.now() - queueRowIdleBase(e)} ثانیه) — اجرای تازه جایش را گرفت`;
            e.done_at = this.now();
            dirty = true;
          }
        }
        if (dirty) await this.writeQueue(queue);
      }

      const rowOrigin = extractNormalizeOriginTrigger(originTrigger, trigger);
      const runRow = {
        id: queueId, status: 'running', profile_key: profileKey, url,
        profile_name: profile.name ?? profileKey, products_count: 0, total: 0, current: 0,
        new: 0, price_changed: 0, removed: 0, unchanged: 0,
        trigger, origin_trigger: rowOrigin, phase,
        sync_stage: ['manual_sync', 'periodic_sync'].includes(String(trigger)),
        updated_at: this.now(), segment_started_at: this.now(),
      };
      queue = await this.readQueue();
      if (reuseQueueRow) {
        const oldRow = isPlainObject(queue.entries[resumeRowIndex]) ? { ...queue.entries[resumeRowIndex] } : {};
        const mergedRow = { ...oldRow, ...runRow };
        mergedRow.started_at = parseInt(oldRow.started_at ?? this.now(), 10) || this.now();
        mergedRow.resume_count = (parseInt(oldRow.resume_count ?? 0, 10) || 0) + 1;
        for (const k of ['products_count', 'total', 'current', 'new', 'price_changed', 'removed', 'unchanged']) {
          if (Object.prototype.hasOwnProperty.call(oldRow, k)) mergedRow[k] = oldRow[k];
        }
        mergedRow.resuming = true;
        mergedRow.resumable = true;
        mergedRow.error = '';
        delete mergedRow.done_at;
        delete mergedRow.stopped_by_user;
        delete mergedRow.cron_resume_pending;
        if (rowOrigin === 'background') {
          mergedRow.origin_trigger = extractNormalizeOriginTrigger(String(oldRow.origin_trigger ?? ''), String(oldRow.trigger ?? ''));
        }
        queue.entries[resumeRowIndex] = mergedRow;
      } else {
        runRow.started_at = this.now();
        queue.entries.push(runRow);
      }
      await this.writeQueue(queue);

      const livePrevMap = extractPrevMap(profile);
      const resumeHint = Boolean(profile._extract_list_incomplete || profile._extract_resume_req)
        || ['manual_resume', 'watchdog_resume', 'auto_resume', 'cron_resume'].includes(String(trigger));
      const startLogs = [
        resumeHint ? '⏯ ادامهٔ استخراج بک‌اند…' : '⏳ شروع استخراج بک‌اند...',
        `⚙ موتور استخراج: ${engineLabelFa(extractEngine)}`,
        autoPageMode
          ? '📄 هدف این اجرا: خودکار تا آخرین صفحهٔ واقعی'
          : `📄 هدف این اجرا: ${maxPages} صفحه${maxPagesOverride >= 0 ? ' (snapshot صف)' : ' (پروفایل ذخیره‌شده)'}`,
      ];
      await this.writeProgress({
        running: true, done: false, max_pages: pageSetting,
        page_mode: autoPageMode ? 'auto' : 'fixed',
        total: phase === 'detail' ? 0 : progressPageTarget, current: 0,
        started_at: startedAt, queue_id: queueId, recent_log: startLogs,
        total_log_count: startLogs.length, extracted: 0, new: 0, price_changed: 0,
        removed: 0, unchanged: 0, price_up: 0, price_down: 0,
        url, profile_name: profile.name ?? profileKey,
      });

      if (isManagedBbs) {
        // v10.793: real collector — bbsExtract discovers pages via the
        // Basalam search API (sorted by sales); bbsMergeProducts
        // merges them into the managed profile. Replaces the
        // not-ported error from earlier stages.
        const bbsLogs = [];
        let bbsResult = null;
        try {
          const bbs = await import('./basalam.mjs');
          await bbs.bbsEnsureManagedProfile(store);
          bbsResult = await bbs.bbsExtract(store, cn, profile, {
            maxPages: pageSetting,
            log: (m) => {
              bbsLogs.push(String(m));
              // v10.804: heartbeat — page retries can take ~70s; without
              // progress writes the stall watchdog pauses the row
              // mid-retry ("stalled before products", live evidence).
              void this.writeProgress({
                running: true, done: false, error: '',
                total: 0, current: 0, started_at: startedAt,
                last_progress_ts: this.now(), queue_id: queueId, profile_key: profileKey,
                recent_log: [...bbsLogs].slice(-30), total_log_count: bbsLogs.length,
                extracted: 0, products_saved: false,
              }).catch(() => {});
            },
          });
          if (bbsResult && bbsResult.ok) {
            const mapped = Object.values(bbsResult.products || {});
            if (mapped.length) await bbs.bbsMergeProducts(store, mapped);
            bbsResult.saved_count = mapped.length;
          }
        } catch (err) {
          bbsResult = { ok: false, error: String(err?.message || err) };
        }
        if (!bbsResult || !bbsResult.ok) {
          const bbsErr = String(bbsResult?.error || 'خطای دریافت پرفروش‌های باسلام');
          await this.writeProgress({
            running: false, done: true, error: bbsErr,
            total: 0, current: 0, started_at: startedAt, finished_at: this.now(),
            last_progress_ts: this.now(), queue_id: queueId, profile_key: profileKey,
            recent_log: [...bbsLogs, `❌ ${bbsErr}`],
            total_log_count: bbsLogs.length + 1, extracted: 0, products_saved: false,
          });
          await this.updateQueueRow(queueId, (e) => {
            e.status = 'failed'; e.error = bbsErr;
            e.done_at = this.now(); e.updated_at = this.now();
            return e;
          });
          await releaseLock();
          return { ok: false, queue_id: queueId, error: bbsErr, profile_key: profileKey };
        }
        const savedCount = parseInt(bbsResult.saved_count ?? 0, 10) || 0;
        await this.writeProgress({
          running: false, done: true, error: '',
          total: savedCount, current: savedCount,
          started_at: startedAt, finished_at: this.now(),
          last_progress_ts: this.now(), queue_id: queueId, profile_key: profileKey,
          recent_log: [...bbsLogs, `🏆 پرفروش‌های باسلام: ${savedCount} محصول به‌روز شد`],
          total_log_count: bbsLogs.length + 1, extracted: savedCount, products_saved: true,
        });
        await this.updateQueueRow(queueId, (e) => {
          e.status = 'done'; e.done_at = this.now(); e.updated_at = this.now();
          e.run_extracted = savedCount; e.products_count = savedCount;
          return e;
        });
        await releaseLock();
        return { ok: true, queue_id: queueId, profile_key: profileKey, extracted: savedCount, products_saved: true };
      }

      // Previous products map (valid rows only for the baseline).
      const prevByKey = {};
      let invalidOld = 0;
      for (const entry of prevProducts) {
        let k = null; let v = null;
        if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'string') { k = entry[0]; v = entry[1]; }
        else if (isPlainObject(entry)) { k = String(entry.key ?? ''); v = entry; }
        if (k === null || !isPlainObject(v)) { invalidOld++; continue; }
        if (!extractedProductIsValid(v)) { invalidOld++; continue; }
        prevByKey[k] = v;
      }

      let allProducts = {};
      const seenKeys = {};
      let nextUrl = null;
      let totalPages = 0;
      let fetchFail = '';
      const pageEvidence = [];
      const uniqueUrls = {};
      const uniqueIds = {};
      let listStopReason = '';
      let listNaturalEnd = false;
      let lastFetchedListPage = 0;
      let noFreshStreak = 0;
      const noFreshLimit = isEmallsUrl(url) ? 5 : 3;
      let stoppedByEarlySignal = false;
      let lastGoodListPage = 0;
      let hadListFetchErrors = false;
      let knownApiTotalPages = 0;
      let maxSnapItemsPerPage = 0; // v10.797: largest apix page size seen (for total-items -> pages derivation)
      let snapProbedBeyondTotal = false; // v10.797: continued past the API-reported total_pages
      // v10.817: Snappshop minimum-products gate — below the target
      // (snap_apix.min_products_before_complete, default 4000, 0 = off),
      // natural-end signals only advance a bounded probe streak and
      // extraction keeps probing instead of completing early.
      const snapCfgInit = snapApixNormalizeCfg(cn?.snap_apix);
      const snapMinProducts = snapCfgInit.enabled ? snapCfgInit.min_products_before_complete : 0;
      const SNAP_END_PROBE_LIMIT = 30;
      let snapEndProbeStreak = 0;
      const snapBelowMin = () => snapMinProducts > 0 && Object.keys(allProducts).length < snapMinProducts;
      const snapIsSource = (r) => Boolean(r && (r.snappshop_api || parseInt(r.snappshop_total_pages ?? 0, 10) > 0 || parseInt(r.snappshop_pagination_total ?? 0, 10) > 0 || extractEngine === 'snappshop_api'));
      let listReachedLastPage = false;
      let diag = null;
      const detailSuppliesPrice = Boolean(wantDetailAfterList && detailSelectors.price && !selectors.price);
      const pkFinal = profileKey !== '' ? profileKey : profileKey(url);
      const oldDetailCycle = String(profile._extract_detail_cycle ?? '').trim();
      const oldStage = String(profile._extract_stage ?? '');
      const detailCycle = (phase === 'detail' && ['detail', 'stopped'].includes(oldStage) && oldDetailCycle !== '')
        ? oldDetailCycle
        : `dc_${this.now()}_${md5hexOf(queueId).slice(0, 8)}`;
      const galleryCfg = galleryEffectiveCfgForUrl(galleryNormalizeCfg(profile.gallery ?? []), url);
      const wantKeys = Object.keys(detailSelectors).filter((f) => !phpEmpty(detailSelectors[f]));

      const evidenceSummary = (reason = '', natural = false, identities = false) =>
        extractListEvidenceSummary(pageEvidence, seenKeys, uniqueUrls, uniqueIds, reason, natural, maxPages, autoPageMode, identities);
      const recordEvidence = (page, requestedUrl, response, rows = {}, newCount = 0) => {
        for (const row of Object.values(rows || {})) {
          if (!isPlainObject(row)) continue;
          const identity = extractListEvidenceIdentity(row);
          if (identity.url) uniqueUrls[identity.url] = 1;
          if (identity.id) uniqueIds[identity.id] = 1;
        }
        const rr = response || {};
        pageEvidence.push({
          page: Math.max(0, page),
          requested_url: cpSlice(String(requestedUrl ?? ''), 0, 500),
          final_url: cpSlice(String(rr.url ?? requestedUrl), 0, 500),
          ok: Boolean(rr.ok),
          code: parseInt(rr.code ?? 0, 10) || 0,
          mode: String(rr.mode ?? ''),
          error: cpSlice(String(rr.error ?? ''), 0, 240),
          bytes: String(rr.html ?? '').length,
          parsed_count: Object.keys(rows || {}).length,
          new_count: Math.max(0, newCount),
          api_total_pages: Math.max(parseInt(rr.snappshop_total_pages ?? 0, 10) || 0, parseInt(rr.digikala_total_pages ?? 0, 10) || 0),
          api_total_items: parseInt(rr.snappshop_pagination_total ?? 0, 10) || 0,
          api_items_count: parseInt(rr.snappshop_items_count ?? 0, 10) || 0,
          api_raw_rows_count: Math.max(parseInt(rr.snappshop_raw_rows_count ?? 0, 10) || 0, parseInt(rr.digikala_raw_rows_count ?? 0, 10) || 0),
          api_exceeded_total_pages: Boolean(rr.snappshop_exceeded_total_pages || rr.digikala_exceeded_total_pages),
          api_end: Boolean(rr.snappshop_end_of_pages || rr.digikala_end_of_pages),
          api_end_basis: String(rr.snappshop_end_basis ?? rr.digikala_end_basis ?? ''),
          api_url: cpSlice(String(rr.snappshop_api ?? rr.digikala_api ?? ''), 0, 500),
          api_via: String(rr.snappshop_api_via ?? rr.digikala_api_via ?? ''),
          jina_product_count: parseInt(rr.jina_product_count ?? 0, 10) || 0,
        });
        lastFetchedListPage = Math.max(lastFetchedListPage, Math.max(0, page));
      };

      // Budgets.
      // v10.801: apix rate-limits bursts — floor the pause for the
      // snappshop engine so parallel profiles do not trip 429s.
      const pagePauseMs = Math.max(0, Math.min(5000, extractEngine === 'snappshop_api'
        ? Math.max(300, parseInt(cn.extract_page_pause_ms ?? 80, 10) || 0)
        : (parseInt(cn.extract_page_pause_ms ?? 80, 10) || 0)));
      let listDeadline = 0;
      let listResume = false;
      let startPage = 1;

      if (phase !== 'detail') {
        const inc = extractListShouldResume(profile, String(trigger));
        if (inc) {
          const staged = await this.loadStagingPayload(pkFinal);
          const hasStaged = Object.keys(staged.products).length > 0;
          const resumeReq = Boolean(profile._extract_resume_req)
            || ['manual_resume', 'watchdog_resume', 'auto_resume', 'cron_resume'].includes(String(trigger));
          if (hasStaged && (phase === 'all' || phase === 'list')) {
            startPage = extractResumeStartPage(profile);
            if (!phpEmpty(profile._extract_resume_from)) {
              const rf = parseInt(profile._extract_resume_from, 10) || 0;
              if (rf > 0) startPage = Math.max(1, rf);
            }
            lastGoodListPage = Math.max(0, startPage - 1);
            if (startPage > 1 || resumeReq) {
              listResume = true;
              allProducts = staged.products;
              for (const k of Object.keys(allProducts)) seenKeys[k] = 1;
              nextUrl = String(profile._extract_list_next_url ?? '').trim() || null;
            }
          }
        } else {
          await this.clearStaging(pkFinal);
        }
        let listBudget = parseInt(cn.list_budget_sec ?? 0, 10) || 0;
        if (listBudget <= 0) listBudget = 900;
        listBudget = Math.max(40, Math.min(3600, listBudget));
        if (sliceSec > 0) listBudget = Math.max(20, Math.min(listBudget, sliceSec));
        listDeadline = this.now() + listBudget;
      }

      if (phase === 'detail') {
        const stagedPl = (oldDetailCycle !== '' && ['detail', 'list_done', 'stopped'].includes(oldStage))
          ? await this.loadStagingPayload(pkFinal)
          : { products: {}, stage_cycle: '' };
        if (Object.keys(stagedPl.products).length && String(stagedPl.stage_cycle ?? '') === oldDetailCycle) {
          allProducts = stagedPl.products;
        } else {
          allProducts = structuredClone(prevByKey);
        }
        for (const k of Object.keys(allProducts)) seenKeys[k] = 1;
        if (!Object.keys(allProducts).length) {
          await this.writeProgress({
            running: false, done: true, total: 0, current: 0, started_at: startedAt,
            last_progress_ts: this.now(), queue_id: queueId,
            recent_log: ['⏭ محصولی برای گرفتن جزئیات نیست — اول استخراج فهرست را اجرا کنید'],
            total_log_count: 1, extracted: 0, products_saved: false,
          });
          await this.updateQueueRow(queueId, (e) => {
            e.status = 'done'; e.done_at = this.now(); e.products_count = 0;
            e.detail_skip_why = 'no_products'; e.detail_total = 0; e.detail_no_link = 0; e.detail_already = 0;
            return e;
          });
          await releaseLock();
          return { ok: true, queue_id: queueId, extracted: 0, phase: 'detail', note: 'فهرستی وجود ندارد' };
        }
      }

      if (listResume && startPage > 1) {
        await this.writeProgress({
          running: true, done: false, total: progressPageTarget, current: startPage,
          started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
          recent_log: [
            `▶️ ادامهٔ استخراج از صفحه ${startPage} (یک صفحه قبل از محل گیر)`,
            `   • محصولات حفظ‌شده: ${Object.keys(allProducts).length}`,
          ],
          total_log_count: 2, extracted: Object.keys(allProducts).length,
          page: startPage, resuming: true, resume_from: startPage,
        });
      }

      // Inline-detail counters.
      let inlineDetailDone = 0;
      let inlineDetailOk = 0;
      let inlineDetailFail = 0;
      let inlineDetailFields = 0;
      let inlineGalleryFound = 0;
      let inlineGalleryImgs = 0;
      let inlineVarFound = 0;
      let pageFailStreak = 0;

      // ---------------- list loop ----------------
      for (let page = startPage; phase !== 'detail' && page <= maxPages; page++) {
        if (await this.stopRequested(queueId, true)) {
          await this.saveListStaging(pkFinal, allProducts, {
            _extract_stage: 'stopped', _extract_stage_at: this.now(),
            _extract_list_evidence: evidenceSummary('user_stop', false),
            _extract_resume_phase: 'list', _extract_list_incomplete: true,
            _extract_list_page_try: page, _extract_list_page_ok: Math.max(0, page - 1),
            _extract_resume_from: Math.max(1, page - 1),
            _extract_list_next_url: nextUrl || '', _extract_list_last_url: '',
          });
          await this.writeProgress({
            running: false, done: false, cancelled: true, stopped: true, partial: true, products_saved: false,
            resumable: true, resume_phase: 'list', total: Object.keys(allProducts).length,
            current: page, page, list_evidence: evidenceSummary('user_stop', false),
            started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, profile_key: pkFinal,
            recent_log: ['⏹ توقف کاربر پیش از آخرین صفحه — نتایج قبلی دست‌نخورده ماند', `   • ${Object.keys(allProducts).length} محصول در حافظهٔ موقت ادامه نگهداری شد`],
            total_log_count: 2, extracted: Object.keys(allProducts).length,
          });
          await this.updateQueueRow(queueId, (e) => {
            e.status = 'paused'; e.done_at = this.now(); e.paused_at = this.now(); e.updated_at = this.now();
            e.resumable = true; e.resume_needed = 1; e.partial = true; e.stopped_by_user = true;
            e.resume_phase = 'list'; e.resume_page = Math.max(1, page - 1);
            e.products_count = Object.keys(allProducts).length;
            e.list_evidence = evidenceSummary('user_stop', false);
            e.error = 'با دکمهٔ توقف متوقف شد؛ checkpoint حفظ شد';
            delete e.stop_requested; delete e.stop_requested_at;
            return e;
          });
          await releaseLock();
          return { ok: false, queue_id: queueId, cancelled: true, extracted: Object.keys(allProducts).length, partial: true, resume_needed: true, error: 'extraction_stopped_by_user', products_saved: false };
        }

        if (listDeadline > 0 && page > startPage && this.now() >= listDeadline && Object.keys(allProducts).length > 0) {
          await this.saveListStaging(pkFinal, allProducts, {
            _extract_stage: 'list', _extract_stage_at: this.now(),
            _extract_list_evidence: evidenceSummary('time_budget', false),
            _extract_want_detail: wantDetailAfterList,
            _extract_list_incomplete: true,
            _extract_list_page_ok: Math.max(0, page - 1),
            _extract_list_page_try: page,
            _extract_list_next_url: nextUrl || '', _extract_list_last_url: '',
            _extract_resume_from: Math.max(1, page),
          });
          await this.writeProgress({
            running: false, done: false, paused: true, ran_out: true, resume_needed: true, resumable: true, products_saved: false,
            resume_page: Math.max(1, page), total: progressPageTarget, current: page,
            list_evidence: evidenceSummary('time_budget', false), started_at: startedAt,
            last_progress_ts: this.now(), queue_id: queueId, extracted: Object.keys(allProducts).length,
            recent_log: [
              `⏸ سقف زمانی فهرست — ادامه از صفحه ${Math.max(1, page)}`,
              `   • ${Object.keys(allProducts).length} محصول در حافظهٔ مرحله‌ای نگه داشته شد (نتایج قبلی دست‌نخورده است)`,
              '   • پس از رسیدن به پایان آخرین صفحه، محصولات نهایی ثبت می‌شوند',
            ],
            total_log_count: 3, page, profile_key: pkFinal,
          });
          await this.updateQueueRow(queueId, (e) => {
            e.status = 'paused'; e.paused_at = this.now(); e.updated_at = this.now();
            delete e.done_at;
            e.resumable = true; e.resume_needed = 1; e.resume_phase = 'list'; e.resume_page = Math.max(1, page);
            e.products_count = Object.keys(allProducts).length;
            e.list_evidence = evidenceSummary('time_budget', false);
            e.error = `سقف زمانی — ادامه از صفحه ${Math.max(1, page)}`;
            return e;
          });
          await releaseLock();
          return { ok: false, queue_id: queueId, extracted: Object.keys(allProducts).length, ran_out: true, resume_needed: true, resume_page: Math.max(1, page), partial: true, error: 'list_time_budget_exhausted', products_saved: false, profile_key: pkFinal };
        }

        await this.saveListStaging(pkFinal, null, {
          _extract_stage: 'list', _extract_stage_at: this.now(),
          _extract_list_incomplete: true, _extract_list_page_try: page,
        });

        let pageUrl;
        if (extractEngine === 'basalam_api') {
          if (page === 1) pageUrl = url;
          else if (nextUrl) pageUrl = nextUrl;
          else {
            if (Object.keys(allProducts).length > 0) { totalPages = Math.max(1, page - 1); listStopReason = 'basalam_cursor_missing'; listNaturalEnd = false; }
            else listStopReason = 'basalam_cursor_missing';
            break;
          }
        } else if (page === 1) pageUrl = url;
        else if (pagType === 'next_selector' && nextUrl) pageUrl = nextUrl;
        else if (pagType === 'next_selector' && !nextUrl) { listStopReason = 'next_selector_missing'; listNaturalEnd = false; break; }
        else pageUrl = buildPageUrlCustom(url, url, page, pagType, pagVal);

        if (listResume && page === startPage && (pagType === 'next_selector' || extractEngine === 'basalam_api')) {
          const savedNext = String(profile[extractEngine === 'basalam_api' ? '_extract_list_next_url' : '_extract_list_last_url'] ?? '').trim();
          if (savedNext !== '') pageUrl = savedNext;
        }

        try { snapApixSetConfig(snapApixNormalizeCfg(cn?.snap_apix)); } catch { /* ignore */ }
        let res = await fetchHtmlForEngine(pageUrl, 20, extractEngine, selectors, cn);
        if (extractEngine === 'basalam_api' && Object.prototype.hasOwnProperty.call(res, 'basalam_next_url')) {
          nextUrl = String(res.basalam_next_url ?? '').trim() || null;
        }
        totalPages = page;
        const finUrl = String(res.url ?? '');
        const finNote = (finUrl !== '' && finUrl.replace(/\/+$/, '') !== String(pageUrl).replace(/\/+$/, '')) ? `  ← نهایی: ${finUrl}` : '';
        const logs = [`📄 صفحه ${page}: ${res.ok ? '✓' : '✗'} (HTTP ${parseInt(res.code ?? 0, 10) || 0}) — ${pageUrl}${finNote}`];

        // v10.808: automated-access soft block — long same-page rests
        // (fetch layer already cooled the edge + rotated the guest
        // token); these rests do not burn page-failure strikes. When
        // rests exhaust, the generic page_fetch_error path below is
        // primed (pageFailStreak=1 -> 2) into the resumable pause.
        // Runs AFTER the page log line above and BEFORE the ride-out
        // loop, so exhausted rests still fail cleanly on this page.
        if (res && res.softBlock && !res.ok) {
          const snapCfg = snapApixNormalizeCfg(cn?.snap_apix);
          let softRests = 0;
          while (res && res.softBlock && !res.ok && snapCfg.enabled && softRests < snapCfg.softblock_max_rests) {
            softRests++;
            const restSec = snapCfg.softblock_rest_seconds;
            logs.push(`🧊 مسدودی خودکار اسنپ‌شاپ در صفحهٔ ${page} — ${restSec}ث استراحت و تلاش مجدد (${softRests}/${snapCfg.softblock_max_rests})`);
            let leftSec = restSec;
            while (leftSec > 0) {
              const stepSec = Math.min(5, leftSec);
              await sleep(stepSec * 1000);
              leftSec -= stepSec;
              try { await this.lockBeat(queueId, pkFinal); } catch { /* ignore */ }
              try {
                await this.writeProgress({
                  running: true, done: false, products_saved: false, total: progressPageTarget,
                  current: page, started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
                  recent_log: logs, total_log_count: page,
                  extracted: Object.keys(allProducts).length, page, page_ok: false,
                  profile_key: pkFinal,
                });
              } catch { /* ignore */ }
            }
            res = await fetchHtmlForEngine(pageUrl, 20, extractEngine, selectors, cn);
            if (extractEngine === 'basalam_api' && Object.prototype.hasOwnProperty.call(res, 'basalam_next_url')) {
              nextUrl = String(res.basalam_next_url ?? '').trim() || null;
            }
            if (res && res.ok) { logs.push(`✅ پس از استراحت، صفحهٔ ${page} باز شد`); break; }
            logs.push(`📄 صفحه ${page}: تلاش پس از استراحت ${softRests} — ${res.ok ? '✓' : '✗'} (HTTP ${parseInt(res.code ?? 0, 10) || 0})`);
            logs[0] = String(logs[logs.length - 1]); // keep the head line fresh
          }
          if (res && res.softBlock && !res.ok) {
            logs.push(`🧊 مسدودی خودکار اسنپ‌شاپ پس از ${softRests} استراحت پابرجاست — توقف امن و ادامه از همین صفحه`);
            pageFailStreak = 1;
          }
        }

        // v10.801: ride out rate-limit bursts (429/403/425/408) on the same
        // page with sleeps — do not count them as strikes toward a
        // pause (the old loop paused after 2 strikes, auto-resumed
        // seconds later, and hammered the limiter forever).
        for (let rlAttempt = 1; rlAttempt <= 3
          && !(res && res.softBlock) // v10.808: soft-block already took long rests — short ride-outs would re-ban
          && (parseInt(res.code ?? 0, 10) === 429 || parseInt(res.code ?? 0, 10) === 403 || parseInt(res.code ?? 0, 10) === 425 || parseInt(res.code ?? 0, 10) === 408); rlAttempt++) {
          const waitMs = Math.min(15000, 1500 * (2 ** (rlAttempt - 1)) + Math.floor(Math.random() * 500));
          logs.push(`⏳ صفحهٔ ${page} با HTTP ${parseInt(res.code, 10)} رد شد — ${Math.round(waitMs / 100) / 10}ث صبر و تلاش مجدد (${rlAttempt}/۳)`);
          await sleep(waitMs);
          res = await fetchHtmlForEngine(pageUrl, 20, extractEngine, selectors, cn);
          if (extractEngine === 'basalam_api' && Object.prototype.hasOwnProperty.call(res, 'basalam_next_url')) {
            nextUrl = String(res.basalam_next_url ?? '').trim() || null;
          }
        }

        if (!res.ok) {
          logs.push(`❌ خطا: ${cpSlice(String(res.error ?? 'HTTP error'), 0, 80)}`);
          const httpCode = parseInt(res.code ?? 0, 10) || 0;
          if (page > 1 && Object.keys(allProducts).length > 0 && snapBelowMin() && snapIsSource(res)
            && snapEndProbeStreak < SNAP_END_PROBE_LIMIT
            && ([404, 410].includes(httpCode)
              || (snapProbedBeyondTotal && knownApiTotalPages > 0 && page > knownApiTotalPages))) {
            // v10.817: below the Snappshop minimum — this page would
            // otherwise read as the end; keep probing (bounded streak).
            snapEndProbeStreak++;
            recordEvidence(page, pageUrl, res, {}, 0);
            logs.push(`🔎 صفحهٔ ${page} باز نشد/پایان بود اما هنوز ${Object.keys(allProducts).length} محصول از حداقل ${snapMinProducts} کمتر است — پایان اعلام نمی‌شود و کاوش ادامه دارد (${snapEndProbeStreak}/${SNAP_END_PROBE_LIMIT})`);
            await this.writeProgress({
              running: true, done: false, products_saved: false, total: progressPageTarget,
              current: page, started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
              recent_log: logs, total_log_count: page + 1,
              extracted: Object.keys(allProducts).length, page, page_ok: false,
              resumable: true, resume_page: page, profile_key: pkFinal,
            });
            if (pagePauseMs > 0) await sleep(pagePauseMs);
            continue;
          }
          if (page > 1 && Object.keys(allProducts).length > 0 && [404, 410].includes(httpCode)) {
            listStopReason = `http_terminal_${httpCode}`;
            listNaturalEnd = true;
            totalPages = Math.max(1, page - 1);
            recordEvidence(page, pageUrl, { ...res, ok: true }, {}, 0);
            listReachedLastPage = true;
            if (page < maxPages) stoppedByEarlySignal = true;
            logs.push(`🏁 HTTP ${httpCode} در صفحهٔ ${page} — صفحهٔ قبلی آخرین صفحه بود؛ استخراج کامل است.`);
            await this.updateQueueRow(queueId, (e) => {
              e.pag_stop_reason = `پایان طبیعی صفحه‌بندی: HTTP ${httpCode} در صفحهٔ ${page}`;
              e.pag_stop_url = pageUrl; e.resumable = false; e.resume_page = 0;
              return e;
            });
            await this.writeProgress({
              running: true, done: false, total: progressPageTarget, current: totalPages,
              started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, recent_log: logs,
              total_log_count: page + 1, extracted: Object.keys(allProducts).length,
              page: totalPages, page_ok: true, resumable: false, resume_page: 0,
              natural_end: true, profile_key: pkFinal,
            });
            break;
          }
          if (page > 1 && Object.keys(allProducts).length > 0 && snapProbedBeyondTotal
            && knownApiTotalPages > 0 && page > knownApiTotalPages) {
            // v10.797: probing past the reported apix total hit a
            // dead page (empty/error) — the probed range is complete.
            listStopReason = 'api_total_pages';
            listNaturalEnd = true;
            totalPages = Math.max(1, lastGoodListPage || page - 1);
            recordEvidence(page, pageUrl, { ...res, ok: true }, {}, 0);
            listReachedLastPage = true;
            logs.push(`🏁 صفحهٔ ${page} فراتر از سقف گزارش‌شدهٔ API باز نشد (${cpSlice(String(res.error ?? `HTTP ${httpCode}`), 0, 60)}) — پایان طبیعی اسنپ‌شاپ در صفحهٔ ${totalPages} تلقی شد.`);
            await this.updateQueueRow(queueId, (e) => {
              e.pag_stop_reason = `پایان طبیعی صفحه‌بندی اسنپ‌شاپ در صفحهٔ ${totalPages} (فراتر از سقف گزارش‌شدهٔ API)`;
              e.pag_stop_url = pageUrl; e.resumable = false; e.resume_page = 0;
              return e;
            });
            await this.writeProgress({
              running: true, done: false, total: progressPageTarget, current: totalPages,
              started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, recent_log: logs,
              total_log_count: page + 1, extracted: Object.keys(allProducts).length,
              page: totalPages, page_ok: true, resumable: false, resume_page: 0,
              natural_end: true, profile_key: pkFinal,
            });
            break;
          }
          recordEvidence(page, pageUrl, res, {}, 0);
          listStopReason = 'page_fetch_error';
          listNaturalEnd = false;
          hadListFetchErrors = true;
          if (page === 1) fetchFail = `صفحهٔ اول باز نشد: ${cpSlice(String(res.error ?? `HTTP ${httpCode}`), 0, 60)}`;
          await this.lockBeat(queueId, pkFinal);
          if (page > 1 && Object.keys(allProducts).length > 0) {
            const rpF = Math.max(1, page - 1);
            await this.saveListStaging(pkFinal, allProducts, {
              _extract_stage: 'list', _extract_stage_at: this.now(),
              _extract_list_incomplete: true, _extract_list_page_try: page,
              _extract_list_page_ok: rpF, _extract_resume_from: rpF,
              _extract_list_last_url: pageUrl,
            });
          }
          pageFailStreak++;
          await this.writeProgress({
            running: true, done: false, products_saved: false, total: progressPageTarget,
            current: page, list_evidence: evidenceSummary('page_fetch_error', false),
            started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
            recent_log: logs, total_log_count: page,
            extracted: Object.keys(allProducts).length, page, page_ok: false,
            resumable: page > 1, resume_page: Math.max(1, page - 1),
          });
          if (page === 1) break;
          if (pageFailStreak >= 2 && Object.keys(allProducts).length > 0) {
            const rpF = Math.max(1, page - 1);
            await this.writeProgress({
              running: false, done: false, paused: true, resume_needed: true, products_saved: false,
              error: 'صفحات متوالی باز نشد', list_evidence: evidenceSummary('page_fetch_error', false),
              resumable: true, resume_page: rpF, extracted: Object.keys(allProducts).length,
              page, queue_id: queueId, started_at: startedAt, last_progress_ts: this.now(),
              recent_log: [...logs, `⏸ دو صفحه پشت‌سرهم شکست — نتایج قبلی دست‌نخورده ماند؛ ادامه از صفحه ${rpF}`],
              total_log_count: page + 1, profile_key: pkFinal,
            });
            await this.updateQueueRow(queueId, (e) => {
              e.status = 'paused'; e.done_at = this.now(); e.paused_at = this.now(); e.updated_at = this.now();
              e.resumable = true; e.resume_needed = 1; e.resume_phase = 'list'; e.resume_page = rpF;
              e.products_count = Object.keys(allProducts).length;
              e.list_evidence = evidenceSummary('page_fetch_error', false);
              e.error = `صفحه باز نشد — ادامه از ${rpF}`;
              return e;
            });
            await releaseLock();
            return { ok: false, queue_id: queueId, extracted: Object.keys(allProducts).length, partial: true, resume_needed: true, resume_page: rpF, error: 'list_page_fetch_failed', products_saved: false, profile_key: pkFinal };
          }
          continue;
        }
        pageFailStreak = 0;

        if (page > 1 && Object.keys(allProducts).length > 0 && res.snappshop_end_of_pages && !res.digikala_end_of_pages
          && (parseInt(res.jina_product_count ?? 0, 10) || 0) === 0
          && snapBelowMin() && snapEndProbeStreak < SNAP_END_PROBE_LIMIT) {
          // v10.817: below the Snappshop minimum — ignore the end signal for now.
          snapEndProbeStreak++;
          recordEvidence(page, pageUrl, { ...res, ok: true }, {}, 0);
          logs.push(`🔎 اسنپ‌شاپ پایان صفحه‌بندی اعلام کرد اما هنوز ${Object.keys(allProducts).length} محصول از حداقل ${snapMinProducts} کمتر است — پایان اعلام نمی‌شود و صفحهٔ بعد کاوش می‌شود (${snapEndProbeStreak}/${SNAP_END_PROBE_LIMIT})`);
          await this.writeProgress({
            running: true, done: false, total: progressPageTarget, current: page,
            started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
            recent_log: logs, total_log_count: page + 1, extracted: Object.keys(allProducts).length,
            page, page_ok: true, resumable: true, resume_page: page, profile_key: pkFinal,
          });
          if (pagePauseMs > 0) await sleep(pagePauseMs);
          continue;
        }

        if (page > 1 && Object.keys(allProducts).length > 0
          && (res.snappshop_end_of_pages || res.digikala_end_of_pages)
          && (parseInt(res.jina_product_count ?? 0, 10) || 0) === 0) {
          listStopReason = 'api_end_signal';
          listNaturalEnd = true;
          totalPages = Math.max(1, page - 1);
          recordEvidence(page, pageUrl, { ...res, ok: true }, {}, 0);
          listReachedLastPage = true;
          const isDkEnd = Boolean(res.digikala_end_of_pages);
          const snLim = parseInt((isDkEnd ? res.digikala_total_pages : res.snappshop_total_pages) ?? totalPages, 10) || totalPages;
          const srcLbl = isDkEnd ? 'دیجی‌کالا' : 'اسنپ‌شاپ';
          logs.push(`🏁 پایان طبیعی صفحه‌بندی ${srcLbl} در صفحهٔ ${totalPages}${snLim > 0 ? ` (سقف دسته‌بندی: ${snLim} صفحه)` : ''} — استخراج لیست کامل شد.`);
          await this.updateQueueRow(queueId, (e) => {
            e.pag_stop_reason = `پایان طبیعی صفحه‌بندی ${srcLbl} در صفحهٔ ${totalPages}`;
            e.pag_stop_url = pageUrl; e.resumable = false; e.resume_page = 0;
            return e;
          });
          await this.writeProgress({
            running: true, done: false, total: progressPageTarget, current: totalPages,
            started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, recent_log: logs,
            total_log_count: page + 1, extracted: Object.keys(allProducts).length,
            page: totalPages, page_ok: true, resumable: false, resume_page: 0,
            natural_end: true, profile_key: pkFinal,
          });
          break;
        }

        const { rows: pageProducts, usedEngine } = parseListByEngine(res.html, res.url, selectors, extractEngine);
        if (usedEngine && (usedEngine !== extractEngine || page === 1)) {
          logs.push(`⚙ موتورِ استفاده‌شده: ${usedEngine}`);
        }

        if (page === 1 && selectors.container) {
          const doc1 = parseHtml(res.html);
          let diagN = queryAllCss(doc1, selectors.container, true).length;
          if (!diagN) diagN = queryAllCss(doc1, selectors.container, false).length;
          diag = { containers_in_raw_html: diagN, products_parsed: Object.keys(pageProducts).length, html_bytes: String(res.html).length };
          if (diagN === 0) {
            logs.push('⚠️ سلکتور ظرف در HTMLِ خامِ سرور هیچ تطبیقی ندارد (۰ عدد).');
            logs.push('⚠️ یعنی صفحه محتوایش را با جاوااسکریپت می‌سازد؛ cURL آن را نمی‌بیند.');
          } else if (diagN < 3) {
            logs.push(`⚠️ در HTMLِ خام فقط ${diagN} ظرف هست (مرورگر بیشتر نشان می‌دهد).`);
            logs.push('⚠️ بقیهٔ کارت‌ها با اسکرول/جاوااسکریپت بارگذاری می‌شوند.');
          }
        }

        let newCount = 0;
        for (const [key, p0] of Object.entries(pageProducts)) {
          if (seenKeys[key]) continue;
          seenKeys[key] = 1;
          const p = p0;
          if (!p._list_image && String(p.image ?? '').trim() !== '') p._list_image = String(p.image).trim();
          p._detail_new_pending = 1;
          allProducts[key] = p;
          newCount++;

          if (phase !== 'list' && detailExtractMode === 'inline') {
            const mrg = isPlainObject(prevByKey[key]) ? extractMergeDetail(structuredClone(p), prevByKey[key]) : p;
            const galDoneNow = galleryCfg.enabled
              && ((p.images ?? mrg.images) ?? []).length > 1
              && !phpEmpty(p.image ?? mrg.image ?? '')
              && !phpEmpty(p.price ?? mrg.price ?? '');
            let fieldMissingNow = false;
            for (const wk of wantKeys) {
              if (wk === 'variations') { if (!mrg.variations?.length) { fieldMissingNow = true; break; } continue; }
              const cur = mrg[wk] ?? '';
              if (Array.isArray(cur) ? !cur.length : String(cur).trim() === '') { fieldMissingNow = true; break; }
            }
            if (!(galDoneNow && !fieldMissingNow)) {
              inlineDetailDone++;
              const inlineTitle = cpSlice(String(p.title ?? key), 0, 45);
              await this.lockBeat(queueId, pkFinal);
              if (inlineDetailDone === 1 || inlineDetailDone % 3 === 0) {
                const inlineLogs = [...logs, `🔍 جزئیات درجای صفحه ${page} — محصول ${inlineDetailDone}: ${inlineTitle}`].slice(-12);
                await this.writeProgress({
                  running: true, done: false, total: progressPageTarget, current: page,
                  started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, profile_key: pkFinal,
                  detail_extract_mode: detailExtractMode, recent_log: inlineLogs,
                  total_log_count: page + inlineDetailDone, extracted: Object.keys(allProducts).length,
                  phase: 'list_detail', page, inline_detail_current: inlineDetailDone,
                  ...extractLiveCompare(allProducts, livePrevMap),
                });
              }
              // Inline detail works on the merged product (previous detail preserved).
              allProducts[key] = mrg;
              const ir = await this.extractInlineDetail(allProducts, key, detailSelectors, galleryCfg, false);
              if (ir.ok) {
                inlineDetailOk++;
                inlineDetailFields += ir.fields;
                if (ir.imgs > 1) { inlineGalleryFound++; inlineGalleryImgs += ir.imgs; }
                if (ir.vars > 0) inlineVarFound++;
                allProducts[key]._inlineDetailDone = true;
                allProducts[key]._detail_cycle = detailCycle;
                delete allProducts[key]._detail_new_pending;
                if (ir.fields > 0 || ir.imgs > 0 || ir.vars > 0) allProducts[key]._detail_checked_at = this.now();
              } else {
                inlineDetailFail++;
              }
              await this.lockBeat(queueId, pkFinal);
              await this.saveListStaging(pkFinal, allProducts, {
                _extract_stage: 'list', _extract_stage_at: this.now(),
                _extract_list_incomplete: true, _extract_detail_cycle: detailCycle,
                _extract_detail_done: inlineDetailDone, _extract_detail_total: 0,
              }, detailCycle);
            } else {
              allProducts[key] = mrg;
              allProducts[key]._detail_cycle = detailCycle;
              delete allProducts[key]._detail_new_pending;
            }
          }
        }

        recordEvidence(page, pageUrl, res, pageProducts, newCount);
        logs.push(`✓ +${newCount} محصول (کل: ${Object.keys(allProducts).length})`);
        const liveCmp = extractLiveCompare(allProducts, livePrevMap);
        await this.writeProgress({
          running: true, done: false, products_saved: false, total: progressPageTarget,
          current: page, started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
          profile_key: pkFinal, detail_extract_mode: detailExtractMode,
          phase: (detailExtractMode === 'inline' && phase !== 'list') ? 'list_detail' : 'list',
          recent_log: logs, total_log_count: page, extracted: Object.keys(allProducts).length,
          page, page_ok: true, page_new: newCount, page_total: Object.keys(allProducts).length,
          list_evidence: evidenceSummary('', false), resumable: true, resume_page: Math.max(1, page),
          ...liveCmp,
        });

        if (pagType === 'next_selector' && pagVal) {
          const docN = parseHtml(res.html);
          let nodes = queryAllCss(docN, pagVal, true);
          if (!nodes.length) nodes = queryAllCss(docN, pagVal, false);
          const node0 = nodes[0];
          if (node0) {
            const href = getAttr(node0, 'href').trim();
            if (href && href !== '#' && !/^(javascript:|data:)/i.test(href)) nextUrl = makeAbsoluteUrl(href, res.url);
            else nextUrl = null;
          } else nextUrl = null;
        }

        await this.lockBeat(queueId, pkFinal);
        await this.saveListStaging(pkFinal, allProducts, {
          _extract_stage: 'list', _extract_stage_at: this.now(),
          _extract_want_detail: wantDetailAfterList,
          _extract_list_incomplete: true,
          _extract_list_page_ok: page, _extract_list_page_try: page,
          _extract_list_next_url: nextUrl ? String(nextUrl) : '',
          _extract_list_last_url: pageUrl,
          _extract_list_evidence: evidenceSummary('', false),
          _extract_resume_from: page, _extract_resume_req: 0,
        });
        await this.updateQueueRow(queueId, (e) => {
          e.resume_page = page; e.resumable = true;
          e.products_count = Object.keys(allProducts).length;
          e.current = page; e.total = progressPageTarget;
          return e;
        });

        if (extractEngine === 'basalam_api' && res.basalam_last_page) {
          totalPages = page;
          listReachedLastPage = true;
          logs.push(`🏁 آخرین cursor غرفهٔ باسلام در صفحهٔ ${page} کامل شد — استخراج API کامل است.`);
          await this.updateQueueRow(queueId, (e) => {
            e.pag_stop_reason = `پایان طبیعی cursor API باسلام در صفحهٔ ${page}`;
            e.pag_stop_url = pageUrl; e.resumable = false; e.resume_page = 0;
            return e;
          });
          await this.writeProgress({
            running: true, done: false, total: progressPageTarget, current: page,
            started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, recent_log: logs,
            total_log_count: page + 1, extracted: Object.keys(allProducts).length,
            page, page_ok: true, resumable: false, resume_page: 0, natural_end: true, profile_key: pkFinal,
          });
          break;
        }

        const snapTotNow = parseInt(res.snappshop_total_pages ?? 0, 10) || 0;
        const snapItemsNow = parseInt(res.snappshop_items_count ?? 0, 10) || 0;
        if (snapItemsNow > maxSnapItemsPerPage) maxSnapItemsPerPage = snapItemsNow;
        const snapTotalItems = parseInt(res.snappshop_pagination_total ?? 0, 10) || 0;
        let apiTotNow = Math.max(snapTotNow, parseInt(res.digikala_total_pages ?? 0, 10) || 0);
        // v10.797: apix may report a capped total_pages (e.g. 84 for
        // categories the site paginates to ~500 pages). When the
        // item total is present, derive the real page count from it.
        if (snapTotalItems > 0 && maxSnapItemsPerPage > 0) {
          apiTotNow = Math.max(apiTotNow, Math.ceil(snapTotalItems / maxSnapItemsPerPage));
        }
        if (apiTotNow > knownApiTotalPages) knownApiTotalPages = apiTotNow;
        if (newCount > 0) { lastGoodListPage = page; snapEndProbeStreak = 0; }
        if (Object.keys(allProducts).length > 0 && apiTotNow > 0 && page >= apiTotNow && page <= maxPages) {
          const snapSourceNow = snapTotNow > 0 || snapTotalItems > 0;
          if (snapSourceNow && page < maxPages
            && (newCount > 0 || (snapBelowMin() && snapEndProbeStreak < SNAP_END_PROBE_LIMIT))) {
            // v10.817: below the minimum, an empty page past the reported
            // total is probed onward instead of ending the run; the
            // bounded streak advances here (this continue skips the
            // no-fresh gate below, so it must count the page itself).
            if (newCount === 0) {
              snapEndProbeStreak++;
              logs.push(`🔎 صفحهٔ ${page} فراتر از سقف گزارش‌شدهٔ API خالی بود اما هنوز ${Object.keys(allProducts).length} محصول از حداقل ${snapMinProducts} کمتر است — کاوش ادامه دارد (${snapEndProbeStreak}/${SNAP_END_PROBE_LIMIT})`);
            }
            // v10.797: the reported total_pages is capped, but this
            // page still delivered fresh products — probe onward
            // instead of stopping (natural end is reached when a
            // probed page yields nothing fresh, or errors).
            if (!snapProbedBeyondTotal) {
              snapProbedBeyondTotal = true;
              logs.push(`🔎 سقف گزارش‌شدهٔ API برای اسنپ‌شاپ ${apiTotNow} صفحه است اما صفحهٔ ${page} هنوز محصول تازه داشت — کاوش فراتر از سقف گزارش‌شده ادامه می‌یابد…`);
            }
            await this.writeProgress({
              running: true, done: false, products_saved: false, max_pages: pageSetting,
              page_mode: autoPageMode ? 'auto' : 'fixed', total: progressPageTarget,
              current: page, page, started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
              recent_log: logs, total_log_count: logs.length,
              extracted: Object.keys(allProducts).length,
              list_evidence: evidenceSummary('', false), resumable: true,
              resume_page: Math.max(1, page), profile_key: pkFinal,
            });
            if (pagePauseMs > 0) await sleep(pagePauseMs);
            continue;
          }
          listStopReason = 'api_total_pages';
          listNaturalEnd = true;
          totalPages = page;
          listReachedLastPage = true;
          const srcLbl = (parseInt(res.digikala_total_pages ?? 0, 10) || 0) > 0 ? 'دیجی‌کالا' : 'اسنپ‌شاپ';
          logs.push(`🏁 آخرین صفحهٔ دسته‌بندی ${srcLbl} (صفحهٔ ${page} از ${apiTotNow}) کامل شد — ورود به مرحلهٔ بعد.`);
          await this.updateQueueRow(queueId, (e) => {
            e.pag_stop_reason = `آخرین صفحهٔ دسته‌بندی ${srcLbl} (صفحهٔ ${page} از ${apiTotNow})`;
            e.pag_stop_url = pageUrl; e.resumable = false; e.resume_page = 0;
            return e;
          });
          await this.writeProgress({
            running: true, done: false, total: progressPageTarget, current: page,
            started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, recent_log: logs,
            total_log_count: page + 1, extracted: Object.keys(allProducts).length,
            page, page_ok: true, resumable: false, resume_page: 0, natural_end: true, profile_key: pkFinal,
          });
          break;
        }

        noFreshStreak = newCount === 0 ? noFreshStreak + 1 : 0;
        if (page > startPage && newCount === 0) {
          if (noFreshStreak < noFreshLimit && page < maxPages) {
            logs.push(`⚠️ صفحهٔ ${page} محصول تازه نداشت؛ پایان قطعی نیست — بررسی صفحهٔ بعد (${noFreshStreak}/${noFreshLimit})`);
            await this.writeProgress({
              running: true, done: false, products_saved: false, max_pages: pageSetting,
              page_mode: autoPageMode ? 'auto' : 'fixed', total: progressPageTarget,
              current: page, page, started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
              recent_log: logs, total_log_count: logs.length,
              extracted: Object.keys(allProducts).length,
              empty_page_streak: noFreshStreak, empty_page_limit: noFreshLimit, profile_key: pkFinal,
            });
            await this.updateQueueRow(queueId, (e) => {
              e.pag_probe_streak = noFreshStreak; e.pag_probe_page = page;
              return e;
            });
            if (pagePauseMs > 0) await sleep(pagePauseMs);
            continue;
          }
          const beyondSnapTotal = snapProbedBeyondTotal
            || (knownApiTotalPages > 0 && page > knownApiTotalPages && (snapTotNow > 0 || snapTotalItems > 0));
          if (beyondSnapTotal && Object.keys(allProducts).length > 0 && snapBelowMin()) {
            // v10.817: below the Snappshop minimum — the probed range is
            // not complete yet; keep probing (bounded by the streak).
            snapEndProbeStreak += Math.max(1, noFreshStreak);
            if (snapEndProbeStreak < SNAP_END_PROBE_LIMIT && page < maxPages) {
              logs.push(`🔎 ${noFreshStreak} صفحهٔ پیاپی محصول تازه نداشت اما هنوز ${Object.keys(allProducts).length} محصول از حداقل ${snapMinProducts} کمتر است — پایان اعلام نمی‌شود و کاوش ادامه دارد (${snapEndProbeStreak}/${SNAP_END_PROBE_LIMIT})`);
              noFreshStreak = 0;
              await this.writeProgress({
                running: true, done: false, products_saved: false, max_pages: pageSetting,
                page_mode: autoPageMode ? 'auto' : 'fixed', total: progressPageTarget,
                current: page, page, started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
                recent_log: logs, total_log_count: logs.length,
                extracted: Object.keys(allProducts).length,
                resumable: true, resume_page: page, profile_key: pkFinal,
              });
              if (pagePauseMs > 0) await sleep(pagePauseMs);
              continue;
            }
          }
          if (beyondSnapTotal && Object.keys(allProducts).length > 0) {
            // v10.797: probed past the API-reported total and found
            // nothing fresh — that is the real end of the category.
            listStopReason = 'api_total_pages';
            listNaturalEnd = true;
            totalPages = Math.max(1, lastGoodListPage || page - 1);
            listReachedLastPage = true;
            logs.push(`🏁 صفحه‌های فراتر از سقف گزارش‌شدهٔ API محصول تازه‌ای نداشتند — پایان طبیعی اسنپ‌شاپ در صفحهٔ ${totalPages} (سقف گزارش‌شده: ${knownApiTotalPages} صفحه) کامل شد.`);
            await this.writeProgress({
              running: true, done: false, total: progressPageTarget, current: totalPages,
              started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, recent_log: logs,
              total_log_count: page + 1, extracted: Object.keys(allProducts).length,
              page: totalPages, page_ok: true, resumable: false, resume_page: 0,
              natural_end: true, profile_key: pkFinal,
            });
            await this.updateQueueRow(queueId, (e) => {
              e.pag_stop_reason = `پایان طبیعی صفحه‌بندی اسنپ‌شاپ در صفحهٔ ${totalPages} (سقف گزارش‌شدهٔ API: ${knownApiTotalPages} صفحه)`;
              e.pag_stop_url = pageUrl; e.resumable = false; e.resume_page = 0;
              e.list_evidence = evidenceSummary('api_total_pages', true);
              return e;
            });
            break;
          }
          listStopReason = 'empty_page_streak';
          listNaturalEnd = false;
          stoppedByEarlySignal = true;
          logs.push(`⛳ ${noFreshStreak} صفحهٔ پیاپی محصولِ تازه‌ای نداشت — پایان قطعی نیست و استخراج ناقص نگه داشته شد.`);
          if (pagType !== 'next_selector') {
            logs.push(`   • نشانیِ امتحان‌شده: ${pageUrl}`);
            const fin2 = String(res.url ?? '').replace(/\/+$/, '');
            if (fin2 !== '' && fin2 !== String(pageUrl).replace(/\/+$/, '') && fin2.toLowerCase() === url.replace(/\/+$/, '').toLowerCase()) {
              logs.push(`   • تشخیص: سرور صفحهٔ ${page} را به نشانیِ صفحهٔ ۱ ریدایرکت کرد — الگوی «${pagType}» (${pagVal !== '' ? pagVal : '(پیش‌فرض)'}) برای این سایت معتبر نیست؛ با 🧪 «آزمایش صفحه‌بندی» الگوی درست را پیدا کنید.`);
            } else {
              logs.push('   • اگر این نشانی در مرورگر محتوای متفاوتی دارد، با 🧪 «آزمایش صفحه‌بندی» کنارِ فرم علت دقیق (چالش ربات/ریدایرکت/الگوی نادرست) را ببینید.');
            }
          }
          await this.writeProgress({
            running: false, done: false, paused: true, resume_needed: true, error: 'list_incomplete',
            list_evidence: evidenceSummary('empty_page_streak', false), resumable: true,
            extracted: Object.keys(allProducts).length, page, queue_id: queueId,
            started_at: startedAt, last_progress_ts: this.now(), recent_log: logs,
            total_log_count: logs.length, profile_key: pkFinal,
          });
          await this.updateQueueRow(queueId, (e) => {
            e.pag_stop_reason = `${noFreshStreak} صفحهٔ پیاپی تا صفحهٔ ${page} محصول تازه‌ای نداشت — پایان قطعی نیست`;
            e.pag_stop_url = pageUrl;
            e.list_evidence = evidenceSummary('empty_page_streak', false);
            e.resumable = true; e.resume_needed = 1; e.resume_phase = 'list';
            return e;
          });
          break;
        }

        if (page >= maxPages && Object.keys(allProducts).length > 0) {
          listStopReason = 'max_pages_reached';
          listNaturalEnd = false;
          stoppedByEarlySignal = true;
        }
        if (pagePauseMs > 0) await sleep(pagePauseMs);
      }
      // ---------------- end list loop ----------------

      if (phase !== 'detail' && !listReachedLastPage && listStopReason === '') {
        listStopReason = (lastFetchedListPage > 0 && lastFetchedListPage >= maxPages) ? 'max_pages_reached' : 'loop_exited_without_end';
        listNaturalEnd = false;
        stoppedByEarlySignal = true;
      }

      // Empty-result guard: never wipe a stocked profile with an empty run.
      if (!Object.keys(allProducts).length && phase !== 'detail') {
        let why = fetchFail !== '' ? fetchFail : 'صفحهٔ فهرست باز شد ولی هیچ محصولی با سلکتورها پیدا نشد';
        if (fetchFail === '' && diag && diag.containers_in_raw_html === 0) {
          why = 'این صفحه محتوایش را با جاوااسکریپت می‌سازد — سلکتور شما درست است ولی در HTMLِ خامِ سرور هیچ کارتی وجود ندارد';
        }
        const kept = Object.keys(prevByKey).length;
        const guardLog = [kept > 0
          ? '🛡 استخراج بی‌نتیجه بود — داده‌های قبلی دست‌نخورده ماند'
          : '❌ استخراج هیچ محصولی پیدا نکرد'];
        guardLog.push(`   • علت: ${why}`);
        if (kept > 0) guardLog.push(`   • ${kept} محصول ذخیره‌شده حفظ شد (گالری و جزئیاتشان پاک نشد)`);
        else guardLog.push('   • سلکتور «کانتینر» را روی صفحهٔ فهرست بررسی کنید، یا سایت مبدأ در دسترس نبوده');
        if (diag) {
          guardLog.push(`   • تشخیص: در HTMLِ خام ${diag.containers_in_raw_html} ظرف پیدا شد (حجم صفحه ${diag.html_bytes} بایت)`);
          if (diag.containers_in_raw_html === 0) {
            guardLog.push('   • انتخابگرِ بصری سایت را با جاوااسکریپتِ کامل در iframe نشان می‌دهد،');
            guardLog.push('     ولی استخراج با cURL انجام می‌شود و جاوااسکریپت اجرا نمی‌کند.');
            guardLog.push('   • راه‌حل: آدرسِ API خودِ سایت را به‌جای صفحهٔ HTML بدهید (در تب');
            guardLog.push('     Network مرورگر، درخواستی که محصولات را JSON برمی‌گرداند)');
          }
        }
        guardLog.push('   • اگر سایت مبدأ واقعاً خالی شده، اجرای بعدی هم همین را می‌گوید');
        await this.writeProgress({
          running: false, done: true, total: progressPageTarget, current: totalPages,
          list_evidence: evidenceSummary(listStopReason, listNaturalEnd),
          started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId,
          recent_log: guardLog, total_log_count: guardLog.length, extracted: 0,
          error: `استخراج بی‌نتیجه — ${why}`, guard: 'empty_result',
          kept, products_saved: false,
        });
        await this.updateQueueRow(queueId, (e) => {
          e.status = 'failed';
          e.error = `بی‌نتیجه — ${why}${kept > 0 ? ` · ${kept} محصول قبلی حفظ شد` : ''}`;
          e.list_evidence = evidenceSummary(listStopReason, listNaturalEnd);
          e.done_at = this.now();
          return e;
        });
        await releaseLock();
        return { ok: false, queue_id: queueId, error: `استخراج بی‌نتیجه — ${why}`, guard: 'empty_result', kept, products_saved: false };
      }

      // Not at the real last page: keep products in staging only.
      if (phase !== 'detail' && !listReachedLastPage) {
        const rpGuard = Math.max(1, totalPages - 1);
        await this.saveListStaging(pkFinal, allProducts, {
          _extract_stage: 'list', _extract_stage_at: this.now(),
          _extract_want_detail: wantDetailAfterList,
          _extract_list_incomplete: true,
          _extract_list_page_ok: rpGuard, _extract_list_page_try: Math.max(1, totalPages),
          _extract_list_evidence: evidenceSummary(listStopReason, false),
          _extract_resume_from: rpGuard,
        });
        await this.writeProgress({
          running: false, done: false, partial: true, resumable: true, resume_needed: true, products_saved: false,
          list_evidence: evidenceSummary(listStopReason, false), resume_page: rpGuard,
          extracted: Object.keys(allProducts).length, page: totalPages,
          queue_id: queueId, started_at: startedAt, last_progress_ts: this.now(), profile_key: pkFinal,
          error: 'استخراج پیش از پایان آخرین صفحه متوقف شد — نتایج قبلی حفظ شد',
          recent_log: [
            `⏸ استخراج هنوز به انتهای آخرین صفحه نرسیده است (صفحهٔ ${totalPages})`,
            `   • ${Object.keys(allProducts).length} محصول در حافظهٔ مرحله‌ای نگه داشته شد تا از صفحهٔ ${rpGuard} ادامه یابد`,
            '   • محصولات قبلی در تب نتایج دست‌نخورده باقی ماندند',
          ],
          total_log_count: 3,
        });
        await this.updateQueueRow(queueId, (e) => {
          e.status = 'paused'; e.done_at = this.now(); e.resumable = true; e.resume_needed = 1;
          e.partial = true; e.resume_phase = 'list'; e.resume_page = rpGuard;
          e.products_count = Object.keys(allProducts).length;
          e.list_evidence = evidenceSummary(listStopReason, false);
          e.error = `پیش از آخرین صفحه متوقف شد — ادامه از صفحهٔ ${rpGuard}`;
          return e;
        });
        await releaseLock();
        return { ok: false, queue_id: queueId, extracted: Object.keys(allProducts).length, partial: true, resume_needed: true, resume_page: rpGuard, error: 'list_incomplete', products_saved: false, profile_key: pkFinal };
      }

      // Restore previous per-product detail (gallery/variations/descriptions).
      for (const key of Object.keys(allProducts)) {
        if (!isPlainObject(prevByKey[key])) continue;
        allProducts[key] = extractMergeDetail(allProducts[key], prevByKey[key]);
      }

      // List_done shrinkage guard.
      if (phase !== 'detail') {
        const prevAn = extractAnalyzeProductSet(prevByKey, detailSuppliesPrice);
        const newAn = extractAnalyzeProductSet(allProducts, detailSuppliesPrice);
        const prevN = detailSuppliesPrice
          ? Math.max(Object.keys(prevByKey).length, parseInt(prevAn.detail_candidate ?? 0, 10) || 0)
          : ((parseInt(prevAn.valid ?? 0, 10) || 0) > 0 ? (parseInt(prevAn.valid, 10) || 0) : Object.keys(prevByKey).length);
        const newN = detailSuppliesPrice ? (parseInt(newAn.detail_candidate ?? 0, 10) || 0) : (parseInt(newAn.valid ?? 0, 10) || 0);
        const apiTargetPages = knownApiTotalPages > 0 ? Math.min(maxPages, knownApiTotalPages) : 0;
        const stoppedBeforeApiTotal = apiTargetPages > 0 && totalPages < apiTargetPages;
        const listShrink = extractShouldBlockShrinkage(prevN, newN, {
          incomplete: !listReachedLastPage,
          had_errors: hadListFetchErrors,
          stopped_early: stoppedByEarlySignal,
          stopped_before_api_total: stoppedBeforeApiTotal,
          stage: 'list_done',
        });
        if (listShrink.blocked) {
          const shrinkTries = (parseInt(profile._extract_shrink_guard_tries ?? 0, 10) || 0) + 1;
          const canStageResume = (stoppedByEarlySignal || hadListFetchErrors || stoppedBeforeApiTotal)
            && lastGoodListPage >= 1 && lastGoodListPage < maxPages && shrinkTries <= 2;
          if (canStageResume) {
            const rpShrink = Math.max(1, lastGoodListPage);
            const whyRetry = `توقف زودهنگام فهرست در صفحهٔ ${totalPages} (${newN} از ${prevN} محصول قبلی) — نتایج قبلی حفظ شد؛ ادامه از صفحهٔ ${rpShrink} (تلاش ${shrinkTries}/2)`;
            await this.saveListStaging(pkFinal, allProducts, {
              _extract_stage: 'list', _extract_stage_at: this.now(),
              _extract_want_detail: wantDetailAfterList,
              _extract_list_incomplete: true,
              _extract_list_page_ok: rpShrink, _extract_list_page_try: rpShrink + 1,
              _extract_resume_from: rpShrink, _extract_resume_needed: 1,
              _extract_resume_phase: 'list', _extract_shrink_guard_tries: shrinkTries,
            });
            await this.writeProgress({
              running: false, done: false, paused: true, partial: true,
              resumable: true, resume_needed: true, resume_phase: 'list', resume_page: rpShrink,
              error: whyRetry, guard: 'shrinkage_retry', products_saved: false,
              kept: prevN, extracted: newN, started_at: startedAt,
              last_progress_ts: this.now(), queue_id: queueId, profile_key: pkFinal,
              recent_log: [
                `🛡 گارد حفاظت نتایج: فهرست در میانهٔ راه متوقف شد (${newN} محصول در برابر ${prevN} محصول قبلی)`,
                '   • نتایج قبلی در پروفایل و تب نتایج ۱۰۰٪ ثابت و دست‌نخورده باقی ماند',
                `   • ادامهٔ خودکار از صفحهٔ ${rpShrink} (تلاش ${shrinkTries} از ۲)`,
              ],
              total_log_count: 3,
            });
            await this.updateQueueRow(queueId, (e) => {
              e.status = 'paused'; e.done_at = this.now(); e.resumable = true; e.resume_needed = 1;
              e.partial = true; e.resume_phase = 'list'; e.resume_page = rpShrink;
              e.products_count = prevN; e.products_saved = false;
              e.list_evidence = evidenceSummary(listStopReason, false);
              e.guard = 'shrinkage_retry'; e.error = whyRetry;
              return e;
            });
            await releaseLock();
            return { ok: true, partial: true, resume_needed: true, resume_page: rpShrink, queue_id: queueId, guard: 'shrinkage_retry', kept: prevN, extracted: newN, products_saved: false, profile_key: pkFinal };
          }
          const whyGuard = `گارد حفاظت کاتالوگ: قبلاً ${prevN} محصول معتبر، این نوبت ${newN} محصول (${listShrink.reason}) — نتایج قبلی ثابت نگه داشته شد`;
          await this.clearStaging(pkFinal);
          await this.saveListStaging(pkFinal, null, {
            _extract_stage: 'complete', _extract_stage_at: this.now(),
            _extract_list_incomplete: false, _extract_resume_needed: 0,
            _extract_resume_phase: '', _extract_resume_req: 0, _extract_resume_from: 0,
            _extract_shrink_guard_tries: 0, _extract_last_guard: String(listShrink.reason),
          });
          await this.writeProgress({
            running: false, done: true, resumable: false, resume_needed: false,
            error: whyGuard, guard: 'soft_collapse', kept: prevN, extracted: newN,
            started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, profile_key: pkFinal,
            recent_log: [
              '🛡 گارد پایداری: استخراج ناقص/ناموفق متوقف شد تا محصولات پروفایل کم نشوند',
              `   • قبلی: ${prevN} محصول · این نوبت: ${newN} محصول`,
              `   • تمام ${prevN} محصول قبلی کاملاً ثابت و دست‌نخورده باقی ماندند`,
            ],
            total_log_count: 3, products_saved: false,
          });
          await this.updateQueueRow(queueId, (e) => {
            e.status = 'failed'; e.done_at = this.now(); e.resumable = false; e.resume_needed = 0;
            e.error = whyGuard; e.products_count = prevN; e.products_saved = false;
            e.list_evidence = evidenceSummary(listStopReason, false); e.guard = 'soft_collapse';
            return e;
          });
          await releaseLock();
          return { ok: false, queue_id: queueId, error: whyGuard, guard: 'soft_collapse', kept: prevN, extracted: newN, products_saved: false };
        }
      }

      // Stage-1 checkpoint: list results are durable before detail work.
      const listSavedForResults = Object.keys(allProducts).length > 0;
      const listSavedAt = (phase === 'detail' && !phpEmpty(profile._extract_list_saved_at))
        ? (parseInt(profile._extract_list_saved_at, 10) || 0)
        : (listSavedForResults ? this.now() : 0);
      const listSavedCount = (phase === 'detail' && !phpEmpty(profile._extract_list_saved_count))
        ? (parseInt(profile._extract_list_saved_count, 10) || 0)
        : Object.keys(allProducts).length;
      if (phase !== 'detail') {
        await this.extractCheckpoint(pkFinal, allProducts, {
          _extract_stage: 'list_done', _extract_stage_at: this.now(),
          detailExtractMode,
          _extract_want_detail: wantDetailAfterList,
          _extract_list_saved_at: listSavedAt,
          _extract_list_saved_count: listSavedCount,
          _extract_detail_cycle: detailCycle,
          _extract_list_incomplete: false,
          _extract_list_evidence: evidenceSummary(listStopReason, listNaturalEnd),
          _extract_list_page_ok: totalPages, _extract_list_page_try: totalPages,
          _extract_resume_req: 0, _extract_resume_from: 0, _extract_shrink_guard_tries: 0,
        });
        if (!detailSuppliesPrice) await this.clearStaging(pkFinal);
      }
      const stageProgressMeta = {
        detail_extract_mode: detailExtractMode,
        list_done: detailExtractMode === 'two_stage' && listSavedForResults,
        list_saved_for_results: detailExtractMode === 'two_stage' && listSavedForResults,
        list_saved_at: listSavedAt,
        list_saved_count: listSavedCount,
      };
      if (phase !== 'detail' && phase !== 'list' && detailExtractMode === 'two_stage' && listSavedForResults) {
        const stage1Logs = [
          `✅ مرحلهٔ ۱ (استخراج لیست) کامل شد: ${Object.keys(allProducts).length} محصول استخراج و در پروفایل و تب نتایج ذخیره شد`,
          '⏳ ورود خودکار به مرحلهٔ ۲ (استخراج جزئیات محصولات)...',
        ];
        await this.writeProgress({
          running: true, done: false,
          total: autoPageMode ? totalPages : maxPages, current: totalPages,
          started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, profile_key: pkFinal,
          phase: 'list_done', extract_stage: 'list_done', products_saved: true,
          extracted: Object.keys(allProducts).length,
          recent_log: stage1Logs, total_log_count: totalPages + 1,
          ...stageProgressMeta,
          ...extractLiveCompare(allProducts, livePrevMap),
        });
      }

      // ---------------- detail selection ----------------
      let noLink = 0;
      let alreadyDone = 0;
      const needDetail = {};
      const forceAllDetail = phase === 'detail' && forceAll;
      const syncScope = {};
      if (phase === 'detail' && !forceAllDetail && Array.isArray(profile._sync_detail_scope_keys)) {
        for (const sk of profile._sync_detail_scope_keys) {
          const t = String(sk).trim();
          if (t !== '') syncScope[t] = true;
        }
      }
      for (const [key, p] of Object.entries(allProducts)) {
        if (!isPlainObject(p) || !p.link) { noLink++; continue; }
        if (String(p._detail_cycle ?? '') === detailCycle) { alreadyDone++; continue; }
        if (forceAllDetail) { needDetail[key] = p; continue; }
        if (Object.keys(syncScope).length) {
          if (syncScope[key]) needDetail[key] = p; else alreadyDone++;
          continue;
        }
        if (!p._detail_new_pending) { alreadyDone++; continue; }
        const galDone = galleryCfg.enabled && Array.isArray(p.images) && p.images.length > 1
          && !phpEmpty(p.image ?? '') && !phpEmpty(p.price ?? '');
        let fieldMissing = false;
        for (const wk of wantKeys) {
          if (wk === 'price') { fieldMissing = true; break; }
          if (wk === 'variations') { if (!p.variations?.length) { fieldMissing = true; break; } continue; }
          const cur = p[wk] ?? '';
          if (Array.isArray(cur) ? !cur.length : String(cur).trim() === '') { fieldMissing = true; break; }
        }
        if (galDone && !fieldMissing) { alreadyDone++; continue; }
        if (galleryCfg.enabled || fieldMissing || !p.image || !p.price) needDetail[key] = p;
      }
      let detailTotal = Object.keys(needDetail).length;
      let detailDone = 0;
      let galleryFound = 0;
      let galleryImgsTotal = 0;
      let detailOk = 0;
      let detailFail = 0;
      let detailFields = 0;
      let detailNoField = 0;
      let varFound = 0;
      let detailCapped = 0;
      let detailIncomplete = false;
      let ranOut = false;
      let stockOut = 0;
      let stockBack = 0;
      const failSamples = [];
      const emptySamples = [];
      let skipWhy = '';
      if (phase === 'list' && !detailConfigured) skipWhy = 'no_detail_selectors';
      else if (phase === 'list') skipWhy = '';
      else if (!Object.keys(detailSelectors).length && !galleryCfg.enabled) skipWhy = 'no_config';
      else if (detailTotal === 0 && noLink > 0 && alreadyDone === 0) skipWhy = 'no_link';
      else if (detailTotal === 0 && alreadyDone > 0) skipWhy = 'already_done';
      else if (detailTotal === 0) skipWhy = 'nothing_selected';

      // ---------------- detail phase (two_stage) ----------------
      if (phase !== 'list' && detailTotal > 0 && (Object.keys(detailSelectors).length > 0 || galleryCfg.enabled)) {
        let detailBudget = parseInt(cn.detail_budget_sec ?? 0, 10) || 0;
        if (detailBudget <= 0) detailBudget = 900;
        detailBudget = Math.max(20, Math.min(3600, detailBudget));
        if (sliceSec > 0) detailBudget = Math.max(20, Math.min(detailBudget, sliceSec));
        const detailDeadline = this.now() + detailBudget;
        const minPerRun = 3;
        const detailLog = [];
        const pushLog = (line) => {
          detailLog.push(line);
          if (detailLog.length > 6) detailLog.splice(0, detailLog.length - 6);
        };
        let dlogs = [
          `🔍 فاز ۲ — باز کردن صفحهٔ محصول‌ها: ${detailTotal} محصول`,
          `   • فیلدها: ${wantKeys.length ? wantKeys.join('، ') : '—'}${galleryCfg.enabled ? ` · گالری: روشن (${galleryCfg.mode})` : ' · گالری: خاموش'}`,
          `   • ⏱ سقف زمانی این نوبت: ${detailBudget} ثانیه — بقیه در نوبت بعد ادامه می‌یابد`,
        ];
        await this.writeProgress({
          running: true, done: false,
          total: (autoPageMode ? totalPages : maxPages) + detailTotal,
          current: totalPages + detailDone, started_at: startedAt, last_progress_ts: this.now(),
          queue_id: queueId, profile_key: pkFinal, resume_phase: 'detail', extract_stage: 'detail',
          recent_log: dlogs, total_log_count: totalPages + 1, extracted: Object.keys(allProducts).length,
          phase: 'detail', detail_current: 0, detail_total: detailTotal,
          ...stageProgressMeta,
        });

        for (const key of Object.keys(needDetail)) {
          if (detailDone >= minPerRun && this.now() >= detailDeadline) { ranOut = true; break; }
          if (await this.stopRequested(queueId, true)) {
            await this.extractCheckpoint(pkFinal, allProducts, {
              _extract_stage: 'stopped', _extract_stage_at: this.now(),
              _extract_resume_phase: 'detail', _extract_list_incomplete: false,
              _extract_detail_done: detailDone, _extract_detail_total: detailTotal,
            });
            await this.writeProgress({
              running: false, done: true, cancelled: true, stopped: true, partial: true,
              resumable: true, resume_phase: 'detail', extracted: Object.keys(allProducts).length,
              started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, profile_key: pkFinal,
              phase: 'detail', detail_current: detailDone, detail_total: detailTotal,
              recent_log: ['⏹ توقف کاربر — جزئیات ذخیره شد', `   • ${detailDone} / ${detailTotal}`],
              total_log_count: totalPages + detailDone + 1,
            });
            await this.updateQueueRow(queueId, (e) => {
              e.status = 'paused'; e.done_at = this.now(); e.paused_at = this.now(); e.updated_at = this.now();
              e.resumable = true; e.resume_needed = 1; e.partial = true; e.stopped_by_user = true;
              e.resume_phase = 'detail'; e.products_count = Object.keys(allProducts).length;
              e.detail_done = detailDone;
              e.error = 'با دکمهٔ توقف متوقف شد؛ checkpoint حفظ شد';
              delete e.stop_requested; delete e.stop_requested_at;
              return e;
            });
            await releaseLock();
            return { ok: true, queue_id: queueId, cancelled: true, extracted: Object.keys(allProducts).length, partial: true, detail_done: detailDone };
          }

          detailDone++;
          const prod = allProducts[key];
          const pTitle = cpSlice(String(prod.title ?? key).trim(), 0, 42);
          if (!prod._list_image && String(prod.image ?? '').trim() !== '') prod._list_image = String(prod.image).trim();
          let gotFields = 0;
          let gotImgs = 0;
          let gotVars = 0;
          let isIn = null;
          let freshPrice = null;
          let resolved = false;

          const dr = await fetchHtml(String(prod.link), 10);
          if (dr.ok) {
            detailOk++;
            const doc2 = parseHtml(dr.html);
            const synth2 = String(dr.html).includes('data-snappshop-api-detail="1"')
              || String(dr.html).includes('data-digikala-api-detail="1"');
            // Fresh price signal for the stock judgment (before overwrite).
            if (detailSelectors.price) {
              let pnodes = queryAllCss(doc2, detailSelectors.price, true);
              if (!pnodes.length) pnodes = queryAllCss(doc2, detailSelectors.price, false);
              if (pnodes.length) freshPrice = extractPrice(textContent(pnodes[0]));
            }
            const before = structuredClone(prod);
            extractProductDetailFields(doc2, String(prod.link), String(dr.url ?? prod.link), detailSelectors, galleryCfg, prod, { forceAll: forceAllDetail, synth: synth2 });
            // Field/variation/image accounting by diff (core writes in place).
            for (const wk of wantKeys) {
              if (wk === 'variations') continue;
              const b = before[wk];
              const a = prod[wk];
              const bEmpty = Array.isArray(b) ? !b.length : String(b ?? '') === '';
              const aEmpty = Array.isArray(a) ? !a.length : String(a ?? '') === '';
              if (!bEmpty || !aEmpty) { if (!aEmpty && JSON.stringify(b) !== JSON.stringify(a)) gotFields++; }
            }
            if (prod.variations?.length) {
              // Variations were (re)extracted this pass when the selector is on.
              if (detailSelectors.variations && JSON.stringify(before.variations ?? null) !== JSON.stringify(prod.variations)) {
                gotVars = prod.variations.length;
                varFound++;
                gotFields++;
              }
            }
            gotImgs = parseInt(prod.images_count ?? (Array.isArray(prod.images) ? prod.images.length : 0), 10) || 0;
            if (gotImgs > 1) {
              // Count gallery contributions once per product that gained images this pass.
              if (JSON.stringify(before.images ?? null) !== JSON.stringify(prod.images ?? null) || !before._detail_checked_at) {
                galleryFound++;
                galleryImgsTotal += gotImgs;
              }
            }
            if (prod.weight && s4ParseWeightGrams(prod.weight) <= 0) prod.weight = '';
            if (!prod.weight && prod.specs) {
              // (weight-from-specs already applied by the shared core)
            }

            if (detailSelectors.price) {
              const wasIn = !Object.prototype.hasOwnProperty.call(prod, 'in_stock') || Boolean(prod.in_stock);
              isIn = detailStockFromPrice({ price: freshPrice === null ? '' : freshPrice }, true);
              if (synth2 && isIn === false && String(dr.html).includes('<meta property="product:availability" content="in stock">')) {
                isIn = true;
              }
              if (isIn === false && (freshPrice === null || String(freshPrice).trim() === '')) {
                const explicitOos = detailPageHasExplicitOosSignal(doc2, String(dr.html ?? ''));
                const hadPriorPrice = extractPriceNum(before.price ?? '') > 0;
                if (!explicitOos && ((gotFields === 0 && gotImgs <= 1 && gotVars === 0) || hadPriorPrice)) {
                  isIn = null;
                }
              }
              if (isIn !== null) {
                prod.in_stock = isIn;
                prod.stock_src = 'detail_price';
                prod.stock_at = this.now();
                if (wasIn && !isIn) { stockOut++; pushLog(`  ⛔ ${pTitle} — قیمت ندارد ⇒ ناموجود`); }
                else if (!wasIn && isIn) { stockBack++; pushLog(`  ✅ ${pTitle} — دوباره موجود شد`); }
              }
            }

            resolved = gotFields > 0 || gotImgs > 1 || (isIn === false && Boolean(detailSelectors.price));
            if (resolved) {
              prod._detail_cycle = detailCycle;
              prod._detail_checked_at = this.now();
              delete prod._detail_new_pending;
              delete prod._detail_fail_tries;
              delete prod._detail_fail_cycle;
              delete prod._detail_capped;
            } else {
              const prevCyc = String(prod._detail_fail_cycle ?? '');
              const tries = prevCyc === detailCycle ? (parseInt(prod._detail_fail_tries ?? 0, 10) || 0) + 1 : 1;
              prod._detail_fail_cycle = detailCycle;
              prod._detail_fail_tries = tries;
              if (tries >= 3) {
                prod._detail_cycle = detailCycle;
                prod._detail_checked_at = this.now();
                prod._detail_capped = 'nofield';
                delete prod._detail_new_pending;
                detailCapped++;
              } else {
                delete prod._detail_cycle;
                detailNoField++;
                if (emptySamples.length < 3) emptySamples.push(pTitle);
              }
            }
            detailFields += gotFields;
            pushLog(`  ✓ ${pTitle} — ${gotFields ? `${gotFields} فیلد` : 'بدون فیلد'}${gotVars ? ` · ${gotVars} تنوع` : ''}${gotImgs > 1 ? ` · 🖼 ${gotImgs} عکس` : (gotImgs === 1 ? ' · ۱ عکس' : '')}`);
          } else {
            const errCode = parseInt(dr.code ?? 0, 10) || 0;
            const maxFailTries = [404, 410].includes(errCode) ? 2 : 3;
            const prevCyc = String(prod._detail_fail_cycle ?? '');
            const tries = prevCyc === detailCycle ? (parseInt(prod._detail_fail_tries ?? 0, 10) || 0) + 1 : 1;
            prod._detail_fail_cycle = detailCycle;
            prod._detail_fail_tries = tries;
            const errText = String(dr.error ?? '').trim() || `HTTP ${errCode}`;
            if (tries >= maxFailTries) {
              prod._detail_cycle = detailCycle;
              prod._detail_checked_at = this.now();
              prod._detail_capped = `http_${errCode}`;
              delete prod._detail_new_pending;
              detailCapped++;
              pushLog(`  ⏭ ${pTitle} — صفحه باز نشد (${cpSlice(errText, 0, 40)})؛ دادهٔ قبلی محصول حفظ شد`);
            } else {
              detailFail++;
              if (failSamples.length < 3) failSamples.push(`${pTitle} (${cpSlice(errText, 0, 40)})`);
              pushLog(`  ✗ ${pTitle} — صفحه باز نشد: ${cpSlice(errText, 0, 50)}`);
            }
          }

          if (detailDone % 2 === 0 || detailDone === detailTotal) {
            const pct = detailTotal > 0 ? Math.round((detailDone / detailTotal) * 100) : 0;
            dlogs = [`🔍 جزئیات ${detailDone} از ${detailTotal} (${pct}٪)`];
            let sum = `   • ✅ ${detailOk} صفحه باز شد`;
            if (detailFail > 0) sum += ` · ❌ ${detailFail} باز نشد`;
            if (detailCapped > 0) sum += ` · 🛡 ${detailCapped} با حفظ دادهٔ قبلی رد شد`;
            if (detailFields > 0) sum += ` · 🏷 ${detailFields} فیلد`;
            if (varFound > 0) sum += ` · 🎨 ${varFound} محصول تنوع‌دار`;
            dlogs.push(sum);
            if (galleryCfg.enabled) {
              dlogs.push(`   • 🖼 گالری: ${galleryFound} محصول چندعکسی · مجموع ${galleryImgsTotal} تصویر${galleryFound > 0 ? ` · میانگین ${Math.round((galleryImgsTotal / Math.max(1, galleryFound)) * 10) / 10} عکس` : ''}`);
            }
            if (detailNoField > 0) dlogs.push(`   • ⚠️ ${detailNoField} محصول هیچ فیلدی نداد${emptySamples.length ? ` — مثل: ${emptySamples.join('، ')}` : ''}`);
            if (failSamples.length) dlogs.push(`   • ✗ نمونهٔ خطا: ${failSamples.join(' | ')}`);
            for (const dl of detailLog) dlogs.push(dl);
            await this.lockBeat(queueId, pkFinal);
            await this.writeProgress({
              running: true, done: false,
              total: (autoPageMode ? totalPages : maxPages) + detailTotal,
              current: totalPages + detailDone, started_at: startedAt, last_progress_ts: this.now(),
              queue_id: queueId, profile_key: pkFinal, resume_phase: 'detail', extract_stage: 'detail',
              recent_log: dlogs, total_log_count: totalPages + detailDone,
              extracted: Object.keys(allProducts).length, phase: 'detail',
              detail_current: detailDone, detail_total: detailTotal, detail_ok: detailOk,
              detail_fail: detailFail, detail_fields: detailFields, detail_nofield: detailNoField,
              gallery_products: galleryFound, gallery_images: galleryImgsTotal,
              variation_products: varFound,
              ...stageProgressMeta,
              ...extractLiveCompare(allProducts, livePrevMap),
            });
          }

          await this.extractCheckpoint(pkFinal, allProducts, {
            _extract_stage: 'detail', _extract_stage_at: this.now(),
            _extract_detail_done: detailDone, _extract_detail_total: detailTotal,
          });
          await sleep(200);
        }

        detailIncomplete = ranOut || detailDone < detailTotal || detailFail > 0 || detailNoField > 0;
        await this.extractCheckpoint(pkFinal, allProducts, {
          _extract_stage: detailIncomplete ? 'detail' : 'detail_done', _extract_stage_at: this.now(),
          _extract_resume_needed: detailIncomplete ? 1 : 0,
          _extract_detail_cycle: detailCycle,
          _extract_detail_done: detailDone, _extract_detail_total: detailTotal,
        });
        const sumLines = detailIncomplete
          ? [
              `⏸ فاز ۲ هنوز کامل نیست — ${Math.max(0, detailDone - detailFail - detailNoField)} از ${detailTotal} محصول این نوبت حل شد`,
              '   • باقی‌مانده و خطاهای قابل‌تلاش در چک‌پوینت حفظ شدند',
              '   • اجرای بعدی از اولین محصول حل‌نشده ادامه می‌دهد، نه از محصول اول',
            ]
          : [`✅ فاز ۲ تمام شد — ${detailDone} محصول بررسی شد`];
        sumLines.push(
          `   • ✅ ${detailOk} صفحه باز شد`
          + (detailFail > 0 ? ` · ❌ ${detailFail} باز نشد` : '')
          + (detailCapped > 0 ? ` · 🛡 ${detailCapped} با حفظ دادهٔ قبلی رد شد` : '')
          + ` · 🏷 ${detailFields} فیلد`,
        );
        if (galleryCfg.enabled) sumLines.push(`   • 🖼 گالری: ${galleryImgsTotal} تصویر از ${galleryFound} محصول`);
        if (varFound > 0) sumLines.push(`   • 🎨 ${varFound} محصول تنوع دارد`);
        if (detailNoField > 0) sumLines.push(`   • ⚠️ ${detailNoField} محصول هیچ فیلدی نداد — سلکتورهای جزئیات را بررسی کنید`);
        if (detailFail > 0 && failSamples.length) sumLines.push(`   • ✗ ${failSamples.join(' | ')}`);
        const blockHint = failSamples.find((fs) => fs.includes('403') || fs.includes('429')) ?? '';
        if (detailOk === 0 && detailFail > 0 && blockHint !== '') {
          sumLines.push('   • ⛔ سایت مبدأ صفحهٔ محصولات را به سرور نمی‌دهد (۴۰۳/۴۲۹)');
          sumLines.push('   • یعنی IP هاست بلاک یا محدود شده — سلکتورها سالم‌اند');
          sumLines.push('   • تنظیمات ← «اتصال به سایت مبدأ»: فاصلهٔ بین درخواست‌ها را زیاد کنید یا پروکسی بگذارید');
        }
        await this.writeProgress({
          running: true, done: false,
          total: (autoPageMode ? totalPages : maxPages) + detailTotal,
          current: totalPages + detailDone, started_at: startedAt, last_progress_ts: this.now(),
          queue_id: queueId, profile_key: pkFinal, resume_phase: 'detail', extract_stage: 'detail',
          recent_log: sumLines, total_log_count: totalPages + detailDone + 1,
          extracted: Object.keys(allProducts).length, phase: 'detail',
          detail_current: detailDone, detail_total: detailTotal, detail_ok: detailOk,
          detail_fail: detailFail, detail_fields: detailFields, detail_nofield: detailNoField,
          gallery_products: galleryFound, gallery_images: galleryImgsTotal, variation_products: varFound,
          ...stageProgressMeta,
          ...extractLiveCompare(allProducts, livePrevMap),
        });
      }

      if (detailExtractMode === 'inline' && inlineDetailDone > 0) {
        detailTotal += inlineDetailDone;
        detailDone += inlineDetailDone;
        detailOk += inlineDetailOk;
        detailFail += inlineDetailFail;
        detailFields += inlineDetailFields;
        galleryFound += inlineGalleryFound;
        galleryImgsTotal += inlineGalleryImgs;
        varFound += inlineVarFound;
        if (skipWhy === 'already_done') skipWhy = '';
      }

      // Drop invalid rows (never persist parser placeholders).
      let invalidExtracted = 0;
      for (const [ivk, ivp] of Object.entries(allProducts)) {
        if (!isPlainObject(ivp)) { delete allProducts[ivk]; invalidExtracted++; continue; }
        if (!extractedProductIsValid(ivp)) {
          if (detailIncomplete && detailSuppliesPrice
            && String(ivp.title ?? '').replace(/<[^>]*>/g, '').trim() !== ''
            && String(ivp.link ?? '').trim() !== ''
            && String(ivp._detail_cycle ?? '') !== detailCycle) {
            continue;
          }
          delete allProducts[ivk];
          invalidExtracted++;
        }
      }

      // Final comparison baseline.
      let prevMap;
      if (phase === 'detail') {
        prevMap = prevByKey;
      } else if (prevProducts.length) {
        prevMap = extractPrevMap(profile);
      } else {
        prevMap = {};
      }
      for (const [ivk, ivp] of Object.entries(prevMap)) {
        if (!isPlainObject(ivp) || !extractedProductIsValid(ivp)) delete prevMap[ivk];
      }

      // OOS prune: explicit in_stock=false rows leave the snapshot (guarded).
      const profilePrunedUnavailable = [];
      let oosPruneBlocked = false;
      if (phase !== 'list' && !detailIncomplete && !ranOut) {
        const candOosKeys = Object.keys(allProducts).filter((k) =>
          isPlainObject(allProducts[k]) && Object.prototype.hasOwnProperty.call(allProducts[k], 'in_stock') && !allProducts[k].in_stock);
        if (candOosKeys.length) {
          const preOosValid = Math.max(Object.keys(prevMap).length, extractCountValidProducts(allProducts));
          const postOosValid = Math.max(0, extractCountValidProducts(allProducts) - candOosKeys.length);
          const oosGuard = extractShouldBlockShrinkage(preOosValid, postOosValid, {
            had_errors: detailFail > 0 || detailNoField > 0 || detailCapped > 0,
            stage: 'oos_prune',
          });
          if (oosGuard.blocked) {
            oosPruneBlocked = true;
            for (const rk of candOosKeys) {
              if (prevMap[rk] && (!Object.prototype.hasOwnProperty.call(prevMap[rk], 'in_stock') || prevMap[rk].in_stock)) {
                allProducts[rk].in_stock = true;
              }
            }
          } else {
            for (const k of candOosKeys) {
              const prod = { ...allProducts[k], key: String(k), reason: 'ناموجود در مبدأ — حذف از snapshot پروفایل' };
              profilePrunedUnavailable.push(prod);
              delete allProducts[k];
            }
          }
        }
      }

      const finalCmp = extractLiveCompare(allProducts, prevMap, 100000);
      if (profilePrunedUnavailable.length) {
        finalCmp.removed_items = mergeRetireItems(finalCmp.removed_items ?? [], profilePrunedUnavailable);
        finalCmp.removed = finalCmp.removed_items.length;
      }
      const newCountF = finalCmp.new;
      const priceChangedF = finalCmp.price_changed;
      const removedCountF = finalCmp.removed;
      const unchangedF = finalCmp.unchanged;
      const newItemsF = finalCmp.new_items;
      const changedItemsF = finalCmp.changed_items;
      const removedItemsF0 = finalCmp.removed_items;
      const priceUpF = finalCmp.price_up;
      const priceDownF = finalCmp.price_down;

      const productsData = Object.entries(allProducts).map(([k, p]) => [k, p]);
      const productsOrder = Object.keys(allProducts);

      // Final save (reload from disk, write only this run's fields).
      let productsSavedFinal = true;
      let finalShrinkGuard = '';
      let finalPrevValidCount = Object.keys(prevMap).length;
      let removedItemsF = removedItemsF0;
      let removedCountFinal = removedCountF;
      await store.withProfilesWriteLock( async () => {
        const profilesNow = await store.loadProfiles();
        const profileOnDisk = isPlainObject(profilesNow[pkFinal]) ? profilesNow[pkFinal] : profile;
        const diskValidNow = extractCountValidProducts(Array.isArray(profileOnDisk.products) ? profileOnDisk.products : []);
        finalPrevValidCount = Math.max(finalPrevValidCount, diskValidNow);
        const finalNewValidCount = extractCountValidProducts(allProducts);
        const finalShrinkRes = extractShouldBlockShrinkage(finalPrevValidCount, finalNewValidCount, {
          incomplete: Boolean(detailIncomplete || ranOut),
          had_errors: detailFail > 0 || detailNoField > 0 || detailCapped > 0 || hadListFetchErrors,
          stopped_early: stoppedByEarlySignal,
          stage: 'final_save',
        });
        if (finalShrinkRes.blocked) {
          productsSavedFinal = false;
          finalShrinkGuard = String(finalShrinkRes.reason);
          removedItemsF = [];
          removedCountFinal = 0;
          if (detailIncomplete && detailSuppliesPrice) {
            await this.writeStagingRaw(pkFinal, allProducts, detailCycle);
          } else {
            await this.clearStaging(pkFinal);
          }
        } else {
          profileOnDisk.settingsUpdatedAt = store.profileSettingsTimestamp(profileOnDisk);
          // v10.793: stable first-seen timestamps — created_ts is
          // written once (carried from the previous save) and never
          // moves again; updated_ts tracks the latest save. This
          // keeps Torob date_added stable across re-extracts.
          {
            const stampNow = this.now();
            for (const entry of productsData) {
              const k = Array.isArray(entry) ? entry[0] : (entry?.key ?? '');
              const p = Array.isArray(entry) ? entry[1] : entry;
              if (!p || typeof p !== 'object') continue;
              const prevTs = parseInt(prevByKey[k]?.created_ts ?? prevByKey[k]?.created_at ?? 0, 10) || 0;
              p.created_ts = prevTs || (parseInt(p.created_ts ?? p.created_at ?? 0, 10) || 0) || stampNow;
              if (!p.created_at) p.created_at = p.created_ts;
              p.updated_ts = stampNow;
            }
          }
          profileOnDisk.products = productsData;
          profileOnDisk.productsOrder = productsOrder;
          profileOnDisk.updatedAt = this.now();
          profileOnDisk._extract_shrink_guard_tries = 0;
          if (!detailIncomplete && !ranOut) await this.clearStaging(pkFinal);
        }
        profileOnDisk._extract_stage = (phase === 'list' && detailConfigured)
          ? 'list_done'
          : ((detailIncomplete || ranOut) ? 'detail' : 'complete');
        profileOnDisk._extract_detail_cycle = detailCycle;
        profileOnDisk._extract_resume_needed = (detailIncomplete || ranOut) ? 1 : 0;
        if (!detailIncomplete && !ranOut && (phase !== 'list' || !detailConfigured)) {
          profileOnDisk._extract_list_incomplete = false;
          profileOnDisk._extract_resume_req = 0;
          profileOnDisk._extract_resume_from = 0;
          profileOnDisk._extract_resume_phase = '';
          profileOnDisk._extract_want_detail = 0;
        }
        if (ranOut) {
          profileOnDisk._extract_stage = 'list';
          profileOnDisk._extract_list_incomplete = true;
        }
        profileOnDisk._extract_stage_at = this.now();
        profileOnDisk._extract_detail_done = detailDone;
        profileOnDisk._extract_detail_total = detailTotal;
        if (phase === 'detail' && !detailIncomplete && !ranOut) {
          delete profileOnDisk._sync_detail_scope_keys;
          delete profileOnDisk._sync_detail_scope_meta;
        }
        profilesNow[pkFinal] = profileOnDisk;
        await store.saveProfilesGuarded(profilesNow, { allowDelete: true });
      });

      const finalComplete = phase === 'list' || (!detailIncomplete && !ranOut);
      const evidenceFinal = evidenceSummary(listStopReason, listNaturalEnd);
      const evidenceReport = evidenceSummary(listStopReason, listNaturalEnd, true);
      const reportedFinalCount = productsSavedFinal ? Object.keys(allProducts).length : finalPrevValidCount;
      evidenceFinal.saved_product_count = reportedFinalCount;
      evidenceFinal.run_extracted_count = Object.keys(seenKeys).length;
      evidenceFinal.invalid_rows = invalidExtracted;
      evidenceReport.saved_product_count = reportedFinalCount;
      evidenceReport.run_extracted_count = Object.keys(seenKeys).length;
      evidenceReport.invalid_rows = invalidExtracted;

      const finalLog = [finalComplete
        ? `✅ استخراج تکمیل شد — ${reportedFinalCount} محصول`
        : '⏸ استخراج جزئیات موقتاً متوقف شد — صفِ باقی‌مانده حفظ شده است'];
      if (!productsSavedFinal) {
        finalLog.push(`🛡 گارد حفاظت نتایج: ${finalPrevValidCount} محصول قبلی ثابت نگه داشته شد (خروجی ناقص/کاهش‌یافته ذخیره نشد)`);
      }
      if (oosPruneBlocked) {
        finalLog.push('🛡 گارد حفاظت موجودی: حذف دسته‌جمعی ناموجودهای مشکوک متوقف شد تا کاتالوگ پروفایل آسیب نبیند');
      }
      if (invalidOld > 0 || invalidExtracted > 0) {
        finalLog.push(`🧹 ${invalidOld + invalidExtracted} ردیف بدون عنوان یا قیمت از پروفایل کنار گذاشته شد`);
      }
      finalLog.push(`   • 🆕 ${newCountF} جدید · 💰 ${priceChangedF} تغییر قیمت · ❌ ${removedCountFinal} حذف‌شده · ⏭ ${unchangedF} بدون تغییر`);
      if (detailTotal > 0) {
        finalLog.push(
          `   • 🔍 جزئیات: ${detailOk} صفحه باز شد`
          + (detailFail > 0 ? ` · ${detailFail} باز نشد` : '')
          + (detailCapped > 0 ? ` · ${detailCapped} با حفظ دادهٔ قبلی رد شد` : '')
          + ` · ${detailFields} فیلد`,
        );
        if (galleryCfg.enabled) finalLog.push(`   • 🖼 گالری: ${galleryImgsTotal} تصویر از ${galleryFound} محصول`);
        if (galleryCfg.enabled && detailOk > 0 && galleryImgsTotal === 0) {
          finalLog.push(`   • ⛔ گالری روشن است ولی هیچ تصویری پیدا نشد${galleryCfg.box !== '' ? ` — کادر گالری: ${cpSlice(String(galleryCfg.box), 0, 40)}` : ' — کادر گالری تنظیم نشده'}`);
          finalLog.push('   • یعنی سلکتور کادر با صفحهٔ محصول نمی‌خواند، یا عکس‌ها با جاوااسکریپت می‌آیند');
        }
        if (varFound > 0) finalLog.push(`   • 🎨 ${varFound} محصول تنوع دارد`);
        if (stockOut > 0 || stockBack > 0) finalLog.push(`   • 📦 موجودی: ${stockOut} ناموجود شد · ${stockBack} دوباره موجود شد`);
        if (detailNoField > 0) finalLog.push(`   • ⚠️ ${detailNoField} محصول هیچ فیلدی نداد — سلکتورها را بررسی کنید`);
        if (failSamples.length) finalLog.push(`   • ✗ ${failSamples.join(' | ')}`);
      }

      const avgPpm = Math.max(0, Math.round((Object.keys(allProducts).length * 60) / Math.max(1, this.now() - startedAt)));
      await this.writeProgress({
        running: false, done: finalComplete, paused: !finalComplete, resume_needed: !finalComplete,
        total: (autoPageMode ? totalPages : maxPages) + detailTotal,
        current: totalPages + detailDone, started_at: startedAt, finished_at: this.now(),
        avg_ppm: avgPpm, last_progress_ts: this.now(), queue_id: queueId,
        recent_log: finalLog, total_log_count: totalPages + detailDone + 1,
        extracted: reportedFinalCount, new: newCountF, price_changed: priceChangedF,
        removed: removedCountFinal, unchanged: unchangedF, price_up: priceUpF, price_down: priceDownF,
        new_items: newItemsF, changed_items: changedItemsF, removed_items: removedItemsF,
        products_saved: productsSavedFinal, guard: finalShrinkGuard,
        profile_key: profileKey, total_pages: totalPages, list_evidence: evidenceFinal,
        detail_current: detailDone, detail_skip_why: skipWhy, detail_no_link: noLink,
        detail_already: alreadyDone,
        phase: (phase !== 'list' && detailTotal > 0)
          ? (detailExtractMode === 'inline' && phase !== 'detail' ? 'list_detail' : 'detail')
          : 'list',
        detail_ok: detailOk, detail_fail: detailFail, detail_capped: detailCapped,
        detail_fields: detailFields, detail_nofield: detailNoField, detail_total: detailTotal,
        gallery_products: galleryFound, gallery_images: galleryImgsTotal, variation_products: varFound,
        ...stageProgressMeta,
      });

      await this.saveReport(queueId, {
        new_items: newItemsF,
        changed_items: changedItemsF,
        removed_items: removedItemsF,
        unchanged: unchangedF,
        price_up: priceUpF,
        price_down: priceDownF,
        extracted: reportedFinalCount,
        products_saved: productsSavedFinal,
        guard: finalShrinkGuard,
        list_evidence: evidenceReport,
        profile_name: profile.name ?? profileKey,
        started_at: startedAt,
        finished_at: this.now(),
        avg_ppm: avgPpm,
      });

      await this.updateQueueRow(queueId, (e) => {
        e.status = finalComplete ? 'done' : 'paused';
        e.products_count = reportedFinalCount;
        e.products_saved = productsSavedFinal;
        e.list_evidence = evidenceFinal;
        if (finalShrinkGuard !== '') e.guard = finalShrinkGuard;
        e.total = detailTotal;
        e.current = detailDone;
        e.resume_needed = finalComplete ? 0 : 1;
        if (finalComplete) e.done_at = this.now(); else delete e.done_at;
        e.new = newCountF; e.price_changed = priceChangedF; e.removed = removedCountFinal;
        e.unchanged = unchangedF; e.price_up = priceUpF; e.price_down = priceDownF;
        e.gallery_images = galleryImgsTotal; e.gallery_products = galleryFound;
        e.detail_ok = detailOk; e.detail_fail = detailFail; e.detail_capped = detailCapped;
        e.detail_fields = detailFields; e.variation_products = varFound;
        e.detail_total = detailTotal; e.detail_skip_why = skipWhy;
        e.detail_no_link = noLink; e.detail_already = alreadyDone;
        e.gallery_enabled = Boolean(galleryCfg.enabled);
        e.gallery_blank = galleryCfg.enabled && detailOk > 0 && galleryImgsTotal === 0 ? 1 : 0;
        e.gallery_box = String(galleryCfg.box ?? '');
        e.has_report = true;
        return e;
      });

      await releaseLock();
      const finalResult = {
        ok: finalComplete && productsSavedFinal,
        queue_id: queueId, extracted: reportedFinalCount,
        new: newCountF, price_changed: priceChangedF, removed: removedCountFinal,
        unchanged: unchangedF, price_up: priceUpF, price_down: priceDownF,
        new_items: newItemsF, changed_items: changedItemsF, removed_items: removedItemsF,
        products_saved: productsSavedFinal, guard: finalShrinkGuard,
        list_evidence: evidenceFinal, profile_key: profileKey,
        detail_done: detailDone, detail_total: detailTotal, detail_ok: detailOk,
        detail_fail: detailFail, detail_capped: detailCapped,
        ran_out: Boolean(ranOut), resume_needed: !finalComplete, partial: !finalComplete,
        error: (finalComplete && productsSavedFinal) ? '' : (finalShrinkGuard !== '' ? 'catalog_guard_blocked' : 'extraction_incomplete'),
        extract_stage: !finalComplete ? 'detail' : ((phase === 'list' && detailConfigured) ? 'list_done' : 'complete'),
        stock_out: stockOut, stock_back: stockBack,
        trigger, origin_trigger: originTrigger,
      };
      if (this.afterExtractHook) {
        try { await this.afterExtractHook(finalResult, profile); } catch { /* send pipeline must never break extraction */ }
      }
      return finalResult;
    } catch (err) {
      // Never leave the shared progress/queue claiming "running" forever.
      try {
        await this.writeProgress({
          running: false, done: false, paused: true, resume_needed: true, resumable: true,
          error: `خطای داخلی: ${cpSlice(String(err?.message || err), 0, 180)}`,
          started_at: startedAt, last_progress_ts: this.now(), queue_id: queueId, profile_key: profileKey,
          recent_log: [`❌ خطای داخلی استخراج: ${cpSlice(String(err?.message || err), 0, 180)}`],
          total_log_count: 1,
        });
        await this.updateQueueRow(queueId, (e) => {
          if (e.status === 'running') {
            e.status = 'paused'; e.resumable = true; e.resume_needed = 1;
            e.error = `خطای داخلی: ${cpSlice(String(err?.message || err), 0, 180)}`;
          }
          return e;
        });
      } catch { /* ignore */ }
      this._releaseSlot(queueId);
      return { ok: false, queue_id: queueId, error: String(err?.message || err), profile_key: profileKey };
    }
  }

  // -- auto-resume --------------------------------------------------------------

  /** Simplified-but-faithful s4AutoResumeInterruptedExtractions(). */
  async autoResume(source = 'auto', throttled = true) {
    const cn = await this.store.loadConnections();
    if (Object.prototype.hasOwnProperty.call(cn, 'auto_resume') && phpEmpty(cn.auto_resume)) {
      return { ok: true, disabled: true, source };
    }
    const now = this.now();
    const minGap = source === 'worker_loop' ? 8 : 5;
    if (throttled && this._lastPulseAt > 0 && now - this._lastPulseAt < minGap) {
      return { ok: true, throttled: true, source };
    }
    this._lastPulseAt = now;
    const stallCfg = ['worker_loop', 'parallel_finish', 'cron'].includes(source)
      ? 60
      : Math.max(75, Math.min(180, parseInt(cn.stall_after ?? 120, 10) || 120));

    const queue = await this.readQueue();
    const progress = await this.readProgress();
    const runningRows = queue.entries.filter((e) => e && e.status === 'running').length;
    const pausedKeys = [];

    for (const row of queue.entries) {
      // v10.813 self-heal: a paused row whose runner is demonstrably
      // alive (slot owned) carries a stale label from a sweep/segment
      // writer — restore 'running'. User stops are never healed.
      if (row && row.status === 'paused' && !row.stop_requested && !row.stopped_by_user
        && String(row.paused_by ?? '') !== 'user') {
        const hqid = String(row.id ?? '');
        if (hqid && this.runningMap.has(hqid)) {
          await this.updateQueueRow(hqid, (e) => {
            if (e.status === 'paused') { e.status = 'running'; e.updated_at = this.now(); delete e.done_at; }
            return e;
          });
          continue;
        }
      }
      if (!row || row.status !== 'running') continue;
      if (row.stop_requested || row.stopped_by_user || String(row.paused_by ?? '') === 'user') continue;
      const qid = String(row.id ?? '');
      if (!qid) continue;
      const ownerPresent = this.runningMap.has(qid);
      const beat = Math.max(
        parseInt(row.last_product_progress_at ?? 0, 10) || 0,
        parseInt(row.updated_at ?? 0, 10) || 0,
        String(progress.queue_id ?? '') === qid ? (parseInt(progress.last_progress_ts ?? 0, 10) || 0) : 0,
        this.lockBeatForQueue(qid),
      );
      const idle = beat > 0 ? now - beat : Number.MAX_SAFE_INTEGER;
      const recentBoot = Math.max(
        parseInt(row.started_at ?? 0, 10) || 0,
        parseInt(row.resume_requested_at ?? 0, 10) || 0,
        parseInt(row.updated_at ?? 0, 10) || 0,
      );
      if (!ownerPresent && idle < 40 && recentBoot > 0 && now - recentBoot < 40) continue;
      if (ownerPresent && idle > 900) {
        // Wedged in-memory run: no beat for >15min (every fetch/page has a
        // timeout, so this means the runner is stuck). Force-release the
        // slot + pump flag so the checkpoint pause/resume below can act —
        // otherwise `alreadyActive` blocks resumption forever and the
        // serial pump stays frozen for every other profile too (v10.792).
        try { console.error(`[extract] force-releasing wedged run queue=${qid} profile=${row.profile_key ?? ''} after ${idle}s without beat`); } catch { /* ignore */ }
        this._releaseSlot(qid);
        this.pump();
      }
      // v10.813: a live runner owns this row — quiet periods (Snappshop
      // rests, slow fetches) are not stalls. Only the wedged case
      // above (idle > 900s, slot force-released) may pause it.
      if (ownerPresent && idle <= 900) continue;

      const phaseGuess = String(row.resume_phase ?? row.phase ?? (String(progress.queue_id ?? '') === qid ? progress.phase : '') ?? 'list') === 'detail' ? 'detail' : 'list';
      const prods = Math.max(parseInt(row.run_extracted ?? 0, 10) || 0, parseInt(row.products_count ?? 0, 10) || 0);
      let rp = Math.max(1, parseInt(row.resume_page ?? row.current ?? 1, 10) || 1);
      if (rp > 1) rp = Math.max(1, rp - 1);
      await this.updateQueueRow(qid, (e) => {
        e.status = 'paused';
        e.resumable = true;
        e.resume_needed = 1;
        e.resume_phase = phaseGuess;
        if (phaseGuess === 'list') e.resume_page = rp;
        if (prods <= 0) { e.retryable = true; e.retry_reason = 'worker_stalled_before_products'; }
        e.error = prods > 0
          ? `بی‌حرکت ماند (${idle === Number.MAX_SAFE_INTEGER ? '—' : idle}ث) — ادامهٔ خودکار از checkpoint`
          : `بی‌حرکت ماند پیش از ثبت محصول (${idle === Number.MAX_SAFE_INTEGER ? '—' : idle}ث) — ادامهٔ امن دوباره صف می‌شود`;
        delete e.done_at;
        return e;
      });
      const pk = String(row.profile_key ?? '');
      if (pk !== '') {
        pausedKeys.push(pk);
        const profiles = await this.store.loadProfiles();
        const one = profiles[pk];
        if (isPlainObject(one)) {
          one._extract_stage = 'stopped';
          one._extract_resume_phase = phaseGuess;
          one._extract_list_incomplete = phaseGuess === 'list';
          if (phaseGuess === 'list' && !one._extract_resume_from) one._extract_resume_from = rp;
          one._extract_stage_at = now;
          await this.store.saveOneProfile(pk, one);
        }
      }
    }

    // Candidates: paused queue rows + checkpointed profiles.
    const profiles = await this.store.loadProfiles();
    const queueNow = await this.readQueue();
    const candidates = [];
    const seenPk = new Set();
    const consider = (pk, qid) => {
      if (!pk || seenPk.has(pk)) return;
      seenPk.add(pk);
      candidates.push({ key: pk, queue_id: qid || '' });
    };
    for (const pk of pausedKeys) consider(pk, '');
    for (const e of queueNow.entries) {
      if (!e || !['paused', 'failed'].includes(String(e.status ?? ''))) continue;
      if (e.auto_resume_blocked || e.stopped_by_user) continue;
      consider(String(e.profile_key ?? ''), String(e.id ?? ''));
    }
    for (const [pk, pr] of Object.entries(profiles)) {
      if (!isPlainObject(pr)) continue;
      const stage = String(pr._extract_stage ?? '');
      if (pr._extract_resume_needed || pr._extract_resume_req || pr._extract_list_incomplete
        || ['list', 'detail', 'stopped'].includes(stage)) {
        consider(pk, '');
      }
    }

    const tryLimit = Math.max(1, Math.min(10, parseInt(cn.auto_resume_max ?? 3, 10) || 3));
    const resumed = [];
    const skipped = [];
    for (const cand of candidates) {
      const rk = cand.key;
      let rqId = cand.queue_id;
      const fresh = profiles[rk];
      if (!isPlainObject(fresh)) continue;
      if (!rqId) {
        // v10.813: reuse the profile's existing resumable row instead
        // of minting a fresh queue id — fresh ids churned detail
        // segments (each superseding the last) and bypassed the
        // stopped_by_user guard below.
        let bestRow = null;
        for (const e of queueNow.entries) {
          if (!e || e.profile_key !== rk) continue;
          const rst = String(e.status ?? '');
          if (rst !== 'paused' && rst !== 'failed') continue;
          if (e.resumable === false) continue;
          if (!bestRow || (parseInt(e.updated_at ?? 0, 10) || 0) >= (parseInt(bestRow.updated_at ?? 0, 10) || 0)) bestRow = e;
        }
        if (bestRow) rqId = String(bestRow.id ?? '');
      }
      if (rqId) {
        const row = queueNow.entries.find((e) => e && e.id === rqId);
        if (!row || row.stopped_by_user || String(row.paused_by ?? '') === 'user') {
          skipped.push({ key: rk, queue_id: rqId, reason: 'stopped_by_user' });
          continue;
        }
      }
      const alreadyActive = Boolean(this._slotForProfile(rk))
        || this.jobs.some((j) => j.profileKey === rk)
        || queueNow.entries.some((e) => e && e.profile_key === rk && e.id !== rqId && ['running', 'waiting'].includes(String(e.status ?? '')));
      if (alreadyActive) {
        skipped.push({ key: rk, queue_id: rqId, reason: 'already_running_or_queued' });
        continue;
      }
      const rSig = extractResumeSig(fresh);
      // v10.801: a checkpoint parked after repeated zero-progress
      // resumes stays parked (same signature) until a manual resume
      // clears the flag in resumePrepare.
      const blockedMeta = isPlainObject(fresh._extract_auto_blocked) ? fresh._extract_auto_blocked : null;
      if (blockedMeta && String(blockedMeta.sig ?? '') === rSig) {
        skipped.push({ key: rk, queue_id: rqId, reason: 'parked_no_progress', tries: parseInt(blockedMeta.tries ?? 0, 10) || 0 });
        continue;
      }
      const rMeta = isPlainObject(fresh._extract_resume_meta) ? fresh._extract_resume_meta : {};
      let rTries = parseInt(rMeta.tries ?? 0, 10) || 0;
      const rPrevAt = parseInt(rMeta.at ?? 0, 10) || 0;
      if (String(rMeta.ver ?? '') === APP_VERSION && String(rMeta.sig ?? '') === rSig && rPrevAt > 0 && now - rPrevAt < AUTO_RESUME_WINDOW) {
        rTries++;
      } else {
        rTries = 0;
      }
      if (rTries >= 8) {
        // Park: this exact checkpoint produced no progress across
        // many resumes — stop the work-a-bit/stop-again churn and
        // surface a clear, manual-action-needed state instead.
        if (rqId) {
          await this.updateQueueRow(rqId, (e) => {
            e.auto_resume_blocked = true;
            e.auto_resume_blocked_at = now;
            e.error = 'چندین ادامهٔ خودکار بدون پیشرفت (همان checkpoint) — متوقف شد تا دستی بررسی شود؛ با «ادامه» از صف دوباره می‌شود';
            return e;
          });
        }
        fresh._extract_auto_blocked = { sig: rSig, at: now, tries: rTries, ver: APP_VERSION };
        await this.store.saveOneProfile(rk, fresh);
        skipped.push({ key: rk, queue_id: rqId, reason: 'parked_no_progress', tries: rTries });
        continue;
      }
      if (rTries >= tryLimit) {
        // v10.801: stronger backoff (was 30s doubling to 15min —
        // three snappshop profiles re-tripping 429 every minute).
        const backoff = Math.min(1800, 60 * (2 ** Math.min(5, Math.max(0, rTries - tryLimit + 1))));
        if (now - rPrevAt < backoff) {
          skipped.push({ key: rk, queue_id: rqId, reason: 'backoff', retry_after: backoff - (now - rPrevAt) });
          continue;
        }
      }
      const rPhase = extractResumePhase(fresh);
      const runPhase = (rPhase === 'list' && fresh._extract_want_detail) ? 'all' : rPhase;
      const dMode = normalizeDetailExtractMode(String(fresh.detailExtractMode ?? 'two_stage'));
      fresh._extract_resume_meta = { sig: rSig, at: now, tries: rTries, ver: APP_VERSION };
      await this.store.saveOneProfile(rk, fresh);
      const queueId = rqId || `ex_${rk}_${now}_${randomBytes(3).toString('hex')}`;
      this.enqueue({
        profileKey: rk, trigger: 'auto_resume', phase: runPhase, forceAll: false,
        reservedQueueId: queueId, maxPagesOverride: -1, detailModeOverride: dMode,
        originTrigger: 'periodic',
      });
      resumed.push({ key: rk, queue_id: queueId, phase: runPhase, via: 'worker' });
    }

    return { ok: true, source, paused_stalled: pausedKeys, resumed, skipped, browser_resume: null, dispatch: [] };
  }

  // -- cron ----------------------------------------------------------------------

  async cronTick() {
    const resumed = await this.autoResume('cron', false);
    await this.queueCleanupTick(false).catch(() => {}); // v10.839: periodic finished-row cleanup
    const cn = await this.store.loadConnections();
    const profiles = await this.store.loadProfiles();
    const syncState = (await this.store.readJsonRaw('sync_state.json')) || {};
    const state = isPlainObject(syncState) ? syncState : {};
    const now = this.now();
    const results = [];
    let stateDirty = false;
    const queueForPeriodic = ((await this.readQueue().catch(() => ({ entries: [] }))).entries || []);
    for (const [key, profile] of Object.entries(profiles)) {
      if (!isPlainObject(profile)) continue;
      const syncCfg = isPlainObject(profile.syncConfig) ? profile.syncConfig : {};
      if (!syncCfg.enabled) continue;
      const syncKey = key;
      const interval = Math.max(0, parseInt(syncCfg.interval ?? 3600, 10) || 0);
      const lastRun = parseInt(state[syncKey]?.lastRun ?? 0, 10) || 0;
      // v10.793 circuit breaker: after 3 consecutive periodic-sync
      // failures the profile is paused instead of retrying every
      // tick (mantoo used to hammer a dead host every few minutes
      // despite a 12h interval). Auto-resumes after the pause.
      const pausedUntil = parseInt(state[syncKey]?.paused_until ?? 0, 10) || 0;
      if (pausedUntil > now) {
        results.push({ profile_key: key, status: 'circuit_open', retry_at: pausedUntil, remaining: pausedUntil - now });
        continue;
      }
      if (interval > 0 && now - lastRun < interval) {
        results.push({ profile_key: key, status: 'not_due', remaining: interval - (now - lastRun) });
        continue;
      }
      // v10.801: never fresh-start over an existing resumable
      // checkpoint — auto-resume (already run this tick) owns it.
      // Parked checkpoints are exempt: the circuit breaker below
      // throttles their repeated periodic failures.
      {
        const cpRow = queueForPeriodic.find((e) => e && e.profile_key === key && queueRowIsActive(e) && !e.auto_resume_blocked);
        const profBlocked = isPlainObject(profile._extract_auto_blocked);
        const hasCheckpoint = (Boolean(cpRow)
          || Boolean(profile._extract_resume_needed || profile._extract_list_incomplete
            || ['list', 'detail', 'stopped'].includes(String(profile._extract_stage ?? '')))) && !profBlocked;
        if (hasCheckpoint) {
          results.push({ profile_key: key, status: 'checkpoint_active', queue_id: cpRow?.id ?? '' });
          continue;
        }
      }
      state[syncKey] = { ...(isPlainObject(state[syncKey]) ? state[syncKey] : {}), lastRun: now, status: 'running_extract' };
      stateDirty = true;
      const withDetail = Object.prototype.hasOwnProperty.call(profile, 'backendExtractWithDetail')
        ? Boolean(profile.backendExtractWithDetail) : true;
      const exRes = await this.runExtract({
        profileKey: key, trigger: 'periodic_sync',
        phase: withDetail ? 'all' : 'list',
        originTrigger: 'periodic',
      });
      results.push({
        profile_key: key,
        status: exRes.ok ? 'extracted' : (exRes.locked ? 'deferred_locked' : 'failed'),
        extracted: exRes.extracted ?? 0,
        queue_id: exRes.queue_id ?? '',
        error: exRes.error ?? '',
        // Destination sync (Woo/Basalam push) is staged separately (Stage 6).
        sync_deferred: true,
      });
      if (exRes.ok) {
        state[syncKey] = { ...(isPlainObject(state[syncKey]) ? state[syncKey] : {}), fail_streak: 0, paused_until: 0 };
      } else if (!exRes.locked) {
        const streak = (parseInt(state[syncKey]?.fail_streak ?? 0, 10) || 0) + 1;
        state[syncKey] = { ...(isPlainObject(state[syncKey]) ? state[syncKey] : {}), fail_streak: streak };
        if (streak >= 3) {
          const pauseSec = Math.max(3600, interval > 0 ? interval * 2 : 3600);
          state[syncKey].paused_until = now + pauseSec;
          try { console.error(`[extract] circuit breaker open for ${key}: ${streak} consecutive failures, paused ${pauseSec}s`); } catch { /* ignore */ }
        }
      }
      state[syncKey] = {
        ...(isPlainObject(state[syncKey]) ? state[syncKey] : {}),
        // Slot-busy deferrals keep the old lastRun so the next tick retries.
        lastRun: exRes.locked ? lastRun : now,
        status: exRes.locked ? 'deferred_locked' : (exRes.ok ? 'idle' : 'extract_failed'),
        last_extract_queue_id: exRes.queue_id ?? '',
        last_extract_error: exRes.error ?? '',
      };
      stateDirty = true;
    }
    if (stateDirty) await this.store.writeJson('sync_state.json', state);
    const summary = {
      ok: true,
      version: APP_VERSION,
      time: now,
      auto_resume: resumed,
      profile_extraction: { results },
      profiles: results,
    };
    await this.store.writeJson('cron_last_run.json', summary).catch(() => {});
    return summary;
  }

  // -- endpoint payloads -----------------------------------------------------------

  async backendExtract(fields, query) {
    const get = (k) => (query && query.get(k) !== null && query.get(k) !== undefined && query.get(k) !== '')
      ? query.get(k)
      : (fields[k] ?? '');
    let profileKey = String(get('profile_key') ?? '').trim();
    if (profileKey === '') {
      const u = normalizeInputUrl(String(get('url') ?? ''));
      if (u !== '' && validAbsoluteUrl(u)) profileKey = profileKeyOf(u);
    }
    let phaseIn = String(get('phase') ?? 'list');
    if (!['all', 'list', 'detail'].includes(phaseIn)) phaseIn = 'list';
    const forceAllIn = !phpEmpty(get('force_all'));
    const resumeRequested = !phpEmpty(get('resume'));
    const resumeQueueId = String(get('queue_id') ?? '').trim();
    let requestedMaxPages;
    const pagesRaw = get('pages');
    if (pagesRaw !== null && pagesRaw !== undefined && pagesRaw !== '') {
      requestedMaxPages = Math.max(0, parseInt(pagesRaw, 10) || 0);
    } else {
      const profs = await this.store.loadProfiles();
      requestedMaxPages = Math.max(0, parseInt(profs[profileKey]?.pages ?? 0, 10) || 0);
    }
    const detailModeRaw = get('detail_mode');
    const detailModeIn = (detailModeRaw !== null && detailModeRaw !== undefined && String(detailModeRaw).trim() !== '')
      ? normalizeDetailExtractMode(String(detailModeRaw)) : '';
    if (detailModeIn !== '' && profileKey !== '') {
      const profs = await this.store.loadProfiles();
      const one = profs[profileKey];
      if (isPlainObject(one) && normalizeDetailExtractMode(String(one.detailExtractMode ?? 'two_stage')) !== detailModeIn) {
        one.detailExtractMode = detailModeIn;
        await this.store.saveOneProfile(profileKey, one);
      }
    }
    const direct = !phpEmpty(get('direct'));
    const originTrigger = String(get('origin_trigger') ?? 'manual');

    if (resumeRequested) {
      const prep = await this.resumePrepare(profileKey, resumeQueueId, true);
      if (!prep.ok) {
        if (prep.reason === 'lock_held') {
          await this.rememberRetryableCheckpoint(profileKey, phaseIn, 'extract_lock_busy');
          return {
            ok: false, queued: true, retryable: true, locked: true,
            profile_key: profileKey, message: 'استخراج در صف ادامه پس از آزادشدن قفل قرار گرفت',
            job: { profile_key: profileKey, phase: phaseIn },
          };
        }
        return { ok: false, locked: false, error: 'checkpoint استخراج قابل رزرو نیست — اجرای موازی ساخته نشد' };
      }
      phaseIn = prep.phase;
      const runPhase = (phaseIn === 'list') ? phaseIn : phaseIn;
      await this.clearGlobalStopSignal();
      const job = {
        profileKey, trigger: 'manual_resume', phase: runPhase, forceAll: false,
        reservedQueueId: prep.queue_id, maxPagesOverride: requestedMaxPages,
        detailModeOverride: detailModeIn, originTrigger,
      };
      if (direct) {
        const result = await this.runExtract(job);
        return { ...result, profile_key: profileKey, phase: phaseIn };
      }
      const enq = this.enqueue(job);
      return {
        ok: true, started: true, queued: true, worker: true, resuming: true,
        profile_key: profileKey, phase: phaseIn,
        detail_mode: detailModeIn !== '' ? detailModeIn : null,
        max_pages: requestedMaxPages, queue_id: prep.queue_id, job_id: enq.job_id,
        note: 'operation queued for persistent worker',
      };
    }

    await this.clearGlobalStopSignal();
    const job = {
      profileKey, trigger: 'manual', phase: phaseIn, forceAll: forceAllIn,
      reservedQueueId: resumeQueueId, maxPagesOverride: requestedMaxPages,
      detailModeOverride: detailModeIn, originTrigger,
    };
    if (direct) {
      const result = await this.runExtract(job);
      return { ...result, profile_key: profileKey, phase: phaseIn };
    }
    const enq = this.enqueue(job);
    return {
      ok: true, started: true, queued: true, worker: true,
      profile_key: profileKey, phase: phaseIn,
      detail_mode: detailModeIn !== '' ? detailModeIn : null,
      max_pages: requestedMaxPages, queue_id: enq.queue_id || undefined, job_id: enq.job_id,
      note: 'operation queued for persistent worker',
    };
  }

  async extractResume(fields, query) {
    const get = (k) => (query && query.get(k)) ? query.get(k) : (fields[k] ?? '');
    let pk = String(get('profile_key') ?? '').trim();
    const qid = String(get('queue_id') ?? '').trim();
    if (pk === '' && qid !== '') {
      const q = await this.readQueue();
      const row = q.entries.find((e) => e && e.id === qid);
      if (row) pk = String(row.profile_key ?? '');
    }
    if (pk === '') return { ok: false, error: 'profile_key لازم است' };
    const profiles = await this.store.loadProfiles();
    if (!isPlainObject(profiles[pk])) return { ok: false, error: 'پروفایل یافت نشد' };
    const prep = await this.resumePrepare(pk, qid, true);
    if (!prep.ok) {
      const msg = prep.reason === 'resume_row_not_found_or_not_resumable'
        ? 'همان ردیف دیگر قابل ادامه نیست؛ ردیف تازه‌ای ساخته نشد'
        : 'استخراجِ دیگری در حال اجراست — اجرای موازی ساخته نشد';
      return { ok: false, error: msg, reason: prep.reason };
    }
    const prNow = (await this.store.loadProfiles())[pk] ?? profiles[pk];
    const meta = {
      start_page: extractResumeStartPage(prNow),
      page_ok: parseInt(prNow._extract_list_page_ok ?? 0, 10) || 0,
      page_try: parseInt(prNow._extract_list_page_try ?? 0, 10) || 0,
    };
    const runPhase = (prep.phase === 'list' && prNow._extract_want_detail) ? 'all' : prep.phase;
    const detailMode = normalizeDetailExtractMode(String(prNow.detailExtractMode ?? 'two_stage'));
    await this.clearGlobalStopSignal();
    const enq = this.enqueue({
      profileKey: pk, trigger: 'manual_resume', phase: runPhase, forceAll: false,
      reservedQueueId: prep.queue_id, maxPagesOverride: -1, detailModeOverride: detailMode,
      originTrigger: 'manual',
    });
    void enq;
    return {
      ok: true, started: true, resuming: true, worker: true,
      profile_key: pk, phase: prep.phase, run_phase: runPhase,
      start_page: meta.start_page, page_ok: meta.page_ok, page_try: meta.page_try,
      queue_id: prep.queue_id,
      message: `ادامهٔ مرحلهٔ ${prep.phase} از checkpoint به worker سپرده شد`,
    };
  }

  async requestStop(queueIdIn) {
    const qid = String(queueIdIn ?? '').trim();
    const queue = await this.readQueue();
    const progress = await this.readProgress();
    const rows = [];
    if (qid !== '') {
      const row = queue.entries.find((e) => e && e.id === qid);
      if (row) rows.push(row);
    } else {
      for (const e of queue.entries) {
        if (e && ['running', 'waiting'].includes(String(e.status ?? ''))) rows.push(e);
      }
    }
    // Mark rows stop_requested under lock first (visible to the runner).
    await this.store.withLock(QUEUE_FILE, async () => {
      const q2 = await this.readQueue();
      for (const e of q2.entries) {
        if (!e) continue;
        if (rows.some((r) => r.id === e.id)) {
          e.stop_requested = true;
          e.stop_requested_at = this.now();
          e.updated_at = this.now();
        }
      }
      await this.store.writeJson(QUEUE_FILE, q2);
    });
    const stopped = [];
    const pending = [];
    const results = [];
    for (const row of rows) {
      const id = String(row.id ?? '');
      if (!id) continue;
      await this.setStopSignal(id);
      const runnerOwns = this.runningMap.has(id);
      const isPending = runnerOwns || this.jobs.some((j) => j.reservedQueueId === id);
      if (!isPending) {
        await this.updateQueueRow(id, (e) => {
          e.status = 'paused';
          e.paused_at = this.now();
          e.updated_at = this.now();
          e.resumable = true;
          e.resume_needed = 1;
          e.partial = true;
          e.stopped_by_user = true;
          e.paused_by = 'user';
          e.resume_phase = String(e.resume_phase ?? e.phase ?? 'list') === 'detail' ? 'detail' : 'list';
          e.error = 'با دکمهٔ توقف متوقف شد';
          delete e.stop_requested;
          delete e.stop_requested_at;
          return e;
        });
        stopped.push(id);
      } else {
        pending.push(id);
      }
      results.push({
        queue_id: id, job_id: '', signal_sent: false,
        termination_pending: isPending, finalized: !isPending,
      });
      if (String(progress.queue_id ?? '') === id) {
        const phase = String(row.resume_phase ?? row.phase ?? progress.phase ?? 'list') === 'detail' ? 'detail' : 'list';
        const log = isPending ? '⏳ درخواست توقف ثبت شد؛ پردازه در حال آزادکردن قفل است' : '❌ متوقف شد — checkpoint حفظ شد';
        const prevLog = Array.isArray(progress.recent_log) ? progress.recent_log : [];
        await this.writeProgress({
          ...progress,
          running: isPending, done: !isPending, cancelled: !isPending,
          stopped: !isPending, stop_requested: isPending, stop_pending: isPending,
          stopped_by_user: true, partial: true, resumable: true, resume_phase: phase,
          profile_key: String(row.profile_key ?? progress.profile_key ?? ''),
          last_progress_ts: this.now(),
          recent_log: [...prevLog, log].slice(-40),
          total_log_count: Math.max((parseInt(progress.total_log_count ?? 0, 10) || 0) + 1, prevLog.length + 1),
        });
      }
    }
    return {
      ok: true, stopped,
      requested: rows.map((r) => String(r.id ?? '')).filter(Boolean),
      stop_pending: pending, terminated_pids: [], results,
    };
  }

  async pollExtract() {
    let ar = await this.autoResume('poll_extract', true);
    let p = await this.readProgress();
    // Stall watchdog (single-process equivalent of the PHP poller guard).
    if (p.running && !p.done) {
      let beat = tasksHeartbeat(p);
      const lkBeat = this.lockBeatForQueue(String(p.queue_id ?? ''));
      if (lkBeat > beat) beat = lkBeat;
      const workerAlive = this.runningMap.has(String(p.queue_id ?? ''));
      const idle = beat > 0 ? this.now() - beat : Number.MAX_SAFE_INTEGER;
      const cn = await this.store.loadConnections();
      const maxIdle = Math.max(90, parseInt(cn.stall_after ?? 180, 10) || 180);
      if (idle > maxIdle && !workerAlive) {
        const stalePhase = String(p.phase ?? p.resume_phase ?? 'list') === 'detail' ? 'detail' : 'list';
        const hasProds = (parseInt(p.extracted ?? 0, 10) || 0) > 0;
        let rp = Math.max(1, parseInt(p.page ?? p.resume_page ?? 1, 10) || 1);
        if (rp > 1) rp = Math.max(1, rp - 1);
        p.running = false; p.done = false; p.paused = true;
        p.resume_needed = true; p.stalled = true; p.resumable = true;
        p.retryable = !hasProds;
        p.retry_reason = hasProds ? '' : 'worker_stalled_before_products';
        p.resume_phase = stalePhase;
        if (stalePhase === 'list') p.resume_page = rp;
        p.error = hasProds
          ? `استخراج ${idle} ثانیه بی‌حرکت ماند — در حال ادامهٔ خودکار از checkpoint`
          : 'استخراج پیش از ثبت محصول بی‌حرکت ماند؛ ادامهٔ امن دوباره صف می‌شود';
        const prevLog = Array.isArray(p.recent_log) ? p.recent_log : [];
        p.recent_log = [...prevLog, hasProds
          ? `♻️ توقف پردازش پس از ${idle} ثانیه — کارِ انجام‌شده ذخیره شده و خودکار ادامه می‌یابد (${stalePhase === 'detail' ? 'فاز ۲: جزئیات' : `فاز ۱: از صفحهٔ ${rp}`})`
          : '♻️ استخراج پیش از دریافت محصول متوقف شد؛ checkpoint امن برای تلاش دوباره نگه داشته شد'].slice(-40);
        await this.writeProgress(p);
        const pkSave = String(p.profile_key ?? '');
        if (pkSave !== '') {
          const profiles = await this.store.loadProfiles();
          const one = profiles[pkSave];
          if (isPlainObject(one)) {
            one._extract_resume_phase = stalePhase;
            one._extract_list_incomplete = stalePhase === 'list';
            if (stalePhase === 'list') {
              one._extract_list_page_try = parseInt(p.page ?? rp + 1, 10) || (rp + 1);
              one._extract_list_page_ok = Math.max(0, rp);
              one._extract_resume_from = rp;
            }
            one._extract_stage = 'stopped';
            one._extract_stage_at = this.now();
            await this.store.saveOneProfile(pkSave, one);
          }
        }
        await this.updateQueueRow(String(p.queue_id ?? ''), (e) => {
          if (e.status !== 'running') return e;
          if (e.stopped_by_user || String(e.paused_by ?? '') === 'user') return e;
          e.status = 'paused';
          e.error = hasProds
            ? `بی‌حرکت ماند (${idle}ث) — ادامهٔ خودکار در همین ردیف`
            : 'بی‌حرکت ماند پیش از ثبت محصول — ادامهٔ امن دوباره صف می‌شود';
          e.resumable = true; e.resume_needed = 1; e.resume_phase = stalePhase;
          e.retryable = !hasProds;
          e.retry_reason = hasProds ? '' : 'worker_stalled_before_products';
          if (stalePhase === 'list') e.resume_page = rp;
          delete e.done_at;
          delete e.auto_resume_blocked;
          delete e.auto_resume_blocked_at;
          return e;
        });
        ar = await this.autoResume('poll_stall', false);
        p = await this.readProgress();
      }
    }
    if ((p.done || p.ran_out || p.resume_needed || p.paused)
      && (p.resume_needed || p.ran_out || p.paused)
      && !p.cancelled && !p.stopped_by_user) {
      const pk = String(p.profile_key ?? '');
      const continuing = Boolean(this._slotForProfile(pk))
        || this.jobs.some((j) => j.profileKey === pk)
        || (Array.isArray(ar?.resumed) && ar.resumed.some((r) => r.key === pk));
      if (continuing) {
        p.running = true; p.done = false; p.worker_continuing = true; p.auto_resuming = true;
        const prevLog = Array.isArray(p.recent_log) ? p.recent_log : [];
        p.recent_log = [...prevLog, '♻️ ادامهٔ خودکار از checkpoint در حال اجراست…'].slice(-40);
      }
    }
    p.avg_ppm = extractAvgPpmValue(p, this.now());
    return p;
  }

  async queueStatus() {
    // Finalize idle stop-requested rows, then sweep stale running rows.
    let queue = await this.readQueue();
    for (const row of queue.entries) {
      if (row && row.stop_requested) {
        const id = String(row.id ?? '');
        const owned = this.runningMap.has(id) || this.jobs.some((j) => j.reservedQueueId === id);
        if (!owned) {
          await this.updateQueueRow(id, (e) => {
            e.status = 'paused'; e.paused_at = this.now(); e.updated_at = this.now();
            e.resumable = true; e.resume_needed = 1; e.partial = true; e.stopped_by_user = true;
            e.resume_phase = String(e.resume_phase ?? e.phase ?? 'list') === 'detail' ? 'detail' : 'list';
            e.error = 'با دکمهٔ توقف متوقف شد؛ checkpoint حفظ شد';
            delete e.stop_requested; delete e.stop_requested_at;
            return e;
          });
        }
      }
    }
    const cn = await this.store.loadConnections();
    const idleMax = Math.max(120, parseInt(cn.stall_after ?? 300, 10) || 300);
    let progress = await this.readProgress();
    let dirty = false;
    queue = await this.readQueue();
    for (const row of queue.entries) {
      if (!row || row.status !== 'running') continue;
      if (row.stop_requested || row.stopped_by_user || String(row.paused_by ?? '') === 'user') continue;
      const qid = String(row.id ?? '');
      const ownsProgress = String(progress.queue_id ?? '') === qid;
      const beat = Math.max(
        ownsProgress ? (parseInt(progress.last_progress_ts ?? 0, 10) || 0) : 0,
        parseInt(row.last_product_progress_at ?? 0, 10) || 0,
        parseInt(row.updated_at ?? 0, 10) || 0,
        this.lockBeatForQueue(qid),
      );
      const idle = beat > 0 ? this.now() - beat : Number.MAX_SAFE_INTEGER;
      // v10.813: never stale-pause a row owned by a live runner —
      // this sweep runs on every queue poll, and silence during
      // rests/slow fetches trips it while extraction continues.
      const ownerPresentQ = this.runningMap.has(qid);
      if (idle > idleMax && !ownerPresentQ) {
        const rowPh = String(row.resume_phase ?? row.phase ?? (ownsProgress ? progress.phase : '') ?? 'list') === 'detail' ? 'detail' : 'list';
        const rowProds = Math.max(parseInt(row.run_extracted ?? 0, 10) || 0, parseInt(row.products_count ?? 0, 10) || 0,
          ownsProgress ? (parseInt(progress.extracted ?? 0, 10) || 0) : 0);
        let rpQ = Math.max(1, parseInt(row.resume_page ?? row.current ?? (ownsProgress ? progress.page : 1) ?? 1, 10) || 1);
        if (rpQ > 1) rpQ = Math.max(1, rpQ - 1);
        await this.updateQueueRow(qid, (e) => {
          if (rowProds > 0) {
            e.status = 'paused'; e.resumable = true; e.resume_needed = 1; e.resume_phase = rowPh;
            if (rowPh === 'list') e.resume_page = rpQ;
            e.error = `بی‌حرکت ماند (${idle}ث) — ادامهٔ خودکار از checkpoint`;
            delete e.done_at;
          } else {
            e.status = 'paused'; e.resumable = true; e.resume_needed = 1;
            e.retryable = true; e.retry_reason = 'worker_stalled_before_products'; e.resume_phase = rowPh;
            if (rowPh === 'list') e.resume_page = rpQ;
            e.error = `بی‌حرکت ماند پیش از ثبت محصول (${idle}ث) — ادامهٔ امن دوباره صف می‌شود`;
            delete e.done_at; delete e.auto_resume_blocked; delete e.auto_resume_blocked_at;
          }
          return e;
        });
        dirty = true;
        const pkQ = String(row.profile_key ?? '');
        if (pkQ !== '') {
          const profiles = await this.store.loadProfiles();
          const one = profiles[pkQ];
          if (isPlainObject(one)) {
            one._extract_stage = 'stopped';
            one._extract_resume_phase = rowPh;
            one._extract_list_incomplete = rowPh === 'list';
            if (rowPh === 'list') {
              one._extract_resume_from = rpQ;
              one._extract_list_page_try = parseInt(row.current ?? rpQ + 1, 10) || (rpQ + 1);
              one._extract_list_page_ok = Math.max(0, rpQ);
            }
            one._extract_stage_at = this.now();
            await this.store.saveOneProfile(pkQ, one);
          }
        }
      }
    }
    void dirty;
    const ar = await this.autoResume('queue_status', true);
    // v10.839: periodic cleanup of finished rows (default hourly) on the queue poll
    const cleanupRes = await this.queueCleanupTick(false).catch(() => ({ ok: false }));
    queue = await this.readQueue();
    progress = await this.readProgress();
    const cleanupSettings = await this.queueCleanupRead();
    return { ok: true, entries: queue.entries, progress, auto_resume: ar?.resumed ?? [], extract_task_concurrency: extractConcurrencyOf(cn), extract_running: this.runningMap.size, queue_cleanup: { ...this.queueCleanupOut(cleanupSettings, queue), removed_now: cleanupRes?.removed ?? 0 } };
  }

  async extractReport(queueId) {
    const qid = String(queueId ?? '').trim();
    if (qid === '') return { ok: false, error: 'شناسه نامعتبر' };
    let rep = await this.loadReport(qid);
    if (!rep) {
      const p = await this.readProgress();
      if (String(p.queue_id ?? '') === qid) {
        rep = {
          new_items: p.new_items ?? [], changed_items: p.changed_items ?? [],
          removed_items: p.removed_items ?? [], unchanged: p.unchanged ?? 0,
          price_up: p.price_up ?? 0, price_down: p.price_down ?? 0,
          extracted: p.extracted ?? 0, started_at: p.started_at ?? 0,
          finished_at: this.now(),
          avg_ppm: Math.max(0, Math.round(((parseInt(p.extracted ?? 0, 10) || 0) * 60) / Math.max(1, this.now() - (parseInt(p.started_at ?? this.now(), 10) || this.now())))),
          live: true,
        };
      }
    }
    if (!rep) return { ok: false, error: 'گزارشی برای این اجرا ذخیره نشده' };
    return { ok: true, report: rep };
  }

  async queueDelete(queueId) {
    const qid = String(queueId ?? '').trim();
    if (qid === '') return { ok: false, error: 'missing_queue_id' };
    const owned = this.runningMap.has(qid) || this.jobs.some((j) => j.reservedQueueId === qid);
    if (owned) return { ok: false, error: 'queue_row_active', removed: 0 };
    let removed = 0;
    await this.store.withLock(QUEUE_FILE, async () => {
      const q = await this.readQueue();
      const before = q.entries.length;
      q.entries = q.entries.filter((e) => !(e && e.id === qid));
      removed = before - q.entries.length;
      if (removed > 0) await this.store.writeJson(QUEUE_FILE, q);
    });
    if (removed > 0) {
      try { await unlink(this.store.filePath(this.reportFile(qid))); } catch { /* ignore */ }
      await this.clearStopSignal(qid);
    }
    return { ok: true, removed };
  }

  // v10.839: periodic cleanup of finished extract-queue rows (default hourly; 0 = off).
  // "Finished" = done/failed/superseded — the same set as the manual clear-done button.
  // Paused (resumable) rows are never removed.
  async queueCleanupRead() {
    const dflt = { every_hours: 1, last_run: 0, last_removed: 0, updated_at: 0 };
    const s = await this.store.readJsonRaw(QUEUE_CLEANUP_FILE).catch(() => null);
    const out = { ...dflt, ...(isPlainObject(s) ? s : {}) };
    out.every_hours = Math.max(0, Math.min(24, parseInt(out.every_hours ?? 1, 10) || 0));
    return out;
  }

  queueCleanupOut(s, queue) {
    const every = Math.max(0, Math.min(24, parseInt(s?.every_hours ?? 1, 10) || 0));
    const last = parseInt(s?.last_run ?? 0, 10) || 0;
    const next = every > 0 && last > 0 ? Math.max(0, last + every * 3600 - this.now()) : 0;
    let finished = 0;
    for (const e of queue?.entries ?? []) {
      if (e && ['done', 'failed', 'superseded'].includes(String(e.status ?? ''))) finished++;
    }
    return { every_hours: every, last_run: last, last_removed: parseInt(s?.last_removed ?? 0, 10) || 0, next_in_sec: next, finished_count: finished };
  }

  async queueCleanupTick(force = false) {
    const s = await this.queueCleanupRead();
    const every = s.every_hours;
    if (every <= 0 && !force) return { ok: true, skipped: 'disabled' };
    const now = this.now();
    const last = parseInt(s.last_run ?? 0, 10) || 0;
    if (!force && last > 0 && now - last < every * 3600) return { ok: true, skipped: 'not_due', next_in_sec: last + every * 3600 - now };
    let removed = 0;
    const removedIds = [];
    await this.store.withLock(QUEUE_FILE, async () => {
      const q = await this.readQueue();
      const before = q.entries.length;
      const cutoff = every > 0 ? now - every * 3600 : 0; // v10.839: only finished rows older than one interval are removed (a just-finished row stays visible)
      q.entries = q.entries.filter((e) => {
        if (e && ['done', 'failed', 'superseded'].includes(String(e.status ?? ''))) {
          const finAt = parseInt(e.done_at ?? e.updated_at ?? 0, 10) || 0;
          if (force || finAt <= 0 || finAt <= cutoff) { removedIds.push(String(e.id ?? '')); return false; }
        }
        return true;
      });
      removed = before - q.entries.length;
      if (removed > 0) await this.store.writeJson(QUEUE_FILE, q);
    });
    for (const rid of removedIds) {
      if (rid !== '') { try { await unlink(this.store.filePath(this.reportFile(rid))); } catch { /* ignore */ } }
    }
    s.last_run = now;
    s.last_removed = removed;
    s.updated_at = now;
    await this.store.writeJson(QUEUE_CLEANUP_FILE, s).catch(() => {});
    return { ok: true, ran: true, removed };
  }

  async queueCleanupSettings(fields = {}) {
    const s = await this.queueCleanupRead();
    const ev = fields.every_hours;
    if (ev !== undefined && ev !== '' && ev !== null) {
      s.every_hours = Math.max(0, Math.min(24, parseInt(ev, 10) || 0));
      s.updated_at = this.now();
      await this.store.writeJson(QUEUE_CLEANUP_FILE, s).catch(() => {});
    }
    let removed = 0;
    if (fields.run_now) {
      const r = await this.queueCleanupTick(true);
      removed = r.removed ?? 0;
    }
    const fresh = await this.queueCleanupRead();
    const queue = await this.readQueue();
    return { ok: true, removed, settings: this.queueCleanupOut(fresh, queue) };
  }

  async queueClearDone() {
    const queue = await this.readQueue();
    const before = queue.entries.length;
    for (const e of queue.entries) {
      if (e && ['done', 'failed', 'superseded'].includes(String(e.status ?? ''))) {
        try { await unlink(this.store.filePath(this.reportFile(String(e.id ?? '')))); } catch { /* ignore */ }
      }
    }
    queue.entries = queue.entries.filter((e) => !(e && ['done', 'failed', 'superseded'].includes(String(e.status ?? ''))));
    await this.writeQueue(queue);
    return { ok: true, removed: before - queue.entries.length };
  }

  async workerStatus() {
    const cnWs = await this.store.loadConnections().catch(() => ({}));
    if (isPlainObject(cnWs)) this._lastCn = cnWs;
    const wq = await this.store.readJsonRaw(WORKER_QUEUE_FILE);
    const state = {};
    return {
      ok: true,
      active: this.isRunning() || this.pendingCount() > 0,
      engine: 'web_worker',
      exec_available: false,
      pending: this.pendingCount(),
      extract_lanes: {
        supported: true, healthy: true, limit: this.taskConcurrency(),
        running: this.parallelRunning(),
        pending: this.pendingCount(),
        adopt_fails: 0, last_run_at: 0, last_kick: null,
      },
      extract_task_concurrency: this.taskConcurrency(),
      extract_running: this.parallelRunning(),
      web_worker: {},
      state,
      queue: isPlainObject(wq) ? wq : { entries: [] },
    };
  }

  // -- SSE: ?stream=1 --------------------------------------------------------------

  /** v10.799: explicit stop for a detached ?stream=1 run (stop button). */
  async handleStreamStop(query) {
    const url = normalizeInputUrl(String(query.get('url') ?? ''));
    const sid = String(query.get('stream_id') ?? '').trim();
    if (!this._streamStopKeys) this._streamStopKeys = new Set();
    if (url) this._streamStopKeys.add(url);
    if (sid) this._streamStopKeys.add(`id:${sid}`);
    return { ok: true, url, stream_id: sid };
  }

  /**
   * v10.800: long-lived SSE tail of worker extraction progress.
   * Pure observer — disconnecting/reconnecting the client never
   * affects the underlying queue job. Ends when the tracked job
   * reaches a terminal state (or everything is idle after a run).
   */
  async handleExtractProgressStream(res, query) {
    const sse = makeSseWriter(res);
    try {
      const queueIdIn = String(query.get('queue_id') ?? '');
      let lastHash = '';
      let seenRunning = false;
      while (!sse.isClosed()) {
        const progress = await this.readProgress().catch(() => ({}));
        const queue = await this.readQueue().catch(() => ({ entries: [] }));
        const entries = Array.isArray(queue.entries) ? queue.entries : [];
        const activeId = String(progress?.queue_id ?? '') || queueIdIn;
        let row = activeId ? entries.find((e) => e && e.id === activeId) : null;
        if (!row) {
          row = entries.find((e) => e && ['running', 'waiting', 'paused'].includes(String(e.status ?? ''))) || null;
        }
        const payload = {
          progress: progress || {},
          row: row || null,
          running: this.runningMap.size > 0 || Boolean(progress?.running),
        };
        if (payload.running) seenRunning = true;
        const hash = md5hexOf(JSON.stringify(payload));
        if (hash !== lastHash) {
          lastHash = hash;
          sse.send('progress', payload);
        }
        const st = String(row?.status ?? '');
        const anyActive = entries.some((e) => e && ['running', 'waiting', 'paused'].includes(String(e.status ?? '')));
        const terminal = row && ['done', 'failed', 'cancelled'].includes(st) && !anyActive;
        const idleDone = seenRunning && !payload.running && !anyActive;
        if (terminal || idleDone) {
          sse.send('done', payload);
          break;
        }
        sse.ping();
        await sleep(700);
      }
    } finally {
      sse.end();
    }
  }

  async handleListStream(res, query) {
    const sse = makeSseWriter(res);
    try {
      const url = normalizeInputUrl(String(query.get('url') ?? ''));
      const rawPages = parseInt(query.get('pages') ?? 0, 10);
      const maxPages = Number.isNaN(rawPages) || rawPages <= 0 ? AUTO_MAX_PAGES : Math.max(1, rawPages);
      let selectors = null;
      try { selectors = query.get('selectors') ? JSON.parse(query.get('selectors')) : null; } catch { selectors = null; }
      if (!isPlainObject(selectors)) selectors = null;
      let engine = normalizeExtractionEngine(String(query.get('extractionEngine')
        ?? ((selectors && selectors.container) ? 'selectors' : 'heuristic')));
      if (isDigikalaUrl(url) && engine === 'selectors' && !(selectors && selectors.container)) engine = 'digikala_api';
      const pagType = String(query.get('pagType') ?? 'query_page');
      const pagVal = String(query.get('pagVal') ?? '').trim();

      if (!validAbsoluteUrl(url)) {
        sse.send('error', { message: 'Invalid URL' });
        sse.send('done', []);
        return;
      }

      const cn = await this.store.loadConnections();
      const pagePauseMs = Math.max(0, Math.min(5000, parseInt(cn.extract_page_pause_ms ?? 80, 10) || 0));
      const allProducts = {};
      const seenKeys = {};
      let nextUrl = null;
      let reachedLast = false;
      let emptyStreak = 0;
      const emptyLimit = isEmallsUrl(url) ? 5 : 3;
      let stoppedEarly = false;
      // v10.817: same Snappshop minimum-products gate as the backend loop.
      const snapCfgInitS = snapApixNormalizeCfg(cn?.snap_apix);
      const snapMinProductsS = snapCfgInitS.enabled ? snapCfgInitS.min_products_before_complete : 0;
      const SNAP_END_PROBE_LIMIT_S = 30;
      let snapEndProbeStreakS = 0;

      // v10.799: the SSE connection is only a window into the run.
      // A dropped browser connection no longer aborts extraction —
      // the loop continues in the background and persists its
      // result into the profile server-side. Only an explicit
      // ?stream_stop=1 (the stop button) aborts the loop.
      let streamErrored = false;
      let maxSnapItemsPerPageS = 0;
      const streamPkEarly = await (async () => {
        try {
          const profs = this.store.stripDeletedProfiles(await this.store.loadProfiles());
          const pkIn2 = String(query.get('profile_key') ?? '').trim();
          if (pkIn2 && Object.prototype.hasOwnProperty.call(profs, pkIn2)) return pkIn2;
          return this.store.profileResolveKey(url, profs) || (url.includes('://') ? profileKey(url) : pkIn2);
        } catch { return ''; }
      })();
      const persistStreamDetached = async () => {
        try {
          if (!streamPkEarly || !Object.keys(allProducts).length) return false;
          const profilesNow = this.store.stripDeletedProfiles(await this.store.loadProfiles());
          const existing = isPlainObject(profilesNow[streamPkEarly]) ? profilesNow[streamPkEarly] : null;
          if (!existing) return false;
          const prevRows = Array.isArray(existing.products) ? existing.products : [];
          const shrink = extractShouldBlockShrinkage(
            extractCountValidProducts(prevRows),
            extractCountValidProducts(allProducts),
            {
              stopped_early: stoppedEarly || streamErrored,
              had_errors: streamErrored,
              stage: (stoppedEarly || streamErrored) ? 'stream_detached_persist' : 'stream_complete',
            },
          );
          if (shrink.blocked) return false;
          const prevByKey = {};
          for (const e of prevRows) {
            if (Array.isArray(e) && e.length >= 2 && typeof e[0] === 'string') prevByKey[e[0]] = e[1];
            else if (isPlainObject(e)) prevByKey[String(e.key ?? '')] = e;
          }
          const pairs = [];
          const orderOut = [];
          for (const [k, p] of Object.entries(allProducts)) {
            const prev = prevByKey[k];
            pairs.push([k, prev && isPlainObject(prev) ? extractMergeDetail(p, prev) : p]);
            orderOut.push(k);
          }
          const stamp = nowSec();
          profilesNow[streamPkEarly] = {
            ...existing, products: pairs, productsOrder: orderOut,
            updatedAt: stamp, settingsUpdatedAt: stamp,
          };
          const saved = await this.store.saveProfilesGuarded(profilesNow, { allowDelete: true });
          return Boolean(saved && saved.ok);
        } catch { return false; }
      };

      for (let page = 1; page <= maxPages; page++) {
        if (this._streamStopKeys && this._streamStopKeys.has(url)) {
          this._streamStopKeys.delete(url);
          return;
        }
        sse.ping();
        let pageUrl;
        if (page === 1) pageUrl = url;
        else if (pagType === 'next_selector' && nextUrl) pageUrl = nextUrl;
        else if (pagType === 'next_selector' && !nextUrl) {
          sse.send('page', { page, url: '', ok: false });
          if (page > 1 && Object.keys(allProducts).length > 0) reachedLast = true;
          break;
        } else pageUrl = buildPageUrlCustom(url, url, page, pagType, pagVal);

        const r = await fetchHtmlForEngine(pageUrl, 20, engine, selectors || {}, cn);
        sse.send('page', { page, url: r.url, ok: r.ok });
        if (!r.ok) {
          if (page > 1 && Object.keys(allProducts).length > 0 && [404, 410].includes(parseInt(r.code ?? 0, 10) || 0)) {
            reachedLast = true;
            if (page < maxPages) stoppedEarly = true;
            break;
          }
          sse.send('error', {
            message: `استخراج در صفحهٔ ${page} ناتمام ماند (${r.error || `HTTP ${parseInt(r.code ?? 0, 10) || 0}`}) — نتایج قبلی دست‌نخورده حفظ شد`,
            interrupted: true, page,
          });
          if (!sse.isClosed()) {
            sse.send('done', []);
            return;
          }
          // v10.799: client already gone — finish in the background
          // and persist what was collected instead of discarding it.
          streamErrored = true;
          stoppedEarly = true;
          break;
        }

        if (page > 1 && Object.keys(allProducts).length > 0 && r.snappshop_end_of_pages && !r.digikala_end_of_pages
          && (parseInt(r.jina_product_count ?? 0, 10) || 0) === 0
          && snapMinProductsS > 0 && Object.keys(allProducts).length < snapMinProductsS
          && snapEndProbeStreakS < SNAP_END_PROBE_LIMIT_S) {
          snapEndProbeStreakS++;
          if (pagePauseMs > 0) await sleep(pagePauseMs);
          continue;
        }

        if (page > 1 && Object.keys(allProducts).length > 0
          && (r.snappshop_end_of_pages || r.digikala_end_of_pages)
          && (parseInt(r.jina_product_count ?? 0, 10) || 0) === 0) {
          reachedLast = true;
          break;
        }

        const { rows: pageProducts } = parseListByEngine(r.html, r.url, selectors || {}, engine);
        let newCount = 0;
        for (const [key, p] of Object.entries(pageProducts)) {
          if (seenKeys[key]) continue;
          seenKeys[key] = 1;
          allProducts[key] = p;
          newCount++;
          sse.send('product', { ...p, key });
        }
        sse.send('page_done', { page, new: newCount, total: Object.keys(allProducts).length });

        if (pagType === 'next_selector' && pagVal) {
          const docN = parseHtml(r.html);
          let nodes = queryAllCss(docN, pagVal, true);
          if (!nodes.length) nodes = queryAllCss(docN, pagVal, false);
          const node0 = nodes[0];
          if (node0) {
            const href = getAttr(node0, 'href').trim();
            nextUrl = (href && href !== '#' && !/^(javascript:|data:)/i.test(href)) ? makeAbsoluteUrl(href, r.url) : null;
          } else nextUrl = null;
        }

        const snapTotP = parseInt(r.snappshop_total_pages ?? 0, 10) || 0;
        const snapItemsP = parseInt(r.snappshop_items_count ?? 0, 10) || 0;
        if (snapItemsP > maxSnapItemsPerPageS) maxSnapItemsPerPageS = snapItemsP;
        const snapTotalItemsP = parseInt(r.snappshop_pagination_total ?? 0, 10) || 0;
        let apiTotP = Math.max(snapTotP, parseInt(r.digikala_total_pages ?? 0, 10) || 0);
        if (snapTotalItemsP > 0 && maxSnapItemsPerPageS > 0) {
          apiTotP = Math.max(apiTotP, Math.ceil(snapTotalItemsP / maxSnapItemsPerPageS));
        }
        if (Object.keys(allProducts).length > 0 && apiTotP > 0 && page >= apiTotP) {
          const snapSrcP = snapTotP > 0 || snapTotalItemsP > 0;
          const belowMinP = snapMinProductsS > 0 && Object.keys(allProducts).length < snapMinProductsS;
          if (newCount > 0) snapEndProbeStreakS = 0;
          else if (snapSrcP && belowMinP) snapEndProbeStreakS++;
          // v10.799: same capped-total probing as the worker loop —
          // a fresh page at/past the reported total keeps going.
          // v10.817: below the Snappshop minimum, keep probing too.
          if (!(snapSrcP && page < maxPages
            && (newCount > 0 || (belowMinP && snapEndProbeStreakS < SNAP_END_PROBE_LIMIT_S)))) {
            reachedLast = true;
            break;
          }
        }
        emptyStreak = newCount === 0 ? emptyStreak + 1 : 0;
        if (page > 1 && newCount === 0) {
          if (emptyStreak < emptyLimit && page < maxPages) {
            if (pagePauseMs > 0) await sleep(pagePauseMs);
            continue;
          }
          // v10.817: below the Snappshop minimum — not complete yet; keep probing.
          if (snapMinProductsS > 0 && Object.keys(allProducts).length > 0
            && Object.keys(allProducts).length < snapMinProductsS
            && (r.snappshop_api || snapTotP > 0 || snapTotalItemsP > 0)) {
            snapEndProbeStreakS += Math.max(1, emptyStreak);
            if (snapEndProbeStreakS < SNAP_END_PROBE_LIMIT_S && page < maxPages) {
              emptyStreak = 0;
              if (pagePauseMs > 0) await sleep(pagePauseMs);
              continue;
            }
          }
          if (Object.keys(allProducts).length > 0) reachedLast = true;
          if (page < maxPages) stoppedEarly = true;
          break;
        }
        if (page >= maxPages && Object.keys(allProducts).length > 0) reachedLast = true;
        if (pagePauseMs > 0) await sleep(pagePauseMs);
      }

      if (!reachedLast || !Object.keys(allProducts).length) {
        if (sse.isClosed() && Object.keys(allProducts).length > 0) {
          // v10.799: disconnected mid-run — persist partial results
          // server-side (shrinkage-guarded) instead of losing them.
          await persistStreamDetached();
          return;
        }
        sse.send('error', {
          message: !Object.keys(allProducts).length
            ? 'هیچ محصولی استخراج نشد — نتایج قبلی دست‌نخورده حفظ شد'
            : 'استخراج پیش از رسیدن به پایان آخرین صفحه قطع شد — نتایج قبلی دست‌نخورده حفظ شد',
          interrupted: true,
        });
        sse.send('done', []);
        return;
      }

      // Missing image/price refetch pass.
      let failCount = 0;
      if (FETCH_MISSING_IMAGES && !streamErrored) {
        const need = Object.entries(allProducts).filter(([, p]) => (!p.image || !p.price) && p.link);
        const total = need.length;
        if (total > 0) sse.send('fetch_info', { msg: `دریافت تصاویر/قیمت‌های مفقود: ${total} محصول...` });
        let i = 0;
        for (const [key, p] of need) {
          if (this._streamStopKeys && this._streamStopKeys.has(url)) {
            this._streamStopKeys.delete(url);
            return;
          }
          i++;
          sse.send('missing_start', { current: i, total, key });
          let fetched = false;
          for (let retry = 0; retry < 3 && !fetched; retry++) {
            const detail = await fetchHtml(String(p.link), 10);
            if (detail.ok) {
              fetched = true;
              const docD = parseHtml(detail.html);
              if (!allProducts[key].image) {
                const img = pickDetailImage(docD, detail.html, detail.url);
                if (img) allProducts[key].image = img;
              }
              if (!allProducts[key].price) {
                const pnode = findFirst(docD, (el) => {
                  const c = getAttr(el, 'class');
                  return c.includes('price') && findAll(el, (x) => getAttr(x, 'class').includes('amount')).length > 0 && el !== docD;
                }) || findFirst(docD, (el) => getAttr(el, 'class').includes('price'));
                const priceNode = pnode
                  ? (findFirst(pnode, (el) => getAttr(el, 'class').includes('amount')) || pnode)
                  : null;
                const price = priceNode ? extractPrice(textContent(priceNode)) : '';
                if (price) allProducts[key].price = price;
              }
            } else if (retry < 2) {
              sse.send('fetch_info', { msg: `[${i}/${total}] تلاش مجدد ${retry + 2} برای: ${cpSlice(String(p.title ?? key), 0, 40)}` });
              await sleep(500);
            }
          }
          if (!fetched) failCount++;
          sse.send('missing_done', { image: allProducts[key].image ?? '', price: allProducts[key].price ?? '', key });
          if (i % 10 === 0) sse.ping();
          await sleep(80);
        }
        if (failCount > 0) sse.send('fetch_info', { msg: `⚠️ ${failCount} محصول قابل دسترسی نبود (می‌توانید دوباره تلاش کنید)` });
      }

      // Shrinkage guard before complete (against the saved profile).
      const profiles = this.store.stripDeletedProfiles(await this.store.loadProfiles());
      const pkIn = String(query.get('profile_key') ?? '').trim();
      let streamPk = pkIn;
      if (!(streamPk && Object.prototype.hasOwnProperty.call(profiles, streamPk))) {
        streamPk = this.store.profileResolveKey(url, profiles)
          || (url.includes('://') ? profileKey(url) : pkIn);
      }
      const existingProds = Array.isArray(profiles[streamPk]?.products) ? profiles[streamPk].products : [];
      if (existingProds.length) {
        const prevValid = extractCountValidProducts(existingProds);
        const newValid = extractCountValidProducts(allProducts);
        const shrink = extractShouldBlockShrinkage(prevValid, newValid, {
          stopped_early: stoppedEarly,
          had_errors: failCount > 0,
          stage: 'stream_complete',
        });
        if (shrink.blocked) {
          sse.send('error', {
            message: `گارد پایداری: استخراج ناقص بود (${newValid} محصول در برابر ${prevValid} محصول قبلی) — نتایج قبلی دست‌نخورده حفظ شد`,
            interrupted: true, shrinkage_blocked: true, prev_count: prevValid, new_count: newValid,
          });
          sse.send('done', []);
          return;
        }
      }

      if (sse.isClosed()) {
        // v10.799: nobody is listening — save the result server-side
        // instead of streaming it into the void.
        await persistStreamDetached();
        return;
      }
      sse.send('complete', { total: Object.keys(allProducts).length, products: Object.values(allProducts) });
      sse.send('done', []);
    } finally {
      sse.end();
    }
  }

  // -- SSE: ?detail_stream=1 -------------------------------------------------------

  async handleDetailStream(res, query, fields) {
    const sse = makeSseWriter(res);
    try {
      const keys = String(query.get('keys') ?? '').split(',').filter((k) => k !== '');
      let detailSelectorsRaw = {};
      try { detailSelectorsRaw = query.get('detailSelectors') ? JSON.parse(query.get('detailSelectors')) : {}; } catch { detailSelectorsRaw = {}; }
      let urlMap = {};
      const rawUrlMap = fields.urlMap ?? query.get('urlMap') ?? '';
      try { urlMap = typeof rawUrlMap === 'string' ? JSON.parse(rawUrlMap || '{}') : (rawUrlMap || {}); } catch { urlMap = {}; }
      if (!isPlainObject(urlMap)) urlMap = {};
      const firstStreamUrl = Object.values(urlMap)[0] ? String(Object.values(urlMap)[0]) : '';
      let galleryRaw = fields.gallery ?? query.get('gallery') ?? {};
      if (typeof galleryRaw === 'string') {
        try { galleryRaw = JSON.parse(galleryRaw || '{}'); } catch { galleryRaw = {}; }
      }
      const galCfg = galleryEffectiveCfgForUrl(galleryNormalizeCfg(isPlainObject(galleryRaw) ? galleryRaw : {}), firstStreamUrl);
      // Normalize {field:{enabled,selector}} or {field:"selector"} shapes.
      const detailSelectors = extractNormalizeDetailSelectors(detailSelectorsRaw);

      if (!keys.length || (!Object.keys(detailSelectors).length && !galCfg.enabled)) {
        sse.send('error', { message: 'Invalid parameters' });
        sse.send('done', []);
        return;
      }
      if (!Object.keys(urlMap).length) {
        sse.send('error', { message: 'No URL map' });
        sse.send('done', []);
        return;
      }

      let processed = 0;
      const total = keys.length;
      // v10.800: detached like the list stream — a dropped browser
      // connection no longer aborts the detail fetch. When the
      // client is gone at completion, collected fields are merged
      // into the profile server-side. Explicit stream_stop (by
      // stream_id) still aborts the run.
      const detailStreamId = String(query.get('stream_id') ?? fields.stream_id ?? '');
      const detailStopKey = detailStreamId ? `id:${detailStreamId}` : '';
      const detailProfileKey = String(query.get('profile_key') ?? fields.profile_key ?? '').trim();
      const extractedByKey = {};
      for (const key of keys) {
        if (detailStopKey && this._streamStopKeys && this._streamStopKeys.has(detailStopKey)) {
          this._streamStopKeys.delete(detailStopKey);
          return;
        }
        const productUrl = urlMap[key];
        if (!productUrl) continue;
        processed++;
        sse.send('detail_progress', { current: processed, total, key });
        const extracted = { key };
        for (let retry = 0; retry < 3; retry++) {
          const r = await fetchHtml(String(productUrl), 15);
          if (!r.ok) {
            if (retry < 2) {
              sse.send('detail_progress', { current: processed, total, key, retry: retry + 1 });
              await sleep(500);
              continue;
            }
            break;
          }
          const doc = parseHtml(r.html);
          const synth = String(r.html).includes('data-snappshop-api-detail="1"')
            || String(r.html).includes('data-digikala-api-detail="1"');
          extractProductDetailFields(doc, String(productUrl), String(r.url ?? productUrl), detailSelectors, galCfg, extracted, { synth });
          if (extracted.weight === '') delete extracted.weight;
          if (!extracted.image) {
            const extra = extractImageFromHtml(r.html, String(productUrl));
            if (extra) extracted.image = extra;
          }
          const effGal = galleryEffectiveCfgForUrl(galCfg, String(productUrl));
          if (effGal.enabled) {
            const gal = galleryExtract(doc, null, String(r.url ?? productUrl), effGal);
            if (gal.images && gal.images.length) {
              const tmp = { image: String(extracted.image ?? '') };
              galleryApplyToProduct(tmp, gal.images);
              extracted.image = tmp.image;
              extracted.images = tmp.images;
              extracted.images_count = tmp.images_count;
            }
            extracted.gallery_note = String(gal.note ?? '');
          }
          break;
        }
        extractedByKey[key] = extracted;
        sse.send('detail_extracted', extracted);
        if (processed % 5 === 0) sse.ping();
        await sleep(150);
      }
      if (sse.isClosed() && detailProfileKey && Object.keys(extractedByKey).length) {
        try {
          const profilesNow = this.store.stripDeletedProfiles(await this.store.loadProfiles());
          const existing = isPlainObject(profilesNow[detailProfileKey]) ? profilesNow[detailProfileKey] : null;
          if (existing && Array.isArray(existing.products)) {
            const stamp = nowSec();
            const pairs = existing.products.map((e) => {
              const isPair = Array.isArray(e) && e.length >= 2 && typeof e[0] === 'string';
              const k = isPair ? e[0] : String((e && e.key) ?? '');
              const src = extractedByKey[k];
              if (!src) return e;
              const target = isPair ? e[1] : e;
              for (const [fk, fv] of Object.entries(src)) {
                if (fk === 'key') continue;
                if (fv === undefined || fv === null || fv === '' || (Array.isArray(fv) && !fv.length)) continue;
                target[fk] = fv;
              }
              return isPair ? [k, target] : target;
            });
            profilesNow[detailProfileKey] = {
              ...existing, products: pairs,
              updatedAt: stamp, settingsUpdatedAt: stamp,
            };
            await this.store.saveProfilesGuarded(profilesNow, { allowDelete: true });
          }
        } catch { /* ignore */ }
      }
      sse.send('detail_complete', { total: processed });
      sse.send('done', []);
    } finally {
      sse.end();
    }
  }

  // -- SSE: ?fetch_missing_stream ----------------------------------------------------

  async handleFetchMissingStream(res, fields) {
    const sse = makeSseWriter(res);
    try {
      let items = [];
      try { items = typeof fields.items === 'string' ? JSON.parse(fields.items || '[]') : (fields.items ?? []); } catch { items = []; }
      if (!Array.isArray(items)) items = [];
      if (!items.length) {
        sse.send('fetch_info', { msg: 'محصولی برای دریافت تصویر/قیمت یافت نشد' });
        sse.send('done', []);
        return;
      }
      const total = items.length;
      // v10.800: detached like the other streams — disconnects do
      // not abort the fetch; results persist server-side when the
      // client is gone. Explicit stream_stop (stream_id) aborts.
      const fmStreamId = String(fields.stream_id ?? '');
      const fmStopKey = fmStreamId ? `id:${fmStreamId}` : '';
      const fmProfileKey = String(fields.profile_key ?? fields.profileKey ?? '').trim();
      const updatesByKey = {};
      sse.send('fetch_info', { msg: `شروع دریافت تصاویر/قیمت: ${total} محصول...` });
      let done = 0;
      let found = 0;
      let failed = 0;
      let idx = 0;
      for (const item of items) {
        if (fmStopKey && this._streamStopKeys && this._streamStopKeys.has(fmStopKey)) {
          this._streamStopKeys.delete(fmStopKey);
          return;
        }
        idx++;
        const key = String(item.key ?? '');
        const link = String(item.link ?? '');
        sse.send('missing_start', { current: idx, total, key, title: cpSlice(String(item.title ?? key), 0, 40) });
        const updates = { image: '', price: '', key };
        // validate/preload local-cache modes are deferred with the image
        // cache stage; the page-fetch fallback below covers all modes.
        let fetchedOk = false;
        for (let retry = 0; retry < 3; retry++) {
          const detail = await fetchHtml(link, 10);
          if (detail.ok) {
            fetchedOk = true;
            const docD = parseHtml(detail.html);
            updates.image = pickDetailImage(docD, detail.html, detail.url, true) || '';
            if (!updates.image) {
              const extra = extractImageFromHtml(detail.html, detail.url);
              if (extra) updates.image = extra;
            }
            const priceNode = findFirst(docD, (el) => getAttr(el, 'class').includes('price'));
            if (priceNode) {
              const amt = findFirst(priceNode, (el) => getAttr(el, 'class').includes('amount')) || priceNode;
              const pv = extractPrice(textContent(amt));
              if (pv) updates.price = pv;
            }
            if (!updates.price) {
              const meta = findFirst(docD, (el) => el.tag === 'meta' && getAttr(el, 'property') === 'product:price:amount');
              if (meta) {
                const pv = extractPrice(getAttr(meta, 'content'));
                if (pv) updates.price = pv;
              }
            }
            if (updates.image || updates.price) found++;
            break;
          }
          if (retry < 2) {
            sse.send('fetch_info', { msg: `[${idx}/${total}] تلاش مجدد ${retry + 2}: ${cpSlice(String(item.title ?? key), 0, 40)}` });
            await sleep(500);
          }
        }
        if (!fetchedOk) failed++;
        done++;
        if (updates.image || updates.price) updatesByKey[key] = updates;
        sse.send('missing_done', updates);
        if (done % 10 === 0) sse.ping();
        await sleep(80);
      }
      if (sse.isClosed() && fmProfileKey && Object.keys(updatesByKey).length) {
        try {
          const profilesNow = this.store.stripDeletedProfiles(await this.store.loadProfiles());
          const existing = isPlainObject(profilesNow[fmProfileKey]) ? profilesNow[fmProfileKey] : null;
          if (existing && Array.isArray(existing.products)) {
            const stamp = nowSec();
            const pairs = existing.products.map((e) => {
              const isPair = Array.isArray(e) && e.length >= 2 && typeof e[0] === 'string';
              const k = isPair ? e[0] : String((e && e.key) ?? '');
              const upd = updatesByKey[k];
              if (!upd) return e;
              const target = isPair ? e[1] : e;
              if (upd.image) target.image = upd.image;
              if (upd.price && !target.price) target.price = upd.price;
              return isPair ? [k, target] : target;
            });
            profilesNow[fmProfileKey] = {
              ...existing, products: pairs,
              updatedAt: stamp, settingsUpdatedAt: stamp,
            };
            await this.store.saveProfilesGuarded(profilesNow, { allowDelete: true });
          }
        } catch { /* ignore */ }
      }
      sse.send('fetch_info', { msg: `✓ تکمیل: ${found} موفق از ${total} (${failed} ناموفق)` });
      sse.send('fetch_complete', { done, found, failed, total });
      sse.send('done', []);
    } finally {
      sse.end();
    }
  }
}

// ------------------------------------------------------------ module helpers

function profileKeyOf(u) { return profileKey(u); }


function engineLabelFa(engine) {
  const map = {
    selectors: 'CSS Selectors',
    heuristic: 'تشخیص خودکار (Heuristic)',
    auto: 'Auto',
    jsonld: 'JSON-LD',
    playwright: 'Playwright',
    selenium: 'Selenium',
    jina: 'Jina Reader',
    digikala_api: 'Digikala API',
    basalam_api: 'Basalam API',
    snappshop_api: 'Snappshop API (apix)',
  };
  return map[engine] ?? String(engine ?? '');
}

function queueRowIdleBase(e) {
  let ts = parseInt(e?.started_at ?? 0, 10) || 0;
  if (ts <= 0) ts = parseInt(e?.paused_at ?? 0, 10) || 0;
  if (ts <= 0) {
    const m = /_(\d{10})_/.exec(String(e?.id ?? ''));
    if (m) ts = parseInt(m[1], 10) || 0;
  }
  return ts;
}

// ------------------------------------------------------------ queue dedupe (v10.796)

/** Statuses that occupy a profile's single active queue slot. */
const QUEUE_ACTIVE_STATUSES = new Set(['running', 'waiting', 'paused']);

/** A queue row is "active" when it can still run/resume for its profile. */
export function queueRowIsActive(e) {
  if (!e || typeof e !== 'object') return false;
  const st = String(e.status ?? '');
  if (QUEUE_ACTIVE_STATUSES.has(st)) return true;
  if (st === 'failed' && (e.resumable === true || e.resume_needed)) return true;
  return false;
}

/**
 * Enforce one active row per profile: within each profile's active
 * rows keep a single winner (a running row first, then the newest
 * by updated_at/started_at) and close the rest as superseded.
 * Clone-based — caller objects are never mutated.
 */
export function dedupeQueueEntries(entries, nowTs) {
  const list = Array.isArray(entries) ? entries.slice() : [];
  const now = parseInt(nowTs ?? 0, 10) || Math.floor(Date.now() / 1000);
  const byProfile = new Map();
  list.forEach((e, idx) => {
    if (!queueRowIsActive(e)) return;
    const pk = String(e.profile_key ?? '');
    if (!pk) return;
    if (!byProfile.has(pk)) byProfile.set(pk, []);
    byProfile.get(pk).push(idx);
  });
  let changed = false;
  const scoreOf = (e) => {
    const runningBonus = String(e.status ?? '') === 'running' ? 1e15 : 0;
    const t = Math.max(
      parseInt(e.updated_at ?? 0, 10) || 0,
      parseInt(e.last_product_progress_at ?? 0, 10) || 0,
      parseInt(e.segment_started_at ?? 0, 10) || 0,
      parseInt(e.started_at ?? 0, 10) || 0,
    );
    return runningBonus + t;
  };
  for (const idxs of byProfile.values()) {
    if (idxs.length < 2) continue;
    let winner = idxs[0];
    for (const i of idxs) if (scoreOf(list[i]) > scoreOf(list[winner])) winner = i;
    for (const i of idxs) {
      if (i === winner) continue;
      list[i] = {
        ...list[i],
        status: 'failed',
        error: 'superseded_dedup: duplicate active queue row for this profile (v10.796)',
        done_at: now,
        updated_at: now,
        resumable: false,
        resume_needed: 0,
      };
      changed = true;
    }
  }
  return { entries: list, changed };
}

function queueRowStale(e, cn, now) {
  const staleAfter = Math.max(300, parseInt(cn.queue_dedup_stale ?? 7200, 10) || 7200);
  const ts = queueRowIdleBase(e);
  return ts > 0 && now - ts > staleAfter;
}

function isBasalamUrlFor(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'basalam.com' || host.endsWith('.basalam.com');
  } catch {
    return false;
  }
}

/** Image fallback queries shared by stream/fetch-missing (PHP imgQueries). */
function pickDetailImage(doc, html, baseUrl, extended = false) {
  const meta = findFirst(doc, (el) => el.tag === 'meta' && getAttr(el, 'property') === 'og:image');
  if (meta) {
    const v = getAttr(meta, 'content').trim();
    if (v && urlIsImage(v)) return makeAbsoluteUrl(v, baseUrl);
  }
  const preds = [
    (el) => el.tag === 'img' && getAttr(el, 'class').includes('wp-post-image'),
    (el) => el.tag === 'img' && getAttr(el, 'class').includes('product'),
    (el) => el.tag === 'img' && (getAttr(el, 'class').includes('attachment-')),
  ];
  if (extended) {
    preds.push(
      (el) => el.tag === 'img' && (() => { let p = el.parent; while (p && p.kind === 'element') { if (getAttr(p, 'class').includes('gallery')) return true; p = p.parent; } return false; })(),
      (el) => el.tag === 'img' && (() => { let p = el.parent; while (p && p.kind === 'element') { if (p.tag === 'article') return true; p = p.parent; } return false; })(),
      (el) => el.tag === 'img' && (() => { let p = el.parent; while (p && p.kind === 'element') { if (p.tag === 'main') return true; p = p.parent; } return false; })(),
    );
  }
  for (const pred of preds) {
    const node = findFirst(doc, pred);
    if (!node) continue;
    for (const attr of ['src', 'data-src', 'data-lazy-src', 'data-original', 'data-zoom-image']) {
      const v = getAttr(node, attr).trim();
      if (v && urlIsImage(v)) return makeAbsoluteUrl(v, baseUrl);
    }
  }
  return '';
}

export function createExtractService(store) {
  return new ExtractService(store);
}
