export type ErrorPageProps = { error: unknown; retry?: () => void };

export const CHUNK_NOTICE = "A new version of USS is available.";
export const OFFLINE_NOTICE = "You're offline. Some features may be unavailable.";
export const RESTORED_NOTICE = "Connection restored.";

export function serverSupportReference(error: unknown): string | null {
  if (!(error instanceof Error) || !("digest" in error) || typeof error.digest !== "string") {
    return null;
  }
  // Only accept the numeric hash emitted by Next, never arbitrary text from a thrown value.
  return /^\d{1,10}$/.test(error.digest) ? error.digest : null;
}

export function isChunkLoadFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  // Both Next bundlers set this name. Some older runtimes only include the chunk path.
  return error.name === "ChunkLoadError" ||
    /^Failed to load chunk (?:\S*\/)?static\/chunks\/\S+/.test(error.message);
}

export function reloadPage() {
  window.location.reload();
}

type ConnectionBrowser = Pick<Window, "addEventListener" | "removeEventListener" | "navigator">;

export function subscribeToConnection(browser: ConnectionBrowser, onChange: () => void) {
  browser.addEventListener("online", onChange);
  browser.addEventListener("offline", onChange);
  return () => {
    browser.removeEventListener("online", onChange);
    browser.removeEventListener("offline", onChange);
  };
}

export function watchConnectivity(
  browser: ConnectionBrowser,
  onNotice: (status: "offline" | "restored") => void,
) {
  let wasOffline = false;
  function update() {
    const offline = !browser.navigator.onLine;
    if (offline !== wasOffline) onNotice(offline ? "offline" : "restored");
    wasOffline = offline;
  }
  const unsubscribe = subscribeToConnection(browser, update);
  update();
  return unsubscribe;
}

export function watchChunkFailures(browser: ConnectionBrowser, onFailure: () => void) {
  function onError(event: ErrorEvent) {
    if (browser.navigator.onLine && isChunkLoadFailure(event.error)) onFailure();
  }
  function onRejection(event: PromiseRejectionEvent) {
    if (browser.navigator.onLine && isChunkLoadFailure(event.reason)) onFailure();
  }
  browser.addEventListener("error", onError);
  browser.addEventListener("unhandledrejection", onRejection);
  return () => {
    browser.removeEventListener("error", onError);
    browser.removeEventListener("unhandledrejection", onRejection);
  };
}
