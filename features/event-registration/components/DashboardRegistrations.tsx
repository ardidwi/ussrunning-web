"use client";
import { LinkButton, PageLoading, Skeleton } from "@/components/ui";
import { useRef, useState } from "react";
import type { HistoryResult } from "../model";
import { readHistory } from "../api/actions";
import { RegistrationFeedback } from "./RegistrationFeedback";
import { PassEntry } from "@/features/event-pass/components/PassEntry";
import { RegistrationList } from "./RegistrationList";
export function DashboardRegistrations({
  initial,
  adapter = readHistory,
}: {
  initial: HistoryResult;
  adapter?: () => Promise<HistoryResult>;
}) {
  const [result, setResult] = useState(initial),
    [loading, setLoading] = useState(false),
    busy = useRef(false);
  async function refresh() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      setResult(await adapter());
    } catch {
      setResult({ ok: false, code: "NETWORK_ERROR" });
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }
  return (
    <section className="uss-member-panel">
      <h2>Recent registrations</h2>
      <p>
        Check the status of your recent USS run registrations.
      </p>
      {loading ? (
        <PageLoading label="Loading registrations">
          <Skeleton height="12rem" />
        </PageLoading>
      ) : !result.ok ? (
        <RegistrationFeedback code={result.code} retry={refresh} />
      ) : (
        <RegistrationList
          items={result.data.items.slice(0, 3)}
          actions={(item) =>
            item.status === "confirmed" ? (
              <PassEntry />
            ) : null
          }
        />
      )}
      <div className="uss-registration-actions">
        <LinkButton href="/dashboard/events" variant="text">
          View registration history
        </LinkButton>
      </div>
    </section>
  );
}
