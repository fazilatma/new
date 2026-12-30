// Stage 6/7 HTTP endpoints: sync matrix (build/fix/reprice), manual
// sync + pipeline, retire, woo/bsl send queues, Basalam orders/chats,
// messenger notify-selected, connection tests and misc shop admin.
// Each handler returns true when it responded.

import { extractPriceNum } from './compat/text.mjs';
import { destAdjustPrice, profileFinalPrice } from './engines.mjs';
import { isPlainObject } from './store.mjs';
import {
  matrixBuild, matrixFixRun, matrixNormalizeDestinations, matrixProgressRead,
  matrixResultLoad, syncPipelineClearDone, syncPipelineMark, syncPipelineRows,
} from './matrix.mjs';
import {
  bslAllShops, bslCatsRead, bslChatsList, bslDeleteProduct, bslEditProduct,
  bslErrText, bslFetchChatMessages, bslFetchVendorParcels, bslReqRead,
  bslSendChatMessage, bslSetProductStatus, bslShopSelectedForSend,
  bslUpsertToShop, s4OrderMgrNormalizeBslFull,
} from './basalam.mjs';
import { effectiveStock, wooFindExistingSmart, wooReq, wooUpsertWithMode, wooTestConnection } from './woo.mjs';
import { collectOosRetireItems, mergeRetireItems, profileOrderedProducts } from './send.mjs';
import { bslChatMsg, bslParcelMsg } from './notify.mjs';

const NOTES_FILE = 'order_notes.json';
const LEGACY_VERSION = '10.822';

function nowSec() { return Math.floor(Date.now() / 1000); }
function cpSlice(s, n) { return [...String(s ?? '')].slice(0, n).join(''); }

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=UTF-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
  return true;
}

function q1(q, fields, ...names) {
  for (const n of names) {
    const v = fields?.[n] ?? q.get(n);
    if (v !== undefined && v !== null && String(v) !== '') return String(v);
  }
  return '';
}

function parseDestinations(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (Array.isArray(raw)) return raw;
  const s = String(raw).trim();
  if (s.startsWith('[')) {
    try { const d = JSON.parse(s); if (Array.isArray(d)) return d; } catch { /* fall through */ }
  }
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

// ------------------------------------------------------------ matrix

async function startMatrixBuild(svc, store, cn, opts) {
  if (svc._matrixRunning) return { ok: false, error: 'یک ساخت جدول در worker در حال اجراست' };
  const selected = matrixNormalizeDestinations(cn, opts.selected_destinations ?? null);
  if (!selected.length) return { ok: false, error: 'حداقل یک مقصد انتخاب کنید' };
  svc._matrixStop = false;
  svc._matrixRunning = true;
  const p = matrixBuild(store, cn, {
    profile: opts.profile || 'all',
    source: opts.source || 'manual',
    selected_destinations: selected,
    resume: Boolean(opts.resume),
    stopCheck: () => svc._matrixStop === true,
  });
  p.then(() => { svc._matrixRunning = false; }, () => { svc._matrixRunning = false; });
  return { ok: true, started: true, selected_destinations: selected };
}

async function startMatrixFix(svc, store, cn, opts) {
  if (svc._matrixFixRunning) return { ok: false, error: 'یک اصلاح مغایرت در حال اجراست' };
  svc._matrixFixStop = false;
  svc._matrixFixRunning = true;
  const p = matrixFixRun(store, cn, {
    only: opts.only === 'price' ? 'price' : 'all',
    stopCheck: () => svc._matrixFixStop === true,
  });
  p.then(() => { svc._matrixFixRunning = false; }, () => { svc._matrixFixRunning = false; });
  return { ok: true, started: true };
}

async function fixMatrixRow(svc, store, cn, bareOrTitle) {
  const result = await matrixResultLoad(store);
  const rows = Array.isArray(result.rows) ? result.rows : [];
  const row = rows.find((r) => String(r.bare ?? '') === bareOrTitle || String(r.title ?? '') === bareOrTitle);
  if (!row) return { ok: false, error: 'ردیف یافت نشد' };
  const actions = [];
  const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
  const profiles = await store.loadProfiles();
  const profile = profiles[row.profile_key];
  const item = Array.isArray(profile?.products)
    ? profileOrderedProducts(profile).find((p) => String(p.key) === String(row.key ?? ''))
    : null;
  if (isPlainObject(row.woo) && (row.woo_tone === 'bad' || row.woo_tone === 'warn')
    && parseInt(row.woo_expect ?? 0, 10) > 0) {
    const r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'PUT', `products/${row.woo.id}`, { regular_price: String(row.woo_expect) });
    actions.push({ dest: 'woo', action: 'price', ok: r.ok, code: r.code });
  }
  if ((Array.isArray(row.flags) ? row.flags : []).includes('missing_woo') && item) {
    const stock = effectiveStock(item, parseInt(w.stock_quantity ?? 10, 10) || 10);
    const payload = {
      name: String(item.title ?? row.title ?? ''), type: 'simple',
      regular_price: String(row.woo_expect || item.final_price || ''),
      status: String(w.default_status ?? 'draft'),
      manage_stock: Boolean(w.manage_stock), stock_quantity: stock,
    };
    const ex = await wooFindExistingSmart(store, w, payload.name, String(profile?.titleSuffix ?? ''), String(item.key ?? ''));
    const r = await wooUpsertWithMode(store, w, payload, ex, String(item.key ?? ''));
    actions.push({ dest: 'woo', action: 'create', ok: r.ok, error: r.error ?? '' });
  }
  const shops = new Map(bslAllShops(cn).map((s) => [parseInt(s.vendor_id ?? 0, 10) || 0, s]));
  for (const [vidStr, cell] of Object.entries(isPlainObject(row.shops) ? row.shops : {})) {
    const vid = parseInt(vidStr, 10) || 0;
    const shop = shops.get(vid);
    if (!shop || !isPlainObject(cell)) continue;
    const expect = parseInt(cell.expect ?? row.shop_expect?.[vid] ?? 0, 10) || 0;
    if (expect > 0 && (cell.tone === 'bad' || cell.tone === 'warn')) {
      const r = await bslEditProduct(cn, shop.token, vid, cell.id, { primary_price: expect * 10 });
      actions.push({ dest: `bsl:${vid}`, action: 'price', ok: r.ok, code: r.code });
    }
  }
  if ((Array.isArray(row.flags) ? row.flags : []).includes('missing_bsl') && item) {
    const present = new Set(Object.keys(isPlainObject(row.shops) ? row.shops : {}).map((x) => parseInt(x, 10) || 0));
    for (const [vid, shop] of shops) {
      if (present.has(vid)) continue;
      const r = await bslUpsertToShop(store, cn, shop, { ...item, key: String(item.key ?? row.key ?? '') }, { profile });
      actions.push({ dest: `bsl:${vid}`, action: 'create', ok: r.ok, error: r.error ?? '' });
    }
  }
  return { ok: actions.every((a) => a.ok), actions, bare: row.bare };
}

// ------------------------------------------------------------ orders helpers

async function notesLoad(store) {
  const d = await store.readJsonRaw(NOTES_FILE);
  return isPlainObject(d) ? d : {};
}

async function notesSaveOne(store, key, patch) {
  return store.withLock(NOTES_FILE, async () => {
    const all = await notesLoad(store);
    all[key] = { ...(isPlainObject(all[key]) ? all[key] : {}), ...patch, updated_at: nowSec() };
    await store.writeJson(NOTES_FILE, all);
    return all[key];
  });
}

async function listBslOrders(store, cn, { perPage = 20, shopId = 0, statuses = null, cursor = '' } = {}) {
  const shops = bslAllShops(cn).filter((s) => String(s.token ?? '').trim() !== '' && (parseInt(s.vendor_id ?? 0, 10) || 0) > 0
    && (shopId <= 0 || (parseInt(s.vendor_id ?? 0, 10) || 0) === shopId));
  const notes = await notesLoad(store);
  const rows = [];
  const errors = [];
  let nextCursor = '';
  for (const sh of shops) {
    const extra = {};
    if (statuses) extra.statuses = statuses;
    if (cursor) extra.cursor = cursor;
    const r = await bslFetchVendorParcels(cn, String(sh.token), parseInt(sh.vendor_id ?? 0, 10) || 0, perPage, extra);
    if (!r.ok) {
      errors.push(`${sh.shop_name || 'باسلام'}: ${bslErrText(r) || `HTTP ${r.code}`}`);
      continue;
    }
    if (shops.length === 1) nextCursor = String(r.body?.next_cursor ?? '');
    for (const raw of (Array.isArray(r.body?.data) ? r.body.data : [])) {
      const np = s4OrderMgrNormalizeBslFull(raw, String(sh.shop_name ?? ''), parseInt(sh.vendor_id ?? 0, 10) || 0, notes);
      if (np) rows.push(np);
    }
  }
  return { rows, errors, next_cursor: nextCursor, shops_queried: shops.length };
}

async function listWooOrders(cn, { perPage = 20, page = 1, status = '' } = {}) {
  const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
  if (!w.store_url || !w.consumer_key || !w.consumer_secret) return { rows: [], errors: ['تنظیمات ووکامرس ناقص است'] };
  let ep = `orders?per_page=${Math.min(30, Math.max(5, perPage || 20))}&page=${Math.max(1, page || 1)}`;
  if (status && status !== 'all' && status !== 'unsent') ep += `&status=${encodeURIComponent(status)}`;
  const r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'GET', ep, null, 30);
  if (!r.ok || !Array.isArray(r.body)) return { rows: [], errors: [`ووکامرس: HTTP ${r.code ?? 0}`] };
  const rows = r.body.filter(isPlainObject).map((o) => ({
    channel: 'woo',
    order_id: parseInt(o.id ?? 0, 10) || 0,
    parcel_id: 0,
    status_id: 0,
    status_title: String(o.status ?? ''),
    customer: String(o.billing?.first_name ?? '') + (o.billing?.last_name ? ` ${o.billing.last_name}` : ''),
    phone: String(o.billing?.phone ?? ''),
    city: String(o.billing?.city ?? ''),
    address: String(o.billing?.address_1 ?? ''),
    shop_name: '',
    vendor_id: 0,
    tracking_code: '',
    total: parseInt(String(o.total ?? '0').replace(/\D/g, ''), 10) || 0,
    total_toman: parseInt(String(o.total ?? '0').replace(/\D/g, ''), 10) || 0,
    items: (Array.isArray(o.line_items) ? o.line_items : []).filter(isPlainObject).map((it) => ({
      title: String(it.name ?? ''),
      qty: parseInt(it.quantity ?? 1, 10) || 1,
      price: parseInt(String(it.price ?? it.total ?? '0').replace(/\D/g, ''), 10) || 0,
      product_id: parseInt(it.product_id ?? 0, 10) || 0,
    })),
    created_at: String(o.date_created_gmt ?? o.date_created ?? ''),
    note: '',
  }));
  return { rows, errors: [] };
}

async function shopByVendor(cn, vid) {
  const shops = bslAllShops(cn).filter((s) => String(s.token ?? '').trim() !== '');
  if (vid > 0) {
    const hit = shops.find((s) => (parseInt(s.vendor_id ?? 0, 10) || 0) === vid);
    if (hit) return hit;
  }
  return shops[0] || null;
}

// ------------------------------------------------------------ report/diagnose

async function buildSyncReport(svc, store) {
  const cn = await store.loadConnections();
  const matrix = await matrixResultLoad(store).catch(() => ({}));
  const wooQ = await svc.readQueue('woo');
  const bslQ = await svc.readQueue('bsl');
  const pipe = await syncPipelineRows(store);
  const stageCounts = {};
  for (const r of pipe) stageCounts[r.stage || 'unknown'] = (stageCounts[r.stage || 'unknown'] ?? 0) + 1;
  const wooP = await svc.readProgress('woo');
  const bslP = await svc.readProgress('bsl');
  return {
    ok: true,
    generated_at: nowSec(),
    version: LEGACY_VERSION,
    matrix: {
      generated_at: matrix.generated_at ?? 0,
      summary: matrix.summary ?? null,
      row_count: matrix.row_count ?? (Array.isArray(matrix.rows) ? matrix.rows.length : 0),
    },
    queues: {
      woo: {
        total: wooQ.entries.length,
        waiting: wooQ.entries.filter((e) => e.status === 'waiting').length,
        running: wooQ.entries.filter((e) => e.status === 'running').length,
        done: wooQ.entries.filter((e) => e.status === 'done').length,
        progress: { sent: wooP.sent ?? 0, updated: wooP.updated ?? 0, failed: wooP.failed ?? 0, total: wooP.total ?? 0 },
      },
      bsl: {
        total: bslQ.entries.length,
        waiting: bslQ.entries.filter((e) => e.status === 'waiting').length,
        running: bslQ.entries.filter((e) => e.status === 'running').length,
        done: bslQ.entries.filter((e) => e.status === 'done').length,
        progress: { sent: bslP.sent ?? 0, updated: bslP.updated ?? 0, failed: bslP.failed ?? 0, total: bslP.total ?? 0 },
      },
    },
    pipeline: { total: pipe.length, by_stage: stageCounts },
    connections: {
      woo_configured: Boolean(cn.woocommerce?.store_url && cn.woocommerce?.consumer_key && cn.woocommerce?.consumer_secret),
      basalam_configured: Boolean(String(cn.basalam?.token ?? '').trim() && (parseInt(cn.basalam?.vendor_id ?? 0, 10) || 0) > 0),
      shops: bslAllShops(cn).length,
    },
  };
}

async function buildDiagnose(svc, store) {
  const cn = await store.loadConnections();
  const checks = [];
  const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
  checks.push({
    name: 'woocommerce_api', ok: Boolean(w.store_url && w.consumer_key && w.consumer_secret),
    detail: w.store_url ? String(w.store_url) : 'آدرس فروشگاه تنظیم نیست',
  });
  checks.push({
    name: 'basalam_token', ok: Boolean(String(cn.basalam?.token ?? '').trim()),
    detail: cn.basalam?.token ? 'تنظیم شده' : 'توکن تنظیم نیست',
  });
  checks.push({
    name: 'basalam_vendor', ok: (parseInt(cn.basalam?.vendor_id ?? 0, 10) || 0) > 0,
    detail: `vendor_id=${cn.basalam?.vendor_id ?? 0}`,
  });
  const wooQ = await svc.readQueue('woo');
  const bslQ = await svc.readQueue('bsl');
  checks.push({ name: 'woo_queue', ok: true, detail: `${wooQ.entries.length} ردیف` });
  checks.push({ name: 'bsl_queue', ok: true, detail: `${bslQ.entries.length} ردیف` });
  const matrix = await matrixResultLoad(store).catch(() => ({}));
  checks.push({
    name: 'matrix_result', ok: Boolean(matrix && matrix.generated_at),
    detail: matrix.generated_at ? `ساخته‌شده در ${matrix.generated_at}` : 'هنوز ساخته نشده',
  });
  return { ok: checks.every((c) => c.ok), checks, generated_at: nowSec() };
}

// ------------------------------------------------------------ GET

export async function handleSyncGet(svc, notifier, store, q, res) {
  const cn = () => store.loadConnections();
  const has = (...names) => names.some((n) => q.has(n));

  // ---- matrix
  if (has('sync_matrix_start')) {
    const c = await cn();
    const out = await startMatrixBuild(svc, store, c, {
      profile: q.get('profile') || q.get('profile_key') || 'all',
      source: q.get('source') || 'manual',
      selected_destinations: parseDestinations(q.get('selected_destinations') || q.get('destinations') || q.get('dest')),
      resume: q.get('resume') === '1',
    });
    return sendJson(res, out.ok ? 200 : 400, out);
  }
  if (has('sync_matrix_stop')) {
    svc._matrixStop = true;
    return sendJson(res, 200, { ok: true, msg: 'توقف درخواست شد' });
  }
  if (has('sync_matrix_fix_start')) {
    const c = await cn();
    const out = await startMatrixFix(svc, store, c, { only: q.get('only') || 'all' });
    return sendJson(res, out.ok ? 200 : 400, out);
  }
  if (has('sync_matrix_fix_stop')) {
    svc._matrixFixStop = true;
    return sendJson(res, 200, { ok: true, msg: 'توقف درخواست شد' });
  }
  if (has('sync_matrix_fix_row')) {
    const c = await cn();
    const out = await fixMatrixRow(svc, store, c, q.get('bare') || q.get('title') || '');
    return sendJson(res, out.ok ? 200 : 400, out);
  }
  if (has('matrix_reprice')) {
    const c = await cn();
    const out = await startMatrixFix(svc, store, c, { only: 'price' });
    return sendJson(res, out.ok ? 200 : 400, out);
  }
  if (has('sync_matrix_status') || has('matrix_execution_status')) {
    const progress = await matrixProgressRead(store);
    const result = await matrixResultLoad(store).catch(() => ({}));
    return sendJson(res, 200, {
      ok: true, ...progress,
      running: Boolean(svc._matrixRunning || progress.running),
      summary: result.summary ?? progress.summary ?? null,
      row_count: result.row_count ?? progress.row_count ?? 0,
    });
  }
  if (has('sync_matrix_fix_status')) {
    const progress = await matrixProgressRead(store, true);
    return sendJson(res, 200, { ok: true, ...progress, running: Boolean(svc._matrixFixRunning || progress.running) });
  }
  if (has('internal_matrix_feedback')) {
    const result = await matrixResultLoad(store).catch(() => ({}));
    return sendJson(res, 200, { ok: true, summary: result.summary ?? null, generated_at: result.generated_at ?? 0 });
  }

  // ---- manual sync + pipeline
  if (q.has('manual_sync') && !q.has('manual_sync_status') && !q.has('manual_sync_stop')) {
    const pk = q.get('profile') || q.get('profile_key') || '';
    const out = await svc.manualSyncProgressRead();
    if (out.running && String(out.profile_key ?? '') === pk) {
      return sendJson(res, 200, { ok: true, already_running: true, msg: 'در حال اجراست', progress: out });
    }
    svc.startManualSync(pk, { resume: q.get('resume') === '1', force: true });
    return sendJson(res, 200, { ok: true, started: true, profile_key: pk });
  }
  if (has('manual_sync_stop')) {
    return sendJson(res, 200, await svc.manualSyncStop());
  }
  if (has('manual_sync_status')) {
    const p = await svc.manualSyncProgressRead();
    return sendJson(res, 200, { ok: true, ...p, running: Boolean(svc._manualRunning || p.running) });
  }
  if (has('sync_pipeline_status')) {
    await svc.reconcilePipeline().catch(() => {});
    const rows = await syncPipelineRows(store);
    return sendJson(res, 200, { ok: true, rows, count: rows.length });
  }
  if (has('sync_pipeline_control')) {
    const pk = q.get('profile_key') || '';
    const control = q.get('control') || '';
    if (!pk || !['stop', 'continue'].includes(control)) {
      return sendJson(res, 400, { ok: false, error: 'invalid_control' });
    }
    const rows = await syncPipelineRows(store);
    const row = rows.find((r) => String(r.profile_key ?? '') === pk);
    if (!row) return sendJson(res, 404, { ok: false, error: 'pipeline_not_found' });
    if (control === 'stop') {
      await svc.requestStop('woo', '', '⏹ از پنل خط لوله متوقف شد');
      await svc.requestStop('bsl', '', '⏹ از پنل خط لوله متوقف شد');
      await syncPipelineMark(store, pk, String(row.profile_name ?? pk), 'paused', 'pipeline', { paused_by: 'user' });
      return sendJson(res, 200, { ok: true, action: 'stop', profile_key: pk });
    }
    await syncPipelineMark(store, pk, String(row.profile_name ?? pk), 'send', 'pipeline', { paused_by: '' });
    svc.startManualSync(pk, { resume: true });
    return sendJson(res, 200, { ok: true, action: 'continue', profile_key: pk });
  }
  if (has('sync_pipeline_clear_done')) {
    return sendJson(res, 200, await syncPipelineClearDone(store));
  }
  if (has('sync_status')) {
    const rows = await syncPipelineRows(store);
    const mp = await svc.manualSyncProgressRead();
    return sendJson(res, 200, { ok: true, pipeline: rows, manual_sync: mp });
  }
  if (has('sync_report')) {
    return sendJson(res, 200, await buildSyncReport(svc, store));
  }
  if (has('sync_diagnose')) {
    return sendJson(res, 200, await buildDiagnose(svc, store));
  }

  // ---- retire
  if (has('retire_run')) {
    const c = await cn();
    const pk = q.get('profile_key') || q.get('profile') || '';
    const profiles = await store.loadProfiles();
    const profile = profiles[pk];
    if (!isPlainObject(profile)) return sendJson(res, 200, { ok: false, error: 'پروفایل یافت نشد' });
    const target = ['woo', 'bsl', 'both'].includes(q.get('target')) ? q.get('target') : 'both';
    let items = mergeRetireItems(collectOosRetireItems(profile), Array.isArray(profile._retire_pending) ? profile._retire_pending : []);
    const keysRaw = q.get('keys') || '';
    if (keysRaw) {
      const wanted = new Set(keysRaw.split(',').map((x) => x.trim()).filter(Boolean));
      const extra = [];
      for (const p of profileOrderedProducts(profile)) {
        if (wanted.has(String(p.key))) extra.push({ title: p.title, key: p.key, reason: 'درخواست دستی' });
      }
      items = mergeRetireItems(items, extra);
    }
    const mode = q.get('mode') || (String(c.retire_mode ?? 'off') === 'off' ? 'delete' : String(c.retire_mode));
    const result = await svc.retireRemoved(c, items, target, mode, Array.isArray(profile.products) ? profile.products.length : 0, {
      dryRun: q.get('dry_run') === '1', profileKey: pk,
    });
    return sendJson(res, 200, { ok: true, result });
  }
  if (has('retire_log')) {
    const d = await store.readJsonRaw('retire_log.json');
    const rows = Array.isArray(d) ? d.slice(-50).reverse() : [];
    return sendJson(res, 200, { ok: true, rows });
  }
  if (has('retire_log_clear')) {
    await store.writeJson('retire_log.json', []);
    return sendJson(res, 200, { ok: true });
  }

  // ---- polls + queues
  if (has('poll_woo')) return sendJson(res, 200, await svc.pollPayload('woo'));
  if (has('poll_bsl')) return sendJson(res, 200, await svc.pollPayload('bsl', q.get('queue_id') || ''));
  if (q.get('action') === 'bsl_backend') {
    return sendJson(res, 200, await svc.startBslQueue(q.get('queue_id') || '', q.get('lane') || ''));
  }
  if (has('woo_stop')) return sendJson(res, 200, { ok: true, ...(await svc.requestStop('woo', q.get('queue_id') || '', '❌ ارسال ووکامرس توسط کاربر متوقف شد')), msg: 'فرآیند ووکامرس متوقف شد' });
  if (has('bsl_stop')) return sendJson(res, 200, { ok: true, ...(await svc.requestStop('bsl', q.get('queue_id') || '', '❌ ارسال باسلام توسط کاربر متوقف شد')), msg: 'فرآیند باسلام متوقف شد' });

  const queueGet = async (kind, name) => {
    if (!q.has(name)) return false;
    if (name.endsWith('_status')) return sendJson(res, 200, await svc.queueStatusPayload(kind));
    if (name.endsWith('_detail')) return sendJson(res, 200, await svc.queueDetailPayload(kind, q.get('queue_id') || q.get('id') || ''));
    if (name.endsWith('_delete')) return sendJson(res, 200, await svc.deleteQueueRow(kind, q.get('queue_id') || q.get('id') || ''));
    if (name.endsWith('_clear_done')) return sendJson(res, 200, await svc.clearDone(kind));
    if (name.endsWith('_add')) {
      const c = await cn();
      const pk = q.get('profile_key') || q.get('profile') || '';
      const profiles = await store.loadProfiles();
      const profile = profiles[pk];
      if (!isPlainObject(profile)) return sendJson(res, 200, { ok: false, error: 'پروفایل یافت نشد' });
      const enq = await svc.enqueueSends(pk, profile, c, { trigger: 'queue_add', target: kind, lane: q.get('profile_lane') || q.get('lane') || undefined });
      if (kind === 'woo' && enq.woo) svc.startWooQueue(enq.woo_id);
      if (kind === 'bsl' && enq.bsl) svc.startBslQueue(enq.bsl_ids?.[0] || '', enq.lane || '');
      return sendJson(res, 200, { ok: true, ...enq });
    }
    if (name.endsWith('_start_next') || name.endsWith('_start_server')) {
      const qid = q.get('queue_id') || '';
      if (kind === 'woo') return sendJson(res, 200, await svc.startWooQueue(qid));
      if (name.endsWith('_start_next')) return sendJson(res, 200, await svc.startNextBslInLane(q.get('lane') || ''));
      return sendJson(res, 200, await svc.startBslQueue(qid, q.get('lane') || ''));
    }
    if (kind === 'bsl' && name.endsWith('_restart_server')) {
      return sendJson(res, 200, await svc.restartBslQueueRow(q.get('queue_id') || q.get('id') || ''));
    }
    if (kind === 'bsl' && name.endsWith('_cancel')) {
      return sendJson(res, 200, await svc.cancelBslQueueRow(q.get('queue_id') || q.get('id') || ''));
    }
    return false;
  };
  if (await queueGet('woo', 'woo_queue_status')) return true;
  if (await queueGet('woo', 'woo_queue_detail')) return true;
  if (await queueGet('woo', 'woo_queue_delete')) return true;
  if (await queueGet('woo', 'woo_queue_clear_done')) return true;
  if (await queueGet('woo', 'woo_queue_add')) return true;
  if (await queueGet('woo', 'woo_queue_start_next')) return true;
  if (await queueGet('woo', 'woo_queue_start_server')) return true;
  if (await queueGet('bsl', 'bsl_queue_status')) return true;
  if (await queueGet('bsl', 'bsl_queue_detail')) return true;
  if (await queueGet('bsl', 'bsl_queue_delete')) return true;
  if (await queueGet('bsl', 'bsl_queue_clear_done')) return true;
  if (await queueGet('bsl', 'bsl_queue_add')) return true;
  if (await queueGet('bsl', 'bsl_queue_start_next')) return true;
  if (await queueGet('bsl', 'bsl_queue_start_server')) return true;
  if (await queueGet('bsl', 'bsl_queue_restart_server')) return true;
  if (await queueGet('bsl', 'bsl_queue_cancel')) return true;

  if (has('bsl_send_one')) {
    const out = await svc.bslSendOne(q.get('profile_key') || q.get('profile') || '', q.get('key') || q.get('item_key') || '');
    return sendJson(res, 200, out);
  }
  if (has('bsl_send_feedback')) {
    const qid = q.get('queue_id') || '';
    const progress = await svc.progressForQueue('bsl', qid || '');
    const detail = qid ? await svc.queueDetailPayload('bsl', qid) : { ok: false };
    const queue = await svc.readQueue('bsl');
    const runningCount = queue.entries.filter((e) => e.status === 'running').length;
    return sendJson(res, 200, {
      ok: true, ...progress,
      queue_id: qid || progress.queue_id || '',
      entry: detail.entry ?? null,
      running_count: runningCount,
      has_more: queue.entries.some((e) => e.status === 'waiting'),
      repaired: q.get('repair') === '1' ? { attempted: true } : undefined,
    });
  }

  // ---- test connections
  if (has('test_woo')) {
    const c = await cn();
    const w = isPlainObject(c.woocommerce) ? c.woocommerce : {};
    const r = await wooTestConnection(w);
    return sendJson(res, 200, { ok: Boolean(r.ok), code: r.code ?? 0, error: r.error ?? '', body: r.body ?? null });
  }

  // ---- urgent single-product sync
  if (has('urgent_product_sync')) {
    const c = await cn();
    const pk = q.get('profile_key') || q.get('profile') || '';
    const pkey = q.get('key') || q.get('item_key') || '';
    const profiles = await store.loadProfiles();
    const profile = profiles[pk];
    if (!isPlainObject(profile)) return sendJson(res, 200, { ok: false, error: 'پروفایل یافت نشد' });
    const item = profileOrderedProducts(profile).find((p) => String(p.key) === pkey);
    if (!item) return sendJson(res, 200, { ok: false, error: 'محصول یافت نشد' });
    const out = { ok: true };
    const w = isPlainObject(c.woocommerce) ? c.woocommerce : {};
    if (w.store_url && w.consumer_key) {
      const profP = profileFinalPrice(profile, String(item.price ?? ''));
      const price = profP > 0 ? destAdjustPrice(profP, { mode: String(w.price_mode ?? 'none'), val: parseFloat(w.price_val ?? 0) || 0, round: parseInt(w.price_round ?? 0, 10) || 0 }) : 0;
      const ex = await wooFindExistingSmart(store, w, String(item.title ?? ''), String(profile.titleSuffix ?? ''), String(item.key ?? '')).catch(() => null);
      const payload = {
        name: String(item.title ?? ''), type: 'simple', regular_price: String(price),
        status: String(w.default_status ?? 'draft'), manage_stock: Boolean(w.manage_stock),
        stock_quantity: effectiveStock(item, parseInt(w.stock_quantity ?? 10, 10) || 10),
      };
      const r = await wooUpsertWithMode(store, w, payload, ex, String(item.key ?? ''));
      out.woo = { ok: r.ok, id: r.body?.id ?? null, error: r.error ?? '' };
    }
    const shops = bslAllShops(c).filter((s) => bslShopSelectedForSend(c, parseInt(s.vendor_id ?? 0, 10) || 0));
    out.bsl = [];
    for (const shop of shops) {
      const r = await bslUpsertToShop(store, c, shop, item, { profile });
      out.bsl.push({ vendor_id: shop.vendor_id, ok: r.ok, id: r.id ?? null, error: r.error ?? '' });
    }
    out.ok = (out.woo ? out.woo.ok : true) && out.bsl.every((x) => x.ok);
    return sendJson(res, 200, out);
  }

  // ---- basalam shop admin
  if (has('bsl_products')) {
    const c = await cn();
    const vid = parseInt(q.get('vendor_id') || '0', 10) || 0;
    const shop = await shopByVendor(c, vid);
    if (!shop) return sendJson(res, 200, { ok: false, error: 'غرفه تنظیم نیست' });
    const page = Math.max(1, parseInt(q.get('page') || '1', 10) || 1);
    const r = await bslReqRead(c, String(shop.token), `vendors/${shop.vendor_id}/products?per_page=20&page=${page}&statuses=2976&statuses=3790`);
    if (!r.ok) return sendJson(res, 200, { ok: false, error: bslErrText(r) || `HTTP ${r.code}` });
    return sendJson(res, 200, { ok: true, rows: r.body?.data ?? [], page, vendor_id: shop.vendor_id });
  }
  if (has('bsl_change_status')) {
    const c = await cn();
    const vid = parseInt(q.get('vendor_id') || '0', 10) || 0;
    const shop = await shopByVendor(c, vid);
    const pid = parseInt(q.get('product_id') || q.get('id') || '0', 10) || 0;
    const status = parseInt(q.get('status') || '2976', 10) || 2976;
    if (!shop || !pid) return sendJson(res, 200, { ok: false, error: 'ورودی ناقص' });
    const r = await bslSetProductStatus(c, String(shop.token), parseInt(shop.vendor_id ?? 0, 10) || 0, pid, status);
    return sendJson(res, 200, { ok: Boolean(r.ok), code: r.code ?? 0, error: bslErrText(r) });
  }
  if (has('bsl_delete_product')) {
    const c = await cn();
    const vid = parseInt(q.get('vendor_id') || '0', 10) || 0;
    const shop = await shopByVendor(c, vid);
    const pid = parseInt(q.get('product_id') || q.get('id') || '0', 10) || 0;
    if (!shop || !pid) return sendJson(res, 200, { ok: false, error: 'ورودی ناقص' });
    const r = await bslDeleteProduct(c, String(shop.token), parseInt(shop.vendor_id ?? 0, 10) || 0, pid);
    return sendJson(res, 200, { ok: Boolean(r.ok), code: r.code ?? 0, error: bslErrText(r) });
  }
  if (has('bsl_activate_batch')) {
    const c = await cn();
    const vid = parseInt(q.get('vendor_id') || '0', 10) || 0;
    const shop = await shopByVendor(c, vid);
    const ids = (q.get('ids') || '').split(',').map((x) => parseInt(x.trim(), 10) || 0).filter(Boolean);
    if (!shop || !ids.length) return sendJson(res, 200, { ok: false, error: 'ورودی ناقص' });
    let activated = 0; let failed = 0;
    for (const id of ids) {
      const r = await bslSetProductStatus(c, String(shop.token), parseInt(shop.vendor_id ?? 0, 10) || 0, id, 2976);
      if (r.ok) activated++; else failed++;
    }
    return sendJson(res, 200, { ok: failed === 0, activated, failed });
  }
  if (has('bsl_fix_cat')) {
    const c = await cn();
    const vid = parseInt(q.get('vendor_id') || '0', 10) || 0;
    const shop = await shopByVendor(c, vid);
    const catId = parseInt(q.get('category_id') || q.get('cat_id') || '0', 10) || 0;
    const ids = (q.get('ids') || q.get('id') || '').split(',').map((x) => parseInt(x.trim(), 10) || 0).filter(Boolean);
    if (!shop || !catId || !ids.length) return sendJson(res, 200, { ok: false, error: 'ورودی ناقص' });
    let fixed = 0; let failed = 0;
    for (const id of ids) {
      const r = await bslEditProduct(c, String(shop.token), parseInt(shop.vendor_id ?? 0, 10) || 0, id, { category_id: catId });
      if (r.ok) fixed++; else failed++;
    }
    return sendJson(res, 200, { ok: failed === 0, fixed, failed });
  }
  if (has('bsl_clear_temp')) {
    await store.writeJson('bsl_products_temp.json', []).catch(() => {});
    await store.writeJson('woo_products_temp.json', []).catch(() => {});
    return sendJson(res, 200, { ok: true });
  }
  if (false && (has('bsl_ai_category') || has('bsl_ai_cat_queue'))) {
    return sendJson(res, 200, { ok: false, deferred: true, error: 'ai_category_not_ported_yet' });
  }
  if (has('bsl_rejected_cats')) {
    const cached = await bslCatsRead(store).catch(() => ({ items: [] }));
    return sendJson(res, 200, { ok: true, items: [], categories: cached.items?.slice(0, 50) ?? [] });
  }
  if (has('bsl_download_ai_texts')) {
    const profiles = await store.loadProfiles();
    const lines = [];
    for (const profile of Object.values(profiles)) {
      if (!isPlainObject(profile)) continue;
      for (const p of profileOrderedProducts(profile).slice(0, 5000)) {
        lines.push(`${p.title}\n${String(p.long_desc ?? p.short_desc ?? '').replace(/<[^>]*>/g, ' ').trim()}\n---`);
      }
    }
    const body = lines.join('\n');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=UTF-8', 'Content-Disposition': 'attachment; filename="ai_texts.txt"' });
    res.end(body);
    return true;
  }
  if (has('basalam_excel_status')) {
    let exports = [];
    for (const name of ['.basalam-excel.json', 'bsl_excel_state.json']) {
      const d = await store.readJsonRaw(name).catch(() => null);
      if (isPlainObject(d) && Array.isArray(d.exports)) { exports = d.exports.slice().reverse(); break; }
    }
    return sendJson(res, 200, { ok: true, exports, version: LEGACY_VERSION });
  }
  if (has('auto_catalog')) {
    return sendJson(res, 200, {
      ok: true, models: [], providers: {}, tags: {}, tasks: [],
      intervals: [5, 15, 30, 60, 180, 360, 1440].map((m) => ({ m, label: `${m} دقیقه` })),
      deferred: 'ai_catalog_stage8',
    });
  }

  // ---- orders / chats
  if (has('bsl_orders_list')) {
    const c = await cn();
    const per = Math.min(30, Math.max(5, parseInt(q.get('per_page') || q.get('limit') || '20', 10) || 20));
    const statusesRaw = q.get('statuses') || '';
    const statuses = statusesRaw ? statusesRaw.split(',').map((x) => parseInt(x, 10) || 0).filter(Boolean) : null;
    const { rows, errors, next_cursor } = await listBslOrders(store, c, {
      perPage: per, shopId: parseInt(q.get('shop_id') || '0', 10) || 0, statuses,
      cursor: q.get('cursor') || '',
    });
    return sendJson(res, 200, { ok: errors.length === 0 || rows.length > 0, rows, total: rows.length, errors, next_cursor });
  }
  if (has('bsl_chats_list')) {
    const c = await cn();
    const out = await bslChatsList(c, {
      limit: parseInt(q.get('limit') || '20', 10) || 20,
      filter: q.get('filter') || 'all',
    });
    return sendJson(res, 200, out);
  }
  if (has('bsl_chat_messages')) {
    const c = await cn();
    const vid = parseInt(q.get('vendor_id') || '0', 10) || 0;
    const shop = await shopByVendor(c, vid);
    if (!shop) return sendJson(res, 200, { ok: false, error: 'غرفه تنظیم نیست' });
    const chatId = parseInt(q.get('chat_id') || q.get('id') || '0', 10) || 0;
    const out = await bslFetchChatMessages(c, String(shop.token), chatId);
    return sendJson(res, 200, out.ok ? { ok: true, rows: out.rows, messages: out.rows } : { ok: false, error: bslErrText(out) || `HTTP ${out.code}` });
  }
  if (has('bsl_chat_reply')) {
    const c = await cn();
    const vid = parseInt(q.get('vendor_id') || '0', 10) || 0;
    const shop = await shopByVendor(c, vid);
    if (!shop) return sendJson(res, 200, { ok: false, error: 'غرفه تنظیم نیست' });
    const chatId = parseInt(q.get('chat_id') || q.get('id') || '0', 10) || 0;
    const text = q.get('text') || q.get('message') || '';
    const r = await bslSendChatMessage(c, String(shop.token), chatId, text);
    return sendJson(res, 200, { ok: Boolean(r.ok), code: r.code ?? 0, error: bslErrText(r) });
  }
  if (has('bsl_chat_routes')) {
    const c = await cn();
    const routes = {};
    for (const ch of ['telegram', 'baleh', 'rubika']) {
      const cfg = isPlainObject(c[ch]) ? c[ch] : {};
      routes[ch] = {
        chat_id: String(cfg.chat_id ?? ''), all_same: Boolean(cfg.all_same),
        chat_ids: isPlainObject(cfg.chat_ids) ? cfg.chat_ids : {},
      };
    }
    return sendJson(res, 200, { ok: true, routes, ...routes });
  }
  if (has('bsl_chat_routes_save')) {
    await store.withLock('connections.json', async () => {
      const c = await cn();
      for (const ch of ['telegram', 'baleh', 'rubika']) {
        const cfg = isPlainObject(c[ch]) ? { ...c[ch] } : {};
        const ids = isPlainObject(cfg.chat_ids) ? { ...cfg.chat_ids } : {};
        const general = q.get(`${ch}_chat_id`) || q.get(`${ch}_general_chat_id`);
        if (general !== null && general !== '') cfg.chat_id = general;
        const conv = q.get(`${ch}_conversations_chat_id`) || q.get(`${ch}_conversation_chat_id`);
        if (conv) ids.conversations = conv;
        const ord = q.get(`${ch}_orders_chat_id`);
        if (ord) ids.orders = ord;
        const vis = q.get(`${ch}_visits_chat_id`);
        if (vis) ids.visits = vis;
        const allSame = q.get(`${ch}_all_same`);
        if (allSame !== null && allSame !== '') cfg.all_same = allSame === '1' || allSame === 'true';
        cfg.chat_ids = ids;
        c[ch] = cfg;
      }
      await store.writeJson('connections.json', c);
    });
    return sendJson(res, 200, { ok: true, msg: 'مسیرهای اعلان ذخیره شد' });
  }
  if (false && has('bsl_chat_response_stats')) {
    return sendJson(res, 200, { ok: true, stats: { sent: 0, received: 0 }, deferred: 'auto_reply_stage8' });
  }
  if (has('bsl_notify_selected')) {
    const c = await cn();
    const kind = q.get('kind') || '';
    const idsRaw = (q.get('ids') || '').trim();
    const want = idsRaw ? new Set(idsRaw.split(',').map((x) => parseInt(x.trim(), 10) || 0).filter(Boolean)) : null;
    const digest = q.get('digest') === '1' || q.get('digest') === 'true';
    const { notifPrereq } = await import('./notify.mjs');
    const why = notifPrereq(c);
    if (why) return sendJson(res, 200, { ok: false, error: why });
    const messages = [];
    if (kind === 'orders') {
      const { rows } = await listBslOrders(store, c, { perPage: 30 });
      const picked = want ? rows.filter((r) => want.has(r.parcel_id)) : rows.filter((r) => [5017, 3572].includes(r.status_id));
      for (const r of picked) messages.push({ text: bslParcelMsg(r), route: 'orders' });
    } else if (kind === 'chats') {
      const chats = await bslChatsList(c, { limit: 30, filter: want ? 'all' : 'unseen' });
      if (!chats.ok) return sendJson(res, 200, { ok: false, error: chats.error });
      const picked = want ? chats.rows.filter((r) => want.has(r.chat_id)) : chats.rows;
      for (const r of picked) messages.push({ text: bslChatMsg(r), route: 'conversations' });
    } else {
      return sendJson(res, 200, { ok: false, error: 'kind نامعتبر است' });
    }
    let sent = 0; let failed = 0;
    const results = [];
    if (digest && messages.length) {
      const joined = messages.map((m) => m.text).join('\n\n———\n\n');
      const r = await notifier.notifSend(c, joined, 'order', [], messages[0].route, false);
      const okAny = Object.values(r).includes('sent');
      sent = okAny ? messages.length : 0;
      failed = okAny ? 0 : messages.length;
      results.push(r);
    } else {
      for (const m of messages) {
        const r = await notifier.notifSend(c, m.text, 'order', [], m.route, false);
        if (Object.values(r).includes('sent')) sent++; else failed++;
        results.push(r);
      }
    }
    return sendJson(res, 200, { ok: failed === 0, sent, failed, total: messages.length, results });
  }
  if (has('bsl_status_overview')) {
    const c = await cn();
    const [wooS, bslS] = await Promise.all([svc.queueStatusPayload('woo'), svc.queueStatusPayload('bsl')]);
    return sendJson(res, 200, {
      ok: true,
      shops: bslAllShops(c).map((s) => ({ vendor_id: s.vendor_id, shop_name: s.shop_name, is_default: s.is_default })),
      queues: { woo: { total: wooS.queue_count, running: wooS.running, waiting: wooS.waiting }, bsl: { total: bslS.queue_count, running: bslS.running, waiting: bslS.waiting } },
    });
  }
  if (has('basalam_webhook')) {
    return sendJson(res, 200, { ok: true, msg: 'webhook_ready' });
  }

  // ---- orders manager (GET form)
  if (q.has('orders_mgr_api')) {
    return handleOrdersMgr(svc, store, q, {}, res, 'GET');
  }

  // ---- store chat
  if (q.has('store_chat_api')) {
    return handleStoreChat(store, q, {}, res);
  }

  return false;
}

async function handleOrdersMgr(svc, store, q, fields, res, method) {
  const val = (n) => String(fields?.[n] ?? q.get(n) ?? '');
  const act = (val('orders_mgr_api') || 'list').trim() || 'list';
  const cn = await store.loadConnections();

  if (act === 'list') {
    const channel = ['all', 'bsl', 'woo'].includes(val('channel')) ? val('channel') : 'all';
    const perPage = Math.min(30, Math.max(5, parseInt(val('per_page') || '20', 10) || 20));
    const page = Math.max(1, parseInt(val('page') || '1', 10) || 1);
    const shopId = parseInt(val('shop_id') || '0', 10) || 0;
    const statusFilter = val('status') || 'all';
    const search = val('q') || '';
    const rows = [];
    const errors = [];
    let bslRows = []; let wooRows = []; let nextCursor = '';
    if (channel === 'all' || channel === 'bsl') {
      const statuses = statusFilter === 'unsent' ? [5017, 3572]
        : /^\d+$/.test(statusFilter) && parseInt(statusFilter, 10) > 0 ? [parseInt(statusFilter, 10)] : null;
      const out = await listBslOrders(store, cn, { perPage, shopId, statuses, cursor: val('cursor') });
      bslRows = out.rows; nextCursor = out.next_cursor;
      errors.push(...out.errors);
      if (statusFilter === 'problem') {
        bslRows = bslRows.filter((r) => [5017, 3572, 3740, 4633, 5075, 3233, 6440].includes(r.status_id));
      }
    }
    if (channel === 'all' || channel === 'woo') {
      const out = await listWooOrders(cn, { perPage, page, status: statusFilter });
      wooRows = out.rows;
      errors.push(...out.errors);
    }
    let all = [...bslRows, ...wooRows];
    if (search) {
      const needle = search.toLowerCase();
      all = all.filter((r) => [r.parcel_id, r.order_id, r.customer, r.phone, r.city, r.shop_name, r.tracking_code,
        ...(r.items || []).map((i) => i.title)].join(' ').toLowerCase().includes(needle));
    }
    return sendJson(res, 200, {
      ok: true, rows: all, total: all.length,
      bsl_count: bslRows.length, woo_count: wooRows.length,
      next_cursor: nextCursor, woo_has_more: wooRows.length >= perPage,
      errors, channel, page,
    });
  }

  if (act === 'detail') {
    const channel = val('channel') || 'bsl';
    if (channel === 'woo') {
      const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
      const oid = parseInt(val('order_id') || val('id') || '0', 10) || 0;
      const r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'GET', `orders/${oid}`, null, 30);
      if (!r.ok) return sendJson(res, 200, { ok: false, error: `HTTP ${r.code ?? 0}` });
      return sendJson(res, 200, { ok: true, order: r.body });
    }
    const vid = parseInt(val('vendor_id') || '0', 10) || 0;
    const shop = await shopByVendor(cn, vid);
    if (!shop) return sendJson(res, 200, { ok: false, error: 'غرفه تنظیم نیست' });
    const pid = parseInt(val('parcel_id') || val('id') || '0', 10) || 0;
    const r = await bslReqRead(cn, String(shop.token), `vendor-parcels/${pid}`);
    if (!r.ok) return sendJson(res, 200, { ok: false, error: bslErrText(r) || `HTTP ${r.code}` });
    const np = s4OrderMgrNormalizeBslFull(r.body?.data ?? r.body, String(shop.shop_name ?? ''), parseInt(shop.vendor_id ?? 0, 10) || 0, await notesLoad(store));
    return sendJson(res, 200, { ok: true, order: np, raw: r.body });
  }

  if (act === 'forward_msgr') {
    const channel = val('channel') || 'bsl';
    let text = '';
    if (channel === 'woo') {
      const out = await listWooOrders(cn, { perPage: 30 });
      const oid = parseInt(val('order_id') || val('id') || '0', 10) || 0;
      const row = out.rows.find((r) => r.order_id === oid);
      if (!row) return sendJson(res, 200, { ok: false, error: 'سفارش یافت نشد' });
      text = bslParcelMsg(row, '🛒 سفارش ووکامرس');
    } else {
      const vid = parseInt(val('vendor_id') || '0', 10) || 0;
      const out = await listBslOrders(store, cn, { perPage: 30, shopId: vid });
      const pid = parseInt(val('parcel_id') || val('id') || '0', 10) || 0;
      const row = out.rows.find((r) => r.parcel_id === pid);
      if (!row) return sendJson(res, 200, { ok: false, error: 'مرسوله یافت نشد' });
      text = bslParcelMsg(row);
    }
    return sendJson(res, 200, { ok: true, forwarded: true, note: 'forward_via_notif_selected' });
  }

  if (act === 'bsl_action') {
    const pid = parseInt(val('parcel_id') || '0', 10) || 0;
    const vid = parseInt(val('vendor_id') || '0', 10) || 0;
    const subAct = val('sub_action');
    if (pid <= 0) return sendJson(res, 200, { ok: false, error: 'شناسهٔ مرسوله نامعتبر است' });
    const shop = await shopByVendor(cn, vid);
    const vidActual = shop ? parseInt(shop.vendor_id ?? 0, 10) || 0 : vid;
    if (subAct === 'save_note') {
      const saved = await notesSaveOne(store, `bsl:${vidActual}:${pid}`, {
        tracking_code: val('tracking_code'), carrier: val('carrier'), admin_note: val('admin_note'),
      });
      return sendJson(res, 200, { ok: true, message: 'یادداشت و کد رهگیری در پروندهٔ مرسوله ذخیره شد', meta: saved });
    }
    if (!shop) return sendJson(res, 200, { ok: false, error: 'توکن غرفه یافت نشد' });
    if (subAct === 'set_preparation') {
      const tries = [
        ['POST', `vendor-parcels/${pid}/set-preparation`, {}],
        ['POST', `vendor-parcels/${pid}/confirm`, {}],
        ['PATCH', `vendor-parcels/${pid}`, { status: 3237 }],
      ];
      const { bslReq } = await import('./basalam.mjs');
      for (const [m, ep, bd] of tries) {
        const r = await bslReq(cn, String(shop.token), m, ep, bd);
        if (r.ok) return sendJson(res, 200, { ok: true, message: 'مرسوله وارد وضعیت «در حال آماده‌سازی» شد' });
      }
      return sendJson(res, 200, { ok: false, error: 'تغییر وضعیت ناموفق بود' });
    }
    if (subAct === 'set_tracking') {
      const { bslReq } = await import('./basalam.mjs');
      const r = await bslReq(cn, String(shop.token), 'PATCH', `vendor-parcels/${pid}`, {
        tracking_code: val('tracking_code'), carrier: val('carrier'),
      });
      return sendJson(res, 200, { ok: Boolean(r.ok), error: bslErrText(r) });
    }
    return sendJson(res, 200, { ok: false, error: 'sub_action نامعتبر است' });
  }

  if (act === 'woo_action') {
    const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
    const oid = parseInt(val('order_id') || val('id') || '0', 10) || 0;
    const subAct = val('sub_action');
    if (oid <= 0) return sendJson(res, 200, { ok: false, error: 'شناسهٔ سفارش نامعتبر است' });
    if (subAct === 'save_note') {
      const saved = await notesSaveOne(store, `woo:${oid}`, {
        tracking_code: val('tracking_code'), carrier: val('carrier'), admin_note: val('admin_note'),
      });
      return sendJson(res, 200, { ok: true, message: 'یادداشت ذخیره شد', meta: saved });
    }
    if (subAct === 'set_status') {
      const r = await wooReq(w.store_url, w.consumer_key, w.consumer_secret, 'PUT', `orders/${oid}`, { status: val('status') });
      return sendJson(res, 200, { ok: Boolean(r.ok), code: r.code ?? 0, error: r.ok ? '' : `HTTP ${r.code ?? 0}` });
    }
    return sendJson(res, 200, { ok: false, error: 'sub_action نامعتبر است' });
  }

  return sendJson(res, 200, { ok: false, error: 'act نامعتبر است' });
}

async function handleStoreChat(store, q, fields, res) {
  const act = (q.get('store_chat_api') || fields?.store_chat_api || 'get_threads');
  const threadsFile = 'chat_threads.json';
  const raw = await store.readJsonRaw(threadsFile);
  const threads = Array.isArray(raw) ? raw : [];
  if (act === 'get_threads') {
    const unread = threads.filter((t) => t?.unread_admin).length;
    return sendJson(res, 200, { ok: true, threads, unread_total: unread });
  }
  if (act === 'send_reply') {
    const threadId = String(fields?.thread_id ?? q.get('thread_id') ?? '');
    const replyText = String(fields?.reply_text ?? q.get('reply_text') ?? '');
    if (!threadId || !replyText) {
      return sendJson(res, 200, { ok: false, error: 'متن پاسخ یا شناسه گفتگو خالی است.' });
    }
    const now = nowSec();
    let found = false;
    for (const t of threads) {
      if (isPlainObject(t) && String(t.id) === threadId) {
        if (!Array.isArray(t.messages)) t.messages = [];
        t.messages.push({ from: 'admin', text: replyText, at: now });
        t.unread_admin = false;
        t.updated_at = now;
        found = true;
      }
    }
    if (!found) return sendJson(res, 200, { ok: false, error: 'گفتگو یافت نشد.' });
    await store.writeJson(threadsFile, threads);
    return sendJson(res, 200, { ok: true, msg: 'پاسخ ارسال شد' });
  }
  if (act === 'visitor_send' || act === 'send_message' || act === 'visitor_message') {
    const name = String(fields?.name ?? q.get('name') ?? 'مهمان');
    const text = String(fields?.text ?? fields?.message ?? q.get('text') ?? q.get('message') ?? '');
    if (!text) return sendJson(res, 200, { ok: false, error: 'متن پیام خالی است.' });
    const now = nowSec();
    let threadId = String(fields?.thread_id ?? q.get('thread_id') ?? '');
    let thread = threads.find((t) => isPlainObject(t) && String(t.id) === threadId);
    if (!thread) {
      threadId = `t_${now}_${Math.floor(Math.random() * 1e6)}`;
      thread = { id: threadId, name, messages: [], unread_admin: false, created_at: now, updated_at: now };
      threads.push(thread);
    }
    thread.messages.push({ from: 'visitor', text, at: now });
    thread.unread_admin = true;
    thread.updated_at = now;
    await store.writeJson(threadsFile, threads);
    return sendJson(res, 200, { ok: true, thread_id: threadId });
  }
  return sendJson(res, 200, { ok: false, error: 'action نامعتبر است' });
}

// ------------------------------------------------------------ POST

export async function handleSyncPost(svc, notifier, store, fields, q, res) {
  const action = String(fields.action || '');
  const f = (n) => String(fields[n] ?? q.get(n) ?? '');

  if (action === 'sync_matrix' || action === 'sync_matrix_start') {
    const cn = await store.loadConnections();
    const out = await startMatrixBuild(svc, store, cn, {
      profile: f('profile') || f('profile_key') || 'all',
      source: f('source') || 'manual',
      selected_destinations: parseDestinations(fields.selected_destinations ?? fields.destinations ?? f('destinations') ?? f('selected_destinations')),
      resume: f('resume') === '1',
    });
    return sendJson(res, out.ok ? 200 : 400, out);
  }
  if (action === 'sync_matrix_stop') {
    svc._matrixStop = true;
    return sendJson(res, 200, { ok: true, msg: 'توقف درخواست شد' });
  }
  if (action === 'sync_matrix_fix_start') {
    const cn = await store.loadConnections();
    const out = await startMatrixFix(svc, store, cn, { only: f('only') || 'all' });
    return sendJson(res, out.ok ? 200 : 400, out);
  }
  if (action === 'sync_matrix_fix_stop') {
    svc._matrixFixStop = true;
    return sendJson(res, 200, { ok: true, msg: 'توقف درخواست شد' });
  }
  if (action === 'sync_matrix_fix_row') {
    const cn = await store.loadConnections();
    const out = await fixMatrixRow(svc, store, cn, f('bare') || f('title'));
    return sendJson(res, out.ok ? 200 : 400, out);
  }
  if (action === 'test_woo') {
    const cn = await store.loadConnections();
    const w = isPlainObject(cn.woocommerce) ? cn.woocommerce : {};
    const r = await wooTestConnection(w);
    return sendJson(res, 200, { ok: Boolean(r.ok), code: r.code ?? 0, error: r.error ?? '' });
  }
  if (action === 'test_basalam') {
    const cn = await store.loadConnections();
    const token = String(cn.basalam?.token ?? '').trim();
    const vid = parseInt(cn.basalam?.vendor_id ?? 0, 10) || 0;
    if (!token || vid <= 0) return sendJson(res, 200, { ok: false, error: 'توکن/غرفه تنظیم نیست' });
    const r = await bslReqRead(cn, token, `vendors/${vid}/products?per_page=1`);
    return sendJson(res, 200, {
      ok: Boolean(r.ok), code: r.code ?? 0,
      error: r.ok ? '' : (bslErrText(r) || `HTTP ${r.code}`),
    });
  }
  if (action === 'resend_all_bsl' || action === 'resend_shop_bsl') {
    const cn = await store.loadConnections();
    const vid = action === 'resend_shop_bsl' ? (parseInt(f('vendor_id') || '0', 10) || 0) : 0;
    const profiles = await store.loadProfiles();
    const queued = [];
    let firstQueueId = '';
    for (const [pk, profile] of Object.entries(profiles)) {
      if (!isPlainObject(profile)) continue;
      const enq = await svc.enqueueSends(pk, profile, cn, {
        trigger: 'resend_all', target: 'bsl', allow_parallel: true,
        bsl_vendor_id: vid > 0 ? vid : undefined,
      });
      if (enq.bsl) {
        queued.push(pk);
        if (!firstQueueId) firstQueueId = enq.bsl_ids?.[0] || '';
      }
    }
    if (firstQueueId) svc.startBslQueue(firstQueueId);
    return sendJson(res, 200, { ok: true, queued, count: queued.length });
  }
  if (action === 'sync_report') {
    return sendJson(res, 200, await buildSyncReport(svc, store));
  }
  if (fields.orders_mgr_api !== undefined && action === '') {
    return handleOrdersMgr(svc, store, q, fields, res, 'POST');
  }
  if (fields.store_chat_api !== undefined && action === '') {
    return handleStoreChat(store, q, fields, res);
  }
  // v10.822: Basalam send lanes — the UI's primary send entry (POST form
  // with profile_lane) and the lane worker kick used as its fallback.
  if (q.has('bsl_queue_add')) {
    return sendJson(res, 200, await svc.addBslQueueFromPost(fields || {}));
  }
  if (action === 'bsl_backend' || String(q.get('action') || '') === 'bsl_backend') {
    const qid = f('queue_id');
    const lane = f('lane');
    const out = qid ? await svc.startBslQueue(qid, lane) : await svc.kickBslLanes();
    return sendJson(res, 200, { ok: true, ...(out && typeof out === 'object' ? out : {}) });
  }
  return false;
}

export { cpSlice };
