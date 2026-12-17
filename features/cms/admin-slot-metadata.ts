import type { CmsModule } from "./navigation";

export const ADMIN_SLOT_IDS = ["media", "participants", "notifications", "data-rights", "settings", "races"] as const satisfies readonly CmsModule[];
export type AdminSlotId = (typeof ADMIN_SLOT_IDS)[number];

export function isAdminSlot(module: CmsModule): module is AdminSlotId {
  return (ADMIN_SLOT_IDS as readonly string[]).includes(module);
}

export const ADMIN_SLOT_COPY: Record<AdminSlotId, { title: string; description: string }> = {
  media: {
    title: "Media library",
    description: "Uploads, alt text and usage for CMS images.",
  },
  participants: {
    title: "Event participants",
    description: "Registrations per event, status filters, cancellations and exports.",
  },
  notifications: {
    title: "Notification queue",
    description: "Queued, sent and failed member emails, with resend and cancel.",
  },
  "data-rights": {
    title: "Data requests",
    description: "Member data exports and account deletion requests.",
  },
  settings: {
    title: "System settings",
    description: "Email copy, contact and social links. Super Admin only.",
  },
  races: {
    title: "Race Hub",
    description: "Which races members are running, the race catalog review queue and CSV import.",
  },
};
