import { getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, getFirestore, limitToLast, onSnapshot, orderBy, query
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const auth = getAuth(getApp());
const db = getFirestore(getApp());
const header = document.querySelector("#chat-box header");
const logoutButton = document.getElementById("logout-btn");
const status = document.getElementById("status");

const notificationButton = document.createElement("button");
notificationButton.type = "button";
notificationButton.id = "notification-btn";
notificationButton.textContent = "🔔";
notificationButton.setAttribute("aria-label", "Enable message notifications");
notificationButton.title = "Enable message notifications";
notificationButton.style.cssText = [
  "background:rgba(255,255,255,.15)",
  "color:#fff",
  "border:1px solid rgba(255,255,255,.18)",
  "padding:7px 10px",
  "border-radius:16px",
  "cursor:pointer",
  "font-size:14px",
  "min-width:40px"
].join(";");
header.insertBefore(notificationButton, logoutButton);

let unsubscribeMessages = null;
let initialSnapshot = true;
let currentUid = null;

function updateButton() {
  const supported = "Notification" in window;
  if (!supported) {
    notificationButton.textContent = "🔕";
    notificationButton.title = "Notifications are not supported in this browser";
    notificationButton.setAttribute("aria-label", notificationButton.title);
    notificationButton.disabled = true;
    return;
  }
  notificationButton.disabled = false;
  const permission = Notification.permission;
  notificationButton.textContent = permission === "granted" ? "🔔" : "🔕";
  notificationButton.title = permission === "granted"
    ? "Message notifications are enabled"
    : permission === "denied"
      ? "Notifications are blocked in browser settings"
      : "Enable message notifications";
  notificationButton.setAttribute("aria-label", notificationButton.title);
}

function showNotification(message) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  if (document.visibilityState === "visible" && document.hasFocus()) return;

  const title = message.senderName || "New chat message";
  let body = "You received a new message";
  if (message.type === "audio") body = "Sent a voice message";
  else if (message.type === "image") body = message.customEmoji ? "Sent an emoji" : "Sent a photo";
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

notificationButton.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    status.textContent = "This browser does not support message notifications.";
    return;
  }
  try {
    if (Notification.permission === "default") {
      await Notification.requestPermission();
    }
    updateButton();
    if (Notification.permission === "granted") {
      status.textContent = "Message notifications enabled.";
    } else if (Notification.permission === "denied") {
      status.textContent = "Allow notifications for this site in your browser settings.";
    }
  } catch (error) {
    status.textContent = "Could not enable notifications in this browser.";
  }
  setTimeout(() => {
    if (status.textContent.includes("notification")) status.textContent = "";
  }, 4000);
});

document.addEventListener("visibilitychange", updateButton);
updateButton();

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
