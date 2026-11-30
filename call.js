import { getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, addDoc, updateDoc, onSnapshot,
  query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Wait until chat.js has started Firebase, then reuse the same app and login
function waitForApp() {
  return new Promise((resolve) => {
    const tryGet = () => { try { return getApp(); } catch (e) { return null; } };
    const first = tryGet();
    if (first) return resolve(first);
    const t = setInterval(() => {
      const a = tryGet();
      if (a) { clearInterval(t); resolve(a); }
    }, 100);
  });
}
const app = await waitForApp();
const auth = getAuth(app);
const db = getFirestore(app);

// STUN servers help the two devices find each other.
// (A TURN server can be added here later if some networks block calls.)
const ICE_SERVERS = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }
];

const originalTitle = document.title;

// ---------- Styles ----------
const style = document.createElement("style");
style.textContent = `
  .hdr-actions { display: flex; align-items: center; gap: 8px; }
  .hdr-call-btn {
    width: 38px; height: 38px; border-radius: 50%; border: none; cursor: pointer;
    font-size: 17px; color: #fff; background: rgba(255,255,255,0.18);
  }
  .hdr-call-btn:disabled { opacity: 0.4; cursor: not-allowed; }

  #call-overlay {
    position: fixed; inset: 0; z-index: 3000; background: #12060d; color: #fff;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
  }
  #call-overlay[hidden], #incoming[hidden] { display: none; }
  #remote-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; background: #12060d; }
  #call-overlay.audio-mode #remote-video {
    opacity: 0; width: 2px; height: 2px; right: 0; bottom: 0; left: auto; top: auto; inset: auto;
  }
  #local-video {
    position: absolute; right: 14px; bottom: 120px; width: 110px; height: 150px;
    object-fit: cover; border-radius: 14px; border: 2px solid rgba(255,255,255,0.6);
    background: #000; transform: scaleX(-1); z-index: 2;
  }
  #call-overlay.audio-mode #local-video { display: none; }
  #call-center { position: relative; z-index: 1; text-align: center; padding: 20px; display: none; }
  #call-overlay.audio-mode #call-center { display: block; }
  #call-heart { font-size: 84px; animation: callbeat 1.3s infinite; }
  @keyframes callbeat { 0%,100% { transform: scale(1); } 50% { transform: scale(1.18); } }
  #call-title { font-size: 22px; font-weight: 600; margin-top: 10px; }
  #call-status {
    position: absolute; top: 22px; left: 0; right: 0; text-align: center; z-index: 3;
    font-size: 17px; font-weight: 600; text-shadow: 0 1px 6px rgba(0,0,0,0.7);
  }
  #call-controls {
    position: absolute; bottom: 30px; left: 0; right: 0; z-index: 3;
    display: flex; justify-content: center; gap: 22px;
  }
  .ctl {
    width: 62px; height: 62px; border-radius: 50%; border: none; cursor: pointer;
    font-size: 24px; color: #fff; background: rgba(255,255,255,0.22);
    backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  }
  .ctl.off { background: rgba(255,255,255,0.9); color: #333; }
  .ctl.hang { background: #e53935; }

  #incoming {
    position: fixed; inset: 0; z-index: 3500; background: rgba(0,0,0,0.75);
    display: flex; align-items: center; justify-content: center;
  }
  .in-card {
    width: 88%; max-width: 340px; text-align: center; padding: 30px 22px;
    border-radius: 24px; color: #fff;
    background: linear-gradient(135deg, #4a0e2e, #a61e4d);
    box-shadow: 0 20px 60px rgba(0,0,0,0.5);
  }
  .in-card .big { font-size: 60px; animation: callbeat 1.3s infinite; }
  .in-card .txt { font-size: 20px; font-weight: 600; margin: 10px 0 24px; }
  .in-card .row { display: flex; justify-content: center; gap: 36px; }
  .in-card button {
    width: 66px; height: 66px; border-radius: 50%; border: none; cursor: pointer;
    font-size: 26px; color: #fff;
  }
  .in-card .accept { background: #2e7d32; }
  .in-card .decline { background: #e53935; }

  #call-toast {
    position: fixed; left: 50%; bottom: 90px; transform: translateX(-50%); z-index: 4000;
    background: rgba(0,0,0,0.85); color: #fff; padding: 10px 18px; border-radius: 20px;
    font-size: 14px; max-width: 90%; text-align: center;
  }
  #call-toast[hidden] { display: none; }
`;
document.head.appendChild(style);

// ---------- Call screen ----------
const root = document.createElement("div");
root.innerHTML = `
  <div id="call-overlay" hidden>
    <video id="remote-video" autoplay playsinline></video>
    <video id="local-video" autoplay playsinline muted></video>
    <div id="call-status"></div>
    <div id="call-center"><div id="call-heart">💖</div><div id="call-title">Voice call</div></div>
    <div id="call-controls">
      <button id="btn-mute" class="ctl" aria-label="Mute microphone">🎤</button>
      <button id="btn-cam" class="ctl" aria-label="Turn camera on or off">📷</button>
      <button id="btn-hang" class="ctl hang" aria-label="End call">📞</button>
    </div>
  </div>
  <div id="incoming" hidden>
    <div class="in-card">
      <div class="big">💖</div>
      <div class="txt" id="incoming-text">Incoming call</div>
      <div class="row">
        <button id="btn-decline" class="decline" aria-label="Decline">✖</button>
        <button id="btn-accept" class="accept" aria-label="Accept">📞</button>
      </div>
    </div>
  </div>
  <div id="call-toast" hidden></div>
`;
document.body.appendChild(root);

const overlay = document.getElementById("call-overlay");
const remoteVideo = document.getElementById("remote-video");
const localVideo = document.getElementById("local-video");
const callStatus = document.getElementById("call-status");
const callTitle = document.getElementById("call-title");
const btnMute = document.getElementById("btn-mute");
const btnCam = document.getElementById("btn-cam");
const incomingBox = document.getElementById("incoming");
const incomingText = document.getElementById("incoming-text");
const toast = document.getElementById("call-toast");

// ---------- Call buttons in the chat header ----------
const header = document.querySelector("#chat-box header");
const logoutBtn = document.getElementById("logout-btn");
let audioCallBtn = null;
let videoCallBtn = null;

if (header && logoutBtn) {
  const actions = document.createElement("div");
  actions.className = "hdr-actions";
  audioCallBtn = document.createElement("button");
  audioCallBtn.className = "hdr-call-btn";
  audioCallBtn.textContent = "📞";
  audioCallBtn.title = "Voice call";
  videoCallBtn = document.createElement("button");
  videoCallBtn.className = "hdr-call-btn";
  videoCallBtn.textContent = "🎥";
  videoCallBtn.title = "Video call";
  header.insertBefore(actions, logoutBtn);
  actions.append(audioCallBtn, videoCallBtn, logoutBtn);

  audioCallBtn.addEventListener("click", () => startCall("audio"));
  videoCallBtn.addEventListener("click", () => startCall("video"));
}

function setCallButtonsDisabled(disabled) {
  if (audioCallBtn) audioCallBtn.disabled = disabled;
  if (videoCallBtn) videoCallBtn.disabled = disabled;
}

function showToast(text, ms = 4000) {
  toast.textContent = text;
  toast.hidden = false;
  setTimeout(() => { if (toast.textContent === text) toast.hidden = true; }, ms);
}

// ---------- State ----------
let pc = null;
let localStream = null;
let callRef = null;
let isCaller = false;
let inCall = false;
let unsubs = [];
let pendingRemote = [];   // candidates that arrived before the answer was set
let localQueue = [];      // our candidates created before the call document existed
let ringTimeout = null;
let timerInterval = null;
let connectedAt = 0;

// ---------- Helpers ----------
function formatSecs(s) {
  const m = Math.floor(s / 60);
  return m + ":" + String(s % 60).padStart(2, "0");
}

function setCallStatus(text) { callStatus.textContent = text; }

async function getMedia(mode) {
  localStream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: mode === "video" ? { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } } : false
  });
  localVideo.srcObject = localStream;
}

function mediaErrorText(err) {
  if (err && err.name === "NotAllowedError") {
    return "Please allow the camera and microphone for this site, then try again.";
  }
  if (err && err.name === "NotFoundError") {
    return "No microphone or camera was found on this device.";
  }
  return "Could not start the camera or microphone.";
}

function showOverlay(mode, status) {
  overlay.classList.toggle("audio-mode", mode !== "video");
  callTitle.textContent = mode === "video" ? "Video call" : "Voice call";
  btnCam.style.display = mode === "video" ? "" : "none";
  btnMute.textContent = "🎤";
  btnMute.classList.remove("off");
  btnCam.textContent = "📷";
  btnCam.classList.remove("off");
  setCallStatus(status);
  overlay.hidden = false;
  setCallButtonsDisabled(true);
}

function createPeer() {
  pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  pendingRemote = [];
  connectedAt = 0;

  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));

  pc.ontrack = (e) => {
    remoteVideo.srcObject = e.streams[0];
    remoteVideo.play().catch(() => {});
  };

  pc.onicecandidate = (e) => {
    if (e.candidate) sendCandidate(e.candidate);
  };

  pc.onconnectionstatechange = () => {
    if (!pc) return;
    const s = pc.connectionState;
    if (s === "connected") {
      clearTimeout(ringTimeout);
      if (!connectedAt) connectedAt = Date.now();
      clearInterval(timerInterval);
      timerInterval = setInterval(() => {
        setCallStatus(formatSecs(Math.floor((Date.now() - connectedAt) / 1000)));
      }, 500);
      setCallStatus("0:00");
    } else if (s === "disconnected") {
      setCallStatus("Reconnecting...");
    } else if (s === "failed") {
      endCall(true, "Could not connect. Your network may be blocking direct calls.");
    }
  };
}

function sendCandidate(c) {
  if (!callRef) { localQueue.push(c); return; }
  addDoc(collection(callRef, "candidates"), {
    from: auth.currentUser.uid,
    candidate: c.toJSON()
  }).catch(() => {});
}

async function addRemoteCandidate(c) {
  if (!pc) return;
  if (!pc.remoteDescription) { pendingRemote.push(c); return; }
  try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) { console.warn(e); }
}

async function flushPendingRemote() {
  const list = pendingRemote.splice(0);
  for (const c of list) await addRemoteCandidate(c);
}

function listenForCandidates() {
  unsubs.push(onSnapshot(collection(callRef, "candidates"), (snap) => {
    snap.docChanges().forEach((ch) => {
      if (ch.type !== "added") return;
      const d = ch.doc.data();
      if (d.from !== auth.currentUser.uid) addRemoteCandidate(d.candidate);
    });
  }));
}

// ---------- Start a call (caller) ----------
async function startCall(mode) {
  if (inCall) return;
  inCall = true;
  isCaller = true;
  localQueue = [];

  try {
    await getMedia(mode);
  } catch (err) {
    inCall = false;
    showToast(mediaErrorText(err), 6000);
    return;
  }

  try {
    createPeer();
    showOverlay(mode, "Calling...");

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    const ref = await addDoc(collection(db, "calls"), {
      callerUid: auth.currentUser.uid,
      mode,
      status: "ringing",
      offer: { type: offer.type, sdp: offer.sdp },
      createdAt: serverTimestamp()
    });

    if (!inCall) {   // cancelled while connecting to the database
      updateDoc(ref, { status: "ended" }).catch(() => {});
      return;
    }

    callRef = ref;
    localQueue.splice(0).forEach(sendCandidate);

    unsubs.push(onSnapshot(callRef, async (snap) => {
      const d = snap.data();
      if (!d || !pc) return;
      if (d.status === "ended" || d.status === "declined") {
        endCall(false, d.status === "declined" ? "Call declined" : "Call ended");
        return;
      }
      if (d.answer && !pc.currentRemoteDescription) {
        setCallStatus("Connecting...");
        await pc.setRemoteDescription(new RTCSessionDescription(d.answer));
        flushPendingRemote();
      }
    }));
    listenForCandidates();

    // give up if nobody answers
    ringTimeout = setTimeout(() => {
      if (inCall && (!pc || pc.connectionState !== "connected")) {
        endCall(true, "No answer");
      }
    }, 45000);
  } catch (err) {
    console.error(err);
    endCall(true, "Could not start the call.");
  }
}

// ---------- Receive a call (callee) ----------
let incomingId = null;
let incomingData = null;
let incomingTimeout = null;
let ringCtx = null;
let ringTimer = null;

function beep() {
  if (!ringCtx) return;
  const o = ringCtx.createOscillator();
  const g = ringCtx.createGain();
  o.type = "sine";
  o.frequency.value = 820;
  g.gain.value = 0.12;
  o.connect(g);
  g.connect(ringCtx.destination);
  o.start();
  o.stop(ringCtx.currentTime + 0.35);
}

function startRing() {
  try {
    ringCtx = new (window.AudioContext || window.webkitAudioContext)();
    ringCtx.resume();
    beep();
    ringTimer = setInterval(() => { beep(); setTimeout(beep, 450); }, 2000);
  } catch (e) { /* sound is optional */ }
  if (navigator.vibrate) navigator.vibrate([400, 200, 400]);
  document.title = "📞 Incoming call...";
}

function stopRing() {
  clearInterval(ringTimer);
  if (ringCtx) { ringCtx.close().catch(() => {}); ringCtx = null; }
  document.title = originalTitle;
}

function showIncoming(id, data) {
  incomingId = id;
  incomingData = data;
  incomingText.textContent = data.mode === "video" ? "Incoming video call 💖" : "Incoming voice call 💖";
  incomingBox.hidden = false;
  startRing();
  clearTimeout(incomingTimeout);
  incomingTimeout = setTimeout(hideIncoming, 45000);
}

function hideIncoming() {
  clearTimeout(incomingTimeout);
  incomingBox.hidden = true;
  incomingId = null;
  incomingData = null;
  stopRing();
}

document.getElementById("btn-decline").addEventListener("click", () => {
  if (!incomingId) return;
  updateDoc(doc(db, "calls", incomingId), { status: "declined" }).catch(() => {});
  hideIncoming();
});

document.getElementById("btn-accept").addEventListener("click", async () => {
  if (!incomingId || inCall) return;
  const id = incomingId;
  const data = incomingData;
  hideIncoming();
  await acceptCall(id, data);
});

async function acceptCall(id, data) {
  inCall = true;
  isCaller = false;
  callRef = doc(db, "calls", id);

  try {
    await getMedia(data.mode);
  } catch (err) {
    inCall = false;
    updateDoc(callRef, { status: "declined" }).catch(() => {});
    callRef = null;
    showToast(mediaErrorText(err), 6000);
    return;
  }

  try {
    createPeer();
    showOverlay(data.mode, "Connecting...");

    await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await updateDoc(callRef, {
      answer: { type: answer.type, sdp: answer.sdp },
      status: "active"
    });

    unsubs.push(onSnapshot(callRef, (snap) => {
      const d = snap.data();
      if (d && (d.status === "ended" || d.status === "declined")) endCall(false, "Call ended");
    }));
    listenForCandidates();
  } catch (err) {
    console.error(err);
    endCall(true, "Could not join the call.");
  }
}

// ---------- Listen for incoming calls ----------
let unsubIncoming = null;

onAuthStateChanged(auth, (user) => {
  if (unsubIncoming) { unsubIncoming(); unsubIncoming = null; }
  hideIncoming();
  if (!user) return;

  const q = query(collection(db, "calls"), where("status", "==", "ringing"));
  unsubIncoming = onSnapshot(q, (snap) => {
    snap.docChanges().forEach((ch) => {
      const data = ch.doc.data();
      if (ch.type === "added") {
        if (data.callerUid === user.uid) return;     // my own call
        if (inCall || incomingId) return;            // already busy
        const created = data.createdAt ? data.createdAt.toMillis() : Date.now();
        if (Date.now() - created > 120000) return;   // old, abandoned call
        showIncoming(ch.doc.id, data);
      } else if (ch.type === "removed" && ch.doc.id === incomingId) {
        hideIncoming();                              // caller hung up or timed out
      }
    });
  }, () => { /* not allowed on this account: ignore */ });
});

// ---------- End a call ----------
function endCall(updateRemote, message) {
  if (!inCall) return;
  inCall = false;

  clearTimeout(ringTimeout);
  clearInterval(timerInterval);
  unsubs.forEach((u) => u());
  unsubs = [];

  if (updateRemote && callRef) updateDoc(callRef, { status: "ended" }).catch(() => {});

  if (pc) { pc.onconnectionstatechange = null; pc.close(); pc = null; }
  if (localStream) localStream.getTracks().forEach((t) => t.stop());
  localStream = null;
  remoteVideo.srcObject = null;
  localVideo.srcObject = null;

  callRef = null;
  localQueue = [];
  pendingRemote = [];
  overlay.hidden = true;
  setCallButtonsDisabled(false);
  if (message) showToast(message);
}

document.getElementById("btn-hang").addEventListener("click", () => endCall(true, "Call ended"));

btnMute.addEventListener("click", () => {
  if (!localStream) return;
  const track = localStream.getAudioTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  btnMute.textContent = track.enabled ? "🎤" : "🔇";
  btnMute.classList.toggle("off", !track.enabled);
});

btnCam.addEventListener("click", () => {
  if (!localStream) return;
  const track = localStream.getVideoTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  btnCam.textContent = track.enabled ? "📷" : "🚫";
  btnCam.classList.toggle("off", !track.enabled);
});

// closing the tab ends the call for the other person too
window.addEventListener("pagehide", () => {
  if (inCall && callRef) updateDoc(callRef, { status: "ended" }).catch(() => {});
});
