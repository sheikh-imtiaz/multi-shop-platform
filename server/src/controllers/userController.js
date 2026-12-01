// Week 3 Day 11 - User management by admin (S2)
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { User, Shop, Order } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged, pick } = require('../utils/helpers');

const findUser = async (id) => {
  const user = await User.findByPk(id);
  if (!user) throw new AppError('User not found', 404);
  return user;
};

// GET /api/admin/users?role=&status=&q=&page=&limit=
exports.list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query);
  const where = {};
  if (req.query.role) where.role = req.query.role;
  if (req.query.status) where.status = req.query.status;
  if (req.query.q) {
    // Search by name or email
    where[Op.or] = [{ name: { [Op.like]: `%${req.query.q}%` } }, { email: { [Op.like]: `%${req.query.q}%` } }];
  }
  const result = await User.findAndCountAll({ where, limit, offset, order: [['createdAt', 'DESC']] });
  ok(res, paged(result, page, limit));
});

// GET /api/admin/users/:id  -> profile, linked shop, order count
exports.view = asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  const shop = await Shop.findOne({ where: { ownerId: user.id } });
  const orderCount = await Order.count({ where: { buyerId: user.id } });
  ok(res, { user, shop, orderCount });
});

// POST /api/admin/users  -> admin creates an admin or owner account (already verified)
exports.create = asyncHandler(async (req, res) => {
  const { name, email, phone, password, role } = req.body;
  if (!['admin', 'owner'].includes(role)) throw new AppError('Role must be admin or owner', 400);
  const existing = await User.findOne({ where: { email }, paranoid: false });
  if (existing) throw new AppError('This email is already registered', 409);

  const user = await User.create({
    name,
    email,
    phone,
    role,
    passwordHash: await bcrypt.hash(password, 10),
    emailVerified: true,
  });
  ok(res, { user }, 'User created', 201);
});

// PUT /api/admin/users/:id  { name, email, phone, role }
exports.update = asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  const data = pick(req.body, ['name', 'email', 'phone', 'role']);
  // Stop the admin removing their own admin role by mistake
  if (user.id === req.user.id && data.role && data.role !== 'admin') {
    throw new AppError('You cannot change your own role', 400);
  }
  await user.update(data);
  ok(res, { user }, 'User updated');
});

// PATCH /api/admin/users/:id/status  { status: 'active' | 'inactive' }
exports.setStatus = asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  if (user.id === req.user.id) throw new AppError('You cannot deactivate yourself', 400);
  await user.update({ status: req.body.status, refreshTokenHash: null });
  ok(res, { user }, `User ${req.body.status === 'active' ? 'activated' : 'deactivated'}`);
});

// DELETE /api/admin/users/:id  (soft delete)
exports.remove = asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  if (user.id === req.user.id) throw new AppError('You cannot delete yourself', 400);
  await user.destroy();
  ok(res, null, 'User deleted');
});
