// Behaviour-compatible port of scraper4.php build_page_url_custom()
// (via pythonanywhere/scraper4_port/compat/pagination.py).
// The legacy URL-construction quirks (query handling, path-marker
// templates, /page/N cleanup) are preserved intentionally.

export const QUERY_PAGE = 'query_page';
export const QUERY_CUSTOM = 'query_custom';
export const PATH_PATTERN = 'path_pattern';
export const FULL_PATTERN = 'full_pattern';
export const NEXT_SELECTOR = 'next_selector';

const KINDS = new Set([QUERY_PAGE, QUERY_CUSTOM, PATH_PATTERN, FULL_PATTERN, NEXT_SELECTOR]);
export function normalizeKind(kind) {
  return KINDS.has(kind) ? kind : QUERY_PAGE;
}

/** The subset of PHP parse_url fields used by the original function. */
function phpParts(url) {
  const text = String(url ?? '');
  // scheme://authority/path?query#fragment — also allows relative paths.
  const m = text.match(/^(?:([A-Za-z][A-Za-z0-9+.-]*):)?(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#.*)?$/);
  if (!m) return null;
  const [, scheme, authorityRaw, path, query] = m;
  if (authorityRaw && /\s/.test(authorityRaw)) return null;
  let host = null;
  if (authorityRaw) {
    const authority = authorityRaw.slice(authorityRaw.lastIndexOf('@') + 1);
    if (authority.startsWith('[') && authority.includes(']')) {
      host = authority.slice(0, authority.indexOf(']') + 1) || null;
    } else if (authority.includes(':') && /^\d+$/.test(authority.slice(authority.lastIndexOf(':') + 1))) {
      // PHP's parse_url drops the port here, which breaks origins on
      // non-standard ports; keeping host:port is identical for every
      // default-port URL and strictly more correct otherwise.
      host = authority || null;
    } else {
      host = authority || null;
    }
  }
  return { scheme: scheme || null, host, path: path || null, query: query || null };
}

/** parse_str() semantics used by the original: last scalar wins, '.' and ' ' in keys become '_'. */
function phpQuery(query) {
  const result = new Map();
  if (!query) return result;
  for (const pair of String(query).split('&')) {
    if (pair === '') continue;
    const eq = pair.indexOf('=');
    const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
    const rawVal = eq >= 0 ? pair.slice(eq + 1) : '';
    const key = phpUrldecode(rawKey).replace(/\./g, '_').replace(/ /g, '_');
    result.set(key, phpUrldecode(rawVal));
  }
  return result;
}

export function phpUrldecode(text) {
  const spaced = String(text).replace(/\+/g, ' ');
  try {
    return decodeURIComponent(spaced);
  } catch {
    return spaced.replace(/%([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }
}

/** PHP urlencode(): space -> '+', everything except [A-Za-z0-9-_.] percent-encoded. */
export function phpUrlencode(text) {
  return encodeURIComponent(String(text))
    .replace(/%20/g, '+')
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function buildQueryString(query) {
  return [...query.entries()].map(([k, v]) => `${phpUrlencode(k)}=${phpUrlencode(v)}`).join('&');
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildPageUrlCustom(currentUrl, baseUrl, page, kind = QUERY_PAGE, value = '') {
  const pageNum = parseInt(page, 10) || 0;
  const k = normalizeKind(kind);
  const val = value == null ? '' : String(value);

  if (k === QUERY_CUSTOM) {
    const param = val || 'paged';
    const parts = phpParts(currentUrl);
    if (!parts) return String(currentUrl ?? '');
    const base = `${parts.scheme || 'https'}://${parts.host || ''}${parts.path || '/'}`;
    const query = phpQuery(parts.query || '');
    query.set(param, String(pageNum));
    return base + '?' + buildQueryString(query);
  }

  if (k === PATH_PATTERN) {
    const pattern = val !== '' ? val : '/page/{page}/';
    const replacement = pattern.replaceAll('{page}', String(pageNum));
    const parts = phpParts(baseUrl) || {};
    const root = `${parts.scheme || 'https'}://${parts.host || ''}`;
    let basePath = ((parts.path || '/') + '').replace(/\/+$/, '');
    const tokenPos = pattern.indexOf('{page}');
    if (tokenPos >= 0) {
      const prefix = pattern.slice(0, tokenPos);
      const suffixRaw = pattern.slice(tokenPos + 6);
      if (prefix) {
        const suffixTrim = suffixRaw.replace(/\/+$/, '');
        let suffixPart = suffixTrim ? escapeRegExp(suffixTrim) : '';
        if (suffixRaw === '' || suffixRaw.endsWith('/')) suffixPart += '/?';
        basePath = basePath.replace(new RegExp(escapeRegExp(prefix) + '\\d+' + suffixPart + '$', 'i'), '');
      }
    }
    basePath = basePath.replace(/\/page\/\d+\/?$/i, '').replace(/\/+$/, '');
    if (basePath === '' && replacement && !replacement.startsWith('/')) basePath = '/';
    return root + basePath + replacement;
  }

  if (k === FULL_PATTERN) {
    return val.replaceAll('{page}', String(pageNum));
  }

  const parts = phpParts(currentUrl);
  if (!parts) return String(currentUrl ?? '');
  const base = `${parts.scheme || 'https'}://${parts.host || ''}${parts.path || '/'}`;
  const query = phpQuery(parts.query || '');
  query.set('page', String(pageNum));
  return base + '?' + buildQueryString(query);
}
