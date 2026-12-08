const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
let audio;
let noise;
const soundKey = "pushpa-ludo-muted";
let muted = false;
try { muted = localStorage.getItem(soundKey) === "true"; } catch { /* storage unavailable */ }
const soundButton = document.getElementById("sound-btn");
const boardDie = document.getElementById("board-die");

function updateSoundButton() {
  soundButton.textContent = muted ? "Sound off" : "Sound on";
  soundButton.setAttribute("aria-pressed", String(!muted));
}
updateSoundButton();

export function unlockSound() {
  if (muted) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try { audio ??= new Audio(); } catch { return; }
  if (audio.state === "suspended") audio.resume().catch(() => {});
}
document.addEventListener("pointerdown", unlockSound, { passive: true });
document.addEventListener("keydown", unlockSound);
soundButton.addEventListener("click", () => {
  muted = !muted;
  try { localStorage.setItem(soundKey, String(muted)); } catch { /* storage unavailable */ }
  updateSoundButton();
  unlockSound();
});

function impact(delay, frequency, volume) {
  noise ??= audio.createBuffer(1, Math.ceil(audio.sampleRate * .075), audio.sampleRate);
  const samples = noise.getChannelData(0);
  if (!samples[0]) {
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-7 * i / samples.length);
  }
  const time = audio.currentTime + delay;
  const source = audio.createBufferSource();
  const resonator = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = noise;
  resonator.type = "bandpass";
  resonator.frequency.value = frequency;
  resonator.Q.value = 1.4;
  gain.gain.value = volume;
  source.connect(resonator).connect(gain).connect(audio.destination);
  source.start(time);
}

function melody(notes, spacing, type = "sine") {
  notes.forEach((note, i) => {
    const at = audio.currentTime + i * spacing;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.value = note;
    gain.gain.setValueAtTime(.001, at);
    gain.gain.exponentialRampToValueAtTime(.12, at + .015);
    gain.gain.exponentialRampToValueAtTime(.001, at + .28);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + .29);
  });
}

export function playEffect(kind) {
  if (muted || audio?.state !== "running") return;
  switch (kind) {
    case "roll":
      [0, .085, .185, .32, .48, .67, .85].forEach((at, i) => impact(at, 1780 - i * 145, .38 - i * .041));
      break;
    case "move":
      impact(0, 1700, .24);
      impact(.13, 1050, .19);
      break;
    case "capture":
      impact(0, 950, .48);
      melody([330, 196], .09, "triangle");
      break;
    case "home": melody([392, 523, 659], .1, "triangle"); break;
    case "win": melody([392, 523, 659, 784, 1047], .12, "triangle"); break;
    case "loss": melody([392, 330, 262], .17); break;
  }
}

function impactIfReady() {
  if (!muted && audio?.state === "running") impact(0, 1300, .28);
}

export function animateRoll(face, faces) {
  const duration = reduceMotion.matches ? 130 : 960;
  boardDie.hidden = false;
  boardDie.textContent = face;
  if (reduceMotion.matches) impactIfReady();
  else playEffect("roll");
  if (reduceMotion.matches) return duration;
  const path = [
    { left: "12%", top: "66%", transform: "translate(-50%, -50%) rotate(-90deg) scale(.65)", offset: 0 },
    { left: "31%", top: "36%", transform: "translate(-50%, -50%) rotate(210deg) scale(1.23)", offset: .24 },
    { left: "62%", top: "59%", transform: "translate(-50%, -50%) rotate(390deg) scale(.9)", offset: .57 },
    { left: "73%", top: "38%", transform: "translate(-50%, -50%) rotate(620deg) scale(1.1)", offset: .79 },
    { left: "76%", top: "47%", transform: "translate(-50%, -50%) rotate(720deg) scale(1)", offset: 1 }
  ];
  boardDie.animate(path, { duration, fill: "none", easing: "ease-out" });
  const spin = setInterval(() => {
    boardDie.textContent = faces[Math.floor(Math.random() * faces.length)];
  }, 66);
  setTimeout(() => {
    clearInterval(spin);
    boardDie.textContent = face;
  }, duration);
  return duration;
}

export function playReactionSound(emoji) {
  if (muted || audio?.state !== "running") return;

  if (["🎉", "👏", "😎"].includes(emoji)) {
    melody([523, 659, 784, 1047], .075, "triangle");
  } else if (["😢", "😭", "🥹"].includes(emoji)) {
    melody([392, 349, 330], .13, "sine");
  } else if (["😤", "😡"].includes(emoji)) {
    impact(0, 360, .3);
    melody([220, 196], .12, "triangle");
  } else if (["❤️", "🥰"].includes(emoji)) {
    melody([392, 523, 659], .1, "sine");
  } else {
    melody([440, 587, 784], .09, "sine");
  }
}

export function hideBoardDie() {
  boardDie.hidden = true;
}

export function animateToken(token, kind) {
  if (reduceMotion.matches) return;
  const color = kind === "capture" ? "#ff7575" : "#ffe48b";
  token.animate([
    { scale: 1, filter: "brightness(1)" },
    { scale: kind === "move" ? 1.35 : 1.7, filter: "brightness(1.55)", boxShadow: "0 0 16px " + color },
    { scale: 1, filter: "brightness(1)" }
  ], { duration: kind === "move" ? 400 : 660, easing: "ease-in-out" });
}
