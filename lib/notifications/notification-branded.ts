import "server-only";
import { brandedEmail, type EmailFooter } from "@/lib/email/branded-layout";
import type { EmailContent } from "@/lib/email/types";
import { fillEmailCopy, validateEmailCopy, type EditableEmailTemplate, type EmailCopy } from "./email-copy";
import { SITE_DEFAULTS } from "@/lib/site-content/site-defaults";
import { NotificationError } from "./notification-errors";
import type { EventNotificationType, OperationalPayload } from "./notification-types";

/**
 * Code-owned default copy (pending owner approval, docs/EMAIL-DESIGN-BRIEF.md §5).
 * CMS copy from uss.notification_templates.editable_copy overrides only these hero fields.
 */
export const DEFAULT_EMAIL_COPY = {
  member_welcome: {
    headline: "YOU’RE IN. LET’S MOVE.",
    introduction: "USS Running started with 18 runners in Jakarta. Today you’re one of us.",
    story: "We run, cheer, eat and create together. Pace matters sometimes. People matter every time.",
    ctaLabel: "Complete your USS ID",
  },
  registration_confirmed: {
    headline: "SEE YOU ON THE ROAD.",
    introduction: "You’re on the list for {eventTitle}. Your registration is confirmed.",
    story: "",
    ctaLabel: "View registration",
  },
  registration_waitlisted: {
    headline: "YOU’RE ON THE WAITLIST.",
    introduction: "You’re on the waitlist for {eventTitle}. This is not a confirmed place yet; we’ll email you if a spot opens.",
    story: "",
    ctaLabel: "View registration",
  },
  registration_cancelled: {
    headline: "PLANS CHANGE.",
    introduction: "Your registration for {eventTitle} has been cancelled. We hope to see you at another run.",
    story: "",
    ctaLabel: "See the next run",
  },
} as const satisfies Record<EditableEmailTemplate, Required<EmailCopy>>;

const PASS_COPY = {
  headline: "YOU’RE SET FOR CHECK-IN.",
  introduction: "You’re confirmed for {eventTitle}. Show your USS Member Card at check-in.",
  ctaLabel: "Open Member Card",
} as const;

export function splitPresentation(template: EditableEmailTemplate | null, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  const { presentation, ...payload } = value as Record<string, unknown>;
  if (!presentation || typeof presentation !== "object" || Array.isArray(presentation)) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  const { copy, footer } = presentation as { copy?: unknown; footer?: unknown };
  // Snapshotted copy is re-validated at render: a bad row falls back to code defaults, never to raw text.
  let safeCopy: EmailCopy = {};
  if (template) {
    try { safeCopy = validateEmailCopy(template, copy ?? {}); } catch { safeCopy = {}; }
  }
  // No published footer at enqueue time: use the approved code-default links (also validated at render).
  const snapshotFooter = footer && typeof footer === "object" && !Array.isArray(footer) ? footer as EmailFooter : {};
  const fallback = SITE_DEFAULTS["footer.global"];
  const safeFooter: EmailFooter = Object.keys(snapshotFooter).length ? snapshotFooter
    : { instagram: fallback.instagram, strava: fallback.strava, contactEmail: fallback.contactEmail };
  return { payload, copy: safeCopy, footer: safeFooter };
}

function pick(copy: EmailCopy, defaults: Required<EmailCopy>, field: keyof EmailCopy, values: Record<string, string>) {
  const text = copy[field] ?? defaults[field];
  return text ? fillEmailCopy(text, values) : undefined;
}

export function welcomeEmail(payload: Record<string, unknown>, origin: string, copy: EmailCopy, footer: EmailFooter): EmailContent {
  const { displayName, memberId } = payload;
  if (Object.keys(payload).some(key => key !== "displayName" && key !== "memberId") ||
    typeof memberId !== "string" || !/^USS-\d{6,19}$/.test(memberId) ||
    (displayName !== null && displayName !== undefined && (typeof displayName !== "string" || displayName.length > 160))) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  const name = typeof displayName === "string" ? (displayName.trim().split(/\s+/)[0] ?? "").slice(0, 60) : "";
  const values = { firstName: name || "runner" };
  const defaults = DEFAULT_EMAIL_COPY.member_welcome;
  return brandedEmail({
    origin,
    subject: "Welcome to the crew" + (name ? ", " + name : "") + ".",
    preheader: "Your USS ID is ready. Add your photo to unlock your member card.",
    category: "MEMBERSHIP",
    label: "01 / WELCOME",
    headline: pick(copy, defaults, "headline", values)!,
    introduction: pick(copy, defaults, "introduction", values)!,
    story: pick(copy, defaults, "story", values),
    details: ["MEMBER ID — " + memberId],
    primary: { label: pick(copy, defaults, "ctaLabel", values)!, href: new URL("/dashboard/onboarding", origin).href },
    secondary: { label: "See the next run", href: new URL("/runs", origin).href },
    note: "Add a clear profile photo and your contact details to get your member card.",
    footer,
  });
}

/**
 * 034 (owner-approved 2026-12-11): "Please upload a new photo", once per rejected photo. Code-owned text, not
 * CMS-editable. The asset id in the payload is only for the send-time supersede check and is never rendered.
 */
export function photoRejectedEmail(payload: Record<string, unknown>, origin: string, footer: EmailFooter): EmailContent {
  const { displayName, reason, assetId } = payload;
  if (Object.keys(payload).some(key => !["displayName", "reason", "assetId"].includes(key)) ||
    typeof assetId !== "string" || !/^[0-9a-f-]{36}$/.test(assetId) ||
    (displayName !== null && displayName !== undefined && (typeof displayName !== "string" || displayName.length > 160)) ||
    (reason !== null && reason !== undefined && (typeof reason !== "string" || reason.length > 280))) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  const name = typeof displayName === "string" ? (displayName.trim().split(/\s+/)[0] ?? "").slice(0, 60) : "";
  const why = typeof reason === "string" ? reason.trim().replace(/[\s.!?]+$/, "") : "";
  return brandedEmail({
    origin,
    subject: "Please upload a new photo",
    preheader: "Please upload a clear, recent photo of your face.",
    category: "MEMBERSHIP",
    label: "01 / PHOTO",
    headline: "PLEASE UPLOAD A NEW PHOTO.",
    introduction: "Hi " + (name || "runner") + ", we couldn’t use your USS Running profile photo" + (why ? ": " + why : "") + ".",
    story: "Please upload a clear, recent photo of your face in My USS → Profile. Until then your Member Card and new run registrations are paused.",
    primary: { label: "Upload a new photo", href: new URL("/dashboard/onboarding", origin).href },
    footer,
  });
}

export function brandedEventEmail(
  type: EventNotificationType,
  payload: OperationalPayload,
  registrationUrl: string,
  passReady: boolean,
  copy: EmailCopy,
  footer: EmailFooter,
): EmailContent {
  const origin = new URL(registrationUrl).origin;
  const runs = new URL("/runs", origin).href;
  const memberCard = new URL("/dashboard/member-card", origin).href;
  const checkIn = passReady || type === "event_pass_available";
  const eventUrl = payload.eventSlug ? new URL("/runs/" + encodeURIComponent(payload.eventSlug), origin).href : null;
  const date = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long", timeStyle: "short", timeZone: payload.timezone,
  }).format(new Date(payload.startsAt)) + " (" + payload.timezone + ")";
  const values = { eventTitle: payload.eventName };
  const defaults = type === "event_pass_available" ? { ...PASS_COPY, story: "" } : DEFAULT_EMAIL_COPY[type];
  const confirmed = type === "registration_confirmed";
  const statusLabel = { confirmed: "Confirmed", waitlisted: "Waitlisted", cancelled: "Cancelled" }[payload.registrationStatus] ?? payload.registrationStatus;
  return brandedEmail({
    origin,
    subject: confirmed ? "You’re on the list: " + payload.eventName
      : type === "registration_waitlisted" ? "You’re on the waitlist: " + payload.eventName
        : type === "registration_cancelled" ? "Registration cancelled: " + payload.eventName
          : "Ready for check-in: " + payload.eventName,
    preheader: date + (payload.venue ? " · " + payload.venue : "") + (passReady ? ". Show your Member Card at check-in." : ""),
    category: checkIn ? "RUN CHECK-IN" : "RUN REGISTRATION",
    label: confirmed ? "02 / CONFIRMED" : type === "registration_waitlisted" ? "02 / WAITLIST" : type === "registration_cancelled" ? "02 / CANCELLED" : "02 / CHECK-IN",
    headline: pick(copy, defaults, "headline", values)!,
    introduction: pick(copy, defaults, "introduction", values)!,
    story: pick(copy, defaults, "story", values),
    details: [
      payload.eventName,
      date,
      ...(payload.venue ? ["Meeting point: " + payload.venue] : []),
      ...(payload.instructions ? [payload.instructions] : []),
      "Status: " + statusLabel,
    ],
    primary: {
      // Check-in uses the member's USS Member Card; CMS copy cannot relabel this code-owned call to action.
      label: passReady ? "Open Member Card" : pick(copy, defaults, "ctaLabel", values)!,
      href: type === "registration_cancelled" ? runs : checkIn ? memberCard : registrationUrl,
    },
    secondary: eventUrl ? { label: confirmed ? "Bring a friend: share this run" : "Event details", href: eventUrl } : undefined,
    note: passReady ? "Show your USS Member Card at check-in." : undefined,
    footer,
  });
}
