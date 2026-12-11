"use client";
import { useEffect, useRef } from "react";
import { recordAdminActivity } from "@/lib/authz/admin-activity-actions";

const IDLE_MS = 120 * 60_000 + 60_000; // 2 hours, plus a minute so the server clock has decided first.
const HEARTBEAT_MS = 5 * 60_000;
const EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

/**
 * 037: the server decides idleness. This only (a) tells the server about real activity at most every
 * 5 minutes, so a long edit without saving is not counted as idle, and (b) after 2 hours without any
 * input, opens the idle route, which signs out only if the server agrees.
 */
export function AdminIdleWatch({ enabled }: { enabled: boolean }) {
  const lastBeat = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    lastBeat.current = Date.now();
    let timer = window.setTimeout(expire, IDLE_MS);
    function expire() { window.location.assign("/admin/idle"); }
    function activity() {
      window.clearTimeout(timer);
      timer = window.setTimeout(expire, IDLE_MS);
      if (Date.now() - lastBeat.current < HEARTBEAT_MS) return;
      lastBeat.current = Date.now();
      void recordAdminActivity().then(result => { if (result.state === "idle") expire(); }).catch(() => {});
    }
    for (const name of EVENTS) window.addEventListener(name, activity, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of EVENTS) window.removeEventListener(name, activity);
    };
  }, [enabled]);
  return null;
}
