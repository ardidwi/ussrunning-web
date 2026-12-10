import type { MetadataRoute } from "next";
import { canonicalUrl } from "@/features/seo/metadata";

/** Member, admin, auth and API surfaces are private and never indexed. */
const PRIVATE_PATHS = [
  "/admin",
  "/dashboard",
  "/api",
  "/login",
  "/design-system",
] as const;

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...PRIVATE_PATHS] },
    sitemap: canonicalUrl("/sitemap.xml"),
  };
}
