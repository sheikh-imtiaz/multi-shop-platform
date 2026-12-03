// Weeks 10-11 - Settings and order emails
// Settings are key / value rows. Email templates are settings too, so the admin can edit the text.
const { Setting, User, Notification, ShopStaff } = require('../models');
const { decrypt } = require('../utils/codes');
const { sendMail } = require('../config/mail');

// Values used until the admin saves their own
const DEFAULT_SETTINGS = {
  platformName: 'ShopHub',
  logo: '',
  contactEmail: '',
  contactPhone: '',
  'email.order_status.subject': 'Order {{orderNumber}}: {{statusLabel}}',
  'email.order_status.body':
    'Hi {{name}},\n\nYour order {{orderNumber}} from {{shopName}} is now: {{statusLabel}}.\n{{note}}\n\nTrack your order: {{trackUrl}}\n\nThanks,\n{{platformName}}',
  'email.order_changed.subject': 'Order {{orderNumber}} was changed',
  'email.order_changed.body':
    'Hi {{name}},\n\n{{shopName}} had to change your order {{orderNumber}}:\n{{changes}}\n\nNew total: ${{total}}\n\nTrack your order: {{trackUrl}}',
};
const PUBLIC_KEYS = ['platformName', 'logo', 'contactEmail', 'contactPhone'];

const STATUS_LABELS = {
  placed: 'Placed',
  accepted: 'Accepted',
  packed: 'Packed',
  ready: 'Ready for pickup',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

async function getSettings() {
  const rows = await Setting.findAll();
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...DEFAULT_SETTINGS, ...saved };
}

async function getPublicSettings() {
  const all = await getSettings();
  return Object.fromEntries(PUBLIC_KEYS.map((k) => [k, all[k]]));
}

async function saveSettings(values) {
  const allowed = Object.keys(DEFAULT_SETTINGS);
  for (const [key, value] of Object.entries(values)) {
    if (!allowed.includes(key)) continue; // ignore unknown keys
    const [row] = await Setting.findOrCreate({ where: { key }, defaults: { value: String(value ?? '') } });
    await row.update({ value: String(value ?? '') });
  }
  return getSettings();
}

// Stop HTML in names or notes from becoming part of the email
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// "Hi {{name}}" + { name: 'Ana' } -> "Hi Ana"
const fill = (text, vars, escape) => String(text).replace(/\{\{(\w+)\}\}/g, (_, k) => (escape ? esc(vars[k]) : String(vars[k] ?? '')));

// Who gets the email and whether they want it. Guests always get emails (it is their only update).
async function recipientFor(order) {
  if (order.buyerId) {
    const buyer = await User.findByPk(order.buyerId);
    if (!buyer || buyer.notifyEmail === false) return null;
    return { email: buyer.email, name: buyer.name };
  }
  return order.guestEmail ? { email: order.guestEmail, name: order.guestName } : null;
}

const trackUrl = (order, email) =>
  `${process.env.CLIENT_URL}/track?order=${encodeURIComponent(order.orderNumber)}&email=${encodeURIComponent(email || '')}`;

/* ======================= Notifications (bell + email) ======================= */
// notifyUser(user or id, { type, title, body, link, email, force, html, buttonText })
//   - always saves an in-app notification (bell icon)
//   - sends an email too, unless email:false, or the user turned order emails off
//     (force:true = account and security emails, sent even when emails are off)
async function notifyUser(userOrId, { type, title, body = '', link = null, email = true, force = false, html, buttonText }) {
  const user = typeof userOrId === 'object' && userOrId ? userOrId : await User.findByPk(userOrId);
  if (!user) return;
  try {
    await Notification.create({ userId: user.id, type, title: String(title).slice(0, 150), body: String(body || '').slice(0, 500), link });
  } catch (err) {
    console.error('Notification failed:', err.message); // never break the action
  }
  if (email && (force || user.notifyEmail !== false)) {
    const s = await getSettings();
    await sendMail({
      to: user.email,
      subject: `${title} - ${s.platformName}`,
      html: html || `<p>Hi ${esc(user.name)},</p><p>${esc(body)}</p>`,
      buttonText: link ? buttonText || 'Open' : undefined,
      buttonUrl: link ? `${process.env.CLIENT_URL}${link}` : undefined,
    });
  }
}

// All active admins (e.g. "new shop waiting for approval")
async function notifyAdmins(payload) {
  const admins = await User.findAll({ where: { role: 'admin', status: 'active' } });
  for (const a of admins) await notifyUser(a, payload);
}

// The shop's owner (bell + email) and staff (bell only, so they are not flooded with emails)
async function notifyShopTeam(shop, payload) {
  await notifyUser(shop.ownerId, payload);
  const links = await ShopStaff.findAll({ where: { shopId: shop.id } });
  for (const l of links) await notifyUser(l.userId, { ...payload, email: false });
}

// The completion code of an order, or null (decrypted only for the buyer)
const orderCode = (order) => (order.completionCode ? decrypt(order.completionCode) : null);

// Send one of the order templates ('order_status' or 'order_changed') to the buyer
// Send one of the order templates ('order_status' or 'order_changed') to the buyer
async function sendOrderEmail(template, order, shop, extra = {}) {
  const to = await recipientFor(order);
  if (!to) return;
  const s = await getSettings();
  const vars = {
    platformName: s.platformName,
    name: to.name || 'there',
    orderNumber: order.orderNumber,
    shopName: shop.name,
    statusLabel: STATUS_LABELS[order.status] || order.status,
    total: Number(order.total).toFixed(2),
    trackUrl: trackUrl(order, to.email),
    note: '',
    changes: '',
    ...extra,
  };
  const subject = fill(s[`email.${template}.subject`], vars, false);
  let html = fill(s[`email.${template}.body`], vars, true).replace(/\n/g, '<br>');
  // When the order is ready, remind the buyer of the code they must give the shop / driver
  const code = orderCode(order);
  if (code && ['ready', 'out_for_delivery'].includes(order.status)) {
    html += `<p style="margin-top:16px;padding:12px;background:#fdecec;font-size:16px">Your completion code: <b style="font-size:22px;letter-spacing:4px">${code}</b><br>Give this code to the ${order.status === 'ready' ? 'shop when you collect' : 'delivery person when it arrives'}. Do not share it before then.</p>`;
  }
  if (to.email) await sendMail({ to: to.email, subject, html, buttonText: 'Track your order', buttonUrl: vars.trackUrl });
}

// In-app notification for a registered buyer (the email is sent by sendOrderEmail)
async function bellForBuyer(order, title, body) {
  if (order.buyerId) await notifyUser(order.buyerId, { type: 'order_status', title, body, link: `/account/orders/${order.orderNumber}`, email: false });
}

// Does this user want order emails? (used for the shop owner's new-order email)
async function wantsEmail(userId) {
  const u = await User.findByPk(userId);
  return u && u.notifyEmail !== false ? u : null;
}

module.exports = { getSettings, getPublicSettings, saveSettings, sendOrderEmail, wantsEmail, notifyUser, notifyAdmins, notifyShopTeam, bellForBuyer, orderCode, STATUS_LABELS, DEFAULT_SETTINGS, esc };
