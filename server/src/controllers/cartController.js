// Week 7 Days 33-34 - Cart (S9). One cart per shop per buyer.
// Logged-in buyers: cart is linked to their user id.
// Guests: the browser sends a random id in the "X-Cart-Session" header (kept in localStorage).
// After login, the guest cart is merged into the buyer's cart.
const { sequelize, Cart, CartItem, Product } = require('../models');
const { AppError, asyncHandler, ok } = require('../utils/helpers');
const { effectivePrice, money } = require('../utils/pricing');
const { findActiveShop } = require('./storefrontController');

const SESSION_RE = /^[A-Za-z0-9-]{16,64}$/;

// Who owns the cart in this request?
function cartOwner(req) {
  if (req.user && req.user.role === 'buyer') return { buyerId: req.user.id, sessionId: null };
  const sessionId = req.headers['x-cart-session'];
  if (!sessionId || !SESSION_RE.test(sessionId)) throw new AppError('Cart session is missing', 400);
  return { buyerId: null, sessionId };
}

async function findCart(shopId, owner, create = false) {
  const where = { shopId, ...owner };
  let cart = await Cart.findOne({ where });
  if (!cart && create) cart = await Cart.create(where);
  return cart;
}

// Build what the cart page shows, with warnings for price or stock changes
async function cartView(cart) {
  if (!cart) return { items: [], itemCount: 0, subtotal: 0, hasWarnings: false, canCheckout: false };

  const items = await CartItem.findAll({
    where: { cartId: cart.id },
    // paranoid:false so a deleted product still shows as "no longer available"
    include: [{ model: Product, as: 'product', paranoid: false }],
    order: [['createdAt', 'ASC']],
  });

  let subtotal = 0;
  let blocking = false;
  const lines = [];
  for (const item of items) {
    const p = item.product;
    const warnings = [];
    let available = true;

    if (!p || p.deletedAt || !p.isActive || p.shopId !== cart.shopId) {
      warnings.push('No longer available. Please remove it.');
      available = false;
    } else {
      const price = effectivePrice(p);
      // Price changed since it was added: tell the buyer once, then save the new price
      if (money(item.priceAtAdd) !== price) {
        warnings.push(`Price changed from $${money(item.priceAtAdd).toFixed(2)} to $${price.toFixed(2)}`);
        await item.update({ priceAtAdd: price });
      }
      if (p.stock <= 0) {
        warnings.push('Out of stock');
        available = false;
      } else if (p.stock < item.quantity) {
        warnings.push(`Only ${p.stock} left. Please lower the quantity.`);
        available = false;
      }
    }
    if (!available) blocking = true;

    const unitPrice = p ? effectivePrice(p) : money(item.priceAtAdd);
    const lineTotal = money(unitPrice * item.quantity);
    if (available) subtotal += lineTotal;
    lines.push({
      id: item.id,
      productId: item.productId,
      name: p ? p.name : 'Removed product',
      image: p?.images?.[0] || null,
      unitPrice,
      quantity: item.quantity,
      lineTotal,
      stock: p ? p.stock : 0,
      available,
      warnings,
    });
  }
  return {
    id: cart.id,
    items: lines,
    itemCount: lines.reduce((n, l) => n + l.quantity, 0),
    subtotal: money(subtotal),
    hasWarnings: lines.some((l) => l.warnings.length),
    canCheckout: lines.length > 0 && !blocking,
  };
}

// Product must be active, in this shop and in stock
async function checkProduct(shop, productId, quantity) {
  const product = await Product.findOne({ where: { id: productId, shopId: shop.id, isActive: true } });
  if (!product) throw new AppError('Product not available', 404);
  if (product.stock <= 0) throw new AppError(`${product.name} is out of stock`, 400);
  if (quantity > product.stock) throw new AppError(`Only ${product.stock} of ${product.name} in stock`, 400);
  return product;
}

const readQty = (v) => {
  const q = Number(v);
  if (!Number.isInteger(q) || q < 1 || q > 999) throw new AppError('Quantity must be a whole number from 1 to 999', 400);
  return q;
};

module.exports.cartOwner = cartOwner;
module.exports.findCart = findCart;
module.exports.cartView = cartView;

// GET /api/cart/:slug
module.exports.view = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  const cart = await findCart(shop.id, cartOwner(req));
  ok(res, { cart: await cartView(cart) });
});

// POST /api/cart/:slug/items  { productId, quantity }
module.exports.addItem = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  const quantity = readQty(req.body.quantity ?? 1);
  const cart = await findCart(shop.id, cartOwner(req), true);

  const existing = await CartItem.findOne({ where: { cartId: cart.id, productId: req.body.productId } });
  const total = (existing ? existing.quantity : 0) + quantity; // adding again increases the quantity
  const product = await checkProduct(shop, req.body.productId, total);

  if (existing) await existing.update({ quantity: total, priceAtAdd: effectivePrice(product) });
  else await CartItem.create({ cartId: cart.id, productId: product.id, quantity, priceAtAdd: effectivePrice(product) });
  ok(res, { cart: await cartView(cart) }, `${product.name} added to cart`);
});

// Find an item that belongs to this user's cart for this shop
async function findItem(req) {
  const shop = await findActiveShop(req.params.slug);
  const cart = await findCart(shop.id, cartOwner(req));
  const item = cart && (await CartItem.findOne({ where: { id: req.params.itemId, cartId: cart.id } }));
  if (!item) throw new AppError('Item not in your cart', 404);
  return { shop, cart, item };
}

// PUT /api/cart/:slug/items/:itemId  { quantity }
module.exports.updateItem = asyncHandler(async (req, res) => {
  const { shop, cart, item } = await findItem(req);
  const quantity = readQty(req.body.quantity);
  await checkProduct(shop, item.productId, quantity);
  await item.update({ quantity });
  ok(res, { cart: await cartView(cart) }, 'Cart updated');
});

// DELETE /api/cart/:slug/items/:itemId
module.exports.removeItem = asyncHandler(async (req, res) => {
  const { cart, item } = await findItem(req);
  await item.destroy();
  ok(res, { cart: await cartView(cart) }, 'Item removed');
});

// DELETE /api/cart/:slug  -> remove all items
module.exports.clear = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  const cart = await findCart(shop.id, cartOwner(req));
  if (cart) await CartItem.destroy({ where: { cartId: cart.id } });
  ok(res, { cart: await cartView(cart) }, 'Cart cleared');
});

// POST /api/cart/merge  { sessionId }  (logged-in buyer) -> moves guest carts into the buyer's carts
module.exports.merge = asyncHandler(async (req, res) => {
  if (req.user.role !== 'buyer') return ok(res, { merged: 0 }, 'Only buyers have carts');
  const { sessionId } = req.body;
  if (!sessionId || !SESSION_RE.test(sessionId)) return ok(res, { merged: 0 });

  const guestCarts = await Cart.findAll({ where: { sessionId, buyerId: null } });
  let merged = 0;
  await sequelize.transaction(async (t) => {
    for (const guest of guestCarts) {
      const [userCart] = await Cart.findOrCreate({ where: { shopId: guest.shopId, buyerId: req.user.id, sessionId: null }, transaction: t });
      const guestItems = await CartItem.findAll({ where: { cartId: guest.id }, include: [{ model: Product, as: 'product' }], transaction: t });
      for (const gi of guestItems) {
        const existing = await CartItem.findOne({ where: { cartId: userCart.id, productId: gi.productId }, transaction: t });
        const stock = gi.product ? gi.product.stock : gi.quantity;
        if (existing) {
          // Add the quantities together, but not above the stock
          await existing.update({ quantity: Math.max(1, Math.min(existing.quantity + gi.quantity, stock)) }, { transaction: t });
          await gi.destroy({ transaction: t });
        } else {
          await gi.update({ cartId: userCart.id }, { transaction: t });
        }
        merged += 1;
      }
      await guest.destroy({ transaction: t });
    }
  });
  ok(res, { merged }, merged ? 'Your cart was saved to your account' : 'Nothing to merge');
});
