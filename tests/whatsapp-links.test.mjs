// WhatsApp footer links: channel and contact rules shared by the server validator and the Settings form.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";

const { normalizeWhatsAppLink } = loader({})("lib/site-content/whatsapp-links.ts");

test("channel: only https whatsapp.com (or www) /channel/<letters and digits>; trimmed and normalized", () => {
  const id = "0000SyntheticChannel";
  for (const value of [`https://whatsapp.com/channel/${id}`, `https://www.whatsapp.com/channel/${id}`, ` https://whatsapp.com/channel/${id}/ `]) {
    assert.equal(normalizeWhatsAppLink("whatsappChannel", value), `https://whatsapp.com/channel/${id}`, value);
  }
  for (const value of [
    `http://whatsapp.com/channel/${id}`, `https://whatsapp.com.evil.test/channel/${id}`, `https://evil.test/whatsapp.com/channel/${id}`,
    `https://whatsapp.com/channel/${id}?x=1`, `https://whatsapp.com/channel/${id}#x`, `https://whatsapp.com/channel/`, "https://whatsapp.com/channel/short",
    `https://user@whatsapp.com/channel/${id}`, "https://chat.whatsapp.com/SyntheticInvite123", `https://wa.me/620000000000`, "javascript:alert(1)", 42,
  ]) assert.equal(normalizeWhatsAppLink("whatsappChannel", value), null, String(value));
});

test("contact: only https://wa.me/<country code and digits>, no +, spaces, dashes or leading zero", () => {
  assert.equal(normalizeWhatsAppLink("whatsappContact", " https://wa.me/620000000000 "), "https://wa.me/620000000000");
  for (const value of [
    "https://wa.me/+620000000000", "https://wa.me/62 000 000 000", "https://wa.me/62-000-000-000", "https://wa.me/0812000000",
    "https://wa.me/1234567", "https://wa.me/1234567890123456", "http://wa.me/620000000000", "https://wa.me/620000000000/",
    "https://wa.me/620000000000?text=hi", "https://api.whatsapp.com/send?phone=620000000000", "https://wa.me.evil.test/620000000000",
  ]) assert.equal(normalizeWhatsAppLink("whatsappContact", value), null, value);
});

test("empty or missing hides the link", () => {
  for (const kind of ["whatsappChannel", "whatsappContact"]) {
    for (const value of [undefined, null, "", "   "]) assert.equal(normalizeWhatsAppLink(kind, value), "", `${kind} ${value}`);
  }
});

test("footer shows each link only when set, in a new tab with rel=noopener and the agreed labels", () => {
  const footer = readFileSync("components/SiteFooter.tsx", "utf8");
  for (const [field, label] of [["whatsappChannel", "Follow our WhatsApp channel"], ["whatsappContact", "Chat with us on WhatsApp"]]) {
    const start = footer.indexOf(`{footer.${field} && (`);
    assert.ok(start > 0, field);
    const block = footer.slice(start, footer.indexOf(")}", start));
    assert.match(block, new RegExp(`href=\\{footer\\.${field}\\} target="_blank" rel="noopener"`));
    assert.ok(block.includes(label), label);
  }
  assert.ok(!/footer\.whatsapp[^CC]/.test(footer), "no leftover single WhatsApp link");
});
