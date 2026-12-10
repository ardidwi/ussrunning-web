/**
 * WhatsApp footer links (Settings → Contact and social links). Shared by the server validator and the
 * Settings form so both apply the same rule. Pure functions: safe in client and server code.
 *
 * - Channel: https://whatsapp.com/channel/<id> or https://www.whatsapp.com/channel/<id>; id is letters and digits.
 * - Contact: https://wa.me/<digits>; full international number with country code, no "+", spaces or dashes.
 * Values are trimmed; an empty value means "hide this link". Anything else returns null (invalid).
 */
const CHANNEL = /^https:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9]{10,64})\/?$/;
const CONTACT = /^https:\/\/wa\.me\/([1-9][0-9]{7,14})$/;

export type WhatsAppLinkKind = "whatsappChannel" | "whatsappContact";
export const WHATSAPP_LINK_KINDS: readonly WhatsAppLinkKind[] = ["whatsappChannel", "whatsappContact"];

/** Returns "" for empty (hide), the normalized link when valid, or null when invalid. */
export function normalizeWhatsAppLink(kind: WhatsAppLinkKind, value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length > 200) return null;
  if (kind === "whatsappChannel") {
    const match = CHANNEL.exec(trimmed);
    return match ? `https://whatsapp.com/channel/${match[1]}` : null;
  }
  const match = CONTACT.exec(trimmed);
  return match ? `https://wa.me/${match[1]}` : null;
}

export const WHATSAPP_LINK_HINTS: Record<WhatsAppLinkKind, string> = {
  whatsappChannel: "Enter a link like https://whatsapp.com/channel/… (letters and digits after /channel/).",
  whatsappContact: "Enter a link like https://wa.me/62812345678: country code and digits only, no +, spaces or dashes.",
};
