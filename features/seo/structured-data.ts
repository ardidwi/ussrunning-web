import type { PublicEventDTO } from "@/lib/events/event-types";
import { canonicalUrl, DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE, SITE_NAME } from "./metadata";

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": canonicalUrl("/#organization"),
    name: SITE_NAME,
    url: canonicalUrl("/"),
    logo: canonicalUrl("/favicon-192.png"),
    description: DEFAULT_DESCRIPTION,
  };
}

export function eventJsonLd(event: PublicEventDTO) {
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    url: canonicalUrl(`/runs/${encodeURIComponent(event.slug)}`),
    description: event.summary || event.description?.paragraphs.join(" ") || undefined,
    startDate: eventLocalDate(event.startsAt, event.timezone),
    endDate: event.endsAt ? eventLocalDate(event.endsAt, event.timezone) : undefined,
    organizer: { "@type": "Organization", "@id": canonicalUrl("/#organization"), name: SITE_NAME, url: canonicalUrl("/") },
    image: event.cover?.url ? [canonicalUrl(event.cover.url)] : undefined,
    eventStatus: event.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    location: event.venueName || event.locationText
      ? { "@type": "Place", name: event.venueName ?? undefined, address: event.locationText ?? undefined }
      : undefined,
  };
}

/** Format the existing instant in the event's actual zone, never relabel UTC as WIB. */
export function eventLocalDate(value: string, timezone: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
      timeZoneName: "longOffset",
    }).formatToParts(date);
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const offset = part("timeZoneName").replace(/^GMT/, "") || "+00:00";
    if (!/^[+-]\d{2}:\d{2}$/.test(offset)) return date.toISOString();
    return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:${part("second")}${offset}`;
  } catch {
    return date.toISOString();
  }
}

export function breadcrumbJsonLd(list: "runs" | "stories" | "gallery", slug: string, title: string) {
  const name = { runs: "Runs", stories: "Stories", gallery: "Gallery" }[list];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: canonicalUrl("/") },
      { "@type": "ListItem", position: 2, name, item: canonicalUrl(`/${list}`) },
      { "@type": "ListItem", position: 3, name: title, item: canonicalUrl(`/${list}/${encodeURIComponent(slug)}`) },
    ],
  };
}

export function articleJsonLd(story: { slug: string; title: string; excerpt: string | null; publishedAt: string }, cover: string | null) {
  const organization = { "@type": "Organization", "@id": canonicalUrl("/#organization"), name: SITE_NAME };
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: story.title,
    description: story.excerpt ?? undefined,
    datePublished: story.publishedAt,
    image: [canonicalUrl(cover || DEFAULT_OG_IMAGE.url)],
    author: organization,
    publisher: organization,
    mainEntityOfPage: canonicalUrl(`/stories/${encodeURIComponent(story.slug)}`),
  };
}
