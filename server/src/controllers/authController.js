// Week 2 - Authentication (Feature Breakdown S1)
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { normalizeEmail } = require('validator');
const { User } = require('../models');
const { AppError, asyncHandler, ok } = require('../utils/helpers');
const tokens = require('../utils/tokens');
const { sendMail } = require('../config/mail');
const { notifyUser, notifyAdmins, esc } = require('../services/notify');

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const RESET_EXPIRY_MS = 60 * 60 * 1000; // reset link works for 1 hour

// Create access + refresh tokens and save a hash of the refresh token on the user
async function issueTokens(user) {
  const accessToken = tokens.signAccess(user);
  const refreshToken = tokens.signRefresh(user);
  user.refreshTokenHash = tokens.hashToken(refreshToken);
  await user.save();
  return { accessToken, refreshToken };
}

// POST /api/auth/register  (owner or buyer)
exports.register = asyncHandler(async (req, res) => {
  const { name, email, phone, password, role } = req.body;

  // paranoid:false also finds soft-deleted users, because their email is still in the table
  const existing = await User.findOne({ where: { email }, paranoid: false });
  if (existing) throw new AppError('This email is already registered', 409);

  const verifyToken = tokens.randomToken();
  const user = await User.create({
    name,
    email,
    phone,
    // Only these two roles can sign up themselves. Admin and staff are created by others.
    role: role === 'owner' ? 'owner' : 'buyer',
    passwordHash: await bcrypt.hash(password, 10),
    verifyTokenHash: tokens.hashToken(verifyToken),
    // Demo servers often cannot send email, so AUTO_VERIFY_EMAIL=true lets new accounts log in at once
    emailVerified: process.env.AUTO_VERIFY_EMAIL === 'true',
  });

  if (user.emailVerified) {
    // Demo mode: no link needed, so send a welcome email instead
    await notifyUser(user, {
      type: 'welcome',
      title: 'Welcome to ShopHub',
      body: user.role === 'owner' ? 'Your account is ready. Log in and create your shop.' : 'Your account is ready. Find a local shop and start shopping.',
      link: user.role === 'owner' ? '/owner/shop' : '/',
      buttonText: user.role === 'owner' ? 'Create my shop' : 'Start shopping',
      force: true,
    });
  } else {
    const link = `${process.env.CLIENT_URL}/verify-email?token=${verifyToken}`;
    await sendMail({
      to: email,
      subject: 'Verify your email',
      html: `<p>Hi ${esc(name)},</p><p>Welcome! Please confirm your email address to finish creating your account.</p>`,
      buttonText: 'Verify my email',
      buttonUrl: link,
    });
  }
  if (user.role === 'owner') {
    await notifyAdmins({ type: 'new_owner', title: 'New shop owner signed up', body: `${name} (${email}) created an owner account.`, link: '/admin/users?role=owner', email: false });
  }

  const message = user.emailVerified ? 'Account created. You can log in now.' : 'Account created. Please check your email to verify your account.';
  ok(res, { user, verified: user.emailVerified }, message, 201);
});

// POST /api/auth/verify-email  { token }
exports.verifyEmail = asyncHandler(async (req, res) => {
  const user = await User.findOne({ where: { verifyTokenHash: tokens.hashToken(req.body.token) } });
  if (!user) throw new AppError('This link is not valid or was already used', 400);
  user.emailVerified = true;
  user.verifyTokenHash = null;
  await user.save();
  ok(res, null, 'Email verified. You can log in now.');
});

// POST /api/auth/login  { email, password }
exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  let user = await User.scope('withSecrets').findOne({ where: { email } });
  // Accounts made before the email fix may be saved in the old form (Gmail dots removed)
  const oldForm = normalizeEmail(email);
  if (!user && oldForm && oldForm !== email) user = await User.scope('withSecrets').findOne({ where: { email: oldForm } });

  // Same message for "no user" and "wrong password" so attackers cannot test which emails exist
  if (!user) throw new AppError('Invalid email or password', 401);

  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new AppError(`Too many failed attempts. Try again after ${LOCK_MINUTES} minutes.`, 423);
  }

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) {
    user.failedLogins += 1;
    // Lock the account after 5 failed tries
    if (user.failedLogins >= MAX_FAILED_LOGINS) {
      user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
      user.failedLogins = 0;
    }
    await user.save();
    throw new AppError('Invalid email or password', 401);
  }

  if (user.status !== 'active') throw new AppError('Your account is deactivated', 403);
  if (!user.emailVerified) throw new AppError('Please verify your email before logging in', 403);

  user.failedLogins = 0;
  user.lockUntil = null;
  const pair = await issueTokens(user);
  ok(res, { ...pair, user: user.toJSON() }, 'Logged in');
});

// POST /api/auth/refresh  { refreshToken }  -> new token pair (old refresh token stops working)
exports.refresh = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) throw new AppError('Refresh token is required', 400);

  let payload;
  try {
    payload = tokens.verifyRefresh(refreshToken);
  } catch (err) {
    throw new AppError('Please log in again', 401);
  }

  const user = await User.scope('withSecrets').findByPk(payload.id);
  // The token must match the one we saved last. This blocks reuse of old tokens.
  if (!user || user.status !== 'active' || user.refreshTokenHash !== tokens.hashToken(refreshToken)) {
    throw new AppError('Please log in again', 401);
  }
  const pair = await issueTokens(user);
  ok(res, pair, 'Token refreshed');
});

// POST /api/auth/logout  (logged in)
exports.logout = asyncHandler(async (req, res) => {
  await User.update({ refreshTokenHash: null }, { where: { id: req.user.id } });
  ok(res, null, 'Logged out');
});

// POST /api/auth/forgot-password  { email }
exports.forgotPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ where: { email: req.body.email } });
  if (user) {
    const resetToken = tokens.randomToken();
    user.resetTokenHash = tokens.hashToken(resetToken);
    user.resetExpires = new Date(Date.now() + RESET_EXPIRY_MS);
    await user.save();
    const link = `${process.env.CLIENT_URL}/reset-password?token=${resetToken}`;
    await sendMail({
      to: user.email,
      subject: 'Reset your password',
      html: `<p>Someone asked to reset the password for this account. Click the button to choose a new password. The link works for 1 hour.</p><p>If this was not you, ignore this email.</p>`,
      buttonText: 'Reset password',
      buttonUrl: link,
    });
  }
  // Always the same answer, whether the email exists or not
  ok(res, null, 'If this email is registered, a reset link has been sent.');
});

// POST /api/auth/reset-password  { token, password }
exports.resetPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({
    where: { resetTokenHash: tokens.hashToken(req.body.token), resetExpires: { [Op.gt]: new Date() } },
  });
  if (!user) throw new AppError('This link is not valid or has expired', 400);

  user.passwordHash = await bcrypt.hash(req.body.password, 10);
  user.resetTokenHash = null;
  user.resetExpires = null;
  user.failedLogins = 0;
  user.lockUntil = null;
  user.refreshTokenHash = null; // log out other devices
  await user.save();
  await notifyUser(user, { type: 'security', title: 'Your password was reset', body: 'Your password was reset with a link sent to this email. If this was not you, contact support now.', force: true });
  ok(res, null, 'Password changed. Please log in.');
});

// POST /api/auth/change-password  { currentPassword, newPassword }  (logged in)
exports.changePassword = asyncHandler(async (req, res) => {
  const user = await User.scope('withSecrets').findByPk(req.user.id);
  const match = await bcrypt.compare(req.body.currentPassword, user.passwordHash);
  if (!match) throw new AppError('Current password is wrong', 400);
  user.passwordHash = await bcrypt.hash(req.body.newPassword, 10);
  await user.save();
  // Security email: always sent, so the owner of the account knows if someone else did this
  await notifyUser(user, { type: 'security', title: 'Your password was changed', body: 'Your password was just changed. If this was not you, reset your password now and contact support.', link: '/forgot-password', buttonText: 'Reset password', force: true });
  ok(res, null, 'Password changed');
});
