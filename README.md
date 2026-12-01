# Al Akhtari General Store ERP

Static HTML/CSS/JavaScript ERP hosted on GitHub Pages, using Firebase Authentication, Cloud Firestore, and a Firebase Cloud Function.

## Publish the website on GitHub Pages

1. Upload the project contents to the existing GitHub repository (do not upload the ZIP itself).
2. Keep `index.html` at the repository root.
3. Open **Settings → Pages**.
4. Choose **Deploy from a branch**, select `main` and `/(root)`, then save.
5. Add the published hostname to Firebase Authentication → Settings → Authorized domains.

No build command is required for the static website.

## Firebase setup

1. Enable **Authentication → Email/Password** and use the existing Firestore database.
2. Confirm `js/firebase-config.js` contains the web configuration for your Firebase project.
3. Publish `firestore.rules` using Firebase CLI (`firebase deploy --only firestore:rules`) or paste the complete rules into Firestore Rules and publish.
4. Create the first user in Firebase Authentication. Then create `users/{UID}` with `username`, `name`, `initial`, `role: "admin"`, `active: true`, and `blockedUntil: null`.
5. Usernames map to `username@akhtari.local`; this address is only a login identifier and does not receive email.
6. Use the Admin Products page to assign SKUs to existing products that do not have one.

## Profit Cloud Function

The static GitHub Pages site does not run the function. Deploy it separately with Firebase CLI. Cloud Functions deployment requires the Firebase project's Blaze plan.

```sh
cd functions
npm install
cd ..
firebase deploy --only functions
```

Publish Firestore rules separately:

```sh
firebase deploy --only firestore:rules
```

## Project structure

```text
index.html
css/styles.css
js/app.js
js/firebase-config.js
firestore.rules
firebase.json
.firebaserc
functions/index.js
functions/package.json
README.md
CHANGELOG.md
```

## Notes

- Do not commit passwords, service-account keys, or admin credentials.
- Firebase web configuration is public; access is enforced by Authentication and Firestore rules.
- Live Firebase authentication, rules, transactions, and function deployment must be verified in the project owner's Firebase environment.
