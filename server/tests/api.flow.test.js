// End-to-end API flow test for weeks 1-4 using an in-memory SQLite database.
// Run: npm install --no-save sqlite3 && DB_DIALECT=sqlite npm test
// Skipped automatically when DB_DIALECT is not "sqlite".
const RUN = process.env.DB_DIALECT === 'sqlite';
const d = RUN ? describe : describe.skip;

process.env.JWT_SECRET = 'test_secret';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret';
process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';

d('Weeks 1-4 API flow', () => {
  let request, app, models, bcrypt;
  let adminToken, ownerToken, staffToken, shopId, globalCatId, unitId;
  const tokensFromMail = {};

  beforeAll(async () => {
    request = require('supertest');
    bcrypt = require('bcryptjs');
    // Capture emails instead of sending them, so the test can read the verify / reset links
    const mail = require('../src/config/mail');
    jest.spyOn(mail, 'sendMail').mockImplementation(async ({ to, html, buttonUrl }) => {
      // The verify / reset link is in the email's button
      const m = `${html} ${buttonUrl || ''}`.match(/token=([a-f0-9]+)/);
      if (m) tokensFromMail[to] = m[1];
    });
    app = require('../src/app');
    models = require('../src/models');
    await models.sequelize.sync({ force: true });
    await models.User.create({
      name: 'Admin', email: 'admin@test.nz', role: 'admin', emailVerified: true,
      passwordHash: await bcrypt.hash('Admin12345', 10),
    });
  });

  afterAll(async () => models && models.sequelize.close());

  const login = async (email, password) => {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    return res;
  };

  test('admin logs in', async () => {
    const res = await login('admin@test.nz', 'Admin12345');
    expect(res.status).toBe(200);
    expect(res.body.data.user.passwordHash).toBeUndefined(); // secrets never leave the server
    adminToken = res.body.data.accessToken;
  });

  test('owner registers, must verify email, then logs in', async () => {
    const reg = await request(app).post('/api/auth/register')
      .send({ name: 'Ola Owner', email: 'owner@test.nz', password: 'Owner12345', role: 'owner' });
    expect(reg.status).toBe(201);

    expect((await login('owner@test.nz', 'Owner12345')).status).toBe(403); // not verified yet

    const ver = await request(app).post('/api/auth/verify-email').send({ token: tokensFromMail['owner@test.nz'] });
    expect(ver.status).toBe(200);

    const res = await login('owner@test.nz', 'Owner12345');
    expect(res.status).toBe(200);
    ownerToken = res.body.data.accessToken;
  });

  test('refresh token rotates and old one stops working', async () => {
    const res = await login('owner@test.nz', 'Owner12345');
    const oldRefresh = res.body.data.refreshToken;
    const r1 = await request(app).post('/api/auth/refresh').send({ refreshToken: oldRefresh });
    expect(r1.status).toBe(200);
    const r2 = await request(app).post('/api/auth/refresh').send({ refreshToken: oldRefresh });
    expect(r2.status).toBe(401);
    ownerToken = r1.body.data.accessToken;
  });

  test('account locks after 5 wrong passwords', async () => {
    await request(app).post('/api/auth/register').send({ name: 'B', email: 'buyer@test.nz', password: 'Buyer12345' });
    await request(app).post('/api/auth/verify-email').send({ token: tokensFromMail['buyer@test.nz'] });
    for (let i = 0; i < 5; i++) await login('buyer@test.nz', 'wrong-pass1');
    expect((await login('buyer@test.nz', 'Buyer12345')).status).toBe(423);
  });

  test('forgot + reset password', async () => {
    await request(app).post('/api/auth/forgot-password').send({ email: 'buyer@test.nz' });
    const res = await request(app).post('/api/auth/reset-password')
      .send({ token: tokensFromMail['buyer@test.nz'], password: 'NewPass123' });
    expect(res.status).toBe(200);
    expect((await login('buyer@test.nz', 'NewPass123')).status).toBe(200); // reset also clears the lock
  });

  test('buyer cannot open admin routes', async () => {
    const t = (await login('buyer@test.nz', 'NewPass123')).body.data.accessToken;
    const res = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(403);
  });

  test('owner creates shop, admin approves it', async () => {
    const auth = { Authorization: `Bearer ${ownerToken}` };
    const res = await request(app).post('/api/owner/shop').set(auth)
      .field('name', 'Fresh Mart').field('openingHours', JSON.stringify({ mon: { open: '08:00', close: '20:00' } }));
    expect(res.status).toBe(201);
    expect(res.body.data.shop.slug).toBe('fresh-mart');
    expect(res.body.data.shop.status).toBe('pending');
    shopId = res.body.data.shop.id;

    expect((await request(app).post('/api/owner/shop').set(auth).field('name', 'Second')).status).toBe(409);
    expect((await request(app).get('/api/shops/fresh-mart')).status).toBe(404); // not public until approved

    const ap = await request(app).patch(`/api/admin/shops/${shopId}/approve`).set('Authorization', `Bearer ${adminToken}`);
    expect(ap.status).toBe(200);
    expect((await request(app).get('/api/shops/fresh-mart')).status).toBe(200);
    expect((await request(app).get('/api/shops')).body.data.items).toHaveLength(1);
  });

  test('shop settings need pickup or delivery', async () => {
    const auth = { Authorization: `Bearer ${ownerToken}` };
    const bad = await request(app).put('/api/owner/shop/settings').set(auth).send({ pickupEnabled: false, deliveryEnabled: false });
    expect(bad.status).toBe(400);
    const good = await request(app).put('/api/owner/shop/settings').set(auth).send({ deliveryEnabled: true, deliveryFee: 5 });
    expect(good.status).toBe(200);
  });

  test('owner adds staff, staff sees shop categories', async () => {
    const res = await request(app).post('/api/owner/staff').set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Sam Staff', email: 'staff@test.nz', password: 'Staff12345' });
    expect(res.status).toBe(201);
    staffToken = (await login('staff@test.nz', 'Staff12345')).body.data.accessToken;
    const cats = await request(app).get('/api/owner/categories').set('Authorization', `Bearer ${staffToken}`);
    expect(cats.status).toBe(200);
    const staffList = await request(app).get('/api/owner/staff').set('Authorization', `Bearer ${staffToken}`);
    expect(staffList.status).toBe(403); // staff cannot manage staff
  });

  test('categories: tree, loop check, scope check, reorder, delete rules', async () => {
    const admin = { Authorization: `Bearer ${adminToken}` };
    const p = await request(app).post('/api/admin/categories').set(admin).field('name', 'Dairy');
    globalCatId = p.body.data.category.id;
    const c = await request(app).post('/api/admin/categories').set(admin).field('name', 'Milk').field('parentId', globalCatId);
    const childId = c.body.data.category.id;

    const tree = await request(app).get('/api/admin/categories').set(admin);
    expect(tree.body.data.items[0].children[0].name).toBe('Milk');

    // Dairy cannot go under its own child
    const loop = await request(app).put(`/api/admin/categories/${globalCatId}`).set(admin).field('parentId', childId);
    expect(loop.status).toBe(400);

    // Owner cannot see or edit a global category through the shop API
    const other = await request(app).get(`/api/owner/categories/${globalCatId}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(other.status).toBe(404);

    const ro = await request(app).put('/api/admin/categories/reorder').set(admin).send({ items: [{ id: globalCatId, sortOrder: 9 }] });
    expect(ro.status).toBe(200);

    // Parent with a child cannot be deleted
    expect((await request(app).delete(`/api/admin/categories/${globalCatId}`).set(admin)).status).toBe(400);
  });

  test('units and catalogue CRUD, delete blocked when in use', async () => {
    const admin = { Authorization: `Bearer ${adminToken}` };
    const u = await request(app).post('/api/admin/units').set(admin).send({ name: 'Litre', code: 'l' });
    unitId = u.body.data.unit.id;

    const cp = await request(app).post('/api/admin/catalogue').set(admin)
      .field('name', 'Anchor Milk 2L').field('barcode', '9400000000001').field('brand', 'Anchor')
      .field('unitId', unitId).field('categoryId', globalCatId);
    expect(cp.status).toBe(201);
    const productId = cp.body.data.product.id;

    const dup = await request(app).post('/api/admin/catalogue').set(admin).field('name', 'Copy').field('barcode', '9400000000001');
    expect(dup.status).toBe(409);

    // Owner can search the catalogue but cannot create in it
    const owner = { Authorization: `Bearer ${ownerToken}` };
    const list = await request(app).get('/api/catalogue?q=anchor').set(owner);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].unit.code).toBe('l');
    expect((await request(app).post('/api/admin/catalogue').set(owner).field('name', 'X')).status).toBe(403);

    expect((await request(app).get('/api/catalogue/brands').set(owner)).body.data.items).toEqual(['Anchor']);
    expect((await request(app).delete(`/api/admin/units/${unitId}`).set(admin)).status).toBe(400);

    const upd = await request(app).put(`/api/admin/catalogue/${productId}`).set(admin).field('brand', 'Anchor NZ');
    expect(upd.body.data.product.brand).toBe('Anchor NZ');
    expect((await request(app).delete(`/api/admin/catalogue/${productId}`).set(admin)).status).toBe(200);
  });

  test('admin user management and deactivation blocks login', async () => {
    const admin = { Authorization: `Bearer ${adminToken}` };
    const list = await request(app).get('/api/admin/users?role=owner').set(admin);
    const owner = list.body.data.items[0];
    expect(owner.email).toBe('owner@test.nz');

    const view = await request(app).get(`/api/admin/users/${owner.id}`).set(admin);
    expect(view.body.data.shop.name).toBe('Fresh Mart');

    await request(app).patch(`/api/admin/users/${owner.id}/status`).set(admin).send({ status: 'inactive' });
    const blocked = await request(app).get('/api/owner/shop').set('Authorization', `Bearer ${ownerToken}`);
    expect(blocked.status).toBe(401);
  });
});
