// v10.796 — one active extraction-queue row per profile.
// Unit: dedupeQueueEntries winner selection + superseded closing.
// Integration: writeQueue persists at most one active row per
// profile; dedupeQueueNow cleans pre-existing duplicates once;
// ExtractService.enqueue() dedupes the same profile+phase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_VERSION,
  createExtractService,
  dedupeQueueEntries,
  queueRowIsActive,
} from '../src/extract.mjs';
import { createStore } from '../src/store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = 1_700_000_100;

function mkTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 's4-v1096-'));
}

function row(over) {
  return {
    id: `q_${Math.random().toString(36).slice(2, 10)}`,
    status: 'running',
    profile_key: 'p1',
    started_at: NOW - 1000,
    updated_at: NOW - 500,
    resumable: false,
    ...over,
  };
}

test('v10.796 version string', () => {
  assert.equal(APP_VERSION, '10.814');
});

test('queueRowIsActive covers the resumable statuses', () => {
  assert.equal(queueRowIsActive(row({ status: 'running' })), true);
  assert.equal(queueRowIsActive(row({ status: 'waiting' })), true);
  assert.equal(queueRowIsActive(row({ status: 'paused' })), true);
  assert.equal(queueRowIsActive(row({ status: 'failed', resumable: true })), true);
  assert.equal(queueRowIsActive(row({ status: 'failed', resumable: false })), false);
  assert.equal(queueRowIsActive(row({ status: 'done' })), false);
  assert.equal(queueRowIsActive(row({ status: 'cancelled' })), false);
  assert.equal(queueRowIsActive(null), false);
});

test('dedupeQueueEntries keeps the running row and supersedes the rest', () => {
  const input = [
    row({ id: 'a', status: 'paused', updated_at: NOW - 100 }),
    row({ id: 'b', status: 'running', updated_at: NOW - 9000 }),
    row({ id: 'c', status: 'waiting', updated_at: NOW - 50 }),
    row({ id: 'd', status: 'done' }),
    row({ id: 'e', profile_key: 'p2', status: 'running' }),
  ];
  const { entries, changed } = dedupeQueueEntries(input, NOW);
  assert.equal(changed, true);
  const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
  assert.equal(byId.b.status, 'running'); // running beats newer paused/waiting
  assert.equal(byId.a.status, 'failed');
  assert.equal(byId.c.status, 'failed');
  assert.match(byId.a.error, /^superseded_dedup:/);
  assert.equal(byId.a.done_at, NOW);
  assert.equal(byId.a.resumable, false);
  assert.equal(byId.d.status, 'done'); // terminal rows untouched
  assert.equal(byId.e.status, 'running'); // other profile untouched
  // clone-based: inputs not mutated
  assert.equal(input[0].status, 'paused');
});

test('dedupeQueueEntries prefers the newest row when none is running', () => {
  const input = [
    row({ id: 'old', status: 'paused', updated_at: NOW - 5000 }),
    row({ id: 'new', status: 'paused', updated_at: NOW - 10 }),
  ];
  const { entries } = dedupeQueueEntries(input, NOW);
  const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
  assert.equal(byId.new.status, 'paused');
  assert.equal(byId.old.status, 'failed');
});

test('dedupeQueueEntries is a no-op for a clean queue', () => {
  const input = [row({ id: 'a' }), row({ id: 'b', profile_key: 'p2', status: 'paused' })];
  const { entries, changed } = dedupeQueueEntries(input, NOW);
  assert.equal(changed, false);
  assert.deepEqual(entries.map((e) => e.id), ['a', 'b']);
  assert.deepEqual(dedupeQueueEntries(null, NOW), { entries: [], changed: false });
});

test('writeQueue persists at most one active row per profile', async () => {
  const dir = mkTmp();
  const store = createStore(dir);
  const worker = createExtractService(store);
  const dup = {
    id: 'q_dup_test',
    entries: [
      row({ id: 'keep', status: 'running', updated_at: NOW - 9000 }),
      row({ id: 'lose', status: 'paused', updated_at: NOW - 10 }),
    ],
  };
  await worker.writeQueue(dup);
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'extract_queue.json'), 'utf8'));
  const byId = Object.fromEntries(onDisk.entries.map((e) => [e.id, e]));
  assert.equal(byId.keep.status, 'running');
  assert.equal(byId.lose.status, 'failed');
  assert.match(byId.lose.error, /^superseded_dedup:/);
});

test('dedupeQueueNow cleans pre-existing duplicates exactly once', async () => {
  const dir = mkTmp();
  const store = createStore(dir);
  const worker = createExtractService(store);
  // Seed the file directly (bypassing writeQueue's dedupe-on-write).
  fs.writeFileSync(path.join(dir, 'extract_queue.json'), JSON.stringify({
    id: 'q_seed',
    entries: [
      row({ id: 'r1', status: 'running', updated_at: NOW - 9999 }),
      row({ id: 'r2', status: 'paused', updated_at: NOW - 5 }),
      row({ id: 'r3', status: 'failed', resumable: true, updated_at: NOW - 5000 }),
    ],
  }));
  const first = await worker.dedupeQueueNow();
  assert.equal(first.changed, true);
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'extract_queue.json'), 'utf8'));
  const active = onDisk.entries.filter((e) => queueRowIsActive(e));
  assert.equal(active.length, 1);
  assert.equal(active[0].id, 'r1');
  const second = await worker.dedupeQueueNow();
  assert.equal(second.changed, false);
});

test('worker.enqueue() dedupes the same profile+phase in the pending list', () => {
  const dir = mkTmp();
  const store = createStore(dir);
  const worker = createExtractService(store);
  // Keep the pump from starting real work.
  worker.pump = () => {};
  const a = worker.enqueue({ profileKey: 'p1', phase: 'all', queueId: 'q1' });
  const b = worker.enqueue({ profileKey: 'p1', phase: 'all', queueId: 'q2' });
  const c = worker.enqueue({ profileKey: 'p1', phase: 'detail', queueId: 'q3' });
  const d = worker.enqueue({ profileKey: 'p2', phase: 'all', queueId: 'q4' });
  assert.equal(a.deduped, undefined);
  assert.equal(b.deduped, true);
  assert.equal(b.queue_id, 'q1');
  assert.equal(c.deduped, undefined);
  assert.equal(d.deduped, undefined);
  assert.equal(worker.jobs.length, 3);
});

test('index.html carries the current changelog entry', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.match(html, /v10\.814/);
  assert.match(html, /const S4_LOADED_VERSION='10\.814';/);
  assert.match(html, /\{v:'10\.814'/);
});
