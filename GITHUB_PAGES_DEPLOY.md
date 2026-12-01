# Publish the ERP on GitHub Pages (simple steps)

## 1. Upload the files

1. Download and extract the ERP ZIP.
2. Create a GitHub repository.
3. For GitHub Free, set the repository to **Public** to use GitHub Pages.
4. Open the repository → **Add file → Upload files**.
5. Upload everything inside this folder (not the enclosing folder).
6. Click **Commit changes**.
7. Confirm `index.html` appears on the repository's main page.

## 2. Turn on GitHub Pages

1. Open the repository → **Settings**.
2. Select **Pages** from the left menu.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Branch: **main**.
5. Folder: **/(root)**.
6. Click **Save**.
7. Wait a few minutes, then open the URL GitHub shows, usually:
   `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`

## 3. Authorize the website in Firebase

1. Open Firebase Console → **Authentication → Settings**.
2. Under **Authorized domains**, click **Add domain**.
3. Add the hostname only, e.g. `YOUR-USERNAME.github.io`.
4. Save and try logging in to the published website.

## 4. Firebase features are separate

GitHub Pages publishes only the website files. Firebase still provides login and database.

Before using the ERP:
- Publish `firestore.rules`.
- Create the first Admin user and matching `users/{UID}` profile in Firestore.
- Deploy the profit Cloud Function with Firebase CLI (`firebase deploy --only functions`). Cloud Functions may require the Firebase Blaze billing plan.

## 5. Update the website later

When you edit a file on GitHub:
1. Upload/edit it in the repository.
2. Commit the change.
3. GitHub Pages automatically publishes the update.

## Note about public repositories

GitHub Pages on GitHub Free is generally available for public repositories. Anyone can view the website source in a public repository. The Firebase web config is public by design, but never upload passwords, private keys, service-account files, or admin login details. Firestore access must be controlled by Authentication and the security rules.
