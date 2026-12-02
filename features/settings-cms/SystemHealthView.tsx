import { Badge, LinkButton } from "@/components/ui";
import { HEALTH_STATE_LABELS, type HealthState, type SystemHealthReport } from "@/lib/system-health/types";

const TONE: Record<HealthState, "success" | "error" | "warning" | "info"> = {
  ok: "success", failing: "error", not_configured: "warning", unknown: "info",
};
const EVIDENCE: Record<string, string> = {
  configuration: "Configuration presence and format",
  runtime: "Live read-only check",
  records: "Database records",
  none: "No evidence yet",
};
const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

/** Presentational, read-only. Data comes from lib/system-health (Super Admin only). */
export function SystemHealthView({ report, code }: { report: SystemHealthReport | null; code?: string }) {
  if (!report) {
    return (
      <div role="alert" className="uss-settings-state">
        <h2>{code === "SYSTEM_HEALTH_FORBIDDEN" ? "System Health is restricted." : "System Health is unavailable."}</h2>
        <p>{code === "SYSTEM_HEALTH_FORBIDDEN" ? "This view requires the Super Admin role." : "The checks could not run. Refresh to try again."}</p>
        <LinkButton href="/admin?module=settings&view=health" variant="secondary">Refresh</LinkButton>
      </div>
    );
  }
  const counts = report.results.reduce<Record<HealthState, number>>((acc, item) => ({ ...acc, [item.state]: acc[item.state] + 1 }), { ok: 0, failing: 0, not_configured: 0, unknown: 0 });
  return (
    <section className="uss-settings-section" aria-labelledby="health-title">
      <h2 id="health-title">System Health</h2>
      <p className="uss-settings-meta">
        Read-only. Checked {when.format(new Date(report.checkedAt))} WIB. Nothing is sent, written or uploaded by these checks,
        and configuration values are never shown. &ldquo;Not yet tested&rdquo; means the available evidence cannot verify that check.
      </p>
      <p className="uss-health-summary" aria-label="Summary">
        {(Object.keys(counts) as HealthState[]).map(state => <Badge key={state} tone={TONE[state]}>{counts[state]} {HEALTH_STATE_LABELS[state]}</Badge>)}
      </p>
      <ul className="uss-health-list">
        {report.results.map(item => (
          <li key={item.id} className={`uss-health-item is-${item.state}`}>
            <div className="uss-health-head">
              <h3>{item.label}</h3>
              <Badge tone={TONE[item.state]}>{HEALTH_STATE_LABELS[item.state]}</Badge>
            </div>
            <p>{item.summary}</p>
            {item.details?.length ? (
              <ul className="uss-health-details" aria-label={`${item.label} details`}>
                {item.details.map(detail => <li key={detail}><code>{detail}</code></li>)}
              </ul>
            ) : null}
            <p className="uss-settings-meta">
              Evidence: {EVIDENCE[item.evidence] ?? item.evidence}
              {item.lastEvidenceAt ? <> · latest {when.format(new Date(item.lastEvidenceAt))} WIB</> : null}
            </p>
          </li>
        ))}
      </ul>
      <LinkButton href="/admin?module=settings&view=health" variant="secondary">Run checks again</LinkButton>
    </section>
  );
}
