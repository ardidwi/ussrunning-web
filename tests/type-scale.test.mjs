import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Source scan for the shared type scale (DESIGN.md "Type scale"). The rendered counterpart is
// scripts/verify-type-scale.cjs, which checks computed sizes on public/auth/member/admin/CMS fixtures.
const MIN_PX = 13;
const roots = ["app", "components", "features"];
const cssFiles = roots.flatMap(function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith(".css") ? [path] : [];
  });
});
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, "");
const toPx = (value, unit) => unit === "rem" ? value * 16 : value;

/** Resolve the root token values (no media queries) from components/ui/ui.css. */
function rootTokens() {
  const css = strip(readFileSync("components/ui/ui.css", "utf8"));
  const root = css.match(/^:root\s*\{([^}]*)\}/m)[1];
  return Object.fromEntries([...root.matchAll(/(--uss-type-[a-z0-9-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
}

test("no stylesheet declares a font size below 13px", () => {
  const offenders = [];
  for (const file of cssFiles) {
    const css = strip(readFileSync(file, "utf8"));
    for (const match of css.matchAll(/font(?:-size)?:\s*([^;}]+)/g)) {
      for (const size of match[1].matchAll(/(-?\d*\.?\d+)(px|rem)\b/g)) {
        const px = toPx(parseFloat(size[1]), size[2]);
        // font shorthand may contain a line-height after "/"; only the size before it matters.
        if (match[0].startsWith("font:") && match[1].indexOf(size[0]) > match[1].indexOf("/") && match[1].includes("/")) continue;
        if (px > 0 && px < MIN_PX) offenders.push(`${file}: ${match[0].trim()}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test("type tokens follow the 1.618 modular scale with the required floors", () => {
  const tokens = rootTokens();
  const rem = name => {
    const value = tokens[name].match(/^([\d.]+)rem$/);
    assert.ok(value, `${name} is a fixed rem value: ${tokens[name]}`);
    return parseFloat(value[1]) * 16;
  };
  const clampMax = name => toPx(...(([, v, u]) => [parseFloat(v), u])(tokens[name].match(/,\s*([\d.]+)(rem|px)\)$/)));
  const clampMin = name => toPx(...(([, v, u]) => [parseFloat(v), u])(tokens[name].match(/^clamp\(([\d.]+)(rem|px)/)));
  assert.equal(rem("--uss-type-caption"), 13);
  assert.equal(rem("--uss-type-label"), 14);
  assert.equal(rem("--uss-type-small"), 14);
  assert.equal(rem("--uss-type-input"), 16);
  assert.equal(rem("--uss-type-body"), 16);
  assert.equal(clampMin("--uss-type-lead"), 18);
  assert.equal(clampMax("--uss-type-lead"), 20);
  assert.equal(rem("--uss-type-subheading"), 26);
  assert.equal(clampMax("--uss-type-heading"), 42);
  assert.equal(clampMax("--uss-type-display"), 68);
  // Each step is one golden-ratio step from the 16px base (rounded to whole pixels).
  for (const [px, step] of [[26, 1], [42, 2], [68, 3]]) assert.equal(Math.round(16 * 1.618 ** step), px);
  for (const name of Object.keys(tokens)) {
    if (tokens[name].startsWith("var(")) continue;
    const smallest = tokens[name].startsWith("clamp(") ? clampMin(name) : rem(name);
    assert.ok(smallest >= MIN_PX, `${name} never resolves below ${MIN_PX}px`);
  }
});

test("body copy is 16px and steps to 17px from 1024px", () => {
  const css = strip(readFileSync("components/ui/ui.css", "utf8"));
  assert.match(css, /@media \(min-width: 64rem\)\s*\{\s*:root\s*\{\s*--uss-type-body:\s*1\.0625rem;/);
  assert.match(strip(readFileSync("app/globals.css", "utf8")), /body\{[^}]*font-size:var\(--uss-type-body\)/);
});

test("form inputs never render below 16px", () => {
  const offenders = [];
  for (const file of cssFiles) {
    const css = strip(readFileSync(file, "utf8"));
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/(^|[\s>,])(input|textarea|select)\b(?![-\w])/.test(selector) || /checkbox|radio|range|submit|button/.test(selector)) continue;
      const size = body.match(/font-size:\s*([\d.]+)(px|rem)/);
      if (size && toPx(parseFloat(size[1]), size[2]) < 16) offenders.push(`${file}: ${selector.trim()}`);
    }
  }
  assert.deepEqual(offenders, []);
});
