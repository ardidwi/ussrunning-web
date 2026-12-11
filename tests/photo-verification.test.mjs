// UI Phase 1: photo verification badge. Owner rule: verified only after review (approved AND reviewed_at).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInThisContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(file, imports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  const module = { exports: {} };
  runInThisContext(`(function(require,module,exports){${outputText}\n})`, { filename: file })(
    id => Object.hasOwn(imports, id) ? imports[id] : require(id), module, module.exports);
  return module.exports;
}
const pv = load("lib/member/photo-verification.ts");
const ui = load("features/member-card/components/PhotoStatus.tsx");
const avatar = load("features/member-card/components/MemberAvatar.tsx", {
  "./PhotoStatus": ui, "../utils/presentation": { initials: () => "FR" } });
const html = (verification, audience) => renderToStaticMarkup(createElement(ui.PhotoStatus, { verification, audience }));

test("verified only after an admin review; automatic approval is 'under review'", () => {
  assert.deepEqual(pv.photoVerification("approved", "2026-12-01T00:00:00Z", null), { state: "verified", reason: null });
  assert.deepEqual(pv.photoVerification("approved", null, null), { state: "review", reason: null });
  assert.deepEqual(pv.photoVerification("approved", "", null), { state: "review", reason: null });
  assert.deepEqual(pv.photoVerification("pending", null, null), { state: "review", reason: null });
  assert.deepEqual(pv.photoVerification("rejected", "2026-12-01T00:00:00Z", "  Face hidden "), { state: "rejected", reason: "Face hidden" });
  assert.deepEqual(pv.photoVerification(null, null, null), { state: "none", reason: null });
  assert.deepEqual(pv.photoVerification("weird", "x", "y"), { state: "none", reason: null });
});

test("every state is words, not colour; the check mark is decorative", () => {
  const v = html({ state: "verified", reason: null }, "member");
  assert.match(v, />Photo verified</);
  assert.match(v, /aria-hidden="true"/);
  assert.match(html({ state: "review", reason: null }, "member"), /Photo under review/);
  assert.equal(html({ state: "none", reason: null }, "member"), "");
});

test("rejected shows the reason to the member and admins, and nothing to staff", () => {
  const r = { state: "rejected", reason: "Face <hidden>" };
  assert.match(html(r, "member"), /Photo needs update.*Face &lt;hidden&gt;/);
  assert.match(html(r, "admin"), /Photo needs update.*Reason: Face &lt;hidden&gt;/);
  assert.equal(html(r, "staff"), "");
  assert.equal(pv.staffPhotoState(r), "none");
  assert.equal(pv.staffPhotoState({ state: "verified", reason: null }), "verified");
});

test("the avatar carries the corner badge only for a verified photo", () => {
  const photo = { id: "a", url: "https://example.test/a.webp", altText: "Member avatar", width: 64, height: 64 };
  const on = renderToStaticMarkup(createElement(avatar.MemberAvatar, { avatar: photo, displayName: "F R", verified: true }));
  const off = renderToStaticMarkup(createElement(avatar.MemberAvatar, { avatar: photo, displayName: "F R", verified: false }));
  const none = renderToStaticMarkup(createElement(avatar.MemberAvatar, { avatar: null, displayName: "F R", verified: true }));
  assert.match(on, /uss-photo-verified-mark/);
  assert.doesNotMatch(off, /uss-photo-verified-mark/);
  assert.doesNotMatch(none, /uss-photo-verified-mark/, "no badge on initials");
});
