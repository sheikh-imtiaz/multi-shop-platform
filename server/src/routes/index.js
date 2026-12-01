// Main router: joins all module routes under /api
const router = require('express').Router();
const shops = require('../controllers/shopController');
const { units, catalogue } = require('../controllers/catalogueController');
const { authenticate, authorize } = require('../middleware/auth');

// Health check (used to test the server is running on the hosting)
router.get('/health', (req, res) => res.json({ success: true, message: 'API is running' }));

router.use('/', require('./authRoutes'));
router.use('/admin', require('./adminRoutes'));
router.use('/owner', require('./ownerRoutes'));

/* Weeks 7-8: storefront, cart, addresses, checkout */
router.use('/', require('./buyerRoutes'));

/* Public shop routes (check-slug must be before /:slug) */
router.get('/shops', shops.listPublic);
router.get('/shops/check-slug', shops.checkSlug);
router.get('/shops/:slug', shops.getBySlug);

/* Week 11 - public platform settings and static pages */
const settings = require('../controllers/settingsController');
router.get('/settings/public', settings.publicSettings);
router.get('/pages', settings.pages.publicList);
router.get('/pages/:slug', settings.pages.publicView);

/* Read-only lists for admin, owner and staff */
const staffSide = [authenticate, authorize('admin', 'owner', 'staff')];
router.get('/units', staffSide, units.list);
router.get('/catalogue', staffSide, catalogue.list);
router.get('/catalogue/brands', staffSide, catalogue.brands);
router.get('/catalogue/:id', staffSide, catalogue.view);

module.exports = router;
