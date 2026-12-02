import "server-only";
import { brandedEmail, type EmailFooter } from "@/lib/email/branded-layout";
import type { EmailContent } from "@/lib/email/types";
import { validateEmailCopy, type EmailCopy } from "./email-copy";
import { NotificationError } from "./notification-errors";
import type { NotificationType, OperationalPayload } from "./notification-types";

const eventCopy = {
  registration_confirmed: {
    headline: "SEE YOU ON THE ROAD.",
    introduction: "You’re on the list. Your registration is confirmed.",
    ctaLabel: "View registration",
  },
  registration_waitlisted: {
    headline: "YOU’RE ON THE WAITLIST.",
    introduction: "We’ll email you if a spot opens. Your place is still pending.",
    ctaLabel: "View registration",
  },
  registration_cancelled: {
    headline: "PLANS CHANGE.",
    introduction: "Your registration has been cancelled. We hope to see you at another run.",
    ctaLabel: "See the next run",
  },
  event_pass_available: {
    headline: "YOUR EVENT PASS IS READY.",
    introduction: "Show your Event Pass at check-in. It is separate from your Member Card.",
    ctaLabel: "Open Event Pass",
  },
} as const;

export function splitPresentation(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  const { presentation, ...payload } = value as Record<string, unknown>;
  if (!presentation || typeof presentation !== "object" || Array.isArray(presentation)) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  const { copy, footer } = presentation as { copy: unknown; footer: EmailFooter };
  return { payload, copy: validateEmailCopy(copy), footer };
}

export function welcomeEmail(payload: Record<string, unknown>, origin: string, copy: EmailCopy, footer: EmailFooter): EmailContent {
  const { displayName, memberId } = payload;
  if (Object.keys(payload).some(key => key !== "displayName" && key !== "memberId") ||
    typeof memberId !== "string" || !/^USS-\d{6,19}$/.test(memberId) ||
    (displayName !== null && (typeof displayName !== "string" || displayName.length > 160))) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  const name = typeof displayName === "string" ? displayName.trim().split(/\s+/)[0]?.slice(0, 60) : "";
  return brandedEmail({
    subject: "Welcome to the crew" + (name ? ", " + name : "") + ".",
    preheader: "Add your photo and contact details to unlock your USS Member Card.",
    category: "MEMBERSHIP",
    headline: copy.headline ?? "YOU’RE IN. LET’S MOVE.",
    introduction: copy.introduction ?? "USS Running started with 18 runners in Jakarta. Today you’re one of us.",
    story: copy.story ?? "We run, cheer, eat and create together. Pace matters sometimes. People matter every time.",
    details: ["Member ID: " + memberId],
    primary: { label: copy.ctaLabel ?? "Complete your USS ID", href: new URL("/dashboard/onboarding", origin).href },
    secondary: { label: "See the next run", href: new URL("/runs", origin).href },
    note: "Add a clear profile photo and your contact details to get your Member Card.",
    footer,
  });
}

export function brandedEventEmail(
  type: Exclude<NotificationType, "member_welcome">,
  payload: OperationalPayload,
  registrationUrl: string,
  passReady: boolean,
  copy: EmailCopy,
  footer: EmailFooter,
): EmailContent {
  const spec = eventCopy[type];
  const runs = new URL("/runs", registrationUrl).href;
  const eventUrl = payload.eventSlug ? new URL("/runs/" + encodeURIComponent(payload.eventSlug), runs).href : null;
  const date = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long", timeStyle: "short", timeZone: payload.timezone,
  }).format(new Date(payload.startsAt)) + " (" + payload.timezone + ")";
  const confirmed = type === "registration_confirmed";
  return brandedEmail({
    subject: confirmed ? "You’re on the list: " + payload.eventName
      : type === "registration_waitlisted" ? "You’re on the USS Running waitlist"
        : type === "registration_cancelled" ? "Your USS Running registration was cancelled" : "Your USS Running Event Pass is ready",
    preheader: date,
    category: passReady || type === "event_pass_available" ? "RUN PASS" : "RUN REGISTRATION",
    headline: copy.headline ?? spec.headline,
    introduction: copy.introduction ?? spec.introduction,
    story: copy.story,
    details: [payload.eventName, date, ...(payload.venue ? [payload.venue] : []), "Status: " + payload.registrationStatus],
    primary: {
      label: copy.ctaLabel ?? (passReady ? "Open Event Pass" : spec.ctaLabel),
      href: type === "registration_cancelled" ? runs : registrationUrl,
    },
    secondary: eventUrl ? { label: confirmed ? "Share this run with a friend" : "Event details", href: eventUrl } : undefined,
    note: passReady ? "Show it at check-in. It is separate from your Member Card." : undefined,
    footer,
  });
}
