// Week 10 Days 48-50 - Dashboards and reports (S13)
// "Sales" = every order that was not rejected or cancelled.
// Totals are worked out in JavaScript (not SQL date functions), so the same code runs on MySQL and SQLite.
// This is fast enough for small shops; for very large data, move the grouping into SQL.
const { Op, col, where: sqlWhere } = require('sequelize');
const { Order, OrderItem, Product, Shop, User } = require('../models');
const { AppError, asyncHandler, ok } = require('../utils/helpers');
const { money } = require('../utils/pricing');
const { toCsv } = require('../utils/csv');

const NOT_SALES = ['rejected', 'cancelled'];
const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Monday of the week, as YYYY-MM-DD
function weekKey(d) {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(monday);
}
const BUCKETS = { day: dayKey, week: weekKey, month: (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}` };

// ?from=YYYY-MM-DD&to=YYYY-MM-DD (default: last 30 days)
function readRange(query) {
  const to = query.to ? new Date(`${query.to}T23:59:59`) : new Date();
  const from = query.from ? new Date(`${query.from}T00:00:00`) : new Date(startOfDay().getTime() - 29 * 86400000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) throw new AppError('Invalid date range', 400);
  return { from, to };
}

async function salesOrders(where, range) {
  return Order.findAll({
    where: { ...where, status: { [Op.notIn]: NOT_SALES }, createdAt: { [Op.between]: [range.from, range.to] } },
    attributes: ['id', 'shopId', 'total', 'createdAt'],
    raw: true,
  });
}

// Group orders into periods: [{ period, orders, sales }]
function groupSales(orders, by) {
  const keyOf = BUCKETS[by] || BUCKETS.day;
  const map = new Map();
  orders.forEach((o) => {
    const k = keyOf(new Date(o.createdAt));
    const row = map.get(k) || { period: k, orders: 0, sales: 0 };
    row.orders += 1;
    row.sales = money(row.sales + Number(o.total));
    map.set(k, row);
  });
  return [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
}

async function topProducts(orderIds, limit = 10) {
  if (!orderIds.length) return [];
  const items = await OrderItem.findAll({ where: { orderId: orderIds }, attributes: ['productId', 'name', 'quantity', 'lineTotal'], raw: true });
  const map = new Map();
  items.forEach((i) => {
    const k = i.productId || i.name;
    const row = map.get(k) || { productId: i.productId, name: i.name, quantity: 0, sales: 0 };
    row.quantity += i.quantity;
    row.sales = money(row.sales + Number(i.lineTotal));
    map.set(k, row);
  });
  return [...map.values()].sort((a, b) => b.quantity - a.quantity || b.sales - a.sales).slice(0, limit);
}

const sendCsv = (res, name, headers, rows) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
  res.send(toCsv(headers, rows));
};

/* ===== SHOP ===== */

// GET /api/owner/dashboard
exports.shopDashboard = asyncHandler(async (req, res) => {
  const shopId = req.shop.id;
  const today = { from: startOfDay(), to: new Date() };
  const todays = await salesOrders({ shopId }, today);
  const month = await salesOrders({ shopId }, { from: new Date(today.from.getFullYear(), today.from.getMonth(), 1), to: today.to });
  const pending = await Order.count({ where: { shopId, status: 'placed' } });
  const inProgress = await Order.count({ where: { shopId, status: ['accepted', 'packed', 'ready', 'out_for_delivery'] } });
  const lowStock = await Product.findAll({
    where: { shopId, isActive: true, [Op.and]: [sqlWhere(col('stock'), Op.lte, col('lowStockLevel'))] },
    attributes: ['id', 'name', 'stock'],
    order: [['stock', 'ASC']],
    limit: 10,
  });
  const recent = await Order.findAll({
    where: { shopId },
    include: [{ model: User, as: 'buyer', attributes: ['name'] }],
    order: [['createdAt', 'DESC']],
    limit: 5,
  });
  ok(res, {
    today: { orders: todays.length, sales: money(todays.reduce((s, o) => s + Number(o.total), 0)) },
    thisMonth: { orders: month.length, sales: money(month.reduce((s, o) => s + Number(o.total), 0)) },
    pending,
    inProgress,
    lowStock,
    recent: recent.map((o) => ({ id: o.id, orderNumber: o.orderNumber, status: o.status, total: o.total, createdAt: o.createdAt, customerName: o.buyer ? o.buyer.name : o.guestName })),
  });
});

// GET /api/owner/reports/sales?from=&to=&by=day|week|month&format=csv
exports.shopSales = asyncHandler(async (req, res) => {
  const range = readRange(req.query);
  const orders = await salesOrders({ shopId: req.shop.id }, range);
  const rows = groupSales(orders, req.query.by);
  if (req.query.format === 'csv') return sendCsv(res, `sales-${req.query.by || 'day'}`, ['period', 'orders', 'sales'], rows);
  ok(res, {
    rows,
    totals: { orders: orders.length, sales: money(orders.reduce((s, o) => s + Number(o.total), 0)), average: orders.length ? money(orders.reduce((s, o) => s + Number(o.total), 0) / orders.length) : 0 },
    top: await topProducts(orders.map((o) => o.id)),
  });
});

// GET /api/owner/reports/top-products?from=&to=&format=csv
exports.shopTopProducts = asyncHandler(async (req, res) => {
  const orders = await salesOrders({ shopId: req.shop.id }, readRange(req.query));
  const rows = await topProducts(orders.map((o) => o.id), 50);
  if (req.query.format === 'csv') return sendCsv(res, 'top-products', ['name', 'quantity', 'sales'], rows);
  ok(res, { rows });
});

/* ===== ADMIN ===== */

// GET /api/admin/dashboard
exports.adminDashboard = asyncHandler(async (req, res) => {
  const monthStart = new Date(startOfDay().getFullYear(), startOfDay().getMonth(), 1);
  const month = await salesOrders({}, { from: monthStart, to: new Date() });
  ok(res, {
    shops: {
      total: await Shop.count(),
      active: await Shop.count({ where: { status: 'active' } }),
      pending: await Shop.count({ where: { status: 'pending' } }),
    },
    users: {
      buyers: await User.count({ where: { role: 'buyer' } }),
      owners: await User.count({ where: { role: 'owner' } }),
      newThisMonth: await User.count({ where: { createdAt: { [Op.gte]: monthStart } } }),
    },
    orders: {
      today: await Order.count({ where: { createdAt: { [Op.gte]: startOfDay() } } }),
      thisMonth: month.length,
      salesThisMonth: money(month.reduce((s, o) => s + Number(o.total), 0)),
    },
  });
});

// GET /api/admin/reports/shops?from=&to=&format=csv  -> orders and sales per shop
exports.platformReport = asyncHandler(async (req, res) => {
  const orders = await salesOrders({}, readRange(req.query));
  const shops = await Shop.findAll({ attributes: ['id', 'name', 'status'], paranoid: false });
  const byShop = new Map(shops.map((s) => [s.id, { shopId: s.id, shop: s.name, status: s.status, orders: 0, sales: 0 }]));
  orders.forEach((o) => {
    const row = byShop.get(o.shopId);
    if (!row) return;
    row.orders += 1;
    row.sales = money(row.sales + Number(o.total));
  });
  const rows = [...byShop.values()].sort((a, b) => b.sales - a.sales);
  if (req.query.format === 'csv') return sendCsv(res, 'platform-report', ['shop', 'status', 'orders', 'sales'], rows);
  ok(res, { rows, totals: { orders: orders.length, sales: money(orders.reduce((s, o) => s + Number(o.total), 0)) } });
});
