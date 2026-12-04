"use client";
/* R10-MANAGED: the interactive catalog (search, filters, load more). Behaviour unchanged; only the look and motion are new.
 * The server page puts the first page of results in the React Query cache, so they are in the HTML and not fetched again. */
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRight01Icon, Cancel01Icon, Search01Icon, ZapIcon } from "@hugeicons/core-free-icons";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { QueryBoundary, useAlgorithmCatalog, useCategories } from "@/lib/query";
import { SpotCard } from "@/components/LandingPage/shared";
import { DIFFICULTY_DOT, IconBubble } from "@/components/site/Section";

const DIFFICULTIES = ["beginner", "intermediate", "advanced"] as const;
type Difficulty = (typeof DIFFICULTIES)[number];

/** The page size the server page prefetches. It must match the initial query below, or the cache key would differ. */
export const CATALOG_PAGE_SIZE = 12;

function Pill({ active, onClick, group, dot, children }: { active: boolean; onClick: () => void; group: string; dot?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`relative isolate inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm capitalize transition-colors ${active ? "border-transparent text-background" : "border-foreground/10 text-foreground/65 hover:border-foreground/25 hover:text-foreground"}`}
    >
      {active && <motion.span layoutId={`pill-${group}`} transition={{ type: "spring", stiffness: 380, damping: 34 }} className="absolute inset-0 -z-10 rounded-full bg-foreground" />}
      {dot && <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
      {children}
    </button>
  );
}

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
  const filtered = q !== "" || categoryId !== "" || difficulty !== "";
  const clear = () => { setQ(""); setCategoryId(""); setDifficulty(""); };

  return (
    <>
      <div className="mb-8 space-y-4">
        <div className="relative max-w-xl">
          <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-foreground/40">
            <HugeiconsIcon icon={Search01Icon} size={18} color="currentColor" strokeWidth={1.8} />
          </span>
          <label className="sr-only" htmlFor="alg-q">Search algorithms</label>
          <input
            id="alg-q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={100}
            placeholder="Search by name or topic"
            className="h-12 w-full rounded-2xl border border-foreground/10 bg-foreground/[.03] pl-11 pr-11 text-sm outline-none transition-all placeholder:text-foreground/40 focus:border-accent/50 focus:bg-foreground/[.05] focus-visible:ring-2 focus-visible:ring-accent/25"
          />
          {q && (
            <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-foreground/50 transition-colors hover:bg-foreground/10 hover:text-foreground">
              <HugeiconsIcon icon={Cancel01Icon} size={14} color="currentColor" strokeWidth={2} />
            </button>
          )}
        </div>

        <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
          <Pill group="cat" active={categoryId === ""} onClick={() => setCategoryId("")}>All</Pill>
          {(categories.data?.data ?? []).map((c) => (
            <Pill key={c.id} group="cat" active={categoryId === c.id} onClick={() => setCategoryId(c.id)}>{c.label}</Pill>
          ))}
        </div>

        <div role="group" aria-label="Difficulty" className="flex flex-wrap items-center gap-2">
          <Pill group="diff" active={difficulty === ""} onClick={() => setDifficulty("")}>Any level</Pill>
          {DIFFICULTIES.map((d) => (
            <Pill key={d} group="diff" dot={DIFFICULTY_DOT[d]} active={difficulty === d} onClick={() => setDifficulty(d)}>{d}</Pill>
          ))}
          {filtered && (
            <button type="button" onClick={clear} className="ml-1 text-sm text-foreground/50 underline-offset-4 transition-colors hover:text-foreground hover:underline">
              Clear filters
            </button>
          )}
        </div>
      </div>

      <QueryBoundary query={catalog} loadingLabel="Loading algorithms…">
        <p aria-live="polite" className="mb-4 text-sm text-foreground/45">
          {items.length} algorithm{items.length === 1 ? "" : "s"}{catalog.hasNextPage ? " so far" : ""}
        </p>
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-foreground/15 px-6 py-16 text-center">
            <IconBubble icon={Search01Icon} />
            <p className="font-medium">No algorithms match</p>
            <p className="text-sm text-foreground/55">Try a shorter search or fewer filters.</p>
            {filtered && <button type="button" onClick={clear} className="mt-1 rounded-full border border-foreground/15 px-4 py-1.5 text-sm transition-colors hover:border-accent/50 hover:text-accent">Clear filters</button>}
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((a, i) => (
              <motion.li
                key={a.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: Math.min(i % CATALOG_PAGE_SIZE, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
              >
                <SpotCard className="h-full">
                  <Link href={`/algos/${a.slug}`} className="flex h-full min-h-[200px] flex-col gap-3 p-6">
                    <div className="flex items-center justify-between gap-3 text-xs text-foreground/50">
                      <span>{a.categoryLabel}</span>
                      <span className="inline-flex items-center gap-1.5 capitalize">
                        <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${DIFFICULTY_DOT[a.difficulty]}`} />
                        {a.difficulty}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-lg font-semibold tracking-tight">{a.name}</h2>
                      <span aria-hidden className="mt-1 text-foreground/30 transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent">
                        <HugeiconsIcon icon={ArrowUpRight01Icon} size={18} color="currentColor" strokeWidth={1.8} />
                      </span>
                    </div>
                    <p className="line-clamp-3 text-sm leading-relaxed text-foreground/60">{a.description}</p>
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-xs">
                      {a.complexity?.timeAverage && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-foreground/[.06] px-2 py-1 font-mono text-foreground/70">
                          <HugeiconsIcon icon={ZapIcon} size={11} color="currentColor" strokeWidth={2} className="text-accent" />
                          {a.complexity.timeAverage}
                        </span>
                      )}
                      {a.tags.slice(0, 2).map((t) => (
                        <span key={t.id} className="text-foreground/45">#{t.label}</span>
                      ))}
                    </div>
                  </Link>
                </SpotCard>
              </motion.li>
            ))}
          </ul>
        )}
        {catalog.hasNextPage && (
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => void catalog.fetchNextPage()}
              disabled={catalog.isFetchingNextPage}
              className="h-11 rounded-full border border-foreground/15 px-7 text-sm font-medium transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:text-accent disabled:translate-y-0 disabled:opacity-60"
            >
              {catalog.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </QueryBoundary>
    </>
  );
}