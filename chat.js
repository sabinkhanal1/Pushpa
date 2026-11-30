import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, addDoc, updateDoc, query, orderBy, limit,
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

const loginBox = document.getElementById("login-box");
const chatBox = document.getElementById("chat-box");
const messagesDiv = document.getElementById("messages");
const loginError = document.getElementById("login-error");
const form = document.getElementById("chat-form");
const input = document.getElementById("msg-input");

let unsubscribe = null;
let lastDocs = [];
let currentUser = null;

// ---------- Login / Logout ----------
document.getElementById("google-btn").addEventListener("click", async () => {
  loginError.textContent = "";
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    loginError.textContent = "Login failed. Please try again.";
  }
});

document.getElementById("logout-btn").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (!user) {
    if (unsubscribe) unsubscribe();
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
  const q = query(collection(db, "messages"), orderBy("createdAt"), limit(300));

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

function render(user) {
  messagesDiv.innerHTML = "";
  let lastDay = "";

  lastDocs.forEach((d) => {
    const m = d.data();
    const date = m.createdAt ? m.createdAt.toDate() : new Date();

    // date divider
    const dayText = formatDay(date);
    if (dayText !== lastDay) {
      const divider = document.createElement("div");
      divider.className = "day";
      divider.textContent = dayText;
      messagesDiv.appendChild(divider);
      lastDay = dayText;
    }

    const isMine = m.uid === user.uid;
    const bubble = document.createElement("div");
    bubble.className = "msg " + (isMine ? "mine" : "theirs");

    const text = document.createElement("div");
    text.textContent = m.text;
    bubble.appendChild(text);

    const meta = document.createElement("div");
    meta.className = "meta";

    const time = document.createElement("span");
    time.textContent = formatTime(date);
    meta.appendChild(time);

    if (isMine) {
      const tick = document.createElement("span");
      tick.className = "tick" + (m.seen ? " seen" : "");
      tick.textContent = m.seen ? "✓✓" : "✓";
      tick.title = m.seen ? "Seen" : "Sent";
      meta.appendChild(tick);
    }

    bubble.appendChild(meta);
    messagesDiv.appendChild(bubble);
  });

  messagesDiv.scrollTop = messagesDiv.scrollHeight;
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

// when she opens the tab again, mark messages as seen
document.addEventListener("visibilitychange", () => {
  if (currentUser) markSeen(currentUser);
});

// ---------- Send ----------
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  try {
    await addDoc(collection(db, "messages"), {
      text: text,
      uid: auth.currentUser.uid,
      createdAt: serverTimestamp(),
      seen: false
    });
  } catch (err) {
    loginError.textContent = "Message could not be sent.";
  }
});
