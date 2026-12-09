/**
 * Behaviour tests for the security module. Run with: node --test security.test.js
 * These cover the guarantees the API relies on and need no database.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  createLoginLimiter,
  detectMediaType,
  extensionForMime,
  parseByteRange
} = require('./security');

const SECRET = 'test-secret';

test('scrypt hash verifies the right password and rejects the wrong one', async () => {
  const stored = await hashPassword('correct horse');
  assert.equal(stored.startsWith('scrypt$'), true, 'stored form is marked as scrypt');

  const good = await verifyPassword(stored, 'correct horse');
  assert.deepEqual(good, { ok: true, needsUpgrade: false });

  const bad = await verifyPassword(stored, 'wrong password');
  assert.equal(bad.ok, false);

  const empty = await verifyPassword(stored, '');
  assert.equal(empty.ok, false);
});

test('two hashes of the same password differ because each has its own salt', async () => {
  const first = await hashPassword('same-password');
  const second = await hashPassword('same-password');
  assert.notEqual(first, second);
});

test('legacy SHA-256 and plaintext passwords still verify but demand an upgrade', async () => {
  const crypto = require('crypto');
  const legacyHash = crypto.createHash('sha256').update('letmein', 'utf8').digest('hex');

  const fromHash = await verifyPassword(legacyHash, 'letmein');
  assert.deepEqual(fromHash, { ok: true, needsUpgrade: true });

  const fromPlain = await verifyPassword('letmein', 'letmein');
  assert.deepEqual(fromPlain, { ok: true, needsUpgrade: true });

  const mismatch = await verifyPassword(legacyHash, 'not-it');
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.needsUpgrade, false);
});

test('tokens round-trip and are rejected when expired, tampered or mis-signed', () => {
  const token = signToken({ username: 'minhanh' }, SECRET, 60);
  assert.deepEqual(verifyToken(token, SECRET), { username: 'minhanh', exp: verifyToken(token, SECRET).exp });
  assert.equal(verifyToken(token, SECRET).username, 'minhanh');

  assert.equal(verifyToken(token, 'other-secret'), null, 'wrong secret');

  const [body, signature] = token.split('.');
  const flipped = `${body}.${signature.slice(0, -1)}${signature.endsWith('a') ? 'b' : 'a'}`;
  assert.equal(verifyToken(flipped, SECRET), null, 'tampered signature');

  const expired = signToken({ username: 'minhanh' }, SECRET, -10);
  assert.equal(verifyToken(expired, SECRET), null, 'expired token');

  assert.equal(verifyToken('not-a-token', SECRET), null);
  assert.equal(verifyToken('', SECRET), null);
});

test('login limiter locks after repeated failures and clears on success', () => {
  const limiter = createLoginLimiter();
  const ip = '127.0.0.1';

  for (let i = 0; i < 7; i++) limiter.recordFailure(ip, 'alice');
  assert.equal(limiter.retryAfter(ip, 'alice'), 0, 'still allowed before the threshold');

  limiter.recordFailure(ip, 'alice');
  assert.ok(limiter.retryAfter(ip, 'alice') > 0, 'locked once the threshold is crossed');
  assert.equal(limiter.retryAfter(ip, 'bob'), 0, 'a different account is unaffected');

  limiter.recordSuccess(ip, 'alice');
  assert.equal(limiter.retryAfter(ip, 'alice'), 0, 'a successful login clears the lock');
});

test('media type is detected from bytes, not from a claimed type', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.equal(detectMediaType(jpeg), 'image/jpeg');
  assert.equal(extensionForMime('image/jpeg'), '.jpg');

  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
  assert.equal(detectMediaType(png), 'image/png');

  // MP4: 4-byte box size followed by the 'ftyp' marker.
  const mp4 = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom')]);
  assert.equal(detectMediaType(mp4), 'video/mp4');

  const text = Buffer.from('<script>alert(1)</script>');
  assert.equal(detectMediaType(text), null, 'non-media content is rejected');
  assert.equal(detectMediaType(Buffer.alloc(0)), null);
});

test('media type detects GIF, WebP, WebM, and MP3 audio', () => {
  const gif = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  assert.equal(detectMediaType(gif), 'image/gif');
  assert.equal(extensionForMime('image/gif'), '.gif');

  const webp = Buffer.concat([
    Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00]),
    Buffer.from([0x57, 0x45, 0x42, 0x50])
  ]);
  assert.equal(detectMediaType(webp), 'image/webp');
  assert.equal(extensionForMime('image/webp'), '.webp');

  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]);
  assert.equal(detectMediaType(webm), 'video/webm');
  assert.equal(extensionForMime('video/webm'), '.webm');

  const mp3Id3 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
  assert.equal(detectMediaType(mp3Id3), 'audio/mpeg');

  const mp3Sync = Buffer.from([0xff, 0xfb, 0x90, 0x64]);
  assert.equal(detectMediaType(mp3Sync), 'audio/mpeg');
  assert.equal(extensionForMime('audio/mpeg'), '.mp3');
});

test('byte ranges are clamped inside the file and rejected when unsatisfiable', () => {
  assert.deepEqual(parseByteRange('bytes=0-', 1000), { start: 0, end: 999 });
  assert.deepEqual(parseByteRange('bytes=0-499', 1000), { start: 0, end: 499 });
  assert.deepEqual(parseByteRange('bytes=900-5000', 1000), { start: 900, end: 999 }, 'end is clamped');
  assert.deepEqual(parseByteRange('bytes=-100', 1000), { start: 900, end: 999 }, 'suffix range');

  assert.equal(parseByteRange('bytes=1000-', 1000), null, 'start past the end');
  assert.equal(parseByteRange('bytes=500-100', 1000), null, 'end before start');
  assert.equal(parseByteRange('bytes=abc-def', 1000), null, 'malformed');
  assert.equal(parseByteRange('bytes=-', 1000), null, 'empty range');
  assert.equal(parseByteRange(undefined, 1000), null);
});
