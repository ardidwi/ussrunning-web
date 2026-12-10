"use client";

import { ErrorFallback } from "@/components/resilience/ErrorFallback";
import type { ErrorPageProps } from "@/components/resilience/recovery";

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  return <ErrorFallback error={error} retry={retry} />;
}
