// Messenger notifications (Telegram / Baleh / Rubika) + the periodic
// Basalam orders/chats watcher — ports of notifSend(), bslSendTo*
// (), notifMessengerChatId(), notifEventOn(), notifPrereq(),
// notifCheckOrders() (simplified state machine), notifRunFailure()
// and notifRetire().  WebPush delivery is not ported.

import { createHash } from 'node:crypto';

import { sleep } from './fetch.mjs';
import { isPlainObject } from './store.mjs';
import {
  bslAllShops, bslChatsList, bslErrText, bslFetchVendorParcels,
  s4OrderMgrNormalizeBslFull,
} from './basalam.mjs';

const NOTIF_STATE_FILE = '.notif_state.json';
const LIVE_FEED_FILE = 'live_feed.json';

function nowSec() { return Math.floor(Date.now() / 1000); }
function sha1Of(text) { return createHash('sha1').update(String(text)).digest('hex'); }
function cpSlice(s, n) { return [...String(s ?? '')].slice(0, n).join(''); }
function fmtNum(n) { return String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

// ------------------------------------------------------------ config helpers

export function notifMessengerReady(cn, channel) {
  const mc = isPlainObject(cn?.[channel]) ? cn[channel] : {};
  return Boolean(mc.enabled) && String(mc.token ?? '').trim() !== '';
}

export function notifMessengerConfigured(cn, channel) {
  if (!notifMessengerReady(cn, channel)) return false;
  return notifMessengerChatId(cn[channel], null) !== '';
}

/** Port of notifPrereq(). Returns an error string or null. */
export function notifPrereq(cn) {
  if (String(cn?.basalam?.token ?? '').trim() === '') return 'توکن باسلام تنظیم نشده';
  if ((parseInt(cn?.basalam?.vendor_id ?? 0, 10) || 0) <= 0) return 'شناسهٔ غرفه تنظیم نشده';
  const has = ['baleh', 'rubika', 'telegram'].some((ch) => notifMessengerConfigured(cn, ch));
  if (!has) return 'هیچ پیام‌رسانی تنظیم نشده (بله/روبیکا/تلگرام)';
  return null;
}

/** Port of notifMessengerChatId(). */
export function notifMessengerChatId(cfg, feed) {
  const ids = isPlainObject(cfg?.chat_ids) ? cfg.chat_ids : {};
  const general = String(cfg?.chat_id ?? '').trim();
  const allSame = !Object.prototype.hasOwnProperty.call(cfg ?? {}, 'all_same') || Boolean(cfg.all_same);
  if (allSame && general !== '') return general;
  const map = {
    conversations: 'conversations',
    chat_customer: 'conversations', customer_chat: 'conversations',
    chat_vendor: 'conversations', vendor_chat: 'conversations', admin_chat: 'conversations',
    order: 'orders', orders: 'orders',
    visit: 'visits', visits: 'visits', site_visit: 'visits',
  };
  const key = map[String(feed ?? '')] ?? '';
  const specific = key === 'conversations'
    ? String(ids.conversations ?? ids.customer_chat ?? ids.vendor_chat ?? '').trim()
    : (key !== '' ? String(ids[key] ?? '').trim() : '');
  return specific !== '' ? specific : general;
}

const SPECIAL_EVENTS = new Set(['cron_ping', 'order_cancel_customer_msg', 'chat_digest_single', 'quoted_product_reply']);

/** Port of notifEventOn(). */
export function notifEventOn(cnOrEvents, event) {
  const events = isPlainObject(cnOrEvents?.notif_events) ? cnOrEvents.notif_events
    : (isPlainObject(cnOrEvents) ? cnOrEvents : {});
  if (SPECIAL_EVENTS.has(event)) return Boolean(events[event]);
  if (!Object.prototype.hasOwnProperty.call(events, event)) return true;
  return Boolean(events[event]);
}

export function notifAppendSourceText(msg, cn) {
  const extra = String(cn?.notif_source_text ?? '').trim();
  if (extra === '') return msg;
  return `${msg}\n${extra}`;
}

// ------------------------------------------------------------ messenger senders

async function postJson(url, body, timeoutSec = 20) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutSec * 1000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const raw = await res.text();
    let json = null;
    try { json = JSON.parse(raw); } catch { json = null; }
    return { code: res.status, json, raw };
  } catch (err) {
    return { code: 0, json: null, raw: '', error: String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

/** Port of bslSendToTelegram(). */
export async function bslSendToTelegram(token, chatId, text, wantPreview = false) {
  if (!token || !chatId) return { ok: false, error: 'تلگرام تنظیم نشده' };
  const r = await postJson(`https://api.telegram.org/bot${token}/sendMessage`, {
    chat_id: chatId, text: String(text),
    disable_web_page_preview: !wantPreview,
  });
  const ok = r.code === 200 && (r.json?.ok === true || r.json?.result?.message_id !== undefined);
  return {
    ok, error: ok ? '' : (r.json?.description || r.error || `HTTP ${r.code}`),
    message_id: r.json?.result?.message_id !== undefined ? String(r.json.result.message_id) : '',
  };
}

/** Port of bslSendToBaleh(). */
export async function bslSendToBaleh(token, chatId, text, wantPreview = false) {
  if (!token || !chatId) return { ok: false, error: 'بله تنظیم نشده' };
  const r = await postJson(`https://tapi.bale.ai/bot${token}/sendMessage`, {
    chat_id: chatId, text: String(text),
    disable_web_page_preview: !wantPreview,
  });
  const ok = r.code === 200 && (r.json?.ok === true || r.json?.result?.message_id !== undefined);
  return {
    ok, error: ok ? '' : (r.json?.description || r.error || `HTTP ${r.code}`),
    message_id: r.json?.result?.message_id !== undefined ? String(r.json.result.message_id) : '',
  };
}

/** Port of bslSendToRubika(). */
export async function bslSendToRubika(token, chatId, text) {
  if (!token || !chatId) return { ok: false, error: 'روبیکا تنظیم نشده' };
  const r = await postJson(`https://api.rubika.ir/v1/bot${token}/sendMessage`, {
    chat_id: chatId, text: String(text),
  });
  const status = String(r.json?.status ?? '').toUpperCase();
  const ok = r.code === 200 && (status === 'OK' || r.json?.ok === true || r.json?.data?.message_id !== undefined);
  return {
    ok, error: ok ? '' : (r.json?.message || r.json?.error || r.error || `HTTP ${r.code}`),
    message_id: r.json?.data?.message_id !== undefined ? String(r.json.data.message_id) : '',
  };
}

async function sendMediaToMessenger(channel, token, chatId, item) {
  const url = String(item?.url ?? '').trim();
  if (url === '') return { ok: false };
  if (channel === 'rubika') {
    // Rubika public API has no sendPhoto — send the link as text.
    const r = await bslSendToRubika(token, chatId, url);
    return { ok: r.ok };
  }
  const api = channel === 'baleh' ? 'https://tapi.bale.ai' : 'https://api.telegram.org';
  const r = await postJson(`${api}/bot${token}/sendPhoto`, { chat_id: chatId, photo: url });
  return { ok: r.code === 200 && (r.json?.ok === true || r.json?.result?.message_id !== undefined) };
}

// ------------------------------------------------------------ dedupe + feed

async function notifLoadState(store) {
  const d = await store.readJsonRaw(NOTIF_STATE_FILE);
  const base = isPlainObject(d) ? d : {};
  if (!isPlainObject(base.items)) base.items = {};
  if (!isPlainObject(base.sent_hashes)) base.sent_hashes = {};
  return base;
}

async function notifSaveState(store, state) {
  // prune old dedupe entries (>7d)
  const cutoff = nowSec() - 7 * 86400;
  for (const [k, v] of Object.entries(state.sent_hashes || {})) {
    if ((parseInt(v, 10) || 0) < cutoff) delete state.sent_hashes[k];
  }
  await store.writeJson(NOTIF_STATE_FILE, state);
}

function notifShouldSuppress(state, msg, feed) {
  if (!feed) return false;
  const h = sha1Of(`${feed}|${msg}`);
  const at = parseInt(state.sent_hashes?.[h] ?? 0, 10) || 0;
  return nowSec() - at < 3600;
}

function notifRecordSent(state, msg, feed) {
  if (!feed) return;
  state.sent_hashes[sha1Of(`${feed}|${msg}`)] = nowSec();
}

async function liveFeedPush(store, feed, msg) {
  try {
    const cur = await store.readJsonRaw(LIVE_FEED_FILE);
    const arr = Array.isArray(cur) ? cur : [];
    arr.push({ t: nowSec(), feed: String(feed), msg: cpSlice(msg, 1000) });
    await store.writeJson(LIVE_FEED_FILE, arr.slice(-100));
  } catch { /* ignore */ }
}

// ------------------------------------------------------------ core send

/** Port of notifSend() (without WebPush). */
export async function notifSend(store, cn, msg, feed = null, media = [], route = null, deduplicate = true) {
  const state = await notifLoadState(store);
  const coreMsg = String(msg ?? '');
  if (deduplicate && notifShouldSuppress(state, coreMsg, feed)) {
    return { suppressed_duplicate: 'sent_before' };
  }
  const fullMsg = notifAppendSourceText(coreMsg, cn);
  const out = {};
  const destClass = route ?? feed;
  const bt = String(cn?.baleh?.token ?? ''); const bc = notifMessengerChatId(cn?.baleh, destClass);
  const rt = String(cn?.rubika?.token ?? ''); const rc = notifMessengerChatId(cn?.rubika, destClass);
  const tt = String(cn?.telegram?.token ?? ''); const tc = notifMessengerChatId(cn?.telegram, destClass);
  const sendBaleh = notifMessengerReady(cn, 'baleh') && bc !== '';
  const sendRubika = notifMessengerReady(cn, 'rubika') && rc !== '';
  const sendTelegram = notifMessengerReady(cn, 'telegram') && tc !== '';
  const wantPreview = (Array.isArray(media) && media.length > 0) || /https?:\/\/\S+/u.test(fullMsg);

  if (sendBaleh) {
    const rb = await bslSendToBaleh(bt, bc, fullMsg, wantPreview);
    out.baleh = rb.ok ? 'sent' : 'fail';
    if (!rb.ok && rb.error) out.baleh_err = rb.error;
    if (rb.ok && rb.message_id) out.baleh_msg_id = rb.message_id;
  }
  if (sendRubika) {
    const rr = await bslSendToRubika(rt, rc, fullMsg);
    out.rubika = rr.ok ? 'sent' : 'fail';
    if (!rr.ok && rr.error) out.rubika_err = rr.error;
    if (rr.ok && rr.message_id) out.rubika_msg_id = rr.message_id;
  }
  if (sendTelegram) {
    const tr = await bslSendToTelegram(tt, tc, fullMsg, wantPreview);
    out.telegram = tr.ok ? 'sent' : 'fail';
    if (!tr.ok && tr.error) out.telegram_err = tr.error;
    if (tr.ok && tr.message_id) out.telegram_msg_id = tr.message_id;
  }

  const anySent = ['sent'].includes(out.baleh) || out.rubika === 'sent' || out.telegram === 'sent';
  if (deduplicate && anySent) {
    notifRecordSent(state, coreMsg, feed);
    await notifSaveState(store, state);
  }

  if (Array.isArray(media) && media.length) {
    let mediaSent = 0; let mediaFail = 0;
    for (const it of media.slice(0, 8)) {
      if (!isPlainObject(it) || String(it.url ?? '').trim() === '') continue;
      if (sendBaleh) { const r = await sendMediaToMessenger('baleh', bt, bc, it); if (r.ok) mediaSent++; else mediaFail++; }
      if (sendTelegram) { const r = await sendMediaToMessenger('telegram', tt, tc, it); if (r.ok) mediaSent++; else mediaFail++; }
      if (sendRubika) { const r = await sendMediaToMessenger('rubika', rt, rc, it); if (r.ok) mediaSent++; else mediaFail++; }
    }
    if (mediaSent > 0) out.media_sent = mediaSent;
    if (mediaFail > 0) out.media_fail = mediaFail;
  }

  for (const channel of ['baleh', 'rubika', 'telegram']) {
    const mc = isPlainObject(cn?.[channel]) ? cn[channel] : {};
    if (!mc.enabled) continue;
    if (String(mc.token ?? '').trim() === '' || notifMessengerChatId(mc, destClass) === '') {
      out[channel] = 'fail';
      out[`${channel}_err`] = String(mc.token ?? '').trim() === '' ? 'توکن پیام‌رسان تنظیم نشده' : 'Chat ID مسیر اعلان تنظیم نشده';
    }
  }
  if (!Object.keys(out).length) {
    out.none = 'no_messenger';
    out.none_err = 'هیچ پیام‌رسان فعالی برای این مسیر وجود ندارد';
  }
  if (feed !== null) await liveFeedPush(store, feed, fullMsg);
  return out;
}

// ------------------------------------------------------------ message builders

export function bslParcelMsg(np, header = '🛒 سفارش جدید باسلام') {
  if (!np) return header;
  const lines = [header];
  if (np.shop_name) lines.push(`🏪 غرفه: ${np.shop_name}`);
  lines.push(`🧾 سفارش: ${np.parcel_id || ''}`);
  if (np.customer) lines.push(`👤 مشتری: ${np.customer}${np.phone ? ` · ${np.phone}` : ''}`);
  if (np.city) lines.push(`📍 شهر: ${np.city}`);
  if (np.status_title) lines.push(`📌 وضعیت: ${np.status_title}`);
  if (Array.isArray(np.items) && np.items.length) {
    lines.push('🛍 اقلام:');
    for (const it of np.items.slice(0, 10)) {
      lines.push(`• ${it.title || '—'} ×${it.qty || 1}${it.price ? ` — ${fmtNum(it.price)}` : ''}`);
    }
  }
  if (np.total_toman) lines.push(`💰 مبلغ: ${fmtNum(np.total_toman)} تومان`);
  if (np.tracking_code) lines.push(`🚚 رهگیری: ${np.tracking_code}`);
  return lines.join('\n');
}

export function bslChatMsg(chat, header = '💬 پیام جدید مشتری در باسلام') {
  const lines = [header];
  if (chat?.shop_name) lines.push(`🏪 غرفه: ${chat.shop_name}`);
  lines.push(`👤 ${chat?.who || 'مشتری'}`);
  if (chat?.text) lines.push(`💬 ${chat.text}`);
  if (chat?.unseen) lines.push(`🔴 دیده‌نشده: ${chat.unseen}`);
  return lines.join('\n');
}

// ------------------------------------------------------------ orders/chats watcher

function notifScanLimit(cn) {
  const n = parseInt(cn?.notif_scan_limit ?? 20, 10) || 20;
  return Math.min(50, Math.max(5, n));
}

function remindCfg(cn) {
  return {
    after_sec: Math.max(0, parseInt(cn?.notif_remind_after ?? 0, 10) || 0),
    max: Math.max(0, parseInt(cn?.notif_remind_max ?? 0, 10) || 0),
  };
}

/**
 * Simplified port of notifCheckOrders(): poll parcels + unseen chats,
 * notify on new/changed signatures, remind still-pending items.
 */
export async function notifCheckOrders(store, cn, { test = false, send = true } = {}) {
  const shops = bslAllShops(cn).filter((s) => String(s.token ?? '').trim() !== '');
  if (!shops.length) {
    return {
      ok: false, found: 0, total_seen: 0, shops: [], sent: [], sample: '',
      errors: ['تنظیمات باسلام ناقص است (توکن یا غرفه)'],
    };
  }
  const state = await notifLoadState(store);
  const now = nowSec();
  const cfg = remindCfg(cn);
  const perShopLimit = notifScanLimit(cn);
  let found = 0; let reminded = 0; let totalSeen = 0;
  const sentTo = []; const samples = [];
  const shopRows = []; const errors = [];
  let testFound = 0;

  for (const sh of shops) {
    const tk = String(sh.token);
    const vid = parseInt(sh.vendor_id ?? 0, 10) || 0;
    const isDef = Boolean(sh.is_default);
    const name = String(sh.shop_name ?? '');
    const r = await bslFetchVendorParcels(cn, tk, vid, perShopLimit, {});
    if (!r.ok) {
      const err = `${name}: ${bslErrText(r) || `HTTP ${r.code}`}`;
      errors.push(err);
      shopRows.push({ vendor_id: vid, shop_name: name, ok: false, error: err });
      continue;
    }
    const rows = Array.isArray(r.body?.data) ? r.body.data : [];
    totalSeen += rows.length;
    const norm = [];
    for (const o of rows) {
      const np = s4OrderMgrNormalizeBslFull(o, name, vid, {});
      if (!np || np.parcel_id <= 0) continue;
      norm.push({
        np, raw: o,
        key: isDef ? `order:${np.parcel_id}` : `order:${vid}:${np.parcel_id}`,
        sig: String(np.status_id ?? ''),
        pending: [5017, 3572].includes(parseInt(np.status_id ?? 0, 10) || 0),
      });
    }
    const wmKey = isDef ? 'last_order_check' : `last_order_check:${vid}`;
    const since = parseInt(state[wmKey] ?? 0, 10) || 0;

    if (test) {
      testFound += norm.length;
      shopRows.push({ vendor_id: vid, shop_name: name, ok: true, seen: rows.length, found: norm.length });
      if (norm.length) samples.push(bslParcelMsg(norm[0].np, '🛒 سفارش جدید باسلام'));
      continue;
    }

    if (since <= 0) {
      for (const f of norm) {
        state.items[f.key] = { sig: f.sig, first: now, last: now, seen: now, n: 1, pending: f.pending };
      }
      state[wmKey] = now;
      shopRows.push({ vendor_id: vid, shop_name: name, ok: true, seen: rows.length, found: 0, seeded: true });
      continue;
    }

    let shopFound = 0;
    for (const f of norm) {
      const prev = state.items[f.key];
      const isNew = !prev;
      const changed = prev && prev.sig !== f.sig;
      const remindDue = prev && f.pending && cfg.after_sec > 0
        && now - (parseInt(prev.last ?? prev.seen ?? now, 10) || now) >= cfg.after_sec
        && (parseInt(prev.n ?? 1, 10) || 1) <= Math.max(1, cfg.max);
      if (isNew || changed || remindDue) {
        shopFound++;
        found++;
        if (remindDue && !isNew && !changed) reminded++;
        const entry = prev || { first: now, n: 0 };
        entry.sig = f.sig;
        entry.last = now;
        entry.seen = now;
        entry.pending = f.pending;
        entry.n = (parseInt(entry.n ?? 0, 10) || 0) + 1;
        entry.first = parseInt(entry.first ?? now, 10) || now;
        state.items[f.key] = entry;
        if (send) {
          const event = isNew ? 'order_new' : (remindDue && !changed ? 'order_new' : 'order_status');
          if (notifEventOn(cn, event)) {
            const msg = bslParcelMsg(f.np, isNew ? '🛒 سفارش جدید باسلام' : '📌 تغییر وضعیت سفارش باسلام');
            const res = await notifSend(store, cn, msg, 'order', [], 'orders');
            sentTo.push({ kind: 'order', parcel_id: f.np.parcel_id, result: res });
            samples.push(msg);
          }
        }
      } else if (prev) {
        state.items[f.key] = { ...prev, last: now, pending: f.pending };
      }
    }
    state[wmKey] = now;
    shopRows.push({ vendor_id: vid, shop_name: name, ok: true, seen: rows.length, found: shopFound });
  }

  // chats (unseen)
  let chatFound = 0;
  try {
    const chats = await bslChatsList(cn, { limit: perShopLimit, filter: 'unseen' });
    if (chats.ok) {
      const chatWm = parseInt(state.last_chat_check ?? 0, 10) || 0;
      if (chatWm > 0 && !test) {
        for (const c of chats.rows) {
          const key = `chat:${c.row_key}`;
          const prev = state.items[key];
          const sig = `${c.unseen}|${c.updated_at}`;
          if (!prev || prev.sig !== sig) {
            chatFound++;
            found++;
            state.items[key] = { sig, first: parseInt(prev?.first ?? now, 10) || now, last: now, seen: now, n: (parseInt(prev?.n ?? 0, 10) || 0) + 1, pending: c.unseen > 0 };
            if (send && notifEventOn(cn, 'chat_msg')) {
              const msg = bslChatMsg(c);
              const res = await notifSend(store, cn, msg, 'order', [], 'conversations');
              sentTo.push({ kind: 'chat', chat_id: c.chat_id, result: res });
              samples.push(msg);
            }
          }
        }
      }
      state.last_chat_check = now;
    }
  } catch { /* chats are best-effort */ }

  if (!test) await notifSaveState(store, state);
  return {
    ok: errors.length === 0,
    found: test ? testFound : found,
    reminded,
    chats_found: chatFound,
    total_seen: totalSeen,
    shops: shopRows,
    sent: sentTo,
    sample: samples[0] ?? '',
    errors,
  };
}

// ------------------------------------------------------------ event helpers

export async function notifRunFailure(store, cn, info) {
  if (!notifEventOn(cn, 'run_fail')) return { skipped: 'event_off' };
  const stage = String(info?.stage ?? '');
  const profileName = String(info?.profile_name ?? info?.profile_key ?? '');
  const err = cpSlice(info?.error ?? '', 200);
  const msg = `⚠️ خطا در اجرای خودکار\nمرحله: ${stage}\nپروفایل: ${profileName}\nعلت: ${err}`;
  return notifSend(store, cn, msg, 'error', [], null);
}

export async function notifRetire(store, cn, rt, profileName) {
  if (!notifEventOn(cn, 'retire')) return { skipped: 'event_off' };
  const lines = [
    '🗂 بازنشستگی محصولات',
    `🏷 پروفایل: ${profileName || ''}`,
    `✅ بازنشسته‌شده: ${rt?.retired ?? 0}`,
    `🔍 یافت‌نشده: ${rt?.not_found ?? 0}`,
    `❌ ناموفق: ${rt?.failed ?? 0}`,
  ];
  if (rt?.skipped) lines.push(`⏭ ${rt.skipped}`);
  return notifSend(store, cn, lines.join('\n'), 'retire', [], null);
}

export async function notifCronPing(store, cn) {
  if (!notifEventOn(cn, 'cron_ping')) return { skipped: 'event_off' };
  return notifSend(store, cn, '💓 کران زنده است', 'ping', [], null);
}

export function createNotifier(store) {
  return {
    store,
    notifSend: (cn, msg, feed, media, route, dedup) => notifSend(store, cn, msg, feed, media, route, dedup),
    notifRunFailure: (cn, info) => notifRunFailure(store, cn, info),
    notifRetire: (cn, rt, name) => notifRetire(store, cn, rt, name),
    notifCronPing: (cn) => notifCronPing(store, cn),
    notifCheckOrders: (cn, opts) => notifCheckOrders(store, cn, opts),
  };
}

export { sleep };
