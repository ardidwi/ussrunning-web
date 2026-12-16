// Audit 2026-12-16: Photo review thumbnails were an empty black box for ~3 s while the signed URL loaded, and
// a failed or missing signed URL gave no way forward. ReviewPhoto renders a loading placeholder first and a
// clear "Photo unavailable" state with a refresh (new signed URLs) when there is no usable URL.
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
const { ReviewPhoto } = load("features/members-cms/ReviewPhoto.tsx", {
  "next/navigation": { useRouter: () => ({ refresh: () => undefined }) },
  "@/components/ui": { Button: ({ loading: _l, loadingLabel: _ll, variant: _v, ...props }) => createElement("button", props) },
});
const html = (src) => renderToStaticMarkup(createElement(ReviewPhoto, { src, alt: "Profile photo submitted by Test Member" }));

test("a signed URL starts as a busy loading placeholder, with the image hidden until it loads", () => {
  const out = html("https://storage.example.test/avatar.jpg?sig=x");
  assert.match(out, /data-state="loading"/);
  assert.match(out, /aria-busy="true"/);
  assert.match(out, /role="status"[^>]*>|<div[^>]*role="status"/);
  assert.match(out, /Loading photo…/);
  assert.match(out, /<img[^>]*alt="Profile photo submitted by Test Member"/);
  assert.match(out, /referrerPolicy="no-referrer"|referrerpolicy="no-referrer"/i);
  assert.doesNotMatch(out, /Photo unavailable/);
});

test("no signed URL shows Photo unavailable with a Refresh button, never an empty box", () => {
  const out = html(null);
  assert.match(out, /data-state="failed"/);
  assert.match(out, /Photo unavailable\./);
  assert.match(out, /<button[^>]*>Refresh<\/button>/);
  assert.doesNotMatch(out, /<img/);
  assert.doesNotMatch(out, /Loading photo/);
});

test("the image reports load and error so the frame leaves the loading state either way", () => {
  const source = readFileSync("features/members-cms/ReviewPhoto.tsx", "utf8");
  assert.match(source, /onLoad=\{\(\) => setState\("loaded"\)\}/);
  assert.match(source, /onError=\{\(\) => setState\("failed"\)\}/);
  assert.match(source, /image\?\.complete/, "a cached image that finished before hydration is detected");
  assert.match(source, /key=\{src \?\? "none"\}/, "a refreshed URL starts over");
  assert.match(readFileSync("features/members-cms/AvatarReviewQueue.tsx", "utf8"), /<ReviewPhoto src=\{item\.photo\}/);
});
