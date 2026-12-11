// UI Phase 1 (audit P1, WCAG 1.4.11): enabled control boundaries keep at least 3:1 against fill and page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const ui = readFileSync("components/ui/ui.css", "utf8"), auth = readFileSync("components/auth/auth-flows.css", "utf8");
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const full = h => (h.length === 4 ? "#" + [...h.slice(1)].map(c => c + c).join("") : h).toLowerCase();
const tokens = block => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi)].map(m => [m[1], full(m[2])]));
test("dark and light control borders reach 3:1 on the control fill and the surfaces around it", () => {
  const dark = tokens(ui.slice(ui.indexOf(":root"), ui.indexOf("}", ui.indexOf(":root"))));
  const lightStart = ui.indexOf(".uss-theme-light"), light = tokens(ui.slice(lightStart, ui.indexOf("}", lightStart)));
  for (const bg of [dark["uss-control-bg"], dark["uss-surface"], dark["uss-card"], "#000000"])
    assert.ok(ratio(dark["uss-control-border"], bg) >= 3, `dark ${dark["uss-control-border"]} on ${bg}`);
  for (const bg of [light["uss-control-bg"], light["uss-bg"], light["uss-surface"]])
    assert.ok(ratio(light["uss-control-border"], bg) >= 3, `light ${light["uss-control-border"]} on ${bg}`);
});
test("inputs and switches use the control border; the auth override stays at 3:1 on its fill", () => {
  assert.match(ui, /\.uss-control \{[^}]*border: 1px solid var\(--uss-control-border\)/);
  assert.match(ui, /\.uss-switch input \{[^}]*border: 1px solid var\(--uss-control-border\)/);
  const block = auth.slice(auth.indexOf(".uss-auth-page .uss-control {"), auth.indexOf("}", auth.indexOf(".uss-auth-page .uss-control {")));
  const border = block.match(/border-color:\s*(#[0-9a-f]{6})/i)[1], fill = block.match(/background:\s*(#[0-9a-f]{6})/i)[1];
  assert.ok(ratio(border, fill) >= 3, `auth ${border} on ${fill}`);
});
