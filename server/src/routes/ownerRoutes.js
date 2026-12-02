// /api/owner/*  -> shop owner and shop staff
const router = require('express').Router();
const { cleanEmail } = require('../utils/helpers');
const { body, param } = require('express-validator');
const shops = require('../controllers/shopController');
const staff = require('../controllers/staffController');
const { makeCategoryController } = require('../controllers/categoryController');
const { authenticate, authorize, loadShop } = require('../middleware/auth');
const { validate } = require('../middleware/common');
const { uploadImage } = require('../middleware/upload');

const products = require('../controllers/productController');
const orders = require('../controllers/orderController');
const content = require('../controllers/contentController');
const reports = require('../controllers/reportController');
const { makeBulkController } = require('../controllers/bulkController');

const categories = makeCategoryController('shop');
const bulk = makeBulkController('shop');
const idParam = param('id').isInt().withMessage('Invalid id');
const shopFiles = uploadImage.fields([{ name: 'logo', maxCount: 1 }, { name: 'banner', maxCount: 1 }]);
const ownerOnly = authorize('owner');

router.use(authenticate, authorize('owner', 'staff'));

/* Create shop: owner only, and before a shop exists (so no loadShop here) */
router.post(
  '/shop',
  ownerOnly,
  shopFiles,
  [body('name').trim().notEmpty().withMessage('Shop name is required')],
  validate,
  shops.createMyShop
);

/* Every route below needs the user's shop (req.shop) */
router.use(loadShop);

router.get('/shop', shops.getMyShop);
router.put('/shop', ownerOnly, shopFiles, shops.updateMyShop);
router.put(
  '/shop/settings',
  ownerOnly,
  [
    body('pickupEnabled').optional().isBoolean().toBoolean(),
    body('deliveryEnabled').optional().isBoolean().toBoolean(),
    body('deliveryFee').optional().isFloat({ min: 0 }),
    body('minOrder').optional().isFloat({ min: 0 }),
  ],
  validate,
  shops.updateSettings
);
router.patch('/shop/open', ownerOnly, [body('isOpen').isBoolean().toBoolean()], validate, shops.setOpen);

/* Staff: owner only */
router.get('/staff', ownerOnly, staff.list);
router.post(
  '/staff',
  ownerOnly,
  [body('name').trim().notEmpty(), body('email').isEmail().customSanitizer(cleanEmail), body('password').isLength({ min: 8 })],
  validate,
  staff.create
);
router.put(
  '/staff/:userId',
  ownerOnly,
  [param('userId').isInt(), body('status').optional().isIn(['active', 'inactive'])],
  validate,
  staff.update
);
router.delete('/staff/:userId', ownerOnly, [param('userId').isInt()], validate, staff.remove);

/* Week 5 - Shop products: owner and staff (fixed paths before /:id) */
router.get('/products', products.list);
router.get('/products/low-stock-count', products.lowStockCount);
router.get('/products/catalogue-ids', products.catalogueIds);
router.get('/products/export', bulk.export);
router.post('/products/from-catalogue', products.addFromCatalogue);
router.get('/products/:id', idParam, validate, products.view);
router.post('/products', uploadImage.array('images', 5), [body('name').trim().notEmpty().withMessage('Name is required')], validate, products.create);
router.put('/products/:id', uploadImage.array('images', 5), idParam, validate, products.update);
router.patch('/products/:id/status', idParam, validate, products.setActive);
router.patch('/products/:id/stock', idParam, validate, products.updateStock);
router.patch('/products/:id/featured', idParam, validate, content.setFeatured);
router.delete('/products/:id', idParam, validate, products.remove);

/* Week 6 - Bulk upload into the shop */
router.get('/bulk/template', bulk.template);
router.get('/bulk', bulk.history);
router.post('/bulk/upload', bulk.uploadFile, bulk.upload);
router.get('/bulk/:id', idParam, validate, bulk.view);
router.post('/bulk/:id/import', idParam, validate, bulk.import);
router.post('/bulk/:id/cancel', idParam, validate, bulk.cancel);
router.get('/bulk/:id/errors', idParam, validate, bulk.errorReport);

/* Week 9 - Orders: owner and staff (alerts before /:id) */
router.get('/orders', orders.ownerList);
router.get('/orders/alerts', orders.alerts);
router.get('/orders/:id', idParam, validate, orders.ownerView);
router.patch('/orders/:id/status', [idParam, body('status').notEmpty()], validate, orders.updateStatus);
router.put('/orders/:id/items', idParam, validate, orders.editItems);
router.patch('/orders/:id/paid', idParam, validate, orders.markPaid);

/* Week 10 - Dashboard and reports */
router.get('/dashboard', reports.shopDashboard);
router.get('/reports/sales', reports.shopSales);
router.get('/reports/top-products', reports.shopTopProducts);

/* Shop promotions: banners on the owner's own shop page (owner only) */
router.get('/banners', ownerOnly, content.ownerBanners.list);
router.post('/banners', ownerOnly, uploadImage.single('image'), content.ownerBanners.create);
router.put('/banners/:id', ownerOnly, uploadImage.single('image'), idParam, validate, content.ownerBanners.update);
router.delete('/banners/:id', ownerOnly, idParam, validate, content.ownerBanners.remove);

/* Shop categories: owner and staff */
router.get('/categories', categories.list);
router.put('/categories/reorder', categories.reorder);
router.get('/categories/:id', idParam, validate, categories.view);
router.post('/categories', uploadImage.single('image'), [body('name').trim().notEmpty()], validate, categories.create);
router.put('/categories/:id', uploadImage.single('image'), idParam, validate, categories.update);
router.patch('/categories/:id/status', idParam, validate, categories.setActive);
router.delete('/categories/:id', idParam, validate, categories.remove);

module.exports = router;
