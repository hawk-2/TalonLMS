/// <reference types="vite/client" />
import { Controller } from "@mercuryworkshop/scramjet-controller";
import EpoxyClient from "@mercuryworkshop/epoxy-transport";

const status = document.getElementById("status")!;
const frame = document.getElementById("frame") as HTMLIFrameElement;
const fallback = document.getElementById("fallback")!;
const cbEl = document.getElementById("cb")!;
const copy = document.getElementById("copy") as HTMLButtonElement;

const CALLBACK = /^https:\/\/sts\.sky\.blackbaud\.com\/azureadb2c\/v2\/callback\/bbid\/?\?([^#]*)/i;
const isCallback = (url: string) => {
  const match = CALLBACK.exec(String(url || "").trim());
  if (!match) return false;
  const keys = match[1].split("&").map((pair) => pair.split("=")[0]);
  return keys.includes("state") && keys.includes("code");
};

const params = new URLSearchParams(location.search);
const targetRaw = params.get("url") || location.hash.slice(1);
const attempt = params.get("attempt") || "";

function targetUrl() {
  if (!targetRaw) return "";
  try {
    const url = new URL(targetRaw);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function report(callbackUrl: string) {
  status.textContent = "Sign-in captured. Returning to Talon…";
  cbEl.textContent = callbackUrl;
  fallback.classList.add("show");
  copy.hidden = false;
  copy.onclick = async () => {
    try { await navigator.clipboard?.writeText(callbackUrl); copy.textContent = "Copied"; } catch {}
  };
  const message = { type: "talon:blackbaud-callback", url: callbackUrl, attempt };
  try { window.opener?.postMessage(message, window.location.origin); } catch {}
  try { window.opener?.postMessage(message, "*"); } catch {}
}

async function main() {
  const target = targetUrl();
  if (!target) {
    status.textContent = "Missing sign-in URL.";
    return;
  }
  if (!("serviceWorker" in navigator)) {
    status.textContent = "This browser does not support the sign-in proxy.";
    return;
  }

  status.textContent = "Starting secure sign-in proxy…";
  const config = await fetch("/signin-proxy/config.json", { cache: "no-store" }).then((r) => r.json());
  const registration = await navigator.serviceWorker.register("/signin-proxy/sw.js", { scope: "/signin-proxy/" });
  await navigator.serviceWorker.ready;
  const sw = navigator.serviceWorker.controller || registration.active;
  if (!sw) throw new Error("Service worker did not start");

  const controller = new Controller({
    serviceworker: sw,
    transport: new EpoxyClient({ wisp: config.wisp }) as any,
    config: {
      prefix: "/signin-proxy/~/",
      scramjetPath: "/signin-proxy/scramjet/scramjet.js",
      injectPath: "/signin-proxy/controller/controller.inject.js",
      wasmPath: "/signin-proxy/scramjet/scramjet.wasm",
      virtualWasmPath: "scramjet.wasm.js",
      codec: {
        encode: (url: string) => (url ? encodeURIComponent(url) : url),
        decode: (url: string) => (url ? decodeURIComponent(url) : url),
      },
    },
  } as any);
  await controller.wait();
  const ctlFrame = controller.createFrame(frame);

  ctlFrame.hooks.fetch.before.tap("talon-callback", (ctx: any) => {
    const raw = ctx.rawUrl || ctx.url?.href || String(ctx.url || "");
    if (isCallback(raw)) {
      report(raw);
      ctx.respondWith(new Response("Signed in. You can return to Talon.", {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8" },
      }));
    }
  });

  status.textContent = "Waiting for sign-in…";
  ctlFrame.go(target);
}

main().catch((err) => {
  console.error(err);
  status.textContent = "Could not start the sign-in proxy.";
  fallback.classList.add("show");
  cbEl.textContent = String((err as Error)?.message || err);
});
