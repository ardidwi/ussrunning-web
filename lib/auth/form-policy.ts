import "server-only";
import { getClientAuthPolicy } from "./policy";
import { publicChallenge } from "@/lib/security/turnstile";
import type { AuthPolicy } from "./contract";

/** Policy for the sign-up / sign-in pages: validation rules plus the public Turnstile site key when it is on. */
export function getAuthFormPolicy(): AuthPolicy {
  const challenge = publicChallenge();
  return { ...getClientAuthPolicy(), ...(challenge ? { challenge } : {}) };
}
