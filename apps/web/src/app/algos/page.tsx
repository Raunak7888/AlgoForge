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
