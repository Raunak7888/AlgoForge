/* R10-MANAGED */
import type { PathDetail, PathSummary } from "@algoforge/contracts";
import { pathsRepository } from "../../repositories/paths.repository";
import { serializePathDetail, serializePathSummary } from "../../serializers/paths";
import { AppError } from "../../utils/app-error";
import { getCacheVersion } from "../lib/cache-version";
import { layeredCache } from "../lib/layered-cache";
import { PATHS_CACHE_NAMESPACE, pathsCacheKeys } from "./cache-keys";

class PathsService {
  /** Published paths that still have at least one published algorithm. */
  async list(): Promise<PathSummary[]> {
    const version = await getCacheVersion(PATHS_CACHE_NAMESPACE);
    const key = pathsCacheKeys.list(version);
    const cached = await layeredCache.get<PathSummary[]>(key);
    if (cached) return cached;
    const rows = await pathsRepository.findPublished();
    const data = rows.map(serializePathSummary).filter((p) => p.algorithmCount > 0);
    await layeredCache.set(key, data);
    return data;
  }

  async getBySlug(slug: string): Promise<PathDetail> {
    const version = await getCacheVersion(PATHS_CACHE_NAMESPACE);
    const key = pathsCacheKeys.bySlug(version, slug);
    const cached = await layeredCache.get<PathDetail>(key);
    if (cached) return cached;
    const row = await pathsRepository.findPublishedBySlug(slug);
    if (!row) throw AppError.notFound("Learning path not found.");
    const data = serializePathDetail(row);
    await layeredCache.set(key, data);
    return data;
  }
}

export const pathsService = new PathsService();
