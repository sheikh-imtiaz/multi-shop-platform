// Weeks 9-10 - Order management (S11) and order tracking (S12)
//
// Status flow:
//   placed -> accepted -> packed -> ready (pickup) / out_for_delivery (delivery) -> completed
//   placed -> rejected            (shop says no)
//   any open status -> cancelled  (buyer only while "placed"; shop any time before completed)
// When an order is rejected or cancelled, its stock goes back to the products.
const { Op } = require('sequelize');
const { sequelize, Order, OrderItem, OrderStatusHistory, Product, Shop, User, CartItem, Cart } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged } = require('../utils/helpers');
const { money, effectivePrice } = require('../utils/pricing');
const { sendOrderEmail, STATUS_LABELS, bellForBuyer, notifyShopTeam, notifyUser, orderCode } = require('../services/notify');
const { newCode, encrypt, sameCode } = require('../utils/codes');

const MAX_CODE_TRIES = 5;
const CODE_LOCK_MINUTES = 15;

// Next allowed statuses for the shop
const NEXT = {
  placed: ['accepted', 'rejected', 'cancelled'],
  accepted: ['packed', 'cancelled'],
  packed: ['ready', 'out_for_delivery', 'cancelled'],
  ready: ['completed', 'cancelled'],
  out_for_delivery: ['completed', 'cancelled'],
  completed: [],
  rejected: [],
  cancelled: [],
};
const OPEN = ['placed', 'accepted', 'packed', 'ready', 'out_for_delivery'];
const EDITABLE = ['placed', 'accepted', 'packed']; // items can change until the order leaves the packing stage

const DETAIL_INCLUDE = [
  { model: OrderItem, as: 'items' },
  { model: OrderStatusHistory, as: 'history' },
  { model: User, as: 'buyer', attributes: ['id', 'name', 'email', 'phone'] },
  { model: Shop, as: 'shop', attributes: ['id', 'name', 'slug', 'address', 'phone', 'logo'] },
];

// Statuses the shop can choose next for this order (pickup orders never go "out for delivery")
function nextStatuses(order) {
  return NEXT[order.status].filter((s) => !(s === 'ready' && order.fulfilment === 'delivery') && !(s === 'out_for_delivery' && order.fulfilment === 'pickup'));
}

// Orders made before completion codes existed get one the first time it is needed
async function ensureCode(order) {
  if (!order.completionCode) await order.update({ completionCode: encrypt(newCode()) });
  return orderCode(order);
}

// Shop and admin view of an order. The completion code is NEVER included here.
const present = (order) => {
  const o = order.toJSON();
  delete o.completionCode;
  o.codeLocked = Boolean(o.codeLockedUntil && new Date(o.codeLockedUntil) > new Date());
  o.codeTriesLeft = Math.max(0, MAX_CODE_TRIES - (o.codeAttempts || 0));
  o.history = (o.history || []).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  o.customer = o.buyer ? { name: o.buyer.name, email: o.buyer.email, phone: o.buyer.phone } : { name: o.guestName, email: o.guestEmail, phone: o.guestPhone };
  o.nextStatuses = nextStatuses(order);
  o.canEditItems = EDITABLE.includes(o.status);
  return o;
};

async function findShopOrder(req, id, t) {
  const order = await Order.findOne({ where: { id, shopId: req.shop.id }, include: DETAIL_INCLUDE, transaction: t });
  if (!order) throw new AppError('Order not found', 404);
  return order;
}

// Put the stock of every item back (reject / cancel)
async function returnStock(order, t) {
  for (const item of order.items) {
    if (item.productId) await Product.increment('stock', { by: item.quantity, where: { id: item.productId }, transaction: t });
  }
}

// Change status + write history (+ return stock when the order stops)
async function changeStatus(order, status, userId, note) {
  await sequelize.transaction(async (t) => {
    if (['rejected', 'cancelled'].includes(status)) await returnStock(order, t);
    await order.update({ status, ...(status === 'completed' ? { completedAt: new Date() } : {}) }, { transaction: t });
    await OrderStatusHistory.create({ orderId: order.id, status, note: note || null, changedBy: userId }, { transaction: t });
  });
  await sendOrderEmail('order_status', order, order.shop, { note: note ? `Note: ${note}` : '' });
  await bellForBuyer(order, `Order ${order.orderNumber}: ${STATUS_LABELS[status]}`, note || `${order.shop.name} updated your order.`);
}

// Completing an order needs the buyer's 6-digit code. There is no way around this,
// for owners, staff or admins. After 5 wrong tries the order is locked for 15 minutes.
async function checkCompletionCode(order, code) {
  if (order.codeLockedUntil && new Date(order.codeLockedUntil) > new Date()) {
    const mins = Math.ceil((new Date(order.codeLockedUntil) - Date.now()) / 60000);
    throw new AppError(`Too many wrong codes. Try again in ${mins} minute(s).`, 423);
  }
  if (!order.completionCode) {
    // Old order without a code: make one and send it to the buyer now
    const fresh = await ensureCode(order);
    if (order.buyerId) await notifyUser(order.buyerId, { type: 'order_code', title: `Completion code for ${order.orderNumber}`, body: `Give this code to the shop: ${fresh}`, link: `/account/orders/${order.orderNumber}`, force: true });
    throw new AppError('This order had no completion code. A code was just sent to the buyer. Ask them for it.', 400);
  }
  const clean = String(code || '').replace(/\D/g, '');
  if (!clean) throw new AppError('Enter the 6-digit code from the buyer', 400);
  if (!sameCode(clean, orderCode(order))) {
    const attempts = (order.codeAttempts || 0) + 1;
    const locked = attempts >= MAX_CODE_TRIES;
    await order.update({ codeAttempts: locked ? 0 : attempts, codeLockedUntil: locked ? new Date(Date.now() + CODE_LOCK_MINUTES * 60000) : null });
    if (locked) throw new AppError(`Wrong code. Too many tries: locked for ${CODE_LOCK_MINUTES} minutes.`, 423);
    throw new AppError(`Wrong code. ${MAX_CODE_TRIES - attempts} tries left.`, 400);
  }
  await order.update({ codeAttempts: 0, codeLockedUntil: null });
}

// Filters shared by owner and admin lists: ?status=&q=&from=&to=
function listWhere(query) {
  const where = {};
  if (query.status === 'open') where.status = OPEN;
  else if (query.status) where.status = query.status;
  if (query.q) {
    where[Op.or] = [
      { orderNumber: { [Op.like]: `%${query.q}%` } },
      { guestName: { [Op.like]: `%${query.q}%` } },
      { guestEmail: { [Op.like]: `%${query.q}%` } },
      { '$buyer.name$': { [Op.like]: `%${query.q}%` } },
    ];
  }
  if (query.from || query.to) {
    where.createdAt = {};
    if (query.from) where.createdAt[Op.gte] = new Date(`${query.from}T00:00:00`);
    if (query.to) where.createdAt[Op.lte] = new Date(`${query.to}T23:59:59`);
  }
  return where;
}

async function listOrders(where, query, extraInclude = []) {
  const { page, limit, offset } = getPagination(query);
  const result = await Order.findAndCountAll({
    where,
    include: [{ model: User, as: 'buyer', attributes: ['id', 'name', 'email'] }, ...extraInclude],
    order: [['createdAt', 'DESC']],
    limit,
    offset,
    distinct: true,
    subQuery: false, // needed for the "$buyer.name$" search
  });
  const rows = result.rows.map((o) => {
    const j = o.toJSON();
    j.customerName = j.buyer ? j.buyer.name : j.guestName;
    delete j.completionCode; // never in lists
    return j;
  });
  return paged({ count: result.count, rows }, page, limit);
}

/* ======================= SHOP OWNER / STAFF ======================= */

// GET /api/owner/orders  -> with counts per status for the tabs
exports.ownerList = asyncHandler(async (req, res) => {
  const counts = await Order.findAll({
    where: { shopId: req.shop.id },
    attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
    group: ['status'],
    raw: true,
  });
  const data = await listOrders({ ...listWhere(req.query), shopId: req.shop.id }, req.query);
  ok(res, { ...data, counts: Object.fromEntries(counts.map((c) => [c.status, Number(c.count)])) });
});

// GET /api/owner/orders/alerts?since=ISO  -> polled every 30 s for the "new order" badge and sound
exports.alerts = asyncHandler(async (req, res) => {
  const since = req.query.since ? new Date(req.query.since) : new Date(Date.now() - 60000);
  const newOrders = await Order.count({ where: { shopId: req.shop.id, status: 'placed', createdAt: { [Op.gt]: since } } });
  const waiting = await Order.count({ where: { shopId: req.shop.id, status: 'placed' } });
  ok(res, { newOrders, waiting, now: new Date().toISOString() });
});

// GET /api/owner/orders/:id
exports.ownerView = asyncHandler(async (req, res) => ok(res, { order: present(await findShopOrder(req, req.params.id)) }));

// PATCH /api/owner/orders/:id/status  { status, note }
exports.updateStatus = asyncHandler(async (req, res) => {
  const order = await findShopOrder(req, req.params.id);
  const { status, note } = req.body;
  if (!nextStatuses(order).includes(status)) {
    throw new AppError(`Cannot change from "${STATUS_LABELS[order.status]}" to "${STATUS_LABELS[status] || status}"`, 400);
  }
  if (status === 'rejected' && !note) throw new AppError('Please give a reason for rejecting', 400);
  if (status === 'cancelled' && !note) throw new AppError('Please give a reason for cancelling', 400);
  if (status === 'completed') await checkCompletionCode(order, req.body.code);
  await changeStatus(order, status, req.user.id, status === 'completed' ? note || 'Completed with the buyer\'s code' : note);
  ok(res, { order: present(await findShopOrder(req, order.id)) }, `Order ${STATUS_LABELS[status].toLowerCase()}`);
});

// PUT /api/owner/orders/:id/items  { items: [{ id, quantity }] }  quantity 0 = remove (out of stock)
exports.editItems = asyncHandler(async (req, res) => {
  const changes = Array.isArray(req.body.items) ? req.body.items : [];
  if (!changes.length) throw new AppError('No changes sent', 400);

  const order = await sequelize.transaction(async (t) => {
    const o = await findShopOrder(req, req.params.id, t);
    if (!EDITABLE.includes(o.status)) throw new AppError('Items can only change before the order is ready', 400);

    const lines = [];
    for (const change of changes) {
      const item = o.items.find((i) => i.id === Number(change.id));
      const qty = Number(change.quantity);
      if (!item) throw new AppError('Item not in this order', 400);
      // Only lower the quantity: raising it would charge the buyer for something they did not ask for
      if (!Number.isInteger(qty) || qty < 0 || qty > item.quantity) throw new AppError(`New quantity for ${item.name} must be 0 to ${item.quantity}`, 400);
      if (qty === item.quantity) continue;
      const diff = item.quantity - qty;
      if (item.productId) await Product.increment('stock', { by: diff, where: { id: item.productId }, transaction: t });
      lines.push(qty === 0 ? `- ${item.name}: removed (out of stock)` : `- ${item.name}: ${item.quantity} -> ${qty}`);
      if (qty === 0) await item.destroy({ transaction: t });
      else await item.update({ quantity: qty, lineTotal: money(Number(item.price) * qty) }, { transaction: t });
    }
    if (!lines.length) throw new AppError('Nothing changed', 400);

    const remaining = await OrderItem.findAll({ where: { orderId: o.id }, transaction: t });
    if (!remaining.length) throw new AppError('All items removed. Cancel the order instead.', 400);
    const subtotal = money(remaining.reduce((s, i) => s + Number(i.lineTotal), 0));
    await o.update({ subtotal, total: money(subtotal + Number(o.deliveryFee)) }, { transaction: t });
    await OrderStatusHistory.create({ orderId: o.id, status: o.status, note: `Items changed: ${lines.join('; ')}`, changedBy: req.user.id }, { transaction: t });
    o.changeText = lines.join('\n');
    return o;
  });

  await sendOrderEmail('order_changed', order, order.shop, { changes: order.changeText });
  await bellForBuyer(order, `Order ${order.orderNumber} was changed`, order.changeText.replace(/\n/g, ' '));
  ok(res, { order: present(await findShopOrder(req, order.id)) }, 'Order updated and buyer notified');
});

// PATCH /api/owner/orders/:id/paid  { paid: true/false }
exports.markPaid = asyncHandler(async (req, res) => {
  const order = await findShopOrder(req, req.params.id);
  if (['rejected', 'cancelled'].includes(order.status)) throw new AppError('This order is closed', 400);
  await order.update({ paymentStatus: req.body.paid === false ? 'unpaid' : 'paid' });
  ok(res, { order: present(order) }, order.paymentStatus === 'paid' ? 'Marked as paid' : 'Marked as unpaid');
});

/* ======================= ADMIN ======================= */

exports.adminList = asyncHandler(async (req, res) => {
  const where = listWhere(req.query);
  if (req.query.shopId) where.shopId = req.query.shopId;
  ok(res, await listOrders(where, req.query, [{ model: Shop, as: 'shop', attributes: ['id', 'name'] }]));
});

exports.adminView = asyncHandler(async (req, res) => {
  const order = await Order.findByPk(req.params.id, { include: DETAIL_INCLUDE });
  if (!order) throw new AppError('Order not found', 404);
  ok(res, { order: present(order) });
});

/* ======================= BUYER ======================= */

async function findMyOrder(req) {
  const order = await Order.findOne({ where: { orderNumber: req.params.orderNumber, buyerId: req.user.id }, include: DETAIL_INCLUDE });
  if (!order) throw new AppError('Order not found', 404);
  return order;
}

// GET /api/orders/my?status=&page=
exports.myList = asyncHandler(async (req, res) => {
  const where = { buyerId: req.user.id };
  if (req.query.status === 'open') where.status = OPEN;
  ok(res, await listOrders(where, req.query, [{ model: Shop, as: 'shop', attributes: ['id', 'name', 'slug'] }]));
});

// GET /api/orders/my/:orderNumber
exports.myView = asyncHandler(async (req, res) => {
  const order = await findMyOrder(req);
  const o = present(order);
  o.canCancel = o.status === 'placed';
  // Only the buyer sees the completion code (while the order is still open)
  if (OPEN.includes(order.status)) o.completionCode = await ensureCode(order);
  ok(res, { order: o });
});

// POST /api/orders/my/:orderNumber/cancel  -> only before the shop accepts
exports.myCancel = asyncHandler(async (req, res) => {
  const order = await findMyOrder(req);
  if (order.status !== 'placed') throw new AppError('The shop has already accepted this order. Please call the shop to cancel.', 400);
  await changeStatus(order, 'cancelled', req.user.id, req.body.reason || 'Cancelled by buyer');
  await notifyShopTeam(order.shop, { type: 'order_cancelled', title: `Order ${order.orderNumber} cancelled by the buyer`, body: req.body.reason || 'The buyer cancelled before you accepted it. Stock was returned.', link: `/owner/orders/${order.id}` });
  ok(res, null, 'Order cancelled');
});

// POST /api/orders/my/:orderNumber/reorder  -> puts the items that are still available into the cart
exports.reorder = asyncHandler(async (req, res) => {
  const order = await findMyOrder(req);
  const [cart] = await Cart.findOrCreate({ where: { shopId: order.shopId, buyerId: req.user.id, sessionId: null } });
  const added = [];
  const missing = [];
  for (const item of order.items) {
    const p = item.productId ? await Product.findOne({ where: { id: item.productId, shopId: order.shopId, isActive: true } }) : null;
    if (!p || p.stock <= 0) {
      missing.push(item.name);
      continue;
    }
    const existing = await CartItem.findOne({ where: { cartId: cart.id, productId: p.id } });
    const qty = Math.min((existing ? existing.quantity : 0) + item.quantity, p.stock);
    if (existing) await existing.update({ quantity: qty, priceAtAdd: effectivePrice(p) });
    else await CartItem.create({ cartId: cart.id, productId: p.id, quantity: qty, priceAtAdd: effectivePrice(p) });
    added.push(p.name);
  }
  ok(res, { shopSlug: order.shop.slug, added, missing }, added.length ? `${added.length} item(s) added to your cart` : 'None of these items are available now');
});

/* ======================= TRACKING (public) ======================= */

// GET /api/track?orderNumber=&email=  -> guests check their order with order number + email
exports.track = asyncHandler(async (req, res) => {
  const orderNumber = String(req.query.orderNumber || '').trim().toUpperCase();
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!orderNumber || !email) throw new AppError('Enter your order number and email', 400);

  const order = await Order.findOne({ where: { orderNumber }, include: DETAIL_INCLUDE });
  const orderEmail = order && (order.buyer ? order.buyer.email : order.guestEmail || '').toLowerCase();
  // Same message for "no order" and "wrong email" so nobody can guess other people's orders
  if (!order || orderEmail !== email) throw new AppError('No order found with this number and email', 404);

  const o = present(order);
  ok(res, {
    order: {
      orderNumber: o.orderNumber,
      status: o.status,
      fulfilment: o.fulfilment,
      pickupTime: o.pickupTime,
      deliveryAddress: o.deliveryAddress,
      total: o.total,
      subtotal: o.subtotal,
      deliveryFee: o.deliveryFee,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
      items: o.items.map((i) => ({ name: i.name, quantity: i.quantity, lineTotal: i.lineTotal })),
      history: o.history.map((h) => ({ status: h.status, note: h.note, createdAt: h.createdAt })),
      shop: o.shop,
      // Order number + email prove this is the buyer, so the code is shown (open orders only)
      completionCode: OPEN.includes(order.status) ? await ensureCode(order) : undefined,
    },
  });
});

module.exports.NEXT = NEXT;
