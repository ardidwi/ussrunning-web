"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Cloudflare Turnstile widget (explicit render). Only mounted when the server sent a site key, so with the
 * switch off no Cloudflare script is ever loaded. Each token is single use: the parent remounts the widget
 * (new `key`) after every submit, and expiry/error clear the token so a stale one is never sent.
 */
export const TURNSTILE_SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  remove(id: string): void;
};
declare global { interface Window { turnstile?: TurnstileApi } }

let loader: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loader ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("TURNSTILE_MISSING")));
    script.onerror = () => { loader = null; reject(new Error("TURNSTILE_LOAD_FAILED")); };
    document.head.appendChild(script);
  });
  return loader;
}

export function TurnstileWidget({ siteKey, action, onToken, error }: {
  siteKey: string;
  action: "register" | "login" | "forgot" | "reset";
  onToken: (token: string) => void;
  error?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  useEffect(() => { callback.current = onToken; }, [onToken]);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let id: string | null = null;
    let live = true;
    loadTurnstile().then((api) => {
      if (!live || !box.current) return;
      id = api.render(box.current, {
        sitekey: siteKey,
        action,
        theme: "dark",
        "response-field": false,
        callback: (token: string) => { setProblem(null); callback.current(token); },
        "expired-callback": () => { callback.current(""); setProblem("The check expired. Complete it again."); },
        "error-callback": () => { callback.current(""); setProblem("The check couldn't load. Refresh the page and try again."); return true; },
      });
    }).catch(() => { if (live) setProblem("The check couldn't load. Check your connection, then refresh the page."); });
    return () => { live = false; if (id && window.turnstile) window.turnstile.remove(id); };
  }, [siteKey, action]);

  const message = error ?? problem;
  return (
    <div className="uss-field auth-challenge">
      <span className="uss-field-label" id="auth-challenge-label">Quick check</span>
      <div ref={box} aria-labelledby="auth-challenge-label" />
      <p className="uss-field-hint">This check is provided by Cloudflare to stop automated sign-ups.</p>
      <p className="uss-field-error" role="alert" aria-live="polite">{message ?? ""}</p>
    </div>
  );
}
