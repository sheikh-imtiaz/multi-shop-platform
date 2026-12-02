// Week 5 - Shop product management (S6)
// Every query uses req.shop.id, so an owner or staff member only ever sees their own shop's products.
const { Op, col, where: sqlWhere } = require('sequelize');
const { sequelize, Product, Category, Unit, CatalogueProduct } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged, pick } = require('../utils/helpers');
const { fileUrl } = require('../middleware/upload');
const { effectivePrice, isLowStock } = require('../utils/pricing');

const MAX_IMAGES = 5;
const FIELDS = ['name', 'barcode', 'brand', 'description', 'price', 'salePrice', 'stock', 'lowStockLevel', 'unitId', 'categoryId'];
const INCLUDE = [
  { model: Category, as: 'category', attributes: ['id', 'name'] },
  { model: Unit, as: 'unit', attributes: ['id', 'name', 'code'] },
];

const toBool = (v) => v === true || v === 'true' || v === '1' || v === 1;

// Add helper fields the UI needs (low stock flag, price after sale)
const present = (p) => {
  const json = p.toJSON();
  return { ...json, lowStock: isLowStock(json), finalPrice: effectivePrice(json) };
};

async function findProduct(req, id) {
  const product = await Product.findOne({ where: { id, shopId: req.shop.id }, include: INCLUDE });
  if (!product) throw new AppError('Product not found', 404);
  return product;
}

// A product's category must be one of THIS shop's categories
async function checkCategory(req, categoryId) {
  if (!categoryId) return null;
  const cat = await Category.findOne({ where: { id: categoryId, shopId: req.shop.id } });
  if (!cat) throw new AppError('Choose one of your shop categories', 400);
  return cat.id;
}

// Read the form. Empty strings become null; numbers are checked.
async function readBody(req, existing) {
  const data = pick(req.body, FIELDS);
  ['barcode', 'brand', 'unitId', 'categoryId', 'salePrice', 'description'].forEach((k) => {
    if (data[k] === '') data[k] = null;
  });
  if (data.categoryId !== undefined) data.categoryId = await checkCategory(req, data.categoryId);
  if (data.unitId && !(await Unit.findByPk(data.unitId))) throw new AppError('Unit not found', 400);

  const price = data.price !== undefined ? Number(data.price) : Number(existing?.price);
  if (data.price !== undefined && (Number.isNaN(price) || price < 0)) throw new AppError('Price must be 0 or more', 400);
  if (data.salePrice !== undefined && data.salePrice !== null) {
    const sale = Number(data.salePrice);
    if (Number.isNaN(sale) || sale < 0) throw new AppError('Sale price must be 0 or more', 400);
    if (sale >= price) throw new AppError('Sale price must be lower than the normal price', 400);
  }
  ['stock', 'lowStockLevel'].forEach((k) => {
    if (data[k] !== undefined && (!Number.isInteger(Number(data[k])) || Number(data[k]) < 0)) {
      throw new AppError(`${k} must be a whole number, 0 or more`, 400);
    }
  });
  if (req.body.isActive !== undefined) data.isActive = toBool(req.body.isActive);

  // Images: keep the ones the user did not remove, then add new uploads
  if (req.files?.length || req.body.keepImages !== undefined) {
    let keep = existing?.images || [];
    if (req.body.keepImages !== undefined) {
      try {
        keep = JSON.parse(req.body.keepImages);
      } catch {
        keep = [];
      }
      // Only allow images this product already had (stops linking to random paths)
      keep = keep.filter((img) => (existing?.images || []).includes(img));
    }
    const images = [...keep, ...(req.files || []).map(fileUrl)];
    if (images.length > MAX_IMAGES) throw new AppError(`A product can have up to ${MAX_IMAGES} images`, 400);
    data.images = images;
  }
  return data;
}

// GET /api/owner/products?q=&categoryId=&status=active|inactive&lowStock=true&sort=&page=
exports.list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query);
  const where = { shopId: req.shop.id };
  const and = [];
  if (req.query.q) {
    where[Op.or] = ['name', 'barcode', 'brand'].map((f) => ({ [f]: { [Op.like]: `%${req.query.q}%` } }));
  }
  if (req.query.categoryId) where.categoryId = req.query.categoryId === 'none' ? null : req.query.categoryId;
  if (req.query.status === 'active') where.isActive = true;
  if (req.query.status === 'inactive') where.isActive = false;
  // Low stock = stock is at or below the product's own warning level (compare two columns)
  if (toBool(req.query.lowStock)) and.push(sqlWhere(col('stock'), Op.lte, col('lowStockLevel')));
  if (and.length) where[Op.and] = and;

  const SORTS = {
    name: [['name', 'ASC']],
    newest: [['createdAt', 'DESC']],
    stock: [['stock', 'ASC']],
    featured: [['isFeatured', 'DESC'], ['name', 'ASC']],
    price_asc: [['price', 'ASC']],
    price_desc: [['price', 'DESC']],
  };
  const result = await Product.findAndCountAll({
    where,
    include: INCLUDE,
    limit,
    offset,
    distinct: true,
    order: SORTS[req.query.sort] || SORTS.name,
  });
  ok(res, paged({ count: result.count, rows: result.rows.map(present) }, page, limit));
});

// GET /api/owner/products/low-stock-count  -> number for the warning badge
exports.lowStockCount = asyncHandler(async (req, res) => {
  const count = await Product.count({
    where: { shopId: req.shop.id, isActive: true, [Op.and]: [sqlWhere(col('stock'), Op.lte, col('lowStockLevel'))] },
  });
  ok(res, { count });
});

// GET /api/owner/products/:id
exports.view = asyncHandler(async (req, res) => ok(res, { product: present(await findProduct(req, req.params.id)) }));

// POST /api/owner/products  (own product, up to 5 images)
exports.create = asyncHandler(async (req, res) => {
  const data = await readBody(req, null);
  if (data.price === undefined) throw new AppError('Price is required', 400);
  if (data.barcode && (await Product.count({ where: { shopId: req.shop.id, barcode: data.barcode } }))) {
    throw new AppError('You already have a product with this barcode', 409);
  }
  const created = await Product.create({ ...data, shopId: req.shop.id, images: data.images || [] });
  ok(res, { product: present(await findProduct(req, created.id)) }, 'Product created', 201);
});

// PUT /api/owner/products/:id
exports.update = asyncHandler(async (req, res) => {
  const product = await findProduct(req, req.params.id);
  const data = await readBody(req, product);
  if (data.barcode && data.barcode !== product.barcode) {
    const dup = await Product.count({ where: { shopId: req.shop.id, barcode: data.barcode, id: { [Op.ne]: product.id } } });
    if (dup) throw new AppError('You already have a product with this barcode', 409);
  }
  await product.update(data);
  ok(res, { product: present(await findProduct(req, product.id)) }, 'Product updated');
});

// PATCH /api/owner/products/:id/status  { isActive }
exports.setActive = asyncHandler(async (req, res) => {
  const product = await findProduct(req, req.params.id);
  await product.update({ isActive: toBool(req.body.isActive) });
  ok(res, { product: present(product) }, product.isActive ? 'Product is visible to buyers' : 'Product hidden');
});

// PATCH /api/owner/products/:id/stock  { stock } to set, or { adjust: -2 } to add / remove
exports.updateStock = asyncHandler(async (req, res) => {
  const product = await findProduct(req, req.params.id);
  let stock;
  if (req.body.adjust !== undefined) stock = Number(product.stock) + Number(req.body.adjust);
  else stock = Number(req.body.stock);
  if (!Number.isInteger(stock) || stock < 0) throw new AppError('Stock must be a whole number, 0 or more', 400);
  await product.update({ stock });
  ok(res, { product: present(product) }, 'Stock updated');
});

// DELETE /api/owner/products/:id  (soft delete, past orders keep their copy of the name and price)
exports.remove = asyncHandler(async (req, res) => {
  const product = await findProduct(req, req.params.id);
  await product.destroy();
  ok(res, null, 'Product deleted');
});

// POST /api/owner/products/from-catalogue
// { categoryId?, items: [{ catalogueProductId, price, stock, salePrice? }] }
// Copies shared catalogue products into the shop. Products already added are skipped.
exports.addFromCatalogue = asyncHandler(async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) throw new AppError('Select at least one product', 400);
  if (items.length > 200) throw new AppError('Add up to 200 products at a time', 400);
  const categoryId = await checkCategory(req, req.body.categoryId);

  const ids = items.map((i) => Number(i.catalogueProductId));
  const sources = await CatalogueProduct.findAll({ where: { id: ids } });
  const byId = new Map(sources.map((s) => [s.id, s]));

  // Which ones does this shop already have?
  const existing = await Product.findAll({ where: { shopId: req.shop.id, catalogueProductId: ids }, attributes: ['catalogueProductId'] });
  const already = new Set(existing.map((e) => e.catalogueProductId));

  const toCreate = [];
  const skipped = [];
  for (const item of items) {
    const src = byId.get(Number(item.catalogueProductId));
    const price = Number(item.price);
    const stock = Number(item.stock ?? 0);
    if (!src) skipped.push({ id: item.catalogueProductId, reason: 'Not found in catalogue' });
    else if (already.has(src.id)) skipped.push({ id: src.id, name: src.name, reason: 'Already in your shop' });
    else if (Number.isNaN(price) || price < 0) skipped.push({ id: src.id, name: src.name, reason: 'Price is missing' });
    else if (!Number.isInteger(stock) || stock < 0) skipped.push({ id: src.id, name: src.name, reason: 'Stock must be 0 or more' });
    else {
      already.add(src.id); // stops the same product twice in one request
      toCreate.push({
        shopId: req.shop.id,
        catalogueProductId: src.id,
        categoryId,
        unitId: src.unitId,
        name: src.name,
        barcode: src.barcode,
        brand: src.brand,
        description: src.description,
        images: src.image ? [src.image] : [],
        price,
        salePrice: item.salePrice ? Number(item.salePrice) : null,
        stock,
      });
    }
  }

  await sequelize.transaction((t) => Product.bulkCreate(toCreate, { transaction: t }));
  ok(res, { added: toCreate.length, skipped }, `${toCreate.length} product(s) added to your shop`, 201);
});

// GET /api/owner/products/catalogue-ids  -> catalogue ids already in this shop (to grey them out in the picker)
exports.catalogueIds = asyncHandler(async (req, res) => {
  const rows = await Product.findAll({
    where: { shopId: req.shop.id, catalogueProductId: { [Op.ne]: null } },
    attributes: ['catalogueProductId'],
  });
  ok(res, { items: rows.map((r) => r.catalogueProductId) });
});
