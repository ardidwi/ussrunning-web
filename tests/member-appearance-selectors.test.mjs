import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const read = (path) => readFileSync(path, "utf8");
const classes = /\buss-[a-z][a-z0-9]*(?:-[a-z0-9]+)*/g;

function componentClasses() {
  const found = new Set();
  const directories = [
    "app/dashboard", "components/dashboard", "components/ui", "features/member-dashboard",
    "features/member-card", "features/event-registration", "features/race-journey", "features/event-pass",
  ];
  for (const directory of directories) {
    for (const file of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      if (!file.isFile() || !file.name.endsWith(".tsx")) continue;
      const path = join(file.parentPath, file.name);
      const code = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      function visit(node) {
        if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
          for (const name of node.text.match(classes) ?? []) found.add(name);
        }
        ts.forEachChild(node, visit);
      }
      visit(code);
    }
  }

  // StateTag appends the existing Registered state to its class at render time.
  const parts = read("features/race-journey/components/RaceParts.tsx");
  const memberRoutes = read("app/dashboard/races/page.tsx") + read("app/dashboard/races/[entryId]/page.tsx");
  if (parts.includes("uss-race-tag-${state}") && memberRoutes.includes("<StateTag state={")) {
    found.add("uss-race-tag-registered");
  }
  return found;
}

test("every HER page selector is documented and uses classes provided by the member components", () => {
  const sheet = read("components/ui/her-pages.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = new Set([...sheet.matchAll(/(?:^|[{}])\s*([^{}]+)\{/g)]
    .flatMap(([, rule]) => rule.trim().startsWith("@") ? [] : rule.split(",").map((part) => part.trim()))
    .filter(Boolean));
  const doc = read("docs/design/USS-HER-V2-PAGE-STYLES.md").split("## Existing class source map")[0];
  const documented = new Set([...doc.matchAll(/^- `(\[data-theme="her"\][^`]+)`/gm)].map(([, selector]) => selector));
  assert.ok(selectors.size >= 45, "parse the real stylesheet, including nested media rules");
  assert.deepEqual([...selectors].sort(), [...documented].sort(), "CSS and the selector handoff must agree");

  const live = componentClasses();
  for (const selector of selectors) {
    assert.ok(selector.startsWith('[data-theme="her"]'), `unscoped rule: ${selector}`);
    for (const name of selector.match(classes) ?? []) {
      assert.ok(live.has(name), `orphan class .${name} in ${selector}`);
    }
  }
});

test("the three HER stylesheet imports belong only to the member layout", () => {
  const sourceFiles = readdirSync("app", { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile() && file.name.endsWith(".tsx"))
    .map((file) => join(file.parentPath, file.name));
  for (const name of ["tokens", "pages", "cursor"]) {
    const file = `her-${name}.css`;
    assert.deepEqual(sourceFiles.filter((path) => read(path).includes(file)), [join("app", "dashboard", "layout.tsx")]);
  }
});

/** Split a selector list on top-level commas only (commas inside :not(...) / :is(...) stay). */
function splitSelectors(rule) {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < rule.length; i++) {
    if (rule[i] === "(") depth++;
    else if (rule[i] === ")") depth--;
    else if (rule[i] === "," && depth === 0) { parts.push(rule.slice(start, i)); start = i + 1; }
  }
  return [...parts, rule.slice(start)].map((part) => part.trim());
}
/** Selectors of one stylesheet, comments removed, nested @media rules included. */
function selectorsOf(path) {
  const sheet = read(path).replace(/\/\*[\s\S]*?\*\//g, "");
  return new Set([...sheet.matchAll(/(?:^|[{}])\s*([^{}]+)\{/g)]
    .flatMap(([, rule]) => rule.trim().startsWith("@") ? [] : splitSelectors(rule))
    .filter((selector) => selector && !/^(from|to|\d+%)$/.test(selector)));
}
// Classes built from template literals at render time (Button variants, Badge tones, race StateTag states).
const generated = ["uss-button-primary", "uss-button-secondary", "uss-button-text", "uss-tone-success", "uss-tone-info",
  "uss-tone-warning", "uss-tone-error", "uss-race-tag-planning", "uss-race-tag-pending", "uss-race-tag-withdrawn",
  "uss-her-bloom-magenta"];
// Deliberately Classic-neutral helpers: hide HER-only nodes, keep hook wrappers out of Classic layout, decorative art.
const classicNeutral = /^\.uss-her-(only|hero-copy|card-layout|overview|layout|bloom(-[a-z]+)?)$/;

for (const path of ["components/ui/her-art.css", "components/dashboard/her-editorial.css"]) {
  test(`${path}: no orphan classes, every rule HER-scoped except Classic-neutral helpers`, () => {
    const selectors = selectorsOf(path);
    assert.ok(selectors.size >= 20, "parse the real stylesheet");
    const live = componentClasses();
    for (const name of generated) live.add(name);
    for (const selector of selectors) {
      assert.ok(selector.startsWith('[data-theme="her"]') || classicNeutral.test(selector), `unscoped rule: ${selector}`);
      for (const name of selector.match(classes) ?? []) assert.ok(live.has(name), `orphan class .${name} in ${selector}`);
    }
  });
}

test("her-art.css and her-editorial.css are imported only by the member layout", () => {
  const sourceFiles = readdirSync("app", { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile() && file.name.endsWith(".tsx"))
    .map((file) => join(file.parentPath, file.name));
  for (const file of ["her-art.css", "her-editorial.css"]) {
    assert.deepEqual(sourceFiles.filter((path) => read(path).includes(file)), [join("app", "dashboard", "layout.tsx")]);
  }
});

test("HER handwriting font is self-hosted, licensed, not preloaded and only wired into the member shell", () => {
  const font = read("components/dashboard/her-font.ts");
  assert.match(font, /from "next\/font\/local"/);
  assert.match(font, /preload: false/);
  assert.match(font, /display: "swap"/);
  assert.match(read("components/dashboard/fonts/lobster-two/OFL.txt"), /SIL Open Font License, Version 1\.1/);
  // woff2 subsets only, at the agreed weight budget (Latin taglines ~30 KB; lockup glyphs only).
  const dir = "components/dashboard/fonts/lobster-two";
  const fonts = readdirSync(dir).filter((name) => /\.(ttf|otf|woff2?)$/.test(name)).sort();
  assert.deepEqual(fonts, ["LobsterTwo-BoldItalic-her.woff2", "LobsterTwo-Italic-latin.woff2"]);
  for (const name of fonts) assert.equal(readFileSync(join(dir, name)).subarray(0, 4).toString("latin1"), "wOF2", name);
  assert.ok(readFileSync(join(dir, "LobsterTwo-Italic-latin.woff2")).length <= 32 * 1024, "Latin subset within ~30 KB");
  assert.ok(readFileSync(join(dir, "LobsterTwo-BoldItalic-her.woff2")).length <= 4 * 1024, "lockup subset stays tiny");
  assert.doesNotMatch(font + read("components/ui/her-art.css") + read("components/dashboard/her-editorial.css"),
    /fonts\.googleapis|fonts\.gstatic|@import|https?:\/\//);
  const importers = readdirSync(".", { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile() && /\.(tsx?|mjs)$/.test(file.name) && !file.parentPath.includes("node_modules") && !file.parentPath.includes(".next"))
    .map((file) => join(file.parentPath, file.name))
    .filter((path) => !path.includes("tests") && !path.endsWith("her-font.ts") && read(path).includes("her-font"));
  assert.deepEqual(importers, [join("app", "dashboard", "layout.tsx")]);
});
