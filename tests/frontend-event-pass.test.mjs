import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { loader } from "./frontend-loader.mjs";
const load = loader(),
  { qrBranding, USS_QR_LOGO } = load("features/qr/branding.ts"),
  { renderBrandedQr } = load("features/qr/render.ts"),
  { passPath, passMessages, memberCardHref } = load(
    "features/event-pass/model.ts",
  );
const ref = {
  eventId: "11111111-1111-4111-8111-111111111111",
  registrationId: "22222222-2222-4222-8222-222222222222",
};
const token = "USS-EVENT:1:" + "A".repeat(43);
test("QR defaults: USS logo, high correction and four-module quiet zone", () => {
  const c = qrBranding();
  assert.equal(c.centerLogoUrl, USS_QR_LOGO);
  assert.equal(c.errorCorrection, "H");
  assert.equal(c.quietZone, 4);
});
test("event override and explicit plain QR are supported", () => {
  assert.equal(
    qrBranding({ centerLogoUrl: "/event.svg" }).centerLogoUrl,
    "/event.svg",
  );
  assert.equal(qrBranding({ centerLogoUrl: null }).centerLogoUrl, null);
});
test("unsafe logo schemes cannot enter the rendering contract", () => {
  for (const s of [
    "javascript:alert(1)",
    "//example.com/a",
    "data:image/svg+xml,x",
  ]) {
    assert.equal(qrBranding({ centerLogoUrl: s }).centerLogoUrl, USS_QR_LOGO);
  }
});
test("oversized/nonfinite logo and padding are bounded", () => {
  const c = qrBranding({ logoScale: 900, logoPadding: 900, quietZone: 0 });
  assert.equal(c.logoScale, 0.12);
  assert.equal(c.logoPadding, 0.5);
  assert.equal(c.quietZone, 4);
  assert.equal(qrBranding({ logoScale: NaN }).logoScale, 0.1);
});
test("quiet zone upper bound avoids shrinking the readable symbol", () =>
  assert.equal(qrBranding({ quietZone: 1000 }).quietZone, 12));
test("a logo always requires high error correction", () =>
  assert.equal(qrBranding({ errorCorrection: "L" }).errorCorrection, "H"));
test("low contrast and inverted colors revert to opaque black/white", () => {
  for (const c of [
    { foreground: "#bbbbbb", background: "#ffffff" },
    { foreground: "#ffffff", background: "#000000" },
  ]) {
    const r = qrBranding(c);
    assert.equal(r.foreground, "#000000");
    assert.equal(r.background, "#ffffff");
  }
});
test("safe high contrast branding remains configurable", () =>
  assert.equal(qrBranding({ foreground: "#070707" }).foreground, "#070707"));
test("branding variations encode identical issued payload with no text transformation", async () => {
  const original = await renderBrandedQr(token);
  for (const config of [
    { centerLogoUrl: "/custom.svg" },
    { centerLogoUrl: null },
    { logoScale: 999 },
    { centerLogoUrl: "/missing.svg" },
  ]) {
    const next = await renderBrandedQr(token, config);
    assert.equal(next.svg, original.svg);
  }
  assert.ok(!original.svg.includes(token));
  assert.ok(!original.svg.includes("email"));
});
test("center logo never overlaps reserved QR structures", async () => {
  const { default: QRCode } = await import("qrcode");
  for (const value of [token, "x".repeat(120), "x".repeat(250)]) {
    const r = await renderBrandedQr(value, { logoScale: 0.12 });
    const m = QRCode.create(value, { errorCorrectionLevel: "H" }).modules;
    const half = (m.size * 0.12) / 2;
    let reserved = false;
    for (
      let y = Math.floor(m.size / 2 - half);
      y < Math.ceil(m.size / 2 + half);
      y++
    )
      for (
        let x = Math.floor(m.size / 2 - half);
        x < Math.ceil(m.size / 2 + half);
        x++
      )
        if (m.isReserved(y, x)) reserved = true;
    assert.equal(r.logoPercent === 0, reserved);
  }
});
test("empty and oversized rendering has controlled failure", async () => {
  await assert.rejects(renderBrandedQr(""));
  await assert.rejects(renderBrandedQr("x".repeat(2049)));
});
test("navigation contains only resource IDs, never a credential", () => {
  assert.ok(passPath(ref).startsWith("/dashboard/registrations/"));
  assert.ok(!passPath(ref).includes(token));
  assert.equal(memberCardHref, "/dashboard/member-card");
});
for (const code of ["REGISTRATION_NOT_FOUND", "REGISTRATION_VALIDATION_ERROR", "NETWORK_ERROR"])
  test("safe feedback for " + code, () => assert.ok(passMessages[code].length > 20));
function adapter({ registration = { ok: true, data: { id: ref.registrationId } } } = {}) {
  const calls = [];
  const forbidden = () => { throw new Error("member run view must not read or issue an Event Pass"); };
  const a = loader({
    "@/lib/registrations/registration-actions": {
      getCurrentRegistration: async (v) => { calls.push(["registration", v]); return registration; },
    },
    "@/lib/passes/pass-actions": { getCurrentEventPass: forbidden, issueCurrentEventPass: forbidden },
  })("features/event-pass/api/actions.ts");
  return { a, calls };
}
test("run view delegates the exact resource reference without client account or role", async () => {
  const { a, calls } = adapter();
  const r = await a.readRunRegistration({ ...ref, accountId: "forged", role: "super_admin" });
  assert.deepEqual(r, { ok: true, data: { registration: { id: ref.registrationId } } });
  assert.deepEqual(calls, [["registration", ref]]);
});
test("a call without a valid reference is not found, never a TypeError (production 2026-12-09)", async () => {
  const { a, calls } = adapter();
  for (const bad of [undefined, null, "x", 42, [], {}, { eventId: ref.eventId }, { eventId: 1, registrationId: 2 }])
    assert.deepEqual(await a.readRunRegistration(bad), { ok: false, code: "REGISTRATION_NOT_FOUND" }, JSON.stringify(bad) ?? "undefined");
  assert.deepEqual(calls, [], "no registration lookup for a malformed reference");
});
test("registration denial is returned as-is", async () => {
  const { a } = adapter({ registration: { ok: false, code: "UNAUTHENTICATED" } });
  assert.deepEqual(await a.readRunRegistration(ref), { ok: false, code: "UNAUTHENTICATED" });
});
test("no browser-reachable code reads or issues the member's Event Pass credential", () => {
  const grep = spawnSync("git", ["grep", "-l", "-E", "getCurrentEventPass|issueCurrentEventPass", "--", "app", "features", "components"], { encoding: "utf8" });
  assert.equal(grep.status, 1, "member UI must use the Member Card, not a per-event pass: " + grep.stdout);
  for (const file of ["features/event-pass/components/RunRegistrationScreen.tsx", "features/event-pass/components/PassEntry.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.ok(!/BrandedQrCode|barcode/.test(source), file + " renders no per-event code");
    assert.match(source, /memberCardHref/);
  }
});
test("development fixtures are independently guarded; no privileged backend action", () => {
  const source = readFileSync(
    "features/event-pass/components/PassReference.tsx",
    "utf8",
  );
  assert.match(source, /process.env.NODE_ENV\s*!==\s*"development"/);
  assert.ok(!source.includes("issueCurrentEventPass"));
  assert.match(
    readFileSync("app/design-system/qr-fixture/route.ts", "utf8"),
    /process.env.NODE_ENV\s*!==\s*"development"/,
  );
});
