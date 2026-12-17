"use client";

import { useSyncExternalStore } from "react";

const mediaQuery = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(mediaQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const unsubscribe = () => {};
const disabledSubscription = () => unsubscribe;
const inactive = () => false;
const matches = () => window.matchMedia(mediaQuery).matches;

export function useHerCursor(enabled: boolean): boolean {
  return useSyncExternalStore(enabled ? subscribe : disabledSubscription, enabled ? matches : inactive, inactive);
}
