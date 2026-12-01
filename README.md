# Multi-Shop Ordering Platform - Weeks 1 to 12 (MVP)

Node.js (Express + Sequelize + MySQL) API and React (Vite + Tailwind) front end.
This code covers all 12 weeks of the Day-wise Development Plan: Phase 1 (MVP) is complete.

More docs: `docs/DEPLOY-RENDER.md` (free demo on Render + TiDB Cloud, auto-deploy from GitHub), `docs/DEPLOY.md` (cPanel deployment, backups, go-live checklist), `docs/USER-GUIDE.md` (for admins and shop owners), `docs/postman_collection.json` (all 132 API routes).

## What is done

| Week | Plan | Done in this code |
|---|---|---|
| 1 | Setup and database | Express app, folder structure, error handler, all 14 tables (users, shops, shop_staff, categories, units, catalogue_products, products, carts, cart_items, orders, order_items, order_status_history, settings), seed script, shared React components, Axios with auto token refresh |
| 2 | Authentication (S1) | Register (owner / buyer), email verification, login with lock after 5 failed tries, JWT access + refresh (rotating), logout, forgot / reset / change password, role and shop-scope middleware, view / edit / delete profile |
| 3 | Users and shops (S2, S3) | Admin users: list, filter, search, view, create, edit, activate / deactivate, delete. Shops: create (pending), URL check, approve / reject (with reason) / suspend / delete, edit details, logo, banner, opening hours, pickup / delivery settings, open / close. Staff: add, edit, deactivate, remove |
| 4 | Categories and catalogue (S4, S5) | Global and shop categories: tree, create, view, edit, hide / show, delete (blocked if it has products or sub-categories), reorder. Units CRUD. Shared catalogue: create, list with search and filters, view, edit, soft delete, image upload |
| 5 | Shop products (S6) | Create own product (up to 5 images), add many from the shared catalogue (price + stock each, already-added ones skipped), list with search / category / status / low-stock filters and sort, edit, hide / show, soft delete, quick stock edit (- / + / type), low stock banner |
| 6 | Bulk upload (S7) | CSV and Excel templates, upload up to 5,000 rows, row-by-row checks (required fields, numbers, unit, category, duplicate barcodes), preview with New / Update / Skip / Error, import in one transaction, "update if barcode exists" option, bulk price / stock update, error report CSV, export CSV, upload history. Works for the admin catalogue and for each shop |
| 7 | Shop page and cart (S8, S9) | Public shop page: category tree with counts, search, sort, price and in-stock filters (kept in the URL), product detail with images. Cart per shop: add, change quantity, remove, clear, stock limits, price-change and stock warnings, guest cart (X-Cart-Session) merged after login |
| 8 | Checkout (S10) | Address book, pickup time slots from opening hours (30 min, next 3 days), delivery area check, delivery fee, minimum order, shop closed check, guest details, live order summary, place order in a transaction with row locks (no overselling), order number, stock reduced, cart emptied, emails to buyer and shop, success page |
| 9 | Order management (S11) | Owner / staff order list with status tabs and counts, search and date filter, auto refresh. Order detail: accept, packed, ready / out for delivery, completed (only allowed next steps), reject / cancel with reason (stock returned), change items (lower or remove, total recalculated, buyer emailed), mark as paid, printable packing slip. Admin: all orders (read only). Buyer: my orders, cancel before accepted, order again |
| 10 | Tracking, alerts, reports (S12, S13) | Status timeline; guest tracking by order number + email (links in emails); status and item-change emails; email on / off in profile; new-order alert for owners (30 s check, red badge, sound); shop dashboard; sales report by day / week / month with chart, top products, CSV export; admin dashboard and orders / sales per shop |
| 11 | Settings, security, speed (S14, S15) | Platform name, logo, contact email; editable email templates; static pages (About, Terms, Privacy); activity log of every change (no request bodies stored); rate limits (login 20 / 15 min, API 300 / min); gzip; HTML escaped in emails; DB indexes; daily backup script with 7-day rotation |
| 12 | Deployment | One Node app can serve API + React (`SERVE_CLIENT=true`); cPanel deployment guide with go-live checklist; user guide; Postman collection generated from the real routes; production smoke test passed |

Small changes from the plan:
- Category reorder uses up / down arrows instead of drag and drop (no extra library, works on mobile).
- Tables are created with `sequelize.sync`. Switch to migrations before going live.
- Payment is "pay at pickup" or "pay on delivery" for now. Online payment is Phase 2.
- New-order alerts use a 30-second check (polling) instead of Socket.io, because many shared hosting plans do not keep WebSocket connections open.
- SMS is not included (Phase 2). Order updates are by email.
- Images are not resized on upload (the 2 MB limit keeps them reasonable). Resizing needs the "sharp" package, which does not install on every shared host.
- No code splitting in React yet: the whole app is about 107 KB gzipped, which loads quickly.
- The shop page price filter uses the normal price, not the sale price.

## Folder structure

```
server/
  src/
    config/        db.js, mail.js
    models/        index.js (all tables and relationships)
    routes/        index, authRoutes, adminRoutes, ownerRoutes, buyerRoutes
    controllers/   auth, profile, user, shop, staff, category, catalogue,
                   product, bulk, storefront, cart, address, checkout,
                   order, report, settings
    services/      notify.js (settings, email templates, order emails)
    middleware/    auth.js (login, roles, shop scope), common.js (validation, errors), upload.js, activity.js
    utils/         helpers.js, tokens.js, pricing.js, csv.js
    scripts/       sync.js, seed.js, backup.js, postman.js
  tests/           helpers.test.js, api.flow.test.js (weeks 1-4), api.week5-8.test.js, api.week9-12.test.js
  uploads/         uploaded images
client/
  src/
    api/           client.js (axios + token refresh), index.js (all API calls)
    components/    ui.jsx, Layout.jsx, Toast.jsx
    context/       AuthContext.jsx, CartContext.jsx
    routes/        ProtectedRoute.jsx
    components/    (also) orders.jsx: status badge, timeline, items table, bar chart
    pages/         auth/, admin/, owner/, shared/, shop/ (storefront, cart, checkout), buyer/, Profile, PublicPages
```

## Run on your computer

You need Node.js 18+ and MySQL 8 (or MariaDB).

1. Create a database: `CREATE DATABASE msop;`
2. Server:
   ```
   cd server
   cp .env.example .env      # then edit DB_USER, DB_PASS, JWT secrets
   npm install
   npm run db:sync           # create tables
   npm run db:seed           # admin user, units, sample categories
   npm run dev               # API on http://localhost:5000/api
   ```
3. Client (new terminal):
   ```
   cd client
   npm install
   npm run dev               # open http://localhost:5173
   ```
4. Log in with the admin email and password from `.env` (default `admin@example.com` / `Admin@12345`).

With no SMTP settings, emails (verify / reset links) are printed in the server terminal. Copy the link from there.

## Tests

```
cd server
npm test                                          # quick tests, no database
npm install --no-save sqlite3
DB_DIALECT=sqlite npm test                        # full API flow tests (51 tests) on a temporary database
```

## Try the main flow

1. Sign up as "Sell - open my shop", verify the email from the terminal link, log in.
2. Create your shop. It shows "waiting for approval".
3. Log in as admin, go to Shops, approve it.
4. As owner: add categories, change pickup / delivery settings, add a staff member.
5. As admin: add units, global categories and catalogue products (or use Bulk upload).
6. As owner: open Products. Add a product, or open Shared catalogue, tick products and "Add selected to my shop".
7. Open the shop page (/shop/your-shop-url) in a private window as a guest. Add to cart, go to checkout, choose a pickup time, place the order.
8. Check the server terminal for the order emails. Stock goes down by the quantity ordered.
9. As owner: the Orders menu shows a red number. Open the order, accept it, mark it packed and ready, then completed. Each step prints an email in the terminal.
10. As the guest: open Track order with the order number and email to see the timeline.
11. As admin: open Dashboard, Reports, Settings (try changing an email template) and Activity log.

## API summary

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register, verify-email, login, refresh, logout, forgot-password, reset-password, change-password` |
| Profile | `GET / PUT / DELETE /api/profile/me` |
| Admin users | `GET, POST /api/admin/users` · `GET, PUT, DELETE /api/admin/users/:id` · `PATCH /:id/status` |
| Admin shops | `GET /api/admin/shops` · `GET, PUT, DELETE /:id` · `PATCH /:id/approve, /reject, /suspend` |
| Owner shop | `POST, GET, PUT /api/owner/shop` · `PUT /shop/settings` · `PATCH /shop/open` |
| Staff | `GET, POST /api/owner/staff` · `PUT, DELETE /api/owner/staff/:userId` |
| Categories | `/api/admin/categories` (global) and `/api/owner/categories` (shop): `GET, POST, PUT /reorder, GET/PUT/DELETE /:id, PATCH /:id/status` |
| Units | `GET /api/units` · `POST, PUT, DELETE /api/admin/units` |
| Catalogue | `GET /api/catalogue, /catalogue/brands, /catalogue/:id` · `POST, PUT, DELETE /api/admin/catalogue` |
| Public | `GET /api/shops, /shops/check-slug, /shops/:slug, /health` |
| Shop products | `GET, POST /api/owner/products` · `GET /products/low-stock-count, /catalogue-ids, /export` · `POST /products/from-catalogue` · `GET, PUT, DELETE /products/:id` · `PATCH /:id/status, /:id/stock` |
| Bulk upload | `/api/admin/bulk` (catalogue) and `/api/owner/bulk` (shop): `GET /template, GET /, POST /upload, GET /:id, POST /:id/import, POST /:id/cancel, GET /:id/errors` · `GET /api/admin/catalogue-export` |
| Storefront | `GET /api/shops/:slug/categories, /products, /products/:id, /checkout-options` |
| Cart | `GET, DELETE /api/cart/:slug` · `POST /cart/:slug/items` · `PUT, DELETE /cart/:slug/items/:itemId` · `POST /api/cart/merge` |
| Addresses | `GET, POST /api/addresses` · `PUT, DELETE /api/addresses/:id` |
| Checkout | `POST /api/checkout/:slug/quote` · `POST /api/checkout/:slug/place` |
| Orders (owner) | `GET /api/owner/orders, /orders/alerts, /orders/:id` · `PATCH /orders/:id/status, /orders/:id/paid` · `PUT /orders/:id/items` |
| Orders (buyer) | `GET /api/orders/my, /orders/my/:orderNumber` · `POST /orders/my/:orderNumber/cancel, /reorder` · `GET /api/track` |
| Orders (admin) | `GET /api/admin/orders, /admin/orders/:id` |
| Reports | `GET /api/owner/dashboard, /owner/reports/sales, /owner/reports/top-products` · `GET /api/admin/dashboard, /admin/reports/shops` (add `format=csv` for CSV) |
| Settings, pages, log | `GET /api/settings/public, /api/pages, /api/pages/:slug` · `GET, PUT /api/admin/settings` · `/api/admin/pages` CRUD · `GET /api/admin/activity` |

## Bugs found and fixed in weeks 5-8

- All money columns shared one definition object, so Sequelize linked `deliveryFee` to the `minOrder` column (and the same in orders). Each column now gets its own definition. Run `npm run db:sync` again after updating.

## Server scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm start` | Start the API (development / production) |
| `npm run db:sync` | Create or update tables (back up first on a live server) |
| `npm run db:seed` | Admin user, units, sample categories, static pages |
| `npm run db:backup` | Gzipped mysqldump to `server/backups`, keeps the newest 7 |
| `npm run db:demo` | Demo shop, owner and buyer (only when `DEMO_DATA=true`) |
| `npm run start:render` | Start command for Render: create missing tables, seed, demo data, start |
| `npm run docs:postman` | Rebuild `docs/postman_collection.json` from the routes |
| `npm test` | Tests (add `DB_DIALECT=sqlite` for the full API tests) |

## Next: Phase 2

Online payment (Stripe / Windcave), SMS updates, promotions and discount codes, delivery partner integration. Phase 3: mobile app and subscription billing for shops.
