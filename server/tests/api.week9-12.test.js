// Weeks 9-12 API flow on in-memory SQLite.
// Run: npm install --no-save sqlite3 && DB_DIALECT=sqlite npm test
const RUN = process.env.DB_DIALECT === 'sqlite';
const d = RUN ? describe : describe.skip;

process.env.JWT_SECRET = 'test_secret';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret';
process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';

d('Weeks 9-12 API flow', () => {
  let request, app, m, mails;
  let admin, owner, staff, buyer, shop, milk, bread;
  const allDay = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((k) => [k, { open: '00:00', close: '23:59' }]));

  // Put items in a cart and place a pickup order. Returns the order JSON from the API.
  async function placeOrder(auth, items, extra = {}) {
    for (const [product, qty] of items) await request(app).post('/api/cart/kiwi/items').set(auth).send({ productId: product.id, quantity: qty });
    const slot = (await request(app).get('/api/shops/kiwi/checkout-options')).body.data.pickupSlots[0].value;
    const res = await request(app).post('/api/checkout/kiwi/place').set(auth).send({ fulfilment: 'pickup', pickupTime: slot, ...extra });
    expect(res.status).toBe(201);
    return res.body.data.order;
  }
  const orderId = async (orderNumber) => (await m.Order.findOne({ where: { orderNumber } })).id;
  const stockOf = async (p) => (await m.Product.findByPk(p.id)).stock;
  const wait = () => new Promise((r) => setTimeout(r, 50)); // let the activity log write finish

  beforeAll(async () => {
    request = require('supertest');
    const bcrypt = require('bcryptjs');
    mails = [];
    jest.spyOn(require('../src/config/mail'), 'sendMail').mockImplementation(async (msg) => mails.push(msg));
    app = require('../src/app');
    m = require('../src/models');
    await m.sequelize.sync({ force: true });

    const hash = await bcrypt.hash('Pass12345', 10);
    const mk = (email, role) => m.User.create({ name: `${role} user`, email, role, emailVerified: true, passwordHash: hash });
    await mk('admin@t.nz', 'admin');
    const ownerUser = await mk('owner@t.nz', 'owner');
    const staffUser = await mk('staff@t.nz', 'staff');
    await mk('buyer@t.nz', 'buyer');
    shop = await m.Shop.create({ ownerId: ownerUser.id, name: 'Kiwi', slug: 'kiwi', status: 'active', openingHours: allDay });
    await m.ShopStaff.create({ shopId: shop.id, userId: staffUser.id });
    milk = await m.Product.create({ shopId: shop.id, name: 'Milk', price: 4, stock: 50 });
    bread = await m.Product.create({ shopId: shop.id, name: 'Bread', price: 3, stock: 50 });

    const login = async (email) => ({ Authorization: `Bearer ${(await request(app).post('/api/auth/login').send({ email, password: 'Pass12345' })).body.data.accessToken}` });
    admin = await login('admin@t.nz');
    owner = await login('owner@t.nz');
    staff = await login('staff@t.nz');
    buyer = await login('buyer@t.nz');
  });

  afterAll(async () => m && m.sequelize.close());

  /* ---------- Week 9 ---------- */
  test('owner sees new order with tab counts and alert', async () => {
    const since = new Date(Date.now() - 1000).toISOString();
    const o = await placeOrder(buyer, [[milk, 2], [bread, 1]]);
    const list = await request(app).get('/api/owner/orders?status=open').set(owner);
    expect(list.body.data.items[0].orderNumber).toBe(o.orderNumber);
    expect(list.body.data.counts.placed).toBe(1);
    const alerts = await request(app).get(`/api/owner/orders/alerts?since=${since}`).set(staff);
    expect(alerts.body.data.newOrders).toBe(1);
  });

  test('status flow: accept -> packed -> ready -> completed, wrong jumps refused, buyer emailed', async () => {
    const o = (await request(app).get('/api/orders/my').set(buyer)).body.data.items[0];
    const id = o.id;
    expect((await request(app).patch(`/api/owner/orders/${id}/status`).set(owner).send({ status: 'completed' })).status).toBe(400);
    mails.length = 0;
    for (const status of ['accepted', 'packed']) {
      const r = await request(app).patch(`/api/owner/orders/${id}/status`).set(staff).send({ status });
      expect(r.status).toBe(200);
    }
    // Pickup orders cannot go "out for delivery"
    expect((await request(app).patch(`/api/owner/orders/${id}/status`).set(owner).send({ status: 'out_for_delivery' })).status).toBe(400);
    const view = await request(app).get(`/api/owner/orders/${id}`).set(owner);
    expect(view.body.data.order.nextStatuses).toEqual(['ready', 'cancelled']);
    await request(app).patch(`/api/owner/orders/${id}/status`).set(owner).send({ status: 'ready', note: 'At the counter' });
    await request(app).patch(`/api/owner/orders/${id}/paid`).set(owner).send({ paid: true });
    // Completing needs the buyer's code (only the buyer's own order page shows it)
    const code = (await request(app).get(`/api/orders/my/${o.orderNumber}`).set(buyer)).body.data.order.completionCode;
    const done = await request(app).patch(`/api/owner/orders/${id}/status`).set(owner).send({ status: 'completed', code });
    expect(done.body.data.order.history.map((h) => h.status)).toEqual(['placed', 'accepted', 'packed', 'ready', 'completed']);
    expect(done.body.data.order.paymentStatus).toBe('paid');
    expect(mails).toHaveLength(4);
    expect(mails[2].subject).toMatch(/Ready for pickup/);
    expect(mails[2].html).toMatch(/At the counter/);
  });

  test('reject needs a reason and returns stock', async () => {
    const before = await stockOf(milk);
    const o = await placeOrder(buyer, [[milk, 5]]);
    expect(await stockOf(milk)).toBe(before - 5);
    const id = await orderId(o.orderNumber);
    expect((await request(app).patch(`/api/owner/orders/${id}/status`).set(owner).send({ status: 'rejected' })).status).toBe(400);
    await request(app).patch(`/api/owner/orders/${id}/status`).set(owner).send({ status: 'rejected', note: 'Closing early' });
    expect(await stockOf(milk)).toBe(before);
  });

  test('edit items: lower quantity, remove item, total recalculated, buyer told', async () => {
    const o = await placeOrder(buyer, [[milk, 3], [bread, 2]]); // 12 + 6 = 18
    const id = await orderId(o.orderNumber);
    const view = (await request(app).get(`/api/owner/orders/${id}`).set(owner)).body.data.order;
    const milkItem = view.items.find((i) => i.name === 'Milk');
    const breadItem = view.items.find((i) => i.name === 'Bread');
    const breadStock = await stockOf(bread);

    expect((await request(app).put(`/api/owner/orders/${id}/items`).set(owner).send({ items: [{ id: milkItem.id, quantity: 9 }] })).status).toBe(400); // cannot raise
    mails.length = 0;
    const res = await request(app).put(`/api/owner/orders/${id}/items`).set(owner).send({ items: [{ id: milkItem.id, quantity: 1 }, { id: breadItem.id, quantity: 0 }] });
    expect(res.status).toBe(200);
    expect(Number(res.body.data.order.total)).toBe(4);
    expect(res.body.data.order.items).toHaveLength(1);
    expect(await stockOf(bread)).toBe(breadStock + 2);
    expect(mails[0].subject).toMatch(/was changed/);
    expect(mails[0].html).toMatch(/Bread: removed/);
    // Removing the last item is refused (cancel instead)
    expect((await request(app).put(`/api/owner/orders/${id}/items`).set(owner).send({ items: [{ id: milkItem.id, quantity: 0 }] })).status).toBe(400);
  });

  test('buyer: list, view, cancel only while placed, reorder', async () => {
    const o = await placeOrder(buyer, [[bread, 1]]);
    const view = await request(app).get(`/api/orders/my/${o.orderNumber}`).set(buyer);
    expect(view.body.data.order.canCancel).toBe(true);
    expect((await request(app).post(`/api/orders/my/${o.orderNumber}/cancel`).set(buyer)).status).toBe(200);
    expect((await request(app).post(`/api/orders/my/${o.orderNumber}/cancel`).set(buyer)).status).toBe(400);

    const re = await request(app).post(`/api/orders/my/${o.orderNumber}/reorder`).set(buyer);
    expect(re.body.data.added).toEqual(['Bread']);
    const cart = await request(app).get('/api/cart/kiwi').set(buyer);
    expect(cart.body.data.cart.itemCount).toBe(1);
    await request(app).delete('/api/cart/kiwi').set(buyer);

    // Another buyer's order is not visible
    expect((await request(app).get(`/api/orders/my/${o.orderNumber}`).set(owner)).status).toBe(403);
  });

  /* ---------- Week 10 ---------- */
  test('guest tracks an order with number + email only', async () => {
    const g = { 'X-Cart-Session': 'guest-track-1234567890' };
    const o = await placeOrder(g, [[milk, 1]], { guestName: 'Gia', guestEmail: 'Gia@T.nz', guestPhone: '021' });
    const okRes = await request(app).get(`/api/track?orderNumber=${o.orderNumber.toLowerCase()}&email=gia@t.nz`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.order.history[0].status).toBe('placed');
    expect(okRes.body.data.order.customer).toBeUndefined(); // no personal details in tracking
    expect((await request(app).get(`/api/track?orderNumber=${o.orderNumber}&email=other@t.nz`)).status).toBe(404);
  });

  test('notification setting: buyer turns emails off', async () => {
    await request(app).put('/api/profile/me').set(buyer).send({ notifyEmail: false });
    mails.length = 0;
    const o = await placeOrder(buyer, [[bread, 1]]);
    await request(app).patch(`/api/owner/orders/${await orderId(o.orderNumber)}/status`).set(owner).send({ status: 'accepted' });
    await request(app).put('/api/profile/me').set(buyer).send({ notifyEmail: true });
    // Buyer still gets the order receipt (it carries the completion code) but no status-change email
    expect(mails.filter((x) => x.to === 'buyer@t.nz').map((x) => x.subject)).toEqual([expect.stringMatching(/received/)]);
    expect(mails.some((x) => x.to === 'owner@t.nz')).toBe(true);
  });

  test('shop dashboard and reports', async () => {
    const dash = await request(app).get('/api/owner/dashboard').set(owner);
    expect(dash.status).toBe(200);
    // Sales today: 11 (completed) + 4 (edited) + 4 (guest) + 3 (accepted). Rejected and cancelled do not count.
    expect(dash.body.data.today.sales).toBe(22);
    expect(dash.body.data.today.orders).toBe(4);
    expect(dash.body.data.pending).toBe(2);

    const sales = await request(app).get('/api/owner/reports/sales?by=month').set(owner);
    expect(sales.body.data.totals.sales).toBe(22);
    expect(sales.body.data.rows).toHaveLength(1);
    expect(sales.body.data.top[0].name).toBe('Milk');

    const csv = await request(app).get('/api/owner/reports/top-products?format=csv').set(owner);
    expect(csv.text).toMatch(/name,quantity,sales/);
    expect((await request(app).get('/api/owner/reports/sales?from=2026-12-31&to=2026-01-01').set(owner)).status).toBe(400);
  });

  test('admin dashboard, platform report and orders list', async () => {
    const dash = await request(app).get('/api/admin/dashboard').set(admin);
    expect(dash.body.data.shops.active).toBe(1);
    expect(dash.body.data.orders.today).toBe(6); // all orders, including rejected / cancelled
    const rep = await request(app).get('/api/admin/reports/shops').set(admin);
    expect(rep.body.data.rows[0]).toMatchObject({ shop: 'Kiwi', orders: 4, sales: 22 });
    const list = await request(app).get('/api/admin/orders?q=Gia').set(admin);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].shop.name).toBe('Kiwi');
    expect((await request(app).get('/api/admin/dashboard').set(owner)).status).toBe(403);
  });

  /* ---------- Week 11 ---------- */
  test('settings and email templates', async () => {
    const res = await request(app).put('/api/admin/settings').set(admin).send({
      platformName: 'Kiwi Market',
      'email.order_status.subject': '[{{platformName}}] {{orderNumber}} is {{statusLabel}}',
      hacker: 'ignored',
    });
    expect(res.body.data.settings.platformName).toBe('Kiwi Market');
    expect(res.body.data.settings.hacker).toBeUndefined();
    const pub = await request(app).get('/api/settings/public');
    expect(pub.body.data.settings).toEqual({ platformName: 'Kiwi Market', logo: '', contactEmail: '', contactPhone: '' });

    mails.length = 0;
    const o = await placeOrder(buyer, [[bread, 1]]);
    await request(app).patch(`/api/owner/orders/${await orderId(o.orderNumber)}/status`).set(owner).send({ status: 'accepted' });
    expect(mails.find((x) => x.to === 'buyer@t.nz' && x.subject.startsWith('[Kiwi Market]'))).toBeTruthy();
  });

  test('static pages: admin CRUD, public sees published only', async () => {
    const p = await request(app).post('/api/admin/pages').set(admin).send({ title: 'About Us', content: 'Hello' });
    expect(p.body.data.page.slug).toBe('about-us');
    await request(app).post('/api/admin/pages').set(admin).send({ title: 'Draft', isPublished: false });
    expect((await request(app).get('/api/pages')).body.data.items.map((x) => x.slug)).toEqual(['about-us']);
    expect((await request(app).get('/api/pages/draft')).status).toBe(404);
    await request(app).put(`/api/admin/pages/${p.body.data.page.id}`).set(admin).send({ content: 'Updated' });
    expect((await request(app).get('/api/pages/about-us')).body.data.page.content).toBe('Updated');
  });

  test('activity log records changes but not reads or failures', async () => {
    await wait();
    const log = await request(app).get('/api/admin/activity?q=approve').set(admin);
    expect(log.body.data.items).toHaveLength(0);
    const shop2Owner = await m.User.create({ name: 'O2', email: 'o2@t.nz', role: 'owner', emailVerified: true, passwordHash: 'x' });
    const shop2 = await m.Shop.create({ ownerId: shop2Owner.id, name: 'Two', slug: 'two' });
    await request(app).patch(`/api/admin/shops/${shop2.id}/approve`).set(admin);
    await request(app).patch('/api/admin/shops/99999/approve').set(admin); // 404: not logged
    await wait();
    const after = await request(app).get('/api/admin/activity?q=approve').set(admin);
    expect(after.body.data.items).toHaveLength(1);
    expect(after.body.data.items[0]).toMatchObject({ action: 'PATCH /api/admin/shops/:id/approve', entityId: String(shop2.id), role: 'admin' });
    expect(after.body.data.items[0].user.email).toBe('admin@t.nz');
    const orderChanges = await request(app).get('/api/admin/activity?q=/api/owner/orders').set(admin);
    expect(orderChanges.body.data.items.length).toBeGreaterThan(0);
    expect(orderChanges.body.data.items.some((x) => x.shopId === shop.id)).toBe(true);
  });

  test('security headers and gzip', async () => {
    const res = await request(app).get('/api/shops/kiwi/products').set('Accept-Encoding', 'gzip');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    const big = await request(app).get('/api/admin/activity?limit=100').set(admin).set('Accept-Encoding', 'gzip');
    expect(big.status).toBe(200);
  });
});
