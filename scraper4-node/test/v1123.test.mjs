// v10.822 — Basalam send lanes 2-4 migrated to Node.
// The lane system (Lane 1 fast / Lane 2 detail / Lane 3 urgent /
// Lane 4 reconcile) existed only in PHP: Node's enqueueSends never
// stamped `lane`, never stripped the Lane-1 payload, ran a single
// global worker, and the UI's primary send entry (?bsl_queue_add=1
// POST with profile_lane) was not handled by Node at all — so lanes
// 2-4 could not work on the Node runtime.
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createStore } from '../src/store.mjs';
import {
  createSendService,
  bslNormalizeProfileLane,
  bslRequestedProfileLane,
  bslPublicLaneName,
  bslQueueProductsForLane,
  bslParallelLaneBudget,
  bslPeriodicBalancedLane,
  extractProfileDetailSummary,
  extractProfileHasAnyDetailData,
  BSL_LANE_PROGRESS_FILES,
} from '../src/send.mjs';

const sendMjs = readFileSync(new URL('../src/send.mjs', import.meta.url), 'utf8');
const syncHandlersMjs = readFileSync(new URL('../src/syncHandlers.mjs', import.meta.url), 'utf8');
const settingsAdminMjs = readFileSync(new URL('../src/settingsAdmin.mjs', import.meta.url), 'utf8');

function tmpStore() {
  const dir = mkdtempSync(join(tmpdir(), 's4-v1123-'));
  const store = createStore(dir);
  const svc = createSendService(store, null, {});
  return { dir, store, svc };
}

function prod(k, over = {}) {
  return [k, {
    title: `کالا ${k}`, price: '100000', image: 'https://img.example/main.jpg',
    _list_image: 'https://img.example/list.jpg',
    images: ['https://img.example/list.jpg', 'https://img.example/g1.jpg'],
    longDesc: `توضیح کامل ${k}`, specs: { وزن: '۱۰۰ گرم' },
    stock: '5', in_stock: true, link: `https://src.example/${k}`,
    bsl_category_id: 77, ...over,
  }];
}

function profileWithDetails() {
  return {
    name: 'پروفایل تست', url: 'https://src.example/shop',
    detailSelectors: { longDesc: 'div.long' },
    bslCategoryId: 123,
    products: [prod('k1'), prod('k2')],
    productsOrder: ['k1', 'k2'],
  };
}

const CN_WITH_SHOP = () => ({
  basalam: {
    vendor_id: 9001, token: 'tok-1', shop_name: 'غرفه تست',
    preparation_days: 3, stock: 10, send_shop_ids: [9001],
    delay_ms: 1, retry_delay_ms: 1,
  },
});
const CN_NO_TOKEN = () => ({
  basalam: { vendor_id: 9001, token: '', delay_ms: 1, retry_delay_ms: 1 },
});

test('v10.822 static guards: lane system wired in send + handlers', () => {
  assert.ok(sendMjs.includes('export function bslQueueProductsForLane'), 'strip helper');
  assert.ok(sendMjs.includes('lane: _enqueueLane, with_details:'), 'enqueue stamps lane');
  assert.ok(sendMjs.includes('async addBslQueueFromPost'), 'bsl_queue_add port');
  assert.ok(sendMjs.includes('async startNextBslInLane'), 'start_next port');
  assert.ok(sendMjs.includes('async kickBslLanes'), 'lane kick port');
  assert.ok(sendMjs.includes('urgent_inquiry_reports'), 'lane3 reports in status');
  assert.ok(sendMjs.includes("'bsl_progress_fast.json'"), 'per-lane progress files');
  assert.ok(syncHandlersMjs.includes("q.has('bsl_queue_add')"), 'POST bsl_queue_add routed');
  assert.ok(syncHandlersMjs.includes('startNextBslInLane'), 'start_next lane routed');
  assert.ok(syncHandlersMjs.includes('restartBslQueueRow'), 'restart_server routed');
  assert.ok(syncHandlersMjs.includes('cancelBslQueueRow'), 'cancel routed');
  assert.ok(settingsAdminMjs.includes("sendOpts.lane = 'reconcile'"), 'equalize targets lane 4');
  assert.equal(BSL_LANE_PROGRESS_FILES.fast, 'bsl_progress_fast.json');
  assert.equal(BSL_LANE_PROGRESS_FILES.legacy, 'bsl_progress.json');
});

test('v10.822 lane name/requested mapping (PHP parity)', () => {
  assert.equal(bslRequestedProfileLane('2'), 'detail');
  assert.equal(bslRequestedProfileLane('lane2'), 'detail');
  assert.equal(bslRequestedProfileLane('DETAIL'), 'detail');
  assert.equal(bslRequestedProfileLane('3'), 'urgent');
  assert.equal(bslRequestedProfileLane('lane_3'), 'urgent');
  assert.equal(bslRequestedProfileLane('4'), 'reconcile');
  assert.equal(bslRequestedProfileLane('equalize'), 'reconcile');
  assert.equal(bslRequestedProfileLane('legacy'), 'fast');
  assert.equal(bslRequestedProfileLane(''), 'fast');
  assert.equal(bslRequestedProfileLane(undefined), 'fast');
  assert.equal(bslNormalizeProfileLane('Urgent'), 'urgent');
  assert.equal(bslNormalizeProfileLane('whatever'), 'legacy');
  assert.equal(bslPublicLaneName('urgent'), 'lane_3');
  assert.equal(bslPublicLaneName('reconcile'), 'lane_4');
  assert.equal(bslPublicLaneName('detail'), 'lane_2');
  assert.equal(bslPublicLaneName('fast'), 'lane_1');
});

test('v10.822 fast lane strips payload to list basics only; detail untouched', () => {
  const input = [{
    key: 'k1', _profile_key: 'p', title: 't', name: 'n', final_price: '5', price: '100', price_unit: 'toman',
    image: 'main.jpg', list_image: 'list.jpg', _list_image: 'list2.jpg',
    images: ['list.jpg', 'gal.jpg'], images_count: 2, bsl_category_id: 9,
    link: 'https://x/1', stock: '3', in_stock: true,
    long_desc: 'LONG', short_desc: 'SHORT', specs: '{"a":1}', sku: 'SKU1', weight: '10',
  }];
  const fast = bslQueueProductsForLane(input, 'fast');
  assert.equal(fast[0].image, 'list.jpg');
  assert.deepEqual(fast[0].images, ['list.jpg']);
  assert.equal(fast[0].images_count, 1);
  assert.equal(fast[0].long_desc, undefined);
  assert.equal(fast[0].specs, undefined);
  assert.equal(fast[0].sku, undefined);
  assert.equal(fast[0].bsl_category_id, 9);
  const detail = bslQueueProductsForLane(input, 'detail');
  assert.equal(detail[0].long_desc, 'LONG');
  assert.equal(detail[0].image, 'main.jpg');
});

test('v10.822 parallel lane budget shares (PHP v10.568/v10.723 vectors)', () => {
  for (let b = 2; b <= 8; b++) {
    const f = bslParallelLaneBudget(b, 'fast', true);
    const d = bslParallelLaneBudget(b, 'detail', true);
    assert.ok(f >= 1 && d >= 1 && f + d === b, `budget ${b} split ${f}+${d}`);
  }
  assert.equal(bslParallelLaneBudget(1, 'fast', true), 1);
  assert.equal(bslParallelLaneBudget(1, 'detail', true), 1);
  assert.equal(bslParallelLaneBudget(4, 'legacy', true), 4);
  assert.equal(bslParallelLaneBudget(4, 'fast', false, false), 4);
  assert.equal(bslParallelLaneBudget(4, 'urgent', false, true), 4);
  assert.equal(bslParallelLaneBudget(4, 'fast', false, true), 1);
  assert.equal(bslParallelLaneBudget(6, 'reconcile', true, false), 2);
  assert.equal(bslParallelLaneBudget(6, 'reconcile', true, true), 1);
});

test('v10.822 detail summary + periodic balanced lane', () => {
  const prof = profileWithDetails();
  const summary = extractProfileDetailSummary(prof);
  assert.equal(summary.enabled, true);
  assert.equal(summary.selector_count, 1);
  assert.equal(summary.total, 2);
  assert.equal(summary.detailed, 2);
  assert.equal(extractProfileHasAnyDetailData(summary), true);
  assert.equal(extractProfileHasAnyDetailData({ enabled: true, total: 3, detailed: 0 }), false);

  const empty = bslPeriodicBalancedLane([], prof, 'pa', true);
  assert.equal(empty.lane, 'detail', 'lane 2 wins the tie');
  const withDetailBusy = bslPeriodicBalancedLane(
    [{ id: 'x1', status: 'waiting', lane: 'detail', profile_key: 'other' }], prof, 'pb', true);
  assert.equal(withDetailBusy.lane, 'fast');
  const sticky = bslPeriodicBalancedLane(
    [{ id: 'x2', status: 'waiting', lane: 'fast', profile_key: 'pa', with_details: false }], prof, 'pa', true);
  assert.equal(sticky.lane, 'fast');
  assert.equal(sticky.eligible_detail, false);
});

test('v10.822 enqueueSends stamps lanes, strips lane 1, balances periodic, lane 4 persists flag', async () => {
  const { dir, store, svc } = tmpStore();
  try {
    await store.saveConnections(CN_WITH_SHOP());
    const prof = profileWithDetails();
    await store.saveProfiles({ pa: prof, pb: profileWithDetails() });
    const cn = await store.loadConnections();

    // manual lane 2 (detail): full payload kept
    const d = await svc.enqueueSends('pa', prof, cn, { trigger: 'manual_sync', target: 'bsl', lane: 'detail' });
    assert.equal(d.bsl, true);
    assert.equal(d.lane, 'detail');
    let q = await svc.readQueue('bsl');
    let row = q.entries.find((e) => e.lane === 'detail');
    assert.ok(row, 'detail entry exists');
    assert.equal(row.with_details, true);
    let items = await store.readJsonRaw(row.products_file);
    assert.ok(items.length && String(items[0].long_desc || '').includes('توضیح کامل'), 'detail payload unstripped');

    // manual default lane 1 (fast): payload stripped at enqueue time
    const f = await svc.enqueueSends('pb', prof, cn, { trigger: 'manual_sync', target: 'bsl' });
    assert.equal(f.lane, 'fast');
    q = await svc.readQueue('bsl');
    row = q.entries.find((e) => e.lane === 'fast');
    assert.ok(row, 'fast entry exists');
    assert.equal(row.with_details, false);
    items = await store.readJsonRaw(row.products_file);
    assert.equal(items[0].long_desc, undefined);
    assert.deepEqual(items[0].images, ['https://img.example/list.jpg']);
    assert.equal(items[0].images_count, 1);

    // cell equalize defaults into lane 4 and persists parallel_profile_lanes
    const eq = await svc.enqueueSends('pb', prof, cn, { trigger: 'cell_equalize', target: 'bsl', allow_parallel: true, bsl_vendor_id: 9001 });
    assert.equal(eq.lane, 'reconcile');
    const cnAfter = await store.loadConnections();
    assert.equal(cnAfter.basalam.parallel_profile_lanes, true);

    // periodic: fresh store queue — first profile balances to lane 2, second to lane 1
    await store.writeJson('bsl_queue.json', { entries: [] });
    const p1 = await svc.enqueueSends('pa', prof, cn, { trigger: 'periodic_sync', target: 'bsl' });
    const p2 = await svc.enqueueSends('pb', prof, cn, { trigger: 'periodic_sync', target: 'bsl' });
    assert.equal(p1.lane, 'detail');
    assert.equal(p2.lane, 'fast');
    // periodic again for pa: existing waiting row wins, no duplicate
    const before = (await svc.readQueue('bsl')).entries.length;
    const p1again = await svc.enqueueSends('pa', prof, cn, { trigger: 'periodic_sync', target: 'bsl' });
    assert.equal(p1again.bsl_existing, true);
    assert.equal((await svc.readQueue('bsl')).entries.length, before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('v10.822 addBslQueueFromPost: detail gates, lane 1 strip, ownership + dedup guards', async () => {
  const { dir, store, svc } = tmpStore();
  try {
    await store.saveConnections(CN_NO_TOKEN());
    const withDet = profileWithDetails();
    const noDet = { name: 'بدون جزئیات', url: 'https://src.example/nodet', products: [prod('n1')], productsOrder: ['n1'] };
    await store.saveProfiles({ pd: withDet, pn: noDet });

    // lane 2 gate: profile without detail selectors is refused
    const gated = await svc.addBslQueueFromPost({
      queue_id: 'qgate', profile_key: 'pn', profile_lane: 'detail',
      from_profile: '1', title_suffix: '', category_id: '5',
    });
    assert.equal(gated.ok, false);
    assert.equal(gated.code, 'detail_selectors_missing');

    // lane 2 happy path (no token shops -> fallback entry, runner errors out instantly)
    const det = await svc.addBslQueueFromPost({
      queue_id: 'qdet', profile_key: 'pd', profile_lane: 'detail',
      from_profile: '1', title_suffix: '', category_id: '123',
      start_immediately: '1', delay_ms: '1', retry_delay_ms: '1',
    });
    assert.equal(det.ok, true, JSON.stringify(det));
    assert.equal(det.lane, 'detail');
    let q = await svc.readQueue('bsl');
    let row = q.entries.find((e) => e.id === 'qdet');
    assert.ok(row, 'detail row queued');
    assert.equal(row.lane, 'detail');
    assert.equal(row.with_details, true);
    assert.equal(row.detail_summary.enabled, true);
    let items = await store.readJsonRaw('bsl_queue_products_qdet.json');
    assert.ok(String(items[0].long_desc || '').includes('توضیح کامل'), 'lane 2 keeps details');

    // lane 1 via POST strips the payload file
    const fast = await svc.addBslQueueFromPost({
      queue_id: 'qfast', profile_key: 'pd', profile_lane: 'fast',
      from_profile: '1', title_suffix: '', category_id: '123', start_immediately: '0',
    });
    assert.equal(fast.ok, true, JSON.stringify(fast));
    assert.equal(fast.lane, 'fast');
    items = await store.readJsonRaw('bsl_queue_products_qfast.json');
    assert.equal(items[0].long_desc, undefined);
    assert.equal(items[0].image, 'https://img.example/list.jpg');

    // cross-lane ownership: pd already owns a waiting fast row -> lane 2 add refused
    // (seeded directly under a fresh id after the kicked qfast runner settles)
    for (let i = 0; i < 100; i++) {
      const qq = await svc.readQueue('bsl');
      const cur = qq.entries.find((e) => e.id === 'qfast');
      if (!cur || cur.status === 'done' || cur.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    await store.writeJson('bsl_queue.json', {
      entries: [{ id: 'qseed', status: 'waiting', lane: 'fast', profile_key: 'pd', products_file: 'bsl_queue_products_qfast.json', total: 2, config: {} }],
    });
    const clash = await svc.addBslQueueFromPost({
      queue_id: 'qclash', profile_key: 'pd', profile_lane: 'detail',
      from_profile: '1', title_suffix: '', category_id: '123',
    });
    assert.equal(clash.ok, false);
    assert.equal(clash.code, 'profile_owned_by_other_lane');
    assert.equal(clash.owner_lane, 'lane_1');

    // dedup: same-profile waiting row blocks a fresh fast add
    const dup = await svc.addBslQueueFromPost({
      queue_id: 'qdup', profile_key: 'pd', profile_lane: 'fast',
      from_profile: '1', title_suffix: '', category_id: '123',
    });
    assert.equal(dup.ok, false);
    assert.equal(dup.duplicate, true);
    // let any kicked background runner settle before removing the temp dir
    await new Promise((r) => setTimeout(r, 120));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('v10.822 startNextBslInLane picks only the requested lane; status carries lane-3 reports', async () => {
  const { dir, store, svc } = tmpStore();
  try {
    await store.saveConnections({ basalam: { vendor_id: 9001, token: '', parallel_profile_lanes: true, delay_ms: 1, retry_delay_ms: 1 } });
    await store.writeJson('bsl_queue.json', {
      entries: [
        { id: 'fast1', status: 'waiting', lane: 'fast', profile_key: 'pa', products_file: 'x1.json', total: 1, config: {} },
        { id: 'det1', status: 'waiting', lane: 'detail', profile_key: 'pb', products_file: 'x2.json', total: 1, config: {} },
      ],
    });
    await store.writeJson('.s4-urgent-inquiry-state.json', {
      inquiry_reports: [{ at: 1, kind: 'chat' }, { at: 2, kind: 'order' }],
    });

    const dNext = await svc.startNextBslInLane('detail');
    assert.equal(dNext.ok, true);
    assert.equal(dNext.next_id, 'det1');
    assert.equal(dNext.lane, 'detail');

    const fNext = await svc.startNextBslInLane('fast');
    assert.equal(fNext.next_id, 'fast1');

    const status = await svc.queueStatusPayload('bsl');
    assert.equal(status.entries.length, 2);
    assert.equal(status.urgent_inquiry_reports.length, 2);
    assert.equal(status.urgent_inquiry_reports[0].kind, 'order', 'newest first');

    // poll resolves progress by queue lane
    const poll = await svc.pollPayload('bsl', 'det1');
    assert.equal(poll.lane, 'detail');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
