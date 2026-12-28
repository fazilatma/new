// Extraction-engine configuration helpers and product-set mathematics —
// ports of the small, pure functions that are shared by save_profile,
// the SSE streamers, the backend extractor and the cron tick
// (normalizeExtractionEngine, galleryNormalizeCfg, extractMergeDetail,
// extractShouldBlockShrinkage, reconNormTitle, profileFinalPrice, ...).

import { extractPriceNum, htmlUnescape, normalizeText, persianToEnglish } from './compat/text.mjs';

export const GALLERY_MAX_IMAGES = 30;
export const FETCH_MISSING_IMAGES = true;

export function extractionEngineAllowed() {
  return ['selectors', 'auto', 'heuristic', 'jsonld', 'jina', 'digikala_api', 'basalam_api', 'snappshop_api', 'playwright', 'selenium'];
}

export function normalizeExtractionEngine(v) {
  const value = String(v ?? '').trim().toLowerCase();
  if (value === '' || value === 'css' || value === 'cheerio' || value === 'htmlrewriter') return 'selectors';
  if (['browser', 'render', 'js', 'cdp', 'chrome', 'chromium', 'puppeteer'].includes(value)) return 'playwright';
  if (['reader', 'jina-reader', 'jina_reader', 'rjina', 'r.jina.ai'].includes(value)) return 'jina';
  if (['digikala', 'digikala-api', 'digikala_api', 'dk-api', 'dk_api'].includes(value)) return 'digikala_api';
  if (['basalam', 'basalam-api', 'basalam_api', 'bsl-api', 'bsl_api'].includes(value)) return 'basalam_api';
  if (['snappshop', 'snappshop-api', 'snappshop_api', 'apix'].includes(value)) return 'snappshop_api';
  if (['webdriver', 'chromedriver'].includes(value)) return 'selenium';
  if (!extractionEngineAllowed().includes(value)) return 'selectors';
  return value;
}

export function extractionEngineUsesRender(engine) {
  const e = normalizeExtractionEngine(engine);
  return e === 'playwright' || e === 'selenium';
}

export function extractionEngineRenderDriver(engine) {
  const e = normalizeExtractionEngine(engine);
  return e === 'selenium' ? 'selenium' : (e === 'playwright' ? 'playwright' : '');
}

export function normalizeDetailExtractMode(v) {
  return String(v ?? '').trim().toLowerCase() === 'inline' ? 'inline' : 'two_stage';
}

export function extractionEngineLabel(engine) {
  const e = normalizeExtractionEngine(engine);
  const map = {
    selectors: 'CSS selectors (legacy)',
    auto: 'Auto smart (JSON-LD → heuristic → selectors)',
    heuristic: 'Structural / heuristic cards',
    jsonld: 'JSON-LD Product',
    jina: 'Jina Reader (r.jina.ai) → Auto parser',
    digikala_api: 'Digikala Official API (api.digikala.com)',
    basalam_api: 'Basalam Public API (core.basalam.com)',
    snappshop_api: 'Snappshop apix API (apix.snappshop.ir)',
    playwright: 'Playwright/CDP render (Selenium fallback) → Auto parser',
    selenium: 'Selenium WebDriver render → Auto parser',
  };
  return map[e] ?? e;
}

export function isPlainObjectValue(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function decodeMaybeJson(raw) {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return isPlainObjectValue(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return isPlainObjectValue(raw) ? raw : {};
}

/** Port of s4NormalizeImageEditCfg(). */
export function s4NormalizeImageEditCfg(raw) {
  const cfg = decodeMaybeJson(raw);
  const cropPct = Math.max(0, Math.min(45, parseInt(cfg.crop_bottom_pct ?? cfg.pct ?? 0, 10) || 0));
  const cropPx = Math.max(0, Math.min(600, parseInt(cfg.crop_bottom_px ?? cfg.px ?? 0, 10) || 0));
  const sqPct = Math.max(0, Math.min(48, parseInt(cfg.square_pct ?? 0, 10) || 0));
  const sqPx = Math.max(0, Math.min(600, parseInt(cfg.square_px ?? 0, 10) || 0));
  let corner = String(cfg.square_corner ?? 'bottom_right').trim().toLowerCase();
  if (!['bottom_right', 'bottom_left', 'top_right', 'top_left'].includes(corner)) corner = 'bottom_right';
  const modeIn = String(cfg.edit_mode ?? '').trim().toLowerCase();
  let editMode;
  if (modeIn === 'white_square' || modeIn === 'crop') {
    editMode = modeIn;
  } else if ((cropPct > 0 || cropPx > 0) && sqPct <= 0 && sqPx <= 0) {
    editMode = 'crop';
  } else {
    editMode = 'white_square';
  }
  const active = editMode === 'white_square'
    ? (sqPct > 0 || sqPx > 0)
    : (cropPct > 0 || cropPx > 0);
  return {
    edit_mode: editMode,
    square_corner: corner,
    square_pct: sqPct,
    square_px: sqPx,
    crop_bottom_pct: cropPct,
    crop_bottom_px: cropPx,
    pct: cropPct,
    px: cropPx,
    active,
  };
}

/** Port of listImageEditNormalizeCfg(). */
export function listImageEditNormalizeCfg(raw) {
  const c = s4NormalizeImageEditCfg(raw);
  return {
    edit_mode: c.edit_mode,
    square_corner: c.square_corner,
    square_pct: c.square_pct,
    square_px: c.square_px,
    crop_bottom_pct: c.crop_bottom_pct,
    crop_bottom_px: c.crop_bottom_px,
  };
}

/** Port of galleryNormalizeCfg(). */
export function galleryNormalizeCfg(raw) {
  const cfg = decodeMaybeJson(raw);
  let mode = String(cfg.mode ?? 'off');
  if (!['off', 'auto', 'manual', 'number'].includes(mode)) mode = 'off';
  const ed = s4NormalizeImageEditCfg(cfg);
  return {
    mode,
    enabled: mode !== 'off',
    box: String(cfg.box ?? '').trim(),
    selectors: String(cfg.selectors ?? '').trim(),
    pattern: String(cfg.pattern ?? '').trim(),
    from: Math.max(0, parseInt(cfg.from ?? 1, 10) || 0),
    to: Math.max(0, parseInt(cfg.to ?? 10, 10) || 0),
    max: Math.max(1, Math.min(GALLERY_MAX_IMAGES, parseInt(cfg.max ?? GALLERY_MAX_IMAGES, 10) || GALLERY_MAX_IMAGES)),
    skip_first: Boolean(cfg.skip_first),
    edit_mode: ed.edit_mode,
    square_corner: ed.square_corner,
    square_pct: ed.square_pct,
    square_px: ed.square_px,
    crop_bottom_pct: ed.crop_bottom_pct,
    crop_bottom_px: ed.crop_bottom_px,
  };
}

/** Port of gallerySplitSelectors(). */
export function gallerySplitSelectors(s) {
  return String(s ?? '')
    .split(/[\r\n|]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Port of galleryEffectiveCfgForUrl() — only the snappshop/digikala
 * auto-enable branch; those marketplace APIs land with their own
 * stage, so the URL checks are intentionally narrow here.
 */
export function galleryEffectiveCfgForUrl(cfg, url) {
  const normalized = galleryNormalizeCfg(cfg);
  const u = String(url ?? '');
  const isSnapp = /snappshop\.ir/i.test(u);
  const isDk = /(^|\.)digikala\.com/i.test(u);
  if (!normalized.enabled && (isSnapp || isDk)) {
    if (normalized.box !== '') {
      normalized.mode = 'auto';
      normalized.enabled = true;
    } else if (normalized.selectors !== '') {
      normalized.mode = 'manual';
      normalized.enabled = true;
    } else if (normalized.pattern !== '') {
      normalized.mode = 'number';
      normalized.enabled = true;
    }
  }
  return normalized;
}

/** Port of extractNormalizeDetailSelectors(): field -> selector string. */
export function extractNormalizeDetailSelectors(raw) {
  if (!isPlainObjectValue(raw)) return {};
  const out = {};
  for (const [field, cfg] of Object.entries(raw)) {
    if (typeof cfg === 'string') {
      if (cfg.trim() !== '') out[field] = cfg.trim();
    } else if (isPlainObjectValue(cfg)) {
      if (Object.prototype.hasOwnProperty.call(cfg, 'enabled') && !cfg.enabled) continue;
      const sel = String(cfg.selector ?? '').trim();
      if (sel !== '') out[field] = sel;
    }
  }
  return out;
}

export function extractHasDetailSelectors(profile) {
  return Object.keys(extractNormalizeDetailSelectors(profile?.detailSelectors ?? {})).length > 0;
}

/** Port of extractMergeDetail(). Mutates and returns $fresh. */
export function extractMergeDetail(fresh, prev) {
  const carry = ['shortDesc', 'longDesc', 'specs', 'sku', 'brand', 'weight', 'package_weight', 'stock',
    'category', 'tags', 'variations_text'];
  for (const f of carry) {
    let neu = fresh[f] ?? '';
    if (typeof neu === 'string') neu = neu.trim();
    if ((neu === '' || neu === null || neu === undefined) && prev[f] !== undefined && prev[f] !== '' && prev[f] !== null) {
      fresh[f] = prev[f];
    }
  }
  for (const f of ['variations', 'variation_groups', 'variation_prices', 'variation_combinations']) {
    if (emptyValue(fresh[f]) && !emptyValue(prev[f]) && Array.isArray(prev[f])) fresh[f] = prev[f];
  }
  for (const f of ['price_min', 'price_max', 'price_varies']) {
    if (emptyValue(fresh[f]) && !emptyValue(prev[f])) fresh[f] = prev[f];
  }
  const newImgs = Array.isArray(fresh.images) ? fresh.images : [];
  const oldImgs = Array.isArray(prev.images) ? prev.images : [];
  if (oldImgs.length > newImgs.length) {
    fresh.images = oldImgs;
    fresh.images_count = oldImgs.length;
  } else if (newImgs.length) {
    fresh.images_count = newImgs.length;
  }
  if (emptyValue(fresh.image) && !emptyValue(prev.image)) fresh.image = prev.image;
  for (const f of ['_imgCached', '_imgValid']) {
    if (fresh[f] === undefined && prev[f] !== undefined) fresh[f] = prev[f];
  }
  // v10.793: first-seen timestamp stability — a product's created_ts
  // is set once and carried across re-extracts so Torob date_added
  // and storefront ordering never jump forward on every save.
  const prevCreated = parseInt(prev.created_ts ?? prev.created_at ?? 0, 10) || 0;
  if (prevCreated > 0 && !(parseInt(fresh.created_ts ?? 0, 10) > 0)) fresh.created_ts = prevCreated;
  return fresh;
}

export function emptyValue(v) {
  return v === undefined || v === null || v === '' || v === 0 || v === false
    || (Array.isArray(v) && v.length === 0)
    || (isPlainObjectValue(v) && Object.keys(v).length === 0);
}

/** Port of extractAnalyzeProductSet(). */
export function extractAnalyzeProductSet(productsMapOrPairs) {
  let total = 0;
  let valid = 0;
  let inStockValid = 0;
  let detailCand = 0;
  const entries = Array.isArray(productsMapOrPairs)
    ? productsMapOrPairs
    : Object.values(productsMapOrPairs || {});
  for (const entry of entries) {
    let p = null;
    if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'string' && isPlainObjectValue(entry[1])) {
      p = entry[1];
    } else if (isPlainObjectValue(entry)) {
      p = entry;
    }
    if (!p) continue;
    total++;
    const hasTitle = String(p.title ?? '').replace(/<[^>]*>/g, '').trim() !== '';
    const hasLink = String(p.link ?? '').trim() !== '';
    const isValid = hasTitle && extractPriceNum(p.price ?? '') > 0;
    const isInStock = !Object.prototype.hasOwnProperty.call(p, 'in_stock') || Boolean(p.in_stock);
    if (isValid) {
      valid++;
      if (isInStock) inStockValid++;
    }
    if (hasTitle && (hasLink || isValid) && isInStock) detailCand++;
  }
  return { total, valid, in_stock_valid: inStockValid, detail_candidate: detailCand };
}

export function extractCountValidProducts(productsMapOrPairs) {
  return extractAnalyzeProductSet(productsMapOrPairs).valid;
}

/** Port of extractShouldBlockShrinkage(). */
export function extractShouldBlockShrinkage(prevCount, newCount, ctx = {}) {
  const prev = Math.max(0, prevCount | 0);
  const neu = Math.max(0, newCount | 0);
  const res = {
    blocked: false,
    reason: '',
    prev,
    new: neu,
    lost: Math.max(0, prev - neu),
    loss_pct: prev > 0 ? Math.round(Math.max(0, prev - neu) * 1000 / prev) / 10 : 0,
  };
  if (ctx.allow_shrink || prev <= 0 || neu >= prev) return res;
  const lost = prev - neu;
  if (neu <= 0) {
    res.blocked = true;
    res.reason = 'empty_new_set';
    return res;
  }
  if (ctx.incomplete || ctx.stopped_before_api_total) {
    res.blocked = true;
    res.reason = ctx.stopped_before_api_total ? 'stopped_before_api_total' : 'incomplete_run';
    return res;
  }
  if (ctx.autosave) {
    const autoMinLoss = prev >= 50 ? Math.min(15, Math.ceil(prev * 0.10)) : Math.max(3, Math.ceil(prev * 0.15));
    if (lost >= autoMinLoss) {
      res.blocked = true;
      res.reason = 'autosave_shrinkage';
      return res;
    }
  }
  if (ctx.had_errors || ctx.stopped_early) {
    const errMinLoss = prev >= 100 ? Math.min(25, Math.max(5, Math.ceil(prev * 0.05))) : Math.max(4, Math.ceil(prev * 0.08));
    if (lost >= errMinLoss) {
      res.blocked = true;
      res.reason = ctx.stopped_early ? 'early_stop_shrinkage' : 'error_run_shrinkage';
      return res;
    }
  }
  if (prev >= 8) {
    const collapseMinLoss = prev >= 200 ? Math.min(80, Math.ceil(prev * 0.18)) : Math.max(6, Math.ceil(prev * 0.18));
    if (lost >= collapseMinLoss) {
      res.blocked = true;
      res.reason = 'catalog_collapse';
      return res;
    }
  } else if (prev >= 4 && lost >= Math.ceil(prev * 0.50)) {
    res.blocked = true;
    res.reason = 'small_catalog_collapse';
    return res;
  }
  return res;
}

/** Port of stripProductCode(). */
export function stripProductCode(n) {
  let s = persianToEnglish(String(n ?? ''));
  s = s.replace(/\s*[\(\[]\s*(?:کد|کُد|code|sku|شناسه)\s*[:：]?\s*[^\)\]]*[\)\]]\s*/giu, ' ');
  s = s.replace(/\s*[\(\[]\s*\d{1,12}\s*[\)\]]\s*/gu, ' ');
  s = s.replace(/\s+\d{5,12}\s*$/u, '');
  s = s.replace(/\s*(?:کد|شناسه|code|sku)\s*[:：]?\s*\d{1,12}\s*$/giu, '');
  return s.replace(/\s+/g, ' ').trim();
}

/** Port of reconNormTitle(). */
export function reconNormTitle(t) {
  let s = htmlUnescape(String(t ?? ''));
  s = persianToEnglish(s);
  s = s.replace(/[يكةۀأإؤ]/g, (c) => ({ 'ي': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه', 'أ': 'ا', 'إ': 'ا', 'ؤ': 'و' }[c] || c));
  s = s.replace(/[‌‍‎‏ ﻿]/g, ' ');
  s = s.replace(/[ً-ٰٟ]/g, '');
  s = stripProductCode(s);
  s = s.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s.toLowerCase();
}

/** Port of profileFinalPrice(). */
export function profileFinalPrice(profile, rawPrice) {
  const base = extractPriceNum(rawPrice);
  if (base <= 0) return 0;
  const mode = String(profile?.priceMode ?? 'none');
  const val = parseFloat(profile?.priceVal ?? 0) || 0;
  let final = base;
  if (mode === 'percent') final = base * (1 + (val / 100));
  else if (mode === 'multiplier') final = base * val;
  final = Math.round(final);
  const roundTo = parseInt(profile?.roundPrice ?? 0, 10) || 0;
  if (roundTo > 0) final = Math.round(final / roundTo) * roundTo;
  return final;
}

/** Port of destAdjustPrice(). */
export function destAdjustPrice(base, cfg) {
  if (base <= 0) return 0;
  const mode = String(cfg?.mode ?? 'none');
  const val = parseFloat(cfg?.val ?? 0) || 0;
  let out = base;
  if (mode === 'percent') out = base * (1 + (val / 100));
  else if (mode === 'multiplier') out = val > 0 ? base * val : base;
  out = Math.round(out);
  const roundTo = parseInt(cfg?.round ?? 0, 10) || 0;
  if (roundTo > 0) out = Math.round(out / roundTo) * roundTo;
  return out > 0 ? out : base;
}

/** Port of extractNormalizeOriginTrigger(). */
export function extractNormalizeOriginTrigger(origin, execution = '') {
  const manual = ['manual', 'manual_sync', 'manual_resume', 'user', 'ui', 'button'];
  const periodic = ['periodic', 'periodic_sync', 'cron', 'cron_resume', 'auto', 'auto_resume', 'watchdog_resume', 'scheduled', 'scheduler'];
  const o = String(origin ?? '').trim().toLowerCase();
  if (manual.includes(o)) return 'manual';
  if (periodic.includes(o)) return 'periodic';
  const e = String(execution ?? '').trim().toLowerCase();
  if (manual.includes(e)) return 'manual';
  if (periodic.includes(e)) return 'periodic';
  return 'background';
}

/** Port of extractAvgPpmValue(). */
export function extractAvgPpmValue(p, now = null) {
  const count = Math.max(0, parseInt(p?.extracted ?? 0, 10) || 0);
  if (count <= 0) return Math.max(0, parseInt(p?.avg_ppm ?? 0, 10) || 0);
  const started = parseInt(p?.started_at ?? 0, 10) || 0;
  if (started > 0) {
    let end = parseInt(p?.finished_at ?? 0, 10) || 0;
    if (end <= 0) end = now ?? Math.floor(Date.now() / 1000);
    return Math.max(0, Math.round(count * 60 / Math.max(1, end - started)));
  }
  return Math.max(0, parseInt(p?.avg_ppm ?? 0, 10) || 0);
}

/** Port of tasksHeartbeat(). */
export function tasksHeartbeat(p) {
  if (!isPlainObjectValue(p) || !Object.keys(p).length) return 0;
  let best = 0;
  for (const k of ['last_progress_ts', 'ts', 'updated_at', 'at', 'progress_at']) {
    const v = parseInt(p[k] ?? 0, 10) || 0;
    if (v > best) best = v;
  }
  if (best <= 0) best = parseInt(p.started_at ?? 0, 10) || 0;
  return best;
}

/** Port of extractAnalyzeProductSet() detail-candidate variant is in the
 *  analyze port above; this is the srcPrice accessor used by sync. */
export function extractSourcePrice(p) {
  for (const k of ['srcPrice', 'rawPrice', 'origPrice', 'originalPrice', 'price']) {
    if (p && p[k] !== undefined && String(p[k]).trim() !== '') return String(p[k]);
  }
  return '';
}

export { normalizeText };
