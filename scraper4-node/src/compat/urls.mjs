// URL helpers preserving scraper4.php's intentionally simple rules
// (via pythonanywhere/scraper4_port/compat/urls.py).
import { md5hex } from './productKey.mjs';
import { htmlUnescape } from './text.mjs';

export function normalizeInputUrl(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  // PHP's source first accepts FILTER_VALIDATE_URL, then percent-encodes
  // only non-ASCII/space/control bytes. Printable ASCII (incl. existing
  // '%') is left untouched.
  let valid = false;
  try {
    const parsed = new URL(text);
    valid =
      /^[A-Za-z][A-Za-z0-9+.-]*$/.test(parsed.protocol.replace(/:$/, '')) &&
      Boolean(parsed.hostname) &&
      /^[\x21-\x7e]*$/.test(text);
  } catch {
    valid = false;
  }
  if (valid) return text;
  return text.replace(/[^\x21-\x7e]/g, (ch) => {
    // percent-encode the UTF-8 bytes of this single character
    return [...new TextEncoder().encode(ch)]
      .map((b) => '%' + b.toString(16).toUpperCase().padStart(2, '0'))
      .join('');
  });
}

function splitBase(base) {
  const text = String(base ?? '');
  const m = text.match(/^(?:([A-Za-z][A-Za-z0-9+.-]*):)?(?:\/\/([^/?#]*))?([^?#]*)/);
  if (!m) return null;
  const [, scheme, authorityRaw, path] = m;
  if (!authorityRaw) return null;
  const authority = authorityRaw.slice(authorityRaw.lastIndexOf('@') + 1);
  let host;
  let portSuffix = '';
  if (authority.startsWith('[') && authority.includes(']')) {
    const close = authority.indexOf(']');
    host = authority.slice(0, close + 1);
    portSuffix = authority.slice(close + 1);
  } else if ((authority.match(/:/g) || []).length === 1) {
    const idx = authority.lastIndexOf(':');
    const portText = authority.slice(idx + 1);
    if (/^\d+$/.test(portText)) {
      host = authority.slice(0, idx);
      portSuffix = ':' + portText;
    } else {
      host = authority;
    }
  } else {
    host = authority;
  }
  if (!host) return null;
  return { scheme: scheme || 'https', host, portSuffix, path: path || '/' };
}

export function makeAbsoluteUrl(value, base) {
  const text = htmlUnescape(String(value ?? '').trim());
  if (!text || /^(data:|javascript:|#)/i.test(text)) return '';
  if (/^https?:\/\//i.test(text)) return text;
  if (text.startsWith('//')) {
    let scheme = 'https';
    try {
      scheme = new URL(String(base ?? '')).protocol.replace(/:$/, '') || 'https';
    } catch {
      scheme = 'https';
    }
    return `${scheme}:${text}`;
  }
  const bp = splitBase(base);
  if (!bp) return text;
  const root = `${bp.scheme}://${bp.host}${bp.portSuffix}`;
  if (text.startsWith('/')) return root + text;
  const directory = (bp.path || '/').replace(/\/[^/]*$/, '/');
  return root + directory + text;
}

export function urlIsImage(value) {
  const text = String(value ?? '').trim();
  if (!text) return false;
  if (/^(data:|blob:|javascript:|#)/i.test(text)) return false;
  return !/(placeholder|spacer|transparent|loading|no-?image|blank\.|1x1)/i.test(text);
}

export function profileKey(value) {
  const normalized = normalizeInputUrl(value);
  let host = '';
  let path = '/';
  try {
    const parsed = new URL(normalized);
    host = (parsed.hostname || '').toLowerCase();
    path = parsed.pathname || '/';
  } catch {
    host = '';
    path = '';
  }
  if (!host) return md5hex(normalized);
  let clean = path.replace(/^\/+/, '').replace(/\/+$/, '');
  clean = clean.replace(/\/page\/\d+\/?$/i, '');
  clean = clean.replace(/\.(html|htm|php)$/i, '');
  const suffix = clean.replace(/[^a-z0-9]+/gi, '_');
  return host + (suffix ? '_' + suffix : '');
}
