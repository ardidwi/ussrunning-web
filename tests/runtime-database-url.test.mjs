// Route B (Gate F): the deployed app may connect with a least-privilege role through USS_RUNTIME_DATABASE_URL while
// DATABASE_URL stays the Neon-integration-managed variable shared with Preview. Covers precedence, fallback, blank
// values, validation without leaking values, parity between lib/db/client.ts and the shared validator, and that the
// readiness CLI checks privileges with the same runtime URL.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";
import { runtimeDatabaseUrl, validateGroup } from "../lib/system-health/env-validators.mjs";

const OWNER = "postgresql://owner_user:owner-secret@ep-owner-pooler.example.test/neondb?sslmode=require";
const APP = "postgresql://uss_app:app-secret@ep-owner-pooler.example.test/neondb?sslmode=require";

function clientWith(env) {
  const seen = [];
  const saved = { DATABASE_URL: process.env.DATABASE_URL, USS_RUNTIME_DATABASE_URL: process.env.USS_RUNTIME_DATABASE_URL };
  for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  const client = loader({ "@neondatabase/serverless": { neon: url => { seen.push(url); return { url }; } } })("lib/db/client.ts");
  const restore = () => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  return { client, seen, restore };
}

test("app client prefers USS_RUNTIME_DATABASE_URL over DATABASE_URL", () => {
  const { client, seen, restore } = clientWith({ DATABASE_URL: OWNER, USS_RUNTIME_DATABASE_URL: APP });
  try { client.getSql(); assert.deepEqual(seen, [APP]); assert.equal(client.isDatabaseConfigured(), true); } finally { restore(); }
});

test("app client falls back to DATABASE_URL when the runtime variable is absent or blank", () => {
  for (const runtime of [undefined, "", "   "]) {
    const { client, seen, restore } = clientWith({ DATABASE_URL: OWNER, USS_RUNTIME_DATABASE_URL: runtime });
    try { client.getSql(); assert.deepEqual(seen, [OWNER], JSON.stringify(runtime)); } finally { restore(); }
  }
});

test("runtime variable alone is enough; nothing configured stays not configured", () => {
  let c = clientWith({ DATABASE_URL: undefined, USS_RUNTIME_DATABASE_URL: APP });
  try { assert.equal(c.client.isDatabaseConfigured(), true); c.client.getSql(); assert.deepEqual(c.seen, [APP]); } finally { c.restore(); }
  c = clientWith({ DATABASE_URL: undefined, USS_RUNTIME_DATABASE_URL: undefined });
  try { assert.equal(c.client.isDatabaseConfigured(), false); assert.throws(() => c.client.getSql(), e => e.code === "DB_NOT_CONFIGURED"); } finally { c.restore(); }
});

test("an invalid runtime URL fails closed with a message naming the variable, never its value", () => {
  const { client, restore } = clientWith({ DATABASE_URL: OWNER, USS_RUNTIME_DATABASE_URL: "https://not-postgres.example.test/secret-token" });
  try {
    assert.throws(() => client.getSql(), e => e.code === "DB_NOT_CONFIGURED" && /USS_RUNTIME_DATABASE_URL/.test(e.message) && !/secret-token|not-postgres/.test(e.message));
  } finally { restore(); }
});

test("shared validator rule matches the app client for every case (parity)", () => {
  const cases = [
    { DATABASE_URL: OWNER, USS_RUNTIME_DATABASE_URL: APP },
    { DATABASE_URL: OWNER, USS_RUNTIME_DATABASE_URL: "  " },
    { DATABASE_URL: OWNER },
    { USS_RUNTIME_DATABASE_URL: ` ${APP} ` },
  ];
  for (const env of cases) {
    const { client, seen, restore } = clientWith({ DATABASE_URL: env.DATABASE_URL, USS_RUNTIME_DATABASE_URL: env.USS_RUNTIME_DATABASE_URL });
    try { client.getSql(); assert.equal(seen[0], runtimeDatabaseUrl(env), JSON.stringify(Object.keys(env))); } finally { restore(); }
  }
});

test("configuration validation checks USS_RUNTIME_DATABASE_URL only when set, without echoing values", () => {
  assert.deepEqual(validateGroup("database", { DATABASE_URL: OWNER }), []);
  assert.deepEqual(validateGroup("database", { DATABASE_URL: OWNER, USS_RUNTIME_DATABASE_URL: APP }), []);
  const errors = validateGroup("database", { DATABASE_URL: OWNER, USS_RUNTIME_DATABASE_URL: "mysql://u:leak-me@h/db" });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /USS_RUNTIME_DATABASE_URL/);
  assert.doesNotMatch(errors[0], /leak-me|mysql/);
});

test("readiness checks runtime privileges with the runtime URL, and migrations status with the owner URLs", () => {
  const src = readFileSync("scripts/production/readiness.mjs", "utf8");
  assert.match(src, /const runtime = neon\(runtimeDatabaseUrl\(env\)\);/);
  assert.match(src, /neon\(env\.DATABASE_URL_UNPOOLED\?\.trim\(\) \|\| env\.DATABASE_URL\.trim\(\)\)/);
  const migrate = readFileSync("scripts/database/migrate.mjs", "utf8");
  assert.doesNotMatch(migrate, /USS_RUNTIME_DATABASE_URL/, "migrations never run as the runtime role");
});
