"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- Recovery links need full navigation when client routing has failed. */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ReloadButton } from "./ReloadButton";
import {
  CHUNK_NOTICE,
  isChunkLoadFailure,
  reloadPage,
  serverSupportReference,
  subscribeToConnection,
  type ErrorPageProps,
} from "./recovery";

const panel: CSSProperties = {
  display: "grid",
  alignItems: "center",
  minHeight: "100svh",
  boxSizing: "border-box",
  padding: "clamp(1.25rem, 6vw, 5rem)",
  backgroundColor: "var(--black, #070707)",
  color: "var(--white, #fff)",
  colorScheme: "dark",
  fontFamily: "Helvetica, Arial, sans-serif",
};

const control: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  minHeight: "2.75rem",
  boxSizing: "border-box",
  padding: "0.625rem 1rem",
  border: "1px solid currentColor",
  font: "inherit",
  fontWeight: 700,
  textDecoration: "none",
};

const primary: CSSProperties = {
  ...control,
  borderColor: "var(--off, #f3f0e8)",
  backgroundColor: "var(--off, #f3f0e8)",
  color: "var(--black, #070707)",
};

function subscribe(onChange: () => void) {
  return subscribeToConnection(window, onChange);
}

export function ErrorFallback({ error, retry }: ErrorPageProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const serverReference = serverSupportReference(error);
  const [clientReference, setClientReference] = useState<string>();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const staleChunk = online && isChunkLoadFailure(error);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (serverReference) return;

    const timer = window.setTimeout(() => {
      const suffix = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, "0");
      const reference = `C-${suffix}`;
      setClientReference(reference);
      console.info("USS client error reference", reference);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [error, serverReference]);

  const reference = serverReference ?? clientReference;
  return (
    <main style={panel}>
      <div>
        <p style={{ margin: "0 0 1.25rem", fontSize: "1rem", fontWeight: 800 }}>USS Running</p>
        <h1
          ref={heading}
          tabIndex={-1}
          style={{
            maxWidth: "16ch",
            margin: 0,
            color: "inherit",
            fontFamily: "Helvetica, Arial, sans-serif",
            fontSize: "clamp(2rem, 7vw, 4rem)",
            fontWeight: 800,
            lineHeight: 1,
            letterSpacing: "-0.04em",
            textTransform: "none",
          }}
        >
          {staleChunk ? CHUNK_NOTICE : "Something isn't working on our side."}
        </h1>
        {!staleChunk && <p style={{ margin: "1rem 0 0", lineHeight: 1.5 }}>Please try again shortly.</p>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginTop: "1.75rem" }}>
          {staleChunk ? (
            <ReloadButton style={primary} />
          ) : (
            <button type="button" style={primary} onClick={retry ?? reloadPage}>Try again</button>
          )}
          <a href="/" style={control}>Home</a>
          <a href="/dashboard" style={control}>MY USS</a>
        </div>
        {reference && <p style={{ margin: "1.25rem 0 0", color: "var(--muted, #aaa)" }}>Support reference {reference}</p>}
      </div>
    </main>
  );
}
