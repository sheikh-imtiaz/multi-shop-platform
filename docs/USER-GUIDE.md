# User guide

Short guide for platform admins and shop owners.

## For shop owners

### 1. Open your shop
1. Sign up and choose **Sell - open my shop**. Click the link in the email to verify your account.
2. Log in. Fill in your shop name, web address, phone, opening hours and logo.
3. Wait for the admin to approve your shop. You get an email when it is live.

### 2. Settings
**My shop > Order settings**
- **Store pickup** is on by default.
- Turn on **Delivery** if you deliver. Set the fee and the suburbs you deliver to, separated by commas (e.g. `Ponsonby, Grey Lynn`). Leave the suburbs empty to deliver anywhere.
- **Minimum order**: buyers cannot check out below this amount.
- **Close shop for now**: stops new orders, for example on a holiday.

Pickup times are made from your opening hours, every 30 minutes, for the next 3 days. The first time is at least 30 minutes from now.

### 3. Add products
There are three ways:
- **Products > Add product**: one at a time, with up to 5 photos.
- **Shared catalogue**: tick common products, then **Add selected to my shop**. Enter your price and stock for each.
- **Bulk upload**: download the template, fill it in Excel, upload it, check the preview, then **Import**. Rows with errors are not imported. Download the error report, fix the rows and upload again.

To change many prices or stock levels at once: **Bulk upload > Update price and stock only**. Use **Export current products** to get the file with product IDs.

**Low stock**: each product has a "low stock warning at" level. Low products show a **Low** tag and appear on your dashboard.

### 4. Handle orders
- New orders make a short sound and show a red number next to **Orders**. Keep the Orders page open during opening hours.
- Open an order and use the buttons in this order: **Accept**, then **Mark as packed**, then **Ready for pickup** or **Out for delivery**, then **Completed**.
- The buyer gets an email at each step.
- **Change items**: lower a quantity, or click **Out of stock** to remove an item. The total updates, stock is returned and the buyer is told.
- **Reject** (new orders) or **Cancel** (later): you must give a reason. Stock is returned.
- **Mark as paid** when the buyer pays at pickup or on delivery.
- **Print slip**: packing slip and receipt.

### 5. Staff
**Staff > Add staff** creates a login for an employee. Staff can handle orders, products, categories and bulk upload. They cannot change shop settings, staff or reports.

### 6. Reports
**Dashboard**: today's orders, waiting orders, sales, low stock.
**Reports**: sales by day, week or month, and top products. Export both as CSV for Excel.

## For buyers
- Open a shop, add products to the cart and check out. You do not need an account.
- Track an order at **Track order** with your order number and email.
- With an account you can save addresses, see your orders, cancel an order before the shop accepts it, and **Order again**.
- Turn order emails off in **Profile** if you do not want them.

## For the platform admin

| Task | Where |
|---|---|
| Approve, reject or suspend shops | Shops |
| See all orders (read only) | Orders |
| Users: create, edit, deactivate | Users |
| Global categories used by the catalogue | Categories |
| Shared catalogue, single or bulk upload | Shared catalogue, Bulk upload |
| Units (kg, each, pack ...) | Units |
| Orders and sales per shop | Reports |
| About, Terms, Privacy pages | Pages |
| Platform name, contact email, email templates | Settings |
| Who changed what, and when | Activity log |

**Email templates**: you can change the subject and text. Words in `{{double braces}}` are filled in for each order, for example `{{orderNumber}}` and `{{statusLabel}}`. **Reset to default** brings back the original text.

**Activity log**: every change made by a logged-in user is recorded (who, what, which record, IP address). Page views are not recorded, and passwords are never stored in the log.
