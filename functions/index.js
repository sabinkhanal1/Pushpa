const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineString } = require('firebase-functions/params');
const { setGlobalOptions } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldPath } = require('firebase-admin/firestore');

initializeApp();
setGlobalOptions({ region: 'europe-west1', maxInstances: 3 });

const adminEmail = defineString('ADMIN_EMAIL', {
  description: 'Verified Google email allowed to use the Pushpa chat admin console'
});
const db = getFirestore();
const editableFields = new Set([
  'type', 'text', 'image', 'audio', 'seen', 'seenAt',
  'mode', 'outcome', 'duration'
]);

function requireAdmin(request) {
  const user = request.auth;
  if (!user || user.token.email_verified !== true ||
      String(user.token.email || '').toLowerCase() !== adminEmail.value().trim().toLowerCase()) {
    throw new HttpsError('permission-denied', 'This Google account is not allowed to use the admin console.');
  }
}

function toIso(value) {
  return value && typeof value.toDate === 'function' ? value.toDate().toISOString() : null;
}

exports.adminApi = onCall({ enforceAppCheck: false }, async (request) => {
  requireAdmin(request);
  const data = request.data || {};

  switch (data.action) {
    case 'listUsers': {
      const pageToken = typeof data.pageToken === 'string' ? data.pageToken : undefined;
      const result = await getAuth().listUsers(100, pageToken);
      return {
        users: result.users.map((user) => ({
          uid: user.uid,
          displayName: user.displayName || 'Unnamed account',
          email: user.email || '',
          photoURL: user.photoURL || '',
          providers: user.providerData.map((provider) => provider.providerId),
          createdAt: user.metadata.creationTime || null,
          lastSignInAt: user.metadata.lastSignInTime || null,
          disabled: user.disabled
        })),
        pageToken: result.pageToken || null
      };
    }

    case 'listMessages': {
      const pageSize = Math.min(Math.max(Number(data.pageSize) || 30, 1), 50);
      let query = db.collection('messages').orderBy('createdAt', 'desc').orderBy(FieldPath.documentId()).limit(pageSize);
      if (typeof data.cursor === 'string' && data.cursor) {
        const cursor = await db.collection('messages').doc(data.cursor).get();
        if (!cursor.exists) throw new HttpsError('not-found', 'The message page cursor no longer exists.');
        query = query.startAfter(cursor);
      }
      const snapshot = await query.get();
      return {
        messages: snapshot.docs.map((doc) => {
          const message = doc.data();
          const type = message.type || 'text';
          let preview = '';
          if (type === 'text') preview = String(message.text || '').slice(0, 180);
          else if (type === 'image') preview = 'Photo attachment';
          else if (type === 'audio') preview = 'Voice message';
          else if (type === 'call') preview = `${message.mode || 'voice'} call · ${message.outcome || 'unknown result'}`;
          else preview = 'Message record';
          return {
            id: doc.id,
            uid: message.uid || '',
            type,
            preview,
            createdAt: toIso(message.createdAt),
            seen: message.seen === true
          };
        }),
        nextCursor: snapshot.docs.length === pageSize ? snapshot.docs[snapshot.docs.length - 1].id : null
      };
    }

    case 'getMessage': {
      if (typeof data.id !== 'string' || !data.id || data.id.length > 200) {
        throw new HttpsError('invalid-argument', 'A message document ID is required.');
      }
      const doc = await db.collection('messages').doc(data.id).get();
      if (!doc.exists) throw new HttpsError('not-found', 'Message not found.');
      const message = doc.data();
      const editable = {};
      for (const field of editableFields) {
        if (field in message) editable[field] = field === 'seenAt' ? toIso(message[field]) : message[field];
      }
      return { id: doc.id, uid: message.uid || '', createdAt: toIso(message.createdAt), editable };
    }

    case 'updateMessage': {
      if (typeof data.id !== 'string' || !data.id || data.id.length > 200 ||
          !data.changes || typeof data.changes !== 'object' || Array.isArray(data.changes)) {
        throw new HttpsError('invalid-argument', 'A message ID and editable fields are required.');
      }
      const changes = {};
      for (const [field, value] of Object.entries(data.changes)) {
        if (!editableFields.has(field)) throw new HttpsError('invalid-argument', `Field “${field}” cannot be edited here.`);
        if (field === 'seen' && typeof value !== 'boolean') throw new HttpsError('invalid-argument', 'seen must be true or false.');
        if (field === 'text' && (typeof value !== 'string' || value.length > 1000)) throw new HttpsError('invalid-argument', 'Text must be a string of up to 1,000 characters.');
        if (['image', 'audio'].includes(field) && (typeof value !== 'string' || value.length > 1_100_000)) throw new HttpsError('invalid-argument', 'Attachment data must be a string under 1.1 MB.');
        if (field === 'type' && !['text', 'image', 'audio', 'call'].includes(value)) throw new HttpsError('invalid-argument', 'Unsupported message type.');
        if (field === 'duration' && (typeof value !== 'number' || value < 0 || value > 86400)) throw new HttpsError('invalid-argument', 'duration must be from 0 to 86,400 seconds.');
        if (field === 'mode' && !['voice', 'video'].includes(value)) throw new HttpsError('invalid-argument', 'mode must be voice or video.');
        if (field === 'outcome' && !['completed', 'declined', 'missed', 'no-answer'].includes(value)) throw new HttpsError('invalid-argument', 'Unsupported call outcome.');
        if (field === 'seenAt' && value !== null && typeof value !== 'string') throw new HttpsError('invalid-argument', 'seenAt must be an ISO date string or null.');
        changes[field] = field === 'seenAt' && value ? new Date(value) : value;
      }
      if (!Object.keys(changes).length) throw new HttpsError('invalid-argument', 'There are no changes to save.');
      await db.collection('messages').doc(data.id).update(changes);
      return { ok: true };
    }

    case 'deleteMessage': {
      if (typeof data.id !== 'string' || !data.id || data.id.length > 200) {
        throw new HttpsError('invalid-argument', 'A message document ID is required.');
      }
      await db.collection('messages').doc(data.id).delete();
      return { ok: true };
    }

    default:
      throw new HttpsError('invalid-argument', 'Unknown admin action.');
  }
});
