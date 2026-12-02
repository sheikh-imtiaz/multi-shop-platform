// Home page content, all-shops products, blog, newsletter, owner promotions (SQLite in memory)
// Run: npm install --no-save sqlite3 && DB_DIALECT=sqlite npm test
const RUN = process.env.DB_DIALECT === 'sqlite';
const d = RUN ? describe : describe.skip;

process.env.JWT_SECRET = 'test_secret';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret';
process.env.NODE_ENV = 'test';

d('Home page content API', () => {
  let request, app, m, admin, owner, otherOwner, shop, apple;

  beforeAll(async () => {
    request = require('supertest');
    const bcrypt = require('bcryptjs');
    app = require('../src/app');
    m = require('../src/models');
    await m.sequelize.sync({ force: true });
    const hash = await bcrypt.hash('Pass12345', 10);
    const mk = (email, role) => m.User.create({ name: role, email, role, emailVerified: true, passwordHash: hash });
    await mk('admin@t.nz', 'admin');
    const o1 = await mk('o1@t.nz', 'owner');
    const o2 = await mk('o2@t.nz', 'owner');
    shop = await m.Shop.create({ ownerId: o1.id, name: 'Green Grocer', slug: 'green', status: 'active' });
    const shop2 = await m.Shop.create({ ownerId: o2.id, name: 'Corner Store', slug: 'corner', status: 'active' });
    const hidden = await m.Shop.create({ ownerId: o2.id, name: 'Pending', slug: 'pending', status: 'pending' });
    const fruit1 = await m.Category.create({ shopId: shop.id, name: 'Fruit' });
    const fruit2 = await m.Category.create({ shopId: shop2.id, name: 'Fruit' });
    const fruit3 = await m.Category.create({ shopId: hidden.id, name: 'Fruit' });
    apple = await m.Product.create({ shopId: shop.id, categoryId: fruit1.id, name: 'Apple', price: 2, stock: 10 });
    await m.Product.create({ shopId: shop.id, categoryId: fruit1.id, name: 'Pear', price: 3, salePrice: 2.5, stock: 10 });
    await m.Product.create({ shopId: shop2.id, categoryId: fruit2.id, name: 'Banana', price: 1, stock: 10 });
    await m.Product.create({ shopId: hidden.id, categoryId: fruit3.id, name: 'Hidden Plum', price: 1, stock: 10 });

    const login = async (email) => ({ Authorization: `Bearer ${(await request(app).post('/api/auth/login').send({ email, password: 'Pass12345' })).body.data.accessToken}` });
    admin = await login('admin@t.nz');
    owner = await login('o1@t.nz');
    otherOwner = await login('o2@t.nz');
  });

  afterAll(async () => m && m.sequelize.close());

  test('admin manages banners; dates and active flag control what shows', async () => {
    const r = await request(app).post('/api/admin/banners').set(admin).field('placement', 'hero').field('title', 'Big Sale').field('theme', 'green').field('emoji', '🥬');
    expect(r.status).toBe(201);
    await request(app).post('/api/admin/banners').set(admin).field('placement', 'side').field('title', 'Old').field('endsAt', '2020-01-01');
    await request(app).post('/api/admin/banners').set(admin).field('placement', 'side').field('title', 'Off').field('isActive', 'false');
    expect((await request(app).post('/api/admin/banners').set(admin).field('placement', 'hero').field('title', 'X').field('theme', 'pink')).status).toBe(400);
    expect((await request(app).post('/api/admin/banners').set(admin).field('placement', 'shop').field('title', 'X')).status).toBe(400);

    const home = await request(app).get('/api/home');
    expect(home.body.data.banners.hero.map((b) => b.title)).toEqual(['Big Sale']);
    expect(home.body.data.banners.side).toHaveLength(0); // expired + inactive hidden
    expect((await request(app).get('/api/admin/banners').set(admin)).body.data.items).toHaveLength(3);
    expect((await request(app).get('/api/admin/banners').set(owner)).status).toBe(403);
  });

  test('sections fill with products of a category from all active shops, featured first', async () => {
    await request(app).post('/api/admin/home-sections').set(admin).send({ type: 'row', title: 'Fruits', categoryName: 'Fruit', badgeText: 'Sale -30%', productLimit: 5 });
    await request(app).patch(`/api/owner/products/${apple.id}/featured`).set(owner).send({ isFeatured: true });
    const home = await request(app).get('/api/home');
    const row = home.body.data.rows[0];
    const names = row.products.map((p) => p.name);
    expect(names[0]).toBe('Apple'); // featured
    expect(names).toContain('Banana'); // other shop
    expect(names).not.toContain('Hidden Plum'); // pending shop
    expect(row.products[0].shop.slug).toBe('green');
    expect(home.body.data.categories).toEqual([{ name: 'Fruit', count: 3 }]);
  });

  test('owner cannot feature another shop product', async () => {
    expect((await request(app).patch(`/api/owner/products/${apple.id}/featured`).set(otherOwner).send({ isFeatured: true })).status).toBe(404);
  });

  test('all-shops product list with category, sale and search filters', async () => {
    const all = await request(app).get('/api/products?category=Fruit');
    expect(all.body.data.pagination.total).toBe(3);
    const sale = await request(app).get('/api/products?onSale=true');
    expect(sale.body.data.items.map((p) => p.name)).toEqual(['Pear']);
    const q = await request(app).get('/api/products?q=ban');
    expect(q.body.data.items[0].shop.name).toBe('Corner Store');
  });

  test('blog: admin creates, public sees published only, unique slugs', async () => {
    const a = await request(app).post('/api/admin/blog').set(admin).field('title', 'Fresh Tips').field('content', 'Line 1\nLine 2');
    const b = await request(app).post('/api/admin/blog').set(admin).field('title', 'Fresh Tips');
    expect(a.body.data.item.slug).toBe('fresh-tips');
    expect(b.body.data.item.slug).not.toBe('fresh-tips');
    await request(app).post('/api/admin/blog').set(admin).field('title', 'Draft').field('isPublished', 'false');
    expect((await request(app).get('/api/blog')).body.data.items).toHaveLength(2);
    const post = await request(app).get('/api/blog/fresh-tips');
    expect(post.body.data.post.content).toBe('Line 1\nLine 2');
    expect((await request(app).get('/api/blog/draft')).status).toBe(404);
    expect((await request(app).get('/api/home')).body.data.blog[0].content).toBeUndefined();
  });

  test('brands and newsletter', async () => {
    await request(app).post('/api/admin/brands').set(admin).field('name', 'Anchor');
    expect((await request(app).get('/api/home')).body.data.brands[0].name).toBe('Anchor');
    expect((await request(app).post('/api/newsletter').send({ email: 'bad' })).status).toBe(422);
    await request(app).post('/api/newsletter').send({ email: ' Fan@T.nz ' });
    await request(app).post('/api/newsletter').send({ email: 'fan@t.nz' }); // no duplicate
    const list = await request(app).get('/api/admin/subscribers').set(admin);
    expect(list.body.data.items.map((s) => s.email)).toEqual(['fan@t.nz']);
    const csv = await request(app).get('/api/admin/subscribers?format=csv').set(admin);
    expect(csv.text).toMatch(/fan@t.nz/);
  });

  test('owner promotions show only on their own shop page', async () => {
    const r = await request(app).post('/api/owner/banners').set(owner).field('title', 'Weekend sale').field('theme', 'red');
    expect(r.status).toBe(201);
    expect(r.body.data.item.placement).toBe('shop');
    expect((await request(app).get('/api/shops/green/banners')).body.data.items).toHaveLength(1);
    expect((await request(app).get('/api/shops/corner/banners')).body.data.items).toHaveLength(0);
    // The other owner cannot edit or delete it
    expect((await request(app).delete(`/api/owner/banners/${r.body.data.item.id}`).set(otherOwner)).status).toBe(404);
    // and it never appears in the admin home banners
    expect((await request(app).get('/api/home')).body.data.banners.hero.find((b) => b.title === 'Weekend sale')).toBeUndefined();
  });
});
