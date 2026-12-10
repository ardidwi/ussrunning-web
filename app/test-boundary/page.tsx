import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

// TEST-ONLY. Exists only when USS_TEST_BOUNDARIES=1 (set by playwright.config.ts for the local e2e server).
// Everywhere else, production included, this route is a plain 404. It lets e2e prove that the error boundary
// catches a real render failure while redirect() and notFound() keep their normal Next.js behaviour.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function BoundaryCheck({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  if (process.env.USS_TEST_BOUNDARIES !== "1") notFound();
  const { mode } = await searchParams;
  if (mode === "throw") throw new Error("Deliberate test-only render failure");
  if (mode === "redirect") redirect("/login");
  if (mode === "notfound") notFound();
  return <main id="main-content"><h1>Boundary check</h1></main>;
}
