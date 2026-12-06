/* R10-MANAGED: a server component with real metadata, JSON-LD, ISR (five minutes) and static params for the published slugs.
 * If the API is down at build time the list of params is empty and pages are generated on first request instead. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChartLineData01Icon, CodeIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { PageShell } from "@/components/site/PageShell";
import { Chip, DIFFICULTY_DOT, Section } from "@/components/site/Section";
import { Toc, type TocItem } from "@/components/site/Toc";
import { Reveal } from "@/components/LandingPage/shared";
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
  const linked = (slugs: readonly string[]) => slugs.some((s) => known.has(s));

  // The contents rail lists only sections that will really render.
  const toc: TocItem[] = [{ id: "visualization", label: "Visualization" }];
  if (c) toc.push({ id: "overview", label: "Overview" }, { id: "how-it-works", label: "How it works" }, { id: "pseudocode", label: "Pseudocode" });
  toc.push({ id: "complexity", label: "Complexity" });
  if (c && c.useCases.length > 0) toc.push({ id: "use-cases", label: "Use cases" });
  if (c && c.pitfalls.length > 0) toc.push({ id: "pitfalls", label: "Common pitfalls" });
  if (c && c.variants.length > 0) toc.push({ id: "variants", label: "Variants" });
  if (c && linked(c.prerequisites)) toc.push({ id: "prerequisites", label: "Prerequisites" });
  if (c && linked(c.relatedSlugs)) toc.push({ id: "related", label: "Related algorithms" });
  if (a.displayCodes.length > 0) toc.push({ id: "code", label: "Code" });

  return (
    <PageShell wide>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(algorithmJsonLd(a)) }} />

      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-foreground/50">
        <Link href="/algos" className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground">
          <span aria-hidden>←</span> Algorithms
        </Link>
        <span aria-hidden className="mx-2 text-foreground/25">/</span>
        <span aria-current="page" className="text-foreground/70">{a.name}</span>
      </nav>

      <header className="mb-12 max-w-3xl">
        <Reveal y={12}>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Chip>{a.categoryLabel}</Chip>
            <Chip dot={DIFFICULTY_DOT[a.difficulty]} className="capitalize">{a.difficulty}</Chip>
            {a.complexity?.timeAverage && <Chip className="font-mono">avg {a.complexity.timeAverage}</Chip>}
            {a.complexity?.space && <Chip className="font-mono">space {a.complexity.space}</Chip>}
          </div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">{a.name}</h1>
        </Reveal>
        <Reveal delay={0.1} y={12}>
          <p className="mt-5 max-w-prose text-lg leading-relaxed text-foreground/65">{a.description}</p>
          {a.tags.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-sm text-foreground/45">
              {a.tags.map((t) => (
                <li key={t.id}>#{t.label}</li>
              ))}
            </ul>
          )}
          {a.script && (
            <div className="mt-7">
              <OpenInVisualizer slug={a.slug} script={a.script} codes={a.displayCodes} forge={forge} />
            </div>
          )}
        </Reveal>
      </header>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_200px]">
        <div className="min-w-0">
          <Section id="visualization" title="Visualization" icon={PlayIcon} first>
            <div className="rounded-3xl border border-foreground/10 bg-foreground/[.02] p-3 sm:p-4">
              <LazyEmbeddedPlayer script={a.script} title={a.name} forge={forge} />
            </div>
          </Section>

          {c && <AlgorithmOverview text={c.overview} />}
          {c && <AlgorithmExplanation markdown={c.howItWorks} />}
          {c && <AlgorithmPseudocode text={c.pseudocode} />}

          <Section id="complexity" title="Complexity" icon={ChartLineData01Icon}>
            <ComplexityCharts summary={a.complexity} />
          </Section>

          {c && <AlgorithmUseCases items={c.useCases} />}
          {c && <AlgorithmPitfalls items={c.pitfalls} />}
          {c && <AlgorithmVariants variants={c.variants} />}
          {c && <AlgorithmLinks id="prerequisites" title="Prerequisites" slugs={c.prerequisites} known={known} />}
          {c && <AlgorithmLinks id="related" title="Related algorithms" slugs={c.relatedSlugs} known={known} />}

          {a.displayCodes.length > 0 && (
            <Section id="code" title="Code" icon={CodeIcon}>
              <CodeTabs codes={a.displayCodes} />
            </Section>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <Toc items={toc} />
          </div>
        </aside>
      </div>
    </PageShell>
  );
}