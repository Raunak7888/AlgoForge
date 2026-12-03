/* R10-MANAGED: cache keys for learning paths. Same pattern as algorithms: the namespace version is part of every key. */
export const PATHS_CACHE_NAMESPACE = "paths";

export const pathsCacheKeys = {
  list: (v: number) => `paths:v${v}:list`,
  bySlug: (v: number, slug: string) => `paths:v${v}:slug:${slug}`,
};
