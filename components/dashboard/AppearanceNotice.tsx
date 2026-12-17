"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { dismissAppearanceNotice } from "@/lib/member/appearance-actions";

export function AppearanceNotice() {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  return (
    <aside className="uss-appearance-notice" aria-label="Appearance notice">
      <p>Appearance settings are available in MY USS. Choose how it looks in Settings.</p>
      <div>
        <Link href="/dashboard/settings#appearance">Appearance settings</Link>
        <Button variant="secondary" loading={pending} loadingLabel="Dismissing…" onClick={() => {
          if (inFlight.current) return;
          inFlight.current = true;
          setFailed(false);
          startTransition(async () => {
            try {
              const dismissed = await dismissAppearanceNotice();
              if (dismissed) {
                document.getElementById("member-content")?.focus({ preventScroll: true });
              } else {
                setFailed(true);
              }
            }
            catch { setFailed(true); }
            finally { inFlight.current = false; }
          });
        }}>Dismiss</Button>
      </div>
      {failed && <p role="alert" className="uss-field-error">We couldn&apos;t dismiss this notice. Try again.</p>}
    </aside>
  );
}
