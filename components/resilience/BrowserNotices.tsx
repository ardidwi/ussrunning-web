"use client";

import { useEffect, useState } from "react";
import { ReloadButton } from "./ReloadButton";
import { CHUNK_NOTICE, OFFLINE_NOTICE, RESTORED_NOTICE, watchChunkFailures, watchConnectivity } from "./recovery";
import styles from "./BrowserNotices.module.css";

export function BrowserNotices() {
  const [connection, setConnection] = useState<"offline" | "restored" | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    const stopConnectivity = watchConnectivity(window, setConnection);
    const stopChunkFailures = watchChunkFailures(window, () => setUpdateAvailable(true));
    return () => {
      stopConnectivity();
      stopChunkFailures();
    };
  }, []);

  useEffect(() => {
    if (connection !== "restored") return;
    const timer = window.setTimeout(() => setConnection(null), 5000);
    return () => window.clearTimeout(timer);
  }, [connection]);

  const showUpdate = updateAvailable && connection !== "offline";
  const connectionMessage = connection === "offline" ? OFFLINE_NOTICE : connection === "restored" ? RESTORED_NOTICE : "";

  return (
    <div className={styles.notices}>
      <p role="status" className={connectionMessage ? styles.notice : undefined}>{connectionMessage}</p>
      <div className={showUpdate ? styles.notice : undefined}>
        <p role="status">{showUpdate ? CHUNK_NOTICE : ""}</p>
        {showUpdate && <ReloadButton className={styles.reload} />}
      </div>
    </div>
  );
}
