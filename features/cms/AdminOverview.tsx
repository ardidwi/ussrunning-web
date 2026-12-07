import { readAdminOverview, type AdminOverview as Overview } from "@/lib/admin-users/admin-overview";
import { configurationStatus } from "@/lib/system-health/env-validators.mjs";
import { permissionView, type PermissionSnapshot } from "@/features/permissions/model";
import { CmsShell } from "./CmsShell";
import { OverviewView } from "./OverviewView";
import { overviewAttention, type ConfigurationBlocker } from "./overview-model";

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
  const attention = overviewAttention(overview, blockers);
  const role = access.hasRole("super_admin") ? "Super Admin" : access.hasRole("admin") ? "Admin" : "Member";
  return (
    <CmsShell module="overview" displayName={snapshot.displayName} attentionBadges={attention.badges}>
      <OverviewView overview={overview} attention={attention} operator={{ name: snapshot.displayName, role }} />
    </CmsShell>
  );
}
