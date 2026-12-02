/* R8-MANAGED: context usage helpers shared by the meter and the drawer. */
export const CONTEXT_WARNING_PERCENT = 80;

/** Whole percent used (rounded down, so 79.9% never shows as 80%). Null when the data is missing or invalid. */
export function contextPercent(used?: number | null, limit?: number | null): number | null {
  if (typeof used !== "number" || typeof limit !== "number") return null;
  if (!Number.isFinite(used) || !Number.isFinite(limit) || used < 0 || limit <= 0) return null;
  return Math.min(100, Math.floor((used / limit) * 100));
}

export function formatTokenCount(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
}
