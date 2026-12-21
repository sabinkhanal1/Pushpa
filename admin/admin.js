import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, collection, doc, getDoc, getDocs, query, orderBy, limit, startAfter,
  updateDoc, deleteDoc, where, getCountFromServer, setDoc, serverTimestamp, getDocsFromServer, writeBatch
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
const ADMIN_EMAIL = 'sabinkhanal809@gmail.com';
const state = { user: null, userCursor: null, messageCursor: null, users: [], logins: [], messages: [], calls: [], liveCalls: [], games: [], locations: [], busy: false };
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
  if (error?.code === 'permission-denied') return 'Firestore rules have not granted access to this data. Check the published rules.';
  if (error?.code === 'auth/popup-blocked') return 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then try again.';
  if (error?.code === 'auth/popup-closed-by-user') return 'The Google sign-in window closed before login finished. Try again and complete the sign-in.';
  if (error?.code === 'auth/unauthorized-domain') return 'This website domain is not allowed in Firebase Authentication. Add it under Authentication → Settings → Authorized domains.';
  return error?.message || 'Google sign-in failed. Please try again.';
}
function dateText(value) {
  if (!value) return '—';
  const date = value.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
function profileFor(uid) { return state.users.find((item) => item.uid === uid); }
function personName(uid, fallback) {
  const profile = profileFor(uid);
  return profile?.displayName || fallback || (uid ? 'User ' + uid.slice(0, 7) : 'Unknown');
}
function callResult(value) {
  return ({ completed: 'Answered', missed: 'Missed', declined: 'Declined' })[value] || value || 'Unknown';
}
function gameStatus(value) {
  return ({ invited: 'Invitation sent', playing: 'In progress', finished: 'Finished', completed: 'Finished', cancelled: 'Cancelled', declined: 'Declined' })[value] || value || 'Unknown';
}

el('google-sign-in').addEventListener('click', async () => {
  const button = el('google-sign-in');
  el('sign-in-error').textContent = '';
  button.disabled = true;
  button.textContent = 'Opening Google sign-in…';
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, provider); }
  catch (error) {
    el('sign-in-error').textContent = explain(error);
    button.disabled = false;
    button.textContent = 'Sign in with Google';
  }
});
el('sign-out').addEventListener('click', () => signOut(auth));
el('check-access').addEventListener('click', () => checkAccess());
el('refresh').addEventListener('click', () => loadDashboard(true));
el('refresh-proposal').addEventListener('click', () => loadProposalActivity());
el('more-messages').addEventListener('click', () => loadMoreMessages());
document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => switchView(tab.dataset.view)));
document.querySelectorAll('[data-open-view]').forEach((button) => button.addEventListener('click', () => switchView(button.dataset.openView)));

onAuthStateChanged(auth, async (user) => {
  state.user = user;
  clearPrivateGalleryImport();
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
  el('setup-email').textContent = user.email || 'Signed in with Google';
  el('setup-screen').hidden = false;
  el('dashboard').hidden = true;
  if ((user.email || '').toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    el('setup-message').textContent = 'This account is not the dashboard administrator. Sign out and choose the approved admin Google account.';
    return;
  }
  el('setup-screen').hidden = true;
  el('dashboard').hidden = false;
  await loadDashboard(true);
}
// Dedicated admin-only proposal event history. Counts are server aggregations
// rather than totals derived from the truncated recent-history table.
let proposalBusy = false;
async function loadProposalActivity() {
  if (proposalBusy || state.user?.email?.toLowerCase() !== ADMIN_EMAIL) return;
  proposalBusy = true;
  const uid=state.user.uid;
  const body=el('proposal-body');
  el('refresh-proposal').disabled=true;
  el('proposal-error').textContent='Loading activity…';
  try {
    const source=collection(db,'proposalEvents');
    const events=await getDocs(query(source,orderBy('createdAt','desc'),limit(100)));
    if (state.user?.uid!==uid) return;
    body.replaceChildren();
    if (!events.docs.length) emptyRow(body,3,'No proposal events have been saved yet.');
    for(const item of events.docs){
      const event=item.data(), row=make('tr');
      const name=event.email==='skidingboom@gmail.com'?'Pushpa Magar':event.email===ADMIN_EMAIL?'Sabin Khanal':'Test account';
      const action=({yes:'Yes clicked',no:'No clicked',no_dodge:'Playful dodge'})[event.action]||'Unknown';
      row.append(make('td','',name),make('td','',action),make('td','',dateText(event.createdAt)));
      body.append(row);
    }
    const counts=await Promise.all(['yes','no','no_dodge'].map(action=>getCountFromServer(query(source,where('email','==','skidingboom@gmail.com'),where('action','==',action)))));
    if (state.user?.uid!==uid) return;
    ['proposal-yes','proposal-no','proposal-dodges'].forEach((id,i)=>el(id).textContent=String(counts[i].data().count));
    el('proposal-error').textContent='';
  } catch(error) {
    if(state.user?.uid!==uid)return;
    ['proposal-yes','proposal-no','proposal-dodges'].forEach(id=>el(id).textContent='—');
    el('proposal-error').textContent=error?.code==='permission-denied'?'Publish the updated Firestore rules to enable proposal activity.':explain(error);
  } finally {
    proposalBusy=false;
    el('refresh-proposal').disabled=false;
  }
}

async function loadBirthdaySettings(){
  try{
    const snapshot=await getDoc(doc(db,'proposalSettings','constellations'));
    if(!state.user||state.user.email?.toLowerCase()!==ADMIN_EMAIL)return;
    const config=snapshot.exists()?snapshot.data():{};
    el('sabin-birth-date').value=config.sabinDate||'';
    el('pushpa-birth-date').value=config.pushpaDate||'';
    el('birthday-settings-status').textContent='';
  }catch{el('birthday-settings-status').textContent='Private settings unavailable until updated rules are published.';}
}
el('birthday-settings').addEventListener('submit',async event=>{
  event.preventDefault();
  if(state.user?.email?.toLowerCase()!==ADMIN_EMAIL)return;
  const sabinDate=el('sabin-birth-date').value.trim(),pushpaDate=el('pushpa-birth-date').value.trim();
  const valid=value=>/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[0-2])$/.test(value);
  if(!valid(sabinDate)||!valid(pushpaDate)){el('birthday-settings-status').textContent='Enter both valid BS dates as YYYY-MM-DD.';return;}
  el('save-birthday-settings').disabled=true;
  try{
    await setDoc(doc(db,'proposalSettings','constellations'),{sabinDate,pushpaDate,updatedAt:serverTimestamp()});
    el('birthday-settings-status').textContent='Private dates saved. Reload the main website to use them.';
  }catch(error){el('birthday-settings-status').textContent=explain(error);}
  finally{el('save-birthday-settings').disabled=false;}
});
// Private gallery import: only actual verified admin accounts can write.
let stagedGallery = [], galleryImportBusy = false, gallerySelectionGeneration = 0;
function galleryAdmin() {
  return !!state.user?.emailVerified && state.user.email?.toLowerCase() === ADMIN_EMAIL && auth.currentUser?.uid === state.user.uid;
}
function clearPrivateGalleryImport() {
  gallerySelectionGeneration++;
  stagedGallery = [];
  el('gallery-package').value = '';
  el('gallery-package-preview').replaceChildren();
  el('gallery-saved').replaceChildren();
  el('gallery-import-submit').disabled = true;
  el('gallery-status').textContent = '';
}
function validatePhotoPackage(value) {
  if (value?.version !== 1 || !Array.isArray(value.photos) || value.photos.length < 1 || value.photos.length > 20) throw Error('Choose a valid private photo package (1–20 photos).');
  const names = new Set();
  return value.photos.map((photo) => {
    if (!photo || typeof photo.filename !== 'string' || !/^[a-z0-9][a-z0-9-]{0,75}\\.webp$/.test(photo.filename) || names.has(photo.filename)) throw Error('Invalid or duplicate photo filename.');
    if (typeof photo.caption !== 'string' || !photo.caption.trim() || photo.caption.length > 180) throw Error('A caption must be 1–180 characters.');
    if (!Number.isInteger(photo.position) || photo.position < 0 || photo.position > 10000) throw Error('Invalid photo order.');
    if (typeof photo.image !== 'string' || photo.image.length > 900000 || !photo.image.startsWith('data:image/webp;base64,')) throw Error('Invalid or oversized photo.');
    const bytes = atob(photo.image.slice('data:image/webp;base64,'.length));
    if (bytes.slice(0,4) !== 'RIFF' || bytes.slice(8,12) !== 'WEBP') throw Error('Only real WebP images are supported.');
    names.add(photo.filename);
    return {filename:photo.filename,caption:photo.caption.trim(),position:photo.position,image:photo.image};
  });
}
function galleryCard(photo) {
  const card = make('div','gallery-import-card');
  const image = document.createElement('img'); image.src = photo.image; image.alt = photo.caption; image.loading = 'lazy';
  const details = make('div','gallery-image-details');
  details.append(make('strong','',photo.filename),make('p','',photo.caption));
  card.append(image,details);
  return card;
}
async function loadPrivateGallery() {
  if (!galleryAdmin()) return;
  const uid=state.user.uid, list=el('gallery-saved');
  list.replaceChildren(make('p','help','Loading private gallery…'));
  try {
    const result = await getDocsFromServer(collection(db,'privateGallery'));
    if (!galleryAdmin() || state.user.uid !== uid) return;
    const photos = result.docs.map(record=>record.data()).sort((a,b)=>a.position-b.position || a.filename.localeCompare(b.filename));
    list.replaceChildren(make('p','help',photos.length+' private photos saved.'));
    for (const photo of photos) list.append(galleryCard(photo));
  } catch(error){ if(galleryAdmin() && state.user.uid===uid) list.replaceChildren(make('p','help',explain(error))); }
}
el('gallery-package').addEventListener('change',async event=>{
  const generation=++gallerySelectionGeneration, file=event.target.files?.[0];
  stagedGallery=[];
  el('gallery-package-preview').replaceChildren();
  el('gallery-import-submit').disabled=true;
  el('gallery-status').textContent='';
  if(!file || !galleryAdmin()) return;
  try {
    if(file.size>8_000_000) throw Error('The photo package exceeds the import limit.');
    const photos=validatePhotoPackage(JSON.parse(await file.text()));
    if(!galleryAdmin() || generation!==gallerySelectionGeneration) return;
    stagedGallery=photos;
    for(const photo of photos) el('gallery-package-preview').append(galleryCard(photo));
    el('gallery-status').textContent=photos.length+' photos ready to save privately.';
    el('gallery-import-submit').disabled=false;
  } catch(error){ if(generation===gallerySelectionGeneration) el('gallery-status').textContent=error.message; }
});
el('private-gallery-import').addEventListener('submit',async event=>{
  event.preventDefault();
  if(!galleryAdmin() || galleryImportBusy || !stagedGallery.length) return;
  galleryImportBusy=true;
  const uid=state.user.uid, photos=stagedGallery.slice();
  el('gallery-import-submit').disabled=true;el('gallery-package').disabled=true;
  el('gallery-status').textContent='Saving private photos…';
  try {
    const batch=writeBatch(db);
    for(const photo of photos) batch.set(doc(db,'privateGallery',photo.filename.slice(0,-5)),{...photo,updatedAt:serverTimestamp()});
    await batch.commit();
    if(galleryAdmin() && state.user.uid===uid){
      el('gallery-status').textContent=photos.length+' private photos saved successfully.';
      stagedGallery=[];el('gallery-package').value='';el('gallery-package-preview').replaceChildren();
      await loadPrivateGallery();
    }
  }catch(error){if(galleryAdmin() && state.user.uid===uid)el('gallery-status').textContent=explain(error);}
  finally{galleryImportBusy=false;el('gallery-package').disabled=false;el('gallery-import-submit').disabled=!stagedGallery.length || !galleryAdmin();}
});
el('refresh-gallery').addEventListener('click',()=>loadPrivateGallery());

function switchView(name) {
  document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.view === name));
  document.querySelectorAll('.view').forEach((view) => { view.hidden = view.id !== 'view-' + name; });
  if (name === 'proposal') { void loadProposalActivity(); void loadBirthdaySettings(); }
  if (name === 'gallery') void loadPrivateGallery();
}
async function loadDashboard(reset) {
  if (state.busy) return;
  state.busy = true;
  showNotice('');
  if (reset) {
    state.userCursor = null;
    state.messageCursor = null;
    state.users = []; state.logins = []; state.messages = []; state.calls = [];
    state.liveCalls = []; state.games = []; state.locations = [];
  }
  el('refresh').disabled = true;
  try {
    const [usersSnap, messagesSnap, callsSnap, gamesSnap, locationsSnap] = await Promise.all([
      getDocs(query(collection(db, 'chatUsers'), orderBy('lastChatAccessAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'messages'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'calls'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'games'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(collection(db, 'locations'))
    ]);
    state.users = usersSnap.docs.map((item) => ({ uid: item.id, ...item.data() }));
    try {
      const loginSnap = await getDocs(query(collection(db, 'chatLoginEvents'), orderBy('createdAt', 'desc'), limit(100)));
      state.logins = loginSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
    } catch (loginError) {
      state.logins = [];
      if (loginError?.code === 'permission-denied') showNotice('Publish the updated firestore.rules file to enable login activity history. Other dashboard sections are still available.');
      else throw loginError;
    }
    state.messages = messagesSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
    el('more-messages').hidden = messagesSnap.docs.length < 50;
    state.calls = state.messages.filter((item) => item.type === 'call');
    state.liveCalls = callsSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.games = gamesSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
    state.locations = locationsSnap.docs.map((item) => ({ uid: item.id, ...item.data() }));
    renderAll();
    if (!el('view-proposal').hidden) void loadProposalActivity();
  } catch (error) {
    showNotice(explain(error));
  } finally {
    state.busy = false;
    el('refresh').disabled = false;
  }
}
function renderAll() {
  el('people-count').textContent = String(state.users.length);
  el('messages-count').textContent = String(state.messages.length);
  el('calls-count').textContent = String(state.calls.length);
  el('games-count').textContent = String(state.games.length);
  el('logins-count').textContent = String(state.logins.length);
  renderPeople();
  renderLogins();
  renderMessages();
  renderCalls();
  renderLiveCalls();
  renderGames();
  renderLocations();
  renderOverview();
}
function renderPeople() {
  const body = el('people-body'); body.replaceChildren();
  if (!state.users.length) { emptyRow(body, 7, 'No profiles yet. Each person appears after opening the updated chat page.'); return; }
  for (const user of state.users) {
    const row = make('tr');
    const person = make('td'); const info = make('div', 'person');
    const avatar = make('img', 'avatar'); avatar.alt = ''; avatar.src = user.photoURL || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"%3E%3Ccircle cx="16" cy="16" r="16" fill="%23eaf2ff"/%3E%3C/svg%3E';
    const names = make('div'); names.append(make('div', 'person-name', user.displayName || 'Unnamed account'), make('div', 'person-email', user.uid));
    info.append(avatar, names); person.append(info);
    row.append(person, make('td', '', user.email || '—'), make('td', '', (user.providers || []).join(', ') || 'Google'), make('td', '', user.emailVerified ? 'Verified' : 'Not verified'), make('td', '', dateText(user.authLastSignInAt)), make('td', '', dateText(user.createdAt)), make('td', '', dateText(user.lastChatAccessAt)));
    body.append(row);
  }
}
function renderLogins() {
  const body = el('logins-body'); body.replaceChildren();
  if (!state.logins.length) { emptyRow(body, 6, 'No session records yet. They will appear after an authenticated user opens the updated chat.'); return; }
  for (const event of state.logins) {
    const user = profileFor(event.uid) || event;
    const row = make('tr');
    const account = make('td');
    const identity = make('div', 'person');
    const avatar = make('img', 'avatar'); avatar.alt = ''; avatar.src = event.photoURL || user.photoURL || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"%3E%3Ccircle cx="16" cy="16" r="16" fill="%23eaf2ff"/%3E%3C/svg%3E';
    const label = make('div'); label.append(make('div', 'person-name', event.displayName || user.displayName || 'Unnamed account'), make('div', 'person-email', event.uid || ''));
    identity.append(avatar, label); account.append(identity);
    row.append(account, make('td', '', event.email || user.email || '—'), make('td', '', (event.providers || user.providers || []).join(', ') || 'Google'), make('td', '', event.emailVerified ? 'Verified' : 'Not verified'), make('td', '', dateText(event.createdAt)), make('td', '', dateText(event.authLastSignInAt || user.authLastSignInAt)));
    body.append(row);
  }
}

function renderMessages() {
  const list = el('messages-list'); list.replaceChildren();
  if (!state.messages.length) { list.append(make('div', 'empty', 'No chat messages found.')); return; }
  for (const message of state.messages) {
    const isCall = message.type === 'call';
    const isVideo = message.type === 'image' && typeof message.image === 'string' && message.image.startsWith('data:video/');
    const name = isCall
      ? personName(message.callerUid, message.callerName || personName(message.uid, message.senderName))
      : personName(message.uid, message.senderName);
    const row = make('article', 'message-row');
    const avatar = make('div', 'message-avatar', name.slice(0,1).toUpperCase());
    const content = make('div', 'message-content');
    const top = make('div', 'message-top');
    top.append(make('span', 'sender', isCall ? 'Started by ' + name : name), make('span', 'message-kind', isVideo ? 'video' : message.type || 'text'), make('span', 'message-time', dateText(message.createdAt)));
    content.append(top);
    const preview = make('div', 'message-preview');
    if (message.type === 'audio' && typeof message.audio === 'string' && message.audio.startsWith('data:audio/')) {
      preview.classList.add('voice-preview');
      preview.append(make('span', 'voice-label', '♫ Voice message'));
      const player = make('audio', 'voice-player'); player.controls = true; player.preload = 'none'; player.src = message.audio; preview.append(player);
    } else if (isVideo) {
      const player = make('video', 'message-image'); player.controls = true; player.playsInline = true; player.preload = 'none'; player.src = message.image; preview.append(player);
    } else if (message.type === 'image' && typeof message.image === 'string' && message.image.startsWith('data:image/')) {
      const image = make('img', 'message-image'); image.src = message.image; image.alt = 'Chat image attachment'; image.loading = 'lazy'; preview.append(image);
    } else if (message.type === 'call') {
      preview.textContent = (message.mode === 'video' ? 'Video' : 'Voice') + ' call · ' + callResult(message.outcome);
    } else {
      preview.textContent = message.text || (message.type === 'image' ? 'Image attachment unavailable' : '(empty message)');
    }
    content.append(preview);
    const actions = make('div', 'message-actions');
    const edit = make('button', 'icon-button', '✎'); edit.type='button'; edit.title='Edit message'; edit.setAttribute('aria-label','Edit message'); edit.addEventListener('click',()=>openEditor(message.id));
    const remove = make('button', 'icon-button delete', '⌫'); remove.type='button'; remove.title='Delete message'; remove.setAttribute('aria-label','Delete message'); remove.addEventListener('click',()=>removeMessage(message.id));
    actions.append(edit, remove); row.append(avatar, content, actions); list.append(row);
  }
}
function renderCalls() {
  const body = el('calls-body'); body.replaceChildren();
  if (!state.calls.length) { emptyRow(body,5,'No saved call history yet.'); return; }
  for (const call of state.calls) {
    const name = personName(call.callerUid, call.callerName || personName(call.uid, call.senderName));
    const mode = call.mode === 'video' ? 'Video call' : 'Voice call';
    const duration = call.outcome === 'completed' ? formatDuration(call.duration) : '—';
    const row = make('tr');
    row.append(make('td','',name),make('td','',mode),make('td','',callResult(call.outcome)),make('td','',duration),make('td','',dateText(call.createdAt)));
    body.append(row);
  }
}
function renderLiveCalls() {
  const body=el('live-calls-body'); body.replaceChildren();
  if(!state.liveCalls.length){emptyRow(body,4,'No call connection records found.');return;}
  for(const call of state.liveCalls){
    const row=make('tr');
    row.append(make('td','',personName(call.callerUid,call.callerName)),make('td','',call.mode==='video'?'Video':'Voice'),statusCell(call.status),make('td','',dateText(call.createdAt)));
    body.append(row);
  }
}
function renderGames() {
  const body=el('games-body'); body.replaceChildren();
  if(!state.games.length){emptyRow(body,5,'No Ludo game records found.');return;}
  for(const game of state.games){
    const players=(game.hostName||personName(game.hostUid,'Host'))+(game.guestName?' · '+game.guestName:(game.guestUid?' · '+personName(game.guestUid,'Guest'):' · Waiting for player'));
    const winner=game.winner==='host'?(game.hostName||personName(game.hostUid,'Host')):game.winner==='guest'?(game.guestName||personName(game.guestUid,'Guest')):(game.winner||'—');
    const updated=game.updatedAt||game.lastMoveAt||game.createdAt;
    const row=make('tr');
    row.append(make('td','',players),statusCell(gameStatus(game.status)),make('td','',winner),make('td','',dateText(updated)),make('td','',dateText(game.createdAt)));
    body.append(row);
  }
}
function renderLocations() {
  const list=el('locations-list'); list.replaceChildren();
  if(!state.locations.length){list.append(make('div','empty','No location records saved.'));return;}
  for(const place of state.locations){
    const profile=profileFor(place.uid);
    const name=profile?.displayName||place.name||personName(place.uid);
    const card=make('article','location-card');
    const head=make('div','location-head');
    const person=make('div'); person.append(make('div','location-name',name),make('div','location-email',profile?.email||''));
    const sharing=make('span','badge '+(place.sharing===true?'green':'gray'),place.sharing===true?'Sharing now':'Not sharing');
    head.append(person,sharing); card.append(head);
    if(place.sharing===true && typeof place.lat==='number' && typeof place.lng==='number'){
      const details=make('div','location-details','Last shared '+dateText(place.updatedAt)+' · Accuracy about '+(place.accuracy||'—')+' metres');
      const map=make('a','map-link','Open this shared location on map ↗');
      map.href='https://maps.google.com/?q='+encodeURIComponent(place.lat+','+place.lng);
      map.target='_blank'; map.rel='noopener noreferrer';
      card.append(details,map);
    }else{
      card.append(make('div','location-details','This person is not sharing a live location. Last update: '+dateText(place.updatedAt)+'. Coordinates are hidden while sharing is off.'));
    }
    list.append(card);
  }
}
function renderOverview() {
  compactList('overview-messages',state.messages.slice(0,4).map((message)=>({
    title:personName(message.uid),
    subtitle:dateText(message.createdAt),
    preview:message.type==='text'?message.text:(message.type==='image'?(message.image?.startsWith('data:video/')?'Video':'Photo'):message.type==='audio'?'Voice message':message.type==='call'?'Call · '+callResult(message.outcome):message.type)
  })));
  compactList('overview-locations',state.locations.map((place)=>({
    title:profileFor(place.uid)?.displayName||place.name||personName(place.uid),
    subtitle:place.sharing===true?'Sharing now':'Not sharing',
    preview:dateText(place.updatedAt)
  })));
  compactList('overview-games',state.games.slice(0,4).map((game)=>({
    title:(game.hostName||personName(game.hostUid,'Host'))+(game.guestName?' · '+game.guestName:''),
    subtitle:gameStatus(game.status),
    preview:dateText(game.updatedAt||game.createdAt)
  })));
  compactList('overview-calls',state.calls.slice(0,4).map((call)=>({
    title:call.mode==='video'?'Video call':'Voice call',
    subtitle:callResult(call.outcome),
    preview:dateText(call.createdAt)
  })));
}
function compactList(id,items) {
  const root=el(id); root.replaceChildren();
  if(!items.length){root.append(make('div','empty','Nothing saved here yet.'));return;}
  for(const item of items){
    const row=make('div','compact-row');
    const main=make('div','compact-main');main.append(make('div','compact-title',item.title||'—'),make('div','compact-sub',item.subtitle||''));
    row.append(main,make('div','compact-preview',item.preview||''));root.append(row);
  }
}
function statusCell(status) {
  const cls=status==='active'||status==='playing'||status==='finished'||status==='completed'?'green':status==='ringing'||status==='invited'?'orange':'gray';
  const cell=make('td');
  cell.append(make('span','badge '+cls,gameStatus(status)));
  return cell;
}
function emptyRow(body,columns,text) {
  const row=make('tr');const cell=make('td','empty',text);cell.colSpan=columns;row.append(cell);body.append(row);
}
function formatDuration(seconds) {
  const total=Math.max(0,Math.round(Number(seconds)||0));
  const minutes=Math.floor(total/60), secs=total%60;
  return minutes+':'+String(secs).padStart(2,'0');
}
async function loadMoreMessages() {
  try {
    const last=state.messages[state.messages.length-1];
    if(!last)return;
    const cursor=await getDoc(doc(db,'messages',last.id));
    if(!cursor.exists())return;
    const result=await getDocs(query(collection(db,'messages'),orderBy('createdAt','desc'),startAfter(cursor),limit(50)));
    const more=result.docs.map((item)=>({id:item.id,...item.data()}));
    state.messages=[...state.messages,...more];
    state.calls=state.messages.filter((item)=>item.type==='call');
    el('more-messages').hidden=more.length<50;
    renderAll();
  } catch(error){showNotice(explain(error));}
}
async function openEditor(id) {
  el('edit-error').textContent='';
  el('save-message').disabled=true;
  try {
    const snap=await getDoc(doc(db,'messages',id));
    if(!snap.exists())throw new Error('Message no longer exists.');
    const source=snap.data(), editable={};
    for(const field of editableFields)if(field in source)editable[field]=source[field];
    el('dialog-id').textContent=id;
    el('message-json').value=JSON.stringify(editable,null,2);
    el('edit-dialog').showModal();
    el('save-message').dataset.id=id;
  } catch(error){showNotice(explain(error));}
  finally{el('save-message').disabled=false;}
}
el('save-message').addEventListener('click',async()=>{
  const button=el('save-message');el('edit-error').textContent='';
  let changes;
  try{changes=JSON.parse(el('message-json').value);}
  catch{el('edit-error').textContent='Enter valid JSON.';return;}
  if(!changes||Array.isArray(changes)||typeof changes!=='object'){el('edit-error').textContent='Enter a JSON object of editable fields.';return;}
  const patch={};
  for(const [field,value] of Object.entries(changes)){
    if(!editableFields.has(field)){el('edit-error').textContent='This field cannot be edited.';return;}
    patch[field]=value;
  }
  if(!Object.keys(patch).length){el('edit-error').textContent='There are no changes to save.';return;}
  button.disabled=true;
  try{await updateDoc(doc(db,'messages',button.dataset.id),patch);el('edit-dialog').close();await loadDashboard(true);showNotice('Message saved.');}
  catch(error){el('edit-error').textContent=explain(error);}
  finally{button.disabled=false;}
});
async function removeMessage(id) {
  if(!window.confirm('Delete this message from Firebase? This cannot be undone.'))return;
  try{await deleteDoc(doc(db,'messages',id));await loadDashboard(true);showNotice('Message deleted.');}
  catch(error){showNotice(explain(error));}
}
