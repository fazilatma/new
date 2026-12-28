// AI subsystem core — port of the scraper4.php v10.778 AI engines:
// providers/keys (ai_providers.json + ai_key_state.json), dialects and
// endpoint resolution, OpenAI-compatible + native (Anthropic/Gemini/
// Cloudflare/Cohere/Ollama) calls with payload repair and key rotation,
// master/candidate ranking (ai_votes.json), the model test engine
// (ai_test_state.json), category picking (Basalam leaves), product
// content generation, plus shared helpers for dedup/catfix/tasks/
// auto-reply/digest. The background runners and HTTP handlers live in
// aiRun.mjs. Data files keep the legacy names so state is interchangeable
// with the PHP app.

import { createHash } from 'node:crypto';
import { persianToEnglish } from './compat/text.mjs';
import { AI_PROVIDER_PRESETS, AI_MISTRAL_CATALOG } from './ai-presets.mjs';

export const AI_PROVIDERS_FILE = 'ai_providers.json';
export const AI_KEY_STATE_FILE = 'ai_key_state.json';
export const AI_TEST_STATE_FILE = 'ai_test_state.json';
export const AI_TEST_STOP_FILE = 'ai_test_stop.json';
export const AI_VOTES_FILE = 'ai_votes.json';
export const AI_DAILY_STATE_FILE = 'ai_daily_test_state.json';
export const CATPROMPT_FILE = 'catfix_prompt.json';
export const CATLEARN_FILE = 'category_learning.json';
export const CAT_TRIED_FILE = 'cat_tried.json';
export const BSL_AI_CAT_QUEUE_FILE = 'bsl_ai_cat_pending.json';
export const SELAGENT_PROMPT_FILE = 'selagent_prompt.json';
export const AUTO_JOBS_FILE = 'auto_jobs.json';
export const TASKS_ORDER_FILE = 'tasks_order.json';
export const AUTOREPLY_RULES_FILE = 'autoreply_rules.json';
export const AUTOREPLY_STATE_FILE = 'autoreply_state.json';
export const AUTOREPLY_LOG_FILE = 'autoreply_log.json';
export const DIGEST_STATE_FILE = 'digest_state.json';
export const AI_KEY_RATE_COOLDOWN = 90;
export const AI_TEST_RETRY_PASSES = 3;
export const AI_TEST_STALL_SEC = 300;
export const CATLEARN_MAX_WORDS = 5;

export function nowSec() { return Math.floor(Date.now() / 1000); }
export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
export function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
export function str(v) { return v === undefined || v === null ? '' : String(v); }
export function int(v, d = 0) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; }
export function clampInt(v, lo, hi, d) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return d;
  return Math.max(lo, Math.min(hi, n));
}
export function faNum(n) {
  return String(n).replace(/[0-9]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[Number(c)]);
}
// PHP mb_substr-style slice by unicode code points.
export function sliceChars(s, start, len) {
  const arr = [...String(s ?? '')];
  if (len === undefined) return arr.slice(start).join('');
  return arr.slice(start, start + len).join('');
}
export function sliceEnd(s, len) {
  const arr = [...String(s ?? '')];
  return arr.length <= len ? String(s ?? '') : arr.slice(arr.length - len).join('');
}
export function sha1Hex(s) { return createHash('sha1').update(String(s), 'utf8').digest('hex'); }
export function md5Hex(s) { return createHash('md5').update(String(s), 'utf8').digest('hex'); }

// ------------------------------------------------------------ small helpers

export function aiKeyId(key) {
  const k = String(key ?? '').trim();
  return k === '' ? '' : sha1Hex(k).slice(0, 10);
}
export function aiKeyPreview(key) {
  const k = String(key ?? '').trim();
  if (k === '') return '';
  const chars = [...k];
  if (chars.length <= 10) return chars.slice(0, 2).join('') + '••••';
  return chars.slice(0, 5).join('') + '…' + chars.slice(-4).join('');
}
export function aiCandKey(provider, model) { return `${provider}::${model}`; }
export function aiModelKey(s) {
  let v = String(s ?? '').trim();
  const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(v);
  if (m) v = m[1];
  return v;
}
export function aiSanitizeModelId(model, dialect = '') {
  let m = aiModelKey(model).replace(/^[~\s\t\r\n]+/, '');
  if (dialect === 'gemini' && /^models\//i.test(m)) m = m.slice(7);
  if (/:batch$/i.test(m)) m = m.slice(0, -6);
  return m.trim();
}
export function aiReasoningBudget(want, isReasoning) {
  if (!isReasoning) return want;
  return Math.max(1024, want * 8);
}
export const AI_REASONING_PATTERNS = ['deepseek-r1', 'deepseek-reason', 'deepseek-v4', 'qwq', 'qwen3', 'qwen-3', 'thinking', 'think',
  'reasoner', 'reasoning', 'gpt-oss', 'gpt-5', 'o1-', 'o1', 'o3-', 'o3', 'o4-', 'magistral', 'leanstral',
  'phi-4-reasoning', 'nemotron', 'skywork-o1', 'marco-o1', 'sky-t1', 'exaone-deep', 'r1-distill',
  'bonsai', 'ternary-bonsai', 'hy3', 'kimi-k2', 'kimi-k3', 'glm-5', 'glm-4.7', 'grok-4',
  'gemini-2.5-pro', 'gemini-3', 'minimax-m2', 'minimax-m3', 'mimo', 'command-a-reasoning',
  'claude-opus-4', 'claude-opus-5', 'claude-sonnet-4', 'claude-sonnet-5', 'claude-fable'];
export function aiIsReasoningModel(m, modelId = '') {
  let id = modelId || '';
  if (isObj(m)) {
    if (Object.prototype.hasOwnProperty.call(m, 'reasoning')) return !!m.reasoning;
    if (id === '') id = String(m.id ?? '');
  }
  const low = id.trim().toLowerCase();
  if (low === '') return false;
  return AI_REASONING_PATTERNS.some((kw) => low.includes(kw));
}
const NONCHAT_RULES = [
  ['امبدینگ (متن را به بردار تبدیل می‌کند، پاسخ متنی ندارد)',
    ['bge-', 'embeddinggemma', '/embed', 'text-embedding', '-embedding', 'embed-', 'e5-', 'gte-', 'jina-embed']],
  ['بازچینش نتایج (rerank) — ورودی‌اش query و contexts است', ['rerank', 'bge-reranker']],
  ['تولید تصویر یا ویدیو — خروجی‌اش رسانه است نه متن',
    ['flux', 'stable-diffusion', 'sd-', 'sdxl', 'xl-lightning', 'dreamshaper', 'phoenix-1', 'text-to-image',
      'imagen', 'gpt-image', 'firefly-', '-image', 'veo-', 'kling-', 'seedance', 'lyria-', 'diffusion', 'chroma-v.', 'dark-beast-krea', 'imagine-1']],
  ['تبدیل گفتار به متن یا صوت زنده (ASR/Audio)',
    ['whisper', 'nova-3', 'speech-to-text', 'transcribe', 'voxtral', 'native-audio', '-live-preview', '-live-translate']],
  ['تبدیل متن به گفتار (TTS)', ['melotts', 'aura-1', 'aura-2', 'aura-', 'orpheus-', 'text-to-speech', 'tts-', '-tts']],
  ['طبقه‌بندی/بینایی/خلاصه‌سازی غیرچت',
    ['resnet', 'detr-', 'uform', 'clip-', 'image-classification', 'bart-large-cnn', 'distilbert-sst', 'mistral-ocr']],
  ['ترجمهٔ تخصصی — ورودی‌اش قالبِ چت نیست', ['m2m100', 'opus-mt']],
  ['تشخیصِ نوبتِ گفتار', ['smart-turn']],
  ['محافظ/مدیریت محتوا — پاسخِ گفت‌وگویی نمی‌دهد',
    ['guard', 'shieldstral', 'moderation', 'llamaguard', 'llama-guard']],
  ['اندپوینت غیرچت (Batch ناهمگام / فایل وزن خام GGUF-MLX / عامل اختصاصی)',
    [':batch', '-gguf', '.gguf', '-mlx-', 'computer-use', 'robotics-er', 'deep-research-']],
];
export function aiNonChatModel(modelId, m = {}) {
  const id = String(modelId ?? '').trim().toLowerCase();
  if (id === '') return '';
  if (isObj(m) && Object.prototype.hasOwnProperty.call(m, 'chat')) {
    return m.chat ? '' : 'کاربر آن را غیرچت علامت زده';
  }
  for (const [label, needles] of NONCHAT_RULES) {
    for (const nd of needles) if (nd !== '' && id.includes(nd)) return label;
  }
  return '';
}
export function aiFindModelRow(p, modelId) {
  if (!isObj(p) || !Array.isArray(p.models)) return null;
  return p.models.find((m) => isObj(m) && String(m.id ?? '') === String(modelId)) || null;
}
export function aiModelRequiresCompletionTokens(model, dialect) {
  if (!['openai', 'github', 'opencode'].includes(dialect)) return false;
  let low = String(model ?? '').trim().toLowerCase();
  const slash = low.lastIndexOf('/');
  if (slash >= 0) low = low.slice(slash + 1);
  return /^(o1|o3|o4|gpt-5|codex)(?:[-._:]|$)/i.test(low);
}

// ------------------------------------------------------------ keys

export function aiProviderKeys(p) {
  const out = []; const seen = new Set();
  const rows = Array.isArray(p?.apiKeys) ? p.apiKeys : [];
  for (const row of rows) {
    let k; let label; let en; let acct;
    if (isObj(row)) {
      k = String(row.key ?? '').trim();
      label = String(row.label ?? '').trim();
      en = row.enabled !== false;
      acct = String(row.acct ?? '').trim();
    } else {
      k = String(row ?? '').trim(); label = ''; en = true; acct = '';
    }
    if (k === '' || seen.has(k)) continue;
    seen.add(k);
    out.push({ id: aiKeyId(k), key: k, label, enabled: en, acct });
  }
  const legacy = String(p?.apiKey ?? '').trim();
  if (legacy !== '' && !seen.has(legacy)) {
    out.unshift({ id: aiKeyId(legacy), key: legacy, label: '', enabled: true, acct: '' });
  }
  return out;
}
export function aiProviderSetKeys(p, keys) {
  const rows = []; const seen = new Set();
  for (const k of keys || []) {
    const key = String(k?.key ?? '').trim();
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    rows.push({
      id: aiKeyId(key), key, label: String(k?.label ?? '').trim(),
      enabled: k?.enabled !== false, acct: String(k?.acct ?? '').trim(),
      addedAt: int(k?.addedAt, nowSec()) || nowSec(),
    });
  }
  p.apiKeys = rows;
  let mirror = '';
  for (const r of rows) if (r.enabled) { mirror = r.key; break; }
  if (mirror === '' && rows.length) mirror = rows[0].key;
  p.apiKey = mirror;
  return p;
}
export function aiNormalizeAccountId(raw) {
  const v = String(raw ?? '').trim();
  if (v === '') return '';
  let m = /accounts\/([0-9a-f]{16,})/i.exec(v);
  if (m) return m[1].toLowerCase();
  m = /cloudflare\.com\/([0-9a-f]{16,})/i.exec(v);
  if (m) return m[1].toLowerCase();
  if (/^[0-9a-f]{16,}$/i.test(v)) return v.toLowerCase();
  return v.replace(/[^0-9A-Za-z._-]/g, '');
}
export function aiProviderNeedsAccount(p) {
  const url = String(p?.url ?? '').trim().toLowerCase();
  if (url === '') return String(p?.id ?? '') === 'cloudflare';
  return url.includes('/ai/run') || url.includes('api.cloudflare.com');
}
export function aiApplyKeyAccount(p, key) {
  const out = { ...p };
  const acct = aiNormalizeAccountId(key?.acct ?? '');
  if (acct !== '') {
    out._acct = acct;
    out.url = String(out.url ?? '').replace(/accounts\/[^/]+/i, `accounts/${acct}`);
    if (!/accounts\//i.test(out.url) && /api\.cloudflare\.com/i.test(out.url)) {
      out.url = out.url.replace(/^(https?:\/\/api\.cloudflare\.com)/i, `$1/accounts/${acct}`);
    }
  }
  return out;
}
export function aiKeyHealth(pid, kid, state) {
  const row = isObj(state?.[`${pid}|${kid}`]) ? state[`${pid}|${kid}`] : null;
  const base = { blocked: false, kind: '', label: '', msg: '', at: 0, fails: 0, okAt: 0, retryIn: 0 };
  if (!row) return base;
  const kind = String(row.kind ?? '');
  const lbl = String(row.label ?? '');
  const msg = String(row.msg ?? '');
  if (kind === 'billing') {
    const chk = `${lbl} ${msg}`.toLowerCase();
    if (chk.includes('subscription tier') || chk.includes('tier_not_allowed')
      || lbl.includes('سطحِ اشتراک') || lbl.includes('پلن رایگان') || lbl.includes('مدل Labs')
      || chk.includes('labs_not_enabled') || chk.includes('retry in ') || chk.includes('too many ')) {
      return base;
    }
  }
  base.kind = kind; base.label = lbl; base.msg = msg;
  base.at = int(row.at); base.fails = int(row.fails); base.okAt = int(row.okAt);
  if (kind === 'rate') {
    const left = AI_KEY_RATE_COOLDOWN - (nowSec() - base.at);
    base.retryIn = Math.max(0, left);
    base.blocked = left > 0;
  } else if (kind === 'billing' || kind === 'auth') {
    base.blocked = true;
  }
  return base;
}
export function aiHealthyKeyCount(p, pid = '', state = null) {
  const id = pid || String(p?.id ?? '');
  const st = state || {};
  let n = 0;
  for (const k of aiProviderKeys(p)) {
    if (!k.enabled) continue;
    if (!aiKeyHealth(id, k.id, st).blocked) n++;
  }
  return n;
}
export function aiTestKeySlots(p) {
  const on = aiProviderKeys(p).filter((k) => k.enabled);
  if (on.length < 2) {
    return [{
      id: '', label: '', suffix: '', n: 1,
      key: on.length ? String(on[0].key) : '',
      acct: on.length ? String(on[0].acct ?? '') : '',
    }];
  }
  const out = []; const seen = new Set(); let i = 0;
  for (const k of on) {
    i++;
    const lab = String(k.label ?? '').trim();
    let sfx = (lab !== '' ? lab : `k${i}`).replace(/\s+/gu, '_');
    if (sfx === '' || seen.has(sfx)) sfx = `${sfx === '' ? 'k' : `${sfx}_`}${i}`;
    seen.add(sfx);
    out.push({ id: String(k.id), label: lab, suffix: `#${sfx}`, n: i, key: String(k.key), acct: String(k.acct ?? '') });
  }
  return out;
}
export function aiTestKeySlot(p, kid) {
  if (!kid) return null;
  return aiTestKeySlots(p).find((s) => s.id === kid) || null;
}
export function aiPinProviderKey(p, kid) {
  if (!kid) return p;
  const sl = aiTestKeySlot(p, kid);
  if (!sl || sl.key === '') return p;
  const out = { ...p };
  out.apiKey = sl.key;
  out.apiKeys = [{ id: kid, key: sl.key, label: sl.label, enabled: true, acct: sl.acct }];
  return aiApplyKeyAccount(out, { acct: sl.acct });
}

// ------------------------------------------------------------ providers file

const HTML_JUNK_MODELS = new Set(['tbody', 'thead', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'div', 'span', 'table',
  'nav', 'svg', 'path', 'button', 'section', 'header', 'footer', 'script',
  'style', 'p', 'a', 'h1', 'h2', 'h3', 'h4', 'br', 'hr', 'img', 'form', 'input',
  'cerebras-frequently-asked-questions', 'frequently-asked-questions',
  'available-models', 'supported-models', 'model-deprecation', 'deprecations',
  'rate-limits', 'pricing', 'quickstart', 'getting-started', 'api-reference',
  'authentication', 'overview', 'introduction', 'changelog', 'troubleshooting']);
export function aiNormalizeProviders(raw) {
  const out = {};
  if (!isObj(raw) && !Array.isArray(raw)) return out;
  for (const [key, p] of Object.entries(raw)) {
    if (!isObj(p)) continue;
    const id = String(p.id ?? key).trim();
    if (id === '') continue;
    const models = [];
    for (const m of Array.isArray(p.models) ? p.models : []) {
      if (!isObj(m)) continue;
      let mid = aiModelKey(String(m.id ?? ''));
      if (mid === '') mid = aiModelKey(String(m.name ?? ''));
      if (mid === '') continue;
      if (/index\.md/i.test(mid) || mid.includes('"headline"') || mid.includes('page",') || /https:/i.test(mid)) continue;
      if (mid.startsWith('~')) mid = mid.replace(/^[~\s\t]+/, '');
      const midLow = mid.toLowerCase();
      if (HTML_JUNK_MODELS.has(midLow)) continue;
      if (midLow.includes('frequently-asked-questions') || midLow.includes('what-is-cerebras')) continue;
      if (/^[<>{}\[\]\\/|]+$/.test(mid)) continue;
      if ([...mid].length < 3 || !/[a-z0-9]/i.test(mid)) continue;
      const row = {
        id: mid,
        name: String(m.name ?? mid).trim() || mid,
        toolCalling: !!m.toolCalling,
        vision: !!m.vision,
        free: (/bonsai/i.test(mid) || /ternary/i.test(mid)) ? true : !!m.free,
        maxInputTokens: int(m.maxInputTokens),
        maxOutputTokens: int(m.maxOutputTokens),
        tested: !!m.tested,
        available: !!m.available,
        rateLimited: !!m.rateLimited,
      };
      if (Object.prototype.hasOwnProperty.call(m, 'reasoning')) row.reasoning = !!m.reasoning;
      if (Object.prototype.hasOwnProperty.call(m, 'chat')) row.chat = !!m.chat;
      if (!isObj(m.testDetails) ? false : Object.keys(m.testDetails).length) row.testDetails = m.testDetails;
      if (isObj(m.testStats)) row.testStats = m.testStats;
      if (isObj(m.keyTests)) row.keyTests = m.keyTests;
      if (m.feedbackExcluded) {
        row.feedbackExcluded = true;
        if (m.feedbackExcludedAt) row.feedbackExcludedAt = int(m.feedbackExcludedAt);
        if (m.feedbackExcludeReason) row.feedbackExcludeReason = String(m.feedbackExcludeReason);
      }
      if (m.billingIssue) row.billingIssue = m.billingIssue;
      models.push(row);
    }
    const row = {
      id,
      name: String(p.name ?? id).trim() || id,
      vendor: String(p.vendor ?? '').trim(),
      url: String(p.url ?? '').trim(),
      apiKey: String(p.apiKey ?? '').trim(),
      enabled: p.enabled !== false,
      models,
    };
    aiProviderSetKeys(row, aiProviderKeys(p));
    if (String(p.apiKey ?? '').trim() !== '' && row.apiKey === '') row.apiKey = String(p.apiKey).trim();
    out[id] = row;
  }
  return out;
}
export async function aiProvidersLoad(store) {
  const raw = await store.readJsonRaw(AI_PROVIDERS_FILE).catch(() => null);
  if (!isObj(raw) && !Array.isArray(raw)) return {};
  return aiNormalizeProviders(raw);
}
export async function aiProvidersSave(store, providers) {
  await store.withLock(AI_PROVIDERS_FILE, async () => {
    await store.writeJson(AI_PROVIDERS_FILE, aiNormalizeProviders(providers));
  });
}
export async function aiKeyStateLoad(store) {
  const d = await store.readJsonRaw(AI_KEY_STATE_FILE).catch(() => null);
  return isObj(d) ? d : {};
}
export async function aiKeyStateSave(store, st) {
  await store.writeJson(AI_KEY_STATE_FILE, st).catch(() => {});
}
export async function aiKeyMarkOk(store, pid, kid) {
  if (!pid || !kid) return;
  await store.withLock(AI_KEY_STATE_FILE, async () => {
    const st = await aiKeyStateLoad(store);
    const k = `${pid}|${kid}`;
    const prev = isObj(st[k]) ? st[k] : {};
    if ((prev.kind ?? '') === '' && int(prev.okAt) > nowSec() - 60) return;
    st[k] = { kind: '', label: '', msg: '', at: 0, fails: 0, okAt: nowSec() };
    await aiKeyStateSave(store, st);
  }).catch(() => {});
}
export async function aiKeyMarkFail(store, pid, kid, kind, label = '', msg = '') {
  if (!pid || !kid || !kind) return;
  await store.withLock(AI_KEY_STATE_FILE, async () => {
    const st = await aiKeyStateLoad(store);
    const k = `${pid}|${kid}`;
    const prev = isObj(st[k]) ? st[k] : {};
    st[k] = {
      kind, label: sliceChars(label, 0, 200), msg: sliceChars(msg, 0, 200),
      at: nowSec(), fails: int(prev.fails) + 1, okAt: int(prev.okAt),
    };
    await aiKeyStateSave(store, st);
  }).catch(() => {});
}
export async function aiKeyClearState(store, pid, kid = '') {
  let n = 0;
  await store.withLock(AI_KEY_STATE_FILE, async () => {
    const st = await aiKeyStateLoad(store);
    for (const k of Object.keys(st)) {
      if (kid === '') { if (k.startsWith(`${pid}|`)) { delete st[k]; n++; } }
      else if (k === `${pid}|${kid}`) { delete st[k]; n++; }
    }
    if (n) await aiKeyStateSave(store, st);
  }).catch(() => {});
  return n;
}
export function aiResetKeyRelatedFailures(p) {
  const out = { ...p, models: (Array.isArray(p.models) ? p.models : []).map((m) => ({ ...m })) };
  for (const m of out.models) {
    if (!isObj(m)) continue;
    const bill = String(m.billingIssue ?? '');
    const stat = int(m.testDetails?.status);
    const rate = !!m.rateLimited;
    if (bill === '' && !rate && ![401, 402, 429].includes(stat)) continue;
    delete m.billingIssue;
    m.tested = false; m.available = false; m.rateLimited = false;
    if (isObj(m.testDetails)) {
      m.testDetails.keyReset = true;
      m.testDetails.resetAt = new Date().toISOString();
    }
  }
  return out;
}

// ------------------------------------------------------------ dialects/endpoints

export function aiDetectProviderDialect(p, rawUrl = '') {
  const u = String(rawUrl !== '' ? rawUrl : (p?.url ?? '')).trim().toLowerCase();
  const vendor = String(p?.vendor ?? '').trim().toLowerCase();
  const pid = String(p?.id ?? '').trim().toLowerCase();
  let host = '';
  try { host = new URL(u).hostname.toLowerCase(); } catch { host = ''; }
  if (u.includes('/ai/run') || (host === 'api.cloudflare.com' && u.includes('/ai/'))) {
    return u.includes('/ai/v1') ? 'cloudflare_openai' : 'cloudflare';
  }
  if (host.includes('anthropic.com') || vendor === 'anthropic' || pid === 'anthropic') return 'anthropic';
  if (host.includes('generativelanguage.googleapis.com') || ['gemini', 'google'].includes(vendor) || pid === 'gemini') return 'gemini';
  if (host.includes('cohere.com') || host.includes('cohere.ai') || vendor === 'cohere' || pid === 'cohere') return 'cohere';
  if (host.includes('mistral.ai') || vendor === 'mistral' || pid === 'mistral') return 'mistral';
  if (host.includes('groq.com') || vendor === 'groq' || pid === 'groq') return 'groq';
  if (host.includes('openrouter.ai') || vendor === 'openrouter' || pid === 'openrouter') return 'openrouter';
  if (host.includes('together.xyz') || host.includes('together.ai') || vendor === 'together' || pid === 'together') return 'together';
  if (host.includes('huggingface.co') || vendor === 'huggingface' || pid === 'huggingface') return 'huggingface';
  if (host.includes('cerebras.ai') || vendor === 'cerebras' || pid === 'cerebras') return 'cerebras';
  if (host.includes('deepseek.com') || vendor === 'deepseek' || pid === 'deepseek') return 'deepseek';
  if (host.includes('api.openai.com') || vendor === 'openai' || pid === 'openai') return 'openai';
  if (host.includes('api.x.ai') || vendor === 'xai' || pid === 'xai') return 'xai';
  if (host.includes('models.inference.ai.azure.com') || host.includes('models.github.ai') || vendor === 'github' || pid === 'github') return 'github';
  if (host.includes('integrate.api.nvidia.com') || vendor === 'nvidia' || pid === 'nvidia') return 'nvidia';
  if (host.includes('fireworks.ai') || vendor === 'fireworks' || pid === 'fireworks') return 'fireworks';
  if (host.includes('perplexity.ai') || vendor === 'perplexity' || pid === 'perplexity') return 'perplexity';
  if (host.includes('sambanova.ai') || vendor === 'sambanova' || pid === 'sambanova') return 'sambanova';
  if (host.includes('opencode.ai') || vendor === 'opencode' || pid === 'opencode') return 'opencode';
  if (host.includes('llm7.io') || vendor === 'llm7' || pid === 'llm7') return 'llm7';
  if (host === 'ollama.com' || host === 'www.ollama.com' || vendor === 'ollama-cloud' || pid === 'ollama_cloud') return 'ollama_cloud';
  if (vendor === 'ollama-models' || u.includes(':11434') || pid === 'ollama') return 'ollama';
  if (host.includes('pollinations.ai') || vendor === 'pollinations' || pid === 'pollinations') return 'pollinations';
  return 'openai_compat';
}
function urlParts(u) {
  let path = ''; let schemeHost = '';
  try { const x = new URL(u); path = x.pathname; schemeHost = `${x.protocol}//${x.host}`; } catch { /* keep empty */ }
  return { path, schemeHost };
}
export function aiProviderEndpoint(p, model = '') {
  let raw = String(p?.url ?? '').trim();
  const md = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
  if (md) raw = md[2].trim();
  const dialect = aiDetectProviderDialect(p, raw);
  const cleanModel = aiSanitizeModelId(model, dialect);
  if (raw === '') {
    const preset = AI_PROVIDER_PRESETS[dialect];
    if (preset?.url) raw = preset.url;
  }
  const uNoTrail = raw.replace(/\/+$/, '');
  const { path, schemeHost } = urlParts(uNoTrail);
  if (/\/ai\/run\//i.test(raw) || /\/ai\/run\/?$/i.test(raw)) {
    return { kind: 'cloudflare', url: raw, model: cleanModel, dialect: 'cloudflare' };
  }
  if (dialect === 'cloudflare_openai' && /\/ai\/v1\/?$/i.test(path)) {
    return { kind: 'openai', url: `${uNoTrail}/chat/completions`, model: cleanModel, dialect };
  }
  if (dialect === 'opencode' && /^claude-/i.test(cleanModel)) {
    return { kind: 'anthropic', url: `${schemeHost || 'https://opencode.ai'}/zen/v1/messages`, model: cleanModel, dialect };
  }
  if (dialect === 'anthropic' || /\/v\d+\/messages\/?$/i.test(path)) {
    let anthUrl = uNoTrail;
    if (!/\/messages$/i.test(anthUrl)) {
      anthUrl = /\/v\d+$/i.test(anthUrl) ? `${anthUrl}/messages` : `${schemeHost || 'https://api.anthropic.com'}/v1/messages`;
    }
    return { kind: 'anthropic', url: anthUrl, model: cleanModel, dialect };
  }
  if (dialect === 'gemini' || /:(generateContent|streamGenerateContent)/i.test(raw)) {
    if (/:(generateContent|streamGenerateContent)/i.test(raw) || /\/v1(?:beta)?\/models(?:\/[^/]+)?$/i.test(path)) {
      let gBase = `${schemeHost || 'https://generativelanguage.googleapis.com'}/v1beta`;
      const gm = /^(https?:\/\/[^/?#]+\/v1(?:beta)?)\/models/i.exec(uNoTrail);
      if (gm) gBase = gm[1];
      const gUrl = `${gBase}/models/${encodeURIComponent(cleanModel !== '' ? cleanModel : 'gemini-2.5-flash')}:generateContent`;
      return { kind: 'gemini', url: gUrl, model: cleanModel, dialect: 'gemini' };
    }
    if (/\/chat\/completions$/i.test(path)) {
      const fixed = uNoTrail.replace(/\/(v1(?:beta)?)\/chat\/completions$/i, '/$1/openai/chat/completions');
      return { kind: 'openai', url: fixed, model: cleanModel, dialect: 'gemini' };
    }
    if (/\/openai$/i.test(path)) {
      return { kind: 'openai', url: `${uNoTrail}/chat/completions`, model: cleanModel, dialect: 'gemini' };
    }
    const gRoot = schemeHost || 'https://generativelanguage.googleapis.com';
    return { kind: 'openai', url: `${gRoot}/v1beta/openai/chat/completions`, model: cleanModel, dialect: 'gemini' };
  }
  if (dialect === 'cohere') {
    if (/\/v[12]\/chat$/i.test(path)) return { kind: 'cohere', url: uNoTrail, model: cleanModel, dialect };
    if (/\/compatibility\/v1\/chat\/completions$/i.test(path)) return { kind: 'openai', url: uNoTrail, model: cleanModel, dialect };
    const cRoot = schemeHost || 'https://api.cohere.com';
    return { kind: 'openai', url: `${cRoot}/compatibility/v1/chat/completions`, model: cleanModel, dialect };
  }
  if (dialect === 'huggingface') {
    if (uNoTrail.includes('api-inference.huggingface.co') || path === '' || path === '/' || path === '/v1') {
      return { kind: 'openai', url: 'https://router.huggingface.co/v1/chat/completions', model: cleanModel, dialect };
    }
    if (!/\/chat\/completions$/i.test(path)) {
      return { kind: 'openai', url: `${uNoTrail}${/\/v1$/i.test(path) ? '/chat/completions' : '/v1/chat/completions'}`, model: cleanModel, dialect };
    }
    return { kind: 'openai', url: uNoTrail, model: cleanModel, dialect };
  }
  if (dialect === 'ollama' || (dialect === 'ollama_cloud' && /\/api\/(?:chat|generate)$/i.test(path))) {
    if (/\/api\/(?:chat|generate)$/i.test(path)) {
      return { kind: 'ollama', url: uNoTrail.replace(/\/api\/generate$/i, '/api/chat'), model: cleanModel, dialect };
    }
    if (/\/chat\/completions$/i.test(path)) return { kind: 'openai', url: uNoTrail, model: cleanModel, dialect };
    if (/\/v1$/i.test(path)) return { kind: 'openai', url: `${uNoTrail}/chat/completions`, model: cleanModel, dialect };
    return { kind: 'openai', url: `${uNoTrail}/v1/chat/completions`, model: cleanModel, dialect };
  }
  if (dialect === 'pollinations') {
    if (path === '' || path === '/' || path.toLowerCase() === '/openai') {
      return { kind: 'openai', url: `${schemeHost || 'https://text.pollinations.ai'}/openai`, model: cleanModel, dialect };
    }
    if (/\/chat\/completions$/i.test(path)) return { kind: 'openai', url: uNoTrail, model: cleanModel, dialect };
  }
  if (/\/chat\/completions$/i.test(path)) {
    if (dialect === 'groq' && !path.includes('/openai/')) {
      return { kind: 'openai', url: `${schemeHost || 'https://api.groq.com'}/openai/v1/chat/completions`, model: cleanModel, dialect };
    }
    if (dialect === 'openrouter' && !path.includes('/api/v1/')) {
      return { kind: 'openai', url: `${schemeHost || 'https://openrouter.ai'}/api/v1/chat/completions`, model: cleanModel, dialect };
    }
    return { kind: 'openai', url: uNoTrail, model: cleanModel, dialect };
  }
  if (dialect === 'groq') return { kind: 'openai', url: `${schemeHost || 'https://api.groq.com'}/openai/v1/chat/completions`, model: cleanModel, dialect };
  if (dialect === 'openrouter') return { kind: 'openai', url: `${schemeHost || 'https://openrouter.ai'}/api/v1/chat/completions`, model: cleanModel, dialect };
  if (dialect === 'opencode') {
    if (/\/zen\/v1$/i.test(path)) return { kind: 'openai', url: `${uNoTrail}/chat/completions`, model: cleanModel, dialect };
    return { kind: 'openai', url: `${schemeHost || 'https://opencode.ai'}/zen/v1/chat/completions`, model: cleanModel, dialect };
  }
  if (dialect === 'fireworks') {
    if (/\/inference\/v1$/i.test(path)) return { kind: 'openai', url: `${uNoTrail}/chat/completions`, model: cleanModel, dialect };
    return { kind: 'openai', url: `${schemeHost || 'https://api.fireworks.ai'}/inference/v1/chat/completions`, model: cleanModel, dialect };
  }
  if (dialect === 'github') {
    if (uNoTrail.includes('models.github.ai')) {
      return { kind: 'openai', url: `${schemeHost || 'https://models.github.ai'}/inference/chat/completions`, model: cleanModel, dialect };
    }
    return { kind: 'openai', url: `${schemeHost || 'https://models.inference.ai.azure.com'}/chat/completions`, model: cleanModel, dialect };
  }
  if (dialect === 'perplexity') return { kind: 'openai', url: `${schemeHost || 'https://api.perplexity.ai'}/chat/completions`, model: cleanModel, dialect };
  if (['mistral', 'together', 'cerebras', 'openai', 'xai', 'nvidia', 'sambanova', 'llm7', 'ollama_cloud'].includes(dialect)) {
    if (/\/v\d+(?:\.\d+)?$/i.test(path)) return { kind: 'openai', url: `${uNoTrail}/chat/completions`, model: cleanModel, dialect };
    return { kind: 'openai', url: `${uNoTrail}/v1/chat/completions`, model: cleanModel, dialect };
  }
  if (dialect === 'deepseek') return { kind: 'openai', url: `${uNoTrail}/chat/completions`, model: cleanModel, dialect };
  if (/\/v\d+\/(?:complete|generate)\/?$/i.test(raw)) return { kind: 'native', url: raw, model: cleanModel, dialect };
  if (path === '' || path === '/') return { kind: 'openai', url: `${uNoTrail}/v1/chat/completions`, model: cleanModel, dialect };
  return { kind: 'openai', url: `${uNoTrail}/chat/completions`, model: cleanModel, dialect };
}

// ------------------------------------------------------------ payload building

export function aiBuildOpenAiPayload(payload, model, dialect = 'openai_compat', p = {}) {
  const cleanModel = aiSanitizeModelId(model, dialect);
  const body = { ...(payload || {}) };
  delete body._s4_no_repair;
  delete body.timeoutSec; delete body._timeoutSec; delete body.timeout_sec;
  body.model = cleanModel;
  if (Array.isArray(body.messages)) {
    const sysMsgs = []; const convMsgs = [];
    const strictOrder = ['mistral', 'cohere', 'gemini', 'perplexity', 'anthropic'].includes(dialect);
    const lowModel = cleanModel.toLowerCase();
    const noSystemRole = lowModel.includes('o1-mini') || lowModel.includes('o1-preview');
    for (let m of body.messages) {
      if (!isObj(m)) continue;
      m = { ...m };
      const role = String(m.role ?? 'user').trim().toLowerCase();
      const hasToolCalls = Array.isArray(m.tool_calls) && m.tool_calls.length > 0;
      if (!Object.prototype.hasOwnProperty.call(m, 'content') || (m.content === null && !hasToolCalls)) m.content = '';
      if (role === 'system' || role === 'developer') {
        if (noSystemRole) {
          const txt = typeof m.content === 'string' ? m.content.trim() : '';
          if (txt !== '') sysMsgs.push(txt);
          continue;
        }
        if (strictOrder) {
          const txt = typeof m.content === 'string' ? m.content.trim() : '';
          if (txt !== '') sysMsgs.push(txt);
          continue;
        }
      }
      convMsgs.push(m);
    }
    if (noSystemRole && sysMsgs.length) {
      const blob = sysMsgs.join('\n\n');
      if (convMsgs.length && convMsgs[0].role === 'user' && typeof convMsgs[0].content === 'string') {
        convMsgs[0].content = `${blob}\n\n${convMsgs[0].content}`;
      } else {
        convMsgs.unshift({ role: 'user', content: blob });
      }
    } else if (strictOrder && sysMsgs.length) {
      convMsgs.unshift({ role: 'system', content: sysMsgs.join('\n\n') });
    }
    if (dialect === 'perplexity' && convMsgs.length > 1) {
      const merged = [];
      for (const cm of convMsgs) {
        const last = merged[merged.length - 1];
        if (last && last.role === cm.role && typeof last.content === 'string' && typeof cm.content === 'string') {
          last.content += `\n\n${cm.content}`;
        } else merged.push(cm);
      }
      body.messages = merged;
    } else {
      body.messages = convMsgs;
    }
  }
  if (!body.tools || !Array.isArray(body.tools) || body.tools.length === 0 || dialect === 'perplexity') {
    delete body.tools; delete body.tool_choice; delete body.parallel_tool_calls;
  }
  if (['mistral', 'cohere', 'gemini', 'groq', 'cerebras', 'together', 'huggingface', 'perplexity', 'ollama', 'ollama_cloud', 'deepseek', 'sambanova', 'pollinations'].includes(dialect)) {
    delete body.parallel_tool_calls; delete body.service_tier; delete body.store;
    if (!body.stream) delete body.stream_options;
  }
  const mRow = aiFindModelRow(p, model) || aiFindModelRow(p, cleanModel);
  const modelMaxOut = mRow ? int(mRow.maxOutputTokens) : 0;
  if (aiModelRequiresCompletionTokens(cleanModel, dialect)) {
    if (body.max_tokens !== undefined) {
      let tok = int(body.max_tokens);
      if (modelMaxOut >= 256 && tok > modelMaxOut) tok = modelMaxOut;
      body.max_completion_tokens = Math.max(1, tok);
      delete body.max_tokens;
    }
    if (body.temperature !== undefined && Number(body.temperature) !== 1.0) delete body.temperature;
    delete body.top_p;
  } else {
    if (body.max_completion_tokens !== undefined
      && ['mistral', 'cohere', 'together', 'huggingface', 'cerebras', 'deepseek', 'perplexity', 'ollama', 'ollama_cloud', 'sambanova', 'fireworks', 'pollinations', 'llm7'].includes(dialect)) {
      body.max_tokens = int(body.max_completion_tokens);
      delete body.max_completion_tokens;
    }
    if (body.max_tokens !== undefined) {
      let tok = Math.max(1, int(body.max_tokens));
      if (modelMaxOut >= 256 && tok > modelMaxOut) tok = modelMaxOut;
      if (modelMaxOut <= 0 && ['cohere', 'deepseek'].includes(dialect) && tok > 4096) tok = 4096;
      body.max_tokens = tok;
    }
    if (body.temperature !== undefined) {
      let temp = Number(body.temperature);
      if (!Number.isFinite(temp)) temp = 0.7;
      if (dialect === 'mistral') temp = Math.max(0, Math.min(1.5, temp));
      else if (['cohere', 'anthropic'].includes(dialect)) temp = Math.max(0, Math.min(1, temp));
      else temp = Math.max(0, Math.min(2, temp));
      body.temperature = temp;
    }
  }
  return body;
}
export function aiPayloadRepairVariants(payload, dialect = '') {
  const variants = [];
  const base = { ...(payload || {}) };
  // 1) drop temperature/top_p (strict validators)
  const v1 = { ...base }; delete v1.temperature; delete v1.top_p; delete v1.presence_penalty; delete v1.frequency_penalty;
  variants.push({ label: 'no_sampling', payload: v1 });
  // 2) drop tools
  const v2 = { ...base }; delete v2.tools; delete v2.tool_choice; delete v2.parallel_tool_calls;
  variants.push({ label: 'no_tools', payload: v2 });
  // 3) minimal: messages + model keys only
  const v3 = { messages: base.messages };
  if (base.max_tokens !== undefined) v3.max_tokens = base.max_tokens;
  if (base.max_completion_tokens !== undefined) v3.max_completion_tokens = base.max_completion_tokens;
  variants.push({ label: 'minimal', payload: v3 });
  // 4) merge consecutive same-role messages (some providers reject alternation)
  if (Array.isArray(base.messages)) {
    const merged = [];
    for (const m of base.messages) {
      const last = merged[merged.length - 1];
      if (last && isObj(m) && last.role === m.role && typeof last.content === 'string' && typeof m.content === 'string') {
        last.content += `\n\n${m.content}`;
      } else merged.push(isObj(m) ? { ...m } : m);
    }
    const v4 = { ...base, messages: merged }; delete v4.tools; delete v4.tool_choice;
    variants.push({ label: 'merge_roles', payload: v4 });
  }
  return variants.filter((v) => JSON.stringify(v.payload) !== JSON.stringify(base));
}

// ------------------------------------------------------------ text extraction

export function aiStripReasoning(text) {
  let t = String(text ?? '');
  t = t.replace(/<(think|thinking|reasoning|thought)>[\s\S]*?<\/\1>/gi, ' ');
  t = t.replace(/<(think|thinking|reasoning|thought)>[\s\S]*$/i, ' ');
  if (/<\/(?:think|thinking|reasoning|thought)>/i.test(t)) {
    t = t.replace(/^[\s\S]*<\/(?:think|thinking|reasoning|thought)>/i, '');
  }
  t = t.replace(/^\s*(?:Thought|Reasoning|Analysis|Final Answer)\s*:\s*/i, '');
  return t.trim();
}
function textFromContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  let t = ''; let think = '';
  for (const seg of content) {
    if (typeof seg === 'string') { t += seg; continue; }
    if (!isObj(seg)) continue;
    const st = String(seg.type ?? '');
    if (st === 'thinking' || st === 'reasoning') think += String(seg.thinking ?? seg.text ?? '');
    else if (typeof seg.text === 'string') t += seg.text;
  }
  return t.trim() !== '' ? t : think;
}
export function aiExtractText(body, depth = 0) {
  if (!isObj(body)) return '';
  const choices = body.choices;
  if (Array.isArray(choices)) {
    for (const ch of choices) {
      if (!isObj(ch)) continue;
      const msg = ch.message;
      if (isObj(msg)) {
        if (typeof msg.content === 'string' && msg.content.trim() !== '') return msg.content;
        if (Array.isArray(msg.content)) {
          const t = textFromContent(msg.content);
          if (t.trim() !== '') return t;
        }
        for (const rk of ['reasoning', 'reasoning_content']) {
          if (typeof msg[rk] === 'string' && msg[rk].trim() !== '') return msg[rk];
        }
      }
      if (typeof ch.text === 'string' && ch.text.trim() !== '') return ch.text;
    }
  }
  if (Array.isArray(body.content)) {
    const t = textFromContent(body.content);
    if (t.trim() !== '') return t;
  }
  if (Array.isArray(body.candidates)) {
    for (const cand of body.candidates) {
      const parts = cand?.content?.parts;
      if (!Array.isArray(parts)) continue;
      let t = ''; let think = '';
      for (const pt of parts) {
        if (!isObj(pt) || typeof pt.text !== 'string') continue;
        if (pt.thought) think += pt.text; else t += pt.text;
      }
      if (t.trim() !== '') return t;
      if (think.trim() !== '') return think;
    }
  }
  if (isObj(body.message)) {
    const mc = body.message.content;
    if (typeof mc === 'string' && mc.trim() !== '') return mc;
    if (Array.isArray(mc)) {
      const t = textFromContent(mc);
      if (t.trim() !== '') return t;
    }
    if (typeof body.message.thinking === 'string' && body.message.thinking.trim() !== '') return body.message.thinking;
  }
  if (typeof body.output_text === 'string' && body.output_text.trim() !== '') return body.output_text;
  if (Array.isArray(body.output)) {
    let t = '';
    for (const item of body.output) {
      if (typeof item === 'string') { t += item; continue; }
      if (!isObj(item)) continue;
      if (typeof item.text === 'string') t += item.text;
      else if (typeof item.content === 'string') t += item.content;
      else if (Array.isArray(item.content)) {
        for (const seg of item.content) if (isObj(seg) && typeof seg.text === 'string') t += seg.text;
      }
    }
    if (t.trim() !== '') return t;
  }
  const outChoices = body.output?.choices;
  if (Array.isArray(outChoices)) {
    for (const ch of outChoices) {
      if (isObj(ch) && typeof ch.text === 'string' && ch.text.trim() !== '') return ch.text;
      if (isObj(ch) && typeof ch.message?.content === 'string' && ch.message.content.trim() !== '') return ch.message.content;
    }
  }
  if (typeof body.result?.response === 'string' && body.result.response.trim() !== '') return body.result.response;
  if (depth < 2 && isObj(body.result)) {
    const inner = aiExtractText(body.result, depth + 1);
    if (inner.trim() !== '') return inner;
  }
  if (depth < 2 && isObj(body.data) && (body.data.choices || body.data.message)) {
    const inner = aiExtractText(body.data, depth + 1);
    if (inner.trim() !== '') return inner;
  }
  if (typeof body.response === 'string' && body.response.trim() !== '') return body.response;
  if (typeof body.text === 'string' && body.text.trim() !== '') return body.text;
  if (Array.isArray(body.data) && isObj(body.data[0]) && typeof body.data[0].text === 'string' && body.data[0].text.trim() !== '') {
    return body.data[0].text;
  }
  return '';
}
export function aiExtractAnswer(body) {
  return aiStripReasoning(aiExtractText(body));
}
export function aiExtractToolCalls(body) {
  const out = [];
  const push = (name, args, id) => {
    if (!name) return;
    let a = args;
    if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = { text: a }; } }
    if (!isObj(a)) a = {};
    out.push({ id: String(id || `call_${out.length}_${md5Hex(name + JSON.stringify(a)).slice(0, 6)}`), name: String(name), arguments: a });
  };
  const scanMessage = (msg) => {
    if (!isObj(msg)) return;
    const tcs = msg.tool_calls || msg.function_call ? (msg.tool_calls || [msg.function_call]) : null;
    if (Array.isArray(tcs)) {
      tcs.forEach((tc, i) => {
        if (!isObj(tc)) return;
        const fn = isObj(tc.function) ? tc.function : tc;
        push(fn.name || tc.name, fn.arguments ?? tc.arguments ?? tc.input ?? {}, tc.id || `call_${i}`);
      });
    }
  };
  if (Array.isArray(body?.choices)) {
    for (const ch of body.choices) {
      scanMessage(ch?.message);
      scanMessage(ch?.delta);
    }
  }
  if (Array.isArray(body?.output)) {
    body.output.forEach((item, i) => {
      if (!isObj(item)) return;
      if (item.type === 'function_call' || item.name) {
        push(item.name, item.arguments, item.call_id || item.id || `call_${i}`);
      }
      if (Array.isArray(item.content)) {
        for (const seg of item.content) {
          if (isObj(seg) && (seg.type === 'tool_use' || seg.name)) push(seg.name, seg.input ?? seg.arguments, seg.id);
        }
      }
    });
  }
  if (Array.isArray(body?.content)) {
    body.content.forEach((blk, i) => {
      if (isObj(blk) && blk.type === 'tool_use') push(blk.name, blk.input, blk.id || `call_${i}`);
    });
  }
  if (Array.isArray(body?.candidates)) {
    for (const cand of body.candidates) {
      const parts = cand?.content?.parts || [];
      for (const pt of parts) {
        if (isObj(pt) && isObj(pt.functionCall)) push(pt.functionCall.name, pt.functionCall.args, `call_${out.length}`);
      }
    }
  }
  return out;
}

// ------------------------------------------------------------ diagnostics

export function aiBillingFailure(r) {
  const code = int(r?.code);
  const raw = `${String(r?.raw ?? '')} ${isObj(r?.body) ? JSON.stringify(r.body).slice(0, 2000) : ''}`.toLowerCase();
  const defs = [
    ['credit', /insufficient (credit|balance|quota)|credit balance|خ.*اعتبار|اعتبار.*تمام|payment required|billing.*(exhaust|insufficient)/],
    ['tier', /tier_not_allowed|subscription tier|پلن رایگان|سطحِ اشتراک|مدل labs|labs_not_enabled|trial.*expired|free.*plan.*limit/],
    ['billing', /billing|payment|invoice|بی.*اعتبار/],
  ];
  if (code === 402) {
    for (const [kind, re] of defs) if (re.test(raw)) return { is: true, kind, label: 'اعتبار/اشتراک تمام است (۴۰۲)', msg: raw.slice(0, 200) };
    return { is: true, kind: 'credit', label: 'اعتبار حساب تمام است (۴۰۲)', msg: raw.slice(0, 200) };
  }
  for (const [kind, re] of defs) {
    if (re.test(raw) && (code === 400 || code === 403 || code === 429)) {
      // temporary 429 with /billing link is NOT a billing failure (v10.469)
      if (code === 429 && (raw.includes('retry in ') || raw.includes('too many '))) continue;
      return { is: true, kind, label: kind === 'credit' ? 'اعتبار حساب تمام است' : 'اشتراک/پلن این مدل را پوشش نمی‌دهد', msg: raw.slice(0, 200) };
    }
  }
  return { is: false, kind: '', label: '', msg: '' };
}
export function aiTestNetworkFailure(r) {
  if (!r || int(r.code) > 0) return { cat: '', label: '' };
  const err = String(r.error || '');
  if (/timeout|timed out|abort/i.test(err)) return { cat: 'timeout', label: 'تایم‌اوت شبکه' };
  if (/ENOTFOUND|getaddrinfo|DNS/i.test(err)) return { cat: 'dns', label: 'خطای DNS' };
  if (/ECONNREFUSED|fetch failed|network/i.test(err)) return { cat: 'network', label: 'خطای شبکه/اتصال' };
  return { cat: 'network', label: err ? sliceChars(err, 0, 120) : 'خطای شبکه' };
}
export function aiSuspectAnswer(response, mid = '') {
  const t = String(response ?? '').trim();
  if (t === '') return 'پاسخ خالی است';
  const low = t.toLowerCase();
  if (/^(error|exception|traceback)\b/i.test(t)) return 'پاسخ خطای متنی است نه پاسخ مدل';
  if (low.includes('as an ai language model')) return 'پاسخ قالبیِ رد است';
  if (low.includes('i cannot') || low.includes("i can't") || low.includes('i am unable')) return 'مدل از پاسخ دادن خودداری کرده است';
  if (t.includes('Return ONLY the numeric category ID')) return 'مدل پرامپت سیستمی را بازگردانده است';
  if ([...t].length < 2 && !/^\d+$/.test(t)) return 'پاسخ بیش از حد کوتاه است';
  return '';
}
export function aiHttpErrorMessage(r) {
  const body = r?.body;
  if (isObj(body)) {
    const e = body.error;
    if (typeof e === 'string' && e.trim()) return e;
    if (isObj(e)) return String(e.message || e.code || JSON.stringify(e).slice(0, 300));
    if (typeof body.message === 'string' && body.message.trim()) return body.message;
    for (const k of ['detail', 'error_message', 'msg']) {
      if (typeof body[k] === 'string' && body[k].trim()) return body[k];
    }
  }
  const raw = String(r?.raw ?? '').trim();
  if (raw) return sliceChars(raw.replace(/<[^>]*>/g, ' '), 0, 300);
  return String(r?.error || '');
}
export function aiKeyFailureKind(r) {
  if (r?.ok) return { kind: '', label: '', msg: '' };
  const code = int(r?.code);
  if (r?.proxy_blocked || r?.auth_stripped_suspect) return { kind: '', label: '', msg: '' };
  const mode = String(r?.mode ?? '');
  if ((mode === 'worker' || mode === 'proxy') && (code === 401)) return { kind: '', label: '', msg: '' };
  const bill = aiBillingFailure(r);
  if (bill.is) {
    if (bill.kind === 'credit') return { kind: 'billing', label: bill.label, msg: bill.msg };
    return { kind: '', label: '', msg: '' };
  }
  if (code === 429) return { kind: 'rate', label: 'محدودیت نرخ (۴۲۹) — سهمیهٔ لحظه‌ای این کلید پر شده', msg: '' };
  if (code === 401) return { kind: 'auth', label: 'کلید نامعتبر است (۴۰۱) — پاکش کنید یا کلیدِ درست بگذارید', msg: '' };
  return { kind: '', label: '', msg: '' };
}
export function aiTestJudge(r, mid, pid = '') {
  const code = int(r?.code);
  const body = r?.body ?? {};
  let ok = code === 200;
  let response = ok ? aiExtractAnswer(body) : '';
  let err = '';
  if (!ok) {
    err = aiHttpErrorMessage(r);
    if (err === '') err = `HTTP ${code}`;
  }
  const diag = aiTestNetworkFailure(r);
  let kind = ''; let note = '';
  const bill = aiBillingFailure(r);
  if (!ok && bill.is) {
    kind = `billing:${bill.kind}`;
    note = bill.label;
    diag.cat = 'billing'; diag.label = bill.label;
    if (r?.keysExhausted) {
      const kt = faNum(int(r?.keysTried));
      note += ` — هر ${kt} کلیدِ این ارائه‌دهنده امتحان شد؛ یک کلید تازه اضافه کنید`;
      diag.label = note; diag.keysExhausted = true;
    } else if (r?.keyRotated) {
      note += ` (پس از چرخش روی ${faNum(int(r.keyRotated))} کلید)`;
    }
  } else if (!ok && (r?.proxy_blocked || r?.auth_stripped_suspect)) {
    kind = 'proxy';
    note = 'خطا از مسیرِ عبور (Worker/پروکسی/CDN) است نه از خودِ مدل — روش اتصال را عوض کنید';
    diag.cat = 'proxy'; diag.label = `مسیرِ عبور مسدود است (${code}) — نه خطای مدل`;
  } else if (!ok && [400, 404, 410].includes(code)) {
    const low = `${String(err)} ${String(r?.raw ?? '')}`.toLowerCase();
    if (code === 410 || low.includes('model_not_supported') || low.includes('invalid model')
      || low.includes('no route for that uri') || low.includes('not a chat model')
      || low.includes('no such model') || low.includes('model_not_found')
      || low.includes('model not found') || low.includes('does not exist')
      || low.includes('decommissioned') || low.includes('deprecated')
      || low.includes('no longer supported')) {
      kind = 'badmodel';
      note = 'این مدل/اندپوینت منسوخ یا ناموجود است (' + code + ') — با دکمهٔ «تعمیر خودکار» اصلاح کنید';
      diag.cat = 'badmodel'; diag.label = `مدل ناموجود/منسوخ (${code})`;
    }
  }
  let suspect = '';
  if (ok) {
    suspect = aiSuspectAnswer(response, mid);
    if (suspect !== '') {
      ok = false; kind = 'bogus'; note = `پاسخ معتبر نیست: ${suspect}`; err = note;
      diag.cat = 'bogus'; diag.label = 'پاسخِ نامعتبر با کد ۲۰۰ — عملاً کار نمی‌کند';
    }
  }
  if (ok) { diag.cat = 'ok'; diag.label = 'در دسترس'; }
  else if (!diag.label) diag.label = `HTTP ${code}`;
  diag.ok = ok;
  return { ok, code, response: String(response), error: String(err), diag, kind, note, suspect, billing: bill.is ? bill.kind : '' };
}
export function aiTestRetryable(code) {
  return [0, 408, 425, 429, 500, 502, 503, 504].includes(int(code));
}
export function aiTestRetryTimeout(timedOut) { return !!timedOut; }

// ------------------------------------------------------------ votes / ranking

export function aiVotesDefault() {
  return {
    updated_at: 0, scores: {}, history: [], pin: '', manual_pin_lock: false,
    master: '', auto_master: '', fallbacks: [], auto_selected_at: 0, auto_reason: '',
  };
}
export async function aiVotesLoad(store) {
  const d = await store.readJsonRaw(AI_VOTES_FILE).catch(() => null);
  if (!isObj(d)) return aiVotesDefault();
  const out = { ...aiVotesDefault(), ...d };
  out.scores = isObj(d.scores) ? d.scores : {};
  out.history = Array.isArray(d.history) ? d.history : [];
  out.pin = String(d.pin ?? '');
  out.manual_pin_lock = !!d.manual_pin_lock;
  out.master = String(d.master ?? '');
  out.auto_master = String(d.auto_master ?? '');
  out.fallbacks = Array.isArray(d.fallbacks) ? d.fallbacks.map(String) : [];
  return out;
}
export async function aiVotesSave(store, v) {
  v.updated_at = nowSec();
  await store.withLock(AI_VOTES_FILE, async () => {
    await store.writeJson(AI_VOTES_FILE, v);
  }).catch(() => {});
}
export function aiScoreOf(s) {
  const wins = int(s?.wins); const votes = int(s?.votes);
  if (votes <= 0) return 0;
  return Math.round((wins / votes) * 1000) / 1000;
}
export async function aiCandidatesList(store) {
  const cn = await store.loadConnections().catch(() => ({}));
  const raw = Array.isArray(cn.ai_candidates) ? cn.ai_candidates : [];
  const providers = await aiProvidersLoad(store);
  const out = []; const seen = new Set();
  for (const c of raw) {
    if (!isObj(c)) continue;
    const p = String(c.provider ?? '').trim();
    const m = String(c.model ?? '').trim();
    if (p === '' || m === '') continue;
    const key = aiCandKey(p, m);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ provider: p, model: m, key, providerName: String(providers[p]?.name ?? p) });
  }
  return out;
}
export function aiModelHasProperCatAnswer(td) {
  if (!isObj(td)) return null;
  if (Object.prototype.hasOwnProperty.call(td, 'catOk') && td.catOk !== null && td.catOk !== undefined) {
    return !!td.catOk;
  }
  const catRes = String(td.catResponse ?? '').trim();
  const catStat = int(td.catStatus);
  if (catRes === '' && catStat === 0) return null;
  if (catRes.startsWith('خطا:') || catRes.startsWith('Error')) return false;
  return /\(#\d+\)\s*$/u.test(catRes);
}
export function aiModelIsProperInLatestTest(m, requireCatOk = false) {
  if (!m?.tested || !m?.available) return false;
  if (m.feedbackExcluded || m.billingIssue || m.rateLimited) return false;
  const mid = String(m.id ?? '');
  if (mid === '' || aiNonChatModel(mid, m) !== '') return false;
  const td = isObj(m.testDetails) ? m.testDetails : {};
  if (String(td.kind ?? '') !== '') return false;
  if (td.status !== undefined && int(td.status) > 0 && int(td.status) !== 200) return false;
  if (!td.msgSkipped) {
    const resp = String(td.response ?? '').trim();
    if (Object.keys(td).length && Object.prototype.hasOwnProperty.call(td, 'response')) {
      if (resp === '' || aiSuspectAnswer(resp, mid) !== '') return false;
    }
  }
  const catOk = aiModelHasProperCatAnswer(td);
  if (catOk === false) return false;
  if (requireCatOk && catOk !== true) return false;
  return true;
}
export function aiModelNormalizeTestStats(m) {
  const raw = isObj(m?.testStats) ? m.testStats : {};
  const td = isObj(m?.testDetails) ? m.testDetails : {};
  const tested = !!m?.tested;
  const avail = !!m?.available;
  const catOk = aiModelHasProperCatAnswer(td);
  const chatProper = aiModelIsProperInLatestTest(m, false);
  const properNow = chatProper && catOk !== false;
  const latNow = Math.max(0, int(td.latencyMs));
  const catLatNow = Math.max(0, int(td.catLatencyMs));
  const effLatNow = (latNow > 0 && catLatNow > 0) ? Math.round((latNow + catLatNow) / 2) : Math.max(latNow, catLatNow);
  const testedTs = td.testedAt ? Math.max(0, Math.floor(new Date(String(td.testedAt)).getTime() / 1000) || 0) : 0;
  if (!Object.keys(raw).length || int(raw.runs) <= 0) {
    if (!tested) {
      return {
        runs: 0, ok_runs: 0, proper_runs: 0, cat_runs: 0, cat_ok_runs: 0,
        fail_runs: 0, rate_limit_runs: 0, streak_ok: 0, streak_fail: 0,
        avg_latency_ms: 0, last_tested_at: 0, last_ok_at: 0,
        last_proper: false, last_cat_ok: null, last_run_epoch: 0, recent: [],
      };
    }
    const isRl = !!m.rateLimited || int(td.status) === 429;
    return {
      runs: 1,
      ok_runs: chatProper ? 1 : 0,
      proper_runs: properNow ? 1 : 0,
      cat_runs: catOk !== null ? 1 : 0,
      cat_ok_runs: catOk === true ? 1 : 0,
      fail_runs: chatProper ? 0 : 1,
      rate_limit_runs: isRl ? 1 : 0,
      streak_ok: properNow ? 1 : 0,
      streak_fail: properNow ? 0 : 1,
      avg_latency_ms: effLatNow,
      last_tested_at: testedTs,
      last_ok_at: chatProper ? testedTs : 0,
      last_proper: properNow,
      last_cat_ok: catOk,
      last_run_epoch: 0,
      recent: [{ at: testedTs, ok: chatProper, proper: properNow, cat_ok: catOk, lat: effLatNow, code: int(td.status ?? (avail ? 200 : 0)) }],
    };
  }
  return {
    runs: Math.max(1, int(raw.runs, 1)),
    ok_runs: Math.max(0, int(raw.ok_runs)),
    proper_runs: Math.max(0, int(raw.proper_runs)),
    cat_runs: Math.max(0, int(raw.cat_runs)),
    cat_ok_runs: Math.max(0, int(raw.cat_ok_runs)),
    fail_runs: Math.max(0, int(raw.fail_runs)),
    rate_limit_runs: Math.max(0, int(raw.rate_limit_runs)),
    streak_ok: Math.max(0, int(raw.streak_ok)),
    streak_fail: Math.max(0, int(raw.streak_fail)),
    avg_latency_ms: Math.max(0, int(raw.avg_latency_ms ?? effLatNow)),
    last_tested_at: Math.max(0, int(raw.last_tested_at ?? testedTs)),
    last_ok_at: Math.max(0, int(raw.last_ok_at)),
    last_proper: Object.prototype.hasOwnProperty.call(raw, 'last_proper') ? !!raw.last_proper : properNow,
    last_cat_ok: Object.prototype.hasOwnProperty.call(raw, 'last_cat_ok') ? raw.last_cat_ok : catOk,
    last_run_epoch: Math.max(0, int(raw.last_run_epoch)),
    recent: Array.isArray(raw.recent) ? raw.recent.slice(-14) : [],
  };
}
export function aiModelUpdateTestStats(prevStats, chatOk, catOk, latencyMs, catLatencyMs = 0, httpCode = 200, kind = '', runEpoch = 0) {
  const now = nowSec();
  const cleanChat = !!chatOk && kind === '';
  const proper = cleanChat && catOk !== false;
  const effLat = (latencyMs > 0 && catLatencyMs > 0)
    ? Math.round((latencyMs + catLatencyMs) / 2)
    : Math.max(0, Math.max(latencyMs, catLatencyMs));
  const prevRuns = Math.max(0, int(prevStats?.runs));
  const prevAvgLat = Math.max(0, int(prevStats?.avg_latency_ms));
  let newAvgLat = prevAvgLat;
  if (cleanChat && effLat > 0) {
    newAvgLat = prevAvgLat > 0 ? Math.round(prevAvgLat * 0.65 + effLat * 0.35) : effLat;
  } else if (prevAvgLat <= 0 && effLat > 0) {
    newAvgLat = effLat;
  }
  const recent = Array.isArray(prevStats?.recent) ? [...prevStats.recent] : [];
  recent.push({ at: now, ok: cleanChat, proper, cat_ok: catOk ?? null, lat: effLat, code: int(httpCode) });
  return {
    runs: prevRuns + 1,
    ok_runs: Math.max(0, int(prevStats?.ok_runs)) + (cleanChat ? 1 : 0),
    proper_runs: Math.max(0, int(prevStats?.proper_runs)) + (proper ? 1 : 0),
    cat_runs: Math.max(0, int(prevStats?.cat_runs)) + (catOk !== null && catOk !== undefined ? 1 : 0),
    cat_ok_runs: Math.max(0, int(prevStats?.cat_ok_runs)) + (catOk === true ? 1 : 0),
    fail_runs: Math.max(0, int(prevStats?.fail_runs)) + (cleanChat ? 0 : 1),
    rate_limit_runs: Math.max(0, int(prevStats?.rate_limit_runs)) + (int(httpCode) === 429 ? 1 : 0),
    streak_ok: proper ? Math.max(0, int(prevStats?.streak_ok)) + 1 : 0,
    streak_fail: proper ? 0 : Math.max(0, int(prevStats?.streak_fail)) + 1,
    avg_latency_ms: newAvgLat,
    last_tested_at: now,
    last_ok_at: cleanChat ? now : Math.max(0, int(prevStats?.last_ok_at)),
    last_proper: proper,
    last_cat_ok: catOk ?? null,
    last_run_epoch: runEpoch > 0 ? runEpoch : now,
    recent: recent.slice(-14),
  };
}
export function aiEvaluateAndRankModels(providers, votes) {
  let hasCatVerifiedModels = false;
  outer: for (const p of Object.values(providers || {})) {
    if (!isObj(p) || p.enabled === false) continue;
    for (const m of Array.isArray(p.models) ? p.models : []) {
      if (isObj(m) && aiModelIsProperInLatestTest(m, true)) { hasCatVerifiedModels = true; break outer; }
    }
  }
  const eligible = []; const ineligible = []; const allByKey = {};
  for (const [pid, p] of Object.entries(providers || {})) {
    if (!isObj(p) || p.enabled === false) continue;
    const pname = String(p.name ?? pid).trim() || String(pid);
    for (const m of Array.isArray(p.models) ? p.models : []) {
      if (!isObj(m)) continue;
      const mid = String(m.id ?? '').trim();
      if (mid === '' || m.feedbackExcluded || aiNonChatModel(mid, m) !== '') continue;
      const candKey = aiCandKey(String(pid), mid);
      const mName = String(m.name ?? mid).trim() || mid;
      const td = isObj(m.testDetails) ? m.testDetails : {};
      const st = aiModelNormalizeTestStats(m);
      const chatProper = aiModelIsProperInLatestTest(m, false);
      const catTri = aiModelHasProperCatAnswer(td);
      let properLatest = false; let tier = 0;
      if (hasCatVerifiedModels) {
        if (chatProper && catTri === true) { properLatest = true; tier = 2; }
        else if (chatProper && catTri === null) { properLatest = true; tier = 1; }
      } else if (chatProper) { properLatest = true; tier = 2; }
      const runs = Math.max(1, int(st.runs));
      const okRuns = Math.max(0, int(st.ok_runs));
      const properRuns = Math.max(0, int(st.proper_runs));
      const catRuns = Math.max(0, int(st.cat_runs));
      const catOkRuns = Math.max(0, int(st.cat_ok_runs));
      const rlRuns = Math.max(0, int(st.rate_limit_runs));
      const streakOk = Math.max(0, int(st.streak_ok));
      let avgLat = Math.max(0, int(st.avg_latency_ms));
      if (avgLat <= 0) avgLat = Math.max(0, int(td.latencyMs));
      const smoothedProper = ((properRuns + 1.5) / (runs + 2.0)) * 32.0;
      const recArr = Array.isArray(st.recent) ? st.recent.slice(-7) : [];
      let recentRatio;
      if (recArr.length) {
        let wSum = 0; let wOk = 0;
        recArr.forEach((rv, ri) => {
          const w = 1.0 + ri * 0.25;
          wSum += w;
          if (rv?.proper) wOk += w;
          else if (rv?.ok) wOk += w * 0.5;
        });
        recentRatio = wSum > 0 ? wOk / wSum : 0;
      } else recentRatio = properLatest ? 1.0 : 0.0;
      const rlPenalty = Math.min(6.0, (rlRuns / runs) * 10.0);
      const recentPts = Math.max(0, recentRatio * 14.0 - rlPenalty);
      const streakPts = Math.min(8.0, streakOk * 1.6);
      let latPts;
      if (avgLat <= 0) latPts = 3.0;
      else if (avgLat <= 2000) latPts = 6.0;
      else if (avgLat <= 4000) latPts = 5.0;
      else if (avgLat <= 8000) latPts = 3.8;
      else if (avgLat <= 15000) latPts = 2.2;
      else if (avgLat <= 30000) latPts = 1.0;
      else latPts = 0.0;
      const stabilityScore = Math.round(Math.min(60, Math.max(0, smoothedProper + recentPts + streakPts + latPts)) * 100) / 100;
      const catLatestPts = catTri === true ? 10.0 : (catTri === null ? (hasCatVerifiedModels ? 3.5 : 8.0) : 0.0);
      const catHistPts = catRuns > 0 ? (((catOkRuns + 1.0) / (catRuns + 1.5)) * 12.0) : (hasCatVerifiedModels ? 5.0 : 9.0);
      const catTotalPts = Math.min(22.0, catLatestPts + catHistPts);
      const respText = String(td.response ?? '').trim();
      const hasPersian = respText !== '' && /[\u0600-\u06FF]/u.test(respText);
      const respPts = hasPersian ? 5.0 : (respText !== '' ? 2.0 : 0.0);
      const cleanCatFormatPts = (catTri === true && /^\s*\d{1,7}\s*$/.test(String(td.catAiText ?? '')))
        ? 3.0 : (catTri === true ? 1.5 : 0.0);
      const modelQualPts = Math.min(8.0, Math.max(0, respPts + cleanCatFormatPts));
      const vRow = isObj(votes?.scores?.[candKey]) ? votes.scores[candKey] : {};
      const vCount = int(vRow.votes);
      const voteWinRate = aiScoreOf(vRow);
      const votePts = vCount >= 3 ? Math.min(10.0, Math.round(voteWinRate * 10.0 * 100) / 100) : 5.0;
      const qualityScore = Math.round(Math.min(40, Math.max(0, catTotalPts + modelQualPts + votePts)) * 100) / 100;
      const compositeScore = Math.round((stabilityScore + qualityScore) * 100) / 100;
      const row = {
        key: candKey, provider: String(pid), providerName: pname, model: mid, modelName: mName,
        proper_latest: properLatest, tier,
        tested: !!m.tested, available: !!m.available, tool_calling: !!m.toolCalling,
        composite_score: compositeScore, stability_score: stabilityScore, quality_score: qualityScore,
        runs: int(st.runs), ok_runs: okRuns, proper_runs: properRuns,
        pass_rate: int(st.runs) > 0 ? Math.round((properRuns / Math.max(1, int(st.runs))) * 1000) / 10 : 0,
        cat_runs: catRuns, cat_ok_runs: catOkRuns,
        cat_rate: catRuns > 0 ? Math.round((catOkRuns / catRuns) * 1000) / 10 : null,
        last_cat_ok: catTri, streak_ok: streakOk,
        avg_latency_ms: avgLat > 0 ? avgLat : 999999, display_lat_ms: avgLat,
        vote_score: voteWinRate, votes: vCount, wins: int(vRow.wins),
        last_tested_at: int(st.last_tested_at),
      };
      allByKey[candKey] = row;
      if (properLatest) eligible.push(row); else ineligible.push(row);
    }
  }
  const cmp = (a, b) => (b.tier - a.tier)
    || (b.composite_score - a.composite_score)
    || (b.stability_score - a.stability_score)
    || (b.quality_score - a.quality_score)
    || (b.streak_ok - a.streak_ok)
    || (a.avg_latency_ms - b.avg_latency_ms);
  eligible.sort(cmp); ineligible.sort(cmp);
  return {
    eligible, ineligible, by_key: allByKey,
    has_cat_metrics: hasCatVerifiedModels,
    total_evaluated: Object.keys(allByKey).length,
    eligible_count: eligible.length,
  };
}
export async function aiMasterKey(store, providers = null, votes = null) {
  const prov = providers || await aiProvidersLoad(store);
  const v = votes || await aiVotesLoad(store);
  const healthy = (candKey) => {
    if (!candKey || !candKey.includes('::')) return false;
    const [pid, mid] = candKey.split('::');
    const p = prov[pid];
    if (!isObj(p) || p.enabled === false) return false;
    const m = aiFindModelRow(p, mid);
    if (!m || m.feedbackExcluded) return false;
    if (m.tested && !m.available) return false;
    return true;
  };
  if (v.pin !== '' && v.manual_pin_lock && healthy(v.pin)) return v.pin;
  if (v.auto_master && healthy(v.auto_master)) return String(v.auto_master);
  const ev = aiEvaluateAndRankModels(prov, v);
  if (ev.eligible[0]?.key) return String(ev.eligible[0].key);
  if (v.pin !== '' && healthy(v.pin)) return v.pin;
  const cands = await aiCandidatesList(store);
  if (!cands.length) return '';
  let best = ''; let bestS = -1;
  for (const c of cands) {
    if (!healthy(c.key)) continue;
    const s = aiScoreOf(v.scores?.[c.key] || {});
    if (s > bestS) { bestS = s; best = c.key; }
  }
  if (best !== '') return best;
  return cands[0].key;
}
export async function aiMasterFallbackChain(store, includeMaster = true, providers = null) {
  const prov = providers || await aiProvidersLoad(store);
  const masterKey = await aiMasterKey(store, prov);
  const cands = await aiCandidatesList(store);
  const orderedKeys = [];
  if (includeMaster && masterKey !== '') orderedKeys.push(masterKey);
  for (const c of cands) {
    if (c.key === '' || c.key === masterKey) continue;
    orderedKeys.push(c.key);
  }
  const v = await aiVotesLoad(store);
  for (const fk of v.fallbacks || []) {
    const k = String(fk).trim();
    if (k !== '' && k !== masterKey && !orderedKeys.includes(k)) orderedKeys.push(k);
  }
  const chain = []; const seen = new Set();
  for (const k of orderedKeys) {
    if (seen.has(k) || !k.includes('::')) continue;
    const [pid, mid] = k.split('::');
    const p = prov[pid];
    if (!isObj(p) || p.enabled === false) continue;
    const mRow = aiFindModelRow(p, mid);
    if (!mRow) continue;
    if (mRow.tested && !mRow.available) continue;
    if (mRow.feedbackExcluded || aiNonChatModel(mid, mRow) !== '') continue;
    seen.add(k);
    chain.push({
      key: k, provider: pid, providerName: String(p.name ?? pid), provider_obj: p,
      model: mid, modelName: String(mRow.name ?? mid), is_master: k === masterKey,
      tool_calling: !!mRow.toolCalling,
    });
  }
  return chain;
}
export async function aiAutoSelectMasterAndFallbacks(store, opts = {}) {
  const { force = false } = opts;
  const providers = await aiProvidersLoad(store);
  const votes = await aiVotesLoad(store);
  const ev = aiEvaluateAndRankModels(providers, votes);
  const eligible = ev.eligible;
  if (!eligible.length) return { ok: false, reason: 'no_eligible', votes };
  const top = eligible[0];
  const changed = String(votes.auto_master || '') !== top.key || force;
  votes.auto_master = top.key;
  votes.master = top.key;
  const fallbacks = [];
  votes.fallbacks = eligible.slice(1, 7).map((r) => r.key);
  votes.auto_selected_at = nowSec();
  votes.auto_reason = `برترین مدل بر اساس تست‌ها (امتیاز ${top.composite_score})`;
  if (changed || force) await aiVotesSave(store, votes);
  return { ok: true, master: top.key, fallbacks: votes.fallbacks, changed, votes, top };
}
export async function aiVoteRecord(store, task, input, winner, candidates) {
  const v = await aiVotesLoad(store);
  const cands = [...candidates];
  if (!cands.includes(winner)) cands.push(winner);
  for (const k of cands) {
    if (!isObj(v.scores[k])) v.scores[k] = { wins: 0, losses: 0, votes: 0, last_at: 0 };
    v.scores[k].votes = int(v.scores[k].votes) + 1;
    v.scores[k].last_at = nowSec();
    if (k === winner) v.scores[k].wins = int(v.scores[k].wins) + 1;
    else v.scores[k].losses = int(v.scores[k].losses) + 1;
    v.scores[k].score = aiScoreOf(v.scores[k]);
  }
  v.history.push({ at: nowSec(), task, input: sliceChars(String(input ?? ''), 0, 150), winner, candidates: cands });
  if (v.history.length > 300) v.history = v.history.slice(-300);
  v.master = await aiMasterKey(store, null, v);
  await aiVotesSave(store, v);
  return v;
}

// ------------------------------------------------------------ HTTP + provider calls

export async function aiNetCfg(store, overrides = null) {
  const cn = isObj(overrides?.__cn) ? overrides.__cn : await store.loadConnections().catch(() => ({}));
  const saved = isObj(cn.ai_net) ? cn.ai_net : {};
  const net = {
    mode: String(overrides?.mode ?? saved.mode ?? 'direct'),
    worker_url: String(overrides?.worker_url ?? saved.worker_url ?? ''),
    fallback: String(overrides?.fallback ?? saved.fallback ?? 'direct'),
    timeout_sec: clampInt(overrides?.timeout_sec ?? saved.timeout_sec ?? 60, 5, 180, 60),
  };
  if (!['direct', 'doh', 'worker', 'proxy'].includes(net.mode)) net.mode = 'direct';
  return net;
}
async function httpJson(fetchImpl, url, { headers = {}, body = null, timeoutSec = 60 } = {}) {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1, timeoutSec) * 1000);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === null ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const raw = await res.text().catch(() => '');
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = null; }
    return {
      ok: res.status >= 200 && res.status < 300,
      code: res.status, body: parsed, raw,
      latencyMs: Date.now() - started, error: '',
    };
  } catch (e) {
    const timedOut = e?.name === 'AbortError';
    return {
      ok: false, code: 0, body: null, raw: '',
      latencyMs: Date.now() - started,
      error: timedOut ? 'timeout' : String(e?.message || e),
      timedOut,
    };
  } finally {
    clearTimeout(timer);
  }
}
function payloadTimeoutSec(payload, net) {
  const v = payload?.timeoutSec ?? payload?._timeoutSec ?? payload?.timeout_sec ?? net?.timeout_sec ?? 60;
  return clampInt(v, 3, 180, 60);
}
function cleanPayload(payload) {
  const body = { ...(payload || {}) };
  delete body.timeoutSec; delete body._timeoutSec; delete body.timeout_sec; delete body._s4_no_repair;
  return body;
}
export async function aiProviderCallOnce(ctx, p, model, payload, net = null) {
  const store = ctx.store;
  const fetchImpl = ctx.fetchImpl || fetch;
  const netCfg = net || await aiNetCfg(store);
  const ep = aiProviderEndpoint(p, model);
  const timeoutSec = payloadTimeoutSec(payload, netCfg);
  const apiKey = String(p?.apiKey ?? '').trim();
  const started = Date.now();
  const base = { via: ep.kind, dialect: ep.dialect, mode: netCfg.mode, url: ep.url, model: ep.model };
  const finish = (r, extra = {}) => ({
    ok: !!r.ok, code: int(r.code), body: r.body ?? null, raw: String(r.raw ?? ''),
    text: aiExtractText(isObj(r.body) ? r.body : {}),
    error: String(r.error || ''), latencyMs: int(r.latencyMs) || (Date.now() - started),
    ...base, ...extra,
  });
  // Payload repair retries for OpenAI-compatible kinds (400/422 from strict validators).
  const tryOpenAi = async (bodyObj) => {
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    return httpJson(fetchImpl, ep.url, { headers, body: bodyObj, timeoutSec });
  };
  if (ep.kind === 'openai' || ep.kind === 'native') {
    const noRepair = payload?._s4_no_repair;
    let bodyObj = aiBuildOpenAiPayload(cleanPayload(payload), ep.model, ep.dialect, p);
    let r = await tryOpenAi(bodyObj);
    let repair = '';
    if (!r.ok && !noRepair && (r.code === 400 || r.code === 422)) {
      for (const v of aiPayloadRepairVariants(bodyObj, ep.dialect)) {
        const rr = await tryOpenAi(aiBuildOpenAiPayload(v.payload, ep.model, ep.dialect, p));
        if (rr.ok) { r = rr; repair = v.label; break; }
      }
    }
    return finish(r, repair ? { payloadRepair: repair } : {});
  }
  if (ep.kind === 'anthropic') {
    const msgs = Array.isArray(payload?.messages) ? payload.messages : [];
    let system = '';
    const conv = [];
    for (const m of msgs) {
      if (!isObj(m)) continue;
      if (m.role === 'system' || m.role === 'developer') { system += `${typeof m.content === 'string' ? m.content : ''}\n`; continue; }
      const content = typeof m.content === 'string' ? m.content : textFromContent(m.content);
      if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
        conv.push({ role: 'assistant', content: m.tool_calls.map((tc) => ({
          type: 'tool_use', id: tc.id, name: tc.function?.name || tc.name, input: tc.function?.arguments || tc.arguments || {},
        })) });
        continue;
      }
      if (m.role === 'tool') {
        conv.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: m.tool_call_id || m.id || '', content: String(content ?? '') }] });
        continue;
      }
      conv.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(content ?? '') });
    }
    const bodyObj = {
      model: ep.model,
      max_tokens: clampInt(payload?.max_tokens ?? payload?.max_completion_tokens ?? 1024, 1, 32000, 1024),
      messages: conv.length ? conv : [{ role: 'user', content: '' }],
    };
    if (system.trim()) bodyObj.system = system.trim();
    if (payload?.temperature !== undefined) bodyObj.temperature = Math.max(0, Math.min(1, Number(payload.temperature) || 0));
    if (Array.isArray(payload?.tools) && payload.tools.length) {
      bodyObj.tools = payload.tools.map((t) => {
        const fn = t.function || t;
        return { name: fn.name, description: fn.description || '', input_schema: fn.parameters || { type: 'object', properties: {} } };
      });
    }
    const headers = { 'anthropic-version': '2023-06-01' };
    if (apiKey) headers['x-api-key'] = apiKey;
    return finish(await httpJson(fetchImpl, ep.url, { headers, body: bodyObj, timeoutSec }));
  }
  if (ep.kind === 'gemini') {
    const msgs = Array.isArray(payload?.messages) ? payload.messages : [];
    let system = '';
    const contents = [];
    for (const m of msgs) {
      if (!isObj(m)) continue;
      const txt = typeof m.content === 'string' ? m.content : textFromContent(m.content);
      if (m.role === 'system' || m.role === 'developer') { system += `${txt}\n`; continue; }
      contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(txt ?? '') }] });
    }
    const bodyObj = {
      contents: contents.length ? contents : [{ role: 'user', parts: [{ text: '' }] }],
      generationConfig: {
        temperature: payload?.temperature !== undefined ? Number(payload.temperature) : 0.7,
        maxOutputTokens: clampInt(payload?.max_tokens ?? payload?.max_completion_tokens ?? 1024, 1, 32000, 1024),
      },
    };
    if (system.trim()) bodyObj.systemInstruction = { parts: [{ text: system.trim() }] };
    const url = apiKey
      ? `${ep.url}${ep.url.includes('?') ? '&' : '?'}key=${encodeURIComponent(apiKey)}`
      : ep.url;
    const headers = apiKey ? { 'x-goog-api-key': apiKey } : {};
    return finish(await httpJson(fetchImpl, url, { headers, body: bodyObj, timeoutSec }));
  }
  if (ep.kind === 'cloudflare') {
    const bodyObj = cleanPayload(payload);
    delete bodyObj.model;
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    return finish(await httpJson(fetchImpl, ep.url, { headers, body: bodyObj, timeoutSec }));
  }
  if (ep.kind === 'cohere') {
    const bodyObj = { ...cleanPayload(payload), model: ep.model };
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    return finish(await httpJson(fetchImpl, ep.url, { headers, body: bodyObj, timeoutSec }));
  }
  if (ep.kind === 'ollama') {
    const bodyObj = {
      model: ep.model,
      messages: cleanPayload(payload).messages || [],
      stream: false,
      options: {
        temperature: payload?.temperature !== undefined ? Number(payload.temperature) : 0.7,
        num_predict: clampInt(payload?.max_tokens ?? 1024, 1, 32000, 1024),
      },
    };
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    return finish(await httpJson(fetchImpl, ep.url, { headers, body: bodyObj, timeoutSec }));
  }
  return finish({ ok: false, code: 0, body: null, raw: '', error: `unsupported_kind:${ep.kind}`, latencyMs: Date.now() - started });
}
function aiPickApiKey(p, pid, skip = [], keyState = null) {
  const st = keyState || {};
  for (const k of aiProviderKeys(p)) {
    if (!k.enabled || skip.includes(k.id)) continue;
    const h = aiKeyHealth(pid, k.id, st);
    if (h.blocked) continue;
    return k;
  }
  return { none: true, key: '' };
}
export async function aiProviderCall(ctx, p, model, payload, net = null) {
  const store = ctx.store;
  const netCfg = net || await aiNetCfg(store);
  const pid = String(p?.id ?? '');
  const keys = aiProviderKeys(p);
  if (keys.length < 2) {
    let p1 = keys.length ? aiApplyKeyAccount(p, keys[0]) : p;
    if (keys.length && String(p1.apiKey ?? '').trim() === '' && String(keys[0].key ?? '') !== '') {
      p1 = { ...p1, apiKey: String(keys[0].key) };
    }
    const r = await aiProviderCallOnce(ctx, p1, model, payload, netCfg);
    const kid = keys.length ? keys[0].id : '';
    if (kid !== '' && pid !== '') {
      if (r.ok) await aiKeyMarkOk(store, pid, kid);
      else {
        const kf = aiKeyFailureKind(r);
        if (kf.kind !== '') await aiKeyMarkFail(store, pid, kid, kf.kind, kf.label, kf.msg);
      }
    }
    if (kid !== '') r.keyId = kid;
    return r;
  }
  const keyState = await aiKeyStateLoad(store).catch(() => ({}));
  const skip = []; let rotated = 0; let last = null;
  const maxTry = Math.min(keys.length, 6);
  for (let attempt = 0; attempt < maxTry; attempt++) {
    const pick = aiPickApiKey(p, pid, skip, keyState);
    if (pick.none || String(pick.key ?? '') === '') break;
    const kid = String(pick.id);
    let pk = { ...p, apiKey: String(pick.key) };
    pk = aiApplyKeyAccount(pk, pick);
    const r = await aiProviderCallOnce(ctx, pk, model, payload, netCfg);
    r.keyId = kid;
    r.keyLabel = String(pick.label ?? '');
    r.keyPreview = aiKeyPreview(String(pick.key));
    if (rotated > 0) r.keyRotated = rotated;
    if (r.ok) { await aiKeyMarkOk(store, pid, kid); return r; }
    if (r.stopped) return r;
    const kf = aiKeyFailureKind(r);
    if (kf.kind === '') return r;
    await aiKeyMarkFail(store, pid, kid, kf.kind, kf.label, kf.msg);
    r.keyFailed = kf.kind; r.keyFailLabel = kf.label;
    skip.push(kid); rotated++; last = r;
  }
  if (last === null) return aiProviderCallOnce(ctx, p, model, payload, netCfg);
  last.keysExhausted = true;
  last.keysTried = skip.length;
  return last;
}
export async function aiSelected(store) {
  const cn = await store.loadConnections().catch(() => ({}));
  const s = isObj(cn.ai_selected) ? cn.ai_selected : {};
  return { provider: String(s.provider ?? ''), model: String(s.model ?? '') };
}
export async function aiSaveSelected(store, provider, model) {
  await store.withLock('connections.json', async () => {
    const cn = await store.loadConnections();
    cn.ai_selected = { provider: String(provider), model: String(model) };
    await store.saveConnections(cn);
  });
}
export async function aiActiveConfig(store, providers = null) {
  const prov = providers || await aiProvidersLoad(store);
  const mk = await aiMasterKey(store, prov).catch(() => '');
  if (mk !== '' && mk.includes('::')) {
    const [mPid, mMid] = mk.split('::');
    const mp = prov[mPid];
    if (isObj(mp) && mp.enabled !== false) {
      const mm = aiFindModelRow(mp, mMid);
      if (mm && (!mm.tested || mm.available)) return { provider: mp, model: mMid };
    }
  }
  const sel = await aiSelected(store);
  const pid = sel.provider;
  if (pid !== '' && prov[pid]) {
    const p = prov[pid];
    if (p.enabled !== false) {
      if (Array.isArray(p.models) && p.models.length) {
        for (const m of p.models) {
          if (String(m.id ?? '') === sel.model && (!m.tested || m.available)) {
            return { provider: p, model: sel.model };
          }
        }
        for (const m of p.models) if (m.available) return { provider: p, model: String(m.id) };
        return { provider: p, model: String(p.models[0].id) };
      }
    }
  }
  const chain = await aiMasterFallbackChain(store, true, prov).catch(() => []);
  if (chain[0]?.provider_obj && String(chain[0].model ?? '') !== '') {
    return { provider: chain[0].provider_obj, model: String(chain[0].model) };
  }
  for (const p of Object.values(prov)) {
    if (p.enabled === false) continue;
    for (const m of p.models || []) if (m.available) return { provider: p, model: String(m.id) };
  }
  for (const p of Object.values(prov)) {
    if (p.enabled === false) continue;
    if (Array.isArray(p.models) && p.models.length) return { provider: p, model: String(p.models[0].id) };
  }
  return { provider: null, model: '' };
}
export async function autoResolveModel(store, modelId) {
  const mid = String(modelId ?? '').trim();
  if (mid === '') return null;
  const providers = await aiProvidersLoad(store);
  // Exact provider::model
  if (mid.includes('::')) {
    const [pid, mm] = mid.split('::');
    const p = providers[pid];
    if (p && aiFindModelRow(p, mm)) return { provider: p, model: mm, via: 'key' };
  }
  // Exact model id in any provider
  for (const p of Object.values(providers)) {
    if (aiFindModelRow(p, mid)) return { provider: p, model: mid, via: 'exact' };
  }
  // Host-needle catalog match fallback (model id contains provider hint)
  const low = mid.toLowerCase();
  for (const p of Object.values(providers)) {
    const host = String(p.url ?? '').toLowerCase();
    const needles = [String(p.id ?? '').toLowerCase(), String(p.vendor ?? '').toLowerCase()].filter(Boolean);
    if (needles.some((n) => low.includes(n)) && host) {
      return { provider: p, model: mid, via: 'host_needle' };
    }
  }
  return null;
}
export function aiFreeFallbackConfig(providers) {
  for (const p of Object.values(providers || {})) {
    if (!isObj(p) || p.enabled === false) continue;
    for (const m of p.models || []) {
      if (m.available && m.free) return { provider: p, model: String(m.id) };
    }
  }
  return null;
}
export async function aiActiveChat(ctx, payload, net = null) {
  const store = ctx.store;
  const cfg = await aiActiveConfig(store);
  if (cfg.provider && cfg.model) {
    const r = await aiProviderCall(ctx, cfg.provider, cfg.model, payload, net);
    r.model = cfg.model;
    r.provider = cfg.provider;
    r.via = r.via || 'active';
    return r;
  }
  const providers = await aiProvidersLoad(store);
  const free = aiFreeFallbackConfig(providers);
  if (free) {
    const r = await aiProviderCall(ctx, free.provider, free.model, payload, net);
    r.model = free.model; r.provider = free.provider; r.via = 'free_fallback';
    return r;
  }
  const chain = await aiMasterFallbackChain(store, true, providers).catch(() => []);
  for (const c of chain) {
    const r = await aiProviderCall(ctx, c.provider_obj, c.model, payload, net);
    if (r.ok) { r.model = c.model; r.provider = c.provider_obj; r.via = 'chain'; return r; }
  }
  return { ok: false, code: 0, body: null, raw: '', text: '', error: 'تنظیماتِ هوش مصنوعی کامل نیست — ارائه‌دهنده و مدل انتخاب کنید', latencyMs: 0 };
}
export function aiMistralCatalog() {
  return structuredClone(AI_MISTRAL_CATALOG);
}
export function aiProviderPresets() {
  return structuredClone(AI_PROVIDER_PRESETS);
}
export function aiRepairProvidersConfig(providers, clearSuspectKeyBlocks = true, keyState = null) {
  const stats = { urls_fixed: 0, vendors_fixed: 0, models_renamed: 0, junk_removed: 0, keys_unblocked: 0, details: [] };
  const presets = aiProviderPresets();
  const cfOrgRules = {
    'gemma-sea-lion': 'aisingapore', 'mistral-small': 'mistralai', 'llama-guard': 'meta',
    'gpt-oss': 'openai', 'deepseek': 'deepseek-ai', 'nemotron': 'nvidia',
    'moondream': 'moondream', 'embeddinggemma': 'google', 'hermes': 'nousresearch',
    'uform': 'unum-cloud', 'plamo': 'pfnet', 'granite': 'ibm-granite',
    'kimi': 'moonshotai', 'gemma': 'google', 'mistral': 'mistral',
    'glm': 'zai-org', 'phi': 'microsoft', 'bge': 'baai', 'llama': 'meta',
    'qwen': 'qwen', 'qwq': 'qwen', 'sqlcoder': 'defog', 'florence': 'microsoft',
    'llava': 'llava-hf', 'openchat': 'openchat', 'starling': 'nexusflow',
    'zephyr': 'huggingface', 'tinyllama': 'tinyllama', 'bart': 'facebook',
  };
  const mistralAliasMap = {
    'mistral-large-3': 'mistral-large-latest',
    'mistral-medium-3-5': 'mistral-medium-latest',
    'mistral-small-4-0': 'mistral-small-latest',
  };
  for (const [pid, p] of Object.entries(providers || {})) {
    if (!isObj(p)) continue;
    const dialect = aiDetectProviderDialect(p);
    const preset = presets[dialect] || presets[pid];
    const canonUrl = String(preset?.url ?? '');
    const oldUrl = String(p.url ?? '');
    const needsUrlFix = (oldUrl === '' && canonUrl !== '')
      || oldUrl.includes('api-inference.huggingface.co')
      || (dialect === 'cohere' && !oldUrl.includes('/compatibility/') && !/\/v[12]\/chat\/?$/i.test(oldUrl))
      || (dialect === 'gemini' && !oldUrl.includes(':generateContent') && !oldUrl.includes('/openai/'))
      || (dialect === 'groq' && !oldUrl.includes('/openai/v1'))
      || (dialect === 'openrouter' && !oldUrl.includes('/api/v1'))
      || (dialect === 'fireworks' && !oldUrl.includes('/inference/v1'))
      || (dialect === 'opencode' && !oldUrl.includes('/zen/v1'));
    if (needsUrlFix && canonUrl !== '' && canonUrl !== oldUrl) {
      p.url = canonUrl;
      stats.urls_fixed++;
      stats.details.push(`${pid}: URL -> ${canonUrl}`);
    }
    const cleanModels = []; const seenM = new Set();
    for (let m of Array.isArray(p.models) ? p.models : []) {
      if (!isObj(m)) continue;
      m = { ...m };
      const origId = String(m.id ?? '').trim();
      if (origId === '') continue;
      const lowOrig = origId.toLowerCase();
      if (lowOrig.includes('frequently-asked-questions') || lowOrig.includes('what-is-cerebras')
        || lowOrig.includes('-deprecated')
        || ['available-models', 'supported-models', 'rate-limits', 'pricing', 'quickstart', 'getting-started', 'api-reference', 'overview'].includes(lowOrig)) {
        stats.junk_removed++;
        continue;
      }
      let newId = aiSanitizeModelId(origId, dialect);
      if (dialect === 'mistral' && mistralAliasMap[newId.toLowerCase()]) {
        newId = mistralAliasMap[newId.toLowerCase()];
        delete m.tested; delete m.available; delete m.error; delete m.testDetails; delete m.billingIssue;
      } else if (dialect === 'cerebras' && newId.toLowerCase() === 'llama-3-1-8b-instant') {
        newId = 'llama3.1-8b';
        delete m.tested; delete m.available; delete m.error; delete m.testDetails; delete m.billingIssue;
      }
      if (dialect === 'cloudflare' && /^@cf\//i.test(newId)) {
        const afterCf = newId.slice(4);
        if (afterCf !== '' && !afterCf.includes('/')) {
          for (const [kw, org] of Object.entries(cfOrgRules)) {
            if (afterCf.toLowerCase().startsWith(kw)) { newId = `@cf/${org}/${afterCf}`; break; }
          }
        }
      }
      if (String(m.billingIssue ?? '') === 'credit') {
        const mErrLow = `${String(m.error ?? '')} ${String(m.testDetails?.raw_error ?? '')}`.toLowerCase();
        if (mErrLow.includes('retry in ') || mErrLow.includes('too many ')) {
          delete m.billingIssue;
          m.rateLimited = true; m.tested = false;
        }
      }
      if (newId !== origId && newId !== '') {
        m.id = newId;
        stats.models_renamed++;
      }
      const mKey = String(m.id).toLowerCase();
      if (seenM.has(mKey)) continue;
      seenM.add(mKey);
      cleanModels.push(m);
    }
    if (dialect === 'mistral' && !seenM.has('ministral-8b-latest')) {
      cleanModels.unshift({ id: 'ministral-8b-latest', name: 'ministral-8b-latest', free: true });
      seenM.add('ministral-8b-latest');
    }
    p.models = cleanModels;
  }
  if (clearSuspectKeyBlocks && isObj(keyState)) {
    for (const [k, v] of Object.entries(keyState)) {
      if (!isObj(v)) continue;
      const vk = String(v.kind ?? '');
      const vMsgLow = `${String(v.label ?? '')} ${String(v.msg ?? '')}`.toLowerCase();
      const isFalseBilling = vk === 'billing' && (
        vMsgLow.includes('subscription tier')
        || vMsgLow.includes('tier_not_allowed')
        || String(v.label ?? '').includes('سطحِ اشتراک')
        || String(v.label ?? '').includes('پلن رایگان')
        || String(v.label ?? '').includes('مدل Labs')
        || vMsgLow.includes('retry in ')
        || vMsgLow.includes('too many ')
        || k.startsWith('openrouter|')
      );
      if (vk === 'auth' || vk === 'rate' || isFalseBilling) {
        v.kind = ''; v.label = ''; v.msg = ''; v.fails = 0;
        stats.keys_unblocked++;
      }
    }
  }
  return stats;
}

// ------------------------------------------------------------ category helpers

export function bslCatLeaves(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return list;
  const parentIds = new Set(list.map((c) => int(c.parent_id)).filter((x) => x > 0));
  const leaves = list.filter((c) => !parentIds.has(int(c.id)) || int(c.level) >= 2);
  return leaves.length ? leaves : list.filter((c) => int(c.level) >= 2 || int(c.parent_id) > 0);
}
export function catNormWords(title) {
  const t = persianToEnglish(String(title ?? '')).toLowerCase();
  return t.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
}
export function autoMatchBslCategory(title, cats) {
  const leaves = bslCatLeaves(cats);
  const pool = leaves.length ? leaves : (cats || []);
  const words = catNormWords(title);
  if (!words.length || !pool.length) return 0;
  let bestId = 0; let bestScore = 0;
  for (const c of pool) {
    const name = persianToEnglish(String(c.title ?? c.name ?? '')).toLowerCase();
    let score = 0;
    for (const w of words) if (name.includes(w)) score++;
    // head-noun boost: first word match weighs more
    if (words[0] && name.includes(words[0])) score += 1.5;
    if (score > bestScore) { bestScore = score; bestId = int(c.id); }
  }
  return bestId;
}
export function findLeafCategory(id, cats) {
  const want = int(id);
  if (want <= 0) return 0;
  const list = Array.isArray(cats) ? cats : [];
  const byId = new Map(list.map((c) => [int(c.id), c]));
  if (!byId.has(want)) return 0;
  const leaves = new Set(bslCatLeaves(list).map((c) => int(c.id)));
  if (leaves.has(want)) return want;
  // walk to first leaf descendant (breadth-first by level)
  const children = new Map();
  for (const c of list) {
    const pid = int(c.parent_id);
    if (!children.has(pid)) children.set(pid, []);
    children.get(pid).push(c);
  }
  const queue = [want];
  while (queue.length) {
    const cur = queue.shift();
    const kids = children.get(cur) || [];
    if (!kids.length) return cur;
    for (const k of kids) queue.push(int(k.id));
  }
  return want;
}
export function aiCatRank(title, pool) {
  const words = catNormWords(title);
  const scored = pool.map((c) => {
    const name = persianToEnglish(String(c.title ?? c.name ?? '')).toLowerCase();
    let s = 0;
    for (const w of words) if (name.includes(w)) s += w === words[0] ? 3 : 1;
    return { c, s };
  });
  scored.sort((a, b) => b.s - a.s || int(a.c.id) - int(b.c.id));
  return scored.map((x) => x.c);
}
export function aiCatListBuild(leafCats, exclude = [], maxLen = 24000, title = '') {
  const ex = new Set((exclude || []).map((e) => int(isObj(e) ? e.id : e)).filter((x) => x > 0));
  let pool = (leafCats || []).filter((c) => int(c.id) > 0 && !ex.has(int(c.id)));
  if (title !== '' && pool.length > 1) pool = aiCatRank(title, pool);
  let out = ''; let len = 0;
  for (const c of pool) {
    const line = `${int(c.id)}: ${String(c.title ?? c.name ?? '')}\n`;
    const ll = [...line].length;
    if (len + ll > maxLen) break;
    out += line; len += ll;
  }
  return out;
}
export function aiPickCategoryId(text) {
  const t = String(text ?? '');
  const m = /#?\s*(\d{1,7})\s*\)?\s*$/.exec(t.trim())
    || /\((\d{1,7})\)\s*$/.exec(t.trim())
    || /\b(\d{2,7})\b/.exec(t);
  return m ? int(m[1]) : 0;
}
export function catPromptFloor() {
  return '\n\n[HARD RULES — always apply]\n' +
    '- Return ONLY the numeric category ID. No text, no explanation, no name.\n' +
    '- Use ONLY IDs that literally appear in the category list above. Never invent an ID.';
}
export function catPromptExpand(text, title, cats, profileHint) {
  return String(text ?? '')
    .replaceAll('{{title}}', String(title ?? ''))
    .replaceAll('{{cats}}', String(cats ?? ''))
    .replaceAll('{{profile}}', String(profileHint ?? ''));
}
export function aiCatPayload(title, catList, tried = [], profileHint = '', cpOverride = null, cpLoaded = null) {
  let prompt = 'You are a product categorization assistant for a Persian (Farsi) e-commerce platform (BaSalam).\n'
    + `Given this product title: "${title}"\n\n`
    + `${profileHint}`
    + 'How to decide:\n'
    + '1. First identify WHAT THE PRODUCT ACTUALLY IS. In Persian titles the head noun '
    + '(the product type) comes FIRST and everything after it is an attribute: material, '
    + 'colour, size, pattern, brand, target user, packaging. Example: in "کیف چرم زنانه" '
    + 'the product is a bag (کیف), not leather (چرم).\n'
    + '2. Ignore marketing words when choosing: ارسال رایگان, تخفیف, ویژه, اصل, درجه یک, '
    + 'کد, مدل, سایز, بسته, ست, عمده.\n'
    + '3. Pick the MOST SPECIFIC category that is still certainly correct. Prefer a precise '
    + 'sub-category over a broad one, but never guess a specific category if you are unsure — '
    + 'in that case choose the closest safe parent.\n'
    + '4. The category must match the product ITSELF, not what it is made of, not who it is '
    + 'for, and not what it can be used with.\n'
    + '5. Use ONLY IDs that literally appear in the list below. Never invent an ID.\n\n'
    + `Category list (id: name), most relevant first:\n${catList}\n\n`;
  if (tried && tried.length) {
    const lbl = [];
    for (const t of tried.slice(0, 12)) {
      const tid = int(isObj(t) ? t.id : t);
      if (tid <= 0) continue;
      const tnm = isObj(t) ? String(t.name ?? '').trim() : '';
      lbl.push(tnm !== '' ? `${tid} (${tnm})` : String(tid));
    }
    if (lbl.length) {
      prompt += 'IMPORTANT: these category IDs were already tried for this exact product and were REJECTED. '
        + `Do NOT return any of them: ${lbl.join(', ')}\n`
        + 'Choose a genuinely different category.\n\n';
    }
  }
  prompt += 'Return ONLY the category ID number. Do not return any text, explanation, or name. Just the numeric ID.';
  let cp;
  if (isObj(cpOverride)) {
    cp = {
      mode: ['append', 'replace', 'off'].includes(String(cpOverride.mode ?? 'append')) ? String(cpOverride.mode ?? 'append') : 'append',
      text: String(cpOverride.text ?? ''),
    };
  } else {
    cp = cpLoaded || { mode: 'append', text: '' };
  }
  const cpTxt = String(cp.text ?? '').trim();
  if (cpTxt !== '' && cp.mode !== 'off') {
    const expanded = catPromptExpand(cpTxt, title, catList, profileHint);
    if (cp.mode === 'replace') prompt = expanded + catPromptFloor();
    else prompt += `\n\n[Seller's own rules — these take priority over the general guidance above, except the hard technical rules]\n${expanded}`;
  }
  return {
    messages: [
      { role: 'system', content: 'You are a product categorization assistant. Return ONLY the numeric category ID.' },
      { role: 'user', content: prompt },
    ],
    temperature: 0.1,
    max_tokens: 20,
  };
}
export function aiCatParse(r, title, cats, model, lat, exclude = []) {
  const rawCat = sliceChars(String(r?.raw ?? ''), 0, 4000);
  if (int(r?.code) !== 200) {
    let err = aiHttpErrorMessage(r);
    if (err === '') err = `HTTP ${int(r?.code)}`;
    if (r?.cf_error) err = String(r.cf_error);
    return {
      ok: false, category_id: 0, category_name: '', ai_text: '',
      error: sliceChars(String(err), 0, 160), latency: lat, model,
      raw: rawCat, status: int(r?.code), via: String(r?.via ?? ''),
    };
  }
  const text = aiExtractAnswer(r?.body ?? {});
  let id = findLeafCategory(aiPickCategoryId(text), cats);
  let valid = false; let name = '';
  const list = Array.isArray(cats) ? cats : [];
  for (const c of list) {
    if (int(c.id) === id) { valid = true; name = String(c.title ?? c.name ?? ''); break; }
  }
  if (!valid && id > 0) {
    id = autoMatchBslCategory(title, list);
    if (id > 0) {
      valid = true;
      for (const c of list) if (int(c.id) === id) { name = String(c.title ?? c.name ?? ''); break; }
    }
  }
  let repeat = false;
  if (valid && exclude && (exclude || []).map((x) => int(isObj(x) ? x.id : x)).includes(id)) {
    repeat = true; valid = false;
  }
  return {
    ok: valid, category_id: id, category_name: name, ai_text: text,
    error: repeat ? 'دستهٔ تکراری (قبلاً امتحان شده)' : '',
    repeat, latency: lat, model, raw: rawCat,
    status: int(r?.code), via: String(r?.via ?? ''),
  };
}
export async function catPromptLoad(store) {
  const d = await store.readJsonRaw(CATPROMPT_FILE).catch(() => null);
  const row = isObj(d) ? d : {};
  const mode = ['append', 'replace', 'off'].includes(String(row.mode ?? '')) ? String(row.mode) : 'append';
  return { mode, text: String(row.text ?? ''), updated: int(row.updated) };
}
export async function catPromptSave(store, row) {
  const mode = ['append', 'replace', 'off'].includes(String(row?.mode ?? '')) ? String(row.mode) : 'append';
  const data = { mode, text: String(row?.text ?? ''), updated: nowSec() };
  try {
    await store.withLock(CATPROMPT_FILE, async () => { await store.writeJson(CATPROMPT_FILE, data); });
    return true;
  } catch { return false; }
}
export function catFirstWord(title) {
  const words = String(title ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return words.length ? words[0] : '';
}
export function catLearnWordCount(title) {
  // PHP catLearnWordCount: number of words registered (1..5 cap handling in record).
  const words = String(title ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return Math.min(CATLEARN_MAX_WORDS, Math.max(1, words.length));
}
export async function catLearnLoad(store) {
  const d = await store.readJsonRaw(CATLEARN_FILE).catch(() => null);
  return isObj(d) ? d : {};
}
export async function catLearnRecord(store, title, catId, catName = '') {
  const cid = int(catId);
  if (cid <= 0) return null;
  const words = String(title ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return null;
  return store.withLock(CATLEARN_FILE, async () => {
    const learn = await catLearnLoad(store);
    const maxN = catLearnWordCount(title);
    for (let n = 1; n <= maxN; n++) {
      const key = words.slice(0, n).join(' ');
      if (!isObj(learn[key])) learn[key] = { cats: {}, total: 0 };
      const row = learn[key].cats[String(cid)] || { n: 0, name: catName || '', at: 0 };
      row.n = int(row.n) + 1;
      if (catName) row.name = catName;
      row.at = nowSec();
      learn[key].cats[String(cid)] = row;
      learn[key].total = int(learn[key].total) + 1;
    }
    const keys = Object.keys(learn);
    if (keys.length > 1000) {
      // keep most recent 1000 by last update (approx: last inserted + touched order)
      const sorted = keys.sort((a, b) => {
        const ma = Math.max(0, ...Object.values(learn[a]?.cats || {}).map((r) => int(r?.at)));
        const mb = Math.max(0, ...Object.values(learn[b]?.cats || {}).map((r) => int(r?.at)));
        return mb - ma;
      });
      for (const k of sorted.slice(1000)) delete learn[k];
    }
    await store.writeJson(CATLEARN_FILE, learn);
    return learn;
  }).catch(() => null);
}
export function catLearnLookup(learn, title) {
  if (!isObj(learn)) return 0;
  const words = String(title ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  for (let n = Math.min(CATLEARN_MAX_WORDS, words.length); n >= 1; n--) {
    const key = words.slice(0, n).join(' ');
    const entry = learn[key];
    if (!isObj(entry?.cats)) continue;
    let bestId = 0; let bestN = -1; let bestAt = -1;
    for (const [cid, row] of Object.entries(entry.cats)) {
      const nn = int(row?.n); const at = int(row?.at);
      if (nn > bestN || (nn === bestN && at > bestAt)) { bestN = nn; bestAt = at; bestId = int(cid); }
    }
    if (bestId > 0) return bestId;
  }
  return 0;
}
export async function catTriedLoad(store) {
  const d = await store.readJsonRaw(CAT_TRIED_FILE).catch(() => null);
  return isObj(d) ? d : {};
}
export function catTriedKey(pid) { return String(pid ?? ''); }
export async function catTriedRecord(store, pid, catId, catName = '', by = '') {
  const key = catTriedKey(pid);
  const cid = int(catId);
  if (key === '' || cid <= 0) return null;
  return store.withLock(CAT_TRIED_FILE, async () => {
    const all = await catTriedLoad(store);
    if (!isObj(all[key])) all[key] = { t: 0, cur: 0, tried: {} };
    if (!isObj(all[key].tried)) all[key].tried = {};
    const pk = String(cid);
    const prev = all[key].tried[pk] || { name: '', n: 0, at: 0, by: '' };
    prev.name = catName || prev.name || '';
    prev.n = int(prev.n) + 1;
    prev.at = nowSec();
    prev.by = by || prev.by || '';
    all[key].tried[pk] = prev;
    all[key].t = nowSec();
    all[key].cur = cid;
    await store.writeJson(CAT_TRIED_FILE, all);
    return all;
  }).catch(() => null);
}
export function catTriedIds(row) {
  if (!isObj(row?.tried)) return [];
  return Object.keys(row.tried).map((k) => int(k)).filter((x) => x > 0);
}
export async function bslAiCatPendingLoad(store, vendorId = null, onlyPending = true) {
  const d = await store.readJsonRaw(BSL_AI_CAT_QUEUE_FILE).catch(() => null);
  const items = isObj(d?.items) ? d.items : {};
  const out = [];
  for (const [qid, it] of Object.entries(items)) {
    if (!isObj(it)) continue;
    if (onlyPending && String(it.status ?? 'pending') !== 'pending') continue;
    if (vendorId !== null && int(vendorId) > 0 && int(it.vendor_id) !== int(vendorId)) continue;
    out.push({ ...it, queue_id: String(it.queue_id ?? qid) });
  }
  return out;
}
export async function bslAiCatPendingMutate(store, fn) {
  return store.withLock(BSL_AI_CAT_QUEUE_FILE, async () => {
    let cur = await store.readJsonRaw(BSL_AI_CAT_QUEUE_FILE).catch(() => null);
    if (!isObj(cur)) cur = { version: '10.790.0', updated_at: nowSec(), items: {} };
    if (!isObj(cur.items)) cur.items = {};
    const ret = await fn(cur);
    cur.version = '10.790.0';
    cur.updated_at = nowSec();
    const keys = Object.keys(cur.items);
    if (keys.length > 5000) {
      const keep = {};
      for (const k of keys.slice(-5000)) keep[k] = cur.items[k];
      cur.items = keep;
    }
    await store.writeJson(BSL_AI_CAT_QUEUE_FILE, cur);
    return ret;
  });
}
export function extractAiCategoryFromTextEx(text, cats) {
  const t = String(text ?? '');
  if (!t || t.length <= 5) return 0;
  const id = findLeafCategory(aiPickCategoryId(t), cats);
  if (!id) return 0;
  const list = Array.isArray(cats) ? cats : [];
  return list.some((c) => int(c.id) === id) ? id : 0;
}

// ------------------------------------------------------------ content generation helpers

export function aiSanitizeDescriptionHtml(html) {
  let t = String(html ?? '');
  // multi-decode entities (up to 3 rounds)
  for (let i = 0; i < 3; i++) {
    const dec = t
      .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"').replace(/&apos;|&#0?39;/gi, "'").replace(/&amp;/gi, '&')
      .replace(/&#(\d+);/g, (m, n) => { try { return String.fromCharCode(Math.min(0x10FFFF, int(n))); } catch { return m; } })
      .replace(/&#x([0-9a-f]+);/gi, (m, n) => { try { return String.fromCharCode(parseInt(n, 16)); } catch { return m; } });
    if (dec === t) break;
    t = dec;
  }
  const hasTags = /<(p|br|ul|ol|li|strong|b|em|i|h[1-6]|span|div|a)\b/i.test(t);
  if (!hasTags) {
    const plain = t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (plain === '') return '';
    const paras = plain.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
    if (paras.length <= 1) return `<p>${plain}</p>`;
    return paras.map((s) => `<p>${s}</p>`).join('');
  }
  // strip dangerous tags entirely
  t = t.replace(/<(script|style|iframe|object|embed|form|input|button|link|meta)[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  t = t.replace(/<(script|style|iframe|object|embed|form|input|button|link|meta)[^>]*\/?>/gi, ' ');
  // strip disallowed tags but keep inner text
  const allowed = new Set(['p', 'br', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'div', 'a']);
  t = t.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g, (m, tag) => {
    const low = tag.toLowerCase();
    if (allowed.has(low)) {
      if (/^<\//i.test(m)) return `</${low}>`;
      if (low === 'a') {
        const hrefm = /href\s*=\s*["']([^"']+)["']/i.exec(m);
        const href = hrefm ? hrefm[1].trim() : '';
        return /^https?:\/\//i.test(href) ? `<a href="${href}">` : '<a>';
      }
      return `<${low}>`;
    }
    return ' ';
  });
  // strip on* / style / class attrs from remaining tags
  t = t.replace(/<([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^>]*)?)>/g, (m, tag, attrs) => {
    if (tag.toLowerCase() === 'a') return m;
    return `<${tag}>`;
  });
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}
export function aiVariationValueIsShort(v) {
  const s = String(v ?? '').trim();
  if (s === '') return false;
  const chars = [...s].length;
  const words = s.split(/\s+/).filter(Boolean);
  if (chars > 28 || words.length > 4) return false;
  if (chars > 12 && /[.!؟?؛،]\s*$/.test(s)) return false;
  if (chars > 16 && /تخفیف|فروش ویژه|ارسال رایگان|اصل|اورجینال|ضمانت|ارزان|حراج|پیشنهاد شگفت/.test(s)) return false;
  return true;
}
function variationScalarText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.startsWith('{') || t.startsWith('[')) {
      try {
        const j = JSON.parse(t);
        if (Array.isArray(j)) return j.map((x) => variationScalarText(x)).filter(Boolean).join(' ');
        if (isObj(j)) return variationScalarText(j.value ?? j.name ?? j.title ?? '');
      } catch { /* fall through */ }
    }
    return t;
  }
  if (isObj(v)) return variationScalarText(v.value ?? v.name ?? v.title ?? v.label ?? '');
  if (Array.isArray(v)) return v.map((x) => variationScalarText(x)).filter(Boolean).join(' ');
  return String(v);
}
export function aiNormalizeVariations(raw) {
  const groups = [];
  const addGroup = (name, values) => {
    const gname = String(name ?? '').trim();
    const cleanName = (gname === '' || [...gname].length > 24 || gname.split(/\s+/).filter(Boolean).length > 4)
      ? 'ویژگی' : gname;
    const vals = [];
    const seen = new Set();
    for (const v of values || []) {
      const s = variationScalarText(v).trim();
      if (s === '' || seen.has(s)) continue;
      seen.add(s);
      vals.push(s);
      if (vals.length >= 24) break;
    }
    if (vals.length) groups.push({ name: cleanName, values: vals });
  };
  const parseValues = (v) => {
    if (Array.isArray(v)) return v;
    if (isObj(v)) return Object.values(v);
    if (typeof v === 'string') {
      const t = v.trim();
      if (t.startsWith('[')) {
        try { const j = JSON.parse(t); if (Array.isArray(j)) return j; } catch { /* fall through */ }
      }
      return t.split(/[,،|/\]]+/).map((x) => x.trim()).filter(Boolean);
    }
    return [];
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') { addGroup('ویژگی', parseValues(item)); continue; }
      if (!isObj(item)) continue;
      const name = item.name ?? item.title ?? item.label ?? '';
      const values = item.values ?? item.options ?? item.value ?? item.items ?? [];
      addGroup(name, parseValues(values));
    }
  } else if (isObj(raw)) {
    for (const [k, v] of Object.entries(raw)) addGroup(k, parseValues(v));
  } else if (typeof raw === 'string' && raw.trim() !== '') {
    addGroup('ویژگی', parseValues(raw));
  }
  // flatten cap 80 values total across groups
  let total = 0;
  for (const g of groups) {
    if (total >= 80) { g.values = []; continue; }
    if (total + g.values.length > 80) g.values = g.values.slice(0, 80 - total);
    total += g.values.length;
  }
  return groups.filter((g) => g.values.length);
}
export function aiApplyVariationsToProduct(product, variations) {
  if (!isObj(product)) return false;
  const current = product.variations ?? product.variation_attributes ?? null;
  const hasCurrent = (Array.isArray(current) && current.length > 0)
    || (typeof current === 'string' && current.trim() !== '');
  if (hasCurrent) return false;
  const groups = aiNormalizeVariations(variations);
  if (!groups.length) return false;
  const text = groups.map((g) => `${g.name}: ${g.values.join('، ')}`).join('\n');
  if ([...text].length > 160) return false;
  for (const g of groups) {
    for (const v of g.values) if (!aiVariationValueIsShort(v)) return false;
  }
  product.variations = groups;
  product.variations_text = text;
  product.ai_variations_at = nowSec();
  return true;
}
export function s4ProductVariationsText(p) {
  if (!isObj(p)) return '';
  if (Array.isArray(p.variation_attributes) && p.variation_attributes.length) {
    return p.variation_attributes.map((a) => variationScalarText(a)).filter(Boolean).join(' ');
  }
  const raw = p.variations ?? p.variations_text ?? '';
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (t.startsWith('{') || t.startsWith('[')) {
      try {
        const j = JSON.parse(t);
        if (isObj(j)) return Object.values(j).map((v) => variationScalarText(v)).filter(Boolean).join(' ');
        if (Array.isArray(j)) return j.map((x) => variationScalarText(x)).filter(Boolean).join(' ');
      } catch { return t; }
    }
    return t;
  }
  if (Array.isArray(raw)) return raw.map((x) => variationScalarText(x)).filter(Boolean).join(' ');
  if (isObj(raw)) return Object.values(raw).map((v) => variationScalarText(v)).filter(Boolean).join(' ');
  return '';
}
export function aiProductHasVariations(p) {
  return s4ProductVariationsText(p).trim() !== '';
}
export function aiProductNeedsContent(p, hn = null) {
  const now = hn ?? nowSec();
  const desc = String(p?.long_desc ?? p?.description ?? p?.short_desc ?? '').replace(/<[^>]*>/g, ' ');
  const descLen = [...desc.replace(/\s+/g, ' ').trim()].length;
  const catId = int(p?.category_id ?? p?.bsl_category_id ?? p?.categoryId, 0);
  const hasVar = aiProductHasVariations(p);
  if (descLen >= 40 && catId > 0 && hasVar) return false;
  // 24h fail backoff per aspect
  const failCatAt = int(p?.ai_cat_fail_at);
  const failVarAt = int(p?.ai_var_fail_at);
  const needCat = catId <= 0 && !(failCatAt > 0 && now - failCatAt < 86400);
  const needVar = !hasVar && !(failVarAt > 0 && now - failVarAt < 86400);
  const needDesc = descLen < 40;
  return needDesc || needCat || needVar;
}
export function aiParseContentJson(text) {
  const t = String(text ?? '');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const j = JSON.parse(t.slice(start, end + 1));
    return isObj(j) ? j : null;
  } catch { return null; }
}
export function aiContentAutoCfg(cn) {
  const a = isObj(cn?.ai_content_auto) ? cn.ai_content_auto : {};
  const bool = (v, d) => (v === undefined || v === null ? d : !!v && v !== '0' && v !== 'false');
  return {
    enabled: bool(a.enabled, true),
    web_search: bool(a.web_search, true),
    only_missing: bool(a.only_missing, true),
    bsl_cats: bool(a.bsl_cats, true),
    per_run: clampInt(a.per_run ?? 8, 1, 40, 8),
  };
}
export function aiGenerateFallbackContent(title, categoryName = '') {
  const t = String(title ?? '');
  const low = t.toLowerCase();
  let category = categoryName || 'سایر';
  let shortDesc = '';
  let descHtml = '';
  const domain = (re, cat) => {
    if (re.test(t) || re.test(low)) category = catName || cat;
  };
  domain(/گوشی|موبایل|آیفون|سامسونگ|شیائومی|ردمی|پوکو/, 'گوشی موبایل');
  domain(/هدفون|هندزفری|ایرپاد|هدست/, 'هدفون و هندزفری');
  domain(/ساعت هوشمند|اسمارت واچ|اپل واچ/, 'ساعت هوشمند');
  domain(/اسپیکر|بلندگو|ساب ووفر/, 'اسپیکر و بلندگو');
  domain(/قابلمه|تابه|آشپزخانه|ظرف/, 'لوازم آشپزخانه');
  const colorMatch = /(مشکی|سفید|قرمز|آبی|سبز|زرد|صورتی|بنفش|نقره‌ای|طلایی|قهوه‌ای|طوسی|کرم|نسکافه‌ای)/.exec(t);
  const gbMatch = /(\d{2,4})\s*(گیگ|GB|گیگابایت)/i.exec(t);
  const bits = [];
  if (colorMatch) bits.push(`رنگ ${colorMatch[1]}`);
  if (gbMatch) bits.push(`حافظه ${gbMatch[1]} ${gbMatch[2]}`);
  shortDesc = `${t.trim()}${bits.length ? ` — ${bits.join('، ')}` : ''} با کیفیت مطلوب و ارسال سریع.`;
  descHtml = `<p>${t.trim()} — محصولی کاربردی با مشخصات درج‌شده در عنوان${bits.length ? ` (${bits.join('، ')})` : ''}. برای اطلاعات دقیق‌تر و مشاهده عکس‌ها به گالری محصول مراجعه کنید.</p>`;
  return {
    category,
    short_description: sliceChars(shortDesc, 0, 250),
    description_html: descHtml,
    variations: bits.length ? [{ name: 'مشخصات', values: bits }] : [],
  };
}

// ------------------------------------------------------------ dedup helpers

export function dedupDefaultCfg() {
  return {
    keep: 'newest', tie: 'newest',
    prefer_active: true, strip_code: true, strip_hash: true,
    ci: true, norm_digits: true, norm_arabic: true, skip_multi: true,
    all_vendors: true,
    strip_paren: false, strip_dash: false,
    strip_custom: '', min_len: 3,
  };
}
function dedupBool(v, d) {
  if (v === undefined || v === null) return d;
  return !!v && v !== '0' && v !== 'false' && v !== false;
}
export function dedupCfg(cn) {
  const base = dedupDefaultCfg();
  const saved = isObj(cn?.dedup) ? cn.dedup : {};
  const out = { ...base };
  for (const k of Object.keys(base)) {
    if (Object.prototype.hasOwnProperty.call(saved, k)) out[k] = saved[k];
  }
  if (!['newest', 'oldest', 'cheapest', 'expensive', 'most_stock', 'best_status'].includes(out.keep)) out.keep = 'newest';
  if (!['newest', 'oldest', 'cheapest', 'expensive', 'most_stock', 'best_status'].includes(out.tie)) out.tie = 'newest';
  for (const k of ['prefer_active', 'strip_code', 'strip_hash', 'ci', 'norm_digits', 'norm_arabic', 'skip_multi', 'all_vendors', 'strip_paren', 'strip_dash']) {
    out[k] = dedupBool(out[k], base[k]);
  }
  out.min_len = clampInt(out.min_len, 1, 50, 3);
  out.strip_custom = String(out.strip_custom ?? '');
  return out;
}
export function dedupPatterns(cfg) {
  const pats = [];
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (cfg.strip_code) {
    pats.push(/\s*[\(\[]\s*کد\s*[:：]?\s*[0-9۰-۹٠-٩]+\s*[\)\]]\s*$/u);
    pats.push(/\s*کد\s*[:：]?\s*[0-9۰-۹٠-٩]+\s*$/u);
  }
  if (cfg.strip_hash) {
    pats.push(/\s*#\s*[0-9۰-۹٠-٩]+\s*$/u);
  }
  if (cfg.strip_paren) {
    pats.push(/\s*\(\s*[0-9۰-۹٠-٩]+\s*\)\s*$/u);
  }
  if (cfg.strip_dash) {
    pats.push(/\s*[-–—]\s*[0-9۰-۹٠-٩]+\s*$/u);
  }
  const custom = String(cfg.strip_custom ?? '');
  for (const line of custom.split(/[\r\n]+/)) {
    const raw = line.trim();
    if (raw === '') continue;
    if (raw.startsWith('/') && raw.endsWith('/') && raw.length > 2) {
      try { pats.push(new RegExp(raw.slice(1, -1), 'u')); } catch { /* skip invalid */ }
      continue;
    }
    // plain pattern: x/X/* => digits, spaces => \s*
    let src = '';
    for (const ch of raw) {
      if (ch === 'x' || ch === 'X' || ch === '*') src += '[0-9۰-۹٠-٩]+';
      else if (/\s/.test(ch)) src += '\\s*';
      else src += esc(ch);
    }
    try { pats.push(new RegExp(`${src}$`, 'u')); } catch { /* skip */ }
  }
  return pats;
}
const ARABIC_MAP = {
  'ي': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ؤ': 'و', 'ٱ': 'ا',
};
export function dedupNormalize(title, cfg, patterns) {
  let t = String(title ?? '');
  if (cfg.norm_arabic) {
    t = t.replace(/[يكةۀأإآؤٱ]/g, (c) => ARABIC_MAP[c] || c);
  }
  if (cfg.norm_digits) {
    t = persianToEnglish(t);
  }
  if (cfg.ci) t = t.toLowerCase();
  t = t.replace(/\s+/g, ' ').trim();
  const pats = patterns || dedupPatterns(cfg);
  for (let round = 0; round < 4; round++) {
    let changed = false;
    for (const re of pats) {
      const next = t.replace(re, '').trim();
      if (next !== t) { t = next; changed = true; }
    }
    t = t.replace(/\s+/g, ' ').trim();
    if (!changed) break;
  }
  return t;
}
export function dedupStatusRank(status, target = '') {
  if (target === 'woo' || typeof status === 'string') {
    const s = String(status ?? '').toLowerCase();
    if (s === 'publish') return 100;
    if (s === 'pending') return 70;
    if (s === 'draft') return 40;
    if (s === 'private') return 25;
    if (s === 'trash') return 5;
  }
  const n = int(status);
  if (n === 2976) return 100;
  if (n === 3568) return 70;
  if (n === 3567) return 40;
  if (n === 3790) return 25;
  if (n === 4184) return 5;
  return 0;
}
export function dedupIsActive(status, target = '') {
  return dedupStatusRank(status, target) >= 100;
}
export function dedupTs(row) {
  if (typeof row?.ts === 'number' && row.ts > 0) return row.ts;
  const d = row?.date_created || row?.dateCreated || '';
  if (d) {
    const t = Math.floor(new Date(String(d)).getTime() / 1000);
    if (Number.isFinite(t) && t > 0) return t;
  }
  return int(row?.id);
}
function dedupCmpBy(a, b, by) {
  if (by === 'oldest') return dedupTs(a) - dedupTs(b);
  if (by === 'cheapest') {
    const pa = int(a.price); const pb = int(b.price);
    if (pa <= 0 && pb <= 0) return 0;
    if (pa <= 0) return 1; // unknown price loses
    if (pb <= 0) return -1;
    return pa - pb;
  }
  if (by === 'expensive') return int(b.price) - int(a.price);
  if (by === 'most_stock') return int(b.stock) - int(a.stock);
  if (by === 'best_status') {
    const ra = dedupStatusRank(a.status ?? a.wstatus, a._target);
    const rb = dedupStatusRank(b.status ?? b.wstatus, b._target);
    if (ra !== rb) return rb - ra;
    return dedupTs(b) - dedupTs(a);
  }
  return dedupTs(b) - dedupTs(a); // newest
}
export function dedupPickKeeper(rows, cfg) {
  if (!rows.length) return null;
  let pool = rows;
  if (cfg.prefer_active) {
    const active = rows.filter((r) => dedupIsActive(r.status ?? r.wstatus ?? r._activeStatus, r._target));
    if (active.length) pool = active;
  }
  let best = pool[0];
  for (let i = 1; i < pool.length; i++) {
    const cand = pool[i];
    const c = dedupCmpBy(cand, best, cfg.keep);
    if (c < 0) best = cand;
    else if (c === 0) {
      const c2 = dedupCmpBy(cand, best, cfg.tie);
      if (c2 < 0) best = cand;
      else if (c2 === 0 && int(cand.id) < int(best.id)) best = cand;
    }
  }
  return best;
}
export function dedupGroup(title, vid, cfg, patterns) {
  const norm = dedupNormalize(title, cfg, patterns);
  if ([...norm].length < int(cfg.min_len, 3)) return '';
  if (cfg.skip_multi && int(vid) > 0 && cfg.all_vendors) return `${norm}\u0000${int(vid)}`;
  return norm;
}
export function dedupKeepLabel(keep) {
  const map = {
    newest: 'جدیدترین', oldest: 'قدیمی‌ترین', cheapest: 'ارزان‌ترین',
    expensive: 'گران‌ترین', most_stock: 'بیشترین موجودی', best_status: 'بهترین وضعیت',
  };
  return map[keep] || keep;
}
export function normalizeTitle(t) {
  let s = String(t ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  s = s.replace(/[\s]*[\(\[]\s*کد\s*[:：]?\s*[0-9۰-۹٠-٩]+\s*[\)\]]\s*$/u, '').trim();
  s = s.replace(/[\s]*کد\s*[:：]?\s*[0-9۰-۹٠-٩]+\s*$/u, '').trim();
  return s.replace(/\s+/g, ' ').trim();
}

// ------------------------------------------------------------ tasks registry helpers

export const TASKS_STALE_SEC = 300;
export function tasksRegistry() {
  return [
    { key: 'manual_sync', title: 'همگام‌سازیِ دستی', icon: '🔄', file: 'manual_sync_progress.json', stop: 'manual_sync_stop', tab: 'شروع', pane: 'start', el: 'manualSyncBox', resume: 'manual_sync=1',
      stat: (p) => [['پروفایل', int(p.profiles_done)]] },
    { key: 'bsl_send', title: 'ارسال به باسلام', icon: '🚀', file: 'bsl_progress.json', stop: 'bsl_stop', tab: 'ارسال', pane: 'send', el: 'bslQueueSection', resume: 'action=bsl_backend',
      stat: (p) => [['ارسال', int(p.sent)], ['به‌روز', int(p.updated)], ['رد', int(p.skipped)], ['ناموفق', int(p.failed)]] },
    { key: 'woo_send', title: 'ارسال به ووکامرس', icon: '🛍', file: 'woo_progress.json', stop: 'woo_stop', tab: 'ارسال', pane: 'send', el: 'wooQueueSection', resume: 'action=woo_backend',
      stat: (p) => [['ارسال', int(p.sent)], ['به‌روز', int(p.updated)], ['رد', int(p.skipped)], ['ناموفق', int(p.failed)]] },
    { key: 'extract', title: 'استخراج محصولات', icon: '🔎', file: 'extract_progress.json', stop: 'extract_stop', tab: 'استخراج', pane: 'start', el: 'extractProgress', resume: 'action=backend_extract',
      stat: (p) => [['استخراج', int(p.extracted)], ['تازه', int(p.new)], ['تغییرِ قیمت', int(p.price_changed)], ['حذف‌شده', int(p.removed)]] },
    { key: 'dedup', title: 'حذف/بایگانیِ محصولات تکراری', icon: '🧹', file: 'dedup_progress.json', stop: 'dedup_stop', tab: 'ابزارها', pane: 'send', open: 'dedupOpenLast', resume: 'dedup_start=1',
      stat: (p) => [['گروه', int(p.groups)], ['تکراری', int(p.dups)], ['حذف‌شده', int(p.deleted)], ['ناموفق', int(p.failed)]] },
    { key: 'catfix', title: 'اصلاح دسته‌بندی محصولات باسلام', icon: '📂', file: 'catfix_progress.json', stop: 'catfix_stop', tab: 'باسلام', pane: 'send', open: 'catfixOpen', resume: 'catfix_start=1',
      stat: (p) => {
        const o = [['اصلاح‌شده', int(p.fixed)], ['دسته نیافت', int(p.no_cat)], ['ردشده', int(p.skip_same) + int(p.skip_tried)], ['ناموفق', int(p.failed)]];
        if (int(p.no_ai) > 0) o.push(['بدون متنِ AI', int(p.no_ai)]);
        if (int(p.asked) > 0) o.push(['پرسشِ مدل', int(p.asked)]);
        return o;
      } },
    { key: 'agent', title: 'ایجنتِ مدیریت محصولات', icon: '🤖', file: 'agent_progress.json', stop: 'agent_stop', tab: 'هوش مصنوعی', pane: 'settings', smenu: 'هوش مصنوعی', ai: 'agent', resume: 'agent_start=1',
      stat: (p) => [['گام', int(p.step)], ['فراخوانیِ ابزار', int(p.calls)], ['تغییر', int(p.changes)]] },
    { key: 'selagent', title: 'کشفِ خودکارِ سلکتور (ایجنت)', icon: '🧲', file: 'selagent_progress.json', stop: 'selagent_stop', tab: 'سلکتور', pane: 'selectors', open: 'selAgentOpenLast', resume: 'selagent_start=1',
      stat: (p) => [['گام', int(p.step)], ['آزمایشِ سلکتور', int(p.probes)], ['تأییدشده', int(p.confirmed)]] },
    { key: 'ai_test', title: 'تستِ مدل‌های هوش مصنوعی', icon: '🧪', file: 'ai_test_state.json', stop: 'ai_test_stop', tab: 'هوش مصنوعی', pane: 'settings', smenu: 'هوش مصنوعی', ai: 'test', resume: 'ai_test_start=1',
      stat: (p) => {
        const o = [['تست‌شده', int(p.tested)], ['در دسترس', int(p.available)], ['ناموفق', int(p.failed)]];
        if (int(p.retry_tried) > 0) o.push(['تلاشِ دوباره', int(p.retry_tried)]);
        return o;
      } },
    { key: 'recon', title: 'مغایرت‌گیریِ مبدأ و مقصد', icon: '⚖', file: 'recon_progress.json', stop: 'recon_stop', tab: 'ابزارها', pane: 'settings', smenu: 'مغایرت‌گیری با مقصد', resume: 'recon=1',
      stat: (p) => [['بررسی‌شده', int(p.checked)], ['مغایرت', int(p.diffs)]] },
    { key: 'matrix_build', title: 'ساخت جدول مقایسه', icon: '📊', file: 'sync_matrix_progress.json', stop: 'sync_matrix_stop', tab: 'ابزارها', pane: 'settings', smenu: 'مغایرت‌گیری با مقصد', resume: 'sync_matrix_start=1',
      stat: (p) => [['ردیف', int(p.row_count)], ['پروفایل', int(p.cur)]] },
    { key: 'matrix_fix', title: 'اصلاحِ مغایرت‌های جدول', icon: '🔧', file: 'sync_matrix_fix_progress.json', stop: 'sync_matrix_fix_stop', tab: 'ابزارها', pane: 'settings', smenu: 'مغایرت‌گیری با مقصد', resume: 'sync_matrix_fix_start=1',
      stat: (p) => [['موفق', int(p.ok_n)], ['ناموفق', int(p.fail_n)], ['اصلاح قیمت', int(p.price_n)], ['ارسال', int(p.sent_n)], ['حذف', int(p.del_n)]] },
    { key: 'suffix', title: 'گزارشِ پسوندِ پروفایل', icon: '🏷', file: 'suffix_progress.json', stop: 'suffix_stop', tab: 'ابزارها', pane: 'settings', smenu: 'آمار محصولات هر پروفایل', resume: 'suffix_report=1',
      stat: (p) => [['بررسی‌شده', int(p.checked)], ['یافته', int(p.found)]] },
    { key: 'bulkedit', title: 'ویرایشِ گروهی', icon: '✏', file: 'bulkedit_progress.json', stop: 'bulkedit_stop', tab: 'ابزارها', pane: 'settings', smenu: 'ویرایش محصولات مقصد', resume: 'bulk_edit=1&resume=1',
      stat: (p) => [['ویرایش‌شده', int(p.edited)], ['ناموفق', int(p.failed)]] },
    { key: 'photofix', title: 'بازسازیِ عکس‌ها', icon: '🖼', file: 'photofix_progress.json', stop: 'photofix_stop', tab: 'ابزارها', pane: 'settings', smenu: 'عکس‌دار کردن محصولات ووکامرس', resume: 'photo_fix=1',
      stat: (p) => [['اصلاح‌شده', int(p.fixed)], ['ناموفق', int(p.failed)]] },
    { key: 'aicontent', title: 'توضیح‌ساز هوشمند', icon: '📝', file: 'aicontent_progress.json', stop: 'aicontent_stop', tab: 'هوش مصنوعی', pane: 'settings', smenu: 'هوش مصنوعی', ai: 'content_gen', el: 'aiContentJobBox', open: 'aicontentOpen', resume: 'aicontent_start=1',
      stat: (p) => [['پرشد', int(p.filled)], ['ناموفق', int(p.failed)], ['رد', int(p.skipped)]] },
  ];
}
export const TASKS_STOP_FILES = {
  manual_sync: 'manual_sync_stop.json',
  bsl_send: 'bsl_stop_signal.json',
  woo_send: 'woo_stop_signal.json',
  extract: 'extract_stop_signal.json',
  dedup: 'dedup_stop.json',
  agent: 'agent_stop.json',
  catfix: 'catfix_stop.json',
  selagent: 'selagent_stop.json',
  ai_test: 'ai_test_stop.json',
  aicontent: 'aicontent_stop.json',
  recon: 'recon_stop.json',
  suffix: 'suffix_stop.json',
  bulkedit: 'bulkedit_stop.json',
  photofix: 'photofix_stop.json',
  matrix_build: 'sync_matrix_stop.json',
  matrix_fix: 'sync_matrix_fix_stop.json',
};
export function tasksHeartbeat(p) {
  if (!isObj(p) || !Object.keys(p).length) return 0;
  let best = 0;
  for (const k of ['last_progress_ts', 'ts', 'updated_at', 'at', 'progress_at']) {
    const v = int(p[k]);
    if (v > best) best = v;
  }
  if (best <= 0) best = int(p.started_at);
  return best;
}
export function tasksState(p, now) {
  if (!isObj(p) || !Object.keys(p).length) return 'idle';
  const running = !!p.running;
  const done = !!p.done;
  if (running && !done) {
    const ts = tasksHeartbeat(p);
    if (ts > 0 && now - ts > TASKS_STALE_SEC) return 'stale';
    return 'running';
  }
  if (p.stale || p.stalled || p.stopped || p.cancelled || p.paused || p.partial
    || p.incomplete || p.failed_resume
    || (Object.prototype.hasOwnProperty.call(p, 'result_ok') && !p.result_ok)
    || p.error) return 'stale';
  if (!done && isObj(p.checkpoint) && Object.keys(p.checkpoint).length) return 'stale';
  if (done || int(p.started_at) > 0) return 'done';
  return 'idle';
}
export function tasksPercent(p) {
  const total = int(p.total ?? p.cur_total);
  const current = int(p.current ?? p.processed ?? p.tested ?? p.cur);
  if (total > 0) return Math.max(0, Math.min(100, Math.round((current / total) * 100)));
  return 0;
}
export function tasksResumeUrl(key, def, p) {
  const base = String(def.resume ?? '');
  if (base === '') return '';
  switch (key) {
    case 'bsl_send':
    case 'woo_send': {
      const qid = String(p.queue_id ?? '');
      if (qid === '') return '';
      return `${base}&from_file=1&queue_id=${encodeURIComponent(qid)}&start_index=${Math.max(0, int(p.current))}&resume=1`;
    }
    case 'matrix_build': {
      const profile = String(p.profile ?? 'all') || 'all';
      return `${base}&profile=${encodeURIComponent(profile)}&source=tasks_resume&resume=1`;
    }
    case 'matrix_fix': {
      const scope = ['all', 'woo', 'bsl'].includes(String(p.scope ?? 'all')) ? String(p.scope) : 'all';
      const delay = Math.max(50, Math.min(2000, int(p.delay_ms, 180) || 180));
      return `${base}&scope=${scope}&delay_ms=${delay}&source=tasks_resume&resume=1`;
    }
    case 'manual_sync': {
      const pk = String(p.profile_key ?? '');
      if (pk === '') return '';
      if (String(p.error ?? '').includes('پروفایل یافت نشد')) return '';
      return `${base}&profile=${encodeURIComponent(pk)}&force=1&resume=1`;
    }
    case 'extract': {
      const pk = String(p.profile_key ?? '');
      if (pk !== '') return `${base}&profile_key=${encodeURIComponent(pk)}&resume=1`;
      const u = String(p.url ?? '');
      if (u === '') return '';
      return `${base}&url=${encodeURIComponent(u)}&resume=1`;
    }
    case 'dedup': {
      const t = String(p.target ?? '');
      if (t !== 'woo' && t !== 'bsl') return '';
      const m = String(p.mode ?? 'scan') === 'delete' ? 'delete' : 'scan';
      return `${base}&target=${t}&mode=${m}&resume=1`;
    }
    case 'catfix': {
      const m = ['ai_text', 'master', 'quorum', 'fallback'].includes(String(p.mode ?? 'ai_text')) ? String(p.mode ?? 'ai_text') : 'ai_text';
      let q = `${base}&mode=${m}`;
      if (int(p.product_id) > 0) q += `&product_id=${int(p.product_id)}`;
      if (int(p.quorum) > 0) q += `&quorum=${int(p.quorum)}`;
      if (p.all_vendors) q += '&all_vendors=1';
      if (Object.prototype.hasOwnProperty.call(p, 'use_learn') && !p.use_learn) q += '&use_learn=0';
      if (int(p.vendor_id) > 0) q += `&vendor_id=${int(p.vendor_id)}`;
      return `${q}&resume=1`;
    }
    case 'agent': {
      const task = String(p.task ?? '');
      if (task === '') return '';
      let q = `${base}&mode=${encodeURIComponent(String(p.mode ?? 'dry'))}&task=${encodeURIComponent(task)}`;
      if (String(p.model ?? '') !== '') q += `&model=${encodeURIComponent(String(p.model))}`;
      return `${q}&resume=1`;
    }
    case 'selagent': {
      const u = String(p.url ?? '');
      const lu = String(p.list_url ?? '');
      if (u === '' && lu === '') return '';
      let q = `${base}&kind=${String(p.kind ?? 'list') === 'detail' ? 'detail' : 'list'}`;
      if (u !== '') q += `&url=${encodeURIComponent(u)}`;
      if (String(p.model ?? '') !== '') q += `&model=${encodeURIComponent(String(p.model))}`;
      if (String(p.pk ?? '') !== '') q += `&pk=${encodeURIComponent(String(p.pk))}`;
      if (lu !== '') q += `&list_url=${encodeURIComponent(lu)}`;
      return `${q}&resume=1`;
    }
    case 'ai_test': {
      const args = isObj(p.args) ? p.args : {};
      let q = 'ai_test_unstick=1&force=1';
      const vals = {
        per_provider: int(args.per ?? p.per_provider ?? 50),
        msg: String(args.msg ?? 'سلام'),
        cat: String(args.cat ?? 'ادو پرفیوم'),
        delay: int(args.delay ?? p.delay_ms ?? 120),
        conc: int(args.conc ?? p.concurrency ?? 4),
        nonchat: args.nonchat ? '1' : '0',
      };
      for (const [k, v] of Object.entries(vals)) q += `&${k}=${encodeURIComponent(String(v))}`;
      return `${q}&resume=1`;
    }
    case 'recon': {
      const t = String(p.target ?? '');
      if (t !== 'woo' && t !== 'bsl') return '';
      let q = `${base}&target=${t}`;
      if (p.apply) q += '&apply=1';
      if (String(p.mode ?? '') !== '') q += `&mode=${encodeURIComponent(String(p.mode))}`;
      if (Object.prototype.hasOwnProperty.call(p, 'fix_price') && !p.fix_price) q += '&fix_price=0';
      if (p.all_profiles) q += '&all_profiles=1';
      if (p.all_vendors) q += '&all_vendors=1';
      if (int(p.vendor_id) > 0) q += `&vendor_id=${int(p.vendor_id)}`;
      return `${q}&resume=1`;
    }
    case 'suffix': {
      const t = String(p.target ?? '');
      if (!['woo', 'bsl', 'summary', 'all'].includes(t)) return '';
      let q = `${base}&target=${t}&resume=1`;
      if (p.notify) q += '&notify=1';
      return q;
    }
    case 'photofix': {
      let q = `${base}${p.dry ? '&dry=1' : ''}&resume=1`;
      const profile = String(p.profile ?? '');
      if (profile !== '') q += `&profile=${encodeURIComponent(profile)}`;
      if (p.notify) q += '&notify=1';
      return q;
    }
    case 'aicontent': {
      const limit = Math.max(1, Math.min(80, int(p.limit)));
      return `${base}${limit > 0 ? `&limit=${limit}` : ''}&resume=1`;
    }
    case 'bulkedit': {
      const cp = isObj(p.checkpoint) ? p.checkpoint : {};
      if (!Array.isArray(cp.ids) || !Array.isArray(cp.ops) || String(cp.target ?? '') === '') return '';
      return `${base}&resume=1`;
    }
    default:
      return base;
  }
}
export function tasksBuildRow(key, def, p, now) {
  let st = tasksState(p, now);
  const ts = tasksHeartbeat(p);
  const stat = [];
  try {
    for (const [k, v] of def.stat(p || {})) if (int(v) !== 0) stat.push({ k, v: int(v) });
  } catch { /* ignore */ }
  const log = [];
  const raw = Array.isArray(p?.log) ? p.log : (Array.isArray(p?.recent_log) ? p.recent_log : []);
  for (const l of raw.slice(-12)) {
    if (isObj(l)) {
      let msg = l.m !== undefined ? String(l.m) : Object.values(l).filter((x) => typeof x === 'string' || typeof x === 'number').map(String).join(' · ');
      if (l.item_id) msg += ` · 🔎${l.item_id}`;
      log.push(msg);
    } else log.push(String(l));
  }
  const resumeUrl = (st === 'stale' || st === 'done' || st === 'idle') ? tasksResumeUrl(key, def, p || {}) : '';
  const queueId = String(p?.queue_id ?? p?.checkpoint?.queue_id ?? '');
  const profileKey = String(p?.profile_key ?? p?.checkpoint?.profile_key ?? '');
  const profileName = String(p?.profile_name ?? p?.checkpoint?.profile_name ?? '');
  const shopName = String(p?.shop_name ?? p?.phase_shop_name ?? '');
  let taskTitle = String(def.title);
  if (key === 'manual_sync') {
    const origin = String(p?.origin_trigger ?? '');
    if (origin === 'periodic') taskTitle = 'همگام‌سازی دوره‌ای/بازیابی خودکار';
    else if (origin === 'background') taskTitle = 'همگام‌سازی پس‌زمینه · منشأ نامشخص';
  }
  const hasState = isObj(p) && Object.keys(p).length;
  return {
    key, title: taskTitle, icon: String(def.icon ?? ''),
    queue_id: queueId, profile_key: profileKey, profile_name: profileName, shop_name: shopName,
    tab: String(def.tab ?? ''), pane: String(def.pane ?? ''), smenu: String(def.smenu ?? ''),
    ai: String(def.ai ?? ''), el: String(def.el ?? ''), open: String(def.open ?? ''),
    resume: resumeUrl, resumable: resumeUrl !== '',
    state: st, has_state: !!hasState,
    percent: (st === 'running' || st === 'stale') ? tasksPercent(p || {}) : (st === 'done' ? 100 : 0),
    total: int(p?.total ?? p?.cur_total),
    current: int(p?.current ?? p?.processed ?? p?.tested ?? p?.cur),
    phase: String(p?.phase ?? ''),
    last: String(p?.last_title ?? p?.summary ?? ''),
    started: int(p?.started_at),
    ts, age: ts > 0 ? Math.max(0, now - ts) : 0,
    stat, log,
    notify: !!p?.notify,
  };
}
export async function tasksOrder(store) {
  const reg = tasksRegistry();
  const keys = reg.map((r) => r.key);
  const d = await store.readJsonRaw(TASKS_ORDER_FILE).catch(() => null);
  const saved = Array.isArray(d?.order) ? d.order.map(String) : [];
  const out = [];
  for (const k of saved) if (keys.includes(k) && !out.includes(k)) out.push(k);
  for (const k of keys) if (!out.includes(k)) out.push(k);
  return out;
}
// Auto jobs (scheduled agent tasks)
export function autoNormalizeJob(r) {
  return {
    id: String(r?.id ?? ''),
    title: String(r?.title ?? 'بی‌نام'),
    prompt: String(r?.prompt ?? ''),
    mode: ['sim', 'dry', 'live'].includes(String(r?.mode ?? 'dry')) ? String(r.mode) : 'dry',
    every: Math.max(5, int(r?.every ?? 1440) || 1440),
    enabled: !!r?.enabled,
    model: String(r?.model ?? ''),
    created: int(r?.created) || nowSec(),
    last_run: int(r?.last_run),
    last_ok: Object.prototype.hasOwnProperty.call(r || {}, 'last_ok') ? !!r.last_ok : null,
    last_msg: String(r?.last_msg ?? ''),
    runs: int(r?.runs),
    fails: int(r?.fails),
    changes: int(r?.changes),
  };
}
export async function autoLoadJobs(store) {
  const d = await store.readJsonRaw(AUTO_JOBS_FILE).catch(() => null);
  if (!Array.isArray(d)) return [];
  return d.filter((row) => isObj(row) && row.id).map(autoNormalizeJob);
}
export async function autoSaveJobs(store, jobs) {
  await store.withLock(AUTO_JOBS_FILE, async () => { await store.writeJson(AUTO_JOBS_FILE, jobs); });
}
export function autoJobDue(job, now) {
  if (!job?.enabled) return false;
  if (job.prompt === '') return false;
  return now >= int(job.last_run) + int(job.every) * 60;
}
export function autoNextRunLabel(job, now) {
  if (!job?.enabled) return 'خاموش';
  if (int(job.last_run) === 0) return 'در اولین تیکِ کران';
  const d = int(job.last_run) + int(job.every) * 60 - now;
  if (d <= 0) return 'همین حالا';
  if (d < 3600) return `تا ${faNum(Math.ceil(d / 60))} دقیقهٔ دیگر`;
  if (d < 86400) return `تا ${faNum(Math.ceil(d / 3600))} ساعتِ دیگر`;
  return `تا ${faNum(Math.ceil(d / 86400))} روزِ دیگر`;
}

// ------------------------------------------------------------ auto-reply helpers

export function arNormText(t) {
  let s = persianToEnglish(String(t ?? ''));
  s = s.replace(/[يكةۀأإآؤ]/g, (c) => ({ 'ي': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ؤ': 'و' }[c] || c));
  s = s.replace(/[\u064B-\u065F\u0670\u200c\u200f\u200e]/g, '');
  s = s.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s.toLowerCase();
}
export function arDefaultRules() {
  return [
    { id: 'greet', on: true, match: 'contains', triggers: 'سلام\nدرود\nوقت بخیر\nروز بخیر', reply: 'سلام و وقت بخیر 🌷 در خدمتم، بفرمایید.', priority: 10, daily_max: 100 },
    { id: 'thanks', on: true, match: 'contains', triggers: 'ممنون\nمرسی\nسپاس\nتشکر\nلطف کردید\nدمت گرم', reply: 'خواهش می‌کنم 🙏 خوشحالم که راضی بودید.', priority: 10, daily_max: 100 },
    { id: 'price', on: false, match: 'contains', triggers: 'قیمت\nچند\nهزینه\nتخفیف', reply: 'قیمت همان است که روی صفحهٔ محصول نوشته شده. اگر محصول خاصی مدنظرتان است، لینکش را بفرستید.', priority: 20, daily_max: 50 },
    { id: 'send', on: false, match: 'contains', triggers: 'ارسال\nپست\nکی می‌رسه\nچند روزه\nتیپاکس', reply: 'سفارش‌ها معمولاً ۱ تا ۳ روز کاری بعد از ثبت ارسال می‌شوند و کد رهگیری برایتان می‌آید.', priority: 20, daily_max: 50 },
    { id: 'bye', on: false, match: 'contains', triggers: 'خداحافظ\nخدانگهدار\nفعلا', reply: 'خدانگهدار 🌹 هر وقت سؤالی داشتید در خدمتم.', priority: 30, daily_max: 100 },
    { id: 'fallback', on: false, match: 'always', triggers: '', reply: 'پیام شما رسید 🙏 در اولین فرصت پاسخ می‌دهم.', priority: 99, daily_max: 30 },
  ];
}
export function arCfg(cn) {
  const a = isObj(cn?.autoreply) ? cn.autoreply : {};
  let fallback = String(a.fallback ?? '');
  if (!['none', 'premade', 'ai'].includes(fallback)) fallback = a.ai_reply ? 'ai' : 'none';
  return {
    enabled: !!a.enabled,
    shop_ids: [...new Set((Array.isArray(a.shop_ids) ? a.shop_ids : []).map((x) => int(x)).filter((x) => x > 0))],
    shop_selection_set: Object.prototype.hasOwnProperty.call(a, 'shop_ids'),
    grace_min: clampInt(a.grace_min ?? 10, 0, 1440, 10),
    per_chat_min: clampInt(a.per_chat_min ?? 180, 0, 10080, 180),
    max_per_run: clampInt(a.max_per_run ?? 5, 1, 50, 5),
    only_offhours: !!a.only_offhours,
    work_from: clampInt(a.work_from ?? 9, 0, 23, 9),
    work_to: clampInt(a.work_to ?? 21, 0, 23, 21),
    sign: String(a.sign ?? '').trim(),
    notify: !!a.notify,
    scan_limit: clampInt(a.scan_limit ?? 20, 5, 50, 20),
    fallback,
    fallback_text: String(a.fallback_text ?? '').trim(),
    ai_system_mode: ['default', 'custom'].includes(String(a.ai_system_mode ?? 'default')) ? String(a.ai_system_mode) : 'default',
    ai_system_text: String(a.ai_system_text ?? '').trim(),
    reply_order: ['rules_first', 'ai_first', 'rules_only', 'ai_only'].includes(String(a.reply_order ?? 'rules_first')) ? String(a.reply_order) : 'rules_first',
  };
}
export async function arLoadRules(store) {
  const d = await store.readJsonRaw(AUTOREPLY_RULES_FILE).catch(() => null);
  if (!isObj(d) || !Array.isArray(d.rules)) return arDefaultRules();
  return d.rules;
}
export async function arSaveRules(store, rules) {
  const clean = [];
  for (const r of Array.isArray(rules) ? rules : []) {
    if (!isObj(r)) continue;
    let m = String(r.match ?? 'contains');
    if (!['contains', 'exact', 'starts', 'regex', 'always'].includes(m)) m = 'contains';
    let id = String(r.id ?? '').replace(/[^A-Za-z0-9_-]/g, '');
    if (id === '') id = `r${md5Hex(JSON.stringify(r) + Math.random()).slice(0, 8)}`;
    clean.push({
      id, on: !!r.on, match: m,
      triggers: String(r.triggers ?? '').trim(),
      reply: String(r.reply ?? '').trim(),
      priority: clampInt(r.priority ?? 50, 1, 999, 50),
      daily_max: clampInt(r.daily_max ?? 50, 0, 1000, 50),
    });
  }
  await store.withLock(AUTOREPLY_RULES_FILE, async () => {
    await store.writeJson(AUTOREPLY_RULES_FILE, { rules: clean, saved_at: nowSec() });
  });
  return clean;
}
export async function arLoadState(store) {
  const d = await store.readJsonRaw(AUTOREPLY_STATE_FILE).catch(() => null);
  if (!isObj(d)) return { chats: {}, daily: {}, day: '' };
  return {
    chats: isObj(d.chats) ? d.chats : {},
    daily: isObj(d.daily) ? d.daily : {},
    day: String(d.day ?? ''),
  };
}
export async function arSaveState(store, st) {
  const cut = nowSec() - 30 * 86400;
  for (const [k, v] of Object.entries(st.chats || {})) {
    if (int(v?.at) < cut) delete st.chats[k];
  }
  await store.writeJson(AUTOREPLY_STATE_FILE, st).catch(() => {});
}
function tehranDayKey(tsSec = null) {
  const d = new Date(((tsSec ?? nowSec()) * 1000));
  // Asia/Tehran is UTC+3:30 year-round for day-key purposes (matches PHP gm+tz approx).
  const shifted = new Date(d.getTime() + (3.5 * 3600) * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function tehranHour(tsSec = null) {
  const shifted = new Date(((tsSec ?? nowSec()) * 1000) + 3.5 * 3600 * 1000);
  return shifted.getUTCHours();
}
export function arDailyCount(state, ruleId) {
  const today = tehranDayKey();
  if (state.day !== today) return 0;
  return int(state.daily?.[ruleId]);
}
export function arDailyBump(state, ruleId) {
  const today = tehranDayKey();
  if (state.day !== today) { state.day = today; state.daily = {}; }
  state.daily[ruleId] = int(state.daily[ruleId]) + 1;
}
export function arIsOffHours(cfg, tsSec = null) {
  const f = int(cfg.work_from); const t = int(cfg.work_to);
  if (f === t) return false;
  const h = tehranHour(tsSec);
  if (f < t) return h < f || h >= t;
  // night shift wraps midnight
  return h >= t && h < f;
}
export function arRuleMatches(rule, text) {
  const match = String(rule.match ?? 'contains');
  const raw = String(text ?? '');
  if (match === 'always') return true;
  const triggers = String(rule.triggers ?? '').split(/[\r\n]+/).map((s) => s.trim()).filter(Boolean);
  if (match === 'regex') {
    const normRaw = raw;
    for (const tr of triggers) {
      try { if (new RegExp(tr, 'iu').test(normRaw)) return true; } catch { /* invalid regex ignored */ }
    }
    return false;
  }
  const hay = arNormText(raw);
  for (const tr of triggers) {
    const needle = arNormText(tr);
    if (needle === '') continue;
    if (match === 'exact') { if (hay === needle) return true; }
    else if (match === 'starts') { if (hay.startsWith(needle)) return true; }
    else { // contains: word-boundary for single word, substring for multiword
      if (!needle.includes(' ')) {
        const words = hay.split(' ').filter(Boolean);
        if (words.includes(needle)) return true;
      } else if (hay.includes(needle)) return true;
    }
  }
  return false;
}
export function arPickRule(rules, text) {
  const sorted = [...(rules || [])].filter((r) => r?.on && String(r.reply ?? '').trim() !== '')
    .sort((a, b) => int(a.priority, 50) - int(b.priority, 50));
  for (const r of sorted) if (arRuleMatches(r, text)) return r;
  return null;
}
export function arPickRuleWithProduct(rules, text, productTitle = '') {
  const base = arPickRule(rules, text);
  if (!productTitle) return base;
  const comboText = `${String(productTitle)} ${String(text ?? '')}`;
  const combo = arPickRule(rules, comboText);
  if (!combo) return base;
  if (!base) return combo;
  if (combo.match !== 'always' && (base.match === 'always' || int(combo.priority, 50) < int(base.priority, 50))) return combo;
  return base;
}
export function arRenderRuleReply(rule, ctx = {}) {
  let reply = String(rule?.reply ?? '');
  const vars = {
    '{product}': String(ctx.product_title ?? ''),
    '{product_title}': String(ctx.product_title ?? ''),
    '{نام_محصول}': String(ctx.product_title ?? ''),
    '{محصول}': String(ctx.product_title ?? ''),
    '{product_url}': String(ctx.product_url ?? ''),
    '{لینک_محصول}': String(ctx.product_url ?? ''),
    '{product_price}': ctx.product_price !== undefined ? faNum(int(ctx.product_price)) : '',
    '{قیمت_محصول}': ctx.product_price !== undefined ? faNum(int(ctx.product_price)) : '',
  };
  for (const [k, v] of Object.entries(vars)) reply = reply.split(k).join(v);
  return reply;
}
export async function arLogAdd(store, entry) {
  await store.withLock(AUTOREPLY_LOG_FILE, async () => {
    const d = await store.readJsonRaw(AUTOREPLY_LOG_FILE).catch(() => null);
    const log = Array.isArray(d) ? d : (Array.isArray(d?.log) ? d.log : []);
    log.push({ ...entry, at: nowSec() });
    while (log.length > 60) log.shift();
    await store.writeJson(AUTOREPLY_LOG_FILE, log);
  }).catch(() => {});
}
export async function arLogRead(store) {
  const d = await store.readJsonRaw(AUTOREPLY_LOG_FILE).catch(() => null);
  const log = Array.isArray(d) ? d : (Array.isArray(d?.log) ? d.log : []);
  return [...log].reverse();
}
export const AI_AR_DEFAULT_SYSTEM = 'تو دستیار پاسخ‌گویی یک فروشگاه اینترنتی هستی و به پیام‌های مشتریان به زبان فارسی پاسخ می‌دهی. '
  + 'پاسخ‌ها باید کوتاه، مؤدبانه و حرفه‌ای باشند (حداکثر ۲-۳ جمله). '
  + 'اگر پاسخ سؤال را نمی‌دانی، بگو همکاران به‌زودی پاسخ می‌دهند. '
  + 'چیزی خارج از نقش پشتیبانی ننویس.';

// ------------------------------------------------------------ digest helpers

export async function digestStateLoad(store) {
  const d = await store.readJsonRaw(DIGEST_STATE_FILE).catch(() => null);
  return isObj(d) ? d : { last_date: '', last_at: 0 };
}
export async function digestStateSave(store, st) {
  await store.writeJson(DIGEST_STATE_FILE, st).catch(() => {});
}
export function digestTodayKey() { return tehranDayKey(); }
export function digestBuild(data) {
  const lines = ['📊 گزارش روزانه'];
  const push = (label, value) => { if (value !== undefined && value !== null && value !== '') lines.push(`${label}: ${value}`); };
  push('🛒 سفارش‌های جدید', data?.new_orders);
  push('💬 پیام‌های خوانده‌نشده', data?.unseen_chats);
  push('✏️ ویرایش‌های امروز', data?.today_edits);
  push('⚠️ خطاهای ۲۴ ساعت اخیر', data?.errors_24h);
  if (Array.isArray(data?.notes)) for (const n of data.notes) lines.push(String(n));
  return lines.join('\n');
}
export function digestMsg(data, header = '📊 گزارش روزانهٔ فروشگاه') {
  return `${header}\n${digestBuild(data)}`;
}
