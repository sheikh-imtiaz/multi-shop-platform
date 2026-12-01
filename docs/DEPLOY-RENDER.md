# Free demo deployment: Render + TiDB Cloud

Total cost: $0. No credit card needed for either service.

| Part | Service | Free limits that matter |
|---|---|---|
| API + React site (one app) | Render free web service | Sleeps after 15 minutes with no visitors; the first visit after that takes about 1 minute to wake up. 750 free hours a month. |
| MySQL database | TiDB Cloud Starter (MySQL-compatible) | 5 GiB storage and 50 million request units a month per database. Data is kept. |

Things the free Render plan cannot do (fine for a demo):
- **No outgoing email** (SMTP ports are blocked). The demo turns on `AUTO_VERIFY_EMAIL`, so new accounts can log in without the email link. Order emails are written to the Render log instead.
- **Uploaded images disappear** when the service restarts or sleeps (the disk resets). Products and orders are safe because they are in the database. Upload images just before a demo, or show the demo shop without photos.

---

## Step 1 - Put the code on GitHub (10 min)

1. Create a free account at github.com, then click **New repository**. Name it `shophub`, set it to **Private**, and leave it empty (no README).
2. On your computer, unzip the project and open a terminal in the `msop` folder:
   ```
   git init
   git add .
   git commit -m "ShopHub MVP"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/shophub.git
   git push -u origin main
   ```
   The `.gitignore` keeps `node_modules`, `.env` and uploads out of GitHub.
3. On GitHub, open the **Actions** tab. The **CI** workflow runs the 51 tests and builds the site. Wait for the green tick.

## Step 2 - Create the free database (5 min)

1. Sign up at **tidbcloud.com** (Google or GitHub login is fine).
2. Click **Create Cluster** (or Create Instance) and choose **Starter**. For the region, pick **AWS Singapore (ap-southeast-1)**, which is closest to Render's Singapore region.
3. When it is ready, click **Connect**:
   - Connect with: **General**
   - Click **Generate password** and copy it now (it is shown only once)
   - Write down **Host**, **Port** (4000) and **User** (looks like `xxxx.root`)
4. Open **SQL Editor** (or Chat2Query) and run:
   ```sql
   CREATE DATABASE msop;
   ```

## Step 3 - Deploy on Render with the Blueprint (10 min)

1. Sign up at **render.com** using **GitHub**. When asked, allow Render to see your `shophub` repo.
2. Click **New > Blueprint** and choose the `shophub` repo. Render reads `render.yaml` and shows one web service, `shophub-demo`.
3. Render asks for the values marked `sync: false`. Fill them in:
   | Key | Value |
   |---|---|
   | `DB_HOST` | TiDB host, e.g. `gateway01.ap-southeast-1.prod.aws.tidbcloud.com` |
   | `DB_USER` | TiDB user, e.g. `3abc123.root` |
   | `DB_PASS` | TiDB password from Step 2 |
   | `SEED_ADMIN_EMAIL` | your email (admin login) |
   | `SEED_ADMIN_PASSWORD` | a strong password |
   | `DEMO_PASSWORD` | password for the demo owner and buyer, e.g. `Demo@2026` |
4. Click **Apply**. The first build takes about 3-5 minutes. Watch **Logs** until you see:
   ```
   All tables are ready (safe mode)
   Admin created: you@...
   Demo data added: owner@demo.nz and buyer@demo.nz, shop /shop/kiwi-fresh-mart
   API running on ...
   ```
5. Your link is shown at the top, e.g. `https://shophub-demo.onrender.com`.
   - Check `https://shophub-demo.onrender.com/api/health`. It should say `API is running`.

## Step 4 - Try it

| Who | Login | What to show |
|---|---|---|
| Buyer | `buyer@demo.nz` / your DEMO_PASSWORD (or just browse as a guest) | Home > Kiwi Fresh Mart > add to cart > checkout > pickup time > place order > Track order |
| Shop owner | `owner@demo.nz` / your DEMO_PASSWORD | Dashboard, Orders (red badge + sound for new orders), accept > packed > ready > completed, change items, Products, Bulk upload, Reports |
| Admin | your SEED_ADMIN_EMAIL | Dashboard, Shops (approve), Shared catalogue, Reports, Settings, Activity log |

The demo shop already has 12 products in 4 categories, including one low-stock item, one out-of-stock item and some sale prices.

Tip: open the owner and buyer in two different browsers (or one in a private window) to show a new order arriving live.

---

## Automated deployment (already set up)

Every time you push to `main`:

1. **GitHub Actions** (`.github/workflows/ci.yml`) runs the 51 API tests and builds the React site.
2. **Render** waits for those checks to pass (`autoDeployTrigger: checksPass` in `render.yaml`), then builds and deploys automatically.
3. If a test fails, Render does not deploy, and the old version keeps running.

So the normal update is:
```
git add .
git commit -m "Describe the change"
git push
```
Within about 5 minutes the demo link shows the new version. You can also click **Manual Deploy** in Render at any time.

---

## Before you share the link with a customer

- **Wake it up first.** Open the link about 1-2 minutes before the meeting. The first load after 15 idle minutes shows Render's loading screen for about a minute.
- **Change the admin password** in Profile after the first login.
- Set the platform name in Admin > Settings (e.g. the customer's brand) to make the demo feel like theirs.
- Optional: to keep it awake during working hours, use a free uptime monitor (e.g. UptimeRobot) to open `/api/health` every 10 minutes. One service running 24/7 uses about 720 of the 750 free hours a month, so it stays free, but keep it to the days you need it.

## Resetting the demo

To start clean after a demo:
1. In the TiDB SQL Editor: `DROP DATABASE msop; CREATE DATABASE msop;`
2. In Render: **Manual Deploy > Restart service**. The start command creates the tables, the admin and the demo shop again.

## When the customer says yes (moving off free)

- Render **Starter ($7/month)** removes the sleep and allows email (port 587). Or use the cPanel guide (`docs/DEPLOY.md`).
- Turn off demo mode: set `AUTO_VERIFY_EMAIL=false`, `DEMO_DATA=false` and add the SMTP settings.
- Store images in a cloud bucket (e.g. Cloudinary or S3) instead of the server disk.

## Other free options compared

| Option | Good for this project? | Why |
|---|---|---|
| **Render** (chosen) | Yes | Runs the Express server as a normal Node app. Auto-deploy from GitHub. Blueprint file. |
| Vercel | Only the React site | Runs APIs as short serverless functions. The local disk is read-only and request bodies are limited to 4.5 MB, so image uploads need extra cloud storage and code changes. |
| Netlify | Only the React site | Same reason: static sites plus serverless functions. |
| Railway / Koyeb / Fly.io | Possible | Mostly trial credits or usage-based plans, not a clear free tier. |
| Render free Postgres | No | The app uses MySQL, and Render's free database expires after 30 days. |

## Common problems

| Problem | Fix |
|---|---|
| Logs show `Access denied` or `connect ETIMEDOUT` | Check DB_HOST / DB_USER / DB_PASS, DB_PORT=4000 and DB_SSL=true. In TiDB, check the cluster allows public connections. |
| `Unknown database 'msop'` | Run `CREATE DATABASE msop;` in the TiDB SQL Editor, then restart the service. |
| Build fails on `npm ci` | The `package-lock.json` files must be in the repo. Commit them. |
| Page loads but shows "Route not found" for the site | `SERVE_CLIENT` must be `true` and the build command must build `client`. |
| Render did not deploy after a push | Check the GitHub Actions tab: a failing test blocks the deploy. |
| Pickup times look wrong | `APP_TIMEZONE=Pacific/Auckland` must be set (it is in `render.yaml`). |
