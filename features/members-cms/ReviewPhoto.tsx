"use client";
import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";

type PhotoState = "loading" | "loaded" | "failed";

/**
 * Audit 2026-12-16: a private review photo is a short-lived signed URL that can take seconds to load, and showed
 * an empty black box meanwhile. This shows a loading placeholder until the image arrives, and a clear
 * "unavailable" state with a refresh (which signs new URLs on the server) if the URL is missing, expired or fails.
 */
export function ReviewPhoto({ src, alt }: { src: string | null; alt: string }) {
  // A new signed URL (after a refresh) starts over from "loading".
  return <PhotoFrame key={src ?? "none"} src={src} alt={alt} />;
}

function PhotoFrame({ src, alt }: { src: string | null; alt: string }) {
  const router = useRouter();
  const [state, setState] = useState<PhotoState>(src ? "loading" : "failed");
  const [refreshing, startRefresh] = useTransition();
  // An image served from cache can finish before hydration attaches onLoad/onError: read its state on mount.
  const attach = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete) setState(image.naturalWidth > 0 ? "loaded" : "failed");
  }, []);

  return (
    <div className="uss-admin-photo" data-state={state} aria-busy={state === "loading"}>
      {state === "loading" && (
        <div className="uss-admin-photo-placeholder uss-skeleton" role="status">
          <span>Loading photo…</span>
        </div>
      )}
      {src && state !== "failed" && (
        <img ref={attach} src={src} alt={alt} width={512} height={512} referrerPolicy="no-referrer" loading="lazy"
          onLoad={() => setState("loaded")} onError={() => setState("failed")} />
      )}
      {state === "failed" && (
        <div className="uss-admin-photo-failed">
          <p>Photo unavailable.</p>
          <Button variant="secondary" loading={refreshing} loadingLabel="Refreshing…"
            onClick={() => startRefresh(() => router.refresh())}>Refresh</Button>
        </div>
      )}
    </div>
  );
}
