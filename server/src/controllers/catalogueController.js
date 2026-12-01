// Week 4 Days 18-19 - Units (S14) and Shared Product Catalogue (S5)
const { Op } = require('sequelize');
const { Unit, CatalogueProduct, Category } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged, pick } = require('../utils/helpers');
const { fileUrl } = require('../middleware/upload');

/* ===== UNITS ===== */
const findUnit = async (id) => {
  const unit = await Unit.findByPk(id);
  if (!unit) throw new AppError('Unit not found', 404);
  return unit;
};

exports.units = {
  list: asyncHandler(async (req, res) => ok(res, { items: await Unit.findAll({ order: [['name', 'ASC']] }) })),
  create: asyncHandler(async (req, res) => {
    const unit = await Unit.create(pick(req.body, ['name', 'code']));
    ok(res, { unit }, 'Unit created', 201);
  }),
  update: asyncHandler(async (req, res) => {
    const unit = await findUnit(req.params.id);
    await unit.update(pick(req.body, ['name', 'code']));
    ok(res, { unit }, 'Unit updated');
  }),
  remove: asyncHandler(async (req, res) => {
    const unit = await findUnit(req.params.id);
    const used = await CatalogueProduct.count({ where: { unitId: unit.id } });
    if (used) throw new AppError(`This unit is used by ${used} product(s)`, 400);
    await unit.destroy();
    ok(res, null, 'Unit deleted');
  }),
};

/* ===== SHARED CATALOGUE ===== */
const FIELDS = ['name', 'barcode', 'brand', 'unitId', 'categoryId', 'description'];
const INCLUDE = [
  { model: Category, as: 'category', attributes: ['id', 'name'] },
  { model: Unit, as: 'unit', attributes: ['id', 'name', 'code'] },
];

async function findProduct(id) {
  const product = await CatalogueProduct.findByPk(id, { include: INCLUDE });
  if (!product) throw new AppError('Product not found', 404);
  return product;
}

// Clean the body: empty strings become null, and the category must be a GLOBAL category
async function readBody(req) {
  const data = pick(req.body, FIELDS);
  ['barcode', 'unitId', 'categoryId', 'brand'].forEach((k) => {
    if (data[k] === '') data[k] = null;
  });
  if (data.categoryId) {
    const cat = await Category.findOne({ where: { id: data.categoryId, shopId: null } });
    if (!cat) throw new AppError('Choose a valid global category', 400);
  }
  if (data.unitId) await findUnit(data.unitId);
  if (req.file) data.image = fileUrl(req.file);
  return data;
}

exports.catalogue = {
  // GET ?q=&categoryId=&brand=&page=&limit=   (admin, owner, staff)
  list: asyncHandler(async (req, res) => {
    const { page, limit, offset } = getPagination(req.query);
    const where = {};
    if (req.query.q) {
      // Search name, barcode or brand
      where[Op.or] = ['name', 'barcode', 'brand'].map((f) => ({ [f]: { [Op.like]: `%${req.query.q}%` } }));
    }
    if (req.query.categoryId) where.categoryId = req.query.categoryId;
    if (req.query.brand) where.brand = req.query.brand;
    const result = await CatalogueProduct.findAndCountAll({
      where,
      include: INCLUDE,
      limit,
      offset,
      order: [['name', 'ASC']],
      distinct: true, // correct count when using include
    });
    ok(res, paged(result, page, limit));
  }),

  // GET /brands  -> list of brands for the filter dropdown
  brands: asyncHandler(async (req, res) => {
    const rows = await CatalogueProduct.findAll({
      attributes: ['brand'],
      where: { brand: { [Op.ne]: null } },
      group: ['brand'],
      order: [['brand', 'ASC']],
    });
    ok(res, { items: rows.map((r) => r.brand) });
  }),

  view: asyncHandler(async (req, res) => ok(res, { product: await findProduct(req.params.id) })),

  create: asyncHandler(async (req, res) => {
    const created = await CatalogueProduct.create(await readBody(req));
    ok(res, { product: await findProduct(created.id) }, 'Product created', 201);
  }),

  // Shop copies (week 5) keep their own price and stock, so editing here is safe
  update: asyncHandler(async (req, res) => {
    const product = await findProduct(req.params.id);
    await product.update(await readBody(req));
    ok(res, { product: await findProduct(product.id) }, 'Product updated');
  }),

  // Soft delete: shops that already copied this product keep their copy
  remove: asyncHandler(async (req, res) => {
    const product = await findProduct(req.params.id);
    await product.destroy();
    ok(res, null, 'Product deleted');
  }),
};
