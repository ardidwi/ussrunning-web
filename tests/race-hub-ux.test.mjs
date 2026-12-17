import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import { loader } from "./frontend-loader.mjs";

const require = createRequire(import.meta.url);
const ts = require("typescript");

test("a Race Hub read failure is unavailable, with retry and without empty results or fabricated totals", async () => {
  const load = loader({
    "./race-access": { requireRaceAccess: async () => ({ auth: { account: { id: "fixture" } }, preview: false }) },
    "./race-repository": { readToday: async () => { throw new Error("synthetic outage"); } },
  });
  const { attempt, loadHub } = load("lib/races/race-service.ts");
  const result = await attempt(() => loadHub({ discipline: "trail" }));
  assert.deepEqual(result, { ok: false, code: "RACE_UNAVAILABLE" });

  const { outputText } = ts.transpileModule(readFileSync("features/race-hub/HubNavigation.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)((id) => {
    if (id === "@/lib/races/race-errors") return load("lib/races/race-errors.ts");
    if (id === "./hub-query") return load("features/race-hub/hub-query.ts");
    return require(id);
  }, module, module.exports);
  const html = renderToStaticMarkup(module.exports.HubFailure({ code: result.code, retry: "/admin?module=races&discipline=trail" }));
  assert.match(html, /role="alert">Race data is temporarily unavailable\. Try again\./);
  assert.match(html, /href="\/admin\?module=races&amp;discipline=trail">Retry/);
  assert.doesNotMatch(html, /No matching races|No member race activity|\b0 race editions\b|synthetic outage/);
});
