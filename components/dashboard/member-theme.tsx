"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { MemberTheme } from "@/lib/member/appearance-policy";

/**
 * The theme the member shell resolved on the server for this request ("classic" or "her"). Only the resolved
 * presentation theme is shared; no preference reason or profile value is exposed. Pages use it to show the HER page
 * copy from docs/design/USS-HER-PAGE-SPECS.md while Classic keeps its existing words.
 */
const MemberThemeContext = createContext<MemberTheme>("classic");

export function MemberThemeProvider({ theme, children }: { theme: MemberTheme; children: ReactNode }) {
  return <MemberThemeContext.Provider value={theme}>{children}</MemberThemeContext.Provider>;
}

export function useMemberTheme(): MemberTheme {
  return useContext(MemberThemeContext);
}

/** Renders `her` when the shell is in USS HER, otherwise `classic`. Server components may pass JSX for both. */
export function HerCopy({ classic, her }: { classic: ReactNode; her: ReactNode }) {
  return <>{useMemberTheme() === "her" ? her : classic}</>;
}
