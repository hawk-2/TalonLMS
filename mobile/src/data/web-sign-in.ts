// Web only. A browser can't embed Blackbaud's sign-in page, so Talon opens it in a popup
// through the sign-in proxy page (web/signin-proxy, served next to the app). When Blackbaud
// redirects to its callback, the proxy page sends that address back here.

type Callback = { type: 'talon:blackbaud-callback'; url: string; attempt?: string };

const CHANNEL = 'talon-signin';
const STORAGE_KEY = 'talon.signin.callback';

export const SIGN_IN_PROXY = process.env.EXPO_PUBLIC_TALON_SIGNIN_PROXY ?? '/signin-proxy/index.html';

/**
 * Opens an empty popup. Call it straight from the button press: browsers block popups that
 * open after an await, so the address is filled in later with `showSignIn`.
 */
export function openSignInPopup(): Window | null {
  try {
    return window.open('about:blank', 'talon-signin', 'popup,width=520,height=720');
  } catch {
    return null;
  }
}

/** Points the popup at the proxy page, which loads Blackbaud's sign-in for this attempt. */
export function showSignIn(popup: Window, url: string, attempt: string) {
  const address = new URL(SIGN_IN_PROXY, window.location.origin);
  address.searchParams.set('url', url);
  address.searchParams.set('attempt', attempt);
  popup.location.href = address.toString();
}

function read(data: unknown, attempt: string): string | null {
  const message = typeof data === 'string' ? safeParse(data) : data;
  if (!message || typeof message !== 'object') return null;
  const { type, url, attempt: from } = message as Partial<Callback>;
  if (type !== 'talon:blackbaud-callback' || typeof url !== 'string') return null;
  // A callback from an older attempt can't be used: its code is tied to that attempt.
  if (from && from !== attempt) return null;
  return url;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Calls `onCallback` once with the Blackbaud callback address for this attempt. The proxy page
 * sends it three ways (to the opener, on a broadcast channel and through local storage), since
 * a sign-in page can cut the popup off from its opener. Returns a function that stops listening.
 */
export function waitForCallback(attempt: string, onCallback: (url: string) => void): () => void {
  let done = false;
  const deliver = (url: string | null) => {
    if (!url || done) return;
    done = true;
    stop();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage can be off in private windows; the callback still arrived another way.
    }
    onCallback(url);
  };
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    deliver(read(event.data, attempt));
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && event.newValue) deliver(read(event.newValue, attempt));
  };
  let channel: BroadcastChannel | undefined;
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event) => deliver(read(event.data, attempt));
  } catch {
    // Older browsers have no BroadcastChannel; the other two routes still work.
  }
  window.addEventListener('message', onMessage);
  window.addEventListener('storage', onStorage);
  function stop() {
    window.removeEventListener('message', onMessage);
    window.removeEventListener('storage', onStorage);
    channel?.close();
  }
  return stop;
}
