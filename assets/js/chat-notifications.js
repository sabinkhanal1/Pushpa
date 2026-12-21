import { getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, getFirestore, limitToLast, onSnapshot, orderBy, query
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = getApp();
const auth = getAuth(app);
const db = getFirestore(app);
const messageInput = document.getElementById("msg-input");
const status = document.getElementById("status");

let unsubscribeMessages = null;
let initialSnapshot = true;
let currentUid = null;
let permissionPromptStarted = false;

function clearStatusLater(text) {
  setTimeout(() => {
    if (status.textContent === text) status.textContent = "";
  }, 5000);
}

async function askForNotificationPermission() {
  if (permissionPromptStarted) return;
  permissionPromptStarted = true;

  if (!("Notification" in window)) {
    const text = "This browser does not support message notifications.";
    status.textContent = text;
    clearStatusLater(text);
    return;
  }

  if (Notification.permission === "granted") return;
  if (Notification.permission === "denied") {
    const text = "Notifications are blocked. Allow them in your browser's site settings.";
    status.textContent = text;
    clearStatusLater(text);
    return;
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      const text = "Message notifications enabled.";
      status.textContent = text;
      clearStatusLater(text);
    } else if (permission === "denied") {
      const text = "Notifications are blocked. Allow them in your browser's site settings.";
      status.textContent = text;
      clearStatusLater(text);
    }
  } catch (error) {
    console.warn("Could not request notification permission.", error);
  }
}

// Browsers require a user gesture. Ask once when the user first starts composing.
messageInput.addEventListener("pointerdown", askForNotificationPermission, { once: true });
messageInput.addEventListener("keydown", askForNotificationPermission, { once: true });

function showNotification(message) {
  if (!(("Notification" in window)) || Notification.permission !== "granted") return;
  if (document.visibilityState === "visible" && document.hasFocus()) return;

  const title = message.senderName || "New chat message";
  let body = "You received a new message";
  if (message.type === "audio") body = "Sent a voice message";
  else if (message.type === "image") body = message.image?.startsWith("data:video/") ? "Sent a video" : message.customEmoji ? "Sent an emoji" : "Sent a photo";
  else if (typeof message.text === "string" && message.text.trim()) {
    body = message.text.trim().slice(0, 120);
  }

  try {
    const notification = new Notification(title, {
      body,
      tag: "pushpa-chat-message",
      renotify: false
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch (error) {
    console.warn("Could not display a chat notification.", error);
  }
}

onAuthStateChanged(auth, (user) => {
  unsubscribeMessages?.();
  unsubscribeMessages = null;
  initialSnapshot = true;
  currentUid = user?.uid || null;
  if (!user) return;

  const recentMessages = query(
    collection(db, "messages"),
    orderBy("createdAt"),
    limitToLast(60)
  );
  unsubscribeMessages = onSnapshot(recentMessages, (snapshot) => {
    if (initialSnapshot) {
      initialSnapshot = false;
      return;
    }
    for (const change of snapshot.docChanges()) {
      if (change.type !== "added") continue;
      const message = change.doc.data();
      if (message.uid === currentUid || (message.type || "text") === "call") continue;
      showNotification(message);
    }
  }, (error) => {
    console.warn("Message notifications could not listen for chat updates.", error);
  });
});
