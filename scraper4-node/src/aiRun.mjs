// Stage-8 background runners + HTTP handlers for the AI subsystem.
// Ported (simplified where noted) from scraper4.php v10.778: model tests,
// content generation, auto-reply, digest, tasks registry, auto jobs,
// dedup, catfix, agent, selagent, recon, bulk-edit, photo-fix, suffix
// report, procurement, third-party explorer, selftest and suggest.

import { rm } from 'node:fs/promises';
import {
  isObj, str, int, clampInt, nowSec, sleep, sliceChars, sliceEnd, faNum,
  aiProvidersLoad, aiProvidersSave, aiKeyStateLoad, aiKeyHealth, aiHealthyKeyCount,
  aiProviderKeys, aiProviderSetKeys, aiProviderNeedsAccount, aiNormalizeAccountId,
  aiResetKeyRelatedFailures, aiKeyClearState, aiKeyMarkOk, aiKeyMarkFail, aiKeyFailureKind,
  aiTestKeySlots, aiTestKeySlot, aiPinProviderKey, aiKeyPreview, aiKeyId,
  aiDetectProviderDialect, aiProviderEndpoint, aiBuildOpenAiPayload,
  aiExtractText, aiExtractAnswer, aiStripReasoning, aiExtractToolCalls,
  aiProviderCall, aiProviderCallOnce, aiNetCfg, aiActiveConfig, aiActiveChat,
  autoResolveModel, aiSelected, aiSaveSelected, aiMistralCatalog, aiProviderPresets,
  aiRepairProvidersConfig, aiNormalizeProviders, aiReasoningBudget as aiReasoningBudgetFn,
  aiIsReasoningModel, aiNonChatModel, aiFindModelRow, aiModelNormalizeTestStats,
  aiModelUpdateTestStats, aiModelHasProperCatAnswer, aiModelIsProperInLatestTest,
  aiEvaluateAndRankModels, aiMasterKey, aiMasterFallbackChain, aiCandidatesList,
  aiAutoSelectMasterAndFallbacks, aiVoteRecord, aiVotesLoad, aiVotesSave, aiScoreOf,
  aiTestJudge, aiTestRetryable, aiBillingFailure, aiHttpErrorMessage, aiSanitizeModelId,
  aiCatPayload, aiCatParse, aiCatListBuild, bslCatLeaves, autoMatchBslCategory,
  findLeafCategory, extractAiCategoryFromTextEx, catPromptLoad, catPromptSave, catPromptFloor,
  catLearnLoad, catLearnRecord, catLearnLookup, catTriedLoad, catTriedRecord, catTriedIds,
  bslAiCatPendingLoad, bslAiCatPendingMutate, catFirstWord,
  aiSanitizeDescriptionHtml, aiNormalizeVariations, aiApplyVariationsToProduct,
  aiProductHasVariations, aiProductNeedsContent, aiParseContentJson, aiContentAutoCfg,
  aiGenerateFallbackContent, s4ProductVariationsText,
  dedupDefaultCfg, dedupCfg, dedupPatterns, dedupNormalize, dedupStatusRank, dedupIsActive,
  dedupTs, dedupPickKeeper, dedupGroup, dedupKeepLabel, normalizeTitle as aiNormalizeTitle,
  tasksRegistry, TASKS_STOP_FILES, TASKS_STALE_SEC, tasksBuildRow, tasksOrder,
  tasksResumeUrl, autoLoadJobs, autoSaveJobs, autoNormalizeJob, autoJobDue, autoNextRunLabel,
  arNormText, arDefaultRules, arCfg, arLoadRules, arSaveRules, arLoadState, arSaveState,
  arDailyCount, arDailyBump, arIsOffHours, arRuleMatches, arPickRule, arPickRuleWithProduct,
  arRenderRuleReply, arLogAdd, arLogRead, AI_AR_DEFAULT_SYSTEM,
  digestStateLoad, digestStateSave, digestBuild, digestMsg, digestTodayKey,
  AI_PROVIDERS_FILE, AI_TEST_STATE_FILE, AI_TEST_STOP_FILE, AI_VOTES_FILE,
  AI_DAILY_STATE_FILE, CATPROMPT_FILE, SELAGENT_PROMPT_FILE, AUTO_JOBS_FILE,
  AI_TEST_RETRY_PASSES, AI_TEST_STALL_SEC,
} from './ai.mjs';
import {
  AI_FREE_MODELS, AI_PROVIDER_INFO, AI_MODEL_TAGS, AI_TASK_CATALOG, AI_AUTO_INTERVALS,
} from './ai-data.mjs';
import { bslAllShops, bslErrText, bslReq, bslReqRead, bslCatsAll, bslCatsRead, bslEditProduct,
  bslArchiveSmart, bslUpsertToShop, bslSendChatMessage, bslNormalizeChat, bslChatsList,
  bslFetchChatMessages, bslShopPriceFor, destPriceCfg } from './basalam.mjs';
import { wooReq, wooEditProduct, wooDeleteProduct, remoteMapLoad } from './woo.mjs';
import { reconFetchWoo, reconFetchBslActive, matrixResultLoad } from './matrix.mjs';
import { profileOrderedProducts, retireGuard, prepareForSend } from './send.mjs';
import { profileFinalPrice, destAdjustPrice, extractSourcePrice, reconNormTitle } from './engines.mjs';
import { productKey } from './compat/productKey.mjs';
import { fetchHtmlSmart, fetchHtmlDirect, fetchHtml } from './fetch.mjs';
import { parseHtml, queryAllCss, queryFirstCss, queryInside, queryInsideFirst, textContent,
  getAttr, classTokens, descendants, elementChildren, outerHtml, innerHtml } from './dom.mjs';
import { notifPrereq } from './notify.mjs';
import { extractPrice } from './compat/text.mjs';

export const LEGACY_VERSION = '10.853.0';
const DEDUP_PROGRESS_FILE = 'dedup_progress.json';
const DEDUP_RESULT_FILE = 'dedup_result.json';
const DEDUP_STOP_FILE = 'dedup_stop.json';
const CATFIX_PROGRESS_FILE = 'catfix_progress.json';
const CATFIX_RESULT_FILE = 'catfix_result.json';
const CATFIX_STOP_FILE = 'catfix_stop.json';
const AGENT_PROGRESS_FILE = 'agent_progress.json';
const AGENT_RESULT_FILE = 'agent_result.json';
const AGENT_STOP_FILE = 'agent_stop.json';
const SELAGENT_PROGRESS_FILE = 'selagent_progress.json';
const SELAGENT_RESULT_FILE = 'selagent_result.json';
const SELAGENT_STOP_FILE = 'selagent_stop.json';
const RECON_PROGRESS_FILE = 'recon_progress.json';
const RECON_RESULT_FILE = 'recon_result.json';
const RECON_STOP_FILE = 'recon_stop.json';
const RECON_AUTO_LOG_FILE = 'recon_auto_log.json';
const AICONTENT_PROGRESS_FILE = 'aicontent_progress.json';
const AICONTENT_RESULT_FILE = 'aicontent_result.json';
const AICONTENT_STOP_FILE = 'aicontent_stop.json';
const AICONTENT_ITEMS_FILE = 'aicontent_items.json';
const BULKEDIT_PROGRESS_FILE = 'bulkedit_progress.json';
const BULKEDIT_STOP_FILE = 'bulkedit_stop.json';
const BULKEDIT_RESULT_FILE = 'bulkedit_result.json';
const PHOTOFIX_PROGRESS_FILE = 'photofix_progress.json';
const PHOTOFIX_STOP_FILE = 'photofix_stop.json';
const PHOTOFIX_RESULT_FILE = 'photofix_result.json';
const SUFFIX_PROGRESS_FILE = 'suffix_progress.json';
const SUFFIX_STOP_FILE = 'suffix_stop.json';
const SUFFIX_RESULT_FILE = 'suffix_result.json';
const PROCUREMENT_FILE = 'procurement_center.json';
const EXPLORER_FILE = '.third-party-shop-explorer.json';
const CAT_TRIED_FILE = 'cat_tried.json';

function sendJson(res, obj, status = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=UTF-8' });
  res.end(body);
  return true;
}
function has(q, k) { return q.has(k); }
function getParam(q, fields, ...names) {
  for (const n of names) {
    if (q.has(n)) return String(q.get(n) ?? '');
    if (fields && fields[n] !== undefined) return String(fields[n] ?? '');
  }
  return '';
}
function truthy(v) { return v !== undefined && v !== null && v !== '' && v !== '0' && v !== 'false' && v !== false; }
function boolParam(q, fields, name, dflt = false) {
  const v = getParam(q, fields, name);
  if (v === '') return dflt;
  return truthy(v);
}
async function deleteFile(store, name) {
  try { await rm(store.filePath(name), { force: true }); } catch { /* ignore */ }
}
async function readProgress(store, file) {
  const d = await store.readJsonRaw(file).catch(() => null);
  return isObj(d) ? d : {};
}
async function writeProgress(store, file, state) {
  state.ts = nowSec();
  state.updated_at = nowSec();
  await store.writeJson(file, state).catch(() => {});
  return state;
}
function progressLogAppend(state, messages) {
  const add = (Array.isArray(messages) ? messages : [messages]).filter((m) => m !== undefined && m !== null && m !== '');
  if (!state.log) state.log = [];
  for (const m of add) state.log.push(String(m));
  while (state.log.length > 300) state.log.shift();
}
async function statusPayload(store, file, q, staleSec = 300) {
  const st = await readProgress(store, file);
  const log = Array.isArray(st.log) ? st.log : [];
  const since = Math.max(0, int(getParam(q, null, 'since')));
  const out = { ...st };
  out.log_total = log.length;
  out.log = since > 0 ? log.slice(since) : log.slice(-60);
  out.ok = true;
  if (st.running && !st.done && staleSec > 0) {
    const ts = int(st.ts ?? st.updated_at ?? st.started_at);
    if (ts > 0 && nowSec() - ts > staleSec && !isRunningKey(store, out)) {
      // stale guard is handled by runner-specific handlers; keep state as-is here
    }
  }
  return out;
}
function isRunningKey() { return false; }

// ------------------------------------------------------------ service

export function createAiService(store, deps = {}) {
  const svc = {
    store,
    extract: deps.extract || null,
    sync: deps.sync || null,
    notifier: deps.notifier || null,
    fetchImpl: deps.fetchImpl || fetch,
    running: new Set(),
    _dailyLastCheck: 0,
  };
  svc.ctx = { store, fetchImpl: svc.fetchImpl };
  svc.isRunning = (key) => svc.running.has(key);
  svc.stopRequested = async (stopFile) => {
    const d = await store.readJsonRaw(stopFile).catch(() => null);
    return isObj(d) && Object.keys(d).length > 0;
  };
  svc.clearStop = async (stopFile) => { await deleteFile(store, stopFile); };
  svc.requestStop = async (stopFile) => {
    await store.writeJson(stopFile, { at: nowSec() }).catch(() => {});
  };
  svc.tick = async () => {
    try { await autoJobsTick(svc); } catch { /* ignore */ }
    try { await s4CronMaybeRunDailyAiTest(svc); } catch { /* ignore */ }
  };
  return svc;
}
async function startBackground(svc, key, runner) {
  if (svc.running.has(key)) return false;
  svc.running.add(key);
  // Defer so the HTTP response can flush first (mirrors PHP early-response).
  setImmediate(async () => {
    try { await runner(); }
    catch (e) {
      try { console.error(`[ai:${key}]`, e); } catch { /* ignore */ }
    } finally {
      svc.running.delete(key);
    }
  });
  return true;
}
async function shopByVendor(cn, vid) {
  return bslAllShops(cn).find((s) => int(s.vendor_id) === int(vid)) || null;
}
async function defaultShop(cn) {
  const shops = bslAllShops(cn);
  return shops.find((s) => s.is_default) || shops[0] || null;
}
async function loadBslLeaves(svc, cn, shop) {
  const s = shop || await defaultShop(cn);
  if (!s) return { items: [], leaves: [], shop: null };
  const cached = await bslCatsAll(svc.store, cn, String(s.token)).catch(async () => {
    const r = await bslCatsRead(svc.store).catch(() => ({ items: [] }));
    return r;
  });
  const items = Array.isArray(cached.items) ? cached.items : [];
  return { items, leaves: bslCatLeaves(items), shop: s };
}
async function allProfiles(svc) {
  const p = await svc.store.loadProfiles().catch(() => ({}));
  return isObj(p) ? p : {};
}
function netOverrides(q, fields) {
  const o = {};
  const mode = getParam(q, fields, 'net_mode');
  if (mode) o.mode = mode;
  const worker = getParam(q, fields, 'net_worker_url', 'worker_url');
  if (worker) o.worker_url = worker;
  const fb = getParam(q, fields, 'net_fallback');
  if (fb) o.fallback = fb;
  const to = getParam(q, fields, 'net_timeout_sec', 'timeout_sec');
  if (to) o.timeout_sec = clampInt(to, 5, 180, 60);
  return Object.keys(o).length ? o : null;
}
async function resolveNet(svc, q, fields) {
  const over = netOverrides(q, fields);
  return aiNetCfg(svc.store, over || undefined).catch(() => ({ mode: 'direct', worker_url: '', fallback: 'direct', timeout_sec: 60 }));
}

// ------------------------------------------------------------ model test engine

export function aiTestBuildQueue(providers, opts = {}) {
  const per = clampInt(opts.per ?? 50, 1, 500, 50);
  const nonchat = !!opts.nonchat;
  const items = [];
  for (const [pid, p] of Object.entries(providers || {})) {
    if (!isObj(p) || p.enabled === false) continue;
    const slots = aiTestKeySlots(p);
    let n = 0;
    for (const m of Array.isArray(p.models) ? p.models : []) {
      if (!isObj(m)) continue;
      const mid = String(m.id ?? '');
      if (mid === '') continue;
      if (!nonchat && aiNonChatModel(mid, m) !== '') continue;
      n++;
      if (n > per) break;
      if (slots.length > 1) {
        for (const sl of slots) {
          items.push({ pid, mid, kid: String(sl.id), label: `${mid}${sl.suffix}`, slot: sl });
        }
      } else {
        items.push({ pid, mid, kid: '', label: mid, slot: slots[0] || null });
      }
    }
  }
  return items;
}
async function aiTestCategoryData(svc, titleHint = '') {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const shop = await defaultShop(cn);
  if (!shop) return null;
  const { leaves, items } = await loadBslLeaves(svc, cn, shop);
  if (!leaves.length && !items.length) return null;
  return {
    title: String(titleHint || 'ادو پرفیوم'),
    leaves: leaves.length ? leaves : bslCatLeaves(items),
    items,
    shop,
  };
}
async function aiRunTestCategory(svc, p, model, catData, net = null) {
  if (!catData) return { ok: false, skipped: true, catOk: null, response: '', latencyMs: 0, status: 0, via: '', raw: '', aiText: '' };
  const cp = await catPromptLoad(svc.store).catch(() => ({ mode: 'append', text: '' }));
  const list = aiCatListBuild(catData.leaves, [], 24000, catData.title);
  const payload = aiCatPayload(catData.title, list, [], '', null, cp);
  const mRow = aiFindModelRow(p, model);
  payload.max_tokens = aiReasoningBudgetFn(20, aiIsReasoningModel(mRow, model) || mRow?.reasoning === true);
  const started = Date.now();
  const r = await aiProviderCall(svc.ctx, p, model, payload, net);
  const lat = int(r.latencyMs) || (Date.now() - started);
  const parsed = aiCatParse(r, catData.title, catData.items || catData.leaves, model, lat);
  const response = parsed.ok ? `(#${parsed.category_id}) ${parsed.category_name}`.trim() : (parsed.error || 'خطا');
  return {
    ok: !!parsed.ok,
    catOk: int(r.code) === 200 ? !!parsed.ok : false,
    response,
    categoryId: parsed.category_id,
    categoryName: parsed.category_name,
    aiText: parsed.ai_text || '',
    latencyMs: lat,
    status: int(r.code),
    via: String(r.via || parsed.via || ''),
    raw: parsed.raw || sliceChars(String(r.raw ?? ''), 0, 4000),
    error: parsed.error || '',
    keyId: r.keyId || '',
  };
}
async function aiRunTestMessage(svc, p, model, msg, net = null) {
  const mRow = aiFindModelRow(p, model);
  const maxTok = aiReasoningBudgetFn(300, aiIsReasoningModel(mRow, model) || mRow?.reasoning === true);
  const payload = {
    messages: [{ role: 'user', content: String(msg || 'سلام') }],
    temperature: 0.3,
    max_tokens: maxTok,
  };
  const started = Date.now();
  const r = await aiProviderCall(svc.ctx, p, model, payload, net);
  r.latencyMs = int(r.latencyMs) || (Date.now() - started);
  return r;
}
export function aiModelKeyTested(p, modelId, kid = '') {
  const m = aiFindModelRow(p, modelId);
  if (!m) return false;
  if (!kid) return !!m.tested;
  return !!m.keyTests?.[String(kid)]?.tested;
}
async function aiTestRecordResult(svc, item, msgR, catR, judge, runEpoch) {
  const providers = await aiProvidersLoad(svc.store);
  const p = providers[item.pid];
  if (!p) return null;
  let m = aiFindModelRow(p, item.mid);
  if (!m) return null;
  const idx = p.models.indexOf(m);
  m = { ...m };
  const td = isObj(m.testDetails) ? { ...m.testDetails } : {};
  const lat = int(msgR.latencyMs);
  const catLat = int(catR?.latencyMs);
  const code = int(judge.code);
  const kind = String(judge.kind || '');
  const catOk = catR && !catR.skipped ? (catR.catOk === true) : null;
  const billingKind = String(judge.billing || '');
  // billingIssue storage: PHP stores short kind (credit/tier/...). Judge kind is billing:<kind>.
  let billingIssue = '';
  if (kind.startsWith('billing:')) billingIssue = kind.slice('billing:'.length);
  else if (billingKind) billingIssue = billingKind;
  td.status = code;
  td.latencyMs = lat;
  td.testedAt = new Date().toISOString();
  td.testMsg = judge.response !== undefined ? String(judge.response || '') : '';
  td.response = String(judge.response || '');
  td.catResponse = catR && !catR.skipped ? String(catR.response || '') : (td.catResponse || '');
  td.error = String(judge.error || '');
  td.raw = sliceChars(String(msgR.raw ?? ''), 0, 4000);
  td.via = String(msgR.via || '');
  td.kind = kind;
  if (catR && !catR.skipped) {
    td.catRaw = String(catR.raw || '');
    td.catStatus = int(catR.status);
    td.catVia = String(catR.via || '');
    td.catAiText = String(catR.aiText || '');
    td.catLatencyMs = catLat;
    td.catTestedAt = new Date().toISOString();
    td.catOk = catOk;
  }
  m.testDetails = td;
  if (billingIssue) m.billingIssue = billingIssue; else delete m.billingIssue;
  m.rateLimited = code === 429 || kind === 'rate';
  // per-key results
  const kid = String(item.kid || msgR.keyId || '');
  if (kid) {
    if (!isObj(m.keyTests)) m.keyTests = {};
    m.keyTests[kid] = {
      tested: true, available: !!judge.ok,
      latencyMs: lat, status: code,
      kind, error: String(judge.error || ''),
    };
  }
  // available = OR across keys when keyTests exist
  let available = !!judge.ok;
  if (isObj(m.keyTests) && Object.keys(m.keyTests).length) {
    available = Object.values(m.keyTests).some((v) => !!v?.available);
  }
  m.tested = true;
  m.available = available;
  if (code === 200 && judge.ok && kind === '') {
    // tool-calling is kept from catalog unless previously probed; leave as-is
  }
  const beneficiary = captureModelStatsPrev(mtdPrev(m));
  m.testStats = aiModelUpdateTestStats(beneficiary, !!judge.ok, catOk, lat, catLat, code, kind, runEpoch);
  m.error = String(judge.error || '');
  p.models[idx] = m;
  providers[item.pid] = p;
  await aiProvidersSave(svc.store, providers);
  return m;
}
function mtdPrev(m) { return isObj(m?.testStats) ? m.testStats : {}; }
function captureModelStatsPrev(prev) { return aiModelNormalizeTestStats({ testStats: prev, tested: false }); }
async function aiRunTestBackground(svc, opts) {
  const per = clampInt(opts.per ?? 50, 1, 500, 50);
  const conc = clampInt(opts.conc ?? 4, 1, 16, 4);
  const delay = clampInt(opts.delay ?? 120, 0, 60000, 120);
  const nonchat = !!opts.nonchat;
  const msg = String(opts.msg || 'سلام');
  const catTitle = String(opts.cat || 'ادو پرفیوم');
  const runEpoch = int(opts.runEpoch) || nowSec();
  const net = await resolveNet(svc, opts.q || new URLSearchParams(), opts.fields || {});
  await svc.clearStop(AI_TEST_STOP_FILE);
  const providers0 = await aiProvidersLoad(svc.store);
  const queue = aiTestBuildQueue(providers0, { per, nonchat });
  const catData = await aiTestCategoryData(svc, catTitle).catch(() => null);
  const state = {
    running: true, done: false, started_at: nowSec(), ts: nowSec(), updated_at: nowSec(),
    run_epoch: runEpoch,
    args: { per, conc, delay, msg, cat: catTitle, nonchat: nonchat ? 1 : 0 },
    per_provider: per, concurrency: conc, delay_ms: delay,
    total: queue.length, tested: 0, available: 0, failed: 0, retry_tried: 0,
    items: queue.map((it) => ({
      key: `${it.pid}|${it.mid}${it.kid ? `#${it.kid}` : ''}`,
      pid: it.pid, mid: it.mid, model: it.mid, kid: it.kid, label: it.label,
      status: 'queued', latencyMs: 0, code: 0, error: '', response: '', catResponse: '',
      kind: '', note: '',
    })),
    daily_auto: !!opts.dailyAuto,
    summary: '',
  };
  await writeProgress(svc.store, AI_TEST_STATE_FILE, state);
  const byKey = new Map(state.items.map((it) => [it.key, it]));
  const runOne = async (qItem) => {
    const it = byKey.get(`${qItem.pid}|${qItem.mid}${qItem.kid ? `#${qItem.kid}` : ''}`);
    const providers = await aiProvidersLoad(svc.store);
    let p = providers[qItem.pid];
    if (!p) return;
    if (qItem.kid) p = aiPinProviderKey(p, qItem.kid);
    if (it) { it.status = 'running'; }
    const snap = { ...state };
    delete snap.items;
    await writeProgress(svc.store, AI_TEST_STATE_FILE, { ...state, items: state.items.map((x) => ({ ...x })) }).catch(() => {});
    let catR = { ok: false, skipped: true, catOk: null, response: '', latencyMs: 0, status: 0, via: '', raw: '', aiText: '' };
    if (catData) {
      try { catR = await aiRunTestCategory(svc, p, qItem.mid, catData, net); }
      catch (e) { catR = { ok: false, skipped: false, catOk: false, response: `خطا: ${String(e?.message || e)}`, latencyMs: 0, status: 0, via: '', raw: '', aiText: '' }; }
    }
    if (await svc.stopRequested(AI_TEST_STOP_FILE)) {
      if (it) { it.status = 'stopped'; it.error = 'stopped'; }
      return 'stopped';
    }
    const msgR = await aiRunTestMessage(svc, p, qItem.mid, msg, net);
    const judge = aiTestJudge(msgR, qItem.mid, qItem.pid);
    catR.latencyMs = int(catR.latencyMs);
    await aiTestRecordResult(svc, qItem, msgR, catR, judge, runEpoch).catch(() => {});
    if (it) {
      it.status = 'done';
      it.latencyMs = int(msgR.latencyMs);
      it.code = int(judge.code);
      it.error = String(judge.error || '');
      it.response = sliceChars(String(judge.response || ''), 0, 500);
      it.catResponse = catR && !catR.skipped ? String(catR.response || '') : '';
      it.kind = String(judge.kind || '');
      it.note = String(judge.note || '');
      it.available = !!judge.ok;
      it.timedOut = !!msgR.timedOut;
    }
    if (delay > 0) await sleep(delay);
    return judge;
  };
  let cursor = 0;
  const worker = async () => {
    while (true) {
      if (await svc.stopRequested(AI_TEST_STOP_FILE)) return;
      const i = cursor++;
      if (i >= queue.length) return;
      await runOne(queue[i]).catch(() => {});
      const doneItems = state.items.filter((x) => x.status === 'done');
      state.tested = doneItems.length;
      state.available = doneItems.filter((x) => x.available).length;
      state.failed = doneItems.filter((x) => !x.available).length;
      await writeProgress(svc.store, AI_TEST_STATE_FILE, state).catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(conc, Math.max(1, queue.length)) }, () => worker()));
  // retry passes for retryable failures
  for (let pass = 1; pass < AI_TEST_RETRY_PASSES; pass++) {
    if (await svc.stopRequested(AI_TEST_STOP_FILE)) break;
    const retryItems = state.items.filter((x) => x.status === 'done' && !x.available
      && (aiTestRetryable(x.code) || x.timedOut));
    if (!retryItems.length) break;
    state.retry_tried += retryItems.length;
    const qRetry = retryItems.map((x) => queue.find((q) => q.pid === x.pid && q.mid === x.mid && String(q.kid) === String(x.kid))).filter(Boolean);
    cursor = 0;
    const savedQueue = queue;
    // run retries sequentially through same worker logic by temporarily swapping
    for (const qItem of qRetry) {
      if (await svc.stopRequested(AI_TEST_STOP_FILE)) break;
      const it = byKey.get(`${qItem.pid}|${qItem.mid}${qItem.kid ? `#${qItem.kid}` : ''}`);
      if (it) it.status = 'queued';
      await runOne(qItem).catch(() => {});
    }
    void savedQueue;
  }
  const stopped = await svc.stopRequested(AI_TEST_STOP_FILE);
  const doneItems = state.items.filter((x) => x.status === 'done');
  state.tested = doneItems.length;
  state.available = doneItems.filter((x) => x.available).length;
  state.failed = doneItems.filter((x) => !x.available).length;
  state.running = false;
  state.done = true;
  if (stopped) { state.stopped = true; state.stalled = true; }
  state.summary = `تست تمام شد: ${state.tested} مدل — ${state.available} در دسترس، ${state.failed} ناموفق`;
  state.last_summary = state.summary;
  await writeProgress(svc.store, AI_TEST_STATE_FILE, state);
  // auto-select master + persist daily state
  try {
    const sel = await aiAutoSelectMasterAndFallbacks(svc.store, {});
    const daily = await readProgress(svc.store, AI_DAILY_STATE_FILE);
    const base = {
      last_started_at: int(state.started_at), last_completed_at: nowSec(),
      last_rank_at: nowSec(), next_due_at: 0, run_epoch: runEpoch,
      pending_daily: false, last_reason: opts.dailyAuto ? 'daily_auto' : 'manual',
      master: sel.ok ? sel.master : (daily.master ?? null),
      fallbacks: sel.ok ? sel.fallbacks : (daily.fallbacks ?? []),
      tested_total: state.tested,
      proper_count: sel.ok ? 1 : 0,
      available_count: state.available,
      history: Array.isArray(daily.history) ? daily.history : [],
    };
    base.history.push({ at: nowSec(), tested: state.tested, available: state.available, failed: state.failed, master: base.master });
    if (base.history.length > 50) base.history = base.history.slice(-50);
    await svc.store.writeJson(AI_DAILY_STATE_FILE, base).catch(() => {});
  } catch { /* ignore */ }
  return state;
}
async function aiTestOne(svc, body, q, fields) {
  const pid = getParam(q, fields, 'provider_id', 'provider');
  const mid = getParam(q, fields, 'model_id', 'model');
  const providers = await aiProvidersLoad(svc.store);
  const p0 = providers[pid];
  if (!p0) return { ok: false, error: 'ارائه‌دهنده یافت نشد' };
  const mRow = aiFindModelRow(p0, mid);
  if (!mRow) return { ok: false, error: 'مدل یافت نشد' };
  let kid = getParam(q, fields, 'key_id');
  let p = p0;
  if (kid) {
    const sl = aiTestKeySlot(p0, kid);
    if (!sl || !sl.key) return { ok: false, error: 'کلیدِ انتخاب‌شده نامعتبر است' };
    p = aiPinProviderKey(p0, kid);
  }
  const net = await resolveNet(svc, q, fields);
  const catData = await aiTestCategoryData(svc, getParam(q, fields, 'cat') || 'ادو پرفیوم');
  let catR = { ok: false, skipped: true, catOk: null, response: '', latencyMs: 0, status: 0, via: '', raw: '', aiText: '' };
  if (catData) catR = await aiRunTestCategory(svc, p, mid, catData, net);
  const msg = getParam(q, fields, 'msg') || 'سلام';
  const msgR = await aiRunTestMessage(svc, p, mid, msg, net);
  const judge = aiTestJudge(msgR, mid, pid);
  const effKid = kid || String(msgR.keyId || '');
  const item = { pid, mid, kid: effKid };
  const recorded = await aiTestRecordResult(svc, item, msgR, catR, judge, nowSec());
  const provAfter = (await aiProvidersLoad(svc.store))[pid];
  const mAfter = aiFindModelRow(provAfter, mid);
  const keySlot = effKid ? aiTestKeySlot(p0, effKid) : null;
  return {
    ok: !!judge.ok, model: mid, provider: pid,
    available: !!mAfter?.available,
    keyId: effKid,
    keySuffix: keySlot ? keySlot.suffix : '',
    rateLimited: !!mAfter?.rateLimited,
    latencyMs: int(msgR.latencyMs), code: int(judge.code),
    error: String(judge.error || ''),
    response: sliceChars(String(judge.response || ''), 0, 200),
    catResponse: catR && !catR.skipped ? String(catR.response || '') : '',
    kind: String(judge.kind || ''), note: String(judge.note || ''),
    billing: String(judge.billing || ''),
    keysExhausted: !!msgR.keysExhausted,
    keyRotated: int(msgR.keyRotated),
    keyPreview: String(msgR.keyPreview || (keySlot ? aiKeyPreview(keySlot.key) : '')),
    payloadRepair: String(msgR.payloadRepair || ''),
    recorded: !!recorded,
  };
}
async function aiTestOneCat(svc, q, fields) {
  const pid = getParam(q, fields, 'provider_id', 'provider');
  const mid = getParam(q, fields, 'model_id', 'model');
  const providers = await aiProvidersLoad(svc.store);
  const p0 = providers[pid];
  if (!p0) return { ok: false, error: 'ارائه‌دهنده یافت نشد' };
  if (!aiFindModelRow(p0, mid)) return { ok: false, error: 'مدل یافت نشد' };
  const catData = await aiTestCategoryData(svc, getParam(q, fields, 'cat') || 'ادو پرفیوم');
  if (!catData) return { ok: false, error: 'برای تستِ دسته، توکنِ باسلام و دسته‌ها لازم است' };
  let kid = getParam(q, fields, 'key_id');
  let p = p0;
  if (kid) {
    const sl = aiTestKeySlot(p0, kid);
    if (sl?.key) p = aiPinProviderKey(p0, kid);
  }
  const net = await resolveNet(svc, q, fields);
  const catR = await aiRunTestCategory(svc, p, mid, catData, net);
  const effKid = kid || String(catR.keyId || '');
  // update only cat* fields + cat stats
  await svc.store.withLock(AI_PROVIDERS_FILE, async () => {
    const prov = await aiProvidersLoad(svc.store);
    const pp = prov[pid]; if (!pp) return;
    const idx = pp.models.findIndex((m) => String(m.id) === mid);
    if (idx < 0) return;
    const m = { ...pp.models[idx] };
    const td = isObj(m.testDetails) ? { ...m.testDetails } : {};
    td.catResponse = String(catR.response || '');
    td.catRaw = String(catR.raw || '');
    td.catStatus = int(catR.status);
    td.catVia = String(catR.via || '');
    td.catAiText = String(catR.aiText || '');
    td.catLatencyMs = int(catR.latencyMs);
    td.catTestedAt = new Date().toISOString();
    td.catOk = catR.catOk === true;
    m.testDetails = td;
    if (isObj(m.testStats)) {
      const st = { ...m.testStats };
      st.cat_runs = int(st.cat_runs) + 1;
      st.cat_ok_runs = int(st.cat_ok_runs) + (catR.catOk === true ? 1 : 0);
      st.last_cat_ok = catR.catOk === true;
      st.last_proper = aiModelIsProperInLatestTest(m, false);
      m.testStats = st;
    }
    if (effKid) {
      // available unchanged in cat-only test (PHP semantics)
    }
    pp.models[idx] = m;
    prov[pid] = pp;
    await aiProvidersSave(svc.store, prov);
  });
  return {
    ok: !!catR.ok, model: mid, provider: pid,
    catResponse: String(catR.response || ''),
    categoryId: int(catR.categoryId),
    latencyMs: int(catR.latencyMs), code: int(catR.status),
    error: String(catR.error || ''),
    keyId: effKid,
  };
}
async function aiDailyStatus(svc) {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const cfgRaw = isObj(cn.ai_daily) ? cn.ai_daily : {};
  const cfg = {
    auto: cfgRaw.auto !== undefined ? !!cfgRaw.auto : true,
    interval_hours: clampInt(cfgRaw.interval_hours ?? 24, 1, 720, 24),
    per_provider: clampInt(cfgRaw.per_provider ?? 50, 1, 500, 50),
    concurrency: clampInt(cfgRaw.concurrency ?? 4, 1, 16, 4),
    delay_ms: clampInt(cfgRaw.delay_ms ?? 120, 0, 60000, 120),
    nonchat: !!cfgRaw.nonchat,
  };
  let daily = await readProgress(svc.store, AI_DAILY_STATE_FILE);
  if (!Object.keys(daily).length) {
    daily = {
      last_started_at: 0, last_completed_at: 0, last_rank_at: 0, next_due_at: 0,
      run_epoch: 0, pending_daily: false, last_reason: '', master: null,
      fallbacks: [], tested_total: 0, proper_count: 0, available_count: 0, history: [],
    };
  }
  // bootstrap auto-select when cfg.auto && no auto_master && eligible exists
  const votes = await aiVotesLoad(svc.store);
  if (cfg.auto && !votes.auto_master) {
    const providers = await aiProvidersLoad(svc.store);
    const ev = aiEvaluateAndRankModels(providers, votes);
    if (ev.eligible.length) {
      await aiAutoSelectMasterAndFallbacks(svc.store, {}).catch(() => {});
    }
  }
  const votes2 = await aiVotesLoad(svc.store);
  if (cfg.auto && int(daily.next_due_at) <= 0 && int(daily.last_completed_at) > 0) {
    daily.next_due_at = int(daily.last_completed_at) + cfg.interval_hours * 3600;
  }
  const testState = await readProgress(svc.store, AI_TEST_STATE_FILE);
  return {
    ok: true, config: cfg, state: daily,
    master: votes2.auto_master || daily.master || '',
    fallbacks: votes2.fallbacks || [],
    running: !!testState.running,
  };
}
async function s4CronMaybeRunDailyAiTest(svc) {
  const now = nowSec();
  if (svc._dailyLastCheck && now - svc._dailyLastCheck < 60) return;
  svc._dailyLastCheck = now;
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const cfgRaw = isObj(cn.ai_daily) ? cn.ai_daily : {};
  if (cfgRaw.auto === false) return;
  const intervalH = clampInt(cfgRaw.interval_hours ?? 24, 1, 720, 24);
  const daily = await readProgress(svc.store, AI_DAILY_STATE_FILE);
  const testState = await readProgress(svc.store, AI_TEST_STATE_FILE);
  if (testState.running) return;
  if (svc.running.has('ai_test')) return;
  const lastCompleted = int(daily.last_completed_at);
  const hasTestedOk = (() => {
    // cheap check via daily.available_count or test state
    return int(daily.available_count) > 0 || int(testState.available) > 0;
  })();
  const due = lastCompleted <= 0 ? hasTestedOk : (now >= lastCompleted + intervalH * 3600);
  if (!due && lastCompleted > 0) return;
  if (!due && !hasTestedOk) return;
  if (int(daily.last_started_at) > 0 && now - int(daily.last_started_at) < 300) return;
  const runEpoch = now;
  daily.last_started_at = now;
  daily.run_epoch = runEpoch;
  daily.pending_daily = true;
  daily.last_reason = 'daily_auto';
  await svc.store.writeJson(AI_DAILY_STATE_FILE, daily).catch(() => {});
  const started = await startBackground(svc, 'ai_test', () => aiRunTestBackground(svc, {
    per: clampInt(cfgRaw.per_provider ?? 50, 1, 500, 50),
    conc: clampInt(cfgRaw.concurrency ?? 4, 1, 16, 4),
    delay: clampInt(cfgRaw.delay_ms ?? 120, 0, 60000, 120),
    nonchat: !!cfgRaw.nonchat,
    dailyAuto: true, runEpoch,
    q: new URLSearchParams(), fields: {},
  }));
  void started;
}

// ------------------------------------------------------------ content generation runner

export async function aiSearchProductWeb(svc, title) {
  const specs = [];
  let variationsHint = '';
  const q = encodeURIComponent(String(title || '').slice(0, 80));
  try {
    const r = await (svc.fetchImpl || fetch)(`https://api.digikala.com/v1/search/?q=${q}&page=1`, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    });
    if (r && r.ok) {
      const j = await r.json().catch(() => null);
      const products = j?.data?.products || [];
      for (const prod of products.slice(0, 3)) {
        const t = String(prod?.title_fa || prod?.title_en || '').trim();
        if (t) specs.push(`عنوان مرجع: ${t}`);
        const price = int(prod?.status === 1 ? (prod?.advertised_price?.final_price ?? prod?.price?.final_price ?? 0) : 0);
        if (price > 0) specs.push(`قیمت مرجع: ${price}`);
        const colors = Array.isArray(prod?.colors) ? prod.colors.map((c) => String(c?.title || '')).filter(Boolean) : [];
        if (colors.length) variationsHint = `رنگ‌ها: ${colors.join('، ')}`;
      }
    }
  } catch { /* web search is best-effort */ }
  return { specs, variations_hint: variationsHint };
}
async function aiMapToBslCategory(svc, name, title, cats) {
  const list = Array.isArray(cats) ? cats : [];
  const leaves = bslCatLeaves(list);
  const pool = leaves.length ? leaves : list;
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const targetName = norm(name);
  if (targetName) {
    for (const c of pool) {
      if (norm(c.title ?? c.name) === targetName) return int(c.id);
    }
    // token similarity >= 55%
    const nameWords = targetName.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
    let bestId = 0; let bestScore = 0;
    for (const c of pool) {
      const words = norm(c.title ?? c.name).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
      if (!words.length || !nameWords.length) continue;
      const hit = nameWords.filter((w) => words.includes(w)).length;
      const score = hit / Math.max(nameWords.length, words.length);
      if (score > bestScore && score >= 0.55) { bestScore = score; bestId = int(c.id); }
    }
    if (bestId > 0) return bestId;
  }
  const auto = autoMatchBslCategory(title || name, list);
  if (auto > 0) return auto;
  // AI picker chain (<=4 tries)
  try {
    const chain = await aiMasterFallbackChain(svc.store, true).catch(() => []);
    const cfg = await aiActiveConfig(svc.store).catch(() => null);
    const tries = [...chain.map((c) => ({ provider: c.provider_obj, model: c.model }))];
    if (cfg?.provider && cfg?.model) tries.unshift({ provider: cfg.provider, model: cfg.model });
    const listText = aiCatListBuild(pool, [], 24000, title || name);
    const cp = await catPromptLoad(svc.store).catch(() => ({ mode: 'append', text: '' }));
    let n = 0;
    for (const t of tries) {
      if (n >= 4) break;
      n++;
      const payload = aiCatPayload(title || name, listText, [], '', null, cp);
      payload.max_tokens = aiReasoningBudgetFn(20, aiIsReasoningModel(aiFindModelRow(t.provider, t.model), t.model));
      const r = await aiProviderCall(svc.ctx, t.provider, t.model, payload);
      if (int(r.code) !== 200) continue;
      const parsed = aiCatParse(r, title || name, list, t.model, int(r.latencyMs));
      if (parsed.ok && parsed.category_id > 0) return parsed.category_id;
    }
  } catch { /* ignore */ }
  return 0;
}
async function aiGenerateProductDescriptionAndCategory(svc, product, cn) {
  const title = String(product.title ?? product.name ?? '');
  const cfg = aiContentAutoCfg(cn);
  let webSpecs = [];
  let variationsHint = '';
  if (cfg.web_search) {
    const web = await aiSearchProductWeb(svc, title).catch(() => ({ specs: [], variations_hint: '' }));
    webSpecs = web.specs || [];
    variationsHint = web.variations_hint || '';
  }
  const system = 'تو نویسندهٔ توضیحات محصول فارسی هستی. فقط JSON برگردان: '
    + '{"category":"نام دستهٔ باسلام","short_description":"توضیح کوتاه حداکثر ۲۵۰ حرف","description_html":"توضیح کامل HTML امن","variations":[{"name":"گروه","values":["مقدار کوتاه"]}]}';
  const userPrompt = `عنوان محصول: ${title}\n`
    + (webSpecs.length ? `مشخصات وب:\n${webSpecs.join('\n')}\n` : '')
    + (variationsHint ? `راهنمای تنوع: ${variationsHint}\n` : '')
    + 'دستهٔ دقیق باسلام، توضیح کوتاه فارسی، توضیح کامل HTML (فقط تگ‌های امن p/br/ul/li/strong) و تنوع‌های کوتاه (هر مقدار حداکثر ۴ کلمه) را در JSON بده.';
  const payload = {
    messages: [{ role: 'system', content: system }, { role: 'user', content: userPrompt }],
    temperature: 0.4, max_tokens: 1200,
  };
  // order: master chain first, then active config
  const seen = new Set();
  const order = [];
  const chain = await aiMasterFallbackChain(svc.store, true).catch(() => []);
  for (const c of chain) {
    const k = `${c.provider}::${c.model}`;
    if (seen.has(k)) continue;
    seen.add(k);
    order.push({ provider: c.provider_obj, model: c.model, via: 'master' });
    if (order.length >= 4) break;
  }
  const active = await aiActiveConfig(svc.store).catch(() => null);
  if (active?.provider && active?.model) {
    const k = `${active.provider.id}::${active.model}`;
    if (!seen.has(k)) order.push({ provider: active.provider, model: active.model, via: 'active' });
  }
  for (const t of order) {
    try {
      const r = await aiProviderCall(svc.ctx, t.provider, t.model, payload);
      if (!r.ok) continue;
      const text = aiExtractAnswer(r.body);
      const parsed = aiParseContentJson(text);
      if (parsed && (parsed.description_html || parsed.short_description || parsed.category)) {
        return { content: parsed, model: t.model, via: t.via };
      }
    } catch { /* try next */ }
  }
  return { content: aiGenerateFallbackContent(title), model: '', via: 'fallback' };
}
async function aiFillProductContent(svc, product, content, cats, modelName) {
  if (!isObj(product) || !isObj(content)) return false;
  const shortRaw = String(content.short_description ?? content.short_desc ?? content.brief ?? '');
  if (shortRaw.trim() !== '') {
    const brief = sliceChars(shortRaw.trim(), 0, 250);
    product.shortDesc = brief;
    product.short_desc = brief;
    product.brief = brief;
  }
  const longRaw = String(content.longDesc ?? content.long_desc ?? content.description_html ?? content.description ?? '');
  if (longRaw.trim() !== '') {
    const clean = aiSanitizeDescriptionHtml(longRaw);
    if (clean) {
      product.longDesc = clean;
      product.long_desc = clean;
      product.description = clean;
    }
  }
  let changed = !!(shortRaw.trim() || longRaw.trim());
  if (aiApplyVariationsToProduct(product, content.variations)) changed = true;
  else if (!aiProductHasVariations(product)) product.ai_var_fail_at = nowSec();
  const catName = String(content.category ?? content.category_name ?? '');
  const cfgOn = true;
  let catId = 0;
  if (cfgOn && (catName || product.title)) {
    catId = await aiMapToBslCategory(svc, catName, String(product.title ?? ''), cats);
  }
  if (catId > 0) {
    product.bsl_category_id = catId;
    product.category_id = catId;
    const row = (cats || []).find((c) => int(c.id) === catId);
    if (row) product.category_name = String(row.title ?? row.name ?? '');
    delete product.ai_cat_fail_at;
  } else if (int(product.category_id ?? product.bsl_category_id) <= 0) {
    product.ai_cat_fail_at = nowSec();
  }
  product.ai_content_at = nowSec();
  if (modelName) product.ai_content_model = modelName;
  return changed;
}
async function aicontentRun(svc, opts = {}) {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const cfg = aiContentAutoCfg(cn);
  const limit = clampInt(opts.limit ?? cfg.per_run ?? 8, 1, 80, 8);
  await svc.clearStop(AICONTENT_STOP_FILE);
  const profiles = await allProfiles(svc);
  const { items: catItems, leaves } = await loadBslLeaves(svc, cn).catch(() => ({ items: [], leaves: [] }));
  const cats = catItems.length ? catItems : leaves;
  const progress = {
    running: true, done: false, started_at: nowSec(), ts: nowSec(),
    limit, filled: 0, failed: 0, skipped: 0, total: 0, current: 0,
    log: [`🚀 توضیح‌ساز هوشمند — سقف هر اجرا: ${limit}`],
  };
  await writeProgress(svc.store, AICONTENT_PROGRESS_FILE, progress);
  const detailItems = [];
  let filled = 0;
  outer: for (const [pkey, profile] of Object.entries(profiles)) {
    if (await svc.stopRequested(AICONTENT_STOP_FILE)) break;
    if (!isObj(profile)) continue;
    const products = profileOrderedProducts(profile);
    for (const prod of products) {
      if (await svc.stopRequested(AICONTENT_STOP_FILE)) break outer;
      if (filled >= limit) break outer;
      progress.total++;
      if (cfg.only_missing && !aiProductNeedsContent(prod)) { progress.skipped++; continue; }
      progress.current = progress.total;
      const title = String(prod.title ?? '');
      try {
        const gen = await aiGenerateProductDescriptionAndCategory(svc, prod, cn);
        const ok = await aiFillProductContent(svc, prod, gen.content, cats, gen.model);
        if (ok) {
          filled++;
          progress.filled = filled;
          detailItems.push({ profile_key: pkey, title: sliceChars(title, 0, 120), ok: true, model: gen.model, via: gen.via, category: int(prod.category_id || prod.bsl_category_id) || '', at: nowSec() });
          progressLogAppend(progress, [`✅ «${sliceChars(title, 0, 60)}» پر شد (${gen.model || gen.via})`]);
        } else {
          progress.failed++;
          detailItems.push({ profile_key: pkey, title: sliceChars(title, 0, 120), ok: false, error: 'خروجی خالی', at: nowSec() });
        }
      } catch (e) {
        progress.failed++;
        detailItems.push({ profile_key: pkey, title: sliceChars(title, 0, 120), ok: false, error: String(e?.message || e).slice(0, 200), at: nowSec() });
        progressLogAppend(progress, [`❌ «${sliceChars(title, 0, 60)}»: ${String(e?.message || e).slice(0, 120)}`]);
      }
      await writeProgress(svc.store, AICONTENT_PROGRESS_FILE, progress).catch(() => {});
    }
  }
  // persist profiles (products are objects referenced in profile; save all)
  try { await svc.store.saveProfilesGuarded(profiles); } catch { /* ignore */ }
  await svc.store.writeJson(AICONTENT_ITEMS_FILE, detailItems).catch(() => {});
  const stopped = await svc.stopRequested(AICONTENT_STOP_FILE);
  progress.running = false; progress.done = true; progress.stopped = stopped;
  progress.stale = stopped;
  progress.result_ok = true;
  progress.filled = filled;
  progressLogAppend(progress, [stopped ? '⏸ متوقف شد' : `✅ پایان — ${filled} محصول پر شد`]);
  await writeProgress(svc.store, AICONTENT_PROGRESS_FILE, progress);
  const result = { ok: true, filled, failed: progress.failed, skipped: progress.skipped, total: progress.total, stopped, items: detailItems.slice(0, 200) };
  await svc.store.writeJson(AICONTENT_RESULT_FILE, result).catch(() => {});
  return result;
}

// ------------------------------------------------------------ auto-reply runner

async function arAiReplyText(svc, text, ctx = {}) {
  const customerText = String(ctx.customer_text ?? text ?? '').trim();
  const prod = isObj(ctx.product) ? ctx.product : {};
  const prodTitle = String(prod.title ?? '').trim();
  const prodPrice = int(prod.price);
  const prodUrl = String(prod.url ?? '').trim();
  const quoteText = String(ctx.quote?.text ?? '').trim();
  if (customerText === '' && prodTitle === '') return { ok: false, text: '', error: 'پیام خالی' };
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const cfg = arCfg(cn);
  const system = (cfg.ai_system_mode === 'custom' && cfg.ai_system_text)
    ? cfg.ai_system_text : AI_AR_DEFAULT_SYSTEM;
  const parts = [];
  if (prodTitle) parts.push(`محصول: ${prodTitle}${prodPrice > 0 ? ` — قیمت: ${prodPrice}` : ''}${prodUrl ? ` — لینک: ${prodUrl}` : ''}`);
  if (quoteText) parts.push(`پیام نقل‌شده: ${sliceChars(quoteText, 0, 220)}`);
  parts.push(`مشتری: ${customerText}`);
  parts.push('یک پاسخ کوتاه و مؤدبانهٔ فارسی بنویس (حداکثر ۲-۳ جمله):');
  const payload = {
    messages: [{ role: 'system', content: system }, { role: 'user', content: parts.join('\n') }],
    temperature: 0.5, max_tokens: 160, timeoutSec: 30,
  };
  let r = await aiActiveChat(svc.ctx, payload, null).catch((e) => ({ ok: false, error: String(e?.message || e), body: null }));
  if (!r.ok) {
    // free fallback backup (Bonsai etc.) is already inside aiActiveChat chain fallback
    return { ok: false, text: '', error: String(r.error || 'خطای مدل') };
  }
  const answer = aiExtractAnswer(r.body).trim();
  if (!answer) return { ok: false, text: '', error: 'پاسخ خالی از مدل' };
  return { ok: true, text: sliceChars(answer, 0, 500), error: '' };
}
const AR_MEDIA_SKIP = new Set(['picture', 'image', 'photo', 'video', 'clip', 'gif', 'animation', 'sticker',
  'voice', 'audio', 'sound', 'product_voice', 'file', 'document', 'location', 'order', 'order_process',
  'agreement', 'voice_call_phone']);
async function autoReplyRunForShop(svc, cn, shop, opts = {}) {
  const cfg = arCfg(cn);
  const dry = !!opts.dry;
  const budget = Math.max(0, int(opts.remaining ?? cfg.max_per_run));
  const summary = {
    vendor_id: int(shop.vendor_id), shop_name: String(shop.shop_name ?? ''),
    checked: 0, replied: 0, skipped: 0, errors: [], note: '',
  };
  if (cfg.only_offhours && !arIsOffHours(cfg)) {
    summary.note = 'خارج از ساعات کاری نیست — در حالت «فقط خارج از ساعات کاری» رد شد';
    return { summary, used: 0 };
  }
  const tk = String(shop.token ?? '');
  const vid = int(shop.vendor_id);
  let rawChats = [];
  try {
    const r = await bslReqRead(cn, tk, `chats?limit=${cfg.scan_limit}&order_by=updated_at`, { timeoutSec: 20 });
    const data = Array.isArray(r.body?.data) ? r.body.data : (Array.isArray(r.body) ? r.body : []);
    rawChats = data;
  } catch { rawChats = []; }
  let chats = rawChats.map((c) => bslNormalizeChat(c, shop));
  if (!chats.length) {
    const listed = await bslChatsList(cn, { limit: cfg.scan_limit, filter: 'all' }).catch(() => null);
    if (listed?.rows) chats = listed.rows.filter((x) => int(x.vendor_id) === vid || int(x.shop) === vid);
  }
  const rules = await arLoadRules(svc.store);
  const state = await arLoadState(svc.store);
  // reset daily on new day
  if (state.day !== digestTodayKey()) { state.day = digestTodayKey(); state.daily = {}; }
  let used = 0;
  for (const chat of chats) {
    summary.checked++;
    if (used >= budget) { summary.skipped++; continue; }
    const chatId = int(chat.chat_id);
    if (chatId <= 0) { summary.skipped++; continue; }
    if (int(chat.unseen) <= 0) { summary.skipped++; continue; }
    const rawText = String(chat.text_raw ?? '').trim();
    const fullText = String(chat.text ?? '').trim();
    // media-only / empty last message skip (product chip with no text)
    if (rawText === '' && String(chat.product?.title ?? '') !== '') { summary.skipped++; continue; }
    // grace by updated_at
    const updatedTs = chat.updated_at ? Math.floor(new Date(String(chat.updated_at)).getTime() / 1000) || 0 : 0;
    if (cfg.grace_min > 0 && updatedTs > 0 && nowSec() - updatedTs < cfg.grace_min * 60) { summary.skipped++; continue; }
    const stateKey = vid > 0 ? `c${vid}:${chatId}` : `c${chatId}`;
    const prev = state.chats?.[stateKey];
    if (prev && cfg.per_chat_min > 0 && int(prev.at) > 0 && nowSec() - int(prev.at) < cfg.per_chat_min * 60) {
      summary.skipped++; continue;
    }
    // last-message identity dedup when available via messages fetch (best effort, cheap: only when prev exists)
    const customerText = rawText || fullText.replace(/^🛍\s*[^|]+\|\s*/, '').trim();
    if (customerText === '' || customerText === '—') { summary.skipped++; continue; }
    const product = isObj(chat.product) ? chat.product : {};
    const prodTitle = String(product.title ?? '');
    // rule / AI selection
    let rule = arPickRuleWithProduct(rules, customerText, prodTitle);
    if (rule && int(rule.daily_max) > 0 && arDailyCount(state, String(rule.id)) >= int(rule.daily_max)) rule = null;
    let reply = ''; let usedRuleId = '';
    const getAi = async () => {
      const res = await arAiReplyText(svc, customerText, { product, customer_text: customerText });
      return res.ok ? res.text : '';
    };
    if (cfg.reply_order === 'rules_only') {
      if (rule) { reply = arRenderRuleReply(rule, { product_title: prodTitle, product_url: product.url, product_price: product.price }); usedRuleId = String(rule.id); }
    } else if (cfg.reply_order === 'ai_only') {
      reply = await getAi();
    } else if (cfg.reply_order === 'ai_first') {
      reply = await getAi();
      if (!reply && rule) { reply = arRenderRuleReply(rule, { product_title: prodTitle, product_url: product.url, product_price: product.price }); usedRuleId = String(rule.id); }
    } else { // rules_first
      if (rule) { reply = arRenderRuleReply(rule, { product_title: prodTitle, product_url: product.url, product_price: product.price }); usedRuleId = String(rule.id); }
      else if (cfg.fallback === 'ai') reply = await getAi();
      else if (cfg.fallback === 'premade' && cfg.fallback_text) reply = cfg.fallback_text;
    }
    if (!reply) { summary.skipped++; continue; }
    if (cfg.sign && !reply.includes(cfg.sign)) reply = `${reply}\n${cfg.sign}`;
    if (dry) {
      summary.replied++;
      used++;
      await arLogAdd(svc.store, { dir: 'out', chat_id: chatId, vendor_id: vid, text: sliceChars(reply, 0, 160), dry: true, rule: usedRuleId || 'ai' });
      continue;
    }
    const sent = await bslSendChatMessage(cn, tk, chatId, reply).catch((e) => ({ ok: false, error: String(e?.message || e) }));
    if (!sent?.ok) {
      summary.errors.push(`چت ${chatId}: ${bslErrText(sent) || sent?.error || 'ارسال ناموفق'}`);
      continue;
    }
    summary.replied++;
    used++;
    if (!state.chats) state.chats = {};
    state.chats[stateKey] = { at: nowSec(), msg_id: chatId, rule: usedRuleId || 'ai', vendor_id: vid };
    if (usedRuleId) arDailyBump(state, usedRuleId);
    await arLogAdd(svc.store, { dir: 'out', chat_id: chatId, vendor_id: vid, text: sliceChars(reply, 0, 160), rule: usedRuleId || 'ai' }).catch(() => {});
    await sleep(400);
  }
  await arSaveState(svc.store, state).catch(() => {});
  return { summary, used };
}
async function autoReplyRun(svc, opts = {}) {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const cfg = arCfg(cn);
  let shops = bslAllShops(cn);
  if (cfg.shop_selection_set && cfg.shop_ids.length) {
    shops = shops.filter((s) => cfg.shop_ids.includes(int(s.vendor_id)));
  }
  if (Array.isArray(opts.shopIds) && opts.shopIds.length) {
    shops = shops.filter((s) => opts.shopIds.includes(int(s.vendor_id)));
  }
  let remaining = cfg.max_per_run;
  const shopSummaries = [];
  for (const shop of shops) {
    const { summary, used } = await autoReplyRunForShop(svc, cn, shop, { dry: !!opts.dry, remaining });
    remaining = Math.max(0, remaining - used);
    shopSummaries.push(summary);
  }
  const totalReplied = shopSummaries.reduce((a, s) => a + s.replied, 0);
  return { ok: true, dry: !!opts.dry, replied: totalReplied, shops: shopSummaries };
}
function arMsg(result) {
  const lines = ['💬 پاسخ خودکار به پیام‌های مشتریان'];
  for (const s of result.shops || []) {
    lines.push(`• ${s.shop_name || s.vendor_id}: بررسی ${s.checked}، پاسخ ${s.replied}، رد ${s.skipped}`);
    for (const e of (s.errors || []).slice(0, 5)) lines.push(`  ⚠️ ${e}`);
    if (s.note) lines.push(`  ℹ️ ${s.note}`);
  }
  lines.push(result.dry ? '🧪 حالت آزمایشی — چیزی ارسال نشد' : '📤 ارسال شد');
  return lines.join('\n');
}

// ------------------------------------------------------------ digest

async function digestData(svc, cn, hours) {
  const profiles = await allProfiles(svc);
  let products = 0; let missingPhoto = 0;
  for (const profile of Object.values(profiles)) {
    if (!isObj(profile)) continue;
    const rows = profileOrderedProducts(profile);
    products += rows.length;
    for (const p of rows) {
      const imgs = p.images || p.image || p.photo || '';
      const has = Array.isArray(imgs) ? imgs.length : String(imgs).trim() !== '';
      if (!has) missingPhoto++;
    }
  }
  let pendingAiCats = 0;
  try {
    const pending = await bslAiCatPendingLoad(svc.store, null, true);
    pendingAiCats = pending.length;
  } catch { pendingAiCats = 0; }
  const votes = await aiVotesLoad(svc.store).catch(() => null);
  const data = {
    hours,
    profiles: Object.keys(profiles).length,
    products,
    missing_photo: missingPhoto,
    pending_ai_cats: pendingAiCats,
    ai_master: votes?.auto_master || votes?.master || '',
    new_orders: null,
    unseen_chats: null,
    notes: [],
  };
  if (pendingAiCats > 0) data.notes.push(`📂 ${pendingAiCats} دستهٔ در انتظارِ اصلاح با AI`);
  if (missingPhoto > 0) data.notes.push(`🖼 ${missingPhoto} محصول بدون عکس`);
  return data;
}
async function digestHandler(svc, q, fields) {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const selected = cn.bsl_notify_selected ?? cn.notify_selected ?? null;
  void selected;
  const hoursRaw = getParam(q, fields, 'hours');
  const hours = hoursRaw !== '' ? clampInt(hoursRaw, 1, 168, 24) : clampInt(cn.digest_hours ?? 24, 1, 168, 24);
  const data = await digestData(svc, cn, hours);
  const state = await digestStateLoad(svc.store);
  const enabled = !!(cn.digest_enabled ?? cn.bsl_notify_digest ?? true);
  const hour = clampInt(cn.digest_hour ?? 23, 0, 23, 23);
  const message = digestMsg(data);
  const out = { ok: true, data, message, state, enabled, hour, hours, version: LEGACY_VERSION };
  const wantSend = truthy(getParam(q, fields, 'send'));
  if (wantSend) {
    const why = notifPrereq(cn);
    if (why) {
      out.ok = false; out.error = why; out.delivery = null;
      return out;
    }
    let delivery = null;
    if (svc.notifier?.notifSend) delivery = await svc.notifier.notifSend(cn, message, 'digest').catch((e) => ({ ok: false, error: String(e?.message || e) }));
    out.delivery = delivery;
    const st = { last_date: digestTodayKey(), last_at: nowSec(), last_delivery: delivery };
    await digestStateSave(svc.store, st);
    out.state = st;
  }
  return out;
}

// ------------------------------------------------------------ dedup runner

async function dedupFetchWoo(w, stopCheck = null) {
  const rows = []; let complete = false; let partial = false;
  const url = String(w?.store_url ?? '').trim().replace(/\/+$/, '');
  if (url === '' || !w?.consumer_key || !w?.consumer_secret) return { rows, complete, partial: true, reason: 'config' };
  const fields = '&_fields=id,name,regular_price,stock_quantity,status,date_created_gmt,date_created';
  for (let page = 1; page <= 2000; page++) {
    if (stopCheck && await stopCheck()) return { rows, complete: false, partial: true, reason: 'stopped' };
    const r = await wooReq(url, w.consumer_key, w.consumer_secret, 'GET',
      `products?per_page=100&status=any&page=${page}${fields}`, null, 35);
    if (!r.ok || !Array.isArray(r.body)) return { rows, complete: false, partial: true, reason: 'http', code: int(r.code) };
    if (!r.body.length) { complete = true; break; }
    for (const pr of r.body) {
      if (!isObj(pr)) continue;
      rows.push({
        id: int(pr.id), title: String(pr.name ?? ''),
        price: int(String(pr.regular_price ?? '0').replace(/\D/g, '')),
        stock: int(pr.stock_quantity),
        status: String(pr.status ?? ''), wstatus: String(pr.status ?? ''),
        date_created: String(pr.date_created_gmt ?? pr.date_created ?? ''),
        _target: 'woo',
      });
    }
    if (r.body.length < 100) { complete = true; break; }
  }
  return { rows, complete, partial: !complete };
}
async function dedupFetchBsl(cn, shop, stopCheck = null) {
  const rows = []; let complete = false;
  const tk = String(shop.token ?? ''); const vid = int(shop.vendor_id);
  if (!tk || vid <= 0) return { rows, complete: false, partial: true, reason: 'config' };
  for (let page = 1; page <= 2000; page++) {
    if (stopCheck && await stopCheck()) return { rows, complete: false, partial: true, reason: 'stopped' };
    let pageRows = null; let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await bslReqRead(cn, tk, `vendors/${vid}/products?page=${page}&per_page=100`, { timeoutSec: 20 });
      if (r.ok && Array.isArray(r.body?.data)) { pageRows = r.body.data; lastErr = null; break; }
      lastErr = r;
      if (attempt < 2) await sleep(Math.min(15000, 2000 * (attempt + 1) * 1000));
    }
    if (pageRows === null) return { rows, complete: false, partial: true, reason: 'http', code: int(lastErr?.code) };
    if (!pageRows.length) { complete = true; break; }
    for (const pr of pageRows) {
      if (!isObj(pr)) continue;
      const rev = isObj(pr.revision?.data) ? pr.revision.data : (isObj(pr.revision) ? pr.revision : {});
      const status = isObj(pr.status) ? int(pr.status.value) : int(pr.status);
      rows.push({
        id: int(pr.id), title: String(pr.title ?? pr.name ?? rev.title ?? ''),
        price: Math.round(int(rev.primary_price ?? pr.primary_price) / 10),
        stock: int(rev.stock ?? pr.stock),
        status, wstatus: String(pr.status ?? status),
        date_created: String(pr.date_created ?? rev.date_created ?? ''),
        vendor_id: vid, _target: 'bsl',
      });
    }
    if (pageRows.length < 100) { complete = true; break; }
  }
  return { rows, complete, partial: !complete };
}
function dedupResultRow(r) {
  return {
    id: int(r.id), name: String(r.title ?? ''), title: String(r.title ?? ''),
    price: int(r.price), stock: int(r.stock),
    status: r.status, wstatus: String(r.wstatus ?? r.status ?? ''),
    vendor_id: int(r.vendor_id), ts: dedupTs(r), date_created: String(r.date_created ?? ''),
  };
}
async function dedupRun(svc, cn, target, cfg, mode, cp = null) {
  const started = nowSec();
  const patterns = dedupPatterns(cfg);
  const progress = {
    running: true, done: false, target, mode, started_at: int(cp?.started_at) || started,
    total: 0, groups: 0, dups: 0, deleted: int(cp?.deleted), failed: int(cp?.failed),
    processed: int(cp?.done), phase: cp ? 'resume' : 'start', keep: cfg.keep,
    log: cp ? ['↻ ادامه از چک‌پوینت'] : [`🚀 شروع — ${target === 'woo' ? 'ووکامرس' : 'باسلام'} · ${mode === 'delete' ? 'حذفِ واقعی' : 'فقط گزارش'} · نگه‌داری: ${dedupKeepLabel(cfg.keep)}`],
    checkpoint: cp || { started_at: started, deleted: 0, failed: 0, done: 0, done_ids: [] },
  };
  if (!Array.isArray(progress.checkpoint.done_ids)) progress.checkpoint.done_ids = [];
  const stopCheck = () => svc.stopRequested(DEDUP_STOP_FILE);
  await writeProgress(svc.store, DEDUP_PROGRESS_FILE, progress);
  let fetched; let shopsInfo = [];
  if (target === 'woo') {
    const w = cn.woocommerce || {};
    fetched = await dedupFetchWoo(w, stopCheck);
  } else {
    let shops = bslAllShops(cn);
    if (!cfg.all_vendors) {
      const def = shops.find((s) => s.is_default) || shops[0];
      shops = def ? [def] : [];
    }
    const allRows = [];
    let completeAll = true;
    for (const shop of shops) {
      if (await stopCheck()) break;
      progressLogAppend(progress, [`🔍 دریافت غرفهٔ ${shop.shop_name || shop.vendor_id}…`]);
      const one = await dedupFetchBsl(cn, shop, stopCheck);
      shopsInfo.push({ vendor_id: int(shop.vendor_id), count: one.rows.length, complete: one.complete });
      if (!one.complete) completeAll = false;
      allRows.push(...one.rows);
      progress.checkpoint = { ...progress.checkpoint, deleted: progress.deleted, failed: progress.failed, done: progress.processed };
      await writeProgress(svc.store, DEDUP_PROGRESS_FILE, progress).catch(() => {});
    }
    fetched = { rows: allRows, complete: completeAll, partial: !completeAll };
  }
  const stoppedEarly = await stopCheck();
  progress.total = fetched.rows.length;
  progress.processed = fetched.rows.length;
  let effectiveMode = mode;
  let partial = !fetched.complete;
  let partialMsg = '';
  if (partial && mode === 'delete') {
    effectiveMode = 'scan';
    partialMsg = 'دریافت ناقص بود — حذف انجام نشد و فقط گزارش گرفته شد';
    progressLogAppend(progress, [`⚠️ ${partialMsg}`]);
  }
  if (stoppedEarly) partial = true;
  // grouping
  const groupsMap = new Map();
  for (const row of fetched.rows) {
    const vid = target === 'bsl' ? int(row.vendor_id) : 0;
    const key = dedupGroup(row.title, vid, cfg, patterns);
    if (key === '') continue;
    if (!groupsMap.has(key)) groupsMap.set(key, []);
    groupsMap.get(key).push({ ...row, _vid: vid });
  }
  const dupGroups = [...groupsMap.entries()].filter(([, rows]) => rows.length > 1)
    .sort((a, b) => b[1].length - a[1].length);
  progress.groups = dupGroups.length;
  progress.dups = dupGroups.reduce((a, [, rows]) => a + rows.length - 1, 0);
  progressLogAppend(progress, [`🔎 ${fetched.rows.length} محصول بررسی شد — ${dupGroups.length} گروهِ تکراری (${progress.dups} نسخهٔ اضافی)`]);
  await writeProgress(svc.store, DEDUP_PROGRESS_FILE, progress);
  let deleted = int(cp?.deleted); let failed = int(cp?.failed);
  const doneSet = new Set((progress.checkpoint.done_ids || []).map((x) => `${int(x)}`));
  const resultGroups = [];
  const capped = dupGroups.slice(0, 1200);
  for (const [key, rows] of capped) {
    if (await stopCheck()) break;
    const keeper = dedupPickKeeper(rows, cfg);
    const drops = rows.filter((r) => r !== keeper);
    const entry = {
      key, norm: key.includes('\u0000') ? key.split('\u0000')[0] : key,
      keeper: keeper ? int(keeper.id) : 0,
      rows: rows.map(dedupResultRow),
      drop: drops.map((r) => int(r.id)),
    };
    resultGroups.push(entry);
    if (effectiveMode === 'delete') {
      for (const row of drops) {
        const dropKey = `${int(row.id)}`;
        if (doneSet.has(dropKey)) continue;
        if (await stopCheck()) break;
        let ok = false; let code = 0;
        for (let attempt = 0; attempt < 3; attempt++) {
          let r;
          if (target === 'woo') r = await wooDeleteProduct(cn.woocommerce || {}, int(row.id), true);
          else r = await bslArchiveSmart(cn, String((bslAllShops(cn).find((s) => int(s.vendor_id) === int(row.vendor_id)) || {}).token || ''), int(row.vendor_id), int(row.id));
          ok = !!r?.ok; code = int(r?.code);
          if (ok) break;
          if ([400, 401, 403, 404].includes(code)) break;
          if (attempt < 2) await sleep(Math.min(15000, 2000 * (attempt + 1) * 1000));
        }
        if (ok) deleted++; else failed++;
        doneSet.add(dropKey);
        progress.deleted = deleted; progress.failed = failed;
        progress.checkpoint = { ...progress.checkpoint, deleted, failed, done: progress.processed, done_ids: [...doneSet].map((x) => int(x)) };
        await writeProgress(svc.store, DEDUP_PROGRESS_FILE, progress).catch(() => {});
      }
    }
  }
  const stopped = await stopCheck();
  const took = Math.max(0, nowSec() - started);
  const repPartial = partial || stopped || resultGroups.length < dupGroups.length;
  const rep = {
    ok: true, target, mode: effectiveMode, requested_mode: mode,
    groups: dupGroups.length, duplicates: progress.dups, dups: progress.dups,
    deleted, failed, total: fetched.rows.length, partial: repPartial,
    partial_msg: partialMsg || (stopped ? 'متوقف شد' : ''),
    stopped, took, shops: shopsInfo,
    groups_list: resultGroups, results: resultGroups,
  };
  await svc.store.writeJson(DEDUP_RESULT_FILE, rep).catch(() => {});
  progress.running = false; progress.done = true; progress.stopped = stopped;
  progress.stale = repPartial; progress.result_ok = true;
  progress.deleted = deleted; progress.failed = failed; progress.groups = dupGroups.length; progress.dups = progress.dups;
  progress.partial = repPartial; progress.partial_msg = rep.partial_msg;
  progress.checkpoint = repPartial ? progress.checkpoint : null;
  progressLogAppend(progress, [stopped ? '⏸ توقف/برداشت ناقص؛ checkpoint حفظ شد'
    : effectiveMode === 'delete' ? `🏁 پایان در ${took} ثانیه — ${deleted} حذف شد${failed ? `، ناموفق: ${failed}` : ''}`
      : `🏁 پایان در ${took} ثانیه — گزارش آماده است: ${progress.dups} نسخهٔ اضافی`]);
  await writeProgress(svc.store, DEDUP_PROGRESS_FILE, progress);
  return rep;
}
async function dedupDeleteIds(svc, cn, target, ids) {
  let deleted = 0; let failed = 0; const results = [];
  const shops = bslAllShops(cn);
  for (const id of ids) {
    let r;
    if (target === 'woo') r = await wooDeleteProduct(cn.woocommerce || {}, id, true);
    else {
      // vendor unknown for manual ids: try each shop's archive (first ok wins)
      r = { ok: false, code: 0 };
      for (const shop of shops) {
        const rr = await bslArchiveSmart(cn, String(shop.token), int(shop.vendor_id), id);
        if (rr?.ok) { r = rr; break; }
        r = rr;
      }
    }
    if (r?.ok) deleted++; else failed++;
    results.push({ id, ok: !!r?.ok, code: int(r?.code), error: bslErrText(r) || String(r?.error || '') });
  }
  return { ok: failed === 0, deleted, failed, results };
}

// ------------------------------------------------------------ catfix runner

function catfixRowTitle(row) {
  const rev = isObj(row?.revision?.data) ? row.revision.data : (isObj(row?.revision) ? row.revision : {});
  return String(row?.title ?? row?.name ?? rev.title ?? '');
}
function catfixRowMeta(row) {
  const rev = isObj(row?.revision?.data) ? row.revision.data : (isObj(row?.revision) ? row.revision : {});
  const meta = isObj(row?.metadata) ? row.metadata : (isObj(rev.metadata) ? rev.metadata : {});
  return { rev, meta };
}
function catfixRejectText(row) {
  const { meta } = catfixRowMeta(row);
  const parts = [];
  const desc = String(meta.description ?? '').trim();
  if (desc.length > 5) parts.push(desc);
  const reasons = row?.rejection_reasons ?? meta.rejection_reasons ?? [];
  if (Array.isArray(reasons)) for (const r of reasons) { const s = String(r?.title ?? r?.text ?? r ?? '').trim(); if (s.length > 5) parts.push(s); }
  else if (typeof reasons === 'string' && reasons.trim().length > 5) parts.push(reasons.trim());
  return parts.join('\n');
}
function catfixCurrentCatId(row) {
  const { rev } = catfixRowMeta(row);
  const c = rev.category ?? row?.category ?? row?.category_id;
  if (isObj(c)) return int(c.id ?? c.value);
  return int(c ?? rev.category_id);
}
async function catfixFetchSlice(svc, cn, shop, { page = 1, perPage = 20, onlyId = 0 } = {}) {
  const tk = String(shop.token); const vid = int(shop.vendor_id);
  if (onlyId > 0) {
    let r = await bslReqRead(cn, tk, `products/${onlyId}`, { timeoutSec: 20 });
    if (r.ok && isObj(r.body?.data ? r.body.data : r.body)) {
      const row = r.body.data || r.body;
      return { rows: [row], complete: true };
    }
    r = await bslReqRead(cn, tk, `vendors/${vid}/products/${onlyId}`, { timeoutSec: 20 });
    if (r.ok) return { rows: [r.body?.data || r.body].filter(Boolean), complete: true };
    return { rows: [], complete: false };
  }
  const r = await bslReqRead(cn, tk, `vendors/${vid}/products?page=${page}&per_page=${perPage}&statuses=3567`, { timeoutSec: 20 });
  if (!r.ok || !Array.isArray(r.body?.data)) return { rows: [], complete: false };
  return { rows: r.body.data, complete: r.body.data.length < perPage };
}
async function catAskAi(svc, title, leaves, triedIds, net = null) {
  const cp = await catPromptLoad(svc.store).catch(() => ({ mode: 'append', text: '' }));
  const tried = (triedIds || []).map((id) => ({ id }));
  const listText = aiCatListBuild(leaves, [], 24000, title);
  const payload = aiCatPayload(title, listText, tried, '', null, cp);
  const chain = await aiMasterFallbackChain(svc.store, true).catch(() => []);
  const cfg = await aiActiveConfig(svc.store).catch(() => null);
  const tries = [];
  const seen = new Set();
  const pushTry = (provider, model, via) => {
    if (!provider || !model) return;
    const k = `${provider.id}::${model}`;
    if (seen.has(k)) return;
    seen.add(k);
    tries.push({ provider, model, via });
  };
  if (chain[0]) pushTry(chain[0].provider_obj, chain[0].model, 'master');
  if (cfg?.provider) pushTry(cfg.provider, cfg.model, 'active');
  for (const c of chain.slice(1)) pushTry(c.provider_obj, c.model, 'fallback');
  const askedKeys = [];
  for (const t of tries) {
    if (tries.length > 8) break;
    askedKeys.push(`${t.provider.id}::${t.model}`);
    const p2 = { ...payload, max_tokens: aiReasoningBudgetFn(20, aiIsReasoningModel(aiFindModelRow(t.provider, t.model), t.model)) };
    const r = await aiProviderCall(svc.ctx, t.provider, t.model, p2, net);
    if (int(r.code) !== 200) {
      if (int(r.code) === 401 && !['openrouter', 'opencode'].includes(String(t.provider.id))) {
        // dead-401 provider skip: continue to next candidate anyway
      }
      continue;
    }
    const text = aiExtractAnswer(r.body);
    const picked = findLeafCategory(aiPickCatIdFromText(text), leaves);
    if (picked > 0 && !(triedIds || []).includes(picked)) {
      return { catId: picked, model: t.model, providerId: String(t.provider.id), via: t.via, asked: askedKeys, text };
    }
  }
  return { catId: 0, model: '', providerId: '', via: '', asked: askedKeys, text: '' };
}
function aiPickCatIdFromText(text) {
  const t = String(text ?? '').trim();
  const m = /\b(\d{1,7})\b/.exec(t);
  return m ? int(m[1]) : 0;
}
async function catfixRun(svc, opts = {}, cp = null) {
  const started = nowSec();
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const mode = ['ai_text', 'master', 'quorum', 'fallback', 'learned'].includes(String(opts.mode ?? 'ai_text')) ? String(opts.mode) : 'ai_text';
  const quorum = clampInt(opts.quorum ?? 2, 1, 10, 2);
  const onlyId = int(opts.productId ?? opts.product_id);
  const useLearn = opts.useLearn !== false;
  const limit = Math.max(0, int(opts.limit));
  const net = await resolveNet(svc, new URLSearchParams(), {});
  await svc.clearStop(CATFIX_STOP_FILE);
  let shops = bslAllShops(cn);
  if (int(opts.vendorId ?? opts.vendor_id) > 0) {
    shops = shops.filter((s) => int(s.vendor_id) === int(opts.vendorId ?? opts.vendor_id));
  } else if (!opts.allVendors && shops.length > 1) {
    const def = shops.find((s) => s.is_default) || shops[0];
    shops = def ? [def] : shops;
  }
  const progress = {
    running: true, done: false, mode, started_at: int(cp?.started_at) || started,
    total: 0, current: 0, fixed: 0, failed: 0, no_ai: 0, no_cat: 0,
    skip_same: 0, skip_tried: 0, asked: 0, cache_hits: 0, learned_hits: 0, prof_hits: 0,
    product_id: onlyId, quorum, all_vendors: !!opts.allVendors, use_learn: useLearn,
    vendor_id: int(opts.vendorId ?? opts.vendor_id),
    log: [`🚀 اصلاح دسته‌بندی — حالت: ${mode}`],
    checkpoint: cp || { started_at: started, vendor_idx: 0, scan_page: 1, done_ids: [] },
  };
  if (!Array.isArray(progress.checkpoint.done_ids)) progress.checkpoint.done_ids = [];
  const doneSet = new Set(progress.checkpoint.done_ids.map(String));
  await writeProgress(svc.store, CATFIX_PROGRESS_FILE, progress);
  const learn = await catLearnLoad(svc.store).catch(() => ({}));
  const profiles = await allProfiles(svc);
  const perShop = [];
  for (let shopIdx = 0; shopIdx < shops.length; shopIdx++) {
    const shop = shops[shopIdx];
    if (await svc.stopRequested(CATFIX_STOP_FILE)) break;
    progress.vendor_id = int(shop.vendor_id);
    progress.checkpoint = { ...progress.checkpoint, vendor_idx: shopIdx };
    const { items: catItems, leaves } = await loadBslLeaves(svc, cn, shop);
    if (!leaves.length && !catItems.length) {
      progressLogAppend(progress, [`⚠️ غرفهٔ ${shop.shop_name || shop.vendor_id}: فهرست دسته‌ها در دسترس نیست`]);
      perShop.push({ vendor_id: int(shop.vendor_id), ok: false, error: 'no_categories' });
      continue;
    }
    const catsAll = catItems.length ? catItems : leaves;
    // fetch slice(s)
    let fetchRows = [];
    let remoteDone = false;
    if (onlyId > 0) {
      const one = await catfixFetchSlice(svc, cn, shop, { onlyId });
      fetchRows = one.rows;
      remoteDone = true;
    } else if (limit > 0 && limit <= 100) {
      const perPage = Math.min(100, Math.max(50, limit));
      for (let page = 1; page <= 40; page++) {
        if (await svc.stopRequested(CATFIX_STOP_FILE)) break;
        const slice = await catfixFetchSlice(svc, cn, shop, { page, perPage });
        fetchRows.push(...slice.rows);
        if (slice.complete || fetchRows.length >= limit) break;
        await sleep(150);
      }
      if (limit > 0) fetchRows = fetchRows.slice(0, limit);
      remoteDone = true;
    } else {
      const perPage = limit > 100 ? 30 : 20;
      let page = Math.max(1, int(progress.checkpoint.scan_page || 1));
      const slice = await catfixFetchSlice(svc, cn, shop, { page, perPage });
      fetchRows = slice.rows;
      remoteDone = slice.complete;
      progress.checkpoint.scan_page = slice.complete ? page : page + 1;
      if (!fetchRows.length && page > 1) {
        const first = await catfixFetchSlice(svc, cn, shop, { page: 1, perPage });
        fetchRows = first.rows;
        remoteDone = first.complete;
      }
    }
    // pending AI-create items appended (<=20) when remote done/incomplete
    let pendingItems = [];
    try {
      const pend = await bslAiCatPendingLoad(svc.store, int(shop.vendor_id), true);
      pendingItems = pend.slice(0, 20);
    } catch { pendingItems = []; }
    const worklist = [
      ...fetchRows.map((row) => ({ kind: 'remote', row })),
      ...pendingItems.map((it) => ({ kind: 'pending', item: it })),
    ];
    progress.total += worklist.length;
    for (const work of worklist) {
      if (await svc.stopRequested(CATFIX_STOP_FILE)) break;
      progress.current++;
      const isPending = work.kind === 'pending';
      const row = work.row || null;
      const pendItem = work.item || null;
      const pid = isPending ? 0 : int(row?.id);
      const title = isPending ? String(pendItem.title ?? '') : catfixRowTitle(row);
      const dedupKey = isPending ? `p:${pendItem.queue_id}` : `r:${pid}`;
      if (doneSet.has(dedupKey)) continue;
      const currentCat = isPending ? 0 : catfixCurrentCatId(row);
      const triedRow = !isPending ? (await catTriedLoad(svc.store).catch(() => ({})))[String(pid)] : null;
      const triedIds = catTriedIds(triedRow);
      const leafSet = new Set(leaves.map((c) => int(c.id)));
      let chosen = 0; let source = '';
      let askedKeys = [];
      let reviewerText = '';
      if (!isPending) reviewerText = catfixRejectText(row);
      // 1) learned
      if (useLearn || mode === 'learned') {
        const learnedId = catLearnLookup(learn, title);
        if (learnedId > 0 && leafSet.has(learnedId) && !triedIds.includes(learnedId) && learnedId !== currentCat) {
          chosen = learnedId; source = 'learned';
          progress.learned_hits++;
          if (!(useLearn && mode !== 'learned')) {
            // learned-only mode or explicit learn-first already satisfied; otherwise continue to AI only if mode learned
            if (mode !== 'learned' && !useLearn) chosen = 0;
          }
          if (mode === 'learned' && !useLearn) { /* still allow learned in learned mode */ chosen = learnedId; }
          if (chosen && useLearn) { /* use immediately */ }
          else if (chosen && mode === 'learned') { /* use */ }
          else if (chosen && !useLearn && mode !== 'learned') chosen = 0;
        }
      }
      // reviewer-note extract (non-pending) precedes AI in master/quorum/fallback; in ai_text it is primary
      if (!chosen && reviewerText) {
        const ex = extractAiCategoryFromTextEx(reviewerText, catsAll);
        if (ex > 0 && leafSet.has(ex) && !triedIds.includes(ex) && ex !== currentCat) {
          chosen = ex; source = 'reviewer_text';
        }
      }
      if (!chosen && mode === 'ai_text') {
        const am = autoMatchBslCategory(title, catsAll);
        if (am > 0 && leafSet.has(am) && !triedIds.includes(am) && am !== currentCat) {
          chosen = am; source = 'automatch';
        }
      }
      if (!chosen && (mode === 'master' || mode === 'quorum' || mode === 'fallback')) {
        progress.asked++;
        if (mode === 'quorum') {
          // majority vote among candidates
          const chain = await aiMasterFallbackChain(svc.store, true).catch(() => []);
          const cfg2 = await aiActiveConfig(svc.store).catch(() => null);
          const tries = [];
          const seenK = new Set();
          const pushT = (provider, model) => {
            if (!provider || !model) return;
            const k = `${provider.id}::${model}`;
            if (seenK.has(k)) return;
            seenK.add(k); tries.push({ provider, model });
          };
          if (cfg2?.provider) pushT(cfg2.provider, cfg2.model);
          for (const c of chain) pushT(c.provider_obj, c.model);
          const votes = new Map();
          const cp2 = await catPromptLoad(svc.store).catch(() => ({ mode: 'append', text: '' }));
          const listText = aiCatListBuild(leaves, [], 24000, title);
          for (const t of tries.slice(0, 6)) {
            askedKeys.push(`${t.provider.id}::${t.model}`);
            const payload = aiCatPayload(title, listText, triedIds.map((id) => ({ id })), '', null, cp2);
            payload.max_tokens = aiReasoningBudgetFn(20, aiIsReasoningModel(aiFindModelRow(t.provider, t.model), t.model));
            const r = await aiProviderCall(svc.ctx, t.provider, t.model, payload, net);
            if (int(r.code) !== 200) continue;
            const picked = findLeafCategory(aiPickCatIdFromText(aiExtractAnswer(r.body)), leaves);
            if (picked > 0 && !triedIds.includes(picked)) votes.set(picked, (votes.get(picked) || 0) + 1);
          }
          let bestVote = 0; let bestCount = 0;
          for (const [cid, cnt] of votes) if (cnt > bestCount || (cnt === bestCount && cid < bestVote)) { bestCount = cnt; bestVote = cid; }
          if (bestVote > 0 && bestCount >= quorum) { chosen = bestVote; source = 'quorum'; }
          else if (bestVote > 0 && mode === 'fallback') { chosen = bestVote; source = 'plurality'; }
        } else {
          const wallStart = Date.now();
          const res = await catAskAi(svc, title, leaves, triedIds, net);
          askedKeys = res.asked || [];
          if (res.catId > 0 && Date.now() - wallStart <= 42000) { chosen = res.catId; source = mode === 'master' ? 'master' : 'fallback'; }
        }
        if (!chosen) {
          const am = autoMatchBslCategory(title, catsAll);
          if (am > 0 && leafSet.has(am) && !triedIds.includes(am) && am !== currentCat) { chosen = am; source = 'automatch'; }
        }
      }
      if (!chosen) {
        if (currentCat > 0 && triedIds.length && triedIds.includes(currentCat)) progress.skip_tried++;
        else if (mode === 'ai_text' && !reviewerText) progress.no_ai++;
        else progress.no_cat++;
        doneSet.add(dedupKey);
        progress.checkpoint.done_ids = [...doneSet];
        await writeProgress(svc.store, CATFIX_PROGRESS_FILE, progress).catch(() => {});
        continue;
      }
      if (chosen === currentCat) {
        progress.skip_same++;
        doneSet.add(dedupKey);
        progress.checkpoint.done_ids = [...doneSet];
        await writeProgress(svc.store, CATFIX_PROGRESS_FILE, progress).catch(() => {});
        continue;
      }
      if (triedIds.includes(chosen)) {
        progress.skip_tried++;
        doneSet.add(dedupKey);
        progress.checkpoint.done_ids = [...doneSet];
        await writeProgress(svc.store, CATFIX_PROGRESS_FILE, progress).catch(() => {});
        continue;
      }
      const catRow = catsAll.find((c) => int(c.id) === chosen);
      const catName = String(catRow?.title ?? catRow?.name ?? '');
      let applied = false; let remoteId = pid; let applyError = '';
      if (isPending) {
        const item = { ...(pendItem.product || pendItem), title: pendItem.title || title, category_id: chosen, bsl_category_id: chosen };
        if (item.price === undefined && pendItem.price !== undefined) item.price = pendItem.price;
        const profile = pendItem.profile_key ? profiles[pendItem.profile_key] : null;
        const up = await bslUpsertToShop(svc.store, cn, shop, item, {
          profile: profile || undefined,
          profile_key: pendItem.profile_key || '',
          basalam_cfg: cn.basalam || {},
          round: 0,
          stock: int(shop.stock) || 10,
          prep_days: int(shop.preparation_days) || 3,
          weight: int(shop.weight) || 500,
          package_weight: int(shop.package_weight) || 0,
          category_id: chosen,
          ai_cat_direct: true,
          find_deep_scan: false,
          forced_price_toman: int(pendItem.price) || undefined,
        }).catch((e) => ({ ok: false, error: String(e?.message || e) }));
        applied = !!up?.ok;
        applyError = up?.ok ? '' : (bslErrText(up) || String(up?.error || 'ثبت ناموفق')).slice(0, 240);
        remoteId = int(up?.body?.id ?? up?.id ?? pid);
        if (applied) {
          await bslAiCatPendingMutate(svc.store, (q) => {
            const it = q.items?.[String(pendItem.queue_id)];
            if (it) {
              it.status = 'fixed';
              it.fixed_cat_id = chosen;
              it.fixed_cat_name = catName;
              it.remote_id = remoteId;
              it.updated_at = nowSec();
            }
            return true;
          }).catch(() => {});
        }
      } else {
        const edits = await bslEditProduct(cn, String(shop.token), int(shop.vendor_id), pid, { category_id: chosen });
        applied = !!edits?.ok;
        applyError = applied ? '' : (bslErrText(edits) || String(edits?.error || 'PATCH ناموفق')).slice(0, 240);
      }
      if (applied) {
        progress.fixed++;
        const archived = pid > 0 && dedupStatusRank(catfixRowMeta(row || {}).rev?.status ?? row?.status, 'bsl') <= 25;
        if (!archived) {
          await catLearnRecord(svc.store, title, chosen, catName).catch(() => {});
          const learn2 = await catLearnLoad(svc.store).catch(() => null);
          if (learn2) Object.assign(learn, learn2);
        }
        if (askedKeys.length >= 2 && chosen > 0) {
          const winnerKey = askedKeys[0];
          await aiVoteRecord(svc.store, 'category', title, winnerKey, askedKeys).catch(() => {});
        }
        progressLogAppend(progress, [`✅ «${sliceChars(title, 0, 50)}» ← ${catName} (#${chosen}) [${source}]`]);
      } else {
        progress.failed++;
        await catTriedRecord(svc.store, String(pid), chosen, catName, 'catfix').catch(() => {});
        progressLogAppend(progress, [`❌ «${sliceChars(title, 0, 50)}»: ${applyError}`]);
      }
      doneSet.add(dedupKey);
      progress.checkpoint.done_ids = [...doneSet];
      await writeProgress(svc.store, CATFIX_PROGRESS_FILE, progress).catch(() => {});
    }
    perShop.push({ vendor_id: int(shop.vendor_id), ok: true });
  }
  const stopped = await svc.stopRequested(CATFIX_STOP_FILE);
  progress.running = false; progress.done = true; progress.stopped = stopped;
  progress.stale = stopped;
  progress.result_ok = true;
  progress.checkpoint = stopped ? progress.checkpoint : null;
  progressLogAppend(progress, [stopped ? '⏸ متوقف شد' : `✅ پایان — اصلاح‌شده: ${progress.fixed}، ناموفق: ${progress.failed}`]);
  await writeProgress(svc.store, CATFIX_PROGRESS_FILE, progress);
  const rep = {
    ok: true, mode, stopped,
    fixed: progress.fixed, failed: progress.failed, no_ai: progress.no_ai, no_cat: progress.no_cat,
    skip_same: progress.skip_same, skip_tried: progress.skip_tried, asked: progress.asked,
    cache_hits: progress.cache_hits, learned_hits: progress.learned_hits, prof_hits: progress.prof_hits,
    total: progress.total, took: Math.max(0, nowSec() - started), shops: perShop,
  };
  await svc.store.writeJson(CATFIX_RESULT_FILE, rep).catch(() => {});
  return rep;
}

// ------------------------------------------------------------ agent runner

export function agentToolSpecs() {
  return [
    { type: 'function', function: { name: 'list_products', description: 'فهرست محصولات یک منبع (ووکامرس/باسلام/شبیه‌سازی)', parameters: { type: 'object', properties: { source: { type: 'string', enum: ['woo', 'bsl', 'sim'] }, query: { type: 'string' }, limit: { type: 'number' } }, required: ['source'] } } },
    { type: 'function', function: { name: 'search_snappshop', description: 'جست‌وجوی محصول در اسنپ‌شاپ و یافتن نزدیک‌ترین قیمت', parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } } },
    { type: 'function', function: { name: 'update_product', description: 'به‌روزرسانی قیمت/موجودی یک محصول', parameters: { type: 'object', properties: { target: { type: 'string', enum: ['woo', 'bsl', 'sim'] }, id: { type: 'number' }, price: { type: 'number' }, stock: { type: 'number' }, reason: { type: 'string' } }, required: ['target', 'id'] } } },
    { type: 'function', function: { name: 'finish', description: 'پایان کار با خلاصه', parameters: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] } } },
  ];
}
export function agentSimData() {
  return {
    woo: [
      { id: 501, title: 'گوشی موبایل سامسونگ گلکسی A54', price: 18500000, stock: 5 },
      { id: 502, title: 'هدفون بی‌سیم بلوتوثی', price: 850000, stock: 20 },
      { id: 503, title: 'ساعت هوشمند اپل واچ SE', price: 11200000, stock: 3 },
      { id: 504, title: 'قابلمه استیل ۵ نفره', price: 2400000, stock: 0 },
    ],
    bsl: [
      { id: 9101, title: 'گوشی موبایل سامسونگ گلکسی A54 حافظه ۲۵۶', price: 18900000, stock: 4 },
      { id: 9102, title: 'عطر ادکلن مردانه ۱۰۰ میل', price: 1450000, stock: 12 },
      { id: 9103, title: 'کفش ورزشی رانینگ نایک', price: 3200000, stock: 7 },
    ],
    snapp: [
      { title: 'گوشی موبایل سامسونگ گلکسی A54', price: 17900000, url: 'https://snappshop.ir/product/101', availability: 'instock' },
      { title: 'هدفون بی‌سیم بلوتوثی انکر', price: 790000, url: 'https://snappshop.ir/product/102', availability: 'instock' },
      { title: 'ساعت هوشمند اپل واچ SE', price: 10800000, url: 'https://snappshop.ir/product/103', availability: 'instock' },
    ],
  };
}
export function agentTitleScore(query, title) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const qWords = norm(query).split(' ').filter((w) => [...w].length > 1);
  const tWords = new Set(norm(title).split(' ').filter((w) => [...w].length > 1));
  if (!qWords.length) return 0;
  const hit = qWords.filter((w) => tWords.has(w)).length;
  return hit / Math.max(1, Math.min(qWords.length, tWords.size || qWords.length));
}
async function agentToolListProducts(svc, cn, args) {
  const source = String(args.source || 'sim');
  const query = String(args.query || '');
  const limit = clampInt(args.limit ?? 20, 1, 100, 20);
  const filter = (rows) => {
    let list = rows;
    if (query) list = rows.filter((r) => agentTitleScore(query, r.title) > 0.2);
    return list.slice(0, limit);
  };
  if (source === 'sim') return { ok: true, source, rows: filter(agentSimData().woo), simulated: true };
  if (source === 'bsl') {
    const res = await matrixResultLoad(svc.store).catch(() => ({}));
    const rowsRaw = res.rows || res.data || [];
    const builtAt = int(res.generated_at ?? res.built_at ?? res.at);
    const fresh = builtAt > 0 && nowSec() - builtAt <= 6 * 3600;
    if (!Array.isArray(rowsRaw) || !rowsRaw.length) {
      return { ok: false, source, error: 'جدول مقایسه آماده نیست — اول جدول را بسازید', partial: true, simulated: false };
    }
    const rows = rowsRaw.map((r) => ({
      id: int(r.id ?? r.vendor_id), title: String(r.title ?? r.name ?? ''),
      price: int(r.price), stock: int(r.stock), vendor_id: int(r.vendor_id),
    })).filter((r) => r.title);
    return { ok: true, source, rows: filter(rows), fresh, simulated: false };
  }
  const w = cn.woocommerce || {};
  const fetched = await reconFetchWoo(w, {});
  const rows = (fetched.rows || []).map((r) => ({ id: int(r.id), title: String(r.title), price: int(r.price), stock: null, status: r.status }));
  return { ok: true, source, rows: filter(rows), partial: !!fetched.meta?.partial, simulated: false };
}
function agentSnappParse(html) {
  const out = []; const seen = new Set();
  const push = (title, price) => {
    const t = String(title || '').trim();
    if (!t || [...t].length < 3 || seen.has(t.toLowerCase())) return;
    seen.add(t.toLowerCase());
    out.push({ title: t, price: int(price), url: '', availability: 'instock' });
    if (out.length >= 20) return;
  };
  const text = String(html || '');
  const ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ldRe.exec(text)) !== null) {
    try {
      const j = JSON.parse(m[1]);
      const items = Array.isArray(j) ? j : [j];
      for (const item of items) {
        if (!isObj(item)) continue;
        const offers = item.offers;
        const price = isObj(offers) ? offers.price : (Array.isArray(offers) ? offers[0]?.price : item.price);
        push(item.name || item.title, price);
      }
    } catch { /* ignore */ }
  }
  if (!out.length) {
    const nd = /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(text);
    if (nd) {
      try {
        const j = JSON.parse(nd[1]);
        const walk = (v, depth) => {
          if (depth > 14 || out.length >= 20 || v === null || typeof v !== 'object') return;
          if (isObj(v) && (v.title || v.name) && (v.price !== undefined || v.finalPrice !== undefined)) {
            push(v.title || v.name, v.price ?? v.finalPrice);
          }
          if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
          else Object.values(v).forEach((x) => walk(x, depth + 1));
        };
        walk(j, 0);
      } catch { /* ignore */ }
    }
  }
  if (!out.length) {
    const re = /"title"\s*:\s*"([^"]{3,120})"[^}]{0,300}?"price"\s*:\s*"?(\d{4,})"?/g;
    while ((m = re.exec(text)) !== null && out.length < 20) push(m[1], m[2]);
  }
  return out.slice(0, 20);
}
async function agentToolSearchSnappshop(svc, args) {
  const title = String(args.title || '');
  if (title.toLowerCase().includes('sim') || args.sim) {
    const rows = agentSimData().snapp
      .map((r) => ({ ...r, score: agentTitleScore(title, r.title) }))
      .filter((r) => r.score >= 0.4).sort((a, b) => b.score - a.score).slice(0, 5);
    return { ok: true, rows, simulated: true };
  }
  try {
    const url = `https://snappshop.ir/search?query=${encodeURIComponent(title)}`;
    const fr = await fetchHtmlSmart(url, 25, await svc.store.loadConnections().catch(() => ({}))).catch(() => null);
    let html = '';
    if (fr && typeof fr === 'object') html = String(fr.html || '');
    if (!html && svc.fetchImpl) {
      const res = await svc.fetchImpl(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }).catch(() => null);
      if (res) html = await res.text().catch(() => '');
    }
    const parsed = agentSnappParse(html);
    const rows = parsed.map((r) => ({ ...r, score: agentTitleScore(title, r.title) }))
      .filter((r) => r.score >= 0.3).sort((a, b) => b.score - a.score).slice(0, 5);
    return { ok: true, rows, simulated: false };
  } catch (e) {
    return { ok: false, rows: [], error: String(e?.message || e) };
  }
}
async function agentToolUpdateProduct(svc, cn, args, mode) {
  const target = String(args.target || '');
  const id = int(args.id);
  const hasPrice = args.price !== undefined && args.price !== null && args.price !== '';
  const hasStock = args.stock !== undefined && args.stock !== null && args.stock !== '';
  const price = int(args.price);
  const stock = int(args.stock);
  if (id <= 0) return { ok: false, error: 'شناسه نامعتبر است' };
  if (hasPrice && price <= 0) return { ok: false, error: 'قیمت باید بزرگ‌تر از صفر باشد' };
  if (hasStock && stock < 0) return { ok: false, error: 'موجودی نباید منفی باشد' };
  if (target === 'sim' || mode === 'sim' || mode === 'dry') {
    return { ok: true, applied: false, simulated: true, target, id, price: hasPrice ? price : undefined, stock: hasStock ? stock : undefined };
  }
  if (mode !== 'live') return { ok: true, applied: false, simulated: true, target, id };
  if (target === 'bsl') {
    const shop = await defaultShop(cn);
    if (!shop) return { ok: false, error: 'غرفه تنظیم نیست' };
    const fields = {};
    if (hasPrice) fields.primary_price = price; // NOTE: PHP passes price as-is (no x10 here)
    if (hasStock) fields.stock = stock;
    const r = await bslEditProduct(cn, String(shop.token), int(shop.vendor_id), id, fields);
    return r.ok ? { ok: true, applied: true, target, id } : { ok: false, error: bslErrText(r) || `HTTP ${int(r.code)}` };
  }
  if (target === 'woo') {
    const w = cn.woocommerce || {};
    const fields = {};
    if (hasPrice) fields.regular_price = String(price);
    if (hasStock) { fields.manage_stock = true; fields.stock_quantity = stock; fields.stock_status = stock > 0 ? 'instock' : 'outofstock'; }
    const r = await wooEditProduct(w, id, fields);
    return r.ok ? { ok: true, applied: true, target, id } : { ok: false, error: String(r.error || `HTTP ${int(r.code)}`) };
  }
  return { ok: false, error: 'مقصد نامعتبر است' };
}
async function agentExecTool(svc, cn, name, args, mode) {
  if (name === 'list_products') return agentToolListProducts(svc, cn, args);
  if (name === 'search_snappshop') return agentToolSearchSnappshop(svc, args);
  if (name === 'update_product') return agentToolUpdateProduct(svc, cn, args, mode);
  return { ok: false, error: `ابزار ناشناخته: ${name}` };
}
export function agentParseTextCall(text) {
  const t = String(text ?? '').trim();
  const tryParse = (s) => {
    try {
      const j = JSON.parse(s);
      if (!isObj(j)) return null;
      const name = j.tool || j.name || j.function;
      if (!name || typeof name !== 'string') return null;
      let a = j.args ?? j.arguments ?? j.parameters ?? {};
      if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
      return { name, arguments: isObj(a) ? a : {} };
    } catch { return null; }
  };
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fenced) { const p = tryParse(fenced[1].trim()); if (p) return p; }
  const bare = tryParse(t);
  if (bare) return bare;
  const start = t.indexOf('{'); const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) { const p = tryParse(t.slice(start, end + 1)); if (p) return p; }
  return null;
}
function agentCallLabel(name, args) {
  if (name === 'list_products') return `list_products(${args?.source || ''}${args?.query ? ` «${args.query}»` : ''})`;
  if (name === 'search_snappshop') return `search_snappshop(«${args?.title || ''}»)`;
  if (name === 'update_product') return `update_product(${args?.target || ''} #${args?.id || ''})`;
  if (name === 'finish') return 'finish';
  return name;
}
function agentSystemPrompt(mode) {
  const modeLabel = mode === 'live' ? 'حالت زنده: تغییرها واقعاً اعمال می‌شوند.' : (mode === 'sim' ? 'حالت شبیه‌سازی: داده‌ها ساختگی‌اند و چیزی تغییر نمی‌کند.' : 'حالت آزمایشی (dry): تغییرها فقط شبیه‌سازی می‌شوند.');
  return 'تو ایجنتِ مدیریت محصولات یک فروشگاه هستی. فقط با فراخوانی ابزار کار کن.\n'
    + 'قواعد:\n'
    + '۱) اول با list_products فهرست را بگیر، بعد برای هر محصول search_snappshop بزن و قیمت را مقایسه کن.\n'
    + '۲) فقط وقتی اختلاف معنادار است update_product بزن و دلیل را بنویس.\n'
    + '۳) قیمت‌ها را همان‌طور که ابزارها برمی‌گردانند پاس بده.\n'
    + '۴) در پایان حتماً finish بزن و خلاصهٔ فارسی بده.\n'
    + `۵) ${modeLabel}\n`
    + 'پاسخ را فقط به شکل فراخوانی ابزار بده (JSON): {"tool":"نام ابزار","args":{...}}';
}
function agentConvoTrim(convo) {
  if (!Array.isArray(convo) || convo.length <= 2) return convo;
  const sys = convo[0];
  let total = 0;
  const kept = [];
  for (let i = convo.length - 1; i >= 1 && kept.length < 20; i--) {
    const m = convo[i];
    const len = [...String(m.content ?? '')].length + JSON.stringify(m.tool_calls || []).length;
    total += len;
    kept.unshift(m);
    if (total > 1400 && kept.length >= 4) break;
  }
  return [sys, ...kept];
}
async function agentRun(svc, opts = {}) {
  const mode = ['sim', 'dry', 'live'].includes(String(opts.mode ?? 'dry')) ? String(opts.mode) : 'dry';
  const task = String(opts.task || '');
  const cn = await svc.store.loadConnections().catch(() => ({}));
  await svc.clearStop(AGENT_STOP_FILE);
  const progress = {
    running: true, done: false, mode, task, started_at: nowSec(), ts: nowSec(),
    step: 0, calls: 0, changes: 0, log: [`🚀 ایجنت شروع شد — حالت: ${mode}`],
    checkpoint: null,
  };
  await writeProgress(svc.store, AGENT_PROGRESS_FILE, progress);
  let pin = null;
  if (String(opts.model || '').trim() !== '') pin = await autoResolveModel(svc.store, String(opts.model)).catch(() => null);
  const active = pin ? { provider: pin.provider, model: pin.model } : await aiActiveConfig(svc.store).catch(() => ({ provider: null, model: '' }));
  progress.model = String(active.model || '');
  progress.provider = String(active.provider?.name || '');
  if (!active.provider || !active.model) {
    progress.running = false; progress.done = true; progress.error = 'مدل فعالی تنظیم نشده است';
    progressLogAppend(progress, ['❌ مدل فعالی تنظیم نشده است']);
    await writeProgress(svc.store, AGENT_PROGRESS_FILE, progress);
    const rep = { ok: false, mode, task, summary: '', error: progress.error, stopped_by: 'config', calls: 0, tools_used: [], changes: 0, applied: false, simulated: mode !== 'live', native_tools: false, took: 0 };
    await svc.store.writeJson(AGENT_RESULT_FILE, rep).catch(() => {});
    return rep;
  }
  const started = Date.now();
  let convo = [
    { role: 'system', content: agentSystemPrompt(mode) },
    { role: 'user', content: task },
  ];
  if (isObj(opts._resumeCheckpoint?.convo) && Array.isArray(opts._resumeCheckpoint.convo)) {
    convo = opts._resumeCheckpoint.convo;
  }
  let calls = 0; let changes = 0; let appliedAny = false; let simulatedAny = mode !== 'live';
  const toolsUsed = [];
  let summary = ''; let stoppedBy = 'finish';
  let nativeTools = true;
  const specs = agentToolSpecs();
  for (let step = 1; step <= 24; step++) {
    if (await svc.stopRequested(AGENT_STOP_FILE)) { stoppedBy = 'user'; break; }
    progress.step = step;
    convo = agentConvoTrim(convo);
    const payload = {
      messages: convo, temperature: 0.1, max_tokens: 1200, timeoutSec: 120,
    };
    if (nativeTools) payload.tools = specs;
    let r = await aiProviderCall(svc.ctx, active.provider, active.model, payload, null);
    if (!r.ok && nativeTools) {
      nativeTools = false;
      const retryPayload = { ...payload };
      delete retryPayload.tools;
      r = await aiProviderCall(svc.ctx, active.provider, active.model, retryPayload, null);
    }
    if (!r.ok) {
      stoppedBy = 'error';
      summary = `خطای مدل: ${aiHttpErrorMessage(r) || r.error || `HTTP ${int(r.code)}`}`;
      progressLogAppend(progress, [`❌ ${summary}`]);
      break;
    }
    const toolCalls = aiExtractToolCalls(r.body);
    const text = aiExtractAnswer(r.body);
    progress.checkpoint = { convo: convo.map((m) => ({ ...m })), step, calls };
    await writeProgress(svc.store, AGENT_PROGRESS_FILE, progress).catch(() => {});
    const callsToRun = [];
    if (toolCalls.length) {
      for (const tc of toolCalls) callsToRun.push({ name: tc.name, arguments: tc.arguments || {}, id: tc.id });
      convo.push({
        role: 'assistant', content: text || null,
        tool_calls: callsToRun.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) } })),
      });
    } else {
      const parsed = agentParseTextCall(text);
      if (parsed) {
        callsToRun.push({ name: parsed.name, arguments: parsed.arguments, id: `call_${step}` });
        convo.push({ role: 'assistant', content: text });
      } else {
        summary = text || 'پاسخ نهایی مدل';
        stoppedBy = 'finish';
        break;
      }
    }
    let finished = false;
    for (const call of callsToRun) {
      if (calls >= 80) { stoppedBy = 'call_cap'; finished = true; break; }
      calls++;
      progress.calls = calls;
      progressLogAppend(progress, [`🔧 ${agentCallLabel(call.name, call.arguments)}`]);
      if (call.name === 'finish') {
        summary = String(call.arguments?.summary || text || 'تمام شد');
        stoppedBy = 'finish';
        finished = true;
        break;
      }
      if (!toolsUsed.includes(call.name)) toolsUsed.push(call.name);
      const result = await agentExecTool(svc, cn, call.name, call.arguments, mode).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      if (call.name === 'update_product' && result?.ok) {
        changes++;
        progress.changes = changes;
        if (result.applied) appliedAny = true;
        if (result.simulated) simulatedAny = true;
      }
      convo.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 4000) });
      progress.checkpoint = { convo: convo.map((m) => ({ ...m })), step, calls };
      await writeProgress(svc.store, AGENT_PROGRESS_FILE, progress).catch(() => {});
      if (await svc.stopRequested(AGENT_STOP_FILE)) { stoppedBy = 'user'; finished = true; break; }
    }
    if (finished) break;
    if (step === 24) stoppedBy = 'step_cap';
  }
  const took = Math.round((Date.now() - started) / 1000);
  progress.running = false; progress.done = true;
  progress.stopped = stoppedBy === 'user';
  progress.stale = stoppedBy === 'user' || stoppedBy === 'error';
  progress.result_ok = stoppedBy !== 'error';
  progress.checkpoint = progress.stale ? progress.checkpoint : null;
  progressLogAppend(progress, [stoppedBy === 'user' ? '⏸ توسط کاربر متوقف شد' : `✅ پایان (${stoppedBy}) — ${calls} فراخوانی ابزار، ${changes} تغییر`]);
  await writeProgress(svc.store, AGENT_PROGRESS_FILE, progress);
  const rep = {
    ok: stoppedBy !== 'error', mode, task, summary, stopped_by: stoppedBy,
    calls, tools_used: toolsUsed, changes, applied: appliedAny, simulated: simulatedAny,
    native_tools: nativeTools, took, model: String(active.model), provider: String(active.provider?.name || ''),
  };
  await svc.store.writeJson(AGENT_RESULT_FILE, rep).catch(() => {});
  return rep;
}

// ------------------------------------------------------------ selagent runner (simplified)

const SELAGENT_FIELDS = {
  list: ['container', 'title', 'price', 'link', 'image'],
  detail: ['price', 'shortDesc', 'longDesc', 'sku', 'category', 'tags', 'weight', 'stock', 'brand'],
};
function selagentNiceClasses(el) {
  return classTokens(el).filter((c) => {
    if (c.length < 2 || c.length > 40) return false;
    if (/^(css|sc|jsx|_)-?[0-9a-f]{5,}$/i.test(c)) return false;
    if (/^[a-z]{1,4}[-_]?[0-9a-f]{6,}$/i.test(c)) return false;
    return true;
  });
}
const SELAGENT_STABLE_ATTRS = ['data-testid', 'data-test', 'data-test-id', 'data-cy', 'data-qa', 'itemprop', 'data-role', 'data-field', 'data-name', 'role', 'name'];
export function selagentSelectorFor(el) {
  if (!el || el.kind !== 'element') return '';
  const tag = String(el.tag || 'div').toLowerCase();
  const id = String(getAttr(el, 'id') || '').trim();
  if (id && /^[A-Za-z][\w-]*$/.test(id) && !/^[0-9a-f]{8,}$/i.test(id)) return `#${id}`;
  for (const attr of SELAGENT_STABLE_ATTRS) {
    const v = String(getAttr(el, attr) || '').trim();
    if (v && !v.includes('"')) return `${tag}[${attr}="${v}"]`;
  }
  const nice = selagentNiceClasses(el);
  if (nice.length) return `${tag}.${nice[0]}`;
  return tag;
}
function selagentDescCount(el, pred) {
  let n = 0;
  for (const d of descendants(el)) if (pred(d)) n++;
  return n;
}
export function selagentDomMap(html, kind = 'list') {
  const root = parseHtml(String(html || ''));
  const getText = (el) => textContent(el).replace(/\s+/g, ' ').trim();
  if (kind === 'detail') {
    const candidates = [];
    const hist = new Map();
    for (const el of descendants(root)) {
      if (el.kind !== 'element') continue;
      const sel = selagentSelectorFor(el);
      if (!hist.has(sel)) hist.set(sel, { el, n: 0, len: 0 });
      const h = hist.get(sel);
      h.n++; h.len += getText(el).length;
      if (h.n <= 6) candidates.push({ selector: sel, count: h.n, sample: getText(el).slice(0, 80) });
    }
    const sorted = [...hist.entries()]
      .filter(([, h]) => h.n <= 6)
      .sort((a, b) => (b[1].len - a[1].len))
      .slice(0, 80)
      .map(([selector, h]) => ({ selector, count: h.n, len: h.len, sample: getText(h.el).slice(0, 80) }));
    const h1s = descendants(root).filter((e) => e.kind === 'element' && String(e.tag).toLowerCase() === 'h1')
      .map((e) => ({ selector: selagentSelectorFor(e), count: 1, len: getText(e).length, sample: getText(e).slice(0, 80) }));
    const marked = [];
    const seenMarked = new Set();
    for (const el of descendants(root)) {
      if (el.kind !== 'element') continue;
      const hasStable = SELAGENT_STABLE_ATTRS.some((a) => String(getAttr(el, a) || '').trim() !== '') || String(getAttr(el, 'id') || '').trim() !== '';
      if (!hasStable) continue;
      const sel = selagentSelectorFor(el);
      if (seenMarked.has(sel)) continue;
      seenMarked.add(sel);
      marked.push({ selector: sel, count: 1, sample: getText(el).slice(0, 80) });
      if (marked.length >= 45) break;
    }
    const map = { kind, candidates: sorted, h1: h1s, marked };
    map.serialized = JSON.stringify(map).slice(0, 12000);
    return map;
  }
  // list: repeat containers sorted by n + 2a + 2img
  const hist = new Map();
  for (const el of descendants(root)) {
    if (el.kind !== 'element') continue;
    const sel = selagentSelectorFor(el);
    if (!hist.has(sel)) hist.set(sel, { el: null, n: 0, a: 0, img: 0, sample: '' });
    const h = hist.get(sel);
    h.n++;
    const a = selagentDescCount(el, (d) => d.kind === 'element' && String(d.tag).toLowerCase() === 'a');
    const img = selagentDescCount(el, (d) => d.kind === 'element' && String(d.tag).toLowerCase() === 'img');
    h.a += a; h.img += img;
    if (!h.el) { h.el = el; h.sample = getText(el).slice(0, 100); }
  }
  const candidates = [...hist.entries()]
    .filter(([, h]) => h.n >= 2 && h.n <= 200)
    .map(([selector, h]) => ({ selector, count: h.n, links: h.a, images: h.img, score: h.n + 2 * h.a + 2 * h.img, sample: h.sample }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 60);
  const marked = [];
  const seenMarked = new Set();
  for (const el of descendants(root)) {
    if (el.kind !== 'element') continue;
    const hasStable = SELAGENT_STABLE_ATTRS.some((a) => String(getAttr(el, a) || '').trim() !== '') || String(getAttr(el, 'id') || '').trim() !== '';
    if (!hasStable) continue;
    const sel = selagentSelectorFor(el);
    if (seenMarked.has(sel)) continue;
    seenMarked.add(sel);
    marked.push({ selector: sel, count: 1, sample: getText(el).slice(0, 80) });
    if (marked.length >= 45) break;
  }
  const map = { kind, candidates, marked };
  map.serialized = JSON.stringify(map).slice(0, 12000);
  return map;
}
function selagentAbsUrl(value, baseUrl) {
  const v = String(value || '').trim();
  if (!v) return '';
  try { return new URL(v, baseUrl).href; } catch { return v; }
}
export function selagentValueOf(el, field, baseUrl = '') {
  if (!el) return '';
  const text = textContent(el).replace(/\s+/g, ' ').trim();
  if (field === 'price') return String(extractPrice(text) || '');
  if (field === 'link') {
    const selfHref = String(el.tag || '').toLowerCase() === 'a' ? String(getAttr(el, 'href') || '') : '';
    if (selfHref) return selagentAbsUrl(selfHref, baseUrl);
    const a = descendants(el).find((d) => d.kind === 'element' && String(d.tag).toLowerCase() === 'a' && String(getAttr(d, 'href') || '').trim() !== '');
    return a ? selagentAbsUrl(getAttr(a, 'href'), baseUrl) : '';
  }
  if (field === 'image') {
    const cand = String(getAttr(el, 'data-src') || getAttr(el, 'data-lazy-src') || getAttr(el, 'data-original') || getAttr(el, 'src') || '').trim();
    if (cand) return selagentAbsUrl(cand.split(/\s+/)[0], baseUrl);
    const srcset = String(getAttr(el, 'srcset') || '').trim();
    if (srcset) return selagentAbsUrl(srcset.split(',')[0].trim().split(/\s+/)[0], baseUrl);
    const img = descendants(el).find((d) => d.kind === 'element' && String(d.tag).toLowerCase() === 'img');
    if (img) {
      const v = String(getAttr(img, 'data-src') || getAttr(img, 'data-lazy-src') || getAttr(img, 'data-original') || getAttr(img, 'src') || '').trim();
      return v ? selagentAbsUrl(v.split(/\s+/)[0], baseUrl) : '';
    }
    return '';
  }
  if (field === 'container') {
    const hasLink = descendants(el).some((d) => d.kind === 'element' && String(d.tag).toLowerCase() === 'a')
      || String(el.tag || '').toLowerCase() === 'a';
    const hasImg = descendants(el).some((d) => d.kind === 'element' && String(d.tag).toLowerCase() === 'img')
      || String(el.tag || '').toLowerCase() === 'img';
    return `عنوان: ${text.slice(0, 80)} · لینک: ${hasLink ? 'دارد' : 'ندارد'} · عکس: ${hasImg ? 'دارد' : 'ندارد'}`;
  }
  return text.slice(0, 120);
}
export function selagentProbe(html, selectors, kind = 'list', baseUrl = '') {
  const root = parseHtml(String(html || ''));
  const out = {};
  for (const [field, selectorRaw] of Object.entries(selectors || {})) {
    const selector = String(selectorRaw || '').trim();
    if (!selector) { out[field] = { selector: '', found: 0, non_empty: 0, samples: [], error: 'empty' }; continue; }
    if (selector.startsWith('/') || selector.startsWith('(') || selector.includes('::')) {
      out[field] = { selector, found: 0, non_empty: 0, samples: [], error: 'xpath_unsupported', supported: ['css'] };
      continue;
    }
    let els = [];
    try { els = queryAllCss(root, selector, true); } catch { els = []; }
    const found = els.length;
    let nonEmpty = 0;
    const samples = [];
    for (const el of els.slice(0, 3)) {
      const v = selagentValueOf(el, field, baseUrl);
      if (String(v || '').trim() !== '') nonEmpty++;
      if (samples.length < 3 && v) samples.push(sliceChars(String(v), 0, 120));
    }
    out[field] = { selector, found, non_empty: nonEmpty, samples, scope_found: found };
  }
  return out;
}
export function selagentVerifyAll(html, kind, selectors, baseUrl = '') {
  const fields = SELAGENT_FIELDS[kind === 'detail' ? 'detail' : 'list'];
  const probe = selagentProbe(html, selectors || {}, kind, baseUrl);
  const accepted = {}; const rejected = {};
  for (const [field, result] of Object.entries(probe)) {
    if (!fields.includes(field)) { rejected[field] = 'unknown_field'; continue; }
    if (result.error) { rejected[field] = result.error; continue; }
    if (field === 'container') {
      if (int(result.found) >= 2) accepted[field] = result; else rejected[field] = 'container_found_lt_2';
    } else if (int(result.non_empty) > 0) accepted[field] = result;
    else rejected[field] = 'empty_values';
  }
  return { accepted, rejected, probe };
}
export function selagentFindText(html, needle) {
  const root = parseHtml(String(html || ''));
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const target = norm(needle);
  if (!target) return [];
  const candidates = [];
  let scanned = 0;
  for (const el of descendants(root)) {
    if (el.kind !== 'element') continue;
    if (++scanned > 14000) break;
    const t = norm(textContent(el));
    if (!t.includes(target) || t.length > 4000) continue;
    candidates.push({ el, len: t.length });
  }
  candidates.sort((a, b) => a.len - b.len);
  return candidates.slice(0, 4).map(({ el }) => {
    const ancestors = [];
    let cur = el;
    for (let i = 0; i < 4 && cur; i++) {
      ancestors.push(selagentSelectorFor(cur));
      cur = cur.parent;
    }
    return { selector: selagentSelectorFor(el), text: norm(textContent(el)).slice(0, 120), ancestors };
  });
}
export function selagentListChildren(html, selector, depth = 2, limit = 40) {
  const root = parseHtml(String(html || ''));
  let base = null;
  try { base = queryFirstCss(root, String(selector || ''), true); } catch { base = null; }
  if (!base) return [];
  const rows = [];
  const walk = (el, d) => {
    if (d > depth || rows.length >= limit) return;
    for (const child of elementChildren(el)) {
      const atts = [];
      for (const a of SELAGENT_STABLE_ATTRS) {
        const v = String(getAttr(child, a) || '').trim();
        if (v) atts.push(`${a}="${v.slice(0, 30)}"`);
        if (atts.length >= 3) break;
      }
      rows.push(`${selagentSelectorFor(child)} | ${atts.join(' ')} | ${textContent(child).replace(/\s+/g, ' ').trim().slice(0, 60)}`);
      walk(child, d + 1);
      if (rows.length >= limit) return;
    }
  };
  walk(base, 1);
  return rows;
}
export function selagentJsonFlatten(obj, cap = 500) {
  const out = [];
  const walk = (v, path, depth) => {
    if (out.length >= cap || depth > 14 || v === null || v === undefined) return;
    if (typeof v === 'boolean') { out.push(`${path}: ${v ? 'true' : 'false'}`); return; }
    if (typeof v === 'string' || typeof v === 'number') {
      const s = String(v).trim();
      if (s === '') return;
      out.push(`${path}: ${s.slice(0, 160)}`);
      return;
    }
    if (Array.isArray(v)) { v.slice(0, 50).forEach((x, i) => walk(x, `${path}[${i}]`, depth + 1)); return; }
    if (isObj(v)) for (const [k, x] of Object.entries(v).slice(0, 50)) walk(x, path ? `${path}.${k}` : k, depth + 1);
  };
  walk(obj, '', 0);
  return out;
}
export function selagentPageData(html, pageUrl = '') {
  const root = parseHtml(String(html || ''));
  const out = [];
  const metas = descendants(root).filter((e) => e.kind === 'element' && String(e.tag).toLowerCase() === 'meta');
  let n = 0;
  for (const el of metas) {
    if (n >= 30) break;
    const key = String(getAttr(el, 'property') || getAttr(el, 'name') || '').trim();
    if (!/^(og:|twitter:|product:|description|keywords|author|price|sku|brand)/i.test(key) && key !== '') continue;
    const content = String(getAttr(el, 'content') || '').trim();
    if (!content) continue;
    out.push(`${key || 'meta'}: ${content.slice(0, 150)}`);
    n++;
  }
  const scripts = descendants(root).filter((e) => e.kind === 'element' && String(e.tag).toLowerCase() === 'script'
    && /ld\+json/i.test(String(getAttr(e, 'type') || '')));
  for (const sc of scripts.slice(0, 5)) {
    try {
      const j = JSON.parse(textContent(sc));
      out.push(...selagentJsonFlatten(j).slice(0, 60).map((s) => `jsonld ${s}`));
    } catch { /* ignore */ }
    if (out.length >= 150) break;
  }
  const titleEl = descendants(root).find((e) => e.kind === 'element' && String(e.tag).toLowerCase() === 'title');
  if (titleEl) out.unshift(`title: ${textContent(titleEl).replace(/\s+/g, ' ').trim().slice(0, 150)}`);
  return out.slice(0, 150);
}
export function selagentInspect(html, offset = 0, maxLen = 2500) {
  let t = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  t = t.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
  const off = Math.max(0, int(offset));
  const len = clampInt(maxLen, 300, 12000, 2500);
  const chars = [...t];
  return { text: chars.slice(off, off + len).join(''), offset: off, next_offset: Math.min(chars.length, off + len), total: chars.length };
}
async function selagentFetchPage(svc, url) {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  try {
    const fr = await fetchHtmlSmart(url, 25, cn);
    if (fr && typeof fr === 'object' && String(fr.html || '').trim() !== '') return { ok: true, html: String(fr.html), code: int(fr.code) || 200 };
    if (fr && typeof fr === 'object' && fr.ok === false) {
      // fall through to direct fetch
    } else if (typeof fr === 'string' && fr.trim() !== '') return { ok: true, html: fr, code: 200 };
  } catch { /* fall through */ }
  try {
    const res = await (svc.fetchImpl || fetch)(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const html = await res.text().catch(() => '');
    return { ok: res.ok && html.trim() !== '', html, code: int(res.status) };
  } catch (e) {
    return { ok: false, html: '', code: 0, error: String(e?.message || e) };
  }
}
async function selagentLoadPrompts(store) {
  const d = await store.readJsonRaw(SELAGENT_PROMPT_FILE).catch(() => null);
  const src = isObj(d) ? d : {};
  const out = {};
  for (const k of ['list', 'detail']) {
    const row = isObj(src[k]) ? src[k] : {};
    const mode = ['append', 'replace', 'off'].includes(String(row.mode ?? 'append')) ? String(row.mode ?? 'append') : 'append';
    out[k] = { mode, text: String(row.text ?? '') };
  }
  out.updated = int(src.updated);
  return out;
}
async function selagentSavePrompts(store, data) {
  const cur = await selagentLoadPrompts(store);
  const out = { list: cur.list, detail: cur.detail };
  for (const k of ['list', 'detail']) {
    if (isObj(data?.[k])) {
      const mode = ['append', 'replace', 'off'].includes(String(data[k].mode ?? 'append')) ? String(data[k].mode ?? 'append') : 'append';
      out[k] = { mode, text: String(data[k].text ?? '') };
    }
  }
  out.updated = nowSec();
  await store.withLock(SELAGENT_PROMPT_FILE, async () => { await store.writeJson(SELAGENT_PROMPT_FILE, out); });
  return out;
}
function selagentSystemPrompt(kind, url, custom) {
  const fields = SELAGENT_FIELDS[kind].join(', ');
  const base = `تو ایجنتِ کشف سلکتور هستی. صفحه را با ابزارها بررسی کن و در پایان submit_selectors بزن.\n`
    + `نوع صفحه: ${kind} — آدرس: ${url}\nفیلدهای لازم: ${fields}\n`
    + 'فقط CSS برگردان (XPath پشتیبانی نمی‌شود). برای هر فراخوانی فقط JSON بده: {"tool":"نام ابزار","args":{...}}\n'
    + 'ابزارها: inspect_page{offset} | page_data{} | probe_selectors{selectors} | list_children{selector} | find_text{text} | submit_selectors{<fields...>}';
  let customText = '';
  const row = custom?.[kind];
  if (isObj(row) && row.mode !== 'off' && String(row.text || '').trim() !== '') {
    const expanded = String(row.text)
      .replaceAll('{{url}}', String(url || ''))
      .replaceAll('{{kind}}', String(kind))
      .replaceAll('{{fields}}', fields)
      .replaceAll('{{default}}', base);
    if (row.mode === 'replace') return expanded + '\n[CSS only. JSON tool calls only.]';
    customText = expanded;
  }
  return customText ? `${base}\n${customText}` : base;
}
async function selagentRun(svc, opts = {}) {
  const kind = String(opts.kind || 'list') === 'detail' ? 'detail' : 'list';
  let url = String(opts.url || '');
  const listUrl = String(opts.listUrl || '');
  const pk = String(opts.pk || '');
  const cn = await svc.store.loadConnections().catch(() => ({}));
  await svc.clearStop(SELAGENT_STOP_FILE);
  const progress = {
    running: true, done: false, kind, url, list_url: listUrl, pk,
    started_at: nowSec(), ts: nowSec(), step: 0, probes: 0, confirmed: 0,
    log: [`🚀 کشف سلکتور شروع شد — ${kind}`], checkpoint: null, model: '',
  };
  await writeProgress(svc.store, SELAGENT_PROGRESS_FILE, progress);
  // detail seed from stored profile when url missing/invalid
  if (!url && kind === 'detail') {
    try {
      const profiles = await allProfiles(svc);
      const candidates = [];
      if (pk && profiles[pk]) candidates.push(profiles[pk]);
      for (const v of Object.values(profiles)) candidates.push(v);
      for (const prof of candidates) {
        const prods = profileOrderedProducts(prof);
        const withLink = prods.find((p) => String(p.link || '').trim() !== '');
        if (withLink) { url = String(withLink.link); break; }
      }
    } catch { /* ignore */ }
  }
  progress.url = url;
  if (!url) {
    progress.running = false; progress.done = true; progress.error = 'URL صفحه مشخص نیست';
    progressLogAppend(progress, ['❌ URL صفحه مشخص نیست']);
    await writeProgress(svc.store, SELAGENT_PROGRESS_FILE, progress);
    const rep = { ok: false, kind, url, error: progress.error, selectors: {}, preview: {}, confirmed: 0, rejected: {} };
    await svc.store.writeJson(SELAGENT_RESULT_FILE, rep).catch(() => {});
    return rep;
  }
  const fetched = await selagentFetchPage(svc, url);
  if (!fetched.ok || !fetched.html) {
    progress.running = false; progress.done = true; progress.error = `دریافت صفحه ناموفق (${fetched.code || 0})`;
    progressLogAppend(progress, [`❌ ${progress.error}`]);
    await writeProgress(svc.store, SELAGENT_PROGRESS_FILE, progress);
    const rep = { ok: false, kind, url, error: progress.error, selectors: {}, preview: {}, confirmed: 0, rejected: {} };
    await svc.store.writeJson(SELAGENT_RESULT_FILE, rep).catch(() => {});
    return rep;
  }
  const html = fetched.html;
  let pin = null;
  if (String(opts.model || '').trim() !== '') pin = await autoResolveModel(svc.store, String(opts.model)).catch(() => null);
  const active = pin ? { provider: pin.provider, model: pin.model } : await aiActiveConfig(svc.store).catch(() => ({ provider: null, model: '' }));
  progress.model = String(active.model || '');
  if (!active.provider || !active.model) {
    progress.running = false; progress.done = true; progress.error = 'مدل فعالی تنظیم نشده است';
    progressLogAppend(progress, ['❌ مدل فعالی تنظیم نشده است']);
    await writeProgress(svc.store, SELAGENT_PROGRESS_FILE, progress);
    const rep = { ok: false, kind, url, error: progress.error, selectors: {}, preview: {}, confirmed: 0, rejected: {} };
    await svc.store.writeJson(SELAGENT_RESULT_FILE, rep).catch(() => {});
    return rep;
  }
  const customs = await selagentLoadPrompts(svc.store).catch(() => null);
  let convo = [
    { role: 'system', content: selagentSystemPrompt(kind, url, customs) },
    { role: 'user', content: `صفحهٔ ${kind} این آدرس را بررسی کن: ${url}\nفیلدها: ${SELAGENT_FIELDS[kind].join(', ')}` },
  ];
  const domMap = selagentDomMap(html, kind);
  convo.push({ role: 'user', content: `نقشهٔ DOM (پیشنهاد سلکتورها):\n${domMap.serialized}` });
  let submitted = null; let rejectedInfo = {};
  let probes = 0;
  for (let step = 1; step <= 24; step++) {
    if (await svc.stopRequested(SELAGENT_STOP_FILE)) break;
    progress.step = step;
    progress.probes = probes;
    const payload = { messages: agentConvoTrim(convo), temperature: 0.1, max_tokens: 1500, timeoutSec: 120 };
    const r = await aiProviderCall(svc.ctx, active.provider, active.model, payload, null);
    if (!r.ok) {
      progressLogAppend(progress, [`❌ خطای مدل: ${aiHttpErrorMessage(r) || r.error || `HTTP ${int(r.code)}`}`]);
      break;
    }
    const text = aiExtractAnswer(r.body);
    const parsed = agentParseTextCall(text);
    if (!parsed) { progressLogAppend(progress, ['⚠️ پاسخ مدل ابزار نداشت']); break; }
    convo.push({ role: 'assistant', content: text });
    let result;
    const args = parsed.arguments || {};
    if (parsed.name === 'inspect_page') {
      result = selagentInspect(html, int(args.offset), clampInt(args.max ?? 2500, 300, 12000, 2500));
    } else if (parsed.name === 'page_data') {
      result = { lines: selagentPageData(html, url) };
    } else if (parsed.name === 'probe_selectors') {
      probes++;
      result = selagentProbe(html, isObj(args.selectors) ? args.selectors : args, kind, url);
    } else if (parsed.name === 'list_children') {
      result = { rows: selagentListChildren(html, String(args.selector || ''), clampInt(args.depth ?? 2, 1, 3, 2), clampInt(args.limit ?? 40, 5, 80, 40)) };
    } else if (parsed.name === 'find_text') {
      result = { matches: selagentFindText(html, String(args.text || '')) };
    } else if (parsed.name === 'submit_selectors') {
      const selObj = {};
      for (const f of SELAGENT_FIELDS[kind]) if (args[f] !== undefined) selObj[f] = String(args[f] || '');
      if (kind === 'list' && args.container !== undefined) selObj.container = String(args.container || '');
      const verdict = selagentVerifyAll(html, kind, selObj, url);
      if (!Object.keys(verdict.rejected).length) {
        submitted = selObj;
        rejectedInfo = {};
        convo.push({ role: 'user', content: JSON.stringify({ accepted: Object.keys(verdict.accepted) }) });
        break;
      }
      rejectedInfo = verdict.rejected;
      result = { accepted: Object.keys(verdict.accepted), rejected: verdict.rejected, probe: verdict.probe };
      submitted = selObj;
    } else {
      result = { ok: false, error: `ابزار ناشناخته: ${parsed.name}` };
    }
    progress.checkpoint = { convo: convo.map((m) => ({ ...m })), step, probes };
    convo.push({ role: 'user', content: `نتیجهٔ ${parsed.name}: ${JSON.stringify(result).slice(0, 4000)}` });
    await writeProgress(svc.store, SELAGENT_PROGRESS_FILE, progress).catch(() => {});
  }
  const stopped = await svc.stopRequested(SELAGENT_STOP_FILE);
  let finalSelectors = submitted || {};
  let verdict = selagentVerifyAll(html, kind, finalSelectors, url);
  if (!submitted || Object.keys(verdict.rejected).length) {
    // salvage: probe DOM-map top candidates to confirm what we can
    const salvage = {};
    if (kind === 'list') {
      const top = domMap.candidates?.[0];
      if (top) salvage.container = top.selector;
    }
    const merged = { ...salvage, ...finalSelectors };
    const v2 = selagentVerifyAll(html, kind, merged, url);
    if (Object.keys(v2.accepted).length >= Object.keys(verdict.accepted).length) {
      verdict = v2;
      finalSelectors = merged;
    }
  }
  const preview = {};
  for (const [field, pr] of Object.entries(verdict.probe)) {
    preview[field] = { selector: pr.selector, found: pr.found, sample: (pr.samples || [])[0] || '', non_empty: pr.non_empty };
  }
  const confirmed = Object.keys(verdict.accepted).length;
  progress.confirmed = confirmed;
  progress.probes = probes;
  progress.running = false; progress.done = true;
  progress.stopped = stopped;
  progress.stale = stopped || Object.keys(verdict.rejected).length > 0;
  progress.result_ok = confirmed > 0;
  progress.checkpoint = progress.stale ? progress.checkpoint : null;
  progressLogAppend(progress, [stopped ? '⏸ متوقف شد' : `✅ پایان — ${confirmed} فیلد تأیید شد`]);
  await writeProgress(svc.store, SELAGENT_PROGRESS_FILE, progress);
  const rep = {
    ok: confirmed > 0, kind, url, selectors: finalSelectors, preview,
    confirmed, rejected: verdict.rejected, stopped, probes,
    model: String(active.model),
  };
  await svc.store.writeJson(SELAGENT_RESULT_FILE, rep).catch(() => {});
  // apply to profile when pk given and we have accepted selectors
  if (pk && confirmed > 0) {
    try {
      const profiles = await allProfiles(svc);
      const prof = profiles[pk];
      if (isObj(prof)) {
        if (!isObj(prof.selectors)) prof.selectors = {};
        prof.selectors[kind] = { ...(prof.selectors[kind] || {}), ...finalSelectors };
        await svc.store.saveOneProfile(pk, prof).catch(() => {});
      }
    } catch { /* ignore */ }
  }
  return rep;
}

// ------------------------------------------------------------ recon runner

async function reconExpected(svc, cn, opts = {}) {
  const target = String(opts.target || 'woo');
  const profiles = await allProfiles(svc);
  const byKey = new Map();
  const byTitle = new Map();
  const ordered = [];
  const skips = [];
  for (const [pkey, profile] of Object.entries(profiles)) {
    if (!isObj(profile)) continue;
    if (profile.enabled === false || profile.sync === false) { skips.push({ profile: pkey, reason: 'sync-off' }); continue; }
    const products = profileOrderedProducts(profile);
    for (const p of products) {
      const key = productKey(p);
      const title = String(p.title ?? '');
      if (!title) continue;
      let price = profileFinalPrice(profile, extractSourcePrice(p));
      ordered.push({ key, title, price, profile_key: pkey, product: p });
    }
  }
  for (const row of ordered) {
    const tKey = reconNormTitle(row.title);
    const existing = byKey.get(row.key);
    if (!existing || (int(existing.price) <= 0 && int(row.price) > 0)) byKey.set(row.key, row);
    const exT = byTitle.get(tKey);
    // first priced wins: keep first entry with price>0
    if (!exT) byTitle.set(tKey, row);
    else if (int(exT.price) <= 0 && int(row.price) > 0) byTitle.set(tKey, row);
  }
  void skips;
  return { byKey, byTitle, ordered, target };
}
async function reconRunOne(svc, cn, target, opts = {}, shop = null, cp = null) {
  const started = nowSec();
  const exp = await reconExpected(svc, cn, opts);
  const apply = !!opts.apply;
  const fixPrice = opts.fixPrice !== false;
  const applyExtra = String(opts.mode || '').toLowerCase().includes('extra') || String(opts.mode || '').toLowerCase() === 'full';
  const stopCheck = () => svc.stopRequested(RECON_STOP_FILE);
  let remoteRows = []; let fetchMeta = {};
  if (target === 'woo') {
    const w = cn.woocommerce || {};
    const fetched = await reconFetchWoo(w, { stopCheck });
    remoteRows = fetched.rows || [];
    fetchMeta = fetched.meta || {};
  } else {
    const s = shop || await defaultShop(cn);
    if (!s) return { ok: false, target, error: 'غرفه تنظیم نیست' };
    const fetched = await reconFetchBslActive(cn, s, { stopCheck });
    remoteRows = fetched.rows || [];
    fetchMeta = fetched.meta || {};
  }
  const remoteMap = await remoteMapLoad(svc.store).catch(() => ({ woo: {}, bsl: {} }));
  const remoteByTitle = new Map();
  const remoteById = new Map();
  for (const r of remoteRows) {
    remoteById.set(int(r.id), r);
    const tk = reconNormTitle(r.title);
    if (!remoteByTitle.has(tk)) remoteByTitle.set(tk, r);
  }
  const priceOf = (row, shopRef) => {
    if (target === 'woo') {
      const cfg = destPriceCfg(cn, 'woo');
      return destAdjustPrice(int(row.price), cfg);
    }
    const s = shopRef || shop;
    if (!s) return int(row.price);
    const round = int(cn.basalam?.price_round) || 0;
    return int(bslShopPriceFor(int(row.price), s, round, cn).price);
  };
  const matchedItems = []; const missingItems = []; const diffItems = [];
  const matchedRemoteIds = new Set();
  let missingTotal = 0;
  const seenKeys = new Set();
  for (const row of exp.ordered) {
    if (seenKeys.has(row.key)) continue;
    seenKeys.add(row.key);
    const expectedPrice = priceOf(row, shop);
    let remote = remoteByTitle.get(reconNormTitle(row.title)) || null;
    if (!remote) {
      const wantId = target === 'woo' ? int(remoteMap?.woo?.[row.key]?.id) : int(remoteMap?.bsl?.[row.key]?.id);
      if (wantId > 0) remote = remoteById.get(wantId) || null;
    }
    if (!remote) {
      missingTotal++;
      if (missingItems.length < 800) missingItems.push({ key: row.key, title: row.title, profile_key: row.profile_key, expected_price: expectedPrice });
      continue;
    }
    matchedRemoteIds.add(int(remote.id));
    const remotePrice = int(remote.price);
    if (expectedPrice > 0 && remotePrice > 0 && remotePrice !== expectedPrice) {
      if (diffItems.length < 900) diffItems.push({ key: row.key, title: row.title, profile_key: row.profile_key, remote_id: int(remote.id), from: remotePrice, to: expectedPrice });
    } else if (matchedItems.length < 500) {
      matchedItems.push({ key: row.key, title: row.title, remote_id: int(remote.id), price: expectedPrice || remotePrice });
    }
  }
  const priceDone = new Set((cp?.price_done_ids || []).map((x) => int(x)));
  const extraDone = new Set((cp?.extra_done_ids || []).map((x) => int(x)));
  let priceFixed = 0; let priceFailed = 0;
  if (apply && fixPrice) {
    for (const d of diffItems) {
      if (priceDone.has(int(d.remote_id))) continue;
      if (await stopCheck()) break;
      let r;
      if (target === 'woo') r = await wooEditProduct(cn.woocommerce || {}, int(d.remote_id), { regular_price: String(d.to) });
      else {
        const s = shop || await defaultShop(cn);
        r = await bslEditProduct(cn, String(s.token), int(s.vendor_id), int(d.remote_id), { primary_price: int(d.to) * 10 });
      }
      if (r?.ok) { priceFixed++; priceDone.add(int(d.remote_id)); }
      else priceFailed++;
      if (cp) { cp.price_done_ids = [...priceDone]; }
    }
  }
  const extraAll = remoteRows.filter((r) => !matchedRemoteIds.has(int(r.id)));
  let extraRemoved = 0; let extraFailed = 0; let retireBlocked = '';
  let extraItems = extraAll.slice(0, 900).map((r) => ({ id: int(r.id), title: String(r.title), price: int(r.price), status: r.status }));
  if (apply && applyExtra && extraAll.length) {
    const guard = retireGuard(extraAll.length, exp.ordered.length, cn);
    if (!guard.allow) {
      retireBlocked = guard.reason || 'guard_blocked';
    } else {
      for (const r of extraAll) {
        if (extraDone.has(int(r.id))) continue;
        if (await stopCheck()) break;
        let r2;
        if (target === 'woo') {
          const w = cn.woocommerce || {};
          r2 = await wooDeleteProduct(w, int(r.id), false);
          if (!r2?.ok) r2 = await wooEditProduct(w, int(r.id), { stock_status: 'outofstock' });
          if (!r2?.ok) r2 = await wooEditProduct(w, int(r.id), { status: 'draft' });
        } else {
          const s = shop || await defaultShop(cn);
          const tk = String(s.token); const vid = int(s.vendor_id);
          r2 = await bslReq(cn, tk, 'POST', `products/${int(r.id)}/archive`, null, { timeoutSec: 20 });
          if (!r2?.ok) r2 = await bslEditProduct(cn, tk, vid, int(r.id), { status: 3790 });
        }
        if (r2?.ok) { extraRemoved++; extraDone.add(int(r.id)); }
        else extraFailed++;
        if (cp) cp.extra_done_ids = [...extraDone];
      }
    }
  }
  const stopped = await stopCheck();
  return {
    ok: true, target,
    vendor_id: shop ? int(shop.vendor_id) : 0,
    shop_name: shop ? String(shop.shop_name || '') : '',
    checked: seenKeys.size, expected: exp.ordered.length,
    matched: matchedItems.length + diffItems.length,
    matched_items: matchedItems,
    missing: missingItems.length, missing_total: missingTotal, missing_items: missingItems,
    price_diffs: diffItems.length, price_diff_items: diffItems,
    price_fixed: priceFixed, price_failed: priceFailed,
    extra: extraAll.length, extra_items: extraItems,
    extra_removed: extraRemoved, extra_failed: extraFailed,
    retire_blocked: retireBlocked,
    partial: !!fetchMeta.partial || stopped,
    stopped, took: Math.max(0, nowSec() - started),
    fetch: fetchMeta,
  };
}
async function reconEnqueueMissingProducts(svc, cn, target, missing) {
  const list = Array.isArray(missing) ? missing : [];
  if (!list.length) return { ok: false, error: 'لیست «در مقصد نیست» خالی است — اول مغایرت‌گیری کنید' };
  const file = target === 'woo' ? 'woo_queue.json' : 'bsl_queue.json';
  let queued = 0;
  await svc.store.withLock(file, async () => {
    const cur = await svc.store.readJsonRaw(file).catch(() => null);
    const queue = isObj(cur) ? cur : { entries: [] };
    if (!Array.isArray(queue.entries)) queue.entries = [];
    for (const m of list) {
      queue.entries.push({
        id: `recon_${int(m.key ? 0 : 0)}_${Date.now()}_${queued}`,
        status: 'waiting',
        title: String(m.title || ''),
        product_key: String(m.key || ''),
        profile_key: String(m.profile_key || ''),
        expected_price: int(m.expected_price),
        origin: 'recon_missing',
        created_at: nowSec(),
      });
      queued++;
    }
    await svc.store.writeJson(file, queue);
  }).catch(() => {});
  return { ok: queued > 0, queued, target };
}
async function reconRun(svc, opts = {}, cp = null) {
  const started = nowSec();
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const target = String(opts.target || 'woo') === 'bsl' ? 'bsl' : 'woo';
  await svc.clearStop(RECON_STOP_FILE);
  const progress = {
    running: true, done: false, target, apply: !!opts.apply, mode: String(opts.mode || ''),
    fix_price: opts.fixPrice !== false, all_profiles: !!opts.allProfiles,
    all_vendors: !!opts.allVendors, vendor_id: int(opts.vendorId || opts.vendor_id),
    started_at: int(cp?.started_at) || started, checked: 0, diffs: 0,
    log: [`🚀 مغایرت‌گیری شروع شد — ${target === 'woo' ? 'ووکامرس' : 'باسلام'}`],
    checkpoint: cp || { started_at: started, price_done_ids: [], extra_done_ids: [], vendor_idx: 0 },
  };
  await writeProgress(svc.store, RECON_PROGRESS_FILE, progress);
  let aggregate = null;
  if (target === 'bsl' && (opts.allVendors || int(opts.vendorId || opts.vendor_id) > 0 || bslAllShops(cn).length > 1)) {
    let shops = bslAllShops(cn);
    if (int(opts.vendorId || opts.vendor_id) > 0) shops = shops.filter((s) => int(s.vendor_id) === int(opts.vendorId || opts.vendor_id));
    const perShop = [];
    let checked = 0; let diffs = 0;
    for (let i = int(cp?.vendor_idx || 0); i < shops.length; i++) {
      if (await svc.stopRequested(RECON_STOP_FILE)) break;
      progress.checkpoint.vendor_idx = i;
      progressLogAppend(progress, [`🔍 مغایرت‌گیری غرفهٔ ${shops[i].shop_name || shops[i].vendor_id}…`]);
      const one = await reconRunOne(svc, cn, target, opts, shops[i], progress.checkpoint);
      perShop.push(one);
      checked += int(one.checked); diffs += int(one.price_diffs) + int(one.missing_total);
      progress.checked = checked; progress.diffs = diffs;
      await writeProgress(svc.store, RECON_PROGRESS_FILE, progress).catch(() => {});
    }
    aggregate = {
      ok: true, target, all_vendors: true,
      checked, diffs,
      missing_total: perShop.reduce((a, s) => a + int(s.missing_total), 0),
      price_diffs: perShop.reduce((a, s) => a + int(s.price_diffs), 0),
      price_fixed: perShop.reduce((a, s) => a + int(s.price_fixed), 0),
      extra: perShop.reduce((a, s) => a + int(s.extra), 0),
      extra_removed: perShop.reduce((a, s) => a + int(s.extra_removed), 0),
      partial: perShop.some((s) => s.partial), stopped: await svc.stopRequested(RECON_STOP_FILE),
      shops: perShop, took: Math.max(0, nowSec() - started),
    };
  } else {
    const one = await reconRunOne(svc, cn, target, opts, null, progress.checkpoint);
    aggregate = { ...one, took: Math.max(0, nowSec() - started) };
    progress.checked = int(one.checked);
    progress.diffs = int(one.price_diffs) + int(one.missing_total);
  }
  const stopped = await svc.stopRequested(RECON_STOP_FILE);
  progress.running = false; progress.done = true; progress.stopped = stopped;
  progress.partial = !!aggregate.partial;
  progress.stale = stopped || !!aggregate.partial;
  progress.result_ok = !!aggregate.ok;
  progress.checkpoint = progress.stale ? progress.checkpoint : null;
  progressLogAppend(progress, [stopped ? '⏸ متوقف شد' : '✅ پایان مغایرت‌گیری']);
  await writeProgress(svc.store, RECON_PROGRESS_FILE, progress);
  await svc.store.writeJson(RECON_RESULT_FILE, aggregate).catch(() => {});
  return aggregate;
}

// ------------------------------------------------------------ bulk edit / photo fix / suffix

export function editApplyPrice(opMode, val, cur) {
  const c = int(cur); const v = int(val);
  switch (String(opMode || 'set')) {
    case 'set': return v;
    case 'add': return c + v;
    case 'subtract': return Math.max(0, c - v);
    case 'percent_add': case 'percent': return Math.round(c * (1 + v / 100));
    case 'percent_subtract': return Math.round(c * (1 - v / 100));
    case 'multiplier': return Math.round(c * v);
    default: return v;
  }
}
async function bulkCurrentPrice(cn, target, id, shop) {
  if (target === 'woo') {
    const w = cn.woocommerce || {};
    const r = await wooReq(String(w.store_url || ''), String(w.consumer_key || ''), String(w.consumer_secret || ''), 'GET', `products/${id}?_fields=regular_price,name`, null, 25);
    return { price: int(String(r.body?.regular_price ?? '0').replace(/\D/g, '')), title: String(r.body?.name ?? '') };
  }
  const s = shop || await defaultShop(cn);
  if (!s) return { price: 0, title: '' };
  const r = await bslReqRead(cn, String(s.token), `products/${id}`, { timeoutSec: 20 });
  const row = r.body?.data || r.body || {};
  const rev = isObj(row.revision?.data) ? row.revision.data : (isObj(row.revision) ? row.revision : {});
  const rial = int(rev.primary_price ?? row.primary_price ?? row.price);
  return { price: Math.round(rial / 10), title: String(row.title ?? rev.title ?? '') };
}
async function bulkEditRun(svc, opts = {}) {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const target = String(opts.target || '') === 'bsl' ? 'bsl' : 'woo';
  const ops = isObj(opts.ops) ? opts.ops : {};
  const dry = !!opts.dry;
  let ids = Array.isArray(opts.ids) ? opts.ids.map((x) => int(x)).filter((x) => x > 0) : [];
  let cp = isObj(opts.checkpoint) ? opts.checkpoint : null;
  if (!cp) {
    cp = { target, ids: [...ids], ops, dry, notify: !!opts.notify, remaining_ids: [...ids], changed: 0, deleted: 0, skipped: 0, failed: 0, plan: {}, retry_ids: [] };
  } else {
    // resume-from-checkpoint overrides
    ids = Array.isArray(cp.remaining_ids) ? cp.remaining_ids : (cp.ids || []);
  }
  await svc.clearStop(BULKEDIT_STOP_FILE);
  const shop = target === 'bsl' ? (int(opts.vendorId || opts.vendor_id) > 0
    ? await shopByVendor(cn, int(opts.vendorId || opts.vendor_id))
    : await defaultShop(cn)) : null;
  const progress = {
    running: true, done: false, target, total: ids.length, dry,
    edited: int(cp.changed), failed: int(cp.failed), changed: int(cp.changed),
    deleted: int(cp.deleted), skipped: int(cp.skipped), current: 0,
    started_at: int(cp.started_at) || nowSec(),
    log: [`🚀 ویرایش گروهی — ${dry ? 'آزمایشی' : 'واقعی'}`],
    checkpoint: cp,
  };
  await writeProgress(svc.store, BULKEDIT_PROGRESS_FILE, progress);
  if (!isObj(cp.plan)) cp.plan = {};
  const rows = [];
  const remaining = [];
  for (const id of ids) {
    if (await svc.stopRequested(BULKEDIT_STOP_FILE)) { remaining.push(id); continue; }
    progress.current++;
    const pidKey = String(id);
    let plan = cp.plan[pidKey];
    if (!plan) {
      const cur = await bulkCurrentPrice(cn, target, id, shop).catch(() => ({ price: 0, title: '' }));
      const fields = {};
      if (ops.price_mode !== undefined && ops.price_value !== undefined) {
        const np = editApplyPrice(String(ops.price_mode), ops.price_value, cur.price);
        if (target === 'woo') fields.regular_price = String(np);
        else fields.primary_price = np * 10;
        plan = { action: 'edit', fields, old_price: int(cur.price), new_price: np, title: cur.title };
      } else {
        if (ops.stock !== undefined) {
          if (target === 'woo') { fields.manage_stock = true; fields.stock_quantity = int(ops.stock); fields.stock_status = int(ops.stock) > 0 ? 'instock' : 'outofstock'; }
          else fields.stock = int(ops.stock);
        }
        if (ops.status) fields.status = String(ops.status);
        let title = cur.title;
        if (ops.title_replace_from && ops.title_replace_to !== undefined) title = title.split(String(ops.title_replace_from)).join(String(ops.title_replace_to));
        if (ops.title_prefix) title = `${ops.title_prefix}${title}`;
        if (ops.title_suffix) title = `${title}${ops.title_suffix}`;
        plan = { action: ops.delete ? 'delete' : 'edit', fields, old_price: int(cur.price), title: cur.title, new_title: title };
        if (title !== cur.title) plan.fields[target === 'woo' ? 'name' : 'title'] = title;
      }
      if (ops.delete) plan.action = 'delete';
      cp.plan[pidKey] = plan;
    }
    if (dry) {
      if (plan.action === 'delete') cp.deleted++; else cp.changed++;
      rows.push({ id, ok: true, dry: true, action: plan.action, old_price: plan.old_price });
      cp.remaining_ids = ids.filter((x) => !rows.some((r) => r.id === x));
      progress.checkpoint = cp; progress.changed = cp.changed; progress.deleted = cp.deleted;
      await writeProgress(svc.store, BULKEDIT_PROGRESS_FILE, progress).catch(() => {});
      continue;
    }
    let r;
    if (plan.action === 'delete') {
      if (target === 'woo') r = await wooDeleteProduct(cn.woocommerce || {}, id, !!ops.force);
      else r = await bslArchiveSmart(cn, String(shop?.token || ''), int(shop?.vendor_id), id);
      if (r?.ok) cp.deleted++; else cp.failed++;
    } else {
      if (target === 'woo') r = await wooEditProduct(cn.woocommerce || {}, id, plan.fields);
      else r = await bslEditProduct(cn, String(shop?.token || ''), int(shop?.vendor_id), id, plan.fields);
      if (r?.ok) cp.changed++; else cp.failed++;
    }
    rows.push({ id, ok: !!r?.ok, code: int(r?.code), error: r?.ok ? '' : (bslErrText(r) || String(r?.error || '')), old_price: plan.old_price, title: plan.title });
    cp.retry_ids = rows.filter((x) => !x.ok).map((x) => x.id);
    cp.remaining_ids = ids.filter((x) => !rows.some((rr) => rr.id === x));
    progress.checkpoint = cp; progress.changed = cp.changed; progress.deleted = cp.deleted; progress.failed = cp.failed; progress.edited = cp.changed;
    await writeProgress(svc.store, BULKEDIT_PROGRESS_FILE, progress).catch(() => {});
  }
  const stopped = await svc.stopRequested(BULKEDIT_STOP_FILE);
  if (remaining.length) cp.remaining_ids = remaining;
  progress.running = false; progress.done = true; progress.stopped = stopped;
  progress.edited = cp.changed; progress.failed = cp.failed;
  progress.checkpoint = stopped ? cp : null;
  progressLogAppend(progress, [stopped ? '⏸ متوقف شد — checkpoint حفظ شد' : '✅ پایان ویرایش گروهی']);
  await writeProgress(svc.store, BULKEDIT_PROGRESS_FILE, progress);
  const rep = {
    ok: cp.failed === 0, target, dry, total: ids.length,
    changed: cp.changed, deleted: cp.deleted, skipped: int(cp.skipped), failed: cp.failed,
    edited: cp.changed, stopped, rows,
  };
  await svc.store.writeJson(BULKEDIT_RESULT_FILE, rep).catch(() => {});
  if (opts.notify && !dry && svc.notifier?.notifSend) {
    const why = notifPrereq(cn);
    if (!why) {
      await svc.notifier.notifSend(cn, `✏️ ویرایش گروهی تمام شد\n• تغییر: ${cp.changed}\n• حذف: ${cp.deleted}\n• ناموفق: ${cp.failed}`, 'report').catch(() => {});
    }
  }
  return rep;
}
function productImageOf(p) {
  const v = p?.images ?? p?.image ?? p?.photo ?? p?.thumbnail ?? '';
  if (Array.isArray(v)) return v.map((x) => (isObj(x) ? String(x.src || x.url || '') : String(x || ''))).filter(Boolean);
  return String(v || '').trim() ? [String(v).trim()] : [];
}
async function photoFixRun(svc, cn, opts = {}, cp = null) {
  const dry = !!opts.dry;
  const profileKey = String(opts.profile || '');
  const limit = clampInt(opts.limit ?? 2000, 1, 2000, 2000);
  const started = int(cp?.started_at) || nowSec();
  await svc.clearStop(PHOTOFIX_STOP_FILE);
  const progress = {
    running: true, done: false, dry, profile: profileKey, notify: !!opts.notify,
    page: int(cp?.page) || 1, offset: int(cp?.offset) || 0,
    scanned: int(cp?.scanned), missing: int(cp?.missing), matched: int(cp?.matched),
    fixed: int(cp?.fixed), failed: int(cp?.failed), unmatched: int(cp?.unmatched),
    started_at: started,
    log: [`🚀 بازسازی عکس‌ها${dry ? ' (آزمایشی)' : ''}`],
    checkpoint: cp || { page: 1, offset: 0, scanned: 0, missing: 0, matched: 0, fixed: 0, failed: 0, unmatched: 0, profile: profileKey, dry, notify: !!opts.notify, started_at: started },
  };
  await writeProgress(svc.store, PHOTOFIX_PROGRESS_FILE, progress);
  const profiles = await allProfiles(svc);
  // image pool by normalized title
  const pool = new Map();
  for (const profile of Object.values(profiles)) {
    if (!isObj(profile)) continue;
    for (const p of profileOrderedProducts(profile)) {
      const imgs = productImageOf(p);
      if (imgs.length && p.title) {
        const k = aiNormalizeTitle(p.title);
        if (!pool.has(k)) pool.set(k, imgs[0]);
      }
    }
  }
  const targets = profileKey && profiles[profileKey] ? [[profileKey, profiles[profileKey]]] : Object.entries(profiles);
  let scanned = int(cp?.scanned); let missing = int(cp?.missing); let matched = int(cp?.matched);
  let fixed = int(cp?.fixed); let failed = int(cp?.failed); let unmatched = int(cp?.unmatched);
  const startOffset = int(cp?.offset) || 0;
  let flatIndex = -1;
  outer: for (const [pkey, profile] of targets) {
    if (!isObj(profile)) continue;
    const products = profileOrderedProducts(profile);
    for (const prod of products) {
      flatIndex++;
      if (flatIndex < startOffset) continue;
      if (await svc.stopRequested(PHOTOFIX_STOP_FILE)) break outer;
      if (scanned >= limit) break outer;
      scanned++;
      progress.checkpoint.offset = flatIndex + 1;
      if (productImageOf(prod).length) continue;
      missing++;
      const img = pool.get(aiNormalizeTitle(prod.title));
      if (!img) { unmatched++; continue; }
      matched++;
      if (dry) { fixed++; continue; }
      prod.images = [img];
      prod.image = img;
      fixed++;
    }
  }
  try { await svc.store.saveProfilesGuarded(profiles); } catch { /* ignore */ }
  const stopped = await svc.stopRequested(PHOTOFIX_STOP_FILE);
  progress.running = false; progress.done = true; progress.stopped = stopped;
  progress.scanned = scanned; progress.missing = missing; progress.matched = matched;
  progress.fixed = fixed; progress.failed = failed; progress.unmatched = unmatched;
  progress.checkpoint = stopped ? { ...progress.checkpoint, scanned, missing, matched, fixed, failed, unmatched, started_at: started } : null;
  progress.result_ok = true;
  progressLogAppend(progress, [stopped ? '⏸ متوقف شد' : `✅ پایان — اصلاح‌شده: ${fixed} از ${matched} یافت‌شده`]);
  await writeProgress(svc.store, PHOTOFIX_PROGRESS_FILE, progress);
  const rep = { ok: true, dry, profile: profileKey, scanned, missing, matched, fixed, failed, unmatched, stopped };
  await svc.store.writeJson(PHOTOFIX_RESULT_FILE, rep).catch(() => {});
  if (opts.notify && svc.notifier?.notifSend) {
    const why = notifPrereq(cn);
    if (!why) await svc.notifier.notifSend(cn, photoFixMsg(rep), 'report').catch(() => {});
  }
  return rep;
}
function photoFixMsg(rep) {
  return `🖼 بازسازی عکس‌ها تمام شد\n• بررسی‌شده: ${rep.scanned}\n• بدون عکس: ${rep.missing}\n• یافت‌شده: ${rep.matched}\n• اصلاح‌شده: ${rep.fixed}\n• ناموفق: ${rep.failed}\n• بی‌معادل: ${rep.unmatched}`;
}
async function suffixReport(svc, cn, target, cp = null) {
  const started = int(cp?.started_at) || nowSec();
  await svc.clearStop(SUFFIX_STOP_FILE);
  const profiles = await allProfiles(svc);
  const suffixes = (await import('./matrix.mjs')).matrixCollectSuffixes
    ? (await import('./matrix.mjs')).matrixCollectSuffixes(profiles)
    : [];
  const progress = {
    running: true, done: false, target, notify: !!(cp?.notify),
    checked: 0, found: 0, started_at: started,
    log: [`🔍 گزارش پسوند — ${target}`],
    checkpoint: cp || { target, phase: 'start', page: 0, rows: [], notify: false, started_at: started },
  };
  await writeProgress(svc.store, SUFFIX_PROGRESS_FILE, progress);
  let allRows = [];
  if (target === 'woo') {
    const fetched = await reconFetchWoo(cn.woocommerce || {}, { stopCheck: () => svc.stopRequested(SUFFIX_STOP_FILE) });
    allRows = (fetched.rows || []).map((r) => ({ id: int(r.id), title: String(r.title), status: r.status }));
  } else if (target === 'bsl') {
    const shop = await defaultShop(cn);
    if (shop) {
      const fetched = await reconFetchBslActive(cn, shop, { stopCheck: () => svc.stopRequested(SUFFIX_STOP_FILE) });
      allRows = (fetched.rows || []).map((r) => ({ id: int(r.id), title: String(r.title), status: r.status, vendor_id: int(shop.vendor_id) }));
    }
  }
  const foundRows = [];
  for (const r of allRows) {
    if (await svc.stopRequested(SUFFIX_STOP_FILE)) break;
    const hit = suffixes.find((s) => r.title.includes(s)) || '';
    if (hit) foundRows.push({ ...r, suffix: hit });
  }
  const stopped = await svc.stopRequested(SUFFIX_STOP_FILE);
  progress.checked = allRows.length;
  progress.found = foundRows.length;
  progress.checkpoint = stopped ? { ...progress.checkpoint, rows: foundRows } : null;
  progress.running = false; progress.done = true; progress.stopped = stopped;
  progress.partial = stopped; progress.stale = stopped;
  progress.result_ok = !stopped;
  progressLogAppend(progress, [stopped ? '⏸ متوقف شد' : `✅ پایان — ${foundRows.length} محصول دارای پسوند از ${allRows.length}`]);
  await writeProgress(svc.store, SUFFIX_PROGRESS_FILE, progress);
  const rep = {
    ok: !stopped, kind: 'suffix', target, total: allRows.length, checked: allRows.length,
    found: foundRows.length, rows: foundRows, suffixes, stopped,
    error: stopped ? 'stopped' : '',
  };
  await svc.store.writeJson(SUFFIX_RESULT_FILE, rep).catch(() => {});
  return rep;
}
function suffixReportMsg(rep) {
  const lines = [`🏷 گزارش پسوند پروفایل (${rep.target})`, `بررسی‌شده: ${rep.checked} — دارای پسوند: ${rep.found}`];
  for (const r of (rep.rows || []).slice(0, 30)) lines.push(`• ${r.title} [${r.suffix}]`);
  if ((rep.rows || []).length > 30) lines.push(`… و ${(rep.rows || []).length - 30} مورد دیگر`);
  return lines.join('\n');
}
async function profileStatsSummary(svc, cn, cp = null) {
  const started = int(cp?.started_at) || nowSec();
  const profiles = await allProfiles(svc);
  const wooFetched = await reconFetchWoo(cn.woocommerce || {}, { stopCheck: () => svc.stopRequested(SUFFIX_STOP_FILE) }).catch(() => ({ rows: [] }));
  const wooTitles = new Set((wooFetched.rows || []).map((r) => normalizeTitle(String(r.title))));
  const shops = bslAllShops(cn);
  const shopRows = [];
  for (const shop of shops) {
    const f = await reconFetchBslActive(cn, shop, { stopCheck: () => svc.stopRequested(SUFFIX_STOP_FILE) }).catch(() => ({ rows: [] }));
    shopRows.push({ vendor_id: int(shop.vendor_id), shop_name: String(shop.shop_name || ''), titles: new Set((f.rows || []).map((r) => normalizeTitle(String(r.title)))) });
  }
  const suffixes = (await import('./matrix.mjs')).matrixCollectSuffixes(profiles);
  const bare = (t) => {
    let s = String(t || '');
    for (const suf of [...suffixes].sort((a, b) => b.length - a.length)) {
      if (s.endsWith(suf)) s = s.slice(0, s.length - suf.length).trim();
    }
    return normalizeTitle(s);
  };
  const rows = [];
  for (const [pkey, profile] of Object.entries(profiles)) {
    if (!isObj(profile)) continue;
    const prods = profileOrderedProducts(profile);
    let inWoo = 0;
    const perShop = {};
    for (const shop of shopRows) perShop[shop.vendor_id] = 0;
    for (const p of prods) {
      const bt = bare(p.title);
      if (wooTitles.has(bt)) inWoo++;
      for (const shop of shopRows) if (shop.titles.has(bt)) perShop[shop.vendor_id]++;
    }
    rows.push({
      profile_key: pkey, profile_name: String(profile.name ?? pkey),
      local: prods.length, woo: inWoo, shops: perShop,
      suffix: String(profile.titleSuffix ?? ''),
    });
  }
  const stopped = await svc.stopRequested(SUFFIX_STOP_FILE);
  const rep = { ok: !stopped, kind: 'summary', target: cp?.target || 'summary', rows, stopped, checked: rows.reduce((a, r) => a + r.local, 0), found: rows.reduce((a, r) => a + r.woo, 0) };
  await svc.store.writeJson(SUFFIX_RESULT_FILE, rep).catch(() => {});
  const progress = await readProgress(svc.store, SUFFIX_PROGRESS_FILE);
  progress.running = false; progress.done = true; progress.stopped = stopped;
  progress.checked = rep.checked; progress.found = rep.found;
  progress.checkpoint = stopped ? (progress.checkpoint || null) : null;
  progressLogAppend(progress, [stopped ? '⏸ متوقف شد' : '✅ خلاصهٔ پروفایل آماده است']);
  await writeProgress(svc.store, SUFFIX_PROGRESS_FILE, progress).catch(() => {});
  void started;
  return rep;
}
function profileStatsSummaryMsg(rep) {
  const lines = ['🏷 خلاصهٔ محصولات هر پروفایل'];
  for (const r of rep.rows || []) {
    const shopTxt = Object.entries(r.shops || {}).map(([vid, n]) => `#${vid}:${n}`).join(' ');
    lines.push(`• ${r.profile_name} — محلی: ${r.local} · ووکامرس: ${r.woo}${shopTxt ? ` · غرفه‌ها: ${shopTxt}` : ''}`);
  }
  return lines.join('\n');
}

// ------------------------------------------------------------ procurement (simplified)

function procurementDefaults() {
  return {
    schema: 1,
    settings: {
      auto_generate: false, approval_required: true, ai_matching: true, transfer_address: false,
      max_price_increase_pct: 8, min_margin_pct: 10, recommended_margin_pct: 14,
      bsl_commission_pct: 15, fixed_cost_per_item: 0, min_net_profit_toman: 0,
      auto_dispatch_bsl: false, price_only_increase: true,
    },
    tasks: {}, audit: [],
  };
}
async function procurementLoad(store, opts = {}) {
  const raw = await store.readJsonRaw(PROCUREMENT_FILE).catch(() => null);
  const base = procurementDefaults();
  if (!isObj(raw)) return base;
  const legacyCommission = parseFloat(raw.settings?.bsl_commission_pct ?? 9) || 0;
  const migrate = !raw.commission_default_v10701;
  const merge = (b, o) => {
    const out = { ...b };
    for (const [k, v] of Object.entries(isObj(o) ? o : {})) {
      out[k] = (isObj(b[k]) && isObj(v)) ? merge(b[k], v) : v;
    }
    return out;
  };
  const d = merge(base, raw);
  if (migrate) {
    if (legacyCommission === 9) d.settings.bsl_commission_pct = 15;
    d.commission_default_v10701 = true;
    if (opts.persistMigration !== false) await procurementSave(store, d).catch(() => {});
  }
  if (!isObj(d.tasks)) d.tasks = {};
  if (!Array.isArray(d.audit)) d.audit = [];
  return d;
}
async function procurementSave(store, state) {
  try {
    await store.withLock(PROCUREMENT_FILE, async () => { await store.writeJson(PROCUREMENT_FILE, state); });
    return true;
  } catch { return false; }
}
function procurementStats(tasks) {
  const list = Array.isArray(tasks) ? tasks : Object.values(tasks || {});
  const s = { total: list.length, unmatched: 0, matched: 0, approved: 0, ordered: 0, cancelled: 0 };
  for (const t of list) {
    const k = String(t?.status ?? 'unmatched');
    if (Object.prototype.hasOwnProperty.call(s, k)) s[k]++;
  }
  return s;
}
function procurementPlatform(item) {
  const url = String(item?.url ?? item?.link ?? '');
  if (/basalam\.com/i.test(url)) return 'basalam';
  if (/snappshop\.ir/i.test(url)) return 'snappshop';
  if (/digikala\.com/i.test(url)) return 'digikala';
  if (/torob\.com/i.test(url)) return 'torob';
  return url ? 'web' : 'unknown';
}
function procurementParseJsonField(fields, name) {
  const raw = fields?.[name];
  if (raw === undefined) return null;
  if (typeof raw === 'object') return raw;
  try { const j = JSON.parse(String(raw)); return j; } catch { return null; }
}
async function procurementAiMatch(svc, task) {
  const title = String(task?.item?.title ?? '');
  const profiles = await allProfiles(svc);
  let best = null; let bestScore = 0;
  for (const [pkey, profile] of Object.entries(profiles)) {
    if (!isObj(profile)) continue;
    for (const p of profileOrderedProducts(profile)) {
      const score = agentTitleScore(title, String(p.title ?? ''));
      if (score > bestScore) {
        bestScore = score;
        best = {
          title: String(p.title ?? ''),
          url: String(p.link ?? p.url ?? ''),
          platform: procurementPlatform({ url: String(p.link ?? p.url ?? '') }),
          price: int(extractSourcePrice(p)),
          stock: int(p.stock),
          vendor_name: String(profile.name ?? pkey),
          profile_key: pkey,
          score: Math.round(score * 100) / 100,
        };
      }
    }
  }
  // optional AI title check could re-rank; local score is the simplified matcher
  if (!best || bestScore < 0.3) {
    return { ok: false, error: 'گزینهٔ مناسبی در محصولات محلی پیدا نشد', confidence: Math.round(bestScore * 100) / 100, search_query: title };
  }
  return { ok: true, candidate: best, confidence: Math.round(bestScore * 100) / 100, search_query: title };
}
async function procurementHandler(svc, q, fields, isPost) {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  void cn;
  const act = String(getParam(q, fields, 'procurement_api') || 'list');
  let state = await procurementLoad(svc.store);
  if (act === 'list') {
    const tasks = Object.values(state.tasks).sort((a, b) => int(b.updated_at) - int(a.updated_at));
    const filter = String(getParam(q, fields, 'status') || 'all');
    const filtered = filter === 'all' ? tasks : tasks.filter((t) => String(t.status ?? '') === filter);
    return { status: 200, payload: { ok: true, tasks: filtered, stats: procurementStats(state.tasks), settings: state.settings, audit: [...state.audit].reverse().slice(0, 30), version: LEGACY_VERSION } };
  }
  if (act === 'storefront_status') {
    return { status: 200, payload: { ok: true, version: LEGACY_VERSION, bridge: 'storefront', actions: ['storefront_order', 'storefront_view'], ready: false } };
  }
  if (act === 'storefront_order' || act === 'storefront_view') {
    return { status: 403, payload: { ok: false, error: 'unauthorized' } };
  }
  if (act === 'evaluate_tasks') {
    return { status: 200, payload: { ok: true, evaluated: Object.keys(state.tasks).length, stats: procurementStats(state.tasks) } };
  }
  if (act === 'sync_order') {
    const order = procurementParseJsonField(fields, 'order');
    if (!Array.isArray(order)) return { status: 200, payload: { ok: false, error: 'سفارش نامعتبر است' } };
    let updated = 0;
    (order || []).forEach((id, idx) => {
      const t = state.tasks[String(id)];
      if (t) { t.sort = idx; t.updated_at = nowSec(); updated++; }
    });
    state.audit.push({ at: nowSec(), action: 'sync_order' });
    await procurementSave(svc.store, state);
    return { status: 200, payload: { ok: true, updated } };
  }
  if (act === 'purchase_handoff') {
    const order = procurementParseJsonField(fields, 'order');
    const index = Math.max(0, int(getParam(q, fields, 'row_index')));
    if (!isObj(order) || String(order.channel ?? '') !== 'bsl') {
      return { status: 422, payload: { ok: false, error: 'سفارش معتبر باسلام لازم است' } };
    }
    // simplified: no stored evaluation rows — require explicit product_url in order payload
    const url = String(order.supplier_url ?? order.product_url ?? '');
    if (!/^https?:\/\//i.test(url)) return { status: 422, payload: { ok: false, error: 'لینک محصول تأمین‌کننده در دسترس نیست' } };
    const customer = {
      name: String(order.customer ?? order.customer_name ?? ''), phone: String(order.phone ?? ''),
      province: String(order.province ?? ''), city: String(order.city ?? ''),
      address: String(order.address ?? ''), postal_code: String(order.postal_code ?? ''),
    };
    const item = isObj(order.item) ? order.item : { title: String(order.title ?? ''), qty: Math.max(1, int(order.qty) || 1) };
    const text = [
      `نام مشتری: ${customer.name}`, `تلفن: ${customer.phone}`,
      `استان/شهر: ${[customer.province, customer.city].filter(Boolean).join(' / ')}`,
      `نشانی: ${customer.address}`, `کدپستی: ${customer.postal_code}`,
      `محصول: ${item.title || ''}`, `تعداد: ${Math.max(1, int(item.qty) || 1)}`,
    ].filter((l) => l.split(':')[1]?.trim()).join('\n');
    state.audit.push({ at: nowSec(), action: 'purchase_handoff', row_index: index, platform: 'bsl', direct_checkout: false });
    await procurementSave(svc.store, state);
    return { status: 200, payload: { ok: true, direct_checkout: false, reason: 'authorized_buyer_connector_unavailable', product_url: url, shop_name: String(order.supplier_name ?? ''), customer_text: text, customer, item } };
  }
  if (act === 'evaluate_order' || act === 'dispatch_order') {
    const order = procurementParseJsonField(fields, 'order');
    if (!isObj(order) || String(order.channel ?? '') !== 'bsl') {
      return { status: 422, payload: { ok: false, error: 'فقط سفارش معتبر باسلام قابل ارزیابی است' } };
    }
    return { status: 200, payload: { ok: true, action: act, rows: [], note: 'ارزیابی ساده‌شده: ردیفی برای تأمین خودکار یافت نشد' } };
  }
  // mutating actions below
  const locked = await svc.store.withLock(PROCUREMENT_FILE, async () => {
    state = await procurementLoad(svc.store, { persistMigration: false });
    if (act === 'save_settings') {
      const cfg = { ...state.settings };
      for (const k of ['auto_generate', 'approval_required', 'ai_matching', 'transfer_address', 'auto_dispatch_bsl', 'price_only_increase']) {
        cfg[k] = truthy(getParam(q, fields, k));
      }
      cfg.bsl_commission_pct = Math.max(0, Math.min(100, parseFloat(getParam(q, fields, 'bsl_commission_pct') || '15') || 0));
      cfg.fixed_cost_per_item = Math.max(0, int(getParam(q, fields, 'fixed_cost_per_item')));
      cfg.min_net_profit_toman = Math.max(0, int(getParam(q, fields, 'min_net_profit_toman')));
      cfg.max_price_increase_pct = Math.max(0, Math.min(100, parseFloat(getParam(q, fields, 'max_price_increase_pct') || '8') || 0));
      cfg.min_margin_pct = Math.max(0, Math.min(100, parseFloat(getParam(q, fields, 'min_margin_pct') || '10') || 0));
      state.settings = cfg;
      if (!cfg.transfer_address) for (const t of Object.values(state.tasks)) t.address = [];
      state.audit.push({ at: nowSec(), action: 'settings_saved' });
      await svc.store.writeJson(PROCUREMENT_FILE, state).catch(() => {});
      return { status: 200, payload: { ok: true, settings: cfg } };
    }
    const id = String(getParam(q, fields, 'task_id'));
    const task = state.tasks[id];
    if (!id || !task) return { status: 200, payload: { ok: false, error: 'درخواست تأمین یافت نشد' } };
    if (act === 'ai_match') {
      if (!state.settings.ai_matching) return { status: 200, payload: { ok: false, error: 'تطبیق هوش مصنوعی در سیاست‌ها خاموش است' } };
      const res = await procurementAiMatch(svc, task);
      if (res.ok) {
        task.ai = res;
        task.match = res.candidate;
        if (int(task.match?.price) > 0) task.match.price = int(task.match.price);
        if (!int(task.initial_source_price)) task.initial_source_price = int(task.match?.price);
        task.status = 'matched';
      }
      task.search_links = [];
      task.updated_at = nowSec();
      state.audit.push({ at: nowSec(), action: 'ai_match', task_id: id, confidence: res.confidence ?? 0 });
      await svc.store.writeJson(PROCUREMENT_FILE, state).catch(() => {});
      return { status: 200, payload: res };
    }
    if (act === 'refresh_source') {
      task.updated_at = nowSec();
      state.audit.push({ at: nowSec(), action: 'refresh_source', task_id: id });
      await svc.store.writeJson(PROCUREMENT_FILE, state).catch(() => {});
      return { status: 200, payload: { ok: true, task } };
    }
    if (act === 'select_match') {
      const idx = int(getParam(q, fields, 'candidate_index'), -1);
      const cands = Array.isArray(task.candidates) ? task.candidates : [];
      if (!cands[idx]) return { status: 200, payload: { ok: false, error: 'گزینهٔ منبع نامعتبر است' } };
      task.match = cands[idx];
      if (!int(task.initial_source_price)) task.initial_source_price = int(task.match?.price);
      task.status = 'matched';
    } else if (act === 'manual_match') {
      const url = String(getParam(q, fields, 'url')).trim();
      const title = String(getParam(q, fields, 'title'));
      if (!/^https?:\/\//i.test(url)) return { status: 200, payload: { ok: false, error: 'لینک معتبر محصول منبع الزامی است' } };
      task.match = {
        title: title !== '' ? title : String(task.item?.title ?? ''), url,
        platform: procurementPlatform({ url }), price: Math.max(0, int(getParam(q, fields, 'price'))),
        stock: Math.max(0, int(getParam(q, fields, 'stock'))), score: 1, reason: 'انتخاب دستی',
      };
      if (!int(task.initial_source_price)) task.initial_source_price = int(task.match.price);
      task.status = 'matched';
    } else if (act === 'approve') {
      if (!isObj(task.match) || !Object.keys(task.match).length) return { status: 200, payload: { ok: false, error: 'ابتدا محصول منبع را تطبیق دهید' } };
      const sale = Math.max(0, int(task.item?.sale_unit_price));
      const cost = Math.max(0, int(task.match?.price));
      const initial = Math.max(0, int(task.initial_source_price));
      const rise = initial > 0 ? ((cost - initial) / initial) * 100 : 0;
      if (initial > 0 && rise > parseFloat(state.settings.max_price_increase_pct ?? 8)) {
        return { status: 200, payload: { ok: false, error: `افزایش قیمت منبع ${Math.round(rise * 10) / 10}٪ بیشتر از حد مجاز است`, rise_pct: rise } };
      }
      const margin = sale > 0 ? ((sale - cost) / sale) * 100 : 0;
      if (cost > 0 && sale > 0 && margin < parseFloat(state.settings.min_margin_pct ?? 10)) {
        return { status: 200, payload: { ok: false, error: `حاشیه سود ${Math.round(margin * 10) / 10}٪ کمتر از حد مجاز است`, margin_pct: margin } };
      }
      task.status = 'approved';
      task.approved_at = nowSec();
    } else if (act === 'mark_ordered') {
      if (String(task.status ?? '') === 'ordered') return { status: 200, payload: { ok: false, error: 'این درخواست قبلاً با شماره سفارش منبع ثبت شده است' } };
      if (state.settings.approval_required && String(task.status ?? '') !== 'approved') return { status: 200, payload: { ok: false, error: 'ابتدا خرید را تأیید کنید' } };
      const sid = String(getParam(q, fields, 'source_order_id')).trim();
      if (sid === '') return { status: 200, payload: { ok: false, error: 'شماره سفارش منبع الزامی است' } };
      task.source_order_id = sid;
      task.status = 'ordered';
      task.ordered_at = nowSec();
    } else {
      return { status: 200, payload: { ok: false, error: 'عملیات ناشناخته' } };
    }
    task.updated_at = nowSec();
    state.audit.push({ at: nowSec(), action: act, task_id: id });
    await svc.store.writeJson(PROCUREMENT_FILE, state).catch(() => {});
    return { status: 200, payload: { ok: true, task } };
  }).catch(() => ({ status: 200, payload: { ok: false, error: 'قفل تأمین ناموفق بود' } }));
  void isPost;
  return locked;
}

// ------------------------------------------------------------ third-party explorer (simplified)

function explorerDefaults() {
  return {
    config: {
      enabled: true, mode: 'public', ranking: 'balanced', category_ids: [], keywords: [],
      interval_sec: 1, min_products: 1, min_sales: 0, max_candidates: 2000, price_percent: 20,
      suffix_pattern: '(کد:{n})', suffix_start: 1, auto_all_destinations: true,
    },
    cursor: { seed: 0, by_seed: {} }, vendors: {}, audit: [], last_bulk_import: [],
    last_run_at: 0, next_run_at: 0, backoff_until: 0, pages_scanned: 0, products_scanned: 0, last_error: '',
  };
}
async function explorerLoad(store) {
  const raw = await store.readJsonRaw(EXPLORER_FILE).catch(() => null);
  const d = isObj(raw) ? raw : {};
  const def = explorerDefaults();
  const out = { ...def, ...d, config: { ...def.config, ...(isObj(d.config) ? d.config : {}) } };
  if (!isObj(out.cursor)) out.cursor = def.cursor;
  if (!isObj(out.cursor.by_seed)) out.cursor.by_seed = {};
  if (!isObj(out.vendors)) out.vendors = {};
  if (!Array.isArray(out.audit)) out.audit = [];
  if (!Array.isArray(out.last_bulk_import)) out.last_bulk_import = [];
  if (!out.interval_floor_v10665_migrated && int(out.config.interval_sec ?? 120) === 120) {
    out.config.interval_sec = 1; out.next_run_at = 0;
  }
  out.interval_floor_v10665_migrated = true;
  out.config.interval_sec = clampInt(out.config.interval_sec ?? 1, 1, 86400, 1);
  if (String(out.config.suffix_pattern ?? '').trim() === '(کد: {n})') out.config.suffix_pattern = '(کد:{n})';
  out.config.enabled = true;
  return out;
}
async function explorerSave(store, d) {
  try {
    await store.withLock(EXPLORER_FILE, async () => { await store.writeJson(EXPLORER_FILE, d); });
    return true;
  } catch { return false; }
}
function explorerFormatSuffix(cfg, code) {
  const pat = String(cfg?.suffix_pattern || '(کد:{n})');
  return pat.replaceAll('{n}', String(code));
}
function explorerProfileCodes(profiles, cfg) {
  const used = new Set();
  const re = /\{n\}/;
  void re;
  for (const p of Object.values(profiles || {})) {
    if (!isObj(p)) continue;
    const suf = String(p.titleSuffix || '');
    // extract trailing number from suffix like (کد:12)
    const m = /\d+/.exec(suf);
    if (m) used.add(int(m[0]));
    if (int(p.thirdPartyVendorId) > 0) { /* vendor-based */ }
  }
  void cfg;
  return used;
}
function explorerNextBaseCode(profiles, cfg) {
  const used = explorerProfileCodes(profiles, cfg);
  let code = Math.max(1, int(cfg?.suffix_start) || 1);
  while (used.has(code)) code++;
  return code;
}
function explorerStorefrontUrl(v) {
  return String(v?.url || (int(v?.vendor_id) > 0 ? `https://basalam.com/shop/${int(v.vendor_id)}` : 'https://basalam.com/s/vendors'));
}
function explorerOwnShopIds(cn) {
  return new Set(bslAllShops(cn).map((s) => int(s.vendor_id)).filter((x) => x > 0));
}
function explorerAssignMissingCodes(d, profiles, ownIds) {
  let changed = false;
  const used = explorerProfileCodes(profiles, d.config);
  // also reserve codes already assigned in state
  for (const v of Object.values(d.vendors)) if (int(v.assigned_code) > 0) used.add(int(v.assigned_code));
  for (const v of Object.values(d.vendors)) {
    if (int(v.assigned_code) <= 0) {
      let code = explorerNextBaseCode(profiles, d.config);
      while (used.has(code)) code++;
      used.add(code);
      v.assigned_code = code;
      v.assigned_suffix = explorerFormatSuffix(d.config, code);
      if (!v.state) v.state = 'pending';
      changed = true;
    }
    if (!v.proposed_profile_name) {
      v.proposed_profile_name = String(v.title || `غرفهٔ ${v.vendor_id}`).trim();
      changed = true;
    }
    void ownIds;
  }
  return changed;
}
function explorerRefreshScores(d) {
  let changed = false;
  for (const v of Object.values(d.vendors)) {
    const sales = int(v.sales_estimate);
    const products = int(v.product_count);
    const age = int(v.scores?.age_days);
    let score = 0;
    score += Math.min(50, sales);
    score += Math.min(30, products);
    if (age >= 0 && age < 365) score += Math.max(0, 20 - Math.floor(age / 30));
    if (!isObj(v.scores)) v.scores = {};
    if (v.scores.balanced !== Math.round(score * 100) / 100) { v.scores.balanced = Math.round(score * 100) / 100; changed = true; }
    v.scores.age_days = age;
    v.active_score = v.scores.balanced;
  }
  return changed;
}
async function explorerComputeStatus(svc, dIn = null) {
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const profiles = await allProfiles(svc);
  let d = dIn || await explorerLoad(svc.store);
  const ownIds = explorerOwnShopIds(cn);
  const changed1 = explorerAssignMissingCodes(d, profiles, ownIds);
  const changed2 = explorerRefreshScores(d);
  if ((changed1 || changed2) && !dIn) await explorerSave(svc.store, d);
  const cfg = d.config;
  const minProducts = Math.max(0, int(cfg.min_products ?? 1));
  const minSales = Math.max(1, int(cfg.min_sales ?? 0));
  let rows = Object.values(d.vendors).filter((v) => int(v.product_count) >= minProducts && int(v.sales_estimate) >= minSales);
  rows.sort((a, b) => (parseFloat(b.scores?.balanced ?? b.active_score ?? 0) - parseFloat(a.scores?.balanced ?? a.active_score ?? 0))
    || (int(b.sales_estimate) - int(a.sales_estimate)) || (int(a.vendor_id) - int(b.vendor_id)));
  rows = rows.slice(0, 50).map((v) => {
    const row = { ...v };
    row.active_score = parseFloat(v.scores?.balanced ?? 0);
    row.age_days = int(v.scores?.age_days);
    row.categories = Array.isArray(v.categories) ? v.categories : [];
    row.url = explorerStorefrontUrl(v);
    row.is_own_shop = ownIds.has(int(v.vendor_id));
    row.selectable = String(v.state ?? 'pending') === 'pending' && !row.is_own_shop;
    delete row.observed_product_sales;
    return row;
  });
  const counts = {
    pending: 0, approved: 0, rejected: 0, own_shops: 0, public_sales: 0, public_orders: 0,
    sales_checked: 0, positive_sales: 0, awaiting_sales: 0, sales_sources: {},
  };
  for (const v of Object.values(d.vendors)) {
    const st = String(v.state ?? 'pending');
    if (Object.prototype.hasOwnProperty.call(counts, st)) counts[st]++;
    if (ownIds.has(int(v.vendor_id))) counts.own_shops++;
    if (int(v.sales_checked_at) > 0) counts.sales_checked++;
    if (int(v.sales_estimate) > 0) counts.positive_sales++; else counts.awaiting_sales++;
    const ss = String(v.sales_source ?? 'unknown');
    if (ss === 'public_vendor_sales_count') counts.public_sales++;
    if (ss === 'public_vendor_order_count' || ss === 'catalog_vendor_order_count') counts.public_orders++;
    counts.sales_sources[ss] = int(counts.sales_sources[ss]) + 1;
  }
  return {
    ok: true, version: LEGACY_VERSION, explorer_nonce: '',
    config: cfg, counts, candidates: rows, keywords: rows,
    vendors_total: Object.keys(d.vendors).length, visible_ranked: rows.length,
    next_profile_code: explorerNextBaseCode(profiles, cfg),
    server_time: nowSec(), pages_scanned: int(d.pages_scanned), products_scanned: int(d.products_scanned),
    last_run_at: int(d.last_run_at), next_run_at: int(d.next_run_at), backoff_until: int(d.backoff_until),
    last_error: String(d.last_error || ''), last_sales_enrichment: isObj(d.last_sales_enrichment) ? d.last_sales_enrichment : {},
    bulk_import_rows: Array.isArray(d.last_bulk_import) ? d.last_bulk_import : [],
    audit: (d.audit || []).slice(-30),
    cache_state: 'live', from_cache: false, needs_refresh: false,
  };
}
async function explorerPublicFetch(svc, page = 1) {
  const urls = [
    `https://openapi.basalam.com/v1/products?page=${page}&per_page=20`,
    `https://basalam.com/search?page=${page}`,
  ];
  let lastCode = 0;
  for (const url of urls) {
    try {
      const res = await (svc.fetchImpl || fetch)(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } });
      lastCode = int(res?.status);
      if (!res?.ok) continue;
      const ct = String(res.headers?.get?.('content-type') || '');
      if (ct.includes('json')) {
        const j = await res.json().catch(() => null);
        const data = Array.isArray(j?.data) ? j.data : (Array.isArray(j) ? j : null);
        if (data) return { ok: true, rows: data, code: lastCode };
      } else {
        const html = await res.text().catch(() => '');
        const parsed = agentSnappParse(html);
        if (parsed.length) return { ok: true, rows: parsed, code: lastCode, html: true };
      }
    } catch { /* try next */ }
  }
  return { ok: false, rows: [], code: lastCode };
}
function explorerRowsFromPublic(rows) {
  const vendors = new Map();
  for (const r of rows || []) {
    if (!isObj(r)) continue;
    const vid = int(r.vendor_id ?? r.vendor?.id ?? r.shop_id ?? r.seller_id);
    if (vid <= 0) continue;
    const title = String(r.vendor?.name ?? r.vendor?.title ?? r.shop_name ?? r.title ?? '').trim();
    const cur = vendors.get(vid) || {
      vendor_id: vid, title: String(r.vendor?.name ?? r.vendor?.title ?? '') || `غرفهٔ ${vid}`,
      product_count: 0, sales_estimate: 0, sales_source: 'catalog_vendor_order_count',
      categories: [], state: 'pending', scores: {}, url: String(r.vendor?.url ?? r.url ?? ''),
      first_seen_product_title: title,
    };
    cur.product_count++;
    const catTitle = String(r.category?.title ?? r.category_name ?? '');
    if (catTitle && !cur.categories.some((c) => String(c.title ?? c) === catTitle)) cur.categories.push({ title: catTitle });
    const orders = int(r.orders_count ?? r.vendor?.orders_count ?? r.sales_count);
    if (orders > cur.sales_estimate) cur.sales_estimate = orders;
    vendors.set(vid, cur);
  }
  return [...vendors.values()];
}
async function explorerProbe(svc) {
  const fetched = await explorerPublicFetch(svc, 1);
  if (!fetched.ok) return { ok: false, error: 'پاسخِ ناموفق از کاتالوگ عمومی باسلام', http_code: fetched.code || 0, samples: [], row_count: 0, vendor_count: 0 };
  const vendors = explorerRowsFromPublic(fetched.rows);
  const samples = vendors.slice(0, 10).map((v) => ({
    proposed_profile_name: v.title, url: explorerStorefrontUrl(v), title: v.first_seen_product_title || v.title,
    vendor_id: v.vendor_id, sales_estimate: v.sales_estimate,
    sales_metric_label: 'عدد عمومی دقیق', sales_is_estimate: false,
    product_count: v.product_count, categories: v.categories, age_days: 0, active_score: 0,
  }));
  return { ok: true, http_code: fetched.code, row_count: fetched.rows.length, vendor_count: vendors.length, samples };
}
async function explorerTick(svc, source = 'manual', force = false) {
  void source; void force;
  const d = await explorerLoad(svc.store);
  const page = int(d.cursor?.seed) + 1;
  const fetched = await explorerPublicFetch(svc, page);
  if (!fetched.ok) {
    d.last_error = `HTTP ${fetched.code || 0}`;
    d.backoff_until = nowSec() + 60;
    await explorerSave(svc.store, d);
    return { ok: false, error: d.last_error, http_code: fetched.code || 0 };
  }
  const vendors = explorerRowsFromPublic(fetched.rows);
  const profiles = await allProfiles(svc);
  const ownIds = explorerOwnShopIds(await svc.store.loadConnections().catch(() => ({})));
  for (const v of vendors) {
    const key = String(v.vendor_id);
    const prev = d.vendors[key] || {};
    d.vendors[key] = {
      ...prev, ...v,
      product_count: Math.max(int(prev.product_count), int(v.product_count)),
      sales_estimate: Math.max(int(prev.sales_estimate), int(v.sales_estimate)),
      state: String(prev.state || 'pending'),
      assigned_code: int(prev.assigned_code), assigned_suffix: String(prev.assigned_suffix || ''),
      proposed_profile_name: String(prev.proposed_profile_name || v.title || ''),
      scores: { ...(isObj(prev.scores) ? prev.scores : {}) },
    };
  }
  d.pages_scanned = int(d.pages_scanned) + 1;
  d.products_scanned = int(d.products_scanned) + fetched.rows.length;
  d.cursor.seed = page;
  d.last_run_at = nowSec();
  d.next_run_at = nowSec() + clampInt(d.config.interval_sec ?? 1, 1, 86400, 1);
  d.last_error = '';
  explorerAssignMissingCodes(d, profiles, ownIds);
  explorerRefreshScores(d);
  await explorerSave(svc.store, d);
  await svc.store.writeJson('.third-party-shop-explorer-cache.json', { built_at: nowSec(), payload: await explorerComputeStatus(svc, d) }).catch(() => {});
  return { ok: true, page, scanned: fetched.rows.length, vendors_seen: vendors.length, pages_scanned: d.pages_scanned, products_scanned: d.products_scanned };
}
async function explorerFindProfile(profiles, vendorId, vendorRow) {
  for (const [pk, p] of Object.entries(profiles || {})) {
    if (!isObj(p)) continue;
    if (int(p.thirdPartyVendorId) === int(vendorId)) return pk;
    const url = String(p.url || '');
    if (url && int(vendorId) > 0 && url.includes(String(vendorId))) return pk;
    void vendorRow;
  }
  return '';
}
async function explorerApproveBulk(svc, vendorIds) {
  const ids = [...new Set((vendorIds || []).map((x) => int(x)).filter((x) => x > 0))].slice(0, 200);
  const d = await explorerLoad(svc.store);
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const ownIds = explorerOwnShopIds(cn);
  const profiles = await allProfiles(svc);
  explorerAssignMissingCodes(d, profiles, ownIds);
  const used = explorerProfileCodes(profiles, d.config);
  for (const v of Object.values(d.vendors)) if (int(v.assigned_code) > 0) used.add(int(v.assigned_code));
  let seqCode = explorerNextBaseCode(profiles, d.config);
  const results = []; let created = 0; let duplicates = 0;
  for (const vendorId of ids) {
    const key = String(vendorId);
    const v = d.vendors[key];
    if (!v) { results.push({ vendor_id: vendorId, ok: false, error: 'vendor_not_found' }); continue; }
    if (ownIds.has(vendorId)) { results.push({ vendor_id: vendorId, ok: false, error: 'own_basalam_shop' }); continue; }
    const existing = await explorerFindProfile(profiles, vendorId, v);
    if (existing) {
      d.vendors[key].state = 'approved';
      d.vendors[key].profile_key = existing;
      results.push({ vendor_id: vendorId, ok: true, duplicate: true, profile_key: existing });
      duplicates++;
      continue;
    }
    while (used.has(seqCode)) seqCode++;
    const code = seqCode; seqCode++; used.add(code);
    const suffix = explorerFormatSuffix(d.config, code);
    const profileName = String(v.proposed_profile_name || v.title || `غرفهٔ ${vendorId}`).trim();
    const baseUrl = explorerStorefrontUrl(v);
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}s4_bsl_vendor_id=${vendorId}`;
    const { profileKey } = await import('./compat/urls.mjs');
    const pk = profileKey(url);
    profiles[pk] = {
      url, name: profileName, pages: 0, pagType: 'next_selector', pagVal: '', selectors: {},
      extractionEngine: 'basalam_api', detailSelectors: [], gallery: { enabled: false },
      titleSuffix: suffix, priceMode: 'percent',
      priceVal: parseFloat(d.config.price_percent ?? 20) || 0,
      roundPrice: '1000', minPrice: 10000, useCustomCol: false, fullMode: false,
      products: [], productsOrder: [],
      syncConfig: { enabled: true, interval: 86400, lastRun: 0 },
      productSource: { mode: 'direct' },
      backendExtractWithDetail: true, detailExtractMode: 'two_stage',
      thirdPartyVendorId: vendorId, thirdPartyExplorer: true, explorerSendAllDestinations: true,
      createdAt: nowSec(), updatedAt: nowSec(),
    };
    d.vendors[key].state = 'approved';
    d.vendors[key].profile_key = pk;
    d.vendors[key].approved_at = nowSec();
    d.vendors[key].assigned_code = code;
    d.vendors[key].assigned_suffix = suffix;
    d.vendors[key].proposed_profile_name = profileName;
    d.audit.push({ at: nowSec(), action: 'approve', vendor_id: vendorId, profile_key: pk, profile_name: profileName, code, suffix, price_percent: parseFloat(d.config.price_percent ?? 20) || 0, all_destinations: true });
    results.push({ vendor_id: vendorId, ok: true, profile_key: pk, profile_name: profileName, code, suffix });
    created++;
  }
  if (Array.isArray(d.last_bulk_import)) {
    const byId = new Map(results.map((r) => [int(r.vendor_id), r]));
    d.last_bulk_import = d.last_bulk_import.map((row) => {
      const r = byId.get(int(row.vendor_id));
      if (r?.ok) return { ...row, state: r.duplicate ? 'duplicate' : 'approved', profile_key: r.profile_key || row.profile_key, assigned_code: r.code || row.assigned_code, assigned_suffix: r.suffix || row.assigned_suffix, proposed_profile_name: r.profile_name || row.proposed_profile_name, selectable: false };
      return row;
    });
  }
  if (created > 0) {
    try { await svc.store.saveProfilesGuarded(profiles); }
    catch { return { ok: false, error: 'profile_write_failed', results }; }
  }
  explorerAssignMissingCodes(d, await allProfiles(svc).catch(() => profiles), ownIds);
  d.audit = d.audit.slice(-300);
  const stateOk = await explorerSave(svc.store, d);
  return { ok: stateOk, selected: ids.length, created, duplicates, results, all_destinations: true };
}
function explorerImportEntries(text) {
  const out = []; const seen = new Set();
  const raw = String(text || '');
  const urlRe = /https?:\/\/[^\s"']*basalam\.com[^\s"']*/gi;
  let m;
  while ((m = urlRe.exec(raw)) !== null) {
    const url = m[0].replace(/[.,;)\]]+$/, '');
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  if (!out.length) {
    for (const line of raw.split(/[\r\n,;]+/)) {
      const t = line.trim();
      if (t) out.push(t);
    }
  }
  return out.slice(0, 200);
}
async function explorerImportLinks(svc, text, pricePercent = null, suffixPattern = null) {
  const entries = explorerImportEntries(text);
  if (!entries.length) return { ok: false, error: 'no_valid_basalam_shop_links', rows: [] };
  const d = await explorerLoad(svc.store);
  if (pricePercent !== null && Number.isFinite(pricePercent)) d.config.price_percent = Math.max(-99, Math.min(10000, pricePercent));
  if (suffixPattern !== null && String(suffixPattern).trim() !== '') d.config.suffix_pattern = String(suffixPattern).trim();
  const profiles = await allProfiles(svc);
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const ownIds = explorerOwnShopIds(cn);
  const rows = [];
  for (const entry of entries) {
    const urlMatch = /https?:\/\/[^\s"']+/i.exec(entry);
    const url = urlMatch ? urlMatch[0] : entry;
    let vendorId = 0;
    const numMatch = /\/(?:shop|vendor|vendors)\/(\d+)/i.exec(url) || /[?&](?:vendor_id|shop_id|id)=(\d+)/i.exec(url) || /(\d{5,})(?:[/?#]|$)/.exec(url);
    if (numMatch) vendorId = int(numMatch[1]);
    if (vendorId <= 0) {
      rows.push({ ok: false, url, vendor_id: 0, error: 'شناسهٔ غرفه در لینک یافت نشد', state: 'error', selectable: false });
      continue;
    }
    const known = d.vendors[String(vendorId)];
    const title = String(known?.title || '') || `غرفهٔ ${vendorId}`;
    const existing = await explorerFindProfile(profiles, vendorId, known || {});
    const isOwn = ownIds.has(vendorId);
    rows.push({
      ok: true, url, vendor_id: vendorId, title,
      proposed_profile_name: String(known?.proposed_profile_name || title),
      state: existing ? 'duplicate' : (isOwn ? 'own_shop' : 'ready'),
      selectable: !existing && !isOwn,
      profile_key: existing || '',
      assigned_code: int(known?.assigned_code) || 0,
      assigned_suffix: String(known?.assigned_suffix || ''),
      product_count: int(known?.product_count), sales_estimate: int(known?.sales_estimate),
    });
    if (!known) {
      d.vendors[String(vendorId)] = {
        vendor_id: vendorId, title, product_count: 0, sales_estimate: 0, sales_source: 'import',
        categories: [], state: 'pending', scores: {}, url,
      };
    }
  }
  explorerAssignMissingCodes(d, profiles, ownIds);
  for (const row of rows) {
    if (row.ok && int(row.vendor_id) > 0) {
      const v = d.vendors[String(row.vendor_id)];
      if (v) {
        row.assigned_code = int(v.assigned_code); row.assigned_suffix = String(v.assigned_suffix || '');
        row.proposed_profile_name = String(v.proposed_profile_name || row.proposed_profile_name);
      }
    }
  }
  d.last_bulk_import = rows;
  await explorerSave(svc.store, d);
  return {
    ok: true, rows,
    resolved: rows.filter((r) => r.ok).length,
    failed: rows.filter((r) => !r.ok).length,
    config: d.config,
  };
}

// ------------------------------------------------------------ selftest + suggest

async function selftestRun(svc) {
  const checks = [];
  const pass = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 200) });
  try {
    const cn = await svc.store.loadConnections().catch(() => ({}));
    pass('connections', isObj(cn) && Object.keys(cn).length >= 0, 'loadConnections');
  } catch (e) { pass('connections', false, e?.message); }
  try {
    const profiles = await allProfiles(svc);
    pass('profiles', isObj(profiles), `${Object.keys(profiles).length} پروفایل`);
  } catch (e) { pass('profiles', false, e?.message); }
  try {
    const providers = await aiProvidersLoad(svc.store);
    pass('ai_providers', isObj(providers), `${Object.keys(providers).length} ارائه‌دهنده`);
  } catch (e) { pass('ai_providers', false, e?.message); }
  try {
    const leaves = bslCatLeaves([]);
    pass('cat_helpers', Array.isArray(leaves), 'bslCatLeaves');
  } catch (e) { pass('cat_helpers', false, e?.message); }
  const ok = checks.every((c) => c.ok);
  return { ok, checks, version: LEGACY_VERSION, at: nowSec() };
}
async function suggestDetailSelectors(svc, q, fields) {
  const url = String(getParam(q, fields, 'url') || '');
  const kind = String(getParam(q, fields, 'kind') || 'detail');
  if (!url) return { ok: false, error: 'url لازم است' };
  const fetched = await selagentFetchPage(svc, url).catch(() => ({ ok: false, html: '' }));
  if (!fetched.ok || !fetched.html) return { ok: false, error: 'دریافت صفحه ناموفق', code: fetched.code || 0 };
  const map = selagentDomMap(fetched.html, kind === 'detail' ? 'detail' : 'list');
  const suggestions = {};
  if (kind === 'detail' || kind === 'list') {
    const top = map.candidates?.[0];
    if (top) suggestions.container = top.selector;
    suggestions._dom_map = map.candidates?.slice(0, 10) || [];
    suggestions._page_data = selagentPageData(fetched.html, url).slice(0, 30);
  }
  return { ok: true, url, kind, suggestions, serialized: map.serialized || '' };
}

// ------------------------------------------------------------ tasks + auto jobs handlers

async function tasksListPayload(svc) {
  const now = nowSec();
  const reg = tasksRegistry();
  const byKey = new Map(reg.map((r) => [r.key, r]));
  const order = await tasksOrder(svc.store);
  const rows = [];
  for (const key of order) {
    const def = byKey.get(key);
    if (!def) continue;
    const exists = await svc.store.readJsonRaw(def.file).then((v) => v !== null).catch(() => false);
    const p = exists ? await readProgress(svc.store, def.file) : {};
    const row = tasksBuildRow(key, def, p, now);
    if (row.state === 'idle' && !exists) continue;
    row.rank = rows.length + 1;
    rows.push(row);
  }
  // pipeline / extraction rows when services expose them
  const extra = [];
  try {
    if (svc.sync && typeof svc.sync.pipelineRows === 'function') {
      const pr = await svc.sync.pipelineRows(svc.store).catch(() => []);
      if (Array.isArray(pr)) extra.push(...pr);
    }
  } catch { /* ignore */ }
  try {
    // v10.818: per-profile backend extraction rows (each with its profile
    // name). When they exist, the aggregate 'extract' registry card (the
    // shared progress file) is dropped so extraction shows only split rows.
    if (svc.extract && typeof svc.extract.profileExtractionRows === 'function') {
      const er = await svc.extract.profileExtractionRows(now).catch(() => []);
      if (Array.isArray(er) && er.length) {
        extra.push(...er);
        for (let i = rows.length - 1; i >= 0; i--) {
          if (rows[i].key === 'extract') rows.splice(i, 1);
        }
        rows.forEach((r, i) => { r.rank = i + 1; });
      }
    }
  } catch { /* ignore */ }
  for (const r of extra) { r.rank = rows.length + 1; rows.push(r); }
  const jobsRaw = await autoLoadJobs(svc.store);
  const jobs = jobsRaw.map((j) => ({ ...j, next_label: autoNextRunLabel(j, now), due: autoJobDue(j, now) }));
  const running = rows.filter((r) => r.state === 'running').length;
  const stale = rows.filter((r) => r.state === 'stale').length;
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const resumeState = await svc.store.readJsonRaw('tasks_resume_all_state.json').catch(() => null);
  let extractConcurrency = 1; let extractRunning = 0;
  try {
    if (svc.extract && typeof svc.extract.taskConcurrency === 'function') extractConcurrency = svc.extract.taskConcurrency(cn);
    if (svc.extract && typeof svc.extract.parallelRunning === 'function') extractRunning = svc.extract.parallelRunning();
  } catch { /* ignore */ }
  return {
    ok: true, now, tasks: rows, jobs, running, stale,
    extract_task_concurrency: extractConcurrency,
    extract_running: extractRunning,
    cpu_guard: {
      enabled: !!cn.cpu_guard?.enabled,
      max_load: cn.cpu_guard?.max_load ?? null,
    },
    auto_resume_all_enabled: !Object.prototype.hasOwnProperty.call(cn, 'auto_resume_all_cron') || !!cn.auto_resume_all_cron,
    auto_resume_all_last: isObj(resumeState) ? (resumeState.last ?? null) : null,
    checkpoint_cleanup: { removed: 0 },
    stale_after: TASKS_STALE_SEC,
  };
}
async function tasksStop(svc, key) {
  if (key.startsWith('profile_sync_') || key.startsWith('profile_extract_')) {
    if (svc.extract && typeof svc.extract.profileTaskControl === 'function') {
      return svc.extract.profileTaskControl(key, 'stop');
    }
    if (svc.extract && typeof svc.extract.requestStop === 'function') {
      return svc.extract.requestStop(key);
    }
    return { ok: false, error: 'profile_task_not_found' };
  }
  const reg = tasksRegistry();
  const def = reg.find((r) => r.key === key);
  if (!def) return { ok: false, error: 'کارِ ناشناخته' };
  const sf = TASKS_STOP_FILES[key] || '';
  if (!sf) return { ok: false, error: 'این کار توقفِ دستی ندارد' };
  const stopAt = nowSec();
  if (key !== 'extract') await svc.requestStop(sf);
  const extractStops = [];
  if (key === 'manual_sync') {
    await svc.requestStop('bsl_stop_signal.json');
    await svc.requestStop('woo_stop_signal.json');
    try {
      if (svc.extract && typeof svc.extract.stopManualSyncProfileWorkers === 'function') {
        extractStops.push(...(await svc.extract.stopManualSyncProfileWorkers()));
      }
    } catch { /* ignore */ }
  } else if (key === 'extract') {
    try {
      if (svc.extract && typeof svc.extract.stopActiveRows === 'function') {
        extractStops.push(...(await svc.extract.stopActiveRows()));
      }
    } catch { /* ignore */ }
  }
  void stopAt;
  return { ok: true, stopped: key, extraction_stop: extractStops };
}
async function tasksResume(svc, key, q, fields) {
  const reg = tasksRegistry();
  const def = reg.find((r) => r.key === key);
  if (!def) return { ok: false, error: 'کارِ ناشناخته' };
  const p = await readProgress(svc.store, def.file);
  const resumeUrl = tasksResumeUrl(key, def, p);
  const cn = await svc.store.loadConnections().catch(() => ({}));
  const started = { ok: true, resumed: key, resume_url: resumeUrl };
  try {
    if (key === 'ai_test') {
      const started2 = await startBackground(svc, 'ai_test', () => aiRunTestBackground(svc, {
        per: clampInt(getParam(q, fields, 'per_provider') || 50, 1, 500, 50),
        conc: clampInt(getParam(q, fields, 'conc') || 4, 1, 16, 4),
        delay: clampInt(getParam(q, fields, 'delay') || 120, 0, 60000, 120),
        nonchat: truthy(getParam(q, fields, 'nonchat')),
        msg: getParam(q, fields, 'msg') || 'سلام',
        cat: getParam(q, fields, 'cat') || 'ادو پرفیوم',
        q, fields,
      }));
      started.started = started2;
    } else if (key === 'dedup') {
      const target = String(p.target || getParam(q, fields, 'target') || '');
      if (target === 'woo' || target === 'bsl') {
        const mode = String(p.mode || 'scan') === 'delete' ? 'delete' : 'scan';
        const cfg = dedupCfg(cn);
        const cp = isObj(p.checkpoint) ? p.checkpoint : null;
        started.started = await startBackground(svc, 'dedup', () => dedupRun(svc, cn, target, cfg, mode, cp));
      }
    } else if (key === 'catfix') {
      started.started = await startBackground(svc, 'catfix', () => catfixRun(svc, {
        mode: String(p.mode || 'ai_text'), quorum: int(p.quorum) || 2, productId: int(p.product_id),
        allVendors: !!p.all_vendors, useLearn: p.use_learn !== false, vendorId: int(p.vendor_id),
      }, isObj(p.checkpoint) ? p.checkpoint : null));
    } else if (key === 'agent') {
      started.started = await startBackground(svc, 'agent', () => agentRun(svc, {
        mode: String(p.mode || 'dry'), task: String(p.task || ''), model: String(p.model || ''),
      }));
    } else if (key === 'selagent') {
      started.started = await startBackground(svc, 'selagent', () => selagentRun(svc, {
        kind: String(p.kind || 'list'), url: String(p.url || ''), listUrl: String(p.list_url || ''),
        model: String(p.model || ''), pk: String(p.pk || ''),
      }));
    } else if (key === 'recon') {
      started.started = await startBackground(svc, 'recon', () => reconRun(svc, {
        target: String(p.target || 'woo'), apply: !!p.apply, mode: String(p.mode || ''),
        fixPrice: p.fix_price !== false, allProfiles: !!p.all_profiles,
        allVendors: !!p.all_vendors, vendorId: int(p.vendor_id),
      }, isObj(p.checkpoint) ? p.checkpoint : null));
    } else if (key === 'aicontent') {
      started.started = await startBackground(svc, 'aicontent', () => aicontentRun(svc, { limit: clampInt(p.limit || 8, 1, 80, 8) }));
    } else if (key === 'bulkedit') {
      const cp2 = isObj(p.checkpoint) ? p.checkpoint : null;
      if (cp2) started.started = await startBackground(svc, 'bulkedit', () => bulkEditRun(svc, { checkpoint: cp2 }));
    } else if (key === 'suffix') {
      started.started = await startBackground(svc, 'suffix', () => suffixReport(svc, cn, String(p.target || 'woo'), isObj(p.checkpoint) ? p.checkpoint : null));
    } else if (key === 'photofix') {
      started.started = await startBackground(svc, 'photofix', () => photoFixRun(svc, cn, { dry: !!p.dry, profile: String(p.profile || ''), notify: !!p.notify }, isObj(p.checkpoint) ? p.checkpoint : null));
    } else {
      started.started = false;
      started.note = 'resume_url_returned_only';
    }
  } catch (e) {
    started.ok = false; started.error = String(e?.message || e);
  }
  return started;
}
async function autoJobsTick(svc) {
  const now = nowSec();
  const jobs = await autoLoadJobs(svc.store);
  const due = jobs.filter((j) => autoJobDue(j, now));
  for (const job of due) {
    await autoRunJob(svc, job).catch(() => {});
  }
  return { ok: true, due: due.length };
}
async function autoRunJob(svc, job) {
  const key = `autojob:${job.id}`;
  if (svc.running.has(key)) return { ok: false, running: true };
  const run = async () => {
    const jobs = await autoLoadJobs(svc.store).catch(() => []);
    const idx = jobs.findIndex((j) => j.id === job.id);
    const cur = idx >= 0 ? jobs[idx] : job;
    let result = null; let okRun = false; let msg = '';
    try {
      result = await agentRun(svc, { mode: cur.mode, task: cur.prompt, model: cur.model });
      okRun = !!result?.ok;
      msg = String(result?.summary || '').slice(0, 300);
      if (idx >= 0) {
        jobs[idx] = {
          ...jobs[idx], last_run: nowSec(), last_ok: okRun, last_msg: msg,
          runs: int(jobs[idx].runs) + 1,
          fails: int(jobs[idx].fails) + (okRun ? 0 : 1),
          changes: int(jobs[idx].changes) + int(result?.changes),
        };
        await autoSaveJobs(svc.store, jobs).catch(() => {});
      }
    } catch (e) {
      msg = String(e?.message || e).slice(0, 300);
      if (idx >= 0) {
        jobs[idx] = { ...jobs[idx], last_run: nowSec(), last_ok: false, last_msg: msg, runs: int(jobs[idx].runs) + 1, fails: int(jobs[idx].fails) + 1 };
        await autoSaveJobs(svc.store, jobs).catch(() => {});
      }
    }
    return { ok: okRun, result, msg };
  };
  const started = await startBackground(svc, key, run);
  return { ok: started, started: true, job: job.id };
}
async function autoJobSave(svc, q, fields) {
  const jobs = await autoLoadJobs(svc.store);
  const idRaw = String(getParam(q, fields, 'id') || '').trim();
  const id = idRaw !== '' ? idRaw : `job_${nowSec().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  const row = autoNormalizeJob({
    id,
    title: getParam(q, fields, 'title') || 'بی‌نام',
    prompt: getParam(q, fields, 'prompt'),
    mode: getParam(q, fields, 'mode') || 'dry',
    every: clampInt(getParam(q, fields, 'every') || 1440, 5, 10080, 1440),
    enabled: truthy(getParam(q, fields, 'enabled')),
    model: getParam(q, fields, 'model'),
  });
  const idx = jobs.findIndex((j) => j.id === id);
  if (idx >= 0) {
    row.created = jobs[idx].created;
    row.last_run = jobs[idx].last_run;
    row.last_ok = jobs[idx].last_ok;
    row.last_msg = jobs[idx].last_msg;
    row.runs = jobs[idx].runs; row.fails = jobs[idx].fails; row.changes = jobs[idx].changes;
    jobs[idx] = row;
  } else jobs.push(row);
  await autoSaveJobs(svc.store, jobs);
  return { ok: true, job: row };
}

// ------------------------------------------------------------ HTTP dispatch (GET)

export async function handleAiGet(svc, notifier, q, res) {
  void notifier;
  try {
    const store = svc.store;
    // UI sometimes sends ?action=name — expose it as a bare key.
    if (q.has('action') && !q.has(String(q.get('action')))) q.set(String(q.get('action')), '1');
    // --- AI providers / keys / tests / candidates / votes / daily
    if (has(q, 'ai_providers_status')) {
      const providers = await aiProvidersLoad(store);
      const keyState = await aiKeyStateLoad(store);
      const payload = await buildProvidersStatus(svc, providers, keyState).catch(() => ({ ok: false, error: 'providers_status_failed' }));
      return sendJson(res, payload);
    }
    if (has(q, 'ai_export_providers')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      return sendJson(res, { ok: true, version: LEGACY_VERSION, providers });
    }
    if (has(q, 'ai_model_index')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const index = {};
      for (const preset of Object.values(aiProviderPresets())) {
        const norm = aiNormalizeProviders({ [preset.id]: { name: preset.name, dialect: preset.dialect, endpoint: preset.url || preset.endpoint, enabled: true, models: (preset.models || []).map((m) => ({ id: m.id, name: m.name, context: m.context || m.context_length || m.max_input_tokens || 0, output: m.output || m.max_output_tokens || 0 })) } });
        const arr = norm[preset.id]?.models || [];
        index[preset.id] = arr.map((m) => ({ id: m.id, name: m.name || m.id, context: m.context || 0, output: m.output || 0 }));
      }
      // merge live providers lightly
      for (const [pid, prov] of Object.entries(providers || {})) {
        if (!index[pid]) index[pid] = (prov.models || []).map((m) => ({ id: m.id, name: m.name || m.id, context: m.context || 0, output: m.output || 0 }));
      }
      return sendJson(res, { ok: true, version: LEGACY_VERSION, index, free_models: AI_FREE_MODELS });
    }
    if (has(q, 'ai_stats')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const keyState = await aiKeyStateLoad(store).catch(() => ({}));
      const stats = {};
      let totalModels = 0; let totalKeys = 0; let healthyKeys = 0; let testedModels = 0; let okModels = 0;
      for (const [pid, prov] of Object.entries(providers || {})) {
        const models = Array.isArray(prov.models) ? prov.models : [];
        totalModels += models.length;
        const keys = aiProviderKeys(prov);
        totalKeys += keys.length;
        healthyKeys += aiHealthyKeyCount(prov, pid, keyState);
        for (const m of models) {
          if (m.testedAt || m.testDetails?.testedAt) testedModels++;
          if (m.testDetails?.status === 'ok') okModels++;
        }
        stats[pid] = { models: models.length, keys: keys.length, healthy_keys: aiHealthyKeyCount(prov, pid, keyState) };
      }
      return sendJson(res, {
        ok: true, version: LEGACY_VERSION, providers: stats,
        totals: { providers: Object.keys(providers).length, models: totalModels, keys: totalKeys, healthy_keys: healthyKeys, tested_models: testedModels, ok_models: okModels },
        tags: AI_MODEL_TAGS, tasks: AI_TASK_CATALOG, intervals: AI_AUTO_INTERVALS, provider_info: AI_PROVIDER_INFO,
      });
    }
    if (has(q, 'ai_daily_status')) {
      return sendJson(res, await aiDailyStatus(svc));
    }
    if (has(q, 'ai_test_detail')) {
      const provider = String(getParam(q, null, 'provider'));
      const model = String(getParam(q, null, 'model'));
      const keyId = String(getParam(q, null, 'key') || getParam(q, null, 'key_id') || '');
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider] || null;
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      const row = aiFindModelRow(prov, model);
      if (!row) return sendJson(res, { ok: false, error: 'model_not_found' });
      const detail = isObj(row.testDetails) ? row.testDetails : {};
      const keyTests = isObj(detail.keyTests) ? detail.keyTests : {};
      const hit = keyTests[keyId] || Object.values(keyTests)[0] || detail;
      return sendJson(res, {
        ok: true, provider, model: row.id || model, key_id: keyId || '',
        tested_at: detail.testedAt || row.testedAt || 0,
        status: hit.status || detail.status || '',
        latency_ms: hit.latencyMs ?? detail.latencyMs ?? null,
        test_message: hit.testMsg || detail.testMsg || '',
        response: hit.response || detail.response || '',
        cat_response: hit.catResponse || detail.catResponse || '',
        cat_tested_at: detail.catTestedAt || 0,
        cat_ok: !!aiModelHasProperCatAnswer(row),
        proper: !!aiModelIsProperInLatestTest(row),
        error: hit.error || detail.error || '',
        billing_issue: hit.billingIssue || detail.billingIssue || '',
        detail,
      });
    }
    if (has(q, 'ai_test_start')) {
      if (svc.running.has('ai_test')) return sendJson(res, { ok: false, running: true, error: 'تستِ مدل‌ها هنوز در حال اجراست — اجرای موازی ساخته نشد' });
      const per = clampInt(getParam(q, null, 'per_provider') || 50, 1, 500, 50);
      const conc = clampInt(getParam(q, null, 'conc') || 4, 1, 16, 4);
      const delay = clampInt(getParam(q, null, 'delay') || 120, 0, 60000, 120);
      const nonchat = truthy(getParam(q, null, 'nonchat'));
      const msg = getParam(q, null, 'msg') || 'سلام';
      const cat = getParam(q, null, 'cat') || 'ادو پرفیوم';
      const started = await startBackground(svc, 'ai_test', () => aiRunTestBackground(svc, { per, conc, delay, nonchat, msg, cat, q, fields: null }));
      if (!started) return sendJson(res, { ok: false, running: true, error: 'تستِ مدل‌ها هنوز در حال اجراست — اجرای موازی ساخته نشد' });
      return sendJson(res, { ok: true, started: true });
    }
    if (has(q, 'ai_test_all')) {
      const per = clampInt(getParam(q, null, 'per_provider') || 50, 1, 500, 50);
      const conc = clampInt(getParam(q, null, 'conc') || 4, 1, 16, 4);
      const delay = clampInt(getParam(q, null, 'delay') || 120, 0, 60000, 120);
      const nonchat = truthy(getParam(q, null, 'nonchat'));
      const msg = getParam(q, null, 'msg') || 'سلام';
      const cat = getParam(q, null, 'cat') || 'ادو پرفیوم';
      const started = await startBackground(svc, 'ai_test', () => aiRunTestBackground(svc, { per, conc, delay, nonchat, msg, cat, q, fields: null }));
      if (!started) return sendJson(res, { ok: false, already: true, error: 'آزمون دیگری در حال اجرا است' });
      return sendJson(res, { ok: true, started: true });
    }
    if (has(q, 'ai_test_status')) {
      const st = await statusPayload(store, AI_TEST_STATE_FILE, q, AI_TEST_STALL_SEC);
      st.test_stats = null;
      return sendJson(res, st);
    }
    if (has(q, 'ai_test_stop') || has(q, 'ai_test_unstick')) {
      if (has(q, 'ai_test_unstick')) {
        await svc.store.withLock(AI_TEST_STATE_FILE, async () => {
          const st = await readProgress(store, AI_TEST_STATE_FILE);
          st.running = false; st.done = true; st.stalled = true; st.ts = nowSec();
          await writeProgress(svc.store, AI_TEST_STATE_FILE, st).catch(() => {});
        }).catch(() => {});
      } else {
        await svc.requestStop(AI_TEST_STOP_FILE);
      }
      return sendJson(res, { ok: true, stopped: true });
    }
    if (has(q, 'ai_candidates')) {
      const t = String(getParam(q, null, 'task'));
      const list = await aiCandidatesList(store).catch(() => []);
      return sendJson(res, { ok: true, task: t || null, candidates: list, version: LEGACY_VERSION });
    }
    if (has(q, 'ai_candidates_category')) {
      return sendJson(res, { ok: true, candidates: await aiCandidatesList(store).catch(() => []), version: LEGACY_VERSION });
    }
    if (has(q, 'ai_candidates_reply')) {
      return sendJson(res, { ok: true, candidates: await aiCandidatesList(store).catch(() => []), version: LEGACY_VERSION });
    }
    if (has(q, 'ai_rerank_master_now')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const keyState = await trueKeyStateLoadV(store).catch(() => ({}));
      void keyState;
      const cn = await store.loadConnections().catch(() => ({}));
      const result = await aiAutoSelectMasterAndFallbacks(store).catch(() => ({ ok: false }));
      void result;
      return sendJson(res, { ok: true, master: result?.master ?? '', fallbacks: result?.fallbacks ?? [], changed: !!result?.changed });
    }
    if (has(q, 'ai_probe')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const providerId = String(getParam(q, null, 'provider') || '');
      const prov = providerId ? providers[providerId] : null;
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      const models = (prov.models || []).filter((m) => !aiNonChatModel(m));
      const ids = models.map((m) => m.id).slice(0, 120);
      return sendJson(res, {
        ok: true, provider: providerId,
        dialect: aiDetectProviderDialect(prov),
        endpoint: aiProviderEndpoint(prov),
        models: ids, count: ids.length,
        net: aiNetCfg(cn),
        free_models: AI_FREE_MODELS,
      });
    }
    if (has(q, 'ai_feedback_fix')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const result = aiRepairProvidersConfig(providers, cn);
      return sendJson(res, { ok: true, repaired: result?.repaired ?? false, changed: result?.changed ?? false });
    }
    if (has(q, 'ai_generate_product_content')) {
      const url = String(getParam(q, null, 'url') || '');
      const product = String(getParam(q, null, 'product') || '').trim();
      const title = String(getParam(q, null, 'title') || '');
      if (!url && !product && !title) return sendJson(res, { ok: false, error: 'محصول مشخص نشده است' });
      let row = null;
      if (url) {
        const profiles = await allProfiles(svc).catch(() => ({}));
        const pk = productKey(url);
        row = profiles[pk] || null;
        if (!row) {
          for (const prof of Object.values(profiles)) {
            const hit = profileOrderedProducts(prof).find((p) => String(p.link || p.url || '') === url);
            if (hit) { row = hit; break; }
          }
        } else row = row.products?.[0] || row;
      }
      const item = row && isObj(row) ? row : { title: title || product, url };
      const resGen = await aiGenerateProductDescriptionAndCategory(svc, item, cnSafe(await store.loadConnections().catch(() => ({})))).catch(() => null);
      return sendJson(res, { ok: !!resGen, result: resGen });
    }
    if (has(q, 'ai_content_auto_status')) {
      return sendJson(res, await statusPayload(store, AICONTENT_PROGRESS_FILE, q, 300));
    }
    if (has(q, 'ai_content_auto_run')) {
      const limit = clampInt(getParam(q, null, 'limit') || 8, 1, 80, 8);
      const started = await startBackground(svc, 'aicontent', () => aicontentRun(svc, { limit, q, fields: null }));
      return sendJson(res, { ok: true, started });
    }
    if (has(q, 'ai_category')) {
      const store2 = svc.store;
      const cn = await store2.loadConnections().catch(() => ({}));
      const { items, shop } = await loadBslLeaves(svc, cn, null);
      const title = String(getParam(q, null, 'title') || '');
      let learned = null;
      try { learned = await catLearnLookup(store2, title).catch(() => null); } catch { learned = null; }
      const auto = autoMatchBslCategory(title, items);
      const single = findLeafCategory(items, title);
      return sendJson(res, {
        ok: true, title,
        learned, auto_match: auto ? { id: auto.id, title: auto.title || auto.name } : null,
        leaf: single ? { id: single.id, title: single.title || single.name } : null,
        leaves: items.length, shop_vendor: shop ? int(shop.vendor_id) : 0,
      });
    }
    // --- auto reply
    if (has(q, 'ar_chat')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const vid = int(getParam(q, null, 'vendor_id'));
      const chatId = String(getParam(q, null, 'chat_id') || '');
      const shop = vid > 0 ? (await shopByVendor(cn, vid).catch(() => null)) : await defaultShop(cn);
      if (!shop) return sendJson(res, { ok: false, error: 'غرفه یافت نشد' });
      const token = String(shop.token || '');
      let msgs = [];
      let conversation = null;
      try {
        if (chatId) {
          const r = await bslFetchChatMessages(cn, token, chatId).catch(() => null);
          msgs = Array.isArray(r?.messages) ? r.messages : (Array.isArray(r) ? r : []);
          conversation = r?.conversation || null;
        }
      } catch { /* ignore */ }
      if (!msgs.length) {
        try {
          const list = await bslChatsList(cn, { limit: 30 }).catch(() => []);
          const chats = Array.isArray(list) ? list : (list?.chats || []);
          const found = chats.find((c) => String(c.id || c.chat_id || '') === chatId);
          if (found) conversation = found;
        } catch { /* ignore */ }
      }
      const norm = conversation ? bslNormalizeChat(conversation, shop) : null;
      return sendJson(res, { ok: true, vendor_id: int(shop.vendor_id), shop_name: String(shop.shop_name || ''), chat_id: chatId, messages: msgs, conversation: norm });
    }
    if (has(q, 'ar_log')) {
      const log = await arLogRead(store).catch(() => []);
      return sendJson(res, { ok: true, log: log.slice(0, 200) });
    }
    if (has(q, 'ar_rules')) {
      const rules = await arLoadRules(store).catch(() => arDefaultRules());
      const cfg = arCfg(await store.loadConnections().catch(() => ({})));
      return sendJson(res, { ok: true, rules, cfg });
    }
    if (has(q, 'ar_run')) {
      const vendorId = int(getParam(q, null, 'vendor_id'));
      const dry = truthy(getParam(q, null, 'dry'));
      const started = await startBackground(svc, 'autoreply', () => autoReplyRun(svc, { vendorId: vendorId > 0 ? vendorId : undefined, dry, silent: truthy(getParam(q, null, 'silent')) }));
      return sendJson(res, { ok: true, started });
    }
    if (has(q, 'ar_test')) {
      const text = String(getParam(q, null, 'text') || '');
      const rules = await arLoadRules(store).catch(() => arDefaultRules());
      const hit = text ? arPickRule(rules, text) : null;
      const state = await arLoadState(store).catch(() => ({}));
      return sendJson(res, { ok: true, match: hit ? { rule: hit.rule, reply: arRenderRuleReply(hit.reply, { product_title: String(getParam(q, null, 'product') || ''), product_url: String(getParam(q, null, 'url') || '') }) } : null, daily_count: arDailyCount(state), today: digestTodayKey() });
    }
    if (has(q, 'digest')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const payload = await digestHandler(svc, q, null).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      void cn;
      return sendJson(res, payload);
    }
    // --- tasks / auto jobs
    if (has(q, 'tasks_list')) {
      return sendJson(res, await tasksListPayload(svc));
    }
    if (has(q, 'tasks_stop')) {
      const key = String(getParam(q, null, 'key') || getParam(q, null, 'task') || '');
      return sendJson(res, await tasksStop(svc, key));
    }
    if (has(q, 'tasks_stop_all')) {
      const reg = tasksRegistry();
      const stopped = [];
      for (const def of reg) {
        const sf = TASKS_STOP_FILES[def.key] || '';
        if (sf) { await svc.requestStop(sf).catch(() => {}); stopped.push(def.key); }
      }
      await store.writeJson('tasks_stop_all_last.json', { at: nowSec(), stopped }).catch(() => {});
      return sendJson(res, { ok: true, stopped });
    }
    if (has(q, 'tasks_stop_all_status')) {
      const last = await store.readJsonRaw('tasks_stop_all_last.json').catch(() => null);
      return sendJson(res, { ok: true, last: isObj(last) ? last : null });
    }
    if (has(q, 'tasks_order')) {
      return sendJson(res, { ok: true, order: await tasksOrder(store) });
    }
    if (has(q, 'tasks_reorder')) {
      const raw = String(getParam(q, null, 'order') || '');
      let list = null;
      try { list = JSON.parse(raw); } catch { list = null; }
      if (!Array.isArray(list)) list = raw.split(',').map((s) => s.trim()).filter(Boolean);
      const regKeys = new Set(tasksRegistry().map((r) => r.key));
      const cleaned = list.filter((k) => regKeys.has(String(k)));
      const order = [...cleaned, ...tasksRegistry().map((r) => r.key).filter((k) => !cleaned.includes(k))];
      await store.writeJson('tasks_order.json', { order, at: nowSec() }).catch(() => {});
      return sendJson(res, { ok: true, order });
    }
    if (has(q, 'tasks_clear')) {
      const key = String(getParam(q, null, 'key') || getParam(q, null, 'task') || '');
      const reg = tasksRegistry();
      const def = reg.find((r) => r.key === key);
      if (!def) return sendJson(res, { ok: false, error: 'کارِ ناشناخته' });
      await svc.clearStop(TASKS_STOP_FILES[key] || '__none__').catch(() => {});
      await deleteFile(store, def.file).catch(() => {});
      return sendJson(res, { ok: true, cleared: key });
    }
    if (has(q, 'tasks_auto_resume_toggle')) {
      const on = truthy(getParam(q, null, 'on')) || truthy(getParam(q, null, 'enabled'));
      let saved = false;
      await store.withLock('connections.json', async () => {
        const cn = await store.loadConnections().catch(() => ({}));
        cn.auto_resume_all_cron = !!on;
        saved = await store.saveConnections(cn).then(() => true).catch(() => false);
      });
      return sendJson(res, { ok: saved, auto_resume_all_enabled: !!on });
    }
    if (has(q, 'tasks_resume')) {
      const key = String(getParam(q, null, 'key') || getParam(q, null, 'task') || '');
      return sendJson(res, await tasksResume(svc, key, q, null));
    }
    if (has(q, 'tasks_resume_all')) {
      const reg = tasksRegistry();
      const resumed = [];
      for (const def of reg) {
        const r = await tasksResume(svc, def.key, q, null).catch(() => null);
        if (r?.started) resumed.push(def.key);
      }
      await store.writeJson('tasks_resume_all_state.json', { last: { at: nowSec(), resumed }, at: nowSec() }).catch(() => {});
      return sendJson(res, { ok: true, resumed, count: resumed.length });
    }
    if (has(q, 'auto_catalog')) {
      return sendJson(res, {
        ok: true, jobs: await autoLoadJobs(store),
        intervals: Object.entries(AI_AUTO_INTERVALS).map(([m, label]) => ({ m: int(m), label: String(label) })),
        tasks: AI_TASK_CATALOG, version: LEGACY_VERSION,
      });
    }
    if (has(q, 'auto_jobs')) {
      const jobs = await autoLoadJobs(store).catch(() => []);
      const now = nowSec();
      return sendJson(res, { ok: true, jobs: jobs.map((j) => ({ ...j, next_label: autoNextRunLabel(j, now), due: autoJobDue(j, now) })) });
    }
    if (has(q, 'auto_log')) {
      const jobs = await autoLoadJobs(store).catch(() => []);
      return sendJson(res, { ok: true, log: jobs.map((j) => ({ id: j.id, title: j.title, last_run: j.last_run, last_ok: j.last_ok, last_msg: j.last_msg, runs: j.runs })) });
    }
    if (has(q, 'auto_log_clear')) {
      const jobs = await autoLoadJobs(store).catch(() => []);
      const cleared = jobs.map((j) => ({ ...j, last_run: 0, last_ok: null, last_msg: '', runs: 0, fails: 0, changes: 0 }));
      await autoSaveJobs(store, cleared).catch(() => {});
      return sendJson(res, { ok: true, cleared: cleared.length });
    }
    if (has(q, 'auto_run_now')) {
      const id = String(getParam(q, null, 'id') || getParam(q, null, 'job') || '');
      const jobs = await autoLoadJobs(store).catch(() => []);
      const job = jobs.find((j) => j.id === id);
      if (!job) return sendJson(res, { ok: false, error: 'وظیفه یافت نشد' });
      const r = await autoRunJob(svc, job);
      return sendJson(res, { ok: true, ...r });
    }
    if (has(q, 'auto_save')) {
      return sendJson(res, await autoJobSave(svc, q, null));
    }
    if (has(q, 'auto_delete')) {
      const id = String(getParam(q, null, 'id') || '');
      let jobs = await autoLoadJobs(store).catch(() => []);
      const before = jobs.length;
      jobs = jobs.filter((j) => j.id !== id);
      await autoSaveJobs(store, jobs).catch(() => {});
      return sendJson(res, { ok: jobs.length < before, deleted: id });
    }
    if (has(q, 'auto_toggle')) {
      const id = String(getParam(q, null, 'id') || '');
      let jobs = await autoLoadJobs(store).catch(() => []);
      const j = jobs.find((x) => x.id === id);
      if (!j) return sendJson(res, { ok: false, error: 'وظیفه یافت نشد' });
      j.enabled = !j.enabled;
      await autoSaveJobs(store, jobs).catch(() => {});
      return sendJson(res, { ok: true, job: j });
    }
    if (has(q, 'auto_tick')) {
      const r = await autoJobsTick(svc).catch(() => ({ ok: false }));
      return sendJson(res, r);
    }
    // --- aicontent
    if (has(q, 'aicontent_start')) {
      const limit = clampInt(getParam(q, null, 'limit') || 8, 1, 80, 8);
      const started = await startBackground(svc, 'aicontent', () => aicontentRun(svc, { limit, q, fields: null }));
      return sendJson(res, { ok: true, started, already: !started });
    }
    if (has(q, 'aicontent_status')) return sendJson(res, await statusPayload(store, AICONTENT_PROGRESS_FILE, q, 300));
    if (has(q, 'aicontent_result')) {
      const r = await readProgress(store, AICONTENT_RESULT_FILE);
      return sendJson(res, { ok: true, result: r });
    }
    if (has(q, 'aicontent_items')) {
      const items = await store.readJsonRaw(AICONTENT_ITEMS_FILE).catch(() => null);
      return sendJson(res, { ok: true, items: Array.isArray(items) ? items : [] });
    }
    if (has(q, 'aicontent_stop')) { await svc.requestStop(AICONTENT_STOP_FILE); return sendJson(res, { ok: true, stopped: true }); }
    // --- dedup
    if (has(q, 'dedup_start')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const target = String(getParam(q, null, 'target') || 'woo');
      const cfg = dedupCfg(cn);
      const mode = String(getParam(q, null, 'mode') || 'scan') === 'delete' ? 'delete' : 'scan';
      const started = await startBackground(svc, 'dedup', () => dedupRun(svc, cn, target, cfg, mode, null));
      return sendJson(res, { ok: true, started, already: !started });
    }
    if (has(q, 'dedup_status')) return sendJson(res, await statusPayload(store, DEDUP_PROGRESS_FILE, q, 300));
    if (has(q, 'dedup_result')) {
      const r = await readProgress(store, DEDUP_RESULT_FILE);
      return sendJson(res, { ok: true, result: r, groups: Array.isArray(r.groups) ? r.groups : [] });
    }
    if (has(q, 'dedup_stop')) { await svc.requestStop(DEDUP_STOP_FILE); return sendJson(res, { ok: true, stopped: true }); }
    if (has(q, 'dedup_cfg')) {
      const cn = await store.loadConnections().catch(() => ({}));
      return sendJson(res, { ok: true, cfg: dedupCfg(cn), defaults: dedupDefaultCfg() });
    }
    // --- catfix / catprompt
    if (has(q, 'catfix_start')) {
      const mode = String(getParam(q, null, 'mode') || 'ai_text');
      let cp = null;
      try { const raw = getParam(q, null, 'checkpoint'); if (raw) cp = JSON.parse(raw); } catch { cp = null; }
      const started = await startBackground(svc, 'catfix', () => catfixRun(svc, {
        mode, quorum: clampInt(getParam(q, null, 'quorum') || 2, 2, 5, 2),
        productId: int(getParam(q, null, 'product_id')), allVendors: truthy(getParam(q, null, 'all_vendors')),
        useLearn: !truthy(getParam(q, null, 'no_learn')), vendorId: int(getParam(q, null, 'vendor_id')),
      }, isObj(cp) ? cp : null));
      return sendJson(res, { ok: true, started, already: !started });
    }
    if (has(q, 'catfix_status')) return sendJson(res, await statusPayload(store, CATFIX_PROGRESS_FILE, q, 300));
    if (has(q, 'catfix_result')) {
      const r = await readProgress(store, CATFIX_RESULT_FILE);
      return sendJson(res, { ok: true, result: r });
    }
    if (has(q, 'catfix_stop')) { await svc.requestStop(CATFIX_STOP_FILE); return sendJson(res, { ok: true, stopped: true }); }
    if (has(q, 'catprompt')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const prompt = await catPromptLoad(store).catch(() => null);
      return sendJson(res, { ok: true, prompt, floor: catPromptFloor(cn) });
    }
    if (has(q, 'catlearn_import')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const raw = String(getParam(q, null, 'data') || getParam(q, null, 'json') || '');
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
      if (!isObj(data)) return sendJson(res, { ok: false, error: 'دادهٔ JSON نامعتبر است' });
      let imported = 0;
      for (const [k, v] of Object.entries(data)) {
        const title = String(isObj(v) ? (v.title || k) : k);
        const catId = int(isObj(v) ? (v.category_id ?? v.id) : v);
        if (title && catId > 0) { await catLearnRecord(store, title, catId).catch(() => {}); imported++; }
      }
      void cn;
      return sendJson(res, { ok: true, imported });
    }
    // --- agent / selagent
    if (has(q, 'agent_start')) {
      const mode = String(getParam(q, null, 'mode') || 'dry');
      const task = String(getParam(q, null, 'task') || '');
      const model = String(getParam(q, null, 'model') || '');
      const started = await startBackground(svc, 'agent', () => agentRun(svc, { mode, task, model }));
      return sendJson(res, { ok: true, started, already: !started });
    }
    if (has(q, 'agent_status')) return sendJson(res, await statusPayload(store, AGENT_PROGRESS_FILE, q, 300));
    if (has(q, 'agent_result')) {
      const r = await readProgress(store, AGENT_RESULT_FILE);
      return sendJson(res, { ok: true, result: r });
    }
    if (has(q, 'agent_stop')) { await svc.requestStop(AGENT_STOP_FILE); return sendJson(res, { ok: true, stopped: true }); }
    if (has(q, 'agent_model_check')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const cfg = await aiActiveConfig(store).catch(() => ({ provider: null, model: '' }));
      return sendJson(res, { ok: !!cfg.provider, provider: cfg.provider || null, model: cfg.model || '', ai_configured: !!cfg.provider });
    }
    if (has(q, 'agent_tools')) {
      return sendJson(res, { ok: true, tools: agentToolSpecs() });
    }
    if (has(q, 'selagent_start')) {
      const kind = String(getParam(q, null, 'kind') || 'list');
      const url = String(getParam(q, null, 'url') || '');
      const listUrl = String(getParam(q, null, 'list_url') || getParam(q, null, 'listUrl') || '');
      const model = String(getParam(q, null, 'model') || '');
      const pk = String(getParam(q, null, 'pk') || getParam(q, null, 'profile') || '');
      const started = await startBackground(svc, 'selagent', () => selagentRun(svc, { kind, url, listUrl, model, pk }));
      return sendJson(res, { ok: true, started, already: !started });
    }
    if (has(q, 'selagent_status')) return sendJson(res, await statusPayload(store, SELAGENT_PROGRESS_FILE, q, 300));
    if (has(q, 'selagent_result')) {
      const r = await readProgress(store, SELAGENT_RESULT_FILE);
      return sendJson(res, { ok: true, result: r });
    }
    if (has(q, 'selagent_stop')) { await svc.requestStop(SELAGENT_STOP_FILE); return sendJson(res, { ok: true, stopped: true }); }
    if (has(q, 'selagent_prompt')) {
      const prompt = await svc.store.readJsonRaw(SELAGENT_PROMPT_FILE).catch(() => null);
      return sendJson(res, { ok: true, prompt: prompt || '' });
    }
    if (has(q, 'selagent_preview')) {
      const url = String(getParam(q, null, 'url') || '');
      const kind = String(getParam(q, null, 'kind') || 'list');
      if (!url) return sendJson(res, { ok: false, error: 'url لازم است' });
      const fetched = await selagentFetchPage(svc, url).catch(() => ({ ok: false, html: '' }));
      if (!fetched.ok || !fetched.html) return sendJson(res, { ok: false, error: 'دریافت صفحه ناموفق', code: fetched.code || 0 });
      const map = selagentDomMap(fetched.html, kind);
      return sendJson(res, { ok: true, url, kind, map: map.candidates?.slice(0, 20) || [], serialized: map.serialized || '', page_data: selagentPageData(fetched.html, url).slice(0, 30) });
    }
    // --- recon
    if (has(q, 'recon')) {
      const result = await readProgress(store, RECON_RESULT_FILE);
      return sendJson(res, { ok: true, recon: result.rows || result, result });
    }
    if (has(q, 'recon_result')) {
      const result = await readProgress(store, RECON_RESULT_FILE);
      return sendJson(res, { ok: true, result });
    }
    if (has(q, 'recon_status')) return sendJson(res, await statusPayload(store, RECON_PROGRESS_FILE, q, 300));
    if (has(q, 'recon_enqueue')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const target = String(getParam(q, null, 'target') || 'woo');
      const enq = await reconEnqueueMissingProducts(svc, cn, { target, apply: true }).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      return sendJson(res, { ok: true, ...(enq?.ok === false ? { enqueued: 0, error: enq.error } : enq) });
    }
    if (has(q, 'recon_auto_log')) {
      const log = await store.readJsonRaw(RECON_AUTO_LOG_FILE).catch(() => null);
      return sendJson(res, { ok: true, log: Array.isArray(log) ? log.slice(-100) : [] });
    }
    // --- bulk edit / photo fix / suffix
    if (has(q, 'bulk_edit')) {
      return sendJson(res, { ok: true, version: LEGACY_VERSION, status: await readProgress(store, BULKEDIT_PROGRESS_FILE) });
    }
    if (has(q, 'bulk_status')) {
      const st = await readProgress(store, BULKEDIT_PROGRESS_FILE);
      return sendJson(res, { ok: true, status: st });
    }
    if (has(q, 'bulk_edit_status')) return sendJson(res, await statusPayload(store, BULKEDIT_PROGRESS_FILE, q, 300));
    if (has(q, 'bulk_result')) {
      const r = await store.readJsonRaw(BULKEDIT_RESULT_FILE).catch(() => null);
      return sendJson(res, { ok: isObj(r), result: r });
    }
    if (has(q, 'bulk_edit_result')) {
      const r = await readProgress(store, BULKEDIT_RESULT_FILE);
      return sendJson(res, { ok: true, result: r });
    }
    if (has(q, 'photo_fix')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const dry = truthy(getParam(q, null, 'dry'));
      const profile = String(getParam(q, null, 'profile') || '');
      let notify = truthy(getParam(q, null, 'notify'));
      let cp = null;
      if (truthy(getParam(q, null, 'resume'))) {
        const old = await readProgress(store, PHOTOFIX_PROGRESS_FILE);
        const oldCp = isObj(old?.checkpoint) ? old.checkpoint : null;
        if (oldCp && String(oldCp.profile || '') === profile && !!oldCp.dry === dry) {
          cp = oldCp;
          notify = notify || !!oldCp.notify;
        }
      }
      const started = await startBackground(svc, 'photofix', () => photoFixRun(svc, cn, { dry, profile, notify }, cp));
      if (!started) return sendJson(res, { ok: false, error: 'یک اجرا در جریان است', running: true });
      return sendJson(res, { ok: true, started: true, dry });
    }
    if (has(q, 'photo_status')) {
      const st = await readProgress(store, PHOTOFIX_PROGRESS_FILE);
      const r = await store.readJsonRaw(PHOTOFIX_RESULT_FILE).catch(() => null);
      return sendJson(res, { ok: true, status: st, result: isObj(r) ? r : null });
    }
    if (has(q, 'photo_fix_status')) return sendJson(res, await statusPayload(store, PHOTOFIX_PROGRESS_FILE, q, 300));
    if (has(q, 'dest_list')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const target = String(getParam(q, null, 'target') || 'woo');
      const page = Math.max(1, int(getParam(q, null, 'page')) || 1);
      const qs = String(getParam(q, null, 'q') || '').trim();
      const rows = [];
      if (target === 'woo') {
        const w = isObj(cn.woocommerce) ? cn.woocommerce : {};
        if (!w.store_url) return sendJson(res, { ok: false, error: 'تنظیمات ووکامرس ناقص' });
        const ep = `products?per_page=50&status=any&page=${page}` + (qs !== '' ? `&search=${encodeURIComponent(qs)}` : '');
        const r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'GET', ep).catch(() => ({ ok: false, code: 0 }));
        if (!r?.ok) return sendJson(res, { ok: false, error: `خطا ${int(r?.code)}` });
        for (const p of (Array.isArray(r.body) ? r.body : [])) {
          rows.push({
            id: int(p?.id), title: String(p?.name || ''),
            price: int(String(p?.regular_price ?? '0').replace(/[^0-9]/g, '')),
            stock: p?.stock_quantity ?? null, status: String(p?.status || ''),
            has_image: Array.isArray(p?.images) && p.images.length > 0,
            link: `${String(w.store_url).replace(/\/+$/, '')}/wp-admin/post.php?post=${int(p?.id)}&action=edit`,
          });
        }
      } else {
        const bs = isObj(cn.basalam) ? cn.basalam : {};
        const tk = String(bs.token || '');
        const vid = int(bs.vendor_id);
        if (tk === '' || vid <= 0) return sendJson(res, { ok: false, error: 'تنظیمات باسلام ناقص' });
        const ep = `vendors/${vid}/products?per_page=50&page=${page}&statuses=2976&statuses=3790&statuses=3568&statuses=3567` + (qs !== '' ? `&title=${encodeURIComponent(qs)}` : '');
        const r = await bslReq(cn, tk, 'GET', ep).catch(() => ({ ok: false, code: 0 }));
        if (!r?.ok) return sendJson(res, { ok: false, error: `خطا ${int(r?.code)}` });
        const arr = Array.isArray(r.body?.data) ? r.body.data : (Array.isArray(r.body) ? r.body : []);
        for (const p of arr) {
          const st = int(p?.status?.id ?? p?.status);
          const pr = int(p?.price ?? p?.primary_price);
          rows.push({
            id: int(p?.id), title: String(p?.title || p?.name || ''),
            price: pr > 0 ? Math.round(pr / 10) : 0,
            stock: p?.stock ?? null, status: String(st), status_id: st,
            has_image: !!p?.photo,
            link: `https://basalam.com/p/${int(p?.id)}`,
          });
        }
      }
      return sendJson(res, { ok: true, target, page, count: rows.length, products: rows });
    }
    if (has(q, 'suffix_status')) return sendJson(res, await statusPayload(store, SUFFIX_PROGRESS_FILE, q, 300));
    if (has(q, 'suffix_result')) {
      const r = await readProgress(store, SUFFIX_RESULT_FILE);
      return sendJson(res, { ok: true, result: r });
    }
    if (has(q, 'suffix_report')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const target = String(getParam(q, null, 'target') || 'woo');
      const started = await startBackground(svc, 'suffix', () => suffixReport(svc, cn, target, null));
      return sendJson(res, { ok: true, started, already: !started });
    }
    if (has(q, 'suffix_notify')) {
      return sendJson(res, { ok: true, note: 'گزارش پسوند در suffix_result در دسترس است' });
    }
    // --- procurement / explorer / misc
    if (has(q, 'procurement_api')) {
      const r = await procurementHandler(svc, q, null, false);
      return sendJson(res, r.payload, r.status);
    }
    if (has(q, 'third_party_explorer_status')) {
      const payload = await explorerComputeStatus(svc).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      return sendJson(res, payload);
    }
    if (has(q, 'third_party_explorer_test')) {
      const payload = await explorerProbe(svc).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      return sendJson(res, payload);
    }
    if (has(q, 'third_party_explorer_sales_test')) {
      const payload = await explorerProbe(svc).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      return sendJson(res, { ok: payload.ok, sales_checked: payload.vendor_count || 0, sales_sources: { catalog_vendor_order_count: payload.vendor_count || 0 }, error: payload.error || '' });
    }
    if (has(q, 'third_party_explorer_run')) {
      const started = await startBackground(svc, 'explorer', () => explorerTick(svc, 'manual', true));
      return sendJson(res, { ok: true, started, already: !started });
    }
    if (has(q, 'selftest')) {
      return sendJson(res, await selftestRun(svc));
    }
    if (has(q, 'suggest_detail_selectors')) {
      return sendJson(res, await suggestDetailSelectors(svc, q, null));
    }
    if (has(q, 'bsl_ai_cat_queue')) {
      const pending = await bslAiCatPendingLoad(store).catch(() => ({ items: {} }));
      const items = Object.values(pending.items || {}).filter((i) => String(i.status || 'pending') === 'pending');
      return sendJson(res, { ok: true, items, count: items.length });
    }
    if (has(q, 'bsl_ai_category')) {
      const store2 = svc.store;
      const cn = await store2.loadConnections().catch(() => ({}));
      const { items, shop } = await loadBslLeaves(svc, cn, null);
      const title = String(getParam(q, null, 'title') || '');
      let learned = null;
      try { learned = await catLearnLookup(store2, title).catch(() => null); } catch { learned = null; }
      const auto = autoMatchBslCategory(title, items);
      const single = findLeafCategory(items, title);
      return sendJson(res, {
        ok: true, title,
        learned, auto_match: auto ? { id: auto.id, title: auto.title || auto.name } : null,
        leaf: single ? { id: single.id, title: single.title || single.name } : null,
        leaves: items.length, shop_vendor: shop ? int(shop.vendor_id) : 0,
      });
    }
  } catch (e) {
    try { return sendJson(res, { ok: false, error: String(e?.message || e) }); } catch { return false; }
  }
  return false;
}

// helpers used by GET dispatch above
async function trueKeyStateLoadV(store) {
  return aiKeyStateLoad(store).catch(() => ({}));
}
function cnSafe(cn) { return isObj(cn) ? cn : {}; }
async function buildProvidersStatus(svc, providers, keyState) {
  const rows = [];
  for (const [pid, prov] of Object.entries(providers || {})) {
    if (!isObj(prov)) continue;
    const keys = aiProviderKeys(prov);
    const healthy = aiHealthyKeyCount(prov, pid, keyState);
    const models = Array.isArray(prov.models) ? prov.models : [];
    let tested = 0; let okCount = 0; let properCount = 0;
    for (const m of models) {
      const t = isObj(m.testDetails) ? m.testDetails : null;
      if (t) { tested++; if (t.status === 'ok') okCount++; }
      if (aiModelIsProperInLatestTest(m)) properCount++;
    }
    rows.push({
      id: pid,
      name: String(prov.name || pid),
      dialect: aiDetectProviderDialect(prov),
      endpoint: aiProviderEndpoint(prov),
      enabled: prov.enabled !== false,
      keys: keys.length,
      key_previews: keys.map((k) => aiKeyPreview(k.key)),
      healthy_keys: healthy,
      needs_account: !!aiProviderNeedsAccount(prov),
      models: models.length,
      tested_models: tested,
      ok_models: okCount,
      proper_models: properCount,
      account_id: aiNormalizeAccountId(prov),
      selected_model: prov.selected_model || '',
      reasoning: prov.reasoning ?? null,
    });
  }
  return {
    ok: true, version: LEGACY_VERSION,
    providers: rows,
    presets: Object.values(aiProviderPresets()).map((p) => ({ id: p.id, name: p.name, dialect: p.vendor || p.dialect, endpoint: p.url || p.endpoint, models: (p.models || []).map((m) => m.id) })),
    mistral_catalog: (aiMistralCatalog().models || []).slice(0, 16).map((m) => m.id),
    free_models: AI_FREE_MODELS,
    needs_account_note: 'برای ارائه‌دهنده‌های نیازمند حساب، شناسهٔ حساب را تنظیم کنید',
  };
}

// ------------------------------------------------------------ HTTP dispatch (POST)

export async function handleAiPost(svc, notifier, q, fields, res) {
  try {
    const store = svc.store;
    // UI posts either ?name=1&... or action=name in the body — expose both forms.
    if (fields && typeof fields.action === 'string' && fields.action !== '' && !q.has(fields.action)) {
      q.set(fields.action, '1');
    }
    if (fields) {
      for (const k of Object.keys(fields)) {
        if (!q.has(k)) q.set(k, String(fields[k] ?? ''));
      }
    }
    // Task Manager auto-resume-all toggle (v10.823): the UI POSTs
    // `enabled` in the FormData body (PHP reads $_POST['enabled']), but
    // the only Node branch lived in handleAiGet, which never sees a POST
    // body — so every click saved nothing and the ~2.5s tasks poll
    // re-rendered the checkbox unchecked. This POST branch (fields were
    // merged into q above) makes the toggle stick, like PHP.
    if (has(q, 'tasks_auto_resume_toggle')) {
      const on = truthy(getParam(q, fields, 'on')) || truthy(getParam(q, fields, 'enabled'));
      let saved = false;
      await store.withLock('connections.json', async () => {
        const cn = await store.loadConnections().catch(() => ({}));
        cn.auto_resume_all_cron = !!on;
        saved = await store.saveConnections(cn).then(() => true).catch(() => false);
      });
      return sendJson(res, { ok: saved, auto_resume_all_enabled: !!on });
    }
    if (has(q, 'ai_keys_add')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const key = String(getParam(q, fields, 'key') || getParam(q, fields, 'api_key') || '').trim();
      if (!provider || !key) return sendJson(res, { ok: false, error: 'provider و کلید لازم است' });
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider];
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      const keys = aiProviderKeys(prov).map((k) => ({ key: k.key, label: k.label, enabled: k.enabled, acct: k.acct }));
      if (!keys.some((k) => k.key === key)) keys.push({ key });
      aiProviderSetKeys(prov, keys);
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, provider, key_id: aiKeyId(key), preview: aiKeyPreview(key) });
    }
    if (has(q, 'ai_keys_list')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const keyState = await aiKeyStateLoad(store).catch(() => ({}));
      const provider = String(getParam(q, fields, 'provider') || '');
      const out = {};
      for (const [pid, prov] of Object.entries(providers || {})) {
        if (provider && pid !== provider) continue;
        out[pid] = aiProviderKeys(prov).map((k) => ({
          key_id: k.id, preview: aiKeyPreview(k.key),
          healthy: !aiKeyHealth(pid, k.id, keyState).blocked,
        }));
      }
      return sendJson(res, { ok: true, keys: out });
    }
    if (has(q, 'ai_keys_del')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const keyId = String(getParam(q, fields, 'key_id') || getParam(q, fields, 'keyId') || '');
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider];
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      const keyRows = aiProviderKeys(prov);
      const keys = keyRows.filter((k) => k.id !== keyId && k.key !== keyId).map((k) => ({ key: k.key, label: k.label, enabled: k.enabled, acct: k.acct }));
      aiProviderSetKeys(prov, keys);
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, provider, remaining: keys.length });
    }
    if (has(q, 'ai_keys_toggle')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const keyId = String(getParam(q, fields, 'key_id') || '');
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider];
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      if (!isObj(prov.key_enabled)) prov.key_enabled = {};
      prov.key_enabled[keyId] = !prov.key_enabled[keyId];
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, provider, key_id: keyId, enabled: prov.key_enabled[keyId] });
    }
    if (has(q, 'ai_keys_reset')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const keyId = String(getParam(q, fields, 'key_id') || '');
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider];
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      const keys = aiProviderKeys(prov);
      for (const k of keys) {
        if (!keyId || k.id === keyId) {
          await aiKeyClearState(store, provider, k.key).catch(() => {});
          await aiResetKeyRelatedFailures(store, provider, k.key, providers).catch(() => {});
        }
      }
      try { await aiProvidersSave(store, providers); } catch { /* ignore */ }
      return sendJson(res, { ok: true, provider, reset_key_id: keyId || null });
    }
    if (has(q, 'ai_keys_test')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const keyId = String(getParam(q, fields, 'key_id') || '');
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider];
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      const cn = await store.loadConnections().catch(() => ({}));
      const keys = aiProviderKeys(prov);
      const target = keyId ? keys.filter((k) => k.id === keyId) : keys;
      const results = [];
      for (const k of target) {
        const test = await aiTestOne(svc, { provider, model: (prov.models || [])[0]?.id || '', key: k.key }, q, fields).catch(() => null);
        void cn;
        results.push({ key_id: k.id, preview: aiKeyPreview(k.key), ok: !!test?.ok, error: test?.error || '' });
      }
      return sendJson(res, { ok: true, provider, results });
    }
    if (has(q, 'ai_test_one')) {
      const body = {
        provider: getParam(q, fields, 'provider'),
        model: getParam(q, fields, 'model'),
        key_id: getParam(q, fields, 'key_id') || getParam(q, fields, 'key'),
        key: getParam(q, fields, 'key'),
        msg: getParam(q, fields, 'msg') || getParam(q, fields, 'message'),
        timeout: getParam(q, fields, 'timeout'),
      };
      const r = await aiTestOne(svc, body, q, fields);
      return sendJson(res, r, r?.ok ? 200 : 200);
    }
    if (has(q, 'ai_test_one_cat')) {
      const r = await aiTestOneCat(svc, q, fields);
      return sendJson(res, r);
    }
    if (has(q, 'ai_select')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const model = String(getParam(q, fields, 'model') || '');
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider];
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      await aiSaveSelected(store, provider, model).catch(() => {});
      prov.selected_model = model;
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, provider, model });
    }
    if (has(q, 'ai_toggle_provider')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider];
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      prov.enabled = prov.enabled === false ? true : false;
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, provider, enabled: prov.enabled });
    }
    if (has(q, 'ai_toggle_reasoning')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const on = truthy(getParam(q, fields, 'on')) || truthy(getParam(q, fields, 'enabled'));
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const prov = providers[provider];
      if (!prov) return sendJson(res, { ok: false, error: 'provider_not_found' });
      prov.reasoning = on;
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, provider, reasoning: on });
    }
    if (has(q, 'ai_repair_providers')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const cn = await store.loadConnections().catch(() => ({}));
      const r = aiRepairProvidersConfig(providers, cn);
      void r;
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, repaired: r?.repaired ?? false, changed: r?.changed ?? false, providers_count: Object.keys(providers).length });
    }
    if (has(q, 'ai_add_preset')) {
      const presetId = String(getParam(q, fields, 'preset') || getParam(q, fields, 'preset_id') || getParam(q, fields, 'provider') || '');
      const name = String(getParam(q, fields, 'name') || '');
      const preset = aiProviderPresets()[presetId];
      if (!preset) return sendJson(res, { ok: false, error: 'preset_not_found' });
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      if (!providers[preset.id]) {
        providers[preset.id] = {
          name: name || preset.name, dialect: preset.dialect, endpoint: preset.url,
          enabled: true, keys: [], models: (preset.models || []).map((m) => ({ id: m.id, name: m.name || m.id, context: m.context || 0, output: m.output || 0 })),
        };
      }
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, provider: preset.id, presets: Object.keys(aiProviderPresets()).length });
    }
    if (has(q, 'ai_add_mistral')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const id = 'mistral';
      if (!providers[id]) {
        providers[id] = {
          name: 'Mistral', dialect: 'openai', endpoint: 'https://api.mistral.ai/v1/chat/completions',
          enabled: true, keys: [], models: (aiMistralCatalog().models || []).map((m) => ({ id: m.id, name: m.name || m.id, context: m.context || 0, output: m.output || 0 })),
        };
      }
      await aiProvidersSave(store, providers).catch(() => {});
      return sendJson(res, { ok: true, provider: id, models: (aiMistralCatalog().models || []).length });
    }
    if (has(q, 'ai_import_providers')) {
      const raw = String(getParam(q, fields, 'json') || getParam(q, fields, 'data') || '');
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
      if (!isObj(data)) return sendJson(res, { ok: false, error: 'دادهٔ نامعتبر است' });
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const merged = { ...providers, ...aiNormalizeProviders(data) };
      await aiProvidersSave(store, merged).catch(() => {});
      return sendJson(res, { ok: true, providers: Object.keys(merged).length });
    }
    if (has(q, 'ai_daily_config_save')) {
      const raw = String(getParam(q, fields, 'json') || getParam(q, fields, 'data') || '');
      // simplified: store the posted daily-test config under ai daily config keys
      const cfg = {
        enabled: truthy(getParam(q, fields, 'enabled')),
        hour: clampInt(getParam(q, fields, 'hour') || 0, 0, 23, 0),
        per_provider: clampInt(getParam(q, fields, 'per_provider') || 50, 1, 500, 50),
      };
      if (raw) { try { Object.assign(cfg, JSON.parse(raw) || {}); } catch { /* ignore */ } }
      await store.withLock('connections.json', async () => {
        const cn = await store.loadConnections().catch(() => ({}));
        cn.ai_daily_test = cfg;
        await store.saveConnections(cn).catch(() => {});
      });
      return sendJson(res, { ok: true, cfg });
    }
    if (has(q, 'ai_vote')) {
      const provider = String(getParam(q, fields, 'provider') || '');
      const model = String(getParam(q, fields, 'model') || '');
      const task = String(getParam(q, fields, 'task') || 'general');
      const up = truthy(getParam(q, fields, 'up')) || String(getParam(q, fields, 'vote') || '') === 'up';
      const winner = `${provider}::${model}`;
      const all = await aiCandidatesList(store).catch(() => []);
      const losers = (Array.isArray(all) ? all : []).map((c) => c.key).filter((k) => k && k !== winner).slice(0, 8);
      if (up) await aiVoteRecord(store, task, '', winner, losers).catch(() => {});
      else if (losers.length) await aiVoteRecord(store, task, '', losers[0], [winner, ...losers.slice(1)]).catch(() => {});
      return sendJson(res, { ok: true, provider, model, task, up });
    }
    if (has(q, 'ai_candidates_save')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const keyState = await aiKeyStateLoad(store).catch(() => ({}));
      const cn = await store.loadConnections().catch(() => ({}));
      const result = await aiAutoSelectMasterAndFallbacks(store).catch(() => ({ ok: false }));
      return sendJson(res, { ok: true, master: result?.master ?? '', fallbacks: result?.fallbacks ?? [], changed: !!result?.changed });
    }
    if (has(q, 'ai_chat_send')) {
      const text = String(getParam(q, fields, 'text') || getParam(q, fields, 'message') || '');
      const cn = await store.loadConnections().catch(() => ({}));
      const payload = aiBuildOpenAiPayload([{ role: 'user', content: text }], {});
      const r = await aiActiveChat(svc.ctx, payload, null).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      const answer = r?.ok ? (r.text || '') : '';
      return sendJson(res, { ok: !!answer, reply: answer, error: r?.error || (answer ? '' : 'پاسخ خالی از مدل') });
    }
    if (has(q, 'ai_generate_product_content')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const url = String(getParam(q, fields, 'url') || '');
      let item = null;
      if (url) {
        const profiles = await allProfiles(svc).catch(() => ({}));
        const pk = productKey(url);
        const prof = profiles[pk];
        if (prof) item = prof.products?.[0] || prof;
        if (!item) {
          for (const p of Object.values(profiles)) {
            const hit = profileOrderedProducts(p).find((x) => String(x.link || x.url || '') === url);
            if (hit) { item = hit; break; }
          }
        }
      }
      if (!item) item = { title: String(getParam(q, fields, 'title') || ''), url };
      const gen = await aiGenerateProductDescriptionAndCategory(svc, item, cn).catch(() => null);
      return sendJson(res, { ok: !!gen, result: gen });
    }
    if (has(q, 'ai_content_auto_run')) {
      const limit = clampInt(getParam(q, fields, 'limit') || 8, 1, 80, 8);
      const started = await startBackground(svc, 'aicontent', () => aicontentRun(svc, { limit, q, fields }));
      return sendJson(res, { ok: true, started });
    }
    if (has(q, 'ai_rerank_master_now')) {
      const providers = await aiProvidersLoad(store).catch(() => ({}));
      const keyState = await aiKeyStateLoad(store).catch(() => ({}));
      const cn = await store.loadConnections().catch(() => ({}));
      const result = await aiAutoSelectMasterAndFallbacks(store).catch(() => ({ ok: false }));
      return sendJson(res, { ok: true, master: result?.master ?? '', fallbacks: result?.fallbacks ?? [], changed: !!result?.changed });
    }
    // --- auto reply rules save
    if (has(q, 'ar_save_rules')) {
      const raw = String(getParam(q, fields, 'json') || getParam(q, fields, 'rules') || getParam(q, fields, 'data') || '');
      let rules = null;
      try { rules = raw ? JSON.parse(raw) : null; } catch { rules = null; }
      if (!Array.isArray(rules)) return sendJson(res, { ok: false, error: 'قوانین نامعتبر است' });
      await arSaveRules(store, rules).catch(() => {});
      return sendJson(res, { ok: true, saved: rules.length });
    }
    // --- auto jobs (POST mirrors GET handlers; PHP used $_REQUEST)
    if (has(q, 'auto_save')) {
      return sendJson(res, await autoJobSave(svc, q, fields));
    }
    if (has(q, 'auto_delete')) {
      const id = String(getParam(q, fields, 'id') || '');
      let jobs = await autoLoadJobs(store).catch(() => []);
      const before = jobs.length;
      jobs = jobs.filter((j) => j.id !== id);
      await autoSaveJobs(store, jobs).catch(() => {});
      return sendJson(res, { ok: jobs.length < before, deleted: id });
    }
    if (has(q, 'auto_toggle')) {
      const id = String(getParam(q, fields, 'id') || '');
      let jobs = await autoLoadJobs(store).catch(() => []);
      const j = jobs.find((x) => x.id === id);
      if (!j) return sendJson(res, { ok: false, error: 'وظیفه یافت نشد' });
      j.enabled = !j.enabled;
      await autoSaveJobs(store, jobs).catch(() => {});
      return sendJson(res, { ok: true, job: j });
    }
    if (has(q, 'auto_run_now')) {
      const id = String(getParam(q, fields, 'id') || getParam(q, fields, 'job') || '');
      const jobs = await autoLoadJobs(store).catch(() => []);
      const job = jobs.find((j) => j.id === id);
      if (!job) return sendJson(res, { ok: false, error: 'وظیفه یافت نشد' });
      const r = await autoRunJob(svc, job);
      return sendJson(res, { ok: true, ...r });
    }
    // --- whatsapp-ish / misc POST
    if (has(q, 'cat_tried')) {
      const title = String(getParam(q, fields, 'title') || '');
      const catId = int(getParam(q, fields, 'category_id'));
      if (title) await catTriedRecord(store, title, catId).catch(() => {});
      return sendJson(res, { ok: true, title, category_id: catId });
    }
    if (has(q, 'catprompt_save')) {
      const text = String(getParam(q, fields, 'prompt') || getParam(q, fields, 'text') || '');
      const saved = await catPromptSave(store, text).catch(() => false);
      return sendJson(res, { ok: !!saved });
    }
    if (has(q, 'bulk_edit')) {
      const target = String(getParam(q, fields, 'target') || 'woo');
      if (target !== 'woo' && target !== 'bsl') return sendJson(res, { ok: false, error: 'مقصد نامعتبر' });
      let ids = [];
      let ops = {};
      try { ids = JSON.parse(String(getParam(q, fields, 'ids') || '[]')); } catch { ids = []; }
      try { ops = JSON.parse(String(getParam(q, fields, 'ops') || '{}')); } catch { ops = {}; }
      if (!Array.isArray(ids)) ids = [];
      if (!isObj(ops)) ops = {};
      const dry = truthy(getParam(q, fields, 'dry'));
      const notify = truthy(getParam(q, fields, 'notify'));
      let cp = null;
      if (truthy(getParam(q, null, 'resume'))) {
        const old = await readProgress(store, BULKEDIT_PROGRESS_FILE);
        if (isObj(old?.checkpoint) && (old.checkpoint.target === 'woo' || old.checkpoint.target === 'bsl')) cp = old.checkpoint;
      }
      const started = await startBackground(svc, 'bulkedit', () => bulkEditRun(svc, cp ? { checkpoint: cp } : { target, ids, ops, dry, notify }));
      if (!started) return sendJson(res, { ok: false, error: 'یک ویرایش گروهی در حال اجراست', running: true });
      return sendJson(res, { ok: true, started: true, total: cp ? ((cp.remaining_ids || []).length || 0) : ids.length });
    }
    if (has(q, 'selagent_prompt_save')) {
      const cur = await selagentLoadPrompts(store);
      const kind = String(getParam(q, fields, 'kind') || 'list') === 'detail' ? 'detail' : 'list';
      const next = { list: cur.list, detail: cur.detail };
      next[kind] = { mode: String(getParam(q, fields, 'mode') || 'append'), text: String(getParam(q, fields, 'text') || '') };
      await selagentSavePrompts(store, next);
      const after = await selagentLoadPrompts(store);
      return sendJson(res, { ok: true, kind, saved: after[kind], error: '' });
    }
    if (has(q, 'selagent_prompt_preview')) {
      const kind = String(getParam(q, fields, 'kind') || 'list') === 'detail' ? 'detail' : 'list';
      const url = String(getParam(q, fields, 'url') || '') || 'https://example.com/page';
      const final = selagentSystemPrompt(kind, url, { [kind]: { mode: String(getParam(q, fields, 'mode') || 'append'), text: String(getParam(q, fields, 'text') || '') } });
      return sendJson(res, { ok: true, kind, prompt: final, chars: [...final].length });
    }
    if (has(q, 'catprompt_preview')) {
      const title = String(getParam(q, fields, 'title') || '').trim() || 'کیف چرم زنانه دست دوز';
      const payload = aiCatPayload(title, '11: کیف و کوله\n22: چرم و مصنوعات چرمی\n33: پوشاک زنانه', [], '', {
        mode: String(getParam(q, fields, 'mode') || 'append'),
        text: String(getParam(q, fields, 'text') || ''),
      });
      const txt = String(payload?.messages?.[1]?.content || '');
      return sendJson(res, { ok: true, prompt: txt, chars: [...txt].length });
    }
    if (has(q, 'selagent_save')) {
      const text = getParam(q, fields, 'prompt') || getParam(q, fields, 'text') || '';
      try { await store.writeJson(SELAGENT_PROMPT_FILE, { text: String(text), saved_at: nowSec() }); } catch { /* ignore */ }
      return sendJson(res, { ok: true });
    }
    if (has(q, 'selagent_prompt')) {
      const prompt = await store.readJsonRaw(SELAGENT_PROMPT_FILE).catch(() => null);
      return sendJson(res, { ok: true, prompt: prompt || '' });
    }
    // --- dedup preview/delete
    if (has(q, 'dedup_preview')) {
      const r = await readProgress(store, DEDUP_RESULT_FILE);
      return sendJson(res, { ok: true, groups: Array.isArray(r.groups) ? r.groups : [], result: r });
    }
    if (has(q, 'dedup_delete_ids')) {
      const cn = await store.loadConnections().catch(() => ({}));
      const raw = String(getParam(q, fields, 'ids') || getParam(q, fields, 'json') || '');
      let ids = null;
      try { ids = raw ? JSON.parse(raw) : null; } catch { ids = null; }
      if (!Array.isArray(ids)) ids = raw.split(',').map((s) => s.trim()).filter(Boolean);
      const target = String(getParam(q, fields, 'target') || 'woo');
      const started = await startBackground(svc, 'dedup_delete', () => dedupDeleteIds(svc, cn, target, ids));
      return sendJson(res, { ok: true, started });
    }
    if (has(q, 'dedup_save_cfg')) {
      const cfgPatch = {};
      for (const k of ['min_title_len', 'max_title_len', 'price_tolerance_pct', 'same_price_only', 'keep_newest', 'min_similarity']) {
        const v = getParam(q, fields, k);
        if (v !== '') cfgPatch[k] = v;
      }
      let cnSaved = {};
      await store.withLock('connections.json', async () => {
        const cn = await store.loadConnections().catch(() => ({}));
        cn.dedup = { ...(isObj(cn.dedup) ? cn.dedup : {}), ...cfgPatch };
        await store.saveConnections(cn).catch(() => {});
        cnSaved = cn;
      });
      return sendJson(res, { ok: true, cfg: dedupCfg(cnSaved) });
    }
    // --- procurement / explorer POST (key-style)
    if (has(q, 'procurement_api')) {
      const r = await procurementHandler(svc, q, fields, true);
      return sendJson(res, r.payload, r.status);
    }
    if (has(q, 'third_party_explorer_save')) {
      const d = await explorerLoad(store).catch(() => explorerDefaults());
      const cfg = { ...d.config };
      const mode = String(getParam(q, fields, 'mode') || cfg.mode || 'public');
      if (['public', 'categories', 'categories_keywords'].includes(mode)) cfg.mode = mode;
      const catsRaw = String(getParam(q, fields, 'category_ids') || getParam(q, fields, 'categories') || '');
      if (catsRaw) {
        try { const arr = JSON.parse(catsRaw); if (Array.isArray(arr)) cfg.category_ids = arr.map((x) => int(x)); }
        catch { cfg.category_ids = catsRaw.split(',').map((x) => int(x.trim())).filter((x) => x > 0); }
      }
      const kwRaw = String(getParam(q, fields, 'keywords') || '');
      if (kwRaw) {
        try { const arr = JSON.parse(kwRaw); if (Array.isArray(arr)) cfg.keywords = arr.map((x) => String(x)); }
        catch { cfg.keywords = kwRaw.split(',').map((x) => x.trim()).filter(Boolean); }
      }
      cfg.interval_sec = clampInt(getParam(q, fields, 'interval_sec') || cfg.interval_sec || 1, 1, 86400, 1);
      cfg.min_products = Math.max(0, int(getParam(q, fields, 'min_products') || cfg.min_products || 1));
      cfg.min_sales = Math.max(0, int(getParam(q, fields, 'min_sales') || cfg.min_sales || 0));
      cfg.max_candidates = Math.max(1, int(getParam(q, fields, 'max_candidates') || cfg.max_candidates || 2000));
      cfg.price_percent = parseFloat(getParam(q, fields, 'price_percent') || cfg.price_percent || 20) || 0;
      const suf = String(getParam(q, fields, 'suffix_pattern') || '');
      if (suf.trim() !== '') cfg.suffix_pattern = suf.trim();
      cfg.suffix_start = Math.max(1, int(getParam(q, fields, 'suffix_start') || cfg.suffix_start || 1));
      cfg.enabled = true;
      d.config = cfg;
      await explorerSave(store, d).catch(() => {});
      return sendJson(res, { ok: true, config: cfg, version: LEGACY_VERSION });
    }
    if (has(q, 'third_party_explorer_action')) {
      const action = String(getParam(q, fields, 'action') || '');
      const d = await explorerLoad(store).catch(() => explorerDefaults());
      if (action === 'approve' || action === 'approve_bulk') {
        const rawIds = String(getParam(q, fields, 'vendor_ids') || getParam(q, fields, 'vendor_id') || '');
        let ids = [];
        try { const arr = JSON.parse(rawIds); if (Array.isArray(arr)) ids = arr; } catch { ids = rawIds.split(',').map((x) => int(x.trim())).filter((x) => x > 0); }
        if (!ids.length) { const single = int(getParam(q, fields, 'vendor_id')); if (single > 0) ids = [single]; }
        if (!ids.length) return sendJson(res, { ok: false, error: 'vendor_ids لازم است' });
        const r = await explorerApproveBulk(svc, ids);
        return sendJson(res, r);
      }
      if (action === 'reject') {
        const vid = int(getParam(q, fields, 'vendor_id'));
        const key = String(vid);
        if (d.vendors[key]) { d.vendors[key].state = 'rejected'; d.audit.push({ at: nowSec(), action: 'reject', vendor_id: vid }); }
        await explorerSave(store, d).catch(() => {});
        return sendJson(res, { ok: true, vendor_id: vid, state: 'rejected' });
      }
      if (action === 'reset') {
        await deleteFile(store, EXPLORER_FILE).catch(() => {});
        return sendJson(res, { ok: true, reset: true });
      }
      return sendJson(res, { ok: false, error: 'action ناشناخته' });
    }
    if (has(q, 'third_party_explorer_run')) {
      const started = await startBackground(svc, 'explorer', () => explorerTick(svc, 'manual', true));
      return sendJson(res, { ok: true, started, already: !started });
    }
    if (has(q, 'third_party_explorer_import')) {
      const text = String(getParam(q, fields, 'text') || getParam(q, fields, 'links') || getParam(q, fields, 'urls') || '');
      const ppRaw = getParam(q, fields, 'price_percent');
      const pp = ppRaw !== '' ? parseFloat(ppRaw) : null;
      const sufRaw = String(getParam(q, fields, 'suffix_pattern') || '');
      const r = await explorerImportLinks(svc, text, pp, sufRaw.trim() !== '' ? sufRaw : null);
      return sendJson(res, r);
    }
  } catch (e) {
    try { return sendJson(res, { ok: false, error: String(e?.message || e) }); } catch { return false; }
  }
  return false;
}
