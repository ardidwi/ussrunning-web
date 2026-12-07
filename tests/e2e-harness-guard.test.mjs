// The signed-in E2E harness must be impossible to enable in production.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { harnessRefusal, assertHarnessAllowed } from "../e2e/harness/guard.mjs";

const ok = { USS_E2E_HARNESS: "1", NODE_ENV: "development" };

test("guard refuses production, Vercel, build/start and a missing opt-in", () => {
  assert.equal(harnessRefusal(ok, ["node", "next", "dev"]), null);
  for (const [env, argv] of [
    [{ ...ok, NODE_ENV: "production" }, []],
    [{ ...ok, VERCEL: "1" }, []],
    [{ ...ok, VERCEL_ENV: "preview" }, []],
    [{ ...ok, VERCEL_URL: "x.vercel.app" }, []],
    [{ ...ok, NEXT_PHASE: "phase-production-server" }, []],
    [ok, ["node", "next", "start"]],
    [ok, ["node", "next", "build"]],
    [{ NODE_ENV: "development" }, []],
    [{ ...ok, USS_E2E_HARNESS: "true" }, []],
  ]) {
    assert.ok(harnessRefusal(env, argv), JSON.stringify({ env, argv }));
    assert.throws(() => assertHarnessAllowed(env, argv), /harness refused/);
  }
});

function runWith(file, env) {
  return spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(pathToFileURL(file).href)})`], {
    env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT ?? "", ...env }, encoding: "utf8", timeout: 60_000,
  });
}

test("preload and harness server exit before doing anything when NODE_ENV=production or VERCEL is set", () => {
  for (const env of [
    { USS_E2E_HARNESS: "1", NODE_ENV: "production", USS_E2E_HARNESS_ORIGIN: "http://127.0.0.1:3141" },
    { USS_E2E_HARNESS: "1", VERCEL: "1", USS_E2E_HARNESS_ORIGIN: "http://127.0.0.1:3141" },
    { USS_E2E_HARNESS_ORIGIN: "http://127.0.0.1:3141" },
  ]) {
    for (const file of ["e2e/harness/preload.mjs", "e2e/harness/server.mjs"]) {
      const result = runWith(file, env);
      assert.notEqual(result.status, 0, file + " " + JSON.stringify(env));
      assert.match(result.stderr, /harness refused/, file);
    }
  }
  const remote = runWith("e2e/harness/preload.mjs", { USS_E2E_HARNESS: "1", NODE_ENV: "development", USS_E2E_HARNESS_ORIGIN: "https://db.example.test" });
  assert.notEqual(remote.status, 0, "preload only targets a loopback harness port");
});

test("preload re-checks at request time and only touches the reserved .invalid host", async () => {
  const saved = { ...process.env };
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async input => { seen.push(String(input)); return new Response("{}"); };
  Object.assign(process.env, { USS_E2E_HARNESS: "1", NODE_ENV: "development", USS_E2E_HARNESS_ORIGIN: "http://127.0.0.1:3141", DATABASE_URL: "postgresql://e2e:e2e@db.uss-e2e-harness.invalid/uss" });
  for (const name of ["USS_RUNTIME_DATABASE_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING", "POSTGRES_PRISMA_URL", "PGHOST", "PGHOST_UNPOOLED"]) delete process.env[name];
  try {
    await import(pathToFileURL("e2e/harness/preload.mjs").href + "?t=" + Date.now());
    await fetch("https://api.uss-e2e-harness.invalid/sql", { method: "POST" });
    await fetch("https://api.example.test/sql", { method: "POST" });
    assert.deepEqual(seen, ["http://127.0.0.1:3141/sql", "https://api.example.test/sql"]);
    process.env.VERCEL = "1";
    await assert.rejects(fetch("https://api.uss-e2e-harness.invalid/sql"), /refused at request time/);
  } finally {
    globalThis.fetch = original;
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test("no production source references the harness", () => {
  const roots = ["app", "lib", "features", "components", "proxy.ts", "next.config.ts", "vercel.json", "package.json"];
  const files = [];
  const walk = path => {
    if (statSync(path).isDirectory()) for (const name of readdirSync(path)) walk(join(path, name));
    else if (/\.(ts|tsx|mjs|js|json)$/.test(path)) files.push(path);
  };
  for (const root of roots) { try { walk(root); } catch { /* optional root */ } }
  for (const file of files) assert.doesNotMatch(readFileSync(file, "utf8"), /uss-e2e-harness|e2e\/harness|USS_E2E_HARNESS/, file);
  assert.doesNotMatch(readFileSync("playwright.config.ts", "utf8"), /USS_E2E_HARNESS|harness/, "public E2E config stays harness-free");
});

// QA-03: the harness must never reach a real database, whichever variable carries it.
import { databaseRefusal, isForbiddenHarnessHost, HARNESS_DATABASE_VARIABLES } from "../e2e/harness/guard.mjs";
const HARNESS_DB = "postgresql://e2e:e2e@db.uss-e2e-harness.invalid/uss";
const DUMMY_REAL = "postgresql://uss_app:dummy-not-a-password@ep-dummy-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";

test("QA-03: database refusal accepts only the reserved harness host and never echoes values", () => {
  assert.equal(databaseRefusal({ DATABASE_URL: HARNESS_DB }), null);
  assert.equal(databaseRefusal({ DATABASE_URL: HARNESS_DB, USS_RUNTIME_DATABASE_URL: "", DATABASE_URL_UNPOOLED: "  " }), null);
  for (const name of HARNESS_DATABASE_VARIABLES) {
    const env = { DATABASE_URL: HARNESS_DB, [name]: name.startsWith("PGHOST") ? "ep-dummy-123456.aws.neon.tech" : DUMMY_REAL };
    if (name === "DATABASE_URL") env.DATABASE_URL = DUMMY_REAL;
    const refusal = databaseRefusal(env);
    assert.ok(refusal, name);
    assert.match(refusal, new RegExp(name));
    assert.doesNotMatch(refusal, /dummy|neon\.tech|password|uss_app/);
  }
  assert.ok(databaseRefusal({}), "missing harness DATABASE_URL");
  assert.ok(databaseRefusal({ DATABASE_URL: "postgresql://x@localhost/uss" }), "loopback real postgres is not the harness");
  assert.ok(databaseRefusal({ DATABASE_URL: HARNESS_DB, USS_RUNTIME_DATABASE_URL: "not a url ::" }), "unparseable value is refused");
  assert.ok(databaseRefusal({ DATABASE_URL: "postgresql://e2e@db.uss-e2e-harness.invalid.attacker.test/uss" }), "suffix must be the end of the host");
});

test("QA-03: real Neon and storage hosts are forbidden at request time", () => {
  for (const host of ["ep-dummy-123456.ap-southeast-1.aws.neon.tech", "console.neon.tech", "x.neon.build", "abc.public.blob.vercel-storage.com"])
    assert.equal(isForbiddenHarnessHost(host), true, host);
  for (const host of ["127.0.0.1", "localhost", "db.uss-e2e-harness.invalid", "notneon.tech.example"])
    assert.equal(isForbiddenHarnessHost(host), false, host);
});

test("QA-03: preload refuses to start when a real runtime database URL is present", () => {
  const result = runWith("e2e/harness/preload.mjs", { USS_E2E_HARNESS: "1", NODE_ENV: "development", USS_E2E_HARNESS_ORIGIN: "http://127.0.0.1:3141", DATABASE_URL: HARNESS_DB, USS_RUNTIME_DATABASE_URL: DUMMY_REAL });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /USS_RUNTIME_DATABASE_URL points at a non-harness database host/);
  assert.doesNotMatch(result.stderr, /dummy-not-a-password|ep-dummy/);
});

test("QA-03: both Playwright configs blank every database variable the app can prefer", () => {
  const harness = readFileSync("playwright.harness.config.ts", "utf8");
  const blanked = (source, name) => source.split(/\r?\n/).some(line => line.trim() === `${name}: "",`);
  for (const name of HARNESS_DATABASE_VARIABLES.filter(n => n !== "DATABASE_URL")) assert.ok(blanked(harness, name), name);
  assert.match(harness, /DATABASE_URL: "postgresql:\/\/e2e:e2e@db\.uss-e2e-harness\.invalid\/uss"/);
  const pub = readFileSync("playwright.config.ts", "utf8");
  for (const name of ["DATABASE_URL", "USS_RUNTIME_DATABASE_URL", "DATABASE_URL_UNPOOLED"]) assert.ok(blanked(pub, name), name);
});
