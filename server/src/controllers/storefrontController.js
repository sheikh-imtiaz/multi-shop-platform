// Week 7 Days 31-32 - Buyer shop page: categories, product search / filter / sort, product detail (S8)
const { Op } = require('sequelize');
const { Shop, Category, Product, Unit } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged } = require('../utils/helpers');
const { buildTree } = require('./categoryController');
const { effectivePrice, money } = require('../utils/pricing');

// Only active shops can be browsed
async function findActiveShop(slug) {
  const shop = await Shop.findOne({ where: { slug, status: 'active' } });
  if (!shop) throw new AppError('Shop not found', 404);
  return shop;
}

// What a buyer sees about a product (no cost or warning levels)
const publicProduct = (p) => ({
  id: p.id,
  name: p.name,
  brand: p.brand,
  description: p.description,
  images: p.images || [],
  price: money(p.price),
  salePrice: p.salePrice === null ? null : money(p.salePrice),
  finalPrice: effectivePrice(p),
  inStock: p.stock > 0,
  stock: p.stock, // used to limit quantity in the cart
  unit: p.unit ? { code: p.unit.code, name: p.unit.name } : null,
  categoryId: p.categoryId,
  categoryName: p.category ? p.category.name : undefined, // used for the picture placeholder
  isFeatured: Boolean(p.isFeatured),
});

// All ids under a category (the category itself + children + grandchildren ...)
function descendantIds(categories, rootId) {
  const ids = [Number(rootId)];
  for (let i = 0; i < ids.length; i++) {
    categories.filter((c) => c.parentId === ids[i]).forEach((c) => ids.push(c.id));
  }
  return ids;
}

module.exports.findActiveShop = findActiveShop;
module.exports.publicProduct = publicProduct;

// GET /api/shops/:slug/categories -> active categories that contain active products (as a tree)
module.exports.categories = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  const categories = await Category.findAll({ where: { shopId: shop.id, isActive: true }, order: [['sortOrder', 'ASC']] });
  const products = await Product.findAll({ where: { shopId: shop.id, isActive: true }, attributes: ['categoryId'] });

  // Count products per category, then add each count to all parent categories
  const direct = new Map();
  products.forEach((p) => p.categoryId && direct.set(p.categoryId, (direct.get(p.categoryId) || 0) + 1));
  const byId = new Map(categories.map((c) => [c.id, c]));
  const total = new Map();
  direct.forEach((count, catId) => {
    let current = byId.get(catId);
    while (current) {
      total.set(current.id, (total.get(current.id) || 0) + count);
      current = current.parentId ? byId.get(current.parentId) : null;
    }
  });

  const withProducts = categories.filter((c) => total.get(c.id) > 0);
  withProducts.forEach((c) => c.setDataValue('productCount', total.get(c.id)));
  ok(res, { items: buildTree(withProducts) });
});

// GET /api/shops/:slug/products?q=&categoryId=&minPrice=&maxPrice=&inStock=true&sort=&page=&limit=
module.exports.products = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  const { page, limit, offset } = getPagination({ ...req.query, limit: req.query.limit || 24 });
  const where = { shopId: shop.id, isActive: true };

  if (req.query.q) {
    where[Op.or] = [{ name: { [Op.like]: `%${req.query.q}%` } }, { brand: { [Op.like]: `%${req.query.q}%` } }];
  }
  if (req.query.categoryId) {
    // Choosing "Dairy" also shows products in "Milk" and "Cheese"
    const cats = await Category.findAll({ where: { shopId: shop.id, isActive: true }, attributes: ['id', 'parentId'] });
    where.categoryId = descendantIds(cats, req.query.categoryId);
  }
  if (req.query.inStock === 'true') where.stock = { [Op.gt]: 0 };
  // Price filter uses the normal price (simple and fast). Sale items show their lower price in the card.
  if (req.query.minPrice || req.query.maxPrice) {
    where.price = {};
    if (req.query.minPrice) where.price[Op.gte] = Number(req.query.minPrice);
    if (req.query.maxPrice) where.price[Op.lte] = Number(req.query.maxPrice);
  }

  const SORTS = {
    featured: [['isFeatured', 'DESC'], ['name', 'ASC']], // owner's featured products first
    name: [['name', 'ASC']],
    price_asc: [['price', 'ASC']],
    price_desc: [['price', 'DESC']],
    newest: [['createdAt', 'DESC']],
  };
  const result = await Product.findAndCountAll({
    where,
    include: [
      { model: Unit, as: 'unit', attributes: ['code', 'name'] },
      { model: Category, as: 'category', attributes: ['name'] },
    ],
    order: SORTS[req.query.sort] || SORTS.featured,
    limit,
    offset,
    distinct: true,
  });
  ok(res, paged({ count: result.count, rows: result.rows.map(publicProduct) }, page, limit));
});

// GET /api/shops/:slug/products/:id
module.exports.product = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  const p = await Product.findOne({
    where: { id: req.params.id, shopId: shop.id, isActive: true },
    include: [
      { model: Unit, as: 'unit', attributes: ['code', 'name'] },
      { model: Category, as: 'category', attributes: ['id', 'name'] },
    ],
  });
  if (!p) throw new AppError('Product not found', 404);
  ok(res, { product: { ...publicProduct(p), category: p.category } });
});

// GET /api/deals?type=sale|new&limit=10  -> products from all active shops for the home page
//   sale = products with a sale price (biggest discount first); new = newest products
module.exports.deals = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 10, 30);
  const where = { isActive: true, stock: { [Op.gt]: 0 } };
  if (req.query.type !== 'new') where.salePrice = { [Op.ne]: null };
  const rows = await Product.findAll({
    where,
    include: [
      { model: Shop, as: 'shop', where: { status: 'active' }, attributes: ['name', 'slug'] },
      { model: Unit, as: 'unit', attributes: ['code', 'name'] },
      { model: Category, as: 'category', attributes: ['name'] },
    ],
    order: [['createdAt', 'DESC']],
    // Read extra rows, then sort by discount in JavaScript (works the same on MySQL and SQLite)
    limit: limit * 3,
  });
  let items = rows.map((p) => ({ ...publicProduct(p), shop: { name: p.shop.name, slug: p.shop.slug } }));
  if (req.query.type !== 'new') {
    items = items.filter((i) => i.finalPrice < i.price).sort((a, b) => b.price - b.finalPrice - (a.price - a.finalPrice) || (b.price - b.finalPrice) / b.price - (a.price - a.finalPrice) / a.price);
  }
  ok(res, { items: items.slice(0, limit) });
});
