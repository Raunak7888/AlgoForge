#!/usr/bin/env bash
# phase10.sh — R10: Library UX. Implements T1–T9 and T11 (T10 progress is deferred P2 scope).
# Run from the repo root in Git Bash:  bash phase10.sh
# Safe to re-run. Backs up every existing file it changes to .r10-backups/<timestamp>/. Never commits, never pushes, never touches .env files.
set -Eeuo pipefail
trap 'echo "phase10.sh stopped at line $LINENO" >&2' ERR

# ───────────────────────── 0. Preconditions, logging, backups ─────────────────────────
if ! { [[ -f pnpm-workspace.yaml ]] && [[ -d apps/api ]] && [[ -d apps/web ]] && [[ -d packages/contracts ]] && [[ -d packages/db ]]; }; then
  echo "ERROR: run this from the AlgoForge repo root." >&2; exit 1
fi
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR=".r10-backups/$STAMP"
LOG="phase10.log"
exec > >(tee -a "$LOG") 2>&1
echo "=== phase10.sh started $STAMP ==="
echo "Branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo n/a)"
echo "Working tree before:"; git status --short 2>/dev/null || true

need() { [[ -e "$1" ]] || { echo "ERROR: expected file is missing: $1 (the repository differs from the reviewed dump)" >&2; exit 1; }; }
for f in \
  apps/web/src/app/algos/page.tsx "apps/web/src/app/algos/[slug]/page.tsx" apps/web/src/app/layout.tsx \
  apps/web/src/components/site/PageShell.tsx apps/web/src/components/DashBoard/Analysis.tsx apps/web/src/components/DashBoard/Markdown.tsx \
  apps/web/src/components/visualizers/ui/InputPanel.tsx apps/web/src/components/visualizers/ui/PlayerChrome.tsx \
  apps/web/src/components/visualizers/ui/useTransportHotkeys.ts apps/web/src/lib/forge/store.ts apps/web/src/lib/forge/sandbox.ts \
  apps/web/src/lib/query/queryClient.ts apps/web/src/lib/query/keys.ts apps/web/src/lib/assistant/algorithmContext.ts \
  apps/api/src/app.ts apps/api/src/config/env.ts apps/api/src/routes/search.ts apps/api/src/middleware/rate-limit.ts \
  apps/api/src/services/algorithm/mutation.service.ts apps/api/src/serializers/algorithm.ts \
  packages/contracts/src/routes.ts packages/contracts/src/registry.ts packages/contracts/src/index.ts \
  packages/db/prisma/schema.prisma packages/db/prisma/seed.ts packages/db/prisma/catalog/index.ts; do need "$f"; done

backup() { local f="$1"; [[ -f "$f" ]] || return 0; mkdir -p "$BACKUP_DIR/$(dirname "$f")"; [[ -e "$BACKUP_DIR/$f" ]] || cp "$f" "$BACKUP_DIR/$f"; }
write() { local p="$1"; backup "$p"; mkdir -p "$(dirname "$p")"; cat > "$p"; echo "wrote $p"; }

# ───────────────────────── 1. Patch helper + patches to existing files ─────────────────────────
mkdir -p .r10-tmp
cat > .r10-tmp/patch-lib.mjs <<'R10EOF'
import fs from "node:fs";
const MARK = "R10-MANAGED";
export function patch(file, edits, note) {
  let src = fs.readFileSync(file, "utf8");
  if (src.includes(MARK)) { console.log(`skip (already patched): ${file}`); return; }
  for (const e of edits) {
    const isRe = e.find instanceof RegExp;
    const re = isRe ? new RegExp(e.find.source, e.find.flags.includes("g") ? e.find.flags : e.find.flags + "g") : null;
    const found = isRe ? (src.match(re) || []).length : src.split(e.find).length - 1;
    const expected = e.count ?? 1;
    if (found !== expected) throw new Error(`${file}: expected ${expected} match(es) of ${String(e.find)}, found ${found}`);
    if (isRe) src = src.replace(re, typeof e.replace === "function" ? e.replace : () => e.replace);
    else src = src.split(e.find).join(e.replace);
  }
  src += `\n// ${MARK}: ${note}\n`;
  fs.writeFileSync(file, src);
  console.log(`patched: ${file}`);
}
R10EOF

cat > .r10-tmp/apply-patches.mjs <<'R10EOF'
import { patch } from "./patch-lib.mjs";

// T4/T5: the input panel can run against a library player's own Forge store and runner (defaults keep the dashboard behaviour).
patch("apps/web/src/components/visualizers/ui/InputPanel.tsx", [
  { find: 'import { useForge, type ForgeInputValues } from "@/lib/forge/store";', replace: 'import { useForge, type ForgeInputValues, type ForgeStore } from "@/lib/forge/store";' },
  {
    find: "export function InputPanel({ store = visualizer }: { store?: StoreApi<VisualizerStore> }) {",
    replace:
      "export function InputPanel({ store = visualizer, forge, onRun, onSchedule, repair = true }: { store?: StoreApi<VisualizerStore>; forge?: ForgeStore; onRun?: () => unknown; onSchedule?: () => void; repair?: boolean }) {\n" +
      "  const useForgeState: ForgeStore = forge ?? useForge;\n" +
      "  const schedule = () => (onSchedule ? onSchedule() : scheduleForgeRun(store));\n" +
      "  const execute = () => (onRun ? onRun() : executeForge(store));",
  },
  { find: "useForge((s) =>", replace: "useForgeState((s) =>", count: 7 },
  { find: "useForge.getState()", replace: "useForgeState.getState()", count: 3 },
  { find: "scheduleForgeRun(store);", replace: "schedule();", count: 2 },
  { find: "void executeForge(store);", replace: "void execute();" },
  {
    find: /<button type="button" className=\{btn\} onClick=\{\(\) => void fix\(\)\} disabled=\{busy\}>\s*Fix with AI\s*<\/button>/,
    replace: '{repair && (<button type="button" className={btn} onClick={() => void fix()} disabled={busy}>Fix with AI</button>)}',
  },
], "InputPanel accepts a private forge store and runner (library players).");

// T8/T4: window-level shortcuts must be switchable, or two players on one page would drive each other.
patch("apps/web/src/components/visualizers/ui/useTransportHotkeys.ts", [
  { find: "ui: UiHandlers): void {", replace: "ui: UiHandlers, enabled = true): void {" },
  { find: /(useEffect\(\(\) => \{\s*)(const run = \(cmd: Command\) => \{)/, replace: (_m, a, b) => `${a}if (!enabled) return;\n        ${b}` },
  { find: "}, [store]);", replace: "}, [store, enabled]);" },
], "hotkeys can be disabled.");
patch("apps/web/src/components/visualizers/ui/PlayerChrome.tsx", [
  {
    find: 'export function PlayerChrome({ store = visualizer, showVisualize = true, fidelity = "live" }: { store?: StoreApi<VisualizerStore>; showVisualize?: boolean; fidelity?: Fidelity }) {',
    replace: 'export function PlayerChrome({ store = visualizer, showVisualize = true, fidelity = "live", hotkeys = true }: { store?: StoreApi<VisualizerStore>; showVisualize?: boolean; fidelity?: Fidelity; hotkeys?: boolean }) {',
  },
  { find: "useTransportHotkeys(store, { messages: toggleDetails, help: toggleHelp });", replace: "useTransportHotkeys(store, { messages: toggleDetails, help: toggleHelp }, hotkeys);" },
], "PlayerChrome hotkeys prop.");

patch("apps/web/src/components/site/PageShell.tsx", [
  { find: '<Link href="/algos" className="hover:text-foreground">Algorithms</Link>', replace: '<Link href="/algos" className="hover:text-foreground">Algorithms</Link>\n                        <Link href="/learn" className="hover:text-foreground">Learn</Link>' },
], "Learn link in the header.");

patch("apps/web/src/app/layout.tsx", [
  { find: 'import { AuthProvider } from "@/lib/auth/AuthProvider";', replace: 'import { AuthProvider } from "@/lib/auth/AuthProvider";\nimport { SITE_URL } from "@/lib/siteUrl";' },
  { find: "export const metadata: Metadata = {", replace: "export const metadata: Metadata = {\n    metadataBase: new URL(SITE_URL)," },
], "metadataBase for canonical URLs.");

// T11: search gets its own bucket.
patch("apps/api/src/config/env.ts", [
  {
    find: 'catalogRateLimitPerMinute: parseInteger("CATALOG_RATE_LIMIT_PER_MINUTE", 120),',
    replace: 'catalogRateLimitPerMinute: parseInteger("CATALOG_RATE_LIMIT_PER_MINUTE", 120),\n    /** R10: search has its own bucket, so typing in the search box cannot use up the catalog allowance. */\n    searchRateLimitPerMinute: parseInteger("SEARCH_RATE_LIMIT_PER_MINUTE", 60),',
  },
], "search rate limit.");

// T9: mount the paths router; invalidate paths when algorithms change.
patch("apps/api/src/app.ts", [
  { find: 'import searchRouter from "./routes/search";', replace: 'import searchRouter from "./routes/search";\nimport pathsRouter from "./routes/paths";' },
  { find: 'app.use("/api/categories", categoryRouter);', replace: 'app.use("/api/categories", categoryRouter);\napp.use("/api/paths", generalRateLimiter({ scope: "paths", limitPerMinute: env.redis.catalogRateLimitPerMinute }), pathsRouter);' },
], "paths router.");
patch("apps/api/src/services/algorithm/mutation.service.ts", [
  { find: 'import { ALGO_CACHE_NAMESPACE } from "./cache-keys";', replace: 'import { ALGO_CACHE_NAMESPACE } from "./cache-keys";\nimport { PATHS_CACHE_NAMESPACE } from "../paths/cache-keys";' },
  { find: "await bumpCacheVersion(ALGO_CACHE_NAMESPACE);", replace: "await bumpCacheVersion(ALGO_CACHE_NAMESPACE);\n  await bumpCacheVersion(PATHS_CACHE_NAMESPACE); // learning paths only list published algorithms" },
], "paths cache invalidation.");

patch("packages/contracts/src/index.ts", [{ find: 'export * from "./search";', replace: 'export * from "./search";\nexport * from "./paths";' }], "paths contract export.");
patch("packages/contracts/src/registry.ts", [
  { find: 'import { ForgeInputFieldSchema, ForgeInputSpecSchema, GenerateForgeRequestSchema, GenerateForgeResponseSchema } from "./forge";', replace: 'import { ForgeInputFieldSchema, ForgeInputSpecSchema, GenerateForgeRequestSchema, GenerateForgeResponseSchema } from "./forge";\nimport { PathDetailSchema, PathListResponseSchema, PathSummarySchema } from "./paths";' },
  { find: "  ReadyResponse: ReadyResponseSchema,", replace: "  ReadyResponse: ReadyResponseSchema,\n  PathSummary: PathSummarySchema,\n  PathDetail: PathDetailSchema,\n  PathListResponse: PathListResponseSchema," },
], "paths schemas registered.");
patch("packages/contracts/src/routes.ts", [
  { find: 'import { SearchQuerySchema, SearchResponseSchema } from "./search";', replace: 'import { SearchQuerySchema, SearchResponseSchema } from "./search";\nimport { PathDetailSchema, PathListResponseSchema } from "./paths";' },
  {
    find: /\n(  \{ id: "search", method: "get", path: "\/api\/search")/,
    replace: (_m, first) =>
      '\n  { id: "pathsList", method: "get", path: "/api/paths", summary: "List published learning paths", tag: "Paths", auth: "none", csrf: false, rateLimit: "general", responses: { 200: PathListResponseSchema }, notes: "Only published paths, and only their published algorithms." },' +
      '\n  { id: "pathsBySlug", method: "get", path: "/api/paths/{slug}", summary: "One published learning path with its algorithms in order", tag: "Paths", auth: "none", csrf: false, rateLimit: "general", params: SlugParamsSchema, responses: { 200: PathDetailSchema } },\n' + first,
  },
], "paths routes.");

patch("packages/db/prisma/schema.prisma", [
  { find: /(\n\s*tags\s+AlgorithmTag\[\]\s*\n)/, replace: (_m, tagsLine) => `${tagsLine}  pathItems    LearningPathItem[]\n` },
  {
    find: /(@@map\("workspace_drafts"\)\s*\n\})\s*$/,
    replace: (_m, tail) => tail + `

// R10: ordered learning paths over published algorithms.
model LearningPath {
  id          String   @id @default(cuid())
  slug        String   @unique
  title       String
  description String
  isPublished Boolean  @default(false) @map("is_published")
  sortOrder   Int      @default(0) @map("sort_order")
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")

  items LearningPathItem[]

  @@index([isPublished, sortOrder])
  @@map("learning_paths")
}

model LearningPathItem {
  id          String  @id @default(cuid())
  pathId      String  @map("path_id")
  algorithmId String  @map("algorithm_id")
  position    Int
  note        String?

  path      LearningPath @relation(fields: [pathId], references: [id], onDelete: Cascade)
  algorithm Algorithm    @relation(fields: [algorithmId], references: [id], onDelete: Cascade)

  @@unique([pathId, position])
  @@unique([pathId, algorithmId])
  @@index([algorithmId])
  @@map("learning_path_items")
}
`,
  },
], "learning path models.");

patch("packages/db/prisma/seed.ts", [
  { find: 'import { seedCatalog } from "./catalog/seed-catalog";', replace: 'import { seedCatalog } from "./catalog/seed-catalog";\nimport { PATHS } from "./catalog/paths";\nimport { seedPaths } from "./catalog/seed-paths";' },
  { find: "await seedCatalog(prisma, CATEGORIES, CATALOG, admin.id);", replace: "await seedCatalog(prisma, CATEGORIES, CATALOG, admin.id);\n  await seedPaths(prisma, PATHS);" },
], "seed learning paths.");
R10EOF

PATCH_TARGETS=(
  apps/web/src/components/visualizers/ui/InputPanel.tsx apps/web/src/components/visualizers/ui/useTransportHotkeys.ts
  apps/web/src/components/visualizers/ui/PlayerChrome.tsx apps/web/src/components/site/PageShell.tsx apps/web/src/app/layout.tsx
  apps/api/src/config/env.ts apps/api/src/app.ts apps/api/src/services/algorithm/mutation.service.ts
  packages/contracts/src/index.ts packages/contracts/src/registry.ts packages/contracts/src/routes.ts
  packages/db/prisma/schema.prisma packages/db/prisma/seed.ts
)
for f in "${PATCH_TARGETS[@]}"; do backup "$f"; done
node .r10-tmp/apply-patches.mjs
rm -rf .r10-tmp

# ───────────────────────── 2. Contracts: paths ─────────────────────────
write packages/contracts/src/paths.ts <<'R10EOF'
/* R10-MANAGED: learning path contracts. */
import { z } from "zod";
import { AlgorithmSummarySchema } from "./algorithms";
import { IsoDateTimeSchema, listResponse } from "./common";

export const PathSlugSchema = z.string().min(1).max(100).regex(/^[a-z0-9-]+$/);
export const PathSlugParamsSchema = z.object({ slug: PathSlugSchema });

export const PathCategorySchema = z.object({ id: z.string(), label: z.string() });

export const PathSummarySchema = z.object({
  id: z.string(),
  slug: PathSlugSchema,
  title: z.string(),
  description: z.string(),
  algorithmCount: z.number().int().min(0),
  /** The categories of the path's algorithms, in order of first appearance. */
  categories: z.array(PathCategorySchema),
  updatedAt: IsoDateTimeSchema,
});

/** An algorithm in a path: the usual summary plus its place in the path. */
export const PathItemSchema = AlgorithmSummarySchema.extend({
  position: z.number().int().min(1),
  note: z.string().nullable(),
});

export const PathDetailSchema = PathSummarySchema.extend({ items: z.array(PathItemSchema) });
export const PathListResponseSchema = listResponse(PathSummarySchema);

export type PathSummary = z.infer<typeof PathSummarySchema>;
export type PathItem = z.infer<typeof PathItemSchema>;
export type PathDetail = z.infer<typeof PathDetailSchema>;
export type PathListResponse = z.infer<typeof PathListResponseSchema>;
R10EOF

write packages/contracts/src/paths.test.ts <<'R10EOF'
/* R10-MANAGED */
import { describe, expect, it } from "vitest";
import { PathDetailSchema, PathListResponseSchema, PathSlugSchema } from "./paths";

const item = {
  id: "a1", slug: "binary-search", name: "Binary Search", description: "d", categoryId: "searching", categoryLabel: "Searching",
  difficulty: "beginner", complexity: null, tags: [], position: 1, note: null,
};
const detail = { id: "p1", slug: "x", title: "T", description: "D", algorithmCount: 1, categories: [{ id: "searching", label: "Searching" }], updatedAt: "2026-12-02T00:00:00.000Z", items: [item] };

describe("learning path contracts", () => {
  it("accepts a valid detail and a list of summaries", () => {
    expect(PathDetailSchema.safeParse(detail).success).toBe(true);
    const { items: _items, ...summary } = detail;
    expect(PathListResponseSchema.safeParse({ data: [summary] }).success).toBe(true);
  });
  it("rejects a bad slug, a position below 1 and a bad date", () => {
    expect(PathSlugSchema.safeParse("Not A Slug").success).toBe(false);
    expect(PathDetailSchema.safeParse({ ...detail, items: [{ ...item, position: 0 }] }).success).toBe(false);
    expect(PathDetailSchema.safeParse({ ...detail, updatedAt: "yesterday" }).success).toBe(false);
  });
});
R10EOF

# ───────────────────────── 3. Database: migration, catalog paths, seed ─────────────────────────
MIGRATION_DIR="packages/db/prisma/migrations/20261202143000_r10_learning_paths"
mkdir -p "$MIGRATION_DIR"
write "$MIGRATION_DIR/migration.sql" <<'R10EOF'
-- R10: learning paths.
-- ADDITIVE ONLY: two new tables. No existing table or row is touched.
-- Rollback: DROP TABLE "learning_path_items"; DROP TABLE "learning_paths";

CREATE TABLE "learning_paths" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_paths_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "learning_path_items" (
    "id" TEXT NOT NULL,
    "path_id" TEXT NOT NULL,
    "algorithm_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "note" TEXT,

    CONSTRAINT "learning_path_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "learning_paths_slug_key" ON "learning_paths"("slug");
CREATE INDEX "learning_paths_is_published_sort_order_idx" ON "learning_paths"("is_published", "sort_order");
CREATE UNIQUE INDEX "learning_path_items_path_id_position_key" ON "learning_path_items"("path_id", "position");
CREATE UNIQUE INDEX "learning_path_items_path_id_algorithm_id_key" ON "learning_path_items"("path_id", "algorithm_id");
CREATE INDEX "learning_path_items_algorithm_id_idx" ON "learning_path_items"("algorithm_id");

ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_path_id_fkey" FOREIGN KEY ("path_id") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_algorithm_id_fkey" FOREIGN KEY ("algorithm_id") REFERENCES "algorithms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_position_check" CHECK ("position" >= 1);
R10EOF

write packages/db/prisma/catalog/paths.ts <<'R10EOF'
/* R10-MANAGED: learning paths over catalog algorithms. Only algorithms that exist in the catalog may be listed.
 * "Data Structures Fundamentals" and "Dynamic Programming Foundations" are not here yet: the catalog has no algorithm for them. */
export interface CatalogPathItem {
  slug: string;
  note?: string;
}
export interface CatalogPath {
  /** Stable id, so every machine seeds the same row. */
  id: string;
  slug: string;
  title: string;
  description: string;
  sortOrder: number;
  items: readonly CatalogPathItem[];
}

export const PATHS: readonly CatalogPath[] = [
  {
    id: "path_sorting-and-searching",
    slug: "sorting-and-searching",
    title: "Sorting and Searching",
    description: "Put items in order and find them again: two sorts, then two ways to search.",
    sortOrder: 1,
    items: [
      { slug: "bubble-sort", note: "The simplest sort: swap neighbours that are out of order." },
      { slug: "merge-sort", note: "Divide and conquer: split, sort the halves, merge them." },
      { slug: "linear-search", note: "Check every element one by one." },
      { slug: "binary-search", note: "Halve a sorted array at every step." },
    ],
  },
  {
    id: "path_graph-traversal",
    slug: "graph-traversal",
    title: "Graph Traversal",
    description: "Two ways to visit every vertex of a graph.",
    sortOrder: 2,
    items: [
      { slug: "breadth-first-search", note: "Visit the nearest vertices first, using a queue." },
      { slug: "depth-first-search", note: "Go as deep as possible first, using a stack." },
    ],
  },
];
R10EOF

write packages/db/prisma/catalog/seed-paths.ts <<'R10EOF'
/* R10-MANAGED: writes learning paths idempotently. A path is seeded only when every algorithm it lists exists. */
import type { PrismaClient } from "@prisma/client";
import type { CatalogPath } from "./paths";

export interface SeedPathsResult {
  seeded: number;
  skipped: string[];
}

export async function seedPaths(db: PrismaClient, paths: readonly CatalogPath[], warn: (message: string) => void = console.warn): Promise<SeedPathsResult> {
  const skipped: string[] = [];
  let seeded = 0;
  for (const p of paths) {
    const ids: string[] = [];
    const missing: string[] = [];
    for (const item of p.items) {
      const row = await db.algorithm.findUnique({ where: { slug: item.slug }, select: { id: true } });
      if (row) ids.push(row.id);
      else missing.push(item.slug);
    }
    if (missing.length > 0) {
      warn(`learning path "${p.slug}" skipped: no algorithm for ${missing.join(", ")}.`);
      skipped.push(p.slug);
      continue;
    }
    const fields = { title: p.title, description: p.description, sortOrder: p.sortOrder, isPublished: true };
    const path = await db.learningPath.upsert({
      where: { slug: p.slug },
      update: fields,
      create: { id: p.id, slug: p.slug, ...fields },
      select: { id: true },
    });
    // Replace the items in one transaction: the final state is the same however many times this runs,
    // and a reordered path can never trip the (path, algorithm) uniqueness half-way.
    await db.$transaction([
      db.learningPathItem.deleteMany({ where: { pathId: path.id } }),
      db.learningPathItem.createMany({
        data: p.items.map((item, i) => ({ id: `${p.id}_${i + 1}`, pathId: path.id, algorithmId: ids[i], position: i + 1, note: item.note ?? null })),
      }),
    ]);
    seeded += 1;
  }
  console.log(`PATHS seeded=${seeded} skipped=${skipped.length}`);
  return { seeded, skipped };
}
R10EOF

write apps/api/src/catalog/seed-paths.test.ts <<'R10EOF'
/* R10-MANAGED: the paths reference real catalog algorithms, and seeding twice makes the same writes. */
import { describe, expect, it } from "vitest";
import { CATALOG } from "../../../../packages/db/prisma/catalog";
import { PATHS } from "../../../../packages/db/prisma/catalog/paths";
import { seedPaths } from "../../../../packages/db/prisma/catalog/seed-paths";

function fakeDb(calls: string[], knownSlugs: readonly string[]) {
  return {
    algorithm: { findUnique: async (a: { where: { slug: string } }) => (knownSlugs.includes(a.where.slug) ? { id: `id-${a.where.slug}` } : null) },
    learningPath: { upsert: async (a: { where: unknown }) => (calls.push(`path.upsert ${JSON.stringify(a.where)}`), { id: "pid" }) },
    learningPathItem: {
      deleteMany: (a: unknown) => `delete ${JSON.stringify(a)}`,
      createMany: (a: { data: { position: number; algorithmId: string }[] }) => `create ${a.data.map((d) => `${d.position}:${d.algorithmId}`).join(",")}`,
    },
    $transaction: async (ops: string[]) => void calls.push(...ops),
  } as unknown as Parameters<typeof seedPaths>[0];
}

describe("catalog paths", () => {
  it("only list algorithms that exist, once each, with unique slugs and ids", () => {
    const slugs = new Set(CATALOG.map((e) => e.slug));
    expect(new Set(PATHS.map((p) => p.slug)).size).toBe(PATHS.length);
    expect(new Set(PATHS.map((p) => p.id)).size).toBe(PATHS.length);
    for (const p of PATHS) {
      expect(p.items.length).toBeGreaterThan(0);
      expect(new Set(p.items.map((i) => i.slug)).size).toBe(p.items.length);
      for (const i of p.items) expect(slugs.has(i.slug), `${p.slug} lists ${i.slug}`).toBe(true);
    }
  });
  it("seeding twice issues identical writes", async () => {
    const a: string[] = [];
    const b: string[] = [];
    const all = CATALOG.map((e) => e.slug);
    await seedPaths(fakeDb(a, all), PATHS, () => undefined);
    await seedPaths(fakeDb(b, all), PATHS, () => undefined);
    expect(b).toEqual(a);
    expect(a.filter((c) => c.startsWith("path.upsert")).length).toBe(PATHS.length);
  });
  it("skips a path whose algorithm is missing and warns", async () => {
    const calls: string[] = [];
    const warnings: string[] = [];
    const result = await seedPaths(fakeDb(calls, ["bubble-sort"]), PATHS, (m) => warnings.push(m));
    expect(result.seeded).toBe(0);
    expect(result.skipped.length).toBe(PATHS.length);
    expect(calls).toEqual([]);
    expect(warnings.length).toBe(PATHS.length);
  });
});
R10EOF

# ───────────────────────── 4. API: paths (repository, serializer, service, controller, routes) ─────────────────────────
write apps/api/src/repositories/paths.repository.ts <<'R10EOF'
/* R10-MANAGED: published learning paths. Only published paths, and only their published algorithms, ever leave this file. */
import { prisma } from "@algoforge/db";

const algorithmSelect = {
  id: true,
  slug: true,
  name: true,
  description: true,
  categoryId: true,
  category: { select: { label: true } },
  difficulty: true,
  timeBest: true,
  timeAverage: true,
  timeWorst: true,
  spaceComplexity: true,
  tags: { select: { tag: { select: { id: true, label: true } } } },
} as const;

const pathSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  updatedAt: true,
  items: {
    where: { algorithm: { isPublished: true } },
    orderBy: { position: "asc" },
    select: { position: true, note: true, algorithm: { select: algorithmSelect } },
  },
} as const;

export type PathRow = Awaited<ReturnType<typeof pathsRepository.findPublished>>[number];

export const pathsRepository = {
  findPublished() {
    return prisma.learningPath.findMany({
      where: { isPublished: true },
      orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
      select: pathSelect,
    });
  },

  findPublishedBySlug(slug: string) {
    return prisma.learningPath.findFirst({ where: { slug, isPublished: true }, select: pathSelect });
  },
};
R10EOF

write apps/api/src/serializers/paths.ts <<'R10EOF'
/* R10-MANAGED */
import { PathDetailSchema, PathSummarySchema, type PathDetail, type PathSummary } from "@algoforge/contracts";
import type { PathRow } from "../repositories/paths.repository";
import { serializeAlgorithmSummary } from "./algorithm";

/** Items always come out in position order, whatever order the rows arrive in. */
function orderedItems(row: PathRow) {
  return [...row.items].sort((a, b) => a.position - b.position);
}

export function serializePathSummary(row: PathRow): PathSummary {
  const items = orderedItems(row);
  const categories = new Map<string, string>();
  for (const item of items) if (!categories.has(item.algorithm.categoryId)) categories.set(item.algorithm.categoryId, item.algorithm.category.label);
  return PathSummarySchema.parse({
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    algorithmCount: items.length,
    categories: [...categories].map(([id, label]) => ({ id, label })),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export function serializePathDetail(row: PathRow): PathDetail {
  return PathDetailSchema.parse({
    ...serializePathSummary(row),
    items: orderedItems(row).map((item) => ({ ...serializeAlgorithmSummary(item.algorithm), position: item.position, note: item.note })),
  });
}
R10EOF

mkdir -p apps/api/src/services/paths
write apps/api/src/services/paths/cache-keys.ts <<'R10EOF'
/* R10-MANAGED: cache keys for learning paths. Same pattern as algorithms: the namespace version is part of every key. */
export const PATHS_CACHE_NAMESPACE = "paths";

export const pathsCacheKeys = {
  list: (v: number) => `paths:v${v}:list`,
  bySlug: (v: number, slug: string) => `paths:v${v}:slug:${slug}`,
};
R10EOF

write apps/api/src/services/paths/paths.service.ts <<'R10EOF'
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
R10EOF

write apps/api/src/controllers/paths.controller.ts <<'R10EOF'
/* R10-MANAGED */
import { Request, Response } from "express";
import { PathSlugParamsSchema, type PathListResponse } from "@algoforge/contracts";
import { pathsService } from "../services/paths/paths.service";
import { asyncHandler } from "../utils/async-handler";
import { badRequestFromZod } from "../validation/common";

class PathsController {
  list = asyncHandler(async (_req: Request, res: Response) => {
    const body: PathListResponse = { data: await pathsService.list() };
    res.json(body);
  });

  getBySlug = asyncHandler(async (req: Request, res: Response) => {
    const parsed = PathSlugParamsSchema.safeParse({ slug: req.params.slug });
    if (!parsed.success) throw badRequestFromZod(parsed.error, "Invalid learning path slug.");
    res.json(await pathsService.getBySlug(parsed.data.slug));
  });
}

export const pathsController = new PathsController();
R10EOF

write apps/api/src/routes/paths.ts <<'R10EOF'
/* R10-MANAGED: public, read-only. Only published paths are ever returned. */
import { Router } from "express";
import { pathsController } from "../controllers/paths.controller";

const router = Router();

router.get("/", pathsController.list);
router.get("/:slug", pathsController.getBySlug);

export default router;
R10EOF

write apps/api/src/routes/search.ts <<'R10EOF'
/* R10-MANAGED: search has its own rate-limit scope, separate from the catalog's. */
import { Router } from "express";
import { searchController } from "../controllers/search.controller";
import { env } from "../config/env";
import { optionalAuth } from "../middleware/auth";
import { generalRateLimiter } from "../middleware/rate-limit";

const router = Router();

router.get(
  "/",
  optionalAuth,
  generalRateLimiter({ scope: "search", limitPerMinute: env.redis.searchRateLimitPerMinute }),
  searchController.search,
);

export default router;
R10EOF

write apps/api/src/middleware/rate-limit.scopes.test.ts <<'R10EOF'
/* R10-MANAGED: search and catalog limit separately; the Redis fallback still works. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";

vi.mock("../config/redis", () => ({
  getRedisClient: () => {
    throw new Error("redis is down");
  },
}));
vi.mock("../config/env", () => ({ env: { redis: { defaultRateLimitPerMinute: 10 } } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { generalRateLimiter } from "./rate-limit";

type Mw = ReturnType<typeof generalRateLimiter>;
const call = (mw: Mw, ip: string) =>
  new Promise<unknown>((resolve) => {
    void mw({ ip } as Request, { setHeader: () => undefined } as unknown as Response, (err?: unknown) => resolve(err));
  });

describe("rate-limit scopes", () => {
  it("search traffic cannot use up the catalog allowance, and the other way round", async () => {
    const search = generalRateLimiter({ scope: "search", limitPerMinute: 2 });
    const catalog = generalRateLimiter({ scope: "catalog", limitPerMinute: 2 });
    const ip = "10.0.0.1";
    expect(await call(search, ip)).toBeUndefined();
    expect(await call(search, ip)).toBeUndefined();
    expect(await call(search, ip)).toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(await call(catalog, ip)).toBeUndefined();
    expect(await call(catalog, ip)).toBeUndefined();
    expect(await call(catalog, ip)).toMatchObject({ code: "TOO_MANY_REQUESTS" });
    // and a different IP is untouched by both
    expect(await call(search, "10.0.0.2")).toBeUndefined();
  });
  it("keeps limiting through the in-memory fallback when Redis is down", async () => {
    const mw = generalRateLimiter({ scope: "fallback-check", limitPerMinute: 1 });
    expect(await call(mw, "10.0.0.3")).toBeUndefined();
    expect(await call(mw, "10.0.0.3")).toMatchObject({ statusCode: 429 });
  });
  it("search route uses the search scope and the catalog routes keep the catalog scope", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const search = readFileSync(join(here, "..", "routes", "search.ts"), "utf8");
    const app = readFileSync(join(here, "..", "app.ts"), "utf8");
    expect(search).toContain('scope: "search"');
    expect(search).not.toContain('scope: "catalog"');
    expect(app).toContain('"/api/algorithms", generalRateLimiter({ scope: "catalog"');
  });
});
R10EOF

write apps/api/src/services/paths/paths.service.test.ts <<'R10EOF'
/* R10-MANAGED: published paths come back in position order, unknown paths are 404, results are cached. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findPublished: vi.fn(), findPublishedBySlug: vi.fn(), store: new Map<string, unknown>() }));
vi.mock("../../repositories/paths.repository", () => ({ pathsRepository: { findPublished: m.findPublished, findPublishedBySlug: m.findPublishedBySlug } }));
vi.mock("../lib/cache-version", () => ({ getCacheVersion: vi.fn(async () => 3), bumpCacheVersion: vi.fn() }));
vi.mock("../lib/layered-cache", () => ({
  layeredCache: {
    get: vi.fn(async (k: string) => (m.store.has(k) ? JSON.parse(JSON.stringify(m.store.get(k))) : null)),
    set: vi.fn(async (k: string, v: unknown) => void m.store.set(k, v)),
  },
}));
vi.mock("../../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { pathsService } from "./paths.service";

const algo = (slug: string, position: number, categoryId = "sorting") => ({
  position,
  note: null,
  algorithm: {
    id: `id-${slug}`, slug, name: slug, description: "d", categoryId, category: { label: categoryId }, difficulty: "beginner",
    timeBest: "O(1)", timeAverage: "O(n)", timeWorst: "O(n)", spaceComplexity: "O(1)", tags: [{ tag: { id: "t", label: "t" } }],
  },
});
const row = (slug: string, items: ReturnType<typeof algo>[]) => ({ id: `p-${slug}`, slug, title: slug, description: "D", updatedAt: new Date("2026-12-01T00:00:00Z"), items });

describe("pathsService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.store.clear();
  });

  it("lists published paths, hides empty ones and counts algorithms", async () => {
    m.findPublished.mockResolvedValue([row("a", [algo("x", 1), algo("y", 2, "searching")]), row("empty", [])]);
    const list = await pathsService.list();
    expect(list.map((p) => p.slug)).toEqual(["a"]);
    expect(list[0].algorithmCount).toBe(2);
    expect(list[0].categories.map((c) => c.id)).toEqual(["sorting", "searching"]);
  });
  it("returns items in position order whatever the row order", async () => {
    m.findPublishedBySlug.mockResolvedValue(row("a", [algo("c", 3), algo("a", 1), algo("b", 2)]));
    const detail = await pathsService.getBySlug("a");
    expect(detail.items.map((i) => [i.position, i.slug])).toEqual([[1, "a"], [2, "b"], [3, "c"]]);
  });
  it("answers 404 for an unknown or unpublished path", async () => {
    m.findPublishedBySlug.mockResolvedValue(null);
    await expect(pathsService.getBySlug("nope")).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
  });
  it("caches: the second call does not reach the repository", async () => {
    m.findPublishedBySlug.mockResolvedValue(row("a", [algo("x", 1)]));
    await pathsService.getBySlug("a");
    await pathsService.getBySlug("a");
    expect(m.findPublishedBySlug).toHaveBeenCalledTimes(1);
    m.findPublished.mockResolvedValue([row("a", [algo("x", 1)])]);
    await pathsService.list();
    await pathsService.list();
    expect(m.findPublished).toHaveBeenCalledTimes(1);
    expect([...m.store.keys()].every((k) => k.startsWith("paths:v3:"))).toBe(true);
  });
});
R10EOF

write apps/api/src/repositories/paths.repository.test.ts <<'R10EOF'
/* R10-MANAGED: the queries can only ever return published paths and published algorithms, in position order. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null) }));
vi.mock("@algoforge/db", () => ({ prisma: { learningPath: { findMany: m.findMany, findFirst: m.findFirst } } }));

import { pathsRepository } from "./paths.repository";

describe("pathsRepository", () => {
  beforeEach(() => vi.clearAllMocks());
  it("lists only published paths with a deterministic order", async () => {
    await pathsRepository.findPublished();
    const args = m.findMany.mock.calls[0][0] as { where: unknown; orderBy: unknown; select: { items: { where: unknown; orderBy: unknown } } };
    expect(args.where).toEqual({ isPublished: true });
    expect(args.orderBy).toEqual([{ sortOrder: "asc" }, { slug: "asc" }]);
    expect(args.select.items.where).toEqual({ algorithm: { isPublished: true } });
    expect(args.select.items.orderBy).toEqual({ position: "asc" });
  });
  it("looks a path up by slug only among published paths", async () => {
    await pathsRepository.findPublishedBySlug("x");
    const args = m.findFirst.mock.calls[0][0] as { where: unknown };
    expect(args.where).toEqual({ slug: "x", isPublished: true });
  });
});
R10EOF

# ───────────────────────── 5. Web: shared helpers ─────────────────────────
write apps/web/src/lib/siteUrl.ts <<'R10EOF'
/* R10-MANAGED: the public origin of the site, for canonical URLs, the sitemap and structured data.
 * Set NEXT_PUBLIC_SITE_URL (or SITE_URL) where `next build` runs. */
export const SITE_URL: string = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.SITE_URL ?? "http://localhost:3000").trim().replace(/\/+$/, "");
R10EOF

write apps/web/src/lib/server/api.ts <<'R10EOF'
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
R10EOF

write apps/web/src/lib/seo.ts <<'R10EOF'
/* R10-MANAGED: metadata and structured data for algorithm pages. Everything here comes from the algorithm record
 * and matches what the page shows; no educational metadata is invented. */
import type { Metadata } from "next";
import type { AlgorithmDetailResponse } from "@algoforge/contracts";
import { SITE_URL } from "./siteUrl";

const LEVEL = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" } as const;

export const algorithmPath = (slug: string): string => `/algos/${encodeURIComponent(slug)}`;
export const absoluteUrl = (path: string): string => `${SITE_URL}${path}`;

type Seo = Pick<AlgorithmDetailResponse, "slug" | "name" | "description" | "difficulty" | "complexity" | "tags" | "script">;

/** The description plus the complexity facts the page also shows, so it is different for every algorithm. */
export function algorithmDescription(a: Pick<Seo, "description" | "complexity">): string {
  const facts = [a.complexity?.timeAverage ? `average time ${a.complexity.timeAverage}` : null, a.complexity?.space ? `space ${a.complexity.space}` : null].filter((x): x is string => x !== null);
  return facts.length > 0 ? `${a.description} Complexity: ${facts.join(", ")}.` : a.description;
}

export function algorithmMetadata(a: Seo): Metadata {
  const title = `${a.name}: step-by-step visualization · AlgoForge`;
  const description = algorithmDescription(a);
  const path = algorithmPath(a.slug);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, type: "article", url: path },
    twitter: { card: "summary", title, description },
  };
}

export function algorithmJsonLd(a: Seo): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: a.name,
    description: a.description,
    url: absoluteUrl(algorithmPath(a.slug)),
    learningResourceType: a.script ? "Interactive visualization" : "Algorithm explanation",
    educationalLevel: LEVEL[a.difficulty],
    inLanguage: "en",
    ...(a.tags.length > 0 ? { keywords: a.tags.map((t) => t.label).join(", ") } : {}),
  };
}

/** JSON for a <script type="application/ld+json"> element: "<" and line separators are escaped. */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
R10EOF

write apps/web/src/lib/compare.ts <<'R10EOF'
/* R10-MANAGED: the compare page's query handling and table rows. Pure. */
import type { AlgorithmDetailResponse } from "@algoforge/contracts";

export type CompareParams =
  | { ok: true; a: string; b: string }
  | { ok: false; reason: "none" | "missing" | "invalid" | "same"; message: string; a?: string; b?: string };

const SLUG_RE = /^[a-z0-9-]{1,100}$/;
const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

export function parseCompareParams(raw: { a?: string | string[]; b?: string | string[] }): CompareParams {
  const a = one(raw.a);
  const b = one(raw.b);
  if (!a && !b) return { ok: false, reason: "none", message: "Pick two algorithms to compare." };
  if (!a || !b) return { ok: false, reason: "missing", message: "Pick a second algorithm: a comparison needs two.", ...(a ? { a } : {}), ...(b ? { b } : {}) };
  if (!SLUG_RE.test(a) || !SLUG_RE.test(b)) return { ok: false, reason: "invalid", message: "One of the algorithm names in the address is not valid.", a, b };
  if (a === b) return { ok: false, reason: "same", message: "These are the same algorithm. Pick two different ones.", a, b };
  return { ok: true, a, b };
}

export interface ComparisonRow {
  label: string;
  a: string;
  b: string;
}

const dash = (v: string | null | undefined): string => (v && v.trim() !== "" ? v : "–");

/** Rows built from the real values of both algorithms. A missing value is shown as a dash, never invented. */
export function comparisonRows(a: AlgorithmDetailResponse, b: AlgorithmDetailResponse): ComparisonRow[] {
  return [
    { label: "Category", a: a.categoryLabel, b: b.categoryLabel },
    { label: "Difficulty", a: a.difficulty, b: b.difficulty },
    { label: "Time, best case", a: dash(a.complexity?.timeBest), b: dash(b.complexity?.timeBest) },
    { label: "Time, average case", a: dash(a.complexity?.timeAverage), b: dash(b.complexity?.timeAverage) },
    { label: "Time, worst case", a: dash(a.complexity?.timeWorst), b: dash(b.complexity?.timeWorst) },
    { label: "Space", a: dash(a.complexity?.space), b: dash(b.complexity?.space) },
  ];
}
R10EOF

write apps/web/src/lib/algos/complexity.ts <<'R10EOF'
/* R10-MANAGED: from the API's complexity summary to the shape the existing chart helper takes. */
import type { AlgorithmDetailResponse, ComplexityResult } from "@algoforge/contracts";

export type ComplexitySummaryValue = NonNullable<AlgorithmDetailResponse["complexity"]>;

/** Null unless all four values exist: a chart is never drawn from guessed or partial data. */
export function toComplexityResult(summary: ComplexitySummaryValue | null | undefined): ComplexityResult | null {
  if (!summary || !summary.timeBest || !summary.timeAverage || !summary.timeWorst || !summary.space) return null;
  return { time: { best: summary.timeBest, average: summary.timeAverage, worst: summary.timeWorst }, space: summary.space };
}
R10EOF

# ───────────────────────── 6. Web: Forge store factory + library runner ─────────────────────────
write apps/web/src/lib/forge/store.ts <<'R10EOF'
/* R6-MANAGED (R10-MANAGED: a store factory, so a library player can have its own Forge state; `useForge` is the unchanged dashboard store).
 * Live ForgeCode state for the visualizer. Pure state: no React components, no network.
 * The workspace store keeps the record of the last SUCCESSFUL run (what SavedWork saves); this store is what the panel edits. */
import { create, type StoreApi, type UseBoundStore } from "zustand";
import type { ForgeInputSpec } from "@algoforge/contracts";

/** forge = recorded by running ForgeCode; simulated = the AI wrote the script (legacy path); manual = edited by hand. */
export type ForgeMode = "forge" | "simulated" | "manual";
export type ForgeStatus = "idle" | "running" | "success" | "error";
export type ForgeInputValues = Record<string, unknown>;

export interface ForgeState {
  forgeCode: string | null;
  inputSpec: ForgeInputSpec;
  inputs: ForgeInputValues;
  /** The inputs the AI generated: "Reset to defaults" returns to these. */
  defaults: ForgeInputValues;
  mode: ForgeMode;
  status: ForgeStatus;
  error: string | null;
  /** Bumped when values change from outside the fields (generate, open, random, reset) so the fields re-read them. */
  revision: number;

  setGenerated: (forgeCode: string, inputSpec: ForgeInputSpec, inputs: ForgeInputValues, mode?: ForgeMode) => void;
  setInputs: (inputs: ForgeInputValues, source?: "user" | "program") => void;
  setMode: (mode: ForgeMode) => void;
  setStatus: (status: ForgeStatus, error?: string | null) => void;
  reset: () => void;
}

const initial = () => ({
  forgeCode: null as string | null,
  inputSpec: [] as ForgeInputSpec,
  inputs: {} as ForgeInputValues,
  defaults: {} as ForgeInputValues,
  mode: "manual" as ForgeMode,
  status: "idle" as ForgeStatus,
  error: null as string | null,
  revision: 0,
});

type SetState = (partial: Partial<ForgeState> | ((state: ForgeState) => Partial<ForgeState>)) => void;

const build = (set: SetState): ForgeState => ({
  ...initial(),
  setGenerated: (forgeCode, inputSpec, inputs, mode = "forge") =>
    set((s) => ({ forgeCode, inputSpec, inputs: { ...inputs }, defaults: { ...inputs }, mode, status: "idle", error: null, revision: s.revision + 1 })),
  setInputs: (inputs, source = "user") => set((s) => ({ inputs: { ...inputs }, revision: source === "program" ? s.revision + 1 : s.revision })),
  setMode: (mode) => set({ mode }),
  setStatus: (status, error = null) => set({ status, error: status === "error" ? error : null }),
  reset: () => set((s) => ({ ...initial(), revision: s.revision + 1 })),
});

export type ForgeStore = UseBoundStore<StoreApi<ForgeState>>;

/** A new, independent Forge state (used by library players). */
export const createForgeStore = (): ForgeStore => create<ForgeState>()((set) => build(set));

/** The dashboard's Forge state. */
export const useForge: ForgeStore = createForgeStore();
R10EOF

write apps/web/src/lib/forge/library.ts <<'R10EOF'
/* R10-MANAGED: running a library algorithm's ForgeCode with the visitor's inputs, for ONE embedded player.
 * It reuses the R4 sandbox (runForge), validateForgeInputs, scriptFromEntries, compileScript and store.loadScriptText.
 * It has its own Forge state and its own debounce timer, so it never touches the dashboard's state, and it never calls the API:
 * no AI request is possible from here, and there is no repair. Nothing is executed until the visitor changes an input or presses Run. */
import type { StoreApi } from "zustand/vanilla";
import { validateForgeInputs, type ForgeInputSpec } from "@algoforge/contracts";
import { scriptFromEntries } from "@algoforge/visualizer-core";
import type { VisualizerStore } from "@/components/visualizers/engine/store";
import { compileScript } from "@/components/visualizers/script";
import { runForge } from "./sandbox";
import { createForgeStore, type ForgeStore } from "./store";

export const LIBRARY_DEBOUNCE_MS = 300;

export interface LibraryForgeSource {
  forgeCode: string;
  inputSpec: ForgeInputSpec;
  defaultInputs: Record<string, unknown>;
}

export interface LibraryForge {
  forge: ForgeStore;
  run(): Promise<void>;
  schedule(): void;
  dispose(): void;
}

export function createLibraryForge(store: StoreApi<VisualizerStore>, source: LibraryForgeSource): LibraryForge {
  const forge = createForgeStore();
  forge.getState().setGenerated(source.forgeCode, source.inputSpec, source.defaultInputs);

  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  async function run(): Promise<void> {
    clear();
    const s = forge.getState();
    if (s.forgeCode === null || s.mode !== "forge") return;
    if (!validateForgeInputs(s.inputSpec, s.inputs).ok) return; // the panel shows the field errors
    const id = ++seq;
    forge.getState().setStatus("running");
    const result = await runForge({ code: s.forgeCode, inputs: s.inputs });
    if (id !== seq) return; // a newer run (or dispose) replaced this one
    if (!result.ok) {
      forge.getState().setStatus("error", result.message);
      return;
    }
    const script = scriptFromEntries(result.entries);
    const compiled = compileScript(script);
    if (!compiled.ok) {
      const first = compiled.diagnostics.find((d) => d.severity === "error");
      forge.getState().setStatus("error", `The recorded script is invalid${first ? `: ${first.message}` : "."}`);
      return;
    }
    store.getState().loadScriptText(script);
    forge.getState().setStatus("success");
  }

  return {
    forge,
    run,
    schedule() {
      clear();
      timer = setTimeout(() => {
        timer = null;
        void run();
      }, LIBRARY_DEBOUNCE_MS);
    },
    dispose() {
      clear();
      seq += 1; // a run still in flight is ignored
    },
  };
}
R10EOF

write apps/web/src/lib/forge/library.test.ts <<'R10EOF'
/* R10-MANAGED: the library runner is local, isolated and cancellable, and never calls the API. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ runForge: vi.fn(), generate: vi.fn() }));
vi.mock("./sandbox", () => ({ runForge: m.runForge }));
vi.mock("@/lib/api/endpoints", () => ({ endpoints: { generateForge: m.generate } }));

import type { ForgeInputSpec } from "@algoforge/contracts";
import { scriptFromEntries, type ForgeEntry } from "@algoforge/visualizer-core";
import { createVisualizer } from "@/components/visualizers/engine/store";
import { createLibraryForge, LIBRARY_DEBOUNCE_MS } from "./library";
import { useForge } from "./store";

const SPEC: ForgeInputSpec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 1, maxLength: 6, min: 0, max: 99, default: [3, 1, 2] }];
const SOURCE = { forgeCode: 'viz.array("A", inputs.arr);', inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } };
const entries = (arr: number[]): ForgeEntry[] => [{ step: 1, id: "A", ds: "array", op: "initialize", values: arr }];
const ok = (arr: number[]) => ({ ok: true as const, entries: entries(arr), stepCount: 1 });

describe("createLibraryForge", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useForge.getState().reset();
  });
  afterEach(() => vi.useRealTimers());

  it("starts from the defaults and executes nothing by itself", () => {
    const store = createVisualizer({ persist: false });
    const lib = createLibraryForge(store, SOURCE);
    expect(lib.forge.getState()).toMatchObject({ forgeCode: SOURCE.forgeCode, inputs: { arr: [3, 1, 2] }, mode: "forge", status: "idle" });
    expect(m.runForge).not.toHaveBeenCalled();
    expect(store.getState().scriptText).toBe("");
  });
  it("runs locally with the current inputs, loads the script, and never calls the API", async () => {
    const store = createVisualizer({ persist: false });
    const lib = createLibraryForge(store, SOURCE);
    lib.forge.getState().setInputs({ arr: [9, 8] });
    m.runForge.mockResolvedValue(ok([9, 8]));
    await lib.run();
    expect(m.runForge).toHaveBeenCalledWith({ code: SOURCE.forgeCode, inputs: { arr: [9, 8] } });
    expect(store.getState().scriptText).toBe(scriptFromEntries(entries([9, 8])));
    expect(lib.forge.getState().status).toBe("success");
    expect(m.generate).not.toHaveBeenCalled();
  });
  it("does not run invalid inputs", async () => {
    const lib = createLibraryForge(createVisualizer({ persist: false }), SOURCE);
    lib.forge.getState().setInputs({ arr: [999] });
    await lib.run();
    expect(m.runForge).not.toHaveBeenCalled();
  });
  it("shows a sandbox error or timeout and keeps the current script", async () => {
    const store = createVisualizer({ persist: false });
    store.getState().loadScriptText(scriptFromEntries(entries([1])));
    const before = store.getState().scriptText;
    const lib = createLibraryForge(store, SOURCE);
    m.runForge.mockResolvedValue({ ok: false, code: "timeout", message: "Timed out after 3000 ms." });
    await lib.run();
    expect(lib.forge.getState()).toMatchObject({ status: "error", error: "Timed out after 3000 ms." });
    expect(store.getState().scriptText).toBe(before);
  });
  it("a newer run replaces an older one", async () => {
    const store = createVisualizer({ persist: false });
    const lib = createLibraryForge(store, SOURCE);
    let resolveFirst: (v: unknown) => void = () => undefined;
    m.runForge.mockImplementationOnce(() => new Promise((res) => (resolveFirst = res)));
    m.runForge.mockResolvedValueOnce(ok([7, 7]));
    const first = lib.run();
    const second = lib.run();
    await second;
    resolveFirst(ok([3, 1, 2]));
    await first;
    expect(store.getState().scriptText).toBe(scriptFromEntries(entries([7, 7])));
  });
  it("debounces scheduled runs and dispose cancels them", async () => {
    vi.useFakeTimers();
    const lib = createLibraryForge(createVisualizer({ persist: false }), SOURCE);
    m.runForge.mockResolvedValue(ok([3, 1, 2]));
    lib.schedule();
    lib.schedule();
    await vi.advanceTimersByTimeAsync(LIBRARY_DEBOUNCE_MS - 1);
    expect(m.runForge).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(m.runForge).toHaveBeenCalledTimes(1);
    lib.schedule();
    lib.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(m.runForge).toHaveBeenCalledTimes(1);
  });
  it("is isolated from the dashboard's Forge state and from other players", () => {
    const a = createLibraryForge(createVisualizer({ persist: false }), SOURCE);
    const b = createLibraryForge(createVisualizer({ persist: false }), SOURCE);
    a.forge.getState().setInputs({ arr: [5] });
    expect(b.forge.getState().inputs).toEqual({ arr: [3, 1, 2] });
    expect(useForge.getState().forgeCode).toBeNull();
  });
});
R10EOF

# ───────────────────────── 7. Web: components ─────────────────────────
mkdir -p apps/web/src/components/algos

write apps/web/src/components/algos/EmbeddedPlayer.tsx <<'R10EOF'
"use client";
/* R10-MANAGED: an interactive visualization on a public page. Each player owns a private visualizer store (persist: false)
 * and, when the algorithm has ForgeCode, its own Forge state. It never reads or writes the dashboard's visualizer, never needs a
 * sign-in, and never calls the API. Keyboard shortcuts work only while focus is inside this player. */
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { ForgeInputSpec } from "@algoforge/contracts";
import { VisualizerCanvas } from "@/components/visualizers/canvas";
import { createVisualizer } from "@/components/visualizers/engine";
import { InputPanel } from "@/components/visualizers/ui/InputPanel";
import { PlayerChrome } from "@/components/visualizers/ui/PlayerChrome";
import { createLibraryForge } from "@/lib/forge/library";

export interface EmbeddedForge {
  forgeCode: string;
  inputSpec: ForgeInputSpec;
  defaultInputs: Record<string, unknown>;
}
export interface EmbeddedPlayerProps {
  script: string | null;
  title: string;
  /** Present only for algorithms with ForgeCode: shows the inputs. Otherwise the recorded script plays as it is. */
  forge?: EmbeddedForge | null;
}

const CANVAS_CLASS = "relative min-h-[320px] w-full touch-none select-none overflow-hidden rounded-2xl border border-neutral-500/25 bg-neutral-500/5 outline-none focus-visible:ring-2 focus-visible:ring-neutral-500/40";

export function EmbeddedPlayer({ script, title, forge = null }: EmbeddedPlayerProps) {
  const [store] = useState(() => createVisualizer({ persist: false }));
  const [lib] = useState(() => (forge ? createLibraryForge(store, forge) : null));
  const [active, setActive] = useState(false);
  const compiled = useStore(store, (s) => s.compiled);
  const hasScript = typeof script === "string" && script.trim() !== "";

  useEffect(() => {
    if (script && script.trim() !== "") store.getState().loadScriptText(script);
  }, [store, script]);

  useEffect(
    () => () => {
      lib?.dispose();
      store.getState().pause();
    },
    [store, lib],
  );

  if (!hasScript) {
    return (
      <p role="status" className="rounded-2xl border border-foreground/10 p-5 text-sm text-foreground/60">
        This algorithm has no visualization yet.
      </p>
    );
  }

  return (
    <div
      data-embedded-player
      aria-label={`${title} visualization`}
      onFocusCapture={() => setActive(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(false);
      }}
      className="flex flex-col gap-3"
    >
      {compiled && !compiled.ok && (
        <p role="alert" className="text-sm text-destructive">
          This visualization could not be loaded. The rest of the page still works.
        </p>
      )}
      {lib && <InputPanel store={store} forge={lib.forge} onRun={lib.run} onSchedule={lib.schedule} repair={false} />}
      <div className="flex min-h-[320px] flex-col">
        <VisualizerCanvas store={store} className={CANVAS_CLASS} />
      </div>
      <PlayerChrome store={store} showVisualize={false} fidelity="recorded" hotkeys={active} />
    </div>
  );
}
R10EOF

write apps/web/src/components/algos/LazyEmbeddedPlayer.tsx <<'R10EOF'
"use client";
/* R10-MANAGED: the player (canvas, engine, sandbox code) is loaded only when it is about to scroll into view. */
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { EmbeddedPlayerProps } from "./EmbeddedPlayer";

const Placeholder = () => <div aria-busy aria-label="Loading visualization" className="h-[420px] animate-pulse rounded-2xl bg-foreground/5" />;

const Player = dynamic(() => import("./EmbeddedPlayer").then((m) => m.EmbeddedPlayer), { ssr: false, loading: Placeholder });

export function LazyEmbeddedPlayer(props: EmbeddedPlayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      const id = setTimeout(() => setVisible(true), 0);
      return () => clearTimeout(id);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return <div ref={ref}>{visible ? <Player {...props} /> : <Placeholder />}</div>;
}
R10EOF

write apps/web/src/components/algos/AlgorithmActions.tsx <<'R10EOF'
"use client";
/* R10-MANAGED: the two interactive bits of the algorithm page that are not the player: "Open in the visualizer" and the code tabs. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ForgeInputSpec } from "@algoforge/contracts";
import { visualizer } from "@/components/visualizers/engine/instance";
import { btnPrimary } from "@/components/visualizers/shared/styles";
import { rememberAlgorithm } from "@/lib/assistant/algorithmContext";
import { cancelScheduledForge } from "@/lib/forge/detach";
import { restoreForge } from "@/lib/forge/rerun";
import { useForge } from "@/lib/forge/store";
import { useWorkspace } from "@/lib/workspace/store";

export function OpenInVisualizer({ slug, script, forge }: { slug: string; script: string; forge: { forgeCode: string; inputSpec: ForgeInputSpec; defaultInputs: Record<string, unknown> } | null }) {
  const router = useRouter();
  const open = () => {
    useWorkspace.getState().setSavedVisualization(null);
    rememberAlgorithm(slug, script);
    // The recorded script shows at once; ForgeCode (if any) is then run again so the inputs and the badge are true.
    visualizer.getState().loadScriptText(script);
    cancelScheduledForge();
    if (forge) {
      void restoreForge({ forgeCode: forge.forgeCode, inputSpec: forge.inputSpec, inputs: forge.defaultInputs });
    } else {
      useForge.getState().reset();
      useWorkspace.getState().setForge(null, null);
    }
    router.push("/dashboard?tab=visualizer");
  };
  return (
    <button type="button" className={btnPrimary} onClick={open}>
      Open in the visualizer
    </button>
  );
}

export function CodeTabs({ codes }: { codes: readonly { language: string; code: string }[] }) {
  const [lang, setLang] = useState<string | null>(null);
  const current = codes.find((c) => c.language === lang) ?? codes.find((c) => c.language === "javascript") ?? codes[0];
  if (!current) return null;
  return (
    <div className="overflow-hidden rounded-2xl border border-foreground/10">
      <div role="group" aria-label="Code language" className="flex items-center gap-2 border-b border-foreground/10 px-3 py-2">
        {codes.map((c) => (
          <button
            key={c.language}
            type="button"
            aria-pressed={c.language === current.language}
            onClick={() => setLang(c.language)}
            className={`rounded-md px-2 py-1 font-mono text-xs ${c.language === current.language ? "bg-foreground text-background" : "text-foreground/60 hover:text-foreground"}`}
          >
            {c.language}
          </button>
        ))}
      </div>
      <pre tabIndex={0} aria-label={`${current.language} code`} className="overflow-x-auto p-4 font-mono text-[12.5px] leading-6">
        <code>{current.code}</code>
      </pre>
    </div>
  );
}
R10EOF

write apps/web/src/components/algos/ComplexityChartsInner.tsx <<'R10EOF'
"use client";
/* R10-MANAGED: the chart itself. It reuses ComplexityChart and generateChartData from the dashboard's Analysis module,
 * which is why this file is only ever loaded through next/dynamic (see ComplexityCharts.tsx). */
import { useMemo, useState } from "react";
import type { ComplexityResult } from "@algoforge/contracts";
import { ComplexityChart, generateChartData } from "@/components/DashBoard/Analysis";

export default function ComplexityChartsInner({ complexity }: { complexity: ComplexityResult }) {
  const [tab, setTab] = useState<"time" | "space">("time");
  const model = useMemo(() => generateChartData(complexity), [complexity]);
  return (
    <div>
      <div role="group" aria-label="Chart type" className="mb-3 flex gap-2">
        {(["time", "space"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-md border px-3 py-1 font-mono text-xs ${tab === t ? "border-foreground bg-foreground text-background" : "border-foreground/15 text-foreground/70 hover:text-foreground"}`}
          >
            {t === "time" ? "Time" : "Space"}
          </button>
        ))}
      </div>
      <ComplexityChart model={model} type={tab} />
    </div>
  );
}
R10EOF

write apps/web/src/components/algos/ComplexityCharts.tsx <<'R10EOF'
"use client";
/* R10-MANAGED: the chart is loaded dynamically (recharts and the dashboard module stay out of the page's first load).
 * The complexity values are also written as a table, so the information is there before and without the chart. */
import dynamic from "next/dynamic";
import { toComplexityResult, type ComplexitySummaryValue } from "@/lib/algos/complexity";

const Chart = dynamic(() => import("./ComplexityChartsInner"), {
  ssr: false,
  loading: () => <div aria-busy aria-label="Loading chart" className="h-72 animate-pulse rounded-lg bg-foreground/5" />,
});

export function ComplexityCharts({ summary }: { summary: ComplexitySummaryValue | null }) {
  const complexity = toComplexityResult(summary);
  return (
    <div>
      {summary && (
        <dl className="mb-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {([["Best", summary.timeBest], ["Average", summary.timeAverage], ["Worst", summary.timeWorst], ["Space", summary.space]] as const).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-foreground/10 px-3 py-2">
              <dt className="text-xs text-foreground/50">{k}</dt>
              <dd className="font-mono">{v ?? "–"}</dd>
            </div>
          ))}
        </dl>
      )}
      {complexity ? (
        <figure aria-label="Growth of time and space with input size">
          <Chart complexity={complexity} />
          <figcaption className="mt-2 text-xs text-foreground/50">
            Illustrative growth curves for an input of size n. They show how the cost grows, not measured running times.
          </figcaption>
        </figure>
      ) : (
        <p role="note" className="text-sm text-foreground/60">
          A growth chart needs the best, average and worst time and the space complexity. This algorithm does not list all four yet.
        </p>
      )}
    </div>
  );
}
R10EOF

write apps/web/src/components/algos/AlgorithmContent.tsx <<'R10EOF'
/* R10-MANAGED: the lesson content of an algorithm, as small server-safe sections. Optional content that is empty renders nothing.
 * Markdown goes through the existing Markdown component: React elements only, safe links, no raw HTML. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { AlgorithmContent } from "@algoforge/contracts";
import { Markdown } from "@/components/DashBoard/Markdown";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="mb-3 text-xl font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function AlgorithmOverview({ text }: { text: string }) {
  return (
    <Section id="overview" title="Overview">
      <p className="max-w-prose leading-relaxed text-foreground/80">{text}</p>
    </Section>
  );
}

export function AlgorithmExplanation({ markdown }: { markdown: string }) {
  return (
    <Section id="how-it-works" title="How it works">
      <div className="max-w-prose text-[15px] leading-relaxed text-foreground/80">
        <Markdown source={markdown} />
      </div>
    </Section>
  );
}

export function AlgorithmPseudocode({ text }: { text: string }) {
  return (
    <Section id="pseudocode" title="Pseudocode">
      <pre tabIndex={0} aria-label="Pseudocode" className="overflow-x-auto whitespace-pre rounded-2xl border border-foreground/10 p-4 font-mono text-[12.5px] leading-6">
        <code>{text}</code>
      </pre>
    </Section>
  );
}

function BulletSection({ id, title, items }: { id: string; title: string; items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <Section id={id} title={title}>
      <ul className="max-w-prose list-disc space-y-1.5 pl-5 text-foreground/80">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </Section>
  );
}

export const AlgorithmUseCases = ({ items }: { items: readonly string[] }) => <BulletSection id="use-cases" title="Use cases" items={items} />;
export const AlgorithmPitfalls = ({ items }: { items: readonly string[] }) => <BulletSection id="pitfalls" title="Common pitfalls" items={items} />;

export function AlgorithmVariants({ variants }: { variants: AlgorithmContent["variants"] }) {
  if (variants.length === 0) return null;
  return (
    <Section id="variants" title="Variants">
      <dl className="max-w-prose space-y-3">
        {variants.map((v) => (
          <div key={v.name}>
            <dt className="font-medium">{v.name}</dt>
            <dd className="text-foreground/70">{v.note}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

/** Links to other algorithms. Only slugs that are really published (present in `known`) become links: no broken links. */
export function AlgorithmLinks({ id, title, slugs, known }: { id: string; title: string; slugs: readonly string[]; known: ReadonlyMap<string, string> }) {
  const visible = slugs.filter((s) => known.has(s));
  if (visible.length === 0) return null;
  return (
    <Section id={id} title={title}>
      <ul className="flex flex-wrap gap-2">
        {visible.map((slug) => (
          <li key={slug}>
            <Link href={`/algos/${encodeURIComponent(slug)}`} className="inline-block rounded-full border border-foreground/15 px-3 py-1 text-sm hover:border-accent/50 hover:text-foreground">
              {known.get(slug)}
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
R10EOF

write apps/web/src/components/algos/AlgorithmCatalog.tsx <<'R10EOF'
"use client";
/* R10-MANAGED: the interactive catalog (search, filters, load more). Moved out of the page, behaviour unchanged.
 * The server page puts the first page of results in the React Query cache, so they are in the HTML and not fetched again. */
import Link from "next/link";
import { useState } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { QueryBoundary, useAlgorithmCatalog, useCategories } from "@/lib/query";
import { btn, inputCls } from "@/components/visualizers/shared/styles";

const DIFFICULTIES = ["beginner", "intermediate", "advanced"] as const;
type Difficulty = (typeof DIFFICULTIES)[number];

/** The page size the server page prefetches. It must match the initial query below, or the cache key would differ. */
export const CATALOG_PAGE_SIZE = 12;

export function AlgorithmCatalog() {
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [difficulty, setDifficulty] = useState<"" | Difficulty>("");
  const term = useDebouncedValue(q.trim(), 250);
  const categories = useCategories();
  const catalog = useAlgorithmCatalog({
    limit: CATALOG_PAGE_SIZE,
    ...(term ? { q: term } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(difficulty ? { difficulty } : {}),
  });
  const items = catalog.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <div className="mb-6 flex flex-wrap gap-3">
        <label className="sr-only" htmlFor="alg-q">Search algorithms</label>
        <input id="alg-q" className={`${inputCls} max-w-xs`} placeholder="Search by name or topic" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} />
        <label className="sr-only" htmlFor="alg-cat">Category</label>
        <select id="alg-cat" className={`${inputCls} w-auto`} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">All categories</option>
          {(categories.data?.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="alg-diff">Difficulty</label>
        <select id="alg-diff" className={`${inputCls} w-auto`} value={difficulty} onChange={(e) => setDifficulty(e.target.value as "" | Difficulty)}>
          <option value="">Any difficulty</option>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      </div>

      <QueryBoundary query={catalog} loadingLabel="Loading algorithms…">
        {items.length === 0 ? (
          <p className="py-10 text-center text-foreground/60">No algorithms match. Try fewer filters.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {items.map((a) => (
              <li key={a.id}>
                <Link href={`/algos/${a.slug}`} className="flex h-full flex-col gap-2 rounded-2xl border border-foreground/10 bg-foreground/[.03] p-5 transition hover:border-accent/40">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold">{a.name}</h2>
                    <span className="rounded-full border border-foreground/15 px-2 py-0.5 font-mono text-[11px] uppercase text-foreground/60">{a.difficulty}</span>
                  </div>
                  <p className="text-sm text-foreground/60">{a.description}</p>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-xs text-foreground/50">
                    <span>{a.categoryLabel}</span>
                    {a.complexity?.timeAverage && <span className="font-mono">· {a.complexity.timeAverage}</span>}
                    {a.tags.slice(0, 3).map((t) => (
                      <span key={t.id}>#{t.label}</span>
                    ))}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {catalog.hasNextPage && (
          <div className="mt-8 text-center">
            <button type="button" className={btn} onClick={() => void catalog.fetchNextPage()} disabled={catalog.isFetchingNextPage}>
              {catalog.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </QueryBoundary>
    </>
  );
}
R10EOF

# ───────────────────────── 8. Web: pages ─────────────────────────
write apps/web/src/app/algos/page.tsx <<'R10EOF'
/* R10-MANAGED: a server component. The first page of algorithms is fetched here (cached five minutes) and handed to React Query,
 * so it is in the HTML; search, filters and "load more" stay interactive in <AlgorithmCatalog />. */
import type { Metadata } from "next";
import Link from "next/link";
import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { PageShell } from "@/components/site/PageShell";
import { AlgorithmCatalog, CATALOG_PAGE_SIZE } from "@/components/algos/AlgorithmCatalog";
import { createQueryClient } from "@/lib/query/queryClient";
import { queryKeys } from "@/lib/query/keys";
import { fetchAlgorithmPage, fetchCategories } from "@/lib/server/api";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Algorithms · AlgoForge",
  description: "Browse sorting, searching and graph algorithms. Pick one and watch it run, step by step.",
  alternates: { canonical: "/algos" },
};

export default async function AlgorithmsPage() {
  const [first, categories] = await Promise.all([fetchAlgorithmPage({ limit: CATALOG_PAGE_SIZE }), fetchCategories()]);
  const queryClient = createQueryClient();
  // Same keys and shapes as the client hooks (useAlgorithmCatalog / useCategories). On a failure nothing is set and the client fetches as before.
  if (first.kind === "ok") queryClient.setQueryData(queryKeys.algorithmCatalog({ limit: CATALOG_PAGE_SIZE }), { pages: [first.data], pageParams: [undefined] });
  if (categories.kind === "ok") queryClient.setQueryData(queryKeys.categories(), categories.data);

  return (
    <PageShell wide>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Algorithms</h1>
      <p className="mb-2 text-foreground/60">Pick one and watch it run, step by step.</p>
      <p className="mb-6 text-sm">
        <Link href="/learn" className="text-accent underline underline-offset-2">Follow a learning path</Link>
      </p>
      <HydrationBoundary state={dehydrate(queryClient)}>
        <AlgorithmCatalog />
      </HydrationBoundary>
    </PageShell>
  );
}
R10EOF

write "apps/web/src/app/algos/[slug]/not-found.tsx" <<'R10EOF'
/* R10-MANAGED */
import Link from "next/link";
import { PageShell } from "@/components/site/PageShell";
import { btn } from "@/components/visualizers/shared/styles";

export default function AlgorithmNotFound() {
  return (
    <PageShell>
      <h1 className="mb-2 text-2xl font-bold">Algorithm not found</h1>
      <p className="mb-4 text-foreground/60">It may have been removed, or it is not published.</p>
      <Link href="/algos" className={btn}>Back to the catalog</Link>
    </PageShell>
  );
}
R10EOF

write "apps/web/src/app/algos/[slug]/page.tsx" <<'R10EOF'
/* R10-MANAGED: a server component with real metadata, JSON-LD, ISR (five minutes) and static params for the published slugs.
 * If the API is down at build time the list of params is empty and pages are generated on first request instead. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/site/PageShell";
import { CodeTabs, OpenInVisualizer } from "@/components/algos/AlgorithmActions";
import {
  AlgorithmExplanation,
  AlgorithmLinks,
  AlgorithmOverview,
  AlgorithmPitfalls,
  AlgorithmPseudocode,
  AlgorithmUseCases,
  AlgorithmVariants,
} from "@/components/algos/AlgorithmContent";
import { ComplexityCharts } from "@/components/algos/ComplexityCharts";
import { LazyEmbeddedPlayer } from "@/components/algos/LazyEmbeddedPlayer";
import { algorithmJsonLd, algorithmMetadata, serializeJsonLd } from "@/lib/seo";
import { fetchAlgorithm, fetchAllPublished, isSlug } from "@/lib/server/api";

export const revalidate = 300;

type Params = Promise<{ slug: string }>;

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return (await fetchAllPublished()).map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const missing: Metadata = { title: "Algorithm not found · AlgoForge", robots: { index: false, follow: false } };
  if (!isSlug(slug)) return missing;
  const result = await fetchAlgorithm(slug);
  return result.kind === "ok" ? algorithmMetadata(result.data) : missing;
}

export default async function AlgorithmPage({ params }: { params: Params }) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();
  const [result, published] = await Promise.all([fetchAlgorithm(slug), fetchAllPublished()]);
  if (result.kind === "notfound") notFound();
  // An unreachable API must not be cached as a page: throwing keeps the last good page during revalidation.
  if (result.kind === "error") throw new Error(`Could not load the algorithm: ${result.message}`);

  const a = result.data;
  const known = new Map(published.map((x) => [x.slug, x.name] as const));
  const forge = a.forgeCode && a.inputSpec && a.defaultInputs ? { forgeCode: a.forgeCode, inputSpec: a.inputSpec, defaultInputs: a.defaultInputs } : null;
  const c = a.content ?? null;

  return (
    <PageShell wide>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(algorithmJsonLd(a)) }} />

      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-foreground/60">
        <Link href="/algos" className="hover:text-foreground">Algorithms</Link>
        <span aria-hidden className="mx-2">/</span>
        <span aria-current="page">{a.name}</span>
      </nav>

      <header>
        <p className="mb-1 font-mono text-xs uppercase tracking-widest text-foreground/50">{a.categoryLabel} · {a.difficulty}</p>
        <h1 className="mb-3 text-3xl font-bold tracking-tight">{a.name}</h1>
        <p className="mb-4 max-w-prose text-foreground/70">{a.description}</p>
        <div className="mb-4 flex flex-wrap gap-2 text-xs text-foreground/60">
          {a.tags.map((t) => (
            <span key={t.id} className="rounded-full border border-foreground/15 px-2 py-0.5">#{t.label}</span>
          ))}
        </div>
        {a.script && <OpenInVisualizer slug={a.slug} script={a.script} forge={forge} />}
      </header>

      <section aria-labelledby="visualization" className="mt-8">
        <h2 id="visualization" className="sr-only">Visualization</h2>
        <LazyEmbeddedPlayer script={a.script} title={a.name} forge={forge} />
      </section>

      {c && <AlgorithmOverview text={c.overview} />}
      {c && <AlgorithmExplanation markdown={c.howItWorks} />}
      {c && <AlgorithmPseudocode text={c.pseudocode} />}

      <section aria-labelledby="complexity" className="mt-10">
        <h2 id="complexity" className="mb-3 text-xl font-semibold tracking-tight">Complexity</h2>
        <ComplexityCharts summary={a.complexity} />
      </section>

      {c && <AlgorithmUseCases items={c.useCases} />}
      {c && <AlgorithmPitfalls items={c.pitfalls} />}
      {c && <AlgorithmVariants variants={c.variants} />}
      {c && <AlgorithmLinks id="prerequisites" title="Prerequisites" slugs={c.prerequisites} known={known} />}
      {c && <AlgorithmLinks id="related" title="Related algorithms" slugs={c.relatedSlugs} known={known} />}

      {a.displayCodes.length > 0 && (
        <section aria-labelledby="code" className="mt-10">
          <h2 id="code" className="mb-3 text-xl font-semibold tracking-tight">Code</h2>
          <CodeTabs codes={a.displayCodes} />
        </section>
      )}
    </PageShell>
  );
}
R10EOF

write apps/web/src/app/algos/compare/page.tsx <<'R10EOF'
/* R10-MANAGED: /algos/compare?a=<slug>&b=<slug>. Two independent embedded players and a table of the real values.
 * Not indexed (there would be endless combinations). The picker is a plain GET form, so it works without JavaScript. */
import type { Metadata } from "next";
import Link from "next/link";
import type { AlgorithmDetailResponse } from "@algoforge/contracts";
import { PageShell } from "@/components/site/PageShell";
import { LazyEmbeddedPlayer } from "@/components/algos/LazyEmbeddedPlayer";
import { btn, btnPrimary, inputCls } from "@/components/visualizers/shared/styles";
import { comparisonRows, parseCompareParams } from "@/lib/compare";
import { fetchAlgorithm, fetchAllPublished, type Fetched } from "@/lib/server/api";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Compare algorithms · AlgoForge",
  description: "Compare two algorithms side by side: complexity and a step-by-step visualization of each.",
  alternates: { canonical: "/algos/compare" },
  robots: { index: false, follow: true },
};

function unavailable(slug: string, r: Fetched<AlgorithmDetailResponse>): string | null {
  if (r.kind === "ok") return null;
  return r.kind === "notfound" ? `"${slug}" was not found, or it is not published.` : `"${slug}" could not be loaded right now. Try again in a moment.`;
}

export default async function ComparePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const parsed = parseCompareParams({ a: raw.a, b: raw.b });
  const published = await fetchAllPublished();

  let problem: string | null = parsed.ok || parsed.reason === "none" ? null : parsed.message;
  let pair: [AlgorithmDetailResponse, AlgorithmDetailResponse] | null = null;
  if (parsed.ok) {
    const [ra, rb] = await Promise.all([fetchAlgorithm(parsed.a), fetchAlgorithm(parsed.b)]);
    problem = unavailable(parsed.a, ra) ?? unavailable(parsed.b, rb);
    if (ra.kind === "ok" && rb.kind === "ok") pair = [ra.data, rb.data];
  }
  const selected = { a: parsed.a ?? "", b: parsed.b ?? "" };

  return (
    <PageShell wide>
      <Link href="/algos" className="mb-4 inline-block text-sm text-foreground/60 hover:text-foreground">← All algorithms</Link>
      <h1 className="mb-2 text-3xl font-bold tracking-tight">Compare algorithms</h1>

      <form method="get" action="/algos/compare" className="mb-6 flex flex-wrap items-end gap-3">
        {(["a", "b"] as const).map((name) => (
          <div key={name} className="flex flex-col gap-1">
            <label htmlFor={`cmp-${name}`} className="text-xs text-foreground/60">{name === "a" ? "First algorithm" : "Second algorithm"}</label>
            <select id={`cmp-${name}`} name={name} defaultValue={selected[name]} className={`${inputCls} w-56`}>
              <option value="">Choose…</option>
              {published.map((x) => (
                <option key={x.slug} value={x.slug}>{x.name}</option>
              ))}
            </select>
          </div>
        ))}
        <button type="submit" className={btnPrimary}>Compare</button>
      </form>

      {problem && (
        <p role="alert" className="mb-6 rounded-2xl border border-foreground/10 p-4 text-sm text-foreground/80">{problem}</p>
      )}

      {pair && (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            {pair.map((a) => (
              <section key={a.slug} aria-labelledby={`cmp-h-${a.slug}`} className="min-w-0">
                <h2 id={`cmp-h-${a.slug}`} className="mb-1 text-xl font-semibold">{a.name}</h2>
                <p className="mb-3 text-sm text-foreground/60">{a.description}</p>
                <LazyEmbeddedPlayer script={a.script} title={a.name} forge={null} />
                <Link href={`/algos/${encodeURIComponent(a.slug)}`} className={`${btn} mt-3 inline-flex`}>Open {a.name}</Link>
              </section>
            ))}
          </div>

          <section aria-labelledby="cmp-table" className="mt-10">
            <h2 id="cmp-table" className="mb-3 text-xl font-semibold tracking-tight">Side by side</h2>
            <div className="overflow-x-auto rounded-2xl border border-foreground/10">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <caption className="sr-only">Complexity and details of {pair[0].name} and {pair[1].name}</caption>
                <thead>
                  <tr className="border-b border-foreground/10">
                    <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Property</span></th>
                    <th scope="col" className="px-4 py-3 font-medium">{pair[0].name}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{pair[1].name}</th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows(pair[0], pair[1]).map((row) => (
                    <tr key={row.label} className="border-b border-foreground/10 last:border-0">
                      <th scope="row" className="px-4 py-3 font-normal text-foreground/60">{row.label}</th>
                      <td className="px-4 py-3 font-mono">{row.a}</td>
                      <td className="px-4 py-3 font-mono">{row.b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </PageShell>
  );
}
R10EOF

write apps/web/src/app/learn/page.tsx <<'R10EOF'
/* R10-MANAGED: published learning paths. */
import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/site/PageShell";
import { fetchPaths } from "@/lib/server/api";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Learning paths · AlgoForge",
  description: "Follow an ordered path of algorithms, each with an interactive step-by-step visualization.",
  alternates: { canonical: "/learn" },
};

export default async function LearnPage() {
  const result = await fetchPaths();
  if (result.kind === "error") throw new Error(`Could not load the learning paths: ${result.message}`);
  const paths = result.kind === "ok" ? result.data.data : [];
  return (
    <PageShell wide>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Learning paths</h1>
      <p className="mb-6 text-foreground/60">An order to learn things in, one algorithm at a time.</p>
      {paths.length === 0 ? (
        <p className="py-10 text-center text-foreground/60">No learning paths yet.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {paths.map((p) => (
            <li key={p.id}>
              <Link href={`/learn/${encodeURIComponent(p.slug)}`} className="flex h-full flex-col gap-2 rounded-2xl border border-foreground/10 bg-foreground/[.03] p-5 transition hover:border-accent/40">
                <h2 className="text-lg font-semibold">{p.title}</h2>
                <p className="text-sm text-foreground/60">{p.description}</p>
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-xs text-foreground/50">
                  <span>{p.algorithmCount} {p.algorithmCount === 1 ? "algorithm" : "algorithms"}</span>
                  {p.categories.map((c) => (
                    <span key={c.id}>· {c.label}</span>
                  ))}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
R10EOF

write "apps/web/src/app/learn/[slug]/page.tsx" <<'R10EOF'
/* R10-MANAGED: one learning path: its algorithms in order, with links to each lesson. The order is the path's own; nothing else is implied. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/site/PageShell";
import { fetchPath, fetchPublishedPaths, isSlug } from "@/lib/server/api";

export const revalidate = 300;

type Params = Promise<{ slug: string }>;

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return (await fetchPublishedPaths()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const missing: Metadata = { title: "Learning path not found · AlgoForge", robots: { index: false, follow: false } };
  if (!isSlug(slug)) return missing;
  const r = await fetchPath(slug);
  if (r.kind !== "ok") return missing;
  const title = `${r.data.title}: a learning path · AlgoForge`;
  return {
    title,
    description: r.data.description,
    alternates: { canonical: `/learn/${encodeURIComponent(slug)}` },
    openGraph: { title, description: r.data.description, type: "article", url: `/learn/${encodeURIComponent(slug)}` },
    twitter: { card: "summary", title, description: r.data.description },
  };
}

export default async function LearningPathPage({ params }: { params: Params }) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();
  const r = await fetchPath(slug);
  if (r.kind === "notfound") notFound();
  if (r.kind === "error") throw new Error(`Could not load the learning path: ${r.message}`);
  const path = r.data;

  return (
    <PageShell wide>
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-foreground/60">
        <Link href="/learn" className="hover:text-foreground">Learning paths</Link>
        <span aria-hidden className="mx-2">/</span>
        <span aria-current="page">{path.title}</span>
      </nav>
      <h1 className="mb-2 text-3xl font-bold tracking-tight">{path.title}</h1>
      <p className="mb-8 max-w-prose text-foreground/70">{path.description}</p>

      <ol className="flex flex-col gap-4">
        {path.items.map((item, i) => {
          const next = path.items[i + 1];
          return (
            <li key={item.id} className="rounded-2xl border border-foreground/10 p-5">
              <div className="flex items-start gap-4">
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-foreground/20 font-mono text-sm">{item.position}</span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold">
                    <Link href={`/algos/${encodeURIComponent(item.slug)}`} className="hover:text-accent">
                      <span className="sr-only">Step {item.position}: </span>{item.name}
                    </Link>
                  </h2>
                  <p className="mb-1 font-mono text-xs uppercase tracking-widest text-foreground/50">
                    {item.categoryLabel} · {item.difficulty}
                    {item.complexity?.timeAverage ? ` · ${item.complexity.timeAverage}` : ""}
                  </p>
                  <p className="text-sm text-foreground/70">{item.description}</p>
                  {item.note && <p className="mt-2 text-sm text-foreground/60">{item.note}</p>}
                  <div className="mt-3 flex flex-wrap gap-4 text-sm">
                    <Link href={`/algos/${encodeURIComponent(item.slug)}`} className="text-accent underline underline-offset-2">Watch it run</Link>
                    {next && (
                      <Link href={`/algos/compare?a=${encodeURIComponent(item.slug)}&b=${encodeURIComponent(next.slug)}`} className="text-foreground/60 underline underline-offset-2 hover:text-foreground">
                        Compare with {next.name}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </PageShell>
  );
}
R10EOF

write apps/web/src/app/sitemap.ts <<'R10EOF'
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
R10EOF

write apps/web/src/app/robots.ts <<'R10EOF'
/* R10-MANAGED: the library, algorithm pages and learning paths are open to crawlers; the app, admin and API are not. */
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/siteUrl";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/api/", "/s/", "/visualizer"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
R10EOF

# ───────────────────────── 9. Web tests ─────────────────────────
write apps/web/src/lib/server/api.test.ts <<'R10EOF'
// @vitest-environment node
/* R10-MANAGED: the server-side API reader is anonymous, validates slugs, tells 404 from failure, and never throws. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAlgorithm, fetchAllPublished, isSlug } from "./api";

const detail = {
  id: "i", slug: "binary-search", name: "Binary Search", description: "d", difficulty: "beginner", categoryId: "searching", categoryLabel: "Searching",
  isPublished: true, complexity: null, displayCode: null, displayCodes: [], tags: [], script: null, scriptVersion: 1,
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("server api", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts only kebab-case slugs", () => {
    expect(isSlug("binary-search")).toBe(true);
    for (const bad of ["", "A", "a b", "../x", "a/b", 5, null]) expect(isSlug(bad)).toBe(false);
  });
  it("does not even call the API for an invalid slug", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await fetchAlgorithm("../etc")).toEqual({ kind: "notfound" });
    expect(f).not.toHaveBeenCalled();
  });
  it("returns the algorithm, caches for 300 s and sends no credentials", async () => {
    const f = vi.fn(async () => json(detail));
    vi.stubGlobal("fetch", f);
    const r = await fetchAlgorithm("binary-search");
    expect(r).toMatchObject({ kind: "ok", data: { slug: "binary-search" } });
    const init = (f.mock.calls[0] as unknown as [string, RequestInit & { next?: { revalidate: number } }])[1];
    expect(init.next?.revalidate).toBe(300);
    expect(init.credentials).toBeUndefined();
  });
  it("tells a 404 from a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 404)));
    expect(await fetchAlgorithm("x")).toEqual({ kind: "notfound" });
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 500)));
    expect(await fetchAlgorithm("x")).toMatchObject({ kind: "error" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await fetchAlgorithm("x")).toMatchObject({ kind: "error", message: "down" });
  });
  it("an unreachable API gives an empty list instead of throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await fetchAllPublished()).toEqual([]);
  });
  it("follows the cursor through every page", async () => {
    const summary = (slug: string) => ({ id: slug, slug, name: slug, description: "d", categoryId: "c", categoryLabel: "C", difficulty: "beginner", complexity: null, tags: [] });
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [summary("a")], meta: { hasMore: true, nextCursor: "cur" } }))
      .mockResolvedValueOnce(json({ data: [summary("b")], meta: { hasMore: false, nextCursor: null } }));
    vi.stubGlobal("fetch", f);
    expect((await fetchAllPublished()).map((a) => a.slug)).toEqual(["a", "b"]);
    expect(String(f.mock.calls[1][0])).toContain("cursor=cur");
  });
});
R10EOF

write apps/web/src/lib/seo.test.ts <<'R10EOF'
/* R10-MANAGED: metadata is unique and correct; JSON-LD matches the page and is escaped. */
import { describe, expect, it } from "vitest";
import { algorithmJsonLd, algorithmMetadata, serializeJsonLd } from "./seo";

const base = { slug: "binary-search", name: "Binary Search", description: "Halves a sorted array.", difficulty: "beginner" as const, tags: [{ id: "t", label: "searching" }], script: "[]", complexity: { timeBest: "O(1)", timeAverage: "O(log n)", timeWorst: "O(log n)", space: "O(1)" } };
const other = { ...base, slug: "bubble-sort", name: "Bubble Sort", description: "Swaps neighbours.", complexity: { timeBest: "O(n)", timeAverage: "O(n^2)", timeWorst: "O(n^2)", space: "O(1)" } };
const field = (m: ReturnType<typeof algorithmMetadata>, key: "title" | "description") => String(m[key]);

describe("algorithmMetadata", () => {
  it("is different for every algorithm and never empty", () => {
    const a = algorithmMetadata(base);
    const b = algorithmMetadata(other);
    expect(field(a, "title")).not.toBe(field(b, "title"));
    expect(field(a, "description")).not.toBe(field(b, "description"));
    expect(field(a, "title")).toContain("Binary Search");
    expect(field(a, "description")).toContain("O(log n)");
  });
  it("has a canonical path, Open Graph and Twitter data", () => {
    const m = algorithmMetadata(base);
    expect((m.alternates as { canonical: string }).canonical).toBe("/algos/binary-search");
    expect((m.openGraph as { type: string; title: string }).type).toBe("article");
    expect((m.openGraph as { title: string }).title).toBe(field(m, "title"));
    expect((m.twitter as { card: string }).card).toBe("summary");
  });
  it("falls back to the plain description without complexity", () => {
    expect(field(algorithmMetadata({ ...base, complexity: null }), "description")).toBe(base.description);
  });
});

describe("algorithmJsonLd", () => {
  it("is a LearningResource whose fields match the page", () => {
    const ld = algorithmJsonLd(base);
    expect(ld).toMatchObject({ "@type": "LearningResource", name: "Binary Search", description: base.description, educationalLevel: "Beginner", keywords: "searching" });
    expect(String(ld.url)).toMatch(/\/algos\/binary-search$/);
    expect(ld.learningResourceType).toBe("Interactive visualization");
  });
  it("does not claim a visualization the page does not have, and invents no keywords", () => {
    const ld = algorithmJsonLd({ ...base, script: null, tags: [] });
    expect(ld.learningResourceType).toBe("Algorithm explanation");
    expect("keywords" in ld).toBe(false);
  });
  it("escapes everything that could close the script element", () => {
    const text = serializeJsonLd({ name: "</script><script>alert(1)</script>\u2028" });
    expect(text).not.toContain("<");
    expect(text).not.toContain("\u2028");
    expect(JSON.parse(text).name).toContain("</script>");
  });
});
R10EOF

write apps/web/src/lib/compare.test.ts <<'R10EOF'
/* R10-MANAGED */
import { describe, expect, it } from "vitest";
import type { AlgorithmDetailResponse } from "@algoforge/contracts";
import { comparisonRows, parseCompareParams } from "./compare";

describe("parseCompareParams", () => {
  it("accepts two different valid slugs", () => {
    expect(parseCompareParams({ a: "bubble-sort", b: "merge-sort" })).toEqual({ ok: true, a: "bubble-sort", b: "merge-sort" });
    expect(parseCompareParams({ a: ["x", "y"], b: " z " })).toEqual({ ok: true, a: "x", b: "z" });
  });
  it("handles a missing a, a missing b, nothing, bad slugs and the same slug", () => {
    expect(parseCompareParams({ b: "x" })).toMatchObject({ ok: false, reason: "missing", b: "x" });
    expect(parseCompareParams({ a: "x" })).toMatchObject({ ok: false, reason: "missing", a: "x" });
    expect(parseCompareParams({})).toMatchObject({ ok: false, reason: "none" });
    expect(parseCompareParams({ a: "Not Valid", b: "x" })).toMatchObject({ ok: false, reason: "invalid" });
    expect(parseCompareParams({ a: "../x", b: "y" })).toMatchObject({ ok: false, reason: "invalid" });
    expect(parseCompareParams({ a: "x", b: "x" })).toMatchObject({ ok: false, reason: "same" });
  });
});

const alg = (over: Partial<AlgorithmDetailResponse>): AlgorithmDetailResponse => ({
  id: "i", slug: "s", name: "N", description: "d", difficulty: "beginner", categoryId: "c", categoryLabel: "Sorting", isPublished: true,
  complexity: { timeBest: "O(n)", timeAverage: "O(n^2)", timeWorst: "O(n^2)", space: "O(1)" }, displayCode: null, displayCodes: [], tags: [], script: null, scriptVersion: 1, ...over,
});

describe("comparisonRows", () => {
  it("uses the real values of both algorithms", () => {
    const rows = comparisonRows(alg({}), alg({ categoryLabel: "Searching", difficulty: "advanced", complexity: { timeBest: "O(1)", timeAverage: "O(log n)", timeWorst: "O(log n)", space: "O(n)" } }));
    const get = (label: string) => rows.find((r) => r.label === label);
    expect(get("Category")).toMatchObject({ a: "Sorting", b: "Searching" });
    expect(get("Time, average case")).toMatchObject({ a: "O(n^2)", b: "O(log n)" });
    expect(get("Space")).toMatchObject({ a: "O(1)", b: "O(n)" });
  });
  it("shows a dash, not an invented value, when complexity is missing", () => {
    const rows = comparisonRows(alg({ complexity: null }), alg({}));
    expect(rows.find((r) => r.label === "Time, best case")).toMatchObject({ a: "–", b: "O(n)" });
  });
});
R10EOF

write apps/web/src/lib/algos/complexity.test.ts <<'R10EOF'
/* R10-MANAGED: charts are drawn only from complete data, and unknown growth rates are reported, not guessed. */
import { describe, expect, it } from "vitest";
import { growthFor } from "@/lib/complexity";
import { toComplexityResult } from "./complexity";

describe("toComplexityResult", () => {
  it("maps a complete summary", () => {
    expect(toComplexityResult({ timeBest: "O(1)", timeAverage: "O(n)", timeWorst: "O(n)", space: "O(1)" })).toEqual({ time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" });
  });
  it("returns null for null or any missing value", () => {
    expect(toComplexityResult(null)).toBeNull();
    expect(toComplexityResult({ timeBest: null, timeAverage: "O(n)", timeWorst: "O(n)", space: "O(1)" })).toBeNull();
    expect(toComplexityResult({ timeBest: "O(1)", timeAverage: "O(n)", timeWorst: "O(n)", space: null })).toBeNull();
  });
});

describe("growthFor (the helper behind the chart)", () => {
  it("knows the common classes and returns null for unknown text", () => {
    for (const ok of ["O(1)", "O(log n)", "O(n)", "O(n log n)", "O(n^2)", "O(V + E)"]) expect(growthFor(ok), ok).not.toBeNull();
    for (const unknown of ["O(sqrt(n) * k!)", "fast", ""]) expect(growthFor(unknown), unknown).toBeNull();
  });
});
R10EOF

write apps/web/src/components/algos/AlgorithmContent.test.ts <<'R10EOF'
/* R10-MANAGED: content sections render the data, keep formatting, stay safe and tolerate missing optional parts. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AlgorithmExplanation,
  AlgorithmLinks,
  AlgorithmOverview,
  AlgorithmPitfalls,
  AlgorithmPseudocode,
  AlgorithmUseCases,
  AlgorithmVariants,
} from "./AlgorithmContent";

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("AlgorithmContent", () => {
  it("renders the overview under a heading", () => {
    const out = html(createElement(AlgorithmOverview, { text: "What it does." }));
    expect(out).toContain("What it does.");
    expect(out).toContain("<h2");
  });
  it("renders the explanation as Markdown, safely", () => {
    const md = "1. First **step**\n2. Second\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1)) and [good](https://example.com)";
    const out = html(createElement(AlgorithmExplanation, { markdown: md }));
    expect(out).toContain("<strong>step</strong>");
    expect(out).not.toContain("<script");
    expect(out).toContain("&lt;script&gt;");
    expect(out).not.toContain('href="javascript:');
    expect(out).toContain('href="https://example.com/"');
  });
  it("keeps the line breaks and indentation of the pseudocode", () => {
    const out = html(createElement(AlgorithmPseudocode, { text: "procedure f(A)\n  return A" }));
    expect(out).toContain("<pre");
    expect(out).toContain("procedure f(A)\n  return A");
  });
  it("renders lists and variants, and nothing for empty optional parts", () => {
    expect(html(createElement(AlgorithmUseCases, { items: ["A use"] }))).toContain("A use");
    expect(html(createElement(AlgorithmPitfalls, { items: ["A pitfall"] }))).toContain("A pitfall");
    expect(html(createElement(AlgorithmVariants, { variants: [{ name: "Lower bound", note: "First match." }] }))).toContain("Lower bound");
    expect(html(createElement(AlgorithmUseCases, { items: [] }))).toBe("");
    expect(html(createElement(AlgorithmVariants, { variants: [] }))).toBe("");
  });
  it("links only to algorithms that are published, so no link is broken", () => {
    const known = new Map([["binary-search", "Binary Search"]]);
    const out = html(createElement(AlgorithmLinks, { id: "related", title: "Related algorithms", slugs: ["binary-search", "unpublished-one"], known }));
    expect(out).toContain('href="/algos/binary-search"');
    expect(out).toContain("Binary Search");
    expect(out).not.toContain("unpublished-one");
    expect(html(createElement(AlgorithmLinks, { id: "p", title: "P", slugs: ["nope"], known }))).toBe("");
    expect(html(createElement(AlgorithmLinks, { id: "p", title: "P", slugs: [], known }))).toBe("");
  });
});
R10EOF

write apps/web/src/components/algos/EmbeddedPlayer.test.ts <<'R10EOF'
/* R10-MANAGED: every player has a private store, loads the recorded script, works without any provider (no sign-in),
 * survives a broken script, and cleans up. The canvas and the controls are replaced by stubs: this tests the player's own logic. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ chrome: [] as Record<string, unknown>[], panel: [] as Record<string, unknown>[], saveScript: vi.fn(() => true), runForge: vi.fn() }));
vi.mock("@/components/visualizers/canvas", () => ({ VisualizerCanvas: () => null }));
vi.mock("@/components/visualizers/ui/PlayerChrome", () => ({
  PlayerChrome: (props: Record<string, unknown>) => {
    m.chrome.push(props);
    return null;
  },
}));
vi.mock("@/components/visualizers/ui/InputPanel", () => ({
  InputPanel: (props: Record<string, unknown>) => {
    m.panel.push(props);
    return null;
  },
}));
vi.mock("@/components/visualizers/script/storage", () => ({ saveScript: m.saveScript, loadScript: () => null, SCRIPT_KEY: "test" }));
vi.mock("@/lib/forge/sandbox", () => ({ runForge: m.runForge }));

import type { ForgeInputSpec } from "@algoforge/contracts";
import type { StoreApi } from "zustand/vanilla";
import type { VisualizerStore } from "@/components/visualizers/engine/store";
import { EmbeddedPlayer, type EmbeddedPlayerProps } from "./EmbeddedPlayer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] }, { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 }]);
const B = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [9, 8] }]);
const SPEC: ForgeInputSpec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 1, maxLength: 6, min: 0, max: 99, default: [3, 1, 2] }];

const roots: { root: Root; el: HTMLElement }[] = [];
async function mount(props: EmbeddedPlayerProps) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  await act(async () => root.render(createElement(EmbeddedPlayer, props)));
  return { el, root };
}
const storeOf = (i = -1) => m.chrome.at(i)!.store as StoreApi<VisualizerStore>;

describe("EmbeddedPlayer", () => {
  beforeEach(() => {
    m.chrome.length = 0;
    m.panel.length = 0;
    vi.clearAllMocks();
  });
  afterEach(async () => {
    for (const r of roots.splice(0)) {
      await act(async () => r.root.unmount());
      r.el.remove();
    }
  });

  it("creates a private store and loads the recorded script through loadScriptText, without persisting it", async () => {
    await mount({ script: A, title: "T" });
    const s = storeOf().getState();
    expect(s.scriptText).toBe(A);
    expect(s.compiled?.frames.length).toBe(2);
    expect(m.saveScript).not.toHaveBeenCalled();
    expect(m.chrome.at(-1)).toMatchObject({ showVisualize: false, fidelity: "recorded" });
  });
  it("two players share no state", async () => {
    await mount({ script: A, title: "A" });
    const first = storeOf();
    await mount({ script: B, title: "B" });
    const second = storeOf();
    expect(second).not.toBe(first);
    expect(first.getState().scriptText).toBe(A);
    expect(second.getState().scriptText).toBe(B);
    first.getState().seekTo(1);
    expect(second.getState().transport.cursor).toBe(-1);
  });
  it("works with no provider at all (no sign-in, no query client)", async () => {
    const { el } = await mount({ script: A, title: "T" });
    expect(el.querySelector("[data-embedded-player]")).not.toBeNull();
  });
  it("shows an error instead of crashing when the script is invalid", async () => {
    const { el } = await mount({ script: "not json", title: "T" });
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/could not be loaded/i);
  });
  it("shows a message and no player when there is no script", async () => {
    const { el } = await mount({ script: null, title: "T" });
    expect(el.textContent).toMatch(/no visualization yet/i);
    expect(m.chrome.length).toBe(0);
  });
  it("shows the input panel only for ForgeCode algorithms, with repair off and no API", async () => {
    await mount({ script: A, title: "T" });
    expect(m.panel.length).toBe(0);
    await mount({ script: A, title: "T", forge: { forgeCode: 'viz.array("A", inputs.arr);', inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } } });
    expect(m.panel.at(-1)).toMatchObject({ repair: false });
    expect(typeof m.panel.at(-1)!.onRun).toBe("function");
  });
  it("cancels a pending input-driven run when it unmounts", async () => {
    vi.useFakeTimers();
    try {
      const { root } = await mount({ script: A, title: "T", forge: { forgeCode: "x", inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } } });
      (m.panel.at(-1)!.onSchedule as () => void)();
      await act(async () => root.unmount());
      await vi.advanceTimersByTimeAsync(2000);
      expect(m.runForge).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
R10EOF

write apps/web/src/app/algos/structure.test.ts <<'R10EOF'
/* R10-MANAGED: structural guarantees that are easy to break by accident: which pages are server components,
 * what is loaded dynamically, and what the SEO files contain. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "..");
const src = join(app, "..");
const read = (...parts: string[]) => readFileSync(join(...parts), "utf8");
const firstCode = (text: string) => text.split("\n").map((l) => l.trim()).find((l) => l !== "" && !l.startsWith("/*") && !l.startsWith("*") && !l.startsWith("//")) ?? "";

describe("server-rendered pages", () => {
  const pages = {
    "algos/page.tsx": read(here, "page.tsx"),
    "algos/[slug]/page.tsx": read(here, "[slug]", "page.tsx"),
    "algos/compare/page.tsx": read(here, "compare", "page.tsx"),
    "learn/page.tsx": read(app, "learn", "page.tsx"),
    "learn/[slug]/page.tsx": read(app, "learn", "[slug]", "page.tsx"),
  };
  it.each(Object.entries(pages))("%s is a server component", (_name, text) => {
    expect(firstCode(text)).not.toMatch(/^["']use client["']/);
  });
  it("the library page prefetches on the server and hydrates the existing query cache", () => {
    const p = pages["algos/page.tsx"];
    expect(p).toContain("HydrationBoundary");
    expect(p).toContain("dehydrate(");
    expect(p).toContain("queryKeys.algorithmCatalog");
    expect(p).toContain("export const revalidate = 300");
  });
  it("the detail page has metadata, static params and 300 s revalidation, and never imports the dashboard module", () => {
    const p = pages["algos/[slug]/page.tsx"];
    expect(p).toContain("export async function generateMetadata");
    expect(p).toContain("export async function generateStaticParams");
    expect(p).toContain("export const revalidate = 300");
    expect(p).not.toContain("DashBoard/Analysis");
    expect(p).toContain("application/ld+json");
  });
  it("the compare page is not indexed", () => {
    expect(pages["algos/compare/page.tsx"]).toMatch(/robots:\s*\{\s*index:\s*false/);
  });
});

describe("lazy loading", () => {
  it("the chart and the player are loaded with next/dynamic", () => {
    const charts = read(src, "components", "algos", "ComplexityCharts.tsx");
    expect(charts).toContain("dynamic(");
    expect(charts).toContain("ComplexityChartsInner");
    expect(charts).not.toContain("DashBoard/Analysis");
    expect(read(src, "components", "algos", "LazyEmbeddedPlayer.tsx")).toContain("dynamic(");
    expect(read(src, "components", "algos", "LazyEmbeddedPlayer.tsx")).toContain("IntersectionObserver");
  });
  it("only the inner chart file touches the dashboard module", () => {
    expect(read(src, "components", "algos", "ComplexityChartsInner.tsx")).toContain("DashBoard/Analysis");
  });
  it("no public library component imports Monaco or the script editor", () => {
    for (const f of ["EmbeddedPlayer.tsx", "AlgorithmActions.tsx", "AlgorithmContent.tsx"]) {
      const text = read(src, "components", "algos", f);
      expect(text, f).not.toMatch(/monaco|ScriptEditor|ScriptDrawer/i);
    }
  });
});
R10EOF

write apps/web/src/app/sitemap.test.ts <<'R10EOF'
/* R10-MANAGED: the sitemap lists public pages and published content, and survives an unreachable API. robots keeps learning pages open. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ all: vi.fn(), paths: vi.fn() }));
vi.mock("@/lib/server/api", () => ({ fetchAllPublished: m.all, fetchPublishedPaths: m.paths }));

import robots from "./robots";
import sitemap from "./sitemap";

describe("sitemap", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lists the library, the paths, every published algorithm and path, with canonical absolute URLs", async () => {
    m.all.mockResolvedValue([{ slug: "binary-search" }, { slug: "bubble-sort" }]);
    m.paths.mockResolvedValue([{ slug: "sorting-and-searching", updatedAt: "2026-12-01T00:00:00.000Z" }]);
    const urls = (await sitemap()).map((e) => e.url);
    for (const path of ["/algos", "/learn", "/algos/binary-search", "/algos/bubble-sort", "/learn/sorting-and-searching"]) {
      expect(urls.some((u) => u.endsWith(path)), path).toBe(true);
    }
    expect(urls.every((u) => /^https?:\/\//.test(u))).toBe(true);
    expect(urls.some((u) => /dashboard|admin|\/api\/|\/s\//.test(u))).toBe(false);
    const path = (await sitemap()).find((e) => e.url.endsWith("/learn/sorting-and-searching"));
    expect(path?.lastModified).toEqual(new Date("2026-12-01T00:00:00.000Z"));
  });
  it("still answers when the API has nothing (it is unreachable)", async () => {
    m.all.mockResolvedValue([]);
    m.paths.mockResolvedValue([]);
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/algos"))).toBe(true);
  });
});

describe("robots", () => {
  it("opens the public learning pages and closes the app, admin and API", () => {
    const r = robots();
    const rule = (Array.isArray(r.rules) ? r.rules[0] : r.rules) as { allow?: string | string[]; disallow?: string | string[] };
    expect(rule.allow).toBe("/");
    const disallow = ([] as string[]).concat(rule.disallow ?? []);
    for (const blocked of ["/dashboard", "/admin", "/api/"]) expect(disallow).toContain(blocked);
    for (const open of ["/algos", "/learn"]) expect(disallow.some((d) => open.startsWith(d))).toBe(false);
    expect(String(r.sitemap)).toMatch(/\/sitemap\.xml$/);
  });
});
R10EOF

# ───────────────────────── 10. Runtime verification script ─────────────────────────
write verify-r10-runtime.sh <<'R10EOF'
#!/usr/bin/env bash
# R10-MANAGED: live checks. Start the API and the web app first (pnpm dev, or the built servers), then:
#   WEB=http://localhost:3000 bash verify-r10-runtime.sh
# It only reads. Player behaviour (playback, independence, input re-run with no AI request) still needs a browser: see the checklist at the end.
set -uo pipefail
WEB="${WEB:-http://localhost:3000}"
FAIL=0
check() { local name="$1"; shift; if "$@"; then echo "PASS  $name"; else echo "FAIL  $name"; FAIL=1; fi; }
page() { curl -fsS "$WEB$1"; }
has() { local path="$1" pattern="$2"; page "$path" | grep -Eqi "$pattern"; }

check "/algos is server-rendered with algorithm cards"   has /algos 'Binary Search'
check "/algos has a canonical link"                       has /algos '<link rel="canonical"'
check "/algos/binary-search has a unique <title>"        has /algos/binary-search '<title>[^<]*Binary Search'
check "/algos/binary-search has a meta description"       has /algos/binary-search '<meta name="description" content="[^"]+'
check "/algos/binary-search has a canonical URL"          has /algos/binary-search '<link rel="canonical" href="[^"]*/algos/binary-search"'
check "/algos/binary-search has one LearningResource"    bash -c "[ \"\$(curl -fsS $WEB/algos/binary-search | grep -o 'application/ld+json' | wc -l)\" -eq 1 ] && curl -fsS $WEB/algos/binary-search | grep -q LearningResource"
check "/algos/binary-search has content sections"         has /algos/binary-search 'How it works'
check "/algos/binary-search has the complexity table"     has /algos/binary-search 'O\(log n\)'
check "unknown algorithm is a 404"                        bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' $WEB/algos/does-not-exist)\" = 404 ]"
check "/learn lists a path"                               has /learn 'Sorting and Searching'
check "/learn/sorting-and-searching lists steps"          has /learn/sorting-and-searching 'Binary Search'
check "sitemap.xml lists a published algorithm"           has /sitemap.xml '/algos/binary-search'
check "sitemap.xml lists a path"                          has /sitemap.xml '/learn/sorting-and-searching'
check "robots.txt allows / and blocks the dashboard"      bash -c "curl -fsS $WEB/robots.txt | grep -q 'Allow: /' && curl -fsS $WEB/robots.txt | grep -q 'Disallow: /dashboard'"
check "compare page renders the table"                    has '/algos/compare?a=bubble-sort&b=merge-sort' 'Side by side'
check "compare with the same algorithm is explained"      has '/algos/compare?a=bubble-sort&b=bubble-sort' 'same algorithm'
check "compare with an unknown slug is explained"         has '/algos/compare?a=bubble-sort&b=nope-nope' 'not found'
API="${API:-http://localhost:4000}"
check "GET /api/paths answers"                            bash -c "curl -fsS $API/api/paths | grep -q sorting-and-searching"
check "GET /api/paths/<bad slug> is a 400"                bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' $API/api/paths/Bad_Slug)\" = 400 ]"
check "GET /api/paths/<unknown> is a 404"                 bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' $API/api/paths/nope)\" = 404 ]"
echo
echo "Browser checklist (cannot be done with curl):"
echo " 1. Logged out, open $WEB/algos/binary-search: the player appears when you scroll to it; Play, Step, Restart and speed work."
echo " 2. Open $WEB/algos/compare?a=bubble-sort&b=merge-sort: play one player; the other must not move. Click inside one player and press Space: only that one toggles."
echo " 3. Network tab while stepping and (for a ForgeCode algorithm) changing inputs: no request to /api/visualizations/* and no AI request."
echo " 4. Resize to 390 px: the compare players stack and the page does not scroll sideways."
[ "$FAIL" -eq 0 ] && echo "ALL CHECKS PASSED" || { echo "SOME CHECKS FAILED"; exit 1; }
R10EOF

# ───────────────────────── 11. Validation ─────────────────────────
echo
echo "=== Validation (every step runs; results are summarized at the end) ==="
RESULTS=()
FAILED=0
step() { local name="$1"; shift; echo; echo "--- $name"; if "$@"; then RESULTS+=("PASS     $name"); else RESULTS+=("FAIL     $name"); FAILED=1; fi; }
step_db() { local name="$1"; shift; echo; echo "--- $name"; if "$@"; then RESULTS+=("PASS     $name"); else RESULTS+=("BLOCKED  $name (needs a reachable Postgres, or failed)"); FAILED=1; fi; }

export API_URL="${API_URL:-http://localhost:4000}"

step "prisma format"            pnpm --filter @algoforge/db exec prisma format
step "prisma validate"          pnpm --filter @algoforge/db exec prisma validate
step "prisma generate"          pnpm db:generate
step "typecheck (db, contracts, api, visualizer-core)" pnpm typecheck
step "typecheck web"            pnpm typecheck:web
step "lint (api)"               pnpm lint
step "lint web"                 pnpm lint:web
step "tests: contracts"         pnpm --filter @algoforge/contracts test
step "tests: api"               pnpm --filter api test
step "tests: web"               pnpm --filter @algoforge/web test
step "tests: visualizer-core"   pnpm --filter @algoforge/visualizer-core test
step "catalog verification"     pnpm db:verify:catalog
step "build api"                pnpm build:api
step "build web (API may be down: generateStaticParams must fall back)" pnpm build:web

step_db "apply migrations"      pnpm db:migrate:deploy
step_db "schema drift check (database vs schema.prisma)" bash -c 'pnpm --filter @algoforge/db exec prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code'
seed_once() { pnpm db:seed 2>&1 | grep -E "TOTALS|PATHS" ; }
seed_twice() { local a b; a="$(seed_once)"; b="$(seed_once)"; echo "run 1: $a"; echo "run 2: $b"; [[ -n "$a" && "$a" == "$b" ]]; }
step_db "seed twice is idempotent (TOTALS and PATHS equal)" seed_twice

echo
echo "================ SUMMARY ================"
printf '%s\n' "${RESULTS[@]}"
echo "Log: $LOG    Backups: $BACKUP_DIR"
echo "Not run here: Lighthouse, the live SEO checks and the browser checks. Use:  bash verify-r10-runtime.sh"
echo "R10-T10 (progress tracking, P2) was deliberately not implemented."
git status --short || true
[[ "$FAILED" -eq 0 ]] || { echo "Some validation steps did not pass. Do not treat R10 as done."; exit 1; }
echo "All validation steps passed."