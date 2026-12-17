import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PublicPage } from "@/components/layout/PublicPage";
import { relatedPublicItems } from "@/features/seo/related";
import { cachedPublicStory, cachedPublicStories } from "@/lib/stories/story-cache";
import { StoryBlocksView, firstParagraph } from "@/features/stories-cms/StoryBlocksView";
import { deliverableUrl } from "@/features/public-site/media";
import { publicDate } from "@/features/public-site/format";
import { PublicUnavailable } from "@/features/public-site/PublicUnavailable";
import { JsonLd } from "@/features/seo/JsonLd";
import { pageMetadata } from "@/features/seo/metadata";
import { articleJsonLd, breadcrumbJsonLd } from "@/features/seo/structured-data";

export const dynamic = "force-dynamic";

/** One BE-12 read per request, shared by metadata and the page. */
const readStory = cache((slug: string) => cachedPublicStory(slug));

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const result = await readStory(slug);
  if (!result.ok) return pageMetadata({ path: `/stories/${encodeURIComponent(slug)}`, title: "Story", noIndex: true });
  const story = result.data;
  const cover = story.cover && deliverableUrl(story.cover) ? story.cover : null;
  return pageMetadata({
    path: `/stories/${encodeURIComponent(story.slug)}`,
    title: story.title,
    description: story.excerpt || firstParagraph(story.body) || `${story.title}, from the USS Running community journal.`,
    type: "article",
    publishedTime: story.publishedAt,
    image: cover
      ? { url: cover.url!, alt: cover.altText || story.title, width: cover.width, height: cover.height }
      : undefined,
  });
}

export default async function StoryPage({ params }: Params) {
  const { slug } = await params;
  const result = await readStory(slug);

  if (!result.ok) {
    if (result.code === "STORY_NOT_FOUND" || result.code === "STORY_INVALID_INPUT") notFound();
    return (
      <PublicPage>
        <PublicUnavailable
          kicker="USS JOURNAL"
          message="This story is temporarily unavailable. Please try again soon."
          backHref="/stories"
          backLabel="All stories"
        />
      </PublicPage>
    );
  }

  const story = result.data;
  const cover = deliverableUrl(story.cover);
  const nearby = story.category ? await cachedPublicStories({ category: story.category.slug, limit: 4 }) : null;
  const related = nearby?.ok ? relatedPublicItems(nearby.data.items, story.slug) : [];

  return (
    <PublicPage>
      <JsonLd data={articleJsonLd(story, cover)} />
      <JsonLd data={breadcrumbJsonLd("stories", story.slug, story.title)} />

      <article className="cms-article uss-article">
        <nav aria-label="Breadcrumb" className="uss-article-breadcrumb">
          <Link href="/stories">STORIES ↖</Link>
        </nav>
        {story.category ? (
          <Link className="kicker" href={`/stories?category=${encodeURIComponent(story.category.slug)}`}>{story.category.name}</Link>
        ) : (
          <span className="kicker">{story.contentType || "USS JOURNAL"}</span>
        )}
        <h1>{story.title}</h1>
        <p className="uss-article-byline">
          <time dateTime={story.publishedAt}>{publicDate(story.publishedAt)}</time>
          {story.author.displayName ? <span>BY {story.author.displayName.toUpperCase()}{story.author.roleTitle ? ` · ${story.author.roleTitle.toUpperCase()}` : ""}</span> : null}
        </p>
        {story.excerpt ? <p className="uss-article-excerpt">{story.excerpt}</p> : null}
        {cover ? (
          <figure className="uss-article-cover">
            <img
              src={cover}
              alt={story.cover?.altText || story.cover?.caption || `Cover for ${story.title}`}
              width={story.cover?.width ?? undefined}
              height={story.cover?.height ?? undefined}
            />
            {story.cover?.caption ? <figcaption>{story.cover.caption}</figcaption> : null}
          </figure>
        ) : null}
        <div className="uss-article-body">
          <StoryBlocksView blocks={story.body} />
        </div>
        {story.tags.length ? (
          <ul className="uss-article-tags" aria-label="Tags">
            {story.tags.map((t) => <li key={t.slug}>#{t.name}</li>)}
          </ul>
        ) : null}
        {related.length > 0 && <section aria-label="Related stories"><h2>More from this category</h2><ul>{related.map(item => <li key={item.slug}><Link href={`/stories/${encodeURIComponent(item.slug)}`}>{item.title}</Link></li>)}</ul></section>}
        <Link href="/stories" className="arrow-link">
          MORE STORIES ↗
        </Link>
      </article>

    </PublicPage>
  );
}
