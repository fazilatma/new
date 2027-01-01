// v10.811 — the live extraction progress box («باکس پیشرفت زنده»)
// above the extraction queue rows only appeared when the run was
// started from the same browser tab (openExtractPanel). Background
// runs (cron/watchdog/auto-resume, another tab) and the second
// stage after a stage-1 completion never brought the box back:
// applyExtractProgress/poll never un-hid it, the watcher stopped
// on `done`, and queue refreshes never re-armed either. Now the
// queue refresh self-heals (running/waiting row => ensure UI +
// watcher), running payloads always un-hide the box, the panel
// skeleton is shared via ensureExtractProgressUi (no tab switch),
// and the SSE done handler re-checks the queue immediately.
// Node + PHP UI parity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.mjs';

test('v10.811 static guards: self-healing live box (Node + PHP)', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const php = await readFile(new URL('../../scraper4.php', import.meta.url), 'utf8');

  for (const [name, src] of [['node', html], ['php', php]]) {
    assert.ok(src.includes('function ensureExtractProgressUi'), `${name}: ensure helper`);
    assert.ok(src.includes('function extractPanelSkeleton'), `${name}: shared skeleton`);
    assert.equal(src.split('panel.innerHTML=extractPanelSkeleton(title);').length - 1, 2, `${name}: skeleton reused by ensure + openExtractPanel`);
    // self-heal lives inside refreshExtractQueue, after the live-indicator update
    const rq = src.indexOf('function refreshExtractQueue()');
    const heal = src.indexOf("ensureExtractProgressUi();", rq);
    const sched = src.indexOf('exqSchedule(active?3000:15000);', rq);
    assert.ok(rq > 0 && heal > rq && sched > heal, `${name}: queue refresh self-heals before scheduling`);
    assert.ok(src.includes("entries.some(e=>e.status==='running'||e.status==='waiting')"), `${name}: active-row trigger`);
    assert.ok(src.includes('if(running&&!done){try{ensureExtractProgressUi();}catch(_){}}'), `${name}: running payload un-hides box`);
  }

  // Node-only SSE path: done re-checks the queue right away
  assert.ok(html.includes('if(extractProgressEs===es)extractProgressEs=null;refreshExtractQueue();pollExtractProgress();'), 'node SSE done handler refreshes queue');
  // Node watcher restart is guarded against churn (ES or poll timer alive)
  assert.ok(html.includes('if(!extractProgressEs&&!extractPollTimer){try{watchExtractProgress();}catch(_){}}'), 'node watcher restart guarded');
  assert.ok(php.includes('if(!extractPollTimer){try{watchExtractProgress();}catch(_){}}'), 'php watcher restart guarded');

  assert.match(html, /\{v:'10\.811'/);
  assert.ok(php.includes("const APP_VERSION = '10.850';"), 'php version 10.811');
  assert.ok(php.includes("{v:'10.811'"), 'php changelog entry');
  assert.ok(php.includes("$add('10.811'"), 'php self-audit entry');
});

test('v10.811 served admin page carries the self-heal wiring', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 's4-v1111-'));
  const server = createServer({ dataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const res = await fetch(`${base}/admin`);
    const text = await res.text();
    assert.ok(text.includes('function ensureExtractProgressUi'), 'admin page has ensure helper');
    assert.ok(text.includes('extractPanelSkeleton'), 'admin page has shared skeleton');
  } finally {
    await new Promise((r) => server.close(r));
    await rm(dataDir, { recursive: true, force: true });
  }
});
