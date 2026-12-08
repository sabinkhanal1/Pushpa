(() => {
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/" }).catch((error) => {
        console.warn("The app could not enable offline support.", error);
      });
    });
  }

  if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone) return;

  let installPrompt = null;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Install app";
  button.setAttribute("aria-label", "Install Pushpa app");
  button.style.cssText = [
    "position:fixed",
    "right:16px",
    "bottom:16px",
    "z-index:1000001",
    "border:1px solid rgba(255,255,255,.55)",
    "border-radius:999px",
    "padding:11px 16px",
    "background:linear-gradient(135deg,#a61e4d,#d63375)",
    "color:#fff",
    "font:600 14px system-ui,sans-serif",
    "box-shadow:0 6px 22px rgba(80,10,40,.28)",
    "cursor:pointer"
  ].join(";");

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    button.textContent = "Install app";
  });

  window.addEventListener("appinstalled", () => {
    button.remove();
  });

  button.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      return;
    }

    const isAndroid = /Android/i.test(navigator.userAgent);
    const isSafari = /Safari/i.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Edg/i.test(navigator.userAgent);
    const steps = isAndroid
      ? "In Chrome, open the ⋮ menu and choose “Install app” or “Add to Home screen”."
      : isSafari
        ? "In Safari, choose File → Add to Dock to keep this app on your Mac."
        : "Open your browser menu and choose “Install app” or “Create shortcut”.";
    window.alert(steps);
  });

  document.body.appendChild(button);
})();
