// AUDIT P2-8: routing decision of redirectIncompleteMember for missing, incomplete and unreadable profiles.
import test from "node:test";
import assert from "node:assert/strict";
import { loader } from "./frontend-loader.mjs";

let read = async () => ({ missing_fields: [] });
const redirects = [];
const load = loader({
  react: { cache: fn => fn },
  "next/navigation": { redirect: path => { redirects.push(path); throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;${path}` }); } },
  "@/lib/member/profile-actions": { getOwnMemberProfile: async () => ({ ok: true }) },
  "@/lib/member/member-read": { ownRecord: () => read() },
});
const { incompleteMemberRedirect, redirectIncompleteMember, ONBOARDING_PATH } = load("features/member-onboarding/server.ts");
const { AccountError } = load("lib/auth/errors.ts");
const { ProfileError } = load("lib/member/profile-errors.ts");
const fail = error => async () => { throw error; };

test("complete profile stays, incomplete profile goes to onboarding", async () => {
  assert.equal(await incompleteMemberRedirect(async () => ({ missing_fields: [] })), null);
  assert.equal(await incompleteMemberRedirect(async () => ({ missing_fields: ["avatar"] })), ONBOARDING_PATH);
});

test("missing profile row or unprovisioned account goes to onboarding", async () => {
  assert.equal(await incompleteMemberRedirect(fail(new ProfileError("PROFILE_NOT_FOUND"))), ONBOARDING_PATH);
  assert.equal(await incompleteMemberRedirect(fail(new AccountError("ACCOUNT_NOT_PROVISIONED"))), ONBOARDING_PATH);
});

test("read failures fail closed to onboarding without leaking details", async () => {
  const secret = Object.assign(new Error("connection to db.example failed for runner@example.com"), { code: "57P01" });
  for (const error of [secret, new Error("timeout"), "string failure", null]) {
    assert.equal(await incompleteMemberRedirect(fail(error)), ONBOARDING_PATH);
  }
  redirects.length = 0;
  read = fail(secret);
  await assert.rejects(redirectIncompleteMember(), /NEXT_REDIRECT/);
  assert.deepEqual(redirects, [ONBOARDING_PATH]);
  assert.ok(!redirects.join().includes("example"), "redirect target carries no error detail");
});

test("session and account-state errors do not redirect (page guards render them)", async () => {
  for (const code of ["UNAUTHENTICATED", "EMAIL_NOT_VERIFIED", "ACCOUNT_SUSPENDED", "ACCOUNT_DEACTIVATED", "AUTH_UNAVAILABLE", "AUTH_NOT_CONFIGURED"]) {
    assert.equal(await incompleteMemberRedirect(fail(new AccountError(code))), null, code);
  }
  redirects.length = 0;
  read = fail(new AccountError("UNAUTHENTICATED"));
  await redirectIncompleteMember();
  read = async () => ({ missing_fields: [] });
  await redirectIncompleteMember();
  assert.deepEqual(redirects, []);
});

test("AUDIT-01 (030): a missing privacy acknowledgment routes to onboarding, which renders and records it first", async () => {
  const { readFileSync } = await import("node:fs");
  assert.equal(await incompleteMemberRedirect(async () => ({ missing_fields: ["privacyConsent"] })), ONBOARDING_PATH);
  const page = readFileSync("app/dashboard/onboarding/page.tsx", "utf8");
  assert.match(page, /missingFields\.includes\("privacyConsent"\)/);
  assert.match(page, /needsPrivacy \? <OnboardingPrivacy/, "privacy step precedes the photo step (photo processing needs it)");
  assert.match(page, /profileIssueLabels\.privacyConsent/, "uses the existing 'Privacy acknowledgment' label");
  const step = readFileSync("features/member-onboarding/OnboardingPrivacy.tsx", "utf8");
  assert.match(step, /changes: \{ privacyConsent: true \}/, "records through the audited owner profile path");
  assert.match(step, /updateOwnMemberProfile/);
  assert.match(step, /useState\(false\)/, "never pre-ticked");
  assert.match(step, /href="\/privacy"/);
  assert.ok(!/marketingConsent/.test(step), "no marketing opt-in is bundled with the privacy acknowledgment");
  const contract = load("lib/member/contract.ts");
  assert.equal(contract.profileIssueLabels.privacyConsent, "Privacy acknowledgment");
  const completion = load("lib/member/profile-completion.ts");
  assert.deepEqual(completion.profileCompletion(["privacyConsent"]), { percentage: 80, missingFields: ["privacyConsent"] });
  const editor = readFileSync("features/member-onboarding/AvatarEditor.tsx", "utf8");
  assert.match(editor, /PRIVACY_CONSENT_REQUIRED/);
});
