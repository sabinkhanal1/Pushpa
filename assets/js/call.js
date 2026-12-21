import { getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, addDoc, setDoc, getDocs, updateDoc,
  onSnapshot, query, where, serverTimestamp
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

const METERED_ICE_SERVERS = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  { urls: "stun:stun.relay.metered.ca:80" },
  { urls: "turn:global.relay.metered.ca:80", username: "e322df57e9b5e6a704da9152", credential: "YiqRQb67YkLS8VM+" },
  { urls: "turn:global.relay.metered.ca:80?transport=tcp", username: "e322df57e9b5e6a704da9152", credential: "YiqRQb67YkLS8VM+" },
  { urls: "turn:global.relay.metered.ca:443", username: "e322df57e9b5e6a704da9152", credential: "YiqRQb67YkLS8VM+" },
  { urls: "turns:global.relay.metered.ca:443?transport=tcp", username: "e322df57e9b5e6a704da9152", credential: "YiqRQb67YkLS8VM+" }
];

const relayTest = new URLSearchParams(location.search).get("relay") === "cloudflare";
const TURN_ENDPOINT = "https://love-express-turn.sabinkhanal809.workers.dev/ice";

async function loadIceServers() {
  if (!relayTest) return METERED_ICE_SERVERS;
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Sign in before starting a call.");
  const response = await fetch(TURN_ENDPOINT, {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Call relay unavailable (" + response.status + ").");
  const { iceServers } = await response.json();
  if (!iceServers?.some(server => [].concat(server.urls).some(url => /^turns?:/.test(url)))) {
    throw new Error("Call relay configuration missing TURN.");
  }
  return [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
    ...iceServers
  ];
}

const RING_MS = 120000;          // a call rings for up to 2 minutes
const INVITE_MS = 180000;        // a Ludo invitation stays open for 3 minutes
const originalTitle = document.title;

// ---------- Styles ----------
const style = document.createElement("style");
style.textContent = `
  .hdr-actions { display: flex; align-items: center; gap: 6px; }
  .hdr-call-btn {
    width: 36px; height: 36px; border-radius: 50%; border: none; cursor: pointer;
    font-size: 16px; color: #fff; background: rgba(255,255,255,0.18);
  }
  .hdr-call-btn:disabled { opacity: 0.4; cursor: not-allowed; }

  #call-overlay {
    position: fixed; inset: 0; z-index: 3000; background: #12060d; color: #fff;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
  }
  #call-quality[hidden], #resume-call-media[hidden], #call-overlay[hidden], #incoming[hidden], #invite[hidden], #call-toast[hidden] { display: none; }
  #remote-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #12060d; }
  #call-overlay.audio-mode #remote-video {
    opacity: 0; width: 2px; height: 2px; right: 0; bottom: 0; left: auto; top: auto; inset: auto;
  }
  #local-video {
    position: absolute; right: max(14px, env(safe-area-inset-right)); bottom: max(94px, calc(env(safe-area-inset-bottom) + 77px));
    width: clamp(94px, 23vw, 224px); height: auto; max-height: 28%;
    object-fit: contain; border-radius: 14px; border: 2px solid rgba(255,255,255,0.6);
    background: #000; transform: scaleX(-1); z-index: 2;
  }
  #call-overlay.audio-mode #local-video { display: none; }
  #call-center { position: relative; z-index: 1; text-align: center; padding: 20px; display: none; }
  #call-overlay.audio-mode #call-center { display: block; }
  #call-heart { font-size: 84px; animation: callbeat 1.3s infinite; }
  @keyframes callbeat { 0%,100% { transform: scale(1); } 50% { transform: scale(1.18); } }
  #call-title { font-size: 22px; font-weight: 600; margin-top: 10px; }
  #call-status {
    position: absolute; top: max(14px, env(safe-area-inset-top)); left: 0; right: 0; text-align: center; z-index: 3;
    font-size: 17px; font-weight: 600; text-shadow: 0 1px 6px rgba(0,0,0,0.7);
  }
  #call-controls {
    position: absolute; bottom: max(12px, env(safe-area-inset-bottom)); left: 0; right: 0; z-index: 3;
    display: flex; justify-content: center; gap: 22px;
  }
  .ctl {
    width: clamp(44px, 12vmin, 62px); height: clamp(44px, 12vmin, 62px); border-radius: 50%; border: none; cursor: pointer;
    font-size: 24px; color: #fff; background: rgba(255,255,255,0.22);
    backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  }
  #call-quality {
    position: absolute; z-index: 3; left: max(12px, env(safe-area-inset-left));
    top: max(12px, env(safe-area-inset-top)); background: #000a; border-radius: 16px;
    padding: 5px 9px; font-size: 12px; font-variant-numeric: tabular-nums;
  }
  #resume-call-media {
    position: absolute; z-index: 3; padding: 12px 18px; border: 0; border-radius: 12px;
    background: #fff; color: #381124; font: inherit; cursor: pointer;
  }
  @media (orientation: landscape) and (max-height: 500px) {
    #call-controls { left: auto; right: max(12px, env(safe-area-inset-right)); flex-direction: column; bottom: 50%; transform: translateY(50%); gap: 9px; }
    #remote-video { width: calc(100% - max(70px, env(safe-area-inset-right) + 60px)); }
    #local-video { right: max(76px, calc(env(safe-area-inset-right) + 64px)); bottom: max(10px, env(safe-area-inset-bottom)); }
    #call-heart { font-size: 56px; }
  }
  .ctl.off { background: rgba(255,255,255,0.9); color: #333; }
  .ctl.hang { background: #e53935; }

  #incoming, #invite {
    position: fixed; inset: 0; z-index: 3500; background: rgba(0,0,0,0.75);
    display: flex; align-items: center; justify-content: center;
  }
  #invite { z-index: 3400; }
  .in-card {
    width: 88%; max-width: 340px; text-align: center; padding: 28px 22px;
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
`;
document.head.appendChild(style);

// ---------- Call screen, incoming call card, Ludo invitation card ----------
const root = document.createElement("div");
root.innerHTML = `
  <div id="call-overlay" hidden>
    <video id="remote-video" autoplay playsinline></video>
    <video id="local-video" autoplay playsinline muted></video>
    <div id="call-status"></div>
    <div id="call-quality" hidden></div>
    <button id="resume-call-media" type="button" hidden>Resume call playback</button>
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

  <div id="invite" hidden>
    <div class="in-card">
      <div class="big">🎲</div>
      <div class="txt" id="invite-text">Ludo invitation</div>
      <div class="row">
        <button id="invite-no" class="decline" aria-label="Decline invitation">✖</button>
        <button id="invite-yes" class="accept" aria-label="Accept invitation">✔</button>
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
const callQuality = document.getElementById("call-quality");
const resumeMedia = document.getElementById("resume-call-media");
const callTitle = document.getElementById("call-title");
const btnMute = document.getElementById("btn-mute");
const btnCam = document.getElementById("btn-cam");
const incomingBox = document.getElementById("incoming");
const incomingText = document.getElementById("incoming-text");
const inviteBox = document.getElementById("invite");
const inviteText = document.getElementById("invite-text");
const toast = document.getElementById("call-toast");

// ---------- Buttons in the chat header ----------
const header = document.querySelector("#chat-box header");
const logoutBtn = document.getElementById("logout-btn");
let audioCallBtn = null;
let videoCallBtn = null;

if (header && logoutBtn) {
  const actions = document.createElement("div");
  actions.className = "hdr-actions";

  const ludoBtn = document.createElement("button");
  ludoBtn.className = "hdr-call-btn";
  ludoBtn.textContent = "🎲 Play Ludo";
  ludoBtn.title = "Invite to play Ludo";

  const mapBtn = document.createElement("button");
  mapBtn.className = "hdr-call-btn";
  mapBtn.textContent = "📍 Share or view location";
  mapBtn.title = "Share or view location";

  audioCallBtn = document.createElement("button");
  audioCallBtn.className = "hdr-call-btn";
  audioCallBtn.textContent = "☎";
  audioCallBtn.setAttribute("aria-label", "Voice call");
  audioCallBtn.title = "Voice call";

  videoCallBtn = document.createElement("button");
  videoCallBtn.className = "hdr-call-btn journal-video-btn";
  videoCallBtn.textContent = "";
  videoCallBtn.setAttribute("aria-label", "Video call");
  videoCallBtn.title = "Video call";

  const more = document.createElement("details");
  more.className = "journal-menu";
  const summary = document.createElement("summary");
  summary.textContent = "⋯";
  summary.setAttribute("aria-label", "Chat options");
  const panel = document.createElement("div");
  panel.className = "journal-menu-panel";
  const presence = document.createElement("button");
  presence.type = "button";
  presence.id = "presence-toggle";
  presence.textContent = "Online status settings";
  const sound = document.createElement("button");
  sound.type = "button";
  sound.textContent = "Toggle message sounds";
  sound.addEventListener("click", () => document.querySelector(".sound-toggle")?.click());
  panel.append(mapBtn, ludoBtn, presence, sound, logoutBtn);
  more.append(summary, panel);
  header.append(actions);
  actions.append(audioCallBtn, videoCallBtn, more);
  document.dispatchEvent(new Event("journal-menu-ready"));
  panel.addEventListener("click", (event) => {
    if (event.target.closest("button")) more.open = false;
  });
  document.addEventListener("click", (event) => {
    if (more.open && !more.contains(event.target)) more.open = false;
  });

  mapBtn.addEventListener("click", () => { location.href = "location.html"; });
  ludoBtn.addEventListener("click", inviteToLudo);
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

function shortName(n) {
  return (n || "Someone").split(" ")[0];
}

// ---------- Call history message in the chat ----------
async function logCall(info, outcome, duration) {
  if (!info || !auth.currentUser) return;
  try {
    // Both people try to save the same message ID. Only the first one succeeds.
    await setDoc(doc(db, "messages", "call_" + info.id), {
      type: "call",
      mode: info.mode,
      callerUid: info.callerUid,
      outcome,
      duration: Math.max(0, Math.round(duration || 0)),
      uid: auth.currentUser.uid,
      createdAt: serverTimestamp(),
      seen: false
    });
  } catch (e) { /* the other person already saved it */ }
}

// ---------- Call state ----------
let pc = null;
let localStream = null;
let callRef = null;
let currentCall = null;    // { id, mode, callerUid }
let inCall = false;
let answered = false;
let unsubs = [];
let pendingRemote = [];
let localQueue = [];
let ringTimeout = null;
let timerInterval = null;
let connectedAt = 0;

function formatSecs(s) {
  const m = Math.floor(s / 60);
  return m + ":" + String(s % 60).padStart(2, "0");
}
function setCallStatus(text) { callStatus.textContent = relayTest ? "Cloudflare relay test · " + text : text; }

async function getMedia(mode) {
  const wantsVideo = mode === "video";
  const portrait = matchMedia("(orientation: portrait) and (pointer: coarse)").matches;
  localStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: { ideal: true },
      noiseSuppression: { ideal: true },
      autoGainControl: { ideal: true },
      channelCount: { ideal: 1 }
    },
    video: wantsVideo ? {
      facingMode: { ideal: "user" },
      width: { ideal: portrait ? 1080 : 1920 },
      height: { ideal: portrait ? 1920 : 1080 },
      frameRate: { ideal: 30 },
      resizeMode: { ideal: "none" }
    } : false
  });
  const camera = localStream.getVideoTracks()[0];
  if (camera && "contentHint" in camera) camera.contentHint = "detail";
  localVideo.srcObject = wantsVideo ? localStream : null;
}

function updateRemoteQuality() {
  const width = remoteVideo.videoWidth;
  const height = remoteVideo.videoHeight;
  const visible = !overlay.hidden && !overlay.classList.contains("audio-mode") && width && height;
  callQuality.hidden = !visible;
  callQuality.textContent = visible ? width + " × " + height : "";
}
remoteVideo.addEventListener("resize", updateRemoteQuality);

async function playRemoteMedia() {
  const stream = remoteVideo.srcObject;
  try {
    await remoteVideo.play();
    if (remoteVideo.srcObject === stream) resumeMedia.hidden = true;
  } catch (error) {
    if (error.name === "NotAllowedError" && remoteVideo.srcObject === stream && !overlay.hidden) {
      resumeMedia.hidden = false;
    }
  }
}
resumeMedia.addEventListener("click", playRemoteMedia);

async function preferCameraResolution(peer) {
  const sender = peer.getSenders().find(({ track }) => track?.kind === "video");
  if (!sender || !sender.setParameters) return;
  const parameters = sender.getParameters();
  if (!parameters.encodings?.length) return;
  parameters.degradationPreference = "maintain-resolution";
  try {
    await sender.setParameters(parameters);
  } catch {
    // Older engines may reject this hint. The negotiated defaults still work.
  }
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
  btnMute.setAttribute("aria-label", "Mute microphone");
  btnCam.textContent = "📷";
  btnCam.classList.remove("off");
  btnCam.setAttribute("aria-label", "Turn camera off");
  setCallStatus(status);
  overlay.hidden = false;
  updateRemoteQuality();
  setCallButtonsDisabled(true);
}

function createPeer(iceServers) {
  pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: relayTest ? "relay" : "all" });
  pendingRemote = [];
  connectedAt = 0;

  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));

  pc.ontrack = (e) => {
    if (e.streams[0]) {
      remoteVideo.srcObject = e.streams[0];
    } else {
      const stream = remoteVideo.srcObject || new MediaStream();
      if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
      remoteVideo.srcObject = stream;
    }
    void playRemoteMedia();
  };

  pc.onicecandidate = (e) => {
    if (e.candidate) sendCandidate(e.candidate);
  };

  pc.onconnectionstatechange = () => {
    if (!pc) return;
    const s = pc.connectionState;
    if (s === "connected") {
      void preferCameraResolution(pc);
      clearTimeout(ringTimeout);
      if (!connectedAt) connectedAt = Date.now();
      clearInterval(timerInterval);
      timerInterval = setInterval(() => {
        setCallStatus(formatSecs(Math.floor((Date.now() - connectedAt) / 1000)));
      }, 500);
      setCallStatus("0:00");
    } else if (s === "disconnected") {
      clearInterval(timerInterval);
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
  answered = false;
  localQueue = [];

  try {
    await getMedia(mode);
  } catch (err) {
    inCall = false;
    showToast(mediaErrorText(err), 6000);
    return;
  }

  try {
    createPeer(await loadIceServers());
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
    currentCall = { id: ref.id, mode, callerUid: auth.currentUser.uid };
    localQueue.splice(0).forEach(sendCandidate);

    unsubs.push(onSnapshot(callRef, async (snap) => {
      const d = snap.data();
      if (!d || !pc) return;
      if (d.status === "ended" || d.status === "declined") {
        const declined = d.status === "declined";
        endCall(false, declined ? "Call declined" : "Call ended", declined ? "declined" : "missed");
        return;
      }
      if (d.answer && !pc.currentRemoteDescription) {
        answered = true;
        setCallStatus("Connecting...");
        await pc.setRemoteDescription(new RTCSessionDescription(d.answer));
        flushPendingRemote();
      }
    }));
    listenForCandidates();

    // give up after 2 minutes of ringing
    ringTimeout = setTimeout(() => {
      if (inCall && !answered) endCall(true, "No answer", "missed");
    }, RING_MS);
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
    ringTimer = setInterval(() => {
      beep();
      setTimeout(beep, 450);
      if (navigator.vibrate) navigator.vibrate([400, 200, 400]);
    }, 2000);
  } catch (e) { /* sound is optional */ }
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
  incomingTimeout = setTimeout(() => dismissIncoming(true), RING_MS);
}

function dismissIncoming(logMissed) {
  clearTimeout(incomingTimeout);
  const id = incomingId;
  const data = incomingData;
  incomingBox.hidden = true;
  incomingId = null;
  incomingData = null;
  stopRing();
  if (logMissed && id && data) {
    logCall({ id, mode: data.mode, callerUid: data.callerUid }, "missed", 0);
  }
}

document.getElementById("btn-decline").addEventListener("click", () => {
  if (!incomingId) return;
  const id = incomingId;
  const data = incomingData;
  dismissIncoming(false);
  updateDoc(doc(db, "calls", id), { status: "declined" }).catch(() => {});
  logCall({ id, mode: data.mode, callerUid: data.callerUid }, "declined", 0);
});

document.getElementById("btn-accept").addEventListener("click", async () => {
  if (!incomingId || inCall) return;
  const id = incomingId;
  const data = incomingData;
  dismissIncoming(false);
  await acceptCall(id, data);
});

async function acceptCall(id, data) {
  inCall = true;
  answered = true;
  callRef = doc(db, "calls", id);
  currentCall = { id, mode: data.mode, callerUid: data.callerUid };

  try {
    await getMedia(data.mode);
  } catch (err) {
    inCall = false;
    updateDoc(callRef, { status: "declined" }).catch(() => {});
    logCall(currentCall, "declined", 0);
    callRef = null;
    currentCall = null;
    showToast(mediaErrorText(err), 6000);
    return;
  }

  try {
    createPeer(await loadIceServers());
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

// ---------- End a call ----------
function endCall(updateRemote, message, hint) {
  if (!inCall) return;
  inCall = false;

  const info = currentCall;
  const duration = connectedAt ? Math.round((Date.now() - connectedAt) / 1000) : 0;
  const outcome = connectedAt ? "completed" : (hint || "missed");

  clearTimeout(ringTimeout);
  clearInterval(timerInterval);
  unsubs.forEach((u) => u());
  unsubs = [];

  if (updateRemote && callRef) updateDoc(callRef, { status: "ended" }).catch(() => {});
  if (info) logCall(info, outcome, duration);

  if (pc) { pc.onconnectionstatechange = null; pc.close(); pc = null; }
  if (localStream) localStream.getTracks().forEach((t) => t.stop());
  localStream = null;
  remoteVideo.srcObject = null;
  localVideo.srcObject = null;

  callRef = null;
  currentCall = null;
  connectedAt = 0;
  answered = false;
  localQueue = [];
  pendingRemote = [];
  overlay.hidden = true;
  resumeMedia.hidden = true;
  updateRemoteQuality();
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
  btnMute.setAttribute("aria-label", track.enabled ? "Mute microphone" : "Unmute microphone");
});

btnCam.addEventListener("click", () => {
  if (!localStream) return;
  const track = localStream.getVideoTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  btnCam.textContent = track.enabled ? "📷" : "🚫";
  btnCam.classList.toggle("off", !track.enabled);
  btnCam.setAttribute("aria-label", track.enabled ? "Turn camera off" : "Turn camera on");
});

// closing the tab ends the call for the other person too
window.addEventListener("pagehide", () => {
  if (inCall && callRef) updateDoc(callRef, { status: "ended" }).catch(() => {});
});

// ---------- Ludo invitations ----------
function openGame(id) {
  const url = "ludo.html?g=" + encodeURIComponent(id);
  if (inCall) {
    // keep the call running in this tab and open the game in a new one
    const w = window.open(url, "_blank");
    if (!w) showToast("Allow pop-ups to open Ludo during a call, or end the call first.", 6000);
  } else {
    location.href = url;
  }
}

function freshGameState() {
  return {
    pieces: { host: [-1, -1, -1, -1], guest: [-1, -1, -1, -1] },
    turn: "host",
    dice: null,
    lastRoll: null,
    rolls: 0,
    winner: null,
    lastEvent: ""
  };
}

async function inviteToLudo() {
  try {
    const uid = auth.currentUser.uid;
    const snap = await getDocs(query(collection(db, "games"), where("status", "in", ["invited", "playing"])));

    // continue a game or an invitation that already exists
    let existing = null;
    snap.forEach((d) => {
      const g = d.data();
      if (g.hostUid !== uid && g.guestUid !== uid) return;
      const age = g.createdAt ? Date.now() - g.createdAt.toMillis() : 0;
      if (g.status === "playing" || (g.status === "invited" && g.hostUid === uid && age < INVITE_MS)) {
        existing = d.id;
      }
    });
    if (existing) { openGame(existing); return; }

    const ref = await addDoc(collection(db, "games"), {
      ...freshGameState(),
      status: "invited",
      hostUid: uid,
      hostName: auth.currentUser.displayName || "Someone",
      guestUid: null,
      guestName: null,
      createdAt: serverTimestamp()
    });
    openGame(ref.id);
  } catch (err) {
    console.error(err);
    showToast("Could not start Ludo. Check your Firestore rules.", 6000);
  }
}

let inviteId = null;
let inviteTimeout = null;

function showInvite(id, data) {
  inviteId = id;
  inviteText.textContent = shortName(data.hostName) + " invites you to play Ludo 🎲";
  inviteBox.hidden = false;
  clearTimeout(inviteTimeout);
  inviteTimeout = setTimeout(hideInvite, INVITE_MS);
}

function hideInvite() {
  clearTimeout(inviteTimeout);
  inviteBox.hidden = true;
  inviteId = null;
}

document.getElementById("invite-no").addEventListener("click", () => {
  if (!inviteId) return;
  const id = inviteId;
  hideInvite();
  updateDoc(doc(db, "games", id), { status: "declined" }).catch(() => {});
});

document.getElementById("invite-yes").addEventListener("click", async () => {
  if (!inviteId) return;
  const id = inviteId;
  hideInvite();
  try {
    await updateDoc(doc(db, "games", id), {
      status: "playing",
      guestUid: auth.currentUser.uid,
      guestName: auth.currentUser.displayName || "Someone",
      startedAt: serverTimestamp()
    });
    openGame(id);
  } catch (err) {
    showToast("Could not join the game.", 5000);
  }
});

// ---------- Listen for incoming calls and invitations ----------
let unsubIncoming = null;
let unsubInvites = null;

onAuthStateChanged(auth, (user) => {
  if (unsubIncoming) { unsubIncoming(); unsubIncoming = null; }
  if (unsubInvites) { unsubInvites(); unsubInvites = null; }
  dismissIncoming(false);
  hideInvite();
  if (!user) return;

  unsubIncoming = onSnapshot(
    query(collection(db, "calls"), where("status", "==", "ringing")),
    (snap) => {
      snap.docChanges().forEach((ch) => {
        const data = ch.doc.data();
        if (ch.type === "added") {
          if (data.callerUid === user.uid) return;       // my own call
          if (inCall || incomingId) return;              // already busy
          const created = data.createdAt ? data.createdAt.toMillis() : Date.now();
          if (Date.now() - created > RING_MS + 10000) return;   // old, abandoned call
          showIncoming(ch.doc.id, data);
        } else if (ch.type === "removed" && ch.doc.id === incomingId) {
          dismissIncoming(true);                         // caller hung up or timed out
        }
      });
    },
    () => { /* not allowed on this account: ignore */ }
  );

  unsubInvites = onSnapshot(
    query(collection(db, "games"), where("status", "==", "invited")),
    (snap) => {
      snap.docChanges().forEach((ch) => {
        const data = ch.doc.data();
        if (ch.type === "added") {
          if (data.hostUid === user.uid || inviteId) return;
          const created = data.createdAt ? data.createdAt.toMillis() : Date.now();
          if (Date.now() - created > INVITE_MS + 10000) return;
          showInvite(ch.doc.id, data);
        } else if (ch.type === "removed" && ch.doc.id === inviteId) {
          hideInvite();   // cancelled by the person who invited
        }
      });
    },
    () => { /* ignore */ }
  );
});
