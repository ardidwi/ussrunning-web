import "server-only";
import { createConfiguredStorage } from "@/lib/media/storage/neon-s3-provider";
import { unconfiguredStorage, type StorageProvider } from "@/lib/media/storage/storage-provider";
import type { AvatarDTO } from "./profile-types";
import type { PrivateAvatarRecord } from "./identity-repository";
import { logEvent } from "@/lib/observability/logger";

export const avatarStorage = createConfiguredStorage() ?? unconfiguredStorage;

/**
 * AUDIT P2-5: member identity photo URLs live at most 5 minutes, whatever MEDIA_PRIVATE_URL_TTL_SECONDS allows
 * for CMS private media (60-900s). A provider URL that advertises a longer X-Amz-Expires is not used.
 */
export const AVATAR_URL_MAX_SECONDS = 300;

export async function signedAvatar(
  avatar: PrivateAvatarRecord | null,
  storage: StorageProvider = avatarStorage,
): Promise<AvatarDTO | null> {
  if (!avatar || avatar.provider !== storage.id || !avatar.storageKey.startsWith("member-avatars/")) return null;
  try {
    const value = await storage.deliveryUrl(avatar.storageKey, "private", { maxAgeSeconds: AVATAR_URL_MAX_SECONDS });
    if (!value) return null;
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.hash) return null;
    const expires = url.searchParams.get("X-Amz-Expires");
    if (expires !== null && !(/^\d+$/.test(expires) && Number(expires) <= AVATAR_URL_MAX_SECONDS)) return null;
    return { id: avatar.id, width: avatar.width, height: avatar.height, altText: null, url: url.href };
  } catch (error) {
    // The signed URL itself is never logged; the redaction layer would strip it regardless.
    logEvent("error", "storage.failure", { operation: "sign_member_avatar", provider: storage.id, cause: error });
    return null;
  }
}
