/**
 * Nexa — Security, Input Sanitization & Cryptography Service
 * Provides SHA-256 hashing, constant-time string comparison, and MySQL API path/key sanitization.
 */

/**
 * Constant-time string comparison to mitigate timing side-channel attacks
 */
export function timingSafeEqualStr(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  const len = Math.max(strA.length, strB.length);
  let diff = strA.length ^ strB.length;
  for (let i = 0; i < len; i++) {
    const codeA = i < strA.length ? strA.charCodeAt(i) : 0;
    const codeB = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

/**
 * Pure-JS SHA-256 fallback in case crypto.subtle is unavailable
 */
export function sha256PureJs(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words = [];
  const asciiBitLength = ascii.length * 8;
  let hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? 0 : '') + b.toString(16);
    }
  }
  return result;
}

export const CryptoSecurityMethods = {
  /**
   * Sanitizes a single database key segment (blocks ., $, #, [, ], /)
   */
  sanitizeKey(key) {
    return String(key || '').trim().replace(/[.$#[\]/\\]/g, '_');
  },

  /**
   * Sanitizes a database API path and prevents directory traversal
   */
  sanitizePath(path) {
    if (!path) return '';
    return String(path)
      .split('/')
      .map(seg => seg.trim())
      .filter(seg => seg.length > 0 && seg !== '.' && seg !== '..')
      .map(seg => seg.replace(/[.$#[\]\\]/g, '_'))
      .join('/');
  },

  /**
   * Validates media URLs to prevent javascript: or data:text/html XSS vectors
   */
  sanitizeMediaUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('media/') ||
      trimmed.startsWith('./media/') ||
      trimmed.startsWith('/media/') ||
      trimmed.startsWith('data:image/') ||
      trimmed.startsWith('data:audio/') ||
      trimmed.startsWith('data:video/')
    ) {
      return trimmed;
    }
    return '';
  },

  /**
   * Strips sensitive password hashes before exposing user records to state or localStorage
   */
  sanitizeUserRecord(u, fallbackKey = '') {
    if (!u || typeof u !== 'object') return null;
    const uname = u.username || fallbackKey;
    return {
      username: uname,
      name: u.name || uname,
      email: u.email || '',
      AvatarUrl: u.AvatarUrl || '',
      bio: u.bio || '',
      city: u.city || '',
      country: u.country || '',
      gender: u.gender || '',
      relationship: u.relationship || '',
      dateofb: u.dateofb || '',
      isVerified: Boolean(u.isVerified),
      watchedReels: Array.isArray(u.watchedReels) ? u.watchedReels.map(String) : [],
      viewedPosts: Array.isArray(u.viewedPosts) ? u.viewedPosts.map(String) : []
    };
  },

  /**
   * SHA-256 hex hash with WebCrypto + pure-JS fallback
   */
  async hashPassword(password) {
    try {
      if (window.crypto && window.crypto.subtle) {
        const encoder = new TextEncoder();
        const data = encoder.encode(password);
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch {
      // Fallback below
    }
    return sha256PureJs(unescape(encodeURIComponent(password)));
  },

  /**
   * Constant-time password verification against SHA-256 hash (with legacy plaintext migration)
   */
  async verifyUserPassword(userRecord, plainPassword) {
    if (!userRecord || !plainPassword) return false;
    const stored = String(userRecord.password || '');
    if (!stored) return false;
    const hashedInput = await this.hashPassword(plainPassword);
    if (timingSafeEqualStr(stored, hashedInput)) {
      return true;
    }
    if (timingSafeEqualStr(stored, plainPassword)) {
      // Automatically upgrade legacy plaintext password to SHA-256 in background
      if (userRecord.username) {
        this.update(`Users/${this.sanitizeKey(userRecord.username)}`, { password: hashedInput }).catch(() => {});
      }
      return true;
    }
    return false;
  }
};
