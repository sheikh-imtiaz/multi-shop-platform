// Authentication and permission middleware
const { User, Shop, ShopStaff } = require('../models');
const { verifyAccess } = require('../utils/tokens');
const { AppError, asyncHandler } = require('../utils/helpers');

// 1. authenticate: checks the "Authorization: Bearer <token>" header and loads the user
const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError('Please log in', 401);

  let payload;
  try {
    payload = verifyAccess(token);
  } catch (err) {
    // The front end catches this 401 and uses the refresh token
    throw new AppError('Session expired. Please log in again.', 401);
  }

  // Load the user fresh from the DB so a deactivated user is blocked at once
  const user = await User.findByPk(payload.id);
  if (!user || user.status !== 'active') throw new AppError('Account not active', 401);

  req.user = user;
  next();
});

// 2. authorize: allow only some roles, e.g. authorize('admin') or authorize('owner', 'staff')
const authorize =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user.role)) return next(new AppError('You do not have permission', 403));
    next();
  };

// 3. loadShop: finds the shop of the logged-in owner or staff user and puts it on req.shop.
//    Every owner route uses req.shop.id in its queries, so one shop can never see another shop's data.
const loadShop = asyncHandler(async (req, res, next) => {
  let shop = null;
  if (req.user.role === 'owner') {
    shop = await Shop.findOne({ where: { ownerId: req.user.id } });
  } else if (req.user.role === 'staff') {
    const link = await ShopStaff.findOne({ where: { userId: req.user.id } });
    if (link) shop = await Shop.findByPk(link.shopId);
  }
  if (!shop) throw new AppError('No shop found for this account. Create your shop first.', 404);
  req.shop = shop;
  next();
});

// 4. requireActiveShop: some actions (like adding products later) need an approved shop
const requireActiveShop = (req, res, next) => {
  if (req.shop.status !== 'active') return next(new AppError('Your shop is not active yet', 403));
  next();
};

// 5. optionalAuth: loads the user if a valid token is sent, but also lets guests through.
//    Used by cart and checkout, which work for both guests and logged-in buyers.
const optionalAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return next();
  try {
    const payload = verifyAccess(header.slice(7));
    const user = await User.findByPk(payload.id);
    if (user && user.status === 'active') req.user = user;
    return next();
  } catch (err) {
    // An expired token is a 401 so the front end refreshes it (a guest never sends one)
    throw new AppError('Session expired. Please log in again.', 401);
  }
});

module.exports = { authenticate, authorize, loadShop, requireActiveShop, optionalAuth };
