/* R10-MANAGED: a server component. The first page of algorithms is fetched here (cached five minutes) and handed to React Query,
 * so it is in the HTML; search, filters and "load more" stay interactive in <AlgorithmCatalog />. */
import type { Metadata } from "next";
import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { PageShell } from "@/components/site/PageShell";
import { Reveal } from "@/components/LandingPage/shared";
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
      <header className="mb-10 max-w-2xl sm:mb-12">
        <Reveal y={12}>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">Algorithms</h1>
        </Reveal>
        <Reveal delay={0.1} y={12}>
          <p className="mt-4 text-lg leading-relaxed text-foreground/60">
            Pick one and watch it run, one operation at a time. Pause, step back and replay until it makes sense.
          </p>
        </Reveal>
      </header>
      <HydrationBoundary state={dehydrate(queryClient)}>
        <AlgorithmCatalog />
      </HydrationBoundary>
    </PageShell>
  );
}