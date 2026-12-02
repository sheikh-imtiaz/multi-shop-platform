// Weeks 5-8 API flow on in-memory SQLite.
// Run: npm install --no-save sqlite3 && DB_DIALECT=sqlite npm test
const RUN = process.env.DB_DIALECT === 'sqlite';
const d = RUN ? describe : describe.skip;

process.env.JWT_SECRET = 'test_secret';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret';
process.env.NODE_ENV = 'test';

d('Weeks 5-8 API flow', () => {
  let request, app, m;
  let owner, admin, buyer, shop, dairyId, unitId, catalogueId, productId;
  const GUEST = 'guest-session-1234567890';
  const mails = [];

  // Every day open 00:00-23:59 so pickup slots always exist when the test runs
  const allDay = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((k) => [k, { open: '00:00', close: '23:59' }]));

  beforeAll(async () => {
    request = require('supertest');
    const bcrypt = require('bcryptjs');
    const mail = require('../src/config/mail');
    jest.spyOn(mail, 'sendMail').mockImplementation(async (msg) => mails.push(msg));
    app = require('../src/app');
    m = require('../src/models');
    await m.sequelize.sync({ force: true });

    const hash = await bcrypt.hash('Pass12345', 10);
    const mk = (email, role) => m.User.create({ name: role, email, role, emailVerified: true, passwordHash: hash });
    await mk('admin@t.nz', 'admin');
    const ownerUser = await mk('owner@t.nz', 'owner');
    await mk('buyer@t.nz', 'buyer');
    shop = await m.Shop.create({ ownerId: ownerUser.id, name: 'Kiwi Mart', slug: 'kiwi-mart', status: 'active', openingHours: allDay, minOrder: 5, deliveryEnabled: true, deliveryFee: 6, deliveryArea: 'Ponsonby, Grey Lynn' });
    unitId = (await m.Unit.create({ name: 'Each', code: 'ea' })).id;
    dairyId = (await m.Category.create({ shopId: shop.id, name: 'Dairy' })).id;
    await m.Category.create({ shopId: null, name: 'Milk' }); // global

    const login = async (email) => {
      const r = await request(app).post('/api/auth/login').send({ email, password: 'Pass12345' });
      return { Authorization: `Bearer ${r.body.data.accessToken}` };
    };
    admin = await login('admin@t.nz');
    owner = await login('owner@t.nz');
    buyer = await login('buyer@t.nz');
  });

  afterAll(async () => m && m.sequelize.close());

  /* ---------- Week 5 ---------- */
  test('owner creates a product; sale price must be lower', async () => {
    const bad = await request(app).post('/api/owner/products').set(owner).field('name', 'Milk').field('price', '4').field('salePrice', '5');
    expect(bad.status).toBe(400);
    const res = await request(app).post('/api/owner/products').set(owner)
      .field('name', 'Anchor Milk 2L').field('price', '4.50').field('salePrice', '3.99').field('stock', '10')
      .field('categoryId', dairyId).field('unitId', unitId).field('barcode', '111');
    expect(res.status).toBe(201);
    expect(res.body.data.product.finalPrice).toBe(3.99);
    productId = res.body.data.product.id;
  });

  test('stock update and low stock filter', async () => {
    await request(app).patch(`/api/owner/products/${productId}/stock`).set(owner).send({ adjust: -7 }); // 10 -> 3
    const low = await request(app).get('/api/owner/products?lowStock=true').set(owner);
    expect(low.body.data.items).toHaveLength(1);
    expect((await request(app).get('/api/owner/products/low-stock-count').set(owner)).body.data.count).toBe(1);
    expect((await request(app).patch(`/api/owner/products/${productId}/stock`).set(owner).send({ adjust: -10 })).status).toBe(400);
    await request(app).patch(`/api/owner/products/${productId}/stock`).set(owner).send({ stock: 20 });
  });

  test('add from catalogue skips duplicates', async () => {
    const c = await request(app).post('/api/admin/catalogue').set(admin).field('name', 'Pams Bread').field('barcode', '222').field('unitId', unitId);
    catalogueId = c.body.data.product.id;
    const first = await request(app).post('/api/owner/products/from-catalogue').set(owner)
      .send({ categoryId: dairyId, items: [{ catalogueProductId: catalogueId, price: 2.5, stock: 8 }] });
    expect(first.body.data.added).toBe(1);
    const again = await request(app).post('/api/owner/products/from-catalogue').set(owner)
      .send({ items: [{ catalogueProductId: catalogueId, price: 2.5, stock: 8 }] });
    expect(again.body.data.added).toBe(0);
    expect(again.body.data.skipped[0].reason).toMatch(/Already/);
  });

  /* ---------- Week 6 ---------- */
  test('bulk upload: preview finds errors, import saves only valid rows', async () => {
    const csv = [
      'Name,Barcode,Price,Stock,Category,Unit Code',
      'Cheese 1kg,333,12.00,5,Dairy,ea',
      'Bad Price,444,abc,5,Dairy,ea',
      'Anchor Milk Again,111,5.00,2,Dairy,ea', // exists -> skip (updateExisting off)
      'Twin,333,1,1,,', // barcode repeated in file
      ',555,1,1,,', // no name
    ].join('\n');
    const up = await request(app).post('/api/owner/bulk/upload').set(owner).attach('file', Buffer.from(csv), 'products.csv');
    expect(up.status).toBe(201);
    const actions = up.body.data.rows.map((r) => r.action);
    expect(actions).toEqual(['create', 'error', 'skip', 'error', 'error']);

    const batchId = up.body.data.batch.id;
    const errs = await request(app).get(`/api/owner/bulk/${batchId}/errors`).set(owner);
    expect(errs.text).toMatch(/price must be a number/);

    const imp = await request(app).post(`/api/owner/bulk/${batchId}/import`).set(owner);
    expect(imp.body.data.batch.createdCount).toBe(1);
    expect((await request(app).post(`/api/owner/bulk/${batchId}/import`).set(owner)).status).toBe(400); // only once
    expect((await request(app).get('/api/owner/bulk').set(owner)).body.data.items).toHaveLength(1);
  });

  test('bulk price / stock update by barcode', async () => {
    const csv = 'barcode,price,stock\n111,4.80,25\n999,1,1';
    const up = await request(app).post('/api/owner/bulk/upload').set(owner).field('mode', 'update').attach('file', Buffer.from(csv), 'update.csv');
    expect(up.body.data.rows.map((r) => r.action)).toEqual(['update', 'error']);
    await request(app).post(`/api/owner/bulk/${up.body.data.batch.id}/import`).set(owner);
    const p = await m.Product.findByPk(productId);
    expect(Number(p.price)).toBe(4.8);
    expect(p.stock).toBe(25);
  });

  test('admin catalogue upload with xlsx template + export', async () => {
    const tpl = await request(app).get('/api/admin/bulk/template?format=xlsx').set(admin).buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(tpl.status).toBe(200);
    // The template has one example row; upload it as-is
    const up = await request(app).post('/api/admin/bulk/upload').set(admin).attach('file', tpl.body, 'catalogue.xlsx');
    expect(up.status).toBe(201);
    expect(up.body.data.rows[0].action).toBe('create');
    await request(app).post(`/api/admin/bulk/${up.body.data.batch.id}/import`).set(admin);
    const exp = await request(app).get('/api/admin/catalogue-export').set(admin);
    expect(exp.text).toMatch(/Anchor Blue Milk 2L/);
    const ownerExp = await request(app).get('/api/owner/products/export').set(owner);
    expect(ownerExp.text).toMatch(/Cheese 1kg/);
  });

  test('owner cannot see admin uploads', async () => {
    const list = await request(app).get('/api/admin/bulk').set(owner);
    expect(list.status).toBe(403);
  });

  /* ---------- Week 7 ---------- */
  test('storefront: categories, search, sort, detail', async () => {
    const cats = await request(app).get('/api/shops/kiwi-mart/categories');
    expect(cats.body.data.items[0].name).toBe('Dairy');
    expect(cats.body.data.items[0].productCount).toBe(3);
    const search = await request(app).get('/api/shops/kiwi-mart/products?q=cheese');
    expect(search.body.data.items).toHaveLength(1);
    const sorted = await request(app).get('/api/shops/kiwi-mart/products?sort=price_desc');
    expect(sorted.body.data.items[0].name).toBe('Cheese 1kg');
    const detail = await request(app).get(`/api/shops/kiwi-mart/products/${productId}`);
    expect(detail.body.data.product.finalPrice).toBe(3.99);
  });

  test('home page deals across shops', async () => {
    const sale = await request(app).get('/api/deals');
    expect(sale.status).toBe(200);
    sale.body.data.items.forEach((i) => expect(i.finalPrice).toBeLessThan(i.price));
    expect(sale.body.data.items[0].shop.slug).toBe('kiwi-mart');
    const fresh = await request(app).get('/api/deals?type=new&limit=2');
    expect(fresh.body.data.items.length).toBeLessThanOrEqual(2);
  });

  test('guest cart: add, stock limit, update, then merge on login', async () => {
    const g = { 'X-Cart-Session': GUEST };
    expect((await request(app).get('/api/cart/kiwi-mart')).status).toBe(400); // no session
    const add = await request(app).post('/api/cart/kiwi-mart/items').set(g).send({ productId, quantity: 2 });
    expect(add.body.data.cart.itemCount).toBe(2);
    expect((await request(app).post('/api/cart/kiwi-mart/items').set(g).send({ productId, quantity: 100 })).status).toBe(400);
    const itemId = add.body.data.cart.items[0].id;
    await request(app).put(`/api/cart/kiwi-mart/items/${itemId}`).set(g).send({ quantity: 3 });

    const merged = await request(app).post('/api/cart/merge').set(buyer).send({ sessionId: GUEST });
    expect(merged.body.data.merged).toBe(1);
    const mine = await request(app).get('/api/cart/kiwi-mart').set(buyer);
    expect(mine.body.data.cart.itemCount).toBe(3);
    expect((await request(app).get('/api/cart/kiwi-mart').set(g)).body.data.cart.itemCount).toBe(0);
  });

  test('cart warns when price changes', async () => {
    await m.Product.update({ salePrice: null }, { where: { id: productId } }); // price goes 3.99 -> 4.80
    const res = await request(app).get('/api/cart/kiwi-mart').set(buyer);
    expect(res.body.data.cart.items[0].warnings[0]).toMatch(/Price changed/);
    const again = await request(app).get('/api/cart/kiwi-mart').set(buyer);
    expect(again.body.data.cart.items[0].warnings).toHaveLength(0); // shown once
  });

  /* ---------- Week 8 ---------- */
  test('addresses: first becomes default', async () => {
    const a = await request(app).post('/api/addresses').set(buyer).send({ line1: '1 Ponsonby Rd', suburb: 'Ponsonby', city: 'Auckland' });
    expect(a.body.data.address.isDefault).toBe(true);
    await request(app).post('/api/addresses').set(buyer).send({ line1: '9 Queen St', suburb: 'CBD', city: 'Auckland' });
    expect((await request(app).get('/api/addresses').set(buyer)).body.data.items).toHaveLength(2);
    expect((await request(app).get('/api/addresses').set(owner)).status).toBe(403);
  });

  test('checkout: quote shows problems (area, slot, minimum)', async () => {
    const addrs = (await request(app).get('/api/addresses').set(buyer)).body.data.items;
    const cbd = addrs.find((a) => a.suburb === 'CBD');
    const q1 = await request(app).post('/api/checkout/kiwi-mart/quote').set(buyer).send({ fulfilment: 'delivery', addressId: cbd.id });
    expect(q1.body.data.problems.join()).toMatch(/only delivers/);
    const q2 = await request(app).post('/api/checkout/kiwi-mart/quote').set(buyer).send({ fulfilment: 'pickup', pickupTime: '2001-01-01T00:00:00Z' });
    expect(q2.body.data.problems.join()).toMatch(/pickup time is not available/);
    expect(q2.body.data.totals.subtotal).toBe(14.4); // 3 x 4.80
  });

  test('closed shop blocks orders', async () => {
    await shop.update({ isOpen: false });
    const q = await request(app).post('/api/checkout/kiwi-mart/quote').set(buyer).send({ fulfilment: 'pickup' });
    expect(q.body.data.problems.join()).toMatch(/closed/);
    await shop.update({ isOpen: true });
  });

  test('place delivery order: stock reduced, cart emptied, emails sent', async () => {
    const addrs = (await request(app).get('/api/addresses').set(buyer)).body.data.items;
    const pons = addrs.find((a) => a.suburb === 'Ponsonby');
    const before = (await m.Product.findByPk(productId)).stock;
    mails.length = 0;
    const res = await request(app).post('/api/checkout/kiwi-mart/place').set(buyer).send({ fulfilment: 'delivery', addressId: pons.id, notes: 'Leave at door' });
    expect(res.status).toBe(201);
    expect(res.body.data.order.total).toBe(20.4);
    expect(res.body.data.order.orderNumber).toMatch(/^SH-\d{6}-[A-Z2-9]{5}$/);
    expect((await m.Product.findByPk(productId)).stock).toBe(before - 3);
    expect((await request(app).get('/api/cart/kiwi-mart').set(buyer)).body.data.cart.itemCount).toBe(0);
    expect(mails.map((x) => x.to).sort()).toEqual(['buyer@t.nz', 'owner@t.nz']);
    const order = await m.Order.findOne({ where: { orderNumber: res.body.data.order.orderNumber }, include: ['items', 'history'] });
    expect(order.items).toHaveLength(1);
    expect(order.history[0].status).toBe('placed');
  });

  test('guest pickup order with slot, minimum order and contact checks', async () => {
    const g = { 'X-Cart-Session': 'guest-two-1234567890ab' };
    const bread = await m.Product.findOne({ where: { name: 'Pams Bread' } });
    await request(app).post('/api/cart/kiwi-mart/items').set(g).send({ productId: bread.id, quantity: 1 }); // $2.50 < $5 min
    const opts = await request(app).get('/api/shops/kiwi-mart/checkout-options');
    const slot = opts.body.data.pickupSlots[0].value;

    const low = await request(app).post('/api/checkout/kiwi-mart/place').set(g).send({ fulfilment: 'pickup', pickupTime: slot });
    expect(low.status).toBe(400);
    const msgs = low.body.details.map((x) => x.message).join();
    expect(msgs).toMatch(/Minimum order/);
    expect(msgs).toMatch(/Enter your name/);

    const item = (await request(app).get('/api/cart/kiwi-mart').set(g)).body.data.cart.items[0];
    await request(app).put(`/api/cart/kiwi-mart/items/${item.id}`).set(g).send({ quantity: 2 });
    const okRes = await request(app).post('/api/checkout/kiwi-mart/place').set(g)
      .send({ fulfilment: 'pickup', pickupTime: slot, guestName: 'Gia', guestEmail: 'gia@t.nz', guestPhone: '021000' });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.order.paymentMethod).toBe('pay_at_pickup');
  });

  test('cannot buy more than stock (sold out between cart and checkout)', async () => {
    const g = { 'X-Cart-Session': 'guest-three-1234567890' };
    const cheese = await m.Product.findOne({ where: { name: 'Cheese 1kg' } });
    await request(app).post('/api/cart/kiwi-mart/items').set(g).send({ productId: cheese.id, quantity: 5 });
    await cheese.update({ stock: 2 });
    const opts = await request(app).get('/api/shops/kiwi-mart/checkout-options');
    const res = await request(app).post('/api/checkout/kiwi-mart/place').set(g)
      .send({ fulfilment: 'pickup', pickupTime: opts.body.data.pickupSlots[0].value, guestName: 'A', guestEmail: 'a@t.nz', guestPhone: '1' });
    expect(res.status).toBe(400);
    expect(res.body.details[0].message).toMatch(/Only 2 of Cheese/);
  });
});
