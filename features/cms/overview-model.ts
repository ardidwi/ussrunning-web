import type { AdminOverview, OverviewMetric } from "@/lib/admin-users/admin-overview";
import type { OutboxSummary } from "@/lib/email/outbox";
import { cmsModuleHref } from "./navigation";

const HEALTH_LINK = cmsModuleHref("settings", { view: "health" });
export const CREATE_EVENT_LINK = cmsModuleHref("events", { view: "create" });

export type AttentionModule = "members" | "moderation" | "notifications" | "data-rights" | "settings";
export type ConfigurationBlocker = { title: string; detail: string };
export type AttentionBadges = Partial<Record<AttentionModule, number>>;
export type AttentionItem = {
  module: AttentionModule;
  count: number;
  title: string;
  detail: string;
  href: string;
  action: string;
};

export function overviewAttention(overview: AdminOverview | null, blockers: readonly ConfigurationBlocker[] = [], outbox: OutboxSummary | null = null) {
  const counts = overview?.membersByStatus;
  const pending: OverviewMetric<number> | undefined = counts?.state === "ok"
    ? { state: "ok", value: counts.value.pending_verification }
    : counts;
  const queues = [
    { module: "members", metric: pending, title: "Pending email verification", detail: "Members still need to verify their email.", clear: "pending email verifications", href: cmsModuleHref("members", { status: "pending_verification" }), action: "View members" },
    { module: "moderation", metric: overview?.avatarQueue, title: "Photos waiting", detail: "Member photos are ready for review.", clear: "photos waiting", href: cmsModuleHref("moderation"), action: "Review photos" },
    { module: "notifications", metric: overview?.failedNotifications, title: "Failed emails", detail: "Check the failed notifications queue.", clear: "failed emails", href: cmsModuleHref("notifications", { status: "failed" }), action: "View failed emails" },
    { module: "data-rights", metric: overview?.openDataRequests, title: "Open deletion requests", detail: "Members are waiting for a decision or follow-up.", clear: "deletion requests", href: cmsModuleHref("data-rights"), action: "Open requests" },
  ] as const;
  const items: AttentionItem[] = [];
  const clear: string[] = [];
  const badges: AttentionBadges = {};
  let unavailable = overview === null;

  for (const { metric, clear: label, ...queue } of queues) {
    if (metric?.state === "unavailable") unavailable = true;
    if (metric?.state !== "ok") continue;
    if (metric.value > 0) {
      items.push({ ...queue, count: metric.value });
      badges[queue.module] = metric.value;
    } else {
      clear.push(label);
    }
  }
  // Member promise: an activation email within 24 hours. Alert at 20 hours so there is time to act.
  if (outbox && outbox.verificationOverdue > 0) {
    items.push({ module: "notifications", count: outbox.verificationOverdue, title: "Activation emails waiting over 20 hours",
      detail: "Members were promised their activation email within 24 hours. Check today's email allowance.",
      href: cmsModuleHref("notifications"), action: "View emails" });
    badges.notifications = (badges.notifications ?? 0) + outbox.verificationOverdue;
  }
  for (const blocker of blockers) {
    items.push({ ...blocker, module: "settings", count: 1, href: HEALTH_LINK, action: "System Health" });
  }
  if (blockers.length > 0) badges.settings = blockers.length;
  return { items, clear, badges, unavailable, outbox };
}

/** Club operations use Jakarta time, including when the application host runs in UTC. */
export function controlRoomGreeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", hour: "numeric", hourCycle: "h23",
  }).format(now));
  if (hour < 12) return "Good morning.";
  if (hour < 18) return "Good afternoon.";
  return "Good evening.";
}
