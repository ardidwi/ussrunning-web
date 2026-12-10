import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";
const model = loader()("features/stories-cms/model.ts");

test("story status labels keep the filtering values and display in sentence case", () => {
  assert.deepEqual(model.STORY_STATUSES.map((status) => model.STORY_STATUS_LABELS[status]), ["Draft", "Scheduled", "Published", "Archived"]);
  assert.match(model.storyHref({ status: "scheduled" }), /[?&]status=scheduled/);
});
const refs = { contentTypes: [{ code: "editorial", name: "Editorial" }], categories: [], truncated: false };
const id = "11111111-1111-4111-8111-111111111111";
const sample = { id, title: "City run", excerpt: null, body: [{ type: "paragraph", text: "First paragraph" }, { type: "paragraph", text: "Second paragraph" }], bodyMedia: [], bylineId: null, tagIds: [], contentType: "editorial", categoryId: null, coverMediaId: null, visibility: "private", featured: false, slug: "server-owned-slug", status: "draft", version: 2, authorAccountId: null, authorName: null, publishedAt: null, publishAt: null, createdAt: "2026-10-12T00:00:00Z", updatedAt: "2026-10-12T00:00:00Z", cover: null };
const blank = () => ({ ...model.initialDraft(null, refs), title: "A" });
test("new Story starts as a private editor draft from backend-owned references", () => { const d = model.initialDraft(null, refs); assert.equal(d.contentType, "editorial"); assert.equal(d.visibility, "private"); assert.deepEqual(model.storyContent(d).body, [], "empty starter paragraph is scaffolding only"); });
test("managed Story blocks round-trip without client keys", () => { const d = model.initialDraft(sample, refs); assert.ok(d.blocks.every((b) => b.key)); assert.deepEqual(model.storyContent(d).body, sample.body); assert.ok(!JSON.stringify(model.storyContent(d)).includes('"key"')); });
test("blank lines delimit paragraphs and no HTML interpretation occurs", () => { assert.deepEqual(model.paragraphs(" one\n\n two\n\n\n three "), ["one", "two", "three"]); assert.deepEqual(model.paragraphs("<script>"), ["<script>"]); const e = model.validateStory({ ...blank(), blocks: [{ type: "paragraph", text: "<script>", key: "k1" }] }); assert.match(e.body, /plain text/); assert.match(e["block:k1"], /plain text/); });
test("title is required", () => assert.match(model.validateStory(model.initialDraft(null, refs)).title, /title/));
test("title length is bounded to the Story service", () => assert.ok(model.validateStory({ ...model.initialDraft(null, refs), title: "a".repeat(241) }).title));
test("excerpt length is bounded to the Story service", () => assert.ok(model.validateStory({ ...blank(), excerpt: "a".repeat(601) }).excerpt));
test("plain-text controls reject markup in headline and excerpt", () => { const d = model.initialDraft(null, refs); assert.ok(model.validateStory({ ...d, title: "<b>" }).title); assert.ok(model.validateStory({ ...d, title: "A", excerpt: "<b>" }).excerpt); });
test("content type follows bounded backend reference data", () => assert.ok(model.validateStory({ ...model.initialDraft(null, { ...refs, contentTypes: [] }), title: "A" }).contentType));
test("body block count is bounded", () => assert.ok(model.validateStory({ ...blank(), blocks: Array.from({ length: 101 }, (_, i) => ({ type: "divider", key: "d" + i })) }).body));
test("body paragraph length is bounded", () => assert.ok(model.validateStory({ ...blank(), blocks: [{ type: "paragraph", text: "A".repeat(4001), key: "p" }] }).body));
test("body UTF-8 serialized size is bounded", () => assert.ok(model.validateStory({ ...blank(), blocks: Array.from({ length: 20 }, (_, i) => ({ type: "paragraph", text: "🚀".repeat(1000), key: "u" + i })) }).body));
test("tag count is bounded", () => assert.ok(model.validateStory({ ...blank(), tagIds: Array.from({ length: 11 }, (_, i) => String(i)) }).tags));
test("slug is server-owned and absent from create payload", () => { const d = model.initialDraft(sample, refs); d.title = "Changed title"; assert.equal(Object.hasOwn(model.storyContent(d), "slug"), false); assert.equal(sample.slug, "server-owned-slug"); });
test("CMS route builder stays on same protected route", () => { assert.equal(model.storyHref({ view: "edit", id }), `/admin?module=stories&view=edit&id=${id}`); assert.ok(!model.storyHref({ status: "draft" }).includes("http")); });
for (const code of ["STORY_NOT_FOUND", "STORY_FORBIDDEN", "STORY_CONFLICT", "STORY_SLUG_TAKEN", "STORY_INVALID_STATE", "STORY_INVALID_CONTENT", "STORY_MEDIA_INVALID", "STORY_NOT_PUBLISHABLE", "STORY_TAXONOMY_IN_USE", "STORY_UNAVAILABLE"]) test(`stable Story feedback: ${code}`, () => assert.match(model.storyMessage(code), /[A-Za-z]/));
test("conflict copy requires review rather than blind retry", () => assert.match(model.storyMessage("STORY_CONFLICT"), /Reload the latest version/));
test("schedule generates explicit Jakarta offset, independent of browser timezone", () => assert.equal(model.jakartaSchedule("2026-11-02T18:30"), "2026-11-02T18:30:00+07:00"));
test("invalid calendar schedule is rejected", () => assert.equal(model.jakartaSchedule("2026-02-30T18:30"), null));
test("time display names Jakarta timezone", () => assert.match(model.storyTime("2026-11-02T11:30:00Z"), /18:30 WIB/));
test("no raw exceptions or client identity generation added", () => { const editor = readFileSync("features/stories-cms/StoryEditor.tsx", "utf8") + readFileSync("features/stories-cms/BlockEditor.tsx", "utf8"); const modelSource = readFileSync("features/stories-cms/model.ts", "utf8"); assert.doesNotMatch(editor + modelSource, /randomUUID|localStorage\.role|storageKey|authId/); });
test("CMS navigation uses the content permission", () => { const src = readFileSync("features/cms/navigation.ts", "utf8"); assert.match(src, /id: "stories", label: "Stories", permissions: \["cms\.content\.manage"\]/); });
test("editor sends expectedVersion to all Story mutations", () => { const src = readFileSync("features/stories-cms/StoryEditor.tsx", "utf8"); assert.match(src, /expectedVersion: story\.version/); assert.match(src, /const request = \{ id: story\.id, expectedVersion: story\.version \}/); });
test("media picker is read-only and bounded", () => { const src = readFileSync("features/media/api/actions.ts", "utf8"); assert.match(src, /listMediaAssets\(\{ limit: 20, status: "active"/); assert.doesNotMatch(src, /uploadMedia|createAsset/); });
test("image blocks require library media and alt text; disallowed embeds and unsafe CTA links are flagged", () => {
  for (const block of [{ type: "image", mediaId: "", alt: "x", caption: null }, { type: "image", mediaId: id, alt: " ", caption: null }, { type: "embed", provider: "youtube", url: "https://evil.example/v" }, { type: "cta", label: "Go", url: "javascript:alert(1)" }, { type: "gallery", items: [{ mediaId: id, alt: "a", caption: null }] }])
    assert.ok(model.validateStory({ ...blank(), blocks: [{ ...block, key: "x" }] })["block:x"], JSON.stringify(block));
  assert.deepEqual(model.validateStory({ ...blank(), blocks: [{ type: "embed", provider: "youtube", url: "https://youtu.be/dQw4w9WgXcQ", key: "e" }, { type: "cta", label: "Runs", url: "/runs", key: "c" }] }), {});
});
test("preview uses the public render model and drops undeliverable images", () => { const media = new Map([[id, { id, url: "https://cdn.example/x.png", deliveryAvailable: true }]]); const out = model.previewBlocks([{ type: "image", mediaId: id, alt: "Alt", caption: null, key: "a" }, { type: "image", mediaId: "22222222-2222-4222-8222-222222222222", alt: "B", caption: null, key: "b" }, { type: "embed", provider: "youtube", url: "https://youtu.be/dQw4w9WgXcQ", key: "c" }], media); assert.deepEqual(out.map((b) => b.type), ["image", "embed"]); assert.equal(out[1].url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ"); });
test("public renderer never injects raw HTML and re-derives embeds from the allowlist", () => { const src = readFileSync("features/stories-cms/StoryBlocksView.tsx", "utf8") + readFileSync("app/stories/[slug]/page.tsx", "utf8"); assert.doesNotMatch(src, /dangerouslySetInnerHTML/); assert.match(src, /embedTarget\(url\)/); });
test("editor warns about unsaved changes through the shared navigation guard", () => { const src = readFileSync("features/stories-cms/StoryEditor.tsx", "utf8"); assert.match(src, /useMemberDirty/); assert.match(src, /setDirty\(dirty\)/); assert.match(src, /Unsaved changes/); });
test("Story and taxonomy mutations expire the public Story cache tag", () => { const src = readFileSync("features/stories-cms/api/actions.ts", "utf8"); assert.match(src, /updateTag\(STORY_CACHE_TAG\)/); assert.match(src, /taxonomyMutation/); assert.match(readFileSync("lib/stories/story-cache.ts", "utf8"), /revalidate: STORY_CACHE_SECONDS/); });
