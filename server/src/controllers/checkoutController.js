// Week 8 Days 37-40 - Checkout and order placement (S10)
// 1. GET  checkout-options  -> pickup / delivery choices, pickup time slots, fee, minimum order
// 2. POST quote             -> totals + list of problems (nothing is saved)
// 3. POST place             -> creates the order in one transaction, reduces stock, empties the cart, sends emails
const crypto = require('crypto');
const { sequelize, Product, Order, OrderItem, OrderStatusHistory, CartItem, Address } = require('../models');
const { AppError, asyncHandler, ok } = require('../utils/helpers');
const { effectivePrice, money } = require('../utils/pricing');
const { findActiveShop } = require('./storefrontController');
const { cartOwner, findCart } = require('./cartController');
const { sendMail } = require('../config/mail');
const { wantsEmail, esc } = require('../services/notify');

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const SLOT_MINUTES = 30;
const LEAD_MINUTES = 30; // earliest pickup = now + 30 minutes (time to pack)
const DAYS_AHEAD = 3; // today + 2 more days

// Pickup time slots from the shop's opening hours.
// The server runs in the shop's time zone (APP_TIMEZONE, set in app.js), so local Date methods are NZ time.
function pickupSlots(shop, now = new Date()) {
  const hours = shop.openingHours || {};
  const earliest = new Date(now.getTime() + LEAD_MINUTES * 60000);
  const slots = [];
  for (let d = 0; d < DAYS_AHEAD; d++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const h = hours[DAY_KEYS[day.getDay()]];
    if (!h || h.closed || !h.open || !h.close) continue;
    const [oh, om] = h.open.split(':').map(Number);
    const [ch, cm] = h.close.split(':').map(Number);
    const close = new Date(day.getFullYear(), day.getMonth(), day.getDate(), ch, cm);
    for (let t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), oh, om); t < close; t = new Date(t.getTime() + SLOT_MINUTES * 60000)) {
      if (t >= earliest) {
        slots.push({
          value: t.toISOString(),
          label: t.toLocaleString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
        });
      }
    }
  }
  return slots;
}

// "Auckland CBD, Ponsonby" -> ['auckland cbd', 'ponsonby']. Empty = deliver anywhere.
const areaList = (shop) =>
  String(shop.deliveryArea || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

function inDeliveryArea(shop, address) {
  const areas = areaList(shop);
  if (!areas.length) return true;
  const place = `${address.suburb || ''} ${address.city || ''} ${address.postcode || ''}`.toLowerCase();
  return areas.some((a) => place.includes(a));
}

const formatAddress = (a) => [a.line1, a.suburb, a.city, a.postcode].filter(Boolean).join(', ');

// Check everything and work out the totals. Returns { problems, lines, totals, ... } and never saves.
async function buildOrder(req, shop) {
  const problems = [];
  const body = req.body || {};
  const fulfilment = body.fulfilment === 'delivery' ? 'delivery' : 'pickup';

  if (!shop.isOpen) problems.push('This shop is closed for new orders right now');

  // Cart lines with current prices
  const cart = await findCart(shop.id, cartOwner(req));
  const items = cart ? await CartItem.findAll({ where: { cartId: cart.id }, include: [{ model: Product, as: 'product' }] }) : [];
  if (!items.length) problems.push('Your cart is empty');

  const lines = [];
  for (const item of items) {
    const p = item.product;
    if (!p || !p.isActive || p.shopId !== shop.id) {
      problems.push('A product in your cart is no longer available');
      continue;
    }
    if (p.stock < item.quantity) {
      problems.push(p.stock <= 0 ? `${p.name} is out of stock` : `Only ${p.stock} of ${p.name} left`);
    }
    const price = effectivePrice(p);
    lines.push({ productId: p.id, name: p.name, price, quantity: item.quantity, lineTotal: money(price * item.quantity) });
  }
  const subtotal = money(lines.reduce((s, l) => s + l.lineTotal, 0));

  // Fulfilment rules
  let deliveryFee = 0;
  let pickupTime = null;
  let deliveryAddress = null;
  if (fulfilment === 'pickup') {
    if (!shop.pickupEnabled) problems.push('This shop does not offer pickup');
    if (!body.pickupTime) problems.push('Choose a pickup time');
    else {
      const valid = pickupSlots(shop).some((s) => s.value === new Date(body.pickupTime).toISOString());
      if (!valid) problems.push('That pickup time is not available. Please choose another.');
      else pickupTime = new Date(body.pickupTime);
    }
  } else {
    if (!shop.deliveryEnabled) problems.push('This shop does not offer delivery');
    deliveryFee = money(shop.deliveryFee);
    // A saved address (logged-in buyer) or one typed at checkout (guest)
    let address = null;
    if (body.addressId && req.user) {
      address = await Address.findOne({ where: { id: body.addressId, userId: req.user.id } });
      if (!address) problems.push('Address not found');
    } else if (body.address) {
      address = body.address;
      if (!address.line1 || !address.city) problems.push('Address needs a street and a city');
    } else {
      problems.push('Choose a delivery address');
    }
    if (address && address.line1) {
      if (!inDeliveryArea(shop, address)) problems.push(`Sorry, this shop only delivers to: ${shop.deliveryArea}`);
      deliveryAddress = formatAddress(address);
    }
  }

  if (subtotal > 0 && subtotal < money(shop.minOrder)) {
    problems.push(`Minimum order is $${money(shop.minOrder).toFixed(2)}. Add $${(money(shop.minOrder) - subtotal).toFixed(2)} more.`);
  }

  // Guest contact details (logged-in buyers already have them)
  const buyer = req.user && req.user.role === 'buyer' ? req.user : null;
  const contact = buyer
    ? { name: buyer.name, email: buyer.email, phone: buyer.phone }
    : { name: String(body.guestName || '').trim(), email: String(body.guestEmail || '').trim(), phone: String(body.guestPhone || '').trim() };
  if (!buyer) {
    if (!contact.name) problems.push('Enter your name');
    if (!/^\S+@\S+\.\S+$/.test(contact.email)) problems.push('Enter a valid email');
    if (!contact.phone) problems.push('Enter your phone number');
  }

  return {
    problems,
    cart,
    lines,
    buyer,
    contact,
    fulfilment,
    pickupTime,
    deliveryAddress,
    paymentMethod: fulfilment === 'pickup' ? 'pay_at_pickup' : 'pay_on_delivery', // online payment comes in phase 2
    totals: { subtotal, deliveryFee, total: money(subtotal + deliveryFee) },
  };
}

// SH-261129-7K3QF : date + 5 random letters / numbers
function newOrderNumber() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I to avoid confusion
  const rand = Array.from(crypto.randomBytes(5), (b) => chars[b % chars.length]).join('');
  return `SH-${ymd}-${rand}`;
}

module.exports.pickupSlots = pickupSlots;

// GET /api/shops/:slug/checkout-options
module.exports.options = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  ok(res, {
    isOpen: shop.isOpen,
    pickupEnabled: shop.pickupEnabled,
    deliveryEnabled: shop.deliveryEnabled,
    deliveryFee: money(shop.deliveryFee),
    minOrder: money(shop.minOrder),
    deliveryArea: shop.deliveryArea,
    pickupSlots: shop.pickupEnabled ? pickupSlots(shop) : [],
  });
});

// POST /api/checkout/:slug/quote
module.exports.quote = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  const o = await buildOrder(req, shop);
  ok(res, { problems: o.problems, lines: o.lines, totals: o.totals, paymentMethod: o.paymentMethod, deliveryAddress: o.deliveryAddress });
});

// POST /api/checkout/:slug/place
module.exports.place = asyncHandler(async (req, res) => {
  const shop = await findActiveShop(req.params.slug);
  const o = await buildOrder(req, shop);
  if (o.problems.length) {
    throw new AppError('Please fix these before placing the order', 400, o.problems.map((m) => ({ field: 'order', message: m })));
  }

  const order = await sequelize.transaction(async (t) => {
    // Lock the product rows: two buyers cannot buy the last item at the same time
    const ids = o.lines.map((l) => l.productId);
    const products = await Product.findAll({ where: { id: ids, shopId: shop.id }, transaction: t, lock: t.LOCK.UPDATE });
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const line of o.lines) {
      const p = byId.get(line.productId);
      if (!p || p.stock < line.quantity) {
        throw new AppError(`Sorry, ${line.name} just sold out. Please update your cart.`, 409);
      }
      await p.decrement('stock', { by: line.quantity, transaction: t });
    }

    const created = await Order.create(
      {
        orderNumber: newOrderNumber(),
        shopId: shop.id,
        buyerId: o.buyer ? o.buyer.id : null,
        guestName: o.buyer ? null : o.contact.name,
        guestEmail: o.buyer ? null : o.contact.email,
        guestPhone: o.buyer ? null : o.contact.phone,
        fulfilment: o.fulfilment,
        pickupTime: o.pickupTime,
        deliveryAddress: o.deliveryAddress,
        notes: req.body.notes ? String(req.body.notes).slice(0, 1000) : null,
        subtotal: o.totals.subtotal,
        deliveryFee: o.totals.deliveryFee,
        total: o.totals.total,
        paymentMethod: o.paymentMethod,
        status: 'placed',
      },
      { transaction: t }
    );
    await OrderItem.bulkCreate(o.lines.map((l) => ({ ...l, orderId: created.id })), { transaction: t });
    await OrderStatusHistory.create({ orderId: created.id, status: 'placed', changedBy: o.buyer ? o.buyer.id : null }, { transaction: t });

    // Empty the cart
    await CartItem.destroy({ where: { cartId: o.cart.id }, transaction: t });
    await o.cart.destroy({ transaction: t });
    return created;
  });

  // Emails after the order is saved (an email problem must not cancel the order)
  // esc(): names and addresses typed by users must not become HTML in the email
  const itemsHtml = o.lines.map((l) => `<li>${l.quantity} x ${esc(l.name)} - $${l.lineTotal.toFixed(2)}</li>`).join('');
  const when = o.fulfilment === 'pickup' ? `Pickup: ${o.pickupTime.toLocaleString('en-NZ')}` : `Delivery to: ${esc(o.deliveryAddress)}`;
  const summary = `<p><b>Order ${order.orderNumber}</b></p><ul>${itemsHtml}</ul><p>Total: $${o.totals.total.toFixed(2)} (${o.paymentMethod.replace(/_/g, ' ')})</p><p>${when}</p>`;
  // Week 10: buyers and owners can turn order emails off in their profile (guests always get them)
  if (!o.buyer || o.buyer.notifyEmail !== false) {
    await sendMail({ to: o.contact.email, subject: `Order ${order.orderNumber} received - ${shop.name}`, html: `<p>Thanks for your order!</p>${summary}` });
  }
  const owner = await wantsEmail(shop.ownerId);
  if (owner) await sendMail({ to: owner.email, subject: `New order ${order.orderNumber}`, html: `<p>New order from ${esc(o.contact.name)} (${esc(o.contact.phone || o.contact.email)}).</p>${summary}` });

  ok(
    res,
    {
      order: {
        orderNumber: order.orderNumber,
        status: order.status,
        fulfilment: order.fulfilment,
        pickupTime: order.pickupTime,
        deliveryAddress: order.deliveryAddress,
        paymentMethod: order.paymentMethod,
        ...o.totals,
        items: o.lines,
        shop: { name: shop.name, slug: shop.slug, address: shop.address, phone: shop.phone },
        email: o.contact.email,
      },
    },
    'Order placed',
    201
  );
});
