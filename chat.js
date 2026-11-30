import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, addDoc, query, orderBy, limit,
  onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// PASTE YOUR OWN CONFIG HERE (from Step 4)
const firebaseConfig = {
  apiKey: "AIzaSyBmmjZPadQnPPrzsZEHcFQH1oAGzQ8TmDs",
  authDomain: "love-express-9dc2d.firebaseapp.com",
  projectId: "love-express-9dc2d",
  storageBucket: "love-express-9dc2d.firebasestorage.app",
  messagingSenderId: "301708979960",
  appId: "1:301708979960:web:c22891f700cda18dd4950d",
  measurementId: "G-XNM2F4EB0N"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const loginBox = document.getElementById("login-box");
const chatBox = document.getElementById("chat-box");
const messagesDiv = document.getElementById("messages");
const loginError = document.getElementById("login-error");

let unsubscribe = null;

// Google login
document.getElementById("google-btn").addEventListener("click", async () => {
  loginError.textContent = "";
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    loginError.textContent = "Login failed. Please try again.";
  }
});

// Show or hide the chat depending on login state
onAuthStateChanged(auth, (user) => {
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

// Real-time messages
function listenForMessages(user) {
  if (unsubscribe) unsubscribe();
  const q = query(collection(db, "messages"), orderBy("createdAt"), limit(200));

  unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      messagesDiv.innerHTML = "";
      snapshot.forEach((doc) => {
        const m = doc.data();
        const div = document.createElement("div");
        div.className = "msg " + (m.uid === user.uid ? "mine" : "theirs");
        div.textContent = m.text;
        messagesDiv.appendChild(div);
      });
      messagesDiv.scrollTop = messagesDiv.scrollHeight;
    },
    (error) => {
      if (error.code === "permission-denied") {
        signOut(auth);
        loginError.textContent = "This chat is private. This account isn't allowed in yet.";
      }
    }
  );
}

// Send a message
document.getElementById("chat-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = document.getElementById("msg-input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  try {
    await addDoc(collection(db, "messages"), {
      text: text,
      uid: auth.currentUser.uid,
      createdAt: serverTimestamp()
    });
  } catch (e) {
    loginError.textContent = "Message could not be sent.";
  }
});
