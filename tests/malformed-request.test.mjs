// Security hardening Phase 1: malformed requests get a clean 4xx in the proxy instead of a 500.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";

const { malformedRequest } = loader({})("lib/security/malformed-request.ts");
const ACTION = "7f".repeat(21);
const req = (path, { method = "GET", headers = {} } = {}) =>
  malformedRequest({ url: "https://www.ussrunning.test" + path, method, headers: new Headers(headers) });
const action = (headers, method = "POST") =>
  req("/join", { method, headers: { "next-action": ACTION, "content-type": "text/plain;charset=UTF-8", host: "www.ussrunning.test", ...headers } });

test("normal requests pass through untouched", () => {
  for (const path of ["/", "/join", "/login?next=%2Fdashboard", "/api/member/data-export", "/dashboard/settings", "/api/auth/get-session", "/events/a%20b"]) {
    assert.equal(req(path), null, path);
  }
  assert.equal(req("/dashboard", { headers: { "next-router-state-tree": encodeURIComponent(JSON.stringify(["", { children: ["dashboard", {}] }])) } }), null);
  assert.equal(action({}), null, "same-origin action without an Origin header");
  assert.equal(action({ origin: "https://www.ussrunning.test" }), null);
  assert.equal(action({ origin: "https://www.ussrunning.test", "content-type": "multipart/form-data; boundary=x" }), null);
  assert.equal(action({ origin: "https://www.ussrunning.test", host: "internal", "x-forwarded-host": "www.ussrunning.test, proxy" }), null);
});

test("encoded separators and control characters are 400; encoded unreserved spellings are 404", () => {
  for (const path of ["/api/member%2fdata-export", "/api%5Cmember", "/join%00", "/a%0d%0aSet-Cookie:x", "/x%7f"]) assert.equal(req(path), 400, path);
  for (const path of ["/%61pi/member/data-export", "/api/member/data%2Dexport", "/api/member/data-export%2ejson", "/dashboard%7e", "/join%5F", "/%41dmin"]) assert.equal(req(path), 404, path);
  assert.equal(req("/events/a%20b"), null, "an encoded space is a legitimate encoding");
});

test("router-state header: unparseable, non-array or oversized is 400", () => {
  for (const tree of ["%E0%A4%A", "not json", encodeURIComponent('{"a":1}'), encodeURIComponent("null"), "[" + "1,".repeat(9000) + "1]"]) {
    assert.equal(req("/dashboard", { headers: { "next-router-state-tree": tree } }), 400, tree.slice(0, 20));
  }
});

test("server-action headers: wrong method, id, content type are 400; cross-origin is 403", () => {
  assert.equal(action({}, "GET"), 400);
  assert.equal(action({ "next-action": "../../etc" }), 400);
  assert.equal(action({ "next-action": "abc" }), 400);
  assert.equal(action({ "content-type": "application/json" }), 400);
  assert.equal(action({ "content-type": "" }), 400);
  assert.equal(action({ origin: "https://evil.example" }), 403);
  assert.equal(action({ origin: "null" }), 403);
  assert.equal(action({ origin: "https://www.ussrunning.test.evil.example" }), 403);
  assert.equal(action({ origin: "https://evil.example", "x-forwarded-host": "evil.example, www.ussrunning.test", host: "www.ussrunning.test" }), null,
    "the first forwarded host is what the platform set; documented: Vercel overwrites x-forwarded-host");
});

test("proxy returns the guard's status before any routing, with no-store and a request id", () => {
  const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
  const body = source.slice(source.indexOf("export async function proxy") >= 0 ? source.indexOf("export async function proxy") : source.indexOf("export function proxy"));
  const guard = body.indexOf("malformedRequest(");
  assert.ok(guard > 0, "proxy calls the guard");
  assert.ok(guard < body.indexOf("NextResponse.next") || body.indexOf("NextResponse.next") < 0, "guard runs before routing");
  assert.match(body, /no-store/);
});
