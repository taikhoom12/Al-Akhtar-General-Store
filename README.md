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

## Dashboard renovation — layout preview

The dashboard currently shows sales summaries and top-selling products. The new profit calculation, Excel export and interactive chart are shown as layout placeholders in this preview. Their functionality will be implemented after the layout is approved.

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
