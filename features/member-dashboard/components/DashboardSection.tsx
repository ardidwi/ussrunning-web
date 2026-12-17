import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui";
/** Content slot for independently loaded domains. Unavailable is distinct from a known empty list. */
export function DashboardSection({
  title,
  children,
  her = "uss-her-card-surface",
}: {
  title: string;
  children: ReactNode;
  /** USS HER card hook(s) for this section; Classic ignores them. */
  her?: string;
}) {
  return (
    <section className={`uss-member-panel uss-dashboard-section ${her}`}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function DashboardUnavailable({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return <EmptyState title={title} description={description} />;
}
