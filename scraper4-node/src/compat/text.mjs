// Unicode/text/price helpers — port of scraper4.php helpers
// (via pythonanywhere/scraper4_port/compat/text.py, based on PHP v10.599).

const DIGIT_MAP = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

export function persianToEnglish(value) {
  return String(value ?? '').replace(/[۰-۹٠-٩]/g, (c) => DIGIT_MAP[c] ?? c);
}

const NAMED_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  'hellip': '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»',
};

export function htmlUnescape(text) {
  return String(text ?? '').replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g,
    (whole, body) => {
      if (body.startsWith('#x') || body.startsWith('#X')) {
        const code = parseInt(body.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      if (body.startsWith('#')) {
        const code = parseInt(body.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, body)
        ? NAMED_ENTITIES[body]
        : whole;
    },
  );
}

export function normalizeText(value) {
  return htmlUnescape(String(value ?? '')).replace(/\s+/g, ' ').trim();
}

export function normalizeHtml(value) {
  const cleaned = String(value ?? '')
    .replace(/<script[^>]*>.*?<\/script>/gis, '')
    .replace(/<style[^>]*>.*?<\/style>/gis, '');
  return htmlUnescape(cleaned).replace(/\s+/g, ' ').trim();
}

const DIGITS = '[0-9۰-۹٠-٩]';
const CURRENCIES = '£|\\$|€|¥|₽|₺|₹|﷼|USD|EUR|GBP|AED|TRY|CAD|AUD|CHF|JPY|CNY';

export function extractPrice(value) {
  const text = normalizeText(value);
  if (!text) return '';
  const sep = '[,،٬\\s]';

  // Iranian currency labels take precedence; the match with the most
  // numeric digits wins (same rule as the source PHP function).
  const localPattern = new RegExp(`(${DIGITS}(?:${DIGITS}|${sep})*${DIGITS})\\s*(تومان|تومن|ریال|ر\\.ی)`, 'g');
  const localMatches = [...text.matchAll(localPattern)];
  if (localMatches.length) {
    const best = localMatches.reduce((a, b) =>
      (b[1].replace(/[^0-9۰-۹٠-٩]/g, '').length > a[1].replace(/[^0-9۰-۹٠-٩]/g, '').length ? b : a));
    return `${best[1].trim()} ${best[2]}`;
  }

  // Foreign currencies: symbol/code either side, decimal comma/point.
  const num = `${DIGITS}{1,3}(?:[,\\s\u202F]${DIGITS}{3})+(?:[.٫]${DIGITS}{1,2})?|${DIGITS}+(?:[.,٫]${DIGITS}{1,2})?(?!${DIGITS})`;
  const currencyPattern = new RegExp(
    `(?:(${CURRENCIES})\\s*(${num}))|(?:(${num})\\s*(${CURRENCIES}))`,
    'gi',
  );
  const candidates = [];
  for (const match of text.matchAll(currencyPattern)) {
    const symbol = match[1] || match[4] || '';
    const raw = match[2] || match[3] || '';
    if (!raw || !symbol) continue;
    let normalized = persianToEnglish(raw).replace(/٫/g, '.');
    if (!normalized.includes('.') && /,\d{1,2}$/.test(normalized)) {
      normalized = normalized.replace(/,(\d{1,2})$/, '.$1');
    }
    normalized = normalized.replace(/[,\s\u202F]/g, '');
    const amount = Number(normalized);
    if (Number.isFinite(amount) && amount > 0) {
      candidates.push([amount, normalizeText(match[0])]);
    }
  }
  if (candidates.length) {
    return candidates.reduce((a, b) => (b[0] > a[0] ? b : a))[1];
  }

  // Grouped integer candidates default to Toman in the legacy parser.
  const groupedPattern = new RegExp(`(${DIGITS}{1,3}(?:${sep}${DIGITS}{3})+)`, 'g');
  const grouped = [];
  for (const match of text.matchAll(groupedPattern)) {
    const digits = match[1].replace(/[^0-9۰-۹٠-٩]/g, '');
    if (digits.length >= 3) grouped.push([digits.length, match[1]]);
  }
  if (grouped.length) {
    return grouped.reduce((a, b) => (b[0] > a[0] ? b : a))[1].trim() + ' تومان';
  }

  const plainPattern = new RegExp(`(${DIGITS}{4,})`, 'g');
  const plain = [];
  for (const match of text.matchAll(plainPattern)) {
    const digits = persianToEnglish(match[1]);
    const amount = parseInt(digits, 10);
    if (amount >= 1000) plain.push([amount, digits.length, match[1]]);
  }
  if (plain.length) {
    return plain.reduce((a, b) => (b[0] > a[0] ? b : a))[2].trim() + ' تومان';
  }
  return '';
}

export function extractPriceNum(value) {
  const digits = persianToEnglish(String(value ?? '')).replace(/[^0-9]/g, '');
  return digits ? parseInt(digits, 10) : 0;
}
