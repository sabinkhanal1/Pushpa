# Free Firebase chat admin setup

This version keeps the admin website on GitHub Pages and accesses Firestore with the Firebase web SDK. It requires no Cloud Functions and no Blaze billing upgrade. Firestore Security Rules check the verified admin email on every database operation.

## What the free dashboard can show

- Chat profile documents written after an allowed user opens the updated chat page. Existing users are recorded the next time they open the chat.
- Their Google email, Firebase display name, verification status, profile photo, provider IDs, account creation time, last Firebase sign-in time, latest chat access, and recent messages.
- Successful chat session history from the time the updated chat page is deployed.
- Playable voice messages and image previews in the message list.
- Edit and delete message documents directly in Firestore.

The browser Firebase SDK cannot list every Firebase Authentication account or failed Google sign-in attempts; full Auth user listing and auth event logs require the Admin SDK or Firebase/Google Cloud audit tooling. This dashboard lists accounts that successfully entered the chat and records a session when the chat opens. It does not collect passwords, cookies, IP addresses, or device history.

## Publish the merged rules

In Firebase Console, open **Firestore Database → Rules**. Replace the rules editor with the complete contents of the repository's `firestore.rules` file, then click **Publish**. This file preserves the rules you supplied and adds:

- An admin check limited to the verified `sabinkhanal809@gmail.com` account.
- Private `chatUsers` profile access; each chat user can write only their own profile.
- Admin-readable `chatLoginEvents`; a user can append only their own successful chat entry, and events cannot be edited or deleted by chat users.
- Admin-only message edit and delete permissions.

The second allowlisted account retains the same chat access but cannot edit or delete messages through the admin page. Do not enable public read/write rules.

## Open the dashboard

After GitHub Pages publishes the updated `main` branch, visit `https://forpushpagiftfromlover.khanalsabin1.com.np/admin/` and sign in with `sabinkhanal809@gmail.com`. It should load the dashboard after the rules are published. Profiles appear after each allowed person next opens the updated chat page.

If chat stops working after publishing, return to Firestore → Rules and restore the rules you copied before replacing them.
