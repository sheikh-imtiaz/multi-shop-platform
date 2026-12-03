// Email sending. Three ways, chosen by the environment variables that are set:
//   1. BREVO_API_KEY set  -> Brevo email API over HTTPS (works on free Render, which blocks SMTP ports)
//   2. SMTP_HOST set      -> normal SMTP with Nodemailer (cPanel hosting, paid Render)
//   3. neither            -> print the email in the console (local development)
// Every email gets the same branded layout (see layout()).
const nodemailer = require('nodemailer');

// "ShopHub <no-reply@shophub.co.nz>" -> { name: 'ShopHub', email: 'no-reply@shophub.co.nz' }
function parseFrom(value) {
  const text = String(value || '').trim();
  const m = text.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || 'ShopHub', email: m[2].trim() };
  return { name: 'ShopHub', email: text || 'no-reply@example.com' };
}

let smtp = null;
if (process.env.SMTP_HOST && !process.env.BREVO_API_KEY) {
  smtp = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465, // 465 = SSL from the start; others upgrade with STARTTLS
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

const mode = () => (process.env.BREVO_API_KEY ? 'brevo' : smtp ? 'smtp' : 'console');

// Simple branded HTML wrapper so every email looks the same
function layout(html, { buttonText, buttonUrl } = {}) {
  const brand = process.env.MAIL_BRAND || 'ShopHub';
  const button = buttonText && buttonUrl
    ? `<p style="margin:24px 0"><a href="${buttonUrl}" style="background:#e52e2f;color:#fff;text-decoration:none;padding:12px 22px;font-weight:bold;display:inline-block">${buttonText}</a></p>`
    : '';
  return `<div style="background:#f4f4f4;padding:24px 0;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#fff">
    <div style="background:#2b2e34;padding:16px 24px;font-size:22px;font-weight:bold;color:#fff">${brand}</div>
    <div style="padding:24px;color:#333;font-size:15px;line-height:1.5">${html}${button}</div>
    <div style="padding:14px 24px;background:#fafafa;color:#888;font-size:12px">You get this email because you use ${brand}. You can turn order emails off in your profile.</div>
  </div>
</div>`;
}

async function sendWithBrevo({ to, subject, html }) {
  const from = parseFrom(process.env.MAIL_FROM);
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: from, to: [{ email: to }], subject, htmlContent: html }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

// sendMail({ to, subject, html, buttonText?, buttonUrl? })
// Never throws: an email problem must not break the action that triggered it.
async function sendMail({ to, subject, html, buttonText, buttonUrl }) {
  if (!to) return false;
  const full = layout(html, { buttonText, buttonUrl });
  try {
    if (mode() === 'brevo') await sendWithBrevo({ to, subject, html: full });
    else if (mode() === 'smtp') await smtp.sendMail({ from: process.env.MAIL_FROM, to, subject, html: full });
    else {
      console.log(`\n--- EMAIL (not sent: no BREVO_API_KEY or SMTP_HOST) ---\nTo: ${to}\nSubject: ${subject}\n${html}${buttonUrl ? `\n[${buttonText}] ${buttonUrl}` : ''}\n------------------------------------------------------\n`);
    }
    return true;
  } catch (err) {
    console.error('Email failed:', err.message);
    return false;
  }
}

module.exports = { sendMail, parseFrom, layout, mailMode: mode };
