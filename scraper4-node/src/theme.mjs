// Server-side colour-theme mapping — port of scraper4.php:
// app_theme_base_colors(), app_theme_hex2hsl(), app_theme_hsl2hex(),
// app_theme_is_neutral(), app_theme_map(), app_theme_color(), app_theme_swatches().
// In the PHP app this ran as an output-buffer filter (strtr) keyed by the
// `scraper_theme` cookie; here it is applied to the preserved HTML at
// serve time with the same semantics (longest base colour first).
import { BASE_COLORS, THEMES } from './theme-data.mjs';

export const THEME_COOKIE = 'scraper_theme';
export const THEME_DEFAULT = 'ocean';

export function hex2hsl(hex) {
  const h = String(hex).replace(/^#/, '');
  const alpha = h.length === 8 ? h.slice(6) : '';
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const lum = (mx + mn) / 2;
  if (mx - mn < 1e-9) return [0, 0, lum, alpha];
  const sat = lum > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn);
  let hue;
  if (mx === r) hue = (((g - b) / (mx - mn)) % 6) * 60;
  else if (mx === g) hue = (((b - r) / (mx - mn)) + 2) * 60;
  else hue = (((r - g) / (mx - mn)) + 4) * 60;
  return [hue < 0 ? hue + 360 : hue, sat, lum, alpha];
}

export function hsl2hex(hue, sat, lum, alpha = '') {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.min(1, Math.max(0, sat));
  const l = Math.min(1, Math.max(0, lum));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb;
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  const hex = (v) => Math.floor(v * 255 + 0.5).toString(16).padStart(2, '0');
  return '#' + rgb.map((v) => hex(v + m)).join('') + alpha;
}

export function isNeutral(hue, sat) {
  return sat < 0.1 || (hue >= 200 && hue <= 240 && sat <= 0.55);
}

/** Map of base colour -> themed colour. Empty for the default theme. */
export function themeMap(key) {
  const theme = THEMES[key];
  if (!theme || key === THEME_DEFAULT) return new Map();
  const map = new Map();
  for (const hex of BASE_COLORS) {
    const [h, s, l, a] = hex2hsl(hex);
    const neutral = isNeutral(h, s);
    const newHue = neutral ? Number(theme.nHue) : h + Number(theme.aRot);
    const newSat = neutral ? s * Number(theme.nSat) : s * Number(theme.aSat);
    let newLum = l;
    if (neutral && l <= 0.45) newLum = Math.max(0.02, l + Number(theme.nLift));
    const mapped = hsl2hex(newHue, newSat, newLum, a);
    if (mapped !== hex) map.set(hex, mapped);
  }
  return map;
}

export function themeColor(key, hex) {
  return themeMap(key).get(hex) ?? hex;
}

/** Three swatch colours as rgb() strings — same values the PHP template prints. */
export function themeSwatches(key) {
  return ['#0f172a', '#1e293b', '#3b82f6'].map((color) => {
    const mapped = themeColor(key, color).replace(/^#/, '');
    return `rgb(${parseInt(mapped.slice(0, 2), 16)},${parseInt(mapped.slice(2, 4), 16)},${parseInt(mapped.slice(4, 6), 16)})`;
  });
}

export function isValidTheme(key) {
  return Object.prototype.hasOwnProperty.call(THEMES, key);
}

/**
 * Apply the theme colour mapping to an HTML string, longest keys first
 * (PHP used strtr with a single left-to-right pass; splitting on the
 * alternation of all base colours gives the same one-pass result and
 * never re-scans replacement text).
 */
export function applyThemeToHtml(html, key) {
  const map = themeMap(key);
  if (!map.size) return html;
  const keys = [...map.keys()].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
  return html.replace(pattern, (matched) => map.get(matched.toLowerCase()) ?? matched);
}

export function themeFromCookieHeader(cookieHeader) {
  const match = String(cookieHeader ?? '').match(new RegExp(`(?:^|;\\s*)${THEME_COOKIE}=([^;]*)`));
  if (!match) return THEME_DEFAULT;
  let value = match[1];
  try {
    value = decodeURIComponent(value);
  } catch {
    /* keep raw */
  }
  return isValidTheme(value) ? value : THEME_DEFAULT;
}
