// Week 3 Day 15 - Shop staff (S3: manage staff)
// Only the shop owner can manage staff. Each staff member is a user with role "staff".
const bcrypt = require('bcryptjs');
const { sequelize, User, ShopStaff } = require('../models');
const { AppError, asyncHandler, ok, pick } = require('../utils/helpers');
const { notifyUser } = require('../services/notify');

// Find a staff link that belongs to THIS owner's shop
async function findStaffLink(shopId, userId) {
  const link = await ShopStaff.findOne({
    where: { shopId, userId },
    include: [{ model: User, as: 'user' }],
  });
  if (!link || !link.user) throw new AppError('Staff member not found', 404);
  return link;
}

// GET /api/owner/staff
exports.list = asyncHandler(async (req, res) => {
  const links = await ShopStaff.findAll({
    where: { shopId: req.shop.id },
    include: [{ model: User, as: 'user' }],
    order: [['createdAt', 'ASC']],
  });
  ok(res, { items: links.filter((l) => l.user).map((l) => l.user) });
});

// POST /api/owner/staff  { name, email, phone, password }
exports.create = asyncHandler(async (req, res) => {
  const { name, email, phone, password } = req.body;
  const existing = await User.findOne({ where: { email }, paranoid: false });
  if (existing) throw new AppError('This email is already registered', 409);

  // Transaction: the user and the link are saved together, or neither is saved
  const user = await sequelize.transaction(async (t) => {
    const u = await User.create(
      { name, email, phone, role: 'staff', emailVerified: true, passwordHash: await bcrypt.hash(password, 10) },
      { transaction: t }
    );
    await ShopStaff.create({ shopId: req.shop.id, userId: u.id }, { transaction: t });
    return u;
  });
  await notifyUser(user, {
    type: 'welcome',
    title: `You were added to ${req.shop.name}`,
    body: `${req.user.name} added you as staff at ${req.shop.name}. Log in with this email and the password they gave you, then change it in your profile.`,
    link: '/login',
    buttonText: 'Log in',
    force: true,
  });
  ok(res, { user }, 'Staff member added', 201);
});

// PUT /api/owner/staff/:userId  { name, phone, status }
exports.update = asyncHandler(async (req, res) => {
  const link = await findStaffLink(req.shop.id, req.params.userId);
  await link.user.update(pick(req.body, ['name', 'phone', 'status']));
  ok(res, { user: link.user }, 'Staff member updated');
});

// DELETE /api/owner/staff/:userId
exports.remove = asyncHandler(async (req, res) => {
  const link = await findStaffLink(req.shop.id, req.params.userId);
  await sequelize.transaction(async (t) => {
    await link.user.destroy({ transaction: t });
    await link.destroy({ transaction: t });
  });
  ok(res, null, 'Staff member removed');
});
