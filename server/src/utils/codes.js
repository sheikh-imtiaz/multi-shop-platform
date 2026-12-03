// Order completion codes (6 digits).
// The code is stored ENCRYPTED (AES-256-GCM) so it is not readable in the database or in any
// shop / admin screen. Only the buyer's own pages, the tracking page and the buyer's email decrypt it.
const crypto = require('crypto');

// Key comes from CODE_SECRET (or JWT_SECRET if not set). Changing it makes old codes unreadable.
const key = () => crypto.createHash('sha256').update(String(process.env.CODE_SECRET || process.env.JWT_SECRET || 'dev-secret')).digest();

// crypto.randomInt is a secure random number (Math.random is not safe for codes)
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

function encrypt(code) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(code), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

function decrypt(value) {
  try {
    const [iv, tag, data] = String(value).split('.').map((p) => Buffer.from(p, 'base64'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// Compare in constant time (a normal === can leak how many digits were right through timing)
function sameCode(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { newCode, encrypt, decrypt, sameCode };
