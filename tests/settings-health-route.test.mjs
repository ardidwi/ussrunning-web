// Settings slot routing: /admin?module=settings (editor) and &view=health (read-only System Health).
// Exercises the real workspace module with mocked services; no database or provider.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load(path, imports) {
  const code = ts.transpileModule(readFileSync(new URL("../" + path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  const jsx = (type, props) => ({ type, props });
  const require = name => {
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
    if (Object.hasOwn(imports, name)) return imports[name];
    throw new Error("Unmocked dependency: " + name);
  };
  vm.runInNewContext(code.outputText, { module, exports: module.exports, require });
  return module.exports;
}
function find(node, predicate) {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) return node.map(child => find(child, predicate)).find(Boolean);
  if (predicate(node)) return node;
  if (typeof node.type === "function") return find(node.type(node.props), predicate);
  return find(node.props?.children, predicate);
}
class SettingsError extends Error { constructor(code) { super(code); this.code = code; } }
class SystemHealthError extends Error { constructor(code) { super(code); this.code = code; } }
function workspace({ settings, health }) {
  const calls = [];
  const mod = load("features/settings-cms/SettingsWorkspace.tsx", {
    "next/link": "link",
    "@/components/ui": { LinkButton: "link-button" },
    "@/lib/notifications/notification-branded": { DEFAULT_EMAIL_COPY: {} },
    "@/lib/settings/settings-service": { readSettings: async () => { calls.push("settings"); return settings(); }, SettingsError },
    "@/lib/system-health/service": { readSystemHealth: async () => { calls.push("health"); return health(); }, SystemHealthError },
    "./ContactSettingsEditor": { ContactSettingsEditor: "contact-editor" },
    "./EmailSettingsEditor": { EmailSettingsEditor: "email-editor" },
    "./SystemHealthView": { SystemHealthView: "health-view" },
  });
  return { mod, calls };
}
const snapshot = { templates: [], contact: {} };
const report = { checkedAt: new Date().toISOString(), results: [] };

test("default settings view renders editors and never runs health checks", async () => {
  const { mod, calls } = workspace({ settings: () => snapshot, health: () => report });
  const view = await mod.SettingsWorkspace({ query: { module: "settings" } });
  assert.ok(find(view, node => node.type === "email-editor"));
  assert.ok(find(view, node => node.type === "contact-editor"));
  assert.deepEqual(calls, ["settings"]);
  assert.equal(mod.settingsView({ view: ["health"] }), "settings", "arrays and unknown values fall back");
  assert.equal(mod.settingsView({ view: "../x" }), "settings");
});

test("health view renders the report; forbidden and failures show safe states", async () => {
  let { mod, calls } = workspace({ settings: () => snapshot, health: () => report });
  let view = await mod.SettingsWorkspace({ query: { module: "settings", view: "health" } });
  assert.equal(find(view, node => node.type === "health-view").props.report, report);
  assert.deepEqual(calls, ["health"]);
  ({ mod } = workspace({ settings: () => snapshot, health: () => { throw new SystemHealthError("SYSTEM_HEALTH_FORBIDDEN"); } }));
  view = await mod.SettingsWorkspace({ query: { view: "health" } });
  const denied = find(view, node => node.type === "health-view");
  assert.equal(denied.props.report, null);
  assert.equal(denied.props.code, "SYSTEM_HEALTH_FORBIDDEN");
  ({ mod } = workspace({ settings: () => { throw new SettingsError("SETTINGS_FORBIDDEN"); }, health: () => report }));
  view = await mod.SettingsWorkspace({ query: {} });
  assert.ok(!find(view, node => node.type === "email-editor"), "no editor without authority");
});
