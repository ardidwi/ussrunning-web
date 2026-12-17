import localFont from "next/font/local";

/**
 * USS HER handwriting (owner decisions 17 Dec 2026): Lobster Two, the face named by the HER V2 prototype, SIL OFL 1.1
 * (components/dashboard/fonts/lobster-two/OFL.txt and README.md). Self-hosted woff2 subsets of the official google/fonts
 * files: Italic 400 (Latin, taglines) and Bold Italic 700 (glyphs H/e/r only, the prototype's "Her" lockup). No runtime
 * request to Google or any CDN. preload is off, so Classic member pages never download it; the CSS variable exists only on
 * the HER member shell (see MemberDashboardShell), so public, auth and Control Room pages cannot use it.
 */
export const herHandwriting = localFont({
  src: [
    { path: "./fonts/lobster-two/LobsterTwo-Italic-latin.woff2", weight: "400", style: "italic" },
    { path: "./fonts/lobster-two/LobsterTwo-BoldItalic-her.woff2", weight: "700", style: "italic" },
  ],
  display: "swap",
  preload: false,
  fallback: ["cursive"],
  variable: "--her-font-handwriting",
});
