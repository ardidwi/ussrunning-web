import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInThisContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { loader } from "./frontend-loader.mjs";

const require = createRequire(import.meta.url);
const recovery = loader()("components/resilience/recovery.ts");

function loadComponent(file, imports) {
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const module = { exports: {} };
  const evaluate = runInThisContext(`(function(require, module, exports) { ${compiled}\n })`, { filename: file });
  evaluate((id) => Object.hasOwn(imports, id) ? imports[id] : require(id), module, module.exports);
  return module.exports;
}

function browser(online = true) {
  return Object.assign(new EventTarget(), { navigator: { onLine: online } });
}

function dispatch(target, type, props = {}) {
  return target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
}

function chunkError() {
  return Object.assign(new Error("Failed to load a deployment asset"), { name: "ChunkLoadError" });
}

test("connectivity announces an initial offline state and only reports restored after offline", () => {
  const target = browser();
  const seen = [];
  const unsubscribe = recovery.watchConnectivity(target, (notice) => seen.push(notice));
  dispatch(target, "online");
  assert.deepEqual(seen, []);

  target.navigator.onLine = false;
  dispatch(target, "offline");
  dispatch(target, "offline");
  target.navigator.onLine = true;
  dispatch(target, "online");
  assert.deepEqual(seen, ["offline", "restored"]);

  unsubscribe();
  target.navigator.onLine = false;
  dispatch(target, "offline");
  assert.deepEqual(seen, ["offline", "restored"]);
  const initial = [];
  recovery.watchConnectivity(target, (notice) => initial.push(notice))();
  assert.deepEqual(initial, ["offline"]);
});

test("the reload prompt signal is limited to recognizable chunk failures reported while online", () => {
  const target = browser();
  let prompts = 0;
  const unsubscribe = recovery.watchChunkFailures(target, () => prompts++);
  assert.equal(dispatch(target, "error", { error: new TypeError("Failed to fetch") }), true);
  assert.equal(dispatch(target, "unhandledrejection", { reason: new Error("Failed to load chunk https://other.test/app.js") }), true);
  assert.equal(prompts, 0);

  assert.equal(dispatch(target, "error", { error: chunkError() }), true);
  assert.equal(dispatch(target, "unhandledrejection", { reason: new Error("Failed to load chunk /_next/static/chunks/a.js") }), true);
  assert.equal(prompts, 2);
  target.navigator.onLine = false;
  dispatch(target, "error", { error: chunkError() });
  assert.equal(prompts, 2);

  unsubscribe();
  target.navigator.onLine = true;
  dispatch(target, "unhandledrejection", { reason: chunkError() });
  assert.equal(prompts, 2);
});

test("Next.js redirect and not-found signals are left to the router", () => {
  const { redirect, notFound } = require("next/navigation");
  const target = browser();
  const unsubscribe = recovery.watchChunkFailures(target, () => assert.fail("unexpected reload prompt"));

  for (const signal of [() => redirect("/runs"), notFound]) {
    assert.throws(signal, (error) => {
      assert.equal(recovery.serverSupportReference(error), null);
      assert.equal(dispatch(target, "unhandledrejection", { reason: error }), true);
      return true;
    });
  }
  unsubscribe();
});

test("the reload button only reloads on explicit user action", () => {
  let reloads = 0;
  const { ReloadButton } = loadComponent("components/resilience/ReloadButton.tsx", {
    "./recovery": { reloadPage: () => reloads++ },
  });
  const button = ReloadButton({});
  assert.equal(reloads, 0);
  assert.equal(button.props.children, "Reload");
  button.props.onClick();
  assert.equal(reloads, 1);
});

const reloadModule = loadComponent("components/resilience/ReloadButton.tsx", { "./recovery": recovery });
const fallbackModule = loadComponent("components/resilience/ErrorFallback.tsx", {
  "./ReloadButton": reloadModule,
  "./recovery": recovery,
});

test("both boundaries render only a safe support reference and keep recovery actions visible", () => {
  const imports = { "@/components/resilience/ErrorFallback": fallbackModule };
  const { default: RouteError } = loadComponent("app/error.tsx", imports);
  const { default: GlobalError } = loadComponent("app/global-error.tsx", imports);
  const original = Object.assign(new Error("private exception"), {
    stack: "private stack",
    digest: "1234567890",
  });
  for (const Component of [RouteError, GlobalError]) {
    const html = renderToStaticMarkup(createElement(Component, { error: original }));
    assert.match(html, /Something isn&#x27;t working on our side\./);
    assert.match(html, /Please try again shortly\./);
    assert.match(html, />Try again<.*href="\/"[^>]*>Home<.*href="\/dashboard"[^>]*>MY USS</);
    assert.match(html, /Support reference 1234567890/);
    assert.doesNotMatch(html, /private exception|private stack/);
  }
  const global = renderToStaticMarkup(createElement(GlobalError, { error: original }));
  assert.match(global, /<html lang="en">.*<body[^>]*>.*<\/body><\/html>/);
  const stale = renderToStaticMarkup(createElement(RouteError, { error: chunkError() }));
  assert.match(stale, /A new version of USS is available\./);
  assert.match(stale, />Reload</);
  assert.doesNotMatch(stale, /Failed to load a deployment asset/);
  const invalid = Object.assign(new Error("private exception"), { digest: "private-ticket\n1234" });
  assert.doesNotMatch(renderToStaticMarkup(createElement(RouteError, { error: invalid })), /private-ticket|private exception/);
});

test("the layout mounts one shared notice component with persistent status regions", () => {
  const { BrowserNotices } = loadComponent("components/resilience/BrowserNotices.tsx", {
    "./ReloadButton": reloadModule,
    "./recovery": recovery,
    "./BrowserNotices.module.css": { notices: "notices" },
  });
  const html = renderToStaticMarkup(createElement(BrowserNotices));
  assert.equal((html.match(/role="status"/g) ?? []).length, 2);
  assert.doesNotMatch(html, /You're offline|Connection restored|Reload/);
  const layout = readFileSync("app/layout.tsx", "utf8");
  assert.equal((layout.match(/<BrowserNotices \/>/g) ?? []).length, 1);
});

test("test-only boundary route is a 404 unless USS_TEST_BOUNDARIES=1 and never ships enabled", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync("app/test-boundary/page.tsx", "utf8");
  assert.match(source, /if \(process\.env\.USS_TEST_BOUNDARIES !== "1"\) notFound\(\);/);
  assert.match(source, /robots: \{ index: false, follow: false \}/);
  for (const file of [".env.example", "vercel.json", "next.config.ts"]) {
    try { assert.doesNotMatch(readFileSync(file, "utf8"), /USS_TEST_BOUNDARIES/, file); } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  assert.match(readFileSync("playwright.config.ts", "utf8"), /USS_TEST_BOUNDARIES: "1"/);
});
