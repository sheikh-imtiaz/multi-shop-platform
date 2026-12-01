# Deployment guide - shared hosting (cPanel)

Week 12 of the plan. This guide puts the platform on standard cPanel shared hosting with Node.js support and MySQL.

## Before you start (check in Week 1, again now)

Your hosting plan must have:

- **Setup Node.js App** in cPanel (CloudLinux / Passenger), Node 18 or newer
- MySQL or MariaDB databases
- **Cron Jobs** (for daily backups)
- SSL (free AutoSSL / Let's Encrypt is fine)
- SMTP email account (for verify, reset and order emails)

If there is no Node.js support, the API cannot run on that plan. Ask the host or move to a plan or VPS that has it.

## Option A (simplest): one Node app serves the API and the React site

### Day 56 - Set up

1. **Build the React app on your computer**
   ```
   cd client
   npm install
   npm run build          # creates client/dist
   ```
   Leave `VITE_API_URL` empty. The site and API share the same domain, so `/api` works as it is.

2. **Create the database** (cPanel > MySQL Databases)
   - Create a database, e.g. `cpuser_msop`
   - Create a user with a strong password
   - Add the user to the database with **All privileges**

3. **Upload the code** (File Manager or Git Version Control)
   ```
   /home/cpuser/msop/
     server/        (no node_modules)
     client/dist/   (the build from step 1)
   ```

4. **Create the Node app** (cPanel > Setup Node.js App > Create application)
   | Field | Value |
   |---|---|
   | Node.js version | 18 or newer |
   | Application mode | Production |
   | Application root | `msop/server` |
   | Application URL | your domain, e.g. `shophub.co.nz` |
   | Application startup file | `src/server.js` |

5. **Environment variables** (same page, "Add variable"). Use `.env.example` as the list:
   ```
   NODE_ENV=production
   CLIENT_URL=https://shophub.co.nz
   APP_TIMEZONE=Pacific/Auckland
   SERVE_CLIENT=true
   DB_HOST=localhost
   DB_NAME=cpuser_msop
   DB_USER=cpuser_msop
   DB_PASS=...
   JWT_SECRET=...            (long random text, at least 32 characters)
   JWT_REFRESH_SECRET=...    (a different long random text)
   SMTP_HOST=mail.shophub.co.nz
   SMTP_PORT=465
   SMTP_USER=no-reply@shophub.co.nz
   SMTP_PASS=...
   MAIL_FROM="ShopHub <no-reply@shophub.co.nz>"
   SEED_ADMIN_EMAIL=you@yourmail.com
   SEED_ADMIN_PASSWORD=...   (change it after the first login)
   ```
   To make a random secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

6. **Install packages**: click **Run NPM Install** on the Node app page.

### Day 57 - Database and first check

1. Open the app's terminal (the command is shown at the top of the Node app page, e.g. `source /home/cpuser/nodevenv/msop/server/18/bin/activate && cd /home/cpuser/msop/server`) and run:
   ```
   npm run db:sync
   npm run db:seed
   ```
2. Click **Restart** on the Node app page.
3. Check:
   - `https://your-domain/api/health` shows `API is running`
   - `https://your-domain/` shows the site
   - Refresh on `https://your-domain/admin` works (Node sends React's index.html)
4. Log in with the seed admin and **change the password** in Profile.
5. Turn on **Force HTTPS Redirect** in cPanel > Domains.

## Option B: API on a subdomain, React as static files

Use this if you want Apache to serve the site files.

1. Create the Node app on a subdomain, e.g. `api.shophub.co.nz`, with `SERVE_CLIENT=false` and `CLIENT_URL=https://shophub.co.nz`.
2. Build the client with the API address:
   ```
   VITE_API_URL=https://api.shophub.co.nz/api npm run build
   ```
3. Upload everything inside `client/dist` (including `.htaccess`) to `public_html`. The `.htaccess` sends every page to `index.html`, so React Router works after a refresh.

## Uploaded images

Images are saved in `server/uploads/images`. Back up this folder with the database (cPanel > Backup, or add it to your backup routine). When you upload a new version of the code, do **not** delete `server/uploads`.

## Daily backup (Day 55 / 57)

cPanel > Cron Jobs > add:
```
0 2 * * *  cd /home/cpuser/msop/server && /home/cpuser/nodevenv/msop/server/18/bin/node src/scripts/backup.js >> backups/backup.log 2>&1
```
(Use the node path shown on your Node app page.) Backups go to `server/backups`, and the newest 7 are kept. Download one now and then to your computer, or copy them to another location. A backup kept only on the same server will not help if the server fails.

To restore: `gunzip -c backups/FILE.sql.gz | mysql -u USER -p DBNAME`

## Day 58 - Pilot with 2-3 shops

- [ ] Create the shops (or let owners sign up) and approve them
- [ ] Help each shop bulk-upload its products with the template
- [ ] Place test orders: pickup and delivery, as a guest and as a buyer
- [ ] Owner accepts, packs, completes; buyer receives every email
- [ ] Try "change items" and a cancellation; check stock returns
- [ ] Try the site on a phone
- [ ] Write down every problem in one list

## Day 59 - Fix and document

- [ ] Fix pilot issues
- [ ] Edit About / Terms / Privacy in Admin > Pages (real text, not the placeholders)
- [ ] Set the platform name, contact email and email templates in Admin > Settings
- [ ] Share `docs/USER-GUIDE.md` with shop owners
- [ ] Import `docs/postman_collection.json` into Postman for API testing

## Day 60 - Go live

- [ ] Final backup before launch
- [ ] `NODE_ENV=production`, strong secrets, HTTPS forced
- [ ] Remove test orders and test accounts
- [ ] Watch the logs for the first days (Node app page > log file, or `stderr.log` in the app folder)
- [ ] Check Admin > Activity log for anything unusual

## Updating to a new version

1. Run `npm run db:backup`
2. Upload the new `server/src` and `client/dist` (keep `uploads/`, `backups/` and your environment variables)
3. Run NPM Install if `package.json` changed
4. Run `npm run db:sync` if the database models changed
5. Restart the Node app

> Note: `db:sync` uses Sequelize "alter". It works well for this project's size, but it can fail or change columns in ways you do not expect on a big live database. Always back up first. When the data grows, move to Sequelize migrations.

## Common problems

| Problem | Fix |
|---|---|
| 503 or "Incomplete response" | Check the app log. Usually a missing environment variable or wrong DB password. |
| Site works but refresh on /admin gives 404 | Option A: `SERVE_CLIENT=true` and `client/dist` exists. Option B: `.htaccess` is in `public_html`. |
| Emails not arriving | Check SMTP settings. Port 465 = SSL. Add SPF and DKIM records for your domain in cPanel > Email Deliverability. |
| Pickup times are wrong by hours | Set `APP_TIMEZONE=Pacific/Auckland` and restart. |
| "Too many requests" | The rate limiter is working. Wait 15 minutes, or raise the limits in `src/app.js`. |
