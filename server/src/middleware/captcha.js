// Captcha check (Cloudflare Turnstile) for public forms: register and forgot password.
// The form sends the widget's token as "captchaToken"; we ask Cloudflare if it is real.
// If TURNSTILE_SECRET_KEY is not set, the check is skipped (local development and tests).
const { AppError } = require('../utils/helpers');

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

async function verifyCaptcha(req, res, next) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return next();

  const token = req.body.captchaToken;
  if (!token) return next(new AppError('Please complete the captcha check', 400));
  try {
    const result = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret, response: token, remoteip: req.ip }),
    }).then((r) => r.json());
    if (!result.success) return next(new AppError('Captcha check failed. Please try again.', 400));
    next();
  } catch (err) {
    // Cloudflare could not be reached: refuse instead of letting bots through
    next(new AppError('Captcha check could not be completed. Please try again.', 503));
  }
}

module.exports = { verifyCaptcha };
