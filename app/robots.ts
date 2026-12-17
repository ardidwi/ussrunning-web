import type { MetadataRoute } from "next";
import { canonicalUrl } from "@/features/seo/metadata";

/** Keep private routes out of crawling; login/join remain crawlable for noindex. */
const PRIVATE_PATHS = [
  "/admin",
  "/dashboard",
  "/api",
  "/design-system",
] as const;

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...PRIVATE_PATHS] },
    sitemap: canonicalUrl("/sitemap.xml"),
  };
}
