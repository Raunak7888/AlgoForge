/* R10-MANAGED: server-side reads of the public API for server components, metadata, the sitemap and static params.
 * Anonymous (no cookies), cached for five minutes, and never throws: callers decide what a failure means.
 * Only used on the server: API_URL is not a public variable. */
import {
  AlgorithmDetailResponseSchema,
  AlgorithmListResponseSchema,
  CategoryListResponseSchema,
  PathDetailSchema,
  PathListResponseSchema,
  type AlgorithmDetailResponse,
  type AlgorithmListResponse,
  type AlgorithmSummary,
  type CategoryListResponse,
  type PathDetail,
  type PathListResponse,
  type PathSummary,
} from "@algoforge/contracts";
import type { z } from "zod";

export const REVALIDATE_SECONDS = 300;
const SLUG_RE = /^[a-z0-9-]{1,100}$/;
export const isSlug = (value: unknown): value is string => typeof value === "string" && SLUG_RE.test(value);

export function apiUrl(): string {
  return (process.env.API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
}

export type Fetched<T> = { kind: "ok"; data: T } | { kind: "notfound" } | { kind: "error"; message: string };

async function getJson<S extends z.ZodType>(path: string, schema: S): Promise<Fetched<z.output<S>>> {
  try {
    const res = await fetch(`${apiUrl()}${path}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 404) return { kind: "notfound" };
    if (!res.ok) return { kind: "error", message: `The API answered ${res.status}.` };
    const parsed = schema.safeParse(await res.json());
    return parsed.success ? { kind: "ok", data: parsed.data } : { kind: "error", message: "The API response did not match the contract." };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : "The API could not be reached." };
  }
}

export function fetchAlgorithmPage(params: { limit: number; cursor?: string }): Promise<Fetched<AlgorithmListResponse>> {
  const q = new URLSearchParams({ limit: String(params.limit) });
  if (params.cursor) q.set("cursor", params.cursor);
  return getJson(`/api/algorithms?${q.toString()}`, AlgorithmListResponseSchema);
}

export function fetchCategories(): Promise<Fetched<CategoryListResponse>> {
  return getJson("/api/categories", CategoryListResponseSchema);
}

export async function fetchAlgorithm(slug: string): Promise<Fetched<AlgorithmDetailResponse>> {
  if (!isSlug(slug)) return { kind: "notfound" };
  return getJson(`/api/algorithms/slug/${encodeURIComponent(slug)}`, AlgorithmDetailResponseSchema);
}

/** Every published algorithm (all pages). Empty when the API cannot be reached. */
export async function fetchAllPublished(): Promise<AlgorithmSummary[]> {
  const out: AlgorithmSummary[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const r = await fetchAlgorithmPage({ limit: 50, ...(cursor ? { cursor } : {}) });
    if (r.kind !== "ok") break;
    out.push(...r.data.data);
    if (!r.data.meta.hasMore || !r.data.meta.nextCursor) break;
    cursor = r.data.meta.nextCursor;
  }
  return out;
}

export function fetchPaths(): Promise<Fetched<PathListResponse>> {
  return getJson("/api/paths", PathListResponseSchema);
}

export async function fetchPublishedPaths(): Promise<PathSummary[]> {
  const r = await fetchPaths();
  return r.kind === "ok" ? r.data.data : [];
}

export async function fetchPath(slug: string): Promise<Fetched<PathDetail>> {
  if (!isSlug(slug)) return { kind: "notfound" };
  return getJson(`/api/paths/${encodeURIComponent(slug)}`, PathDetailSchema);
}
