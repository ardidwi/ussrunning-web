import type { ReactNode } from "react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { MAIN_CONTENT_ID, SkipToContent } from "./SkipToContent";

export function PublicPage({ children, className = "page-black" }: { children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <SkipToContent />
      <SiteHeader />
      <main id={MAIN_CONTENT_ID} tabIndex={-1}>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
