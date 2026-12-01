import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, addDoc, updateDoc, query, orderBy, limitToLast,
  onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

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
  .msg.call-log .call-main { font-size: 14.5px; font-weight: 600; }
  .msg.call-log .call-main.missed { color: #ffb4c0; }
  .msg.call-log .call-sub { font-size: 12.5px; opacity: 0.85; margin-top: 2px; }
  .msg.call-log .meta { justify-content: center; }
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
const recBar = document.getElementById("rec-bar");
const recTime = document.getElementById("rec-time");
const lightbox = document.getElementById("lightbox");

let unsubscribe = null;
let lastDocs = [];
let currentUser = null;
const rendered = new Map();   // message id -> { time, tick }
let lastDayShown = "";
let firstRender = true;

function setStatus(text, clearAfterMs) {
  statusEl.textContent = text;
  if (clearAfterMs) setTimeout(() => { if (statusEl.textContent === text) statusEl.textContent = ""; }, clearAfterMs);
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
  messagesDiv.innerHTML = "";
  rendered.clear();
  lastDayShown = "";
  firstRender = true;
  lastDocs = [];
}

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (!user) {
    if (unsubscribe) unsubscribe();
    cancelRecording();
    resetChatView();
    loginBox.hidden = false;
    chatBox.hidden = true;
    return;
  }
  loginBox.hidden = true;
  chatBox.hidden = false;
  listenForMessages(user);
});

// ---------- Real-time messages ----------
function listenForMessages(user) {
  if (unsubscribe) unsubscribe();
  resetChatView();
  const q = query(collection(db, "messages"), orderBy("createdAt"), limitToLast(60));

  unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      lastDocs = snapshot.docs;
      render(user);
      markSeen(user);
    },
    (error) => {
      if (error.code === "permission-denied") {
        signOut(auth);
        loginError.textContent = "This chat is private. This account isn't allowed in yet.";
      }
    }
  );
}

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

function buildBubble(m, isMine, myUid) {
  const type = m.type || "text";   // old messages have no type, so they are text

  // ----- call history -----
  if (type === "call") {
    const bubble = document.createElement("div");
    bubble.className = "msg call-log";
    const info = callLogText(m, myUid);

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
    return { bubble, time, tick: null };
  }

  const bubble = document.createElement("div");
  bubble.className = "msg " + (isMine ? "mine" : "theirs");

  if (type === "image" && typeof m.image === "string" && m.image.startsWith("data:image/")) {
    bubble.classList.add("media");
    const img = document.createElement("img");
    img.className = "photo";
    img.src = m.image;
    img.alt = "Photo";
    img.addEventListener("click", () => {
      lightbox.querySelector("img").src = m.image;
      lightbox.hidden = false;
    });
    bubble.appendChild(img);
  } else if (type === "audio" && typeof m.audio === "string" && m.audio.startsWith("data:audio/")) {
    bubble.classList.add("audio");
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.preload = "metadata";
    audio.src = m.audio;
    bubble.appendChild(audio);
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
  return { bubble, time, tick };
}

// Only NEW messages are added to the page, so a voice message
// that is playing is never interrupted by a refresh.
function render(user) {
  const nearBottom =
    messagesDiv.scrollHeight - messagesDiv.scrollTop - messagesDiv.clientHeight < 150;
  let added = false;

  lastDocs.forEach((d) => {
    const m = d.data();
    const date = m.createdAt ? m.createdAt.toDate() : new Date();
    let rec = rendered.get(d.id);

    if (!rec) {
      const dayText = formatDay(date);
      if (dayText !== lastDayShown) {
        const divider = document.createElement("div");
        divider.className = "day";
        divider.textContent = dayText;
        messagesDiv.appendChild(divider);
        lastDayShown = dayText;
      }
      rec = buildBubble(m, m.uid === user.uid, user.uid);
      rendered.set(d.id, rec);
      messagesDiv.appendChild(rec.bubble);
      added = true;
    }

    rec.time.textContent = formatTime(date);
    if (rec.tick) {
      rec.tick.className = "tick" + (m.seen ? " seen" : "");
      rec.tick.textContent = m.seen ? "✓✓" : "✓";
      rec.tick.title = m.seen ? "Seen" : "Sent";
    }
  });

  if (added && (firstRender || nearBottom)) {
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  }
  if (lastDocs.length) firstRender = false;
}

// ---------- Seen ----------
function markSeen(user) {
  if (document.visibilityState !== "visible") return;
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

// ---------- Sending ----------
async function sendMessage(fields) {
  await addDoc(collection(db, "messages"), {
    ...fields,
    uid: auth.currentUser.uid,
    createdAt: serverTimestamp(),
    seen: false
  });
}

// Text
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  updateButtons();
  try {
    await sendMessage({ type: "text", text });
  } catch (err) {
    setStatus("Message could not be sent.", 4000);
  }
});

// Show the mic when the box is empty, the send arrow when there is text
function updateButtons() {
  const hasText = input.value.trim().length > 0;
  sendBtn.hidden = !hasText;
  micBtn.hidden = hasText;
}
input.addEventListener("input", updateButtons);
updateButtons();

// ---------- Photos ----------
photoBtn.addEventListener("click", () => photoInput.click());

photoInput.addEventListener("change", async () => {
  const file = photoInput.files[0];
  photoInput.value = "";
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    setStatus("Please choose a photo.", 4000);
    return;
  }
  setStatus("Sending photo...");
  try {
    const dataUrl = await compressImage(file);
    await sendMessage({ type: "image", image: dataUrl });
    setStatus("");
  } catch (err) {
    console.error(err);
    setStatus("Photo could not be sent. Try a different one.", 5000);
  }
});

function compressImage(file, maxSide = 900) {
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
      let data = canvas.toDataURL("image/jpeg", quality);
      while (data.length > 800000 && quality > 0.3) {
        quality -= 0.1;
        data = canvas.toDataURL("image/jpeg", quality);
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

micBtn.addEventListener("click", startRecording);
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
