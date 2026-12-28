// Pure-JS bcrypt ($2a$/$2b$/$2y$) — verify PHP password_hash() values and
// produce new ones with the exact same format, so password hashes stay
// interchangeable between the legacy PHP app and this Node port.
// Also accepts the `scrypt$N$r$p$salt$hash` format this port may use as a
// fallback (Node stdlib scrypt).
//
// Key derivation follows libxcrypt/OpenBSD behaviour observed against
// system crypt(3): password bytes are truncated to 72 bytes, with a NUL
// terminator appended only when the password is shorter than 72 bytes.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

import { BLOWFISH_PI_HEX } from './blowfishConstants.mjs';

const B64_ALPHABET = './ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const B64_VALUE = new Map([...B64_ALPHABET].map((c, i) => [c, i]));

let initWords = null;
function initialWords() {
  if (!initWords) {
    initWords = new Uint32Array(1042);
    for (let i = 0; i < 1042; i++) {
      initWords[i] = parseInt(BLOWFISH_PI_HEX.slice(i * 8, i * 8 + 8), 16) >>> 0;
    }
  }
  return initWords;
}

function newState() {
  const words = initialWords();
  return {
    p: Uint32Array.from(words.subarray(0, 18)),
    s: Uint32Array.from(words.subarray(18)),
  };
}

function f(state, x) {
  const s = state.s;
  const a = (s[x >>> 24] + s[256 + ((x >>> 16) & 0xff)]) >>> 0;
  const b = (a ^ s[512 + ((x >>> 8) & 0xff)]) >>> 0;
  return (b + s[768 + (x & 0xff)]) >>> 0;
}

function encipher(state, lr) {
  let l = lr[0] >>> 0;
  let r = lr[1] >>> 0;
  const p = state.p;
  for (let i = 0; i < 16; i++) {
    l ^= p[i];
    r ^= f(state, l);
    const t = l;
    l = r;
    r = t;
  }
  // undo the last swap
  const t = l;
  l = r;
  r = t;
  r ^= p[16];
  l ^= p[17];
  lr[0] = l >>> 0;
  lr[1] = r >>> 0;
}

function streamWord(bytes, offsetRef) {
  let word = 0;
  for (let i = 0; i < 4; i++) {
    word = ((word << 8) | bytes[offsetRef.value]) >>> 0;
    offsetRef.value = (offsetRef.value + 1) % bytes.length;
  }
  return word;
}

function expandKey(state, keyBytes, saltBytes) {
  const keyOff = { value: 0 };
  for (let i = 0; i < 18; i++) {
    state.p[i] = (state.p[i] ^ streamWord(keyBytes, keyOff)) >>> 0;
  }
  const lr = [0, 0];
  const saltOff = { value: 0 };
  const step = () => {
    if (saltBytes) {
      lr[0] = (lr[0] ^ streamWord(saltBytes, saltOff)) >>> 0;
      lr[1] = (lr[1] ^ streamWord(saltBytes, saltOff)) >>> 0;
    }
    encipher(state, lr);
  };
  for (let i = 0; i < 18; i += 2) {
    step();
    state.p[i] = lr[0];
    state.p[i + 1] = lr[1];
  }
  for (let i = 0; i < 1024; i += 2) {
    step();
    state.s[i] = lr[0];
    state.s[i + 1] = lr[1];
  }
}

function bcryptBase64Encode(data) {
  let out = '';
  let off = 0;
  while (off < data.length) {
    let c1 = data[off++] & 0xff;
    out += B64_ALPHABET[c1 >> 2];
    c1 = (c1 & 0x03) << 4;
    if (off >= data.length) {
      out += B64_ALPHABET[c1];
      break;
    }
    let c2 = data[off++] & 0xff;
    c1 |= (c2 >> 4) & 0x0f;
    out += B64_ALPHABET[c1];
    c1 = (c2 & 0x0f) << 2;
    if (off >= data.length) {
      out += B64_ALPHABET[c1];
      break;
    }
    c2 = data[off++] & 0xff;
    c1 |= (c2 >> 6) & 0x03;
    out += B64_ALPHABET[c1];
    out += B64_ALPHABET[c2 & 0x3f];
  }
  return out;
}

function bcryptBase64Decode(text, maxLen) {
  const vals = [...text].map((c) => {
    const v = B64_VALUE.get(c);
    if (v === undefined) throw new Error(`invalid bcrypt base64 char ${c}`);
    return v;
  });
  const out = [];
  let off = 0;
  while (out.length < maxLen && off < vals.length) {
    const c1 = vals[off++];
    const c2 = vals[off++];
    out.push(((c1 << 2) | ((c2 & 0x30) >> 4)) & 0xff);
    if (out.length >= maxLen || off >= vals.length) break;
    const c3 = vals[off++];
    out.push((((c2 & 0x0f) << 4) | ((c3 & 0x3c) >> 2)) & 0xff);
    if (out.length >= maxLen || off >= vals.length) break;
    const c4 = vals[off++];
    out.push((((c3 & 0x03) << 6) | c4) & 0xff);
  }
  return Uint8Array.from(out);
}

function keyBytesFromPassword(password) {
  const utf8 = new TextEncoder().encode(String(password ?? ''));
  if (utf8.length >= 72) return utf8.slice(0, 72);
  const key = new Uint8Array(utf8.length + 1);
  key.set(utf8);
  key[utf8.length] = 0;
  return key;
}

const MAGIC = new TextEncoder().encode('OrpheanBeholderScryDoubt');

function bcryptWithSalt(password, cost, saltBytes) {
  const state = newState();
  const key = keyBytesFromPassword(password);
  expandKey(state, key, saltBytes);
  const rounds = 2 ** cost;
  for (let i = 0; i < rounds; i++) {
    expandKey(state, key, null);
    expandKey(state, saltBytes, null);
  }
  const words = new Uint32Array(6);
  for (let i = 0; i < 6; i++) {
    words[i] = ((MAGIC[i * 4] << 24) | (MAGIC[i * 4 + 1] << 16) | (MAGIC[i * 4 + 2] << 8) | MAGIC[i * 4 + 3]) >>> 0;
  }
  for (let n = 0; n < 64; n++) {
    for (let i = 0; i < 6; i += 2) {
      const lr = [words[i], words[i + 1]];
      encipher(state, lr);
      words[i] = lr[0];
      words[i + 1] = lr[1];
    }
  }
  const out = new Uint8Array(24);
  for (let i = 0; i < 6; i++) {
    out[i * 4] = (words[i] >>> 24) & 0xff;
    out[i * 4 + 1] = (words[i] >>> 16) & 0xff;
    out[i * 4 + 2] = (words[i] >>> 8) & 0xff;
    out[i * 4 + 3] = words[i] & 0xff;
  }
  return out.subarray(0, 23);
}

/** Hash a password the way PHP password_hash(..., PASSWORD_DEFAULT) does ($2y$, cost 10). */
export function hashPassword(password, cost = 10) {
  const salt = randomBytes(16);
  const digest = bcryptWithSalt(String(password ?? ''), cost, salt);
  const costText = String(cost).padStart(2, '0');
  return `$2y$${costText}$${bcryptBase64Encode(salt)}${bcryptBase64Encode(digest)}`;
}

const BCRYPT_RE = /^\$2([aby])\$(\d{2})\$([./A-Za-z0-9]{22})([./A-Za-z0-9]{31})$/;

function verifyBcrypt(password, hash, match) {
  const [, version, costText, saltText, expectedDigest] = match;
  const cost = parseInt(costText, 10);
  if (!Number.isInteger(cost) || cost < 4 || cost > 31) return false;
  const salt = bcryptBase64Decode(saltText, 16);
  if (salt.length !== 16) return false;
  const digest = bcryptWithSalt(password, cost, salt);
  const computed = `$2${version}$${costText}$${saltText}${bcryptBase64Encode(digest)}`;
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(hash, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function verifyScrypt(password, stored) {
  const parts = stored.split('$');
  // scrypt$N$r$p$saltB64$hashB64 (standard base64)
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map((v) => parseInt(v, 10));
  if (![N, r, p].every((v) => Number.isInteger(v) && v > 0)) return false;
  try {
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    const actual = scryptSync(String(password ?? ''), salt, expected.length, { N, r, p });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** PHP password_verify() equivalent for $2a$/$2b$/$2y$ (and Node scrypt$) hashes. */
export function verifyPassword(password, hash) {
  const stored = String(hash ?? '');
  if (stored.startsWith('scrypt$')) return verifyScrypt(password, stored);
  const match = BCRYPT_RE.exec(stored);
  if (!match) return false;
  try {
    return verifyBcrypt(String(password ?? ''), stored, match);
  } catch {
    return false;
  }
}
