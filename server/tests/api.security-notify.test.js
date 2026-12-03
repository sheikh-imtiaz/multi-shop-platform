// Completion codes, notifications, emails (Brevo), captcha (Turnstile). SQLite in memory.
// Run: npm install --no-save sqlite3 && DB_DIALECT=sqlite npm test
const RUN = process.env.DB_DIALECT === 'sqlite';
const d = RUN ? describe : describe.skip;

process.env.JWT_SECRET = 'test_secret';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret';
process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';

d('Completion code, notifications, email and captcha', () => {
  let request, app, m, owner, staff, buyer, admin, shop, milk, mail;
  const allDay = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((k) => [k, { open: '00:00', close: '23:59' }]));

  async function placeOrder(auth, qty = 1, extra = {}) {
    await request(app).post('/api/cart/kiwi/items').set(auth).send({ productId: milk.id, quantity: qty });
    const slot = (await request(app).get('/api/shops/kiwi/checkout-options')).body.data.pickupSlots[0].value;
    const res = await request(app).post('/api/checkout/kiwi/place').set(auth).send({ fulfilment: 'pickup', pickupTime: slot, ...extra });
    expect(res.status).toBe(201);
    return res.body.data.order;
  }
  const idOf = async (num) => (await m.Order.findOne({ where: { orderNumber: num } })).id;
  const setStatus = (id, body, who = owner) => request(app).patch(`/api/owner/orders/${id}/status`).set(who).send(body);
  async function toReady(id) {
    for (const status of ['accepted', 'packed', 'ready']) expect((await setStatus(id, { status })).status).toBe(200);
  }

  beforeAll(async () => {
    request = require('supertest');
    const bcrypt = require('bcryptjs');
    mail = require('../src/config/mail');
    app = require('../src/app');
    m = require('../src/models');
    await m.sequelize.sync({ force: true });
    const hash = await bcrypt.hash('Pass12345', 10);
    const mk = (email, role) => m.User.create({ name: `${role} user`, email, role, emailVerified: true, passwordHash: hash });
    await mk('admin@t.nz', 'admin');
    const o = await mk('owner@t.nz', 'owner');
    const s = await mk('staff@t.nz', 'staff');
    await mk('buyer@t.nz', 'buyer');
    shop = await m.Shop.create({ ownerId: o.id, name: 'Kiwi', slug: 'kiwi', status: 'active', openingHours: allDay });
    await m.ShopStaff.create({ shopId: shop.id, userId: s.id });
    milk = await m.Product.create({ shopId: shop.id, name: 'Milk', price: 4, stock: 9, lowStockLevel: 5 });
    const login = async (email) => ({ Authorization: `Bearer ${(await request(app).post('/api/auth/login').send({ email, password: 'Pass12345' })).body.data.accessToken}` });
    admin = await login('admin@t.nz');
    owner = await login('owner@t.nz');
    staff = await login('staff@t.nz');
    buyer = await login('buyer@t.nz');
  });

  afterAll(async () => m && m.sequelize.close());

  /* ---------- Completion code ---------- */
  test('code is made at checkout, stored encrypted, shown to the buyer only', async () => {
    const order = await placeOrder(buyer, 2);
    expect(order.completionCode).toMatch(/^\d{6}$/);
    const row = await m.Order.findOne({ where: { orderNumber: order.orderNumber } });
    expect(row.completionCode).not.toContain(order.completionCode); // encrypted in the database

    const mine = await request(app).get(`/api/orders/my/${order.orderNumber}`).set(buyer);
    expect(mine.body.data.order.completionCode).toBe(order.completionCode);
    const shopView = await request(app).get(`/api/owner/orders/${row.id}`).set(owner);
    expect(shopView.body.data.order.completionCode).toBeUndefined();
    const shopList = await request(app).get('/api/owner/orders').set(owner);
    expect(shopList.body.data.items[0].completionCode).toBeUndefined();
    const adminView = await request(app).get(`/api/admin/orders/${row.id}`).set(admin);
    expect(adminView.body.data.order.completionCode).toBeUndefined();
    expect(JSON.stringify(adminView.body)).not.toContain(order.completionCode);
  });

  test('cannot complete without the right code; staff (delivery) completes with it', async () => {
    const order = await placeOrder(buyer);
    const id = await idOf(order.orderNumber);
    await toReady(id);
    expect((await setStatus(id, { status: 'completed' })).body.message).toMatch(/Enter the 6-digit code/);
    const wrong = await setStatus(id, { status: 'completed', code: order.completionCode === '000000' ? '111111' : '000000' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.message).toMatch(/4 tries left/);
    const okRes = await setStatus(id, { status: 'completed', code: order.completionCode }, staff);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.order.status).toBe('completed');
    expect(okRes.body.data.order.completedAt).toBeTruthy();
    // Once completed the code is no longer shown
    expect((await request(app).get(`/api/orders/my/${order.orderNumber}`).set(buyer)).body.data.order.completionCode).toBeUndefined();
  });

  test('5 wrong codes lock the order, even the right code is refused while locked', async () => {
    const order = await placeOrder(buyer);
    const id = await idOf(order.orderNumber);
    await toReady(id);
    const bad = order.completionCode === '999999' ? '888888' : '999999';
    for (let i = 0; i < 4; i++) expect((await setStatus(id, { status: 'completed', code: bad })).status).toBe(400);
    expect((await setStatus(id, { status: 'completed', code: bad })).status).toBe(423);
    const locked = await setStatus(id, { status: 'completed', code: order.completionCode });
    expect(locked.status).toBe(423);
    // Admin has no way to complete orders at all
    expect((await request(app).patch(`/api/owner/orders/${id}/status`).set(admin).send({ status: 'completed', code: order.completionCode })).status).toBe(403);
    // After the lock ends, the right code works
    await m.Order.update({ codeLockedUntil: new Date(Date.now() - 1000) }, { where: { id } });
    expect((await setStatus(id, { status: 'completed', code: order.completionCode })).status).toBe(200);
  });

  test('guest sees the code on the tracking page; old orders without a code get one', async () => {
    const g = { 'X-Cart-Session': 'guest-code-1234567890ab' };
    const order = await placeOrder(g, 1, { guestName: 'Gia', guestEmail: 'gia@t.nz', guestPhone: '021' });
    const track = await request(app).get(`/api/track?orderNumber=${order.orderNumber}&email=gia@t.nz`);
    expect(track.body.data.order.completionCode).toBe(order.completionCode);

    const id = await idOf(order.orderNumber);
    await m.Order.update({ completionCode: null }, { where: { id } }); // like an order from before this feature
    await toReady(id);
    const res = await setStatus(id, { status: 'completed', code: '123456' });
    expect(res.body.message).toMatch(/code was just sent to the buyer/);
    const fresh = (await request(app).get(`/api/track?orderNumber=${order.orderNumber}&email=gia@t.nz`)).body.data.order.completionCode;
    expect(fresh).toMatch(/^\d{6}$/);
    expect((await setStatus(id, { status: 'completed', code: fresh })).status).toBe(200);
  });

  /* ---------- Notifications ---------- */
  test('owner and staff get a bell notification for new orders; buyer for status changes', async () => {
    await m.Notification.destroy({ where: {} });
    const order = await placeOrder(buyer);
    const ownerBell = await request(app).get('/api/notifications').set(owner);
    expect(ownerBell.body.data.items.map((n) => n.type)).toContain('order_new');
    expect((await request(app).get('/api/notifications/unread-count').set(staff)).body.data.unread).toBeGreaterThan(0);

    await setStatus(await idOf(order.orderNumber), { status: 'accepted' });
    const buyerBell = await request(app).get('/api/notifications?unread=true').set(buyer);
    const accepted = buyerBell.body.data.items.find((n) => n.title.includes('Accepted'));
    expect(accepted.link).toBe(`/account/orders/${order.orderNumber}`);

    await request(app).patch(`/api/notifications/${accepted.id}/read`).set(buyer);
    // Someone else cannot read or mark another user's notification
    expect((await request(app).patch(`/api/notifications/${accepted.id}/read`).set(owner)).status).toBe(404);
    await request(app).post('/api/notifications/read-all').set(buyer);
    expect((await request(app).get('/api/notifications/unread-count').set(buyer)).body.data.unread).toBe(0);
  });

  test('low stock alert when an order drops a product to its warning level', async () => {
    await m.Notification.destroy({ where: {} });
    await milk.update({ stock: 7 });
    await placeOrder(buyer, 3); // 7 -> 4, warning level is 5
    const n = await m.Notification.findOne({ where: { type: 'low_stock' } });
    expect(n.body).toMatch(/Milk \(4 left\)/);
  });

  test('new shop: admin notified; approval emails the owner', async () => {
    await m.Notification.destroy({ where: {} });
    const bcrypt = require('bcryptjs');
    await m.User.create({ name: 'New Owner', email: 'new@t.nz', role: 'owner', emailVerified: true, passwordHash: await bcrypt.hash('Pass12345', 10) });
    const auth = { Authorization: `Bearer ${(await request(app).post('/api/auth/login').send({ email: 'new@t.nz', password: 'Pass12345' })).body.data.accessToken}` };
    const created = await request(app).post('/api/owner/shop').set(auth).field('name', 'Fresh Two');
    expect((await m.Notification.findOne({ where: { type: 'shop_pending' } })).title).toMatch(/waiting for approval/);
    await request(app).patch(`/api/admin/shops/${created.body.data.shop.id}/approve`).set(admin);
    const bell = await request(app).get('/api/notifications').set(auth);
    expect(bell.body.data.items.map((x) => x.title)).toContain('Your shop is live');
  });

  /* ---------- Email through Brevo ---------- */
  test('emails go through the Brevo API when BREVO_API_KEY is set', async () => {
    const calls = [];
    const realFetch = global.fetch;
    global.fetch = jest.fn(async (url, opts) => {
      calls.push({ url, opts });
      return { ok: true, json: async () => ({}), text: async () => '' };
    });
    process.env.BREVO_API_KEY = 'test-key';
    process.env.MAIL_FROM = 'ShopHub <no-reply@shophub.test>';
    try {
      const sent = await mail.sendMail({ to: 'x@t.nz', subject: 'Hello', html: '<p>Hi</p>', buttonText: 'Open', buttonUrl: 'http://x' });
      expect(sent).toBe(true);
      expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
      expect(calls[0].opts.headers['api-key']).toBe('test-key');
      const body = JSON.parse(calls[0].opts.body);
      expect(body.sender).toEqual({ name: 'ShopHub', email: 'no-reply@shophub.test' });
      expect(body.htmlContent).toMatch(/Open/);
    } finally {
      delete process.env.BREVO_API_KEY;
      global.fetch = realFetch;
    }
  });

  /* ---------- Captcha ---------- */
  test('register needs a valid captcha when Turnstile is configured', async () => {
    const realFetch = global.fetch;
    process.env.TURNSTILE_SECRET_KEY = 'secret';
    process.env.TURNSTILE_SITE_KEY = 'site';
    global.fetch = jest.fn(async (url, opts) => ({ json: async () => ({ success: JSON.parse(opts.body).response === 'good-token' }) }));
    try {
      const form = { name: 'Bot', email: 'bot@t.nz', password: 'Pass12345' };
      expect((await request(app).post('/api/auth/register').send(form)).body.message).toMatch(/complete the captcha/);
      expect((await request(app).post('/api/auth/register').send({ ...form, captchaToken: 'bad' })).status).toBe(400);
      const okRes = await request(app).post('/api/auth/register').send({ ...form, captchaToken: 'good-token' });
      expect(okRes.status).toBe(201);
      expect(global.fetch.mock.calls[0][0]).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
      const pub = await request(app).get('/api/settings/public');
      expect(pub.body.data.integrations.captchaSiteKey).toBe('site');
    } finally {
      delete process.env.TURNSTILE_SECRET_KEY;
      delete process.env.TURNSTILE_SITE_KEY;
      global.fetch = realFetch;
    }
  });

  test('Firebase config is only sent when set', async () => {
    expect((await request(app).get('/api/settings/public')).body.data.integrations.firebase).toBeNull();
    process.env.FIREBASE_API_KEY = 'k';
    process.env.FIREBASE_MEASUREMENT_ID = 'G-TEST';
    process.env.FIREBASE_PROJECT_ID = 'p';
    const res = await request(app).get('/api/settings/public');
    expect(res.body.data.integrations.firebase).toMatchObject({ apiKey: 'k', measurementId: 'G-TEST', projectId: 'p' });
    delete process.env.FIREBASE_API_KEY;
    delete process.env.FIREBASE_MEASUREMENT_ID;
  });

  test('password change sends a security email even when emails are turned off', async () => {
    // Send through Brevo (mocked) so we can see the real email request
    const calls = [];
    const realFetch = global.fetch;
    global.fetch = jest.fn(async (url, opts) => {
      calls.push(JSON.parse(opts.body));
      return { ok: true, text: async () => '' };
    });
    process.env.BREVO_API_KEY = 'k';
    try {
      await request(app).put('/api/profile/me').set(buyer).send({ notifyEmail: false });
      await request(app).post('/api/auth/change-password').set(buyer).send({ currentPassword: 'Pass12345', newPassword: 'Pass67890' });
      expect(calls.some((c) => c.to[0].email === 'buyer@t.nz' && /password was changed/.test(c.subject))).toBe(true);
    } finally {
      delete process.env.BREVO_API_KEY;
      global.fetch = realFetch;
    }
  });
});
