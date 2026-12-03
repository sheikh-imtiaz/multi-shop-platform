// /api/auth/*  and  /api/profile/*
const router = require('express').Router();
const { cleanEmail } = require('../utils/helpers');
const { body } = require('express-validator');
const auth = require('../controllers/authController');
const profile = require('../controllers/profileController');
const { authenticate } = require('../middleware/auth');
const { verifyCaptcha } = require('../middleware/captcha');
const notifications = require('../controllers/notificationController');
const { validate } = require('../middleware/common');

// Password rule: 8+ characters with at least one letter and one number
const passwordRule = (field) =>
  body(field)
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/[A-Za-z]/)
    .withMessage('Password needs a letter')
    .matches(/\d/)
    .withMessage('Password needs a number');

router.post(
  '/auth/register',
  [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('email').isEmail().withMessage('Valid email is required').customSanitizer(cleanEmail),
    body('phone').optional({ values: 'falsy' }).isLength({ max: 30 }),
    body('role').optional().isIn(['owner', 'buyer']),
    passwordRule('password'),
  ],
  validate,
  verifyCaptcha, // captcha after the cheap checks, so bad forms do not use Cloudflare calls
  auth.register
);
router.post('/auth/verify-email', [body('token').notEmpty()], validate, auth.verifyEmail);
router.post(
  '/auth/login',
  [body('email').isEmail().customSanitizer(cleanEmail), body('password').notEmpty()],
  validate,
  auth.login
);
router.post('/auth/refresh', auth.refresh);
router.post('/auth/logout', authenticate, auth.logout);
router.post('/auth/forgot-password', [body('email').isEmail().customSanitizer(cleanEmail)], validate, verifyCaptcha, auth.forgotPassword);
router.post('/auth/reset-password', [body('token').notEmpty(), passwordRule('password')], validate, auth.resetPassword);
router.post(
  '/auth/change-password',
  authenticate,
  [body('currentPassword').notEmpty(), passwordRule('newPassword')],
  validate,
  auth.changePassword
);

router.get('/profile/me', authenticate, profile.getMe);
router.put(
  '/profile/me',
  authenticate,
  [body('name').optional().trim().notEmpty(), body('phone').optional().isLength({ max: 30 })],
  validate,
  profile.updateMe
);
router.delete('/profile/me', authenticate, profile.deleteMe);

/* Notifications (bell): every logged-in user */
router.get('/notifications', authenticate, notifications.list);
router.get('/notifications/unread-count', authenticate, notifications.unreadCount);
router.post('/notifications/read-all', authenticate, notifications.markAllRead);
router.delete('/notifications/old', authenticate, notifications.clearOld);
router.patch('/notifications/:id/read', authenticate, notifications.markRead);

module.exports = router;
