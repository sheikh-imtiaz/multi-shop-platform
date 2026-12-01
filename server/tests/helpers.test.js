// Unit tests that do not need a database. Run: npm test
process.env.JWT_SECRET = 'test_secret';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret';
process.env.NODE_ENV = 'test';

const request = require('supertest');
const { slugify, getPagination, pick } = require('../src/utils/helpers');
const tokens = require('../src/utils/tokens');
const { buildTree } = require('../src/controllers/categoryController');
const app = require('../src/app');

describe('helpers', () => {
  test('slugify makes clean URLs', () => {
    expect(slugify('  Fresh Mart Ltd! ')).toBe('fresh-mart-ltd');
    expect(slugify('Kiwi & Co.')).toBe('kiwi-co');
  });

  test('getPagination keeps values in a safe range', () => {
    expect(getPagination({})).toEqual({ page: 1, limit: 10, offset: 0 });
    expect(getPagination({ page: '3', limit: '500' })).toEqual({ page: 3, limit: 100, offset: 200 });
  });

  test('pick only copies allowed fields', () => {
    expect(pick({ name: 'A', role: 'admin' }, ['name'])).toEqual({ name: 'A' });
  });
});

describe('tokens', () => {
  test('access token keeps id and role', () => {
    const token = tokens.signAccess({ id: 7, role: 'owner' });
    expect(tokens.verifyAccess(token)).toMatchObject({ id: 7, role: 'owner' });
  });

  test('hashToken is stable and not the raw token', () => {
    const raw = tokens.randomToken();
    expect(tokens.hashToken(raw)).toBe(tokens.hashToken(raw));
    expect(tokens.hashToken(raw)).not.toBe(raw);
  });
});

describe('category tree', () => {
  // Fake Sequelize rows with a toJSON method
  const row = (o) => ({ ...o, toJSON: () => o });
  test('children are placed under their parent and sorted', () => {
    const tree = buildTree([
      row({ id: 1, parentId: null, name: 'Dairy', sortOrder: 2 }),
      row({ id: 2, parentId: 1, name: 'Milk', sortOrder: 1 }),
      row({ id: 3, parentId: null, name: 'Bakery', sortOrder: 1 }),
    ]);
    expect(tree.map((c) => c.name)).toEqual(['Bakery', 'Dairy']);
    expect(tree[1].children[0].name).toBe('Milk');
  });
});

describe('API without database', () => {
  test('GET /api/health works', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
  });

  test('protected route needs login', async () => {
    const res = await request(app).get('/api/profile/me');
    expect(res.status).toBe(401);
  });

  test('register validates the form', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'bad' });
    expect(res.status).toBe(422);
    expect(res.body.details.length).toBeGreaterThan(0);
  });

  test('unknown route gives 404', async () => {
    const res = await request(app).get('/api/nothing-here');
    expect(res.status).toBe(404);
  });
});
