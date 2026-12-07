import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, collection, doc, getDoc, getDocs, query, orderBy, limit, startAfter,
  updateDoc, deleteDoc
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyBmmjZPadQnPPrzsZEHcFQH1oAGzQ8TmDs',
  authDomain: 'love-express-9dc2d.firebaseapp.com',
  projectId: 'love-express-9dc2d',
  storageBucket: 'love-express-9dc2d.firebasestorage.app',
  messagingSenderId: '301708979960',
  appId: '1:301708979960:web:c22891f700cda18dd4950d'
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const el = (id) => document.getElementById(id);
const state = { user: null, userCursor: null, messageCursor: null, users: [], messages: [], busy: false };
const editableFields = new Set(['type', 'text', 'image', 'audio', 'seen', 'mode', 'outcome', 'duration']);

function make(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}
function showNotice(message) {
  el('notice').textContent = message;
  el('notice').hidden = !message;
}
function explain(error) {
  if (error?.code === 'permission-denied') return 'Firestore rules have not granted this admin account access yet. Follow FREE_ADMIN_SETUP.md.';
  return error?.message || 'Something went wrong. Check the rules and try again.';
}
function dateText(value) {
  if (!value) return '—';
  const date = value.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

el('google-sign-in').addEventListener('click', async () => {
  el('sign-in-error').textContent = '';
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, provider); }
  catch (error) { el('sign-in-error').textContent = explain(error); }
});
el('sign-out').addEventListener('click', () => signOut(auth));
el('check-access').addEventListener('click', () => checkAccess());
el('copy-uid').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(state.user.uid);
    el('copy-uid').textContent = 'Copied';
  } catch { el('copy-uid').textContent = 'Select and copy the UID'; }
});
el('refresh').addEventListener('click', () => loadDashboard(true));
el('more-users').addEventListener('click', () => loadUsers(true));
el('more-messages').addEventListener('click', () => loadMessages(true));

onAuthStateChanged(auth, async (user) => {
  state.user = user;
  el('account-email').textContent = user?.email || '';
  el('sign-out').hidden = !user;
  el('sign-in-screen').hidden = !!user;
  el('setup-screen').hidden = true;
  el('dashboard').hidden = true;
  if (user) await checkAccess();
});

async function checkAccess() {
  const user = state.user;
  if (!user) return;
  el('setup-uid').textContent = user.uid;
  el('setup-email').textContent = user.email || 'Signed in with Google';
  el('setup-message').textContent = 'Checking the admin permission in Firestore…';
  el('setup-screen').hidden = false;
  el('dashboard').hidden = true;
  try {
    const role = await getDoc(doc(db, 'chatAdmins', user.uid));
    if (!role.exists()) {
      el('setup-message').textContent = 'This account is not an admin yet. Follow FREE_ADMIN_SETUP.md to add this UID in Firestore, then check again.';
      return;
    }
    el('setup-screen').hidden = true;
    el('dashboard').hidden = false;
    await loadDashboard(true);
  } catch (error) {
    el('setup-message').textContent = explain(error);
  }
}

async function loadDashboard(reset) {
  if (state.busy) return;
  state.busy = true;
  showNotice('');
  if (reset) {
    state.userCursor = null;
    state.messageCursor = null;
    state.users = [];
    state.messages = [];
  }
  el('refresh').disabled = true;
  try {
    await Promise.all([loadUsers(false), loadMessages(false)]);
  } catch (error) { showNotice(explain(error)); }
  finally {
    state.busy = false;
    el('refresh').disabled = false;
  }
}

async function loadUsers(append) {
  let q = query(collection(db, 'chatUsers'), orderBy('lastChatAccessAt', 'desc'), limit(30));
  if (append && state.userCursor) q = query(collection(db, 'chatUsers'), orderBy('lastChatAccessAt', 'desc'), startAfter(state.userCursor), limit(30));
  const result = await getDocs(q);
  const docs = result.docs;
  state.userCursor = docs.length === 30 ? docs[docs.length - 1] : null;
  const profiles = docs.map((item) => ({ uid: item.id, ...item.data() }));
  state.users = append ? [...state.users, ...profiles] : profiles;
  el('account-count').textContent = String(state.users.length);
  el('more-users').hidden = !state.userCursor;
  renderUsers();
}
function renderUsers() {
  const body = el('users-body');
  body.replaceChildren();
  if (!state.users.length) {
    const row = make('tr'); const cell = make('td', 'empty', 'No chat profiles yet. Accounts appear after they next open the chat.'); cell.colSpan = 5; row.append(cell); body.append(row); return;
  }
  for (const user of state.users) {
    const row = make('tr');
    const personCell = make('td'); const person = make('div', 'person');
    const avatar = make('img', 'avatar'); avatar.alt = ''; avatar.src = user.photoURL || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"%3E%3Ccircle cx="16" cy="16" r="16" fill="%2334353b"/%3E%3C/svg%3E';
    const details = make('div');
    details.append(make('div', 'person-name', user.displayName || 'Unnamed account'), make('div', 'person-email', user.email || 'No email address'));
    person.append(avatar, details); personCell.append(person);
    const providers = make('td', '', (user.providers || []).join(', ') || 'Unknown');
    const last = make('td', '', dateText(user.authLastSignInAt));
    const created = make('td', '', dateText(user.createdAt));
    const status = make('td'); status.append(make('span', 'badge', 'Chat account'));
    row.append(personCell, providers, last, created, status); body.append(row);
  }
}

async function loadMessages(append) {
  let q = query(collection(db, 'messages'), orderBy('createdAt', 'desc'), limit(30));
  if (append && state.messageCursor) q = query(collection(db, 'messages'), orderBy('createdAt', 'desc'), startAfter(state.messageCursor), limit(30));
  const result = await getDocs(q);
  const docs = result.docs;
  state.messageCursor = docs.length === 30 ? docs[docs.length - 1] : null;
  const messages = docs.map((item) => {
    const message = item.data();
    const type = message.type || 'text';
    let preview = '';
    if (type === 'text') preview = String(message.text || '').slice(0, 180);
    else if (type === 'image') preview = 'Photo attachment';
    else if (type === 'audio') preview = 'Voice message';
    else if (type === 'call') preview = (message.mode || 'voice') + ' call · ' + (message.outcome || 'unknown result');
    else preview = 'Message record';
    return { id: item.id, uid: message.uid || '', type, preview, createdAt: message.createdAt, seen: message.seen === true };
  });
  state.messages = append ? [...state.messages, ...messages] : messages;
  el('message-count').textContent = String(state.messages.length);
  el('more-messages').hidden = !state.messageCursor;
  renderMessages();
}
function renderMessages() {
  const list = el('messages-list');
  list.replaceChildren();
  if (!state.messages.length) { list.append(make('div', 'empty', 'No chat messages found.')); return; }
  const usersById = new Map(state.users.map((user) => [user.uid, user]));
  for (const message of state.messages) {
    const sender = usersById.get(message.uid);
    const name = sender?.displayName || (message.uid ? 'User ' + message.uid.slice(0, 7) : 'Unknown sender');
    const row = make('article', 'message-row');
    const avatar = make('div', 'message-avatar', name.slice(0, 1).toUpperCase());
    const content = make('div', 'message-content');
    const top = make('div', 'message-top');
    top.append(make('span', 'sender', name), make('span', 'message-kind', message.type), make('span', 'message-time', dateText(message.createdAt)));
    content.append(top, make('div', 'message-preview', message.preview || '(empty message)'));
    const actions = make('div', 'message-actions');
    const edit = make('button', 'icon-button', '✎'); edit.type = 'button'; edit.title = 'Edit message'; edit.setAttribute('aria-label', 'Edit message');
    edit.addEventListener('click', () => openEditor(message.id));
    const remove = make('button', 'icon-button delete', '⌫'); remove.type = 'button'; remove.title = 'Delete message'; remove.setAttribute('aria-label', 'Delete message');
    remove.addEventListener('click', () => removeMessage(message.id));
    actions.append(edit, remove); row.append(avatar, content, actions); list.append(row);
  }
}

async function openEditor(id) {
  el('edit-error').textContent = '';
  el('save-message').disabled = true;
  try {
    const snapshot = await getDoc(doc(db, 'messages', id));
    if (!snapshot.exists()) throw new Error('Message no longer exists.');
    const source = snapshot.data();
    const editable = {};
    for (const field of editableFields) if (field in source) editable[field] = source[field];
    el('dialog-id').textContent = id;
    el('message-json').value = JSON.stringify(editable, null, 2);
    el('edit-dialog').showModal();
    el('save-message').dataset.id = id;
  } catch (error) { showNotice(explain(error)); }
  finally { el('save-message').disabled = false; }
}
el('save-message').addEventListener('click', async () => {
  const button = el('save-message');
  el('edit-error').textContent = '';
  let changes;
  try { changes = JSON.parse(el('message-json').value); }
  catch { el('edit-error').textContent = 'The editor needs valid JSON.'; return; }
  if (!changes || Array.isArray(changes) || typeof changes !== 'object') { el('edit-error').textContent = 'Enter a JSON object of editable fields.'; return; }
  const patch = {};
  for (const [field, value] of Object.entries(changes)) {
    if (!editableFields.has(field)) { el('edit-error').textContent = 'Field "' + field + '" is locked or unsupported.'; return; }
    patch[field] = value;
  }
  if (!Object.keys(patch).length) { el('edit-error').textContent = 'There are no changes to save.'; return; }
  button.disabled = true;
  try {
    await updateDoc(doc(db, 'messages', button.dataset.id), patch);
    el('edit-dialog').close();
    await loadMessages(false);
    showNotice('Message saved to Firestore.');
  } catch (error) { el('edit-error').textContent = explain(error); }
  finally { button.disabled = false; }
});
async function removeMessage(id) {
  if (!window.confirm('Delete this message from Firestore? This cannot be undone.')) return;
  try {
    await deleteDoc(doc(db, 'messages', id));
    await loadMessages(false);
    showNotice('Message deleted from Firestore.');
  } catch (error) { showNotice(explain(error)); }
}
