// Week 8 Day 36 - Buyer address book (create, list, edit, delete, set default)
const { sequelize, Address } = require('../models');
const { AppError, asyncHandler, ok, pick } = require('../utils/helpers');

const FIELDS = ['label', 'line1', 'suburb', 'city', 'postcode', 'phone'];

async function findAddress(req) {
  const address = await Address.findOne({ where: { id: req.params.id, userId: req.user.id } });
  if (!address) throw new AppError('Address not found', 404);
  return address;
}

// Only one default address per user
async function makeDefault(userId, addressId, t) {
  await Address.update({ isDefault: false }, { where: { userId }, transaction: t });
  await Address.update({ isDefault: true }, { where: { id: addressId, userId }, transaction: t });
}

exports.list = asyncHandler(async (req, res) => {
  const items = await Address.findAll({
    where: { userId: req.user.id },
    order: [['isDefault', 'DESC'], ['createdAt', 'ASC']],
  });
  ok(res, { items });
});

exports.create = asyncHandler(async (req, res) => {
  const count = await Address.count({ where: { userId: req.user.id } });
  if (count >= 10) throw new AppError('You can save up to 10 addresses', 400);
  const address = await sequelize.transaction(async (t) => {
    const a = await Address.create({ ...pick(req.body, FIELDS), userId: req.user.id }, { transaction: t });
    // The first address, or one marked default, becomes the default
    if (count === 0 || req.body.isDefault === true) await makeDefault(req.user.id, a.id, t);
    return a;
  });
  ok(res, { address: await address.reload() }, 'Address saved', 201);
});

exports.update = asyncHandler(async (req, res) => {
  const address = await findAddress(req);
  await sequelize.transaction(async (t) => {
    await address.update(pick(req.body, FIELDS), { transaction: t });
    if (req.body.isDefault === true) await makeDefault(req.user.id, address.id, t);
  });
  ok(res, { address: await address.reload() }, 'Address updated');
});

exports.remove = asyncHandler(async (req, res) => {
  const address = await findAddress(req);
  await address.destroy();
  // If the default was deleted, make the oldest remaining address the default
  if (address.isDefault) {
    const next = await Address.findOne({ where: { userId: req.user.id }, order: [['createdAt', 'ASC']] });
    if (next) await next.update({ isDefault: true });
  }
  ok(res, null, 'Address deleted');
});
