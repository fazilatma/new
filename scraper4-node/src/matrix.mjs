// Sync matrix engine — ports of matrixBuild(), matrixResultSave()/
// matrixResultLoad(), matrixProgress(), matrixNormalizeDestinations(),
// matrixCollectSuffixes()/matrixBareTitle()/matrixTitleHasCode()/
// matrixPriceTone(), reconFetchWoo()/reconFetchResumable('bsl') and a
// faithful core of matrixFixRun()/matrix reprice.  Also the manual-sync
// orchestration (extract → send queues → retire) and the sync
// pipeline rows file (sync_pipeline.json).
//
// The PHP build is slice-based (8s slices handed between requests via
// a gz checkpoint).  This port runs the same phases in-process with
// the same progress/result file shapes and checkpoint contents, but
// without slicing: the runner is an async task inside the long-lived
// Node process, so no handoff is needed.

import { unlink } from 'node:fs/promises';

import { extractPriceNum, normalizeText, persianToEnglish } from './compat/text.mjs';
import { matrixPricingFingerprint } from './connections.mjs';
import { destAdjustPrice, profileFinalPrice, reconNormTitle } from './engines.mjs';
import { sleep } from './fetch.mjs';
import { isPlainObject } from './store.mjs';
import {
  bslAllShops, bslEditProduct, bslErrText, bslFetchVendorParcels, bslReqRead,
  bslShopPriceFor, bslShopPriceForProfile, bslShopSelectedForSend,
  bslUpsertToShop, destPriceCfg,
} from './basalam.mjs';
import { wooReq, wooUpsertWithMode, wooFindExistingSmart, effectiveStock } from './woo.mjs';

export const MATRIX_PROGRESS_FILE = 'sync_matrix_progress.json';
export const MATRIX_FIX_PROGRESS_FILE = 'sync_matrix_fix_progress.json';
export const MATRIX_RESULT_FILE = 'sync_matrix_result.json';
export const MATRIX_CHECKPOINT_FILE = 'sync_matrix_checkpoint.json';
const PIPELINE_FILE = 'sync_pipeline.json';

function nowSec() { return Math.floor(Date.now() / 1000); }
function cpLen(s) { return [...String(s ?? '')].length; }

/** Port of matrixNormalizeDestinations(). */
export function matrixNormalizeDestinations(cn, raw) {
  const valid = new Set(['woo']);
  for (const sh of bslAllShops(cn)) {
    const vid = parseInt(sh.vendor_id ?? 0, 10) || 0;
    if (vid > 0) valid.add(`bsl:${vid}`);
  }
  if (raw === null || raw === undefined) return [...valid];
  let list = raw;
  if (typeof raw === 'string') {
    try {
      const decoded = JSON.parse(raw);
      list = Array.isArray(decoded) ? decoded : raw.split(/\s*,\s*/).filter(Boolean);
    } catch {
      list = raw.split(/\s*,\s*/).filter(Boolean);
    }
  }
  const out = [];
  const seen = new Set();
  for (const key of Array.isArray(list) ? list : []) {
    const k = String(key ?? '').trim();
    if (!valid.has(k) || seen.has(k)) continue;
    if (k.startsWith('bsl:')) {
      const vid = parseInt(k.slice(4), 10) || 0;
      if (!bslShopSelectedForSend(cn, vid)) continue;
    }
    seen.add(k);
    out.push(k);
  }
  return out;
}

/** Port of matrixCollectSuffixes(). */
export function matrixCollectSuffixes(profiles) {
  const sfx = new Set();
  for (const p of Object.values(profiles || {})) {
    const s = String(p?.titleSuffix ?? '').trim();
    if (s !== '') sfx.add(s);
  }
  return [...sfx];
}

/** Port of matrixBareTitle(). */
export function matrixBareTitle(title, suffixes = []) {
  let t = String(title ?? '').trim();
  const sorted = [...suffixes].sort((a, b) => cpLen(b) - cpLen(a));
  for (const sRaw of sorted) {
    const s = String(sRaw ?? '').trim();
    if (s === '') continue;
    if (cpLen(t) >= cpLen(s) && [...t].slice(-cpLen(s)).join('') === s) {
      t = [...t].slice(0, cpLen(t) - cpLen(s)).join('').trim();
    }
  }
  return reconNormTitle(t);
}

/** Port of matrixTitleHasCode(). */
export function matrixTitleHasCode(title) {
  let t = persianToEnglish(String(title ?? '').trim());
  t = t.replace(/[\u200e\u200f\u00a0\u2007\u202f]/g, '');
  t = t.replace(/[（﹙]/g, '(').replace(/[）﹚]/g, ')');
  if (/\(\s*(?:کد|کُد|code|sku)\s*[:：]\s*[^()\s][^()]*?\s*\)/iu.test(t)) return true;
  return /\(\s*(?:ک(?:ُ?د)?|c(?:o(?:d(?:e)?)?)?|s(?:k(?:u)?)?)\s*[:：]?\s*[0-9]*\s*$/iu.test(t);
}

/** Port of matrixPriceTone(). */
export function matrixPriceTone(src, dst) {
  const s = parseInt(src, 10) || 0;
  const d = parseInt(dst, 10) || 0;
  if (s <= 0 && d <= 0) return 'na';
  if (s <= 0) return 'no_src';
  if (d <= 0) return 'missing_dst';
  if (s === d) return 'ok';
  const diff = Math.abs(s - d) / Math.max(s, 1);
  if (diff <= 0.01) return 'ok';
  if (diff <= 0.05) return 'warn';
  return 'bad';
}

/** Port of matrixProfileExactTitle(). */
export function matrixProfileExactTitle(title) {
  let t = String(title ?? '').trim();
  const map = { 'ي': 'ی', 'ك': 'ک', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
  t = [...t].map((ch) => map[ch] ?? ch).join('');
  t = t.replace(/[\u200c\u200e\u200f]+/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return t.toLowerCase();
}

/** Port of matrixProfileDuplicateCount(). */
export function matrixProfileDuplicateCount(row) {
  return Math.max(0, parseInt(row?.profile_duplicate_hits ?? 0, 10) || 0);
}

// ------------------------------------------------------------ progress files

export async function matrixProgressRead(store, fix = false) {
  const d = await store.readJsonRaw(fix ? MATRIX_FIX_PROGRESS_FILE : MATRIX_PROGRESS_FILE);
  return isPlainObject(d) ? d : {};
}

async function matrixProgressWrite(store, file, patch) {
  const cur = isPlainObject(await store.readJsonRaw(file)) ? await store.readJsonRaw(file) : {};
  const log = Array.isArray(cur.log) ? cur.log : [];
  if (Array.isArray(patch.log_add)) {
    for (const l of patch.log_add) log.push({ t: nowSec(), m: String(l) });
    while (log.length > 120) log.shift();
  }
  const { log_add, ...rest } = patch;
  const merged = { ...cur, ...rest };
  if (rest.running && !rest.done) {
    for (const k of ['stale', 'stopped', 'cancelled', 'stalled', 'partial', 'incomplete', 'error', 'result_ok', 'stop_requested', 'yielded']) {
      delete merged[k];
    }
  }
  merged.log = log;
  merged.ts = nowSec();
  merged.work_heartbeat_at = merged.ts;
  if (Object.prototype.hasOwnProperty.call(rest, 'checkpoint')) {
    if (isPlainObject(rest.checkpoint)) {
      await store.writeJson(MATRIX_CHECKPOINT_FILE, rest.checkpoint).catch(() => {});
      merged.checkpoint = { _external: true };
    } else if (rest.checkpoint === null) {
      delete merged.checkpoint;
      try { await unlink(store.filePath(MATRIX_CHECKPOINT_FILE)); } catch { /* ignore */ }
    }
  }
  await store.writeJson(file, merged);
  return merged;
}

export async function matrixProgress(store, patch) {
  return matrixProgressWrite(store, MATRIX_PROGRESS_FILE, patch);
}
export async function matrixFixProgress(store, patch) {
  return matrixProgressWrite(store, MATRIX_FIX_PROGRESS_FILE, patch);
}

export async function matrixResultSave(store, data) {
  const out = { ...data };
  if (!out.generated_at) out.generated_at = nowSec();
  out.version = '10.842';
  await store.writeJson(MATRIX_RESULT_FILE, out);
  return true;
}

export async function matrixResultLoad(store) {
  const d = await store.readJsonRaw(MATRIX_RESULT_FILE);
  return isPlainObject(d) ? d : {};
}

// ------------------------------------------------------------ remote fetch

/** Port of reconFetchWoo() REST path (paged, 100/page). */
export async function reconFetchWoo(w, { stopCheck = null } = {}) {
  const meta = { complete: false, partial: false, stopped: false, reason: '', page: 0 };
  const rows = [];
  const url = String(w?.store_url ?? '').trim().replace(/\/+$/, '');
  const ck = String(w?.consumer_key ?? '').trim();
  const cs = String(w?.consumer_secret ?? '').trim();
  if (url === '' || ck === '' || cs === '') {
    meta.partial = true; meta.reason = 'config';
    return { rows, meta };
  }
  const fields = '&_fields=id,name,regular_price,status,date_created_gmt,date_created';
  for (let page = 1; page <= 500; page++) {
    if (stopCheck && await stopCheck()) {
      meta.partial = true; meta.stopped = true; meta.reason = 'stopped'; meta.page = page;
      return { rows, meta };
    }
    const r = await wooReq(url, ck, cs, 'GET', `products?per_page=100&status=any&page=${page}${fields}`, null, 35);
    if (!r.ok || !Array.isArray(r.body)) {
      meta.partial = true; meta.reason = 'http'; meta.page = page;
      meta.http_code = parseInt(r.code ?? 0, 10) || 0;
      const transient = [0, 408, 425, 429].includes(meta.http_code) || meta.http_code >= 500;
      meta.transient = transient;
      meta.retry_after = meta.http_code === 429 ? 30 : 10;
      return { rows, meta };
    }
    const batch = r.body;
    if (!batch.length) { meta.complete = true; meta.page = page - 1; return { rows, meta }; }
    for (const pr of batch) {
      if (!isPlainObject(pr)) continue;
      const name = String(pr.name ?? '').trim();
      if (name === '') continue;
      rows.push({
        id: parseInt(pr.id ?? 0, 10) || 0,
        title: name,
        price: parseInt(String(pr.regular_price ?? '0').replace(/\D/g, ''), 10) || 0,
        status: String(pr.status ?? ''),
        date_created: String(pr.date_created_gmt ?? pr.date_created ?? ''),
        via: 'api',
      });
    }
    meta.page = page;
    if (batch.length < 100) { meta.complete = true; return { rows, meta }; }
    await sleep(150);
  }
  meta.partial = true; meta.reason = 'max_pages';
  return { rows, meta };
}

/** Port of reconFetchResumable('bsl', customerVisibleOnly=true). */
export async function reconFetchBslActive(cn, shop, { stopCheck = null } = {}) {
  const meta = { complete: false, partial: false, stopped: false, reason: '', page: 0 };
  const rows = [];
  const tk = String(shop.token ?? '').trim();
  const vid = parseInt(shop.vendor_id ?? 0, 10) || 0;
  if (tk === '' || vid <= 0) { meta.partial = true; meta.reason = 'config'; return { rows, meta }; }
  for (let page = 1; page <= 500; page++) {
    if (stopCheck && await stopCheck()) {
      meta.partial = true; meta.stopped = true; meta.reason = 'stopped'; meta.page = page - 1;
      return { rows, meta };
    }
    const r = await bslReqRead(cn, tk, `vendors/${vid}/products?page=${page}&per_page=100&statuses=2976`, { timeoutSec: 12 });
    if (!r.ok || !Array.isArray(r.body?.data)) {
      meta.partial = true; meta.reason = 'http'; meta.page = page - 1;
      meta.failed_page = page;
      meta.http_code = parseInt(r.code ?? 0, 10) || 0;
      meta.http_error = bslErrText(r).slice(0, 240);
      return { rows, meta };
    }
    const batch = r.body.data;
    if (!batch.length) { meta.complete = true; meta.page = page - 1; return { rows, meta }; }
    for (const pr of batch) {
      if (!isPlainObject(pr)) continue;
      const rev = isPlainObject(pr.revision?.data) ? pr.revision.data : (isPlainObject(pr.revision) ? pr.revision : {});
      const name = String(pr.title ?? pr.name ?? rev.title ?? '').trim();
      if (name === '') continue;
      const st = parseInt(isPlainObject(pr.status) ? (pr.status.value ?? 0) : (pr.status ?? 0), 10) || 0;
      const rial = parseInt(rev.primary_price ?? pr.primary_price ?? 0, 10) || 0;
      rows.push({
        id: parseInt(pr.id ?? 0, 10) || 0,
        title: name,
        price: rial,
        price_toman: Math.round(rial / 10),
        status: st,
        stock: parseInt(rev.stock ?? rev.inventory ?? pr.stock ?? pr.inventory ?? 0, 10) || 0,
        date_created: String(pr.created_at ?? pr.createdAt ?? rev.created_at ?? ''),
      });
    }
    meta.page = page;
    if (batch.length < 100) { meta.complete = true; return { rows, meta }; }
    await sleep(150);
  }
  meta.partial = true; meta.reason = 'max_pages'; meta.page = 500;
  return { rows, meta };
}

// ------------------------------------------------------------ build

function orderedProfileProducts(profile) {
  const raw = Array.isArray(profile?.products) ? profile.products : [];
  const map = new Map();
  for (const entry of raw) {
    if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'string' && isPlainObject(entry[1])) {
      map.set(entry[0], entry[1]);
    }
  }
  const out = [];
  const order = Array.isArray(profile?.productsOrder) ? profile.productsOrder : [];
  if (order.length) {
    for (const k of order) {
      if (map.has(k)) out.push({ key: k, p: map.get(k) });
    }
    return out;
  }
  if (map.size) {
    for (const [k, p] of map) out.push({ key: k, p });
    return out;
  }
  for (const entry of raw) {
    if (!isPlainObject(entry) || (!entry.title && !entry.price)) continue;
    out.push({ key: String(entry.key ?? ''), p: entry });
  }
  return out;
}

/**
 * Port of matrixBuild() (single-process form; no slice handoff).
 * opts: {profile:'all'|key, source, selected_destinations, resume, stopCheck}
 */
export async function matrixBuild(store, cn, opts = {}) {
  const startedAt = nowSec();
  const source = String(opts.source ?? 'manual');
  const profileFilter = String(opts.profile ?? 'all');
  const selectedDestinations = matrixNormalizeDestinations(cn, opts.selected_destinations ?? null);
  const selectedSet = new Set(selectedDestinations);
  const includeWoo = selectedSet.has('woo');
  const stopCheck = typeof opts.stopCheck === 'function' ? opts.stopCheck : null;

  const profiles = await store.loadProfiles();
  const suffixes = matrixCollectSuffixes(profiles);
  const wooCfg = destPriceCfg(cn, 'woocommerce');
  const bslCfg = destPriceCfg(cn, 'basalam');

  let rowsByKey = {};
  const profilesDone = [];
  if (opts.resume) {
    const cp = await store.readJsonRaw(MATRIX_CHECKPOINT_FILE);
    if (isPlainObject(cp) && isPlainObject(cp.profile_rows)) {
      rowsByKey = cp.profile_rows;
      for (const k of Array.isArray(cp.profiles_done) ? cp.profiles_done : []) profilesDone.push(String(k));
    }
  }
  const profilesDoneSet = new Set(profilesDone);
  const checkpoint = (phase) => ({
    phase, profile_filter: profileFilter || 'all', selected_destinations: selectedDestinations,
    profile_rows: rowsByKey, profiles_done: profilesDone,
    woo_rows: [], woo_done: false, woo_page: 0, woo_complete: false,
    shop_rows: {}, shop_pages: {}, shop_done: {},
    started_at: startedAt, fetch_mode: 'serial',
  });

  await matrixProgress(store, {
    running: true, done: false, error: '', phase: 'profiles', pct: 2, source,
    profile: profileFilter, started_at: startedAt, runner_kind: 'matrix_build',
    fetch_mode: 'serial', selected_destinations: selectedDestinations,
    checkpoint: checkpoint('profiles'),
    log_add: [`🚀 ${profilesDone.length ? 'ادامه ساخت جدول مقایسه' : 'شروع ساخت جدول مقایسه'} (سرورساید) — منبع: ${source}`],
  });

  const stopResult = async (phase) => {
    await matrixProgress(store, {
      running: false, done: true, stopped: true, partial: true, stale: true,
      phase: 'stopped', checkpoint: checkpoint(phase),
      log_add: ['⏹ ساخت جدول متوقف شد — checkpoint حفظ شد'],
    });
    return { ok: true, stopped: true, partial: true };
  };

  const profileKeys = Object.keys(profiles);
  const pTot = Math.max(1, profileKeys.length);
  let pN = 0;
  for (const pk of profileKeys) {
    if (stopCheck && await stopCheck()) return stopResult('profiles');
    pN++;
    if (profileFilter !== '' && profileFilter !== 'all' && profileFilter !== pk) continue;
    if (profilesDoneSet.has(String(pk))) continue;
    const profile = profiles[pk];
    if (!isPlainObject(profile)) continue;
    const pname = String(profile.name ?? pk);
    if (pN % 3 === 0 || pN === pTot) {
      await matrixProgress(store, {
        phase: 'profiles', pct: 5 + Math.round((20 * pN) / pTot), cur: pN, cur_total: pTot,
        log_add: [`📁 پروفایل ${pN}/${pTot} — ${pname}`],
      });
    }
    let pos = 0;
    for (const { key: pKey, p } of orderedProfileProducts(profile)) {
      pos++;
      const title = String(p.title ?? '');
      const bare = matrixBareTitle(title, suffixes);
      if (bare === '') continue;
      let raw = extractPriceNum(p.price ?? p.orig_price ?? '0');
      if (raw <= 0) raw = parseInt(String(p.orig_price ?? '0').replace(/\D/g, ''), 10) || 0;
      const profP = raw > 0 ? profileFinalPrice(profile, String(raw)) : 0;
      const wooExpect = profP > 0 && wooCfg.mode !== 'none' ? destAdjustPrice(profP, wooCfg) : profP;
      const bslExpect = profP > 0 && bslCfg.mode !== 'none' ? destAdjustPrice(profP, bslCfg) : profP;
      const exact = matrixProfileExactTitle(title);
      const productKey = String(p.key ?? pKey ?? '').trim();
      const ref = `${pk}|${productKey !== '' ? productKey : `row:${pos}`}`;
      if (!rowsByKey[bare]) {
        rowsByKey[bare] = {
          bare, title, key: String(p.key ?? pKey ?? ''),
          profile: pname, profile_key: String(pk),
          src_price: raw, profile_price: profP,
          woo_expect: wooExpect, bsl_expect: bslExpect,
          profile_hits: 1, profile_duplicate_hits: 0,
          _profile_exact: exact, _profile_ref: ref, woo: null, shops: {},
        };
      } else {
        const row = rowsByKey[bare];
        if (!isPlainObject(row._profile_variants)) {
          const firstExact = String(row._profile_exact ?? matrixProfileExactTitle(String(row.title ?? '')));
          const firstRef = String(row._profile_ref ?? 'legacy:first');
          row._profile_variants = { [firstExact]: { [firstRef]: true } };
        }
        const knownRefs = isPlainObject(row._profile_variants[exact]) ? row._profile_variants[exact] : {};
        if (!knownRefs[ref]) {
          knownRefs[ref] = true;
          row._profile_variants[exact] = knownRefs;
          row.profile_hits = (parseInt(row.profile_hits ?? 0, 10) || 0) + 1;
          if (Object.keys(knownRefs).length > 1 || Object.keys(row._profile_variants).length > 1) {
            // PHP counts a hit as duplicate when the exact title already had refs
            const hadRefs = Object.keys(knownRefs).length > 1;
            if (hadRefs) {
              row.profile_duplicate_hits = (parseInt(row.profile_duplicate_hits ?? 0, 10) || 0) + 1;
              const titles = new Set([...(row.profile_duplicate_titles ?? []), title]);
              row.profile_duplicate_titles = [...titles];
            }
          }
        }
        if ((parseInt(row.profile_price ?? 0, 10) || 0) <= 0 && profP > 0) {
          row.profile_price = profP;
          row.woo_expect = wooExpect;
          row.bsl_expect = bslExpect;
          row.src_price = raw;
        }
      }
    }
    profilesDone.push(String(pk));
    profilesDoneSet.add(String(pk));
  }
  await matrixProgress(store, {
    phase: 'profiles_done', pct: 28, checkpoint: checkpoint('woo_fetch'),
    log_add: [`✅ ${Object.keys(rowsByKey).length} عنوان یکتا از پروفایل‌ها`],
  });

  const allShops = bslAllShops(cn);
  const shopList = allShops.filter((sh) => {
    const vid = parseInt(sh.vendor_id ?? 0, 10) || 0;
    return vid > 0 && selectedSet.has(`bsl:${vid}`);
  });
  const shopsMeta = [];
  let bslErr = '';
  let wooErr = '';

  // Woo fetch + map
  let wooCount = 0;
  if (includeWoo) {
    if (stopCheck && await stopCheck()) return stopResult('woo_fetch');
    await matrixProgress(store, { phase: 'woo_fetch', pct: 32, log_add: ['📥 دریافت محصولات ووکامرس… (مسیر 🌐 REST API)'] });
    const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
    const { rows: wooRows, meta } = await reconFetchWoo(w, { stopCheck });
    if (meta.reason === 'config') wooErr = 'تنظیمات ووکامرس ناقص';
    else if (meta.reason === 'http') wooErr = `برداشت ووکامرس کامل نشد · HTTP ${meta.http_code ?? 0}`;
    else if (meta.stopped) { await matrixProgress(store, { checkpoint: checkpoint('woo_fetch') }); return stopResult('woo_fetch'); }
    wooCount = wooRows.length;
    await matrixProgress(store, {
      phase: 'woo_map', pct: 48,
      log_add: [`✅ ووکامرس: ${wooCount} محصول${wooErr !== '' ? ` — ${wooErr}` : ''}`],
    });
    for (const wr of wooRows) {
      const bare = matrixBareTitle(String(wr.title ?? ''), suffixes);
      if (bare === '') continue;
      const cell = {
        id: parseInt(wr.id ?? 0, 10) || 0, title: String(wr.title ?? ''),
        price: parseInt(wr.price ?? 0, 10) || 0, status: String(wr.status ?? ''),
        date_created: String(wr.date_created ?? ''),
      };
      if (!rowsByKey[bare]) {
        rowsByKey[bare] = {
          bare, title: cell.title, key: '', profile: '', profile_key: '',
          src_price: 0, profile_price: 0, woo_expect: 0, bsl_expect: 0,
          profile_hits: 0, woo: null, shops: {},
        };
      }
      const row = rowsByKey[bare];
      if (row.woo !== null && isPlainObject(row.woo)) {
        const primaryId = parseInt(row.woo.id ?? 0, 10) || 0;
        if (primaryId !== cell.id) {
          row.woo_dup = true;
          if (!Array.isArray(row.woo_extra)) row.woo_extra = [];
          if (!row.woo_extra.some((ex) => (parseInt(ex.id ?? 0, 10) || 0) === cell.id)) row.woo_extra.push(cell);
        }
      } else {
        row.woo = cell;
      }
    }
  } else {
    await matrixProgress(store, { phase: 'woo_skipped', pct: 32, log_add: ['⏭ ووکامرس تیک نخورده است — بدون هیچ درخواست شبکه رد شد'] });
  }

  // Basalam shops fetch + map
  await matrixProgress(store, { phase: 'bsl_fetch', pct: 50 });
  const sTot = Math.max(1, shopList.length);
  let sN = 0;
  for (const sh of shopList) {
    if (stopCheck && await stopCheck()) return stopResult('bsl_fetch');
    const vid = parseInt(sh.vendor_id ?? 0, 10) || 0;
    const tok = String(sh.token ?? '').trim();
    const sname = String(sh.shop_name ?? sh.name ?? `غرفه ${vid}`).trim();
    if (vid <= 0 || tok === '') continue;
    sN++;
    shopsMeta.push({ vendor_id: vid, name: sname, is_default: Boolean(sh.is_default) });
    await matrixProgress(store, {
      phase: 'bsl_fetch', pct: 50 + Math.round((30 * sN) / sTot), cur: sN, cur_total: sTot,
      log_add: [`🏪 دریافت غرفه ${sN}/${sTot} — ${sname} (فقط فعال)`],
    });
    const { rows: remote, meta } = await reconFetchBslActive(cn, sh, { stopCheck });
    if (!meta.complete) {
      bslErr += `${sname}: برداشت ناقص (${meta.reason ?? 'partial'}${meta.http_code ? ` · HTTP ${meta.http_code}` : ''}); `;
      await matrixProgress(store, {
        checkpoint: checkpoint('bsl_fetch'),
        log_add: [`⚠️ برداشت غرفهٔ ${sname} موقتاً ناقص ماند — checkpoint محفوظ`],
      });
      // PHP yields here; Node continues with partial data but keeps the error visible.
    }
    const seen = new Set();
    for (const br of remote) {
      const bare = matrixBareTitle(String(br.title ?? ''), suffixes);
      if (bare === '') continue;
      const cell = {
        id: parseInt(br.id ?? 0, 10) || 0, title: String(br.title ?? ''),
        price: parseInt(br.price_toman ?? 0, 10) || 0,
        price_rial: parseInt(br.price ?? 0, 10) || 0,
        status: parseInt(br.status ?? 0, 10) || 0,
        stock: parseInt(br.stock ?? 0, 10) || 0,
        date_created: String(br.date_created ?? ''),
      };
      if (!rowsByKey[bare]) {
        rowsByKey[bare] = {
          bare, title: cell.title, key: '', profile: '', profile_key: '',
          src_price: 0, profile_price: 0, woo_expect: 0, bsl_expect: 0,
          profile_hits: 0, woo: null, shops: {},
        };
      }
      const row = rowsByKey[bare];
      if (!isPlainObject(row.shops)) row.shops = {};
      if (seen.has(bare)) {
        const oldCell = row.shops[vid];
        if (isPlainObject(oldCell)) {
          if (!isPlainObject(row.shop_extra)) row.shop_extra = {};
          if (!Array.isArray(row.shop_extra[vid])) row.shop_extra[vid] = [];
          const oldId = parseInt(oldCell.id ?? 0, 10) || 0;
          if (oldId > 0 && !row.shop_extra[vid].some((ex) => (parseInt(ex.id ?? 0, 10) || 0) === oldId)) {
            row.shop_extra[vid].push(oldCell);
          }
        }
        cell.dup = true;
      }
      seen.add(bare);
      const baseExpect = parseInt(row.bsl_expect ?? 0, 10) || 0;
      let shopExpect = baseExpect;
      const profP = parseInt(row.profile_price ?? 0, 10) || 0;
      if (profP > 0) {
        const profileForPrice = isPlainObject(profiles[row.profile_key]) ? profiles[row.profile_key] : null;
        const rawForPrice = String(row.src_price ?? '0');
        let adj = null;
        if (profileForPrice && extractPriceNum(rawForPrice) > 0) {
          adj = bslShopPriceForProfile(profileForPrice, rawForPrice, sh, bslCfg.round, cn);
        } else {
          adj = bslShopPriceFor(baseExpect > 0 ? baseExpect : profP, sh, bslCfg.round, cn);
        }
        if (adj?.price) shopExpect = parseInt(adj.price, 10) || 0;
      }
      row.shops[vid] = {
        ...cell, shop_name: sname, expect: shopExpect,
        tone: matrixPriceTone(shopExpect, cell.price),
      };
    }
    await matrixProgress(store, {
      checkpoint: checkpoint('bsl_mapped'),
      log_add: [`  ✓ ${sname}: ${remote.length} محصول`],
    });
    if (stopCheck && await stopCheck()) return stopResult('bsl_fetch');
  }

  // Compare
  await matrixProgress(store, { phase: 'compare', pct: 85, log_add: ['⚖️ محاسبه وضعیت‌ها...'] });
  const rows = [];
  const sum = {
    total: 0, ok: 0, price_mismatch: 0, missing_woo: 0, missing_bsl: 0,
    extra_woo: 0, extra_bsl: 0, dup_profile: 0, dup_woo: 0, dup_bsl: 0,
    in_all: 0, only_profile: 0, only_dest: 0,
  };
  const shopByVid = new Map(shopList.map((s) => [parseInt(s.vendor_id ?? 0, 10) || 0, s]));
  for (const r0 of Object.values(rowsByKey)) {
    const r = { ...r0 };
    const hasProf = (parseInt(r.profile_hits ?? 0, 10) || 0) > 0;
    const rowProfileCfg = isPlainObject(profiles[r.profile_key]) ? profiles[r.profile_key] : null;
    const hasWoo = includeWoo && isPlainObject(r.woo);
    let shopCount = 0; let shopOk = 0; let shopBad = 0; let shopMiss = 0;
    if (!isPlainObject(r.shop_expect)) r.shop_expect = {};
    for (const sm of shopsMeta) {
      const vid = parseInt(sm.vendor_id ?? 0, 10) || 0;
      let shopExpected = parseInt(r.shop_expect[vid] ?? r.bsl_expect ?? 0, 10) || 0;
      if (hasProf && rowProfileCfg && shopByVid.has(vid)) {
        const rawForShop = String(r.src_price ?? '0');
        if (extractPriceNum(rawForShop) > 0) {
          const calc = bslShopPriceForProfile(rowProfileCfg, rawForShop, shopByVid.get(vid), bslCfg.round, cn);
          if ((parseInt(calc.price ?? 0, 10) || 0) > 0) shopExpected = parseInt(calc.price, 10) || 0;
        }
      }
      if (hasProf) r.shop_expect[vid] = shopExpected;
      const cell = isPlainObject(r.shops) ? r.shops[vid] : null;
      if (isPlainObject(cell)) {
        shopCount++;
        cell.expect = shopExpected;
        cell.tone = matrixPriceTone(shopExpected, parseInt(cell.price ?? 0, 10) || 0);
        if (cell.tone === 'ok') shopOk++;
        else if (cell.tone === 'bad' || cell.tone === 'warn') shopBad++;
      } else if (hasProf) {
        shopMiss++;
      }
    }
    let wooTone = 'na';
    if (includeWoo && hasProf && hasWoo) wooTone = matrixPriceTone(parseInt(r.woo_expect ?? 0, 10) || 0, parseInt(r.woo.price ?? 0, 10) || 0);
    else if (includeWoo && hasProf && !hasWoo) wooTone = 'missing_dst';
    else if (includeWoo && !hasProf && hasWoo) wooTone = 'extra';

    const flags = [];
    if (matrixProfileDuplicateCount(r) > 0) { flags.push('dup_profile'); sum.dup_profile++; }
    if (r.woo_dup) { flags.push('dup_woo'); sum.dup_woo++; }
    if (isPlainObject(r.shops) && Object.values(r.shops).some((sc) => isPlainObject(sc) && sc.dup)) { flags.push('dup_bsl'); sum.dup_bsl++; }
    if (wooTone === 'missing_dst') { flags.push('missing_woo'); sum.missing_woo++; }
    if (wooTone === 'extra') { flags.push('extra_woo'); sum.extra_woo++; }
    if (wooTone === 'bad' || wooTone === 'warn') flags.push('price_mismatch');
    if (shopMiss > 0 && hasProf) { flags.push('missing_bsl'); sum.missing_bsl++; }
    if (shopBad > 0) flags.push('price_mismatch');
    const uniqFlags = [...new Set(flags)];
    if (uniqFlags.includes('price_mismatch')) sum.price_mismatch++;

    let status = 'partial';
    const wooOk = !includeWoo || (hasWoo && wooTone === 'ok');
    const hasAnyDest = (includeWoo && hasWoo) || shopCount > 0;
    if (hasProf && wooOk && shopMiss === 0 && shopBad === 0) { status = 'ok'; sum.ok++; sum.in_all++; }
    else if (hasProf && !hasAnyDest) { status = 'only_profile'; sum.only_profile++; }
    else if (!hasProf) { status = 'only_dest'; sum.only_dest++; }
    else if ((includeWoo && (wooTone === 'bad' || wooTone === 'warn')) || shopBad > 0) status = 'mismatch';
    else if ((includeWoo && wooTone === 'missing_dst') || shopMiss > 0) status = 'missing';

    r.woo_tone = wooTone;
    r.status = status;
    r.flags = uniqFlags;
    r.shop_ok = shopOk;
    r.shop_bad = shopBad;
    r.shop_miss = shopMiss;
    delete r._profile_exact;
    delete r._profile_ref;
    delete r._profile_variants;
    rows.push(r);
    sum.total++;
  }
  const order = { mismatch: 0, missing: 1, only_profile: 2, only_dest: 3, partial: 4, ok: 5 };
  rows.sort((a, b) => {
    const oa = order[a.status] ?? 9;
    const ob = order[b.status] ?? 9;
    if (oa !== ob) return oa - ob;
    return String(a.bare).localeCompare(String(b.bare));
  });

  if (includeWoo && wooCount === 0) {
    wooCount = rows.filter((r) => isPlainObject(r.woo)).length;
  }

  const out = {
    ok: true,
    generated_at: nowSec(),
    source,
    coded_only: false,
    selected_destinations: selectedDestinations,
    pricing_signature: matrixPricingFingerprint(profiles, cn),
    suffixes,
    shops: shopsMeta,
    woo_cfg: wooCfg,
    bsl_cfg: bslCfg,
    summary: sum,
    rows,
    woo_error: wooErr,
    bsl_error: bslErr,
    woo_count: wooCount,
    profile_count: Object.keys(profiles).length,
    row_count: rows.length,
  };
  await matrixProgress(store, { phase: 'save', pct: 95, log_add: [`💾 ذخیره ${rows.length} ردیف روی سرور...`] });
  await matrixResultSave(store, out);
  await matrixProgress(store, {
    running: false, done: true, error: '', pct: 100, phase: 'done',
    summary: sum, row_count: rows.length, checkpoint: null, finished_at: nowSec(),
    log_add: [
      `✅ جدول آماده: ${rows.length} ردیف`,
      `📊 یکسان ${sum.ok} · مغایرت ${sum.price_mismatch} · نیست در WC ${sum.missing_woo}`,
    ],
  });
  return out;
}

// ------------------------------------------------------------ fix / reprice

function findProfileProduct(profile, key) {
  if (!isPlainObject(profile)) return null;
  for (const { key: k, p } of orderedProfileProducts(profile)) {
    if (k === key || String(p.key ?? '') === key) return { ...p, key: k || String(p.key ?? '') };
  }
  return null;
}

/**
 * Core of matrixFixRun(): price mismatches → dest price update;
 * missing in dest → create via upsert; duplicates → delete extras.
 * opts: {destinations, only:'price'|'all', stopCheck, maxRows}
 */
export async function matrixFixRun(store, cn, opts = {}) {
  const startedAt = nowSec();
  const only = opts.only === 'price' ? 'price' : 'all';
  const result = await matrixResultLoad(store);
  const rows = Array.isArray(result.rows) ? result.rows : [];
  const profiles = await store.loadProfiles();
  const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
  const shops = new Map(bslAllShops(cn).map((s) => [parseInt(s.vendor_id ?? 0, 10) || 0, s]));
  const counters = { ok_n: 0, fail_n: 0, skip_n: 0, sent_n: 0, del_n: 0, price_n: 0, processed_n: 0 };
  const errors = [];
  const stopCheck = typeof opts.stopCheck === 'function' ? opts.stopCheck : null;

  await matrixFixProgress(store, {
    running: true, done: false, queued: false, phase: 'fix', pct: 0,
    cur: 0, total: rows.length, started_at: startedAt, finished_at: 0, error: '',
    ...counters,
    log_add: ['🔧 شروع اصلاح مغایرت‌ها'],
  });

  const jobs = [];
  for (const row of rows) {
    const flags = Array.isArray(row.flags) ? row.flags : [];
    if (flags.includes('price_mismatch')) jobs.push({ row, kind: 'price' });
    if (only === 'all' && flags.includes('missing_woo')) jobs.push({ row, kind: 'create_woo' });
    if (only === 'all' && flags.includes('missing_bsl')) jobs.push({ row, kind: 'create_bsl' });
    if (only === 'all' && flags.includes('dup_woo')) jobs.push({ row, kind: 'dup_woo' });
    if (only === 'all' && flags.includes('dup_bsl')) jobs.push({ row, kind: 'dup_bsl' });
  }

  let cur = 0;
  for (const job of jobs) {
    cur++;
    if (stopCheck && await stopCheck()) {
      await matrixFixProgress(store, {
        running: false, done: true, stopped: true, phase: 'stopped',
        cur, total: jobs.length, finished_at: nowSec(), ...counters,
        log_add: ['⏹ اصلاح متوقف شد'],
      });
      return { ok: true, stopped: true, ...counters, errors };
    }
    const row = job.row;
    try {
      if (job.kind === 'price') {
        if (isPlainObject(row.woo) && parseInt(row.woo_expect ?? 0, 10) > 0
          && (row.woo_tone === 'bad' || row.woo_tone === 'warn')) {
          const r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'PUT', `products/${row.woo.id}`, { regular_price: String(row.woo_expect) });
          if (r.ok) { counters.price_n++; counters.ok_n++; } else { counters.fail_n++; errors.push({ bare: row.bare, error: `woo price HTTP ${r.code}` }); }
        }
        if (isPlainObject(row.shops)) {
          for (const [vidStr, cell] of Object.entries(row.shops)) {
            const vid = parseInt(vidStr, 10) || 0;
            const shop = shops.get(vid);
            if (!shop || !isPlainObject(cell)) continue;
            const expect = parseInt(cell.expect ?? row.shop_expect?.[vid] ?? 0, 10) || 0;
            if (expect <= 0 || (cell.tone !== 'bad' && cell.tone !== 'warn')) continue;
            const r = await bslEditProduct(cn, shop.token, vid, cell.id, { primary_price: expect * 10 });
            if (r.ok) { counters.price_n++; counters.ok_n++; }
            else { counters.fail_n++; errors.push({ bare: row.bare, error: `bsl price HTTP ${r.code}` }); }
          }
        }
      } else if (job.kind === 'create_woo' || job.kind === 'create_bsl') {
        const profile = profiles[row.profile_key];
        const item = findProfileProduct(profile, String(row.key ?? ''));
        if (!item) { counters.skip_n++; }
        else if (job.kind === 'create_woo') {
          const stock = effectiveStock(item, parseInt(w.stock_quantity ?? 10, 10) || 10);
          const payload = {
            name: String(item.title ?? row.title ?? ''),
            type: 'simple',
            regular_price: String(row.woo_expect || item.final_price || ''),
            status: String(w.default_status ?? 'draft'),
            manage_stock: Boolean(w.manage_stock),
            stock_quantity: stock,
          };
          const ex = await wooFindExistingSmart(store, w, payload.name, String(profile?.titleSuffix ?? ''), String(item.key ?? ''));
          const r = await wooUpsertWithMode(store, w, payload, ex, String(item.key ?? ''));
          if (r.ok) { counters.sent_n++; counters.ok_n++; } else { counters.fail_n++; errors.push({ bare: row.bare, error: String(r.error ?? '') }); }
        } else {
          // create in each missing shop
          const present = isPlainObject(row.shops) ? Object.keys(row.shops).map((x) => parseInt(x, 10) || 0) : [];
          let any = false;
          for (const [vid, shop] of shops) {
            if (present.includes(vid)) continue;
            const r = await bslUpsertToShop(store, cn, shop, { ...item, key: String(item.key ?? row.key ?? '') }, { profile });
            if (r.ok) { counters.sent_n++; counters.ok_n++; any = true; }
            else counters.fail_n++;
          }
          if (!any && present.length === shops.size) counters.skip_n++;
        }
      } else if (job.kind === 'dup_woo') {
        const extras = Array.isArray(row.woo_extra) ? row.woo_extra : [];
        for (const ex of extras) {
          const r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'DELETE', `products/${ex.id}?force=true`);
          if (r.ok) { counters.del_n++; counters.ok_n++; } else counters.fail_n++;
        }
      } else if (job.kind === 'dup_bsl') {
        const { bslDeleteProduct } = await import('./basalam.mjs');
        if (isPlainObject(row.shop_extra)) {
          for (const [vidStr, extras] of Object.entries(row.shop_extra)) {
            const vid = parseInt(vidStr, 10) || 0;
            const shop = shops.get(vid);
            if (!shop || !Array.isArray(extras)) continue;
            for (const ex of extras) {
              const r = await bslDeleteProduct(cn, shop.token, vid, ex.id);
              if (r.ok) { counters.del_n++; counters.ok_n++; } else counters.fail_n++;
            }
          }
        }
      }
    } catch (err) {
      counters.fail_n++;
      errors.push({ bare: row.bare, error: String(err?.message || err) });
    }
    counters.processed_n++;
    if (cur % 5 === 0 || cur === jobs.length) {
      await matrixFixProgress(store, {
        phase: 'fix', pct: jobs.length ? Math.round((100 * cur) / jobs.length) : 100,
        cur, total: jobs.length, ...counters,
      });
    }
  }

  await matrixFixProgress(store, {
    running: false, done: true, queued: false, phase: 'done', pct: 100,
    cur, total: jobs.length, finished_at: nowSec(), error: '', ...counters,
    log_add: [`✅ اصلاح تمام شد — موفق ${counters.ok_n} · ناموفق ${counters.fail_n} · ردشده ${counters.skip_n}`],
  });
  return { ok: counters.fail_n === 0, ...counters, errors: errors.slice(0, 50), jobs: jobs.length };
}

// ------------------------------------------------------------ pipeline rows

export async function syncPipelineRows(store) {
  const all = await store.readJsonRaw(PIPELINE_FILE);
  if (!isPlainObject(all)) return [];
  const rows = Object.values(all).filter(isPlainObject);
  rows.sort((a, b) => (parseInt(b.updated_at ?? 0, 10) || 0) - (parseInt(a.updated_at ?? 0, 10) || 0));
  return rows;
}

export async function syncPipelineMark(store, profileKey, profileName, stage, origin = '', patch = {}) {
  if (!profileKey) return;
  await store.withLock(PIPELINE_FILE, async () => {
    const all = isPlainObject(await store.readJsonRaw(PIPELINE_FILE)) ? await store.readJsonRaw(PIPELINE_FILE) : {};
    const prev = isPlainObject(all[profileKey]) ? all[profileKey] : {};
    all[profileKey] = {
      ...prev, ...patch,
      profile_key: profileKey,
      profile_name: profileName || prev.profile_name || profileKey,
      stage,
      trigger: prev.trigger || origin || 'manual',
      updated_at: nowSec(),
    };
    await store.writeJson(PIPELINE_FILE, all);
  });
}

export async function syncPipelineClearDone(store) {
  const all = isPlainObject(await store.readJsonRaw(PIPELINE_FILE)) ? await store.readJsonRaw(PIPELINE_FILE) : {};
  let removed = 0;
  for (const [k, row] of Object.entries(all)) {
    if (row && (row.done || row.stage === 'done' || row.stage === 'error')) {
      delete all[k];
      removed++;
    }
  }
  if (removed) await store.writeJson(PIPELINE_FILE, all);
  return { ok: true, removed };
}
