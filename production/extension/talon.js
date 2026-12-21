(() => {
  if (location.pathname === "/signin" || location.pathname.startsWith("/signin/")) return;
  const origin = location.origin;
  const token = (value) => typeof value === "string" && value.length > 0 && value.length <= 200;
  const instant = (value) => Number.isSafeInteger(value) && Math.abs(value) <= 8.64e15;
  const post = (message) => window.postMessage({ source: "talon-extension", ...message }, origin);

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== origin) return;
    const message = event.data;
    if (message?.source !== "talon-page") return;
    if (message.type === "block") {
      const block = message.block;
      if (
        block !== null &&
        (!token(block?.id) || typeof block.title !== "string" || !instant(block.end))
      )
        return;
      void chrome.runtime
        .sendMessage({
          source: "talon-page",
          type: "block",
          block: block && { id: block.id, title: block.title, end: block.end },
        })
        .catch(() => {});
    } else if (message.type === "visit-seen" && token(message.id)) {
      void chrome.runtime
        .sendMessage({ source: "talon-page", type: "visit-seen", id: message.id })
        .catch(() => {});
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message?.source !== "talon-extension") return;
    if (message.type === "hello" && token(message.version)) {
      post({ type: "hello", version: message.version });
      respond(true);
    } else if (message.type === "visit") {
      const visit = message.visit;
      if (
        !token(visit?.id) ||
        !token(visit.blockId) ||
        !instant(visit.start) ||
        !Number.isSafeInteger(visit.minutes) ||
        visit.minutes < 2
      )
        return;
      const { id, start, minutes, blockId } = visit;
      post({ type: "visit", visit: { id, start, minutes, blockId } });
      respond(true);
    }
  });

  post({ type: "hello", version: chrome.runtime.getManifest().version });
})();
