import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { loader } from "./frontend-loader.mjs";

const event = (overrides = {}) => ({
  id: overrides.id ?? "00000000-0000-4000-8000-000000000001",
  slug: "night-run",
  eventType: "community-run",
  title: "NIGHT RUN",
  summary: null,
  description: null,
  startsAt: "2026-12-05T12:00:00.000Z",
  endsAt: null,
  timezone: "Asia/Jakarta",
  venueName: "GBK",
  locationText: null,
  mapUrl: null,
  registrationOpensAt: null,
  registrationClosesAt: null,
  capacity: null,
  waitlistEnabled: false,
  status: "registration_open",
  ...overrides,
});

test("years render without thousands separators while counts keep them", () => {
  const { formatMetric, publicDate } = loader()("features/public-site/format.ts");
  assert.equal(formatMetric(2024, "year"), "2024");
  assert.equal(formatMetric(12500, "count"), "12,500");
  assert.equal(publicDate("2024-07-04T00:30:00.000Z"), "04 JUL 2024");
  assert.equal(publicDate("not-a-date"), "");
});

test("upcoming events exclude past, completed and cancelled records", () => {
  const { isUpcomingEvent } = loader({ "@/lib/events/event-actions": {} })("features/public-events/server.ts");
  const now = new Date("2026-12-01T00:00:00.000Z");
  assert.equal(isUpcomingEvent(event(), now), true);
  assert.equal(isUpcomingEvent(event({ startsAt: "2026-11-01T00:00:00.000Z" }), now), false);
  assert.equal(
    isUpcomingEvent(event({ startsAt: "2026-11-30T20:00:00.000Z", endsAt: "2026-12-01T02:00:00.000Z" }), now),
    true,
    "an event still in progress is upcoming",
  );
  assert.equal(isUpcomingEvent(event({ status: "completed" }), now), false);
  assert.equal(isUpcomingEvent(event({ status: "cancelled" }), now), false);
});

test("home and login share one bounded BE-07 read and never invent events", async () => {
  const calls = [];
  const items = [
    event({ id: "a", startsAt: "2026-11-01T00:00:00.000Z" }),
    event({ id: "b" }),
    event({ id: "c", startsAt: "2026-12-12T00:00:00.000Z" }),
  ];
  const load = (result) =>
    loader({
      "@/lib/events/event-actions": {
        getPublicEventList: async (input) => {
          calls.push(input);
          return result;
        },
      },
    })("features/public-events/server.ts").loadUpcomingPublicEvents;
  const ok = await load({ ok: true, data: { items, nextCursor: null } })(1, new Date("2026-12-01T00:00:00Z"));
  assert.deepEqual(ok, { ok: true, items: [items[1]] });
  // Contract change (event-ops lane): the "starts after now" filter now runs server-side with the exact page size.
  assert.deepEqual(calls[0], { limit: 1, upcoming: true });
  const failed = await load({ ok: false, code: "EVENT_UNAVAILABLE" })(2);
  assert.deepEqual(failed, { ok: false, code: "EVENT_UNAVAILABLE" });
});

test("event card labels come from the lifecycle state and the event timezone", () => {
  const { eventStatusLabel, eventCardDate } = loader()("features/public-events/presentation.ts");
  assert.equal(eventStatusLabel("registration_open"), "RSVP OPEN");
  assert.equal(eventStatusLabel("published"), "COMING SOON");
  const date = eventCardDate("2026-12-05T23:30:00.000Z", "Asia/Jakarta");
  assert.deepEqual(date, { day: "06", month: "DEC", full: "06 DEC 2026", time: "06:30" });
  assert.equal(eventCardDate("2026-12-05T23:30:00.000Z", "Not/AZone").day, "06");
  assert.equal(eventCardDate("bad", "Asia/Jakarta").full, "DATE TBA");
});

test("public media is rendered only when delivery is available", () => {
  const { deliverableUrl, firstDeliverable } = loader()("features/public-site/media.ts");
  const ready = { id: "1", url: "https://cdn.test/a.jpg", deliveryAvailable: true };
  const blocked = { id: "2", url: "https://private.test/key", deliveryAvailable: false };
  assert.equal(deliverableUrl(ready), ready.url);
  assert.equal(deliverableUrl(blocked), null);
  assert.equal(deliverableUrl(null), null);
  assert.equal(firstDeliverable([blocked, ready], "2"), ready);
  assert.equal(firstDeliverable([blocked], null), null);
});

test("page metadata is canonical, absolute-titled and has share images", () => {
  const previous = process.env.APP_BASE_URL;
  process.env.APP_BASE_URL = "https://uss.example/some/path";
  try {
    const { pageMetadata, siteUrl, clampDescription, DEFAULT_OG_IMAGE } = loader()("features/seo/metadata.ts");
    assert.equal(siteUrl().toString(), "https://uss.example/");
    const meta = pageMetadata({ path: "/stories/a", title: "A Story", type: "article", image: { url: "https://cdn.test/c.jpg", alt: "Cover" } });
    assert.deepEqual(meta.title, { absolute: "A Story — USS Running" });
    assert.equal(meta.alternates.canonical, "https://www.ussrunning.com/stories/a");
    assert.equal(meta.openGraph.url, meta.alternates.canonical);
    assert.equal(meta.twitter.title, meta.openGraph.title);
    assert.equal(meta.twitter.description, meta.description);
    assert.equal(meta.openGraph.type, "article");
    assert.equal(meta.openGraph.images[0].url, "https://cdn.test/c.jpg");
    assert.equal(meta.twitter.card, "summary_large_image");
    const fallback = pageMetadata({ path: "/", title: null });
    assert.equal(fallback.title.absolute, "USS Running — Community in Motion");
    assert.deepEqual(fallback.openGraph.images[0], { ...DEFAULT_OG_IMAGE, url: "https://www.ussrunning.com/brand/og" });
    assert.equal(pageMetadata({ path: "/login", title: "Log in", noIndex: true }).robots.index, false);
    assert.equal(clampDescription("x".repeat(200)).length, 155);
    const long = pageMetadata({ path: "/stories/long", title: "Long title ".repeat(20), description: "Long description ".repeat(20) });
    assert.ok(long.title.absolute.length <= 60);
    assert.ok(long.description.length <= 155);
    assert.ok(long.title.absolute.endsWith(" — USS Running"));
    assert.equal(long.twitter.title, long.openGraph.title);
    process.env.APP_BASE_URL = "not a url";
    assert.match(siteUrl().toString(), /^(https:\/\/|http:\/\/localhost)/);
  } finally {
    if (previous === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = previous;
  }
});

test("sitemap follows published cursors past ten pages and survives a failing collection", async () => {
  let storyReads = 0;
  const { collectPublicSitemapEntries, STATIC_PUBLIC_PATHS } = loader({
    "@/lib/stories/story-actions": {
      listPublicStories: async ({ cursor }) => {
        assert.equal(cursor, storyReads ? `next-${storyReads}` : undefined);
        storyReads += 1;
        return { ok: true, data: { items: [{ slug: `day ${storyReads}`, publishedAt: "2024-07-04T00:00:00Z" }], nextCursor: storyReads < 12 ? `next-${storyReads}` : null } };
      },
    },
    "@/lib/events/event-actions": {
      getPublicEventList: async ({ cursor }) => cursor
        ? { ok: false, code: "EVENT_UNAVAILABLE" }
        : { ok: true, data: { items: [event()], nextCursor: "next-run" } },
    },
    "@/lib/gallery/gallery-actions": {
      listPublicGalleries: async () => ({ ok: true, data: { items: [{ slug: "race-week", publishedAt: "2026-01-01T00:00:00Z" }], nextCursor: null } }),
    },
  })("features/seo/sitemap.ts");
  const entries = await collectPublicSitemapEntries();
  const urls = entries.map((entry) => entry.url);
  assert.equal(storyReads, 12);
  assert.ok(!urls.includes("https://www.ussrunning.com/join"));
  assert.ok(urls.every(url => !/^https:\/\/www\.ussrunning\.com\/(?:admin|dashboard|login|api)(?:\/|$)/.test(url)));
  assert.ok(urls.includes("https://www.ussrunning.com/stories/day%2012"));
  assert.ok(urls.includes("https://www.ussrunning.com/gallery/race-week"));
  for (const path of STATIC_PUBLIC_PATHS) assert.ok(urls.includes("https://www.ussrunning.com" + path));
  assert.ok(urls.includes("https://www.ussrunning.com/runs/night-run"));
  for (const path of STATIC_PUBLIC_PATHS) assert.ok(!/^\/(admin|dashboard|login|api)/.test(path));
});

test("unavailable story, run and gallery pages are never indexable; sitemap reads are bounded", () => {
  for (const [file, title] of [["app/stories/[slug]/page.tsx", "Story"], ["app/runs/[slug]/page.tsx", "Run"], ["app/gallery/[slug]/page.tsx", "Gallery"]]) {
    const line = readFileSync(file, "utf8").split(/\r?\n/).find((l) => l.includes("if (!result.ok) return pageMetadata("));
    assert.ok(line?.includes(`title: "${title}", noIndex: true`), file);
  }
  assert.match(readFileSync("features/seo/sitemap.ts", "utf8"), /const MAX_PAGES = 100;/);
});

test("organization and event markup uses real public fields", () => {
  const { organizationJsonLd, eventJsonLd } = loader()("features/seo/structured-data.ts");
  const organization = organizationJsonLd();
  assert.equal(organization["@type"], "Organization");
  assert.equal(organization.url, "https://www.ussrunning.com/");
  assert.ok(existsSync(new URL(organization.logo).pathname.replace(/^\//, "public/")));
  const sparse = JSON.parse(JSON.stringify(eventJsonLd(event())));
  assert.equal(sparse["@type"], "Event");
  assert.equal(sparse.url, "https://www.ussrunning.com/runs/night-run");
  assert.equal(sparse.location.name, "GBK");
  assert.equal(sparse.startDate, "2026-12-05T19:00:00+07:00");
  assert.equal(sparse.eventStatus, "https://schema.org/EventScheduled");
  assert.equal(sparse.organizer["@id"], "https://www.ussrunning.com/#organization");
  for (const key of ["address", "image", "eventAttendanceMode", "offers"]) {
    assert.equal((key === "address" ? sparse.location : sparse)[key], undefined, key);
  }
  const complete = eventJsonLd(event({
    status: "cancelled",
    locationText: "Fixture meeting address",
    cover: { url: "https://cdn.test/cover.jpg" },
  }));
  assert.equal(complete.location.address, "Fixture meeting address");
  assert.deepEqual(complete.image, ["https://cdn.test/cover.jpg"]);
  assert.equal(complete.eventStatus, "https://schema.org/EventCancelled");
});

test("robots advertises the canonical sitemap and disallows private routes", () => {
  const { default: robots } = loader()("app/robots.ts");
  const output = robots();
  assert.equal(output.sitemap, "https://www.ussrunning.com/sitemap.xml");
  assert.equal(output.rules.allow, "/");
  for (const path of ["/admin", "/dashboard", "/api"]) assert.ok(output.rules.disallow.includes(path));
  for (const path of ["/login", "/join", "/runs", "/stories", "/gallery"]) assert.ok(!output.rules.disallow.includes(path));
});

test("proxy sends visitors without a session to sign in and leaves sessions to server guards", async () => {
  const { NEON_AUTH_SESSION_COOKIE_NAME } = await import("@neondatabase/auth/server");
  const { NextRequest } = createRequire(import.meta.url)("next/server");
  const { proxy, config } = loader()("proxy.ts");
  const anonymous = proxy(new NextRequest("https://uss.example/dashboard/profile?tab=a"));
  assert.equal(anonymous.status, 307);
  const target = new URL(anonymous.headers.get("location"));
  assert.equal(target.pathname, "/login");
  assert.equal(target.searchParams.get("returnTo"), "/dashboard/profile?tab=a");
  assert.equal(target.searchParams.has("reason"), false, "never claims the session expired");
  const signedIn = proxy(
    new NextRequest("https://uss.example/admin", { headers: { cookie: `${NEON_AUTH_SESSION_COOKIE_NAME}=token` } }),
  );
  assert.equal(signedIn.headers.get("location"), null);
  // D5.3 correlation: matched requests carry a fresh server id; a client-sent id is overwritten.
  const forged = proxy(new NextRequest("https://uss.example/api/jobs/notifications", { headers: { "x-uss-request-id": "forged" } }));
  assert.equal(forged.headers.get("location"), null, "API routes are never redirected by the proxy");
  assert.match(forged.headers.get("x-request-id"), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(forged.headers.get("x-middleware-request-x-uss-request-id"), forged.headers.get("x-request-id"));
  assert.match(anonymous.headers.get("x-request-id"), /^[0-9a-f-]{36}$/);
  const login = proxy(new NextRequest("https://uss.example/login"));
  assert.equal(login.headers.get("location"), null, "/login is matched for correlation only");
  assert.notEqual(login.headers.get("x-request-id"), forged.headers.get("x-request-id"));
  assert.equal(proxy(new NextRequest("https://uss.example/administrator")).headers.get("location"), null, "prefix match is segment-exact");
  assert.deepEqual(config.matcher, ["/dashboard", "/dashboard/:path*", "/admin", "/admin/:path*", "/api/:path*", "/login", "/join"]);
  for (const path of config.matcher) assert.doesNotMatch(path, /^\/(?:$|stories|gallery|events)/, "public pages stay outside the proxy");
});

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test("legacy public code is retired and public pages carry no demo data", () => {
  for (const file of [
    "lib/content.ts",
    "data/site.ts",
    "lib/cms.ts",
    "lib/admin.ts",
    "lib/audit.ts",
    "app/admin/actions.ts",
    "components/admin/AdminWorkspace.tsx",
    "components/cms/Workspace.tsx",
    "components/cms/DemoProvider.tsx",
    "components/cms/PublicContent.tsx",
    "lib/stories/story-starter.ts",
  ])
    assert.equal(existsSync(file), false, `${file} must stay retired`);
  const appSources = [...sources("app"), ...sources("components"), ...sources("features")].map((file) => [
    file,
    readFileSync(file, "utf8"),
  ]);
  for (const [file, text] of appSources) {
    assert.doesNotMatch(text, /@\/lib\/content|@\/data\/site|story-starter|DemoProvider|unsplash\.com/, file);
  }
  const home = readFileSync("app/page.tsx", "utf8");
  assert.doesNotMatch(home, /The CMS controls/);
  assert.match(home, /loadUpcomingPublicEvents/);
  // UI Phase 3: the auth brand panel copy comes from the published "Login visual" slot (defaults otherwise).
  assert.match(readFileSync("components/auth/AuthShell.tsx", "utf8"), /getPublicSiteContent\("login\.visual"\)/);
});

test("SEO routes exist and /events redirects to /runs", () => {
  for (const file of ["app/sitemap.ts", "app/robots.ts", "public/favicon.ico", "public/apple-touch-icon.png", "app/not-found.tsx", "app/brand/og/route.tsx", "app/gallery/page.tsx", "app/gallery/[slug]/page.tsx"])
    assert.equal(existsSync(file), true, file);
  // Static black-and-white icons, declared once in the root metadata.
  const layout = readFileSync("app/layout.tsx", "utf8");
  assert.match(layout, /url: "\/favicon\.ico"/);
  assert.match(layout, /apple: \{ url: "\/apple-touch-icon\.png"/);
  const config = readFileSync("next.config.ts", "utf8");
  assert.match(config, /source: "\/events", destination: "\/runs", permanent: true/);
  assert.match(config, /source: "\/events\/:slug", destination: "\/runs\/:slug"/);
  for (const page of ["app/page.tsx", "app/stories/page.tsx", "app/stories/[slug]/page.tsx", "app/runs/page.tsx", "app/runs/[slug]/page.tsx", "app/gallery/page.tsx", "app/gallery/[slug]/page.tsx", "app/partners/page.tsx", "app/about/page.tsx"])
    assert.match(readFileSync(page, "utf8"), /pageMetadata\(/, page);
});

test("join, membership and privacy declare canonical page metadata", () => {
  for (const page of ["join", "membership", "privacy"]) {
    const code = readFileSync(`app/${page}/page.tsx`, "utf8");
    assert.match(code, /export const metadata: Metadata = pageMetadata\(\{/, page);
    assert.match(code, new RegExp(`path: "/${page}"`), page);
  }
});


test("round 2 public structured data has canonical breadcrumbs and organization authors", () => {
  const { articleJsonLd, breadcrumbJsonLd, eventLocalDate } = loader()("features/seo/structured-data.ts");
  for (const list of ["runs", "stories", "gallery"]) {
    const crumb = breadcrumbJsonLd(list, "a b", "Example");
    assert.equal(crumb["@type"], "BreadcrumbList");
    assert.deepEqual(crumb.itemListElement.map(x => x.position), [1, 2, 3]);
    assert.equal(crumb.itemListElement[2].item, `https://www.ussrunning.com/${list}/a%20b`);
  }
  const article = articleJsonLd({ slug: "example", title: "Example", excerpt: null, publishedAt: "2026-01-01T00:00:00Z" }, null);
  assert.equal(article["@type"], "Article");
  assert.equal(article.author["@type"], "Organization");
  assert.equal(article.image[0], "https://www.ussrunning.com/brand/og");
  assert.equal(article.datePublished, "2026-01-01T00:00:00Z");
  assert.equal(eventLocalDate("2026-12-05T23:30:00Z", "Asia/Jakarta"), "2026-12-06T06:30:00+07:00");
  assert.equal(eventLocalDate("2026-12-05T23:30:00Z", "Asia/Makassar"), "2026-12-06T07:30:00+08:00");
  for (const route of ["join", "login"]) assert.match(readFileSync(`app/${route}/page.tsx`, "utf8"), /noIndex: true/);
  assert.match(readFileSync("app/layout.tsx", "utf8"), /<JsonLd data=\{organizationJsonLd\(\)\}/);
  for (const route of ["runs", "stories", "gallery"]) assert.match(readFileSync(`app/${route}/[slug]/page.tsx`, "utf8"), /<JsonLd data=\{breadcrumbJsonLd\(/);
});

test("related public items exclude the current slug and duplicate links", () => {
  const { relatedPublicItems } = loader()("features/seo/related.ts");
  const items = ["a", "b", "b", "c", "d", "e"].map(slug => ({ slug }));
  assert.deepEqual(relatedPublicItems(items, "a").map(x => x.slug), ["b", "c", "d"]);
  assert.deepEqual(relatedPublicItems([{slug:"a"}], "a"), []);
  assert.match(readFileSync("app/runs/[slug]/page.tsx", "utf8"), /href="\/runs">All runs/);
  assert.match(readFileSync("app/stories/[slug]/page.tsx", "utf8"), /relatedPublicItems/);
  assert.match(readFileSync("app/gallery/[slug]/page.tsx", "utf8"), /item\.altTextOverride \|\| item\.media\.altText \|\| item\.caption/);
});
