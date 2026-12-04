/* R10-MANAGED: the public origin of the site, for canonical URLs, the sitemap and structured data.
 * Set NEXT_PUBLIC_SITE_URL (or SITE_URL) where `next build` runs. */
export const SITE_URL: string = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.SITE_URL ?? "http://localhost:3000").trim().replace(/\/+$/, "");
