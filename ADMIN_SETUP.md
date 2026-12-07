# Free Firebase chat admin setup

This version keeps the admin site on GitHub Pages and uses the Firebase web SDK directly. It does not use Cloud Functions and does not require upgrading the Firebase project to Blaze. The browser only gets admin data after Firestore Security Rules confirm the signed-in UID is in the protected `chatAdmins` collection. Do not enable public read/write rules.

## Important limits

- The browser Firebase SDK cannot list every Firebase Authentication account. The dashboard lists chat profiles saved in Firestore after an account successfully opens the chat. Existing accounts appear the next time they open the updated chat page.
- It shows Google email, display name, provider IDs, account creation time, last Firebase sign-in time, and recent chat records.
- It does not collect IP addresses, device history, or historical sign-in events.
- Editing and deleting messages writes directly to Firestore. Deleted messages cannot be restored from this page.
- Do not replace the current Firestore rules with a permissive rule. Merge the additions below into the existing rules, then test the chat still works.

## Add the rules in Firebase Console

1. Open Firebase Console → Firestore Database → Rules.
2. Keep the existing rules. Inside the existing `match /databases/{database}/documents {` block, add the helper and collection matches below before that block's closing brace. Existing chat rules remain in place; matching allow statements combine as OR, so check that there is no separate broad rule that grants everyone access.
3. Publish the rules.

```text
function isChatAdmin() {
  return request.auth != null
    && exists(/databases/$(database)/documents/chatAdmins/$(request.auth.uid));
}

match /chatAdmins/{uid} {
  allow get: if request.auth != null && request.auth.uid == uid;
  allow list, create, update, delete: if false;
}

match /chatUsers/{uid} {
  allow get: if isChatAdmin() || (request.auth != null && request.auth.uid == uid);
  allow list: if isChatAdmin();
  allow create, update: if request.auth != null
    && request.auth.uid == uid
    && request.resource.data.uid == uid
    && request.resource.data.email == request.auth.token.email
    && request.resource.data.keys().hasOnly([
      'uid', 'email', 'displayName', 'photoURL', 'providers',
      'createdAt', 'authLastSignInAt', 'lastChatAccessAt'
    ]);
  allow delete: if isChatAdmin();
}

match /messages/{messageId} {
  allow read, update, delete: if isChatAdmin();
}
```

The `chatAdmins` write rule prevents browser users from granting themselves admin access. The project owner adds or removes admin documents using the Firebase Console. Firestore rules protect direct client requests; the Admin SDK would bypass these rules, which is why this design does not use it.

## Add your admin account

1. Open `https://<your-site-domain>/admin/` and choose the Google account you want to use.
2. The page shows that account's UID. Copy it.
3. In Firebase Console → Firestore Database → Data, create a collection named `chatAdmins`. Make a document whose ID is the copied UID. It can contain a field `enabled` (boolean) set to `true`; the rules use document existence as the access grant.
4. Return to the admin page and choose **Check access again**.

To revoke access, delete that user's document from `chatAdmins`.

## How chat profiles are created

After the updated chat page successfully reads the private chat, it writes the signed-in user's own profile to `chatUsers/{uid}`. The user can write only their own record and cannot add or change admin documents. Profiles include the account email, display name, photo URL, provider IDs, Firebase account creation/last sign-in timestamps, and last chat access time.
