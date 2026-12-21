import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, addDoc, setDoc, updateDoc, query, orderBy, limitToLast,
  onSnapshot, serverTimestamp, runTransaction, FieldPath, deleteDoc, getDocFromServer
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { readPrivatePhoto } from "/assets/js/private-gallery.js?v=1";

const firebaseConfig = {
  apiKey: "AIzaSyBmmjZPadQnPPrzsZEHcFQH1oAGzQ8TmDs",
  authDomain: "love-express-9dc2d.firebaseapp.com",
  projectId: "love-express-9dc2d",
  storageBucket: "love-express-9dc2d.firebasestorage.app",
  messagingSenderId: "301708979960",
  appId: "1:301708979960:web:c22891f700cda18dd4950d"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const partnerEmail = "skidingboom@gmail.com";
const partnerName = "Pushpa Magar";
const reactionEmojis = ["❤️", "👍", "😂", "😮", "😢", "😡", "🥰", "🔥"];

function chatName(user) {
  return user.email?.toLowerCase() === partnerEmail
    ? partnerName
    : user.displayName || user.email?.split("@")[0] || "Google user";
}

function gifSource(value) {
  if (typeof value !== "string" || value.length > 990) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
    if (/^media\d*\.giphy\.com$/.test(url.hostname) && /\.gif$/i.test(url.pathname)) {
      return url.href;
    }
    if (url.hostname === "media.tenor.com" && /\.gif$/i.test(url.pathname)) return url.href;
    if (["giphy.com", "www.giphy.com"].includes(url.hostname)) {
      const match = url.pathname.match(/^\/gifs\/(?:[\w-]*-)?([A-Za-z0-9]+)\/?$/);
      if (match) return "https://media.giphy.com/media/" + match[1] + "/giphy.gif";
    }
  } catch {
    return "";
  }
  return "";
}

// ---------- Extra style for call history ----------
const extraStyle = document.createElement("style");
extraStyle.textContent = `
  .msg.call-log {
    align-self: center;
    text-align: center;
    max-width: 90%;
    padding: 8px 18px 6px;
    background: rgba(0, 0, 0, 0.32);
    color: #fff;
    border-radius: 16px;
  }
  .msg-sender {
    display: block; margin-bottom: 2px; font-size: 11px; line-height: 1.2;
    font-weight: 700; opacity: .78; letter-spacing: .01em;
  }
  .mine .msg-sender { color: #d1ebed; opacity: .95; }
  .theirs .msg-sender { color: #13695d; }
  .msg.call-log .msg-sender { margin-bottom: 4px; color: #c5e0e5; opacity: .95; }
  .msg.call-log .call-main { font-size: 14.5px; font-weight: 600; }
  .msg.call-log .call-main.missed { color: #ffb4c0; }
  .msg.call-log .call-sub { font-size: 12.5px; opacity: 0.85; margin-top: 2px; }
  .msg.call-log .meta { justify-content: center; }

  #typing {
    display: flex; align-items: center; gap: 8px;
    padding: 2px 18px 6px; font-size: 13px; color: #d1ebed;
  }
  #typing[hidden] { display: none; }
  .tdots i {
    display: inline-block; width: 6px; height: 6px; border-radius: 50%;
    background: #d1ebed; margin-right: 3px; animation: tdot 1.2s infinite;
  }
  .tdots i:nth-child(2) { animation-delay: 0.2s; }
  .tdots i:nth-child(3) { animation-delay: 0.4s; }
  @keyframes tdot {
    0%, 60%, 100% { opacity: 0.25; transform: translateY(0); }
    30% { opacity: 1; transform: translateY(-3px); }
  }
  .sound-toggle {
    margin-left: 8px; background: rgba(255,255,255,0.15); border: none; color: #fff;
    border-radius: 10px; padding: 1px 7px; font-size: 12px; cursor: pointer; vertical-align: middle;
  }
`;
document.head.appendChild(extraStyle);

// ---------- Page elements ----------
const loginBox = document.getElementById("login-box");
const chatBox = document.getElementById("chat-box");
const messagesDiv = document.getElementById("messages");
const loginError = document.getElementById("login-error");
const statusEl = document.getElementById("status");
const form = document.getElementById("chat-form");
const input = document.getElementById("msg-input");
const sendBtn = document.getElementById("send-btn");
const micBtn = document.getElementById("mic-btn");
const photoBtn = document.getElementById("photo-btn");
const photoInput = document.getElementById("photo-input");
const voiceOptions = document.getElementById("voice-options");
const audioInput = document.getElementById("audio-input");
const uploadAudioBtn = document.getElementById("upload-audio");
const recordVoiceBtn = document.getElementById("record-voice");
const recBar = document.getElementById("rec-bar");
const recTime = document.getElementById("rec-time");
const lightbox = document.getElementById("lightbox");

const actionSheet = document.getElementById("message-actions");
const actionEmojis = document.getElementById("action-emojis");
const activeReactions = document.getElementById("active-reactions");
const actionHistory = document.getElementById("action-history");
const replyPreview = document.getElementById("reply-preview");
let actionTarget = null;
let replyTarget = null;
let replyRevision = 0;

let unsubscribe = null;
let unsubscribePublicProfiles = null;
let publicNames = new Map();
let lastDocs = [];
let currentUser = null;
const rendered = new Map();   // message id -> bubble details
const MESSAGE_PAGE_SIZE = 60;
const olderButton = document.createElement("button");
olderButton.id = "load-older";
olderButton.type = "button";
const dayDividers = new Map();
let messageLimit = MESSAGE_PAGE_SIZE;
let loadingOlder = false;
let firstRender = true;
let hasLoaded = false;
let profileSavedForUid = null;

function setStatus(text, clearAfterMs) {
  statusEl.textContent = text;
  if (clearAfterMs) setTimeout(() => { if (statusEl.textContent === text) statusEl.textContent = ""; }, clearAfterMs);
}

// ---------- Sounds (made with the browser, no files needed) ----------
let soundOn = true;
try { soundOn = localStorage.getItem("lx-sound") !== "off"; } catch (e) { /* ignore */ }
let audioCtx = null;

function getCtx() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no sound */ }
  }
  return audioCtx;
}

async function unlockAudio() {
  const c = getCtx();
  if (c && c.state === "suspended") {
    try { await c.resume(); } catch (e) { /* ignore */ }
  }
}
// browsers only allow sound after a tap or key press, so unlock on the first one
["pointerdown", "keydown", "touchstart"].forEach((ev) =>
  document.addEventListener(ev, unlockAudio, { passive: true })
);

function tone(freq, start, dur, vol) {
  const c = audioCtx;
  if (!c || c.state !== "running") return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function playSend() {
  if (!soundOn) return;
  tone(660, 0, 0.09, 0.12);
  tone(990, 0.07, 0.12, 0.10);
}

function playReceive() {
  if (!soundOn) return;
  tone(880, 0, 0.18, 0.16);
  tone(1320, 0.14, 0.28, 0.14);
}

// small bell button next to the names in the header
const tagEl = document.querySelector("#chat-box header .tag");
let soundBtn = null;
if (tagEl) {
  soundBtn = document.createElement("button");
  soundBtn.type = "button";
  soundBtn.className = "sound-toggle";
  soundBtn.title = "Message sounds on or off";
  tagEl.appendChild(soundBtn);
  soundBtn.addEventListener("click", () => {
    soundOn = !soundOn;
    try { localStorage.setItem("lx-sound", soundOn ? "on" : "off"); } catch (e) { /* ignore */ }
    updateSoundBtn();
    if (soundOn) unlockAudio().then(playReceive);
  });
}
function updateSoundBtn() {
  if (soundBtn) soundBtn.textContent = soundOn ? "🔔" : "🔕";
}
updateSoundBtn();

// ---------- Typing indicator ----------
const typingEl = document.createElement("div");
typingEl.id = "typing";
typingEl.hidden = true;
typingEl.innerHTML = '<span class="tdots"><i></i><i></i><i></i></span><span>typing...</span>';
messagesDiv.insertAdjacentElement("afterend", typingEl);

let typingTimer = null;       // I stopped typing
let lastTypingWrite = 0;
let iAmTyping = false;
let unsubTyping = null;
let typingHideTimer = null;   // the other person stopped sending updates

async function setTyping(flag) {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, "typing", auth.currentUser.uid), { typing: flag, at: serverTimestamp() });
  } catch (e) { /* typing status is optional */ }
}

function stopTyping() {
  clearTimeout(typingTimer);
  if (iAmTyping) {
    iAmTyping = false;
    lastTypingWrite = 0;
    setTyping(false);
  }
}

function showTyping(on) {
  const nearBottom =
    messagesDiv.scrollHeight - messagesDiv.scrollTop - messagesDiv.clientHeight < 150;
  typingEl.hidden = !on;
  if (on && nearBottom) messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function listenTyping(user) {
  if (unsubTyping) unsubTyping();
  unsubTyping = onSnapshot(collection(db, "typing"), (snap) => {
    let other = false;
    snap.forEach((d) => { if (d.id !== user.uid && d.data().typing === true) other = true; });
    showTyping(other);
    clearTimeout(typingHideTimer);
    if (other) typingHideTimer = setTimeout(() => showTyping(false), 6000);
  }, () => { /* ignore */ });
}

// ---------- Login / Logout ----------
document.getElementById("google-btn").addEventListener("click", async () => {
  loginError.textContent = "";
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    loginError.textContent = "Login failed: " + (e.code || e.message);
  }
});

document.getElementById("logout-btn").addEventListener("click", () => signOut(auth));

function resetChatView() {
  actionSheet.close();
  actionTarget = null;
  setReplyTarget(null);
  messagesDiv.querySelectorAll("audio, video").forEach((player) => player.pause());
  setVoiceOptions(false);
  messagesDiv.replaceChildren(olderButton);
  rendered.clear();
  dayDividers.clear();
  messageLimit = MESSAGE_PAGE_SIZE;
  loadingOlder = false;
  olderButton.hidden = true;
  olderButton.disabled = false;
  olderButton.textContent = "Load older messages";
  firstRender = true;
  hasLoaded = false;
  lastDocs = [];
}

// ---------- Journal partner presence ----------
// Server-timestamp heartbeats expire rather than displaying a fabricated online status.
const PRESENCE_INTERVAL = 30000;
const PRESENCE_EXPIRY = 90000;
let presenceUser = null;
let presenceUnsub = null;
let presenceInterval = null;
let presenceClock = null;
let presenceRows = [];
let presenceReady = false;
let presenceWriteBlocked = false;
let presenceWriting = false;
let presenceSharing = true;
let presenceRevision = 0;
let partnerAvatarPhoto = "";

// Custom avatars are retrieved only after approved Firebase authentication.
async function loadPartnerAvatar(user) {
  const revision = presenceRevision;
  if (!user.emailVerified) return;
  const role = userRole(user) === "pushpa" ? "sabin" : "pushpa";
  try {
    const record = await getDocFromServer(doc(db, "privateGallery", "chat-profile-" + role));
    if (!record.exists() || record.data().placement !== "archive") return;
    const photo = await readPrivatePhoto(db, record);
    if (presenceRevision !== revision || presenceUser?.uid !== user.uid || auth.currentUser?.uid !== user.uid) return;
    partnerAvatarPhoto = photo.image;
    refreshPresenceHeader();
  } catch (error) {
    console.warn("Private chat profile photo unavailable; using the default avatar.");
  }
}

function userRole(user) {
  const email = (user?.email || "").toLowerCase();
  return email === partnerEmail ? "pushpa" : email === "sabinkhanal809@gmail.com" ? "sabin" : "test";
}
function validAvatar(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)googleusercontent\.com$/i.test(url.hostname) && value.length <= 500 ? url.href : "";
  } catch { return ""; }
}
function refreshPresenceToggle() {
  const button = document.getElementById("presence-toggle");
  if (button) {
    button.textContent = presenceSharing ? "Hide my online status" : "Share my online status";
    button.setAttribute("aria-pressed", String(presenceSharing));
  }
}
function refreshPresenceHeader() {
  if (!presenceUser) return;
  const targetRole = userRole(presenceUser) === "pushpa" ? "sabin" : "pushpa";
  const name = targetRole === "pushpa" ? "Pushpa Magar" : "Sabin Khanal";
  document.getElementById("partner-name").textContent = name;
  const avatar = document.getElementById("partner-avatar");
  avatar.querySelector("span").textContent = name[0];
  const img = avatar.querySelector("img");
  const other = presenceRows.find(row => row.role === targetRole);
  const photo = partnerAvatarPhoto || validAvatar(other?.photoURL || "");
  if (!photo) { img.hidden = true; img.removeAttribute("src"); }
  else if (img.getAttribute("src") !== photo) { img.src = photo; img.hidden = false; }
  const timestamp = other?.lastActive?.toMillis?.() || 0;
  const age = Date.now() - timestamp;
  const online = presenceReady && navigator.onLine && age >= -30000 && age < PRESENCE_EXPIRY;
  document.getElementById("partner-status").textContent = online ? "Online" : presenceReady && navigator.onLine ? "Offline" : "Status unavailable";
  document.getElementById("presence-dot").classList.toggle("online", online);
}
async function sendPresenceHeartbeat() {
  const user = presenceUser;
  const revision = presenceRevision;
  if (!user || !presenceSharing || presenceWriteBlocked || presenceWriting || document.hidden || !navigator.onLine || auth.currentUser?.uid !== user.uid) return;
  presenceWriting = true;
  try {
    await setDoc(doc(db, "chatPresence", user.uid), {
      uid: user.uid, role: userRole(user), photoURL: validAvatar(user.photoURL || ""),
      lastActive: serverTimestamp()
    });
  } catch (error) {
    if (presenceRevision === revision && error.code === "permission-denied") presenceWriteBlocked = true;
  } finally { if (presenceRevision === revision) presenceWriting = false; }
}
function startPresence(user) {
  presenceUser = user;
  presenceWriteBlocked = false;
  presenceWriting = false;
  presenceReady = false;
  presenceSharing = true;
  try { presenceSharing = localStorage.getItem("lx-presence-" + user.uid) !== "off"; } catch {}
  refreshPresenceToggle();
  refreshPresenceHeader();
  document.getElementById("partner-avatar").querySelector("img").onerror = function(){ this.hidden = true; };
  void loadPartnerAvatar(user);
  presenceUnsub = onSnapshot(collection(db, "chatPresence"), { includeMetadataChanges: true }, snapshot => {
    if (presenceUser?.uid !== user.uid) return;
    presenceReady = !snapshot.metadata.fromCache;
    presenceRows = snapshot.docs.map(item=>item.data());
    refreshPresenceHeader();
  }, () => { presenceReady = false; refreshPresenceHeader(); });
  if (presenceSharing) void sendPresenceHeartbeat();
  else deleteDoc(doc(db, "chatPresence", user.uid)).catch(()=>{});
  presenceInterval = setInterval(sendPresenceHeartbeat, PRESENCE_INTERVAL);
  presenceClock = setInterval(refreshPresenceHeader, 5000);
}
function stopPresence() {
  presenceRevision++;
  presenceUnsub?.(); presenceUnsub = null;
  clearInterval(presenceInterval); clearInterval(presenceClock);
  presenceRows = []; presenceReady = false; presenceUser = null;
  partnerAvatarPhoto = "";
  const avatarImg = document.getElementById("partner-avatar").querySelector("img");
  avatarImg.hidden = true;
  avatarImg.removeAttribute("src");
  presenceWriting = false;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) void sendPresenceHeartbeat(); });
window.addEventListener("online", () => { refreshPresenceHeader(); void sendPresenceHeartbeat(); });
window.addEventListener("offline", refreshPresenceHeader);
document.addEventListener("journal-menu-ready", refreshPresenceToggle);
document.addEventListener("click", async event => {
  if (!event.target.closest("#presence-toggle") || !presenceUser) return;
  const user = presenceUser;
  presenceSharing = !presenceSharing;
  try { localStorage.setItem("lx-presence-" + user.uid, presenceSharing ? "on" : "off"); } catch {}
  refreshPresenceToggle();
  if (presenceSharing) {
    presenceWriteBlocked = false;
    void sendPresenceHeartbeat();
    setStatus("Online sharing enabled while this chat is visible.", 4000);
  } else {
    try { await deleteDoc(doc(db, "chatPresence", user.uid)); setStatus("Your online status is hidden on this device.", 4500); }
    catch { setStatus("Online sharing disabled on this device; status will expire shortly.", 5000); }
  }
});

onAuthStateChanged(auth, (user) => {
  stopPresence();
  currentUser = user;
  if (!user) {
    profileSavedForUid = null;
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    if (unsubscribePublicProfiles) { unsubscribePublicProfiles(); unsubscribePublicProfiles = null; }
    publicNames = new Map();
    if (unsubTyping) { unsubTyping(); unsubTyping = null; }
    stopTyping();
    showTyping(false);
    cancelRecording();
    resetChatView();
    loginBox.hidden = false;
    chatBox.hidden = true;
    return;
  }
  loginBox.hidden = true;
  chatBox.hidden = false;
  listenForMessages(user);
  listenForPublicProfiles(user);
  listenTyping(user);
  startPresence(user);
});

// ---------- Free-plan profile tracking ----------
function saveChatProfile(user) {
  if (profileSavedForUid === user.uid) return;
  profileSavedForUid = user.uid;
  const displayName = user.displayName || "";
  const chatDisplayName = chatName(user);
  const createdAt = user.metadata?.creationTime ? new Date(user.metadata.creationTime) : null;
  const lastSignInAt = user.metadata?.lastSignInTime ? new Date(user.metadata.lastSignInTime) : null;
  const providers = (user.providerData || []).map((item) => item.providerId);
  setDoc(doc(db, "chatUsers", user.uid), {
    uid: user.uid,
    email: user.email || "",
    displayName,
    emailVerified: user.emailVerified === true,
    photoURL: user.photoURL || "",
    providers,
    createdAt,
    authLastSignInAt: lastSignInAt,
    lastChatAccessAt: serverTimestamp()
  }, { merge: true }).catch(() => { profileSavedForUid = null; });
  addDoc(collection(db, "chatLoginEvents"), {
    uid: user.uid,
    email: user.email || "",
    displayName,
    emailVerified: user.emailVerified === true,
    photoURL: user.photoURL || "",
    providers,
    authLastSignInAt: lastSignInAt,
    createdAt: serverTimestamp()
  }).catch((error) => console.warn("Chat session activity could not be saved.", error));
  setDoc(doc(db, "chatPublicProfiles", user.uid), {
    uid: user.uid,
    displayName: chatDisplayName,
    updatedAt: serverTimestamp()
  }, { merge: true }).catch((error) => console.warn("Chat name profile could not be saved.", error));
}

function listenForPublicProfiles(user) {
  if (unsubscribePublicProfiles) unsubscribePublicProfiles();
  unsubscribePublicProfiles = onSnapshot(
    collection(db, "chatPublicProfiles"),
    (snapshot) => {
      publicNames = new Map(snapshot.docs.map((item) => [item.id, item.data().displayName]));
      refreshSenderLabels(user);
      if (actionSheet.open) refreshMessageActions();
    },
    (error) => console.warn("Chat names are unavailable until Firestore Rules are updated.", error)
  );
}

function messageAuthorName(message, user) {
  const isCall = message.type === "call";
  const uid = isCall ? message.callerUid : message.uid;
  const storedName = isCall ? message.callerName : message.senderName;
  const profileName = publicNames.get(uid);
  const oldPartnerName = /^skiding\s*boom$/i;
  if (uid === user.uid) return chatName(user);
  if (profileName === partnerName || oldPartnerName.test(storedName || "") ||
      oldPartnerName.test(profileName || "")) return partnerName;
  return storedName || profileName || "Chat partner";
}

function refreshSenderLabels(user) {
  lastDocs.forEach((item) => {
    const record = rendered.get(item.id);
    if (!record?.senderLabel) return;
    const message = item.data();
    const name = messageAuthorName(message, user);
    record.senderLabel.textContent = message.type === "call" ? "Started by " + name : name;
  });
}

// ---------- Real-time messages ----------
function listenForMessages(user) {
  unsubscribe?.();
  unsubscribe = null;
  resetChatView();
  subscribeToMessages(user, MESSAGE_PAGE_SIZE);
}

function subscribeToMessages(user, limit) {
  const q = query(collection(db, "messages"), orderBy("createdAt"), limitToLast(limit + 1));
  let waitingForFirstSnapshot = true;
  const previous = unsubscribe;
  const next = onSnapshot(
    q,
    (snapshot) => {
      if (currentUser?.uid !== user.uid) return;
      const expanded = waitingForFirstSnapshot && limit > messageLimit;
      if (waitingForFirstSnapshot) {
        waitingForFirstSnapshot = false;
        previous?.();
      }
      const initial = !hasLoaded || expanded;
      hasLoaded = true;
      messageLimit = limit;
      lastDocs = snapshot.docs.slice(-limit);
      saveChatProfile(user);
      render(user, initial, expanded, snapshot.docs.length > limit);
      markSeen(user);
      if (!loadingOlder || expanded) {
        loadingOlder = false;
        olderButton.disabled = false;
        olderButton.textContent = "Load older messages";
      }
    },
    (error) => {
      if (waitingForFirstSnapshot && limit > messageLimit) {
        unsubscribe = previous;
        loadingOlder = false;
        olderButton.disabled = false;
        olderButton.textContent = "Load older messages";
        setStatus("Could not load older messages. Try again.", 4000);
      } else if (error.code === "permission-denied") {
        signOut(auth);
        loginError.textContent = "This chat is private. This account isn't allowed in yet.";
      }
    }
  );
  unsubscribe = () => {
    next();
    if (waitingForFirstSnapshot) previous?.();
  };
}

olderButton.addEventListener("click", () => {
  if (!currentUser || loadingOlder) return;
  loadingOlder = true;
  olderButton.disabled = true;
  olderButton.textContent = "Loading older messages…";
  subscribeToMessages(currentUser, messageLimit + MESSAGE_PAGE_SIZE);
});

function formatDay(date) {
  return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}
function formatTime(date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function formatDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h) return h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  return m + ":" + String(s).padStart(2, "0");
}

// Text shown for a call in the chat history
function callLogText(m, myUid) {
  const video = m.mode === "video";
  const icon = video ? "📹" : "📞";
  const kind = video ? "video call" : "voice call";
  const outgoing = m.callerUid === myUid;

  if (m.outcome === "completed") {
    return {
      main: icon + " " + (outgoing ? "Outgoing " : "Incoming ") + kind,
      sub: "Duration " + formatDuration(m.duration),
      missed: false
    };
  }
  if (m.outcome === "declined") {
    return {
      main: icon + " " + (outgoing ? (video ? "Video" : "Voice") + " call declined" : "You declined a " + kind),
      sub: "",
      missed: false
    };
  }
  return {
    main: icon + " " + (outgoing ? "No answer" : "Missed " + kind),
    sub: outgoing ? (video ? "Video" : "Voice") + " call" : "",
    missed: !outgoing
  };
}

function buildBubble(m, isMine, myUid, messageRef) {
  const type = m.type || "text";   // old messages have no type, so they are text

  // ----- call history -----
  if (type === "call") {
    const bubble = document.createElement("div");
    bubble.className = "msg call-log";
    const info = callLogText(m, myUid);

    const senderLabel = document.createElement("div");
    senderLabel.className = "msg-sender";
    senderLabel.textContent = "Started by " + messageAuthorName(m, currentUser);
    bubble.appendChild(senderLabel);

    const main = document.createElement("div");
    main.className = "call-main" + (info.missed ? " missed" : "");
    main.textContent = info.main;
    bubble.appendChild(main);

    if (info.sub) {
      const sub = document.createElement("div");
      sub.className = "call-sub";
      sub.textContent = info.sub;
      bubble.appendChild(sub);
    }

    const meta = document.createElement("div");
    meta.className = "meta";
    const time = document.createElement("span");
    meta.appendChild(time);
    bubble.appendChild(meta);
    return { bubble, time, tick: null, senderLabel };
  }

  const bubble = document.createElement("div");
  bubble.className = "msg " + (isMine ? "mine" : "theirs");
  const senderLabel = document.createElement("div");
  senderLabel.className = "msg-sender";
  senderLabel.textContent = messageAuthorName(m, currentUser);
  bubble.appendChild(senderLabel);

  if (typeof m.replyTo?.id === "string" && typeof m.replyTo?.preview === "string") {
    const quote = document.createElement("button");
    quote.type = "button";
    quote.className = "reply-quote";
    const name = document.createElement("strong");
    name.textContent = rendered.get(m.replyTo.id)?.senderLabel?.textContent
      || (typeof m.replyTo.author === "string" ? m.replyTo.author.slice(0, 80) : "Original message");
    const snippet = document.createElement("span");
    snippet.textContent = m.replyTo.preview.slice(0, 160);
    quote.append(name, snippet);
    quote.addEventListener("click", () => {
      const original = rendered.get(m.replyTo.id)?.bubble;
      if (!original) {
        setStatus("The original message is outside the loaded conversation.", 4000);
        return;
      }
      original.scrollIntoView({ block: "nearest" });
      original.querySelector(".message-more")?.focus({ preventScroll: true });
    });
    bubble.appendChild(quote);
  }

  const gif = type === "text" ? gifSource(m.text) : "";
  if (gif || (type === "image" && typeof m.image === "string" && m.image.startsWith("data:image/"))) {
    bubble.classList.add("media");
    const img = document.createElement("img");
    img.className = "photo";
    img.src = gif || m.image;
    img.referrerPolicy = "no-referrer";
    img.alt = gif || m.image?.startsWith("data:image/gif;") ? "Animated GIF" : m.customEmoji ? "Custom emoji" : "Photo";
    if (m.customEmoji) img.classList.add("custom-emoji");
    if (gif) {
      img.loading = "lazy";
      img.addEventListener("error", () => { img.alt = "GIF unavailable"; });
    }
    img.addEventListener("click", () => {
      const preview = lightbox.querySelector("img");
      preview.referrerPolicy = "no-referrer";
      preview.src = img.src;
      lightbox.hidden = false;
    });
    bubble.appendChild(img);
  } else if (isVideoMessage(m)) {
    bubble.classList.add("media");
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "none";
    video.src = m.image;
    video.setAttribute("aria-label", "Video message");
    attachMediaPlayback(video);
    bubble.appendChild(video);
  } else if (type === "audio" && typeof m.audio === "string" && m.audio.startsWith("data:audio/")) {
    bubble.classList.add("audio");
    const audio = document.createElement("audio");
    audio.controls = false;
    audio.hidden = true;
    audio.preload = "metadata";
    audio.src = m.audio;
    audio.setAttribute("aria-label", "Voice message");
    attachMediaPlayback(audio);
    bubble.appendChild(buildJournalVoice(audio));
  } else {
    const text = document.createElement("div");
    text.textContent = m.text || "";
    bubble.appendChild(text);
  }

  const meta = document.createElement("div");
  meta.className = "meta";
  const time = document.createElement("span");
  meta.appendChild(time);

  let tick = null;
  if (isMine) {
    tick = document.createElement("span");
    tick.className = "tick";
    meta.appendChild(tick);
  }
  bubble.appendChild(meta);
  const badge = document.createElement("button");
  badge.type = "button";
  badge.className = "reaction-badge";
  badge.hidden = true;
  badge.setAttribute("aria-label", "View message reactions");
  bubble.appendChild(badge);

  const more = document.createElement("button");
  more.type = "button";
  more.className = "message-more";
  more.textContent = "⋯";
  more.setAttribute("aria-label", "Message actions");
  more.setAttribute("aria-haspopup", "dialog");
  meta.prepend(more);

  const openActions = () => showMessageActions(messageRef, more);
  more.addEventListener("click", openActions);
  badge.addEventListener("click", openActions);
  attachLongPress(bubble, openActions);
  return { bubble, time, tick, senderLabel, badge };
}

// Only NEW messages are added to the page, so a voice message
// that is playing is never interrupted by a refresh.
function render(user, initial, expanded, hasOlder) {
  const top = messagesDiv.getBoundingClientRect().top;
  const anchor = expanded && Array.from(messagesDiv.children).find((node) =>
    node.classList.contains("msg") && node.getBoundingClientRect().bottom > top);
  const anchorTop = anchor ? anchor.getBoundingClientRect().top : 0;
  olderButton.hidden = !hasOlder;
  const ids = new Set(lastDocs.map((doc) => doc.id));
  for (const [id, record] of rendered) {
    if (ids.has(id)) continue;
    record.bubble.querySelectorAll("audio, video").forEach((player) => player.pause());
    record.bubble.remove();
    rendered.delete(id);
  }
  const visibleDays = new Set();
  let position = olderButton.nextSibling;
  function place(node) {
    if (node === position) position = position.nextSibling;
    else messagesDiv.insertBefore(node, position);
  }
  let gotNewFromOther = false;
  const nearBottom =
    messagesDiv.scrollHeight - messagesDiv.scrollTop - messagesDiv.clientHeight < 150;
  let added = false;

  lastDocs.forEach((d) => {
    const m = d.data();
    const date = m.createdAt ? m.createdAt.toDate() : new Date();
    let rec = rendered.get(d.id);

    const day = date.toDateString();
    if (!visibleDays.has(day)) {
      visibleDays.add(day);
      let divider = dayDividers.get(day);
      if (!divider) {
        divider = document.createElement("div");
        divider.className = "day";
        divider.textContent = formatDay(date);
        dayDividers.set(day, divider);
      }
      place(divider);
    }
    if (!rec) {
      rec = buildBubble(m, m.uid === user.uid, user.uid, d.ref);
      rendered.set(d.id, rec);
      added = true;
      if (!initial && m.uid !== user.uid && (m.type || "text") !== "call") gotNewFromOther = true;
    }

    place(rec.bubble);
    rec.message = m;
    if (rec.badge) {
      const values = Object.values(m.reactions || {}).filter((value) => reactionEmojis.includes(value));
      rec.badge.textContent = values.join(" ");
      rec.badge.hidden = values.length === 0;
      rec.bubble.classList.toggle("has-reactions", values.length > 0);
    }
    rec.time.textContent = formatTime(date);
    if (rec.tick) {
      rec.tick.className = "tick" + (m.seen ? " seen" : "");
      rec.tick.textContent = m.seen ? "✓✓" : "✓";
      rec.tick.title = m.seen ? "Seen" : "Sent";
    }
  });

  for (const [day, divider] of dayDividers) {
    if (visibleDays.has(day)) continue;
    divider.remove();
    dayDividers.delete(day);
  }
  if (actionSheet.open) refreshMessageActions();
  if (anchor?.isConnected) {
    messagesDiv.scrollTop += anchor.getBoundingClientRect().top - anchorTop;
  } else if (added && (firstRender || nearBottom)) {
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  }
  if (gotNewFromOther) {
    playReceive();
    showTyping(false);
  }
  if (lastDocs.length) firstRender = false;
}

// ---------- Seen ----------
function markSeen(user) {
  if (user.email?.toLowerCase() !== partnerEmail || document.visibilityState !== "visible") return;
  lastDocs.forEach((d) => {
    const m = d.data();
    if (m.uid !== user.uid && m.seen !== true) {
      updateDoc(d.ref, { seen: true, seenAt: serverTimestamp() }).catch(() => {});
    }
  });
}
document.addEventListener("visibilitychange", () => {
  if (currentUser) markSeen(currentUser);
});

// ---------- Message actions ----------
function attachLongPress(bubble, openActions) {
  let timer;
  let start;
  let suppressClick = false;
  function cancel() {
    clearTimeout(timer);
    start = null;
  }

  bubble.addEventListener("pointerdown", (event) => {
    suppressClick = false;
    if (!event.isPrimary || event.button !== 0 ||
        event.target.closest("button, input, audio, video, a")) return;
    start = { x: event.clientX, y: event.clientY };
    timer = setTimeout(() => {
      suppressClick = true;
      openActions();
    }, 475);
  });
  bubble.addEventListener("pointermove", (event) => {
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancel();
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) {
    bubble.addEventListener(type, cancel);
  }
  bubble.addEventListener("contextmenu", (event) => {
    if (event.target.closest("button, input, audio, video, a")) return;
    event.preventDefault();
    cancel();
    suppressClick = true;
    openActions();
  });
  bubble.addEventListener("click", (event) => {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}

function showMessageActions(messageRef, trigger) {
  if (actionSheet.open) return;
  actionTarget = { messageRef, trigger };
  refreshMessageActions();
  actionSheet.showModal();
  actionEmojis.querySelector("button")?.focus();
}

function reactorName(uid) {
  if (uid === currentUser.uid) return "You";
  const name = publicNames.get(uid)
    || lastDocs.find((item) => item.data().uid === uid && item.data().senderName)?.data().senderName;
  return /^skiding\s*boom$/i.test(name || "") ? partnerName : name || "Chat participant";
}

function refreshMessageActions() {
  const message = rendered.get(actionTarget?.messageRef.id)?.message;
  if (!message || !currentUser) return;
  for (const button of actionEmojis.children) {
    button.setAttribute("aria-pressed", String(message.reactions?.[currentUser.uid] === button.textContent));
  }
  const reactions = Object.entries(message.reactions || {})
    .filter(([, emoji]) => reactionEmojis.includes(emoji));
  activeReactions.hidden = reactions.length === 0;
  activeReactions.querySelector("ul").replaceChildren(...reactions.map(([uid, emoji]) => {
    const row = document.createElement("li");
    const symbol = document.createElement("span");
    symbol.textContent = emoji;
    row.append(symbol, document.createTextNode(reactorName(uid)));
    return row;
  }));

  const entries = Object.entries(message.reactionHistory || {}).flatMap(([uid, items]) =>
    Array.isArray(items) ? items.map((item) => ({ ...item, uid })) : []
  );
  entries.sort((a, b) => (b.at?.toMillis?.() || 0) - (a.at?.toMillis?.() || 0));
  actionHistory.hidden = entries.length === 0;
  actionHistory.querySelector("ul").replaceChildren(...entries.map(({ uid, emoji, at }) => {
    const entry = document.createElement("li");
    const name = reactorName(uid);
    const date = at?.toDate?.();
    entry.textContent = name + " previously reacted " + emoji
      + (date ? " · " + date.toLocaleString() : "");
    return entry;
  }));
}

for (const emoji of reactionEmojis) {
  const button = emojiButton(emoji);
  button.addEventListener("click", async () => {
    const messageRef = actionTarget?.messageRef;
    const myUid = currentUser?.uid;
    if (!messageRef || !myUid) return;
    actionSheet.close();
    try {
      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(messageRef);
        const data = snapshot.data();
        if (!data) throw new Error("Message unavailable");
        const previous = data.reactions?.[myUid];
        if (previous === emoji) return;
        const history = data.reactionHistory?.[myUid] || [];
        transaction.update(
          messageRef,
          new FieldPath("reactions", myUid), emoji,
          new FieldPath("reactionTimes", myUid), serverTimestamp(),
          new FieldPath("reactionHistory", myUid), previous
            ? [...history, { emoji: previous, at: data.reactionTimes?.[myUid] || null }]
            : history
        );
      });
    } catch {
      setStatus("Reaction couldn't be saved.", 4500);
    }
  });
  actionEmojis.appendChild(button);
}

// Video attachments use the existing Firestore media field so current
// authenticated message rules and the inline document limit stay intact.
function isVideoMessage(message) {
  return message.type === "image" && typeof message.image === "string" && message.image.startsWith("data:video/");
}

function attachMediaPlayback(player) {
  player.addEventListener("play", () => {
    messagesDiv.querySelectorAll("audio, video").forEach((other) => {
      if (other !== player && !other.paused) other.pause();
    });
  });
  if (player.tagName !== "AUDIO") return;
  player.addEventListener("ended", () => {
    // The DOM is ordered oldest to newest, including newly received messages.
    const queue = Array.from(messagesDiv.querySelectorAll(".msg audio"));
    const index = queue.indexOf(player);
    if (index < 0 || !currentUser || !player.ended) return;
    const next = queue[index + 1];
    if (!next) return;
    // Do not override another player if the user started it at the same time.
    if (Array.from(messagesDiv.querySelectorAll("audio, video")).some((other) => other !== player && !other.paused)) return;
    try { next.currentTime = 0; } catch {}
    next.play().catch(() => {
      if (next.isConnected && currentUser) setStatus("Tap the next voice message to continue playback.", 4500);
    });
  });
}

// Accessible custom voice-note controls; the real audio element remains in the
// DOM for one-at-a-time playback and the existing next-message queue.
function buildJournalVoice(audio) {
  const box = document.createElement("div");
  box.className = "journal-voice";
  const play = document.createElement("button");
  play.type = "button";
  play.className = "journal-voice-play";
  const wave = document.createElement("div");
  wave.className = "journal-wave";
  const heights = [9,16,11,23,17,29,12,24,17,9,21,30,13,23,16,9,22,28,12,17,10,19,14,8];
  const bars = heights.map(h => {
    const bar = document.createElement("i");
    bar.style.height = h + "px";
    wave.appendChild(bar);
    return bar;
  });
  const seek = document.createElement("input");
  seek.type = "range"; seek.min = "0"; seek.max = "1000"; seek.value = "0"; seek.step = "1";
  seek.setAttribute("aria-label", "Voice message position");
  wave.appendChild(seek);
  const time = document.createElement("span");
  time.className = "journal-voice-time";
  function displayTime(sec) {
    return Number.isFinite(sec) ? formatSecs(Math.floor(sec)) : "0:00";
  }
  function update() {
    const valid = Number.isFinite(audio.duration) && audio.duration > 0;
    const percent = valid ? Math.min(1, audio.currentTime / audio.duration) : 0;
    play.textContent = audio.paused ? "▶" : "Ⅱ";
    play.setAttribute("aria-label", audio.paused ? "Play voice message" : "Pause voice message");
    seek.disabled = !valid;
    seek.value = String(Math.round(percent * 1000));
    seek.setAttribute("aria-valuetext", displayTime(audio.currentTime) + " of " + displayTime(audio.duration));
    bars.forEach((bar,i) => bar.classList.toggle("played", i < percent * bars.length));
    time.textContent = displayTime(audio.paused && !audio.currentTime ? audio.duration : audio.currentTime);
  }
  play.addEventListener("click", () => {
    if (!audio.paused) { audio.pause(); return; }
    if (audio.ended) audio.currentTime = 0;
    audio.play().catch(() => setStatus("This voice message could not play on this browser.", 5000));
  });
  seek.addEventListener("input", () => {
    if (Number.isFinite(audio.duration)) audio.currentTime = Number(seek.value) / 1000 * audio.duration;
  });
  for (const event of ["loadedmetadata","durationchange","play","pause","timeupdate","ended","seeked"]) audio.addEventListener(event, update);
  audio.addEventListener("error", () => { play.disabled = true; play.title = "Audio unavailable"; });
  box.append(audio,play,wave,time);
  update();
  return box;
}

function messageExcerpt(message) {
  if (isVideoMessage(message)) return "Video";
  if (gifSource(message.text) || message.image?.startsWith("data:image/gif;")) return "GIF";
  if (message.type === "image") return message.customEmoji ? "Custom emoji" : "Photo";
  if (message.type === "audio") return "Voice message";
  return (message.text || "").trim().slice(0, 160) || "Message";
}

function setReplyTarget(target) {
  replyTarget = target;
  replyRevision++;
  replyPreview.hidden = !target;
  replyPreview.querySelector("strong").textContent = target ? "Replying to " + target.author : "";
  replyPreview.querySelector("span").textContent = target?.preview || "";
}

document.getElementById("reply-action").addEventListener("click", () => {
  const id = actionTarget?.messageRef.id;
  const message = rendered.get(id)?.message;
  if (!message || !currentUser) return;
  setReplyTarget({
    id,
    author: messageAuthorName(message, currentUser).slice(0, 80),
    preview: messageExcerpt(message)
  });
  actionTarget = null;
  actionSheet.close();
  input.focus();
});
document.getElementById("cancel-reply").addEventListener("click", () => {
  setReplyTarget(null);
  input.focus();
});
document.getElementById("close-actions").addEventListener("click", () => actionSheet.close());
actionSheet.addEventListener("close", () => {
  if (actionSheet.open) return;
  actionTarget?.trigger.focus({ preventScroll: true });
  actionTarget = null;
  actionHistory.open = false;
});
actionSheet.addEventListener("click", (event) => {
  if (event.target === actionSheet) actionSheet.close();
});

// ---------- Sending ----------
async function sendMessage(fields) {
  const sender = auth.currentUser;
  const replyTo = replyTarget;
  if (replyTo) setReplyTarget(null);
  const revision = replyRevision;
  const saving = addDoc(collection(db, "messages"), {
    ...fields,
    ...(replyTo ? { replyTo } : {}),
    uid: sender.uid,
    senderName: chatName(sender),
    createdAt: serverTimestamp(),
    seen: false
  });
  playSend();
  try {
    await saving;
  } catch (error) {
    if (replyTo && replyRevision === revision && auth.currentUser?.uid === sender.uid) setReplyTarget(replyTo);
    throw error;
  }
}

// Text
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  updateButtons();
  stopTyping();
  try {
    await sendMessage({ type: "text", text });
  } catch (err) {
    if (!input.value && currentUser) {
      input.value = text;
      updateButtons();
    }
    setStatus("Message could not be sent.", 4000);
  }
});

// Show the mic when the box is empty, the send arrow when there is text
function updateButtons() {
  const hasText = input.value.trim().length > 0;
  sendBtn.hidden = !hasText;
  micBtn.hidden = hasText;
  if (hasText) setVoiceOptions(false);
}
input.addEventListener("input", () => {
  updateButtons();
  if (input.value.trim().length === 0) { stopTyping(); return; }
  const now = Date.now();
  if (!iAmTyping || now - lastTypingWrite > 2500) {
    iAmTyping = true;
    lastTypingWrite = now;
    setTyping(true);
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 3000);
});
updateButtons();

// ---------- Emoji and GIFs ----------
function emojiButton(emoji) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = emoji;
  return button;
}

const mediaPanel = document.getElementById("chat-media");
const mediaToggle = document.getElementById("media-toggle");
const gifForm = document.getElementById("gif-form");
const gifInput = document.getElementById("gif-link");
const keyboardGifInput = document.getElementById("keyboard-gif-input");
const customInput = document.getElementById("custom-emoji-input");

function setMediaOpen(open) {
  if (open) setVoiceOptions(false);
  if (!open && document.activeElement === keyboardGifInput) keyboardGifInput.blur();
  mediaPanel.hidden = !open;
  mediaToggle.setAttribute("aria-expanded", String(open));
}

mediaToggle.addEventListener("click", () => setMediaOpen(mediaPanel.hidden));
mediaPanel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    setMediaOpen(false);
    mediaToggle.focus();
  }
});

const emojiList = document.getElementById("chat-emojis");
for (const emoji of [...reactionEmojis, "😘", "💕", "🫶", "😊", "😭", "🙈", "🤗", "🎉", "✨", "🌹", "🙏", "🥺", "😎", "💯"]) {
  const button = emojiButton(emoji);
  button.addEventListener("click", () => {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (input.value.length - (end - start) + emoji.length > input.maxLength) return;
    input.setRangeText(emoji, start, end, "end");
    input.dispatchEvent(new Event("input"));
    input.focus();
  });
  emojiList.appendChild(button);
}

gifForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const url = gifSource(gifInput.value.trim());
  if (!url || url.length > 990) {
    setStatus("Paste a GIPHY page link or a direct GIPHY or Tenor GIF link.", 5000);
    return;
  }
  const submit = gifForm.querySelector("button");
  submit.disabled = true;
  try {
    await sendMessage({ type: "text", text: url });
    gifForm.reset();
    setMediaOpen(false);
  } catch {
    setStatus("GIF could not be sent.", 4500);
  } finally {
    submit.disabled = false;
  }
});

customInput.addEventListener("change", async () => {
  const file = customInput.files[0];
  customInput.value = "";
  if (!file) return;
  setStatus("Sending custom emoji...");
  try {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      throw new Error("Unsupported image");
    }
    const image = await compressImage(file, 256, "image/webp");
    await sendMessage({ type: "image", image, customEmoji: true });
    setMediaOpen(false);
    setStatus("");
  } catch {
    setStatus("Custom emoji couldn't be sent. Choose a PNG, JPEG or WebP image.", 5000);
  }
});

// ---------- GIF files from the keyboard, clipboard or file picker ----------
async function sendGifFile(file) {
  // The messages collection stores inline images with a 900,000-character limit.
  if (file.size > 674980) {
    setStatus("This GIF is too large to upload here. Send its original link to keep full quality.", 6000);
    return;
  }
  setStatus("Sending GIF...");
  try {
    const header = await file.slice(0, 6).text();
    if (header !== "GIF87a" && header !== "GIF89a") {
      setStatus("The keyboard did not provide an animated GIF. Try the original GIF link.", 5500);
      return;
    }
    const image = await blobToDataURL(file.slice(0, file.size, "image/gif"));
    await sendMessage({ type: "image", image });
    setMediaOpen(false);
    setStatus("");
  } catch {
    setStatus("GIF could not be sent.", 4500);
  }
}

function receivePastedGif(event) {
  const clipboard = event.clipboardData;
  const isGif = (file) => file && (file.type === "image/gif" || /\.gif$/i.test(file.name));
  const gif = Array.from(clipboard?.files || []).find(isGif)
    || Array.from(clipboard?.items || [])
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .find(isGif);
  if (gif) {
    event.preventDefault();
    void sendGifFile(gif);
  }
  return Boolean(gif);
}

input.addEventListener("paste", receivePastedGif);
keyboardGifInput.addEventListener("paste", (event) => {
  if (receivePastedGif(event)) return;
  event.preventDefault();
  const url = gifSource(event.clipboardData?.getData("text/plain")?.trim());
  if (url) {
    gifInput.value = url;
    gifInput.focus();
    return;
  }
  setStatus("Choose a GIF in Gboard, upload a GIF file, or paste its original link.", 5500);
});
keyboardGifInput.addEventListener("beforeinput", (event) => {
  if (event.cancelable) event.preventDefault();
});
keyboardGifInput.addEventListener("input", () => {
  keyboardGifInput.replaceChildren();
});
keyboardGifInput.addEventListener("drop", (event) => event.preventDefault());

// ---------- Photos, videos and audio files ----------
// Firestore rules cap inline base64 media at 900,000 characters. Keep
// original audio and video bytes under a conservative 650,000 byte limit.
const MAX_INLINE_BYTES = 650000;
let attachmentBusy = false;
const extensionTypes = {
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac",
  wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp"
};

function attachmentMime(file, audioOnly) {
  const extension = file.name.split(".").pop().toLowerCase();
  if (audioOnly && extension === "webm" && (!file.type || file.type === "video/webm" || file.type === "application/octet-stream")) return "audio/webm";
  if (file.type && file.type !== "application/octet-stream") return file.type.toLowerCase();
  if (audioOnly && extension === "mp4") return "audio/mp4";
  return extensionTypes[extension] || "";
}

async function prepareAttachment(file, audioOnly) {
  const mime = attachmentMime(file, audioOnly);
  const family = mime.split("/")[0];
  if (audioOnly ? family !== "audio" : !["image", "video"].includes(family)) {
    throw new Error(audioOnly ? "Choose an audio file." : "Choose a photo or video.");
  }
  if (!file.size) throw new Error("File is empty.");
  if (mime === "image/gif" || family !== "image") {
    if (file.size > MAX_INLINE_BYTES) throw new Error("Over the 650 KB limit.");
    if (mime === "image/gif") {
      const header = await file.slice(0, 6).text();
      if (!["GIF87a", "GIF89a"].includes(header)) throw new Error("Invalid GIF file.");
    }
    const data = await blobToDataURL(file.slice(0, file.size, mime));
    if (data.length >= 900000) throw new Error("File is too large.");
    return family === "audio" ? { type: "audio", audio: data } : { type: "image", image: data };
  }
  const image = await compressImage(file);
  return { type: "image", image };
}

async function sendAttachments(files, audioOnly = false) {
  if (!files.length || attachmentBusy || !auth.currentUser) return;
  attachmentBusy = true;
  const uid = auth.currentUser.uid;
  photoBtn.disabled = uploadAudioBtn.disabled = true;
  const failures = [];
  let sent = 0;
  try {
    for (let i = 0; i < files.length; i++) {
      if (auth.currentUser?.uid !== uid) break;
      const file = files[i];
      setStatus("Sending attachment " + (i + 1) + " of " + files.length + "…");
      try {
        const fields = await prepareAttachment(file, audioOnly);
        if (auth.currentUser?.uid !== uid) break;
        await sendMessage(fields);
        sent++;
      } catch (error) {
        console.warn("Attachment could not be sent:", error);
        const reason = error instanceof Error && !error.code ? error.message : "Could not send.";
        failures.push(file.name.slice(0, 60) + ": " + reason);
      }
    }
    if (auth.currentUser?.uid === uid) {
      const summary = sent + " of " + files.length + " sent.";
      if (failures.length) {
        setStatus(summary + " " + failures[0] + (failures.length > 1 ? " (" + (failures.length - 1) + " more failed.)" : ""), 10000);
      } else {
        setStatus(summary, 3500);
      }
    }
  } finally {
    attachmentBusy = false;
    photoBtn.disabled = uploadAudioBtn.disabled = false;
  }
}

photoBtn.addEventListener("click", () => photoInput.click());
photoInput.addEventListener("change", () => {
  const files = Array.from(photoInput.files);
  photoInput.value = "";
  void sendAttachments(files);
});

function setVoiceOptions(open) {
  voiceOptions.hidden = !open;
  micBtn.setAttribute("aria-expanded", String(open));
}
uploadAudioBtn.addEventListener("click", () => audioInput.click());
audioInput.addEventListener("change", () => {
  const files = Array.from(audioInput.files);
  audioInput.value = "";
  if (files.length) setVoiceOptions(false);
  void sendAttachments(files, true);
});
voiceOptions.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    setVoiceOptions(false);
    micBtn.focus();
  }
});

function compressImage(file, maxSide = 900, format = "image/jpeg") {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);

      let quality = 0.72;
      let data = canvas.toDataURL(format, quality);
      while (data.length > 800000 && quality > 0.3) {
        quality -= 0.1;
        data = canvas.toDataURL(format, quality);
      }
      if (data.length > 800000) reject(new Error("Photo too big"));
      else resolve(data);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read photo"));
    };
    img.src = url;
  });
}

// Close the full screen photo
lightbox.addEventListener("click", () => {
  lightbox.hidden = true;
  lightbox.querySelector("img").src = "";
});

// ---------- Voice messages ----------
const MAX_SECONDS = 60;
let recorder = null;
let recStream = null;
let chunks = [];
let recStartedAt = 0;
let recInterval = null;
let recCancelled = false;

function formatSecs(s) {
  const m = Math.floor(s / 60);
  return m + ":" + String(s % 60).padStart(2, "0");
}

function showRecordingUI(on) {
  form.hidden = on;
  recBar.hidden = !on;
}

micBtn.addEventListener("click", () => {
  const open = voiceOptions.hidden;
  if (open) setMediaOpen(false);
  setVoiceOptions(open);
});
recordVoiceBtn.addEventListener("click", () => {
  setVoiceOptions(false);
  void startRecording();
});
document.getElementById("rec-cancel").addEventListener("click", cancelRecording);
document.getElementById("rec-send").addEventListener("click", () => {
  if (recorder && recorder.state !== "inactive") recorder.stop();
});

async function startRecording() {
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    setStatus("Voice recording is not supported on this browser.", 5000);
    return;
  }
  try {
    recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    setStatus("Please allow the microphone to record voice messages.", 6000);
    return;
  }

  const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"]
    .find((t) => MediaRecorder.isTypeSupported(t));
  const options = { audioBitsPerSecond: 32000 };
  if (mime) options.mimeType = mime;

  try {
    recorder = new MediaRecorder(recStream, options);
  } catch (err) {
    recStream.getTracks().forEach((t) => t.stop());
    setStatus("Voice recording is not supported on this browser.", 5000);
    return;
  }

  chunks = [];
  recCancelled = false;
  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.onstop = finishRecording;
  recorder.start();

  recStartedAt = Date.now();
  recTime.textContent = "0:00";
  showRecordingUI(true);
  recInterval = setInterval(() => {
    const secs = Math.floor((Date.now() - recStartedAt) / 1000);
    recTime.textContent = formatSecs(secs);
    if (secs >= MAX_SECONDS && recorder.state !== "inactive") recorder.stop();
  }, 250);
}

function cancelRecording() {
  recCancelled = true;
  if (recorder && recorder.state !== "inactive") {
    recorder.stop();
  } else {
    cleanupRecording();
  }
}

function cleanupRecording() {
  clearInterval(recInterval);
  if (recStream) recStream.getTracks().forEach((t) => t.stop());
  recStream = null;
  recorder = null;
  showRecordingUI(false);
}

async function finishRecording() {
  const type = (recorder && recorder.mimeType) || "audio/webm";
  const tooShort = Date.now() - recStartedAt < 700;
  cleanupRecording();
  if (recCancelled) return;
  if (tooShort) {
    setStatus("Too short. Hold on a little longer.", 3000);
    return;
  }

  setStatus("Sending voice message...");
  try {
    const blob = new Blob(chunks, { type });
    const dataUrl = await blobToDataURL(blob);
    if (dataUrl.length > 850000) {
      setStatus("That voice message is too long. Keep it under 1 minute.", 5000);
      return;
    }
    await sendMessage({ type: "audio", audio: dataUrl });
    setStatus("");
  } catch (err) {
    console.error(err);
    setStatus("Voice message could not be sent.", 5000);
  }
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
