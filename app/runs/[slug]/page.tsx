import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { getPublicEventDetail } from "@/lib/events/event-actions";
import { loadRegistrationHistory } from "@/features/event-registration/api/server";
import { PublicEventDetail } from "@/features/event-registration/components/PublicEventDetail";
import { PublicUnavailable } from "@/features/public-site/PublicUnavailable";
import { JsonLd } from "@/features/seo/JsonLd";
import { pageMetadata } from "@/features/seo/metadata";
import { eventJsonLd } from "@/features/seo/structured-data";
import { eventCardDate } from "@/features/public-events/presentation";

export const dynamic = "force-dynamic";

const readEvent = cache((slug: string) => getPublicEventDetail(slug));

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const result = await readEvent(slug);
  if (!result.ok) return pageMetadata({ path: `/runs/${encodeURIComponent(slug)}`, title: "Run", noIndex: true });
  const event = result.data;
  const date = eventCardDate(event.startsAt, event.timezone);
  const place = event.venueName || event.locationText;
  return pageMetadata({
    path: `/runs/${encodeURIComponent(event.slug)}`,
    title: event.title,
    description:
      event.summary ||
      event.description?.paragraphs[0] ||
      [event.title, `${date.full} · ${date.time}`, place].filter(Boolean).join(" · "),
    image: event.cover?.url ? { ...event.cover, url: event.cover.url, alt: event.cover.altText || event.title } : undefined,
  });
}

export default async function RunDetailPage({ params }: Params) {
  const { slug } = await params;
  const event = await readEvent(slug);

  if (!event.ok) {
    if (event.code === "EVENT_NOT_FOUND" || event.code === "EVENT_VALIDATION_ERROR") notFound();
    return (
      <main className="page-black">
        <SiteHeader />
        <PublicUnavailable
          kicker="USS RUNS"
          message="This run is temporarily unavailable. Please try again soon."
          backHref="/runs"
          backLabel="All runs"
        />
        <SiteFooter />
      </main>
    );
  }

  return (
    <main className="page-black">
      <SiteHeader />
      <JsonLd data={eventJsonLd(event.data)} />
      <PublicEventDetail
        event={event.data}
        registration={await loadRegistrationHistory(event.data.id)}
      />
      <SiteFooter />
    </main>
  );
}
