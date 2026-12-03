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
