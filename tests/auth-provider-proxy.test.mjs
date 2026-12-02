// AUDIT-02: the Neon Auth pass-through denies browser POSTs except sign-out; app flows never use it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { loader } from "./frontend-loader.mjs";

const calls = [];
let limited = false;
const load = loader({
  "@/lib/auth/server": { getAuth: () => ({ handler: () => ({
    GET: async (_request, context) => { calls.push(["GET", (await context.params).path.join("/")]); return new Response("upstream-get"); },
    POST: async (_request, context) => { calls.push(["POST", (await context.params).path.join("/")]); return new Response("upstream-post"); },
  }) }) },
  "@/lib/security/rate-limit": { enforceRateLimits: async scopes => { calls.push(["LIMIT", scopes[0].scope]); return limited ? { allowed: false, retryAfterSeconds: 30 } : { allowed: true }; } },
});
const route = load("app/api/auth/[...path]/route.ts");
const policy = load("lib/auth/provider-proxy-policy.ts");
const ctx = path => ({ params: Promise.resolve({ path }) });
const post = path => route.POST(new Request("http://localhost/api/auth/" + path.join("/"), { method: "POST", body: "{}" }), ctx(path));

test("provider mutation endpoints are 404 before rate limiting or any upstream call", async () => {
  for (const path of [["sign-up", "email"], ["sign-in", "email"], ["change-email"], ["change-password"], ["update-user"], ["delete-user"],
    ["request-password-reset"], ["reset-password"], ["send-verification-email"], ["revoke-sessions"], ["sign-out", "..", "sign-up", "email"],
    ["SIGN-OUT"], ["sign-out", ""], [], ["sign-up%2Femail"]]) {
    calls.length = 0;
    const response = await post(path);
    assert.equal(response.status, 404, path.join("/"));
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.ok(response.headers.get("x-request-id"));
    assert.deepEqual(calls, [], `no limiter or upstream work for ${path.join("/")}`);
  }
});

test("sign-out is passed through after the shared per-client bucket; a limited client gets 429", async () => {
  calls.length = 0;
  assert.equal(await (await post(["sign-out"])).text(), "upstream-post");
  assert.deepEqual(calls, [["LIMIT", "auth.provider.network"], ["POST", "sign-out"]]);
  limited = true; calls.length = 0;
  const response = await post(["sign-out"]);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "30");
  assert.deepEqual(calls, [["LIMIT", "auth.provider.network"]]);
  limited = false;
});

test("GET remains a pass-through (get-session, provider redirects)", async () => {
  calls.length = 0;
  const response = await route.GET(new Request("http://localhost/api/auth/get-session"), ctx(["get-session"]));
  assert.equal(await response.text(), "upstream-get");
  assert.deepEqual(calls, [["GET", "get-session"]]);
  assert.deepEqual([...policy.BROWSER_AUTH_POST_PATHS], ["sign-out"]);
});

test("no browser code uses the pass-through; every auth flow is a server-side SDK call", () => {
  const files = [];
  const walk = dir => { for (const name of readdirSync(dir)) { const full = join(dir, name); if (statSync(full).isDirectory()) walk(full); else if (/\.(tsx?|mjs|js)$/.test(name)) files.push(full); } };
  for (const dir of ["app", "components", "features", "lib"]) walk(dir);
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    if (file.replaceAll("\\", "/").startsWith("app/api/auth/")) continue;
    assert.ok(!/["'`]\/api\/auth\//.test(source), `${file} must not call /api/auth/* from the browser`);
    assert.ok(!/@neondatabase\/auth(-ui|\/react|\/vanilla|["'])|better-auth\/(client|react)|createAuthClient/.test(source), `${file} must not ship a browser auth client`);
  }
  const flow = readFileSync("lib/auth/flow-service.ts", "utf8");
  for (const call of ["getAuth().signIn.email", "getAuth().signUp.email", "getAuth().requestPasswordReset", "getAuth().resetPassword"]) assert.ok(flow.includes(call), call);
  assert.match(readFileSync("lib/auth/flow-actions.ts", "utf8"), /getAuth\(\)\.signOut\(\)/);
  // Sign-out from the member shell is the server action, not a browser POST to /api/auth/sign-out.
  assert.match(readFileSync("app/dashboard/layout.tsx", "utf8"), /import \{ signOut \} from "@\/lib\/auth\/flow-actions"/);
  // Email links never point at the pass-through: verification is app-owned and reset returns to /login.
  assert.match(readFileSync("lib/email/proof.ts", "utf8"), /new URL\("\/api\/account\/verify-email", baseUrl\)/);
  assert.match(flow, /`\$\{url\.origin\}\/login\?flow=reset`/);
  assert.match(readFileSync("lib/auth/server.ts", "utf8"), /from "@neondatabase\/auth\/next\/server"/);
  // The installed SDK's server methods fetch NEON_AUTH_BASE_URL directly (not this route).
  const sdk = readFileSync("node_modules/@neondatabase/auth/dist/" + readdirSync("node_modules/@neondatabase/auth/dist").find(f => /^server-.*\.mjs$/.test(f)), "utf8");
  assert.match(sdk, /const url = new URL\(path, baseUrl\.endsWith\("\/"\) \? baseUrl : `\$\{baseUrl\}\/`\);/);
});
