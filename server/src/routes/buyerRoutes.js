// Weeks 7-8 - Storefront, cart, addresses and checkout
const router = require('express').Router();
const { body, param } = require('express-validator');
const storefront = require('../controllers/storefrontController');
const cart = require('../controllers/cartController');
const addresses = require('../controllers/addressController');
const checkout = require('../controllers/checkoutController');
const { authenticate, authorize, optionalAuth } = require('../middleware/auth');
const { validate } = require('../middleware/common');

/* Storefront (public) */
router.get('/deals', storefront.deals);

/* Home page content, all-shops product list, blog, newsletter (public) */
const content = require('../controllers/contentController');
router.get('/home', content.home);
router.get('/products', content.products);
router.get('/blog', content.blogList);
router.get('/blog/:slug', content.blogView);
router.post('/newsletter', [body('email').isEmail().withMessage('Enter a valid email')], validate, content.subscribe);
router.get('/shops/:slug/banners', content.shopBanners);
router.get('/shops/:slug/categories', storefront.categories);
router.get('/shops/:slug/products', storefront.products);
router.get('/shops/:slug/products/:id', [param('id').isInt()], validate, storefront.product);
router.get('/shops/:slug/checkout-options', checkout.options);

/* Cart: guests (X-Cart-Session header) and logged-in buyers */
router.post('/cart/merge', authenticate, cart.merge); // before /cart/:slug
router.get('/cart/:slug', optionalAuth, cart.view);
router.post('/cart/:slug/items', optionalAuth, [body('productId').isInt().withMessage('productId is required')], validate, cart.addItem);
router.put('/cart/:slug/items/:itemId', optionalAuth, [param('itemId').isInt()], validate, cart.updateItem);
router.delete('/cart/:slug/items/:itemId', optionalAuth, [param('itemId').isInt()], validate, cart.removeItem);
router.delete('/cart/:slug', optionalAuth, cart.clear);

/* Address book: buyers only */
const buyer = [authenticate, authorize('buyer')];
const addressRules = [body('line1').trim().notEmpty().withMessage('Street address is required'), body('city').trim().notEmpty().withMessage('City is required')];
router.get('/addresses', buyer, addresses.list);
router.post('/addresses', buyer, addressRules, validate, addresses.create);
router.put('/addresses/:id', buyer, [param('id').isInt()], validate, addresses.update);
router.delete('/addresses/:id', buyer, [param('id').isInt()], validate, addresses.remove);

/* Weeks 9-10 - My orders (buyer) and public tracking */
const orders = require('../controllers/orderController');
router.get('/orders/my', buyer, orders.myList);
router.get('/orders/my/:orderNumber', buyer, orders.myView);
router.post('/orders/my/:orderNumber/cancel', buyer, orders.myCancel);
router.post('/orders/my/:orderNumber/reorder', buyer, orders.reorder);
router.get('/track', orders.track);

/* Checkout */
router.post('/checkout/:slug/quote', optionalAuth, checkout.quote);
router.post('/checkout/:slug/place', optionalAuth, checkout.place);

module.exports = router;
