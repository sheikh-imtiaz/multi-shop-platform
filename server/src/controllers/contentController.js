// Home page content: banners, home sections, blog posts, brands, newsletter subscribers.
//   - makeCrud(): one small factory gives list / create / update / delete for each content type (admin)
//   - home(): everything the home page needs in ONE request
//   - products(): products from ALL shops (the "Shop" page), filtered by category name
//   - owner banners and "featured" products for shop owners
const { Op } = require('sequelize');
const { Banner, HomeSection, BlogPost, Brand, Subscriber, Product, Category, Shop, Unit, THEMES } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged, pick, slugify, cleanEmail } = require('../utils/helpers');
const { fileUrl } = require('../middleware/upload');
const { publicProduct } = require('./storefrontController');
const { toCsv } = require('../utils/csv');
const { sendMail } = require('../config/mail');

const toBool = (v) => v === true || v === 'true' || v === '1' || v === 1;
const emptyToNull = (data, keys) => keys.forEach((k) => data[k] === '' && (data[k] = null));

/* ======================= Generic admin CRUD ======================= */
// config: { Model, fields, booleans, order, prepare(data, req, record) }
function makeCrud({ Model, fields, booleans = [], order = [['sortOrder', 'ASC'], ['id', 'ASC']], prepare, where = () => ({}) }) {
  async function find(req) {
    const record = await Model.findOne({ where: { id: req.params.id, ...where(req) } });
    if (!record) throw new AppError('Not found', 404);
    return record;
  }
  async function read(req, record) {
    const data = pick(req.body, fields);
    booleans.forEach((b) => req.body[b] !== undefined && (data[b] = toBool(req.body[b])));
    if (data.theme && !THEMES.includes(data.theme)) throw new AppError('Unknown colour theme', 400);
    if (req.file) data.image = fileUrl(req.file);
    if (req.body.removeImage === 'true') data.image = null;
    emptyToNull(data, ['startsAt', 'endsAt', 'publishedAt', 'link', 'subtitle', 'text', 'buttonText', 'emoji', 'priceText', 'badgeText', 'logo', 'excerpt']);
    ['sortOrder', 'productLimit'].forEach((k) => data[k] === '' && (data[k] = k === 'sortOrder' ? 0 : 5)); // empty number boxes
    if (prepare) await prepare(data, req, record);
    return data;
  }
  return {
    list: asyncHandler(async (req, res) => {
      const filter = { ...where(req) };
      if (req.query.placement) filter.placement = req.query.placement;
      if (req.query.type) filter.type = req.query.type;
      ok(res, { items: await Model.findAll({ where: filter, order }) });
    }),
    create: asyncHandler(async (req, res) => {
      const record = await Model.create({ ...(await read(req, null)), ...where(req) });
      ok(res, { item: record }, 'Saved', 201);
    }),
    update: asyncHandler(async (req, res) => {
      const record = await find(req);
      await record.update(await read(req, record));
      ok(res, { item: record }, 'Saved');
    }),
    remove: asyncHandler(async (req, res) => {
      await (await find(req)).destroy();
      ok(res, null, 'Deleted');
    }),
  };
}

const BANNER_FIELDS = ['placement', 'title', 'subtitle', 'text', 'buttonText', 'link', 'theme', 'emoji', 'priceText', 'sortOrder', 'startsAt', 'endsAt'];

exports.banners = makeCrud({
  Model: Banner,
  fields: BANNER_FIELDS,
  booleans: ['isActive'],
  order: [['placement', 'ASC'], ['sortOrder', 'ASC'], ['id', 'ASC']],
  where: () => ({ shopId: null }), // admin banners are not linked to a shop
  prepare: (data) => {
    if (data.placement === 'shop') throw new AppError('Shop banners are made by shop owners', 400);
  },
});

exports.sections = makeCrud({
  Model: HomeSection,
  fields: ['type', 'title', 'categoryName', 'badgeText', 'theme', 'emoji', 'productLimit', 'sortOrder'],
  booleans: ['isActive'],
  order: [['type', 'ASC'], ['sortOrder', 'ASC'], ['id', 'ASC']],
  prepare: (data) => {
    if (data.productLimit !== undefined) data.productLimit = Math.min(Math.max(Number(data.productLimit) || 5, 1), 12);
  },
});

exports.blog = makeCrud({
  Model: BlogPost,
  fields: ['title', 'excerpt', 'content', 'emoji', 'theme', 'author', 'publishedAt'],
  booleans: ['isPublished'],
  order: [['publishedAt', 'DESC'], ['id', 'DESC']],
  prepare: async (data, req, record) => {
    // URL from the title; must be unique
    if (req.body.slug || (!record && data.title)) {
      const slug = slugify(req.body.slug || data.title);
      const clash = await BlogPost.findOne({ where: { slug, ...(record ? { id: { [Op.ne]: record.id } } : {}) } });
      data.slug = clash ? `${slug}-${Date.now().toString(36)}` : slug;
    }
    if (!record && !data.publishedAt) data.publishedAt = new Date();
  },
});

exports.brands = makeCrud({ Model: Brand, fields: ['name', 'link', 'sortOrder'], booleans: ['isActive'] });

/* ======================= Newsletter ======================= */
exports.subscribe = asyncHandler(async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new AppError('Enter a valid email', 400);
  const [, created] = await Subscriber.findOrCreate({ where: { email } });
  if (created) {
    await sendMail({ to: email, subject: 'You are subscribed', html: '<p>Thanks for signing up! We will email you deals and news from local shops. You can unsubscribe at any time by replying to this email.</p>', buttonText: 'See today\'s deals', buttonUrl: `${process.env.CLIENT_URL}/products?onSale=true` });
  }
  ok(res, null, 'Thanks! You are subscribed.');
});

exports.subscribers = asyncHandler(async (req, res) => {
  const rows = await Subscriber.findAll({ order: [['createdAt', 'DESC']] });
  if (req.query.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="subscribers.csv"');
    return res.send(toCsv(['email', 'createdAt'], rows.map((r) => r.toJSON())));
  }
  ok(res, { items: rows });
});

exports.removeSubscriber = asyncHandler(async (req, res) => {
  await Subscriber.destroy({ where: { id: req.params.id } });
  ok(res, null, 'Removed');
});

/* ======================= Public: home page ======================= */
// Banner is live when active and today is inside its optional date range
const liveBanner = () => {
  const now = new Date();
  return {
    isActive: true,
    [Op.and]: [{ [Op.or]: [{ startsAt: null }, { startsAt: { [Op.lte]: now } }] }, { [Op.or]: [{ endsAt: null }, { endsAt: { [Op.gte]: now } }] }],
  };
};

const PRODUCT_INCLUDE = (categoryWhere) => [
  { model: Shop, as: 'shop', where: { status: 'active' }, attributes: ['name', 'slug'] },
  { model: Category, as: 'category', attributes: ['name'], ...(categoryWhere ? { where: categoryWhere } : {}) },
  { model: Unit, as: 'unit', attributes: ['code', 'name'] },
];
const cardProduct = (p) => ({ ...publicProduct(p), categoryName: p.category?.name || null, shop: { name: p.shop.name, slug: p.shop.slug } });

// Products of one category name from all shops: featured first, then on sale, then newest
async function sectionProducts(categoryName, limit) {
  const rows = await Product.findAll({
    where: { isActive: true, stock: { [Op.gt]: 0 } },
    include: PRODUCT_INCLUDE({ name: categoryName }),
    order: [['isFeatured', 'DESC'], ['createdAt', 'DESC']],
    limit: limit * 8,
  });
  const items = rows.map(cardProduct);
  // On-sale items next after featured ones (sorted in JavaScript so it works on every database)
  items.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || Number(b.finalPrice < b.price) - Number(a.finalPrice < a.price));
  // Mix shops (no more than 2 from one shop) and do not show the same product name twice
  const perShop = {};
  const names = new Set();
  return items
    .filter((i) => {
      const base = i.name.toLowerCase();
      if (names.has(base)) return false;
      if ((perShop[i.shop.slug] = (perShop[i.shop.slug] || 0) + 1) > 2) return false;
      names.add(base);
      return true;
    })
    .slice(0, limit);
}

// Category names across all active shops with product counts (the "Categories" menu)
async function categoryMenu() {
  const rows = await Category.findAll({
    where: { shopId: { [Op.ne]: null }, isActive: true, parentId: null },
    include: [{ model: Shop, as: 'shop', where: { status: 'active' }, attributes: [] }],
    attributes: ['id', 'name'],
  });
  const counts = await Product.count({ where: { isActive: true, categoryId: rows.map((r) => r.id) }, group: ['categoryId'] });
  const byId = new Map(counts.map((c) => [c.categoryId, Number(c.count)]));
  const byName = new Map();
  rows.forEach((r) => byName.set(r.name, (byName.get(r.name) || 0) + (byId.get(r.id) || 0)));
  return [...byName.entries()].filter(([, n]) => n > 0).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

// GET /api/home
exports.home = asyncHandler(async (req, res) => {
  const banners = await Banner.findAll({ where: { shopId: null, ...liveBanner() }, order: [['sortOrder', 'ASC'], ['id', 'ASC']] });
  const group = (placement) => banners.filter((b) => b.placement === placement);
  const sections = await HomeSection.findAll({ where: { isActive: true }, order: [['sortOrder', 'ASC'], ['id', 'ASC']] });

  const withProducts = async (list) =>
    Promise.all(list.map(async (s) => ({ ...s.toJSON(), products: await sectionProducts(s.categoryName, s.type === 'tabs' ? Math.max(s.productLimit, 4) : s.productLimit) })));

  ok(res, {
    categories: await categoryMenu(),
    banners: { hero: group('hero'), side: group('side').slice(0, 3), wide: group('wide').slice(0, 2), big: group('big')[0] || null, offer: group('offer').slice(0, 4) },
    tabs: await withProducts(sections.filter((s) => s.type === 'tabs')),
    rows: await withProducts(sections.filter((s) => s.type === 'row')),
    blog: await BlogPost.findAll({ where: { isPublished: true }, order: [['publishedAt', 'DESC']], limit: 3, attributes: { exclude: ['content'] } }),
    brands: await Brand.findAll({ where: { isActive: true }, order: [['sortOrder', 'ASC'], ['id', 'ASC']], limit: 12 }),
  });
});

// GET /api/products?category=&q=&onSale=true&sort=&page=&limit=  -> products from all shops
exports.products = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination({ ...req.query, limit: req.query.limit || 20 });
  const where = { isActive: true };
  if (req.query.q) where[Op.or] = [{ name: { [Op.like]: `%${req.query.q}%` } }, { brand: { [Op.like]: `%${req.query.q}%` } }];
  if (req.query.onSale === 'true') where.salePrice = { [Op.ne]: null };
  if (req.query.inStock === 'true') where.stock = { [Op.gt]: 0 };
  const SORTS = { name: [['name', 'ASC']], price_asc: [['price', 'ASC']], price_desc: [['price', 'DESC']], newest: [['createdAt', 'DESC']], featured: [['isFeatured', 'DESC'], ['name', 'ASC']] };
  const result = await Product.findAndCountAll({
    where,
    include: PRODUCT_INCLUDE(req.query.category ? { name: req.query.category } : null),
    order: SORTS[req.query.sort] || SORTS.featured,
    limit,
    offset,
    distinct: true,
  });
  ok(res, { ...paged({ count: result.count, rows: result.rows.map(cardProduct) }, page, limit), categories: await categoryMenu() });
});

// GET /api/blog?page=  and  GET /api/blog/:slug
exports.blogList = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination({ ...req.query, limit: req.query.limit || 9 });
  const result = await BlogPost.findAndCountAll({ where: { isPublished: true }, order: [['publishedAt', 'DESC']], limit, offset, attributes: { exclude: ['content'] } });
  ok(res, paged(result, page, limit));
});
exports.blogView = asyncHandler(async (req, res) => {
  const post = await BlogPost.findOne({ where: { slug: req.params.slug, isPublished: true } });
  if (!post) throw new AppError('Post not found', 404);
  const more = await BlogPost.findAll({ where: { isPublished: true, id: { [Op.ne]: post.id } }, order: [['publishedAt', 'DESC']], limit: 3, attributes: { exclude: ['content'] } });
  ok(res, { post, more });
});

/* ======================= Shop owners ======================= */
// Owner banners show at the top of their own shop page (placement "shop")
exports.ownerBanners = makeCrud({
  Model: Banner,
  fields: ['title', 'subtitle', 'text', 'buttonText', 'link', 'theme', 'emoji', 'priceText', 'sortOrder', 'startsAt', 'endsAt'],
  booleans: ['isActive'],
  where: (req) => ({ shopId: req.shop.id, placement: 'shop' }),
});

// PATCH /api/owner/products/:id/featured  { isFeatured }
exports.setFeatured = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ where: { id: req.params.id, shopId: req.shop.id } });
  if (!product) throw new AppError('Product not found', 404);
  const isFeatured = toBool(req.body.isFeatured);
  if (isFeatured) {
    const count = await Product.count({ where: { shopId: req.shop.id, isFeatured: true } });
    if (count >= 12) throw new AppError('You can feature up to 12 products. Remove one first.', 400);
  }
  await product.update({ isFeatured });
  ok(res, { product }, isFeatured ? 'Featured on the home page and your shop page' : 'No longer featured');
});

// GET /api/shops/:slug/banners  -> live banners of one shop (public)
exports.shopBanners = asyncHandler(async (req, res) => {
  const shop = await Shop.findOne({ where: { slug: req.params.slug, status: 'active' } });
  if (!shop) throw new AppError('Shop not found', 404);
  ok(res, { items: await Banner.findAll({ where: { shopId: shop.id, placement: 'shop', ...liveBanner() }, order: [['sortOrder', 'ASC']], limit: 3 }) });
});
