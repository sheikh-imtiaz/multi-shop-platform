// Week 12 Day 59 - Builds a Postman collection from the real Express routes, so the API docs never go out of date.
// Run: npm run docs:postman   ->  docs/postman_collection.json  (import it in Postman)
// In Postman, set the collection variables baseUrl and token (paste the accessToken from the login response).
process.env.DB_DIALECT = process.env.DB_DIALECT || 'sqlite'; // no database is opened, we only read the routes
const fs = require('fs');
const path = require('path');
const app = require('../app');

// Walk Express's internal router stack and collect "METHOD /path"
function collect(stack, prefix, out) {
  stack.forEach((layer) => {
    if (layer.route) {
      Object.keys(layer.route.methods).forEach((m) => out.push({ method: m.toUpperCase(), path: prefix + layer.route.path }));
    } else if (layer.name === 'router' && layer.handle.stack) {
      // Turn the router's regexp back into its mount path ("/admin"). Routers mounted at "/" have fast_slash.
      if (layer.regexp.fast_slash) return collect(layer.handle.stack, prefix, out);
      const mount = layer.regexp.source.replace('^\\', '').replace('\\/?(?=\\/|$)', '').replace(/\\\//g, '/').replace(/^\^/, '').replace(/\$$/, '');
      collect(layer.handle.stack, prefix + (mount.startsWith('/') ? mount : `/${mount}`), out);
    }
  });
  return out;
}

const routes = collect(app._router.stack, '', [])
  .filter((r) => r.path.startsWith('/api') && r.path !== '/api*')
  .map((r) => ({ ...r, path: r.path.replace(/\/+/g, '/').replace(/\/$/, '') }));

// Group by the part after /api ("admin", "owner", "auth" ...)
const groups = {};
routes.forEach((r) => {
  const parts = r.path.split('/');
  const group = parts[2] || 'other';
  (groups[group] = groups[group] || []).push(r);
});

const collection = {
  info: { name: 'Multi-Shop Ordering Platform API', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:5000' },
    { key: 'token', value: '' },
    { key: 'cartSession', value: 'postman-cart-session-0001' },
  ],
  item: Object.entries(groups).map(([name, list]) => ({
    name,
    item: list.map((r) => ({
      name: `${r.method} ${r.path.replace('/api', '')}`,
      request: {
        method: r.method,
        header: [{ key: 'X-Cart-Session', value: '{{cartSession}}' }],
        // ":id" in the path becomes a Postman path variable you can fill in
        url: { raw: `{{baseUrl}}${r.path}`, host: ['{{baseUrl}}'], path: r.path.split('/').filter(Boolean) },
        ...(['POST', 'PUT', 'PATCH'].includes(r.method) ? { body: { mode: 'raw', raw: '{}', options: { raw: { language: 'json' } } } } : {}),
      },
    })),
  })),
};

const out = path.join(__dirname, '..', '..', '..', 'docs', 'postman_collection.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(collection, null, 2));
console.log(`Saved ${routes.length} routes to ${out}`);
process.exit(0);
