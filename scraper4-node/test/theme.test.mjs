import { test } from 'node:test';
import assert from 'node:assert/strict';

import { THEMES } from '../src/theme-data.mjs';
import {
  applyThemeToHtml,
  hex2hsl,
  hsl2hex,
  themeFromCookieHeader,
  themeMap,
  themeSwatches,
} from '../src/theme.mjs';

test('theme data: 14 themes incl. default ocean and gloss skin aurora', () => {
  assert.equal(Object.keys(THEMES).length, 14);
  assert.equal(THEMES.ocean.label.includes('اقیانوس'), true);
  assert.equal(THEMES.aurora.skin, 'gloss');
});

test('hsl round-trip keeps base colours stable', () => {
  for (const hex of ['#0f172a', '#1e293b', '#3b82f6', '#22c55e', '#f59e0b']) {
    const [h, s, l, a] = hex2hsl(hex);
    assert.equal(hsl2hex(h, s, l, a), hex);
  }
});

test('default theme is identity; other themes remap accent + neutrals', () => {
  assert.equal(themeMap('ocean').size, 0);
  assert.equal(applyThemeToHtml('<p style="color:#3b82f6">x</p>', 'ocean'), '<p style="color:#3b82f6">x</p>');
  const royal = themeMap('royal');
  assert.notEqual(royal.get('#3b82f6'), '#3b82f6');
  assert.equal(applyThemeToHtml('a #3b82f6 b', 'royal'), `a ${royal.get('#3b82f6')} b`);
});

test('swatches match the rgb() shape printed by the PHP template', () => {
  for (const key of Object.keys(THEMES)) {
    for (const swatch of themeSwatches(key)) {
      assert.match(swatch, /^rgb\(\d{1,3},\d{1,3},\d{1,3}\)$/);
    }
  }
  assert.deepEqual(themeSwatches('ocean'), ['rgb(15,23,42)', 'rgb(30,41,59)', 'rgb(59,130,246)']);
});

test('extracted HTML theme cards use the same swatches as the JS port', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const key of Object.keys(THEMES)) {
    const card = html.match(new RegExp(`data-theme-card="${key}"[\\s\\S]*?</div>`));
    assert.ok(card, `theme card missing for ${key}`);
    for (const swatch of themeSwatches(key)) {
      assert.ok(card[0].includes(swatch), `${key} card missing ${swatch}`);
    }
  }
});

test('theme cookie parsing', () => {
  assert.equal(themeFromCookieHeader('scraper_theme=royal; other=1'), 'royal');
  assert.equal(themeFromCookieHeader('scraper_theme=nope'), 'ocean');
  assert.equal(themeFromCookieHeader(''), 'ocean');
  assert.equal(themeFromCookieHeader(undefined), 'ocean');
});
