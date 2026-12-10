"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  LinkButton,
  Modal,
  PageLoading,
  Skeleton,
} from "@/components/ui";
import type { RegistrationDTO } from "@/lib/registrations/registration-types";
import { readHistory, requestCancellation } from "../api/actions";
import { restrictedAccount, uncertainResult, type HistoryResult } from "../model";
import { RegistrationFeedback } from "./RegistrationFeedback";
import { PassEntry } from "@/features/event-pass/components/PassEntry";
import { RegistrationList } from "./RegistrationList";
export function RegistrationHistory({
  initial,
  adapter = { read: readHistory, cancel: requestCancellation },
}: {
  initial: HistoryResult;
  adapter?: { read: typeof readHistory; cancel: typeof requestCancellation };
}) {
  const [result, setResult] = useState<HistoryResult>(initial),
    [phase, setPhase] = useState<"idle" | "loading" | "cancelling">("idle"),
    [selected, setSelected] = useState<RegistrationDTO | null>(null),
    [notice, setNotice] = useState<string | null>(null),
    [error, setError] = useState<string | null>(null),
    [olderPage, setOlderPage] = useState(false);
  const busy = useRef(false),
    router = useRouter();
  async function load(cursor: string | null = null) {
    if (busy.current) return;
    busy.current = true;
    setSelected(null);
    setPhase("loading");
    setError(null);
    setNotice(null);
    try {
      setResult(await adapter.read(cursor));
      setOlderPage(cursor !== null);
    } catch {
      setResult({ ok: false, code: "NETWORK_ERROR" });
    } finally {
      busy.current = false;
      setPhase("idle");
    }
  }
  async function cancel() {
    if (busy.current || !selected) return;
    busy.current = true;
    setPhase("cancelling");
    setError(null);
    setNotice(null);
    try {
      const response = await adapter.cancel({
        eventId: selected.event.id,
        registrationId: selected.id,
        expectedVersion: selected.version,
      });
      if (response.ok) {
        setSelected(null);
        setResult((previous) =>
          previous.ok
            ? {
                ...previous,
                data: {
                  ...previous.data,
                  items: previous.data.items.map((item) =>
                    item.id === response.data.id ? response.data : item,
                  ),
                },
              }
            : previous,
        );
        setNotice("Registration cancelled.");
        router.refresh();
      } else if (uncertainResult(response.code)) {
        await reconcile();
      } else {
        setError(response.code);
        if (restrictedAccount(response.code)) setResult(response);
      }
    } catch {
      await reconcile();
    } finally {
      busy.current = false;
      setPhase("idle");
    }
  }
  /** The cancellation may have been saved without an answer: show the saved state before offering it again. */
  async function reconcile() {
    setSelected(null);
    setError("RESULT_UNCERTAIN");
    try {
      const fresh = await adapter.read(null);
      if (fresh.ok) {
        setResult(fresh);
        setOlderPage(false);
        router.refresh();
      } else setResult(fresh);
    } catch {
      setResult({ ok: false, code: "NETWORK_ERROR" });
    }
  }
  if (phase === "loading")
    return (
      <PageLoading label="Loading registrations">
        <Skeleton height="16rem" />
      </PageLoading>
    );
  if (!result.ok)
    return <RegistrationFeedback code={result.code} retry={() => load()} />;
  return (
    <section className="uss-registration-history">
      <p>See what you&apos;ve signed up for. Runs you checked in to are under Attendance history.</p>
      {notice && <p role="status">{notice}</p>}
      {error && !selected && (
        <RegistrationFeedback code={error} retry={() => load()} />
      )}
      <RegistrationList
        items={result.data.items}
        actions={(item) => (
          <>
            {item.status === "confirmed" && (
              <PassEntry />
            )}
            {item.status !== "cancelled" && item.status !== "rejected" ? (
              <Button
                variant="text"
                disabled={phase !== "idle"}
                onClick={() => {
                  setError(null);
                  setSelected(item);
                }}
              >
                Request cancellation
              </Button>
            ) : null}
          </>
        )}
      />
      <div className="uss-registration-actions">
        {olderPage && (
          <Button
            variant="secondary"
            disabled={phase !== "idle"}
            onClick={() => load()}
          >
            Latest registrations
          </Button>
        )}
        {result.data.nextCursor && (
          <Button
            disabled={phase !== "idle"}
            onClick={() => load(result.data.nextCursor)}
          >
            Next page
          </Button>
        )}
        <LinkButton href="/runs" variant="text">
          Find a run
        </LinkButton>
      </div>
      <Modal
        open={!!selected}
        onClose={() => {
          if (!busy.current) setSelected(null);
        }}
        title="Cancel this registration?"
        description="USS Running will check whether cancellation is still allowed. Your registration changes only after confirmation."
        actions={
          <>
            <Button
              variant="secondary"
              disabled={phase === "cancelling"}
              onClick={() => setSelected(null)}
            >
              Keep registration
            </Button>
            <Button
              variant="danger"
              disabled={!!error}
              loading={phase === "cancelling"}
              loadingLabel="Requesting…"
              onClick={cancel}
            >
              Request cancellation
            </Button>
          </>
        }
      >
        {error && <RegistrationFeedback code={error} retry={() => load()} />}
      </Modal>
    </section>
  );
}
