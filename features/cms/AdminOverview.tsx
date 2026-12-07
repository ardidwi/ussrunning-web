import { readAdminOverview, type AdminOverview as Overview } from "@/lib/admin-users/admin-overview";
import { configurationStatus } from "@/lib/system-health/env-validators.mjs";
import { permissionView, type PermissionSnapshot } from "@/features/permissions/model";
import { CmsShell } from "./CmsShell";
import { OverviewView } from "./OverviewView";
import { overviewAttention, type ConfigurationBlocker } from "./overview-model";
import { readOutboxSummary, type OutboxSummary } from "@/lib/email/outbox";

/** The overview still loads its protected metrics once. Health uses the shared, local configuration checks. */
export async function AdminOverview({ snapshot }: { snapshot: PermissionSnapshot }) {
  let overview: Overview | null = null;
  try { overview = await readAdminOverview(); } catch { overview = null; }
  const access = permissionView(snapshot);
  const blockers: ConfigurationBlocker[] = [];
  if (access.can("settings.manage")) {
    if (configurationStatus("passes", process.env).state !== "ok") blockers.push({ title: "Event passes need setup", detail: "Set up signing before you issue Event Passes." });
    if (configurationStatus("scheduler", process.env).state !== "ok") blockers.push({ title: "The notification scheduler needs setup", detail: "Scheduled notifications are unavailable until setup is complete." });
  }
  // Email outbox counts for operators who manage notifications (counts only, no recipients).
  let outbox: OutboxSummary | null = null;
  if (access.can("events.manage")) { try { outbox = await readOutboxSummary(); } catch { outbox = null; } }
  const attention = overviewAttention(overview, blockers, outbox);
  const role = access.hasRole("super_admin") ? "Super Admin" : access.hasRole("admin") ? "Admin" : "Member";
  return (
    <CmsShell module="overview" displayName={snapshot.displayName} attentionBadges={attention.badges}>
      <OverviewView overview={overview} attention={attention} operator={{ name: snapshot.displayName, role }} />
    </CmsShell>
  );
}
