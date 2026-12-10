import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";
const model = loader()("features/gallery-cms/model.ts");

test("gallery status labels keep the filtering values and display in sentence case", () => {
  assert.deepEqual(model.GALLERY_STATUSES.map((status) => model.GALLERY_STATUS_LABELS[status]), ["Draft", "Published", "Archived"]);
  assert.match(model.galleryHref({ status: "published" }), /[?&]status=published/);
});
const id = "11111111-1111-4111-8111-111111111111";
const gallery = { id, slug: "server-owned-gallery", title: "City run", description: null, visibility: "public", eventId: null, coverMediaId: null, status: "draft", version: 2, cover: null, createdAt: "2026-10-13T00:00:00Z", updatedAt: "2026-10-13T00:00:00Z", publishedAt: null };
test("new Gallery starts as a private draft", () => { assert.equal(model.galleryDraft(null).visibility, "private"); assert.equal(model.galleryDraft(null).title, ""); });
test("Gallery edit draft retains the backend-owned slug outside its content payload", () => { const d = model.galleryDraft(gallery); d.title = "Another city"; assert.equal(Object.hasOwn(model.galleryContent(d), "slug"), false); assert.equal(gallery.slug, "server-owned-gallery"); });
test("Gallery copy is trimmed but no markup is interpreted", () => { const d = { ...model.galleryDraft(gallery), title: "  City run  ", description: "  The crew  " }; assert.equal(model.galleryContent(d).title, "City run"); assert.equal(model.galleryContent(d).description, "The crew"); assert.ok(model.validateGallery({ ...d, description: "<script>" }).description); });
test("Gallery title is required and follows BE-13 length", () => { assert.ok(model.validateGallery(model.galleryDraft(null)).title); assert.ok(model.validateGallery({ ...model.galleryDraft(null), title: "a".repeat(241) }).title); });
test("Gallery description follows BE-13 length", () => assert.ok(model.validateGallery({ ...model.galleryDraft(gallery), description: "a".repeat(4001) }).description));
test("caption and alt override follow BE-13 plain-text limits", () => { assert.ok(model.validateItemText("a".repeat(2001), "").caption); assert.ok(model.validateItemText("", "a".repeat(1001)).alt); assert.ok(model.validateItemText("<b>", "").caption); });
test("exact-set reorder accepts only complete unique active IDs", () => { const active = ["one", "two", "three"]; assert.ok(model.exactOrder(active, null, ["three", "one", "two"])); assert.equal(model.exactOrder(active, "cursor", ["three", "one", "two"]), false); assert.equal(model.exactOrder(active, null, ["one", "two"]), false); assert.equal(model.exactOrder(active, null, ["one", "two", "two"]), false); assert.equal(model.exactOrder(active, null, ["one", "two", "foreign"]), false); });
test("Gallery route stays in the existing protected CMS shell", () => assert.equal(model.galleryHref({ view: "edit", id }), `/admin?module=gallery&view=edit&id=${id}`));
for (const code of ["GALLERY_NOT_FOUND", "GALLERY_FORBIDDEN", "GALLERY_CONFLICT", "GALLERY_ORDER_CONFLICT", "GALLERY_SLUG_TAKEN", "GALLERY_INVALID_STATE", "GALLERY_MEDIA_INVALID", "GALLERY_ITEM_NOT_FOUND", "GALLERY_NOT_PUBLISHABLE", "GALLERY_UNAVAILABLE"]) test(`stable Gallery feedback: ${code}`, () => assert.match(model.galleryMessage(code), /[A-Za-z]/));
test("conflict feedback calls for reload rather than blind retry", () => assert.match(model.galleryMessage("GALLERY_ORDER_CONFLICT"), /Reload/));
test("time display explicitly names Jakarta", () => assert.match(model.galleryTime("2026-10-13T11:30:00Z"), /18:30 WIB/));
test("CMS Gallery navigation uses BE-13 content permission", () => assert.match(readFileSync("features/cms/navigation.ts", "utf8"), /id: "gallery", label: "Gallery", permissions: \["cms\.content\.manage"\]/));
test("Gallery mutations pass backend expectedVersion and full order", () => { const src = readFileSync("features/gallery-cms/GalleryEditor.tsx", "utf8"); assert.match(src, /expectedVersion: gallery\.version/); assert.match(src, /itemIds: items\.map\(\(item\) => item\.id\)/); });
test("Gallery client never generates identity or uses client role authority", () => { const src = readFileSync("features/gallery-cms/GalleryEditor.tsx", "utf8") + readFileSync("features/gallery-cms/model.ts", "utf8"); assert.doesNotMatch(src, /randomUUID|localStorage\.role|authId|storageKey/); });
test("media selection reuses BE-11 bounded read-only picker", () => { const src = readFileSync("features/gallery-cms/GalleryEditor.tsx", "utf8"); assert.match(src, /MediaAssetPicker/); const picker = readFileSync("features/media/api/actions.ts", "utf8"); assert.match(picker, /limit: 20, status: "active"/); assert.doesNotMatch(picker, /uploadMedia|createAsset/); });
