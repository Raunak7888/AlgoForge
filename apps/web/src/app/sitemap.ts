/* R10-MANAGED: public pages only: the home page, the library, the learning paths, every published algorithm and path, and the legal pages.
 * An unreachable API gives the static entries, never an error. */
import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";
import { fetchAllPublished, fetchPublishedPaths } from "@/lib/server/api";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [algorithms, paths] = await Promise.all([fetchAllPublished(), fetchPublishedPaths()]);
  return [
    { url: absoluteUrl("/") },
    { url: absoluteUrl("/algos") },
    { url: absoluteUrl("/learn") },
    ...algorithms.map((a) => ({ url: absoluteUrl(`/algos/${encodeURIComponent(a.slug)}`) })),
    ...paths.map((p) => ({ url: absoluteUrl(`/learn/${encodeURIComponent(p.slug)}`), lastModified: new Date(p.updatedAt) })),
    { url: absoluteUrl("/terms") },
    { url: absoluteUrl("/privacy") },
  ];
}
