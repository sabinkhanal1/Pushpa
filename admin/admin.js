import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js';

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
const adminApi = httpsCallable(getFunctions(app, 'europe-west1'), 'adminApi');
const el = (id) => document.getElementById(id);
const state = { userPageToken: null, messageCursor: null, users: [], messages: [], busy: false };

function make(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}
function showNotice(message) {
  const box = el('notice');
  box.textContent = message;
  box.hidden = !message;
}
function readableError(error) {
  if (error?.code === 'functions/permission-denied') return 'This Google account is not the admin email configured for this Firebase project.';
  if (error?.code === 'functions/not-found') return 'The admin API is not deployed yet. Follow the setup steps in ADMIN_SETUP.md.';
  return error?.message || 'Something went wrong. Please try again.';
}
function formatDate(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
async function call(action, params = {}) {
  const result = await adminApi({ action, ...params });
  return result.data;
}

el('google-sign-in').addEventListener('click', async () => {
  el('sign-in-error').textContent = '';
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, provider); }
  catch (error) { el('sign-in-error').textContent = readableError(error); }
});
el('sign-out').addEventListener('click', () => signOut(auth));
el('refresh').addEventListener('click', () => loadDashboard(true));
el('more-users').addEventListener('click', () => loadUsers(true));
el('more-messages').addEventListener('click', () => loadMessages(true));

onAuthStateChanged(auth, async (user) => {
  el('account-email').textContent = user?.email || '';
  el('sign-out').hidden = !user;
  el('sign-in-screen').hidden = !!user;
  el('dashboard').hidden = !user;
  if (!user) {
    state.userPageToken = null; state.messageCursor = null; state.users = []; state.messages = [];
    return;
  }
  await loadDashboard(true);
});

async function loadDashboard(reset) {
  if (state.busy) return;
  state.busy = true;
  showNotice('');
  if (reset) {
    state.userPageToken = null;
    state.messageCursor = null;
    state.users = [];
    state.messages = [];
  }
  el('refresh').disabled = true;
  try {
    await Promise.all([loadUsers(false), loadMessages(false)]);
  } catch (error) {
    showNotice(readableError(error));
  } finally {
    state.busy = false;
    el('refresh').disabled = false;
  }
}

async function loadUsers(append) {
  const pageToken = append ? state.userPageToken : null;
  const result = await call('listUsers', { pageToken });
  state.users = append ? [...state.users, ...result.users] : result.users;
  state.userPageToken = result.pageToken;
  el('account-count').textContent = String(state.users.length);
  el('more-users').hidden = !state.userPageToken;
  renderUsers();
}
function renderUsers() {
  const body = el('users-body');
  body.replaceChildren();
  if (!state.users.length) {
    const row = make('tr'); const cell = make('td', 'empty', 'No accounts found.'); cell.colSpan = 4; row.append(cell); body.append(row); return;
  }
  for (const user of state.users) {
    const row = make('tr');
    const personCell = make('td'); const person = make('div', 'person');
    const avatar = make('img', 'avatar'); avatar.alt = ''; avatar.src = user.photoURL || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"%3E%3Ccircle cx="16" cy="16" r="16" fill="%2334353b"/%3E%3C/svg%3E';
    const details = make('div'); details.append(make('div', 'person-name', user.displayName), make('div', 'person-email', user.email || 'No email address'));
    person.append(avatar, details); personCell.append(person);
    const providerCell = make('td', '', (user.providers || []).map((p) => p.replace('.com', '')).join(', ') || 'Unknown');
    const timeCell = make('td', '', formatDate(user.lastSignInAt));
    const createdCell = make('td', '', formatDate(user.createdAt));
    const status = make('td'); status.append(make('span', `badge${user.disabled ? ' disabled' : ''}`, user.disabled ? 'Disabled' : 'Active'));
    row.append(personCell, providerCell, timeCell, createdCell, status); body.append(row);
  }
}

async function loadMessages(append) {
  const cursor = append ? state.messageCursor : null;
  const result = await call('listMessages', { cursor, pageSize: 30 });
  state.messages = append ? [...state.messages, ...result.messages] : result.messages;
  state.messageCursor = result.nextCursor;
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
    const name = sender?.displayName || (message.uid ? `User ${message.uid.slice(0, 7)}` : 'Unknown sender');
    const row = make('article', 'message-row');
    row.dataset.id = message.id;
    const avatar = make('div', 'message-avatar', name.slice(0, 1).toUpperCase());
    const content = make('div', 'message-content');
    const top = make('div', 'message-top'); top.append(make('span', 'sender', name), make('span', 'message-kind', message.type), make('span', 'message-time', formatDate(message.createdAt)));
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
    const result = await call('getMessage', { id });
    el('dialog-id').textContent = result.id;
    el('message-json').value = JSON.stringify(result.editable, null, 2);
    el('edit-dialog').showModal();
    el('save-message').dataset.id = id;
  } catch (error) { showNotice(readableError(error)); }
  finally { el('save-message').disabled = false; }
}
el('save-message').addEventListener('click', async () => {
  const button = el('save-message');
  el('edit-error').textContent = '';
  let changes;
  try { changes = JSON.parse(el('message-json').value); }
  catch { el('edit-error').textContent = 'The editor needs valid JSON.'; return; }
  if (!changes || Array.isArray(changes) || typeof changes !== 'object') { el('edit-error').textContent = 'Enter a JSON object of editable fields.'; return; }
  button.disabled = true;
  try {
    await call('updateMessage', { id: button.dataset.id, changes });
    el('edit-dialog').close();
    await loadMessages(false);
    showNotice('Message saved to Firestore.');
  } catch (error) { el('edit-error').textContent = readableError(error); }
  finally { button.disabled = false; }
});
async function removeMessage(id) {
  if (!window.confirm('Delete this message from Firestore? This cannot be undone.')) return;
  try {
    await call('deleteMessage', { id });
    await loadMessages(false);
    showNotice('Message deleted from Firestore.');
  } catch (error) { showNotice(readableError(error)); }
}
