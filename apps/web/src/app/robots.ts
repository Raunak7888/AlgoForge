/* R10-MANAGED: the library, algorithm pages and learning paths are open to crawlers; the app, admin and API are not. */
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/siteUrl";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/api/", "/s/", "/visualizer"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
