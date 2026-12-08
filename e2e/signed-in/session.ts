import type { BrowserContext } from "@playwright/test";

export type Persona = "member" | "incomplete" | "suspended" | "deactivated" | "unverified" | "admin" | "super_admin" | "consent" | "waitlister" | "joiner" | "journey";

/** Signs the browser in as a synthetic harness persona (e2e/harness/seed.mjs). */
export async function signIn(context: BrowserContext, persona: Persona) {
  await context.addCookies([{
    name: "__Secure-neon-auth.session_token",
    value: "e2e-" + persona,
    domain: "localhost",
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "Lax",
  }]);
}
