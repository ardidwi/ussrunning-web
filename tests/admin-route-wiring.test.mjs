import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// Exercise the actual route and registry modules with mocked services, not a
// fixture page that bypasses /admin routing. No database or provider is contacted.
function load(path, imports = {}) {
  const code = ts.transpileModule(readFileSync(new URL("../" + path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(code.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0, path);
  const module = { exports: {} };
  const jsx = (type, props) => ({ type, props });
  const require = name => {
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (Object.hasOwn(imports, name)) return imports[name];
    throw new Error("Unmocked dependency: " + name);
  };
  vm.runInNewContext(code.outputText, { module, exports: module.exports, require, URLSearchParams });
  return module.exports;
}
const workspaceImports = {
  "server-only": {},
  "@/features/media/MediaLibraryWorkspace": { MediaLibraryWorkspace: "media-workspace" },
  "@/features/events-cms/ParticipantsWorkspace": { ParticipantsWorkspace: "participants-workspace" },
  "@/features/notifications-cms/NotificationsWorkspace": { NotificationsWorkspace: "notifications-workspace" },
  "@/features/data-rights-cms/DataRightsWorkspace": { DataRightsWorkspace: "data-rights-workspace" },
  "@/features/settings-cms/SettingsWorkspace": { SettingsWorkspace: "settings-workspace" },
  "@/features/race-hub/RaceHubWorkspace": { RaceHubWorkspace: "race-hub-workspace" },
};
const slots = load("features/cms/admin-slots.tsx", workspaceImports);
const navigation = load("features/cms/navigation.ts");
const metadata = load("features/cms/admin-slot-metadata.ts");
const permissions = load("lib/authz/permissions.ts");
const permissionModel = load("features/permissions/model.ts");
const expected = { media: "media-workspace", participants: "participants-workspace", notifications: "notifications-workspace", "data-rights": "data-rights-workspace", settings: "settings-workspace", races: "race-hub-workspace" };
// settings.manage and users.manage stay Super Admin only.
const superAdminOnly = new Set(["data-rights", "settings"]);

test("every mandatory admin slot is registered, not just imported", () => {
  assert.equal(Object.keys(slots.ADMIN_SLOTS).length, 6);
  for (const [id, component] of Object.entries(expected)) {
    assert.equal(metadata.isAdminSlot(id), true);
    assert.equal(slots.ADMIN_SLOTS[id], component);
  }
});

function route(context, raceHubVisible = true) {
  const imports = {
    "@/features/permissions/server": { loadCmsPermissions: async () => context },
    // Session routing (P0b) is covered by tests/public-account-navigation.test.mjs and the signed-in e2e.
    "@/lib/auth/signed-in": { redirectWhenSessionEnded: async () => {} },
    "@/features/permissions/Permissions": { PermissionsProvider: "permissions-provider" },
    "@/features/permissions/model": permissionModel,
    "next/navigation": { redirect: href => { throw new Error("Redirect " + href); } },
    "@/features/cms/CmsShell": { CmsShell: "cms-shell" },
    "@/features/cms/CmsModuleBoundary": { CmsModuleBoundary: "placeholder" },
    "@/features/cms/CmsStatusShell": { CmsStatusShell: "status-shell" },
    "@/features/cms/navigation": navigation,
    "@/features/cms/admin-slots": slots,
    "@/features/cms/admin-slot-metadata": metadata,
    "@/features/shared/ServiceFeedback": { ServiceFeedback: "feedback" },
    "@/features/cms/CheckInWorkspace": { CheckInWorkspace: "staff-check-in" },
    "@/features/check-in/components/CrewWorkspace": { CrewWorkspace: "crew-check-in" },
    "@/features/check-in/components/CrewAssignmentWorkspace": { CrewAssignmentWorkspace: "crew-assignment" },
    "@/features/history/query": { text: (query, key) => typeof query[key] === "string" ? query[key] : "" },
    // 037 step 2: idle watch is covered by tests/admin-idle.test.mjs and rbac-history.
    "@/features/cms/AdminIdleWatch": { AdminIdleWatch: "idle-watch" },
    "@/lib/authz/admin-idle": { idleApplies: () => false },
    // 039: switch + session + role are decided by race-access (tests/race-*.test.mjs); here only its answer matters.
    "@/lib/races/race-access": { raceNavigationVisible: async () => raceHubVisible },
  };
  // Other workspace imports are deliberately inert. Only the audited slot routes
  // are exercised here; unexpected execution of another service will fail.
  for (const path of [
    "@/features/history/AuditHistory", "@/features/history/RevisionHistory", "@/lib/audit/audit-actions",
    "@/features/stories-cms/StoriesWorkspace", "@/features/gallery-cms/GalleryWorkspace",
    "@/features/events-cms/EventWorkspace", "@/features/site-content-cms/SiteContentWorkspace",
    "@/features/partners-cms/PartnersWorkspace", "@/features/member-scanner/MemberScanner",
    "@/features/members-cms/MembersWorkspace", "@/features/members-cms/RolesWorkspace",
    "@/features/members-cms/ModerationWorkspace", "@/features/cms/AdminOverview",
    "@/lib/revisions/revision-actions",
  ]) imports[path] = {};
  return load("app/admin/page.tsx", imports).default;
}
function find(node, type) {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) return node.map(child => find(child, type)).find(Boolean);
  if (node.type === type) return node;
  return find(node.props?.children, type);
}
for (const role of ["admin", "super_admin", "member"]) {
  for (const [id, component] of Object.entries(expected)) {
    test("admin route " + id + " respects " + role + " permissions", async () => {
      const context = role === "member" ? { ok: false, code: "INSUFFICIENT_PERMISSION" } :
        { ok: true, data: { roles: [role], permissions: permissions.ROLE_PERMISSIONS[role], displayName: "Synthetic account" } };
      const query = { module: id };
      const view = await route(context)({ searchParams: Promise.resolve(query) });
      const allowed = role === "super_admin" || (role === "admin" && !superAdminOnly.has(id));
      assert.equal(Boolean(find(view, component)), allowed);
      assert.equal(Boolean(find(view, "feedback")), !allowed);
      assert.equal(Boolean(find(view, "placeholder")), false);
      if (allowed) assert.equal(find(view, component).props.query, query);
    });
  }
}
test("Race Hub OFF: admins get no Race Hub link or slot; the switch decides, not the role alone", async () => {
  const context = { ok: true, data: { roles: ["admin"], permissions: permissions.ROLE_PERMISSIONS.admin, displayName: "Synthetic account" } };
  const view = await route(context, false)({ searchParams: Promise.resolve({ module: "races" }) });
  assert.equal(find(view, "race-hub-workspace"), undefined);
  assert.equal(find(view, "feedback").props.code, "INSUFFICIENT_PERMISSION");
  const snapshot = find(view, "permissions-provider").props.snapshot;
  assert.equal(snapshot.permissions.some(p => p.startsWith("races.")), false);
  assert.ok(snapshot.permissions.includes("events.manage"));
  const on = await route(context, true)({ searchParams: Promise.resolve({ module: "events" }) });
  assert.ok(find(on, "permissions-provider").props.snapshot.permissions.includes("races.read"));
});
test("Race Hub permissions are never given to Event Crew or members", () => {
  for (const role of ["event_crew", "member"]) {
    assert.equal((permissions.ROLE_PERMISSIONS[role] ?? []).some(p => p.startsWith("races.")), false, role);
  }
  for (const role of ["admin", "super_admin"]) {
    for (const p of ["races.read", "races.catalog.manage"]) assert.ok(permissions.ROLE_PERMISSIONS[role].includes(p), role + " " + p);
  }
});
test("Event Crew reaches only assigned-run check-in from /admin", async () => {
  const context = { ok: true, data: { roles: ["event_crew"], permissions: permissions.ROLE_PERMISSIONS.event_crew, displayName: "Synthetic crew" } };
  const page = route(context);
  await assert.rejects(() => page({searchParams: Promise.resolve({})}), /Redirect \/admin\?module=check-in/);
  const allowed = await page({searchParams: Promise.resolve({module:"check-in"})});
  assert.ok(find(allowed,"crew-check-in"));
  assert.equal(find(allowed,"staff-check-in"), undefined);
  for (const item of navigation.CMS_MODULES.filter(item => item.id !== "check-in")) {
    const guarded = await page({searchParams: Promise.resolve({module:item.id,crew:"someone"})});
    assert.equal(find(guarded,"feedback")?.props.code,"INSUFFICIENT_PERMISSION");
    assert.equal(find(guarded,"crew-assignment"),undefined);
  }
});
test("unauthenticated /admin cannot resolve any protected slot", async () => {
  const page = route({ ok: false, code: "UNAUTHENTICATED" });
  for (const [id, component] of Object.entries(expected)) {
    const view = await page({ searchParams: Promise.resolve({ module: id }) });
    assert.equal(Boolean(find(view, component)), false);
    assert.equal(find(view, "feedback").props.code, "UNAUTHENTICATED");
  }
});
const model = load("features/members-cms/model.ts");
test("member role filter validates, preserves pagination and rejects unknown roles", () => {
  for (const role of ["member", "admin", "super_admin", "event_crew"]) {
    const input = { role, status: "active", search: "Runner", cursor: "abc" };
    const parsed = model.memberQuery(key => input[key] ?? "");
    assert.equal(parsed.ok, true);
    assert.equal(parsed.role, role);
    const url = new URL(model.membersHref(parsed), "https://example.test");
    for (const [key, value] of Object.entries(input)) assert.equal(url.searchParams.get(key), value);
  }
  assert.equal(model.memberQuery(key => key === "role" ? "owner" : "").ok, false);
  assert.equal(model.memberQuery(() => "").ok, true);
});
