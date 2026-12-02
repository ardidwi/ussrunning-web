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
  Object.assign(process.env, { USS_E2E_HARNESS: "1", NODE_ENV: "development", USS_E2E_HARNESS_ORIGIN: "http://127.0.0.1:3141" });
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
