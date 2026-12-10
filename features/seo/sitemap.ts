import "server-only";
import type { MetadataRoute } from "next";
import { listPublicStories } from "@/lib/stories/story-actions";
import { getPublicEventList } from "@/lib/events/event-actions";
import { listPublicGalleries } from "@/lib/gallery/gallery-actions";
import { canonicalUrl } from "./metadata";

/** Public, indexable pages that always exist. */
export const STATIC_PUBLIC_PATHS = [
  "/",
  "/runs",
  "/stories",
  "/gallery",
  "/partners",
  "/about",
  "/membership",
  "/join",
  "/privacy",
  "/terms",
] as const;

/** Generous upper bound of pages read per collection, so one sitemap request always ends. */
const MAX_PAGES = 100;

type Page<T> = { items: T[]; nextCursor: string | null };
type Result<T> = { ok: true; data: Page<T> } | { ok: false; code: string };

async function collect<T>(
  read: (cursor: string | null) => Promise<Result<T>>,
): Promise<T[]> {
  const items: T[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const result = await read(cursor);
    if (!result.ok) break;
    items.push(...result.data.items);
    cursor = result.data.nextCursor;
    if (!cursor || seenCursors.has(cursor) || seenCursors.size + 1 >= MAX_PAGES) break;
    seenCursors.add(cursor);
  } while (cursor);
  return items;
}

export async function collectPublicSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  const [stories, events, galleries] = await Promise.all([
    collect((cursor) => listPublicStories({ limit: 100, ...(cursor ? { cursor } : {}) })),
    collect((cursor) => getPublicEventList({ limit: 50, ...(cursor ? { cursor } : {}) })),
    collect((cursor) => listPublicGalleries({ limit: 100, ...(cursor ? { cursor } : {}) })),
  ]);
  return [
    ...STATIC_PUBLIC_PATHS.map((path) => ({
      url: canonicalUrl(path),
      changeFrequency: path === "/" ? ("daily" as const) : ("weekly" as const),
      priority: path === "/" ? 1 : 0.7,
    })),
    ...stories.map((story) => ({
      url: canonicalUrl(`/stories/${encodeURIComponent(story.slug)}`),
      lastModified: story.publishedAt,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...events.map((event) => ({
      url: canonicalUrl(`/runs/${encodeURIComponent(event.slug)}`),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...galleries.map((gallery) => ({
      url: canonicalUrl(`/gallery/${encodeURIComponent(gallery.slug)}`),
      lastModified: gallery.publishedAt,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
  ];
}
