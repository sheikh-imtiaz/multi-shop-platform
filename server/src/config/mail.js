// Email sending with Nodemailer.
// If no SMTP host is set (local development), we print the email to the console instead.
const nodemailer = require('nodemailer');

let transporter = null;
if (process.env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    // Port 465 uses SSL from the start; other ports upgrade with STARTTLS
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

async function sendMail({ to, subject, html }) {
  if (!transporter) {
    console.log('\n--- EMAIL (dev mode, not sent) ---');
    console.log('To:', to);
    console.log('Subject:', subject);
    console.log(html);
    console.log('----------------------------------\n');
    return;
  }
  try {
    await transporter.sendMail({ from: process.env.MAIL_FROM, to, subject, html });
  } catch (err) {
    // An email failure should not break the main request, so we only log it.
    console.error('Email failed:', err.message);
  }
}

module.exports = { sendMail };
