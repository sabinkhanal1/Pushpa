# Journal and A Thousand Stars
The chat and celebration are static website features. The three new private data
collections require the matching Firestore rules to be published in the
existing Firebase project (love-express-9dc2d). No billing change is required.

1. In Firebase Console, confirm that you are in the existing project and inspect
   Firestore Database → Rules. Compare the live rules with the repository;
   retain any approved rules that were added only in the console.
2. Publish the three additive matches from `firestore.rules`: `chatPresence`
   `proposalEvents` and `proposalSettings`, including the `presenceRole()` helper. Do not remove
   any other live rule. If the full repository file exactly matches the live
   rules apart from these additions, publish the full file instead.
3. Refresh the existing chat and main site in both accounts. With both chat
   tabs visible, online presence should appear and expire within 90 seconds
   after a tab stops sending activity. The menu includes Hide my online status.
4. Sign in with the expected account, click the proposal buttons and check
   the admin's Proposal activity tab. In the same tab, save the two BS birth dates in Private birth-star settings; they will be fetched only after approved sign-in. Counts for Pushpa are server
   aggregations, and dodges are listed separately from actual button taps.

The existing No button still has a playful, bounded dodge and resizing
behavior; No remains selectable and every genuine tap is recorded once.
No pre-deployment history can be recovered. The celebration is an artistic
birth-date-inspired constellation, not an actual astronomical birth chart.
