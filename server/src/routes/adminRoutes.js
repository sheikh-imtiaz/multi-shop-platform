// /api/admin/*  -> only admin users
const router = require('express').Router();
const { cleanEmail } = require('../utils/helpers');
const { body, param } = require('express-validator');
const users = require('../controllers/userController');
const shops = require('../controllers/shopController');
const { makeCategoryController } = require('../controllers/categoryController');
const { units, catalogue } = require('../controllers/catalogueController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/common');
const { uploadImage } = require('../middleware/upload');

const categories = makeCategoryController('admin');
const idParam = param('id').isInt().withMessage('Invalid id');

// Every route in this file needs a logged-in admin
router.use(authenticate, authorize('admin'));

/* Users (S2) */
router.get('/users', users.list);
router.get('/users/:id', idParam, validate, users.view);
router.post(
  '/users',
  [
    body('name').trim().notEmpty(),
    body('email').isEmail().customSanitizer(cleanEmail),
    body('password').isLength({ min: 8 }),
    body('role').isIn(['admin', 'owner']),
  ],
  validate,
  users.create
);
router.put(
  '/users/:id',
  [idParam, body('email').optional().isEmail().customSanitizer(cleanEmail), body('role').optional().isIn(['admin', 'owner', 'staff', 'buyer'])],
  validate,
  users.update
);
router.patch('/users/:id/status', [idParam, body('status').isIn(['active', 'inactive'])], validate, users.setStatus);
router.delete('/users/:id', idParam, validate, users.remove);

/* Shops (S3) */
const shopFiles = uploadImage.fields([{ name: 'logo', maxCount: 1 }, { name: 'banner', maxCount: 1 }]);
router.get('/shops', shops.listAdmin);
router.get('/shops/:id', idParam, validate, shops.viewAdmin);
router.put('/shops/:id', shopFiles, idParam, validate, shops.updateAdmin);
router.patch('/shops/:id/approve', idParam, validate, shops.approve);
router.patch(
  '/shops/:id/reject',
  [idParam, body('reason').trim().notEmpty().withMessage('Please give a reason')],
  validate,
  shops.reject
);
router.patch('/shops/:id/suspend', idParam, validate, shops.suspend);
router.delete('/shops/:id', idParam, validate, shops.remove);

/* Global categories (S4) - note: /reorder must be before /:id */
router.get('/categories', categories.list);
router.put('/categories/reorder', categories.reorder);
router.get('/categories/:id', idParam, validate, categories.view);
router.post('/categories', uploadImage.single('image'), [body('name').trim().notEmpty()], validate, categories.create);
router.put('/categories/:id', uploadImage.single('image'), idParam, validate, categories.update);
router.patch('/categories/:id/status', idParam, validate, categories.setActive);
router.delete('/categories/:id', idParam, validate, categories.remove);

/* Units (S14) */
router.post('/units', [body('name').trim().notEmpty(), body('code').trim().notEmpty()], validate, units.create);
router.put('/units/:id', idParam, validate, units.update);
router.delete('/units/:id', idParam, validate, units.remove);

/* Shared catalogue (S5) - list and view are in catalogueRoutes (owners can read too) */
router.post('/catalogue', uploadImage.single('image'), [body('name').trim().notEmpty()], validate, catalogue.create);
router.put('/catalogue/:id', uploadImage.single('image'), idParam, validate, catalogue.update);
router.delete('/catalogue/:id', idParam, validate, catalogue.remove);

/* Weeks 9-10 - Orders (read only), dashboard, reports */
const orders = require('../controllers/orderController');
const reports = require('../controllers/reportController');
router.get('/orders', orders.adminList);
router.get('/orders/:id', idParam, validate, orders.adminView);
router.get('/dashboard', reports.adminDashboard);
router.get('/reports/shops', reports.platformReport);

/* Week 11 - Settings, email templates, static pages, activity log */
const settings = require('../controllers/settingsController');
router.get('/settings', settings.getAll);
router.put('/settings', settings.save);
router.get('/pages', settings.pages.list);
router.post('/pages', [body('title').trim().notEmpty()], validate, settings.pages.create);
router.put('/pages/:id', idParam, validate, settings.pages.update);
router.delete('/pages/:id', idParam, validate, settings.pages.remove);
router.get('/activity', settings.activity);
router.get('/activity/:id', idParam, validate, settings.activityView);

/* Home page content: banners, sections, blog, brands, newsletter subscribers */
const content = require('../controllers/contentController');
const crud = (path, c) => {
  router.get(`/${path}`, c.list);
  router.post(`/${path}`, uploadImage.single('image'), c.create);
  router.put(`/${path}/:id`, uploadImage.single('image'), idParam, validate, c.update);
  router.delete(`/${path}/:id`, idParam, validate, c.remove);
};
crud('banners', content.banners);
crud('home-sections', content.sections);
crud('blog', content.blog);
crud('brands', content.brands);
router.get('/subscribers', content.subscribers);
router.delete('/subscribers/:id', idParam, validate, content.removeSubscriber);

/* Week 6 - Bulk upload into the shared catalogue */
const bulk = require('../controllers/bulkController').makeBulkController('catalogue');
router.get('/catalogue-export', bulk.export);
router.get('/bulk/template', bulk.template);
router.get('/bulk', bulk.history);
router.post('/bulk/upload', bulk.uploadFile, bulk.upload);
router.get('/bulk/:id', idParam, validate, bulk.view);
router.post('/bulk/:id/import', idParam, validate, bulk.import);
router.post('/bulk/:id/cancel', idParam, validate, bulk.cancel);
router.get('/bulk/:id/errors', idParam, validate, bulk.errorReport);

module.exports = router;
