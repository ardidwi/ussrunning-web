"use client";
import { useState } from "react";
import type { AvatarDTO } from "@/lib/member/profile-types";
import { initials } from "../utils/presentation";
import { PhotoVerifiedMark } from "./PhotoStatus";
/** Shared identity media; never encodes or generates a barcode. */
export function MemberAvatar({
  avatar,
  displayName,
  verified = false,
}: {
  avatar: AvatarDTO | null;
  displayName: string;
  /** Admin-reviewed photo: adds the corner check badge (the caller shows the "Photo verified" text). */
  verified?: boolean;
}) {
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const shown = Boolean(avatar && failedAvatar !== avatar.url);
  return (
    <div className="uss-card-avatar">
      {avatar && shown ? (
        <img
          ref={(image) => {
            if (image?.complete && image.naturalWidth === 0)
              setFailedAvatar(avatar.url);
          }}
          src={avatar.url}
          alt={avatar.altText || "Member avatar"}
          width="64"
          height="64"
          referrerPolicy="no-referrer"
          onError={() => setFailedAvatar(avatar.url)}
        />
      ) : (
        <span aria-label="Member initials">{initials(displayName)}</span>
      )}
      {verified && shown && <PhotoVerifiedMark />}
    </div>
  );
}
