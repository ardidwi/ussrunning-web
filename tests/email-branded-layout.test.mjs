// D2.9 shared branded email layout (docs/EMAIL-DESIGN-BRIEF.md §6, §7). Pure rendering: no DB, no provider.
// Snapshots for visual review live in docs/email-previews; refresh with UPDATE_EMAIL_SNAPSHOTS=1.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";

const load = loader({ "@/lib/db": { query: async () => { throw new Error("no database in layout tests"); } } });
const layout = load("lib/email/branded-layout.ts");
const { verificationEmail } = load("lib/email/templates.ts");
const { renderNotification } = load("lib/notifications/notification-templates.ts");
const rules = load("lib/notifications/email-copy-rules.ts");
const copyModule = load("lib/notifications/email-copy.ts");

const ORIGIN = "https://uss.example.test";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";
const footer = { instagram: "https://www.instagram.com/ussrunning", strava: "https://strava.app.link/example", contactEmail: "hello@ussrunning.com" };
const registration = (status, extra = {}) => ({
  eventName: "Crew & Culture Run", eventSlug: "crew-culture-run", displayName: "Ardi Runner", venue: "GBK Senayan, Gate 5",
  instructions: null, startsAt: "2026-12-19T22:30:00.000Z", timezone: "Asia/Jakarta",
  registrationId: "11111111-1111-4111-8111-111111111111", registrationStatus: status,
  presentation: { copy: {}, footer }, ...extra,
});
const welcome = (extra = {}) => ({ displayName: "Ardi Runner", memberId: "USS-000123", presentation: { copy: {}, footer }, ...extra });
const render = (type, payload, options = {}) => renderNotification(type, payload, ORIGIN, 2, { eventId: EVENT_ID, ...options });

const TEMPLATES = {
  "T1-verification": () => verificationEmail(ORIGIN + "/api/account/verify-email?token=" + "a".repeat(43), 30),
  "T2-welcome": () => render("member_welcome", welcome()),
  "T4-confirmed": () => render("registration_confirmed", registration("confirmed"), { passReady: true }),
  "T5-waitlisted": () => render("registration_waitlisted", registration("waitlisted")),
  "T6-cancelled": () => render("registration_cancelled", registration("cancelled")),
};
const hrefs = html => [...html.matchAll(/href="([^"]*)"/g)].map(m => m[1].replaceAll("&amp;", "&"));

test("one shared layout module renders every mandatory template (no per-template HTML)", () => {
  for (const [name, build] of Object.entries(TEMPLATES)) {
    const mail = build();
    assert.match(mail.html, /^<!doctype html><html lang="en">/, name);
    assert.match(mail.html, /<table role="presentation"[^>]*style="width:100%;max-width:600px">/, name);
    assert.match(mail.html, /<!--\[if mso\]><table role="presentation" width="600"/, name + " Outlook ghost table");
    assert.match(mail.html, /<img src="https:\/\/uss\.example\.test\/uss-logo\.png" width="120" height="44" alt="USS Running"/, name);
    assert.match(mail.html, /bgcolor="#ff3b21"[\s\S]*color:#080808/, name + " primary button colours");
    assert.ok(mail.html.includes(layout.EMAIL_RECEIPT_REASON.replace("’", "&#39;")) || mail.html.includes(layout.EMAIL_RECEIPT_REASON), name);
    assert.doesNotMatch(mail.html, /border-radius|<script|<style|javascript:|@media|display:flex|position:/i, name + " no unsupported CSS");
  }
  for (const file of ["lib/email/templates.ts", "lib/notifications/notification-branded.ts"]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /<table|<html|<p /, file + " builds no HTML of its own");
  }
});

test("hidden preheader is at most 90 characters and button meets the 48px target", () => {
  for (const build of Object.values(TEMPLATES)) {
    const { html } = build();
    const pre = html.match(/mso-hide:all">([^<]*)<\/div>/)[1];
    assert.ok(pre.length > 0 && pre.replace(/&[a-z#0-9]+;/g, "x").length <= 90, pre);
    assert.match(html, /padding:14px 16px;[^"]*line-height:20px/);
  }
});

test("plain-text alternative carries the same headline, copy and links as the HTML", () => {
  for (const [name, build] of Object.entries(TEMPLATES)) {
    const { html, text } = build();
    const links = hrefs(html);
    assert.ok(links.length >= 1, name);
    for (const href of links) assert.ok(text.includes(href.replace(/^mailto:/, "")), `${name}: text lacks ${href}`);
    const headline = html.match(/<h1[^>]*>([^<]*)<\/h1>/)[1].replaceAll("&#39;", "'").replaceAll("&amp;", "&");
    assert.ok(text.includes(headline), name + " headline in text");
    assert.match(text, /You’re receiving this because you have a USS Running account\./);
  }
});

test("every link comes from APP_BASE_URL or the validated footer; no token, barcode or private contact leaks", () => {
  for (const [name, build] of Object.entries(TEMPLATES)) {
    const { html, text } = build();
    for (const href of hrefs(html)) {
      assert.ok(href.startsWith(ORIGIN + "/") || href.startsWith("https://www.instagram.com/") || href.startsWith("https://strava.app.link/") || href === "mailto:hello@ussrunning.com", `${name}: ${href}`);
    }
    for (const body of [html, text]) {
      assert.doesNotMatch(body, /USS-EVENT:|barcode|token_hash|emergency|\+62|phone/i, name);
      assert.doesNotMatch(body, /USS-[0-9A-F]{8}-[0-9A-F]{4}/, name + " no UUID-style member barcode");
    }
  }
  // Only T1 carries a one-time token and only inside its own call to action / copy link.
  assert.doesNotMatch(TEMPLATES["T4-confirmed"]().html, /token=/);
  assert.doesNotMatch(TEMPLATES["T1-verification"]().html, /<img[^>]*token/);
});

test("all dynamic values are escaped; unsafe links refuse to render", () => {
  const mail = render("registration_confirmed", registration("confirmed", { venue: "Gate \"5\" & 'Plaza'" }));
  assert.match(mail.html, /Gate &quot;5&quot; &amp; &#39;Plaza&#39;/);
  assert.match(mail.html, /Crew &amp; Culture Run/);
  // Markup in trusted event data is already rejected by the payload validator (defence in depth).
  assert.throws(() => render("registration_confirmed", registration("confirmed", { venue: "<b>Plaza</b>" })));
  for (const href of ["javascript:alert(1)", "http://evil.example.test/x", "https://user:pw@uss.example.test/", "data:text/html,x"]) {
    assert.throws(() => layout.brandedEmail({ origin: ORIGIN, subject: "s", preheader: "p", category: "C", headline: "h", introduction: "i", primary: { label: "go", href } }), /EMAIL_UNSAFE_LINK/, href);
  }
  // Snapshotted footer values are re-validated: unsafe ones are dropped, never rendered.
  const hostile = render("member_welcome", welcome({ presentation: { copy: {}, footer: { instagram: "javascript:alert(1)", strava: "http://x.example.test", contactEmail: "a@b.c\"><script>" } } }));
  assert.doesNotMatch(hostile.html, /javascript:|x\.example\.test|<script/);
});

test("T1 verification is code-owned: not an editable template and not overridable by copy", () => {
  assert.ok(!rules.EDITABLE_EMAIL_TEMPLATES.includes("verification"));
  assert.throws(() => copyModule.editableEmailTemplate("verification"));
  assert.throws(() => renderNotification("verification", welcome(), ORIGIN, 2));
  const t1 = TEMPLATES["T1-verification"]();
  assert.match(t1.text, /This link expires in 30 minutes and can be used once\./);
  assert.match(t1.text, /Never share your verification link\./);
  assert.match(t1.html, /If the button does not work, copy this link into your browser/);
});

test("CMS copy validation: length, plain text, no links, only allowed placeholders", () => {
  const ok = (template, copy) => assert.equal(rules.emailCopyIssues(template, copy), null, JSON.stringify(copy));
  const bad = (template, copy, issue) => assert.equal(Object.values(rules.emailCopyIssues(template, copy) ?? {})[0], issue, JSON.stringify(copy));
  ok("member_welcome", { headline: "Welcome, {firstName}.", story: "Pace matters sometimes. People matter every time." });
  ok("registration_confirmed", { introduction: "See you at {eventTitle}!", ctaLabel: "View registration" });
  bad("member_welcome", { headline: "x".repeat(71) }, "TOO_LONG");
  bad("member_welcome", { story: "<b>bold</b>" }, "MARKUP");
  bad("member_welcome", { story: "line\nbreak" }, "MARKUP");
  for (const link of ["https://evil.example", "javascript:alert(1)", "www.evil.example", "mail me@example.test", "visit evil.com now", "data:text/html,x"]) bad("member_welcome", { story: link }, "LINK");
  bad("member_welcome", { headline: "Hi {eventTitle}" }, "VARIABLE");
  bad("registration_cancelled", { headline: "Hi {firstName}" }, "VARIABLE");
  bad("registration_confirmed", { headline: "Hi {token}" }, "VARIABLE");
  bad("registration_confirmed", { headline: "Hi {eventTitle" }, "VARIABLE");
  bad("registration_confirmed", { href: "x" }, "UNKNOWN_FIELD");
  bad("registration_confirmed", { headline: 5 }, "NOT_TEXT");
  assert.deepEqual(rules.emailCopyIssues("registration_confirmed", []), { copy: "NOT_TEXT" });
  assert.deepEqual(copyModule.validateEmailCopy("member_welcome", { headline: "  Hi  ", story: "   " }), { headline: "Hi" });
});

test("published copy renders with escaped placeholder values; bad snapshots fall back to code defaults", () => {
  const copy = { headline: "Welcome, {firstName}.", ctaLabel: "Finish my ID" };
  const mail = render("member_welcome", welcome({ displayName: "<Ardi> & Co", presentation: { copy, footer } }));
  assert.match(mail.html, /Welcome, &lt;Ardi&gt;\./);
  assert.match(mail.text, /Finish my ID: https:\/\/uss\.example\.test\/dashboard\/onboarding/);
  const event = render("registration_cancelled", registration("cancelled", { eventName: "Run \"1\" & Ride", presentation: { copy: { introduction: "{eventTitle} is off." }, footer } }));
  assert.match(event.html, /Run &quot;1&quot; &amp; Ride is off\./);
  // A tampered snapshot (e.g. written before validation existed) never renders raw: defaults are used.
  const tampered = render("member_welcome", welcome({ presentation: { copy: { headline: "<img src=x onerror=alert(1)>" }, footer } }));
  assert.doesNotMatch(tampered.html, /onerror/);
  assert.match(tampered.html, /YOU&#39;RE IN\. LET&#39;S MOVE\.|YOU’RE IN\. LET’S MOVE\./);
  // Check-in keeps its code-owned Member Card call to action even with CMS copy.
  const pass = render("registration_confirmed", registration("confirmed", { presentation: { copy: { ctaLabel: "Something else" }, footer } }), { passReady: true });
  assert.match(pass.text, /Open Member Card: https:\/\/uss\.example\.test\/dashboard\/member-card/);
  assert.doesNotMatch(pass.text, /Event Pass|Something else/);
});

test("welcome payload is strictly typed", () => {
  for (const payload of [welcome({ memberId: "123" }), welcome({ extra: 1 }), welcome({ displayName: "x".repeat(161) }), { presentation: { copy: {}, footer } }]) {
    assert.throws(() => render("member_welcome", payload), JSON.stringify(payload).slice(0, 60));
  }
  assert.throws(() => renderNotification("member_welcome", welcome(), ORIGIN, 1), "welcome has no legacy v1 rendering");
  const anonymous = render("member_welcome", welcome({ displayName: null }));
  assert.equal(anonymous.subject, "Welcome to the crew.");
});

test("committed HTML snapshots match the rendered templates", () => {
  mkdirSync("docs/email-previews", { recursive: true });
  for (const [name, build] of Object.entries(TEMPLATES)) {
    const file = `docs/email-previews/${name}.html`;
    const html = build().html + "\n";
    if (process.env.UPDATE_EMAIL_SNAPSHOTS === "1") writeFileSync(file, html);
    assert.equal(readFileSync(file, "utf8").replace(/\r\n/g, "\n"), html, file + " is stale: run with UPDATE_EMAIL_SNAPSHOTS=1 and review");
    const textFile = `docs/email-previews/${name}.txt`;
    if (process.env.UPDATE_EMAIL_SNAPSHOTS === "1") writeFileSync(textFile, build().text + "\n");
    assert.equal(readFileSync(textFile, "utf8").replace(/\r\n/g, "\n"), build().text + "\n", textFile);
  }
});
