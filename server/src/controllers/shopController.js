// Week 3 Days 12-14 - Shop management (S3)
const { Op } = require('sequelize');
const { Shop, User } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged, slugify, pick } = require('../utils/helpers');
const { fileUrl } = require('../middleware/upload');
const { notifyUser, notifyAdmins } = require('../services/notify');

const DETAIL_FIELDS = ['name', 'address', 'phone', 'openingHours'];

// Form-data sends everything as text, so JSON fields arrive as strings
function parseJsonField(value) {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new AppError('openingHours must be valid JSON', 400);
  }
}

// Read the shop details from a request (text fields + uploaded logo / banner)
function readDetails(req) {
  const data = pick(req.body, DETAIL_FIELDS);
  if (data.openingHours !== undefined) data.openingHours = parseJsonField(data.openingHours);
  if (req.files?.logo) data.logo = fileUrl(req.files.logo[0]);
  if (req.files?.banner) data.banner = fileUrl(req.files.banner[0]);
  return data;
}

async function isSlugTaken(slug, exceptId) {
  const where = { slug };
  if (exceptId) where.id = { [Op.ne]: exceptId };
  return (await Shop.count({ where, paranoid: false })) > 0;
}

async function findShop(id) {
  const shop = await Shop.findByPk(id, { include: [{ model: User, as: 'owner' }] });
  if (!shop) throw new AppError('Shop not found', 404);
  return shop;
}

// Bell + email to the shop owner (account emails: sent even if order emails are off)
async function emailOwner(shop, subject, text, link = '/owner/shop') {
  await notifyUser(shop.ownerId, { type: 'shop', title: subject, body: text, link, buttonText: 'Open my shop', force: true });
}

/* ===== OWNER ===== */

// GET /api/shops/check-slug?slug=fresh-mart  -> { available: true/false }
exports.checkSlug = asyncHandler(async (req, res) => {
  const slug = slugify(req.query.slug || '');
  if (!slug) throw new AppError('Slug is required', 400);
  ok(res, { slug, available: !(await isSlugTaken(slug)) });
});

// POST /api/owner/shop  -> owner creates their shop (status = pending until admin approves)
exports.createMyShop = asyncHandler(async (req, res) => {
  const existing = await Shop.findOne({ where: { ownerId: req.user.id } });
  if (existing) throw new AppError('You already have a shop', 409);

  const slug = slugify(req.body.slug || req.body.name);
  if (!slug) throw new AppError('Shop URL is not valid', 400);
  if (await isSlugTaken(slug)) throw new AppError('This shop URL is already taken', 409);

  const shop = await Shop.create({ ...readDetails(req), slug, ownerId: req.user.id, status: 'pending' });
  await emailOwner(shop, 'Your shop is waiting for approval', `Thanks! "${shop.name}" was sent to the admin. You will get an email when it goes live. You can add products now.`, '/owner/products');
  await notifyAdmins({ type: 'shop_pending', title: 'New shop waiting for approval', body: `"${shop.name}" by ${req.user.name} (${req.user.email}).`, link: '/admin/shops', buttonText: 'Review shops' });
  ok(res, { shop }, 'Shop created. It will go live after admin approval.', 201);
});

// GET /api/owner/shop
exports.getMyShop = asyncHandler(async (req, res) => ok(res, { shop: req.shop }));

// PUT /api/owner/shop  -> edit details, logo, banner
exports.updateMyShop = asyncHandler(async (req, res) => {
  await req.shop.update(readDetails(req));
  ok(res, { shop: req.shop }, 'Shop updated');
});

// PUT /api/owner/shop/settings  -> pickup / delivery settings
exports.updateSettings = asyncHandler(async (req, res) => {
  const data = pick(req.body, ['pickupEnabled', 'deliveryEnabled', 'deliveryFee', 'minOrder', 'deliveryArea']);
  // A shop must offer at least one way to get the order
  const pickup = data.pickupEnabled ?? req.shop.pickupEnabled;
  const delivery = data.deliveryEnabled ?? req.shop.deliveryEnabled;
  if (!pickup && !delivery) throw new AppError('Turn on pickup or delivery (at least one)', 400);
  await req.shop.update(data);
  ok(res, { shop: req.shop }, 'Settings saved');
});

// PATCH /api/owner/shop/open  { isOpen: true/false }  -> temporary close (holiday)
exports.setOpen = asyncHandler(async (req, res) => {
  await req.shop.update({ isOpen: Boolean(req.body.isOpen) });
  ok(res, { shop: req.shop }, req.shop.isOpen ? 'Shop is open' : 'Shop is closed for new orders');
});

/* ===== PUBLIC ===== */

// GET /api/shops?q=  -> active shops only
exports.listPublic = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query);
  const where = { status: 'active' };
  if (req.query.q) where.name = { [Op.like]: `%${req.query.q}%` };
  const result = await Shop.findAndCountAll({
    where,
    limit,
    offset,
    order: [['name', 'ASC']],
    attributes: ['id', 'name', 'slug', 'logo', 'address', 'isOpen', 'pickupEnabled', 'deliveryEnabled'],
  });
  ok(res, paged(result, page, limit));
});

// GET /api/shops/:slug  -> shop page info (categories and products come in week 7)
exports.getBySlug = asyncHandler(async (req, res) => {
  const shop = await Shop.findOne({ where: { slug: req.params.slug, status: 'active' } });
  if (!shop) throw new AppError('Shop not found', 404);
  ok(res, { shop });
});

/* ===== ADMIN ===== */

// GET /api/admin/shops?status=&q=
exports.listAdmin = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query);
  const where = {};
  if (req.query.status) where.status = req.query.status;
  if (req.query.q) where.name = { [Op.like]: `%${req.query.q}%` };
  const result = await Shop.findAndCountAll({
    where,
    limit,
    offset,
    order: [['createdAt', 'DESC']],
    include: [{ model: User, as: 'owner', attributes: ['id', 'name', 'email'] }],
  });
  ok(res, paged(result, page, limit));
});

// GET /api/admin/shops/:id
exports.viewAdmin = asyncHandler(async (req, res) => ok(res, { shop: await findShop(req.params.id) }));

// PUT /api/admin/shops/:id
exports.updateAdmin = asyncHandler(async (req, res) => {
  const shop = await findShop(req.params.id);
  await shop.update(readDetails(req));
  ok(res, { shop }, 'Shop updated');
});

// PATCH /api/admin/shops/:id/approve
exports.approve = asyncHandler(async (req, res) => {
  const shop = await findShop(req.params.id);
  await shop.update({ status: 'active', rejectReason: null });
  await emailOwner(shop, 'Your shop is live', `Good news! "${shop.name}" is approved and now live.`);
  ok(res, { shop }, 'Shop approved');
});

// PATCH /api/admin/shops/:id/reject  { reason }
exports.reject = asyncHandler(async (req, res) => {
  const shop = await findShop(req.params.id);
  await shop.update({ status: 'rejected', rejectReason: req.body.reason });
  await emailOwner(shop, 'Your shop was not approved', `"${shop.name}" was not approved. Reason: ${req.body.reason}`);
  ok(res, { shop }, 'Shop rejected');
});

// PATCH /api/admin/shops/:id/suspend  -> hides shop and blocks orders
exports.suspend = asyncHandler(async (req, res) => {
  const shop = await findShop(req.params.id);
  await shop.update({ status: 'suspended' });
  await emailOwner(shop, 'Your shop is suspended', `"${shop.name}" has been suspended. Please contact support.`);
  ok(res, { shop }, 'Shop suspended');
});

// DELETE /api/admin/shops/:id  (soft delete, orders are kept)
exports.remove = asyncHandler(async (req, res) => {
  const shop = await findShop(req.params.id);
  await shop.destroy();
  ok(res, null, 'Shop deleted');
});
