# Al-Akhtari General Store ERP

Static HTML, CSS and JavaScript sales and product-management website hosted on GitHub Pages, using Firebase Authentication and Cloud Firestore.

## GitHub Pages setup

1. Upload the project files to the root of your GitHub repository.
2. For GitHub Free, make the repository public to use GitHub Pages.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select branch **main** and folder **/(root)**, then click **Save**.
6. Wait for GitHub Pages to publish. The URL will look like `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.

The `index.html` file is at the repository root. No build command is required.

## Firebase setup

1. In Firebase Console, enable **Authentication → Email/Password**.
2. Create or use the existing Firestore database.
3. Confirm the values in `js/firebase-config.js` belong to your Firebase project. Firebase web configuration is public; security is enforced by Authentication and Firestore rules.
4. Publish `firestore.rules` using Firebase CLI (`firebase deploy --only firestore:rules`) or paste the file into Firestore Rules and publish.
5. Add your GitHub Pages hostname under **Authentication → Settings → Authorized domains**. Add only the hostname, e.g. `YOUR-USERNAME.github.io` (no protocol or repository path).
6. Create the first user in Authentication. Then create a `users/{UID}` document with `username`, `name`, `initial`, `role: "admin"`, `active: true`, and `blockedUntil: null`.
7. Log in with the username and password. Usernames are mapped to `username@akhtari.local` and do not receive email.
8. In Products, use **Assign SKUs to existing products** to add permanent SKUs to existing catalogue records. This does not change existing product IDs or product data.

## Dashboard

The dashboard calculates profit for Reviewer and Admin using `(unit price − current product cost) × quantity`. Charges and tax are excluded from profit. It includes today's, monthly and yearly sales/profit summaries; an interactive 14-day chart with Sales, Profit and Quantity toggles; and an Excel export with Summary, Items and Orders sheets.

Profit uses the current product cost, so editing a cost changes historical profit. Lines with missing costs are flagged; the displayed profit is partial for those orders. The Excel report includes known cost/profit and missing-cost counts. The dashboard reads the `orders` and `productCosts` collections, so the signed-in user must have Reviewer or Admin permissions in Firestore rules.

The chart supports selecting a day, shows that day's sales, known profit, quantity and missing-cost warnings, and triggers a short vibration on compatible devices (Android Chrome).

## Project files

```text
index.html
css/styles.css
js/app.js
js/firebase-config.js
firestore.rules
firebase.json
.firebaserc
README.md
```

## Important

- Do not commit passwords, service-account keys or admin credentials.
- The Firebase web config is not a secret. Configure Authentication and publish the provided Firestore rules before using the live app.
- This preview has not been tested against your live Firebase project.
