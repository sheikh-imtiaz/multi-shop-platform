// Week 2 Day 10 - Own profile (S1: view, edit, delete)
const { User, Shop, ShopStaff } = require('../models');
const { AppError, asyncHandler, ok, pick } = require('../utils/helpers');

// GET /api/profile/me  -> user plus their shop (if owner or staff)
exports.getMe = asyncHandler(async (req, res) => {
  const user = req.user.toJSON();
  let shop = null;
  if (user.role === 'owner') {
    shop = await Shop.findOne({ where: { ownerId: user.id } });
  } else if (user.role === 'staff') {
    const link = await ShopStaff.findOne({ where: { userId: user.id } });
    if (link) shop = await Shop.findByPk(link.shopId);
  }
  ok(res, { user, shop });
});

// PUT /api/profile/me  { name, phone, address }
exports.updateMe = asyncHandler(async (req, res) => {
  // Email and role cannot be changed here
  const data = pick(req.body, ['name', 'phone', 'address']);
  if (req.body.notifyEmail !== undefined) data.notifyEmail = req.body.notifyEmail === true || req.body.notifyEmail === 'true'; // week 10
  await req.user.update(data);
  ok(res, { user: req.user }, 'Profile updated');
});

// DELETE /api/profile/me  (buyers only; soft delete keeps their orders for shop records)
exports.deleteMe = asyncHandler(async (req, res) => {
  if (req.user.role !== 'buyer') throw new AppError('Only buyer accounts can be deleted here', 403);
  await User.update({ refreshTokenHash: null }, { where: { id: req.user.id } });
  await req.user.destroy();
  ok(res, null, 'Account deleted');
});
