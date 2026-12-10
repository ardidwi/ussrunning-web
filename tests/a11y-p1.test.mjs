import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInThisContext } from "node:vm";
import { Children, createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");

function loadTsx(file, imports = {}, environment = {}) {
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} };
  const parameters = ["require", "module", "exports", ...Object.keys(environment)].join(", ");
  const evaluate = runInThisContext(`(function(${parameters}) {${outputText}\n})`, { filename: file });
  evaluate((id) => Object.hasOwn(imports, id) ? imports[id] : require(id), module, module.exports, ...Object.values(environment));
  return module.exports;
}

function find(node, predicate) {
  if (!isValidElement(node)) return undefined;
  if (predicate(node)) return node;
  for (const child of Children.toArray(node.props.children)) {
    const match = find(child, predicate);
    if (match) return match;
  }
}

function hooks() {
  const cells = [];
  let cursor = 0;
  let effects = [];
  return {
    react: {
      useState(initial) {
        const index = cursor++;
        cells[index] ??= { value: initial };
        return [cells[index].value, (next) => {
          cells[index].value = typeof next === "function" ? next(cells[index].value) : next;
        }];
      },
      useRef(initial) {
        const index = cursor++;
        cells[index] ??= { current: initial };
        return cells[index];
      },
      useEffect(callback) { effects.push(callback); },
    },
    render(component, props) {
      cursor = 0;
      effects = [];
      return component(props);
    },
    commit() { effects.forEach((callback) => callback()); },
  };
}

test("the public skip link comes before navigation and targets a main landmark outside the header", () => {
  const skip = loadTsx("components/layout/SkipToContent.tsx");
  const { PublicPage } = loadTsx("components/layout/PublicPage.tsx", {
    "./SkipToContent": skip,
    "@/components/SiteHeader": () => createElement("header", null, createElement("nav", null, "Public navigation")),
    "@/components/SiteFooter": () => createElement("footer", null, "Footer"),
  });
  const rendered = renderToStaticMarkup(createElement(PublicPage, null, createElement("h1", null, "Runs")));
  assert.match(rendered, /<a[^>]+href="#main-content"[^>]*>Skip to content<\/a><header><nav>Public navigation<\/nav><\/header><main id="main-content" tabindex="-1"><h1>Runs<\/h1><\/main><footer>/);

  const css = read("components/layout/public-shell.css");
  assert.match(css, /\.uss-skip-link\s*\{[^}]*clip-path: inset\(50%\)/);
  assert.match(css, /\.uss-skip-link:focus\s*\{[^}]*clip-path: none/);
  assert.match(css, /scroll-padding-block-start: calc\(var\(--header-height\)/);
});

test("all public route shells and auth screens mount the skip link without duplicate main targets", () => {
  for (const route of ["page", "about/page", "gallery/page", "gallery/[slug]/page", "membership/page",
    "not-found", "partners/page", "privacy/page", "runs/page", "runs/[slug]/page", "stories/page",
    "stories/[slug]/page", "terms/page"]) {
    const source = read(`app/${route}.tsx`);
    assert.match(source, /<PublicPage[\s>]/, route);
    assert.doesNotMatch(source, /<SiteHeader|<main[\s>]/, route);
  }
  const auth = read("components/auth/AuthShell.tsx");
  assert.match(auth, /<SkipToContent \/>[\s\S]*<main className="uss-auth-main" id=\{MAIN_CONTENT_ID\} tabIndex=\{-1\}/);
  assert.doesNotMatch(read("components/HomeMotionExperience.tsx"), /<SiteHeader/);
});

test("ticker is static at initial render and repeats its message only in a hidden visual track", () => {
  const message = "Running together";
  const defaultTicker = loadTsx("components/home/CommunityTicker.tsx");
  const html = renderToStaticMarkup(createElement(defaultTicker.CommunityTicker, { message }));
  assert.match(html, /<p class="ticker-message">Running together<\/p>/);
  assert.doesNotMatch(html, /ticker-track|ticker-toggle/);

  let motion = true;
  const state = hooks();
  const { CommunityTicker } = loadTsx("components/home/CommunityTicker.tsx", {
    react: { ...state.react, useId: () => "ticker-test", useSyncExternalStore: () => motion },
  });
  const draw = () => state.render(CommunityTicker, { message });
  let ticker = draw();
  let button = find(ticker, (node) => node.type === "button");
  assert.equal(button.props["aria-label"], "Pause community ticker");
  assert.equal(button.props["aria-controls"], "ticker-test");
  assert.equal(find(ticker, (node) => node.props.className === "ticker-track").props["aria-hidden"], "true");
  assert.equal(find(ticker, (node) => node.props.className === "ticker-marquee").props["data-paused"], false);
  button.props.onClick();

  ticker = draw();
  button = find(ticker, (node) => node.type === "button");
  assert.equal(button.props.children, "Play");
  assert.equal(find(ticker, (node) => node.props.className === "ticker-marquee").props["data-paused"], true);
  button.props.onClick();
  assert.equal(find(draw(), (node) => node.props.className === "ticker-marquee").props["data-paused"], false);

  motion = false;
  ticker = draw();
  assert.equal(find(ticker, (node) => node.type === "button"), undefined);
  assert.equal(find(ticker, (node) => node.props.className === "ticker-track"), undefined);
  assert.equal(find(ticker, (node) => node.type === "p").props.children, message);
});

test("ticker animation is guarded by the no-preference query and CSS respects pause", () => {
  const css = read("app/globals.css");
  const motionRules = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"), css.indexOf("@keyframes ticker-marquee"));
  assert.match(css, /\.ticker-track,\s*\.ticker-toggle\s*\{\s*display: none;/);
  assert.equal((css.match(/animation: ticker-marquee/g) ?? []).length, 1);
  assert.match(motionRules, /\.ticker-marquee\s*\{[^}]*animation: ticker-marquee/);
  assert.match(motionRules, /\.ticker-marquee\[data-paused="true"\]\s*\{\s*animation-play-state: paused;/);
});

function onboarding(update) {
  const state = hooks();
  const focused = [];
  const navigated = [];
  const values = new Map([
    ["fullName", "Sample Runner"],
    ["phone", "08123456789"],
    ["emergencyContactName", "Sample Contact"],
    ["emergencyContactPhone", "08198765432"],
  ]);
  class FocusField {
    constructor(name) { this.name = name; }
    focus() { focused.push(this.name); }
  }
  const target = {
    values,
    elements: { namedItem: (key) => new FocusField(key) },
  };
  const { OnboardingDetails } = loadTsx("features/member-onboarding/OnboardingDetails.tsx", {
    react: state.react,
    "next/navigation": { useRouter: () => ({
      refresh: () => navigated.push("refresh"),
      replace: (path) => navigated.push(path),
    }) },
    "@/lib/auth/return-path": { eventReturnPath: (path) => path },
    "@/components/ui": { Button: (props) => createElement("button", props) },
    "@/components/ui/Field": { FieldLabel: ({ required: _required, ...props }) => createElement("label", props) },
    "@/components/ui/Input": { Input: (props) => createElement("input", props) },
    "@/lib/member/profile-actions": { updateOwnMemberProfile: update },
  }, {
    FormData: class FormData { constructor(form) { return form.values; } },
    HTMLInputElement: FocusField,
  });
  function render() {
    const tree = state.render(OnboardingDetails, {
      profile: { ...Object.fromEntries(values), version: "synthetic-version" },
    });
    tree.props.ref.current = target;
    state.commit();
    return tree;
  }
  return { values, render, focused, navigated, submit: async (tree) => tree.props.onSubmit({ preventDefault() {}, currentTarget: target }) };
}

test("onboarding links individual errors to their fields and focuses the first invalid control", async () => {
  let saves = 0;
  const form = onboarding(async () => { saves++; });
  form.values.set("phone", "wrong");
  form.values.set("emergencyContactPhone", "");
  const initial = form.render();
  assert.equal(initial.props.noValidate, true);
  assert.equal(initial.props.method, "post");
  await form.submit(initial);
  const result = form.render();
  const html = renderToStaticMarkup(result);
  assert.equal(saves, 0);
  assert.deepEqual(form.focused, ["phone"]);
  assert.match(html, /<p role="alert">Check the fields below\.<\/p><ul><li><a href="#onboarding-phone">Mobile number<\/a><\/li><li><a href="#onboarding-emergencyContactPhone">Emergency contact number<\/a>/);
  for (const key of ["phone", "emergencyContactPhone"]) {
    const input = find(result, (node) => node.props.name === key);
    assert.equal(input.props["aria-invalid"], true);
    assert.equal(input.props["aria-describedby"], `onboarding-${key}-error`);
    const error = find(result, (node) => node.props.id === `onboarding-${key}-error`);
    assert.equal(error.type, "p");
    assert.equal(error.props.tabIndex, undefined);
    assert.equal(error.props.role, undefined);
  }
  find(result, (node) => node.props.name === "phone").props.onChange();
  assert.equal(find(form.render(), (node) => node.props.name === "phone").props["aria-invalid"], undefined);
  assert.deepEqual(form.focused, ["phone"], "editing a field must not steal focus");
});

test("onboarding places server field errors on the control and preserves the successful destination", async () => {
  let saves = 0;
  const form = onboarding(async () => ++saves === 1
    ? { ok: false, code: "PROFILE_VALIDATION_ERROR", fieldErrors: { emergencyContactName: "INVALID" } }
    : { ok: true, data: { completion: { missingFields: [] } } });
  await form.submit(form.render());
  const result = form.render();
  assert.deepEqual(form.focused, ["emergencyContactName"]);
  assert.equal(find(result, (node) => node.props.name === "emergencyContactName").props["aria-invalid"], true);
  await form.submit(result);
  assert.deepEqual(form.navigated, ["/dashboard/member-card"]);
});

test("gallery uses authored text in priority order and hides a repeated caption from assistive technology", () => {
  const gallery = read("app/gallery/[slug]/page.tsx");
  assert.match(gallery, /const alt = item\.altTextOverride \|\| item\.media\.altText \|\| item\.caption \|\| ""/);
  assert.match(gallery, /<figcaption aria-hidden=\{item\.caption === alt \|\| undefined\}>/);
});
