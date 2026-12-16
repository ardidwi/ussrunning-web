// Signed-in E2E harness backend (test-only). Loopback HTTP server that provides:
//   POST /sql               Neon SQL-over-HTTP protocol backed by an in-memory PGlite with all
//                           repository migrations and synthetic seed data (no remote database).
//   GET  /auth/get-session  Fake Neon Auth session endpoint: cookie value "e2e-<persona>" maps to a
//                           synthetic provider user. Unknown cookies are signed out. "e2e-<persona>~<ms>" fixes
//                           the session start (createdAt) so idle and re-auth clocks can be tested; plain tokens
//                           start "now" on every request, as before.
//   POST /auth/sign-out     Like Neon Auth (Better Auth origin check): 403 unless the Origin header is the app's
//                           own origin; otherwise clears the session cookie and, for a token with a fixed session
//                           start, revokes it (get-session then answers null). Plain persona tokens are shared
//                           fixtures across specs and are never revoked.
// No real email, storage or provider is ever contacted. Refuses to start in production.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loadMigrations, migrate } from "../../scripts/database/migrations.mjs";
import { assertHarnessAllowed } from "./guard.mjs";
import { PERSONAS, seed } from "./seed.mjs";

assertHarnessAllowed();
const port = Number(process.env.USS_E2E_HARNESS_PORT ?? 3141);
const TRUSTED_ORIGINS = new Set(["http://localhost:3140", "http://127.0.0.1:3140"]);
const revoked = new Set();
if (!Number.isInteger(port) || port < 3140 || port > 3149) throw new Error("Harness port must be 3140-3149.");

const pg = new PGlite({ extensions: { citext, pgcrypto } });
const runner = {
  query: async (text, params = []) => (await pg.query(text, params)).rows,
  transaction: statements => pg.transaction(async tx => { for (const s of statements) await tx.query(s.text, s.params); }),
};
await migrate(runner, await loadMigrations(new URL("../../database/migrations/", import.meta.url)));
await seed(runner.query);
// Raw text output, exactly as Neon returns it ("Neon-Raw-Text-Output: true").
const oids = (await pg.query("SELECT oid FROM pg_type")).rows.map(row => row.oid);
const parsers = Object.fromEntries(oids.map(oid => [oid, value => value]));

const asNeon = result => ({
  fields: result.fields.map(field => ({ name: field.name, dataTypeID: field.dataTypeID })),
  rows: result.rows,
  command: "SELECT",
  rowCount: result.rows.length || result.affectedRows || 0,
  rowAsArray: true,
});
const run = (db, item) => db.query(item.query, item.params ?? [], { rowMode: "array", parsers });

async function body(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "null");
}
function send(response, status, value) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(value));
}
function cookie(header, name) {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://127.0.0.1");
    if (request.method === "POST" && url.pathname === "/sql") {
      const payload = await body(request);
      try {
        if (Array.isArray(payload?.queries)) {
          const results = await pg.transaction(async tx => {
            const out = [];
            for (const item of payload.queries) out.push(asNeon(await run(tx, item)));
            return out;
          });
          return send(response, 200, { results });
        }
        return send(response, 200, asNeon(await run(pg, payload)));
      } catch (error) {
        const fields = ["severity", "code", "detail", "hint", "position", "schema", "table", "column", "dataType", "constraint"];
        return send(response, 400, { message: error.message, ...Object.fromEntries(fields.filter(key => error[key] !== undefined).map(key => [key, error[key]])) });
      }
    }
    if (request.method === "GET" && url.pathname === "/auth/get-session") {
      const token = cookie(request.headers.cookie, "__Secure-neon-auth.session_token");
      const [name, start] = token?.startsWith("e2e-") && !revoked.has(token) ? token.slice(4).split("~") : [];
      const persona = name ? PERSONAS[name] : undefined;
      if (!persona) return send(response, 200, null);
      const now = new Date();
      const created = start && /^\d{10,15}$/.test(start) ? new Date(Number(start)) : now;
      return send(response, 200, {
        session: { id: "e2e-session-" + token, token, userId: persona.providerId, expiresAt: new Date(now.getTime() + 3600_000).toISOString(), createdAt: created.toISOString(), updatedAt: now.toISOString() },
        user: { id: persona.providerId, email: persona.email, name: persona.name, emailVerified: persona.status !== "pending_verification", createdAt: now.toISOString(), updatedAt: now.toISOString() },
      });
    }
    if (request.method === "POST" && url.pathname === "/auth/sign-out") {
      if (!TRUSTED_ORIGINS.has(request.headers.origin ?? "")) return send(response, 403, { code: "INVALID_ORIGIN", message: "Invalid origin" });
      const token = cookie(request.headers.cookie, "__Secure-neon-auth.session_token");
      if (token?.includes("~")) revoked.add(token);
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store",
        "set-cookie": "__Secure-neon-auth.session_token=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax" });
      return response.end(JSON.stringify({ success: true }));
    }
    if (request.method === "GET" && url.pathname === "/health") return send(response, 200, { ok: true });
    return send(response, 404, { message: "not found" });
  } catch {
    return send(response, 500, { message: "harness error" });
  }
});
server.listen(port, "127.0.0.1", () => console.info(`USS E2E harness listening on 127.0.0.1:${port} (${randomUUID().slice(0, 8)})`));
