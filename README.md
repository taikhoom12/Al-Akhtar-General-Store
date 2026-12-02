# Al Akhtar General Store ERP

Static HTML, CSS and JavaScript sales and product-management website using Firebase Authentication and Cloud Firestore. It works on GitHub Pages and is compatible with Cloudflare Pages. This build does **not** use Cloud Functions or require a billing upgrade.

## Before uploading

1. Extract this ZIP.
2. Upload the **contents** of the extracted project folder to the root of your existing GitHub repository. Keep `index.html` at the repository root and preserve the existing folders and filenames.
3. Do not upload the ZIP itself.
4. Commit the changes and wait for GitHub Pages to publish.

## Firebase setup (one-time)

1. Open Firebase Console and select project `al-akhtari-general-store`.
2. Go to **Authentication → Sign-in method** and enable **Email/Password**.
3. Open **Firestore Database** and use your existing database. Do not delete or recreate it.
4. Check `js/firebase-config.js` and confirm it contains your existing Firebase web-app configuration.
5. Open **Firestore Database → Rules**. Replace the rules with the complete contents of this project's `firestore.rules`, then click **Publish**. This is required for user roles, disabled-user access, per-user order counters, products and product costs.
6. Open **Authentication → Settings → Authorized domains**. Make sure your GitHub Pages hostname is listed, e.g. `taikhoom12.github.io` (hostname only; no `https://` and no repository path). Keep the Firebase domains already listed.

## First admin account (only if you have not already created one)

1. In **Authentication → Users → Add user**, create the owner's login using an email like `owner@akhtari.local` and a password of at least 6 characters. Copy the UID.
2. In **Firestore → Data**, create or open collection `users` and create a document whose document ID is that UID.
3. Add these fields with the indicated types:
   - `username`: string, e.g. `owner`
   - `name`: string, owner's full name
   - `initial`: string, e.g. `O`
   - `role`: string, `admin`
   - `active`: boolean, `true`
   - `blockedUntil`: null
4. Open the published website and log in using username `owner` and the password you set. Usernames are converted to `username@akhtari.local`; that internal address does not receive email.

If your existing admin account already works, do **not** create another one or change its UID/profile.

## Create staff accounts inside the website

1. Log in as Admin and open **User Management**.
2. Enter a username, full name, initial, temporary password (6+ characters) and role.
3. Click **Create user**. The account is created through Firebase's web SDK in a separate Auth instance, so your admin session remains signed in.
4. Give the staff member their username and temporary password securely.

### Removing staff access

Use **Remove access** in User Management. This deletes the user profile from the website; Firestore rules then deny access because the profile no longer exists. Their sales history is preserved.

This no-backend approach does **not** delete the user's Firebase Authentication account itself. If you need to permanently delete that Auth record, open **Firebase Console → Authentication → Users** and delete it there. No Cloud Function or billing upgrade is used by this website build.

## Product SKUs

New products and imported products receive permanent `AGS-000001` style SKUs automatically. For an existing product with no SKU, use the **↻** button in that product's SKU column. It generates a SKU for that product only; existing SKUs are not changed.

Product import supports CSV and Excel (`.xlsx`) with preview and duplicate checks. Existing products are not overwritten.

## Dashboard and reports

Reviewer and Admin dashboard includes sales/profit summaries, a selectable interactive chart (Sales, Profit, Quantity), day details and an Excel export. Profit is calculated as `(unit price − current product cost) × quantity`; charges and tax are excluded. Current product cost is used for historical orders. Lines with missing cost are flagged and their profit is not treated as zero cost.

### Excel report (Sales & Performance Report)

The export is a blue-themed business report with these sheets:

- **Summary** – report cover (store, period, generated date), eight KPI tiles (total sales, orders, units, distinct products, known cost, known profit, profit margin, average order value), sales by payment method, top 5 products, a short performance overview and the known-profit explanation with a missing-cost warning when relevant.
- **Items** – product performance table (sorted by sales, filterable/sortable) with three bar charts: best sellers by units, top products by sales and top products by known profit.
- **Orders** – transaction table with a compact summary and a chart: sales by day (periods of 7–45 days), by month (longer periods) or by payment method (short periods).
- A hidden **ChartData** sheet holds the numbers the charts read. It does not need to be opened.

The figures come from the same dashboard calculations as before; only layout, formatting and charts changed. The report is built in the browser by `js/excel-report.js`, which loads the ExcelJS and JSZip libraries from the jsDelivr CDN when you click **Export to Excel** (the same kind of CDN dependency the site already had for importing products).

**How to test:** log in as Reviewer or Admin → Dashboard → Export to Excel. Try *Today*, *This month* and a custom range. Check that Summary "Total sales" equals the Total column total on the Orders sheet, and that Items totals match the Items table. A period with no orders still produces a valid report.

## Project files

```text
index.html
css/styles.css
js/app.js
js/excel-report.js
js/firebase-config.js
firestore.rules
firebase.json
.firebaserc
README.md
```

## Notes

- This ZIP preserves the current project file paths and does not add `.gitignore`, Cloud Functions or extra deployment files.
- Firebase web configuration is public by design. Never add passwords, service-account keys or admin credentials to the repository.
- The code can be syntax-checked locally, but live Authentication/Firestore behavior must be verified in your Firebase project after publishing the rules and uploading the site.
- For Cloudflare Pages later, connect the same GitHub repository and use the project root as the build output directory; no build command is required.

## Changes in this renovation

- Changed the website title and header to **Al Akhtar General Store** and added a small storefront logo.
- Rearranged navigation to Dashboard, New Sales Order, Sales Records, Products, and User Management (roles still control visibility).
- Added smoother in-app transitions and toast feedback; removed JavaScript alert popups. Confirmations use an in-page dialog.
- Added staff account creation inside User Management using Firebase's web SDK and a separate Auth instance.
- Added website-side user removal by deleting the Firestore profile; Firebase Authentication account deletion remains a Console action without a backend.
- Removed the bulk “Assign SKUs to existing products” control. Missing SKUs can be generated individually using the reload-style button in the SKU column.
- Preserved per-user sales order numbering, product import, dashboard profit calculations and the interactive chart.
- Redesigned the Excel export as a professional blue-themed report with a Summary cover and KPIs, Items and Orders tables with filters and native Excel charts (new file `js/excel-report.js`; `dashboardExport` in `js/app.js` now calls it).
