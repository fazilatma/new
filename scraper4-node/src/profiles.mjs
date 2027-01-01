// Profile CRUD — ports of the save_profile / duplicate_profile /
// delete_profile POST actions and s4DuplicateProfileOnDisk().
//
// The expensive merge/shrinkage semantics (extractMergeDetail against
// the on-disk products, autosave shrinkage guard, blank-form guard)
// are preserved exactly; lifecycle metadata is kept by merging the
// patch over the on-disk profile under the profiles lock.

import { randomBytes } from 'node:crypto';

import { extractPrice, normalizeText } from './compat/text.mjs';
import { makeAbsoluteUrl, normalizeInputUrl, profileKey, urlIsImage } from './compat/urls.mjs';
import { findAll, findFirst, getAttr, parseHtml, parentElement, queryAllCss, textContent } from './dom.mjs';
import {
  extractCountValidProducts, extractMergeDetail, extractShouldBlockShrinkage,
  galleryNormalizeCfg, listImageEditNormalizeCfg, normalizeDetailExtractMode,
  normalizeExtractionEngine, reconNormTitle, s4NormalizeImageEditCfg,
} from './engines.mjs';
import { fetchHtml } from './fetch.mjs';
import { isPlainObject } from './store.mjs';

function nowSec() { return Math.floor(Date.now() / 1000); }

/** PHP empty() for form-string values: '' and '0' are empty. */
function phpEmpty(v) {
  if (v === undefined || v === null || v === false) return true;
  if (v === 0 || v === '0' || v === '') return true;
  if (Array.isArray(v) && v.length === 0) return true;
  if (isPlainObject(v) && !Object.keys(v).length) return true;
  return false;
}

function has(fields, key) {
  return Object.prototype.hasOwnProperty.call(fields, key) && fields[key] !== undefined;
}

function maybeJson(v) {
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.startsWith('{') || t.startsWith('[')) {
      try { return JSON.parse(t); } catch { return v; }
    }
  }
  return v;
}

function asObject(v) {
  const d = maybeJson(v);
  return isPlainObject(d) ? d : {};
}

function asArray(v) {
  const d = maybeJson(v);
  return Array.isArray(d) ? d : [];
}

function cpSlice(s, len) { return [...String(s ?? '')].slice(0, len).join(''); }

/**
 * Port of POST action=save_profile.
 * Returns {status, payload}.
 */
export async function handleSaveProfile(store, fields) {
  const url = normalizeInputUrl(String(fields.url ?? ''));
  let validUrl = false;
  try { validUrl = Boolean(new URL(url)) && url.includes('://'); } catch { validUrl = false; }
  if (!url || !validUrl) {
    return { status: 200, payload: { ok: false, error: 'Invalid URL' } };
  }

  const profiles0 = await store.loadProfiles();
  const targetKeyIn = String(fields.target_key ?? '').trim();
  const resolveKey = (profs) => {
    if (targetKeyIn !== '' && Object.prototype.hasOwnProperty.call(profs, targetKeyIn)) return targetKeyIn;
    const r = store.profileResolveKey(url, profs);
    return r || (url.includes('://') ? profileKey(url) : targetKeyIn);
  };
  let key = resolveKey(profiles0);
  let existingProfile = isPlainObject(profiles0[key]) ? profiles0[key] : {};

  const isAutosave = !phpEmpty(fields.autosave);
  const loadedUpdatedAt = Math.max(0, parseInt(fields.loaded_updated_at ?? 0, 10) || 0);
  const loadedSettingsUpdatedAt = Math.max(0, parseInt(fields.loaded_settings_updated_at ?? loadedUpdatedAt, 10) || 0);
  const serverUpdatedAt = Math.max(0, parseInt(existingProfile.updatedAt ?? 0, 10) || 0);
  const serverSettingsUpdatedAt = existingProfile && Object.keys(existingProfile).length
    ? store.profileSettingsTimestamp(existingProfile) : 0;
  const sendsProductsPayload = has(fields, 'products');
  const staleMismatch = sendsProductsPayload
    ? (loadedUpdatedAt <= 0 || serverUpdatedAt > loadedUpdatedAt)
    : (loadedSettingsUpdatedAt <= 0 || serverSettingsUpdatedAt > loadedSettingsUpdatedAt);

  if (isAutosave && (!Object.keys(existingProfile).length || (await store.isProfileDeleted(key)) || staleMismatch)) {
    const exists = Object.keys(existingProfile).length > 0;
    return {
      status: 409,
      payload: {
        ok: false,
        error: !exists ? 'profile_deleted' : 'stale_profile',
        message: !exists ? 'پروفایل حذف شده است؛ ذخیرهٔ خودکار لغو شد.' : 'پروفایل روی سرور تازه‌تر است؛ آن را دوباره بارگذاری کنید.',
        key,
        updated_at: serverUpdatedAt,
        settings_updated_at: serverSettingsUpdatedAt,
      },
    };
  }
  if (!isAutosave) {
    await store.clearProfileDeleted(key, url);
  }

  let detailSelectors = asObject(fields.detailSelectors ?? {});
  let productsData = asArray(fields.products ?? []);
  const productsOrder = asArray(fields.productsOrder ?? []);

  // Merge incoming products with on-disk ones (key → link → normalized title).
  if (productsData.length) {
    const prevOnDisk = {};
    const prevByLink = {};
    const prevByTitle = {};
    for (const e of (Array.isArray(existingProfile.products) ? existingProfile.products : [])) {
      let pk = null;
      let pv = null;
      if (Array.isArray(e) && e.length >= 2 && typeof e[0] === 'string' && isPlainObject(e[1])) {
        pk = e[0]; pv = e[1];
      } else if (isPlainObject(e) && e.title !== undefined) {
        pv = e; pk = String(e.key ?? '');
      }
      if (!isPlainObject(pv)) continue;
      if (pk !== null && pk !== '') prevOnDisk[pk] = pv;
      const lnk0 = String(pv.link ?? '').trim();
      if (lnk0 !== '') {
        const lnk = lnk0.replace(/[?#].*$/, '').replace(/\/+$/, '');
        if (!Object.prototype.hasOwnProperty.call(prevByLink, lnk)) prevByLink[lnk] = pv;
      }
      const ttl = reconNormTitle(String(pv.title ?? ''));
      if (ttl !== '' && !Object.prototype.hasOwnProperty.call(prevByTitle, ttl)) prevByTitle[ttl] = pv;
    }
    if (Object.keys(prevOnDisk).length || Object.keys(prevByLink).length || Object.keys(prevByTitle).length) {
      productsData = productsData.map((entry) => {
        const isPair = Array.isArray(entry) && entry.length >= 2 && isPlainObject(entry[1]);
        const cur = isPair ? entry[1] : (isPlainObject(entry) ? entry : null);
        if (!isPlainObject(cur)) return entry;
        const k = isPair ? String(entry[0]) : String(cur.key ?? '');
        let prev = (k !== '' && prevOnDisk[k]) ? prevOnDisk[k] : null;
        if (!prev) {
          const lnk0 = String(cur.link ?? '').trim();
          if (lnk0 !== '') {
            const lnk = lnk0.replace(/[?#].*$/, '').replace(/\/+$/, '');
            if (prevByLink[lnk]) prev = prevByLink[lnk];
          }
        }
        if (!prev) {
          const ttl = reconNormTitle(String(cur.title ?? ''));
          if (ttl !== '' && prevByTitle[ttl]) prev = prevByTitle[ttl];
        }
        if (!prev) return entry;
        const merged = extractMergeDetail(cur, prev);
        return isPair ? [entry[0], merged] : merged;
      });
    }
  }

  // Blank-form guard: a form that never loaded must not wipe selectors/gallery.
  const selectorsIn = asObject(fields.selectors ?? {});
  const selectorsOld = isPlainObject(existingProfile.selectors) ? existingProfile.selectors : {};
  const formIsBlank = !selectorsIn.container && Boolean(selectorsOld.container);
  const selectorsFinal = formIsBlank ? selectorsOld : selectorsIn;
  if (formIsBlank && !Object.keys(detailSelectors).length) {
    detailSelectors = isPlainObject(existingProfile.detailSelectors) ? existingProfile.detailSelectors : {};
  }
  const galleryIn = has(fields, 'gallery')
    ? galleryNormalizeCfg(asObject(fields.gallery))
    : galleryNormalizeCfg(existingProfile.gallery ?? []);
  const galleryOld = galleryNormalizeCfg(existingProfile.gallery ?? []);
  const galleryFinal = (formIsBlank
    && ((!galleryIn.enabled && galleryOld.enabled)
      || (!s4NormalizeImageEditCfg(galleryIn).active && s4NormalizeImageEditCfg(galleryOld).active)))
    ? galleryOld : galleryIn;
  const listImgEditIn = has(fields, 'listImageEdit')
    ? listImageEditNormalizeCfg(asObject(fields.listImageEdit))
    : listImageEditNormalizeCfg(existingProfile.listImageEdit ?? []);
  const listImgEditOld = listImageEditNormalizeCfg(existingProfile.listImageEdit ?? []);
  const listImgEditFinal = (formIsBlank
    && !s4NormalizeImageEditCfg(listImgEditIn).active && s4NormalizeImageEditCfg(listImgEditOld).active)
    ? listImgEditOld : listImgEditIn;

  const syncConfig = has(fields, 'syncConfig')
    ? asObject(fields.syncConfig)
    : (isPlainObject(existingProfile.syncConfig) ? existingProfile.syncConfig : {});

  const keepOldProducts = !has(fields, 'products')
    || (!productsData.length && Array.isArray(existingProfile.products) && existingProfile.products.length > 0
      && phpEmpty(fields.allow_empty_products));

  const saveNow = nowSec();
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  const profilePatch = {
    url,
    name: (isAutosave && String(existingProfile.name ?? '').trim() !== '')
      ? String(existingProfile.name).trim()
      : (String(fields.name ?? '').trim() !== ''
        ? String(fields.name).trim()
        : (String(existingProfile.name ?? '').trim() || host)),
    pages: has(fields, 'pages') ? Math.max(0, parseInt(fields.pages, 10) || 0) : Math.max(0, parseInt(existingProfile.pages ?? 0, 10) || 0),
    pagType: has(fields, 'pagType') ? String(fields.pagType) : String(existingProfile.pagType ?? 'query_page'),
    pagVal: has(fields, 'pagVal') ? String(fields.pagVal).trim() : String(existingProfile.pagVal ?? ''),
    selectors: selectorsFinal,
    extractionEngine: has(fields, 'extractionEngine')
      ? normalizeExtractionEngine(String(fields.extractionEngine))
      : normalizeExtractionEngine(String(existingProfile.extractionEngine ?? 'selectors')),
    detailSelectors,
    gallery: galleryFinal,
    listImageEdit: listImgEditFinal,
    titleSuffix: has(fields, 'titleSuffix') ? String(fields.titleSuffix) : String(existingProfile.titleSuffix ?? ''),
    priceMode: has(fields, 'priceMode') ? String(fields.priceMode) : String(existingProfile.priceMode ?? 'none'),
    priceVal: has(fields, 'priceVal') ? Number(fields.priceVal) || 0 : Number(existingProfile.priceVal ?? 0) || 0,
    roundPrice: has(fields, 'roundPrice') ? String(fields.roundPrice) : String(existingProfile.roundPrice ?? '0'),
    minPrice: has(fields, 'minPrice') ? (parseInt(fields.minPrice, 10) || 0) : (parseInt(existingProfile.minPrice ?? 10000, 10) || 0),
    useCustomCol: has(fields, 'useCustomCol') ? !phpEmpty(fields.useCustomCol) : Boolean(existingProfile.useCustomCol),
    fullMode: has(fields, 'fullMode') ? !phpEmpty(fields.fullMode) : Boolean(existingProfile.fullMode),
    customColName: has(fields, 'customColName') ? String(fields.customColName) : String(existingProfile.customColName ?? ''),
    customColVal: has(fields, 'customColVal') ? String(fields.customColVal) : String(existingProfile.customColVal ?? ''),
    iframeHeight: has(fields, 'iframeHeight') ? Math.max(200, parseInt(fields.iframeHeight, 10) || 0) : (parseInt(existingProfile.iframeHeight ?? 600, 10) || 0),
    products: keepOldProducts ? (Array.isArray(existingProfile.products) ? existingProfile.products : []) : productsData,
    productsOrder: keepOldProducts ? (Array.isArray(existingProfile.productsOrder) ? existingProfile.productsOrder : []) : productsOrder,
    syncConfig,
    bslCategoryId: has(fields, 'bslCategoryId') ? (parseInt(fields.bslCategoryId, 10) || 0) : (parseInt(existingProfile.bslCategoryId ?? 0, 10) || 0),
    bslFallbackCatIds: has(fields, 'bslFallbackCatIds')
      ? asArray(fields.bslFallbackCatIds).map((v) => parseInt(v, 10) || 0).filter((v) => v > 0)
      : (Array.isArray(existingProfile.bslFallbackCatIds) ? existingProfile.bslFallbackCatIds : []),
    wooCategoryId: has(fields, 'wooCategoryId') ? (parseInt(fields.wooCategoryId, 10) || 0) : (parseInt(existingProfile.wooCategoryId ?? 0, 10) || 0),
    net_indirect: has(fields, 'net_indirect') ? !phpEmpty(fields.net_indirect) : Boolean(existingProfile.net_indirect),
    productSource: has(fields, 'productSource')
      ? (Object.keys(asObject(fields.productSource)).length ? asObject(fields.productSource) : { mode: 'direct' })
      : (isPlainObject(existingProfile.productSource) ? existingProfile.productSource : { mode: 'direct' }),
    backendExtractWithDetail: has(fields, 'backendExtractWithDetail')
      ? !phpEmpty(fields.backendExtractWithDetail)
      : (Object.prototype.hasOwnProperty.call(existingProfile, 'backendExtractWithDetail') ? Boolean(existingProfile.backendExtractWithDetail) : true),
    detailExtractMode: normalizeDetailExtractMode(String(fields.detailExtractMode ?? existingProfile.detailExtractMode ?? 'two_stage')),
    updatedAt: saveNow,
    settingsUpdatedAt: saveNow,
  };

  const partialMetaOnly = !phpEmpty(fields.partial_meta_only) && Object.keys(existingProfile).length > 0;
  if (partialMetaOnly) {
    const slim = {
      url,
      updatedAt: saveNow,
      settingsUpdatedAt: store.profileSettingsTimestamp(existingProfile, saveNow),
    };
    if (!isAutosave && String(fields.name ?? '').trim() !== '') slim.name = String(fields.name).trim();
    for (const k of Object.keys(profilePatch)) delete profilePatch[k];
    Object.assign(profilePatch, slim);
  }

  // Write under lock: reload, re-resolve key, autosave shrinkage guard, merge.
  const outcome = await store.withProfilesWriteLock( async () => {
    let profiles = store.stripDeletedProfiles(await store.loadProfiles());
    key = resolveKey(profiles);
    existingProfile = isPlainObject(profiles[key]) ? profiles[key] : existingProfile;
    const priceSigOf = (p) => JSON.stringify([
      String(p?.priceMode ?? 'none'), String(p?.priceVal ?? 0), String(p?.roundPrice ?? 0),
    ]);
    const oldProfilePriceSig = priceSigOf(existingProfile);

    if (!partialMetaOnly && Array.isArray(existingProfile.products) && existingProfile.products.length > 0
      && phpEmpty(fields.allow_empty_products)) {
      if (!productsData.length) {
        profilePatch.products = existingProfile.products;
        profilePatch.productsOrder = Array.isArray(existingProfile.productsOrder) ? existingProfile.productsOrder : [];
      } else if (isAutosave && phpEmpty(fields.allow_shrink_products)) {
        const autoPrevValid = extractCountValidProducts(existingProfile.products);
        const autoNewValid = extractCountValidProducts(productsData);
        const autoStage = String(existingProfile._extract_stage ?? '');
        const autoGuard = extractShouldBlockShrinkage(autoPrevValid, autoNewValid, {
          autosave: true,
          incomplete: Boolean(existingProfile._extract_list_incomplete || existingProfile._extract_resume_needed
            || ['list', 'detail'].includes(autoStage)),
        });
        if (autoGuard.blocked) {
          profilePatch.products = existingProfile.products;
          profilePatch.productsOrder = Array.isArray(existingProfile.productsOrder) ? existingProfile.productsOrder : [];
        }
      }
    }

    const merged = { ...existingProfile, ...profilePatch };
    const isManagedBbsSave = key === basalamBestSellersProfileKey()
      || url.toLowerCase().includes('s4_profile=best-sellers')
      || merged.source === 'basalam_best_sellers' || merged.best_sellers_managed;
    if (isManagedBbsSave) {
      merged.source = 'basalam_best_sellers';
      merged.best_sellers_managed = true;
      if (!merged.extractionEngine || (merged.extractionEngine === 'selectors' && !merged.selectors?.container)) {
        merged.extractionEngine = 'basalam_api';
      }
    }
    // v10.798: never downgrade a stored API engine to CSS selectors
    // when the incoming form carries no container selector (stale
    // browser caches predating the snappshop_api form option reset
    // the engine on load and then saved it back as 'selectors').
    {
      const existingEngine = normalizeExtractionEngine(String(existingProfile.extractionEngine ?? ''));
      if (Object.keys(existingProfile).length && merged.extractionEngine === 'selectors'
        && ['snappshop_api', 'digikala_api', 'basalam_api'].includes(existingEngine)
        && !merged.selectors?.container) {
        merged.extractionEngine = existingEngine;
      }
    }
    profiles[key] = merged;
    const saved = await store.saveProfilesGuarded(profiles, { allowDelete: true });
    if (!saved.ok) return { saved, oldProfilePriceSig };
    const newProfilePriceSig = priceSigOf(merged);
    return { saved, oldProfilePriceSig, newProfilePriceSig, merged };
  });

  if (!outcome.saved.ok) {
    return { status: 200, payload: { ok: false, error: `خطا در نوشتن فایل: ${outcome.saved.error ?? 'نامشخص'}` } };
  }
  const merged = outcome.merged;
  const priceChanged = outcome.oldProfilePriceSig !== outcome.newProfilePriceSig;
  return {
    status: 200,
    payload: {
      ok: true,
      key,
      url: String(merged.url ?? url),
      name: String(merged.name ?? ''),
      product_count: Array.isArray(merged.products) ? merged.products.length : 0,
      updated_at: parseInt(merged.updatedAt ?? saveNow, 10) || saveNow,
      settings_updated_at: store.profileSettingsTimestamp(merged, saveNow),
      message: 'پروفایل ذخیره شد',
      pages: parseInt(merged.pages ?? 0, 10) || 0,
      matrix_repriced: { ok: true, changed: false, deferred: priceChanged, rows: 0 },
      matrix_refresh_pending: priceChanged,
      selectors: merged.selectors ?? {},
      has_selectors: Boolean(merged.selectors && merged.selectors.container),
    },
  };
}

export function basalamBestSellersProfileUrl() {
  return 'https://basalam.com/s/products?sort=sales&s4_profile=best-sellers';
}

export function basalamBestSellersProfileKey() {
  return profileKey(basalamBestSellersProfileUrl());
}

/** Port of s4DuplicateProfileOnDisk(). Mutates `profiles`. */
export function duplicateProfileOnDisk(store, profiles, sourceRef, opts = {}, tombstoned = new Set()) {
  const srcRef = String(sourceRef ?? '').trim();
  if (srcRef === '') return { ok: false, error: 'کلید یا آدرس پروفایل مبدأ مشخص نشده است' };
  let validity = false;
  try { validity = Boolean(new URL(srcRef)); } catch { validity = false; }
  void validity;
  const srcKey = Object.prototype.hasOwnProperty.call(profiles, srcRef)
    ? srcRef
    : (store.profileResolveKey(srcRef, profiles) || '');
  if (srcKey === '' || !isPlainObject(profiles[srcKey])) {
    return { ok: false, error: 'پروفایل مبدأ یافت نشد' };
  }
  const src = profiles[srcKey];
  const rawUrl = String(opts.url ?? '').trim();
  const srcUrl = String(src.url ?? '').trim();
  const newUrl = rawUrl !== '' ? normalizeInputUrl(rawUrl) : srcUrl;
  let urlValid = false;
  try { urlValid = Boolean(new URL(newUrl)); } catch { urlValid = false; }
  if (newUrl === '' || !urlValid) return { ok: false, error: 'لینک آدرس پروفایل معتبر نیست' };

  const urlKey = newUrl.includes('://') ? profileKey(newUrl) : '';
  let newKey = '';
  if (urlKey !== '' && urlKey !== srcKey
    && !Object.prototype.hasOwnProperty.call(profiles, urlKey) && !tombstoned.has(urlKey)) {
    newKey = urlKey;
  } else {
    let baseKey = urlKey !== '' ? urlKey : srcKey;
    baseKey = baseKey.replace(/_copy_[a-f0-9]{4,12}$/i, '') || srcKey;
    for (let attempt = 0; attempt < 30; attempt++) {
      const suffix = randomBytes(3).toString('hex');
      const cand = `${baseKey}_copy_${suffix}`;
      if (!Object.prototype.hasOwnProperty.call(profiles, cand) && !tombstoned.has(cand)) {
        newKey = cand;
        break;
      }
    }
    if (newKey === '') newKey = `${baseKey}_copy_${nowSec()}`;
  }

  const existingNames = new Set();
  for (const pf of Object.values(profiles)) {
    if (isPlainObject(pf) && String(pf.name ?? '').trim() !== '') existingNames.add(String(pf.name).trim());
  }
  const reqName = String(opts.name ?? '').trim();
  let newName;
  if (reqName !== '' && !existingNames.has(reqName)) {
    newName = reqName;
  } else {
    const host = (() => { try { return new URL(newUrl).hostname; } catch { return ''; } })();
    const seedName = reqName !== '' ? reqName : (String(src.name ?? '').trim() || host || srcKey);
    const baseClean = seedName.replace(/\s*\(کپی(?:\s*[^)]*)?\)\s*$/u, '') || seedName;
    newName = `${baseClean} (کپی)`;
    let n = 2;
    const faDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
    while (existingNames.has(newName) && n < 200) {
      const faNum = String(n).replace(/\d/g, (d) => faDigits[Number(d)]);
      newName = `${baseClean} (کپی ${faNum})`;
      n++;
    }
  }

  const includeProducts = Object.prototype.hasOwnProperty.call(opts, 'include_products')
    ? Boolean(opts.include_products) : true;
  const clone = structuredClone(src);
  clone.url = newUrl;
  clone.name = newName;
  clone.updatedAt = Math.max(nowSec(), (parseInt(src.updatedAt ?? 0, 10) || 0) + 1);
  if (!includeProducts) {
    clone.products = [];
    clone.productsOrder = [];
  } else {
    clone.products = Array.isArray(src.products) ? src.products : [];
    clone.productsOrder = Array.isArray(src.productsOrder) ? src.productsOrder : [];
  }
  delete clone.lastExtractAt;
  delete clone.lastSyncAt;
  delete clone.extractCheckpoint;
  if (isPlainObject(clone.syncConfig)) {
    delete clone.syncConfig.lastRun;
    delete clone.syncConfig.lastStatus;
  }
  profiles[newKey] = clone;
  const prodCount = Array.isArray(clone.products) ? clone.products.length : 0;
  return {
    ok: true,
    source_key: srcKey,
    key: newKey,
    profile_summary: {
      key: newKey,
      name: newName,
      url: newUrl,
      updatedAt: parseInt(clone.updatedAt, 10) || 0,
      productCount: prodCount,
    },
    profile: clone,
  };
}

/** Port of POST action=duplicate_profile. */
export async function handleDuplicateProfile(store, fields) {
  const sourceRef = String(fields.source_key ?? fields.key ?? fields.url ?? '').trim();
  if (sourceRef === '') {
    return { status: 200, payload: { ok: false, error: 'پروفایل مبدأ مشخص نشده است' } };
  }
  const reqName = String(fields.name ?? '').trim();
  const reqUrl = String(fields.new_url ?? '').trim();
  const off = (v) => ['0', 'false', 'off'].includes(String(v ?? ''));
  const incProds = !has(fields, 'include_products') || !off(fields.include_products);
  const returnFull = !has(fields, 'return_full') || !off(fields.return_full);

  const outcome = await store.withProfilesWriteLock( async () => {
    const profiles = store.stripDeletedProfiles(await store.loadProfiles());
    const deletedMap = store.deletedProfileKeySet(await store.loadDeletedProfiles());
    const tombstoned = new Set(Object.keys(deletedMap));
    const dupRes = duplicateProfileOnDisk(store, profiles, sourceRef, {
      name: reqName,
      url: reqUrl,
      include_products: incProds,
    }, tombstoned);
    if (!dupRes.ok) return { dupRes };
    await store.clearProfileDeleted(dupRes.key, '');
    const saved = await store.saveProfilesGuarded(profiles, { allowDelete: true });
    return { dupRes, saved };
  });

  if (!outcome.dupRes.ok) {
    return { status: 200, payload: { ok: false, error: String(outcome.dupRes.error ?? 'خطا در داپلیکیت پروفایل') } };
  }
  if (!outcome.saved?.ok) {
    return { status: 200, payload: { ok: false, error: `خطا در نوشتن فایل پروفایل: ${outcome.saved?.error ?? 'نامشخص'}` } };
  }
  const out = {
    ok: true,
    source_key: String(outcome.dupRes.source_key),
    key: String(outcome.dupRes.key),
    profile_summary: outcome.dupRes.profile_summary,
    message: 'کپی پروفایل ساخته شد',
  };
  if (returnFull) out.profile = outcome.dupRes.profile;
  return { status: 200, payload: out };
}

/** Port of s4CleanupDeletedProfileArtifacts() (sync-state part; Stage 6 sync files follow the same pattern). */
export async function cleanupDeletedProfileArtifacts(store, key, url = '') {
  if (!key) return;
  try {
    const st = await store.readJsonRaw('sync_state.json');
    if (isPlainObject(st) && Object.prototype.hasOwnProperty.call(st, key)) {
      delete st[key];
      await store.writeJson('sync_state.json', st);
    }
  } catch { /* best effort */ }
  void url;
}

/** Port of POST action=delete_profile. */
export async function handleDeleteProfile(store, fields) {
  const keyIn = String(fields.key ?? '').trim();
  const url = normalizeInputUrl(String(fields.url ?? ''));
  if (keyIn === '' && !url) {
    return { status: 200, payload: { ok: false, error: 'No URL or key' } };
  }

  const outcome = await store.withProfilesWriteLock( async () => {
    const profiles = await store.loadProfiles();
    let key = '';
    if (keyIn !== '' && Object.prototype.hasOwnProperty.call(profiles, keyIn)) {
      key = keyIn;
    } else if (keyIn !== '') {
      key = store.profileResolveKey(keyIn, profiles) || '';
    }
    if (key === '' && url !== '') {
      key = store.profileResolveKey(url, profiles) || (url.includes('://') ? profileKey(url) : '');
    }
    if (key !== '' && Object.prototype.hasOwnProperty.call(profiles, key)) {
      const removedUrl = String(profiles[key].url ?? url);
      delete profiles[key];
      const normRemovedKey = (removedUrl !== '' && removedUrl.includes('://'))
        ? profileKey(normalizeInputUrl(removedUrl)) : '';
      let siblingSharesUrl = false;
      for (const [remK, remP] of Object.entries(profiles)) {
        if (!isPlainObject(remP)) continue;
        if ((normRemovedKey !== '' && remK === normRemovedKey)
          || (removedUrl !== '' && String(remP.url ?? '').trim() === removedUrl.trim())) {
          siblingSharesUrl = true;
          break;
        }
      }
      await store.markProfileDeleted(key, siblingSharesUrl ? '' : removedUrl);
      const saved = await store.saveProfilesGuarded(profiles, { allowDelete: true });
      if (!saved.ok) return { saved };
      await cleanupDeletedProfileArtifacts(store, key, siblingSharesUrl ? '' : removedUrl);
      return {
        saved,
        payload: {
          ok: true, key, url: removedUrl, sibling_preserved: siblingSharesUrl,
          remaining: Object.keys(profiles).length, message: 'پروفایل حذف شد',
        },
      };
    }
    const fallbackDelKey = keyIn !== '' ? keyIn : ((url !== '' && url.includes('://')) ? profileKey(url) : '');
    let siblingHasUrl = false;
    if (url !== '') {
      for (const remP of Object.values(profiles)) {
        if (isPlainObject(remP) && String(remP.url ?? '').trim() === url.trim()) { siblingHasUrl = true; break; }
      }
    }
    if (fallbackDelKey !== '' || url !== '') {
      await store.markProfileDeleted(fallbackDelKey, siblingHasUrl ? '' : url);
    }
    return {
      saved: { ok: true },
      payload: {
        ok: true, key: fallbackDelKey, already_deleted: true,
        message: 'پروفایل از قبل حذف شده بود',
      },
    };
  });

  if (!outcome.saved.ok) {
    return { status: 200, payload: { ok: false, error: 'خطا در ذخیرهٔ حذف پروفایل' } };
  }
  return { status: 200, payload: outcome.payload };
}

/** Port of POST action=delete_profile_products (v10.837). */
export async function handleDeleteProfileProducts(store, fields) {
  const keyIn = String(fields.key ?? '').trim();
  const url = normalizeInputUrl(String(fields.url ?? ''));
  if (keyIn === '' && !url) {
    return { status: 200, payload: { ok: false, error: 'No URL or key' } };
  }
  const outcome = await store.withProfilesWriteLock(async () => {
    const profiles = store.stripDeletedProfiles(await store.loadProfiles());
    let key = '';
    if (keyIn !== '' && Object.prototype.hasOwnProperty.call(profiles, keyIn)) {
      key = keyIn;
    } else if (keyIn !== '') {
      key = store.profileResolveKey(keyIn, profiles) || '';
    }
    if (key === '' && url !== '') {
      key = store.profileResolveKey(url, profiles) || (url.includes('://') ? profileKey(url) : '');
    }
    if (key === '' || !Object.prototype.hasOwnProperty.call(profiles, key)) return { notFound: true };
    const prof = profiles[key];
    const deleted = Array.isArray(prof.products)
      ? prof.products.length
      : (isPlainObject(prof.products) ? Object.keys(prof.products).length : 0);
    prof.products = Array.isArray(prof.products) ? [] : {};
    prof.productsOrder = [];
    prof.updatedAt = Math.floor(Date.now() / 1000);
    const saved = await store.saveProfilesGuarded(profiles);
    if (saved.ok) await cleanupDeletedProfileArtifacts(store, key, String(prof.url ?? url));
    return { saved, deleted, key, url: String(prof.url ?? url) };
  });
  if (outcome.notFound) {
    return { status: 200, payload: { ok: false, error: 'پروفایل یافت نشد' } };
  }
  if (!outcome.saved.ok) {
    return { status: 200, payload: { ok: false, error: 'خطا در ذخیرهٔ حذف محصولات پروفایل' } };
  }
  return {
    status: 200,
    payload: {
      ok: true, key: outcome.key, url: outcome.url, deleted: outcome.deleted,
      remaining_products: 0, message: 'محصولات پروفایل حذف شدند',
    },
  };
}

/** Port of the ?test_selector= GET endpoint. */
export async function handleTestSelector(query) {
  const url = String(query.get('test_selector') ?? '').trim();
  const type = String(query.get('type') ?? 'text');
  const selector = String(query.get('selector') ?? '');
  let validUrl = false;
  try { validUrl = Boolean(new URL(url)); } catch { validUrl = false; }
  if (!validUrl || !selector) {
    return { ok: false, error: 'Invalid params' };
  }
  const res = await fetchHtml(url, 15);
  if (!res.ok) return { ok: false, error: res.error };
  const doc = parseHtml(res.html);
  const baseUrl = res.url;
  let nodes = queryAllCss(doc, selector, true);
  if (!nodes.length) nodes = queryAllCss(doc, selector, false);
  if (!nodes.length) return { ok: false, error: 'المان یافت نشد' };
  const node = nodes[0];
  const result = { ok: true, count: nodes.length };
  if (type === 'title') {
    result.value = normalizeText(textContent(node));
  } else if (type === 'price') {
    result.value = extractPrice(textContent(node));
  } else if (type === 'link') {
    let link = '';
    if (node.tag === 'a') {
      link = getAttr(node, 'href') || getAttr(node, 'data-href') || '';
    } else {
      for (const attr of ['data-href', 'data-link', 'data-url', 'data-product-url']) {
        const v = getAttr(node, attr).trim();
        if (v && v !== '#') { link = v; break; }
      }
      if (!link) {
        const aNode = findFirst(node, (el) => el.tag === 'a' && getAttr(el, 'href') !== '');
        if (aNode) link = getAttr(aNode, 'href');
      }
      if (!link) {
        let parent = parentElement(node);
        for (let i = 0; i < 5 && parent; i++) {
          if (parent.tag === 'a' && getAttr(parent, 'href')) { link = getAttr(parent, 'href'); break; }
          let found = false;
          for (const attr of ['data-href', 'data-link', 'data-url', 'data-product-url']) {
            const v = getAttr(parent, attr).trim();
            if (v && v !== '#') { link = v; found = true; break; }
          }
          if (found) break;
          parent = parentElement(parent);
        }
      }
    }
    result.value = makeAbsoluteUrl(link, baseUrl);
  } else if (type === 'image') {
    let img = '';
    const pickImg = (n) => {
      for (const attr of ['data-src', 'data-lazy-src', 'data-original', 'src']) {
        const v = getAttr(n, attr).trim();
        if (v && urlIsImage(v)) return v;
      }
      return '';
    };
    if (node.tag === 'img') {
      img = pickImg(node);
    } else {
      const imgNode = findFirst(node, (el) => el.tag === 'img');
      // PHP iterates all descendant imgs until one matches; approximate with first-match search.
      img = imgNode ? pickImg(imgNode) : '';
      if (!img) {
        const any = findAll(node, (el) => el.tag === 'img').find((n) => pickImg(n) !== '');
        if (any) img = pickImg(any);
      }
    }
    result.value = makeAbsoluteUrl(img, baseUrl);
  } else {
    result.value = normalizeText(textContent(node));
  }
  result.value = cpSlice(String(result.value ?? ''), 500);
  return result;
}
