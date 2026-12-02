// D5.5 public-page performance measurement (local production build only; never a deployed site).
//   npm run build && npx next start -p 3160   (separate shell)
//   node scripts/performance/measure-home.cjs http://localhost:3160 [path ...]
// Reports, per viewport: TTFB, FCP, LCP, CLS, long-task total (TBT proxy) for the first 5 s,
// transferred JS/CSS/image/font bytes, and the hero canvas frame rate while idle and while scrolling.
// The mobile profile adds 4x CPU throttling via CDP. Chromium comes from PLAYWRIGHT_CHROMIUM_EXECUTABLE.
const { chromium } = require("@playwright/test");

const origin = process.argv[2] || "http://localhost:3160";
const paths = process.argv.slice(3).length ? process.argv.slice(3) : ["/"];
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error("Measure a local production build only.");
const profiles = [
  { name: "desktop-1440", viewport: { width: 1440, height: 900 }, cpu: 1 },
  { name: "mobile-375-cpu4x", viewport: { width: 375, height: 812 }, cpu: 4, mobile: true },
];

async function measure(browser, profile, path) {
  const context = await browser.newContext({ viewport: profile.viewport, isMobile: !!profile.mobile, hasTouch: !!profile.mobile, deviceScaleFactor: profile.mobile ? 2 : 1 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (profile.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
  await page.addInitScript(() => {
    window.__perf = { lcp: 0, cls: 0, longTasks: 0, longTaskCount: 0 };
    new PerformanceObserver(list => { for (const e of list.getEntries()) window.__perf.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver(list => { for (const e of list.getEntries()) { window.__perf.longTasks += Math.max(0, e.duration - 50); window.__perf.longTaskCount++; } }).observe({ type: "longtask", buffered: true });
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(origin + path, { waitUntil: "load" });
  await page.waitForTimeout(5000);
  const frames = async scroll => page.evaluate(async scroll => {
    let count = 0; const start = performance.now();
    await new Promise(resolve => { const tick = now => { count++; if (scroll) window.scrollBy(0, 6); if (now - start < 3000) requestAnimationFrame(tick); else resolve(); }; requestAnimationFrame(tick); });
    return Math.round(count / ((performance.now() - start) / 1000));
  }, scroll);
  const idleFps = await frames(false);
  const scrollFps = await frames(true);
  const result = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    const bytes = { script: 0, css: 0, img: 0, font: 0, other: 0 };
    for (const r of performance.getEntriesByType("resource")) {
      const kind = r.initiatorType === "script" ? "script" : r.initiatorType === "link" && /\.css/.test(r.name) ? "css" : r.initiatorType === "img" || /\.(png|jpe?g|webp|svg|avif)/.test(r.name) ? "img" : /\.(woff2?|ttf)/.test(r.name) ? "font" : "other";
      bytes[kind] += r.transferSize || r.encodedBodySize || 0;
    }
    return { ttfbMs: Math.round(nav.responseStart), fcpMs: Math.round(fcp?.startTime ?? 0), lcpMs: Math.round(window.__perf.lcp), cls: Number(window.__perf.cls.toFixed(4)),
      longTaskMs: Math.round(window.__perf.longTasks), longTasks: window.__perf.longTaskCount, kb: Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, Math.round(v / 1024)])),
      canvas: !!document.querySelector(".uss-motion-canvas") };
  });
  await context.close();
  return { profile: profile.name, path, ...result, idleFps, scrollFps, errors: errors.length };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const path of paths) for (const profile of profiles) console.log(JSON.stringify(await measure(browser, profile, path)));
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
