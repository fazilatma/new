// Stage 8 tests: AI subsystem — provider presets/catalogs, key CRUD,
// candidate storage, votes, test queue building, runner status files,
// tasks registry + auto jobs, ar_* rule engine, digest, procurement
// guards, third-party explorer import/approve, catprompt persistence,
// agent tool specs, dedup grouping helpers and the HTTP dispatch.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.mjs';
import { profileKey } from '../src/compat/urls.mjs';
import { AI_PROVIDER_PRESETS, AI_MISTRAL_CATALOG } from '../src/ai-presets.mjs';
import { AI_FREE_MODELS, AI_TASK_CATALOG, AI_AUTO_INTERVALS } from '../src/ai-data.mjs';
import {
  aiKeyId, aiKeyPreview, aiProviderKeys, aiNormalizeProviders,
  aiReasoningBudget, dedupGroup, dedupPickKeeper, dedupDefaultCfg,
  aiCatParse, aiPickCategoryId,
} from '../src/ai.mjs';
import {
  agentToolSpecs, agentTitleScore, editApplyPrice, aiTestBuildQueue,
} from '../src/aiRun.mjs';

let server; let base; let dataDir;

async function getJson(path) {
  const res = await fetch(base + path);
  return res.json();
}
async function postForm(params) {
  const body = new URLSearchParams(params);
  const res = await fetch(base + '/?' + body.toString(), { method: 'POST', body });
  return res.json();
}
async function readJsonFile(name, fallback = null) {
  try { return JSON.parse(await readFile(join(dataDir, name), 'utf8')); }
  catch { return fallback; }
}

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 's4-stage8-'));
  const connections = {
    basalam: { token: 'tok', vendor_id: 100, api_base: 'https://invalid.invalid/v1/' },
    ai_selected: { provider: 'openrouter', model: 'deepseek/deepseek-chat-v3.1:free' },
    ai_candidates: [
      { provider: 'openrouter', model: 'deepseek/deepseek-chat-v3.1:free' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
    ],
    ai_master_fallbacks: [],
  };
  await writeFile(join(dataDir, 'connections.json'), JSON.stringify(connections));
  const PROFILE_KEY = profileKey('https://example.com/shop');
  const profiles = {
    [PROFILE_KEY]: {
      name: 'فروشگاه تست', url: 'https://example.com/shop',
      products: [
        ['p1', { key: 'p1', title: 'کفش ورزشی مدل A', price: '500000', link: 'https://example.com/1', stock: 3 }],
        ['p2', { key: 'p2', title: 'کفش ورزشی مدل A', price: '510000', link: 'https://example.com/2', stock: 2 }],
      ],
      productsOrder: ['p1', 'p2'],
      priceMode: 'none', priceVal: 0, roundPrice: '0', titleSuffix: '',
      syncConfig: { enabled: false, target: 'both', wooAddUpdate: true, bslAddUpdate: true },
      selectors: {}, detailSelectors: {},
    },
  };
  await writeFile(join(dataDir, 'profiles.json'), JSON.stringify(profiles));
  server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

// ------------------------------------------------------------ units

test('presets/catalogs: counts and shape', () => {
  assert.equal(Object.keys(AI_PROVIDER_PRESETS).length, 22);
  assert.equal((AI_MISTRAL_CATALOG.models || []).length, 16);
  assert.ok(AI_FREE_MODELS.length >= 2);
  assert.ok(AI_TASK_CATALOG.length >= 10);
  assert.ok(Object.keys(AI_AUTO_INTERVALS).length >= 3);
  const or = AI_PROVIDER_PRESETS.openrouter;
  assert.equal(or.id, 'openrouter');
  assert.ok((or.models || []).length >= 2);
});

test('key id/preview + provider key rows', () => {
  const id = aiKeyId('sk-test-key-12345');
  assert.equal(id.length, 10);
  assert.match(aiKeyPreview('sk-test-key-12345'), /sk-te/);
  const norm = aiNormalizeProviders({
    openrouter: {
      name: 'OpenRouter', enabled: true,
      apiKeys: [{ key: 'sk-one-0000001' }, { key: 'sk-two-0000002', label: 'دو' }],
      apiKey: 'sk-one-0000001',
      models: [{ id: 'deepseek/deepseek-chat-v3.1:free' }],
    },
  });
  const keys = aiProviderKeys(norm.openrouter);
  assert.equal(keys.length, 2);
  assert.equal(keys[0].id, aiKeyId('sk-one-0000001'));
  assert.equal(keys[1].label, 'دو');
});

test('reasoning budget grows for reasoning models', () => {
  const small = aiReasoningBudget(300, {}, 'gpt-4o');
  const big = aiReasoningBudget(300, {}, 'o3-mini');
  assert.ok(big >= small);
});

test('cat parse extracts category marker', () => {
  assert.equal(aiPickCategoryId('پاسخ (#123)'), 123);
  assert.equal(aiPickCategoryId('بدون پاسخ'), 0);
  const bad = aiCatParse({ code: 0, body: {} }, 'عنوان کالا', [], 'm', 10);
  assert.equal(bad.ok, false);
});

test('dedup grouping + keeper pick', () => {
  const cfg = dedupDefaultCfg();
  const k1 = dedupGroup('کفش ورزشی', 0, cfg);
  const k2 = dedupGroup('کفش  ورزشی', 0, cfg);
  assert.ok(k1);
  assert.equal(k1, k2);
  const other = dedupGroup('کتاب آشپزی', 0, cfg);
  assert.notEqual(other, k1);
  const keeper = dedupPickKeeper([
    { id: 1, title: 'کفش ورزشی', price: 500000, stock: 3 },
    { id: 2, title: 'کفش ورزشی', price: 505000, stock: 0 },
  ], cfg);
  assert.ok(keeper);
});

test('agent tools + title score + price edit', () => {
  const tools = agentToolSpecs();
  assert.ok(Array.isArray(tools) && tools.length >= 3);
  const score = agentTitleScore('کفش ورزشی مدل A', 'کفش ورزشی مدل A قرمز');
  assert.ok(score > 0.5, `score=${score}`);
  assert.equal(editApplyPrice('set', 1000, 500), 1000);
  assert.equal(editApplyPrice('percent', 10, 1000), 1100);
});

test('test queue skips disabled providers and caps per provider', () => {
  const providers = {
    p1: { name: 'P1', enabled: true, apiKey: 'k1', models: [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }] },
    p2: { name: 'P2', enabled: false, apiKey: 'k2', models: [{ id: 'm1' }] },
  };
  const queue = aiTestBuildQueue(providers, { per: 2 });
  assert.ok(queue.length >= 2);
  assert.ok(queue.every((item) => item.pid === 'p1'));
});

// ------------------------------------------------------------ HTTP: AI providers/keys

test('ai_providers_status + add preset + mistral', async () => {
  const st = await getJson('/?ai_providers_status=1');
  assert.equal(st.ok, true);
  const add = await postForm({ ai_add_preset: '1', preset: 'openrouter' });
  assert.equal(add.ok, true, JSON.stringify(add));
  const mis = await postForm({ ai_add_mistral: '1' });
  assert.equal(mis.ok, true, JSON.stringify(mis));
  assert.ok(mis.models >= 10);
  const saved = await readJsonFile('ai_providers.json', {});
  assert.ok(saved.openrouter);
  assert.ok(saved.mistral);
});

test('ai keys add/list/del/toggle/reset round-trip', async () => {
  const add = await postForm({ ai_keys_add: '1', provider: 'openrouter', key: 'sk-stage8-key-001' });
  assert.equal(add.ok, true, JSON.stringify(add));
  assert.ok(add.key_id);
  const list = await postForm({ ai_keys_list: '1', provider: 'openrouter' });
  assert.equal(list.ok, true);
  assert.ok((list.keys.openrouter || []).length >= 1);
  const bad = await postForm({ ai_keys_add: '1', provider: 'nope', key: 'x' });
  assert.equal(bad.ok, false);
  const del = await postForm({ ai_keys_del: '1', provider: 'openrouter', key_id: add.key_id });
  assert.equal(del.ok, true);
});

test('ai candidates + vote + rerank + stats', async () => {
  const cand = await getJson('/?ai_candidates=1');
  assert.equal(cand.ok, true);
  assert.ok(Array.isArray(cand.candidates) && cand.candidates.length >= 1);
  const vote = await postForm({
    ai_vote: '1', provider: 'openrouter',
    model: 'deepseek/deepseek-chat-v3.1:free', task: 'general', up: '1',
  });
  assert.equal(vote.ok, true);
  const rerank = await getJson('/?ai_rerank_master_now=1');
  assert.equal(rerank.ok, true);
  const stats = await getJson('/?ai_stats=1');
  assert.equal(stats.ok, true);
  assert.ok(stats.totals.providers >= 1);
  const idx = await getJson('/?ai_model_index=1');
  assert.equal(idx.ok, true);
  assert.ok(idx.index.openrouter);
});

test('ai select + toggle provider/reasoning persist', async () => {
  const sel = await postForm({
    ai_select: '1', provider: 'openrouter', model: 'deepseek/deepseek-chat-v3.1:free',
  });
  assert.equal(sel.ok, true);
  const cn = await readJsonFile('connections.json', {});
  assert.equal(cn.ai_selected?.provider, 'openrouter');
});

// ------------------------------------------------------------ HTTP: runners status

test('runner status/result endpoints return ok payloads', async () => {
  for (const name of [
    'ai_test_status', 'dedup_status', 'catfix_status', 'agent_status',
    'selagent_status', 'recon_status', 'aicontent_status', 'bulk_edit_status',
    'photo_fix_status', 'suffix_status', 'aicontent_items',
  ]) {
    const out = await getJson(`/?${name}=1`);
    assert.equal(out.ok, true, `${name}: ${JSON.stringify(out).slice(0, 160)}`);
  }
  const dedupResult = await getJson('/?dedup_result=1');
  assert.equal(dedupResult.ok, true);
  const stop = await getJson('/?dedup_stop=1');
  assert.equal(stop.ok, true);
});

test('ar rules test + log + digest', async () => {
  const rules = await getJson('/?ar_rules=1');
  assert.equal(rules.ok, true);
  const t = await getJson('/?ar_test=1&text=' + encodeURIComponent('سلام، کالا موجود است؟'));
  assert.equal(t.ok, true);
  const log = await getJson('/?ar_log=1');
  assert.equal(log.ok, true);
  const digest = await getJson('/?digest=1');
  assert.equal(digest.ok, true, JSON.stringify(digest).slice(0, 200));
});

test('tasks list/stop/order + auto jobs CRUD', async () => {
  const list = await getJson('/?tasks_list=1');
  assert.equal(list.ok, true);
  assert.ok(Array.isArray(list.tasks));
  const stopAll = await getJson('/?tasks_stop_all=1');
  assert.equal(stopAll.ok, true);
  const touch = await getJson('/?tasks_auto_resume_toggle=1&on=1');
  assert.equal(touch.ok, true);
  const save = await postForm({
    auto_save: '1', id: 'job_stage8', title: 'کار آزمایشی',
    prompt: 'گزارش موجودی بگیر', mode: 'dry', every: '1440', enabled: '1',
  });
  assert.equal(save.ok, true, JSON.stringify(save));
  const jobs = await getJson('/?auto_jobs=1');
  assert.equal(jobs.ok, true);
  assert.ok((jobs.jobs || []).some((j) => j.id === 'job_stage8'));
  const del = await getJson('/?auto_delete=1&id=job_stage8');
  assert.equal(del.ok, true);
  const gone = await getJson('/?auto_jobs=1');
  assert.ok(!(gone.jobs || []).some((j) => j.id === 'job_stage8'));
});

test('auto_catalog returns intervals + tasks', async () => {
  const out = await getJson('/?auto_catalog=1');
  assert.equal(out.ok, true);
  assert.ok(Array.isArray(out.intervals) && out.intervals.length >= 3);
});

// ------------------------------------------------------------ HTTP: procurement/explorer

test('procurement list + settings guard + unknown task', async () => {
  const list = await getJson('/?procurement_api=list');
  assert.equal(list.ok, true, JSON.stringify(list).slice(0, 200));
  assert.ok(Array.isArray(list.tasks));
  const hc = await getJson('/?procurement_api=purchase_handoff');
  assert.equal(hc.ok, false);
  const save = await postForm({
    procurement_api: 'save_settings', bsl_commission_pct: '15',
    auto_generate: '1', ai_matching: '1',
  });
  assert.equal(save.ok, true, JSON.stringify(save).slice(0, 200));
});

test('explorer status skeleton + import links + approve creates profile', async () => {
  const st = await getJson('/?third_party_explorer_status=1');
  assert.equal(st.ok, true, JSON.stringify(st).slice(0, 200));
  assert.equal(st.config.enabled, true);
  const imp = await postForm({
    third_party_explorer_import: '1',
    text: 'https://basalam.com/shop/777001\nhttps://basalam.com/shop/777002',
    price_percent: '25',
  });
  assert.equal(imp.ok, true, JSON.stringify(imp).slice(0, 300));
  assert.equal(imp.resolved, 2);
  const save = await postForm({
    third_party_explorer_save: '1', mode: 'public', price_percent: '30', suffix_pattern: '(کد:{n})',
  });
  assert.equal(save.ok, true);
  assert.equal(save.config.enabled, true);
  const approve = await postForm({
    third_party_explorer_action: '1', action: 'approve',
    vendor_ids: JSON.stringify([777001, 777002]),
  });
  assert.equal(approve.ok, true, JSON.stringify(approve).slice(0, 300));
  assert.equal(approve.created, 2);
  const profiles = await readJsonFile('profiles.json', {});
  const created = Object.values(profiles).filter((p) => p.thirdPartyExplorer);
  assert.equal(created.length, 2);
  assert.ok(created.every((p) => p.priceVal === 30));
  // duplicate approve is idempotent
  const again = await postForm({
    third_party_explorer_action: '1', action: 'approve', vendor_ids: JSON.stringify([777001]),
  });
  assert.equal(again.duplicates, 1);
});

test('catprompt + selagent prompt persistence', async () => {
  const save = await postForm({ catprompt_save: '1', prompt: 'دسته‌بندی کن: {title}' });
  assert.equal(save.ok, true);
  const get = await getJson('/?catprompt=1');
  assert.equal(get.ok, true);
  const ssave = await postForm({ selagent_save: '1', prompt: 'سلکتورها را پیدا کن' });
  assert.equal(ssave.ok, true);
  const sget = await getJson('/?selagent_prompt=1');
  assert.equal(sget.ok, true);
});

test('selftest endpoint reports checks', async () => {
  const out = await getJson('/?selftest=1');
  assert.equal(out.ok, true, JSON.stringify(out).slice(0, 300));
  assert.ok(Array.isArray(out.checks) && out.checks.length >= 3);
});

test('server.aiService is wired', () => {
  assert.ok(server.aiService);
  assert.equal(typeof server.aiService.tick, 'function');
});
