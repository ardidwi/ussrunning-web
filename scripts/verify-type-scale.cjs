// Type-scale browser QA: no rendered text below 13px, no horizontal overflow, readable measure.
// Usage: TYPE_QA_URL=http://localhost:3120 node scripts/verify-type-scale.cjs
//   TYPE_QA_SHOTS=<dir>   optional full-page screenshots named <surface>-<width>.png
//   TYPE_QA_REPORT_ONLY=1 record findings without failing (used for "before" baselines)
// Fixture routes (/design-system/*) only exist under `next dev`.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.join(process.env.USERPROFILE || "",
  ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"));

const base = process.env.TYPE_QA_URL || "http://localhost:3120";
const shots = process.env.TYPE_QA_SHOTS || "";
const reportOnly = process.env.TYPE_QA_REPORT_ONLY === "1";
const MIN_PX = 13;
const widths = (process.env.TYPE_QA_WIDTHS || "320,375,768,1440").split(",").map(Number);
const surfaces = [
  ["public-home", "/"],
  ["public-about", "/about"],
  ["public-runs", "/runs"],
  ["public-membership", "/membership"],
  ["public-stories", "/stories"],
  ["public-partners", "/partners"],
  ["public-gallery", "/gallery"],
  ["public-privacy", "/privacy"],
  ["public-terms", "/terms"],
  ["auth-login", "/login"],
  ["auth-join", "/join"],
  ["auth-register-flow", "/design-system?surface=auth&flow=register"],
  ["member-overview", "/design-system?surface=dashboard"],
  ["member-profile", "/design-system?surface=member"],
  ["member-card", "/design-system?surface=card"],
  ["member-pass", "/design-system?surface=pass"],
  ["member-registration", "/design-system?surface=registration"],
  ["member-identity", "/design-system/member-identity"],
  ["admin-overview", "/design-system/admin-ui?surface=overview-admin"],
  ["admin-members", "/design-system/admin-ui?surface=members"],
  ["admin-detail", "/design-system/admin-ui?surface=detail"],
  ["cms-workspace", "/design-system?surface=cms"],
  ["cms-stories", "/design-system?surface=stories&scenario=draft&flow=edit"],
  ["cms-media", "/design-system?surface=media"],
  ["cms-events", "/design-system?surface=events"],
  ["cms-scanner", "/design-system?surface=scanner"],
];

async function audit(page) {
  return page.evaluate(min => {
    const small = new Map();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim()) continue;
      const element = node.parentElement;
      if (!element || element.closest("svg,script,style,noscript,canvas,template")) continue;
      if (!element.checkVisibility({ opacityProperty: false, visibilityProperty: true })) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const size = parseFloat(getComputedStyle(element).fontSize);
      if (size < min - .01) {
        const key = `${element.tagName.toLowerCase()}.${String(element.className).trim().split(/\s+/).slice(0, 2).join(".")} ${size}px`;
        if (!small.has(key)) small.set(key, node.textContent.trim().slice(0, 40));
      }
    }
    // Measure: average characters per line for multi-line paragraphs.
    const measure = [];
    for (const p of document.querySelectorAll("p")) {
      if (!p.checkVisibility()) continue;
      const style = getComputedStyle(p), lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
      const lines = Math.round(p.getBoundingClientRect().height / lineHeight);
      const chars = p.textContent.trim().length;
      if (lines >= 3) measure.push({ text: p.textContent.trim().slice(0, 30), cpl: Math.round(chars / lines), size: style.fontSize });
    }
    return {
      small: [...small.entries()].map(([key, text]) => `${key} "${text}"`),
      overflow: document.documentElement.scrollWidth - innerWidth,
      longMeasure: measure.filter(m => m.cpl > 80),
      bodyMin: Math.min(...[...document.querySelectorAll("main p, article p")].filter(p => p.checkVisibility() && p.textContent.trim().length > 60).map(p => parseFloat(getComputedStyle(p).fontSize)), Infinity),
    };
  }, MIN_PX);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const report = { cases: 0, failures: [], warnings: [], runtime: [] };
  try {
    for (const width of widths) {
      const page = await browser.newPage({ viewport: { width, height: width < 500 ? 740 : 900 }, reducedMotion: "reduce" });
      page.on("pageerror", error => report.runtime.push(`${page.url()} @${width}: ${error.message}`));
      for (const [name, route] of surfaces) {
        const response = await page.goto(base + route, { waitUntil: "networkidle", timeout: 120_000 });
        if (!response || response.status() !== 200) { report.failures.push(`${name}@${width}: HTTP ${response && response.status()}`); continue; }
        await page.waitForTimeout(300);
        const result = await audit(page);
        report.cases++;
        for (const item of result.small) report.failures.push(`${name}@${width}: text below ${MIN_PX}px: ${item}`);
        if (result.overflow > 1) report.failures.push(`${name}@${width}: horizontal overflow ${result.overflow}px`);
        for (const item of result.longMeasure) report.warnings.push(`${name}@${width}: ${item.cpl} chars/line at ${item.size} "${item.text}"`);
        if (Number.isFinite(result.bodyMin) && result.bodyMin < 16) report.warnings.push(`${name}@${width}: body paragraph at ${result.bodyMin}px`);
        if (shots) {
          fs.mkdirSync(shots, { recursive: true });
          await page.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: true });
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  const summary = { ...report, failureCount: report.failures.length };
  console.log(JSON.stringify(summary, null, 1));
  if (!reportOnly) {
    assert.deepEqual(report.failures, [], "type scale violations");
    assert.deepEqual(report.runtime, [], "runtime errors");
  }
})().catch(error => { console.error(error); process.exit(1); });
