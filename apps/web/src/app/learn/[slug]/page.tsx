/* R10-MANAGED: one learning path: its algorithms in order, with links to each lesson. The order is the path's own; nothing else is implied. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/site/PageShell";
import { fetchPath, fetchPublishedPaths, isSlug } from "@/lib/server/api";

export const dynamic = "force-dynamic";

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
