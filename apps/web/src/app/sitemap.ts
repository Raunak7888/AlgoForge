/* Public pages only: the home page, the library, every published algorithm, and the legal pages.
 * An unreachable API gives the static entries, never an error. */
import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";
import { fetchAllPublished } from "@/lib/server/api";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const algorithms = await fetchAllPublished();
  return [
    { url: absoluteUrl("/") },
    { url: absoluteUrl("/algos") },
    ...algorithms.map((a) => ({ url: absoluteUrl(`/algos/${encodeURIComponent(a.slug)}`) })),
    { url: absoluteUrl("/terms") },
    { url: absoluteUrl("/privacy") },
  ];
}
