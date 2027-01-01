// v10.822 — pages migration completed for every profile.
// The v10.792 one-time migration only converted an explicit
// `pages: 10`. Profiles with NO pages field (which the panel renders
// as the legacy default 10) and profiles saved with the UI default
// after the marker was written stayed capped at 10 pages forever —
// "links 2-4 not migrated". The scan now runs on every boot:
// missing/10 -> unlimited (0), stamped per profile so a deliberate
// pages=10 set afterwards is preserved.
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createStore } from '../src/store.mjs';

const storeMjs = readFileSync(new URL('../src/store.mjs', import.meta.url), 'utf8');
const serverMjs = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');

test('v10.822 static guards: boot scan + stamp (Node) and PHP mirror', () => {
  assert.ok(storeMjs.includes('profile._pagesV792Migrated === true'), 'node per-profile stamp gate');
  assert.ok(storeMjs.includes("scanned: 'v10.849'"), 'node marker records the scan');
  assert.ok(serverMjs.includes('server.store.migrateLegacyDefaultPagesOnce()'), 'boot runs the scan');
  assert.ok(php.includes('function s4MigrateLegacyDefaultPages(array $profiles): array'), 'php mirror fn');
  assert.ok(php.includes('return s4MigrateLegacyDefaultPages($data);'), 'php loadProfiles hook');
  assert.ok(php.includes("const APP_VERSION = '10.849';"), 'php version parity');
});

test('v10.822 scan migrates missing/10, stamps everything, preserves deliberate 10', async () => {
  const dir = mkdtempSync(join(tmpdir(), 's4-v1122-'));
  try {
    const st = createStore(dir);
    await st.saveProfiles({
      a: { url: 'https://a.example/shop', pages: 10, products: [] },
      b: { url: 'https://b.example/shop', pages: '10', products: [] },
      c: { url: 'https://c.example/shop', products: [] },
      d: { url: 'https://d.example/shop', pages: 60, products: [] },
      e: { url: 'https://e.example/shop', pages: 0, products: [] },
      f: { url: 'https://f.example/shop', pages: 10, _pagesV792Migrated: true, products: [] },
    });
    // pre-existing v10.792 marker from an earlier era must not skip the scan
    await st.writeJson('pages_unlimited_migration.json', { done: true, at: 1, migrated: 7 });

    const first = await st.migrateLegacyDefaultPagesOnce();
    assert.equal(first.migrated, 3, 'a, b, c migrate');
    assert.equal(first.stamped, 5, 'a-e get stamped (f already stamped)');
    let profiles = await st.loadProfiles();
    assert.equal(profiles.a.pages, 0);
    assert.equal(profiles.b.pages, 0);
    assert.equal(profiles.c.pages, 0);
    assert.equal(profiles.d.pages, 60);
    assert.equal(profiles.e.pages, 0);
    assert.equal(profiles.f.pages, 10, 'already-stamped deliberate 10 preserved');
    assert.equal(profiles.a._pagesV792Migrated, true);
    const marker = await st.readJsonRaw('pages_unlimited_migration.json');
    assert.equal(marker.migrated, 10, 'cumulative count keeps the old 7 + 3 new');
    assert.equal(marker.scanned, 'v10.849');

    // idempotent: a second boot scan changes nothing
    const second = await st.migrateLegacyDefaultPagesOnce();
    assert.equal(second.migrated, 0);
    assert.equal(second.stamped, 0);

    // deliberate pages=10 on a stamped profile survives; a NEW profile
    // saved afterwards with the UI-default 10 (no stamp) migrates.
    profiles = await st.loadProfiles();
    profiles.a.pages = 10;
    profiles.g = { url: 'https://g.example/shop', pages: 10, products: [] };
    await st.saveProfiles(profiles);
    const third = await st.migrateLegacyDefaultPagesOnce();
    assert.equal(third.migrated, 1, 'only the new unstamped profile migrates');
    profiles = await st.loadProfiles();
    assert.equal(profiles.a.pages, 10, 'deliberate 10 on stamped profile preserved');
    assert.equal(profiles.g.pages, 0, 'new default-10 profile migrated');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});
