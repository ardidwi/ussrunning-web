"use client";

import type { CSSProperties } from "react";
import { reloadPage } from "./recovery";

export function ReloadButton({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <button type="button" className={className} style={style} onClick={reloadPage}>
      Reload
    </button>
  );
}
