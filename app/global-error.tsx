"use client";

import { ErrorFallback } from "@/components/resilience/ErrorFallback";
import type { ErrorPageProps } from "@/components/resilience/recovery";

export default function GlobalError({ error, retry }: ErrorPageProps) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        <title>Service unavailable | USS Running</title>
        <ErrorFallback error={error} retry={retry} />
      </body>
    </html>
  );
}
