// JWT and random token helpers
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// Short-lived access token: sent with every API request
const signAccess = (user) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
  });

// Long-lived refresh token: used only to get a new access token.
// jwtid adds a random id, so two tokens made in the same second are still different
// (without it, the "old" token after a refresh would be identical and keep working).
const signRefresh = (user) =>
  jwt.sign({ id: user.id }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    jwtid: crypto.randomBytes(8).toString('hex'),
  });

const verifyAccess = (token) => jwt.verify(token, process.env.JWT_SECRET);
const verifyRefresh = (token) => jwt.verify(token, process.env.JWT_REFRESH_SECRET);

// Random token for email links (verify email, reset password)
const randomToken = () => crypto.randomBytes(32).toString('hex');

// We store only a SHA-256 hash of tokens in the database.
// If the database leaks, the raw tokens in emails still cannot be used.
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

module.exports = { signAccess, signRefresh, verifyAccess, verifyRefresh, randomToken, hashToken };
