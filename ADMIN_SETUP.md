# Pushpa chat admin console setup

The admin page lives at `/admin/` in this static site. It uses the same Firebase project as the chat (`love-express-9dc2d`) and a Firebase callable function for account listing and message changes. It does not read or write Firestore directly from the browser.

## Deploy the protected backend

1. Install the Firebase CLI and sign in with an account that can deploy to `love-express-9dc2d`.
2. From the repository root, run `firebase use love-express-9dc2d`.
3. Run `npm --prefix functions install`.
4. Run `firebase deploy --only functions`.
5. When prompted for `ADMIN_EMAIL`, enter the exact Google email you want to use as the console administrator. It must be verified in Firebase Authentication. The function checks this email and verified status on every request.

6. In Firebase Authentication → Settings → Authorized domains, make sure the GitHub Pages domain and any custom domain used for the site are listed.
7. Push the `admin/` files to the static site's publishing branch. Open `https://<your-site-domain>/admin/` and sign in with the configured Google account.

This function package uses its own Firebase codebase name (`pushpa-chat-admin`) so deploying it does not claim or remove functions managed by another repository. Firebase codebases keep separately managed function packages isolated ([Firebase codebase documentation](https://firebase.google.com/docs/functions/organize-functions)).

Cloud Functions deployment may require the Firebase project to use the Blaze billing plan. The admin screen can be publicly reachable; sensitive operations are enforced inside the function and require the verified configured admin identity. Do not put a service-account key in this repository or in browser code.

## What the console shows and can change

- Firebase Authentication accounts, their email, display name, provider, account status, account creation time, and Firebase's most recent sign-in time.
- Recent documents in the chat's `messages` collection, with pagination.
- Edit supported message fields or delete a message. The sender UID and original creation timestamp are kept read-only. Deleted records cannot be restored from this page.

Firebase Authentication records the most recent sign-in time, not a full IP address, device, or historical login log. Those details are not collected by this console.
