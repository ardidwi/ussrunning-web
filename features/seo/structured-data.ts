import type { PublicEventDTO } from "@/lib/events/event-types";
import { canonicalUrl, DEFAULT_DESCRIPTION, SITE_NAME } from "./metadata";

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
    startDate: event.startsAt,
    endDate: event.endsAt ?? undefined,
    image: event.cover?.url ? [canonicalUrl(event.cover.url)] : undefined,
    eventStatus: event.status === "cancelled" ? "https://schema.org/EventCancelled" : undefined,
    location: event.venueName || event.locationText
      ? { "@type": "Place", name: event.venueName ?? undefined, address: event.locationText ?? undefined }
      : undefined,
  };
}
