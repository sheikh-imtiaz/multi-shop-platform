// Week 4 Days 16-17 - Categories (S4)
// One controller serves two scopes:
//   'admin' -> global categories (shopId = null), used by the shared catalogue
//   'shop'  -> categories of the logged-in owner's shop (shopId = req.shop.id)
const { sequelize, Category, Product, CatalogueProduct } = require('../models');
const { AppError, asyncHandler, ok, pick } = require('../utils/helpers');
const { fileUrl } = require('../middleware/upload');

// Turn a flat list into a tree: [{...parent, children: [{...child}]}]
function buildTree(list) {
  const byId = new Map();
  list.forEach((c) => byId.set(c.id, { ...c.toJSON(), children: [] }));
  const roots = [];
  byId.forEach((node) => {
    const parent = node.parentId ? byId.get(node.parentId) : null;
    if (parent) parent.children.push(node);
    else roots.push(node); // no parent (or parent not in this list) -> top level
  });
  const sortDeep = (nodes) => {
    nodes.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    nodes.forEach((n) => sortDeep(n.children));
  };
  sortDeep(roots);
  return roots;
}

const toBool = (v) => v === true || v === 'true' || v === '1' || v === 1;

function makeCategoryController(scope) {
  // The shop id used in every query. null = global.
  const shopIdOf = (req) => (scope === 'admin' ? null : req.shop.id);

  // Find a category only inside the current scope (an owner can never touch another shop's category)
  async function findInScope(req, id) {
    const category = await Category.findOne({ where: { id, shopId: shopIdOf(req) } });
    if (!category) throw new AppError('Category not found', 404);
    return category;
  }

  // The parent must exist in the same scope, and must not create a loop (A under B under A)
  async function checkParent(req, parentId, selfId) {
    if (!parentId) return null;
    const parent = await findInScope(req, parentId);
    let current = parent;
    while (current) {
      if (selfId && current.id === Number(selfId)) {
        throw new AppError('A category cannot be moved under itself or its own child', 400);
      }
      current = current.parentId ? await Category.findByPk(current.parentId) : null;
    }
    return parent.id;
  }

  function readBody(req) {
    const data = pick(req.body, ['name', 'sortOrder']);
    if (req.body.isActive !== undefined) data.isActive = toBool(req.body.isActive);
    if (req.file) data.image = fileUrl(req.file);
    return data;
  }

  return {
    // GET  ?flat=true for a plain list, otherwise a tree. ?activeOnly=true hides inactive ones.
    list: asyncHandler(async (req, res) => {
      const where = { shopId: shopIdOf(req) };
      if (toBool(req.query.activeOnly)) where.isActive = true;
      const list = await Category.findAll({ where, order: [['sortOrder', 'ASC'], ['name', 'ASC']] });
      ok(res, { items: toBool(req.query.flat) ? list : buildTree(list) });
    }),

    // GET /:id  -> category, its children and product count
    view: asyncHandler(async (req, res) => {
      const category = await findInScope(req, req.params.id);
      const children = await Category.findAll({ where: { parentId: category.id }, order: [['sortOrder', 'ASC']] });
      const productCount =
        scope === 'admin'
          ? await CatalogueProduct.count({ where: { categoryId: category.id } })
          : await Product.count({ where: { categoryId: category.id } });
      ok(res, { category, children, productCount });
    }),

    // POST
    create: asyncHandler(async (req, res) => {
      const data = readBody(req);
      data.shopId = shopIdOf(req);
      data.parentId = await checkParent(req, req.body.parentId);
      if (data.sortOrder === undefined) {
        // Put new categories at the end of their level
        const max = await Category.max('sortOrder', { where: { shopId: data.shopId, parentId: data.parentId } });
        data.sortOrder = (max || 0) + 1;
      }
      const category = await Category.create(data);
      ok(res, { category }, 'Category created', 201);
    }),

    // PUT /:id
    update: asyncHandler(async (req, res) => {
      const category = await findInScope(req, req.params.id);
      const data = readBody(req);
      if (req.body.parentId !== undefined) {
        data.parentId = await checkParent(req, req.body.parentId || null, category.id);
      }
      await category.update(data);
      ok(res, { category }, 'Category updated');
    }),

    // PATCH /:id/status  { isActive }
    setActive: asyncHandler(async (req, res) => {
      const category = await findInScope(req, req.params.id);
      await category.update({ isActive: toBool(req.body.isActive) });
      ok(res, { category }, category.isActive ? 'Category activated' : 'Category hidden');
    }),

    // DELETE /:id  -> blocked while it has sub-categories or products
    remove: asyncHandler(async (req, res) => {
      const category = await findInScope(req, req.params.id);
      const childCount = await Category.count({ where: { parentId: category.id } });
      if (childCount > 0) throw new AppError('Move or delete its sub-categories first', 400);

      const productCount =
        (await Product.count({ where: { categoryId: category.id } })) +
        (await CatalogueProduct.count({ where: { categoryId: category.id } }));
      if (productCount > 0) {
        throw new AppError(`This category has ${productCount} product(s). Move them to another category first.`, 400);
      }
      await category.destroy();
      ok(res, null, 'Category deleted');
    }),

    // PUT /reorder  { items: [{ id, sortOrder }] }  -> saves the new display order
    reorder: asyncHandler(async (req, res) => {
      const items = Array.isArray(req.body.items) ? req.body.items : [];
      if (!items.length) throw new AppError('Nothing to reorder', 400);
      await sequelize.transaction(async (t) => {
        for (const item of items) {
          // shopId in the WHERE keeps the update inside the user's own scope
          await Category.update(
            { sortOrder: Number(item.sortOrder) },
            { where: { id: item.id, shopId: shopIdOf(req) }, transaction: t }
          );
        }
      });
      ok(res, null, 'Order saved');
    }),
  };
}

module.exports = { makeCategoryController, buildTree };
